/*
 * Pdf -- a calculation paper as a document, not a screenshot.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 *
 * `Drawing.SavePdf` calls the draw function once per page with a Painter and
 * no widget, so a paper can be exported from a `main` project as well as from
 * a window.  The layout is a deliberately simple vertical flow: a heading, the
 * title and each region in order, a page break when the next one does not fit.
 * Math is set in the same monospace the editor uses and its result below it;
 * a plot is drawn by the same `Plot` the window uses.
 */
"use strict";

export class Pdf {

    /* Bullets and numbers share one indent and end the same distance before
     * the item's text, so a numbered list and a bullet list line up. */
    static get listIndent() { return 24; }
    static get markerGap() { return 4; }
    static get bulletIndent() { return Pdf.listIndent; }
    static get numberIndent() { return Pdf.listIndent; }

    /* Page units per canvas unit.  The page is in points and its faces are
     * absolute (`Document.pageFont`); a formula, a plot and a data chart are
     * laid out in canvas units (`Document.CanvasUnits` per point), so the
     * page draws them scaled by this and an 11 pt formula prints at 11 pt. */
    static get canvasScale() { return 1 / Document.CanvasUnits; }

    /* A formula's box, measured without a painter (`p` undefined) or with
     * the one that draws it.  The sheet draws every formula on every repaint
     * and measures every one after every pass, so a box is kept by its source
     * and style: the one measured without a painter everywhere -- it is the
     * same box wherever it is asked for -- and a painter's on the sheet only,
     * also by `sheetPixels`, since a face measures a pixel or two apart at
     * another zoom.  While the sheet settles after a zoom (`sheetQuick`) the
     * box of the last zoom is drawn.  A PDF or the printer draws with boxes
     * laid out afresh. */
    static mathLayout(source, style, p) {
        const measure = p ? MathLayout.painterMeasure(p) : undefined;
        if (p && !(Pdf.sheetPixels > 0))
            return MathLayout.layout(source, measure, style);
        const formula = JSON.stringify([source, style || null, !!p,
                                        MathSyntax.decimal,
                                        MathSyntax.argument]);
        const key = p ? Pdf.sheetPixels + "|" + formula : formula;
        if (Pdf.layouts.has(key))
            return Pdf.layouts.get(key);
        if (p && Pdf.sheetQuick && Pdf.lastLayouts.has(formula))
            return Pdf.lastLayouts.get(formula);
        const box = MathLayout.layout(source, measure, style);
        if (Pdf.layouts.size >= Pdf.layoutLimit) {
            Pdf.layouts.clear();
            Pdf.lastLayouts.clear();
        }
        Pdf.layouts.set(key, box);
        if (p)
            Pdf.lastLayouts.set(formula, box);
        return box;
    }

    static mathHeight(source, style) {
        const box = Pdf.mathLayout(source, style);
        return (box ? box.h : 0) * Pdf.canvasScale;
    }

    /* A box in page points.  With a painter it is the box that painter draws
     * with, character by character; without one it is MathLayout's estimate,
     * which is the same everywhere but a little off the ink, so the sheet
     * records the painter's on the region as it draws it (`region.inkBox`). */
    static mathBox(source, style, p) {
        const box = Pdf.mathLayout(source, style, p);
        if (!box)
            return null;
        const k = Pdf.canvasScale;
        return { w: box.w * k, h: box.h * k, axis: box.axis * k };
    }

    static drawMath(p, x, y, source, width, height, style) {
        const k = Pdf.canvasScale;
        p.Push();
        p.Translate(x, y);
        p.Scale(k);
        MathLayout.drawBox(p, Pdf.mathLayout(source, style, p), 0, 0,
                           width / k, height / k);
        p.Pop();
    }

    /* A 3D plot's sheet bitmap at `sheetPixels`, made before the sheet first
     * draws it (`Plot3D.sheetRaster`, the same key the draw asks for): true
     * when one was made now, false when it was there or cannot be. */
    static prepareSheet(region, width, style, textStyles, sheetPixels) {
        if (region.type !== "plot3d" || !region.scene || region._plot3dTurning ||
            !(sheetPixels > 0) || typeof Drawing === "undefined")
            return false;
        const k = Pdf.canvasScale;
        const height = Pdf.height(region, width, style, textStyles);
        const pixels = sheetPixels / Document.CanvasUnits;
        if (Plot3D.sheetReady(region, width / k, height / k, pixels))
            return false;
        Plot3D.sheetRaster(region, width / k, height / k, pixels);
        return true;
    }

    /* An ODE region's equation as a formula, `y′ = -y/(1 + x^2)`, or ""
     * for a system, a DAE or a right side the layout cannot read. */
    static odeEquation(region) {
        const order = region.order || 1;
        const expression = String(region.expression || "").trim();
        if (region.dae || !expression || Pdf.topComma(expression))
            return "";
        const primes = order <= 3 ? ["′", "″", "‴"][order - 1]
                                  : "′".repeat(order);
        const equation = "y" + primes + " = " + expression;
        return Pdf.typesets(equation) ? equation : "";
    }

    /* How much an ODE's equation is taller than the 20 pt line the rest of
     * the region is placed under. */
    static odeLift(region, style) {
        const equation = Pdf.odeEquation(region);
        if (!equation)
            return 0;
        const height = Pdf.mathHeight(equation,
                                      Document.mathStyleFor(null, style)) + 4;
        return Math.max(0, Math.ceil(height - 20));
    }

    /* Whether `text` has a comma outside every bracket: a list, such as
     * the right sides of an ODE system. */
    static topComma(text) {
        let depth = 0;
        for (const c of String(text || "")) {
            if (c === "(" || c === "[" || c === "{") depth++;
            else if (c === ")" || c === "]" || c === "}") depth--;
            else if (c === "," && depth === 0) return true;
        }
        return false;
    }

    /* Whether `text` is a formula the 2D layout reads, so it can be set
     * as one instead of being written out. */
    static typesets(text) {
        try {
            return !!String(text || "").trim() && MathAst.parse(text) !== null;
        } catch (error) {
            return false;
        }
    }

    /* A solve block's rows as the page sets them: each equation in the
     * paper's math style, the constraints line, and the answer -- a row
     * per root, each `name = value` set as a formula -- unless an error or
     * a long symbolic answer, which stays a line of text.  `h` is the row's
     * height in points; the measure and the drawing read the same rows. */
    static solveRows(region, style) {
        const mathStyle = Document.mathStyleFor(null, style);
        /* the answer names the unknowns, so they wear Variables as in the
         * equations; the values are Constants either way */
        const resultStyle = Document.mathStyleFor(null, style);
        const rows = [];
        for (const line of Pdf.lines(region.equations || "")) {
            const text = line.trim();
            if (!text)
                continue;
            if (Pdf.typesets(text))
                rows.push({ kind: "math", text: text, style: mathStyle,
                            h: Math.max(16, Pdf.mathHeight(text, mathStyle) + 4) });
            else
                rows.push({ kind: "code", text: text, h: 14 });
        }
        if (region.constraints)
            rows.push({ kind: "code", text: "constraints: " + region.constraints,
                        h: 14 });
        const result = Pdf.result(region);
        if (!result)
            return rows;
        const roots = region.error || result.indexOf("≈") >= 0 ||
                      result.length > 160 ? [] : result.split("; ");
        const answer = [];
        for (const root of roots) {
            const pieces = root.split(", ").map((piece) => piece.trim());
            if (!pieces.every((piece) => Pdf.typesets(piece))) {
                answer.length = 0;
                break;
            }
            let h = 16;
            for (const piece of pieces)
                h = Math.max(h, Pdf.mathHeight(piece, resultStyle) + 4);
            answer.push({ kind: "answer", pieces: pieces, style: resultStyle,
                          h: h });
        }
        if (answer.length)
            return rows.concat(answer);
        rows.push({ kind: "result", text: result, h: 18 });
        return rows;
    }

    /* Rows of a block set as formulas (`solveRows`): a
     * `math` row is a formula, a `code` row source written out, an
     * `answer` row `name = value` formulas side by side, a `result` row a
     * line of text (an error), indented like an answer.  Answers the y
     * under the last row. */
    static drawRows(p, rows, x, y, width, resultColor) {
        let row = y;
        for (const line of rows) {
            if (line.kind === "math") {
                line.style.color = "#333333";
                Pdf.drawMath(p, x, row, line.text, width, line.h, line.style);
            } else if (line.kind === "code") {
                p.Font = Document.pageFont(line.font || "Monospace 10");
                p.Color = "#333333";
                p.Text(line.text, x + (line.indent || 0), row + 2);
            } else if (line.kind === "answer") {
                line.style.color = resultColor;
                let at = x + 12;
                for (let i = 0; i < line.pieces.length; i++) {
                    const box = Pdf.mathBox(line.pieces[i], line.style, p);
                    const w = box ? box.w + 4 : 40;
                    Pdf.drawMath(p, at, row + 2, line.pieces[i],
                                 Math.max(w, x + width - at), line.h,
                                 line.style);
                    at += w + 14;
                }
            } else {
                p.Font = Document.pageFont("Cantarell Bold 10");
                p.Color = resultColor;
                p.Text(line.text, x + 12, row + 4);
            }
            row += Pdf.rowHeight(line);
        }
        return row;
    }

    static rowHeight(line) {
        return line.h + (line.kind === "answer" || line.kind === "result"
                         ? 2 : 0);
    }

    static rowsHeight(rows) {
        let height = 0;
        for (const line of rows)
            height += Pdf.rowHeight(line);
        return height;
    }

    /* `draw(width, height)` on a canvas that fills `width` x `height` page
     * units at (x, y). */
    static drawCanvas(p, x, y, width, height, draw) {
        const k = Pdf.canvasScale;
        p.Push();
        p.Translate(x, y);
        p.Scale(k);
        draw(width / k, height / k);
        p.Pop();
    }

    static lines(text) {
        const value = typeof text === "string" ? text : String(text === undefined ? "" : text);
        return value.split("\n");
    }

    /* The lines of a monospaced summary at `size` points, each broken to
     * fit `width` points: after the last ", " or "; " outside brackets that
     * fits, else after any that fits, else at the width; a continuation is
     * indented.  The measure and the drawing both read it, so a long fit
     * line (standard errors and intervals) stays inside the margin. */
    static wrapLines(text, width, size) {
        const most = Math.max(24, Math.floor(width / (0.62 * size)));
        const out = [];
        for (const line of Pdf.lines(text)) {
            let rest = line, first = true;
            while (true) {
                const room = first ? most : most - 2;
                if (rest.length <= room) {
                    out.push((first ? "" : "  ") + rest);
                    break;
                }
                let cut = -1, outer = -1, depth = 0;
                for (let i = 0; i < room; i++) {
                    const c = rest[i];
                    if (c === "(" || c === "[" || c === "{") depth++;
                    else if (c === ")" || c === "]" || c === "}") depth--;
                    else if ((c === "," || c === ";") && rest[i + 1] === " ") {
                        cut = i + 1;
                        if (depth <= 0)
                            outer = i + 1;
                    }
                }
                const at = outer > 0 ? outer : cut > 0 ? cut : room;
                out.push((first ? "" : "  ") + rest.slice(0, at).trimEnd());
                rest = rest.slice(at).trimStart();
                first = false;
                if (!rest)
                    break;
            }
        }
        return out;
    }

