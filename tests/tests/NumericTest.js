"use strict";

/*
 * Numeric: an expression's value on intervals of BigFloat, every digit shown
 * right.  The cancellations of the plan's §2.4, where a double keeps a few
 * digits or none, at 10, 15 and 30 digits; references by mpmath at 300 digits,
 * rounded with Python's decimal (mpmath's own nstr rounds twice: it said
 * ...667 for sinh(0.0001) - 0.0001, which is 1.6666666675000...02e-13), and
 * written in the general form: Qalculate's, with the trailing zeros gone.
 */
class NumericTest extends Test {

    value(source, digits) {
        return Numeric.evaluate(MathAst.parse(source), { digits: digits || 10 });
    }

    refuses(source, kind) {
        let error = null;
        try {
            this.value(source);
        } catch (e) {
            error = e;
        }
        this.Check(error instanceof NumericError, source + " is refused");
        if (error instanceof NumericError)
            this.Eq(error.kind, kind, source);
    }

    testCancellations() {
        const cases = [
            ["(1 + 0.05/31536000)^31536000", "1.051271096", "1.05127109633435", "1.05127109633435455501160300547"],
            ["1 - cos(0.001)", "0.0000004999999583", "0.000000499999958333335", "0.000000499999958333334722222197420635"],
            ["1 - cos(0.000001)", "5E−13", "0.000000000000499999999999958", "0.000000000000499999999999958333333333334722"],
            ["exp(1e-6/0.025852) - 1", "0.0000386824749", "0.000038682474899921", "0.000038682474899921007407231542839"],
            ["exp(6.62607015e-34*299792458/(1.380649e-23*300)) - 1", "0.00004796037931", "0.0000479603793123516", "0.0000479603793123515524692786823071"],
            ["1/sqrt(1 - 30^2/299792458^2) - 1", "5.006925252E−15", "0.00000000000000500692525224132", "0.00000000000000500692525224132054873412713928"],
            ["1/sqrt(1 - 3000000^2/299792458^2) - 1", "0.00005007301323", "0.0000500730132313128", "0.0000500730132313128412887412133245"],
            ["6371000 - sqrt(6371000^2 - 100^2)", "0.0007848061529", "0.000784806152928576", "0.000784806152928576416392603364718"],
            ["3.986004418e14*(1/6371000 - 1/6371001)", "9.820248946", "9.82024894566557", "9.82024894566556937925756684446"],
            ["2.5*(1 + 0.000012*0.1) - 2.5", "0.000003", "0.000003", "0.000003"],
            ["ln(101325) - ln(101320)", "0.0000493473809", "0.0000493473808977735", "0.0000493473808977734626291096231751"],
            ["sinh(0.0001) - 0.0001", "1.666666668E−13", "0.00000000000016666666675", "0.000000000000166666666750000000019841269844"],
            ["1 - cos(1e-30)", "5E−61", "5E−61", "5E−61"],
            ["(1 + 1e-12)^1e12 - e", "−1.359140914E−12", "−0.00000000000135914091422828", "−0.00000000000135914091422827673850876786253"]
        ];
        for (const [source, ten, fifteen, thirty] of cases) {
            this.Eq(this.value(source, 10).text, ten, source + " to 10");
            this.Eq(this.value(source, 15).text, fifteen, source + " to 15");
            this.Eq(this.value(source, 30).text, thirty, source + " to 30");
        }
    }

    testExact() {
        const third = this.value("1/3");
        this.Eq(third.text, "0.3333333333");
        this.Eq(third.exact, false);
        const sum = this.value("1/2 + 1/4");
        this.Eq(sum.text, "0.75");
        this.Eq(sum.exact, true);
        this.Eq(this.value("2^10").text, "1024");
        this.Eq(this.value("2^64").text, "1.844674407E19");
        this.Eq(this.value("10^400").text, "1E400");
        this.Eq(this.value("100!").text, "9.332621544E157");
        this.Eq(this.value("10!", 7).text, "3628800");
        this.Eq(this.value("50%").text, "0.5");
        this.Eq(this.value("pi", 20).text, "3.1415926535897932385");
        this.Eq(this.value("e", 20).text, "2.7182818284590452354");
    }

