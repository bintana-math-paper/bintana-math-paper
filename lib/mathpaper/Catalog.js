/*
 * Catalog -- what can be inserted into a formula: functions, units, operators
 * and symbols, each with the source it inserts.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 *
 * A template is linear source in which `■` marks an empty slot: the editor
 * replaces each with a placeholder to type into (`MathEdit.empty()`).  Every
 * function's `example` is evaluated by the test suite, so an entry the engine
 * does not know cannot be offered.  No widgets: the palette, the Insert
 * Function and Insert Unit dialogs read this.
 */
"use strict";

export class Catalog {

    static get Hole() { return "■"; }

    /* The functions, by category: `name`, the `template` inserted, the
     * `signature` shown, a one-line `description` and an `example` with its
     * expected answer. */
    static get functions() {
        const f = (category, name, template, signature, description, example, answer) =>
            ({ category: category, name: name, template: template,
               signature: signature, description: description,
               example: example, answer: answer });
        return [
            f(Locale.Text("Trigonometric"), "sin", "sin(■)", "sin(x)", Locale.Text("Sine of an angle"), "sin(pi/6)", "0.5"),
            f(Locale.Text("Trigonometric"), "cos", "cos(■)", "cos(x)", Locale.Text("Cosine of an angle"), "cos(0)", "1"),
            f(Locale.Text("Trigonometric"), "tan", "tan(■)", "tan(x)", Locale.Text("Tangent of an angle"), "tan(pi/4)", "1"),
            f(Locale.Text("Trigonometric"), "cot", "cot(■)", "cot(x)", Locale.Text("Cotangent"), "cot(pi/4)", "1"),
            f(Locale.Text("Trigonometric"), "sec", "sec(■)", "sec(x)", Locale.Text("Secant, 1/cos(x)"), "sec(0)", "1"),
            f(Locale.Text("Trigonometric"), "csc", "csc(■)", "csc(x)", Locale.Text("Cosecant, 1/sin(x)"), "csc(pi/2)", "1"),
            f(Locale.Text("Trigonometric"), "asin", "asin(■)", "asin(x)", Locale.Text("Inverse sine, in radians"), "asin(0)", "0"),
            f(Locale.Text("Trigonometric"), "acos", "acos(■)", "acos(x)", Locale.Text("Inverse cosine, in radians"), "acos(1)", "0"),
            f(Locale.Text("Trigonometric"), "atan", "atan(■)", "atan(x)", Locale.Text("Inverse tangent, in radians"), "atan(0)", "0"),
            f(Locale.Text("Trigonometric"), "atan2", "atan2(■, ■)", "atan2(y, x)", Locale.Text("Angle of the point (x, y), in radians"), "atan2(0, 1)", "0"),
            f(Locale.Text("Hyperbolic"), "sinh", "sinh(■)", "sinh(x)", Locale.Text("Hyperbolic sine"), "sinh(0)", "0"),
            f(Locale.Text("Hyperbolic"), "cosh", "cosh(■)", "cosh(x)", Locale.Text("Hyperbolic cosine"), "cosh(0)", "1"),
            f(Locale.Text("Hyperbolic"), "tanh", "tanh(■)", "tanh(x)", Locale.Text("Hyperbolic tangent"), "tanh(0)", "0"),
            f(Locale.Text("Hyperbolic"), "asinh", "asinh(■)", "asinh(x)", Locale.Text("Inverse hyperbolic sine"), "asinh(0)", "0"),
            f(Locale.Text("Hyperbolic"), "acosh", "acosh(■)", "acosh(x)", Locale.Text("Inverse hyperbolic cosine"), "acosh(1)", "0"),
            f(Locale.Text("Hyperbolic"), "atanh", "atanh(■)", "atanh(x)", Locale.Text("Inverse hyperbolic tangent"), "atanh(0)", "0"),
            f(Locale.Text("Logarithms"), "ln", "ln(■)", "ln(x)", Locale.Text("Natural logarithm"), "ln(e)", "1"),
            f(Locale.Text("Logarithms"), "log", "log(■, ■)", "log(x, base)", Locale.Text("Logarithm in a base"), "log(8, 2)", "3"),
            f(Locale.Text("Logarithms"), "log10", "log10(■)", "log10(x)", Locale.Text("Common logarithm"), "log10(1000)", "3"),
            f(Locale.Text("Logarithms"), "log2", "log2(■)", "log2(x)", Locale.Text("Binary logarithm"), "log2(8)", "3"),
            f(Locale.Text("Logarithms"), "exp", "exp(■)", "exp(x)", Locale.Text("e to the power x"), "exp(0)", "1"),
            f(Locale.Text("Roots and powers"), "sqrt", "sqrt(■)", "sqrt(x)", Locale.Text("Square root"), "sqrt(16)", "4"),
            f(Locale.Text("Roots and powers"), "cbrt", "cbrt(■)", "cbrt(x)", Locale.Text("Cube root"), "cbrt(27)", "3"),
            f(Locale.Text("Roots and powers"), "root", "root(■, ■)", "root(x, n)", Locale.Text("n-th root"), "root(16, 4)", "2"),
            f(Locale.Text("Roots and powers"), "hypot", "hypot(■, ■)", "hypot(a, b)", Locale.Text("√(a² + b²)"), "hypot(3, 4)", "5"),
            f(Locale.Text("Rounding"), "abs", "abs(■)", "abs(x)", Locale.Text("Absolute value"), "abs(-3)", "3"),
            f(Locale.Text("Rounding"), "sgn", "sgn(■)", "sgn(x)", Locale.Text("Sign: −1, 0 or 1"), "sgn(-3)", "−1"),
            f(Locale.Text("Rounding"), "floor", "floor(■)", "floor(x)", Locale.Text("Largest integer not above x"), "floor(2.7)", "2"),
            f(Locale.Text("Rounding"), "ceil", "ceil(■)", "ceil(x)", Locale.Text("Smallest integer not below x"), "ceil(2.1)", "3"),
            f(Locale.Text("Rounding"), "round", "round(■)", "round(x)", Locale.Text("Nearest integer"), "round(2.4)", "2"),
            f(Locale.Text("Rounding"), "trunc", "trunc(■)", "trunc(x)", Locale.Text("Integer part, toward zero"), "trunc(-2.7)", "−2"),
            f(Locale.Text("Rounding"), "frac", "frac(■)", "frac(x)", Locale.Text("Fractional part"), "frac(2.75)", "0.75"),
            f(Locale.Text("Number theory"), "mod", "mod(■, ■)", "mod(a, n)", Locale.Text("Remainder, with the sign of n"), "mod(7, 3)", "1"),
            f(Locale.Text("Number theory"), "rem", "rem(■, ■)", "rem(a, n)", Locale.Text("Remainder, with the sign of a"), "rem(-7, 3)", "−1"),
            f(Locale.Text("Number theory"), "gcd", "gcd(■, ■)", "gcd(a, b)", Locale.Text("Greatest common divisor"), "gcd(12, 18)", "6"),
            f(Locale.Text("Number theory"), "lcm", "lcm(■, ■)", "lcm(a, b)", Locale.Text("Least common multiple"), "lcm(4, 6)", "12"),
            f(Locale.Text("Number theory"), "factorial", "factorial(■)", "factorial(n)", Locale.Text("n!"), "factorial(5)", "120"),
            f(Locale.Text("Number theory"), "binomial", "binomial(■, ■)", "binomial(n, k)", Locale.Text("Binomial coefficient"), "binomial(5, 2)", "10"),
            f(Locale.Text("Symbolic"), "factor", "factor(■)", "factor(expr)", Locale.Text("Factors a polynomial or an integer"), "factor(x^2 - 1)", "(x − 1) ⋅ (x + 1)"),
            f(Locale.Text("Symbolic"), "simplify", "simplify(■)", "simplify(expr)", Locale.Text("Simplifies an expression"), "simplify((x^2 - 1)/(x - 1))", "x + 1"),
            f(Locale.Text("Symbolic"), "expand", "expand(■)", "expand(expr)", Locale.Text("Expands a product or a power"), "expand((x + 1)^2)", "x² + 2x + 1"),
            f(Locale.Text("Symbolic"), "commondenominator", "commondenominator(■)", "commondenominator(expr)", Locale.Text("Writes a sum of fractions over one denominator"), "commondenominator(1/x + 1/y)", "(x + y) ∕ (x ⋅ y)"),
            f(Locale.Text("Special"), "gamma", "gamma(■)", "gamma(x)", Locale.Text("Gamma function"), "gamma(5)", "24"),
            f(Locale.Text("Special"), "erf", "erf(■)", "erf(x)", Locale.Text("Error function"), "erf(0)", "0"),
            f(Locale.Text("Special"), "erfc", "erfc(■)", "erfc(x)", Locale.Text("Complementary error function, 1 − erf(x)"), "erfc(0)", "1"),
            f(Locale.Text("Special"), "beta", "beta(■, ■)", "beta(a, b)", Locale.Text("Beta function, Γ(a)Γ(b)/Γ(a + b)"), "beta(2, 3)", "0.08333333333"),
            f(Locale.Text("Special"), "lambertw", "lambertw(■)", "lambertw(x)", Locale.Text("Lambert W, the w with w e^w = x; lambertw(x, −1) the other real branch"), "lambertw(1)", "0.5671432904"),
            f(Locale.Text("Special"), "zeta", "zeta(■)", "zeta(s)", Locale.Text("Riemann zeta function"), "zeta(2)", "1.644934067"),
            f(Locale.Text("Special"), "besselj", "besselj(■, ■)", "besselj(n, x)", Locale.Text("Bessel function of the first kind, whole order n"), "besselj(0, 1)", "0.7651976866"),
            f(Locale.Text("Statistics"), "min", "min(■, ■)", "min(a, b, …)", Locale.Text("Smallest value"), "min(1.5, 2)", "1.5"),
            f(Locale.Text("Statistics"), "max", "max(■, ■)", "max(a, b, …)", Locale.Text("Largest value"), "max(1.5, 2)", "2"),
            f(Locale.Text("Statistics"), "mean", "mean(■)", "mean(v)", Locale.Text("Arithmetic mean of a vector"), "mean([1, 2, 3])", "2"),
            f(Locale.Text("Statistics"), "median", "median(■)", "median(v)", Locale.Text("Median of a vector"), "median([3, 1, 2])", "2"),
            f(Locale.Text("Statistics"), "stdev", "stdev(■)", "stdev(v)", Locale.Text("Sample standard deviation"), "stdev([1, 2, 3])", "1"),
            f(Locale.Text("Statistics"), "var", "var(■)", "var(v)", Locale.Text("Sample variance"), "var([1, 2, 3])", "1"),
            f(Locale.Text("Complex"), "re", "re(■)", "re(z)", Locale.Text("Real part"), "re(3+4i)", "3"),
            f(Locale.Text("Complex"), "im", "im(■)", "im(z)", Locale.Text("Imaginary part"), "im(3+4i)", "4"),
            f(Locale.Text("Complex"), "arg", "arg(■)", "arg(z)", Locale.Text("Argument, in radians"), "arg(1)", "0"),
            f(Locale.Text("Complex"), "conj", "conj(■)", "conj(z)", Locale.Text("Complex conjugate"), "conj(3+4i)", "3 − 4i"),
            f(Locale.Text("Vectors and matrices"), "det", "det(■)", "det(M)", Locale.Text("Determinant"), "det([1, 2; 3, 4])", "−2"),
            f(Locale.Text("Vectors and matrices"), "inverse", "inverse(■)", "inverse(M)", Locale.Text("Inverse matrix"), "inverse([2, 0; 0, 4])", "[0.5  0; 0  0.25]"),
            f(Locale.Text("Vectors and matrices"), "transpose", "transpose(■)", "transpose(M)", Locale.Text("Transpose"), "transpose([1, 2; 3, 4])", "[1  3; 2  4]"),
            f(Locale.Text("Vectors and matrices"), "identity", "identity(■)", "identity(n)", Locale.Text("n×n identity matrix"), "identity(2)", "[1  0; 0  1]"),
            f(Locale.Text("Vectors and matrices"), "rows", "rows(■)", "rows(M)", Locale.Text("Number of rows"), "rows([1, 2; 3, 4])", "2"),
            f(Locale.Text("Vectors and matrices"), "columns", "columns(■)", "columns(M)", Locale.Text("Number of columns"), "columns([1, 2; 3, 4])", "2"),
            f(Locale.Text("Vectors and matrices"), "dimension", "dimension(■)", "dimension(v)", Locale.Text("Number of elements of a vector"), "dimension([1, 2, 3])", "3"),
            f(Locale.Text("Vectors and matrices"), "dot", "dot(■, ■)", "dot(u, v)", Locale.Text("Dot product"), "dot([1, 2], [3, 4])", "11"),
            f(Locale.Text("Vectors and matrices"), "cross", "cross(■, ■)", "cross(u, v)", Locale.Text("Cross product of 3-vectors"), "cross([1, 0, 0], [0, 1, 0])", "[0  0  1]"),
            f(Locale.Text("Vectors and matrices"), "norm", "norm(■)", "norm(v)", Locale.Text("Euclidean length"), "norm([3, 4])", "5"),
            f(Locale.Text("Calculus"), "diff", "diff(■, ■)", "diff(f, x)", Locale.Text("Derivative"), "diff(x^3, x)", "3x²"),
            f(Locale.Text("Calculus"), "integrate", "integrate(■, ■, ■, ■)", "integrate(f, a, b, x)", Locale.Text("Definite integral"), "integrate(x^2, 0, 1, x)", null),
            f(Locale.Text("Calculus"), "antiderivative", "integrate(■, ■)", "integrate(f, x)", Locale.Text("Antiderivative, with its constant C"), "integrate(x^2, x)", "x³ ∕ 3 + C"),
            f(Locale.Text("Calculus"), "derivative at a point", "diff(■, ■, ■, ■)", "diff(f, x, n, a)", Locale.Text("n-th derivative of f at x = a"), "diff(x^3, x, 2, 1)", "6"),
            f(Locale.Text("Calculus"), "implicitdiff", "implicitdiff(■ = ■, ■, ■)", "implicitdiff(equation, x, y)", Locale.Text("dy/dx of an implicit equation, with y a function of x"), "implicitdiff(x^2 + y^2 = 25, x, y)", null),
            f(Locale.Text("Calculus"), "limit", "limit(■, ■, ■)", "limit(f, a, x)", Locale.Text("Limit of f as x → a"), "limit(sin(x)/x, 0, x)", "1"),
            f(Locale.Text("Calculus"), "taylor", "taylor(■, ■, ■, ■)", "taylor(f, [x, y], [a, b], n)", Locale.Text("Taylor polynomial of degree n at the point; one variable: taylor(f, x, a, n)"), "taylor(e^x, x, 0, 3)", "1 + x + (1 ∕ 2) ⋅ x² + (1 ∕ 6) ⋅ x³"),
            f(Locale.Text("Calculus"), "dsolve", "dsolve(■, ■, ■)", "dsolve(equation, y0, x0)", Locale.Text("ODE solved in closed form, with y(x0) = y0 (the value first); order n takes [y(x0), y'(x0), …]; without values, the general solution in C1, C2, …"), "dsolve(diff(y, x) = 2x, 4, 1)", "3 + x²"),
            f(Locale.Text("Calculus"), "diffeq", "diffeq(■, ■)", "diffeq(family, C)", Locale.Text("The differential equation of a family of curves in x and y, its constant eliminated"), "diffeq(y = C*e^x, C)", "diff(y, x) = y"),
            f(Locale.Text("Calculus"), "orthogonal", "orthogonal(■, ■)", "orthogonal(family, C)", Locale.Text("The orthogonal trajectories of a family of curves, solved"), "orthogonal(y = C*e^x, C)", "C1 = y² ∕ 2 + x"),
            f(Locale.Text("Calculus"), "dsolve system", "dsolve([■; ■], ■, ■)", "dsolve([eq1; eq2], [x0, y0], t0)", Locale.Text("Linear first-order ODE system with constant coefficients; the answer is a column, in the order the derivatives first appear"), "dsolve([diff(x, t) = -y; diff(y, t) = x], [1, 0], 0)", "[cos(t); sin(t)]"),
            f(Locale.Text("Differential equations"), "separable", "separable(diff(y, x) = ■)", "separable(equation, values, x0)", Locale.Text("Solve a separable first-order equation by separating the variables"), "separable(diff(y, x) = x*y)", "C1 ⋅ e^(x²"),
            f(Locale.Text("Differential equations"), "firstorderlinear", "firstorderlinear(diff(y, x) + ■ = ■)", "firstorderlinear(equation, values, x0)", Locale.Text("Solve a first-order linear equation with an integrating factor"), "firstorderlinear(diff(y, x) + y = e^x)", "e^(−x)"),
            f(Locale.Text("Differential equations"), "secondorder", "secondorder(diff(y, x, 2) + ■ = 0)", "secondorder(equation, values, x0)", Locale.Text("Solve a homogeneous constant-coefficient second-order equation"), "secondorder(diff(y, x, 2) + y = 0)", "C1 ⋅ cos(x)"),
            f(Locale.Text("Differential equations"), "byundeterminedcoefficients", "byundeterminedcoefficients(diff(y, x, 2) + ■ = ■)", "byundeterminedcoefficients(equation, values, x0)", Locale.Text("Solve by undetermined coefficients: homogeneous part plus a trial particular solution"), "byundeterminedcoefficients(diff(y, x, 2) - 3diff(y, x) + 2y = x)", "(2x + 3) ∕ 4"),
            f(Locale.Text("Differential equations"), "byvariationofparameters", "byvariationofparameters(diff(y, x, 2) + ■ = ■)", "byvariationofparameters(equation, values, x0)", Locale.Text("Solve by variation of parameters using the Wronskian"), "byvariationofparameters(diff(y, x, 2) + y = x^2)", "x² − 2"),
            f(Locale.Text("Differential equations"), "cauchyEuler", "cauchyEuler(x^2*diff(y, x, 2) + ■ = 0)", "cauchyEuler(equation, values, x0)", Locale.Text("Solve a Cauchy-Euler equation with x = e^t"), "cauchyEuler(x^2*diff(y, x, 2) + x*diff(y, x) - y = 0)", "C1 ⋅ x + C2 ∕ x"),
            f(Locale.Text("Differential equations"), "bylaplacetransform", "bylaplacetransform(diff(y, x, 2) + ■ = 0, [■, ■])", "bylaplacetransform(equation, [y0, y1, ...], 0)", Locale.Text("Solve an initial value problem with the Laplace transform"), "bylaplacetransform(diff(y, x, 2) + y = 0, [1, 0])", "cos(x)"),
            f(Locale.Text("Differential equations"), "byseries", "byseries(diff(y, x) = ■, ■, ■)", "byseries(equation, [y0, ...], x0, n) or byseries(equation, [y0, ...], n)", Locale.Text("Solve by a power series and return the polynomial of degree n"), "byseries(diff(y, x) = y, 1, 4)", "x⁴ + 4x³"),
            f(Locale.Text("Differential equations"), "reduceorder", "reduceorder(diff(y, x, 2) - y = 0, ■)", "reduceorder(equation, y1)", Locale.Text("Second solution from one known solution, by reduction of order"), "reduceorder(diff(y, x, 2) - y = 0, e^x)", "C1 ⋅ e^x + C2 ⋅ e^(−x)"),
            f(Locale.Text("Vector calculus"), "grad", "grad(■, ■)", "grad(f, [x, y, z])", Locale.Text("Gradient"), "grad(x^2*y, [x, y])", "[2x ⋅ y  x²]"),
            f(Locale.Text("Vector calculus"), "dirderiv", "dirderiv(■, [x, y], [a, b], [u, v])", "dirderiv(f, [x, y], [a, b], v); v is normalized", Locale.Text("Directional derivative of f at P along v"), "dirderiv(x^2 + y^2, [x, y], [1, 2], [3, 4])", "4.4"),
            f(Locale.Text("Vector calculus"), "dirderivto", "dirderivto(■, [x, y], [a, b], [c, d])", "dirderivto(f, [x, y], P, Q); from P toward Q", Locale.Text("Directional derivative of f at P toward Q"), "dirderivto(x^2 + y^2, [x, y], [1, 2], [4, 6])", "4.4"),
            f(Locale.Text("Vector calculus"), "tangentplane", "tangentplane(■, [x, y], [a, b])", "tangentplane(f, [x, y], [a, b]) or tangentplane(F = c, [x, y, z], [a, b, c])", Locale.Text("Tangent plane at a point: z = f(x, y), or F(x, y, z) = c"), "tangentplane(x^2 + y^2, [x, y], [1, 2])", "z = 2x + 4y − 5"),
            f(Locale.Text("Vector calculus"), "linearize", "linearize(■, [x, y], [a, b])", "linearize(f, [vars], P)", Locale.Text("Linear approximation at a point"), "linearize(x^2 + y^2, [x, y], [1, 2])", "2x + 4y − 5"),
            f(Locale.Text("Vector calculus"), "chainrule", "chainrule(■, [x = t^2, y = e^t], t)", "chainrule(w, [x = ..., y = ...], t)", Locale.Text("Multivariable chain rule"), "chainrule(x*y, [x = t, y = t], t)", "2t"),
            f(Locale.Text("Vector calculus"), "changevars", "changevars(■, [x = u + v, y = u - v], [u, v])", "changevars(f, [x = ..., y = ...], [u, v])", Locale.Text("Change of variables: Jacobian and transformed integrand"), "changevars(x*y, [x = u + v, y = u - v], [u, v])", "2u²"),
            f(Locale.Text("Vector calculus"), "secondderivtest", "secondderivtest(■, [x, y], [a, b])", "secondderivtest(f, [x, y], P)", Locale.Text("Second derivative test at a critical point"), "secondderivtest(x^2 + y^2, [0, 0])", "local minimum"),
            f(Locale.Text("Vector calculus"), "tripleproduct", "tripleproduct(■, ■, ■)", "tripleproduct(u, v, w)", Locale.Text("Triple scalar product u.(v x w)"), "tripleproduct([1, 0, 0], [0, 1, 0], [0, 0, 1])", "1"),
            f(Locale.Text("Vector calculus"), "multiintegrate", "multiintegrate(■, [x, a, b], [y, c, d])", "multiintegrate(f, [x, a, b], [y, c, d], ..., polar | cylindrical | spherical)", Locale.Text("Iterated multiple integral, in Cartesian, polar, cylindrical or spherical coordinates"), "multiintegrate(x*y, [x, 0, 1], [y, 0, x])", "0.125"),
            f(Locale.Text("Vector calculus"), "averagevalue", "averagevalue(■, [x, a, b], [y, c, d])", "averagevalue(f, [x, a, b], [y, c, d], ...)", Locale.Text("Average value of a function over a region"), "averagevalue(x*y, [x, 0, 1], [y, 0, 2])", "0.5"),
            f(Locale.Text("Vector calculus"), "centerofmass", "centerofmass(■, [x, a, b], [y, c, d])", "centerofmass(density, [x, a, b], [y, c, d], ...)", Locale.Text("Center of mass of a region"), "centerofmass(1, [x, 0, 1], [y, 0, 1])", "0.5"),
            f(Locale.Text("Vector calculus"), "surfacearea", "surfacearea(■, [x, a, b], [y, c, d])", "surfacearea(f, [x, a, b], [y, c, d])", Locale.Text("Area of the surface z = f(x, y) over a region"), "surfacearea(1, [x, 0, 1], [y, 0, 1])", "1"),
            f(Locale.Text("Vector calculus"), "errorprop", "errorprop(■, [x, y], [a, b], [e1, e2])", "errorprop(f, [vars], P, E)", Locale.Text("Worst-case error propagation: absolute, relative and percent"), "errorprop(x*y, [x, y], [10, 20], [0.1, 0.2])", "4"),
            f(Locale.Text("Vector calculus"), "lagrange", "lagrange(■, ■ = ■)", "lagrange(f, constraint, [vars])", Locale.Text("Lagrange multipliers: candidate points"), "lagrange(x*y, x + y = 4)", "2"),
            f(Locale.Text("Vector calculus"), "relatedrates", "relatedrates(■ = ■, [x = a, y = b], [diff(x, t) = u, diff(y, t) = v], x)", "relatedrates(relation, [values], [rates], find)", Locale.Text("Related rates: the unknown rate"), "relatedrates(A = b*h, [b = 2, h = 3], [diff(b, t) = 1, diff(h, t) = 0], A)", "3"),
            f(Locale.Text("Vector calculus"), "line", "line(■, ■)", "line(P, Q)", Locale.Text("Line through two points: [point; direction]"), "line([1, 2], [4, 6])", "3  4"),
            f(Locale.Text("Vector calculus"), "linedir", "linedir(■, ■)", "linedir(P, v)", Locale.Text("Line through a point with a direction: [point; direction]"), "linedir([1, 2, 3], [1, 0, 0])", "1  0  0"),
            f(Locale.Text("Vector calculus"), "plane", "plane(■, ■, ■)", "plane(P, Q, R)", Locale.Text("Plane through three points: [point; normal]"), "plane([0, 0, 0], [1, 0, 0], [0, 1, 0])", "0  0  1"),
            f(Locale.Text("Vector calculus"), "planen", "planen(■, ■)", "planen(P, n)", Locale.Text("Plane through a point with a normal: [point; normal]"), "planen([1, 2, 3], [1, 1, 1])", "1  1  1"),
            f(Locale.Text("Vector calculus"), "lineeq", "lineeq(■, ■)", "lineeq(P, Q)", Locale.Text("Line equation through two points in the plane"), "lineeq([1, 2], [4, 6])", "3y"),
            f(Locale.Text("Vector calculus"), "lineeqd", "lineeqd(■, ■)", "lineeqd(P, v)", Locale.Text("Line equation through a point in the plane"), "lineeqd([1, 2], [1, 0])", "y = 2"),
            f(Locale.Text("Vector calculus"), "planeeq", "planeeq(■, ■, ■)", "planeeq(P, Q, R) or planeeq(P, n)", Locale.Text("Plane equation from points or point and normal"), "planeeq([0, 0, 0], [1, 0, 0], [0, 1, 0])", "z = 0"),
            f(Locale.Text("Vector calculus"), "distpointline", "distpointline(■, ■)", "distpointline(P, L)", Locale.Text("Distance from a point to a line"), "distpointline([0, 0], line([1, 0], [1, 1]))", "1"),
            f(Locale.Text("Vector calculus"), "distpointplane", "distpointplane(■, ■)", "distpointplane(P, plane)", Locale.Text("Distance from a point to a plane"), "distpointplane([1, 1, 1], planen([0, 0, 0], [1, 0, 0]))", "1"),
            f(Locale.Text("Vector calculus"), "distlines", "distlines(■, ■)", "distlines(L1, L2)", Locale.Text("Distance between two lines in space"), "distlines(linedir([0, 0, 0], [1, 0, 0]), linedir([0, 2, 0], [1, 0, 0]))", "2"),
            f(Locale.Text("Vector calculus"), "projectpointline", "projectpointline(■, ■)", "projectpointline(P, L)", Locale.Text("Projection of a point on a line"), "projectpointline([1, 2], line([0, 0], [1, 1]))", "3 ∕ 2"),
            f(Locale.Text("Vector calculus"), "projectpointplane", "projectpointplane(■, ■)", "projectpointplane(P, plane)", Locale.Text("Projection of a point on a plane"), "projectpointplane([1, 1, 1], planen([0, 0, 0], [1, 0, 0]))", "0  1  1"),
            f(Locale.Text("Vector calculus"), "intersectlineplane", "intersectlineplane(■, ■)", "intersectlineplane(L, plane)", Locale.Text("Intersection of a line and a plane"), "intersectlineplane(linedir([0, 0, 1], [0, 0, 1]), planen([0, 0, 0], [0, 0, 1]))", "0  0  0"),
            f(Locale.Text("Precalculus"), "midpoint", "midpoint(■, ■)", "midpoint(P, Q)", Locale.Text("Midpoint of two points"), "midpoint([1, 2], [3, 4])", "2  3"),
            f(Locale.Text("Precalculus"), "slope", "slope(■, ■)", "slope(P, Q)", Locale.Text("Slope of the line through two points"), "slope([1, 2], [3, 4])", "1"),
            f(Locale.Text("Precalculus"), "distance", "distance(■, ■)", "distance(P, Q)", Locale.Text("Distance between two points"), "distance([0, 0], [3, 4])", "5"),
            f(Locale.Text("Precalculus"), "completesquare", "completesquare(■, x)", "completesquare(expr, x)", Locale.Text("Complete the square of a quadratic"), "completesquare(x^2 + 4x + 1, x)", "(x + 2)² − 3"),
            f(Locale.Text("Algebra"), "partialfractions", "partialfractions(■, x)", "partialfractions(expr, x)", Locale.Text("Partial fraction decomposition"), "partialfractions((x + 1)/(x^2 - 1), x)", "1 ∕ (x − 1)"),
            f(Locale.Text("Algebra"), "trigexpand", "trigexpand(■)", "trigexpand(expr)", Locale.Text("Expand trigonometric functions of sums and products"), "trigexpand(cos(x + y))", "cos(x) ⋅ cos(y)"),
            f(Locale.Text("Vectors and matrices"), "rref", "rref(■)", "rref(M)", Locale.Text("Reduced row echelon form"), "rref([1, 2; 3, 4])", "1  0"),
            f(Locale.Text("Vectors and matrices"), "rank", "rank(■)", "rank(M)", Locale.Text("Rank of a matrix"), "rank([1, 2; 3, 4])", "2"),
            f(Locale.Text("Vectors and matrices"), "trace", "trace(■)", "trace(M)", Locale.Text("Trace of a square matrix"), "trace([1, 2; 3, 4])", "5"),
            f(Locale.Text("Vectors and matrices"), "nullspace", "nullspace(■)", "nullspace(M)", Locale.Text("Basis of the null space of a matrix"), "nullspace([1, 2; 2, 4])", "2  −1"),
            f(Locale.Text("Vectors and matrices"), "eigenvalues", "eigenvalues(■)", "eigenvalues(M)", Locale.Text("Eigenvalues of a square matrix"), "eigenvalues([1, 2; 3, 4])", "√(33)"),
            f(Locale.Text("Vectors and matrices"), "characteristicpoly", "characteristicpoly(■, lambda)", "characteristicpoly(M, lambda)", Locale.Text("Characteristic polynomial det(M − λ I)"), "characteristicpoly([1, 2; 3, 4], lambda)", "lambda²"),
            f(Locale.Text("Vectors and matrices"), "eigenvectors", "eigenvectors(■)", "eigenvectors(M)", Locale.Text("Eigenvectors of a square matrix, one per row"), "eigenvectors([2, 1; 0, 3])", "1  1"),
            f(Locale.Text("Vectors and matrices"), "gramschmidt", "gramschmidt(■)", "gramschmidt(M)", Locale.Text("Orthonormal basis from the rows of M"), "gramschmidt([1, 0; 1, 1])", "1  0"),
            f(Locale.Text("Vectors and matrices"), "columnspace", "columnspace(■)", "columnspace(M)", Locale.Text("Basis of the column space of a matrix"), "columnspace([1, 2; 2, 4])", "1  2"),
            f(Locale.Text("Vectors and matrices"), "rowspace", "rowspace(■)", "rowspace(M)", Locale.Text("Basis of the row space of a matrix"), "rowspace([1, 2; 2, 4])", "1  2"),
            f(Locale.Text("Vectors and matrices"), "lu", "lu(■)", "lu(M)", Locale.Text("LU factorization as the nested vector [P, L, U] with P A = L U"), "lu([2, 1; 4, 3])", "1  0"),
            f(Locale.Text("Vectors and matrices"), "qr", "qr(■)", "qr(M)", Locale.Text("Thin QR factorization as the nested vector [Q, R] with A = Q R"), "qr([1, 1; 1, 0])", "√(2)"),
            f(Locale.Text("Vectors and matrices"), "cholesky", "cholesky(■)", "cholesky(M)", Locale.Text("Cholesky factorization A = L L^T for a symmetric positive definite matrix"), "cholesky([4, 2; 2, 3])", "√(2)"),
            f(Locale.Text("Vectors and matrices"), "svd", "svd(■)", "svd(M)", Locale.Text("Singular value decomposition M = U S Vᵀ; the answer is [U, S, V]"), "svd([3, 0; 4, 5])", null),
            f(Locale.Text("Vectors and matrices"), "svds", "svds(■)", "svds(M)", Locale.Text("Singular values, largest first"), "svds([3, 0; 4, 5])", "6.708203932"),
            f(Locale.Text("Vectors and matrices"), "linsolve", "linsolve(■, ■)", "linsolve(A, b)", Locale.Text("Solve a linear system A x = b with a unique solution"), "linsolve([1, 1; 1, -1], [3, 1])", "2  1"),
            f(Locale.Text("Vectors and matrices"), "diagonalize", "diagonalize(■)", "diagonalize(M)", Locale.Text("Diagonalization [P, D] with A = P D P^-1"), "diagonalize([2, 1; 0, 3])", "3  0"),
            f(Locale.Text("Vector calculus"), "unit", "unit(■)", "unit(v)", Locale.Text("Unit vector in the direction of v"), "unit([3, 4])", "3 ∕ 5"),
            f(Locale.Text("Vector calculus"), "proj", "proj(■, ■)", "proj(u, v)", Locale.Text("Vector projection of u on v"), "proj([1, 2], [3, 4])", "33 ∕ 25"),
            f(Locale.Text("Vector calculus"), "angle", "angle(■, ■)", "angle(u, v)", Locale.Text("Angle between two vectors, in radians"), "angle([1, 0], [0, 1])", "1.570796327"),
            f(Locale.Text("Statistics"), "correlation", "correlation(■, ■)", "correlation(x, y)", Locale.Text("Pearson correlation of two data lists"), "correlation([1, 2, 3], [2, 4, 6])", "1"),
            f(Locale.Text("Statistics"), "normalpdf", "normalpdf(■)", "normalpdf(x) or normalpdf(x, mu, sigma)", Locale.Text("Normal probability density"), "normalpdf(0)", "0.3989422804"),
            f(Locale.Text("Statistics"), "normalcdf", "normalcdf(■)", "normalcdf(x) or normalcdf(x, mu, sigma)", Locale.Text("Normal cumulative probability"), "normalcdf(0)", "0.5"),
            f(Locale.Text("Statistics"), "binomialpdf", "binomialpdf(■, ■, ■)", "binomialpdf(k, n, p)", Locale.Text("Binomial probability of exactly k successes"), "binomialpdf(2, 5, 0.3)", "0.3087"),
            f(Locale.Text("Statistics"), "covariance", "covariance(■, ■, sample)", "covariance(x, y, sample) or covariance(x, y, population)", Locale.Text("Sample or population covariance of two data lists"), "covariance([1, 2, 3], [2, 4, 6])", "2"),
            f(Locale.Text("Statistics"), "skewness", "skewness(■)", "skewness(data)", Locale.Text("Population skewness of a data list"), "skewness([1, 2, 3])", "0"),
            f(Locale.Text("Statistics"), "kurtosis", "kurtosis(■)", "kurtosis(data)", Locale.Text("Excess population kurtosis of a data list"), "kurtosis([1, 2, 3])", "−1.5"),
            f(Locale.Text("Statistics"), "quartile", "quartile(■, ■)", "quartile(data, 1), quartile(data, 2) or quartile(data, 3)", Locale.Text("Quartile Q1, Q2 or Q3 by linear interpolation"), "quartile([1, 2, 3, 4], 1)", "1.75"),
            f(Locale.Text("Statistics"), "percentile", "percentile(■, ■)", "percentile(data, p)", Locale.Text("Percentile from 0 to 100 by linear interpolation"), "percentile([1, 2, 3, 4], 25)", "1.75"),
            f(Locale.Text("Statistics"), "mode", "mode(■)", "mode(data)", Locale.Text("Most frequent value or values of a data list"), "mode([1, 2, 2, 3])", "2"),
            f(Locale.Text("Statistics"), "normalquantile", "normalquantile(■)", "normalquantile(p) or normalquantile(p, mu, sigma)", Locale.Text("Normal quantile: x with P(X <= x) = p"), "normalquantile(0.975)", "1.959963985"),
            f(Locale.Text("Statistics"), "binomialcdf", "binomialcdf(■, ■, ■)", "binomialcdf(k, n, p)", Locale.Text("Binomial cumulative probability P(X <= k)"), "binomialcdf(2, 5, 0.3)", "0.83692"),
            f(Locale.Text("Statistics"), "binomialquantile", "binomialquantile(■, ■, ■)", "binomialquantile(prob, n, p)", Locale.Text("Smallest k with binomial cumulative probability at least prob"), "binomialquantile(0.5, 5, 0.3)", "1"),
            f(Locale.Text("Statistics"), "studenttpdf", "studenttpdf(■, ■)", "studenttpdf(x, df)", Locale.Text("Student t probability density"), "studenttpdf(0, 5)", "0.3796066898"),
            f(Locale.Text("Statistics"), "studenttcdf", "studenttcdf(■, ■)", "studenttcdf(x, df)", Locale.Text("Student t cumulative probability"), "studenttcdf(2, 5)", "0.9490302606"),
            f(Locale.Text("Statistics"), "studenttquantile", "studenttquantile(■, ■)", "studenttquantile(p, df)", Locale.Text("Student t quantile: x with F(x) = p"), "studenttquantile(0.975, 5)", "2.570581836"),
            f(Locale.Text("Statistics"), "chisquarepdf", "chisquarepdf(■, ■)", "chisquarepdf(x, df)", Locale.Text("Chi-square probability density"), "chisquarepdf(2, 4)", "0.1839397206"),
            f(Locale.Text("Statistics"), "chisquarecdf", "chisquarecdf(■, ■)", "chisquarecdf(x, df)", Locale.Text("Chi-square cumulative probability"), "chisquarecdf(2, 4)", "0.2642411177"),
            f(Locale.Text("Statistics"), "chisquarequantile", "chisquarequantile(■, ■)", "chisquarequantile(p, df)", Locale.Text("Chi-square quantile: x with F(x) = p"), "chisquarequantile(0.95, 4)", "9.487729037"),
            f(Locale.Text("Statistics"), "frequencytable", "frequencytable(■)", "frequencytable(data)", Locale.Text("Frequency table: value, count and relative frequency"), "frequencytable([1, 2, 2, 3])", "1 ∕ 2"),
            f(Locale.Text("Statistics"), "ztest", "ztest(■, ■, ■)", "ztest(data, mu0, sigma, two)", Locale.Text("One-sample z-test; the answer is [z, p-value]"), "ztest([1, 2, 3], 2, 1)", "0  1"),
            f(Locale.Text("Statistics"), "ttest", "ttest(■, ■)", "ttest(data, mu0, two)", Locale.Text("One-sample t-test; the answer is [t, p-value]"), "ttest([1, 2, 3], 2)", "0  1"),
            f(Locale.Text("Statistics"), "chi2test", "chi2test(■, ■)", "chi2test(observed, expected)", Locale.Text("Chi-square goodness-of-fit test; the answer is [chi-square, p-value]"), "chi2test([10, 20], [15, 15])", "0.06788915486"),
            f(Locale.Text("Statistics"), "poissonpdf", "poissonpdf(■, ■)", "poissonpdf(k, lambda)", Locale.Text("Poisson probability of exactly k events"), "poissonpdf(2, 3)", "0.2240418077"),
            f(Locale.Text("Statistics"), "poissoncdf", "poissoncdf(■, ■)", "poissoncdf(k, lambda)", Locale.Text("Poisson cumulative probability P(X <= k)"), "poissoncdf(2, 3)", "0.4231900811"),
            f(Locale.Text("Statistics"), "poissonquantile", "poissonquantile(■, ■)", "poissonquantile(prob, lambda)", Locale.Text("Smallest k with Poisson cumulative probability at least prob"), "poissonquantile(0.5, 3)", "3"),
            f(Locale.Text("Statistics"), "ttest2", "ttest2(■, ■)", "ttest2(a, b, two)", Locale.Text("Two-sample Welch t-test; the answer is [t, p-value]"), "ttest2([1, 2, 3], [2, 3, 4])", "−1.224744871"),
            f(Locale.Text("Statistics"), "chi2independence", "chi2independence(■)", "chi2independence(observed)", Locale.Text("Chi-square independence test for a table; the answer is [chi-square, p-value]"), "chi2independence([10, 20; 30, 40])", "0.3729984836"),
            f(Locale.Text("Statistics"), "anova1", "anova1(■, ■, ■)", "anova1(group1, group2, ...)", Locale.Text("One-way ANOVA; the answer is [F, p-value]"), "anova1([1, 2, 3], [2, 3, 4], [4, 5, 6])", "7"),
            f(Locale.Text("Statistics"), "linregtest", "linregtest(■, ■)", "linregtest(x, y)", Locale.Text("Linear regression inference; the answer is [slope, intercept, t, p-value]"), "linregtest([1, 2, 3, 4], [2, 4, 5, 9])", "2.2"),
            f(Locale.Text("Statistics"), "fpdf", "fpdf(■, ■, ■)", "fpdf(x, d1, d2)", Locale.Text("F probability density"), "fpdf(1, 4, 6)", "0.41472"),
            f(Locale.Text("Statistics"), "fcdf", "fcdf(■, ■, ■)", "fcdf(x, d1, d2)", Locale.Text("F cumulative probability"), "fcdf(1, 4, 6)", "0.5248"),
            f(Locale.Text("Statistics"), "fquantile", "fquantile(■, ■, ■)", "fquantile(p, d1, d2)", Locale.Text("F quantile: x with F(x) = p"), "fquantile(0.95, 4, 6)", "4.53367695"),
            f(Locale.Text("Statistics"), "ztest2", "ztest2(■, ■, ■, ■)", "ztest2(a, b, sigma1, sigma2, two)", Locale.Text("Two-sample z-test; the answer is [z, p-value]"), "ztest2([1, 2, 3], [2, 3, 4], 1, 1)", "−1.224744871"),
            f(Locale.Text("Statistics"), "ttestpaired", "ttestpaired(■, ■)", "ttestpaired(a, b, two)", Locale.Text("Paired t-test; the answer is [t, p-value]"), "ttestpaired([1, 2, 3], [2, 4, 5])", "−5"),
            f(Locale.Text("Curve fitting"), "polyfit", "polyfit(■, ■, ■)", "polyfit(x, y, n)", Locale.Text("Least-squares fit of a polynomial of degree n (0 to 5); the answer is its coefficients"), "polyfit([1, 2, 3, 4, 5], [2, 4.1, 5.9, 8.2, 9.8], 1)", "0.09  1.97"),
            f(Locale.Text("Curve fitting"), "polyfitc", "polyfitc(■, ■, ■)", "polyfitc(x, y, n)", Locale.Text("The coefficients of polyfit with their standard errors and 95% intervals, a row each"), "polyfitc([1, 2, 3, 4, 5], [2, 4.1, 5.9, 8.2, 9.8], 1)", null),
            f(Locale.Text("Curve fitting"), "polyfitstat", "polyfitstat(■, ■, ■)", "polyfitstat(x, y, n)", Locale.Text("The statistics of polyfit: [n, degrees of freedom, r², adjusted r², residual sd]"), "polyfitstat([1, 2, 3, 4, 5], [2, 4.1, 5.9, 8.2, 9.8], 1)", null),
            f(Locale.Text("Curve fitting"), "polyfitband", "polyfitband(■, ■, ■, ■)", "polyfitband(x, y, n, x0)", Locale.Text("The fit of polyfit at x0 with its 95% confidence and prediction intervals: [ŷ, low, high, low, high]"), "polyfitband([1, 2, 3, 4, 5], [2, 4.1, 5.9, 8.2, 9.8], 1, 3)", null),
            f(Locale.Text("Curve fitting"), "expfit", "expfit(■, ■)", "expfit(x, y)", Locale.Text("Least-squares fit of y = a e^(b x); the answer is its coefficients"), "expfit([1, 2, 3, 4, 5], [3.3, 5.4, 9, 14.8, 24.4])", null),
            f(Locale.Text("Curve fitting"), "expfitc", "expfitc(■, ■)", "expfitc(x, y)", Locale.Text("The coefficients of expfit with their standard errors and 95% intervals, a row each"), "expfitc([1, 2, 3, 4, 5], [3.3, 5.4, 9, 14.8, 24.4])", null),
            f(Locale.Text("Curve fitting"), "expfitstat", "expfitstat(■, ■)", "expfitstat(x, y)", Locale.Text("The statistics of expfit: [n, degrees of freedom, r², adjusted r², residual sd]"), "expfitstat([1, 2, 3, 4, 5], [3.3, 5.4, 9, 14.8, 24.4])", null),
            f(Locale.Text("Curve fitting"), "expfitband", "expfitband(■, ■, ■)", "expfitband(x, y, x0)", Locale.Text("The fit of expfit at x0 with its 95% confidence and prediction intervals: [ŷ, low, high, low, high]"), "expfitband([1, 2, 3, 4, 5], [3.3, 5.4, 9, 14.8, 24.4], 3)", null),
            f(Locale.Text("Curve fitting"), "powerfit", "powerfit(■, ■)", "powerfit(x, y)", Locale.Text("Least-squares fit of y = a x^b, x > 0; the answer is its coefficients"), "powerfit([1, 2, 3, 4, 5], [3, 8.5, 15.6, 24, 33.5])", null),
            f(Locale.Text("Curve fitting"), "powerfitc", "powerfitc(■, ■)", "powerfitc(x, y)", Locale.Text("The coefficients of powerfit with their standard errors and 95% intervals, a row each"), "powerfitc([1, 2, 3, 4, 5], [3, 8.5, 15.6, 24, 33.5])", null),
            f(Locale.Text("Curve fitting"), "powerfitstat", "powerfitstat(■, ■)", "powerfitstat(x, y)", Locale.Text("The statistics of powerfit: [n, degrees of freedom, r², adjusted r², residual sd]"), "powerfitstat([1, 2, 3, 4, 5], [3, 8.5, 15.6, 24, 33.5])", null),
            f(Locale.Text("Curve fitting"), "powerfitband", "powerfitband(■, ■, ■)", "powerfitband(x, y, x0)", Locale.Text("The fit of powerfit at x0 with its 95% confidence and prediction intervals: [ŷ, low, high, low, high]"), "powerfitband([1, 2, 3, 4, 5], [3, 8.5, 15.6, 24, 33.5], 3)", null),
            f(Locale.Text("Curve fitting"), "logisticfit", "logisticfit(■, ■)", "logisticfit(x, y)", Locale.Text("Least-squares fit of y = L / (1 + e^(-k (x - x0))); the answer is its coefficients"), "logisticfit([1, 2, 3, 4, 5], [0.83, 2.31, 5, 7.69, 9.17])", null),
            f(Locale.Text("Curve fitting"), "logisticfitc", "logisticfitc(■, ■)", "logisticfitc(x, y)", Locale.Text("The coefficients of logisticfit with their standard errors and 95% intervals, a row each"), "logisticfitc([1, 2, 3, 4, 5], [0.83, 2.31, 5, 7.69, 9.17])", null),
            f(Locale.Text("Curve fitting"), "logisticfitstat", "logisticfitstat(■, ■)", "logisticfitstat(x, y)", Locale.Text("The statistics of logisticfit: [n, degrees of freedom, r², adjusted r², residual sd]"), "logisticfitstat([1, 2, 3, 4, 5], [0.83, 2.31, 5, 7.69, 9.17])", null),
            f(Locale.Text("Curve fitting"), "logisticfitband", "logisticfitband(■, ■, ■)", "logisticfitband(x, y, x0)", Locale.Text("The fit of logisticfit at x0 with its 95% confidence and prediction intervals: [ŷ, low, high, low, high]"), "logisticfitband([1, 2, 3, 4, 5], [0.83, 2.31, 5, 7.69, 9.17], 3)", null),
            f(Locale.Text("Curve fitting"), "regress", "regress(■, ■)", "regress(X, y)", Locale.Text("Least-squares fit of y = b0 + b1 x1 + ..., a column of X for each x; the answer is its coefficients"), "regress([1, 0; 2, 1; 3, 0; 4, 1; 5, 0], [2, 4.1, 5.9, 8.2, 9.8])", null),
            f(Locale.Text("Curve fitting"), "regressc", "regressc(■, ■)", "regressc(X, y)", Locale.Text("The coefficients of regress with their standard errors and 95% intervals, a row each"), "regressc([1, 0; 2, 1; 3, 0; 4, 1; 5, 0], [2, 4.1, 5.9, 8.2, 9.8])", null),
            f(Locale.Text("Curve fitting"), "regressstat", "regressstat(■, ■)", "regressstat(X, y)", Locale.Text("The statistics of regress: [n, degrees of freedom, r², adjusted r², residual sd]"), "regressstat([1, 0; 2, 1; 3, 0; 4, 1; 5, 0], [2, 4.1, 5.9, 8.2, 9.8])", null),
            f(Locale.Text("Curve fitting"), "regressband", "regressband(■, ■, ■)", "regressband(X, y, x0)", Locale.Text("The fit of regress at x0 with its 95% confidence and prediction intervals: [ŷ, low, high, low, high]"), "regressband([1, 0; 2, 1; 3, 0; 4, 1; 5, 0], [2, 4.1, 5.9, 8.2, 9.8], [3, 1])", null),
            f(Locale.Text("Numerical analysis"), "trapezoid", "trapezoid(■, ■, ■, ■)", "trapezoid(f, a, b, n, x)", Locale.Text("Trapezoidal rule for a definite integral"), "trapezoid(x^2, 0, 1, 2)", "0.375"),
            f(Locale.Text("Numerical analysis"), "simpson", "simpson(■, ■, ■, ■)", "simpson(f, a, b, n, x)", Locale.Text("Simpson's rule for a definite integral, n even"), "simpson(x^2, 0, 1, 2)", "0.3333333333"),
            f(Locale.Text("Numerical analysis"), "richardson", "richardson(■, ■, ■, ■)", "richardson(f, a, b, n, x)", Locale.Text("Richardson extrapolation of the trapezoidal rule"), "richardson(x^2, 0, 1, 2)", "0.3333333333"),
            f(Locale.Text("Numerical analysis"), "adaptive", "adaptive(■, ■, ■, ■)", "adaptive(f, a, b, tol, x)", Locale.Text("Adaptive Simpson quadrature within a tolerance"), "adaptive(x^2, 0, 1, 1e-6)", "0.3333333333"),
            f(Locale.Text("Numerical analysis"), "heun", "heun(■, ■, ■, ■, ■)", "heun(f, x0, y0, x1, n, x, y)", Locale.Text("Heun's method for y' = f(x, y), with the iteration table"), "heun(y, 0, 1, 1, 2)", "2.640625"),
            f(Locale.Text("Numerical analysis"), "cubicspline", "cubicspline([■, ■; ■, ■], ■)", "cubicspline(points, x)", Locale.Text("Natural cubic spline through points, evaluated at x"), "cubicspline([0, 0; 1, 1; 2, 4], 0.5)", "0.3125"),
            f(Locale.Text("Numerical analysis"), "lspline", "lspline([■, ■; ■, ■], ■)", "lspline(points, x)", Locale.Text("Cubic spline through points with linear (zero curvature) ends, evaluated at x"), "lspline([0, 0; 1, 1; 2, 4], 0.5)", "0.3125"),
            f(Locale.Text("Numerical analysis"), "pspline", "pspline([■, ■; ■, ■], ■)", "pspline(points, x)", Locale.Text("Cubic spline through points with parabolic (constant second derivative) ends, evaluated at x"), "pspline([0, 0; 1, 1; 2, 4], 0.5)", "0.25"),
            f(Locale.Text("Numerical analysis"), "cspline", "cspline([■, ■; ■, ■], ■)", "cspline(points, x)", Locale.Text("Cubic spline through points with cubic (linear second-derivative extrapolation) ends, evaluated at x"), "cspline([0, 0; 1, 1; 2, 4], 0.5)", "0.25"),
            f(Locale.Text("Numerical analysis"), "bisection", "bisection(■, ■, ■, ■)", "bisection(f, a, b, n, x)", Locale.Text("Bisection root finding with an iteration table"), "bisection(x^2 - 2, 1, 2, 10)", "1.414"),
            f(Locale.Text("Numerical analysis"), "newton", "newton(■, ■, ■)", "newton(f, x0, n, x)", Locale.Text("Newton's method root finding with an iteration table"), "newton(x^2 - 2, 2, 5)", "1.414213562"),
            f(Locale.Text("Numerical analysis"), "secant", "secant(■, ■, ■, ■)", "secant(f, x0, x1, n, x)", Locale.Text("Secant method root finding with an iteration table"), "secant(x^2 - 2, 1, 2, 6)", "1.414213562"),
            f(Locale.Text("Numerical analysis"), "brent", "brent(■, ■, ■, ■)", "brent(f, a, b, n, x)", Locale.Text("Brent root finding with an iteration table"), "brent(x^2 - 2, 1, 2, 10)", "1.414213562"),
            f(Locale.Text("Numerical analysis"), "broyden", "broyden(■, ■, ■, ■)", "broyden([f, g], [x, y], [a, b], n)", Locale.Text("Broyden root finding for a square system with an iteration table"), "broyden([x^2 + y^2 - 4, x - y], [x, y], [2, 1], 10)", "1.414213562"),
            f(Locale.Text("Numerical analysis"), "neldermead", "neldermead(■, ■, ■, ■)", "neldermead(f, [x, y], [a, b], n)", Locale.Text("Nelder-Mead simplex minimization with an iteration table"), "neldermead((x - 1)^2 + (y - 2)^2, [x, y], [0, 0], 80)", "[1  2]"),
            f(Locale.Text("Numerical analysis"), "interpolate", "interpolate([■, ■; ■, ■], ■)", "interpolate(points, x)", Locale.Text("Lagrange interpolation at a point or as a polynomial in a symbol"), "interpolate([0, 1; 1, 3; 2, 7], 3)", "13"),
            f(Locale.Text("Numerical analysis"), "euler", "euler(■, ■, ■, ■, ■)", "euler(f, x0, y0, x1, n, x, y)", Locale.Text("Euler's method for y' = f(x, y), with the iteration table"), "euler(y, 0, 1, 1, 2)", "2.25"),
            f(Locale.Text("Numerical analysis"), "rungekutta", "rungekutta(■, ■, ■, ■, ■)", "rungekutta(f, x0, y0, x1, n, x, y)", Locale.Text("Fourth-order Runge-Kutta for y' = f(x, y)"), "rungekutta(y, 0, 1, 1, 1)", "2.708333333"),
            f(Locale.Text("Vector calculus"), "div", "div(■, ■)", "div([P, Q, R], [x, y, z])", Locale.Text("Divergence"), "div([x*y, y*z, z*x], [x, y, z])", "y + z + x"),
            f(Locale.Text("Vector calculus"), "curl", "curl(■, ■)", "curl([P, Q, R], [x, y, z])", Locale.Text("Curl (rotor); of [P, Q] in [x, y], Q'x − P'y"), "curl([-y, x, 0], [x, y, z])", "[0  0  2]"),
            f(Locale.Text("Vector calculus"), "jacobian", "jacobian(■, ■)", "jacobian([f, g], [x, y])", Locale.Text("Jacobian matrix"), "jacobian([x*y, x + y], [x, y])", "[y  x; 1  1]"),
            f(Locale.Text("Vector calculus"), "hessian", "hessian(■, ■)", "hessian(f, [x, y])", Locale.Text("Hessian matrix"), "hessian(x^3 + x*y^2, [x, y])", "[6x  2y; 2y  2x]"),
            f(Locale.Text("Vector calculus"), "laplacian", "laplacian(■, ■)", "laplacian(f, [x, y, z])", Locale.Text("Laplacian"), "laplacian(x^2 + y^2 + z^2, [x, y, z])", "6"),
            f(Locale.Text("Calculus"), "sum", "sum(■, ■, ■, ■)", "sum(f, a, b, n)", Locale.Text("Sum of f for n = a…b"), "sum(n, 1, 4, n)", "10"),
            f(Locale.Text("Calculus"), "product", "product(■, ■, ■, ■)", "product(f, a, b, n)", Locale.Text("Product of f for n = a…b"), "product(n, 1, 4, n)", "24"),
            f(Locale.Text("Calculus"), "solve", "solve(■ = ■, ■)", "solve(equation, x)", Locale.Text("Roots of an equation"), "solve(x^2 = 4, x)", "[−2  2]"),
            f(Locale.Text("Optimization"), "minimize", "minimize(■, [■, ■])", "minimize(f, [x, y], constraints, guess)", Locale.Text("Smallest value of f: the optimal values of its variables, in order; relations such as x + y >= 2 constrain it and x to m declares a unit"), "minimize(x^2 + y^2, [x, y], x + y >= 2)", "[1  1]"),
            f(Locale.Text("Optimization"), "maximize", "maximize(■, ■)", "maximize(f, vars, constraints, guess)", Locale.Text("Largest value of f: the optimal values of its variables, in order; relations constrain it and x to m declares a unit"), "maximize(4*x - x^2, x)", "2"),
            f(Locale.Text("Optimization"), "linprog", "linprog(■, ■, ■)", "linprog(c, A, b, Aeq, beq, lb, ub)", Locale.Text("Linear program: minimize c·x with A x <= b, Aeq x = beq and lb <= x <= ub; x starts nonnegative"), "linprog([-3, -2], [1, 1], [4])", "[4  0]"),
            f(Locale.Text("Logic"), "if", "if(■, ■, ■)", "if(condition, then, else)", Locale.Text("One value or the other"), "if(1 > 0, 5, 6)", "5")
        ];
    }

