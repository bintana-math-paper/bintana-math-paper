/*
 * Worked -- the student layer: operations worked out the way a course writes
 * them, on top of the paper's core calculus.  Math Papper owns this layer;
 * giac-flow only steps native GiAC expressions.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 */
"use strict";

export class Worked {

    /* Whether a formula is a call of a worked operation. */
    static handles(source) {
        if (typeof source !== "string")
            return false;
        try {
            const ast = MathAst.parse(source);
            const top = ast.type === "eval" ? ast.value : ast;
            if (!top || top.type !== "call" || !Worked.operations.has(top.name))
                return false;
            /* the core implicitdiff(eq, x, y) keeps its own Show steps chain;
             * only the point/partials forms are worked here */
            if (top.name === "implicitdiff") {
                const a = top.args || [];
                return a.length === 4 ||
                       (a.length === 3 && a[2] && a[2].type === "matrix");
            }
            return true;
        } catch (error) {
            return false;
        }
    }

    /* The steps of a worked call, as plain data for StepsForm: { ok, steps,
     * answer, warnings } or null when the formula is not one of ours or it
     * does not check. */
    static steps(source) {
        if (typeof source !== "string")
            return null;
        let ast;
        try {
            ast = MathAst.parse(StepSource.expanded(source));
        } catch (error) {
            return null;
        }
        const top = ast.type === "eval" ? ast.value : ast;
        if (!top || top.type !== "call" || !Worked.operations.has(top.name))
            return null;
        const capture = {};
        const result = Worked.answer(ast, { names: new Map(), vectors: new Map() },
                                     { format: null }, true, capture);
        if (!result || !capture.steps || !capture.steps.length)
            return null;
        return { ok: true, steps: capture.steps,
                 answer: capture.answer || MathAst.source(result.Tree),
                 warnings: [] };
    }

