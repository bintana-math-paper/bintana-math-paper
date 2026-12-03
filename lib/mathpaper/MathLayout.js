/*
 * MathLayout -- the 2D typesetter, and the boxes the cursor editor edits.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 *
 * `MathAst` parses the source into a tree; this file lays that tree out as
 * boxes with a baseline and a list of **slots**.  A slot is a rectangle in
 * the box that an editor can put a cursor in: a gap between terms, a
 * numerator, an exponent, a root's content, a function argument, a matrix
 * cell, an integral's limits.  The renderer is useful today; the slots are
 * what make it the floor of the cursor editor rather than a picture.
 *
 * `MathLayout.Family` names the typeface (`STIX` by default, a math serif).
 * A Painter measures each token while it draws, so the proportional face is
 * exactly what appears on screen and in the PDF.  With no Painter -- in a test,
 * or while a preview is being sized -- the fixed table in `metrics` is used:
 *
 *   STIX 8    5.5 x 12, ascent 9
 *   STIX 11   7.5 x 16, ascent 12
 *   STIX 14   9.5 x 20, ascent 15
 *   STIX 18    12 x 25, ascent 19
 *   STIX 22    15 x 30, ascent 23
 *   STIX 26    18 x 36, ascent 27
 *
 * The Monospace table is still there for a caller that sets the family back or
 * draws in a terminal-like font.
 */
"use strict";

class MathBox {
    /* `axis` is the height of the mathematical axis below the box's top: the
     * fraction bar, the middle of a big operator, the baseline of text minus
     * the axis height.  A row aligns boxes on that axis, the way TeX does, so
     * a fraction beside a sum sits on the sum's centre instead of its foot. */
    constructor(width, height, ascent, draw, slots, node, axis) {
        this.w = width;
        this.h = height;
        this.ascent = ascent;
        this.draw = draw;
        this.slots = slots || [];
        this.node = node || null;
        this.axis = axis === undefined ? ascent - height * 0.18 : axis;
    }
}

export class MathLayout {

    /* ------------------------------------------------------------ metrics */

    static metrics(font) {
        if (font.indexOf("STIX") >= 0) {
            if (font.indexOf("26") >= 0) return { width: 18,   height: 36, ascent: 27 };
            if (font.indexOf("22") >= 0) return { width: 15,   height: 30, ascent: 23 };
            if (font.indexOf("18") >= 0) return { width: 12,   height: 25, ascent: 19 };
            if (font.indexOf("14") >= 0) return { width: 9.5,  height: 20, ascent: 15 };
            if (font.indexOf("8")  >= 0) return { width: 5.5,  height: 12, ascent: 9 };
            return { width: 7.5, height: 16, ascent: 12 };
        }
        if (font.indexOf("26") >= 0) return { width: 21, height: 49, ascent: 37 };
        if (font.indexOf("22") >= 0) return { width: 18, height: 41, ascent: 31 };
        if (font.indexOf("18") >= 0) return { width: 14, height: 34, ascent: 26 };
        if (font.indexOf("14") >= 0) return { width: 11, height: 26, ascent: 20 };
        if (font.indexOf("8")  >= 0) return { width: 6,  height: 16, ascent: 12 };
        return { width: 9, height: 21, ascent: 16 };
    }

    static fontFor(font) {
        if (!MathLayout.Family || MathLayout.Family === "Monospace")
            return font;
        return font.replace("Monospace", MathLayout.Family);
    }

    static italicFont(font) {
        if (font.indexOf("Italic") >= 0 || font.indexOf("Oblique") >= 0)
            return font;
        const at = font.lastIndexOf(" ");
        if (at < 0)
            return font + " Italic";
        return font.slice(0, at) + " Italic" + font.slice(at);
    }

    static textBox(text, font, markup, visible) {
        if (font === undefined)
            font = "Monospace 11";
        font = MathLayout.fontFor(font);
        markup = markup === true;

        let m;
        if (MathLayout.measurer)
            m = MathLayout.measurer(text, font, markup);
        else {
            const base = MathLayout.metrics(font);
            const plain = visible === undefined ? text : visible;
            m = { width: Math.max(4, plain.length * base.width),
                  height: base.height, ascent: base.ascent };
        }

        const box = new MathBox(m.width, m.height, m.ascent, (p, x, y) => {
            p.Font = font;
            if (markup)
                p.Text(text, x, y, { Markup: true });
            else
                p.Text(text, x, y);
        });
        box.text = text;
        box.font = font;
        box.markup = markup;
        return box;
    }

    static symbolBox(name, font) {
        if (font === undefined)
            font = "Monospace 11";
        /* A one-glyph symbol is a variable and is set in italic, the way a
         * person writes it; names and units stay upright. */
        if (name.length === 1)
            return MathLayout.textBox("<i>" + name + "</i>", font, true, name);
        return MathLayout.textBox(name, font);
    }