    static functionCategories() {
        const out = [];
        const all = Catalog.functions;
        for (let i = 0; i < all.length; i++)
            if (out.indexOf(all[i].category) < 0)
                out.push(all[i].category);
        return out;
    }

    /* Functions whose name, signature or description holds `query`, in
     * `category` when one is given. */
    static findFunctions(query, category) {
        const q = String(query || "").trim().toLowerCase();
        return Catalog.functions.filter((fn) =>
            (!category || fn.category === category) &&
            (!q || fn.name.toLowerCase().indexOf(q) >= 0 ||
             fn.signature.toLowerCase().indexOf(q) >= 0 ||
             fn.description.toLowerCase().indexOf(q) >= 0));
    }

    /* The units, by quantity: `symbol` is what is inserted, `name` what is
     * read.  The test converts each to SI. */
    /* The units Insert > Unit lists, the parser and the 2D editor read as
     * units and GiAC is handed as safe names: every row of `UnitCatalog`, by
     * its first symbol, and the prefixed forms the row lists (`km`). */
    static get units() {
        const lang = typeof Locale !== "undefined" ? Locale.Current : "";
        if (Catalog.unitList && Catalog.unitListLang === lang)
            return Catalog.unitList;
        const out = [];
        for (const row of UnitCatalog.rows) {
            out.push({ quantity: Locale.Text(row.quantity),
                       symbol: row.symbols[0],
                       name: Locale.Text(row.name) });
            for (const listed of row.listed) {
                const prefix = Catalog.prefixNames.find((p) => listed.indexOf(p[0]) === 0 &&
                                                              listed.slice(p[0].length) === row.symbols[0]);
                out.push({ quantity: Locale.Text(row.quantity), symbol: listed,
                           name: prefix ? Locale.Text(prefix[1] + row.name) : listed });
            }
        }
        /* the compounds the list has always offered; they parse as unit
         * expressions, and resultQuantity reads them by their dimensions */
        const compound = (quantity, symbol, name) => {
            out.push({ quantity: Locale.Text(quantity), symbol: symbol,
                       name: Locale.Text(name) });
        };
        /* the units a person defines: their quantity, or the catalog's for
         * their dimensions, or their own group */
        const byDims = new Map();
        if (Units.extra.length)
            for (const row of out) {
                try {
                    const key = Units.unit(row.symbol).dims.join(" ");
                    if (!byDims.has(key))
                        byDims.set(key, row.quantity);
                } catch (error) {
                    /* a compound the parser does not read alone */
                }
            }
        for (const unit of Units.extra) {
            if (Units.extraError(unit.symbol))
                continue;
            let quantity = unit.quantity;
            if (!quantity) {
                try {
                    quantity = byDims.get(Units.unit(unit.symbol).dims.join(" ")) || "";
                } catch (error) {
                    quantity = "";
                }
            }
            out.push({ quantity: quantity || Locale.Text("Your units"), symbol: unit.symbol,
                       name: unit.name || unit.symbol, user: true });
        }
        compound("Area", "m^2", "square metre");
        compound("Volume", "m^3", "cubic metre");
        compound("Speed", "m/s", "metre per second");
        compound("Speed", "km/h", "kilometre per hour");
        compound("Acceleration", "m/s^2", "metre per second squared");
        compound("Acceleration", "ft/s^2", "foot per second squared");
        compound("Density", "kg/m^3", "kilogram per cubic metre");
        compound("Density", "g/cm^3", "gram per cubic centimetre");
        compound("Density", "lb/ft^3", "pound per cubic foot");
        compound("Flow", "m^3/s", "cubic metre per second");
        compound("Flow", "L/s", "litre per second");
        Catalog.unitList = out;
        Catalog.unitListLang = lang;
        return out;
    }

