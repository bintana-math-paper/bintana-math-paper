/*
 * Plot -- sampling a formula and drawing it with a Painter.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 *
 * Both the plot region and the PDF exporter draw through here, so a curve is
 * the same curve on screen and on paper.  A sample is a number or null; null
 * breaks the line, which is what a pole or a unit-valued expression should do.
 * A plot region may write several curves, one expression per line or with a
 * semicolon; `curveNames` pairs them with its labels.  An optional marker list
 * puts a dot on each series at a recorded event.
 */
"use strict";

/* A curve's line styles, the first the plain one. */
const PlotStyles = ["solid", "dashed", "dotted"];

export class Plot {

    /* The samples of a formula over a range; `null` where it has no numeric
     * value. */
    static sample(engine, expression, xmin, xmax, count, variable, log) {
        return engine.sample(expression, xmin, xmax, count, variable, log === true);
    }

    static dash(style) {
        if (style === "dashed")
            return [6, 4];
        if (style === "dotted")
            return [2, 3];
        return [];
    }

    /* The drawing options a plot region carries beside its expression. */
    static regionOptions(region, style) {
        if (!region)
            return {};
        const text = style && style.text;
        let labelFont = "Cantarell 8";
        if (text && text.family) {
            labelFont = text.family;
            if (text.bold) labelFont += " Bold";
            if (text.italic) labelFont += " Italic";
            labelFont += " " + text.size;
        }
        return {
            ymin: region.ymin, ymax: region.ymax, equal: region.equal === true,
            variable: region.xname || "x",
            lines: (Array.isArray(region.curves) ? region.curves : []).map((l) => ({
                color: l && l.color ? l.color : "",
                width: l && Number(l.width) >= 1 ? Math.min(6, Number(l.width)) : 0,
                dash: l && l.style ? Plot.dash(l.style) : null
            })),
            legend: region.legend || "none",
            xpi: region.xpi === true,
            xauto: region.xauto === true,
            xlog: region.xlog === true,
            ylog: region.ylog === true,
            palette: region.palette || "",
            labelFont: labelFont,
            labelColor: style && style.color ? style.color : ""
        };
    }

    /* The persisted plot settings an export prints beside its expression
     * (`styles.md` in the exports): y range, equal scale, labels and curves. */
    /* The curves, one a line, and the range: the head of a plot's
     * description in the exports. */
    static heading(region) {
        const curves = Array.isArray(region.curves) ? region.curves : [];
        if (curves.length && curves.every((c) => c && (c.kind === "bar" || c.kind === "pie")))
            return curves.map((c) => Plot.curveText(c)).join("; ");
        if (region.xauto === true)
            return curves.map((c) => Plot.curveText(c)).join("; ") + " over the data's x range";
        return curves.map((c) => Plot.curveText(c)).join("; ") + " over [" +
               SolveBlock.formatSolveValue(region.xmin) + ", " +
               SolveBlock.formatSolveValue(region.xmax) + "]";
    }

    static description(region) {
        const parts = [];
        const lo = Number(region.ymin), hi = Number(region.ymax);
        if (Engine.finite(lo) && Engine.finite(hi) && hi > lo)
            parts.push("y over [" + SolveBlock.formatSolveValue(lo) + ", " +
                       SolveBlock.formatSolveValue(hi) + "]");
        if (region.equal === true)
            parts.push("equal units on both axes");
        if (region.xpi === true)
            parts.push("x marks in multiples of pi");
        if (region.xlog === true)
            parts.push("x axis logarithmic");
        if (region.ylog === true)
            parts.push("y axis logarithmic");
        const curves = Array.isArray(region.curves) ? region.curves : [];
        if (curves.some((c) => c.name))
            parts.push("labels: " + curves.map((c) => c.name || "").join(", "));
        if (region.xlabel)
            parts.push("x label: " + region.xlabel);
        if (region.ylabel)
            parts.push("y label: " + region.ylabel);
        const specs = [];
        for (let i = 0; i < curves.length; i++) {
            const line = curves[i] || {};
            const bits = [];
            if (line.color) bits.push(line.color);
            if (line.style) bits.push(line.style);
            if (line.width) bits.push(line.width + " pt");
            if (bits.length)
                specs.push("curve " + (i + 1) + ": " + bits.join(" "));
        }
        if (specs.length)
            parts.push("lines: " + specs.join("; "));
        if (region.legend && region.legend !== "none")
            parts.push("legend: " + region.legend);
        if (region.palette)
            parts.push("palette: " + region.palette);
        for (const c of curves) {
            if (!c)
                continue;
            if (c.kind === "bar") {
                if (c.horizontal === true)
                    parts.push("bars horizontal");
                if (Array.isArray(c.labels) && c.labels.length)
                    parts.push("bar labels: " + c.labels.join(", "));
            } else if (c.kind === "pie") {
                if (Array.isArray(c.labels) && c.labels.length)
                    parts.push("pie labels: " + c.labels.join(", "));
                if (Number(c.hole) > 0)
                    parts.push("pie hole: " + Math.round(Number(c.hole) * 100) + "%");
            }
        }
        return parts;
    }

    /* How far past the frame a line may be drawn: half the widest one, and
     * a pixel for the antialiasing. */
    static clipPad(lines) {
        let widest = 0;
        for (const line of lines)
            if (line.width > widest)
                widest = line.width;
        return widest / 2 + 1;
    }

    /* How curve `k` is drawn: its own line if the region gave it one, else
     * the plot's (the other callers' `color`, `width` and `dash`), else the
     * palette's colour at its place, two pixels, solid. */
    static lineOf(options, k, palette) {
        const own = options.lines && options.lines[k] ? options.lines[k] : {};
        const width = own.width >= 1 ? own.width
                    : options.width >= 1 ? options.width : 2;
        return {
            color: own.color || (k === 0 && options.color ? options.color : "")
                   || palette[k % palette.length],
            width: width,
            dash: own.dash || options.dash || []
        };
    }

    /* The colours a plot's curves take in turn: the default, or a plot's
     * `palette` (warm, cool, mono), each for a light and a dark page. */
    static palette(p, name) {
        const set = Plot.palettes[name] || Plot.palettes.default;
        return p.Dark ? set[1] : set[0];
    }

