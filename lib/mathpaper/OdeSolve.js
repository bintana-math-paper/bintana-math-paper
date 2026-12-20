/*
 * OdeSolve -- an ordinary differential equation solved in closed form.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 *
 * `dsolve` in a math region, when GiAC's own desolve (Symbolic.dsolve) has
 * no answer as good: an equation is read on its tree, y and its derivatives
 * put as unknowns, and its algebra asked of GiAC (decision 18); a linear
 * equation is solved:
 *
 *   - with constant coefficients, of any order: the characteristic roots
 *     (each with its multiplicity, a complex pair as e^(αx) cos βx and
 *     sin βx) give the homogeneous solutions;
 *   - of first order with variable coefficients: e^(−∫p) by the
 *     integrating factor;
 *   - a right-hand side p(x) e^(αx) cos/sin βx by undetermined
 *     coefficients, any other by variation of parameters (Cramer on the
 *     Wronskian), as long as GiAC integrates it;
 *   - initial values y(x0), y'(x0), … by Cramer on the constants.
 *
 * A first-order equation that is not linear is tried as Bernoulli, exact
 * (with μ(x) or μ(y)) and homogeneous; a
 * linear system with constant coefficients goes through e^(tA).  Every
 * answer is put back into the equation and checked, exactly or at a few
 * points, before it is shown: one that fails is an error.
 *
 *   dsolve(diff(y, x, 2) + 8diff(y, x) + 25y = 0)
 *   dsolve(diff(y, x, 2) - 3diff(y, x) + 2y = x e^x, [1, 0], 0)
 *   dsolve(diff(y, x) = 2x, 4, 1)        y(1) = 4, the value first
 *   dsolve([diff(x, t) = -y; diff(y, t) = x], [1, 0], 0)
 */
"use strict";

export class OdeSolve {

    /* GiAC's exact answer (decision 18: the solver's algebra is GiAC's),
     * its unknowns written back as \x.  The solver writes its algebra in
     * the dialect it was written for -- unknowns \x, `where`, `[a, b; c,
     * d]`, element, dimension, inverse, integrate(f, undefined, undefined,
     * x) -- and OdeSolve.giac reads it into GiAC's. */
    static q(expression) {
        return OdeSolve.many([expression])[0];
    }

    /* Several queries in one call to GiAC -- a server per call costs some
     * 5 ms, and a solver asks hundreds -- each answer the one q would give.
     * An answer is kept (GiAC's are repeatable: one question, one answer);
     * when the list fails, each is asked alone and the one that fails
     * throws. */
    static many(expressions) {
        if (typeof GiacFlow === "undefined" || !GiacFlow.Available)
            throw new Error(Locale.Text("dsolve needs GiAC, the giacflow library, which is not available"));
        const kept = OdeSolve.kept();
        const texts = expressions.map((e) => OdeSolve.giac(OdeSolve.exp(e)));
        const asked = [];
        texts.forEach((t, k) => {
            if (!kept.has(t) && asked.indexOf(t) < 0)
                asked.push(t);
        });
        const one = (t, k) => {
            const r = GiacFlow.call({ op: "eval", expr: "normal(" + t + ")",
                                      timeout_ms: OdeSolve.timeout });
            if (!r || !r.ok || r.timeout || !r.answer || r.answer === "undef")
                throw new Error(Locale.Text("GiAC could not work out {0}", expressions[texts.indexOf(t)]));
            kept.set(t, OdeSolve.fromGiac(r.answer));
        };
        if (asked.length === 1) {
            one(asked[0]);
        } else if (asked.length > 1) {
            const r = GiacFlow.call({ op: "eval", timeout_ms: OdeSolve.timeout * asked.length,
                                      expr: "[" + asked.map((t) => "normal(" + t + ")").join(", ") + "]" });
            let parts = null;
            if (r && r.ok && !r.timeout && r.answer) {
                const answer = r.answer.trim();
                const inner = answer.startsWith("list[") ? answer.slice(5, -1)
                            : answer[0] === "[" ? answer.slice(1, -1) : null;
                parts = inner === null ? null : StepSource.splitTop(inner, ",");
            }
            if (parts && parts.length === asked.length && parts.every((a) => a.trim() !== "undef"))
                asked.forEach((t, k) => kept.set(t, OdeSolve.fromGiac(parts[k])));
            else
                asked.forEach((t) => one(t));
        }
        return texts.map((t) => kept.get(t));
    }

    /* A solution as the paper shows it, without the calculator: the
     * solver's text, GiAC's simplify, normal and expand of it -- each side of an
     * implicit one on its own -- the shortest, in the paper's names
     * (`renames`, \x → x, \Z → C1) with e^u for exp(u).  `prefix` goes
     * before it (diffeq's `diff(y, x) = `).  { text, tree }, or null when
     * GiAC cannot write it. */
    static shown(solution, renames, prefix) {
        if (typeof GiacFlow === "undefined" || !GiacFlow.Available)
            return null;
        const names = new Map(renames || []);
        const simplest = (side) => {
            const t = OdeSolve.giac(OdeSolve.exp(side.trim()));
            const r = GiacFlow.call({ op: "eval", timeout_ms: OdeSolve.timeout,
                                      expr: "[simplify(" + t + "), normal(" + t + "), expand(" + t + ")]" });
            const candidates = [side.trim()];
            if (r && r.ok && !r.timeout && r.answer) {
                const answer = r.answer.trim();
                const inner = answer.startsWith("list[") ? answer.slice(5, -1)
                            : answer[0] === "[" ? answer.slice(1, -1) : null;
                const parts = inner === null ? [] : StepSource.splitTop(inner, ",");
                for (const part of parts)
                    if (part.trim() && part.trim() !== "undef")
                        candidates.push(OdeSolve.fromGiac(part));
            }
            let best = null;
            for (const c of candidates) {
                let tree;
                try {
                    tree = OdeSolve.paperTree(c, names);
                } catch (error) {
                    continue;
                }
                const length = MathAst.source(tree).length;
                if (!best || length < best.length)
                    best = { tree: tree, length: length };
            }
            return best ? best.tree : null;
        };
        const text = String(solution);
        let tree;
        const at = OdeSolve.topEquals(text);
        if (at >= 0) {
            let left = simplest(text.slice(0, at)), right = simplest(text.slice(at + 1));
            if (!left || !right)
                return null;
            const lone = (n) => n.type === "sym" && new Regex(/^C[0-9]+$/).IsMatch(n.name);
            /* an implicit solution without fractions: both sides times the
             * least common multiple of their numbers' denominators */
            const denominators = [];
            const collect = (n) => {
                if (!n || typeof n !== "object")
                    return;
                if (n.type === "binary" && n.op === "/" && n.right && n.right.type === "num" &&
                    new Regex(/^[0-9]+$/).IsMatch(n.right.text))
                    denominators.push(Number(n.right.text));
                for (const key in n)
                    if (n[key] && typeof n[key] === "object")
                        collect(n[key]);
            };
            collect(left);
            collect(right);
            const gcd = (a, b) => b ? gcd(b, a % b) : a;
            const k = denominators.reduce((m, d) => m / gcd(m, d) * d, 1);
            /* …unless one side is the constant alone: C1 = y²/2 + x */
            if (k > 1 && k < 1e6 && !lone(left) && !lone(right)) {
                const l = simplest(k + "*(" + text.slice(0, at) + ")");
                const r = simplest(k + "*(" + text.slice(at + 1) + ")");
                if (l && r) {
                    left = l;
                    right = r;
                }
            }
            /* the constant alone goes first: C1 = y²/2 + x */
            tree = lone(right) && !lone(left) ? { type: "binary", op: "=", left: right, right: left }
                                              : { type: "binary", op: "=", left: left, right: right };
        } else if (text.trim()[0] === "[") {
            /* a system's column, each component on its own */
            const rows = StepSource.splitTop(text.trim().slice(1, -1), ";");
            const cells = rows.map((row) => simplest(row));
            if (cells.some((c) => !c))
                return null;
            tree = { type: "matrix", rows: cells.map((c) => [c]) };
        } else {
            tree = simplest(text);
            if (!tree)
                return null;
        }
        const equation = tree.type === "binary" && tree.op === "=";
        let shownText = equation ? Symbolic.text(tree.left) + " = " + Symbolic.text(tree.right)
                                 : Symbolic.text(tree);
        if (prefix) {
            const before = MathAst.parse(new Regex(/\s*=\s*$/).Replace(prefix, ""));
            tree = { type: "binary", op: "=", left: before, right: tree };
            shownText = prefix + shownText;
        }
        return { text: shownText, tree: tree };
    }

    /* The `=` of an implicit solution, outside brackets; −1 for none. */
    static topEquals(text) {
        let depth = 0;
        for (let i = 0; i < text.length; i++) {
            const c = text[i];
            if (c === "(" || c === "[")
                depth++;
            else if (c === ")" || c === "]")
                depth--;
            else if (c === "=" && depth === 0 && text[i - 1] !== "<" && text[i - 1] !== ">" &&
                     text[i - 1] !== "!" && text[i + 1] !== "=")
                return i;
        }
        return -1;
    }

