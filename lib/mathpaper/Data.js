/*
 * Data -- a small CSV table and its summary.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 *
 * The first row is a header unless every cell is numeric; rows with the wrong
 * number of cells are ignored.  A comma is the separator unless the first
 * line uses semicolons and no comma.  This is deliberately a summary, not a
 * spreadsheet: the region keeps the text and recomputes it.
 */
"use strict";

export class Data {

    static parse(source) {
        const text = typeof source === "string" ? source : "";
        const lines = new Regex(/\r/g).Replace(text, "").split("\n")
                          .map((line) => line.trim())
                          .filter((line) => line.length);
        if (!lines.length)
            return { headers: [], rows: [] };

        const separator = lines[0].indexOf(";") >= 0 &&
                          lines[0].indexOf(",") < 0 ? ";" : ",";
        const split = (line) => line.split(separator).map((cell) => cell.trim());
        let headers = split(lines[0]);
        let start = 1;
        const numeric = headers.every((cell) =>
            cell === "" || Engine.finite(Number(cell)));
        if (numeric) {
            headers = headers.map((_, i) => "col" + (i + 1));
            start = 0;
        }
        for (let i = 0; i < headers.length; i++)
            if (!headers[i])
                headers[i] = "col" + (i + 1);

        const rows = [];
        for (let i = start; i < lines.length; i++) {
            const cells = split(lines[i]);
            if (cells.length === headers.length)
                rows.push(cells);
        }
        return { headers: headers, rows: rows };
    }

    static columns(source) {
        const table = Data.parse(source);
        return table.headers.map((name, column) => {
            const values = [];
            for (let r = 0; r < table.rows.length; r++) {
                const value = Number(table.rows[r][column]);
                if (Engine.finite(value))
                    values.push(value);
            }
            return { name: name, values: values };
        });
    }

    static mean(values) {
        let sum = 0;
        for (let i = 0; i < values.length; i++)
            sum += values[i];
        return values.length ? sum / values.length : 0;
    }

    static deviation(values) {
        if (values.length < 2)
            return 0;
        const mean = Data.mean(values);
        let sum = 0;
        for (let i = 0; i < values.length; i++)
            sum += (values[i] - mean) * (values[i] - mean);
        return Math.sqrt(sum / (values.length - 1));
    }

    static median(values) {
        if (!values.length)
            return 0;
        const sorted = values.slice().sort((a, b) => a - b);
        const middle = Math.floor(sorted.length / 2);
        return sorted.length % 2
             ? sorted[middle]
             : (sorted[middle - 1] + sorted[middle]) / 2;
    }

    static columnIndex(table, name, fallback) {
        if (typeof name === "string" && name.trim()) {
            const wanted = name.trim().toLowerCase();
            for (let i = 0; i < table.headers.length; i++)
                if (table.headers[i].toLowerCase() === wanted)
                    return i;
            return -1;
        }
        return fallback < table.headers.length ? fallback : -1;
    }

    /* The paired numeric values of the chosen columns; empty names mean the
     * first two. */
    static pairs(source, xName, yName) {
        const table = Data.parse(source);
        const xi = Data.columnIndex(table, xName, 0);
        const yi = Data.columnIndex(table, yName, 1);
        if (xi < 0 || yi < 0 || xi === yi)
            return { x: "", y: "", values: [] };
        const values = [];
        for (let r = 0; r < table.rows.length; r++) {
            const x = Number(table.rows[r][xi]);
            const y = Number(table.rows[r][yi]);
            if (Engine.finite(x) && Engine.finite(y))
                values.push({ x: x, y: y });
        }
        return { x: table.headers[xi], y: table.headers[yi], values: values };
    }