    /* The math style inline formulas wear inside prose: the paper's math
     * fonts at the text style's size, with an inherited colour. */
    static inlineMathStyle(spec, mathStyles) {
        const value = Document.mathStylesValue(mathStyles);
        const size = spec && Document.finite(spec.size) ? spec.size : 11;
        const fit = (font) => font
            ? { family: font.family, size: size,
                bold: font.bold === true, italic: font.italic === true }
            : font;
        value.variables = fit(value.variables);
        value.constants = fit(value.constants);
        value.text = fit(value.text);
        if (value.units)
            value.units = fit(value.units);
        if (value.user) {
            const user = {};
            for (const key in value.user)
                user[key] = fit(value.user[key]);
            value.user = user;
        }
        value.color = "";
        value.names = {};
        value.numbers = {};
        return value;
    }

    /* A text block with inline math: text runs measured by Pango into words
     * and spaces, math boxes laid out by `MathLayout`, and the lines wrapped
     * here so a formula sits on the text's baseline as one unbreakable word.
     * A block with no math keeps Pango's own wrapping. */
    static layoutMixedBlock(block, model, font, spec, mathStyles, underline) {
        const options = block.options;
        const available = options.Width;
        const alignment = options.Align || "Left";
        const scale = Pdf.canvasScale;
        const pad = 1.5;
        const spacePattern = new Regex(/\s/);
        const onlySpace = new Regex(/^\s+$/);
        const spans = (Array.isArray(model.maths) ? model.maths : [])
            .filter((span) => span.end > block.start &&
                              span.start < block.end)
            .map((span) => ({ start: Math.max(span.start, block.start),
                              end: Math.min(span.end, block.end),
                              source: span.source }))
            .sort((a, b) => a.start - b.start);
        const measure = (from, to) => {
            const markup = Rich.markupRange(model, from, to, underline);
            return {
                kind: onlySpace.IsMatch(model.text.slice(from, to))
                      ? "space" : "text",
                start: from, end: to, markup: markup,
                width: Text.Width(markup, font, { Markup: true })
            };
        };

        const tokens = [];
        let i = block.start, si = 0;
        while (i < block.end) {
            while (si < spans.length && spans[si].end <= i)
                si++;
            if (si < spans.length && spans[si].start <= i) {
                const span = spans[si];
                let box = null;
                try {
                    box = Pdf.mathLayout(span.source,
                                         Pdf.inlineMathStyle(spec, mathStyles));
                } catch (error) {
                    box = null;
                }
                const w = (box ? box.w : 0) * scale;
                const h = (box ? box.h : 0) * scale;
                const ascent = (box ? box.ascent : 0) * scale;
                const color = Array.isArray(model.colors)
                            ? (model.colors[span.start] || "") : "";
                tokens.push({ kind: "math", start: span.start,
                              end: span.end, source: span.source,
                              box: box, width: w + 2 * pad,
                              boxWidth: w, height: h, ascent: ascent,
                              color: color });
                i = span.end;
                si++;
                continue;
            }
            const c = model.text[i];
            if (c === "\n") {
                tokens.push({ kind: "break", start: i, end: i + 1 });
                i++;
                continue;
            }
            if (spacePattern.IsMatch(c)) {
                let j = i + 1;
                while (j < block.end && model.text[j] !== "\n" &&
                       spacePattern.IsMatch(model.text[j]) &&
                       !(si < spans.length && spans[si].start <= j))
                    j++;
                tokens.push(measure(i, j));
                i = j;
                continue;
            }
            let j = i + 1;
            while (j < block.end && model.text[j] !== "\n" &&
                   !spacePattern.IsMatch(model.text[j]) &&
                   !(si < spans.length && spans[si].start <= j))
                j++;
            tokens.push(measure(i, j));
            i = j;
        }

        const lines = [];
        let current = { tokens: [] };
        let lineBegin = block.start;
        let lastWasBreak = false;
        const lineWidth = (list) => {
            let last = list.length - 1;
            while (last >= 0 && list[last].kind === "space")
                last--;
            let width = 0;
            for (let k = 0; k <= last; k++)
                width += list[k].width;
            return width;
        };
        const pushLine = (endOffset, startOffset, trimSpaces, softWrap) => {
            let list = current.tokens;
            if (trimSpaces) {
                list = list.slice();
                while (list.length && list[list.length - 1].kind === "space")
                    list.pop();
            }
            if (!list.length && endOffset === undefined)
                return;
            let start = startOffset;
            if (start === undefined)
                start = list.length ? list[0].start : lineBegin;
            let end = endOffset;
            if (end === undefined)
                end = list.length ? list[list.length - 1].end : start;
            lines.push({ tokens: list, start: start, end: end,
                         softWrap: softWrap === true });
            current = { tokens: [] };
        };
        const nextChar = (text, at) => {
            const code = text.charCodeAt(at);
            if (code >= 0xD800 && code <= 0xDBFF && at + 1 < text.length) {
                const low = text.charCodeAt(at + 1);
                if (low >= 0xDC00 && low <= 0xDFFF)
                    return at + 2;
            }
            return at + 1;
        };

        for (let k = 0; k < tokens.length; k++) {
            const token = tokens[k];
            if (token.kind === "break") {
                pushLine(token.start,
                         current.tokens.length ? current.tokens[0].start
                                               : lineBegin, false, false);
                lineBegin = token.start + 1;
                lastWasBreak = true;
                continue;
            }
            if (token.kind === "space") {
                current.tokens.push(token);
                lastWasBreak = false;
                continue;
            }
            lastWasBreak = false;
            const hasContent = current.tokens.some((item) => item.kind !== "space");
            if (token.kind === "text" &&
                token.width > available + 0.01) {
                if (current.tokens.length)
                    pushLine(undefined, current.tokens[0].start, true, true);
                let at = token.start;
                while (at < token.end) {
                    const end = nextChar(model.text, at);
                    const piece = measure(at, end);
                    const pieceContent = current.tokens.some(
                        (item) => item.kind !== "space");
                    if (current.tokens.length &&
                        lineWidth(current.tokens.concat([piece])) >
                        available + 0.01 && pieceContent)
                        pushLine(undefined, current.tokens[0].start, true, true);
                    current.tokens.push(piece);
                    at = end;
                }
                continue;
            }
            if (current.tokens.length &&
                lineWidth(current.tokens.concat([token])) > available + 0.01) {
                if (hasContent)
                    pushLine(undefined, current.tokens[0].start, true, true);
                else
                    current.tokens = [];
            }
            current.tokens.push(token);
        }
        if (current.tokens.length)
            pushLine(undefined, current.tokens[0].start, false, false);
        else if (!lines.length || lastWasBreak)
            pushLine(block.end, lineBegin, false, false);

        const baseHeight = Math.max(1, Text.Height("Ag", font, {}));
        const result = [];
        let y = 0;
        for (let l = 0; l < lines.length; l++) {
            const raw = lines[l];
            const segments = [];
            let x = 0;
            let t = 0;
            const contentWidth = lineWidth(raw.tokens);
            let gaps = 0;
            if (alignment === "Justify" && raw.softWrap) {
                for (let k = 0; k < raw.tokens.length; k++)
                    if (raw.tokens[k].kind === "space")
                        gaps++;
            }
            const tokenized = alignment === "Justify" && raw.softWrap &&
                              gaps > 0;
            const extra = tokenized ? available - contentWidth : 0;
            const justified = tokenized && extra > 0.01;
            const share = tokenized && extra > 0 ? extra / gaps : 0;
            if (tokenized) {
                while (t < raw.tokens.length) {
                    const token = raw.tokens[t];
                    if (token.kind === "math") {
                        segments.push({
                            kind: "math", start: token.start, end: token.end,
                            x: x, width: token.width, pad: pad,
                            box: token.box, height: token.height,
                            ascent: token.ascent, color: token.color
                        });
                        x += token.width;
                        t++;
                        continue;
                    }
                    if (token.kind === "space") {
                        const markup = token.markup;
                        const width = token.width + share;
                        segments.push({ kind: "text", space: true,
                                        start: token.start, end: token.end,
                                        x: x, width: width, markup: markup });
                        x += width;
                        t++;
                        continue;
                    }
                    const segStart = token.start;
                    let segEnd = token.end;
                    t++;
                    while (t < raw.tokens.length &&
                           raw.tokens[t].kind === "text" &&
                           raw.tokens[t].start === segEnd) {
                        segEnd = raw.tokens[t].end;
                        t++;
                    }
                    const markup = Rich.markupRange(model, segStart, segEnd,
                                                    underline);
                    const width = Text.Width(markup, font, { Markup: true });
                    segments.push({ kind: "text", start: segStart, end: segEnd,
                                    x: x, width: width, markup: markup });
                    x += width;
                }
            } else {
                while (t < raw.tokens.length) {
                    const token = raw.tokens[t];
                    if (token.kind === "math") {
                        segments.push({
                            kind: "math", start: token.start, end: token.end,
                            x: x, width: token.width, pad: pad,
                            box: token.box, height: token.height,
                            ascent: token.ascent, color: token.color
                        });
                        x += token.width;
                        t++;
                        continue;
                    }
                    const segStart = token.start;
                    let segEnd = token.end;
                    t++;
                    while (t < raw.tokens.length &&
                           raw.tokens[t].kind !== "math" &&
                           raw.tokens[t].start === segEnd) {
                        segEnd = raw.tokens[t].end;
                        t++;
                    }
                    const markup = Rich.markupRange(model, segStart, segEnd,
                                                    underline);
                    const width = Text.Width(markup, font, { Markup: true });
                    segments.push({ kind: "text", start: segStart, end: segEnd,
                                    x: x, width: width, markup: markup });
                    x += width;
                }
            }
            const width = justified ? available : contentWidth;
            const offset = alignment === "Center" ? (available - width) / 2
                         : alignment === "Right" ? available - width : 0;
            if (offset !== 0)
                for (let s = 0; s < segments.length; s++)
                    segments[s].x += offset;
            let textHeight = baseHeight;
            for (let s = 0; s < segments.length; s++) {
                if (segments[s].kind !== "text")
                    continue;
                try {
                    const measured = Text.Height(segments[s].markup, font,
                                                 { Markup: true, Width: 100000 });
                    if (measured > textHeight)
                        textHeight = measured;
                } catch (error) {
                }
            }
            const textAscent = textHeight * 0.76;
            const baseline = textAscent;
            let minTop = 0, maxBottom = textHeight;
            for (let s = 0; s < segments.length; s++) {
                if (segments[s].kind !== "math")
                    continue;
                const top = baseline - segments[s].ascent;
                segments[s].rawTop = top;
                if (top < minTop)
                    minTop = top;
                if (top + segments[s].height > maxBottom)
                    maxBottom = top + segments[s].height;
            }
            const shift = -minTop;
            const height = maxBottom + shift;
            for (let s = 0; s < segments.length; s++) {
                if (segments[s].kind !== "math")
                    continue;
                segments[s].top = segments[s].rawTop + shift;
                delete segments[s].rawTop;
            }
            result.push({ start: raw.start, end: raw.end, top: y,
                          height: height, baseline: baseline + shift,
                          textTop: shift, textHeight: textHeight,
                          offset: offset, width: width, justified: justified,
                          segments: segments });
            y += height;
        }
        return { lines: result, height: y, baseHeight: baseHeight,
                 scale: scale, pad: pad };
    }