    static painterMeasure(p) {
        return (text, font, markup) => {
            p.Font = font;
            const options = markup ? { Markup: true } : undefined;
            const height = Math.max(1, p.TextHeight(text, options));
            const width = p.TextWidth(text, options);
            return {
                width: Math.max(text.length ? 1 : 4, width),
                height: height,
                ascent: height * 0.76
            };
        };
    }

    static emptyBox(node) {
        const box = new MathBox(12, 21, 16, (p, x, y) => {});
        box.slots = [MathLayout.slot(0, 0, 12, 21, "empty", node || null)];
        return box;
    }

    static leafBox(node) {
        let box;
        if (node.type === "sym")
            box = MathLayout.symbolBox(node.name);
        else if (node.type === "unit")
            box = MathLayout.textBox(node.name);
        else
            box = MathLayout.textBox(node.text || "");
        box.slots = [MathLayout.slot(0, 0, box.w, box.h, "leaf", node,
                                     { text: box.text, font: box.font,
                                       markup: box.markup })];
        return box;
    }

    static slot(x, y, w, h, kind, node, extra) {
        const slot = { x: x, y: y, w: w, h: h, kind: kind, node: node };
        if (extra)
            for (const key in extra)
                slot[key] = extra[key];
        return slot;
    }

    static shifted(slots, dx, dy, factor) {
        const out = [];
        const f = factor === undefined ? 1 : factor;
        for (let i = 0; i < slots.length; i++) {
            const s = slots[i];
            const copy = { x: s.x * f + dx, y: s.y * f + dy,
                           w: s.w * f, h: s.h * f,
                           kind: s.kind, node: s.node };
            for (const key in s)
                if (copy[key] === undefined)
                    copy[key] = s[key];
            out.push(copy);
        }
        return out;
    }

    static scaleBox(box, factor) {
        const width = box.w * factor;
        const height = box.h * factor;
        const ascent = box.ascent * factor;
        return new MathBox(width, height, ascent, (p, x, y) => {
            p.Push();
            p.Translate(x, y);
            p.Scale(factor);
            box.draw(p, 0, 0);
            p.Pop();
        }, MathLayout.shifted(box.slots, 0, 0, factor), box.node,
        box.axis * factor);
    }

    /* ------------------------------------------------------------- boxes */

    static hbox(boxes, gap, node) {
        if (gap === undefined)
            gap = 3;

        /* One math axis for the row: every box's own axis lands on it, and
         * the row's baseline is the deepest one.  Text alone keeps its old
         * geometry, since all its boxes share the same axis. */
        let axis = 0;
        for (let i = 0; i < boxes.length; i++)
            if (boxes[i].axis > axis) axis = boxes[i].axis;

        let width = 0, height = 0, ascent = 0;
        for (let i = 0; i < boxes.length; i++) {
            const top = axis - boxes[i].axis;
            width += boxes[i].w;
            if (i > 0) width += gap;
            if (top + boxes[i].ascent > ascent) ascent = top + boxes[i].ascent;
            if (top + boxes[i].h > height) height = top + boxes[i].h;
        }
        if (height < ascent) height = ascent;

        const positions = [];
        const slots = [];
        let at = 0;
        for (let i = 0; i < boxes.length; i++) {
            const box = boxes[i];
            const top = axis - box.axis;
            positions.push({ x: at, y: top, w: box.w, h: box.h });
            slots.push.apply(slots, MathLayout.shifted(box.slots, at, top));
            if (i > 0 && gap > 0)
                slots.push(MathLayout.slot(at - gap, 0, gap, height, "row.gap", node,
                                           { index: i }));
            at += box.w + gap;
        }

        const result = new MathBox(width, height, ascent, (p, x, y) => {
            for (let i = 0; i < boxes.length; i++) {
                boxes[i].draw(p, x + positions[i].x, y + positions[i].y);
            }
        }, slots, node, axis);
        result.positions = positions;
        result.children = boxes;
        return result;
    }

    static vbox(boxes, gap, node, axis) {
        if (gap === undefined)
            gap = 1;

        let width = 0, height = 0;
        for (let i = 0; i < boxes.length; i++) {
            if (boxes[i].w > width) width = boxes[i].w;
            height += boxes[i].h;
            if (i > 0) height += gap;
        }

        if (axis === undefined)
            axis = height / 2;
        const ascent = Math.max(1, axis);
        const positions = [];
        const slots = [];
        let at = 0;
        for (let i = 0; i < boxes.length; i++) {
            const box = boxes[i];
            const left = (width - box.w) / 2;
            positions.push({ x: left, y: at, w: box.w, h: box.h });
            slots.push.apply(slots, MathLayout.shifted(box.slots, left, at));
            at += box.h + gap;
        }

        const result = new MathBox(width, height, ascent, (p, x, y) => {
            for (let i = 0; i < boxes.length; i++) {
                boxes[i].draw(p, x + positions[i].x, y + positions[i].y);
            }
        }, slots, node, axis);
        result.positions = positions;
        result.children = boxes;
        return result;
    }

