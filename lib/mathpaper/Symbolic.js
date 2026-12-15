/*
 * Symbolic -- an `=` region's calculus worked out by GiAC and checked here.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 *
 * GiAC (the optional `giacflow` library: a giac-flow server per call) does the
 * algebra; nothing it answers is shown before it is checked with numbers
 * (decision 6 of the plan): a derivative against a difference quotient, a
 * definite integral against a quadrature, an antiderivative by its
 * derivative, a limit by approaching it, a sum by its partial sums, a
 * factorisation or an expansion at sample points, a root by substitution.  An
 * answer that does not check is not this module's: the caller goes on as
 * before.
 *
 * The paper's names and functions are written out first, so GiAC sees only
 * numbers, its variables and the paper's units -- and those as nonzero
 * constant factors with safe names (decision 7), put back afterwards.  An
 * answer with no free name is a number, which `Numeric` writes with every
 * digit right (`=` is a decimal, decision 12); one with a free name is drawn
 * from its tree (decision 10).
 */
"use strict";

export class Symbolic {

    /* Whether GiAC is there to ask. */
    static get Available() {
        return typeof GiacFlow !== "undefined" && GiacFlow.Available;
    }

    /* Whether the formula asks for something only a computer algebra system
     * answers. */
    static wants(node) {
        let found = false;
        Symbolic.walk(node, (n) => {
            if (n.type === "call" && Symbolic.operations.has(n.name))
                found = true;
        });
        return found;
    }

