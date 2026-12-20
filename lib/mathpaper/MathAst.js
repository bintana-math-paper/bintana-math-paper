/*
 * MathAst -- the expression tree the 2D layout and the cursor editor share.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 *
 * The parser is deliberately the subset a calculation paper writes by hand:
 * arithmetic, comparisons, powers, postfix ! and %, function calls, matrices
 * and `name := expression`.  The evaluators read its tree too (`Numeric`,
 * `Compiled`); the renderer falls back to the text it was given for anything
 * it cannot read, and the paper stores the source, not the tree.
 *
 * Nodes are plain objects:
 *
 *   { type: "num", text }
 *   { type: "sym", name }
 *   { type: "unary", op, arg }
 *   { type: "binary", op, left, right, implicit }
 *   { type: "postfix", op, arg }
 *   { type: "call", name, args }
 *   { type: "matrix", rows }          rows: arrays of nodes
 *   { type: "group", value }          parentheses the source wrote
 *   { type: "subscript", arg, sub }   a LaTeX-style subscript
 *   { type: "index", arg, args }      v[i], M[i, j]: an element, counted from 1
 *   { type: "range", args }           a..b, or a, b..c (args [a, b, c]): a column
 *                                     of values from a to b, step 1 or b − a
 *   { type: "unit", name }            a unit from LaTeX or a result
 *   { type: "empty" }                 a slot with nothing in it yet
 *   { type: "assign", lhs, value }
 *   { type: "eval", value }           a trailing `=` (show the value)
 *   { type: "eval", value, arrow }    a trailing `→` (work it out symbolically)
 *
 * `MathAst.source(node)` is the inverse: a linear string the parser reads.
 */
"use strict";

class MathAstParser {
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

    /* `a..b`, the loosest of all: `1..n + 1` runs to n + 1.  `a, b..c`
     * (the second value sets the step) is read by MathAst.parse, where a
     * comma cannot be an argument's. */
    expression() {
        const first = this.comparison();
        const token = this.peek();
        if (token && token.k === "op" && token.v === "..") {
            this.take();
            return { type: "range", args: [first, this.comparison()] };
        }
        return first;
    }

    comparison() {
        let left = this.conversion();
        while (true) {
            const token = this.peek();
            if (!token || token.k !== "op" ||
                ["=", "<", ">", "<=", ">=", "!=", "≈"].indexOf(token.v) < 0)
                break;
            this.take();
            const right = this.conversion();
            left = { type: "binary", op: token.v, left: left, right: right, implicit: false };
        }
        return left;
    }

    /* `2 m to ft`: the conversion word (Qalculate's), with the unit after
     * it.  The
     * unit may be missing -- `2 m to` is where typing stops for a moment, and
     * a half-typed `2 m to)` inside a call -- and is then the empty slot the
     * editor fills. */
    conversion() {
        let left = this.add();
        while (true) {
            const token = this.peek();
            if (!token || token.k !== "id" || token.v !== "to")
                break;
            this.take();
            left = { type: "convert", value: left,
                     unit: this.startsUnit() ? this.mul() : { type: "empty" } };
        }
        return left;
    }

    /* Whether what follows can begin a unit: a number, a name, a bracket or
     * a sign.  A closer, a comma or a relation cannot. */
    startsUnit() {
        const token = this.peek();
        if (!token)
            return false;
        if (token.k !== "op")
            return true;
        return token.v === "(" || token.v === "[" || token.v === "-" ||
               token.v === "+";
    }

    add() {
        let left = this.mul();
        while (true) {
            const token = this.peek();
            if (!token || token.k !== "op" || (token.v !== "+" && token.v !== "-"))
                break;
            this.take();
            const right = this.mul();
            left = { type: "binary", op: token.v, left: left, right: right, implicit: false };
        }
        return left;
    }

