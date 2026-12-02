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
    static sample(engine, expression, xmin, xmax, count) {
        return engine.sample(expression, xmin, xmax, count);
    }

    static format(value) {
        if (!Engine.finite(value))
            return "";
        const text = String(value);
        if (text.length > 9)
            return value.toPrecision(4);
        return text;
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

    static draw(p, width, height, engine, expression, xmin, xmax, count,
                labels, xlabel, ylabel) {
        const list = Plot.expressions(expression);
        const names = Plot.curveNames(list, labels);
        if (!engine) {
            Plot.drawSamples(p, width, height, [], xmin, xmax, expression,
                             null, xlabel, ylabel);
            return;
        }
        if (list.length <= 1) {
            let samples;
            try {
                samples = engine.sample(list.length ? list[0] : expression,
                                        xmin, xmax, count || 240);
            } catch (error) {
                p.Font = "Cantarell 8";
                p.Color = p.Foreground;
                p.Text(Engine.message(error), 46, 38);
                return;
            }
            Plot.drawSamples(p, width, height, samples, xmin, xmax,
                             names.length ? names[0] : expression, null,
                             xlabel, ylabel);
            return;
        }

        const series = [];
        try {
            for (let i = 0; i < list.length; i++)
                series.push(engine.sample(list[i], xmin, xmax, count || 240));
        } catch (error) {
            p.Font = "Cantarell 8";
            p.Color = p.Foreground;
            p.Text(Engine.message(error), 46, 38);
            return;
        }
        Plot.drawSeries(p, width, height, series, xmin, xmax, "", names,
                        null, xlabel, ylabel);
    }

    static drawSamples(p, width, height, samples, xmin, xmax, title, markers,
                       xlabel, ylabel) {
        Plot.drawSeries(p, width, height, [samples], xmin, xmax, title, null,
                        markers, xlabel, ylabel);
    }

    /* One or more curves sharing the frame, the axes and the y range; a
     * marker is `{ x, values }` with one value per series. */
    static drawSeries(p, width, height, series, xmin, xmax, title, names,
                      markers, xlabel, ylabel) {
        const left = ylabel ? 62 : 46, right = 12, top = 18;
        const bottom = xlabel ? 36 : 24;
        const w = width - left - right;
        const h = height - top - bottom;

        if (w <= 1 || h <= 1)
            return;

        p.Font = "Cantarell 8";
        p.Color = p.Foreground;
        p.Text(title || "", left, 4);

        let count = 0;
        let lo = Infinity, hi = -Infinity;
        for (let s = 0; s < series.length; s++) {
            if (series[s].length > count)
                count = series[s].length;
            for (let i = 0; i < series[s].length; i++) {
                if (series[s][i] === null)
                    continue;
                if (series[s][i] < lo) lo = series[s][i];
                if (series[s][i] > hi) hi = series[s][i];
            }
        }

        if (count === 0 || lo === Infinity) {
            p.Text("No numeric values", left, top + 20);
            return;
        }
        if (count < 2) {
            p.Text("Not enough points", left, top + 20);
            return;
        }
        if (lo === hi) {
            lo -= 1;
            hi += 1;
        }

        const xAt = (i) => left + w * i / (count - 1);
        const xValue = (v) => left + w * (v - xmin) / (xmax - xmin);
        const yAt = (v) => top + h - (v - lo) * h / (hi - lo);

        /* The grid, in the theme's ink at a low alpha. */
        p.Color = p.Dark ? "rgba(255,255,255,0.16)" : "rgba(0,0,0,0.12)";
        p.LineWidth = 1;
        p.LineDash = [2, 3];
        for (let i = 1; i < 4; i++) {
            p.MoveTo(left, top + i * h / 4);
            p.LineTo(left + w, top + i * h / 4);
            p.Stroke();
            p.MoveTo(left + i * w / 4, top);
            p.LineTo(left + i * w / 4, top + h);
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

        const colors = p.Dark
            ? ["#78aeed", "#f8e45c", "#8ff0a4", "#ffbe6f", "#dc8add"]
            : ["#3584e4", "#e5a50a", "#2ec27e", "#c64600", "#813d9c"];

        for (let s = 0; s < series.length; s++) {
            p.Color = colors[s % colors.length];
            p.LineWidth = 2;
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

        /* The ends.  Text is drawn in the theme's ink, not the curve's. */
        p.Color = p.Foreground;
        p.Font = "Cantarell 8";
        p.Text(Plot.format(xmin), left, height - 16);
        const rightText = Plot.format(xmax);
        p.Text(rightText, left + w - p.TextWidth(rightText), height - 16);
        p.Text(Plot.format(hi), 2, top);
        p.Text(Plot.format(lo), 2, top + h);

        if (names) {
            let at = left + 90;
            for (let i = 0; i < names.length && i < series.length; i++) {
                p.Color = colors[i % colors.length];
                p.Text(names[i], at, 4);
                at += p.TextWidth(names[i]) + 10;
            }
        }

        p.Color = p.Foreground;
        p.Font = "Cantarell 8";
        if (xlabel) {
            const text = String(xlabel);
            p.Text(text, left + w / 2 - p.TextWidth(text) / 2, height - 8);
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
