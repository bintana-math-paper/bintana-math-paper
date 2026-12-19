/*
 * Scene3D -- the geometry of a `plot3d` region.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 *
 * A region lists surfaces as the equations a person writes ("x + y + z = 5",
 * "x^2/4 + y^2 = 2y"), a curve that is the intersection of two of them, a
 * range and which references to draw.  Everything numeric is computed here,
 * by compiled closures (`Compiled`, `Numeric.plotClosure`), after the
 * pass's definitions (so a surface may use them); `Plot3D` only draws what
 * this leaves behind and evaluates nothing.  The scene is a runtime field
 * and is never saved.
 *
 * A surface is classified here: an equation without z is a cylinder
 * G(x, y) = 0 over the xy plane; one with z is solved for z by GiAC
 * (`solveForZ`), and each root (a sphere has two) is an explicit piece
 * z = f(x, y).
 *
 * The intersection of two surfaces is a level curve in the xy plane, lifted:
 *   z = f  and  z = g   ->  f - g = 0,  z = f
 *   z = f  and  G = 0   ->  G = 0,      z = f
 * found by marching squares and joined into polylines.
 */
"use strict";

export class Scene3D {

    static grid(value) {
        return String(Number(value.toFixed(10)));
    }

    /* The expression as a JavaScript closure, once per scene, or null when
     * neither `Compiled` nor `Numeric.plotClosure` reads it.  The source is kept on the closure
     * so `toData` can carry it to another context and compile it there. */
    static compiled(expression) {
        if (!Scene3D.closures.has(expression)) {
            /* what Compiled does not read, Numeric may: a unit that cancels,
             * a factorial, a postfix % */
            const f = Compiled.of(expression) ||
                      Numeric.plotClosure(expression, ["x", "y", "z"]);
            if (f)
                f.source = expression;
            Scene3D.closures.set(expression, f);
        }
        return Scene3D.closures.get(expression);
    }

    static evaluate(expression, points) {
        const compiled = Scene3D.compiled(expression);
        if (compiled) {
            const out = [];
            for (const p of points)
                out.push(compiled(p.x, p.y, p.z === undefined ? 0 : p.z));
            return out;
        }
        /* what no closure compiles has no value here: the plot says why */
        throw new Error(Engine.unanswered(expression));
    }

    /* A sample point. */
    static at(x, y) {
        return { x: x, y: y };
    }

    /* "a = b" -> "(a) - (b)"; an expression without "=" is itself. */
    static difference(equation) {
        const i = equation.indexOf("=");
        if (i < 0)
            return equation;
        return "(" + equation.slice(0, i) + ") - (" + equation.slice(i + 1) + ")";
    }

    /* The pieces of `text` between separators outside every bracket;
     * `separator(text, i)` is the length of one starting at i, or 0. */
    static splitTop(text, separator) {
        const out = [];
        let depth = 0, from = 0;
        for (let i = 0; i < text.length; i++) {
            const c = text[i];
            if (c === "(" || c === "[" || c === "{")
                depth++;
            else if (c === ")" || c === "]" || c === "}")
                depth--;
            else if (depth === 0) {
                const n = separator(text, i);
                if (n > 0) {
                    out.push(text.slice(from, i));
                    from = i + n;
                    i += n - 1;
                }
            }
        }
        out.push(text.slice(from));
        return out;
    }

    /* "X = (2cos(u), 2sin(u), v), 0 <= u <= 2pi, 0 <= v <= 3": a vector
     * of three components and the ranges of its parameters, as the guides
     * write X = F(u, v) with (u, v) in D, or a curve X = g(t) with t in
     * [a, b].  `{ comps, ranges }`, each range `{ name, lo, hi, down }` (a
     * chain of <, <= or ≤ around the name, or of >, >= or ≥, which runs it
     * from the larger end: `down`); null when the text is not that shape
     * (an equation has an "=" with no bracketed triple after it). */
    static vectorAndRanges(text) {
        const comma = (t, i) => t[i] === "," ? 1 : 0;
        const parts = Scene3D.splitTop(String(text), comma);
        let head = parts[0].trim();
        const named = new Regex(/^[A-Za-z_][A-Za-z_0-9]*\s*(\([^()]*\))?\s*=\s*/).Match(head);
        if (named)
            head = head.slice(named.Length).trim();
        /* one bracket from the first character to the last */
        if (head[0] !== "(")
            return null;
        let depth = 0;
        for (let i = 0; i < head.length; i++) {
            depth += head[i] === "(" ? 1 : head[i] === ")" ? -1 : 0;
            if (depth === 0 && i < head.length - 1)
                return null;
        }
        if (depth !== 0)
            return null;
        const comps = Scene3D.splitTop(head.slice(1, -1), comma).map((c) => c.trim());
        if (comps.length !== 2 && comps.length !== 3)
            return null;
        const ranges = [];
        for (let k = 1; k < parts.length; k++)
            ranges.push(Scene3D.rangeOf(parts[k]));
        return { comps: comps, ranges: ranges };
    }

    /* "0 <= t <= 2pi" (<, <= or ≤) or "1 >= t >= -1" (>, >= or ≥, run from
     * the larger end): `{ name, lo, hi, down }`; the name is one letter, or
     * θ, φ, theta or phi. */
    static rangeOf(part) {
        const less = (t, i) => t.slice(i, i + 2) === "<=" ? 2 : t[i] === "<" || t[i] === "≤" ? 1 : 0;
        const more = (t, i) => t.slice(i, i + 2) === ">=" ? 2 : t[i] === ">" || t[i] === "≥" ? 1 : 0;
        const up = Scene3D.splitTop(part, less).map((e) => e.trim());
        const down = Scene3D.splitTop(part, more).map((e) => e.trim());
        const chain = up.length === 3 ? up : down;
        if (chain.length !== 3 || !new Regex(/^([A-Za-zθφ]|theta|phi)$/).IsMatch(chain[1]))
            throw new Error("write a parameter's range as 0 <= u <= 2pi, not " + part.trim());
        return up.length === 3 ? { name: chain[1], lo: chain[0], hi: chain[2], down: false }
                               : { name: chain[1], lo: chain[2], hi: chain[0], down: true };
    }

    /* A surface X = F(u, v): `{ x, y, z, u: [lo, hi], v: [lo, hi] }`, or
     * null when the text is no vector; a vector without both ranges, or
     * with others, is an error.  The range of v may depend on u. */
    static parametric(text) {
        const r = Scene3D.vectorAndRanges(text);
        if (!r)
            return null;
        if (r.comps.length !== 3)
            throw new Error("a surface is a vector of three components, X = (x, y, z)");
        const out = { x: r.comps[0], y: r.comps[1], z: r.comps[2], u: null, v: null };
        for (const range of r.ranges) {
            if (range.name === "t" && r.ranges.length === 1)
                throw new Error("a curve X = g(t) belongs with the points (Points and curves)");
            if (range.name !== "u" && range.name !== "v" || range.down)
                throw new Error("a surface's ranges are 0 <= u <= 2pi and 0 <= v <= 1");
            out[range.name] = [range.lo, range.hi];
        }
        if (!out.u || !out.v)
            throw new Error("a parametric surface needs both ranges, as 0 <= u <= 2pi, 0 <= v <= 1");
        return out;
    }

    /* A curve X = g(t), a <= t <= b (or b >= t >= a, run from b down):
     * `{ x, y, z, t: [lo, hi], down }`, or null when the text is no vector. */
    static parametricCurve(text) {
        const r = Scene3D.vectorAndRanges(text);
        if (!r)
            return null;
        if (r.ranges.length !== 1 || r.ranges[0].name !== "t" || r.comps.length !== 3)
            throw new Error("a curve is X = (x(t), y(t), z(t)), 0 <= t <= 2pi");
        return { x: r.comps[0], y: r.comps[1], z: r.comps[2],
                 t: [r.ranges[0].lo, r.ranges[0].hi], down: r.ranges[0].down };
    }

    /* ---------------------------------------------------- the splitter
     * A plot keeps its formulas as pieces, each one line of the paper's
     * source (`Document.plot3dValue`).  These read a whole line as people
     * write it -- pasted into the dialog, or in a test -- into those
     * pieces; the scene never reads a line. */

    /* "1, sqrt(2), a" or "(1, 2, 3)": the comma list, each trimmed. */
    static tuple(text) {
        let t = String(text || "").trim();
        if (t[0] === "(" && t[t.length - 1] === ")" &&
            Scene3D.splitTop(t.slice(1, -1), (q, i) => q[i] === ")" ? 1 : 0).length === 1)
            t = t.slice(1, -1);
        if (!t.trim())
            return [];
        return Scene3D.splitTop(t, (q, i) => q[i] === "," ? 1 : 0).map((part) => part.trim());
    }

    /* "x^2 + y^2 <= 1, 0 <= z <= 2": one inequality a row, a chain cut in
     * its links ("0 <= z", "z <= 2"), each as written; null when the text
     * has no comparison sign at the top. */
    static conditions(text) {
        const parsed = Scene3D.inequalities(text);
        if (!parsed)
            return null;
        const out = [];
        for (const chain of parsed)
            for (let k = 0; k < chain.ops.length; k++)
                out.push(chain.exprs[k] + " " + chain.ops[k] + " " + chain.exprs[k + 1]);
        return out;
    }

    /* A surface's line as pieces: `{ kind: "parametric", x, y, z, u, v }`,
     * `{ kind: "body", conditions }` or `{ kind: "equation", equation }`;
     * an error for a parametric line the scene could not draw. */
    static surfacePieces(text) {
        const line = String(text || "").trim();
        const P = Scene3D.parametric(line);
        if (P)
            return { kind: "parametric", x: P.x, y: P.y, z: P.z, u: P.u.slice(), v: P.v.slice() };
        const body = Scene3D.conditions(line);
        if (body)
            return { kind: "body", conditions: body };
        return { kind: "equation", equation: line };
    }

    /* A curve's line, "(cos(t), sin(t), t), 0 <= t <= 2pi", as
     * `{ x, y, z, t: [from, to] }` (run from `from` to `to`); null when it
     * is no vector. */
    static pathPieces(text) {
        const P = Scene3D.parametricCurve(text);
        if (!P)
            return null;
        return { x: P.x, y: P.y, z: P.z, t: P.down ? [P.t[1], P.t[0]] : P.t.slice() };
    }

    static hasZ(text) {
        return Engine.namesIn(text).indexOf("z") >= 0;
    }

    /* The paper's calculus for a scene: no names put in (a constant stays a
     * symbol the closures read), the paper's functions written out. */
    static get symbolic() {
        return typeof Symbolic !== "undefined" && Symbolic.Available
             ? { names: new Map(), vectors: new Map(), defined: new Set() } : null;
    }

    /* A number the scene is given -- a point, a level, a gradient's place --
     * read as the plots read a formula (Compiled, then Numeric, the paper's
     * names its constants); null for what neither reads.  A text that
     * names x, y or z is no number. */
    static value(text) {
        const source = String(text).trim();
        if (!source)
            return null;
        const variable = Engine.namesIn(source).some((n) => n === "x" || n === "y" || n === "z");
        if (!variable) {
            try {
                const f = Scene3D.compiled(source);
                const v = f ? f(0, 0, 0) : null;
                if (Engine.finite(v))
                    return v;
            } catch (error) {
                return null;
            }
        }
        return null;
    }

    /* A cut's formula as a label writes it: GiAC's exact answer, linear
     * source; the formula as it is without GiAC. */
    static cutText(expression) {
        const engine = Scene3D.symbolic;
        if (engine) {
            try {
                const r = Symbolic.answer(expression, engine, {}, true);
                if (r && r.Tree)
                    return Scene3D.bars(MathAst.source(r.Tree).split(" ^ ").join("^")
                                        .split(" * ").join("*").split(" / ").join("/"));
            } catch (error) {
                /* as it is */
            }
        }
        return Scene3D.bars(expression);
    }

    /* The explicit pieces z = f(x, y) of an equation: GiAC's roots, each
     * checked in the equation (Symbolic's solve). */
    static solveForZ(equation) {
        const source = equation.indexOf("=") >= 0 ? equation : "z = " + equation;
        /* written as z = f, already solved: no call to GiAC for the
         * ordinary explicit surface (and none of its symbols to read) */
        const equal = source.indexOf("=");
        const left = source.slice(0, equal).trim();
        const right = source.slice(equal + 1).trim();
        if (new Regex(/^z$/).IsMatch(left) && right && !Scene3D.hasZ(right))
            return [right];
        const engine = Scene3D.symbolic;
        if (engine) {
            try {
                const roots = Symbolic.answer("solve(" + source + ", z)", engine, {}, true);
                if (roots && roots.Tree) {
                    const list = roots.Tree.type === "matrix" ? [].concat(...roots.Tree.rows)
                                                              : [roots.Tree];
                    const pieces = list.map((t) => MathAst.source(t));
                    if (pieces.length && !pieces.some((p) => Scene3D.hasZ(p)))
                        return pieces;
                }
            } catch (error) {
                /* no root GiAC checks */
            }
        }
        throw new Error("cannot solve " + equation + " for z");
    }

    constructor(spec) {
        this.spec = spec;
        const r = spec.range || {};
        this.x = r.x || [-3, 3];
        this.y = r.y || [-3, 3];
        this.z = r.z || [0, 6];
        this.surfaces = [];
        this.curves = [];
        this.paths = [];
        this.pathFrames = [];
        this.points = [];
        this.tangents = [];
        this.levelSets = [];
        this.dataSets = [];
        this.errors = [];
    }

    /* The points of three columns of the paper, (x, y, z) a row, the rows
     * with a value that is not real left out; an error when they are not
     * three columns of one length. */
    static columnPoints(spec) {
        const read = (text, axis) => {
            if (!text)
                throw new Error(Locale.Text("{0} is empty: data are three vectors of the paper", axis));
            const values = Compiled.paperColumn(text);
            if (!values)
                throw new Error(Locale.Text("Calculating…"));
            return values;
        };
        const xs = read(spec.x, "x"), ys = read(spec.y, "y"), zs = read(spec.z, "z");
        if (xs.length !== ys.length || xs.length !== zs.length)
            throw new Error(Locale.Text("({0}, {1}, {2}) needs three columns of one length: {3}, {4} and {5}",
                                        spec.x, spec.y, spec.z, xs.length, ys.length, zs.length));
        const out = [];
        for (let k = 0; k < xs.length; k++)
            if (xs[k] !== null && ys[k] !== null && zs[k] !== null)
                out.push([xs[k], ys[k], zs[k]]);
        return out;
    }

    /* z fitted on x and y by least squares: a plane a + b x + c y or the
     * quadratic with x², x y and y² too.  The fitted formula, its
     * coefficients rounded to six digits, and r²; an error when the points
     * do not determine it. */
    static surfaceFit(points, model) {
        const quadratic = model === "quadratic";
        const terms = quadratic ? ["", "x", "y", "x^2", "x y", "y^2"] : ["", "x", "y"];
        const fit = Data.multipleFit(points.map((q) => ({
            xs: quadratic ? [q[0], q[1], q[0] * q[0], q[0] * q[1], q[1] * q[1]] : [q[0], q[1]],
            y: q[2] })));
        if (!fit)
            throw new Error(quadratic
                ? Locale.Text("a quadratic fit needs {0} points spread over the plane", terms.length)
                : Locale.Text("a plane fit needs {0} points that are not all on one line", terms.length));
        const round = (v) => Number(v.toPrecision(6));
        let source = "";
        fit.coefficients.forEach((c, k) => {
            const v = round(c);
            if (v === 0 && k > 0)
                return;
            const size = String(Math.abs(v));
            const body = !terms[k] ? size : size === "1" ? terms[k] : size + " " + terms[k];
            source += !source ? (v < 0 ? "-" : "") + body : (v < 0 ? " - " : " + ") + body;
        });
        return { source: source || "0", coefficients: fit.coefficients.map(round), r2: fit.r2 };
    }

