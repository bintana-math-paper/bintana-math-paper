/*
 * Mathml -- a formula as MathML, and a paper as HTML that renders it.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 *
 * The source stays authoritative: `MathAst` is parsed and written as
 * presentation MathML.  The HTML export shows each formula's source beside
 * its MathML, which is the point: a browser with MathML support (Firefox,
 * Safari) renders the formula independently of this application.
 */
"use strict";

export class Mathml {

    static escape(text) {
        let out = String(text === undefined || text === null ? "" : text);
        out = out.split("&").join("&amp;");
        out = out.split("<").join("&lt;");
        out = out.split(">").join("&gt;");
        out = out.split('"').join("&quot;");
        return out;
    }

    static operator(op, implicit) {
        if (implicit)
            return "&#x2062;";
        if (op === "*")
            return "&#x22C5;";
        if (op === "-")
            return "&#x2212;";
        if (op === "<=")
            return "&#x2264;";
        if (op === ">=")
            return "&#x2265;";
        if (op === "!=")
            return "&#x2260;";
        if (op === "≈")
            return "&#x2248;";
        return Mathml.escape(op);
    }

    static binary(node) {
        if (node.op === "/")
            return "<mfrac>" + Mathml.node(node.left) +
                   Mathml.node(node.right) + "</mfrac>";
        if (node.op === "^")
            return "<msup>" + Mathml.node(node.left) +
                   Mathml.node(node.right) + "</msup>";
        return "<mrow>" + Mathml.node(node.left) + "<mo>" +
               Mathml.operator(node.op, node.implicit) + "</mo>" +
               Mathml.node(node.right) + "</mrow>";
    }

    static arguments(args) {
        const parts = [];
        for (let i = 0; i < args.length; i++)
            parts.push(Mathml.node(args[i]));
        return parts.join("<mo>,</mo>");
    }

    static call(node) {
        const args = node.args || [];
        if (node.name === "cases" && node.args.length === 1 &&
            node.args[0].type === "matrix")
            return Mathml.cases(node.args[0]);
        if (node.name === "align" && node.args.length === 1 &&
            node.args[0].type === "matrix")
            return Mathml.align(node.args[0]);
        if (node.name === "sqrt" && args.length >= 1)
            return "<msqrt>" + Mathml.node(args[0]) + "</msqrt>";
        if (node.name === "root" && args.length >= 2)
            return "<mroot>" + Mathml.node(args[0]) +
                   Mathml.node(args[1]) + "</mroot>";
        if (node.name === "binomial" && args.length === 2)
            return "<mrow><mo>(</mo><mfrac linethickness=\"0\">" +
                   Mathml.node(args[0]) + Mathml.node(args[1]) +
                   "</mfrac><mo>)</mo></mrow>";
        if (node.name === "abs" && args.length >= 1)
            return "<mrow><mo>|</mo>" + Mathml.node(args[0]) +
                   "<mo>|</mo></mrow>";
        if (node.name === "exp" && args.length === 1)
            return "<msup><mi>e</mi><mrow>" + Mathml.node(args[0]) +
                   "</mrow></msup>";
        if (node.name === "integrate" &&
            (args.length === 4 || args.length === 2 || args.length === 1)) {
            let lower = null, upper = null, variable = "<mi>x</mi>";
            if (args.length === 4) {
                lower = Mathml.node(args[1]);
                upper = Mathml.node(args[2]);
                variable = Mathml.node(args[3]);
            } else if (args.length === 2) {
                /* the antiderivative (Engine.calculusSource) */
                variable = Mathml.node(args[1]);
            }
            const sign = lower
                ? "<msubsup><mo>&#x222B;</mo>" + lower + upper + "</msubsup>"
                : "<mo>&#x222B;</mo>";
            return "<mrow>" + sign + Mathml.node(args[0]) +
                   "<mo>d</mo>" + variable + "</mrow>";
        }
        if ((node.name === "sum" || node.name === "product") &&
            args.length >= 3) {
            const sign = node.name === "sum" ? "&#x2211;" : "&#x220F;";
            const lower = args.length >= 4
                        ? "<mrow>" + Mathml.node(args[3]) + "<mo>=</mo>" +
                          Mathml.node(args[1]) + "</mrow>"
                        : Mathml.node(args[1]);
            return "<mrow><munderover><mo>" + sign + "</mo>" +
                   lower + Mathml.node(args[2]) +
                   "</munderover>" + Mathml.node(args[0]) + "</mrow>";
        }
        if (node.name === "diff" && args.length >= 2 && args.length <= 3) {
            let top = "<mo>d</mo>";
            let bottom = "<mrow><mo>d</mo>" + Mathml.node(args[1]) +
                         "</mrow>";
            if (args.length >= 3) {
                top = "<msup>" + top + Mathml.node(args[2]) + "</msup>";
                bottom = "<msup>" + bottom + Mathml.node(args[2]) + "</msup>";
            }
            return "<mrow><mfrac>" + top + bottom + "</mfrac>" +
                   Mathml.node(args[0]) + "</mrow>";
        }
        if (node.name === "log" && args.length >= 2)
            return "<mrow><msub><mi>log</mi>" + Mathml.node(args[1]) +
                   "</msub><mo>(</mo>" + Mathml.node(args[0]) +
                   "<mo>)</mo></mrow>";
        if (node.name === "limit" && args.length >= 3) {
            const parts = MathAst.limitParts(args);
            let point = Mathml.node(parts.point);
            if (parts.rest && parts.rest.length) {
                const side = MathAst.source(parts.rest[0]).split(" ").join("");
                if (side === "1" || side === "-1" || side === "+1")
                    point = "<msup>" + Mathml.node(parts.point) + "<mo>" +
                            (side === "-1" ? "−" : "+") + "</mo></msup>";
            }
            return "<mrow><munder><mo>lim</mo><mrow>" +
                   Mathml.node(parts.variable) + "<mo>&#x2192;</mo>" +
                   point + "</mrow></munder>" +
                   Mathml.node(parts.body) + "</mrow>";
        }
        if (node.name === "matrix" && args.length >= 2)
            return Mathml.matrixCall(args);
        return "<mrow><mi>" + Mathml.escape(node.name) + "</mi><mo>(</mo>" +
               "<mrow>" + Mathml.arguments(args) + "</mrow>" +
               "<mo>)</mo></mrow>";
    }

    static matrixCall(args) {
        const rows = Math.max(1, Math.floor(Number(args[0].text || 1)));
        const columns = Math.max(1, Math.floor(Number(args[1].text || 1)));
        const cells = args.slice(2);
        let out = "<mrow><mo>[</mo><mtable>";
        for (let r = 0; r < rows; r++) {
            out += "<mtr>";
            for (let c = 0; c < columns; c++) {
                const at = r * columns + c;
                out += "<mtd>" + Mathml.node(cells[at]) + "</mtd>";
            }
            out += "</mtr>";
        }
        return out + "</mtable><mo>]</mo></mrow>";
    }

    static matrix(node) {
        let out = "<mrow><mo>[</mo><mtable>";
        for (let r = 0; r < node.rows.length; r++) {
            out += "<mtr>";
            for (let c = 0; c < node.rows[r].length; c++)
                out += "<mtd>" + Mathml.node(node.rows[r][c]) + "</mtd>";
            out += "</mtr>";
        }
        return out + "</mtable><mo>]</mo></mrow>";
    }

    /* A cases block is the structure a browser renders natively: a stretchy
     * left brace beside a table, without a special element. */
    static cases(matrix) {
        let out = "<mrow><mo fence=\"true\" stretchy=\"true\">{</mo>" +
                  "<mtable columnalign=\"left\" columnspacing=\"1.5em\" " +
                  "rowspacing=\"0.8em\">";
        for (let r = 0; r < matrix.rows.length; r++) {
            out += "<mtr>";
            for (let c = 0; c < matrix.rows[r].length; c++)
                out += "<mtd>" + Mathml.node(matrix.rows[r][c]) + "</mtd>";
            out += "</mtr>";
        }
        return out + "</mtable></mrow>";
    }