    /* Decision 23, provisionally: what no bits make a point is 0 at 4096. */
    testZero() {
        this.Eq(this.value("sqrt(2)^2 - 2").text, "0");
        this.Eq(this.value("cos(pi/2)").text, "0");
        this.Eq(this.value("sin(pi)").text, "0");
        this.Eq(this.value("1 - 1").text, "0");
        this.Eq(this.value("1 - 1").exact, true);
    }

    testFunctions() {
        this.Eq(this.value("sin(1e22)", 15).text, "−0.852200849767189");
        this.Eq(this.value("sin(pi/2)").text, "1");
        this.Eq(this.value("cos(0)").text, "1");
        this.Eq(this.value("atan(1)*4", 15).text, "3.14159265358979");
        this.Eq(this.value("log(8, 2)").text, "3");
        this.Eq(this.value("log10(1000)").text, "3");
        this.Eq(this.value("root(-8, 3)").text, "−2");
        this.Eq(this.value("cbrt(27)").text, "3");
        this.Eq(this.value("abs(-2.5)").text, "2.5");
        this.Eq(this.value("floor(-2.5)").text, "−3");
        this.Eq(this.value("round(2.5)").text, "3");
        this.Eq(this.value("round(-2.5)").text, "−3");
        this.Eq(this.value("cosh(0)").text, "1");
        this.Eq(this.value("tanh(1)", 15).text, "0.761594155955765");
        this.Eq(this.value("asinh(-1)", 15).text, "−0.881373587019543");
        this.Eq(this.value("acosh(2)", 15).text, "1.31695789692482");
        this.Eq(this.value("atanh(0.5)", 15).text, "0.549306144334055");
        this.Eq(this.value("asin(1)", 15).text, "1.5707963267949");
        this.Eq(this.value("acos(-1)", 15).text, "3.14159265358979");
        this.Eq(this.value("if(2 > 1, 10, 20)", 2).text, "10");
        this.Eq(this.value("(-2)^3").text, "−8");
        this.Eq(this.value("2^0.5", 15).text, "1.4142135623731");
    }

    /* A zero is any unit's (as Mathcad's): 0 + 2 m is 2 m, and a line
     * written 0 = y1 + y2 - 1 m compiles; 0 m + 2 s is still two
     * dimensions. */
    testZeroTakesAUnit() {
        this.Eq(this.value("0 + 2 m").text, "2 m");
        this.Eq(this.value("2 m - 0").text, "2 m");
        this.refuses("0 m + 2 s", "mismatch");
        const line = this.compiled("0 - (y - 1 m)", [{ name: "y", unit: "m" }]);
        this.Eq(line.fn([3]), -2);
        this.Eq(line.dims.join(" "), "1 0 0 0 0 0 0 0");
    }

    testRefusals() {
        this.refuses("1/0", "division");
        this.refuses("1/(1 - 1)", "division");
        this.refuses("ln(0)", "domain");
        this.refuses("2.5!", "domain");
        this.refuses("(1 + 2i) < 3", "unsupported");
        this.refuses("q + 1", "name");
        this.refuses("sinn(2)", "function");
    }

