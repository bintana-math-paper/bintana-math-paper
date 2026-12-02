/*
 * MathLayout -- a small 2D typesetter for the formulas a paper carries.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 *
 * This is the first renderer, not the WYSIWYG editor: the source is still
 * typed linearly, and this draws what it says with stacked fractions, raised
 * exponents, roots, functions and parentheses.  It understands the arithmetic
 * a calculation paper uses (+ - * / ^, parentheses, calls and `name := ...`);
 * anything it cannot parse is drawn as the text that was typed, never lost.
 *
 * Metrics are fixed on purpose: a Monospace 11 line is 14 pixels high and
 * 6.6 pixels a character, a smaller one is 10/5.  A layout can then be built
 * without a Painter, which is what lets a test ask for its size and the PDF
 * and the screen share one box tree.
 */
"use strict";

class MathBox {
    constructor(width, height, draw) {
        this.w = width;
        this.h = height;
        this.draw = draw;
    }
}

class MathParser {
    constructor(tokens) {
        this.tokens = tokens;
        this.at = 0;
    }

    peek() {
        return this.at < this.tokens.length ? this.tokens[this.at] : null;
    }

    take() {
        return this.at < this.tokens.length ? this.tokens[this.at++] : null;
    }

    end() {
        return this.at >= this.tokens.length;
    }

    expression() {
        return this.add();
    }

    add() {
        let left = this.mul();
        while (true) {
            const token = this.peek();
            if (!token || token.k !== "op" || (token.v !== "+" && token.v !== "-"))
                break;
            this.take();
            const right = this.mul();
            left = MathLayout.operatorBox(left, token.v, right);
        }
        return left;
    }

    mul() {
        let left = this.unary();
        while (true) {
            const token = this.peek();
            if (!token)
                break;

            if (token.k === "op" && (token.v === "*" || token.v === "/")) {
                this.take();
                const right = this.unary();
                left = token.v === "/"
                     ? MathLayout.fractionBox(left, right)
                     : MathLayout.operatorBox(left, "·", right);
                continue;
            }
            /* An atom after an atom is implicit multiplication: `2 kg`,
             * `(x+1)(x-1)`, `mass accel`. */
            if (token.k === "num" || token.k === "id" ||
                (token.k === "op" && token.v === "(")) {
                const right = this.unary();
                left = MathLayout.operatorBox(left, " ", right);
                continue;
            }
            break;
        }
        return left;
    }

    unary() {
        const token = this.peek();
        if (token && token.k === "op" && (token.v === "-" || token.v === "+")) {
            this.take();
            const inner = this.unary();
            return MathLayout.hbox([MathLayout.textBox(token.v === "-" ? "−" : "+"),
                                    inner], 1);
        }
        return this.power();
    }

    power() {
        const base = this.primary();
        const token = this.peek();
        if (token && token.k === "op" && token.v === "^") {
            this.take();
            const exponent = this.unary();
            return MathLayout.powerBox(base, exponent);
        }
        return base;
    }

    primary() {
        const token = this.take();
        if (!token)
            throw new Error("the expression ends too soon");

        if (token.k === "num")
            return MathLayout.textBox(token.v);

        if (token.k === "id") {
            const next = this.peek();
            if (next && next.k === "op" && next.v === "(") {
                this.take();
                const args = [];
                if (!(this.peek() && this.peek().k === "op" && this.peek().v === ")")) {
                    args.push(this.expression());
                    while (this.peek() && this.peek().k === "op" && this.peek().v === ",") {
                        this.take();
                        args.push(this.expression());
                    }
                }
                if (!(this.peek() && this.peek().k === "op" && this.peek().v === ")"))
                    throw new Error("a function call is not closed");
                this.take();
                return MathLayout.functionBox(token.v, args);
            }
            return MathLayout.textBox(token.v);
        }

        if (token.k === "op" && token.v === "(") {
            const inner = this.expression();
            const close = this.take();
            if (!close || close.k !== "op" || close.v !== ")")
                throw new Error("a parenthesis is not closed");
            return MathLayout.parenBox(inner);
        }

        throw new Error("unexpected " + token.v);
    }
}

export class MathLayout {

    static textBox(text, font, widthFactor) {
        if (font === undefined) font = "Monospace 11";
        if (widthFactor === undefined)
            widthFactor = font.indexOf("8") >= 0 ? 5.7
                        : font.indexOf("14") >= 0 ? 9.8 : 7.8;
        const height = font.indexOf("8") >= 0 ? 10 : font.indexOf("14") >= 0 ? 18 : 14;
        const width = Math.max(4, text.length * widthFactor);
        return new MathBox(width, height, (p, x, y) => {
            p.Font = font;
            p.Text(text, x, y);
        });
    }

    static hbox(boxes, gap) {
        let width = 0, height = 0;
        for (let i = 0; i < boxes.length; i++) {
            width += boxes[i].w;
            if (i > 0) width += gap;
            if (boxes[i].h > height) height = boxes[i].h;
        }
        return new MathBox(width, height, (p, x, y) => {
            let at = x;
            for (let i = 0; i < boxes.length; i++) {
                boxes[i].draw(p, at, y + (height - boxes[i].h) / 2);
                at += boxes[i].w + gap;
            }
        });
    }

    static operatorBox(left, operator, right) {
        if (!operator)
            return left;
        const op = operator === " " ? MathLayout.textBox("", "Monospace 11", 2.6)
                                    : MathLayout.textBox(operator);
        return MathLayout.hbox([left, op, right], 2);
    }

