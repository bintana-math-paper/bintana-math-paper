/*
 * Scene3D -- the geometry of a `plot3d` region.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 *
 * A region lists surfaces as the equations a person writes ("x + y + z = 5",
 * "x^2/4 + y^2 = 2y"), a curve that is the intersection of two of them, a
 * range and which references to draw.  Everything numeric is computed here,
 * through Qalculate, during the document pass (after the definitions, so a
 * surface may use them); `Plot3D` only draws what this leaves behind and
 * never calls Qalculate.  The scene is a runtime field and is never saved.
 *
 * A surface is classified by Qalculate itself: an equation without z is a
 * cylinder G(x, y) = 0 over the xy plane; one with z is solved for z, and
 * each root (a sphere has two) is an explicit piece z = f(x, y).
 *
 * The intersection of two surfaces is a level curve in the xy plane, lifted:
 *   z = f  and  z = g   ->  f - g = 0,  z = f
 *   z = f  and  G = 0   ->  G = 0,      z = f
 * found by marching squares and joined into polylines.
 */
"use strict";

export class Scene3D {

    static options() {
        return { Format: "text", Unicode: false, Fraction: "decimal",
                 Precision: 12, Timeout: 2000, MaxLength: 0 };
    }

    /* A number out of Qalculate's text: "1.5", "-0.25", or the tail of
     * "sqrt(2) = approx. 1.414213562" (the word is translated). */
    static numberOf(text) {
        let t = Engine.asciiMinus(String(text)).trim();
        const eq = t.lastIndexOf("=");
        if (eq >= 0)
            t = t.slice(eq + 1).trim();
        const m = Scene3D.numberPattern.Match(t);
        if (!m || m.Index + m.Length !== t.length)
            return null;
        const v = Number(m.Value);
        return Engine.finite(v) ? v : null;
    }

    static grid(value) {
        return String(Number(value.toFixed(10)));
    }

    /* One expression at many points.  A row goes to Qalculate as one vector,
     * which is several times faster than one call per point; a row whose
     * answer cannot be split back is evaluated point by point. */
    /* The expression as a Qalculate function of x and y, defined once: a
     * call with two numbers is about twice as fast as substituting them into
     * the text at every point. */
    static function(expression) {
        if (!Scene3D.functions.has(expression)) {
            const name = "plot3d_f" + Scene3D.functions.size + "_";
            Qalculate.Define(name + "(x, y)", expression);
            Scene3D.functions.set(expression, name);
        }
        return Scene3D.functions.get(expression);
    }

    static evaluate(expression, points) {
        const fn = Scene3D.function(expression);
        const out = [];
        const chunk = 120;
        for (let start = 0; start < points.length; start += chunk) {
            const part = points.slice(start, start + chunk);
            const sources = [];
            for (const p of part)
                sources.push(fn + "(" + p.x + ", " + p.y + ")");
            let values = null;
            try {
                const r = Qalculate.Eval("[" + sources.join(", ") + "]",
                                         Scene3D.options());
                if (!r.Error) {
                    /* "[1  sqrt(2)] = approx. [1  1.414]": the decimal side. */
                    let t = Engine.asciiMinus(r.Text).trim();
                    const eq = t.lastIndexOf("=");
                    if (eq >= 0)
                        t = t.slice(t.indexOf("[", eq)).trim();
                    if (part.length === 1 && t[0] !== "[")
                        values = [Scene3D.numberOf(t)];
                    else if (t[0] === "[" && t[t.length - 1] === "]")
                        values = Scene3D.cells(t.slice(1, -1).trim(), part.length);
                }
            } catch (error) {
                values = null;
            }
            if (!values) {
                values = [];
                for (const s of sources) {
                    try {
                        const r = Qalculate.Eval(s, Scene3D.options());
                        values.push(r.Error ? null : Scene3D.numberOf(r.Text));
                    } catch (error) {
                        values.push(null);
                    }
                }
            }
            for (const v of values)
                out.push(v);
        }
        return out;
    }

