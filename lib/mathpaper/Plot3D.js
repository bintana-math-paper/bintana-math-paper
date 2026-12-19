/*
 * Plot3D -- a `plot3d` region's Scene3D drawn with a Painter, in one pass.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 *
 * No widget and no external program: the same drawing goes to the sheet, a
 * PDF page, the printer or the settings dialog's preview.  It evaluates
 * nothing; everything numeric is the scene's, the surfaces' compiled `G`
 * included, which cuts a polygon where another surface crosses it.  The figure is laid out in a
 * design space `Plot3D.Design` units wide and scaled to the region, so a
 * label keeps its size relative to the drawing whatever the region's size.
 *
 * The sheet redraws on every click, so `drawSheet` keeps the figure as a
 * bitmap at the sheet's resolution and paints that; the PDF and the printer
 * draw it as vectors.
 *
 * The projection is orthographic with equal units on the three axes.  The
 * view follows gnuplot's convention, `rx` from the z axis and `rz` about it,
 * so the angles read as they would there; the screen basis is
 *   right  r = ( cos rz,          sin rz,         0      )
 *   up     u = (-cos rx sin rz,   cos rx cos rz,  sin rx )
 *   viewer v = ( sin rx sin rz,  -sin rx cos rz,  cos rx )
 * A region may ask instead for an oblique view of its own: the caballera
 * (cavalier) view, the x–z face true and the depth y oblique
 * (`Plot3D.basisOf`).  It is the same projection machinery -- a basis,
 * a depth to sort by and a viewer's direction for the light and the
 * outlines -- with `r` and `u` not orthogonal, as that view is.
 *
 * Surfaces are quadrilaterals clipped to the z range, shaded a little by
 * their angle to a light beside the viewer, and filled translucent from the
 * farthest to the nearest (the painter's algorithm, which is what gnuplot's
 * `pm3d depthorder` does too).  A quad is shaded by its corners' normals,
 * not its own, so the facets do not show, and the edges where a surface
 * turns away from the viewer are drawn over the fills as its outline, which
 * a translucent fill alone leaves to be guessed.  The side seen from below
 * (an explicit surface's underside, an implicit one's inside) is fainter:
 * the back of a bump seen through its front would otherwise darken it, and
 * the edge of that darker part reads as a cut.  An explicit surface carries
 * faint mesh lines, drawn with their quads in the depth order: where it is
 * flat they are a square grid, and where it rises they bend.  Its outline
 * goes on past the cusp where it ends as a suggestive contour, fading as
 * the surface flattens.  A surface is opaque unless its entry asks to
 * be seen through (`translucent`): seen through, the back of a surface
 * looked like part of its front.  The surface
 * whose level curves are drawn is coloured by height in their ramp, so a
 * ring lies on the band of its own colour: a slope seen face on gets about
 * the light a flat part gets, and only its colour says it has risen.  The curve, the axes and
 * the references are drawn over them, so a translucent surface never hides
 * the curve.
 *
 * Labels are placed after everything else is known: every tick number, axis
 * letter, line and the curve is an obstacle, and each label takes the
 * candidate position near its point that covers least, measured with the
 * Painter's own text widths.
 */
"use strict";

export class Plot3D {

    constructor(scene, spec, options) {
        this.scene = scene;
        this.spec = spec;
        this.axisSigns = Plot3D.signsOf(spec.view);
        this.draft = !!(options && options.draft);
        /* the object the dialog has selected: { kind, index } */
        this.highlight = options && options.highlight || null;
        this.refs = spec.references || {};
        const s = scene;
        this.panels = Plot3D.panelList(s, spec.panels || []);
        this.z0 = s.z[0] <= 0 && s.z[1] >= 0 ? 0 : s.z[0];
        this.red = "#c01c28";
        this.redHidden = "rgba(192,28,40,0.6)";
        this.ink = "#241f31";
        this.blue = "#1c71d8";
        this.font = "Cantarell 13";
        this.small = "Cantarell 11";
        const basis = Plot3D.basisOf(spec.view);
        if (basis) {
            /* a projection of its own: a face or the plan true, the other
             * axis oblique */
            this.rotation = null;
            this.r = basis.r;
            this.u = basis.u;
            this.vp = basis.vp;
        } else {
            this.rotation = Plot3D.chooseView(scene, spec);
            const a = this.rotation[0] * Math.PI / 180;
            const b = this.rotation[1] * Math.PI / 180;
            this.r = [Math.cos(b), Math.sin(b), 0];
            this.u = [-Math.cos(a) * Math.sin(b), Math.cos(a) * Math.cos(b), Math.sin(a)];
            this.vp = [Math.sin(a) * Math.sin(b), -Math.sin(a) * Math.cos(b), Math.cos(a)];
        }
        /* the viewer's direction as the projection takes it, and as a
         * normal of the scene meets it: z drawn zs times its length turns a
         * normal n into (nx, ny, nz / zs), so which side faces the viewer is
         * n · (vx, vy, vz / zs) */
        this.zs = Plot3D.zScale(s);
        const vz = this.vp[2] / this.zs, vl = Math.hypot(this.vp[0], this.vp[1], vz);
        this.v = [this.vp[0] / vl, this.vp[1] / vl, vz / vl];
        this.c = [(s.x[0] + s.x[1]) / 2, (s.y[0] + s.y[1]) / 2, (s.z[0] + s.z[1]) / 2];
        this.step = Plot3D.step(Math.max(s.x[1] - s.x[0], s.y[1] - s.y[0], (s.z[1] - s.z[0]) * this.zs));
        this.zstep = this.zs === 1 ? this.step : Plot3D.niceStep((s.z[1] - s.z[0]) / 4);
    }

    /* How much longer z is drawn than x and y: 1, equal units, unless the
     * z range is more than twice the wider of x and y (z = y² − x² on
     * [−8, 8]², z from −64 to 64, a sheet seen edge on) or under a quarter
     * of it (sin(x)/x, a flat ribbon); then a whole ratio that makes the box
     * about as tall as it is wide, or 0.4 of it, written beside the z axis. */
    static zScale(s) {
        const wide = Math.max(s.x[1] - s.x[0], s.y[1] - s.y[0]), tall = s.z[1] - s.z[0];
        if (!(wide > 0) || !(tall > 0))
            return 1;
        const ratio = tall / wide;
        if (ratio > 2)
            return 1 / Math.round(ratio);
        if (ratio < 0.25)
            return Math.round(0.4 / ratio);
        return 1;
    }

    /* The curves the scene found, one entry per intersection: its name, the
     * surfaces, and its primary chain (the longest, which carries the arc,
     * the centre and the direction). */
    curveGroups() {
        const s = this.scene;
        return (s.groups || []).map((g) => ({ name: g.name, of: g.of,
            orientation: g.orientation, curve: s.curves[g.first],
            curves: s.curves.slice(g.first, g.first + g.count) }));
    }

    /* The panels the scene has something for, in the order they are asked:
     * the projection is of the curves and a level panel of its level set,
     * so without them there is nothing to draw. */
    static panelList(s, asked) {
        const out = [];
        asked.forEach((q, i) => {
            if (q.kind === "projection" && s.curve)
                out.push({ kind: "projection" });
            else if (q.kind === "cut-y0")
                out.push({ kind: "cut-y0" });
            else if (q.kind === "levels") {
                const set = (s.levelSets || []).find((l) => l.at === i);
                if (set)
                    out.push({ kind: "levels", set: set });
            }
        });
        return out;
    }

    /* A surface z = f(x, y) whose f has no y is a cylinder along y: the
     * cut with y = 0 is its projection on the xz plane. */
    static alongY(s) {
        const y = new Regex(/(^|[^A-Za-z0-9_])y($|[^A-Za-z0-9_])/);
        let any = false;
        for (const surface of s.surfaces) {
            if (surface.kind !== "z")
                return false;
            for (const piece of surface.pieces) {
                if (y.IsMatch(piece))
                    return false;
                any = true;
            }
        }
        return any && !s.curve;
    }

    /* The z axis's name, with the ratio it is drawn at. */
    zName() {
        return this.zs === 1 ? "z" : this.zs < 1 ? "z (1:" + Math.round(1 / this.zs) + ")"
                                                 : "z (×" + this.zs + ")";
    }

    /* A tick step of 1, 2 or 5 times a power of ten near `span`. */
    static niceStep(span) {
        const power = Math.pow(10, Math.floor(Math.log10(span)));
        const f = span / power;
        return (f < 1.5 ? 1 : f < 3.5 ? 2 : f < 7.5 ? 5 : 10) * power;
    }

    static step(span) {
        return span <= 12 ? 1 : span <= 24 ? 2 : 5;
    }

    static dot(a, b) {
        return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    }

    /* ------------------------------------------------------------ the view */

    /* The book view (x towards the reader) unless it sees a plane or the
     * curve edge on: then the turn about z, nearest to it, that sees every
     * explicit surface and the curve's plane best. */
    static chooseView(scene, spec) {
        const view = spec.view;
        if (view && view.rotation)
            return view.rotation;
        const rx = 64, home = 118;
        const normals = [];
        for (const surface of scene.surfaces) {
            if (surface.kind !== "z" && surface.kind !== "parametric")
                continue;
            for (const mesh of surface.meshes) {
                const list = [];
                const rows = mesh.rows;
                for (let i = 0; i + 1 < rows.length; i += 2)
                    for (let j = 0; j + 1 < rows[i].length; j += 2) {
                        const n = Plot3D.normal(rows[i][j], rows[i + 1][j], rows[i][j + 1]);
                        if (n)
                            list.push(n);
                    }
                if (list.length)
                    normals.push(list);
            }
        }
        let plane = null;
        const c = scene.curve;
        if (c && c.closed) {
            const n = [0, 0, 0], p = c.points;
            for (let i = 0; i + 1 < p.length; i++) {
                const a = p[i], b = p[i + 1];
                n[0] += (a[1] - b[1]) * (a[2] + b[2]);
                n[1] += (a[2] - b[2]) * (a[0] + b[0]);
                n[2] += (a[0] - b[0]) * (a[1] + b[1]);
            }
            const len = Math.hypot(n[0], n[1], n[2]);
            if (len > 0)
                plane = [n[0] / len, n[1] / len, n[2] / len];
        }
        const score = rz => {
            const a = rx * Math.PI / 180, b = rz * Math.PI / 180;
            const t = [Math.sin(a) * Math.sin(b), -Math.sin(a) * Math.cos(b), Math.cos(a)];
            let worst = 1;
            for (const list of normals) {
                let sum = 0;
                for (const n of list)
                    sum += Math.abs(Plot3D.dot(n, t));
                worst = Math.min(worst, sum / list.length);
            }
            if (plane)
                worst = Math.min(worst, Math.abs(Plot3D.dot(plane, t)));
            return worst;
        };
        if (score(home) >= 0.3)
            return [rx, home];
        let best = home, value = -Infinity;
        for (let rz = 0; rz < 360; rz += 5) {
            let d = Math.abs(rz - home) % 360;
            d = Math.min(d, 360 - d);
            const v = score(rz) - 0.002 * d;
            if (v > value) { value = v; best = rz; }
        }
        return [rx, best];
    }

    /* The screen basis of a view's oblique projection, or null for the
     * free (or automatic) one.  A parallel projection is an affine map, so
     * a type is only its basis: `r` and `u` put a scene point on the
     * paper, and `vp` spans the kernel, so it orders depth.
     *
     *   cavalier (caballera): the x–z face true, the depth y at `angle`
     *     from the horizontal and `reduction` times long; towards the
     *     viewer, the positive axes in front, unless the view asks for it
     *     back (`depth: "back"`).
     *
     * `r` and `u` need not be orthogonal: the images of the true axes are
     * (1, 0) and (0, 1), which is the point of the view. */
    static basisOf(view) {
        if (!view || view.projection !== "cavalier")
            return null;
        const a = Math.max(10, Math.min(80, Number(view.angle) || 45)) * Math.PI / 180;
        const k = Math.max(0.1, Math.min(1, Number(view.reduction) || 0.5));
        const c = Math.cos(a), s = Math.sin(a);
        /* a view saved before the octants named a face or a depth */
        let name = view.face, signs = view.signs;
        if (name === "back") { name = "front"; signs = [1, -1, 1]; }
        else if (name === "left") { name = "right"; signs = [-1, 1, 1]; }
        else if (name === "bottom") { name = "top"; signs = [1, 1, -1]; }
        else if (!Plot3D.planes[name] && view.depth === "back") signs = [1, -1, 1];
        if (!Plot3D.planes[name])
            name = "front";
        if (!Array.isArray(signs) || signs.length !== 3)
            signs = [1, 1, 1];
        const s1 = name === "front" ? signs[0] : name === "right" ? signs[1] : signs[0];
        const s2 = name === "front" ? signs[2] : name === "right" ? signs[2] : signs[1];
        const sd = name === "front" ? signs[1] : name === "right" ? signs[0] : signs[2];
        const plane = Plot3D.planes[name];
        const r = [], u = [], vp = [];
        for (let i = 0; i < 3; i++) {
            r.push(s1 * plane.right[i] - k * c * sd * plane.depth[i]);
            u.push(s2 * plane.up[i] - k * s * sd * plane.depth[i]);
            vp.push(k * c * s1 * plane.right[i] + sd * plane.depth[i] +
                    k * s * s2 * plane.up[i]);
        }
        const len = Math.hypot(vp[0], vp[1], vp[2]);
        return { r: r, u: u, vp: [vp[0] / len, vp[1] / len, vp[2] / len] };
    }

    static normal(p, q, r) {
        if (!p || !q || !r || p[2] === null || q[2] === null || r[2] === null)
            return null;
        const ux = q[0] - p[0], uy = q[1] - p[1], uz = q[2] - p[2];
        const vx = r[0] - p[0], vy = r[1] - p[1], vz = r[2] - p[2];
        const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz,
              nz = ux * vy - uy * vx;
        const len = Math.sqrt(nx * nx + ny * ny + nz * nz);
        return len > 0 ? [nx / len, ny / len, nz / len] : null;
    }

    /* Model coordinates of a point on the screen plane, before the fit. */
    model(p) {
        const q = [p[0] - this.c[0], p[1] - this.c[1], (p[2] - this.c[2]) * this.zs];
        return { x: Plot3D.dot(q, this.r), y: Plot3D.dot(q, this.u), d: Plot3D.dot(q, this.vp) };
    }

    /* The pixel for a point of the scene.  A draw projects the same scene
     * points many times (a grid point is a corner of four quads, and the
     * curves reuse them), so the result is kept by the point's identity for
     * the length of the draw (`pointCache`, set by `drawDesign`). */
    at(p) {
        if (this.pointCache) {
            const known = this.pointCache.get(p);
            if (known)
                return known;
        }
        const m = this.model(p);
        const at = { x: this.ox + this.k * m.x, y: this.oy - this.k * m.y, d: m.d };
        if (this.pointCache)
            this.pointCache.set(p, at);
        return at;
    }

    /* The scale and origin that put the range box, the axes and their
     * letters inside the 3D part of the page. */
    fit(area) {
        const s = this.scene, ax = 0.8 * this.step;
        const probes = [];
        for (const x of s.x)
            for (const y of s.y)
                for (const z of s.z)
                    probes.push([x, y, z]);
        const ext = (k) => this.axisSigns ? (this.axisSigns[k] > 0 ? 1 : -1) : 1;
        probes.push([ext(0) > 0 ? s.x[1] + ax : s.x[0] - ax, 0, this.z0],
                    [0, ext(1) > 0 ? s.y[1] + ax : s.y[0] - ax, this.z0],
                    [0, 0, ext(2) > 0 ? s.z[1] + ax / this.zs
                                     : s.z[0] - ax / this.zs]);
        let l = Infinity, r = -Infinity, b = Infinity, t = -Infinity;
        for (const p of probes) {
            const m = this.model(p);
            l = Math.min(l, m.x); r = Math.max(r, m.x);
            b = Math.min(b, m.y); t = Math.max(t, m.y);
        }
        this.k = Math.min(area.w / (r - l), area.h / (t - b));
        this.ox = area.x + area.w / 2 - this.k * (l + r) / 2;
        this.oy = area.y + area.h / 2 + this.k * (b + t) / 2;
    }

