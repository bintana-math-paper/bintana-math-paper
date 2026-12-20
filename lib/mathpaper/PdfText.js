/*
 * PdfText -- the screen-space text helpers: the zoomed face, the line
 * slices that `Pdf.drawText` paints, caret columns from glyph ink, pointer
 * lookup and the selection rectangles the editor draws at its zoom.  The
 * point-based layout API stays in Pdf for the PDF and the library.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 */
"use strict";

export class PdfText {

    /* ------------------------------------------------------- zoomed text */
    /*
     * **The sheet draws text hinted at the zoomed pixel size, while the
     * document's layout is measured in page points.**  On the sheet at 100 %
     * that is a 4/3 factor: a glyph's advance is rounded at the device face
     * (14.67 px), not rounded at 11 px and then multiplied, so a caret taken
     * from the point layout lands a pixel or more off inside a long line.
     * The editor asks these two helpers instead: the same line slices that
     * `drawText` paints, laid out at the scaled face in screen pixels, so the
     * caret and the pointer agree with the glyphs.  The point-based
     * `textCaret`/`textIndexAt` stay as they are for the PDF and the library.
     */
    static scaledFont(font, zoom) {
        const factor = Number(zoom);
        if (!(factor > 0) || Math.abs(factor - 1) < 1e-9)
            return font;
        const text = String(font || "");
        const at = text.lastIndexOf(" ");
        if (at < 1)
            return font;
        const tail = text.slice(at + 1);
        if (tail.slice(-2) !== "px")
            return font;
        const size = Number(tail.slice(0, -2));
        if (!(size > 0))
            return font;
        return text.slice(0, at + 1) +
               Math.round(size * factor * 1000) / 1000 + "px";
    }

    static textLineAt(lines, offset) {
        if (!lines || !lines.length)
            return null;
        for (let i = 0; i < lines.length; i++) {
            const line = lines[i];
            if (offset >= line.start && offset < line.end)
                return line;
            if (offset === line.end) {
                const next = lines[i + 1];
                if (!next || next.start > line.end)
                    return line;
            }
        }
        if (offset <= lines[0].start)
            return lines[0];
        return lines[lines.length - 1];
    }

    static textLineOrigin(block, layout, line) {
        let x = (layout.left || 0) + block.indent;
        if (block.options.Align === "Center")
            x += (block.options.Width - line.width) / 2;
        else if (block.options.Align === "Right")
            x += block.options.Width - line.width;
        return { x: x,
                 y: layout.top + (layout.valign || 0) + block.y + line.y };
    }

    /* Where the caret for `offset` is drawn on the screen at `zoom`, in
     * screen pixels from the region's top-left. */
    static textScreenCaret(layout, offset, zoom) {
        const factor = Number(zoom) > 0 ? Number(zoom) : 1;
        const block = Pdf.textBlockAt(layout, offset);
        if (block && !block.mixed) {
            const lines = Pdf.textLines(block, layout.font, layout);
            const line = PdfText.textLineAt(lines, offset);
            if (line) {
                const local = Math.max(0, Math.min(line.end - line.start,
                                                    offset - line.start));
                const origin = PdfText.textLineOrigin(block, layout, line);
                const font = PdfText.scaledFont(layout.font, factor);
                const options = block.options.Markup ? { Markup: true } : {};
                try {
                    const caret = Text.Caret(line.text, local, font, options);
                    if (caret) {
                        const out = { x: origin.x * factor + caret.X,
                                      y: origin.y * factor + caret.Y,
                                      height: caret.Height };
                        out.column = PdfText.caretColumn(
                            layout, line.text, line.start,
                            line.end - line.start, local, origin.x * factor,
                            font, factor, out.x, block.options.Markup);
                        return out;
                    }
                } catch (error) {
                }
            }
        } else if (block && block.mixed) {
            const caret = PdfText.mixedScreenCaret(layout, block, offset, factor);
            if (caret) {
                if (caret.column === undefined) {
                    const line = Pdf.mixedLineAt(block, offset);
                    const segment = (line.segments || []).find((one) =>
                        one.kind === "text" && !one.space &&
                        offset >= one.start && offset <= one.end);
                    if (segment && segment.markup) {
                        const origin = (layout.left || 0) + block.indent +
                                       segment.x;
                        const font = PdfText.scaledFont(layout.font, factor);
                        caret.column = PdfText.caretColumn(
                            layout, segment.markup, segment.start,
                            segment.end - segment.start,
                            Math.max(0, Math.min(segment.end - segment.start,
                                                  offset - segment.start)),
                            origin * factor, font, factor, caret.x, true);
                    } else {
                        caret.column = Math.floor(caret.x + 0.001);
                    }
                }
                return caret;
            }
        }
        const base = Pdf.textCaret(layout, offset);
        const x = base.x * factor;
        return { x: x, y: base.y * factor,
                 height: base.height * factor,
                 column: Math.floor(x + 0.001) };
    }

