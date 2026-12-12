"use strict";

/*
 * Formatter: an interval written as the region asks.  ResultFormat's modes
 * on exact values agree with ResultFormat applied to the same values in
 * doubles, where a double's rounding cannot differ (twelve-digit values, no
 * ties); the carries, the trailing zeros, value±error and the tree.
 */
class FormatterTest extends Test {

    shown(source, format, digits) {
        return Numeric.evaluate(MathAst.parse(source),
                                { digits: digits || 10, format: ResultFormat.of(format) });
    }

    /* A minus is − in the Formatter and - in ResultFormat's toFixed. */
    plain(text) {
        return new Regex(/-/g).Replace(String(text), "−");
    }

    testAgreesWithResultFormat() {
        let seed = 12345;
        const next = () => {
            seed = (seed * 1103515245 + 12345) % 2147483648;
            return seed;
        };
        const formats = [];
        for (const mode of ["decimal", "scientific", "engineering"])
            for (const places of [0, 1, 2, 4])
                for (const trailing of [false, true])
                    formats.push({ mode: mode, places: places, trailing: trailing });
        formats.push({ mode: "general", places: 3, threshold: 3 });
        let compared = 0;
        for (let i = 0; i < 300; i++) {
            /* twelve significant digits, from 1e-8 to 1e12, either sign */
            let mantissa = String(100000000000 + next() % 900000000000);
            const exponent = next() % 21 - 8;
            const negative = next() % 2 === 1;
            const text = (negative ? "-" : "") + mantissa[0] + "." + mantissa.slice(1) +
                         "e" + exponent;
            const value = Number(text);
            for (const f of formats) {
                const format = ResultFormat.of(f);
                if (format.mode === "general" && Math.abs(value) < Math.pow(10, format.threshold))
                    continue;   /* ResultFormat keeps Qalculate's own text there */
                const expected = this.plain(ResultFormat.text(String(value), format));
                const got = this.shown(text, f, 12).text;
                this.Eq(got, expected, text + " " + JSON.stringify(f));
                compared++;
            }
        }
        this.Check(compared > 5000, "compared " + compared);
    }

    testCarries() {
        const d3 = { mode: "decimal", places: 3, trailing: true };
        this.Eq(this.shown("9.9996", d3).text, "10.000");
        this.Eq(this.shown("9.9996", { mode: "decimal", places: 3 }).text, "10");
        this.Eq(this.shown("0.0004", d3).text, "0.000");
        this.Eq(this.shown("0.0006", d3).text, "0.001");
        this.Eq(this.shown("-0.0004", { mode: "decimal", places: 3 }).text, "0");
        const e2 = { mode: "engineering", places: 2, trailing: true };
        this.Eq(this.shown("999.9996", e2).text, "1.00×10^3");
        this.Eq(this.shown("12345", e2).text, "12.35×10^3");
        this.Eq(this.shown("0.0012345", e2).text, "1.23×10^−3");
        this.Eq(this.shown("123", e2).text, "123.00");
        const s2 = { mode: "scientific", places: 2, trailing: true };
        this.Eq(this.shown("9.996", s2).text, "1.00×10^1");
        this.Eq(this.shown("-0.000123456", s2).text, "−1.23×10^−4");
    }

    /* A tie is rounded on the exact value, away from zero; a double's
     * toFixed rounds 1.005 to 1.00 because the double is below 1.005. */
    testTies() {
        this.Eq(this.shown("1.005", { mode: "decimal", places: 2 }).text, "1.01");
        this.Eq(this.shown("0.125", { mode: "decimal", places: 2 }).text, "0.13");
        this.Eq(this.shown("-2.5", { mode: "decimal", places: 0 }).text, "−3");
    }

    testGeneral() {
        this.Eq(this.shown("200/3").text, "66.66666667");
        this.Eq(this.shown("1/3").text, "0.3333333333");
        this.Eq(this.shown("0.1 + 0.2").text, "0.3");
        this.Eq(this.shown("2^64").text, "1.844674407E19");
        this.Eq(this.shown("1 - cos(0.000001)", null, 10).text, "5E−13");
        this.Eq(this.shown("1 - cos(0.000001)", null, 15).text, "0.000000000000499999999999958");
        this.Eq(this.shown("-1/3", null, 4).text, "−0.3333");
        this.Eq(this.shown("1 - 1").text, "0");
        this.Eq(this.shown("2^64", { mode: "general", places: 2, threshold: 3 }).text,
                "1.84×10^19");
        this.Eq(this.shown("999", { mode: "general", places: 2, threshold: 3 }).text, "999");
    }

    testUnitsKeepTheirText() {
        this.Eq(this.shown("1500 W * 2 h", { mode: "engineering", places: 1 }).text,
                "10.8×10^6 J");
        this.Eq(this.shown("3 psi", { mode: "decimal", places: 1 }).text, "20684.3 Pa");
    }

    /* What 4096 bits cannot settle is value±error; here the ceiling is
     * lowered so 1 - cos(1e-30) (5e-61) cannot be told from 0. */
    testPlusMinus() {
        const ceiling = Numeric.maxBits;
        Numeric.maxBits = 128;
        try {
            const r = this.shown("1 - cos(1e-30)");
            this.Check(r.text.indexOf("±") > 0, r.text);
            this.Eq(r.digits, 0);
            this.Eq(r.ast.op, "±");
        } finally {
            Numeric.maxBits = ceiling;
        }
    }

    testTree() {
        const r = this.shown("-0.0015 m", { mode: "scientific", places: 1 });
        this.Eq(r.text, "−1.5×10^−3 m");
        this.Eq(r.ast.type, "binary");
        this.Eq(r.ast.implicit, true);
        this.Eq(r.ast.left.type, "unary");
        this.Eq(r.ast.left.arg.op, "×");
        this.Eq(r.ast.left.arg.right.right.type, "unary");
        this.Eq(MathAst.source(r.ast.right), "m");
        this.Eq(this.shown("2^64").ast.right.right.text, "19");
        this.Eq(this.shown("42").ast.text, "42");
    }
}
