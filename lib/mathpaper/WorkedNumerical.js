/*
 * WorkedNumerical -- the worked numerical analysis operations: quadrature
 * (trapezoid, Simpson, Richardson, adaptive Simpson), root finding
 * (bisection, Newton, secant), interpolation and cubic splines, and Euler,
 * Heun and Runge-Kutta steps, each with its iteration table.  Their shared
 * helpers, the dispatch and the answer checks are in Worked.js.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 */
"use strict";

export class WorkedNumerical {

    static numericMethod(top, engine, options, exact, simpson, capture) {
        const args = top.args || [];
        const name = simpson ? "simpson" : "trapezoid";
        if (args.length !== 4 && args.length !== 5)
            return Worked.refuse(name + "(f, a, b, n, x)");
        let varName;
        if (args.length === 5) {
            if (!args[4] || args[4].type !== "sym")
                return Worked.refuse("the variable: x");
            varName = args[4].name;
        } else {
            const f0 = Worked.inlineNode(args[0], engine, null);
            const vars = f0 ? Worked.freeSorted(f0, null) : [];
            if (vars.length !== 1)
                return Worked.refuse("the variable: x");
            varName = vars[0];
        }
        const f = Worked.inlineNode(args[0], engine, [varName]);
        if (!f)
            return Worked.refuse("the function");
        let a, b, n;
        try {
            const check = new SymbolicCheck();
            a = check.value(args[1], new Map());
            b = check.value(args[2], new Map());
            n = check.value(args[3], new Map());
        } catch (error) {
            return Worked.refuse("the bounds and n must be numbers");
        }
        if (![a, b, n].every(Number.isFinite) || !Number.isInteger(n) || n < 1 ||
            (simpson && (n % 2 !== 0 || n < 2)))
            return Worked.refuse(simpson ? "n must be an even whole number" : "n must be a whole number");
        const extra = Worked.freeSorted(f, new Set([varName]));
        if (extra.length)
            return Worked.refuse("the function must depend on " + varName + " only");
        const at = (x) => {
            const env = new Map();
            env.set(varName, x);
            return new SymbolicCheck().value(f, env);
        };
        let value = 0;
        const h = (b - a) / n;
        try {
            if (!simpson) {
                value = (at(a) + at(b)) / 2;
                for (let k = 1; k < n; k++)
                    value += at(a + k * h);
                value *= h;
            } else {
                value = at(a) + at(b);
                for (let k = 1; k < n; k++)
                    value += (k % 2 ? 4 : 2) * at(a + k * h);
                value *= h / 3;
            }
        } catch (error) {
            return Worked.refuse("the function has no value at a node");
        }
        if (!Number.isFinite(value))
            return Worked.refuse("the function has no finite value on the interval");
        const tree = Worked.Wn(Number(value.toPrecision(12)));
        const shown = Symbolic.shown(tree, new Map(), Worked.Ws("q"), engine, options, exact);
        return Worked.captureResult(capture, shown, [
            { title: "Step size h", math: MathAst.source(Worked.Wn(Number(h.toPrecision(12)))) },
            { title: simpson ? "Simpson approximation" : "Trapezoid approximation",
              math: MathAst.source(tree) }
        ]);
    }

    static trapezoid(top, engine, options, exact, capture) {
        return WorkedNumerical.numericMethod(top, engine, options, exact, false, capture);
    }

    static simpson(top, engine, options, exact, capture) {
        return WorkedNumerical.numericMethod(top, engine, options, exact, true, capture);
    }

    // ------------------------------------------------ numerical analysis
    static numericUnivariate(node, engine, varNode) {
        let varName;
        if (varNode) {
            if (!varNode || varNode.type !== "sym")
                return { error: "the variable: x" };
            varName = varNode.name;
        } else {
            const f0 = Worked.inlineNode(node, engine, null);
            const vars = f0 ? Worked.freeSorted(f0, null) : [];
            if (vars.length !== 1)
                return { error: "the variable: x" };
            varName = vars[0];
        }
        const f = Worked.inlineNode(node, engine, [varName]);
        if (!f)
            return { error: "the function" };
        const extra = Worked.freeSorted(f, new Set([varName]));
        if (extra.length)
            return { error: "the function must depend on " + varName + " only" };
        return { f: f, varName: varName };
    }

    static numericEval(f, varName, x) {
        try {
            return new SymbolicCheck().value(f, new Map([[varName, x]]));
        } catch (error) {
            return NaN;
        }
    }