    mul() {
        let left = this.unary();
        while (true) {
            const token = this.peek();
            if (!token)
                break;

            if (token.k === "op" && (token.v === "*" || token.v === "×" ||
                                     token.v === "/")) {
                const before = this.at > 0 ? this.tokens[this.at - 1] : null;
                this.take();
                let right = this.unary();
                if (token.v === "/")
                    right = this.denominator(left, right,
                                             !!(before && before.spaceAfter) &&
                                             !!token.spaceAfter);
                left = { type: "binary", op: token.v, left: left, right: right, implicit: false };
                continue;
            }
            if (token.k === "num" || token.k === "id" ||
                (token.k === "op" && token.v === "(") ||
                (token.k === "op" && token.v === "[")) {
                if (token.k === "id" && token.v === "to")
                    break;
                const right = this.unary();
                left = { type: "binary", op: "*", left: left, right: right, implicit: true };
                continue;
            }
            break;
        }
        return left;
    }

    /* What a `/` divides by, read the way Qalculate read it, so the sheet
     * draws the value computed: with a space on each side the whole
     * juxtaposition that follows (`6 / 3 m` is 6/(3 m), `x / 2 y` is
     * x/(2y)); written tight, a number and the unit after it are one
     * quantity (`2.010 kg/0.010 kg` is a ratio of masses), but between two
     * plain numbers the slash is a fraction (`6/3 m` is (6/3) m, `x/2 y`
     * is (x/2) y). */
    denominator(left, right, spaced) {
        const operand = (token) => !!token &&
            (token.k === "num" || (token.k === "id" && token.v !== "to") ||
             (token.k === "op" && (token.v === "(" || token.v === "[")));
        if (spaced) {
            while (operand(this.peek()))
                right = { type: "binary", op: "*", left: right,
                          right: this.unary(), implicit: true };
            return right;
        }
        if (right.type !== "num" || !left || left.type === "num")
            return right;
        while (this.peek() && this.peek().k === "id" &&
               MathAst.isUnitName(this.peek().v))
            right = { type: "binary", op: "*", left: right,
                      right: this.unary(), implicit: true };
        return right;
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
        const base = this.postfix();
        const token = this.peek();
        if (token && token.k === "op" && token.v === "^") {
            this.take();
            const exponent = this.unary();
            return { type: "binary", op: "^", left: base, right: exponent, implicit: false };
        }
        return base;
    }

    postfix() {
        let node = this.primary();
        while (true) {
            const token = this.peek();
            /* `v[2]` and `M[i, j]`, the bracket written right after a name,
             * a call or a parenthesis, is an element; `v [2]` with a space
             * is still the product of v and the vector [2] */
            if (token && token.k === "op" && token.v === "[" &&
                ["sym", "call", "group", "index"].indexOf(node.type) >= 0 &&
                !this.tokens[this.at - 1].spaceAfter) {
                this.take();
                node = { type: "index", arg: node, args: this.indices() };
                continue;
            }
            if (!token || token.k !== "op" || (token.v !== "!" && token.v !== "%"))
                break;
            this.take();
            let op = token.v;
            /* `5!!` is the double factorial, 5·3·1; `(5!)!` is 120! */
            if (op === "!") {
                const next = this.peek();
                if (next && next.k === "op" && next.v === "!") {
                    this.take();
                    op = "!!";
                }
            }
            node = { type: "postfix", op: op, arg: node };
        }
        return node;
    }

    /* The indices after `[`, up to its `]`: one for a vector, a row and a
     * column for a matrix. */
    indices() {
        const out = [this.expression()];
        while (this.peek() && this.peek().k === "op" && this.peek().v === ",") {
            this.take();
            out.push(this.expression());
        }
        const close = this.take();
        if (!close || close.k !== "op" || close.v !== "]")
            throw new Error(Locale.Text("an index is not closed: v[i] or M[i, j]"));
        if (out.length > 2)
            throw new Error(Locale.Text("an index is v[i] or M[i, j]"));
        return out;
    }