    /* The plot's range from its data and fits, each axis with 5% of room,
     * z taking in the fitted surfaces over x and y too; the range as it is
     * when it has none or a column is not there yet. */
    dataRange() {
        const all = [], fits = [];
        const sets = (this.spec.surfaces || []).filter((s) => s && s.kind === "fit")
                         .concat(this.spec.data || []);
        for (const s of sets) {
            try {
                const points = Scene3D.columnPoints(s);
                all.push(...points);
                if (s.kind === "fit")
                    fits.push(Scene3D.surfaceFit(points, s.model).source);
            } catch (error) {
                /* the set says why when it is built */
            }
        }
        if (!all.length)
            return;
        let xlo = Infinity, xhi = -Infinity, ylo = Infinity, yhi = -Infinity;
        for (const q of all) {
            xlo = Math.min(xlo, q[0]);
            xhi = Math.max(xhi, q[0]);
            ylo = Math.min(ylo, q[1]);
            yhi = Math.max(yhi, q[1]);
        }
        for (const source of fits) {
            const f = Scene3D.compiled(source);
            for (let i = 0; f && i <= 8; i++)
                for (let j = 0; j <= 8; j++) {
                    const x = xlo + (xhi - xlo) * i / 8, y = ylo + (yhi - ylo) * j / 8;
                    const z = f(x, y, 0);
                    if (Number.isFinite(z))
                        all.push([x, y, z]);
                }
        }
        const axis = (k) => {
            let lo = Infinity, hi = -Infinity;
            for (const q of all) {
                lo = Math.min(lo, q[k]);
                hi = Math.max(hi, q[k]);
            }
            const pad = hi > lo ? 0.05 * (hi - lo) : Math.max(1, Math.abs(lo) * 0.1);
            const nice = (v) => Number(v.toPrecision(4));
            return [nice(lo - pad), nice(hi + pad)];
        };
        this.x = axis(0);
        this.y = axis(1);
        this.z = axis(2);
    }

    /* A set of data points: dots, joined in their order when asked; the
     * points outside the range are left out. */
    dataSet(spec, index) {
        const name = spec.label || (this.dataSets.length ? "data " + (this.dataSets.length + 1) : "data");
        let points;
        try {
            points = Scene3D.columnPoints(spec);
        } catch (error) {
            this.errors.push(name + ": " + Engine.message(error));
            return;
        }
        const inside = points.filter((q) => this.inRange(q));
        this.dataSets.push({ index: index, name: name, points: inside, joined: spec.joined === true,
                             outside: points.length - inside.length,
                             color: spec.color || Scene3D.dataColors[this.dataSets.length % 4] });
    }

    inRange(q) {
        const e = 1e-9 * Math.max(this.x[1] - this.x[0], this.y[1] - this.y[0], this.z[1] - this.z[0]);
        return q[0] >= this.x[0] - e && q[0] <= this.x[1] + e && q[1] >= this.y[0] - e &&
               q[1] <= this.y[1] + e && q[2] >= this.z[0] - e && q[2] <= this.z[1] + e;
    }

    build() {
        Scene3D.closures = new Map();
        this.serial = ++Scene3D.serial;
        this.contours = new Map();
        if (this.spec.autorange === true)
            this.dataRange();
        const list = this.spec.surfaces || [];
        for (let i = 0; i < list.length; i++) {
            const s = list[i] || {};
            const kind = s.kind || "equation";
            const surface = {
                index: i, name: s.name || ("S_" + (i + 1)),
                equation: Document.plot3dSurfaceText(s), label: s.label || "",
                color: s.color || ["#3584e4", "#e5a50a", "#2ec27e", "#813d9c"][i % 4],
                domain: s.domain || "rect", pieces: [], meshes: []
            };
            if (!surface.equation) {
                surface.kind = "none";
                this.surfaces.push(surface);
                continue;
            }
            try {
                if (kind === "parametric") {
                    const P = { x: s.x || "", y: s.y || "", z: s.z || "",
                                u: (s.u || []).slice(), v: (s.v || []).slice() };
                    if (!P.x || !P.y || !P.z)
                        throw new Error("a surface is a vector of three components, X = (x, y, z)");
                    if (P.u.length !== 2 || P.v.length !== 2 || !P.u[0] || !P.u[1] ||
                        !P.v[0] || !P.v[1])
                        throw new Error("a parametric surface needs both ranges, u and v from one value to another");
                    surface.kind = "parametric";
                    surface.param = P;
                    const mesh = this.parametricMesh(P);
                    surface.meshes.push(mesh);
                    if (mesh.uncompiled)
                        surface.uncompiled = true;
                    if (typeof s.cut === "string" && s.cut.trim()) {
                        const G = Scene3D.compiled(
                            Scene3D.difference(s.cut.trim()));
                        if (!G)
                            this.errors.push(surface.name.split("_").join("") +
                                             ": G is written in plain arithmetic");
                        else {
                            surface.g = s.cut.trim();
                            surface.G = G;
                        }
                    }
                    this.surfaces.push(surface);
                    continue;
                }
                if (kind === "fit") {
                    /* drawn as the z = f(x, y) it fits: levels, cuts and
                     * tangent planes take it as they take any other */
                    const points = Scene3D.columnPoints(s);
                    const fit = Scene3D.surfaceFit(points, s.model);
                    surface.equation = "z = " + fit.source;
                    surface.domain = "rect";
                    surface.fit = { model: s.model === "quadratic" ? "quadratic" : "plane",
                                    coefficients: fit.coefficients, r2: fit.r2, n: points.length };
                    this.equationSurface(surface, surface.equation);
                    if (s.residuals === true) {
                        const f = Scene3D.compiled(fit.source);
                        surface.residuals = points
                            .filter((q) => this.inRange(q))
                            .map((q) => [q, [q[0], q[1], Math.max(this.z[0], Math.min(this.z[1],
                                                                                       f(q[0], q[1], 0)))]]);
                    }
                    this.surfaces.push(surface);
                    continue;
                }
                if (kind === "body") {
                    const body = Scene3D.bodyConstraints((s.conditions || []).join(", "));
                    if (!body)
                        throw new Error("a body is a list of inequalities, as x^2 + y^2 <= 1");
                    surface.kind = "body";
                    this.bodySurface(surface, body);
                    this.surfaces.push(surface);
                    continue;
                }
                let expression = s.equation;
                if (expression.indexOf("cases") >= 0) {
                    const converted = Engine.casesToIfSource(expression);
                    if (!converted)
                        throw new Error("a piecewise surface needs a final else row, " +
                                        "such as `; 0])`");
                    expression = converted;
                }
                this.equationSurface(surface, expression);
            } catch (error) {
                this.errors.push(surface.name.split("_").join("") + ": " + Engine.message(error));
            }
            this.surfaces.push(surface);
        }
        this.crossValues();
        for (let i = 0; i < this.surfaces.length; i++) {
            const want = (list[i] || {}).normal;
            if ((want === "n" || want === "-n") && this.surfaces[i].meshes.length)
                this.normalArrows(this.surfaces[i], want === "-n" ? -1 : 1);
        }
        this.intersections(this.spec.curves || []);
        /* each remembers its place in the list, for the dialog's highlight */
        (this.spec.points || []).forEach((p, i) => this.userPoint(p, i));
        (this.spec.data || []).forEach((d, i) => this.dataSet(d, i));
        (this.spec.paths || []).forEach((p, i) => {
            const before = this.paths.length;
            this.userPath(p);
            for (let k = before; k < this.paths.length; k++)
                this.paths[k].index = i;
        });
        const panels = this.spec.panels || [];
        panels.forEach((panel, at) => {
            if (panel.kind === "levels")
                this.levelCurves(panel, at);
        });
        if (this.spec.references && this.spec.references.extrema)
            this.surfaceExtrema();
        if (panels.some((panel) => panel.kind === "cut-y0"))
            this.cut();
        for (const plane of this.spec.tangents || [])
            this.tangentPlane(plane);
        return this;
    }