    /* The solver's text as a tree in the paper's names, exp(u) as e^u. */
    static paperTree(text, names) {
        const named = new Regex(/\\([A-Za-z])/g).Replace(text, (m) =>
            names.has(m.Group(1)) ? names.get(m.Group(1)) : m.Group(1));
        const tree = MathAst.parse(named);
        const walk = (n) => {
            if (!n || typeof n !== "object")
                return n;
            if (Array.isArray(n))
                return n.map(walk);
            const copy = {};
            for (const key in n)
                copy[key] = n[key] && typeof n[key] === "object" ? walk(n[key]) : n[key];
            const e = (power) => ({ type: "binary", op: "^", left: { type: "sym", name: "e" },
                                    right: power });
            /* exp(u)^n is e^(n u) */
            if (copy.type === "binary" && copy.op === "^" && copy.left && copy.left.type === "binary" &&
                copy.left.op === "^" && copy.left.left && copy.left.left.name === "e" &&
                copy.right && copy.right.type === "num")
            {
                const u = copy.left.right;
                return e({ type: "binary", op: "*", left: copy.right,
                           right: u.type === "sym" || u.type === "num" ? u : { type: "group", value: u } });
            }
            if (copy.type === "call" && copy.name === "exp" && copy.args && copy.args.length === 1)
                return e(copy.args[0]);
            /* (a/b)·X is a·X/b: y²/2, not (1/2)·y² */
            if (copy.type === "binary" && copy.op === "*" && copy.left && copy.left.type === "binary" &&
                copy.left.op === "/" && copy.left.left && copy.left.left.type === "num" &&
                copy.left.right && copy.left.right.type === "num") {
                const top = copy.left.left.text === "1" ? copy.right
                          : { type: "binary", op: "*", left: copy.left.left, right: copy.right };
                return { type: "binary", op: "/", left: top, right: copy.left.right };
            }
            /* a power of a power keeps its brackets */
            if (copy.type === "binary" && copy.op === "^" && copy.left && copy.left.type === "binary")
                copy.left = { type: "group", value: copy.left };
            return copy;
        };
        return walk(tree);
    }

    /* The answers kept, a bounded table across passes. */
    static kept() {
        if (!OdeSolve.answers || OdeSolve.answers.size > 4096)
            OdeSolve.answers = new Map();
        return OdeSolve.answers;
    }

    /* A number for an exact value, by GiAC to 15 digits; NaN for none or
     * for one that is not real. */
    static numeric(expression) {
        if (typeof GiacFlow === "undefined" || !GiacFlow.Available)
            return NaN;
        let text;
        try {
            text = OdeSolve.giac(OdeSolve.exp(expression));
        } catch (error) {
            return NaN;
        }
        const r = GiacFlow.call({ op: "eval", expr: "evalf(" + text + ")", digits: 15,
                                  timeout_ms: OdeSolve.timeout });
        if (!r || !r.ok || r.timeout || !r.answer)
            return NaN;
        const answer = r.answer.trim();
        /* GiAC writes a negative zero 0.-000000000000000 */
        if (new Regex(/^-?0\.-?0*$/).IsMatch(answer))
            return 0;
        const value = Number(answer);
        return Number.isFinite(value) ? value : NaN;
    }

    /* Several numbers in one call to GiAC, NaN for each that is none. */
    static numerics(expressions) {
        if (typeof GiacFlow === "undefined" || !GiacFlow.Available)
            return expressions.map(() => NaN);
        let texts;
        try {
            texts = expressions.map((e) => "evalf(" + OdeSolve.giac(OdeSolve.exp(e)) + ")");
        } catch (error) {
            return expressions.map((e) => OdeSolve.numeric(e));
        }
        const r = GiacFlow.call({ op: "eval", expr: "[" + texts.join(", ") + "]", digits: 15,
                                  timeout_ms: OdeSolve.timeout * texts.length });
        const answer = r && r.ok && !r.timeout && r.answer ? r.answer.trim() : "";
        const inner = answer.startsWith("list[") ? answer.slice(5, -1)
                    : answer[0] === "[" ? answer.slice(1, -1) : null;
        const parts = inner === null ? null : StepSource.splitTop(inner, ",");
        if (!parts || parts.length !== texts.length)
            return expressions.map((e) => OdeSolve.numeric(e));
        return parts.map((part) => {
            const text = part.trim();
            if (new Regex(/^-?0\.-?0*$/).IsMatch(text))
                return 0;
            const value = Number(text);
            return Number.isFinite(value) ? value : NaN;
        });
    }

    /* The solver's dialect as GiAC's: \c is oz_c; `E where a = 1, b = 2` is
     * subst(E, [a, b], [1, 2]), in the bracket it stands in; a matrix's rows
     * are lists; element(M, i, j) is M[i-1, j-1]; dimension is size,
     * inverse inv, an antiderivative integrate(f, x), and diff(f, x, n, a)
     * the derivative at a. */
    static giac(text) {
        let out = String(text);
        out = new Regex(/\\([A-Za-z])/g).Replace(out, "oz_$1");
        out = out.split(", undefined, undefined,").join(",");
        out = OdeSolve.wheres(out);
        out = OdeSolve.rewritten(out);
        return out;
    }

    /* Each `where` as a subst, innermost first. */
    static wheres(text) {
        for (let guard = 0; guard < 64; guard++) {
            const at = text.lastIndexOf(" where ");
            if (at < 0)
                return text;
            /* the bracket the where stands in */
            let start = at - 1, depth = 0;
            while (start >= 0) {
                const c = text[start];
                if (c === ")" || c === "]")
                    depth++;
                else if (c === "(" || c === "[") {
                    if (depth === 0)
                        break;
                    depth--;
                }
                start--;
            }
            let end = at + 7;
            depth = 0;
            while (end < text.length) {
                const c = text[end];
                if (c === "(" || c === "[")
                    depth++;
                else if (c === ")" || c === "]") {
                    if (depth === 0)
                        break;
                    depth--;
                }
                end++;
            }
            const expression = text.slice(start + 1, at);
            const names = [], values = [];
            for (const part of StepSource.splitTop(text.slice(at + 7, end), ",")) {
                const eq = part.indexOf("=");
                if (eq < 0)
                    throw new Error(Locale.Text("a where without =: {0}", part));
                names.push(part.slice(0, eq).trim());
                values.push(part.slice(eq + 1).trim());
            }
            text = text.slice(0, start + 1) + "subst(" + expression + ", [" + names.join(", ") +
                   "], [" + values.join(", ") + "])" + text.slice(end);
        }
        throw new Error(Locale.Text("too many wheres"));
    }

    /* The calls and brackets GiAC writes otherwise, rewritten on the text. */
    static rewritten(text) {
        const call = (name, at) => {
            let j = at + name.length + 1, depth = 1;
            while (j < text.length && depth > 0) {
                if (text[j] === "(" || text[j] === "[")
                    depth++;
                else if (text[j] === ")" || text[j] === "]")
                    depth--;
                j++;
            }
            return { end: j, args: StepSource.splitTop(text.slice(at + name.length + 1, j - 1), ",") };
        };
        const word = (name, at) => at >= 0 && (at === 0 || !new Regex(/[A-Za-z0-9_]/).IsMatch(text[at - 1]));
        const rewrite = (name, f) => {
            for (let guard = 0; guard < 256; guard++) {
                let at = text.indexOf(name + "(");
                while (at >= 0 && !word(name, at))
                    at = text.indexOf(name + "(", at + 1);
                if (at < 0)
                    return;
                const c = call(name, at);
                text = text.slice(0, at) + f(c.args) + text.slice(c.end);
            }
        };
        rewrite("element", (a) => "(" + OdeSolve.rewritten(a[0]) + ")[" +
                a.slice(1).map((k) => "(" + k + ")-1").join(", ") + "]");
        rewrite("dimension", (a) => "size(" + a[0] + ")");
        /* a determinant by cofactors: GiAC's det writes sin and cos in
         * tangents of half angles, and a Wronskian keeps them */
        rewrite("det", (a) => OdeSolve.cofactors(a[0]));
        /* the real cube root */
        rewrite("cbrt", (a) => "surd(" + a[0] + ", 3)");
        /* an antiderivative of the integrand simplified first: −sin x /
         * cos x integrates to ln|cos x|, where as it is GiAC writes
         * half angles */
        rewrite("integrate", (a) => a.length === 2
            ? "INTEGRAL(simplify(" + a[0] + "), " + a[1] + ")" : "INTEGRAL(" + a.join(", ") + ")");
        text = text.split("INTEGRAL(").join("integrate(");
        rewrite("inverse", (a) => "inv(" + a[0] + ")");
        /* written DIFFAT( meanwhile, so the rewrite does not meet it again */
        rewrite("diff", (a) => a.length === 4
            ? "subst(DIFFAT(" + a[0] + ", " + a[1] + ", " + a[2] + "), " + a[1] + ", " + a[3] + ")"
            : "DIFFAT(" + a.join(", ") + ")");
        text = text.split("DIFFAT(").join("diff(");
        /* [a, b; c, d] -> [[a, b], [c, d]] */
        let out = "", depth = 0;
        const stack = [];
        for (let i = 0; i < text.length; i++) {
            const c = text[i];
            if (c === "[") {
                /* a bracket with a ; at its own level is a matrix */
                let j = i + 1, d = 0, rows = false;
                while (j < text.length) {
                    if (text[j] === "[" || text[j] === "(") d++;
                    else if (text[j] === "]" || text[j] === ")") {
                        if (d === 0)
                            break;
                        d--;
                    } else if (text[j] === ";" && d === 0)
                        rows = true;
                    j++;
                }
                stack.push(rows);
                out += rows ? "[[" : "[";
            } else if (c === "]") {
                out += stack.pop() ? "]]" : "]";
            } else if (c === ";" && stack.length && stack[stack.length - 1]) {
                out += "], [";
            } else {
                out += c;
            }
        }
        return out;
    }

