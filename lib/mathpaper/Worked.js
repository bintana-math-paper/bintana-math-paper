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
            brent: ["Brent's method",
                "inverse quadratic interpolation and secant safeguarded by bisection in a bracket"],
            broyden: ["Broyden's method",
                "x_{k+1} = x_k − J_k⁻¹ F(x_k); J_{k+1} = J_k + ((ΔF − J_k s) sᵀ) ∕ (sᵀ s)"],
            neldermead: ["Nelder-Mead simplex",
                "reflect, expand, contract or shrink a simplex of n + 1 points toward the best f"],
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
            lspline: ["Linear-end cubic spline",
                "natural cubic spline through the points with S'' = 0 at both endpoints"],
            pspline: ["Parabolic-end cubic spline",
                "cubic spline with S'' constant over the first and last intervals"],
            cspline: ["Cubic-end cubic spline",
                "cubic spline with S'' extrapolated linearly at both ends (not-a-knot)"],
            svd: ["Singular value decomposition",
                "M = U S Vᵀ, U and V with orthonormal columns, S diagonal; the answer is [U, S, V]"],
            svds: ["Singular values",
                "the diagonal of S in M = U S Vᵀ, largest first"],
            linsolve: ["Linear system",
                "A x = b; reduce [A | b] to [I | x]"],
            diagonalize: ["Diagonalization",
                "A = P D P⁻¹; columns of P are eigenvectors, D has the eigenvalues on the diagonal"],
            anova1: ["One-way ANOVA",
                "F = MS_between ∕ MS_within, df = (k − 1, N − k); the answer is [F, p]"],
            polyfit: ["Polynomial fit",
                "y = c₀ + c₁ x + … + cₙ xⁿ by least squares (QR); the answer is the coefficients"],
            polyfitc: ["Polynomial fit: coefficients",
                "y = c₀ + c₁ x + … + cₙ xⁿ by least squares (QR); a row per coefficient: [value, SE, 95% low, 95% high], 95% = ±1.96 SE"],
            polyfitstat: ["Polynomial fit: statistics",
                "y = c₀ + c₁ x + … + cₙ xⁿ by least squares (QR); the answer is [n, df, r², adjusted r², residual sd], df = n − p"],
            polyfitband: ["Polynomial fit: band",
                "y = c₀ + c₁ x + … + cₙ xⁿ by least squares (QR); at x₀ the answer is [ŷ, confidence low, high, prediction low, high], ±1.96 SE"],
            expfit: ["Exponential fit",
                "y = a e^(b x) by Gauss-Newton with damping; the answer is the coefficients"],
            expfitc: ["Exponential fit: coefficients",
                "y = a e^(b x) by Gauss-Newton with damping; a row per coefficient: [value, SE, 95% low, 95% high], 95% = ±1.96 SE"],
            expfitstat: ["Exponential fit: statistics",
                "y = a e^(b x) by Gauss-Newton with damping; the answer is [n, df, r², adjusted r², residual sd], df = n − p"],
            expfitband: ["Exponential fit: band",
                "y = a e^(b x) by Gauss-Newton with damping; at x₀ the answer is [ŷ, confidence low, high, prediction low, high], ±1.96 SE"],
            powerfit: ["Power fit",
                "y = a x^b by Gauss-Newton with damping, x > 0; the answer is the coefficients"],
            powerfitc: ["Power fit: coefficients",
                "y = a x^b by Gauss-Newton with damping, x > 0; a row per coefficient: [value, SE, 95% low, 95% high], 95% = ±1.96 SE"],
            powerfitstat: ["Power fit: statistics",
                "y = a x^b by Gauss-Newton with damping, x > 0; the answer is [n, df, r², adjusted r², residual sd], df = n − p"],
            powerfitband: ["Power fit: band",
                "y = a x^b by Gauss-Newton with damping, x > 0; at x₀ the answer is [ŷ, confidence low, high, prediction low, high], ±1.96 SE"],
            logisticfit: ["Logistic fit",
                "y = L ∕ (1 + e^(−k (x − x₀))) by Gauss-Newton with damping; the answer is the coefficients"],
            logisticfitc: ["Logistic fit: coefficients",
                "y = L ∕ (1 + e^(−k (x − x₀))) by Gauss-Newton with damping; a row per coefficient: [value, SE, 95% low, 95% high], 95% = ±1.96 SE"],
            logisticfitstat: ["Logistic fit: statistics",
                "y = L ∕ (1 + e^(−k (x − x₀))) by Gauss-Newton with damping; the answer is [n, df, r², adjusted r², residual sd], df = n − p"],
            logisticfitband: ["Logistic fit: band",
                "y = L ∕ (1 + e^(−k (x − x₀))) by Gauss-Newton with damping; at x₀ the answer is [ŷ, confidence low, high, prediction low, high], ±1.96 SE"],
            regress: ["Multiple regression",
                "y = b₀ + b₁ x₁ + … + bₖ xₖ, a column of X for each x, by least squares (QR); the answer is the coefficients"],
            regressc: ["Multiple regression: coefficients",
                "y = b₀ + b₁ x₁ + … + bₖ xₖ, a column of X for each x, by least squares (QR); a row per coefficient: [value, SE, 95% low, 95% high], 95% = ±1.96 SE"],
            regressstat: ["Multiple regression: statistics",
                "y = b₀ + b₁ x₁ + … + bₖ xₖ, a column of X for each x, by least squares (QR); the answer is [n, df, r², adjusted r², residual sd], df = n − p"],
            regressband: ["Multiple regression: band",
                "y = b₀ + b₁ x₁ + … + bₖ xₖ, a column of X for each x, by least squares (QR); at x₀ the answer is [ŷ, confidence low, high, prediction low, high], ±1.96 SE"],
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
        const system = top.name === "multiintegrate" && args.length &&
                       args[args.length - 1].type === "sym" ? args[args.length - 1].name : "";
        const inCoordinates = {
            polar: ["Iterated integral in polar coordinates",
                "∬ f dA = ∬ f(r cos θ, r sin θ) r dr dθ"],
            cylindrical: ["Iterated integral in cylindrical coordinates",
                "∭ f dV = ∭ f(r cos θ, r sin θ, z) r dz dr dθ"],
            spherical: ["Iterated integral in spherical coordinates",
                "∭ f dV = ∭ f(ρ sin φ cos θ, ρ sin φ sin θ, ρ cos φ) ρ² sin φ dρ dφ dθ, φ from the +z axis"]
        };
        const card = inCoordinates[system] || cards[top.name];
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
    static vecScale(a, s) { return a.map((x) => Worked.Wo("*", Worked.Wg(s), Worked.Wg(x))); }
    static vecDot(a, b) {
        let s = null;
        for (let k = 0; k < a.length; k++) {
            const term = Worked.Wo("*", Worked.Wg(a[k]), Worked.Wg(b[k]));
            s = s === null ? term : Worked.Wo("+", s, term);
        }
        return s === null ? Worked.Wn(0) : s;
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

    static unwrap(node) {
        let n = node;
        while (n && n.type === "group")
            n = n.value;
        return n;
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

    // ---------------------------------------------- statistics and numerical
    static parseList(node, engine) {
        const inlined = Worked.inlineNode(node, engine, null);
        const items = inlined ? Worked.items(inlined) : null;
        if (items && items.length)
            return items;
        /* a column the paper computes -- 2 exp(0.5 x), a range, a table's
         * column -- as its numbers (Numeric's, in SI) */
        try {
            const values = Numeric.column(node, { names: engine && engine.names ? engine.names : new Map() });
            if (values.length && values.every((v) => v !== null))
                return values.map((v) => Worked.numericNumberTree(v, true));
        } catch (error) {
            /* not a column: the caller says what it needs */
        }
        return null;
    }

    static numericSimpson(fn, a, b, n) {
        const h = (b - a) / n;
        let sum = fn(a) + fn(b);
        for (let i = 1; i < n; i++)
            sum += (i % 2 ? 4 : 2) * fn(a + i * h);
        return sum * h / 3;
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

    /* A number as the parser writes it: a negative one is a minus before
     * its magnitude, never a `num` whose text starts with `-`, which
     * Symbolic.shown does not read (studenttquantile(0.01, 30) had no
     * answer). */
    static numericNumberTree(value, full) {
        /* `full`: every digit the double has, for an answer another formula
         * computes with (Engine.workedInside) */
        const rounded = full ? value : Number(value.toPrecision(12));
        return rounded < 0 ? { type: "unary", op: "-", arg: Worked.Wn(-rounded) }
                           : Worked.Wn(rounded);
    }

    static numericShown(value, engine, options, exact) {
        return Symbolic.shown(Worked.numericNumberTree(value, !!(options && options.inner)), new Map(),
                              Worked.Ws("q"), engine, options, exact);
    }

    static numericMatrix(rows) {
        return { type: "matrix", rows: rows.map((row) =>
            row.map((cell) => typeof cell === "number"
                ? Worked.numericNumberTree(cell) : cell)) };
    }

    // ------------------------------------------------------------- ODEs
    static odeFresh(used, base) {
        let name = base, k = 1;
        while (used.has(name))
            name = base + (k++);
        return name;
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

    static odeShow(tree, engine, options, exact) {
        const shown = Symbolic.shown(tree, new Map(), Worked.Ws("q"), engine, options, exact);
        if (shown)
            return shown;
        return Symbolic.result(Symbolic.text(tree, new Set()), tree, false, false);
    }

    /* The function that answers a worked operation, or undefined. */
    static handler(name) {
        if (!Worked.handlers)
            Worked.handlers = Worked.handlerTable();
        return Worked.handlers.get(name);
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
            Worked.handler(input))
            return Worked.handler(input)(top, engine, options, exact, capture);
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
                     "linsolve", "diagonalize", "svd", "svds"]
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
    fitting: {
        title: "Curve fitting",
        operations: ["polyfit", "polyfitc", "polyfitstat", "polyfitband", "expfit", "expfitc", "expfitstat", "expfitband", "powerfit", "powerfitc", "powerfitstat", "powerfitband", "logisticfit", "logisticfitc", "logisticfitstat", "logisticfitband", "regress", "regressc", "regressstat", "regressband"]
    },
    numerical: {
        title: "Numerical analysis",
        operations: ["trapezoid", "simpson", "richardson", "adaptive",
                     "bisection", "brent", "newton", "secant", "broyden",
                     "neldermead", "interpolate", "euler", "heun",
                     "rungekutta", "cubicspline", "lspline", "pspline",
                     "cspline"]
    }
};
Worked.operations = new Set();
for (const topic in Worked.topics)
    for (const name of Worked.topics[topic].operations)
        Worked.operations.add(name);
/* Each operation's function, built on first use (`Worked.handler`): in a
 * Task's worker the library's files are modules, and the topic classes of
 * the other files (WorkedVector, WorkedStatistics, …) are not globals yet
 * while this file is evaluated. */
Worked.handlers = null;
Worked.handlerTable = () => new Map([
    ["dirderivto", WorkedVector.dirderivto],
    ["implicitdiff", WorkedVector.implicitdiff],
    ["linearize", WorkedVector.linearize],
    ["chainrule", WorkedVector.chainrule],
    ["changevars", WorkedVector.changevars],
    ["secondderivtest", WorkedVector.secondderivtest],
    ["tripleproduct", WorkedVector.tripleproduct],
    ["multiintegrate", WorkedVector.multiintegrate],
    ["averagevalue", WorkedVector.averagevalue],
    ["centerofmass", WorkedVector.centerofmass],
    ["surfacearea", WorkedVector.surfacearea],
    ["errorprop", WorkedVector.errorprop],
    ["lagrange", WorkedVector.lagrange],
    ["relatedrates", WorkedVector.relatedrates],
    ["line", WorkedVector.line],
    ["linedir", WorkedVector.linedir],
    ["plane", WorkedVector.plane],
    ["planen", WorkedVector.planen],
    ["lineeq", WorkedVector.lineeq],
    ["lineeqd", WorkedVector.lineeqd],
    ["planeeq", WorkedVector.planeeq],
    ["distpointline", WorkedVector.distpointline],
    ["distpointplane", WorkedVector.distpointplane],
    ["distlines", WorkedVector.distlines],
    ["projectpointline", WorkedVector.projectpointline],
    ["projectpointplane", WorkedVector.projectpointplane],
    ["intersectlineplane", WorkedVector.intersectlineplane],
    ["midpoint", WorkedAlgebra.midpoint],
    ["slope", WorkedAlgebra.slope],
    ["distance", WorkedAlgebra.distance],
    ["completesquare", WorkedAlgebra.completesquare],
    ["partialfractions", WorkedAlgebra.partialfractions],
    ["trigexpand", WorkedAlgebra.trigexpand],
    ["rref", WorkedLinear.rref],
    ["rank", WorkedLinear.rank],
    ["trace", WorkedLinear.trace],
    ["nullspace", WorkedLinear.nullspace],
    ["eigenvalues", WorkedLinear.eigenvalues],
    ["characteristicpoly", WorkedLinear.characteristicpoly],
    ["eigenvectors", WorkedLinear.eigenvectors],
    ["gramschmidt", WorkedLinear.gramschmidt],
    ["columnspace", WorkedLinear.columnspace],
    ["rowspace", WorkedLinear.rowspace],
    ["unit", WorkedVector.unit],
    ["proj", WorkedVector.proj],
    ["angle", WorkedVector.angle],
    ["correlation", WorkedStatistics.correlation],
    ["normalpdf", WorkedStatistics.normalpdf],
    ["normalcdf", WorkedStatistics.normalcdf],
    ["binomialpdf", WorkedStatistics.binomialpdf],
    ["trapezoid", WorkedNumerical.trapezoid],
    ["simpson", WorkedNumerical.simpson],
    ["separable", WorkedOde.separable],
    ["firstorderlinear", WorkedOde.firstorderlinear],
    ["secondorder", WorkedOde.secondorder],
    ["byundeterminedcoefficients", WorkedOde.byundeterminedcoefficients],
    ["byvariationofparameters", WorkedOde.byvariationofparameters],
    ["cauchyEuler", WorkedOde.cauchyEuler],
    ["bylaplacetransform", WorkedOde.bylaplacetransform],
    ["byseries", WorkedOde.byseries],
    ["reduceorder", WorkedOde.reduceorder],
    ["lu", WorkedLinear.lu],
    ["qr", WorkedLinear.qr],
    ["cholesky", WorkedLinear.cholesky],
    ["linsolve", WorkedLinear.linsolve],
    ["svd", WorkedLinear.svd],
    ["svds", WorkedLinear.svds],
    ["diagonalize", WorkedLinear.diagonalize],
    ["anova1", WorkedStatistics.anova1],
    ["linregtest", WorkedStatistics.linregtest],
    ["polyfit", WorkedStatistics.fitHandler("poly", "")],
    ["polyfitc", WorkedStatistics.fitHandler("poly", "c")],
    ["polyfitstat", WorkedStatistics.fitHandler("poly", "stat")],
    ["polyfitband", WorkedStatistics.fitHandler("poly", "band")],
    ["expfit", WorkedStatistics.fitHandler("exp", "")],
    ["expfitc", WorkedStatistics.fitHandler("exp", "c")],
    ["expfitstat", WorkedStatistics.fitHandler("exp", "stat")],
    ["expfitband", WorkedStatistics.fitHandler("exp", "band")],
    ["powerfit", WorkedStatistics.fitHandler("power", "")],
    ["powerfitc", WorkedStatistics.fitHandler("power", "c")],
    ["powerfitstat", WorkedStatistics.fitHandler("power", "stat")],
    ["powerfitband", WorkedStatistics.fitHandler("power", "band")],
    ["logisticfit", WorkedStatistics.fitHandler("logistic", "")],
    ["logisticfitc", WorkedStatistics.fitHandler("logistic", "c")],
    ["logisticfitstat", WorkedStatistics.fitHandler("logistic", "stat")],
    ["logisticfitband", WorkedStatistics.fitHandler("logistic", "band")],
    ["regress", WorkedStatistics.fitHandler("regress", "")],
    ["regressc", WorkedStatistics.fitHandler("regress", "c")],
    ["regressstat", WorkedStatistics.fitHandler("regress", "stat")],
    ["regressband", WorkedStatistics.fitHandler("regress", "band")],
    ["fpdf", WorkedStatistics.fpdf],
    ["fcdf", WorkedStatistics.fcdf],
    ["fquantile", WorkedStatistics.fquantile],
    ["ztest2", WorkedStatistics.ztest2],
    ["ttestpaired", WorkedStatistics.ttestpaired],
    ["covariance", WorkedStatistics.covariance],
    ["skewness", WorkedStatistics.skewness],
    ["kurtosis", WorkedStatistics.kurtosis],
    ["quartile", WorkedStatistics.quartile],
    ["percentile", WorkedStatistics.percentile],
    ["mode", WorkedStatistics.mode],
    ["binomialcdf", WorkedStatistics.binomialcdf],
    ["normalquantile", WorkedStatistics.normalquantile],
    ["bisection", WorkedNumerical.bisection],
    ["brent", WorkedNumerical.brent],
    ["newton", WorkedNumerical.newton],
    ["secant", WorkedNumerical.secant],
    ["broyden", WorkedNumerical.broyden],
    ["neldermead", WorkedNumerical.neldermead],
    ["interpolate", WorkedNumerical.interpolate],
    ["euler", WorkedNumerical.euler],
    ["rungekutta", WorkedNumerical.rungekutta],
    ["binomialquantile", WorkedStatistics.binomialquantile],
    ["studenttpdf", WorkedStatistics.studenttpdf],
    ["studenttcdf", WorkedStatistics.studenttcdf],
    ["studenttquantile", WorkedStatistics.studenttquantile],
    ["chisquarepdf", WorkedStatistics.chisquarepdf],
    ["chisquarecdf", WorkedStatistics.chisquarecdf],
    ["chisquarequantile", WorkedStatistics.chisquarequantile],
    ["frequencytable", WorkedStatistics.frequencytable],
    ["ztest", WorkedStatistics.ztest],
    ["ttest", WorkedStatistics.ttest],
    ["chi2test", WorkedStatistics.chi2test],
    ["poissonpdf", WorkedStatistics.poissonpdf],
    ["poissoncdf", WorkedStatistics.poissoncdf],
    ["poissonquantile", WorkedStatistics.poissonquantile],
    ["ttest2", WorkedStatistics.ttest2],
    ["chi2independence", WorkedStatistics.chi2independence],
    ["richardson", WorkedNumerical.richardson],
    ["adaptive", WorkedNumerical.adaptive],
    ["heun", WorkedNumerical.heun],
    ["cubicspline", WorkedNumerical.cubicspline],
    ["lspline", WorkedNumerical.lspline],
    ["pspline", WorkedNumerical.pspline],
    ["cspline", WorkedNumerical.cspline]
]);
