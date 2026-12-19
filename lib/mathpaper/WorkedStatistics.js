/*
 * WorkedStatistics -- the worked statistics operations: descriptive
 * statistics, quantiles and frequency tables; the normal, binomial, Student
 * t, chi-square, Poisson and F distributions; z, t, chi-square, ANOVA and
 * regression tests.  Their shared helpers, the dispatch and the answer
 * checks are in Worked.js.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 */
"use strict";

export class WorkedStatistics {

    static sumAst(terms) {
        if (!terms.length)
            return Worked.Wn(0);
        return terms.reduce((a, b) => Worked.Wo("+", a, b));
    }

    static correlation(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 2)
            return Worked.refuse("correlation(x, y)");
        const xs = Worked.parseList(args[0], engine);
        const ys = Worked.parseList(args[1], engine);
        if (!xs || !ys || xs.length !== ys.length || xs.length < 2)
            return Worked.refuse("two lists of numbers of the same length (at least 2)");
        const n = xs.length;
        const sx = WorkedStatistics.sumAst(xs);
        const sy = WorkedStatistics.sumAst(ys);
        const sxy = WorkedStatistics.sumAst(xs.map((x, k) => Worked.Wo("*", Worked.Wg(x), Worked.Wg(ys[k]))));
        const sxx = WorkedStatistics.sumAst(xs.map((x) => Worked.Wo("^", Worked.Wg(x), Worked.Wn(2))));
        const syy = WorkedStatistics.sumAst(ys.map((y) => Worked.Wo("^", Worked.Wg(y), Worked.Wn(2))));
        const num = Worked.Wo("-", Worked.Wo("*", Worked.Wn(n), Worked.Wg(sxy)),
                              Worked.Wo("*", Worked.Wg(sx), Worked.Wg(sy)));
        const den = Worked.Wc("sqrt", [Worked.Wo("*",
            Worked.Wg(Worked.Wo("-", Worked.Wo("*", Worked.Wn(n), Worked.Wg(sxx)),
                                Worked.Wo("^", Worked.Wg(sx), Worked.Wn(2)))),
            Worked.Wg(Worked.Wo("-", Worked.Wo("*", Worked.Wn(n), Worked.Wg(syy)),
                                Worked.Wo("^", Worked.Wg(sy), Worked.Wn(2)))))]);
        const answer = Worked.simplifyScalar(Worked.Wo("/", Worked.Wg(num), Worked.Wg(den)));
        const free = Worked.freeOfVectors([xs, ys]);
        const ok = Worked.verifyScalarAnswer(answer, free, (env) => {
            const check = new SymbolicCheck();
            const xv = xs.map((x) => check.value(x, env));
            const yv = ys.map((y) => check.value(y, env));
            const mx = xv.reduce((s, v) => s + v, 0) / n;
            const my = yv.reduce((s, v) => s + v, 0) / n;
            let num = 0, dx = 0, dy = 0;
            for (let k = 0; k < n; k++) {
                num += (xv[k] - mx) * (yv[k] - my);
                dx += (xv[k] - mx) ** 2;
                dy += (yv[k] - my) ** 2;
            }
            return num / Math.sqrt(dx * dy);
        });
        if (!ok)
            return Worked.refuse("GiAC's answer does not check with numbers, so it is not shown");
        const shown = Symbolic.shown(answer, new Map(), Worked.Ws("q"), engine, options, exact);
        return Worked.captureResult(capture, shown, [
            { title: "Sums of x and y", math: MathAst.source(Worked.Wm([sx, sy])) },
            { title: "Sums of squares and products", math: MathAst.source(Worked.Wm([sxx, syy, sxy])) },
            { title: "Correlation", math: MathAst.source(answer) }
        ]);
    }

    static normalpdf(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 1 && args.length !== 3)
            return Worked.refuse("normalpdf(x) or normalpdf(x, mu, sigma)");
        const x = Worked.inlineNode(args[0], engine, null);
        const mu = args.length === 3 ? Worked.inlineNode(args[1], engine, null) : Worked.Wn(0);
        const sigma = args.length === 3 ? Worked.inlineNode(args[2], engine, null) : Worked.Wn(1);
        if (!x || !mu || !sigma)
            return Worked.refuse("the value, mean and standard deviation");
        const z = Worked.Wo("/", Worked.Wg(Worked.Wo("-", x, Worked.Wg(mu))),
                             Worked.Wg(sigma));
        const answer = Worked.Wo("/", Worked.Wg(Worked.Wc("exp",
            [Worked.Wo("-", Worked.Wn(0), Worked.Wg(Worked.Wo("/",
                Worked.Wg(Worked.Wo("^", Worked.Wg(z), Worked.Wn(2))),
                Worked.Wn(2))))])),
            Worked.Wg(Worked.Wo("*", Worked.Wg(sigma),
                Worked.Wg(Worked.Wc("sqrt", [Worked.Wo("*", Worked.Wn(2), Worked.Wg(Worked.Ws("pi")))])))));
        const free = Worked.freeSorted({ type: "matrix", rows: [[x, mu, sigma]] }, null);
        const ok = Worked.verifyScalarAnswer(answer, free, (env) => {
            const check = new SymbolicCheck();
            const xv = check.value(x, env), m = check.value(mu, env), s = check.value(sigma, env);
            if (!(s > 0))
                return NaN;
            return Math.exp(-0.5 * ((xv - m) / s) ** 2) / (s * Math.sqrt(2 * Math.PI));
        });
        if (!ok)
            return Worked.refuse("GiAC's answer does not check with numbers, so it is not shown");
        const shown = Symbolic.shown(answer, new Map(), Worked.Ws("q"), engine, options, exact);
        return Worked.captureResult(capture, shown, [
            { title: "Standard score", math: MathAst.source(z) },
            { title: "Density", math: MathAst.source(answer) }
        ]);
    }

    static normalcdf(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 1 && args.length !== 3)
            return Worked.refuse("normalcdf(x) or normalcdf(x, mu, sigma)");
        const x = Worked.inlineNode(args[0], engine, null);
        const mu = args.length === 3 ? Worked.inlineNode(args[1], engine, null) : Worked.Wn(0);
        const sigma = args.length === 3 ? Worked.inlineNode(args[2], engine, null) : Worked.Wn(1);
        if (!x || !mu || !sigma)
            return Worked.refuse("the value, mean and standard deviation");
        const z = Worked.Wo("/", Worked.Wg(Worked.Wo("-", x, Worked.Wg(mu))),
                             Worked.Wg(Worked.Wo("*", Worked.Wg(sigma),
                                 Worked.Wg(Worked.Wc("sqrt", [Worked.Wn(2)])))));
        const answer = Worked.Wo("*", Worked.Wn(1 / 2),
            Worked.Wg(Worked.Wo("+", Worked.Wn(1), Worked.Wg(Worked.Wc("erf", [z])))));
        const free = Worked.freeSorted({ type: "matrix", rows: [[x, mu, sigma]] }, null);
        const ok = Worked.verifyScalarAnswer(answer, free, (env) => {
            const check = new SymbolicCheck();
            const xv = check.value(x, env), m = check.value(mu, env), s = check.value(sigma, env);
            if (!(s > 0))
                return NaN;
            return 0.5 * (1 + Special.erfDouble((xv - m) / (s * Math.SQRT2)));
        });
        if (!ok)
            return Worked.refuse("GiAC's answer does not check with numbers, so it is not shown");
        const shown = Symbolic.shown(answer, new Map(), Worked.Ws("q"), engine, options, exact);
        return Worked.captureResult(capture, shown, [
            { title: "Standard score", math: MathAst.source(z) },
            { title: "Cumulative probability", math: MathAst.source(answer) }
        ]);
    }

    static binomialpdf(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 3)
            return Worked.refuse("binomialpdf(k, n, p)");
        const kNode = Worked.inlineNode(args[0], engine, null);
        const nNode = Worked.inlineNode(args[1], engine, null);
        const pNode = Worked.inlineNode(args[2], engine, null);
        if (!kNode || !nNode || !pNode)
            return Worked.refuse("the number of successes, trials and probability");
        let k, n;
        try {
            k = new SymbolicCheck().value(kNode, new Map());
            n = new SymbolicCheck().value(nNode, new Map());
        } catch (error) {
            return Worked.refuse("k and n must be whole numbers");
        }
        if (!Number.isInteger(k) || !Number.isInteger(n) || n < 0 || k < 0 || k > n)
            return Worked.refuse("0 <= k <= n, both whole numbers");
        let comb = 1;
        for (let j = 0; j < k; j++)
            comb = comb * (n - j) / (j + 1);
        const pPow = Worked.Wo("^", Worked.Wg(pNode), Worked.Wn(k));
        const qPow = Worked.Wo("^", Worked.Wg(Worked.Wo("-", Worked.Wn(1), Worked.Wg(pNode))),
                                Worked.Wn(n - k));
        const answer = Worked.simplifyScalar(Worked.Wo("*", Worked.Wg(Worked.Wn(comb)),
            Worked.Wg(Worked.Wo("*", Worked.Wg(pPow), Worked.Wg(qPow)))));
        const free = Worked.freeSorted({ type: "matrix", rows: [[pNode]] }, null);
        const ok = Worked.verifyScalarAnswer(answer, free, (env) => {
            const p = new SymbolicCheck().value(pNode, env);
            return comb * Math.pow(p, k) * Math.pow(1 - p, n - k);
        });
        if (!ok)
            return Worked.refuse("GiAC's answer does not check with numbers, so it is not shown");
        const shown = Symbolic.shown(answer, new Map(), Worked.Ws("q"), engine, options, exact);
        return Worked.captureResult(capture, shown, [
            { title: "Binomial coefficient", math: MathAst.source(Worked.Wn(comb)) },
            { title: "Probability", math: MathAst.source(answer) }
        ]);
    }

    static numericList(items) {
        const vals = [];
        try {
            for (const item of items) {
                const v = new SymbolicCheck().value(item, new Map());
                if (!Number.isFinite(v))
                    return null;
                vals.push(v);
            }
        } catch (error) { return null; }
        return vals;
    }

    static statsMean(items, n) {
        return Worked.simplifyScalar(Worked.Wo("/", Worked.Wg(WorkedStatistics.sumAst(items)),
            Worked.Wg(Worked.Wn(n))));
    }

    static statsMoment(items, n, mean, order) {
        const terms = items.map((x) => Worked.Wo("^",
            Worked.Wg(Worked.Wo("-", x, Worked.Wg(mean))), Worked.Wn(order)));
        return Worked.simplifyScalar(Worked.Wo("/", Worked.Wg(WorkedStatistics.sumAst(terms)),
            Worked.Wg(Worked.Wn(n))));
    }

    static covariance(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 2 && args.length !== 3)
            return Worked.refuse("covariance(x, y, sample) or covariance(x, y, population)");
        const xs = Worked.parseList(args[0], engine);
        const ys = Worked.parseList(args[1], engine);
        if (!xs || !ys || xs.length !== ys.length || xs.length < 2)
            return Worked.refuse("two lists of numbers of the same length (at least 2)");
        let population = false;
        if (args.length === 3) {
            const mode = args[2];
            if (!mode || mode.type !== "sym" ||
                (mode.name !== "sample" && mode.name !== "population"))
                return Worked.refuse("the third argument is sample or population");
            population = mode.name === "population";
        }
        const n = xs.length;
        const sx = WorkedStatistics.sumAst(xs);
        const sy = WorkedStatistics.sumAst(ys);
        const sxy = WorkedStatistics.sumAst(xs.map((x, k) =>
            Worked.Wo("*", Worked.Wg(x), Worked.Wg(ys[k]))));
        const num = Worked.Wo("-", Worked.Wo("*", Worked.Wn(n), Worked.Wg(sxy)),
                              Worked.Wo("*", Worked.Wg(sx), Worked.Wg(sy)));
        const answer = Worked.simplifyScalar(Worked.Wo("/", Worked.Wg(num),
            Worked.Wg(Worked.Wn(population ? n * n : n * (n - 1)))));
        const free = Worked.freeOfVectors([xs, ys]);
        const ok = Worked.verifyScalarAnswer(answer, free, (env) => {
            const check = new SymbolicCheck();
            const xv = xs.map((x) => check.value(x, env));
            const yv = ys.map((y) => check.value(y, env));
            const mx = xv.reduce((s, v) => s + v, 0) / n;
            const my = yv.reduce((s, v) => s + v, 0) / n;
            let sum = 0;
            for (let k = 0; k < n; k++)
                sum += (xv[k] - mx) * (yv[k] - my);
            return sum / (population ? n : n - 1);
        });
        if (!ok)
            return Worked.refuse("GiAC's answer does not check with numbers, so it is not shown");
        const mx = WorkedStatistics.statsMean(xs, n);
        const my = WorkedStatistics.statsMean(ys, n);
        const shown = Symbolic.shown(answer, new Map(), Worked.Ws("q"), engine, options, exact);
        return Worked.captureResult(capture, shown, [
            { title: "Means", math: MathAst.source(Worked.Wm([mx, my])) },
            { title: "Sums", math: MathAst.source(Worked.Wm([sx, sy, sxy])) },
            { title: population ? "Population covariance" : "Sample covariance",
              math: MathAst.source(answer) }
        ]);
    }

    static skewness(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 1)
            return Worked.refuse("skewness(data)");
        const xs = Worked.parseList(args[0], engine);
        if (!xs || xs.length < 2)
            return Worked.refuse("a list of numbers (at least 2)");
        const n = xs.length;
        const mean = WorkedStatistics.statsMean(xs, n);
        const m2 = WorkedStatistics.statsMoment(xs, n, mean, 2);
        const m3 = WorkedStatistics.statsMoment(xs, n, mean, 3);
        const answer = Worked.simplifyScalar(Worked.Wo("/", Worked.Wg(m3),
            Worked.Wg(Worked.Wo("*", Worked.Wg(m2),
                Worked.Wg(Worked.Wc("sqrt", [m2]))))));
        const free = Worked.freeOfVectors([xs]);
        const ok = Worked.verifyScalarAnswer(answer, free, (env) => {
            const check = new SymbolicCheck();
            const xv = xs.map((x) => check.value(x, env));
            const mu = xv.reduce((s, v) => s + v, 0) / n;
            const c2 = xv.reduce((s, v) => s + (v - mu) ** 2, 0) / n;
            const c3 = xv.reduce((s, v) => s + (v - mu) ** 3, 0) / n;
            if (!(c2 > 0))
                return NaN;
            return c3 / (c2 * Math.sqrt(c2));
        });
        if (!ok)
            return Worked.refuse("GiAC's answer does not check with numbers, so it is not shown");
        const shown = Symbolic.shown(answer, new Map(), Worked.Ws("q"), engine, options, exact);
        return Worked.captureResult(capture, shown, [
            { title: "Mean", math: MathAst.source(mean) },
            { title: "Central moments", math: MathAst.source(Worked.Wm([m2, m3])) },
            { title: "Skewness", math: MathAst.source(answer) }
        ]);
    }

    static kurtosis(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 1)
            return Worked.refuse("kurtosis(data)");
        const xs = Worked.parseList(args[0], engine);
        if (!xs || xs.length < 2)
            return Worked.refuse("a list of numbers (at least 2)");
        const n = xs.length;
        const mean = WorkedStatistics.statsMean(xs, n);
        const m2 = WorkedStatistics.statsMoment(xs, n, mean, 2);
        const m4 = WorkedStatistics.statsMoment(xs, n, mean, 4);
        const answer = Worked.simplifyScalar(Worked.Wo("-",
            Worked.Wg(Worked.Wo("/", Worked.Wg(m4),
                Worked.Wg(Worked.Wo("^", Worked.Wg(m2), Worked.Wn(2))))),
            Worked.Wn(3)));
        const free = Worked.freeOfVectors([xs]);
        const ok = Worked.verifyScalarAnswer(answer, free, (env) => {
            const check = new SymbolicCheck();
            const xv = xs.map((x) => check.value(x, env));
            const mu = xv.reduce((s, v) => s + v, 0) / n;
            const c2 = xv.reduce((s, v) => s + (v - mu) ** 2, 0) / n;
            const c4 = xv.reduce((s, v) => s + (v - mu) ** 4, 0) / n;
            if (!(c2 > 0))
                return NaN;
            return c4 / (c2 * c2) - 3;
        });
        if (!ok)
            return Worked.refuse("GiAC's answer does not check with numbers, so it is not shown");
        const shown = Symbolic.shown(answer, new Map(), Worked.Ws("q"), engine, options, exact);
        return Worked.captureResult(capture, shown, [
            { title: "Mean", math: MathAst.source(mean) },
            { title: "Central moments", math: MathAst.source(Worked.Wm([m2, m4])) },
            { title: "Excess kurtosis", math: MathAst.source(answer) }
        ]);
    }

    static quantileResult(xs, p, title, engine, options, exact, capture) {
        const vals = WorkedStatistics.numericList(xs);
        if (!vals)
            return Worked.refuse("the data must be numbers");
        const n = xs.length;
        const order = xs.map((item, k) => ({ item: item, value: vals[k] }))
                        .sort((a, b) => a.value - b.value);
        const sorted = order.map((e) => e.item);
        const sortedVals = order.map((e) => e.value);
        const pos = (n - 1) * p;
        const lo = Math.floor(pos), hi = Math.ceil(pos);
        const frac = pos - lo;
        const value = frac === 0 ? sortedVals[lo]
                    : sortedVals[lo] + frac * (sortedVals[hi] - sortedVals[lo]);
        const answer = Worked.Wn(Number(value.toPrecision(12)));
        const free = Worked.freeOfVectors([xs]);
        const ok = Worked.verifyScalarAnswer(answer, free, (env) => {
            const check = new SymbolicCheck();
            const v = xs.map((x) => check.value(x, env)).sort((a, b) => a - b);
            const at = (n - 1) * p;
            const l = Math.floor(at), h = Math.ceil(at);
            return at === l ? v[l] : v[l] + (at - l) * (v[h] - v[l]);
        });
        if (!ok)
            return Worked.refuse("the quantile does not check with numbers");
        const shown = Symbolic.shown(answer, new Map(), Worked.Ws("q"), engine, options, exact);
        return Worked.captureResult(capture, shown, [
            { title: "Ordered data", math: MathAst.source(Worked.Wm(sorted)) },
            { title: "Position (n - 1) p", math: MathAst.source(Worked.Wn(Number(pos.toPrecision(12)))) },
            { title: title, math: MathAst.source(answer) }
        ]);
    }

    static quartile(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 2)
            return Worked.refuse("quartile(data, 1), quartile(data, 2) or quartile(data, 3)");
        const xs = Worked.parseList(args[0], engine);
        if (!xs || xs.length < 1)
            return Worked.refuse("a list of numbers");
        let q;
        try {
            q = new SymbolicCheck().value(args[1], new Map());
        } catch (error) {
            return Worked.refuse("the quartile number 1, 2 or 3");
        }
        if (q !== 1 && q !== 2 && q !== 3)
            return Worked.refuse("the quartile number 1, 2 or 3");
        return WorkedStatistics.quantileResult(xs, q / 4, "Q" + q, engine, options, exact, capture);
    }

    static percentile(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 2)
            return Worked.refuse("percentile(data, p) with 0 <= p <= 100");
        const xs = Worked.parseList(args[0], engine);
        if (!xs || xs.length < 1)
            return Worked.refuse("a list of numbers");
        let p;
        try {
            p = new SymbolicCheck().value(args[1], new Map());
        } catch (error) {
            return Worked.refuse("the percentile must be a number from 0 to 100");
        }
        if (!Number.isFinite(p) || p < 0 || p > 100)
            return Worked.refuse("the percentile must be a number from 0 to 100");
        return WorkedStatistics.quantileResult(xs, p / 100, "Percentile", engine, options, exact, capture);
    }

    static mode(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 1)
            return Worked.refuse("mode(data)");
        const xs = Worked.parseList(args[0], engine);
        if (!xs || xs.length < 1)
            return Worked.refuse("a list of numbers");
        const vals = WorkedStatistics.numericList(xs);
        if (!vals)
            return Worked.refuse("the data must be numbers");
        const groups = new Map();
        xs.forEach((item, k) => {
            const key = vals[k].toPrecision(12);
            if (!groups.has(key))
                groups.set(key, { value: vals[k], items: [] });
            groups.get(key).items.push(item);
        });
        let best = 0;
        for (const group of groups.values())
            best = Math.max(best, group.items.length);
        if (best === 1 && xs.length > 1)
            return Worked.refuse("no value repeats: there is no mode");
        const modes = [];
        for (const group of groups.values())
            if (group.items.length === best)
                modes.push(group.items[0]);
        const result = modes.length === 1
            ? Symbolic.shown(modes[0], new Map(), Worked.Ws("q"), engine, options, exact)
            : Worked.vectorResult(modes);
        if (!result)
            return Worked.refuse("the mode could not be shown");
        const ordered = xs.map((item, k) => ({ item: item, value: vals[k] }))
                          .sort((a, b) => a.value - b.value).map((e) => e.item);
        return Worked.captureResult(capture, result, [
            { title: "Ordered data", math: MathAst.source(Worked.Wm(ordered)) },
            { title: "Mode", math: MathAst.source(result.Tree) }
        ]);
    }

    static binomialcdf(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 3)
            return Worked.refuse("binomialcdf(k, n, p)");
        const kNode = Worked.inlineNode(args[0], engine, null);
        const nNode = Worked.inlineNode(args[1], engine, null);
        const pNode = Worked.inlineNode(args[2], engine, null);
        if (!kNode || !nNode || !pNode)
            return Worked.refuse("the number of successes, trials and probability");
        let k, n;
        try {
            k = new SymbolicCheck().value(kNode, new Map());
            n = new SymbolicCheck().value(nNode, new Map());
        } catch (error) {
            return Worked.refuse("k and n must be whole numbers");
        }
        if (!Number.isInteger(k) || !Number.isInteger(n) || n < 0 || k < 0 || k > n)
            return Worked.refuse("0 <= k <= n, both whole numbers");
        const terms = [];
        let comb = 1;
        for (let j = 0; j <= k; j++) {
            if (j > 0)
                comb = comb * (n - j + 1) / j;
            const pPow = Worked.Wo("^", Worked.Wg(pNode), Worked.Wn(j));
            const qPow = Worked.Wo("^", Worked.Wg(Worked.Wo("-", Worked.Wn(1),
                Worked.Wg(pNode))), Worked.Wn(n - j));
            terms.push(Worked.Wo("*", Worked.Wg(Worked.Wn(comb)),
                Worked.Wg(Worked.Wo("*", Worked.Wg(pPow), Worked.Wg(qPow)))));
        }
        const answer = Worked.simplifyScalar(WorkedStatistics.sumAst(terms));
        const free = Worked.freeSorted({ type: "matrix", rows: [[pNode]] }, null);
        const ok = Worked.verifyScalarAnswer(answer, free, (env) => {
            const p = new SymbolicCheck().value(pNode, env);
            let sum = 0, c = 1;
            for (let j = 0; j <= k; j++) {
                if (j > 0)
                    c = c * (n - j + 1) / j;
                sum += c * Math.pow(p, j) * Math.pow(1 - p, n - j);
            }
            return sum;
        });
        if (!ok)
            return Worked.refuse("GiAC's answer does not check with numbers, so it is not shown");
        const shown = Symbolic.shown(answer, new Map(), Worked.Ws("q"), engine, options, exact);
        return Worked.captureResult(capture, shown, [
            { title: "k, n, p", math: MathAst.source(Worked.Wm([Worked.Wn(k), Worked.Wn(n), pNode])) },
            { title: "Cumulative probability", math: MathAst.source(answer) }
        ]);
    }

    static normalquantile(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 1 && args.length !== 3)
            return Worked.refuse("normalquantile(p) or normalquantile(p, mu, sigma)");
        const pNode = Worked.inlineNode(args[0], engine, null);
        const mu = args.length === 3 ? Worked.inlineNode(args[1], engine, null) : Worked.Wn(0);
        const sigma = args.length === 3 ? Worked.inlineNode(args[2], engine, null) : Worked.Wn(1);
        if (!pNode || !mu || !sigma)
            return Worked.refuse("the probability, mean and standard deviation");
        let p;
        try {
            p = new SymbolicCheck().value(pNode, new Map());
        } catch (error) {
            return Worked.refuse("the probability must be a number from 0 to 1");
        }
        if (!Number.isFinite(p) || p <= 0 || p >= 1)
            return Worked.refuse("the probability must be a number from 0 to 1");
        const cdf = (z) => 0.5 * (1 + Special.erfDouble(z / Math.SQRT2));
        let lo = -8, hi = 8;
        while (cdf(lo) > p && lo > -80) lo *= 2;
        while (cdf(hi) < p && hi < 80) hi *= 2;
        for (let i = 0; i < 120; i++) {
            const mid = (lo + hi) / 2;
            if (cdf(mid) < p) lo = mid; else hi = mid;
        }
        const z = (lo + hi) / 2;
        const answer = Worked.simplifyScalar(Worked.Wo("+", Worked.Wg(mu),
            Worked.Wg(Worked.Wo("*", Worked.Wg(sigma), Worked.Wg(Worked.Wn(Number(z.toPrecision(12))))))));
        const free = Worked.freeSorted({ type: "matrix", rows: [[mu, sigma]] }, null);
        const ok = Worked.verifyScalarAnswer(answer, free, (env) => {
            const check = new SymbolicCheck();
            const m = check.value(mu, env), s = check.value(sigma, env);
            return s > 0 ? m + s * z : NaN;
        });
        if (!ok)
            return Worked.refuse("the quantile does not check with numbers");
        const shown = Symbolic.shown(answer, new Map(), Worked.Ws("q"), engine, options, exact);
        return Worked.captureResult(capture, shown, [
            { title: "Probability", math: MathAst.source(pNode) },
            { title: "Standard quantile", math: MathAst.source(Worked.Wn(Number(z.toPrecision(12)))) },
            { title: "Quantile", math: MathAst.source(answer) }
        ]);
    }

    // ------------------------------------------- statistics: distributions and tests
    static logGamma(x) {
        const g = 7;
        const c = [0.99999999999980993, 676.5203681218851,
                   -1259.1392167224028, 771.32342877765313,
                   -176.61502916214059, 12.507343278686905,
                   -0.13857109526572012, 9.9843695780195716e-6,
                   1.5056327351493116e-7];
        if (x < 0.5)
            return Math.log(Math.PI / Math.sin(Math.PI * x)) - WorkedStatistics.logGamma(1 - x);
        x -= 1;
        let a = c[0];
        const t = x + g + 0.5;
        for (let i = 1; i < c.length; i++)
            a += c[i] / (x + i);
        return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
    }

    static betaCF(a, b, x) {
        const max = 200, eps = 1e-14, tiny = 1e-300;
        const qab = a + b, qap = a + 1, qam = a - 1;
        let c = 1, d = 1 - qab * x / qap;
        if (Math.abs(d) < tiny) d = tiny;
        d = 1 / d;
        let h = d;
        for (let m = 1; m <= max; m++) {
            const m2 = 2 * m;
            let aa = m * (b - m) * x / ((qam + m2) * (a + m2));
            d = 1 + aa * d;
            if (Math.abs(d) < tiny) d = tiny;
            c = 1 + aa / c;
            if (Math.abs(c) < tiny) c = tiny;
            d = 1 / d;
            h *= d * c;
            aa = -(a + m) * (qab + m) * x / ((a + m2) * (qap + m2));
            d = 1 + aa * d;
            if (Math.abs(d) < tiny) d = tiny;
            c = 1 + aa / c;
            if (Math.abs(c) < tiny) c = tiny;
            d = 1 / d;
            const del = d * c;
            h *= del;
            if (Math.abs(del - 1) < eps)
                break;
        }
        return h;
    }

    static regIncompleteBeta(x, a, b) {
        if (x <= 0) return 0;
        if (x >= 1) return 1;
        const bt = Math.exp(WorkedStatistics.logGamma(a + b) - WorkedStatistics.logGamma(a) -
            WorkedStatistics.logGamma(b) + a * Math.log(x) + b * Math.log(1 - x));
        if (x < (a + 1) / (a + b + 2))
            return bt * WorkedStatistics.betaCF(a, b, x) / a;
        return 1 - bt * WorkedStatistics.betaCF(b, a, 1 - x) / b;
    }

    static regIncompleteGammaP(a, x) {
        if (x <= 0) return 0;
        const gln = WorkedStatistics.logGamma(a);
        if (x < a + 1) {
            let ap = a, sum = 1 / a, del = sum;
            for (let n = 1; n <= 200; n++) {
                ap += 1;
                del *= x / ap;
                sum += del;
                if (Math.abs(del) < Math.abs(sum) * 1e-15)
                    break;
            }
            return sum * Math.exp(-x + a * Math.log(x) - gln);
        }
        const tiny = 1e-300;
        let b = x + 1 - a, c = 1 / tiny, d = 1 / b, h = d;
        for (let i = 1; i <= 200; i++) {
            const an = -i * (i - a);
            b += 2;
            d = an * d + b;
            if (Math.abs(d) < tiny) d = tiny;
            c = b + an / c;
            if (Math.abs(c) < tiny) c = tiny;
            d = 1 / d;
            const del = d * c;
            h *= del;
            if (Math.abs(del - 1) < 1e-15)
                break;
        }
        return 1 - Math.exp(-x + a * Math.log(x) - gln) * h;
    }

    static studentPdfValue(x, df) {
        return Math.exp(WorkedStatistics.logGamma((df + 1) / 2) - WorkedStatistics.logGamma(df / 2)) /
               Math.sqrt(df * Math.PI) * Math.pow(1 + x * x / df, -(df + 1) / 2);
    }

    static studentCdfValue(x, df) {
        const ib = WorkedStatistics.regIncompleteBeta(df / (df + x * x), df / 2, 0.5);
        return x >= 0 ? 1 - 0.5 * ib : 0.5 * ib;
    }

    static chiPdfValue(x, df) {
        if (x < 0) return NaN;
        if (x === 0) {
            if (df > 2) return 0;
            if (df === 2) return 0.5;
            return Infinity;
        }
        return Math.exp((df / 2 - 1) * Math.log(x) - x / 2 -
                        (df / 2) * Math.log(2) - WorkedStatistics.logGamma(df / 2));
    }

    static chiCdfValue(x, df) {
        if (x <= 0) return 0;
        return WorkedStatistics.regIncompleteGammaP(df / 2, x / 2);
    }

    static bisectCdf(cdf, p, lo, hi) {
        while (cdf(lo) > p && lo > -1e6) lo *= 2;
        while (cdf(hi) < p && hi < 1e6) hi *= 2;
        for (let i = 0; i < 120; i++) {
            const mid = (lo + hi) / 2;
            if (cdf(mid) < p) lo = mid; else hi = mid;
        }
        return (lo + hi) / 2;
    }

    /* A row of numbers -- a test's [statistic, p-value] -- written with the
     * paper's digits, as a single number is, and ≈ when that rounds one. */
    static numericRowResult(values, engine, options, exact) {
        const digits = Engine.precision();
        const inner = !!(options && options.inner);
        let rounded = false;
        const cells = values.map((v) => {
            /* inside another formula, every digit: it computes with them */
            if (inner)
                return Worked.numericNumberTree(v, true);
            const r = Number(v.toPrecision(digits));
            if (r !== v)
                rounded = true;
            return Worked.numericNumberTree(r);
        });
        const tree = { type: "matrix", rows: [cells] };
        const shown = Symbolic.shown(tree, new Map(), Worked.Ws("q"),
                                     engine, options, exact) ||
                      Symbolic.result(Symbolic.text(tree, new Set()), tree, false, false);
        if (shown && rounded && !exact)
            shown.Approximate = true;
        return shown;
    }

    static studenttpdf(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 2)
            return Worked.refuse("studenttpdf(x, df)");
        const x = Worked.numericArg(args[0], engine, "x must be a number");
        const df = Worked.numericArg(args[1], engine, "df must be a positive number");
        if (x.error || df.error)
            return Worked.refuse(x.error || df.error);
        if (!(df.value > 0))
            return Worked.refuse("df must be a positive number");
        const value = WorkedStatistics.studentPdfValue(x.value, df.value);
        if (!Number.isFinite(value))
            return Worked.refuse("the density is not finite there");
        let ok = true;
        try {
            const g = Special.gammaDouble;
            const expected = g((df.value + 1) / 2) /
                (Math.sqrt(df.value * Math.PI) * g(df.value / 2)) *
                Math.pow(1 + x.value * x.value / df.value, -(df.value + 1) / 2);
            ok = Number.isFinite(expected) && Symbolic.close(value, expected, 1e-8);
        } catch (error) { ok = false; }
        if (!ok)
            return Worked.refuse("the density does not check with numbers");
        const answer = Worked.numericShown(value, engine, options, exact);
        if (!answer)
            return Worked.refuse("the density could not be written");
        return Worked.captureResult(capture, answer, [
            { title: "Parameters", math: MathAst.source(Worked.Wm([
                Worked.numericNumberTree(x.value), Worked.numericNumberTree(df.value)])) },
            { title: "Density", math: MathAst.source(Worked.numericNumberTree(value)) }
        ]);
    }

    static studenttcdf(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 2)
            return Worked.refuse("studenttcdf(x, df)");
        const x = Worked.numericArg(args[0], engine, "x must be a number");
        const df = Worked.numericArg(args[1], engine, "df must be a positive number");
        if (x.error || df.error)
            return Worked.refuse(x.error || df.error);
        if (!(df.value > 0))
            return Worked.refuse("df must be a positive number");
        const value = WorkedStatistics.studentCdfValue(x.value, df.value);
        if (!Number.isFinite(value))
            return Worked.refuse("the probability is not finite there");
        let ok = true;
        try {
            if (Math.abs(x.value) <= 20) {
                const pdf = (t) => WorkedStatistics.studentPdfValue(t, df.value);
                const half = Worked.numericSimpson(pdf, 0, Math.abs(x.value), 1000);
                const expected = x.value >= 0 ? 0.5 + half : 0.5 - half;
                ok = Symbolic.close(value, expected, 2e-6);
            } else {
                ok = Symbolic.close(value + WorkedStatistics.studentCdfValue(-x.value, df.value), 1, 1e-9);
            }
        } catch (error) { ok = false; }
        if (!ok)
            return Worked.refuse("the probability does not check with numbers");
        const answer = Worked.numericShown(value, engine, options, exact);
        if (!answer)
            return Worked.refuse("the probability could not be written");
        return Worked.captureResult(capture, answer, [
            { title: "Parameters", math: MathAst.source(Worked.Wm([
                Worked.numericNumberTree(x.value), Worked.numericNumberTree(df.value)])) },
            { title: "Cumulative probability", math: MathAst.source(Worked.numericNumberTree(value)) }
        ]);
    }

    static studenttquantile(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 2)
            return Worked.refuse("studenttquantile(p, df)");
        const p = Worked.numericArg(args[0], engine, "p must be a number from 0 to 1");
        const df = Worked.numericArg(args[1], engine, "df must be a positive number");
        if (p.error || df.error)
            return Worked.refuse(p.error || df.error);
        if (!(p.value > 0 && p.value < 1) || !(df.value > 0))
            return Worked.refuse("p must be in (0, 1) and df positive");
        const cdf = (t) => WorkedStatistics.studentCdfValue(t, df.value);
        const value = WorkedStatistics.bisectCdf(cdf, p.value, -10, 10);
        if (!Number.isFinite(value) || !Symbolic.close(cdf(value), p.value, 1e-8))
            return Worked.refuse("the quantile does not check with numbers");
        const answer = Worked.numericShown(value, engine, options, exact);
        if (!answer)
            return Worked.refuse("the quantile could not be written");
        return Worked.captureResult(capture, answer, [
            { title: "Probability", math: MathAst.source(Worked.numericNumberTree(p.value)) },
            { title: "Degrees of freedom", math: MathAst.source(Worked.numericNumberTree(df.value)) },
            { title: "Quantile", math: MathAst.source(Worked.numericNumberTree(value)) }
        ]);
    }

    static chisquarepdf(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 2)
            return Worked.refuse("chisquarepdf(x, df)");
        const x = Worked.numericArg(args[0], engine, "x must be a nonnegative number");
        const df = Worked.numericArg(args[1], engine, "df must be a positive number");
        if (x.error || df.error)
            return Worked.refuse(x.error || df.error);
        if (x.value < 0 || !(df.value > 0))
            return Worked.refuse("x >= 0 and df > 0");
        const value = WorkedStatistics.chiPdfValue(x.value, df.value);
        if (!Number.isFinite(value))
            return Worked.refuse("the density is not finite there");
        let ok = true;
        try {
            const g = Special.gammaDouble;
            const expected = x.value === 0 ? value :
                Math.pow(x.value, df.value / 2 - 1) * Math.exp(-x.value / 2) /
                (Math.pow(2, df.value / 2) * g(df.value / 2));
            ok = Number.isFinite(expected) && Symbolic.close(value, expected, 1e-8);
        } catch (error) { ok = false; }
        if (!ok)
            return Worked.refuse("the density does not check with numbers");
        const answer = Worked.numericShown(value, engine, options, exact);
        if (!answer)
            return Worked.refuse("the density could not be written");
        return Worked.captureResult(capture, answer, [
            { title: "Parameters", math: MathAst.source(Worked.Wm([
                Worked.numericNumberTree(x.value), Worked.numericNumberTree(df.value)])) },
            { title: "Density", math: MathAst.source(Worked.numericNumberTree(value)) }
        ]);
    }

    static chisquarecdf(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 2)
            return Worked.refuse("chisquarecdf(x, df)");
        const x = Worked.numericArg(args[0], engine, "x must be a nonnegative number");
        const df = Worked.numericArg(args[1], engine, "df must be a positive number");
        if (x.error || df.error)
            return Worked.refuse(x.error || df.error);
        if (x.value < 0 || !(df.value > 0))
            return Worked.refuse("x >= 0 and df > 0");
        const value = WorkedStatistics.chiCdfValue(x.value, df.value);
        if (!Number.isFinite(value))
            return Worked.refuse("the probability is not finite there");
        let ok = true;
        try {
            if (x.value > 0 && x.value <= 100) {
                const pdf = (t) => WorkedStatistics.chiPdfValue(t, df.value);
                const expected = Worked.numericSimpson(pdf, 0, x.value, 1000);
                ok = Symbolic.close(value, expected, 2e-5);
            } else {
                ok = value >= 0 && value <= 1;
            }
        } catch (error) { ok = false; }
        if (!ok)
            return Worked.refuse("the probability does not check with numbers");
        const answer = Worked.numericShown(value, engine, options, exact);
        if (!answer)
            return Worked.refuse("the probability could not be written");
        return Worked.captureResult(capture, answer, [
            { title: "Parameters", math: MathAst.source(Worked.Wm([
                Worked.numericNumberTree(x.value), Worked.numericNumberTree(df.value)])) },
            { title: "Cumulative probability", math: MathAst.source(Worked.numericNumberTree(value)) }
        ]);
    }

    static chisquarequantile(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 2)
            return Worked.refuse("chisquarequantile(p, df)");
        const p = Worked.numericArg(args[0], engine, "p must be a number from 0 to 1");
        const df = Worked.numericArg(args[1], engine, "df must be a positive number");
        if (p.error || df.error)
            return Worked.refuse(p.error || df.error);
        if (!(p.value > 0 && p.value < 1) || !(df.value > 0))
            return Worked.refuse("p must be in (0, 1) and df positive");
        const cdf = (t) => WorkedStatistics.chiCdfValue(t, df.value);
        const value = WorkedStatistics.bisectCdf(cdf, p.value, 0, 10);
        if (!Number.isFinite(value) || !Symbolic.close(cdf(value), p.value, 1e-8))
            return Worked.refuse("the quantile does not check with numbers");
        const answer = Worked.numericShown(value, engine, options, exact);
        if (!answer)
            return Worked.refuse("the quantile could not be written");
        return Worked.captureResult(capture, answer, [
            { title: "Probability", math: MathAst.source(Worked.numericNumberTree(p.value)) },
            { title: "Degrees of freedom", math: MathAst.source(Worked.numericNumberTree(df.value)) },
            { title: "Quantile", math: MathAst.source(Worked.numericNumberTree(value)) }
        ]);
    }

    static binomialquantile(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 3)
            return Worked.refuse("binomialquantile(prob, n, p)");
        const prob = Worked.numericArg(args[0], engine, "prob must be in (0, 1]");
        const nArg = Worked.numericArg(args[1], engine, "n must be a whole number");
        const pArg = Worked.numericArg(args[2], engine, "p must be in [0, 1]");
        if (prob.error || nArg.error || pArg.error)
            return Worked.refuse(prob.error || nArg.error || pArg.error);
        const probValue = prob.value, n = nArg.value, p = pArg.value;
        if (!(probValue > 0 && probValue <= 1) || !Number.isInteger(n) || n < 0 ||
            p < 0 || p > 1)
            return Worked.refuse("prob in (0, 1], n a whole number, p in [0, 1]");
        const cdf = (k) => {
            let sum = 0, comb = 1;
            for (let j = 0; j <= k; j++) {
                if (j > 0) comb = comb * (n - j + 1) / j;
                sum += comb * Math.pow(p, j) * Math.pow(1 - p, n - j);
            }
            return sum;
        };
        let k = 0;
        while (k < n && cdf(k) < probValue) k++;
        const ok = cdf(k) >= probValue - 1e-12 && (k === 0 || cdf(k - 1) < probValue + 1e-12);
        if (!ok)
            return Worked.refuse("the quantile does not check with numbers");
        const answer = Worked.numericShown(k, engine, options, exact);
        if (!answer)
            return Worked.refuse("the quantile could not be written");
        return Worked.captureResult(capture, answer, [
            { title: "Parameters", math: MathAst.source(Worked.Wm([
                Worked.numericNumberTree(probValue), Worked.numericNumberTree(n),
                Worked.numericNumberTree(p)])) },
            { title: "Cumulative probability", math: MathAst.source(Worked.numericNumberTree(cdf(k))) },
            { title: "Quantile", math: MathAst.source(Worked.numericNumberTree(k)) }
        ]);
    }

    static frequencytable(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 1)
            return Worked.refuse("frequencytable(data)");
        const xs = Worked.parseList(args[0], engine);
        if (!xs || xs.length < 1)
            return Worked.refuse("a list of numbers");
        const vals = WorkedStatistics.numericList(xs);
        if (!vals)
            return Worked.refuse("the data must be numbers");
        const n = xs.length;
        const groups = new Map();
        xs.forEach((item, k) => {
            const key = vals[k].toPrecision(12);
            if (!groups.has(key))
                groups.set(key, { value: vals[k], item: item, count: 0 });
            groups.get(key).count++;
        });
        const ordered = [...groups.values()].sort((a, b) => a.value - b.value);
        const rows = ordered.map((g) => [
            g.item,
            Worked.Wn(g.count),
            Worked.simplifyScalar(Worked.Wo("/", Worked.Wg(Worked.Wn(g.count)),
                Worked.Wg(Worked.Wn(n))))
        ]);
        const tree = { type: "matrix", rows: rows };
        const result = Symbolic.shown(tree, new Map(), Worked.Ws("q"),
                                      engine, options, exact);
        if (!result)
            return Worked.refuse("the table could not be written");
        return Worked.captureResult(capture, result, [
            { title: "Ordered data", math: MathAst.source(Worked.Wm(
                xs.map((item, k) => ({ item: item, value: vals[k] }))
                  .sort((a, b) => a.value - b.value).map((e) => e.item))) },
            { title: "Frequency table", math: MathAst.source(tree) }
        ]);
    }

    static statsTailArg(node, engine) {
        if (!node)
            return { tail: "two" };
        if (!node || node.type !== "sym" ||
            ["two", "less", "greater"].indexOf(node.name) < 0)
            return { error: "the tail is two, less or greater" };
        return { tail: node.name };
    }

    static ztest(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 3 && args.length !== 4)
            return Worked.refuse("ztest(data, mu0, sigma, two)");
        const xs = Worked.parseList(args[0], engine);
        if (!xs || xs.length < 2)
            return Worked.refuse("a list of numbers (at least 2)");
        const vals = WorkedStatistics.numericList(xs);
        if (!vals)
            return Worked.refuse("the data must be numbers");
        const mu0 = Worked.numericArg(args[1], engine, "mu0 must be a number");
        const sigma = Worked.numericArg(args[2], engine, "sigma must be positive");
        const tail = WorkedStatistics.statsTailArg(args[3], engine);
        if (mu0.error || sigma.error || tail.error)
            return Worked.refuse(mu0.error || sigma.error || tail.error);
        if (!(sigma.value > 0))
            return Worked.refuse("sigma must be positive");
        const n = vals.length;
        const mean = vals.reduce((s, v) => s + v, 0) / n;
        const stat = (mean - mu0.value) / (sigma.value / Math.sqrt(n));
        const phi = (z) => 0.5 * (1 + Special.erfDouble(z / Math.SQRT2));
        let p = tail.tail === "greater" ? 1 - phi(stat)
              : tail.tail === "less" ? phi(stat)
              : 2 * (1 - phi(Math.abs(stat)));
        p = Math.max(0, Math.min(1, p));
        if (!Number.isFinite(stat) || !Number.isFinite(p))
            return Worked.refuse("the test does not check with numbers");
        const result = WorkedStatistics.numericRowResult([stat, p], engine, options, exact);
        return Worked.captureResult(capture, result, [
            { title: "Mean", math: MathAst.source(Worked.numericNumberTree(mean)) },
            { title: "Test statistic", math: MathAst.source(Worked.numericNumberTree(stat)) },
            { title: "p-value", math: MathAst.source(Worked.numericNumberTree(p)) }
        ]);
    }

    static ttest(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 2 && args.length !== 3)
            return Worked.refuse("ttest(data, mu0, two)");
        const xs = Worked.parseList(args[0], engine);
        if (!xs || xs.length < 2)
            return Worked.refuse("a list of numbers (at least 2)");
        const vals = WorkedStatistics.numericList(xs);
        if (!vals)
            return Worked.refuse("the data must be numbers");
        const mu0 = Worked.numericArg(args[1], engine, "mu0 must be a number");
        const tail = WorkedStatistics.statsTailArg(args[2], engine);
        if (mu0.error || tail.error)
            return Worked.refuse(mu0.error || tail.error);
        const n = vals.length;
        const mean = vals.reduce((s, v) => s + v, 0) / n;
        const variance = vals.reduce((s, v) => s + (v - mean) ** 2, 0) / (n - 1);
        if (!(variance > 0))
            return Worked.refuse("the sample variance is 0");
        const stat = (mean - mu0.value) / Math.sqrt(variance / n);
        const df = n - 1;
        const cdf = (t) => WorkedStatistics.studentCdfValue(t, df);
        let p = tail.tail === "greater" ? 1 - cdf(stat)
              : tail.tail === "less" ? cdf(stat)
              : 2 * (1 - cdf(Math.abs(stat)));
        p = Math.max(0, Math.min(1, p));
        if (!Number.isFinite(stat) || !Number.isFinite(p))
            return Worked.refuse("the test does not check with numbers");
        const result = WorkedStatistics.numericRowResult([stat, p], engine, options, exact);
        return Worked.captureResult(capture, result, [
            { title: "Mean", math: MathAst.source(Worked.numericNumberTree(mean)) },
            { title: "Degrees of freedom", math: MathAst.source(Worked.numericNumberTree(df)) },
            { title: "Test statistic", math: MathAst.source(Worked.numericNumberTree(stat)) },
            { title: "p-value", math: MathAst.source(Worked.numericNumberTree(p)) }
        ]);
    }

    static chi2test(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 2)
            return Worked.refuse("chi2test(observed, expected)");
        const obsList = Worked.parseList(args[0], engine);
        if (!obsList || obsList.length < 2)
            return Worked.refuse("observed counts (at least 2)");
        const obs = WorkedStatistics.numericList(obsList);
        if (!obs)
            return Worked.refuse("the observed counts must be numbers");
        let expList = Worked.parseList(args[1], engine);
        let exp;
        if (expList) {
            exp = WorkedStatistics.numericList(expList);
        } else {
            const e = Worked.numericArg(args[1], engine, "expected counts");
            exp = e.error ? null : obs.map(() => e.value);
        }
        if (!exp || exp.length !== obs.length || exp.some((v) => !(v > 0)))
            return Worked.refuse("expected counts of the same length, all positive");
        let stat = 0;
        for (let k = 0; k < obs.length; k++)
            stat += (obs[k] - exp[k]) ** 2 / exp[k];
        const df = obs.length - 1;
        const p = 1 - WorkedStatistics.chiCdfValue(stat, df);
        if (!Number.isFinite(stat) || !Number.isFinite(p))
            return Worked.refuse("the test does not check with numbers");
        const result = WorkedStatistics.numericRowResult([stat, p], engine, options, exact);
        return Worked.captureResult(capture, result, [
            { title: "Test statistic", math: MathAst.source(Worked.numericNumberTree(stat)) },
            { title: "Degrees of freedom", math: MathAst.source(Worked.numericNumberTree(df)) },
            { title: "p-value", math: MathAst.source(Worked.numericNumberTree(p)) }
        ]);
    }

    static poissonpdf(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 2)
            return Worked.refuse("poissonpdf(k, lambda)");
        const kArg = Worked.numericArg(args[0], engine, "k must be a whole number");
        const lambda = Worked.inlineNode(args[1], engine, null);
        if (kArg.error || !lambda)
            return Worked.refuse(kArg.error || "lambda");
        if (!Number.isInteger(kArg.value) || kArg.value < 0)
            return Worked.refuse("k must be a nonnegative whole number");
        const k = kArg.value;
        let fact = 1;
        for (let j = 2; j <= k; j++) fact *= j;
        const pow = k === 0 ? Worked.Wn(1) : Worked.Wo("^", Worked.Wg(lambda), Worked.Wn(k));
        const answer = Worked.simplifyScalar(Worked.Wo("/", Worked.Wg(Worked.Wo("*",
            Worked.Wg(Worked.Wc("exp", [Worked.Wo("-", Worked.Wn(0), Worked.Wg(lambda))])),
            Worked.Wg(pow))), Worked.Wg(Worked.Wn(fact))));
        const free = Worked.freeSorted({ type: "matrix", rows: [[lambda]] }, null);
        const ok = Worked.verifyScalarAnswer(answer, free, (env) => {
            const lam = new SymbolicCheck().value(lambda, env);
            return lam > 0 ? Math.exp(-lam) * Math.pow(lam, k) / fact : NaN;
        });
        if (!ok)
            return Worked.refuse("GiAC's answer does not check with numbers, so it is not shown");
        const shown = Symbolic.shown(answer, new Map(), Worked.Ws("q"), engine, options, exact);
        return Worked.captureResult(capture, shown, [
            { title: "Parameters", math: MathAst.source(Worked.Wm([Worked.Wn(k), lambda])) },
            { title: "Probability", math: MathAst.source(answer) }
        ]);
    }

    static poissoncdf(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 2)
            return Worked.refuse("poissoncdf(k, lambda)");
        const kArg = Worked.numericArg(args[0], engine, "k must be a whole number");
        const lambda = Worked.inlineNode(args[1], engine, null);
        if (kArg.error || !lambda)
            return Worked.refuse(kArg.error || "lambda");
        if (!Number.isInteger(kArg.value) || kArg.value < 0)
            return Worked.refuse("k must be a nonnegative whole number");
        const k = kArg.value;
        let fact = 1;
        const terms = [];
        for (let j = 0; j <= k; j++) {
            if (j > 0) fact *= j;
            const pow = j === 0 ? Worked.Wn(1) : Worked.Wo("^", Worked.Wg(lambda), Worked.Wn(j));
            terms.push(Worked.Wo("/", Worked.Wg(Worked.Wo("*",
                Worked.Wg(Worked.Wc("exp", [Worked.Wo("-", Worked.Wn(0), Worked.Wg(lambda))])),
                Worked.Wg(pow))), Worked.Wg(Worked.Wn(fact))));
        }
        const answer = Worked.simplifyScalar(WorkedStatistics.sumAst(terms));
        const free = Worked.freeSorted({ type: "matrix", rows: [[lambda]] }, null);
        const ok = Worked.verifyScalarAnswer(answer, free, (env) => {
            const lam = new SymbolicCheck().value(lambda, env);
            if (!(lam > 0)) return NaN;
            let sum = 0, f = 1;
            for (let j = 0; j <= k; j++) {
                if (j > 0) f *= j;
                sum += Math.exp(-lam) * Math.pow(lam, j) / f;
            }
            return sum;
        });
        if (!ok)
            return Worked.refuse("GiAC's answer does not check with numbers, so it is not shown");
        const shown = Symbolic.shown(answer, new Map(), Worked.Ws("q"), engine, options, exact);
        return Worked.captureResult(capture, shown, [
            { title: "Parameters", math: MathAst.source(Worked.Wm([Worked.Wn(k), lambda])) },
            { title: "Cumulative probability", math: MathAst.source(answer) }
        ]);
    }

    static poissonquantile(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 2)
            return Worked.refuse("poissonquantile(prob, lambda)");
        const prob = Worked.numericArg(args[0], engine, "prob must be in (0, 1]");
        const lambda = Worked.numericArg(args[1], engine, "lambda must be positive");
        if (prob.error || lambda.error)
            return Worked.refuse(prob.error || lambda.error);
        const p = prob.value, lam = lambda.value;
        if (!(p > 0 && p <= 1) || !(lam > 0))
            return Worked.refuse("prob in (0, 1] and lambda > 0");
        const cdf = (k) => {
            let sum = 0, f = 1;
            for (let j = 0; j <= k; j++) {
                if (j > 0) f *= j;
                sum += Math.exp(-lam) * Math.pow(lam, j) / f;
            }
            return sum;
        };
        let k = 0;
        while (k < 10000 && cdf(k) < p) k++;
        if (k >= 10000 || !(cdf(k) >= p - 1e-12))
            return Worked.refuse("the quantile does not check with numbers");
        const answer = Worked.numericShown(k, engine, options, exact);
        if (!answer)
            return Worked.refuse("the quantile could not be written");
        return Worked.captureResult(capture, answer, [
            { title: "Parameters", math: MathAst.source(Worked.Wm([
                Worked.numericNumberTree(p), Worked.numericNumberTree(lam)])) },
            { title: "Cumulative probability", math: MathAst.source(Worked.numericNumberTree(cdf(k))) },
            { title: "Quantile", math: MathAst.source(Worked.numericNumberTree(k)) }
        ]);
    }

    static ttest2(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 2 && args.length !== 3)
            return Worked.refuse("ttest2(a, b, two)");
        const xs = Worked.parseList(args[0], engine);
        const ys = Worked.parseList(args[1], engine);
        if (!xs || !ys || xs.length < 2 || ys.length < 2)
            return Worked.refuse("two lists of numbers (at least 2 each)");
        const xv = WorkedStatistics.numericList(xs), yv = WorkedStatistics.numericList(ys);
        if (!xv || !yv)
            return Worked.refuse("the data must be numbers");
        const tail = WorkedStatistics.statsTailArg(args[2], engine);
        if (tail.error)
            return Worked.refuse(tail.error);
        const n1 = xv.length, n2 = yv.length;
        const m1 = xv.reduce((s, v) => s + v, 0) / n1;
        const m2 = yv.reduce((s, v) => s + v, 0) / n2;
        const v1 = xv.reduce((s, v) => s + (v - m1) ** 2, 0) / (n1 - 1);
        const v2 = yv.reduce((s, v) => s + (v - m2) ** 2, 0) / (n2 - 1);
        const a = v1 / n1, b = v2 / n2;
        const se = Math.sqrt(a + b);
        if (!(se > 0))
            return Worked.refuse("the standard error is 0");
        const stat = (m1 - m2) / se;
        const df = (a + b) ** 2 / (a * a / (n1 - 1) + b * b / (n2 - 1));
        const cdf = (t) => WorkedStatistics.studentCdfValue(t, df);
        let p = tail.tail === "greater" ? 1 - cdf(stat)
              : tail.tail === "less" ? cdf(stat)
              : 2 * (1 - cdf(Math.abs(stat)));
        p = Math.max(0, Math.min(1, p));
        if (!Number.isFinite(stat) || !Number.isFinite(df) || !Number.isFinite(p))
            return Worked.refuse("the test does not check with numbers");
        const result = WorkedStatistics.numericRowResult([stat, p], engine, options, exact);
        return Worked.captureResult(capture, result, [
            { title: "Means", math: MathAst.source(Worked.Wm([
                Worked.numericNumberTree(m1), Worked.numericNumberTree(m2)])) },
            { title: "Degrees of freedom", math: MathAst.source(Worked.numericNumberTree(df)) },
            { title: "Test statistic", math: MathAst.source(Worked.numericNumberTree(stat)) },
            { title: "p-value", math: MathAst.source(Worked.numericNumberTree(p)) }
        ]);
    }

    static chi2independence(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 1)
            return Worked.refuse("chi2independence(observed)");
        const rows = Worked.parseMatrixNode(args[0], engine);
        if (!rows || rows.length < 2 || rows[0].length < 2)
            return Worked.refuse("a table with at least 2 rows and 2 columns");
        const vals = Worked.numericRows(rows, new Map());
        if (!Worked.allFinite(vals) || vals.some((row) => row.some((v) => v < 0)))
            return Worked.refuse("the observed counts must be nonnegative numbers");
        const r = vals.length, c = vals[0].length;
        const rowTotals = vals.map((row) => row.reduce((s, v) => s + v, 0));
        const colTotals = vals[0].map((_, j) => vals.reduce((s, row) => s + row[j], 0));
        const total = rowTotals.reduce((s, v) => s + v, 0);
        if (!(total > 0))
            return Worked.refuse("the table is empty");
        const expected = [];
        let stat = 0;
        for (let i = 0; i < r; i++) {
            expected.push([]);
            for (let j = 0; j < c; j++) {
                const e = rowTotals[i] * colTotals[j] / total;
                expected[i].push(e);
                if (!(e > 0))
                    return Worked.refuse("a row or column total is 0");
                stat += (vals[i][j] - e) ** 2 / e;
            }
        }
        const df = (r - 1) * (c - 1);
        const p = 1 - WorkedStatistics.chiCdfValue(stat, df);
        if (!Number.isFinite(stat) || !Number.isFinite(p))
            return Worked.refuse("the test does not check with numbers");
        const result = WorkedStatistics.numericRowResult([stat, p], engine, options, exact);
        return Worked.captureResult(capture, result, [
            { title: "Expected counts", math: MathAst.source(Worked.numericMatrix(expected)) },
            { title: "Test statistic", math: MathAst.source(Worked.numericNumberTree(stat)) },
            { title: "Degrees of freedom", math: MathAst.source(Worked.numericNumberTree(df)) },
            { title: "p-value", math: MathAst.source(Worked.numericNumberTree(p)) }
        ]);
    }

    static ztest2(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 4 && args.length !== 5)
            return Worked.refuse("ztest2(a, b, sigma1, sigma2, two)");
        const xs = Worked.parseList(args[0], engine);
        const ys = Worked.parseList(args[1], engine);
        if (!xs || !ys || xs.length < 2 || ys.length < 2)
            return Worked.refuse("two lists of numbers (at least 2 each)");
        const xv = WorkedStatistics.numericList(xs), yv = WorkedStatistics.numericList(ys);
        if (!xv || !yv)
            return Worked.refuse("the data must be numbers");
        const s1 = Worked.numericArg(args[2], engine, "sigma1 must be positive");
        const s2 = Worked.numericArg(args[3], engine, "sigma2 must be positive");
        const tail = WorkedStatistics.statsTailArg(args[4], engine);
        if (s1.error || s2.error || tail.error)
            return Worked.refuse(s1.error || s2.error || tail.error);
        if (!(s1.value > 0) || !(s2.value > 0))
            return Worked.refuse("sigma1 and sigma2 must be positive");
        const n1 = xv.length, n2 = yv.length;
        const m1 = xv.reduce((s, v) => s + v, 0) / n1;
        const m2 = yv.reduce((s, v) => s + v, 0) / n2;
        const se = Math.sqrt(s1.value ** 2 / n1 + s2.value ** 2 / n2);
        const stat = (m1 - m2) / se;
        const phi = (z) => 0.5 * (1 + Special.erfDouble(z / Math.SQRT2));
        let p = tail.tail === "greater" ? 1 - phi(stat)
              : tail.tail === "less" ? phi(stat)
              : 2 * (1 - phi(Math.abs(stat)));
        p = Math.max(0, Math.min(1, p));
        if (!Number.isFinite(stat) || !Number.isFinite(p))
            return Worked.refuse("the test does not check with numbers");
        const result = WorkedStatistics.numericRowResult([stat, p], engine, options, exact);
        return Worked.captureResult(capture, result, [
            { title: "Means", math: MathAst.source(Worked.Wm([
                Worked.numericNumberTree(m1), Worked.numericNumberTree(m2)])) },
            { title: "Test statistic", math: MathAst.source(Worked.numericNumberTree(stat)) },
            { title: "p-value", math: MathAst.source(Worked.numericNumberTree(p)) }
        ]);
    }

    static ttestpaired(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 2 && args.length !== 3)
            return Worked.refuse("ttestpaired(a, b, two)");
        const xs = Worked.parseList(args[0], engine);
        const ys = Worked.parseList(args[1], engine);
        if (!xs || !ys || xs.length !== ys.length || xs.length < 2)
            return Worked.refuse("two paired lists of numbers (at least 2)");
        const xv = WorkedStatistics.numericList(xs), yv = WorkedStatistics.numericList(ys);
        if (!xv || !yv)
            return Worked.refuse("the data must be numbers");
        const tail = WorkedStatistics.statsTailArg(args[2], engine);
        if (tail.error)
            return Worked.refuse(tail.error);
        const n = xv.length;
        const diffs = xv.map((v, i) => v - yv[i]);
        const md = diffs.reduce((s, v) => s + v, 0) / n;
        const variance = diffs.reduce((s, v) => s + (v - md) ** 2, 0) / (n - 1);
        if (!(variance > 0))
            return Worked.refuse("the differences have no variance");
        const se = Math.sqrt(variance / n);
        const stat = md / se;
        const df = n - 1;
        const cdf = (t) => WorkedStatistics.studentCdfValue(t, df);
        let p = tail.tail === "greater" ? 1 - cdf(stat)
              : tail.tail === "less" ? cdf(stat)
              : 2 * (1 - cdf(Math.abs(stat)));
        p = Math.max(0, Math.min(1, p));
        if (!Number.isFinite(stat) || !Number.isFinite(p))
            return Worked.refuse("the test does not check with numbers");
        const result = WorkedStatistics.numericRowResult([stat, p], engine, options, exact);
        return Worked.captureResult(capture, result, [
            { title: "Mean difference", math: MathAst.source(Worked.numericNumberTree(md)) },
            { title: "Standard error", math: MathAst.source(Worked.numericNumberTree(se)) },
            { title: "Test statistic", math: MathAst.source(Worked.numericNumberTree(stat)) },
            { title: "p-value", math: MathAst.source(Worked.numericNumberTree(p)) }
        ]);
    }

    static fCdfValue(x, d1, d2) {
        if (x <= 0) return 0;
        return WorkedStatistics.regIncompleteBeta(d1 * x / (d1 * x + d2), d1 / 2, d2 / 2);
    }

    static fPdfValue(x, d1, d2) {
        if (x <= 0) return 0;
        const logBeta = WorkedStatistics.logGamma(d1 / 2) + WorkedStatistics.logGamma(d2 / 2) -
                        WorkedStatistics.logGamma((d1 + d2) / 2);
        const num = 0.5 * (d1 * Math.log(d1 * x) + d2 * Math.log(d2) -
                           (d1 + d2) * Math.log(d1 * x + d2));
        return Math.exp(num - Math.log(x) - logBeta);
    }

    static fpdf(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 3)
            return Worked.refuse("fpdf(x, d1, d2)");
        const x = Worked.numericArg(args[0], engine, "x must be a positive number");
        const d1 = Worked.numericArg(args[1], engine, "d1 must be positive");
        const d2 = Worked.numericArg(args[2], engine, "d2 must be positive");
        if (x.error || d1.error || d2.error)
            return Worked.refuse(x.error || d1.error || d2.error);
        if (!(x.value > 0) || !(d1.value > 0) || !(d2.value > 0))
            return Worked.refuse("x, d1 and d2 must be positive");
        const value = WorkedStatistics.fPdfValue(x.value, d1.value, d2.value);
        if (!Number.isFinite(value))
            return Worked.refuse("the density is not finite there");
        let ok = true;
        try {
            const g = Special.gammaDouble;
            const beta = g(d1.value / 2) * g(d2.value / 2) / g((d1.value + d2.value) / 2);
            const expected = Math.sqrt(Math.pow(d1.value * x.value, d1.value) *
                Math.pow(d2.value, d2.value) /
                Math.pow(d1.value * x.value + d2.value, d1.value + d2.value)) /
                (x.value * beta);
            ok = Number.isFinite(expected) && Symbolic.close(value, expected, 1e-8);
        } catch (error) { ok = false; }
        if (!ok)
            return Worked.refuse("the density does not check with numbers");
        const answer = Worked.numericShown(value, engine, options, exact);
        if (!answer)
            return Worked.refuse("the density could not be written");
        return Worked.captureResult(capture, answer, [
            { title: "Parameters", math: MathAst.source(Worked.Wm([
                Worked.numericNumberTree(x.value), Worked.numericNumberTree(d1.value),
                Worked.numericNumberTree(d2.value)])) },
            { title: "Density", math: MathAst.source(Worked.numericNumberTree(value)) }
        ]);
    }

    static fcdf(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 3)
            return Worked.refuse("fcdf(x, d1, d2)");
        const x = Worked.numericArg(args[0], engine, "x must be a nonnegative number");
        const d1 = Worked.numericArg(args[1], engine, "d1 must be positive");
        const d2 = Worked.numericArg(args[2], engine, "d2 must be positive");
        if (x.error || d1.error || d2.error)
            return Worked.refuse(x.error || d1.error || d2.error);
        if (x.value < 0 || !(d1.value > 0) || !(d2.value > 0))
            return Worked.refuse("x >= 0, d1 > 0 and d2 > 0");
        const value = WorkedStatistics.fCdfValue(x.value, d1.value, d2.value);
        if (!Number.isFinite(value))
            return Worked.refuse("the probability is not finite there");
        let ok = true;
        try {
            if (x.value > 0 && x.value <= 100) {
                const pdf = (t) => WorkedStatistics.fPdfValue(t, d1.value, d2.value);
                const expected = Worked.numericSimpson(pdf, 0, x.value, 1000);
                ok = Symbolic.close(value, expected, 1e-4);
            } else {
                ok = value >= 0 && value <= 1;
            }
        } catch (error) { ok = false; }
        if (!ok)
            return Worked.refuse("the probability does not check with numbers");
        const answer = Worked.numericShown(value, engine, options, exact);
        if (!answer)
            return Worked.refuse("the probability could not be written");
        return Worked.captureResult(capture, answer, [
            { title: "Parameters", math: MathAst.source(Worked.Wm([
                Worked.numericNumberTree(x.value), Worked.numericNumberTree(d1.value),
                Worked.numericNumberTree(d2.value)])) },
            { title: "Cumulative probability", math: MathAst.source(Worked.numericNumberTree(value)) }
        ]);
    }

    static fquantile(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 3)
            return Worked.refuse("fquantile(p, d1, d2)");
        const p = Worked.numericArg(args[0], engine, "p must be a number from 0 to 1");
        const d1 = Worked.numericArg(args[1], engine, "d1 must be positive");
        const d2 = Worked.numericArg(args[2], engine, "d2 must be positive");
        if (p.error || d1.error || d2.error)
            return Worked.refuse(p.error || d1.error || d2.error);
        if (!(p.value > 0 && p.value < 1) || !(d1.value > 0) || !(d2.value > 0))
            return Worked.refuse("p in (0, 1), d1 > 0 and d2 > 0");
        const cdf = (t) => WorkedStatistics.fCdfValue(t, d1.value, d2.value);
        const value = WorkedStatistics.bisectCdf(cdf, p.value, 0, 10);
        if (!Number.isFinite(value) || !Symbolic.close(cdf(value), p.value, 1e-8))
            return Worked.refuse("the quantile does not check with numbers");
        const answer = Worked.numericShown(value, engine, options, exact);
        if (!answer)
            return Worked.refuse("the quantile could not be written");
        return Worked.captureResult(capture, answer, [
            { title: "Probability", math: MathAst.source(Worked.numericNumberTree(p.value)) },
            { title: "Degrees of freedom", math: MathAst.source(Worked.Wm([
                Worked.numericNumberTree(d1.value), Worked.numericNumberTree(d2.value)])) },
            { title: "Quantile", math: MathAst.source(Worked.numericNumberTree(value)) }
        ]);
    }

    static anova1(top, engine, options, exact, capture) {
        const args = top.args || [];
        let groups = null;
        if (args.length === 1) {
            const rows = Worked.parseMatrixNode(args[0], engine);
            if (rows && rows.length >= 2 && rows[0].length >= 2)
                groups = rows;
        } else if (args.length >= 2) {
            groups = args.map((arg) => Worked.parseList(arg, engine));
        }
        if (!groups || groups.length < 2 || groups.some((g) => !g || g.length < 2))
            return Worked.refuse("anova1(group1, group2, ...) or anova1(rows matrix)");
        const vals = groups.map((g) => WorkedStatistics.numericList(g));
        if (vals.some((v) => !v))
            return Worked.refuse("the data must be numbers");
        const k = vals.length;
        const ns = vals.map((v) => v.length);
        const N = ns.reduce((s, n) => s + n, 0);
        const means = vals.map((v) => v.reduce((s, x) => s + x, 0) / v.length);
        const grand = vals.reduce((s, v) => s + v.reduce((t, x) => t + x, 0), 0) / N;
        let ssb = 0, ssw = 0;
        for (let i = 0; i < k; i++) {
            ssb += ns[i] * (means[i] - grand) ** 2;
            for (const x of vals[i])
                ssw += (x - means[i]) ** 2;
        }
        const dfB = k - 1, dfW = N - k;
        if (dfW < 1)
            return Worked.refuse("each group needs at least two values");
        if (!(ssw > 0))
            return Worked.refuse("the within-group variance is 0");
        const msb = ssb / dfB, msw = ssw / dfW;
        const stat = msb / msw;
        const p = 1 - WorkedStatistics.fCdfValue(stat, dfB, dfW);
        if (!Number.isFinite(stat) || !Number.isFinite(p))
            return Worked.refuse("the test does not check with numbers");
        const result = WorkedStatistics.numericRowResult([stat, p], engine, options, exact);
        return Worked.captureResult(capture, result, [
            { title: "Group means", math: MathAst.source(Worked.Wm(
                means.map((m) => Worked.numericNumberTree(m)))) },
            { title: "Test statistic", math: MathAst.source(Worked.numericNumberTree(stat)) },
            { title: "Degrees of freedom", math: MathAst.source(Worked.Wm([
                Worked.numericNumberTree(dfB), Worked.numericNumberTree(dfW)])) },
            { title: "p-value", math: MathAst.source(Worked.numericNumberTree(p)) }
        ]);
    }

    static linregtest(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 2)
            return Worked.refuse("linregtest(x, y)");
        const xs = Worked.parseList(args[0], engine);
        const ys = Worked.parseList(args[1], engine);
        if (!xs || !ys || xs.length !== ys.length || xs.length < 3)
            return Worked.refuse("two lists of numbers of the same length (at least 3)");
        const xv = WorkedStatistics.numericList(xs), yv = WorkedStatistics.numericList(ys);
        if (!xv || !yv)
            return Worked.refuse("the data must be numbers");
        const n = xv.length;
        const mx = xv.reduce((s, v) => s + v, 0) / n;
        const my = yv.reduce((s, v) => s + v, 0) / n;
        let sxx = 0, sxy = 0;
        for (let i = 0; i < n; i++) {
            sxx += (xv[i] - mx) ** 2;
            sxy += (xv[i] - mx) * (yv[i] - my);
        }
        if (!(sxx > 0))
            return Worked.refuse("the x values have no variance");
        const slope = sxy / sxx;
        const intercept = my - slope * mx;
        let sse = 0;
        for (let i = 0; i < n; i++)
            sse += (yv[i] - (intercept + slope * xv[i])) ** 2;
        const df = n - 2;
        const se = Math.sqrt((sse / df) / sxx);
        if (!(se > 0))
            return Worked.refuse("the fit is exact: the slope has no standard error");
        const stat = slope / se;
        let p = 2 * (1 - WorkedStatistics.studentCdfValue(Math.abs(stat), df));
        p = Math.max(0, Math.min(1, p));
        if (!Number.isFinite(stat) || !Number.isFinite(intercept) || !Number.isFinite(p))
            return Worked.refuse("the test does not check with numbers");
        const result = WorkedStatistics.numericRowResult([slope, intercept, stat, p], engine, options, exact);
        return Worked.captureResult(capture, result, [
            { title: "Means", math: MathAst.source(Worked.Wm([
                Worked.numericNumberTree(mx), Worked.numericNumberTree(my)])) },
            { title: "Slope and intercept", math: MathAst.source(Worked.Wm([
                Worked.numericNumberTree(slope), Worked.numericNumberTree(intercept)])) },
            { title: "Standard error", math: MathAst.source(Worked.numericNumberTree(se)) },
            { title: "Test statistic", math: MathAst.source(Worked.numericNumberTree(stat)) },
            { title: "p-value", math: MathAst.source(Worked.numericNumberTree(p)) }
        ]);
    }

    /* ---------------------------------------------------------- fitting
     * Least squares on the paper's vectors, as a data region did it: a
     * polynomial (`polyfit(x, y, n)`, n from 0 to 5), y = a e^(b x)
     * (`expfit`), y = a x^b (`powerfit`), y = L ∕ (1 + e^(−k (x − x0)))
     * (`logisticfit`) and y = b0 + b1 x1 + … (`regress(X, y)`, X a column
     * a variable).  Each answers its coefficients; with `c` a row each of
     * [value, standard error, 95% low, 95% high]; with `stat` [n, degrees of
     * freedom, r², adjusted r², residual sd]; with `band` and one more
     * argument, the point x0 (a vector for regress), [ŷ, confidence low,
     * high, prediction low, high].  The intervals are the normal 1.96
     * standard errors, as the solve block's. */
    static fitHandler(model, part) {
        return (top, engine, options, exact, capture) =>
            WorkedStatistics.fit(model, part, top, engine, options, exact, capture);
    }

    static fit(model, part, top, engine, options, exact, capture) {
        const name = (model === "regress" ? "regress" : model + "fit") + part;
        const args = top.args || [];
        const base = model === "poly" ? 3 : 2;
        const wanted = base + (part === "band" ? 1 : 0);
        const usage = name + (model === "regress" ? "(X, y" : "(x, y") +
                      (model === "poly" ? ", n" : "") + (part === "band" ? ", x0" : "") + ")";
        if (args.length !== wanted)
            return Worked.refuse(usage);
        const ys = Worked.parseList(args[1], engine);
        const yv = ys ? WorkedStatistics.numericList(ys) : null;
        if (!yv)
            return Worked.refuse("y must be a vector of numbers");
        let points;
        if (model === "regress") {
            const rows = WorkedStatistics.numericColumns(args[0], engine);
            if (!rows || rows.length !== yv.length)
                return Worked.refuse("X must be a matrix of numbers with a row for each y");
            points = rows.map((xs, i) => ({ xs: xs, y: yv[i] }));
        } else {
            const xs = Worked.parseList(args[0], engine);
            const xv = xs ? WorkedStatistics.numericList(xs) : null;
            if (!xv || xv.length !== yv.length)
                return Worked.refuse("x and y must be vectors of numbers of one length");
            points = xv.map((x, i) => ({ x: x, y: yv[i] }));
        }
        let fit = null;
        if (model === "poly") {
            const n = Worked.numericArg(args[2], engine, "n must be a whole number from 0 to 5");
            if (n.error || !Number.isInteger(n.value) || n.value < 0 || n.value > 5)
                return Worked.refuse("n must be a whole number from 0 to 5");
            if (points.length < n.value + 1)
                return Worked.refuse("a polynomial of degree " + n.value + " needs " + (n.value + 1) + " points");
            fit = Data.polynomial(points, n.value);
            if (!fit || fit.degree !== n.value)
                return Worked.refuse("the points do not determine a polynomial of degree " + n.value);
        } else if (model === "regress") {
            fit = Data.multipleFit(points);
            if (!fit)
                return Worked.refuse("the columns of X do not determine the coefficients");
        } else {
            const kind = { exp: "exponential", power: "power", logistic: "logistic" }[model];
            fit = Data.nonlinear(points, kind);
            if (!fit)
                return Worked.refuse(Data.nonlinearProblem(points, kind));
        }
        const coefficients = fit.coefficients;
        if (model === "poly" || model === "regress")
            WorkedStatistics.dropRounding(fit, points, model);
        if (!WorkedStatistics.fitChecks(model, fit, points))
            return Worked.refuse("the fit does not check: its residuals are not orthogonal to the model");
        let errors = null, intervals = null, residualSd = null;
        if (fit.model) {
            if (fit.standardErrors.length) {
                errors = fit.standardErrors;
                intervals = fit.intervals;
                residualSd = fit.residualSd;
            }
        } else {
            const d = Data.diagnostics(fit);
            if (d) {
                errors = d.standardErrors;
                intervals = d.intervals;
                residualSd = d.residualSd;
            }
        }
        let rows;
        if (!part) {
            rows = [coefficients];
        } else if (part === "c") {
            if (!errors)
                return Worked.refuse("the errors need more points than coefficients");
            rows = coefficients.map((c, i) => [c, errors[i], intervals[i][0], intervals[i][1]]);
        } else if (part === "stat") {
            const dof = fit.n - fit.p;
            if (!(dof > 0))
                return Worked.refuse("the statistics need more points than coefficients");
            const adjusted = 1 - (1 - fit.r2) * (fit.n - 1) / dof;
            rows = [[fit.n, dof, fit.r2, adjusted, Math.sqrt(fit.sse / dof)]];
        } else {
            let row = null;
            if (model === "regress") {
                const at = Worked.parseList(args[2], engine);
                const xs = at ? WorkedStatistics.numericList(at) : null;
                if (!xs || xs.length !== fit.p - 1)
                    return Worked.refuse("x0 must be a vector of " + (fit.p - 1) + " numbers");
                row = [1].concat(xs);
            } else {
                const x0 = Worked.numericArg(args[wanted - 1], engine, "x0 must be a number");
                if (x0.error)
                    return Worked.refuse(x0.error);
                if (model === "poly") {
                    row = [1];
                    for (let i = 1; i < fit.p; i++)
                        row.push(row[i - 1] * x0.value);
                } else {
                    const c = fit.bandAt(x0.value), q = fit.predictionAt(x0.value);
                    if (!c || !q)
                        return Worked.refuse("the band needs more points than coefficients");
                    rows = [[c.value, c.low, c.high, q.low, q.high]];
                }
            }
            if (row) {
                const c = Data.bandRow(fit, row, false), q = Data.bandRow(fit, row, true);
                if (!c || !q)
                    return Worked.refuse("the band needs more points than coefficients");
                rows = [[c.value, c.low, c.high, q.low, q.high]];
            }
        }
        if (!rows.every((r) => r.every((v) => Number.isFinite(v))))
            return Worked.refuse("the fit does not check with numbers");
        const result = WorkedStatistics.numericTableResult(rows, engine, options, exact);
        const steps = [{ title: "Coefficients",
                         math: MathAst.source(Worked.Wm(coefficients.map((c) => Worked.numericNumberTree(c)))) }];
        if (fit.r2 !== undefined)
            steps.push({ title: "r²", math: MathAst.source(Worked.numericNumberTree(fit.r2)) });
        if (residualSd !== null)
            steps.push({ title: "Residual standard deviation",
                         math: MathAst.source(Worked.numericNumberTree(residualSd)) });
        return Worked.captureResult(capture, result, steps);
    }

    /* A least-squares minimum, checked with numbers: the residuals are
     * orthogonal to the derivative of the model in each coefficient (the
     * normal equations), relative to the sizes of the two. */
    static fitChecks(model, fit, points) {
        const c = fit.coefficients;
        const kind = { exp: "exponential", power: "power", logistic: "logistic" }[model];
        const row = (pt) => {
            if (kind)
                return Data.modelGradient(kind, pt.x, c);
            if (model === "regress")
                return [1].concat(pt.xs);
            const out = [1];
            for (let i = 1; i < c.length; i++)
                out.push(out[i - 1] * pt.x);
            return out;
        };
        const value = (pt) => {
            if (kind)
                return Data.modelFunction(kind)(pt.x, c);
            const r = row(pt);
            return r.reduce((s, v, i) => s + v * c[i], 0);
        };
        const sums = c.map(() => 0), scale = c.map(() => 0);
        let size = 0;
        for (const pt of points) {
            const g = row(pt), r = pt.y - value(pt);
            size += pt.y * pt.y;
            for (let i = 0; i < c.length; i++) {
                sums[i] += g[i] * r;
                scale[i] += g[i] * g[i];
            }
        }
        for (let i = 0; i < c.length; i++)
            if (!(Math.abs(sums[i]) <= 1e-6 * Math.sqrt(scale[i] * size) + 1e-12))
                return false;
        return true;
    }

    /* A linear fit's coefficient that moves no fitted value by more than a
     * double's rounding of the data is 0: the intercept of y = 2x through
     * (1, 2), (2, 4), (3, 6) is not 1.3e-15. */
    static dropRounding(fit, points, model) {
        let size = 0;
        for (const pt of points)
            size = Math.max(size, Math.abs(pt.y));
        const c = fit.coefficients;
        for (let i = 0; i < c.length; i++) {
            let reach = 0;
            for (const pt of points) {
                const v = model === "regress" ? (i === 0 ? 1 : pt.xs[i - 1]) : Math.pow(pt.x, i);
                reach = Math.max(reach, Math.abs(v));
            }
            if (Math.abs(c[i]) * reach <= 1e-13 * size)
                c[i] = 0;
        }
    }

    /* A matrix argument as rows of numbers, a vector as one number a row;
     * null when a cell is no number. */
    static numericColumns(node, engine) {
        const list = Worked.parseList(node, engine);
        if (list) {
            const values = WorkedStatistics.numericList(list);
            return values ? values.map((v) => [v]) : null;
        }
        const matrix = Worked.parseMatrixNode(node, engine);
        if (!matrix)
            return null;
        const rows = matrix.map((row) => WorkedStatistics.numericList(row));
        return rows.every((row) => row) ? rows : null;
    }

    /* Rows of numbers -- a fit's table -- written as `numericRowResult`
     * writes one row. */
    static numericTableResult(rows, engine, options, exact) {
        if (rows.length === 1)
            return WorkedStatistics.numericRowResult(rows[0], engine, options, exact);
        const digits = Engine.precision();
        const inner = !!(options && options.inner);
        let rounded = false;
        const cells = rows.map((row) => row.map((v) => {
            if (inner)
                return Worked.numericNumberTree(v, true);
            const r = Number(v.toPrecision(digits));
            if (r !== v)
                rounded = true;
            return Worked.numericNumberTree(r);
        }));
        const tree = { type: "matrix", rows: cells };
        const shown = Symbolic.shown(tree, new Map(), Worked.Ws("q"), engine, options, exact) ||
                      Symbolic.result(Symbolic.text(tree, new Set()), tree, false, false);
        if (shown && rounded && !exact)
            shown.Approximate = true;
        return shown;
    }
}
