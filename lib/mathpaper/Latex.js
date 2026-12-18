/*
 * Latex -- a solved paper as a LaTeX document.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 *
 * The export is deliberately plain: prose as paragraphs, math as its source
 * and its result's LaTeX, written from the result's tree (`Latex.tree`);
 * data and matrices
 * as verbatim or bmatrix blocks.  Curves are not reproduced, so a plot and an
 * ODE say what they are and leave the drawing to the paper's PDF.
 */
"use strict";

export class Latex {

    static escape(text) {
        const source = String(text === undefined || text === null ? "" : text);
        let out = "";
        for (let i = 0; i < source.length; i++) {
            const c = source[i];
            if (c === "\\") out += "\\textbackslash{}";
            else if (c === "{") out += "\\{";
            else if (c === "}") out += "\\}";
            else if (c === "$") out += "\\$";
            else if (c === "&") out += "\\&";
            else if (c === "#") out += "\\#";
            else if (c === "^") out += "\\textasciicircum{}";
            else if (c === "_") out += "\\_";
            else if (c === "%") out += "\\%";
            else if (c === "~") out += "\\textasciitilde{}";
            else out += c;
        }
        return out;
    }

    /* A region's result as LaTeX, from its tree (≈ before an approximate
     * one), or "" when it has none. */
    static result(region) {
        if (!region || region.error)
            return "";
        if (region.latex)
            return region.latex;
        if (!region.resultTree)
            return "";
        const tex = Latex.tree(region.resultTree);
        return region.approximate ? "\\approx " + tex : tex;
    }

    /* A MathAst tree as LaTeX math: fractions, powers, roots, functions,
     * units upright, Greek letters, matrices. */
    static tree(node, units) {
        const level = (n) => {
            if (!n || typeof n !== "object")
                return 9;
            if (n.type === "binary") {
                if (["=", "<", ">", "<=", ">=", "!=", "≈", "to"].indexOf(n.op) >= 0) return 0;
                if (n.op === "+" || n.op === "-") return 1;
                if (n.op === "*" || n.op === "/" || n.op === "×") return 2;
                if (n.op === "^") return 4;
            }
            if (n.type === "unary") return 3;
            if (n.type === "num" && Latex.texNumber(n.text)[0] === "-") return 3;
            return 9;
        };
        /* `units`: inside the unit after a number (`3 m ∕ s²`), where a
         * single letter is a unit; elsewhere it is a name (C, the
         * constant of integration) */
        const wrap = (n, at, u) => level(n) < at ? "\\left(" + Latex.tree(n, u) + "\\right)"
                                                 : Latex.tree(n, u);
        const bare = (n) => n && n.type === "group" ? bare(n.value) : n;
        if (!node || typeof node !== "object")
            return "";
        switch (node.type) {
        case "num":
            return Latex.texNumber(node.text);
        case "sym":
        case "unit":
            return Latex.texName(node.name, node.type === "unit" ||
                                 (MathAst.isUnitName(node.name) && (units || node.name.length > 1)));
        case "group":
            return "\\left(" + Latex.tree(node.value, units) + "\\right)";
        case "empty":
            return "\\square";
        case "eval":
            return Latex.tree(node.value) + (node.arrow ? " \\to" : " =");
        case "convert":
            return Latex.tree(node.value) + " \\to " +
                   Latex.tree(node.unit, true);
        case "assign": {
            let lhs = "";
            if (typeof node.lhs === "string") {
                try {
                    lhs = Latex.tree(MathAst.parse(node.lhs));
                } catch (error) {
                    lhs = Latex.escape(node.lhs);
                }
            } else
                lhs = Latex.tree(node.lhs);
            return lhs + " := " + Latex.tree(node.value);
        }
        case "subscript":
            return wrap(node.arg, 9) + "_{" + Latex.tree(node.sub) + "}";
        case "index":
            return wrap(node.arg, 9) + "_{" + node.args.map((a) => Latex.tree(a)).join(",") + "}";
        case "range": {
            const parts = node.args.map((a) => Latex.tree(a));
            const last = parts.pop();
            return parts.join(", ") + " .. " + last;
        }
        case "postfix":
            return wrap(node.arg, 9) + (node.op === "%" ? "\\%" : node.op);
        case "unary":
            if (node.op === "≈")
                return "\\approx " + Latex.tree(node.arg);
            return (node.op === "-" || node.op === "−" ? "-" : node.op) + wrap(node.arg, 3);
        case "matrix":
            return "\\begin{bmatrix}" + node.rows.map((row) =>
                row.map((cell) => Latex.tree(cell)).join(" & ")).join(" \\\\ ") + "\\end{bmatrix}";
        case "call":
            return Latex.texCall(node);
        case "binary": {
            const op = node.op;
            const relation = { "=": " = ", "<": " < ", ">": " > ", "<=": " \\le ", ">=": " \\ge ",
                               "!=": " \\ne ", "≈": " \\approx ", "to": " \\to " };
            if (Dictionary.Has(relation, op))
                return Latex.tree(node.left) + Dictionary.Get(relation, op) + Latex.tree(node.right);
            if (op === "+")
                return Latex.tree(node.left) + " + " + wrap(node.right, 2);
            if (op === "-")
                return Latex.tree(node.left) + " - " + wrap(node.right, 2);
            if (op === "/")
                return "\\frac{" + Latex.tree(bare(node.left), units) + "}{" +
                       Latex.tree(bare(node.right), units) + "}";
            if (op === "^")
                return wrap(node.left, 5, units) + "^{" + Latex.tree(bare(node.right)) + "}";
            const numeric = (n) => {
                n = bare(n);
                return !!n && (n.type === "num" || (n.type === "unary" && numeric(n.arg)) ||
                               (n.type === "binary" && n.op === "^" && numeric(n.left)) ||
                               (n.type === "binary" && n.op === "×" && numeric(n.left)));
            };
            const left = wrap(node.left, 2, units);
            const right = wrap(node.right, 3, units || (node.implicit && numeric(node.left)));
            if (op === "×")
                return left + " \\times " + right;
            /* a number before a unit or a name keeps a thin space; between
             * numbers a dot */
            const numberAfter = (n) => n && (n.type === "num" ||
                                             (n.type === "unary" && bare(n.arg) && bare(n.arg).type === "num"));
            return left + (numberAfter(bare(node.right)) || !node.implicit ? " \\cdot "
                           : units || numeric(node.left) && Latex.unitLike(node.right) ? "\\," : " ") + right;
        }
        }
        return Latex.escape(MathAst.source(node));
    }