    static bisection(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 4 && args.length !== 5)
            return Worked.refuse("bisection(f, a, b, n, x)");
        const fn = WorkedNumerical.numericUnivariate(args[0], engine,
                                            args.length === 5 ? args[4] : null);
        if (fn.error)
            return Worked.refuse(fn.error);
        let a, b, n;
        try {
            const check = new SymbolicCheck();
            a = check.value(args[1], new Map());
            b = check.value(args[2], new Map());
            n = check.value(args[3], new Map());
        } catch (error) {
            return Worked.refuse("a, b and n must be numbers");
        }
        if (!Number.isFinite(a) || !Number.isFinite(b) || !Number.isInteger(n) ||
            n < 1 || n > 50)
            return Worked.refuse("a, b numbers and n a whole number from 1 to 50");
        const f = fn.f, v = fn.varName;
        let fl = WorkedNumerical.numericEval(f, v, a), fr = WorkedNumerical.numericEval(f, v, b);
        if (!Number.isFinite(fl) || !Number.isFinite(fr))
            return Worked.refuse("the function has no finite value at a or b");
        if (Math.abs(fl) > 1e-15 && Math.abs(fr) > 1e-15 && fl * fr > 0)
            return Worked.refuse("f(a) and f(b) must have opposite signs");
        let left = a, right = b, root;
        const rows = [];
        if (Math.abs(fl) <= 1e-15) {
            root = left;
        } else if (Math.abs(fr) <= 1e-15) {
            root = right;
        } else {
            for (let k = 1; k <= n; k++) {
                const c = (left + right) / 2;
                const fc = WorkedNumerical.numericEval(f, v, c);
                if (!Number.isFinite(fc))
                    return Worked.refuse("the function has no finite value in the interval");
                rows.push([k, left, right, c, fc]);
                if (fc === 0) {
                    left = right = c;
                    break;
                }
                if (fl * fc < 0) {
                    right = c;
                    fr = fc;
                } else {
                    left = c;
                    fl = fc;
                }
            }
            root = (left + right) / 2;
        }
        const answer = Worked.numericShown(root, engine, options, exact);
        if (!answer)
            return Worked.refuse("the root could not be written");
        const free = Worked.freeSorted(f, new Set([v]));
        const ok = Worked.verifyScalarAnswer(answer.Tree, free, (env) => {
            const at = (x) => {
                const m = new Map(env);
                m.set(v, x);
                return new SymbolicCheck().value(f, m);
            };
            let l = a, r = b, vl = at(a), vr = at(b);
            if (Math.abs(vl) <= 1e-15) return l;
            if (Math.abs(vr) <= 1e-15) return r;
            for (let k = 0; k < n; k++) {
                const c = (l + r) / 2, vc = at(c);
                if (vc === 0) return c;
                if (vl * vc < 0) {
                    r = c;
                    vr = vc;
                } else {
                    l = c;
                    vl = vc;
                }
            }
            return (l + r) / 2;
        });
        if (!ok)
            return Worked.refuse("the bisection root does not check with numbers");
        const steps = [{ title: "Function", math: MathAst.source(f) }];
        steps.push({ title: "Initial interval",
            math: MathAst.source(Worked.Wm([Worked.numericNumberTree(a),
                Worked.numericNumberTree(b)])) });
        if (rows.length)
            steps.push({ title: "Iteration table", math: MathAst.source(Worked.numericMatrix(rows)) });
        steps.push({ title: "Approximation", math: MathAst.source(Worked.numericNumberTree(root)) });
        return Worked.captureResult(capture, answer, steps);
    }

    static newton(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 3 && args.length !== 4)
            return Worked.refuse("newton(f, x0, n, x)");
        const fn = WorkedNumerical.numericUnivariate(args[0], engine,
                                            args.length === 4 ? args[3] : null);
        if (fn.error)
            return Worked.refuse(fn.error);
        let x0, n;
        try {
            const check = new SymbolicCheck();
            x0 = check.value(args[1], new Map());
            n = check.value(args[2], new Map());
        } catch (error) {
            return Worked.refuse("x0 and n must be numbers");
        }
        if (!Number.isFinite(x0) || !Number.isInteger(n) || n < 1 || n > 50)
            return Worked.refuse("x0 a number and n a whole number from 1 to 50");
        const f = fn.f, v = fn.varName;
        const derivative = Worked.odeDiff(f, v, 1);
        if (derivative.error)
            return Worked.refuse(derivative.error);
        const df = derivative.tree;
        let x = x0;
        const rows = [];
        for (let k = 1; k <= n; k++) {
            const fx = WorkedNumerical.numericEval(f, v, x);
            const dfx = WorkedNumerical.numericEval(df, v, x);
            if (!Number.isFinite(fx) || !Number.isFinite(dfx))
                return Worked.refuse("the function or its derivative has no finite value");
            if (Math.abs(dfx) < 1e-14)
                return Worked.refuse("the derivative is 0 at x = " + x);
            const next = x - fx / dfx;
            if (!Number.isFinite(next))
                return Worked.refuse("Newton's method did not stay finite");
            rows.push([k, x, fx, dfx, next]);
            x = next;
        }
        const answer = Worked.numericShown(x, engine, options, exact);
        if (!answer)
            return Worked.refuse("the root could not be written");
        const free = Worked.freeSorted(f, new Set([v]));
        const ok = Worked.verifyScalarAnswer(answer.Tree, free, (env) => {
            const at = (node, value) => {
                const m = new Map(env);
                m.set(v, value);
                return new SymbolicCheck().value(node, m);
            };
            let cur = x0;
            for (let k = 0; k < n; k++) {
                const fx = at(f, cur), dfx = at(df, cur);
                if (!Number.isFinite(fx) || !Number.isFinite(dfx) || Math.abs(dfx) < 1e-14)
                    return NaN;
                cur = cur - fx / dfx;
            }
            return cur;
        });
        if (!ok)
            return Worked.refuse("the Newton root does not check with numbers");
        const steps = [{ title: "Function", math: MathAst.source(f) },
                       { title: "Derivative", math: MathAst.source(df) },
                       { title: "Iteration table", math: MathAst.source(Worked.numericMatrix(rows)) },
                       { title: "Approximation", math: MathAst.source(Worked.numericNumberTree(x)) }];
        return Worked.captureResult(capture, answer, steps);
    }

    static secant(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 4 && args.length !== 5)
            return Worked.refuse("secant(f, x0, x1, n, x)");
        const fn = WorkedNumerical.numericUnivariate(args[0], engine,
                                            args.length === 5 ? args[4] : null);
        if (fn.error)
            return Worked.refuse(fn.error);
        let x0, x1, n;
        try {
            const check = new SymbolicCheck();
            x0 = check.value(args[1], new Map());
            x1 = check.value(args[2], new Map());
            n = check.value(args[3], new Map());
        } catch (error) {
            return Worked.refuse("x0, x1 and n must be numbers");
        }
        if (!Number.isFinite(x0) || !Number.isFinite(x1) || !Number.isInteger(n) ||
            n < 1 || n > 50)
            return Worked.refuse("x0, x1 numbers and n a whole number from 1 to 50");
        const f = fn.f, v = fn.varName;
        const start0 = x0, start1 = x1;
        let f0 = WorkedNumerical.numericEval(f, v, x0), f1 = WorkedNumerical.numericEval(f, v, x1);
        if (!Number.isFinite(f0) || !Number.isFinite(f1))
            return Worked.refuse("the function has no finite value at x0 or x1");
        const rows = [];
        for (let k = 1; k <= n; k++) {
            const den = f1 - f0;
            if (Math.abs(den) < 1e-14)
                return Worked.refuse("f(x0) and f(x1) are equal: the secant is horizontal");
            const next = x1 - f1 * (x1 - x0) / den;
            if (!Number.isFinite(next))
                return Worked.refuse("the secant method did not stay finite");
            rows.push([k, x0, x1, f0, f1, next]);
            x0 = x1;
            f0 = f1;
            x1 = next;
            f1 = WorkedNumerical.numericEval(f, v, x1);
            if (!Number.isFinite(f1))
                return Worked.refuse("the function has no finite value at an iterate");
        }
        const answer = Worked.numericShown(x1, engine, options, exact);
        if (!answer)
            return Worked.refuse("the root could not be written");
        const free = Worked.freeSorted(f, new Set([v]));
        const ok = Worked.verifyScalarAnswer(answer.Tree, free, (env) => {
            const at = (value) => {
                const m = new Map(env);
                m.set(v, value);
                return new SymbolicCheck().value(f, m);
            };
            let p = start0, q = start1, fp = at(p), fq = at(q);
            for (let k = 0; k < n; k++) {
                const den = fq - fp;
                if (Math.abs(den) < 1e-14)
                    return NaN;
                const next = q - fq * (q - p) / den;
                p = q;
                q = next;
                fp = fq;
                fq = at(q);
            }
            return q;
        });
        if (!ok)
            return Worked.refuse("the secant root does not check with numbers");
        const steps = [{ title: "Function", math: MathAst.source(f) },
                       { title: "Initial points", math: MathAst.source(Worked.Wm([
                           Worked.numericNumberTree(start0), Worked.numericNumberTree(start1)])) },
                       { title: "Iteration table", math: MathAst.source(Worked.numericMatrix(rows)) },
                       { title: "Approximation", math: MathAst.source(Worked.numericNumberTree(x1)) }];
        return Worked.captureResult(capture, answer, steps);
    }

    static interpolate(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 2)
            return Worked.refuse("interpolate([x0, y0; x1, y1; ...], x)");
        const rows = Worked.parseMatrixNode(args[0], engine);
        if (!rows || rows.length < 1 || !rows.every((row) => row.length === 2))
            return Worked.refuse("points as a matrix [x0, y0; x1, y1; ...]");
        const values = Worked.numericRows(rows, new Map());
        if (!Worked.allFinite(values))
            return Worked.refuse("the points must be numbers");
        for (let i = 0; i < values.length; i++)
            for (let j = i + 1; j < values.length; j++)
                if (Math.abs(values[i][0] - values[j][0]) < 1e-12)
                    return Worked.refuse("the x values must be distinct");
        const target = Worked.inlineNode(args[1], engine, null);
        if (!target)
            return Worked.refuse("the point to evaluate");
        const used = new Set(Worked.freeOfRows(rows));
        const symbolic = target.type === "sym";
        const varName = symbolic ? target.name : Worked.odeFresh(used, "x");
        const X = Worked.Ws(varName);
        let poly = null;
        for (let i = 0; i < rows.length; i++) {
            let basis = Worked.Wn(1);
            for (let j = 0; j < rows.length; j++) {
                if (i === j)
                    continue;
                const denom = Worked.simplifyScalar(Worked.Wo("-", Worked.Wg(rows[i][0]),
                    Worked.Wg(rows[j][0])));
                const factor = Worked.Wo("/", Worked.Wg(Worked.Wo("-", X,
                    Worked.Wg(rows[j][0]))), Worked.Wg(denom));
                basis = Worked.Wo("*", Worked.Wg(basis), Worked.Wg(factor));
            }
            const term = Worked.Wo("*", Worked.Wg(rows[i][1]), Worked.Wg(basis));
            poly = poly === null ? term : Worked.Wo("+", poly, term);
        }
        poly = Worked.simplifyScalar(poly);
        if (symbolic) {
            let ok = true;
            try {
                for (let i = 0; i < values.length; i++) {
                    const got = new SymbolicCheck().value(poly, new Map([[varName, values[i][0]]]));
                    if (!Number.isFinite(got) || !Symbolic.close(got, values[i][1], 1e-8))
                        ok = false;
                }
                const t = 0.37;
                const got = new SymbolicCheck().value(poly, new Map([[varName, t]]));
                let want = 0;
                for (let i = 0; i < values.length; i++) {
                    let b = 1;
                    for (let j = 0; j < values.length; j++)
                        if (i !== j)
                            b *= (t - values[j][0]) / (values[i][0] - values[j][0]);
                    want += values[i][1] * b;
                }
                if (!Number.isFinite(got) || !Symbolic.close(got, want, 1e-8))
                    ok = false;
            } catch (error) { ok = false; }
            if (!ok)
                return Worked.refuse("the interpolating polynomial does not check at the points");
            const result = Worked.odeShow(poly, engine, options, exact);
            if (!result)
                return Worked.refuse("the interpolating polynomial could not be written");
            return Worked.captureResult(capture, result, [
                { title: "Points", math: MathAst.source({ type: "matrix", rows: rows }) },
                { title: "Lagrange polynomial", math: MathAst.source(poly) },
                { title: "Interpolating polynomial", math: MathAst.source(result.Tree) }
            ]);
        }
        let xt;
        try {
            xt = new SymbolicCheck().value(target, new Map());
        } catch (error) {
            return Worked.refuse("the point x must be a number or a symbol");
        }
        if (!Number.isFinite(xt))
            return Worked.refuse("the point x must be a finite number or a symbol");
        const substituted = Worked.simplifyScalar(Worked.replaceSymbols(poly,
            new Map([[varName, target]])));
        const expected = (() => {
            let sum = 0;
            for (let i = 0; i < values.length; i++) {
                let b = 1;
                for (let j = 0; j < values.length; j++)
                    if (i !== j)
                        b *= (xt - values[j][0]) / (values[i][0] - values[j][0]);
                sum += values[i][1] * b;
            }
            return sum;
        })();
        const ok = Worked.verifyScalarAnswer(substituted, [], () => expected);
        if (!ok)
            return Worked.refuse("the interpolated value does not check with numbers");
        const result = Worked.odeShow(substituted, engine, options, exact);
        if (!result)
            return Worked.refuse("the interpolated value could not be written");
        return Worked.captureResult(capture, result, [
            { title: "Points", math: MathAst.source({ type: "matrix", rows: rows }) },
            { title: "Lagrange polynomial", math: MathAst.source(poly) },
            { title: "Value", math: MathAst.source(result.Tree) }
        ]);
    }

    static odeNumericSetup(top, engine, name) {
        const args = top.args || [];
        if (args.length !== 5 && args.length !== 7)
            return { error: name + "(f, x0, y0, x1, n) or " + name + "(f, x0, y0, x1, n, x, y)" };
        let xName, yName;
        if (args.length === 7) {
            if (!args[5] || args[5].type !== "sym" || !args[6] || args[6].type !== "sym")
                return { error: "the variable names x and y" };
            xName = args[5].name;
            yName = args[6].name;
        } else {
            const f0 = Worked.inlineNode(args[0], engine, null);
            const vars = f0 ? Worked.freeSorted(f0, null) : [];
            if (vars.length > 2)
                return { error: "the function must depend on x and y" };
            if (vars.length === 2) {
                xName = vars[0];
                yName = vars[1];
            } else if (vars.length === 1 && vars[0] === "x") {
                xName = "x";
                yName = "y";
            } else if (vars.length === 1) {
                xName = "x";
                yName = vars[0];
            } else {
                xName = "x";
                yName = "y";
            }
        }
        const f = Worked.inlineNode(args[0], engine, [xName, yName]);
        if (!f)
            return { error: "the function" };
        const extra = Worked.freeSorted(f, new Set([xName, yName]));
        if (extra.length)
            return { error: "the function must depend on " + xName + " and " + yName + " only" };
        let x0, y0, x1, n;
        try {
            const check = new SymbolicCheck();
            x0 = check.value(args[1], new Map());
            y0 = check.value(args[2], new Map());
            x1 = check.value(args[3], new Map());
            n = check.value(args[4], new Map());
        } catch (error) {
            return { error: "x0, y0, x1 and n must be numbers" };
        }
        if (![x0, y0, x1].every(Number.isFinite) || !Number.isInteger(n) ||
            n < 1 || n > 50)
            return { error: "x0, y0, x1 numbers and n a whole number from 1 to 50" };
        if (Math.abs(x1 - x0) < 1e-15)
            return { error: "x1 must differ from x0" };
        return { f: f, xName: xName, yName: yName, x0: x0, y0: y0, x1: x1,
                 n: n, h: (x1 - x0) / n };
    }

    static euler(top, engine, options, exact, capture) {
        const setup = WorkedNumerical.odeNumericSetup(top, engine, "euler");
        if (setup.error)
            return Worked.refuse(setup.error);
        const f = setup.f, xn = setup.xName, yn = setup.yName;
        const at = (x, y) => {
            try {
                return new SymbolicCheck().value(f, new Map([[xn, x], [yn, y]]));
            } catch (error) { return NaN; }
        };
        let x = setup.x0, y = setup.y0;
        const rows = [[0, x, y]];
        for (let k = 1; k <= setup.n; k++) {
            const slope = at(x, y);
            if (!Number.isFinite(slope))
                return Worked.refuse("the function has no finite value");
            y = y + setup.h * slope;
            x = setup.x0 + k * setup.h;
            if (!Number.isFinite(y))
                return Worked.refuse("Euler's method did not stay finite");
            rows.push([k, x, y]);
        }
        const answer = Worked.numericShown(y, engine, options, exact);
        if (!answer)
            return Worked.refuse("the approximation could not be written");
        const free = Worked.freeSorted(f, new Set([xn, yn]));
        const ok = Worked.verifyScalarAnswer(answer.Tree, free, (env) => {
            const val = (xx, yy) => {
                const m = new Map(env);
                m.set(xn, xx);
                m.set(yn, yy);
                return new SymbolicCheck().value(f, m);
            };
            let xx = setup.x0, yy = setup.y0;
            for (let k = 0; k < setup.n; k++) {
                const slope = val(xx, yy);
                if (!Number.isFinite(slope))
                    return NaN;
                yy += setup.h * slope;
                xx += setup.h;
            }
            return yy;
        });
        if (!ok)
            return Worked.refuse("the Euler approximation does not check with numbers");
        const steps = [{ title: "Function", math: MathAst.source(f) },
                       { title: "Step size h", math: MathAst.source(Worked.numericNumberTree(setup.h)) },
                       { title: "Iteration table", math: MathAst.source(Worked.numericMatrix(rows)) },
                       { title: "Approximation", math: MathAst.source(Worked.numericNumberTree(y)) }];
        return Worked.captureResult(capture, answer, steps);
    }

    static rungekutta(top, engine, options, exact, capture) {
        const setup = WorkedNumerical.odeNumericSetup(top, engine, "rungekutta");
        if (setup.error)
            return Worked.refuse(setup.error);
        const f = setup.f, xn = setup.xName, yn = setup.yName;
        const at = (x, y) => {
            try {
                return new SymbolicCheck().value(f, new Map([[xn, x], [yn, y]]));
            } catch (error) { return NaN; }
        };
        let x = setup.x0, y = setup.y0;
        const h = setup.h;
        const rows = [[0, x, y]];
        for (let k = 1; k <= setup.n; k++) {
            const k1 = at(x, y);
            const k2 = at(x + h / 2, y + h * k1 / 2);
            const k3 = at(x + h / 2, y + h * k2 / 2);
            const k4 = at(x + h, y + h * k3);
            if (![k1, k2, k3, k4].every(Number.isFinite))
                return Worked.refuse("the function has no finite value");
            y = y + h * (k1 + 2 * k2 + 2 * k3 + k4) / 6;
            x = setup.x0 + k * h;
            if (!Number.isFinite(y))
                return Worked.refuse("the Runge-Kutta method did not stay finite");
            rows.push([k, x, y]);
        }
        const answer = Worked.numericShown(y, engine, options, exact);
        if (!answer)
            return Worked.refuse("the approximation could not be written");
        const free = Worked.freeSorted(f, new Set([xn, yn]));
        const ok = Worked.verifyScalarAnswer(answer.Tree, free, (env) => {
            const val = (xx, yy) => {
                const m = new Map(env);
                m.set(xn, xx);
                m.set(yn, yy);
                return new SymbolicCheck().value(f, m);
            };
            let xx = setup.x0, yy = setup.y0;
            for (let k = 0; k < setup.n; k++) {
                const a = val(xx, yy);
                const b = val(xx + h / 2, yy + h * a / 2);
                const c = val(xx + h / 2, yy + h * b / 2);
                const d = val(xx + h, yy + h * c);
                if (![a, b, c, d].every(Number.isFinite))
                    return NaN;
                yy += h * (a + 2 * b + 2 * c + d) / 6;
                xx += h;
            }
            return yy;
        });
        if (!ok)
            return Worked.refuse("the Runge-Kutta approximation does not check with numbers");
        const steps = [{ title: "Function", math: MathAst.source(f) },
                       { title: "Step size h", math: MathAst.source(Worked.numericNumberTree(h)) },
                       { title: "Iteration table", math: MathAst.source(Worked.numericMatrix(rows)) },
                       { title: "Approximation", math: MathAst.source(Worked.numericNumberTree(y)) }];
        return Worked.captureResult(capture, answer, steps);
    }

    static richardson(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 4 && args.length !== 5)
            return Worked.refuse("richardson(f, a, b, n, x)");
        const fn = WorkedNumerical.numericUnivariate(args[0], engine,
                                            args.length === 5 ? args[4] : null);
        if (fn.error)
            return Worked.refuse(fn.error);
        let a, b, n;
        try {
            const check = new SymbolicCheck();
            a = check.value(args[1], new Map());
            b = check.value(args[2], new Map());
            n = check.value(args[3], new Map());
        } catch (error) {
            return Worked.refuse("a, b and n must be numbers");
        }
        if (!Number.isFinite(a) || !Number.isFinite(b) || !Number.isInteger(n) ||
            n < 1 || n > 500)
            return Worked.refuse("a, b numbers and n a whole number from 1 to 500");
        const f = fn.f, v = fn.varName;
        const at = (x) => WorkedNumerical.numericEval(f, v, x);
        const trap = (count) => {
            const h = (b - a) / count;
            let sum = (at(a) + at(b)) / 2;
            for (let k = 1; k < count; k++)
                sum += at(a + k * h);
            return sum * h;
        };
        const t1 = trap(n), t2 = trap(2 * n);
        if (!Number.isFinite(t1) || !Number.isFinite(t2))
            return Worked.refuse("the function has no finite value on the interval");
        const value = (4 * t2 - t1) / 3;
        let reference;
        try {
            reference = Worked.numericSimpson(at, a, b, 2 * n);
        } catch (error) {
            reference = NaN;
        }
        if (!Number.isFinite(value) || !Number.isFinite(reference) ||
            !Symbolic.close(value, reference, 1e-5))
            return Worked.refuse("the extrapolated integral does not check with numbers");
        const answer = Worked.numericShown(value, engine, options, exact);
        if (!answer)
            return Worked.refuse("the approximation could not be written");
        return Worked.captureResult(capture, answer, [
            { title: "Function", math: MathAst.source(f) },
            { title: "Trapezoid T(n)", math: MathAst.source(Worked.numericNumberTree(t1)) },
            { title: "Trapezoid T(2n)", math: MathAst.source(Worked.numericNumberTree(t2)) },
            { title: "Richardson extrapolation", math: MathAst.source(Worked.numericNumberTree(value)) }
        ]);
    }

    static adaptive(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 4 && args.length !== 5)
            return Worked.refuse("adaptive(f, a, b, tol, x)");
        const fn = WorkedNumerical.numericUnivariate(args[0], engine,
                                            args.length === 5 ? args[4] : null);
        if (fn.error)
            return Worked.refuse(fn.error);
        let a, b, tol;
        try {
            const check = new SymbolicCheck();
            a = check.value(args[1], new Map());
            b = check.value(args[2], new Map());
            tol = check.value(args[3], new Map());
        } catch (error) {
            return Worked.refuse("a, b and tol must be numbers");
        }
        if (!Number.isFinite(a) || !Number.isFinite(b) || !(tol > 0) || !(b > a))
            return Worked.refuse("a < b and tol > 0");
        const f = fn.f, v = fn.varName;
        const at = (x) => WorkedNumerical.numericEval(f, v, x);
        const simpson = (x0, x1, f0, fm, f1) => (x1 - x0) * (f0 + 4 * fm + f1) / 6;
        const intervals = [];
        const rec = (x0, x1, f0, fm, f1, whole, eps, depth) => {
            const m = (x0 + x1) / 2, lm = (x0 + m) / 2, rm = (m + x1) / 2;
            const flm = at(lm), frm = at(rm);
            if (!Number.isFinite(flm) || !Number.isFinite(frm))
                throw new Error(Locale.Text("the function has no finite value in the interval"));
            const left = simpson(x0, m, f0, flm, fm);
            const right = simpson(m, x1, fm, frm, f1);
            const delta = left + right - whole;
            if (depth <= 0 || Math.abs(delta) <= 15 * eps) {
                const value = left + right + delta / 15;
                intervals.push([x0, x1, value]);
                return value;
            }
            return rec(x0, m, f0, flm, fm, left, eps / 2, depth - 1) +
                   rec(m, x1, fm, frm, f1, right, eps / 2, depth - 1);
        };
        let value;
        try {
            const fa = at(a), fm = at((a + b) / 2), fb = at(b);
            if (![fa, fm, fb].every(Number.isFinite))
                return Worked.refuse("the function has no finite value on the interval");
            const whole = simpson(a, b, fa, fm, fb);
            value = rec(a, b, fa, fm, fb, whole, tol, 20);
        } catch (error) {
            return Worked.refuse(error.message || "the adaptive quadrature failed");
        }
        if (!Number.isFinite(value))
            return Worked.refuse("the approximation did not stay finite");
        let reference;
        try {
            reference = Worked.numericSimpson(at, a, b, 2048);
        } catch (error) {
            reference = NaN;
        }
        if (!Number.isFinite(reference) ||
            !Symbolic.close(value, reference, Math.max(1e-5, tol * 100)))
            return Worked.refuse("the adaptive integral does not check with numbers");
        const answer = Worked.numericShown(value, engine, options, exact);
        if (!answer)
            return Worked.refuse("the approximation could not be written");
        const steps = [
            { title: "Function", math: MathAst.source(f) },
            { title: "Tolerance", math: MathAst.source(Worked.numericNumberTree(tol)) }
        ];
        if (intervals.length && intervals.length <= 40)
            steps.push({ title: "Subintervals", math: MathAst.source(Worked.numericMatrix(intervals)) });
        steps.push({ title: "Approximation", math: MathAst.source(Worked.numericNumberTree(value)) });
        return Worked.captureResult(capture, answer, steps);
    }

    static heun(top, engine, options, exact, capture) {
        const setup = WorkedNumerical.odeNumericSetup(top, engine, "heun");
        if (setup.error)
            return Worked.refuse(setup.error);
        const f = setup.f, xn = setup.xName, yn = setup.yName;
        const at = (x, y) => {
            try {
                return new SymbolicCheck().value(f, new Map([[xn, x], [yn, y]]));
            } catch (error) { return NaN; }
        };
        let x = setup.x0, y = setup.y0;
        const h = setup.h;
        const rows = [[0, x, y]];
        for (let k = 1; k <= setup.n; k++) {
            const k1 = at(x, y);
            const k2 = at(x + h, y + h * k1);
            if (!Number.isFinite(k1) || !Number.isFinite(k2))
                return Worked.refuse("the function has no finite value");
            y = y + h * (k1 + k2) / 2;
            x = setup.x0 + k * h;
            if (!Number.isFinite(y))
                return Worked.refuse("Heun's method did not stay finite");
            rows.push([k, x, y]);
        }
        const answer = Worked.numericShown(y, engine, options, exact);
        if (!answer)
            return Worked.refuse("the approximation could not be written");
        const free = Worked.freeSorted(f, new Set([xn, yn]));
        const ok = Worked.verifyScalarAnswer(answer.Tree, free, (env) => {
            const val = (xx, yy) => {
                const m = new Map(env);
                m.set(xn, xx);
                m.set(yn, yy);
                return new SymbolicCheck().value(f, m);
            };
            let xx = setup.x0, yy = setup.y0;
            for (let k = 0; k < setup.n; k++) {
                const a = val(xx, yy);
                const b = val(xx + h, yy + h * a);
                if (!Number.isFinite(a) || !Number.isFinite(b))
                    return NaN;
                yy += h * (a + b) / 2;
                xx += h;
            }
            return yy;
        });
        if (!ok)
            return Worked.refuse("the Heun approximation does not check with numbers");
        const steps = [
            { title: "Function", math: MathAst.source(f) },
            { title: "Step size h", math: MathAst.source(Worked.numericNumberTree(h)) },
            { title: "Iteration table", math: MathAst.source(Worked.numericMatrix(rows)) },
            { title: "Approximation", math: MathAst.source(Worked.numericNumberTree(y)) }
        ];
        return Worked.captureResult(capture, answer, steps);
    }

    /* A cubic spline through sorted points, with the second derivatives at
     * the knots solved for the endpoint condition: natural (S'' = 0),
     * parabolic (S'' constant on each end interval) or cubic (S''
     * extrapolated linearly from the nearest interior knots). */
    static solveTridiagonal(lower, diag, upper, rhs) {
        const n = rhs.length;
        const b = diag.slice(), c = upper.slice(), d = rhs.slice();
        for (let i = 1; i < n; i++) {
            if (Math.abs(b[i - 1]) < 1e-14)
                return null;
            const factor = lower[i] / b[i - 1];
            b[i] -= factor * c[i - 1];
            d[i] -= factor * d[i - 1];
        }
        if (Math.abs(b[n - 1]) < 1e-14)
            return null;
        const x = new Array(n).fill(0);
        x[n - 1] = d[n - 1] / b[n - 1];
        for (let i = n - 2; i >= 0; i--) {
            if (Math.abs(b[i]) < 1e-14)
                return null;
            x[i] = (d[i] - c[i] * x[i + 1]) / b[i];
        }
        return x;
    }

    static splineCompute(kind, pts, xt) {
        const n = pts.length;
        const h = [], delta = [], y = [];
        for (let i = 0; i < n; i++)
            y.push(pts[i].y);
        for (let i = 0; i < n - 1; i++) {
            h.push(pts[i + 1].x - pts[i].x);
            delta.push((pts[i + 1].y - pts[i].y) / h[i]);
        }
        let M = new Array(n).fill(0);
        if (n >= 3) {
            if (kind === "natural") {
                const lower = new Array(n).fill(0);
                const diag = new Array(n).fill(0);
                const upper = new Array(n).fill(0);
                const rhs = new Array(n).fill(0);
                diag[0] = 1;
                diag[n - 1] = 1;
                for (let i = 1; i < n - 1; i++) {
                    lower[i] = h[i - 1];
                    diag[i] = 2 * (h[i - 1] + h[i]);
                    upper[i] = h[i];
                    rhs[i] = 6 * (delta[i] - delta[i - 1]);
                }
                const solved = WorkedNumerical.solveTridiagonal(lower, diag, upper, rhs);
                if (!solved)
                    return { error: "the spline system is singular" };
                M = solved;
            } else if (kind === "parabolic" || (kind === "cubic" && n === 3)) {
                const lower = new Array(n).fill(0);
                const diag = new Array(n).fill(0);
                const upper = new Array(n).fill(0);
                const rhs = new Array(n).fill(0);
                diag[0] = 1; upper[0] = -1;
                lower[n - 1] = -1; diag[n - 1] = 1;
                for (let i = 1; i < n - 1; i++) {
                    lower[i] = h[i - 1];
                    diag[i] = 2 * (h[i - 1] + h[i]);
                    upper[i] = h[i];
                    rhs[i] = 6 * (delta[i] - delta[i - 1]);
                }
                const solved = WorkedNumerical.solveTridiagonal(lower, diag, upper, rhs);
                if (!solved)
                    return { error: "the spline system is singular" };
                M = solved;
            } else if (kind === "cubic") {
                const count = n - 2;
                const lower = new Array(count).fill(0);
                const diag = new Array(count).fill(0);
                const upper = new Array(count).fill(0);
                const rhs = new Array(count).fill(0);
                if (count === 2) {
                    const h0 = h[0], h1 = h[1], h2 = h[2];
                    diag[0] = 3 * h0 + 2 * h1 + h0 * h0 / h1;
                    upper[0] = h1 - h0 * h0 / h1;
                    rhs[0] = 6 * (delta[1] - delta[0]);
                    lower[1] = h1 - h2 * h2 / h1;
                    diag[1] = 2 * h1 + 3 * h2 + h2 * h2 / h1;
                    rhs[1] = 6 * (delta[2] - delta[1]);
                } else {
                    for (let i = 1; i < n - 1; i++) {
                        const k = i - 1;
                        if (i === 1) {
                            const h0 = h[0], h1 = h[1];
                            diag[k] = 3 * h0 + 2 * h1 + h0 * h0 / h1;
                            upper[k] = h1 - h0 * h0 / h1;
                        } else if (i === n - 2) {
                            const hp = h[n - 3], hl = h[n - 2];
                            lower[k] = hp - hl * hl / hp;
                            diag[k] = 2 * hp + 3 * hl + hl * hl / hp;
                        } else {
                            lower[k] = h[i - 1];
                            diag[k] = 2 * (h[i - 1] + h[i]);
                            upper[k] = h[i];
                        }
                        rhs[k] = 6 * (delta[i] - delta[i - 1]);
                    }
                }
                const solved = WorkedNumerical.solveTridiagonal(lower, diag, upper, rhs);
                if (!solved)
                    return { error: "the spline system is singular" };
                for (let k = 0; k < count; k++)
                    M[k + 1] = solved[k];
                M[0] = M[1] + (h[0] / h[1]) * (M[1] - M[2]);
                M[n - 1] = M[n - 2] + (h[n - 2] / h[n - 3]) * (M[n - 2] - M[n - 3]);
            }
        }
        const b = new Array(n - 1).fill(0), c = new Array(n - 1).fill(0),
              d = new Array(n - 1).fill(0);
        for (let i = 0; i < n - 1; i++) {
            b[i] = delta[i] - h[i] * (2 * M[i] + M[i + 1]) / 6;
            c[i] = M[i] / 2;
            d[i] = (M[i + 1] - M[i]) / (6 * h[i]);
        }
        let seg = n - 2;
        for (let i = 0; i < n - 1; i++)
            if (xt >= pts[i].x && xt <= pts[i + 1].x) {
                seg = i;
                break;
            }
        const dx = xt - pts[seg].x;
        const value = pts[seg].y + b[seg] * dx + c[seg] * dx * dx +
                      d[seg] * dx * dx * dx;
        if (!Number.isFinite(value))
            return { error: "the spline value did not stay finite" };
        let ok = true;
        try {
            for (let i = 0; i < n; i++) {
                const at = i === n - 1 ? n - 2 : i;
                const u = pts[i].x - pts[at].x;
                const v = pts[at].y + b[at] * u + c[at] * u * u + d[at] * u * u * u;
                if (!Symbolic.close(v, pts[i].y, 1e-7))
                    ok = false;
            }
        } catch (error) {
            ok = false;
        }
        if (!ok)
            return { error: "the spline does not pass through the points" };
        return { value: value, b: b, c: c, d: d };
    }

    static splineOperation(top, engine, options, exact, capture, kind, name) {
        const args = top.args || [];
        if (args.length !== 2)
            return Worked.refuse(name + "([x0, y0; x1, y1; ...], x)");
        const rows = Worked.parseMatrixNode(args[0], engine);
        if (!rows || rows.length < 2 || !rows.every((row) => row.length === 2))
            return Worked.refuse("points as a matrix [x0, y0; x1, y1; ...]");
        const vals = Worked.numericRows(rows, new Map());
        if (!Worked.allFinite(vals))
            return Worked.refuse("the points must be numbers");
        const pts = vals.map((row) => ({ x: row[0], y: row[1] }))
                        .sort((a, b) => a.x - b.x);
        for (let i = 1; i < pts.length; i++)
            if (Math.abs(pts[i].x - pts[i - 1].x) < 1e-12)
                return Worked.refuse("the x values must be distinct");
        const target = Worked.numericArg(args[1], engine, "x must be a number");
        if (target.error)
            return Worked.refuse(target.error);
        const xt = target.value;
        if (xt < pts[0].x - 1e-12 || xt > pts[pts.length - 1].x + 1e-12)
            return Worked.refuse("x must be between the first and last x");
        const computed = WorkedNumerical.splineCompute(kind, pts, xt);
        if (computed.error)
            return Worked.refuse(computed.error);
        const answer = Worked.numericShown(computed.value, engine, options, exact);
        if (!answer)
            return Worked.refuse("the spline value could not be written");
        const pointsTree = { type: "matrix", rows: pts.map((p) => [
            Worked.numericNumberTree(p.x), Worked.numericNumberTree(p.y)]) };
        return Worked.captureResult(capture, answer, [
            { title: "Points", math: MathAst.source(pointsTree) },
            { title: "Spline coefficients", math: MathAst.source(Worked.numericMatrix(
                pts.map((point, i) => [point.y,
                                       i < computed.b.length ? computed.b[i] : 0,
                                       i < computed.c.length ? computed.c[i] : 0,
                                       i < computed.d.length ? computed.d[i] : 0]))) },
            { title: "Spline value", math: MathAst.source(Worked.numericNumberTree(computed.value)) }
        ]);
    }

    static cubicspline(top, engine, options, exact, capture) {
        return WorkedNumerical.splineOperation(top, engine, options, exact, capture,
                                               "natural", "cubicspline");
    }

    static lspline(top, engine, options, exact, capture) {
        return WorkedNumerical.splineOperation(top, engine, options, exact, capture,
                                               "natural", "lspline");
    }

    static pspline(top, engine, options, exact, capture) {
        return WorkedNumerical.splineOperation(top, engine, options, exact, capture,
                                               "parabolic", "pspline");
    }

    static cspline(top, engine, options, exact, capture) {
        return WorkedNumerical.splineOperation(top, engine, options, exact, capture,
                                               "cubic", "cspline");
    }

    /* ------------------------------------------------------------- Brent */

    static brentRun(at, a, b, n) {
        let fa = at(a), fb = at(b);
        if (!Number.isFinite(fa) || !Number.isFinite(fb))
            return { error: "the function has no finite value at a or b" };
        if (Math.abs(fa) <= 1e-15)
            return { root: a, rows: [] };
        if (Math.abs(fb) <= 1e-15)
            return { root: b, rows: [] };
        if (fa * fb > 0)
            return { error: "f(a) and f(b) must have opposite signs" };
        let a0 = a, b0 = b, f0 = fa, f1 = fb;
        if (Math.abs(f0) < Math.abs(f1)) {
            let t = a0; a0 = b0; b0 = t;
            t = f0; f0 = f1; f1 = t;
        }
        let left = a0, right = b0;
        let fl = f0, fr = f1;
        let c = left, fc = fl;
        let d = 0, mflag = true;
        const rows = [];
        const tol = (x) => 1e-15 * Math.max(1, Math.abs(x));
        let x = right;
        for (let k = 1; k <= n; k++) {
            if (Math.abs(fr) <= 1e-15 || Math.abs(right - left) <= tol(right)) {
                x = right;
                break;
            }
            let s;
            if (fl !== fl || fr !== fr || fc !== fc)
                return { error: "the function has no finite value" };
            if (fl !== fc && fr !== fc) {
                const d1 = (fl - fr) * (fl - fc);
                const d2 = (fr - fl) * (fr - fc);
                const d3 = (fc - fl) * (fc - fr);
                if (d1 !== 0 && d2 !== 0 && d3 !== 0)
                    s = left * fr * fc / d1 + right * fl * fc / d2 +
                        c * fl * fr / d3;
                else
                    s = right - fr * (right - left) / (fr - fl);
            } else if (fl !== fr) {
                s = right - fr * (right - left) / (fr - fl);
            } else {
                s = (left + right) / 2;
            }
            if (!Number.isFinite(s))
                s = (left + right) / 2;
            const q = (3 * left + right) / 4;
            const between = (s > Math.min(q, right) && s < Math.max(q, right)) ||
                            (s === right);
            const tooClose = (mflag && Math.abs(s - right) >= Math.abs(right - c) / 2) ||
                             (!mflag && Math.abs(s - right) >= Math.abs(c - d) / 2) ||
                             (mflag && Math.abs(right - c) < tol(right)) ||
                             (!mflag && Math.abs(c - d) < tol(right));
            if (!between || tooClose) {
                s = (left + right) / 2;
                mflag = true;
            } else {
                mflag = false;
            }
            const fs = at(s);
            if (!Number.isFinite(fs))
                return { error: "the function has no finite value at an iterate" };
            rows.push([k, left, right, s, fs]);
            d = c;
            c = right;
            fc = fr;
            if (fl * fs < 0) {
                right = s;
                fr = fs;
            } else {
                left = s;
                fl = fs;
            }
            if (Math.abs(fl) < Math.abs(fr)) {
                let t = left; left = right; right = t;
                t = fl; fl = fr; fr = t;
            }
            x = right;
        }
        if (!Number.isFinite(x))
            return { error: "the root did not stay finite" };
        return { root: x, rows: rows };
    }

    static brent(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 4 && args.length !== 5)
            return Worked.refuse("brent(f, a, b, n, x)");
        const fn = WorkedNumerical.numericUnivariate(args[0], engine,
                                            args.length === 5 ? args[4] : null);
        if (fn.error)
            return Worked.refuse(fn.error);
        let a, b, n;
        try {
            const check = new SymbolicCheck();
            a = check.value(args[1], new Map());
            b = check.value(args[2], new Map());
            n = check.value(args[3], new Map());
        } catch (error) {
            return Worked.refuse("a, b and n must be numbers");
        }
        if (!Number.isFinite(a) || !Number.isFinite(b) || !Number.isInteger(n) ||
            n < 1 || n > 50)
            return Worked.refuse("a, b numbers and n a whole number from 1 to 50");
        const f = fn.f, v = fn.varName;
        const run = WorkedNumerical.brentRun(
            (x) => WorkedNumerical.numericEval(f, v, x), a, b, n);
        if (run.error)
            return Worked.refuse(run.error);
        const answer = Worked.numericShown(run.root, engine, options, exact);
        if (!answer)
            return Worked.refuse("the root could not be written");
        const free = Worked.freeSorted(f, new Set([v]));
        const ok = Worked.verifyScalarAnswer(answer.Tree, free, (env) => {
            const at = (x) => {
                const m = new Map(env);
                m.set(v, x);
                return new SymbolicCheck().value(f, m);
            };
            const again = WorkedNumerical.brentRun(at, a, b, n);
            return again.error ? NaN : again.root;
        });
        if (!ok)
            return Worked.refuse("the Brent root does not check with numbers");
        const steps = [{ title: "Function", math: MathAst.source(f) },
                       { title: "Initial interval", math: MathAst.source(Worked.Wm([
                           Worked.numericNumberTree(a), Worked.numericNumberTree(b)])) }];
        if (run.rows.length)
            steps.push({ title: "Iteration table", math: MathAst.source(Worked.numericMatrix(run.rows)) });
        steps.push({ title: "Approximation", math: MathAst.source(Worked.numericNumberTree(run.root)) });
        return Worked.captureResult(capture, answer, steps);
    }

    /* ------------------------------------------------ multivariable helpers */

    static vectorNode(node, engine, count, label) {
        const raw = Worked.inlineNode(node, engine, null);
        if (!raw)
            return { error: label };
        let items = null;
        if (count === 1 && raw && raw.type !== "matrix")
            items = [raw];
        else
            items = Worked.items(raw);
        if (!items || items.length !== count)
            return { error: label };
        const values = [];
        try {
            for (const item of items) {
                const value = new SymbolicCheck().value(item, new Map());
                if (!Number.isFinite(value))
                    return { error: label };
                values.push(value);
            }
        } catch (error) {
            return { error: label };
        }
        return { values: values };
    }

    static evaluateComponents(components, vars, x, env) {
        const values = [];
        for (const component of components) {
            const map = new Map(env || []);
            vars.forEach((v, i) => map.set(v, x[i]));
            try {
                const value = new SymbolicCheck().value(component, map);
                if (!Number.isFinite(value))
                    return null;
                values.push(value);
            } catch (error) {
                return null;
            }
        }
        return values;
    }

    /* ----------------------------------------------------------- Broyden */

    static broydenRun(components, vars, start, n, env) {
        const m = vars.length;
        const evalF = (x) => WorkedNumerical.evaluateComponents(
            components, vars, x, env);
        let x = start.slice();
        let Fx = evalF(x);
        if (!Fx)
            return { error: "the system has no finite value at the initial point" };
        const J0 = [];
        for (let i = 0; i < m; i++)
            J0.push(new Array(m).fill(0));
        for (let j = 0; j < m; j++) {
            const h = 1e-6 * Math.max(1, Math.abs(x[j]));
            const point = x.slice();
            point[j] += h;
            const Fp = evalF(point);
            if (!Fp)
                return { error: "the system has no finite value near the initial point" };
            for (let i = 0; i < m; i++)
                J0[i][j] = (Fp[i] - Fx[i]) / h;
        }
        const J = J0.map((row) => row.slice());
        const rows = [];
        for (let k = 1; k <= n; k++) {
            const right = Fx.map((value) => -value);
            let step;
            try {
                step = SolveBlock.solveGaussian(J.map((row) => row.slice()), right);
            } catch (error) {
                step = null;
            }
            if (!step || step.some((value) => !Number.isFinite(value)))
                return { error: "the Jacobian is singular" };
            const next = x.map((value, j) => value + step[j]);
            if (next.some((value) => !Number.isFinite(value)))
                return { error: "Broyden's method did not stay finite" };
            const Fnext = evalF(next);
            if (!Fnext)
                return { error: "the system has no finite value at an iterate" };
            let residual = 0;
            for (const value of Fnext)
                residual = Math.max(residual, Math.abs(value));
            rows.push([k].concat(next, [residual]));
            const denom = step.reduce((sum, value) => sum + value * value, 0);
            if (denom > 1e-30) {
                for (let i = 0; i < m; i++) {
                    let predicted = 0;
                    for (let j = 0; j < m; j++)
                        predicted += J[i][j] * step[j];
                    const diff = Fnext[i] - Fx[i] - predicted;
                    for (let j = 0; j < m; j++)
                        J[i][j] += diff * step[j] / denom;
                }
            }
            x = next;
            Fx = Fnext;
        }
        return { x: x, rows: rows, J0: J0 };
    }

    static broyden(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 4)
            return Worked.refuse("broyden([f, g, ...], [x, y, ...], [a, b, ...], n)");
        const vars = Worked.namesOf(args[1]);
        if (!vars || !vars.length || new Set(vars).size !== vars.length)
            return Worked.refuse("the variables must be different names, like [x, y]");
        const raw = Worked.inlineNode(args[0], engine, vars);
        if (!raw)
            return Worked.refuse("the system of equations");
        let components;
        if (vars.length === 1 && raw.type !== "matrix")
            components = [raw];
        else {
            components = Worked.items(raw);
            if (!components || components.length !== vars.length)
                return Worked.refuse("one equation per variable");
        }
        if (Worked.freeSorted(raw, new Set(vars)).length)
            return Worked.refuse("the system must depend on its variables only");
        const start = WorkedNumerical.vectorNode(args[2], engine, vars.length,
                                                 "the start vector must have one number per variable");
        if (start.error)
            return Worked.refuse(start.error);
        const count = Worked.numericArg(args[3], engine,
                                        "n must be a whole number from 1 to 50");
        if (count.error || !Number.isInteger(count.value) || count.value < 1 ||
            count.value > 50)
            return Worked.refuse("n must be a whole number from 1 to 50");
        const n = count.value;
        const run = WorkedNumerical.broydenRun(components, vars, start.values, n, new Map());
        if (run.error)
            return Worked.refuse(run.error);
        const answer = WorkedStatistics.numericRowResult(run.x, engine, options, exact);
        if (!answer)
            return Worked.refuse("the solution could not be written");
        const ok = (() => {
            try {
                const again = WorkedNumerical.broydenRun(components, vars, start.values, n,
                                                         new Map());
                if (again.error || again.x.length !== run.x.length)
                    return false;
                return again.x.every((value, i) =>
                    Symbolic.close(value, run.x[i], 1e-6));
            } catch (error) {
                return false;
            }
        })();
        if (!ok)
            return Worked.refuse("the Broyden solution does not check with numbers");
        const steps = [
            { title: "System", math: MathAst.source(raw) },
            { title: "Initial Jacobian", math: MathAst.source(Worked.numericMatrix(run.J0)) },
            { title: "Iteration table", math: MathAst.source(Worked.numericMatrix(run.rows)) },
            { title: "Solution", math: MathAst.source(Worked.numericMatrix([run.x])) }
        ];
        return Worked.captureResult(capture, answer, steps);
    }

    /* ------------------------------------------------------- Nelder-Mead */

    static nelderMeadRun(f, vars, start, n, env) {
        const dim = vars.length;
        const evalAt = (x) => {
            const map = new Map(env || []);
            vars.forEach((v, i) => map.set(v, x[i]));
            try {
                const value = new SymbolicCheck().value(f, map);
                return Number.isFinite(value) ? value : Infinity;
            } catch (error) {
                return Infinity;
            }
        };
        const compare = (a, b) => {
            if (a.f !== b.f)
                return a.f - b.f;
            for (let i = 0; i < dim; i++)
                if (a.x[i] !== b.x[i])
                    return a.x[i] - b.x[i];
            return 0;
        };
        let simplex = [];
        const origin = start.slice();
        simplex.push({ x: origin.slice(), f: evalAt(origin) });
        for (let i = 0; i < dim; i++) {
            const point = origin.slice();
            const delta = point[i] !== 0 ? 0.05 * point[i] : 0.05;
            point[i] += delta;
            simplex.push({ x: point, f: evalAt(point) });
        }
        if (simplex.some((point) => !Number.isFinite(point.f)))
            return { error: "the function has no finite value at the initial simplex" };
        const initial = simplex.map((point) => point.x.slice());
        simplex.sort(compare);
        const rows = [];
        const alpha = 1, gamma = 2, rho = 0.5, sigma = 0.5;
        for (let k = 1; k <= n; k++) {
            const best = simplex[0];
            const worst = simplex[dim];
            const second = simplex[dim - 1];
            const centroid = new Array(dim).fill(0);
            for (let i = 0; i < dim; i++)
                for (let j = 0; j < dim; j++)
                    centroid[j] += simplex[i].x[j] / dim;
            const reflect = centroid.map((v, j) => v + alpha * (v - worst.x[j]));
            const fr = evalAt(reflect);
            let replace = null;
            let shrink = false;
            if (fr < best.f) {
                const expand = centroid.map((v, j) => v + gamma * (reflect[j] - v));
                const fe = evalAt(expand);
                replace = fe < fr ? { x: expand, f: fe } : { x: reflect, f: fr };
            } else if (fr < second.f) {
                replace = { x: reflect, f: fr };
            } else if (fr < worst.f) {
                const contract = centroid.map((v, j) => v + rho * (reflect[j] - v));
                const fc = evalAt(contract);
                if (fc <= fr)
                    replace = { x: contract, f: fc };
                else
                    shrink = true;
            } else {
                const contract = centroid.map((v, j) => v + rho * (worst.x[j] - v));
                const fc = evalAt(contract);
                if (fc < worst.f)
                    replace = { x: contract, f: fc };
                else
                    shrink = true;
            }
            if (shrink) {
                simplex = simplex.map((point, i) => {
                    if (i === 0)
                        return point;
                    const x = point.x.map((v, j) => best.x[j] + sigma * (v - best.x[j]));
                    return { x: x, f: evalAt(x) };
                });
            } else if (replace) {
                simplex[dim] = replace;
            }
            simplex.sort(compare);
            rows.push([k].concat(simplex[0].x.slice(), [simplex[0].f]));
        }
        return { x: simplex[0].x.slice(), rows: rows, initial: initial };
    }

    static neldermead(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 4)
            return Worked.refuse("neldermead(f, [x, y, ...], [a, b, ...], n)");
        const vars = Worked.namesOf(args[1]);
        if (!vars || !vars.length || new Set(vars).size !== vars.length)
            return Worked.refuse("the variables must be different names, like [x, y]");
        const f = Worked.inlineNode(args[0], engine, vars);
        if (!f)
            return Worked.refuse("the function");
        if (Worked.freeSorted(f, new Set(vars)).length)
            return Worked.refuse("the function must depend on its variables only");
        const start = WorkedNumerical.vectorNode(args[2], engine, vars.length,
                                                 "the start vector must have one number per variable");
        if (start.error)
            return Worked.refuse(start.error);
        const count = Worked.numericArg(args[3], engine,
                                        "n must be a whole number from 1 to 200");
        if (count.error || !Number.isInteger(count.value) || count.value < 1 ||
            count.value > 200)
            return Worked.refuse("n must be a whole number from 1 to 200");
        const n = count.value;
        const run = WorkedNumerical.nelderMeadRun(f, vars, start.values, n, new Map());
        if (run.error)
            return Worked.refuse(run.error);
        const answer = WorkedStatistics.numericRowResult(run.x, engine, options, exact);
        if (!answer)
            return Worked.refuse("the point could not be written");
        const ok = (() => {
            try {
                const again = WorkedNumerical.nelderMeadRun(f, vars, start.values, n, new Map());
                if (again.error || again.x.length !== run.x.length)
                    return false;
                return again.x.every((value, i) =>
                    Symbolic.close(value, run.x[i], 1e-6));
            } catch (error) {
                return false;
            }
        })();
        if (!ok)
            return Worked.refuse("the Nelder-Mead point does not check with numbers");
        const steps = [
            { title: "Function", math: MathAst.source(f) },
            { title: "Iteration table", math: MathAst.source(Worked.numericMatrix(run.rows)) },
            { title: "Best point", math: MathAst.source(Worked.numericMatrix([run.x])) }
        ];
        return Worked.captureResult(capture, answer, steps);
    }
}