    /* The cells of a vector answer.  Qalculate writes an arithmetic run as
     * "first:step:last", which a row of a plane or a constant often is. */
    static cells(text, count) {
        const run = Scene3D.runPattern.Match(text);
        if (run && run.Length === text.length) {
            const a = Number(run.Group(1)), step = Number(run.Group(2)), b = Number(run.Group(3));
            const out = [];
            for (let i = 0; i < count; i++)
                out.push(a + step * i);
            return Math.abs(out[count - 1] - b) < 1e-9 * Math.max(1, Math.abs(b)) ? out : null;
        }
        const cells = Scene3D.cellSplit.Split(text);
        if (cells.length !== count)
            return null;
        const out = [];
        for (const c of cells)
            out.push(Scene3D.numberOf(c));
        return out;
    }

    static at(x, y) {
        return { x: Scene3D.grid(x), y: Scene3D.grid(y) };
    }

    /* "a = b" -> "(a) - (b)"; an expression without "=" is itself. */
    static difference(equation) {
        const i = equation.indexOf("=");
        if (i < 0)
            return equation;
        return "(" + equation.slice(0, i) + ") - (" + equation.slice(i + 1) + ")";
    }

    static hasZ(text) {
        return Engine.namesIn(text).indexOf("z") >= 0;
    }

    /* The explicit pieces z = f(x, y) of an equation, from Qalculate. */
    static solveForZ(equation) {
        const source = equation.indexOf("=") >= 0 ? equation : "z = " + equation;
        const r = Qalculate.Eval("solve(" + source + ", z)", Scene3D.options());
        if (r.Error)
            throw new Error("cannot solve " + equation + " for z");
        let t = r.Text.trim();
        if (t[0] === "[" && t[t.length - 1] === "]") {
            const n = Scene3D.numberOf(Qalculate.Eval(
                "dimension(solve(" + source + ", z))", Scene3D.options()).Text);
            const pieces = [];
            for (let i = 1; i <= n; i++)
                pieces.push(Qalculate.Eval("component(" + i + ", solve(" + source +
                                           ", z))", Scene3D.options()).Text);
            if (!pieces.length)
                throw new Error("cannot separate the roots of " + equation);
            return pieces;
        }
        if (Scene3D.hasZ(t))
            throw new Error("cannot solve " + equation + " for z");
        return [t];
    }

    constructor(spec) {
        this.spec = spec;
        const r = spec.range || {};
        this.x = r.x || [-3, 3];
        this.y = r.y || [-3, 3];
        this.z = r.z || [0, 6];
        this.surfaces = [];
        this.curves = [];
        this.points = [];
        this.errors = [];
    }

    /* Qalculate's table is the document pass's: no Reset here, so the
     * definitions are there; the helper functions this defines go with the
     * next pass's Reset. */
    build() {
        Scene3D.functions = new Map();
        this.serial = ++Scene3D.serial;
        this.contours = new Map();
        const list = this.spec.surfaces || [];
        for (let i = 0; i < list.length; i++) {
            const s = list[i] || {};
            const surface = {
                index: i, name: s.name || ("S_" + (i + 1)),
                equation: s.equation, label: s.label || "",
                color: s.color || ["#3584e4", "#e5a50a", "#2ec27e", "#813d9c"][i % 4],
                domain: s.domain || "rect", pieces: [], meshes: []
            };
            if (typeof s.equation !== "string" || !s.equation.trim()) {
                surface.kind = "none";
                surface.equation = "";
                this.surfaces.push(surface);
                continue;
            }
            try {
                if (Scene3D.hasZ(s.equation)) {
                    surface.kind = "z";
                    surface.pieces = Scene3D.solveForZ(s.equation);
                    for (const f of surface.pieces)
                        surface.meshes.push(this.explicitMesh(f, surface.domain));
                } else {
                    surface.kind = "cylinder";
                    surface.g = Scene3D.difference(s.equation);
                    const chains = this.contour(surface.g, null);
                    for (const chain of chains)
                        surface.meshes.push(this.cylinderMesh(chain));
                    surface.trace = chains;
                }
            } catch (error) {
                this.errors.push(surface.name.split("_").join("") + ": " + Engine.message(error));
            }
            this.surfaces.push(surface);
        }
        if (this.spec.curve)
            this.intersection(this.spec.curve);
        for (const p of this.spec.points || [])
            this.userPoint(p);
        if (this.spec.references && this.spec.references.extrema)
            this.surfaceExtrema();
        if (this.spec.panel === "cut-y0")
            this.cut();
        return this;
    }