    /* The names of the curves, in a small box where the person put it. */
    /* `marks`, when given, is each entry's swatch: "line", "dot" (points
     * not joined) or "fill" (a histogram's bars, a box). */
    static drawLegend(p, left, top, w, h, names, colors, position,
                      font, color, marks) {
        if (!names || !names.length || position === "none")
            return;
        let boxWidth = 0;
        for (let i = 0; i < names.length; i++)
            boxWidth = Math.max(boxWidth, p.TextWidth(names[i]));
        const width = boxWidth + 28;
        const height = names.length * 13 + 8;
        let x = left + 8, y = top + 8;
        if (position === "top-right")
            x = left + w - width - 8;
        else if (position === "bottom-left")
            y = top + h - height - 8;
        else if (position === "bottom-right") {
            x = left + w - width - 8;
            y = top + h - height - 8;
        }
        p.Color = p.Dark ? "rgba(0,0,0,0.45)" : "rgba(255,255,255,0.80)";
        p.Rectangle(x - 4, y - 3, width, height);
        p.Fill();
        p.Font = Document.canvasFont(font || "Cantarell 8");
        for (let i = 0; i < names.length; i++) {
            const at = y + 5 + i * 13;
            const swatch = colors[i % colors.length];
            const mark = marks ? marks[i] : "line";
            if (mark === "dot") {
                p.Color = swatch;
                p.Arc(x + 7, at, 3, 0, 360);
                p.Fill();
            } else if (mark === "fill") {
                p.Color = Plot3D.rgba(Plot3D.rgb(swatch), 0.28);
                p.Rectangle(x + 1, at - 4, 12, 8);
                p.Fill();
                p.Color = swatch;
                p.LineWidth = 1.5;
                p.Rectangle(x + 1, at - 4, 12, 8);
                p.Stroke();
            } else {
                p.Color = swatch;
                p.LineWidth = 2;
                p.MoveTo(x, at);
                p.LineTo(x + 14, at);
                p.Stroke();
            }
            /* the text is placed by its top: centred on its swatch */
            p.Color = color || p.Foreground;
            p.Text(names[i], x + 20, at - p.TextHeight(names[i]) / 2);
        }
    }

    static format(value) {
        if (!Engine.finite(value))
            return "";
        const text = String(value);
        if (text.length > 9)
            return value.toPrecision(4);
        return text;
    }

    /* Round values to mark between `lo` and `hi`: a step of 1, 2 or 5
     * times a power of ten, about `count` of them, each written without the
     * float's noise. */
    static ticks(lo, hi, count) {
        if (!Engine.finite(lo) || !Engine.finite(hi) || !(hi > lo))
            return [];
        const step = Plot3D.niceStep((hi - lo) / (count || 5));
        const out = [];
        const first = Math.ceil(lo / step - 1e-9);
        for (let k = first; k * step <= hi + step * 1e-9 && out.length < 50; k++) {
            const v = k * step;
            out.push(Math.abs(v) < step * 1e-9 ? 0 : Number(v.toPrecision(12)));
        }
        return out;
    }

    /* Marks on a logarithmic axis: the powers of ten inside [lo, hi], or
     * 1, 2 and 5 times them when the span holds fewer than three decades.
     * Every mark is a positive number, sorted and without repeats. */
    static logTicks(lo, hi, count) {
        if (!Engine.finite(lo) || !Engine.finite(hi) ||
            !(lo > 0) || !(hi > 0) || !(hi > lo))
            return [];
        const first = Math.floor(Math.log10(lo) + 1e-12);
        const last = Math.ceil(Math.log10(hi) - 1e-12);
        const decades = [];
        for (let e = first; e <= last && decades.length < 50; e++) {
            const v = Math.pow(10, e);
            if (v >= lo * (1 - 1e-12) && v <= hi * (1 + 1e-12))
                decades.push(Number(v.toPrecision(12)));
        }
        if (decades.length >= 3)
            return decades;
        const out = [];
        for (let e = first - 1; e <= last + 1; e++) {
            for (const m of [1, 2, 5]) {
                const v = Number((m * Math.pow(10, e)).toPrecision(12));
                if (v >= lo * (1 - 1e-12) && v <= hi * (1 + 1e-12) &&
                    out.indexOf(v) < 0 && out.length < 50)
                    out.push(v);
            }
        }
        out.sort((a, b) => a - b);
        return out.length ? out : decades;
    }

    /* Why a log axis cannot be drawn, or "": its bounds must be positive and
     * equal units do not combine with a log axis.  The value of each field is
     * read from `options`, the shape a region and `Plot.regionOptions` give. */
    static scaleError(options, xmin, xmax) {
        options = options || {};
        const xlog = options.xlog === true, ylog = options.ylog === true;
        if (!xlog && !ylog)
            return "";
        if (options.equal === true)
            return Locale.Text("equal units cannot be combined with a logarithmic axis");
        if (xlog && options.xauto !== true &&
            (!Engine.finite(xmin) || !Engine.finite(xmax) ||
             !(xmin > 0) || !(xmax > 0)))
            return Locale.Text("a log x axis needs positive bounds");
        if (ylog) {
            const hasLo = options.ymin !== undefined && options.ymin !== null &&
                          options.ymin !== "";
            const hasHi = options.ymax !== undefined && options.ymax !== null &&
                          options.ymax !== "";
            const lo = Number(options.ymin), hi = Number(options.ymax);
            if (hasLo && hasHi && Engine.finite(lo) && Engine.finite(hi) &&
                (!(lo > 0) || !(hi > 0)))
                return Locale.Text("a log y axis needs positive bounds");
        }
        return "";
    }

    /* A log axis's empty-data message, shared by both renderers. */
    static logEmpty() {
        return Locale.Text("a log y axis needs positive values");
    }

    /* Marks for an x axis in radians: multiples of π at a step of π/12 up
     * to a few π and beyond, about `count` of them; null when the span is
     * so narrow that a fraction of π says nothing (the plain marks serve). */
    static piTicks(lo, hi, count) {
        if (!Engine.finite(lo) || !Engine.finite(hi) || !(hi > lo))
            return null;
        const raw = (hi - lo) / Math.PI / (count || 5);
        if (raw < 1 / 12 - 1e-9)
            return null;
        const steps = [1 / 12, 1 / 6, 1 / 4, 1 / 3, 1 / 2, 1, 2, 5, 10, 20,
                       50, 100, 200, 500, 1000];
        let step = 0;
        for (const candidate of steps)
            if (!step && candidate >= raw - 1e-9)
                step = candidate;
        if (!step)
            return null;
        const out = [];
        const first = Math.ceil(lo / (step * Math.PI) - 1e-9);
        for (let k = first; k * step * Math.PI <= hi + 1e-9 && out.length < 50; k++) {
            const v = k * step * Math.PI;
            out.push(Math.abs(v) < 1e-12 ? 0 : v);
        }
        return out;
    }