    /* ------------------------------------------------------------ drawing */

    static rgb(hex) {
        return [Number.parseInt(hex.slice(1, 3), 16), Number.parseInt(hex.slice(3, 5), 16),
                Number.parseInt(hex.slice(5, 7), 16)];
    }

    static rgba(rgb, alpha) {
        return "rgba(" + Math.round(rgb[0]) + "," + Math.round(rgb[1]) + "," +
               Math.round(rgb[2]) + "," + alpha + ")";
    }

    /* Pango markup for "V_{cono}", "S_1", "x^2": the notation the labels and
     * equations of a spec use. */
    static markup(text) {
        const t = String(text).split("&").join("&amp;").split("<").join("&lt;")
                              .split(">").join("&gt;");
        let out = "";
        for (let i = 0; i < t.length; i++) {
            const c = t[i];
            if ((c === "_" || c === "^") && i + 1 < t.length) {
                const tag = c === "_" ? "sub" : "sup";
                let body;
                if (t[i + 1] === "{") {
                    const end = t.indexOf("}", i + 2);
                    body = end < 0 ? t.slice(i + 2) : t.slice(i + 2, end);
                    i = end < 0 ? t.length : end;
                } else {
                    body = t[i + 1];
                    i++;
                }
                out += "<" + tag + ">" + body + "</" + tag + ">";
            } else {
                out += c;
            }
        }
        return out;
    }

    text(p, text, x, y, color, font) {
        p.Font = font || this.font;
        p.Color = color || this.ink;
        p.Text(Plot3D.markup(text), x, y, { Markup: true });
    }

    measure(p, text, font) {
        p.Font = font || this.font;
        const m = Plot3D.markup(text);
        return { w: p.TextWidth(m, { Markup: true }), h: p.TextHeight(m, { Markup: true }) };
    }

    segment(p, a, b, color, width, dash) {
        p.Color = color;
        p.LineWidth = width;
        p.LineDash = dash || [];
        p.MoveTo(a.x, a.y);
        p.LineTo(b.x, b.y);
        p.Stroke();
        p.LineDash = [];
    }