    static fractionBox(numerator, denominator, node) {
        const width = Math.max(numerator.w, denominator.w) + 8;
        const ascent = numerator.h + 3;
        const height = ascent + denominator.h + 3;

        const slots = MathLayout.shifted(numerator.slots, (width - numerator.w) / 2, 0)
            .concat(MathLayout.shifted(denominator.slots,
                                       (width - denominator.w) / 2, ascent + 3));
        slots.push(MathLayout.slot(0, 0, width, numerator.h, "fraction.numerator", node));
        slots.push(MathLayout.slot(0, ascent + 3, width, denominator.h,
                                   "fraction.denominator", node));

        return new MathBox(width, height, ascent, (p, x, y) => {
            numerator.draw(p, x + (width - numerator.w) / 2, y);
            p.LineWidth = 1;
            p.MoveTo(x + 1, y + ascent);
            p.LineTo(x + width - 1, y + ascent);
            p.Stroke();
            denominator.draw(p, x + (width - denominator.w) / 2, y + ascent + 3);
        }, slots, node, ascent);
    }

    static powerBox(base, exponent, node) {
        const exponentBox = MathLayout.scaleBox(exponent, 0.72);
        const width = base.w + exponentBox.w + 1;
        const ascent = base.ascent + exponentBox.h * 0.35;
        const height = Math.max(base.h, ascent + base.h - base.ascent);

        const slots = MathLayout.shifted(base.slots, 0, ascent - base.ascent)
            .concat(MathLayout.shifted(exponentBox.slots, base.w + 1, 0));
        slots.push(MathLayout.slot(base.w + 1, 0, exponentBox.w, exponentBox.h,
                                   "power.exponent", node));

        return new MathBox(width, height, ascent, (p, x, y) => {
            base.draw(p, x, y + ascent - base.ascent);
            exponentBox.draw(p, x + base.w + 1, y);
        }, slots, node, ascent - base.ascent + base.axis);
    }

    static subscriptBox(base, sub, node) {
        const subBox = MathLayout.scaleBox(sub, 0.62);
        const width = base.w + subBox.w + 1;
        const ascent = base.ascent + subBox.h * 0.25;
        const height = Math.max(base.h, ascent + subBox.h - subBox.ascent);

        const slots = MathLayout.shifted(base.slots, 0, ascent - base.ascent)
            .concat(MathLayout.shifted(subBox.slots, base.w + 1, ascent));
        slots.push(MathLayout.slot(base.w + 1, ascent,
                                   subBox.w, subBox.h, "subscript", node));

        return new MathBox(width, height, ascent, (p, x, y) => {
            base.draw(p, x, y + ascent - base.ascent);
            subBox.draw(p, x + base.w + 1, y + ascent);
        }, slots, node, ascent - base.ascent + base.axis);
    }

    static rootBox(content, index, node) {
        const radical = MathLayout.textBox("√", "Monospace 18");
        const indexBox = index ? MathLayout.scaleBox(index, 0.62) : null;
        const left = indexBox ? indexBox.w + 2 : 0;
        const width = left + radical.w * 0.7 + content.w + 8;
        const ascent = content.ascent + 5;
        const height = content.h + 5;

        const slots = MathLayout.shifted(content.slots,
                                         left + radical.w * 0.7 + 2, 5);
        if (indexBox)
            slots.push(MathLayout.slot(left, 0, indexBox.w, indexBox.h,
                                       "root.index", node));
        slots.push(MathLayout.slot(left + radical.w * 0.7 + 2, 5,
                                   content.w, content.h, "root.content", node));

        return new MathBox(width, height, ascent, (p, x, y) => {
            if (indexBox)
                indexBox.draw(p, x, y);
            p.Font = "Monospace 18";
            p.Text("√", x + left, y + 1);
            p.LineWidth = 1;
            p.MoveTo(x + left + radical.w * 0.55, y + 5);
            p.LineTo(x + width - 1, y + 5);
            p.Stroke();
            content.draw(p, x + left + radical.w * 0.7 + 2, y + 5);
        }, slots, node, content.axis + 5);
    }

    static delimiterBox(height, character, width) {
        const h = Math.max(26, height);
        const w = width === undefined ? 9 : width;
        return new MathBox(w, h, h / 2, (p, x, y) => {
            p.Push();
            p.LineWidth = 1.2;
            if (character === "|") {
                p.MoveTo(x + w / 2, y + 0.6);
                p.LineTo(x + w / 2, y + h - 0.6);
            } else {
                const top = character === "(" ? w - 1 : 1;
                const bulge = character === "(" ? 1 : w - 1;
                p.MoveTo(x + top, y + 0.6);
                p.CurveTo(x + bulge, y + h * 0.25,
                          x + bulge, y + h * 0.75,
                          x + top, y + h - 0.6);
            }
            p.Stroke();
            p.Pop();
        }, [], null, h / 2);
    }

