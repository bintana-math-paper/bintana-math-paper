/*
 * WorkedOde -- the worked differential equations operations: separable and
 * first-order linear equations, constant-coefficient second order
 * (undetermined coefficients, variation of parameters), Cauchy-Euler,
 * Laplace, power series and reduction of order, each checked in the
 * equation.  Their shared helpers, the dispatch and the answer checks are in
 * Worked.js.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 */
"use strict";

export class WorkedOde {

    static odeAnalyze(node, engine) {
        const eq = Worked.inlineNode(node, engine, null);
        if (!eq)
            return { error: "the equation" };
        let y = null, x = null, order = 0, bad = false;
        Symbolic.walk(eq, (n) => {
            if (!n || n.type !== "call" || n.name !== "diff")
                return;
            const a = n.args || [];
            if (!a[0] || a[0].type !== "sym" || !a[1] || a[1].type !== "sym") {
                bad = true;
                return;
            }
            if (y && (y !== a[0].name || x !== a[1].name)) {
                bad = true;
                return;
            }
            y = a[0].name;
            x = a[1].name;
            let k = 1;
            if (a[2]) {
                if (a[2].type !== "num" || !new Regex(/^[0-9]+$/).IsMatch(a[2].text)) {
                    bad = true;
                    return;
                }
                k = Number(a[2].text);
            }
            if (!Number.isInteger(k) || k < 1 || k > 6) {
                bad = true;
                return;
            }
            order = Math.max(order, k);
        });
        if (bad)
            return { error: "one function of one variable, with diff(y, x), diff(y, x, 2), ..." };
        if (!y)
            return { error: "a differential equation has a derivative, as diff(y, x)" };
        return { eq: eq, y: y, x: x, order: order };
    }

    static odeParts(top, engine) {
        const args = top.args || [];
        if (!args.length || args.length > 3)
            return { error: "equation, optional initial values and x0" };
        const info = WorkedOde.odeAnalyze(args[0], engine);
        if (info.error)
            return info;
        info.valuesNode = args.length >= 2 ? args[1] : null;
        info.x0Node = args.length >= 3 ? args[2] : null;
        return info;
    }

    static odeReplace(node, y, x, map) {
        if (!node || typeof node !== "object")
            return node;
        if (Array.isArray(node))
            return node.map((item) => WorkedOde.odeReplace(item, y, x, map));
        if (node.type === "call" && node.name === "diff" &&
            node.args && node.args[0] && node.args[0].type === "sym" &&
            node.args[0].name === y && node.args[1] && node.args[1].type === "sym" &&
            node.args[1].name === x) {
            const k = node.args[2] ? Number(node.args[2].text) : 1;
            if (map.has(k))
                return JSON.parse(JSON.stringify(map.get(k)));
        }
        if (node.type === "sym" && node.name === y && map.has(0))
            return JSON.parse(JSON.stringify(map.get(0)));
        const copy = {};
        for (const key in node) {
            const value = node[key];
            copy[key] = value && typeof value === "object"
                      ? WorkedOde.odeReplace(value, y, x, map) : value;
        }
        return copy;
    }

    static odeZero(node, free) {
        if (!node)
            return false;
        if (MathAst.source(node) === "0")
            return true;
        const samples = Symbolic.samples(free || Worked.freeSorted(node, null), null);
        let good = 0;
        try {
            for (const env of samples) {
                const v = new SymbolicCheck().value(node, env);
                if (Number.isFinite(v) && Math.abs(v) < 1e-8)
                    good++;
            }
        } catch (error) { good = 0; }
        return good >= Math.min(2, samples.length) && good > 0;
    }

    static odeIntegrate(node, variable) {
        const r = Worked.evalGiacNode(Worked.Wc("integrate", [node, Worked.Ws(variable)]));
        if (r.error)
            return { error: r.error };
        return { tree: Worked.simplifyScalar(r.tree) };
    }

    static odeLinear(eq, y, x, order) {
        const used = new Set(Worked.freeSorted(eq, null));
        const names = [];
        for (let k = 0; k <= order; k++) {
            const name = Worked.odeFresh(used, k === 0 ? "Y0" : "Y" + k);
            used.add(name);
            names.push(name);
        }
        const map = new Map();
        names.forEach((name, k) => map.set(k, Worked.Ws(name)));
        const H = eq.type === "binary" && eq.op === "="
                ? Worked.Wo("-", eq.left, eq.right) : eq;
        const Hwith = WorkedOde.odeReplace(H, y, x, map);
        const a = [];
        for (let k = 0; k <= order; k++) {
            const r = Worked.evalGiacNode(Worked.Wc("diff", [Hwith, Worked.Ws(names[k])]));
            if (r.error)
                return { error: r.error };
            const coef = Worked.simplifyScalar(r.tree);
            const namesIn = Worked.freeSorted(coef, null);
            if (namesIn.some((name) => names.indexOf(name) >= 0))
                return { error: "the equation is not linear in " + y + " and its derivatives" };
            a.push(coef);
        }
        let sum = null;
        for (let k = 0; k <= order; k++) {
            const term = Worked.Wo("*", Worked.Wg(a[k]), Worked.Wg(map.get(k)));
            sum = sum === null ? term : Worked.Wo("+", sum, term);
        }
        const g = Worked.simplifyScalar(Worked.Wo("-", Hwith, sum));
        const free = Worked.freeSorted(eq, null);
        if (!Worked.nonzeroAtSample([a[order]], free))
            return { error: "the highest derivative has coefficient 0" };
        return { a: a, g: g, rhs: Worked.simplifyScalar(Worked.Wo("-", Worked.Wn(0), g)),
                 free: free };
    }

