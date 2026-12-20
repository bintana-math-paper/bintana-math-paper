/*
 * MathLatex -- read the LaTeX Qalculate 5.12+ wrote, into MathAst.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 *
 * This is deliberately a small reader, not TeX.  It covers the forms
 * libqalculate's LaTeX output used for a calculation paper:
 *
 *   \frac{a}{b}        a / b
 *   x^{2}, x_{i}       a power and a subscript
 *   \sqrt{x}, \sqrt[n]{x}
 *   \int_{a}^{b} f \,dx
 *   \sum_{n=a}^{b} f, \prod...
 *   \lim_{x \to a} f
 *   \begin{bmatrix} ... \end{bmatrix}
 *   \left( ... \right)
 *   \operatorname{diff}(...), \sin(x), \num{...}, \mathrm{kg}, \text{...}
 *
 * The result is the same tree MathAst produces, so MathLayout draws it and
 * the slots work without a second renderer.  Anything outside the subset
 * raises, and MathLayout falls back to the text it was given.
 */
"use strict";

const LATEX_GREEK = {
    alpha: "α", beta: "β", gamma: "γ", delta: "δ", epsilon: "ε",
    zeta: "ζ", eta: "η", theta: "θ", iota: "ι", kappa: "κ",
    lambda: "λ", mu: "μ", nu: "ν", xi: "ξ", omicron: "ο",
    pi: "π", rho: "ρ", sigma: "σ", tau: "τ", upsilon: "υ",
    phi: "φ", chi: "χ", psi: "ψ", omega: "ω",
    Gamma: "Γ", Delta: "Δ", Theta: "Θ", Lambda: "Λ", Xi: "Ξ",
    Pi: "Π", Sigma: "Σ", Upsilon: "Υ", Phi: "Φ", Psi: "Ψ", Omega: "Ω"
};

const LATEX_FUNCTIONS = {
    sin: "sin", cos: "cos", tan: "tan", cot: "cot", sec: "sec", csc: "csc",
    arcsin: "arcsin", arccos: "arccos", arctan: "arctan",
    sinh: "sinh", cosh: "cosh", tanh: "tanh",
    log: "log", ln: "ln", exp: "exp", abs: "abs"
};

class MathLatexParser {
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

    op(value) {
        const token = this.peek();
        return token !== null && token.k === "op" && token.v === value;
    }

    takeOp(value) {
        if (!this.op(value))
            throw new Error(Locale.Text("expected {0}", value));
        return this.take();
    }

    expression() {
        return this.relation();
    }

    relation() {
        let left = this.add();
        while (true) {
            const token = this.peek();
            if (!token || token.k !== "op" ||
                ["=", "<", ">", "<=", ">=", "!=", "≈", "→"].indexOf(token.v) < 0)
                break;
            this.take();
            const right = this.add();
            left = { type: "binary", op: token.v, left: left, right: right,
                     implicit: false };
        }
        return left;
    }

    add() {
        let left = this.mul();
        while (true) {
            const token = this.peek();
            if (!token || token.k !== "op" || (token.v !== "+" && token.v !== "-"))
                break;
            this.take();
            const right = this.mul();
            left = { type: "binary", op: token.v, left: left, right: right,
                     implicit: false };
        }
        return left;
    }