    /* Whether a node is a unit after a number: a unit's name, or units
     * multiplied, divided or raised. */
    static unitLike(n) {
        while (n && n.type === "group")
            n = n.value;
        if (!n)
            return false;
        if (n.type === "unit")
            return true;
        if (n.type === "sym")
            return MathAst.isUnitName(n.name);
        if (n.type === "binary" && (n.op === "*" || n.op === "/"))
            return Latex.unitLike(n.left) && Latex.unitLike(n.right);
        if (n.type === "binary" && n.op === "^")
            return Latex.unitLike(n.left);
        return false;
    }

    /* A number as the paper spells it, in LaTeX: a minus sign, an exponent
     * (1.5E−3, 1.5×10^−3) as × 10^{−3}. */
    static texNumber(text) {
        let t = String(text).split("−").join("-");
        const e = t.indexOf("E") >= 0 ? t.indexOf("E") : t.indexOf("e");
        if (e > 0)
            return t.slice(0, e) + " \\times 10^{" + Number(t.slice(e + 1)) + "}";
        return t;
    }

    static texName(name, unit) {
        if (Dictionary.Has(Latex.symbols, name))
            return Dictionary.Get(Latex.symbols, name);
        let out = "";
        for (const c of name)
            out += Dictionary.Has(Latex.symbols, c) ? Dictionary.Get(Latex.symbols, c) + " "
                 : c === "_" ? "\\_" : c;
        out = out.trim();
        if (unit)
            return "\\mathrm{" + out + "}";
        return name.length > 1 && !Dictionary.Has(Latex.symbols, name[0]) ? "\\mathit{" + out + "}" : out;
    }

    static texCall(node) {
        const args = node.args || [];
        const a = (i) => Latex.tree(args[i] && args[i].type === "group" ? args[i].value : args[i]);
        switch (node.name) {
        case "sqrt": return "\\sqrt{" + a(0) + "}";
        case "root": return "\\sqrt[" + a(1) + "]{" + a(0) + "}";
        case "abs": return "\\left|" + a(0) + "\\right|";
        case "exp": return "e^{" + a(0) + "}";
        case "conj": return "\\overline{" + a(0) + "}";
        }
        const named = ["sin", "cos", "tan", "cot", "sec", "csc", "sinh", "cosh", "tanh", "coth",
                       "ln", "log", "exp", "arcsin", "arccos", "arctan", "det", "min", "max", "gcd"];
        const map = { asin: "\\arcsin", acos: "\\arccos", atan: "\\arctan" };
        const head = Dictionary.Has(map, node.name) ? Dictionary.Get(map, node.name)
                   : named.indexOf(node.name) >= 0 ? "\\" + node.name
                   : "\\operatorname{" + Latex.texName(node.name, false).split("\\mathit{").join("").split("}").join("") + "}";
        return head + "\\left(" + args.map((_, i) => a(i)).join(", ") + "\\right)";
    }