    /* A text region as Pango lays it out, in the region's style.  The same
     * layout measures and draws -- the break, the alignment, the bold and
     * italic runs and the line height come from one call -- so the height
     * the sheet and the page map reserve is the height the paragraph takes.
     *
     * It is built from the region's model (`Rich.parse`; an editor passes
     * the one it is editing).  A plain region is one block; a rich one is a
     * block per run of prose paragraphs and one per list item, which is
     * indented and has its bullet.  Each block covers `start`..`end` of
     * `model.text`, and its laid-out text is exactly that slice, so an index
     * into the block is an index into the model.  `underline` is a [from, to)
     * range of the model drawn underlined (an input method's composition).
     * Block `y` is from the first line's top, `top` is the region's inset.
     * A block with an inline formula (`$…$`, `model.maths`) is laid out by
     * `layoutMixedBlock` and drawn from its own lines. */
    static textLayout(region, width, textStyles, model, underline, mathStyles) {
        let cache = null;
        const inset = Document.insetOf(region);
        const insetKey = [inset.top, inset.right, inset.bottom, inset.left].join(",");
        const valign = region.valign === "middle" || region.valign === "bottom"
                     ? region.valign : "top";
        if (!model && region._flow && region._flow.model) {
            const cached = region._textLayoutCache;
            if (cached && cached.flow === region._flow &&
                cached.width === width && cached.style === region.style &&
                cached.align === region.align &&
                cached.rich === (region._flow.rich === true) &&
                cached.underline === (underline || null) &&
                cached.textStyles === textStyles &&
                cached.mathStyles === mathStyles &&
                cached.insetKey === insetKey &&
                cached.height === (Number(region.height) || 0) &&
                cached.valign === valign)
                return cached.layout;
            cache = { flow: region._flow, width: width, style: region.style,
                      align: region.align,
                      rich: region._flow.rich === true,
                      underline: underline || null,
                      textStyles: textStyles, mathStyles: mathStyles,
                      insetKey: insetKey,
                      height: Number(region.height) || 0,
                      valign: valign,
                      layout: null };
        }
        const outerWidth = width === undefined ? 499 : width;
        const innerWidth = Math.max(1, outerWidth - inset.left - inset.right);
        const spec = Pdf.textSpec(textStyles, region.style);
        const font = Document.pageFont(Document.fontValue(spec));
        const align = Document.textAlign(region.align);
        let rich = !!region.rich;
        if (!model) {
            if (region._flow && region._flow.model) {
                model = region._flow.model;
                rich = region._flow.rich === true;
            } else {
                model = Rich.parse(region.source, rich);
            }
        }
        const maths = Array.isArray(model.maths) ? model.maths : [];
        /* A plain paragraph can still carry links: its label is drawn blue
         * and underlined even though its `*` and `- ` are literal. */
        const markup = rich || !!underline ||
                       (Array.isArray(model.links) && model.links.length > 0);
        const justify = align === "justify";
        const alignment = align === "center" ? "Center"
                        : align === "right" ? "Right"
                        : justify ? "Justify" : "Left";

        const paragraphs = model.text.split("\n");
        const starts = [];
        let at = 0;
        for (let p = 0; p < paragraphs.length; p++) {
            starts.push(at);
            at += paragraphs[p].length + 1;
        }
        const blocks = [];
        if (region.toc === true) {
            const pages = Array.isArray(region.tocPages) ? region.tocPages : [];
            for (let p = 0; p < paragraphs.length; p++) {
                blocks.push({ start: starts[p],
                              end: starts[p] + paragraphs[p].length,
                              indent: 0, bullet: false,
                              tocPage: p < pages.length ? pages[p] : null });
            }
        } else if (!rich) {
            blocks.push({ start: 0, end: model.text.length,
                          indent: 0, bullet: false });
        } else {
            let p = 0;
            let ordinal = 0;
            while (p < paragraphs.length) {
                const numbered = Array.isArray(model.numbers) &&
                                 !!model.numbers[p];
                if (model.bullets[p] || numbered) {
                    if (numbered)
                        ordinal++;
                    else
                        ordinal = 0;
                    const marker = numbered ? ordinal + "." : "•";
                    blocks.push({ start: starts[p],
                                  end: starts[p] + paragraphs[p].length,
                                  indent: Pdf.listIndent,
                                  bullet: !numbered, number: numbered,
                                  marker: marker,
                                  markerWidth: Text.Width(marker, font, {}) });
                    p++;
                    continue;
                }
                ordinal = 0;
                let q = p;
                while (q + 1 < paragraphs.length &&
                       !model.bullets[q + 1] &&
                       !(Array.isArray(model.numbers) && model.numbers[q + 1]))
                    q++;
                blocks.push({ start: starts[p],
                              end: starts[q] + paragraphs[q].length,
                              indent: 0, bullet: false });
                p = q + 1;
            }
        }

        let y = 0;
        for (let i = 0; i < blocks.length; i++) {
            const block = blocks[i];
            block.text = markup
                ? Rich.markupRange(model, block.start, block.end, underline)
                : model.text.slice(block.start, block.end);
            const pageColumn = block.tocPage === null ||
                               block.tocPage === undefined ? 0 : 34;
            block.options = {
                Width: Math.max(1, Math.floor(innerWidth - block.indent - pageColumn)),
                Markup: markup, Align: alignment
            };
            block.y = y;
            const hasMath = maths.some((span) => span.end > block.start &&
                                                  span.start < block.end);
            if (hasMath || justify) {
                block.mixed = Pdf.layoutMixedBlock(block, model, font, spec,
                                                   mathStyles, underline);
                block.height = block.mixed.height;
                const firstLine = block.mixed.lines.length
                                ? block.mixed.lines[0] : null;
                block.first = block.bullet && firstLine
                    ? (firstLine.segments.length
                       ? firstLine.segments[0].x : firstLine.offset) : 0;
            } else {
                block.height = Text.Height(block.text, font, block.options);
                /* The bullet sits before the item's first character, wherever
                 * the alignment put it -- an empty item included. */
                block.first = block.bullet
                    ? Text.Caret(block.text, 0, font, block.options).X : 0;
            }
            y += block.height;
        }
        const frameHeight = Number(region.height) || 0;
        let spare = 0;
        if (frameHeight > 0 && valign !== "top") {
            spare = frameHeight - inset.bottom -
                    (inset.top + Pdf.textTop(spec) + y);
            if (!(spare > 0))
                spare = 0;
        }
        const valignOffset = valign === "middle" ? spare / 2
                            : valign === "bottom" ? spare : 0;
        const layout = { font: font, top: inset.top + Pdf.textTop(spec),
                         left: inset.left, valign: valignOffset,
                         blocks: blocks, height: y, model: model,
                         width: innerWidth, underline: underline || null };
        if (cache) {
            cache.layout = layout;
            region._textLayoutCache = cache;
        }
        return layout;
    }

    /* How many characters from the beginning of `layout`'s model fit in
     * `maxHeight` points, leaving whole lines: the cut a linked text frame
     * makes before the next frame continues the story. */
    static textFitOffset(layout, maxHeight) {
        const limit = Number(maxHeight);
        if (!(limit > 0.01))
            return 0;
        const top = layout.top || 0;
        let fit = 0;
        for (let i = 0; i < layout.blocks.length; i++) {
            const block = layout.blocks[i];
            const blockTop = top + block.y;
            if (blockTop >= limit - 0.01)
                return block.start;
            if (blockTop + block.height <= limit + 0.01) {
                fit = block.end;
                continue;
            }
            if (block.mixed) {
                const lines = block.mixed.lines;
                let end = block.start;
                for (let l = 0; l < lines.length; l++) {
                    const line = lines[l];
                    if (blockTop + line.top + line.height <= limit + 0.01)
                        end = line.end;
                    else
                        return end;
                }
                return end;
            }
            /* A point just past the limit lands in the first line that does
             * not fit (or at the start of it); its start offset is where the
             * next frame begins.  One Pango query is far cheaper than walking
             * offsets with Caret, each of which lays the whole block out. */
            const avail = limit - blockTop;
            const y = Math.min(block.height - 0.01, Math.max(0, avail) + 0.01);
            let local = block.start;
            try {
                local = block.start + Text.IndexAt(block.text, 0, y,
                                                   layout.font, block.options);
            } catch (error) {
                const fits = (offset) => {
                    const caret = Pdf.textCaret(layout, offset);
                    return !!caret && caret.y + caret.height <= limit + 0.01;
                };
                if (!fits(block.start))
                    return block.start;
                let lo = block.start, hi = block.end;
                while (lo + 1 < hi) {
                    const mid = Math.floor((lo + hi) / 2);
                    if (fits(mid))
                        lo = mid;
                    else
                        hi = mid;
                }
                local = hi;
            }
            return Math.max(block.start, Math.min(block.end, local));
        }
        return fit;
    }

    /* How wide the paragraph is with nothing wrapping it: its longest line,
     * bullets' indent included.  What a paragraph cannot be narrower than
     * without breaking a line it does not break now. */
    static textNaturalWidth(region, textStyles, mathStyles) {
        const layout = Pdf.textLayout(region, 100000, textStyles, null, null,
                                      mathStyles);
        let widest = 0;
        for (let i = 0; i < layout.blocks.length; i++) {
            const block = layout.blocks[i];
            const page = block.tocPage === null ||
                         block.tocPage === undefined ? 0 : 34;
            if (block.mixed) {
                let right = 0;
                for (let l = 0; l < block.mixed.lines.length; l++) {
                    const segments = block.mixed.lines[l].segments;
                    for (let s = 0; s < segments.length; s++)
                        right = Math.max(right,
                                         segments[s].x + segments[s].width);
                }
                widest = Math.max(widest, block.indent + right + page);
                continue;
            }
            const width = Text.Width(block.text, layout.font,
                                     { Markup: block.options.Markup });
            widest = Math.max(widest, block.indent + width + page);
        }
        const inset = Document.insetOf(region);
        return Math.ceil(widest + inset.left + inset.right);
    }

    /* A plain block's lines and vertical offsets as the sheet laid them
     * out: the same `Text.Lines` breaks, anchored where the caret of each
     * line begins.  Null for a markup block (its runs have one Pango
     * layout).  Drawing each line on the print surface with these positions
     * keeps the PDF's breaks and leading the sheet's even though the vector
     * surface measures without hinting. */
    static textLines(block, font, layout) {
        if (!block || !block.options || !(block.options.Width > 0))
            return null;
        if (block.mixed)
            return null;
        if (!block.options.Markup) {
            let lines = null;
            try {
                lines = Text.Lines(block.text, font, { Width: block.options.Width });
            } catch (error) {
                return null;
            }
            if (!Array.isArray(lines))
                return null;
            const out = [];
            const base = block.start || 0;
            let at = 0;
            for (let i = 0; i < lines.length; i++) {
                const line = lines[i];
                const caret = Text.Caret(block.text, at, font,
                                         { Width: block.options.Width });
                out.push({ text: line, y: caret ? caret.Y : 0,
                           width: Text.Width(line, font, {}),
                           start: base + at, end: base + at + line.length });
                at += line.length;
                if (i + 1 < lines.length && block.text[at] === "\n")
                    at++;
            }
            return out;
        }
        /* A markup block has no Text.Lines: read the same layout at its
         * visible offsets, then slice its markup for each line. */
        if (!layout || !layout.model || layout.underline)
            return null;
        const width = block.options.Width;
        let count = 1;
        try {
            count = Text.Measure(block.text, font,
                                 { Width: width, Markup: true }).Lines;
        } catch (error) {
            return null;
        }
        const startBlock = block.start || 0;
        const endBlock = block.end === undefined
                       ? layout.model.text.length : block.end;
        const plain = layout.model.text.slice(startBlock, endBlock);
        if (!count)
            return [];
        if (!plain.length)
            return [{ text: block.text, y: 0, width: 0,
                      start: startBlock, end: startBlock }];
        const out = [];
        let start = 0;
        for (let line = 0; line < count; line++) {
            const caret = Text.Caret(block.text, start, font,
                                     { Width: width, Markup: true });
            const y = caret ? caret.Y : 0;
            let next = plain.length;
            if (line + 1 < count && start < plain.length) {
                let lo = start + 1, hi = plain.length;
                while (lo < hi) {
                    const mid = Math.floor((lo + hi) / 2);
                    const at = Text.Caret(block.text, mid, font,
                                          { Width: width, Markup: true });
                    if (at && at.Y > y)
                        hi = mid;
                    else
                        lo = mid + 1;
                }
                next = lo;
            }
            const markup = Rich.markupRange(layout.model, startBlock + start,
                                            startBlock + next, null);
            out.push({ text: markup, y: y,
                       width: Text.Width(markup, font, { Markup: true }),
                       start: startBlock + start, end: startBlock + next });
            start = next;
        }
        return out;
    }