    /* The special functions (decision 6), every digit right: the
     * references are mpmath's at 40 digits.  An enclosure, not a guess:
     * 30 digits hold the value too. */
    testSpecial() {
        const cases = [["gamma(5)", "24"], ["gamma(0.5)", "1.77245385090552"],
                       ["gamma(-1.5)", "2.36327180120735"], ["gamma(-0.001)", "−1000.57820562936"],
                       ["gamma(1e-10)", "9999999999.42278"], ["gamma(170.6)", "9.29599595350119E305"],
                       ["gamma(1000.25)", "2.26257770643999E2565"], ["gamma(1/3)", "2.67893853470775"],
                       ["beta(2.5, 3.5)", "0.0368155389092554"], ["erf(0.5)", "0.520499877813047"],
                       ["erf(-2)", "−0.995322265018953"], ["erf(1e-8)", "0.0000000112837916709551"],
                       ["erfc(5)", "0.00000000000153745979442803"],
                       ["erfc(10)", "2.08848758376254E−45"], ["lambertw(1)", "0.567143290409784"],
                       ["lambertw(-0.2)", "−0.259171101819074"],
                       ["lambertw(-0.2, -1)", "−2.54264135777353"],
                       ["lambertw(1e10)", "20.028685413305"], ["erf(1) + erfc(1)", "1"],
                       ["zeta(2)", "1.64493406684823"], ["zeta(0.5)", "−1.46035450880959"],
                       ["zeta(-3)", "0.00833333333333333"], ["zeta(-2)", "0"], ["zeta(0)", "−0.5"],
                       ["zeta(1.001)", "1000.5772884759"], ["zeta(-7.5)", "0.00326903957260022"],
                       ["besselj(0, 1)", "0.765197686557967"], ["besselj(-1, 2)", "−0.576724807756873"],
                       ["besselj(0, 100)", "0.0199858503042231"],
                       ["besselj(5, 0.01)", "0.000000000000026041558159916"],
                       ["Si(1)", "0.946083070367183"], ["Si(1000)", "1.57023312196877"],
                       ["Ci(0.01)", "−4.02797952098239"], ["Ci(200)", "−0.00437844609302783"],
                       ["Ei(-50)", "−3.78326402955046E−24"], ["Ei(10)", "2492.22897624188"],
                       ["li(1000000)", "78627.5491594622"], ["digamma(0.5)", "−1.96351002602142"],
                       ["digamma(-2.5)", "1.10315664064524"], ["airy(10)", "0.000000000110475325528987"],
                       ["airy(-30)", "−0.0879681884568422"], ["bessely(3, 0.1)", "−5099.3323786129"],
                       ["bessely(0, 50)", "−0.0980649954700771"]];
        for (const [source, shown] of cases)
            this.Eq(this.value(source, 15).text, shown, source);
        const g = this.value("gamma(0.5)", 30);
        const root = new BigFloat("1.772453850905516027298167483341145182797549456122387", 200);
        this.Check(g.lo.Compare(root) <= 0 && g.hi.Compare(root) >= 0, "Γ(1/2) = √π inside");
        const w = this.value("erfc(12)", 30);
        /* mpmath's at 112 digits, finer than the interval (some 1e−88) */
        const tail = "1.356261169205904212780306156590417572666782233288104929912379537485356904852124632255934580073936305686387264846e-64";
        this.Check(w.lo.Compare(new BigFloat(tail, 400, "Up")) <= 0 &&
                   w.hi.Compare(new BigFloat(tail, 400, "Down")) >= 0, "erfc(12) inside");
        this.refuses("gamma(-3)", "division");
        this.refuses("gamma(0)", "division");
        /* below −1/e, the complex value, the branch −1 its conjugate */
        this.Eq(Numeric.evaluate(MathAst.parse("lambertw(-0.5)"), { digits: 15 }).text,
                "−0.794023632344689 + 0.770111750510379i");
        this.Eq(Numeric.evaluate(MathAst.parse("lambertw(-1000)"), { digits: 15 }).text,
                "5.15016302463625 + 2.66419814329052i");
        this.Eq(Numeric.evaluate(MathAst.parse("lambertw(-0.5, -1)"), { digits: 15 }).text,
                "−0.794023632344689 − 0.770111750510379i");
        this.Eq(Numeric.evaluate(MathAst.parse("lcm(4, 6, 10)"), {}).text, "60");
        this.refuses("lambertw(0.5, -1)", "domain");
        this.refuses("lambertw(1, 2)", "unsupported");
        this.refuses("gamma(2 m)", "mismatch");
        this.refuses("zeta(1)", "division");
        this.refuses("digamma(-2)", "division");
        this.refuses("Ei(0)", "division");
        this.refuses("li(1)", "division");
        this.refuses("Ci(-1)", "domain");
        this.refuses("bessely(0.5, 1)", "unsupported");
        this.refuses("besselj(2.5, 1)", "unsupported");
        /* the doubles a plot or a solver compiles */
        const near = (source, x, want, tolerance) => {
            const v = this.compiled(source, ["x"]).fn([x]);
            this.Check(Math.abs(v - want) <= tolerance * Math.abs(want), source + " at " + x + ": " + v);
        };
        near("gamma(x)", 5.5, 52.34277778455352, 1e-14);
        near("gamma(x)", -1.5, 2.3632718012073547, 1e-14);
        near("erf(x)", 2.5, 0.99959304798255504, 1e-15);
        near("erfc(x)", 5, 1.5374597944280349e-12, 1e-14);
        near("erfc(x)", 1.9, 0.0072095707647425301, 1e-12);
        near("lambertw(x)", -0.3678, -0.97936071495783, 1e-13);
        near("lambertw(x, -1)", -0.2, -2.5426413577735264, 1e-14);
        near("beta(x, 3.5)", 2.5, 0.03681553890925539, 1e-14);
        this.Check(Number.isNaN(this.compiled("gamma(x)", ["x"]).fn([-2])), "a pole is NaN");
        near("zeta(x)", 3, 1.2020569031595943, 1e-14);
        near("zeta(x)", -7.5, 0.00326903957260022, 1e-13);
        near("besselj(0, x)", 30, -0.08636798358104040, 1e-13);
        near("besselj(5, x)", 0.01, 2.6041558159915984e-14, 1e-14);
        near("Si(x)", 50, 1.5516170724859359, 1e-14);
        near("Ei(x)", -2, -0.04890051070806112, 1e-14);
        near("airy(x)", -4, -0.07026553294928952, 1e-14);
        near("bessely(2, x)", 9, -0.22675568157464337, 1e-14);
    }