    /* `[a, b; c, d]` (or a matrix GiAC wrote, [[a, b], [c, d]]) as its
     * determinant written out by cofactors along the first row. */
    static cofactors(matrix) {
        let text = matrix.trim();
        if (text[0] !== "[" || text[text.length - 1] !== "]")
            return "det(" + matrix + ")";
        text = text.slice(1, -1);
        let rows = StepSource.splitTop(text, ";");
        if (rows.length === 1 && rows[0].trim()[0] === "[")
            rows = StepSource.splitTop(text, ",").map((r) => r.trim().slice(1, -1));
        const m = rows.map((r) => StepSource.splitTop(r, ",").map((c) => "(" + c.trim() + ")"));
        if (!m.length || m.some((r) => r.length !== m.length) || m.length > 6)
            return "det(" + matrix + ")";
        const expand = (rows) => {
            if (rows.length === 1)
                return rows[0][0];
            const terms = [];
            for (let j = 0; j < rows.length; j++) {
                const minor = rows.slice(1).map((r) => r.filter((_, k) => k !== j));
                terms.push((j % 2 ? "-" : "+") + rows[0][j] + "*(" + expand(minor) + ")");
            }
            return "(" + terms.join(" ") + ")";
        };
        return expand(m);
    }

    /* GiAC's answer in the solver's dialect: oz_c is \c again, and a list
     * of one root is that root (the spelling the solver was written for,
     * reads). */
    static fromGiac(text) {
        let out = new Regex(/oz_([A-Za-z])/g).Replace(String(text).trim(), "\\$1");
        out = out.split("list[").join("[");
        /* a real cube root, as the solver means one: (u)^(1/3) is cbrt(u) */
        out = out.split(")^(1/3)").join(")^(1/3)");
        for (let guard = 0; guard < 8; guard++) {
            const at = out.indexOf(")^(1/3)");
            if (at < 0)
                break;
            let j = at - 1, depth = 1;
            while (j >= 0 && depth > 0) {
                if (out[j] === ")") depth++;
                else if (out[j] === "(") depth--;
                j--;
            }
            out = out.slice(0, j + 1) + "cbrt" + out.slice(j + 1, at + 1) + out.slice(at + 7);
        }
        if (out[0] === "[" && out[out.length - 1] === "]" &&
            StepSource.splitTop(out.slice(1, -1), ",").length === 1 && out.slice(1, -1).trim())
            out = out.slice(1, -1);
        return out;
    }

    /* An antiderivative without a constant C, wherever one was put ("C -
     * …" or "… + C"): left in, it would be read as the coulomb. */
    static stripC(text) {
        const t = Engine.substitute(text, { C: "0" }, "");
        if (t.indexOf("integrate(") >= 0)
            return t;
        try {
            return OdeSolve.q(t);
        } catch (error) {
            return t;
        }
    }

    /* e^X with each c·ln(u) in X taken out as u^c: the algebra leaves
     * e^(2 ln x) as it is, and an integrating factor x⁻² must cancel. */
    static exponential(X) {
        const factors = [];
        let rest = OdeSolve.plainLn(X);
        for (let guard = 0; guard < 4; guard++) {
            const at = rest.indexOf("ln(");
            if (at < 0)
                break;
            let j = at + 3, depth = 1;
            while (j < rest.length && depth > 0) {
                if (rest[j] === "(") depth++;
                else if (rest[j] === ")") depth--;
                j++;
            }
            const call = rest.slice(at, j), arg = rest.slice(at + 3, j - 1);
            const marked = rest.split(call).join("\\k");
            const c = OdeSolve.q("diff(" + marked + ", \\k)");
            if (c.indexOf("\\") >= 0)
                break;
            factors.push("(" + arg + ")^(" + c + ")");
            rest = OdeSolve.q("(" + marked + ") where \\k = 0");
        }
        if (rest !== "0")
            factors.push("exp(" + rest + ")");
        return factors.length ? "(" + factors.join("*") + ")" : "1";
    }

    /* Every e^(… ln …) of a solution through exponential(). */
    static tidy(text) {
        let out = "";
        for (let i = 0; i < text.length; i++) {
            if (text.startsWith("e^(", i) && (i === 0 || !new Regex(/[A-Za-z_\\]/).IsMatch(text[i - 1]))) {
                let j = i + 3, depth = 1;
                while (j < text.length && depth > 0) {
                    if (text[j] === "(") depth++;
                    else if (text[j] === ")") depth--;
                    j++;
                }
                const inner = text.slice(i + 3, j - 1);
                out += inner.indexOf("ln(") >= 0 ? OdeSolve.exponential(inner) : text.slice(i, j);
                i = j - 1;
                continue;
            }
            out += text[i];
        }
        return out === text ? text : OdeSolve.q(out);
    }

    /* e^u written exp(u), as the algebra and the display read it.  A digit
     * before is a product, 2e^x. */
    static exp(text) {
        let out = "";
        for (let i = 0; i < text.length; i++) {
            const before = i > 0 ? text[i - 1] : " ";
            if (text[i] === "e" && text[i + 1] === "^" &&
                !new Regex(/[A-Za-z_\\]/).IsMatch(before)) {
                if (text[i + 2] === "(") {
                    out += "exp";
                    i += 1;
                    continue;
                }
                let j = i + 2;
                if (text[j] === "\\")
                    j++;
                while (j < text.length && new Regex(/[A-Za-z0-9.]/).IsMatch(text[j]))
                    j++;
                /* e^sin(x): the call's parentheses with it */
                if (text[j] === "(") {
                    let depth = 0;
                    do {
                        if (text[j] === "(") depth++;
                        else if (text[j] === ")") depth--;
                        j++;
                    } while (j < text.length && depth > 0);
                }
                out += "exp(" + text.slice(i + 2, j) + ")";
                i = j - 1;
                continue;
            }
            out += text[i];
        }
        return out;
    }

    /* A decimal as the fraction it is, 4.35 as 435/100: written as a
     * decimal, the algebra turns the whole answer approximate, and e^(−2t)
     * comes out as 0.1353352832^t. */
    static fraction(node) {
        const text = String(node.text);
        if (!new Regex(/^[0-9]*\.[0-9]+$/).IsMatch(text))
            return node;
        const digits = text.length - text.indexOf(".") - 1;
        return { type: "group", value: { type: "binary", op: "/",
                 left: { type: "num", text: String(Number(text.replace(".", ""))) },
                 right: { type: "num", text: String(Math.pow(10, digits)) } } };
    }

    /* The names an equation and its initial values use that may be the
     * paper's: lone letters (k, w) and subscripted ones (T0, T_0, v_0). */
    static names(args) {
        const out = [];
        for (const arg of args)
            Engine.loneLetters(arg, out);
        const walk = (n) => {
            if (!n || typeof n !== "object")
                return;
            if (n.type === "sym" && new Regex(/^[A-Za-zα-ωΑ-Ω](_?[0-9]+|_[A-Za-z0-9]+)$/).IsMatch(n.name) &&
                out.indexOf(n.name) < 0)
                out.push(n.name);
            for (const key in n)
                if (typeof n[key] === "object")
                    walk(n[key]);
        };
        args.forEach(walk);
        return out;
    }

    /* The dsolve call of a formula that is nothing else, or null. */
    static read(text) {
        if (typeof text !== "string" || !OdeSolve.calls.IsMatch(text))
            return null;
        try {
            const node = MathAst.parse(text);
            return node && node.type === "call" && OdeSolve.names_.indexOf(node.name) >= 0 ? node : null;
        } catch (error) {
            return null;
        }
    }

