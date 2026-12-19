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
 * `MathLayout.Family` names the typeface (`STIX Two Math` by default, the
 * same font Firefox and the MATH table use).
 * A Painter measures each token while it draws, so the proportional face is
 * exactly what appears on screen and in the PDF.  The distances come from
 * STIX Two Math's OpenType MATH table (see `MathConstants` below): the axis,
 * fraction shifts and gaps, script percentages, super/subscript shifts and
 * radical gaps are the font's own numbers, not round approximations.  With no Painter -- in a test,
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
    constructor(width, height, ascent, draw, slots, node, axis, size) {
        this.w = width;
        this.h = height;
        this.ascent = ascent;
        this.draw = draw;
        this.slots = slots || [];
        this.node = node || null;
        this.size = size === undefined ? 14.6667 : size;
        this.axis = axis === undefined
                  ? ascent - MathLayout.MathConstants.AxisHeight * this.size
                  : axis;
    }
}

export class MathLayout {

    /* ------------------------------------------------------------ metrics */

    static metrics(font) {
        /* The fixed table is in canvas units for the sizes the editor
         * uses; a face between them takes the nearest one. */
        const points = MathLayout.fontPoints(font);
        const sizes = [8, 11, 14, 18, 22, 26];
        let size = 11;
        for (let i = 0; i < sizes.length; i++)
            if (Math.abs(sizes[i] - points) < Math.abs(size - points))
                size = sizes[i];
        if (font.indexOf("STIX") >= 0) {
            if (size === 26) return { width: 18,   height: 36, ascent: 27 };
            if (size === 22) return { width: 15,   height: 30, ascent: 23 };
            if (size === 18) return { width: 12,   height: 25, ascent: 19 };
            if (size === 14) return { width: 9.5,  height: 20, ascent: 15 };
            if (size === 8)  return { width: 5.5,  height: 12, ascent: 9 };
            return { width: 7.5, height: 16, ascent: 12 };
        }
        if (size === 26) return { width: 21, height: 49, ascent: 37 };
        if (size === 22) return { width: 18, height: 41, ascent: 31 };
        if (size === 18) return { width: 14, height: 34, ascent: 26 };
        if (size === 14) return { width: 11, height: 26, ascent: 20 };
        if (size === 8)  return { width: 6,  height: 16, ascent: 12 };
        return { width: 9, height: 21, ascent: 16 };
    }

    /* Every face the layout measures and draws with: the family, then the
     * size made absolute in canvas units, so a formula is the same size on
     * every desktop and `fontPixels` is the size it is drawn at. */
    static fontFor(font) {
        let named = font;
        if (MathLayout.Family && MathLayout.Family !== "Monospace")
            named = font.replace("Monospace", MathLayout.Family);
        return Document.canvasFont(named);
    }

    static italicFont(font) {
        if (font.indexOf("Italic") >= 0 || font.indexOf("Oblique") >= 0)
            return font;
        const at = font.lastIndexOf(" ");
        if (at < 0)
            return font + " Italic";
        return font.slice(0, at) + " Italic" + font.slice(at);
    }

    /* The size a description draws at, in canvas units: an absolute `px`
     * size is that, a size in points is at 96 dpi. */
    static fontPixels(font) {
        const parts = String(font || "").split(" ");
        for (let i = parts.length - 1; i >= 0; i--) {
            const part = parts[i];
            const absolute = part.slice(-2) === "px";
            const value = Number(absolute ? part.slice(0, -2) : part);
            if (Engine.finite(value) && value > 0)
                return absolute ? value : value * Document.CanvasUnits;
        }
        return 11 * Document.CanvasUnits;
    }

    static fontPoints(font) {
        return MathLayout.fontPixels(font) / Document.CanvasUnits;
    }

    /* A glyph's outline from the runtime: the font's own shape at a size in
     * canvas pixels.  `Text.Glyph` reads the family through Pango, so the
     * glyph and the text beside it are one font and one size, and no plugin
     * has to be built beside the application. */
    static glyphOutline(name, size) {
        return Text.Glyph(name, MathLayout.GlyphFamily + " " + size + "px");
    }

    static fontName(spec, kind, name) {
        if (!spec || !spec.family)
            return undefined;
        let font = spec.family;
        if (spec.bold)
            font += " Bold";
        /* A single variable's italic is the Mathematical Italic code point
         * (or the <i> markup for a symbol), so the face itself stays
         * upright.  A multi-letter name has no such code point and takes the
         * italic face; an operator (no name) follows the upright Variable
         * face. */
        if (spec.italic &&
            (kind !== "variables" || (name && name.length > 1)))
            font += " Italic";
        return font + " " + spec.size;
    }

    /* The font the current style asks for, with the region's per-name
     * overrides: `Variables`, `Constants`, `Math Text Font` or a user style
     * the document defines. */
    static styleFont(kind, name) {
        const style = MathLayout.activeStyle;
        if (!style)
            return undefined;
        const overrides = kind === "constants" ? style.numbers : style.names;
        if (name && overrides && Dictionary.Has(overrides, name)) {
            const key = overrides[name];
            let spec = null;
            if (key === "Variables")
                spec = style.variables;
            else if (key === "Constants")
                spec = style.constants;
            else if (key === "Math Text Font")
                spec = style.text;
            else if (style.user)
                spec = style.user[key];
            if (spec)
                return MathLayout.fontName(spec, kind, name);
        }
        return MathLayout.fontName(style[kind], kind, name);
    }

    static textBox(text, font, markup, visible, ink) {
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

        const color = ink ||
                      (MathLayout.activeStyle && MathLayout.activeStyle.color);
        const box = new MathBox(m.width, m.height, m.ascent, (p, x, y) => {
            p.Font = font;
            if (color)
                p.Color = color;
            if (markup)
                p.Text(text, x, y, { Markup: true });
            else
                p.Text(text, x, y);
        });
        box.text = text;
        box.font = font;
        box.markup = markup;
        box.size = MathLayout.fontPixels(font);
        box.axis = m.ascent - MathLayout.MathConstants.AxisHeight * box.size;
        return box;
    }

    /* The Mathematical Italic code point MathML uses for a single Latin
     * letter identifier; STIX Two Math carries exactly these glyphs. */
    static mathItalic(name) {
        if (name.length !== 1)
            return null;
        const code = name.charCodeAt(0);
        if (code >= 65 && code <= 90)
            return String.fromCodePoint(0x1D434 + code - 65);
        /* the block has a hole where h would be: the italic h is the
         * older U+210E, the Planck constant sign */
        if (code === 104)
            return "\u210E";
        if (code >= 97 && code <= 122)
            return String.fromCodePoint(0x1D44E + code - 97);
        /* Greek has its italic block too, α … ω and Α … Ω (the block skips
         * U+03A2, which has no letter): plain text, not <i> markup, which
         * Pango lays out again on every frame of a turning 3D key */
        if (code >= 0x3B1 && code <= 0x3C9)
            return String.fromCodePoint(0x1D6FC + code - 0x3B1);
        if (code >= 0x391 && code <= 0x3A9 && code !== 0x3A2)
            return String.fromCodePoint(0x1D6E2 + code - 0x391);
        return null;
    }

    /* The spec a variable name wears: the document's Variables style
     * unless the region assigned it Constants, Math Text Font or a user
     * style.  Kept apart from the font string, because two styles may share
     * a font and differ only in whether the letter is math italic. */
    static variableSpec(name) {
        const style = MathLayout.activeStyle;
        if (!style)
            return null;
        if (name && style.names && Dictionary.Has(style.names, name)) {
            const key = style.names[name];
            if (key === "Variables")
                return style.variables;
            if (key === "Constants")
                return style.constants;
            if (key === "Math Text Font")
                return style.text;
            if (style.user && style.user[key])
                return style.user[key];
        }
        return style.variables;
    }

    static symbolBox(name, font, unitSpec, ink) {
        if (font === undefined)
            font = "Monospace 11";
        const spec = unitSpec || MathLayout.variableSpec(name);
        if (spec) {
            const styled = MathLayout.fontName(spec, "variables", name);
            if (styled)
                font = styled;
        }
        /* a constant's own sign (ℊ, standard gravity) is drawn as it is:
         * already slanted, and no letter a style could make italic */
        if (MathLayout.signs.has(name))
            return MathLayout.textBox(name, font, false, undefined, ink);
        const italic = spec && spec.italic === false
                     ? null : MathLayout.mathItalic(name);
        /* `v_0` is v with a literal subscript 0, as Mathcad prints it; the
         * caret in it goes to an end, as in any markup box */
        const at = name.indexOf("_");
        if (at > 0 && at < name.length - 1) {
            const base = name.slice(0, at);
            const upright = spec && spec.italic === false;
            const head = upright ? MathLayout.escapeMarkup(base)
                       : MathLayout.mathItalic(base) ||
                         "<i>" + MathLayout.escapeMarkup(base) + "</i>";
            return MathLayout.textBox(head + "<sub>" +
                                      MathLayout.escapeMarkup(name.slice(at + 1)) +
                                      "</sub>", font, true, base + name.slice(at + 1),
                                      ink);
        }
        if (italic) {
            const box = MathLayout.textBox(italic, font, false, undefined, ink);
            /* The glyph is the math italic one; the slot still edits the
             * source letter, which is also what the caret measures. */
            box.text = name;
            box.font = font;
            box.markup = false;
            return box;
        }
        /* Other one-glyph symbols (Greek, operators) stay in the upright
         * face unless the source itself is a math symbol. */
        if (name.length === 1 && (!spec || spec.italic !== false))
            return MathLayout.textBox("<i>" + name + "</i>", font, true, name,
                                      ink);
        return MathLayout.textBox(name, font, false, undefined, ink);
    }

    /* The constants the source spells in ASCII are drawn as their signs:
     * `sin(pi/6)` shows π, `infinity` ∞; the source keeps its spelling. */
    static shownName(name) {
        return name === "pi" ? "π" : name === "infinity" ? "∞" : name;
    }

    static escapeMarkup(text) {
        return String(text).split("&").join("&amp;").split("<").join("&lt;")
                           .split(">").join("&gt;");
    }

    /* A unit's spec and color when the paper styles its units, or null:
     * the Units style (or the name's own when only a color is set). */
    static unitLook(name) {
        const style = MathLayout.activeStyle;
        if (!style || (!style.units && !style.unitColor))
            return null;
        return { spec: style.units || MathLayout.variableSpec(name),
                 ink: style.unitColor || style.color };
    }

    /* MathML Core's script scale, with STIX Two Math's MATH table: the first
     * script is 70 %, the second 55 %, and deeper levels keep 70 % of the
     * previous one. */
    static scriptScale(level) {
        const c = MathLayout.MathConstants;
        if (level <= 0) return 1;
        if (level === 1) return c.ScriptPercentScaleDown;
        if (level === 2) return c.ScriptScriptPercentScaleDown;
        return c.ScriptScriptPercentScaleDown *
               Math.pow(c.ScriptPercentScaleDown, level - 2);
    }

