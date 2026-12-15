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
        /* A GiAC unit is `3_m`: the paper writes `3 m`, not this. */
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
                /* GiAC's real n-th root is the paper's root(x, n) */
                if (node.name === "surd" && args.length === 2)
                    node.name = "root";
                /* its special functions, by the paper's names */
                if (Dictionary.Has(StepSource.giacFunctions, node.name) &&
                    args.length === 1)
                    node.name = Dictionary.Get(StepSource.giacFunctions, node.name);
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

    /* What the engine's answer rests on, read from giac-flow's warning
     * codes (an answer's `warnings`, [{code, text}]); the text is GiAC's
     * line, in its own notation, and is never shown.
     *
     *   notes     sentences to show beside the steps: a condition a right
     *             answer holds under, which no sample point can see
     *   unproved  a sentence when the answer rests on a choice the engine
     *             did not prove; the steps are shown only when the paper's
     *             own answer agrees with the engine's (StepSource.agrees)
     *
     * A code the paper does not know is neither: giac-flow adds codes, and
     * one is read here when the paper says what it means. */
    static warnings(list) {
        const notes = [];
        let unproved = "";
        const seen = [];
        for (const warning of Array.isArray(list) ? list : []) {
            const code = warning && typeof warning.code === "string"
                       ? warning.code : "";
            if (seen.indexOf(code) >= 0)
                continue;
            seen.push(code);
            if (Dictionary.Has(StepSource.warningNotes, code))
                notes.push(Dictionary.Get(StepSource.warningNotes, code));
            else if (!unproved && Dictionary.Has(StepSource.warningChoices, code))
                unproved = "The engine " +
                           Dictionary.Get(StepSource.warningChoices, code) +
                           ", and the paper could not check it: " +
                           "the steps are not shown.";
        }
        return { notes: notes, unproved: unproved };
    }

    /* Whether the step engine's answer is the value the paper computed:
     * true, false, or null when it cannot tell (no number, a unit, a name
     * it cannot give a value).  Each free name is given a value away from
     * 0 and 1, and the two are evaluated by the paper (Engine.calculator:
     * Numeric, the calculator past it); an antiderivative
     * (the paper's answer has its constant C) may differ by a constant, so
     * it is compared at two points.  This catches a translation that sent
     * the engine another problem: its chain is consistent, and checked,
     * but it is not the paper's. */
    /* A result as the paper shows it, read back as a source: `⋅` is a
     * product, a run of superscripts (`x²`, `s⁻¹`) a power. */
    static linear(text) {
        const powers = { "⁰": "0", "¹": "1", "²": "2", "³": "3", "⁴": "4", "⁵": "5",
                         "⁶": "6", "⁷": "7", "⁸": "8", "⁹": "9", "⁻": "-" };
        let out = "";
        for (let i = 0; i < text.length; i++) {
            const c = text[i];
            if (Dictionary.Has(powers, c)) {
                let run = "";
                while (i < text.length && Dictionary.Has(powers, text[i]))
                    run += Dictionary.Get(powers, text[i++]);
                i--;
                out += "^(" + run + ")";
            } else
                out += c === "⋅" ? "*" : c;
        }
        return out;
    }

    static agrees(paperResult, engineAnswer, defined) {
        const engineText = StepSource.source(String(engineAnswer || ""));
        const paperText = StepSource.linear(Engine.lastSide(String(paperResult || "")));
        if (!engineText || !paperText)
            return null;
        let paperTree, engineTree;
        try {
            paperTree = MathAst.parse(paperText);
            engineTree = MathAst.parse(engineText);
        } catch (error) {
            return null;
        }
        const names = [];
        const known = defined || new Set();
        /* The free names are the engine's: GiAC has no units, so a name in
         * its answer is a variable or a constant of integration.  A name
         * only the paper's answer writes is a unit the paper put there (m
         * and s in `9.8 t m/s²`) when the catalog knows it, else a symbol;
         * a unit keeps its meaning, since the comparison below is a ratio
         * in which units cancel.  A name the paper defines, or one of its
         * own constants (ℊ), keeps the paper's value for it. */
        const free = (name) => !known.has(name) &&
            !Dictionary.Has(Engine.constants, name) &&
            ["e", "i", "π", "pi", "infinity", "∞"].indexOf(name) < 0;
        const engineNames = [];
        const collect = (node, into) => {
            if (!node || typeof node !== "object")
                return;
            if (node.type === "sym" && into.indexOf(node.name) < 0 &&
                free(node.name))
                into.push(node.name);
            for (const key of ["value", "arg", "sub", "left", "right"])
                collect(node[key], into);
            for (const list of [node.args, ...(node.rows || [])])
                if (list)
                    for (const item of list)
                        collect(item, into);
        };
        collect(engineTree, engineNames);
        const paperNames = [];
        collect(paperTree, paperNames);
        for (const name of engineNames)
            names.push(name);
        for (const name of paperNames)
            if (names.indexOf(name) < 0 &&
                (name === "C" || !MathAst.isUnitName(name)))
                names.push(name);
        const constant = names.indexOf("C") >= 0;
        const values = [0.731, 1.137, 0.419, 1.613, 0.257, 1.371];
        const number = (tree) => {
            const near = tree && typeof BigFloat !== "undefined"
                       ? Numeric.approximate(tree, { names: Engine.paperEngine && Engine.paperEngine.names ? Engine.paperEngine.names : null }) : NaN;
            if (Engine.finite(near))
                return near;
            const answer = Engine.calculator(MathAst.source(tree));
            /* a difference of rounded values may come back as an interval,
             * 0.0±3.1E-45: its centre is the value; a unit after the
             * number is the quantity's */
            const text = Engine.asciiMinus(String(answer.Text || ""))
                .split("±")[0].trim().split(" ")[0];
            const value = answer.Error || !text ? NaN : Number(text);
            return Engine.finite(value) ? value : NaN;
        };
        /* the two answers with each free name given a value, put in the
         * trees (a text substitution would write (0.731)², which reads
         * otherwise) */
        const put = (node, map) => {
            if (!node || typeof node !== "object")
                return node;
            if (Array.isArray(node))
                return node.map((item) => put(item, map));
            if (node.type === "sym" && map.has(node.name))
                return { type: "group", value: { type: "num", text: map.get(node.name) } };
            const out = {};
            for (const key in node)
                out[key] = put(node[key], map);
            return out;
        };
        const at = (shift) => {
            const map = new Map();
            let k = 0;
            for (const name of names)
                map.set(name, name === "C" ? "0"
                              : String(values[k++ % values.length] + shift));
            return [number(put(paperTree, map)), number(put(engineTree, map))];
        };
        /* (P − E) / (|P| + |E|), each in SI, so a unit is in the number;
         * an antiderivative compares the change between two points */
        const [p1, e1] = at(0);
        if (!Engine.finite(p1) || !Engine.finite(e1))
            return null;
        let ratio;
        if (!constant) {
            if (p1 === 0 && e1 === 0)
                return true;
            ratio = (p1 - e1) / (Math.abs(p1) + Math.abs(e1));
        } else {
            const [p2, e2] = at(0.5);
            if (!Engine.finite(p2) || !Engine.finite(e2))
                return null;
            const scale = Math.abs(p1) + Math.abs(e1) + Math.abs(p2) + Math.abs(e2);
            ratio = scale === 0 ? 0 : ((p1 - e1) - (p2 - e2)) / scale;
        }
        if (!Engine.finite(ratio))
            return null;
        return Math.abs(ratio) <= 1e-8;
    }

    /* The paper's source as the step engine takes it, or null when GiAC would
     * read a call as something the paper does not mean.
     *
     * The paper writes its calculus the way Qalculate did, with the variable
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
                          arcsin: "asin", arccos: "acos",
                          /* the special functions by GiAC's names */
                          gamma: "Gamma", digamma: "Psi", lambertw: "LambertW" };
        let refused = false;
        const walk = (node) => {
            if (!node || typeof node !== "object")
                return;
            /* the paper writes a product by juxtaposition, `x^2 sin(x)`;
             * GiAC binds that tighter than a power and read x^(2 sin(x)),
             * so every product goes to it with its sign */
            if (node.type === "binary" && node.op === "*" && node.implicit)
                node.implicit = false;
            if (node.type === "call") {
                const name = node.name;
                if (name === "dsolve" || name === "diffeq" || name === "orthogonal" ||
                    name === "assuming" || StepSource.paperOperations.has(name))
                    refused = true;
                if (Dictionary.Has(renames, name))
                    node.name = Dictionary.Get(renames, name);
                const args = node.args || [];
                /* GiAC's root(n, x) is x^(1/n), the paper's root(x, n) its
                 * real n-th root, surd; log(x, b) is the logarithm in base
                 * b, which GiAC reads as a sequence */
                if (node.name === "root" && args.length === 2)
                    node.name = "surd";
                else if (node.name === "log" && args.length === 2) {
                    const ln = (arg) => ({ type: "call", name: "ln", args: [arg] });
                    const quotient = { type: "binary", op: "/",
                                       left: ln(args[0]), right: ln(args[1]) };
                    delete node.name;
                    delete node.args;
                    node.type = "group";
                    node.value = quotient;
                }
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
            return { names: [], error: "", place: "" };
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
                else if (node.name === "implicitdiff" && args.length >= 3) {
                    if (args[1] && args[1].type === "sym")
                        variables.add(args[1].name);
                    if (args[2] && args[2].type === "sym")
                        variables.add(args[2].name);
                    at = -1;
                } else if (node.name === "limit" && args.length >= 3 &&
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
                /* a unit after a number: 5 N, and sum(…) * 1 m, whose product
                 * ends in the number the unit follows */
                const number = (n) => n && (n.type === "num" ||
                    (n.type === "binary" && n.op === "*" && number(n.right)));
                if (node.op === "*" && number(node.left) &&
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
            return { names: [], error: "", place: "" };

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
        let error = "", place = "";
        const check = (node) => {
            if (!node || typeof node !== "object" || error)
                return;
            if (node.type === "call") {
                if (!StepSource.calculusNames.has(node.name)) {
                    if (has(node)) {
                        error = "function";
                        place = node.name + "()";
                    }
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
                        if (node.name === "integrate")
                            place = "definite integral's limits";
                        else if (node.name === "limit")
                            place = "limit's point";
                        else if (node.name === "sum")
                            place = "sum's bounds";
                        else if (node.name === "product")
                            place = "product's bounds";
                        else if (node.name === "diff")
                            place = "derivative's order or point";
                        else if (node.name === "taylor")
                            place = "Taylor polynomial's point or degree";
                        else
                            place = "variables or bounds";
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
        return { names: Array.from(units), error: error, place: place };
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
        const variables = [];
        const find = (node) => {
            if (!node || typeof node !== "object" || variables.length)
                return;
            if (node.type === "call" && StepSource.calculusNames.has(node.name)) {
                const args = node.args || [];
                if (node.name === "implicitdiff" && args.length >= 3 &&
                    args[1] && args[1].type === "sym" &&
                    args[2] && args[2].type === "sym") {
                    variables.push(args[1].name, args[2].name);
                    return;
                }
                if (args[1] && args[1].type === "sym") {
                    variables.push(args[1].name);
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
        if (!variables.length)
            return [];
        const names = [];
        const add = (name) => {
            if (StepSource.constantNames.has(name) || variables.indexOf(name) >= 0 ||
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

    /* The formula card an operation shows before its steps, if it has one:
     * the rule or relation a student reaches for, apart from the chain of
     * steps.  The card is text, so it is not sent to MathAst/GiAC. */
    static formulaCard(source) {
        let ast;
        try {
            ast = MathAst.parse(String(source || ""));
        } catch (error) {
            return null;
        }
        const top = ast.type === "eval" ? ast.value : ast;
        if (!top || top.type !== "call")
            return null;
        const args = top.args || [];
        const names = (node) => {
            if (!node)
                return null;
            if (node.type === "sym")
                return [node.name];
            if (node.type !== "matrix")
                return null;
            const items = node.rows.length === 1 ? node.rows[0]
                        : node.rows.every((r) => r.length === 1) ? node.rows.map((r) => r[0])
                        : null;
            return items && items.every((item) => item.type === "sym")
                 ? items.map((item) => item.name) : null;
        };
        if (top.name === "implicitdiff") {
            const x = args[1] && args[1].type === "sym" ? args[1].name : "x";
            const y = args[2] && args[2].type === "sym" ? args[2].name : "y";
            return {
                operation: "implicitdiff",
                title: "Implicit differentiation",
                formula: "If F(" + x + ", " + y + ") = 0, then d" + y + "/d" + x +
                         " = −(∂F/∂" + x + ") ∕ (∂F/∂" + y + ")"
            };
        }
        if (top.name === "dirderiv" || top.name === "dirv" ||
            top.name === "dirq" || top.name === "dirr" ||
            top.name === "dirdg") {
            let formula;
            if (top.name === "dirderiv" || top.name === "dirv")
                formula = "D_u f(P) = ∇f(P) · u, with u = v ∕ |v|";
            else if (top.name === "dirq")
                formula = "D_u f(P) = ∇f(P) · (Q − P) ∕ |Q − P|";
            else if (top.name === "dirr")
                formula = "u = [cos θ, sin θ];  D_u f(P) = f_x cos θ + f_y sin θ";
            else
                formula = "θ = deg ⋅ π ∕ 180;  D_u f(P) = f_x cos θ + f_y sin θ";
            return { operation: top.name, title: "Directional derivative",
                     formula: formula };
        }
        const tangentName = top.name === "tangentplane" || top.name === "tplane" ||
                            top.name === "tplanei";
        if (tangentName) {
            const vsList = names(args.length >= 3 ? args[1] : null);
            const implicit = top.name === "tplanei" ||
                             (top.name === "tangentplane" &&
                              ((vsList && vsList.length === 3) ||
                               (args[0] && args[0].type === "binary" && args[0].op === "=")));
            if (!implicit) {
                const vs = vsList || ["x", "y"];
                const x = vs[0] || "x", y = vs[1] || "y";
                return {
                    operation: top.name,
                    title: "Tangent plane",
                    formula: "z = f(a, b) + f_" + x + "(a, b)(" + x + " − a) + f_" +
                             y + "(a, b)(" + y + " − b)"
                };
            }
            const vs = vsList || ["x", "y", "z"];
            const x = vs[0] || "x", y = vs[1] || "y", z = vs[2] || "z";
            return {
                operation: top.name,
                title: "Tangent plane",
                formula: "F_" + x + "(a, b, c)(" + x + " − a) + F_" + y +
                         "(a, b, c)(" + y + " − b) + F_" + z + "(a, b, c)(" +
                         z + " − c) = 0"
            };
        }
        return null;
    }

    /* A formula wrapped in `assuming(a != 0, …)` (or several conditions,
     * `assuming(a > 0, b != 0, …)`, or nested wrappers): the conditions are
     * the parameter relations a person states for Show steps, and the source
     * is the formula inside them.  Each condition is a comparison (`>`, `<`,
     * `>=`, `<=`, `!=`, `=`) of numbers, parameters and arithmetic; a call
     * or another relation in it is refused.  `error` says why when the
     * wrapper is malformed. */
    static assumptions(source) {
        const out = { source: typeof source === "string" ? source.trim() : "",
                      conditions: [], error: "" };
        if (typeof source !== "string" || !source.trim() ||
            source.indexOf("assuming") < 0)
            return out;
        let ast;
        try {
            ast = MathAst.parse(source);
        } catch (error) {
            return out;
        }
        let found = false;
        while (ast && ast.type === "call" && ast.name === "assuming") {
            found = true;
            const args = ast.args || [];
            if (args.length < 2) {
                out.error = "assuming needs a condition and a formula.";
                return out;
            }
            for (let i = 0; i < args.length - 1; i++) {
                const names = StepSource.conditionNames(args[i]);
                if (names === null) {
                    out.error = "an assumption is a comparison such as a > 0 " +
                                "or a != 0, before the formula.";
                    return out;
                }
                if (!names.length) {
                    out.error = "an assumption needs a parameter, as in a != 0.";
                    return out;
                }
                out.conditions.push(MathAst.source(args[i]));
            }
            ast = args[args.length - 1];
        }
        if (StepSource.callsInside(ast, "assuming")) {
            out.error = "assuming wraps a whole formula, not part of one.";
            return out;
        }
        if (found)
            out.source = MathAst.source(ast);
        return out;
    }

    /* The parameter names of a condition, or null when the node is not a
     * comparison of arithmetic on parameters and numbers. */
    static conditionNames(node) {
        if (!node || typeof node !== "object" || node.type !== "binary" ||
            [">", "<", ">=", "<=", "!=", "="].indexOf(node.op) < 0)
            return null;
        const names = [];
        const operand = (n) => {
            if (!n || typeof n !== "object")
                return false;
            if (n.type === "num")
                return true;
            if (n.type === "sym") {
                if (!StepSource.constantNames.has(n.name) &&
                    ["e", "i"].indexOf(n.name) < 0 && names.indexOf(n.name) < 0)
                    names.push(n.name);
                return true;
            }
            if (n.type === "group" || n.type === "eval")
                return operand(n.value);
            if (n.type === "unary")
                return operand(n.arg);
            if (n.type === "binary")
                return ["+", "-", "−", "*", "·", "×", "/", "÷", "^"].indexOf(n.op) >= 0 &&
                       operand(n.left) && operand(n.right);
            return false;
        };
        if (!operand(node.left) || !operand(node.right))
            return null;
        return names;
    }

    /* Whether a call named `name` appears anywhere in the tree. */
    static callsInside(node, name) {
        let found = false;
        const walk = (n) => {
            if (!n || typeof n !== "object" || found)
                return;
            if (n.type === "call" && n.name === name) {
                found = true;
                return;
            }
            for (const key of ["value", "arg", "sub", "left", "right"])
                walk(n[key]);
            for (const list of [n.args, ...(n.rows || [])])
                if (list)
                    for (const item of list)
                        walk(item);
        };
        walk(node);
        return found;
    }

    /* The required condition parameters that no stated assumption names, so
     * `assuming(a != 0, …)` satisfies a condition on a. */
    static missingConditions(conditions, assumptions) {
        const stated = [];
        for (const text of assumptions || []) {
            let ast = null;
            try {
                ast = MathAst.parse(text);
            } catch (error) {
                ast = null;
            }
            const names = ast ? StepSource.conditionNames(ast) : null;
            if (names)
                for (const name of names)
                    if (stated.indexOf(name) < 0)
                        stated.push(name);
        }
        return (conditions || []).filter((name) => stated.indexOf(name) < 0);
    }

    /* A condition as GiAC's assume(...) takes it: the paper's π and ∞ by
     * their ASCII names, the rest MathAst's source. */
    static conditionEngine(text) {
        return String(text || "").split("π").join("pi").split("∞").join("infinity")
            .split("≠").join("!=").split("≤").join("<=").split("≥").join(">=");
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
/* GiAC's names of the special functions the paper writes otherwise. */
StepSource.giacFunctions = { Gamma: "gamma", Zeta: "zeta", Psi: "digamma",
                             LambertW: "lambertw" };
StepSource.calculusNames = new Set(["diff", "integrate", "limit", "sum",
                                    "product", "taylor", "series", "solve",
                                    "implicitdiff"]);
StepSource.paperOperations = new Set(["dirderiv", "tangentplane",
                                      "dirv", "dirq", "dirr", "dirdg",
                                      "tplane", "tplanei"]);
StepSource.constantNames = new Set(["pi", "π", "e", "i", "infinity", "∞"]);

/* giac-flow's warning codes (its README lists them).  A note is a condition
 * a right answer holds under; a choice is what the engine did not prove, said
 * as "The engine ...".  The dialog draws each on one line. */
StepSource.warningNotes = {
    "constant-sign": "The antiderivative holds on each interval where the " +
                     "argument of abs or sign keeps its sign.",
    "discontinuity": "The antiderivative holds on each interval between " +
                     "the points where the integrand is undefined.",
    "assumption": "The engine assumed a condition to reach this answer."
};
StepSource.warningChoices = {
    "root-choice": "chose a root at sample values",
    "root-sign": "chose a root's sign at sample values",
    "unchecked-solutions": "did not check every solution",
    "approximate": "went through floating point"
};