    static odeConstant(a, x) {
        return a.every((coef) => Worked.freeSorted(coef, null).indexOf(x) < 0);
    }

    static odeSolve(eq, valuesNode, x0Node, engine, options) {
        const args = [eq];
        if (valuesNode)
            args.push(valuesNode);
        if (x0Node)
            args.push(x0Node);
        const call = Worked.Wc("dsolve", args);
        const expression = MathAst.source(call);
        let result = null;
        try {
            result = Symbolic.dsolve(expression, engine, options);
        } catch (error) {
            result = null;
        }
        if (result && result.Tree)
            return result;
        if (typeof OdeSolve !== "undefined") {
            try {
                const ode = OdeSolve.read(expression);
                if (ode) {
                    const calculus = OdeSolve.solve(ode, engine && engine.defined || new Set());
                    const shown = OdeSolve.shown(calculus.text, calculus.renames, calculus.prefix);
                    if (shown)
                        return Symbolic.result(shown.text, shown.tree, false, false);
                }
            } catch (error) { /* refused below */ }
        }
        return null;
    }

    static odeValuesList(node, order) {
        if (!node)
            return [];
        let items = Worked.items(node);
        if (!items)
            items = [node];
        if (items.length === 1 && order === 1)
            return items;
        return items.length === order ? items : null;
    }

    static odeHomEquation(lin, y, x, order) {
        let lhs = null;
        for (let k = 0; k <= order; k++) {
            let inner;
            if (k === 0) {
                inner = Worked.Ws(y);
            } else {
                const diffArgs = [Worked.Ws(y), Worked.Ws(x)];
                if (k > 1)
                    diffArgs.push(Worked.Wn(k));
                inner = Worked.Wc("diff", diffArgs);
            }
            const term = Worked.Wo("*", Worked.Wg(lin.a[k]), Worked.Wg(inner));
            lhs = lhs === null ? term : Worked.Wo("+", lhs, term);
        }
        return Worked.Wo("=", lhs, Worked.Wn(0));
    }

    static odeParticular(generalTree) {
        const map = new Map();
        Symbolic.walk(generalTree, (n) => {
            if (n.type === "sym" && new Regex(/^C[0-9]+$/).IsMatch(n.name))
                map.set(n.name, Worked.Wn(0));
        });
        if (!map.size)
            return generalTree;
        return Worked.simplifyScalar(Worked.replaceSymbols(generalTree, map));
    }

    static odeCheck(eq, y, x, order, tree, values, x0) {
        try {
            return Symbolic.solves(eq, y, x, order, tree, values || [], x0 || null);
        } catch (error) {
            return false;
        }
    }

    static odeStep(title, math) {
        return math === null || math === undefined || math === "" ? null
             : { title: title, math: typeof math === "string" ? math : MathAst.source(math) };
    }

    static odeDiffCall(y, x, k) {
        const args = [Worked.Ws(y), Worked.Ws(x)];
        if (k > 1)
            args.push(Worked.Wn(k));
        return Worked.Wc("diff", args);
    }

    static odeFirstDerivative(eq, y, x) {
        const used = new Set(Worked.freeSorted(eq, null));
        const name = Worked.odeFresh(used, "Yd");
        const map = new Map([[1, Worked.Ws(name)]]);
        const H = eq.type === "binary" && eq.op === "="
                ? Worked.Wo("-", eq.left, eq.right) : eq;
        const Hwith = WorkedOde.odeReplace(H, y, x, map);
        const M = Worked.odeDiff(Hwith, name, 1);
        if (M.error)
            return { error: M.error };
        const N = Worked.simplifyScalar(Worked.Wo("-", Hwith,
            Worked.Wo("*", Worked.Wg(M.tree), Worked.Wg(Worked.Ws(name)))));
        const namesIn = Worked.freeSorted(M.tree, null).concat(Worked.freeSorted(N, null));
        if (namesIn.indexOf(name) >= 0)
            return { error: "the equation is not first order in the derivative" };
        const free = Worked.freeSorted(eq, null);
        if (!Worked.nonzeroAtSample([M.tree], free))
            return { error: "the derivative has coefficient 0" };
        return { tree: Worked.simplifyScalar(Worked.Wo("/",
            Worked.Wg(Worked.Wo("-", Worked.Wn(0), Worked.Wg(N))),
            Worked.Wg(M.tree))) };
    }