    /* The panel's cut with the plane y = 0: each explicit piece sampled
     * along x, and its equation there as Qalculate simplifies it. */
    cut() {
        this.cuts = [];
        for (const surface of this.surfaces) {
            if (surface.kind !== "z")
                continue;
            for (const piece of surface.pieces) {
                const xs = [], at = [];
                for (let j = 0; j <= 200; j++) {
                    const x = this.x[0] + (this.x[1] - this.x[0]) * j / 200;
                    xs.push(x);
                    at.push(Scene3D.at(x, 0));
                }
                const z = Scene3D.evaluate(piece, at);
                let text = "";
                try {
                    text = Qalculate.Eval(Engine.substitute(piece, { y: "0" }, ""),
                                          { Format: "text", Unicode: false }).Text;
                } catch (error) {
                    text = piece;
                }
                this.cuts.push({ surface: surface.index, color: surface.color,
                                 name: surface.name, text: text,
                                 points: xs.map((x, j) => [x, z[j]]) });
            }
        }
    }

    /* z = f(x, y) over the range, or over a disc around the z axis. */
    explicitMesh(f, domain) {
        const rows = [];
        const points = [];
        let nu = 32, nv = 32;
        const disc = domain === "disc" || (domain && domain.type === "disc");
        if (disc) {
            const cx = domain.center ? domain.center[0] : 0;
            const cy = domain.center ? domain.center[1] : 0;
            const radius = domain.radius ||
                Math.min(this.x[1] - cx, cx - this.x[0], this.y[1] - cy, cy - this.y[0]);
            nu = 16; nv = 48;
            for (let i = 0; i <= nu; i++)
                for (let j = 0; j <= nv; j++) {
                    const r = radius * i / nu, t = 2 * Math.PI * j / nv;
                    points.push([cx + r * Math.cos(t), cy + r * Math.sin(t)]);
                }
        } else {
            for (let i = 0; i <= nu; i++)
                for (let j = 0; j <= nv; j++)
                    points.push([this.x[0] + (this.x[1] - this.x[0]) * i / nu,
                                 this.y[0] + (this.y[1] - this.y[0]) * j / nv]);
        }
        const at = [];
        for (const p of points)
            at.push(Scene3D.at(p[0], p[1]));
        const z = Scene3D.evaluate(f, at);
        let k = 0;
        for (let i = 0; i <= nu; i++) {
            const row = [];
            for (let j = 0; j <= nv; j++, k++)
                row.push([points[k][0], points[k][1], z[k]]);
            rows.push(row);
        }
        return { rows: rows, f: f, disc: disc };
    }

    /* A curve G(x, y) = 0 of the xy plane, raised over the z range. */
    cylinderMesh(chain) {
        const rows = [];
        const levels = 8;
        /* The trace is fine for the curve; a surface needs far fewer
         * columns, and every column is a strip of quads to draw. */
        const every = Math.max(1, Math.floor(chain.points.length / 120));
        const columns = [];
        for (let i = 0; i < chain.points.length; i += every)
            columns.push(chain.points[i]);
        if (columns[columns.length - 1] !== chain.points[chain.points.length - 1])
            columns.push(chain.points[chain.points.length - 1]);
        if (chain.closed)
            columns.push(columns[0]);
        for (let k = 0; k <= levels; k++) {
            const z = this.z[0] + (this.z[1] - this.z[0]) * k / levels;
            const row = [];
            for (const p of columns)
                row.push([p[0], p[1], z]);
            rows.push(row);
        }
        return { rows: rows };
    }

