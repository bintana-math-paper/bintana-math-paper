/*
 * ResultFormat -- how a calculated result is displayed.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 *
 * A result keeps its value; only its spelling changes.  The settings are
 * per region and saved with it, so a paper can show one line in decimal and
 * another in engineering notation without re-evaluating either.
 */
"use strict";

export class ResultFormat {

    static modeName(value) {
        if (value === "decimal" || value === "scientific" ||
            value === "engineering")
            return value;
        return "general";
    }

    static whole(value, fallback, low, high) {
        let number = Math.floor(Number(value));
        if (!(number === number) || number < low)
            number = fallback;
        if (number > high)
            number = high;
        return number;
    }

    /* A saved or declared setting, normalised; null means the default. */
    static of(value) {
        if (!value || typeof value !== "object")
            return null;
        return {
            mode: ResultFormat.modeName(value.mode),
            places: ResultFormat.whole(value.places, 3, 0, 12),
            threshold: ResultFormat.whole(value.threshold, 3, 0, 15),
            trailing: value.trailing === true
        };
    }

    /* The leading number of a result, and what follows it (` N`, ` m/s^2`).
     * A fraction or a relation is left alone: reformatting `1/3 ≈ 0.333`
     * would be a different result, not a different spelling. */
    static leading(text) {
        let i = 0;
        const source = String(text === undefined || text === null ? "" : text);
        if (source[i] === "−" || source[i] === "-")
            i++;
        const start = i;
        while (i < source.length && source[i] >= "0" && source[i] <= "9")
            i++;
        let digits = i - start;
        if (source[i] === ".") {
            i++;
            const before = i;
            while (i < source.length && source[i] >= "0" && source[i] <= "9")
                i++;
            digits += i - before;
        }
        if (!digits)
            return null;
        if (source[i] === "e" || source[i] === "E") {
            let j = i + 1;
            if (source[j] === "+" || source[j] === "-" || source[j] === "−")
                j++;
            const before = j;
            while (j < source.length && source[j] >= "0" && source[j] <= "9")
                j++;
            if (j > before)
                i = j;
        }
        const raw = new Regex(/−/).Replace(source.slice(0, i), "-", 1);
        const value = Number(raw);
        if (!Number.isFinite(value))
            return null;
        return { value: value, rest: source.slice(i) };
    }

    /* The characters that begin another operand or a relation, so what starts
     * with one is not a unit: `+ 57/125` (an exact side), `∕ 3` (a fraction),
     * `= 3`, `≈ 0.33`.  Anything else -- a letter, µ, Ω, °, %, $ -- may be a
     * unit or a suffix. */
    static operatorStart(c) {
        if (!c)
            return false;
        return "+-*/=<>≈≤≥≠∕·×−()[]{},;:^\u00b1".indexOf(c) >= 0;
    }

    static trimZeros(text) {
        const at = text.indexOf("×10^");
        const head = at >= 0 ? text.slice(0, at) : text;
        const tail = at >= 0 ? text.slice(at) : "";
        if (head.indexOf(".") < 0)
            return text;
        let clean = head;
        while (clean.length && clean[clean.length - 1] === "0")
            clean = clean.slice(0, -1);
        if (clean.length && clean[clean.length - 1] === ".")
            clean = clean.slice(0, -1);
        return clean + tail;
    }

    static scientific(value, places) {
        if (value === 0)
            return "0";
        let exponent = Math.floor(Math.log(Math.abs(value)) / Math.LN10);
        let mantissa = value / Math.pow(10, exponent);
        /* A value just below the next power of ten rounds up to 10 (or a
         * binary log puts 1000 at exponent 2): carry it. */
        if (Math.abs(mantissa) >= 10 - 0.5 * Math.pow(10, -places)) {
            exponent++;
            mantissa = value / Math.pow(10, exponent);
        }
        return mantissa.toFixed(places) + "×10^" + exponent;
    }

    static engineering(value, places) {
        if (value === 0)
            return "0";
        let exponent = Math.floor(Math.log(Math.abs(value)) / Math.LN10);
        exponent = Math.floor(exponent / 3) * 3;
        let mantissa = value / Math.pow(10, exponent);
        /* The same carry, three decades at a time: 999.9995 → 1×10^3. */
        if (Math.abs(mantissa) >= 1000 - 0.5 * Math.pow(10, -places)) {
            exponent += 3;
            mantissa = value / Math.pow(10, exponent);
        }
        /* An exponent of zero is no exponent at all: engineering writes a
         * value between one and a thousand as it is. */
        if (exponent === 0)
            return mantissa.toFixed(places);
        return mantissa.toFixed(places) + "×10^" + exponent;
    }

    /* One result's text with the format applied.  The unit or suffix is kept
     * exactly as Qalculate wrote it. */
    static text(text, format) {
        if (!format || typeof text !== "string" || !text)
            return text;
        const parsed = ResultFormat.leading(text);
        if (!parsed)
            return text;
        const rest = parsed.rest;
        /* Only a number with a unit (or nothing) after it is a number to
         * format; `1/3 ≈ 0.333` and `x = 3` keep their source. */
        if (rest && !(rest[0] === " " || rest[0] === "\t" ||
                      rest[0] === "\n"))
            return text;
        const unit = new Regex(/^[ \t]+/).Replace(rest, "", 1);
        /* What follows the number is a unit or a suffix (` m/s`, ` Ω`, ` %`),
         * not another operand or a relation: `123 + 57 ∕ 125 = 123.456` is an
         * exact side and `1 ∕ 3 ≈ 0.333` a fraction, and both keep their
         * source.  A unit may begin with a symbol the source uses -- µ (the
         * prefixes Qalculate writes), Ω, Å, ° -- which is why the first
         * character is tested against what cannot begin one, not against a
         * list of letters. */
        if (unit && ResultFormat.operatorStart(unit[0]))
            return text;

        const value = parsed.value;
        if (!Number.isFinite(value))
            return text;
        let mode = format.mode;
        if (mode === "general") {
            if (value !== 0 &&
                Math.abs(value) >= Math.pow(10, format.threshold))
                mode = "scientific";
            else
                return text;
        }
        let out;
        if (mode === "decimal")
            out = value.toFixed(format.places);
        else if (mode === "engineering")
            out = ResultFormat.engineering(value, format.places);
        else
            out = ResultFormat.scientific(value, format.places);
        if (!format.trailing)
            out = ResultFormat.trimZeros(out);
        return out + rest;
    }
}
