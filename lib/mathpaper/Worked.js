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
                "d ∕ dt F(x(t), …) = Σ F_x dx ∕ dt = 0"],
            separable: ["Separation of variables",
                "dy ∕ dx = f(x) g(y),  ∫ dy ∕ g(y) = ∫ f(x) dx + C"],
            firstorderlinear: ["First-order linear equation",
                "y' + P(x) y = Q(x),  μ = e^(∫P dx),  y = (∫ μ Q dx + C) ∕ μ"],
            secondorder: ["Constant-coefficient second order",
                "a y'' + b y' + c y = 0; characteristic a r² + b r + c = 0"],
            byundeterminedcoefficients: ["Undetermined coefficients",
                "y = y_h + y_p; the trial comes from the right-hand side, with x^s when a root repeats"],
            byvariationofparameters: ["Variation of parameters",
                "y_p = −y₁ ∫ y₂ f ∕ W dx + y₂ ∫ y₁ f ∕ W dx,  W = y₁ y₂' − y₁' y₂"],
            cauchyEuler: ["Cauchy-Euler equation",
                "a x² y'' + b x y' + c y = 0; x = e^t gives a r(r − 1) + b r + c = 0"],
            bylaplacetransform: ["Laplace transform",
                "L{y''} = s² Y − s y(0) − y'(0); solve for Y(s), then y = L⁻¹{Y}"],
            byseries: ["Power series solution",
                "y = Σ c_k (x − x₀)^k; substitute in the equation and match coefficients"],
            reduceorder: ["Reduction of order",
                "y₂ = y₁ ∫ e^(−∫P dx) ∕ y₁² dx,  P = a₁ ∕ a₂"],
            covariance: ["Covariance",
                "Cov(x, y) = Σ(x − x̄)(y − ȳ) ∕ (n − 1), or ∕ n for population"],
            skewness: ["Skewness",
                "g₁ = m₃ ∕ m₂^(3/2),  m_k = (1 ∕ n) Σ(x − x̄)^k"],
            kurtosis: ["Excess kurtosis",
                "g₂ = m₄ ∕ m₂² − 3,  m_k = (1 ∕ n) Σ(x − x̄)^k"],
            quartile: ["Quartile",
                "position (n − 1) p, linear interpolation, p = q ∕ 4"],
            percentile: ["Percentile",
                "position (n − 1) p ∕ 100, linear interpolation between neighbours"],
            mode: ["Mode", "the value or values with the greatest frequency"],
            binomialcdf: ["Binomial cumulative probability",
                "P(X ≤ k) = Σ_{j=0}^k C(n, j) p^j (1 − p)^(n − j)"],
            normalquantile: ["Normal quantile",
                "z = Φ⁻¹(p),  x = μ + σ z"],
            bisection: ["Bisection", "c = (a + b) ∕ 2; keep the half where f changes sign"],
            newton: ["Newton's method", "x_{k+1} = x_k − f(x_k) ∕ f'(x_k)"],
            secant: ["Secant method",
                "x_{k+1} = x_k − f(x_k) (x_k − x_{k−1}) ∕ (f(x_k) − f(x_{k−1}))"],
            interpolate: ["Lagrange interpolation",
                "p(x) = Σ y_i ∏_{j≠i} (x − x_j) ∕ (x_i − x_j)"],
            euler: ["Euler's method",
                "y_{k+1} = y_k + h f(x_k, y_k),  h = (x_1 − x_0) ∕ n"],
            rungekutta: ["Runge-Kutta 4",
                "y_{k+1} = y_k + h ∕ 6 (k_1 + 2k_2 + 2k_3 + k_4)"],
            lu: ["LU factorization",
                "P A = L U; P is the pivoting matrix, L unit lower triangular, U upper triangular"],
            qr: ["QR factorization",
                "A = Q R, Q^T Q = I, R upper triangular"],
            binomialquantile: ["Binomial quantile",
                "the smallest k with P(X ≤ k) ≥ p"],
            studenttpdf: ["Student t density",
                "f(x) = Γ((ν + 1) ∕ 2) ∕ (√(νπ) Γ(ν ∕ 2)) (1 + x² ∕ ν)^(−(ν + 1) ∕ 2)"],
            studenttcdf: ["Student t distribution",
                "F(x) = 1 − 1 ∕ 2 I_{ν ∕ (ν + x²)}(ν ∕ 2, 1 ∕ 2) for x ≥ 0"],
            studenttquantile: ["Student t quantile",
                "the x with F(x) = p"],
            chisquarepdf: ["Chi-square density",
                "f(x) = x^(ν ∕ 2 − 1) e^(−x ∕ 2) ∕ (2^(ν ∕ 2) Γ(ν ∕ 2))"],
            chisquarecdf: ["Chi-square distribution",
                "F(x) = P(ν ∕ 2, x ∕ 2), the regularized lower incomplete gamma"],
            chisquarequantile: ["Chi-square quantile",
                "the x with F(x) = p"],
            frequencytable: ["Frequency table",
                "rows of value, count and relative frequency"],
            ztest: ["One-sample z-test",
                "z = (x̄ − μ₀) ∕ (σ ∕ √n); the answer is [z, p]"],
            ttest: ["One-sample t-test",
                "t = (x̄ − μ₀) ∕ (s ∕ √n), df = n − 1; the answer is [t, p]"],
            chi2test: ["Chi-square goodness of fit",
                "χ² = Σ (O − E)² ∕ E, df = k − 1; the answer is [χ², p]"],
            poissonpdf: ["Poisson probability",
                "P(X = k) = e^(−λ) λ^k ∕ k!"],
            poissoncdf: ["Poisson cumulative probability",
                "P(X ≤ k) = Σ_{j=0}^k e^(−λ) λ^j ∕ j!"],
            poissonquantile: ["Poisson quantile",
                "the smallest k with P(X ≤ k) ≥ p"],
            ttest2: ["Two-sample t-test",
                "t = (x̄₁ − x̄₂) ∕ √(s₁² ∕ n₁ + s₂² ∕ n₂); the answer is [t, p]"],
            chi2independence: ["Chi-square independence test",
                "χ² = Σ (O − E)² ∕ E, E = row total · column total ∕ total; the answer is [χ², p]"],
            richardson: ["Richardson extrapolation",
                "R = (4 T(2n) − T(n)) ∕ 3 from the trapezoidal rule"],
            adaptive: ["Adaptive Simpson",
                "split the interval until the two Simpson estimates agree within the tolerance"],
            heun: ["Heun's method",
                "y_{k+1} = y_k + h ∕ 2 (f(x_k, y_k) + f(x_{k+1}, y_k + h f(x_k, y_k)))"],
            cubicspline: ["Natural cubic spline",
                "piecewise cubic through the points with S'' = 0 at both ends"],
            linsolve: ["Linear system",
                "A x = b; reduce [A | b] to [I | x]"],
            diagonalize: ["Diagonalization",
                "A = P D P⁻¹; columns of P are eigenvectors, D has the eigenvalues on the diagonal"],
            anova1: ["One-way ANOVA",
                "F = MS_between ∕ MS_within, df = (k − 1, N − k); the answer is [F, p]"],
            linregtest: ["Linear regression test",
                "b = Sxy ∕ Sxx, a = ȳ − b x̄, t = b ∕ SE(b), df = n − 2; the answer is [b, a, t, p]"],
            fpdf: ["F density",
                "f(x) = √((d₁x)^d₁ d₂^d₂ ∕ (d₁x + d₂)^(d₁+d₂)) ∕ (x B(d₁ ∕ 2, d₂ ∕ 2))"],
            fcdf: ["F distribution",
                "F(x) = I_{d₁x ∕ (d₁x + d₂)}(d₁ ∕ 2, d₂ ∕ 2)"],
            fquantile: ["F quantile", "the x with F(x) = p"],
            cholesky: ["Cholesky factorization",
                "A = L Lᵀ, L lower triangular with positive diagonal"],
            ztest2: ["Two-sample z-test",
                "z = (x̄₁ − x̄₂) ∕ √(σ₁² ∕ n₁ + σ₂² ∕ n₂); the answer is [z, p]"],
            ttestpaired: ["Paired t-test",
                "d = a − b, t = d̄ ∕ (s_d ∕ √n), df = n − 1; the answer is [t, p]"]
        };
        const card = cards[top.name];
        if (card)
            return { operation: top.name, title: Locale.Text(card[0]),
                     formula: Locale.Text(card[1]) };
        if (top.name === "dirderiv") {
            return { operation: "dirderiv", title: Locale.Text("Directional derivative"),
                     formula: Locale.Text("D_u f(P) = ∇f(P) · u, with u = v ∕ |v|") };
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
                    title: Locale.Text("Tangent plane"),
                    formula: "z = f(a, b) + f_" + x + "(a, b)(" + x + " − a) + f_" +
                             y + "(a, b)(" + y + " − b)"
                };
            }
            const vs = vsList || ["x", "y", "z"];
            const x = vs[0] || "x", y = vs[1] || "y", z = vs[2] || "z";
            return {
                operation: top.name,
                title: Locale.Text("Tangent plane"),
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
            capture.steps = steps.filter((step) => step && step.math)
                .map((step) => ({ title: step.title ? Locale.Text(step.title) : "",
                                  math: step.math }));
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


    // ------------------------------------------------ linear systems and diagonalization
    static linsolve(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 2)
            return Worked.refuse("linsolve(A, b)");
        const M = Worked.parseMatrixNode(args[0], engine);
        if (!M || M.length !== M[0].length)
            return Worked.refuse("a square matrix");
        const b = Worked.parseList(args[1], engine);
        if (!b || b.length !== M.length)
            return Worked.refuse("a right-hand side with one number per row");
        const n = M.length;
        const aug = { type: "matrix", rows: M.map((row, i) => row.concat([b[i]])) };
        const r = Worked.evalRaw("rref(" + Worked.giacNode(aug) + ")");
        if (r.error)
            return Worked.refuse(r.error, r.failure);
        const R = Worked.matrixFromTree(r.tree);
        if (!R || R.length !== n || !R.every((row) => row.length === n + 1))
            return Worked.refuse("GiAC's answer is not the reduced row echelon form");
        const free = Worked.freeOfRows(M.concat([b]));
        const samples = Symbolic.samples(free, null);
        let good = 0, inconsistent = false, underdetermined = false;
        try {
            for (const env of samples) {
                const A = Worked.numericRows(M, env);
                const B = b.map((x) => new SymbolicCheck().value(x, env));
                const Rn = Worked.numericRows(R, env);
                if (!Worked.allFinite(A) || !Worked.allFinite(Rn) ||
                    !B.every(Number.isFinite))
                    continue;
                let identity = true;
                for (let i = 0; i < n; i++)
                    for (let j = 0; j < n; j++) {
                        const want = i === j ? 1 : 0;
                        if (Math.abs(Rn[i][j] - want) > 1e-7) identity = false;
                    }
                if (!identity) {
                    const zeroRow = Rn.some((row) => row.slice(0, n).every((x) => Math.abs(x) < 1e-7) &&
                                                     Math.abs(row[n]) > 1e-7);
                    if (zeroRow) inconsistent = true; else underdetermined = true;
                    continue;
                }
                const x = R.map((row) => row[n]);
                const xv = x.map((cell) => new SymbolicCheck().value(cell, env));
                if (!xv.every(Number.isFinite)) continue;
                let ok = true;
                for (let i = 0; i < n; i++) {
                    const dot = A[i].reduce((sum, cell, j) => sum + cell * xv[j], 0);
                    if (!Symbolic.close(dot, B[i], 1e-7)) ok = false;
                }
                if (ok) good++;
            }
        } catch (error) { good = 0; }
        if (!good)
            return Worked.refuse(inconsistent ? "the system is inconsistent: no solution"
                : underdetermined ? "the system has infinitely many solutions"
                : "the solution does not check with numbers");
        const solution = R.map((row) => row[n]);
        const result = Worked.vectorResult(solution);
        return Worked.captureResult(capture, result, [
            { title: "Matrix A", math: MathAst.source({ type: "matrix", rows: M }) },
            { title: "Right-hand side b", math: MathAst.source(Worked.Wm(b)) },
            { title: "Augmented matrix", math: MathAst.source(aug) },
            { title: "Reduced row echelon form", math: MathAst.source({ type: "matrix", rows: R }) },
            { title: "Solution", math: MathAst.source(result.Tree) }
        ]);
    }

    static cholesky(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 1)
            return Worked.refuse("cholesky(M)");
        const M = Worked.parseMatrixNode(args[0], engine);
        if (!M || M.length !== M[0].length)
            return Worked.refuse("a square matrix");
        const n = M.length;
        const free = Worked.freeOfRows(M);
        const samples = Symbolic.samples(free, null);
        const L = [];
        for (let i = 0; i < n; i++)
            L.push(new Array(n).fill(null).map(() => Worked.Wn(0)));
        for (let i = 0; i < n; i++) {
            for (let j = 0; j <= i; j++) {
                let sum = JSON.parse(JSON.stringify(M[i][j]));
                for (let k = 0; k < j; k++) {
                    const term = Worked.Wo("*", Worked.Wg(L[i][k]), Worked.Wg(L[j][k]));
                    sum = Worked.Wo("-", Worked.Wg(sum), Worked.Wg(term));
                }
                sum = Worked.simplifyScalar(sum);
                if (i === j) {
                    let positive = true;
                    try {
                        for (const env of samples) {
                            const v = new SymbolicCheck().value(sum, env);
                            if (!Number.isFinite(v) || !(v > 0)) { positive = false; break; }
                        }
                    } catch (error) { positive = false; }
                    if (!positive)
                        return Worked.refuse("the matrix is not positive definite");
                    L[i][j] = Worked.simplifyScalar(Worked.Wc("sqrt", [sum]));
                } else {
                    if (!Worked.nonzeroAtSample([L[j][j]], free))
                        return Worked.refuse("the matrix is not positive definite");
                    L[i][j] = Worked.simplifyScalar(Worked.Wo("/", Worked.Wg(sum),
                        Worked.Wg(L[j][j])));
                }
            }
        }
        let good = 0;
        try {
            for (const env of samples) {
                const A = Worked.numericRows(M, env);
                const Ln = Worked.numericRows(L, env);
                if (!Worked.allFinite(A) || !Worked.allFinite(Ln))
                    continue;
                let ok = true;
                for (let i = 0; i < n; i++)
                    for (let j = 0; j < n; j++) {
                        if (j > i && Math.abs(Ln[i][j]) > 1e-7) ok = false;
                        if (i === j && !(Ln[i][j] > 0)) ok = false;
                    }
                const Lt = LinearAlgebra.transpose(Ln);
                const LLt = LinearAlgebra.multiply(Ln, Lt);
                if (ok && Worked.matrixClose(A, LLt, 1e-6))
                    good++;
            }
        } catch (error) { good = 0; }
        if (!good)
            return Worked.refuse("the Cholesky factor does not check with numbers");
        const shown = Symbolic.shown({ type: "matrix", rows: L }, new Map(),
                                     Worked.Ws("q"), engine, options, exact);
        if (!shown)
            return Worked.refuse("the factor could not be written");
        return Worked.captureResult(capture, shown, [
            { title: "Matrix", math: MathAst.source({ type: "matrix", rows: M }) },
            { title: "Lower factor L", math: MathAst.source({ type: "matrix", rows: L }) },
            { title: "Factorization A = L Lᵀ", math: MathAst.source(Worked.Wo("=",
                Worked.Wg({ type: "matrix", rows: M }),
                Worked.Wo("*", Worked.Wg({ type: "matrix", rows: L }),
                    Worked.Wg(Worked.Wc("transpose", [{ type: "matrix", rows: L }]))))) }
        ]);
    }

    static diagonalize(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 1)
            return Worked.refuse("diagonalize(M)");
        const M = Worked.parseMatrixNode(args[0], engine);
        if (!M || M.length !== M[0].length)
            return Worked.refuse("a square matrix");
        const n = M.length;
        const ev = Worked.evalRaw("[eigenvals(" + Worked.giacNode(args[0]) + ")]");
        if (ev.error)
            return Worked.refuse(ev.error, ev.failure);
        const rows = Worked.matrixFromTree(ev.tree);
        const values = rows && rows.length === 1 ? rows[0]
                     : rows ? rows.map((row) => row[0]) : null;
        if (!values || values.length !== n)
            return Worked.refuse("GiAC's answer is not a list of eigenvalues");
        const vec = Worked.evalRaw("eigenvects(" + Worked.giacNode(args[0]) + ")");
        if (vec.error)
            return Worked.refuse(vec.failure ? vec.error : "the matrix is not diagonalizable",
                                  vec.failure);
        const raw = Worked.matrixFromTree(vec.tree);
        if (!raw || raw.length !== n || !raw[0] || raw[0].length !== n)
            return Worked.refuse("GiAC's answer is not a basis of eigenvectors");
        const basis = raw[0].map((_, j) => raw.map((row) => row[j]));
        // Match each eigenvector column to its eigenvalue at every sample.
        const free = Worked.freeOfRows(M);
        const samples = Symbolic.samples(free, null);
        const order = new Array(n).fill(-1);
        const used = new Array(n).fill(false);
        try {
            for (let j = 0; j < n; j++) {
                for (let k = 0; k < n; k++) {
                    if (used[k]) continue;
                    let ok = true, checked = 0;
                    for (const env of samples) {
                        const A = Worked.numericRows(M, env);
                        const v = basis[j].map((x) => new SymbolicCheck().value(x, env));
                        const lam = new SymbolicCheck().value(values[k], env);
                        if (!Worked.allFinite(A) || !v.every(Number.isFinite) ||
                            !Number.isFinite(lam)) { ok = false; break; }
                        const Av = A.map((row) => row.reduce((s, x, t) => s + x * v[t], 0));
                        for (let i = 0; i < n; i++)
                            if (!Symbolic.close(Av[i], lam * v[i], 1e-5))
                                ok = false;
                        if (ok) checked++;
                    }
                    if (ok && checked > 0) {
                        order[j] = k;
                        used[k] = true;
                        break;
                    }
                }
                if (order[j] < 0)
                    return Worked.refuse("the eigenvalues and eigenvectors do not match");
            }
        } catch (error) {
            return Worked.refuse("the eigenvalues and eigenvectors could not be checked");
        }
        const P = [];
        for (let i = 0; i < n; i++)
            P.push(basis.map((col) => col[i]));
        const D = [];
        for (let i = 0; i < n; i++) {
            const row = [];
            for (let j = 0; j < n; j++)
                row.push(i === j ? values[order[i]] : Worked.Wn(0));
            D.push(row);
        }
        let good = 0;
        try {
            for (const env of samples) {
                const A = Worked.numericRows(M, env);
                const Pn = Worked.numericRows(P, env);
                const Dn = Worked.numericRows(D, env);
                if (!Worked.allFinite(A) || !Worked.allFinite(Pn) || !Worked.allFinite(Dn))
                    continue;
                if (Math.abs(LinearAlgebra.determinant(Pn)) < 1e-9 * LinearAlgebra.magnitude(Pn))
                    continue;
                const AP = LinearAlgebra.multiply(A, Pn);
                const PD = LinearAlgebra.multiply(Pn, Dn);
                if (Worked.matrixClose(AP, PD, 1e-5))
                    good++;
            }
        } catch (error) { good = 0; }
        if (!good)
            return Worked.refuse("the diagonalization does not check with numbers");
        const result = Worked.nestedMatrixResult([
            { type: "matrix", rows: P },
            { type: "matrix", rows: D }
        ], engine, options, exact);
        if (!result)
            return Worked.refuse("the factors could not be written");
        return Worked.captureResult(capture, result, [
            { title: "Matrix", math: MathAst.source({ type: "matrix", rows: M }) },
            { title: "Eigenvalues", math: MathAst.source(Worked.Wm(values.map((v, i) => values[order[i]]))) },
            { title: "Eigenvectors P", math: MathAst.source({ type: "matrix", rows: P }) },
            { title: "Diagonal D", math: MathAst.source({ type: "matrix", rows: D }) },
            { title: "Result [P, D]", math: MathAst.source({ type: "matrix", rows: [[
                { type: "matrix", rows: P }, { type: "matrix", rows: D }]] }) }
        ]);
    }

    // ------------------------------------------------ LU and QR factorization
    static nestedMatrixResult(parts, engine, options, exact) {
        const tree = { type: "matrix", rows: [parts] };
        const shown = Symbolic.shown(tree, new Map(), Worked.Ws("q"), engine, options, exact);
        if (shown)
            return shown;
        return Symbolic.result(Symbolic.text(tree, new Set()), tree, false, false);
    }

    static matrixClose(A, B, tolerance) {
        if (!A || !B || A.length !== B.length)
            return false;
        for (let i = 0; i < A.length; i++) {
            if (!A[i] || !B[i] || A[i].length !== B[i].length)
                return false;
            for (let j = 0; j < A[i].length; j++) {
                const scale = Math.max(1, Math.abs(A[i][j]), Math.abs(B[i][j]));
                if (!Number.isFinite(A[i][j]) || !Number.isFinite(B[i][j]) ||
                    Math.abs(A[i][j] - B[i][j]) > tolerance * scale)
                    return false;
            }
        }
        return true;
    }

    static lu(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 1)
            return Worked.refuse("lu(M)");
        const M = Worked.parseMatrixNode(args[0], engine);
        if (!M)
            return Worked.refuse("a matrix");
        const m = M.length, n = M[0].length;
        const clone = (x) => JSON.parse(JSON.stringify(x));
        const U = M.map((row) => row.map(clone));
        const L = [], P = [];
        for (let r = 0; r < m; r++) {
            const lr = [], pr = [];
            for (let c = 0; c < m; c++) {
                lr.push(Worked.Wn(r === c ? 1 : 0));
                pr.push(Worked.Wn(r === c ? 1 : 0));
            }
            L.push(lr);
            P.push(pr);
        }
        const free = Worked.freeOfRows(M);
        const samples = Symbolic.samples(free, null);
        let pivotEnv = samples[0] || new Map();
        let un;
        try {
            un = Worked.numericRows(M, pivotEnv);
        } catch (error) {
            return Worked.refuse("the matrix entries could not be evaluated");
        }
        if (!Worked.allFinite(un))
            return Worked.refuse("the matrix entries must be finite");
        let scale = 0;
        for (const row of un)
            for (const value of row)
                scale = Math.max(scale, Math.abs(value));
        if (!(scale > 0))
            return Worked.refuse("the zero matrix has no LU factorization");
        const limit = Math.min(m, n);
        for (let col = 0; col < limit; col++) {
            let pivot = col;
            for (let row = col + 1; row < m; row++)
                if (Math.abs(un[row][col]) > Math.abs(un[pivot][col]))
                    pivot = row;
            if (Math.abs(un[pivot][col]) < 1e-12 * scale)
                return Worked.refuse("a zero pivot column: the matrix is singular");
            if (pivot !== col) {
                let tmp = U[pivot]; U[pivot] = U[col]; U[col] = tmp;
                tmp = P[pivot]; P[pivot] = P[col]; P[col] = tmp;
                tmp = un[pivot]; un[pivot] = un[col]; un[col] = tmp;
                for (let c = 0; c < col; c++) {
                    tmp = L[pivot][c]; L[pivot][c] = L[col][c]; L[col][c] = tmp;
                }
            }
            const pivotValue = U[col][col];
            for (let row = col + 1; row < m; row++) {
                if (Math.abs(un[row][col]) < 1e-15)
                    continue;
                const factor = Worked.simplifyScalar(Worked.Wo("/",
                    Worked.Wg(U[row][col]), Worked.Wg(pivotValue)));
                L[row][col] = factor;
                for (let c = col; c < n; c++) {
                    U[row][c] = Worked.simplifyScalar(Worked.Wo("-",
                        Worked.Wg(U[row][c]),
                        Worked.Wg(Worked.Wo("*", Worked.Wg(factor),
                            Worked.Wg(U[col][c])))));
                }
                const factorNumber = un[row][col] / un[col][col];
                for (let c = col; c < n; c++)
                    un[row][c] -= factorNumber * un[col][c];
                un[row][col] = 0;
            }
        }
        let good = 0;
        try {
            for (const env of samples) {
                const A = Worked.numericRows(M, env);
                const Pn = Worked.numericRows(P, env);
                const Ln = Worked.numericRows(L, env);
                const Un = Worked.numericRows(U, env);
                if (!Worked.allFinite(A) || !Worked.allFinite(Pn) ||
                    !Worked.allFinite(Ln) || !Worked.allFinite(Un))
                    continue;
                const PA = LinearAlgebra.multiply(Pn, A);
                const LU = LinearAlgebra.multiply(Ln, Un);
                if (!Worked.matrixClose(PA, LU, 1e-6))
                    continue;
                let ok = true;
                for (let r = 0; r < m; r++)
                    for (let c = 0; c < m; c++) {
                        if (c > r && Math.abs(Ln[r][c]) > 1e-7)
                            ok = false;
                        if (r === c && Math.abs(Ln[r][c] - 1) > 1e-7)
                            ok = false;
                    }
                for (let r = 0; r < m; r++)
                    for (let c = 0; c < n; c++)
                        if (c < r && Math.abs(Un[r][c]) > 1e-7)
                            ok = false;
                if (ok)
                    good++;
            }
        } catch (error) { good = 0; }
        if (!good)
            return Worked.refuse("the LU factors do not check with numbers");
        const result = Worked.nestedMatrixResult([
            { type: "matrix", rows: P },
            { type: "matrix", rows: L },
            { type: "matrix", rows: U }
        ], engine, options, exact);
        if (!result)
            return Worked.refuse("the LU factors could not be written");
        return Worked.captureResult(capture, result, [
            { title: "Matrix", math: MathAst.source({ type: "matrix", rows: M }) },
            { title: "Pivoting matrix P", math: MathAst.source({ type: "matrix", rows: P }) },
            { title: "Lower factor L", math: MathAst.source({ type: "matrix", rows: L }) },
            { title: "Upper factor U", math: MathAst.source({ type: "matrix", rows: U }) },
            { title: "Factorization P A = L U", math: MathAst.source(Worked.Wo("=",
                Worked.Wo("*", Worked.Wg({ type: "matrix", rows: P }),
                    Worked.Wg({ type: "matrix", rows: M })),
                Worked.Wo("*", Worked.Wg({ type: "matrix", rows: L }),
                    Worked.Wg({ type: "matrix", rows: U })))) },
            { title: "Result [P, L, U]", math: MathAst.source({ type: "matrix", rows: [[
                { type: "matrix", rows: P }, { type: "matrix", rows: L },
                { type: "matrix", rows: U }]] }) }
        ]);
    }

    static qr(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 1)
            return Worked.refuse("qr(M)");
        const M = Worked.parseMatrixNode(args[0], engine);
        if (!M)
            return Worked.refuse("a matrix");
        const m = M.length, n = M[0].length;
        if (m < n)
            return Worked.refuse("qr needs at least as many rows as columns");
        const free = Worked.freeOfRows(M);
        const columns = [];
        for (let j = 0; j < n; j++)
            columns.push(M.map((row) => JSON.parse(JSON.stringify(row[j]))));
        const Qcols = [];
        const R = [];
        for (let i = 0; i < n; i++) {
            const row = [];
            for (let j = 0; j < n; j++)
                row.push(Worked.Wn(0));
            R.push(row);
        }
        for (let j = 0; j < n; j++) {
            const a = columns[j];
            let u = a.map((x) => JSON.parse(JSON.stringify(x)));
            for (let i = 0; i < j; i++) {
                const rij = Worked.simplifyScalar(Worked.vecDot(Qcols[i], a));
                R[i][j] = rij;
                u = u.map((x, k) => Worked.simplifyScalar(Worked.Wo("-",
                    Worked.Wg(x), Worked.Wg(Worked.Wo("*", Worked.Wg(rij),
                        Worked.Wg(Qcols[i][k]))))));
            }
            const rjj = Worked.simplifyScalar(Worked.vecNorm(u));
            if (!Worked.nonzeroAtSample([rjj], free))
                return Worked.refuse("the columns are linearly dependent");
            R[j][j] = rjj;
            const qj = u.map((x) => Worked.simplifyScalar(Worked.Wo("/",
                Worked.Wg(x), Worked.Wg(rjj))));
            Qcols.push(qj);
        }
        const Q = [];
        for (let r = 0; r < m; r++)
            Q.push(Qcols.map((col) => col[r]));
        const samples = Symbolic.samples(free, null);
        let good = 0;
        try {
            for (const env of samples) {
                const A = Worked.numericRows(M, env);
                const Qn = Worked.numericRows(Q, env);
                const Rn = Worked.numericRows(R, env);
                if (!Worked.allFinite(A) || !Worked.allFinite(Qn) ||
                    !Worked.allFinite(Rn))
                    continue;
                const QR = LinearAlgebra.multiply(Qn, Rn);
                if (!Worked.matrixClose(QR, A, 1e-6))
                    continue;
                const Qt = LinearAlgebra.transpose(Qn);
                const QtQ = LinearAlgebra.multiply(Qt, Qn);
                if (!Worked.matrixClose(QtQ, LinearAlgebra.identity(n), 1e-6))
                    continue;
                let upper = true;
                for (let r = 0; r < n; r++)
                    for (let c = 0; c < n; c++)
                        if (c < r && Math.abs(Rn[r][c]) > 1e-7)
                            upper = false;
                if (upper)
                    good++;
            }
        } catch (error) { good = 0; }
        if (!good)
            return Worked.refuse("the QR factors do not check with numbers");
        const result = Worked.nestedMatrixResult([
            { type: "matrix", rows: Q },
            { type: "matrix", rows: R }
        ], engine, options, exact);
        if (!result)
            return Worked.refuse("the QR factors could not be written");
        return Worked.captureResult(capture, result, [
            { title: "Matrix", math: MathAst.source({ type: "matrix", rows: M }) },
            { title: "Orthonormal columns Q", math: MathAst.source({ type: "matrix", rows: Q }) },
            { title: "Upper triangular R", math: MathAst.source({ type: "matrix", rows: R }) },
            { title: "Factorization A = Q R", math: MathAst.source(Worked.Wo("=",
                Worked.Wg({ type: "matrix", rows: M }),
                Worked.Wo("*", Worked.Wg({ type: "matrix", rows: Q }),
                    Worked.Wg({ type: "matrix", rows: R })))) },
            { title: "Result [Q, R]", math: MathAst.source({ type: "matrix", rows: [[
                { type: "matrix", rows: Q }, { type: "matrix", rows: R }]] }) }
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
        return Worked.simplifyScalar(Worked.Wo("/", Worked.Wg(Worked.sumAst(items)),
            Worked.Wg(Worked.Wn(n))));
    }

    static statsMoment(items, n, mean, order) {
        const terms = items.map((x) => Worked.Wo("^",
            Worked.Wg(Worked.Wo("-", x, Worked.Wg(mean))), Worked.Wn(order)));
        return Worked.simplifyScalar(Worked.Wo("/", Worked.Wg(Worked.sumAst(terms)),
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
        const sx = Worked.sumAst(xs);
        const sy = Worked.sumAst(ys);
        const sxy = Worked.sumAst(xs.map((x, k) =>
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
        const mx = Worked.statsMean(xs, n);
        const my = Worked.statsMean(ys, n);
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
        const mean = Worked.statsMean(xs, n);
        const m2 = Worked.statsMoment(xs, n, mean, 2);
        const m3 = Worked.statsMoment(xs, n, mean, 3);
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
        const mean = Worked.statsMean(xs, n);
        const m2 = Worked.statsMoment(xs, n, mean, 2);
        const m4 = Worked.statsMoment(xs, n, mean, 4);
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
        const vals = Worked.numericList(xs);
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
        return Worked.quantileResult(xs, q / 4, "Q" + q, engine, options, exact, capture);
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
        return Worked.quantileResult(xs, p / 100, "Percentile", engine, options, exact, capture);
    }

    static mode(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 1)
            return Worked.refuse("mode(data)");
        const xs = Worked.parseList(args[0], engine);
        if (!xs || xs.length < 1)
            return Worked.refuse("a list of numbers");
        const vals = Worked.numericList(xs);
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
        const answer = Worked.simplifyScalar(Worked.sumAst(terms));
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
            return Math.log(Math.PI / Math.sin(Math.PI * x)) - Worked.logGamma(1 - x);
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
        const bt = Math.exp(Worked.logGamma(a + b) - Worked.logGamma(a) -
            Worked.logGamma(b) + a * Math.log(x) + b * Math.log(1 - x));
        if (x < (a + 1) / (a + b + 2))
            return bt * Worked.betaCF(a, b, x) / a;
        return 1 - bt * Worked.betaCF(b, a, 1 - x) / b;
    }

    static regIncompleteGammaP(a, x) {
        if (x <= 0) return 0;
        const gln = Worked.logGamma(a);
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
        return Math.exp(Worked.logGamma((df + 1) / 2) - Worked.logGamma(df / 2)) /
               Math.sqrt(df * Math.PI) * Math.pow(1 + x * x / df, -(df + 1) / 2);
    }

    static studentCdfValue(x, df) {
        const ib = Worked.regIncompleteBeta(df / (df + x * x), df / 2, 0.5);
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
                        (df / 2) * Math.log(2) - Worked.logGamma(df / 2));
    }

    static chiCdfValue(x, df) {
        if (x <= 0) return 0;
        return Worked.regIncompleteGammaP(df / 2, x / 2);
    }

    static numericSimpson(fn, a, b, n) {
        const h = (b - a) / n;
        let sum = fn(a) + fn(b);
        for (let i = 1; i < n; i++)
            sum += (i % 2 ? 4 : 2) * fn(a + i * h);
        return sum * h / 3;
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

    static numericArg(node, engine, what) {
        const v = Worked.inlineNode(node, engine, null);
        if (!v)
            return { error: what };
        try {
            const x = new SymbolicCheck().value(v, new Map());
            if (!Number.isFinite(x))
                return { error: what };
            return { value: x };
        } catch (error) {
            return { error: what };
        }
    }

    static numericRowResult(values, engine, options, exact) {
        const tree = { type: "matrix", rows: [values.map((v) =>
            Worked.numericNumberTree(v))] };
        const shown = Symbolic.shown(tree, new Map(), Worked.Ws("q"),
                                     engine, options, exact);
        return shown || Symbolic.result(Symbolic.text(tree, new Set()),
                                        tree, false, false);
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
        const value = Worked.studentPdfValue(x.value, df.value);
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
        const value = Worked.studentCdfValue(x.value, df.value);
        if (!Number.isFinite(value))
            return Worked.refuse("the probability is not finite there");
        let ok = true;
        try {
            if (Math.abs(x.value) <= 20) {
                const pdf = (t) => Worked.studentPdfValue(t, df.value);
                const half = Worked.numericSimpson(pdf, 0, Math.abs(x.value), 1000);
                const expected = x.value >= 0 ? 0.5 + half : 0.5 - half;
                ok = Symbolic.close(value, expected, 2e-6);
            } else {
                ok = Symbolic.close(value + Worked.studentCdfValue(-x.value, df.value), 1, 1e-9);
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
        const cdf = (t) => Worked.studentCdfValue(t, df.value);
        const value = Worked.bisectCdf(cdf, p.value, -10, 10);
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
        const value = Worked.chiPdfValue(x.value, df.value);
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
        const value = Worked.chiCdfValue(x.value, df.value);
        if (!Number.isFinite(value))
            return Worked.refuse("the probability is not finite there");
        let ok = true;
        try {
            if (x.value > 0 && x.value <= 100) {
                const pdf = (t) => Worked.chiPdfValue(t, df.value);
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
        const cdf = (t) => Worked.chiCdfValue(t, df.value);
        const value = Worked.bisectCdf(cdf, p.value, 0, 10);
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
        const vals = Worked.numericList(xs);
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
        const vals = Worked.numericList(xs);
        if (!vals)
            return Worked.refuse("the data must be numbers");
        const mu0 = Worked.numericArg(args[1], engine, "mu0 must be a number");
        const sigma = Worked.numericArg(args[2], engine, "sigma must be positive");
        const tail = Worked.statsTailArg(args[3], engine);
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
        const result = Worked.numericRowResult([stat, p], engine, options, exact);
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
        const vals = Worked.numericList(xs);
        if (!vals)
            return Worked.refuse("the data must be numbers");
        const mu0 = Worked.numericArg(args[1], engine, "mu0 must be a number");
        const tail = Worked.statsTailArg(args[2], engine);
        if (mu0.error || tail.error)
            return Worked.refuse(mu0.error || tail.error);
        const n = vals.length;
        const mean = vals.reduce((s, v) => s + v, 0) / n;
        const variance = vals.reduce((s, v) => s + (v - mean) ** 2, 0) / (n - 1);
        if (!(variance > 0))
            return Worked.refuse("the sample variance is 0");
        const stat = (mean - mu0.value) / Math.sqrt(variance / n);
        const df = n - 1;
        const cdf = (t) => Worked.studentCdfValue(t, df);
        let p = tail.tail === "greater" ? 1 - cdf(stat)
              : tail.tail === "less" ? cdf(stat)
              : 2 * (1 - cdf(Math.abs(stat)));
        p = Math.max(0, Math.min(1, p));
        if (!Number.isFinite(stat) || !Number.isFinite(p))
            return Worked.refuse("the test does not check with numbers");
        const result = Worked.numericRowResult([stat, p], engine, options, exact);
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
        const obs = Worked.numericList(obsList);
        if (!obs)
            return Worked.refuse("the observed counts must be numbers");
        let expList = Worked.parseList(args[1], engine);
        let exp;
        if (expList) {
            exp = Worked.numericList(expList);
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
        const p = 1 - Worked.chiCdfValue(stat, df);
        if (!Number.isFinite(stat) || !Number.isFinite(p))
            return Worked.refuse("the test does not check with numbers");
        const result = Worked.numericRowResult([stat, p], engine, options, exact);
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
        const answer = Worked.simplifyScalar(Worked.sumAst(terms));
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
        const xv = Worked.numericList(xs), yv = Worked.numericList(ys);
        if (!xv || !yv)
            return Worked.refuse("the data must be numbers");
        const tail = Worked.statsTailArg(args[2], engine);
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
        const cdf = (t) => Worked.studentCdfValue(t, df);
        let p = tail.tail === "greater" ? 1 - cdf(stat)
              : tail.tail === "less" ? cdf(stat)
              : 2 * (1 - cdf(Math.abs(stat)));
        p = Math.max(0, Math.min(1, p));
        if (!Number.isFinite(stat) || !Number.isFinite(df) || !Number.isFinite(p))
            return Worked.refuse("the test does not check with numbers");
        const result = Worked.numericRowResult([stat, p], engine, options, exact);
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
        const p = 1 - Worked.chiCdfValue(stat, df);
        if (!Number.isFinite(stat) || !Number.isFinite(p))
            return Worked.refuse("the test does not check with numbers");
        const result = Worked.numericRowResult([stat, p], engine, options, exact);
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
        const xv = Worked.numericList(xs), yv = Worked.numericList(ys);
        if (!xv || !yv)
            return Worked.refuse("the data must be numbers");
        const s1 = Worked.numericArg(args[2], engine, "sigma1 must be positive");
        const s2 = Worked.numericArg(args[3], engine, "sigma2 must be positive");
        const tail = Worked.statsTailArg(args[4], engine);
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
        const result = Worked.numericRowResult([stat, p], engine, options, exact);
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
        const xv = Worked.numericList(xs), yv = Worked.numericList(ys);
        if (!xv || !yv)
            return Worked.refuse("the data must be numbers");
        const tail = Worked.statsTailArg(args[2], engine);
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
        const cdf = (t) => Worked.studentCdfValue(t, df);
        let p = tail.tail === "greater" ? 1 - cdf(stat)
              : tail.tail === "less" ? cdf(stat)
              : 2 * (1 - cdf(Math.abs(stat)));
        p = Math.max(0, Math.min(1, p));
        if (!Number.isFinite(stat) || !Number.isFinite(p))
            return Worked.refuse("the test does not check with numbers");
        const result = Worked.numericRowResult([stat, p], engine, options, exact);
        return Worked.captureResult(capture, result, [
            { title: "Mean difference", math: MathAst.source(Worked.numericNumberTree(md)) },
            { title: "Standard error", math: MathAst.source(Worked.numericNumberTree(se)) },
            { title: "Test statistic", math: MathAst.source(Worked.numericNumberTree(stat)) },
            { title: "p-value", math: MathAst.source(Worked.numericNumberTree(p)) }
        ]);
    }

    static fCdfValue(x, d1, d2) {
        if (x <= 0) return 0;
        return Worked.regIncompleteBeta(d1 * x / (d1 * x + d2), d1 / 2, d2 / 2);
    }

    static fPdfValue(x, d1, d2) {
        if (x <= 0) return 0;
        const logBeta = Worked.logGamma(d1 / 2) + Worked.logGamma(d2 / 2) -
                        Worked.logGamma((d1 + d2) / 2);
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
        const value = Worked.fPdfValue(x.value, d1.value, d2.value);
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
        const value = Worked.fCdfValue(x.value, d1.value, d2.value);
        if (!Number.isFinite(value))
            return Worked.refuse("the probability is not finite there");
        let ok = true;
        try {
            if (x.value > 0 && x.value <= 100) {
                const pdf = (t) => Worked.fPdfValue(t, d1.value, d2.value);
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
        const cdf = (t) => Worked.fCdfValue(t, d1.value, d2.value);
        const value = Worked.bisectCdf(cdf, p.value, 0, 10);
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
        const vals = groups.map((g) => Worked.numericList(g));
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
        const p = 1 - Worked.fCdfValue(stat, dfB, dfW);
        if (!Number.isFinite(stat) || !Number.isFinite(p))
            return Worked.refuse("the test does not check with numbers");
        const result = Worked.numericRowResult([stat, p], engine, options, exact);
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
        const xv = Worked.numericList(xs), yv = Worked.numericList(ys);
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
        let p = 2 * (1 - Worked.studentCdfValue(Math.abs(stat), df));
        p = Math.max(0, Math.min(1, p));
        if (!Number.isFinite(stat) || !Number.isFinite(intercept) || !Number.isFinite(p))
            return Worked.refuse("the test does not check with numbers");
        const result = Worked.numericRowResult([slope, intercept, stat, p], engine, options, exact);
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

    static numericNumberTree(value) {
        return Worked.Wn(Number(value.toPrecision(12)));
    }

    static numericShown(value, engine, options, exact) {
        return Symbolic.shown(Worked.numericNumberTree(value), new Map(),
                              Worked.Ws("q"), engine, options, exact);
    }

    static numericMatrix(rows) {
        return { type: "matrix", rows: rows.map((row) =>
            row.map((cell) => typeof cell === "number"
                ? Worked.numericNumberTree(cell) : cell)) };
    }

    static bisection(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 4 && args.length !== 5)
            return Worked.refuse("bisection(f, a, b, n, x)");
        const fn = Worked.numericUnivariate(args[0], engine,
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
        let fl = Worked.numericEval(f, v, a), fr = Worked.numericEval(f, v, b);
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
                const fc = Worked.numericEval(f, v, c);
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
        const fn = Worked.numericUnivariate(args[0], engine,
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
            const fx = Worked.numericEval(f, v, x);
            const dfx = Worked.numericEval(df, v, x);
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
        const fn = Worked.numericUnivariate(args[0], engine,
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
        let f0 = Worked.numericEval(f, v, x0), f1 = Worked.numericEval(f, v, x1);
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
            f1 = Worked.numericEval(f, v, x1);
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
        const setup = Worked.odeNumericSetup(top, engine, "euler");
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
        const setup = Worked.odeNumericSetup(top, engine, "rungekutta");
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
        const fn = Worked.numericUnivariate(args[0], engine,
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
        const at = (x) => Worked.numericEval(f, v, x);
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
        const fn = Worked.numericUnivariate(args[0], engine,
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
        const at = (x) => Worked.numericEval(f, v, x);
        const simpson = (x0, x1, f0, fm, f1) => (x1 - x0) * (f0 + 4 * fm + f1) / 6;
        const intervals = [];
        const rec = (x0, x1, f0, fm, f1, whole, eps, depth) => {
            const m = (x0 + x1) / 2, lm = (x0 + m) / 2, rm = (m + x1) / 2;
            const flm = at(lm), frm = at(rm);
            if (!Number.isFinite(flm) || !Number.isFinite(frm))
                throw new Error("the function has no finite value in the interval");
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
        const setup = Worked.odeNumericSetup(top, engine, "heun");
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

    static cubicspline(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 2)
            return Worked.refuse("cubicspline([x0, y0; x1, y1; ...], x)");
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
        const n = pts.length;
        const h = [];
        for (let i = 0; i < n - 1; i++)
            h.push(pts[i + 1].x - pts[i].x);
        const alpha = new Array(n).fill(0);
        for (let i = 1; i < n - 1; i++)
            alpha[i] = 3 * ((pts[i + 1].y - pts[i].y) / h[i] -
                            (pts[i].y - pts[i - 1].y) / h[i - 1]);
        const l = new Array(n).fill(0), mu = new Array(n).fill(0),
              z = new Array(n).fill(0), c = new Array(n).fill(0);
        l[0] = 1;
        for (let i = 1; i < n - 1; i++) {
            l[i] = 2 * (pts[i + 1].x - pts[i - 1].x) - h[i - 1] * mu[i - 1];
            mu[i] = h[i] / l[i];
            z[i] = (alpha[i] - h[i - 1] * z[i - 1]) / l[i];
        }
        l[n - 1] = 1;
        for (let i = n - 2; i >= 0; i--)
            c[i] = z[i] - mu[i] * c[i + 1];
        const b = new Array(n - 1).fill(0), d = new Array(n - 1).fill(0);
        for (let i = 0; i < n - 1; i++) {
            b[i] = (pts[i + 1].y - pts[i].y) / h[i] - h[i] * (2 * c[i] + c[i + 1]) / 3;
            d[i] = (c[i + 1] - c[i]) / (3 * h[i]);
        }
        let seg = n - 2;
        for (let i = 0; i < n - 1; i++)
            if (xt >= pts[i].x && xt <= pts[i + 1].x) { seg = i; break; }
        const dx = xt - pts[seg].x;
        const value = pts[seg].y + b[seg] * dx + c[seg] * dx * dx + d[seg] * dx * dx * dx;
        if (!Number.isFinite(value))
            return Worked.refuse("the spline value did not stay finite");
        let ok = true;
        try {
            for (let i = 0; i < n; i++) {
                const s = i === n - 1 ? n - 2 : i;
                const u = pts[i].x - pts[s].x;
                const v = pts[s].y + b[s] * u + c[s] * u * u + d[s] * u * u * u;
                if (!Symbolic.close(v, pts[i].y, 1e-7))
                    ok = false;
            }
        } catch (error) { ok = false; }
        if (!ok)
            return Worked.refuse("the spline does not pass through the points");
        const answer = Worked.numericShown(value, engine, options, exact);
        if (!answer)
            return Worked.refuse("the spline value could not be written");
        const pointsTree = { type: "matrix", rows: pts.map((p) => [
            Worked.numericNumberTree(p.x), Worked.numericNumberTree(p.y)]) };
        return Worked.captureResult(capture, answer, [
            { title: "Points", math: MathAst.source(pointsTree) },
            { title: "Spline coefficients", math: MathAst.source(Worked.numericMatrix(
                c.map((ci, i) => [pts[i].y, i < n - 1 ? b[i] : 0, ci, i < n - 1 ? d[i] : 0]))) },
            { title: "Spline value", math: MathAst.source(Worked.numericNumberTree(value)) }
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

    // ------------------------------------------------------------- ODEs
    static odeFresh(used, base) {
        let name = base, k = 1;
        while (used.has(name))
            name = base + (k++);
        return name;
    }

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
        const info = Worked.odeAnalyze(args[0], engine);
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
            return node.map((item) => Worked.odeReplace(item, y, x, map));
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
                      ? Worked.odeReplace(value, y, x, map) : value;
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

    static odeDiff(node, variable, order) {
        const args = [node, Worked.Ws(variable)];
        if (order && order > 1)
            args.push(Worked.Wn(order));
        const r = Worked.evalGiacNode(Worked.Wc("diff", args));
        if (r.error)
            return { error: r.error };
        return { tree: Worked.simplifyScalar(r.tree) };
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
        const Hwith = Worked.odeReplace(H, y, x, map);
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

    static odeShow(tree, engine, options, exact) {
        const shown = Symbolic.shown(tree, new Map(), Worked.Ws("q"), engine, options, exact);
        if (shown)
            return shown;
        return Symbolic.result(Symbolic.text(tree, new Set()), tree, false, false);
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
        const Hwith = Worked.odeReplace(H, y, x, map);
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
        const p = Worked.odeParts(top, engine);
        if (p.error)
            return Worked.refuse(p.error);
        if (p.order !== 1)
            return Worked.refuse("separable takes a first-order equation");
        const solvedDerivative = Worked.odeFirstDerivative(p.eq, p.y, p.x);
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
        if (!Worked.odeZero(condition, free))
            return Worked.refuse("the equation is not separable");
        const factors = Worked.separableFactors(R, p.x, p.y);
        const result = Worked.odeSolve(p.eq, p.valuesNode, p.x0Node, engine, options);
        if (!result)
            return Worked.refuse(Symbolic.why || "the separable equation could not be solved");
        const steps = [];
        const eqStep = Worked.odeStep("Equation", p.eq);
        if (eqStep) steps.push(eqStep);
        const derivativeCall = Worked.odeDiffCall(p.y, p.x, 1);
        steps.push(Worked.odeStep("Solve for the derivative",
            Worked.Wo("=", derivativeCall, R)));
        if (factors) {
            steps.push(Worked.odeStep("Separate the variables",
                Worked.Wo("=", Worked.Wo("/", Worked.Wg(derivativeCall), Worked.Wg(factors.g)),
                          factors.f)));
            const left = Worked.Wc("integrate",
                [Worked.Wo("/", Worked.Wn(1), Worked.Wg(factors.g)), Worked.Ws(p.y)]);
            const right = Worked.Wc("integrate", [factors.f, Worked.Ws(p.x)]);
            steps.push(Worked.odeStep("Integrate both sides",
                Worked.Wo("=", left, Worked.Wo("+", Worked.Wg(right), Worked.Wg(Worked.Ws("C"))))));
        }
        steps.push(Worked.odeStep("Solution", result.Tree));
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
        const p = Worked.odeParts(top, engine);
        if (p.error)
            return Worked.refuse(p.error);
        if (p.order !== 1)
            return Worked.refuse("firstorderlinear takes a first-order equation");
        const lin = Worked.odeLinear(p.eq, p.y, p.x, 1);
        if (lin.error)
            return Worked.refuse(lin.error);
        const P = Worked.simplifyScalar(Worked.Wo("/", Worked.Wg(lin.a[0]), Worked.Wg(lin.a[1])));
        const Q = Worked.simplifyScalar(Worked.Wo("/", Worked.Wg(lin.rhs), Worked.Wg(lin.a[1])));
        const integralP = Worked.odeIntegrate(P, p.x);
        const mu = integralP.error ? Worked.Wc("exp", [Worked.Wc("integrate",
            [P, Worked.Ws(p.x)])])
            : Worked.simplifyScalar(Worked.Wc("exp", [integralP.tree]));
        const muQ = Worked.simplifyScalar(Worked.Wo("*", Worked.Wg(mu), Worked.Wg(Q)));
        const integralMuQ = Worked.odeIntegrate(muQ, p.x);
        const result = Worked.odeSolve(p.eq, p.valuesNode, p.x0Node, engine, options);
        if (!result)
            return Worked.refuse(Symbolic.why || "the first-order linear equation could not be solved");
        const steps = [];
        const eqStep = Worked.odeStep("Equation", p.eq);
        if (eqStep) steps.push(eqStep);
        steps.push(Worked.odeStep("Standard form",
            Worked.Wo("=", Worked.Wo("+", Worked.Wg(Worked.odeDiffCall(p.y, p.x, 1)),
                Worked.Wo("*", Worked.Wg(P), Worked.Wg(Worked.Ws(p.y)))),
                Q)));
        steps.push(Worked.odeStep("Integrating factor",
            Worked.Wo("=", Worked.Ws("mu"), mu)));
        const integralNode = integralMuQ.error
            ? Worked.Wc("integrate", [muQ, Worked.Ws(p.x)])
            : integralMuQ.tree;
        steps.push(Worked.odeStep("Multiply by the factor and integrate",
            Worked.Wo("=", Worked.Ws(p.y),
                Worked.Wo("/", Worked.Wg(Worked.Wo("+", Worked.Wg(integralNode),
                    Worked.Wg(Worked.Ws("C1")))), Worked.Wg(mu)))));
        steps.push(Worked.odeStep("Solution", result.Tree));
        return Worked.captureResult(capture, result, steps);
    }

    static secondorder(top, engine, options, exact, capture) {
        const p = Worked.odeParts(top, engine);
        if (p.error)
            return Worked.refuse(p.error);
        if (p.order !== 2)
            return Worked.refuse("secondorder takes a second-order equation");
        const lin = Worked.odeLinear(p.eq, p.y, p.x, 2);
        if (lin.error)
            return Worked.refuse(lin.error);
        if (!Worked.odeZero(lin.g, lin.free))
            return Worked.refuse("secondorder solves homogeneous equations");
        if (!Worked.odeConstant(lin.a, p.x))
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
        const result = Worked.odeSolve(p.eq, p.valuesNode, p.x0Node, engine, options);
        if (!result)
            return Worked.refuse(Symbolic.why || "the second-order equation could not be solved");
        const steps = [];
        const eqStep = Worked.odeStep("Equation", p.eq);
        if (eqStep) steps.push(eqStep);
        steps.push(Worked.odeStep("Characteristic equation",
            Worked.Wo("=", charPoly, Worked.Wn(0))));
        steps.push(Worked.odeStep("Roots", roots.tree));
        steps.push(Worked.odeStep("Solution", result.Tree));
        return Worked.captureResult(capture, result, steps);
    }

    static cauchyEuler(top, engine, options, exact, capture) {
        const p = Worked.odeParts(top, engine);
        if (p.error)
            return Worked.refuse(p.error);
        if (p.order !== 2)
            return Worked.refuse("cauchyEuler takes a second-order equation");
        const lin = Worked.odeLinear(p.eq, p.y, p.x, 2);
        if (lin.error)
            return Worked.refuse(lin.error);
        if (!Worked.odeZero(lin.g, lin.free))
            return Worked.refuse("cauchyEuler solves homogeneous equations");
        const x = p.x;
        const xSym = Worked.Ws(x);
        const A = Worked.simplifyScalar(Worked.Wo("/", Worked.Wg(lin.a[2]),
            Worked.Wg(Worked.Wo("^", Worked.Wg(xSym), Worked.Wn(2)))));
        const B = Worked.simplifyScalar(Worked.Wo("/", Worked.Wg(lin.a[1]), Worked.Wg(xSym)));
        const C = lin.a[0];
        if (!Worked.odeConstant([A, B, C], x))
            return Worked.refuse("cauchyEuler needs a x^2 y'' + b x y' + c y");
        if (!Worked.odeZero(Worked.simplifyScalar(Worked.Wo("-", lin.a[2],
            Worked.Wo("*", Worked.Wg(A), Worked.Wg(Worked.Wo("^", Worked.Wg(xSym), Worked.Wn(2)))))), lin.free) ||
            !Worked.odeZero(Worked.simplifyScalar(Worked.Wo("-", lin.a[1],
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
        const result = Worked.odeSolve(p.eq, p.valuesNode, p.x0Node, engine, options);
        if (!result)
            return Worked.refuse(Symbolic.why || "the Cauchy-Euler equation could not be solved");
        const steps = [];
        const eqStep = Worked.odeStep("Equation", p.eq);
        if (eqStep) steps.push(eqStep);
        steps.push(Worked.odeStep("Coefficients",
            Worked.Wo("=",
                Worked.Wm([Worked.Ws("A"), Worked.Ws("B"), Worked.Ws("C")]),
                Worked.Wm([A, B, C]))));
        steps.push(Worked.odeStep("Substitute x = e^t", Worked.Wo("=", charPoly, Worked.Wn(0))));
        steps.push(Worked.odeStep("Roots", roots.tree));
        steps.push(Worked.odeStep("Solution", result.Tree));
        return Worked.captureResult(capture, result, steps.filter(Boolean));
    }

    static byundeterminedcoefficients(top, engine, options, exact, capture) {
        const p = Worked.odeParts(top, engine);
        if (p.error)
            return Worked.refuse(p.error);
        const lin = Worked.odeLinear(p.eq, p.y, p.x, p.order);
        if (lin.error)
            return Worked.refuse(lin.error);
        if (!Worked.odeConstant(lin.a, p.x))
            return Worked.refuse("byundeterminedcoefficients needs constant coefficients");
        if (Worked.odeZero(lin.rhs, lin.free))
            return Worked.refuse("the equation is homogeneous: use secondorder");
        const homEq = Worked.odeHomEquation(lin, p.y, p.x, p.order);
        const general = Worked.odeSolve(p.eq, null, null, engine, options);
        const hom = Worked.odeSolve(homEq, null, null, engine, options);
        const result = Worked.odeSolve(p.eq, p.valuesNode, p.x0Node, engine, options);
        if (!general || !hom || !result)
            return Worked.refuse(Symbolic.why || "the equation could not be solved");
        const particular = Worked.odeParticular(general.Tree);
        if (!Worked.odeCheck(p.eq, p.y, p.x, p.order, particular, [], null))
            return Worked.refuse("the particular solution does not check in the equation");
        const steps = [];
        const eqStep = Worked.odeStep("Equation", p.eq);
        if (eqStep) steps.push(eqStep);
        steps.push(Worked.odeStep("Homogeneous solution", hom.Tree));
        steps.push(Worked.odeStep("Particular solution", particular));
        steps.push(Worked.odeStep("General solution", general.Tree));
        if (p.valuesNode)
            steps.push(Worked.odeStep("Solution", result.Tree));
        return Worked.captureResult(capture, result, steps);
    }

    static byvariationofparameters(top, engine, options, exact, capture) {
        const p = Worked.odeParts(top, engine);
        if (p.error)
            return Worked.refuse(p.error);
        if (p.order !== 2)
            return Worked.refuse("byvariationofparameters takes a second-order equation");
        const lin = Worked.odeLinear(p.eq, p.y, p.x, 2);
        if (lin.error)
            return Worked.refuse(lin.error);
        if (!Worked.odeConstant(lin.a, p.x))
            return Worked.refuse("byvariationofparameters needs constant coefficients");
        if (Worked.odeZero(lin.rhs, lin.free))
            return Worked.refuse("the equation is homogeneous: use secondorder");
        const homEq = Worked.odeHomEquation(lin, p.y, p.x, 2);
        const general = Worked.odeSolve(p.eq, null, null, engine, options);
        const hom = Worked.odeSolve(homEq, null, null, engine, options);
        const result = Worked.odeSolve(p.eq, p.valuesNode, p.x0Node, engine, options);
        if (!general || !hom || !result)
            return Worked.refuse(Symbolic.why || "the equation could not be solved");
        const particular = Worked.odeParticular(general.Tree);
        if (!Worked.odeCheck(p.eq, p.y, p.x, 2, particular, [], null))
            return Worked.refuse("the particular solution does not check in the equation");
        const P = Worked.simplifyScalar(Worked.Wo("/", Worked.Wg(lin.a[1]), Worked.Wg(lin.a[2])));
        const integralP = Worked.odeIntegrate(P, p.x);
        const intNode = integralP.error
            ? Worked.Wc("integrate", [P, Worked.Ws(p.x)]) : integralP.tree;
        const W = Worked.simplifyScalar(Worked.Wc("exp", [Worked.Wo("-",
            Worked.Wn(0), Worked.Wg(intNode))]));
        const steps = [];
        const eqStep = Worked.odeStep("Equation", p.eq);
        if (eqStep) steps.push(eqStep);
        steps.push(Worked.odeStep("Homogeneous solution", hom.Tree));
        steps.push(Worked.odeStep("Wronskian", Worked.Wo("=", Worked.Ws("W"), W)));
        steps.push(Worked.odeStep("Particular solution", particular));
        steps.push(Worked.odeStep("General solution", general.Tree));
        if (p.valuesNode)
            steps.push(Worked.odeStep("Solution", result.Tree));
        return Worked.captureResult(capture, result, steps);
    }

    static reduceorder(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 2)
            return Worked.refuse("reduceorder(equation, y1)");
        const p = Worked.odeAnalyze(args[0], engine);
        if (p.error)
            return Worked.refuse(p.error);
        if (p.order !== 2)
            return Worked.refuse("reduceorder takes a second-order equation");
        const y1 = Worked.inlineNode(args[1], engine, [p.x]);
        if (!y1)
            return Worked.refuse("the known solution y1");
        const lin = Worked.odeLinear(p.eq, p.y, p.x, 2);
        if (lin.error)
            return Worked.refuse(lin.error);
        if (!Worked.odeZero(lin.g, lin.free))
            return Worked.refuse("reduceorder solves homogeneous equations");
        if (!Worked.odeCheck(p.eq, p.y, p.x, 2, y1, [], null))
            return Worked.refuse("y1 is not a solution of the equation");
        const P = Worked.simplifyScalar(Worked.Wo("/", Worked.Wg(lin.a[1]), Worked.Wg(lin.a[2])));
        const integralP = Worked.odeIntegrate(P, p.x);
        const intNode = integralP.error
            ? Worked.Wc("integrate", [P, Worked.Ws(p.x)]) : integralP.tree;
        const mu = Worked.simplifyScalar(Worked.Wc("exp", [Worked.Wo("-",
            Worked.Wn(0), Worked.Wg(intNode))]));
        const integrand = Worked.simplifyScalar(Worked.Wo("/", Worked.Wg(mu),
            Worked.Wg(Worked.Wo("^", Worked.Wg(y1), Worked.Wn(2)))));
        const integral = Worked.odeIntegrate(integrand, p.x);
        if (integral.error || MathAst.source(integral.tree).indexOf("integrate(") >= 0)
            return Worked.refuse("the reduction of order needs an integral GiAC cannot do");
        const y2 = Worked.simplifyScalar(Worked.Wo("*", Worked.Wg(y1),
            Worked.Wg(integral.tree)));
        const general = Worked.simplifyScalar(Worked.Wo("+",
            Worked.Wo("*", Worked.Wg(Worked.Ws("C1")), Worked.Wg(y1)),
            Worked.Wo("*", Worked.Wg(Worked.Ws("C2")), Worked.Wg(y2))));
        if (!Worked.odeCheck(p.eq, p.y, p.x, 2, general, [], null))
            return Worked.refuse("the second solution does not check in the equation");
        const solved = Worked.odeSolve(p.eq, null, null, engine, options);
        const result = solved || Worked.odeShow(general, engine, options, exact);
        if (!result)
            return Worked.refuse("the general solution could not be written");
        const steps = [];
        const eqStep = Worked.odeStep("Equation", p.eq);
        if (eqStep) steps.push(eqStep);
        steps.push(Worked.odeStep("Known solution", Worked.Wo("=", Worked.Ws("y1"), y1)));
        steps.push(Worked.odeStep("P = a1 / a2", Worked.Wo("=", Worked.Ws("P"), P)));
        steps.push(Worked.odeStep("Second solution", Worked.Wo("=", Worked.Ws("y2"), y2)));
        steps.push(Worked.odeStep("General solution", result.Tree));
        return Worked.captureResult(capture, result, steps);
    }

    static bylaplacetransform(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 2 && args.length !== 3)
            return Worked.refuse("bylaplacetransform(equation, [y0, y1, ...], 0)");
        const p = Worked.odeAnalyze(args[0], engine);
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
        const values = Worked.odeValuesList(args[1], p.order);
        if (!values)
            return Worked.refuse("one initial value for each derivative, at 0");
        const lin = Worked.odeLinear(p.eq, p.y, p.x, p.order);
        if (lin.error)
            return Worked.refuse(lin.error);
        if (!Worked.odeConstant(lin.a, p.x))
            return Worked.refuse("bylaplacetransform needs constant coefficients");
        const used = new Set(Worked.freeSorted(p.eq, null).concat([p.x, p.y]));
        const sName = Worked.odeFresh(used, "s");
        const s = Worked.Ws(sName);
        const x = Worked.Ws(p.x);
        const f = lin.rhs;
        let F;
        if (Worked.odeZero(f, lin.free)) {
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
        if (!Worked.odeCheck(p.eq, p.y, p.x, p.order, solution, values, Worked.Wn(0)))
            return Worked.refuse("the inverse transform does not check in the equation");
        const result = Worked.odeShow(solution, engine, options, exact);
        if (!result)
            return Worked.refuse("the solution could not be written");
        const steps = [];
        const eqStep = Worked.odeStep("Equation", p.eq);
        if (eqStep) steps.push(eqStep);
        steps.push(Worked.odeStep("Laplace transform",
            Worked.Wo("=", Worked.Wo("*", Worked.Wg(A), Worked.Wg(Worked.Ws("Y"))),
                      numerator)));
        steps.push(Worked.odeStep("Solve for Y", Worked.Wo("=", Worked.Ws("Y"), Y)));
        steps.push(Worked.odeStep("Inverse transform", solution));
        return Worked.captureResult(capture, result, steps);
    }

    static byseries(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 3 && args.length !== 4)
            return Worked.refuse("byseries(equation, [y0, ...], x0, n) or byseries(equation, [y0, ...], n)");
        const p = Worked.odeAnalyze(args[0], engine);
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
        const values = Worked.odeValuesList(valuesNode, p.order);
        if (!values)
            return Worked.refuse("one initial value for each derivative, at x0");
        const lin = Worked.odeLinear(p.eq, p.y, p.x, p.order);
        if (lin.error)
            return Worked.refuse(lin.error);
        if (!Worked.odeConstant(lin.a, p.x))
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
            if (!Worked.odeZero(check, lin.free))
                return Worked.refuse("the series does not meet the initial values");
        }
        const result = Worked.odeShow(polynomial, engine, options, exact);
        if (!result)
            return Worked.refuse("the series solution could not be written");
        const steps = [];
        const eqStep = Worked.odeStep("Equation", p.eq);
        if (eqStep) steps.push(eqStep);
        steps.push(Worked.odeStep("Coefficients", Worked.Wm(c)));
        steps.push(Worked.odeStep("Series solution", polynomial));
        return Worked.captureResult(capture, result, steps);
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
            capture.steps = steps.map((step) =>
                ({ title: Locale.Text(step.title), math: step.math }));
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
    odes: {
        title: "Differential equations",
        operations: ["separable", "firstorderlinear", "secondorder",
                     "byundeterminedcoefficients", "byvariationofparameters",
                     "cauchyEuler", "bylaplacetransform", "byseries",
                     "reduceorder"]
    },
    linearalgebra: {
        title: "Linear algebra",
        operations: ["rref", "rank", "trace", "nullspace", "eigenvalues",
                     "eigenvectors", "characteristicpoly", "gramschmidt",
                     "columnspace", "rowspace", "lu", "qr", "cholesky",
                     "linsolve", "diagonalize"]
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
        operations: ["correlation", "covariance", "skewness", "kurtosis",
                     "quartile", "percentile", "mode", "frequencytable",
                     "normalpdf", "normalcdf", "normalquantile",
                     "binomialpdf", "binomialcdf", "binomialquantile",
                     "studenttpdf", "studenttcdf", "studenttquantile",
                     "chisquarepdf", "chisquarecdf", "chisquarequantile",
                     "poissonpdf", "poissoncdf", "poissonquantile",
                     "ztest", "ttest", "ttest2", "chi2test", "chi2independence",
                     "anova1", "linregtest", "ztest2", "ttestpaired",
                     "fpdf", "fcdf", "fquantile"]
    },
    numerical: {
        title: "Numerical analysis",
        operations: ["trapezoid", "simpson", "richardson", "adaptive",
                     "bisection", "newton", "secant", "interpolate",
                     "euler", "heun", "rungekutta", "cubicspline"]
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
    ["simpson", Worked.simpson],
    ["separable", Worked.separable],
    ["firstorderlinear", Worked.firstorderlinear],
    ["secondorder", Worked.secondorder],
    ["byundeterminedcoefficients", Worked.byundeterminedcoefficients],
    ["byvariationofparameters", Worked.byvariationofparameters],
    ["cauchyEuler", Worked.cauchyEuler],
    ["bylaplacetransform", Worked.bylaplacetransform],
    ["byseries", Worked.byseries],
    ["reduceorder", Worked.reduceorder],
    ["lu", Worked.lu],
    ["qr", Worked.qr],
    ["cholesky", Worked.cholesky],
    ["linsolve", Worked.linsolve],
    ["diagonalize", Worked.diagonalize],
    ["anova1", Worked.anova1],
    ["linregtest", Worked.linregtest],
    ["fpdf", Worked.fpdf],
    ["fcdf", Worked.fcdf],
    ["fquantile", Worked.fquantile],
    ["ztest2", Worked.ztest2],
    ["ttestpaired", Worked.ttestpaired],
    ["covariance", Worked.covariance],
    ["skewness", Worked.skewness],
    ["kurtosis", Worked.kurtosis],
    ["quartile", Worked.quartile],
    ["percentile", Worked.percentile],
    ["mode", Worked.mode],
    ["binomialcdf", Worked.binomialcdf],
    ["normalquantile", Worked.normalquantile],
    ["bisection", Worked.bisection],
    ["newton", Worked.newton],
    ["secant", Worked.secant],
    ["interpolate", Worked.interpolate],
    ["euler", Worked.euler],
    ["rungekutta", Worked.rungekutta],
    ["binomialquantile", Worked.binomialquantile],
    ["studenttpdf", Worked.studenttpdf],
    ["studenttcdf", Worked.studenttcdf],
    ["studenttquantile", Worked.studenttquantile],
    ["chisquarepdf", Worked.chisquarepdf],
    ["chisquarecdf", Worked.chisquarecdf],
    ["chisquarequantile", Worked.chisquarequantile],
    ["frequencytable", Worked.frequencytable],
    ["ztest", Worked.ztest],
    ["ttest", Worked.ttest],
    ["chi2test", Worked.chi2test],
    ["poissonpdf", Worked.poissonpdf],
    ["poissoncdf", Worked.poissoncdf],
    ["poissonquantile", Worked.poissonquantile],
    ["ttest2", Worked.ttest2],
    ["chi2independence", Worked.chi2independence],
    ["richardson", Worked.richardson],
    ["adaptive", Worked.adaptive],
    ["heun", Worked.heun],
    ["cubicspline", Worked.cubicspline]
]);