    static parenBox(inner, node) {
        const open = MathLayout.delimiterBox(inner.h + 4, "(");
        const close = MathLayout.delimiterBox(inner.h + 4, ")");
        const height = open.h;
        const width = open.w + inner.w + close.w + 2;
        const ascent = inner.ascent + (height - inner.h) / 2;

        const slots = MathLayout.shifted(inner.slots, open.w + 1,
                                         (height - inner.h) / 2);
        slots.push(MathLayout.slot(open.w + 1, (height - inner.h) / 2,
                                   inner.w, inner.h, "paren.content", node));

        return new MathBox(width, height, ascent, (p, x, y) => {
            open.draw(p, x, y);
            inner.draw(p, x + open.w + 1, y + (height - inner.h) / 2);
            close.draw(p, x + open.w + 1 + inner.w, y);
        }, slots, node, inner.axis + (height - inner.h) / 2);
    }

    static absBox(inner, node) {
        const open = MathLayout.delimiterBox(inner.h + 4, "|", 5);
        const close = MathLayout.delimiterBox(inner.h + 4, "|", 5);
        const height = open.h;
        const width = inner.w + open.w + close.w + 2;
        const ascent = inner.ascent + (height - inner.h) / 2;

        const slots = MathLayout.shifted(inner.slots, open.w + 1,
                                         (height - inner.h) / 2);
        slots.push(MathLayout.slot(open.w + 1, (height - inner.h) / 2,
                                   inner.w, inner.h, "abs.content", node));

        return new MathBox(width, height, ascent, (p, x, y) => {
            open.draw(p, x, y);
            inner.draw(p, x + open.w + 1, y + (height - inner.h) / 2);
            close.draw(p, x + open.w + 1 + inner.w, y);
        }, slots, node, inner.axis + (height - inner.h) / 2);
    }

    static bracketBox(height, character, width) {
        const h = Math.max(26, height);
        const w = width === undefined ? 11 : width;
        const arm = Math.min(7, w - 2);
        return new MathBox(w, h, h / 2, (p, x, y) => {
            p.Push();
            p.LineWidth = 1.2;
            if (character === "[") {
                p.MoveTo(x + 1, y + 0.6);
                p.LineTo(x + 1 + arm, y + 0.6);
                p.MoveTo(x + 1, y + 0.6);
                p.LineTo(x + 1, y + h - 0.6);
                p.MoveTo(x + 1, y + h - 0.6);
                p.LineTo(x + 1 + arm, y + h - 0.6);
            } else {
                p.MoveTo(x + w - 1, y + 0.6);
                p.LineTo(x + w - 1 - arm, y + 0.6);
                p.MoveTo(x + w - 1, y + 0.6);
                p.LineTo(x + w - 1, y + h - 0.6);
                p.MoveTo(x + w - 1, y + h - 0.6);
                p.LineTo(x + w - 1 - arm, y + h - 0.6);
            }
            p.Stroke();
            p.Pop();
        }, [], null, h / 2);
    }

    static matrixBox(rows, node) {
        let columns = 0;
        for (let r = 0; r < rows.length; r++)
            if (rows[r].length > columns) columns = rows[r].length;

        if (rows.length === 0 || columns === 0)
            return MathLayout.textBox("[]");

        const cells = [];
        const widths = new Array(columns);
        const heights = new Array(rows.length);
        for (let c = 0; c < columns; c++) widths[c] = 0;
        for (let r = 0; r < rows.length; r++) heights[r] = 0;

        for (let r = 0; r < rows.length; r++) {
            const line = [];
            for (let c = 0; c < columns; c++) {
                const box = rows[r][c] ? MathLayout.build(rows[r][c])
                                       : MathLayout.emptyBox();
                line.push(box);
                if (box.w > widths[c]) widths[c] = box.w;
                if (box.h > heights[r]) heights[r] = box.h;
            }
            cells.push(line);
        }

        const gapX = 8, gapY = 4, bracketW = 11;
        let innerW = 0, innerH = 0;
        for (let c = 0; c < columns; c++) {
            innerW += widths[c];
            if (c > 0) innerW += gapX;
        }
        for (let r = 0; r < rows.length; r++) {
            innerH += heights[r];
            if (r > 0) innerH += gapY;
        }

        const width = innerW + 2 * bracketW + 4;
        const height = Math.max(26, innerH + 4);
        const ascent = height / 2;
        const left = MathLayout.bracketBox(height, "[", bracketW);
        const right = MathLayout.bracketBox(height, "]", bracketW);
        const slots = [];

        let yAt = 0;
        for (let r = 0; r < rows.length; r++) {
            let xAt = 0;
            for (let c = 0; c < columns; c++) {
                const box = cells[r][c];
                const x = bracketW + 2 + xAt + (widths[c] - box.w) / 2;
                const y = (height - innerH) / 2 + yAt + (heights[r] - box.h) / 2;
                slots.push(MathLayout.slot(x, y, box.w, box.h,
                                           "matrix.cell", node,
                                           { row: r, column: c }));
                slots.push.apply(slots, MathLayout.shifted(box.slots, x, y));
                xAt += widths[c] + gapX;
            }
            yAt += heights[r] + gapY;
        }

        return new MathBox(width, height, ascent, (p, x, y) => {
            left.draw(p, x, y);
            let atY = y + (height - innerH) / 2;
            for (let r = 0; r < rows.length; r++) {
                let atX = x + bracketW + 2;
                for (let c = 0; c < columns; c++) {
                    const box = cells[r][c];
                    box.draw(p, atX + (widths[c] - box.w) / 2,
                             atY + (heights[r] - box.h) / 2);
                    atX += widths[c] + gapX;
                }
                atY += heights[r] + gapY;
            }
            right.draw(p, x + width - bracketW, y);
        }, slots, node, height / 2);
    }