    static glyphInk(font, ch) {
        const cache = PdfText._glyphInk || (PdfText._glyphInk = new Map());
        const key = font + "|" + ch;
        if (cache.has(key))
            return cache.get(key);
        let out = null;
        try {
            const g = Text.Glyph(ch, font);
            if (g && g.XMax > g.XMin)
                out = { left: g.XMin, right: g.XMax };
        } catch (error) {
            out = null;
        }
        cache.set(key, out);
        return out;
    }

    /* The face a run of marks draws in: `<b>` and `<i>` change the glyph
     * outlines; a super/subscript is smaller and raised, so its ink is not
     * read from the baseline face and the caller keeps the cell edge. */
    static styledFont(font, marks) {
        if (!marks)
            return font;
        if (marks & (Rich.Superscript | Rich.Subscript))
            return null;
        const text = String(font || "");
        const at = text.lastIndexOf(" ");
        if (at < 1)
            return font;
        let head = text.slice(0, at);
        const size = text.slice(at + 1);
        const lower = head.toLowerCase();
        if ((marks & Rich.Bold) && lower.indexOf("bold") < 0)
            head += " Bold";
        if ((marks & Rich.Italic) && lower.indexOf("italic") < 0)
            head += " Italic";
        return head + " " + size;
    }

    /* The pixel column in the blank between the two ink outlines; the hinted
     * cell boundary alone can still touch the next glyph's antialias (`a`,
     * `o`, `c` begin inside their cell).  `lineText` is the plain text or
     * the markup run, `lineStart` its first visible model offset and
     * `startX` the screen x of its origin. */
    static caretColumn(layout, lineText, lineStart, lineLen, local, startX,
                       font, zoom, boundary, markup) {
        const model = layout && layout.model ? layout.model : null;
        const visible = (at) => model && typeof model.text === "string"
                             ? model.text[at] : null;
        const marksAt = (at) => model && Array.isArray(model.marks)
                              ? (model.marks[at] || 0) : 0;
        const options = markup ? { Markup: true } : {};
        let prev = null, next = null;
        const surrogate = (code) => (code >= 0xD800 && code <= 0xDBFF) ||
                                    (code >= 0xDC00 && code <= 0xDFFF);
        const inkFor = (index, localIndex) => {
            const ch = visible(index);
            if (ch === null || ch === "\n" ||
                surrogate(ch.charCodeAt(0)))
                return null;
            const face = PdfText.styledFont(font, marksAt(index));
            if (!face)
                return null;
            const ink = PdfText.glyphInk(face, ch);
            if (!ink)
                return null;
            try {
                const at = Text.Caret(lineText, localIndex, font, options).X;
                return { left: startX + at + ink.left,
                         right: startX + at + ink.right };
            } catch (error) {
                return null;
            }
        };
        if (local > 0)
            prev = inkFor(lineStart + local - 1, local - 1);
        if (local < lineLen)
            next = inkFor(lineStart + local, local);
        if (!prev && !next)
            return Math.floor(boundary + 0.001);
        const overlap = (c) => {
            let prevOver = 0, nextOver = 0;
            if (prev)
                prevOver = Math.max(0, Math.min(c + 1, prev.right) -
                                       Math.max(c, prev.left));
            if (next)
                nextOver = Math.max(0, Math.min(c + 1, next.right) -
                                       Math.max(c, next.left));
            return { total: prevOver + nextOver,
                     /* A right stem's antialias is dark over the whole line
                      * height; the next letter's left edge touches fewer
                      * rows, so its overlap costs less. */
                     score: prevOver * 3 + nextOver };
        };
        const base = Math.floor(boundary);
        let best = base, a = overlap(base);
        let bestScore = a.score;
        let bestOverlap = a.total;
        let bestDist = Math.abs(base + 0.5 - boundary);
        for (let c = base - 1; c <= base + 1; c++) {
            if (c < 0 || c === base)
                continue;
            const one = overlap(c);
            const dist = Math.abs(c + 0.5 - boundary);
            if (one.score < bestScore - 1e-6 ||
                (Math.abs(one.score - bestScore) <= 1e-6 &&
                 one.total < bestOverlap - 1e-6) ||
                (Math.abs(one.score - bestScore) <= 1e-6 &&
                 Math.abs(one.total - bestOverlap) <= 1e-6 &&
                 dist < bestDist - 1e-6) ||
                (Math.abs(one.score - bestScore) <= 1e-6 &&
                 Math.abs(one.total - bestOverlap) <= 1e-6 &&
                 Math.abs(dist - bestDist) <= 1e-6 && c < best)) {
                best = c;
                bestScore = one.score;
                bestOverlap = one.total;
                bestDist = dist;
            }
        }
        return best;
    }

