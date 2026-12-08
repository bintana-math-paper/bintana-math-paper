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

    static richText(text) {
        const runs = Rich.runs(text);
        let out = "";
        for (let i = 0; i < runs.length; i++) {
            const value = Latex.escape(runs[i].text);
            if (runs[i].bold)
                out += "\\textbf{" + value + "}";
            else if (runs[i].italic)
                out += "\\textit{" + value + "}";
            else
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
            const flush = () => {
                if (items) {
                    out.push("\\begin{itemize}\n" + items.join("\n") +
                             "\n\\end{itemize}");
                    items = null;
                }
            };
            for (let l = 0; l < lines.length; l++) {
                const line = lines[l].trim();
                if (!line) {
                    flush();
                    continue;
                }
                if (line.slice(0, 2) === "- ") {
                    if (!items)
                        items = [];
                    items.push("\\item " + Latex.richText(line.slice(2)));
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
        if (region.type === "pagebreak")
            return "\\newpage\n";
        if (region.type === "text") {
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
        }

        if (region.type === "math") {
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
        }

        if (region.type === "table") {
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
        }

        if (region.type === "data") {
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
        }

        if (region.type === "matrix") {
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
        }

        if (region.type === "solve") {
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
        }

        if (region.type === "ode") {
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
        }

        if (region.type === "plot3d") {
            const lines = Plot3D.describe(region);
            let out = "\\noindent\\textbf{3D plot}\\\\\n";
            for (const line of lines)
                out += "\\texttt{" + Latex.escape(line) + "}\\\\\n";
            if (region.error)
                out += "\\textbf{Error:} " + Latex.escape(region.error) + "\n";
            return out;
        }

        if (region.type === "plot") {
            return "\\noindent\\texttt{" + Latex.escape(
                region.expression || "") + " over [" +
                Engine.formatSolveValue(region.xmin) + ", " +
                Engine.formatSolveValue(region.xmax) + "]}\n";
        }

        if (region.type === "image") {
            return "\\noindent\\textit{[image: " +
                   Latex.escape(region.alt || "image") + "]}\n";
        }

        return "";
    }

    static document(document) {
        let out = "\\documentclass[11pt]{article}\n" +
                  "\\usepackage{amsmath}\n" +
                  "\\usepackage{amssymb}\n" +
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