    /* The level set h(x, y) = 0 inside the range, as polylines.  Marching
     * squares on a fine grid; a value of exactly 0 counts as positive, which
     * keeps a curve through a grid node from splitting. */
    contour(h, mask) {
        if (this.contours.has(h))
            return this.contours.get(h).map(c => ({ points: c.points.slice(), closed: c.closed }));
        const n = 90;
        const xs = [], ys = [];
        for (let i = 0; i <= n; i++) {
            xs.push(this.x[0] + (this.x[1] - this.x[0]) * i / n);
            ys.push(this.y[0] + (this.y[1] - this.y[0]) * i / n);
        }
        const at = [];
        for (let i = 0; i <= n; i++)
            for (let j = 0; j <= n; j++)
                at.push(Scene3D.at(xs[i], ys[j]));
        const flat = Scene3D.evaluate(h, at);
        const v = (i, j) => flat[i * (n + 1) + j];
        const points = new Map();
        const brackets = new Map();
        const edge = (key, i0, j0, i1, j1) => {
            if (!points.has(key)) {
                const a = v(i0, j0), b = v(i1, j1);
                const t = a === b ? 0.5 : a / (a - b);
                points.set(key, [xs[i0] + (xs[i1] - xs[i0]) * t,
                                 ys[j0] + (ys[j1] - ys[j0]) * t]);
                brackets.set(key, { p: [xs[i0], ys[j0]], q: [xs[i1], ys[j1]], a: a, b: b });
            }
            return key;
        };
        const segments = [];
        for (let i = 0; i < n; i++)
            for (let j = 0; j < n; j++) {
                const a = v(i, j), b = v(i + 1, j), c = v(i + 1, j + 1), d = v(i, j + 1);
                if (a === null || b === null || c === null || d === null)
                    continue;
                const sa = a >= 0, sb = b >= 0, sc = c >= 0, sd = d >= 0;
                const cut = [];
                /* bottom (i,j)-(i+1,j), right, top, left */
                if (sa !== sb) cut.push(edge("h" + i + "," + j, i, j, i + 1, j));
                if (sb !== sc) cut.push(edge("v" + (i + 1) + "," + j, i + 1, j, i + 1, j + 1));
                if (sc !== sd) cut.push(edge("h" + i + "," + (j + 1), i, j + 1, i + 1, j + 1));
                if (sd !== sa) cut.push(edge("v" + i + "," + j, i, j, i, j + 1));
                if (cut.length === 2)
                    segments.push([cut[0], cut[1]]);
                else if (cut.length === 4) {
                    const centre = (a + b + c + d) / 4 >= 0;
                    if (centre === sa) {
                        segments.push([cut[0], cut[1]]);
                        segments.push([cut[2], cut[3]]);
                    } else {
                        segments.push([cut[0], cut[3]]);
                        segments.push([cut[1], cut[2]]);
                    }
                }
            }
        Scene3D.refine(h, points, brackets);
        const chains = Scene3D.join(segments, points);
        this.contours.set(h, chains.map(c => ({ points: c.points.slice(), closed: c.closed })));
        return chains;
    }