    /* The formula card of a worked operation, or null. */
    static formulaCard(top) {
        if (!top || top.type !== "call" || !Worked.operations.has(top.name))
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
        const cards = {
            line: ["Line through two points", "r(t) = P + t (Q − P)"],
            linedir: ["Line through a point", "r(t) = P + t v"],
            plane: ["Plane through three points", "n = (Q − P) × (R − P),  n · (X − P) = 0"],
            planen: ["Plane through a point", "n · (X − P) = 0"],
            lineeq: ["Line equation", "a x + b y = c, with (a, b) perpendicular to Q − P"],
            lineeqd: ["Line equation", "a x + b y = c, with (a, b) perpendicular to v"],
            planeeq: ["Plane equation", "a x + b y + c z = d, with (a, b, c) the normal"],
            distpointline: ["Distance from a point to a line", "d = |(P − P_0) × v| ∕ |v|"],
            distpointplane: ["Distance from a point to a plane", "d = |n · (P − P_0)| ∕ |n|"],
            distlines: ["Distance between two lines", "d = |(P_2 − P_1) · (v_1 × v_2)| ∕ |v_1 × v_2|"],
            projectpointline: ["Projection of a point on a line", "F = P_0 + ((P − P_0) · v ∕ |v|²) v"],
            projectpointplane: ["Projection of a point on a plane", "F = P − (n · (P − P_0) ∕ |n|²) n"],
            intersectlineplane: ["Line and plane intersection", "P_0 + t v,  t = n · (P_p − P_0) ∕ (n · v)"],
            correlation: ["Correlation", "r = Σ(x − x̄)(y − ȳ) ∕ √(Σ(x − x̄)² Σ(y − ȳ)²)"],
            normalpdf: ["Normal density", "f(x) = exp(−(x − μ)² ∕ (2σ²)) ∕ (σ √(2π))"],
            normalcdf: ["Normal distribution", "F(x) = 1 ∕ 2 (1 + erf((x − μ) ∕ (σ √2)))"],
            binomialpdf: ["Binomial probability", "P(X = k) = C(n, k) p^k (1 − p)^(n − k)"],
            trapezoid: ["Trapezoidal rule", "∫_a^b f ≈ h ∕ 2 (f(a) + 2 f(x₁) + … + f(b))"],
            simpson: ["Simpson's rule", "∫_a^b f ≈ h ∕ 3 (f(a) + 4 f(x₁) + 2 f(x₂) + … + f(b))"],
            eigenvectors: ["Eigenvectors", "a matrix whose rows are eigenvectors of A"],
            gramschmidt: ["Gram-Schmidt", "an orthonormal basis from the rows of M"],
            columnspace: ["Column space", "a basis of the columns of A"],
            rowspace: ["Row space", "a basis of the rows of A"],
            rref: ["Reduced row echelon form", "Gaussian elimination on the rows, pivots 1, zeros above and below"],
            rank: ["Rank", "the number of pivots in the row echelon form"],
            trace: ["Trace", "tr A = a_11 + a_22 + …"],
            nullspace: ["Null space", "a basis of the vectors x with A x = 0"],
            eigenvalues: ["Eigenvalues", "the roots of det(A − λ I) = 0"],
            characteristicpoly: ["Characteristic polynomial", "p(λ) = det(A − λ I)"],
            unit: ["Unit vector", "u = v ∕ |v|"],
            proj: ["Vector projection", "proj_v u = ((u · v) ∕ (v · v)) v"],
            angle: ["Angle between vectors", "cos θ = (u · v) ∕ (|u| |v|)"],
            midpoint: ["Midpoint", "M = (P + Q) ∕ 2"],
            slope: ["Slope", "m = (y₂ − y₁) ∕ (x₂ − x₁)"],
            distance: ["Distance", "d = |Q − P|"],
            completesquare: ["Complete the square", "a x² + b x + c = a (x + b ∕ (2a))² + c − b² ∕ (4a)"],
            partialfractions: ["Partial fractions", "a rational function as a sum of simpler fractions"],
            trigexpand: ["Trigonometric expansion", "sin(a ± b), cos(a ± b) and products as sums"],
            dirderivto: ["Directional derivative",
                "D_u f(P) = ∇f(P) · (Q − P) ∕ |Q − P|"],
            linearize: ["Linear approximation",
                "L(X) = f(P) + ∇f(P) · (X − P)"],
            chainrule: ["Chain rule",
                "dw ∕ dt = ∇w · dr ∕ dt, one term per inner function"],
            changevars: ["Change of variables",
                "∬ f(x, y) dx dy = ∬ f(x(u, v), y(u, v)) |det J| du dv"],
            secondderivtest: ["Second derivative test",
                "D = f_xx f_yy − f_xy²: D > 0 and f_xx > 0 minimum, D > 0 and f_xx < 0 maximum, D < 0 saddle"],
            tripleproduct: ["Triple scalar product",
                "u · (v × w) = det[u, v, w]"],
            multiintegrate: ["Iterated integral",
                "∬ f dA = ∫ (∫ f dy) dx, the inner integral first"],
            averagevalue: ["Average value",
                "f_avg = (1 ∕ Volume) ∬ f dA"],
            centerofmass: ["Center of mass",
                "x̄ = ∬ x ρ dA ∕ ∬ ρ dA, ȳ = ∬ y ρ dA ∕ ∬ ρ dA"],
            surfacearea: ["Surface area",
                "S = ∬ √(1 + f_x² + f_y²) dA"],
            errorprop: ["Error propagation",
                "|Δf| ≤ |f_x| |Δx| + |f_y| |Δy|; relative = |Δf| ∕ |f|"],
            lagrange: ["Lagrange multipliers",
                "∇f = λ ∇g and g = c"],
            relatedrates: ["Related rates",
                "d ∕ dt F(x(t), …) = Σ F_x dx ∕ dt = 0"]
        };
        const card = cards[top.name];
        if (card)
            return { operation: top.name, title: card[0], formula: card[1] };
        if (top.name === "dirderiv") {
            return { operation: "dirderiv", title: "Directional derivative",
                     formula: "D_u f(P) = ∇f(P) · u, with u = v ∕ |v|" };
        }
        if (top.name === "tangentplane") {
            const vsList = names(args.length >= 3 ? args[1] : null);
            const implicit = (vsList && vsList.length === 3) ||
                             (args[0] && args[0].type === "binary" && args[0].op === "=");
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


    // ------------------------------------------------------------- helpers
    static refuse(why, failure) {
        Symbolic.why = why;
        Symbolic.failure = failure || "";
        return null;
    }

    static Ws(name) { return { type: "sym", name: name }; }
    static Wn(v) { return { type: "num", text: String(v) }; }
    static Wc(name, args) { return { type: "call", name: name, args: args }; }
    static Wo(op, left, right) { return { type: "binary", op: op, left: left, right: right }; }
    static Wg(n) { return { type: "group", value: n }; }
    static Wm(items) { return { type: "matrix", rows: [items] }; }

    static items(node) {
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
    }

    static namesOf(node) {
        const items = node && node.type === "sym" ? [node] : Worked.items(node);
        if (!items || !items.length || !items.every((v) => v.type === "sym"))
            return null;
        return items.map((v) => v.name);
    }

    static inlineNode(node, engine, bound) {
        try {
            return Symbolic.inline(node, engine && engine.names ? engine.names : new Map(),
                                   new Set(bound || []), 0);
        } catch (error) {
            return null;
        }
    }

    static replaceSymbols(node, map) {
        if (!node || typeof node !== "object")
            return node;
        if (Array.isArray(node))
            return node.map((item) => Worked.replaceSymbols(item, map));
        if (node.type === "sym" && map.has(node.name))
            return { type: "group", value: JSON.parse(JSON.stringify(map.get(node.name))) };
        const copy = {};
        for (const key in node)
            copy[key] = node[key] && typeof node[key] === "object"
                      ? Worked.replaceSymbols(node[key], map) : node[key];
        return copy;
    }

    static freeSorted(node, bound) {
        const rank = (name) => {
            const at = ["x", "y", "z", "w"].indexOf(name);
            return at < 0 ? 9 : at;
        };
        return Symbolic.free(node, bound || null).filter((name) => name !== "i")
            .sort((a, b) => rank(a) - rank(b) || (a < b ? -1 : a > b ? 1 : 0));
    }

    static evalGiacNode(node) {
        const expr = StepSource.engine(MathAst.source(node));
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
                return { error: "GiAC crashed while working this out", failure: "crash" };
            if (reply && reply.timeout)
                return { error: "GiAC did not finish in time", failure: "timeout" };
            return { error: "GiAC has no answer for this one" };
        }
        const tree = Symbolic.read(reply.answer);
        if (!tree)
            return { error: "GiAC's answer is not one the paper reads: " + reply.answer };
        return { tree: tree };
    }

    static atPoint(node, vars, point) {
        return Worked.Wc("subst", [node,
            Worked.Wm(vars.map((v) => Worked.Ws(v))),
            Worked.Wm(point.map((v) => JSON.parse(JSON.stringify(v))))]);
    }

    static evalAt(nodes, vars, point) {
        const req = Worked.Wm(nodes.map((node) => Worked.atPoint(node, vars, point)));
        const r = Worked.evalGiacNode(req);
        if (r.error)
            return r;
        const values = Worked.items(r.tree);
        if (!values || values.length !== nodes.length)
            return { error: "GiAC's answer is not a vector of values" };
        return { values: values };
    }

    static parsePoint(node, vars) {
        const items = Worked.items(node);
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
    }

    static parseBounds(args, start) {
        const bounds = [];
        for (let k = start; k < args.length; k++) {
            const items = Worked.items(args[k]);
            if (!items || items.length !== 3 || !items[0] || items[0].type !== "sym")
                return null;
            const name = items[0].name;
            if (bounds.some((b) => b.name === name))
                return null;
            bounds.push({ name: name, lo: items[1], hi: items[2] });
        }
        return bounds.length ? bounds : null;
    }

    static nestedIntegrate(fNode, bounds) {
        let expr = fNode;
        for (let k = bounds.length - 1; k >= 0; k--)
            expr = Worked.Wc("integrate", [expr, bounds[k].lo, bounds[k].hi,
                                            Worked.Ws(bounds[k].name)]);
        return expr;
    }

    static detAst(rows, n) {
        if (n === 1) return rows[0][0];
        if (n === 2) return Worked.Wo("-",
            Worked.Wo("*", rows[0][0], rows[1][1]),
            Worked.Wo("*", rows[0][1], rows[1][0]));
        const term = (a, b, c) => Worked.Wo("*", a, Worked.Wo("-", b, c));
        return Worked.Wo("+", Worked.Wo("-",
            term(rows[0][0], rows[1][1], rows[2][2]),
            term(rows[0][1], rows[1][0], rows[2][2])),
            term(rows[0][2], rows[1][0], rows[2][1]));
    }

    static captureResult(capture, result, steps) {
        if (capture && result) {
            capture.steps = steps.filter((step) => step && step.math);
            capture.answer = result.Tree ? MathAst.source(result.Tree) : result.Text;
        }
        return result;
    }

    static matrixResult(results) {
        const rows = results.map((r) => [r.Tree]);
        const tree = { type: "matrix", rows: rows };
        return Symbolic.result(Symbolic.text(tree, new Set()), tree,
                               results.some((r) => r.Approximate),
                               results.some((r) => r.Formatted));
    }

    static rowResult(results) {
        const tree = { type: "matrix", rows: [results.map((r) => r.Tree)] };
        return Symbolic.result(Symbolic.text(tree, new Set()), tree,
                               results.some((r) => r.Approximate),
                               results.some((r) => r.Formatted));
    }

    static coreAnswer(expr, engine, options, exact) {
        return Symbolic.answer(MathAst.source(expr),
                               engine || { names: new Map(), vectors: new Map() },
                               options, exact);
    }

    static parseVarsAndPoint(top, engine, explicit) {
        const args = top.args || [];
        let vars;
        if (explicit) {
            const inlined = Worked.inlineNode(args[1], engine, null);
            vars = Worked.namesOf(inlined);
        } else {
            const f = Worked.inlineNode(args[0], engine, null);
            vars = f ? Worked.freeSorted(f, null) : null;
        }
        if (!vars || !vars.length || new Set(vars).size !== vars.length)
            return null;
        const f = Worked.inlineNode(args[0], engine, vars);
        const pNode = Worked.inlineNode(args[explicit ? 2 : 1], engine, vars);
        const point = Worked.parsePoint(pNode, vars);
        if (!f || !point)
            return null;
        return { vars: vars, f: f, point: point };
    }

    // ---------------------------------------------------------- operations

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

    static multiintegrate(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length < 2 || args.length > 4)
            return Worked.refuse("multiintegrate(f, [x, a, b], [y, c, d], ...)");
        const bounds = Worked.parseBounds(args, 1);
        if (!bounds)
            return Worked.refuse("bounds like [x, a, b], [y, c, d] (1 to 3 variables)");
        const names = bounds.map((b) => b.name);
        const f = Worked.inlineNode(args[0], engine, names);
        if (!f)
            return Worked.refuse("the integrand");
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
        return Worked.captureResult(capture, result, [
            { title: "Integrand", math: MathAst.source(f) },
            { title: "Nested integral", math: MathAst.source(expr) },
            { title: "Value", math: MathAst.source(result.Tree) }
        ]);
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

    static parseVectorNode(node, engine) {
        const inlined = Worked.inlineNode(node, engine, null);
        if (!inlined)
            return null;
        const items = Worked.items(inlined);
        if (!items || (items.length !== 2 && items.length !== 3))
            return null;
        return items;
    }

    static vecSub(a, b) { return a.map((x, k) => Worked.Wo("-", x, b[k])); }
    static vecAdd(a, b) { return a.map((x, k) => Worked.Wo("+", x, b[k])); }
    static vecScale(a, s) { return a.map((x) => Worked.Wo("*", Worked.Wg(s), Worked.Wg(x))); }
    static vecDot(a, b) {
        let s = null;
        for (let k = 0; k < a.length; k++) {
            const term = Worked.Wo("*", Worked.Wg(a[k]), Worked.Wg(b[k]));
            s = s === null ? term : Worked.Wo("+", s, term);
        }
        return s === null ? Worked.Wn(0) : s;
    }
    static vecCross(a, b) {
        return [
            Worked.Wo("-", Worked.Wo("*", a[1], b[2]), Worked.Wo("*", a[2], b[1])),
            Worked.Wo("-", Worked.Wo("*", a[2], b[0]), Worked.Wo("*", a[0], b[2])),
            Worked.Wo("-", Worked.Wo("*", a[0], b[1]), Worked.Wo("*", a[1], b[0]))
        ];
    }
    static vecNormSq(a) { return Worked.vecDot(a, a); }
    static vecNorm(a) { return Worked.Wc("sqrt", [Worked.vecNormSq(a)]); }
    static simplifyScalar(node) {
        const r = Worked.evalGiacNode(Worked.Wc("simplify", [node]));
        return r.tree || node;
    }
    static vectorResult(components) {
        const cells = components.map((c) => Worked.simplifyScalar(c));
        const tree = { type: "matrix", rows: [cells] };
        return Symbolic.result(Symbolic.text(tree, new Set()), tree, false, false);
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
        const rows = Worked.matrixRows(Worked.inlineNode(node, engine, null));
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
                return { p: P, n: Worked.vecCross(Worked.vecSub(Q, P), Worked.vecSub(R, P)) };
            }
            if (a.length !== 2)
                return null;
            const n = Worked.parseVectorNode(a[1], engine);
            if (!n || n.length !== 3)
                return null;
            return { p: P, n: n };
        }
        const rows = Worked.matrixRows(Worked.inlineNode(node, engine, null));
        if (!rows || rows.length !== 2 || rows[0].length !== 3 || rows[1].length !== 3)
            return null;
        return { p: rows[0], n: rows[1] };
    }
    static nonzeroAtSample(vec, free) {
        const samples = Symbolic.samples(free, null);
        let good = 0;
        for (const env of samples) {
            try {
                const vals = vec.map((x) => new SymbolicCheck().value(x, env));
                if (vals.every(Number.isFinite) && Math.hypot(...vals) > 1e-12)
                    good++;
            } catch (error) { /* not numeric */ }
        }
        return good > 0;
    }
    static freeOfVectors(vecs) {
        return Worked.freeSorted({ type: "matrix", rows: [].concat(...vecs) }, null);
    }
    static verifyScalarAnswer(answer, free, expected) {
        const samples = Symbolic.samples(free, null);
        let good = 0;
        try {
            for (const env of samples) {
                const want = expected(env);
                const got = new SymbolicCheck().value(answer, env);
                if (!Number.isFinite(want) || !Number.isFinite(got) ||
                    !Symbolic.close(want, got, 1e-5))
                    continue;
                good++;
            }
        } catch (error) { good = 0; }
        return good;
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
        const n = Worked.vecCross(Worked.vecSub(Q, P), Worked.vecSub(R, P));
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
            n = Worked.vecCross(Worked.vecSub(Q, P), Worked.vecSub(R, P));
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
        const L = Worked.parseLineNode(args[1], engine);
        if (!P || !L || P.length !== L.p.length)
            return Worked.refuse("a point and a line of the same dimension");
        if (!Worked.nonzeroAtSample(L.d, Worked.freeOfVectors([P, L.p, L.d])))
            return Worked.refuse("the line has zero direction");
        const v = Worked.vecSub(P, L.p);
        const num = P.length === 2
            ? Worked.Wc("abs", [Worked.Wo("-",
                Worked.Wo("*", Worked.Wg(v[0]), Worked.Wg(L.d[1])),
                Worked.Wo("*", Worked.Wg(v[1]), Worked.Wg(L.d[0])))])
            : Worked.vecNorm(Worked.vecCross(v, L.d));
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
        const pl = Worked.parsePlaneNode(args[1], engine);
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
        const A = Worked.parseLineNode(args[0], engine);
        const B = Worked.parseLineNode(args[1], engine);
        if (!A || !B || A.p.length !== 3 || B.p.length !== 3)
            return Worked.refuse("two lines in three dimensions");
        const free = Worked.freeOfVectors([A.p, A.d, B.p, B.d]);
        const cross = Worked.vecCross(A.d, B.d);
        if (!Worked.nonzeroAtSample(cross, free)) {
            // parallel: the distance from one point to the other line
            const v = Worked.vecSub(B.p, A.p);
            const num = Worked.vecNorm(Worked.vecCross(v, A.d));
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
        const L = Worked.parseLineNode(args[1], engine);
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
        const pl = Worked.parsePlaneNode(args[1], engine);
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
        const L = Worked.parseLineNode(args[0], engine);
        const pl = Worked.parsePlaneNode(args[1], engine);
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



    // ------------------------------------------------ linear algebra helpers
    static giacNode(node) {
        if (!node)
            return "0";
        if (node.type === "group")
            return "(" + Worked.giacNode(node.value) + ")";
        if (node.type === "matrix")
            return "[" + node.rows.map((row) =>
                "[" + row.map((cell) => Worked.giacNode(cell)).join(",") + "]").join(",") + "]";
        const text = StepSource.engine(MathAst.source(node));
        return text === null ? MathAst.source(node) : text;
    }

    static evalRaw(text) {
        let reply;
        try {
            reply = GiacFlow.call({ op: "eval", expr: text,
                                    timeout_ms: Symbolic.timeout });
        } catch (error) {
            return { error: String(error.message || error) };
        }
        if (!reply || !reply.ok || reply.timeout || !reply.answer) {
            if (reply && reply.crashed)
                return { error: "GiAC crashed while working this out", failure: "crash" };
            if (reply && reply.timeout)
                return { error: "GiAC did not finish in time", failure: "timeout" };
            return { error: "GiAC has no answer for this one" };
        }
        const tree = Symbolic.read(reply.answer);
        if (!tree)
            return { error: "GiAC's answer is not one the paper reads: " + reply.answer };
        return { tree: tree };
    }

    static unwrap(node) {
        let n = node;
        while (n && n.type === "group")
            n = n.value;
        return n;
    }

    static matrixFromTree(tree) {
        const t = Worked.unwrap(tree);
        if (!t || t.type !== "matrix")
            return null;
        let rows = t.rows;
        if (rows.length === 1 && rows[0].length === 0)
            return [];
        if (rows.length === 1 && rows[0].length === 1 &&
            Worked.unwrap(rows[0][0]).type === "matrix" &&
            Worked.unwrap(rows[0][0]).rows.length === 1 &&
            Worked.unwrap(rows[0][0]).rows[0].length === 0)
            return [];
        if (rows.length === 1 && rows[0].length &&
            rows[0].every((cell) => Worked.unwrap(cell).type === "matrix")) {
            return rows[0].map((cell) => {
                const r = Worked.unwrap(cell).rows;
                return r.length === 1 ? r[0] : r.map((x) => x[0]);
            });
        }
        if (rows.length > 1 && rows.every((r) => r.length === 1 &&
            Worked.unwrap(r[0]).type === "matrix")) {
            return rows.map((r) => {
                const rr = Worked.unwrap(r[0]).rows;
                return rr.length === 1 ? rr[0] : rr.map((x) => x[0]);
            });
        }
        return rows;
    }

    static matrixResultRows(rows) {
        if (!rows.length)
            rows = [];
        const tree = { type: "matrix", rows: rows };
        return Symbolic.result(Symbolic.text(tree, new Set()), tree, false, false);
    }

    static parseMatrixNode(node, engine) {
        const inlined = Worked.inlineNode(node, engine, null);
        const t = Worked.unwrap(inlined);
        if (!t || t.type !== "matrix" || !t.rows.length || !t.rows[0].length)
            return null;
        const width = t.rows[0].length;
        if (!t.rows.every((r) => r.length === width))
            return null;
        return t.rows;
    }

    static freeOfRows(rows) {
        return Worked.freeSorted({ type: "matrix", rows: rows }, null);
    }

    static numericRows(rows, env) {
        const check = new SymbolicCheck();
        return rows.map((row) => row.map((cell) => check.value(cell, env)));
    }

    static allFinite(rows) {
        return rows && rows.every((row) => row.every(Number.isFinite));
    }

    static rref(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 1)
            return Worked.refuse("rref(M)");
        const M = Worked.parseMatrixNode(args[0], engine);
        if (!M)
            return Worked.refuse("a matrix");
        const r = Worked.evalRaw("rref(" + Worked.giacNode(args[0]) + ")");
        if (r.error)
            return Worked.refuse(r.error, r.failure);
        const rows = Worked.matrixFromTree(r.tree);
        if (!rows)
            return Worked.refuse("GiAC's answer is not a matrix");
        const free = Worked.freeOfRows(M);
        const samples = Symbolic.samples(free, null);
        let good = 0;
        try {
            for (const env of samples) {
                const A = Worked.numericRows(M, env);
                const R = Worked.numericRows(rows, env);
                if (!Worked.allFinite(A) || !Worked.allFinite(R) ||
                    R.length !== A.length || R[0].length !== A[0].length)
                    continue;
                const rank = LinearAlgebra.rank(A);
                let pivots = 0, ok = true, seenZero = false;
                for (let i = 0; i < R.length; i++) {
                    let lead = -1;
                    for (let j = 0; j < R[i].length; j++)
                        if (Math.abs(R[i][j]) > 1e-8) { lead = j; break; }
                    if (lead < 0) { seenZero = true; continue; }
                    if (seenZero || Math.abs(R[i][lead] - 1) > 1e-6) { ok = false; break; }
                    for (let k = 0; k < R.length; k++)
                        if (k !== i && Math.abs(R[k][lead]) > 1e-6) { ok = false; break; }
                    pivots++;
                }
                if (ok && pivots === rank) good++;
            }
        } catch (error) { good = 0; }
        if (!good)
            return Worked.refuse("GiAC's answer does not check with numbers, so it is not shown");
        const result = Worked.matrixResultRows(rows);
        return Worked.captureResult(capture, result, [
            { title: "Matrix", math: MathAst.source({ type: "matrix", rows: M }) },
            { title: "Reduced row echelon form", math: MathAst.source(result.Tree) }
        ]);
    }

    static rank(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 1)
            return Worked.refuse("rank(M)");
        const M = Worked.parseMatrixNode(args[0], engine);
        if (!M)
            return Worked.refuse("a matrix");
        const r = Worked.evalRaw("rank(" + Worked.giacNode(args[0]) + ")");
        if (r.error)
            return Worked.refuse(r.error, r.failure);
        const answer = r.tree;
        const free = Worked.freeOfRows(M);
        const ok = Worked.verifyScalarAnswer(answer, free, (env) => {
            const A = Worked.numericRows(M, env);
            return LinearAlgebra.rank(A);
        });
        if (!ok)
            return Worked.refuse("GiAC's answer does not check with numbers, so it is not shown");
        const shown = Symbolic.shown(answer, new Map(), Worked.Ws("q"), engine, options, exact);
        return Worked.captureResult(capture, shown, [
            { title: "Matrix", math: MathAst.source({ type: "matrix", rows: M }) },
            { title: "Rank", math: MathAst.source(answer) }
        ]);
    }

    static trace(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 1)
            return Worked.refuse("trace(M)");
        const M = Worked.parseMatrixNode(args[0], engine);
        if (!M || M.length !== M[0].length)
            return Worked.refuse("a square matrix");
        const r = Worked.evalRaw("trace(" + Worked.giacNode(args[0]) + ")");
        if (r.error)
            return Worked.refuse(r.error, r.failure);
        const answer = r.tree;
        const free = Worked.freeOfRows(M);
        const ok = Worked.verifyScalarAnswer(answer, free, (env) => {
            const A = Worked.numericRows(M, env);
            return A.reduce((s, row, k) => s + row[k], 0);
        });
        if (!ok)
            return Worked.refuse("GiAC's answer does not check with numbers, so it is not shown");
        const shown = Symbolic.shown(answer, new Map(), Worked.Ws("q"), engine, options, exact);
        return Worked.captureResult(capture, shown, [
            { title: "Matrix", math: MathAst.source({ type: "matrix", rows: M }) },
            { title: "Trace", math: MathAst.source(answer) }
        ]);
    }

    static nullspace(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 1)
            return Worked.refuse("nullspace(M)");
        const M = Worked.parseMatrixNode(args[0], engine);
        if (!M)
            return Worked.refuse("a matrix");
        const r = Worked.evalRaw("ker(" + Worked.giacNode(args[0]) + ")");
        if (r.error)
            return Worked.refuse(r.error, r.failure);
        const rows = (Worked.matrixFromTree(r.tree) || []).filter((row) => row.length);
        const free = Worked.freeOfRows(M);
        const samples = Symbolic.samples(free, null);
        let good = 0;
        try {
            for (const env of samples) {
                const A = Worked.numericRows(M, env);
                const basis = rows.map((row) => row.map((cell) => new SymbolicCheck().value(cell, env)));
                if (!Worked.allFinite(A) || !basis.every((row) => row.length === A[0].length &&
                    row.every(Number.isFinite)))
                    continue;
                if (basis.length !== A[0].length - LinearAlgebra.rank(A))
                    continue;
                let ok = true;
                for (const v of basis) {
                    for (let i = 0; i < A.length; i++) {
                        const dot = A[i].reduce((s, x, k) => s + x * v[k], 0);
                        if (Math.abs(dot) > 1e-6 * Math.max(1, Math.abs(dot)))
                            ok = false;
                    }
                }
                if (ok && basis.length && LinearAlgebra.rank(basis) !== basis.length)
                    ok = false;
                if (ok) good++;
            }
        } catch (error) { good = 0; }
        if (!good)
            return Worked.refuse("GiAC's answer does not check with numbers, so it is not shown");
        const result = Worked.matrixResultRows(rows);
        return Worked.captureResult(capture, result, [
            { title: "Matrix", math: MathAst.source({ type: "matrix", rows: M }) },
            { title: "Null space basis", math: MathAst.source(result.Tree) }
        ]);
    }

    static eigenvalues(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 1)
            return Worked.refuse("eigenvalues(M)");
        const M = Worked.parseMatrixNode(args[0], engine);
        if (!M || M.length !== M[0].length)
            return Worked.refuse("a square matrix");
        const r = Worked.evalRaw("[" + "eigenvals(" + Worked.giacNode(args[0]) + ")" + "]");
        if (r.error)
            return Worked.refuse(r.error, r.failure);
        const rows = Worked.matrixFromTree(r.tree);
        const values = rows && rows.length === 1 ? rows[0]
                     : rows ? rows.map((row) => row[0]) : null;
        if (!values)
            return Worked.refuse("GiAC's answer is not a list of eigenvalues");
        const free = Worked.freeOfRows(M);
        const samples = Symbolic.samples(free, null);
        let good = 0;
        try {
            for (const env of samples) {
                const A = Worked.numericRows(M, env);
                if (!Worked.allFinite(A))
                    continue;
                const vals = values.map((x) => new SymbolicCheck().value(x, env));
                if (!vals.every(Number.isFinite) || vals.length !== A.length)
                    continue;
                let ok = true;
                for (const lam of vals) {
                    const shifted = A.map((row, i) => row.map((x, j) => x - (i === j ? lam : 0)));
                    if (Math.abs(LinearAlgebra.determinant(shifted)) > 1e-5 *
                        Math.max(1, LinearAlgebra.magnitude(shifted)))
                        ok = false;
                }
                if (ok) good++;
            }
        } catch (error) { good = 0; }
        if (!good)
            return Worked.refuse("GiAC's answer does not check with numbers, so it is not shown");
        const result = Worked.matrixResultRows([values]);
        return Worked.captureResult(capture, result, [
            { title: "Matrix", math: MathAst.source({ type: "matrix", rows: M }) },
            { title: "Eigenvalues", math: MathAst.source(result.Tree) }
        ]);
    }

    static characteristicpoly(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 1 && args.length !== 2)
            return Worked.refuse("characteristicpoly(M, lambda)");
        const M = Worked.parseMatrixNode(args[0], engine);
        if (!M || M.length !== M[0].length)
            return Worked.refuse("a square matrix");
        const varName = args.length === 2 && args[1] && args[1].type === "sym"
                      ? args[1].name : "lambda";
        const n = M.length;
        const shifted = M.map((row, i) => "[" + row.map((cell, j) =>
            "(" + Worked.giacNode(cell) + ")" +
            (i === j ? "-(" + varName + ")" : "")).join(",") + "]").join(",");
        const r = Worked.evalRaw("det([" + shifted + "])");
        if (r.error)
            return Worked.refuse(r.error, r.failure);
        const answer = r.tree;
        const allFree = Worked.freeOfRows(M);
        if (allFree.indexOf(varName) < 0)
            allFree.push(varName);
        const samples = Symbolic.samples(allFree, null);
        let good = 0;
        try {
            for (const env of samples) {
                const A = Worked.numericRows(M, env);
                if (!Worked.allFinite(A))
                    continue;
                const lam = new SymbolicCheck().value(Worked.Ws(varName), env);
                const shifted = A.map((row, i) => row.map((x, j) => x - (i === j ? lam : 0)));
                const want = LinearAlgebra.determinant(shifted);
                const got = new SymbolicCheck().value(answer, env);
                if (!Number.isFinite(want) || !Number.isFinite(got) ||
                    !Symbolic.close(want, got, 1e-5))
                    continue;
                good++;
            }
        } catch (error) { good = 0; }
        if (!good)
            return Worked.refuse("GiAC's answer does not check with numbers, so it is not shown");
        const shown = Symbolic.shown(answer, new Map(), Worked.Ws("q"), engine, options, exact);
        return Worked.captureResult(capture, shown, [
            { title: "Matrix", math: MathAst.source({ type: "matrix", rows: M }) },
            { title: "Characteristic polynomial", math: MathAst.source(answer) }
        ]);
    }


    static eigenvectors(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 1)
            return Worked.refuse("eigenvectors(M)");
        const M = Worked.parseMatrixNode(args[0], engine);
        if (!M || M.length !== M[0].length)
            return Worked.refuse("a square matrix");
        const r = Worked.evalRaw("eigenvects(" + Worked.giacNode(args[0]) + ")");
        if (r.error)
            return Worked.refuse(r.error, r.failure);
        const raw = Worked.matrixFromTree(r.tree);
        if (!raw || !raw.length || !raw[0].length)
            return Worked.refuse("GiAC's answer is not a matrix of eigenvectors");
        const n = M.length;
        if (raw.length !== n)
            return Worked.refuse("GiAC's answer is not a square matrix of eigenvectors");
        const basis = raw[0].map((_, j) => raw.map((row) => row[j]));
        const free = Worked.freeOfRows(M);
        const samples = Symbolic.samples(free, null);
        let good = 0;
        try {
            for (const env of samples) {
                const A = Worked.numericRows(M, env);
                if (!Worked.allFinite(A))
                    continue;
                let ok = basis.length === n;
                for (const row of basis) {
                    const v = row.map((x) => new SymbolicCheck().value(x, env));
                    if (!v.every(Number.isFinite) || Math.hypot(...v) < 1e-9) {
                        ok = false;
                        break;
                    }
                    const Av = A.map((ar) => ar.reduce((s, x, k) => s + x * v[k], 0));
                    let idx = 0;
                    for (let k = 1; k < v.length; k++)
                        if (Math.abs(v[k]) > Math.abs(v[idx])) idx = k;
                    const lam = Av[idx] / v[idx];
                    for (let k = 0; k < v.length; k++)
                        if (Math.abs(Av[k] - lam * v[k]) > 1e-5 *
                            Math.max(1, Math.abs(Av[k]), Math.abs(lam * v[k])))
                            ok = false;
                }
                if (ok) good++;
            }
        } catch (error) { good = 0; }
        if (!good)
            return Worked.refuse("GiAC's answer does not check with numbers, so it is not shown");
        const result = Worked.matrixResultRows(basis);
        return Worked.captureResult(capture, result, [
            { title: "Matrix", math: MathAst.source({ type: "matrix", rows: M }) },
            { title: "Eigenvectors", math: MathAst.source(result.Tree) }
        ]);
    }

    static gramschmidt(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 1)
            return Worked.refuse("gramschmidt(M)");
        const M = Worked.parseMatrixNode(args[0], engine);
        if (!M)
            return Worked.refuse("a matrix whose rows are the vectors");
        const basis = [];
        for (const row of M) {
            let u = row.map((x) => JSON.parse(JSON.stringify(x)));
            for (const b of basis) {
                const coeff = Worked.Wo("/", Worked.Wg(Worked.vecDot(row, b)),
                                         Worked.Wg(Worked.vecNormSq(b)));
                u = Worked.vecSub(u, Worked.vecScale(b, coeff));
            }
            const norm = Worked.vecNorm(u);
            const normalized = u.map((x) => Worked.Wo("/", x, Worked.Wg(norm)));
            basis.push(normalized.map(Worked.simplifyScalar));
        }
        const free = Worked.freeOfRows(M);
        const samples = Symbolic.samples(free, null);
        let good = 0;
        try {
            for (const env of samples) {
                const V = M.map((row) => row.map((x) => new SymbolicCheck().value(x, env)));
                const B = basis.map((row) => row.map((x) => new SymbolicCheck().value(x, env)));
                if (!V.every((r2) => r2.every(Number.isFinite)) ||
                    !B.every((r2) => r2.every(Number.isFinite)))
                    continue;
                let ok = true;
                for (let i = 0; i < B.length; i++) {
                    if (Math.abs(Math.hypot(...B[i]) - 1) > 1e-6)
                        ok = false;
                    for (let j = i + 1; j < B.length; j++) {
                        const dot = B[i].reduce((s, x, k) => s + x * B[j][k], 0);
                        if (Math.abs(dot) > 1e-6) ok = false;
                    }
                }
                const rankB = LinearAlgebra.rank(B);
                if (rankB !== B.length || LinearAlgebra.rank(V) !== rankB)
                    ok = false;
                for (const v of V)
                    if (LinearAlgebra.rank(B.concat([v])) !== rankB) ok = false;
                if (ok) good++;
            }
        } catch (error) { good = 0; }
        if (!good)
            return Worked.refuse("GiAC's answer does not check with numbers, so it is not shown");
        const result = Worked.matrixResultRows(basis);
        return Worked.captureResult(capture, result, [
            { title: "Vectors", math: MathAst.source({ type: "matrix", rows: M }) },
            { title: "Orthonormal basis", math: MathAst.source(result.Tree) }
        ]);
    }

    static columnspace(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 1)
            return Worked.refuse("columnspace(M)");
        const M = Worked.parseMatrixNode(args[0], engine);
        if (!M)
            return Worked.refuse("a matrix");
        const r = Worked.evalRaw("image(" + Worked.giacNode(args[0]) + ")");
        if (r.error)
            return Worked.refuse(r.error, r.failure);
        const basis = (Worked.matrixFromTree(r.tree) || []).filter((row) => row.length);
        const free = Worked.freeOfRows(M);
        const samples = Symbolic.samples(free, null);
        let good = 0;
        try {
            for (const env of samples) {
                const A = Worked.numericRows(M, env);
                const B = basis.map((row) => row.map((x) => new SymbolicCheck().value(x, env)));
                if (!Worked.allFinite(A) || !B.every((r2) => r2.every(Number.isFinite)))
                    continue;
                let ok = true;
                const rankB = B.length ? LinearAlgebra.rank(B) : 0;
                if (rankB !== LinearAlgebra.rank(A)) ok = false;
                if (B.length && rankB !== B.length) ok = false;
                const cols = A[0].map((_, j) => A.map((row) => row[j]));
                for (const col of cols)
                    if (LinearAlgebra.rank(B.concat([col])) !== rankB) ok = false;
                if (ok) good++;
            }
        } catch (error) { good = 0; }
        if (!good)
            return Worked.refuse("GiAC's answer does not check with numbers, so it is not shown");
        const result = Worked.matrixResultRows(basis);
        return Worked.captureResult(capture, result, [
            { title: "Matrix", math: MathAst.source({ type: "matrix", rows: M }) },
            { title: "Column space basis", math: MathAst.source(result.Tree) }
        ]);
    }

    static rowspace(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 1)
            return Worked.refuse("rowspace(M)");
        const M = Worked.parseMatrixNode(args[0], engine);
        if (!M)
            return Worked.refuse("a matrix");
        const T = { type: "matrix", rows: M[0].map((_, j) => M.map((row) => row[j])) };
        const r = Worked.evalRaw("image(" + Worked.giacNode(T) + ")");
        if (r.error)
            return Worked.refuse(r.error, r.failure);
        const basis = (Worked.matrixFromTree(r.tree) || []).filter((row) => row.length);
        const free = Worked.freeOfRows(M);
        const samples = Symbolic.samples(free, null);
        let good = 0;
        try {
            for (const env of samples) {
                const A = Worked.numericRows(M, env);
                const B = basis.map((row) => row.map((x) => new SymbolicCheck().value(x, env)));
                if (!Worked.allFinite(A) || !B.every((r2) => r2.every(Number.isFinite)))
                    continue;
                let ok = true;
                const rankB = B.length ? LinearAlgebra.rank(B) : 0;
                if (rankB !== LinearAlgebra.rank(A)) ok = false;
                if (B.length && rankB !== B.length) ok = false;
                for (const row of A)
                    if (LinearAlgebra.rank(B.concat([row])) !== rankB) ok = false;
                if (ok) good++;
            }
        } catch (error) { good = 0; }
        if (!good)
            return Worked.refuse("GiAC's answer does not check with numbers, so it is not shown");
        const result = Worked.matrixResultRows(basis);
        return Worked.captureResult(capture, result, [
            { title: "Matrix", math: MathAst.source({ type: "matrix", rows: M }) },
            { title: "Row space basis", math: MathAst.source(result.Tree) }
        ]);
    }


    // ---------------------------------------------- statistics and numerical
    static parseList(node, engine) {
        const inlined = Worked.inlineNode(node, engine, null);
        if (!inlined)
            return null;
        const items = Worked.items(inlined);
        if (!items || !items.length)
            return null;
        return items;
    }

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
        const sx = Worked.sumAst(xs);
        const sy = Worked.sumAst(ys);
        const sxy = Worked.sumAst(xs.map((x, k) => Worked.Wo("*", Worked.Wg(x), Worked.Wg(ys[k]))));
        const sxx = Worked.sumAst(xs.map((x) => Worked.Wo("^", Worked.Wg(x), Worked.Wn(2))));
        const syy = Worked.sumAst(ys.map((y) => Worked.Wo("^", Worked.Wg(y), Worked.Wn(2))));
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
        return Worked.numericMethod(top, engine, options, exact, false, capture);
    }

    static simpson(top, engine, options, exact, capture) {
        return Worked.numericMethod(top, engine, options, exact, true, capture);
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

    /* The two student-facing operations on top of the core:
     *   dirderiv(f, [x, y], [a, b], [u1, u2])   ∇f(P) · u/|u|
     *   tangentplane(f, [x, y], [a, b])         z = f(P) + ∇f(P) · (X − P)
     *   tangentplane(F, [x, y, z], [a, b, c])   F_x(X − a) + F_y(Y − b) + F_z(Z − c) = 0
     * The variables may be left out (`dirderiv(f, [a, b], [u1, u2])`), taking
     * the free names of f in x, y, z order.  The answers are GiAC's, then
     * checked independently with numbers: a difference quotient for the
     * gradient, and the plane's value, normal and linearity at the point. */
    static answer(ast, engine, options, exact, capture) {
        const refuse = (why, failure) => {
            Symbolic.why = why;
            Symbolic.failure = failure || "";
            return null;
        };
        const top = ast.type === "eval" ? ast.value : ast;
        const input = top.name;
        if (input !== "dirderiv" && input !== "tangentplane" &&
            Worked.handlers.has(input))
            return Worked.handlers.get(input)(top, engine, options, exact, capture);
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
        const directional = input === "dirderiv";
        const plane = input === "tangentplane";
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
        if (plane) {
            if (vars.length !== 2 && vars.length !== 3)
                return refuse("tangentplane takes two variables (z = f(x, y)) or three (F(x, y, z) = c)");
        }
        if ((directional || plane) && (vars.length < 2 || vars.length > 3))
            return refuse(input + " takes two or three variables");
        const implicit = plane && vars.length === 3;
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
            if (implicit && fNode.type === "binary" && fNode.op === "=")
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
            const items = listOf(dirNode);
            if (!items && vars.length === 2) {
                const theta = numeric(dirNode);
                if (Number.isFinite(theta)) {
                    dirAst = [call("cos", [dirNode]), call("sin", [dirNode])];
                    dirValues = [Math.cos(theta), Math.sin(theta)];
                }
            }
            if (!dirAst) {
                if (!items || items.length !== vars.length)
                    return refuse("the direction must have one component for each variable: [" +
                                  vars.join(", ") + "] or an angle in radians");
                const values = items.map((v) => numeric(v));
                if (!values.every((v) => Number.isFinite(v)))
                    return refuse("the direction must be numbers");
                dirValues = values;
                dirAst = items;
            }
            if (!(Math.hypot(...dirValues) > 1e-12))
                return refuse("the zero vector: no direction");
        }
        if (implicit) {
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
        const request = plane && !implicit
            ? mat([atPoint(clone(fNode))].concat(partials))
            : mat(partials);
        const computed = evalGiac(request);
        if (computed.error)
            return refuse(computed.error, computed.failure);
        const values = matrixItems(computed.tree);
        if (!values || values.length !== vars.length + (plane && !implicit ? 1 : 0))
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
        } else if (!implicit) {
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
            } else if (!implicit) {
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
        const result = Symbolic.shown(answerTree, new Map(), sym("q"), engine, options, exact);
        if (result && capture) {
            const src = (node) => MathAst.source(node);
            const steps = [];
            const add = (title, math) => {
                if (math)
                    steps.push({ title: title, math: math, depth: 0 });
            };
            if (directional) {
                const grad = mat(values);
                add("Gradient at the point", src(grad));
                const squares = dirAst.map((d) => opn("^", grp(d), num(2)));
                const length2 = squares.reduce((a, b) => opn("+", a, b));
                const lenGiac = evalGiac(call("simplify", [call("sqrt", [length2])]));
                const lenTree = lenGiac.tree || call("sqrt", [length2]);
                add("Length of the direction",
                    src(opn("=", call("abs", [mat(dirAst)]), lenTree)));
                const unitAst = dirAst.map((d) => opn("/", grp(d), grp(lenTree)));
                add("Unit direction", src(opn("=", sym("u"), mat(unitAst))));
                const dot = values.map((g, k) => opn("*", grp(g), grp(unitAst[k])))
                                  .reduce((a, b) => opn("+", a, b));
                add("Directional derivative", src(opn("=", dot, answerTree)));
            } else if (!implicit) {
                const f0 = values[0];
                const grad = mat(values.slice(1));
                const rhs = values.slice(1).map((g, k) =>
                    opn("*", grp(g), grp(opn("-", sym(vars[k]), grp(pointNodes[k])))))
                    .reduce((a, b) => opn("+", a, b), grp(f0));
                add("Value at the point", src(f0));
                add("Gradient at the point", src(grad));
                add("Tangent plane", src(opn("=", sym("z"), rhs)));
                add("Simplify", src(answerTree));
            } else {
                add("Move every term to one side", src(opn("=", sym("F"), fNode)));
                add("Gradient at the point", src(mat(values)));
                const plane = values.map((g, k) =>
                    opn("*", grp(g), grp(opn("-", sym(vars[k]), grp(pointNodes[k])))))
                    .reduce((a, b) => opn("+", a, b));
                add("Tangent plane", src(opn("=", plane, num(0))));
                add("Simplify", src(answerTree));
            }
            capture.steps = steps;
            capture.answer = MathAst.source(answerTree);
        }
        return result;
    }


}