    /* A multiple of π written as 0, π, −π/2, 3π/2, 2π; any other value as
     * a plain number. */
    static piText(v) {
        if (Math.abs(v) < 1e-12)
            return "0";
        const r = v / Math.PI;
        for (const d of [1, 2, 3, 4, 6, 12]) {
            const n = Math.round(r * d);
            if (Math.abs(r * d - n) < 1e-9) {
                const sign = n < 0 ? "−" : "";
                const m = Math.abs(n);
                const top = (m === 1 ? "" : String(m)) + "π";
                return sign + top + (d === 1 ? "" : "/" + d);
            }
        }
        return Plot.format(v);
    }

    /* The range after a zoom around `at`; `factor` below one zooms in.
     * With `log`, `at`, the bounds and the range are positive and the zoom
     * is multiplicative: the same factor on each side in log space. */
    static zoomRange(xmin, xmax, at, factor, log) {
        const span = xmax - xmin;
        if (!(span > 0) || !(factor > 0))
            return { xmin: xmin, xmax: xmax };
        if (at < xmin) at = xmin;
        if (at > xmax) at = xmax;
        if (log) {
            if (!(xmin > 0) || !(xmax > 0) || !(at > 0))
                return { xmin: xmin, xmax: xmax };
            const lo = Math.log10(xmin), hi = Math.log10(xmax);
            const a = Math.log10(at);
            return {
                xmin: Math.pow(10, a - (a - lo) * factor),
                xmax: Math.pow(10, a + (hi - a) * factor)
            };
        }
        return {
            xmin: at - (at - xmin) * factor,
            xmax: at + (xmax - at) * factor
        };
    }

    static panRange(xmin, xmax, delta, log) {
        if (log) {
            if (!(xmin > 0) || !(xmax > 0))
                return { xmin: xmin, xmax: xmax };
            const lo = Math.log10(xmin) + delta, hi = Math.log10(xmax) + delta;
            return { xmin: Math.pow(10, lo), xmax: Math.pow(10, hi) };
        }
        return { xmin: xmin + delta, xmax: xmax + delta };
    }

    /* One expression per line (or semicolon). */
    /* ---------------------------------------------------- curves as pieces
     * A 2D plot keeps its curves as `{ kind, …pieces, name, style, width,
     * color }`, each piece one line of the paper's source (as a math region
     * or inline math keeps it), a list of them an array:
     *
     *   function    f, and of: "y" for x = g(y)
     *   parametric  x, y in `variable` (t), range: [from, to]
     *   polar       r in `variable` (θ), range: [from, to]
     *   implicit    equation
     *   family      equation, parameter (C), values: [...]
     *   region      conditions: [...], one inequality each
     *   field       p, q, through: [[x0, y0], ...]
     *   points      x, y, two vectors of the paper; joined: false for the
     *               dots alone
     *   bar         data, labels (optional strings), horizontal?
     *   pie         data, labels (optional strings), hole (0–0.9)
     *
     * A range runs from its first end to its second, downwards when the
     * first is the larger. */

    /* A curve as the region keeps it, or null for one with nothing in it. */
    static curveValue(c) {
        if (!c || typeof c !== "object")
            return null;
        const f = (value) => typeof value === "string" ? value.trim() : "";
        const range = (value) => {
            const out = Document.pieces(value).slice(0, 2);
            return out.length ? [out[0] || "", out[1] || ""] : [];
        };
        let out = null;
        switch (c.kind) {
        case "function":
            if (f(c.f)) {
                out = { kind: "function", f: f(c.f) };
                if (c.of === "y")
                    out.of = "y";
            }
            break;
        case "parametric":
            if (f(c.x) || f(c.y))
                out = { kind: "parametric", x: f(c.x), y: f(c.y),
                        variable: f(c.variable) || "t", range: range(c.range) };
            break;
        case "polar":
            if (f(c.r))
                out = { kind: "polar", r: f(c.r), variable: f(c.variable) || "θ",
                        range: range(c.range) };
            break;
        case "implicit":
            if (f(c.equation))
                out = { kind: "implicit", equation: f(c.equation) };
            break;
        case "family":
            if (f(c.equation))
                out = { kind: "family", equation: f(c.equation),
                        parameter: f(c.parameter) || "C",
                        values: Document.pieces(c.values).filter((one) => one) };
            break;
        case "region": {
            const conditions = Document.pieces(c.conditions).filter((one) => one);
            if (conditions.length)
                out = { kind: "region", conditions: conditions };
            break;
        }
        case "field":
            if (f(c.p) || f(c.q))
                out = { kind: "field", p: f(c.p), q: f(c.q),
                        through: (Array.isArray(c.through) ? c.through : [])
                                 .map((q) => Document.pieces(q)).filter((q) => q.length) };
            break;
        case "points":
            if (f(c.x) || f(c.y)) {
                out = { kind: "points", x: f(c.x), y: f(c.y) };
                if (c.joined === false)
                    out.joined = false;
            }
            break;
        case "fit":
            if (f(c.x) || f(c.y)) {
                out = { kind: "fit", x: f(c.x), y: f(c.y),
                        model: ["poly", "exp", "power", "logistic"].indexOf(c.model) >= 0 ? c.model : "poly" };
                if (out.model === "poly") {
                    const degree = Math.floor(Number(c.degree));
                    out.degree = degree >= 0 && degree <= 5 ? degree : 1;
                }
                if (["confidence", "prediction", "both"].indexOf(c.band) >= 0)
                    out.band = c.band;
            }
            break;
        case "errorbars":
            if (f(c.x) || f(c.y)) {
                out = { kind: "errorbars", x: f(c.x), y: f(c.y), dy: f(c.dy) };
                if (f(c.dx))
                    out.dx = f(c.dx);
            }
            break;
        case "histogram":
            if (f(c.data)) {
                out = { kind: "histogram", data: f(c.data) };
                const bins = Math.floor(Number(c.bins));
                if (bins >= 1 && bins <= 100)
                    out.bins = bins;
            }
            break;
        case "box":
            if (f(c.data)) {
                out = { kind: "box", data: f(c.data) };
                if (f(c.at))
                    out.at = f(c.at);
            }
            break;
        case "bar": {
            if (f(c.data)) {
                out = { kind: "bar", data: f(c.data) };
                const labels = (Array.isArray(c.labels) ? c.labels : [])
                    .slice(0, 64)
                    .map((one) => typeof one === "string" ? one.trim() : "");
                if (labels.length)
                    out.labels = labels;
                if (c.horizontal === true)
                    out.horizontal = true;
            }
            break;
        }
        case "pie": {
            if (f(c.data)) {
                out = { kind: "pie", data: f(c.data) };
                const labels = (Array.isArray(c.labels) ? c.labels : [])
                    .slice(0, 64)
                    .map((one) => typeof one === "string" ? one.trim() : "");
                if (labels.length)
                    out.labels = labels;
                const hole = Number(c.hole);
                if (Engine.finite(hole) && hole > 0 && hole <= 0.9)
                    out.hole = Math.round(hole * 100) / 100;
            }
            break;
        }
        default:
            return null;
        }
        if (!out)
            return null;
        if (f(c.name))
            out.name = f(c.name);
        if (PlotStyles.indexOf(c.style) > 0)
            out.style = c.style;
        if (Number(c.width) >= 1 && Number(c.width) <= 6 && Number(c.width) !== 2)
            out.width = Math.round(Number(c.width));
        if (typeof c.color === "string" && Document.colorPattern.IsMatch(c.color))
            out.color = c.color;
        return out;
    }