    /* A scatter of the first two columns and, when it exists, the least
     * squares line. */
    static draw(p, width, height, source, xName, yName) {
        const pairs = Data.pairs(source, xName, yName);
        const left = 52, right = 16, top = 22, bottom = 28;
        const w = width - left - right;
        const h = height - top - bottom;
        if (w <= 1 || h <= 1)
            return;
        if (!pairs.values.length) {
            p.Font = "Cantarell 8";
            p.Color = p.Foreground;
            p.Text("No two numeric columns", left, top + 20);
            return;
        }

        let xmin = pairs.values[0].x, xmax = xmin;
        let ymin = pairs.values[0].y, ymax = ymin;
        for (let i = 1; i < pairs.values.length; i++) {
            xmin = Math.min(xmin, pairs.values[i].x);
            xmax = Math.max(xmax, pairs.values[i].x);
            ymin = Math.min(ymin, pairs.values[i].y);
            ymax = Math.max(ymax, pairs.values[i].y);
        }
        if (xmin === xmax) {
            xmin -= 1;
            xmax += 1;
        }
        if (ymin === ymax) {
            ymin -= 1;
            ymax += 1;
        }

        const xAt = (v) => left + w * (v - xmin) / (xmax - xmin);
        const yAt = (v) => top + h - (v - ymin) * h / (ymax - ymin);

        p.Font = "Cantarell 8";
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
        p.Color = p.Foreground;
        if (ymin < 0 && ymax > 0) {
            p.MoveTo(left, yAt(0));
            p.LineTo(left + w, yAt(0));
            p.Stroke();
        }
        if (xmin < 0 && xmax > 0) {
            p.MoveTo(xAt(0), top);
            p.LineTo(xAt(0), top + h);
            p.Stroke();
        }

        p.Color = p.Dark ? "#78aeed" : "#3584e4";
        for (let i = 0; i < pairs.values.length; i++) {
            p.Arc(xAt(pairs.values[i].x), yAt(pairs.values[i].y), 3, 0, 360);
            p.Fill();
        }

        /* Least-squares line, clipped to the frame. */
        let sumX = 0, sumY = 0;
        for (let i = 0; i < pairs.values.length; i++) {
            sumX += pairs.values[i].x;
            sumY += pairs.values[i].y;
        }
        const mx = sumX / pairs.values.length, my = sumY / pairs.values.length;
        let xx = 0, xy = 0;
        for (let i = 0; i < pairs.values.length; i++) {
            xx += (pairs.values[i].x - mx) * (pairs.values[i].x - mx);
            xy += (pairs.values[i].x - mx) * (pairs.values[i].y - my);
        }
        if (xx > 0) {
            const slope = xy / xx;
            const intercept = my - slope * mx;
            let x0 = xmin, x1 = xmax;
            let y0 = intercept + slope * x0;
            let y1 = intercept + slope * x1;
            if (slope !== 0) {
                const atLow = (ymin - intercept) / slope;
                const atHigh = (ymax - intercept) / slope;
                if (atLow > x0 && atLow < x1) {
                    x0 = atLow;
                    y0 = ymin;
                }
                if (atHigh > x0 && atHigh < x1) {
                    x1 = atHigh;
                    y1 = ymax;
                }
            }
            if (y0 >= ymin && y0 <= ymax && y1 >= ymin && y1 <= ymax) {
                p.Color = p.Dark ? "#f8e45c" : "#e5a50a";
                p.LineWidth = 1.5;
                p.MoveTo(xAt(x0), yAt(y0));
                p.LineTo(xAt(x1), yAt(y1));
                p.Stroke();
            }
        }

        p.Color = p.Foreground;
        p.Font = "Cantarell 8";
        p.Text(Engine.formatSolveValue(xmin), left, height - 14);
        const rightText = Engine.formatSolveValue(xmax);
        p.Text(rightText, left + w - p.TextWidth(rightText), height - 14);
        p.Text(Engine.formatSolveValue(ymax), 2, top);
        p.Text(Engine.formatSolveValue(ymin), 2, top + h);
        p.Text(pairs.x, left, 4);
        p.Text(pairs.y, left + 90, 4);
    }

    static histogram(source, columnName, bins) {
        const table = Data.parse(source);
        const index = Data.columnIndex(table, columnName, 0);
        if (index < 0)
            return { name: "", counts: [], min: 0, max: 0, width: 0 };
        const values = [];
        for (let r = 0; r < table.rows.length; r++) {
            const value = Number(table.rows[r][index]);
            if (Engine.finite(value))
                values.push(value);
        }
        if (!values.length)
            return { name: table.headers[index], counts: [], min: 0, max: 0, width: 0 };
        let min = values[0], max = values[0];
        for (let i = 1; i < values.length; i++) {
            min = Math.min(min, values[i]);
            max = Math.max(max, values[i]);
        }
        if (bins === undefined)
            bins = Math.min(20, Math.max(5, Math.ceil(Math.sqrt(values.length))));
        bins = Math.floor(bins);
        if (bins < 1)
            bins = 1;
        if (max === min) {
            min -= 1;
            max += 1;
        }
        const width = (max - min) / bins;
        const counts = [];
        for (let i = 0; i < bins; i++)
            counts.push(0);
        for (let i = 0; i < values.length; i++) {
            let at = Math.floor((values[i] - min) / width);
            if (at < 0) at = 0;
            if (at >= bins) at = bins - 1;
            counts[at]++;
        }
        return { name: table.headers[index], counts: counts,
                 min: min, max: max, width: width };
    }

