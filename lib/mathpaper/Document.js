/*
 * Document -- the persisted shape of a calculation paper.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 *
 * A document is a version, a title and an ordered list of regions.  A region
 * is a plain object: `{ type: "math", source }`, `{ type: "text", source }` or
 * `{ type: "plot", expression, xmin, xmax }`.  Results are not saved; opening
 * a document evaluates it again, which is the point of a live paper.
 *
 * The JSON is deliberately all there is: a file with no hidden state, which
 * diffs in git and can be written by another tool.
 */
"use strict";

export class Document {

    constructor(title) {
        this.format = "bintana-mathpaper/1";
        this.title = typeof title === "string" && title ? title : "Untitled";
        this.precision = 10;
        this.margin = 48;
        this.regions = [];
    }

    static modelName(value) {
        if (value === "exponential" || value === "power" ||
            value === "logistic")
            return value;
        return "polynomial";
    }

    static reduceMode(value) {
        if (value === true || value === "once")
            return "once";
        if (value === "twice")
            return "twice";
        return "none";
    }

    static bandMode(value) {
        if (value === true)
            return "confidence";
        if (value === "confidence" || value === "prediction" ||
            value === "both")
            return value;
        return "none";
    }

    static paletteName(value) {
        if (value === "warm" || value === "cool" || value === "mono")
            return value;
        return "default";
    }

    static marginValue(value) {
        const margin = Math.floor(Number(value));
        if (!Document.finite(margin))
            return 48;
        if (margin < 24)
            return 24;
        if (margin > 96)
            return 96;
        return margin;
    }

    static fitDegree(value) {
        const degree = Math.floor(Number(value));
        if (!Document.finite(degree) || degree < 0)
            return 1;
        return degree > 5 ? 5 : degree;
    }

    static histogramBins(value) {
        const bins = Math.floor(Number(value));
        if (!Document.finite(bins) || bins < 0)
            return 0;
        return bins > 50 ? 50 : bins;
    }

    /* Significant digits Qalculate and the formatted results use. */
    static precisionValue(value) {
        if (!Document.finite(value))
            return 10;
        value = Math.floor(value);
        if (value < 1)
            return 1;
        if (value > 15)
            return 15;
        return value;
    }

    static finite(value) {
        return typeof value === "number" && value === value &&
               value !== Infinity && value !== -Infinity;
    }

    /* Move a copied region a little, keeping it on the page. */
    static nudgeGeometry(region, dx, dy) {
        const geometry = Document.geometryOf(region);
        if (!geometry)
            return region;
        region.x = Math.max(0, Math.min(595 - geometry.width,
                                        geometry.x + dx));
        region.y = Math.max(0, Math.min(842 - geometry.height,
                                        geometry.y + dy));
        return region;
    }

    static applyGeometry(target, geometry) {
        if (!target || !geometry)
            return target;
        target.page = geometry.page;
        target.x = geometry.x;
        target.y = geometry.y;
        target.width = geometry.width;
        target.height = geometry.height;
        return target;
    }

    /* Where a region is on the sheet.  A region without geometry is from the
     * old flow format: `placeFlow` gives it the coordinates the PDF layout
     * would have used, so an old paper opens where it printed. */
    static geometryOf(region) {
        if (!region)
            return null;
        const page = Math.floor(Number(region.page));
        const x = Number(region.x), y = Number(region.y);
        const width = Number(region.width), height = Number(region.height);
        if (!Document.finite(page) || page < 1)
            return null;
        if (!Document.finite(x) || !Document.finite(y))
            return null;
        if (!Document.finite(width) || width < 1)
            return null;
        if (!Document.finite(height) || height < 0)
            return null;
        return { page: page, x: x, y: y, width: width, height: height };
    }

    /* The migration from the flow format.  `Pdf.pageMap` is the old layout:
     * reuse it once, then the coordinates are the document. */
    static needsFlow(document) {
        for (let i = 0; i < document.regions.length; i++) {
            if (document.regions[i].type !== "pagebreak" &&
                !Document.geometryOf(document.regions[i]))
                return true;
        }
        return false;
    }

    static placeFlow(document) {
        if (!Document.needsFlow(document))
            return document;

        const layout = Pdf.pageMap(document);
        for (let i = 0; i < document.regions.length; i++) {
            const region = document.regions[i];
            if (Document.geometryOf(region))
                continue;
            const entry = layout.map[i];
            if (!entry)
                continue;
            if (region.type === "pagebreak") {
                region.page = entry.page;
                region.x = 0;
                region.y = 0;
                region.width = 1;
                region.height = 0;
                continue;
            }
            region.page = entry.page;
            region.x = layout.margin;
            region.y = entry.y;
            region.width = layout.width - 2 * layout.margin;
            region.height = entry.height;
        }
        return document;
    }