    static gap(level, base) {
        return base * MathLayout.scriptScale(level);
    }

    /* The MathML operator dictionary's lspace/rspace, in em.  Relations are
     * thick, binaries medium, the comma thin; fences and unary signs none.
     * Both sides of a relation or binary are symmetric here. */
    static operatorGap(op, level) {
        let em = 0;
        if (op === "=" || op === ":=" || op === "<" || op === ">" ||
            op === "<=" || op === ">=" || op === "!=" || op === "≈" ||
            op === "→")
            em = 0.278;
        else if (op === "+" || op === "-" || op === "*" || op === "·" ||
                 op === "×" || op === "±" || op === "∓")
            em = 0.222;
        else if (op === "," || op === ";")
            em = 0.167;
        return em * MathLayout.BodySize * MathLayout.scriptScale(level);
    }

    static tokenBox(text, level, font, styleName) {
        if (font === undefined)
            font = MathLayout.styleFont("variables", styleName);
        const box = MathLayout.textBox(text, font);
        return level > 0
             ? MathLayout.scaleBox(box, MathLayout.scriptScale(level))
             : box;
    }

    /* A name the source defines, drawn the way the same name is drawn on
     * the right of `:=`: a single letter in math italic. */
    static nameBox(text, level) {
        const box = MathLayout.symbolBox(text,
                                         MathLayout.styleFont("variables", text));
        return level > 0
             ? MathLayout.scaleBox(box, MathLayout.scriptScale(level))
             : box;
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

    /* An operator glyph is a token with a slot of its own, so a click can
     * put the cursor on it and typing another operator replaces it. */
    static operatorBox(text, node, level) {
        let box = MathLayout.textBox(text, MathLayout.styleFont("variables"));
        if (level > 0)
            box = MathLayout.scaleBox(box, MathLayout.scriptScale(level));
        box.slots = [MathLayout.slot(0, 0, box.w, box.h, "binary.op", node)];
        return box;
    }

    static emptyBox(node, level) {
        let box = new MathBox(12, 21, 16, (p, x, y) => {});
        if (level > 0)
            box = MathLayout.scaleBox(box, MathLayout.scriptScale(level));
        box.slots = [MathLayout.slot(0, 0, box.w, box.h, "empty", node || null)];
        return box;
    }

    static leafBox(node, level) {
        let box;
        const look = (node.type === "unit" ||
                      (node.type === "sym" && MathLayout.unitNodes &&
                       MathLayout.unitNodes.has(node)))
                   ? MathLayout.unitLook(node.name) : null;
        if (look)
            box = MathLayout.symbolBox(node.name,
                                       MathLayout.styleFont("variables"),
                                       look.spec, look.ink);
        else if (node.type === "sym")
            box = MathLayout.symbolBox(MathLayout.shownName(node.name),
                                       MathLayout.styleFont("variables"));
        else if (node.type === "unit")
            box = MathLayout.textBox(node.name,
                                     MathLayout.styleFont("constants"));
        else {
            const shown = node.type === "num"
                        ? MathSyntax.displayNumber(node.text || "")
                        : (node.text || "");
            box = MathLayout.textBox(shown,
                                     MathLayout.styleFont("constants",
                                                          node.text));
        }
        if (level > 0)
            box = MathLayout.scaleBox(box, MathLayout.scriptScale(level));
        box.slots = [MathLayout.slot(0, 0, box.w, box.h, "leaf", node,
                                     { text: box.text, font: box.font,
                                       markup: box.markup,
                                       scale: MathLayout.scriptScale(level) })];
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
            if (s.outer)
                copy.outer = { x: s.outer.x * f + dx, y: s.outer.y * f + dy,
                               w: s.outer.w * f, h: s.outer.h * f };
            out.push(copy);
        }
        return out;
    }