    /* Complex numbers (decision 5): principal branches as Mathcad's,
     * Qalculate's and mpmath's, every digit shown right -- the references
     * are mpmath's at 50 digits -- and Mathcad's threshold, a part below
     * 10^-10 of the other left out (≈). */
    testComplex() {
        const cases = [["sqrt(-4)", "2i"], ["(-1)^0.5", "i"], ["root(-4, 2)", "2i"],
                       ["ln(-1)", "3.141592654i"], ["(-8)^(1/3)", "1 + 1.732050808i"],
                       ["root(-8, 3)", "-2"], ["asin(2)", "1.570796327 - 1.316957897i"],
                       ["acos(2)", "1.316957897i"], ["atan(2i)", "1.570796327 + 0.5493061443i"],
                       ["(1+2i)*(3-i)", "5 + 5i"], ["1/(3+4i)", "0.12 - 0.16i"],
                       ["abs(3+4i)", "5"], ["arg(-1)", "3.141592654"], ["i^i", "0.2078795764"],
                       ["sin(1+i)", "1.298457581 + 0.6349639148i"], ["(2+3i)^10", "-341525 - 145668i"],
                       ["ln(-1e-300)", "-690.7755279 + 3.141592654i"], ["(1+i)/(1-i)", "i"],
                       ["exp(1000i)", "0.5623790763 + 0.8268795405i"],
                       ["sqrt(-4) * sqrt(-9)", "-6"], ["conj(3+4i)", "3 - 4i"],
                       ["re(3+4i) + im(3+4i)", "7"], ["(3 + 4i) Ω * 2", "(6 + 8i) Ω"],
                       /* cancellation, where a double gives 1E−14 or 0 */
                       ["e^(i*pi) + 1", "0"], ["cos(1e-8*i) - 1", "5E-17"],
                       ["sqrt(-2)^2 + 2", "0"]];
        for (const [source, want] of cases)
            this.Eq(this.value(source).text.split("−").join("-"), want, source);
        const exact = this.value("sqrt(-4)");
        this.Check(!exact.approximate && exact.exact, "√−4 is exactly 2i");
        this.Eq(exact.ast.type, "binary", "drawn as 2 i");
        const threshold = this.value("(1 + 1e-10*i)^2 - 1");
        this.Eq(threshold.text, "0.0000000002i", "the real part, 10^-10 of the other, left out");
        this.Check(threshold.approximate, "and the answer says so");
        const matrix = this.value("[1 + i, 2]");
        this.Eq(matrix.text, "[(1 + i)  2]");
    }