    /* A plane tangent to one surface at a point.  An explicit z = f(x, y)
     * takes x, y and gets z from f; an implicit surface F(x, y, z) = 0 or
     * a cylinder takes a point on it.  The plane is a translucent quad in
     * its own colour, clipped to the box by Plot3D, with the point marked
     * P. */
    tangentPlane(spec) {
        const index = Number(spec.of);
        const surface = this.surfaces[index];
        const sname = surface ? surface.name.split("_").join("") : "the surface";
        if (!surface || surface.kind === "none") {
            this.errors.push("the tangent plane needs a surface");
            return;
        }
        const at = Scene3D.numbers(spec.at);
        if (!at || !at.length) {
            this.errors.push("the tangent plane needs a point: x, y or x, y, z");
            return;
        }
        const span = Math.max(this.x[1] - this.x[0], this.y[1] - this.y[0],
                              this.z[1] - this.z[0]);
        let point = null, normal = null;
        if (surface.kind === "parametric") {
            if (at.length !== 2) {
                this.errors.push("the tangent plane of " + sname +
                                 " needs u, v, the parameters of the point");
                return;
            }
            const P = surface.param;
            const sub = (e) => Engine.substitute(e, { u: "x", v: "y" }, "");
            const compiled = [P.x, P.y, P.z].map((e) => Scene3D.compiled(sub(e)));
            if (!compiled.every(Boolean)) {
                this.errors.push("the parametric surface is written in plain arithmetic");
                return;
            }
            const num = (e) => {
                const f = Scene3D.compiled(sub(e));
                const value = f ? f(0, 0, 0) : null;
                return Number.isFinite(value) ? value : null;
            };
            const u0 = num(P.u[0]), u1 = num(P.u[1]);
            const v0 = Scene3D.compiled(sub(P.v[0])), v1 = Scene3D.compiled(sub(P.v[1]));
            if (!Number.isFinite(u0) || !Number.isFinite(u1) || !v0 || !v1) {
                this.errors.push("the parametric surface's ranges are not plain numbers");
                return;
            }
            const u = at[0], v = at[1];
            const a = v0 ? v0(u, 0, 0) : null, b = v1 ? v1(u, 0, 0) : null;
            if (!Number.isFinite(a) || !Number.isFinite(b) ||
                u < Math.min(u0, u1) - 1e-9 || u > Math.max(u0, u1) + 1e-9 ||
                v < Math.min(a, b) - 1e-9 || v > Math.max(a, b) + 1e-9) {
                this.errors.push("the tangent-plane point is outside the parametric domain of " + sname);
                return;
            }
            const X = (uu, vv) => [compiled[0](uu, vv, 0),
                                   compiled[1](uu, vv, 0),
                                   compiled[2](uu, vv, 0)];
            const h = 1e-5 * Math.max(1, Math.abs(u), Math.abs(v));
            const p0 = X(u, v), up = X(u + h, v), um = X(u - h, v);
            const vp = X(u, v + h), vm = X(u, v - h);
            if (!p0.every(Number.isFinite) || !up.every(Number.isFinite) ||
                !um.every(Number.isFinite) || !vp.every(Number.isFinite) ||
                !vm.every(Number.isFinite)) {
                this.errors.push("the surface has no tangent plane at (" + u + ", " + v + ")");
                return;
            }
            const du = up.map((q, k) => (q - um[k]) / (2 * h));
            const dv = vp.map((q, k) => (q - vm[k]) / (2 * h));
            const n = [du[1] * dv[2] - du[2] * dv[1],
                       du[2] * dv[0] - du[0] * dv[2],
                       du[0] * dv[1] - du[1] * dv[0]];
            if (!(Math.hypot(n[0], n[1], n[2]) > 1e-9)) {
                this.errors.push("the surface is not regular at (" + u + ", " + v + ")");
                return;
            }
            point = p0;
            normal = n;
        } else if (surface.kind === "z") {
            if (at.length !== 2) {
                this.errors.push("the tangent plane of " + sname + " needs x, y");
                return;
            }
            if (surface.pieces.length !== 1) {
                this.errors.push("the tangent plane needs one explicit piece for " + sname);
                return;
            }
            const f = Scene3D.compiled(surface.pieces[0]);
            if (!f) {
                this.errors.push("the surface is written in plain arithmetic");
                return;
            }
            const x = at[0], y = at[1];
            const z = f(x, y, 0);
            const g = Number.isFinite(z) ? Scene3D.gradient2(f, x, y) : null;
            if (!Number.isFinite(z) || !g || !g.every(Number.isFinite)) {
                this.errors.push("the surface has no tangent plane at " +
                                 Scene3D.triple([x, y, Number.isFinite(z) ? z : 0]));
                return;
            }
            point = [x, y, z];
            normal = [-g[0], -g[1], 1];
        } else if (surface.kind === "implicit" || surface.kind === "cylinder") {
            if (at.length !== 3) {
                this.errors.push("the tangent plane of " + sname +
                                 " needs x, y, z on the surface");
                return;
            }
            const F = surface.F || surface.G;
            if (!F) {
                this.errors.push("the surface is written in plain arithmetic");
                return;
            }
            const p = at.slice(0, 3);
            const residual = F(p[0], p[1], p[2]);
            const g = residual === null || !Number.isFinite(residual)
                    ? null : Scene3D.gradient(F, p);
            const len = g ? Math.hypot(g[0], g[1], g[2]) : 0;
            if (!g || !(len > 1e-9) || !Number.isFinite(len)) {
                this.errors.push("the surface has no tangent plane at " +
                                 Scene3D.triple(p));
                return;
            }
            if (Math.abs(residual) > 1e-4 * Math.max(1, span)) {
                this.errors.push("the tangent-plane point is not on " + sname);
                return;
            }
            point = p;
            normal = g;
        } else {
            this.errors.push("the tangent plane is for z = f(x, y) or an implicit surface");
            return;
        }
        const len = Math.hypot(normal[0], normal[1], normal[2]);
        const n = [normal[0] / len, normal[1] / len, normal[2] / len];
        /* A square in the plane, large enough to be clipped to the box. */
        const cross = (a, b) => [a[1] * b[2] - a[2] * b[1],
                                 a[2] * b[0] - a[0] * b[2],
                                 a[0] * b[1] - a[1] * b[0]];
        const norm = (v) => {
            const l = Math.hypot(v[0], v[1], v[2]) || 1;
            return [v[0] / l, v[1] / l, v[2] / l];
        };
        const ref = Math.abs(n[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
        const u = norm(cross(ref, n));
        const v = norm(cross(n, u));
        const R = 2 * Math.max(span, 1);
        const corner = (su, sv) => [point[0] + R * (su * u[0] + sv * v[0]),
                                    point[1] + R * (su * u[1] + sv * v[1]),
                                    point[2] + R * (su * u[2] + sv * v[2])];
        const rows = [[corner(-1, -1), corner(-1, 1)],
                      [corner(1, -1), corner(1, 1)]];
        const label = String(spec.label || "T");
        const plane = {
            index: -1, name: label, equation: "", label: "",
            color: ["#e66100", "#f9a03f", "#b34700"][this.tangents.length % 3],
            kind: "tangent", sourceName: surface.name,
            sourceLabel: surface.label || "", atText: Scene3D.triple(point),
            pieces: [], meshes: [{ rows: rows, param: true }]
        };
        this.surfaces.push(plane);
        this.tangents.push({ of: index, at: point, atText: plane.atText,
                             normal: n, label: label, normalLine: spec.normal === true,
                             sourceName: surface.name,
                             surfaceAt: this.surfaces.length - 1 });
        this.points.push({ label: this.tangents.length === 1 ? "P" : "P" + this.tangents.length,
                           at: point, kind: "point", priority: 3,
                           color: plane.color });
    }

    /* The scene as plain data for another context: a closure travels as its
     * source (and `fromData` compiles it again), `contours` is the build's
     * cache and does not travel, and `parts` (which only the build reads)
     * would duplicate the meshes.  The scene is a tree, so JSON does the
     * walk. */
    toData() {
        const text = JSON.stringify(this, (key, value) => {
            if (typeof value === "function")
                return value.source ? { $fn: value.source } : null;
            if (value instanceof Map)
                return null;
            if (key === "spec" || key === "contours" || key === "serial" ||
                key === "parts")
                return undefined;
            return value;
        });
        return { format: "scene3d/1", scene: JSON.parse(text) };
    }

    /* The inverse: closures by source, a fresh serial for the window's
     * bitmaps, and the empty build cache.  `Compiled.functions` must already
     * be the paper's (the window prepares it before restoring). */
    static fromData(data) {
        const source = data && data.scene ? data.scene : data;
        if (!source || typeof source !== "object" || !Array.isArray(source.surfaces))
            throw new Error("not a 3D scene");
        const restore = (value) => {
            if (!value || typeof value !== "object")
                return value;
            if (Array.isArray(value)) {
                for (let i = 0; i < value.length; i++)
                    value[i] = restore(value[i]);
                return value;
            }
            if (value.$fn !== undefined)
                return Scene3D.compiled(value.$fn);
            for (const key in value)
                value[key] = restore(value[key]);
            return value;
        };
        const scene = new Scene3D({});
        for (const key in source)
            scene[key] = restore(source[key]);
        scene.spec = null;
        scene.contours = new Map();
        scene.serial = ++Scene3D.serial;
        return scene;
    }

    /* "x^2 + y^2 <= 1, 0 <= z <= sqrt(x^2 + y^2)": a body, as the guides
     * write "the boundary of the body defined by …", a list of inequalities
     * (a chain such as 0 <= z <= 1 is two).  Each is `{ lhs, rhs }` for
     * lhs − rhs <= 0 (<, <=, ≤; >, >=, ≥ swap the sides); null when the
     * text has no comparison sign, an error when a piece of it is no
     * inequality. */
    static bodyConstraints(text) {
        const parsed = Scene3D.inequalities(text);
        if (!parsed)
            return null;
        const out = [];
        for (const chain of parsed) {
            const exprs = chain.exprs, ops = chain.ops;
            for (let k = 0; k < ops.length; k++) {
                const less = ops[k][0] === "<" || ops[k] === "≤";
                /* strict, < or >: a 2D region draws its edge dashed */
                const strict = ops[k] === "<" || ops[k] === ">";
                out.push(less ? { lhs: exprs[k], rhs: exprs[k + 1], strict: strict }
                              : { lhs: exprs[k + 1], rhs: exprs[k], strict: strict });
            }
        }
        return out;
    }

    /* The comma list of a body or a region, each piece a chain of
     * comparisons `{ exprs, ops }`; null when the text has no comparison
     * sign at the top, an error when a piece is no inequality. */
    static inequalities(text) {
        const t = String(text);
        /* comparisons inside a call's parentheses, brackets or braces belong
         * to that call (if(), cases(...)), not to an inequality list */
        let top = false, depth = 0;
        for (let i = 0; i < t.length; i++) {
            const c = t[i];
            if (c === "(" || c === "[" || c === "{")
                depth++;
            else if (c === ")" || c === "]" || c === "}")
                depth--;
            else if (depth === 0 && "<>≤≥".indexOf(c) >= 0) {
                top = true;
                break;
            }
        }
        if (!top)
            return null;
        const sign = (q, i) => q.slice(i, i + 2) === "<=" || q.slice(i, i + 2) === ">=" ? 2
                             : "<>≤≥".indexOf(q[i]) >= 0 ? 1 : 0;
        const out = [];
        for (const part of Scene3D.splitTop(t, (q, i) => q[i] === "," ? 1 : 0)) {
            if (!part.trim())
                continue;
            const exprs = [], ops = [];
            let depth = 0, from = 0;
            for (let i = 0; i < part.length; i++) {
                const c = part[i];
                if (c === "(" || c === "[") depth++;
                else if (c === ")" || c === "]") depth--;
                else if (depth === 0) {
                    const n = sign(part, i);
                    if (n > 0) {
                        exprs.push(part.slice(from, i).trim());
                        ops.push(part.slice(i, i + n));
                        from = i + n;
                        i += n - 1;
                    }
                }
            }
            exprs.push(part.slice(from).trim());
            if (!ops.length || exprs.some((e) => !e || e.indexOf("=") >= 0))
                throw new Error("a body is a list of inequalities, as x^2 + y^2 <= 1, 0 <= z <= 2, not " +
                                part.trim());
            out.push({ exprs: exprs, ops: ops });
        }
        return out;
    }

    /* The boundary of a body: each inequality g <= 0 gives the surface
     * g = 0 (an equation surface like any other), and its meshes keep the
     * other inequalities' compiled g, which Plot3D trims them by, so a
     * piece is drawn only where the body is.  ∇g points out of the body.
     * The edges where two pieces meet are their intersection curve, where
     * the other inequalities hold. */
    bodySurface(surface, constraints) {
        const Gs = constraints.map((c) => Scene3D.compiled("(" + c.lhs + ") - (" + c.rhs + ")"));
        if (Gs.some((g) => !g))
            throw new Error("a body is written in plain arithmetic (no units or defined functions)");
        surface.constraints = constraints;
        surface.parts = [];
        for (let i = 0; i < constraints.length; i++) {
            const c = constraints[i];
            const part = { index: surface.index, name: surface.name, equation: c.lhs + " = " + c.rhs,
                           domain: "rect", pieces: [], meshes: [], constraint: i };
            try {
                this.equationSurface(part, part.equation);
            } catch (error) {
                /* an inequality whose surface misses the range adds nothing */
                if (Engine.message(error).indexOf("no point of") === 0)
                    continue;
                throw error;
            }
            part.G = Gs[i];
            const others = Gs.filter((g, j) => j !== i);
            for (const mesh of part.meshes) {
                for (const m of mesh.draft ? [mesh, mesh.draft] : [mesh]) {
                    m.keep = others;
                    m.G = Gs[i];
                }
                surface.meshes.push(mesh);
            }
            surface.parts.push(part);
        }
        if (!surface.meshes.length)
            throw new Error("no point of the body's boundary inside the range");
        /* the edges, on the two pieces and inside the others */
        const curves = this.curves, errors = this.errors;
        const span = Math.max(this.x[1] - this.x[0], this.y[1] - this.y[0], this.z[1] - this.z[0]);
        surface.edges = [];
        for (let a = 0; a < surface.parts.length; a++)
            for (let b = a + 1; b < surface.parts.length; b++) {
                this.curves = [];
                this.errors = [];
                const A = surface.parts[a], B = surface.parts[b];
                this.equationIntersection(A, B);
                const rest = Gs.filter((g, j) => j !== A.constraint && j !== B.constraint);
                const inside = (q) => rest.every((g) => {
                    const v = g(q[0], q[1], q[2]);
                    return v !== null && v <= 1e-7 * span;
                });
                for (const curve of this.curves) {
                    const points = curve.closed ? curve.points.concat([curve.points[0]]) : curve.points;
                    let run = [];
                    for (const q of points) {
                        if (inside(q)) {
                            run.push(q);
                        } else {
                            if (run.length >= 2)
                                surface.edges.push(run);
                            run = [];
                        }
                    }
                    if (run.length >= 2)
                        surface.edges.push(run);
                }
            }
        this.curves = curves;
        this.errors = errors;
    }

    /* A surface given by an equation, its kind and meshes in `surface`:
     * explicit when GiAC solves it for z in one piece, a cylinder
     * without z, implicit otherwise (when it compiles).  Throws what is
     * wrong with it. */
    equationSurface(surface, equation) {
        let pieces = null, failure = null;
        if (surface.domain !== "implicit" && Scene3D.hasZ(equation)) {
            try {
                pieces = Scene3D.solveForZ(equation);
            } catch (error) {
                failure = error;
            }
        }
        /* Implicit when asked for, or when z has no single explicit
         * piece: two branches meet in a seam the explicit meshes
         * leave ragged, and the curve would break there. */
        const F = Scene3D.compiled(Scene3D.difference(equation));
        /* lhs − rhs, compiled: Plot3D cuts the other surfaces'
         * polygons where it changes sign */
        if (F)
            surface.G = F;
        if (surface.domain === "implicit" ||
            (Scene3D.hasZ(equation) && (!pieces || pieces.length > 1) && F)) {
            if (!F)
                throw new Error("an implicit surface is written in plain arithmetic " +
                                "(no units or defined functions)");
            surface.kind = "implicit";
            surface.g = Scene3D.difference(equation);
            surface.F = F;
            const mesh = this.implicitMesh(F, Scene3D.implicitCells);
            if (!mesh.triangles.length)
                throw new Error("no point of " + equation + " inside the range");
            /* coarser, for a preview that turns while it is dragged */
            mesh.draft = this.implicitMesh(F, Scene3D.draftCells);
            surface.meshes.push(mesh);
        } else if (Scene3D.hasZ(equation)) {
            if (!pieces)
                throw failure;
            surface.kind = "z";
            surface.pieces = pieces;
            for (const f of surface.pieces)
                surface.meshes.push(this.explicitMesh(f, surface.domain));
        } else {
            surface.kind = "cylinder";
            surface.g = Scene3D.difference(equation);
            const chains = this.contour(surface.g, null);
            for (const chain of chains)
                surface.meshes.push(this.cylinderMesh(chain));
            surface.trace = chains;
        }
    }

    /* Each mesh's points against every other drawn surface's G, for
     * Plot3D to cut a polygon where a surface crosses it.  They do not
     * depend on the view, so the cached scene keeps them and a turn of the
     * figure does not evaluate them again. */
    crossValues() {
        for (const surface of this.surfaces)
            for (const mesh of surface.meshes)
                for (const m of mesh.draft ? [mesh, mesh.draft] : [mesh]) {
                    const at = (G) => m.rows
                        ? m.rows.map((row) => row.map((q) => q[2] === null ? NaN : G(q[0], q[1], q[2])))
                        : m.vertices.map((q) => G(q[0], q[1], q[2]));
                    /* a body's piece: the other inequalities, to trim it by */
                    if (m.keep)
                        m.inside = m.keep.map((G) => ({ G: G, values: at(G) }));
                    m.cross = [];
                    for (const other of this.surfaces) {
                        if (other === surface || typeof other.G !== "function" || !other.meshes.length)
                            continue;
                        const G = other.G;
                        m.cross.push({
                            G: G,
                            values: m.rows
                                ? m.rows.map((row) => row.map((q) => q[2] === null ? NaN : G(q[0], q[1], q[2])))
                                : m.vertices.map((q) => G(q[0], q[1], q[2]))
                        });
                    }
                }
    }

    /* Where a surface's normals are drawn, and which way: nine points
     * spread over each mesh (a grid's rows and columns at a sixth, a half
     * and five sixths; an implicit mesh's vertices farthest apart), with
     * the unit normal there.  n is X_u × X_v for a parametric surface (the
     * grid's own directions, which keep that orientation: t runs v the same
     * way at every u) and ∇(left side − right side) for an equation, so a
     * sphere's points out and z = f's up; one with no compiled `G` is the
     * grid's, up.  `sign` −1 turns them. */
    normalArrows(surface, sign) {
        if (surface.kind === "body") {
            this.bodyNormals(surface, sign);
            return;
        }
        const F = surface.kind === "parametric" ? null : surface.G;
        const box = (q) => q && q[2] !== null &&
            q[0] >= this.x[0] && q[0] <= this.x[1] && q[1] >= this.y[0] && q[1] <= this.y[1] &&
            q[2] >= this.z[0] && q[2] <= this.z[1];
        const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
        const out = [];
        const add = (at, n) => {
            const len = n ? Math.hypot(n[0], n[1], n[2]) : 0;
            if (len > 0 && Number.isFinite(len))
                out.push({ at: at, n: [sign * n[0] / len, sign * n[1] / len, sign * n[2] / len] });
        };
        const fractions = [1 / 6, 1 / 2, 5 / 6];
        for (const mesh of surface.meshes) {
            if (mesh.rows) {
                const rows = mesh.rows, nI = rows.length, nJ = rows[0].length;
                for (const fi of fractions)
                    for (const fj of fractions) {
                        const i = Math.round(fi * (nI - 1)), j = Math.round(fj * (nJ - 1));
                        const q = rows[i][j];
                        if (!box(q))
                            continue;
                        if (F) {
                            add(q, Scene3D.gradient(F, q));
                            continue;
                        }
                        const a = rows[Math.min(i + 1, nI - 1)][j], b = rows[Math.max(i - 1, 0)][j];
                        const c = rows[i][Math.min(j + 1, nJ - 1)], d = rows[i][Math.max(j - 1, 0)];
                        if (a[2] === null || b[2] === null || c[2] === null || d[2] === null)
                            continue;
                        const du = sub(a, b), dv = sub(c, d);
                        add(q, [du[1] * dv[2] - du[2] * dv[1], du[2] * dv[0] - du[0] * dv[2],
                                du[0] * dv[1] - du[1] * dv[0]]);
                    }
            } else if (mesh.vertices && F) {
                const vs = mesh.vertices.filter(box);
                if (!vs.length)
                    continue;
                /* farthest point sampling, from the vertex highest up */
                let first = 0;
                for (let k = 1; k < vs.length; k++)
                    if (vs[k][2] > vs[first][2])
                        first = k;
                const chosen = [vs[first]];
                const near = vs.map((v) => Scene3D.distance(v, vs[first]));
                while (chosen.length < 9 && chosen.length < vs.length) {
                    let best = 0;
                    for (let k = 1; k < vs.length; k++)
                        if (near[k] > near[best])
                            best = k;
                    chosen.push(vs[best]);
                    for (let k = 0; k < vs.length; k++)
                        near[k] = Math.min(near[k], Scene3D.distance(vs[k], vs[best]));
                }
                for (const q of chosen)
                    add(q, Scene3D.gradient(F, q));
            }
        }
        surface.normals = out;
    }

    /* A body's outward normals (∇g of each piece's inequality g <= 0),
     * four per piece, at its points where the body is, farthest apart. */
    bodyNormals(surface, sign) {
        const span = Math.max(this.x[1] - this.x[0], this.y[1] - this.y[0], this.z[1] - this.z[0]);
        const box = (q) => q && q[2] !== null &&
            q[0] >= this.x[0] && q[0] <= this.x[1] && q[1] >= this.y[0] && q[1] <= this.y[1] &&
            q[2] >= this.z[0] && q[2] <= this.z[1];
        const out = [];
        for (const mesh of surface.meshes) {
            const points = mesh.rows ? [].concat(...mesh.rows) : mesh.vertices;
            const vs = points.filter((q) => box(q) && mesh.keep.every((g) => {
                const v = g(q[0], q[1], q[2]);
                return v !== null && v <= 1e-7 * span;
            }));
            if (!vs.length)
                continue;
            /* Points well inside the piece, away from the other pieces (an
             * arrow at a corner belongs to no face): each candidate's
             * distance to the nearest other inequality, −g/|∇g|, and those
             * at a quarter of the largest at least; the most inside first,
             * then farthest point sampling. */
            const step = Math.max(1, Math.floor(vs.length / 600));
            const scored = [];
            for (let k = 0; k < vs.length; k += step) {
                const q = vs[k];
                let d = Infinity;
                for (const g of mesh.keep) {
                    const grad = Scene3D.gradient(g, q);
                    const len = grad ? Math.hypot(grad[0], grad[1], grad[2]) : 0;
                    if (len > 0)
                        d = Math.min(d, -g(q[0], q[1], q[2]) / len);
                }
                scored.push({ q: q, d: d });
            }
            const deepest = Math.max(...scored.map((c) => c.d));
            const deep = scored.filter((c) => c.d >= 0.25 * deepest);
            deep.sort((a, b) => b.d - a.d);
            vs.length = 0;
            for (const c of deep)
                vs.push(c.q);
            if (!vs.length)
                continue;
            const first = 0;
            const chosen = [vs[first]];
            const near = vs.map((v) => Scene3D.distance(v, vs[first]));
            while (chosen.length < 4 && chosen.length < vs.length) {
                let best = 0;
                for (let k = 1; k < vs.length; k++)
                    if (near[k] > near[best])
                        best = k;
                if (!(near[best] > 0))
                    break;
                chosen.push(vs[best]);
                for (let k = 0; k < vs.length; k++)
                    near[k] = Math.min(near[k], Scene3D.distance(vs[k], vs[best]));
            }
            for (const q of chosen) {
                const n = Scene3D.gradient(mesh.G, q);
                const len = n ? Math.hypot(n[0], n[1], n[2]) : 0;
                if (len > 0)
                    out.push({ at: q, n: [sign * n[0] / len, sign * n[1] / len, sign * n[2] / len] });
            }
        }
        surface.normals = out;
    }

    /* The panel's cut with the plane y = 0: each explicit piece sampled
     * along x, and its equation there as GiAC simplifies it (`cutText`). */
    cut() {
        this.cuts = [];
        for (const surface of this.surfaces) {
            if (surface.kind === "implicit") {
                /* F(x, 0, z) = 0 in the xz rectangle; the chains in one
                 * list, a null z between two */
                const F = surface.F;
                const points = [];
                for (const chain of Scene3D.levelSet((x, z) => F(x, 0, z), this.x, this.z, 120)) {
                    if (points.length)
                        points.push([chain.points[0][0], null]);
                    for (const q of chain.points)
                        points.push(q);
                    if (chain.closed)
                        points.push(chain.points[0]);
                }
                const text = Scene3D.cutText(Engine.substitute(surface.g, { y: "0" }, ""));
                if (points.length)
                    this.cuts.push({ surface: surface.index, color: surface.color,
                                     name: surface.name, text: text, math: text + " = 0",
                                     points: points });
                continue;
            }
            if (surface.kind !== "z")
                continue;
            const span = Math.max(1e-9, this.z[1] - this.z[0]);
            const dx = Math.max(1e-9, (this.x[1] - this.x[0]) * 1e-6);
            const dy = Math.max(1e-9, (this.y[1] - this.y[0]) * 1e-6);
            for (const piece of surface.pieces) {
                const xs = [], at = [];
                for (let j = 0; j <= 200; j++) {
                    const x = this.x[0] + (this.x[1] - this.x[0]) * j / 200;
                    xs.push(x);
                    at.push(Scene3D.at(x, 0));
                }
                const z = Scene3D.evaluate(piece, at);
                const text = Scene3D.cutText(Engine.substitute(piece, { y: "0" }, ""));
                this.cuts.push({ surface: surface.index, color: surface.color,
                                 name: surface.name, text: text,
                                 points: xs.map((x, j) =>
                                     [x, Number.isFinite(z[j]) ? z[j]
                                         : Scene3D.filled(piece, x, 0, dx, dy, span)]) });
            }
        }
    }

    /* z = f(x, y) over the range, or over a disc around the z axis. */
    explicitMesh(f, domain) {
        const rows = [];
        const points = [];
        /* Compiled, a point costs nothing and a finer mesh draws a smooth
         * peak and silhouette; otherwise it stays coarse. */
        const fine = Scene3D.compiled(f) !== null;
        let nu = fine ? 64 : 32, nv = nu;
        const disc = domain === "disc" || (domain && domain.type === "disc");
        if (disc) {
            const cx = domain.center ? domain.center[0] : 0;
            const cy = domain.center ? domain.center[1] : 0;
            const radius = domain.radius ||
                Math.min(this.x[1] - cx, cx - this.x[0], this.y[1] - cy, cy - this.y[0]);
            nu = fine ? 32 : 16;
            nv = fine ? 96 : 48;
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
        /* A sample the expression leaves undefined is not always a hole: a
         * removable singularity has a limit (`filled`), and the surface is
         * whole there. */
        const width = nv + 1;
        const span = Math.max(1e-9, this.z[1] - this.z[0]);
        const dx = Math.max(1e-9, (this.x[1] - this.x[0]) * 1e-6);
        const dy = Math.max(1e-9, (this.y[1] - this.y[0]) * 1e-6);
        const finite = (i, j) => i >= 0 && i <= nu && j >= 0 && j <= nv &&
            Number.isFinite(z[i * width + j]);
        let k = 0;
        for (let i = 0; i <= nu; i++) {
            const row = [];
            for (let j = 0; j <= nv; j++, k++) {
                let value = z[k];
                if (!Number.isFinite(value)) {
                    /* Only at the edge of a hole: two more evaluations at
                     * every point of a broad undefined region is not worth
                     * it, and that region has no limit to fill. */
                    if (finite(i - 1, j) || finite(i + 1, j) ||
                        finite(i, j - 1) || finite(i, j + 1))
                        value = Scene3D.filled(f, points[k][0], points[k][1],
                                               dx, dy, span);
                }
                row.push([points[k][0], points[k][1],
                          Number.isFinite(value) ? value : null]);
            }
            rows.push(row);
        }
        return { rows: rows, f: f, disc: disc };
    }

    /* A sample the expression leaves undefined.  **A removable singularity
     * is filled; a pole or a jump stays a hole.**  The two sides of the point
     * are sampled well inside the cell: when they agree -- sin(x)/x at 0 is
     * 1 from either side -- their mean is the limit the grid cannot ask for;
     * 1/x and sign(x) keep the two sides apart.  x is tried first and then y,
     * so a singularity along one line is filled even when the surface varies
     * quickly the other way. */
    static filled(f, x, y, dx, dy, span) {
        const sides = (a, b) => {
            const values = Scene3D.evaluate(f, [a, b]);
            const p = values[0], q = values[1];
            if (!Number.isFinite(p) || !Number.isFinite(q))
                return null;
            if (Math.abs(p - q) > 1e-3 * span)
                return null;
            return (p + q) / 2;
        };
        const alongX = sides({ x: x + dx, y: y }, { x: x - dx, y: y });
        if (alongX !== null)
            return alongX;
        return sides({ x: x, y: y + dy }, { x: x, y: y - dy });
    }

    /* X = F(u, v) over its domain: u in steps between two numbers, and v
     * in steps between its bounds at that u, so a domain like 0 <= v <= u
     * is a grid all the same.  The components are compiled with u and v in
     * the places of x and y (a name the paper defines becomes a constant,
     * as everywhere; `u` read alone would be a unit). */
    parametricMesh(P) {
        const sub = (e) => Engine.substitute(e, { u: "x", v: "y" }, "");
        const components = [sub(P.x), sub(P.y), sub(P.z)];
        if (components.some((e) => Engine.namesIn(e).some((n) =>
                Catalog.units.some((unit) => unit.symbol === n))))
            throw new Error("a parametric surface's components cannot carry units");
        const plain = "a parametric surface's ranges are written in plain " +
                      "arithmetic (no units or defined functions)";
        const number = (e) => {
            if (Engine.namesIn(e).some((n) => n === "u" || n === "v"))
                throw new Error("the range of u is two numbers: " + e);
            const f = Scene3D.compiled(e);
            const value = f ? f(0, 0, 0) : null;
            if (!Number.isFinite(value))
                throw new Error("not a number: " + e);
            return value;
        };
        const bound = (e) => {
            if (Engine.namesIn(e).indexOf("v") >= 0)
                throw new Error("the range of v may depend on u, not on v: " + e);
            const f = Scene3D.compiled(sub(e));
            if (!f)
                throw new Error(plain);
            return f;
        };
        const u0 = number(P.u[0]), u1 = number(P.u[1]);
        const v0 = bound(P.v[0]), v1 = bound(P.v[1]);
        /* Most ranges are numbers: keep them out of the per-point path */
        const v0const = Engine.namesIn(P.v[0]).indexOf("u") < 0;
        const v1const = Engine.namesIn(P.v[1]).indexOf("u") < 0;
        const v0value = v0const ? v0(0, 0, 0) : 0;
        const v1value = v1const ? v1(0, 0, 0) : 0;
        if (!(u1 > u0))
            throw new Error("u runs from the smaller value to the larger");
        const nu = Scene3D.paramCells, nv = Scene3D.paramCells;
        /* The grid is evaluated in batches, one component at a time
         * (`Scene3D.evaluate`). */
        const points = [], ok = [];
        for (let i = 0; i <= nu; i++) {
            const u = u0 + (u1 - u0) * i / nu;
            const a = v0const ? v0value : v0(u, 0, 0);
            const b = v1const ? v1value : v1(u, 0, 0);
            for (let j = 0; j <= nv; j++) {
                const v = a + (b - a) * j / nv;
                points.push({ x: u, y: v });
                ok.push(Number.isFinite(a) && Number.isFinite(b));
            }
        }
        const xv = Scene3D.evaluate(components[0], points);
        const yv = Scene3D.evaluate(components[1], points);
        const zv = Scene3D.evaluate(components[2], points);
        const rows = [];
        let at = 0;
        for (let i = 0; i <= nu; i++) {
            const row = [];
            for (let j = 0; j <= nv; j++) {
                const x = xv[at], y = yv[at], z = zv[at];
                row.push(ok[at] && Number.isFinite(x) && Number.isFinite(y) &&
                         Number.isFinite(z) ? [x, y, z] : [0, 0, null]);
                at++;
            }
            rows.push(row);
        }
        const compiled = components.map((e) => Scene3D.compiled(e));
        const direct = compiled.every(Boolean);
        const cache = new Map();
        const pointAt = (s, t) => {
            const u = u0 + (u1 - u0) * s;
            const a = v0const ? v0value : v0(u, 0, 0);
            const b = v1const ? v1value : v1(u, 0, 0);
            if (!Number.isFinite(a) || !Number.isFinite(b))
                return null;
            const v = a + (b - a) * t;
            if (direct) {
                const x = compiled[0](u, v, 0), y = compiled[1](u, v, 0),
                      z = compiled[2](u, v, 0);
                return Number.isFinite(x) && Number.isFinite(y) &&
                       Number.isFinite(z) ? [x, y, z] : null;
            }
            const key = u + "|" + v;
            if (cache.has(key))
                return cache.get(key);
            const values = components.map((e) =>
                Scene3D.evaluate(e, [{ x: u, y: v }])[0]);
            const result = values.every((q) => Number.isFinite(q))
                         ? values : null;
            cache.set(key, result);
            return result;
        };
        return { rows: rows, param: true, at: pointAt,
                 uncompiled: !direct };
    }

    /* A curve G(x, y) = 0 of the xy plane, raised over the z range. */
    cylinderMesh(chain) {
        const rows = [];
        /* Tall quads are enough: Plot3D cuts a quad where another surface
         * crosses it, so the painter's order no longer errs by a quad there. */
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

    /* F(x, y, z) = 0 inside the range box, by marching tetrahedra: the box
     * is cut in cubes, `cells` along its longest side, each cube in six
     * tetrahedra around its main diagonal, and a tetrahedron that F changes
     * sign on gives one triangle or two.  A vertex sits on a grid edge or
     * diagonal and is shared through its key, so the mesh is connected and
     * the curve can be followed across it.  Each vertex is then moved onto
     * F = 0 by a Newton step along the gradient, and the unit gradient there
     * is its normal, for the shading. */
    implicitMesh(F, cells) {
        const lo = [this.x[0], this.y[0], this.z[0]];
        const span = [this.x[1] - this.x[0], this.y[1] - this.y[0], this.z[1] - this.z[0]];
        const longest = span[0] > span[1] ? (span[0] > span[2] ? span[0] : span[2])
                                          : (span[1] > span[2] ? span[1] : span[2]);
        const n = span.map((s) => Math.max(6, Math.round(cells * s / longest)));
        const NY = n[1] + 1, NZ = n[2] + 1, total = (n[0] + 1) * NY * NZ;
        const axis = (a) => {
            const out = [];
            for (let i = 0; i <= n[a]; i++)
                out.push(lo[a] + span[a] * i / n[a]);
            return out;
        };
        const xs = axis(0), ys = axis(1), zs = axis(2);
        const v = [], ok = [];
        for (let i = 0; i <= n[0]; i++)
            for (let j = 0; j < NY; j++)
                for (let k = 0; k < NZ; k++) {
                    const value = F(xs[i], ys[j], zs[k]);
                    v.push(value === null ? 0 : value);
                    ok.push(value !== null);
                }
        const corner = [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0],
                        [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]];
        const offset = corner.map((d) => (d[0] * NY + d[1]) * NZ + d[2]);
        const tets = [[0, 5, 1, 6], [0, 1, 2, 6], [0, 2, 3, 6],
                      [0, 3, 7, 6], [0, 7, 4, 6], [0, 4, 5, 6]];
        const vertices = [], keyOf = new Map(), triangles = [];
        const vertex = (a, b) => {
            const key = a < b ? a * total + b : b * total + a;
            const known = keyOf.get(key);
            if (known !== undefined)
                return known;
            const t = v[a] / (v[a] - v[b]);
            const ka = a % NZ, ja = Math.floor(a / NZ) % NY, ia = Math.floor(a / (NY * NZ));
            const kb = b % NZ, jb = Math.floor(b / NZ) % NY, ib = Math.floor(b / (NY * NZ));
            keyOf.set(key, vertices.length);
            vertices.push([xs[ia] + (xs[ib] - xs[ia]) * t, ys[ja] + (ys[jb] - ys[ja]) * t,
                           zs[ka] + (zs[kb] - zs[ka]) * t]);
            return vertices.length - 1;
        };
        const c = [0, 0, 0, 0, 0, 0, 0, 0], ins = [0, 0, 0, 0], outs = [0, 0, 0, 0];
        for (let i = 0; i < n[0]; i++)
            for (let j = 0; j < n[1]; j++)
                for (let k = 0; k < n[2]; k++) {
                    const base = (i * NY + j) * NZ + k;
                    let defined = true, negative = 0;
                    for (let q = 0; q < 8; q++) {
                        c[q] = base + offset[q];
                        if (!ok[c[q]])
                            defined = false;
                        else if (v[c[q]] < 0)
                            negative++;
                    }
                    if (!defined || negative === 0 || negative === 8)
                        continue;
                    for (const t of tets) {
                        let ni = 0, no = 0;
                        for (let q = 0; q < 4; q++) {
                            const g = c[t[q]];
                            if (v[g] < 0) ins[ni++] = g; else outs[no++] = g;
                        }
                        if (ni === 1)
                            triangles.push([vertex(ins[0], outs[0]), vertex(ins[0], outs[1]),
                                            vertex(ins[0], outs[2])]);
                        else if (ni === 3)
                            triangles.push([vertex(outs[0], ins[0]), vertex(outs[0], ins[1]),
                                            vertex(outs[0], ins[2])]);
                        else if (ni === 2) {
                            const a = vertex(ins[0], outs[0]), b = vertex(ins[0], outs[1]);
                            const d = vertex(ins[1], outs[1]), e = vertex(ins[1], outs[0]);
                            triangles.push([a, b, d], [a, d, e]);
                        }
                    }
                }
        /* Onto the surface, staying in the box and within a cell. */
        const cell = longest / cells, normals = [];
        const inside = (q) => q[0] >= this.x[0] && q[0] <= this.x[1] && q[1] >= this.y[0] &&
                              q[1] <= this.y[1] && q[2] >= this.z[0] && q[2] <= this.z[1];
        for (let i = 0; i < vertices.length; i++) {
            const p = vertices[i];
            let g = Scene3D.gradient(F, p);
            const f = F(p[0], p[1], p[2]);
            if (g && f !== null) {
                const gg = g[0] * g[0] + g[1] * g[1] + g[2] * g[2];
                if (gg > 0) {
                    const s = f / gg;
                    const q = [p[0] - s * g[0], p[1] - s * g[1], p[2] - s * g[2]];
                    if (inside(q) && Math.abs(s) * Math.sqrt(gg) < cell) {
                        vertices[i] = q;
                        g = Scene3D.gradient(F, q) || g;
                    }
                }
            }
            const len = g ? Math.hypot(g[0], g[1], g[2]) : 0;
            normals.push(len > 0 ? [g[0] / len, g[1] / len, g[2] / len] : null);
        }
        return { vertices: vertices, triangles: triangles, normals: normals };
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

    /* A result writes abs(x) as |x| (`Symbolic.text`), which the key's
     * typesetter does not
     * read; a bar pair with no bar inside becomes abs(). */
    static bars(text) {
        return Scene3D.barPattern.Replace(String(text), "abs($1)");
    }

    /* f(u, v) = 0 in a rectangle, for a compiled f: marching squares on an
     * n × n grid, each crossing bisected on its edge, joined in chains. */
    static levelSet(f, ur, vr, n, rounds) {
        const us = [], vs = [], grid = [];
        for (let i = 0; i <= n; i++) {
            us.push(ur[0] + (ur[1] - ur[0]) * i / n);
            vs.push(vr[0] + (vr[1] - vr[0]) * i / n);
        }
        for (let i = 0; i <= n; i++) {
            const row = [];
            for (let j = 0; j <= n; j++)
                row.push(f(us[i], vs[j]));
            grid.push(row);
        }
        const points = new Map(), segments = [];
        const edge = (key, i0, j0, i1, j1) => {
            if (!points.has(key)) {
                let a = [us[i0], vs[j0]], b = [us[i1], vs[j1]], fa = grid[i0][j0];
                for (let it = 0; it < (rounds || 40); it++) {
                    const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
                    const fm = f(m[0], m[1]);
                    if (fm === null)
                        break;
                    if ((fm >= 0) === (fa >= 0)) { a = m; fa = fm; } else b = m;
                }
                points.set(key, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]);
            }
            return key;
        };
        const N = n + 1;
        for (let i = 0; i < n; i++)
            for (let j = 0; j < n; j++) {
                const a = grid[i][j], b = grid[i + 1][j], c = grid[i + 1][j + 1], d = grid[i][j + 1];
                if (a === null || b === null || c === null || d === null)
                    continue;
                const sa = a >= 0, sb = b >= 0, sc = c >= 0, sd = d >= 0;
                const cut = [];
                /* horizontal edges are keyed i·N + j, vertical ones after them */
                if (sa !== sb) cut.push(edge(i * N + j, i, j, i + 1, j));
                if (sb !== sc) cut.push(edge(N * N + (i + 1) * N + j, i + 1, j, i + 1, j + 1));
                if (sc !== sd) cut.push(edge(i * N + j + 1, i, j + 1, i + 1, j + 1));
                if (sd !== sa) cut.push(edge(N * N + i * N + j, i, j, i, j + 1));
                if (cut.length === 2)
                    segments.push(cut);
                else if (cut.length === 4) {
                    const centre = (a + b + c + d) / 4 >= 0;
                    if (centre === sa)
                        segments.push([cut[0], cut[1]], [cut[2], cut[3]]);
                    else
                        segments.push([cut[0], cut[3]], [cut[1], cut[2]]);
                }
            }
        return Scene3D.join(segments, points);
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
                /* a repeated point, in every coordinate it has: a vertical
                 * line keeps x and y and moves only in z */
                if (!q || Math.abs(q[0] - p[0]) + Math.abs(q[1] - p[1]) +
                          (p.length > 2 ? Math.abs(q[2] - p[2]) : 0) > 1e-9)
                    pts.push(p);
            }
            if (pts.length >= 2)
                chains.push({ points: pts, closed: closed });
        }
        return chains;
    }

    /* Each piece of a surface as G(x, y, z) = 0, compiled: z − f for an
     * explicit piece, G(x, y) for a cylinder.  `G` is null when the piece
     * does not compile. */
    static pieces(surface) {
        const out = [];
        if (surface.kind === "z")
            for (const f of surface.pieces) {
                const c = Scene3D.compiled(f);
                out.push({ kind: "z", f: f, G: c ? (x, y, z) => {
                    const v = c(x, y);
                    return v === null ? null : z - v;
                } : null });
            }
        else if (surface.kind === "cylinder") {
            const c = Scene3D.compiled(surface.g);
            out.push({ kind: "cylinder", g: surface.g, surface: surface,
                       G: c ? (x, y) => c(x, y) : null });
        }
        else if (surface.kind === "implicit")
            out.push({ kind: "implicit", g: surface.g, surface: surface, G: surface.F });
        return out;
    }

    /* Each curve S_a ∩ S_b in turn, on a state of its own: `curves` holds
     * every chain found, each tagged with its `group`; `groups` says where
     * a curve's chains are (the longest first) and what it is called;
     * `curve` and `curveName` are the first curve's. */
    intersections(specs) {
        this.groups = [];
        const chains = [], notes = [];
        for (const spec of specs) {
            this.curves = [];
            this.curve = null;
            this.notes = [];
            this.intersection(spec);
            if (!this.curves.length)
                continue;
            const group = this.groups.length;
            for (const c of this.curves)
                c.group = group;
            this.groups.push({ name: this.curveName, of: spec.of,
                               orientation: spec.orientation || "ccw",
                               first: chains.length, count: this.curves.length });
            chains.push(...this.curves);
            notes.push(...this.notes);
        }
        this.curves = chains;
        this.curve = chains.length ? chains[this.groups[0].first] : null;
        this.curveName = this.groups.length ? this.groups[0].name : "";
        this.notes = notes;
    }

    /* The curve S_a ∩ S_b.  With both surfaces compiled it is the zero of
     * one on a mesh of the other, moved onto both by Newton; that covers a
     * cylinder with a cylinder too (vertical lines).  A piece that does
     * not compile keeps the earlier way: a level curve of the xy plane,
     * lifted. */
    intersection(spec) {
        const a = this.surfaces[spec.of[0]], b = this.surfaces[spec.of[1]];
        if (a && a.kind === "body" && b && b.kind === "body") {
            this.errors.push("a body's boundary is drawn with it; the curve is of a surface and a body");
            return;
        }
        if ((a && a.kind === "body") || (b && b.kind === "body")) {
            const body = a && a.kind === "body" ? a : b;
            if (!this.bodyIntersection(body, body === a ? b : a))
                return;
        } else {
            const parametric = (a && a.kind === "parametric") || (b && b.kind === "parametric");
            if (!(parametric ? this.paramIntersection(a, b) : this.equationIntersection(a, b)))
                return;
        }
        if (!this.curves.length) {
            this.errors.push("the surfaces do not meet inside the range");
            return;
        }
        this.curves.sort((p, q) => Scene3D.length(q.points) - Scene3D.length(p.points));
        for (const c of this.curves)
            this.orient(c, spec.orientation || "ccw", !!spec.reverse);
        this.curve = this.curves[0];
        this.curveName = spec.name || "C";
        this.marks = spec.marks;
        if ((spec.from || []).length === 3 && (spec.to || []).length === 3)
            this.arc(this.curve, spec.from, spec.to);
        this.notable(this.curve);
    }

    /* The mesh the curve is looked for on: an explicit piece over a fine xy
     * grid, a cylinder's trace raised over many z levels, or an implicit
     * surface meshed finer than it is drawn.  Triangles with shared vertex
     * indexes, so a crossing is found once per edge. */
    curveMesh(piece) {
        if (piece.kind === "implicit")
            return [this.implicitMesh(piece.G, Scene3D.curveCells)];
        const rows = [];
        if (piece.kind === "z") {
            const f = Scene3D.compiled(piece.f), n = 90;
            for (let i = 0; i <= n; i++) {
                const row = [];
                for (let j = 0; j <= n; j++) {
                    const x = this.x[0] + (this.x[1] - this.x[0]) * i / n;
                    const y = this.y[0] + (this.y[1] - this.y[0]) * j / n;
                    row.push([x, y, f(x, y)]);
                }
                rows.push(row);
            }
            return [Scene3D.triangles(rows)];
        }
        const meshes = [];
        const levels = 60;
        for (const chain of piece.surface.trace || []) {
            const columns = chain.points.slice();
            if (chain.closed)
                columns.push(columns[0]);
            const rowsOf = [];
            for (const p of columns) {
                const row = [];
                for (let k = 0; k <= levels; k++)
                    row.push([p[0], p[1], this.z[0] + (this.z[1] - this.z[0]) * k / levels]);
                rowsOf.push(row);
            }
            meshes.push(Scene3D.triangles(rowsOf));
        }
        return meshes;
    }

    static triangles(rows) {
        const vertices = [], triangles = [], index = [];
        for (let i = 0; i < rows.length; i++) {
            index.push([]);
            for (let j = 0; j < rows[i].length; j++) {
                const p = rows[i][j];
                if (p[2] === null) {
                    index[i].push(-1);
                    continue;
                }
                index[i].push(vertices.length);
                vertices.push(p);
            }
        }
        for (let i = 0; i + 1 < rows.length; i++)
            for (let j = 0; j + 1 < rows[i].length; j++) {
                const a = index[i][j], b = index[i + 1][j];
                const c = index[i + 1][j + 1], d = index[i][j + 1];
                if (a < 0 || b < 0 || c < 0 || d < 0)
                    continue;
                triangles.push([a, b, c], [a, c, d]);
            }
        return { vertices: vertices, triangles: triangles };
    }

    /* The zero of B's G on A's mesh: a segment in each triangle G changes
     * sign on, joined through the mesh edges; every point moved onto both
     * surfaces; the result cut where it leaves the range or jumps. */
    meshCurve(pa, pb) {
        for (const mesh of this.curveMesh(pa)) {
            const values = mesh.vertices.map((q) => pb.G(q[0], q[1], q[2]));
            const points = new Map(), segments = [];
            const edge = (i, j) => {
                const key = i < j ? i * 1e7 + j : j * 1e7 + i;
                if (!points.has(key)) {
                    const p = mesh.vertices[i], q = mesh.vertices[j];
                    const t = values[i] / (values[i] - values[j]);
                    points.set(key, [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t,
                                     p[2] + (q[2] - p[2]) * t]);
                }
                return key;
            };
            for (const t of mesh.triangles) {
                if (values[t[0]] === null || values[t[1]] === null || values[t[2]] === null)
                    continue;
                const cut = [];
                for (let e = 0; e < 3; e++) {
                    const i = t[e], j = t[(e + 1) % 3];
                    if ((values[i] >= 0) !== (values[j] >= 0))
                        cut.push(edge(i, j));
                }
                if (cut.length === 2)
                    segments.push(cut);
            }
            for (const key of points.keys())
                points.set(key, Scene3D.newton(pa.G, pb.G, points.get(key)));
            for (const chain of Scene3D.join(segments, points))
                this.keep(chain, pa.G, pb.G);
        }
    }

    /* The curve where a surface meets the boundary of a body: each
     * boundary piece meets the surface as two surfaces do, and the curve is
     * kept only where the body's other inequalities hold.  A closed circle
     * that stays inside the body stays closed; an arc that leaves it is
     * cut at the body's edge. */
    bodyIntersection(body, other) {
        if (!other || !other.meshes.length ||
            (other.kind !== "parametric" &&
             !Scene3D.pieces(other).some((piece) => piece.G))) {
            this.errors.push("the curve needs a valid surface");
            return false;
        }
        if (!body.parts || !body.parts.length) {
            this.errors.push("the curve needs a valid body");
            return false;
        }
        const span = Math.max(this.x[1] - this.x[0], this.y[1] - this.y[0],
                              this.z[1] - this.z[0]);
        const curves = this.curves, errors = this.errors;
        const kept = [];
        let failure = "";
        this.curves = [];
        this.errors = [];
        for (const part of body.parts) {
            this.curves = [];
            this.errors = [];
            let ok;
            if (other.kind === "parametric")
                ok = this.paramIntersection(other, part);
            else
                ok = this.equationIntersection(other, part);
            if (!ok) {
                if (!failure && this.errors.length)
                    failure = this.errors[0];
                continue;
            }
            const rest = body.parts.filter((piece) => piece.constraint !== part.constraint)
                                   .map((piece) => piece.G);
            const inside = (q) => rest.every((g) => {
                try {
                    const value = g(q[0], q[1], q[2]);
                    return value !== null && value <= 1e-6 * span;
                } catch (error) {
                    return false;
                }
            });
            for (const curve of this.curves) {
                const points = curve.points;
                const runs = [];
                let run = [];
                for (const q of points) {
                    if (inside(q)) {
                        run.push(q);
                    } else {
                        if (run.length >= 2)
                            runs.push(run);
                        run = [];
                    }
                }
                if (run.length >= 2)
                    runs.push(run);
                if (curve.closed && runs.length === 1 && runs[0].length === points.length)
                    kept.push({ points: runs[0], closed: true });
                else
                    for (const r of runs)
                        kept.push({ points: r, closed: false });
            }
        }
        this.curves = curves;
        this.errors = errors;
        if (failure && !kept.length)
            this.errors.push(failure);
        for (const curve of kept)
            this.curves.push(curve);
        return true;
    }

    /* The curve where two surfaces given by equations meet; false, with
     * the error, when it cannot be drawn. */
    equationIntersection(a, b) {
        if (!a || !b || (!a.pieces.length && !a.g) || (!b.pieces.length && !b.g) ||
            !a.meshes.length || !b.meshes.length) {
            this.errors.push("the curve needs two valid surfaces");
            return false;
        }
        for (const pa of Scene3D.pieces(a))
            for (const pb of Scene3D.pieces(b)) {
                if (pa.G && pb.G) {
                    /* the mesh is an explicit piece's when there is one, a
                     * cylinder's next, and an implicit surface's last */
                    const rank = { z: 0, cylinder: 1, implicit: 2 };
                    const first = rank[pa.kind] <= rank[pb.kind];
                    this.meshCurve(first ? pa : pb, first ? pb : pa);
                } else if (pa.kind === "z" && pb.kind === "z") {
                    for (const chain of this.contour("(" + pa.f + ") - (" + pb.f + ")", null))
                        this.lift(chain, pa.f);
                } else if (pa.kind === "z" || pb.kind === "z") {
                    const z = pa.kind === "z" ? pa : pb, c = pa.kind === "z" ? pb : pa;
                    for (const chain of this.contour(c.g, null))
                        this.lift(chain, z.f);
                } else {
                    this.errors.push("two cylinders written with units or defined functions are not drawn");
                    return false;
                }
            }
        return true;
    }

    /* A grid of a parametric surface's mesh vertices for finding a starting
     * point near a 3D point: rows[i][j] is X(i/nu, j/nv), so every sample
     * carries the (s, t) its mesh vertex came from. */
    static paramGrid(mesh) {
        const rows = mesh.rows || [];
        const nu = Math.max(0, rows.length - 1);
        const nv = rows.length && rows[0] ? rows[0].length - 1 : 0;
        const samples = [];
        const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
        for (let i = 0; i <= nu; i++) {
            const row = rows[i] || [];
            for (let j = 0; j <= nv; j++) {
                const p = row[j];
                if (!p || p[2] === null)
                    continue;
                samples.push({ p: p, s: i / nu, t: j / nv });
                for (let k = 0; k < 3; k++) {
                    if (p[k] < lo[k]) lo[k] = p[k];
                    if (p[k] > hi[k]) hi[k] = p[k];
                }
            }
        }
        if (!samples.length)
            return null;
        const n = 8;
        const size = [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]];
        const flat = [false, false, false];
        for (let k = 0; k < 3; k++)
            if (!(size[k] > 0)) {
                /* a surface with no thickness along one axis (a plane
                 * y = c) has every sample in cell 0 on that axis, whatever
                 * the query's coordinate there */
                flat[k] = true;
                size[k] = 1;
            }
        const cellOf = (v, k) => flat[k] ? 0
            : Math.max(0, Math.min(n - 1,
                Math.floor((v - lo[k]) / size[k] * n)));
        const cells = new Map();
        for (const sm of samples) {
            const key = cellOf(sm.p[0], 0) + "," + cellOf(sm.p[1], 1) + "," +
                        cellOf(sm.p[2], 2);
            if (!cells.has(key))
                cells.set(key, []);
            cells.get(key).push(sm);
        }
        return { samples: samples, cells: cells, n: n, cellOf: cellOf };
    }