    static scaleBox(box, factor) {
        const width = box.w * factor;
        const height = box.h * factor;
        const ascent = box.ascent * factor;
        const result = new MathBox(width, height, ascent, (p, x, y) => {
            p.Push();
            p.Translate(x, y);
            p.Scale(factor);
            box.draw(p, 0, 0);
            p.Pop();
        }, MathLayout.shifted(box.slots, 0, 0, factor), box.node,
        box.axis * factor, box.size * factor);
        if (box.text !== undefined) result.text = box.text;
        if (box.font !== undefined) result.font = box.font;
        if (box.markup !== undefined) result.markup = box.markup;
        return result;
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

        let width = 0, height = 0, ascent = 0, size = 0;
        for (let i = 0; i < boxes.length; i++) {
            const top = axis - boxes[i].axis;
            width += boxes[i].w;
            if (i > 0) width += gap;
            if (top + boxes[i].ascent > ascent) ascent = top + boxes[i].ascent;
            if (top + boxes[i].h > height) height = top + boxes[i].h;
            if (boxes[i].size > size) size = boxes[i].size;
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
        }, slots, node, axis, size);
        result.positions = positions;
        result.children = boxes;
        return result;
    }

    static vbox(boxes, gap, node, axis) {
        if (gap === undefined)
            gap = 1;

        let width = 0, height = 0, size = 0;
        for (let i = 0; i < boxes.length; i++) {
            if (boxes[i].w > width) width = boxes[i].w;
            height += boxes[i].h;
            if (i > 0) height += gap;
            if (boxes[i].size > size) size = boxes[i].size;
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
        }, slots, node, axis, size);
        result.positions = positions;
        result.children = boxes;
        return result;
    }

    static fractionBox(numerator, denominator, node, level, displayStyle,
                       numeratorNode) {
        if (displayStyle === undefined)
            displayStyle = true;
        const c = MathLayout.MathConstants;
        const size = Math.max(numerator.size, denominator.size);
        const rule = c.FractionRuleThickness * size;
        const axis = c.AxisHeight * size;
        const numGap = (displayStyle ? c.FractionNumDisplayStyleGapMin
                                     : c.FractionNumeratorGapMin) * size;
        const denGap = (displayStyle ? c.FractionDenomDisplayStyleGapMin
                                     : c.FractionDenominatorGapMin) * size;
        const numShift = Math.max(
            (displayStyle ? c.FractionNumeratorDisplayStyleShiftUp
                          : c.FractionNumeratorShiftUp) * size,
            axis + rule / 2 + numGap + (numerator.h - numerator.ascent));
        const denShift = Math.max(
            (displayStyle ? c.FractionDenominatorDisplayStyleShiftDown
                          : c.FractionDenominatorShiftDown) * size,
            rule / 2 + denGap + denominator.ascent - axis);
        const pad = Math.max(2, size * 0.14);
        const width = Math.max(numerator.w, denominator.w) + pad;
        /* Gecko puts the bar on the math axis, not on the numerator's line
         * baseline; the axis height is the difference between the two. */
        const ascent = numerator.ascent + numShift - axis;
        const denTop = ascent + denShift - denominator.ascent +
                       (displayStyle ? c.FractionDenominatorExtraGap
                                     : c.FractionDenominatorExtraGap / 2) *
                       size;
        const height = Math.max(ascent, denTop + denominator.h);

        const slots = MathLayout.shifted(numerator.slots, (width - numerator.w) / 2, 0)
            .concat(MathLayout.shifted(denominator.slots,
                                       (width - denominator.w) / 2, denTop));
        /* `numeratorNode` is the node the numerator slot edits when it is not
         * the whole numerator (the unit of `25 m/s`, see `unitDivisionBox`). */
        slots.push(MathLayout.slot(0, 0, width, numerator.h, "fraction.numerator",
                                   numeratorNode || node));
        slots.push(MathLayout.slot(0, denTop, width, denominator.h,
                                   "fraction.denominator", node));
        /* The bar is the division sign: put the cursor on it to change the
         * operator, the way a person edits the sign they wrote. */
        slots.push(MathLayout.slot(0, ascent - rule / 2 - 4, width, rule + 8,
                                   "fraction.op", node));

        return new MathBox(width, height, ascent, (p, x, y) => {
            numerator.draw(p, x + (width - numerator.w) / 2, y);
            p.LineWidth = Math.max(1, rule);
            p.MoveTo(x + 1, y + ascent);
            p.LineTo(x + width - 1, y + ascent);
            p.Stroke();
            denominator.draw(p, x + (width - denominator.w) / 2, y + denTop);
        }, slots, node, ascent, size);
    }

    static powerBox(base, exponent, node, level) {
        const c = MathLayout.MathConstants;
        const size = base.size;
        const gap = Math.max(1, size * 0.04);
        const exponentBox = exponent;
        const shift = c.SuperscriptShiftUp * size;
        const ascent = exponentBox.ascent + shift;
        const baseTop = ascent - base.ascent;
        const width = base.w + gap + exponentBox.w;
        const height = Math.max(exponentBox.h, baseTop + base.h);

        const slots = MathLayout.shifted(base.slots, 0, baseTop)
            .concat(MathLayout.shifted(exponentBox.slots, base.w + gap, 0));
        slots.push(MathLayout.slot(base.w + gap, 0, exponentBox.w, exponentBox.h,
                                   "power.exponent", node));

        return new MathBox(width, height, ascent, (p, x, y) => {
            base.draw(p, x, y + baseTop);
            exponentBox.draw(p, x + base.w + gap, y);
        }, slots, node, base.axis + baseTop, size);
    }

    static subscriptBox(base, sub, node, level) {
        const c = MathLayout.MathConstants;
        const size = base.size;
        const gap = Math.max(1, size * 0.04);
        const subBox = sub;
        const shift = c.SubscriptShiftDown * size;
        const subTop = base.ascent + shift - subBox.ascent;
        const ascent = base.ascent;
        const width = base.w + gap + subBox.w;
        const height = Math.max(base.h, subTop + subBox.h);

        const slots = MathLayout.shifted(base.slots, 0, 0)
            .concat(MathLayout.shifted(subBox.slots, base.w + gap, subTop));
        slots.push(MathLayout.slot(base.w + gap, subTop,
                                   subBox.w, subBox.h, "subscript", node));

        return new MathBox(width, height, ascent, (p, x, y) => {
            base.draw(p, x, y);
            subBox.draw(p, x + base.w + gap, y + subTop);
        }, slots, node, base.axis, size);
    }

    /* v[i], M[i, j]: the element is drawn as a course writes it, the
     * indices a subscript after the name (v_i, M_(i,j)); each index is a
     * place of its own for the editor (`index.argument`). */
    static indexBox(node, level, displayStyle) {
        const base = MathLayout.build(node.arg, level, displayStyle);
        const parts = [];
        node.args.forEach((arg, k) => {
            if (k > 0)
                parts.push(MathLayout.tokenBox(",", level + 1));
            parts.push(MathLayout.build(arg, level + 1, false));
        });
        const row = MathLayout.hbox(parts, MathLayout.gap(level + 1, 1), node);
        const box = MathLayout.subscriptBox(base, row, node, level);
        const sub = box.slots.find((s) => s.kind === "subscript" && s.node === node);
        box.slots = box.slots.filter((s) => s !== sub);
        if (sub)
            node.args.forEach((arg, k) => {
                const at = row.positions[2 * k];
                box.slots.push(MathLayout.slot(sub.x + at.x, sub.y + at.y, at.w, at.h,
                                               "index.argument", node, { index: k }));
            });
        return box;
    }

    /* a..b and a, b..c, spaced as Mathcad writes them (0, 0.25 .. 1): a
     * comma with a space after it, and `..` with room on both sides; each
     * value a place of the editor (`range.argument`). */
    static rangeBox(node, level, displayStyle) {
        const space = (w) => new MathBox(w, 0, 0, () => {}, [], null, 0);
        const parts = [], at = [];
        node.args.forEach((arg, k) => {
            if (k > 0 && k === node.args.length - 1)
                parts.push(space(MathLayout.operatorGap("+", level)),
                           MathLayout.tokenBox("..", level),
                           space(MathLayout.operatorGap("+", level)));
            else if (k > 0)
                parts.push(MathLayout.tokenBox(",", level),
                           space(2 * MathLayout.operatorGap(",", level)));
            at.push(parts.length);
            parts.push(MathLayout.build(arg, level, displayStyle));
        });
        const box = MathLayout.hbox(parts, 0, node);
        node.args.forEach((arg, k) => {
            const p = box.positions[at[k]];
            box.slots.push(MathLayout.slot(p.x, p.y, p.w, p.h, "range.argument", node,
                                           { index: k }));
        });
        return box;
    }

    static rootBox(content, index, node, level, displayStyle) {
        try {
            const box = MathLayout.glyphRoot(content, index, node, level,
                                             displayStyle);
            if (box)
                return box;
        } catch (error) {
            if (typeof Logger !== "undefined")
                Logger.Warning("math-papper: the glyph radical failed: " +
                               error.message);
        }
        return MathLayout.pathRoot(content, index, node, level, displayStyle);
    }

    /* The real STIX radical variants, in em.  `right` is the glyph's ink
     * right edge, which is where the content begins; `barLeft` is the top
     * arm the overbar continues from. */
    static glyphRoot(content, index, node, level, displayStyle) {
        const c = MathLayout.MathConstants;
        const size = content.size;
        const scale = MathLayout.scriptScale(level);
        const gap = (displayStyle ? c.RadicalDisplayStyleVerticalGap
                                  : c.RadicalVerticalGap) * size +
                    c.RadicalRuleThickness * size / 2;
        /* The sign only has to cover the radicand itself; the gap is above
         * it.  A small tolerance keeps the base glyph for a fraction whose
         * line box is a fraction of a pixel taller, instead of jumping to a
         * much taller variant that hangs below. */
        const need = content.h - 0.06 * size;
        let variant = null;
        for (let i = 0; i < MathLayout.RadicalVariants.length; i++) {
            const v = MathLayout.RadicalVariants[i];
            if ((v.top - v.bottom) * size >= need) {
                variant = v;
                break;
            }
        }
        let assembly = null;
        if (!variant) {
            assembly = MathLayout.radicalAssembly(need, size);
            if (!assembly)
                return null;
            variant = assembly;
        }

        const indexBox = index || null;
        let indexX = 0;
        let left = 0;
        if (indexBox) {
            /* The table's negative after-degree kern pulls the sign back
             * under the degree; keep the box from starting at a negative x. */
            const rawLeft = indexBox.w +
                (c.RadicalKernBeforeDegree + c.RadicalKernAfterDegree) * size;
            indexX = Math.max(0, -rawLeft);
            left = rawLeft + indexX;
        }
        const signHeight = (variant.top - variant.bottom) * size;
        const indexBottom = signHeight *
                            (1 - c.RadicalDegreeBottomRaisePercent);
        const indexTop = indexBox ? indexBottom - indexBox.h : 0;
        const signTop = Math.max(0, -indexTop);
        const barY = signTop;
        const indexY = indexTop + signTop;
        const contentTop = barY + gap;
        const originY = barY + variant.top * size;
        const signBottom = originY - variant.bottom * size;
        const contentX = left + variant.right * size + 2 * scale;
        const width = contentX + content.w + 2 * scale;
        const ascent = contentTop + content.ascent;
        const height = Math.max(signBottom, contentTop + content.h,
                                indexBox ? indexY + indexBox.h : 0);
        const rule = Math.max(1, c.RadicalRuleThickness * size);
        const outline = assembly ? null
                                 : MathLayout.glyphOutline(variant.name, size);
        let parts = null;
        if (assembly) {
            const A = MathLayout.RadicalAssembly;
            parts = { base: MathLayout.glyphOutline(A.base, size),
                      extender: MathLayout.glyphOutline(A.extender, size),
                      top: MathLayout.glyphOutline(A.top, size) };
        }

        const slots = MathLayout.shifted(content.slots, contentX, contentTop);
        if (indexBox)
            slots.push(MathLayout.slot(indexX, indexY, indexBox.w, indexBox.h,
                                       "root.index", node));
        slots.push(MathLayout.slot(contentX, contentTop,
                                   content.w, content.h, "root.content", node,
                                   { outer: { x: 0, y: 0, w: width, h: height } }));

        return new MathBox(width, height, ascent, (p, x, y) => {
            if (indexBox)
                indexBox.draw(p, x + indexX, y + indexY);
            if (assembly) {
                const A = MathLayout.RadicalAssembly;
                const step = A.baseAdvance - A.overlap;
                const slide = A.extenderAdvance - A.overlap;
                MathLayout.glyphPath(p, parts.base, x + left, y + originY);
                for (let k = 0; k < assembly.assembly.count; k++)
                    MathLayout.glyphPath(
                        p, parts.extender, x + left,
                        y + originY - (step + k * slide) * size);
                MathLayout.glyphPath(
                    p, parts.top, x + left,
                    y + originY - (step + assembly.assembly.count * slide) * size);
            } else
                MathLayout.glyphPath(p, outline, x + left, y + originY);
            p.LineWidth = rule;
            p.MoveTo(x + left + variant.barLeft * size, y + barY + rule / 2);
            p.LineTo(x + width - 1, y + barY + rule / 2);
            p.Stroke();
            content.draw(p, x + contentX, y + contentTop);
        }, slots, node, content.axis + contentTop, size);
    }

    /* STIX Two Math's MATH-table vertical assembly for U+221A: a bottom
     * hook (`s4`), `x` extenders and the top bar (`t`), joined with the
     * table's 0.1 em overlap.  Used for a radical taller than `.s3`; the
     * fallback pathRoot draws one if a font has no such glyphs.  `need` is
     * in pixels; returns the variant metrics and how many extenders. */
    static radicalAssembly(need, size) {
        const A = MathLayout.RadicalAssembly;
        const per = A.extenderAdvance - A.overlap;
        const baseTop = A.baseAdvance - A.overlap + A.topHeight;
        let count = 1;
        while ((baseTop + count * per + A.baseBottom) * size < need &&
               count < 64)
            count++;
        if ((baseTop + count * per + A.baseBottom) * size < need)
            return null;
        const top = baseTop + count * per;
        return { top: top, bottom: -A.baseBottom,
                 barLeft: A.barLeft, right: A.right,
                 assembly: { count: count } };
    }

    /* A box for a native glyph outline: the ink bounds set the metrics, the
     * baseline sits at `-YMin`, and the axis is the font's AxisHeight above
     * it.  The path is already in pixels and y down. */
    static glyphBox(outline, size) {
        const c = MathLayout.MathConstants;
        const top = outline.YMin;
        const bottom = outline.YMax;
        const ascent = -top;
        const width = Math.max(outline.Advance, outline.XMax);
        const box = new MathBox(width, bottom - top, ascent, (p, x, y) => {
            MathLayout.glyphPath(p, outline, x, y + ascent);
        }, [], null, ascent - c.AxisHeight * size, size);
        box.inkLeft = outline.XMin;
        box.inkRight = outline.XMax;
        box.footRight = MathLayout.footRight(outline);
        return box;
    }

    /* The right edge of a glyph's ink along its bottom (the lowest 15 % of
     * its height): how far an integral's foot reaches.  The outline's
     * on-curve and control points are enough for this bound. */
    static footRight(outline) {
        const commands = outline.Commands;
        const floor = outline.YMax - 0.15 * (outline.YMax - outline.YMin);
        let right = outline.XMin;
        let i = 0;
        while (i < commands.length) {
            const op = commands[i++];
            const count = op === 1 || op === 2 ? 2 : op === 3 ? 6 : 0;
            for (let k = 0; k < count; k += 2) {
                if (commands[i + k + 1] >= floor)
                    right = Math.max(right, commands[i + k]);
            }
            i += count;
        }
        return right;
    }

    /* Draw a native glyph outline, y down and already at pixels. */
    static glyphPath(p, outline, x, y) {
        const commands = outline.Commands;
        let i = 0;
        while (i < commands.length) {
            const op = commands[i++];
            if (op === 1) {
                p.MoveTo(x + commands[i++], y + commands[i++]);
            } else if (op === 2) {
                p.LineTo(x + commands[i++], y + commands[i++]);
            } else if (op === 3) {
                p.CurveTo(x + commands[i++], y + commands[i++],
                          x + commands[i++], y + commands[i++],
                          x + commands[i++], y + commands[i++]);
            } else if (op === 4) {
                p.ClosePath();
            }
        }
        p.Fill();
    }

    /* The fallback when the native half is absent or the radicand is taller
     * than the largest variant: one path, hook and stem. */
    static pathRoot(content, index, node, level, displayStyle) {
        const c = MathLayout.MathConstants;
        const size = content.size;
        const scale = MathLayout.scriptScale(level);
        const em = size;
        const inkRight = c.RadicalInkRight * em;
        const arm = c.RadicalArm * em;
        const stem = c.RadicalStem * em;
        const bottomX = c.RadicalBottom * em;
        const hookLeft = c.RadicalHookLeft * em;
        const hookRight = c.RadicalHookRight * em;
        const hookRise = c.RadicalHookRise * em;
        const hookTop = c.RadicalHookTop * em;
        const stemRise = c.RadicalStemRise * em;
        const gap = (displayStyle ? c.RadicalDisplayStyleVerticalGap
                                  : c.RadicalVerticalGap) * size +
                    c.RadicalRuleThickness * size / 2;
        const rule = Math.max(1, c.RadicalRuleThickness * size);

        const indexBox = index || null;
        const left = indexBox
                   ? indexBox.w + c.RadicalKernBeforeDegree * size
                   : 0;
        const barY = indexBox ? Math.max(0, indexBox.h) : 0;
        const contentTop = barY + gap;
        const bottom = contentTop + content.h;
        const contentX = left + inkRight + 2 * scale;
        const width = left + inkRight + content.w + 4 * scale;
        const ascent = contentTop + content.ascent;
        const height = Math.max(bottom + scale,
                                indexBox ? indexBox.h : 0);

        const slots = MathLayout.shifted(content.slots, contentX, contentTop);
        if (indexBox)
            slots.push(MathLayout.slot(0, 0, indexBox.w, indexBox.h,
                                       "root.index", node));
        slots.push(MathLayout.slot(contentX, contentTop,
                                   content.w, content.h, "root.content", node,
                                   { outer: { x: 0, y: 0, w: width, h: height } }));

        return new MathBox(width, height, ascent, (p, x, y) => {
            if (indexBox)
                indexBox.draw(p, x, y);
            p.LineWidth = rule;
            /* One path: hook, bottom point, steep stroke, stem. */
            p.MoveTo(x + left + hookLeft, y + bottom - hookRise);
            p.CurveTo(x + left + hookLeft + 0.05 * em,
                      y + bottom - hookRise - 0.03 * em,
                      x + left + hookRight - 0.05 * em,
                      y + bottom - hookTop + 0.03 * em,
                      x + left + hookRight, y + bottom - hookTop);
            p.LineTo(x + left + bottomX, y + bottom);
            p.LineTo(x + left + stem, y + bottom - stemRise);
            p.LineTo(x + left + stem, y + barY);
            p.Stroke();
            /* The top arm is the bar, with its small left overhang. */
            p.MoveTo(x + left + arm, y + barY);
            p.LineTo(x + width - 1, y + barY);
            p.Stroke();
            content.draw(p, x + contentX, y + contentTop);
        }, slots, node, content.axis + contentTop, size);
    }

    /* The vertical size variants of STIX Two Math's fences, in em. */
    static fenceVariants(left) {
        const heights = [0.932, 1.186, 1.426, 1.666, 1.906, 2.144,
                         2.384, 2.624, 2.864, 3.100, 3.340, 3.580, 3.820];
        const names = [];
        for (let i = 0; i < heights.length; i++)
            names.push(i === 0 ? left : left + ".s" + i);
        return { names: names, heights: heights };
    }

    static delimiter(character, height, level) {
        if (character === "|") {
            try {
                const size = MathLayout.BodySize *
                             MathLayout.scriptScale(level);
                const outline = MathLayout.glyphOutline("bar", size);
                return MathLayout.glyphBox(outline, size);
            } catch (error) {
                if (typeof Logger !== "undefined")
                    Logger.Warning("math-papper: the bar failed: " +
                                   error.message);
            }
        }
        let base = null;
        if (character === "(") base = "parenleft";
        else if (character === ")") base = "parenright";
        else if (character === "[") base = "bracketleft";
        else if (character === "]") base = "bracketright";
        if (base) {
            const size = MathLayout.BodySize *
                         MathLayout.scriptScale(level);
            const variants = MathLayout.fenceVariants(base);
            let choose = -1;
            for (let i = 0; i < variants.heights.length; i++)
                if (variants.heights[i] * size >= height) {
                    choose = i;
                    break;
                }
            /* taller than the font's largest variant (a matrix of fractions,
             * a system of equations): the drawn fence, which grows to any
             * height, rather than one that leaves the rows outside it */
            if (choose >= 0) {
                try {
                    const outline = MathLayout.glyphOutline(
                        variants.names[choose], size);
                    return MathLayout.glyphBox(outline, size);
                } catch (error) {
                    if (typeof Logger !== "undefined")
                        Logger.Warning("math-papper: the delimiter failed: " +
                                       error.message);
                }
            }
        }
        if (character === "[" || character === "]")
            return MathLayout.bracketBox(height, character, undefined, level);
        return MathLayout.delimiterBox(height, character, undefined, level);
    }

    static delimiterBox(height, character, width, level) {
        if (level === undefined)
            level = 0;
        const scale = MathLayout.scriptScale(level);
        const h = Math.max(26 * scale, height);
        const w = width === undefined ? 9 * scale : width;
        const line = Math.max(1, 1.2 * scale);
        return new MathBox(w, h, h / 2, (p, x, y) => {
            p.Push();
            p.LineWidth = line;
            if (character === "|") {
                p.MoveTo(x + w / 2, y + 0.6 * scale);
                p.LineTo(x + w / 2, y + h - 0.6 * scale);
            } else {
                const top = character === "(" ? w - scale : scale;
                const bulge = character === "(" ? scale : w - scale;
                p.MoveTo(x + top, y + 0.6 * scale);
                p.CurveTo(x + bulge, y + h * 0.25,
                          x + bulge, y + h * 0.75,
                          x + top, y + h - 0.6 * scale);
            }
            p.Stroke();
            p.Pop();
        }, [], null, h / 2);
    }

    static parenBox(inner, node, level) {
        const scale = MathLayout.scriptScale(level);
        const open = MathLayout.delimiter("(", inner.h + 4 * scale, level);
        const close = MathLayout.delimiter(")", inner.h + 4 * scale, level);
        const height = open.h;
        const width = open.w + inner.w + close.w + 2 * scale;
        const ascent = inner.ascent + (height - inner.h) / 2;

        const slots = MathLayout.shifted(inner.slots, open.w + scale,
                                         (height - inner.h) / 2);
        slots.push(MathLayout.slot(open.w + scale, (height - inner.h) / 2,
                                   inner.w, inner.h, "paren.content", node,
                                   { outer: { x: 0, y: 0, w: width, h: height } }));

        return new MathBox(width, height, ascent, (p, x, y) => {
            open.draw(p, x, y);
            inner.draw(p, x + open.w + scale, y + (height - inner.h) / 2);
            close.draw(p, x + open.w + scale + inner.w, y);
        }, slots, node, inner.axis + (height - inner.h) / 2);
    }

    static absBox(inner, node, level) {
        const scale = MathLayout.scriptScale(level);
        const open = MathLayout.delimiter("|", inner.h + 4 * scale, level);
        const close = MathLayout.delimiter("|", inner.h + 4 * scale, level);
        const height = Math.max(open.h, inner.h + 4 * scale);
        const width = inner.w + open.w + close.w + 2 * scale;
        const ascent = inner.ascent + (height - inner.h) / 2;
        const leftY = (height - open.h) / 2;
        const rightY = (height - close.h) / 2;

        const slots = MathLayout.shifted(inner.slots, open.w + scale,
                                         (height - inner.h) / 2);
        slots.push(MathLayout.slot(open.w + scale, (height - inner.h) / 2,
                                   inner.w, inner.h, "abs.content", node,
                                   { outer: { x: 0, y: 0, w: width, h: height } }));

        return new MathBox(width, height, ascent, (p, x, y) => {
            open.draw(p, x, y + leftY);
            inner.draw(p, x + open.w + scale, y + (height - inner.h) / 2);
            close.draw(p, x + open.w + scale + inner.w, y + rightY);
        }, slots, node, inner.axis + (height - inner.h) / 2);
    }

    static bracketBox(height, character, width, level) {
        if (level === undefined)
            level = 0;
        const scale = MathLayout.scriptScale(level);
        const h = Math.max(26 * scale, height);
        const w = width === undefined ? 11 * scale : width;
        const arm = Math.min(7 * scale, w - 2 * scale);
        const line = Math.max(1, 1.2 * scale);
        const inset = 1 * scale;
        return new MathBox(w, h, h / 2, (p, x, y) => {
            p.Push();
            p.LineWidth = line;
            if (character === "[") {
                p.MoveTo(x + inset, y + 0.6 * scale);
                p.LineTo(x + inset + arm, y + 0.6 * scale);
                p.MoveTo(x + inset, y + 0.6 * scale);
                p.LineTo(x + inset, y + h - 0.6 * scale);
                p.MoveTo(x + inset, y + h - 0.6 * scale);
                p.LineTo(x + inset + arm, y + h - 0.6 * scale);
            } else {
                p.MoveTo(x + w - inset, y + 0.6 * scale);
                p.LineTo(x + w - inset - arm, y + 0.6 * scale);
                p.MoveTo(x + w - inset, y + 0.6 * scale);
                p.LineTo(x + w - inset, y + h - 0.6 * scale);
                p.MoveTo(x + w - inset, y + h - 0.6 * scale);
                p.LineTo(x + w - inset - arm, y + h - 0.6 * scale);
            }
            p.Stroke();
            p.Pop();
        }, [], null, h / 2);
    }

    static matrixBox(rows, node, level, displayStyle) {
        if (level === undefined)
            level = 0;
        if (displayStyle === undefined)
            displayStyle = true;
        let columns = 0;
        for (let r = 0; r < rows.length; r++)
            if (rows[r].length > columns) columns = rows[r].length;

        if (rows.length === 0 || columns === 0)
            return MathLayout.tokenBox("[]", level);

        const scale = MathLayout.scriptScale(level);
        const cells = [];
        const widths = new Array(columns);
        const heights = new Array(rows.length);
        for (let c = 0; c < columns; c++) widths[c] = 0;
        for (let r = 0; r < rows.length; r++) heights[r] = 0;

        for (let r = 0; r < rows.length; r++) {
            const line = [];
            for (let c = 0; c < columns; c++) {
                const box = rows[r][c]
                          ? MathLayout.build(rows[r][c], level, displayStyle)
                          : MathLayout.emptyBox(null, level);
                line.push(box);
                if (box.w > widths[c]) widths[c] = box.w;
                if (box.h > heights[r]) heights[r] = box.h;
            }
            cells.push(line);
        }

        const gapX = 8 * scale, gapY = 4 * scale;
        let innerW = 0, innerH = 0;
        for (let c = 0; c < columns; c++) {
            innerW += widths[c];
            if (c > 0) innerW += gapX;
        }
        for (let r = 0; r < rows.length; r++) {
            innerH += heights[r];
            if (r > 0) innerH += gapY;
        }

        const height = Math.max(26 * scale, innerH + 4 * scale);
        const left = MathLayout.delimiter("[", height, level);
        const right = MathLayout.delimiter("]", height, level);
        const leftW = left.w, rightW = right.w;
        const width = innerW + leftW + rightW + 4 * scale;
        const ascent = height / 2;
        const slots = [];

        let yAt = 0;
        for (let r = 0; r < rows.length; r++) {
            let xAt = 0;
            for (let c = 0; c < columns; c++) {
                const box = cells[r][c];
                const x = leftW + 2 * scale + xAt + (widths[c] - box.w) / 2;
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
                let atX = x + leftW + 2 * scale;
                for (let c = 0; c < columns; c++) {
                    const box = cells[r][c];
                    box.draw(p, atX + (widths[c] - box.w) / 2,
                             atY + (heights[r] - box.h) / 2);
                    atX += widths[c] + gapX;
                }
                atY += heights[r] + gapY;
            }
            right.draw(p, x + width - rightW, y);
        }, slots, node, height / 2);
    }

    /* A left brace for a cases block, drawn as a path so it grows to any
     * height without a MATH table or a font assembly. */
    static braceBox(height, level) {
        if (level === undefined)
            level = 0;
        const scale = MathLayout.scriptScale(level);
        const h = Math.max(26 * scale, height);
        const w = 10 * scale;
        const line = Math.max(1, 1.2 * scale);
        return new MathBox(w, h, h / 2, (p, x, y) => {
            p.Push();
            p.LineWidth = line;
            const top = y + 0.7 * scale;
            const bottom = y + h - 0.7 * scale;
            const mid = y + h / 2;
            const stem = x + 0.55 * w;
            p.MoveTo(x + w, top);
            p.CurveTo(x + 0.55 * w, top, stem, y + 0.2 * h,
                      stem, y + 0.35 * h);
            p.CurveTo(stem, y + 0.44 * h, x + 0.1 * w, y + 0.44 * h,
                      x + 0.1 * w, mid);
            p.CurveTo(x + 0.1 * w, y + 0.56 * h, stem, y + 0.56 * h,
                      stem, y + 0.65 * h);
            p.CurveTo(stem, y + 0.8 * h, x + 0.55 * w, bottom,
                      x + w, bottom);
            p.Stroke();
            p.Pop();
        }, [], null, h / 2);
    }

    /* `cases([expr, cond; expr, cond; expr])`: a left brace and a matrix-like
     * table.  The cells are ordinary matrix slots, so the editor can type in
     * them and add rows or columns with the matrix tools. */
    static casesBox(matrix, node, level, displayStyle) {
        if (level === undefined)
            level = 0;
        if (displayStyle === undefined)
            displayStyle = true;
        const rows = matrix.rows || [];
        let columns = 0;
        for (let r = 0; r < rows.length; r++)
            if (rows[r].length > columns) columns = rows[r].length;
        if (!rows.length || !columns)
            return MathLayout.tokenBox("cases()", level);

        const scale = MathLayout.scriptScale(level);
        const cells = [];
        const widths = new Array(columns);
        const heights = new Array(rows.length);
        for (let c = 0; c < columns; c++) widths[c] = 0;
        for (let r = 0; r < rows.length; r++) heights[r] = 0;

        for (let r = 0; r < rows.length; r++) {
            const line = [];
            for (let c = 0; c < columns; c++) {
                const box = rows[r][c]
                          ? MathLayout.build(rows[r][c], level, displayStyle)
                          : MathLayout.emptyBox(null, level);
                line.push(box);
                if (box.w > widths[c]) widths[c] = box.w;
                if (box.h > heights[r]) heights[r] = box.h;
            }
            cells.push(line);
        }

        const gapX = 10 * scale, gapY = 4 * scale;
        let innerW = 0, innerH = 0;
        for (let c = 0; c < columns; c++) {
            innerW += widths[c];
            if (c > 0) innerW += gapX;
        }
        for (let r = 0; r < rows.length; r++) {
            innerH += heights[r];
            if (r > 0) innerH += gapY;
        }

        const height = Math.max(26 * scale, innerH + 4 * scale);
        const brace = MathLayout.braceBox(height, level);
        const braceW = brace.w;
        const pad = 4 * scale;
        const width = braceW + pad + innerW;
        const ascent = height / 2;
        const slots = [];

        let yAt = 0;
        for (let r = 0; r < rows.length; r++) {
            let xAt = braceW + pad;
            for (let c = 0; c < columns; c++) {
                const box = cells[r][c];
                const x = xAt;
                const y = (height - innerH) / 2 + yAt +
                          (heights[r] - box.h) / 2;
                if (rows[r][c]) {
                    slots.push(MathLayout.slot(x, y, box.w, box.h,
                                               "matrix.cell", matrix,
                                               { row: r, column: c }));
                    slots.push.apply(slots, MathLayout.shifted(box.slots, x, y));
                }
                xAt += widths[c] + gapX;
            }
            yAt += heights[r] + gapY;
        }

        return new MathBox(width, height, ascent, (p, x, y) => {
            brace.draw(p, x, y);
            let atY = y + (height - innerH) / 2;
            for (let r = 0; r < rows.length; r++) {
                let atX = x + braceW + pad;
                for (let c = 0; c < columns; c++) {
                    const box = cells[r][c];
                    box.draw(p, atX,
                             atY + (heights[r] - box.h) / 2);
                    atX += widths[c] + gapX;
                }
                atY += heights[r] + gapY;
            }
        }, slots, node, height / 2);
    }

    /* `align([left, right; , continuation])`: a column of rows whose equals
     * signs sit on one column.  An empty left cell continues the line; a row
     * with one cell is a full line and does not draw an equals sign. */
    static alignBox(matrix, node, level, displayStyle) {
        if (level === undefined)
            level = 0;
        if (displayStyle === undefined)
            displayStyle = true;
        const rows = matrix.rows || [];
        if (!rows.length)
            return MathLayout.tokenBox("align()", level);

        const scale = MathLayout.scriptScale(level);
        const gapY = 4 * scale;
        const gapEq = 6 * scale;
        const eq = MathLayout.tokenBox("=", level,
                                       MathLayout.styleFont("constants"));
        const lines = [];
        let leftWidth = 0;
        let rightWidth = 0;
        let fullWidth = 0;
        let innerH = 0;
        let twoColumns = false;

        for (let r = 0; r < rows.length; r++) {
            const row = rows[r];
            const full = row.length === 1;
            let left = null;
            let right = null;
            let lineHeight = 0;
            if (full) {
                if (row[0] && row[0].type !== "empty") {
                    left = MathLayout.build(row[0], level, displayStyle);
                    lineHeight = left.h;
                    if (left.w > fullWidth) fullWidth = left.w;
                }
            } else {
                twoColumns = true;
                if (row[0] && row[0].type !== "empty") {
                    left = MathLayout.build(row[0], level, displayStyle);
                    if (left.w > leftWidth) leftWidth = left.w;
                    if (left.h > lineHeight) lineHeight = left.h;
                }
                if (row[1] && row[1].type !== "empty") {
                    right = MathLayout.build(row[1], level, displayStyle);
                    if (right.w > rightWidth) rightWidth = right.w;
                    if (right.h > lineHeight) lineHeight = right.h;
                }
            }
            lines.push({ row: r, full: full, left: left, right: right,
                         height: lineHeight });
            innerH += lineHeight;
            if (r > 0) innerH += gapY;
        }

        const eqWidth = twoColumns ? eq.w : 0;
        const width = Math.max(fullWidth,
                               leftWidth + eqWidth + rightWidth +
                               (twoColumns ? 2 * gapEq : 0));
        const height = Math.max(26 * scale, innerH + 4 * scale);
        const ascent = height / 2;
        const slots = [];

        let yAt = 0;
        for (let i = 0; i < lines.length; i++) {
            const line = lines[i];
            const y = (height - innerH) / 2 + yAt;
            if (line.full) {
                if (line.left) {
                    const x = 0;
                    slots.push(MathLayout.slot(x, y, line.left.w, line.left.h,
                                               "matrix.cell", matrix,
                                               { row: line.row, column: 0 }));
                    slots.push.apply(slots,
                                     MathLayout.shifted(line.left.slots, x, y));
                }
            } else {
                if (line.left) {
                    const x = leftWidth - line.left.w;
                    const ly = y + (line.height - line.left.h) / 2;
                    slots.push(MathLayout.slot(x, ly, line.left.w, line.left.h,
                                               "matrix.cell", matrix,
                                               { row: line.row, column: 0 }));
                    slots.push.apply(slots,
                                     MathLayout.shifted(line.left.slots, x, ly));
                }
                if (line.right) {
                    const x = leftWidth + eqWidth + 2 * gapEq;
                    const ry = y + (line.height - line.right.h) / 2;
                    slots.push(MathLayout.slot(x, ry, line.right.w,
                                               line.right.h, "matrix.cell",
                                               matrix,
                                               { row: line.row, column: 1 }));
                    slots.push.apply(slots,
                                     MathLayout.shifted(line.right.slots, x, ry));
                }
            }
            yAt += line.height + gapY;
        }

        return new MathBox(width, height, ascent, (p, x, y) => {
            let atY = y + (height - innerH) / 2;
            for (let i = 0; i < lines.length; i++) {
                const line = lines[i];
                if (line.full) {
                    if (line.left)
                        line.left.draw(p, x, atY);
                } else {
                    if (line.left)
                        line.left.draw(p, x + leftWidth - line.left.w,
                                       atY + (line.height - line.left.h) / 2);
                    eq.draw(p, x + leftWidth + gapEq,
                            atY + (line.height - eq.h) / 2);
                    if (line.right)
                        line.right.draw(p, x + leftWidth + eqWidth +
                                           2 * gapEq,
                                        atY + (line.height - line.right.h) / 2);
                }
                atY += line.height + gapY;
            }
        }, slots, node, height / 2);
    }

    /* -------------------------------------------------------- functions */

    static callBox(node, level, displayStyle) {
        const name = node.name;
        if (name === "cases" && node.args.length === 1 &&
            node.args[0].type === "matrix")
            return MathLayout.casesBox(node.args[0], node, level, displayStyle);
        if (name === "align" && node.args.length === 1 &&
            node.args[0].type === "matrix")
            return MathLayout.alignBox(node.args[0], node, level, displayStyle);
        /* exp(u) is the exponential e^u, as the results and LaTeX write it;
         * the exponent stays an editable call argument. */
        if (name === "exp" && node.args.length === 1) {
            let base = MathLayout.symbolBox("e", MathLayout.styleFont("variables"));
            if (level > 0)
                base = MathLayout.scaleBox(base, MathLayout.scriptScale(level));
            const exponent = MathLayout.build(node.args[0], level + 1, false);
            const box = MathLayout.powerBox(base, exponent, node, level);
            for (const slot of box.slots)
                if (slot.kind === "power.exponent") {
                    slot.kind = "call.argument";
                    slot.index = 0;
                }
            return box;
        }
        const args = [];
        for (let i = 0; i < node.args.length; i++)
            args.push(MathLayout.build(node.args[i], level, displayStyle));

        if (name === "sqrt" && args.length === 1)
            return MathLayout.rootBox(args[0], null, node, level, displayStyle);
        if (name === "root" && args.length === 2) {
            const index = MathLayout.build(node.args[1], level + 2, false);
            return MathLayout.rootBox(args[0], index, node, level, displayStyle);
        }
        if (name === "abs" && args.length === 1)
            return MathLayout.absBox(args[0], node, level);
        if (name === "factorial" && args.length === 1)
            return MathLayout.hbox([args[0],
                                    MathLayout.tokenBox("!", level)],
                                   MathLayout.gap(level, 1), node);
        if (name === "log" && args.length === 2) {
            const base = MathLayout.build(node.args[1], level + 1, false);
            return MathLayout.logBox(args[0], base, node, level);
        }
        if (name === "integrate") {
            const built = [args[0]];
            if (node.args.length === 2) {
                built.push(args[1]);
            } else if (node.args.length === 4) {
                built.push(MathLayout.build(node.args[1], level + 1, false));
                built.push(MathLayout.build(node.args[2], level + 1, false));
                built.push(args[3]);
            }
            return MathLayout.integralBox(node, built, level);
        }
        if (name === "sum" || name === "product") {
            const built = [args[0]];
            if (node.args.length >= 3) {
                built.push(MathLayout.build(node.args[1], level + 1, false));
                built.push(MathLayout.build(node.args[2], level + 1, false));
                if (node.args.length >= 4)
                    built.push(MathLayout.build(node.args[3], level + 1, false));
            }
            return MathLayout.sumBox(node, built,
                name === "sum" ? "∑" : "∏", name, level);
        }
        if (name === "diff")
            return MathLayout.diffBox(node, level, displayStyle);
        if (name === "limit") {
            const built = [args[0]];
            if (node.args.length >= 3) {
                /* "lim x→a" whichever order the source has */
                const parts = MathAst.limitParts(node.args);
                built.push(MathLayout.build(parts.variable, level + 1, false));
                built.push(MathLayout.build(parts.point, level + 1, false));
            }
            return MathLayout.limitBox(node, built, level);
        }
        if (name === "matrix" || name === "vector")
            return MathLayout.matrixFunctionBox(node, args, name === "vector",
                                                level, displayStyle);

        const gap = MathLayout.gap(level, 1);
        const separator = MathSyntax.displayArgument();
        const innerBoxes = [];
        for (let i = 0; i < args.length; i++) {
            if (i > 0)
                innerBoxes.push(MathLayout.tokenBox(separator, level));
            innerBoxes.push(args[i]);
        }
        const inner = args.length
                    ? MathLayout.hbox(innerBoxes,
                                      MathLayout.operatorGap(separator, level), node)
                    : MathLayout.emptyBox(node, level);
        const parens = MathLayout.parenBox(inner, node, level);
        /* the name as `f(x) :=` draws it: f in math italic, not upright */
        const box = MathLayout.hbox([MathLayout.nameBox(name, level), parens],
                                    gap, node);
        const parenAt = box.positions[1];
        let content = null;
        for (let i = 0; i < parens.slots.length; i++)
            if (parens.slots[i].kind === "paren.content") {
                content = parens.slots[i];
                break;
            }
        const extra = [];
        if (content) {
            if (args.length === 0) {
                extra.push(MathLayout.slot(parenAt.x + content.x,
                                           parenAt.y + content.y,
                                           content.w, content.h,
                                           "call.argument", node, { index: 0 }));
            } else {
                for (let i = 0; i < args.length; i++) {
                    const at = inner.positions[2 * i];
                    extra.push(MathLayout.slot(parenAt.x + content.x + at.x,
                                               parenAt.y + content.y + at.y,
                                               at.w, at.h,
                                               "call.argument", node,
                                               { index: i }));
                }
            }
        }
        box.slots = box.slots.concat(extra);
        for (let i = 0; i < box.slots.length; i++) {
            const slot = box.slots[i];
            if (slot.node === node && slot.kind === "paren.content")
                slot.outer = { x: 0, y: 0, w: box.w, h: box.h };
        }
        return box;
    }

    static logBox(expression, base, node, level) {
        const name = MathLayout.tokenBox("log", level, undefined, "log");
        /* The base is a real subscript, not a box on the baseline. */
        const head = MathLayout.subscriptBox(name, base, node, level);
        const parens = MathLayout.parenBox(expression, node, level);
        const box = MathLayout.hbox([head, parens],
                                    MathLayout.gap(level, 1), node);
        const at = box.positions[0];
        for (let i = 0; i < head.slots.length; i++) {
            const slot = head.slots[i];
            if (slot.kind === "subscript")
                box.slots.push(MathLayout.slot(at.x + slot.x, at.y + slot.y,
                                               slot.w, slot.h, "log.base", node));
        }
        return box;
    }

    /* A base with a side subscript and superscript, as an integral's limits:
     * the scripts sit at the MATH table's sub/superscript shifts, not at the
     * top and bottom edges of the base's box. */
    static scriptPairBox(base, lower, upper, node, level, italics) {
        const c = MathLayout.MathConstants;
        const gap = MathLayout.gap(level, 1);
        const half = (italics === undefined ? 0 : italics) * base.size / 2;
        /* Up from the base baseline is a smaller y, so the superscript
         * baseline lands SuperscriptBaselineDropMax below the sign's ink top. */
        const supTop = c.SuperscriptBaselineDropMax * base.size -
                       upper.ascent;
        const shift = Math.max(0, -supTop);
        const baseTop = shift;
        const upperTop = supTop + shift;
        const lowerTop = baseTop + base.h +
                         c.SubscriptBaselineDropMin * base.size -
                         lower.ascent;
        const inkRight = base.inkRight === undefined ? base.w : base.inkRight;
        const upperX = inkRight + gap + half;
        /* The lower limit sits under the sign's foot: its right edge is the
         * glyph ink's right edge, not the advance.  A wide limit (`−∞`,
         * `−10`) would then reach back under the foot and hide its sign, so
         * it never starts before the foot's ink ends.  Without a glyph
         * outline the hook is taken as the left half of the sign. */
        const foot = base.footRight === undefined ? base.w / 2
                                                  : base.footRight;
        const lowerX = Math.max(0, foot + gap, inkRight - lower.w);
        const width = Math.max(base.w, upperX + upper.w, lowerX + lower.w);
        const ascent = baseTop + base.ascent;
        const height = Math.max(baseTop + base.h,
                                upperTop + upper.h,
                                lowerTop + lower.h);
        const slots = MathLayout.shifted(base.slots, 0, baseTop)
            .concat(MathLayout.shifted(upper.slots, upperX, upperTop))
            .concat(MathLayout.shifted(lower.slots, lowerX, lowerTop));
        slots.push(MathLayout.slot(0, baseTop, base.w, base.h,
                                   "integral.operator", node));
        slots.push(MathLayout.slot(upperX, upperTop,
                                   upper.w, upper.h, "integral.upper", node));
        slots.push(MathLayout.slot(lowerX, lowerTop,
                                   lower.w, lower.h, "integral.lower", node));

        return new MathBox(width, height, ascent, (p, x, y) => {
            base.draw(p, x, y + baseTop);
            upper.draw(p, x + upperX, y + upperTop);
            lower.draw(p, x + lowerX, y + lowerTop);
        }, slots, node, base.axis + baseTop, base.size);
    }

    static integralBox(node, args, level) {
        if (args.length !== 1 && args.length !== 2 && args.length !== 4)
            return MathLayout.callBoxFallback(node, args, level);

        let expression = args[0];
        let lower = null, upper = null;
        let variable = MathLayout.tokenBox("x", level);

        if (args.length === 2) {
            /* the antiderivative: the paper reads integrate(f, x) so
             * (Engine.calculusSource), not as an integral over all
             * reals */
            variable = args[1];
        } else if (args.length === 4) {
            lower = args[1];
            upper = args[2];
            variable = args[3];
        }

        let big = null;
        try {
            const size = MathLayout.BodySize *
                         MathLayout.scriptScale(level);
            const outline = MathLayout.glyphOutline("uni222B.dsp", size);
            big = MathLayout.glyphBox(outline, size);
        } catch (error) {
            if (typeof Logger !== "undefined")
                Logger.Warning("math-papper: the display integral failed: " +
                               error.message);
        }
        if (!big) {
            big = MathLayout.tokenBox("∫", level, "Monospace 26");
            big.axis = big.h / 2;
        }
        let op = big;
        if (lower && upper)
            op = MathLayout.scriptPairBox(big, lower, upper, node, level,
                MathLayout.MathConstants.IntegralItalicsCorrection);

        const d = MathLayout.hbox([
            MathLayout.tokenBox("d", level),
            variable
        ], MathLayout.gap(level, 1));
        const box = MathLayout.hbox([op, expression, d],
                                    MathLayout.gap(level, 4), node);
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

    /* The display form of a sum or product: the MATH table's .s1 variant,
     * scaled so its ink reaches DisplayOperatorMinHeight em of the body. */
    static displayOperator(kind, level) {
        const c = MathLayout.MathConstants;
        const name = kind === "sum" ? "uni2211.s1" : "uni220F.s1";
        try {
            const base = MathLayout.BodySize *
                         MathLayout.scriptScale(level);
            const probe = MathLayout.glyphOutline(name, base);
            const ink = probe.YMax - probe.YMin;
            const target = c.DisplayOperatorMinHeight * base;
            if (ink > 0) {
                const size = base * target / ink;
                const outline = MathLayout.glyphOutline(name, size);
                return MathLayout.glyphBox(outline, size);
            }
        } catch (error) {
            if (typeof Logger !== "undefined")
                Logger.Warning("math-papper: the display operator failed: " +
                               error.message);
        }
        const big = MathLayout.tokenBox(
            kind === "sum" ? "∑" : "∏", level, "Monospace 22");
        big.axis = big.h / 2;
        return big;
    }

    static sumBox(node, args, operator, kind, level) {
        if (kind === undefined)
            kind = "sum";
        if (args.length !== 3 && args.length !== 4)
            return MathLayout.callBoxFallback(node, args, level);

        const expression = args[0];
        const lower = args[1];
        const upper = args[2];
        const variable = args.length === 4 ? args[3] : null;
        const big = MathLayout.displayOperator(kind, level);
        const lowerText = variable
                        ? MathLayout.hbox([variable,
                                           MathLayout.tokenBox("=", level + 1),
                                           lower],
                                          MathLayout.operatorGap("=", level + 1))
                        : lower;
        /* Display style: the limits sit above and below the operator, centred
         * on it, and the whole stack's axis is the operator's centre. */
        const upperBox = upper;
        const lowerBox = lowerText;
        const stackGap = MathLayout.MathConstants.LowerLimitGapMin * big.size;
        const op = MathLayout.vbox([upperBox, big, lowerBox], stackGap, node,
                                   upperBox.h + stackGap + big.h / 2);
        const box = MathLayout.hbox([op, expression],
                                    MathLayout.gap(level, 5), node);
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

    static diffBox(node, level, displayStyle) {
        /* the fallback takes boxes: diff(f, x, n, a), the derivative at a
         * point, is written as the call */
        if (!node.args || node.args.length < 2 || node.args.length > 3)
            return MathLayout.callBoxFallback(
                node, (node.args || []).map((a) => MathLayout.build(a, level, false)), level);

        const expression = MathLayout.build(node.args[0], level, displayStyle);
        const childLevel = displayStyle ? level : level + 1;
        const variable = MathLayout.build(node.args[1], childLevel, false);
        let top = MathLayout.tokenBox("d", childLevel);
        let bottom = MathLayout.hbox([
            MathLayout.tokenBox("d", childLevel),
            variable
        ], MathLayout.gap(childLevel, 1));
        if (node.args.length === 3) {
            const order = MathLayout.build(node.args[2], childLevel + 1, false);
            top = MathLayout.powerBox(top, order, node, childLevel);
            bottom = MathLayout.powerBox(bottom, order, node, childLevel);
        }
        const fraction = MathLayout.fractionBox(top, bottom, node, level,
                                                displayStyle);
        const box = MathLayout.hbox([fraction, expression],
                                    MathLayout.gap(level, 4), node);
        const operatorBox = box.positions[0];
        const body = box.positions[1];
        box.slots.push(MathLayout.slot(operatorBox.x, operatorBox.y,
                                       operatorBox.w, operatorBox.h,
                                       "diff.operator", node));
        box.slots.push(MathLayout.slot(body.x, body.y, body.w, body.h,
                                       "diff.expression", node));
        return box;
    }

    static limitBox(node, args, level) {
        if (args.length !== 3)
            return MathLayout.callBoxFallback(node, args, level);

        const expression = args[0];
        const variable = args[1];
        const point = args[2];
        const lim = MathLayout.tokenBox("lim", level);
        const under = MathLayout.hbox([
            variable, MathLayout.tokenBox("→", level + 1), point
        ], MathLayout.gap(level + 1, 1));
        const op = MathLayout.vbox([lim, under],
            MathLayout.MathConstants.LowerLimitGapMin * lim.size,
            node, lim.axis);
        const box = MathLayout.hbox([op, expression],
                                    MathLayout.gap(level, 7), node);
        const operatorBox = box.positions[0];
        const body = box.positions[1];
        box.slots.push(MathLayout.slot(operatorBox.x, operatorBox.y,
                                       operatorBox.w, operatorBox.h,
                                       "limit.operator", node));
        box.slots.push(MathLayout.slot(body.x, body.y, body.w, body.h,
                                       "limit.expression", node));
        return box;
    }

    static matrixFunctionBox(node, args, vector, level, displayStyle) {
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
            return MathLayout.callBoxFallback(node, args, level);
        return MathLayout.matrixBox(rows, node, level, displayStyle);
    }

    static callBoxFallback(node, args, level) {
        if (level === undefined)
            level = 0;
        /* the name as `f(x) :=` draws it: f in math italic, not upright */
        const boxes = [MathLayout.nameBox(node.name, level),
                       MathLayout.tokenBox("(", level)];
        const separator = MathSyntax.displayArgument();
        for (let i = 0; i < args.length; i++) {
            if (i > 0) boxes.push(MathLayout.tokenBox(separator, level));
            boxes.push(args[i]);
        }
        boxes.push(MathLayout.tokenBox(")", level));
        return MathLayout.hbox(boxes, MathLayout.gap(level, 1), node);
    }

    /* An assignment's left side is a name, or a function signature whose
     * parameter names are separate editable slots. */
    static signatureBox(text, node, level) {
        const value = typeof text === "string" ? text : "";
        const open = value.indexOf("(");
        const close = value.lastIndexOf(")");

        /* 1 nudo := …: a unit the paper declares, drawn as the quantity it
         * reads, edited as the left side it is */
        if (new Regex(/^1\s+\S+$/).IsMatch(value)) {
            const box = MathLayout.build(MathAst.parse(value), level, true);
            box.slots = [MathLayout.slot(0, 0, box.w, box.h, "assign.lhs", node)];
            return box;
        }
        /* y[i + 1] := …: the element drawn as a subscript, edited as the
         * left side it is */
        let element = null;
        try {
            element = Engine.elementSide(value) ? MathAst.parse(value) : null;
        } catch (error) {
            element = null;
        }
        if (element) {
            const box = MathLayout.indexBox(element, level, true);
            box.slots = [MathLayout.slot(0, 0, box.w, box.h, "assign.lhs", node)];
            return box;
        }

        if (open < 0 || close < open) {
            const box = Engine.identifier(value)
                      ? MathLayout.nameBox(value, level)
                      : MathLayout.tokenBox(value, level, undefined, value);
            box.slots = [MathLayout.slot(0, 0, box.w, box.h, "assign.lhs", node)];
            return box;
        }

        const name = value.slice(0, open);
        const inside = value.slice(open + 1, close).trim();
        const parameters = inside ? inside.split(",") : [];
        const named = (text) => Engine.identifier(text)
                              ? MathLayout.nameBox(text, level)
                              : MathLayout.tokenBox(text, level, undefined, text);
        const boxes = [named(name), MathLayout.tokenBox("(", level)];
        const separator = MathSyntax.displayArgument();
        for (let i = 0; i < parameters.length; i++) {
            if (i > 0)
                boxes.push(MathLayout.tokenBox(separator, level));
            boxes.push(named(parameters[i].trim()));
        }
        boxes.push(MathLayout.tokenBox(")", level));

        const box = MathLayout.hbox(boxes, MathLayout.gap(level, 1), node);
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

    static build(node, level, displayStyle) {
        if (level === undefined)
            level = 0;
        if (displayStyle === undefined)
            displayStyle = true;

        if (!node)
            return MathLayout.emptyBox(null, level);

        if (node.type === "num" || node.type === "sym" ||
            node.type === "unit")
            return MathLayout.leafBox(node, level);
        if (node.type === "empty")
            return MathLayout.emptyBox(node, level);
        if (node.type === "assign") {
            const lhs = MathLayout.signatureBox(node.lhs, node, level);
            const box = MathLayout.hbox([
                lhs,
                MathLayout.tokenBox(":=", level),
                MathLayout.build(node.value, level, displayStyle)
            ], MathLayout.operatorGap(":=", level), node);
            const value = box.positions[2];
            box.slots.push(MathLayout.slot(value.x, value.y, value.w, value.h,
                                           "assign.value", node));
            return box;
        }
        if (node.type === "eval") {
            const sign = node.arrow ? "→" : "=";
            const box = MathLayout.hbox([
                MathLayout.build(node.value, level, displayStyle),
                MathLayout.tokenBox(sign, level)
            ], MathLayout.operatorGap(sign, level), node);
            const op = box.positions[1];
            box.slots.push(MathLayout.slot(op.x, op.y, op.w, op.h,
                                           "eval.op", node));
            return box;
        }
        if (node.type === "unary") {
            /* A relation prefix (`≈ 1.2 m`) is spaced like a relation; a sign
             * hugs its operand. */
            const relation = MathAst.relation(node.op);
            return MathLayout.hbox([
                MathLayout.tokenBox(MathLayout.operatorText(node.op), level),
                MathLayout.build(node.arg, level, displayStyle)
            ], relation ? MathLayout.operatorGap(node.op, level)
                        : MathLayout.gap(level, 1), node);
        }
        if (node.type === "postfix") {
            return MathLayout.hbox([
                MathLayout.build(node.arg, level, displayStyle),
                MathLayout.tokenBox(node.op, level)
            ], MathLayout.gap(level, 1), node);
        }
        if (node.type === "matrix")
            return MathLayout.matrixBox(node.rows, node, level, displayStyle);
        if (node.type === "group")
            return MathLayout.parenBox(
                MathLayout.build(node.value, level, displayStyle), node, level);
        if (node.type === "subscript")
            return MathLayout.subscriptBox(
                MathLayout.build(node.arg, level, displayStyle),
                MathLayout.build(node.sub, level + 1, false), node, level);
        if (node.type === "index")
            return MathLayout.indexBox(node, level, displayStyle);
        if (node.type === "range")
            return MathLayout.rangeBox(node, level, displayStyle);

        if (node.type === "call")
            return MathLayout.callBox(node, level, displayStyle);
        if (node.type === "convert") {
            const value = MathLayout.build(node.value, level, displayStyle);
            const word = MathLayout.tokenBox("to", level,
                                             MathLayout.styleFont("constants"));
            const unit = MathLayout.build(node.unit, level, displayStyle);
            const box = MathLayout.hbox([value, word, unit],
                                        MathLayout.operatorGap("=", level), node);
            const at = box.positions[0], after = box.positions[2];
            const op = box.positions[1];
            box.slots.push(MathLayout.slot(at.x, at.y, at.w, at.h,
                                           "convert.value", node));
            box.slots.push(MathLayout.slot(op.x, op.y, op.w, op.h,
                                           "convert.op", node));
            box.slots.push(MathLayout.slot(after.x, after.y, after.w, after.h,
                                           "convert.unit", node));
            return box;
        }
        if (node.type === "binary") {
            if (node.op === "/") {
                const unit = MathLayout.unitDivisionBox(node, level, displayStyle);
                if (unit)
                    return unit;
                /* A fraction is compact inside: its own children are full
                 * size when it is display style, one level down otherwise. */
                const childLevel = displayStyle ? level : level + 1;
                return MathLayout.fractionBox(
                    MathLayout.buildFractionPart(node.left, childLevel, false),
                    MathLayout.buildFractionPart(node.right, childLevel, false),
                    node, level, displayStyle);
            }
            if (node.op === "^")
                return MathLayout.powerBox(
                    MathLayout.build(node.left, level, displayStyle),
                    MathLayout.build(node.right, level + 1, false), node, level);
            if (node.op === "*" && node.implicit) {
                return MathLayout.hbox([
                    MathLayout.build(node.left, level, displayStyle),
                    MathLayout.build(node.right, level, displayStyle)
                ], MathLayout.operatorGap("*", level), node);
            }
            if (node.op === "*") {
                const how = MathLayout.activeStyle &&
                            MathLayout.activeStyle.multiplication;
                if (how === "space") {
                    return MathLayout.hbox([
                        MathLayout.build(node.left, level, displayStyle),
                        MathLayout.build(node.right, level, displayStyle)
                    ], MathLayout.operatorGap("*", level), node);
                }
                const sign = how === "times" ? "×" : "·";
                return MathLayout.hbox([
                    MathLayout.build(node.left, level, displayStyle),
                    MathLayout.operatorBox(sign, node, level),
                    MathLayout.build(node.right, level, displayStyle)
                ], MathLayout.operatorGap(sign, level), node);
            }
            return MathLayout.hbox([
                MathLayout.build(node.left, level, displayStyle),
                MathLayout.operatorBox(MathLayout.operatorText(node.op), node,
                                       level),
                MathLayout.build(node.right, level, displayStyle)
            ], MathLayout.operatorGap(node.op, level), node);
        }
        return MathLayout.tokenBox(MathAst.source(node), level);
    }

    /* The bar is grouping enough: a denominator the source wrapped in
     * parentheses is set without them, the way a person would write it. */
    static buildFractionPart(node, level, displayStyle) {
        if (node && node.type === "group")
            return MathLayout.build(node.value, level, displayStyle);
        return MathLayout.build(node, level, displayStyle);
    }

    /* A quantity over a unit keeps the unit together: `25 m/s` is `25` beside
     * the fraction `m/s`, and `1.234×10⁻⁴ m/s` sets the value beside a unit
     * that is one fraction of its own -- never a bar under the value, which
     * reads as a division of the value.  A division of numbers or variables
     * is the fraction it was written as. */
    static unitDivisionBox(node, level, displayStyle) {
        if (!node || node.type !== "binary" || node.op !== "/" ||
            !MathLayout.unitSide(node.right))
            return null;
        const split = MathLayout.unitSplit(node);
        if (!split)
            return null;
        const childLevel = displayStyle ? level : level + 1;
        const box = MathLayout.fractionBox(
            MathLayout.buildFractionPart(split.unit, childLevel, false),
            MathLayout.buildFractionPart(node.right, childLevel, false),
            node, level, displayStyle, split.unit);
        if (!split.rest)
            return box;
        return MathLayout.hbox([
            MathLayout.build(split.rest, level, displayStyle),
            box
        ], MathLayout.operatorGap("*", level), node);
    }

    /* The unit among a division's numerator factors, and what multiplies it:
     * the last factor of `25 m`, `kg·m`, `(a + b) m`.  `null` when the
     * numerator has no unit, and then the division is an ordinary fraction. */
    static unitSplit(division) {
        if (!division || division.type !== "binary" || division.op !== "/")
            return null;
        const left = division.left;
        if (!left)
            return null;
        if (MathLayout.unitSide(left))
            return { rest: null, unit: left };
        if (left.type === "binary" && (left.op === "*" || left.op === "×") &&
            MathLayout.unitSide(left.right))
            return { rest: left.left, unit: left.right };
        return null;
    }

    static unitSide(node) {
        if (!node)
            return false;
        if (node.type === "unit")
            return true;
        if (node.type === "sym") {
            /* A result writes a unit's power as one name (`s²`): the unit
             * is what comes before the superscript digits. */
            const base = new Regex(/[\u207B\u2070\u00B9\u00B2\u00B3\u2074-\u2079]+$/)
                .Replace(node.name, "");
            if (base === "")
                return false;
            return typeof Units !== "undefined"
                 ? Units.isUnit(base) : MathLayout.unitSymbols().has(base);
        }
        if (node.type === "group")
            return MathLayout.unitSide(node.value);
        if (node.type === "binary" && node.op === "^")
            return MathLayout.unitSide(node.left);
        if (node.type === "binary" && (node.op === "*" || node.op === "×"))
            return MathLayout.unitSide(node.left) &&
                   MathLayout.unitSide(node.right);
        return false;
    }

    /* The names a formula writes as units: a unit the catalog knows (with
     * an SI prefix or not) right after its number (`2 kg`), under a
     * quantity's fraction bar (`60 km/h`), as the base of a power in such a
     * place (`3 m/s^2`) or after `to`.  The same places
     * `Engine.symbolSource` reads as units.  Answers a Set of sym nodes. */
    static unitNodesOf(ast) {
        const out = new Set();
        const isUnit = (name) => typeof Units !== "undefined"
                               ? Units.isUnit(name)
                               : MathLayout.unitSymbols().has(name);
        const walk = (n, unit) => {
            if (!n || typeof n !== "object")
                return;
            if (n.type === "sym") {
                if (unit && isUnit(n.name))
                    out.add(n);
                return;
            }
            if (n.type === "convert") {
                walk(n.value, false);
                walk(n.unit, true);
                return;
            }
            if (n.type === "group") {
                walk(n.value, unit);
                return;
            }
            if (n.type === "binary") {
                const left = n.left;
                const quantity = Engine.endsInNumber(left) ||
                                 (!!left && Engine.writesQuantity(left));
                if (n.op === "^") {
                    walk(left, unit);
                    walk(n.right, false);
                    return;
                }
                /* inside a unit (`to m/s`, `kg m^2`) every factor is one */
                walk(left, unit && n.op !== "+" && n.op !== "-");
                walk(n.right, (unit && n.op !== "+" && n.op !== "-") ||
                              (quantity && (n.implicit || n.op === "/")));
                return;
            }
            for (const key of ["value", "arg", "sub", "left", "right"])
                walk(n[key], false);
            for (const list of [n.args, ...(n.rows || [])])
                if (list)
                    for (const item of list)
                        walk(item, false);
        };
        walk(ast, false);
        return out;
    }

    /* The units the catalog names (`m`, `s`, `kg`, `N`, `Ω`, …), built once. */
    static unitSymbols() {
        if (!MathLayout.unitNames) {
            MathLayout.unitNames = new Set();
            const units = typeof Catalog !== "undefined" ? Catalog.units : [];
            for (let i = 0; i < units.length; i++)
                MathLayout.unitNames.add(units[i].symbol);
        }
        return MathLayout.unitNames;
    }

    static operatorText(op) {
        if (op === "-") return "−";
        if (op === "<=") return "≤";
        if (op === ">=") return "≥";
        if (op === "!=") return "≠";
        return op;
    }

    /* ------------------------------------------------------------- public */

    static layoutTree(ast, measure, style) {
        if (!ast)
            return null;
        const previous = MathLayout.measurer;
        const previousStyle = MathLayout.activeStyle;
        const previousUnits = MathLayout.unitNodes;
        MathLayout.measurer = measure || null;
        MathLayout.activeStyle = style || null;
        MathLayout.unitNodes = style && (style.units || style.unitColor)
                             ? MathLayout.unitNodesOf(ast) : null;
        try {
            const box = MathLayout.build(ast);
            box.ast = ast;
            if (style && style.color)
                box.color = style.color;
            return box;
        } finally {
            MathLayout.measurer = previous;
            MathLayout.activeStyle = previousStyle;
            MathLayout.unitNodes = previousUnits;
        }
    }

    /* `source` is a formula's text, its LaTeX, or a MathAst already built
     * (a result's tree from the Formatter), which is laid out as it is. */
    static layout(source, measure, style) {
        const tree = source && typeof source === "object" && source.type ? source : null;
        const text = tree ? MathAst.source(tree)
                   : typeof source === "string" ? source.trim() : "";
        if (!text)
            return null;
        const previousStyle = MathLayout.activeStyle;
        MathLayout.activeStyle = style || null;
        try {

        let ast = tree;
        if (!ast && typeof MathLatex !== "undefined" && MathLatex.looksLike(text)) {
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
        /* a result written with bars, ln(|x|), read as abs(x),
         * which is drawn with bars again */
        if (!ast && text.indexOf("|") >= 0 && typeof Scene3D !== "undefined") {
            try {
                ast = MathAst.parse(Scene3D.bars(text));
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
            return MathLayout.layoutTree(ast, measure, style);
        } catch (error) {
            const fallback = MathLayout.textBox(text);
            fallback.ast = ast;
            return fallback;
        }
        } finally {
            MathLayout.activeStyle = previousStyle;
        }
    }

    static height(source, style) {
        const box = MathLayout.layout(source, undefined, style);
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
        if (box.color)
            p.Color = box.color;
        box.draw(p, 0, 0);
        p.Pop();

        return { scale: scale, x: x + 1, y: y + 1 };
    }

    static draw(p, x, y, source, width, height, style) {
        const box = MathLayout.layout(source, MathLayout.painterMeasure(p),
                                      style);
        return MathLayout.drawBox(p, box, x, y, width, height);
    }
}

/* The OpenType MATH constants of STIX Two Math, read from the font's MATH
 * table (unitsPerEm 1000).  Each is a fraction of an em; a MathBox's `size` is
 * the font's pixel size, so a constant becomes `constant * box.size` pixels.
 * A different family needs its own table; these are the defaults the window
 * and the PDF draw with. */
MathLayout.activeStyle = null;

MathLayout.unitNodes = null;
MathLayout.signs = new Set(["ℊ"]);

MathLayout.MathConstants = {
    AxisHeight: 0.258,
    FractionRuleThickness: 0.068,
    FractionNumeratorShiftUp: 0.585,
    FractionNumeratorDisplayStyleShiftUp: 0.640,
    FractionDenominatorShiftDown: 0.585,
    FractionDenominatorDisplayStyleShiftDown: 0.640,
    FractionNumeratorGapMin: 0.068,
    FractionDenominatorGapMin: 0.068,
    FractionNumDisplayStyleGapMin: 0.150,
    FractionDenomDisplayStyleGapMin: 0.150,
    /* The text box carries line leading above the ink; the visible gap needs
     * it back.  Gecko measures the ink, this restores the same clearance. */
    FractionDenominatorExtraGap: 0.180,
    SuperscriptShiftUp: 0.360,
    SuperscriptShiftUpCramped: 0.252,
    SubscriptShiftDown: 0.210,
    SuperscriptBottomMin: 0.120,
    SubscriptTopMax: 0.368,
    SubSuperscriptGapMin: 0.150,
    RadicalRuleThickness: 0.068,
    RadicalExtraAscender: 0.078,
    RadicalVerticalGap: 0.085,
    RadicalDisplayStyleVerticalGap: 0.170,
    RadicalKernBeforeDegree: 0.065,
    RadicalKernAfterDegree: -0.335,
    RadicalDegreeBottomRaisePercent: 0.55,
    /* The STIX Two Math U+221A outline, in em: the hook, the bottom point,
     * the steep stroke and the top arm.  One path draws the whole sign, so
     * the tall form has no seam between a glyph and an extender. */
    RadicalInkRight: 0.829,
    RadicalArm: 0.667,
    RadicalStem: 0.771,
    RadicalBottom: 0.371,
    RadicalHookLeft: 0.018,
    RadicalHookRight: 0.197,
    RadicalHookRise: 0.572,
    RadicalHookTop: 0.682,
    RadicalStemRise: 1.119,
    LowerLimitGapMin: 0.135,
    UpperLimitGapMin: 0.135,
    /* STIX's U+222B italics correction, in em: the upper limit moves right
     * and the lower one left by half of it. */
    IntegralItalicsCorrection: 0.23,
    /* Gecko, nsMathMLmmultiscriptsFrame.cpp:
     *   minSubScriptShift = bmBase.descent + SubscriptBaselineDropMin
     *   minSupScriptShift = bmBase.ascent  - SuperscriptBaselineDropMax
     * The integral's base metrics are its ink. */
    SubscriptBaselineDropMin: 0.160,
    SuperscriptBaselineDropMax: 0.230,
    DisplayOperatorMinHeight: 1.800,
    ScriptPercentScaleDown: 0.70,
    ScriptScriptPercentScaleDown: 0.55
};

/* The family the window and the PDF draw with.  `MathLayout.layout` without a
 * Painter still uses the fixed metrics above, so a test needs no display; a
 * Painter supplies real widths and line heights. */
MathLayout.Family = "STIX Two Math";
MathLayout.GlyphFamily = "STIX Two Math";
MathLayout.BodySize = 11 * 96 / 72;
MathLayout.RadicalVariants = [
    { name: "uni221A",    top: 0.922, bottom: -0.265, barLeft: 0.667, right: 0.829 },
    { name: "uni221A.s1", top: 1.589, bottom: -0.265, barLeft: 0.926, right: 1.076 },
    { name: "uni221A.s2", top: 2.105, bottom: -0.265, barLeft: 1.062, right: 1.212 },
    { name: "uni221A.s3", top: 2.626, bottom: -0.265, barLeft: 1.055, right: 1.205 }
];
/* The MATH table's assembly parts for the radical, in em at a 1000-unit
 * em: s4's 1905-unit advance, x's 651, t's 642, 100 units of connector
 * overlap; t's ink is 641 high and s4 hangs 5 below its baseline. */
MathLayout.RadicalAssembly = {
    base: "uni221A.s4", extender: "uni221A.x", top: "uni221A.t",
    baseAdvance: 1.905, extenderAdvance: 0.651, topAdvance: 0.642,
    overlap: 0.1, topHeight: 0.641, baseBottom: 0.005,
    barLeft: 0.849, right: 1.243
};
MathLayout.measurer = null;