    /* The corpus' units, conversions and errors (tests/parity/cases.json),
     * whose references are the units' definitions, in SI: the value to 25
     * digits, the dimensions, and a conversion's unit. */
    testUnitsCorpus() {
        const path = Path.Join(Application.Directory, "parity", "cases.json");
        const cases = File.LoadJson(path).cases.filter((c) =>
            c.group === "units" || c.group === "conversions" || c.group === "errors");
        this.Check(cases.length >= 100, "the corpus has its unit cases: " + cases.length);
        const tolerance = new BigFloat("1e-24", 256);
        for (const c of cases) {
            const source = c.source.replace(new Regex(/\s*=\s*$/), "");
            let result = null, error = null;
            try {
                result = Numeric.evaluate(MathAst.parse(source), { digits: 25 });
            } catch (e) {
                error = e;
            }
            if (c.reference.error) {
                this.Check(error instanceof NumericError, source + " is refused");
                continue;
            }
            this.Check(result !== null, source + ": " + (error && error.message));
            if (!result)
                continue;
            this.Eq(result.dims.join(" "), c.reference.dims, source + " dims");
            const ref = new BigFloat(c.reference.value, 256);
            const off = result.si.lo.Sub(ref, 256).Abs();
            const scale = ref.Sign === 0 ? new BigFloat(1, 256) : ref.Abs();
            this.Check(off.Compare(scale.Mul(tolerance, 256)) <= 0,
                       source + ": " + result.si.lo.ToText(30) + " != " + c.reference.value);
            if (c.reference.unit)
                this.Eq(result.unit, c.reference.unit, source + " unit");
        }
    }

    testUnitsShown() {
        this.Eq(this.value("3 psi").text, "20684.27188 Pa");
        this.Eq(this.value("60 mph to km/h").text, "96.56064 km ∕ h");
        this.Eq(this.value("68 °F to °C").text, "20 °C");
        this.Eq(this.value("20 °C - 10 °C").text, "10 K");
        /* a temperature is shown in the system's (K), as Units.format does */
        this.Eq(this.value("20 °C + 5 K").text, "298.15 K");
        this.Eq(this.value("20 °C + 5 K to °C").text, "25 °C");
        this.Eq(this.value("1 hp to W", 20).text, "745.69987158227022 W");
        this.Eq(this.value("3 kg * 9.8 m/s^2").text, "29.4 N");
        this.Eq(this.value("1 kN", 4).text, "1000 N");
        this.Eq(Numeric.evaluate(MathAst.parse("1 kN"), { digits: 4, prefixes: true }).text, "1 kN");
        this.Eq(Numeric.evaluate(MathAst.parse("1 m"), { digits: 4, system: "US" }).text, "3.281 ft");
        this.Eq(this.value("sqrt(4 m^2)").text, "2 m");
        this.Eq(this.value("2 m / 4 m").text, "0.5");
        this.Eq(this.value("1 rpm to Hz").text, "0.01666666667 Hz");
        this.Eq(this.value("1 Hz to rad/s").text, "6.283185307 rad ∕ s");
        this.Eq(this.value("1 Hz to rpm").text, "60 rpm");
        this.Eq(this.value("1 rad/s to Hz").text, "0.1591549431 Hz");
        this.Eq(this.value("90 ° to rad", 15).text, "1.5707963267949 rad");
        this.Eq(this.value("asin(1) to °").text, "90°");
        this.Eq(this.value("2 to °").text, "114.591559°");
        this.Eq(this.value("c * 1 s", 9).text, "299792458 m");
        this.refuses("2 m to s", "conversion");
        this.refuses("2 m + 3", "mismatch");
        this.refuses("20 °C + 5 °C", "affine");
        this.refuses("2 * 20 °C", "affine");
        this.refuses("sin(2 m)", "mismatch");
        this.refuses("1 m / 0 s", "division");
    }

    compiled(source, variables, options) {
        return Numeric.compile(MathAst.parse(source), variables, options);
    }