    /* A `#rrggbb` as the `rgb` model LaTeX's xcolor takes. */
    static rgb(hex) {
        return [Number.parseInt(hex.slice(1, 3), 16),
                Number.parseInt(hex.slice(3, 5), 16),
                Number.parseInt(hex.slice(5, 7), 16)].join(",");
    }

    /* An inline formula as LaTeX math, from its linear source: its tree
     * when the parser reads it, else its text escaped for math mode. */
    static inlineMath(source) {
        const text = String(source === undefined || source === null
                            ? "" : source).trim();
        let node = null;
        try {
            node = MathAst.parse(text);
        } catch (error) {
            node = null;
        }
        if (!node && typeof MathLatex !== "undefined" &&
            MathLatex.looksLike(text)) {
            try {
                node = MathLatex.parse(text);
            } catch (error) {
                node = null;
            }
        }
        if (node)
            return "$" + Latex.tree(node) + "$";
        return "$" + Latex.escape(text) + "$";
    }

    static richText(text) {
        const runs = Rich.runs(text);
        let out = "";
        for (let i = 0; i < runs.length; i++) {
            let value = runs[i].math !== undefined
                      ? Latex.inlineMath(runs[i].math)
                      : Latex.escape(runs[i].text);
            if (runs[i].color)
                value = "\\textcolor[rgb]{" + Latex.rgb(runs[i].color) +
                        "}{" + value + "}";
            if (runs[i].bg)
                value = "\\colorbox[rgb]{" + Latex.rgb(runs[i].bg) +
                        "}{" + value + "}";
            if (runs[i].strike)
                value = "\\sout{" + value + "}";
            if (runs[i].underline)
                value = "\\underline{" + value + "}";
            if (runs[i].superscript)
                value = "\\textsuperscript{" + value + "}";
            if (runs[i].subscript)
                value = "\\textsubscript{" + value + "}";
            if (runs[i].italic)
                value = "\\textit{" + value + "}";
            if (runs[i].bold)
                value = "\\textbf{" + value + "}";
            out += value;
        }
        return out;
    }

    static richParagraphs(text) {
        const source = String(text === undefined || text === null ? "" : text);
        const blocks = source.split("\n\n");
        const out = [];
        for (let i = 0; i < blocks.length; i++) {
            const lines = blocks[i].split("\n");
            let items = null;
            let ordered = false;
            const flush = () => {
                if (items) {
                    const environment = ordered ? "enumerate" : "itemize";
                    out.push("\\begin{" + environment + "}\n" +
                             items.join("\n") + "\n\\end{" + environment + "}");
                    items = null;
                }
            };
            for (let l = 0; l < lines.length; l++) {
                const line = lines[l].trim();
                if (!line) {
                    flush();
                    continue;
                }
                const numbered = new Regex(/^\d+\. /).Match(line);
                if (line.slice(0, 2) === "- ") {
                    if (ordered)
                        flush();
                    if (!items)
                        items = [];
                    ordered = false;
                    items.push("\\item " + Latex.richText(line.slice(2)));
                } else if (numbered) {
                    if (items && !ordered)
                        flush();
                    if (!items)
                        items = [];
                    ordered = true;
                    items.push("\\item " +
                               Latex.richText(line.slice(numbered.Length)));
                } else {
                    flush();
                    out.push(Latex.richText(line));
                }
            }
            flush();
        }
        return out.join("\n\n");
    }

    static paragraphs(text) {
        const source = String(text === undefined || text === null ? "" : text);
        const blocks = source.split("\n\n");
        const out = [];
        for (let i = 0; i < blocks.length; i++) {
            const block = blocks[i].trim();
            if (!block)
                continue;
            out.push(Latex.escape(block).split("\n").join(" "));
        }
        return out.join("\n\n");
    }