    /* -------------------------------------------------------- functions */

    static callBox(node) {
        const name = node.name;
        const args = [];
        for (let i = 0; i < node.args.length; i++)
            args.push(MathLayout.build(node.args[i]));

        if (name === "sqrt" && args.length === 1)
            return MathLayout.rootBox(args[0], null, node);
        if (name === "root" && args.length === 2)
            return MathLayout.rootBox(args[0], args[1], node);
        if (name === "abs" && args.length === 1)
            return MathLayout.absBox(args[0], node);
        if (name === "factorial" && args.length === 1)
            return MathLayout.hbox([args[0], MathLayout.textBox("!")], 1, node);
        if (name === "log" && args.length === 2)
            return MathLayout.logBox(args[0], args[1], node);
        if (name === "integrate")
            return MathLayout.integralBox(node, args);
        if (name === "sum" || name === "product")
            return MathLayout.sumBox(node, args, name === "sum" ? "∑" : "∏", name);
        if (name === "diff")
            return MathLayout.diffBox(node, args);
        if (name === "limit")
            return MathLayout.limitBox(node, args);
        if (name === "matrix" || name === "vector")
            return MathLayout.matrixFunctionBox(node, args, name === "vector");

        const boxes = [MathLayout.textBox(name), MathLayout.textBox("(")];
        for (let i = 0; i < args.length; i++) {
            if (i > 0) boxes.push(MathLayout.textBox(","));
            boxes.push(args[i]);
        }
        boxes.push(MathLayout.textBox(")"));
        const box = MathLayout.hbox(boxes, 1, node);
        const extra = [];
        if (args.length === 0) {
            const open = box.positions[1];
            extra.push(MathLayout.slot(open.x + open.w, 0,
                                       box.positions[2].x - open.x - open.w, box.h,
                                       "call.argument", node, { index: 0 }));
        }
        for (let i = 0; i < args.length; i++) {
            const at = box.positions[2 + i * 2];
            extra.push(MathLayout.slot(at.x, at.y, at.w, at.h, "call.argument", node,
                                       { index: i }));
        }
        box.slots = box.slots.concat(extra);
        return box;
    }

    static logBox(expression, base, node) {
        const name = MathLayout.textBox("log");
        const sub = MathLayout.scaleBox(base, 0.62);
        const open = MathLayout.textBox("(");
        const close = MathLayout.textBox(")");
        const box = MathLayout.hbox([name, sub, open, expression, close], 1, node);
        const at = box.positions[1];
        box.slots.push(MathLayout.slot(at.x, at.y, at.w, at.h, "log.base", node));
        return box;
    }

    static integralBox(node, args) {
        if (args.length !== 1 && args.length !== 2 && args.length !== 4)
            return MathLayout.callBoxFallback(node, args);

        let expression = args[0];
        let lower = null, upper = null, variable = MathLayout.textBox("x");

        if (args.length === 2) {
            variable = args[1];
            /* Qalculate's two-argument form is the definite integral over all
             * reals, not the indefinite one; draw what it means. */
            lower = MathLayout.textBox("−∞");
            upper = MathLayout.textBox("∞");
        } else if (args.length === 4) {
            lower = args[1];
            upper = args[2];
            variable = args[3];
        }

        const big = MathLayout.textBox("∫", "Monospace 26");
        big.axis = big.h / 2;
        let op = big;

        if (lower && upper) {
            /* The limits are set at the sign's top and bottom, the way a
             * display integral reads, not as one small column at its centre. */
            const upperBox = MathLayout.scaleBox(upper, 0.7);
            const lowerBox = MathLayout.scaleBox(lower, 0.7);
            const gap = 1;
            const width = big.w + gap + Math.max(upperBox.w, lowerBox.w);
            const height = Math.max(big.h, upperBox.h + lowerBox.h + 2);
            const bigY = (height - big.h) / 2;
            const upperX = big.w + gap;
            const lowerX = big.w + gap;
            const lowerY = height - lowerBox.h;
            const axis = bigY + big.axis;

            const slots = MathLayout.shifted(big.slots, 0, bigY)
                .concat(MathLayout.shifted(upperBox.slots, upperX, 0))
                .concat(MathLayout.shifted(lowerBox.slots, lowerX, lowerY));
            slots.push(MathLayout.slot(0, bigY, big.w, big.h,
                                       "integral.operator", node));
            slots.push(MathLayout.slot(upperX, 0, upperBox.w, upperBox.h,
                                       "integral.upper", node));
            slots.push(MathLayout.slot(lowerX, lowerY, lowerBox.w, lowerBox.h,
                                       "integral.lower", node));

            op = new MathBox(width, height, bigY + big.ascent,
                (p, x, y) => {
                    big.draw(p, x, y + bigY);
                    upperBox.draw(p, x + upperX, y);
                    lowerBox.draw(p, x + lowerX, y + lowerY);
                }, slots, node, axis);
        }

        const d = MathLayout.hbox([
            MathLayout.textBox("d"),
            variable
        ], 1);
        const box = MathLayout.hbox([op, expression, d], 4, node);
        const operatorBox = box.positions[0];
        const body = box.positions[1];
        if (!lower || !upper) {
            box.slots.push(MathLayout.slot(operatorBox.x, operatorBox.y,
                                           operatorBox.w, operatorBox.h,
                                           "integral.operator", node));
        }
        box.slots.push(MathLayout.slot(body.x, body.y, body.w, body.h,
                                       "integral.expression", node));
        return box;
    }

