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

    /* The literal units a formula writes -- `3 m/s^2` -- and whether the
     * step engine can take them: { names, error }, where names holds the unit
     * symbols and error says "" or why they are out of reach.  A unit is only
     * one when it is written as a quantity (a number beside it) and it is not
     * the operation's variable or a name the paper defines: a lone `m` is a
     * variable, `3 m` is metres.  The engine is unitless, so the caller
     * renames these to safe symbols and the steps treat them as nonzero
     * constant factors, which is exact for a derivative, an integral, a
     * limit or a sum with no unit in the limits.  A unit in the limits, in a
     * function, in an exponent or in a solve is refused. */
    static unitNames(source, defined) {
        let ast;
        try {
            ast = MathAst.parse(source);
        } catch (error) {
            return { names: [], error: "" };
        }
        const atoms = StepSource.unitAtoms();
        const variables = new Set();
        let calculus = false;
        const find = (node) => {
            if (!node || typeof node !== "object")
                return;
            if (node.type === "call" && StepSource.calculusNames.has(node.name)) {
                calculus = true;
                const args = node.args || [];
                let at = 1;
                if (node.name === "integrate")
                    at = args.length >= 4 ? 3 : 1;
                else if (node.name === "sum" || node.name === "product")
                    at = args.length >= 4 ? 3 : 1;
                else if (node.name === "limit" && args.length >= 3 &&
                         typeof MathAst.limitParts === "function") {
                    const parts = MathAst.limitParts(args);
                    if (parts.variable && parts.variable.type === "sym")
                        variables.add(parts.variable.name);
                    at = -1;
                }
                if (at >= 0 && args[at] && args[at].type === "sym")
                    variables.add(args[at].name);
            }
            for (const key of ["value", "arg", "sub", "left", "right"])
                find(node[key]);
            for (const list of [node.args, ...(node.rows || [])])
                if (list)
                    for (const item of list)
                        find(item);
        };
        find(ast);
        const excluded = (name) => variables.has(name) ||
                                  (defined && defined.has(name));
        const isUnit = (name) => atoms.has(name) && !excluded(name);
        const units = new Set();
        const factor = (node, state) => {
            if (!node || typeof node !== "object")
                return;
            if (node.type === "call") {
                for (const arg of node.args || [])
                    factor(arg, state);
                return;
            }
            if (node.type === "binary" && (node.op === "*" || node.op === "/")) {
                if (node.op === "*" && node.left && node.left.type === "num" &&
                    node.right && node.right.type === "sym" &&
                    isUnit(node.right.name)) {
                    state.seed = true;
                    state.found.push(node.right.name);
                    return;
                }
                factor(node.left, state);
                factor(node.right, state);
                return;
            }
            if (node.type === "group") {
                factor(node.value, state);
                return;
            }
            if (node.type === "sym") {
                if (isUnit(node.name))
                    state.found.push(node.name);
                return;
            }
            if (node.type === "binary" && node.op === "^") {
                if (node.left && node.left.type === "sym" &&
                    isUnit(node.left.name))
                    state.found.push(node.left.name);
                factor(node.right, state);
                return;
            }
            if (node.type === "unary") {
                factor(node.arg, state);
                return;
            }
        };
        const visit = (node) => {
            if (!node || typeof node !== "object")
                return;
            if (node.type === "binary" && (node.op === "*" || node.op === "/")) {
                const state = { seed: false, found: [] };
                factor(node, state);
                if (state.seed)
                    for (const name of state.found)
                        units.add(name);
            }
            for (const key of ["value", "arg", "sub", "left", "right"])
                visit(node[key]);
            for (const list of [node.args, ...(node.rows || [])])
                if (list)
                    for (const item of list)
                        visit(item);
        };
        visit(ast);
        if (!units.size)
            return { names: [], error: "" };

        const has = (node) => {
            let yes = false;
            const walk = (n) => {
                if (!n || typeof n !== "object" || yes)
                    return;
                if (n.type === "sym" && units.has(n.name))
                    yes = true;
                for (const key of ["value", "arg", "sub", "left", "right"])
                    walk(n[key]);
                for (const list of [n.args, ...(n.rows || [])])
                    if (list)
                        for (const item of list)
                            walk(item);
            };
            walk(node);
            return yes;
        };
        let error = "";
        const check = (node) => {
            if (!node || typeof node !== "object" || error)
                return;
            if (node.type === "call") {
                if (!StepSource.calculusNames.has(node.name)) {
                    if (has(node))
                        error = "function";
                    return;
                }
                if (node.name === "solve") {
                    if (has(node))
                        error = "solve";
                    return;
                }
                const args = node.args || [];
                for (let i = 1; i < args.length; i++)
                    if (has(args[i])) {
                        error = "limits";
                        return;
                    }
                check(args[0]);
                return;
            }
            if (node.type === "binary" && node.op === "^") {
                if (has(node.right) ||
                    (has(node.left) && !(node.right && node.right.type === "num"))) {
                    error = "exponent";
                    return;
                }
            }
            for (const key of ["value", "arg", "sub", "left", "right"])
                check(node[key]);
            for (const list of [node.args, ...(node.rows || [])])
                if (list)
                    for (const item of list)
                        check(item);
        };
        check(ast);
        if (!error && !calculus)
            error = "operation";
        return { names: Array.from(units), error: error };
    }

    /* The atomic names of the unit catalog ("m/s^2" is m and s), cached. */
    static unitAtoms() {
        if (!StepSource.atoms) {
            const atoms = new Set();
            const ident = new Regex(/^[A-Za-zµΩ°]+$/);
            for (const unit of Catalog.units)
                for (const part of new Regex(/[*/^]/).Split(String(unit.symbol))) {
                    const name = part.trim();
                    if (name && ident.IsMatch(name))
                        atoms.add(name);
                }
            StepSource.atoms = atoms;
        }
        return StepSource.atoms;
    }

    /* The formula with its unit symbols replaced by safe names the engine
     * cannot mistake for constants or functions.  `safe` maps the paper's
     * name to the replacement, for restoreUnits. */
    static renameUnits(source, names) {
        let ast;
        try {
            ast = MathAst.parse(source);
        } catch (error) {
            return { text: source, safe: new Map() };
        }
        const safe = new Map();
        for (let i = 0; i < names.length; i++)
            safe.set(names[i], "btaunit" + i);
        const walk = (node) => {
            if (!node || typeof node !== "object")
                return;
            if (node.type === "sym" && safe.has(node.name))
                node.name = safe.get(node.name);
            for (const key of ["value", "arg", "sub", "left", "right"])
                walk(node[key]);
            for (const list of [node.args, ...(node.rows || [])])
                if (list)
                    for (const item of list)
                        walk(item);
        };
        walk(ast);
        return { text: MathAst.source(ast), safe: safe };
    }

    /* The engine's text with the safe names back to the paper's units. */
    static restoreUnits(text, safe) {
        let out = String(text === undefined || text === null ? "" : text);
        const pairs = [];
        safe.forEach((value, key) => pairs.push([value, key]));
        pairs.sort((a, b) => b[0].length - a[0].length);
        for (const pair of pairs)
            out = new Regex("\\b" + pair[0] + "\\b").Replace(out, pair[1]);
        return out;
    }

    /* The free names of an operation: every symbol the steps would treat as
     * a parameter.  A derivative's, integral's or sum's variable is not one,
     * nor are the constants, nor the names the paper defines.  `source` is
     * what the engine reads (GiAC's order), so every operation keeps its
     * variable second.  A call with no operation -- a factorisation over
     * several letters -- has none: there is nothing to assume about. */
    static parameters(source, defined) {
        let ast;
        try {
            ast = MathAst.parse(source);
        } catch (error) {
            return [];
        }
        let variable = null;
        const find = (node) => {
            if (!node || typeof node !== "object" || variable !== null)
                return;
            if (node.type === "call" && StepSource.calculusNames.has(node.name)) {
                const args = node.args || [];
                if (args[1] && args[1].type === "sym") {
                    variable = args[1].name;
                    return;
                }
            }
            for (const key of ["value", "arg", "sub", "left", "right"])
                find(node[key]);
            for (const list of [node.args, ...(node.rows || [])])
                if (list)
                    for (const item of list)
                        find(item);
        };
        find(ast);
        if (variable === null)
            return [];
        const names = [];
        const add = (name) => {
            if (StepSource.constantNames.has(name) || name === variable ||
                (defined && defined.has(name)) || names.indexOf(name) >= 0)
                return;
            names.push(name);
        };
        const walk = (node) => {
            if (!node || typeof node !== "object")
                return;
            if (node.type === "sym")
                add(node.name);
            for (const key of ["value", "arg", "sub", "left", "right"])
                walk(node[key]);
            for (const list of [node.args, ...(node.rows || [])])
                if (list)
                    for (const item of list)
                        walk(item);
        };
        walk(ast);
        return names;
    }

    /* The parameters whose value the engine's steps may quietly assume
     * something about: one divided by, an exponent, the inside of a logarithm
     * or a square root, a bound of a definite integral, a symbolic solve, or a
     * sum to infinity.  A parameter that is only added or multiplied is not
     * one: `diff(x*y, x)` holds for every y, and is shown. */
    static conditions(source, defined) {
        let ast;
        try {
            ast = MathAst.parse(source);
        } catch (error) {
            return [];
        }
        const parameters = StepSource.parameters(source, defined);
        if (!parameters.length)
            return [];
        const known = new Set(parameters);
        const found = [];
        const mark = (names) => {
            for (const name of names)
                if (known.has(name) && found.indexOf(name) < 0)
                    found.push(name);
        };
        const namesIn = (node) => {
            const names = [];
            const walk = (n) => {
                if (!n || typeof n !== "object")
                    return;
                if (n.type === "sym" && names.indexOf(n.name) < 0)
                    names.push(n.name);
                for (const key of ["value", "arg", "sub", "left", "right"])
                    walk(n[key]);
                for (const list of [n.args, ...(n.rows || [])])
                    if (list)
                        for (const item of list)
                            walk(item);
            };
            walk(node);
            return names;
        };
        const infinite = (node) => {
            let yes = false;
            const walk = (n) => {
                if (!n || typeof n !== "object")
                    return;
                if (n.type === "sym" &&
                    (n.name === "infinity" || n.name === "∞"))
                    yes = true;
                for (const key of ["value", "arg", "sub", "left", "right"])
                    walk(n[key]);
                for (const list of [n.args, ...(n.rows || [])])
                    if (list)
                        for (const item of list)
                            walk(item);
            };
            walk(node);
            return yes;
        };
        const walk = (node) => {
            if (!node || typeof node !== "object")
                return;
            if (node.type === "binary") {
                if (node.op === "/")
                    mark(namesIn(node.right));
                else if (node.op === "^")
                    mark(namesIn(node.right));
            } else if (node.type === "call") {
                const args = node.args || [];
                if ((node.name === "log" || node.name === "ln" ||
                     node.name === "sqrt") && args[0])
                    mark(namesIn(args[0]));
                else if (node.name === "solve")
                    mark(parameters);
                else if ((node.name === "sum" || node.name === "product") &&
                         (infinite(args[2]) || infinite(args[3])))
                    mark(namesIn(args[0]));
                else if (node.name === "integrate" && args.length === 4) {
                    /* A bound that is a parameter only matters when the
                     * integrand can cross a singularity or leave the real
                     * line: dx/x from a to 1 assumes the sign of a, x*y from
                     * a to 1 does not. */
                    const bounds = namesIn(args[2]).concat(namesIn(args[3]));
                    if (bounds.length && StepSource.sensitive(args[0]))
                        mark(bounds);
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
        return found;
    }

    /* Whether a piece of the source divides, takes a logarithm or a square
     * root: the places a parameter's sign or zero can change the answer. */
    static sensitive(node) {
        let risky = false;
        const walk = (n) => {
            if (!n || typeof n !== "object" || risky)
                return;
            if (n.type === "binary" && n.op === "/")
                risky = true;
            else if (n.type === "call" &&
                     (n.name === "log" || n.name === "ln" ||
                      n.name === "sqrt"))
                risky = true;
            for (const key of ["value", "arg", "sub", "left", "right"])
                walk(n[key]);
            for (const list of [n.args, ...(n.rows || [])])
                if (list)
                    for (const item of list)
                        walk(item);
        };
        walk(node);
        return risky;
    }

    /* Whether a chain can be shown, the way `../bintana-giac/corpus/chains.py` asks it
     * of the corpus: the chain starts from the operation it claims (a
     * derivative's, an integral's, a limit's, or a factorisation's argument),
     * its last line that is not a check reaches the answer, and a "no real
     * solution" claim is not contradicted by a real root.  `probe` is the
     * evaluator (`Giac.Eval`): it answers GiAC text for an expression, and ""
     * when it cannot say.  Answers an array of { kind, detail }; empty is a
     * chain the paper may show.  A line the evaluator cannot reduce is
     * unproved, not wrong. */
    static verify(input, result, probe) {
        const problems = [];
        const steps = result && result.steps ? result.steps : [];
        if (!result || !result.ok || !steps.length)
            return problems;
        const answer = result.answer || "";
        const anyStep = (needle) => {
            for (const step of steps)
                if (String(step.math || "").indexOf(needle) >= 0)
                    return true;
            return false;
        };
        /* start */
        const op = StepSource.topOperation(input);
        if (op === "diff" || op === "integrate" || op === "limit" ||
            op === "dsolve" || op === "desolve") {
            if (!anyStep(op))
                problems.push({ kind: "wrong-start", detail: op });
        } else if (op === "series" || op === "factor") {
            const argument = StepSource.firstPiece(input);
            if (argument) {
                const needle = StepSource.normalized(argument);
                let found = false;
                for (const step of steps)
                    if (StepSource.normalized(step.math).indexOf(needle) >= 0)
                        found = true;
                if (!found)
                    problems.push({ kind: "wrong-start", detail: argument });
            }
        }
        /* claim: "no real solution" beside a real root */
        const values = StepSource.realValues(answer);
        for (const step of steps) {
            if (!values.length ||
                !new Regex(/no real (?:solution|roots?)/i).IsMatch(step.title || ""))
                continue;
            const factor = StepSource.claimLhs(step.math);
            let contradicted = false;
            for (const value of values) {
                const value2 = StepSource.evaluate(
                    probe, "evalf(subst(" + factor + ",x,(" + value + ")))");
                const number = StepSource.realNumber(value2);
                if (number !== null && Math.abs(number) < 1e-3)
                    contradicted = true;
            }
            if (contradicted) {
                problems.push({ kind: "claim-vs-answer",
                                detail: step.title + " / " + answer });
                break;
            }
        }
        /* end */
        if (probe) {
            let text = answer.trim();
            if (text && text.indexOf("=") < 0 &&
                !new Regex(/^(converges|diverges)/).IsMatch(text)) {
                text = text.split("~")[0].trim();
                for (let i = steps.length - 1; i >= 0; i--) {
                    const step = steps[i];
                    if (new Regex(/^check/i).IsMatch((step.title || "").trim()))
                        continue;
                    const parts = StepSource.equalities(step.math);
                    if (!parts || parts.length < 2 ||
                        !parts[parts.length - 1])
                        continue;
                    const rhs = parts[parts.length - 1];
                    const value = StepSource.evaluate(
                        probe, "evalf((" + rhs + ")-(" + text + "))");
                    if (StepSource.zero(value))
                        break;
                    const number = StepSource.realNumber(value);
                    if (number !== null) {
                        problems.push({ kind: "wrong-end",
                                        detail: rhs + " / " + text });
                        break;
                    }
                    /* unproved: this last line is not the place to ask */
                    break;
                }
            }
        }
        /* every line: an identity that evaluates to a non-zero number is
         * false, and no later step can rescue it.  A line the probe cannot
         * reduce, or one that is a definition, a condition, a chain of a
         * series or an operation on an equation, is unproved, not wrong. */
        if (probe && !problems.length) {
            const wrong = StepSource.wrongLine(steps, probe);
            if (wrong)
                problems.push(wrong);
        }
        return problems;
    }

    /* A clause whose two sides differ by a number: `2+2=5`, or `1/3=1/2`.
     * Only a numeric difference counts -- a symbolic one may be an identity
     * GiAC did not reduce -- so this refuses what it can prove false and
     * leaves the rest unproved. */
    static wrongLine(steps, probe) {
        const skips = ["±", "...", "<", ">", "≤", "≥", "≠", "_",
                       "order_size", "%", '"'];
        for (const step of steps || []) {
            const math = String(step.math || "");
            if (!math)
                continue;
            let skip = false;
            for (const mark of skips)
                if (math.indexOf(mark) >= 0)
                    skip = true;
            if (skip)
                continue;
            const clauses = StepSource.splitTop(math, ",");
            for (const clause of clauses) {
                const parts = StepSource.equalities(clause);
                if (!parts || parts.length < 2)
                    continue;
                for (let i = 0; i + 1 < parts.length; i++) {
                    const a = parts[i], b = parts[i + 1];
                    if (!a || !b ||
                        new Regex(/^[A-Za-z_][A-Za-z_0-9]*$/).IsMatch(a))
                        continue;
                    const value = StepSource.evaluate(
                        probe, "evalf((" + a + ")-(" + b + "))");
                    const number = StepSource.realNumber(value);
                    if (number !== null && Math.abs(number) > 1e-6)
                        return { kind: "wrong-line", detail: clause };
                }
            }
        }
        return null;
    }

    static evaluate(probe, expression) {
        if (typeof probe !== "function")
            return "";
        try {
            return String(probe(expression) || "").trim();
        } catch (error) {
            return "";
        }
    }

    static topOperation(text) {
        const m = new Regex(/^\s*([A-Za-z_]\w*)\s*\(/).Match(String(text || ""));
        return m ? m.Group(1) : null;
    }

    /* What is inside the first call, then its first top-level comma piece. */
    static firstPiece(text) {
        const source = String(text || "");
        const at = source.indexOf("(");
        if (at < 0)
            return null;
        let depth = 0;
        for (let i = at; i < source.length; i++) {
            if (source[i] === "(")
                depth++;
            else if (source[i] === ")") {
                depth--;
                if (depth === 0) {
                    const parts = StepSource.splitTop(source.slice(at + 1, i), ",");
                    return parts.length ? parts[0] : null;
                }
            }
        }
        return null;
    }

    static normalized(text) {
        return new Regex(/[\s*]/).Replace(String(text || ""), "");
    }

    /* The plain real numbers among a solution: the plugin answers a list
     * (`list[-1.1673]`, `list[2, 3]`), other callers `x=…, y=…`. */
    static realValues(answer) {
        const values = [];
        const text = String(answer || "").trim();
        const list = new Regex(/^list\s*\[(.*)\]$/).Match(text);
        if (list) {
            for (const part of StepSource.splitTop(list.Group(1), ","))
                if (StepSource.realNumber(part) !== null)
                    values.push(part);
            return values;
        }
        const parts = StepSource.splitTop(text, ",");
        for (const part of parts) {
            const m = new Regex(/^\s*[A-Za-z_]\w*\s*=\s*(.+?)\s*$/).Match(part);
            if (!m)
                continue;
            const value = m.Group(1);
            if (StepSource.realNumber(value) !== null)
                values.push(value);
        }
        return values;
    }

    /* F in a claim's `F=0`, or the math itself. */
    static claimLhs(math) {
        const parts = StepSource.equalities(math);
        return parts && parts.length >= 2 && parts[0] ? parts[0] : (math || "");
    }

    /* The top-level `=` of a clause, as its pieces; null for an inequality. */
    static equalities(clause) {
        const at = StepSource.topLevel(String(clause || ""), "=");
        if (!at.length)
            return null;
        const parts = [];
        let last = 0;
        for (const i of at) {
            parts.push(String(clause).slice(last, i).trim());
            last = i + 1;
        }
        parts.push(String(clause).slice(last).trim());
        return parts;
    }

    static realNumber(text) {
        const s = String(text || "").trim();
        if (!new Regex(/^[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][-+]?\d+)?$/).IsMatch(s))
            return null;
        const value = Number(s);
        return Number.isFinite(value) ? value : null;
    }

    static zero(text) {
        const value = StepSource.realNumber(text);
        return value !== null && Math.abs(value) < 1e-9;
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

/* The operations whose steps have a variable, and the constants GiAC knows:
 * a name that is neither is a parameter of the chain. */
StepSource.calculusNames = new Set(["diff", "integrate", "limit", "sum",
                                    "product", "taylor", "series", "solve"]);
StepSource.constantNames = new Set(["pi", "π", "e", "i", "infinity", "∞"]);
