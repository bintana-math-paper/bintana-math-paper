/*
 * WorkedAlgebra -- the worked precalculus and algebra operations: midpoint,
 * slope, distance, completing the square, partial fractions and the
 * trigonometric expansion.  Their shared helpers, the dispatch and the
 * answer checks are in Worked.js.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 */
"use strict";

export class WorkedAlgebra {

    // ------------------------------------------------- precalculus and algebra
    static midpoint(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 2)
            return Worked.refuse("midpoint(P, Q)");
        const P = Worked.parseVectorNode(args[0], engine);
        const Q = Worked.parseVectorNode(args[1], engine);
        if (!P || !Q || P.length !== Q.length)
            return Worked.refuse("two points of the same dimension");
        const sum = P.map((x, k) => Worked.Wo("+", x, Q[k]));
        const mid = sum.map((x) => Worked.Wo("/", Worked.Wg(x), Worked.Wn(2)));
        const result = Worked.vectorResult(mid);
        return Worked.captureResult(capture, result, [
            { title: "Sum of the points", math: MathAst.source(Worked.Wm(sum)) },
            { title: "Midpoint", math: MathAst.source(result.Tree) }
        ]);
    }

    static slope(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 2)
            return Worked.refuse("slope(P, Q)");
        const P = Worked.parseVectorNode(args[0], engine);
        const Q = Worked.parseVectorNode(args[1], engine);
        if (!P || !Q || P.length !== 2 || Q.length !== 2)
            return Worked.refuse("two points in the plane");
        const dx = Worked.Wo("-", Q[0], P[0]);
        const dy = Worked.Wo("-", Q[1], P[1]);
        const free = Worked.freeOfVectors([P, Q]);
        if (!Worked.nonzeroAtSample([dx], free))
            return Worked.refuse("the line is vertical: no slope");
        const answer = Worked.simplifyScalar(Worked.Wo("/", Worked.Wg(dy), Worked.Wg(dx)));
        const ok = Worked.verifyScalarAnswer(answer, free, (env) => {
            const check = new SymbolicCheck();
            const p = P.map((x) => check.value(x, env));
            const q = Q.map((x) => check.value(x, env));
            return (q[1] - p[1]) / (q[0] - p[0]);
        });
        if (!ok)
            return Worked.refuse("GiAC's answer does not check with numbers, so it is not shown");
        const shown = Symbolic.shown(answer, new Map(), Worked.Ws("q"), engine, options, exact);
        return Worked.captureResult(capture, shown, [
            { title: "Rise", math: MathAst.source(dy) },
            { title: "Run", math: MathAst.source(dx) },
            { title: "Slope", math: MathAst.source(answer) }
        ]);
    }

    static distance(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 2)
            return Worked.refuse("distance(P, Q)");
        const P = Worked.parseVectorNode(args[0], engine);
        const Q = Worked.parseVectorNode(args[1], engine);
        if (!P || !Q || P.length !== Q.length)
            return Worked.refuse("two points of the same dimension");
        const answer = Worked.simplifyScalar(Worked.vecNorm(Worked.vecSub(Q, P)));
        const free = Worked.freeOfVectors([P, Q]);
        const ok = Worked.verifyScalarAnswer(answer, free, (env) => {
            const check = new SymbolicCheck();
            const p = P.map((x) => check.value(x, env));
            const q = Q.map((x) => check.value(x, env));
            return Math.hypot(...p.map((x, k) => q[k] - x));
        });
        if (!ok)
            return Worked.refuse("GiAC's answer does not check with numbers, so it is not shown");
        const shown = Symbolic.shown(answer, new Map(), Worked.Ws("q"), engine, options, exact);
        return Worked.captureResult(capture, shown, [
            { title: "Difference vector", math: MathAst.source(Worked.Wm(Worked.vecSub(Q, P))) },
            { title: "Distance", math: MathAst.source(answer) }
        ]);
    }

    static completesquare(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 1 && args.length !== 2)
            return Worked.refuse("completesquare(expr, x)");
        let varName;
        if (args.length === 2) {
            if (!args[1] || args[1].type !== "sym")
                return Worked.refuse("the variable: x");
            varName = args[1].name;
        } else {
            const f0 = Worked.inlineNode(args[0], engine, null);
            const vars = f0 ? Worked.freeSorted(f0, null) : [];
            if (vars.length !== 1)
                return Worked.refuse("the variable: x");
            varName = vars[0];
        }
        const expr = Worked.inlineNode(args[0], engine, [varName]);
        if (!expr)
            return Worked.refuse("the expression");
        const x = Worked.Ws(varName);
        const coeff = (degree) => Worked.evalGiacNode(Worked.Wc("coeff",
            [expr, x, Worked.Wn(degree)]));
        const ca = coeff(2), cb = coeff(1), cc = coeff(0);
        if (ca.error || cb.error || cc.error)
            return Worked.refuse("the expression must be a polynomial in " + varName);
        const a = ca.tree, b = cb.tree, c = cc.tree;
        const free = Worked.freeSorted({ type: "matrix", rows: [[expr]] }, new Set([varName]));
        const samples = Symbolic.samples(free, null);
        let good = 0;
        try {
            for (const env of samples) {
                const av = new SymbolicCheck().value(a, env);
                if (!Number.isFinite(av) || Math.abs(av) < 1e-12)
                    continue;
                good++;
            }
        } catch (error) { good = 0; }
        if (!good)
            return Worked.refuse("not a quadratic in " + varName);
        const half = Worked.simplifyScalar(Worked.Wo("/", Worked.Wg(b),
            Worked.Wg(Worked.Wo("*", Worked.Wn(2), Worked.Wg(a)))));
        const k = Worked.simplifyScalar(Worked.Wo("-", Worked.Wg(c),
            Worked.Wg(Worked.Wo("/", Worked.Wg(Worked.Wo("*", Worked.Wg(b), Worked.Wg(b))),
                                 Worked.Wg(Worked.Wo("*", Worked.Wn(4), Worked.Wg(a)))))));
        const neg = (tree) => {
            const text = MathAst.source(tree);
            return text.length > 0 && (text[0] === "-" || text[0] === "−");
        };
        const positive = (tree) => neg(tree)
            ? Worked.simplifyScalar(Worked.Wo("-", Worked.Wn(0), tree)) : tree;
        const addTerm = (base, term) => neg(term)
            ? Worked.Wo("-", base, positive(term))
            : Worked.Wo("+", base, term);
        const inner = addTerm(x, half);
        const square = Worked.Wo("^", inner, Worked.Wn(2));
        const scaled = MathAst.source(a) === "1" ? square
                     : Worked.Wo("*", a, square);
        const answer = MathAst.source(k) === "0" ? scaled : addTerm(scaled, k);
        let verified = 0;
        try {
            for (const env of samples)
                for (const xv of [0.37, -1.23, 2.11]) {
                    const at = new Map(env);
                    at.set(varName, xv);
                    const want = new SymbolicCheck().value(expr, at);
                    const got = new SymbolicCheck().value(answer, at);
                    if (!Number.isFinite(want) || !Number.isFinite(got) ||
                        !Symbolic.close(want, got, 1e-6))
                        continue;
                    verified++;
                }
        } catch (error) { verified = 0; }
        if (!verified)
            return Worked.refuse("GiAC's answer does not check with numbers, so it is not shown");
        const shown = Symbolic.shown(answer, new Map(), Worked.Ws("q"), engine, options, exact);
        return Worked.captureResult(capture, shown, [
            { title: "Coefficients", math: MathAst.source(Worked.Wm([a, b, c])) },
            { title: "Completed square", math: MathAst.source(answer) }
        ]);
    }

    static partialfractions(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 2 || !args[1] || args[1].type !== "sym")
            return Worked.refuse("partialfractions(expr, x)");
        const varName = args[1].name;
        const expr = Worked.inlineNode(args[0], engine, [varName]);
        if (!expr)
            return Worked.refuse("the expression");
        const x = Worked.Ws(varName);
        const r = Worked.evalGiacNode(Worked.Wc("partfrac", [expr, x]));
        if (r.error)
            return Worked.refuse(r.error, r.failure);
        const answer = r.tree;
        const free = Worked.freeSorted({ type: "matrix", rows: [[expr]] }, new Set([varName]));
        const samples = Symbolic.samples(free, null);
        let good = 0;
        try {
            for (const env of samples)
                for (const xv of [0.37, -1.23, 2.11]) {
                    const at = new Map(env);
                    at.set(varName, xv);
                    const want = new SymbolicCheck().value(expr, at);
                    const got = new SymbolicCheck().value(answer, at);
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
            { title: "Expression", math: MathAst.source(expr) },
            { title: "Partial fractions", math: MathAst.source(answer) }
        ]);
    }

    static trigexpand(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 1)
            return Worked.refuse("trigexpand(expr)");
        const expr = Worked.inlineNode(args[0], engine, null);
        if (!expr)
            return Worked.refuse("the expression");
        const r = Worked.evalGiacNode(Worked.Wc("texpand", [expr]));
        if (r.error)
            return Worked.refuse(r.error, r.failure);
        const answer = r.tree;
        const free = Worked.freeSorted({ type: "matrix", rows: [[expr]] }, null);
        const samples = Symbolic.samples(free, null);
        let good = 0;
        try {
            for (const env of samples) {
                const want = new SymbolicCheck().value(expr, env);
                const got = new SymbolicCheck().value(answer, env);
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
            { title: "Expression", math: MathAst.source(expr) },
            { title: "Expanded", math: MathAst.source(answer) }
        ]);
    }
}