    static mixedScreenCaret(layout, block, offset, zoom) {
        const off = Math.max(block.start, Math.min(block.end, offset));
        const line = Pdf.mixedLineAt(block, off);
        const left = layout.left || 0;
        const top = layout.top + (layout.valign || 0) + block.y;
        const segments = line.segments;
        if (segments.length) {
            let segment = null;
            for (let i = 0; i < segments.length; i++)
                if (off >= segments[i].start && off <= segments[i].end) {
                    segment = segments[i];
                    break;
                }
            if (!segment)
                segment = off <= segments[0].start
                        ? segments[0] : segments[segments.length - 1];
            if (segment.kind === "text" && segment.space) {
                const length = segment.end - segment.start;
                const fraction = length > 0
                               ? (off - segment.start) / length : 0;
                return { x: (left + block.indent + segment.x +
                             segment.width * fraction) * zoom,
                         y: (top + line.top + line.textTop) * zoom,
                         height: line.textHeight * zoom };
            }
            if (segment.kind === "math") {
                const leftSide = off <= segment.start ||
                                 (off < segment.end &&
                                  off - segment.start < segment.end - off);
                return { x: (left + block.indent + segment.x +
                             (leftSide ? 0 : segment.width)) * zoom,
                         y: (top + line.top + segment.top) * zoom,
                         height: Math.max(1, segment.height) * zoom };
            }
            const local = Math.max(0, Math.min(segment.end - segment.start,
                                               off - segment.start));
            const font = PdfText.scaledFont(layout.font, zoom);
            const startX = (left + block.indent + segment.x) * zoom;
            try {
                const caret = Text.Caret(segment.markup, local, font,
                                         { Markup: true });
                if (caret) {
                    const out = { x: startX + caret.X,
                                  y: (top + line.top + line.textTop) * zoom +
                                     caret.Y,
                                  height: caret.Height };
                    out.column = PdfText.caretColumn(
                        layout, segment.markup, segment.start,
                        segment.end - segment.start, local, startX, font,
                        zoom, out.x, true);
                    return out;
                }
            } catch (error) {
            }
        }
        return { x: (left + block.indent + (line.offset || 0)) * zoom,
                 y: (top + line.top + line.textTop) * zoom,
                 height: line.textHeight * zoom };
    }