    /* A curve as one line, for what shows it whole -- a legend entry with
     * no name, a description, the exports -- never read back. */
    static curveText(c) {
        const range = (name, r) => r && r.length === 2 && (r[0] || r[1])
                                 ? ", " + r[0] + " <= " + name + " <= " + r[1] : "";
        switch (c ? c.kind : "") {
        case "function":
            return c.of === "y" ? "x = " + c.f : c.f;
        case "parametric":
            return "(" + c.x + ", " + c.y + ")" + range(c.variable || "t", c.range);
        case "polar":
            return "r = " + c.r + range(c.variable || "θ", c.range);
        case "implicit":
            return c.equation;
        case "family":
            return c.equation + ", " + (c.parameter || "C") + " = " + (c.values || []).join(", ");
        case "region":
            return (c.conditions || []).join(", ");
        case "field":
            return "field (" + c.p + ", " + c.q + ")" +
                   ((c.through || []).length
                    ? " through " + c.through.map((q) => "(" + q.join(", ") + ")").join(", ") : "");
        case "points":
            return (c.joined === false ? "points " : "") + "(" + c.x + ", " + c.y + ")";
        case "fit":
            return "fit (" + c.x + ", " + c.y + ")" +
                   (c.model === "poly" ? ", degree " + c.degree : ", " + c.model);
        case "errorbars":
            return "(" + c.x + ", " + c.y + ") ± " + (c.dy || "") + (c.dx ? ", ± " + c.dx : "");
        case "histogram":
            return "histogram(" + c.data + (c.bins ? ", " + c.bins : "") + ")";
        case "box":
            return "box(" + c.data + (c.at ? ", " + c.at : "") + ")";
        case "bar":
            return "bar(" + c.data + ")";
        case "pie":
            return "pie(" + c.data + (c.hole ? ", " + c.hole : "") + ")";
        default:
            return "";
        }
    }

    /* A curve's shape without its look (name, style, width, colour): what
     * its geometry depends on, the key of a traced plane. */
    static curveShape(c) {
        const out = {};
        for (const entry of Dictionary.Entries(c || {}))
            if (["name", "style", "width", "color"].indexOf(entry.Key) < 0)
                out[entry.Key] = entry.Value;
        return out;
    }

    /* Every formula a curve holds: the names it uses, what Find reads. */
    static curveFormulas(c) {
        const out = [];
        const add = (value) => {
            if (Array.isArray(value))
                value.forEach(add);
            else if (typeof value === "string" && value.trim())
                out.push(value);
        };
        if (c)
            for (const key of ["f", "x", "y", "r", "range", "equation", "values",
                               "conditions", "p", "q", "through", "data", "at", "dx", "dy"])
                add(c[key]);
        return out;
    }

    static formulas(region) {
        return [].concat(...(region.curves || []).map((c) => Plot.curveFormulas(c)));
    }

    /* The name each curve has in the legend: its own, or its line. */
    static curveNames(curves) {
        return curves.map((c) => c.name || Plot.curveText(c));
    }

    /* The splitter: a line as people write it -- "sin(x)",
     * "(cos(t), sin(t)), 0 <= t <= 2pi", "x^2 + y^2 = C, C = 1, 2" -- as
     * a curve's pieces (`Plane.classify` reads it).  The dialog uses it for
     * a pasted line; the region never keeps one.  An error for a line that
     * has the shape of a kind but cannot be read as it. */
    static curvePieces(line) {
        /* histogram(y), histogram(y, 8), box(y), box(y, 2), bar(y), pie(y, 0.4) */
        const call = new Regex(/^\s*(histogram|box|bar|pie)\s*\((.*)\)\s*$/).Match(String(line));
        if (call) {
            const kind = call.Group(1);
            const args = Scene3D.splitTop(call.Group(2), (t, i) => t[i] === "," ? 1 : 0).map((a) => a.trim());
            if (!args[0] || args.length > 2)
                throw new Error(kind === "box" ? "a box plot is box(y) or box(y, x)"
                              : kind === "histogram" ? "a histogram is histogram(y) or histogram(y, bins)"
                              : kind === "pie" ? "a pie chart is pie(values) or pie(values, hole)"
                              : "a bar chart is bar(values)");
            if (kind === "box")
                return args[1] ? { kind: "box", data: args[0], at: args[1] } : { kind: "box", data: args[0] };
            if (kind === "bar") {
                if (args.length > 1)
                    throw new Error("a bar chart is bar(values)");
                return { kind: "bar", data: args[0] };
            }
            if (kind === "pie") {
                const out = { kind: "pie", data: args[0] };
                if (args[1]) {
                    const hole = Number(args[1]);
                    if (!(hole > 0 && hole <= 0.9))
                        throw new Error("a pie chart hole runs from 0 to 0.9");
                    out.hole = hole;
                }
                return out;
            }
            const bins = Math.floor(Number(args[1]));
            return args[1] && bins >= 1 ? { kind: "histogram", data: args[0], bins: bins }
                                        : { kind: "histogram", data: args[0] };
        }
        const item = Plane.classify(line);
        const range = (r, down) => down ? [r[1], r[0]] : r.slice();
        switch (item.kind) {
        case "explicit":
            return { kind: "function", f: item.expr };
        case "graph":
            return item.of === "y" ? { kind: "function", f: item.expr, of: "y" }
                                   : { kind: "function", f: item.expr };
        case "parametric":
            return { kind: "parametric", x: item.x, y: item.y, variable: item.variable,
                     range: range(item.range, item.down) };
        case "polar":
            return { kind: "polar", r: item.r, variable: item.variable,
                     range: range(item.range, item.down) };
        case "implicit":
            return item.family
                 ? { kind: "family", equation: item.lhs + " = " + item.rhs,
                     parameter: item.family, values: item.values.slice() }
                 : { kind: "implicit", equation: item.lhs + " = " + item.rhs };
        case "region":
            return { kind: "region", conditions: Scene3D.conditions(line) };
        case "field":
            return { kind: "field", p: item.p, q: item.q, through: item.seeds };
        default:
            return item.line === false ? { kind: "points", x: item.x, y: item.y, joined: false }
                                       : { kind: "points", x: item.x, y: item.y };
        }
    }