    static fractionBox(numerator, denominator) {
        const width = Math.max(numerator.w, denominator.w) + 8;
        const height = numerator.h + denominator.h + 6;
        return new MathBox(width, height, (p, x, y) => {
            numerator.draw(p, x + (width - numerator.w) / 2, y);
            p.LineWidth = 1;
            p.MoveTo(x + 1, y + numerator.h + 2);
            p.LineTo(x + width - 1, y + numerator.h + 2);
            p.Stroke();
            denominator.draw(p, x + (width - denominator.w) / 2,
                             y + numerator.h + 4);
        });
    }

    static powerBox(base, exponent) {
        const width = base.w + exponent.w + 1;
        const height = Math.max(base.h, base.h * 0.4 + exponent.h);
        return new MathBox(width, height, (p, x, y) => {
            base.draw(p, x, y + height - base.h);
            exponent.draw(p, x + base.w + 1, y);
        });
    }

    static rootBox(content) {
        const width = content.w + 13;
        const height = content.h + 4;
        return new MathBox(width, height, (p, x, y) => {
            p.Font = "Monospace 14";
            p.Text("√", x, y + 1);
            p.LineWidth = 1;
            p.MoveTo(x + 9, y + 2);
            p.LineTo(x + width, y + 2);
            p.Stroke();
            content.draw(p, x + 10, y + 4);
        });
    }

    static parenBox(inner) {
        const open = MathLayout.textBox("(", "Monospace 14", 8.4);
        const close = MathLayout.textBox(")", "Monospace 14", 8.4);
        return MathLayout.hbox([open, inner, close], 1);
    }

    static functionBox(name, args) {
        if (name === "sqrt" && args.length === 1)
            return MathLayout.rootBox(args[0]);

        const boxes = [MathLayout.textBox(name), MathLayout.textBox("(")];
        for (let i = 0; i < args.length; i++) {
            if (i > 0)
                boxes.push(MathLayout.textBox(","));
            boxes.push(args[i]);
        }
        boxes.push(MathLayout.textBox(")"));
        return MathLayout.hbox(boxes, 1);
    }

    static tokenize(text) {
        const tokens = [];
        let i = 0;

        while (i < text.length) {
            const c = text[i];

            if (c === " " || c === "\t" || c === "\n" || c === "\r") {
                i++;
                continue;
            }
            if ((c >= "0" && c <= "9") ||
                (c === "." && i + 1 < text.length && text[i + 1] >= "0" && text[i + 1] <= "9")) {
                let j = i + 1;
                while (j < text.length && ((text[j] >= "0" && text[j] <= "9") || text[j] === "."))
                    j++;
                tokens.push({ k: "num", v: text.slice(i, j) });
                i = j;
                continue;
            }
            if (c === "−") {
                tokens.push({ k: "op", v: "-" });
                i++;
                continue;
            }
            if (c === "·" || c === "×") {
                tokens.push({ k: "op", v: "*" });
                i++;
                continue;
            }
            if (c === "∕") {
                tokens.push({ k: "op", v: "/" });
                i++;
                continue;
            }
            if (MathLayout.start(c)) {
                let j = i + 1;
                while (j < text.length && MathLayout.part(text[j]))
                    j++;
                tokens.push({ k: "id", v: text.slice(i, j) });
                i = j;
                continue;
            }
            if ("+-*/^(),".indexOf(c) >= 0) {
                tokens.push({ k: "op", v: c });
                i++;
                continue;
            }
            throw new Error("no layout for '" + c + "'");
        }
        return tokens;
    }

    static start(c) {
        return (c >= "a" && c <= "z") || (c >= "A" && c <= "Z") || c === "_" ||
               c.charCodeAt(0) > 127;
    }

    static part(c) {
        return MathLayout.start(c) || (c >= "0" && c <= "9");
    }

    static parse(text) {
        const parser = new MathParser(MathLayout.tokenize(text));
        const box = parser.expression();
        if (!parser.end())
            throw new Error("there is more after the expression");
        return box;
    }

    static layout(source) {
        let text = typeof source === "string" ? source.trim() : "";
        if (!text)
            return null;

        let trailing = false;
        if (text[text.length - 1] === "=" &&
            !MathLayout.ends(text, ":=") && !MathLayout.ends(text, ">=") &&
            !MathLayout.ends(text, "<=") && !MathLayout.ends(text, "!=")) {
            trailing = true;
            text = text.slice(0, -1).trim();
        }

        let box = null;
        const at = text.indexOf(":=");
        if (at >= 0) {
            const left = text.slice(0, at).trim();
            const right = text.slice(at + 2).trim();
            let rhs;
            try {
                rhs = right ? MathLayout.parse(right) : MathLayout.textBox("");
            } catch (error) {
                rhs = MathLayout.textBox(right);
            }
            box = MathLayout.hbox([
                MathLayout.textBox(left),
                MathLayout.textBox(":="),
                rhs
            ], 4);
        } else {
            try {
                box = MathLayout.parse(text);
            } catch (error) {
                box = MathLayout.textBox(text);
            }
        }

        if (trailing)
            box = MathLayout.hbox([box, MathLayout.textBox("=")], 4);
        return box;
    }

    static ends(text, suffix) {
        return text.length >= suffix.length &&
               text.slice(text.length - suffix.length) === suffix;
    }

    /* Draw a source expression inside a frame.  It is scaled down to fit, and
     * clipped, so a formula that is too tall is still readable. */
    static draw(p, x, y, source, width, height) {
        const box = MathLayout.layout(source);
        if (!box || box.w <= 0 || box.h <= 0)
            return;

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
    }
}