    primary() {
        const token = this.take();
        if (!token)
            throw new Error(Locale.Text("the expression ends too soon"));

        if (token.k === "num")
            return { type: "num", text: token.v };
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
                    throw new Error(Locale.Text("a function call is not closed"));
                this.take();
                return { type: "call", name: token.v, args: args };
            }
            return { type: "sym", name: token.v };
        }
        if (token.k === "op" && token.v === "(") {
            const inner = this.expression();
            const close = this.take();
            if (!close || close.k !== "op" || close.v !== ")")
                throw new Error(Locale.Text("a parenthesis is not closed"));
            return { type: "group", value: inner };
        }
        if (token.k === "op" && token.v === "[")
            return this.matrix();

        /* A relation written before its expression: `≈ 1.235×10^3 m` is how
         * an approximate result reads, and the draw parses it as it parses a
         * source.  The prefix is a one-sided relation, precedence as low as
         * one, so it never needs parentheses in the source it writes back. */
        if (token.k === "op" && MathAst.relation(token.v))
            return { type: "unary", op: token.v, arg: this.conversion() };

        throw new Error(Locale.Text("unexpected {0}", token.v));
    }

    matrix() {
        const rows = [];
        let row = [];

        if (this.peek() && this.peek().k === "op" && this.peek().v === "]") {
            this.take();
            return { type: "matrix", rows: rows };
        }

        while (true) {
            if (this.peek() && this.peek().k === "op" &&
                (this.peek().v === "," || this.peek().v === ";" || this.peek().v === "]"))
                row.push({ type: "empty" });
            else
                row.push(this.expression());

            const token = this.take();
            if (!token)
                throw new Error(Locale.Text("a matrix is not closed"));
            if (token.k !== "op")
                throw new Error(Locale.Text("a matrix cell is not separated"));
            if (token.v === ",")
                continue;
            if (token.v === ";") {
                rows.push(row);
                row = [];
                continue;
            }
            if (token.v === "]") {
                rows.push(row);
                break;
            }
            throw new Error(Locale.Text("unexpected {0} in a matrix", token.v));
        }
        return { type: "matrix", rows: rows };
    }
}

export class MathAst {

    /* The relation operators: `a ≈ b`, and the `≈ b` an approximate result
     * is drawn from. */
    static relation(op) {
        return ["=", "<", ">", "<=", ">=", "!=", "≈"].indexOf(op) >= 0;
    }

    /* A source of data -- a table's vector of thousands of numbers -- is
     * read by the pass several times (the definitions, each region using it,
     * the plots): its tree is kept, a few at a time, since nothing edits a
     * tree that long.  Any other source is read afresh, as its editor
     * changes the tree it gets. */
    static parse(text) {
        if (typeof text !== "string" || text.length < MathAst.longSource)
            return MathAst.parseNow(text);
        const kept = MathAst.longParsed;
        if (kept.has(text))
            return kept.get(text);
        const tree = MathAst.parseNow(text);
        if (kept.size >= 16)
            kept.delete(kept.keys().next().value);
        kept.set(text, tree);
        return tree;
    }