    /* Several lines, one a curve (newlines or semicolons between them). */
    static split(text) {
        return Plot.expressions(text).map((line) => Plot.curvePieces(line));
    }

    static expressions(text) {
        const source = typeof text === "string" ? text : "";
        const list = [];
        let current = "";
        for (let i = 0; i < source.length; i++) {
            const c = source[i];
            if (c === "\n" || c === ";") {
                if (current.trim())
                    list.push(current.trim());
                current = "";
            } else {
                current += c;
            }
        }
        if (current.trim())
            list.push(current.trim());
        return list;
    }

    /* Why one line of a plot cannot be read as any kind of curve, or "".
     * Only the reading: a name nobody defined shows when it is drawn. */
    static curveProblem(curve) {
        try {
            Plane.item(curve);
        } catch (error) {
            return Engine.message(error);
        }
        return "";
    }

    /* One end of a range as a person writes it: a number (a comma for the
     * decimal point is accepted) or a formula -- 2*pi, pi/2, sqrt(3) -- or
     * NaN.  Plain arithmetic is read by a compiled closure; the rest is asked
     * of `SolveBlock.readNumber`, except while a worker evaluates the paper. */
    static bound(text) {
        const source = Engine.asciiMinus(String(text).trim());
        if (!source)
            return NaN;
        const plain = Number(source.split(",").join("."));
        if (Engine.finite(plain))
            return plain;
        try {
            const value = Plane.number(source);
            if (Engine.finite(value))
                return value;
        } catch (error) {
            /* not plain arithmetic: SolveBlock.readNumber may still read it */
        }
        return Engine.passing ? NaN : SolveBlock.readNumber(source);
    }

    /* Why a plot's range cannot be drawn, or "": two finite numbers with a
     * width.  A range that runs backwards is valid (the curve is drawn from
     * right to left); a missing or empty one is not. */
    static rangeError(xmin, xmax) {
        if (!Engine.finite(xmin) || !Engine.finite(xmax))
            return "the plot needs a numeric range";
        if (xmax === xmin)
            return "the plot range needs a width";
        return "";
    }

    /* Whether a curve is a bar or pie chart. */
    static chartKind(curve) {
        return !!curve && (curve.kind === "bar" || curve.kind === "pie");
    }

    /* Why a plot cannot draw its chart curves, or "": a chart cannot be
     * mixed with other curves or share the plot with another chart. */
    static chartProblem(curves) {
        const list = Array.isArray(curves) ? curves : [];
        const charts = list.filter((c) => Plot.chartKind(c));
        if (!charts.length)
            return "";
        if (charts.length !== list.length)
            return Locale.Text("a bar or pie chart cannot be mixed with other curves in one plot");
        if (charts.length > 1)
            return Locale.Text("a plot holds one bar or pie chart");
        return "";
    }

    /* The numbers and labels of a bar or pie curve: the values are the
     * paper's column/vector, labels when given must be one per value, and
     * a pie chart needs non-negative values with a positive total. */
    static chartValues(curve, engine) {
        if (!engine || typeof engine.columnValues !== "function")
            throw new Error(Locale.Text("the chart needs the paper's numbers"));
        let values;
        try {
            values = engine.columnValues(curve.data || "");
        } catch (error) {
            throw new Error(Engine.message(error));
        }
        if (!values.length)
            throw new Error(Locale.Text("{0} has no numbers", curve.data || ""));
        const labels = Array.isArray(curve.labels) ? curve.labels : [];
        if (labels.length && labels.length !== values.length)
            throw new Error(Locale.Text("the chart has {0} values but {1} labels",
                                        values.length, labels.length));
        if (curve.kind === "pie") {
            let total = 0;
            for (const v of values) {
                if (!(v >= 0))
                    throw new Error(Locale.Text("a pie chart needs non-negative values"));
                total += v;
            }
            if (!(total > 0))
                throw new Error(Locale.Text("a pie chart needs a positive total"));
        }
        return { values: values, labels: labels };
    }

    static drawChartError(p, message) {
        p.Font = Document.canvasFont("Cantarell 8");
        p.Color = p.Foreground;
        p.Text(message, 46, 38);
    }

