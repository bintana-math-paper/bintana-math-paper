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
            f("Trigonometric", "sin", "sin(■)", "sin(x)", "Sine of an angle", "sin(pi/6)", "0.5"),
            f("Trigonometric", "cos", "cos(■)", "cos(x)", "Cosine of an angle", "cos(0)", "1"),
            f("Trigonometric", "tan", "tan(■)", "tan(x)", "Tangent of an angle", "tan(pi/4)", "1"),
            f("Trigonometric", "cot", "cot(■)", "cot(x)", "Cotangent", "cot(pi/4)", "1"),
            f("Trigonometric", "sec", "sec(■)", "sec(x)", "Secant, 1/cos(x)", "sec(0)", "1"),
            f("Trigonometric", "csc", "csc(■)", "csc(x)", "Cosecant, 1/sin(x)", "csc(pi/2)", "1"),
            f("Trigonometric", "asin", "asin(■)", "asin(x)", "Inverse sine, in radians", "asin(0)", "0"),
            f("Trigonometric", "acos", "acos(■)", "acos(x)", "Inverse cosine, in radians", "acos(1)", "0"),
            f("Trigonometric", "atan", "atan(■)", "atan(x)", "Inverse tangent, in radians", "atan(0)", "0"),
            f("Trigonometric", "atan2", "atan2(■, ■)", "atan2(y, x)", "Angle of the point (x, y), in radians", "atan2(0, 1)", "0"),
            f("Hyperbolic", "sinh", "sinh(■)", "sinh(x)", "Hyperbolic sine", "sinh(0)", "0"),
            f("Hyperbolic", "cosh", "cosh(■)", "cosh(x)", "Hyperbolic cosine", "cosh(0)", "1"),
            f("Hyperbolic", "tanh", "tanh(■)", "tanh(x)", "Hyperbolic tangent", "tanh(0)", "0"),
            f("Hyperbolic", "asinh", "asinh(■)", "asinh(x)", "Inverse hyperbolic sine", "asinh(0)", "0"),
            f("Hyperbolic", "acosh", "acosh(■)", "acosh(x)", "Inverse hyperbolic cosine", "acosh(1)", "0"),
            f("Hyperbolic", "atanh", "atanh(■)", "atanh(x)", "Inverse hyperbolic tangent", "atanh(0)", "0"),
            f("Logarithms", "ln", "ln(■)", "ln(x)", "Natural logarithm", "ln(e)", "1"),
            f("Logarithms", "log", "log(■, ■)", "log(x, base)", "Logarithm in a base", "log(8, 2)", "3"),
            f("Logarithms", "log10", "log10(■)", "log10(x)", "Common logarithm", "log10(1000)", "3"),
            f("Logarithms", "log2", "log2(■)", "log2(x)", "Binary logarithm", "log2(8)", "3"),
            f("Logarithms", "exp", "exp(■)", "exp(x)", "e to the power x", "exp(0)", "1"),
            f("Roots and powers", "sqrt", "sqrt(■)", "sqrt(x)", "Square root", "sqrt(16)", "4"),
            f("Roots and powers", "cbrt", "cbrt(■)", "cbrt(x)", "Cube root", "cbrt(27)", "3"),
            f("Roots and powers", "root", "root(■, ■)", "root(x, n)", "n-th root", "root(16, 4)", "2"),
            f("Roots and powers", "hypot", "hypot(■, ■)", "hypot(a, b)", "√(a² + b²)", "hypot(3, 4)", "5"),
            f("Rounding", "abs", "abs(■)", "abs(x)", "Absolute value", "abs(-3)", "3"),
            f("Rounding", "sgn", "sgn(■)", "sgn(x)", "Sign: −1, 0 or 1", "sgn(-3)", "−1"),
            f("Rounding", "floor", "floor(■)", "floor(x)", "Largest integer not above x", "floor(2.7)", "2"),
            f("Rounding", "ceil", "ceil(■)", "ceil(x)", "Smallest integer not below x", "ceil(2.1)", "3"),
            f("Rounding", "round", "round(■)", "round(x)", "Nearest integer", "round(2.4)", "2"),
            f("Rounding", "trunc", "trunc(■)", "trunc(x)", "Integer part, toward zero", "trunc(-2.7)", "−2"),
            f("Rounding", "frac", "frac(■)", "frac(x)", "Fractional part", "frac(2.75)", "0.75"),
            f("Number theory", "mod", "mod(■, ■)", "mod(a, n)", "Remainder, with the sign of n", "mod(7, 3)", "1"),
            f("Number theory", "rem", "rem(■, ■)", "rem(a, n)", "Remainder, with the sign of a", "rem(-7, 3)", "−1"),
            f("Number theory", "gcd", "gcd(■, ■)", "gcd(a, b)", "Greatest common divisor", "gcd(12, 18)", "6"),
            f("Number theory", "lcm", "lcm(■, ■)", "lcm(a, b)", "Least common multiple", "lcm(4, 6)", "12"),
            f("Number theory", "factorial", "factorial(■)", "factorial(n)", "n!", "factorial(5)", "120"),
            f("Number theory", "binomial", "binomial(■, ■)", "binomial(n, k)", "Binomial coefficient", "binomial(5, 2)", "10"),
            f("Symbolic", "factor", "factor(■)", "factor(expr)", "Factors a polynomial or an integer", "factor(x^2 - 1)", "(x − 1) ⋅ (x + 1)"),
            f("Symbolic", "simplify", "simplify(■)", "simplify(expr)", "Simplifies an expression", "simplify((x^2 - 1)/(x - 1))", "x + 1"),
            f("Symbolic", "expand", "expand(■)", "expand(expr)", "Expands a product or a power", "expand((x + 1)^2)", "x² + 2x + 1"),
            f("Symbolic", "normal", "normal(■)", "normal(expr)", "Writes a sum of fractions over one denominator", "normal(1/x + 1/y)", "(x + y) ∕ (x ⋅ y)"),
            f("Special", "gamma", "gamma(■)", "gamma(x)", "Gamma function", "gamma(5)", "24"),
            f("Special", "erf", "erf(■)", "erf(x)", "Error function", "erf(0)", "0"),
            f("Special", "erfc", "erfc(■)", "erfc(x)", "Complementary error function, 1 − erf(x)", "erfc(0)", "1"),
            f("Special", "beta", "beta(■, ■)", "beta(a, b)", "Beta function, Γ(a)Γ(b)/Γ(a + b)", "beta(2, 3)", "0.08333333333"),
            f("Special", "lambertw", "lambertw(■)", "lambertw(x)", "Lambert W, the w with w e^w = x; lambertw(x, −1) the other real branch", "lambertw(1)", "0.5671432904"),
            f("Special", "zeta", "zeta(■)", "zeta(s)", "Riemann zeta function", "zeta(2)", "1.644934067"),
            f("Special", "besselj", "besselj(■, ■)", "besselj(n, x)", "Bessel function of the first kind, whole order n", "besselj(0, 1)", "0.7651976866"),
            f("Statistics", "min", "min(■, ■)", "min(a, b, …)", "Smallest value", "min(1.5, 2)", "1.5"),
            f("Statistics", "max", "max(■, ■)", "max(a, b, …)", "Largest value", "max(1.5, 2)", "2"),
            f("Statistics", "mean", "mean(■)", "mean(v)", "Arithmetic mean of a vector", "mean([1, 2, 3])", "2"),
            f("Statistics", "median", "median(■)", "median(v)", "Median of a vector", "median([3, 1, 2])", "2"),
            f("Statistics", "stdev", "stdev(■)", "stdev(v)", "Sample standard deviation", "stdev([1, 2, 3])", "1"),
            f("Statistics", "var", "var(■)", "var(v)", "Sample variance", "var([1, 2, 3])", "1"),
            f("Complex", "re", "re(■)", "re(z)", "Real part", "re(3+4i)", "3"),
            f("Complex", "im", "im(■)", "im(z)", "Imaginary part", "im(3+4i)", "4"),
            f("Complex", "arg", "arg(■)", "arg(z)", "Argument, in radians", "arg(1)", "0"),
            f("Complex", "conj", "conj(■)", "conj(z)", "Complex conjugate", "conj(3+4i)", "3 − 4i"),
            f("Vectors and matrices", "det", "det(■)", "det(M)", "Determinant", "det([1, 2; 3, 4])", "−2"),
            f("Vectors and matrices", "inverse", "inverse(■)", "inverse(M)", "Inverse matrix", "inverse([2, 0; 0, 4])", "[0.5  0; 0  0.25]"),
            f("Vectors and matrices", "transpose", "transpose(■)", "transpose(M)", "Transpose", "transpose([1, 2; 3, 4])", "[1  3; 2  4]"),
            f("Vectors and matrices", "identity", "identity(■)", "identity(n)", "n×n identity matrix", "identity(2)", "[1  0; 0  1]"),
            f("Vectors and matrices", "rows", "rows(■)", "rows(M)", "Number of rows", "rows([1, 2; 3, 4])", "2"),
            f("Vectors and matrices", "columns", "columns(■)", "columns(M)", "Number of columns", "columns([1, 2; 3, 4])", "2"),
            f("Vectors and matrices", "dimension", "dimension(■)", "dimension(v)", "Number of elements of a vector", "dimension([1, 2, 3])", "3"),
            f("Vectors and matrices", "dot", "dot(■, ■)", "dot(u, v)", "Dot product", "dot([1, 2], [3, 4])", "11"),
            f("Vectors and matrices", "cross", "cross(■, ■)", "cross(u, v)", "Cross product of 3-vectors", "cross([1, 0, 0], [0, 1, 0])", "[0  0  1]"),
            f("Vectors and matrices", "norm", "norm(■)", "norm(v)", "Euclidean length", "norm([3, 4])", "5"),
            f("Calculus", "diff", "diff(■, ■)", "diff(f, x)", "Derivative", "diff(x^3, x)", "3x²"),
            f("Calculus", "integrate", "integrate(■, ■, ■, ■)", "integrate(f, a, b, x)", "Definite integral", "integrate(x^2, 0, 1, x)", null),
            f("Calculus", "antiderivative", "integrate(■, ■)", "integrate(f, x)", "Antiderivative, with its constant C", "integrate(x^2, x)", "x³ ∕ 3 + C"),
            f("Calculus", "derivative at a point", "diff(■, ■, ■, ■)", "diff(f, x, n, a)", "n-th derivative of f at x = a", "diff(x^3, x, 2, 1)", "6"),
            f("Calculus", "implicitdiff", "implicitdiff(■ = ■, ■, ■)", "implicitdiff(equation, x, y)", "dy/dx of an implicit equation, with y a function of x", "implicitdiff(x^2 + y^2 = 25, x, y)", null),
            f("Calculus", "limit", "limit(■, ■, ■)", "limit(f, a, x)", "Limit of f as x → a", "limit(sin(x)/x, 0, x)", "1"),
            f("Calculus", "taylor", "taylor(■, ■, ■, ■)", "taylor(f, [x, y], [a, b], n)", "Taylor polynomial of degree n at the point; one variable: taylor(f, x, a, n)", "taylor(e^x, x, 0, 3)", "1 + x + (1 ∕ 2) ⋅ x² + (1 ∕ 6) ⋅ x³"),
            f("Calculus", "dsolve", "dsolve(■, ■, ■)", "dsolve(equation, y0, x0)", "ODE solved in closed form, with y(x0) = y0 (the value first); order n takes [y(x0), y'(x0), …]; without values, the general solution in C1, C2, …", "dsolve(diff(y, x) = 2x, 4, 1)", "3 + x²"),
            f("Calculus", "diffeq", "diffeq(■, ■)", "diffeq(family, C)", "The differential equation of a family of curves in x and y, its constant eliminated", "diffeq(y = C*e^x, C)", "diff(y, x) = y"),
            f("Calculus", "orthogonal", "orthogonal(■, ■)", "orthogonal(family, C)", "The orthogonal trajectories of a family of curves, solved", "orthogonal(y = C*e^x, C)", "C1 = y² ∕ 2 + x"),
            f("Calculus", "dsolve system", "dsolve([■; ■], ■, ■)", "dsolve([eq1; eq2], [x0, y0], t0)", "Linear first-order ODE system with constant coefficients; the answer is a column, in the order the derivatives first appear", "dsolve([diff(x, t) = -y; diff(y, t) = x], [1, 0], 0)", "[cos(t); sin(t)]"),
            f("Vector calculus", "grad", "grad(■, ■)", "grad(f, [x, y, z])", "Gradient", "grad(x^2*y, [x, y])", "[2x ⋅ y  x²]"),
            f("Vector calculus", "dirv", "dirv(■, ■, ■, ■)", "dirv(f, [x, y], [a, b], [v1, v2]); dirv(f, [a, b], [v1, v2]) infers x, y", "Directional derivative along a vector, normalized", "dirv(x^2 + y^2, [x, y], [1, 2], [3, 4])", "4.4"),
            f("Vector calculus", "dirq", "dirq(■, ■, ■, ■)", "dirq(f, [x, y], [a, b], [c, d]); the direction is Q − P", "Directional derivative from P toward Q", "dirq(x^2 + y^2, [x, y], [1, 2], [4, 6])", "4.4"),
            f("Vector calculus", "dirr", "dirr(■, ■, ■, ■)", "dirr(f, [x, y], [a, b], θ); θ in radians", "Directional derivative along [cos θ, sin θ]", "dirr(x^2 + y^2, [x, y], [1, 2], pi/2)", "4"),
            f("Vector calculus", "dirdg", "dirdg(■, ■, ■, ■)", "dirdg(f, [x, y], [a, b], degrees)", "Directional derivative along an angle in degrees", "dirdg(x^2 + y^2, [x, y], [1, 2], 90)", "4"),
            f("Vector calculus", "tplane", "tplane(■, ■, ■)", "tplane(f, [x, y], [a, b]); the tangent plane z = f(a, b) + …", "Tangent plane to z = f(x, y) at a point", "tplane(x^2 + y^2, [x, y], [1, 2])", "z = 2x + 4y − 5"),
            f("Vector calculus", "tplanei", "tplanei(■, ■, ■)", "tplanei(F = c, [x, y, z], [a, b, c]); the point is on the surface", "Tangent plane to an implicit surface", "tplanei(x^2 + y^2 + z^2 = 14, [x, y, z], [1, 2, 3])", "2x + 4y + 6z = 28"),
            f("Vector calculus", "div", "div(■, ■)", "div([P, Q, R], [x, y, z])", "Divergence", "div([x*y, y*z, z*x], [x, y, z])", "y + z + x"),
            f("Vector calculus", "curl", "curl(■, ■)", "curl([P, Q, R], [x, y, z])", "Curl (rotor); of [P, Q] in [x, y], Q'x − P'y", "curl([-y, x, 0], [x, y, z])", "[0  0  2]"),
            f("Vector calculus", "jacobian", "jacobian(■, ■)", "jacobian([f, g], [x, y])", "Jacobian matrix", "jacobian([x*y, x + y], [x, y])", "[y  x; 1  1]"),
            f("Vector calculus", "hessian", "hessian(■, ■)", "hessian(f, [x, y])", "Hessian matrix", "hessian(x^3 + x*y^2, [x, y])", "[6x  2y; 2y  2x]"),
            f("Vector calculus", "laplacian", "laplacian(■, ■)", "laplacian(f, [x, y, z])", "Laplacian", "laplacian(x^2 + y^2 + z^2, [x, y, z])", "6"),
            f("Calculus", "sum", "sum(■, ■, ■, ■)", "sum(f, a, b, n)", "Sum of f for n = a…b", "sum(n, 1, 4, n)", "10"),
            f("Calculus", "product", "product(■, ■, ■, ■)", "product(f, a, b, n)", "Product of f for n = a…b", "product(n, 1, 4, n)", "24"),
            f("Calculus", "solve", "solve(■ = ■, ■)", "solve(equation, x)", "Roots of an equation", "solve(x^2 = 4, x)", "[−2  2]"),
            f("Logic", "if", "if(■, ■, ■)", "if(condition, then, else)", "One value or the other", "if(1 > 0, 5, 6)", "5")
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
        if (Catalog.unitList)
            return Catalog.unitList;
        const out = [];
        for (const row of UnitCatalog.rows) {
            out.push({ quantity: row.quantity, symbol: row.symbols[0], name: row.name });
            for (const listed of row.listed) {
                const prefix = Catalog.prefixNames.find((p) => listed.indexOf(p[0]) === 0 &&
                                                              listed.slice(p[0].length) === row.symbols[0]);
                out.push({ quantity: row.quantity, symbol: listed,
                           name: prefix ? prefix[1] + row.name : listed });
            }
        }
        /* the compounds the list has always offered; they parse as unit
         * expressions, and resultQuantity reads them by their dimensions */
        out.push({ quantity: "Area", symbol: "m^2", name: "square metre" });
        out.push({ quantity: "Volume", symbol: "m^3", name: "cubic metre" });
        out.push({ quantity: "Speed", symbol: "m/s", name: "metre per second" });
        out.push({ quantity: "Speed", symbol: "km/h", name: "kilometre per hour" });
        out.push({ quantity: "Acceleration", symbol: "m/s^2", name: "metre per second squared" });
        out.push({ quantity: "Acceleration", symbol: "ft/s^2", name: "foot per second squared" });
        out.push({ quantity: "Density", symbol: "kg/m^3", name: "kilogram per cubic metre" });
        out.push({ quantity: "Density", symbol: "g/cm^3", name: "gram per cubic centimetre" });
        out.push({ quantity: "Density", symbol: "lb/ft^3", name: "pound per cubic foot" });
        out.push({ quantity: "Flow", symbol: "m^3/s", name: "cubic metre per second" });
        out.push({ quantity: "Flow", symbol: "L/s", name: "litre per second" });
        Catalog.unitList = out;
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
            return "standard gravity · 9.80665 m/s²";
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
            letters.push(b(greek[i], greek[i], "Greek letter " + greek[i]));
        for (let i = 0; i < greekUpper.length; i++)
            letters.push(b(greekUpper[i], greekUpper[i], "Greek letter " + greekUpper[i]));
        return [
            { name: "Calculator", buttons: [
                b("a/b", "@fraction", "Fraction (/)"),
                b("xⁿ", "@power", "Power (^)"),
                b("√", "@sqrt", "Square root (\\)"),
                b("ⁿ√", "root(■, ■)", "n-th root"),
                b("|x|", "abs(■)", "Absolute value"),
                b("x!", "factorial(■)", "Factorial"),
                b("+", "@+", "Add"), b("−", "@-", "Subtract or negate"),
                b("×", "@*", "Multiply"), b("÷", "@/", "Divide"),
                b("( )", "@paren", "Parentheses (')"),
                b("π", "π", "Pi (Ctrl+Shift+P)"), b("e", "e", "Euler's number"),
                b("ℊ", "ℊ", "Standard gravity, 9.80665 m/s² (g alone is the gram)"),
                b("∞", "∞", "Infinity"), b("i", "i", "Imaginary unit")
            ] },
            { name: "Evaluation", buttons: [
                b(":=", "@define", "Definition (:)"),
                b("=", "@evaluate", "Evaluate (=)"),
                b("→", "@symbolic", "Work out symbolically, exact (Ctrl+.)")
            ] },
            { name: "Comparison", buttons: [
                b("=", "■ = ■", "Equal (in an equation)"),
                b("≠", "■ ≠ ■", "Not equal"),
                b("<", "■ < ■", "Less than"), b(">", "■ > ■", "Greater than"),
                b("≤", "■ ≤ ■", "Less than or equal"),
                b("≥", "■ ≥ ■", "Greater than or equal")
            ] },
            { name: "Calculus", buttons: [
                b("d/dx", "@diff", "Derivative"),
                b("∫", "@integral", "Definite integral"),
                b("Σ", "@sum", "Sum"), b("Π", "@product", "Product"),
                b("lim", "@limit", "Limit")
            ] },
            { name: "Matrix", buttons: [
                b("▦", "@matrix", "Matrix…"),
                b("Mᵀ", "transpose(■)", "Transpose"),
                b("M⁻¹", "inverse(■)", "Inverse"),
                b("|M|", "det(■)", "Determinant"),
                b("u·v", "dot(■, ■)", "Dot product"),
                b("u×v", "cross(■, ■)", "Cross product"),
                b("‖v‖", "norm(■)", "Length of a vector")
            ] },
            { name: "Functions", buttons: [
                b("sin", "sin(■)", "Sine"), b("cos", "cos(■)", "Cosine"),
                b("tan", "tan(■)", "Tangent"), b("ln", "ln(■)", "Natural logarithm"),
                b("log", "log10(■)", "Common logarithm"), b("exp", "exp(■)", "e to the power x"),
                b("f(x)…", "@function", "Insert function… (F2, Ctrl+Shift+F)")
            ] },
            { name: "Units", buttons: [
                b("m", "m", "metre"), b("kg", "kg", "kilogram"), b("s", "s", "second"),
                b("N", "N", "newton"), b("Pa", "Pa", "pascal"), b("J", "J", "joule"),
                b("W", "W", "watt"), b("K", "K", "kelvin"), b("°", "°", "degree"),
                b("A", "A", "ampere"), b("V", "V", "volt"),
                b("to", "■ to ■", "Convert: a value to a unit (2 m to ft)"),
                b("unit…", "@unit", "Insert unit… (F4, Ctrl+U)")
            ] },
            { name: "Greek", buttons: letters },
            { name: "Graph", buttons: [
                b("Plot", "@plot", "Add an X-Y plot")
            ] },
            { name: "Boolean", buttons: [
                b("∧", "■ ∧ ■", "And"), b("∨", "■ ∨ ■", "Or"),
                b("¬", "not(■)", "Not")
            ] },
            { name: "Programming", buttons: [
                b("if", "if(■, ■, ■)", "if(condition, then, else)"),
                b("mod", "mod(■, ■)", "Remainder, with the sign of the divisor"),
                b("rem", "rem(■, ■)", "Remainder, with the sign of the dividend")
            ] },
            { name: "Symbolic", buttons: [
                b("factor", "factor(■)", "Factor a polynomial or an integer"),
                b("simplify", "simplify(■)", "Simplify an expression"),
                b("expand", "expand(■)", "Expand a product or a power"),
                b("normal", "normal(■)", "Write a sum of fractions over one denominator")
            ] }
        ];
    }
}

/* The prefixes a listed unit's name takes, longest first. */
Catalog.prefixNames = [["da", "deca"], ["k", "kilo"], ["M", "mega"], ["G", "giga"],
                       ["m", "milli"], ["c", "centi"], ["μ", "micro"], ["n", "nano"]];
Catalog.unitList = null;