    /* The nearest sampled vertex to q, searched in growing rings of the
     * grid; its (s, t) is the seed of the projection onto the surface. */
    static nearestParamSample(grid, q) {
        const cx = grid.cellOf(q[0], 0), cy = grid.cellOf(q[1], 1), cz = grid.cellOf(q[2], 2);
        let best = null, bestD = Infinity;
        for (let r = 0; r < grid.n; r++) {
            for (let ix = Math.max(0, cx - r); ix <= Math.min(grid.n - 1, cx + r); ix++)
                for (let iy = Math.max(0, cy - r); iy <= Math.min(grid.n - 1, cy + r); iy++)
                    for (let iz = Math.max(0, cz - r); iz <= Math.min(grid.n - 1, cz + r); iz++) {
                        if (Math.max(Math.abs(ix - cx), Math.abs(iy - cy), Math.abs(iz - cz)) !== r)
                            continue;
                        const bucket = grid.cells.get(ix + "," + iy + "," + iz);
                        if (!bucket)
                            continue;
                        for (const sm of bucket) {
                            const dx = sm.p[0] - q[0], dy = sm.p[1] - q[1], dz = sm.p[2] - q[2];
                            const d = dx * dx + dy * dy + dz * dz;
                            if (d < bestD) {
                                bestD = d;
                                best = sm;
                            }
                        }
                    }
            if (best)
                return best;
        }
        return grid.samples[0];
    }