    /* Bars: vertical or horizontal, a category label under each column, a
     * value axis with round marks and a zero baseline. */
    static drawBar(p, width, height, engine, curve, options) {
        const data = Plot.chartValues(curve, engine);
        const values = data.values, labels = data.labels;
        const palette = Plot.palette(p, options.palette);
        const labelFont = options.labelFont || "Cantarell 8";
        const labelColor = options.labelColor || p.Foreground;
        const horizontal = curve.horizontal === true;
        const n = values.length;
        const texts = [];
        for (let i = 0; i < n; i++) {
            const label = labels[i] === undefined || labels[i] === null
                        ? "" : String(labels[i]).trim();
            texts.push(label || String(i + 1));
        }
        let lo = 0, hi = 0;
        for (const v of values) {
            if (v < lo) lo = v;
            if (v > hi) hi = v;
        }
        if (!(hi > lo))
            hi = lo + 1;
        p.Font = Document.canvasFont(labelFont);
        let labelW = 0;
        for (const t of texts)
            labelW = Math.max(labelW, p.TextWidth(t));

        if (!horizontal) {
            const left = Math.max(46, Math.min(width * 0.45, labelW + 14));
            const right = 12, top = 16, bottom = 34;
            const w = width - left - right, h = height - top - bottom;
            if (w <= 1 || h <= 1)
                return;
            const yAt = (v) => top + h - (v - lo) * h / (hi - lo);
            const base = yAt(0);
            const ticks = Plot.ticks(lo, hi, Math.max(2, Math.round(h / 45)));
            p.LineWidth = 1;
            p.Color = p.Dark ? "rgba(255,255,255,0.14)" : "rgba(0,0,0,0.10)";
            for (const v of ticks) {
                p.MoveTo(left, yAt(v));
                p.LineTo(left + w, yAt(v));
            }
            p.Stroke();
            p.Color = p.Dark ? "rgba(255,255,255,0.35)" : "rgba(0,0,0,0.3)";
            p.Rectangle(left, top, w, h);
            p.Stroke();
            p.Color = p.Foreground;
            p.MoveTo(left, base);
            p.LineTo(left + w, base);
            p.Stroke();
            p.Color = labelColor;
            p.Font = Document.canvasFont(labelFont);
            for (const v of ticks) {
                const t = Plot.format(v);
                p.Text(t, Math.max(2, left - p.TextWidth(t) - 4),
                       Math.max(top - 2, Math.min(top + h - p.TextHeight(t) + 2,
                                                  yAt(v) - p.TextHeight(t) / 2)));
            }
            const slot = w / n;
            const barW = Math.max(1, slot * 0.7);
            for (let i = 0; i < n; i++) {
                const x = left + slot * i + (slot - barW) / 2;
                const yv = yAt(values[i]);
                p.Color = palette[i % palette.length];
                p.Rectangle(x, Math.min(yv, base), barW,
                            Math.max(1, Math.abs(yv - base)));
                p.Fill();
            }
            p.Color = labelColor;
            p.Font = Document.canvasFont(labelFont);
            for (let i = 0; i < n; i++) {
                const t = texts[i], tw = p.TextWidth(t);
                let tx = left + slot * (i + 0.5) - tw / 2;
                tx = Math.max(left - 2, Math.min(left + w - tw + 2, tx));
                p.Text(t, tx, top + h + 5);
            }
            return;
        }

        const left = Math.max(46, Math.min(width * 0.45, labelW + 14));
        const right = 16, top = 16, bottom = 30;
        const w = width - left - right, h = height - top - bottom;
        if (w <= 1 || h <= 1)
            return;
        const xAt = (v) => left + (v - lo) * w / (hi - lo);
        const base = xAt(0);
        const ticks = Plot.ticks(lo, hi, Math.max(2, Math.round(w / 55)));
        p.LineWidth = 1;
        p.Color = p.Dark ? "rgba(255,255,255,0.14)" : "rgba(0,0,0,0.10)";
        for (const v of ticks) {
            p.MoveTo(xAt(v), top);
            p.LineTo(xAt(v), top + h);
        }
        p.Stroke();
        p.Color = p.Dark ? "rgba(255,255,255,0.35)" : "rgba(0,0,0,0.3)";
        p.Rectangle(left, top, w, h);
        p.Stroke();
        p.Color = p.Foreground;
        p.MoveTo(base, top);
        p.LineTo(base, top + h);
        p.Stroke();
        p.Color = labelColor;
        p.Font = Document.canvasFont(labelFont);
        for (const v of ticks) {
            const t = Plot.format(v);
            p.Text(t, Math.max(left - 2, Math.min(left + w - p.TextWidth(t) + 2,
                                                  xAt(v) - p.TextWidth(t) / 2)),
                   top + h + 5);
        }
        const slot = h / n;
        const barH = Math.max(1, slot * 0.7);
        for (let i = 0; i < n; i++) {
            const y = top + slot * i + (slot - barH) / 2;
            const xv = xAt(values[i]);
            p.Color = palette[i % palette.length];
            p.Rectangle(Math.min(xv, base), y,
                        Math.max(1, Math.abs(xv - base)), barH);
            p.Fill();
            p.Color = labelColor;
            p.Font = Document.canvasFont(labelFont);
            const t = texts[i];
            p.Text(t, Math.max(2, left - p.TextWidth(t) - 5),
                   y + (barH - p.TextHeight(t)) / 2);
        }
    }

    /* A pie or doughnut: positive values as clockwise slices from twelve
     * o'clock, a hole for a doughnut, and a legend with each label and its
     * percentage. */
    static drawPie(p, width, height, engine, curve, options) {
        const data = Plot.chartValues(curve, engine);
        const values = data.values, labels = data.labels;
        const palette = Plot.palette(p, options.palette);
        const labelFont = options.labelFont || "Cantarell 8";
        const labelColor = options.labelColor || p.Foreground;
        const hole = Math.max(0, Math.min(0.9, Number(curve.hole) || 0));
        const slices = [];
        let total = 0;
        for (let i = 0; i < values.length; i++) {
            if (values[i] > 0) {
                slices.push({ index: i, value: values[i] });
                total += values[i];
            }
        }
        if (!(total > 0))
            return;
        p.Font = Document.canvasFont(labelFont);
        const legend = [];
        for (const slice of slices) {
            const label = labels[slice.index] !== undefined &&
                          String(labels[slice.index]).trim()
                        ? String(labels[slice.index]).trim()
                        : String(slice.index + 1);
            const pct = Math.round(slice.value / total * 1000) / 10;
            legend.push(label + "  " + pct + "%");
        }
        let legendW = 0;
        for (const t of legend)
            legendW = Math.max(legendW, p.TextWidth(t));
        const boxW = legend.length ? Math.min(width * 0.55, legendW + 28) : 0;
        const left = 12, top = 12, right = boxW + 16, bottom = 12;
        const availW = Math.max(8, width - left - right);
        const availH = Math.max(8, height - top - bottom);
        const cx = left + availW / 2, cy = top + availH / 2;
        const outer = Math.max(4, Math.min(availW, availH) * 0.46);
        const inner = outer * hole;
        let at = -90;
        const colors = [];
        for (const slice of slices) {
            const color = palette[slice.index % palette.length];
            colors.push(color);
            const sweep = slice.value * 360 / total;
            const to = at + sweep;
            p.Color = color;
            if (inner > 0) {
                const rad = at * Math.PI / 180;
                p.MoveTo(cx + inner * Math.cos(rad), cy + inner * Math.sin(rad));
                p.Arc(cx, cy, outer, at, to);
                p.ArcNegative(cx, cy, inner, to, at);
            } else {
                p.MoveTo(cx, cy);
                p.Arc(cx, cy, outer, at, to);
            }
            p.ClosePath();
            p.Fill();
            at = to;
        }
        if (legend.length) {
            const x = width - boxW + 4;
            let y = Math.max(8, (height - legend.length * 15) / 2);
            p.Font = Document.canvasFont(labelFont);
            for (let k = 0; k < legend.length; k++) {
                p.Color = colors[k];
                p.Rectangle(x, y + 2, 9, 9);
                p.Fill();
                p.Color = labelColor;
                p.Text(legend[k], x + 14, y);
                y += 15;
            }
        }
    }

    static drawChart(p, width, height, engine, curve, options) {
        if (curve.kind === "bar")
            Plot.drawBar(p, width, height, engine, curve, options);
        else
            Plot.drawPie(p, width, height, engine, curve, options);
    }