    /* An aligned derivation is a table with an equals column; the class is
     * the marker the importer reads back. */
    static align(matrix) {
        let out = "<mtable class=\"mathpaper-align\" " +
                  "columnalign=\"right center left\" " +
                  "columnspacing=\"0.6em\" rowspacing=\"0.6em\">";
        for (let r = 0; r < matrix.rows.length; r++) {
            const row = matrix.rows[r];
            out += "<mtr>";
            if (row.length === 1) {
                out += "<mtd columnspan=\"3\">" + Mathml.node(row[0]) +
                       "</mtd>";
            } else {
                out += "<mtd>" +
                       (row[0] && row[0].type !== "empty"
                        ? Mathml.node(row[0]) : "") + "</mtd>";
                out += "<mtd><mo>=</mo></mtd>";
                out += "<mtd>" +
                       (row[1] && row[1].type !== "empty"
                        ? Mathml.node(row[1]) : "") + "</mtd>";
            }
            out += "</mtr>";
        }
        return out + "</mtable>";
    }

    static node(node) {
        if (!node)
            return "<mspace width=\"0.5em\"/>";
        if (node.type === "num")
            return "<mn>" + Mathml.escape(node.text) + "</mn>";
        if (node.type === "sym") {
            const at = node.name.indexOf("_");
            if (at > 0 && at < node.name.length - 1)
                return "<msub><mi>" + Mathml.escape(node.name.slice(0, at)) +
                       "</mi><mi mathvariant=\"normal\">" +
                       Mathml.escape(node.name.slice(at + 1)) + "</mi></msub>";
            return "<mi>" + Mathml.escape(MathLayout.shownName(node.name)) +
                   "</mi>";
        }
        if (node.type === "unit")
            return "<mi mathvariant=\"normal\">" +
                   Mathml.escape(node.name) + "</mi>";
        if (node.type === "empty")
            return "<mspace width=\"0.5em\"/>";
        if (node.type === "group")
            return "<mrow><mo>(</mo>" + Mathml.node(node.value) +
                   "<mo>)</mo></mrow>";
        if (node.type === "unary")
            return "<mrow><mo>" + Mathml.operator(node.op, false) + "</mo>" +
                   Mathml.node(node.arg) + "</mrow>";
        if (node.type === "postfix")
            return "<mrow>" + Mathml.node(node.arg) + "<mo>" +
                   Mathml.escape(node.op) + "</mo></mrow>";
        if (node.type === "binary")
            return Mathml.binary(node);
        if (node.type === "convert")
            return "<mrow>" + Mathml.node(node.value) +
                   "<mo>to</mo>" + Mathml.node(node.unit) + "</mrow>";
        if (node.type === "call")
            return Mathml.call(node);
        if (node.type === "matrix")
            return Mathml.matrix(node);
        if (node.type === "subscript")
            return "<msub>" + Mathml.node(node.arg) +
                   Mathml.node(node.sub) + "</msub>";
        /* an element is drawn as a subscript; the class tells the import
         * it is v[i], not the name v_i */
        if (node.type === "range") {
            const parts = node.args.map((a) => Mathml.node(a));
            const last = parts.pop();
            return "<mrow>" + parts.join("<mo>,</mo>") + "<mo>..</mo>" + last + "</mrow>";
        }
        if (node.type === "index")
            return "<msub class=\"index\">" + Mathml.node(node.arg) + "<mrow>" +
                   node.args.map((a) => Mathml.node(a)).join("<mo>,</mo>") +
                   "</mrow></msub>";
        if (node.type === "assign") {
            const lhs = node.lhs.indexOf("(") >= 0
                      ? "<mtext>" + Mathml.escape(node.lhs) + "</mtext>"
                      : "<mi>" + Mathml.escape(node.lhs) + "</mi>";
            return "<mrow>" + lhs + "<mo>:=</mo>" +
                   Mathml.node(node.value) + "</mrow>";
        }
        if (node.type === "eval")
            return "<mrow>" + Mathml.node(node.value) +
                   (node.arrow ? "<mo>→</mo>" : "<mo>=</mo>") + "</mrow>";
        return "<mtext>" + Mathml.escape(node.text || node.name || "") +
               "</mtext>";
    }

    static parse(source) {
        try {
            return MathAst.parse(source);
        } catch (error) {
            if (typeof MathLatex !== "undefined" &&
                MathLatex.looksLike(source)) {
                try {
                    return MathLatex.parse(source);
                } catch (latexError) {
                    return null;
                }
            }
            return null;
        }
    }

    static math(source) {
        return Mathml.mathWith(source, "block");
    }

    static mathWith(source, display) {
        const node = Mathml.parse(source);
        const body = node
            ? Mathml.node(node)
            : "<merror><mtext>" + Mathml.escape(source) + "</mtext></merror>";
        return "<math xmlns=\"http://www.w3.org/1998/Math/MathML\" " +
               "display=\"" + display + "\">" + body + "</math>";
    }

    static inlineMath(source) {
        return Mathml.mathWith(source, "inline");
    }

    static text(source, rich) {
        const text = String(source || "");
        if (!rich) {
            const blocks = text.split("\n\n");
            const out = [];
            for (let i = 0; i < blocks.length; i++) {
                const block = blocks[i].trim();
                if (block)
                    out.push("<p>" + Mathml.escape(block).split("\n").join("<br>") +
                             "</p>");
            }
            return out.join("\n");
        }
        const model = Rich.parse(text, true);
        const maths = Array.isArray(model.maths) ? model.maths : [];
        const lines = model.text.split("\n");
        const colors = Array.isArray(model.colors) ? model.colors : [];
        const bgs = Array.isArray(model.bgs) ? model.bgs : [];
        const out = [];
        const targetAt = (offset) => {
            for (let k = 0; k < model.links.length; k++)
                if (model.links[k].start <= offset &&
                    offset < model.links[k].end)
                    return model.links[k].target;
            return null;
        };
        const mathAtStart = (offset) => {
            for (let k = 0; k < maths.length; k++)
                if (maths[k].start === offset)
                    return maths[k];
            return null;
        };
        const nextMathStart = (offset, end) => {
            let next = end;
            for (let k = 0; k < maths.length; k++)
                if (maths[k].start > offset && maths[k].start < next)
                    next = maths[k].start;
            return next;
        };
        let at = 0;
        let ordinal = 0;
        for (let l = 0; l < lines.length; l++) {
            const line = lines[l];
            const end = at + line.length;
            let marker = "";
            if (model.bullets[l]) {
                marker = "• ";
                ordinal = 0;
            } else if (model.numbers && model.numbers[l]) {
                ordinal++;
                marker = ordinal + ". ";
            } else {
                ordinal = 0;
            }
            let body = "";
            let i = at;
            while (i < end) {
                const math = mathAtStart(i);
                if (math && math.end <= end) {
                    body += Mathml.inlineMath(math.source);
                    i = math.end;
                    continue;
                }
                const mark = model.marks[i] || 0;
                const color = colors[i] || "";
                const bg = bgs[i] || "";
                const target = targetAt(i);
                const nextMath = nextMathStart(i, end);
                let j = i + 1;
                while (j < end && j < nextMath &&
                       (model.marks[j] || 0) === mark &&
                       (colors[j] || "") === color &&
                       (bgs[j] || "") === bg && targetAt(j) === target)
                    j++;
                let value = Mathml.escape(model.text.slice(i, j));
                if (target)
                    value = "<a href=\"" + Mathml.escape(target) + "\">" +
                            value + "</a>";
                if (mark & Rich.Underline)
                    value = "<u>" + value + "</u>";
                if (mark & Rich.Strike)
                    value = "<s>" + value + "</s>";
                if (mark & Rich.Superscript)
                    value = "<sup>" + value + "</sup>";
                if (mark & Rich.Subscript)
                    value = "<sub>" + value + "</sub>";
                if (color || bg) {
                    let style = "";
                    if (color)
                        style += "color:" + color + ";";
                    if (bg)
                        style += "background:" + bg + ";";
                    value = "<span style=\"" + style + "\">" + value +
                            "</span>";
                }
                if (mark & Rich.Italic)
                    value = "<em>" + value + "</em>";
                if (mark & Rich.Bold)
                    value = "<strong>" + value + "</strong>";
                body += value;
                i = j;
            }
            out.push(marker + body);
            at = end + 1;
        }
        return "<p>" + out.join("<br>") + "</p>";
    }