    /* Regula falsi on every cut edge, all edges in one batch per step: the
     * crossing is then the function's zero, not the grid's straight line. */
    static refine(h, points, brackets) {
        const keys = [];
        for (const key of points.keys())
            keys.push(key);
        for (let step = 0; step < 3; step++) {
            const at = [];
            for (const key of keys) {
                const p = points.get(key);
                at.push(Scene3D.at(p[0], p[1]));
            }
            const values = Scene3D.evaluate(h, at);
            for (let i = 0; i < keys.length; i++) {
                const value = values[i];
                const e = brackets.get(keys[i]);
                if (value === null || value === 0 || e.a === e.b)
                    continue;
                const p = points.get(keys[i]);
                if ((value >= 0) === (e.a >= 0)) { e.p = p; e.a = value; }
                else { e.q = p; e.b = value; }
                const t = e.a / (e.a - e.b);
                points.set(keys[i], [e.p[0] + (e.q[0] - e.p[0]) * t,
                                     e.p[1] + (e.q[1] - e.p[1]) * t]);
            }
        }
    }

    static join(segments, points) {
        const touching = new Map();
        for (let s = 0; s < segments.length; s++)
            for (const key of segments[s]) {
                if (!touching.has(key))
                    touching.set(key, []);
                touching.get(key).push(s);
            }
        const used = [];
        for (let s = 0; s < segments.length; s++)
            used.push(false);
        const chains = [];
        const next = (key, from) => {
            for (const s of touching.get(key))
                if (!used[s] && s !== from)
                    return s;
            return -1;
        };
        for (let s = 0; s < segments.length; s++) {
            if (used[s])
                continue;
            used[s] = true;
            const keys = [segments[s][0], segments[s][1]];
            for (let end = 0; end < 2; end++) {
                for (;;) {
                    const last = end === 0 ? keys[keys.length - 1] : keys[0];
                    const t = next(last, -1);
                    if (t < 0)
                        break;
                    used[t] = true;
                    const other = segments[t][0] === last ? segments[t][1] : segments[t][0];
                    if (end === 0) keys.push(other); else keys.unshift(other);
                }
            }
            const closed = keys.length > 2 && keys[0] === keys[keys.length - 1];
            const pts = [];
            for (const key of keys) {
                const p = points.get(key);
                const q = pts[pts.length - 1];
                if (!q || Math.abs(q[0] - p[0]) + Math.abs(q[1] - p[1]) > 1e-9)
                    pts.push(p);
            }
            if (pts.length >= 2)
                chains.push({ points: pts, closed: closed });
        }
        return chains;
    }

    /* The curve S_a ∩ S_b: a level curve of the xy plane, lifted. */
    intersection(spec) {
        const a = this.surfaces[spec.of[0]], b = this.surfaces[spec.of[1]];
        if (!a || !b || (!a.pieces.length && !a.g) || (!b.pieces.length && !b.g)) {
            this.errors.push("the curve needs two valid surfaces");
            return;
        }
        const pairs = [];
        if (a.kind === "z" && b.kind === "z") {
            for (const f of a.pieces)
                for (const g of b.pieces)
                    pairs.push({ h: "(" + f + ") - (" + g + ")", lift: f });
        } else if (a.kind === "z" || b.kind === "z") {
            const z = a.kind === "z" ? a : b, c = a.kind === "z" ? b : a;
            for (const f of z.pieces)
                pairs.push({ h: c.g, lift: f });
        } else {
            this.errors.push("two cylinders meet in vertical lines, which are not drawn");
            return;
        }
        for (const pair of pairs)
            for (const chain of this.contour(pair.h, null))
                this.lift(chain, pair.lift);
        if (!this.curves.length) {
            this.errors.push("the surfaces do not meet inside the range");
            return;
        }
        this.curves.sort((p, q) => Scene3D.length(q.points) - Scene3D.length(p.points));
        for (const c of this.curves)
            this.orient(c, spec.orientation || "ccw", !!spec.reverse);
        this.curve = this.curves[0];
        this.curveName = spec.name || "C";
        if (spec.from && spec.to)
            this.arc(this.curve, spec.from, spec.to);
        this.notable(this.curve);
    }

