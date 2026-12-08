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
            return MathAst.source(MathAst.parse(line));
        } catch (error) {
            return null;
        }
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