    startsAtom(token) {
        if (!token)
            return false;
        if (token.k === "id" || token.k === "num" || token.k === "func" ||
            token.k === "text")
            return true;
        if (token.k === "numcmd")
            return true;
        if (token.k === "begin")
            return true;
        if (token.k === "cmd")
            return ["frac", "sqrt", "int", "sum", "prod", "lim", "left"]
                .indexOf(token.v) >= 0;
        if (token.k === "op")
            return ["(", "{", "[", "|"].indexOf(token.v) >= 0;
        return false;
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
                left = { type: "binary", op: token.v, left: left, right: right,
                         implicit: false };
                continue;
            }
            if (this.startsAtom(token)) {
                const right = this.unary();
                left = { type: "binary", op: "*", left: left, right: right,
                         implicit: true };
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
            return { type: "unary", op: token.v, arg: this.unary() };
        }
        return this.power();
    }

    power() {
        let base = this.atom();
        while (true) {
            if (!this.op("^") && !this.op("_"))
                break;
            const op = this.take().v;
            const script = this.readScript();
            if (op === "^")
                base = { type: "binary", op: "^", left: base, right: script,
                         implicit: false };
            else
                base = { type: "subscript", arg: base, sub: script };
        }
        return base;
    }

    readScript() {
        if (this.op("{"))
            return this.readGroup();
        return this.atom();
    }

    readGroup() {
        this.takeOp("{");
        const node = this.expression();
        this.takeOp("}");
        return node;
    }

    readDelimiter() {
        const token = this.take();
        if (!token || token.k !== "op")
            throw new Error(Locale.Text("a delimiter is missing"));
        return token.v;
    }

    atom() {
        const token = this.take();
        if (!token)
            throw new Error(Locale.Text("the expression ends too soon"));

        if (token.k === "num")
            return { type: "num", text: token.v };
        if (token.k === "numcmd")
            return { type: "num", text: token.v };
        if (token.k === "qty") {
            let number;
            try {
                number = MathLatex.parse(token.n);
            } catch (error) {
                number = { type: "num", text: token.n };
            }
            return { type: "binary", op: "*", left: number,
                     right: { type: "unit", name: token.u }, implicit: true };
        }
        if (token.k === "id")
            return { type: "sym", name: token.v };
        if (token.k === "text")
            return { type: "sym", name: token.v };

        if (token.k === "func") {
            if (!this.op("("))
                return { type: "sym", name: token.v };
            return this.call(token.v);
        }

        if (token.k === "op") {
            if (token.v === "(") {
                const inner = this.expression();
                this.takeOp(")");
                return { type: "group", value: inner };
            }
            if (token.v === "[") {
                const inner = this.expression();
                this.takeOp("]");
                return { type: "group", value: inner };
            }
            if (token.v === "{")
                return this.readGroup();
            if (token.v === "|") {
                const inner = this.expression();
                this.takeOp("|");
                return { type: "call", name: "abs", args: [inner] };
            }
            throw new Error(Locale.Text("unexpected {0}", token.v));
        }

        if (token.k === "begin")
            return this.matrix();

        if (token.k !== "cmd")
            throw new Error(Locale.Text("unexpected {0}", token.v));

        if (token.v === "frac") {
            const numerator = this.readGroup();
            const denominator = this.readGroup();
            return { type: "binary", op: "/", left: numerator,
                     right: denominator, implicit: false };
        }
        if (token.v === "sqrt")
            return this.sqrt();
        if (token.v === "int")
            return this.integral();
        if (token.v === "sum")
            return this.sum("sum", "∑");
        if (token.v === "prod")
            return this.sum("product", "∏");
        if (token.v === "lim")
            return this.limit();
        if (token.v === "left")
            return this.delimited();
        if (token.v === "begin")
            return this.matrix();

        throw new Error(Locale.Text("unknown command \\{0}", token.v));
    }

    call(name) {
        this.takeOp("(");
        const args = [];
        if (!this.op(")")) {
            args.push(this.expression());
            while (this.op(",")) {
                this.take();
                args.push(this.expression());
            }
        }
        this.takeOp(")");

        /* Qalculate printed diff(f) for the derivative in x. */
        if (name === "diff" && args.length === 1)
            args.push({ type: "sym", name: "x" });
        return { type: "call", name: name, args: args };
    }

    sqrt() {
        let index = null;
        if (this.op("[")) {
            this.take();
            index = this.expression();
            this.takeOp("]");
        }
        const content = this.readGroup();
        if (index)
            return { type: "call", name: "root", args: [content, index] };
        return { type: "call", name: "sqrt", args: [content] };
    }

    readLimits() {
        let lower = null, upper = null;
        if (this.op("_")) {
            this.take();
            lower = this.readScript();
        }
        if (this.op("^")) {
            this.take();
            upper = this.readScript();
        }
        return { lower: lower, upper: upper };
    }

    integral() {
        const limits = this.readLimits();
        let body = this.add();
        let variable = null;

        if (body.type === "binary" && body.op === "*" && body.implicit &&
            body.right.type === "sym" && body.right.name.length > 1 &&
            body.right.name[0] === "d") {
            variable = { type: "sym", name: body.right.name.slice(1) };
            body = body.left;
        }

        const args = [body];
        if (limits.lower && limits.upper) {
            args.push(limits.lower);
            args.push(limits.upper);
            args.push(variable || { type: "sym", name: "x" });
        }
        return { type: "call", name: "integrate", args: args };
    }

    sum(name, operator) {
        const limits = this.readLimits();
        const body = this.add();
        let lower = limits.lower;
        let upper = limits.upper;
        let variable = null;

        if (lower && lower.type === "binary" && lower.op === "=") {
            variable = lower.left;
            lower = lower.right;
        }

        const args = [body];
        if (lower && upper) {
            args.push(lower);
            args.push(upper);
            if (variable)
                args.push(variable);
        }
        return { type: "call", name: name, args: args };
    }

    limit() {
        let point = null;
        let variable = null;
        if (this.op("_")) {
            this.take();
            const script = this.readScript();
            if (script.type === "binary" && script.op === "→") {
                variable = script.left;
                point = script.right;
            } else {
                variable = script;
            }
        }
        const body = this.add();
        if (!variable)
            variable = { type: "sym", name: "x" };
        if (!point)
            point = { type: "num", text: "0" };
        return { type: "call", name: "limit",
                 args: [body, variable, point] };
    }

    delimited() {
        const open = this.readDelimiter();
        const inner = this.expression();
        const close = this.take();
        if (!close || close.k !== "cmd" || close.v !== "right")
            throw new Error(Locale.Text("a \\left is not closed by \\right"));
        this.readDelimiter();
        return { type: "group", value: inner };
    }

    matrix() {
        const rows = [];
        let row = [];

        while (true) {
            if (this.end())
                throw new Error(Locale.Text("a matrix is not closed"));

            if (this.peek() && this.peek().k === "end")
                break;

            if (this.op("&") || this.op("}")) {
                this.take();
                continue;
            }
            if (this.op("\\\\")) {
                this.take();
                rows.push(row);
                row = [];
                continue;
            }
            if (this.op("[")) {
                /* bmatrix's brackets are structural, not a nested vector. */
                this.take();
                continue;
            }
            if (this.op("]")) {
                this.take();
                continue;
            }

            row.push(this.expression());
            if (this.op("&")) {
                this.take();
                continue;
            }
            if (this.op("\\\\")) {
                this.take();
                rows.push(row);
                row = [];
                continue;
            }
            if (this.peek() && this.peek().k === "end")
                break;
            if (!this.end())
                throw new Error(Locale.Text("a matrix cell is not separated"));
        }

        if (row.length)
            rows.push(row);
        if (this.peek() && this.peek().k === "end")
            this.take();
        return { type: "matrix", rows: rows };
    }
}