    static separable(top, engine, options, exact, capture) {
        const p = WorkedOde.odeParts(top, engine);
        if (p.error)
            return Worked.refuse(p.error);
        if (p.order !== 1)
            return Worked.refuse("separable takes a first-order equation");
        const solvedDerivative = WorkedOde.odeFirstDerivative(p.eq, p.y, p.x);
        if (solvedDerivative.error)
            return Worked.refuse(solvedDerivative.error);
        const R = solvedDerivative.tree;
        const Rx = Worked.odeDiff(R, p.x, 1);
        const Ry = Worked.odeDiff(R, p.y, 1);
        const Rxy = Worked.odeDiff(Rx.error ? R : Rx.tree, p.y, 1);
        if (Rx.error || Ry.error || Rxy.error)
            return Worked.refuse("could not test whether the equation is separable");
        const condition = Worked.simplifyScalar(Worked.Wo("-",
            Worked.Wo("*", Worked.Wg(R), Worked.Wg(Rxy.tree)),
            Worked.Wo("*", Worked.Wg(Rx.tree), Worked.Wg(Ry.tree))));
        const free = Worked.freeSorted({ type: "matrix", rows: [[R]] }, null);
        if (!WorkedOde.odeZero(condition, free))
            return Worked.refuse("the equation is not separable");
        const factors = WorkedOde.separableFactors(R, p.x, p.y);
        const result = WorkedOde.odeSolve(p.eq, p.valuesNode, p.x0Node, engine, options);
        if (!result)
            return Worked.refuse(Symbolic.why || "the separable equation could not be solved");
        const steps = [];
        const eqStep = WorkedOde.odeStep("Equation", p.eq);
        if (eqStep) steps.push(eqStep);
        const derivativeCall = WorkedOde.odeDiffCall(p.y, p.x, 1);
        steps.push(WorkedOde.odeStep("Solve for the derivative",
            Worked.Wo("=", derivativeCall, R)));
        if (factors) {
            steps.push(WorkedOde.odeStep("Separate the variables",
                Worked.Wo("=", Worked.Wo("/", Worked.Wg(derivativeCall), Worked.Wg(factors.g)),
                          factors.f)));
            const left = Worked.Wc("integrate",
                [Worked.Wo("/", Worked.Wn(1), Worked.Wg(factors.g)), Worked.Ws(p.y)]);
            const right = Worked.Wc("integrate", [factors.f, Worked.Ws(p.x)]);
            steps.push(WorkedOde.odeStep("Integrate both sides",
                Worked.Wo("=", left, Worked.Wo("+", Worked.Wg(right), Worked.Wg(Worked.Ws("C"))))));
        }
        steps.push(WorkedOde.odeStep("Solution", result.Tree));
        return Worked.captureResult(capture, result, steps);
    }

    static separableFactors(R, x, y) {
        const factored = Worked.evalGiacNode(Worked.Wc("factor", [R]));
        const tree = factored.error ? R : factored.tree;
        const xs = [], ys = [], constants = [];
        const add = (list, node, exp) => {
            if (exp === 1)
                list.push(node);
            else if (exp > 0)
                list.push(Worked.Wo("^", Worked.Wg(node), Worked.Wn(exp)));
            else if (exp < 0)
                list.push(Worked.Wo("/", Worked.Wn(1),
                    Worked.Wg(Worked.Wo("^", Worked.Wg(node), Worked.Wn(-exp)))));
        };
        const collect = (node, exp) => {
            if (!node || typeof node !== "object")
                return false;
            if (node.type === "group")
                return collect(node.value, exp);
            if (node.type === "unary" && (node.op === "-" || node.op === "+")) {
                if (node.op === "-")
                    constants.push(Worked.Wn(-1));
                return collect(node.arg || node.value, exp);
            }
            if (node.type === "binary" && node.op === "*") {
                return collect(node.left, exp) && collect(node.right, exp);
            }
            if (node.type === "binary" && node.op === "/") {
                return collect(node.left, exp) && collect(node.right, -exp);
            }
            if (node.type === "binary" && node.op === "^" && node.right &&
                node.right.type === "num" && new Regex(/^[0-9]+$/).IsMatch(node.right.text))
                return collect(node.left, exp * Number(node.right.text));
            const names = Worked.freeSorted(node, null);
            if (names.indexOf(x) >= 0 && names.indexOf(y) >= 0)
                return false;
            if (names.indexOf(x) >= 0)
                add(xs, node, exp);
            else if (names.indexOf(y) >= 0)
                add(ys, node, exp);
            else
                constants.push(exp === 1 ? node
                    : Worked.Wo("^", Worked.Wg(node), Worked.Wn(exp)));
            return true;
        };
        if (!collect(tree, 1))
            return null;
        const product = (list) => {
            if (!list.length)
                return Worked.Wn(1);
            return list.reduce((a, b) => Worked.Wo("*", Worked.Wg(a), Worked.Wg(b)));
        };
        const f = Worked.simplifyScalar(product(constants.concat(xs)));
        const g = Worked.simplifyScalar(product(ys));
        return { f: f, g: g };
    }

