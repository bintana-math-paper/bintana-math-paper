/*
 * Data -- the cells of a CSV as written, and least squares for the fit
 * functions.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 *
 * `records` is the import's reader: nothing is read into the cells.  The
 * fits -- a polynomial through QR, exponential, power and logistic models by
 * damped Gauss-Newton, a multiple regression -- answer coefficients, r², and
 * through `diagnostics` the covariance the errors and bands come from;
 * `WorkedStatistics.fit` makes them the paper's polyfit, expfit, ….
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

    /* A least-squares polynomial of `degree` in x.  The Vandermonde matrix
     * goes through QR, not the normal equations, so a cubic on a small table
     * does not square the condition number.  Returns null when the points
     * cannot determine even a constant. */
    static polynomial(pairs, degree) {
        const points = Array.isArray(pairs) ? pairs : pairs && pairs.values;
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
        const points = Array.isArray(pairs) ? pairs : pairs && pairs.values;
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
        const points = Array.isArray(pairs) ? pairs : pairs && pairs.values;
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
    /* A fit of `points` by a model the plot names -- "poly" with its
     * degree, "exp", "power", "logistic" -- and `at(x, kind)`, its value
     * at x with, for kind "confidence" or "prediction", the 95% interval:
     * `{ value, low, high }`.  Null, with `problem`, when it does not fit. */
    static modelFit(points, model, degree) {
        if (model === "exp" || model === "power" || model === "logistic") {
            const kind = { exp: "exponential", power: "power", logistic: "logistic" }[model];
            const fit = Data.nonlinear(points, kind);
            if (!fit)
                return { problem: Data.nonlinearProblem(points, kind) };
            return { fit: fit, at: (x, band) => {
                if (band === "confidence" || band === "prediction") {
                    const r = band === "prediction" ? fit.predictionAt(x) : fit.bandAt(x);
                    return r ? { value: r.value, low: r.low, high: r.high } : null;
                }
                const value = fit.predict(x);
                return { value: value, low: value, high: value };
            } };
        }
        const n = Math.max(0, Math.min(5, Math.floor(Number(degree)) || 1));
        if (points.length < n + 1)
            return { problem: Locale.Text("fit: a polynomial of degree {0} needs {1} points", n, n + 1) };
        const fit = Data.polynomial(points, n);
        if (!fit)
            return { problem: Locale.Text("fit: the points do not determine the polynomial") };
        return { fit: fit, at: (x, band) => {
            const row = [1];
            for (let i = 1; i < fit.coefficients.length; i++)
                row.push(row[i - 1] * x);
            if (band === "confidence" || band === "prediction")
                return Data.bandRow(fit, row, band === "prediction");
            const value = Data.evaluate(fit.coefficients, x);
            return { value: value, low: value, high: value };
        } };
    }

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
}