    /* The model offset under a screen point at `zoom` (screen pixels from
     * the region's top-left), agreeing with `textScreenCaret`. */
    static textScreenIndexAt(layout, x, y, zoom) {
        const factor = Number(zoom) > 0 ? Number(zoom) : 1;
        const xb = x / factor, yb = y / factor;
        const blocks = layout.blocks;
        let block = blocks[blocks.length - 1];
        const py = yb - (layout.valign || 0);
        for (let i = 0; i < blocks.length; i++) {
            if (py < layout.top + blocks[i].y + blocks[i].height) {
                block = blocks[i];
                break;
            }
        }
        if (!block)
            return 0;
        if (block.mixed) {
            const px = xb - (layout.left || 0);
            const localX = px - block.indent;
            const localY = py - layout.top - block.y;
            const mixed = block.mixed;
            let line = mixed.lines[mixed.lines.length - 1];
            for (let i = 0; i < mixed.lines.length; i++) {
                if (localY < mixed.lines[i].top + mixed.lines[i].height) {
                    line = mixed.lines[i];
                    break;
                }
            }
            if (localY < 0)
                line = mixed.lines[0];
            if (!line.segments.length)
                return line.start;
            const font = PdfText.scaledFont(layout.font, factor);
            for (let i = 0; i < line.segments.length; i++) {
                const segment = line.segments[i];
                if (localX < segment.x)
                    return segment.start;
                if (localX <= segment.x + segment.width) {
                    if (segment.kind === "math")
                        return localX <= segment.x + segment.width / 2
                             ? segment.start : segment.end;
                    if (segment.space) {
                        const length = segment.end - segment.start;
                        if (!length)
                            return segment.end;
                        const fraction = Math.max(0, Math.min(1,
                            (localX - segment.x) / Math.max(1, segment.width)));
                        return segment.start + Math.round(fraction * length);
                    }
                    const originX = ((layout.left || 0) + block.indent +
                                     segment.x) * factor;
                    const originY = (layout.top + (layout.valign || 0) +
                                     block.y + line.top +
                                     line.textTop) * factor;
                    try {
                        const index = Text.IndexAt(segment.markup,
                                                   x - originX, y - originY,
                                                   font, { Markup: true });
                        return segment.start +
                               Math.max(0, Math.min(segment.end - segment.start,
                                                    index));
                    } catch (error) {
                    }
                    return segment.start;
                }
            }
            return line.segments[line.segments.length - 1].end;
        }
        const lines = Pdf.textLines(block, layout.font, layout);
        if (lines && lines.length) {
            const topBase = layout.top + (layout.valign || 0) + block.y;
            let line = lines[lines.length - 1];
            for (let i = 0; i < lines.length; i++) {
                const next = lines[i + 1];
                if (!next || yb < topBase + next.y) {
                    line = lines[i];
                    break;
                }
            }
            const origin = PdfText.textLineOrigin(block, layout, line);
            const font = PdfText.scaledFont(layout.font, factor);
            const options = block.options.Markup ? { Markup: true } : {};
            try {
                const local = Text.IndexAt(line.text,
                                           x - origin.x * factor,
                                           y - origin.y * factor,
                                           font, options);
                return line.start +
                       Math.max(0, Math.min(line.end - line.start, local));
            } catch (error) {
            }
        }
        return Pdf.textIndexAt(layout, xb, yb);
    }