    static sumBox(node, args, operator, kind) {
        if (kind === undefined)
            kind = "sum";
        if (args.length !== 3 && args.length !== 4)
            return MathLayout.callBoxFallback(node, args);

        const expression = args[0];
        const lower = args[1];
        const upper = args[2];
        const variable = args.length === 4 ? args[3] : null;
        const big = MathLayout.textBox(operator, "Monospace 26");
        big.axis = big.h / 2;
        const lowerText = variable
                        ? MathLayout.hbox([variable, MathLayout.textBox("="), lower], 1)
                        : lower;
        /* Display style: the limits sit above and below the operator, centred
         * on it, and the whole stack's axis is the operator's centre. */
        const upperBox = MathLayout.scaleBox(upper, 0.7);
        const lowerBox = MathLayout.scaleBox(lowerText, 0.7);
        const stackGap = 2;
        const op = MathLayout.vbox([upperBox, big, lowerBox], stackGap, node,
                                   upperBox.h + stackGap + big.h / 2);
        const box = MathLayout.hbox([op, expression], 5, node);
        const operatorBox = box.positions[0];
        const body = box.positions[1];
        const bigAt = op.positions[1];
        box.slots.push(MathLayout.slot(operatorBox.x + bigAt.x,
                                       operatorBox.y + bigAt.y,
                                       bigAt.w, bigAt.h,
                                       kind + ".operator", node));
        box.slots.push(MathLayout.slot(body.x, body.y, body.w, body.h,
                                       kind + ".expression", node));
        const upperAt = op.positions[0];
        const lowerAt = op.positions[2];
        box.slots.push(MathLayout.slot(operatorBox.x + upperAt.x,
                                       operatorBox.y + upperAt.y,
                                       upperAt.w, upperAt.h,
                                       kind + ".upper", node));
        box.slots.push(MathLayout.slot(operatorBox.x + lowerAt.x,
                                       operatorBox.y + lowerAt.y,
                                       lowerAt.w, lowerAt.h,
                                       kind + ".lower", node));
        return box;
    }

    static diffBox(node, args) {
        if (args.length < 2 || args.length > 3)
            return MathLayout.callBoxFallback(node, args);

        const expression = args[0];
        const variable = args[1];
        let order = null;
        if (args.length === 3)
            order = args[2];

        let top = MathLayout.textBox("d");
        let bottom = MathLayout.hbox([MathLayout.textBox("d"), variable], 1);
        if (order) {
            top = MathLayout.powerBox(top, order, node);
            bottom = MathLayout.powerBox(bottom, order, node);
        }
        const fraction = MathLayout.fractionBox(top, bottom, node);
        const box = MathLayout.hbox([fraction, expression], 4, node);
        const operatorBox = box.positions[0];
        const body = box.positions[1];
        box.slots.push(MathLayout.slot(operatorBox.x, operatorBox.y,
                                       operatorBox.w, operatorBox.h,
                                       "diff.operator", node));
        box.slots.push(MathLayout.slot(body.x, body.y, body.w, body.h,
                                       "diff.expression", node));
        return box;
    }