    static firstorderlinear(top, engine, options, exact, capture) {
        const p = WorkedOde.odeParts(top, engine);
        if (p.error)
            return Worked.refuse(p.error);
        if (p.order !== 1)
            return Worked.refuse("firstorderlinear takes a first-order equation");
        const lin = WorkedOde.odeLinear(p.eq, p.y, p.x, 1);
        if (lin.error)
            return Worked.refuse(lin.error);
        const P = Worked.simplifyScalar(Worked.Wo("/", Worked.Wg(lin.a[0]), Worked.Wg(lin.a[1])));
        const Q = Worked.simplifyScalar(Worked.Wo("/", Worked.Wg(lin.rhs), Worked.Wg(lin.a[1])));
        const integralP = WorkedOde.odeIntegrate(P, p.x);
        const mu = integralP.error ? Worked.Wc("exp", [Worked.Wc("integrate",
            [P, Worked.Ws(p.x)])])
            : Worked.simplifyScalar(Worked.Wc("exp", [integralP.tree]));
        const muQ = Worked.simplifyScalar(Worked.Wo("*", Worked.Wg(mu), Worked.Wg(Q)));
        const integralMuQ = WorkedOde.odeIntegrate(muQ, p.x);
        const result = WorkedOde.odeSolve(p.eq, p.valuesNode, p.x0Node, engine, options);
        if (!result)
            return Worked.refuse(Symbolic.why || "the first-order linear equation could not be solved");
        const steps = [];
        const eqStep = WorkedOde.odeStep("Equation", p.eq);
        if (eqStep) steps.push(eqStep);
        steps.push(WorkedOde.odeStep("Standard form",
            Worked.Wo("=", Worked.Wo("+", Worked.Wg(WorkedOde.odeDiffCall(p.y, p.x, 1)),
                Worked.Wo("*", Worked.Wg(P), Worked.Wg(Worked.Ws(p.y)))),
                Q)));
        steps.push(WorkedOde.odeStep("Integrating factor",
            Worked.Wo("=", Worked.Ws("mu"), mu)));
        const integralNode = integralMuQ.error
            ? Worked.Wc("integrate", [muQ, Worked.Ws(p.x)])
            : integralMuQ.tree;
        steps.push(WorkedOde.odeStep("Multiply by the factor and integrate",
            Worked.Wo("=", Worked.Ws(p.y),
                Worked.Wo("/", Worked.Wg(Worked.Wo("+", Worked.Wg(integralNode),
                    Worked.Wg(Worked.Ws("C1")))), Worked.Wg(mu)))));
        steps.push(WorkedOde.odeStep("Solution", result.Tree));
        return Worked.captureResult(capture, result, steps);
    }

    static secondorder(top, engine, options, exact, capture) {
        const p = WorkedOde.odeParts(top, engine);
        if (p.error)
            return Worked.refuse(p.error);
        if (p.order !== 2)
            return Worked.refuse("secondorder takes a second-order equation");
        const lin = WorkedOde.odeLinear(p.eq, p.y, p.x, 2);
        if (lin.error)
            return Worked.refuse(lin.error);
        if (!WorkedOde.odeZero(lin.g, lin.free))
            return Worked.refuse("secondorder solves homogeneous equations");
        if (!WorkedOde.odeConstant(lin.a, p.x))
            return Worked.refuse("secondorder needs constant coefficients");
        const r = Worked.Ws("r");
        const charPoly = Worked.simplifyScalar(Worked.Wo("+",
            Worked.Wo("+",
                Worked.Wo("*", Worked.Wg(lin.a[2]), Worked.Wg(Worked.Wo("^", Worked.Wg(r), Worked.Wn(2)))),
                Worked.Wo("*", Worked.Wg(lin.a[1]), Worked.Wg(r))),
            Worked.Wg(lin.a[0])));
        const roots = Worked.evalGiacNode(Worked.Wc("csolve",
            [Worked.Wo("=", charPoly, Worked.Wn(0)), r]));
        if (roots.error)
            return Worked.refuse(roots.error);
        const result = WorkedOde.odeSolve(p.eq, p.valuesNode, p.x0Node, engine, options);
        if (!result)
            return Worked.refuse(Symbolic.why || "the second-order equation could not be solved");
        const steps = [];
        const eqStep = WorkedOde.odeStep("Equation", p.eq);
        if (eqStep) steps.push(eqStep);
        steps.push(WorkedOde.odeStep("Characteristic equation",
            Worked.Wo("=", charPoly, Worked.Wn(0))));
        steps.push(WorkedOde.odeStep("Roots", roots.tree));
        steps.push(WorkedOde.odeStep("Solution", result.Tree));
        return Worked.captureResult(capture, result, steps);
    }