    static inlineText(source, rich) {
        if (!rich)
            return Mathml.escape(String(source || ""));
        let body = Mathml.text(source, true);
        if (body.indexOf("<p>") === 0 && body.endsWith("</p>") &&
            body.indexOf("</p>\n<p>") < 0)
            body = body.slice(3, -4);
        return body;
    }

    static region(region) {
        const write = Mathml.kinds.get(region.type);
        return write ? write(region) : "";
    }

    static document(document) {
        const titleRegion = Document.titleRegion(document);
        const titleHtml = titleRegion
                        ? Mathml.inlineText(titleRegion.source || "",
                                            titleRegion.rich === true)
                        : Mathml.escape(Document.titleText(document) || "Math Papper");
        let out = "<!DOCTYPE html>\n<html lang=\"en\">\n<head>\n" +
                  "<meta charset=\"utf-8\">\n" +
                  "<title>" + Mathml.escape(Document.titleText(document) || "Math Papper") +
                  "</title>\n<style>\n" +
                  "body { font-family: sans-serif; margin: 2em; max-width: 70em; }\n" +
                  ".region { border-bottom: 1px solid #ddd; padding: .6em 0; }\n" +
                  ".source, .result { font-family: monospace; color: #555; white-space: pre-wrap; }\n" +
                  ".result { color: #111; }\n" +
                  ".error { color: #a51d2d; font-family: monospace; }\n" +
                  "math { font-size: 1.4em; }\n" +
                  "pre { white-space: pre-wrap; }\n" +
                  "</style>\n</head>\n<body>\n<h1>" +
                  titleHtml + "</h1>\n" +
                  "<p class=\"source\">Each formula is shown as its source and " +
                  "as MathML. Open this file in a browser with MathML support " +
                  "(Firefox or Safari) and compare the two.</p>\n";
        if (typeof TextFlow !== "undefined")
            TextFlow.resolve(document);
        for (let i = 0; i < document.regions.length; i++) {
            const region = document.regions[i];
            if (region.type === "text" && region._flow &&
                region._flow.head !== undefined &&
                region._flow.head !== i)
                continue;
            out += Mathml.region(region) + "\n";
        }
        return out + "</body>\n</html>\n";
    }

    /* ------------------------------------------------------------ import */

    static decode(text) {
        let out = "", i = 0;
        const source = String(text);
        while (i < source.length) {
            if (source[i] !== "&") {
                out += source[i++];
                continue;
            }
            const semi = source.indexOf(";", i + 1);
            if (semi < 0) {
                out += source[i++];
                continue;
            }
            const entity = source.slice(i + 1, semi);
            let value = "";
            if (entity === "lt") value = "<";
            else if (entity === "gt") value = ">";
            else if (entity === "amp") value = "&";
            else if (entity === "quot") value = '"';
            else if (entity === "apos") value = "'";
            else if (Dictionary.Has(Mathml.entities, entity))
                value = Dictionary.Get(Mathml.entities, entity);
            else if (entity.length > 1 && entity[0] === "#") {
                const hex = entity[1] === "x" || entity[1] === "X";
                const code = Number.parseInt(entity.slice(hex ? 2 : 1), hex ? 16 : 10);
                if (Engine.finite(code) && code >= 0 && code <= 0x10FFFF)
                    value = String.fromCodePoint(code);
            }
            if (value) {
                out += value;
                i = semi + 1;
            } else {
                out += source[i++];
            }
        }
        return Mathml.plainMathText(out);
    }

    /* The plain character of a Mathematical Alphanumeric Symbol: the styles
     * of Latin letters, digits and Greek letters a pasted MathML may use
     * instead of a plain x, 1 or alpha. */
    static plainMathCode(cp) {
        const latin = [0x1D400, 0x1D434, 0x1D468, 0x1D49C, 0x1D4D0,
                       0x1D504, 0x1D538, 0x1D56C, 0x1D5A0, 0x1D5D4,
                       0x1D608, 0x1D63C, 0x1D670];
        for (let i = 0; i < latin.length; i++) {
            const start = latin[i];
            if (cp >= start && cp < start + 52) {
                const at = cp - start;
                return String.fromCharCode(at < 26 ? 65 + at : 97 + at - 26);
            }
        }
        const digits = [0x1D7CE, 0x1D7D8, 0x1D7E2, 0x1D7EC, 0x1D7F6];
        for (let i = 0; i < digits.length; i++)
            if (cp >= digits[i] && cp < digits[i] + 10)
                return String.fromCharCode(48 + cp - digits[i]);
        const greek = [0x1D6A8, 0x1D6E2, 0x1D71C, 0x1D756, 0x1D790];
        for (let i = 0; i < greek.length; i++)
            if (cp >= greek[i] && cp < greek[i] + 58)
                return Mathml.mathGreek[cp - greek[i]];
        if (cp === 0x1D7CA) return "Ϝ";
        if (cp === 0x1D7CB) return "ϝ";
        const letterlike = [[0x210E, "h"], [0x210A, "g"], [0x212F, "e"],
                            [0x2134, "o"], [0x2102, "C"], [0x210D, "H"],
                            [0x2115, "N"], [0x2119, "P"], [0x211A, "Q"],
                            [0x211D, "R"], [0x2124, "Z"], [0x212C, "B"],
                            [0x2130, "E"], [0x2131, "F"], [0x210B, "H"],
                            [0x2110, "I"], [0x2112, "L"], [0x2133, "M"],
                            [0x211B, "R"], [0x212D, "C"], [0x210C, "H"],
                            [0x2111, "I"], [0x211C, "R"], [0x2128, "Z"]];
        for (const [code, plain] of letterlike)
            if (cp === code)
                return plain;
        return null;
    }

    static plainMathText(text) {
        const source = String(text);
        let out = "";
        for (let i = 0; i < source.length;) {
            const cp = source.codePointAt(i);
            const plain = Mathml.plainMathCode(cp);
            out += plain !== null ? plain : String.fromCodePoint(cp);
            i += cp > 0xFFFF ? 2 : 1;
        }
        return out;
    }

    static tagName(tag) {
        let i = 0;
        while (i < tag.length && tag[i] !== " " && tag[i] !== "\t" &&
               tag[i] !== "\n" && tag[i] !== "\r")
            i++;
        let name = tag.slice(0, i);
        const colon = name.indexOf(":");
        if (colon >= 0)
            name = name.slice(colon + 1);
        return name;
    }

    static attribute(attrs, name) {
        const at = attrs.indexOf(name + "=");
        if (at < 0)
            return "";
        let i = at + name.length + 1;
        const quote = attrs[i];
        if (quote !== '"' && quote !== "'")
            return "";
        const end = attrs.indexOf(quote, i + 1);
        return end < 0 ? "" : attrs.slice(i + 1, end);
    }

    static tokens(text) {
        const tokens = [];
        let i = 0;
        while (i < text.length) {
            const lt = text.indexOf("<", i);
            if (lt < 0) {
                const rest = text.slice(i);
                if (rest.trim())
                    tokens.push({ text: Mathml.decode(rest) });
                break;
            }
            if (lt > i) {
                const part = text.slice(i, lt);
                if (part.trim())
                    tokens.push({ text: Mathml.decode(part) });
            }
            if (text.slice(lt, lt + 9) === "<![CDATA[") {
                const end = text.indexOf("]]>", lt + 9);
                if (end < 0)
                    throw new Error("MathML: a CDATA section is not closed");
                tokens.push({ text: text.slice(lt + 9, end) });
                i = end + 3;
                continue;
            }
            const gt = text.indexOf(">", lt + 1);
            if (gt < 0)
                throw new Error("MathML: a tag is not closed");
            let tag = text.slice(lt + 1, gt).trim();
            if (tag.indexOf("!--") === 0) {
                const end = text.indexOf("-->", lt + 4);
                i = end < 0 ? text.length : end + 3;
                continue;
            }
            if (tag[0] === "/") {
                tokens.push({ close: Mathml.tagName(tag.slice(1).trim()) });
            } else {
                const self = tag[tag.length - 1] === "/";
                if (self)
                    tag = tag.slice(0, -1).trim();
                tokens.push({ open: Mathml.tagName(tag), attrs: tag, self: self });
            }
            i = gt + 1;
        }
        return tokens;
    }