    /* The answer to an `=` region's formula, `expression` (its linear source
     * with no `=`), or null when it is not this module's: no GiAC, a call it
     * does not check, a unit out of reach, a refusal or an answer that does
     * not check.  `engine` has the paper's names (`engine.names`); `options`
     * the region's format.  The answer is Engine.evaluate's shape. */
    static answer(expression, engine, options, exact) {
        const refuse = (why, failure) => {
            Symbolic.why = why;
            Symbolic.failure = failure || "";
            return null;
        };
        Symbolic.failure = "";
        if (!Symbolic.Available)
            return refuse("→ needs GiAC, the giacflow library, which is not available");
        let ast;
        try {
            ast = MathAst.parse(StepSource.expanded(expression));
        } catch (error) {
            return refuse(String(error.message || error));
        }
        Symbolic.ordered(ast);
        const topCall = ast.type === "eval" ? ast.value : ast;
        if (topCall && topCall.type === "call" && Symbolic.calculus3.has(topCall.name))
            return Symbolic.calculus3Answer(ast, engine, options, exact);
        if (!exact && !Symbolic.wants(ast))
            return null;
        if (Symbolic.vectorial(ast))
            return Symbolic.vectorAnswer(ast, engine, options, exact);
        if (Symbolic.unchecked(ast))
            return refuse("this calculus is not worked out symbolically yet");
        const names = engine && engine.names ? engine.names : new Map();
        try {
            /* a definition's parameters are its own, not the paper's names */
            ast = Symbolic.inline(ast, names, new Set(options && options.keep || []), 0);
        } catch (error) {
            return refuse("the paper's names are nested too deep");
        }
        /* limits of two dimensions, or on a temperature scale (decision
         * 25), are the region's error, not another engine's question */
        ast = Symbolic.unitLimits(ast);
        const source = MathAst.source(ast);
        const defined = new Set(names.keys());
        const units = StepSource.unitNames(source, defined);
        /* outside calculus, `→` keeps units as the symbols they are; a unit
         * in a solve is a constant factor its roots are checked with (the
         * step engine's refusal of one is the steps' own) */
        if (units.error && !(exact && units.error === "operation") && units.error !== "solve")
            return refuse(Symbolic.unitRefusal(units.error));
        const renamed = units.names.length ? StepSource.renameUnits(source, units.names)
                                           : { text: source, safe: new Map() };
        const engineText = StepSource.engine(renamed.text);
        if (engineText === null)
            return refuse("the paper works this one out itself, not GiAC");
        /* the paper's ∞ is GiAC's inf, +∞: its `infinity` has no sign, and
         * an integral to it is undef */
        const giac = new Regex(/\binfinity\b/).Replace(engineText, "inf");
        const question = MathAst.parse(renamed.text);
        const qTop = question.type === "eval" ? question.value : question;
        const asksSolve = qTop.type === "call" && qTop.name === "solve" &&
                          new Regex(/^solve\(/).IsMatch(giac);
        let reply, asked = giac;
        try {
            /* GiAC's solve works over the reals and can miss the complex
             * roots of a polynomial that also has real ones; csolve answers
             * both, and a fallback keeps solve where csolve is silent. */
            if (asksSolve) {
                asked = "csolve(" + giac.slice(6);
                reply = GiacFlow.call({ op: "eval", expr: asked,
                                        timeout_ms: Symbolic.timeout });
                if (!reply || !reply.ok || reply.timeout || !reply.answer) {
                    asked = giac;
                    reply = GiacFlow.call({ op: "eval", expr: asked,
                                            timeout_ms: Symbolic.timeout });
                }
            } else {
                reply = GiacFlow.call({ op: "eval", expr: giac, timeout_ms: Symbolic.timeout });
            }
        } catch (error) {
            return refuse(String(error.message || error));
        }
        if (!reply || !reply.ok || reply.timeout || !reply.answer) {
            if (reply && reply.crashed)
                return refuse("GiAC crashed while working this out", "crash");
            if (reply && reply.timeout)
                return refuse("GiAC did not finish in time", "timeout");
            return refuse("GiAC has no answer for this one");
        }
        let answer = Symbolic.read(reply.answer);
        if (!answer)
            return refuse("GiAC's answer is not one the paper reads: " + reply.answer);
        /* the calculus left as it was asked: GiAC has no closed form (an
         * antiderivative such as x^3 tan(x)^4's needs polylogarithms) */
        const left = Symbolic.leftUndone(answer);
        if (left)
            return refuse("GiAC finds no closed form for this " + left);
        /* GiAC leaves an answer as its rules wrote it, 3*m*2*t; its simplify
         * shortens some (6*m*t) and rewrites others into tangents of half
         * angles: the shorter one is shown */
        const top = question.type === "eval" ? question.value : question;
        if ((exact || Symbolic.free(answer, null).length) &&
            !(top.type === "call" && Symbolic.forms.has(top.name))) {
            try {
                const simpler = GiacFlow.call({ op: "eval", expr: "simplify(" + asked + ")",
                                                timeout_ms: Symbolic.timeout });
                const read = simpler && simpler.ok && !simpler.timeout
                           ? Symbolic.read(simpler.answer) : null;
                if (read && MathAst.source(read).length < MathAst.source(answer).length &&
                    Symbolic.checks(question, read))
                    answer = read;
            } catch (error) {
                /* the first answer stands */
            }
        }
        if (!Symbolic.checks(question, answer))
            return refuse("GiAC's answer does not check with numbers, so it is not shown");
        return Symbolic.shown(answer, renamed.safe, question, engine, options, exact);
    }

    /* An `=` region whose formula keeps names with no value -- x^2 + 2x + x,
     * Y(x) of a function the paper defines -- is that formula, GiAC's exact
     * answer checked as `→`'s is; null when every name has a value (Numeric
     * answers it) or GiAC's answer is not one the paper reads.  A name the
     * paper does not define is kept, and the region says so. */
    static formula(expression, engine, options) {
        if (!Symbolic.Available)
            return null;
        const names = engine && engine.names ? engine.names : new Map();
        let ast;
        try {
            ast = Symbolic.inline(MathAst.parse(StepSource.expanded(expression)), names, new Set(), 0);
        } catch (error) {
            return null;
        }
        const source = MathAst.source(ast);
        const units = StepSource.unitNames(source, new Set(names.keys()));
        if (units.error)
            return null;
        const free = Symbolic.free(ast, new Set(units.names));
        if (!free.length)
            return null;
        /* names as variables are written -- x, a, v_0, θ -- and not a word
         * the paper's units do not know, which may be one (2 Gy) */
        const variable = new Regex(/^[A-Za-zα-ωΑ-Ω]([_0-9][A-Za-z0-9_]*)?$/);
        if (!free.every((name) => variable.IsMatch(name)))
            return null;
        let r = null;
        try {
            r = Symbolic.answer(expression, engine, options, true);
        } catch (error) {
            return null;
        }
        if (!r)
            return null;
        const defined = engine && engine.defined ? engine.defined : new Set();
        const kept = free.filter((name) => !defined.has(name));
        if (kept.length)
            r.Warning = "not defined, kept as a symbol: " + kept.join(", ");
        return r;
    }

    /* A square system of equations, solved by GiAC: each solution a row of
     * trees in `names`' order, the paper's names put in and its units
     * constant factors, every solution checked in every equation at sample
     * values (as a root is); null when GiAC has none that checks. */
    static system(lines, names, engine) {
        if (!Symbolic.Available || lines.length !== names.length || lines.length < 2)
            return null;
        const known = engine && engine.names ? engine.names : new Map();
        const bound = new Set(names);
        let equations;
        try {
            equations = lines.map((line) => Symbolic.inline(MathAst.parse(StepSource.expanded(line)),
                                                            known, bound, 0));
        } catch (error) {
            return null;
        }
        const sources = equations.map((e) => MathAst.source(e));
        const units = StepSource.unitNames(sources.join(" + "), new Set(known.keys()));
        if (units.error && units.error !== "solve")
            return null;
        const safe = units.names.length
            ? StepSource.renameUnits("[" + sources.join(", ") + "]", units.names) : null;
        const renamed = safe ? MathAst.parse(safe.text).rows[0] : equations;
        const texts = [];
        for (const e of renamed) {
            const t = StepSource.engine(MathAst.source(e));
            if (t === null)
                return null;
            texts.push(t);
        }
        let reply;
        try {
            reply = GiacFlow.call({ op: "eval", timeout_ms: Symbolic.timeout,
                                    expr: "solve([" + texts.join(", ") + "], [" + names.join(", ") + "])" });
        } catch (error) {
            return null;
        }
        if (!reply || !reply.ok || reply.timeout || !reply.answer)
            return null;
        const strip = (t) => {
            const x = t.trim();
            return x.startsWith("list[") ? x.slice(5, -1) : x[0] === "[" ? x.slice(1, -1) : null;
        };
        const outer = strip(reply.answer);
        if (outer === null || !outer.trim())
            return null;
        const rows = [];
        for (const part of StepSource.splitTop(outer, ",")) {
            const inner = strip(part);
            if (inner === null)
                return null;
            const cells = StepSource.splitTop(inner, ",").map((c) => Symbolic.read(c));
            if (cells.length !== names.length || cells.some((c) => !c))
                return null;
            rows.push(cells);
        }
        /* each solution holds in each equation, at sample values of the
         * names left free (the units among them) */
        const sides = renamed.map((e) => e.type === "binary" && e.op === "=" ? [e.left, e.right]
                                                                            : [e, { type: "num", text: "0" }]);
        const free = new Set();
        for (const e of renamed)
            for (const n of Symbolic.free(e, null))
                if (!bound.has(n))
                    free.add(n);
        for (const row of rows) {
            let good = 0;
            for (const env of Symbolic.samples([...free], null)) {
                const check = new SymbolicCheck();
                const at = new Map(env);
                try {
                    names.forEach((n, i) => at.set(n, check.value(row[i], env)));
                } catch (error) {
                    continue;
                }
                if (names.some((n) => !Number.isFinite(at.get(n))))
                    continue;
                for (const [left, right] of sides) {
                    const l = check.value(left, at), r = check.value(right, at);
                    if (!Number.isFinite(l) || !Number.isFinite(r) || !Symbolic.close(l, r, 1e-8))
                        return null;
                }
                good++;
            }
            if (!good)
                return null;
        }
        const back = new Map();
        if (safe)
            safe.safe.forEach((value, key) => back.set(value, key));
        return rows.map((row) => row.map((cell) => Symbolic.renamed(cell, back)));
    }

    /* The directional derivative and tangent-plane calls:
     *   dirv(f, [x, y], [a, b], [u1, u2])   ∇f(P) · u/|u|
     *   dirq(f, [x, y], [a, b], [c, d])     ∇f(P) · (Q − P)/|Q − P|
     *   dirr(f, [x, y], [a, b], θ)          ∇f(P) · [cos θ, sin θ]
     *   dirdg(f, [x, y], [a, b], deg)       the same, degrees to radians
     *   tplane(f, [x, y], [a, b])           z = f(P) + ∇f(P) · (X − P)
     *   tplanei(F, [x, y, z], [a, b, c])    F_x(X − a) + F_y(Y − b) + F_z(Z − c) = 0
     * The variables may be left out (`dirv(f, [a, b], [u1, u2])`), taking
     * the free names of f in x, y, z order.  The answers are GiAC's, then
     * checked independently with numbers: a difference quotient for the
     * gradient, and the plane's value, normal and linearity at the point. */
    static calculus3Answer(ast, engine, options, exact) {
        const refuse = (why, failure) => {
            Symbolic.why = why;
            Symbolic.failure = failure || "";
            return null;
        };
        const top = ast.type === "eval" ? ast.value : ast;
        const input = top.name;
        let op = input === "dirderiv" ? "dirv" : input;
        const args = top.args || [];
        const clone = (n) => JSON.parse(JSON.stringify(n));
        const sym = (name) => ({ type: "sym", name: name });
        const num = (v) => ({ type: "num", text: String(v) });
        const call = (name, list) => ({ type: "call", name: name, args: list });
        const opn = (o, l, r) => ({ type: "binary", op: o, left: l, right: r });
        const grp = (n) => ({ type: "group", value: n });
        const mat = (items) => ({ type: "matrix", rows: [items] });
        const listOf = (node) => {
            let n = node;
            while (n && n.type === "group")
                n = n.value;
            if (!n || n.type !== "matrix")
                return null;
            if (n.rows.length === 1)
                return n.rows[0];
            if (n.rows.every((r) => r.length === 1))
                return n.rows.map((r) => r[0]);
            return null;
        };
        const matrixItems = (tree) => {
            let t = tree;
            while (t && t.type === "group")
                t = t.value;
            if (!t || t.type !== "matrix")
                return null;
            if (t.rows.length === 1)
                return t.rows[0];
            if (t.rows.every((r) => r.length === 1))
                return t.rows.map((r) => r[0]);
            return null;
        };
        const nameList = (node) => {
            const items = node && node.type === "sym" ? [node] : listOf(node);
            if (!items || !items.length || !items.every((v) => v.type === "sym"))
                return null;
            return items.map((v) => v.name);
        };
        const numeric = (node, env) => {
            try {
                const value = new SymbolicCheck().value(node, env || new Map());
                return Number.isFinite(value) ? value : NaN;
            } catch (error) {
                return NaN;
            }
        };
        const pointOf = (node, vars) => {
            const items = listOf(node);
            if (!items || items.length !== vars.length)
                return null;
            const out = new Array(vars.length).fill(null);
            let next = 0;
            for (const item of items) {
                let index = -1, value = item;
                if (item && item.type === "binary" && item.op === "=" &&
                    item.left && item.left.type === "sym") {
                    index = vars.indexOf(item.left.name);
                    value = item.right;
                } else {
                    while (next < vars.length && out[next] !== null)
                        next++;
                    index = next;
                }
                if (index < 0 || index >= vars.length || out[index] !== null)
                    return null;
                out[index] = value;
            }
            return out.every((v) => v !== null) ? out : null;
        };
        const rank = (name) => {
            const at = ["x", "y", "z", "w"].indexOf(name);
            return at < 0 ? 9 : at;
        };
        const sorted = (names) => names.slice().sort((a, b) =>
            rank(a) - rank(b) || (a < b ? -1 : a > b ? 1 : 0));
        const directional = op === "dirv" || op === "dirq" ||
                           op === "dirr" || op === "dirdg";
        const plane = op === "tplane" || op === "tplanei" || input === "tangentplane";
        if (directional) {
            if (args.length !== 3 && args.length !== 4)
                return refuse("Use " + input + "(f, P, v) or " + input +
                              "(f, [x, y], P, v): the function, point and direction.");
        } else if (args.length !== 2 && args.length !== 3) {
            return refuse("Use " + input + "(f, P) or " + input +
                          "(f, [x, y], P): the function and the point.");
        }
        const explicit = directional ? args.length === 4 : args.length === 3;
        const names = engine && engine.names ? engine.names : new Map();
        let vars;
        if (explicit) {
            vars = nameList(args[1]);
            if (!vars)
                return refuse("the variables must be a vector of names, like [x, y]");
        } else {
            vars = sorted(Symbolic.free(args[0], null).filter((name) => name !== "i"));
        }
        if (!vars.length || new Set(vars).size !== vars.length)
            return refuse("the variables must be different names");
        if (input === "tangentplane") {
            if (vars.length !== 2 && vars.length !== 3)
                return refuse("tangentplane takes two variables (z = f(x, y)) or three (F(x, y, z) = c)");
            op = vars.length === 3 ? "tplanei" : "tplane";
        }
        const expectedVars = op === "tplanei" ? 3 : (op === "tplane" || op === "dirr" ||
                                                   op === "dirdg") ? 2 : -1;
        if (expectedVars > 0 && vars.length !== expectedVars)
            return refuse(op + " takes " + expectedVars + " variables: " +
                          (expectedVars === 3 ? "[x, y, z]" : "[x, y]"));
        if (directional && (vars.length < 2 || vars.length > 3))
            return refuse(op + " takes two or three variables");
        const bound = new Set(vars);
        const inline = (node) => {
            if (!node)
                return node;
            try {
                return Symbolic.inline(node, names, bound, 0);
            } catch (error) {
                throw new Error("the paper's names are nested too deep");
            }
        };
        let fNode, pointNode, dirNode;
        try {
            fNode = inline(args[0]);
            if (op === "tplanei" && fNode.type === "binary" && fNode.op === "=")
                fNode = opn("-", fNode.left, fNode.right);
            const pIndex = explicit ? 2 : 1;
            pointNode = inline(args[pIndex]);
            dirNode = plane ? null : inline(args[pIndex + 1]);
        } catch (error) {
            return refuse(String(error.message || error));
        }
        const pointNodes = pointOf(pointNode, vars);
        if (!pointNodes)
            return refuse("the point must have one number for each variable: (" +
                          vars.join(", ") + ")");
        const pValues = pointNodes.map((v) => numeric(v));
        if (!pValues.every((v) => Number.isFinite(v)))
            return refuse("the point must be numbers");
        let dirValues = null, dirAst = null;
        if (directional) {
            if (op === "dirv") {
                const items = listOf(dirNode);
                if (!items || items.length !== vars.length)
                    return refuse("the direction must have one component for each variable: [" +
                                  vars.join(", ") + "]");
                const values = items.map((v) => numeric(v));
                if (!values.every((v) => Number.isFinite(v)))
                    return refuse("the direction must be numbers");
                dirValues = values;
                dirAst = items;
            } else if (op === "dirq") {
                const qNodes = pointOf(dirNode, vars);
                if (!qNodes)
                    return refuse("Q must have one number for each variable: (" +
                                  vars.join(", ") + ")");
                const qValues = qNodes.map((v) => numeric(v));
                if (!qValues.every((v) => Number.isFinite(v)))
                    return refuse("Q must be numbers");
                dirValues = qValues.map((v, k) => v - pValues[k]);
                dirAst = qNodes.map((v, k) => opn("-", v, pointNodes[k]));
            } else {
                const angle = numeric(dirNode);
                if (!Number.isFinite(angle))
                    return refuse("the angle must be a number");
                const radians = op === "dirdg" ? angle * Math.PI / 180 : angle;
                dirValues = [Math.cos(radians), Math.sin(radians)];
                const theta = op === "dirdg"
                    ? opn("*", dirNode, opn("/", sym("π"), num(180)))
                    : dirNode;
                dirAst = [call("cos", [theta]), call("sin", [theta])];
            }
            if (!(Math.hypot(...dirValues) > 1e-12))
                return refuse("the zero vector: no direction");
        }
        if (op === "tplanei") {
            const at = new Map();
            vars.forEach((v, k) => at.set(v, pValues[k]));
            const on = numeric(fNode, at);
            if (!Number.isFinite(on) || Math.abs(on) > 1e-6)
                return refuse("this point is not on the surface");
        }
        const giacSource = (node) => StepSource.engine(MathAst.source(node));
        const evalGiac = (node) => {
            const expr = giacSource(node);
            if (expr === null)
                return { error: "the paper works this one out itself, not GiAC" };
            let reply;
            try {
                reply = GiacFlow.call({ op: "eval", expr: expr,
                                        timeout_ms: Symbolic.timeout });
            } catch (error) {
                return { error: String(error.message || error) };
            }
            if (!reply || !reply.ok || reply.timeout || !reply.answer) {
                if (reply && reply.crashed)
                    return { error: "GiAC crashed while working this out",
                             failure: "crash" };
                if (reply && reply.timeout)
                    return { error: "GiAC did not finish in time",
                             failure: "timeout" };
                return { error: "GiAC has no answer for this one" };
            }
            const tree = Symbolic.read(reply.answer);
            if (!tree)
                return { error: "GiAC's answer is not one the paper reads: " + reply.answer };
            return { tree: tree };
        };
        const atPoint = (node) => call("subst", [node, mat(vars.map(sym)),
                                                 mat(pointNodes.map(clone))]);
        const partials = vars.map((v) => atPoint(call("diff", [clone(fNode), sym(v)])));
        const request = op === "tplane"
            ? mat([atPoint(clone(fNode))].concat(partials))
            : mat(partials);
        const computed = evalGiac(request);
        if (computed.error)
            return refuse(computed.error, computed.failure);
        const values = matrixItems(computed.tree);
        if (!values || values.length !== vars.length + (op === "tplane" ? 1 : 0))
            return refuse("GiAC's answer is not a vector of the partial derivatives");
        let answerTree;
        if (directional) {
            const terms = values.map((g, k) => opn("*", grp(g), grp(dirAst[k])));
            const numerator = terms.reduce((a, b) => opn("+", a, b));
            const squares = dirAst.map((d) => opn("^", grp(d), num(2)));
            const length2 = squares.reduce((a, b) => opn("+", a, b));
            const expression = opn("/", numerator, call("sqrt", [length2]));
            const simpler = evalGiac(call("simplify", [expression]));
            answerTree = simpler.tree || expression;
        } else if (op === "tplane") {
            const f0 = values[0];
            const terms = values.slice(1).map((g, k) => opn("*", grp(g),
                grp(opn("-", sym(vars[k]), grp(pointNodes[k])))));
            let rhs = terms.reduce((a, b) => opn("+", a, b), grp(f0));
            const expanded = evalGiac(call("expand", [rhs]));
            rhs = expanded.tree || rhs;
            answerTree = opn("=", sym("z"), rhs);
        } else {
            const left = values.map((g, k) => opn("*", grp(g), sym(vars[k])))
                               .reduce((a, b) => opn("+", a, b));
            const right = values.map((g, k) => opn("*", grp(g), grp(pointNodes[k])))
                                 .reduce((a, b) => opn("+", a, b));
            const expanded = evalGiac(mat([call("expand", [left]),
                                           call("expand", [right])]));
            let l = left, r = right;
            if (expanded.tree) {
                const pair = matrixItems(expanded.tree);
                if (pair && pair.length === 2) {
                    l = pair[0];
                    r = pair[1];
                }
            }
            answerTree = opn("=", l, r);
        }
        const params = Symbolic.free(fNode, new Set(vars)).filter((name) => name !== "i");
        const samples = params.length ? Symbolic.samples(params, null) : [new Map()];
        const close = (a, b, tolerance) => Math.abs(a - b) <=
            (tolerance || 1e-5) * Math.max(1, Math.abs(a), Math.abs(b));
        const atPointValue = (node, env, point) => {
            const at = new Map(env);
            vars.forEach((v, k) => at.set(v, point[k]));
            return new SymbolicCheck().value(node, at);
        };
        const gradientAt = (node, env, point) => vars.map((v, k) => {
            const fn = (t) => {
                const at = new Map(env);
                vars.forEach((u, i) => at.set(u, i === k ? t : point[i]));
                return new SymbolicCheck().value(node, at);
            };
            return SymbolicCheck.derivative(fn, point[k]);
        });
        let verified = false;
        try {
            if (directional) {
                const length = Math.hypot(...dirValues);
                const unit = dirValues.map((v) => v / length);
                let good = 0;
                for (const env of samples) {
                    const g = gradientAt(fNode, env, pValues);
                    const want = g.reduce((s, v, k) => s + v * unit[k], 0);
                    const got = new SymbolicCheck().value(answerTree, env);
                    if (!Number.isFinite(want) || !Number.isFinite(got) ||
                        !close(want, got, 1e-6))
                        return refuse("GiAC's answer does not check with numbers, so it is not shown");
                    good++;
                }
                verified = good > 0;
            } else if (op === "tplane") {
                const rhs = answerTree.right;
                const offsets = [];
                const first = vars.map((v, k) => (k % 2 === 0 ? 0.173 : -0.091));
                offsets.push(first);
                offsets.push(first.map((v, k) => -0.8 * v + (k === 0 ? 0.037 : -0.023)));
                let good = 0;
                for (const env of samples) {
                    const f0 = atPointValue(fNode, env, pValues);
                    const gF = gradientAt(fNode, env, pValues);
                    const r0 = atPointValue(rhs, env, pValues);
                    const gR = gradientAt(rhs, env, pValues);
                    if (!Number.isFinite(f0) || !Number.isFinite(r0) ||
                        !close(f0, r0, 1e-6))
                        return refuse("GiAC's answer does not check with numbers, so it is not shown");
                    for (let k = 0; k < vars.length; k++)
                        if (!Number.isFinite(gF[k]) || !Number.isFinite(gR[k]) ||
                            !close(gF[k], gR[k], 1e-5))
                            return refuse("GiAC's answer does not check with numbers, so it is not shown");
                    for (const delta of offsets) {
                        const point = pValues.map((v, k) => v + delta[k]);
                        const actual = atPointValue(rhs, env, point);
                        const linear = f0 + gF.reduce((s, v, k) => s + v * delta[k], 0);
                        if (!Number.isFinite(actual) || !close(actual, linear, 1e-5))
                            return refuse("GiAC's answer does not check with numbers, so it is not shown");
                    }
                    good++;
                }
                verified = good > 0;
            } else {
                const hTree = opn("-", answerTree.left, answerTree.right);
                const offsets = [];
                const first = vars.map((v, k) => (k % 2 === 0 ? 0.137 : -0.211));
                offsets.push(first);
                offsets.push(first.map((v, k) => -0.7 * v + (k === 1 ? 0.041 : -0.019)));
                let good = 0;
                for (const env of samples) {
                    const h0 = atPointValue(hTree, env, pValues);
                    if (!Number.isFinite(h0) || Math.abs(h0) > 1e-5)
                        return refuse("GiAC's answer does not check with numbers, so it is not shown");
                    const gF = gradientAt(fNode, env, pValues);
                    const gH = gradientAt(hTree, env, pValues);
                    const lenF = Math.hypot(...gF), lenH = Math.hypot(...gH);
                    if (!(lenF > 1e-9) || !(lenH > 1e-9) ||
                        !gF.every(Number.isFinite) || !gH.every(Number.isFinite))
                        return refuse("GiAC's answer does not check with numbers, so it is not shown");
                    const dot = gF.reduce((s, v, k) => s + v * gH[k], 0);
                    if (Math.abs(dot / (lenF * lenH)) < 1 - 1e-5)
                        return refuse("GiAC's answer does not check with numbers, so it is not shown");
                    for (const delta of offsets) {
                        const point = pValues.map((v, k) => v + delta[k]);
                        const actual = atPointValue(hTree, env, point);
                        const linear = gH.reduce((s, v, k) => s + v * delta[k], 0);
                        if (!Number.isFinite(actual) || !close(actual, linear, 1e-5))
                            return refuse("GiAC's answer does not check with numbers, so it is not shown");
                    }
                    good++;
                }
                verified = good > 0;
            }
        } catch (error) {
            verified = false;
        }
        if (!verified)
            return refuse("GiAC's answer does not check with numbers, so it is not shown");
        return Symbolic.shown(answerTree, new Map(), sym("q"), engine, options, exact);
    }

    /* Whether the formula has the vector calculus -- grad, div, curl,
     * jacobian, hessian, laplacian -- or the derivative or the integral of
     * a vector. */
    static vectorial(ast) {
        let found = false;
        Symbolic.walk(ast, (n) => {
            if (n.type !== "call")
                return;
            if (Symbolic.vectorCalculus.has(n.name))
                found = true;
            if ((n.name === "diff" || n.name === "integrate") && n.args && n.args[0] &&
                n.args[0].type === "matrix")
                found = true;
            /* a Taylor polynomial in several variables, written out in
             * derivatives at the point */
            if (n.name === "taylor" && n.args && n.args[1] && n.args[1].type === "matrix")
                found = true;
        });
        return found;
    }

    /* The vector calculus, component by component: the paper's names put in
     * first, a call's variables left alone (all of grad's [x, y], so x := 2
     * does not reach ∂/∂y), then written out in diff (Engine.expandCalculus)
     * and each component answered and checked on its own.  A matrix answer
     * is the matrix of the answers; a scalar one (div, laplacian, a curl in
     * the plane) is answered whole. */
    static vectorAnswer(ast, engine, options, exact) {
        const refuse = (why, failure) => {
            Symbolic.why = why;
            Symbolic.failure = failure || "";
            return null;
        };
        const names = engine && engine.names ? engine.names : new Map();
        let tree;
        try {
            tree = Symbolic.inline(ast, names, new Set(options && options.keep || []), 0);
            tree = Engine.expandCalculus(tree, engine && engine.vectors ? engine.vectors : new Map(),
                                         (name) => name, true);
        } catch (error) {
            return refuse(String(error.message || error));
        }
        tree = Symbolic.vectorProducts(tree);
        let top = tree.type === "eval" ? tree.value : tree;
        while (top.type === "group")
            top = top.value;
        /* the names are in: the components are asked with none */
        const written = { names: new Map(), vectors: new Map() };
        /* a derivative inside another call -- the arc length's
         * integrate(norm(diff(r(t), t)), …) -- worked out first, exactly:
         * GiAC answers the outer call then, and not before */
        const inner = (n, within) => {
            if (!n || typeof n !== "object")
                return n;
            if (Array.isArray(n))
                return n.map((item) => inner(item, within));
            const calculus = n.type === "call" && (n.name === "diff" || n.name === "integrate");
            const copy = {};
            for (const key in n)
                copy[key] = n[key] && typeof n[key] === "object" ? inner(n[key], within || calculus)
                                                                 : n[key];
            if (!calculus || !within)
                return copy;
            const r = Symbolic.answer(MathAst.source(copy), written,
                                      { noConstant: true, format: null }, true);
            return r && r.Tree ? { type: "group", value: r.Tree } : copy;
        };
        top = inner(top, false);
        const one = (n) => {
            const r = Symbolic.answer(MathAst.source(n), written, options, exact);
            if (!r && !Symbolic.why)
                Symbolic.why = "a component is not one GiAC works out";
            return r;
        };
        if (top.type !== "matrix") {
            if (Symbolic.vectorial(top))
                return refuse("this vector calculus is not worked out symbolically yet");
            return one(top);
        }
        const rows = [], texts = [];
        let approximate = false, formatted = false;
        for (const row of top.rows) {
            const cells = [], spelled = [];
            for (const cell of row) {
                Symbolic.why = "";
                Symbolic.failure = "";
                const r = one(cell);
                if (!r)
                    return null;
                cells.push(r.Tree || MathAst.parse(r.Text));
                spelled.push(r.Text);
                approximate = approximate || !!r.Approximate;
                formatted = formatted || !!r.Formatted;
            }
            rows.push(cells);
            texts.push(spelled.join("  "));
        }
        return Symbolic.result("[" + texts.join("; ") + "]", { type: "matrix", rows: rows },
                               approximate, formatted);
    }

    /* A definite integral or a limit whose limits carry a unit, as one in a
     * number: x = s U, U the limits' SI unit, so
     *   integrate(f, a, b, x) = U · integrate(f(s U), a/U, b/U, s)
     *   limit(f, a, x)        = limit(f(s U), a/U, s)
     * with a/U a number (Numeric's, the names already in) and U a constant
     * factor, as any unit in calculus is (decision 7).  Limits of two
     * dimensions, or on a temperature scale (decision 25: °C takes a
     * difference and `to`, nothing else), throw: the region's error. */
    static unitLimits(node) {
        if (!node || typeof node !== "object")
            return node;
        if (Array.isArray(node))
            return node.map(Symbolic.unitLimits);
        const copy = {};
        for (const key in node)
            copy[key] = node[key] && typeof node[key] === "object"
                      ? Symbolic.unitLimits(node[key]) : node[key];
        const a = copy.args || [];
        const integral = copy.type === "call" && copy.name === "integrate" && a.length === 4;
        const limit = copy.type === "call" && copy.name === "limit" && a.length === 3;
        if (!integral && !limit)
            return copy;
        const variable = a[integral ? 3 : 2];
        if (!variable || variable.type !== "sym")
            return copy;
        const ends = integral ? [a[1], a[2]] : [a[1]];
        const values = [];
        for (const end of ends) {
            try {
                values.push(Numeric.evaluate(end, { digits: 30 }));
            } catch (error) {
                return copy;
            }
        }
        const plain = (r) => r.dims.every((d) => d === 0);
        const dimensioned = values.filter((r) => !plain(r));
        if (!dimensioned.length)
            return copy;
        const dims = dimensioned[0].dims;
        for (const r of values) {
            if (plain(r) ? !r.si.lo.Equals(new BigFloat(0)) || !r.si.exact
                         : !Units.sameDims(r.dims, dims))
                throw new Error("the limits have different units: " +
                                Units.dimsText(r.dims) + " and " + Units.dimsText(dims));
        }
        for (const end of ends)
            if (new Regex(/[°℃℉]/).IsMatch(MathAst.source(end)))
                throw new Error("a limit on a temperature scale: °C and °F take a difference " +
                                "or `to`, so write the limits in K");
        const base = Units.convert(new Quantity(1, dims, null), "base").unit;
        /* written after a 1, as a unit is: 1 m, 1 kg*m/s^2 */
        const unit = MathAst.parse("1 " + base);
        const number = (r) => {
            let text = r.si.lo.ToText(30);
            if (text.indexOf(".") >= 0 && text.indexOf("e") < 0 && text.indexOf("E") < 0)
                text = new Regex(/\.?0+$/).Replace(text, "");
            return MathAst.parse(text);
        };
        const group = (n) => ({ type: "group", value: n });
        const scaled = group({ type: "binary", op: "*", left: { type: "sym", name: variable.name },
                               right: group(JSON.parse(JSON.stringify(unit))) });
        const put = (n) => {
            if (!n || typeof n !== "object")
                return n;
            if (Array.isArray(n))
                return n.map(put);
            if (n.type === "sym" && n.name === variable.name)
                return JSON.parse(JSON.stringify(scaled));
            const out = {};
            for (const key in n)
                out[key] = n[key] && typeof n[key] === "object" ? put(n[key]) : n[key];
            return out;
        };
        const args = [put(a[0])].concat(values.map(number), [variable]);
        const call = { type: "call", name: copy.name, args: args };
        if (limit)
            return call;
        return { type: "binary", op: "*", left: group(unit), right: call };
    }

    /* norm, dot and cross of written vectors, in their components: |∇f|
     * and ∇f · u are formulas GiAC answers. */
    static vectorProducts(node) {
        if (!node || typeof node !== "object")
            return node;
        if (Array.isArray(node))
            return node.map(Symbolic.vectorProducts);
        const copy = {};
        for (const key in node)
            copy[key] = node[key] && typeof node[key] === "object"
                      ? Symbolic.vectorProducts(node[key]) : node[key];
        if (copy.type !== "call")
            return copy;
        const items = (n) => {
            while (n && n.type === "group")
                n = n.value;
            if (!n || n.type !== "matrix")
                return null;
            if (n.rows.length === 1)
                return n.rows[0];
            return n.rows.every((r) => r.length === 1) ? n.rows.map((r) => r[0]) : null;
        };
        const op = (o, a, b) => ({ type: "binary", op: o, left: a, right: b });
        const group = (n) => ({ type: "group", value: n });
        const sum = (terms) => group(terms.reduce((a, b) => op("+", a, b)));
        const a = copy.args || [];
        if (copy.name === "norm" && a.length === 1 && items(a[0]))
            return { type: "call", name: "sqrt",
                     args: [sum(items(a[0]).map((c) => op("^", group(c), { type: "num", text: "2" })))] };
        if (copy.name === "dot" && a.length === 2 && items(a[0]) && items(a[1]) &&
            items(a[0]).length === items(a[1]).length) {
            const u = items(a[0]), v = items(a[1]);
            return sum(u.map((c, k) => op("*", group(c), group(v[k]))));
        }
        if (copy.name === "cross" && a.length === 2 && items(a[0]) && items(a[1]) &&
            items(a[0]).length === 3 && items(a[1]).length === 3) {
            const [u1, u2, u3] = items(a[0]), [v1, v2, v3] = items(a[1]);
            const m = (p, q, r, s) => op("-", op("*", group(p), group(q)), op("*", group(r), group(s)));
            return { type: "matrix", rows: [[m(u2, v3, u3, v2), m(u3, v1, u1, v3), m(u1, v2, u2, v1)]] };
        }
        return copy;
    }

    /* `dsolve(equation, [y(x0), y'(x0), …], x0)` -- one equation in one
     * function, of any order -- by GiAC's desolve, checked in the equation
     * and at the initial values; null when GiAC has no single answer that
     * checks (a system, an implicit or a two-branch solution), and the paper's
     * own solver (OdeSolve) is asked.  The answer is Engine.evaluate's shape,
     * its constants C1, C2, …. */
    static dsolve(expression, engine, options) {
        if (!Symbolic.Available)
            return null;
        let node;
        try {
            node = MathAst.parse(expression);
        } catch (error) {
            return null;
        }
        if (!node || node.type !== "call" || node.name !== "dsolve" || !node.args.length ||
            node.args[0].type === "matrix" || node.args.length === 2 || node.args.length > 3)
            return null;
        const names = engine && engine.names ? engine.names : new Map();
        /* y, x and the order, from the diff calls */
        let y = null, x = null, order = 0, bad = false;
        Symbolic.walk(node.args[0], (n) => {
            if (n.type !== "call" || n.name !== "diff")
                return;
            const a = n.args || [];
            if (!a[0] || a[0].type !== "sym" || !a[1] || a[1].type !== "sym") {
                bad = true;
                return;
            }
            if (y && (y !== a[0].name || x !== a[1].name))
                bad = true;
            y = a[0].name;
            x = a[1].name;
            const k = a[2] ? Number(a[2].text) : 1;
            if (!Number.isInteger(k) || k < 1 || k > 6)
                bad = true;
            order = Math.max(order, k);
        });
        if (bad || !y)
            return null;
        /* the paper's names written out, y and x left as they are */
        let eq;
        try {
            eq = Symbolic.inline(node.args[0], names, new Set([y, x]), 0);
        } catch (error) {
            return null;
        }
        const units = StepSource.unitNames(MathAst.source(eq), new Set(names.keys()));
        if (units.names.length)
            return null;
        /* GiAC's spelling: y is y(x) */
        const asFunction = (n) => {
            if (!n || typeof n !== "object")
                return n;
            if (Array.isArray(n))
                return n.map(asFunction);
            if (n.type === "call" && n.name === "diff" && n.args[0] && n.args[0].type === "sym" &&
                n.args[0].name === y)
                return { type: "call", name: "diff",
                         args: [{ type: "call", name: y, args: [{ type: "sym", name: x }] }]
                               .concat(n.args.slice(1)) };
            if (n.type === "sym" && n.name === y)
                return { type: "call", name: y, args: [{ type: "sym", name: x }] };
            const copy = {};
            for (const key in n)
                copy[key] = asFunction(n[key]);
            return copy;
        };
        const giacOf = (n) => StepSource.engine(MathAst.source(n));
        const equation = giacOf(asFunction(eq));
        if (equation === null)
            return null;
        const conditions = [];
        let values = [], x0 = null;
        if (node.args.length === 3) {
            const v = node.args[1];
            values = v.type === "matrix" ? (v.rows.length === 1 ? v.rows[0] : v.rows.map((r) => r[0]))
                                         : [v];
            if (values.length !== order)
                return null;   /* OdeSolve says how many it takes */
            x0 = node.args[2];
            for (let k = 0; k < order; k++) {
                const at = giacOf(x0), value = giacOf(Symbolic.inline(values[k], names, new Set(), 0));
                if (at === null || value === null)
                    return null;
                conditions.push(y + "'".repeat(k) + "(" + at + ")=" + value);
            }
        }
        const request = "desolve(" + (conditions.length ? "[" + [equation].concat(conditions).join(",") + "]"
                                                        : equation) +
                        "," + y + "(" + x + "))";
        let reply;
        try {
            reply = GiacFlow.call({ op: "eval", expr: request, timeout_ms: Symbolic.timeout });
        } catch (error) {
            return null;
        }
        if (!reply || !reply.ok || reply.timeout || !reply.answer)
            return null;
        /* a floor of x, which GiAC adds with an `approximate` warning (y'' + y
         * = sec x), is a constant by intervals: right, and worse than the
         * paper's own solver writes it */
        if (reply.warnings.some((w) => w.code === "approximate") ||
            reply.answer.indexOf("floor(") >= 0)
            return null;
        let answer = Symbolic.read(reply.answer.split("c_").join("btaconstant"));
        if (!answer)
            return null;
        /* one solution, not a list of branches */
        if (answer.type === "matrix") {
            const cells = [].concat(...answer.rows);
            if (cells.length !== 1)
                return null;
            answer = cells[0];
        }
        /* c_0, c_1, … are C1, C2, … */
        const constants = new Map();
        Symbolic.walk(answer, (n) => {
            const m = n.type === "sym" ? new Regex(/^btaconstant([0-9]+)$/).Match(n.name) : null;
            if (m)
                constants.set(n.name, "C" + (Number(m.Group(1)) + 1));
        });
        answer = Symbolic.renamed(answer, constants);
        if (Symbolic.mixed(answer, [...constants.values()]))
            return null;
        if (!Symbolic.solves(eq, y, x, order, answer, values, x0))
            return null;
        /* GiAC leaves an initial value's arithmetic in (√2 √(−x + 2(1/2)²));
         * its simplify, when shorter and a solution too */
        try {
            const again = GiacFlow.call({ op: "eval", timeout_ms: Symbolic.timeout,
                                          expr: "simplify(" + StepSource.engine(MathAst.source(answer)) + ")" });
            const simpler = again && again.ok && !again.timeout ? Symbolic.read(again.answer) : null;
            if (simpler && MathAst.source(simpler).length < MathAst.source(answer).length &&
                !Symbolic.mixed(simpler, [...constants.values()]) &&
                Symbolic.solves(eq, y, x, order, simpler, values, x0))
                answer = simpler;
        } catch (error) {
            /* the first answer stands */
        }
        Symbolic.answeredOdes = (Symbolic.answeredOdes || 0) + 1;
        return Symbolic.result(Symbolic.text(answer), answer, false, false);
    }

    /* The roots of an equation in one variable, as trees, each checked in
     * the equation at sample values of the other names; [] for no real root,
     * null when GiAC is absent or cannot solve it.  The equation is plain
     * arithmetic with no paper names, as a plot's inequality is. */
    static solveRoots(equation, variable, engine) {
        if (!Symbolic.Available)
            return null;
        let ast;
        try {
            ast = MathAst.parse(StepSource.expanded(String(equation)));
        } catch (error) {
            return null;
        }
        if (ast.type === "eval")
            ast = ast.value;
        const top = { type: "call", name: "solve",
                      args: [ast, { type: "sym", name: variable }] };
        const giac = StepSource.engine(MathAst.source(ast));
        if (giac === null)
            return null;
        let reply;
        try {
            reply = GiacFlow.call({ op: "eval", timeout_ms: Symbolic.timeout,
                                    expr: "solve(" + giac + ", " + variable + ")" });
        } catch (error) {
            return null;
        }
        if (!reply || !reply.ok || reply.timeout || !reply.answer)
            return null;
        let answer = Symbolic.read(reply.answer);
        if (!answer)
            return null;
        if (answer.type !== "matrix")
            answer = { type: "matrix", rows: [[answer]] };
        const roots = [];
        for (const row of answer.rows)
            for (const cell of row)
                roots.push(cell);
        if (!roots.length)
            return [];
        const free = Symbolic.free(ast, null).filter((name) => name !== variable);
        const samples = Symbolic.samples(free, null);
        const good = [];
        for (const root of roots)
            if (Symbolic.checkRoots(top, { type: "matrix", rows: [[root]] }, samples))
                good.push(root);
        return good.length ? good : null;
    }

    /* Whether a constant appears in more than one term of a sum: GiAC
     * writes a general solution in its initial values, (C1 + C2 + C3 + C4)/4
     * e^x − …, where the paper's solver gives each function its own. */
    static mixed(answer, constants) {
        const terms = [];
        const split = (n) => {
            if (n && n.type === "binary" && (n.op === "+" || n.op === "-")) {
                split(n.left);
                split(n.right);
            } else {
                terms.push(n);
            }
        };
        split(answer.type === "group" ? answer.value : answer);
        for (const c of constants) {
            let count = 0;
            for (const term of terms)
                if (Symbolic.free(term, null).indexOf(c) >= 0)
                    count++;
            if (count > 1)
                return true;
        }
        return false;
    }

    /* Whether `answer` (a formula in x) solves `eq` and takes the initial
     * values: GiAC writes its derivatives, then both sides and each value are
     * compared with numbers at sample points, the constants and the free
     * names sampled too. */
    static solves(eq, y, x, order, answer, values, x0) {
        const source = MathAst.source(answer);
        const sides = eq.type === "binary" && eq.op === "=" ? [eq.left, eq.right]
                                                            : [eq, { type: "num", text: "0" }];
        /* y and each diff(y, x, k) put as the answer and GiAC's derivative of it */
        const derivative = new Map();
        const derived = (k) => {
            if (!derivative.has(k)) {
                const reply = GiacFlow.call({ op: "eval", timeout_ms: Symbolic.timeout,
                                              expr: StepSource.engine("diff(" + source + ", " + x +
                                                                      ", " + k + ")") });
                const tree = reply && reply.ok && !reply.timeout ? Symbolic.read(reply.answer) : null;
                if (!tree)
                    throw new Error("no derivative");
                derivative.set(k, tree);
            }
            return derivative.get(k);
        };
        const put = (n) => {
            if (!n || typeof n !== "object")
                return n;
            if (Array.isArray(n))
                return n.map(put);
            if (n.type === "call" && n.name === "diff" && n.args[0] && n.args[0].type === "sym" &&
                n.args[0].name === y)
                return { type: "group", value: derived(n.args[2] ? Number(n.args[2].text) : 1) };
            if (n.type === "sym" && n.name === y)
                return { type: "group", value: answer };
            const copy = {};
            for (const key in n)
                copy[key] = put(n[key]);
            return copy;
        };
        let left, right;
        try {
            left = put(sides[0]);
            right = put(sides[1]);
        } catch (error) {
            return false;
        }
        const free = Symbolic.free(answer, null).filter((n) => n !== x);
        for (const name of Symbolic.free(eq, null))
            if (name !== x && name !== y && free.indexOf(name) < 0)
                free.push(name);
        const envs = Symbolic.samples(free);
        let good = 0;
        for (const env of envs)
            for (const at of [0.3713, 0.8291, 1.4137, 2.2219]) {
                const point = new Map(env);
                point.set(x, at);
                let a, b;
                try {
                    a = new SymbolicCheck().value(left, point);
                    b = new SymbolicCheck().value(right, point);
                } catch (error) {
                    continue;
                }
                if (!Number.isFinite(a) || !Number.isFinite(b))
                    continue;
                if (!Symbolic.close(a, b, 1e-7))
                    return false;
                good++;
            }
        if (good < 2)
            return false;
        if (!values.length)
            return true;
        /* the initial values */
        const env = new Map();
        try {
            const check = new SymbolicCheck();
            env.set(x, check.value(x0, new Map()));
            for (let k = 0; k < values.length; k++) {
                const tree = k === 0 ? answer : derived(k);
                const got = check.value(tree, env), want = check.value(values[k], new Map());
                if (!Number.isFinite(got) || !Symbolic.close(got, want, 1e-9))
                    return false;
            }
        } catch (error) {
            return false;
        }
        return true;
    }

    /* Why a unit keeps a formula from GiAC, as StepSource.unitNames says. */
    static unitRefusal(error) {
        const why = { function: "a unit inside a function", solve: "a unit in a solve",
                      limits: "a unit in a call's limits", exponent: "a unit in an exponent",
                      operation: "a unit outside calculus" };
        return (Dictionary.Has(why, error) ? Dictionary.Get(why, error) : "a unit") +
               " is not worked out symbolically";
    }

    /* The request a caller copies for an agent when GiAC crashes on a
     * region: the formula, the failure and the engine's version, with no
     * assumption that GiAC itself can evaluate it. */
    static agentRequest(region, version) {
        const source = String(region && region.source || "").trim();
        if (!source)
            return "";
        const lines = [
            "Math Papper could not evaluate this formula with GiAC.",
            "Formula: " + source
        ];
        if (region.error)
            lines.push("Failure: " + region.error);
        if (region.failure)
            lines.push("Kind: " + region.failure);
        if (version)
            lines.push("Engine: " + version);
        lines.push("Please solve it step by step, without assuming GiAC can evaluate it.");
        return lines.join("\n");
    }

    /* A `→` region's answer: the formula worked out, exact, checked as `=`'s
     * calculus is; an Error saying why when it cannot be. */
    static exact(expression, engine, options) {
        const r = Symbolic.answer(expression, engine, options, true);
        if (!r)
            throw new Error(Symbolic.why || "GiAC could not work this out");
        return r;
    }

    /* GiAC's answer as a tree in the paper's orders and names, or null:
     * `list[...]` is a row, a series' order term is left out, and `undef`
     * or a `±` is no answer. */
    static read(text) {
        let line = String(text).trim();
        if (!line || line === "undef" || line.indexOf("±") >= 0 || line.indexOf("...") >= 0)
            return null;
        line = line.split("list[").join("[");
        let ast;
        try {
            ast = MathAst.parse(line);
        } catch (error) {
            return null;
        }
        ast = Symbolic.withoutOrder(ast);
        if (!ast)
            return null;
        let bad = false;
        Symbolic.walk(ast, (n) => {
            if (n.type === "call" && (n.name === "undef" || n.name === "order_size" ||
                                      n.name === "rootof"))
                bad = true;
            if (n.type === "sym" && n.name === "undef")
                bad = true;
        });
        return bad ? null : Symbolic.written(StepSource.paper(ast));
    }

    /* An answer as the paper writes one: `exp(x)` is eˣ, and a number beside
     * what it multiplies is a product with no sign, 2x. */
    static written(node) {
        if (!node || typeof node !== "object")
            return node;
        if (Array.isArray(node))
            return node.map(Symbolic.written);
        const copy = {};
        for (const key in node)
            copy[key] = Symbolic.written(node[key]);
        if (copy.type === "call" && copy.name === "exp" && (copy.args || []).length === 1)
            return copy.args[0].type === "num" && copy.args[0].text === "1"
                 ? { type: "sym", name: "e" }
                 : { type: "binary", op: "^", left: { type: "sym", name: "e" },
                     right: copy.args[0] };
        if (copy.type === "binary" && copy.op === "*" && copy.left && copy.left.type === "num" &&
            copy.right && copy.right.type !== "num" &&
            !(copy.right.type === "unary") &&
            !(copy.right.type === "binary" && copy.right.left && copy.right.left.type === "num"))
            copy.implicit = true;
        return copy;
    }

    /* A series' `+ x^5*order_size(x)` term dropped. */
    static withoutOrder(ast) {
        const has = (n) => {
            let found = false;
            Symbolic.walk(n, (m) => {
                if (m.type === "call" && m.name === "order_size")
                    found = true;
            });
            return found;
        };
        if (!has(ast))
            return ast;
        if (ast.type === "binary" && (ast.op === "+" || ast.op === "-")) {
            if (has(ast.right) && !has(ast.left))
                return ast.left;
            const left = Symbolic.withoutOrder(ast.left);
            return left && !has(ast.right) ? { type: "binary", op: ast.op, left: left,
                                               right: ast.right } : null;
        }
        return null;
    }

    /* The checked answer as Engine.evaluate answers: a number by Numeric, or
     * the formula, its units back in place. */
    static shown(answer, safe, question, engine, options, exact) {
        const back = new Map();
        safe.forEach((value, key) => back.set(value, key));
        const tree = Symbolic.renamed(answer, back);
        const free = Symbolic.free(tree, new Set(safe.keys()));
        const format = options && options.format && typeof options.format === "object"
                     ? ResultFormat.of(options.format) : null;
        if (!exact && !free.length && !Symbolic.infinite(tree) && tree.type !== "matrix") {
            try {
                const r = Numeric.evaluate(tree, { digits: Engine.precision(),
                                                   names: engine && engine.names
                                                        ? engine.names : null,
                                                   format: format });
                return Symbolic.result(r.text, r.ast, r.approximate, !!format);
            } catch (error) {
                return null;
            }
        }
        /* an antiderivative has its constant */
        let shown = tree;
        if (Symbolic.indefinite(question) && !(options && options.noConstant))
            shown = { type: "binary", op: "+", left: tree, right: { type: "sym", name: "C" } };
        return Symbolic.result(Symbolic.text(shown, new Set(safe.keys())), shown, false, false);
    }

    /* A formula as a result writes it, in Qalculate's old spelling: `x³ ∕ 3`,
     * `6 ⋅ m ⋅ t`, a minus sign `−`. */
    static text(tree, units) {
        /* a row of roots as a matrix is written: two spaces apart */
        if (tree.type === "matrix")
            return "[" + tree.rows.map((row) => row.map((cell) => Symbolic.text(cell, units))
                                                   .join("  "))
                                  .join("; ") + "]";
        /* a quotient that multiplies is bracketed, (1 ∕ 2) ⋅ x², or the
         * slash would read as dividing by the product */
        const bracketed = (n) => {
            if (!n || typeof n !== "object")
                return n;
            if (Array.isArray(n))
                return n.map(bracketed);
            const copy = {};
            for (const key in n)
                copy[key] = bracketed(n[key]);
            if (copy.type === "binary" && copy.op === "*" && copy.left &&
                copy.left.type === "binary" && copy.left.op === "/")
                copy.left = { type: "group", value: copy.left };
            return copy;
        };
        const source = Symbolic.bars(MathAst.source(bracketed(tree)))
            .split(" * ").join("*").split(" / ").join("/").split(" ^ ").join("^");
        const spelled = Units.spelled(source).split("⋅").join(" ⋅ ").split("-").join("−")
            .split("sqrt(").join("√(");
        /* a number beside the letter it multiplies, 2u and 3x², as written */
        const joined = new Regex(/(^−?|[(\[]−?|[+−=,] )([0-9]+)(?: ⋅)? (?=[A-Za-zα-ωΑ-Ω√(])/g)
            .Replace(spelled, "$1$2");
        /* …but a unit keeps its space: 2 m², not 2m² */
        if (!units || !units.size)
            return joined;
        const spelledUnits = [...units].map((u) => Units.spelled(u))
            .filter((u) => new Regex(/^[A-Za-zΩµμ°]+$/).IsMatch(u));
        if (!spelledUnits.length)
            return joined;
        return new Regex("([0-9])(" + spelledUnits.join("|") + ")(?=[^A-Za-z0-9_(]|$)")
            .Replace(joined, "$1 $2");
    }

    /* abs(u) as |u|, as the paper writes it. */
    static bars(text) {
        let out = text;
        for (let guard = 0; guard < 32; guard++) {
            const at = out.indexOf("abs(");
            if (at < 0 || (at > 0 && new Regex(/[A-Za-z0-9_]/).IsMatch(out[at - 1])))
                return out;
            let depth = 0, end = -1;
            for (let i = at + 3; i < out.length; i++) {
                if (out[i] === "(")
                    depth++;
                else if (out[i] === ")" && --depth === 0) {
                    end = i;
                    break;
                }
            }
            if (end < 0)
                return out;
            out = out.slice(0, at) + "|" + out.slice(at + 4, end) + "|" + out.slice(end + 1);
        }
        return out;
    }

    static result(text, tree, approximate, formatted) {
        return { Text: text, Latex: "", Approximate: approximate, Definition: false,
                 Name: "", Empty: false, Warning: "", Formatted: formatted, Tree: tree };
    }

    // ------------------------------------------------------------- names

    /* The paper's names written out by their sources, the variables of the
     * calls around them left alone (`integrate(a*x, 0, 1, x)` with a and x
     * defined is a's value times the variable x). */
    static inline(node, names, bound, depth) {
        if (!node || typeof node !== "object")
            return node;
        if (depth > 16)
            throw new Error("names nested too deep");
        if (node.type === "sym" && names.has(node.name) && !bound.has(node.name)) {
            const inner = MathAst.parse(StepSource.expanded(names.get(node.name)));
            return { type: "group", value: Symbolic.inline(inner, names, bound, depth + 1) };
        }
        if (Array.isArray(node))
            return node.map((item) => Symbolic.inline(item, names, bound, depth));
        let inner = bound;
        if (node.type === "call") {
            const variable = Symbolic.variable(node);
            if (variable) {
                inner = new Set(bound);
                inner.add(variable);
            }
            /* grad(f, [x, y]) and its kin bind every name of their list;
             * implicitdiff binds both the independent and dependent names */
            if (Symbolic.vectorCalculus.has(node.name) && node.args && node.args[1]) {
                const list = node.args[1];
                const items = list.type === "sym" ? [list]
                            : list.type === "matrix" ? [].concat(...list.rows) : [];
                inner = new Set(inner);
                for (const item of items)
                    if (item.type === "sym")
                        inner.add(item.name);
            }
            if (node.name === "implicitdiff" && node.args && node.args.length >= 3) {
                inner = new Set(inner);
                if (node.args[1] && node.args[1].type === "sym")
                    inner.add(node.args[1].name);
                if (node.args[2] && node.args[2].type === "sym")
                    inner.add(node.args[2].name);
            }
        }
        const copy = {};
        for (const key in node) {
            const value = node[key];
            copy[key] = value && typeof value === "object"
                      ? Symbolic.inline(value, names, inner, depth) : value;
        }
        return copy;
    }

    /* A limit written with its variable second, as GiAC writes it --
     * `limit(f, m, infinity)` -- put in the paper's order, as the engine
     * reads both (MathAst.limitParts). */
    static ordered(ast) {
        Symbolic.walk(ast, (n) => {
            if (n.type === "call" && n.name === "limit" && (n.args || []).length >= 3) {
                const parts = MathAst.limitParts(n.args);
                n.args = [parts.body, parts.point, parts.variable].concat(parts.rest);
            }
        });
    }

    /* The variable a calculus call binds, in the paper's argument order. */
    static variable(call) {
        const a = call.args || [];
        const name = (n) => n && n.type === "sym" ? n.name : "";
        switch (call.name) {
        case "diff": return name(a[1]);
        case "integrate": return a.length === 2 ? name(a[1]) : a.length === 4 ? name(a[3]) : "";
        case "limit": return name(a[2]);
        case "sum": case "product": return a.length === 4 ? name(a[3]) : "";
        case "taylor": return name(a[1]);
        case "solve": return name(a[1]);
        }
        return "";
    }

    /* The names a formula leaves free: not a variable of a call around it,
     * not π, e or ∞, not one of `units`. */
    static free(node, units) {
        const out = [];
        const visit = (n, bound) => {
            if (!n || typeof n !== "object")
                return;
            if (Array.isArray(n)) {
                for (const item of n)
                    visit(item, bound);
                return;
            }
            if (n.type === "sym") {
                if (!bound.has(n.name) && !Symbolic.constants.has(n.name) &&
                    !(units && units.has(n.name)) && out.indexOf(n.name) < 0)
                    out.push(n.name);
                return;
            }
            let inner = bound;
            if (n.type === "call" && Symbolic.binds(n)) {
                inner = new Set(bound);
                inner.add(Symbolic.variable(n));
            }
            for (const key in n)
                if (n[key] && typeof n[key] === "object")
                    visit(n[key], inner);
        };
        visit(node, new Set());
        return out;
    }

    /* Whether a call's answer is free of its variable: a definite integral,
     * a limit, a sum, a solve and a derivative at a point are; a derivative,
     * an antiderivative and a Taylor polynomial are functions of it. */
    static binds(call) {
        if (!Symbolic.variable(call))
            return false;
        const count = (call.args || []).length;
        switch (call.name) {
        case "diff": return count === 4;
        case "integrate": return count === 4;
        case "taylor": return false;
        }
        return true;
    }

    /* The names a sum or a product counts to, which take whole values. */
    static counted(node) {
        const out = new Set();
        Symbolic.walk(node, (n) => {
            if (n.type === "call" && (n.name === "sum" || n.name === "product") &&
                (n.args || []).length === 4)
                for (const bound of [n.args[1], n.args[2]])
                    for (const name of Symbolic.free(bound, null))
                        out.add(name);
        });
        return out;
    }

    static renamed(node, map) {
        if (!node || typeof node !== "object")
            return node;
        if (Array.isArray(node))
            return node.map((item) => Symbolic.renamed(item, map));
        const copy = {};
        for (const key in node)
            copy[key] = node[key] && typeof node[key] === "object"
                      ? Symbolic.renamed(node[key], map) : node[key];
        if (copy.type === "sym" && map.has(copy.name))
            copy.name = map.get(copy.name);
        return copy;
    }

    static walk(node, visit) {
        if (!node || typeof node !== "object")
            return;
        if (Array.isArray(node)) {
            for (const item of node)
                Symbolic.walk(item, visit);
            return;
        }
        if (node.type)
            visit(node);
        for (const key in node)
            if (node[key] && typeof node[key] === "object")
                Symbolic.walk(node[key], visit);
    }

    /* A call this module cannot check yet (the vector calculus, a one-sided
     * limit, a solve inside something). */
    /* The calculus GiAC left in its answer as it was asked, named for a
     * person ("integral", "sum", …), or "" when there is none. */
    static leftUndone(answer) {
        const words = { integrate: "integral", sum: "sum", product: "product",
                        limit: "limit", diff: "derivative", implicitdiff: "derivative",
                        taylor: "series", series: "series", desolve: "equation",
                        solve: "equation" };
        let found = "";
        Symbolic.walk(answer, (n) => {
            if (!found && n.type === "call" && Dictionary.Has(words, n.name))
                found = Dictionary.Get(words, n.name);
        });
        return found;
    }

    static unchecked(ast) {
        let out = false;
        const top = ast.type === "eval" ? ast.value : ast;
        Symbolic.walk(ast, (n) => {
            if (n.type !== "call")
                return;
            if (Symbolic.vectorCalculus.has(n.name))
                out = true;
            if (Symbolic.calculus3.has(n.name) && n !== top)
                out = true;
            /* a one-sided limit's fourth argument is 1 (from above) or −1 */
            const args = n.args || [];
            const side = args[3] ? MathAst.source(args[3]).split(" ").join("") : "";
            if (n.name === "limit" && args.length !== 3 &&
                !(args.length === 4 && (side === "1" || side === "-1" || side === "+1")))
                out = true;
            if ((n.name === "solve" || n.name === "taylor" ||
                 (n.name === "integrate" && (n.args || []).length === 2)) && n !== top)
                out = true;
            if (n.name === "dsolve" || n.name === "diffeq" || n.name === "orthogonal")
                out = true;
            if (n.name === "implicitdiff" &&
                (args.length !== 3 || !args[1] || args[1].type !== "sym" ||
                 !args[2] || args[2].type !== "sym" ||
                 args[1].name === args[2].name ||
                 Symbolic.constants.has(args[1].name) ||
                 Symbolic.constants.has(args[2].name)))
                out = true;
            /* a call whose variable is a constant is misread, and a check
             * of it would agree with anything */
            const variable = Symbolic.variable(n);
            if (Symbolic.operations.has(n.name) && Symbolic.constants.has(variable))
                out = true;
        });
        return out;
    }

    static indefinite(question) {
        const top = question.type === "eval" ? question.value : question;
        return top.type === "call" && top.name === "integrate" && (top.args || []).length === 2;
    }

    static infinite(tree) {
        let found = false;
        Symbolic.walk(tree, (n) => {
            if (n.type === "sym" && (n.name === "∞" || n.name === "infinity"))
                found = true;
        });
        return found;
    }

    // ------------------------------------------------------------- checks

    /* Whether GiAC's `answer` is the value of `question`, both in the paper's
     * orders with the units as names: at sample values of the free names, a
     * number computed here from the question against one from the answer. */
    static checks(question, answer) {
        const top = question.type === "eval" ? question.value : question;
        const free = Symbolic.free(question, null);
        for (const name of Symbolic.free(answer, null))
            if (name !== "i" && free.indexOf(name) < 0)
                return false;   /* the answer names something the question did not */
        const samples = Symbolic.samples(free, Symbolic.counted(question));
        try {
            if (top.type === "call" && top.name === "solve")
                return Symbolic.checkRoots(top, answer, samples);
            if (top.type === "call" && top.name === "implicitdiff")
                return Symbolic.checkImplicitDerivative(top, answer, samples);
            if (top.type === "call" && top.name === "taylor")
                return Symbolic.checkTaylor(top, answer, samples);
            if (Symbolic.indefinite(question))
                return Symbolic.checkAntiderivative(top, answer, samples);
        } catch (error) {
            return false;
        }
        let good = 0;
        for (const env of samples) {
            const check = new SymbolicCheck();
            let want, got;
            try {
                want = check.value(question, env);
                got = Symbolic.answerValue(answer, env);
            } catch (error) {
                continue;
            }
            if (Symbolic.infinite(answer)) {
                if (!(Math.abs(want) > 1e5) && want !== got)
                    return false;
                good++;
                continue;
            }
            if (!Number.isFinite(want) || !Number.isFinite(got))
                continue;
            if (!Symbolic.close(want, got, check.loose ? 1e-4 : 1e-7))
                return false;
            good++;
        }
        return good > 0;
    }

    static answerValue(answer, env) {
        return new SymbolicCheck().value(answer, env);
    }

    static close(a, b, tolerance) {
        return Math.abs(a - b) <= tolerance * Math.max(1, Math.abs(a), Math.abs(b));
    }

    static complexClose(a, b, tolerance) {
        const scale = Math.max(1, Math.hypot(a[0], a[1]), Math.hypot(b[0], b[1]));
        return Math.hypot(a[0] - b[0], a[1] - b[1]) <= tolerance * scale;
    }

    /* Three sets of values for the free names, none of them a nice number
     * -- a name a sum counts to takes whole ones. */
    static samples(free, whole) {
        const bases = [0.7313, 1.3791, 2.1137];
        return bases.map((base, k) => {
            const env = new Map();
            free.forEach((name, i) => env.set(name, whole && whole.has(name)
                                                    ? 3 + 2 * k + i
                                                    : base + 0.2917 * i + 0.0371 * k * i));
            return env;
        });
    }

    /* solve(eq, x): each root makes the equation hold. */
    static checkRoots(top, answer, samples) {
        const roots = answer.type === "matrix" ? [].concat(...answer.rows) : [answer];
        if (!roots.length)
            return false;   /* no root found is nothing to check */
        const eq = top.args[0], x = top.args[1].name;
        const sides = eq.type === "binary" && eq.op === "=" ? [eq.left, eq.right]
                                                            : [eq, { type: "num", text: "0" }];
        /* a root real only in part of the plane (z = ±√(4 − x² − y²)) is
         * checked where it is real: more samples, smaller and with the
         * values in the other order; each root must hold at one of them at
         * least, and a real root that does not hold is refused */
        const more = [];
        for (const env of samples) {
            const names = [...env.keys()];
            const small = new Map(), reversed = new Map();
            names.forEach((name, i) => {
                small.set(name, env.get(name) * 0.2);
                reversed.set(name, env.get(names[names.length - 1 - i]));
            });
            more.push(small, reversed);
        }
        const all = samples.concat(more);
        for (const root of roots) {
            let good = 0;
            for (const env of all) {
                const check = new SymbolicCheck();
                let r;
                try {
                    r = check.value(root, env);
                } catch (error) {
                    continue;
                }
                if (!Number.isFinite(r))
                    continue;
                const at = new Map(env);
                at.set(x, r);
                let left, right;
                try {
                    left = check.value(sides[0], at);
                    right = check.value(sides[1], at);
                } catch (error) {
                    continue;
                }
                if (!Number.isFinite(left) || !Number.isFinite(right))
                    continue;
                if (!Symbolic.close(left, right, 1e-8))
                    return false;
                good++;
            }
            if (good)
                continue;
            /* a complex root: substitute it and check the equation with
             * complex arithmetic, the same tolerance */
            let complexGood = 0;
            for (const env of all) {
                try {
                    const r = SymbolicCheck.complexValue(root, env);
                    const at = new Map(env);
                    at.set(x, r);
                    const left = SymbolicCheck.complexValue(sides[0], at);
                    const right = SymbolicCheck.complexValue(sides[1], at);
                    if (!Symbolic.complexClose(left, right, 1e-8))
                        return false;
                    complexGood++;
                } catch (error) {
                    /* try another sample */
                }
            }
            if (!complexGood)
                return false;
        }
        return true;
    }

    /* implicitdiff(F = 0, x, y): dy/dx = -F_x/F_y, checked where F is
     * differentiated numerically (no sampling on the curve is needed: the
     * formula holds at every regular point of F = 0). */
    static checkImplicitDerivative(top, answer, samples) {
        const eq = top.args[0], xs = top.args[1], ys = top.args[2];
        if (!eq || !xs || !ys || xs.type !== "sym" || ys.type !== "sym" ||
            xs.name === ys.name)
            return false;
        const x = xs.name, y = ys.name;
        let good = 0;
        for (const env of samples) {
            const check = new SymbolicCheck();
            let fx, fy, dy;
            try {
                const xv = env.get(x), yv = env.get(y);
                if (!Number.isFinite(xv) || !Number.isFinite(yv))
                    continue;
                const value = (nx, ny) => {
                    const at = new Map(env);
                    at.set(x, nx);
                    at.set(y, ny);
                    return check.value(eq, at);
                };
                fx = SymbolicCheck.derivative((t) => value(t, yv), xv);
                fy = SymbolicCheck.derivative((t) => value(xv, t), yv);
                dy = check.value(answer, env);
            } catch (error) {
                continue;
            }
            if (!Number.isFinite(fx) || !Number.isFinite(fy) ||
                !Number.isFinite(dy) || Math.abs(fy) < 1e-9)
                continue;
            const residual = fx + fy * dy;
            const scale = Math.max(1, Math.abs(fx), Math.abs(fy * dy));
            if (Math.abs(residual) > 1e-5 * scale)
                return false;
            good++;
        }
        return good > 0;
    }

    /* integrate(f, x): the answer's derivative is f. */
    static checkAntiderivative(top, answer, samples) {
        const f = top.args[0], x = top.args[1].name;
        let good = 0;
        for (const env of samples)
            for (const at of [0.4127, 1.2309, 2.0717, -0.6131]) {
                const point = new Map(env);
                point.set(x, at);
                const check = new SymbolicCheck();
                let want, got;
                try {
                    want = check.value(f, point);
                    got = SymbolicCheck.derivative((t) => {
                        const p = new Map(point);
                        p.set(x, t);
                        return new SymbolicCheck().value(answer, p);
                    }, at);
                } catch (error) {
                    continue;
                }
                if (!Number.isFinite(want) || !Number.isFinite(got))
                    continue;
                if (!Symbolic.close(want, got, 1e-6))
                    return false;
                good++;
            }
        return good > 1;
    }

    /* taylor(f, x, a, n): the error at a + h shrinks as h^(n+1), not slower. */
    static checkTaylor(top, answer, samples) {
        const [f, xs, an, nn] = top.args;
        const x = xs.name;
        let good = 0;
        for (const env of samples) {
            const check = new SymbolicCheck();
            const a = check.value(an, env), n = check.value(nn, env);
            if (!Number.isInteger(n) || n < 0 || n > 20)
                return false;
            const error = (h) => {
                const p = new Map(env);
                p.set(x, a + h);
                return Math.abs(new SymbolicCheck().value(f, p) -
                                new SymbolicCheck().value(answer, p));
            };
            const e1 = error(0.1), e2 = error(0.05);
            if (!Number.isFinite(e1) || !Number.isFinite(e2))
                continue;
            if (e1 < 1e-12 && e2 < 1e-12) {
                good++;
                continue;
            }
            /* a wrong coefficient of degree k shrinks as h^k at most */
            if (e2 > e1 * Math.pow(2, -(n + 0.5)) + 1e-13)
                return false;
            good++;
        }
        return good > 0;
    }
}

/* The calls this module answers. */
Symbolic.operations = new Set(["diff", "integrate", "limit", "sum", "product", "taylor",
                               "implicitdiff", "dirderiv", "tangentplane",
                               "dirv", "dirq", "dirr", "dirdg",
                               "tplane", "tplanei", "factor", "expand", "simplify", "normal",
                               "solve", "grad", "div", "curl", "jacobian", "hessian",
                               "laplacian"]);
Symbolic.calculus3 = new Set(["dirderiv", "tangentplane",
                              "dirv", "dirq", "dirr", "dirdg", "tplane", "tplanei"]);
/* The calls whose answer is a form the person asked for, not to be
 * simplified into another. */
Symbolic.forms = new Set(["factor", "expand", "normal", "simplify"]);
Symbolic.vectorCalculus = new Set(["grad", "div", "curl", "jacobian", "hessian", "laplacian"]);
Symbolic.constants = new Set(["pi", "π", "e", "infinity", "∞", "C"]);
/* GiAC's own budget for one answer, in ms */
Symbolic.timeout = 10000;

/* A formula's value in doubles, its calculus done numerically: the check
 * GiAC's answers pass.  `loose` says a limit or an infinite sum was
 * approached, which is good to fewer digits. */
export class SymbolicCheck {
    constructor() {
        this.loose = false;
    }

    value(n, env) {
        switch (n.type) {
        case "num": {
            const v = Number(n.text);
            if (!Number.isFinite(v))
                throw new Error("a number");
            return v;
        }
        case "group":
        case "eval":
            return this.value(n.value, env);
        case "sym":
            if (env.has(n.name))
                return env.get(n.name);
            if (n.name === "pi" || n.name === "π")
                return Math.PI;
            if (n.name === "e")
                return Math.E;
            if (n.name === "infinity" || n.name === "∞")
                return Infinity;
            throw new Error("a free name: " + n.name);
        case "unary": {
            const a = this.value(n.arg, env);
            if (n.op === "-" || n.op === "−")
                return -a;
            if (n.op === "+")
                return a;
            break;
        }
        case "postfix": {
            const a = this.value(n.arg, env);
            if (n.op === "!")
                return SymbolicCheck.factorial(a);
            if (n.op === "!!")
                return SymbolicCheck.doubleFactorial(a);
            if (n.op === "%")
                return a / 100;
            break;
        }
        case "binary": {
            if (n.op === "=")
                return this.value(n.left, env) - this.value(n.right, env);
            const a = this.value(n.left, env), b = this.value(n.right, env);
            switch (n.op) {
            case "+": return a + b;
            case "-": case "−": return a - b;
            case "*": case "·": case "×": case "⋅": return a * b;
            case "/": case "÷": case "∕": return a / b;
            case "^": return Math.pow(a, b);
            }
            break;
        }
        case "call":
            return this.call(n, env);
        }
        throw new Error("not checked: " + n.type);
    }

    call(n, env) {
        const a = n.args || [];
        const at = (node, name, x) => {
            const p = new Map(env);
            p.set(name, x);
            return this.value(node, p);
        };
        switch (n.name) {
        case "factor": case "expand": case "simplify": case "normal":
            if (a.length === 1)
                return this.value(a[0], env);
            break;
        case "diff": {
            const x = a[1].name;
            const order = a.length >= 3 ? this.value(a[2], env) : 1;
            const point = a.length === 4 ? this.value(a[3], env) : env.get(x);
            if (!Number.isInteger(order) || order < 1 || order > 3 || !Number.isFinite(point))
                throw new Error("a derivative not checked");
            let f = (t) => at(a[0], x, t);
            for (let k = 1; k < order; k++) {
                const g = f;
                f = (t) => SymbolicCheck.derivative(g, t);
            }
            return SymbolicCheck.derivative(f, point);
        }
        case "integrate": {
            if (a.length !== 4)
                throw new Error("an antiderivative has no value");
            const lo = this.value(a[1], env), hi = this.value(a[2], env), x = a[3].name;
            return SymbolicCheck.integral((t) => at(a[0], x, t), lo, hi);
        }
        case "limit": {
            this.loose = true;
            const to = this.value(a[1], env), x = a[2].name;
            const side = a.length === 4 ? Math.sign(this.value(a[3], env)) : 0;
            return SymbolicCheck.limit((t) => at(a[0], x, t), to, side);
        }
        case "sum": case "product": {
            const lo = this.value(a[1], env), hi = this.value(a[2], env), k = a[3].name;
            if (!Number.isInteger(lo) || !(Number.isInteger(hi) || hi === Infinity))
                throw new Error("a sum over numbers that are not whole");
            const sum = n.name === "sum";
            if (hi === Infinity) {
                if (!sum)
                    throw new Error("an infinite product not checked");
                this.loose = true;
                const partial = (count) => {
                    let s = 0;
                    for (let i = lo; i < lo + count; i++)
                        s += at(a[0], k, i);
                    return s;
                };
                const s1 = partial(20000), s2 = partial(40000);
                /* the partial sum, the tail no larger than its last step */
                if (Math.abs(s2 - s1) > 1e-2 * Math.max(1, Math.abs(s2)))
                    return Math.sign(s2 - s1) * Infinity;
                return s2 + (s2 - s1);
            }
            if (hi - lo > 1e6)
                throw new Error("a sum too long to check");
            let out = sum ? 0 : 1;
            for (let i = lo; i <= hi; i++)
                out = sum ? out + at(a[0], k, i) : out * at(a[0], k, i);
            return out;
        }
        case "root":
            return Math.pow(this.value(a[0], env), 1 / this.value(a[1], env));
        case "log":
            if (a.length === 2)
                return Math.log(this.value(a[0], env)) / Math.log(this.value(a[1], env));
            break;
        case "atan2":
            return Math.atan2(this.value(a[0], env), this.value(a[1], env));
        case "sign": case "sgn":
            return Math.sign(this.value(a[0], env));
        case "factorial":
            return SymbolicCheck.factorial(this.value(a[0], env));
        }
        if (a.length === 1) {
            const f = Dictionary.Get(Compiled.unary, n.name);
            if (f)
                return f(this.value(a[0], env));
        }
        throw new Error("not checked: " + n.name);
    }

    /* Complex arithmetic for checking a symbolic solve's complex roots:
     * [re, im] pairs, with the elementary functions whose principal values
     * the answers use.  A function not here makes the check give up. */
    static complexValue(n, env) {
        const z = (v) => Array.isArray(v) ? v : [v, 0];
        const mul = (a, b) => [a[0] * b[0] - a[1] * b[1],
                               a[0] * b[1] + a[1] * b[0]];
        const div = (a, b) => {
            const d = b[0] * b[0] + b[1] * b[1];
            if (d === 0)
                throw new Error("division by zero");
            return [(a[0] * b[0] + a[1] * b[1]) / d,
                    (a[1] * b[0] - a[0] * b[1]) / d];
        };
        const exp = (a) => {
            const r = Math.exp(a[0]);
            return [r * Math.cos(a[1]), r * Math.sin(a[1])];
        };
        const ln = (a) => {
            if (a[0] === 0 && a[1] === 0)
                throw new Error("logarithm of zero");
            return [Math.log(Math.hypot(a[0], a[1])), Math.atan2(a[1], a[0])];
        };
        const pow = (a, b) => {
            if (b[1] === 0 && Number.isInteger(b[0])) {
                let out = [1, 0], base = a;
                let k = Math.abs(b[0]);
                while (k > 0) {
                    if (k % 2 === 1)
                        out = mul(out, base);
                    base = mul(base, base);
                    k = Math.floor(k / 2);
                }
                return b[0] < 0 ? div([1, 0], out) : out;
            }
            return exp(mul(b, ln(a)));
        };
        const sqrt = (a) => {
            if (a[1] === 0 && a[0] >= 0)
                return [Math.sqrt(a[0]), 0];
            const m = Math.hypot(a[0], a[1]);
            const r = Math.sqrt(m);
            const angle = Math.atan2(a[1], a[0]) / 2;
            return [r * Math.cos(angle), r * Math.sin(angle)];
        };
        if (!n || typeof n !== "object")
            throw new Error("not checked");
        switch (n.type) {
        case "num": {
            const v = Number(n.text);
            if (!Number.isFinite(v))
                throw new Error("a number");
            return [v, 0];
        }
        case "group":
        case "eval":
            return SymbolicCheck.complexValue(n.value, env);
        case "sym":
            if (env.has(n.name))
                return z(env.get(n.name));
            if (n.name === "pi" || n.name === "π")
                return [Math.PI, 0];
            if (n.name === "e")
                return [Math.E, 0];
            if (n.name === "i")
                return [0, 1];
            throw new Error("a free name: " + n.name);
        case "unary": {
            const a = SymbolicCheck.complexValue(n.arg, env);
            if (n.op === "-" || n.op === "−")
                return [-a[0], -a[1]];
            if (n.op === "+")
                return a;
            break;
        }
        case "postfix": {
            const a = SymbolicCheck.complexValue(n.arg, env);
            if (n.op === "%")
                return [a[0] / 100, a[1] / 100];
            if (n.op === "!" && a[1] === 0)
                return [SymbolicCheck.factorial(a[0]), 0];
            if (n.op === "!!" && a[1] === 0)
                return [SymbolicCheck.doubleFactorial(a[0]), 0];
            break;
        }
        case "binary": {
            if (n.op === "=") {
                const l = SymbolicCheck.complexValue(n.left, env);
                const r = SymbolicCheck.complexValue(n.right, env);
                return [l[0] - r[0], l[1] - r[1]];
            }
            const a = SymbolicCheck.complexValue(n.left, env);
            const b = SymbolicCheck.complexValue(n.right, env);
            switch (n.op) {
            case "+": return [a[0] + b[0], a[1] + b[1]];
            case "-": case "−": return [a[0] - b[0], a[1] - b[1]];
            case "*": case "·": case "×": case "⋅": return mul(a, b);
            case "/": case "÷": case "∕": return div(a, b);
            case "^": return pow(a, b);
            }
            break;
        }
        case "call": {
            const args = (n.args || []).map((a) => SymbolicCheck.complexValue(a, env));
            if (args.length === 1) {
                const a = args[0];
                switch (n.name) {
                case "sqrt": return sqrt(a);
                case "exp": return exp(a);
                case "ln": return ln(a);
                case "log": return [ln(a)[0] / Math.LN10, ln(a)[1] / Math.LN10];
                case "abs": return [Math.hypot(a[0], a[1]), 0];
                case "arg": return [Math.atan2(a[1], a[0]), 0];
                case "re": return [a[0], 0];
                case "im": return [a[1], 0];
                case "conj": return [a[0], -a[1]];
                case "sin":
                    return [Math.sin(a[0]) * Math.cosh(a[1]),
                            Math.cos(a[0]) * Math.sinh(a[1])];
                case "cos":
                    return [Math.cos(a[0]) * Math.cosh(a[1]),
                            -Math.sin(a[0]) * Math.sinh(a[1])];
                case "tan": {
                    const s = SymbolicCheck.complexValue({ type: "call", name: "sin", args: [n.args[0]] }, env);
                    const c = SymbolicCheck.complexValue({ type: "call", name: "cos", args: [n.args[0]] }, env);
                    return div(s, c);
                }
                }
            }
            if (args.length === 2 && n.name === "log")
                return div(ln(args[0]), ln(args[1]));
            break;
        }
        }
        throw new Error("not checked in complex: " + n.type + (n.name ? " " + n.name : ""));
    }

    static doubleFactorial(v) {
        if (!Number.isInteger(v) || v < 0 || v > 300)
            throw new Error("a double factorial not checked");
        let r = 1;
        for (let i = v; i > 1; i -= 2)
            r *= i;
        return r;
    }

    static factorial(v) {
        if (!Number.isInteger(v) || v < 0 || v > 170)
            throw new Error("a factorial not checked");
        let out = 1;
        for (let i = 2; i <= v; i++)
            out *= i;
        return out;
    }

    /* Ridders' extrapolated central difference. */
    static derivative(f, x) {
        const con = 1.4, con2 = con * con, ntab = 10;
        let h = 0.1 * Math.max(1, Math.abs(x));
        const a = [];
        for (let i = 0; i < ntab; i++)
            a.push(new Array(ntab).fill(0));
        a[0][0] = (f(x + h) - f(x - h)) / (2 * h);
        let err = Infinity, ans = a[0][0];
        for (let i = 1; i < ntab; i++) {
            h /= con;
            a[0][i] = (f(x + h) - f(x - h)) / (2 * h);
            let fac = con2;
            for (let j = 1; j <= i; j++) {
                a[j][i] = (a[j - 1][i] * fac - a[j - 1][i - 1]) / (fac - 1);
                fac *= con2;
                const errt = Math.max(Math.abs(a[j][i] - a[j - 1][i]),
                                      Math.abs(a[j][i] - a[j - 1][i - 1]));
                if (errt <= err) {
                    err = errt;
                    ans = a[j][i];
                }
            }
            if (Math.abs(a[i][i] - a[i - 1][i - 1]) >= 2 * err)
                break;
        }
        return ans;
    }

    /* Adaptive Gauss-Kronrod (7, 15) on [lo, hi]; an infinite end by a
     * change of variable onto a finite one. */
    static integral(f, lo, hi) {
        if (lo === hi)
            return 0;
        if (lo > hi)
            return -SymbolicCheck.integral(f, hi, lo);
        if (lo === -Infinity && hi === Infinity)
            return SymbolicCheck.adaptive((t) => {
                const d = 1 - t * t;
                return f(t / d) * (1 + t * t) / (d * d);
            }, -1, 1, 0);
        if (hi === Infinity)
            return SymbolicCheck.adaptive((t) => f(lo + t / (1 - t)) / ((1 - t) * (1 - t)),
                                          0, 1, 0);
        if (lo === -Infinity)
            return SymbolicCheck.adaptive((t) => f(hi - (1 - t) / t) / (t * t), 0, 1, 0);
        return SymbolicCheck.adaptive(f, lo, hi, 0);
    }

    static adaptive(f, a, b, depth) {
        const [value, error] = SymbolicCheck.kronrod(f, a, b);
        if (!Number.isFinite(value))
            throw new Error("an integrand with no value");
        if (error <= 1e-11 * Math.max(1, Math.abs(value)) || depth > 40)
            return value;
        const m = (a + b) / 2;
        return SymbolicCheck.adaptive(f, a, m, depth + 1) +
               SymbolicCheck.adaptive(f, m, b, depth + 1);
    }

    static kronrod(f, a, b) {
        const c = (a + b) / 2, h = (b - a) / 2;
        const xk = SymbolicCheck.xgk, wk = SymbolicCheck.wgk, wg = SymbolicCheck.wg;
        const fc = f(c);
        let k = fc * wk[7], g = fc * wg[3];
        for (let j = 0; j < 7; j++) {
            const dx = h * xk[j];
            const s = f(c - dx) + f(c + dx);
            k += wk[j] * s;
            if (j % 2 === 1)
                g += wg[(j - 1) / 2] * s;
        }
        return [k * h, Math.abs((k - g) * h)];
    }

    /* The value f approaches at `to`, from both sides; infinite when it
     * grows without bound there. */
    static limit(f, to, side) {
        /* closer by halves, from 0.1 to 10^-9 (or out to 10^9), and the
         * value where two steps agree best: nearer still, a formula that
         * cancels (1/a² − 1/a²) loses its digits in doubles */
        const approach = (side) => {
            const values = [];
            for (let k = 0; k <= 27; k++) {
                const h = 0.1 * Math.pow(2, -k);
                const t = Number.isFinite(to) ? to + side * h * Math.max(1, Math.abs(to))
                                              : Math.sign(to) / h;
                values.push(f(t));
            }
            return values;
        };
        const settled = (v) => {
            /* growing without bound */
            const last = v[v.length - 1];
            if (Math.abs(last) > 1e5 && Math.abs(last) > 4 * Math.abs(v[v.length - 5]) &&
                Math.abs(v[v.length - 5]) > 4 * Math.abs(v[v.length - 9]))
                return Math.sign(last) * Infinity;
            let best = -1, gap = Infinity;
            for (let k = 0; k + 1 < v.length; k++) {
                const d = Math.abs(v[k + 1] - v[k]);
                if (Number.isFinite(d) && d < gap) {
                    gap = d;
                    best = k + 1;
                }
            }
            if (best < 0)
                throw new Error("a limit with no value");
            return v[best];
        };
        /* one side when the limit is one-sided (from above: 1, below: −1) */
        if (side && Number.isFinite(to))
            return settled(approach(side));
        const sides = (Number.isFinite(to) ? [approach(-1), approach(1)] : [approach(1)]).map(settled);
        if (sides.some((v) => !Number.isFinite(v))) {
            if (sides.every((v) => Math.abs(v) === Infinity))
                return Infinity;
            throw new Error("a limit infinite from one side only");
        }
        if (sides.length === 2 && !Symbolic.close(sides[0], sides[1], 1e-4))
            throw new Error("a limit with two sides");
        return sides[sides.length - 1];
    }
}

SymbolicCheck.xgk = [0.991455371120812639206854697526329, 0.949107912342758524526189684047851,
                     0.864864423359769072789712788640926, 0.741531185599394439863864773280788,
                     0.586087235467691130294144845693013, 0.405845151377397166906606412076961,
                     0.207784955007898467600689403773245, 0];
SymbolicCheck.wgk = [0.022935322010529224963732008058970, 0.063092092629978553290700663189204,
                     0.104790010322250183839876322541518, 0.140653259715525918745189590510238,
                     0.169004726639267902826583426598550, 0.190350578064785409913256402421014,
                     0.204432940075298892414161999234649, 0.209482141084727828012999174891714];
SymbolicCheck.wg = [0.129484966168869693270611432679082, 0.279705391489276667901467771423780,
                    0.381830050505118944950369775488975, 0.417959183673469387755102040816327];