    static parse(text) {
        let data;
        try {
            data = JSON.parse(text);
        } catch (error) {
            throw new Error("this is not a Math Papper document (its JSON does not parse)");
        }

        if (!data || data.format !== "bintana-mathpaper/1" ||
            !Array.isArray(data.regions))
            throw new Error("this is not a Math Papper document (no bintana-mathpaper/1 regions)");

        const document = new Document(typeof data.title === "string" ? data.title : "Untitled");
        document.precision = Document.precisionValue(data.precision);
        document.margin = Document.marginValue(data.margin);

        for (let i = 0; i < data.regions.length; i++) {
            const region = data.regions[i];
            if (!region || typeof region.type !== "string")
                continue;
            const count = document.regions.length;

            if (region.type === "math") {
                document.regions.push({
                    type: "math",
                    source: typeof region.source === "string" ? region.source : ""
                });
            } else if (region.type === "pagebreak") {
                document.regions.push({ type: "pagebreak" });
            } else if (region.type === "text") {
                document.regions.push({
                    type: "text",
                    source: typeof region.source === "string" ? region.source : "",
                    style: region.style === "heading" ? "heading" : "body",
                    rich: region.rich === true
                });
            } else if (region.type === "data") {
                document.regions.push({
                    type: "data",
                    source: typeof region.source === "string" ? region.source : "",
                    xcolumn: typeof region.xcolumn === "string" ? region.xcolumn : "",
                    ycolumn: typeof region.ycolumn === "string" ? region.ycolumn : "",
                    chart: region.chart === "histogram" ? "histogram"
                         : region.chart === "box" ? "box"
                         : region.chart === "residuals" ? "residuals"
                         : "scatter",
                    degree: Document.fitDegree(region.degree),
                    model: Document.modelName(region.model),
                    palette: Document.paletteName(region.palette),
                    band: Document.bandMode(region.band),
                    bins: Document.histogramBins(region.bins)
                });
            } else if (region.type === "matrix") {
                document.regions.push({
                    type: "matrix",
                    source: typeof region.source === "string" ? region.source : "",
                    operation: region.operation || "determinant",
                    right: typeof region.right === "string" ? region.right : ""
                });
            } else if (region.type === "ode") {
                document.regions.push({
                    type: "ode",
                    expression: typeof region.expression === "string" ? region.expression : "",
                    x0: typeof region.x0 === "string" ? region.x0 : "0",
                    y0: typeof region.y0 === "string" ? region.y0 : "1",
                    x1: typeof region.x1 === "string" ? region.x1 : "2",
                    steps: typeof region.steps === "string" ? region.steps : "40",
                    tolerance: typeof region.tolerance === "string" ? region.tolerance : "",
                    event: typeof region.event === "string" ? region.event : "",
                    stiff: region.stiff === true,
                    order: typeof region.order === "number" &&
                           region.order >= 1 && region.order <= 6
                           ? Math.floor(region.order) : 1,
                    dy0: typeof region.dy0 === "string" ? region.dy0 : "",
                    dae: region.dae === true,
                    reduce: Document.reduceMode(region.reduce)
                });
            } else if (region.type === "solve") {
                document.regions.push({
                    type: "solve",
                    equations: typeof region.equations === "string" ? region.equations : "",
                    variables: typeof region.variables === "string" ? region.variables : "",
                    guess: typeof region.guess === "string" ? region.guess : "",
                    bounds: typeof region.bounds === "string" ? region.bounds : "",
                    weights: typeof region.weights === "string" ? region.weights : "",
                    mode: region.mode === "minerr" ? "minerr" : "find",
                    constraints: typeof region.constraints === "string"
                               ? region.constraints : ""
                });
            } else if (region.type === "plot") {
                let xmin = Number(region.xmin);
                let xmax = Number(region.xmax);
                if (!Document.finite(xmin)) xmin = 0;
                if (!Document.finite(xmax) || xmax === xmin) xmax = xmin + 1;
                document.regions.push({
                    type: "plot",
                    expression: typeof region.expression === "string" ? region.expression : "sin(x)",
                    xname: typeof region.xname === "string" && region.xname.trim()
                          ? region.xname.trim() : "x",
                    xmin: xmin,
                    xmax: xmax,
                    labels: typeof region.labels === "string" ? region.labels : "",
                    xlabel: typeof region.xlabel === "string" ? region.xlabel : "",
                    ylabel: typeof region.ylabel === "string" ? region.ylabel : "",
                    style: region.style === "dashed" || region.style === "dotted"
                          ? region.style : "solid",
                    lineWidth: Document.finite(Number(region.lineWidth))
                          ? Math.max(1, Math.min(6, Math.floor(Number(region.lineWidth)))) : 2,
                    color: typeof region.color === "string" ? region.color : "",
                    legend: ["top-left", "top-right", "bottom-left",
                             "bottom-right", "none"].indexOf(region.legend) >= 0
                          ? region.legend : "none"
                });
            }

            if (document.regions.length > count) {
                Document.applyGeometry(document.regions[count],
                                       Document.geometryOf(region));
                const format = ResultFormat.of(region.format);
                if (format)
                    document.regions[count].format = format;
            }
        }
        return document;
    }

