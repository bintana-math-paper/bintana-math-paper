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
        if (node.name === "sqrt" && args.length >= 1)
            return "<msqrt>" + Mathml.node(args[0]) + "</msqrt>";
        if (node.name === "root" && args.length >= 2)
            return "<mroot>" + Mathml.node(args[0]) +
                   Mathml.node(args[1]) + "</mroot>";
        if (node.name === "abs" && args.length >= 1)
            return "<mrow><mo>|</mo>" + Mathml.node(args[0]) +
                   "<mo>|</mo></mrow>";
        if (node.name === "integrate" && args.length >= 4)
            return "<mrow><msubsup><mo>&#x222B;</mo>" +
                   Mathml.node(args[1]) + Mathml.node(args[2]) +
                   "</msubsup>" + Mathml.node(args[0]) +
                   "<mo>d</mo>" + Mathml.node(args[3]) + "</mrow>";
        if ((node.name === "sum" || node.name === "product") &&
            args.length >= 4) {
            const sign = node.name === "sum" ? "&#x2211;" : "&#x220F;";
            return "<mrow><munderover><mo>" + sign + "</mo>" +
                   Mathml.node(args[1]) + Mathml.node(args[2]) +
                   "</munderover>" + Mathml.node(args[0]) + "</mrow>";
        }
        if (node.name === "diff" && args.length >= 2)
            return "<mfrac><mrow><mo>d</mo>" + Mathml.node(args[0]) +
                   "</mrow><mrow><mo>d</mo>" + Mathml.node(args[1]) +
                   "</mrow></mfrac>";
        if (node.name === "limit" && args.length >= 3)
            return "<mrow><munder><mo>lim</mo><mrow>" +
                   Mathml.node(args[1]) + "<mo>&#x2192;</mo>" +
                   Mathml.node(args[2]) + "</mrow></munder>" +
                   Mathml.node(args[0]) + "</mrow>";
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

    static node(node) {
        if (!node)
            return "<mspace width=\"0.5em\"/>";
        if (node.type === "num")
            return "<mn>" + Mathml.escape(node.text) + "</mn>";
        if (node.type === "sym")
            return "<mi>" + Mathml.escape(node.name) + "</mi>";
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
        if (node.type === "call")
            return Mathml.call(node);
        if (node.type === "matrix")
            return Mathml.matrix(node);
        if (node.type === "subscript")
            return "<msub>" + Mathml.node(node.arg) +
                   Mathml.node(node.sub) + "</msub>";
        if (node.type === "assign") {
            const lhs = node.lhs.indexOf("(") >= 0
                      ? "<mtext>" + Mathml.escape(node.lhs) + "</mtext>"
                      : "<mi>" + Mathml.escape(node.lhs) + "</mi>";
            return "<mrow>" + lhs + "<mo>:=</mo>" +
                   Mathml.node(node.value) + "</mrow>";
        }
        if (node.type === "eval")
            return "<mrow>" + Mathml.node(node.value) +
                   "<mo>=</mo></mrow>";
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
        const node = Mathml.parse(source);
        const body = node
            ? Mathml.node(node)
            : "<merror><mtext>" + Mathml.escape(source) + "</mtext></merror>";
        return "<math xmlns=\"http://www.w3.org/1998/Math/MathML\" " +
               "display=\"block\">" + body + "</math>";
    }

    static text(source) {
        const blocks = String(source || "").split("\n\n");
        const out = [];
        for (let i = 0; i < blocks.length; i++) {
            const block = blocks[i].trim();
            if (block)
                out.push("<p>" + Mathml.escape(block).split("\n").join("<br>") +
                         "</p>");
        }
        return out.join("\n");
    }

    static region(region) {
        if (region.type === "pagebreak")
            return "<hr>";
        if (region.type === "text") {
            if (region.style === "heading")
                return "<h2>" + Mathml.escape(region.source || "") + "</h2>";
            return "<section class=\"region\">" + Mathml.text(region.source) +
                   "</section>";
        }
        if (region.type === "math") {
            let out = "<section class=\"region\"><div class=\"source\">" +
                      Mathml.escape(region.source || "") + "</div>" +
                      Mathml.math(region.source || "");
            if (region.result &&
                !(region.definition && region.name &&
                  region.name.indexOf("(") >= 0))
                out += "<div class=\"result\">" +
                       Mathml.escape(region.result) + "</div>";
            return out + "</section>";
        }
        if (region.type === "data") {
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
        }
        if (region.type === "matrix") {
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
        }
        if (region.type === "solve") {
            let source = region.equations || "";
            if (region.variables)
                source += "\nvariables: " + region.variables;
            if (region.guess)
                source += "\nguess: " + region.guess;
            if (region.bounds)
                source += "\nbounds: " + region.bounds;
            if (region.weights)
                source += "\nweights: " + region.weights;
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
        }
        if (region.type === "ode") {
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
        }
        if (region.type === "plot")
            return "<section class=\"region\"><pre>" +
                   Mathml.escape(region.expression || "") + " over [" +
                   Mathml.escape(String(region.xmin)) + ", " +
                   Mathml.escape(String(region.xmax)) + "]</pre></section>";
        return "";
    }

    static document(document) {
        let out = "<!DOCTYPE html>\n<html lang=\"en\">\n<head>\n" +
                  "<meta charset=\"utf-8\">\n" +
                  "<title>" + Mathml.escape(document.title || "Math Papper") +
                  "</title>\n<style>\n" +
                  "body { font-family: sans-serif; margin: 2em; max-width: 70em; }\n" +
                  ".region { border-bottom: 1px solid #ddd; padding: .6em 0; }\n" +
                  ".source, .result { font-family: monospace; color: #555; white-space: pre-wrap; }\n" +
                  ".result { color: #111; }\n" +
                  ".error { color: #a51d2d; font-family: monospace; }\n" +
                  "math { font-size: 1.4em; }\n" +
                  "pre { white-space: pre-wrap; }\n" +
                  "</style>\n</head>\n<body>\n<h1>" +
                  Mathml.escape(document.title || "Math Papper") + "</h1>\n" +
                  "<p class=\"source\">Each formula is shown as its source and " +
                  "as MathML. Open this file in a browser with MathML support " +
                  "(Firefox or Safari) and compare the two.</p>\n";
        for (let i = 0; i < document.regions.length; i++)
            out += Mathml.region(document.regions[i]) + "\n";
        return out + "</body>\n</html>\n";
    }
}