    static unitQuantities() {
        const out = [];
        const all = Catalog.units;
        for (let i = 0; i < all.length; i++)
            if (out.indexOf(all[i].quantity) < 0)
                out.push(all[i].quantity);
        return out;
    }

    static findUnits(query, quantity) {
        const q = String(query || "").trim().toLowerCase();
        return Catalog.units.filter((unit) =>
            (!quantity || unit.quantity === quantity) &&
            (!q || unit.symbol.toLowerCase().indexOf(q) >= 0 ||
             unit.name.toLowerCase().indexOf(q) >= 0));
    }

    /* One line about a function or a unit, for a hover hint: its signature
     * and description, or its name and quantity; "" when the catalog does
     * not know the name. */
    static help(name) {
        const text = String(name === undefined || name === null
                            ? "" : name).trim();
        if (!text)
            return "";
        for (let i = 0; i < Catalog.functions.length; i++) {
            const fn = Catalog.functions[i];
            if (fn.name === text)
                return fn.signature + " — " + fn.description;
        }
        for (let i = 0; i < Catalog.units.length; i++) {
            const unit = Catalog.units[i];
            if (unit.symbol === text)
                return unit.name + " · " + unit.quantity;
        }
        if (text === "ℊ")
            return Locale.Text("standard gravity") + " · 9.80665 m/s²";
        return "";
    }