    static matrix(source) {
        const matrix = LinearAlgebra.parse(source || "");
        const rows = [];
        for (let r = 0; r < matrix.length; r++) {
            const cells = [];
            for (let c = 0; c < matrix[r].length; c++)
                cells.push(SolveBlock.formatSolveValue(matrix[r][c]));
            rows.push(cells.join(" & ") + " \\\\");
        }
        return "\\[\n\\begin{bmatrix}\n" + rows.join("\n") +
               "\n\\end{bmatrix}\n\\]";
    }

    static region(region) {
        const write = Latex.kinds.get(region.type);
        return write ? write(region) : "";
    }

    static document(document) {
        const titleRegion = Document.titleRegion(document);
        const title = titleRegion && titleRegion.rich === true
                   ? Latex.richText(titleRegion.source || "")
                   : Latex.escape(Document.titleText(document) || "Math Papper");
        let out = "\\documentclass[11pt]{article}\n" +
                  "\\usepackage{amsmath}\n" +
                  "\\usepackage{amssymb}\n" +
                  "\\usepackage{xcolor}\n" +
                  "\\usepackage[normalem]{ulem}\n" +
                  "\\setlength{\\parindent}{0pt}\n" +
                  "\\title{" + title +
                  "}\n" +
                  "\\date{}\n" +
                  "\\begin{document}\n" +
                  "\\maketitle\n\n";
        if (typeof TextFlow !== "undefined")
            TextFlow.resolve(document);
        /* With explicit geometry the page is part of the document, so a
         * change of page starts a new page even when no pagebreak region is
         * left to say so. */
        let lastPage = 0;
        for (let i = 0; i < document.regions.length; i++) {
            const region = document.regions[i];
            if (region.type === "text" && region._flow &&
                region._flow.head !== undefined &&
                region._flow.head !== i)
                continue;
            const block = Latex.region(region);
            const geometry = Document.geometryOf(region);
            if (region.type === "pagebreak") {
                if (block)
                    out += block + "\n";
                if (geometry && geometry.page > lastPage)
                    lastPage = geometry.page;
                continue;
            }
            if (geometry) {
                if (lastPage > 0 && geometry.page > lastPage)
                    out += "\\newpage\n\n";
                if (geometry.page > lastPage)
                    lastPage = geometry.page;
            }
            if (block)
                out += block + "\n";
        }
        out += "\\end{document}\n";
        return out;
    }
}

/* One writer per region kind: the table `region` reads, so adding a kind is
 * one entry here and not another branch.  A kind with no writer exports as
 * nothing. */