    static limitBox(node, args) {
        if (args.length !== 3)
            return MathLayout.callBoxFallback(node, args);

        const expression = args[0];
        const variable = args[1];
        const point = args[2];
        const lim = MathLayout.textBox("lim");
        const under = MathLayout.scaleBox(MathLayout.hbox([
            variable, MathLayout.textBox("→"), point
        ], 1), 0.7);
        const op = MathLayout.vbox([lim, under], 0, node, lim.axis);
        const box = MathLayout.hbox([op, expression], 7, node);
        const operatorBox = box.positions[0];
        const body = box.positions[1];
        box.slots.push(MathLayout.slot(operatorBox.x, operatorBox.y,
                                       operatorBox.w, operatorBox.h,
                                       "limit.operator", node));
        box.slots.push(MathLayout.slot(body.x, body.y, body.w, body.h,
                                       "limit.expression", node));
        return box;
    }

    static matrixFunctionBox(node, args, vector) {
        let rows = null;
        if (vector && args.length >= 1) {
            rows = [args];
        } else if (!vector && args.length >= 5 && node.args[0].type === "num" &&
                   node.args[1].type === "num") {
            const r = Number(node.args[0].text);
            const c = Number(node.args[1].text);
            if (r > 0 && c > 0 && args.length >= 2 + r * c && r * c <= 100) {
                rows = [];
                let at = 2;
                for (let i = 0; i < r; i++) {
                    const row = [];
                    for (let j = 0; j < c; j++)
                        row.push(node.args[at++]);
                    rows.push(row);
                }
            }
        }
        if (!rows)
            return MathLayout.callBoxFallback(node, args);
        return MathLayout.matrixBox(rows, node);
    }

    static callBoxFallback(node, args) {
        const boxes = [MathLayout.textBox(node.name), MathLayout.textBox("(")];
        for (let i = 0; i < args.length; i++) {
            if (i > 0) boxes.push(MathLayout.textBox(","));
            boxes.push(args[i]);
        }
        boxes.push(MathLayout.textBox(")"));
        return MathLayout.hbox(boxes, 1, node);
    }

    /* An assignment's left side is a name, or a function signature whose
     * parameter names are separate editable slots. */
    static signatureBox(text, node) {
        const value = typeof text === "string" ? text : "";
        const open = value.indexOf("(");
        const close = value.lastIndexOf(")");

        if (open < 0 || close < open) {
            const box = MathLayout.textBox(value);
            box.slots = [MathLayout.slot(0, 0, box.w, box.h, "assign.lhs", node)];
            return box;
        }

        const name = value.slice(0, open);
        const inside = value.slice(open + 1, close).trim();
        const parameters = inside ? inside.split(",") : [];
        const boxes = [MathLayout.textBox(name), MathLayout.textBox("(")];
        for (let i = 0; i < parameters.length; i++) {
            if (i > 0)
                boxes.push(MathLayout.textBox(","));
            boxes.push(MathLayout.textBox(parameters[i].trim()));
        }
        boxes.push(MathLayout.textBox(")"));

        const box = MathLayout.hbox(boxes, 1, node);
        const nameAt = box.positions[0];
        box.slots.push(MathLayout.slot(nameAt.x, nameAt.y, nameAt.w, nameAt.h,
                                       "assign.name", node));
        for (let i = 0; i < parameters.length; i++) {
            const at = box.positions[2 + i * 2];
            box.slots.push(MathLayout.slot(at.x, at.y, at.w, at.h,
                                           "assign.param", node, { index: i }));
        }
        box.slots.push(MathLayout.slot(0, 0, box.w, box.h, "assign.lhs", node));
        return box;
    }

    /* ------------------------------------------------------------- build */

    static build(node) {
        if (!node)
            return MathLayout.emptyBox();

        if (node.type === "num" || node.type === "sym" ||
            node.type === "unit")
            return MathLayout.leafBox(node);
        if (node.type === "empty")
            return MathLayout.emptyBox(node);
        if (node.type === "assign") {
            const lhs = MathLayout.signatureBox(node.lhs, node);
            const box = MathLayout.hbox([
                lhs,
                MathLayout.textBox(":="),
                MathLayout.build(node.value)
            ], 6, node);
            const value = box.positions[2];
            box.slots.push(MathLayout.slot(value.x, value.y, value.w, value.h,
                                           "assign.value", node));
            return box;
        }
        if (node.type === "eval") {
            return MathLayout.hbox([
                MathLayout.build(node.value),
                MathLayout.textBox("=")
            ], 4, node);
        }
        if (node.type === "unary") {
            return MathLayout.hbox([
                MathLayout.textBox(node.op === "-" ? "−" : "+"),
                MathLayout.build(node.arg)
            ], 1, node);
        }
        if (node.type === "postfix") {
            return MathLayout.hbox([
                MathLayout.build(node.arg),
                MathLayout.textBox(node.op)
            ], 1, node);
        }
        if (node.type === "matrix")
            return MathLayout.matrixBox(node.rows, node);
        if (node.type === "group")
            return MathLayout.parenBox(MathLayout.build(node.value), node);
        if (node.type === "subscript")
            return MathLayout.subscriptBox(MathLayout.build(node.arg),
                                           MathLayout.build(node.sub), node);

        if (node.type === "call")
            return MathLayout.callBox(node);
        if (node.type === "binary") {
            if (node.op === "/")
                return MathLayout.fractionBox(MathLayout.buildFractionPart(node.left),
                                              MathLayout.buildFractionPart(node.right), node);
            if (node.op === "^")
                return MathLayout.powerBox(MathLayout.build(node.left),
                                           MathLayout.build(node.right), node);
            if (node.op === "*" && node.implicit) {
                return MathLayout.hbox([
                    MathLayout.build(node.left),
                    MathLayout.build(node.right)
                ], 4, node);
            }
            if (node.op === "*") {
                return MathLayout.hbox([
                    MathLayout.build(node.left),
                    MathLayout.textBox("·"),
                    MathLayout.build(node.right)
                ], 3, node);
            }
            return MathLayout.hbox([
                MathLayout.build(node.left),
                MathLayout.textBox(MathLayout.operatorText(node.op)),
                MathLayout.build(node.right)
            ], 3, node);
        }
        return MathLayout.textBox(MathAst.source(node));
    }