    static xml(text) {
        const root = { name: "root", attrs: "", children: [], text: "" };
        const stack = [root];
        const tokens = Mathml.tokens(text);
        for (let t = 0; t < tokens.length; t++) {
            const token = tokens[t];
            if (token.open) {
                const node = { name: token.open, attrs: token.attrs,
                               children: [], text: "" };
                stack[stack.length - 1].children.push(node);
                if (!token.self)
                    stack.push(node);
            } else if (token.close) {
                for (let i = stack.length - 1; i > 0; i--) {
                    if (stack[i].name === token.close) {
                        stack.length = i;
                        break;
                    }
                }
            } else if (token.text) {
                stack[stack.length - 1].text += token.text;
            }
        }
        return root;
    }

    static findMath(node) {
        if (node.name === "math")
            return node;
        for (let i = 0; i < node.children.length; i++) {
            const found = Mathml.findMath(node.children[i]);
            if (found)
                return found;
        }
        return null;
    }

    static operatorText(text) {
        let value = String(text).trim();
        if (value === "\u2212") value = "-";
        if (value === "\u00b7" || value === "\u22c5" || value === "\u2217" ||
            value === "\u2219" || value === "\u2062")
            value = "*";
        if (value === "\u00f7" || value === "\u2215")
            value = "/";
        if (value === "\u2223" || value === "\u2758")
            value = "|";
        if (value === "\u2064")
            value = "+";
        if (value === "\u2061" || value === "\u2063")
            value = "";
        if (value === "\u2264") value = "<=";
        if (value === "\u2265") value = ">=";
        if (value === "\u2260") value = "!=";
        if (value === "\u2261")
            throw new Error("MathML: the identity/congruence sign ≡ has no linear form");
        if (value === "\u00b1" || value === "\u2213")
            throw new Error("MathML: the plus-or-minus sign " + value +
                            " has no linear form");
        if (value === "\u2248") value = "≈";
        return value;
    }

    static cell(node) {
        if (node.name === "mtd" || node.name === "mrow")
            return Mathml.row(node);
        return Mathml.sourceNode(node);
    }

    static alignTable(node) {
        const rows = [];
        for (let r = 0; r < node.children.length; r++) {
            const row = node.children[r];
            if (row.name !== "mtr") {
                rows.push(Mathml.sourceNode(row));
                continue;
            }
            const cells = [];
            for (let c = 0; c < row.children.length; c++)
                if (row.children[c].name === "mtd")
                    cells.push(row.children[c]);
            if (!cells.length) {
                rows.push("");
            } else if (cells.length === 1) {
                rows.push(Mathml.sourceNode(cells[0]));
            } else {
                const left = Mathml.sourceNode(cells[0]);
                const right = cells.length >= 3
                            ? Mathml.sourceNode(cells[2])
                            : Mathml.sourceNode(cells[1]);
                rows.push(left + ", " + right);
            }
        }
        return "[" + rows.join("; ") + "]";
    }

    /* A MathJax/KaTeX `aligned` table: right and left columns whose right
     * cell begins with its equals sign (`= 1`), mapped to the paper's
     * align matrix of left and right content. */
    static externalAlign(table) {
        const rows = [];
        for (let r = 0; r < table.children.length; r++) {
            const row = table.children[r];
            if (row.name !== "mtr") {
                rows.push(Mathml.sourceNode(row).trim());
                continue;
            }
            const cells = [];
            for (let c = 0; c < row.children.length; c++)
                if (row.children[c].name === "mtd")
                    cells.push(Mathml.cell(row.children[c]).trim());
            if (cells.length === 1) {
                rows.push(cells[0]);
                continue;
            }
            const left = cells.length ? cells[0] : "";
            let right = cells.length >= 2 ? cells[1] : "";
            if (right.indexOf("=") === 0)
                right = right.slice(1).trim();
            rows.push(left + ", " + right);
        }
        return "[" + rows.join("; ") + "]";
    }

    static table(node) {
        const rows = [];
        for (let r = 0; r < node.children.length; r++) {
            const row = node.children[r];
            if (row.name !== "mtr") {
                rows.push(Mathml.sourceNode(row));
                continue;
            }
            const cells = [];
            for (let c = 0; c < row.children.length; c++)
                cells.push(Mathml.cell(row.children[c]));
            rows.push(cells.join(", "));
        }
        return "[" + rows.join("; ") + "]";
    }

    /* Accents above a symbol that decorate it rather than raise it to a
     * power: hat, bar, dot, tilde and vector arrows. */
    static accentText(text) {
        return ["^", "ˆ", "\u0302", "¯", "‾", "\u0304", "˙", "\u02d9",
                "\u0307", "¨", "\u00a8", "\u0308", "~", "˜", "\u0303",
                "→", "\u20d7", "←", "↔"].indexOf(String(text).trim()) >= 0;
    }

    static isDerivativeSymbol(node) {
        if (!node || (node.name !== "mi" && node.name !== "mo"))
            return false;
        const text = Mathml.decode(node.text).trim();
        return text === "d" || text === "∂" || text === "\u2202" || text === "partial";
    }

    /* A derivative written as a fraction of differentials: `df/dx`,
     * `d^2 f/dx^2`, `∂f/∂x`, or the exporter's `d^2/dx^2` over its subject.
     * Returns the parts after the leading d/∂ and the order, or null. */
    static derivativePart(node) {
        if (!node)
            return null;
        let order = "", core = node;
        if (node.name === "msup" && node.children.length >= 2) {
            order = Mathml.sourceNode(node.children[1]);
            core = node.children[0];
        }
        if (core.name === "mrow") {
            const parts = core.children;
            if (!parts.length)
                return null;
            const first = parts[0];
            if (first.name === "msup" && first.children.length >= 2 &&
                Mathml.isDerivativeSymbol(first.children[0])) {
                if (!order)
                    order = Mathml.sourceNode(first.children[1]);
            } else if (!Mathml.isDerivativeSymbol(first))
                return null;
            return { order: order, rest: parts.slice(1) };
        }
        if (core.name === "msup" && core.children.length >= 2 &&
            Mathml.isDerivativeSymbol(core.children[0])) {
            if (!order)
                order = Mathml.sourceNode(core.children[1]);
            return { order: order, rest: [] };
        }
        if (Mathml.isDerivativeSymbol(core))
            return { order: order, rest: [] };
        return null;
    }

    static derivative(node, children, i) {
        if (!node || node.name !== "mfrac" || node.children.length !== 2)
            return null;
        const top = Mathml.derivativePart(node.children[0]);
        if (!top)
            return null;
        const bottom = Mathml.derivativePart(node.children[1]);
        if (!bottom || !bottom.rest.length)
            return null;
        let variableNode = bottom.rest.length === 1
                         ? bottom.rest[0]
                         : { name: "mrow", children: bottom.rest };
        let variable = Mathml.sourceNode(variableNode).trim();
        let order = top.order || bottom.order;
        if (bottom.rest.length === 1 && bottom.rest[0].name === "msup" &&
            bottom.rest[0].children.length >= 2) {
            variable = Mathml.sourceNode(bottom.rest[0].children[0]).trim();
            if (!order)
                order = Mathml.sourceNode(bottom.rest[0].children[1]);
        }
        if (!variable)
            return null;
        const subject = top.rest.length
                      ? Mathml.row({ children: top.rest })
                      : Mathml.row({ children: children.slice(i + 1) });
        if (!subject)
            return null;
        return { text: "diff(" + subject + ", " + variable +
                       (order ? ", " + order : "") + ")",
                 end: top.rest.length ? i + 1 : children.length };
    }

    /* `call` produced from children[from] while the children before it and
     * after `end` stay around it: an equation's `f =` before a derivative or
     * an integral, or `+ 2` after a differential. */
    static joinRow(children, from, call, end) {
        const parts = [];
        if (from > 0) {
            const before = Mathml.row({ children: children.slice(0, from) }).trim();
            if (before)
                parts.push(before);
        }
        parts.push(call);
        if (end < children.length) {
            const after = Mathml.row({ children: children.slice(end) }).trim();
            if (after)
                parts.push(after);
        }
        return parts.join(" ");
    }