    /* Compiled's corpus, at points: the same doubles. */
    testCompileAgreesWithCompiled() {
        const sources = ["sqrt(x^2 + y^2) + sin(x)*cos(y)", "exp(-(x^2 + y^2)) + x/(1 + y^2)",
                         "log(x, 2) + log10(y)", "round(x) - floor(y) + ceil(x*y)",
                         "if(x > y, x, y)", "atan(x/y) + asin(y/10)", "(x - y)^3 / (1 + x^2)",
                         "tanh(x) + cosh(y) - sinh(x*y/10)", "root(x, 3) + cbrt(y)", "2x + 3y",
                         "abs(x - y)^0.5", "x % y + 5%"];
        const points = [[1.5, 2.25], [0.1, 3], [7, 0.5], [2.5, -1.5], [9.75, 4.125]];
        let compared = 0;
        for (const source of sources) {
            const old = Compiled.of(source, () => null);
            const compiled = this.compiled(source, ["x", "y"]);
            if (!old)
                continue;   /* Compiled does not read it (a postfix %) */
            compared++;
            for (const [x, y] of points) {
                const a = old(x, y, 0), b = compiled.fn([x, y]);
                const same = (a === null && !Number.isFinite(b)) ||
                             (a !== null && Math.abs(a - b) <= 1e-12 * Math.max(1, Math.abs(a)));
                this.Check(same, source + " at " + x + ", " + y + ": " + a + " != " + b);
            }
        }
        this.Check(compared >= 10, "compared " + compared + " sources");
        this.Eq(this.compiled("x % y + 5%", ["x", "y"]).fn([50, 2]), 1.05);
    }

    testCompileUnits() {
        const newton = this.compiled("x*3 m/s^2 - 6 N", [{ name: "x", unit: "kg" }]);
        this.Eq(newton.fn([2]), 0);
        this.Eq(newton.dims.join(" "), "1 1 -2 0 0 0 0 0");
        /* an ODE's state in km and its x in min: the slope in SI */
        const decay = this.compiled("-y", [{ name: "y", unit: "km" }, { name: "x", unit: "min" }]);
        this.Eq(decay.fn([1, 0]), -1000);
        this.Eq(decay.dims.join(" "), "1 0 0 0 0 0 0 0");
        /* two temperatures: a difference, in K (decision 25) */
        const temperature = this.compiled("T - 20 °C", [{ name: "T", unit: "°C" }]);
        this.Check(Math.abs(temperature.fn([30]) - 10) < 1e-12, "30 °C - 20 °C");
        this.refusesToCompile("T - 20 °C", [{ name: "T", unit: "K" }], "affine");
        this.Eq(this.compiled("x * 1 hp", ["x"]).fn([1]), 745.69987158227022);
        this.refusesToCompile("x + 2 m", ["x"], "mismatch");
        this.refusesToCompile("sin(x)", [{ name: "x", unit: "m" }], "mismatch");
        this.refusesToCompile("sinn(x)", ["x"], "function");
        this.refusesToCompile("x + q", ["x"], "name");
    }

    testCompilePaperNames() {
        const constant = (name) => name === "k" ? 3
                                 : name === "g0" ? { value: 9.81, dims: Units.unit("m/s^2").dims }
                                 : null;
        const scaled = this.compiled("k*x^2 - 12", ["x"], { constant: constant });
        this.Eq(scaled.fn([2]), 0);
        const weight = this.compiled("x * g0", [{ name: "x", unit: "kg" }], { constant: constant });
        this.Check(Math.abs(weight.fn([2]) - 19.62) < 1e-12, "2 kg * g0");
        this.Eq(weight.dims.join(" "), "1 1 -2 0 0 0 0 0");
        const saved = Compiled.functions;
        Compiled.functions = new Map([["f", { params: ["t"], node: MathAst.parse("t^2 + 1") }]]);
        try {
            this.Eq(this.compiled("f(x) - 1", ["x"]).fn([3]), 9);
        } finally {
            Compiled.functions = saved;
        }
        /* a variable named like a unit is the variable */
        this.Eq(this.compiled("m^2", ["m"]).fn([3]), 9);
        /* the domain is NaN, not a throw: a solver gives the seed up */
        this.Check(Number.isNaN(this.compiled("sqrt(x)", ["x"]).fn([-1])), "sqrt(-1)");
    }