    /* What a new window opens with: enough to show the three regions and a
     * unit-aware calculation, and nothing that pretends to be a full paper. */
    static example() {
        const document = new Document("A calculation paper");

        document.regions.push({
            type: "text",
            source: "Math Papper\nA text region, live math with units, and a plot.\n" +
                    "Edit a math region; everything below it is calculated again in order."
        });
        document.regions.push({ type: "math", source: "mass := 2 kg" });
        document.regions.push({ type: "math", source: "accel := 3 m/s^2" });
        document.regions.push({ type: "math", source: "force := mass*accel" });
        document.regions.push({ type: "math", source: "force =" });
        document.regions.push({
            type: "plot",
            expression: "sin(x)",
            xmin: 0,
            xmax: 6.283185307
        });
        document.regions.push({
            type: "text",
            source: "The force is mass·accel, and the plot samples sin(x) from 0 to 2π."
        });
        return document;
    }

    /* A sheet of the notation the typesetter knows.  It is a document like
     * any other, so the button that opens it and the tests use the same code. */
    static regionPayload(region) {
        const copy = Document.cloneRegion(region);
        if (!copy)
            return "";
        return JSON.stringify({
            format: "bintana-mathpaper-region/1",
            region: copy
        });
    }

    static pagePayload(regions) {
        const copies = [];
        for (let i = 0; i < regions.length; i++) {
            const copy = Document.cloneRegion(regions[i]);
            if (copy)
                copies.push(copy);
        }
        return JSON.stringify({
            format: "bintana-mathpaper-page/1",
            regions: copies
        });
    }

    static pageFromPayload(text) {
        let data;
        try {
            data = JSON.parse(text);
        } catch (error) {
            return null;
        }
        if (!data || data.format !== "bintana-mathpaper-page/1" ||
            !Array.isArray(data.regions))
            return null;
        const regions = [];
        for (let i = 0; i < data.regions.length; i++) {
            const region = Document.cloneRegion(data.regions[i]);
            if (region)
                regions.push(region);
        }
        return regions;
    }

    static regionFromPayload(text) {
        let data;
        try {
            data = JSON.parse(text);
        } catch (error) {
            return null;
        }
        if (!data || data.format !== "bintana-mathpaper-region/1")
            return null;
        return Document.cloneRegion(data.region);
    }