    /* `{ text, renames }`: the solution, written with unknowns (\x for the
     * variable, \K… for the constants), and the names they stand for. */
    static solve(node, defined) {
        const args = node.args;
        if (!args.length)
            throw new Error(Locale.Text("dsolve(equation) or dsolve(equation, [y(x0), y'(x0), …], x0)"));
        if (node.name === "diffeq" || node.name === "orthogonal")
            return OdeSolve.family(node, defined);
        if (args[0].type === "matrix")
            return OdeSolve.system(node, defined);
        const eq = args[0];
        const sides = eq.type === "binary" && eq.op === "=" ? [eq.left, eq.right]
                                                            : [eq, { type: "num", text: "0" }];
        /* y, x and the order, from the diff calls */
        let dependent = null, variable = null, order = 0;
        const scan = (n) => {
            if (!n || typeof n !== "object")
                return;
            if (n.type === "call" && n.name === "diff" && n.args[0] && n.args[0].type === "sym" &&
                n.args[1] && n.args[1].type === "sym") {
                if (dependent && (dependent !== n.args[0].name || variable !== n.args[1].name))
                    throw new Error(Locale.Text("dsolve takes one function of one variable"));
                dependent = n.args[0].name;
                variable = n.args[1].name;
                const k = n.args[2] ? Number(n.args[2].text) : 1;
                if (!Number.isInteger(k) || k < 1 || k > 6)
                    throw new Error(Locale.Text("an order from 1 to 6"));
                order = Math.max(order, k);
                return;
            }
            for (const key of ["value", "arg", "sub", "left", "right"])
                scan(n[key]);
            for (const list of [n.args, ...(n.rows || [])])
                if (list)
                    list.forEach(scan);
        };
        sides.forEach(scan);
        if (!dependent)
            throw new Error(Locale.Text("a differential equation has a derivative, as diff(y, x)"));

        /* unknowns: \x the variable, a letter for y and each derivative, the
         * letters the paper does not define (w in y'' + w² y), \r, the
         * constants */
        const renames = new Map([["x", variable]]);
        const pool = "abdfghjlmnopqsuvwzABDEFGHJLMNOPQRSTUVWYZ".split("");
        const take = () => {
            const c = pool.shift();
            if (!c)
                throw new Error(Locale.Text("too many names in one equation"));
            return c;
        };
        const D = [];
        for (let k = 0; k <= order; k++)
            D.push(take());
        const others = new Map();
        for (const name of OdeSolve.names(args))
            if (name !== dependent && name !== variable && !(defined && defined.has(name))) {
                const c = take();
                others.set(name, c);
                renames.set(c, name);
            }
        const r = take();
        const u = take();
        renames.set(D[0], dependent);
        const K = [];
        for (let k = 0; k < order; k++) {
            const c = pool.pop();
            K.push(c);
            renames.set(c, "C" + (k + 1));
        }
        /* zero: y and its derivatives put as 0, for the right-hand side */
        const put = (n, zero) => {
            if (!n || typeof n !== "object")
                return n;
            if (n.type === "call" && n.name === "diff" && n.args[0] && n.args[0].type === "sym" &&
                n.args[0].name === dependent)
                return zero ? { type: "group", value: { type: "num", text: "0" } }
                            : { type: "sym", name: "\\" + D[n.args[2] ? Number(n.args[2].text) : 1] };
            if (n.type === "num")
                return OdeSolve.fraction(n);
            if (n.type === "sym") {
                if (n.name === dependent)
                    return zero ? { type: "group", value: { type: "num", text: "0" } }
                                : { type: "sym", name: "\\" + D[0] };
                if (n.name === variable)
                    return { type: "sym", name: "\\x" };
                if (others.has(n.name))
                    return { type: "sym", name: "\\" + others.get(n.name) };
                return n;
            }
            const copy = Array.isArray(n) ? [] : {};
            for (const key in n)
                copy[key] = typeof n[key] === "object" && n[key] !== null ? put(n[key], zero) : n[key];
            return copy;
        };
        const L = "(" + MathAst.source(put(sides[0])) + ") - (" + MathAst.source(put(sides[1])) + ")";

        /* the coefficients; linear when none has y or a derivative */
        const a = OdeSolve.many(D.map((d) => "diff(" + L + ", \\" + d + ")"));
        const linear = a.every((c) => D.every((d) => c.indexOf("\\" + d) < 0));
        let solution, implicit = false;
        const free = { constants: K, parameters: [...others.values()] };
        /* the initial values in the same names */
        const values = args.map((n, k) => k === 0 ? n : put(n));
        if (!linear) {
            if (order !== 1)
                throw new Error(Locale.Text("dsolve solves linear equations above first order"));
            const first = OdeSolve.nonlinear(eq, put(eq), dependent, variable, L, D, a, values, args, K, u, free);
            solution = first.text;
            implicit = first.implicit;
        } else {
            const gTree = { type: "binary", op: "-", left: put(sides[0], true),
                            right: put(sides[1], true) };
            const g = OdeSolve.q(MathAst.source(gTree));
            const n = order;
            const constant = a.every((c) => c.indexOf("\\x") < 0);
            try {
                let basis;
                if (constant) {
                    basis = OdeSolve.constantBasis(a, n, r);
                } else if (n === 1) {
                    basis = [OdeSolve.integratingFactor(a[0], a[1])];
                } else {
                    throw new Error(Locale.Text("dsolve solves equations of higher order with constant coefficients only"));
                }
                let particular = g === "0" ? "0" : null;
                if (particular === null && constant) {
                    try {
                        particular = OdeSolve.undetermined(gTree, a, n, r, L, D, take);
                    } catch (error) {
                        particular = null;
                    }
                }
                if (particular === null)
                    particular = OdeSolve.particular(basis, "-(" + g + ") / (" + a[n] + ")");
                solution = OdeSolve.withValues(basis, particular, K, values, n);
            } catch (error) {
                /* an integral GiAC cannot do; its own desolve was asked
                 * before this solver (Symbolic.dsolve) */
                throw error;
            }
        }

        /* checked in the equation before it is shown (an implicit one
         * was, on its own terms) */
        if (!implicit) {
            try {
                solution = OdeSolve.tidy(solution);
            } catch (error) {
                /* as it was */
            }
            OdeSolve.check(L, D, solution, free);
        }
        /* solve writes an angle's unit, arctan(x)·rad: the radian is 1 */
        return { text: OdeSolve.exp(Engine.substitute(solution, { rad: "(1)" }, "")),
                 renames: renames };
    }

    /* The solution of a1 y' + a0 y = 0: e^(−∫a0/a1). */
    static integratingFactor(a0, a1) {
        const P = OdeSolve.stripC(OdeSolve.q("integrate((" + a0 + ") / (" + a1 + "), undefined, undefined, \\x)"));
        if (P.indexOf("integrate(") >= 0)
            throw new Error(Locale.Text("GiAC cannot integrate {0} / ({1})", a0, a1));
        return OdeSolve.exponential(OdeSolve.q("-(" + P + ")"));
    }

    /* ln|p| as ln p: on an interval the sign is the constant's. */
    static plainLn(text) {
        let out = new Regex(/ln\(\|([^|]*)\|\)/).Replace(text, "ln($1)");
        /* GiAC's spelling of it, ln(abs(u)) */
        for (let guard = 0; guard < 16; guard++) {
            const at = out.indexOf("ln(abs(");
            if (at < 0)
                break;
            let j = at + 7, depth = 1;
            while (j < out.length && depth > 0) {
                if (out[j] === "(") depth++;
                else if (out[j] === ")") depth--;
                j++;
            }
            /* ln(abs(u)) -> ln(u): drop "abs(" and its closing bracket */
            out = out.slice(0, at + 3) + out.slice(at + 7, j - 1) + out.slice(j);
        }
        return out;
    }

    /* A first-order equation that is not linear in y, M + N y' = 0: tried
     * as Bernoulli (y' + p y = q yⁿ, linear in y¹⁻ⁿ), as exact (with an
     * integrating factor of x or of y alone, which takes in the separable
     * ones; also once multiplied by a denominator of the equation), as
     * homogeneous (y' = F(y/x), separable in y/x); GiAC's own desolve was
     * asked before this solver.  An exact or homogeneous answer is Φ(x, y) = C, made
     * explicit when GiAC solves it for y with one root, or with one
     * through the initial value. */
    static nonlinear(eq, shaped, dependent, variable, L, D, a, values, args, K, u, free) {
        const y = "\\" + D[0], dy = "\\" + D[1];
        if (args.length === 2 || args.length > 3)
            throw new Error(Locale.Text("an equation of order 1 takes 1 initial value: dsolve(equation, y0, x0)"));
        const ivp = values.length === 3
                  ? { y0: "(" + MathAst.source(values[1]) + ")", x0: "(" + MathAst.source(values[2]) + ")" }
                  : null;
        const N = a[1];
        const M = N.indexOf(dy) < 0 ? OdeSolve.q(L.split(dy).join("(0)")) : null;
        const explicit = (text) => {
            OdeSolve.check(L, D, text, free);
            return { text: text, implicit: false };
        };
        const attempts = [];
        /* a Bernoulli answer with a root, y = √(C1 − 2x), keeps one branch
         * of two: without an initial value to choose one, a level curve
         * Φ(x, y) = C, which has both, goes first and it is the fallback */
        let rooted = null;
        if (M !== null) {
            for (const n of OdeSolve.exponents(eq, dependent))
                attempts.push(() => {
                    const found = explicit(OdeSolve.bernoulli(M, N, y, n, K, values));
                    const power = 1 / (1 - OdeSolve.numeric(n));
                    if (!ivp && !Number.isInteger(power)) {
                        if (!rooted)
                            rooted = found;
                        return null;
                    }
                    return found;
                });
            for (const factor of ["1", ...OdeSolve.denominators(shaped)])
                attempts.push(() => OdeSolve.exact(OdeSolve.q("(" + M + ")*(" + factor + ")"),
                                                   OdeSolve.q("(" + N + ")*(" + factor + ")"),
                                                   y, ivp, K, L, D, free));
            attempts.push(() => OdeSolve.homogeneous(M, N, y, u, ivp, K, L, D, free));
        }
        attempts.push(() => rooted);
        for (const attempt of attempts) {
            try {
                const found = attempt();
                if (found)
                    return found;
            } catch (error) {
                /* the next way */
            }
        }
        throw new Error(Locale.Text("dsolve cannot solve this equation"));
    }

    /* The powers n to try for Bernoulli: those of y in the equation, and
     * the usual ones (y(1 − y) has its 2 in a product). */
    static exponents(eq, dependent) {
        const found = [];
        const walk = (n) => {
            if (!n || typeof n !== "object")
                return;
            if (n.type === "binary" && n.op === "^" && n.left && n.left.type === "sym" &&
                n.left.name === dependent) {
                found.push(MathAst.source(n.right));
                return;
            }
            for (const key in n)
                if (typeof n[key] === "object")
                    walk(n[key]);
        };
        walk(eq);
        const list = [];
        for (const n of found.concat(["2", "-1", "3", "1/2", "-2"])) {
            const value = OdeSolve.numeric(n);
            if (Number.isFinite(value) && value !== 1 && value !== 0 &&
                !list.some((m) => OdeSolve.numeric(m) === value))
                list.push(n);
        }
        return list;
    }