    lift(chain, f) {
        const at = [];
        for (const p of chain.points)
            at.push(Scene3D.at(p[0], p[1]));
        const z = Scene3D.evaluate(f, at);
        /* Break where z is undefined or out of the range. */
        let run = [];
        const flush = () => {
            if (run.length >= 2)
                this.curves.push({ points: run, closed: chain.closed && run.length === chain.points.length });
            run = [];
        };
        for (let k = 0; k < chain.points.length; k++) {
            const zk = z[k];
            if (zk === null || zk < this.z[0] - 1e-9 || zk > this.z[1] + 1e-9) {
                flush();
                continue;
            }
            run.push([chain.points[k][0], chain.points[k][1], zk]);
        }
        flush();
    }

    /* "from P0 to P1": the curve runs from the point nearest P0 to the
     * point nearest P1, and that stretch is what the figure stresses. */
    arc(curve, from, to) {
        const point = text => {
            const at = [];
            for (const part of String(text).split(","))
                at.push(Scene3D.numberOf(Qalculate.Eval(part, Scene3D.options()).Text));
            return at;
        };
        const a = point(from), b = point(to);
        const p = curve.points;
        /* The segment nearest q, and q's distance to it. */
        const nearest = q => {
            let best = { i: 0, d: Infinity };
            for (let i = 0; i + 1 < p.length; i++) {
                const u = [p[i + 1][0] - p[i][0], p[i + 1][1] - p[i][1], p[i + 1][2] - p[i][2]];
                const w = [q[0] - p[i][0], q[1] - p[i][1], q[2] - p[i][2]];
                const uu = u[0] * u[0] + u[1] * u[1] + u[2] * u[2];
                const t = uu > 0 ? Math.max(0, Math.min(1, (u[0] * w[0] + u[1] * w[1] + u[2] * w[2]) / uu)) : 0;
                const d = Scene3D.distance(q, [p[i][0] + u[0] * t, p[i][1] + u[1] * t, p[i][2] + u[2] * t]);
                if (d < best.d)
                    best = { i: i, d: d };
            }
            return best;
        };
        let i = nearest(a), j = nearest(b);
        const span = Math.max(this.x[1] - this.x[0], this.y[1] - this.y[0], this.z[1] - this.z[0]);
        if (i.d > 1e-3 * span || j.d > 1e-3 * span)
            this.errors.push("the start or end point is not on the curve");
        if (!curve.closed && i.i > j.i) {
            p.reverse();
            i = nearest(a);
            j = nearest(b);
        }
        curve.arc = [a].concat(p.slice(i.i + 1, j.i + 1)).concat([b]);
    }

    static length(points) {
        let s = 0;
        for (let i = 1; i < points.length; i++)
            s += Scene3D.distance(points[i - 1], points[i]);
        return s;
    }

    static distance(p, q) {
        let s = 0;
        for (let k = 0; k < p.length; k++)
            s += (p[k] - q[k]) * (p[k] - q[k]);
        return Math.sqrt(s);
    }

    /* Counterclockwise seen from +z means a positive shoelace area in xy.
     * A closed curve starts at its rightmost point, as (2cos t, sin t) does
     * at t = 0; an open one runs from its smaller x unless reversed. */
    orient(curve, orientation, reverse) {
        const p = curve.points;
        if (curve.closed) {
            if (Scene3D.distance(p[0], p[p.length - 1]) < 1e-9)
                p.pop();
            let area = 0;
            for (let i = 0; i < p.length; i++) {
                const q = p[(i + 1) % p.length];
                area += p[i][0] * q[1] - q[0] * p[i][1];
            }
            if ((area > 0) !== (orientation !== "cw"))
                p.reverse();
            let best = 0;
            for (let i = 1; i < p.length; i++)
                if (p[i][0] > p[best][0] + 1e-12)
                    best = i;
            curve.points = p.slice(best).concat(p.slice(0, best));
            curve.points.push(curve.points[0]);
        } else {
            if (p[0][0] > p[p.length - 1][0])
                p.reverse();
            if (reverse)
                p.reverse();
        }
    }