    /* A filled arrowhead at `b`, pointing from `a`. */
    head(p, a, b, color, size) {
        const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy);
        if (!(len > 0))
            return;
        const ux = dx / len, uy = dy / len;
        p.Color = color;
        p.Polygon([b.x, b.y,
                   b.x - size * ux + size * 0.42 * uy, b.y - size * uy - size * 0.42 * ux,
                   b.x - size * ux - size * 0.42 * uy, b.y - size * uy + size * 0.42 * ux]);
        p.Fill();
    }

    polyline(p, points, color, width, dash) {
        p.Color = color;
        p.LineWidth = width;
        p.LineDash = dash || [];
        p.LineJoin = "Round";
        p.LineCap = "Round";
        /* Each unbroken run simplified in screen space: a straight
         * stretch costs two points, a bend keeps the points that make it. */
        let run = [];
        const flush = () => {
            const kept = Plot3D.simplify(run, Plot3D.curveTolerance);
            for (let i = 0; i < kept.length; i++)
                if (i === 0) p.MoveTo(kept[i].x, kept[i].y); else p.LineTo(kept[i].x, kept[i].y);
            run = [];
        };
        for (const q of points) {
            if (!q || q[2] === null) {
                flush();
                continue;
            }
            run.push(this.at(q));
        }
        flush();
        p.Stroke();
        p.LineDash = [];
    }

    /* Douglas-Peucker on projected points: the ends, and every point that
     * leaves the chord by more than `tolerance` design pixels. */
    static simplify(points, tolerance) {
        const n = points.length;
        if (n <= 2)
            return points.slice();
        const keep = [];
        for (let i = 0; i < n; i++)
            keep.push(i === 0 || i === n - 1);
        const stack = [[0, n - 1]];
        while (stack.length) {
            const span = stack.pop(), a = span[0], b = span[1];
            let far = -1, index = -1;
            for (let i = a + 1; i < b; i++) {
                const d = Plot3D.segmentDistance(points[i], points[a], points[b]);
                if (d > far) {
                    far = d;
                    index = i;
                }
            }
            if (far > tolerance) {
                keep[index] = true;
                stack.push([a, index], [index, b]);
            }
        }
        return points.filter((q, i) => keep[i]);
    }

    /* Distance from p to the segment a-b, in the plane. */
    static segmentDistance(p, a, b) {
        const dx = b.x - a.x, dy = b.y - a.y;
        const len = dx * dx + dy * dy;
        let t = len > 0 ? ((p.x - a.x) * dx + (p.y - a.y) * dy) / len : 0;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
    }

    /* The whole figure, scaled from the design space into width x height. */
    draw(p, width, height) {
        const k = width / Plot3D.Design;
        p.Push();
        p.Scale(k);
        this.drawDesign(p, Plot3D.Design, height / k);
        p.Pop();
    }

    drawDesign(p, width, height) {
        this.width = width;
        this.height = height;
        this.split = this.panels.length ? 0.64 : 1;
        this.obstacles = [];
        this.labels = [];
        this.pointCache = new Map();
        p.Antialias = true;
        p.Color = "#ffffff";
        p.Rectangle(0, 0, width, height);
        p.Fill();

        const title = String(this.spec.title || "").trim();
        if (title)
            this.text(p, title, 16, 10, this.ink, "Cantarell Bold 17");
        const top = title ? 48 : 16;
        this.fit({ x: 16, y: top, w: this.split * width - 32, h: height - top - 16 });

        this.drawPlanes(p);
        this.drawSurfaces(p);
        this.drawReferences(p);
        this.drawEdges(p);
        this.drawNormals(p);
        this.drawTangentNormal(p);
        this.drawLevels(p);
        this.drawPaths(p);
        this.drawData(p);
        this.drawCurve(p);
        this.drawHighlight(p);
        /* The labels first, which know whether a point is covered, and the
         * key after the curve, which knows whether a stretch of it is. */
        this.collectLabels();
        const keyBox = this.drawKey(p);
        /* a label is not placed over the key, which the figure's area
         * holds when there is no side panel */
        this.obstacles.push(keyBox);
        if (this.draft) {
            for (const l of this.labels)
                if (l.dot)
                    this.labelDot(p, l);
        } else {
            this.placeLabels(p, this.labels, { l: 4, r: this.split * width - 4, t: 4, b: height - 4 });
        }
        /* the panels share the column under the key, one over the other: each
         * keeps room for its title above and its axis numbers below, and the
         * legend a lone projection or cut draws */
        const several = this.panels.length > 1;
        const slice = (height - keyBox.b - 30) / Math.max(1, this.panels.length);
        this.panels.forEach((panel, i) => {
            const reserve = !several ? 150 : panel.kind === "levels" ? 64 : 100;
            this.drawPanel(p, { x: this.split * width + 40,
                                y: keyBox.b + (several ? 30 : 44) + i * slice + (i ? 14 : 0),
                                w: width - this.split * width - 60,
                                h: Math.max(60, slice - reserve) }, panel);
        });
        const errors = this.scene.errors || [];
        if (errors.length) {
            const message = errors.join("; ");
            this.text(p, message, 16, height - 26, "#a51d2d", this.small);
        }
    }

    /* The coordinate planes through the origin, faint, behind everything. */
    drawPlanes(p) {
        const s = this.scene, st = this.step;
        const mode = this.refs.planes === undefined ? "full" : this.refs.planes;
        if (!mode || mode === "none")
            return;
        const half = mode === "positive";
        const X0 = half ? Math.max(0, s.x[0]) : s.x[0];
        const Y0 = half ? Math.max(0, s.y[0]) : s.y[0];
        const Z0 = half ? Math.max(0, s.z[0]) : s.z[0];
        const flat = (a, b) => this.segment(p, this.at(a), this.at(b), "#d0d0d0", 0.8);
        const wall = (a, b) => this.segment(p, this.at(a), this.at(b), "#b8b8b8", 0.7, [2, 3]);
        for (let i = Math.ceil(X0 / st) * st; i <= s.x[1] + 1e-9; i += st)
            flat([i, Y0, this.z0], [i, s.y[1], this.z0]);
        for (let j = Math.ceil(Y0 / st) * st; j <= s.y[1] + 1e-9; j += st)
            flat([X0, j, this.z0], [s.x[1], j, this.z0]);
        if (s.y[0] <= 0 && s.y[1] >= 0) {
            for (let i = Math.ceil(X0 / st) * st; i <= s.x[1] + 1e-9; i += st)
                wall([i, 0, Z0], [i, 0, s.z[1]]);
            for (let k = Math.ceil(Z0 / this.zstep) * this.zstep; k <= s.z[1] + 1e-9; k += this.zstep)
                wall([X0, 0, k], [s.x[1], 0, k]);
        }
        if (s.x[0] <= 0 && s.x[1] >= 0) {
            for (let j = Math.ceil(Y0 / st) * st; j <= s.y[1] + 1e-9; j += st)
                wall([0, j, Z0], [0, j, s.z[1]]);
            for (let k = Math.ceil(Z0 / this.zstep) * this.zstep; k <= s.z[1] + 1e-9; k += this.zstep)
                wall([0, Y0, k], [0, s.y[1], k]);
        }
    }

    /* Sutherland-Hodgman against the box lo..hi on each axis: a
     * parametric surface is not sampled over the range, and leaves it. */
    static clipBox(poly, lo, hi) {
        const cut = (list, k, at, keep) => {
            const out = [];
            for (let i = 0; i < list.length; i++) {
                const a = list[i], b = list[(i + 1) % list.length];
                const ia = keep * (a[k] - at) >= 0, ib = keep * (b[k] - at) >= 0;
                if (ia) out.push(a);
                if (ia !== ib) {
                    const t = (at - a[k]) / (b[k] - a[k]);
                    const m = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t,
                               a[2] + (b[2] - a[2]) * t];
                    m[k] = at;
                    out.push(m);
                }
            }
            return out;
        };
        let out = poly;
        for (let k = 0; k < 3 && out.length >= 3; k++) {
            out = cut(out, k, lo[k], 1);
            if (out.length >= 3)
                out = cut(out, k, hi[k], -1);
        }
        return out;
    }

    /* Sutherland-Hodgman against z >= lo and z <= hi. */
    static clipZ(poly, lo, hi) {
        const cut = (list, inside, at) => {
            const out = [];
            for (let i = 0; i < list.length; i++) {
                const a = list[i], b = list[(i + 1) % list.length];
                const ia = inside(a), ib = inside(b);
                if (ia) out.push(a);
                if (ia !== ib) {
                    const t = (at - a[2]) / (b[2] - a[2]);
                    out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, at]);
                }
            }
            return out;
        };
        let out = cut(poly, q => q[2] >= lo, lo);
        if (out.length >= 3)
            out = cut(out, q => q[2] <= hi, hi);
        return out;
    }

    /* Inside the range box, give or take a rounding. */
    inBox(q) {
        const s = this.scene;
        const e = 1e-9 * Math.max(s.x[1] - s.x[0], s.y[1] - s.y[0], s.z[1] - s.z[0]);
        return q[0] >= s.x[0] - e && q[0] <= s.x[1] + e && q[1] >= s.y[0] - e &&
               q[1] <= s.y[1] + e && q[2] >= s.z[0] - e && q[2] <= s.z[1] + e;
    }

    /* A polygon cut where the other surfaces cross it, each `G` (lhs − rhs,
     * compiled) changing sign along an edge where it is zero, linearly.
     * Each piece lies on one side of every other surface and carries the
     * signs as its key.  The painter's order is by a polygon's centre: a
     * quad that straddles a crossing, sorted whole, pokes through the
     * other surface in teeth along the curve; its pieces sort apart. */
    static crossCut(poly, cutters) {
        let pieces = [{ poly: poly, key: "" }];
        for (const G of cutters) {
            const next = [];
            for (const piece of pieces) {
                const list = piece.poly, g = [];
                let pos = false, neg = false, finite = true;
                for (const q of list) {
                    const v = G(q[0], q[1], q[2]);
                    if (!Number.isFinite(v))
                        finite = false;
                    if (v > 0) pos = true;
                    if (v < 0) neg = true;
                    g.push(v);
                }
                if (!finite || !(pos && neg)) {
                    next.push({ poly: list, key: piece.key + (!finite ? "?" : pos ? "+" : "-") });
                    continue;
                }
                const up = [], down = [];
                for (let i = 0; i < list.length; i++) {
                    const j = (i + 1) % list.length;
                    const a = list[i], b = list[j], ga = g[i], gb = g[j];
                    (ga >= 0 ? up : down).push(a);
                    if ((ga >= 0) !== (gb >= 0)) {
                        const t = ga / (ga - gb);
                        const m = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t,
                                   a[2] + (b[2] - a[2]) * t];
                        up.push(m);
                        down.push(m);
                    }
                }
                if (up.length >= 3)
                    next.push({ poly: up, key: piece.key + "+" });
                if (down.length >= 3)
                    next.push({ poly: down, key: piece.key + "-" });
            }
            pieces = next;
        }
        return pieces;
    }

    /* A segment cut the same way, each stretch keyed like the pieces. */
    static crossCutSegment(a, b, cutters) {
        let stretches = [{ a: a, b: b, key: "" }];
        for (const G of cutters) {
            const next = [];
            for (const s of stretches) {
                const ga = G(s.a[0], s.a[1], s.a[2]), gb = G(s.b[0], s.b[1], s.b[2]);
                if (!Number.isFinite(ga) || !Number.isFinite(gb)) {
                    next.push({ a: s.a, b: s.b, key: s.key + "?" });
                    continue;
                }
                if ((ga > 0 && gb < 0) || (ga < 0 && gb > 0)) {
                    const t = ga / (ga - gb);
                    const m = [s.a[0] + (s.b[0] - s.a[0]) * t, s.a[1] + (s.b[1] - s.a[1]) * t,
                               s.a[2] + (s.b[2] - s.a[2]) * t];
                    next.push({ a: s.a, b: m, key: s.key + (ga > 0 ? "+" : "-") });
                    next.push({ a: m, b: s.b, key: s.key + (gb > 0 ? "+" : "-") });
                } else {
                    next.push({ a: s.a, b: s.b, key: s.key + (ga > 0 || gb > 0 ? "+" : "-") });
                }
            }
            stretches = next;
        }
        return stretches;
    }

    /* A polygon of the scene as drawn: projected, with its mean depth. */
    projected(poly, color, key) {
        const screen = [], depths = [];
        let depth = 0;
        for (const q of poly) {
            const m = this.at(q);
            screen.push(m.x, m.y);
            depths.push(m.d);
            depth += m.d;
        }
        return { screen: screen, depths: depths, depth: depth / poly.length,
                 color: color, key: key, poly: poly };
    }

    /* A quad that is already four scene points: the same projected shape as
     * `projected`, taking the points directly. */
    projected4(a, b, c, d, color) {
        const pa = this.at(a), pb = this.at(b), pc = this.at(c), pd = this.at(d);
        return { screen: [pa.x, pa.y, pb.x, pb.y, pc.x, pc.y, pd.x, pd.y],
                 depths: [pa.d, pb.d, pc.d, pd.d],
                 depth: (pa.d + pb.d + pc.d + pd.d) / 4,
                 color: color, key: "", poly: [a, b, c, d] };
    }

    /* A mesh line on a drawn polygon. */
    static line(owner, a, b, color) {
        if (!owner.lines) {
            owner.lines = [];
            owner.lineColor = color;
        }
        owner.lines.push(a.x, a.y, b.x, b.y);
    }

    /* The polygon's pieces as drawn polygons, and the mesh lines (pairs of
     * scene points) on their side.  Most polygons are crossed by nothing:
     * one look at the signs (or the caller's, from G at the mesh's shared
     * vertices), and no pieces are built for them. */
    pushPieces(quads, poly, cutters, color, segments, lineColor, known) {
        let crossed = known === true;
        for (let c = 0; c < cutters.length && known === undefined && !crossed; c++) {
            const G = cutters[c];
            let pos = false, neg = false;
            for (const q of poly) {
                const v = G(q[0], q[1], q[2]);
                if (v > 0) pos = true;
                else if (v < 0) neg = true;
            }
            crossed = pos && neg;
        }
        if (!crossed) {
            const quad = this.projected(poly, color, "");
            quads.push(quad);
            if (segments)
                for (const seg of segments)
                    Plot3D.line(quad, this.at(seg[0]), this.at(seg[1]), lineColor);
            return;
        }
        const made = [];
        for (const piece of Plot3D.crossCut(poly, cutters)) {
            const quad = this.projected(piece.poly, color, piece.key);
            made.push(quad);
            quads.push(quad);
        }
        if (!made.length || !segments)
            return;
        for (const seg of segments)
            for (const s of Plot3D.crossCutSegment(seg[0], seg[1], cutters)) {
                const owner = made.find((q) => q.key === s.key) || made[0];
                Plot3D.line(owner, this.at(s.a), this.at(s.b), lineColor);
            }
    }

    drawSurfaces(p) {
        const s = this.scene;
        /* A light over the viewer's left shoulder. */
        let light = [this.v[0] + 0.5 * this.u[0] - 0.4 * this.r[0],
                     this.v[1] + 0.5 * this.u[1] - 0.4 * this.r[1],
                     this.v[2] + 0.5 * this.u[2] - 0.4 * this.r[2]];
        const ll = Math.hypot(light[0], light[1], light[2]);
        light = [light[0] / ll, light[1] / ll, light[2] / ll];
        const quads = [];
        this.silhouettes = [];
        const z0 = s.z[0], z1 = s.z[1];
        for (const surface of s.surfaces) {
            const rgb = Plot3D.rgb(surface.color);
            const edgeColor = Plot3D.rgba(rgb.map((v) => v * 0.55), 0.85);
            const meshColor = Plot3D.rgba(rgb.map((v) => v * 0.5), 0.3);
            /* The surface whose level curves are drawn is coloured by its
             * height in their ramp: each ring then lies on the band of its
             * own colour, which shows where the surface is even on a slope
             * seen face on, which the light alone cannot. */
            const tint = this.tintOf(surface);
            /* 33 shades, so a colour string is built once per shade.  The
             * side seen from below (an explicit surface's underside, an
             * implicit one's inside) is darker on an opaque surface, as a
             * two-sided one is; on a translucent one it is fainter, so the
             * back of a bump seen through its front does not darken it
             * into a false edge. */
            const look = this.lookOf(surface);
            const first = quads.length;
            const colors = [], under = [];
            for (let k = 0; k <= 32; k++) {
                const shade = 0.72 + 0.28 * k / 32;
                const back = shade * look.underShade;
                colors.push(Plot3D.rgba([rgb[0] * shade, rgb[1] * shade, rgb[2] * shade], look.alpha));
                under.push(Plot3D.rgba([rgb[0] * back, rgb[1] * back, rgb[2] * back], look.under));
            }
            for (const mesh of surface.meshes) {
                if (mesh.triangles) {
                    this.meshTriangles(this.draft && mesh.draft ? mesh.draft : mesh,
                                       colors, light, quads, edgeColor, under);
                    continue;
                }
                const rows = mesh.rows;
                const normals = Plot3D.rowNormals(rows);
                /* which way each quad faces the viewer, for the outline */
                const facing = rows.map(() => []);
                /* An explicit surface carries faint mesh lines, every eighth
                 * row and column (a disc: eight circles, twelve spokes): flat,
                 * they are a square grid; on a bump, they bend, and its
                 * slope reads down to its foot. */
                const lineI = mesh.disc ? 4 : 8, lineJ = 8;
                /* a parametric one, its coordinate lines u, v = const */
                const lined = mesh.f !== undefined || mesh.param === true;
                const boxed = mesh.param === true;
                /* While a drag turns the view, every other row and column. */
                const st = this.draft && rows.length > 6 && rows[0].length > 6 ? 2 : 1;
                /* The other surfaces' G and its value at each grid point,
                 * from the scene: a point is a corner of four quads. */
                const cross = mesh.cross || [];
                const cutters = cross.map((c) => c.G), grids = cross.map((c) => c.values);
                /* a body's piece: which way its normals point out of it */
                const outward = mesh.G ? Plot3D.outwardSign(rows, normals, mesh.G) : 0;
                const mark = this.silhouettes.length;
                for (let i = 0; i + 1 < rows.length; i += st)
                    for (let j = 0; j + 1 < rows[i].length; j += st) {
                        const i1 = Math.min(i + st, rows.length - 1);
                        const j1 = Math.min(j + st, rows[i].length - 1);
                        const a = rows[i][j], b = rows[i1][j], c = rows[i1][j1], d = rows[i][j1];
                        if (a[2] === null || b[2] === null || c[2] === null || d[2] === null)
                            continue;
                        const inside = boxed ? this.inBox(a) && this.inBox(b) && this.inBox(c) && this.inBox(d)
                                     : a[2] >= z0 && a[2] <= z1 && b[2] >= z0 && b[2] <= z1 &&
                                       c[2] >= z0 && c[2] <= z1 && d[2] >= z0 && d[2] <= z1;
                        /* A quad wholly inside is four points; only a clipped
                         * or trimmed one needs the polygon array. */
                        let poly = null, trimmed = false, dropped = false;
                        if (!inside) {
                            poly = boxed ? Plot3D.clipBox([a, b, c, d], [s.x[0], s.y[0], z0], [s.x[1], s.y[1], z1])
                                         : Plot3D.clipZ([a, b, c, d], z0, z1);
                            if (poly.length < 3)
                                continue;
                        }
                        /* a body's piece, only where the other inequalities hold */
                        for (const keep of mesh.inside || []) {
                            const v = keep.values;
                            const va = v[i][j], vb = v[i1][j], vc = v[i1][j1], vd = v[i][j1];
                            if (inside && va <= 0 && vb <= 0 && vc <= 0 && vd <= 0)
                                continue;
                            if (va > 0 && vb > 0 && vc > 0 && vd > 0) {
                                poly = null;
                                dropped = true;
                                break;
                            }
                            if (!poly)
                                poly = [a, b, c, d];
                            poly = Plot3D.keepSide(poly, keep.G);
                            trimmed = true;
                            if (!poly)
                                break;
                        }
                        if (dropped || (trimmed && !poly))
                            continue;
                        /* the quad's shade: the four corner normals lined up
                         * and added, or a normal from its points; scalars,
                         * because this runs once per quad */
                        const n0 = normals[i][j], n1 = normals[i1][j],
                              n2 = normals[i1][j1], n3 = normals[i][j1];
                        let nx = 0, ny = 0, nz = 0, len = 0;
                        if (n0 && n1 && n2 && n3) {
                            const s1 = Plot3D.dot(n1, n0) < 0 ? -1 : 1;
                            const s2 = Plot3D.dot(n2, n0) < 0 ? -1 : 1;
                            const s3 = Plot3D.dot(n3, n0) < 0 ? -1 : 1;
                            nx = n0[0] + s1 * n1[0] + s2 * n2[0] + s3 * n3[0];
                            ny = n0[1] + s1 * n1[1] + s2 * n2[1] + s3 * n3[1];
                            nz = n0[2] + s1 * n1[2] + s2 * n2[2] + s3 * n3[2];
                            len = Math.sqrt(nx * nx + ny * ny + nz * nz);
                        } else {
                            const n = Plot3D.normal(a, b, c) || Plot3D.normal(a, b, d);
                            if (n) {
                                nx = n[0]; ny = n[1]; nz = n[2];
                                len = 1;
                            }
                        }
                        let face = 0, k = 16;
                        if (len > 0) {
                            const v = this.v;
                            face = nx * v[0] + ny * v[1] + nz * v[2] >= 0 ? 1 : -1;
                            const c = (face < 0 ? -1 : 1) *
                                      (nx * light[0] + ny * light[1] + nz * light[2]) / len;
                            k = c > 0 ? Math.round(32 * c) : 0;
                            facing[i][j] = face;
                        }
                        /* an explicit mesh's normals point up (+z); a
                         * cylinder's way depends on its trace's; a body's
                         * piece is seen from inside where it faces away from
                         * its outward normal */
                        const below = outward ? face === -outward
                                              : mesh.f !== undefined && face === -1;
                        let zm = 0;
                        if (poly)
                            for (const q of poly)
                                zm += q[2] / poly.length;
                        else
                            zm = (a[2] + b[2] + c[2] + d[2]) / 4;
                        const color = tint ? tint(zm, k, below) : below ? under[k] : colors[k];
                        /* not on the side seen from below: through the
                         * near slope, the far one's lines are only clutter */
                        let segments = null;
                        if (lined && inside && !below && !trimmed) {
                            if (i > 0 && i % lineI === 0)
                                segments = [[a, d]];
                            if ((j > 0 || mesh.disc) && j % lineJ === 0)
                                (segments || (segments = [])).push([a, b]);
                        }
                        let known;
                        if (inside && !trimmed) {
                            known = false;
                            for (const g of grids) {
                                const va = g[i][j], vb = g[i1][j], vc = g[i1][j1], vd = g[i][j1];
                                if ((va > 0 || vb > 0 || vc > 0 || vd > 0) &&
                                    (va < 0 || vb < 0 || vc < 0 || vd < 0)) {
                                    known = true;
                                    break;
                                }
                            }
                        }
                        if (inside && !trimmed && !cutters.length && !segments)
                            quads.push(this.projected4(a, b, c, d, color));
                        else {
                            if (!poly)
                                poly = [a, b, c, d];
                            this.pushPieces(quads, poly, cutters, color, segments, meshColor, known);
                        }
                    }
                if (st === 1) {
                    this.gridOutline(rows, facing, edgeColor);
                    if (mesh.f !== undefined)
                        this.suggestive(rows, normals, rgb);
                }
                this.keepOutline(mesh, mark);
            }
            if (look !== Plot3D.opaque)
                for (let q = first; q < quads.length; q++)
                    quads[q].translucent = true;
        }
        quads.sort((a, b) => a.depth - b.depth);
        this.cover = Plot3D.cover(quads);
        /* Opaque, every polygon a little larger than it is, so neighbours
         * overlap: a PDF viewer antialiases each edge on its own, and two
         * abutting fills let a hair of the paper show along their seam. */
        for (const q of quads)
            if (!q.translucent)
                Plot3D.outset(q.screen, 1.2);
        /* Without antialiasing, neighbouring translucent quads share their
         * edges exactly: no light seams where they meet. */
        p.Antialias = false;
        for (const q of quads) {
            p.Color = q.color;
            p.Polygon(q.screen);
            p.Fill();
            if (q.lines) {
                /* in the depth order, so a nearer fill veils a farther line */
                p.Antialias = true;
                p.Color = q.lineColor;
                p.LineWidth = 0.8;
                for (let n = 0; n < q.lines.length; n += 4) {
                    p.MoveTo(q.lines[n], q.lines[n + 1]);
                    p.LineTo(q.lines[n + 2], q.lines[n + 3]);
                }
                p.Stroke();
                p.Antialias = false;
            }
        }
        p.Antialias = true;
        /* The outline over the fills: where the surface turns from facing
         * the viewer to facing away, its edge, which a translucent fill
         * alone barely shows.  A stretch an opaque surface (or the near
         * side of its own) covers is only a trace, and a covered suggestive
         * contour is not drawn: drawn whole, the back of a sphere showed
         * through the plane in front of it. */
        for (const e of this.silhouettes) {
            let color = e.color;
            if (this.hidden([(e.a[0] + e.b[0]) / 2, (e.a[1] + e.b[1]) / 2,
                             (e.a[2] + e.b[2]) / 2], true)) {
                e.covered = true;
                if (e.suggestive)
                    continue;
                color = Plot3D.fade(color, 0.15);
            }
            this.segment(p, this.at(e.a), this.at(e.b), color, 1.2);
        }
    }

    /* The light's share, 0 to 32, on the side of a surface the viewer
     * sees: its normal turned towards the viewer (`facing` −1 turns it)
     * and Lambert's cosine, none when that side faces away from the light.
     * The cosine's absolute value lit a slope turned from the light as if
     * it faced it, and a rounded surface read flatter. */
    static lit(n, facing, light, len) {
        const c = (facing < 0 ? -1 : 1) * Plot3D.dot(n, light) / (len || 1);
        return c > 0 ? Math.round(32 * c) : 0;
    }

    /* A screen polygon pushed out by `by` from its centre, in place: it is
     * the quad's own array, made by `projected` and drawn after this. */
    static outset(s, by) {
        let cx = 0, cy = 0;
        const n = s.length / 2;
        for (let i = 0; i < s.length; i += 2) {
            cx += s[i] / n;
            cy += s[i + 1] / n;
        }
        for (let i = 0; i < s.length; i += 2) {
            const dx = s[i] - cx, dy = s[i + 1] - cy;
            const len = Math.sqrt(dx * dx + dy * dy);
            if (len > 0) {
                s[i] += by * dx / len;
                s[i + 1] += by * dy / len;
            }
        }
        return s;
    }

    /* A surface's opacities: `Plot3D.opaque`, or `Plot3D.translucent` when
     * its entry in the spec asks to be seen through. */
    lookOf(surface) {
        if (surface.kind === "tangent")
            return Plot3D.translucent;
        const list = this.spec.surfaces || [];
        const entry = list[surface.index];
        return entry && entry.translucent === true ? Plot3D.translucent : Plot3D.opaque;
    }

    /* For the surface with level curves, a colour by height: 97 bands of
     * the levels' ramp, each in the light's 33 shades, cached as text. */
    tintOf(surface) {
        const L = (this.scene.levelSets || []).find((set) => set.surface === surface.index);
        if (!L)
            return null;
        const cache = new Map(), span = L.hi > L.lo ? L.hi - L.lo : 1;
        return (z, k, below) => {
            let t = (z - L.lo) / span;
            t = t < 0 ? 0 : t > 1 ? 1 : t;
            const key = (Math.round(t * 96) * 33 + k) * 2 + (below ? 1 : 0);
            let color = cache.get(key);
            if (color === undefined) {
                const look = this.lookOf(surface);
                const shade = (0.72 + 0.28 * k / 32) * (below ? look.underShade : 1);
                const rgb = Plot3D.ramp(Math.round(t * 96) / 96).map((v) => v * shade);
                color = Plot3D.rgba(rgb, below ? look.tintUnder : look.tint);
                cache.set(key, color);
            }
            return color;
        };
    }

    /* Suggestive contours (DeCarlo et al., 2003): where the surface is about
     * to turn into an outline -- n·v, the cosine to the viewer, has a minimum
     * along the view's direction on the surface -- on the side that faces
     * the viewer.  They carry an outline on past the cusp where it ends and
     * fade as the surface flattens, as a hand would draw the foot of a bump. */
    suggestive(rows, normals, rgb) {
        const nI = rows.length, nJ = rows[0].length, v = this.v;
        const z0 = this.scene.z[0], z1 = this.scene.z[1];
        const ok = (i, j) => i >= 0 && i < nI && j >= 0 && j < nJ && normals[i][j] &&
                             rows[i][j][2] !== null && rows[i][j][2] >= z0 && rows[i][j][2] <= z1;
        const s = [], D = [];
        for (let i = 0; i < nI; i++) {
            s.push([]);
            for (let j = 0; j < nJ; j++)
                s[i].push(ok(i, j) ? Plot3D.dot(normals[i][j], v) : null);
        }
        /* a field's gradient along the surface, by its differences across
         * the grid, dotted with the view's direction on the surface */
        const along = (f, i, j) => {
            const i0 = ok(i - 1, j) && f[i - 1][j] !== null ? i - 1 : i;
            const i1 = ok(i + 1, j) && f[i + 1][j] !== null ? i + 1 : i;
            const j0 = ok(i, j - 1) && f[i][j - 1] !== null ? j - 1 : j;
            const j1 = ok(i, j + 1) && f[i][j + 1] !== null ? j + 1 : j;
            if (i0 === i1 || j0 === j1)
                return null;
            const p = rows, a = p[i1][j], b = p[i0][j], c = p[i][j1], d = p[i][j0];
            const pu = [a[0] - b[0], a[1] - b[1], a[2] - b[2]], pv = [c[0] - d[0], c[1] - d[1], c[2] - d[2]];
            const fu = f[i1][j] - f[i0][j], fv = f[i][j1] - f[i][j0];
            const uu = Plot3D.dot(pu, pu), uv = Plot3D.dot(pu, pv), vv = Plot3D.dot(pv, pv);
            const det = uu * vv - uv * uv;
            if (!(Math.abs(det) > 0))
                return null;
            const ca = (vv * fu - uv * fv) / det, cb = (uu * fv - uv * fu) / det;
            const g = [ca * pu[0] + cb * pv[0], ca * pu[1] + cb * pv[1], ca * pu[2] + cb * pv[2]];
            const n = normals[i][j], sn = Plot3D.dot(n, v);
            const w = [v[0] - sn * n[0], v[1] - sn * n[1], v[2] - sn * n[2]];
            const wl = Math.hypot(w[0], w[1], w[2]);
            return wl > 1e-6 ? Plot3D.dot(g, w) / wl : null;
        };
        for (let i = 0; i < nI; i++) {
            D.push([]);
            for (let j = 0; j < nJ; j++)
                D[i].push(s[i][j] === null ? null : along(s, i, j));
        }
        const limit = Plot3D.suggestLimit;
        for (let i = 0; i + 1 < nI; i++)
            for (let j = 0; j + 1 < nJ; j++) {
                const c = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]];
                let bad = false, smin = 1, dpos = 0;
                for (const q of c) {
                    const sv = s[q[0]][q[1]], dv = D[q[0]][q[1]];
                    if (sv === null || dv === null || sv <= 0) { bad = true; break; }
                    smin = sv < smin ? sv : smin;
                    if (dv > 0) dpos++;
                }
                if (bad || dpos === 0 || dpos === 4 || smin > limit)
                    continue;
                /* a minimum, not a maximum: n·v grows past the line, along w */
                const dd = along(D, i, j);
                /* clearly a minimum: on a flat part n·v is constant and its
                 * derivative's zeros are rounding noise */
                if (dd === null || dd <= Plot3D.suggestCurve)
                    continue;
                const cut = [];
                for (let e = 0; e < 4; e++) {
                    const p = c[e], q = c[(e + 1) % 4];
                    const a = D[p[0]][p[1]], b = D[q[0]][q[1]];
                    if ((a > 0) !== (b > 0)) {
                        const t = a / (a - b), A = rows[p[0]][p[1]], B = rows[q[0]][q[1]];
                        cut.push([A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t]);
                    }
                }
                if (cut.length !== 2)
                    continue;
                /* fainter as the surface faces the viewer more */
                const alpha = 0.85 * (1 - smin / limit);
                this.silhouettes.push({ a: cut[0], b: cut[1], suggestive: true,
                                        color: Plot3D.rgba(rgb.map((x) => x * 0.55), alpha.toFixed(2)) });
            }
    }

    /* The edges between grid quads that face opposite ways, inside the z
     * range. */
    gridOutline(rows, facing, color) {
        const ok = (q) => q[2] !== null && this.inBox(q);
        for (let i = 0; i + 1 < rows.length; i++)
            for (let j = 0; j + 1 < rows[i].length; j++) {
                const f = facing[i][j];
                if (!f)
                    continue;
                const below = i + 2 < rows.length ? facing[i + 1][j] : undefined;
                const right = j + 2 < rows[i].length ? facing[i][j + 1] : undefined;
                if (below && below !== f && ok(rows[i + 1][j]) && ok(rows[i + 1][j + 1]))
                    this.silhouettes.push({ a: rows[i + 1][j], b: rows[i + 1][j + 1], color: color });
                if (right && right !== f && ok(rows[i][j + 1]) && ok(rows[i + 1][j + 1]))
                    this.silhouettes.push({ a: rows[i][j + 1], b: rows[i + 1][j + 1], color: color });
            }
    }

    /* A unit normal at every point of a grid mesh, from its neighbours
     * (one-sided at an edge or beside a hole): a quad shaded by its
     * corners' normals shows no facets. */
    static rowNormals(rows) {
        const out = [];
        const at = (i, j) => i >= 0 && i < rows.length && j >= 0 && j < rows[i].length &&
                             rows[i][j][2] !== null ? rows[i][j] : null;
        for (let i = 0; i < rows.length; i++) {
            const row = [];
            for (let j = 0; j < rows[i].length; j++) {
                const c = at(i, j);
                if (!c) {
                    row.push(null);
                    continue;
                }
                const u0 = at(i - 1, j) || c, u1 = at(i + 1, j) || c;
                const v0 = at(i, j - 1) || c, v1 = at(i, j + 1) || c;
                const ux = u1[0] - u0[0], uy = u1[1] - u0[1], uz = u1[2] - u0[2];
                const vx = v1[0] - v0[0], vy = v1[1] - v0[1], vz = v1[2] - v0[2];
                const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz,
                      nz = ux * vy - uy * vx;
                const len = Math.sqrt(nx * nx + ny * ny + nz * nz);
                row.push(len > 0 ? [nx / len, ny / len, nz / len] : null);
            }
            out.push(row);
        }
        return out;
    }

    /* An implicit surface's triangles, inside the box already; each is
     * shaded by its vertices' normals (the surface's gradient), which hides
     * the facets of the marching tetrahedra. */
    meshTriangles(mesh, colors, light, quads, edgeColor, under) {
        const mark = this.silhouettes.length;
        const screen = mesh.vertices.map((q) => this.at(q));
        /* the other surfaces' G at the shared vertices, from the scene */
        const cross = mesh.cross || [];
        const cutters = cross.map((c) => c.G), grids = cross.map((c) => c.values);
        const normals = mesh.normals || [];
        /* an edge's first triangle's facing, to find the outline */
        const edges = new Map(), total = mesh.vertices.length;
        const outline = (u, w, f) => {
            const key = u < w ? u * total + w : w * total + u;
            const other = edges.get(key);
            if (other === undefined)
                edges.set(key, f);
            else if (other !== f && edgeColor)
                this.silhouettes.push({ a: mesh.vertices[u], b: mesh.vertices[w], color: edgeColor });
        };
        for (const t of mesh.triangles) {
            const a = screen[t[0]], b = screen[t[1]], c = screen[t[2]];
            const na = normals[t[0]], nb = normals[t[1]], nc = normals[t[2]];
            let k = 16, away = false;
            if (na && nb && nc) {
                /* a normal's sign is arbitrary: line them up before adding */
                const sb = Plot3D.dot(na, nb) < 0 ? -1 : 1, sc = Plot3D.dot(na, nc) < 0 ? -1 : 1;
                const nx = na[0] + sb * nb[0] + sc * nc[0];
                const ny = na[1] + sb * nb[1] + sc * nc[1];
                const nz = na[2] + sb * nb[2] + sc * nc[2];
                const len = Math.sqrt(nx * nx + ny * ny + nz * nz);
                if (len > 0) {
                    const v = this.v;
                    const f = nx * v[0] + ny * v[1] + nz * v[2] >= 0 ? 1 : -1;
                    const c = (f < 0 ? -1 : 1) *
                              (nx * light[0] + ny * light[1] + nz * light[2]) / len;
                    k = c > 0 ? Math.round(32 * c) : 0;
                    /* the gradient points out of F < 0: facing away, the inside */
                    away = f < 0;
                    outline(t[0], t[1], f);
                    outline(t[1], t[2], f);
                    outline(t[2], t[0], f);
                }
            } else {
                const n = Plot3D.normal(mesh.vertices[t[0]], mesh.vertices[t[1]], mesh.vertices[t[2]]);
                if (n)
                    k = Plot3D.lit(n, Plot3D.dot(n, this.v) >= 0 ? 1 : -1, light);
            }
            const color = away && under ? under[k] : colors[k];
            /* a body's piece, only where the other inequalities hold */
            if (mesh.inside) {
                let poly = [mesh.vertices[t[0]], mesh.vertices[t[1]], mesh.vertices[t[2]]], whole = true;
                for (const keep of mesh.inside) {
                    const v = keep.values, va = v[t[0]], vb = v[t[1]], vc = v[t[2]];
                    if (va <= 0 && vb <= 0 && vc <= 0)
                        continue;
                    whole = false;
                    poly = va > 0 && vb > 0 && vc > 0 ? null : Plot3D.keepSide(poly, keep.G);
                    if (!poly)
                        break;
                }
                if (!poly)
                    continue;
                if (!whole) {
                    this.pushPieces(quads, poly, cutters, color, null, null);
                    continue;
                }
            }
            let crossed = false;
            for (const g of grids) {
                const va = g[t[0]], vb = g[t[1]], vc = g[t[2]];
                if ((va > 0 || vb > 0 || vc > 0) && (va < 0 || vb < 0 || vc < 0)) {
                    crossed = true;
                    break;
                }
            }
            if (crossed) {
                this.pushPieces(quads, [mesh.vertices[t[0]], mesh.vertices[t[1]], mesh.vertices[t[2]]],
                                cutters, color, null, null, true);
                continue;
            }
            quads.push({ screen: [a.x, a.y, b.x, b.y, c.x, c.y], depths: [a.d, b.d, c.d],
                         depth: (a.d + b.d + c.d) / 3, color: color });
        }
        this.keepOutline(mesh, mark);
    }

    /* The part of a polygon where G <= 0, or null. */
    static keepSide(poly, G) {
        const kept = Plot3D.crossCut(poly, [G]).find((piece) => piece.key === "-");
        return kept && kept.poly.length >= 3 ? kept.poly : null;
    }

    /* +1 when a grid's normals point the way G grows (out of a body whose
     * piece is G = 0), −1 when the other way, 0 when no point tells. */
    static outwardSign(rows, normals, G) {
        for (let i = 0; i < rows.length; i += 4)
            for (let j = 0; j < rows[i].length; j += 4) {
                const n = normals[i][j], q = rows[i][j];
                if (!n || q[2] === null)
                    continue;
                const g = Scene3D.gradient(G, q);
                const d = g ? Plot3D.dot(n, g) : 0;
                if (Math.abs(d) > 1e-9)
                    return d > 0 ? 1 : -1;
            }
        return 0;
    }

    /* A body's piece keeps the outline edges where the body is. */
    keepOutline(mesh, mark) {
        if (!mesh.keep)
            return;
        const s = this.scene;
        const tol = 1e-7 * Math.max(s.x[1] - s.x[0], s.y[1] - s.y[0], s.z[1] - s.z[0]);
        const kept = this.silhouettes.slice(0, mark);
        for (const e of this.silhouettes.slice(mark)) {
            const m = [(e.a[0] + e.b[0]) / 2, (e.a[1] + e.b[1]) / 2, (e.a[2] + e.b[2]) / 2];
            if (mesh.keep.every((g) => {
                const v = g(m[0], m[1], m[2]);
                return v !== null && v <= tol;
            }))
                kept.push(e);
        }
        this.silhouettes = kept;
    }

    /* The drawn quads in screen cells of `Plot3D.cell` pixels, so a point
     * asks only the quads whose box holds it. */
    static cover(quads) {
        const cell = Plot3D.cell, bins = new Map();
        for (const q of quads) {
            const s = q.screen;
            let x0 = s[0], x1 = s[0], y0 = s[1], y1 = s[1];
            for (let i = 2; i < s.length; i += 2) {
                x0 = s[i] < x0 ? s[i] : x0;
                x1 = s[i] > x1 ? s[i] : x1;
                y0 = s[i + 1] < y0 ? s[i + 1] : y0;
                y1 = s[i + 1] > y1 ? s[i + 1] : y1;
            }
            let lo = q.depths[0], hi = q.depths[0];
            for (const d of q.depths) {
                lo = d < lo ? d : lo;
                hi = d > hi ? d : hi;
            }
            q.spread = hi - lo;
            for (let i = Math.floor(x0 / cell); i <= Math.floor(x1 / cell); i++)
                for (let j = Math.floor(y0 / cell); j <= Math.floor(y1 / cell); j++) {
                    const key = i * 100000 + j;
                    const bin = bins.get(key);
                    if (bin) bin.push(q); else bins.set(key, [q]);
                }
        }
        return bins;
    }

    /* Is a point of the scene behind a drawn surface?  A quad covers it when
     * one of its fan triangles holds the pixel and is nearer the viewer by
     * more than the mesh's own error: the curve lies on two of the surfaces,
     * and a flat triangle of a curved one is a little off it, more where the
     * triangle is seen edge-on. */
    hidden(q, opaqueOnly) {
        if (!this.cover)
            return false;
        const m = this.at(q);
        const bin = this.cover.get(Math.floor(m.x / Plot3D.cell) * 100000 +
                                   Math.floor(m.y / Plot3D.cell));
        if (!bin)
            return false;
        const s = this.scene;
        const tolerance = 0.015 * Math.max(s.x[1] - s.x[0], s.y[1] - s.y[0], s.z[1] - s.z[0]);
        for (const quad of bin) {
            if (opaqueOnly && quad.translucent)
                continue;
            const sc = quad.screen, ds = quad.depths;
            for (let i = 2; i < ds.length; i++) {
                const ax = sc[0], ay = sc[1];
                const bx = sc[2 * i - 2], by = sc[2 * i - 1], cx = sc[2 * i], cy = sc[2 * i + 1];
                const det = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
                if (det === 0)
                    continue;
                const wa = ((by - cy) * (m.x - cx) + (cx - bx) * (m.y - cy)) / det;
                const wb = ((cy - ay) * (m.x - cx) + (ax - cx) * (m.y - cy)) / det;
                const wc = 1 - wa - wb;
                if (wa < 0 || wb < 0 || wc < 0)
                    continue;
                const d = wa * ds[0] + wb * ds[i - 1] + wc * ds[i];
                if (d > m.d + tolerance + 0.25 * quad.spread)
                    return true;
            }
        }
        return false;
    }

    /* A polyline in runs, seen and hidden; a lone point that disagrees with
     * both neighbours takes theirs, so a silhouette does not flicker. */
    static runs(points, flags) {
        const f = flags.slice();
        for (let i = 1; i + 1 < f.length; i++)
            if (f[i - 1] === f[i + 1] && f[i] !== f[i - 1])
                f[i] = f[i - 1];
        const runs = [];
        let run = null;
        for (let i = 0; i < points.length; i++) {
            if (!run || run.hidden !== f[i]) {
                if (run)
                    run.points.push(points[i]);
                run = { hidden: f[i], points: run ? [run.points[run.points.length - 1]] : [] };
                runs.push(run);
            }
            run.points.push(points[i]);
        }
        return runs;
    }

    /* Draw a curve solid where it is seen and dashed, lighter, where a
     * surface is in front of it.  The intersection curve is red and says so
     * in the key; a level curve passes its own colours. */
    seenLine(p, points, width, dash, color, hiddenColor) {
        const flags = [];
        for (const q of points)
            flags.push(!!q && q[2] !== null && this.hidden(q));
        for (const run of Plot3D.runs(points, flags)) {
            if (run.hidden) {
                if (!color)
                    this.anyHidden = true;
                this.polyline(p, run.points, hiddenColor || this.redHidden, width * 0.6, [7, 5]);
            } else {
                this.polyline(p, run.points, color || this.red, width, dash);
            }
        }
    }

    /* A reference line (a projection on the base plane, a drop, a radius):
     * seen through a translucent surface; under an opaque one its covered
     * stretches are only a trace, or it would seem painted on the surface
     * in front of it. */
    refLine(p, points, color, width, dash) {
        if (!this.cover) {
            this.polyline(p, points, color, width, dash);
            return;
        }
        const flags = [];
        for (const q of points)
            flags.push(!!q && q[2] !== null && this.hidden(q, true));
        for (const run of Plot3D.runs(points, flags))
            this.polyline(p, run.points, run.hidden ? Plot3D.fade(color, 0.22) : color, width, dash);
    }

    /* A segment as a reference line, sampled so its covered part is found. */
    refSegment(p, a, b, color, width, dash) {
        const pts = [];
        for (let k = 0; k <= 24; k++)
            pts.push([a[0] + (b[0] - a[0]) * k / 24, a[1] + (b[1] - a[1]) * k / 24,
                      a[2] + (b[2] - a[2]) * k / 24]);
        this.refLine(p, pts, color, width, dash);
    }

    /* "#c01c28" or "rgba(…, 0.55)" at another opacity. */
    static fade(color, alpha) {
        const c = String(color);
        if (c[0] === "#")
            return Plot3D.rgba(Plot3D.rgb(c), alpha);
        const at = c.lastIndexOf(",");
        return at > 0 ? c.slice(0, at + 1) + alpha + ")" : c;
    }

    /* ------------------------------------------------------- level curves */

    /* A colour for a level: a perceptual ramp from violet through teal to
     * yellow, darkened to read as a line. */
    static ramp(t) {
        const stops = [[68, 1, 84], [59, 82, 139], [33, 145, 140], [94, 201, 98], [253, 231, 37]];
        t = (t < 0 ? 0 : t > 1 ? 1 : t) * (stops.length - 1);
        const i = t >= stops.length - 1 ? stops.length - 2 : Math.floor(t), f = t - i;
        return [0, 1, 2].map((k) => stops[i][k] + (stops[i + 1][k] - stops[i][k]) * f);
    }

    levelRgb(value, L) {
        const t = L.hi > L.lo ? (value - L.lo) / (L.hi - L.lo) : 0.5;
        return Plot3D.ramp(t).map((v) => v * 0.8);
    }

    /* Each level on the surface, solid where it is seen, and its shadow on
     * the base plane dashed; the gradient's arrow on the base plane. */
    drawLevels(p) {
        for (const L of this.scene.levelSets || [])
            this.drawLevelSet(p, L);
    }

    drawLevelSet(p, L) {
        for (const level of L.levels) {
            const rgb = this.levelRgb(level.value, L);
            const color = Plot3D.rgba(rgb, 1), light = Plot3D.rgba(rgb, 0.55);
            for (const chain of level.chains) {
                const pts = chain.closed ? chain.points.concat([chain.points[0]]) : chain.points;
                if (this.refs.projection !== false)
                    this.refLine(p, pts.map((q) => [q[0], q[1], this.z0]), light, 1.1, [4, 3]);
                this.seenLine(p, pts, 2.2, [], color, light);
                this.obstaclesAlong(pts, 24);
            }
        }
        const field = L.gradientField;
        if (field && field.length) {
            const span = Math.max(this.scene.x[1] - this.scene.x[0],
                                  this.scene.y[1] - this.scene.y[0]);
            for (const q of field) {
                const d = Math.hypot(q.g[0], q.g[1]);
                if (!(d > 0))
                    continue;
                const a = this.at([q.at[0], q.at[1], this.z0]);
                const scale = 0.11 * span * Math.max(0.25, q.len || 0);
                const b = this.at([q.at[0] + scale * q.g[0] / d,
                                   q.at[1] + scale * q.g[1] / d, this.z0]);
                this.segment(p, a, b, this.ink, 1.2);
                this.head(p, a, b, this.ink, 8);
                this.obstacleLine(a, b);
            }
        }
        const G = L.gradient;
        if (G) {
            const s = this.scene;
            const len = Math.hypot(G.g[0], G.g[1]);
            const a = this.at([G.at[0], G.at[1], this.z0]);
            this.dot(p, a, this.ink);
            if (len > 0) {
                const scale = 0.18 * Math.max(s.x[1] - s.x[0], s.y[1] - s.y[0]);
                const b = this.at([G.at[0] + scale * G.g[0] / len, G.at[1] + scale * G.g[1] / len, this.z0]);
                this.segment(p, a, b, this.ink, 2.4);
                this.head(p, a, b, this.ink, 13);
                this.obstacleLine(a, b);
            }
        }
    }

    /* The line through the tangent point P along the surface's normal,
     * solid where seen and faint where a surface covers it, with an arrow
     * at the positive end. */
    drawTangentNormal(p) {
        for (const t of this.scene.tangents || [])
            if (t.normalLine && t.normal)
                this.tangentNormal(p, t);
    }

    tangentNormal(p, t) {
        const s = this.scene;
        const span = Math.max(s.x[1] - s.x[0], s.y[1] - s.y[0], s.z[1] - s.z[0]);
        const L = 0.38 * Math.max(span, 1);
        const n = t.normal;
        const a = [t.at[0] - L * n[0], t.at[1] - L * n[1], t.at[2] - L * n[2]];
        const b = [t.at[0] + L * n[0], t.at[1] + L * n[1], t.at[2] + L * n[2]];
        const color = "#a64b00", faint = Plot3D.fade(color, 0.45);
        const points = [];
        for (let k = 0; k <= 24; k++)
            points.push([a[0] + (b[0] - a[0]) * k / 24,
                         a[1] + (b[1] - a[1]) * k / 24,
                         a[2] + (b[2] - a[2]) * k / 24]);
        this.seenLine(p, points, 2.4, [], color, faint);
        this.obstaclesAlong(points, 24);
        const pa = this.at(a), pb = this.at(b);
        this.head(p, pa, pb, color, 12);
    }

    dot(p, at, color) {
        p.Color = color;
        p.Arc(at.x, at.y, 4, 0, 360);
        p.Fill();
    }

    /* An open circle: a point an opaque surface covers. */
    ring(p, at, color) {
        p.Color = "rgba(255,255,255,0.85)";
        p.Arc(at.x, at.y, 4, 0, 360);
        p.Fill();
        p.Color = color;
        p.LineWidth = 1.4;
        p.Arc(at.x, at.y, 4, 0, 360);
        p.Stroke();
    }

    labelDot(p, l) {
        if (l.covered)
            this.ring(p, l.at, l.dot);
        else
            this.dot(p, l.at, l.dot);
    }

    /* "∇f(0, −1) = (0.84, 0.76)", exact or not like every label. */
    static gradientLabel(G, short) {
        const g = [G.g[0], G.g[1]];
        return "∇f" + (short ? "" : "(" + Scene3D.format(G.at[0]) + ", " + Scene3D.format(G.at[1]) + ")") +
               Scene3D.is(g) + "(" + Scene3D.format(g[0]) + ", " + Scene3D.format(g[1]) + ")";
    }

    obstacleAt(x, y, r) {
        this.obstacles.push({ l: x - r, r: x + r, t: y - r, b: y + r });
    }

    /* About `count` obstacles spread over a polyline: every k-th point, which
     * is what sampling it by arc length was for, without walking it each time. */
    obstaclesAlong(points, count) {
        const step = Math.max(1, Math.floor(points.length / count));
        for (let i = 0; i < points.length; i += step) {
            const m = this.at(points[i]);
            this.obstacleAt(m.x, m.y, 4);
        }
    }

    obstacleLine(a, b) {
        for (let f = 0; f <= 1.0001; f += 0.125)
            this.obstacleAt(a.x + (b.x - a.x) * f, a.y + (b.y - a.y) * f, 4);
    }

    /* A body's edges, where two of its pieces meet: a dark shade of its
     * colour, dashed where a surface is in front. */
    drawEdges(p) {
        for (const surface of this.scene.surfaces) {
            if (!surface.edges)
                continue;
            const color = Plot3D.rgba(Plot3D.rgb(surface.color).map((v) => v * 0.45), 1);
            for (const edge of surface.edges) {
                this.seenLine(p, edge, 1.6, [], color, Plot3D.fade(color, 0.45));
                this.obstaclesAlong(edge, 16);
            }
        }
    }

    /* A surface's normals as arrows from the surface, a tenth of the box
     * long, in a dark shade of its colour; one an opaque surface covers
     * (its foot behind it) only a trace. */
    drawNormals(p) {
        const s = this.scene;
        const span = Math.max(s.x[1] - s.x[0], s.y[1] - s.y[0], s.z[1] - s.z[0]);
        const length = 0.12 * span;
        for (const surface of s.surfaces) {
            if (!surface.normals || !surface.normals.length)
                continue;
            const color = Plot3D.rgba(Plot3D.rgb(surface.color).map((v) => v * 0.45), 1);
            for (const arrow of surface.normals) {
                const q = arrow.at, n = arrow.n;
                const tip = [q[0] + length * n[0], q[1] + length * n[1], q[2] + length * n[2]];
                const a = this.at(q), b = this.at(tip);
                const shown = this.hidden(q, true) ? Plot3D.fade(color, 0.25) : color;
                this.segment(p, a, b, shown, 1.8);
                if (Math.hypot(b.x - a.x, b.y - a.y) > 4)
                    this.head(p, a, b, shown, 10);
                this.dot(p, a, shown);
                this.obstacleLine(a, b);
            }
        }
    }

    /* Axes, ticks, the projection, drops and the radius. */
    drawReferences(p) {
        const s = this.scene, st = this.step;
        const red = this.red;
        if (this.refs.projection !== false && s.curve) {
            for (const c of s.curves) {
                const flat = c.points.map(q => [q[0], q[1], this.z0]);
                this.refLine(p, flat, red, 1.2, [5, 4]);
                this.obstaclesAlong(flat, 48);
            }
            const groups = this.curveGroups();
            const drops = groups.map((g) => g.curve.points[0]);
            for (const q of s.points)
                if (q.drop) drops.push(q.at);
            for (const g of groups)
                if (g.curve.closed)
                    for (const f of [0.25, 0.5, 0.75])
                        drops.push(Scene3D.along(g.curve.points, f).at);
            for (const q of drops) {
                const a = this.at([q[0], q[1], this.z0]), b = this.at(q);
                this.refSegment(p, [q[0], q[1], this.z0], q, red, 0.9, [3, 3]);
                this.obstacleLine(a, b);
            }
        }
        for (const note of s.notes || []) {
            if (note.kind === "radius") {
                const a = this.at(note.from), b = this.at(note.to);
                this.refSegment(p, note.from, note.to, red, 1.6, [2, 3]);
                this.obstacleLine(a, b);
            }
            if (note.kind === "height") {
                const foot = [note.at[0], note.at[1], this.z0];
                const a = this.at(foot), b = this.at(note.at);
                this.refSegment(p, foot, note.at, red, 1.2, [4, 3]);
                this.obstacleLine(a, b);
            }
        }
        if (this.refs.axes === false)
            return;
        const ax = 0.6 * st;
        const sign = (k) => this.axisSigns ? this.axisSigns[k] : 1;
        const named = (name, k) => this.axisSigns
            ? (sign(k) > 0 ? "+" + name : "−" + name) : name;
        const z = this.zName();
        const axes = [
            { from: [sign(0) > 0 ? s.x[0] : s.x[1], 0, this.z0],
              to: [sign(0) > 0 ? s.x[1] + ax : s.x[0] - ax, 0, this.z0],
              name: named("x", 0), k: 0 },
            { from: [0, sign(1) > 0 ? s.y[0] : s.y[1], this.z0],
              to: [0, sign(1) > 0 ? s.y[1] + ax : s.y[0] - ax, this.z0],
              name: named("y", 1), k: 1 },
            { from: [0, 0, sign(2) > 0 ? s.z[0] : s.z[1]],
              to: [0, 0, sign(2) > 0 ? s.z[1] + ax / this.zs
                                     : s.z[0] - ax / this.zs],
              name: named(z, 2), k: 2 }
        ];
        const ranges = [s.x, s.y, s.z];
        for (const axis of axes) {
            const a = this.at(axis.from), b = this.at(axis.to);
            const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy);
            const m = this.measure(p, axis.name, "Cantarell 17");
            /* An axis seen end on (z from straight above) is a point: its
             * letter beside it, no arrow and no numbers. */
            if (len < 4) {
                this.text(p, axis.name, b.x + 6, b.y - m.h - 2, this.ink, "Cantarell 17");
                this.obstacles.push({ l: b.x + 6, r: b.x + 6 + m.w, t: b.y - m.h - 2, b: b.y - 2 });
                continue;
            }
            this.segment(p, a, b, this.ink, 1.3);
            this.head(p, a, b, this.ink, 11);
            this.obstacleLine(a, b);
            /* The axis letter beyond the arrow. */
            const lx = b.x + 12 * dx / len - m.w / 2, ly = b.y + 12 * dy / len - m.h / 2;
            this.text(p, axis.name, lx, ly, this.ink, "Cantarell 17");
            this.obstacles.push({ l: lx, r: lx + m.w, t: ly, b: ly + m.h });
            /* Numbers on the side of the axis that faces down or left. */
            let nx = -dy / len, ny = dx / len;
            if (ny < 0 || (Math.abs(ny) < 0.2 && nx > 0)) { nx = -nx; ny = -ny; }
            const range = ranges[axis.k];
            const sv = axis.k === 2 ? this.zstep : st;
            for (let v = Math.ceil(range[0] / sv) * sv; v <= range[1] + 1e-9; v += sv) {
                if (Math.abs(v) < 1e-9 || (axis.k === 2 && Math.abs(v - this.z0) < 1e-9))
                    continue;
                const q = [0, 0, axis.k === 2 ? 0 : this.z0];
                q[axis.k] = v;
                const t = this.at(q);
                this.segment(p, { x: t.x - 3 * nx, y: t.y - 3 * ny }, { x: t.x + 3 * nx, y: t.y + 3 * ny },
                             this.ink, 1);
                const label = Scene3D.format(v);
                const w = this.measure(p, label, this.small);
                const cx = t.x + 11 * nx, cy = t.y + 11 * ny;
                this.text(p, label, cx - w.w / 2, cy - w.h / 2, "#3d3846", this.small);
                this.obstacles.push({ l: cx - w.w / 2, r: cx + w.w / 2, t: cy - w.h / 2, b: cy + w.h / 2 });
            }
        }
        const o = this.at([0, 0, this.z0]);
        const w = this.measure(p, "O", this.small);
        this.text(p, "O", o.x - w.w - 6, o.y + 2, this.ink, this.small);
    }

    /* The curves the paper names, X = g(t): solid where seen and dashed
     * where a surface covers them, with arrows the way t runs. */
    drawPaths(p) {
        const s = this.scene;
        const color = Scene3D.pathColor, faint = Plot3D.fade(color, 0.55);
        const span = Math.max(s.x[1] - s.x[0], s.y[1] - s.y[0], s.z[1] - s.z[0]);
        for (const path of s.paths || [])
            for (const run of path.runs) {
                const points = path.closed ? run.concat([run[0]]) : run;
                this.seenLine(p, points, 2.6, [], color, faint);
                this.obstaclesAlong(points, 48);
                for (const f of [0.25, 0.5, 0.75]) {
                    const q = Scene3D.along(points, f);
                    const a = this.at(q.at);
                    const b = this.at([q.at[0] + 0.02 * span * q.tangent[0], q.at[1] + 0.02 * span * q.tangent[1],
                                       q.at[2] + 0.02 * span * q.tangent[2]]);
                    const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy);
                    if (len > 0)
                        this.head(p, a, { x: a.x + 8 * dx / len, y: a.y + 8 * dy / len },
                                  this.hidden(q.at) ? faint : color, 14);
                }
            }
        for (const f of s.pathFrames || []) {
            const origin = this.at(f.at);
            const reach = 0.12 * span;
            const axes = [[f.T, this.red, "T"], [f.N, this.blue, "N"],
                          [f.B, "#2ec27e", "B"]];
            for (const [v, colour, label] of axes) {
                const tip = this.at([f.at[0] + reach * v[0],
                                     f.at[1] + reach * v[1],
                                     f.at[2] + reach * v[2]]);
                this.segment(p, origin, tip, colour, 2);
                this.head(p, origin, tip, colour, 10);
                this.obstacleLine(origin, tip);
                this.labels.push({ text: label, at: tip, priority: 0,
                                   color: colour, covered: false, dot: null });
            }
        }
    }

    /* The paper's data: each point a dot, an open ring where an opaque
     * surface covers it, joined in order when asked; and a fit's residuals,
     * a thin stick from each point to the surface. */
    drawData(p) {
        const s = this.scene;
        for (const surface of s.surfaces)
            for (const stick of surface.residuals || [])
                this.seenLine(p, stick, 1.1, [], "#5e5c64", "rgba(94,92,100,0.45)");
        for (const set of s.dataSets || []) {
            const faint = Plot3D.fade(set.color, 0.55);
            if (set.joined && set.points.length > 1)
                this.seenLine(p, set.points, 1.6, [], set.color, faint);
            for (const q of set.points) {
                const at = this.at(q);
                if (this.hidden(q, true)) {
                    this.anyCovered = true;
                    this.ring(p, at, set.color);
                } else {
                    p.Color = set.color;
                    p.Arc(at.x, at.y, 3.2, 0, 360);
                    p.Fill();
                }
            }
        }
    }

    /* What the dialog has selected, over the drawing: a surface tinted, a
     * curve or a path under a wide halo, a point ringed.  Drawn on top and
     * not hidden by what covers it, since its job is to say where it is. */
    drawHighlight(p) {
        const h = this.highlight, s = this.scene;
        if (!h || this.draft)
            return;
        const tint = "rgba(255,190,0,0.5)", halo = "rgba(255,190,0,0.6)";
        const line = (points, width) => this.polyline(p, points, halo, width || 9, []);
        const fillMesh = (mesh) => {
            const m = mesh.vertices ? mesh : mesh.rows ? Scene3D.triangles(mesh.rows) : null;
            if (!m)
                return;
            const screen = m.vertices.map((q) => this.at(q));
            p.Color = tint;
            /* one fill each: a fold of the surface turns some triangles the
             * other way, and in one path they would cancel.  What lies
             * outside the box is not drawn, as the surface is not. */
            for (const t of m.triangles) {
                if (!t.every((k) => this.inBox(m.vertices[k])))
                    continue;
                p.MoveTo(screen[t[0]].x, screen[t[0]].y);
                p.LineTo(screen[t[1]].x, screen[t[1]].y);
                p.LineTo(screen[t[2]].x, screen[t[2]].y);
                p.ClosePath();
                p.Fill();
            }
        };
        const ring = (q) => {
            const at = this.at(q);
            p.Color = halo;
            p.LineWidth = 5;
            p.Arc(at.x, at.y, 10, 0, 360);
            p.Stroke();
        };
        if (h.kind === "surface") {
            const surface = s.surfaces.find((one) => one.index === h.index);
            for (const mesh of surface ? surface.meshes : [])
                fillMesh(mesh);
        } else if (h.kind === "tangent") {
            const t = (s.tangents || [])[h.index];
            for (const mesh of t ? s.surfaces[t.surfaceAt].meshes : [])
                fillMesh(mesh);
            if (t)
                ring(t.at);
        } else if (h.kind === "curve") {
            const g = this.curveGroups()[h.index];
            for (const c of g ? g.curves : s.curves || [])
                line(c.points);
        } else if (h.kind === "path") {
            for (const path of (s.paths || []).filter((one) => one.index === h.index))
                for (const run of path.runs)
                    line(path.closed ? run.concat([run[0]]) : run);
        } else if (h.kind === "point") {
            for (const q of (s.points || []).filter((one) => one.kind === "user" && one.index === h.index))
                ring(q.at);
        } else if (h.kind === "data") {
            for (const set of (s.dataSets || []).filter((one) => one.index === h.index))
                for (const q of set.points) {
                    const at = this.at(q);
                    p.Color = halo;
                    p.Arc(at.x, at.y, 7, 0, 360);
                    p.Fill();
                }
        } else if (h.kind === "levels" && (s.levelSets || [])[h.index]) {
            for (const level of s.levelSets[h.index].levels)
                for (const chain of level.chains)
                    line(chain.closed ? chain.points.concat([chain.points[0]]) : chain.points, 6);
        }
    }

    /* The curve, the stretch an exercise asks for, and the orientation. */
    drawCurve(p) {
        const s = this.scene;
        if (!s.curve)
            return;
        const groups = this.curveGroups();
        const arcOf = (c) => groups[c.group || 0] && groups[c.group || 0].curve.arc;
        for (const c of s.curves) {
            const arc = arcOf(c);
            this.seenLine(p, c.points, arc ? 1.6 : 3.2, arc ? [6, 3, 1, 3] : []);
            this.obstaclesAlong(c.points, 64);
        }
        for (const g of groups)
            if (g.curve.arc)
                this.seenLine(p, g.curve.arc, 4, []);
        const span = Math.max(s.x[1] - s.x[0], s.y[1] - s.y[0], s.z[1] - s.z[0]);
        for (const c of s.curves) {
            const g = groups[c.group || 0];
            const path = g && c === g.curve && g.curve.arc ? g.curve.arc : c.points;
            for (const f of c.closed ? [0.125, 0.375, 0.625, 0.875] : [0.25, 0.5, 0.75]) {
                const q = Scene3D.along(path, f);
                const a = this.at(q.at);
                const b = this.at([q.at[0] + 0.02 * span * q.tangent[0], q.at[1] + 0.02 * span * q.tangent[1],
                                   q.at[2] + 0.02 * span * q.tangent[2]]);
                /* The head's tip a little ahead of the point on the curve. */
                const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy);
                if (len > 0)
                    this.head(p, a, { x: a.x + 8 * dx / len, y: a.y + 8 * dy / len },
                              this.hidden(q.at) ? this.redHidden : this.red, 15);
            }
        }
    }

    collectLabels() {
        const s = this.scene;
        /* A point an opaque surface covers (the centre of a circle inside
         * a solid, a vertex under a cap) is an open circle. */
        for (const q of s.points) {
            const covered = this.hidden(q.at, true);
            if (covered)
                this.anyCovered = true;
            this.labels.push({ text: q.label, at: this.at(q.at), priority: q.priority,
                               color: q.kind === "curve" ? this.red : this.ink, covered: covered,
                               dot: q.kind === "curve" ? this.red : (q.color || this.blue) });
        }
        for (const note of s.notes || []) {
            let m = null;
            if (note.kind === "radius")
                m = [(note.from[0] + note.to[0]) / 2, (note.from[1] + note.to[1]) / 2,
                     (note.from[2] + note.to[2]) / 2];
            else if (note.kind === "height")
                m = [note.at[0], note.at[1], (note.at[2] + this.z0) / 2];
            if (m)
                this.labels.push({ text: note.label, at: this.at(m), priority: 5, color: this.red });
        }
        for (const set of s.levelSets || []) {
            const G = set.gradient;
            if (G)
                this.labels.push({ text: Plot3D.gradientLabel(G), at: this.at([G.at[0], G.at[1], this.z0]),
                                   priority: 2, color: this.ink });
        }
        this.labels.sort((a, b) => a.priority - b.priority);
    }

    /* Ternaries rather than Math.min/max: this runs a few hundred thousand
     * times per figure, and the interpreter's calls cost more than the work. */
    static overlap(a, b) {
        const w = (a.r < b.r ? a.r : b.r) - (a.l > b.l ? a.l : b.l);
        if (w <= 0)
            return 0;
        const h = (a.b < b.b ? a.b : b.b) - (a.t > b.t ? a.t : b.t);
        return h > 0 ? w * h : 0;
    }

    /* Each label near its point, in priority order, where it covers least;
     * one pushed away gets a leader line back to its point. */
    placeLabels(p, labels, area) {
        for (const l of labels)
            if (l.dot)
                this.obstacleAt(l.at.x, l.at.y, 6);
        const directions = [[1, -1], [1, 0], [1, 1], [-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1]];
        const placed = [];
        for (const l of labels) {
            const size = this.measure(p, l.text, this.font);
            const w = size.w + 4, h = size.h + 2;
            let best = null;
            for (const d of [10, 26, 48, 76, 110])
                for (const dir of directions) {
                    const cx = l.at.x + dir[0] * d, cy = l.at.y + dir[1] * d * 0.8;
                    const left = dir[0] > 0 ? cx : dir[0] < 0 ? cx - w : cx - w / 2;
                    const top = dir[1] > 0 ? cy : dir[1] < 0 ? cy - h : cy - h / 2;
                    const box = { l: left, r: left + w, t: top, b: top + h };
                    let cost = d * 0.6;
                    if (box.l < area.l || box.r > area.r || box.t < area.t || box.b > area.b)
                        cost += 1e6;
                    /* no use adding up once it is worse than the best so far */
                    const limit = best ? best.cost : Infinity;
                    const obstacles = this.obstacles;
                    for (let o = 0; o < obstacles.length && cost < limit; o++)
                        cost += 4 * Plot3D.overlap(box, obstacles[o]);
                    if (!best || cost < best.cost)
                        best = { cost: cost, box: box, d: d };
                }
            this.obstacles.push(best.box);
            placed.push({ label: l, box: best.box, leader: best.d > 20 });
        }
        /* Leaders and dots first, then every text over them. */
        for (const q of placed) {
            const l = q.label;
            if (q.leader) {
                const tx = Math.max(q.box.l, Math.min(l.at.x, q.box.r));
                const ty = Math.max(q.box.t, Math.min(l.at.y, q.box.b));
                this.segment(p, l.at, { x: tx, y: ty }, "#5e5c64", 0.9);
            }
            if (l.dot)
                this.labelDot(p, l);
        }
        for (const q of placed) {
            p.Color = "rgba(255,255,255,0.6)";
            p.Rectangle(q.box.l, q.box.t, q.box.r - q.box.l, q.box.b - q.box.t);
            p.Fill();
            this.text(p, q.label.text, q.box.l + 2, q.box.t + 1, q.label.color, this.font);
        }
    }

    /* ------------------------------------------------------------ the key */

    /* One row: a swatch, a name, and the equation typeset by MathLayout. */
    keyRows() {
        const s = this.scene, rows = [];
        const sets = s.levelSets || [];
        for (const surface of s.surfaces) {
            if (surface.kind === "tangent") {
                rows.push({ swatch: "fill", color: surface.color,
                            name: surface.name + ":  tangent plane of " +
                                  surface.sourceName + " at " + surface.atText,
                            note: "" });
                continue;
            }
            if (surface.kind === "body") {
                const text = Plot3D.plainMath(surface.equation.split("<=").join("≤").split(">=").join("≥"));
                rows.push({ swatch: "fill", color: surface.color,
                            name: surface.name + ":  the boundary of " + text,
                            note: surface.label ? "(" + surface.label + ")" : "" });
                continue;
            }
            /* a vector is no formula MathLayout sets: written out */
            if (surface.kind === "parametric") {
                const P = surface.param, t = Plot3D.plainMath;
                rows.push({ swatch: "fill", color: surface.color,
                            name: surface.name + ":  X(u, v) = (" + t(P.x) + ", " + t(P.y) + ", " + t(P.z) + ")",
                            note: surface.label ? "(" + surface.label + ")" : "" });
                rows.push({ swatch: "none", name: "",
                            note: t(P.u[0]) + " ≤ u ≤ " + t(P.u[1]) + ",  " + t(P.v[0]) + " ≤ v ≤ " + t(P.v[1]) });
                continue;
            }
            /* a fit says it is one, and how well it fits */
            const fit = surface.fit
                ? surface.fit.model + " fit, r² = " + surface.fit.r2.toFixed(4)
                : "";
            const note = [surface.label, fit].filter((one) => one).join(", ");
            rows.push({ swatch: sets.some((set) => set.surface === surface.index) ? "rampfill" : "fill",
                        color: surface.color, name: surface.name + ":",
                        math: surface.equation, note: note ? "(" + note + ")" : "" });
            if (surface.residuals && surface.residuals.length)
                rows.push({ swatch: "line", color: "#5e5c64", width: 1.1,
                            name: "residuals of " + surface.name, note: "" });
        }
        for (const L of sets) {
            if (L.levels.length) {
                const shown = L.levels.map((l) => Scene3D.format(l.value));
                rows.push({ swatch: "ramp", name: "level curves of " + L.name + ",",
                            note: "c = " + (shown.length > 6 ? shown.slice(0, 2).join(", ") + ", …, " +
                                                                shown[shown.length - 1]
                                                              : shown.join(", ")) });
            }
            if (L.critical && L.criticalPoints.length)
                rows.push({ swatch: "dot", color: "#613583",
                            name: L.criticalPoints.some((c) => c.circle)
                                ? "critical points and circles, by the Hessian"
                                : "critical points, by the Hessian", note: "" });
        }
        for (const g of this.curveGroups()) {
            const o = g.orientation === "cw" ? "clockwise" : "counterclockwise";
            const pair = g.of;
            rows.push({ swatch: "line", color: this.red, width: 3.2,
                        name: g.name + " = " + s.surfaces[pair[0]].name + " ∩ " + s.surfaces[pair[1]].name,
                        note: g.curve.closed ? "(" + o + " seen from +" + (g.curve.seenFrom || "z") + ")"
                            : g.curve.arc ? "(the stretch asked for, thicker)" : "" });
            if (this.anyHidden)
                rows.push({ swatch: "line", color: this.redHidden, width: 1.9, dash: [7, 5],
                            name: g.name + " behind a surface", note: "" });
            if (this.refs.projection !== false)
                rows.push({ swatch: "line", color: this.red, width: 1.2, dash: [5, 4],
                            name: "projection of " + g.name + " on z = " + Scene3D.format(this.z0), note: "" });
        }
        for (const path of s.paths || []) {
            const P = path.param, t = Plot3D.plainMath;
            rows.push({ swatch: "line", color: Scene3D.pathColor, width: 2.6,
                        name: path.name + ":  X(t) = (" + t(P.x) + ", " + t(P.y) + ", " + t(P.z) + ")",
                        note: P.down ? "t from " + t(P.t[1]) + " down to " + t(P.t[0])
                                     : t(P.t[0]) + " ≤ t ≤ " + t(P.t[1]) });
        }
        for (const set of s.dataSets || [])
            rows.push({ swatch: "dot", color: set.color, name: set.name,
                        note: set.points.length + " points" +
                              (set.outside ? ", " + set.outside + " outside the range" : "") });
        for (const t of s.tangents || []) {
            if (!t.normalLine)
                continue;
            rows.push({ swatch: "arrow", color: "#a64b00",
                        name: "normal of " + (t.sourceName || "the surface") +
                              " at " + t.atText, note: "" });
        }
        for (const surface of s.surfaces) {
            if (!surface.normals || !surface.normals.length)
                continue;
            const entry = (this.spec.surfaces || [])[surface.index] || {};
            const turned = entry.normal === "-n";
            const n = surface.kind === "parametric" ? "X_u × X_v" : "∇(left side − right side)";
            rows.push({ swatch: "arrow", color: Plot3D.rgba(Plot3D.rgb(surface.color).map((v) => v * 0.45), 1),
                        name: "normal of " + surface.name, note: turned ? "−" + (surface.kind === "parametric"
                                                                                  ? "(" + n + ")" : n) : n });
        }
        if (this.anyCovered)
            rows.push({ swatch: "ring", color: this.ink, name: "a point behind a surface", note: "" });
        return rows;
    }

    /* Linear source as a key writes it: π, √, a dot for an explicit
     * product. */
    static plainMath(text) {
        return Scene3D.plainMath(text);
    }

    /* MathLayout lays out in canvas units: a 96 dpi pixel at 11 pt. */
    mathBox(p, source) {
        try {
            return MathLayout.layout(source, MathLayout.painterMeasure(p));
        } catch (error) {
            return null;
        }
    }

    drawRows(p, rows, x, y, scale) {
        let at = y, widest = 0;
        const items = [];
        for (const row of rows) {
            const name = this.measure(p, row.name, this.font);
            const note = row.note ? this.measure(p, row.note, this.small) : { w: 0, h: 0 };
            const box = row.math ? this.mathBox(p, row.math) : null;
            const mw = box ? box.w * scale : 0, mh = box ? box.h * scale : 0;
            const h = Math.max(name.h, mh) + 4;
            items.push({ row: row, y: at, h: h, name: name, note: note, box: box, mw: mw, mh: mh });
            widest = Math.max(widest, 30 + name.w + 6 + mw + (row.note ? 8 + note.w : 0));
            at += h;
        }
        return { items: items, w: widest, h: at - y };
    }

    paintRows(p, laid, x) {
        for (const it of laid.items) {
            const row = it.row, cy = it.y + it.h / 2;
            if (row.swatch === "fill") {
                p.Color = Plot3D.rgba(Plot3D.rgb(row.color), 0.55);
                p.Rectangle(x, cy - 6, 22, 12);
                p.Fill();
            } else if (row.swatch === "line") {
                this.segment(p, { x: x, y: cy }, { x: x + 22, y: cy }, row.color, row.width || 2, row.dash);
            } else if (row.swatch === "dot") {
                this.dot(p, { x: x + 11, y: cy }, row.color);
            } else if (row.swatch === "arrow") {
                this.segment(p, { x: x, y: cy + 5 }, { x: x + 20, y: cy - 5 }, row.color, 1.8);
                this.head(p, { x: x, y: cy + 5 }, { x: x + 20, y: cy - 5 }, row.color, 9);
            } else if (row.swatch === "ring") {
                this.ring(p, { x: x + 11, y: cy }, row.color);
            } else if (row.swatch === "rampfill") {
                p.Antialias = false;
                for (let k = 0; k < 4; k++) {
                    p.Color = Plot3D.rgba(Plot3D.ramp(k / 3), 0.6);
                    p.Rectangle(x + 5.5 * k, cy - 6, 5.6, 12);
                    p.Fill();
                }
                p.Antialias = true;
            } else if (row.swatch === "ramp") {
                for (let k = 0; k < 4; k++)
                    this.segment(p, { x: x + 5.5 * k, y: cy }, { x: x + 5.5 * (k + 1), y: cy },
                                 Plot3D.rgba(Plot3D.ramp(k / 3).map((v) => v * 0.8), 1), 2.6);
            }
            let tx = x + 30;
            this.text(p, row.name, tx, cy - it.name.h / 2, this.ink, this.font);
            tx += it.name.w + 6;
            if (it.box) {
                p.Color = this.ink;
                MathLayout.drawBox(p, it.box, tx, cy - it.mh / 2, it.mw + 2, it.mh + 2);
                tx += it.mw + 8;
            }
            if (row.note)
                this.text(p, row.note, tx, cy - it.note.h / 2, "#5e5c64", this.small);
        }
    }

    /* The key in the top right corner; answers its box. */
    drawKey(p) {
        const rows = this.keyRows();
        const laid = this.drawRows(p, rows, 0, 0, 1);
        const pad = 8;
        const w = laid.w + 2 * pad, h = laid.h + 2 * pad;
        const x = this.width - w - 12, y = 10;
        p.Color = "rgba(255,255,255,0.92)";
        p.Rectangle(x, y, w, h);
        p.Fill();
        p.Color = "#c0bfbc";
        p.LineWidth = 1;
        p.Rectangle(x + 0.5, y + 0.5, w - 1, h - 1);
        p.Stroke();
        for (const it of laid.items)
            it.y += y + pad;
        this.paintRows(p, laid, x + pad);
        return { l: x, r: x + w, t: y, b: y + h };
    }

    /* ------------------------------------------------------------ the panel */

    /* The level curves on the xy plane over the function's colours, each
     * level named once, the critical points and the gradient; a colour bar
     * under it. */
    drawLevelPanel(p, area, L) {
        const s = this.scene;
        const xr = s.x, yr = s.y;
        const k = Math.min(area.w / (xr[1] - xr[0]), (area.h - 30) / (yr[1] - yr[0]));
        const w = k * (xr[1] - xr[0]), h = k * (yr[1] - yr[0]);
        const x0 = area.x + (area.w - w) / 2, y0 = area.y;
        const P = (x, y) => ({ x: x0 + (x - xr[0]) * k, y: y0 + h - (y - yr[0]) * k });
        const title = "Level curves of " + L.name.split("_").join("") + " on the xy plane";
        const tm = this.measure(p, title, "Cantarell 14");
        this.text(p, title, x0 + w / 2 - tm.w / 2, y0 - tm.h - 8, this.ink, "Cantarell 14");
        /* opaque cells, lightened towards white: translucent ones would
         * darken where their edges overlap */
        const g = L.grid, xs = L.xs, ys = L.ys;
        const span = L.hi > L.lo ? L.hi - L.lo : 1;
        /* On a disc, every cell that reaches it, then white over the ring
         * outside it: a round edge, not the grid's staircase. */
        const disc = L.radius < Infinity;
        const cell = Math.max(xs[1] - xs[0], ys[1] - ys[0]);
        p.Push();
        p.ClipRectangle(x0, y0, w, h);
        p.Antialias = false;
        for (let i = 0; i + 1 < xs.length; i++)
            for (let j = 0; j + 1 < ys.length; j++) {
                const v = g[i][j];
                if (v === null)
                    continue;
                if (disc && Math.hypot(xs[i] + (xs[1] - xs[0]) / 2, ys[j] + (ys[1] - ys[0]) / 2) >
                            L.radius + cell)
                    continue;
                const a = P(xs[i], ys[j + 1]), b = P(xs[i + 1], ys[j]);
                p.Color = Plot3D.rgba(Plot3D.ramp((v - L.lo) / span).map((c) => 255 - (255 - c) * 0.45), 1);
                p.Rectangle(a.x, a.y, b.x - a.x + 0.6, b.y - a.y + 0.6);
                p.Fill();
            }
        p.Antialias = true;
        if (disc) {
            const c = P(0, 0), ring = 2.5 * cell * k;
            p.Color = "#ffffff";
            p.LineWidth = ring;
            p.Arc(c.x, c.y, L.radius * k + ring / 2, 0, 360);
            p.Stroke();
            p.Color = "#9a9996";
            p.LineWidth = 1;
            p.Arc(c.x, c.y, L.radius * k, 0, 360);
            p.Stroke();
        }
        p.Pop();
        const st = this.step;
        for (let v = Math.ceil(xr[0] / st) * st; v <= xr[1] + 1e-9; v += st) {
            const t = Scene3D.format(v), m = this.measure(p, t, this.small);
            this.text(p, t, P(v, yr[0]).x - m.w / 2, y0 + h + 4, "#3d3846", this.small);
        }
        for (let v = Math.ceil(yr[0] / st) * st; v <= yr[1] + 1e-9; v += st) {
            const t = Scene3D.format(v), m = this.measure(p, t, this.small);
            this.text(p, t, x0 - m.w - 6, P(xr[0], v).y - m.h / 2, "#3d3846", this.small);
        }
        if (yr[0] <= 0 && yr[1] >= 0)
            this.segment(p, P(xr[0], 0), P(xr[1], 0), "rgba(36,31,49,0.45)", 1);
        if (xr[0] <= 0 && xr[1] >= 0)
            this.segment(p, P(0, yr[0]), P(0, yr[1]), "rgba(36,31,49,0.45)", 1);
        p.Color = "#9a9996";
        p.LineWidth = 1;
        p.Rectangle(x0, y0, w, h);
        p.Stroke();
        this.text(p, "x", x0 + w / 2, y0 + h + 24, this.ink, "Cantarell 14");
        this.text(p, "y", x0 - 34, y0 + h / 2 - 8, this.ink, "Cantarell 14");

        const saved = this.obstacles;
        this.obstacles = [];
        const labels = [];
        p.Push();
        p.ClipRectangle(x0, y0, w, h);
        const trace = (pts, color, width, dash) => {
            p.Color = color;
            p.LineWidth = width;
            p.LineDash = dash || [];
            let pen = false;
            for (const q of pts) {
                const m = P(q[0], q[1]);
                if (pen) p.LineTo(m.x, m.y); else p.MoveTo(m.x, m.y);
                pen = true;
                this.obstacleAt(m.x, m.y, 3);
            }
            p.Stroke();
            p.LineDash = [];
        };
        const named = [];
        for (const level of L.levels) {
            const color = Plot3D.rgba(this.levelRgb(level.value, L), 1);
            let best = null;
            for (const chain of level.chains) {
                trace(chain.closed ? chain.points.concat([chain.points[0]]) : chain.points, color, 1.8);
                if (!best || Scene3D.length(chain.points) > Scene3D.length(best.points))
                    best = chain;
            }
            /* each level named once, on its longest piece, if it is not a speck */
            if (best && Scene3D.length(best.points) > 0.08 * (xr[1] - xr[0]))
                named.push({ level: level, chain: best, color: color });
        }
        /* A level's value sits on its own line, as on a map, where it
         * covers no other value, critical point or the gradient's foot. */
        const taken = [];
        for (const c of L.criticalPoints) {
            const m = P(c.at[0], c.at[1]);
            taken.push({ l: m.x - 6, r: m.x + 6, t: m.y - 6, b: m.y + 6 });
        }
        if (L.gradient) {
            const m = P(L.gradient.at[0], L.gradient.at[1]);
            taken.push({ l: m.x - 6, r: m.x + 6, t: m.y - 6, b: m.y + 6 });
        }
        for (const item of named) {
            const text = Scene3D.format(item.level.value), size = this.measure(p, text, this.small);
            for (const f of [0.5, 0.25, 0.75, 0.125, 0.375, 0.625, 0.875, 0]) {
                const q = Scene3D.along(item.chain.points, f).at, m = P(q[0], q[1]);
                const box = { l: m.x - size.w / 2 - 3, r: m.x + size.w / 2 + 3,
                              t: m.y - size.h / 2 - 1, b: m.y + size.h / 2 + 1 };
                if (box.l < x0 || box.r > x0 + w || box.t < y0 || box.b > y0 + h)
                    continue;
                if (taken.some((o) => Plot3D.overlap(o, box) > 0))
                    continue;
                taken.push(box);
                p.Color = "rgba(255,255,255,0.82)";
                p.Rectangle(box.l, box.t, box.r - box.l, box.b - box.t);
                p.Fill();
                this.text(p, text, box.l + 3, box.t + 1, item.color, this.small);
                this.obstacles.push(box);
                break;
            }
        }
        if (s.curve)
            for (const c of s.curves)
                trace(c.points, this.red, 1.4, [6, 3]);
        for (const c of L.criticalPoints) {
            if (c.circle) {
                const ring = [];
                for (let k = 0; k <= 64; k++) {
                    const angle = 2 * Math.PI * k / 64;
                    ring.push([c.circle.center[0] + c.circle.radius * Math.cos(angle),
                               c.circle.center[1] + c.circle.radius * Math.sin(angle)]);
                }
                trace(ring, c.kind === "saddle" ? "#e66100" : "#613583", 1.8, [5, 4]);
                labels.push({ text: c.kind + " circle, r = " +
                                    Scene3D.format(c.circle.radius),
                              at: P(c.at[0], c.at[1]),
                              dot: c.kind === "saddle" ? "#e66100" : "#613583",
                              color: this.ink, priority: 1 });
            } else {
                labels.push({ text: c.kind + " (" + Scene3D.format(c.at[0]) + ", " + Scene3D.format(c.at[1]) + ")",
                              at: P(c.at[0], c.at[1]),
                              dot: c.kind === "saddle" ? "#e66100" : "#613583",
                              color: this.ink, priority: 1 });
            }
        }
        const G = L.gradient;
        if (G) {
            const a = P(G.at[0], G.at[1]), len = Math.hypot(G.g[0], G.g[1]);
            if (len > 0) {
                const scale = 0.18 * (xr[1] - xr[0]);
                const b = P(G.at[0] + scale * G.g[0] / len, G.at[1] + scale * G.g[1] / len);
                this.segment(p, a, b, this.ink, 2.4);
                this.head(p, a, b, this.ink, 13);
                this.obstacleLine(a, b);
            }
            /* the point is the dot: the panel is narrow */
            labels.push({ text: Plot3D.gradientLabel(G, true), at: a, dot: this.ink, color: this.ink,
                          priority: 2 });
        }
        p.Pop();
        labels.sort((a, b) => a.priority - b.priority);
        this.placeLabels(p, labels, { l: x0 + 2, r: x0 + w - 2, t: y0 + 2, b: y0 + h - 2 });
        this.obstacles = saved;
        /* the colour bar, with the range's ends and its middle */
        const by = y0 + h + 52, bw = w * 0.8, bx = x0 + w * 0.1;
        p.Antialias = false;
        for (let i = 0; i < 100; i++) {
            p.Color = Plot3D.rgba(Plot3D.ramp(i / 99).map((c) => 255 - (255 - c) * 0.45), 1);
            p.Rectangle(bx + bw * i / 100, by, bw / 100 + 0.6, 12);
            p.Fill();
        }
        p.Antialias = true;
        for (const t of [L.lo, (L.lo + L.hi) / 2, L.hi]) {
            const text = Scene3D.format(t), m = this.measure(p, text, this.small);
            this.text(p, text, bx + bw * (t - L.lo) / span - m.w / 2, by + 16, "#3d3846", this.small);
        }
        this.text(p, "z = f(x, y)", bx + bw + 8, by - 3, this.ink, this.small);
    }

    /* The projection on the xy plane or the cut with y = 0, drawn to scale
     * (z at the figure's ratio). */
    drawPanel(p, area, panel) {
        const s = this.scene;
        if (panel.kind === "levels") {
            this.drawLevelPanel(p, area, panel.set);
            return;
        }
        const cut = panel.kind === "cut-y0";
        const cylinder = cut && Plot3D.alongY(s);
        const xr = s.x, yr = cut ? s.z : s.y;
        const title = cylinder ? "Projection on the xz plane"
                    : cut ? "Cut with the plane y = 0  (xz plane)"
                    : s.curve ? "Projection of " + this.curveGroups().map((g) => g.name).join(", ") +
                                " on the xy plane"
                    : "Projection on the xy plane";
        const zs = cut ? this.zs : 1;
        const k = Math.min(area.w / (xr[1] - xr[0]), area.h / ((yr[1] - yr[0]) * zs));
        const w = k * (xr[1] - xr[0]), h = k * zs * (yr[1] - yr[0]);
        const x0 = area.x + (area.w - w) / 2, y0 = area.y;
        const P = (x, y) => ({ x: x0 + (x - xr[0]) * k, y: y0 + h - (y - yr[0]) * k * zs });
        const tm = this.measure(p, title, "Cantarell 14");
        this.text(p, title, x0 + w / 2 - tm.w / 2, y0 - tm.h - 8, this.ink, "Cantarell 14");
        /* grid, frame, axes through 0, numbers */
        const st = this.step;
        for (let v = Math.ceil(xr[0] / st) * st; v <= xr[1] + 1e-9; v += st) {
            this.segment(p, P(v, yr[0]), P(v, yr[1]), Math.abs(v) < 1e-9 ? "#77767b" : "#e0e0e0", 1);
            const t = Scene3D.format(v), m = this.measure(p, t, this.small);
            this.text(p, t, P(v, yr[0]).x - m.w / 2, y0 + h + 4, "#3d3846", this.small);
        }
        const sv = cut ? this.zstep : st;
        for (let v = Math.ceil(yr[0] / sv - 1e-9) * sv; v <= yr[1] + 1e-9; v += sv) {
            this.segment(p, P(xr[0], v), P(xr[1], v), Math.abs(v) < 1e-9 ? "#77767b" : "#e0e0e0", 1);
            const t = Scene3D.format(v), m = this.measure(p, t, this.small);
            this.text(p, t, x0 - m.w - 6, P(xr[0], v).y - m.h / 2, "#3d3846", this.small);
        }
        p.Color = "#9a9996";
        p.LineWidth = 1;
        p.Rectangle(x0, y0, w, h);
        p.Stroke();
        const axisName = (t, x, y) => this.text(p, t, x, y, this.ink, "Cantarell 14");
        axisName("x", x0 + w / 2, y0 + h + 24);
        if (cut && zs !== 1) {
            const name = this.zName(), m = this.measure(p, name, "Cantarell 14");
            axisName(name, x0 - m.w / 2, y0 - m.h - 2);
        } else {
            axisName(cut ? "z" : "y", x0 - 34, y0 + h / 2 - 8);
        }

        const saved = this.obstacles;
        this.obstacles = [];
        const labels = [];
        const rows = [];
        const line = (pts, color, width, dash) => {
            p.Color = color;
            p.LineWidth = width;
            p.LineDash = dash || [];
            let pen = false;
            for (const q of pts) {
                if (q[1] === null || q[1] < yr[0] - 1e-9 || q[1] > yr[1] + 1e-9) { pen = false; continue; }
                const m = P(q[0], q[1]);
                if (pen) p.LineTo(m.x, m.y); else p.MoveTo(m.x, m.y);
                pen = true;
                this.obstacleAt(m.x, m.y, 3);
            }
            p.Stroke();
            p.LineDash = [];
        };
        const dot = (text, x, y, color, priority) =>
            labels.push({ text: text, at: P(x, y), dot: color, color: this.ink, priority: priority || 2 });
        p.Push();
        p.ClipRectangle(x0, y0, w, h);
        if (!cut)
          for (const g of this.curveGroups()) {
            const c = g.curve, path = c.arc || c.points;
            for (const curve of g.curves)
                line(curve.points.map(q => [q[0], q[1]]), this.red, c.arc ? 1.4 : 2.6, c.arc ? [6, 3, 1, 3] : []);
            if (c.arc)
                line(c.arc.map(q => [q[0], q[1]]), this.red, 3.5);
            for (const f of c.closed ? [0.125, 0.375, 0.625, 0.875] : [0.25, 0.5, 0.75]) {
                const q = Scene3D.along(path, f);
                const a = P(q.at[0], q.at[1]), b = P(q.at[0] + 0.01 * q.tangent[0], q.at[1] + 0.01 * q.tangent[1]);
                const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy);
                if (len > 0)
                    this.head(p, a, { x: a.x + 7 * dx / len, y: a.y + 7 * dy / len }, this.red, 13);
            }
            rows.push({ swatch: "line", color: this.red, width: c.arc ? 1.4 : 2.6, dash: c.arc ? [6, 3, 1, 3] : null,
                        name: "projection of " + g.name, note: "" });
            if (c.arc)
                rows.push({ swatch: "line", color: this.red, width: 3.5, name: "the stretch asked for", note: "" });
            const p0 = path[0];
            if (c.arc) {
                for (const q of s.points)
                    if (q.kind === "user")
                        dot(q.label.split(" = ")[0].split(" ≈ ")[0] + " (" + Scene3D.format(q.at[0]) + ", " +
                            Scene3D.format(q.at[1]) + ")", q.at[0], q.at[1], this.blue, 1);
            } else {
                dot("(" + Scene3D.format(p0[0]) + ", " + Scene3D.format(p0[1]) + ")", p0[0], p0[1], this.red, 1);
            }
            if (c.center) {
                dot("centre (" + Scene3D.format(c.center[0]) + ", " + Scene3D.format(c.center[1]) + ")",
                    c.center[0], c.center[1], this.red, 2);
                for (const q of Plot3D.crossings(c.points, c.center))
                    if (Math.hypot(q[0] - p0[0], q[1] - p0[1]) > 1e-3 * (xr[1] - xr[0]))
                        dot("(" + Scene3D.format(q[0]) + ", " + Scene3D.format(q[1]) + ")", q[0], q[1], this.red, 3);
            }
        }
        if (cut) {
            for (const c of s.cuts || []) {
                line(c.points, c.color, 2.6);
                rows.push({ swatch: "line", color: c.color, width: 2.6,
                            name: cylinder ? c.name + ", every y:" : c.name + " at y = 0:",
                            math: c.math || "z = " + c.text, note: "" });
            }
            for (const q of s.points)
                if (q.kind === "surface" && Math.abs(q.at[1]) < 1e-9)
                    dot("(" + Scene3D.format(q.at[0]) + ", " + Scene3D.format(q.at[2]) + "): " +
                        q.label.split(" = ")[0], q.at[0], q.at[2], q.color || this.blue, 1);
            for (const c of s.curves) {
                const pts = c.points;
                for (let i = 1; i < pts.length; i++)
                    if ((pts[i - 1][1] < 0) !== (pts[i][1] < 0)) {
                        const t = pts[i - 1][1] / (pts[i - 1][1] - pts[i][1]);
                        const x = pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t;
                        const z = pts[i - 1][2] + (pts[i][2] - pts[i - 1][2]) * t;
                        this.segment(p, P(x, yr[0]), P(x, z), this.red, 1, [4, 3]);
                        dot("(" + Scene3D.format(x) + ", " + Scene3D.format(z) + ")", x, z, this.red, 2);
                    }
            }
            for (const g of this.curveGroups())
                rows.push({ swatch: "dot", color: this.red, name: g.name + " meets the plane y = 0",
                            note: "" });
        }
        p.Pop();
        labels.sort((a, b) => a.priority - b.priority);
        this.placeLabels(p, labels, { l: x0 + 2, r: x0 + w - 2, t: y0 + 2, b: y0 + h - 2 });
        this.obstacles = saved;

        /* The panel's key under it. */
        if (!rows.length || this.panels.length > 1)
            return;
        const laid = this.drawRows(p, rows, 0, 0, 0.95);
        const kx = x0 + w / 2 - laid.w / 2, ky = y0 + h + 58;
        p.Color = "#c0bfbc";
        p.LineWidth = 1;
        p.Rectangle(kx - 8.5, ky - 6.5, laid.w + 16, laid.h + 12);
        p.Stroke();
        for (const it of laid.items)
            it.y += ky;
        for (const it of laid.items)
            if (it.row.swatch === "dot") {
                p.Color = it.row.color;
                p.Arc(kx + 11, it.y + it.h / 2, 4, 0, 360);
                p.Fill();
                it.row.swatch = "none";
            }
        this.paintRows(p, laid, kx);
    }

    static crossings(points, c) {
        const out = [];
        for (let i = 1; i < points.length; i++) {
            const a = points[i - 1], b = points[i];
            for (const axis of [0, 1]) {
                const other = 1 - axis;
                if ((a[other] - c[other] < 0) !== (b[other] - c[other] < 0)) {
                    const t = (c[other] - a[other]) / (b[other] - a[other]);
                    out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
                }
            }
        }
        return out;
    }

    /* ---------------------------------------------------- entry points */

    /* The figure in words, for the exports that do not draw it (LaTeX, the
     * MathML page) and the outline: the surfaces, the curve, the range and
     * the points the scene found. */
    static describe(region) {
        const lines = [];
        const surfaces = region.surfaces || [];
        const built = region.scene ? region.scene.surfaces || [] : [];
        for (let i = 0; i < surfaces.length; i++) {
            /* a fit says what it fitted: the formula, the model and r² */
            const fitted = built[i] && built[i].fit ? built[i] : null;
            const notes = [];
            if (surfaces[i].label)
                notes.push(surfaces[i].label);
            if (surfaces[i].kind === "fit") {
                notes.push((surfaces[i].model === "quadratic" ? "quadratic" : "plane") + " fit of (" +
                           [surfaces[i].x, surfaces[i].y, surfaces[i].z].join(", ") + ")");
                if (fitted)
                    notes.push("r² = " + fitted.fit.r2.toFixed(4));
                if (surfaces[i].residuals)
                    notes.push("with its residuals");
            }
            lines.push("S" + (i + 1) + ": " +
                       (fitted ? fitted.equation : Document.plot3dSurfaceText(surfaces[i])) +
                       (notes.length ? " (" + notes.join(", ") + ")" : ""));
        }
        (region.data || []).forEach((d, i) => {
            const set = region.scene ? (region.scene.dataSets || []).find((one) => one.index === i) : null;
            lines.push((d.label || "data") + ": points (" + [d.x, d.y, d.z].join(", ") + ")" +
                       (set ? ", " + set.points.length + " of them" : "") + (d.joined ? ", joined" : ""));
        });
        (region.curves || []).forEach((c, i) => {
            let curve = c.name + " = S" + (c.of[0] + 1) + " ∩ S" + (c.of[1] + 1);
            const group = region.scene && region.scene.groups && region.scene.groups[i];
            const primary = group && region.scene.curves[group.first];
            if ((c.from || []).length && (c.to || []).length)
                curve += ", from (" + c.from.join(", ") + ") to (" + c.to.join(", ") + ")";
            else
                curve += ", " + (c.orientation === "cw" ? "clockwise" : "counterclockwise") +
                         " seen from +" + (primary && primary.seenFrom || "z");
            lines.push(curve);
        });
        (region.panels || []).forEach((l, i) => {
            if (l.kind !== "levels")
                return;
            let text = "level curves of S" + (l.of + 1) +
                       ((l.values || []).length ? " at c = " + l.values.join(", ") : "");
            if ((l.gradient || []).length)
                text += ", the gradient at (" + l.gradient.join(", ") + ")";
            if (l.critical)
                text += ", its critical points";
            lines.push(text);
            const set = region.scene && (region.scene.levelSets || []).find((one) => one.at === i);
            if (set && set.gradient)
                lines.push(Plot3D.gradientLabel(set.gradient));
        });
        for (const t of region.scene ? region.scene.tangents || [] : []) {
            lines.push("tangent plane of S" + (Number(t.of) + 1) + " at " + t.atText);
            if (t.normalLine)
                lines.push("normal line at " + t.atText);
        }
        /* the range drawn: the data's when it is theirs */
        const auto = region.autorange === true && region.scene;
        const r = auto ? region.scene : region.range || {};
        if (r.x && r.y && r.z)
            lines.push("x in [" + r.x.join(", ") + "], y in [" + r.y.join(", ") +
                       "], z in [" + r.z.join(", ") + "]" + (auto ? " (from the data)" : ""));
        const scene = region.scene;
        if (scene) {
            for (const q of scene.points)
                lines.push(q.label.split("_{").join("").split("}").join("").split("_").join(""));
            for (const note of scene.notes || [])
                lines.push(note.label);
        }
        return lines;
    }

    /* A region on any painter: the figure, or why there is none. */
    static drawRegion(p, width, height, region, options) {
        const scene = region && region.scene;
        if (!scene || (options && options.waiting)) {
            p.Color = "#f6f5f4";
            p.Rectangle(0, 0, width, height);
            p.Fill();
            p.Color = "#c0bfbc";
            p.LineWidth = 1;
            p.Rectangle(0.5, 0.5, width - 1, height - 1);
            p.Stroke();
            p.Font = "Cantarell 10";
            p.Color = region && region.error ? "#a51d2d" : "#5e5c64";
            p.Text(region && region.error ? "3D plot: " + region.error
                   : region && region.scenePending ? "3D plot: calculating…"
                   : options && options.waiting ? "3D plot: drawing…"
                   : "3D plot: not calculated yet", 10, 10);
            return;
        }
        new Plot3D(scene, region, options).draw(p, width, height);
    }

    /* The sheet's copy: drawn once into a bitmap at `pixels` device pixels
     * per unit and kept on the region until the scene, the view or the size
     * changes.  A runtime field, like the image region's decoded bitmap. */
    static drawSheet(p, width, height, region, pixels) {
        const scene = region && region.scene;
        if (!scene || !(pixels > 0) || typeof Drawing === "undefined") {
            Plot3D.drawRegion(p, width, height, region);
            return;
        }
        /* While a key turns it on the sheet, a draft, drawn straight. */
        if (region._plot3dTurning) {
            Plot3D.drawRegion(p, width, height, region, { draft: true });
            return;
        }
        /* While the region is being resized the last bitmap is stretched;
         * the figure is drawn again at its new size when the drag ends. */
        if (Pdf.sheetQuick && region._plot3dRaster &&
            region._plot3dRaster.serial === scene.serial) {
            p.Image(region._plot3dRaster.bitmap, 0, 0, width, height);
            return;
        }
        /* While the sheet scrolls a bitmap not made yet is not made now: it
         * would hold the scroll for its length.  The window makes it when the
         * scroll stops (`PaperForm.warmSheet`) and draws the sheet again. */
        if (Pdf.sheetWait && !Plot3D.sheetReady(region, width, height, pixels)) {
            Plot3D.drawRegion(p, width, height, region, { waiting: true });
            return;
        }
        p.Image(Plot3D.sheetRaster(region, width, height, pixels).bitmap,
                0, 0, width, height);
    }

    /* The bitmap `drawSheet` paints, kept on the region by scene, view and
     * size; made here when that key has none.  Asked ahead of the first draw
     * too (`Pdf.prepareSheet`), so a plot scrolled into view finds it. */
    static sheetRaster(region, width, height, pixels) {
        const key = Plot3D.sheetKey(region, width, height, pixels);
        if (!region._plot3dRaster || region._plot3dRaster.key !== key) {
            const w = Math.max(1, Math.round(width * pixels));
            const h = Math.max(1, Math.round(height * pixels));
            const draw = (q) => {
                q.Scale(w / width);
                Plot3D.drawRegion(q, width, height, region);
            };
            /* A runtime with `Drawing.ToBitmap` keeps the surface; one that
             * predates it goes through the PNG, as before. */
            const bitmap = typeof Drawing.ToBitmap === "function"
                         ? Drawing.ToBitmap(w, h, draw)
                         : Bitmap.FromBytes(Drawing.ToPng(w, h, draw));
            region._plot3dRaster = { key: key, serial: region.scene.serial,
                                     bitmap: bitmap };
        }
        return region._plot3dRaster;
    }

    static sheetReady(region, width, height, pixels) {
        return !!region._plot3dRaster &&
               region._plot3dRaster.key === Plot3D.sheetKey(region, width, height, pixels);
    }

    static sheetKey(region, width, height, pixels) {
        const w = Math.max(1, Math.round(width * pixels));
        const h = Math.max(1, Math.round(height * pixels));
        return region.scene.serial + "|" + JSON.stringify(region.view || null) +
               "|" + w + "x" + h;
    }
}

