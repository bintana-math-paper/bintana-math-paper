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

    /* The cells of a CSV or TSV text as they are written: a row an array,
     * quoted cells with their commas and newlines, unquoted ones trimmed,
     * an empty line skipped.  The separator is a tab when the first line
     * has one, a semicolon when it has semicolons and no comma, otherwise a
     * comma.  `{ rows, separator }`; nothing read into the cells. */
    static records(source) {
        const text = String(source === undefined || source === null
                            ? "" : source).split("\r").join("");
        /* The separator is decided outside quotes on the first line. */
        let commas = 0, semicolons = 0, tabs = 0, quoted = false;
        for (let i = 0; i < text.length; i++) {
            const c = text[i];
            if (c === '"') {
                if (quoted && text[i + 1] === '"') {
                    i++;
                    continue;
                }
                quoted = !quoted;
                continue;
            }
            if (quoted)
                continue;
            if (c === "\n")
                break;
            if (c === ",")
                commas++;
            else if (c === ";")
                semicolons++;
            else if (c === "\t")
                tabs++;
        }
        const separator = tabs > 0 ? "\t" : semicolons > 0 && commas === 0 ? ";" : ",";
        const records = [];
        let row = [], cell = "", cellQuoted = false, inQuotes = false;
        const pushCell = () => {
            row.push(cellQuoted ? cell : cell.trim());
            cell = "";
            cellQuoted = false;
        };
        const pushRow = () => {
            pushCell();
            if (row.length > 1 || row[0] !== "")
                records.push(row);
            row = [];
        };
        for (let i = 0; i < text.length; i++) {
            const c = text[i];
            if (inQuotes) {
                if (c === '"') {
                    if (text[i + 1] === '"') {
                        cell += '"';
                        i++;
                    } else {
                        inQuotes = false;
                    }
                } else {
                    cell += c;
                }
                continue;
            }
            if (c === '"' && cell.trim() === "" && !cellQuoted) {
                inQuotes = true;
                cellQuoted = true;
                cell = "";
                continue;
            }
            if (c === separator) {
                pushCell();
                continue;
            }
            if (c === "\n") {
                pushRow();
                continue;
            }
            cell += c;
        }
        if (cell.length || cellQuoted || row.length)
            pushRow();
        return { rows: records, separator: separator };
    }

    static parse(source) {
        const read = Data.records(source);
        if (read.separator === "\t")
            return Data.parse(read.rows.map((row) => row.map((cell) => Data.quote(cell)).join(",")).join("\n"));
        /* In a semicolon-separated table a comma is a decimal point: 1,5 is
         * one number, not two cells. */
        const records = read.rows.map((row) => row.map((value) =>
            read.separator === ";" && value.indexOf(".") < 0 && value.indexOf(",") >= 0 &&
            new Regex(/^[-+]?[0-9]+,[0-9]+$/).IsMatch(value)
                ? value.split(",").join(".") : value));
        if (!records.length)
            return { headers: [], rows: [] };

        let headers = records[0];
        let start = 1;
        const numeric = headers.every((value) =>
            value === "" || Engine.finite(Number(value)));
        if (numeric) {
            headers = headers.map((_, i) => "col" + (i + 1));
            start = 0;
        }
        for (let i = 0; i < headers.length; i++)
            if (!headers[i])
                headers[i] = "col" + (i + 1);

        const rows = [];
        for (let i = start; i < records.length; i++)
            if (records[i].length === headers.length)
                rows.push(records[i]);
        return { headers: headers, rows: rows };
    }

    static quote(cell) {
        const text = String(cell === undefined || cell === null ? "" : cell);
        if (text.indexOf(",") >= 0 || text.indexOf(";") >= 0 ||
            text.indexOf('"') >= 0 || text.indexOf("\n") >= 0 ||
            text !== text.trim())
            return '"' + text.split('"').join('""') + '"';
        return text;
    }

    static csv(source) {
        const table = Data.parse(source);
        if (!table.headers.length)            return "";
        const lines = [table.headers.map(Data.quote).join(",")];
        for (let r = 0; r < table.rows.length; r++)
            lines.push(table.rows[r].map(Data.quote).join(","));
        return lines.join("\n") + "\n";
    }

    /* The table as an `Xlsx.Write` sheet.  A column is numeric only when
     * every filled cell is a number; otherwise it stays text, which is what
     * keeps a postal code or an ID with a leading zero from becoming 1234. */
    static numericCell(text) {
        const t = String(text).trim();
        return Data.numberPattern.IsMatch(t) && !Data.leadingZero.IsMatch(t);
    }

    static xlsxSheet(source, name) {
        const table = Data.parse(source);
        const columns = table.headers.map((header, column) => {
            const values = [];
            for (const row of table.rows) {
                const cell = row[column];
                if (cell !== undefined && String(cell).trim() !== "")
                    values.push(cell);
            }
            const numeric = values.length > 0 && values.every((cell) =>
                Data.numericCell(cell));
            return { Text: header, Kind: numeric ? "number" : "text" };
        });
        const rows = table.rows.map((row) => row.map((cell, column) =>
            columns[column].Kind === "number" ? Number(cell) : cell));
        return { Name: name || "Data", Columns: columns, Rows: rows };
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

    /* A least-squares polynomial of `degree` in x.  The Vandermonde matrix
     * goes through QR, not the normal equations, so a cubic on a small table
     * does not square the condition number.  Returns null when the points
     * cannot determine even a constant. */
    static polynomial(pairs, degree) {
        const points = pairs && pairs.values ? pairs.values : pairs;
        if (!points || !points.length)
            return null;
        let wanted = Math.floor(Number(degree));
        if (!Engine.finite(wanted) || wanted < 0)
            wanted = 0;
        if (wanted > 5)
            wanted = 5;
        if (wanted >= points.length)
            wanted = points.length - 1;

        for (let d = wanted; d >= 0; d--) {
            const count = d + 1;
            const a = [];
            for (let r = 0; r < points.length; r++) {
                const row = [];
                let power = 1;
                for (let c = 0; c < count; c++) {
                    row.push(power);
                    power *= points[r].x;
                }
                a.push(row);
            }
            const qr = LinearAlgebra.qr(a);
            const right = [];
            for (let c = 0; c < count; c++) {
                let sum = 0;
                for (let r = 0; r < points.length; r++)
                    sum += qr.Q[r][c] * points[r].y;
                right.push(sum);
            }
            const triangle = [];
            for (let r = 0; r < count; r++)
                triangle.push(qr.R[r].slice(0, count));
            const coefficients = SolveBlock.solveGaussian(
                triangle.map((row) => row.slice()), right);
            if (!coefficients)
                continue;

            let mean = 0;
            for (let r = 0; r < points.length; r++)
                mean += points[r].y;
            mean /= points.length;
            let sse = 0, sst = 0;
            for (let r = 0; r < points.length; r++) {
                const predicted = Data.evaluate(coefficients, points[r].x);
                sse += (points[r].y - predicted) * (points[r].y - predicted);
                sst += (points[r].y - mean) * (points[r].y - mean);
            }
            const r2 = sst > 0 ? 1 - sse / sst : (sse === 0 ? 1 : 0);
            return { coefficients: coefficients, r2: r2, degree: d,
                     design: a, triangle: triangle, sse: sse,
                     n: points.length, p: count };
        }
        return null;
    }

    static evaluate(coefficients, x) {
        let value = 0;
        for (let i = coefficients.length - 1; i >= 0; i--)
            value = value * x + coefficients[i];
        return value;
    }

    static modelFunction(model) {
        if (model === "exponential")
            return (x, p) => p[0] * Math.exp(p[1] * x);
        if (model === "power")
            return (x, p) => p[0] * Math.pow(x, p[1]);
        if (model === "logistic")
            return (x, p) => p[0] /
                (1 + Math.exp(-p[1] * (x - p[2])));
        return null;
    }

    static modelGradient(model, x, p) {
        if (model === "exponential") {
            const e = Math.exp(p[1] * x);
            return [e, p[0] * x * e];
        }
        if (model === "power") {
            const value = Math.pow(x, p[1]);
            return [value, p[0] * value * Math.log(x)];
        }
        if (model === "logistic") {
            const z = Math.exp(-p[1] * (x - p[2]));
            const d = 1 + z;
            return [1 / d, p[0] * z * (x - p[2]) / (d * d),
                    -p[0] * p[1] * z / (d * d)];
        }
        return null;
    }

    static modelInitial(points, model) {
        let mean = 0, low = points[0].y, high = points[0].y;
        let meanX = 0;
        for (let i = 0; i < points.length; i++) {
            mean += points[i].y;
            meanX += points[i].x;
            low = Math.min(low, points[i].y);
            high = Math.max(high, points[i].y);
        }
        mean /= points.length;
        meanX /= points.length;

        if (model === "exponential") {
            let a = mean, b = 0.1;
            let positive = true;
            for (let i = 0; i < points.length; i++)
                if (!(points[i].y > 0)) {
                    positive = false;
                    break;
                }
            if (positive) {
                const transformed = points.map(
                    (point) => ({ x: point.x, y: Math.log(point.y) }));
                const linear = Data.polynomial(transformed, 1);
                if (linear) {
                    a = Math.exp(linear.coefficients[0]);
                    b = linear.coefficients[1];
                }
            }
            if (!Engine.finite(a) || a === 0)
                a = high > 0 ? high : 1;
            return [a, Engine.finite(b) ? b : 0.1];
        }
        if (model === "power") {
            let a = mean > 0 ? mean : 1, b = 1;
            let positive = true;
            for (let i = 0; i < points.length; i++)
                if (!(points[i].x > 0) || !(points[i].y > 0)) {
                    positive = false;
                    break;
                }
            if (positive) {
                const transformed = points.map((point) => ({
                    x: Math.log(point.x), y: Math.log(point.y)
                }));
                const linear = Data.polynomial(transformed, 1);
                if (linear) {
                    a = Math.exp(linear.coefficients[0]);
                    b = linear.coefficients[1];
                }
            }
            if (!Engine.finite(a) || a === 0)
                a = high > 0 ? high : 1;
            return [a, Engine.finite(b) ? b : 1];
        }
        if (model === "logistic") {
            let top = high;
            if (!(top > 0))
                top = Math.max(1, Math.abs(high), Math.abs(low));
            return [top * 1.1, 1, meanX];
        }
        return null;
    }

    /* The starting points of a nonlinear fit: the data's own first guess
     * (log-linear for an exponential or a power, a saturated curve for a
     * logistic), four deterministic spread starts across the data's scale
     * and sign, and sign/rate variations around the first guess.  A noisy
     * table can have several local minima, and the first guess is not always
     * in the best one.  Unique and finite, in a fixed order so a fit is
     * repeatable. */
    static modelStarts(points, model) {
        const out = [];
        const add = (start) => {
            if (!start || start.length < (model === "logistic" ? 3 : 2))
                return;
            for (const value of start)
                if (!Engine.finite(value))
                    return;
            for (const previous of out)
                if (previous.length === start.length &&
                    previous.every((value, i) => value === start[i]))
                    return;
            out.push(start.slice(0, model === "logistic" ? 3 : 2));
        };
        const initial = Data.modelInitial(points, model);
        add(initial);
        let minX = points[0].x, maxX = points[0].x, maxAbsX = 0;
        let yScale = 0, sumX = 0;
        for (let i = 0; i < points.length; i++) {
            const point = points[i];
            minX = Math.min(minX, point.x);
            maxX = Math.max(maxX, point.x);
            maxAbsX = Math.max(maxAbsX, Math.abs(point.x));
            yScale = Math.max(yScale, Math.abs(point.y));
            sumX += point.x;
        }
        if (!(yScale > 0))
            yScale = 1;
        if (!(maxAbsX > 0))
            maxAbsX = 1;
        const span = maxX - minX > 0 ? maxX - minX : maxAbsX;
        const meanX = sumX / points.length;
        /* Park-Miller: exact in doubles and the same on every run */
        let state = 12345;
        const next = () => {
            state = (state * 16807) % 2147483647;
            return (state - 1) / 2147483646;
        };
        for (let i = 0; i < 4; i++) {
            const sign = next() < 0.5 ? -1 : 1;
            const magnitude = yScale * (0.1 + next() * 1.5);
            if (model === "logistic") {
                const rate = (next() < 0.5 ? -1 : 1) * (0.5 + next() * 4) / span;
                const centre = minX + (-0.25 + next() * 1.5) * span;
                add([sign * magnitude, rate, centre]);
            } else
                add([sign * magnitude, (next() - 0.5) * 4 / span]);
        }
        if (initial && model !== "logistic") {
            add([initial[0], initial[1] + 1 / span]);
            add([initial[0], initial[1] - 1 / span]);
            add([-initial[0], initial[1]]);
        } else if (initial) {
            add([initial[0], 4 / span, initial[2]]);
            add([initial[0], -4 / span, initial[2]]);
            add([-initial[0], initial[1], initial[2]]);
        }
        return out;
    }

    /* Why `Data.nonlinear` could not fit, for the summary to say what
     * actually failed instead of blaming the data's signs. */
    static nonlinearProblem(pairs, model) {
        if (!Data.modelFunction(model))
            return Locale.Text("fit: the {0} model is not known",
                               Locale.Text(model));
        const points = pairs && pairs.values ? pairs.values : pairs;
        const count = model === "logistic" ? 3 : 2;
        if (!points || points.length <= count)
            return Locale.Text("fit: the {0} model needs more than {1} points",
                               Locale.Text(model), count);
        if (model === "power")
            for (let i = 0; i < points.length; i++)
                if (!(points[i].x > 0))
                    return Locale.Text("fit: the power model needs positive x and y");
        if (!Data.modelStarts(points, model).length)
            return Locale.Text(
                "fit: the {0} model could not find starting values",
                Locale.Text(model));
        return Locale.Text("fit: the {0} model did not converge",
                           Locale.Text(model));
    }

    /* Exponential, power or logistic least squares by Gauss-Newton with a
     * Levenberg-Marquardt damping and a line search.  The covariance is the
     * linearized one from the final Jacobian. */
    static nonlinear(pairs, model, initial) {
        const points = pairs && pairs.values ? pairs.values : pairs;
        if (!points || !points.length)
            return null;
        const f = Data.modelFunction(model);
        const g = (x, p) => Data.modelGradient(model, x, p);
        if (!f || !g)
            return null;
        if (model === "power")
            for (let i = 0; i < points.length; i++)
                if (!(points[i].x > 0))
                    return null;
        const names = model === "logistic"
                    ? ["L", "k", "x0"] : ["a", "b"];
        const count = names.length;
        if (points.length <= count)
            return null;

        const starts = Array.isArray(initial) && initial.length === count
                     ? [initial.slice()] : Data.modelStarts(points, model);
        if (!starts.length)
            return null;
        let maxY = 0;
        for (let r = 0; r < points.length; r++)
            maxY = Math.max(maxY, Math.abs(points[r].y));
        const perfect = 1e-20 * Math.max(1, maxY * maxY);
        let best = null, bestSse = Infinity;
        for (const start of starts) {
            let params = start.slice();
            let seedBest = null, seedSse = Infinity;
            let lambda = 1e-6;
            for (let iteration = 0; iteration < 100; iteration++) {
                const residual = [], jacobian = [];
                let sse = 0, valid = true;
                for (let r = 0; r < points.length; r++) {
                    const value = f(points[r].x, params);
                    if (!Engine.finite(value)) {
                        valid = false;
                        break;
                    }
                    const difference = points[r].y - value;
                    sse += difference * difference;
                    residual.push(difference);
                    jacobian.push(g(points[r].x, params));
                }
                if (!valid)
                    break;
                if (sse < seedSse) {
                    seedSse = sse;
                    seedBest = params.slice();
                }
                if (sse < 1e-24)
                    break;

                const normal = [], right = [];
                for (let a = 0; a < count; a++) {
                    const row = [];
                    for (let b = 0; b < count; b++) {
                        let sum = 0;
                        for (let r = 0; r < residual.length; r++)
                            sum += jacobian[r][a] * jacobian[r][b];
                        row.push(sum);
                    }
                    normal.push(row);
                    let sum = 0;
                    for (let r = 0; r < residual.length; r++)
                        sum += jacobian[r][a] * residual[r];
                    right.push(sum);
                }
                for (let a = 0; a < count; a++)
                    normal[a][a] += lambda * Math.max(1, normal[a][a]);
                const step = SolveBlock.solveGaussian(normal, right);
                if (!step) {
                    lambda *= 10;
                    if (lambda > 1e12)
                        break;
                    continue;
                }

                let accepted = false;
                let alpha = 1;
                for (let attempt = 0; attempt < 25; attempt++) {
                    const trial = [];
                    for (let i = 0; i < count; i++)
                        trial.push(params[i] + alpha * step[i]);
                    let trialSse = 0, trialValid = true;
                    for (let r = 0; r < points.length; r++) {
                        const value = f(points[r].x, trial);
                        if (!Engine.finite(value)) {
                            trialValid = false;
                            break;
                        }
                        const difference = points[r].y - value;
                        trialSse += difference * difference;
                    }
                    if (trialValid && trialSse < sse) {
                        params = trial;
                        accepted = true;
                        break;
                    }
                    alpha /= 2;
                }
                if (!accepted) {
                    lambda *= 10;
                    if (lambda > 1e12)
                        break;
                    continue;
                }
                lambda = Math.max(1e-9, lambda / 10);
                let largest = 0;
                for (let i = 0; i < count; i++)
                    largest = Math.max(largest, Math.abs(alpha * step[i]));
                if (largest < 1e-10)
                    break;
            }
            if (seedBest && seedSse < bestSse) {
                best = seedBest;
                bestSse = seedSse;
            }
            if (bestSse <= perfect)
                break;
        }
        if (!best)
            return null;

        const n = points.length;
        let mean = 0;
        for (let i = 0; i < n; i++)
            mean += points[i].y;
        mean /= n;
        let sst = 0;
        for (let i = 0; i < n; i++)
            sst += (points[i].y - mean) * (points[i].y - mean);
        const r2 = sst > 0 ? 1 - bestSse / sst : (bestSse === 0 ? 1 : 0);

        let covariance = null, standardErrors = [], intervals = [];
        let residualSd = 0;
        if (n > count) {
            residualSd = Math.sqrt(bestSse / (n - count));
            const normal = [];
            for (let a = 0; a < count; a++) {
                const row = [];
                for (let b = 0; b < count; b++) {
                    let sum = 0;
                    for (let r = 0; r < n; r++) {
                        const left = g(points[r].x, best);
                        sum += left[a] * left[b];
                    }
                    row.push(sum);
                }
                normal.push(row);
            }
            try {
                const inverse = LinearAlgebra.inverse(normal);
                covariance = [];
                for (let a = 0; a < count; a++) {
                    const row = [];
                    for (let b = 0; b < count; b++)
                        row.push(inverse[a][b] * residualSd * residualSd);
                    covariance.push(row);
                }
                for (let a = 0; a < count; a++) {
                    const se = Math.sqrt(Math.max(0, covariance[a][a]));
                    standardErrors.push(se);
                    intervals.push([best[a] - 1.96 * se,
                                    best[a] + 1.96 * se]);
                }
            } catch (error) {
                covariance = null;
                standardErrors = [];
                intervals = [];
            }
        }

        const predict = (x) => f(x, best);
        const varianceAt = (x, prediction) => {
            if (!covariance)
                return null;
            const row = g(x, best);
            let variance = prediction
                         ? residualSd * residualSd : 0;
            for (let a = 0; a < count; a++)
                for (let b = 0; b < count; b++)
                    variance += row[a] * covariance[a][b] * row[b];
            const width = 1.96 * Math.sqrt(Math.max(0, variance));
            const value = predict(x);
            return { value: value, low: value - width, high: value + width,
                     width: width };
        };
        return {
            model: model, names: names, coefficients: best, r2: r2,
            sse: bestSse, n: n, p: count, covariance: covariance,
            standardErrors: standardErrors, intervals: intervals,
            residualSd: residualSd, predict: predict,
            bandAt: (x) => varianceAt(x, false),
            predictionAt: (x) => varianceAt(x, true)
        };
    }

    static nonlinearText(fit) {
        const c = fit.coefficients;
        let equation = "";
        if (fit.model === "exponential")
            equation = SolveBlock.formatSolveValue(c[0]) + " exp(" +
                       SolveBlock.formatSolveValue(c[1]) + " x)";
        else if (fit.model === "power")
            equation = SolveBlock.formatSolveValue(c[0]) + " x^" +
                       SolveBlock.formatSolveValue(c[1]);
        else
            equation = SolveBlock.formatSolveValue(c[0]) + " / (1 + exp(-" +
                       SolveBlock.formatSolveValue(c[1]) + " (x - " +
                       SolveBlock.formatSolveValue(c[2]) + ")))";
        return Locale.Text("fit y = {0}, r² = {1}", equation,
                           SolveBlock.formatSolveValue(fit.r2));
    }

    static nonlinearDiagnostics(fit) {
        if (!fit.standardErrors.length)
            return "";
        const errors = [], intervals = [];
        for (let i = 0; i < fit.standardErrors.length; i++) {
            errors.push(SolveBlock.formatSolveValue(fit.standardErrors[i]));
            intervals.push("[" +
                SolveBlock.formatSolveValue(fit.intervals[i][0]) + ", " +
                SolveBlock.formatSolveValue(fit.intervals[i][1]) + "]");
        }
        return Locale.Text("se = [{0}], 95% = [{1}], residual sd = {2}",
                           errors.join(", "), intervals.join(", "),
                           SolveBlock.formatSolveValue(fit.residualSd));
    }

    static fitValue(fit, x) {
        if (fit.predict)
            return fit.predict(x);
        return Data.evaluate(fit.coefficients, x);
    }

    /* A least-squares fit with one or more x columns, through the same QR
     * solve as the polynomial.  The design matrix is [1, x1, x2, ...]. */
    static multiple(source, xNames, yName) {
        const table = Data.parse(source);
        const names = String(xNames).split(",")
            .map((name) => name.trim()).filter((name) => name.length);
        if (names.length < 2)
            return null;
        const indices = [];
        for (let i = 0; i < names.length; i++) {
            const index = Data.columnIndex(table, names[i], -1);
            if (index < 0)
                return null;
            indices.push(index);
        }
        let yi = -1;
        if (typeof yName === "string" && yName.trim())
            yi = Data.columnIndex(table, yName, -1);
        else {
            for (let i = table.headers.length - 1; i >= 0; i--)
                if (indices.indexOf(i) < 0) {
                    yi = i;
                    break;
                }
        }
        if (yi < 0)
            yi = table.headers.length - 1;

        const points = [];
        for (let r = 0; r < table.rows.length; r++) {
            const y = Number(table.rows[r][yi]);
            if (!Engine.finite(y))
                continue;
            const xs = [];
            let usable = true;
            for (let c = 0; c < indices.length; c++) {
                const x = Number(table.rows[r][indices[c]]);
                if (!Engine.finite(x)) {
                    usable = false;
                    break;
                }
                xs.push(x);
            }
            if (usable)
                points.push({ xs: xs, y: y });
        }
        const fit = Data.multipleFit(points);
        if (!fit)
            return null;
        fit.names = names;
        fit.y = table.headers[yi];
        return fit;
    }

    /* Least squares on `[{ xs, y }]`, the design [1, x1, x2, …], by the
     * same QR solve as the polynomial; null with fewer points than
     * coefficients or a design that is singular. */
    static multipleFit(points) {
        const count = points.length ? points[0].xs.length + 1 : 0;
        if (!count || points.length < count)
            return null;
        const a = [];
        for (let r = 0; r < points.length; r++) {
            const row = [1];
            for (let c = 0; c < points[r].xs.length; c++)
                row.push(points[r].xs[c]);
            a.push(row);
        }
        const qr = LinearAlgebra.qr(a);
        const right = [];
        for (let c = 0; c < count; c++) {
            let sum = 0;
            for (let r = 0; r < points.length; r++)
                sum += qr.Q[r][c] * points[r].y;
            right.push(sum);
        }
        const triangle = [];
        for (let r = 0; r < count; r++)
            triangle.push(qr.R[r].slice(0, count));
        const coefficients = SolveBlock.solveGaussian(
            triangle.map((row) => row.slice()), right);
        if (!coefficients || !coefficients.every((c) => Engine.finite(c)))
            return null;

        let mean = 0;
        for (let r = 0; r < points.length; r++)
            mean += points[r].y;
        mean /= points.length;
        let sse = 0, sst = 0;
        for (let r = 0; r < points.length; r++) {
            let predicted = coefficients[0];
            for (let c = 0; c < count - 1; c++)
                predicted += coefficients[c + 1] * points[r].xs[c];
            sse += (points[r].y - predicted) * (points[r].y - predicted);
            sst += (points[r].y - mean) * (points[r].y - mean);
        }
        const r2 = sst > 0 ? 1 - sse / sst : (sse === 0 ? 1 : 0);
        return { coefficients: coefficients, r2: r2, design: a, triangle: triangle,
                 sse: sse, n: points.length, p: count };
    }

    /* The 95% confidence (or, with `prediction`, prediction) interval of a
     * fit linear in its coefficients at the design row `row`: `{ value,
     * low, high }`, null when the fit has no diagnostics. */
    static bandRow(fit, row, prediction) {
        const diagnostics = Data.diagnostics(fit);
        if (!diagnostics || !diagnostics.covariance)
            return null;
        let value = 0, variance = prediction ? diagnostics.residualSd * diagnostics.residualSd : 0;
        for (let i = 0; i < row.length; i++) {
            value += row[i] * fit.coefficients[i];
            for (let j = 0; j < row.length; j++)
                variance += row[i] * diagnostics.covariance[i][j] * row[j];
        }
        const width = 1.96 * Math.sqrt(Math.max(0, variance));
        return { value: value, low: value - width, high: value + width };
    }

    /* Residual standard deviation and coefficient standard errors from the
     * QR triangle: cov = s^2 * R^-1 * R^-T, and the 95% interval is the
     * normal one the solve block also reports.  No degrees of freedom, no
     * diagnostics. */
    static diagnostics(fit) {
        if (!fit || !fit.triangle || !fit.coefficients)
            return null;
        if (fit._diagnosticsKnown)
            return fit._diagnostics;
        const remember = (value) => {
            fit._diagnosticsKnown = true;
            fit._diagnostics = value;
            return value;
        };
        const p = fit.p;
        if (!(fit.n > p))
            return remember(null);
        const residualSd = Math.sqrt(fit.sse / (fit.n - p));
        let inverse;
        try {
            inverse = LinearAlgebra.inverse(fit.triangle);
        } catch (error) {
            return remember(null);
        }
        const variance = [];
        for (let i = 0; i < p; i++) {
            const row = [];
            for (let j = 0; j < p; j++) {
                let sum = 0;
                for (let k = 0; k < p; k++)
                    sum += inverse[i][k] * inverse[j][k];
                row.push(sum * residualSd * residualSd);
            }
            variance.push(row);
        }
        const standardErrors = [];
        const intervals = [];
        for (let i = 0; i < p; i++) {
            const se = Math.sqrt(Math.max(0, variance[i][i]));
            standardErrors.push(se);
            intervals.push([fit.coefficients[i] - 1.96 * se,
                            fit.coefficients[i] + 1.96 * se]);
        }
        return remember({ residualSd: residualSd,
                          standardErrors: standardErrors,
                          intervals: intervals, covariance: variance });
    }

    /* The 95% normal band at `x`, from the coefficient covariance and the
     * Vandermonde row of the fit.  Null when the fit has no diagnostics. */
    static band(fit, x) {
        const diagnostics = Data.diagnostics(fit);
        if (!diagnostics || !diagnostics.covariance)
            return null;
        const count = fit.coefficients.length;
        const row = [1];
        for (let i = 1; i < count; i++)
            row.push(row[i - 1] * x);
        let variance = 0;
        for (let i = 0; i < count; i++)
            for (let j = 0; j < count; j++)
                variance += row[i] * diagnostics.covariance[i][j] * row[j];
        const width = 1.96 * Math.sqrt(Math.max(0, variance));
        const value = Data.evaluate(fit.coefficients, x);
        return { value: value, low: value - width, high: value + width,
                 width: width };
    }

    /* The 95% prediction interval at `x`: the residual variance plus the
     * coefficient variance, so it is wider than the confidence band. */
    static prediction(fit, x) {
        const diagnostics = Data.diagnostics(fit);
        if (!diagnostics || !diagnostics.covariance)
            return null;
        const count = fit.coefficients.length;
        const row = [1];
        for (let i = 1; i < count; i++)
            row.push(row[i - 1] * x);
        let variance = diagnostics.residualSd * diagnostics.residualSd;
        for (let i = 0; i < count; i++)
            for (let j = 0; j < count; j++)
                variance += row[i] * diagnostics.covariance[i][j] * row[j];
        const width = 1.96 * Math.sqrt(Math.max(0, variance));
        const value = Data.evaluate(fit.coefficients, x);
        return { value: value, low: value - width, high: value + width,
                 width: width };
    }

    static drawBand(p, fit, xmin, xmax, ymin, ymax, xAt, yAt, kind) {
        const highPoints = [], lowPoints = [];
        for (let i = 0; i <= 80; i++) {
            const x = xmin + (xmax - xmin) * i / 80;
            const interval = kind === "prediction"
                ? (fit.predictionAt ? fit.predictionAt(x)
                                    : Data.prediction(fit, x))
                : (fit.bandAt ? fit.bandAt(x) : Data.band(fit, x));
            if (!interval)
                continue;
            highPoints.push(xAt(x),
                            yAt(Math.min(ymax,
                                         Math.max(ymin, interval.high))));
            lowPoints.push(xAt(x),
                           yAt(Math.min(ymax,
                                        Math.max(ymin, interval.low))));
        }
        if (!highPoints.length)
            return;
        const polygon = highPoints.slice();
        for (let i = lowPoints.length - 2; i >= 0; i -= 2)
            polygon.push(lowPoints[i], lowPoints[i + 1]);
        p.Color = kind === "prediction"
            ? (p.Dark ? "rgba(120,174,237,0.14)" : "rgba(53,132,228,0.10)")
            : (p.Dark ? "rgba(248,228,92,0.18)" : "rgba(229,165,10,0.16)");
        p.Polygon(polygon);
        p.Fill();
    }

    static diagnosticsText(fit) {
        const diagnostics = Data.diagnostics(fit);
        if (!diagnostics)
            return "";
        const errors = [];
        const intervals = [];
        for (let i = 0; i < diagnostics.standardErrors.length; i++) {
            errors.push(SolveBlock.formatSolveValue(
                diagnostics.standardErrors[i]));
            intervals.push("[" +
                SolveBlock.formatSolveValue(diagnostics.intervals[i][0]) + ", " +
                SolveBlock.formatSolveValue(diagnostics.intervals[i][1]) + "]");
        }
        return Locale.Text("se = [{0}], 95% = [{1}], residual sd = {2}",
                           errors.join(", "), intervals.join(", "),
                           SolveBlock.formatSolveValue(diagnostics.residualSd));
    }

    static multipleText(fit) {
        const parts = [SolveBlock.formatSolveValue(fit.coefficients[0])];
        for (let i = 0; i < fit.names.length; i++)
            parts.push(SolveBlock.formatSolveValue(fit.coefficients[i + 1]) +
                       " " + fit.names[i]);
        return Locale.Text("fit {0} = {1}, r² = {2}", fit.y,
                           parts.join(" + "),
                           SolveBlock.formatSolveValue(fit.r2));
    }

    static fitText(pairs, fit) {
        const parts = [];
        for (let i = 0; i < fit.coefficients.length; i++) {
            const coefficient = SolveBlock.formatSolveValue(fit.coefficients[i]);
            if (i === 0)
                parts.push(coefficient);
            else if (i === 1)
                parts.push(coefficient + " " + pairs.x);
            else
                parts.push(coefficient + " " + pairs.x + "^" + i);
        }
        return Locale.Text("fit {0} = {1}, r² = {2}", pairs.y,
                           parts.join(" + "),
                           SolveBlock.formatSolveValue(fit.r2));
    }

    /* Several y columns against one x column, for the multi-series chart. */
    static series(source, xName, yNames) {
        const key = JSON.stringify([String(source || ""), xName || "",
                                    yNames || ""]);
        const cache = Data.seriesCache || (Data.seriesCache = new Map());
        if (cache.has(key))
            return cache.get(key);
        const table = Data.parse(source);
        const xi = Data.columnIndex(table, xName, 0);
        const names = String(yNames || "").split(",")
            .map((name) => name.trim()).filter((name) => name.length);
        const result = { x: xi >= 0 ? table.headers[xi] : "",
                         names: [], series: [] };
        if (xi < 0 || !names.length)
            return result;
        const indices = [];
        for (let i = 0; i < names.length; i++) {
            const index = Data.columnIndex(table, names[i], -1);
            if (index >= 0 && index !== xi) {
                indices.push(index);
                result.names.push(table.headers[index]);
                result.series.push([]);
            }
        }
        for (let r = 0; r < table.rows.length; r++) {
            const x = Number(table.rows[r][xi]);
            if (!Engine.finite(x))
                continue;
            for (let s = 0; s < indices.length; s++) {
                const y = Number(table.rows[r][indices[s]]);
                if (Engine.finite(y))
                    result.series[s].push({ x: x, y: y });
            }
        }
        if (cache.size >= 16) {
            const first = cache.keys().next();
            if (!first.done)
                cache.delete(first.value);
        }
        cache.set(key, result);
        return result;
    }

    static palette(name, dark) {
        const palettes = dark
            ? {
                default: ["#78aeed", "#f8e45c", "#8ff0a4", "#ffbe6f", "#dc8add"],
                warm:    ["#ff7b72", "#ffbe6f", "#f8e45c", "#dc8add", "#ff9b9b"],
                cool:    ["#78aeed", "#8ff0a4", "#99c1f1", "#c0bfbc", "#dc8add"],
                mono:    ["#f6f5f4", "#c0bfbc", "#9a9996", "#77767b", "#deddda"]
            }
            : {
                default: ["#3584e4", "#e5a50a", "#2ec27e", "#c64600", "#813d9c"],
                warm:    ["#e01b24", "#ff7800", "#e5a50a", "#c061cb", "#a51d2d"],
                cool:    ["#1c71d8", "#2ec27e", "#3584e4", "#5e5c64", "#813d9c"],
                mono:    ["#1a1a1a", "#5e5c64", "#77767b", "#9a9996", "#c0bfbc"]
            };
        return palettes[name] || palettes.default;
    }

    static residuals(source, xName, yName, degree) {
        const pairs = Data.pairs(source, xName, yName);
        const fit = Data.polynomial(pairs, degree === undefined ? 1 : degree);
        const points = [];
        if (!fit)
            return { x: pairs.x, y: pairs.y, points: points, r2: 0 };
        for (let i = 0; i < pairs.values.length; i++) {
            const point = pairs.values[i];
            points.push({ x: point.x,
                          residual: point.y -
                                    Data.evaluate(fit.coefficients, point.x) });
        }
        return { x: pairs.x, y: pairs.y, points: points, r2: fit.r2 };
    }

    static drawResiduals(p, width, height, source, xName, yName, degree) {
        const data = Data.residuals(source, xName, yName, degree);
        const left = 52, right = 16, top = 22, bottom = 28;
        const w = width - left - right;
        const h = height - top - bottom;
        if (w <= 1 || h <= 1)
            return;
        if (!data.points.length) {
            p.Font = Document.canvasFont("Cantarell 8");
            p.Color = p.Foreground;
            p.Text(Locale.Text("No fit residuals"), left, top + 20);
            return;
        }
        let xmin = data.points[0].x, xmax = xmin;
        let largest = 0;
        for (let i = 0; i < data.points.length; i++) {
            xmin = Math.min(xmin, data.points[i].x);
            xmax = Math.max(xmax, data.points[i].x);
            largest = Math.max(largest, Math.abs(data.points[i].residual));
        }
        if (xmin === xmax) {
            xmin -= 1;
            xmax += 1;
        }
        if (largest === 0)
            largest = 1;
        const ymin = -largest * 1.1, ymax = largest * 1.1;
        const xAt = (value) => left + w * (value - xmin) / (xmax - xmin);
        const yAt = (value) => top + h - (value - ymin) * h / (ymax - ymin);

        p.Color = p.Dark ? "rgba(255,255,255,0.16)" : "rgba(0,0,0,0.12)";
        p.LineWidth = 1;
        p.LineDash = [2, 3];
        for (let i = 1; i < 4; i++) {
            p.MoveTo(left, top + i * h / 4);
            p.LineTo(left + w, top + i * h / 4);
            p.Stroke();
        }
        p.LineDash = [];
        p.Color = p.Foreground;
        p.MoveTo(left, yAt(0));
        p.LineTo(left + w, yAt(0));
        p.Stroke();

        p.Color = p.Dark ? "#78aeed" : "#3584e4";
        for (let i = 0; i < data.points.length; i++) {
            p.Arc(xAt(data.points[i].x), yAt(data.points[i].residual),
                  3, 0, 360);
            p.Fill();
        }

        p.Color = p.Foreground;
        p.Font = Document.canvasFont("Cantarell 8");
        p.Text(Locale.Text("residuals of {0}", data.y), left, 4);
        p.Text(SolveBlock.formatSolveValue(xmin), left, height - 14);
        const rightText = SolveBlock.formatSolveValue(xmax);
        p.Text(rightText, left + w - p.TextWidth(rightText), height - 14);
        p.Text(SolveBlock.formatSolveValue(ymax), 2, top);
        p.Text(SolveBlock.formatSolveValue(ymin), 2, top + h);
    }

    static drawMulti(p, width, height, source, xName, yNames, palette) {
        const data = Data.series(source, xName, yNames);
        const left = 52, right = 16, top = 28, bottom = 28;
        const w = width - left - right;
        const h = height - top - bottom;
        if (w <= 1 || h <= 1)
            return;
        let count = 0;
        for (let s = 0; s < data.series.length; s++)
            count += data.series[s].length;
        if (!count) {
            p.Font = Document.canvasFont("Cantarell 8");
            p.Color = p.Foreground;
            p.Text(Locale.Text("No numeric series"), left, top + 20);
            return;
        }

        let xmin = Infinity, xmax = -Infinity;
        let ymin = Infinity, ymax = -Infinity;
        for (let s = 0; s < data.series.length; s++) {
            for (let i = 0; i < data.series[s].length; i++) {
                const point = data.series[s][i];
                xmin = Math.min(xmin, point.x);
                xmax = Math.max(xmax, point.x);
                ymin = Math.min(ymin, point.y);
                ymax = Math.max(ymax, point.y);
            }
        }
        if (xmin === xmax) {
            xmin -= 1;
            xmax += 1;
        }
        if (ymin === ymax) {
            ymin -= 1;
            ymax += 1;
        }
        const xAt = (value) => left + w * (value - xmin) / (xmax - xmin);
        const yAt = (value) => top + h - (value - ymin) * h / (ymax - ymin);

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

        const colors = Data.palette(palette, p.Dark);
        for (let s = 0; s < data.series.length; s++) {
            const points = data.series[s];
            if (!points.length)
                continue;
            p.Color = colors[s % colors.length];
            p.LineWidth = 1.5;
            p.MoveTo(xAt(points[0].x), yAt(points[0].y));
            for (let i = 1; i < points.length; i++)
                p.LineTo(xAt(points[i].x), yAt(points[i].y));
            p.Stroke();
            for (let i = 0; i < points.length; i++) {
                p.Arc(xAt(points[i].x), yAt(points[i].y), 2.5, 0, 360);
                p.Fill();
            }
        }

        p.Color = p.Foreground;
        p.Font = Document.canvasFont("Cantarell 8");
        let at = left;
        for (let s = 0; s < data.names.length; s++) {
            p.Color = colors[s % colors.length];
            p.Text(data.names[s], at, 4);
            at += p.TextWidth(data.names[s]) + 10;
        }
        p.Color = p.Foreground;
        p.Text(SolveBlock.formatSolveValue(xmin), left, height - 14);
        const rightText = SolveBlock.formatSolveValue(xmax);
        p.Text(rightText, left + w - p.TextWidth(rightText), height - 14);
        p.Text(SolveBlock.formatSolveValue(ymax), 2, top);
        p.Text(SolveBlock.formatSolveValue(ymin), 2, top + h);
        p.Text(data.x, left, top - 18);
    }

    /* The parsed columns and fitted model of one chart, kept across
     * repaints: parsing the CSV and inverting the fit triangle belong to the
     * data, not to drawing every frame. */
    static chartModel(source, xName, yName, degree, model) {
        const key = JSON.stringify([String(source || ""), xName || "",
                                    yName || "", degree === undefined ? 1 : degree,
                                    model || ""]);
        const cache = Data.modelCache || (Data.modelCache = new Map());
        if (cache.has(key))
            return cache.get(key);
        const xNames = String(xName || "").split(",")
            .map((name) => name.trim()).filter((name) => name.length);
        const scatterX = xNames.length > 1 ? xNames[0] : xName;
        const pairs = Data.pairs(source, scatterX, yName);
        const fit = xNames.length > 1 ? null
                  : (model && model !== "polynomial"
                     ? Data.nonlinear(pairs, model)
                     : Data.polynomial(pairs,
                                       degree === undefined ? 1 : degree));
        const value = { pairs: pairs, fit: fit };
        if (cache.size >= 16) {
            const first = cache.keys().next();
            if (!first.done)
                cache.delete(first.value);
        }
        cache.set(key, value);
        return value;
    }

    /* A scatter of the first two columns and, when it exists, the least
     * squares line. */
    static draw(p, width, height, source, xName, yName, degree, palette, band,
                model) {
        if (String(yName || "").indexOf(",") >= 0) {
            Data.drawMulti(p, width, height, source, xName, yName, palette);
            return;
        }
        const chart = Data.chartModel(source, xName, yName, degree, model);
        const pairs = chart.pairs;
        const fit = chart.fit;
        const left = 52, right = 16, top = 22, bottom = 38;
        const w = width - left - right;
        const h = height - top - bottom;
        if (w <= 1 || h <= 1)
            return;
        if (!pairs.values.length) {
            p.Font = Document.canvasFont("Cantarell 8");
            p.Color = p.Foreground;
            p.Text(Locale.Text("No two numeric columns"), left, top + 20);
            return;
        }
        const xCount = Math.max(2, Math.round(w / 120));
        const yCount = Math.max(2, Math.round(h / 40));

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
        /* the frame ends on the round values the grid marks, so the fitted
         * curve reaches the last point instead of leaving the frame */
        const round = (lo, hi, count) => {
            const step = Plot3D.niceStep((hi - lo) / count);
            return [Math.floor(lo / step + 1e-9) * step,
                    Math.ceil(hi / step - 1e-9) * step];
        };
        [xmin, xmax] = round(xmin, xmax, xCount);
        [ymin, ymax] = round(ymin, ymax, yCount);

        const xAt = (v) => left + w * (v - xmin) / (xmax - xmin);
        const yAt = (v) => top + h - (v - ymin) * h / (ymax - ymin);
        const xTicks = Plot.ticks(xmin, xmax, xCount);
        const yTicks = Plot.ticks(ymin, ymax, yCount);

        p.Font = Document.canvasFont("Cantarell 8");
        p.Color = p.Dark ? "rgba(255,255,255,0.16)" : "rgba(0,0,0,0.12)";
        p.LineWidth = 1;
        p.LineDash = [2, 3];
        for (const v of yTicks) {
            p.MoveTo(left, yAt(v));
            p.LineTo(left + w, yAt(v));
            p.Stroke();
        }
        for (const v of xTicks) {
            p.MoveTo(xAt(v), top);
            p.LineTo(xAt(v), top + h);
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

        const bandMode = band === true ? "confidence" : band;
        if (fit && (bandMode === "prediction" || bandMode === "both"))
            Data.drawBand(p, fit, xmin, xmax, ymin, ymax, xAt, yAt,
                          "prediction");
        if (fit && (bandMode === "confidence" || bandMode === "both"))
            Data.drawBand(p, fit, xmin, xmax, ymin, ymax, xAt, yAt,
                          "confidence");

        p.Color = p.Dark ? "#78aeed" : "#3584e4";
        for (let i = 0; i < pairs.values.length; i++) {
            p.Arc(xAt(pairs.values[i].x), yAt(pairs.values[i].y), 3, 0, 360);
            p.Fill();
        }

        /* The fitted polynomial, clipped to the frame. */
        if (fit) {
            p.Color = p.Dark ? "#f8e45c" : "#e5a50a";
            p.LineWidth = 1.5;
            let drawing = false;
            for (let i = 0; i <= 80; i++) {
                const x = xmin + (xmax - xmin) * i / 80;
                const y = Data.fitValue(fit, x);
                if (y >= ymin && y <= ymax) {
                    if (!drawing) {
                        p.MoveTo(xAt(x), yAt(y));
                        drawing = true;
                    } else {
                        p.LineTo(xAt(x), yAt(y));
                    }
                } else if (drawing) {
                    p.Stroke();
                    drawing = false;
                }
            }
            if (drawing)
                p.Stroke();
        }

        /* the grid's values, the y column's name over its axis and the x
         * column's under its own */
        p.Color = p.Foreground;
        p.Font = Document.canvasFont("Cantarell 8");
        const lineHeight = p.TextHeight("0");
        let after = -Infinity;
        for (const v of xTicks) {
            const text = Plot.format(v);
            const tw = p.TextWidth(text);
            const at = Math.max(left - 4, Math.min(left + w + right - tw - 1,
                                                   xAt(v) - tw / 2));
            if (at < after + 6)
                continue;
            p.Text(text, at, top + h + 4);
            after = at + tw;
        }
        for (const v of yTicks) {
            const text = Plot.format(v);
            p.Text(text, Math.max(2, left - 4 - p.TextWidth(text)),
                   Math.max(top - 2, Math.min(top + h - lineHeight + 2,
                                              yAt(v) - lineHeight / 2)));
        }
        p.Text(pairs.y, 2, 4);
        p.Text(pairs.x, left + w / 2 - p.TextWidth(pairs.x) / 2,
               height - lineHeight - 2);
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
        bins = Number(bins);
        if (!Engine.finite(bins) || bins <= 0)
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

    static drawHistogram(p, width, height, source, columnName, bins) {
        const hist = Data.histogram(source, columnName, bins);
        const left = 52, right = 16, top = 22, bottom = 28;
        const w = width - left - right;
        const h = height - top - bottom;
        if (w <= 1 || h <= 1)
            return;
        if (!hist.counts.length) {
            p.Font = Document.canvasFont("Cantarell 8");
            p.Color = p.Foreground;
            p.Text(Locale.Text("No numeric column"), left, top + 20);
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
        p.Font = Document.canvasFont("Cantarell 8");
        p.Text(hist.name, left, 4);
        p.Text(SolveBlock.formatSolveValue(hist.min), left, height - 14);
        const rightText = SolveBlock.formatSolveValue(hist.max);
        p.Text(rightText, left + w - p.TextWidth(rightText), height - 14);
        p.Text(String(high), 2, top);
        p.Text("0", 2, top + h);
    }

    /* Tukey's five numbers: the median splits the sorted values, each half's
     * median is a quartile, and the whiskers reach the furthest value inside
     * 1.5 interquartile ranges.  Values outside are the outliers. */
    static quartiles(values) {
        if (!values || !values.length)
            return { name: "", min: 0, q1: 0, median: 0, q3: 0, max: 0,
                     lowWhisker: 0, highWhisker: 0, outliers: [], values: [] };
        const sorted = values.slice().sort((a, b) => a - b);
        const n = sorted.length;
        const median = Data.median(sorted);
        let q1 = median, q3 = median;
        if (n >= 2) {
            const lower = sorted.slice(0, Math.floor(n / 2));
            const upper = sorted.slice(Math.ceil(n / 2));
            q1 = Data.median(lower);
            q3 = Data.median(upper);
        }
        const iqr = q3 - q1;
        const lowFence = q1 - 1.5 * iqr;
        const highFence = q3 + 1.5 * iqr;
        let lowWhisker = null, highWhisker = null;
        const outliers = [];
        for (let i = 0; i < n; i++) {
            if (sorted[i] < lowFence || sorted[i] > highFence)
                outliers.push(sorted[i]);
            else {
                if (lowWhisker === null)
                    lowWhisker = sorted[i];
                highWhisker = sorted[i];
            }
        }
        if (lowWhisker === null) {
            lowWhisker = sorted[0];
            highWhisker = sorted[n - 1];
        }
        return { min: sorted[0], q1: q1, median: median, q3: q3,
                 max: sorted[n - 1], lowWhisker: lowWhisker,
                 highWhisker: highWhisker, outliers: outliers,
                 values: sorted };
    }

    static columnValues(source, columnName) {
        const table = Data.parse(source);
        const index = Data.columnIndex(table, columnName, 0);
        if (index < 0)
            return { name: "", values: [] };
        const values = [];
        for (let r = 0; r < table.rows.length; r++) {
            const value = Number(table.rows[r][index]);
            if (Engine.finite(value))
                values.push(value);
        }
        return { name: table.headers[index], values: values };
    }

    static drawBox(p, width, height, source, columnName) {
        const column = Data.columnValues(source, columnName);
        const left = 52, right = 16, top = 22, bottom = 28;
        const w = width - left - right;
        const h = height - top - bottom;
        if (w <= 1 || h <= 1)
            return;
        if (!column.values.length) {
            p.Font = Document.canvasFont("Cantarell 8");
            p.Color = p.Foreground;
            p.Text(Locale.Text("No numeric column"), left, top + 20);
            return;
        }
        const box = Data.quartiles(column.values);
        let low = box.min, high = box.max;
        if (low === high) {
            low -= 1;
            high += 1;
        }
        const pad = (high - low) * 0.08;
        low -= pad;
        high += pad;
        const yAt = (value) => top + h - (value - low) * h / (high - low);
        const centre = left + w / 2;
        const boxWidth = Math.min(w * 0.5, 120);

        p.Color = p.Dark ? "rgba(255,255,255,0.16)" : "rgba(0,0,0,0.12)";
        p.LineWidth = 1;
        p.LineDash = [2, 3];
        for (let i = 1; i < 4; i++) {
            p.MoveTo(left, top + i * h / 4);
            p.LineTo(left + w, top + i * h / 4);
            p.Stroke();
        }
        p.LineDash = [];

        p.Color = p.Dark ? "#78aeed" : "#3584e4";
        p.LineWidth = 1.5;
        p.Rectangle(centre - boxWidth / 2, yAt(box.q3), boxWidth,
                    yAt(box.q1) - yAt(box.q3));
        p.Stroke();
        p.MoveTo(centre, yAt(box.q1));
        p.LineTo(centre, yAt(box.median));
        p.Stroke();
        p.MoveTo(centre, yAt(box.q3));
        p.LineTo(centre, yAt(box.median));
        p.Stroke();

        p.MoveTo(centre, yAt(box.q1));
        p.LineTo(centre, yAt(box.lowWhisker));
        p.Stroke();
        p.MoveTo(centre, yAt(box.q3));
        p.LineTo(centre, yAt(box.highWhisker));
        p.Stroke();
        p.MoveTo(centre - boxWidth / 4, yAt(box.lowWhisker));
        p.LineTo(centre + boxWidth / 4, yAt(box.lowWhisker));
        p.Stroke();
        p.MoveTo(centre - boxWidth / 4, yAt(box.highWhisker));
        p.LineTo(centre + boxWidth / 4, yAt(box.highWhisker));
        p.Stroke();

        for (let i = 0; i < box.outliers.length; i++) {
            p.Arc(centre, yAt(box.outliers[i]), 3, 0, 360);
            p.Fill();
        }

        p.Color = p.Foreground;
        p.Font = Document.canvasFont("Cantarell 8");
        p.Text(column.name, left, 4);
        p.Text(SolveBlock.formatSolveValue(box.max), 2, top);
        p.Text(SolveBlock.formatSolveValue(box.min), 2, top + h);
        p.Text(SolveBlock.formatSolveValue(box.median), centre + boxWidth / 2 + 6,
               yAt(box.median));
    }

    static summary(source, xName, yName, degree, model) {
        const table = Data.parse(source);
        if (!table.headers.length)
            return Locale.Text("No data");
        const columns = Data.columns(source);
        const lines = [];
        for (let c = 0; c < columns.length; c++) {
            const values = columns[c].values;
            if (!values.length) {
                lines.push(Locale.Text("{0}: no numeric values",
                                       columns[c].name));
                continue;
            }
            let low = values[0], high = values[0];
            for (let i = 1; i < values.length; i++) {
                low = Math.min(low, values[i]);
                high = Math.max(high, values[i]);
            }
            lines.push(Locale.Text(
                "{0}: n = {1}, mean = {2}, sd = {3}, median = {4}, min = {5}, max = {6}",
                columns[c].name, values.length,
                SolveBlock.formatSolveValue(Data.mean(values)),
                SolveBlock.formatSolveValue(Data.deviation(values)),
                SolveBlock.formatSolveValue(Data.median(values)),
                SolveBlock.formatSolveValue(low),
                SolveBlock.formatSolveValue(high)));
        }

        const xNames = String(xName || "").split(",")
            .map((name) => name.trim()).filter((name) => name.length);
        const multipleY = String(yName || "").indexOf(",") >= 0;
        if (multipleY) {
            /* The per-column statistics already describe each series. */
        } else if (xNames.length > 1) {
            const fit = Data.multiple(source, xName, yName);
            if (fit) {
                lines.push(Data.multipleText(fit));
                const diagnostics = Data.diagnosticsText(fit);
                if (diagnostics)
                    lines.push(diagnostics);
            }
        } else {
            const pairs = Data.pairs(source, xName, yName);
            if (pairs.values.length >= 2) {
                if (model && model !== "polynomial") {
                    const fit = Data.nonlinear(pairs, model);
                    if (fit) {
                        lines.push(Data.nonlinearText(fit));
                        const diagnostics = Data.nonlinearDiagnostics(fit);
                        if (diagnostics)
                            lines.push(diagnostics);
                    } else {
                        lines.push(Data.nonlinearProblem(pairs, model));
                    }
                } else {
                    const fit = Data.polynomial(
                        pairs, degree === undefined ? 1 : degree);
                    if (fit) {
                        lines.push(Data.fitText(pairs, fit));
                        const diagnostics = Data.diagnosticsText(fit);
                        if (diagnostics)
                            lines.push(diagnostics);
                    }
                }
            }
        }
        return lines.join("\n");
    }
}

/* A finite decimal as CSVs write them, and the leading zero that makes an
 * identifier text (`001`, `-007`; `0.5` stays a number). */
Data.numberPattern = new Regex(/^[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?$/);
Data.leadingZero = new Regex(/^[-+]?0[0-9]/);
