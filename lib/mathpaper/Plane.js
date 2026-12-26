/*
 * Plane -- the 2D plot of a plane, beside y = f(x): parametric and polar
 * curves, implicit curves and families, regions given by inequalities,
 * and fields with their field lines.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 *
 * No widget: the plot region and the PDF draw through here.  A plot whose
 * lines are all y = f(x) keeps `Plot.drawSeries`; one with any other line
 * is drawn by `Plane.draw`, in a frame with both ranges and, when asked,
 * equal units on the two axes.  Each line is read by its shape:
 *
 *   sin(x)                                    y = f(x), as before
 *   y = x^2 / 4,  x = y^2 - 1                 explicit in x, or in y
 *   (cos(t), sin(2t)), 0 <= t <= 2pi          parametric, arrows the way t runs
 *   r = 1 + cos(θ), 0 <= θ <= 2pi             polar
 *   x^2 + 4y^2 = 4                            implicit
 *   x^2 + 4y^2 = C, C = 1, 2, 4               a family, one curve per value
 *   x^2 + y^2 <= 4, y >= x                    a region, shaded where all hold
 *   field (2y - x, x) through (1, 0), (0, 1)  a direction field, its lines
 *   (x, y), points (x, y)                     two columns of the paper (ranges,
 *                                             vectors): a line through the points
 *                                             with a dot on each, or the dots
 *
 * Every formula but y = f(x) is compiled (`Scene3D.compiled`): plain
 * arithmetic, with the paper's constants; a level set is `Scene3D.levelSet`,
 * as the 3D plot's level curves are.
 */
"use strict";

export class Plane {

    /* ------------------------------------------------------------ reading */