    /* The persisted shape of one region: every input, no computed field and
     * no cache.  `toData`, `cloneRegion` and the evaluator's cache key all
     * read the document through this one function. */
    static regionData(region) {
        if (!region)
            return null;
        if (region.type === "math")
            return { type: "math", source: region.source || "" };
        if (region.type === "pagebreak")
            return { type: "pagebreak" };
        if (region.type === "text")
            return { type: "text", source: region.source || "",
                     style: region.style === "heading" ? "heading" : "body",
                     rich: region.rich === true };
        if (region.type === "data")
            return { type: "data", source: region.source || "",
                     xcolumn: region.xcolumn || "", ycolumn: region.ycolumn || "",
                     chart: region.chart === "histogram" ? "histogram"
                          : region.chart === "box" ? "box"
                          : region.chart === "residuals" ? "residuals"
                          : "scatter",
                     degree: Document.fitDegree(region.degree),
                     model: Document.modelName(region.model),
                     palette: Document.paletteName(region.palette),
                     band: Document.bandMode(region.band),
                     bins: Document.histogramBins(region.bins) };
        if (region.type === "matrix")
            return { type: "matrix", source: region.source || "",
                     operation: region.operation || "determinant",
                     right: region.right || "" };
        if (region.type === "plot") {
            let xmin = Number(region.xmin);
            let xmax = Number(region.xmax);
            if (!Document.finite(xmin)) xmin = 0;
            if (!Document.finite(xmax) || xmax === xmin) xmax = xmin + 1;
            return { type: "plot", expression: region.expression || "sin(x)",
                     xname: typeof region.xname === "string" && region.xname.trim()
                          ? region.xname.trim() : "x",
                     xmin: xmin, xmax: xmax, labels: region.labels || "",
                     xlabel: typeof region.xlabel === "string" ? region.xlabel : "",
                     ylabel: typeof region.ylabel === "string" ? region.ylabel : "",
                     style: region.style === "dashed" || region.style === "dotted"
                          ? region.style : "solid",
                     lineWidth: Document.finite(Number(region.lineWidth))
                          ? Math.max(1, Math.min(6, Math.floor(Number(region.lineWidth)))) : 2,
                     color: typeof region.color === "string" ? region.color : "",
                     legend: ["top-left", "top-right", "bottom-left",
                              "bottom-right", "none"].indexOf(region.legend) >= 0
                           ? region.legend : "none" };
        }
        if (region.type === "solve")
            return { type: "solve", equations: region.equations || "",
                     variables: region.variables || "", guess: region.guess || "",
                     bounds: region.bounds || "", weights: region.weights || "",
                     mode: region.mode === "minerr" ? "minerr" : "find",
                     constraints: region.constraints || "" };
        if (region.type === "ode")
            return { type: "ode", expression: region.expression || "",
                     x0: region.x0 || "0", y0: region.y0 || "1",
                     x1: region.x1 || "2", steps: region.steps || "40",
                     tolerance: region.tolerance || "",
                     event: region.event || "",
                     stiff: region.stiff === true,
                     order: typeof region.order === "number" &&
                            region.order >= 1 && region.order <= 6
                            ? Math.floor(region.order) : 1,
                     dy0: region.dy0 || "",
                     dae: region.dae === true,
                     reduce: Document.reduceMode(region.reduce) };
        return null;
    }

    /* A string that changes exactly when a region's input changes. */
    static regionKey(region) {
        const data = Document.regionData(region);
        return data ? JSON.stringify(data) : "";
    }

    static cloneRegion(region) {
        const data = Document.regionData(region);
        if (!data)
            return null;
        Document.applyGeometry(data, Document.geometryOf(region));
        const format = ResultFormat.of(region.format);
        if (format)
            data.format = format;
        return data;
    }

    static notation() {
        const document = new Document("Notation");
        const math = (source) => document.regions.push({ type: "math", source: source });
        const text = (source) => document.regions.push({ type: "text", source: source });

        text("The 2D typesetter\nThese regions show the forms it draws.\n" +
             "Qalculate evaluates the source; limits are drawn but not evaluated yet.");
        math("f(x) := x^2");
        math("f(3) =");
        math("(1 + 2)/(3 - 1) =");
        math("sqrt(x^2 + 1)");
        math("root(x, 3)");
        math("log(x, 10)");
        math("integrate(x^2, 0, 1, x) =");
        math("sum(1/n^2, 1, 10, n) =");
        math("product(n, 1, 5, n) =");
        math("diff(x^3, x) =");
        math("limit(sin(x)/x, x, 0)");
        math("matrix(2,2,1,2,3,4)");
        math("2 <= 3");
        math("5! =");
        math("abs(-3) =");
        text("Fractions, powers, roots, sums and integrals share one layout.\n" +
             "Derivatives, limits, matrices and comparisons do too.");

        return document;
    }

    toData() {
        const regions = [];
        for (let i = 0; i < this.regions.length; i++) {
            const data = Document.regionData(this.regions[i]);
            if (!data)
                continue;
            Document.applyGeometry(data, Document.geometryOf(this.regions[i]));
            const format = ResultFormat.of(this.regions[i].format);
            if (format)
                data.format = format;
            regions.push(data);
        }
        return {
            format: this.format,
            title: this.title,
            precision: Document.precisionValue(this.precision),
            margin: Document.marginValue(this.margin),
            regions: regions
        };
    }

    toJSON() {
        return JSON.stringify(this.toData(), null, 2);
    }
}