    refusesToCompile(source, variables, kind) {
        let error = null;
        try {
            this.compiled(source, variables);
        } catch (e) {
            error = e;
        }
        this.Check(error instanceof NumericError, source + " is refused");
        if (error instanceof NumericError)
            this.Eq(error.kind, kind, source);
    }

    /* A name is evaluated once per run: a chain that reuses its names does
     * not double at each step, and a cycle is an error, not a stack. */
    testNameChains() {
        const names = new Map([["a0", "1.0001"]]);
        for (let i = 1; i <= 30; i++)
            names.set("a" + i, "a" + (i - 1) + " * a" + (i - 1));
        const watch = new Stopwatch().Start();
        const r = Numeric.evaluate(MathAst.parse("a20"), { names: names, digits: 10 });
        watch.Stop();
        this.Eq(r.text, "3.441915971E45");   /* 1.0001^(2^20), mpmath */
        this.Check(watch.Elapsed < 200, "a chain of 20 squarings in " + watch.Elapsed + " ms");
        let error = null;
        try {
            Numeric.evaluate(MathAst.parse("p"),
                             { names: new Map([["p", "q + 1"], ["q", "p * 2"]]) });
        } catch (e) {
            error = e;
        }
        this.Check(error instanceof NumericError && error.message.indexOf("circular") >= 0,
                   String(error && error.message));
    }

    /* The catalog's elementary functions, Qalculate's meanings: mod has the
     * sign of n, rem the sign of a, frac is x - trunc(x). */
    testElementary() {
        const cases = [["mod(-7, 3)", "2"], ["rem(-7, 3)", "-1"], ["mod(7, 3)", "1"],
                       ["trunc(-2.7)", "-2"], ["frac(-2.25)", "-0.25"], ["frac(2.75)", "0.75"],
                       ["sgn(-3)", "-1"], ["sgn(0)", "0"], ["gcd(462, 1071)", "21"],
                       ["lcm(4, 6)", "12"], ["binomial(5, 2)", "10"],
                       ["binomial(50, 25)", "1.264106064E14"], ["factorial(5)", "120"],
                       ["hypot(3, 4)", "5"], ["hypot(1e200, 1e200)", "1.414213562E200"],
                       ["min(1.5, 2)", "1.5"], ["max(1.5, 2, -3)", "2"],
                       ["hypot(3 m, 4 m)", "5 m"], ["mod(7 m, 3 m)", "1 m"],
                       ["max(1 m, 30 cm)", "1 m"], ["trunc(2.7 s)", "2 s"]];
        for (const [source, want] of cases)
            this.Eq(this.value(source).text.split("−").join("-"), want, source);
        this.refuses("gcd(2.5, 3)", "domain");
        this.refuses("mod(1, 0)", "division");
        this.refuses("hypot(3 m, 4 s)", "mismatch");
        /* compiled, for the solvers and plots: the same values in doubles */
        const compiled = [["mod(x, 3)", -7, 2], ["rem(x, 3)", -7, -1], ["frac(x)", -2.25, -0.25],
                          ["sgn(x)", -3, -1], ["gcd(x, 1071)", 462, 21], ["binomial(x, 2)", 5, 10],
                          ["hypot(x, 4)", 3, 5], ["max(x, 2, -3)", 1.5, 2]];
        for (const [source, x, want] of compiled)
            this.Eq(this.compiled(source, ["x"]).fn([x]), want, source);
    }