    static cauchyEuler(top, engine, options, exact, capture) {
        const p = WorkedOde.odeParts(top, engine);
        if (p.error)
            return Worked.refuse(p.error);
        if (p.order !== 2)
            return Worked.refuse("cauchyEuler takes a second-order equation");
        const lin = WorkedOde.odeLinear(p.eq, p.y, p.x, 2);
        if (lin.error)
            return Worked.refuse(lin.error);
        if (!WorkedOde.odeZero(lin.g, lin.free))
            return Worked.refuse("cauchyEuler solves homogeneous equations");
        const x = p.x;
        const xSym = Worked.Ws(x);
        const A = Worked.simplifyScalar(Worked.Wo("/", Worked.Wg(lin.a[2]),
            Worked.Wg(Worked.Wo("^", Worked.Wg(xSym), Worked.Wn(2)))));
        const B = Worked.simplifyScalar(Worked.Wo("/", Worked.Wg(lin.a[1]), Worked.Wg(xSym)));
        const C = lin.a[0];
        if (!WorkedOde.odeConstant([A, B, C], x))
            return Worked.refuse("cauchyEuler needs a x^2 y'' + b x y' + c y");
        if (!WorkedOde.odeZero(Worked.simplifyScalar(Worked.Wo("-", lin.a[2],
            Worked.Wo("*", Worked.Wg(A), Worked.Wg(Worked.Wo("^", Worked.Wg(xSym), Worked.Wn(2)))))), lin.free) ||
            !WorkedOde.odeZero(Worked.simplifyScalar(Worked.Wo("-", lin.a[1],
            Worked.Wo("*", Worked.Wg(B), Worked.Wg(xSym)))), lin.free))
            return Worked.refuse("cauchyEuler needs a x^2 y'' + b x y' + c y");
        const r = Worked.Ws("r");
        const charPoly = Worked.simplifyScalar(Worked.Wo("+",
            Worked.Wo("+",
                Worked.Wo("*", Worked.Wg(A), Worked.Wg(Worked.Wo("*", Worked.Wg(r),
                    Worked.Wg(Worked.Wo("-", Worked.Wg(r), Worked.Wn(1)))))),
                Worked.Wo("*", Worked.Wg(B), Worked.Wg(r))),
            Worked.Wg(C)));
        const roots = Worked.evalGiacNode(Worked.Wc("csolve",
            [Worked.Wo("=", charPoly, Worked.Wn(0)), r]));
        if (roots.error)
            return Worked.refuse(roots.error);
        const result = WorkedOde.odeSolve(p.eq, p.valuesNode, p.x0Node, engine, options);
        if (!result)
            return Worked.refuse(Symbolic.why || "the Cauchy-Euler equation could not be solved");
        const steps = [];
        const eqStep = WorkedOde.odeStep("Equation", p.eq);
        if (eqStep) steps.push(eqStep);
        steps.push(WorkedOde.odeStep("Coefficients",
            Worked.Wo("=",
                Worked.Wm([Worked.Ws("A"), Worked.Ws("B"), Worked.Ws("C")]),
                Worked.Wm([A, B, C]))));
        steps.push(WorkedOde.odeStep("Substitute x = e^t", Worked.Wo("=", charPoly, Worked.Wn(0))));
        steps.push(WorkedOde.odeStep("Roots", roots.tree));
        steps.push(WorkedOde.odeStep("Solution", result.Tree));
        return Worked.captureResult(capture, result, steps.filter(Boolean));
    }

    static byundeterminedcoefficients(top, engine, options, exact, capture) {
        const p = WorkedOde.odeParts(top, engine);
        if (p.error)
            return Worked.refuse(p.error);
        const lin = WorkedOde.odeLinear(p.eq, p.y, p.x, p.order);
        if (lin.error)
            return Worked.refuse(lin.error);
        if (!WorkedOde.odeConstant(lin.a, p.x))
            return Worked.refuse("byundeterminedcoefficients needs constant coefficients");
        if (WorkedOde.odeZero(lin.rhs, lin.free))
            return Worked.refuse("the equation is homogeneous: use secondorder");
        const homEq = WorkedOde.odeHomEquation(lin, p.y, p.x, p.order);
        const general = WorkedOde.odeSolve(p.eq, null, null, engine, options);
        const hom = WorkedOde.odeSolve(homEq, null, null, engine, options);
        const result = WorkedOde.odeSolve(p.eq, p.valuesNode, p.x0Node, engine, options);
        if (!general || !hom || !result)
            return Worked.refuse(Symbolic.why || "the equation could not be solved");
        const particular = WorkedOde.odeParticular(general.Tree);
        if (!WorkedOde.odeCheck(p.eq, p.y, p.x, p.order, particular, [], null))
            return Worked.refuse("the particular solution does not check in the equation");
        const steps = [];
        const eqStep = WorkedOde.odeStep("Equation", p.eq);
        if (eqStep) steps.push(eqStep);
        steps.push(WorkedOde.odeStep("Homogeneous solution", hom.Tree));
        steps.push(WorkedOde.odeStep("Particular solution", particular));
        steps.push(WorkedOde.odeStep("General solution", general.Tree));
        if (p.valuesNode)
            steps.push(WorkedOde.odeStep("Solution", result.Tree));
        return Worked.captureResult(capture, result, steps);
    }