/* The six true faces of the caballera.  `right` and `up` are the screen
 * axes, in model coordinates; `depth` is the axis drawn obliquely, and
 * `near` says its positive side is towards the viewer (front, right, top)
 * or away (back, left, bottom). */
/* The three true planes of the caballera, in model axes: the two drawn in
 * true shape and the one that is the depth. */
Plot3D.planes = {
    front: { right: [1, 0, 0], up: [0, 0, 1], depth: [0, 1, 0] },
    right: { right: [0, 1, 0], up: [0, 0, 1], depth: [1, 0, 0] },
    top:   { right: [1, 0, 0], up: [0, 1, 0], depth: [0, 0, 1] }
};

/* The signs of the axes a caballera draws towards the viewer, the right
 * and the up; null for a free view.  Older faces and `depth` are read. */
Plot3D.signsOf = function (view) {
    if (!view || view.projection !== "cavalier")
        return null;
    let signs = view.signs;
    if (view.face === "back") signs = [1, -1, 1];
    else if (view.face === "left") signs = [-1, 1, 1];
    else if (view.face === "bottom") signs = [1, 1, -1];
    else if (!Plot3D.planes[view.face] && view.depth === "back") signs = [1, -1, 1];
    if (!Array.isArray(signs) || signs.length !== 3)
        signs = [1, 1, 1];
    return signs.map((v) => Number(v) < 0 ? -1 : 1);
};

/* The width the figure is laid out in before it is scaled to its region. */
Plot3D.Design = 1000;

/* The side, in design pixels, of the screen cells that index the drawn quads
 * for the hidden-curve test. */
Plot3D.cell = 24;

/* How far, in design pixels, a curve point may leave the chord before it is
 * kept when a polyline is simplified for the stroke (about a tenth of a
 * point on a PDF page). */
Plot3D.curveTolerance = 0.5;

/* Opacities, seen from above and from below, of a plain surface and of one
 * coloured by height, and the shade of its side seen from below: opaque by
 * default, translucent for a surface whose entry asks for it. */
Plot3D.opaque = { alpha: 1, under: 1, tint: 1, tintUnder: 1, underShade: 0.7 };
Plot3D.translucent = { alpha: 0.34, under: 0.15, tint: 0.45, tintUnder: 0.2, underShade: 1 };

/* n·v below which a suggestive contour is drawn (fading to nothing there). */
Plot3D.suggestLimit = 0.45;
/* how fast n·v must turn back up across a suggestive contour, per unit². */
Plot3D.suggestCurve = 0.05;
