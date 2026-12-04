/*
 * Pdf -- a calculation paper as a document, not a screenshot.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 *
 * `Drawing.SavePdf` calls the draw function once per page with a Painter and
 * no widget, so a paper can be exported from a `main` project as well as from
 * a window.  The layout is a deliberately simple vertical flow: a heading, the
 * title and each region in order, a page break when the next one does not fit.
 * Math is set in the same monospace the editor uses and its result below it;
 * a plot is drawn by the same `Plot` the window uses.
 */
"use strict";

export class Pdf {

    static lines(text) {
        const value = typeof text === "string" ? text : String(text === undefined ? "" : text);
        return value.split("\n");
    }

    static columns(width, heading) {
        const usable = width === undefined ? 499 : width;
        /* An estimate for the page map, which has no painter to measure
         * with.  It is deliberately pessimistic -- wider than a proportional
         * font's average glyph -- so the map never promises less room than
         * `wrapWidth` draws into. */
        return Math.max(20, Math.floor(usable / (heading ? 9.6 : 6.2)));
    }

    static wrap(text, columns) {
        const out = [];
        const source = String(text === undefined || text === null ? "" : text);
        const paragraphs = source.split("\n");
        for (let p = 0; p < paragraphs.length; p++) {
            const words = new Regex(/\s+/).Split(paragraphs[p])
                .filter((word) => word.length);
            if (!words.length) {
                out.push("");
                continue;
            }
            let line = "";
            for (let i = 0; i < words.length; i++) {
                const word = words[i];
                if (!line) {
                    line = word;
                } else if (line.length + 1 + word.length <= columns) {
                    line += " " + word;
                } else {
                    out.push(line);
                    line = word;
                }
            }
            if (line)
                out.push(line);
        }
        return out;
    }

    /* The same wrap, measured with the painter's font instead of counted in
     * characters.  A proportional face has no fixed advance: the count is a
     * guess for the page map, and a line that guesses short runs off the
     * sheet, so the draw measures. */
    static wrapWidth(p, text, width, font) {
        p.Font = font;
        const out = [];
        const source = String(text === undefined || text === null ? "" : text);
        const paragraphs = source.split("\n");
        for (let i = 0; i < paragraphs.length; i++) {
            const words = new Regex(/\s+/).Split(paragraphs[i])
                .filter((word) => word.length);
            if (!words.length) {
                out.push("");
                continue;
            }
            const space = p.TextWidth(" ");
            let line = "", lineWidth = 0;
            for (let j = 0; j < words.length; j++) {
                const word = words[j];
                const wordWidth = p.TextWidth(word);
                if (line && lineWidth + space + wordWidth > width) {
                    out.push(line);
                    line = word;
                    lineWidth = wordWidth;
                } else {
                    line = line ? line + " " + word : word;
                    lineWidth += (line ? space : 0) + wordWidth;
                }
            }
            if (line)
                out.push(line);
        }
        return out;
    }

    static richFont(run, heading) {
        if (heading)
            return "Cantarell Bold 16";
        if (run.bold)
            return "Cantarell Bold 10";
        if (run.italic)
            return "Cantarell Italic 10";
        return "Cantarell 10";
    }

    static richWords(text) {
        const runs = Rich.runs(text);
        const words = [];
        for (let r = 0; r < runs.length; r++) {
            const run = runs[r];
            let current = "";
            const push = () => {
                if (current) {
                    words.push({ text: current, bold: run.bold,
                                 italic: run.italic });
                    current = "";
                }
            };
            for (let i = 0; i < run.text.length; i++) {
                const c = run.text[i];
                if (c === "\n") {
                    push();
                    words.push({ break: true });
                } else if (c === " " || c === "\t") {
                    push();
                    words.push({ space: true });
                } else {
                    current += c;
                }
            }
            push();
        }
        return words;
    }