    static drawText(p, layout, x, y) {
        p.Font = layout.font;
        for (let i = 0; i < layout.blocks.length; i++) {
            const block = layout.blocks[i];
            const at = x + (layout.left || 0) + block.indent;
            const top = y + layout.top + (layout.valign || 0) + block.y;
            if (block.marker)
                p.Text(block.marker,
                       at + block.first - Pdf.markerGap - block.markerWidth,
                       top);
            if (block.mixed) {
                const mixed = block.mixed;
                for (let l = 0; l < mixed.lines.length; l++) {
                    const line = mixed.lines[l];
                    const lineTop = top + line.top;
                    for (let s = 0; s < line.segments.length; s++) {
                        const segment = line.segments[s];
                        if (segment.kind === "text") {
                            if (segment.markup) {
                                /* A math box leaves the painter's Font on its
                                 * own face: Push/Pop restores colour, pen and
                                 * transform, not Font. */
                                p.Font = layout.font;
                                p.Text(segment.markup, at + segment.x,
                                       lineTop + line.textTop,
                                       { Markup: true });
                            }
                            continue;
                        }
                        if (!segment.box || !(segment.box.w > 0) ||
                            !(segment.box.h > 0))
                            continue;
                        p.Push();
                        p.Translate(at + segment.x + segment.pad,
                                    lineTop + segment.top);
                        if (segment.color)
                            p.Color = segment.color;
                        p.Scale(mixed.scale);
                        segment.box.draw(p, 0, 0);
                        p.Pop();
                        p.Font = layout.font;
                    }
                }
            } else {
                const lines = Pdf.textLines(block, layout.font, layout);
                if (lines === null) {
                    p.Text(block.text, at, top, block.options);
                } else {
                    const lineOptions = block.options.Markup ? { Markup: true } : {};
                    for (let k = 0; k < lines.length; k++) {
                        let lineX = at;
                        if (block.options.Align === "Center")
                            lineX += (block.options.Width - lines[k].width) / 2;
                        else if (block.options.Align === "Right")
                            lineX += block.options.Width - lines[k].width;
                        if (lines[k].text)
                            p.Text(lines[k].text, lineX, top + lines[k].y, lineOptions);
                    }
                }
            }
            if (block.tocPage !== null && block.tocPage !== undefined) {
                const page = String(block.tocPage);
                const width = Text.Width(page, layout.font, {});
                p.Text(page, x + (layout.left || 0) +
                             (layout.width || 0) - width, top);
            }
        }
    }

    /* The block an offset of the model falls in: the first whose range holds
     * it, so the end of one paragraph is that paragraph's. */
    static textBlockAt(layout, offset) {
        const blocks = layout.blocks;
        for (let i = 0; i < blocks.length; i++)
            if (offset <= blocks[i].end)
                return blocks[i];
        return blocks[blocks.length - 1];
    }

    /* The line of a mixed block an offset is on: the one whose range holds
     * it, else the nearest one. */
    static mixedLineAt(block, offset) {
        const lines = block.mixed.lines;
        let best = lines[0], bestDistance = Infinity;
        for (let i = 0; i < lines.length; i++) {
            const line = lines[i];
            if (offset >= line.start && offset <= line.end)
                return line;
            const distance = offset < line.start ? line.start - offset
                                                 : offset - line.end;
            if (distance < bestDistance) {
                bestDistance = distance;
                best = line;
            }
        }
        return best;
    }