    /* The point and unit tangent at a fraction of the arc length. */
    static along(points, fraction) {
        const total = Scene3D.length(points);
        let left = total * fraction;
        for (let i = 1; i < points.length; i++) {
            const d = Scene3D.distance(points[i - 1], points[i]);
            if (d >= left || i === points.length - 1) {
                const t = d > 0 ? Math.min(1, left / d) : 0;
                const a = points[i - 1], b = points[i];
                const at = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t,
                            a[2] + (b[2] - a[2]) * t];
                const tangent = [(b[0] - a[0]) / d, (b[1] - a[1]) / d, (b[2] - a[2]) / d];
                return { at: at, tangent: tangent };
            }
            left -= d;
        }
        return { at: points[0], tangent: [1, 0, 0] };
    }

    /* Start, centre, highest and lowest point, and the radius of a circle. */
    notable(curve) {
        const p = curve.points;
        const name = this.curveName;
        const refs = this.spec.references || {};
        const wanted = refs.curvePoints || ["start", "end", "center", "zmax", "zmin"];
        this.notes = [];
        if (wanted.indexOf("start") >= 0)
            this.points.push({ label: name + "(0)" + Scene3D.is(p[0]) + Scene3D.triple(p[0]), at: p[0],
                               kind: "curve", priority: 2 });
        if (!curve.closed && wanted.indexOf("end") >= 0) {
            this.points.push({ label: "end" + Scene3D.is(p[p.length - 1]) + Scene3D.triple(p[p.length - 1]),
                               at: p[p.length - 1], kind: "curve", priority: 2 });
        }
        let zmax = 0, zmin = 0;
        for (let i = 1; i < p.length; i++) {
            if (p[i][2] > p[zmax][2]) zmax = i;
            if (p[i][2] < p[zmin][2]) zmin = i;
        }
        const flat = p[zmax][2] - p[zmin][2] < 1e-6 * Math.max(1, this.z[1] - this.z[0]);
        if (curve.closed) {
            const total = Scene3D.length(p);
            const c = [0, 0, 0];
            for (let i = 1; i < p.length; i++) {
                const d = Scene3D.distance(p[i - 1], p[i]);
                for (let k = 0; k < 3; k++)
                    c[k] += (p[i - 1][k] + p[i][k]) / 2 * d / total;
            }
            curve.center = c;
            if (wanted.indexOf("center") >= 0)
                this.points.push({ label: "centre of " + name + Scene3D.is(c) + Scene3D.triple(c),
                                   at: c, kind: "curve", priority: 3 });
            /* A circle: every point at the same distance from the centre. */
            let lo = Infinity, hi = 0;
            for (const q of p) {
                const d = Scene3D.distance(q, c);
                lo = Math.min(lo, d);
                hi = Math.max(hi, d);
            }
            if (hi - lo < 2e-3 * hi) {
                curve.radius = (hi + lo) / 2;
                this.notes.push({ kind: "radius", from: c, to: p[0],
                                  label: "r" + Scene3D.is([curve.radius]) + Scene3D.format(curve.radius) });
            }
        }
        if (flat) {
            this.notes.push({ kind: "height", at: p[0],
                              label: "z" + Scene3D.is([p[0][2]]) + Scene3D.format(p[0][2]) });
        } else {
            if (wanted.indexOf("zmax") >= 0)
                this.points.push({ label: "z max" + Scene3D.is([p[zmax][2]]) + Scene3D.format(p[zmax][2]), at: p[zmax],
                                   kind: "curve", priority: 4, drop: true });
            if (wanted.indexOf("zmin") >= 0)
                this.points.push({ label: "z min" + Scene3D.is([p[zmin][2]]) + Scene3D.format(p[zmin][2]), at: p[zmin],
                                   kind: "curve", priority: 4, drop: true });
        }
    }

    /* A point the person names: "V_{cono}" at "0, 0, 0" (each a Qalculate
     * expression). */
    userPoint(spec) {
        const parts = String(spec.at).split(",");
        const at = [];
        for (const part of parts) {
            const v = Scene3D.numberOf(Qalculate.Eval(part, Scene3D.options()).Text);
            if (v === null) {
                this.errors.push("the point " + spec.label + " is not numeric");
                return;
            }
            at.push(v);
        }
        if (at.length !== 3) {
            this.errors.push("the point " + spec.label + " needs x, y, z");
            return;
        }
        this.points.push({ label: spec.label + Scene3D.is(at) + Scene3D.triple(at), at: at,
                           kind: "user", priority: 1 });
    }

    /* Interior extrema of an explicit piece: the vertex of a cone or a
     * paraboloid, found on its own mesh. */
    surfaceExtrema() {
        for (const s of this.surfaces) {
            if (s.kind !== "z")
                continue;
            for (const mesh of s.meshes) {
                const rows = mesh.rows;
                for (const want of ["max", "min"]) {
                    let best = null, bi = 0, bj = 0;
                    for (let i = 0; i < rows.length; i++)
                        for (let j = 0; j < rows[i].length; j++) {
                            const z = rows[i][j][2];
                            if (z === null) continue;
                            if (!best || (want === "max" ? z > best[2] : z < best[2])) {
                                best = rows[i][j]; bi = i; bj = j;
                            }
                        }
                    if (!best) continue;
                    if (best[2] < this.z[0] - 1e-9 || best[2] > this.z[1] + 1e-9)
                        continue;
                    /* On the edge of the sampled domain it is not a vertex. */
                    const last = rows.length - 1, width = rows[0].length - 1;
                    if (mesh.disc ? bi === last
                                  : (bi === 0 || bi === last || bj === 0 || bj === width))
                        continue;
                    if (this.nearPoint(best))
                        continue;
                    this.points.push({ label: (want === "max" ? "max" : "min") + " of " +
                                       s.name + Scene3D.is(best) + Scene3D.triple(best),
                                       at: best, kind: "surface", priority: 1, color: s.color });
                }
            }
        }
    }

    nearPoint(p) {
        for (const q of this.points)
            if (Scene3D.distance(p, q.at) < 1e-6)
                return true;
        return false;
    }

    /* "2", "−0.5", "≈ 1.79": integers exactly, others to two places. */
    static format(v) {
        const r = Math.round(v);
        let text;
        if (Math.abs(v - r) < 1e-6)
            text = String(r);
        else if (Math.abs(v * 2 - Math.round(v * 2)) < 1e-6)
            text = String(Math.round(v * 2) / 2);
        else
            text = v.toFixed(2);
        if (text === "-0")
            text = "0";
        return text.split("-").join("−");
    }

    static exact(v) {
        return Math.abs(v * 2 - Math.round(v * 2)) < 1e-6;
    }

    /* "= (2, 0, 3)" or "≈ (2.45, 0, 3)". */
    static is(p) {
        for (const v of p)
            if (!Scene3D.exact(v))
                return " ≈ ";
        return " = ";
    }

    static triple(p) {
        return "(" + Scene3D.format(p[0]) + ", " + Scene3D.format(p[1]) + ", " +
               Scene3D.format(p[2]) + ")";
    }
}

Scene3D.functions = new Map();
Scene3D.serial = 0;
Scene3D.numberPattern = new Regex(/[-+]?(\d+\.?\d*|\.\d+)(E[-+]?\d+)?/i);
Scene3D.cellSplit = new Regex(/\s{2,}/);
Scene3D.runPattern = new Regex(/^([-+]?[\d.]+(?:E[-+]?\d+)?):([-+]?[\d.]+(?:E[-+]?\d+)?):([-+]?[\d.]+(?:E[-+]?\d+)?)$/i);