    /* What a line of a plot is: `{ kind, … }`.  `explicit` with `expr` is a
     * y = f(x) for the old sampler; an error is thrown for a line that has
     * the shape of one kind but cannot be read as it. */
    static classify(line) {
        const text = String(line).trim();
        const comma = (t, i) => t[i] === "," ? 1 : 0;
        if (new Regex(/^field\s*\(/).IsMatch(text))
            return Plane.readField(text);
        /* points (x, y): the dots alone */
        const dotsOnly = new Regex(/^points\s*\(/).IsMatch(text);
        if (dotsOnly) {
            const data = Plane.classify(text.slice(text.indexOf("(")));
            if (data.kind !== "data")
                throw new Error("points take two columns: points (x, y)");
            data.line = false;
            return data;
        }
        /* a vector and a range: a parametric curve */
        const vector = Scene3D.vectorAndRanges(text);
        /* (x, y) with no parameter: two columns of the paper, point by point */
        if (vector && vector.comps.length === 2 && !vector.ranges.length &&
            text.trim()[0] === "(")
            return { kind: "data", x: vector.comps[0], y: vector.comps[1], line: true };
        if (vector) {
            if (vector.comps.length !== 2 || vector.ranges.length !== 1)
                throw new Error("a plane curve is (x(t), y(t)), 0 <= t <= 2pi");
            const r = vector.ranges[0];
            return { kind: "parametric", x: vector.comps[0], y: vector.comps[1],
                     variable: r.name, range: [r.lo, r.hi], down: r.down };
        }
        const parts = Scene3D.splitTop(text, comma).map((p) => p.trim());
        /* r = f(θ), a <= θ <= b */
        const polar = new Regex(/^r\s*=(.*)$/).Match(parts[0]);
        if (polar && parts.length === 2) {
            const r = Scene3D.rangeOf(parts[1]);
            return { kind: "polar", r: polar.Group(1).trim(), variable: r.name,
                     range: [r.lo, r.hi], down: r.down };
        }
        if (new Regex(/[<>≤≥]/).IsMatch(text))
            return { kind: "region", constraints: Scene3D.bodyConstraints(text) };
        const equation = Plane.sides(parts[0]);
        if (equation) {
            /* a family: the equation, then "C = 1, 2, 4" */
            if (parts.length > 1) {
                const family = new Regex(/^([A-Za-z]\w*)\s*=(.*)$/).Match(parts[1]);
                if (!family)
                    throw new Error("a family is F(x, y) = C, C = 1, 2, 4");
                const values = [family.Group(2).trim()].concat(parts.slice(2));
                return { kind: "implicit", lhs: equation.lhs, rhs: equation.rhs,
                         family: family.Group(1), values: values };
            }
            const uses = (side, name) => Engine.namesIn(side).indexOf(name) >= 0;
            if (equation.lhs === "y" && !uses(equation.rhs, "y"))
                return { kind: "graph", of: "x", expr: equation.rhs };
            if (equation.lhs === "x" && !uses(equation.rhs, "x"))
                return { kind: "graph", of: "y", expr: equation.rhs };
            return { kind: "implicit", lhs: equation.lhs, rhs: equation.rhs };
        }
        return { kind: "explicit", expr: text };
    }

    /* What a curve kept as pieces is (`Plot.curveValue`): the same item
     * `classify` reads off a line, or an error saying what is missing. */
    static item(c) {
        const need = (ok, message) => {
            if (!ok)
                throw new Error(message);
        };
        const range = (r, name) => {
            need(r && r.length === 2 && r[0] && r[1],
                 "the range of " + name + " goes from one value to another");
            /* run from the first end; downwards when it is the larger */
            let down = false;
            try {
                down = Plane.number(r[0]) > Plane.number(r[1]);
            } catch (error) {
                down = false;
            }
            return { range: down ? [r[1], r[0]] : r.slice(), down: down };
        };
        switch (c ? c.kind : "") {
        case "function":
            need(c.f, "a function is y = f(x)");
            return c.of === "y" ? { kind: "graph", of: "y", expr: c.f }
                                : { kind: "explicit", expr: c.f };
        case "parametric": {
            need(c.x && c.y, "a plane curve is (x(t), y(t)) with t from one value to another");
            const r = range(c.range, c.variable || "t");
            return { kind: "parametric", x: c.x, y: c.y, variable: c.variable || "t",
                     range: r.range, down: r.down };
        }
        case "polar": {
            need(c.r, "a polar curve is r = f(θ)");
            const r = range(c.range, c.variable || "θ");
            return { kind: "polar", r: c.r, variable: c.variable || "θ",
                     range: r.range, down: r.down };
        }
        case "implicit":
        case "family": {
            const equation = Plane.sides(c.equation || "");
            need(equation, "an implicit curve is an equation F(x, y) = G(x, y)");
            if (c.kind === "implicit")
                return { kind: "implicit", lhs: equation.lhs, rhs: equation.rhs };
            need((c.values || []).length, "a family is F(x, y) = C with the values of C");
            return { kind: "implicit", lhs: equation.lhs, rhs: equation.rhs,
                     family: c.parameter || "C", values: c.values.slice() };
        }
        case "region":
            need((c.conditions || []).length, "a region is a list of inequalities");
            return { kind: "region",
                     constraints: Scene3D.bodyConstraints(c.conditions.join(", ")) };
        case "field":
            need(c.p && c.q, "a field is field (P(x, y), Q(x, y))");
            need((c.through || []).every((q) => q.length === 2 && q[0] && q[1]),
                 "a field's lines go through points (x0, y0)");
            return { kind: "field", p: c.p, q: c.q, seeds: (c.through || []).map((q) => q.slice()) };
        case "points":
            need(c.x && c.y, "points are two vectors of the paper, (x, y)");
            return { kind: "data", x: c.x, y: c.y, line: c.joined !== false };
        case "fit":
            need(c.x && c.y, "a fit is of two vectors of the paper, (x, y)");
            return { kind: "fit", x: c.x, y: c.y, model: c.model || "poly",
                     degree: c.degree === undefined ? 1 : c.degree, band: c.band || "" };
        case "errorbars":
            need(c.x && c.y && c.dy, "error bars are two vectors and the error of y, a vector or a number");
            return { kind: "errorbars", x: c.x, y: c.y, dy: c.dy, dx: c.dx || "" };
        case "histogram":
            need(c.data, "a histogram is of a vector of the paper");
            return { kind: "histogram", data: c.data, bins: c.bins || 0 };
        case "box":
            need(c.data, "a box plot is of a vector of the paper");
            return { kind: "box", data: c.data, at: c.at || "" };
        case "bar":
            need(c.data, "a bar chart is of a vector of the paper");
            return { kind: "bar", data: c.data,
                     labels: Array.isArray(c.labels) ? c.labels.slice() : [],
                     horizontal: c.horizontal === true };
        case "pie":
            need(c.data, "a pie chart is of a vector of the paper");
            return { kind: "pie", data: c.data,
                     labels: Array.isArray(c.labels) ? c.labels.slice() : [],
                     hole: Number(c.hole) > 0 ? Number(c.hole) : 0 };
        default:
            throw new Error("not a kind of curve");
        }
    }

    /* "lhs = rhs" at one "=" outside every bracket (not := <= >= ==), or
     * null. */
    static sides(text) {
        let depth = 0, at = -1;
        for (let i = 0; i < text.length; i++) {
            const c = text[i];
            if (c === "(" || c === "[") depth++;
            else if (c === ")" || c === "]") depth--;
            else if (c === "=" && depth === 0) {
                const before = text[i - 1], after = text[i + 1];
                if (before === ":" || before === "<" || before === ">" || before === "=" ||
                    before === "!" || after === "=")
                    continue;
                if (at >= 0)
                    return null;
                at = i;
            }
        }
        if (at <= 0 || at === text.length - 1)
            return null;
        return { lhs: text.slice(0, at).trim(), rhs: text.slice(at + 1).trim() };
    }

    /* "field (P, Q)" and optionally "through (x0, y0), (x1, y1)". */
    static readField(text) {
        const rest = text.slice(text.indexOf("("));
        const through = rest.indexOf("through");
        const head = (through >= 0 ? rest.slice(0, through) : rest).trim();
        const comma = (t, i) => t[i] === "," ? 1 : 0;
        if (head[0] !== "(" || head[head.length - 1] !== ")")
            throw new Error("a field is field (P(x, y), Q(x, y))");
        const comps = Scene3D.splitTop(head.slice(1, -1), comma).map((c) => c.trim());
        if (comps.length !== 2 || !comps[0] || !comps[1])
            throw new Error("a field is field (P(x, y), Q(x, y))");
        const seeds = [];
        if (through >= 0) {
            const list = rest.slice(through + 7).trim();
            let depth = 0, from = -1;
            for (let i = 0; i < list.length; i++) {
                if (list[i] === "(") {
                    if (depth === 0)
                        from = i + 1;
                    depth++;
                } else if (list[i] === ")") {
                    depth--;
                    if (depth === 0 && from >= 0) {
                        seeds.push(Scene3D.splitTop(list.slice(from, i), comma).map((c) => c.trim()));
                        from = -1;
                    }
                }
            }
            if (!seeds.length || seeds.some((s) => s.length !== 2))
                throw new Error("a field's lines go through points: field (P, Q) through (1, 0), (0, 1)");
        }
        return { kind: "field", p: comps[0], q: comps[1], seeds: seeds };
    }

    /* A compiled function of x and y, or of one parameter in the place of
     * x; null when it is not plain arithmetic. */
    static compile(expr, variable) {
        if (!variable || variable === "x")
            return Scene3D.compiled(expr);
        /* by the tree, so θ or φ is renamed as t is */
        let source;
        try {
            const node = MathAst.parse(String(expr));
            const rename = (n) => {
                if (!n || typeof n !== "object")
                    return;
                if (n.type === "sym" && n.name === variable)
                    n.name = "x";
                for (const key of ["value", "arg", "sub", "left", "right"])
                    rename(n[key]);
                for (const list of [n.args, ...(n.rows || [])])
                    if (list)
                        list.forEach(rename);
            };
            rename(node);
            source = MathAst.source(node);
        } catch (error) {
            source = Engine.substitute(expr, Plane.renamed(variable, "x"), "");
        }
        return Scene3D.compiled(source);
    }

    /* `n + 1` grid positions along one axis: evenly in log10 when the axis
     * is logarithmic, evenly in the value otherwise. */
    static axisSamples(lo, hi, n, log) {
        const out = [];
        if (log) {
            const a = Math.log10(lo), b = Math.log10(hi);
            for (let i = 0; i <= n; i++)
                out.push(Math.pow(10, a + (b - a) * i / n));
        } else {
            for (let i = 0; i <= n; i++)
                out.push(lo + (hi - lo) * i / n);
        }
        return out;
    }

    /* A round step for about six marks over a span: 1, 2 or 5 times a power
     * of ten. */
    static step(span) {
        const raw = span / 6, power = Math.pow(10, Math.floor(Math.log10(raw)));
        const m = raw / power;
        return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * power;
    }

    static renamed(from, to) {
        const map = {};
        map[from] = to;
        return map;
    }

    /* A number written as a formula (2pi, sqrt(3)). */
    static number(expr) {
        const f = Scene3D.compiled(String(expr));
        const v = f ? f(0, 0, 0) : null;
        if (!Number.isFinite(v))
            throw new Error("not a number: " + expr);
        return v;
    }

    static plain() {
        return new Error("this kind of line is written in plain arithmetic " +
                         "(no units or functions the paper defines)");
    }

    /* ----------------------------------------------------------- geometry */

    /* Each item's drawing in plane coordinates, inside the box: `lines`
     * (polylines, a dash, arrows along), `fills` (polygons) and `arrows`
     * (a field's), and its y values, for an automatic y range. */
    static geometry(item, box, engine, variable, options) {
        options = options || {};
        const xlog = options.xlog === true, ylog = options.ylog === true;
        const out = { lines: [], fills: [], arrows: [], ys: [] };
        const n = Plane.samples;
        if (item.kind === "explicit" || item.kind === "graph") {
            const of = item.kind === "graph" ? item.of : (variable || "x");
            const lo = of === "y" ? box.y[0] : box.x[0], hi = of === "y" ? box.y[1] : box.x[1];
            const axisLog = of === "y" ? ylog : xlog;
            const f = Plane.compile(item.expr, of === "y" ? "y" : of);
            const xs = Plane.axisSamples(lo, hi, n, axisLog);
            let values;
            if (f) {
                values = [];
                for (let i = 0; i <= n; i++) {
                    const s = xs[i];
                    const v = of === "y" ? f(0, s, 0) : f(s, 0, 0);
                    values.push(Number.isFinite(v) ? v : null);
                }
            } else if (engine) {
                values = engine.sample(item.expr, lo, hi, n + 1, of, axisLog);
            } else {
                throw Plane.plain();
            }
            const points = values.map((v, i) => {
                const s = xs[i];
                return v === null ? null : of === "y" ? [v, s] : [s, v];
            });
            for (const v of values)
                if (v !== null && of !== "y")
                    out.ys.push(v);
            out.lines.push({ points: points });
            return out;
        }
        if (item.kind === "parametric" || item.kind === "polar") {
            const t0 = Plane.number(item.range[0]), t1 = Plane.number(item.range[1]);
            if (!(t1 > t0))
                throw new Error("a parameter runs from the smaller value to the larger");
            const fns = item.kind === "polar"
                ? [Plane.compile(item.r, item.variable)]
                : [Plane.compile(item.x, item.variable), Plane.compile(item.y, item.variable)];
            if (fns.some((f) => !f))
                throw Plane.plain();
            const points = [];
            for (let k = 0; k <= 2 * n; k++) {
                const t = item.down ? t1 - (t1 - t0) * k / (2 * n) : t0 + (t1 - t0) * k / (2 * n);
                let x, y;
                if (item.kind === "polar") {
                    const r = fns[0](t, 0, 0);
                    x = r * Math.cos(t);
                    y = r * Math.sin(t);
                } else {
                    x = fns[0](t, 0, 0);
                    y = fns[1](t, 0, 0);
                }
                const ok = Number.isFinite(x) && Number.isFinite(y);
                points.push(ok ? [x, y] : null);
                if (ok)
                    out.ys.push(y);
            }
            out.lines.push({ points: points, arrows: true });
            return out;
        }
        if (item.kind === "implicit") {
            const values = item.family ? item.values : [null];
            const lx = xlog ? Math.log10(box.x[0]) : box.x[0];
            const hx = xlog ? Math.log10(box.x[1]) : box.x[1];
            const ly = ylog ? Math.log10(box.y[0]) : box.y[0];
            const hy = ylog ? Math.log10(box.y[1]) : box.y[1];
            const bx = xlog ? [lx, hx] : box.x, by = ylog ? [ly, hy] : box.y;
            const unt = (p) => [xlog ? Math.pow(10, p[0]) : p[0],
                                ylog ? Math.pow(10, p[1]) : p[1]];
            for (const value of values) {
                let lhs = item.lhs, rhs = item.rhs;
                if (value !== null) {
                    const sub = Plane.renamed(item.family, "(" + value + ")");
                    lhs = Engine.substitute(lhs, sub, "");
                    rhs = Engine.substitute(rhs, sub, "");
                }
                const base = Scene3D.compiled("(" + lhs + ") - (" + rhs + ")");
                if (!base)
                    throw Plane.plain();
                const F = (xlog || ylog)
                    ? (u, v) => base(xlog ? Math.pow(10, u) : u,
                                     ylog ? Math.pow(10, v) : v, 0)
                    : base;
                const chains = Scene3D.levelSet((x, y) => F(x, y, 0), bx, by, Plane.cells);
                for (const chain of chains) {
                    const points = (chain.closed ? chain.points.concat([chain.points[0]])
                                                 : chain.points).map(unt);
                    out.lines.push({ points: points, value: value });
                }
            }
            return out;
        }
        if (item.kind === "data") {
            /* the paper's values: the window's engine has them; a worker
             * hands the plot back to the window */
            if (!engine || typeof engine.columnPoints !== "function") {
                Compiled.unresolved = true;
                return out;
            }
            const points = engine.columnPoints(item.x, item.y);
            for (const q of points)
                if (q)
                    out.ys.push(q[1]);
            out.lines.push({ points: item.line ? points : [], dots: points });
            return out;
        }
        if (item.kind === "fit" || item.kind === "errorbars") {
            if (!engine || typeof engine.columnPoints !== "function") {
                Compiled.unresolved = true;
                return out;
            }
            const points = engine.columnPoints(item.x, item.y).filter((q) => q)
                                 .map((q) => ({ x: q[0], y: q[1] }));
            return item.kind === "fit" ? Plane.fitCurve(item, points, box, out, options)
                                       : Plane.errorBars(item, points, engine, out);
        }
        if (item.kind === "histogram" || item.kind === "box") {
            if (!engine || typeof engine.columnValues !== "function") {
                Compiled.unresolved = true;
                return out;
            }
            const values = engine.columnValues(item.data);
            if (!values.length)
                throw new Error(Locale.Text("{0} has no numbers", item.data));
            if (item.kind === "histogram")
                return Plane.histogram(values, item.bins, out, item.span);
            let at = 1;
            if (item.at) {
                at = Numeric.approximate(MathAst.parse(item.at), { names: engine.names });
                if (!Number.isFinite(at))
                    throw new Error(Locale.Text("a box plot stands at a number, not {0}", item.at));
            }
            return Plane.boxPlot(values, at, 0.04 * (box.x[1] - box.x[0]), out);
        }
        if (item.kind === "region")
            return Plane.region(item, box, out, options);
        if (item.kind === "field") {
            if (xlog || ylog)
                throw new Error(Locale.Text("a field needs linear axes"));
            return Plane.field(item, box, out);
        }
        return out;
    }

    /* Histograms in one plot share their bins, so their bars stand on the
     * same edges: from the least value of them all to the greatest, as
     * many bins as the first that asks for a number (Sturges' for the
     * largest otherwise). */
    static shareBins(items, engine) {
        const histograms = items.filter((item) => item && item.kind === "histogram");
        if (histograms.length < 2 || !engine || typeof engine.columnValues !== "function")
            return;
        let lo = Infinity, hi = -Infinity, n = 0;
        try {
            for (const item of histograms) {
                const values = engine.columnValues(item.data);
                for (const v of values) {
                    lo = Math.min(lo, v);
                    hi = Math.max(hi, v);
                }
                n = Math.max(n, values.length);
            }
        } catch (error) {
            return;   /* each reports its own when drawn */
        }
        if (!(hi >= lo))
            return;
        const asked = histograms.find((item) => item.bins >= 1);
        const bins = asked ? asked.bins : Math.ceil(Math.log2(n)) + 1;
        for (const item of histograms) {
            item.span = [lo, hi];
            item.bins = bins;
        }
    }

    /* A fit drawn across the plot: the fitted curve, and the 95% band asked
     * for shaded around it (both: the prediction band, the confidence band
     * inside it).  The points are the fit's, not drawn here. */
    static fitCurve(item, points, box, out, options) {
        options = options || {};
        const model = Data.modelFit(points, item.model, item.degree);
        if (!model.fit)
            throw new Error(model.problem);
        const n = Plane.samples;
        const xs = Plane.axisSamples(box.x[0], box.x[1], n,
                                     options.xlog === true);
        const bands = item.band === "both" ? ["prediction", "confidence"]
                    : item.band ? [item.band] : [];
        for (const kind of bands) {
            const upper = [], lower = [];
            for (const x of xs) {
                const r = model.at(x, kind);
                if (!r || !Number.isFinite(r.low) || !Number.isFinite(r.high))
                    continue;
                upper.push([x, r.high]);
                lower.push([x, r.low]);
                out.ys.push(r.low, r.high);
            }
            if (upper.length > 1) {
                out.fills.push(upper.concat(lower.reverse()));
                out.lines.push({ points: upper, dash: true, thin: true });
                out.lines.push({ points: lower.slice().reverse(), dash: true, thin: true });
            }
        }
        const line = xs.map((x) => {
            const r = model.at(x, "");
            if (!r || !Number.isFinite(r.value))
                return null;
            out.ys.push(r.value);
            return [x, r.value];
        });
        out.lines.push({ points: line });
        return out;
    }

    /* Points with their error: a bar ± dy (a vector of the paper, or one
     * number for all) and, with dx, one across; a cap at each end. */
    static errorBars(item, points, engine, out) {
        const spread = (text) => {
            if (!text)
                return null;
            try {
                const values = engine.columnValues(text);
                if (values.length === points.length)
                    return values;
            } catch (error) {
                /* one number for every point */
            }
            const one = Numeric.approximate(MathAst.parse(text), { names: engine.names });
            if (!Number.isFinite(one))
                throw new Error(Locale.Text("{0} is neither a vector as long as the points nor a number", text));
            return points.map(() => one);
        };
        const dy = spread(item.dy), dx = spread(item.dx);
        const dots = [];
        points.forEach((q, i) => {
            const ey = Math.abs(dy[i]);
            out.lines.push({ points: [[q.x, q.y - ey], [q.x, q.y + ey]], capY: true });
            out.ys.push(q.y - ey, q.y + ey);
            if (dx) {
                const ex = Math.abs(dx[i]);
                out.lines.push({ points: [[q.x - ex, q.y], [q.x + ex, q.y]], capX: true });
            }
            dots.push([q.x, q.y]);
        });
        out.lines.push({ points: [], dots: dots });
        return out;
    }

    /* The bins of a histogram: `bins` of them from the least value to the
     * greatest, or across `span` (Sturges' ⌈log₂ n⌉ + 1 when 0), each value
     * in one, the last bin closed.  `{ edges, counts }`. */
    static bins(values, bins, span) {
        const n = values.length;
        let k = Math.floor(Number(bins));
        if (!(k >= 1))
            k = Math.ceil(Math.log2(n)) + 1;
        let lo = span ? span[0] : Math.min(...values), hi = span ? span[1] : Math.max(...values);
        if (!(hi > lo)) {
            lo -= 0.5;
            hi += 0.5;
        }
        const step = (hi - lo) / k;
        const edges = [], counts = [];
        for (let i = 0; i <= k; i++)
            edges.push(lo + step * i);
        for (let i = 0; i < k; i++)
            counts.push(0);
        for (const v of values)
            counts[Math.max(0, Math.min(k - 1, Math.floor((v - lo) / step)))]++;
        return { edges: edges, counts: counts };
    }

    static histogram(values, bins, out, span) {
        const { edges, counts } = Plane.bins(values, bins, span);
        out.ys.push(0);
        for (let i = 0; i < counts.length; i++) {
            const a = edges[i], b = edges[i + 1], c = counts[i];
            out.ys.push(c);
            if (!c)
                continue;
            out.fills.push([[a, 0], [b, 0], [b, c], [a, c]]);
            out.lines.push({ points: [[a, 0], [a, c], [b, c], [b, 0]] });
        }
        return out;
    }

    /* Tukey's numbers of a column: the median, the quartiles as medians of
     * the halves, the whiskers at the furthest values within 1.5 IQR, and
     * the values past them. */
    static quartiles(values) {
        const sorted = values.slice().sort((a, b) => a - b);
        const median = (a) => a.length % 2 ? a[(a.length - 1) / 2]
                                           : (a[a.length / 2 - 1] + a[a.length / 2]) / 2;
        const n = sorted.length, half = Math.floor(n / 2);
        const q1 = n > 1 ? median(sorted.slice(0, half)) : sorted[0];
        const q3 = n > 1 ? median(sorted.slice(n - half)) : sorted[0];
        const iqr = q3 - q1;
        const inside = sorted.filter((v) => v >= q1 - 1.5 * iqr && v <= q3 + 1.5 * iqr);
        return { median: median(sorted), q1: q1, q3: q3,
                 low: inside[0], high: inside[inside.length - 1],
                 outliers: sorted.filter((v) => v < q1 - 1.5 * iqr || v > q3 + 1.5 * iqr) };
    }

    static boxPlot(values, at, half, out) {
        const q = Plane.quartiles(values);
        const a = at - half, b = at + half;
        out.fills.push([[a, q.q1], [b, q.q1], [b, q.q3], [a, q.q3]]);
        out.lines.push({ points: [[a, q.q1], [b, q.q1], [b, q.q3], [a, q.q3], [a, q.q1]] });
        out.lines.push({ points: [[a, q.median], [b, q.median]] });
        out.lines.push({ points: [[at, q.q3], [at, q.high], null, [at - half / 2, q.high], [at + half / 2, q.high]] });
        out.lines.push({ points: [[at, q.q1], [at, q.low], null, [at - half / 2, q.low], [at + half / 2, q.low]] });
        if (q.outliers.length)
            out.lines.push({ points: [], dots: q.outliers.map((v) => [at, v]) });
        out.ys.push(q.low, q.high, ...q.outliers);
        return out;
    }

    /* Where every inequality holds: each cell of a grid trimmed to g <= 0
     * for each (linearly, as a 3D body's piece), and each edge, g = 0 where
     * the others hold, dashed when strict. */
    static region(item, box, out, options) {
        options = options || {};
        const xlog = options.xlog === true, ylog = options.ylog === true;
        const gs = item.constraints.map((c) => Scene3D.compiled("(" + c.lhs + ") - (" + c.rhs + ")"));
        if (gs.some((g) => !g))
            throw Plane.plain();
        const n = Plane.regionCells;
        const xs = Plane.axisSamples(box.x[0], box.x[1], n, xlog);
        const ys = Plane.axisSamples(box.y[0], box.y[1], n, ylog);
        const grids = gs.map((g) => xs.map((x) => ys.map((y) => {
            const v = g(x, y, 0);
            return Number.isFinite(v) ? v : NaN;
        })));
        const cut = (poly, g) => {
            const v = poly.map((q) => g(q[0], q[1], 0));
            const kept = [];
            for (let i = 0; i < poly.length; i++) {
                const j = (i + 1) % poly.length;
                const a = poly[i], b = poly[j], va = v[i], vb = v[j];
                if (va <= 0)
                    kept.push(a);
                if ((va <= 0) !== (vb <= 0) && Number.isFinite(va) && Number.isFinite(vb)) {
                    const t = va / (va - vb);
                    kept.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
                }
            }
            return kept.length >= 3 ? kept : null;
        };
        for (let i = 0; i < n; i++)
            for (let j = 0; j < n; j++) {
                let poly = [[xs[i], ys[j]], [xs[i + 1], ys[j]], [xs[i + 1], ys[j + 1]], [xs[i], ys[j + 1]]];
                for (let k = 0; k < gs.length && poly; k++) {
                    const g = grids[k];
                    const c = [g[i][j], g[i + 1][j], g[i + 1][j + 1], g[i][j + 1]];
                    if (c.some((v) => Number.isNaN(v))) {
                        poly = null;
                        break;
                    }
                    if (c.every((v) => v <= 0))
                        continue;
                    poly = c.every((v) => v > 0) ? null : cut(poly, gs[k]);
                }
                if (poly)
                    out.fills.push(poly);
            }
        const span = Math.max(box.x[1] - box.x[0], box.y[1] - box.y[0]);
        gs.forEach((g, k) => {
            const others = gs.filter((h, m) => m !== k);
            const inside = (q) => others.every((h) => {
                const v = h(q[0], q[1], 0);
                return Number.isFinite(v) && v <= 1e-9 * span;
            });
            const bx = xlog ? [Math.log10(box.x[0]), Math.log10(box.x[1])] : box.x;
            const by = ylog ? [Math.log10(box.y[0]), Math.log10(box.y[1])] : box.y;
            const f = (xlog || ylog)
                    ? (u, v) => g(xlog ? Math.pow(10, u) : u,
                                  ylog ? Math.pow(10, v) : v, 0)
                    : g;
            for (const chain of Scene3D.levelSet((x, y) => f(x, y, 0), bx, by, Plane.cells)) {
                const raw = chain.closed ? chain.points.concat([chain.points[0]]) : chain.points;
                const points = (xlog || ylog)
                    ? raw.map((p) => [xlog ? Math.pow(10, p[0]) : p[0],
                                      ylog ? Math.pow(10, p[1]) : p[1]])
                    : raw;
                let run = [];
                for (const q of points) {
                    if (inside(q)) {
                        run.push(q);
                    } else {
                        if (run.length >= 2)
                            out.lines.push({ points: run, dash: item.constraints[k].strict });
                        run = [];
                    }
                }
                if (run.length >= 2)
                    out.lines.push({ points: run, dash: item.constraints[k].strict });
            }
        });
        return out;
    }

    /* A direction field: an arrow of a fixed length at each point of a grid,
     * the way (P, Q) points; and the field line through each seed, both
     * ways, by Runge-Kutta on the unit field, arrows the way it runs. */
    static field(item, box, out) {
        const P = Scene3D.compiled(item.p), Q = Scene3D.compiled(item.q);
        if (!P || !Q)
            throw Plane.plain();
        const dir = (x, y) => {
            const p = P(x, y, 0), q = Q(x, y, 0);
            const len = Math.hypot(p, q);
            return Number.isFinite(len) && len > 1e-12 ? [p / len, q / len] : null;
        };
        const nx = Plane.fieldArrows, ny = Plane.fieldArrows;
        const dx = (box.x[1] - box.x[0]) / nx, dy = (box.y[1] - box.y[0]) / ny;
        for (let i = 0; i < nx; i++)
            for (let j = 0; j < ny; j++) {
                const x = box.x[0] + (i + 0.5) * dx, y = box.y[0] + (j + 0.5) * dy;
                const d = dir(x, y);
                if (d)
                    out.arrows.push({ at: [x, y], d: d });
            }
        const span = Math.max(box.x[1] - box.x[0], box.y[1] - box.y[0]);
        const h = span / 300;
        const inBox = (q) => q[0] >= box.x[0] && q[0] <= box.x[1] && q[1] >= box.y[0] && q[1] <= box.y[1];
        const step = (q, sign) => {
            const k1 = dir(q[0], q[1]);
            if (!k1) return null;
            const k2 = dir(q[0] + sign * h / 2 * k1[0], q[1] + sign * h / 2 * k1[1]);
            if (!k2) return null;
            const k3 = dir(q[0] + sign * h / 2 * k2[0], q[1] + sign * h / 2 * k2[1]);
            if (!k3) return null;
            const k4 = dir(q[0] + sign * h * k3[0], q[1] + sign * h * k3[1]);
            if (!k4) return null;
            return [q[0] + sign * h / 6 * (k1[0] + 2 * k2[0] + 2 * k3[0] + k4[0]),
                    q[1] + sign * h / 6 * (k1[1] + 2 * k2[1] + 2 * k3[1] + k4[1])];
        };
        for (const seed of item.seeds) {
            const start = [Plane.number(seed[0]), Plane.number(seed[1])];
            const half = (sign) => {
                const pts = [];
                let q = start;
                for (let k = 0; k < Plane.fieldSteps; k++) {
                    const next = step(q, sign);
                    if (!next || !inBox(next))
                        break;
                    /* back where it began: a closed field line */
                    if (k > 20 && Math.hypot(next[0] - start[0], next[1] - start[1]) < h / 2)
                        break;
                    pts.push(next);
                    q = next;
                }
                return pts;
            };
            const back = half(-1).reverse(), ahead = half(1);
            out.lines.push({ points: back.concat([start], ahead), arrows: true, seed: start });
        }
        return out;
    }

    /* ------------------------------------------------------------ drawing */

    /* Whether a plot's curves need the plane rather than y = f(x) samples. */
    static needed(curves) {
        return curves.some((c) => !(c.kind === "function" && c.of !== "y"));
    }

    /* What a plot is in plane coordinates, before any painter: the frame
     * (`left`, `top`, `w`, `h`), both ranges in `box` (y given, or from the
     * curves, or the x range; equal units when asked), each line's geometry
     * or null, and the errors, those of reading the curves first.  Plain
     * data, so a worker can trace it (`Plane.work`); null when the frame has
     * no room. */
    static layout(width, height, engine, curves, xmin, xmax, xlabel, ylabel, options) {
        options = options || {};
        const xlog = options.xlog === true, ylog = options.ylog === true;
        const left = ylabel ? 62 : 46, right = 12, top = 18;
        const bottom = xlabel ? 36 : 24;
        const w = width - left - right, h = height - top - bottom;
        if (w <= 1 || h <= 1)
            return null;
        /* the x range from the data, when asked and there is data */
        if (options.xauto) {
            const range = Plane.dataXRange(curves, engine, xlog);
            if (range) {
                xmin = range[0];
                xmax = range[1];
            }
        }
        const items = [], errors = [];
        if (xlog && (!(xmin > 0) || !(xmax > 0))) {
            return { left: left, top: top, w: w, h: h,
                     box: { x: [1, 10], y: [1, 10] },
                     geometry: curves.map(() => null),
                     errors: [Locale.Text("a log x axis needs positive data")] };
        }
        const box = { x: [xmin, xmax], y: [options.ymin, options.ymax] };
        const fixedY = Engine.finite(options.ymin) && Engine.finite(options.ymax) && options.ymax > options.ymin;
        if (ylog && fixedY && (!(options.ymin > 0) || !(options.ymax > 0)))
            errors.push(Locale.Text("a log y axis needs positive bounds"));
        for (const curve of curves) {
            try {
                items.push(Plane.item(curve));
            } catch (error) {
                items.push(null);
                errors.push(Engine.message(error));
            }
        }
        Plane.shareBins(items, engine);
        if (!fixedY) {
            const probe = { x: box.x, y: [xmin, xmax] };
            /* a curve's samples may spike, so 2% is left off each end; the
             * values of data (points, bars, boxes) are all inside */
            const ys = [], data = [];
            for (const item of items)
                if (item && (item.kind === "explicit" || (item.kind === "graph" && item.of === "x") ||
                             item.kind === "parametric" || item.kind === "polar" ||
                             item.kind === "data" || item.kind === "histogram" || item.kind === "box" ||
                             item.kind === "fit" || item.kind === "errorbars"))
                    try {
                        const into = item.kind === "data" || item.kind === "histogram" || item.kind === "box" ||
                                     item.kind === "errorbars" ? data : ys;
                        for (const v of Plane.geometry(item, probe, engine, options.variable, options).ys)
                            if (v !== null && Number.isFinite(v) && (!ylog || v > 0))
                                into.push(v);
                    } catch (error) {
                        /* reported when drawn */
                    }
            if (ylog) {
                if (!ys.length && !data.length) {
                    errors.push(Plot.logEmpty());
                    box.y = [1, 10];
                } else {
                    ys.sort((a, b) => a - b);
                    let lo = ys.length ? ys[Math.floor(0.02 * (ys.length - 1))] : Infinity;
                    let hi = ys.length ? ys[Math.ceil(0.98 * (ys.length - 1))] : -Infinity;
                    for (const v of data) {
                        lo = Math.min(lo, v);
                        hi = Math.max(hi, v);
                    }
                    if (!(lo > 0) || !(hi >= lo)) {
                        lo = 1;
                        hi = 10;
                    }
                    const a = Math.floor(Math.log10(lo) + 1e-12);
                    const b = Math.ceil(Math.log10(hi) - 1e-12);
                    box.y = [Math.pow(10, a), Math.pow(10, b)];
                    if (!(box.y[1] > box.y[0]))
                        box.y[1] = box.y[0] * 10;
                }
            } else {
                ys.sort((a, b) => a - b);
                let lo = ys.length ? ys[Math.floor(0.02 * (ys.length - 1))] : data.length ? Infinity : xmin;
                let hi = ys.length ? ys[Math.ceil(0.98 * (ys.length - 1))] : data.length ? -Infinity : xmax;
                for (const v of data) {
                    lo = Math.min(lo, v);
                    hi = Math.max(hi, v);
                }
                if (!(hi > lo)) {
                    lo -= 1;
                    hi += 1;
                }
                const pad = 0.06 * (hi - lo);
                box.y = [lo - pad, hi + pad];
            }
        }
        /* equal units: the shorter span grows about its middle */
        if (options.equal && !xlog && !ylog) {
            const sx = (box.x[1] - box.x[0]) / w, sy = (box.y[1] - box.y[0]) / h;
            if (sx > sy) {
                const mid = (box.y[0] + box.y[1]) / 2, half = sx * h / 2;
                box.y = [mid - half, mid + half];
            } else {
                const mid = (box.x[0] + box.x[1]) / 2, half = sy * w / 2;
                box.x = [mid - half, mid + half];
            }
        }
        const geometry = items.map((item) => {
            if (!item)
                return null;
            try {
                return Plane.geometry(item, box, engine, options.variable, options);
            } catch (error) {
                errors.push(Engine.message(error));
                return null;
            }
        });
        return { left: left, top: top, w: w, h: h, box: box,
                 geometry: geometry, errors: errors };
    }

    /* The x range of a plot's data -- its points, bars, fits, histograms
     * and boxes -- with 5% on each side, or null when it has none or the
     * paper's values are not there (a worker). */
    static dataXRange(curves, engine, log) {
        if (!engine || typeof engine.columnValues !== "function")
            return null;
        let lo = Infinity, hi = -Infinity;
        const take = (v) => {
            if (Number.isFinite(v) && (!log || v > 0)) {
                lo = Math.min(lo, v);
                hi = Math.max(hi, v);
            }
        };
        for (const c of curves) {
            try {
                if (c.kind === "points" || c.kind === "errorbars" || c.kind === "fit")
                    engine.columnValues(c.x).forEach(take);
                else if (c.kind === "histogram")
                    engine.columnValues(c.data).forEach(take);
                else if (c.kind === "box") {
                    const at = c.at ? Numeric.approximate(MathAst.parse(c.at), { names: engine.names }) : 1;
                    take(at - 0.5);
                    take(at + 0.5);
                }
            } catch (error) {
                /* the curve reports it when drawn */
            }
        }
        if (!(hi >= lo))
            return null;
        if (log) {
            const factor = hi > lo ? Math.pow(hi / lo, 0.05) : 1.25;
            return [lo / factor, hi * factor];
        }
        const pad = hi > lo ? 0.05 * (hi - lo) : 1;
        return [lo - pad, hi + pad];
    }

    /* Everything `layout` reads, as the key it is remembered by. */
    static layoutKey(width, height, engine, curves, xmin, xmax, xlabel, ylabel, options) {
        options = options || {};
        return ["plane", width, height, !!engine, curves.map((c) => Plot.curveShape(c)), xmin, xmax,
                !!xlabel, !!ylabel, options.ymin, options.ymax,
                !!options.equal, options.variable || "", !!options.xauto,
                !!options.xlog, !!options.ylog];
    }

    /* The plot: the frame, every line in its colour, the labels and the
     * legend.  An implicit curve, a region or a field is thousands of values,
     * so the layout is the pass's (`Engine.remember`); on the sheet,
     * `Plane.defer` may hand it to a worker, and the frame says so until the
     * answer is drawn. */
    static draw(p, width, height, engine, curves, xmin, xmax, names, xlabel, ylabel, options) {
        options = options || {};
        const key = Plane.layoutKey(width, height, engine, curves, xmin, xmax,
                                    xlabel, ylabel, options);
        const labelFont = options.labelFont || "Cantarell 8";
        const labelColor = options.labelColor || p.Foreground;
        let layout;
        if (Plane.defer && !Engine.remembers(key) &&
            Plane.defer(key, () => Plane.request(width, height, curves, xmin, xmax,
                                                 xlabel, ylabel, options))) {
            /* the same plot as the last pass drew it, until the answer */
            layout = Plane.shown.get(JSON.stringify(key));
            if (!layout) {
                Plane.drawPending(p, width, height, xlabel, ylabel,
                                  labelFont, labelColor);
                return;
            }
        } else {
            layout = Engine.remember(key, () => Plane.layout(
                width, height, engine, curves, xmin, xmax, xlabel, ylabel, options));
            if (layout && Plane.defer) {
                if (Plane.shown.size >= 256)
                    Plane.shown.clear();
                Plane.shown.set(JSON.stringify(key), layout);
            }
        }
        if (!layout)
            return;
        const { left, top, w, h, box } = layout;
        const errors = layout.errors.slice();
        const xlog = options.xlog === true, ylog = options.ylog === true;
        const tx = (v) => xlog ? Math.log10(v) : v;
        const ty = (v) => ylog ? Math.log10(v) : v;
        const bx0 = tx(box.x[0]), bx1 = tx(box.x[1]);
        const by0 = ty(box.y[0]), by1 = ty(box.y[1]);
        const X = (v) => {
            if (!Engine.finite(v) || (xlog && !(v > 0)))
                return NaN;
            return left + w * (tx(v) - bx0) / (bx1 - bx0);
        };
        const Y = (v) => {
            if (!Engine.finite(v) || (ylog && !(v > 0)))
                return NaN;
            return top + h - h * (ty(v) - by0) / (by1 - by0);
        };

        p.Font = Document.canvasFont(labelFont);
        Plane.drawFrame(p, box, left, top, w, h, X, Y, labelColor,
                        options.xpi, xlog, ylog);

        const palette = Plot.palette(p, options.palette);
        p.Push();
        /* grown by half the widest line, so a curve on the frame is whole */
        const looks = curves.map((line, k) => Plot.lineOf(options, k, palette));
        const pad = Plot.clipPad(looks);
        p.ClipRectangle(left - pad, top - pad, w + 2 * pad, h + 2 * pad);
        /* every curve's shading first, then the lines and dots: a band or a
         * region never covers a curve, whatever their order */
        const colors = [];
        for (const part of ["fills", "lines"])
            curves.forEach((line, k) => {
                const look = Plot.lineOf(options, k, palette);
                if (part === "fills")
                    colors.push(look.color);
                const g = layout.geometry[k];
                if (g)
                    Plane.drawGeometry(p, g, look.color, look.width, look.dash, X, Y, part);
            });
        p.Pop();

        p.Color = labelColor;
        p.Font = Document.canvasFont(labelFont);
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
        if (names && names.length && options.legend && options.legend !== "none")
            Plot.drawLegend(p, left, top, w, h, names, colors, options.legend, labelFont, labelColor,
                            curves.map((c) => c.kind === "histogram" || c.kind === "box" ? "fill"
                                            : (c.kind === "points" && c.joined === false) || c.kind === "errorbars"
                                            ? "dot" : "line"));
        if (errors.length) {
            p.Color = "#a51d2d";
            p.Text(errors[0], left + 4, top + h - 6);
        }
    }

    /* The frame of a plot a worker is still tracing. */
    static drawPending(p, width, height, xlabel, ylabel, labelFont, labelColor) {
        const left = ylabel ? 62 : 46, top = 18, bottom = xlabel ? 36 : 24;
        const w = width - left - 12, h = height - top - bottom;
        if (w <= 1 || h <= 1)
            return;
        p.Color = p.Dark ? "rgba(255,255,255,0.35)" : "rgba(0,0,0,0.3)";
        p.LineWidth = 1;
        p.Rectangle(left, top, w, h);
        p.Stroke();
        p.Color = labelColor;
        p.Font = Document.canvasFont(labelFont);
        const text = "Calculating…";
        p.Text(text, left + w / 2 - p.TextWidth(text) / 2, top + h / 2);
    }

    /* ------------------------------------------------------------ workers */

    /* What a worker needs to trace a plot as the window would: the plot,
     * the paper's functions as source, and the value the window has for
     * every name the curves and the functions write (`paperConstant`, which
     * the worker has no paper's pass for).  Plain data. */
    static request(width, height, curves, xmin, xmax, xlabel, ylabel, options) {
        const functions = [];
        const names = [];
        const collect = (text) => {
            for (const name of Engine.namesIn(String(text)))
                if (names.indexOf(name) < 0)
                    names.push(name);
        };
        for (const curve of curves)
            collect(Plot.curveFormulas(curve).join("\n"));
        Compiled.functions.forEach((f, key) => {
            if (!f.source)
                return;
            functions.push({ key: key, params: f.params, source: f.source });
            collect(f.source);
        });
        const constants = [];
        for (const name of names) {
            const value = Compiled.paperConstant(name);
            constants.push([name, Engine.finite(value) ? value : null]);
        }
        const plain = (v) => Engine.finite(v) ? v : null;
        return {
            width: width, height: height, curves: curves.map((c) => Plot.curveShape(c)),
            xmin: plain(xmin), xmax: plain(xmax),
            xlabel: !!xlabel, ylabel: !!ylabel,
            options: { ymin: plain(options.ymin), ymax: plain(options.ymax),
                       equal: !!options.equal, variable: options.variable || "",
                       xlog: options.xlog === true, ylog: options.ylog === true },
            functions: functions, constants: constants
        };
    }

    /* A worker's half: the layout of `request`, or `{ window: true }` when
     * it would need what only the window has: a name the request did not
     * resolve.  A graph is sampled here, as the window would. */
    static work(request) {
        Compiled.functions = new Map();
        for (const f of request.functions)
            Compiled.functions.set(f.key, { params: f.params,
                                            node: MathAst.parse(f.source),
                                            source: f.source });
        Compiled.constants = new Map(request.constants);
        Compiled.unresolved = false;
        const engine = {
            sample(expression, xmin, xmax, count, variable, log) {
                return new Engine().sampleNow(expression, xmin, xmax, count,
                                              variable, log === true);
            }
        };
        const xmin = request.xmin === null ? NaN : request.xmin;
        const xmax = request.xmax === null ? NaN : request.xmax;
        const layout = Plane.layout(request.width, request.height, engine,
                                    request.curves, xmin, xmax,
                                    request.xlabel, request.ylabel,
                                    request.options);
        if (Compiled.unresolved || !Plane.plain(layout))
            return { window: true };
        return { layout: layout };
    }

    /* Whether a message carries `value` as it is: a number that is not
     * finite or an undefined would arrive as something else, and the window
     * traces that plot itself. */
    static plain(value) {
        if (typeof value === "number")
            return Number.isFinite(value);
        if (value === undefined || typeof value === "function")
            return false;
        if (Array.isArray(value))
            return value.every(Plane.plain);
        if (value && typeof value === "object") {
            for (const key in value)
                if (!Plane.plain(value[key]))
                    return false;
        }
        return true;
    }

    /* Grid lines at round steps, the axes through O (or the frame), and the
     * numbers. */
    static drawFrame(p, box, left, top, w, h, X, Y, labelColor, pi, xlog, ylog) {
        const xlogScale = xlog === true, ylogScale = ylog === true;
        let xs;
        let radians = false;
        if (xlogScale) {
            xs = Plot.logTicks(box.x[0], box.x[1], Math.max(2, Math.round(w / 120)));
        } else {
            const sx = Plane.step(box.x[1] - box.x[0]);
            xs = pi ? Plot.piTicks(box.x[0], box.x[1], Math.max(2, Math.round(w / 130))) : null;
            radians = !!xs;
            if (!xs) {
                xs = [];
                for (let v = Math.ceil(box.x[0] / sx) * sx; v <= box.x[1] + 1e-9; v += sx)
                    xs.push(v);
            }
        }
        let ys;
        if (ylogScale) {
            ys = Plot.logTicks(box.y[0], box.y[1], Math.max(2, Math.round(h / 45)));
        } else {
            const sy = Plane.step(box.y[1] - box.y[0]);
            ys = [];
            for (let v = Math.ceil(box.y[0] / sy) * sy; v <= box.y[1] + 1e-9; v += sy)
                ys.push(v);
        }
        p.LineWidth = 1;
        p.Color = p.Dark ? "rgba(255,255,255,0.12)" : "rgba(0,0,0,0.08)";
        for (const v of xs) {
            const at = X(v);
            if (!Engine.finite(at))
                continue;
            p.MoveTo(at, top);
            p.LineTo(at, top + h);
        }
        for (const v of ys) {
            const at = Y(v);
            if (!Engine.finite(at))
                continue;
            p.MoveTo(left, at);
            p.LineTo(left + w, at);
        }
        p.Stroke();
        p.Color = p.Dark ? "rgba(255,255,255,0.35)" : "rgba(0,0,0,0.3)";
        p.Rectangle(left, top, w, h);
        p.Stroke();
        p.Color = p.Foreground;
        const ax = !ylogScale && box.y[0] <= 0 && box.y[1] >= 0 ? Y(0) : top + h;
        const ay = !xlogScale && box.x[0] <= 0 && box.x[1] >= 0 ? X(0) : left;
        p.MoveTo(left, ax);
        p.LineTo(left + w, ax);
        p.MoveTo(ay, top);
        p.LineTo(ay, top + h);
        p.Stroke();
        p.Color = labelColor;
        for (const v of xs) {
            const at = X(v);
            if (!Engine.finite(at))
                continue;
            const t = radians ? Plot.piText(v)
                    : Plot.format(xlogScale ? v : (Math.abs(v) < 1e-12 ? 0 : Number(v.toPrecision(6))));
            p.Text(t, at - p.TextWidth(t) / 2, top + h + 12);
        }
        for (const v of ys) {
            const at = Y(v);
            if (!Engine.finite(at))
                continue;
            const t = Plot.format(ylogScale ? v : (Math.abs(v) < 1e-12 ? 0 : Number(v.toPrecision(6))));
            p.Text(t, left - p.TextWidth(t) - 4, at + 3);
        }
    }

    /* `part`: "fills" draws the shading alone, "lines" the rest; none
     * draws both. */
    static drawGeometry(p, g, color, width, dash, X, Y, part) {
        if (part !== "lines" && g.fills.length) {
            p.Antialias = false;
            p.Color = Plot3D.rgba(Plot3D.rgb(color), 0.28);
            for (const poly of g.fills) {
                const flat = [];
                let ok = true;
                for (const q of poly) {
                    const sx = X(q[0]), sy = Y(q[1]);
                    if (!Engine.finite(sx) || !Engine.finite(sy)) {
                        ok = false;
                        break;
                    }
                    flat.push(sx, sy);
                }
                if (!ok || flat.length < 6)
                    continue;
                p.Polygon(flat);
                p.Fill();
            }
            p.Antialias = true;
        }
        if (part === "fills")
            return;
        for (const a of g.arrows) {
            /* a field's arrow: a fixed length on the screen */
            const c = { x: X(a.at[0]), y: Y(a.at[1]) };
            if (!Engine.finite(c.x) || !Engine.finite(c.y))
                continue;
            const d = { x: a.d[0] * (X(1) - X(0)), y: a.d[1] * (Y(1) - Y(0)) };
            const len = Math.hypot(d.x, d.y);
            if (!(len > 0))
                continue;
            const L = 7, ux = d.x / len, uy = d.y / len;
            const from = { x: c.x - L * ux, y: c.y - L * uy }, to = { x: c.x + L * ux, y: c.y + L * uy };
            p.Color = p.Dark ? "rgba(255,255,255,0.45)" : "rgba(60,60,60,0.55)";
            p.LineWidth = 1;
            p.MoveTo(from.x, from.y);
            p.LineTo(to.x, to.y);
            p.Stroke();
            Plane.head(p, from, to, 5);
        }
        for (const line of g.lines) {
            p.Color = color;
            /* a band's edges are finer than its curve, which they follow */
            p.LineWidth = line.thin ? Math.max(0.75, width / 2) : width;
            p.LineDash = line.dash ? [6, 4] : dash;
            p.LineJoin = "Round";
            let started = false;
            const screen = [];
            for (const q of line.points) {
                if (!q) {
                    started = false;
                    screen.push(null);
                    continue;
                }
                const sx = X(q[0]), sy = Y(q[1]);
                if (!Engine.finite(sx) || !Engine.finite(sy)) {
                    started = false;
                    screen.push(null);
                    continue;
                }
                const s = { x: sx, y: sy };
                screen.push(s);
                if (started) p.LineTo(s.x, s.y); else p.MoveTo(s.x, s.y);
                started = true;
            }
            p.Stroke();
            p.LineDash = [];
            if (line.arrows)
                Plane.arrowsAlong(p, screen, color);
            /* an error bar's caps: a fixed width on the screen */
            if ((line.capY || line.capX) && screen.length === 2 && screen[0] && screen[1]) {
                p.Color = color;
                p.LineWidth = Math.max(1, width - 0.5);
                for (const end of screen) {
                    if (line.capY) {
                        p.MoveTo(end.x - 4, end.y);
                        p.LineTo(end.x + 4, end.y);
                    } else {
                        p.MoveTo(end.x, end.y - 4);
                        p.LineTo(end.x, end.y + 4);
                    }
                }
                p.Stroke();
            }
            if (line.seed) {
                const sx = X(line.seed[0]), sy = Y(line.seed[1]);
                if (Engine.finite(sx) && Engine.finite(sy)) {
                    p.Color = color;
                    p.Arc(sx, sy, 3, 0, 360);
                    p.Fill();
                }
            }
            /* a column's points: a dot on each */
            for (const q of line.dots || []) {
                if (!q)
                    continue;
                const sx = X(q[0]), sy = Y(q[1]);
                if (!Engine.finite(sx) || !Engine.finite(sy))
                    continue;
                p.Color = color;
                p.Arc(sx, sy, Math.max(2.5, width + 0.5), 0, 360);
                p.Fill();
            }
        }
    }

    /* Three heads along a polyline, the way it runs. */
    static arrowsAlong(p, screen, color) {
        const pts = screen.filter((s) => s);
        if (pts.length < 2)
            return;
        let total = 0;
        const lengths = [0];
        for (let i = 1; i < pts.length; i++) {
            total += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
            lengths.push(total);
        }
        if (total < 30)
            return;
        p.Color = color;
        for (const f of [0.25, 0.5, 0.75]) {
            const at = f * total;
            let i = 1;
            while (i < pts.length - 1 && lengths[i] < at)
                i++;
            Plane.head(p, pts[i - 1], pts[i], 9);
        }
    }

    static head(p, a, b, size) {
        const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy);
        if (!(len > 0))
            return;
        const ux = dx / len, uy = dy / len;
        p.Polygon([b.x, b.y,
                   b.x - size * ux + size * 0.42 * uy, b.y - size * uy - size * 0.42 * ux,
                   b.x - size * ux - size * 0.42 * uy, b.y - size * uy + size * 0.42 * ux]);
        p.Fill();
    }
}

/* The sheet's hook for a plot not yet traced: `(key, request) => true` when
 * a worker took it (`request()` builds its message), false to trace it here.  Null for the PDF, the printer
 * and every other drawing. */
Plane.defer = null;

/* The sheet's plots as last drawn, by layout key: what a plot shows while a
 * worker traces it again for a new pass. */
Plane.shown = new Map();

/* Samples of a curve; cells of a level set and of a region's grid; a
 * field's arrows a side and its line's steps. */
Plane.samples = 400;
Plane.cells = 160;
Plane.regionCells = 120;
Plane.fieldArrows = 17;
Plane.fieldSteps = 3000;