export class MathLatex {

    static looksLike(text) {
        const value = typeof text === "string" ? text : "";
        return value.indexOf("$") >= 0 || value.indexOf("\\") >= 0;
    }

    /* The linear source of the LaTeX subset this module reads; the inverse of
     * the display path for formulas Qalculate exported. */
    static source(text) {
        return MathAst.source(MathLatex.parse(text));
    }

    static parse(text) {
        const value = typeof text === "string" ? text.trim() : "";
        if (!value)
            throw new Error(Locale.Text("there is no LaTeX"));

        const parser = new MathLatexParser(MathLatex.tokenize(value));
        const node = parser.expression();
        if (!parser.end())
            throw new Error(Locale.Text("there is more after the expression"));
        return node;
    }

    static readRaw(text, at) {
        if (text[at] !== "{")
            throw new Error(Locale.Text("a command argument is missing"));
        let depth = 1;
        let i = at + 1;
        let out = "";
        while (i < text.length) {
            const c = text[i];
            if (c === "{") {
                depth++;
                out += c;
                i++;
                continue;
            }
            if (c === "}") {
                depth--;
                if (depth === 0)
                    return { text: out, at: i + 1 };
                out += c;
                i++;
                continue;
            }
            out += c;
            i++;
        }
        throw new Error(Locale.Text("a command argument is not closed"));
    }