    /* A function with a prime superscript: f′(x) and f″(x) are derivatives
     * of f at x when the argument is a single name; prime(s) count the
     * derivative's order.  Returns null for another exponent or argument. */
    static primeDerivative(name, exponent, argument) {
        const compact = String(exponent).split(" ").join("");
        let order = 0;
        for (let i = 0; i < compact.length; i++) {
            const c = compact[i];
            if (c === "′" || c === "'")
                order += 1;
            else if (c === "″")
                order += 2;
            else if (c === "‴")
                order += 3;
            else
                return null;
        }
        if (!order)
            return null;
        let argNode = null;
        try {
            argNode = MathAst.parse(argument);
        } catch (error) {
            argNode = null;
        }
        if (!argNode || argNode.type !== "sym")
            return null;
        return "diff(" + name + "(" + argument + "), " + argument +
               (order > 1 ? ", " + order : "") + ")";
    }

    /* A superscripted function call: sin^2(x) is (sin(x))^2, while sin^-1(x)
     * is the inverse function asin(x); a name without a known inverse stays
     * a power of the value. */
    static functionPower(name, exponent, argument) {
        const compact = String(exponent).split(" ").join("")
            .split("−").join("-");
        if (compact === "-1") {
            const inverse = { sin: "asin", cos: "acos", tan: "atan",
                              sinh: "asinh", cosh: "acosh", tanh: "atanh" };
            if (Dictionary.Has(inverse, name))
                return Dictionary.Get(inverse, name) + "(" + argument + ")";
        }
        return "(" + name + "(" + argument + "))^(" + exponent + ")";
    }

    /* A definite integral whose limits are under/over or sub/superscripts:
     * the integrand runs to the next `d`; null when there is no `d`. */
    static integralScript(lowerNode, upperNode, children, from) {
        const lower = Mathml.sourceNode(lowerNode);
        const upper = Mathml.sourceNode(upperNode);
        let dAt = -1;
        for (let j = from + 1; j < children.length; j++)
            if (children[j].name === "mo" &&
                Mathml.operatorText(Mathml.decode(children[j].text)) === "d") {
                dAt = j;
                break;
            }
        if (dAt <= from)
            return null;
        const body = Mathml.row({ children: children.slice(from + 1, dAt) });
        const variable = dAt + 1 < children.length
                       ? Mathml.sourceNode(children[dAt + 1]) : "x";
        return { text: "integrate(" + body + ", " + lower + ", " + upper + ", " +
                       variable + ")",
                 end: Math.min(children.length, dAt + 2) };
    }

    /* A sum or product whose limits are under/over or sub/superscripts;
     * `i = 1` in the lower limit gives the variable, else the first name of
     * the body. */
    static sumScript(name, lowerNode, upperNode, children, from) {
        let lower = Mathml.sourceNode(lowerNode);
        const upper = Mathml.sourceNode(upperNode);
        let variable = "";
        if (lowerNode.name === "mrow") {
            const parts = lowerNode.children;
            let eq = -1;
            for (let j = 0; j < parts.length; j++)
                if (parts[j].name === "mo" &&
                    Mathml.operatorText(Mathml.decode(parts[j].text)) === "=") {
                    eq = j;
                    break;
                }
            if (eq > 0 && eq < parts.length - 1) {
                variable = Mathml.sourceNode({ children: parts.slice(0, eq) }).trim();
                lower = Mathml.sourceNode({ children: parts.slice(eq + 1) });
            }
        }
        const body = Mathml.row({ children: children.slice(from + 1) });
        if (!variable) {
            variable = "n";
            for (let j = from + 1; j < children.length; j++)
                if (children[j].name === "mi") {
                    variable = Mathml.sourceNode(children[j]);
                    break;
                }
        }
        return name + "(" + body + ", " + lower + ", " + upper + ", " +
               variable + ")";
    }

    static sourceNode(node) {
        if (!node)
            return "";
        if (node.name === "math" || node.name === "mrow" || node.name === "mtd")
            return Mathml.row(node);
        if (node.name === "mn" || node.name === "mi" ||
            node.name === "mtext" || node.name === "ms")
            return Mathml.decode(node.text).trim();
        if (node.name === "mo")
            return Mathml.operatorText(Mathml.decode(node.text));
        if (node.name === "mspace")
            return "";
        if (node.name === "mfrac")
            return "(" + Mathml.sourceNode(node.children[0]) + ")/(" +
                   Mathml.sourceNode(node.children[1]) + ")";
        if (node.name === "msup")
            return "(" + Mathml.sourceNode(node.children[0]) + ")^(" +
                   Mathml.sourceNode(node.children[1]) + ")";
        if (node.name === "msqrt")
            return "sqrt(" + Mathml.row(node) + ")";
        if (node.name === "mroot")
            return "root(" + Mathml.sourceNode(node.children[0]) + ", " +
                   Mathml.sourceNode(node.children[1]) + ")";
        if (node.name === "msub" && Mathml.attribute(node.attrs, "class") === "index")
            return Mathml.sourceNode(node.children[0]) + "[" +
                   Mathml.sourceNode(node.children[1]) + "]";
        if (node.name === "msub")
            return Mathml.sourceNode(node.children[0]) + "_" +
                   Mathml.sourceNode(node.children[1]);
        if (node.name === "msubsup" && node.children.length >= 3)
            return Mathml.sourceNode(node.children[0]) + "_" +
                   Mathml.sourceNode(node.children[1]) + "^" +
                   Mathml.sourceNode(node.children[2]);
        if (node.name === "munderover" && node.children.length >= 3)
            return Mathml.sourceNode(node.children[0]) + "_" +
                   Mathml.sourceNode(node.children[1]) + "^" +
                   Mathml.sourceNode(node.children[2]);
        if (node.name === "mmultiscripts")
            return Mathml.multiscripts(node);
        if (node.name === "mpadded")
            return Mathml.row(node);
        if (node.name === "mtable")
            return Mathml.table(node);
        if (node.name === "menclose") {
            const notation = Mathml.attribute(node.attrs, "notation");
            if (notation.indexOf("radical") >= 0)
                return "sqrt(" + Mathml.row(node) + ")";
            return Mathml.row(node);
        }
        if (node.name === "mstyle" || node.name === "mtr" || node.name === "mtd")
            return Mathml.row(node);
        if (node.name === "semantics" || node.name === "maction")
            return node.children.length
                 ? Mathml.sourceNode(node.children[0]) : "";
        if (node.name === "annotation" || node.name === "annotation-xml" ||
            node.name === "mphantom" || node.name === "none")
            return "";
        if (node.name === "munder" && node.children.length >= 2) {
            const base = Mathml.sourceNode(node.children[0]).trim();
            const under = Mathml.sourceNode(node.children[1]).trim();
            return under ? base + "_" + under : base;
        }
        if (node.name === "mover" && node.children.length >= 2) {
            const base = Mathml.sourceNode(node.children[0]).trim();
            const over = Mathml.sourceNode(node.children[1]).trim();
            if (!over || Mathml.accentText(over))
                return base;
            return "(" + base + ")^(" + over + ")";
        }
        if (node.name === "mover" || node.name === "munder")
            return node.children.length
                 ? Mathml.sourceNode(node.children[0]) : "";
        if (node.name === "mfenced")
            return Mathml.mfenced(node);
        if (node.name === "merror")
            throw new Error("the MathML has an <merror>");
        if (!node.children.length && node.text && node.text.trim())
            return Mathml.decode(node.text).trim();
        return Mathml.row(node);
    }

    /* Postscripts after the base: base sub sup sub sup …; pre-scripts
     * after <mprescripts/> have no linear form here and are refused rather
     * than silently dropped. */
    static multiscripts(node) {
        const children = node.children;
        if (!children.length)
            return "";
        let out = Mathml.sourceNode(children[0]);
        let i = 1;
        while (i < children.length) {
            if (children[i].name === "mprescripts")
                throw new Error("MathML prescripts are not supported");
            const sub = children[i] && children[i].name !== "none"
                      ? Mathml.sourceNode(children[i]) : "";
            i++;
            const sup = i < children.length && children[i].name !== "mprescripts" &&
                        children[i].name !== "none"
                      ? Mathml.sourceNode(children[i]) : "";
            if (i < children.length && children[i].name !== "mprescripts")
                i++;
            if (sub)
                out += "_" + sub;
            if (sup)
                out += "^" + sup;
        }
        return out;
    }