    static richLines(p, text, width, heading) {
        const source = String(text === undefined || text === null ? "" : text);
        const sourceLines = source.split("\n");
        const lines = [];
        for (let s = 0; s < sourceLines.length; s++) {
            const raw = sourceLines[s];
            if (!raw.trim()) {
                lines.push({ words: [], bullet: false, indent: 0 });
                continue;
            }
            const bullet = raw.slice(0, 2) === "- ";
            const words = Pdf.richWords(bullet ? raw.slice(2) : raw);
            const available = width - (bullet ? 16 : 0);
            let line = [], lineWidth = 0, first = true;
            const push = () => {
                lines.push({ words: line, bullet: bullet && first,
                             indent: bullet && !first ? 16 : 0 });
                first = false;
                line = [];
                lineWidth = 0;
            };
            for (let i = 0; i < words.length; i++) {
                const word = words[i];
                if (word.break) {
                    push();
                    continue;
                }
                if (word.space) {
                    if (line.length) {
                        line.push(word);
                        lineWidth += p.TextWidth(" ");
                    }
                    continue;
                }
                p.Font = Pdf.richFont(word, heading);
                const wordWidth = p.TextWidth(word.text);
                if (line.length && lineWidth + wordWidth > available)
                    push();
                line.push(word);
                lineWidth += wordWidth;
            }
            if (line.length || (bullet && first))
                push();
        }
        return lines;
    }

    static drawRich(p, lines, x, y, heading, lineHeight, width, align) {
        for (let l = 0; l < lines.length; l++) {
            const line = lines[l];
            let lineWidth = 0;
            for (let w = 0; w < line.words.length; w++) {
                const word = line.words[w];
                if (word.space) {
                    p.Font = heading ? "Cantarell Bold 16" : "Cantarell 10";
                    lineWidth += p.TextWidth(" ");
                } else {
                    p.Font = Pdf.richFont(word, heading);
                    lineWidth += p.TextWidth(word.text);
                }
            }
            let offset = 0;
            if (width && align === "center")
                offset = (width - lineWidth) / 2;
            else if (width && align === "right")
                offset = width - lineWidth;
            if (offset < 0)
                offset = 0;
            let at = x + offset + (line.indent || 0);
            if (line.bullet) {
                p.Font = heading ? "Cantarell Bold 16" : "Cantarell 10";
                p.Text("•", x + offset, y + l * lineHeight);
                at = x + offset + 16;
            }
            for (let w = 0; w < line.words.length; w++) {
                const word = line.words[w];
                if (word.space) {
                    p.Font = heading ? "Cantarell Bold 16" : "Cantarell 10";
                    at += p.TextWidth(" ");
                    continue;
                }
                p.Font = Pdf.richFont(word, heading);
                p.Text(word.text, at, y + l * lineHeight);
                at += p.TextWidth(word.text);
            }
        }
    }

    static textSpec(textStyles, name) {
        const styles = Document.textStylesResolved(textStyles);
        return styles[name] || styles.body;
    }

    static textLineHeight(spec) {
        return Math.max(14, Math.round(spec.size * 1.25));
    }

    static textTop(spec) {
        return Math.max(10, Math.round(spec.size * 1.05));
    }

    static height(region, width, style, textStyles) {
        if (region.type === "pagebreak")
            return 0;
        if (region.type === "math") {
            const sourceStyle = Document.mathStyleFor(region, style);
            const resultStyle = Document.resultStyle(style);
            const source = MathLayout.height(region.source || "", sourceStyle);
            if (Pdf.isEvaluation(region) && Pdf.result(region)) {
                const shown = region.format ? Pdf.result(region)
                                            : (region.latex || Pdf.result(region));
                return Math.max(34, source + 6,
                                MathLayout.height(shown, resultStyle) + 6);
            }
            let result = 8;
            if (Pdf.result(region)) {
                result = region.latex
                       ? MathLayout.height(region.latex, resultStyle) + 6
                       : 24;
            }
            return Math.max(34, source + 6) + result;
        }
        if (region.type === "text") {
            const spec = Pdf.textSpec(textStyles, region.style);
            const big = spec.size >= 14 || spec.bold;
            const columns = Pdf.columns(width, big);
            const source = region.rich ? Rich.plain(region.source)
                                       : region.source;
            const lines = Pdf.wrap(source, columns).length;
            const lineHeight = Pdf.textLineHeight(spec);
            return Pdf.textTop(spec) +
                   (lines + (region.rich ? 2 : 0)) * lineHeight;
        }
        if (region.type === "data") {
            const source = Pdf.lines(region.source || "").length;
            const summary = Pdf.lines(Data.summary(
                region.source || "", region.xcolumn || "",
                region.ycolumn || "", region.degree,
                region.model)).length;
            return 12 + source * 12 + summary * 12 + 196;
        }
        if (region.type === "matrix") {
            const source = Pdf.lines(region.source || "").length;
            let result = "";
            try {
                result = LinearAlgebra.summary(region.source || "",
                                               region.operation || "determinant",
                                               region.right || "");
            } catch (error) {
                result = "Error: " + error.message;
            }
            return 12 + source * 14 + Pdf.lines(result).length * 14 + 8;
        }
        if (region.type === "plot")
            return region.height > 0 ? region.height : 226;
        if (region.type === "solve") {
            const lines = Pdf.lines(region.equations || "").length +
                          (region.constraints ? 1 : 0);
            const residual = region.residual
                           ? Pdf.lines(region.residual).length : 0;
            const diagnostics = region.diagnostics
                              ? Pdf.lines(region.diagnostics).length : 0;
            return 12 + lines * 14 + (Pdf.result(region) ? 24 : 8) +
                   (residual ? residual * 12 + 4 : 0) +
                   diagnostics * 12;
        }
        if (region.type === "ode") {
            const curve = (region.series && region.series.length > 0 &&
                           region.series[0].length > 1) ||
                          (region.samples && region.samples.length > 1);
            return (curve ? 226 : 48) +
                   (region.initialNote ? 14 : 0) +
                   (region.records ? region.records.length * 16 : 0);
        }
        return 20;
    }