    static byvariationofparameters(top, engine, options, exact, capture) {
        const p = WorkedOde.odeParts(top, engine);
        if (p.error)
            return Worked.refuse(p.error);
        if (p.order !== 2)
            return Worked.refuse("byvariationofparameters takes a second-order equation");
        const lin = WorkedOde.odeLinear(p.eq, p.y, p.x, 2);
        if (lin.error)
            return Worked.refuse(lin.error);
        if (!WorkedOde.odeConstant(lin.a, p.x))
            return Worked.refuse("byvariationofparameters needs constant coefficients");
        if (WorkedOde.odeZero(lin.rhs, lin.free))
            return Worked.refuse("the equation is homogeneous: use secondorder");
        const homEq = WorkedOde.odeHomEquation(lin, p.y, p.x, 2);
        const general = WorkedOde.odeSolve(p.eq, null, null, engine, options);
        const hom = WorkedOde.odeSolve(homEq, null, null, engine, options);
        const result = WorkedOde.odeSolve(p.eq, p.valuesNode, p.x0Node, engine, options);
        if (!general || !hom || !result)
            return Worked.refuse(Symbolic.why || "the equation could not be solved");
        const particular = WorkedOde.odeParticular(general.Tree);
        if (!WorkedOde.odeCheck(p.eq, p.y, p.x, 2, particular, [], null))
            return Worked.refuse("the particular solution does not check in the equation");
        const P = Worked.simplifyScalar(Worked.Wo("/", Worked.Wg(lin.a[1]), Worked.Wg(lin.a[2])));
        const integralP = WorkedOde.odeIntegrate(P, p.x);
        const intNode = integralP.error
            ? Worked.Wc("integrate", [P, Worked.Ws(p.x)]) : integralP.tree;
        const W = Worked.simplifyScalar(Worked.Wc("exp", [Worked.Wo("-",
            Worked.Wn(0), Worked.Wg(intNode))]));
        const steps = [];
        const eqStep = WorkedOde.odeStep("Equation", p.eq);
        if (eqStep) steps.push(eqStep);
        steps.push(WorkedOde.odeStep("Homogeneous solution", hom.Tree));
        steps.push(WorkedOde.odeStep("Wronskian", Worked.Wo("=", Worked.Ws("W"), W)));
        steps.push(WorkedOde.odeStep("Particular solution", particular));
        steps.push(WorkedOde.odeStep("General solution", general.Tree));
        if (p.valuesNode)
            steps.push(WorkedOde.odeStep("Solution", result.Tree));
        return Worked.captureResult(capture, result, steps);
    }