    /* A cases table's matrix body: each row's cells; the browser's `si`
     * or a TeX `if` before a condition is dropped, and an empty condition,
     * `otherwise` or `else` is the single-cell final else row. */
    static casesBody(table) {
        const rows = [];
        for (let r = 0; r < table.children.length; r++) {
            const row = table.children[r];
            if (row.name !== "mtr") {
                rows.push(Mathml.sourceNode(row).trim());
                continue;
            }
            const cells = [];
            for (let c = 0; c < row.children.length; c++)
                if (row.children[c].name === "mtd")
                    cells.push(Mathml.cell(row.children[c]).trim());
            if (cells.length >= 2) {
                let condition = cells[cells.length - 1];
                for (const word of ["si", "if", "when", "whenever"]) {
                    if (condition === word) {
                        condition = "";
                        break;
                    }
                    if (condition.indexOf(word + " ") === 0 ||
                        condition.indexOf(word + "\u00a0") === 0) {
                        condition = condition.slice(word.length).trim();
                        break;
                    }
                }
                const lower = condition.toLowerCase();
                if (!condition || lower === "otherwise" || lower === "else" ||
                    lower === "otherwise," || lower === "else,")
                    cells.pop();
                else
                    cells[cells.length - 1] = condition;
            }
            rows.push(cells.join(", "));
        }
        return "[" + rows.join("; ") + "]";
    }

    static callArgs(children, from) {
        const args = [];
        let current = [];
        for (let i = from; i < children.length - 1; i++) {
            if (children[i].name === "mo" &&
                Mathml.operatorText(Mathml.decode(children[i].text)) === ",") {
                args.push(Mathml.row({ children: current }));
                current = [];
            } else {
                current.push(children[i]);
            }
        }
        args.push(Mathml.row({ children: current }));
        return args.join(", ");
    }

    static mfenced(node) {
        const open = Mathml.attribute(node.attrs, "open") || "(";
        const close = Mathml.attribute(node.attrs, "close") || ")";
        if (node.children.length === 1 &&
            node.children[0].name === "mfrac" &&
            Mathml.attribute(node.children[0].attrs, "linethickness") === "0")
            return "binomial(" + Mathml.sourceNode(node.children[0].children[0]) +
                   ", " + Mathml.sourceNode(node.children[0].children[1]) + ")";
        if (open === "|" && close === "|") {
            if (node.children.length === 1 && node.children[0].name === "mtable")
                return "det(" + Mathml.table(node.children[0]) + ")";
            return "abs(" + Mathml.row(node) + ")";
        }
        if ((open === "‖" || open === "∥") && open === close)
            return "norm(" + Mathml.row(node) + ")";
        if (open === "⟨" && close === "⟩")
            return "(" + Mathml.row(node) + ")";
        if (open === "⌊" && close === "⌋")
            return "floor(" + Mathml.row(node) + ")";
        if (open === "⌈" && close === "⌉")
            return "ceil(" + Mathml.row(node) + ")";
        if (open === "{" && node.children.length === 1 &&
            node.children[0].name === "mtable")
            return "cases(" + Mathml.casesBody(node.children[0]) + ")";
        const separators = Mathml.attribute(node.attrs, "separators");
        const separator = separators ? separators[0] : "";
        const parts = [];
        for (let i = 0; i < node.children.length; i++)
            parts.push(Mathml.sourceNode(node.children[i]));
        return open + parts.join(separator ? separator + " " : " ") + close;
    }