    static unitText(text) {
        let out = "";
        let i = 0;
        while (i < text.length) {
            const c = text[i];
            if (c === "\\") {
                let j = i + 1;
                let word = "";
                while (j < text.length &&
                       ((text[j] >= "a" && text[j] <= "z") ||
                        (text[j] >= "A" && text[j] <= "Z"))) {
                    word += text[j++];
                }
                i = j;
                if (word === "cdot") out += "·";
                else if (word === "per") out += "/";
                else if (word === "squared") out += "²";
                else if (word === "cubed") out += "³";
                else if (word === "second") out += "s";
                else if (word === "minute") out += "min";
                else if (word === "hour") out += "h";
                else if (word === "micro") out += "µ";
                else if (word === "degree") out += "°";
                else if (word === "frac" && text[i] === "{") {
                    const numerator = MathLatex.readRaw(text, i);
                    const denominator = MathLatex.readRaw(text, numerator.at);
                    out += MathLatex.unitText(numerator.text) + "/" +
                           MathLatex.unitText(denominator.text);
                    i = denominator.at;
                } else if ((word === "mathrm" || word === "text" ||
                            word === "textup" || word === "operatorname" ||
                            word === "mathsf") && text[i] === "{") {
                    const group = MathLatex.readRaw(text, i);
                    out += MathLatex.unitText(group.text);
                    i = group.at;
                } else if (word && Dictionary.Has(LATEX_GREEK, word)) {
                    out += Dictionary.Get(LATEX_GREEK, word);
                } else if (word) {
                    out += word;
                }
                continue;
            }
            if (c === "{") {
                const group = MathLatex.readRaw(text, i);
                out += MathLatex.unitText(group.text);
                i = group.at;
                continue;
            }
            if (c === "^" && text[i + 1] === "{") {
                const group = MathLatex.readRaw(text, i + 1);
                out += "^" + MathLatex.unitText(group.text);
                i = group.at;
                continue;
            }
            if (c === "}" || c === "$") {
                i++;
                continue;
            }
            if (c === "~") {
                out += " ";
                i++;
                continue;
            }
            out += c;
            i++;
        }
        out = out.replace(" /", "/").replace("/ ", "/");
        out = out.replace(" ·", "·").replace("· ", "·");
        return out.trim();
    }

