/*
 * Engine -- the calculation half of Math Papper.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 *
 * A worksheet is evaluated top to bottom: a region whose text is
 * `name := expression` evaluates the expression and keeps its text as the
 * value of `name`; every later expression has those names substituted before
 * Qalculate sees it.  That is deliberately the simplest thing that carries
 * units: Qalculate prints `6 N`, and `(6 N)` parses back into a later
 * expression, so a definition is a value and not a special object.
 *
 * The substitution is textual and the value is Qalculate's text.  It handles
 * engineering formulas with units, and it does not handle function
 * definitions (`f(x) := ...`) or names with non-ASCII letters -- both are for
 * the native worksheet mode this slice does not have yet.
 */
"use strict";

export class Engine {

    constructor() {
        this.variables = {};
    }

    reset() {
        this.variables = {};
    }

    /* `name := rhs`, or null for an expression.  Only a plain identifier is a
     * name in this version; `f(x)` is refused with a sentence. */
    static definition(source) {
        const at = source.indexOf(":=");
        if (at < 0)
            return null;

        const name = source.slice(0, at).trim();
        const rhs  = source.slice(at + 2).trim();

        if (!Engine.identifier(name))
            throw new Error(`"${name}" is not a variable name (only letters, digits and _)`);
        if (!rhs)
            throw new Error(`"${name}" has no expression after :=`);
        return { name: name, rhs: rhs };
    }

    static identifier(text) {
        if (!text.length)
            return false;
        const first = text[0];
        if (!Engine.start(first))
            return false;
        for (let i = 1; i < text.length; i++)
            if (!Engine.part(text[i]))
                return false;
        return true;
    }

    static start(c) {
        return (c >= "a" && c <= "z") || (c >= "A" && c <= "Z") || c === "_";
    }

    static part(c) {
        return Engine.start(c) || (c >= "0" && c <= "9");
    }

    /* A trailing `=` is Mathcad's "show the value" and not Qalculate's
     * equality; strip it, but not the `=` of `:=`, `>=`, `<=` or `!=`. */
    static expression(source) {
        let text = source.trim();
        if (text.length && text[text.length - 1] === "=" &&
            !Engine.endsWith(text, ":=") && !Engine.endsWith(text, ">=") &&
            !Engine.endsWith(text, "<=") && !Engine.endsWith(text, "!="))
            text = text.slice(0, -1).trim();
        return text;
    }

    static endsWith(text, suffix) {
        return text.length >= suffix.length &&
               text.slice(text.length - suffix.length) === suffix;
    }

    /*
     * Replace whole identifiers with the text their name holds, outside
     * quotes.  `skip` is the plot's independent variable: `x` in a plot is
     * never the worksheet's `x`.
     */
    static substitute(text, variables, skip) {
        let out = "", i = 0, quote = "";

        while (i < text.length) {
            const c = text[i];

            if (quote) {
                out += c;
                if (c === quote)
                    quote = "";
                i++;
                continue;
            }
            if (c === '"' || c === "'") {
                quote = c;
                out += c;
                i++;
                continue;
            }
            if (Engine.start(c)) {
                let j = i + 1;
                while (j < text.length && Engine.part(text[j]))
                    j++;
                const word = text.slice(i, j);
                if (word !== skip && Dictionary.Has(variables, word))
                    out += "(" + variables[word] + ")";
                else
                    out += word;
                i = j;
                continue;
            }
            out += c;
            i++;
        }
        return out;
    }

    /* Qalculate writes a negative number with U+2212; JavaScript's Number
     * reads ASCII.  A plot sample has to be a number. */
    static asciiMinus(text) {
        let out = "";
        for (let i = 0; i < text.length; i++)
            out += text[i] === "−" ? "-" : text[i];
        return out;
    }

    static finite(value) {
        return typeof value === "number" && value === value &&
               value !== Infinity && value !== -Infinity;
    }

    static message(error) {
        if (error && error.message)
            return String(error.message);
        return String(error);
    }

    /* Evaluate one source string.  Answers { Text, Approximate, Definition,
     * Name, Empty }, and throws with a sentence when it cannot. */
    evaluate(source) {
        if (typeof Qalculate === "undefined" || !Qalculate.Available)
            throw new Error("Qalculate is not available: build qalculate.so or install the library");

        const text = typeof source === "string" ? source.trim() : "";
        if (!text)
            return { Text: "", Approximate: false, Definition: false, Name: "", Empty: true };

        const definition = Engine.definition(text);
        const expression = definition ? definition.rhs : Engine.expression(text);
        if (!expression)
            throw new Error("there is nothing to calculate");

        const substituted = Engine.substitute(expression, this.variables, "");

        let result;
        try {
            result = Qalculate.Eval(substituted, {
                Format: "text",
                Timeout: 1000,
                Precision: 10
            });
        } catch (error) {
            throw new Error(Engine.message(error));
        }

        if (result.Error) {
            let messages = [];
            for (let i = 0; i < result.Messages.length; i++)
                messages.push(result.Messages[i].Text);
            throw new Error(messages.length ? messages.join("; ")
                                            : "the expression could not be calculated");
        }
        if (!result.Text)
            throw new Error("the expression has no result");

        if (definition)
            this.variables[definition.name] = result.Text;

        return {
            Text: result.Text,
            Approximate: result.Approximate === true,
            Definition: definition !== null,
            Name: definition ? definition.name : "",
            Empty: false
        };
    }

    /* Evaluate every math region of a document in order, storing `result`,
     * `error`, `definition` and `name` on the region itself. */
    evaluateDocument(document) {
        this.reset();

        for (let i = 0; i < document.regions.length; i++) {
            const region = document.regions[i];
            if (region.type !== "math")
                continue;

            region.result      = "";
            region.error       = "";
            region.definition  = false;
            region.name        = "";
            region.approximate = false;

            try {
                const answer = this.evaluate(region.source);
                region.result      = answer.Text;
                region.definition  = answer.Definition;
                region.name        = answer.Name;
                region.approximate = answer.Approximate;
            } catch (error) {
                region.error = Engine.message(error);
            }
        }
        return document;
    }

    /* Numeric samples of `expression` over [xmin, xmax], for a plot.  A
     * sample that does not answer a number (a unit, a pole, a syntax error)
     * is null, which the plotter breaks the line at. */
    sample(expression, xmin, xmax, count) {
        if (!Engine.finite(xmin) || !Engine.finite(xmax))
            throw new Error("the plot needs a finite range");
        if (xmax === xmin)
            xmax = xmin + 1;
        if (count === undefined)
            count = 240;
        count = Math.floor(count);
        if (count < 2)
            count = 2;
        if (count > 1000)
            count = 1000;

        const variables = {};
        for (const name in this.variables)
            if (name !== "x")
                variables[name] = this.variables[name];

        const withoutX = Engine.substitute(expression, variables, "x");
        const answers = [];

        for (let i = 0; i < count; i++) {
            const x = xmin + (xmax - xmin) * i / (count - 1);
            const source = Engine.substitute(withoutX, { x: String(x) }, "");

            try {
                const result = Qalculate.Eval(source, {
                    Format: "text",
                    Timeout: 200,
                    Precision: 10
                });
                if (result.Error) {
                    answers.push(null);
                    continue;
                }
                const value = Number(Engine.asciiMinus(result.Text));
                answers.push(Engine.finite(value) ? value : null);
            } catch (error) {
                answers.push(null);
            }
        }
        return answers;
    }
}