/* The calls the worked layer answers, by topic.  The names follow Math
 * Papper's lowercase spelling; new worked operations are added here, not in
 * giac-flow. */
Worked.topics = {
    vectorcalculus: {
        title: "Vector calculus",
        operations: ["dirderiv", "dirderivto", "tangentplane", "implicitdiff",
                     "linearize", "chainrule", "changevars", "secondderivtest",
                     "tripleproduct", "multiintegrate", "averagevalue",
                     "centerofmass", "surfacearea", "errorprop", "lagrange",
                     "relatedrates", "line", "linedir", "plane", "planen",
                     "lineeq", "lineeqd", "planeeq", "distpointline",
                     "distpointplane", "distlines", "projectpointline",
                     "projectpointplane", "intersectlineplane", "unit",
                     "proj", "angle"]
    },
    linearalgebra: {
        title: "Linear algebra",
        operations: ["rref", "rank", "trace", "nullspace", "eigenvalues",
                     "eigenvectors", "characteristicpoly", "gramschmidt",
                     "columnspace", "rowspace"]
    },
    precalculus: {
        title: "Precalculus",
        operations: ["midpoint", "slope", "distance", "completesquare"]
    },
    algebra: {
        title: "Algebra",
        operations: ["partialfractions", "trigexpand"]
    },
    statistics: {
        title: "Statistics",
        operations: ["correlation", "normalpdf", "normalcdf", "binomialpdf"]
    },
    numerical: {
        title: "Numerical analysis",
        operations: ["trapezoid", "simpson"]
    }
};
Worked.operations = new Set();
for (const topic in Worked.topics)
    for (const name of Worked.topics[topic].operations)
        Worked.operations.add(name);
