/*
 * Latex -- a solved paper as a LaTeX document.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 *
 * The export is deliberately plain: prose as paragraphs, math as its source
 * and, when Qalculate 5.12 supplied it, the result's LaTeX; data and matrices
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

    /* A `#rrggbb` as the `rgb` model LaTeX's xcolor takes. */
    static rgb(hex) {
        return [Number.parseInt(hex.slice(1, 3), 16),
                Number.parseInt(hex.slice(3, 5), 16),
                Number.parseInt(hex.slice(5, 7), 16)].join(",");
    }

    static richText(text) {
        const runs = Rich.runs(text);
        let out = "";
        for (let i = 0; i < runs.length; i++) {
            let value = Latex.escape(runs[i].text);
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
                cells.push(Engine.formatSolveValue(matrix[r][c]));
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
        let out = "\\documentclass[11pt]{article}\n" +
                  "\\usepackage{amsmath}\n" +
                  "\\usepackage{amssymb}\n" +
                  "\\usepackage{xcolor}\n" +
                  "\\usepackage[normalem]{ulem}\n" +
                  "\\setlength{\\parindent}{0pt}\n" +
                  "\\title{" + Latex.escape(Document.titleText(document) ||
                                            "Math Papper") +
                  "}\n" +
                  "\\date{}\n" +
                  "\\begin{document}\n" +
                  "\\maketitle\n\n";
        for (let i = 0; i < document.regions.length; i++) {
            const block = Latex.region(document.regions[i]);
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
        else if (region.latex)
            out += "\n\\[\n" + region.latex + "\n\\]\n";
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
    ["plot", (region) => "\\noindent\\texttt{" + Latex.escape(
        region.expression || "") + " over [" +
        Engine.formatSolveValue(region.xmin) + ", " +
        Engine.formatSolveValue(region.xmax) + "]}\n"],
    ["image", (region) => "\\noindent\\textit{[image: " +
        Latex.escape(region.alt || "image") + "]}\n"]
]);