    /* Matrices and vectors, on intervals: Qalculate's spelling, decimals. */
    testMatrices() {
        const cases = [["[1, 2; 3, 4] * 2", "[2  4; 6  8]"],
                       ["inverse([2, 0; 0, 4])", "[0.5  0; 0  0.25]"],
                       ["inverse([1, 2; 3, 4])", "[-2  1; 1.5  -0.5]"],
                       ["[1, 2; 3, 4]^-1", "[-2  1; 1.5  -0.5]"],
                       ["transpose([1, 2; 3, 4])", "[1  3; 2  4]"],
                       ["[1, 2; 3, 4] * [5; 6]", "[17; 39]"],
                       ["[1 m, 2 m] + [3 cm, 4 cm]", "[(1.03 m)  (2.04 m)]"],
                       ["[1, 2] * 2 m", "[(2 m)  (4 m)]"],
                       ["cross([1, 0, 0], [0, 1, 0])", "[0  0  1]"],
                       ["identity(2)", "[1  0; 0  1]"], ["[1, 2; 3, 4]^2", "[7  10; 15  22]"],
                       ["[1, 2; 3, 4]^0", "[1  0; 0  1]"],
                       ["sqrt([4, 9])", "[2  3]"], ["abs([-3, 4])", "[3  4]"],
                       ["[1, 2] + 3", "[4  5]"], ["[2, 4] / 2", "[1  2]"],
                       ["det([1, 2; 3, 4])", "-2"], ["det([2, 1; 1, 3])", "5"],
                       ["det([1, 2; 2, 4])", "0"], ["det([1/3, 2/3; 1, 2])", "0"],
                       ["det([0, 1; 1, 0])", "-1"],
                       ["det([2, 0, 1; 1, 3, 2; 1, 1, 1])", "0"], ["det([2, 0, 1; 1, 3, 2; 1, 1, 2])", "6"],
                       ["mean([1, 2, 3, 10])", "4"], ["mean([1 m, 2 m])", "1.5 m"],
                       ["median([3, 1, 2])", "2"], ["median([1, 2, 3, 4])", "2.5"],
                       ["var([1, 2, 3])", "1"], ["stdev([1, 2, 3])", "1"],
                       ["stdev([2, 4, 4, 4, 5, 5, 7, 9])", "2.138089935"],
                       ["min([3, 1, 2])", "1"], ["max([3, 1, 2])", "3"],
                       ["norm([1, 2, 2])", "3"], ["norm([3 m, 4 m])", "5 m"],
                       ["dot([1, 2, 3], [4, 5, 6])", "32"], ["dot([1 m, 2 m], [3, 4])", "11 m"],
                       ["rows([1, 2, 3])", "1"], ["columns([1, 2; 3, 4])", "2"],
                       ["dimension([1, 2, 3])", "3"]];
        for (const [source, want] of cases)
            this.Eq(this.value(source).text.split("−").join("-"), want, source);
        const third = this.value("[1/3, 2]");
        this.Eq(third.text, "[0.3333333333  2]");
        this.Check(third.approximate, "a rounded element marks the matrix ≈");
        this.Eq(third.ast.type, "matrix");
        /* what it does not read is the calculator's, not an error of its own */
        /* a number over a vector is cell by cell */
        this.Eq(this.value("2 / [2, 4]").text, "[1  0.5]");
        for (const source of ["inverse([1, 2; 2, 4])", "[1, 2] * [3, 4]", "2 / [1, 2; 3, 4]",
                              "[1, 2; 3, 4] + [1, 2]", "det([2 m, 0; 0, 4 m])",
                              "[1, 2; 3, 4] to cm", "dimension([1, 2; 3, 4])"])
            this.refuses(source, "unsupported");
    }

    /* Insert > Unit's SI line: every catalog unit in base units, the way
     * InsertUnitForm.baseText asks for it. */
    testCatalogBase() {
        for (const entry of Catalog.units) {
            const r = Numeric.evaluate(MathAst.parse("1 " + entry.symbol + " to base"),
                                       { digits: 10 });
            this.Check(r.text.length > 0, entry.symbol);
        }
        const base = (symbol) => Numeric.evaluate(MathAst.parse("1 " + symbol + " to base"),
                                                  { digits: 10 }).text;
        this.Eq(base("lb"), "0.45359237 kg");
        this.Eq(base("N"), "1 kg⋅m ∕ s²");
        this.Eq(base("hp"), "745.6998716 kg⋅m² ∕ s³");
        this.Eq(base("°C"), "274.15 K");
    }

    testNames() {
        const names = new Map([["a", "2"], ["b", "a^2 + 1"]]);
        const r = Numeric.evaluate(MathAst.parse("b * 3"), { names: names, digits: 3 });
        this.Eq(r.text, "15");
    }
}