    static row(node) {
        const children = [];
        const appliedAfter = [];
        for (let i = 0; i < node.children.length; i++) {
            const child = node.children[i];
            if (child.name === "mspace")
                continue;
            /* an invisible function application or separator carries no
             * linear source; it must not hide sin(x) from the call rule */
            if (child.name === "mo" && Mathml.decode(child.text) === "\u2061") {
                if (children.length)
                    appliedAfter.push(children.length - 1);
                continue;
            }
            if (child.name === "mo" && Mathml.decode(child.text) === "\u2063")
                continue;
            children.push(child);
        }
        if (!children.length)
            return "";

        if (children.length === 1 && children[0].name === "mtable" &&
            (Mathml.attribute(children[0].attrs, "class") || "")
                .indexOf("mathpaper-align") >= 0)
            return "align(" + Mathml.alignTable(children[0]) + ")";
        if (children.length === 1 && children[0].name === "mtable" &&
            Mathml.attribute(children[0].attrs, "columnalign") === "right left")
            return "align(" + Mathml.externalAlign(children[0]) + ")";

        /* A cases block: a stretchy left brace beside a table.  The `si`
         * labels the browser MathML uses in the condition cells are
         * presentation text, not part of the condition. */
        if (children.length >= 2 && children[0].name === "mo" &&
            Mathml.operatorText(Mathml.decode(children[0].text)) === "{" &&
            children[1].name === "mtable")
            return "cases(" + Mathml.casesBody(children[1]) + ")";

        /* A function call raised as a power: sin²(x), log²(x), or a prime
         * derivative f′(x), with an optional ApplyFunction dropped above. */
        if (children.length >= 4 &&
            children[0].name === "msup" &&
            children[0].children.length >= 2 &&
            (children[0].children[0].name === "mi" ||
             children[0].children[0].name === "mtext") &&
            children[1].name === "mo" &&
            Mathml.operatorText(Mathml.decode(children[1].text)) === "(" &&
            children[children.length - 1].name === "mo" &&
            Mathml.operatorText(
                Mathml.decode(children[children.length - 1].text)) === ")") {
            const name = Mathml.decode(children[0].children[0].text).trim();
            const exponent = Mathml.sourceNode(children[0].children[1]);
            const prime = Mathml.primeDerivative(name, exponent,
                                                 Mathml.callArgs(children, 2));
            if (prime !== null)
                return prime;
            if (Mathml.exponentFunctions.has(name)) {
                const power = Mathml.functionPower(name, exponent,
                                                   Mathml.callArgs(children, 2));
                if (power !== null)
                    return power;
            }
        }
        if (children.length === 2 && children[0].name === "msup" &&
            children[0].children.length >= 2 &&
            (children[0].children[0].name === "mi" ||
             children[0].children[0].name === "mtext") &&
            children[1].name !== "mo") {
            const name = Mathml.decode(children[0].children[0].text).trim();
            const exponent = Mathml.sourceNode(children[0].children[1]);
            const argument = Mathml.sourceNode(children[1]).trim();
            if (argument) {
                const prime = Mathml.primeDerivative(name, exponent, argument);
                if (prime !== null)
                    return prime;
                if (Mathml.exponentFunctions.has(name)) {
                    const power = Mathml.functionPower(name, exponent, argument);
                    if (power !== null)
                        return power;
                }
            }
        }

        /* A function call: <mi>f</mi><mo>(</mo>...<mo>)</mo>. */
        if (children.length >= 3 &&
            (children[0].name === "mi" || children[0].name === "mtext") &&
            children[1].name === "mo" &&
            Mathml.operatorText(Mathml.decode(children[1].text)) === "(" &&
            children[children.length - 1].name === "mo" &&
            Mathml.operatorText(
                Mathml.decode(children[children.length - 1].text)) === ")") {
            const name = Mathml.decode(children[0].text).trim();
            return name + "(" + Mathml.callArgs(children, 2) + ")";
        }

        /* A call on a subscripted name, as log's base is exported. */
        if (children.length >= 3 && children[0].name === "msub" &&
            children[0].children.length >= 2 &&
            children[1].name === "mo" &&
            Mathml.operatorText(Mathml.decode(children[1].text)) === "(" &&
            children[children.length - 1].name === "mo" &&
            Mathml.operatorText(
                Mathml.decode(children[children.length - 1].text)) === ")") {
            const name = Mathml.sourceNode(children[0].children[0]).trim();
            const base = Mathml.sourceNode(children[0].children[1]).trim();
            const args = Mathml.callArgs(children, 2);
            if (name === "log")
                return "log(" + args + ", " + base + ")";
            return name + "_" + base + "(" + args + ")";
        }

        if (children.length === 2 && children[0].name === "mi" &&
            children[1].name === "mfenced")
            return Mathml.decode(children[0].text).trim() +
                   Mathml.mfenced(children[1]);

        /* Parentheses, absolute value and a bracketed matrix. */
        if (children.length >= 2 &&
            children[0].name === "mo" &&
            Mathml.operatorText(Mathml.decode(children[0].text)) === "(" &&
            children[children.length - 1].name === "mo" &&
            Mathml.operatorText(
                Mathml.decode(children[children.length - 1].text)) === ")") {
            const inside = children.slice(1, -1);
            if (inside.length === 1 && inside[0].name === "mfrac" &&
                Mathml.attribute(inside[0].attrs, "linethickness") === "0")
                return "binomial(" + Mathml.sourceNode(inside[0].children[0]) +
                       ", " + Mathml.sourceNode(inside[0].children[1]) + ")";
            return "(" + Mathml.row({ children: inside }) + ")";
        }
        const fence = (open, close) => children.length >= 2 &&
            children[0].name === "mo" &&
            Mathml.operatorText(Mathml.decode(children[0].text)) === open &&
            children[children.length - 1].name === "mo" &&
            Mathml.operatorText(
                Mathml.decode(children[children.length - 1].text)) === close;
        if (fence("|", "|")) {
            const inside = children.slice(1, -1);
            if (inside.length === 1 && inside[0].name === "mtable")
                return "det(" + Mathml.table(inside[0]) + ")";
            return "abs(" + Mathml.row({ children: inside }) + ")";
        }
        if (fence("⟨", "⟩"))
            return "(" + Mathml.row({ children: children.slice(1, -1) }) + ")";
        if (fence("⌊", "⌋"))
            return "floor(" + Mathml.row({ children: children.slice(1, -1) }) + ")";
        if (fence("⌈", "⌉"))
            return "ceil(" + Mathml.row({ children: children.slice(1, -1) }) + ")";
        if (fence("‖", "‖") || fence("∥", "∥"))
            return "norm(" + Mathml.row({ children: children.slice(1, -1) }) + ")";
        if (children.length === 3 && children[0].name === "mo" &&
            Mathml.operatorText(Mathml.decode(children[0].text)) === "[" &&
            children[1].name === "mtable" && children[2].name === "mo" &&
            Mathml.operatorText(Mathml.decode(children[2].text)) === "]")
            return Mathml.table(children[1]);

        /* Integrals, sums, products and limits. */
        for (let i = 0; i < children.length; i++) {
            const child = children[i];

            /* A derivative is a fraction of differentials, then its
             * subject when the numerator is the operator alone. */
            if (child.name === "mfrac") {
                const derivative = Mathml.derivative(child, children, i);
                if (derivative !== null)
                    return Mathml.joinRow(children, i, derivative.text, derivative.end);
            }

            if (child.name === "msubsup" && child.children.length >= 3) {
                const sign = Mathml.sourceNode(child.children[0]);
                if (sign === "\u222b" || sign === "∫") {
                    const integral = Mathml.integralScript(
                        child.children[1], child.children[2], children, i);
                    if (integral !== null)
                        return Mathml.joinRow(children, i, integral.text, integral.end);
                }
                if (sign === "\u2211" || sign === "∑" ||
                    sign === "\u220f" || sign === "∏") {
                    const name = (sign === "\u2211" || sign === "∑")
                               ? "sum" : "product";
                    return Mathml.joinRow(children, i,
                        Mathml.sumScript(name, child.children[1],
                                         child.children[2], children, i),
                        children.length);
                }
            }
            /* ∫ f dx with no limits: the antiderivative */
            if (child.name === "mo" &&
                (Mathml.decode(child.text) === "\u222b" || Mathml.decode(child.text) === "∫")) {
                let dAt = -1;
                for (let j = i + 1; j < children.length; j++)
                    if (children[j].name === "mo" &&
                        Mathml.operatorText(Mathml.decode(children[j].text)) === "d") {
                        dAt = j;
                        break;
                    }
                if (dAt > i) {
                    const body = Mathml.row({ children: children.slice(i + 1, dAt) });
                    const variable = dAt + 1 < children.length
                        ? Mathml.sourceNode(children[dAt + 1]) : "x";
                    return Mathml.joinRow(children, i,
                        "integrate(" + body + ", " + variable + ")",
                        Math.min(children.length, dAt + 2));
                }
            }
            if (child.name === "munderover" && child.children.length >= 3) {
                const sign = Mathml.sourceNode(child.children[0]);
                if (sign === "\u222b" || sign === "∫") {
                    const integral = Mathml.integralScript(
                        child.children[1], child.children[2], children, i);
                    if (integral !== null)
                        return Mathml.joinRow(children, i, integral.text, integral.end);
                }
                if (sign === "\u2211" || sign === "∑" ||
                    sign === "\u220f" || sign === "∏") {
                    const name = (sign === "\u2211" || sign === "∑")
                               ? "sum" : "product";
                    return Mathml.joinRow(children, i,
                        Mathml.sumScript(name, child.children[1],
                                         child.children[2], children, i),
                        children.length);
                }
            }
            if (child.name === "munder" && child.children.length >= 2) {
                const sign = Mathml.sourceNode(child.children[0]);
                if (sign === "lim") {
                    const under = child.children[1];
                    const varNode = under.children && under.children[0];
                    const atNode = under.children && under.children[2];
                    const variable = varNode ? Mathml.sourceNode(varNode) : "x";
                    let at = atNode ? Mathml.sourceNode(atNode) : "0";
                    let side = "";
                    if (atNode && atNode.name === "msup" &&
                        atNode.children.length >= 2) {
                        const exponent = Mathml.sourceNode(atNode.children[1]).trim();
                        if (exponent === "+" || exponent === "-") {
                            at = Mathml.sourceNode(atNode.children[0]).trim();
                            side = exponent === "+" ? ", 1" : ", -1";
                        }
                    }
                    const body = Mathml.row({ children:
                        children.slice(i + 1) });
                    return Mathml.joinRow(children, i,
                        "limit(" + body + ", " + variable + ", " +
                        at + side + ")", children.length);
                }
            }
        }

        /* Assignment and ordinary binary operators. */
        for (let i = 0; i < children.length; i++) {
            if (children[i].name === "mo") {
                const op = Mathml.operatorText(
                    Mathml.decode(children[i].text));
                if (op === ":=") {
                    const lhs = Mathml.row({ children: children.slice(0, i) });
                    const rhs = Mathml.row({ children: children.slice(i + 1) });
                    return lhs + " := " + rhs;
                }
            }
        }

        /* An ApplyFunction without parentheses is still a call, not a
         * product: sin x -> sin(x), sin x^2 -> sin((x)^(2)). */
        const calls = {};
        for (const at of appliedAfter) {
            if (at < 0 || at + 1 >= children.length)
                continue;
            const nameNode = children[at];
            if (nameNode.name !== "mi" && nameNode.name !== "mtext")
                continue;
            const argument = children[at + 1];
            if (argument.name === "mo" &&
                Mathml.operatorText(Mathml.decode(argument.text)) === "(")
                continue;
            calls[at] = Mathml.decode(nameNode.text).trim() + "(" +
                        Mathml.sourceNode(argument).trim() + ")";
        }
        const parts = [];
        for (let i = 0; i < children.length; i++) {
            if (Dictionary.Has(calls, String(i))) {
                parts.push(Dictionary.Get(calls, String(i)));
                i++;
                continue;
            }
            parts.push(Mathml.sourceNode(children[i]));
        }
        return parts.join(" ");
    }

    static source(text) {
        const tree = Mathml.xml(String(text === undefined || text === null
                                       ? "" : text));
        const math = Mathml.findMath(tree);
        if (!math)
            throw new Error("the text has no <math> element");
        return Mathml.row(math).trim();
    }

    static parseSource(text) {
        return MathAst.parse(Mathml.source(text));
    }
}

/* One writer per region kind: the table `region` reads, so adding a kind is
 * one entry here and not another branch.  A kind with no writer exports as
 * nothing. */