    /* A trailing `=` evaluates: the result belongs on the same line, after
     * the sign, not on a line of its own. */
    static isEvaluation(region) {
        if (!region || region.type !== "math")
            return false;
        const source = String(region.source || "").trim();
        if (!source || source[source.length - 1] !== "=")
            return false;
        const tail = source.slice(-2);
        if (tail === ":=" || tail === "<=" || tail === ">=" || tail === "!=")
            return false;
        try {
            const node = MathAst.parse(source);
            return node !== null && node.type === "eval";
        } catch (error) {
            return false;
        }
    }

    static result(region) {
        if (region.error)
            return "Error: " + region.error;
        if (!region.result)
            return "";

        /* A definition says what is defined; it does not evaluate to a line
         * of its own.  The engine still keeps the value for the regions that
         * use the name. */
        if (region.definition)
            return "";
        /* Mathcad shows a result when the line asks for one with `=`; an
         * expression on its own is displayed, not evaluated. */
        if (region.type === "math" && !Pdf.isEvaluation(region))
            return "";
        let text = region.result;
        if (region.format)
            text = ResultFormat.text(text, region.format);
        return (region.approximate ? "≈ " : "") + text;
    }

    /* The fixed furniture of a sheet: squared paper, the title, an optional
     * header, the rule under it and the footer.  The window and the PDF call
     * the same function in page coordinates. */
    static drawTextLine(p, text, page, margins, y, align) {
        if (!text)
            return;
        const width = p.TextWidth(text);
        let x = margins.left;
        if (align === "center")
            x = (page.width - width) / 2;
        else if (align === "right")
            x = page.width - margins.right - width;
        p.Text(text, x, y);
    }

    static drawChrome(p, document, pageNumber, pages) {
        const page = Document.pageOf(document);
        const margins = Document.marginsOf(document);
        const grid = Document.gridOf(document);

        if (grid.show) {
            const step = grid.size * 72 / 25.4;
            const right = page.width - margins.right;
            const bottom = page.height - margins.bottom;
            p.LineWidth = 1;
            let n = 0;
            for (let x = margins.left; x <= right + 0.01; x += step) {
                p.Color = n % 5 === 0 ? "#dcdcdc" : "#efefef";
                p.MoveTo(x, margins.top);
                p.LineTo(x, bottom);
                p.Stroke();
                n++;
            }
            n = 0;
            for (let y = margins.top; y <= bottom + 0.01; y += step) {
                p.Color = n % 5 === 0 ? "#dcdcdc" : "#efefef";
                p.MoveTo(margins.left, y);
                p.LineTo(right, y);
                p.Stroke();
                n++;
            }
        }

        const header = Document.pageTextOf(document, "header");
        const headerText = Document.pageText(header.text, document,
                                             pageNumber, pages);
        if (header.enabled && headerText) {
            p.Font = "Cantarell 8";
            p.Color = "#666666";
            Pdf.drawTextLine(p, headerText, page, margins, 30, header.align);
        }

        p.LineWidth = 1;
        p.Color = "#bbbbbb";
        p.MoveTo(margins.left, 44);
        p.LineTo(page.width - margins.right, 44);
        p.Stroke();

        const footer = Document.pageTextOf(document, "footer");
        const footerText = Document.pageText(footer.text, document,
                                             pageNumber, pages);
        if (footer.enabled && footerText) {
            p.Font = "Cantarell 8";
            p.Color = "#666666";
            Pdf.drawTextLine(p, footerText, page, margins, page.height - 20,
                             footer.align);
        }
    }