    /* The bar is grouping enough: a denominator the source wrapped in
     * parentheses is set without them, the way a person would write it. */
    static buildFractionPart(node) {
        if (node && node.type === "group")
            return MathLayout.build(node.value);
        return MathLayout.build(node);
    }

    static operatorText(op) {
        if (op === "<=") return "≤";
        if (op === ">=") return "≥";
        if (op === "!=") return "≠";
        return op;
    }

    /* ------------------------------------------------------------- public */

    static layoutTree(ast, measure) {
        if (!ast)
            return null;
        const previous = MathLayout.measurer;
        MathLayout.measurer = measure || null;
        try {
            const box = MathLayout.build(ast);
            box.ast = ast;
            return box;
        } finally {
            MathLayout.measurer = previous;
        }
    }

    static layout(source, measure) {
        const text = typeof source === "string" ? source.trim() : "";
        if (!text)
            return null;

        let ast = null;
        if (typeof MathLatex !== "undefined" && MathLatex.looksLike(text)) {
            try {
                ast = MathLatex.parse(text);
            } catch (error) {
                ast = null;
            }
        }
        if (!ast) {
            try {
                ast = MathAst.parse(text);
            } catch (error) {
                ast = null;
            }
        }

        if (!ast) {
            const fallback = MathLayout.textBox(text);
            fallback.ast = null;
            return fallback;
        }

        try {
            return MathLayout.layoutTree(ast, measure);
        } catch (error) {
            const fallback = MathLayout.textBox(text);
            fallback.ast = ast;
            return fallback;
        }
    }

    static height(source) {
        const box = MathLayout.layout(source);
        return box ? box.h : 0;
    }

    static slots(source) {
        const box = MathLayout.layout(source);
        return box ? box.slots : [];
    }

    static slotInBox(box, x, y) {
        if (!box)
            return null;
        let best = null;
        for (let i = 0; i < box.slots.length; i++) {
            const s = box.slots[i];
            if (x >= s.x && x <= s.x + s.w && y >= s.y && y <= s.y + s.h) {
                if (!best || s.w * s.h < best.w * best.h)
                    best = s;
            }
        }
        return best;
    }

    static slotAt(source, x, y) {
        return MathLayout.slotInBox(MathLayout.layout(source), x, y);
    }

    static slotNearest(box, x, y) {
        if (!box)
            return null;
        let best = null;
        let bestDistance = 0;
        for (let i = 0; i < box.slots.length; i++) {
            const slot = box.slots[i];
            const cx = slot.x + slot.w / 2;
            const cy = slot.y + slot.h / 2;
            const distance = (cx - x) * (cx - x) + (cy - y) * (cy - y);
            if (!best || distance < bestDistance) {
                best = slot;
                bestDistance = distance;
            }
        }
        return best;
    }

    /* Draw a tree already built, and answer the transform used so a caller
     * can put a cursor or map a pointer back into its coordinates. */
    static drawBox(p, box, x, y, width, height) {
        if (!box || box.w <= 0 || box.h <= 0)
            return null;

        const availableW = Math.max(1, width - 2);
        const availableH = Math.max(1, height - 2);
        const scale = Math.min(1, availableW / box.w, availableH / box.h);

        p.Push();
        p.ClipRectangle(x, y, width, height);
        p.Translate(x + 1, y + 1);
        p.Scale(scale);
        p.LineWidth = 1;
        box.draw(p, 0, 0);
        p.Pop();

        return { scale: scale, x: x + 1, y: y + 1 };
    }

    static draw(p, x, y, source, width, height) {
        const box = MathLayout.layout(source, MathLayout.painterMeasure(p));
        return MathLayout.drawBox(p, box, x, y, width, height);
    }
}

/* The family the window and the PDF draw with.  `MathLayout.layout` without a
 * Painter still uses the fixed metrics above, so a test needs no display; a
 * Painter supplies real widths and line heights. */
MathLayout.Family = "STIX";
MathLayout.measurer = null;