    static reduceorder(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 2)
            return Worked.refuse("reduceorder(equation, y1)");
        const p = WorkedOde.odeAnalyze(args[0], engine);
        if (p.error)
            return Worked.refuse(p.error);
        if (p.order !== 2)
            return Worked.refuse("reduceorder takes a second-order equation");
        const y1 = Worked.inlineNode(args[1], engine, [p.x]);
        if (!y1)
            return Worked.refuse("the known solution y1");
        const lin = WorkedOde.odeLinear(p.eq, p.y, p.x, 2);
        if (lin.error)
            return Worked.refuse(lin.error);
        if (!WorkedOde.odeZero(lin.g, lin.free))
            return Worked.refuse("reduceorder solves homogeneous equations");
        if (!WorkedOde.odeCheck(p.eq, p.y, p.x, 2, y1, [], null))
            return Worked.refuse("y1 is not a solution of the equation");
        const P = Worked.simplifyScalar(Worked.Wo("/", Worked.Wg(lin.a[1]), Worked.Wg(lin.a[2])));
        const integralP = WorkedOde.odeIntegrate(P, p.x);
        const intNode = integralP.error
            ? Worked.Wc("integrate", [P, Worked.Ws(p.x)]) : integralP.tree;
        const mu = Worked.simplifyScalar(Worked.Wc("exp", [Worked.Wo("-",
            Worked.Wn(0), Worked.Wg(intNode))]));
        const integrand = Worked.simplifyScalar(Worked.Wo("/", Worked.Wg(mu),
            Worked.Wg(Worked.Wo("^", Worked.Wg(y1), Worked.Wn(2)))));
        const integral = WorkedOde.odeIntegrate(integrand, p.x);
        if (integral.error || MathAst.source(integral.tree).indexOf("integrate(") >= 0)
            return Worked.refuse("the reduction of order needs an integral GiAC cannot do");
        const y2 = Worked.simplifyScalar(Worked.Wo("*", Worked.Wg(y1),
            Worked.Wg(integral.tree)));
        const general = Worked.simplifyScalar(Worked.Wo("+",
            Worked.Wo("*", Worked.Wg(Worked.Ws("C1")), Worked.Wg(y1)),
            Worked.Wo("*", Worked.Wg(Worked.Ws("C2")), Worked.Wg(y2))));
        if (!WorkedOde.odeCheck(p.eq, p.y, p.x, 2, general, [], null))
            return Worked.refuse("the second solution does not check in the equation");
        const solved = WorkedOde.odeSolve(p.eq, null, null, engine, options);
        const result = solved || Worked.odeShow(general, engine, options, exact);
        if (!result)
            return Worked.refuse("the general solution could not be written");
        const steps = [];
        const eqStep = WorkedOde.odeStep("Equation", p.eq);
        if (eqStep) steps.push(eqStep);
        steps.push(WorkedOde.odeStep("Known solution", Worked.Wo("=", Worked.Ws("y1"), y1)));
        steps.push(WorkedOde.odeStep("P = a1 / a2", Worked.Wo("=", Worked.Ws("P"), P)));
        steps.push(WorkedOde.odeStep("Second solution", Worked.Wo("=", Worked.Ws("y2"), y2)));
        steps.push(WorkedOde.odeStep("General solution", result.Tree));
        return Worked.captureResult(capture, result, steps);
    }

    static bylaplacetransform(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 2 && args.length !== 3)
            return Worked.refuse("bylaplacetransform(equation, [y0, y1, ...], 0)");
        const p = WorkedOde.odeAnalyze(args[0], engine);
        if (p.error)
            return Worked.refuse(p.error);
        if (args.length === 3) {
            try {
                const at = new SymbolicCheck().value(args[2], new Map());
                if (!Number.isFinite(at) || Math.abs(at) > 1e-12)
                    return Worked.refuse("the Laplace transform starts at 0");
            } catch (error) {
                return Worked.refuse("the initial point must be 0");
            }
        }
        const values = WorkedOde.odeValuesList(args[1], p.order);
        if (!values)
            return Worked.refuse("one initial value for each derivative, at 0");
        const lin = WorkedOde.odeLinear(p.eq, p.y, p.x, p.order);
        if (lin.error)
            return Worked.refuse(lin.error);
        if (!WorkedOde.odeConstant(lin.a, p.x))
            return Worked.refuse("bylaplacetransform needs constant coefficients");
        const used = new Set(Worked.freeSorted(p.eq, null).concat([p.x, p.y]));
        const sName = Worked.odeFresh(used, "s");
        const s = Worked.Ws(sName);
        const x = Worked.Ws(p.x);
        const f = lin.rhs;
        let F;
        if (WorkedOde.odeZero(f, lin.free)) {
            F = Worked.Wn(0);
        } else {
            const transformed = Worked.evalGiacNode(Worked.Wc("laplace", [f, x, s]));
            if (transformed.error || MathAst.source(transformed.tree).indexOf("laplace(") >= 0)
                return Worked.refuse("GiAC cannot transform the right-hand side");
            F = Worked.simplifyScalar(transformed.tree);
        }
        const termsA = [];
        for (let k = 0; k <= p.order; k++) {
            const power = k === 0 ? Worked.Wn(1) : Worked.Wo("^", Worked.Wg(s), Worked.Wn(k));
            termsA.push(Worked.Wo("*", Worked.Wg(lin.a[k]), Worked.Wg(power)));
        }
        const A = Worked.simplifyScalar(termsA.reduce((a, b) => Worked.Wo("+", a, b)));
        const initTerms = [];
        for (let k = 1; k <= p.order; k++) {
            for (let j = 0; j < k; j++) {
                const power = k - 1 - j === 0 ? Worked.Wn(1)
                            : Worked.Wo("^", Worked.Wg(s), Worked.Wn(k - 1 - j));
                initTerms.push(Worked.Wo("*",
                    Worked.Wg(Worked.Wo("*", Worked.Wg(lin.a[k]), Worked.Wg(power))),
                    Worked.Wg(values[j])));
            }
        }
        const initSum = initTerms.length
            ? Worked.simplifyScalar(initTerms.reduce((a, b) => Worked.Wo("+", a, b)))
            : Worked.Wn(0);
        const numerator = Worked.simplifyScalar(Worked.Wo("+", Worked.Wg(F),
            Worked.Wg(initSum)));
        const Y = Worked.simplifyScalar(Worked.Wo("/", Worked.Wg(numerator), Worked.Wg(A)));
        const inverse = Worked.evalGiacNode(Worked.Wc("ilaplace", [Y, s, x]));
        if (inverse.error || MathAst.source(inverse.tree).indexOf("ilaplace(") >= 0)
            return Worked.refuse("GiAC cannot invert the transform");
        const solution = Worked.simplifyScalar(inverse.tree);
        if (!WorkedOde.odeCheck(p.eq, p.y, p.x, p.order, solution, values, Worked.Wn(0)))
            return Worked.refuse("the inverse transform does not check in the equation");
        const result = Worked.odeShow(solution, engine, options, exact);
        if (!result)
            return Worked.refuse("the solution could not be written");
        const steps = [];
        const eqStep = WorkedOde.odeStep("Equation", p.eq);
        if (eqStep) steps.push(eqStep);
        steps.push(WorkedOde.odeStep("Laplace transform",
            Worked.Wo("=", Worked.Wo("*", Worked.Wg(A), Worked.Wg(Worked.Ws("Y"))),
                      numerator)));
        steps.push(WorkedOde.odeStep("Solve for Y", Worked.Wo("=", Worked.Ws("Y"), Y)));
        steps.push(WorkedOde.odeStep("Inverse transform", solution));
        return Worked.captureResult(capture, result, steps);
    }

    static byseries(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 3 && args.length !== 4)
            return Worked.refuse("byseries(equation, [y0, ...], x0, n) or byseries(equation, [y0, ...], n)");
        const p = WorkedOde.odeAnalyze(args[0], engine);
        if (p.error)
            return Worked.refuse(p.error);
        const valuesNode = args[1];
        const x0Node = args.length === 4 ? args[2] : Worked.Wn(0);
        const nNode = args.length === 4 ? args[3] : args[2];
        let n;
        try {
            n = new SymbolicCheck().value(nNode, new Map());
        } catch (error) {
            return Worked.refuse("the degree n must be a whole number");
        }
        if (!Number.isInteger(n) || n < p.order || n > 12)
            return Worked.refuse("n must be a whole number from the order to 12");
        const values = WorkedOde.odeValuesList(valuesNode, p.order);
        if (!values)
            return Worked.refuse("one initial value for each derivative, at x0");
        const lin = WorkedOde.odeLinear(p.eq, p.y, p.x, p.order);
        if (lin.error)
            return Worked.refuse(lin.error);
        if (!WorkedOde.odeConstant(lin.a, p.x))
            return Worked.refuse("byseries needs constant coefficients");
        const fact = (k) => { let v = 1; for (let i = 2; i <= k; i++) v *= i; return v; };
        const derivatives = [];
        for (let m = 0; m <= n; m++)
            derivatives.push(m === 0 ? lin.rhs
                : Worked.Wc("diff", [lin.rhs, Worked.Ws(p.x), Worked.Wn(m)]));
        const evaluated = Worked.evalAt(derivatives, [p.x], [x0Node]);
        if (evaluated.error)
            return Worked.refuse(evaluated.error, evaluated.failure);
        const fcoef = evaluated.values.map((v, m) =>
            Worked.simplifyScalar(Worked.Wo("/", Worked.Wg(v), Worked.Wg(Worked.Wn(fact(m))))));
        const c = [];
        for (let k = 0; k < p.order; k++)
            c.push(Worked.simplifyScalar(Worked.Wo("/", Worked.Wg(values[k]),
                Worked.Wg(Worked.Wn(fact(k))))));
        for (let m = 0; m <= n - p.order; m++) {
            let sum = null;
            for (let k = 0; k < p.order; k++) {
                const ratio = fact(m + k) / fact(m);
                const term = Worked.Wo("*",
                    Worked.Wg(Worked.Wo("*", Worked.Wg(lin.a[k]), Worked.Wg(Worked.Wn(ratio)))),
                    Worked.Wg(c[m + k]));
                sum = sum === null ? term : Worked.Wo("+", sum, term);
            }
            const ratio = fact(m + p.order) / fact(m);
            const denominator = Worked.Wo("*", Worked.Wg(lin.a[p.order]),
                Worked.Wg(Worked.Wn(ratio)));
            const numerator = Worked.Wo("-", Worked.Wg(fcoef[m]),
                Worked.Wg(sum || Worked.Wn(0)));
            c.push(Worked.simplifyScalar(Worked.Wo("/", Worked.Wg(numerator),
                Worked.Wg(denominator))));
        }
        const dx = Worked.Wo("-", Worked.Ws(p.x), Worked.Wg(x0Node));
        const terms = [];
        for (let k = 0; k <= n; k++) {
            if (k === 0) {
                terms.push(c[0]);
            } else {
                const power = Worked.Wo("^", Worked.Wg(dx), Worked.Wn(k));
                terms.push(Worked.Wo("*", Worked.Wg(c[k]), Worked.Wg(power)));
            }
        }
        const polynomial = Worked.simplifyScalar(terms.reduce((a, b) => Worked.Wo("+", a, b)));
        for (let k = 0; k < p.order; k++) {
            const check = Worked.simplifyScalar(Worked.Wo("-",
                Worked.Wo("*", Worked.Wg(c[k]), Worked.Wg(Worked.Wn(fact(k)))),
                Worked.Wg(values[k])));
            if (!WorkedOde.odeZero(check, lin.free))
                return Worked.refuse("the series does not meet the initial values");
        }
        const result = Worked.odeShow(polynomial, engine, options, exact);
        if (!result)
            return Worked.refuse("the series solution could not be written");
        const steps = [];
        const eqStep = WorkedOde.odeStep("Equation", p.eq);
        if (eqStep) steps.push(eqStep);
        steps.push(WorkedOde.odeStep("Coefficients", Worked.Wm(c)));
        steps.push(WorkedOde.odeStep("Series solution", polynomial));
        return Worked.captureResult(capture, result, steps);
    }
}