Worked.handlers = new Map([
    ["dirderivto", Worked.dirderivto],
    ["implicitdiff", Worked.implicitdiff],
    ["linearize", Worked.linearize],
    ["chainrule", Worked.chainrule],
    ["changevars", Worked.changevars],
    ["secondderivtest", Worked.secondderivtest],
    ["tripleproduct", Worked.tripleproduct],
    ["multiintegrate", Worked.multiintegrate],
    ["averagevalue", Worked.averagevalue],
    ["centerofmass", Worked.centerofmass],
    ["surfacearea", Worked.surfacearea],
    ["errorprop", Worked.errorprop],
    ["lagrange", Worked.lagrange],
    ["relatedrates", Worked.relatedrates],
    ["line", Worked.line],
    ["linedir", Worked.linedir],
    ["plane", Worked.plane],
    ["planen", Worked.planen],
    ["lineeq", Worked.lineeq],
    ["lineeqd", Worked.lineeqd],
    ["planeeq", Worked.planeeq],
    ["distpointline", Worked.distpointline],
    ["distpointplane", Worked.distpointplane],
    ["distlines", Worked.distlines],
    ["projectpointline", Worked.projectpointline],
    ["projectpointplane", Worked.projectpointplane],
    ["intersectlineplane", Worked.intersectlineplane],
    ["midpoint", Worked.midpoint],
    ["slope", Worked.slope],
    ["distance", Worked.distance],
    ["completesquare", Worked.completesquare],
    ["partialfractions", Worked.partialfractions],
    ["trigexpand", Worked.trigexpand],
    ["rref", Worked.rref],
    ["rank", Worked.rank],
    ["trace", Worked.trace],
    ["nullspace", Worked.nullspace],
    ["eigenvalues", Worked.eigenvalues],
    ["characteristicpoly", Worked.characteristicpoly],
    ["eigenvectors", Worked.eigenvectors],
    ["gramschmidt", Worked.gramschmidt],
    ["columnspace", Worked.columnspace],
    ["rowspace", Worked.rowspace],
    ["unit", Worked.unit],
    ["proj", Worked.proj],
    ["angle", Worked.angle],
    ["correlation", Worked.correlation],
    ["normalpdf", Worked.normalpdf],
    ["normalcdf", Worked.normalcdf],
    ["binomialpdf", Worked.binomialpdf],
    ["trapezoid", Worked.trapezoid],
    ["simpson", Worked.simpson]
]);
