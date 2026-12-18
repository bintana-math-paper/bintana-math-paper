/*
 * WorkedVector -- the worked vector calculus operations: directional
 * derivatives, linearization, the chain rule, change of variables, the
 * second-derivative test, multiple integrals and their averages, centres of
 * mass and surface areas, Lagrange multipliers, related rates and error
 * propagation; lines and planes over points and vectors; unit, proj and
 * angle.  Their shared helpers, the dispatch and the answer checks are in
 * Worked.js.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 */
"use strict";

export class WorkedVector {

    static linearize(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 2 && args.length !== 3)
            return Worked.refuse("linearize(f, [vars], P) or linearize(f, P)");
        const parsed = Worked.parseVarsAndPoint(top, engine, args.length === 3);
        if (!parsed)
            return Worked.refuse("linearize needs a function, its variables and a point");
        const { vars, f, point } = parsed;
        const partials = vars.map((v) => Worked.Wc("diff", [f, Worked.Ws(v)]));
        const computed = Worked.evalAt([f].concat(partials), vars, point);
        if (computed.error)
            return Worked.refuse(computed.error, computed.failure);
        const values = computed.values;
        let rhs = values[0];
        for (let k = 0; k < vars.length; k++)
            rhs = Worked.Wo("+", rhs, Worked.Wo("*", Worked.Wg(values[k + 1]),
                Worked.Wg(Worked.Wo("-", Worked.Ws(vars[k]), Worked.Wg(point[k])))));
        const expanded = Worked.evalGiacNode(Worked.Wc("expand", [rhs]));
        const answer = expanded.tree || rhs;
        const extra = Worked.freeSorted(f, new Set(vars));
        const samples = Symbolic.samples(extra, null);
        const close = (a, b, tol) => Math.abs(a - b) <= (tol || 1e-5) * Math.max(1, Math.abs(a), Math.abs(b));
        let good = 0;
        try {
            for (const env of samples) {
                const pvals = point.map((p) => new SymbolicCheck().value(p, env));
                if (!pvals.every(Number.isFinite))
                    continue;
                const at = (pointValues) => {
                    const m = new Map(env);
                    vars.forEach((v, k) => m.set(v, pointValues[k]));
                    return new SymbolicCheck().value(f, m);
                };
                const f0 = at(pvals);
                const grad = vars.map((v, k) => SymbolicCheck.derivative((t) => {
                    const q = pvals.slice();
                    q[k] = t;
                    return at(q);
                }, pvals[k]));
                if (!Number.isFinite(f0) || !grad.every(Number.isFinite))
                    continue;
                const offsets = [pvals.map((v, k) => (k % 2 === 0 ? 0.17 : -0.11)),
                                 pvals.map((v, k) => (k % 2 === 0 ? -0.13 : 0.21))];
                let ok = true;
                for (const delta of offsets) {
                    const q = pvals.map((v, k) => v + delta[k]);
                    const envQ = new Map(env);
                    vars.forEach((v, k) => envQ.set(v, q[k]));
                    const got = new SymbolicCheck().value(answer, envQ);
                    const want = f0 + grad.reduce((s, g, k) => s + g * delta[k], 0);
                    if (!Number.isFinite(got) || !close(got, want, 1e-5)) {
                        ok = false;
                        break;
                    }
                }
                if (ok) good++;
            }
        } catch (error) { good = 0; }
        if (!good)
            return Worked.refuse("GiAC's answer does not check with numbers, so it is not shown");
        const shown = Symbolic.shown(answer, new Map(), Worked.Ws("q"), engine, options, exact);
        return Worked.captureResult(capture, shown, [
            { title: "Value at the point", math: MathAst.source(values[0]) },
            { title: "Partials at the point", math: MathAst.source(Worked.Wm(values.slice(1))) },
            { title: "Linear approximation", math: MathAst.source(answer) }
        ]);
    }

    static chainrule(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 3)
            return Worked.refuse("chainrule(w, [x = ..., y = ...], t)");
        const wNode = Worked.inlineNode(args[0], engine, null);
        if (!wNode)
            return Worked.refuse("the outer function");
        const inner = Worked.items(args[1]);
        if (!inner || !inner.length)
            return Worked.refuse("the inner functions: [x = ..., y = ...]");
        const oldVars = [], rhs = [], map = new Map();
        for (const eq of inner) {
            if (!eq || eq.type !== "binary" || eq.op !== "=" ||
                !eq.left || eq.left.type !== "sym")
                return Worked.refuse("the inner functions: [x = ..., y = ...]");
            if (map.has(eq.left.name))
                return Worked.refuse("each inner variable once");
            oldVars.push(eq.left.name);
            rhs.push(eq.right);
            map.set(eq.left.name, eq.right);
        }
        const paramsNode = Worked.inlineNode(args[2], engine, oldVars);
        const params = Worked.namesOf(paramsNode);
        if (!params || !params.length)
            return Worked.refuse("the parameter or parameters: t, or [s, t]");
        const w = Worked.inlineNode(args[0], engine, oldVars);
        const substituted = Worked.replaceSymbols(w, new Map(oldVars.map((name, k) =>
            [name, Worked.inlineNode(rhs[k], engine, params)])));
        const results = [];
        for (const p of params) {
            const deriv = Worked.Wc("diff", [substituted, Worked.Ws(p)]);
            const r = Worked.coreAnswer(deriv, null, options, exact);
            if (!r)
                return Worked.refuse(Symbolic.why || "the chain rule could not be checked");
            results.push(r);
        }
        const result = results.length === 1 ? results[0] : Worked.rowResult(results);
        return Worked.captureResult(capture, result, [
            { title: "Substituted expression", math: MathAst.source(substituted) },
            { title: "Derivative", math: MathAst.source(result.Tree) }
        ]);
    }

    static changevars(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 2 && args.length !== 3)
            return Worked.refuse("changevars(f, [x = ..., y = ...], [u, v])");
        const trans = Worked.items(args[1]);
        if (!trans || !trans.length)
            return Worked.refuse("the change of variables: [x = ..., y = ...]");
        const oldVars = [], rhs = [];
        for (const eq of trans) {
            if (!eq || eq.type !== "binary" || eq.op !== "=" ||
                !eq.left || eq.left.type !== "sym")
                return Worked.refuse("the change of variables: [x = ..., y = ...]");
            if (oldVars.indexOf(eq.left.name) >= 0)
                return Worked.refuse("each old variable once");
            oldVars.push(eq.left.name);
            rhs.push(eq.right);
        }
        let newVars;
        if (args.length === 3) {
            const inlined = Worked.inlineNode(args[2], engine, null);
            newVars = Worked.namesOf(inlined);
        } else {
            const temp = { type: "matrix", rows: [rhs] };
            newVars = Worked.freeSorted(temp, null);
        }
        if (!newVars || newVars.length !== oldVars.length || newVars.length > 3 ||
            new Set(newVars).size !== newVars.length)
            return Worked.refuse("one new variable per old one (1 to 3)");
        const f = Worked.inlineNode(args[0], engine, oldVars);
        const subRhs = rhs.map((r) => Worked.inlineNode(r, engine, newVars));
        if (!f || subRhs.some((r) => !r))
            return Worked.refuse("the integrand and the change of variables");
        const map = new Map(oldVars.map((name, k) => [name, subRhs[k]]));
        const substituted = Worked.replaceSymbols(f, map);
        const n = newVars.length;
        const rows = [];
        for (let i = 0; i < n; i++) {
            const row = [];
            for (let j = 0; j < n; j++)
                row.push(Worked.Wc("diff", [subRhs[i], Worked.Ws(newVars[j])]));
            rows.push(row);
        }
        const det = Worked.detAst(rows, n);
        const integrand = Worked.Wo("*", Worked.Wg(substituted),
            Worked.Wg(Worked.Wc("abs", [det])));
        const result = Worked.coreAnswer(integrand, null, options, exact);
        if (!result)
            return Worked.refuse(Symbolic.why || "the change of variables could not be checked");
        return Worked.captureResult(capture, result, [
            { title: "Jacobian matrix", math: MathAst.source({ type: "matrix", rows: rows }) },
            { title: "Jacobian determinant", math: MathAst.source(det) },
            { title: "Transformed integrand", math: MathAst.source(integrand) }
        ]);
    }

    static secondderivtest(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 2 && args.length !== 3)
            return Worked.refuse("secondderivtest(f, [x, y], P) or secondderivtest(f, P)");
        const parsed = Worked.parseVarsAndPoint(top, engine, args.length === 3);
        if (!parsed || parsed.vars.length !== 2)
            return Worked.refuse("secondderivtest needs two variables and a point");
        const { vars, f, point } = parsed;
        const dx = Worked.Wc("diff", [f, Worked.Ws(vars[0])]);
        const dy = Worked.Wc("diff", [f, Worked.Ws(vars[1])]);
        const dxx = Worked.Wc("diff", [f, Worked.Ws(vars[0]), Worked.Wn(2)]);
        const dxy = Worked.Wc("diff", [Worked.Wc("diff", [f, Worked.Ws(vars[0])]), Worked.Ws(vars[1])]);
        const dyy = Worked.Wc("diff", [f, Worked.Ws(vars[1]), Worked.Wn(2)]);
        const computed = Worked.evalAt([dx, dy, dxx, dxy, dyy], vars, point);
        if (computed.error)
            return Worked.refuse(computed.error, computed.failure);
        const v = computed.values;
        const extra = Worked.freeSorted(f, new Set(vars));
        const samples = Symbolic.samples(extra, null);
        let label = null, good = 0;
        try {
            for (const env of samples) {
                const pvals = point.map((p) => new SymbolicCheck().value(p, env));
                if (!pvals.every(Number.isFinite))
                    continue;
                const at = (values) => {
                    const m = new Map(env);
                    vars.forEach((v, k) => m.set(v, values[k]));
                    return new SymbolicCheck().value(f, m);
                };
                const grad = vars.map((varName, k) => SymbolicCheck.derivative((t) => {
                    const q = pvals.slice();
                    q[k] = t;
                    return at(q);
                }, pvals[k]));
                if (!grad.every(Number.isFinite) ||
                    grad.some((g) => Math.abs(g) > 1e-5))
                    return Worked.refuse("not a critical point: grad f is not 0 at P");
                const gx = (x, y) => {
                    const m = new Map(env);
                    m.set(vars[0], x);
                    m.set(vars[1], y);
                    return SymbolicCheck.derivative((t) => {
                        const q = new Map(m);
                        q.set(vars[0], t);
                        return new SymbolicCheck().value(f, q);
                    }, x);
                };
                const gy = (x, y) => {
                    const m = new Map(env);
                    m.set(vars[0], x);
                    m.set(vars[1], y);
                    return SymbolicCheck.derivative((t) => {
                        const q = new Map(m);
                        q.set(vars[1], t);
                        return new SymbolicCheck().value(f, q);
                    }, y);
                };
                const hxx = SymbolicCheck.derivative((t) => gx(t, pvals[1]), pvals[0]);
                const hxy = SymbolicCheck.derivative((t) => gx(pvals[0], t), pvals[1]);
                const hyy = SymbolicCheck.derivative((t) => gy(pvals[0], t), pvals[1]);
                const given = v.map((x) => new SymbolicCheck().value(x, env));
                if (!given.every(Number.isFinite) ||
                    !Symbolic.close(given[2], hxx, 1e-4) ||
                    !Symbolic.close(given[3], hxy, 1e-4) ||
                    !Symbolic.close(given[4], hyy, 1e-4))
                    continue;
                const D = given[2] * given[4] - given[3] * given[3];
                let here;
                if (Math.abs(D) < 1e-9) here = "inconclusive";
                else if (D < 0) here = "saddle point";
                else if (given[2] > 0) here = "local minimum";
                else here = "local maximum";
                if (label === null) label = here;
                else if (label !== here) return Worked.refuse("the test differs at sample values");
                good++;
            }
        } catch (error) { good = 0; }
        if (!good || !label)
            return Worked.refuse("GiAC's answer does not check with numbers, so it is not shown");
        const result = Symbolic.result(label, null, false, false);
        return Worked.captureResult(capture, result, [
            { title: "Gradient at the point", math: MathAst.source(Worked.Wm([v[0], v[1]])) },
            { title: "Hessian matrix", math: MathAst.source({ type: "matrix",
                rows: [[v[2], v[3]], [v[3], v[4]]] }) },
            { title: "Second derivative test", math: label }
        ]);
    }

    static tripleproduct(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 3)
            return Worked.refuse("tripleproduct(u, v, w)");
        const vectors = [];
        for (const arg of args) {
            const inlined = Worked.inlineNode(arg, engine, null);
            const items = Worked.items(inlined);
            if (!items || items.length !== 3)
                return Worked.refuse("each vector has three components: [a, b, c]");
            vectors.push(items);
        }
        const [u, v, w] = vectors;
        const cross = [
            Worked.Wo("-", Worked.Wo("*", v[1], w[2]), Worked.Wo("*", v[2], w[1])),
            Worked.Wo("-", Worked.Wo("*", v[2], w[0]), Worked.Wo("*", v[0], w[2])),
            Worked.Wo("-", Worked.Wo("*", v[0], w[1]), Worked.Wo("*", v[1], w[0]))
        ];
        let dot = null;
        for (let k = 0; k < 3; k++) {
            const term = Worked.Wo("*", Worked.Wg(u[k]), Worked.Wg(cross[k]));
            dot = dot === null ? term : Worked.Wo("+", dot, term);
        }
        const simplified = Worked.evalGiacNode(Worked.Wc("simplify", [dot]));
        const answer = simplified.tree || dot;
        const combined = Worked.Wm(u.concat(v, w));
        const free = Worked.freeSorted(combined, null);
        const samples = Symbolic.samples(free, null);
        let good = 0;
        try {
            for (const env of samples) {
                const check = new SymbolicCheck();
                const U = u.map((x) => check.value(x, env));
                const V = v.map((x) => check.value(x, env));
                const W = w.map((x) => check.value(x, env));
                const want = U[0] * (V[1] * W[2] - V[2] * W[1]) -
                             U[1] * (V[0] * W[2] - V[2] * W[0]) +
                             U[2] * (V[0] * W[1] - V[1] * W[0]);
                const got = check.value(answer, env);
                if (!Number.isFinite(want) || !Number.isFinite(got) ||
                    !Symbolic.close(want, got, 1e-6))
                    continue;
                good++;
            }
        } catch (error) { good = 0; }
        if (!good)
            return Worked.refuse("GiAC's answer does not check with numbers, so it is not shown");
        const shown = Symbolic.shown(answer, new Map(), Worked.Ws("q"), engine, options, exact);
        return Worked.captureResult(capture, shown, [
            { title: "Cross product", math: MathAst.source(Worked.Wm(cross)) },
            { title: "Triple scalar product", math: MathAst.source(answer) }
        ]);
    }

    /* multiintegrate(f, [x, a, b], [y, c, d], ...): the iterated integral,
     * the first bound outermost.  A last argument `polar`, `cylindrical` or
     * `spherical` integrates over r, θ (and z) or ρ, θ, φ: x, y and z in f
     * are written in them, and the Jacobian -- r, or ρ² sin(φ) with φ from
     * the +z axis -- multiplies the integrand; an f already written in the
     * new variables only gains the Jacobian. */
    static multiintegrate(top, engine, options, exact, capture) {
        let args = top.args || [];
        const system = WorkedVector.coordinateSystem(args[args.length - 1]);
        if (system)
            args = args.slice(0, -1);
        if (args.length < 2 || args.length > 4)
            return Worked.refuse("multiintegrate(f, [x, a, b], [y, c, d], ...)");
        const bounds = Worked.parseBounds(args, 1);
        if (!bounds)
            return Worked.refuse("bounds like [x, a, b], [y, c, d] (1 to 3 variables)");
        const names = bounds.map((b) => b.name);
        if (system && (names.length !== system.names.length ||
                       !system.names.every((n) => names.indexOf(n) >= 0)))
            return Worked.refuse(system.name + " coordinates integrate over " +
                                 system.names.join(", "));
        const kept = system ? names.concat(["x", "y", "z"]) : names;
        const written = Worked.inlineNode(args[0], engine, kept);
        if (!written)
            return Worked.refuse("the integrand");
        /* parentheses only where the product needs them: a sum, or a
         * Jacobian that is a product itself */
        const factor = (n) => n.type === "binary" && (n.op === "+" || n.op === "-" ||
                                                      n.op === "*" || n.op === "/")
                            ? Worked.Wg(n) : n;
        const substituted = system ? Worked.replaceSymbols(written, system.map) : null;
        const f = system
            ? Worked.Wo("*", substituted.type === "binary" &&
                             (substituted.op === "+" || substituted.op === "-")
                             ? Worked.Wg(substituted) : substituted,
                        factor(system.jacobian))
            : written;
        const inBounds = bounds.map((b) => ({
            name: b.name,
            lo: Worked.inlineNode(b.lo, engine, names),
            hi: Worked.inlineNode(b.hi, engine, names)
        }));
        if (inBounds.some((b) => !b.lo || !b.hi))
            return Worked.refuse("the bounds");
        const expr = Worked.nestedIntegrate(f, inBounds);
        const result = Worked.coreAnswer(expr, null, options, exact);
        if (!result)
            return Worked.refuse(Symbolic.why || "the multiple integral could not be checked");
        /* [x, y] = [r cos(θ), r sin(θ)]: one equation the paper reads */
        const coordinates = system ? "[" + Array.from(system.map.keys()).join(", ") + "] = [" +
            Array.from(system.map.values()).map((v) => MathAst.source(v)).join(", ") + "]" : "";
        return Worked.captureResult(capture, result, [
            system ? { title: "Coordinates", math: coordinates } : null,
            system ? { title: "Jacobian", math: MathAst.source(system.jacobian) } : null,
            { title: "Integrand", math: MathAst.source(f) },
            { title: "Nested integral", math: MathAst.source(expr) },
            { title: "Value", math: MathAst.source(result.Tree) }
        ]);
    }

    /* The coordinates a last argument names, or null: their variables, how
     * x, y and z are written in them, and the Jacobian. */
    static coordinateSystem(node) {
        if (!node || node.type !== "sym")
            return null;
        const tree = (text) => MathAst.parse(text);
        const plane = new Map([["x", tree("r cos(θ)")], ["y", tree("r sin(θ)")]]);
        if (node.name === "polar")
            return { name: "polar", names: ["r", "θ"], map: plane, jacobian: tree("r") };
        if (node.name === "cylindrical")
            return { name: "cylindrical", names: ["r", "θ", "z"], map: plane,
                     jacobian: tree("r") };
        if (node.name === "spherical")
            return { name: "spherical", names: ["ρ", "θ", "φ"],
                     map: new Map([["x", tree("ρ sin(φ) cos(θ)")],
                                   ["y", tree("ρ sin(φ) sin(θ)")],
                                   ["z", tree("ρ cos(φ)")]]),
                     jacobian: tree("ρ^2 sin(φ)") };
        return null;
    }

    static averagevalue(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length < 2 || args.length > 4)
            return Worked.refuse("averagevalue(f, [x, a, b], [y, c, d], ...)");
        const bounds = Worked.parseBounds(args, 1);
        if (!bounds)
            return Worked.refuse("bounds like [x, a, b], [y, c, d] (1 to 3 variables)");
        const names = bounds.map((b) => b.name);
        const f = Worked.inlineNode(args[0], engine, names);
        const inBounds = bounds.map((b) => ({
            name: b.name,
            lo: Worked.inlineNode(b.lo, engine, names),
            hi: Worked.inlineNode(b.hi, engine, names)
        }));
        if (!f || inBounds.some((b) => !b.lo || !b.hi))
            return Worked.refuse("the function and the bounds");
        const topIntegral = Worked.nestedIntegrate(f, inBounds);
        const volume = Worked.nestedIntegrate(Worked.Wn(1), inBounds);
        const expr = Worked.Wo("/", Worked.Wg(topIntegral), Worked.Wg(volume));
        const result = Worked.coreAnswer(expr, null, options, exact);
        if (!result)
            return Worked.refuse(Symbolic.why || "the average value could not be checked");
        return Worked.captureResult(capture, result, [
            { title: "Integral of the function", math: MathAst.source(topIntegral) },
            { title: "Volume of the region", math: MathAst.source(volume) },
            { title: "Average value", math: MathAst.source(result.Tree) }
        ]);
    }

    static centerofmass(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length < 3 || args.length > 4)
            return Worked.refuse("centerofmass(density, [x, a, b], [y, c, d], ...)");
        const bounds = Worked.parseBounds(args, 1);
        if (!bounds || bounds.length < 2)
            return Worked.refuse("bounds like [x, a, b], [y, c, d] (2 or 3 variables)");
        const names = bounds.map((b) => b.name);
        const rho = Worked.inlineNode(args[0], engine, names);
        const inBounds = bounds.map((b) => ({
            name: b.name,
            lo: Worked.inlineNode(b.lo, engine, names),
            hi: Worked.inlineNode(b.hi, engine, names)
        }));
        if (!rho || inBounds.some((b) => !b.lo || !b.hi))
            return Worked.refuse("the density and the bounds");
        const mass = Worked.nestedIntegrate(rho, inBounds);
        const results = [];
        const moments = [];
        for (const name of names) {
            const moment = Worked.nestedIntegrate(
                Worked.Wo("*", Worked.Ws(name), Worked.Wg(rho)), inBounds);
            moments.push(moment);
            const expr = Worked.Wo("/", Worked.Wg(moment), Worked.Wg(mass));
            const r = Worked.coreAnswer(expr, null, options, exact);
            if (!r)
                return Worked.refuse(Symbolic.why || "the center of mass could not be checked");
            results.push(r);
        }
        const result = Worked.rowResult(results);
        return Worked.captureResult(capture, result, [
            { title: "Mass", math: MathAst.source(mass) },
            { title: "Moments", math: MathAst.source(Worked.Wm(moments)) },
            { title: "Center of mass", math: MathAst.source(result.Tree) }
        ]);
    }

    static surfacearea(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 3)
            return Worked.refuse("surfacearea(f, [x, a, b], [y, c, d])");
        const bounds = Worked.parseBounds(args, 1);
        if (!bounds || bounds.length !== 2)
            return Worked.refuse("bounds like [x, a, b], [y, c, d]");
        const names = bounds.map((b) => b.name);
        const f = Worked.inlineNode(args[0], engine, names);
        const inBounds = bounds.map((b) => ({
            name: b.name,
            lo: Worked.inlineNode(b.lo, engine, names),
            hi: Worked.inlineNode(b.hi, engine, names)
        }));
        if (!f || inBounds.some((b) => !b.lo || !b.hi))
            return Worked.refuse("the function and the bounds");
        const fx = Worked.Wc("diff", [f, Worked.Ws(names[0])]);
        const fy = Worked.Wc("diff", [f, Worked.Ws(names[1])]);
        const squares = Worked.Wo("+",
            Worked.Wo("^", Worked.Wg(fx), Worked.Wn(2)),
            Worked.Wo("^", Worked.Wg(fy), Worked.Wn(2)));
        const integrand = Worked.Wc("sqrt", [Worked.Wo("+", Worked.Wn(1), Worked.Wg(squares))]);
        const expr = Worked.nestedIntegrate(integrand, inBounds);
        const result = Worked.coreAnswer(expr, null, options, exact);
        if (!result)
            return Worked.refuse(Symbolic.why || "the surface area could not be checked");
        return Worked.captureResult(capture, result, [
            { title: "Partials", math: MathAst.source(Worked.Wm([fx, fy])) },
            { title: "Surface element", math: MathAst.source(integrand) },
            { title: "Surface area", math: MathAst.source(result.Tree) }
        ]);
    }


    static lagrange(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 2 && args.length !== 3)
            return Worked.refuse("lagrange(f, constraint, [vars])");
        const fRaw = Worked.inlineNode(args[0], engine, null);
        const cRaw = Worked.inlineNode(args[1], engine, null);
        if (!fRaw || !cRaw)
            return Worked.refuse("the function and the constraint");
        let vars;
        if (args.length === 3) {
            vars = Worked.namesOf(Worked.inlineNode(args[2], engine, null));
        } else {
            const both = { type: "matrix", rows: [[fRaw, cRaw]] };
            vars = Worked.freeSorted(both, null);
        }
        if (!vars || vars.length < 2 || vars.length > 3 ||
            new Set(vars).size !== vars.length)
            return Worked.refuse("two or three variables");
        if (vars.indexOf("lambda") >= 0)
            return Worked.refuse("rename the variable lambda");
        const f = Worked.inlineNode(args[0], engine, vars);
        const constraint = Worked.inlineNode(args[1], engine, vars);
        if (!f || !constraint)
            return Worked.refuse("the function and the constraint");
        const F = constraint.type === "binary" && constraint.op === "="
                ? Worked.Wo("-", constraint.left, constraint.right) : constraint;
        const lam = "lambda";
        const eqs = [];
        for (const v of vars) {
            const df = Worked.Wc("diff", [f, Worked.Ws(v)]);
            const dg = Worked.Wc("diff", [F, Worked.Ws(v)]);
            eqs.push(Worked.Wo("-", df, Worked.Wo("*", Worked.Ws(lam), Worked.Wg(dg))));
        }
        eqs.push(F);
        const giacOf = (node) => StepSource.engine(MathAst.source(node));
        const eqStrs = eqs.map(giacOf);
        if (eqStrs.some((x) => x === null))
            return Worked.refuse("the constraint could not be written for GiAC");
        const unknowns = vars.concat([lam]);
        const request = "solve([" + eqStrs.join(",") + "],[" + unknowns.join(",") + "])";
        let reply;
        try {
            reply = GiacFlow.call({ op: "eval", expr: request,
                                    timeout_ms: Symbolic.timeout });
        } catch (error) {
            return Worked.refuse(String(error.message || error));
        }
        if (!reply || !reply.ok || reply.timeout || !reply.answer)
            return Worked.refuse("GiAC has no answer for this system");
        const read = Symbolic.read(reply.answer);
        if (!read)
            return Worked.refuse("GiAC's answer is not one the paper reads: " + reply.answer);
        const rows = [];
        const collect = (node) => {
            if (!node || node.type !== "matrix")
                return;
            if (node.rows.length === 1 && node.rows[0].length === 1 &&
                node.rows[0][0].type === "matrix") {
                collect(node.rows[0][0]);
                return;
            }
            if (node.rows.length === 1 && node.rows[0].length > 1 &&
                node.rows[0].every((cell) => cell.type === "matrix")) {
                for (const cell of node.rows[0])
                    collect(cell);
                return;
            }
            if (node.rows.length > 1 &&
                node.rows.every((row) => row.length === 1 && row[0].type === "matrix")) {
                for (const row of node.rows)
                    collect(row[0]);
                return;
            }
            rows.push(...node.rows);
        };
        collect(read);
        if (!rows.length)
            return Worked.refuse("no solution found");
        const candidates = rows.filter((row) => row.length === unknowns.length);
        if (!candidates.length)
            return Worked.refuse("no candidate found");
        const extra = Worked.freeSorted({ type: "matrix", rows: [[f, F]] }, new Set(vars));
        const samples = Symbolic.samples(extra, null);
        const points = [];
        for (const row of candidates) {
            const point = row.slice(0, vars.length);
            const lambda = row[vars.length];
            let good = 0;
            try {
                for (const env of samples) {
                    const pvals = point.map((x) => new SymbolicCheck().value(x, env));
                    if (!pvals.every(Number.isFinite))
                        continue;
                    const at = (node, values) => {
                        const m = new Map(env);
                        vars.forEach((v, k) => m.set(v, values[k]));
                        return new SymbolicCheck().value(node, m);
                    };
                    const on = at(F, pvals);
                    const lamVal = new SymbolicCheck().value(lambda, env);
                    const grad = vars.map((v, k) => {
                        const fn = (vals) => at(f, vals);
                        return SymbolicCheck.derivative((t) => {
                            const q = pvals.slice();
                            q[k] = t;
                            return fn(q);
                        }, pvals[k]);
                    });
                    const gradG = vars.map((v, k) => {
                        const fn = (vals) => at(F, vals);
                        return SymbolicCheck.derivative((t) => {
                            const q = pvals.slice();
                            q[k] = t;
                            return fn(q);
                        }, pvals[k]);
                    });
                    if (!Number.isFinite(on) || Math.abs(on) > 1e-5 ||
                        !Number.isFinite(lamVal) ||
                        !grad.every(Number.isFinite) || !gradG.every(Number.isFinite))
                        continue;
                    if (!vars.every((v, k) => Symbolic.close(grad[k], lamVal * gradG[k], 1e-4)))
                        continue;
                    good++;
                }
            } catch (error) { good = 0; }
            if (good)
                points.push(point);
        }
        if (!points.length)
            return Worked.refuse("no candidate checks with numbers");
        const tree = { type: "matrix", rows: points };
        const result = Symbolic.result(Symbolic.text(tree, new Set()), tree, false, false);
        return Worked.captureResult(capture, result, [
            { title: "Constraint", math: MathAst.source(constraint) },
            { title: "Lagrange equations", math: MathAst.source(Worked.Wm(eqs)) },
            { title: "Candidate points", math: MathAst.source(tree) }
        ]);
    }

    static relatedrates(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 4)
            return Worked.refuse("relatedrates(relation, [values], [rates], find)");
        const rel = Worked.inlineNode(args[0], engine, null);
        if (!rel)
            return Worked.refuse("the relation");
        let L, R;
        if (rel.type === "binary" && rel.op === "=") {
            L = rel.left;
            R = rel.right;
        } else {
            L = rel;
            R = Worked.Wn(0);
        }
        const H = Worked.Wo("-", L, R);
        const vars = Worked.freeSorted(H, null).filter((n) => n !== "t");
        if (!vars.length)
            return Worked.refuse("the relation needs at least one variable");
        const valueItems = Worked.items(Worked.inlineNode(args[1], engine, vars));
        const rateItems = Worked.items(Worked.inlineNode(args[2], engine, vars));
        if (!valueItems || !rateItems)
            return Worked.refuse("values like [r = 3, h = 8] and rates like [diff(r, t) = 1/2]");
        const values = new Map(), rates = new Map();
        for (const eq of valueItems) {
            if (!eq || eq.type !== "binary" || eq.op !== "=" ||
                !eq.left || eq.left.type !== "sym" || vars.indexOf(eq.left.name) < 0)
                return Worked.refuse("values like [r = 3, h = 8]");
            values.set(eq.left.name, eq.right);
        }
        const rateName = (node) => {
            if (!node)
                return null;
            if (node.type === "sym")
                return node.name;
            if (node.type === "call" && node.name === "diff" &&
                node.args && node.args.length === 2 &&
                node.args[0] && node.args[0].type === "sym" &&
                node.args[1] && node.args[1].type === "sym")
                return node.args[0].name;
            return null;
        };
        for (const eq of rateItems) {
            if (!eq || eq.type !== "binary" || eq.op !== "=")
                return Worked.refuse("rates like [diff(r, t) = 1/2]");
            const name = rateName(eq.left);
            if (!name || vars.indexOf(name) < 0)
                return Worked.refuse("rates like [diff(r, t) = 1/2]");
            rates.set(name, eq.right);
        }
        const findName = rateName(Worked.inlineNode(args[3], engine, vars));
        if (!findName || vars.indexOf(findName) < 0)
            return Worked.refuse("the rate to find: a variable or diff(V, t)");
        const missing = vars.filter((v) => !values.has(v));
        if (missing.length > 1)
            return Worked.refuse("a value for every variable but one: [r = 3, h = 8]");
        if (missing.length === 1) {
            const m = missing[0];
            const known = new Map(values);
            const Hsub = Worked.replaceSymbols(H, known);
            const solveAst = Worked.Wc("solve",
                [Worked.Wo("=", Hsub, Worked.Wn(0)), Worked.Ws(m)]);
            const solved = Worked.coreAnswer(solveAst, null, options, true);
            if (!solved || !solved.Tree)
                return Worked.refuse("could not find the missing value " + m);
            const roots = Worked.items(solved.Tree) || [solved.Tree];
            let chosen = null, fallback = null;
            for (const root of roots) {
                try {
                    const val = new SymbolicCheck().value(root, new Map());
                    if (!Number.isFinite(val))
                        continue;
                    if (fallback === null)
                        fallback = root;
                    if (val > 0) {
                        chosen = root;
                        break;
                    }
                } catch (error) { /* not a number */ }
            }
            if (chosen === null)
                chosen = fallback;
            if (chosen === null)
                return Worked.refuse("could not find the missing value " + m);
            values.set(m, chosen);
        }
        const point = vars.map((v) => values.get(v));
        const partials = vars.map((v) => Worked.Wc("diff", [H, Worked.Ws(v)]));
        const computed = Worked.evalAt(partials, vars, point);
        if (computed.error)
            return Worked.refuse(computed.error, computed.failure);
        const partialVals = computed.values;
        const targetIndex = vars.indexOf(findName);
        const target = Worked.Ws("__target_rate");
        const terms = [];
        for (let k = 0; k < vars.length; k++) {
            if (k === targetIndex)
                continue;
            const rate = rates.has(vars[k]) ? rates.get(vars[k]) : Worked.Wn(0);
            terms.push(Worked.Wo("*", Worked.Wg(partialVals[k]), Worked.Wg(rate)));
        }
        let sum = null;
        for (const term of terms)
            sum = sum === null ? term : Worked.Wo("+", sum, term);
        const numerator = sum === null ? Worked.Wn(0) : Worked.Wo("-", Worked.Wn(0), sum);
        const coeff = partialVals[targetIndex];
        const solved = Worked.Wo("/", Worked.Wg(numerator), Worked.Wg(coeff));
        const simplified = Worked.evalGiacNode(Worked.Wc("simplify", [solved]));
        const answer = simplified.tree || solved;
        const extra = Worked.freeSorted({
            type: "matrix", rows: [[H, ...point,
                ...[...rates.values()]]] }, new Set(vars.concat(["t"])));
        const samples = Symbolic.samples(extra, null);
        let good = 0;
        try {
            for (const env of samples) {
                const pvals = point.map((x) => new SymbolicCheck().value(x, env));
                if (!pvals.every(Number.isFinite))
                    continue;
                const at = (valuesVec) => {
                    const m = new Map(env);
                    vars.forEach((v, k) => m.set(v, valuesVec[k]));
                    return new SymbolicCheck().value(H, m);
                };
                const grad = vars.map((v, k) => SymbolicCheck.derivative((t) => {
                    const q = pvals.slice();
                    q[k] = t;
                    return at(q);
                }, pvals[k]));
                if (!grad.every(Number.isFinite) || Math.abs(grad[targetIndex]) < 1e-9)
                    continue;
                const rateVals = vars.map((v, k) => {
                    if (k === targetIndex)
                        return new SymbolicCheck().value(answer, env);
                    return rates.has(v) ? new SymbolicCheck().value(rates.get(v), env) : 0;
                });
                if (!rateVals.every(Number.isFinite))
                    continue;
                const dot = grad.reduce((s, g, k) => s + g * rateVals[k], 0);
                const scale = Math.max(1, Math.abs(grad[targetIndex] * rateVals[targetIndex]));
                if (Math.abs(dot) <= 1e-5 * scale)
                    good++;
            }
        } catch (error) { good = 0; }
        if (!good)
            return Worked.refuse("GiAC's answer does not check with numbers, so it is not shown");
        const shown = Symbolic.shown(answer, new Map(), Worked.Ws("q"), engine, options, exact);
        return Worked.captureResult(capture, shown, [
            { title: "Relation", math: MathAst.source(rel) },
            { title: "Partials at the point", math: MathAst.source(Worked.Wm(partialVals)) },
            { title: "Rate", math: MathAst.source(answer) }
        ]);
    }



    // ------------------------------------------------------ lines and planes
    static matrixRows(node) {
        let n = node;
        while (n && n.type === "group")
            n = n.value;
        return n && n.type === "matrix" ? n.rows : null;
    }

    static vecAdd(a, b) { return a.map((x, k) => Worked.Wo("+", x, b[k])); }
    static vecCross(a, b) {
        return [
            Worked.Wo("-", Worked.Wo("*", a[1], b[2]), Worked.Wo("*", a[2], b[1])),
            Worked.Wo("-", Worked.Wo("*", a[2], b[0]), Worked.Wo("*", a[0], b[2])),
            Worked.Wo("-", Worked.Wo("*", a[0], b[1]), Worked.Wo("*", a[1], b[0]))
        ];
    }
    static parseLineNode(node, engine) {
        if (node && node.type === "call" && (node.name === "line" || node.name === "linedir")) {
            const a = node.args || [];
            if (a.length !== 2)
                return null;
            const P = Worked.parseVectorNode(a[0], engine);
            if (!P)
                return null;
            if (node.name === "line") {
                const Q = Worked.parseVectorNode(a[1], engine);
                if (!Q || Q.length !== P.length)
                    return null;
                return { p: P, d: Worked.vecSub(Q, P) };
            }
            const d = Worked.parseVectorNode(a[1], engine);
            if (!d || d.length !== P.length)
                return null;
            return { p: P, d: d };
        }
        const rows = WorkedVector.matrixRows(Worked.inlineNode(node, engine, null));
        if (!rows || rows.length !== 2 || rows[0].length !== rows[1].length ||
            (rows[0].length !== 2 && rows[0].length !== 3))
            return null;
        return { p: rows[0], d: rows[1] };
    }
    static parsePlaneNode(node, engine) {
        if (node && node.type === "call" && (node.name === "plane" || node.name === "planen")) {
            const a = node.args || [];
            const P = a.length ? Worked.parseVectorNode(a[0], engine) : null;
            if (!P || P.length !== 3)
                return null;
            if (node.name === "plane") {
                if (a.length !== 3)
                    return null;
                const Q = Worked.parseVectorNode(a[1], engine);
                const R = Worked.parseVectorNode(a[2], engine);
                if (!Q || !R || Q.length !== 3 || R.length !== 3)
                    return null;
                return { p: P, n: WorkedVector.vecCross(Worked.vecSub(Q, P), Worked.vecSub(R, P)) };
            }
            if (a.length !== 2)
                return null;
            const n = Worked.parseVectorNode(a[1], engine);
            if (!n || n.length !== 3)
                return null;
            return { p: P, n: n };
        }
        const rows = WorkedVector.matrixRows(Worked.inlineNode(node, engine, null));
        if (!rows || rows.length !== 2 || rows[0].length !== 3 || rows[1].length !== 3)
            return null;
        return { p: rows[0], n: rows[1] };
    }
    static line(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 2)
            return Worked.refuse("line(P, Q)");
        const P = Worked.parseVectorNode(args[0], engine);
        const Q = Worked.parseVectorNode(args[1], engine);
        if (!P || !Q || P.length !== Q.length)
            return Worked.refuse("two points of the same dimension");
        const d = Worked.vecSub(Q, P);
        if (!Worked.nonzeroAtSample(d, Worked.freeOfVectors([P, Q])))
            return Worked.refuse("the two points are the same: no line");
        const tree = { type: "matrix", rows: [P.map(Worked.simplifyScalar),
                                               d.map(Worked.simplifyScalar)] };
        const result = Symbolic.result(Symbolic.text(tree, new Set()), tree, false, false);
        return Worked.captureResult(capture, result, [
            { title: "Point", math: MathAst.source(Worked.Wm(P)) },
            { title: "Direction Q - P", math: MathAst.source(Worked.Wm(d)) },
            { title: "Line [point; direction]", math: MathAst.source(tree) }
        ]);
    }

    static linedir(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 2)
            return Worked.refuse("linedir(P, v)");
        const P = Worked.parseVectorNode(args[0], engine);
        const d = Worked.parseVectorNode(args[1], engine);
        if (!P || !d || P.length !== d.length)
            return Worked.refuse("a point and a direction of the same dimension");
        if (!Worked.nonzeroAtSample(d, Worked.freeOfVectors([P, d])))
            return Worked.refuse("the zero vector: no direction");
        const tree = { type: "matrix", rows: [P.map(Worked.simplifyScalar),
                                               d.map(Worked.simplifyScalar)] };
        const result = Symbolic.result(Symbolic.text(tree, new Set()), tree, false, false);
        return Worked.captureResult(capture, result, [
            { title: "Point", math: MathAst.source(Worked.Wm(P)) },
            { title: "Direction", math: MathAst.source(Worked.Wm(d)) },
            { title: "Line [point; direction]", math: MathAst.source(tree) }
        ]);
    }

    static plane(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 3)
            return Worked.refuse("plane(P, Q, R)");
        const P = Worked.parseVectorNode(args[0], engine);
        const Q = Worked.parseVectorNode(args[1], engine);
        const R = Worked.parseVectorNode(args[2], engine);
        if (!P || !Q || !R || P.length !== 3 || Q.length !== 3 || R.length !== 3)
            return Worked.refuse("three points in three dimensions");
        const n = WorkedVector.vecCross(Worked.vecSub(Q, P), Worked.vecSub(R, P));
        if (!Worked.nonzeroAtSample(n, Worked.freeOfVectors([P, Q, R])))
            return Worked.refuse("the points are collinear: no plane");
        const tree = { type: "matrix", rows: [P.map(Worked.simplifyScalar),
                                               n.map(Worked.simplifyScalar)] };
        const result = Symbolic.result(Symbolic.text(tree, new Set()), tree, false, false);
        return Worked.captureResult(capture, result, [
            { title: "Point", math: MathAst.source(Worked.Wm(P)) },
            { title: "Normal (Q - P) x (R - P)", math: MathAst.source(Worked.Wm(n)) },
            { title: "Plane [point; normal]", math: MathAst.source(tree) }
        ]);
    }

    static planen(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 2)
            return Worked.refuse("planen(P, n)");
        const P = Worked.parseVectorNode(args[0], engine);
        const n = Worked.parseVectorNode(args[1], engine);
        if (!P || !n || P.length !== 3 || n.length !== 3)
            return Worked.refuse("a point and a normal in three dimensions");
        if (!Worked.nonzeroAtSample(n, Worked.freeOfVectors([P, n])))
            return Worked.refuse("the zero vector: no normal");
        const tree = { type: "matrix", rows: [P.map(Worked.simplifyScalar),
                                               n.map(Worked.simplifyScalar)] };
        const result = Symbolic.result(Symbolic.text(tree, new Set()), tree, false, false);
        return Worked.captureResult(capture, result, [
            { title: "Point", math: MathAst.source(Worked.Wm(P)) },
            { title: "Normal", math: MathAst.source(Worked.Wm(n)) },
            { title: "Plane [point; normal]", math: MathAst.source(tree) }
        ]);
    }

    static lineeq(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 2)
            return Worked.refuse("lineeq(P, Q)");
        const P = Worked.parseVectorNode(args[0], engine);
        const Q = Worked.parseVectorNode(args[1], engine);
        if (!P || !Q || P.length !== 2 || Q.length !== 2)
            return Worked.refuse("two points in the plane");
        const d = Worked.vecSub(Q, P);
        const n = [Worked.Wo("-", Worked.Wn(0), d[1]), d[0]];
        const x = Worked.Ws("x"), y = Worked.Ws("y");
        const lhs = Worked.Wo("+", Worked.Wo("*", Worked.Wg(n[0]), Worked.Wg(x)),
                              Worked.Wo("*", Worked.Wg(n[1]), Worked.Wg(y)));
        const rhs = Worked.Wo("+", Worked.Wo("*", Worked.Wg(n[0]), Worked.Wg(P[0])),
                              Worked.Wo("*", Worked.Wg(n[1]), Worked.Wg(P[1])));
        const rel = Worked.Wo("=", Worked.simplifyScalar(lhs), Worked.simplifyScalar(rhs));
        const shown = Symbolic.shown(rel, new Map(), Worked.Ws("q"), engine, options, exact);
        return Worked.captureResult(capture, shown, [
            { title: "Direction Q - P", math: MathAst.source(Worked.Wm(d)) },
            { title: "Normal", math: MathAst.source(Worked.Wm(n)) },
            { title: "Equation", math: MathAst.source(rel) }
        ]);
    }

    static lineeqd(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 2)
            return Worked.refuse("lineeqd(P, v)");
        const P = Worked.parseVectorNode(args[0], engine);
        const d = Worked.parseVectorNode(args[1], engine);
        if (!P || !d || P.length !== 2 || d.length !== 2)
            return Worked.refuse("a point and a direction in the plane");
        if (!Worked.nonzeroAtSample(d, Worked.freeOfVectors([P, d])))
            return Worked.refuse("the zero vector: no direction");
        const n = [Worked.Wo("-", Worked.Wn(0), d[1]), d[0]];
        const x = Worked.Ws("x"), y = Worked.Ws("y");
        const lhs = Worked.Wo("+", Worked.Wo("*", Worked.Wg(n[0]), Worked.Wg(x)),
                              Worked.Wo("*", Worked.Wg(n[1]), Worked.Wg(y)));
        const rhs = Worked.Wo("+", Worked.Wo("*", Worked.Wg(n[0]), Worked.Wg(P[0])),
                              Worked.Wo("*", Worked.Wg(n[1]), Worked.Wg(P[1])));
        const rel = Worked.Wo("=", Worked.simplifyScalar(lhs), Worked.simplifyScalar(rhs));
        const shown = Symbolic.shown(rel, new Map(), Worked.Ws("q"), engine, options, exact);
        return Worked.captureResult(capture, shown, [
            { title: "Point", math: MathAst.source(Worked.Wm(P)) },
            { title: "Direction", math: MathAst.source(Worked.Wm(d)) },
            { title: "Equation", math: MathAst.source(rel) }
        ]);
    }

    static planeeq(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 2 && args.length !== 3)
            return Worked.refuse("planeeq(P, n) or planeeq(P, Q, R)");
        let p, n;
        if (args.length === 2) {
            p = Worked.parseVectorNode(args[0], engine);
            n = Worked.parseVectorNode(args[1], engine);
        } else {
            const P = Worked.parseVectorNode(args[0], engine);
            const Q = Worked.parseVectorNode(args[1], engine);
            const R = Worked.parseVectorNode(args[2], engine);
            if (!P || !Q || !R || P.length !== 3 || Q.length !== 3 || R.length !== 3)
                return Worked.refuse("three points in three dimensions");
            p = P;
            n = WorkedVector.vecCross(Worked.vecSub(Q, P), Worked.vecSub(R, P));
        }
        if (!p || !n || p.length !== 3 || n.length !== 3)
            return Worked.refuse("a point and a normal in three dimensions");
        if (!Worked.nonzeroAtSample(n, Worked.freeOfVectors([p, n])))
            return Worked.refuse("the zero vector: no normal");
        const vars = ["x", "y", "z"];
        let lhs = null, rhs = null;
        for (let k = 0; k < 3; k++) {
            const t = Worked.Wo("*", Worked.Wg(n[k]), Worked.Wg(Worked.Ws(vars[k])));
            lhs = lhs === null ? t : Worked.Wo("+", lhs, t);
            const c = Worked.Wo("*", Worked.Wg(n[k]), Worked.Wg(p[k]));
            rhs = rhs === null ? c : Worked.Wo("+", rhs, c);
        }
        const rel = Worked.Wo("=", Worked.simplifyScalar(lhs), Worked.simplifyScalar(rhs));
        const shown = Symbolic.shown(rel, new Map(), Worked.Ws("q"), engine, options, exact);
        return Worked.captureResult(capture, shown, [
            { title: "Point", math: MathAst.source(Worked.Wm(p)) },
            { title: "Normal", math: MathAst.source(Worked.Wm(n)) },
            { title: "Equation", math: MathAst.source(rel) }
        ]);
    }

    static distpointline(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 2)
            return Worked.refuse("distpointline(P, L)");
        const P = Worked.parseVectorNode(args[0], engine);
        const L = WorkedVector.parseLineNode(args[1], engine);
        if (!P || !L || P.length !== L.p.length)
            return Worked.refuse("a point and a line of the same dimension");
        if (!Worked.nonzeroAtSample(L.d, Worked.freeOfVectors([P, L.p, L.d])))
            return Worked.refuse("the line has zero direction");
        const v = Worked.vecSub(P, L.p);
        const num = P.length === 2
            ? Worked.Wc("abs", [Worked.Wo("-",
                Worked.Wo("*", Worked.Wg(v[0]), Worked.Wg(L.d[1])),
                Worked.Wo("*", Worked.Wg(v[1]), Worked.Wg(L.d[0])))])
            : Worked.vecNorm(WorkedVector.vecCross(v, L.d));
        const answer = Worked.simplifyScalar(Worked.Wo("/", Worked.Wg(num),
                                                      Worked.Wg(Worked.vecNorm(L.d))));
        const free = Worked.freeOfVectors([P, L.p, L.d]);
        const ok = Worked.verifyScalarAnswer(answer, free, (env) => {
            const check = new SymbolicCheck();
            const pv = P.map((x) => check.value(x, env));
            const p0 = L.p.map((x) => check.value(x, env));
            const d = L.d.map((x) => check.value(x, env));
            const vv = pv.map((x, k) => x - p0[k]);
            const len = Math.hypot(...d);
            if (P.length === 2)
                return Math.abs(vv[0] * d[1] - vv[1] * d[0]) / len;
            const c = [vv[1] * d[2] - vv[2] * d[1],
                       vv[2] * d[0] - vv[0] * d[2],
                       vv[0] * d[1] - vv[1] * d[0]];
            return Math.hypot(...c) / len;
        });
        if (!ok)
            return Worked.refuse("GiAC's answer does not check with numbers, so it is not shown");
        const shown = Symbolic.shown(answer, new Map(), Worked.Ws("q"), engine, options, exact);
        return Worked.captureResult(capture, shown, [
            { title: "Vector from the line to the point", math: MathAst.source(Worked.Wm(v)) },
            { title: "Distance", math: MathAst.source(answer) }
        ]);
    }

    static distpointplane(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 2)
            return Worked.refuse("distpointplane(P, plane)");
        const P = Worked.parseVectorNode(args[0], engine);
        const pl = WorkedVector.parsePlaneNode(args[1], engine);
        if (!P || !pl || P.length !== 3)
            return Worked.refuse("a point and a plane in three dimensions");
        if (!Worked.nonzeroAtSample(pl.n, Worked.freeOfVectors([P, pl.p, pl.n])))
            return Worked.refuse("the plane has zero normal");
        const v = Worked.vecSub(P, pl.p);
        const num = Worked.Wc("abs", [Worked.vecDot(pl.n, v)]);
        const answer = Worked.simplifyScalar(Worked.Wo("/", Worked.Wg(num),
                                                      Worked.Wg(Worked.vecNorm(pl.n))));
        const free = Worked.freeOfVectors([P, pl.p, pl.n]);
        const ok = Worked.verifyScalarAnswer(answer, free, (env) => {
            const check = new SymbolicCheck();
            const pv = P.map((x) => check.value(x, env));
            const p0 = pl.p.map((x) => check.value(x, env));
            const n = pl.n.map((x) => check.value(x, env));
            const vv = pv.map((x, k) => x - p0[k]);
            const dot = vv.reduce((s, x, k) => s + x * n[k], 0);
            return Math.abs(dot) / Math.hypot(...n);
        });
        if (!ok)
            return Worked.refuse("GiAC's answer does not check with numbers, so it is not shown");
        const shown = Symbolic.shown(answer, new Map(), Worked.Ws("q"), engine, options, exact);
        return Worked.captureResult(capture, shown, [
            { title: "Vector from the plane to the point", math: MathAst.source(Worked.Wm(v)) },
            { title: "Normal", math: MathAst.source(Worked.Wm(pl.n)) },
            { title: "Distance", math: MathAst.source(answer) }
        ]);
    }

    static distlines(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 2)
            return Worked.refuse("distlines(L1, L2)");
        const A = WorkedVector.parseLineNode(args[0], engine);
        const B = WorkedVector.parseLineNode(args[1], engine);
        if (!A || !B || A.p.length !== 3 || B.p.length !== 3)
            return Worked.refuse("two lines in three dimensions");
        const free = Worked.freeOfVectors([A.p, A.d, B.p, B.d]);
        const cross = WorkedVector.vecCross(A.d, B.d);
        if (!Worked.nonzeroAtSample(cross, free)) {
            // parallel: the distance from one point to the other line
            const v = Worked.vecSub(B.p, A.p);
            const num = Worked.vecNorm(WorkedVector.vecCross(v, A.d));
            const answer = Worked.simplifyScalar(Worked.Wo("/", Worked.Wg(num),
                                                          Worked.Wg(Worked.vecNorm(A.d))));
            const shown = Symbolic.shown(answer, new Map(), Worked.Ws("q"), engine, options, exact);
            return Worked.captureResult(capture, shown, [
                { title: "Parallel lines: direction", math: MathAst.source(Worked.Wm(A.d)) },
                { title: "Vector between points", math: MathAst.source(Worked.Wm(v)) },
                { title: "Distance", math: MathAst.source(answer) }
            ]);
        }
        const v = Worked.vecSub(B.p, A.p);
        const num = Worked.Wc("abs", [Worked.vecDot(v, cross)]);
        const answer = Worked.simplifyScalar(Worked.Wo("/", Worked.Wg(num),
                                                      Worked.Wg(Worked.vecNorm(cross))));
        const ok = Worked.verifyScalarAnswer(answer, free, (env) => {
            const check = new SymbolicCheck();
            const a0 = A.p.map((x) => check.value(x, env));
            const ad = A.d.map((x) => check.value(x, env));
            const b0 = B.p.map((x) => check.value(x, env));
            const bd = B.d.map((x) => check.value(x, env));
            const vv = b0.map((x, k) => x - a0[k]);
            const c = [ad[1] * bd[2] - ad[2] * bd[1],
                       ad[2] * bd[0] - ad[0] * bd[2],
                       ad[0] * bd[1] - ad[1] * bd[0]];
            const len = Math.hypot(...c);
            if (len < 1e-12)
                return NaN;
            const dot = vv.reduce((s, x, k) => s + x * c[k], 0);
            return Math.abs(dot) / len;
        });
        if (!ok)
            return Worked.refuse("GiAC's answer does not check with numbers, so it is not shown");
        const shown = Symbolic.shown(answer, new Map(), Worked.Ws("q"), engine, options, exact);
        return Worked.captureResult(capture, shown, [
            { title: "Cross product of directions", math: MathAst.source(Worked.Wm(cross)) },
            { title: "Vector between points", math: MathAst.source(Worked.Wm(v)) },
            { title: "Distance", math: MathAst.source(answer) }
        ]);
    }

    static projectpointline(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 2)
            return Worked.refuse("projectpointline(P, L)");
        const P = Worked.parseVectorNode(args[0], engine);
        const L = WorkedVector.parseLineNode(args[1], engine);
        if (!P || !L || P.length !== L.p.length)
            return Worked.refuse("a point and a line of the same dimension");
        if (!Worked.nonzeroAtSample(L.d, Worked.freeOfVectors([P, L.p, L.d])))
            return Worked.refuse("the line has zero direction");
        const v = Worked.vecSub(P, L.p);
        const t = Worked.Wo("/", Worked.Wg(Worked.vecDot(v, L.d)),
                             Worked.Wg(Worked.vecNormSq(L.d)));
        const foot = L.p.map((x, k) => Worked.Wo("+", x,
            Worked.Wo("*", Worked.Wg(t), Worked.Wg(L.d[k]))));
        const result = Worked.vectorResult(foot);
        return Worked.captureResult(capture, result, [
            { title: "Vector from the line to the point", math: MathAst.source(Worked.Wm(v)) },
            { title: "Parameter t", math: MathAst.source(t) },
            { title: "Projection", math: MathAst.source(result.Tree) }
        ]);
    }

    static projectpointplane(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 2)
            return Worked.refuse("projectpointplane(P, plane)");
        const P = Worked.parseVectorNode(args[0], engine);
        const pl = WorkedVector.parsePlaneNode(args[1], engine);
        if (!P || !pl || P.length !== 3)
            return Worked.refuse("a point and a plane in three dimensions");
        if (!Worked.nonzeroAtSample(pl.n, Worked.freeOfVectors([P, pl.p, pl.n])))
            return Worked.refuse("the plane has zero normal");
        const v = Worked.vecSub(P, pl.p);
        const t = Worked.Wo("/", Worked.Wg(Worked.vecDot(pl.n, v)),
                             Worked.Wg(Worked.vecNormSq(pl.n)));
        const foot = P.map((x, k) => Worked.Wo("-", x,
            Worked.Wo("*", Worked.Wg(t), Worked.Wg(pl.n[k]))));
        const result = Worked.vectorResult(foot);
        return Worked.captureResult(capture, result, [
            { title: "Vector from the plane to the point", math: MathAst.source(Worked.Wm(v)) },
            { title: "Parameter t", math: MathAst.source(t) },
            { title: "Projection", math: MathAst.source(result.Tree) }
        ]);
    }

    static intersectlineplane(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 2)
            return Worked.refuse("intersectlineplane(L, plane)");
        const L = WorkedVector.parseLineNode(args[0], engine);
        const pl = WorkedVector.parsePlaneNode(args[1], engine);
        if (!L || !pl || L.p.length !== 3)
            return Worked.refuse("a line and a plane in three dimensions");
        if (!Worked.nonzeroAtSample(pl.n, Worked.freeOfVectors([L.p, L.d, pl.p, pl.n])))
            return Worked.refuse("the plane has zero normal");
        const den = Worked.vecDot(pl.n, L.d);
        if (!Worked.nonzeroAtSample([den], Worked.freeOfVectors([L.p, L.d, pl.p, pl.n])))
            return Worked.refuse("the line is parallel to the plane");
        const t = Worked.Wo("/", Worked.Wg(Worked.vecDot(pl.n, Worked.vecSub(pl.p, L.p))),
                             Worked.Wg(den));
        const point = L.p.map((x, k) => Worked.Wo("+", x,
            Worked.Wo("*", Worked.Wg(t), Worked.Wg(L.d[k]))));
        const result = Worked.vectorResult(point);
        return Worked.captureResult(capture, result, [
            { title: "Normal dot direction", math: MathAst.source(den) },
            { title: "Parameter t", math: MathAst.source(t) },
            { title: "Intersection", math: MathAst.source(result.Tree) }
        ]);
    }



    // --------------------------------------------------------- vector extras
    static unit(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 1)
            return Worked.refuse("unit(v)");
        const v = Worked.parseVectorNode(args[0], engine);
        if (!v)
            return Worked.refuse("a vector");
        if (!Worked.nonzeroAtSample(v, Worked.freeOfVectors([v])))
            return Worked.refuse("the zero vector has no direction");
        const n = Worked.vecNorm(v);
        const result = Worked.vectorResult(v.map((x) => Worked.Wo("/", x, Worked.Wg(n))));
        return Worked.captureResult(capture, result, [
            { title: "Length", math: MathAst.source(n) },
            { title: "Unit vector", math: MathAst.source(result.Tree) }
        ]);
    }

    static proj(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 2)
            return Worked.refuse("proj(u, v)");
        const u = Worked.parseVectorNode(args[0], engine);
        const v = Worked.parseVectorNode(args[1], engine);
        if (!u || !v || u.length !== v.length)
            return Worked.refuse("two vectors of the same dimension");
        if (!Worked.nonzeroAtSample(v, Worked.freeOfVectors([u, v])))
            return Worked.refuse("the zero vector: no direction");
        const t = Worked.Wo("/", Worked.Wg(Worked.vecDot(u, v)),
                             Worked.Wg(Worked.vecNormSq(v)));
        const result = Worked.vectorResult(v.map((x) => Worked.Wo("*", Worked.Wg(t), Worked.Wg(x))));
        return Worked.captureResult(capture, result, [
            { title: "Dot product", math: MathAst.source(Worked.vecDot(u, v)) },
            { title: "Length squared", math: MathAst.source(Worked.vecNormSq(v)) },
            { title: "Projection", math: MathAst.source(result.Tree) }
        ]);
    }

    static angle(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 2)
            return Worked.refuse("angle(u, v)");
        const u = Worked.parseVectorNode(args[0], engine);
        const v = Worked.parseVectorNode(args[1], engine);
        if (!u || !v || u.length !== v.length)
            return Worked.refuse("two vectors of the same dimension");
        const free = Worked.freeOfVectors([u, v]);
        if (!Worked.nonzeroAtSample(u, free) || !Worked.nonzeroAtSample(v, free))
            return Worked.refuse("the zero vector has no angle");
        const cos = Worked.Wo("/", Worked.Wg(Worked.vecDot(u, v)),
            Worked.Wg(Worked.Wo("*", Worked.Wg(Worked.vecNorm(u)), Worked.Wg(Worked.vecNorm(v)))));
        const answer = Worked.simplifyScalar(Worked.Wc("acos", [cos]));
        const ok = Worked.verifyScalarAnswer(answer, free, (env) => {
            const check = new SymbolicCheck();
            const a = u.map((x) => check.value(x, env));
            const b = v.map((x) => check.value(x, env));
            const dot = a.reduce((s, x, k) => s + x * b[k], 0);
            return Math.acos(dot / (Math.hypot(...a) * Math.hypot(...b)));
        });
        if (!ok)
            return Worked.refuse("GiAC's answer does not check with numbers, so it is not shown");
        const shown = Symbolic.shown(answer, new Map(), Worked.Ws("q"), engine, options, exact);
        return Worked.captureResult(capture, shown, [
            { title: "Dot product", math: MathAst.source(Worked.vecDot(u, v)) },
            { title: "Lengths", math: MathAst.source(Worked.Wm([Worked.vecNorm(u), Worked.vecNorm(v)])) },
            { title: "Angle", math: MathAst.source(answer) }
        ]);
    }

    static dirderivto(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 3 && args.length !== 4)
            return Worked.refuse("dirderivto(f, [vars], P, Q) or dirderivto(f, P, Q)");
        const explicit = args.length === 4;
        let vars;
        if (explicit) {
            vars = Worked.namesOf(Worked.inlineNode(args[1], engine, null));
        } else {
            const f0 = Worked.inlineNode(args[0], engine, null);
            vars = f0 ? Worked.freeSorted(f0, null) : null;
        }
        if (!vars || vars.length < 2 || vars.length > 3 ||
            new Set(vars).size !== vars.length)
            return Worked.refuse("dirderivto needs two or three variables");
        const f = Worked.inlineNode(args[0], engine, vars);
        const pNode = Worked.inlineNode(args[explicit ? 2 : 1], engine, vars);
        const qNode = Worked.inlineNode(args[explicit ? 3 : 2], engine, vars);
        const p = Worked.parsePoint(pNode, vars);
        const q = Worked.parsePoint(qNode, vars);
        if (!f || !p || !q)
            return Worked.refuse("the two points P and Q");
        const direction = Worked.Wm(vars.map((v, k) =>
            Worked.Wo("-", q[k], p[k])));
        const callArgs = explicit
            ? [f, Worked.Wm(vars.map((v) => Worked.Ws(v))), Worked.Wm(p), direction]
            : [f, Worked.Wm(p), direction];
        return Worked.answer(Worked.Wc("dirderiv", callArgs),
                             { names: new Map(), vectors: new Map() },
                             options, exact, capture);
    }

    static implicitdiff(top, engine, options, exact, capture) {
        const args = top.args || [];
        let eqNode, depNode, indepNode = null, pNode;
        if (args.length === 4) {
            if (!args[1] || args[1].type !== "sym" ||
                !args[2] || args[2].type !== "sym")
                return Worked.refuse("implicitdiff(eq, x, y, P)");
            eqNode = args[0]; indepNode = args[1]; depNode = args[2]; pNode = args[3];
        } else if (args.length === 3 && args[2] && args[2].type === "matrix") {
            if (!args[1] || args[1].type !== "sym")
                return Worked.refuse("implicitdiff(eq, y, P) or implicitdiff(eq, x, y, P)");
            eqNode = args[0]; depNode = args[1]; pNode = args[2];
        } else {
            return undefined; // standard implicitdiff(eq, x, y): the core answers it
        }
        const dep = depNode.name;
        let vars;
        if (indepNode) {
            const f0 = Worked.inlineNode(eqNode, engine, null);
            if (!f0)
                return Worked.refuse("the relation");
            vars = Worked.freeSorted(f0, null);
            for (const name of [indepNode.name, dep])
                if (vars.indexOf(name) < 0) vars.push(name);
            vars = Worked.freeSorted({ type: "matrix", rows: [vars.map(Worked.Ws)] }, null);
            if (vars.length !== 2 || vars.indexOf(dep) < 0 || vars.indexOf(indepNode.name) < 0)
                return Worked.refuse("implicitdiff(eq, x, y, P) takes two variables");
        } else {
            const f0 = Worked.inlineNode(eqNode, engine, null);
            if (!f0)
                return Worked.refuse("the relation");
            vars = Worked.freeSorted(f0, null);
            if (vars.length < 2 || vars.length > 3 || vars.indexOf(dep) < 0)
                return Worked.refuse("the relation needs two or three variables including " + dep);
        }
        const indep = indepNode ? [indepNode.name] : vars.filter((v) => v !== dep);
        const eq = Worked.inlineNode(eqNode, engine, vars);
        const pIn = Worked.inlineNode(pNode, engine, vars);
        const point = Worked.parsePoint(pIn, vars);
        if (!eq || !point)
            return Worked.refuse("the relation and a point for its variables");
        const F = eq.type === "binary" && eq.op === "="
                ? Worked.Wo("-", eq.left, eq.right) : eq;
        const nums = indep.map((v) => Worked.Wc("diff", [F, Worked.Ws(v)]));
        const den = Worked.Wc("diff", [F, Worked.Ws(dep)]);
        const computed = Worked.evalAt([F].concat(nums).concat([den]), vars, point);
        if (computed.error)
            return Worked.refuse(computed.error, computed.failure);
        const values = computed.values;
        const extra = Worked.freeSorted({ type: "matrix", rows: [[F, ...point]] },
                                        new Set(vars));
        const samples = Symbolic.samples(extra, null);
        let good = 0;
        try {
            for (const env of samples) {
                const pvals = point.map((p) => new SymbolicCheck().value(p, env));
                if (!pvals.every(Number.isFinite))
                    continue;
                const at = (node, valuesVec) => {
                    const m = new Map(env);
                    vars.forEach((v, k) => m.set(v, valuesVec[k]));
                    return new SymbolicCheck().value(node, m);
                };
                const on = at(F, pvals);
                if (!Number.isFinite(on) || Math.abs(on) > 1e-5)
                    return Worked.refuse("this point is not on the relation");
                const grad = vars.map((v, k) => SymbolicCheck.derivative((t) => {
                    const q = pvals.slice();
                    q[k] = t;
                    return at(F, q);
                }, pvals[k]));
                if (!grad.every(Number.isFinite))
                    continue;
                const di = vars.indexOf(dep);
                if (Math.abs(grad[di]) < 1e-9)
                    return Worked.refuse("denominator 0 at this point: no derivative");
                const denVal = new SymbolicCheck().value(values[values.length - 1], env);
                if (!Number.isFinite(denVal) || Math.abs(denVal) < 1e-9)
                    return Worked.refuse("denominator 0 at this point: no derivative");
                let ok = true;
                for (let k = 0; k < indep.length; k++) {
                    const idx = vars.indexOf(indep[k]);
                    const numVal = new SymbolicCheck().value(values[1 + k], env);
                    const d = -numVal / denVal;
                    if (!Number.isFinite(d) ||
                        Math.abs(grad[idx] + grad[di] * d) > 1e-4 * Math.max(1, Math.abs(grad[idx])))
                        ok = false;
                }
                if (ok) good++;
            }
        } catch (error) { good = 0; }
        if (!good)
            return Worked.refuse("GiAC's answer does not check with numbers, so it is not shown");
        const results = [];
        for (let k = 0; k < indep.length; k++) {
            const expr = Worked.Wo("/",
                Worked.Wg(Worked.Wo("-", Worked.Wn(0), values[1 + k])),
                Worked.Wg(values[values.length - 1]));
            const simplified = Worked.evalGiacNode(Worked.Wc("simplify", [expr]));
            const tree = simplified.tree || expr;
            const shown = Symbolic.shown(tree, new Map(), Worked.Ws("q"),
                                         engine, options, exact);
            if (!shown)
                return Worked.refuse("GiAC's answer is not one the paper reads");
            results.push(shown);
        }
        const result = results.length === 1 ? results[0] : Worked.rowResult(results);
        const steps = [{ title: "The relation", math: MathAst.source(Worked.Wo("=", Worked.Ws("F"), F)) }];
        if (values && values.length)
            steps.push({ title: "Partials at the point", math: MathAst.source(Worked.Wm(values.slice(1))) });
        steps.push({ title: "Implicit derivative", math: MathAst.source(result.Tree) });
        return Worked.captureResult(capture, result, steps);
    }

    static errorprop(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 3 && args.length !== 4)
            return Worked.refuse("errorprop(f, [vars], P, E) or errorprop(f, P, E)");
        const explicit = args.length === 4;
        let vars;
        if (explicit) {
            vars = Worked.namesOf(Worked.inlineNode(args[1], engine, null));
        } else {
            const f0 = Worked.inlineNode(args[0], engine, null);
            vars = f0 ? Worked.freeSorted(f0, null) : null;
        }
        if (!vars || !vars.length || new Set(vars).size !== vars.length)
            return Worked.refuse("the variables");
        const f = Worked.inlineNode(args[0], engine, vars);
        const pArg = args[explicit ? 2 : 1];
        const eArg = args[explicit ? 3 : 2];
        const point = Worked.parsePoint(Worked.inlineNode(pArg, engine, vars), vars);
        const errors = Worked.items(Worked.inlineNode(eArg, engine, vars));
        if (!f || !point || !errors || errors.length !== vars.length)
            return Worked.refuse("a point and one error for each variable");
        const partials = vars.map((v) => Worked.Wc("diff", [f, Worked.Ws(v)]));
        const computed = Worked.evalAt([f].concat(partials), vars, point);
        if (computed.error)
            return Worked.refuse(computed.error, computed.failure);
        const values = computed.values;
        let absDf = null;
        for (let k = 0; k < vars.length; k++) {
            const term = Worked.Wo("*",
                Worked.Wg(Worked.Wc("abs", [values[k + 1]])),
                Worked.Wg(Worked.Wc("abs", [errors[k]])));
            absDf = absDf === null ? term : Worked.Wo("+", absDf, term);
        }
        const extra = Worked.freeSorted(f, new Set(vars));
        const samples = Symbolic.samples(extra, null);
        let good = 0;
        try {
            for (const env of samples) {
                const pvals = point.map((p) => new SymbolicCheck().value(p, env));
                const errVals = errors.map((e) => new SymbolicCheck().value(e, env));
                if (!pvals.every(Number.isFinite) || !errVals.every(Number.isFinite))
                    continue;
                const at = (vals) => {
                    const m = new Map(env);
                    vars.forEach((v, k) => m.set(v, vals[k]));
                    return new SymbolicCheck().value(f, m);
                };
                const grad = vars.map((v, k) => SymbolicCheck.derivative((t) => {
                    const q = pvals.slice();
                    q[k] = t;
                    return at(q);
                }, pvals[k]));
                if (!grad.every(Number.isFinite))
                    continue;
                const want = grad.reduce((s, g, k) => s + Math.abs(g) * Math.abs(errVals[k]), 0);
                const got = new SymbolicCheck().value(absDf, env);
                if (!Number.isFinite(got) || !Symbolic.close(got, want, 1e-5))
                    continue;
                good++;
            }
        } catch (error) { good = 0; }
        if (!good)
            return Worked.refuse("GiAC's answer does not check with numbers, so it is not shown");
        const absF = Worked.Wc("abs", [values[0]]);
        const relative = Worked.Wo("/", Worked.Wg(absDf), Worked.Wg(absF));
        const percent = Worked.Wo("*", Worked.Wg(relative), Worked.Wn(100));
        const results = [];
        for (const tree of [absDf, relative, percent]) {
            const r = Worked.coreAnswer(tree, null, options, exact);
            if (!r)
                return Worked.refuse(Symbolic.why || "the error bound could not be checked");
            results.push(r);
        }
        const result = Worked.rowResult(results);
        return Worked.captureResult(capture, result, [
            { title: "Value at the point", math: MathAst.source(values[0]) },
            { title: "Partials at the point", math: MathAst.source(Worked.Wm(values.slice(1))) },
            { title: "Error [absolute, relative, percent]", math: MathAst.source(result.Tree) }
        ]);
    }
}