    /* The page each region lands on, with its y and the flags the editor
     * needs to draw a page separator.  `write` and the window share it. */
    static pageMap(document, options) {
        const page = Document.pageOf(document);
        const margins = Document.marginsOf(document);
        const width = page.width, height = page.height;
        const top = 58, bottom = 36;
        const usable = height - margins.top - margins.bottom;
        let current = 1;
        let y = margins.top + top;
        const map = [];

        for (let i = 0; i < document.regions.length; i++) {
            const region = document.regions[i];
            if (region.type === "pagebreak") {
                if (y > margins.top + top) {
                    current++;
                    y = margins.top + top;
                }
                map.push({ page: current, y: y, height: 0,
                           startsPage: true, pagebreak: true });
                continue;
            }
            let regionHeight = Pdf.height(region,
                                          width - margins.left - margins.right,
                                          document.mathStyles,
                                          document.textStyles);
            /* The window editing a region on the page reserves the room the
             * live editor takes, so the sheet below it reflows instead of
             * being hidden under the editor. */
            if (options && options.inlineIndex === i &&
                options.inlineHeight > regionHeight)
                regionHeight = options.inlineHeight;
            let startsPage = false;
            if (y + regionHeight > margins.top + usable) {
                current++;
                y = margins.top + top;
                startsPage = true;
            }
            map.push({ page: current, y: y, height: regionHeight,
                       startsPage: startsPage, pagebreak: false });
            y += regionHeight + 8;
        }
        return { pages: Math.max(1, current), map: map,
                 width: width, height: height,
                 margins: margins, margin: margins.left,
                 top: top, bottom: bottom, usable: usable };
    }

    static pageCount(document) {
        let pages = 1;
        for (let i = 0; i < document.regions.length; i++) {
            const geometry = Document.geometryOf(document.regions[i]);
            if (geometry && geometry.page > pages)
                pages = geometry.page;
        }
        return pages;
    }

    /* One sheet, at the document's own size or scaled into the paper the
     * printer gives.  `write` and `Printer` share this body. */
    static drawPage(p, document, pageNumber, width, height, engine) {
        const page = Document.pageOf(document);
        const pageW = page.width, pageH = page.height;
        const scale = Math.min(width / pageW, height / pageH);
        const pages = Pdf.pageCount(document);

        p.Antialias = true;
        p.Push();
        p.Translate((width - pageW * scale) / 2,
                    (height - pageH * scale) / 2);
        p.Scale(scale);

        Pdf.drawChrome(p, document, pageNumber, pages);

        for (let i = 0; i < document.regions.length; i++) {
            const region = document.regions[i];
            const geometry = Document.geometryOf(region);
            if (!geometry || region.type === "pagebreak" ||
                geometry.page !== pageNumber)
                continue;
            Pdf.draw(p, region, geometry.y, geometry.width, engine,
                     geometry.x, document.mathStyles, document.textStyles);
        }

        p.Pop();
    }

    /* The PDF draws the objects where the document says they are.  A
     * document from the old flow format is given coordinates first, from the
     * same map it printed with, so its pages do not move. */
    static write(path, document, engine) {
        if (Document.needsFlow(document) && engine)
            engine.evaluateDocument(document);
        Document.placeFlow(document);
        const pages = Pdf.pageCount(document);
        const page = Document.pageOf(document);
        Drawing.SavePdf(path, page.width, page.height, pages, (p, pageNumber) => {
            Pdf.drawPage(p, document, pageNumber, page.width, page.height,
                         engine);
        });
        return pages;
    }