    /* The denominators of the equation's quotients, in its unknowns: a
     * y' = P / Q is exact, or nearly, as Q y' − P = 0. */
    static denominators(eq) {
        const out = [];
        const walk = (n) => {
            if (!n || typeof n !== "object")
                return;
            if (n.type === "binary" && n.op === "/") {
                const text = MathAst.source(n.right);
                if (new Regex(/[A-Za-z]/).IsMatch(text) && out.indexOf(text) < 0)
                    out.push(text);
            }
            for (const key in n)
                if (typeof n[key] === "object")
                    walk(n[key]);
        };
        walk(eq);
        return out;
    }

    /* y' + R y-free… : y' + a0 y + c yⁿ = 0 (R = M / N): v = y¹⁻ⁿ solves
     * the linear v' / (1 − n) + a0 v + c = 0. */
    static bernoulli(M, N, y, n, K, values) {
        const R = OdeSolve.q("(" + M + ") / (" + N + ")");
        const Ry = OdeSolve.q("diff(" + R + ", " + y + ")");
        const c = OdeSolve.q("((" + R + ") - " + y + "*(" + Ry + ")) / ((1 - (" + n + "))*" + y + "^(" + n + "))");
        const a0 = OdeSolve.q("((" + n + ")*(" + R + ") - " + y + "*(" + Ry + ")) / (((" + n + ") - 1)*" + y + ")");
        if (c.indexOf(y) >= 0 || a0.indexOf(y) >= 0 || c === "0")
            throw new Error(Locale.Text("not Bernoulli"));
        const a1 = OdeSolve.q("1 / (1 - (" + n + "))");
        const basis = [OdeSolve.integratingFactor(a0, a1)];
        const particular = OdeSolve.particular(basis, "-(" + c + ") / (" + a1 + ")");
        const start = values.length === 3
                    ? [values[0], { type: "binary", op: "^", left: { type: "group", value: values[1] },
                                    right: MathAst.parse("(1 - (" + n + "))") }, values[2]]
                    : values;
        const v = OdeSolve.withValues(basis, particular, K, start, 1);
        return OdeSolve.q("(" + v + ")^(1 / (1 - (" + n + ")))");
    }

    /* M + N y' = 0 with ∂M/∂y = ∂N/∂x, perhaps once multiplied by μ(x)
     * or μ(y): Φ = ∫M dx + h(y). */
    static exact(M, N, y, ivp, K, L, D, free) {
        const gap = OdeSolve.q("diff(" + M + ", " + y + ") - diff(" + N + ", \\x)");
        if (gap !== "0") {
            let mu = null;
            const byX = OdeSolve.q("(" + gap + ") / (" + N + ")");
            if (byX.indexOf(y) < 0) {
                mu = OdeSolve.exponential(OdeSolve.stripC(OdeSolve.q("integrate(" + byX + ", undefined, undefined, \\x)")));
            } else {
                const byY = OdeSolve.q("-(" + gap + ") / (" + M + ")");
                if (byY.indexOf("\\x") < 0)
                    mu = OdeSolve.exponential(OdeSolve.stripC(OdeSolve.q("integrate(" + byY + ", undefined, undefined, " + y + ")")));
            }
            if (mu === null || mu.indexOf("integrate(") >= 0)
                return null;
            M = OdeSolve.q("(" + mu + ")*(" + M + ")");
            N = OdeSolve.q("(" + mu + ")*(" + N + ")");
            if (OdeSolve.q("diff(" + M + ", " + y + ") - diff(" + N + ", \\x)") !== "0")
                return null;
        }
        const Fx = OdeSolve.stripC(OdeSolve.q("integrate(" + M + ", undefined, undefined, \\x)"));
        if (Fx.indexOf("integrate(") >= 0)
            return null;
        const h1 = OdeSolve.q("(" + N + ") - diff(" + Fx + ", " + y + ")");
        if (h1.indexOf("\\x") >= 0)
            return null;
        const h = h1 === "0" ? "0"
                : OdeSolve.stripC(OdeSolve.q("integrate(" + h1 + ", undefined, undefined, " + y + ")"));
        if (h.indexOf("integrate(") >= 0)
            return null;
        return OdeSolve.level(OdeSolve.q("(" + Fx + ") + (" + h + ")"), M, N, y, ivp, K, L, D, free);
    }

    /* y' = F(x, y) with F(x, u x) free of x: x u' = F − u, so
     * ∫du / (F − u) = ln x + C. */
    static homogeneous(M, N, y, u, ivp, K, L, D, free) {
        const F = OdeSolve.q("-(" + M + ") / (" + N + ")");
        const G = OdeSolve.q(F.split(y).join("(\\" + u + "*\\x)"));
        if (G.indexOf("\\x") >= 0)
            return null;
        const gap = OdeSolve.q("(" + G + ") - \\" + u);
        if (gap === "0")
            return null;
        const H = OdeSolve.stripC(OdeSolve.q("integrate(1 / (" + gap + "), undefined, undefined, \\" + u + ")"));
        if (H.indexOf("integrate(") >= 0)
            return null;
        const Phi = OdeSolve.q("(" + OdeSolve.plainLn(H).split("\\" + u).join("(" + y + "/\\x)") + ") - ln(\\x)");
        return OdeSolve.level(Phi, M, N, y, ivp, K, L, D, free);
    }