Latex.kinds = new Map([
    ["pagebreak", () => "\\newpage\n"],
    ["separator", () => "\\par\\noindent\\rule{\\linewidth}{0.4pt}\\par\n"],
    ["text", (region) => {
        /* The title is metadata and \maketitle; not body prose. */
        if (region.style === "title")
            return "";
        if (region.style === "heading")
            return "\\section*{" +
                   (region.rich ? Latex.richText(region.source || "")
                                : Latex.escape(region.source || "")) +
                   "}\n";
        return region.rich ? Latex.richParagraphs(region.source || "")
                           : Latex.paragraphs(region.source || "");
    }],
    ["math", (region) => {
        let out = "\\noindent\\texttt{" + Latex.escape(region.source || "") +
                  "}\n";
        if (region.error)
            out += "\n\\textbf{Error:} " + Latex.escape(region.error) + "\n";
        else if (Latex.result(region))
            out += "\n\\[\n" + Latex.result(region) + "\n\\]\n";
        else if (region.result)
            out += "\n\\noindent\\texttt{" + Latex.escape(region.result) +
                   "}\n";
        return out;
    }],
    ["table", (region) => {
        const rows = Tabular.rows(region);
        const columns = Tabular.columns(rows);
        const align = region.align === "center" ? "c"
                    : region.align === "right" ? "r" : "l";
        let out = "\\begin{tabular}{" + align.repeat(columns) + "}\n";
        for (let r = 0; r < rows.length; r++) {
            const cells = [];
            for (let c = 0; c < columns; c++) {
                let cell = rows[r][c] === undefined ? "" : rows[r][c];
                cell = Latex.escape(cell);
                if (region.header === true && r === 0)
                    cell = "\\textbf{" + cell + "}";
                cells.push(cell);
            }
            out += cells.join(" & ") + " \\\\\n";
            if (region.header === true && r === 0)
                out += "\\hline\n";
        }
        return out + "\\end{tabular}\n";
    }],
    ["data", (region) => {
        let out = "\\begin{verbatim}\n" + (region.source || "") +
                  "\n\\end{verbatim}\n";
        try {
            out += "\\noindent\\texttt{" + Latex.escape(
                Data.summary(region.source || "", region.xcolumn || "",
                             region.ycolumn || "", region.degree,
                             region.model)) + "}\n";
        } catch (error) {
            out += "\\textbf{Error:} " + Latex.escape(error.message) + "\n";
        }
        return out;
    }],
    ["matrix", (region) => {
        let out = "";
        try {
            out += Latex.matrix(region.source || "") + "\n";
            out += "\\noindent\\texttt{" + Latex.escape(
                LinearAlgebra.summary(region.source || "",
                                      region.operation || "determinant",
                                      region.right || "")) + "}\n";
        } catch (error) {
            out += "\\textbf{Error:} " + Latex.escape(error.message) + "\n";
        }
        return out;
    }],
    ["solve", (region) => {
        let out = "\\begin{verbatim}\n" + (region.equations || "");
        if (region.variables)
            out += "\nvariables: " + region.variables;
        if (region.guess)
            out += "\nguess: " + region.guess;
        if (region.bounds)
            out += "\nbounds: " + region.bounds;
        if (region.weights)
            out += "\nweights: " + region.weights;
        if (region.mode === "minerr")
            out += "\nmode: minerr";
        if (region.constraints)
            out += "\nconstraints: " + region.constraints;
        out += "\n\\end{verbatim}\n";
        if (region.error)
            out += "\\textbf{Error:} " + Latex.escape(region.error) + "\n";
        else {
            if (region.result)
                out += "\\noindent\\texttt{" +
                       Latex.escape(region.result) + "}\n";
            if (region.diagnostics)
                out += "\\noindent\\texttt{" +
                       Latex.escape(region.diagnostics) + "}\n";
        }
        return out;
    }],
    ["ode", (region) => {
        let out = "\\noindent\\texttt{" + Latex.escape(
            (region.dae ? "F = 0" : "y' = " + (region.expression || ""))) +
            "}\\\\\n";
        out += "\\noindent\\texttt{" + Latex.escape(
            "x " + (region.x0 || "") + " .. " + (region.x1 || "") +
            ", y0 = " + (region.y0 || "")) + "}\n";
        if (region.error)
            out += "\n\\textbf{Error:} " + Latex.escape(region.error) + "\n";
        else if (region.result)
            out += "\n\\noindent\\texttt{" + Latex.escape(region.result) +
                   "}\n";
        return out;
    }],
    ["plot3d", (region) => {
        const lines = Plot3D.describe(region);
        let out = "\\noindent\\textbf{3D plot}\\\\\n";
        for (const line of lines)
            out += "\\texttt{" + Latex.escape(line) + "}\\\\\n";
        if (region.error)
            out += "\\textbf{Error:} " + Latex.escape(region.error) + "\n";
        return out;
    }],
    ["plot", (region) => {
        let out = "\\noindent\\texttt{" + Latex.escape(region.expression || "") +
                  " over [" + SolveBlock.formatSolveValue(region.xmin) + ", " +
                  SolveBlock.formatSolveValue(region.xmax) + "]}\n";
        for (const line of Plot.description(region))
            out += "\\noindent\\texttt{" + Latex.escape(line) + "}\n";
        return out;
    }],
    ["image", (region) => "\\noindent\\textit{[image: " +
        Latex.escape(region.alt || "image") + "]}\n"]
]);

Latex.symbols = {
    "α": "\\alpha", "β": "\\beta", "γ": "\\gamma", "δ": "\\delta", "ε": "\\varepsilon",
    "ζ": "\\zeta", "η": "\\eta", "θ": "\\theta", "ι": "\\iota", "κ": "\\kappa",
    "λ": "\\lambda", "μ": "\\mu", "ν": "\\nu", "ξ": "\\xi", "π": "\\pi", "ρ": "\\rho",
    "σ": "\\sigma", "τ": "\\tau", "υ": "\\upsilon", "φ": "\\varphi", "χ": "\\chi",
    "ψ": "\\psi", "ω": "\\omega", "Γ": "\\Gamma", "Δ": "\\Delta", "Θ": "\\Theta",
    "Λ": "\\Lambda", "Ξ": "\\Xi", "Π": "\\Pi", "Σ": "\\Sigma", "Φ": "\\Phi",
    "Ψ": "\\Psi", "Ω": "\\Omega", "∞": "\\infty", "pi": "\\pi", "infinity": "\\infty",
    "ℊ": "g_n", "°": "^{\\circ}", "µ": "\\mu"
};