    /* The rectangles a selection covers at `zoom`, in screen pixels from
     * the region's top-left, through the same line slices and scaled face
     * as `textScreenCaret`. */
    static textScreenSelection(layout, from, to, zoom) {
        const factor = Number(zoom) > 0 ? Number(zoom) : 1;
        const out = [];
        const lo = Math.min(from, to), hi = Math.max(from, to);
        if (hi <= lo)
            return out;
        const left = layout.left || 0;
        const valign = layout.valign || 0;
        for (let i = 0; i < layout.blocks.length; i++) {
            const block = layout.blocks[i];
            if (block.mixed) {
                const boxes = PdfText.mixedScreenSelection(layout, block, lo, hi,
                                                       factor);
                for (let k = 0; k < boxes.length; k++)
                    out.push(boxes[k]);
                continue;
            }
            const a = Math.max(lo, block.start), b = Math.min(hi, block.end);
            if (a >= b)
                continue;
            const lines = Pdf.textLines(block, layout.font, layout);
            if (!lines || !lines.length) {
                const boxes = Text.Bounds(block.text, a - block.start,
                                          b - block.start, layout.font,
                                          block.options);
                for (let k = 0; k < boxes.length; k++)
                    out.push({
                        x: (left + block.indent + boxes[k].X) * factor,
                        y: (layout.top + valign + block.y + boxes[k].Y) * factor,
                        width: boxes[k].Width * factor,
                        height: boxes[k].Height * factor
                    });
                continue;
            }
            const font = PdfText.scaledFont(layout.font, factor);
            const options = block.options.Markup ? { Markup: true } : {};
            for (let l = 0; l < lines.length; l++) {
                const line = lines[l];
                const lineFrom = Math.max(a, line.start);
                const lineTo = Math.min(b, line.end);
                if (lineTo <= lineFrom)
                    continue;
                const origin = PdfText.textLineOrigin(block, layout, line);
                try {
                    const boxes = Text.Bounds(line.text,
                                              lineFrom - line.start,
                                              lineTo - line.start,
                                              font, options);
                    for (let k = 0; k < boxes.length; k++)
                        out.push({ x: origin.x * factor + boxes[k].X,
                                   y: origin.y * factor + boxes[k].Y,
                                   width: boxes[k].Width,
                                   height: boxes[k].Height });
                } catch (error) {
                }
            }
        }
        return out;
    }

    static mixedScreenSelection(layout, block, lo, hi, zoom) {
        const out = [];
        const left = layout.left || 0;
        const top = layout.top + (layout.valign || 0) + block.y;
        const mixed = block.mixed;
        const font = PdfText.scaledFont(layout.font, zoom);
        for (let l = 0; l < mixed.lines.length; l++) {
            const line = mixed.lines[l];
            if (line.end <= lo || line.start >= hi)
                continue;
            for (let s = 0; s < line.segments.length; s++) {
                const segment = line.segments[s];
                if (segment.end <= lo || segment.start >= hi)
                    continue;
                if (segment.kind === "math") {
                    out.push({
                        x: (left + block.indent + segment.x) * zoom,
                        y: (top + line.top + segment.top) * zoom,
                        width: segment.width * zoom,
                        height: Math.max(1, segment.height) * zoom
                    });
                    continue;
                }
                const a = Math.max(lo, segment.start);
                const b = Math.min(hi, segment.end);
                if (a >= b)
                    continue;
                if (segment.space) {
                    const length = segment.end - segment.start;
                    const f0 = length > 0 ? (a - segment.start) / length : 0;
                    const f1 = length > 0 ? (b - segment.start) / length : 1;
                    out.push({
                        x: (left + block.indent + segment.x +
                            segment.width * f0) * zoom,
                        y: (top + line.top + line.textTop) * zoom,
                        width: Math.max(1, segment.width * (f1 - f0) * zoom),
                        height: line.textHeight * zoom
                    });
                    continue;
                }
                try {
                    const boxes = Text.Bounds(segment.markup,
                                              a - segment.start,
                                              b - segment.start,
                                              font, { Markup: true });
                    const originX = (left + block.indent + segment.x) * zoom;
                    const originY = (top + line.top + line.textTop) * zoom;
                    for (let k = 0; k < boxes.length; k++)
                        out.push({ x: originX + boxes[k].X,
                                   y: originY + boxes[k].Y,
                                   width: boxes[k].Width,
                                   height: boxes[k].Height });
                } catch (error) {
                }
            }
        }
        return out;
    }
}