    /* The words the linear formula editor completes while typing: every
     * function and unit, the constants, and the paper's definitions (a
     * `f(x)` key offers `f`).  No repeats; order is the catalog's. */
    static completionWords(defined) {
        const words = [];
        const add = (word) => {
            const text = String(word === undefined || word === null
                                ? "" : word).trim();
            if (text && words.indexOf(text) < 0)
                words.push(text);
        };
        for (let i = 0; i < Catalog.functions.length; i++)
            add(Catalog.functions[i].name);
        for (let i = 0; i < Catalog.units.length; i++)
            add(Catalog.units[i].symbol);
        ["pi", "e", "i", "infinity"].forEach(add);
        if (defined && typeof defined.forEach === "function")
            defined.forEach((key) => add(String(key).split("(")[0]));
        return words;
    }

    /* The template a palette button starts a new formula with, when no
     * formula is open: an editing action becomes its shape (`@fraction` is
     * `■/■`), a template is itself, and an action with no shape of its own
     * (`@define`, `@undo`) is null. */
    static templateOf(insert) {
        const shapes = {
            "@fraction": "■/■", "@power": "■^■", "@sqrt": "sqrt(■)",
            "@integral": "integrate(■, ■, ■, ■)", "@sum": "sum(■, ■, ■, ■)",
            "@product": "product(■, ■, ■, ■)", "@diff": "diff(■, ■)",
            "@limit": "limit(■, ■, ■)", "@paren": "(■)",
            "@+": "■ + ■", "@-": "■ - ■", "@*": "■*■", "@/": "■/■"
        };
        if (Dictionary.Has(shapes, insert))
            return Dictionary.Get(shapes, insert);
        if (!insert || insert[0] === "@")
            return null;
        return insert;
    }

