/*
 * Engine -- the calculation half of Math Papper.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 *
 * A paper is evaluated top to bottom.  A region whose text is
 * `name := expression` is a definition and goes to Qalculate.Define; every
 * later expression is evaluated by Qalculate, which already knows the names
 * and their units.  That is a real variable table (libqalculate's), not a
 * textual substitution: `mass := 2 kg` followed by `mass*3 m/s^2` is the
 * quantity `6 N`, and a function such as `f(x) := x^2` is a function.
 *
 * `Reset` before each pass is what makes a deleted or edited definition
 * disappear.  Qalculate rebuilds its calculator on the first call after it,
 * so the system definitions are read again and no user name survives.
 *
 * The one substitution left is the plot's independent `x`: it is replaced
 * with a number in the expression, so a worksheet variable called `x` does
 * not stop `sin(x)` from being a curve.
 */
"use strict";

export class Engine {

    /* `name := rhs`, or null for an expression.  The left side may be a
     * plain name or a function signature: `f(x)`, `f(x, y)`. */
    static definition(source) {
        const at = source.indexOf(":=");
        if (at < 0)
            return null;

        const name = source.slice(0, at).trim();
        const rhs  = source.slice(at + 2).trim();

        if (!Engine.leftSide(name))
            throw new Error(`"${name}" is not a variable or function name`);
        if (!rhs)
            throw new Error(`"${name}" has no expression after :=`);
        return { name: name, rhs: rhs };
    }

    static leftSide(text) {
        if (Engine.identifier(text))
            return true;

        const open = text.indexOf("(");
        if (open <= 0 || text[text.length - 1] !== ")")
            return false;
        if (!Engine.identifier(text.slice(0, open)))
            return false;

        const inside = text.slice(open + 1, text.length - 1).trim();
        if (!inside)
            return true;
        const parameters = inside.split(",");
        for (let i = 0; i < parameters.length; i++)
            if (!Engine.identifier(parameters[i].trim()))
                return false;
        return true;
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

    /* Replace whole identifiers with a value, outside quotes.  Used for the
     * plot's `x`; the worksheet's names are Qalculate's now. */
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
                if (word !== skip && variables[word] !== undefined)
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

    static options() {
        return { Format: "text", Timeout: 1000, Precision: 10 };
    }

    /* Qalculate 5.12 added LaTeX output.  It is a second evaluation, so only
     * ask when the library can answer; older builds did not have the method. */
    static latexAvailable() {
        if (typeof Qalculate === "undefined" || !Qalculate.Available ||
            typeof Qalculate.Latex !== "function")
            return false;
        const parts = Qalculate.Version.split(".");
        return Number(parts[0]) * 100 + Number(parts[1]) >= 512;
    }

    /* Evaluate one source string.  A definition goes through Define and a
     * trailing `=` through the expression form; both answer the same shape. */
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

        let result;
        try {
            if (definition)
                result = Qalculate.Define(definition.name, expression, Engine.options());
            else
                result = Qalculate.Eval(expression, Engine.options());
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

        let latex = "";
        if (!definition && Engine.latexAvailable()) {
            try {
                latex = Qalculate.Latex(expression, {
                    Precision: 10, Timeout: 1000, Fraction: "fraction"
                });
            } catch (error) {
                latex = "";
            }
        }

        return {
            Text: result.Text,
            Latex: latex,
            Approximate: result.Approximate === true,
            Definition: definition !== null,
            Name: definition ? definition.name : "",
            Empty: false
        };
    }

    /* Evaluate every math region of a document in order, storing `result`,
     * `error`, `definition` and `name` on the region itself. */
    evaluateDocument(document) {
        try {
            Qalculate.Reset();
        } catch (error) {
            for (let i = 0; i < document.regions.length; i++) {
                const region = document.regions[i];
                if (region.type !== "math")
                    continue;
                region.result = "";
                region.error = Engine.message(error);
                region.definition = false;
                region.name = "";
                region.latex = "";
                region.approximate = false;
            }
            return document;
        }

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
                region.latex       = answer.Latex || "";
                region.definition  = answer.Definition;
                region.name        = answer.Name;
                region.approximate = answer.Approximate;
            } catch (error) {
                region.error = Engine.message(error);
            }
        }
        return document;
    }

    /* Numeric samples of `expression` over [xmin, xmax], for a plot.  The
     * expression's own names are Qalculate's; only `x` is substituted, with a
     * number, so the curve is the curve. */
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

        const withoutX = Engine.substitute(expression, {}, "x");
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