/* The named MathML/HTML entities a formula imports; the rest stay as
 * written.  InvisibleTimes is the multiplication sign, ApplyFunction and
 * InvisibleSeparator are dropped, DifferentialD is the paper's d. */
Mathml.mathGreek = "ΑΒΓΔΕΖΗΘΙΚΛΜΝΞΟΠΡΘΣΤΥΦΧΨΩ∇αβγδεζηθικλμνξοπρςστυφχψω∂εθκφρπ";

Mathml.entities = {
    nbsp: "\u00a0", thinsp: "\u2009", ensp: "\u2002", emsp: "\u2003",
    InvisibleTimes: "\u2062", ApplyFunction: "\u2061",
    InvisibleSeparator: "\u2063", InvisibleComma: "\u2063",
    InvisiblePlus: "\u2064",
    DifferentialD: "d", ExponentialE: "e", ImaginaryI: "i",
    pi: "π", minus: "−", times: "×", divide: "÷", plusmn: "±",
    PlusMinus: "±", mnplus: "∓", MinusPlus: "∓",
    le: "≤", ge: "≥", ne: "≠", leq: "≤", geq: "≥", neq: "≠",
    approx: "≈", equiv: "≡", infin: "∞",
    sum: "∑", prod: "∏", int: "∫", rarr: "→", to: "→", larr: "←",
    alpha: "α", beta: "β", gamma: "γ", delta: "δ", epsilon: "ε",
    theta: "θ", lambda: "λ", mu: "μ", nu: "ν", xi: "ξ", rho: "ρ",
    sigma: "σ", tau: "τ", phi: "φ", chi: "χ", psi: "ψ", omega: "ω",
    Gamma: "Γ", Delta: "Δ", Theta: "Θ", Lambda: "Λ", Xi: "Ξ",
    Pi: "Π", Sigma: "Σ", Phi: "Φ", Psi: "Ψ", Omega: "Ω",
    deg: "°", prime: "′", Prime: "″", lowast: "∗",
    lfloor: "⌊", rfloor: "⌋", lceil: "⌈", rceil: "⌉",
    Vert: "‖", langle: "⟨", rangle: "⟩", lang: "⟨", rang: "⟩",
    mid: "∣", parallel: "∥",
    VerticalLine: "∣", cdot: "⋅", cdots: "⋯",
    ldots: "…", nabla: "∇", partial: "∂", forall: "∀", exists: "∃",
    in: "∈", notin: "∉", cup: "∪", cap: "∩", empty: "∅"
};

/* Functions whose superscript is shorthand for the power of their value:
 * sin²(x) is (sin(x))². */
Mathml.exponentFunctions = new Set([
    "sin", "cos", "tan", "cot", "sec", "csc",
    "sinh", "cosh", "tanh", "asinh", "acosh", "atanh",
    "ln", "log", "log10", "log2", "exp"
]);

Mathml.kinds = new Map([
    ["pagebreak", () => "<hr>"],
    ["separator", () => "<hr>"],
    ["text", (region) => {
        if (region.style === "title")
            return "";
        if (region.style === "heading")
            return "<h2>" + Mathml.inlineText(region.source || "",
                                              region.rich === true) + "</h2>";
        return "<section class=\"region\">" +
               Mathml.text(region.source, region.rich === true) +
               "</section>";
    }],
    ["math", (region) => {
        let out = "<section class=\"region\"><div class=\"source\">" +
                  Mathml.escape(region.source || "") + "</div>" +
                  Mathml.math(region.source || "");
        if (region.result && region.evaluate !== false &&
            !(region.definition && region.name &&
              region.name.indexOf("(") >= 0))
            out += "<div class=\"result\">" +
                   Mathml.escape(region.result) + "</div>";
        return out + "</section>";
    }],
    ["image", (region) => {
        const alt = Mathml.escape(region.alt || "");
        return "<section class=\"region\"><img alt=\"" + alt +
               "\" src=\"data:" + Raster.mime(region) + ";base64," +
               Mathml.escape(Raster.base64(region)) +
               "\" style=\"max-width:100%\"></section>";
    }],
    ["table", (region) => {
        const rows = Tabular.rows(region);
        const columns = Tabular.columns(rows);
        const align = Document.textAlign(region.align);
        let out = "<section class=\"region\"><table style=\"border-collapse:collapse;text-align:" +
                  align + "\">";
        for (let r = 0; r < rows.length; r++) {
            out += "<tr>";
            for (let c = 0; c < columns; c++) {
                const tag = region.header === true && r === 0 ? "th" : "td";
                out += "<" + tag + " style=\"border:1px solid #bbb;padding:.2em .5em\">" +
                       Mathml.escape(rows[r][c] === undefined ? ""
                                                             : rows[r][c]) +
                       "</" + tag + ">";
            }
            out += "</tr>";
        }
        return out + "</table></section>";
    }],
    ["data", (region) => {
        let summary = "";
        try {
            summary = Data.summary(region.source || "",
                                   region.xcolumn || "",
                                   region.ycolumn || "",
                                   region.degree, region.model);
        } catch (error) {
            summary = "Error: " + error.message;
        }
        return "<section class=\"region\"><pre>" +
               Mathml.escape(region.source || "") +
               "</pre><div class=\"result\">" +
               Mathml.escape(summary) + "</div></section>";
    }],
    ["matrix", (region) => {
        let summary = "";
        try {
            summary = LinearAlgebra.summary(
                region.source || "", region.operation || "determinant",
                region.right || "");
        } catch (error) {
            summary = "Error: " + error.message;
        }
        return "<section class=\"region\"><pre>" +
               Mathml.escape(region.source || "") +
               "</pre><div class=\"result\">" +
               Mathml.escape(summary) + "</div></section>";
    }],
    ["solve", (region) => {
        let source = region.equations || "";
        if (region.variables)
            source += "\nvariables: " + region.variables;
        if (region.guess)
            source += "\nguess: " + region.guess;
        if (region.bounds)
            source += "\nbounds: " + region.bounds;
        if (region.weights)
            source += "\nweights: " + region.weights;
        if (region.mode === "minerr")
            source += "\nmode: minerr";
        if (region.constraints)
            source += "\nconstraints: " + region.constraints;
        let out = "<section class=\"region\"><pre>" +
                  Mathml.escape(source) + "</pre>";
        if (region.error)
            out += "<div class=\"error\">Error: " +
                   Mathml.escape(region.error) + "</div>";
        else {
            if (region.result)
                out += "<div class=\"result\">" +
                       Mathml.escape(region.result) + "</div>";
            if (region.residual)
                out += "<div class=\"result\">" +
                       Mathml.escape(region.residual) + "</div>";
            if (region.diagnostics)
                out += "<div class=\"result\">" +
                       Mathml.escape(region.diagnostics) + "</div>";
        }
        return out + "</section>";
    }],
    ["ode", (region) => {
        const source = (region.dae ? "F = 0\n" : "y' = ") +
                       (region.expression || "") +
                       "\nx " + (region.x0 || "") + " .. " +
                       (region.x1 || "") + "\ny0 = " +
                       (region.y0 || "");
        let out = "<section class=\"region\"><pre>" +
                  Mathml.escape(source) + "</pre>";
        if (region.error)
            out += "<div class=\"error\">Error: " +
                   Mathml.escape(region.error) + "</div>";
        else if (region.result)
            out += "<div class=\"result\">" +
                   Mathml.escape(region.result) + "</div>";
        return out + "</section>";
    }],
    ["plot3d", (region) => {
        let out = "<section class=\"region\"><pre>" +
                  Mathml.escape(Plot3D.describe(region).join("\n")) + "</pre>";
        if (region.error)
            out += "<div class=\"error\">Error: " +
                   Mathml.escape(region.error) + "</div>";
        return out + "</section>";
    }],
    ["plot", (region) => {
        const lines = [String(region.expression || "") + " over [" +
                       String(region.xmin) + ", " + String(region.xmax) + "]"]
                      .concat(Plot.description(region));
        return "<section class=\"region\"><pre>" +
               lines.map((line) => Mathml.escape(line)).join("\n") +
               "</pre></section>";
    }]
]);