    static parseNow(text) {
        let value = typeof text === "string" ? text.trim() : "";
        if (!value)
            return null;

        let evalAtEnd = false, arrowAtEnd = false;
        if (value[value.length - 1] === "=" &&
            !MathAst.ends(value, ":=") && !MathAst.ends(value, ">=") &&
            !MathAst.ends(value, "<=") && !MathAst.ends(value, "!=")) {
            evalAtEnd = true;
            value = value.slice(0, -1).trim();
        } else if (MathAst.ends(value, "→") || MathAst.ends(value, "->")) {
            /* `→` works the formula out symbolically: Mathcad's and SMath's
             * arrow, at the end as `=` is */
            arrowAtEnd = true;
            value = value.slice(0, MathAst.ends(value, "→") ? -1 : -2).trim();
            if (!value)
                throw new Error(Locale.Text("→ needs a formula before it"));
        }

        const assign = value.indexOf(":=");
        if (assign >= 0) {
            const lhs = value.slice(0, assign).trim();
            const rhs = value.slice(assign + 2).trim();
            if (!lhs || !rhs)
                throw new Error(Locale.Text("an assignment needs a name and an expression"));
            return { type: "assign", lhs: lhs, value: MathAst.parse(rhs) };
        }

        const parser = new MathAstParser(MathAst.tokenize(value));
        let node = parser.expression();
        /* `0, 0.25..1`: a first value, then the range from the second */
        const comma = parser.peek();
        if (comma && comma.k === "op" && comma.v === "," && node.type !== "range") {
            parser.take();
            const rest = parser.expression();
            if (rest.type !== "range" || rest.args.length !== 2)
                throw new Error(Locale.Text("there is more after the expression"));
            node = { type: "range", args: [node, rest.args[0], rest.args[1]] };
        }
        if (!parser.end())
            throw new Error(Locale.Text("there is more after the expression"));
        if (arrowAtEnd)
            return { type: "eval", value: node, arrow: true };
        return evalAtEnd ? { type: "eval", value: node } : node;
    }

    static ends(text, suffix) {
        return text.length >= suffix.length &&
               text.slice(text.length - suffix.length) === suffix;
    }

    static start(c) {
        return (c >= "a" && c <= "z") || (c >= "A" && c <= "Z") || c === "_" ||
               c.charCodeAt(0) > 127;
    }

    static part(c) {
        return MathAst.start(c) || (c >= "0" && c <= "9");
    }

