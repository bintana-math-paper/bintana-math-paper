/*
 * StepSource -- a step engine's math line as the paper's linear source.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 *
 * The step engine (FlowCE on GiAC) writes its math in GiAC syntax: the paper's
 * parser reads most of it as it stands, because both write `*`, `^`, calls and
 * one `=`.  What the paper does not have is refused here rather than drawn
 * wrong: a `±` root, a series' `...`, the `order_size` of a series, a GiAC unit
 * (`3_m`), an inequality sign the parser does not know, and a chain of equal
 * signs (the paper has one relation).
 *
 * `source` answers the paper's own source (`MathAst.source` of the parsed
 * tree); `clauses` splits a step written as facts at top-level commas.  Both
 * answer null when the line is not for this paper, and the caller falls back to
 * the plain text the engine wrote.
 */
"use strict";

export class StepSource {

    /* One step's math as the paper's source, or null when MathAst cannot read it. */
    static source(text) {
        if (typeof text !== "string")
            return null;
        const line = text.trim();
        if (!line)
            return null;
        if (line.indexOf("...") >= 0 || line.indexOf("±") >= 0)
            return null;
        if (new Regex(/[≠≤≥→]/).IsMatch(line))
            return null;
        if (new Regex(/order_size/).IsMatch(line))
            return null;
        /* A GiAC unit is `3_m`: the paper's units are Qalculate's, not this. */
        if (new Regex(/_[A-Za-z]/).IsMatch(line))
            return null;
        if (StepSource.topLevel(line, "=").length > 1)
            return null;
        try {
            return MathAst.source(
                StepSource.paper(MathAst.parse(line)));
        } catch (error) {
            return null;
        }
    }

    /* A line the engine wrote, with GiAC's argument orders turned back into
     * the paper's: integrate(f, x, a, b) is integrate(f, a, b, x) here, and
     * subst(diff(f, x, n), x, a) is diff(f, x, n, a), the derivative at a
     * point.  `engine` does the reverse on the way in; a step is shown and
     * inserted in the order the paper evaluates, or an inserted step would
     * read its variables as bounds.  π and ∞ are the paper's names. */
    static paper(ast) {
        const walk = (node) => {
            if (!node || typeof node !== "object")
                return;
            if (node.type === "sym") {
                if (node.name === "pi")
                    node.name = "π";
                else if (node.name === "infinity")
                    node.name = "∞";
            } else if (node.type === "call") {
                const args = node.args || [];
                if (node.name === "integrate" && args.length === 4)
                    node.args = [args[0], args[2], args[3], args[1]];
                else if ((node.name === "sum" || node.name === "product") &&
                         args.length === 4)
                    node.args = [args[0], args[2], args[3], args[1]];
                else if (node.name === "limit" &&
                         (args.length === 3 || args.length === 4))
                    node.args = [args[0], args[2], args[1]].concat(args.slice(3));
                else if (node.name === "taylor" && args.length === 4 &&
                         args[1] && args[1].type === "sym")
                    node.args = [args[0], args[1], args[3], args[2]];
                else if (node.name === "subst" && args.length === 3 &&
                         args[0] && args[0].type === "call" &&
                         args[0].name === "diff" && args[0].args.length >= 2) {
                    const inner = args[0].args;
                    node.name = "diff";
                    node.args = [inner[0], inner[1],
                                 inner.length > 2 ? inner[2]
                                                  : { type: "num", text: "1" },
                                 args[2]];
                }
            }
            for (const key of ["value", "arg", "sub", "left", "right"])
                walk(node[key]);
            for (const list of [node.args, ...(node.rows || [])])
                if (list)
                    for (const item of list)
                        walk(item);
        };
        walk(ast);
        return ast;
    }

    /* A step written as facts, `a=1,b=2`, as one source per clause; null if any
     * clause is not for this paper. */
    static clauses(text) {
        if (typeof text !== "string")
            return null;
        const parts = StepSource.splitTop(text, ",");
        const sources = [];
        for (let i = 0; i < parts.length; i++) {
            const source = StepSource.source(parts[i]);
            if (source === null)
                return null;
            sources.push(source);
        }
        return sources.length > 0 ? sources : null;
    }

    /* The paper's source with the functions the paper defines written out:
     * `diff(f(x, y), x)` is `diff(x^3 + x*y, x)`, which is what a step engine
     * can explain.  `Compiled.functions` holds them, keyed by name, with their
     * parameters and tree; the recursion is bounded like Compiled's. */
    static expanded(source) {
        if (typeof Compiled === "undefined" || !Compiled.functions)
            return source;
        let ast;
        try {
            ast = MathAst.parse(source);
        } catch (error) {
            return source;
        }
        try {
            return MathAst.source(StepSource.inline(ast, 0));
        } catch (error) {
            return source;
        }
    }

    static inline(node, depth) {
        if (!node || typeof node !== "object" || depth > 8)
            return node;
        if (node.type === "call" && Compiled.functions.has(node.name)) {
            const f = Compiled.functions.get(node.name);
            if (f.params.length === node.args.length) {
                const bound = new Map();
                f.params.forEach((p, k) =>
                    bound.set(p, StepSource.inline(node.args[k], depth + 1)));
                const put = (m) => {
                    if (!m || typeof m !== "object")
                        return m;
                    if (m.type === "sym" && bound.has(m.name)) {
                        const value = bound.get(m.name);
                        return value && (value.type === "sym" || value.type === "num")
                             ? value : { type: "group", value: value };
                    }
                    const copy = Array.isArray(m) ? [] : {};
                    for (const key in m)
                        copy[key] = typeof m[key] === "object" && m[key] !== null
                                  ? put(m[key]) : m[key];
                    return copy;
                };
                return StepSource.inline(put(f.node), depth + 1);
            }
        }
        const copy = Array.isArray(node) ? [] : {};
        for (const key in node) {
            const value = node[key];
            copy[key] = typeof value === "object" && value !== null
                      ? StepSource.inline(value, depth) : value;
        }
        return copy;
    }