    static tokenize(text) {
        const tokens = [];
        let i = 0;

        while (i < text.length) {
            const c = text[i];

            if (c === " " || c === "\t" || c === "\n" || c === "\r" ||
                c === "$" || c === "~") {
                i++;
                continue;
            }

            if (c === "\\") {
                if (i + 1 < text.length && text[i + 1] === "\\") {
                    tokens.push({ k: "op", v: "\\\\" });
                    i += 2;
                    continue;
                }

                let j = i + 1;
                let word = "";
                while (j < text.length &&
                       ((text[j] >= "a" && text[j] <= "z") ||
                        (text[j] >= "A" && text[j] <= "Z"))) {
                    word += text[j++];
                }
                i = j;
                if (!word) {
                    const next = text[i];
                    if (next === "," || next === ";" || next === ":" ||
                        next === "!" || next === " ")
                        { i++; continue; }
                    if ("{}%_&".indexOf(next) >= 0) {
                        tokens.push({ k: "op", v: next });
                        i++;
                        continue;
                    }
                    throw new Error(Locale.Text("a backslash is not followed by a command"));
                }
                if (word === "displaystyle" || word === "textstyle" ||
                    word === "scriptstyle" || word === "limits" ||
                    word === "nolimits" || word === "quad" ||
                    word === "qquad")
                    continue;

                if (word === "left" || word === "right") {
                    tokens.push({ k: "cmd", v: word });
                    continue;
                }
                if (word === "frac" || word === "sqrt" || word === "int" ||
                    word === "sum" || word === "prod" || word === "lim" ||
                    word === "begin" || word === "end") {
                    if (word === "begin" || word === "end") {
                        const raw = MathLatex.readRaw(text, i);
                        tokens.push({ k: word, v: raw.text.trim() });
                        i = raw.at;
                    } else {
                        tokens.push({ k: "cmd", v: word });
                    }
                    continue;
                }
                if (word === "operatorname" || word === "mathrm" ||
                    word === "text") {
                    const raw = MathLatex.readRaw(text, i);
                    if (word === "operatorname")
                        tokens.push({ k: "func", v: raw.text.trim() });
                    else
                        tokens.push({ k: "text", v: raw.text.trim() });
                    i = raw.at;
                    continue;
                }
                if (word === "num") {
                    const raw = MathLatex.readRaw(text, i);
                    tokens.push({ k: "numcmd", v: raw.text.trim() });
                    i = raw.at;
                    continue;
                }
                if (word === "qty") {
                    /* \qty[options]{number}{unit}; the options carry
                     * parse-numbers and the unit is Qalculate's own spelling. */
                    if (text[i] === "[") {
                        let depth = 1;
                        i++;
                        while (i < text.length && depth > 0) {
                            if (text[i] === "[") depth++;
                            else if (text[i] === "]") depth--;
                            i++;
                        }
                    }
                    const number = MathLatex.readRaw(text, i);
                    const unit = MathLatex.readRaw(text, number.at);
                    tokens.push({ k: "qty", n: number.text.trim(),
                                  u: MathLatex.unitText(unit.text) });
                    i = unit.at;
                    continue;
                }
                if (Dictionary.Has(LATEX_FUNCTIONS, word)) {
                    tokens.push({ k: "func",
                                  v: Dictionary.Get(LATEX_FUNCTIONS, word) });
                    continue;
                }
                if (Dictionary.Has(LATEX_GREEK, word)) {
                    tokens.push({ k: "id",
                                  v: Dictionary.Get(LATEX_GREEK, word) });
                    continue;
                }
                if (word === "infty") {
                    tokens.push({ k: "id", v: "∞" });
                    continue;
                }
                if (word === "to") {
                    tokens.push({ k: "op", v: "→" });
                    continue;
                }
                if (word === "approx") {
                    tokens.push({ k: "op", v: "≈" });
                    continue;
                }
                if (word === "cdot" || word === "times") {
                    tokens.push({ k: "op", v: "*" });
                    continue;
                }
                if (word === "div") {
                    tokens.push({ k: "op", v: "/" });
                    continue;
                }
                if (word === "pm") {
                    tokens.push({ k: "op", v: "±" });
                    continue;
                }
                if (word === "le" || word === "leq") {
                    tokens.push({ k: "op", v: "<=" });
                    continue;
                }
                if (word === "ge" || word === "geq") {
                    tokens.push({ k: "op", v: ">=" });
                    continue;
                }
                if (word === "ne" || word === "neq") {
                    tokens.push({ k: "op", v: "!=" });
                    continue;
                }
                if (word === "cdots" || word === "ldots") {
                    tokens.push({ k: "text", v: "…" });
                    continue;
                }
                throw new Error(Locale.Text("unknown command \\{0}", word));
            }

            if ((c >= "0" && c <= "9") ||
                (c === "." && i + 1 < text.length &&
                 text[i + 1] >= "0" && text[i + 1] <= "9")) {
                let j = i + 1;
                while (j < text.length &&
                       ((text[j] >= "0" && text[j] <= "9") || text[j] === "."))
                    j++;
                tokens.push({ k: "num", v: text.slice(i, j) });
                i = j;
                continue;
            }

            if ((c >= "a" && c <= "z") || (c >= "A" && c <= "Z") ||
                c.charCodeAt(0) > 127) {
                let j = i + 1;
                while (j < text.length &&
                       ((text[j] >= "a" && text[j] <= "z") ||
                        (text[j] >= "A" && text[j] <= "Z") ||
                        (text[j] >= "0" && text[j] <= "9") ||
                        text[j].charCodeAt(0) > 127))
                    j++;
                tokens.push({ k: "id", v: text.slice(i, j) });
                i = j;
                continue;
            }

            if (c === ":" && i + 1 < text.length && text[i + 1] === "=") {
                tokens.push({ k: "op", v: ":=" });
                i += 2;
                continue;
            }

            if ("+-*/=<>()[]{}.,;!%|^_&".indexOf(c) >= 0) {
                tokens.push({ k: "op", v: c });
                i++;
                continue;
            }

            throw new Error(Locale.Text("no LaTeX token for '{0}'", c));
        }

        return tokens;
    }
}