    static tokenize(text) {
        const tokens = [];
        let i = 0;

        while (i < text.length) {
            const c = text[i];

            if (c === " " || c === "\t" || c === "\n" || c === "\r") {
                /* a `/` reads its right side by the spaces around it */
                if (tokens.length)
                    tokens[tokens.length - 1].spaceAfter = true;
                i++;
                continue;
            }
            /* `..` (or `…`) makes a range */
            if ((c === "." && text[i + 1] === ".") || c === "…") {
                tokens.push({ k: "op", v: ".." });
                i += c === "…" ? 1 : 2;
                continue;
            }
            if (c === "−") {
                tokens.push({ k: "op", v: "-" });
                i++;
                continue;
            }
            /* `→` (or `->`) is the symbolic evaluation, at the end of a
             * formula; a conversion is written `to` (decision 20) */
            if ((c === "-" && text[i + 1] === ">") || c === "→")
                throw new Error(Locale.Text("→ works a formula out, at its end; a conversion " +
                                "is written `to`"));
            /* `·` is the multiplication the style draws; a typed `×` is a
             * times sign and keeps its own glyph (a scientific result writes
             * `1.235×10^3`). */
            if (c === "×" || c === "·") {
                tokens.push({ k: "op", v: c === "×" ? "×" : "*" });
                i++;
                continue;
            }
            if (c === "∕") {
                tokens.push({ k: "op", v: "/" });
                i++;
                continue;
            }
            if (c === "≈") {
                tokens.push({ k: "op", v: "≈" });
                i++;
                continue;
            }
            if (c === "≤" || c === "≥" || c === "≠") {
                tokens.push({ k: "op", v: c === "≤" ? "<=" : c === "≥" ? ">=" : "!=" });
                i++;
                continue;
            }
            if ((c >= "0" && c <= "9") ||
                (c === "." && i + 1 < text.length && text[i + 1] >= "0" && text[i + 1] <= "9")) {
                let j = i + 1;
                /* `1..5` is a range, not 1. and .5 */
                while (j < text.length && ((text[j] >= "0" && text[j] <= "9") ||
                                           (text[j] === "." && text[j + 1] !== ".")))
                    j++;
                /* `1e-3` and `2.5E6` are one number; `2e` is still 2 times
                 * Euler's number, because no digit follows the e. */
                if (j < text.length && (text[j] === "e" || text[j] === "E")) {
                    let k = j + 1;
                    if (k < text.length && (text[k] === "+" || text[k] === "-"))
                        k++;
                    if (k < text.length && text[k] >= "0" && text[k] <= "9") {
                        k++;
                        while (k < text.length && text[k] >= "0" && text[k] <= "9")
                            k++;
                        j = k;
                    }
                }
                tokens.push({ k: "num", v: text.slice(i, j) });
                i = j;
                continue;
            }
            if (MathAst.start(c)) {
                let j = i + 1;
                while (j < text.length && MathAst.part(text[j]))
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
            if (c === "<" && i + 1 < text.length && text[i + 1] === "=") {
                tokens.push({ k: "op", v: "<=" });
                i += 2;
                continue;
            }
            if (c === ">" && i + 1 < text.length && text[i + 1] === "=") {
                tokens.push({ k: "op", v: ">=" });
                i += 2;
                continue;
            }
            if (c === "!" && i + 1 < text.length && text[i + 1] === "=") {
                tokens.push({ k: "op", v: "!=" });
                i += 2;
                continue;
            }
            if ("+-*/^!%(),[];=<>".indexOf(c) >= 0) {
                tokens.push({ k: "op", v: c });
                i++;
                continue;
            }
            throw new Error(Locale.Text("no token for '{0}'", c));
        }
        return tokens;
    }

    /* A unit the catalog knows, with an SI prefix or not (`kg`, `kN`, `μm`,
     * `hPa`).  `Units` owns the prefix table so the parser, the layout and
     * the exporters agree on every prefix. */
    static isUnitName(name) {
        if (typeof Units !== "undefined")
            return Units.isUnit(name);
        if (typeof Catalog === "undefined")
            return false;
        if (!MathAst.units) {
            MathAst.units = new Set();
            for (const unit of Catalog.units)
                MathAst.units.add(unit.symbol);
        }
        return MathAst.units.has(name);
    }

    static precedence(node) {
        if (!node)
            return 0;
        if (node.type === "binary") {
            if (["=", "<", ">", "<=", ">=", "!=", "≈"].indexOf(node.op) >= 0) return 1;
            if (node.op === "+" || node.op === "-") return 2;
            if (node.op === "*" || node.op === "×" || node.op === "/") return 3;
            if (node.op === "^") return 5;
        }
        if (node.type === "convert") return 1;
        if (node.type === "range") return 0;
        if (node.type === "unary")
            return MathAst.relation(node.op) ? 1 : 4;
        if (node.type === "postfix") return 6;
        if (node.type === "num" || node.type === "sym" || node.type === "call" ||
            node.type === "matrix" || node.type === "group" ||
            node.type === "subscript" || node.type === "unit" ||
            node.type === "index" || node.type === "empty") return 7;
        return 7;
    }

    static grouped(node, parentPrecedence, rightSide, op) {
        let text = MathAst.source(node);
        const prec = MathAst.precedence(node);
        if (prec < parentPrecedence ||
            (rightSide && prec === parentPrecedence &&
             (op === "-" || op === "/" || op === "^")))
            text = "(" + text + ")";
        return text;
    }

    /* Whether a tree uses the name as a symbol anywhere. */
    static uses(node, name) {
        if (!node || typeof node !== "object")
            return false;
        if (node.type === "sym")
            return node.name === name;
        for (const key of ["value", "arg", "sub", "left", "right"])
            if (MathAst.uses(node[key], name))
                return true;
        for (const list of [node.args, ...(node.rows || [])])
            if (list)
                for (const item of list)
                    if (MathAst.uses(item, name))
                        return true;
        return false;
    }

    /* A limit's parts from its arguments in either order: limit(f, x, a),
     * as the palette and LaTeX build it and it reads ("lim x→a"), or
     * limit(f, a, x), as Qalculate took it.  The variable is the bare
     * symbol of the two; when both are, the one the body uses; else that
     * last order.  `rest` is a one-sided limit's direction. */
    static limitParts(args) {
        const body = args[0], p = args[1], q = args[2];
        const bare = (n) => !!n && n.type === "sym";
        let variable = q, point = p;
        if (bare(p) && !bare(q))
            variable = p, point = q;
        else if (bare(p) && bare(q) && MathAst.uses(body, p.name) && !MathAst.uses(body, q.name))
            variable = p, point = q;
        return { body: body, variable: variable, point: point, rest: args.slice(3) };
    }

    static source(node) {
        if (!node)
            return "";

        if (node.type === "num")
            return node.text;
        if (node.type === "sym")
            return node.name;
        if (node.type === "empty")
            return "";
        if (node.type === "assign")
            return node.lhs + " := " + MathAst.source(node.value);
        if (node.type === "eval")
            return MathAst.source(node.value) + (node.arrow ? " →" : " =");
        if (node.type === "group")
            return "(" + MathAst.source(node.value) + ")";
        if (node.type === "subscript")
            return MathAst.source(node.arg) + "_" + MathAst.source(node.sub);
        if (node.type === "unit")
            return node.name;
        if (node.type === "convert")
            return MathAst.source(node.value) + " to " + MathAst.source(node.unit);
        if (node.type === "unary") {
            /* `≈ 1.2 m` is a relation written before its expression; a sign
             * has no space and binds tighter. */
            const prec = MathAst.relation(node.op) ? 1 : 4;
            return node.op + (prec === 1 ? " " : "") +
                   MathAst.grouped(node.arg, prec, false, node.op);
        }
        if (node.type === "postfix")
            return MathAst.grouped(node.arg, 6, false, "") + node.op;
        if (node.type === "range") {
            const parts = node.args.map((a) => MathAst.grouped(a, 1, false, ""));
            return parts.length === 3 ? parts[0] + ", " + parts[1] + ".." + parts[2]
                                      : parts[0] + ".." + parts[1];
        }
        if (node.type === "index") {
            const base = ["sym", "call", "group", "index"].indexOf(node.arg.type) >= 0
                       ? MathAst.source(node.arg) : "(" + MathAst.source(node.arg) + ")";
            return base + "[" + node.args.map((a) => MathAst.source(a)).join(", ") + "]";
        }
        if (node.type === "call") {
            const args = [];
            for (let i = 0; i < node.args.length; i++)
                args.push(MathAst.source(node.args[i]));
            return node.name + "(" + args.join(", ") + ")";
        }
        if (node.type === "matrix") {
            const rows = [];
            for (let r = 0; r < node.rows.length; r++) {
                const cells = [];
                for (let c = 0; c < node.rows[r].length; c++)
                    cells.push(MathAst.source(node.rows[r][c]));
                rows.push(cells.join(", "));
            }
            return "[" + rows.join("; ") + "]";
        }
        if (node.type === "binary") {
            const prec = MathAst.precedence(node);
            /* a power is right-associative: its left base keeps its
             * parentheses, (e ^ t) ^ 2, or it reads e ^ (t ^ 2) */
            let left = MathAst.grouped(node.left, prec, node.op === "^", node.op);
            const right = MathAst.grouped(node.right, prec, true, node.op);
            if (node.implicit) {
                /* `2/3 kg` reads as 2/(3 kg) to some parsers.  A division
                 * that is a factor of a juxtaposition keeps its parentheses. */
                if (node.left.type === "binary" && node.left.op === "/")
                    left = "(" + MathAst.source(node.left) + ")";
                return left + " " + right;
            }
            return left + " " + node.op + " " + right;
        }
        return "";
    }
}

MathAst.longSource = 5000;
MathAst.longParsed = new Map();