    /* The point of a parametric surface nearest to q, by Gauss-Newton in
     * (s, t), with the normal there for the sign of the distance. */
    static projectParam(mesh, grid, q) {
        const guess = Scene3D.nearestParamSample(grid, q);
        if (!guess)
            return null;
        const at = mesh.at;
        let s = guess.s, t = guess.t;
        let p = at(s, t);
        if (!p)
            return null;
        let normal = null;
        for (let it = 0; it < 8; it++) {
            const rx = p[0] - q[0], ry = p[1] - q[1], rz = p[2] - q[2];
            if (rx * rx + ry * ry + rz * rz < 1e-20)
                break;
            const h = 1e-4;
            const s2 = s + h <= 1 ? s + h : s - h;
            const t2 = t + h <= 1 ? t + h : t - h;
            if (s2 === s || t2 === t)
                break;
            const ps = at(s2, t), pt = at(s, t2);
            if (!ps || !pt)
                break;
            const ds = s2 - s, dt = t2 - t;
            const asx = (ps[0] - p[0]) / ds, asy = (ps[1] - p[1]) / ds, asz = (ps[2] - p[2]) / ds;
            const atx = (pt[0] - p[0]) / dt, aty = (pt[1] - p[1]) / dt, atz = (pt[2] - p[2]) / dt;
            normal = [asy * atz - asz * aty, asz * atx - asx * atz,
                      asx * aty - asy * atx];
            const a = asx * asx + asy * asy + asz * asz;
            const b = asx * atx + asy * aty + asz * atz;
            const c = atx * atx + aty * aty + atz * atz;
            const d = -(asx * rx + asy * ry + asz * rz);
            const e = -(atx * rx + aty * ry + atz * rz);
            const det = a * c - b * b;
            if (!(det > 1e-18))
                break;
            let gs = (d * c - e * b) / det, gt = (a * e - b * d) / det;
            const step = Math.max(Math.abs(gs), Math.abs(gt));
            if (step > 0.25) {
                gs *= 0.25 / step;
                gt *= 0.25 / step;
            }
            const ns = Math.max(0, Math.min(1, s + gs));
            const nt = Math.max(0, Math.min(1, t + gt));
            if (Math.abs(ns - s) + Math.abs(nt - t) < 1e-14)
                break;
            s = ns;
            t = nt;
            const next = at(s, t);
            if (!next)
                break;
            p = next;
        }
        if (!normal) {
            const h = 1e-4;
            const s2 = s + h <= 1 ? s + h : s - h;
            const t2 = t + h <= 1 ? t + h : t - h;
            const ps = s2 === s ? null : at(s2, t), pt = t2 === t ? null : at(s, t2);
            if (ps && pt) {
                const ux = (ps[0] - p[0]) / (s2 - s), uy = (ps[1] - p[1]) / (s2 - s),
                      uz = (ps[2] - p[2]) / (s2 - s);
                const vx = (pt[0] - p[0]) / (t2 - t), vy = (pt[1] - p[1]) / (t2 - t),
                      vz = (pt[2] - p[2]) / (t2 - t);
                normal = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
            }
        }
        return { point: p, normal: normal };
    }