    /* A plot's curves, drawn: y = f(x) curves alone by their samples
     * (`drawSeries`), any other kind in the plane (`Plane.draw`).  The y
     * label "" is the first curve's formula, as a person reads the plot. */
    static draw(p, width, height, engine, curves, xmin, xmax, count,
                xlabel, ylabel, options) {
        options = options || {};
        const names = Plot.curveNames(curves);
        const legend = curves.length > 1 || curves.some((c) => c.name) ? names : null;
        const chartProblem = Plot.chartProblem(curves);
        if (chartProblem) {
            Plot.drawChartError(p, chartProblem);
            return;
        }
        if ((curves || []).some((c) => Plot.chartKind(c))) {
            try {
                Plot.drawChart(p, width, height, engine, curves[0], options);
            } catch (error) {
                Plot.drawChartError(p, Engine.message(error));
            }
            return;
        }
        const problem = Plot.rangeError(xmin, xmax) ||
                        Plot.scaleError(options, xmin, xmax);
        if (problem) {
            p.Font = Document.canvasFont("Cantarell 8");
            p.Color = p.Foreground;
            p.Text(problem, 46, 38);
            return;
        }
        /* a parametric, polar or implicit curve, a region or a field: the
         * plane, with both ranges */
        if (Plane.needed(curves)) {
            Plane.draw(p, width, height, engine, curves, xmin, xmax, legend, xlabel,
                       ylabel || "y", options);
            return;
        }
        const first = curves.length ? Plot.curveText(curves[0]) : "";
        ylabel = ylabel || first;
        if (!engine) {
            Plot.drawSamples(p, width, height, [], xmin, xmax, first,
                             null, xlabel, ylabel, options);
            return;
        }
        const series = [];
        try {
            for (const c of curves)
                series.push(engine.sample(c.f, xmin, xmax, count || 240,
                                          options.variable, options.xlog === true));
        } catch (error) {
            p.Font = Document.canvasFont("Cantarell 8");
            p.Color = p.Foreground;
            p.Text(Engine.message(error), 46, 38);
            return;
        }
        if (series.length <= 1) {
            Plot.drawSamples(p, width, height, series[0] || [], xmin, xmax, "",
                             null, xlabel, ylabel, options);
            return;
        }
        Plot.drawSeries(p, width, height, series, xmin, xmax, "", names,
                        null, xlabel, ylabel, options);
    }

    static drawSamples(p, width, height, samples, xmin, xmax, title, markers,
                       xlabel, ylabel, options) {
        Plot.drawSeries(p, width, height, [samples], xmin, xmax, title, null,
                        markers, xlabel, ylabel, options);
    }

    /* The y range a series is drawn in: the samples' own minimum and maximum
     * unless the region asked for a range, and with equal units the x scale
     * is kept and the range grows or shrinks, centred, to match it. */
    static yRange(series, options, xmin, xmax, w, h) {
        options = options || {};
        const ylog = options.ylog === true;
        let lo = Infinity, hi = -Infinity;
        for (let s = 0; s < series.length; s++) {
            for (let i = 0; i < series[s].length; i++) {
                const value = series[s][i];
                if (value === null || !Engine.finite(value))
                    continue;
                if (ylog && !(value > 0))
                    continue;
                if (value < lo) lo = value;
                if (value > hi) hi = value;
            }
        }
        if (lo === Infinity)
            return { lo: lo, hi: hi };
        if (!ylog && lo === hi) {
            lo -= 1;
            hi += 1;
        }
        const ymin = Number(options.ymin), ymax = Number(options.ymax);
        if (Engine.finite(ymin) && Engine.finite(ymax) && ymax > ymin &&
            (!ylog || (ymin > 0 && ymax > 0))) {
            lo = ymin;
            hi = ymax;
        } else if (ylog) {
            /* the powers of ten that hold the samples; a constant grows one
             * decade up */
            const a = Math.floor(Math.log10(lo) + 1e-12);
            const b = Math.ceil(Math.log10(hi) - 1e-12);
            lo = Math.pow(10, a);
            hi = Math.pow(10, b);
            if (!(hi > lo))
                hi = lo * 10;
        } else if (options.equal !== true) {
            /* a range of its own ends on the round values the grid marks:
             * sin(x) from −1 to 1, not from −0.99998 */
            const step = Plot3D.niceStep((hi - lo) /
                                         Math.max(2, Math.round((h || 180) / 45)));
            lo = Math.floor(lo / step + 1e-9) * step;
            hi = Math.ceil(hi / step - 1e-9) * step;
        }
        if (!ylog && options.equal === true && w > 1 && h > 1 &&
            Engine.finite(xmin) && Engine.finite(xmax) && xmax > xmin) {
            /* Grow the y span to the x scale; the x samples already fill the
             * width, so shrinking y here would cut the curve off instead. */
            const sx = (xmax - xmin) / w, sy = (hi - lo) / h;
            if (sx > sy) {
                const center = (lo + hi) / 2;
                const half = sx * h / 2;
                lo = center - half;
                hi = center + half;
            }
        }
        return { lo: lo, hi: hi };
    }

