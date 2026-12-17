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

export class Plot {

    /* The samples of a formula over a range; `null` where it has no numeric
     * value. */
    static sample(engine, expression, xmin, xmax, count, variable) {
        return engine.sample(expression, xmin, xmax, count, variable);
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
            lines: (Array.isArray(region.lines) ? region.lines : []).map((l) => ({
                color: l && l.color ? l.color : "",
                width: l && Number(l.width) >= 1 ? Math.min(6, Number(l.width)) : 0,
                dash: l && l.style ? Plot.dash(l.style) : null
            })),
            legend: region.legend || "none",
            xpi: region.xpi === true,
            labelFont: labelFont,
            labelColor: style && style.color ? style.color : ""
        };
    }

    /* The persisted plot settings an export prints beside its expression
     * (`styles.md` in the exports): y range, equal scale, labels and curves. */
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
        if (region.labels)
            parts.push("labels: " + region.labels);
        if (region.xlabel)
            parts.push("x label: " + region.xlabel);
        if (region.ylabel)
            parts.push("y label: " + region.ylabel);
        const lines = Array.isArray(region.lines) ? region.lines : [];
        const specs = [];
        for (let i = 0; i < lines.length; i++) {
            const line = lines[i] || {};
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

    static palette(p) {
        return p.Dark
            ? ["#78aeed", "#f8e45c", "#8ff0a4", "#ffbe6f", "#dc8add"]
            : ["#3584e4", "#e5a50a", "#2ec27e", "#c64600", "#813d9c"];
    }

    /* The names of the curves, in a small box where the person put it. */
    static drawLegend(p, left, top, w, h, names, colors, position,
                      font, color) {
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
            p.Color = colors[i % colors.length];
            p.LineWidth = 2;
            p.MoveTo(x, at);
            p.LineTo(x + 14, at);
            p.Stroke();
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

    /* The range after a zoom around `at`; `factor` below one zooms in. */
    static zoomRange(xmin, xmax, at, factor) {
        const span = xmax - xmin;
        if (!(span > 0) || !(factor > 0))
            return { xmin: xmin, xmax: xmax };
        if (at < xmin) at = xmin;
        if (at > xmax) at = xmax;
        return {
            xmin: at - (at - xmin) * factor,
            xmax: at + (xmax - at) * factor
        };
    }

    static panRange(xmin, xmax, delta) {
        return { xmin: xmin + delta, xmax: xmax + delta };
    }

    /* One expression per line (or semicolon). */
    static curveNames(expressions, labels) {
        const parts = typeof labels === "string" ? labels.split(",") : [];
        const names = [];
        for (let i = 0; i < expressions.length; i++) {
            const label = i < parts.length ? parts[i].trim() : "";
            names.push(label || expressions[i]);
        }
        return names;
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
    static lineProblem(line) {
        if (!String(line).trim())
            return "";
        try {
            Plane.classify(line);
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

    static draw(p, width, height, engine, expression, xmin, xmax, count,
                labels, xlabel, ylabel, options) {
        options = options || {};
        const list = Plot.expressions(expression);
        const names = Plot.curveNames(list, labels);
        const problem = Plot.rangeError(xmin, xmax);
        if (problem) {
            p.Font = Document.canvasFont("Cantarell 8");
            p.Color = p.Foreground;
            p.Text(problem, 46, 38);
            return;
        }
        /* a parametric, polar or implicit curve, a region or a field: the
         * plane, with both ranges */
        if (Plane.needed(list)) {
            Plane.draw(p, width, height, engine, list, xmin, xmax,
                       list.length > 1 || labels ? names : null, xlabel,
                       ylabel === (list[0] || "") ? "y" : ylabel, options);
            return;
        }
        if (!engine) {
            Plot.drawSamples(p, width, height, [], xmin, xmax, expression,
                             null, xlabel, ylabel, options);
            return;
        }
        if (list.length <= 1) {
            let samples;
            try {
                samples = engine.sample(list.length ? list[0] : expression,
                                        xmin, xmax, count || 240,
                                        options.variable);
            } catch (error) {
                p.Font = Document.canvasFont("Cantarell 8");
                p.Color = p.Foreground;
                p.Text(Engine.message(error), 46, 38);
                return;
            }
            Plot.drawSamples(p, width, height, samples, xmin, xmax, "",
                             null, xlabel, ylabel, options);
            return;
        }

        const series = [];
        try {
            for (let i = 0; i < list.length; i++)
                series.push(engine.sample(list[i], xmin, xmax, count || 240,
                                          options.variable));
        } catch (error) {
            p.Font = Document.canvasFont("Cantarell 8");
            p.Color = p.Foreground;
            p.Text(Engine.message(error), 46, 38);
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
        let lo = Infinity, hi = -Infinity;
        for (let s = 0; s < series.length; s++) {
            for (let i = 0; i < series[s].length; i++) {
                const value = series[s][i];
                if (value === null)
                    continue;
                if (value < lo) lo = value;
                if (value > hi) hi = value;
            }
        }
        if (lo === Infinity)
            return { lo: lo, hi: hi };
        if (lo === hi) {
            lo -= 1;
            hi += 1;
        }
        const ymin = Number(options.ymin), ymax = Number(options.ymax);
        if (Engine.finite(ymin) && Engine.finite(ymax) && ymax > ymin) {
            lo = ymin;
            hi = ymax;
        } else if (options.equal !== true) {
            /* a range of its own ends on the round values the grid marks:
             * sin(x) from −1 to 1, not from −0.99998 */
            const step = Plot3D.niceStep((hi - lo) /
                                         Math.max(2, Math.round((h || 180) / 45)));
            lo = Math.floor(lo / step + 1e-9) * step;
            hi = Math.ceil(hi / step - 1e-9) * step;
        }
        if (options.equal === true && w > 1 && h > 1 &&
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

        let count = 0;
        for (let s = 0; s < series.length; s++) {
            if (series[s].length > count)
                count = series[s].length;
        }

        const range = Plot.yRange(series, options, xmin, xmax, w, h);
        const lo = range.lo, hi = range.hi;
        if (count === 0 || lo === Infinity) {
            p.Text(Locale.Text("No numeric values"), left, top + 20);
            return;
        }
        if (count < 2) {
            p.Text(Locale.Text("Not enough points"), left, top + 20);
            return;
        }

        const xAt = (i) => left + w * i / (count - 1);
        const xValue = (v) => left + w * (v - xmin) / (xmax - xmin);
        const yAt = (v) => top + h - (v - lo) * h / (hi - lo);

        /* The grid at round values, in the theme's ink at a low alpha; the
         * same values are written on the axes below. */
        const piTicks = options.xpi && xmax > xmin
                      ? Plot.piTicks(xmin, xmax, Math.max(2, Math.round(w / 130)))
                      : null;
        const xTicks = piTicks ||
            (xmax > xmin ? Plot.ticks(xmin, xmax, Math.max(2, Math.round(w / 120))) : []);
        const yTicks = Plot.ticks(lo, hi, Math.max(2, Math.round(h / 45)));
        p.Color = p.Dark ? "rgba(255,255,255,0.16)" : "rgba(0,0,0,0.12)";
        p.LineWidth = 1;
        p.LineDash = [2, 3];
        for (const v of yTicks) {
            p.MoveTo(left, yAt(v));
            p.LineTo(left + w, yAt(v));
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
        if (lo < 0 && hi > 0) {
            p.MoveTo(left, yAt(0));
            p.LineTo(left + w, yAt(0));
            p.Stroke();
        }
        if (xmin < 0 && xmax > 0) {
            const zero = left + w * (0 - xmin) / (xmax - xmin);
            p.MoveTo(zero, top);
            p.LineTo(zero, top + h);
            p.Stroke();
        }

        const palette = Plot.palette(p);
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
                if (series[s][i] === null) {
                    started = false;
                    continue;
                }
                const x = xAt(i);
                const y = yAt(series[s][i]);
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
                if (!Engine.finite(marker.x))
                    continue;
                for (let s = 0; s < series.length; s++) {
                    const value = marker.values && marker.values[s];
                    if (!Engine.finite(value))
                        continue;
                    const x = xValue(marker.x);
                    const y = yAt(value);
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