    static mixedCaret(layout, block, offset) {
        const off = Math.max(block.start, Math.min(block.end, offset));
        const line = Pdf.mixedLineAt(block, off);
        let x = line.offset || 0;
        let y = line.top + line.textTop;
        let height = line.textHeight;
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
                return { x: block.indent + segment.x +
                            segment.width * fraction,
                         y: layout.top + block.y + line.top + line.textTop,
                         height: line.textHeight };
            }
            if (segment.kind === "math") {
                const left = off <= segment.start ||
                             (off < segment.end &&
                              off - segment.start < segment.end - off);
                return { x: block.indent + segment.x +
                            (left ? 0 : segment.width),
                         y: layout.top + block.y + line.top + segment.top,
                         height: Math.max(1, segment.height) };
            }
            const local = Math.max(0, Math.min(segment.end - segment.start,
                                               off - segment.start));
            const caret = Text.Caret(segment.markup, local, layout.font,
                                     { Markup: true });
            x = segment.x + caret.X;
            y = line.top + line.textTop + caret.Y;
            height = caret.Height;
        }
        return { x: block.indent + x,
                 y: layout.top + block.y + y, height: height };
    }

    static mixedIndexAt(layout, block, x, y) {
        const mixed = block.mixed;
        const localX = x - block.indent;
        const localY = y - layout.top - block.y;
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
        for (let i = 0; i < line.segments.length; i++) {
            const segment = line.segments[i];
            if (localX < segment.x)
                return segment.start;
            if (localX <= segment.x + segment.width) {
                if (segment.kind === "math") {
                    return localX <= segment.x + segment.width / 2
                         ? segment.start : segment.end;
                }
                if (segment.space) {
                    const length = segment.end - segment.start;
                    if (!length)
                        return segment.end;
                    const fraction = Math.max(0, Math.min(1,
                        (localX - segment.x) / Math.max(1, segment.width)));
                    return segment.start + Math.round(fraction * length);
                }
                const local = Text.IndexAt(
                    segment.markup, localX - segment.x,
                    localY - line.top - line.textTop,
                    layout.font, { Markup: true });
                return segment.start +
                       Math.max(0, Math.min(segment.end - segment.start, local));
            }
        }
        const last = line.segments[line.segments.length - 1];
        return last.end;
    }

    static mixedSelection(layout, block, from, to) {
        const out = [];
        const lo = Math.min(from, to), hi = Math.max(from, to);
        if (hi <= lo)
            return out;
        const mixed = block.mixed;
        for (let l = 0; l < mixed.lines.length; l++) {
            const line = mixed.lines[l];
            if (line.end <= lo || line.start >= hi)
                continue;
            for (let s = 0; s < line.segments.length; s++) {
                const segment = line.segments[s];
                if (segment.end <= lo || segment.start >= hi)
                    continue;
                if (segment.kind === "math") {
                    out.push({ x: block.indent + segment.x,
                               y: layout.top + block.y + line.top + segment.top,
                               width: segment.width,
                               height: Math.max(1, segment.height) });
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
                    out.push({ x: block.indent + segment.x + segment.width * f0,
                               y: layout.top + block.y + line.top +
                                  line.textTop,
                               width: Math.max(1, segment.width * (f1 - f0)),
                               height: line.textHeight });
                    continue;
                }
                const boxes = Text.Bounds(segment.markup,
                                          a - segment.start,
                                          b - segment.start,
                                          layout.font, { Markup: true });
                for (let k = 0; k < boxes.length; k++)
                    out.push({ x: block.indent + segment.x + boxes[k].X,
                               y: layout.top + block.y + line.top +
                                  line.textTop + boxes[k].Y,
                               width: boxes[k].Width,
                               height: boxes[k].Height });
            }
        }
        return out;
    }

    /* Where the caret before `offset` is drawn, from the region's top-left:
     * `{ x, y, height }`. */
    static textCaret(layout, offset) {
        const block = Pdf.textBlockAt(layout, offset);
        let caret;
        if (block.mixed) {
            caret = Pdf.mixedCaret(layout, block, offset);
        } else {
            const native = Text.Caret(block.text,
                                      Math.max(0, offset - block.start),
                                      layout.font, block.options);
            caret = { x: block.indent + native.X,
                      y: layout.top + block.y + native.Y,
                      height: native.Height };
        }
        caret.x += layout.left || 0;
        caret.y += layout.valign || 0;
        return caret;
    }

    /* The model offset under a point given from the region's top-left.
     * Above the text is its start and below it is its end. */
    static textIndexAt(layout, x, y) {
        const px = x - (layout.left || 0);
        const py = y - (layout.valign || 0);
        const blocks = layout.blocks;
        let block = blocks[blocks.length - 1];
        for (let i = 0; i < blocks.length; i++) {
            if (py < layout.top + blocks[i].y + blocks[i].height) {
                block = blocks[i];
                break;
            }
        }
        if (block.mixed)
            return Pdf.mixedIndexAt(layout, block, px, py);
        const index = Text.IndexAt(block.text, px - block.indent,
                                   py - layout.top - block.y,
                                   layout.font, block.options);
        return block.start + index;
    }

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
            const line = Pdf.textLineAt(lines, offset);
            if (line) {
                const local = Math.max(0, Math.min(line.end - line.start,
                                                    offset - line.start));
                const origin = Pdf.textLineOrigin(block, layout, line);
                const font = Pdf.scaledFont(layout.font, factor);
                const options = block.options.Markup ? { Markup: true } : {};
                try {
                    const caret = Text.Caret(line.text, local, font, options);
                    if (caret) {
                        const out = { x: origin.x * factor + caret.X,
                                      y: origin.y * factor + caret.Y,
                                      height: caret.Height };
                        out.column = Pdf.caretColumn(
                            layout, line.text, line.start,
                            line.end - line.start, local, origin.x * factor,
                            font, factor, out.x, block.options.Markup);
                        return out;
                    }
                } catch (error) {
                }
            }
        } else if (block && block.mixed) {
            const caret = Pdf.mixedScreenCaret(layout, block, offset, factor);
            if (caret) {
                if (caret.column === undefined) {
                    const line = Pdf.mixedLineAt(block, offset);
                    const segment = (line.segments || []).find((one) =>
                        one.kind === "text" && !one.space &&
                        offset >= one.start && offset <= one.end);
                    if (segment && segment.markup) {
                        const origin = (layout.left || 0) + block.indent +
                                       segment.x;
                        const font = Pdf.scaledFont(layout.font, factor);
                        caret.column = Pdf.caretColumn(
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
        const cache = Pdf._glyphInk || (Pdf._glyphInk = new Map());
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
            const face = Pdf.styledFont(font, marksAt(index));
            if (!face)
                return null;
            const ink = Pdf.glyphInk(face, ch);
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
            const font = Pdf.scaledFont(layout.font, zoom);
            const startX = (left + block.indent + segment.x) * zoom;
            try {
                const caret = Text.Caret(segment.markup, local, font,
                                         { Markup: true });
                if (caret) {
                    const out = { x: startX + caret.X,
                                  y: (top + line.top + line.textTop) * zoom +
                                     caret.Y,
                                  height: caret.Height };
                    out.column = Pdf.caretColumn(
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
            const font = Pdf.scaledFont(layout.font, factor);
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
            const origin = Pdf.textLineOrigin(block, layout, line);
            const font = Pdf.scaledFont(layout.font, factor);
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
                const boxes = Pdf.mixedScreenSelection(layout, block, lo, hi,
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
            const font = Pdf.scaledFont(layout.font, factor);
            const options = block.options.Markup ? { Markup: true } : {};
            for (let l = 0; l < lines.length; l++) {
                const line = lines[l];
                const lineFrom = Math.max(a, line.start);
                const lineTo = Math.min(b, line.end);
                if (lineTo <= lineFrom)
                    continue;
                const origin = Pdf.textLineOrigin(block, layout, line);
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
        const font = Pdf.scaledFont(layout.font, zoom);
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

    /* The rectangles a selection of the model covers, from the region's
     * top-left: `{ x, y, width, height }[]`. */
    static textSelection(layout, from, to) {
        const out = [];
        const lo = Math.min(from, to), hi = Math.max(from, to);
        const left = layout.left || 0;
        const valign = layout.valign || 0;
        for (let i = 0; i < layout.blocks.length; i++) {
            const block = layout.blocks[i];
            if (block.mixed) {
                const boxes = Pdf.mixedSelection(layout, block, lo, hi);
                for (let k = 0; k < boxes.length; k++) {
                    boxes[k].x += left;
                    boxes[k].y += valign;
                    out.push(boxes[k]);
                }
                continue;
            }
            const a = Math.max(lo, block.start), b = Math.min(hi, block.end);
            if (a >= b)
                continue;
            const boxes = Text.Bounds(block.text, a - block.start, b - block.start,
                                      layout.font, block.options);
            for (let k = 0; k < boxes.length; k++)
                out.push({ x: left + block.indent + boxes[k].X,
                           y: layout.top + valign + block.y + boxes[k].Y,
                           width: boxes[k].Width, height: boxes[k].Height });
        }
        return out;
    }

    /* `name` comes from the file: a lookup that answers only for the styles
     * the table has, not for `toString`. */
    static textSpec(textStyles, name) {
        const styles = Document.textStylesResolved(textStyles);
        return Dictionary.Has(styles, name) ? Dictionary.Get(styles, name)
                                            : styles.body;
    }

    /* The inset above a text region's first line: none.  `Painter.Text`
     * draws from the layout's top, and Pango's first line already holds the
     * font's ascent, so the capitals of the 11 pt body start about 3 points
     * down -- beside a formula's, which is drawn 2 points down because its
     * box starts at the ink.  (The old 1.05 x size was the baseline offset
     * of text drawn at fixed sizes on its baseline.) */
    static textTop(spec) {
        return 0;
    }

    static height(region, width, style, textStyles) {
        const measure = Pdf.heights.get(region.type);
        return measure ? measure(region, width, style, textStyles) : 20;
    }

    /* A trailing `=` evaluates: the result belongs on the same line, after
     * the sign, not on a line of its own. */
    static isEvaluation(region) {
        if (!region || region.type !== "math" ||
            region.evaluate === false)
            return false;
        const source = String(region.source || "").trim();
        const arrow = source.slice(-1) === "→" || source.slice(-2) === "->";
        if (!source || (source[source.length - 1] !== "=" && !arrow))
            return false;
        const tail = source.slice(-2);
        if (!arrow && (tail === ":=" || tail === "<=" || tail === ">=" || tail === "!="))
            return false;
        try {
            const node = MathAst.parse(source);
            return node !== null && node.type === "eval";
        } catch (error) {
            return false;
        }
    }

    /* The pieces of a math region's drawing: the source box, the height its
     * line takes, and the result with the box it is set in.  `result.after`
     * is true when it follows the `=` on the same line, false when it is the
     * line under the source (an error).  `Pdf.kinds` draws these and
     * `Pdf.mathInkSize` measures them, so a rectangle measured from here is
     * the rectangle that is drawn. */
    static mathInk(region, style, p) {
        const sourceStyle = Document.mathStyleFor(region, style);
        const resultStyle = Document.resultStyle(style);
        const sourceText = region.source || "";
        const source = Pdf.mathBox(sourceText, sourceStyle, p) ||
                       { w: 0, h: 0, axis: 0 };
        const ink = {
            source: source,
            sourceStyle: sourceStyle,
            resultStyle: resultStyle,
            sourceHeight: Math.max(28,
                                   Pdf.mathHeight(sourceText, sourceStyle) + 4),
            result: null
        };
        const text = Pdf.result(region);
        if (text) {
            const shown = Pdf.shownResult(region);
            const box = Pdf.mathBox(shown, resultStyle, p);
            if (box)
                ink.result = { text: shown, box: box,
                               after: Pdf.isEvaluation(region) };
        }
        return ink;
    }

    /* The width and height of the ink a math region draws, from its top
     * left: the source, and the result beside it or under it. */
    static mathInkSize(ink) {
        let width = ink.source.w;
        let height = ink.source.h;
        if (ink.result) {
            if (ink.result.after) {
                width = ink.source.w + 10 + ink.result.box.w;
                height = Math.max(height + Pdf.overhang(ink), ink.result.box.h);
            } else {
                width = Math.max(width, 12 + ink.result.box.w);
                height = ink.sourceHeight + 4 + ink.result.box.h;
            }
        }
        return { width: width, height: height };
    }

    /* How far a result beside its formula would rise above the region,
     * centred on the formula's line (a matrix, a range's table): the
     * formula is set that much lower instead, so no ink is above the top. */
    static overhang(ink) {
        if (!ink.result || !ink.result.after)
            return 0;
        return Math.max(0, ink.result.box.axis - ink.source.axis);
    }

    /* An error is red; a result older than its region's inputs is amber. */
    static resultColor(region) {
        if (region && region.error)
            return "#a51d2d";
        if (region && region.warning)
            return "#8a6d00";
        if (Document.isStale(region))
            return "#8a6d00";
        return "#111111";
    }

    /* What a math region's result is drawn from: the Formatter's tree when
     * Numeric answered (with ≈ before it when its digits cannot be the
     * value), the region's LaTeX when it has some, else the result's text. */
    static shownResult(region) {
        const text = Pdf.result(region);
        if (!text)
            return text;
        if (region.resultTree && !region.error)
            return region.approximate
                ? { type: "unary", op: "≈", arg: region.resultTree }
                : region.resultTree;
        return region.format ? text : (region.latex || text);
    }

    static result(region) {
        if (region.type === "math" && region.evaluate === false)
            return "";
        /* with automatic calculation a region whose own formula changed
         * waits for its pass, a few frames, rather than show the answer of
         * the formula it was; without it the old answer stays, amber, until
         * Calculate (`Pdf.resultColor`) */
        if (Pdf.hideStale && Document.isStale(region))
            return "";
        if (region.error)
            return "Error: " + region.error;
        if (!region.result)
            return "";

        /* A definition says what is defined; it does not evaluate to a line
         * of its own.  The engine still keeps the value for the regions that
         * use the name. */
        if (region.definition)
            return "";
        /* Mathcad shows a result when the line asks for one with `=`; an
         * expression on its own is displayed, not evaluated. */
        if (region.type === "math" && !Pdf.isEvaluation(region))
            return "";
        let text = region.result;
        /* Numeric already wrote it in the format, on the value itself */
        if (region.format && !region.formatted)
            text = ResultFormat.text(text, region.format);
        return (region.approximate ? "≈ " : "") + text;
    }

    /* The fixed furniture of a sheet: squared paper, the title, an optional
     * header, the rule under it and the footer.  The window and the PDF call
     * the same function in page coordinates. */
    static drawTextLine(p, text, page, margins, y, align) {
        if (!text)
            return;
        const width = p.TextWidth(text);
        let x = margins.left;
        if (align === "center")
            x = (page.width - width) / 2;
        else if (align === "right")
            x = page.width - margins.right - width;
        p.Text(text, x, y);
    }

    static drawChrome(p, document, pageNumber, pages) {
        const page = Document.pageOf(document);
        const margins = Document.marginsOf(document);
        const grid = Document.gridOf(document);

        if (grid.show) {
            const step = grid.size * 72 / 25.4;
            const right = page.width - margins.right;
            const bottom = page.height - margins.bottom;
            p.LineWidth = 1;
            let n = 0;
            for (let x = margins.left; x <= right + 0.01; x += step) {
                p.Color = n % 5 === 0 ? "#dcdcdc" : "#efefef";
                p.MoveTo(x, margins.top);
                p.LineTo(x, bottom);
                p.Stroke();
                n++;
            }
            n = 0;
            for (let y = margins.top; y <= bottom + 0.01; y += step) {
                p.Color = n % 5 === 0 ? "#dcdcdc" : "#efefef";
                p.MoveTo(margins.left, y);
                p.LineTo(right, y);
                p.Stroke();
                n++;
            }
        }

        /* The mark sits on the paper, under the writing, so the sheet and
         * the PDF show the same page. */
        const numbered = Document.showsPageNumberOn(document, pageNumber);
        const watermark = Document.watermarkOf(document);
        if (watermark.enabled && watermark.text &&
            (numbered || !Document.hasPageNumberPlaceholder(watermark.text))) {
            const text = Document.pageText(watermark.text, document,
                                           pageNumber, pages);
            p.Push();
            p.ClipRectangle(0, 0, page.width, page.height);
            p.Translate(page.width / 2, page.height / 2);
            p.Rotate(watermark.angle);
            p.Font = Document.pageFont("Cantarell " + watermark.size);
            p.Color = "rgba(0,0,0," + watermark.opacity + ")";
            /* the text is placed by its top: half its width and half its
             * height back, so the middle of the line is the page's */
            const width = p.TextWidth(text);
            const height = p.TextHeight(text);
            if (!watermark.repeat) {
                p.Text(text, -width / 2, -height / 2);
            } else {
                /* a grid of marks, a gap apart, centred on the page's
                 * middle and wide enough for the turned page's corners */
                const across = width + watermark.gap;
                const down = height + watermark.gap;
                const reach = Math.sqrt(page.width * page.width +
                                        page.height * page.height) / 2;
                const columns = Math.ceil(reach / across);
                const rows = Math.ceil(reach / down);
                for (let j = -rows; j <= rows; j++)
                    for (let i = -columns; i <= columns; i++)
                        p.Text(text, i * across - width / 2,
                               j * down - height / 2);
            }
            p.Pop();
        }

        if (Document.showsHeaderOn(document, pageNumber)) {
            const header = Document.pageTextOf(document, "header");
            const headerText = Document.pageText(header.text, document,
                                                 pageNumber, pages);
            const headerNumbered = numbered ||
                !Document.hasPageNumberPlaceholder(header.text);
            if (header.enabled && headerText && headerNumbered) {
                p.Font = Document.pageFont("Cantarell 8");
                p.Color = "#666666";
                Pdf.drawTextLine(p, headerText, page, margins,
                                 Math.max(2, margins.top - 18), header.align);
            }

            /* The header and its rule live in the top margin, 4 points above
             * the text area, which is where the title and the objects start. */
            if (headerNumbered) {
                const rule = Math.max(14, margins.top - 4);
                p.LineWidth = 1;
                p.Color = "#bbbbbb";
                p.MoveTo(margins.left, rule);
                p.LineTo(page.width - margins.right, rule);
                p.Stroke();
            }
        }

        if (Document.showsFooterOn(document, pageNumber)) {
            const footer = Document.pageTextOf(document, "footer");
            const footerText = Document.pageText(footer.text, document,
                                                 pageNumber, pages);
            if (footer.enabled && footerText &&
                (numbered || !Document.hasPageNumberPlaceholder(footer.text))) {
                p.Font = Document.pageFont("Cantarell 8");
                p.Color = "#666666";
                Pdf.drawTextLine(p, footerText, page, margins, page.height - 20,
                                 footer.align);
            }
        }
    }

    /* The page each region lands on, with its y and the flags the editor
     * needs to draw a page separator.  `write` and the window share it. */
    static pageMap(document, options) {
        const page = Document.pageOf(document);
        const margins = Document.marginsOf(document);
        const width = page.width, height = page.height;
        /* The header and its rule live in the top margin; the objects start
         * at the margin's line, the same as the title. */
        const top = Document.contentTop(document) - margins.top, bottom = 36;
        const usable = height - margins.top - margins.bottom;
        let current = 1;
        let y = margins.top + top;
        const map = [];

        for (let i = 0; i < document.regions.length; i++) {
            const region = document.regions[i];
            if (region.type === "pagebreak") {
                if (y > margins.top + top) {
                    current++;
                    y = margins.top + top;
                }
                map.push({ page: current, y: y, height: 0,
                           startsPage: true, pagebreak: true });
                continue;
            }
            /* A frame reaches outside its content box (its padding and half
             * its lines), so the flow gives the content the room that leaves
             * the border box between the margins and clear of its
             * neighbours. */
            const out = Document.frameOutsets(region);
            const across = width - margins.left - margins.right -
                           out.left - out.right;
            let regionHeight = Pdf.height(region, across,
                                          document.mathStyles,
                                          document.textStyles);
            /* The window editing a region on the page reserves the room the
             * live editor takes, so the sheet below it reflows instead of
             * being hidden under the editor. */
            if (options && options.inlineIndex === i &&
                options.inlineHeight > regionHeight)
                regionHeight = options.inlineHeight;
            let startsPage = false;
            if (y + out.top + regionHeight + out.bottom > margins.top + usable) {
                current++;
                y = margins.top + top;
                startsPage = true;
            }
            /* A heading goes with what it heads: its paragraphs and the
             * first figure or formula after them.  When they do not fit
             * below it, and together are not most of a page, the heading
             * starts the next page instead of closing this one. */
            if (!startsPage && y > margins.top + top && region.type === "text" &&
                region.style === "heading") {
                let block = regionHeight;
                for (let k = i + 1; k < document.regions.length; k++) {
                    const next = document.regions[k];
                    if (next.type === "pagebreak" ||
                        (next.type === "text" && (next.style === "heading" || next.style === "title")))
                        break;
                    block += 8 + Pdf.height(next, width - margins.left - margins.right,
                                            document.mathStyles, document.textStyles);
                    if (next.type !== "text")
                        break;
                }
                if (block <= usable * 0.6 && y + block > margins.top + usable) {
                    current++;
                    y = margins.top + top;
                    startsPage = true;
                }
            }
            map.push({ page: current, y: y + out.top, height: regionHeight,
                       x: margins.left + out.left, width: across,
                       startsPage: startsPage, pagebreak: false });
            y += out.top + regionHeight + out.bottom + 8;
        }
        return { pages: Math.max(1, current), map: map,
                 width: width, height: height,
                 margins: margins, margin: margins.left,
                 top: top, bottom: bottom, usable: usable };
    }

    static pageCount(document) {
        return Document.pageCount(document);
    }

    /* A repeated region as this page draws it.  Text placeholders
     * `{title}`, `{page}` and `{pages}` take this page's values, as the
     * header and footer do; the region in the document keeps its template. */
    static repeatedRegion(region, document, pageNumber, pages) {
        if (!region || region.type !== "text" ||
            !Document.repeatsOnFollowingPages(region))
            return region;
        let source = region.source || "";
        let rich = region.rich === true;
        if (region._flow && region._flow.model) {
            rich = region._flow.rich === true;
            source = Rich.serialize(region._flow.model, rich);
        }
        const template = source;
        if (!Document.showsPageNumberOn(document, pageNumber) &&
            Document.hasPageNumberPlaceholder(template))
            return null;
        if (template.indexOf("{page}") < 0 &&
            template.indexOf("{pages}") < 0 &&
            template.indexOf("{title}") < 0)
            return region;
        const copy = { ...region };
        delete copy._flow;
        delete copy._textLayoutCache;
        delete copy._textFlowModel;
        delete copy._textFlowMeasure;
        copy.source = Document.pageText(template, document, pageNumber, pages);
        copy.rich = rich;
        return copy;
    }

    /* One sheet, at the document's own size or scaled into the paper the
     * printer gives.  `write` and `Printer` share this body. */
    static drawPage(p, document, pageNumber, width, height, engine) {
        if (typeof TextFlow !== "undefined")
            TextFlow.resolve(document);
        const page = Document.pageOf(document);
        const pageW = page.width, pageH = page.height;
        const scale = Math.min(width / pageW, height / pageH);
        const pages = Pdf.pageCount(document);

        p.Antialias = true;
        p.Push();
        p.Translate((width - pageW * scale) / 2,
                    (height - pageH * scale) / 2);
        p.Scale(scale);

        Pdf.drawChrome(p, document, pageNumber, pages);

        for (let i = 0; i < document.regions.length; i++) {
            const region = document.regions[i];
            const geometry = Document.geometryOf(region);
            if (!geometry || region.type === "pagebreak")
                continue;
            const repeated = Document.repeatsOnFollowingPages(region);
            if (repeated ? !Document.repeatsOnPage(region, pageNumber)
                         : geometry.page !== pageNumber)
                continue;
            const drawRegion = repeated
                ? Pdf.repeatedRegion(region, document, pageNumber, pages)
                : region;
            if (!drawRegion)
                continue;
            Pdf.draw(p, drawRegion, geometry.y, geometry.width, engine,
                     geometry.x, document.mathStyles, document.textStyles);
        }

        p.Pop();
    }

    /* A bookmark's name from its words: lower case ASCII, hyphens for the
     * spaces and punctuation, `-2` and so on when two headings repeat. */
    static anchorName(text, used) {
        const map = { "á": "a", "à": "a", "ä": "a", "â": "a", "ã": "a",
                      "é": "e", "è": "e", "ë": "e", "ê": "e",
                      "í": "i", "ì": "i", "ï": "i", "î": "i",
                      "ó": "o", "ò": "o", "ö": "o", "ô": "o", "õ": "o",
                      "ú": "u", "ù": "u", "ü": "u", "û": "u",
                      "ñ": "n", "ç": "c" };
        const lower = String(text === undefined || text === null ? "" : text)
                      .toLowerCase();
        let plain = "";
        for (let i = 0; i < lower.length; i++)
            plain += map[lower[i]] !== undefined ? map[lower[i]] : lower[i];
        let name = new Regex(/[^a-z0-9]+/).Replace(plain, "-");
        name = new Regex(/^-+|-+$/).Replace(name, "");
        if (!name)
            name = "section";
        let unique = name;
        let count = 2;
        while (used[unique] === true) {
            unique = name + "-" + count;
            count++;
        }
        used[unique] = true;
        return unique;
    }

    /* The visible first line of a text region, which is what a bookmark
     * calls it. */
    static bookmarkLabel(region, document) {
        const model = Rich.parse(region.source || "", region.rich);
        const lines = model.text.split("\n");
        for (let i = 0; i < lines.length; i++) {
            if (lines[i].trim())
                return lines[i].trim();
        }
        return region.style === "title" ? (document.title || "Untitled") : "";
    }

    /* The bookmarks of a paper: its title and every heading, in document
     * order.  The destinations an internal link can use also include every
     * region's own tag, which does not become an outline entry.  `anchors` is
     * keyed by the name a link writes: a heading's slug or a region's tag. */
    static outlineOf(document) {
        if (typeof TextFlow !== "undefined")
            TextFlow.resolve(document);
        const used = {};
        const anchors = {};
        const order = [];
        const destinations = [];
        for (let i = 0; i < document.regions.length; i++) {
            const region = document.regions[i];
            if (region.toc === true || region.type !== "text" ||
                (region.style !== "title" && region.style !== "heading") ||
                (region._flow && region._flow.head !== undefined &&
                 region._flow.head !== i))
                continue;
            const geometry = Document.geometryOf(region);
            if (!geometry)
                continue;
            const label = Pdf.bookmarkLabel(region, document);
            if (!label)
                continue;
            const name = Pdf.anchorName(label, used);
            const item = { name: name, label: label, page: geometry.page,
                           x: geometry.x, y: geometry.y, region: region };
            anchors[name] = item;
            order.push(item);
            destinations.push(item);
        }
        if (order.length === 0) {
            const margins = Document.marginsOf(document);
            const item = { name: "title", label: document.title || "Untitled",
                           page: 1, x: margins.left, y: margins.top };
            order.push(item);
            anchors.title = item;
            destinations.push(item);
        } else if (!Dictionary.Has(anchors, "title")) {
            /* `#title` is the first bookmark when no heading took the name. */
            anchors.title = order[0];
        }
        const tags = new Map();
        for (let i = 0; i < document.regions.length; i++) {
            const region = document.regions[i];
            const tag = Document.tagValue(region.tag);
            if (!tag || tags.has(tag))
                continue;
            const geometry = Document.geometryOf(region);
            if (!geometry)
                continue;
            tags.set(tag, true);
            const item = { name: Pdf.anchorName(tag, used), label: tag,
                           tag: tag, page: geometry.page,
                           x: geometry.x, y: geometry.y };
            anchors[tag] = item;
            destinations.push(item);
        }
        return { order: order, anchors: anchors, destinations: destinations };
    }

    /* The entries of a live table of contents, in outline order: the title
     * and every heading.  A tag is not needed for either, and tagged regions
     * that are not headings do not enter the index. */
    static tocEntries(document) {
        const outline = Pdf.outlineOf(document);
        const out = [];
        for (let i = 0; i < outline.order.length; i++) {
            const item = outline.order[i];
            out.push({ label: item.label, target: item.name,
                       page: item.page });
        }
        return out;
    }

    /* One line of a table of contents, escaped for the link's label. */
    static tocLabel(text) {
        let label = String(text === undefined || text === null ? "" : text)
                    .split("\n")[0].trim();
        if (label.length > 80)
            label = label.slice(0, 77) + "…";
        return label.split("\\").join("\\\\")
                    .split("[").join("\\[")
                    .split("]").join("\\]");
    }

    /* Text for a table of contents' own title, escaped for the rich
     * source. */
    static richLiteral(text) {
        return String(text === undefined || text === null ? "" : text)
               .split("\\").join("\\\\")
               .split("*").join("\\*")
               .split("_").join("\\_")
               .split("~").join("\\~")
               .split("^").join("\\^")
               .split("[").join("\\[")
               .split("]").join("\\]");
    }

    /* The source of a table of contents: its own bold heading and one link
     * per entry.  The page numbers are drawn in a column of their own by
     * `textLayout`; the source keeps only what a link needs. */
    static tocSource(document, region) {
        const entries = Pdf.tocEntries(document);
        const lines = [];
        const title = Document.tocTitleValue(region ? region.tocTitle : "");
        if (title)
            lines.push("**" + Pdf.richLiteral(title) + "**");
        if (!entries.length) {
            lines.push("No headings or tags yet.");
            return lines.join("\n");
        }
        for (let i = 0; i < entries.length; i++)
            lines.push("[" + Pdf.tocLabel(entries[i].label) + "](#" +
                       entries[i].target + ")");
        return lines.join("\n");
    }

    /* One page per source line, with `null` for the title line so the block
     * and its number are the same index. */
    static tocPageNumbers(document, region) {
        const pages = [];
        if (Document.tocTitleValue(region ? region.tocTitle : ""))
            pages.push(null);
        const entries = Pdf.tocEntries(document);
        for (let i = 0; i < entries.length; i++)
            pages.push(entries[i].page);
        if (!entries.length)
            pages.push(null);
        return pages;
    }

    /* Bring every table of contents up to date with the title and headings,
     * and let its height follow the entries.  Called by a rebuild and before
     * a PDF or a bitmap, so a paper opened from disk has current contents. */
    static refreshToc(document) {
        if (!document)
            return false;
        let found = false;
        for (let i = 0; i < document.regions.length; i++)
            if (document.regions[i].type === "text" &&
                document.regions[i].toc === true)
                found = true;
        if (!found)
            return false;
        let changed = false;
        for (let i = 0; i < document.regions.length; i++) {
            const region = document.regions[i];
            if (region.type !== "text" || region.toc !== true)
                continue;
            const source = Pdf.tocSource(document, region);
            if (region.source !== source) {
                region.source = source;
                changed = true;
            }
            region.tocPages = Pdf.tocPageNumbers(document, region);
            const geometry = Document.geometryOf(region);
            if (!geometry)
                continue;
            const height = Pdf.height(region, geometry.width,
                                      document.mathStyles, document.textStyles);
            if (height > 0 && height !== geometry.height) {
                region.height = height;
                changed = true;
            }
        }
        return changed;
    }

    /* Only a web or mail link becomes an annotation.  A file:, data: or
     * javascript: target is left as text: a paper must not carry a click
     * that opens something the reader did not ask for. */
    static externalLink(target) {
        const text = String(target === undefined || target === null
                            ? "" : target).trim();
        if (new Regex(/^https?:/, { IgnoreCase: true }).IsMatch(text) ||
            new Regex(/^mailto:/, { IgnoreCase: true }).IsMatch(text))
            return text.split("'").join("%27");
        return "";
    }

    /* Every link in a text region, as the clickable rectangles it covers on
     * the page.  A link is `[label](target)`: `https://…` opens outside,
     * `#name` goes to a bookmark and `#page:3` to a page. */
    static linkAreas(document, geometry, region, anchors) {
        const model = region._flow && region._flow.model
                    ? region._flow.model
                    : Rich.parse(region.source || "", region.rich);
        if (!model.links || model.links.length === 0)
            return [];
        const layout = Pdf.textLayout(region, geometry.width,
                                      document.textStyles, model, null,
                                      document.mathStyles);
        const areas = [];
        for (let l = 0; l < model.links.length; l++) {
            const link = model.links[l];
            const target = String(link.target || "").trim();
            if (!target)
                continue;
            let uri = null, dest = null, toPage = 0;
            if (target[0] === "#") {
                const pageTarget = target.slice(0, 6) === "#page:"
                                 ? Number(target.slice(6)) : 0;
                if (pageTarget >= 1) {
                    toPage = pageTarget;
                } else {
                    const name = target.slice(1);
                    if (Dictionary.Has(anchors, name))
                        dest = anchors[name].name;
                    else
                        continue;
                }
            } else {
                uri = Pdf.externalLink(target);
                if (!uri)
                    continue;
            }
            const boxes = Pdf.textSelection(layout, link.start, link.end);
            for (let k = 0; k < boxes.length; k++) {
                const box = boxes[k];
                if (!(box.width > 0) || !(box.height > 0))
                    continue;
                const area = { Page: geometry.page,
                               X: geometry.x + box.x,
                               Y: geometry.y + box.y,
                               Width: box.width, Height: box.height };
                if (uri)
                    area.Uri = uri;
                else if (dest)
                    area.Dest = dest;
                else {
                    area.ToPage = toPage;
                    area.ToX = 0;
                    area.ToY = 0;
                }
                areas.push(area);
            }
        }
        return areas;
    }

    /* The metadata, outline, destinations and links `Drawing.SavePdf`
     * writes beside the pages. */
    static exportOptions(document) {
        Pdf.refreshToc(document);
        if (typeof TextFlow !== "undefined")
            TextFlow.resolve(document);
        const outline = Pdf.outlineOf(document);
        const options = {
            Metadata: { Title: document.title || "Untitled",
                        Creator: "Bintana Math Papper" },
            Outline: [],
            Destinations: [],
            Links: []
        };
        if (document.author)
            options.Metadata.Author = document.author;
        if (document.subject)
            options.Metadata.Subject = document.subject;
        if (document.keywords)
            options.Metadata.Keywords = document.keywords;
        for (let i = 0; i < outline.order.length; i++) {
            const item = outline.order[i];
            options.Outline.push({ Title: item.label, Page: item.page,
                                   X: item.x, Y: item.y, Open: true });
        }
        for (let i = 0; i < outline.destinations.length; i++) {
            const item = outline.destinations[i];
            options.Destinations.push({ Name: item.name, Page: item.page,
                                        X: item.x, Y: item.y });
        }
        for (let i = 0; i < document.regions.length; i++) {
            const region = document.regions[i];
            if (region.type !== "text")
                continue;
            const geometry = Document.geometryOf(region);
            if (!geometry)
                continue;
            const areas = Pdf.linkAreas(document, geometry, region,
                                        outline.anchors);
            for (let k = 0; k < areas.length; k++)
                options.Links.push(areas[k]);
        }
        return options;
    }

    /* The PDF draws the objects where the document says they are.  A
     * document from the old flow format is given coordinates first, from the
     * same map it printed with, so its pages do not move. */
    static write(path, document, engine) {
        if (Document.needsFlow(document) && engine)
            engine.evaluateDocument(document);
        Pdf.refreshToc(document);
        Document.placeFlow(document);
        const pages = Pdf.pageCount(document);
        const page = Document.pageOf(document);
        Drawing.SavePdf(path, page.width, page.height, pages, (p, pageNumber) => {
            Pdf.drawPage(p, document, pageNumber, page.width, page.height,
                         engine);
        }, Pdf.exportOptions(document));
        return pages;
    }

    /* One page as a `Bitmap`, at `scale` times its points (2 is 144 dpi).
     * The same page the PDF draws -- chrome, grid, header and footer -- with a
     * white sheet under it, and no file in between. */
    static pageBitmap(document, pageNumber, scale, engine) {
        if (Document.needsFlow(document) && engine)
            engine.evaluateDocument(document);
        Pdf.refreshToc(document);
        Document.placeFlow(document);
        const page = Document.pageOf(document);
        const pages = Pdf.pageCount(document);
        const number = Math.max(1, Math.min(pages, Math.floor(pageNumber || 1)));
        const k = scale > 0 ? scale : 2;
        const width = Math.max(1, Math.round(page.width * k));
        const height = Math.max(1, Math.round(page.height * k));
        const draw = (p, w, h) => {
            p.Color = "#ffffff";
            p.Rectangle(0, 0, w, h);
            p.Fill();
            Pdf.drawPage(p, document, number, w, h, engine);
        };
        return typeof Drawing.ToBitmap === "function"
             ? Drawing.ToBitmap(width, height, draw)
             : Bitmap.FromBytes(Drawing.ToPng(width, height, draw));
    }

    /* One region as a `Bitmap`, white under it, at `scale` times its page
     * size: what the PDF draws for a graph, a text, a formula, a table, a
     * matrix or a solve/ODE block. */
    static regionBitmap(document, region, width, height, scale, engine) {
        if (typeof TextFlow !== "undefined")
            TextFlow.resolve(document);
        const k = scale > 0 ? scale : 2;
        const w = Math.max(1, Math.round((width || 480) * k));
        const h = Math.max(1, Math.round((height || 300) * k));
        const draw = (p, pw, ph) => {
            p.Color = "#ffffff";
            p.Rectangle(0, 0, pw, ph);
            p.Fill();
            p.Push();
            p.Scale(k);
            Pdf.draw(p, region, 0, width || 480, engine, 0,
                     document.mathStyles, document.textStyles);
            p.Pop();
        };
        return typeof Drawing.ToBitmap === "function"
             ? Drawing.ToBitmap(w, h, draw)
             : Bitmap.FromBytes(Drawing.ToPng(w, h, draw));
    }

    /* The box a region's frame surrounds: the same rectangle the sheet
     * shows (`SheetGeometry.regionRect`): a formula is its ink plus air,
     * with a small minimum, and every other region is its placed size. */
    static frameBox(region, width, style, textStyles, p) {
        if (region.type === "math") {
            const ink = Pdf.mathInkSize(Pdf.mathInk(region, style, p));
            return { width: Math.max(60, ink.width + 3),
                     height: Math.max(12, ink.height + 3) };
        }
        let height = Number(region.height);
        if (!Document.finite(height) || !(height > 0))
            height = Pdf.height(region, width, style, textStyles);
        return { width: width, height: Math.max(0, height) };
    }

    /* The rectangle the fill and border actually cover: the content box
     * plus the frame's padding on every side. */
    static frameRect(region, x, y, width, style, textStyles, p, frame) {
        const box = Pdf.frameBox(region, width, style, textStyles, p);
        const value = frame || Document.frameValue(region.frame);
        const pad = value && value.padding ? value.padding : 0;
        return { x: x - pad, y: y - pad,
                 width: box.width + 2 * pad,
                 height: box.height + 2 * pad };
    }

    static drawFrameFill(p, frame, x, y, width, height) {
        if (!frame || !frame.fill || !(width > 0) || !(height > 0))
            return;
        p.Push();
        p.Color = frame.fill;
        p.Rectangle(x, y, width, height);
        p.Fill();
        p.Pop();
    }

    static drawFrameLines(p, frame, x, y, width, height) {
        if (!frame || !(width > 0) || !(height > 0))
            return;
        const right = x + width, bottom = y + height;
        p.Push();
        p.LineDash = [];
        const sides = [
            ["top", x, y, right, y],
            ["bottom", x, bottom, right, bottom],
            ["left", x, y, x, bottom],
            ["right", right, y, right, bottom]
        ];
        for (let i = 0; i < sides.length; i++) {
            const side = sides[i];
            const line = frame[side[0]];
            if (!line)
                continue;
            p.LineWidth = line.width;
            p.Color = line.color;
            p.MoveTo(side[1], side[2]);
            p.LineTo(side[3], side[4]);
            p.Stroke();
        }
        p.Pop();
    }

    static draw(p, region, y, width, engine, margin, style, textStyles) {
        const x = margin === undefined ? 48 : margin;
        const write = Pdf.kinds.get(region.type);
        if (!write)
            return;
        const frame = Document.frameValue(region.frame);
        let box = null;
        if (frame) {
            box = Pdf.frameRect(region, x, y, width, style, textStyles, p,
                                frame);
            Pdf.drawFrameFill(p, frame, box.x, box.y, box.width, box.height);
        }
        write(p, region, y, width, engine, x, style, textStyles);
        if (frame)
            Pdf.drawFrameLines(p, frame, box.x, box.y, box.width, box.height);
    }
}


/* One measure per region kind: the table `height` reads, so adding a kind is one entry here and not another branch. */
Pdf.heights = new Map([
    ["pagebreak", (region, width, style, textStyles) => {
        return 0;
    }],
    ["separator", (region, width, style, textStyles) => {
        return 16;
    }],
    ["math", (region, width, style, textStyles) => {
        const sourceStyle = Document.mathStyleFor(region, style);
        const resultStyle = Document.resultStyle(style);
        /* the line a formula takes is its ink and a little air, so lines
         * typed one under the other read as lines, not as islands; a result
         * on a line of its own (an error) adds that line */
        const source = Pdf.mathHeight(region.source || "", sourceStyle);
        if (Pdf.isEvaluation(region) && Pdf.result(region)) {
            const shown = Pdf.shownResult(region);
            return Math.max(22, source + 8,
                            Pdf.mathHeight(shown, resultStyle) + 8);
        }
        let result = 0;
        if (Pdf.result(region)) {
            result = region.latex
                   ? Pdf.mathHeight(region.latex, resultStyle) + 6
                   : 24;
        }
        return Math.max(22, source + 8) + result;
    }],
    ["text", (region, width, style, textStyles) => {
        const layout = Pdf.textLayout(region, width === undefined ? 499 : width,
                                      textStyles, null, null, style);
        const inset = Document.insetOf(region);
        return layout.top + layout.height + inset.bottom;
    }],
    ["table", (region, width, style, textStyles) => {
        return Tabular.height(region, width, textStyles);
    }],
    ["image", (region, width, style, textStyles) => {
        try {
            return Raster.height(region, width);
        } catch (error) {
            return 24;
        }
    }],
    ["plot", (region, width, style, textStyles) => {
        return region.height > 0 ? region.height : 226;
    }],
    ["plot3d", (region, width, style, textStyles) => {
        /* each panel past the first asks for a taller figure */
        const panels = Array.isArray(region.panels) ? region.panels.length : 1;
        return region.height > 0 ? region.height
             : Math.round(width * (0.6 + 0.2 * Math.max(0, panels - 1)));
    }],
    ["solve", (region, width, style, textStyles) => {
        const rows = 4 + Pdf.rowsHeight(Pdf.solveRows(region, style));
        const residual = region.residual
                       ? Pdf.lines(region.residual).length : 0;
        const diagnostics = region.diagnostics
                          ? Pdf.lines(region.diagnostics).length : 0;
        return rows + 6 + (residual ? residual * 12 + 4 : 0) +
               diagnostics * 12;
    }],
    ["ode", (region, width, style, textStyles) => {
        const curve = (region.series && region.series.length > 0 &&
                       region.series[0].length > 1) ||
                      (region.samples && region.samples.length > 1);
        return (curve ? 226 : 48) + Pdf.odeLift(region, style) +
               (region.initialNote ? 14 : 0) +
               (region.records ? region.records.length * 16 : 0);
    }],
]);


/* One writer per region kind: the table `draw` reads, so adding a kind is one entry here and not another branch. */
Pdf.kinds = new Map([
    ["pagebreak", (p, region, y, width, engine, x, style, textStyles) => {
        return;
    }],
    ["separator", (p, region, y, width, engine, x, style, textStyles) => {
        const height = Number(region.height) > 0 ? Number(region.height) : 16;
        const middle = y + height / 2;
        p.Push();
        p.Color = "#808080";
        p.LineWidth = 0.75;
        p.MoveTo(x, middle);
        p.LineTo(x + width, middle);
        p.Stroke();
        p.Pop();
    }],
    ["math", (p, region, y, width, engine, x, style, textStyles) => {
        const ink = Pdf.mathInk(region, style, p);
        /* the box this painter draws in page points: the sheet's selection
         * and hit area read it (PaperForm.regionContent) */
        region.inkBox = Pdf.mathInkSize(ink);
        const sourceStyle = ink.sourceStyle;
        const resultStyle = ink.resultStyle;
        if (region.error) {
            sourceStyle.color = "#a51d2d";
            resultStyle.color = "#a51d2d";
        }
        p.Color = sourceStyle.color || "#333333";
        const down = Pdf.overhang(ink);
        Pdf.drawMath(p, x, y + 2 + down, region.source || "", width,
                     ink.sourceHeight, sourceStyle);

        if (!ink.result)
            return;
        if (ink.result.after) {
            const rx = x + ink.source.w + 10;
            const ry = y + 2 + down + ink.source.axis - ink.result.box.axis;
            p.Color = Pdf.resultColor(region);
            Pdf.drawMath(p, rx, ry, ink.result.text,
                         Math.max(40, width - ink.source.w - 10),
                         ink.result.box.h + 4, resultStyle);
            return;
        }

        const result = Pdf.result(region);
        if (region.latex) {
            p.Color = sourceStyle.color || "#111111";
            Pdf.drawMath(p, x + 12, y + ink.sourceHeight + 4,
                         region.latex, width - 12,
                         Pdf.mathHeight(region.latex, resultStyle) + 4,
                         resultStyle);
        } else {
            p.Font = Document.pageFont("Cantarell Bold 10");
            p.Color = Pdf.resultColor(region);
            p.Text(result, x + 12, y + ink.sourceHeight + 4);
        }
        return;
    }],
    ["text", (p, region, y, width, engine, x, style, textStyles) => {
        p.Color = region.style === "body" ? "#222222" : "#111111";
        Pdf.drawText(p, Pdf.textLayout(region, width, textStyles, null, null,
                                       style), x, y);
        return;
    }],
    ["solve", (p, region, y, width, engine, x, style, textStyles) => {
        /* the equations and the answer set as formulas, the way a math
         * region sets them; the residual and diagnostics stay small print */
        const row = Pdf.drawRows(p, Pdf.solveRows(region, style), x, y + 4,
                                 width, Pdf.resultColor(region));
        let next = row + 6;
        if (region.residual) {
            const residuals = Pdf.lines(region.residual);
            p.Font = Document.pageFont("Monospace 9");
            p.Color = "#333333";
            for (let i = 0; i < residuals.length; i++)
                p.Text(residuals[i], x + 12, next + i * 12);
            next += residuals.length * 12 + 4;
        }
        if (region.diagnostics) {
            const diagnostics = Pdf.lines(region.diagnostics);
            p.Font = Document.pageFont("Monospace 8");
            p.Color = "#333333";
            for (let i = 0; i < diagnostics.length; i++)
                p.Text(diagnostics[i], x + 12, next + i * 12);
        }
        return;
    }],
    ["ode", (p, region, y, width, engine, x, style, textStyles) => {
        /* one equation is set as a formula, y′ = …, in the paper's math
         * style, and what follows moves down by what it is taller than the
         * line; a system or a DAE stays written out */
        const order = region.order || 1;
        const expression = String(region.expression || "").trim();
        const equation = Pdf.odeEquation(region);
        p.Font = Document.pageFont("Monospace 10");
        p.Color = "#333333";
        if (equation) {
            const mathStyle = Document.mathStyleFor(null, style);
            mathStyle.color = "#333333";
            const lift = Pdf.odeLift(region, style);
            Pdf.drawMath(p, x, y + 1, equation, width - 60, 20 + lift,
                         mathStyle);
            if (region.stiff) {
                p.Font = Document.pageFont("Cantarell 9");
                p.Color = "#666666";
                const box = Pdf.mathBox(equation, mathStyle, p);
                p.Text("stiff", x + (box ? box.w : 80) + 12,
                       y + 1 + (box ? box.h / 2 : 10) - 6);
            }
            y += lift;
            p.Font = Document.pageFont("Monospace 10");
            p.Color = "#333333";
        } else
            p.Text(region.dae
                   ? "F = 0"
                   : "y" + "'".repeat(order) + " = " + expression +
                     (region.stiff ? "  [stiff]" : ""), x, y + 12);
        const end = Engine.finite(region.xmax)
                  ? region.xmax : Number(region.x1);
        const endText = SolveBlock.formatSolveValue(end) +
                        (region.xUnit ? " " + region.xUnit : "");
        let initial = region.dae
            ? ", y1(" + region.x0 + ") = " + region.y0
            : ", y(" + region.x0 + ") = " + region.y0;
        if (!region.dae && (region.order || 1) > 1) {
            const derivatives = String(region.dy0 || "").split(",")
                .map((value) => value.trim());
            for (let i = 1; i < (region.order || 1); i++)
                initial += ", y" + "'".repeat(i) + "(" + region.x0 +
                           ") = " + (derivatives[i - 1] || "");
        }
        /* run to both sides of x0: its two ends */
        const both = Engine.finite(region.xmin) && Engine.finite(region.xmax) &&
                     region.xmin < Number(region.x0) && Number(region.x0) < region.xmax;
        const range = both
            ? SolveBlock.formatSolveValue(region.xmin) + " .. " + endText
            : region.x0 + " .. " + endText;
        p.Text("x " + range + initial, x, y + 28);
        const result = Pdf.result(region);
        const hasCurve = (region.series && region.series.length > 0 &&
                          region.series[0].length > 1) ||
                         (region.samples && region.samples.length > 1);
        if (region.series && region.series.length > 0 &&
            region.series[0].length > 1) {
            /* no title: the lines above write the equation, and a
             * title at the canvas top ran into them */
            Pdf.drawCanvas(p, x, y + 32, width, 168, (w, h) =>
            Plot.drawSeries(p, w, h, region.series,
                            region.xmin, region.xmax,
                            region.xUnit ? "(x in " + region.xUnit + ")" : "",
                            region.legend || region.names,
                            region.markers));
        } else if (region.samples && region.samples.length > 1) {
            Pdf.drawCanvas(p, x, y + 32, width, 168, (w, h) =>
                Plot.drawSamples(p, w, h, region.samples,
                                 region.xmin, region.xmax, ""));
        }
        let row = hasCurve ? y + 204 : y + 48;
        if (result) {
            p.Font = Document.pageFont("Cantarell Bold 10");
            p.Color = Pdf.resultColor(region);
            p.Text(result, x + 12, row);
        }
        let recordRow = row + 16;
        if (region.initialNote) {
            p.Font = Document.pageFont("Cantarell 9");
            p.Color = "#666666";
            p.Text(region.initialNote, x + 12, row + 14);
            recordRow += 14;
        }
        const records = region.records || [];
        if (records.length) {
            p.Font = Document.pageFont("Monospace 9");
            p.Color = "#333333";
            for (let i = 0; i < records.length; i++)
                p.Text(records[i], x + 12, recordRow + i * 14);
        }
        return;
    }],
    ["table", (p, region, y, width, engine, x, style, textStyles) => {
        p.Push();
        p.Translate(x, y);
        Tabular.draw(p, width, Pdf.height(region, width, style, textStyles),
                     region, textStyles, 1);
        p.Pop();
        return;
    }],
    ["image", (p, region, y, width, engine, x, style, textStyles) => {
        const imageHeight = region.height > 0 ? region.height
                                               : Raster.height(region, width);
        p.Push();
        p.Translate(x, y);
        try {
            Raster.draw(p, region, 0, 0, width, imageHeight);
        } catch (error) {
            p.Font = Document.pageFont("Cantarell 9");
            p.Color = "#a51d2d";
            p.Text("Image: " + Engine.message(error), 4, 16);
        }
        p.Pop();
        return;
    }],
    ["plot3d", (p, region, y, width, engine, x, style, textStyles) => {
        const height = Pdf.height(region, width, style, textStyles);
        Pdf.drawCanvas(p, x, y, width, height, (w, h) => {
            if (Pdf.sheetPixels > 0)
                Plot3D.drawSheet(p, w, h, region,
                                 Pdf.sheetPixels / Document.CanvasUnits);
            else
                Plot3D.drawRegion(p, w, h, region);
        });
        return;
    }],
    ["plot", (p, region, y, width, engine, x, style, textStyles) => {
        const chart = region.height > 0
                    ? Math.max(60, region.height - 16) : 210;
        Pdf.drawCanvas(p, x, y, width, chart, (w, h) =>
            Plot.draw(p, w, h, engine, region.curves || [], region.xmin, region.xmax,
                      240, region.xlabel || region.xname || "x", region.ylabel || "",
                      Plot.regionOptions(region, style)));
    }],
]);

/* Device pixels per page point while the window draws the sheet, 0 for a
 * PDF or the printer.  A 3D plot uses it to paint a bitmap of itself at the
 * sheet's resolution instead of drawing thousands of polygons on every
 * redraw; everything else ignores it. */
Pdf.sheetPixels = 0;

/* True while the window resizes a region or the sheet settles after a
 * zoom: a 3D plot stretches its last bitmap and a formula keeps the box of
 * the last zoom, instead of being drawn again on every step. */
Pdf.sheetQuick = false;

/* True while the window scrolls: a 3D plot whose bitmap is not made yet says
 * so instead of making it (`Plot3D.drawSheet`). */
Pdf.sheetWait = false;

/* The sheet's formula boxes (`Pdf.mathLayout`): by zoom, and the latest of
 * each formula whatever its zoom. */
Pdf.layouts = new Map();
Pdf.lastLayouts = new Map();
Pdf.layoutLimit = 4000;
/* the window sets it while automatic calculation is on (PaperMenus) */
Pdf.hideStale = false;