    /* One or more curves sharing the frame, the axes and the y range; a
     * marker is `{ x, values }` with one value per series. */
    static drawSeries(p, width, height, series, xmin, xmax, title, names,
                      markers, xlabel, ylabel, options) {
        options = options || {};
        const left = ylabel ? 62 : 46, right = 12, top = 18;
        const bottom = xlabel ? 36 : 24;
        const w = width - left - right;
        const h = height - top - bottom;

        if (w <= 1 || h <= 1)
            return;

        const labelFont = options.labelFont || "Cantarell 8";
        const labelColor = options.labelColor || p.Foreground;
        p.Font = Document.canvasFont(labelFont);
        p.Color = labelColor;
        p.Text(title || "", left, 4);

        const scaleProblem = Plot.scaleError(options, xmin, xmax);
        if (scaleProblem) {
            p.Text(scaleProblem, left, top + 20);
            return;
        }

        let count = 0;
        for (let s = 0; s < series.length; s++) {
            if (series[s].length > count)
                count = series[s].length;
        }

        const xlog = options.xlog === true, ylog = options.ylog === true;
        const range = Plot.yRange(series, options, xmin, xmax, w, h);
        const lo = range.lo, hi = range.hi;
        if (count === 0 || lo === Infinity) {
            p.Text(ylog ? Plot.logEmpty() : Locale.Text("No numeric values"),
                   left, top + 20);
            return;
        }
        if (count < 2) {
            p.Text(Locale.Text("Not enough points"), left, top + 20);
            return;
        }

        /* With x log, the plot is sampled evenly in log x (Plot.draw and
         * the sample's `log` flag), so the index is still evenly spaced on
         * the canvas. */
        const xAt = (i) => left + w * i / (count - 1);
        const xValue = (v) => xlog
            ? left + w * (Math.log10(v) - Math.log10(xmin)) /
                     (Math.log10(xmax) - Math.log10(xmin))
            : left + w * (v - xmin) / (xmax - xmin);
        const yAt = (v) => {
            if (ylog && !(v > 0))
                return NaN;
            const t = ylog ? (Math.log10(v) - Math.log10(lo)) /
                             (Math.log10(hi) - Math.log10(lo))
                           : (v - lo) / (hi - lo);
            return top + h - t * h;
        };

        /* The grid at round values, in the theme's ink at a low alpha; the
         * same values are written on the axes below. */
        const piTicks = !xlog && options.xpi && xmax > xmin
                      ? Plot.piTicks(xmin, xmax, Math.max(2, Math.round(w / 130)))
                      : null;
        const xTicks = xlog
            ? Plot.logTicks(xmin, xmax, Math.max(2, Math.round(w / 120)))
            : piTicks ||
              (xmax > xmin ? Plot.ticks(xmin, xmax, Math.max(2, Math.round(w / 120))) : []);
        const yTicks = ylog
            ? Plot.logTicks(lo, hi, Math.max(2, Math.round(h / 45)))
            : Plot.ticks(lo, hi, Math.max(2, Math.round(h / 45)));
        p.Color = p.Dark ? "rgba(255,255,255,0.16)" : "rgba(0,0,0,0.12)";
        p.LineWidth = 1;
        p.LineDash = [2, 3];
        for (const v of yTicks) {
            const yy = yAt(v);
            if (!Engine.finite(yy))
                continue;
            p.MoveTo(left, yy);
            p.LineTo(left + w, yy);
            p.Stroke();
        }
        for (const v of xTicks) {
            p.MoveTo(xValue(v), top);
            p.LineTo(xValue(v), top + h);
            p.Stroke();
        }
        p.LineDash = [];

        /* The axes: the zero lines when in range, otherwise the frame. */
        p.Color = p.Foreground;
        if (!ylog && lo < 0 && hi > 0) {
            p.MoveTo(left, yAt(0));
            p.LineTo(left + w, yAt(0));
            p.Stroke();
        }
        if (!xlog && xmin < 0 && xmax > 0) {
            const zero = xValue(0);
            p.MoveTo(zero, top);
            p.LineTo(zero, top + h);
            p.Stroke();
        }
        if (xlog || ylog) {
            p.Rectangle(left, top, w, h);
            p.Stroke();
        }

        const palette = Plot.palette(p, options.palette);
        const lines = [];
        for (let s = 0; s < series.length; s++)
            lines.push(Plot.lineOf(options, s, palette));
        const colors = lines.map((line) => line.color);

        p.Push();
        /* the frame, grown by half the widest line: a curve that reaches
         * the frame (sin at 1) is drawn whole, not cut through its middle */
        const pad = Plot.clipPad(lines);
        p.ClipRectangle(left - pad, top - pad, w + 2 * pad, h + 2 * pad);
        for (let s = 0; s < series.length; s++) {
            p.Color = colors[s];
            p.LineWidth = lines[s].width;
            p.LineDash = lines[s].dash;
            p.LineJoin = "Round";
            let started = false;
            for (let i = 0; i < series[s].length; i++) {
                const value = series[s][i];
                if (value === null || (ylog && !(value > 0))) {
                    started = false;
                    continue;
                }
                const x = xAt(i);
                const y = yAt(value);
                if (!Engine.finite(x) || !Engine.finite(y)) {
                    started = false;
                    continue;
                }
                if (!started) {
                    p.MoveTo(x, y);
                    started = true;
                } else {
                    p.LineTo(x, y);
                }
            }
            p.Stroke();
        }
        p.LineDash = [];

        /* Recorded events: a dot on each series at the event's state. */
        if (markers && markers.length && xmin !== xmax) {
            for (let m = 0; m < markers.length; m++) {
                const marker = markers[m];
                if (!Engine.finite(marker.x) || (xlog && !(marker.x > 0)))
                    continue;
                for (let s = 0; s < series.length; s++) {
                    const value = marker.values && marker.values[s];
                    if (!Engine.finite(value) || (ylog && !(value > 0)))
                        continue;
                    const x = xValue(marker.x);
                    const y = yAt(value);
                    if (!Engine.finite(x) || !Engine.finite(y))
                        continue;
                    p.Color = p.Dark ? "#1a1a1a" : "#ffffff";
                    p.Arc(x, y, 5, 0, 360);
                    p.Fill();
                    p.Color = colors[s % colors.length];
                    p.Arc(x, y, 3, 0, 360);
                    p.Fill();
                }
            }
        }
        p.Pop();

        /* The values of the grid.  Text is drawn in the theme's ink, not
         * the curve's; a value that would run off the frame's ends is
         * pulled in, and one that would overlap the last is left out. */
        p.Color = labelColor;
        p.Font = Document.canvasFont(labelFont);
        let after = -Infinity;
        for (const v of xTicks) {
            const text = piTicks ? Plot.piText(v) : Plot.format(v);
            const tw = p.TextWidth(text);
            const at = Math.max(left - 4, Math.min(left + w + right - tw - 1,
                                                   xValue(v) - tw / 2));
            if (at < after + 6)
                continue;
            p.Text(text, at, top + h + 4);
            after = at + tw;
        }
        const lineHeight = p.TextHeight("0");
        for (const v of yTicks) {
            const text = Plot.format(v);
            const at = Math.max(top - 2, Math.min(top + h - lineHeight + 2,
                                                  yAt(v) - lineHeight / 2));
            p.Text(text, Math.max(2, left - 4 - p.TextWidth(text)), at);
        }

        if (names && names.length) {
            Plot.drawLegend(p, left, top, w, h, names, colors,
                            options.legend || "top-left", labelFont,
                            labelColor);
        }

        p.Color = labelColor;
        p.Font = Document.canvasFont(labelFont);
        if (xlabel) {
            const text = String(xlabel);
            /* placed by its top, so it ends inside the canvas */
            p.Text(text, left + w / 2 - p.TextWidth(text) / 2,
                   height - p.TextHeight(text) - 1);
        }
        if (ylabel) {
            p.Push();
            p.Translate(10, top + h / 2);
            p.Rotate(-90);
            const text = String(ylabel);
            p.Text(text, -p.TextWidth(text) / 2, 0);
            p.Pop();
        }
    }
}

Plot.palettes = {
    default: [["#3584e4", "#e5a50a", "#2ec27e", "#c64600", "#813d9c"],
              ["#78aeed", "#f8e45c", "#8ff0a4", "#ffbe6f", "#dc8add"]],
    warm: [["#e01b24", "#ff7800", "#e5a50a", "#c64600", "#a51d2d"],
           ["#f66151", "#ffa348", "#f8e45c", "#ffbe6f", "#ed333b"]],
    cool: [["#1c71d8", "#26a269", "#613583", "#62a0ea", "#2ec27e"],
           ["#99c1f1", "#8ff0a4", "#c061cb", "#62a0ea", "#57e389"]],
    mono: [["#1a1a1a", "#77767b", "#3d3846", "#9a9996", "#5e5c64"],
           ["#ffffff", "#c0bfbc", "#deddda", "#9a9996", "#77767b"]]
};