    /* Signed distance from q to a parametric surface, found by projecting
     * q onto it and taking the side its normal names; 0 on the surface.
     * null when the projection has no point there. */
    static paramDistance(mesh, grid, q) {
        const hit = Scene3D.projectParam(mesh, grid, q);
        if (!hit || !hit.point)
            return null;
        const dx = q[0] - hit.point[0], dy = q[1] - hit.point[1], dz = q[2] - hit.point[2];
        const distance = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (!hit.normal)
            return distance;
        const side = dx * hit.normal[0] + dy * hit.normal[1] + dz * hit.normal[2];
        return side >= 0 ? distance : -distance;
    }

    /* The curve where a parametric surface meets one given by an equation:
     * the zero of the equation's G along X(u, v), by marching squares on the
     * domain mapped to the unit square, each crossing bisected along its
     * grid edge on X itself.  A point is on the parametric surface exactly
     * and on the other to the bisection's precision; a closed curve cut by
     * a periodic domain's seam (u = 0 and u = 2π are one line) comes back
     * as pieces whose ends meet, and is joined.  With two parametric
     * surfaces the zero is the signed distance to the second surface,
     * projected onto it in (s, t) at each sample.  false, with the error,
     * when the curve cannot be drawn. */
    paramIntersection(a, b) {
        if (!a || !b || !a.meshes.length || !b.meshes.length) {
            this.errors.push("the curve needs two valid surfaces");
            return false;
        }
        const span = Math.max(this.x[1] - this.x[0], this.y[1] - this.y[0],
                              this.z[1] - this.z[0]);
        if (a.kind === "parametric" && b.kind === "parametric") {
            if (a.uncompiled || b.uncompiled) {
                this.errors.push("the curve needs the parametric surfaces in plain arithmetic");
                return false;
            }
            const grid = Scene3D.paramGrid(b.meshes[0]);
            if (!grid) {
                this.errors.push("the curve needs two valid surfaces");
                return false;
            }
            const at = a.meshes[0].at;
            const distance = (q) => {
                const d = Scene3D.paramDistance(b.meshes[0], grid, q);
                return d !== null && Math.abs(d) < 1e-11 * span ? 0 : d;
            };
            const g = (s, t) => {
                const q = at(s, t);
                return q ? distance(q) : null;
            };
            const lifted = [];
            for (const chain of Scene3D.levelSet(g, [0, 1], [0, 1],
                                                 Scene3D.paramParamCells, 24)) {
                const points = [];
                for (const p of chain.points) {
                    const q = at(p[0], p[1]);
                    if (q)
                        points.push(q);
                }
                if (points.length >= 2)
                    lifted.push({ points: points, closed: chain.closed });
            }
            for (const chain of Scene3D.joinEnds(lifted, 1e-7 * span))
                this.keep(chain, () => 0, (x, y, z) => {
                    const d = distance([x, y, z]);
                    return d === null ? NaN : Math.abs(d);
                });
            return true;
        }
        const param = a.kind === "parametric" ? a : b, other = param === a ? b : a;
        if (param.uncompiled) {
            this.errors.push("the curve needs the parametric surface in plain arithmetic");
            return false;
        }
        const pieces = Scene3D.pieces(other).filter((piece) => piece.G);
        if (!pieces.length) {
            this.errors.push("the curve of a parametric surface needs the other in plain arithmetic");
            return false;
        }
        const at = param.meshes[0].at;
        for (const piece of pieces) {
            const G = piece.G;
            const g = (s, t) => {
                const q = at(s, t);
                const value = q ? G(q[0], q[1], q[2]) : null;
                return Number.isFinite(value) ? value : null;
            };
            const lifted = [];
            for (const chain of Scene3D.levelSet(g, [0, 1], [0, 1], Scene3D.paramCurveCells)) {
                const points = [];
                for (const p of chain.points) {
                    const q = at(p[0], p[1]);
                    if (q)
                        points.push(q);
                }
                if (points.length >= 2)
                    lifted.push({ points: points, closed: chain.closed });
            }
            for (const chain of Scene3D.joinEnds(lifted, 1e-7 * span))
                this.keep(chain, () => 0, G);
        }
        return true;
    }

    /* Open chains whose ends meet, joined end to end. */
    static joinEnds(chains, tolerance) {
        const out = chains.filter((c) => c.closed);
        const open = chains.filter((c) => !c.closed).map((c) => c.points.slice());
        const meet = (p, q) => Scene3D.distance(p, q) < tolerance;
        let joined = true;
        while (joined) {
            joined = false;
            for (let i = 0; i < open.length && !joined; i++)
                for (let j = 0; j < open.length && !joined; j++) {
                    if (i === j)
                        continue;
                    const a = open[i], b = open[j];
                    let c = null;
                    if (meet(a[a.length - 1], b[0]))
                        c = a.concat(b.slice(1));
                    else if (meet(a[a.length - 1], b[b.length - 1]))
                        c = a.concat(b.slice(0, -1).reverse());
                    else if (meet(a[0], b[0]))
                        c = a.slice().reverse().concat(b.slice(1));
                    if (c) {
                        open.splice(Math.max(i, j), 1);
                        open.splice(Math.min(i, j), 1);
                        open.push(c);
                        joined = true;
                    }
                }
        }
        for (const points of open)
            out.push({ points: points, closed: false });
        return out;
    }

    /* A chain as curves: points off either surface or out of the range are
     * dropped, and a step far longer than the typical one (a mesh pairing
     * segments across a point where the surfaces touch) splits it. */
    keep(chain, F, G) {
        let p = chain.points;
        const span = Math.max(this.x[1] - this.x[0], this.y[1] - this.y[0], this.z[1] - this.z[0]);
        /* A closed curve across a mesh's seam (a cylinder's first column is
         * repeated as its last) comes back to its start: close it. */
        if (!chain.closed && p.length > 3 &&
            Scene3D.distance(p[0], p[p.length - 1]) < 1e-7 * span) {
            p = p.slice(0, p.length - 1);
            chain = { points: p, closed: true };
        }
        const good = (q) => q[2] >= this.z[0] - 1e-9 && q[2] <= this.z[1] + 1e-9 &&
                            q[0] >= this.x[0] - 1e-9 && q[0] <= this.x[1] + 1e-9 &&
                            q[1] >= this.y[0] - 1e-9 && q[1] <= this.y[1] + 1e-9 &&
                            Math.abs(F(q[0], q[1], q[2])) < 1e-6 * span &&
                            Math.abs(G(q[0], q[1], q[2])) < 1e-6 * span;
        const steps = [];
        for (let i = 1; i < p.length; i++)
            steps.push(Scene3D.distance(p[i - 1], p[i]));
        const sorted = steps.slice().sort((u, v) => u - v);
        const typical = sorted[Math.floor(sorted.length / 2)] || 0;
        const runs = [];
        let run = [];
        for (let i = 0; i < p.length; i++) {
            const broken = !good(p[i]) || (i > 0 && steps[i - 1] > 8 * typical);
            if (broken && run.length) {
                runs.push(run);
                run = [];
            }
            if (good(p[i]))
                run.push(p[i]);
        }
        if (run.length)
            runs.push(run);
        const whole = runs.length === 1 && runs[0].length === p.length;
        for (const r of runs)
            if (r.length >= 2)
                this.curves.push({ points: r, closed: chain.closed && whole });
    }

    static gradient(F, p) {
        const h = 1e-6 * Math.max(1, Math.abs(p[0]), Math.abs(p[1]), Math.abs(p[2]));
        const x = p[0], y = p[1], z = p[2];
        const gx0 = F(x + h, y, z), gx1 = F(x - h, y, z);
        const gy0 = F(x, y + h, z), gy1 = F(x, y - h, z);
        const gz0 = F(x, y, z + h), gz1 = F(x, y, z - h);
        if (gx0 === null || gx1 === null || gy0 === null || gy1 === null ||
            gz0 === null || gz1 === null)
            return null;
        return [(gx0 - gx1) / (2 * h), (gy0 - gy1) / (2 * h), (gz0 - gz1) / (2 * h)];
    }

    /* Newton's minimal-norm step for F = G = 0 from p.  Where the two
     * normals are parallel (the surfaces touch) the point stays. */
    static newton(F, G, p) {
        let q = p.slice();
        for (let it = 0; it < 10; it++) {
            const f = F(q[0], q[1], q[2]), g = G(q[0], q[1], q[2]);
            if (f === null || g === null)
                return p;
            if (Math.abs(f) + Math.abs(g) < 1e-14)
                break;
            const a = Scene3D.gradient(F, q), b = Scene3D.gradient(G, q);
            if (!a || !b)
                return p;
            const aa = a[0] * a[0] + a[1] * a[1] + a[2] * a[2];
            const bb = b[0] * b[0] + b[1] * b[1] + b[2] * b[2];
            const ab = a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
            const det = aa * bb - ab * ab;
            if (Math.abs(det) < 1e-12 * aa * bb)
                break;
            const l1 = (bb * f - ab * g) / det, l2 = (aa * g - ab * f) / det;
            q = [q[0] - l1 * a[0] - l2 * b[0], q[1] - l1 * a[1] - l2 * b[1],
                 q[2] - l1 * a[2] - l2 * b[2]];
        }
        return q;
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
        const point = (list) => list.map((part) => Scene3D.value(part));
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
        const dx = p[0] - q[0], dy = p[1] - q[1];
        if (p.length < 3)
            return Math.sqrt(dx * dx + dy * dy);
        const dz = p[2] - q[2];
        return Math.sqrt(dx * dx + dy * dy + dz * dz);
    }