    /* Φ(x, y) = C, checked (Φx N − Φy M = 0), the constant fixed by the
     * initial value, then solved for y when it has one root. */
    static level(Phi, M, N, y, ivp, K, L, D, free) {
        const worked = OdeSolve.q("diff(" + Phi + ", \\x)*(" + N + ") - diff(" + Phi + ", " + y + ")*(" + M + ")");
        if (worked !== "0") {
            for (const [x, v] of [[0.37, 0.53], [1.13, 0.81], [2.71, 1.7]]) {
                const where = "(" + worked + ") where \\x = " + x + ", " + y + " = " + v +
                              OdeSolve.sample(free);
                if (!(Math.abs(OdeSolve.numeric(where)) < 1e-7))
                    return null;
            }
        }
        const value = ivp ? OdeSolve.q("(" + Phi + ") where \\x = " + ivp.x0 + ", " + y + " = " + ivp.y0)
                          : "\\" + K[0];
        try {
            const call = "solve(" + Phi + " = " + value + ", " + y + ")";
            /* arctan(…) + π n: an integer n, if the algebra writes one, at 0 */
            const branch = (root) => new Regex(/(^|[^A-Za-z\\])n([^A-Za-z(]|$)/).IsMatch(root)
                                   ? OdeSolve.q(Engine.substitute(root, { n: "0" }, "")) : root;
            const through = (root) => !ivp || Math.abs(OdeSolve.numeric(
                "((" + root + ") - " + ivp.y0 + ") where \\x = " + ivp.x0)) < 1e-9;
            const found = OdeSolve.q(call);
            let roots = [];
            if (found.indexOf("solve(") >= 0 || found.indexOf(y) >= 0)
                roots = [];
            else if (found[0] !== "[")
                roots = [branch(found)].filter(through);
            else if (ivp) {
                /* the branch through (x0, y0) */
                const count = Number(OdeSolve.q("dimension(" + call + ")"));
                for (let k = 1; k <= count; k++) {
                    const root = branch(OdeSolve.q("element(" + call + ", " + k + ")"));
                    if (through(root))
                        roots.push(root);
                }
            }
            if (roots.length === 1) {
                OdeSolve.check(L, D, roots[0], free);
                return { text: roots[0], implicit: false };
            }
        } catch (error) {
            /* left implicit */
        }
        return { text: Phi + " = " + value, implicit: true };
    }

    /* A family of curves in x and y with one constant, y = C e^x:
     *
     *   diffeq(y = C*e^x, C)       its differential equation, y' = y
     *   orthogonal(y = C*e^x, C)   its orthogonal trajectories, solved
     *
     * The family is solved for its constant, C = c(x, y); along a curve c
     * does not change, c_x + c_y y' = 0, so y' = −c_x / c_y, free of C.  The
     * orthogonal family has slope −1/y' at each point, and that equation is
     * solved as dsolve solves it.  The constant may be left out when the
     * family has one letter besides x and y that the paper does not
     * define.  The equation's answer is `{ text, renames, prefix }`, its
     * right side with "diff(y, x) = " before it. */
    static family(node, defined) {
        const args = node.args;
        const usage = Locale.Text("{0}(family, C): an equation in x and y and its constant", node.name);
        if (!args.length || args.length > 2 || (args[1] && args[1].type !== "sym"))
            throw new Error(usage);
        const eq = args[0];
        if (eq.type !== "binary" || eq.op !== "=")
            throw new Error(usage);
        const free = OdeSolve.names([eq]).filter((n) => n !== "x" && n !== "y" &&
                                                        !(defined && defined.has(n)));
        let constant = args[1] ? args[1].name : null;
        if (!constant) {
            if (free.length !== 1)
                throw new Error(usage);
            constant = free[0];
        }
        const pool = "abdfghjlmnopqsuvwzABDEFGHJLMNOPQRSTUVWYZ".split("");
        const Y = pool.shift(), P = pool.shift();
        const renames = new Map([["x", "x"], [Y, "y"]]);
        const others = new Map();
        for (const name of free)
            if (name !== constant) {
                const c = pool.shift();
                others.set(name, c);
                renames.set(c, name);
            }
        const put = (n) => {
            if (!n || typeof n !== "object")
                return n;
            if (n.type === "num")
                return OdeSolve.fraction(n);
            if (n.type === "sym") {
                if (n.name === "x") return { type: "sym", name: "\\x" };
                if (n.name === "y") return { type: "sym", name: "\\" + Y };
                if (n.name === constant) return { type: "sym", name: "\\" + P };
                if (others.has(n.name)) return { type: "sym", name: "\\" + others.get(n.name) };
                return n;
            }
            const copy = Array.isArray(n) ? [] : {};
            for (const key in n)
                copy[key] = typeof n[key] === "object" && n[key] !== null ? put(n[key]) : n[key];
            return copy;
        };
        const F = "(" + MathAst.source(put(eq.left)) + ") - (" + MathAst.source(put(eq.right)) + ")";
        if (F.indexOf("\\" + P) < 0)
            throw new Error(Locale.Text("the family does not use {0}", constant));
        const call = "solve(" + F + " = 0, \\" + P + ")";
        let c = OdeSolve.q(call);
        /* C² = x² + y²: either root gives the same equation */
        if (c[0] === "[")
            c = OdeSolve.q("element(" + call + ", 1)");
        if (c.indexOf("solve(") >= 0 || c.indexOf("\\" + P) >= 0)
            throw new Error(Locale.Text("the family cannot be solved for {0}", constant));
        const slope = OdeSolve.q("-(diff(" + c + ", \\x)) / (diff(" + c + ", \\" + Y + "))");
        if (slope.indexOf("\\" + P) >= 0)
            throw new Error(Locale.Text("the family's equation still has {0}", constant));
        if (node.name === "diffeq")
            return { text: OdeSolve.exp(slope), renames: renames, prefix: "diff(y, x) = " };
        /* the orthogonal equation, in the paper's names, solved */
        let text = OdeSolve.q("-1 / (" + slope + ")").split("\\x").join("x").split("\\" + Y).join("y");
        for (const [name, c2] of others)
            text = text.split("\\" + c2).join(name);
        const right = MathAst.parse(Scene3D.bars(text));
        const ode = { type: "call", name: "dsolve", args: [{ type: "binary", op: "=",
            left: { type: "call", name: "diff", args: [{ type: "sym", name: "y" }, { type: "sym", name: "x" }] },
            right: right }] };
        return OdeSolve.solve(ode, defined);
    }

    /* A linear system with constant coefficients, B X' = A' X + g(t), one
     * first-order equation per function, in a vector:
     *
     *   dsolve([diff(x, t) = y + z; diff(y, t) = 3x + z; diff(z, t) = 3x + y])
     *   dsolve([diff(x, t) + diff(y, t) = e^(-t) + y; …], [x0, y0], t0)
     *
     * X' = A X + f with A = −B⁻¹A'.  e^(tA) by Leonard's theorem:
     * Σ x_k(t) A^(k−1), the x_k the solutions of the scalar equation of A's
     * characteristic polynomial with x_k^(j)(0) = δ(j, k − 1), which the
     * scalar path gives.  X = e^(tA) (C + ∫e^(−sA) f(s) ds), C from the
     * initial values.  The answer is a column, the functions in the order
     * their derivatives first appear. */
    static system(node, defined) {
        const args = node.args;
        const rows = args[0].rows;
        const eqs = rows.length === 1 ? rows[0] : rows.map((row) => row[0]);
        if (rows.length > 1 && rows.some((row) => row.length !== 1))
            throw new Error(Locale.Text("a system is a vector of equations, [eq1; eq2]"));
        const states = [];
        let variable = null;
        const scan = (n) => {
            if (!n || typeof n !== "object")
                return;
            if (n.type === "call" && n.name === "diff" && n.args[0] && n.args[0].type === "sym" &&
                n.args[1] && n.args[1].type === "sym") {
                if (n.args[2] && Number(n.args[2].text) !== 1)
                    throw new Error(Locale.Text("a system of first-order equations: x'' as a new function v = x'"));
                if (variable && variable !== n.args[1].name)
                    throw new Error(Locale.Text("a system has one variable"));
                variable = n.args[1].name;
                if (states.indexOf(n.args[0].name) < 0)
                    states.push(n.args[0].name);
                return;
            }
            for (const key in n)
                if (typeof n[key] === "object")
                    scan(n[key]);
        };
        eqs.forEach(scan);
        const n = eqs.length;
        if (!variable || states.length !== n)
            throw new Error(Locale.Text("a system takes one equation for each function{0}",
                            states.length ? " (" + states.join(", ") + ")" : ""));
        if (args.length === 2 || args.length > 3)
            throw new Error(Locale.Text("a system takes its initial values as dsolve([eq1; eq2], [x0, y0], t0)"));

        const renames = new Map([["x", variable]]);
        const pool = "abdfghjlmnopqsuvwzABDEFGHJLMNOPQRSTUVWYZ".split("");
        const take = () => {
            const c = pool.shift();
            if (!c)
                throw new Error(Locale.Text("too many names in one system"));
            return c;
        };
        const S = states.map(take), P = states.map(take);
        const others = new Map();
        for (const name of OdeSolve.names(args))
            if (states.indexOf(name) < 0 && name !== variable && !(defined && defined.has(name))) {
                const c = take();
                others.set(name, c);
                renames.set(c, name);
            }
        const r = take();
        const K = [];
        for (let k = 0; k < n; k++) {
            const c = pool.pop();
            K.push(c);
            renames.set(c, "C" + (k + 1));
        }
        const put = (m) => {
            if (!m || typeof m !== "object")
                return m;
            if (m.type === "call" && m.name === "diff" && m.args[0] && m.args[0].type === "sym" &&
                states.indexOf(m.args[0].name) >= 0)
                return { type: "sym", name: "\\" + P[states.indexOf(m.args[0].name)] };
            if (m.type === "num")
                return OdeSolve.fraction(m);
            if (m.type === "sym") {
                if (states.indexOf(m.name) >= 0)
                    return { type: "sym", name: "\\" + S[states.indexOf(m.name)] };
                if (m.name === variable)
                    return { type: "sym", name: "\\x" };
                if (others.has(m.name))
                    return { type: "sym", name: "\\" + others.get(m.name) };
                return m;
            }
            const copy = Array.isArray(m) ? [] : {};
            for (const key in m)
                copy[key] = typeof m[key] === "object" && m[key] !== null ? put(m[key]) : m[key];
            return copy;
        };
        const L = eqs.map((eq) => eq.type === "binary" && eq.op === "="
            ? "(" + MathAst.source(put(eq.left)) + ") - (" + MathAst.source(put(eq.right)) + ")"
            : MathAst.source(put(eq)));
        const unknown = (text) => text.indexOf("\\x") >= 0 ||
                                  S.concat(P).some((c) => text.indexOf("\\" + c) >= 0);
        /* each row's derivatives in one call to GiAC */
        const grid = (rows, columns, query) => {
            const flat = OdeSolve.many([].concat(...rows.map((r) => columns.map((c) => query(r, c)))));
            return rows.map((r, i) => columns.map((c, j) => flat[i * columns.length + j]));
        };
        const B = grid(L, P, (l, c) => "diff(" + l + ", \\" + c + ")");
        const Ap = grid(L, S, (l, c) => "diff(" + l + ", \\" + c + ")");
        if (B.some((row) => row.some(unknown)) || Ap.some((row) => row.some(unknown)))
            throw new Error(Locale.Text("dsolve solves linear systems with constant coefficients"));
        const zero = S.concat(P).map((c) => "\\" + c + " = 0").join(", ");
        const g = OdeSolve.many(L.map((l) => "(" + l + ") where " + zero));
        const mat = (M) => "[" + M.map((row) => row.join(", ")).join("; ") + "]";
        const column = (v) => "[" + v.join("; ") + "]";
        if (OdeSolve.q("det(" + mat(B) + ")") === "0")
            throw new Error(Locale.Text("the system cannot be solved for its derivatives"));
        const range = [];
        for (let i = 0; i < n; i++)
            range.push(i);
        const A = range.map((i) => range.map((j) =>
            OdeSolve.q("element(-inverse(" + mat(B) + ")*" + mat(Ap) + ", " + (i + 1) + ", " + (j + 1) + ")")));
        const f = range.map((i) =>
            OdeSolve.q("element(-inverse(" + mat(B) + ")*" + column(g) + ", " + (i + 1) + ", 1)"));

        /* the characteristic polynomial, its coefficients, x_1 … x_n */
        const p = OdeSolve.q("det(" + mat(range.map((i) => range.map((j) =>
            (i === j ? "\\" + r + " - " : "-") + "(" + A[i][j] + ")"))) + ")");
        const a = [];
        let factorial = 1;
        for (let k = 0; k <= n; k++) {
            if (k > 0)
                factorial *= k;
            a.push(k === 0 ? OdeSolve.q("(" + p + ") where \\" + r + " = 0")
                           : OdeSolve.q("diff(" + p + ", \\" + r + ", " + k + ", 0) / " + factorial));
        }
        const basis = OdeSolve.constantBasis(a, n, r);
        const num = (t) => ({ type: "num", text: t });
        const X = range.map((k) => OdeSolve.withValues(basis, "0", K, [null,
            n === 1 ? num("1") : { type: "matrix", rows: [range.map((j) => num(j === k ? "1" : "0"))] },
            num("0")], n));
        const power = [];
        for (let k = 0; k < n; k++)
            power.push(range.map((i) => range.map((j) =>
                k === 0 ? (i === j ? "1" : "0")
                        : OdeSolve.q("element(" + mat(A) + "^" + k + ", " + (i + 1) + ", " + (j + 1) + ")"))));
        const square = (query) => {
            const flat = OdeSolve.many([].concat(...range.map((i) => range.map((j) => query(i, j)))));
            return range.map((i) => range.map((j) => flat[i * n + j]));
        };
        const E = square((i, j) => range.map((k) =>
            power[k][i][j] === "0" ? "0" : "(" + X[k] + ")*(" + power[k][i][j] + ")").join(" + "));
        const times = (M, v) => OdeSolve.many(range.map((i) => range.map((j) =>
            "(" + M[i][j] + ")*(" + v[j] + ")").join(" + ")));

        /* X_p = e^(tA) ∫ e^(−sA) f(s) ds */
        let particular = range.map(() => "0");
        if (f.some((v) => v !== "0")) {
            const back = square((i, j) => E[i][j].split("\\x").join("(-\\x)"));
            const w = times(back, f);
            const u = w.map((v) => {
                const t = v === "0" ? "0"
                        : OdeSolve.stripC(OdeSolve.q("integrate(" + v + ", undefined, undefined, \\x)"));
                if (t.indexOf("integrate(") >= 0)
                    throw new Error(Locale.Text("the system's particular solution needs an integral GiAC cannot do"));
                return t;
            });
            particular = times(E, u);
        }
        let c;
        if (args.length === 3) {
            const v = args[1].type === "matrix"
                    ? (args[1].rows.length === 1 ? args[1].rows[0] : args[1].rows.map((row) => row[0]))
                    : [args[1]];
            if (v.length !== n)
                throw new Error(Locale.Text("a system of {0} functions takes {0} initial values", n));
            const t0 = "(" + MathAst.source(put(args[2])) + ")";
            const E0 = square((i, j) => "(" + E[i][j] + ") where \\x = " + t0);
            const rhs = OdeSolve.many(range.map((i) => "(" + MathAst.source(put(v[i])) + ") - ((" +
                                                       particular[i] + ") where \\x = " + t0 + ")"));
            c = OdeSolve.many(range.map((i) => "element(inverse(" + mat(E0) + ")*" + column(rhs) + ", " +
                                               (i + 1) + ", 1)"));
        } else {
            c = K.map((k) => "\\" + k);
        }
        const solution = times(E, c).map((h, i) => {
            let t = OdeSolve.q("(" + h + ") + (" + particular[i] + ")");
            try {
                t = OdeSolve.tidy(t);
            } catch (error) {
                /* as it was */
            }
            return t;
        });

        /* each equation checked */
        const free = { constants: K, parameters: [...others.values()] };
        for (const l of L) {
            let text = l;
            range.forEach((j) => {
                text = text.split("\\" + P[j]).join("(" + OdeSolve.q("diff(" + solution[j] + ", \\x)") + ")")
                           .split("\\" + S[j]).join("(" + solution[j] + ")");
            });
            let exact = "";
            try {
                exact = OdeSolve.q(text);
            } catch (error) {
                exact = "";
            }
            if (exact === "0")
                continue;
            for (const x of [0.37, 1.13, 2.71]) {
                const value = OdeSolve.numeric("(" + (exact || text) + ") where \\x = " + x + OdeSolve.sample(free));
                if (!(Math.abs(value) < 1e-7))
                    throw new Error(Locale.Text("the solution found does not satisfy the system"));
            }
        }
        return { text: OdeSolve.exp(Engine.substitute(column(solution), { rad: "(1)" }, "")),
                 renames: renames };
    }

    /* The homogeneous solutions of a constant-coefficient equation, from
     * the characteristic polynomial's roots and their multiplicities. */
    static characteristic(a, r) {
        return a.map((c, k) => "(" + c + ")*\\" + r + "^" + k).join(" + ");
    }

    static constantBasis(a, n, r) {
        const P = OdeSolve.characteristic(a, r);
        /* a solve may give only the real roots of a quartic
         * (r⁴ − 1: 1 and −1): the roots found are divided out and what is
         * left solved again */
        const roots = [];
        let left = P, total = 0;
        for (let pass = 0; pass < n && total < n; pass++) {
            const found = OdeSolve.roots(left, r);
            if (!found.length)
                break;
            for (const root of found) {
                let m = 1;
                while (m < n && OdeSolve.q("diff(" + P + ", \\" + r + ", " + m + ", (" + root + "))") === "0")
                    m++;
                roots.push({ root: root, m: m });
                total += m;
            }
            const factors = roots.map((e) => "(\\" + r + " - (" + e.root + "))^" + e.m).join("*");
            left = OdeSolve.q("(" + P + ") / (" + factors + ")");
            if (left.indexOf("\\" + r) < 0)
                break;
        }
        const basis = [];
        const pairs = [];
        for (const entry of roots) {
            const root = entry.root;
            let re = OdeSolve.q("re(" + root + ")"), im = OdeSolve.q("im(" + root + ")");
            const imv = OdeSolve.numeric("im(" + root + ")");
            /* a root with a parameter, (−k ± √(k² − 36)) / 2, whose sign
             * under the root is not known: e^(root x) as it is, a complex
             * solution where the root is complex */
            const open = re.indexOf("re(") >= 0 || im.indexOf("im(") >= 0;
            if (open) {
                re = root;
                im = "0";
            }
            const real = open || im === "0" || Math.abs(imv) <= 1e-12;
            /* a complex pair brings cos and sin once: its root above the
             * axis, or the first of the two when the sign is a parameter's */
            if (!real) {
                if (imv < -1e-12)
                    continue;
                if (pairs.some((p) => OdeSolve.q("(" + root + ") - ((" + p.re + ") - i*(" + p.im + "))") === "0"))
                    continue;
                pairs.push({ re: re, im: im });
            }
            for (let j = 0; j < entry.m; j++) {
                const power = j === 0 ? "" : j === 1 ? "\\x*" : "\\x^" + j + "*";
                const growth = re === "0" ? "" : "e^((" + re + ")*\\x)*";
                if (real) {
                    basis.push("(" + power + growth + "1)");
                } else {
                    basis.push("(" + power + growth + "cos((" + im + ")*\\x))");
                    basis.push("(" + power + growth + "sin((" + im + ")*\\x))");
                }
            }
        }
        if (basis.length !== n)
            throw new Error(Locale.Text("the characteristic polynomial's roots were not all found"));
        return basis;
    }

    /* The distinct roots GiAC gives of a polynomial in \r (csolve). */
    static roots(P, r) {
        /* complex roots too: a characteristic r² + 1 has ±i */
        const call = "csolve(" + P + " = 0, \\" + r + ")";
        let text;
        try {
            text = OdeSolve.q(call);
        } catch (error) {
            return [];
        }
        if (text.indexOf("solve(") >= 0)
            return [];
        if (text[0] !== "[")
            return [text];
        /* the list's elements as they are, without asking again */
        return StepSource.splitTop(text.slice(1, -1), ",").map((r) => r.trim()).filter((r) => r);
    }

    /* Undetermined coefficients, for a constant-coefficient equation whose
     * right-hand side is a sum of terms p(x) e^(αx) (cos βx or sin βx):
     * each (α, β) brings x^s Σ x^j e^(αx) (A_j cos βx + B_j sin βx),
     * j ≤ deg p, s the multiplicity of α + iβ as a root.  The residual
     * lies in a space of such functions, where a function is zero when
     * its first derivatives at 0 are: those values, exact numbers, give
     * the coefficients.  Null when a term has another shape. */
    static undetermined(gTree, a, n, r, L, D, take) {
        const terms = [];
        const split = (node) => {
            if (node.type === "group")
                return split(node.value);
            if (node.type === "binary" && (node.op === "+" || node.op === "-")) {
                split(node.left);
                split(node.right);
                return;
            }
            if (node.type === "unary" && node.op === "-")
                return split(node.arg || node.value);
            terms.push(node);
        };
        split(gTree);
        const slope = (text) => {
            const k = OdeSolve.q("diff(" + text + ", \\x)");
            if (k.indexOf("\\x") >= 0)
                throw new Error(Locale.Text("not linear in x"));
            return k;
        };
        const families = new Map();
        for (const term of terms) {
            const source = MathAst.source(term);
            if (OdeSolve.q(source) === "0")
                continue;
            const factors = [];
            const gather = (node) => {
                if (node.type === "group" && node.value.type === "binary" &&
                    (node.value.op === "*" || node.value.op === "/"))
                    return gather(node.value);
                if (node.type === "binary" && node.op === "*") {
                    gather(node.left);
                    gather(node.right);
                    return;
                }
                if (node.type === "binary" && node.op === "/") {
                    if (OdeSolve.q("diff(" + MathAst.source(node.right) + ", \\x)") !== "0")
                        throw new Error(Locale.Text("x in a denominator"));
                    gather(node.left);
                    return;
                }
                if (node.type === "unary" && node.op === "-")
                    return gather(node.arg || node.value);
                factors.push(node);
            };
            gather(term);
            const alpha = [], poly = [];
            let beta = null;
            for (const f of factors) {
                if (f.type === "call" && f.name === "exp" && f.args.length === 1) {
                    alpha.push(slope(MathAst.source(f.args[0])));
                } else if (f.type === "binary" && f.op === "^" && f.left.type === "sym" && f.left.name === "e") {
                    alpha.push(slope(MathAst.source(f.right)));
                } else if (f.type === "call" && (f.name === "sin" || f.name === "cos") && f.args.length === 1) {
                    if (beta !== null)
                        return null;
                    beta = slope(MathAst.source(f.args[0]));
                } else {
                    poly.push(MathAst.source(f));
                }
            }
            const P = poly.length ? poly.join("*") : "1";
            let degree = -1;
            for (let d = 0; d <= 6 && degree < 0; d++)
                if (OdeSolve.q("diff(" + P + ", \\x, " + (d + 1) + ")") === "0")
                    degree = d;
            if (degree < 0)
                return null;
            const al = alpha.length ? OdeSolve.q(alpha.join(" + ")) : "0";
            let be = beta === null ? "0" : beta;
            if (OdeSolve.numeric(be) < 0)
                be = OdeSolve.q("-(" + be + ")");
            const key = al + "|" + be;
            const known = families.get(key);
            families.set(key, { alpha: al, beta: be,
                                degree: known ? Math.max(known.degree, degree) : degree });
        }
        if (!families.size)
            return null;
        /* the trial */
        const C = OdeSolve.characteristic(a, r);
        const unknowns = [], parts = [];
        let size = 0;
        for (const family of families.values()) {
            const root = "(" + family.alpha + ") + i*(" + family.beta + ")";
            let s = 0;
            while (s < n && OdeSolve.q(s === 0 ? "(" + C + ") where \\" + r + " = " + root
                                              : "diff(" + C + ", \\" + r + ", " + s + ", " + root + ")") === "0")
                s++;
            const growth = family.alpha === "0" ? "" : "*e^((" + family.alpha + ")*\\x)";
            for (let j = 0; j <= family.degree; j++) {
                const power = "\\x^" + (j + s) + growth;
                const A = take();
                unknowns.push(A);
                if (family.beta === "0") {
                    parts.push("\\" + A + "*" + power);
                } else {
                    const B = take();
                    unknowns.push(B);
                    parts.push("\\" + A + "*" + power + "*cos((" + family.beta + ")*\\x)");
                    parts.push("\\" + B + "*" + power + "*sin((" + family.beta + ")*\\x)");
                }
            }
            size += (family.degree + s + 1) * (family.beta === "0" ? 1 : 2);
        }
        const trial = parts.join(" + ");
        /* the residual and its derivatives at 0 */
        let residual = L;
        for (let k = D.length - 1; k >= 0; k--)
            residual = residual.split("\\" + D[k]).join(
                "(" + (k === 0 ? trial : OdeSolve.q("diff(" + trial + ", \\x, " + k + ")")) + ")");
        let R = OdeSolve.q(residual);
        const zero = unknowns.map((c) => "\\" + c + " = 0").join(", ");
        const rows = [], b = [];
        for (let k = 0; k < size; k++) {
            if (k > 0)
                R = OdeSolve.q("diff(" + R + ", \\x)");
            const E = OdeSolve.q("(" + R + ") where \\x = 0");
            rows.push(unknowns.map((c) => OdeSolve.q("diff(" + E + ", \\" + c + ")")));
            b.push(OdeSolve.q("-((" + E + ") where " + zero + ")"));
        }
        const M = "[" + rows.map((row) => row.join(", ")).join("; ") + "]";
        const V = "inverse(transpose(" + M + ")*" + M + ")*transpose(" + M + ")*[" + b.join("; ") + "]";
        const set = unknowns.map((c, j) => "\\" + c + " = (" + OdeSolve.q("element(" + V + ", " + (j + 1) + ", 1)") + ")");
        return OdeSolve.q("(" + trial + ") where " + set.join(", "));
    }

    /* Variation of parameters: y_p = Σ y_j ∫ W_j f / W, W the Wronskian
     * and W_j it with column j the last unit vector. */
    static particular(basis, f) {
        const n = basis.length;
        const row = (i) => basis.map((y) => i === 0 ? y : "diff(" + y + ", \\x, " + i + ")");
        const rows = [];
        for (let i = 0; i < n; i++)
            rows.push(row(i));
        const matrix = (rs) => "[" + rs.map((r) => r.join(", ")).join("; ") + "]";
        const W = OdeSolve.q("det(" + matrix(rows) + ")");
        if (W === "0")
            throw new Error(Locale.Text("the homogeneous solutions are not independent"));
        const terms = [];
        /* the minors in one call, their integrals in another */
        const Ws = OdeSolve.many(basis.map((_, j) => "det(" + matrix(rows.map((r, i) =>
            r.map((v, k) => k === j ? (i === n - 1 ? "1" : "0") : v))) + ")"));
        const used = basis.map((_, j) => j).filter((j) => Ws[j] !== "0");
        const us = OdeSolve.many(used.map((j) =>
            "integrate((" + Ws[j] + ")*(" + f + ")/(" + W + "), undefined, undefined, \\x)"));
        used.forEach((j, k) => {
            const u = OdeSolve.stripC(us[k]);
            if (u.indexOf("integrate(") >= 0)
                throw new Error(Locale.Text("the particular solution needs an integral GiAC cannot do"));
            terms.push("(" + basis[j] + ")*(" + u + ")");
        });
        return terms.length ? OdeSolve.q(terms.join(" + ")) : "0";
    }

    /* The general solution, or the one through the initial values (Cramer
     * on the constants: y(x0), y'(x0), … in a vector, or one value). */
    static withValues(basis, particular, K, args, n) {
        if (args.length < 2) {
            const parts = basis.map((y, j) => "\\" + K[j] + "*" + y);
            if (particular !== "0")
                parts.push("(" + particular + ")");
            return OdeSolve.q(parts.join(" + "));
        }
        const values = args[1].type === "matrix" ? args[1].rows.length === 1 ? args[1].rows[0]
                                                                            : args[1].rows.map((r) => r[0])
                                                 : [args[1]];
        if (values.length !== n || args.length < 3)
            throw new Error(n === 1
                ? Locale.Text("an equation of order {0} takes {1} initial value: " +
                              "dsolve(equation, y0, x0)", n, n)
                : Locale.Text("an equation of order {0} takes {1} initial values: " +
                              "dsolve(equation, [y(x0), y'(x0), …], x0)", n, n));
        const x0 = "(" + MathAst.source(args[2]) + ")";
        /* the derivative first: `where` puts the number in before diff;
         * each step for every function in one call */
        const functions = particular === "0" ? basis : basis.concat([particular]);
        const derived = [];
        for (let i = 1; i < n; i++)
            for (const y of functions)
                derived.push("diff(" + y + ", \\x, " + i + ")");
        const d = OdeSolve.many(derived);
        const of = (y, i) => i === 0 ? y : d[(i - 1) * functions.length + functions.indexOf(y)];
        const points = [];
        for (let i = 0; i < n; i++)
            for (const y of functions)
                points.push("(" + of(y, i) + ") where \\x = " + x0);
        const p = OdeSolve.many(points);
        const at = (y, i) => p[i * functions.length + functions.indexOf(y)];
        const M = [], b = [];
        for (let i = 0; i < n; i++) {
            M.push(basis.map((y) => at(y, i)));
            b.push("(" + MathAst.source(values[i]) + ") - (" +
                   (particular === "0" ? "0" : at(particular, i)) + ")");
        }
        const matrix = (rs) => "[" + rs.map((r) => r.join(", ")).join("; ") + "]";
        const det = OdeSolve.q("det(" + matrix(M) + ")");
        if (det === "0")
            throw new Error(Locale.Text("the initial values do not fix the constants"));
        const parts = [];
        const cs = OdeSolve.many(basis.map((_, j) =>
            "det(" + matrix(M.map((r, i) => r.map((v, k) => k === j ? b[i] : v))) + ") / (" + det + ")"));
        cs.forEach((c, j) => {
            if (c !== "0")
                parts.push("(" + c + ")*" + basis[j]);
        });
        if (particular !== "0")
            parts.push("(" + particular + ")");
        return OdeSolve.q(parts.length ? parts.join(" + ") : "0");
    }

    /* Values for the constants and the paper's free letters, for a check
     * at a point: a parameter large enough (7.3, 8.4, …) that a k in
     * y'' + k y' + 9y keeps its roots real. */
    static sample(free) {
        let out = "";
        free.constants.forEach((c, k) => { out += ", \\" + c + " = " + (0.6 + 0.7 * k); });
        free.parameters.forEach((c, k) => { out += ", \\" + c + " = " + (7.3 + 1.1 * k); });
        return out;
    }

    /* The solution put into the equation: zero, exactly, or at three
     * points with the constants (and the paper's free letters) at some
     * values. */
    static check(L, D, solution, free) {
        let text = L;
        for (let k = D.length - 1; k >= 0; k--)
            text = text.split("\\" + D[k]).join(k === 0 ? "(" + solution + ")"
                                                         : "diff(" + solution + ", \\x, " + k + ")");
        let exact = "";
        try {
            exact = OdeSolve.q(text);
        } catch (error) {
            exact = "";
        }
        if (exact === "0")
            return;
        /* normal leaves cos² + sin² − 1; simplify sees it is 0 */
        try {
            if (exact && OdeSolve.q("simplify(" + exact + ")") === "0")
                return;
        } catch (error) {
            /* the numbers decide */
        }
        /* the derivatives worked out first: `where` would put the number
         * in before diff saw the variable; the three points in one call */
        const values = OdeSolve.numerics([0.37, 1.13, 2.71].map((x) =>
            "(" + (exact || text) + ") where \\x = " + x + OdeSolve.sample(free)));
        for (const v of values)
            if (!(Math.abs(v) < 1e-7))
                throw new Error(Locale.Text("the solution found does not satisfy the equation"));
    }
}

OdeSolve.names_ = ["dsolve", "diffeq", "orthogonal"];
/* GiAC's budget for one step of the solver's algebra, in ms */
OdeSolve.timeout = 10000;
OdeSolve.calls = new Regex(/dsolve|diffeq|orthogonal/);