    static draw(p, region, y, width, engine, margin, style, textStyles) {
        const x = margin === undefined ? 48 : margin;
        if (region.type === "pagebreak")
            return;

        if (region.type === "math") {
            const sourceStyle = Document.mathStyleFor(region, style);
            const resultStyle = Document.resultStyle(style);
            if (region.error) {
                sourceStyle.color = "#a51d2d";
                resultStyle.color = "#a51d2d";
            }
            const sourceHeight = Math.max(28, MathLayout.height(region.source || "", sourceStyle) + 4);
            p.Color = sourceStyle.color || "#333333";
            MathLayout.draw(p, x, y + 2, region.source || "", width,
                            sourceHeight, sourceStyle);

            if (Pdf.isEvaluation(region)) {
                const text = Pdf.result(region);
                if (text) {
                    const sourceBox = MathLayout.layout(region.source || "",
                                                        undefined, sourceStyle);
                    const resultText = region.format ? text
                                                     : (region.latex || text);
                    const resultBox = MathLayout.layout(resultText, undefined,
                                                       resultStyle);
                    if (sourceBox && resultBox) {
                        const rx = x + sourceBox.w + 10;
                        const ry = y + 2 + sourceBox.axis - resultBox.axis;
                        p.Color = region.error ? "#a51d2d" : "#111111";
                        MathLayout.draw(p, rx, ry, resultText,
                                        Math.max(40, width - sourceBox.w - 10),
                                        resultBox.h + 4, resultStyle);
                    }
                }
                return;
            }

            const result = Pdf.result(region);
            if (result) {
                if (region.latex) {
                    p.Color = sourceStyle.color || "#111111";
                    MathLayout.draw(p, x + 12, y + sourceHeight + 4,
                                    region.latex, width - 12,
                                    MathLayout.height(region.latex, resultStyle) + 4,
                                    resultStyle);
                } else {
                    p.Font = "Cantarell Bold 10";
                    p.Color = region.error ? "#a51d2d" : "#111111";
                    p.Text(result, x + 12, y + sourceHeight + 4);
                }
            }
            return;
        }

        if (region.type === "text") {
            const spec = Pdf.textSpec(textStyles, region.style);
            const big = spec.size >= 14 || spec.bold;
            p.Color = region.style === "body" ? "#222222" : "#111111";
            const align = Document.textAlign(region.align);
            if (region.rich) {
                const lines = Pdf.richLines(p, region.source, width, big);
                Pdf.drawRich(p, lines, x, y + Pdf.textTop(spec), big,
                             Pdf.textLineHeight(spec), width, align);
                return;
            }
            const font = Document.fontValue(spec);
            const lines = Pdf.wrapWidth(p, region.source, width, font);
            p.Font = font;
            for (let i = 0; i < lines.length; i++) {
                let at = x;
                if (align === "center")
                    at = x + (width - p.TextWidth(lines[i])) / 2;
                else if (align === "right")
                    at = x + width - p.TextWidth(lines[i]);
                if (at < x)
                    at = x;
                p.Text(lines[i], at, y + Pdf.textTop(spec) +
                                  i * Pdf.textLineHeight(spec));
            }
            return;
        }

        if (region.type === "solve") {
            const lines = Pdf.lines(region.equations || "");
            p.Font = "Monospace 10";
            p.Color = "#333333";
            for (let i = 0; i < lines.length; i++)
                p.Text(lines[i], x, y + 12 + i * 14);
            let used = lines.length;
            if (region.constraints) {
                p.Text("constraints: " + region.constraints, x,
                       y + 12 + used * 14);
                used++;
            }
            const result = Pdf.result(region);
            let row = y + 16 + used * 14;
            if (result) {
                p.Font = "Cantarell Bold 10";
                p.Color = region.error ? "#a51d2d" : "#111111";
                p.Text(result, x + 12, row);
            }
            let next = row + 16;
            if (region.residual) {
                const residuals = Pdf.lines(region.residual);
                p.Font = "Monospace 9";
                p.Color = "#333333";
                for (let i = 0; i < residuals.length; i++)
                    p.Text(residuals[i], x + 12, next + i * 12);
                next += residuals.length * 12 + 4;
            }
            if (region.diagnostics) {
                const diagnostics = Pdf.lines(region.diagnostics);
                p.Font = "Monospace 8";
                p.Color = "#333333";
                for (let i = 0; i < diagnostics.length; i++)
                    p.Text(diagnostics[i], x + 12, next + i * 12);
            }
            return;
        }

        if (region.type === "ode") {
            p.Font = "Monospace 10";
            p.Color = "#333333";
            p.Text(region.dae
                   ? "F = 0"
                   : "y" + "'".repeat(region.order || 1) + " = " +
                     (region.expression || "") +
                     (region.stiff ? "  [stiff]" : ""), x, y + 12);
            const end = Engine.finite(region.xmax)
                      ? region.xmax : Number(region.x1);
            const endText = Engine.formatSolveValue(end) +
                            (region.xUnit ? " " + region.xUnit : "");
            let initial = region.dae
                ? ", y1(" + region.x0 + ") = " + region.y0
                : ", y(" + region.x0 + ") = " + region.y0;
            if (!region.dae && (region.order || 1) > 1) {
                const derivatives = String(region.dy0 || "").split(",")
                    .map((value) => value.trim());
                for (let i = 1; i < (region.order || 1); i++)
                    initial += ", y" + "'".repeat(i) + "(" + region.x0 +
                               ") = " + (derivatives[i - 1] || "");
            }
            p.Text("x " + region.x0 + " .. " + endText + initial, x, y + 28);
            const result = Pdf.result(region);
            const hasCurve = (region.series && region.series.length > 0 &&
                              region.series[0].length > 1) ||
                             (region.samples && region.samples.length > 1);
            if (region.series && region.series.length > 0 &&
                region.series[0].length > 1) {
                p.Push();
                p.Translate(x, y + 32);
                Plot.drawSeries(p, width, 168, region.series,
                                region.xmin, region.xmax,
                                region.dae
                                ? "F = 0"
                                : "y" + "'".repeat(region.order || 1) + " = " +
                                  (region.expression || "") +
                                  (region.stiff ? "  [stiff]" : "") +
                                  (region.xUnit ? "  (x in " + region.xUnit + ")" : ""),
                                region.legend || region.names,
                                region.markers);
                p.Pop();
            } else if (region.samples && region.samples.length > 1) {
                p.Push();
                p.Translate(x, y + 32);
                Plot.drawSamples(p, width, 168, region.samples,
                                 region.xmin, region.xmax,
                                 "y' = " + (region.expression || ""));
                p.Pop();
            }
            let row = hasCurve ? y + 204 : y + 48;
            if (result) {
                p.Font = "Cantarell Bold 10";
                p.Color = region.error ? "#a51d2d" : "#111111";
                p.Text(result, x + 12, row);
            }
            let recordRow = row + 16;
            if (region.initialNote) {
                p.Font = "Cantarell 9";
                p.Color = "#666666";
                p.Text(region.initialNote, x + 12, row + 14);
                recordRow += 14;
            }
            const records = region.records || [];
            if (records.length) {
                p.Font = "Monospace 9";
                p.Color = "#333333";
                for (let i = 0; i < records.length; i++)
                    p.Text(records[i], x + 12, recordRow + i * 14);
            }
            return;
        }

        if (region.type === "matrix") {
            const source = Pdf.lines(region.source || "");
            p.Font = "Monospace 9";
            p.Color = "#333333";
            for (let i = 0; i < source.length; i++)
                p.Text(source[i], x, y + 12 + i * 14);
            let result = "";
            try {
                result = LinearAlgebra.summary(region.source || "",
                                               region.operation || "determinant",
                                               region.right || "");
            } catch (error) {
                result = "Error: " + error.message;
            }
            const lines = Pdf.lines(result);
            p.Font = "Monospace 10";
            for (let i = 0; i < lines.length; i++)
                p.Text(lines[i], x + 12, y + 20 + source.length * 14 + i * 14);
            return;
        }

        if (region.type === "data") {
            const source = Pdf.lines(region.source || "");
            p.Font = "Monospace 9";
            p.Color = "#333333";
            for (let i = 0; i < source.length; i++)
                p.Text(source[i], x, y + 12 + i * 12);
            const summary = Pdf.lines(Data.summary(
                region.source || "", region.xcolumn || "",
                region.ycolumn || "", region.degree,
                region.model));
            p.Font = "Monospace 8";
            const top = y + 12 + source.length * 12 + 8;
            for (let i = 0; i < summary.length; i++)
                p.Text(summary[i], x, top + i * 12);
            p.Push();
            p.Translate(x, top + summary.length * 12 + 8);
            if (region.chart === "histogram")
                Data.drawHistogram(p, width, 180, region.source || "",
                                   region.xcolumn || "", region.bins);
            else if (region.chart === "box")
                Data.drawBox(p, width, 180, region.source || "",
                             region.ycolumn || region.xcolumn || "");
            else if (region.chart === "residuals")
                Data.drawResiduals(p, width, 180, region.source || "",
                                   region.xcolumn || "",
                                   region.ycolumn || "", region.degree);
            else
                Data.draw(p, width, 180, region.source || "",
                          region.xcolumn || "", region.ycolumn || "",
                          region.degree, region.palette, region.band,
                          region.model);
            p.Pop();
            return;
        }

        if (region.type === "plot") {
            const chart = region.height > 0
                        ? Math.max(60, region.height - 16) : 210;
            const list = Plot.expressions(region.expression || "");
            p.Push();
            p.Translate(x, y);
            Plot.draw(p, width, chart, engine,
                      region.expression || "", region.xmin, region.xmax,
                      240, region.labels || "",
                      region.xlabel || region.xname || "x",
                      region.ylabel || (list[0] || ""),
                      Plot.regionOptions(region, style));
            p.Pop();
        }
    }
}