    /* Counterclockwise seen from +z means a positive shoelace area in xy.
     * A closed curve starts at its rightmost point, as (2cos t, sin t) does
     * at t = 0; an open one runs from its smaller x unless reversed.  A
     * closed curve seen nearly edge on from +z (its xy area under a tenth
     * of its vector area, as the circle where a cone along x meets a
     * sphere) is seen from the axis that sees it best instead, +x or +y,
     * its plane (y, z) or (z, x) taking the place of (x, y): from +x it
     * starts where y is largest.  `curve.seenFrom` says which. */
    orient(curve, orientation, reverse) {
        const p = curve.points;
        if (curve.closed) {
            if (Scene3D.distance(p[0], p[p.length - 1]) < 1e-9)
                p.pop();
            const area = [0, 0, 0];
            for (let i = 0; i < p.length; i++) {
                const q = p[(i + 1) % p.length];
                area[0] += p[i][1] * q[2] - q[1] * p[i][2];
                area[1] += p[i][2] * q[0] - q[2] * p[i][0];
                area[2] += p[i][0] * q[1] - q[0] * p[i][1];
            }
            let k = 2;
            if (Math.abs(area[2]) < 0.1 * Math.hypot(area[0], area[1], area[2]))
                k = Math.abs(area[0]) >= Math.abs(area[1]) ? 0 : 1;
            curve.seenFrom = ["x", "y", "z"][k];
            if ((area[k] > 0) !== (orientation !== "cw"))
                p.reverse();
            /* the plane's first axis: x seen from +z, y from +x, z from +y */
            const first = (k + 1) % 3;
            let best = 0;
            for (let i = 1; i < p.length; i++)
                if (p[i][first] > p[best][first] + 1e-12)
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
        const wanted = this.marks || ["start", "end", "center", "zmax", "zmin"];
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
        const planar = curve.closed ? Scene3D.planar(p) : false;
        if (planar) {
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

    /* Does a closed curve lie in a plane?  The plane's normal is Newell's
     * (the polygon's area vector), and every point must be within a
     * thousandth of the curve's size of it: a curve on a sphere has every
     * point at one distance from its centre too, and is no circle. */
    static planar(p) {
        const c = [0, 0, 0];
        for (const q of p)
            for (let k = 0; k < 3; k++)
                c[k] += q[k] / p.length;
        const n = [0, 0, 0];
        let size = 0;
        for (let i = 0; i < p.length; i++) {
            const a = p[i], b = p[(i + 1) % p.length];
            n[0] += (a[1] - b[1]) * (a[2] + b[2]);
            n[1] += (a[2] - b[2]) * (a[0] + b[0]);
            n[2] += (a[0] - b[0]) * (a[1] + b[1]);
            const d = Scene3D.distance(a, c);
            size = d > size ? d : size;
        }
        const len = Math.hypot(n[0], n[1], n[2]);
        if (!(len > 0) || !(size > 0))
            return false;
        for (const q of p)
            if (Math.abs((q[0] - c[0]) * n[0] + (q[1] - c[1]) * n[1] + (q[2] - c[2]) * n[2]) / len >
                1e-3 * size)
                return false;
        return true;
    }

    /* A point the person names: "V_{cono}" at "0, 0, 0" (each a formula,
     * `Scene3D.value`). */
    /* A curve X = g(t) the paper names: sampled in `pathSteps` steps of t
     * (from the larger end when its range is written downwards), cut into
     * the stretches inside the box, closed when it comes back to its start;
     * its first point is marked with the value of t there. */
    userPath(spec) {
        const name = spec.label || "C";
        const range = spec.t || [];
        if (!spec.x || !spec.y || !spec.z || range.length !== 2 || !range[0] || !range[1]) {
            this.errors.push(name + ": a curve is X = (x(t), y(t), z(t)) with t from one value to another");
            return;
        }
        const sub = (e) => Engine.substitute(e, { t: "x" }, "");
        const fx = Scene3D.compiled(sub(spec.x)), fy = Scene3D.compiled(sub(spec.y));
        const fz = Scene3D.compiled(sub(spec.z));
        const from = Scene3D.value(range[0]), to = Scene3D.value(range[1]);
        if (!fx || !fy || !fz || from === null || to === null) {
            this.errors.push(name + ": a curve is written in plain arithmetic, its range two numbers");
            return;
        }
        if (from === to) {
            this.errors.push(name + ": its range runs from one value to another");
            return;
        }
        /* run from `from` to `to`, down when it is the larger */
        const P = { x: spec.x, y: spec.y, z: spec.z, down: from > to,
                    t: from > to ? [range[1], range[0]] : range.slice() };
        const t0 = Math.min(from, to), t1 = Math.max(from, to);
        const span = Math.max(this.x[1] - this.x[0], this.y[1] - this.y[0], this.z[1] - this.z[0]);
        const e = 1e-9 * span;
        const inside = (q) => q[0] >= this.x[0] - e && q[0] <= this.x[1] + e &&
                              q[1] >= this.y[0] - e && q[1] <= this.y[1] + e &&
                              q[2] >= this.z[0] - e && q[2] <= this.z[1] + e;
        const n = Scene3D.pathSteps, runs = [];
        let run = [], all = 0, startInside = false;
        for (let k = 0; k <= n; k++) {
            const t = P.down ? t1 - (t1 - t0) * k / n : t0 + (t1 - t0) * k / n;
            const q = [fx(t, 0, 0), fy(t, 0, 0), fz(t, 0, 0)];
            const good = Number.isFinite(q[0]) && Number.isFinite(q[1]) && Number.isFinite(q[2]) &&
                         inside(q);
            if (good) {
                if (k === 0)
                    startInside = true;
                run.push(q);
                all++;
            } else if (run.length) {
                runs.push(run);
                run = [];
            }
        }
        if (run.length)
            runs.push(run);
        const kept = runs.filter((r) => r.length >= 2);
        if (!kept.length) {
            this.errors.push(name + ": no point of the curve inside the range");
            return;
        }
        const first = kept[0][0], last = kept[kept.length - 1][kept[kept.length - 1].length - 1];
        const closed = kept.length === 1 && all === n + 1 && Scene3D.distance(first, last) < 1e-7 * span;
        this.paths.push({ name: name, param: P, runs: kept, closed: closed });
        if (spec.tnb === true) {
            const run = kept.reduce((best, r) => r.length > best.length ? r : best,
                                    kept[0]);
            const m = Math.floor((run.length - 1) / 2);
            if (m > 0 && m < run.length - 1) {
                const a = run[m - 1], b = run[m], c = run[m + 1];
                const d1 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
                const len = Math.hypot(d1[0], d1[1], d1[2]);
                if (len > 0) {
                    const T = [d1[0] / len, d1[1] / len, d1[2] / len];
                    const d2 = [c[0] - 2 * b[0] + a[0],
                                c[1] - 2 * b[1] + a[1],
                                c[2] - 2 * b[2] + a[2]];
                    const dot = d2[0] * T[0] + d2[1] * T[1] + d2[2] * T[2];
                    const N0 = [d2[0] - dot * T[0], d2[1] - dot * T[1],
                                d2[2] - dot * T[2]];
                    const nlen = Math.hypot(N0[0], N0[1], N0[2]);
                    if (nlen > 0) {
                        const N = [N0[0] / nlen, N0[1] / nlen, N0[2] / nlen];
                        const B = [T[1] * N[2] - T[2] * N[1],
                                   T[2] * N[0] - T[0] * N[2],
                                   T[0] * N[1] - T[1] * N[0]];
                        this.pathFrames.push({ name: name, at: b.slice(),
                                               T: T, N: N, B: B });
                    }
                }
            }
        }
        if (startInside && runs[0] === kept[0]) {
            const at = kept[0][0];
            const start = range[0];
            this.points.push({ label: name + "(" + Scene3D.plainMath(start) + ")" + Scene3D.is(at) +
                                      Scene3D.triple(at),
                               at: at, kind: "path", priority: 2, color: Scene3D.pathColor });
        }
    }

    /* Linear source as a key writes it: π, √, a dot for an explicit
     * product. */
    static plainMath(text) {
        let t = new Regex(/(?<![A-Za-z_])pi(?![A-Za-z0-9_])/).Replace(String(text), "π");
        t = new Regex(/(?<![A-Za-z_])sqrt(?![A-Za-z0-9_])/).Replace(t, "√");
        return new Regex(/\*/).Replace(t, "·");
    }

    userPoint(spec, index) {
        const at = [];
        for (const part of Array.isArray(spec.at) ? spec.at : []) {
            const v = Scene3D.value(part);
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
                           kind: "user", priority: 1, index: index });
    }

    /* The numbers of a comma list ("1, sqrt(2), a"), each through
     * `Scene3D.value` so the paper's definitions count; null if one is not. */
    static numbers(list) {
        const out = [];
        for (const part of Array.isArray(list) ? list : []) {
            if (!part.trim())
                continue;
            const v = Scene3D.value(part);
            if (v === null)
                return null;
            out.push(v);
        }
        return out;
    }

    /* Five to eleven round values strictly between lo and hi: the largest
     * step of 1, 2, 2.5 or 5 times a power of ten that gives five. */
    static niceLevels(lo, hi) {
        if (!(hi > lo))
            return [];
        const within = (step) => {
            const out = [];
            for (let k = Math.ceil(lo / step); k * step <= hi && out.length < 12; k++) {
                const v = Number((k * step).toFixed(10));
                if (v > lo + 1e-9 * (hi - lo) && v < hi - 1e-9 * (hi - lo))
                    out.push(v);
            }
            return out;
        };
        const power = Math.pow(10, Math.floor(Math.log10(hi - lo)));
        let best = [];
        for (const m of [10, 5, 2.5, 2, 1, 0.5, 0.25, 0.2, 0.1]) {
            best = within(m * power);
            if (best.length >= 5)
                break;
        }
        return best.length > 11 ? best.filter((v, i) => i % 2 === 0) : best;
    }

    /* The level curves f = c of an explicit surface, lifted to z = c; the
     * values over its domain for the panel's colours; the gradient at a
     * point; and the critical points, classified by the Hessian. */
    levelCurves(spec, panelIndex) {
        const surface = this.surfaces[spec.of];
        if (!surface || surface.kind !== "z" || surface.pieces.length !== 1) {
            this.errors.push("level curves need a surface z = f(x, y) in one piece");
            return;
        }
        const source = surface.pieces[0];
        const compiled = Scene3D.compiled(source);
        let radius = Infinity;
        if (surface.domain === "disc")
            radius = Math.min(this.x[1], -this.x[0], this.y[1], -this.y[0]);
        const inside = (x, y) => x * x + y * y <= radius * radius * (1 + 1e-12);
        /* the values on a grid, for the colours and the automatic levels */
        const n = 60, xs = [], ys = [], at = [];
        for (let i = 0; i <= n; i++) {
            xs.push(this.x[0] + (this.x[1] - this.x[0]) * i / n);
            ys.push(this.y[0] + (this.y[1] - this.y[0]) * i / n);
        }
        for (let i = 0; i <= n; i++)
            for (let j = 0; j <= n; j++)
                at.push(Scene3D.at(xs[i], ys[j]));
        const flat = compiled ? at.map((q) => compiled(q.x, q.y)) : Scene3D.evaluate(source, at);
        const grid = [];
        let lo = Infinity, hi = -Infinity;
        for (let i = 0; i <= n; i++) {
            const row = [];
            for (let j = 0; j <= n; j++) {
                const v = flat[i * (n + 1) + j];
                row.push(v);
                if (v !== null && inside(xs[i], ys[j])) {
                    lo = v < lo ? v : lo;
                    hi = v > hi ? v : hi;
                }
            }
            grid.push(row);
        }
        if (!(hi >= lo)) {
            this.errors.push("the surface has no value in the range for its level curves");
            return;
        }
        lo = lo > this.z[0] ? lo : this.z[0];
        hi = hi < this.z[1] ? hi : this.z[1];
        let values = Scene3D.niceLevels(lo, hi);
        if ((spec.values || []).length) {
            values = Scene3D.numbers(spec.values);
            if (!values) {
                this.errors.push("a level value is not numeric");
                values = [];
            }
        }
        const levels = [];
        for (const c of values) {
            if (c < this.z[0] || c > this.z[1])
                continue;
            let chains;
            if (compiled)
                chains = Scene3D.levelSet((x, y) => {
                    const v = inside(x, y) ? compiled(x, y) : null;
                    return v === null ? null : v - c;
                }, this.x, this.y, 120);
            else
                chains = this.contour("(" + source + ") - (" + Scene3D.grid(c) + ")", null);
            const lifted = [];
            for (const chain of chains) {
                /* uncompiled, the disc is not known to the grid: cut there */
                let run = [];
                for (const q of chain.points) {
                    if (inside(q[0], q[1])) {
                        run.push([q[0], q[1], c]);
                        continue;
                    }
                    if (run.length > 1)
                        lifted.push({ points: run, closed: false });
                    run = [];
                }
                if (run.length > 1)
                    lifted.push({ points: run, closed: chain.closed && run.length === chain.points.length });
            }
            levels.push({ value: c, chains: lifted });
        }
        const set = { at: panelIndex, surface: surface.index, name: surface.name, source: source,
                        lo: lo, hi: hi, levels: levels, grid: grid, xs: xs, ys: ys,
                        radius: radius,
                        critical: !!spec.critical, boundary: !!spec.boundary,
                        criticalPoints: [], gradientField: [] };
        this.levelSets.push(set);
        const f = compiled ? (x, y) => inside(x, y) ? compiled(x, y) : null : null;
        if ((spec.gradient || []).length) {
            const p = Scene3D.numbers(spec.gradient);
            if (!p || p.length !== 2)
                this.errors.push("the gradient needs a point x, y");
            else if (!f)
                this.errors.push("the gradient needs a surface in plain arithmetic");
            else {
                const g = Scene3D.gradient2(f, p[0], p[1]);
                const z = f(p[0], p[1]);
                if (!g || z === null)
                    this.errors.push("the surface has no gradient at (" + Scene3D.format(p[0]) +
                                     ", " + Scene3D.format(p[1]) + ")");
                else
                    set.gradient = { at: [p[0], p[1], z], g: g };
            }
        }
        if (spec.gradientField) {
            if (!f)
                this.errors.push("the gradient field needs a surface in plain arithmetic");
            else
                set.gradientField = Scene3D.gradientField(f, this.x,
                                                                  this.y, inside, 9);
        }
        if (spec.critical) {
            if (!f)
                this.errors.push("critical points need a surface in plain arithmetic");
            else
                for (const c of Scene3D.criticalPoints(f, this.x, this.y, 48)) {
                    if (c.at[2] < this.z[0] - 1e-9 || c.at[2] > this.z[1] + 1e-9)
                        continue;
                    set.criticalPoints.push(c);
                    const label = c.circle
                        ? c.kind + " circle, r = " + Scene3D.format(c.circle.radius)
                        : c.kind + Scene3D.is(c.at) + Scene3D.triple(c.at);
                    this.points.push({ label: label,
                                       at: c.at, kind: "critical", priority: 1,
                                       color: c.kind === "saddle" ? "#e66100" : "#613583" });
                }
        }
        if (spec.boundary) {
            if (!f)
                this.errors.push("boundary points need a surface in plain arithmetic");
            else if (surface.domain === "disc")
                this.errors.push("boundary points need a rectangular domain");
            else
                for (const c of Scene3D.boundaryCriticalPoints(f, this.x,
                                                               this.y)) {
                    if (c.at[2] < this.z[0] - 1e-9 || c.at[2] > this.z[1] + 1e-9)
                        continue;
                    if (set.criticalPoints.some((q) =>
                            Math.hypot(q.at[0] - c.at[0],
                                       q.at[1] - c.at[1]) < 1e-5))
                        continue;
                    set.criticalPoints.push(c);
                    this.points.push({ label: c.kind + " (boundary)" +
                                              Scene3D.is(c.at) + Scene3D.triple(c.at),
                                       at: c.at, kind: "critical", priority: 1,
                                       color: "#c64600" });
                }
        }
    }

    /* ∂f/∂x and ∂f/∂y by central differences. */
    static gradient2(f, x, y) {
        const h = 1e-5 * Math.max(1, Math.abs(x), Math.abs(y));
        const a = f(x + h, y), b = f(x - h, y), c = f(x, y + h), d = f(x, y - h);
        if (a === null || b === null || c === null || d === null)
            return null;
        return [(a - b) / (2 * h), (c - d) / (2 * h)];
    }

    /* [fxx, fxy, fyy] by central differences. */
    static hessian(f, x, y) {
        const e = 1e-3 * Math.max(1, Math.abs(x), Math.abs(y));
        const c = f(x, y);
        const xp = f(x + e, y), xm = f(x - e, y), yp = f(x, y + e), ym = f(x, y - e);
        const pp = f(x + e, y + e), pm = f(x + e, y - e), mp = f(x - e, y + e), mm = f(x - e, y - e);
        if ([c, xp, xm, yp, ym, pp, pm, mp, mm].some((v) => v === null))
            return null;
        return [(xp - 2 * c + xm) / (e * e), (pp - pm - mp + mm) / (4 * e * e),
                (yp - 2 * c + ym) / (e * e)];
    }

    /* A critical point where ∇f does not exist (an |x| kink, a cone's
     * vertex, an |x| − y² saddle): a derivative-free coordinate pattern
     * search toward the four sign choices of f (min/min, max/max and the two
     * mixed saddles) in the cell around `center`, rejecting anything that
     * leaves the search box or has a nonzero numerical gradient.  Used only
     * when Newton on the gradient fails, so a smooth stationary point keeps
     * its exact Hessian classification. */
    static kinkPoints(f, xr, yr, center, dx, dy, span) {
        const bx0 = Math.max(xr[0], center[0] - dx);
        const bx1 = Math.min(xr[1], center[0] + dx);
        const by0 = Math.max(yr[0], center[1] - dy);
        const by1 = Math.min(yr[1], center[1] + dy);
        const run = (sx, sy) => {
            let x = center[0], y = center[1];
            const start = f(x, y);
            if (start === null)
                return null;
            let stepX = dx / 2, stepY = dy / 2;
            for (let iteration = 0; iteration < 240; iteration++) {
                let moved = false;
                let fx = f(x, y);
                let bestX = x, bestVal = sx * fx;
                for (let direction = -1; direction <= 1; direction += 2) {
                    const tx = x + direction * stepX;
                    if (tx < bx0 || tx > bx1)
                        continue;
                    const value = f(tx, y);
                    if (value !== null && sx * value < bestVal - 1e-15) {
                        bestX = tx;
                        bestVal = sx * value;
                    }
                }
                if (bestX !== x) {
                    x = bestX;
                    moved = true;
                }
                fx = f(x, y);
                let bestY = y;
                bestVal = sy * fx;
                for (let direction = -1; direction <= 1; direction += 2) {
                    const ty = y + direction * stepY;
                    if (ty < by0 || ty > by1)
                        continue;
                    const value = f(x, ty);
                    if (value !== null && sy * value < bestVal - 1e-15) {
                        bestY = ty;
                        bestVal = sy * value;
                    }
                }
                if (bestY !== y) {
                    y = bestY;
                    moved = true;
                }
                if (moved)
                    continue;
                stepX /= 2;
                stepY /= 2;
                if (Math.max(stepX, stepY) < 1e-10 * span)
                    break;
            }
            if (x <= bx0 + 1e-9 * span || x >= bx1 - 1e-9 * span ||
                y <= by0 + 1e-9 * span || y >= by1 - 1e-9 * span)
                return null;
            const q = Scene3D.gradient2(f, x, y);
            if (!q || Math.hypot(q[0], q[1]) > 1e-3)
                return null;
            return [x, y];
        };
        const out = [];
        for (const signs of [[1, 1], [-1, -1], [1, -1], [-1, 1]]) {
            const p = run(signs[0], signs[1]);
            if (!p)
                continue;
            if (out.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < 1e-6 * span))
                continue;
            out.push(p);
        }
        return out;
    }

    /* Whether a nonsmooth point is a minimum, a maximum, a saddle or a
     * flatter critical point, by sampling f in a small circle around it. */
    static kinkKind(f, x, y, z, span) {
        const r = 1e-4 * span;
        const tol = 1e-9 * Math.max(1, Math.abs(z));
        let higher = false, lower = false;
        for (let k = 0; k < 16; k++) {
            const angle = 2 * Math.PI * k / 16;
            const value = f(x + r * Math.cos(angle), y + r * Math.sin(angle));
            if (value === null)
                continue;
            if (value > z + tol)
                higher = true;
            else if (value < z - tol)
                lower = true;
        }
        if (higher && !lower)
            return "min";
        if (lower && !higher)
            return "max";
        if (higher && lower)
            return "saddle";
        return "critical";
    }

    /* A completed ring of stationary points around a circle (a surface of
     * revolution's minimum or maximum ring), from the points Newton found at
     * the same height: fits x² + y² = A x + B y + C by least squares, checks
     * every point is on the circle and samples `f` all around it.  Returns
     * null for a ring that is not a whole circle inside the range. */
    static criticalCircle(f, points, xr, yr, span) {
        if (points.length < 8)
            return null;
        const m = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
        const rhs = [0, 0, 0];
        for (const point of points) {
            const x = point.at[0], y = point.at[1], q = x * x + y * y;
            const row = [x, y, 1];
            for (let a = 0; a < 3; a++) {
                for (let b = 0; b < 3; b++)
                    m[a][b] += row[a] * row[b];
                rhs[a] += row[a] * q;
            }
        }
        const aug = m.map((row, i) => row.concat([rhs[i]]));
        for (let col = 0; col < 3; col++) {
            let pivot = col;
            for (let r = col + 1; r < 3; r++)
                if (Math.abs(aug[r][col]) > Math.abs(aug[pivot][col]))
                    pivot = r;
            if (Math.abs(aug[pivot][col]) < 1e-18)
                return null;
            if (pivot !== col) {
                const swap = aug[col];
                aug[col] = aug[pivot];
                aug[pivot] = swap;
            }
            for (let r = col + 1; r < 3; r++) {
                const factor = aug[r][col] / aug[col][col];
                for (let c = col; c < 4; c++)
                    aug[r][c] -= factor * aug[col][c];
            }
        }
        const solution = [0, 0, 0];
        for (let r = 2; r >= 0; r--) {
            let sum = aug[r][3];
            for (let c = r + 1; c < 3; c++)
                sum -= aug[r][c] * solution[c];
            solution[r] = sum / aug[r][r];
        }
        const cx = solution[0] / 2, cy = solution[1] / 2;
        const radiusSquared = solution[2] + cx * cx + cy * cy;
        if (!(radiusSquared > 0))
            return null;
        const radius = Math.sqrt(radiusSquared);
        if (radius < 1e-4 * span)
            return null;
        const tolerance = 1e-3 * Math.max(1, radius);
        for (const point of points)
            if (Math.abs(Math.hypot(point.at[0] - cx, point.at[1] - cy) - radius) > tolerance)
                return null;
        const edge = 1e-6 * span;
        if (cx - radius < xr[0] - edge || cx + radius > xr[1] + edge ||
            cy - radius < yr[0] - edge || cy + radius > yr[1] + edge)
            return null;
        const z = f(cx + radius, cy);
        if (z === null)
            return null;
        const zTolerance = 1e-4 * Math.max(1, Math.abs(z));
        for (let k = 0; k < 16; k++) {
            const angle = 2 * Math.PI * k / 16;
            const value = f(cx + radius * Math.cos(angle), cy + radius * Math.sin(angle));
            if (value === null || Math.abs(value - z) > zTolerance)
                return null;
        }
        return { at: [cx + radius, cy, z],
                 kind: Scene3D.kinkKind(f, cx + radius, cy, z, span),
                 hessian: null,
                 circle: { center: [cx, cy], radius: radius },
                 count: points.length };
    }

    /* Replace each same-height group of many stationary points that lies on
     * a circle by one critical-circle entry; isolated points stay points. */
    static criticalCircles(f, found, xr, yr, span) {
        const groups = [];
        for (const point of found) {
            const z = point.at[2];
            let group = null;
            for (const candidate of groups)
                if (Math.abs(candidate.z - z) <=
                    1e-4 * Math.max(1, Math.abs(z))) {
                    group = candidate;
                    break;
                }
            if (!group) {
                group = { z: z, points: [] };
                groups.push(group);
            }
            group.points.push(point);
        }
        const out = [];
        for (const group of groups) {
            const circle = Scene3D.criticalCircle(f, group.points, xr, yr, span);
            if (circle) {
                out.push(circle);
                continue;
            }
            for (const point of group.points)
                out.push(point);
        }
        return out;
    }

    /* The points where ∇f = 0 inside the rectangle: every cell of an n × n
     * grid where both partial derivatives change sign is a seed for Newton
     * on the gradient; a root that a nearby half-integer point satisfies as
     * well is taken there (the exact one, usually); the Hessian's
     * determinant and fxx say max, min or saddle.  A cell where Newton fails
     * is tried as a kink (|x|, a cone's vertex), found by pattern search. */
    static criticalPoints(f, xr, yr, n) {
        const found = [];
        const dx = (xr[1] - xr[0]) / n, dy = (yr[1] - yr[0]) / n;
        const gradAt = [];
        for (let i = 0; i <= n; i++) {
            const row = [];
            for (let j = 0; j <= n; j++)
                row.push(Scene3D.gradient2(f, xr[0] + i * dx, yr[0] + j * dy));
            gradAt.push(row);
        }
        const changes = (values) => {
            let neg = false, pos = false;
            for (const v of values) {
                if (v <= 0) neg = true;
                if (v >= 0) pos = true;
            }
            return neg && pos;
        };
        const span = Math.max(xr[1] - xr[0], yr[1] - yr[0]);
        for (let i = 0; i < n; i++)
            for (let j = 0; j < n; j++) {
                const g = [gradAt[i][j], gradAt[i + 1][j], gradAt[i][j + 1], gradAt[i + 1][j + 1]];
                if (g.some((v) => v === null))
                    continue;
                if (!changes(g.map((v) => v[0])) || !changes(g.map((v) => v[1])))
                    continue;
                const center = [xr[0] + (i + 0.5) * dx, yr[0] + (j + 0.5) * dy];
                let p = center.slice();
                for (let it = 0; it < 40; it++) {
                    const H = Scene3D.hessian(f, p[0], p[1]), q = Scene3D.gradient2(f, p[0], p[1]);
                    if (!H || !q)
                        break;
                    const det = H[0] * H[2] - H[1] * H[1];
                    if (Math.abs(det) < 1e-14)
                        break;
                    const step = [(H[2] * q[0] - H[1] * q[1]) / det, (H[0] * q[1] - H[1] * q[0]) / det];
                    p = [p[0] - step[0], p[1] - step[1]];
                    if (Math.abs(step[0]) + Math.abs(step[1]) < 1e-12 * span)
                        break;
                }
                let kink = false;
                if (p[0] < xr[0] || p[0] > xr[1] || p[1] < yr[0] || p[1] > yr[1]) {
                    p = null;
                } else {
                    const q0 = Scene3D.gradient2(f, p[0], p[1]);
                    if (!q0 || Math.hypot(q0[0], q0[1]) > 1e-6)
                        p = null;
                }
                if (p === null) {
                    const points = Scene3D.kinkPoints(f, xr, yr, center, dx, dy, span);
                    if (!points.length)
                        continue;
                    p = points[0];
                    kink = true;
                } else {
                    const q = Scene3D.gradient2(f, p[0], p[1]);
                    const snapped = [Math.round(p[0] * 2) / 2, Math.round(p[1] * 2) / 2];
                    if (Math.abs(snapped[0] - p[0]) < 1e-5 && Math.abs(snapped[1] - p[1]) < 1e-5) {
                        const s = Scene3D.gradient2(f, snapped[0], snapped[1]);
                        if (s && Math.hypot(s[0], s[1]) <= Math.max(1e-7, Math.hypot(q[0], q[1])))
                            p = snapped;
                    }
                }
                if (found.some((c) => Math.hypot(c.at[0] - p[0], c.at[1] - p[1]) < 1e-5 * span))
                    continue;
                const H = Scene3D.hessian(f, p[0], p[1]), z = f(p[0], p[1]);
                if (!H || z === null)
                    continue;
                let kind;
                if (kink)
                    kind = Scene3D.kinkKind(f, p[0], p[1], z, span);
                else {
                    const det = H[0] * H[2] - H[1] * H[1];
                    const scale = Math.max(1, H[0] * H[0] + H[2] * H[2]);
                    kind = det < -1e-6 * scale ? "saddle"
                         : det > 1e-6 * scale ? (H[0] > 0 ? "min" : "max") : "critical";
                }
                found.push({ at: [p[0], p[1], z], kind: kind, hessian: H });
            }
        return Scene3D.criticalCircles(f, found, xr, yr, span);
    }

    /* Critical points on the four edges of the box: where the derivative
     * along the edge is zero, classified by the second derivative there. */
    static boundaryCriticalPoints(f, xr, yr, n) {
        const found = [];
        const span = Math.max(xr[1] - xr[0], yr[1] - yr[0]);
        const snap = (v) => {
            const r = Math.round(v * 1e6) / 1e6;
            return Math.abs(v - r) < 1e-6 ? r : v;
        };
        const add = (x, y, second) => {
            const px = snap(x), py = snap(y);
            if (found.some((c) => Math.hypot(c.at[0] - px, c.at[1] - py) <
                                   1e-5 * span))
                return;
            const z = f(px, py);
            if (z === null)
                return;
            const kind = !second || Math.abs(second) < 1e-9 ? "critical"
                       : second > 0 ? "min" : "max";
            found.push({ at: [px, py, z], kind: kind, boundary: true });
        };
        const steps = n || 200;
        const scan = (fixed, from, to, horizontal) => {
            const h = 1e-6 * Math.max(1, Math.abs(fixed), Math.abs(from),
                                      Math.abs(to));
            const at = (t) => horizontal ? [t, fixed] : [fixed, t];
            const value = (t) => {
                const q = at(t);
                return f(q[0], q[1]);
            };
            const slope = (t) => {
                const a = value(t + h), b = value(t - h);
                return a === null || b === null ? null : (a - b) / (2 * h);
            };
            const curve = (t) => {
                const a = value(t + h), b = value(t), c = value(t - h);
                return a === null || b === null || c === null
                     ? null : (a - 2 * b + c) / (h * h);
            };
            let previous = null, previousT = null;
            for (let i = 0; i <= steps; i++) {
                const t = from + (to - from) * i / steps;
                if (t <= from + h || t >= to - h) {
                    previous = null;
                    continue;
                }
                const d = slope(t);
                if (d === null) {
                    previous = null;
                    continue;
                }
                if (previous !== null && ((previous < 0) !== (d < 0))) {
                    let a = previousT, b = t, da = previous;
                    for (let k = 0; k < 60; k++) {
                        const m = (a + b) / 2, dm = slope(m);
                        if (dm === null)
                            break;
                        if ((da < 0) !== (dm < 0)) {
                            b = m;
                        } else {
                            a = m;
                            da = dm;
                        }
                    }
                    const p = (a + b) / 2;
                    const q = at(p);
                    add(q[0], q[1], curve(p));
                }
                previous = d;
                previousT = t;
            }
        };
        scan(yr[0], xr[0], xr[1], true);
        scan(yr[1], xr[0], xr[1], true);
        scan(xr[0], yr[0], yr[1], false);
        scan(xr[1], yr[0], yr[1], false);
        return found;
    }

    /* A grid of gradients on the base plane: each arrow points up the
     * slope and is as long as its gradient is, relative to the strongest. */
    static gradientField(f, xr, yr, inside, n) {
        const out = [];
        let max = 0;
        for (let i = 0; i <= n; i++) {
            const x = xr[0] + (xr[1] - xr[0]) * i / n;
            for (let j = 0; j <= n; j++) {
                const y = yr[0] + (yr[1] - yr[0]) * j / n;
                if (!inside(x, y))
                    continue;
                const g = Scene3D.gradient2(f, x, y);
                if (!g)
                    continue;
                const len = Math.hypot(g[0], g[1]);
                if (!(len > 1e-12))
                    continue;
                out.push({ at: [x, y], g: g, len: len });
                max = Math.max(max, len);
            }
        }
        for (const q of out)
            q.len = q.len / (max || 1);
        return out;
    }

    /* Interior extrema of an explicit piece: the vertex of a cone or a
     * paraboloid, found on its own mesh. */
    surfaceExtrema() {
        for (const s of this.surfaces) {
            if (s.kind !== "z")
                continue;
            /* its critical points, exact and classified, say it better */
            if (this.levelSets.some((set) => set.surface === s.index && set.critical))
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
        if (text === "-0" || text === "-0.00")
            text = text.slice(1);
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

Scene3D.closures = new Map();
Scene3D.serial = 0;
Scene3D.cellSplit = new Regex(/\s{2,}/);
Scene3D.barPattern = new Regex(/\|([^|]+)\|/);
Scene3D.runPattern = new Regex(/^([-+]?[\d.]+(?:E[-+]?\d+)?):([-+]?[\d.]+(?:E[-+]?\d+)?):([-+]?[\d.]+(?:E[-+]?\d+)?)$/i);

/* Cubes along the longest side of the range for an implicit surface: as it
 * is drawn (its shading follows the gradient, so the facets do not show),
 * while a preview is dragged, and as the curve is looked for on it. */
Scene3D.implicitCells = 26;
Scene3D.paramCells = 48;
Scene3D.paramCurveCells = 120;
/* The grid and bisection count for two parametric surfaces' curve: each
 * sample projects onto the other surface, so the grid is coarser. */
Scene3D.paramParamCells = 64;
Scene3D.pathSteps = 400;
Scene3D.pathColor = "#613583";
/* data points: darker than the surfaces' palette, so a dot shows on them */
Scene3D.dataColors = ["#1a5fb4", "#c64600", "#26a269", "#9141ac"];
Scene3D.draftCells = 14;
Scene3D.curveCells = 64;