    /* A rows × columns matrix of empty slots. */
    static matrixTemplate(rows, columns) {
        const r = Math.max(1, Math.min(12, Math.round(Number(rows) || 1)));
        const c = Math.max(1, Math.min(12, Math.round(Number(columns) || 1)));
        const line = [];
        for (let k = 0; k < c; k++)
            line.push(Catalog.Hole);
        const out = [];
        for (let k = 0; k < r; k++)
            out.push(line.join(", "));
        return "[" + out.join("; ") + "]";
    }

    /* The palette: groups of buttons, each `{ label, insert, tip }`.  An
     * `insert` that starts with `@` is an editing action of the formula
     * editor (`@fraction`, `@power`…); anything else is a template. */
    static get palette() {
        const b = (label, insert, tip) => ({ label: label, insert: insert, tip: tip });
        const greek = "αβγδεζηθικλμνξπρστυφχψω";
        const greekUpper = "ΓΔΘΛΞΠΣΦΨΩ";
        const letters = [];
        for (let i = 0; i < greek.length; i++)
            letters.push(b(greek[i], greek[i], Locale.Text("Greek letter {0}", greek[i])));
        for (let i = 0; i < greekUpper.length; i++)
            letters.push(b(greekUpper[i], greekUpper[i], Locale.Text("Greek letter {0}", greekUpper[i])));
        return [
            { name: Locale.Text("Calculator"), buttons: [
                b("a/b", "@fraction", Locale.Text("Fraction (/)")),
                b("xⁿ", "@power", Locale.Text("Power (^)")),
                b("√", "@sqrt", Locale.Text("Square root (\\)")),
                b("ⁿ√", "root(■, ■)", Locale.Text("n-th root")),
                b("|x|", "abs(■)", Locale.Text("Absolute value")),
                b("x!", "factorial(■)", Locale.Text("Factorial")),
                b("+", "@+", Locale.Text("Add")), b("−", "@-", Locale.Text("Subtract or negate")),
                b("×", "@*", Locale.Text("Multiply")), b("÷", "@/", Locale.Text("Divide")),
                b("( )", "@paren", Locale.Text("Parentheses (')")),
                b("π", "π", Locale.Text("Pi (Ctrl+Shift+P)")), b("e", "e", Locale.Text("Euler's number")),
                b("ℊ", "ℊ", Locale.Text("Standard gravity, 9.80665 m/s² (g alone is the gram)")),
                b("∞", "∞", Locale.Text("Infinity")), b("i", "i", Locale.Text("Imaginary unit"))
            ] },
            { name: Locale.Text("Evaluation"), buttons: [
                b(":=", "@define", Locale.Text("Definition (:)")),
                b("=", "@evaluate", Locale.Text("Evaluate (=)")),
                b("→", "@symbolic", Locale.Text("Work out symbolically, exact (Ctrl+.)"))
            ] },
            { name: Locale.Text("Comparison"), buttons: [
                b("=", "■ = ■", Locale.Text("Equal (in an equation)")),
                b("≠", "■ ≠ ■", Locale.Text("Not equal")),
                b("<", "■ < ■", Locale.Text("Less than")), b(">", "■ > ■", Locale.Text("Greater than")),
                b("≤", "■ ≤ ■", Locale.Text("Less than or equal")),
                b("≥", "■ ≥ ■", Locale.Text("Greater than or equal"))
            ] },
            { name: Locale.Text("Calculus"), buttons: [
                b("d/dx", "@diff", Locale.Text("Derivative")),
                b("∫", "@integral", Locale.Text("Definite integral")),
                b("Σ", "@sum", Locale.Text("Sum")), b("Π", "@product", Locale.Text("Product")),
                b("lim", "@limit", Locale.Text("Limit"))
            ] },
            { name: Locale.Text("Multivariable"), buttons: [
                b("dirderiv", "dirderiv(■, [x, y], [a, b], [u, v])", Locale.Text("Directional derivative: f, variables, point, direction")),
                b("dirderiv→", "dirderivto(■, [x, y], [a, b], [c, d])", Locale.Text("Directional derivative from P toward Q")),
                b("tangent", "tangentplane(■, [x, y], [a, b])", Locale.Text("Tangent plane z = f(x, y) at a point")),
                b("tangent F", "tangentplane(■ = ■, [x, y, z], [a, b, c])", Locale.Text("Tangent plane to F = c at a point on it")),
                b("linearize", "linearize(■, [x, y], [a, b])", Locale.Text("Linear approximation at a point")),
                b("chainrule", "chainrule(■, [x = t^2, y = e^t], t)", Locale.Text("Multivariable chain rule")),
                b("changevars", "changevars(■, [x = u + v, y = u - v], [u, v])", Locale.Text("Change of variables")),
                b("secondtest", "secondderivtest(■, [x, y], [a, b])", Locale.Text("Second derivative test")),
                b("triple", "tripleproduct(■, ■, ■)", Locale.Text("Triple scalar product")),
                b("multiint", "multiintegrate(■, [x, a, b], [y, c, d])", Locale.Text("Iterated multiple integral")),
                b("average", "averagevalue(■, [x, a, b], [y, c, d])", Locale.Text("Average value over a region")),
                b("center", "centerofmass(■, [x, a, b], [y, c, d])", Locale.Text("Center of mass")),
                b("surface", "surfacearea(■, [x, a, b], [y, c, d])", Locale.Text("Surface area")),
                b("error", "errorprop(■, [x, y], [a, b], [e1, e2])", Locale.Text("Error propagation")),
                b("lagrange", "lagrange(■, ■ = ■)", Locale.Text("Lagrange multipliers")),
                b("rates", "relatedrates(■ = ■, [x = a, y = b], [diff(x, t) = u, diff(y, t) = v], x)", Locale.Text("Related rates")),
                b("line", "line(■, ■)", Locale.Text("Line through two points")),
                b("plane", "plane(■, ■, ■)", Locale.Text("Plane through three points")),
                b("lineeq", "lineeq(■, ■)", Locale.Text("Line equation")),
                b("planeeq", "planeeq(■, ■, ■)", Locale.Text("Plane equation")),
                b("distline", "distpointline(■, line(■, ■))", Locale.Text("Distance from a point to a line")),
                b("distplane", "distpointplane(■, planen(■, ■))", Locale.Text("Distance from a point to a plane"))
            ] },
            { name: Locale.Text("Matrix"), buttons: [
                b("▦", "@matrix", Locale.Text("Matrix…")),
                b("Mᵀ", "transpose(■)", Locale.Text("Transpose")),
                b("M⁻¹", "inverse(■)", Locale.Text("Inverse")),
                b("|M|", "det(■)", Locale.Text("Determinant")),
                b("u·v", "dot(■, ■)", Locale.Text("Dot product")),
                b("u×v", "cross(■, ■)", Locale.Text("Cross product")),
                b("‖v‖", "norm(■)", Locale.Text("Length of a vector"))
            ] },
            { name: Locale.Text("Functions"), buttons: [
                b("sin", "sin(■)", Locale.Text("Sine")), b("cos", "cos(■)", Locale.Text("Cosine")),
                b("tan", "tan(■)", Locale.Text("Tangent")), b("ln", "ln(■)", Locale.Text("Natural logarithm")),
                b("log", "log10(■)", Locale.Text("Common logarithm")), b("exp", "exp(■)", Locale.Text("e to the power x")),
                b("f(x)…", "@function", Locale.Text("Insert function… (F2, Ctrl+Shift+F)"))
            ] },
            { name: Locale.Text("Units"), buttons: [
                b("m", "m", Locale.Text("metre")), b("kg", "kg", Locale.Text("kilogram")), b("s", "s", Locale.Text("second")),
                b("N", "N", Locale.Text("newton")), b("Pa", "Pa", Locale.Text("pascal")), b("J", "J", Locale.Text("joule")),
                b("W", "W", Locale.Text("watt")), b("K", "K", Locale.Text("kelvin")), b("°", "°", Locale.Text("degree")),
                b("A", "A", Locale.Text("ampere")), b("V", "V", Locale.Text("volt")),
                b("to", "■ to ■", Locale.Text("Convert: a value to a unit (2 m to ft)")),
                b("unit…", "@unit", Locale.Text("Insert unit… (F4, Ctrl+U)"))
            ] },
            { name: Locale.Text("Differential equations"), buttons: [
                b("separable", "separable(diff(y, x) = ■)", Locale.Text("Separable first-order equation")),
                b("linear 1", "firstorderlinear(diff(y, x) + ■ = ■)", Locale.Text("First-order linear equation")),
                b("order 2", "secondorder(diff(y, x, 2) + ■ = 0)", Locale.Text("Constant-coefficient second order")),
                b("undetermined", "byundeterminedcoefficients(diff(y, x, 2) + ■ = ■)", Locale.Text("Undetermined coefficients")),
                b("variation", "byvariationofparameters(diff(y, x, 2) + ■ = ■)", Locale.Text("Variation of parameters")),
                b("Euler", "cauchyEuler(x^2*diff(y, x, 2) + ■ = 0)", Locale.Text("Cauchy-Euler equation")),
                b("Laplace", "bylaplacetransform(diff(y, x, 2) + ■ = 0, [■, ■])", Locale.Text("Laplace transform")),
                b("series", "byseries(diff(y, x) = ■, ■, ■)", Locale.Text("Power series solution")),
                b("reduce", "reduceorder(diff(y, x, 2) - y = 0, ■)", Locale.Text("Reduction of order"))
            ] },
            { name: Locale.Text("Linear algebra"), buttons: [
                b("rref", "rref(■)", Locale.Text("Reduced row echelon form")),
                b("rank", "rank(■)", Locale.Text("Rank")),
                b("trace", "trace(■)", Locale.Text("Trace")),
                b("null", "nullspace(■)", Locale.Text("Null space")),
                b("eigenvalues", "eigenvalues(■)", Locale.Text("Eigenvalues")),
                b("eigenvectors", "eigenvectors(■)", Locale.Text("Eigenvectors")),
                b("charpoly", "characteristicpoly(■, lambda)", Locale.Text("Characteristic polynomial")),
                b("gramschmidt", "gramschmidt(■)", Locale.Text("Gram-Schmidt")),
                b("colspace", "columnspace(■)", Locale.Text("Column space")),
                b("rowspace", "rowspace(■)", Locale.Text("Row space")),
                b("unit", "unit(■)", Locale.Text("Unit vector")),
                b("proj", "proj(■, ■)", Locale.Text("Vector projection")),
                b("angle", "angle(■, ■)", Locale.Text("Angle between vectors")),
                b("lu", "lu(■)", Locale.Text("LU factorization [P, L, U]")),
                b("qr", "qr(■)", Locale.Text("QR factorization [Q, R]")),
                b("cholesky", "cholesky(■)", Locale.Text("Cholesky factorization")),
                b("linsolve", "linsolve(■, ■)", Locale.Text("Solve a linear system")),
                b("SVD", "svd(■)", Locale.Text("Singular value decomposition")),
                b("diagonalize", "diagonalize(■)", Locale.Text("Diagonalize a matrix"))
            ] },
            { name: Locale.Text("Precalculus"), buttons: [
                b("midpoint", "midpoint(■, ■)", Locale.Text("Midpoint of two points")),
                b("slope", "slope(■, ■)", Locale.Text("Slope through two points")),
                b("distance", "distance(■, ■)", Locale.Text("Distance between two points")),
                b("complete²", "completesquare(■, x)", Locale.Text("Complete the square"))
            ] },
            { name: Locale.Text("Algebra"), buttons: [
                b("partial", "partialfractions(■, x)", Locale.Text("Partial fractions")),
                b("trigexpand", "trigexpand(■)", Locale.Text("Expand trigonometric functions"))
            ] },
            { name: Locale.Text("Statistics"), buttons: [
                b("corr", "correlation(■, ■)", Locale.Text("Correlation of two data lists")),
                b("cov", "covariance(■, ■, sample)", Locale.Text("Covariance, sample or population")),
                b("skew", "skewness(■)", Locale.Text("Skewness")),
                b("kurt", "kurtosis(■)", Locale.Text("Excess kurtosis")),
                b("Q1", "quartile(■, 1)", Locale.Text("Quartile")),
                b("percentile", "percentile(■, ■)", Locale.Text("Percentile")),
                b("mode", "mode(■)", Locale.Text("Mode")),
                b("normal pdf", "normalpdf(■)", Locale.Text("Normal density")),
                b("normal cdf", "normalcdf(■)", Locale.Text("Normal cumulative probability")),
                b("normal quantile", "normalquantile(■)", Locale.Text("Normal quantile")),
                b("binom pdf", "binomialpdf(■, ■, ■)", Locale.Text("Binomial probability")),
                b("binom cdf", "binomialcdf(■, ■, ■)", Locale.Text("Binomial cumulative probability")),
                b("binom q", "binomialquantile(■, ■, ■)", Locale.Text("Binomial quantile")),
                b("freq", "frequencytable(■)", Locale.Text("Frequency table")),
                b("t pdf", "studenttpdf(■, ■)", Locale.Text("Student t density")),
                b("t cdf", "studenttcdf(■, ■)", Locale.Text("Student t cumulative probability")),
                b("t q", "studenttquantile(■, ■)", Locale.Text("Student t quantile")),
                b("χ² pdf", "chisquarepdf(■, ■)", Locale.Text("Chi-square density")),
                b("χ² cdf", "chisquarecdf(■, ■)", Locale.Text("Chi-square cumulative probability")),
                b("χ² q", "chisquarequantile(■, ■)", Locale.Text("Chi-square quantile")),
                b("z test", "ztest(■, ■, ■)", Locale.Text("One-sample z-test")),
                b("t test", "ttest(■, ■)", Locale.Text("One-sample t-test")),
                b("t test 2", "ttest2(■, ■)", Locale.Text("Two-sample t-test")),
                b("χ² test", "chi2test(■, ■)", Locale.Text("Chi-square goodness of fit")),
                b("χ² indep", "chi2independence(■)", Locale.Text("Chi-square independence test")),
                b("Poisson pdf", "poissonpdf(■, ■)", Locale.Text("Poisson probability")),
                b("Poisson cdf", "poissoncdf(■, ■)", Locale.Text("Poisson cumulative probability")),
                b("Poisson q", "poissonquantile(■, ■)", Locale.Text("Poisson quantile")),
                b("ANOVA", "anova1(■, ■, ■)", Locale.Text("One-way ANOVA")),
                b("regression", "linregtest(■, ■)", Locale.Text("Linear regression inference")),
                b("z test 2", "ztest2(■, ■, ■, ■)", Locale.Text("Two-sample z-test")),
                b("t paired", "ttestpaired(■, ■)", Locale.Text("Paired t-test")),
                b("F pdf", "fpdf(■, ■, ■)", Locale.Text("F density")),
                b("F cdf", "fcdf(■, ■, ■)", Locale.Text("F cumulative probability")),
                b("F q", "fquantile(■, ■, ■)", Locale.Text("F quantile"))
            ] },
            { name: Locale.Text("Curve fitting"), buttons: [
                b("polynomial", "polyfit(■, ■, ■)", Locale.Text("Polynomial least-squares fit")),
                b("exponential", "expfit(■, ■)", Locale.Text("Exponential fit y = a e^(b x)")),
                b("power", "powerfit(■, ■)", Locale.Text("Power fit y = a x^b")),
                b("logistic", "logisticfit(■, ■)", Locale.Text("Logistic fit")),
                b("multiple", "regress(■, ■)", Locale.Text("Multiple linear regression")),
                b("errors", "polyfitc(■, ■, ■)", Locale.Text("Coefficients with standard errors and 95% intervals")),
                b("statistics", "polyfitstat(■, ■, ■)", Locale.Text("n, degrees of freedom, r², adjusted r², residual sd")),
                b("band", "polyfitband(■, ■, ■, ■)", Locale.Text("Fitted value with confidence and prediction intervals"))
            ] },
            { name: Locale.Text("Numerical"), buttons: [
                b("trap", "trapezoid(■, ■, ■, ■)", Locale.Text("Trapezoidal rule")),
                b("simpson", "simpson(■, ■, ■, ■)", Locale.Text("Simpson's rule")),
                b("Richardson", "richardson(■, ■, ■, ■)", Locale.Text("Richardson extrapolation")),
                b("adaptive", "adaptive(■, ■, ■, ■)", Locale.Text("Adaptive Simpson quadrature")),
                b("Heun", "heun(■, ■, ■, ■, ■)", Locale.Text("Heun's method")),
                b("spline", "cubicspline([■, ■; ■, ■], ■)", Locale.Text("Natural cubic spline")),
                b("lspline", "lspline([■, ■; ■, ■], ■)", Locale.Text("Linear-end cubic spline")),
                b("pspline", "pspline([■, ■; ■, ■], ■)", Locale.Text("Parabolic-end cubic spline")),
                b("cspline", "cspline([■, ■; ■, ■], ■)", Locale.Text("Cubic-end cubic spline")),
                b("bisection", "bisection(■, ■, ■, ■)", Locale.Text("Bisection root finding")),
                b("Newton", "newton(■, ■, ■)", Locale.Text("Newton's method")),
                b("secant", "secant(■, ■, ■, ■)", Locale.Text("Secant method")),
                b("Brent", "brent(■, ■, ■, ■)", Locale.Text("Brent's method")),
                b("Broyden", "broyden(■, ■, ■, ■)", Locale.Text("Broyden's method")),
                b("Nelder-Mead", "neldermead(■, ■, ■, ■)", Locale.Text("Nelder-Mead minimization")),
                b("interpolate", "interpolate([■, ■; ■, ■], ■)", Locale.Text("Lagrange interpolation")),
                b("Euler", "euler(■, ■, ■, ■, ■)", Locale.Text("Euler's method")),
                b("RK4", "rungekutta(■, ■, ■, ■, ■)", Locale.Text("Runge-Kutta 4"))
            ] },
            { name: Locale.Text("Optimization"), buttons: [
                b("minimize", "minimize(■, ■)", Locale.Text("Minimize an objective")),
                b("maximize", "maximize(■, ■)", Locale.Text("Maximize an objective")),
                b("linprog", "linprog(■, ■, ■)", Locale.Text("Linear program"))
            ] },
            { name: "Greek", buttons: letters },
            { name: Locale.Text("Graph"), buttons: [
                b("Plot", "@plot", Locale.Text("Add an X-Y plot"))
            ] },
            { name: Locale.Text("Boolean"), buttons: [
                b("∧", "■ ∧ ■", Locale.Text("And")), b("∨", "■ ∨ ■", Locale.Text("Or")),
                b("¬", "not(■)", Locale.Text("Not"))
            ] },
            { name: Locale.Text("Programming"), buttons: [
                b("if", "if(■, ■, ■)", Locale.Text("if(condition, then, else)")),
                b("mod", "mod(■, ■)", Locale.Text("Remainder, with the sign of the divisor")),
                b("rem", "rem(■, ■)", Locale.Text("Remainder, with the sign of the dividend"))
            ] },
            { name: Locale.Text("Symbolic"), buttons: [
                b("factor", "factor(■)", Locale.Text("Factor a polynomial or an integer")),
                b("simplify", "simplify(■)", Locale.Text("Simplify an expression")),
                b("expand", "expand(■)", Locale.Text("Expand a product or a power")),
                b("common denom.", "commondenominator(■)", Locale.Text("Write a sum of fractions over one denominator"))
            ] }
        ];
    }
}

/* The prefixes a listed unit's name takes, longest first. */
Catalog.prefixNames = [["da", "deca"], ["k", "kilo"], ["M", "mega"], ["G", "giga"],
                       ["m", "milli"], ["c", "centi"], ["μ", "micro"], ["n", "nano"]];
Catalog.unitList = null;
Catalog.unitListLang = null;