    static drawHistogram(p, width, height, source, columnName) {
        const hist = Data.histogram(source, columnName);
        const left = 52, right = 16, top = 22, bottom = 28;
        const w = width - left - right;
        const h = height - top - bottom;
        if (w <= 1 || h <= 1)
            return;
        if (!hist.counts.length) {
            p.Font = "Cantarell 8";
            p.Color = p.Foreground;
            p.Text("No numeric column", left, top + 20);
            return;
        }
        let high = 1;
        for (let i = 0; i < hist.counts.length; i++)
            high = Math.max(high, hist.counts[i]);
        const yAt = (value) => top + h - value * h / high;

        p.Color = p.Dark ? "rgba(255,255,255,0.16)" : "rgba(0,0,0,0.12)";
        p.LineWidth = 1;
        p.LineDash = [2, 3];
        for (let i = 1; i < 4; i++) {
            p.MoveTo(left, top + i * h / 4);
            p.LineTo(left + w, top + i * h / 4);
            p.Stroke();
        }
        p.LineDash = [];

        const bar = w / hist.counts.length;
        p.Color = p.Dark ? "#78aeed" : "#3584e4";
        for (let i = 0; i < hist.counts.length; i++) {
            if (!hist.counts[i])
                continue;
            const x = left + i * bar;
            const y = yAt(hist.counts[i]);
            p.Rectangle(x + 1, y, Math.max(1, bar - 2), top + h - y);
            p.Fill();
        }

        p.Color = p.Foreground;
        p.Font = "Cantarell 8";
        p.Text(hist.name, left, 4);
        p.Text(Engine.formatSolveValue(hist.min), left, height - 14);
        const rightText = Engine.formatSolveValue(hist.max);
        p.Text(rightText, left + w - p.TextWidth(rightText), height - 14);
        p.Text(String(high), 2, top);
        p.Text("0", 2, top + h);
    }

    static summary(source, xName, yName) {
        const table = Data.parse(source);
        if (!table.headers.length)
            return "No data";
        const columns = Data.columns(source);
        const lines = [];
        for (let c = 0; c < columns.length; c++) {
            const values = columns[c].values;
            if (!values.length) {
                lines.push(columns[c].name + ": no numeric values");
                continue;
            }
            let low = values[0], high = values[0];
            for (let i = 1; i < values.length; i++) {
                low = Math.min(low, values[i]);
                high = Math.max(high, values[i]);
            }
            lines.push(columns[c].name + ": n = " + values.length +
                       ", mean = " + Engine.formatSolveValue(Data.mean(values)) +
                       ", sd = " + Engine.formatSolveValue(Data.deviation(values)) +
                       ", median = " + Engine.formatSolveValue(Data.median(values)) +
                       ", min = " + Engine.formatSolveValue(low) +
                       ", max = " + Engine.formatSolveValue(high));
        }

        const pairs = Data.pairs(source, xName, yName);
        if (pairs.values.length >= 2) {
            const x = [], y = [];
            for (let r = 0; r < pairs.values.length; r++) {
                x.push(pairs.values[r].x);
                y.push(pairs.values[r].y);
            }
            if (x.length >= 2) {
                const mx = Data.mean(x), my = Data.mean(y);
                let xx = 0, xy = 0, yy = 0;
                for (let i = 0; i < x.length; i++) {
                    xx += (x[i] - mx) * (x[i] - mx);
                    xy += (x[i] - mx) * (y[i] - my);
                    yy += (y[i] - my) * (y[i] - my);
                }
                if (xx > 0) {
                    const slope = xy / xx;
                    const intercept = my - slope * mx;
                    const r2 = yy > 0 ? (xy * xy) / (xx * yy) : 1;
                    lines.push("fit " + pairs.y + " = " +
                        Engine.formatSolveValue(intercept) + " + " +
                        Engine.formatSolveValue(slope) + " " + pairs.x +
                        ", r² = " + Engine.formatSolveValue(r2));
                }
            }
        }
        return lines.join("\n");
    }
}
