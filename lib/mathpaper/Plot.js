/*
 * Plot -- sampling a formula and drawing it with a Painter.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 *
 * Both the plot region and the PDF exporter draw through here, so a curve is
 * the same curve on screen and on paper.  A sample is a number or null; null
 * breaks the line, which is what a pole or a unit-valued expression should do.
 */
"use strict";

export class Plot {

    /* The samples of a formula over a range; `null` where it has no numeric
     * value.  The plot region and the PDF both go through `draw`, which uses
     * this. */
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

    /* A small frame around the curve, with the zero axes when they are in
     * range and a label at the ends.  The theme's ink is the only colour that
     * changes with the desktop; the curve keeps its blue. */
    static draw(p, width, height, engine, expression, xmin, xmax) {
        if (!engine) {
            Plot.drawSamples(p, width, height, [], xmin, xmax, expression);
            return;
        }
        let samples;
        try {
            samples = engine.sample(expression, xmin, xmax, 240);
        } catch (error) {
            p.Font = "Cantarell 8";
            p.Color = p.Foreground;
            p.Text(Engine.message(error), 46, 38);
            return;
        }
        Plot.drawSamples(p, width, height, samples, xmin, xmax, expression);
    }

    static drawSamples(p, width, height, samples, xmin, xmax, title) {
        const left = 46, right = 12, top = 18, bottom = 24;
        const w = width - left - right;
        const h = height - top - bottom;

        if (w <= 1 || h <= 1)
            return;

        p.Font = "Cantarell 8";
        p.Color = p.Foreground;
        p.Text(title || "", left, 4);

        let lo = Infinity, hi = -Infinity;
        for (let i = 0; i < samples.length; i++) {
            if (samples[i] === null)
                continue;
            if (samples[i] < lo) lo = samples[i];
            if (samples[i] > hi) hi = samples[i];
        }

        if (lo === Infinity) {
            p.Text("No numeric values", left, top + 20);
            return;
        }
        if (lo === hi) {
            lo -= 1;
            hi += 1;
        }

        const xAt = (i) => left + w * i / (samples.length - 1);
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

        /* The curve, broken at each null. */
        p.Color = p.Dark ? "#78aeed" : "#3584e4";
        p.LineWidth = 2;
        p.LineJoin = "Round";
        let started = false;
        for (let i = 0; i < samples.length; i++) {
            if (samples[i] === null) {
                started = false;
                continue;
            }
            const x = xAt(i);
            const y = yAt(samples[i]);
            if (!started) {
                p.MoveTo(x, y);
                started = true;
            } else {
                p.LineTo(x, y);
            }
        }
        p.Stroke();

        /* The ends.  Text is drawn in the theme's ink, not the curve's. */
        p.Color = p.Foreground;
        p.Font = "Cantarell 8";
        p.Text(Plot.format(xmin), left, height - 16);
        const rightText = Plot.format(xmax);
        p.Text(rightText, left + w - p.TextWidth(rightText), height - 16);
        p.Text(Plot.format(hi), 2, top);
        p.Text(Plot.format(lo), 2, top + h);
    }
}