    /* The paper's source as the step engine takes it, or null when GiAC would
     * read a call as something the paper does not mean.
     *
     * The paper writes its calculus the way Qalculate does, with the variable
     * last -- integrate(f, a, b, x), limit(f, a, x), sum(f, a, b, n),
     * product(f, a, b, n) -- and GiAC wants it second.  `taylor(f, x, a, n)`
     * has the degree last here and third there, and diff(f, x, n, a) at a
     * point is not GiAC's call at all: it reads the point as a variable and
     * nests a derivative, so it becomes subst(diff(f, x, n), x, a).  `arctan`
     * is not a name to GiAC (it differentiates a*r*c*tan), and π and ∞ have
     * ASCII names there.  dsolve, diffeq and orthogonal are the paper's own
     * (OdeSolve), so the engine is not asked about them. */
    static engine(source) {
        if (typeof source !== "string")
            return null;
        let ast;
        try {
            ast = MathAst.parse(source);
        } catch (error) {
            return null;
        }
        const renames = { arctan: "atan", arctg: "atan",
                          arcsin: "asin", arccos: "acos" };
        let refused = false;
        const walk = (node) => {
            if (!node || typeof node !== "object")
                return;
            if (node.type === "call") {
                const name = node.name;
                if (name === "dsolve" || name === "diffeq" || name === "orthogonal")
                    refused = true;
                if (renames[name])
                    node.name = renames[name];
                const args = node.args || [];
                if (node.name === "integrate" && args.length === 4)
                    node.args = [args[0], args[3], args[1], args[2]];
                else if ((node.name === "sum" || node.name === "product") &&
                         args.length === 4)
                    node.args = [args[0], args[3], args[1], args[2]];
                else if (node.name === "limit" &&
                         (args.length === 3 || args.length === 4))
                    node.args = [args[0], args[2], args[1]].concat(args.slice(3));
                else if (node.name === "taylor" && args.length === 4 &&
                         args[1] && args[1].type === "sym")
                    node.args = [args[0], args[1], args[3], args[2]];
                else if (node.name === "diff" && args.length === 4) {
                    node.name = "subst";
                    node.args = [{ type: "call", name: "diff",
                                   args: [args[0], args[1], args[2]] },
                                 args[1], args[3]];
                }
            }
            for (const key of ["value", "arg", "sub", "left", "right"])
                walk(node[key]);
            for (const list of [node.args, ...(node.rows || [])])
                if (list)
                    for (const item of list)
                        walk(item);
        };
        walk(ast);
        if (refused)
            return null;
        let text;
        try {
            text = MathAst.source(ast);
        } catch (error) {
            return null;
        }
        return text.split("π").join("pi").split("∞").join("infinity");
    }

    /* A step engine's answer and steps as plain text, one line per step:
     * the rule's title, its math as the paper's source when it reads it, and
     * a nested step indented.  The window shows this; a test can read it. */
    static report(result) {
        const steps = result && result.steps ? result.steps : [];
        const lines = [];
        if (result && result.answer)
            lines.push("Answer: " + result.answer);
        if (!steps.length) {
            lines.push("");
            lines.push("No steps for this one.");
            return lines.join("\n");
        }
        lines.push("");
        let number = 0;
        for (let i = 0; i < steps.length; i++) {
            const step = steps[i];
            const clauses = StepSource.clauses(step.math);
            const math = clauses !== null ? clauses.join(", ") :
                (StepSource.source(step.math) || step.math);
            const indent = "    ".repeat(step.depth || 0);
            if (step.title) {
                number++;
                lines.push(indent + number + ". " + step.title + ": " + math);
            } else {
                lines.push(indent + "= " + math);
            }
        }
        return lines.join("\n");
    }

    /* The positions of `character` outside parentheses, brackets and braces. */
    static topLevel(text, character) {
        const positions = [];
        let depth = 0;
        for (let i = 0; i < text.length; i++) {
            const c = text[i];
            if (c === "(" || c === "[" || c === "{")
                depth++;
            else if (c === ")" || c === "]" || c === "}")
                depth--;
            else if (depth === 0 && c === character) {
                /* <=, >=, != and == are not the paper's one relation. */
                if (character === "=" &&
                    (text[i - 1] === "<" || text[i - 1] === ">" ||
                     text[i - 1] === "!" || text[i - 1] === "=" ||
                     text[i + 1] === "="))
                    continue;
                positions.push(i);
            }
        }
        return positions;
    }

    /* The pieces of `text` at its top-level `separator`. */
    static splitTop(text, separator) {
        const parts = [];
        let depth = 0;
        let quoted = false;
        let start = 0;
        for (let i = 0; i < text.length; i++) {
            const c = text[i];
            if (c === '"')
                quoted = !quoted;
            else if (!quoted && (c === "(" || c === "[" || c === "{"))
                depth++;
            else if (!quoted && (c === ")" || c === "]" || c === "}"))
                depth--;
            else if (!quoted && depth === 0 && c === separator) {
                parts.push(text.slice(start, i).trim());
                start = i + 1;
            }
        }
        parts.push(text.slice(start).trim());
        return parts.filter(part => part !== "");
    }
}
