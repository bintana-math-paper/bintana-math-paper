/*
 * Document -- the persisted shape of a calculation paper.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 *
 * A document is a version, a title and an ordered list of regions.  A region
 * is a plain object: `{ type: "math", source }`, `{ type: "text", source }` or
 * `{ type: "plot", curves, xmin, xmax }`.  Results are not saved; opening
 * a document evaluates it again, which is the point of a live paper.
 *
 * The JSON is deliberately all there is: a file with no hidden state, which
 * diffs in git and can be written by another tool.
 */
"use strict";

export class Document {

    constructor(title) {
        this.format = "bintana-mathpaper/1";
        this.title = typeof title === "string" && title ? title : "Untitled";
        this.author = "";
        this.subject = "";
        this.keywords = "";
        this.precision = 10;
        this.page = Document.pageValue();
        this.margins = Document.marginsValue();
        this.header = Document.pageTextValue("Math Papper", "right");
        this.footer = Document.pageTextValue("Page {page} of {pages}", "center");
        this.headerFromPage = 1;
        this.footerFromPage = 1;
        this.pageNumberFrom = 1;
        this.pageNumberStart = 1;
        this.grid = Document.gridValue();
        this.watermark = Document.watermarkValue();
        this.marginGuides = false;
        this.textStyles = Document.defaultTextStyles();
        this.mathStyles = Document.defaultMathStyles();
        this.regionStyles = {};
        this.pages = [{ id: "p1" }];
        this.stories = [];
        this.guides = [];
        this.guidesVisible = true;
        this.baselineGrid = Document.baselineGridValue();
        this.snap = Document.snapValue();
        /* named exports of tagged regions, read by PaperSnapshots */
        this.snapshots = [];
        /* the person's own units the paper uses, carried in it when the
         * preference asks (Engine.carriedUnits); a declaration `1 nudo := …`
         * is a region, not one of these */
        this.units = [];
        this.regions = [];
    }

    /* A paper's carried units as they persist: symbol and definition, a
     * name and a quantity when given. */
    static unitsValue(value) {
        if (!Array.isArray(value))
            return [];
        const out = [];
        for (const u of value) {
            if (!u || typeof u.symbol !== "string" || typeof u.definition !== "string" ||
                !u.symbol.trim() || !u.definition.trim())
                continue;
            const unit = { symbol: u.symbol.trim(), definition: u.definition.trim() };
            if (typeof u.name === "string" && u.name)
                unit.name = u.name;
            if (typeof u.quantity === "string" && u.quantity)
                unit.quantity = u.quantity;
            out.push(unit);
        }
        return out;
    }

    /* The old single margin still reads and writes, so a document made by an
     * older build opens with the same geometry and the tests that set it keep
     * meaning something.  The page model has four margins; this is their
     * left one when read, and sets all four when written. */
    get margin() {
        return this.margins.left;
    }

    set margin(value) {
        const margin = Document.marginValue(value);
        this.margins = { top: margin, right: margin,
                         bottom: margin, left: margin };
    }

    static reduceMode(value) {
        if (value === true || value === "once")
            return "once";
        if (value === "twice")
            return "twice";
        return "none";
    }

    static marginValue(value) {
        const margin = Math.floor(Number(value));
        if (!Document.finite(margin))
            return 48;
        if (margin < 24)
            return 24;
        if (margin > 96)
            return 96;
        return margin;
    }

    /* Significant digits the results are shown with. */
    static precisionValue(value) {
        if (!Document.finite(value))
            return 10;
        value = Math.floor(value);
        if (value < 1)
            return 1;
        if (value > 15)
            return 15;
        return value;
    }

    static nameStylesValue(value) {
        if (!value || typeof value !== "object" || Array.isArray(value))
            return null;
        const names = {};
        let any = false;
        for (const key in value) {
            if (typeof key !== "string" || !key || key.length > 120)
                continue;
            const style = value[key];
            if (typeof style !== "string" || !style)
                continue;
            names[key] = style;
            any = true;
        }
        return any ? names : null;
    }

    static imageCropValue(value) {
        if (!value || typeof value !== "object" || Array.isArray(value))
            return null;
        const crop = {};
        const keys = ["x", "y", "width", "height"];
        let any = false;
        for (let i = 0; i < keys.length; i++) {
            const number = Math.floor(Number(value[keys[i]]));
            if (Document.finite(number) && number >= 0) {
                crop[keys[i]] = number;
                any = true;
            }
        }
        return any ? crop : null;
    }

    /* ---------------------------------------------------------- plot3d */

    /* A 3D plot's persisted fields, read defensively: every input the scene
     * is computed from, and nothing computed.  The view is not here: it is
     * kept beside the region (`plot3dView`), like a result format, so turning
     * the figure never asks for the geometry again. */
    /* A plot's y range and equal units, kept only when given: the y range
     * a pair of numbers, lower first. */
    static plotPlane(region) {
        let out = {};
        const lo = Number(region.ymin), hi = Number(region.ymax);
        if (region.ymin !== undefined && region.ymin !== null && region.ymin !== "" &&
            Document.finite(lo) && Document.finite(hi) && hi > lo) {
            out.ymin = lo;
            out.ymax = hi;
            /* a bound written as a formula keeps its text beside its value */
            out = { ...out, ...Document.boundTexts(region,
                                                   ["yminText", "ymaxText"]) };
        }
        if (region.equal === true)
            out.equal = true;
        if (region.xpi === true)
            out.xpi = true;
        if (region.xauto === true)
            out.xauto = true;
        if (region.xlog === true)
            out.xlog = true;
        if (region.ylog === true)
            out.ylog = true;
        if (["warm", "cool", "mono"].indexOf(region.palette) >= 0)
            out.palette = region.palette;
        return out;
    }

    /* The text of a range end written as a formula (2*pi), by key. */
    static boundTexts(region, keys) {
        const out = {};
        for (const key of keys)
            if (typeof region[key] === "string" && region[key].trim())
                out[key] = region[key].trim();
        return out;
    }

    /* A list of formulas -- a point's coordinates, a range's ends, the
     * level values -- each one line of the paper's source, trimmed; [] when
     * every one is empty. */
    static pieces(value) {
        const out = Array.isArray(value)
                  ? value.map((one) => typeof one === "string" ? one.trim()
                                     : typeof one === "number" && Document.finite(one) ? String(one)
                                     : "")
                  : [];
        return out.some((one) => one) ? out : [];
    }

    /* A surface as one line, for what shows it whole -- the key's body,
     * the figure in words, the names it uses -- never read back:
     * `x + y = 1`, `X = (u, v, u v), 0 <= u <= 1, 0 <= v <= 1` or
     * `x^2 + y^2 <= 1, z >= 0`; "" for an empty one. */
    static plot3dSurfaceText(s) {
        if (!s)
            return "";
        if (s.kind === "parametric") {
            if (!s.x && !s.y && !s.z)
                return "";
            const range = (name, r) => r && r.length === 2 ? ", " + r[0] + " <= " + name + " <= " + r[1] : "";
            return "X = (" + [s.x, s.y, s.z].join(", ") + ")" + range("u", s.u) + range("v", s.v);
        }
        if (s.kind === "body")
            return (s.conditions || []).join(", ");
        if (s.kind === "fit")
            return s.x || s.y || s.z
                 ? "z ≈ " + (s.model === "quadratic" ? "quadratic" : "plane") + " fit of (" +
                   [s.x, s.y, s.z].join(", ") + ")"
                 : "";
        return typeof s.equation === "string" ? s.equation.trim() : "";
    }

    /* Every formula a 3D plot holds, one a line: the names it uses and what
     * Find looks through. */
    static plot3dFormulas(region) {
        const out = [];
        const add = (list) => {
            for (const one of list || [])
                if (typeof one === "string" && one.trim())
                    out.push(one);
        };
        for (const s of region.surfaces || []) {
            add([s.equation, s.x, s.y, s.z, s.cut]);
            add(s.u);
            add(s.v);
            add(s.conditions);
        }
        for (const q of region.points || [])
            add(q.at);
        for (const q of region.paths || []) {
            add([q.x, q.y, q.z]);
            add(q.t);
        }
        for (const q of region.data || [])
            add([q.x, q.y, q.z]);
        for (const panel of region.panels || []) {
            add(panel.values);
            add(panel.gradient);
        }
        for (const curve of region.curves || []) {
            add(curve.from);
            add(curve.to);
        }
        for (const tangent of region.tangents || [])
            add(tangent.at);
        return out;
    }

    static plot3dValue(region) {
        const text = (value, fallback) => typeof value === "string" ? value : fallback;
        const formula = (value) => typeof value === "string" ? value.trim() : "";
        const surfaces = [];
        const kept = [];
        const list = Array.isArray(region.surfaces) ? region.surfaces : [];
        /* `references.translucent` was once for every surface: a surface
         * that does not say takes it, and it is not written back. */
        const allThrough = !!(region.references && typeof region.references === "object" &&
                              region.references.translucent === true);
        for (let i = 0; i < list.length && surfaces.length < Document.plot3dMaxSurfaces; i++) {
            const s = list[i];
            if (!s || typeof s !== "object")
                continue;
            /* a surface is an equation, X = F(u, v) with the ranges of u and
             * v, or a body, the inequalities whose boundary it is; each
             * piece one formula */
            let surface;
            if (s.kind === "parametric") {
                surface = { kind: "parametric", x: formula(s.x), y: formula(s.y),
                            z: formula(s.z), u: Document.pieces(s.u), v: Document.pieces(s.v) };
                if (!surface.x && !surface.y && !surface.z)
                    continue;
                if (formula(s.cut))
                    surface.cut = formula(s.cut);
            } else if (s.kind === "body") {
                surface = { kind: "body",
                            conditions: Document.pieces(s.conditions).filter((one) => one) };
                if (!surface.conditions.length)
                    continue;
            } else if (s.kind === "fit") {
                /* z fitted on x and y, three vectors of the paper */
                surface = { kind: "fit", x: formula(s.x), y: formula(s.y), z: formula(s.z),
                            model: s.model === "quadratic" ? "quadratic" : "plane" };
                if (!surface.x && !surface.y && !surface.z)
                    continue;
                if (s.residuals === true)
                    surface.residuals = true;
            } else {
                if (!formula(s.equation))
                    continue;
                surface = { kind: "equation", equation: formula(s.equation),
                            domain: s.domain === "disc" || s.domain === "implicit"
                                    ? s.domain : "rect" };
            }
            surface.label = text(s.label, "");
            if (typeof s.color === "string" && Document.colorPattern.IsMatch(s.color))
                surface.color = s.color;
            if (s.translucent === true || (s.translucent === undefined && allThrough))
                surface.translucent = true;
            if (s.normal === "n" || s.normal === "-n")
                surface.normal = s.normal;
            kept.push(i);
            surfaces.push(surface);
        }
        const range = (value, fallback) => {
            const a = Array.isArray(value) ? Number(value[0]) : NaN;
            const b = Array.isArray(value) ? Number(value[1]) : NaN;
            return Document.finite(a) && Document.finite(b) && a < b ? [a, b] : fallback.slice();
        };
        const r = region.range && typeof region.range === "object" ? region.range : {};
        const data = {
            type: "plot3d",
            title: text(region.title, ""),
            surfaces: surfaces,
            curves: [],
            range: { x: range(r.x, [-3, 3]), y: range(r.y, [-3, 3]), z: range(r.z, [0, 6]) },
            points: [],
            references: {},
            panels: []
        };
        /* Each curve names two surfaces by position; positions move when an
         * empty surface is dropped, so they are mapped through `kept`.  The
         * second curve with no name is D, then E. */
        for (const c of Array.isArray(region.curves) ? region.curves : []) {
            if (!c || typeof c !== "object" || !Array.isArray(c.of) || c.of.length !== 2)
                continue;
            const a = kept.indexOf(Number(c.of[0])), b = kept.indexOf(Number(c.of[1]));
            if (a < 0 || b < 0 || a === b)
                continue;
            const name = text(c.name, "").trim() ||
                         "CDEFGH"[data.curves.length % 6];
            data.curves.push({ of: [a, b], name: name,
                               orientation: c.orientation === "cw" ? "cw" : "ccw",
                               from: Document.pieces(c.from), to: Document.pieces(c.to),
                               marks: Array.isArray(c.marks)
                                    ? Document.plot3dMarks.filter((m) => c.marks.indexOf(m) >= 0)
                                    : Document.plot3dMarks.slice() });
        }
        /* The panels drawn beside the figure: the projection of the curves
         * on the xy plane and the cut with y = 0 (each at most once), and
         * the level curves of a surface, which name it as the curves do.  A
         * region that says nothing has the projection; `panels: []` has
         * none. */
        const asked = Array.isArray(region.panels) ? region.panels
                    : region.panels === undefined ? [{ kind: "projection" }] : [];
        for (const q of asked) {
            if (!q || typeof q !== "object")
                continue;
            if (q.kind === "projection" || q.kind === "cut-y0") {
                if (!data.panels.some((one) => one.kind === q.kind))
                    data.panels.push({ kind: q.kind });
            } else if (q.kind === "levels") {
                const of = kept.indexOf(Number(q.of));
                if (of < 0)
                    continue;
                const level = { kind: "levels", of: of,
                                values: Document.pieces(q.values).filter((one) => one),
                                gradient: Document.pieces(q.gradient),
                                critical: q.critical === true };
                if (q.gradientField === true)
                    level.gradientField = true;
                if (q.boundary === true)
                    level.boundary = true;
                data.panels.push(level);
            }
        }
        /* Tangent planes: the surface each touches, the point and its label
         * (T, then T2, T3 when no label says otherwise). */
        const planes = Array.isArray(region.tangents) ? region.tangents : [];
        for (const tangent of planes) {
            if (!tangent || typeof tangent !== "object" || !Document.pieces(tangent.at).length)
                continue;
            const of = kept.indexOf(Number(tangent.of));
            if (of < 0)
                continue;
            const first = (data.tangents || []).length === 0;
            const plane = { of: of, at: Document.pieces(tangent.at),
                            label: text(tangent.label, "").trim() ||
                                   (first ? "T" : "T" + ((data.tangents || []).length + 1)) };
            if (tangent.normal === true)
                plane.normal = true;
            if (!data.tangents)
                data.tangents = [];
            data.tangents.push(plane);
        }
        if (Array.isArray(region.points))
            for (const q of region.points)
                if (q && typeof q === "object" && Document.pieces(q.at).length)
                    data.points.push({ label: text(q.label, "P"), at: Document.pieces(q.at) });
        /* curves X = g(t), each with its name, components and the range of t */
        if (Array.isArray(region.paths))
            for (const q of region.paths)
                if (q && typeof q === "object" && (formula(q.x) || formula(q.y) || formula(q.z))) {
                    if (!data.paths)
                        data.paths = [];
                    const path = { label: text(q.label, "C"), x: formula(q.x), y: formula(q.y),
                                   z: formula(q.z), t: Document.pieces(q.t) };
                    if (q.tnb === true)
                        path.tnb = true;
                    data.paths.push(path);
                }
        /* points of data, three vectors of the paper each, written only
         * when there is one */
        if (Array.isArray(region.data))
            for (const q of region.data)
                if (q && typeof q === "object" && (formula(q.x) || formula(q.y) || formula(q.z))) {
                    if (!data.data)
                        data.data = [];
                    const set = { label: text(q.label, ""), x: formula(q.x), y: formula(q.y),
                                  z: formula(q.z) };
                    if (q.joined === true)
                        set.joined = true;
                    if (typeof q.color === "string" && Document.colorPattern.IsMatch(q.color))
                        set.color = q.color;
                    data.data.push(set);
                }
        if (region.autorange === true)
            data.autorange = true;
        const refs = region.references && typeof region.references === "object"
                   ? region.references : {};
        data.references = {
            axes: refs.axes !== false,
            planes: ["full", "positive", "none"].indexOf(refs.planes) >= 0 ? refs.planes : "full",
            projection: refs.projection !== false,
            extrema: refs.extrema === true
        };
        return data;
    }

    /* A 3D plot's view: `{ rotation: [rx, rz] }` in degrees, or the
     * caballera view, `{ projection: "cavalier", angle, reduction }` -- the
     * x–z face in true shape and the depth y at `angle` from the
     * horizontal, drawn `reduction` times its length -- or null for the
     * automatic view.  A caballera view comes towards the viewer unless it
     * says `depth: "back"`. */
    static plot3dView(value) {
        if (!value || typeof value !== "object")
            return null;
        if (value.projection === "cavalier") {
            const angle = value.angle === undefined ? 45 : Number(value.angle);
            const reduction = value.reduction === undefined ? 0.5 : Number(value.reduction);
            if (!Document.finite(angle) || !Document.finite(reduction))
                return null;
            /* The three true planes; the signs are the octant, the signs of
             * the three axes drawn towards the viewer, right and up.  Older
             * papers named a face (back/left/bottom included) or a depth. */
            let face = Document.plot3dFaceChoices.indexOf(value.face) >= 0
                     ? value.face : "front";
            let signs = [1, 1, 1];
            if (value.face === "back") {
                face = "front"; signs = [1, -1, 1];
            } else if (value.face === "left") {
                face = "right"; signs = [-1, 1, 1];
            } else if (value.face === "bottom") {
                face = "top"; signs = [1, 1, -1];
            } else if (value.depth === "back") {
                signs = [1, -1, 1];
            }
            if (Array.isArray(value.signs))
                signs = value.signs.map((s) => Number(s) < 0 ? -1 : 1);
            return { projection: "cavalier", face: face, signs: signs,
                     angle: Math.max(10, Math.min(80, angle)),
                     reduction: Math.max(0.1, Math.min(1, reduction)) };
        }
        if (!Array.isArray(value.rotation))
            return null;
        const rx = Number(value.rotation[0]), rz = Number(value.rotation[1]);
        if (!Document.finite(rx) || !Document.finite(rz))
            return null;
        return { rotation: [Math.max(0, Math.min(180, rx)), ((rz % 360) + 360) % 360] };
    }

    /* The rotation that looks from an octant of the space: `signs` are the
     * signs of the viewer's x, y and z, each +1 or -1.  The elevation is the
     * cube's, 35.264° above or below the horizon; the turn puts that
     * horizontal quadrant in front. */
    static plot3dFromOctant(signs) {
        const sx = Number(signs && signs[0]) < 0 ? -1 : 1;
        const sy = Number(signs && signs[1]) < 0 ? -1 : 1;
        const sz = Number(signs && signs[2]) < 0 ? -1 : 1;
        const rx = sz > 0 ? 35.264389682754654 : 144.73561031724535;
        const rz = sy > 0 ? (sx > 0 ? 135 : 225)
                          : (sx > 0 ? 45 : 315);
        return { rotation: [rx, rz] };
    }

    /* The surfaces a paper has already written, for a 3D plot to pick from:
     * an equation in x, y or z (`z = x^2 + y^2`, `x^2 + y^2 = 4`), and a
     * function of two variables (`f(x, y) := ...`) as `z = f(x, y)`.  Each
     * once, in the paper's order. */
    static surfaceCandidates(document) {
        const out = [];
        const add = (text) => {
            if (out.indexOf(text) < 0)
                out.push(text);
        };
        const spatial = new Regex(/(^|[^A-Za-z0-9_])[xyz]([^A-Za-z0-9_(]|$)/);
        const signature = new Regex(/^\s*([A-Za-z_\u0370-\u03ff][A-Za-z0-9_]*)\s*\(\s*x\s*,\s*y\s*\)\s*:=/);
        for (const region of document.regions || []) {
            if (region.type !== "math" || typeof region.source !== "string")
                continue;
            const source = region.source.trim();
            if (source.indexOf(":=") >= 0) {
                const named = signature.Match(source);
                if (named)
                    add("z = " + named.Group(1) + "(x, y)");
                continue;
            }
            const at = source.indexOf("=");
            if (at <= 0 || at === source.length - 1 || source.indexOf("=", at + 1) >= 0)
                continue;
            if ("<>!".indexOf(source[at - 1]) >= 0 || source[at + 1] === ">")
                continue;
            if (source.slice(at + 1).trim() && spatial.IsMatch(source))
                add(source);
        }
        return out;
    }

    /* What Insert > 3D plot starts with: the cone and the paraboloid. */
    static plot3dExample() {
        return Document.plot3dValue({
            surfaces: [
                { equation: "z = sqrt(x^2 + y^2)", label: "cone", domain: "disc" },
                { equation: "z = 6 - x^2 - y^2", label: "paraboloid", domain: "disc" }
            ],
            curves: [{ of: [0, 1], name: "C", orientation: "ccw" }],
            range: { x: [-3, 3], y: [-3, 3], z: [0, 6] },
            references: { extrema: true },
            panels: [{ kind: "cut-y0" }]
        });
    }

    static fontStyle(value, family, size, bold, italic) {
        const source = value && typeof value === "object" ? value : {};
        let px = Math.floor(Number(source.size));
        if (!Document.finite(px) || px < 6)
            px = size;
        if (px > 72)
            px = 72;
        return {
            family: typeof source.family === "string" && source.family
                  ? source.family : family,
            size: px,
            bold: typeof source.bold === "boolean" ? source.bold : bold,
            italic: typeof source.italic === "boolean" ? source.italic
                                                      : italic
        };
    }

    /* The Pango spelling of a style, which is what a FontButton shows. */
    static fontValue(spec) {
        if (!spec || !spec.family)
            return "";
        /* The installed face calls itself STIX; "STIX Two Math" is the
         * fontconfig alias and GTK's font chooser does not list it, so the
         * button would show "None" instead of the family. */
        let text = spec.family === "STIX Two Math" ? "STIX" : spec.family;
        if (spec.bold)
            text += " Bold";
        if (spec.italic)
            text += " Italic";
        return text + " " + spec.size;
    }

    /* Drawing units per point on a canvas -- the 2D math, a plot, a data
     * chart -- whose numbers were set at 96 dpi: an 11 pt face is 14.67 units
     * there.  The page is in points, so it draws a canvas scaled by
     * `1 / CanvasUnits`, and the sheet shows a page at this many pixels per
     * point at 100 %. */
    static get CanvasUnits() { return 96 / 72; }

    /* A Pango description with its size made absolute: `"Cantarell 11"` at
     * `unit` becomes `"Cantarell 11px"` (or `14.67px` at 4/3), so the face is
     * that many drawing units whatever the desktop's resolution or text
     * scale.  A size in points follows the desktop, which is right for a
     * control and wrong for a page: a paper printed at 125 % text scale
     * would grow by a quarter.  A description already in `px` is kept. */
    static absoluteFont(font, unit) {
        const text = String(font || "").trim();
        const at = text.lastIndexOf(" ");
        const tail = at < 0 ? text : text.slice(at + 1);
        const head = at < 0 ? "" : text.slice(0, at);
        if (tail.slice(-2) === "px")
            return text;
        const size = Number(tail);
        if (!Document.finite(size) || size <= 0)
            return text + " " + Document.roundUnits(11 * unit) + "px";
        return (head ? head + " " : "") + Document.roundUnits(size * unit) + "px";
    }

    static roundUnits(value) {
        return Math.round(value * 1000) / 1000;
    }

    /* A face on the page: `size` points are `size` page units, which are
     * PDF points. */
    static pageFont(font) {
        return Document.absoluteFont(font, 1);
    }

    /* A face on a canvas (see `CanvasUnits`). */
    static canvasFont(font) {
        return Document.absoluteFont(font, Document.CanvasUnits);
    }

    /* A FontButton answers "STIX Two Math Italic 11"; the family may have
     * spaces, so the size and the attributes are peeled from the end. */
    static styleFromFont(value, fallback) {
        const base = Document.fontStyle(fallback, "STIX Two Math", 11,
                                        false, false);
        const text = typeof value === "string" ? value.trim() : "";
        if (!text)
            return base;
        const parts = new Regex(/\s+/).Split(text);
        let size = base.size;
        let bold = false, italic = false;
        let end = parts.length;
        const last = Number(parts[end - 1]);
        if (Document.finite(last) && last > 0) {
            size = Math.max(6, Math.min(72, last));
            end--;
        }
        while (end > 1) {
            const word = parts[end - 1].toLowerCase();
            if (word === "bold" || word === "semi-bold" ||
                word === "semibold" || word === "heavy") {
                bold = true;
                end--;
            } else if (word === "italic" || word === "oblique") {
                italic = true;
                end--;
            } else {
                break;
            }
        }
        const family = parts.slice(0, end).join(" ").trim();
        return {
            family: family || base.family,
            size: size,
            bold: bold,
            italic: italic
        };
    }

    static multiplicationValue(value) {
        return value === "times" || value === "space" ? value : "dot";
    }

    /* Geometry is in PDF points, because a region's x and y are.  The
     * properties dialog speaks millimetres, like a ruler. */
    /* Points are kept to a hundredth: whole points turned A4's 210 mm into
     * 595 pt and back into 209.9 mm, and a 15 mm margin into 14.8. */
    static roundPoints(value) {
        return Math.round(value * 100) / 100;
    }

    static pointsFromMillimeters(value) {
        const mm = Number(value);
        if (!Document.finite(mm))
            return 0;
        return Document.roundPoints(mm * 72 / 25.4);
    }

    static millimetersFromPoints(value) {
        const pt = Number(value);
        if (!Document.finite(pt))
            return 0;
        return Math.round(pt * 25.4 / 72 * 10) / 10;
    }

    /* The ISO sizes are millimetres, so their points are not whole:
     * A4 is 210 × 297 mm, 595.28 × 841.89 pt. */
    static pageSize(name) {
        if (name === "letter") return { width: 612, height: 792 };
        if (name === "legal")  return { width: 612, height: 1008 };
        const mm = name === "a5" ? [148, 210] : name === "a3" ? [297, 420]
                                              : [210, 297];
        return { width: Document.pointsFromMillimeters(mm[0]),
                 height: Document.pointsFromMillimeters(mm[1]) };
    }

    static pageValue(value) {
        const source = value && typeof value === "object" ? value : {};
        const size = ["a4", "letter", "legal", "a5", "a3", "custom"]
                     .indexOf(source.size) >= 0 ? source.size : "a4";
        const orientation = source.orientation === "landscape"
                          ? "landscape" : "portrait";
        let width = Number(source.width);
        let height = Number(source.height);
        const base = Document.pageSize(size);
        const presetWidth = orientation === "landscape" ? base.height : base.width;
        const presetHeight = orientation === "landscape" ? base.width : base.height;
        if (!Document.finite(width) || width < 200 || width > 2000 ||
            !Document.finite(height) || height < 200 || height > 2000) {
            width = presetWidth;
            height = presetHeight;
        }
        /* A named size is that size: a paper saved with whole points
         * (A4 as 595 × 842) reads as the exact one. */
        if (size !== "custom" && Math.abs(width - presetWidth) < 1.5 &&
            Math.abs(height - presetHeight) < 1.5) {
            width = presetWidth;
            height = presetHeight;
        }
        return { size: size, orientation: orientation,
                 width: Document.roundPoints(width),
                 height: Document.roundPoints(height) };
    }

    static pageOf(document) {
        return Document.pageValue(document && document.page);
    }

    static marginPart(value, fallback) {
        const margin = Document.roundPoints(Number(value));
        if (!Document.finite(margin))
            return fallback;
        if (margin < 12)
            return 12;
        if (margin > 144)
            return 144;
        return margin;
    }

    static marginsValue(value, legacy) {
        const source = value && typeof value === "object" ? value : {};
        const fallback = legacy === undefined ? 48 : Document.marginValue(legacy);
        return {
            top: Document.marginPart(source.top, fallback),
            right: Document.marginPart(source.right, fallback),
            bottom: Document.marginPart(source.bottom, fallback),
            left: Document.marginPart(source.left, fallback)
        };
    }

    static marginsOf(document) {
        if (!document)
            return Document.marginsValue();
        return Document.marginsValue(document.margins, document.margin);
    }

    static pageTextValue(value, fallback, align) {
        const source = value && typeof value === "object" ? value : {};
        return {
            enabled: source.enabled === undefined ? true
                                                   : source.enabled === true,
            text: typeof source.text === "string" ? source.text
                 : (typeof value === "string" ? value : fallback),
            align: ["left", "center", "right"].indexOf(source.align) >= 0
                 ? source.align : align
        };
    }

    static pageTextOf(document, which) {
        const fallback = which === "header" ? "Math Papper"
                                            : "Page {page} of {pages}";
        const align = which === "header" ? "right" : "center";
        return Document.pageTextValue(document && document[which], fallback, align);
    }

    static gridValue(value) {
        const source = value && typeof value === "object" ? value : {};
        let size = Number(source.size);
        if (!Document.finite(size) || size < 2)
            size = 5;
        if (size > 25)
            size = 25;
        size = Math.round(size * 10) / 10;
        return { show: source.show === true, size: size };
    }

    static gridOf(document) {
        return Document.gridValue(document && document.grid);
    }

    /* Custom guides are page-wide lines in PDF points: `x` vertical,
     * `y` horizontal.  They are screen guides and never print. */
    static guidesValue(value) {
        const out = [];
        if (!Array.isArray(value))
            return out;
        const seen = new Set();
        for (const raw of value) {
            if (!raw || typeof raw !== "object" || Array.isArray(raw))
                continue;
            const axis = raw.axis === "x" || raw.axis === "y" ? raw.axis : "";
            let at = Document.roundPoints(Number(raw.at));
            if (!axis || !Document.finite(at) || at < 0 || at > 5000)
                continue;
            const key = axis + ":" + at;
            if (seen.has(key))
                continue;
            seen.add(key);
            out.push({ axis: axis, at: at });
            if (out.length >= 64)
                break;
        }
        return out;
    }

    static guidesOf(document) {
        return document ? Document.guidesValue(document.guides) : [];
    }

    static guidesVisibleOf(document) {
        return !document || document.guidesVisible !== false;
    }

    static addGuide(document, axis, at) {
        if (!document || (axis !== "x" && axis !== "y"))
            return null;
        let value = Document.roundPoints(Number(at));
        if (!Document.finite(value))
            return null;
        const page = Document.pageOf(document);
        value = Math.max(0, Math.min(axis === "x" ? page.width : page.height,
                                        value));
        const guides = Document.guidesOf(document);
        for (const guide of guides)
            if (guide.axis === axis && Math.abs(guide.at - value) < 0.01)
                return guide;
        const guide = { axis: axis, at: value };
        if (guides.length < 64)
            guides.push(guide);
        document.guides = guides;
        return guide;
    }

    /* A baseline grid is a screen guide every `step` points inside the
     * content area, drawn from the top margin and never printed. */
    static baselineGridValue(value) {
        const source = value && typeof value === "object" ? value : {};
        let step = Number(source.step);
        if (!Document.finite(step) || step < 4)
            step = 12;
        if (step > 96)
            step = 96;
        step = Math.round(step * 10) / 10;
        return { show: source.show === true, step: step };
    }

    static baselineGridOf(document) {
        return Document.baselineGridValue(document && document.baselineGrid);
    }

    /* Snap toggles kept with the paper: each kind is on unless said off. */
    static snapValue(value) {
        const source = value && typeof value === "object" ? value : {};
        return {
            margins: source.margins !== false,
            objects: source.objects !== false,
            grid: source.grid !== false,
            guides: source.guides !== false
        };
    }

    static snapOf(document) {
        return Document.snapValue(document && document.snap);
    }

    /* The mark across every page, on the sheet and in the PDF alike.  It is
     * off until somebody asks for it; `text` goes through the same `{title}`,
     * `{page}` and `{pages}` replacement the header does.  The angle is
     * degrees (negative reads upward), the opacity a fraction and the size
     * points; with `repeat` the mark is tiled over the page, `gap` points
     * between one and the next, each held to what a page can use rather than refused. */
    static watermarkValue(value) {
        const source = value && typeof value === "object" ? value : {};
        let angle = Number(source.angle);
        if (!Document.finite(angle))
            angle = -45;
        angle = Math.max(-90, Math.min(90, angle));
        let opacity = Number(source.opacity);
        if (!Document.finite(opacity))
            opacity = 0.1;
        opacity = Math.max(0.02, Math.min(1, opacity));
        let size = Number(source.size);
        if (!Document.finite(size))
            size = 72;
        size = Math.max(6, Math.min(400, size));
        /* `repeat` tiles the mark over the page, `gap` points apart */
        let gap = Number(source.gap);
        if (!Document.finite(gap))
            gap = 60;
        gap = Math.max(0, Math.min(400, gap));
        return {
            enabled: source.enabled === true,
            repeat: source.repeat === true,
            gap: Math.round(gap * 10) / 10,
            text: typeof source.text === "string" ? source.text : "DRAFT",
            angle: Math.round(angle * 10) / 10,
            opacity: Math.round(opacity * 100) / 100,
            size: Math.round(size * 10) / 10
        };
    }

    /* The watermark flags of the command line, for a PDF written with
     * `--pdf=`: `--watermark=TEXT` (an empty text takes the mark away),
     * `--watermark-repeat`, `--watermark-gap=pt`, `--watermark-angle=deg`,
     * `--watermark-opacity=percent` and `--watermark-size=pt`.  `values` is
     * null when no flag is there; a number that is not one is an error, not
     * a default.  The arguments that are not watermark flags are skipped. */
    static watermarkFlags(args) {
        const out = { values: null, errors: [] };
        const set = (key, value) => {
            if (!out.values)
                out.values = {};
            out.values[key] = value;
        };
        const numbers = [["--watermark-gap=", "gap", 1],
                         ["--watermark-angle=", "angle", 1],
                         ["--watermark-opacity=", "opacity", 0.01],
                         ["--watermark-size=", "size", 1]];
        for (const raw of args) {
            const arg = String(raw);
            if (arg.indexOf("--watermark=") === 0) {
                set("text", arg.slice(12));
            } else if (arg === "--watermark-repeat") {
                set("repeat", true);
            } else {
                for (const [flag, key, scale] of numbers) {
                    if (arg.indexOf(flag) !== 0)
                        continue;
                    const text = arg.slice(flag.length).trim();
                    const value = text === "" ? NaN : Number(text);
                    if (Document.finite(value))
                        set(key, value * scale);
                    else
                        out.errors.push(flag.slice(0, -1) +
                                        " needs a number, not '" + text + "'");
                }
            }
        }
        return out;
    }

    /* The paper's watermark with those flags laid over it.  Any flag turns
     * the mark on; an empty `--watermark=` is the one that turns it off.  The
     * paper itself is not touched. */
    static watermarkWith(document, values) {
        const merged = { ...Document.watermarkOf(document), ...values };
        merged.enabled = !(values && values.text === "");
        return Document.watermarkValue(merged);
    }

    static watermarkOf(document) {
        return Document.watermarkValue(document && document.watermark);
    }

    /* Whether the sheet shows the margins as dashed lines.  Like the
     * squared paper it belongs to the paper and is saved with it; unlike it,
     * it is a guide for the screen and never printed. */
    static marginGuidesOf(document) {
        return !!document && document.marginGuides === true;
    }

    /* Replace the placeholders a header or footer may use. */
    /* The title is a text region like any other; its style is `title`. */
    static titleRegion(document) {
        if (!document || !document.regions)
            return null;
        for (let i = 0; i < document.regions.length; i++) {
            const region = document.regions[i];
            if (region && region.type === "text" && region.style === "title")
                return region;
        }
        return null;
    }

    static titleText(document) {
        const region = Document.titleRegion(document);
        return region ? (region.source || "") : (document.title || "");
    }

    /* Old papers have a title in the document but no region that carries it.
     * Give it the first place on the sheet, above the content, and keep the
     * metadata in step. */
    static ensureTitleRegion(document) {
        if (!document)
            return null;
        const present = Document.titleRegion(document);
        if (present) {
            document.title = present.source || "";
            /* A paper from before the title kept to the margins has it at
             * y 10, in the top margin and under the header's rule. */
            const margins = Document.marginsOf(document);
            if (present.page === 1 && present.y === 10 &&
                present.x === margins.left && margins.top > 10)
                Document.placeTitle(document, present);
            return present;
        }
        if (!document.title)
            return null;
        const page = Document.pageOf(document);
        const margins = Document.marginsOf(document);
        const region = { type: "text", source: document.title,
                         style: "title", rich: false };
        region.page = 1;
        region.x = margins.left;
        region.y = margins.top;
        region.width = page.width - margins.left - margins.right;
        region.height = 24;
        document.regions.unshift(region);
        Document.placeTitle(document, region, -Infinity);
        return region;
    }

    /* Where the objects of a page start: the top margin is the visible line
     * of the content area.  The header, its rule and the footer live outside
     * the margins; there is no hidden extra line below the top margin. */
    static contentTop(document) {
        return Document.marginsOf(document).top;
    }

    /* The title at the top of the text area, as tall as it lays out; what
     * started below its old top on page 1 moves down together, just enough
     * not to sit under it. */
    static placeTitle(document, title, from) {
        const margins = Document.marginsOf(document);
        const old = from === undefined ? title.y : from;
        title.y = margins.top;
        title.height = Math.max(24, Pdf.height(title, title.width,
                                               document.mathStyles,
                                               document.textStyles));
        const bottom = title.y + title.height + 6;
        let top = Infinity;
        const below = [];
        for (let i = 0; i < document.regions.length; i++) {
            const other = document.regions[i];
            if (other === title || other.page !== 1 ||
                !Document.finite(other.y) || other.y < old)
                continue;
            below.push(other);
            top = Math.min(top, other.y);
        }
        if (top < bottom)
            for (let i = 0; i < below.length; i++)
                below[i].y += bottom - top;
    }

    static replaceAll(text, from, to) {
        let out = text;
        let at = out.indexOf(from);
        while (at >= 0) {
            out = out.slice(0, at) + to + out.slice(at + from.length);
            at = out.indexOf(from, at + to.length);
        }
        return out;
    }

    /* Replace the placeholders a header or footer may use.  Page numbers
     * are physical until `pageNumberFrom`; from that page on they count
     * from `pageNumberStart`, and `{pages}` is the last page's number. */
    static pageText(text, document, page, pages) {
        let out = typeof text === "string" ? text : "";
        out = Document.replaceAll(out, "{title}", Document.titleText(document));
        out = Document.replaceAll(out, "{page}",
                                  String(Document.pageNumberText(document, page)));
        out = Document.replaceAll(out, "{pages}",
                                  String(Document.pageNumberCountText(document, pages)));
        return out;
    }

    /* The first page that shows the header or the footer, each its own
     * number: pages before it are a cover or front matter and omit that
     * part.  Both default to 1 (every page). */
    static pageFromValue(value) {
        const number = Math.floor(Number(value));
        if (!Document.finite(number))
            return 1;
        if (number < 1)
            return 1;
        if (number > 9999)
            return 9999;
        return number;
    }

    static headerFromPageValue(value) {
        return Document.pageFromValue(value);
    }

    static footerFromPageValue(value) {
        return Document.pageFromValue(value);
    }

    static headerFromPageOf(document) {
        return document
            ? Document.headerFromPageValue(document.headerFromPage) : 1;
    }

    static footerFromPageOf(document) {
        return document
            ? Document.footerFromPageValue(document.footerFromPage) : 1;
    }

    static showsHeaderOn(document, page) {
        return Math.max(1, Math.floor(Number(page) || 1)) >=
               Document.headerFromPageOf(document);
    }

    static showsFooterOn(document, page) {
        return Math.max(1, Math.floor(Number(page) || 1)) >=
               Document.footerFromPageOf(document);
    }

    /* Page numbering starts on `pageNumberFrom` (default 1) with
     * `pageNumberStart` (default 1, 0–9999); pages before it are not
     * numbered (`showsPageNumberOn` false), so page-number placeholders are
     * skipped there. */
    static pageNumberFromValue(value) {
        return Document.pageFromValue(value);
    }

    static pageNumberStartValue(value) {
        const number = Math.floor(Number(value));
        if (!Document.finite(number))
            return 1;
        if (number < 0)
            return 0;
        if (number > 9999)
            return 9999;
        return number;
    }

    static pageNumberFromOf(document) {
        return document
            ? Document.pageNumberFromValue(document.pageNumberFrom) : 1;
    }

    static pageNumberStartOf(document) {
        return document
            ? Document.pageNumberStartValue(document.pageNumberStart) : 1;
    }

    static pageNumberText(document, page) {
        const at = Math.max(1, Math.floor(Number(page) || 1));
        return Document.pageNumberStartOf(document) + at -
               Document.pageNumberFromOf(document);
    }

    static pageNumberCountText(document, pages) {
        const count = Math.max(1, Math.floor(Number(pages) || 1));
        return Document.pageNumberStartOf(document) + count -
               Document.pageNumberFromOf(document);
    }

    static hasPageNumberPlaceholder(text) {
        const value = typeof text === "string" ? text : "";
        return value.indexOf("{page}") >= 0 ||
               value.indexOf("{pages}") >= 0;
    }

    static showsPageNumberOn(document, page) {
        const at = Math.max(1, Math.floor(Number(page) || 1));
        return at >= Document.pageNumberFromOf(document);
    }

    /* A page change can leave a region outside the sheet.  Its top-left is
     * kept on the page and its width at most the page's; a text or math
     * region gets its height back from the new width. */
    static fitToPage(document) {
        if (!document)
            return;
        const page = Document.pageOf(document);
        const margins = Document.marginsOf(document);
        for (let i = 0; i < document.regions.length; i++) {
            const region = document.regions[i];
            const geometry = Document.geometryOf(region);
            if (!geometry)
                continue;
            let width = Math.max(40, Math.min(geometry.width,
                                              page.width - 24));
            let x = Math.max(0, Math.min(page.width - width, geometry.x));
            if (width < 80) {
                width = Math.min(page.width - 2 * margins.left,
                                 page.width - 24);
                x = Math.max(0, Math.min(page.width - width, margins.left));
            }
            region.x = x;
            region.width = width;
            region.y = Math.max(0, Math.min(page.height - 24, geometry.y));
            if (region.type === "math" || region.type === "text")
                region.height = Math.max(20, Pdf.height(region, width,
                                                        document.mathStyles,
                                                        document.textStyles));
            else
                region.height = Math.max(20, Math.min(geometry.height,
                                                       page.height - region.y));
        }
    }

    /* The styles every paper has, in the order they are listed, each
     * title beside its subtitle.  Body, Heading and Title are fonts; the
     * rest derive from one of them, so a paper that changes Body or Heading
     * carries them along. */
    static builtinTextStyleNames() {
        return ["title", "subtitle", "heading", "subheading", "body",
                "caption", "quote", "note", "code"];
    }

    static defaultTextStyles() {
        return {
            body: { family: "Cantarell", size: 11,
                    bold: false, italic: false },
            heading: { family: "Cantarell", size: 16,
                       bold: true, italic: false },
            title: { family: "Cantarell", size: 20,
                     bold: true, italic: false },
            subtitle: { base: "body", size: 14, italic: true },
            subheading: { base: "heading", size: 13 },
            caption: { base: "body", size: 9, italic: true },
            quote: { base: "body", size: 12, italic: true },
            note: { base: "body", size: 9.5 },
            code: { base: "body", family: "Monospace", size: 10 }
        };
    }

    static textAlign(value) {
        return value === "center" || value === "right" ||
               value === "justify" ? value : "left";
    }

    static textStyleName(value) {
        if (typeof value !== "string")
            return "";
        const name = value.trim();
        if (!name || name.length > 40)
            return "";
        return name;
    }

    static customTextStyleName(value) {
        const name = Document.textStyleName(value);
        if (!name || Document.builtinTextStyleName(name))
            return "";
        return name;
    }

    /* How a style is named in a list: a built-in one with a capital
     * (`Subtitle`); a name the person made is shown as they wrote it. */
    static textStyleLabel(name) {
        return Document.builtinTextStyleName(name)
             ? name.charAt(0).toUpperCase() + name.slice(1) : name;
    }

    static textStyleLabels(names) {
        return names.map((name) => Document.textStyleLabel(name));
    }

    static builtinTextStyleName(name) {
        return Document.builtinTextStyleNames().indexOf(name) >= 0;
    }

    /* Named region styles: a reusable frame only (borders, fill, padding).
     * Text style and alignment are independent controls and are never stored
     * in a region style.  The built-ins are always available; a paper stores
     * only the custom ones it made. */
    static regionStyleName(value) {
        const name = typeof value === "string" ? value.trim() : "";
        return name && name.length <= 40 ? name : "";
    }

    static builtinRegionStyleNames() {
        return ["Title highlight", "Note highlight", "Code block"];
    }

    static defaultRegionStyles() {
        return {
            "Title highlight": {
                frame: Document.frameValue({
                    fill: "#fff2cc", padding: 4,
                    top: { width: 2, color: "#1c71d8" },
                    right: { width: 2, color: "#1c71d8" },
                    bottom: { width: 2, color: "#1c71d8" },
                    left: { width: 2, color: "#1c71d8" }
                })
            },
            "Note highlight": {
                frame: Document.frameValue({
                    fill: "#f6f5f4", padding: 6,
                    left: { width: 3, color: "#3584e4" }
                })
            },
            "Code block": {
                frame: Document.frameValue({
                    fill: "#f6f5f4", padding: 6,
                    top: { width: 1, color: "#c0bfbc" },
                    right: { width: 1, color: "#c0bfbc" },
                    bottom: { width: 1, color: "#c0bfbc" },
                    left: { width: 1, color: "#c0bfbc" }
                })
            }
        };
    }

    static regionStyleValue(value) {
        if (!value || typeof value !== "object")
            return null;
        const frame = Document.frameValue(value.frame);
        return frame ? { frame: frame } : null;
    }

    static regionStylesValue(value) {
        const source = value && typeof value === "object" &&
                       !Array.isArray(value) ? value : {};
        const out = {};
        for (const key in source) {
            const name = Document.regionStyleName(key);
            if (!name)
                continue;
            const entry = Document.regionStyleValue(source[key]);
            if (entry)
                out[name] = entry;
        }
        return out;
    }

    static customRegionStyleName(value) {
        const name = Document.regionStyleName(value);
        if (!name || Document.builtinRegionStyleNames().indexOf(name) >= 0)
            return "";
        return name;
    }

    static regionStyleTable(document) {
        const out = Document.defaultRegionStyles();
        const custom = Document.regionStylesValue(document && document.regionStyles);
        for (const key in custom)
            out[key] = custom[key];
        return out;
    }

    static regionStyleNames(document) {
        const table = Document.regionStyleTable(document);
        const names = [];
        for (const key in table)
            names.push(key);
        return names;
    }

    static regionStyleSpec(document, name) {
        const wanted = Document.regionStyleName(name);
        if (!wanted)
            return null;
        const table = Document.regionStyleTable(document);
        return Dictionary.Has(table, wanted) ? table[wanted] : null;
    }

    /* The named frame style a region's frame matches, or "". */
    static regionStyleForRegion(document, region) {
        if (!region)
            return "";
        const frame = Document.frameValue(region.frame);
        if (!frame)
            return "";
        const names = Document.regionStyleNames(document);
        for (let i = 0; i < names.length; i++) {
            const spec = Document.regionStyleSpec(document, names[i]);
            if (spec && spec.frame &&
                JSON.stringify(spec.frame) === JSON.stringify(frame))
                return names[i];
        }
        return "";
    }

    static textStyleEntry(value) {
        const source = value && typeof value === "object" ? value : {};
        const entry = {};
        if (typeof source.base === "string" &&
            Document.textStyleName(source.base))
            entry.base = Document.textStyleName(source.base);
        if (typeof source.family === "string" && source.family)
            entry.family = source.family;
        const size = Number(source.size);
        if (Document.finite(size) && size >= 6 && size <= 96)
            entry.size = Math.round(size * 10) / 10;
        if (typeof source.bold === "boolean")
            entry.bold = source.bold;
        if (typeof source.italic === "boolean")
            entry.italic = source.italic;
        return entry;
    }

    /* The raw table: each style is a font or a derivation from another one.
     * the built-in names always exist; any other name is a style the person
     * made. */
    static textStylesValue(value) {
        const source = value && typeof value === "object" &&
                       !Array.isArray(value) ? value : {};
        const styles = Document.defaultTextStyles();
        for (const key in source) {
            const name = Document.textStyleName(key);
            if (!name)
                continue;
            styles[name] = Document.textStyleEntry(source[key]);
        }
        return styles;
    }

    static textStyleNames(value) {
        const styles = Document.textStylesValue(value);
        const names = Document.builtinTextStyleNames();
        for (const key in styles)
            if (names.indexOf(key) < 0)
                names.push(key);
        return names;
    }

    static textStylesResolved(value) {
        const styles = Document.textStylesValue(value);
        const resolved = {};
        const names = Document.textStyleNames(styles);
        for (let i = 0; i < names.length; i++)
            resolved[names[i]] = Document.resolveTextStyle(styles, names[i], {});
        return resolved;
    }

    static resolveTextStyle(styles, name, seen) {
        const raw = Dictionary.Has(styles, name) ? Dictionary.Get(styles, name)
                                                 : null;
        if (!raw)
            return Document.resolveTextStyle(styles, "body", seen);
        const guard = seen || {};
        if (guard[name])
            return Document.fontStyle(null, "Cantarell", 11, false, false);
        guard[name] = true;

        let base = null;
        if (raw.base && raw.base !== name && Dictionary.Has(styles, raw.base))
            base = Document.resolveTextStyle(styles, raw.base, guard);
        if (!base)
            base = Document.fontStyle(null, "Cantarell", 11, false, false);
        if (name === "heading" && !raw.base)
            base = Document.fontStyle(null, "Cantarell", 16, true, false);
        if (name === "title" && !raw.base)
            base = Document.fontStyle(null, "Cantarell", 20, true, false);

        return {
            family: raw.family || base.family,
            size: raw.size !== undefined ? raw.size : base.size,
            bold: raw.bold !== undefined ? raw.bold : base.bold,
            italic: raw.italic !== undefined ? raw.italic : base.italic
        };
    }

    static textStyleOf(document, name) {
        const styles = Document.textStylesResolved(document && document.textStyles);
        return Dictionary.Has(styles, name) ? Dictionary.Get(styles, name)
                                            : styles.body;
    }

    static defaultMathStyles() {
        return {
            variables: { family: "STIX Two Math", size: 11,
                         bold: false, italic: true },
            constants: { family: "STIX Two Math", size: 11,
                         bold: false, italic: false },
            text: { family: "Cantarell", size: 8,
                    bold: false, italic: false },
            color: "#333333",
            multiplication: "dot",
            user: {}
        };
    }

    /* A style name a person can write: no blank, no built-in, and short
     * enough to read in a menu. */
    static styleName(value) {
        if (typeof value !== "string")
            return "";
        const text = value.trim();
        if (!text || text.length > 40)
            return "";
        if (text === "Variables" || text === "Constants" ||
            text === "Math Text Font" || text === "Units")
            return "";
        return text;
    }

    static userStyles(value) {
        const source = value && typeof value === "object" &&
                       !Array.isArray(value) ? value : {};
        const styles = {};
        for (const key in source) {
            const name = Document.styleName(key);
            if (!name)
                continue;
            styles[name] = Document.fontStyle(source[key], "STIX Two Math",
                                              11, false, false);
        }
        return styles;
    }

    static mathStylesValue(value) {
        const source = value && typeof value === "object" ? value : {};
        const styles = {
            variables: Document.fontStyle(source.variables,
                                          "STIX Two Math", 11, false, true),
            constants: Document.fontStyle(source.constants,
                                          "STIX Two Math", 11, false, false),
            text: Document.fontStyle(source.text, "Cantarell", 8, false, false),
            color: typeof source.color === "string" && source.color
                 ? source.color : "#333333",
            multiplication: Document.multiplicationValue(source.multiplication),
            user: Document.userStyles(source.user)
        };
        /* Units are drawn as names until the paper gives them a style of
         * their own (upright, as ISO prints them) or a color; neither is
         * written until it is set. */
        if (source.units && typeof source.units === "object")
            styles.units = Document.fontStyle(source.units, "STIX Two Math",
                                              11, false, false);
        if (typeof source.unitColor === "string" && source.unitColor)
            styles.unitColor = source.unitColor;
        return styles;
    }

    /* The style one region draws with: the document's three base styles,
     * the equation color, and the region's per-name overrides. */
    static mathStyleFor(region, styles) {
        const value = Document.mathStylesValue(styles);
        value.names = {};
        value.numbers = {};
        if (region) {
            Document.collectStyles(region.nameStyles, value.names);
            Document.collectStyles(region.numberStyles, value.numbers);
        }
        return value;
    }

    static collectStyles(source, into) {
        if (!source || typeof source !== "object" || Array.isArray(source))
            return;
        for (const key in source) {
            const style = source[key];
            if (typeof style === "string" && style)
                into[key] = style;
        }
    }

    /* Computed results always display in the Constants style. */
    static resultStyle(styles) {
        const value = Document.mathStylesValue(styles);
        value.variables = value.constants;
        value.names = {};
        value.numbers = {};
        return value;
    }

    static finite(value) {
        return typeof value === "number" && value === value &&
               value !== Infinity && value !== -Infinity;
    }

    /* Move a copied region a little, keeping it on the page. */
    static nudgeGeometry(region, dx, dy, pageWidth, pageHeight) {
        const geometry = Document.geometryOf(region);
        if (!geometry)
            return region;
        const width = pageWidth || 595;
        const height = pageHeight || 842;
        region.x = Math.max(0, Math.min(width - geometry.width,
                                        geometry.x + dx));
        region.y = Math.max(0, Math.min(height - geometry.height,
                                        geometry.y + dy));
        return region;
    }

    static applyGeometry(target, geometry) {
        if (!target || !geometry)
            return target;
        target.page = geometry.page;
        target.x = geometry.x;
        target.y = geometry.y;
        target.width = geometry.width;
        target.height = geometry.height;
        return target;
    }

    /* Where a region is on the sheet.  A region without geometry is from the
     * old flow format: `placeFlow` gives it the coordinates the PDF layout
     * would have used, so an old paper opens where it printed. */
    /* A region dragged by (dx, dy) points from where the drag began
     * (`from`: x, y, width).  It stays on the page.  `least` is the width it
     * cannot do without -- a formula's ink, a paragraph's longest line -- and
     * is what keeps it from the right edge; a formula or a paragraph laid out
     * to the margin gives up the rest of its width as it nears the edge,
     * instead of being stopped where it was created.  A plot or a table keeps
     * its width (`least` is its width). */
    /* Move the chosen regions to the end (front) or the start (back) of the
     * document, keeping their order; answers their new indices. */
    static reorderRegions(document, indices, front) {
        const chosen = [];
        for (const index of indices)
            if (index >= 0 && index < document.regions.length &&
                chosen.indexOf(index) < 0)
                chosen.push(index);
        if (!chosen.length)
            return [];
        chosen.sort((a, b) => a - b);
        const moving = chosen.map((i) => document.regions[i]);
        const rest = [];
        for (let i = 0; i < document.regions.length; i++)
            if (chosen.indexOf(i) < 0)
                rest.push(document.regions[i]);
        const order = front ? rest.concat(moving) : moving.concat(rest);
        document.regions.length = 0;
        for (let i = 0; i < order.length; i++)
            document.regions.push(order[i]);
        const out = [];
        for (let i = 0; i < document.regions.length; i++)
            if (moving.indexOf(document.regions[i]) >= 0)
                out.push(i);
        return out;
    }

    /* Align the selected regions to the anchor's left edge or top edge,
     * clamped to the page; answers how many moved. */
    static alignSelected(document, indices, anchorIndex, edge, bounds, leastWidth) {
        const anchorRegion = document.regions[anchorIndex];
        const anchorGeometry = anchorRegion
                             ? Document.geometryOf(anchorRegion) : null;
        const anchor = bounds && anchorGeometry ? bounds(anchorIndex)
                                                : anchorGeometry;
        if (!anchor || !anchorGeometry)
            return 0;
        const page = Document.pageOf(document);
        let moved = 0;
        for (const index of indices) {
            if (index === anchorIndex)
                continue;
            const region = document.regions[index];
            const geometry = Document.geometryOf(region);
            const rect = bounds && geometry ? bounds(index) : geometry;
            if (!geometry || !rect || geometry.page !== anchorGeometry.page)
                continue;
            let dx = 0, dy = 0;
            if (edge === "left") {
                dx = anchor.x - rect.x;
            } else if (edge === "right") {
                dx = (anchor.x + anchor.width) - (rect.x + rect.width);
            } else if (edge === "hcenter") {
                dx = (anchor.x + anchor.width / 2) -
                     (rect.x + rect.width / 2);
            } else if (edge === "top") {
                dy = anchor.y - rect.y;
            } else if (edge === "bottom") {
                dy = (anchor.y + anchor.height) - (rect.y + rect.height);
            } else if (edge === "vcenter") {
                dy = (anchor.y + anchor.height / 2) -
                     (rect.y + rect.height / 2);
            } else {
                continue;
            }
            if (Math.abs(dx) < 1e-9 && Math.abs(dy) < 1e-9)
                continue;
            const least = leastWidth ? leastWidth(region, geometry)
                                     : geometry.width;
            Document.moveRegion(region, geometry, dx, dy, page, least);
            moved++;
        }
        return moved;
    }

    /* The first and last selected regions on each page stay, the gaps
     * between the others become equal; answers how many moved. */
    static distributeSelected(document, indices, axis, bounds, leastWidth) {
        const pages = new Map();
        for (const index of indices) {
            const region = document.regions[index];
            const geometry = Document.geometryOf(region);
            const rect = bounds && geometry ? bounds(index) : geometry;
            if (!geometry || !rect || region.type === "pagebreak")
                continue;
            if (!pages.has(geometry.page))
                pages.set(geometry.page, []);
            pages.get(geometry.page).push({ region: region,
                                            geometry: geometry,
                                            rect: rect });
        }
        const page = Document.pageOf(document);
        let moved = 0;
        pages.forEach((items) => {
            if (items.length < 3)
                return;
            items.sort((a, b) => axis === "x"
                       ? a.rect.x - b.rect.x
                       : a.rect.y - b.rect.y);
            const first = items[0], last = items[items.length - 1];
            const span = axis === "x"
                       ? (last.rect.x + last.rect.width) - first.rect.x
                       : (last.rect.y + last.rect.height) - first.rect.y;
            let used = 0;
            for (const item of items)
                used += axis === "x" ? item.rect.width : item.rect.height;
            const gap = (span - used) / (items.length - 1);
            let at = axis === "x" ? first.rect.x : first.rect.y;
            for (const item of items) {
                const rect = item.rect;
                const delta = at - (axis === "x" ? rect.x : rect.y);
                if (Math.abs(delta) > 0.5) {
                    const geometry = item.geometry;
                    const least = leastWidth ? leastWidth(item.region, geometry)
                                             : geometry.width;
                    Document.moveRegion(item.region, geometry,
                                        axis === "x" ? delta : 0,
                                        axis === "x" ? 0 : delta, page,
                                        least);
                    moved++;
                }
                at += (axis === "x" ? rect.width : rect.height) + gap;
            }
        });
        return moved;
    }

    static moveRegion(region, from, dx, dy, page, least) {
        const height = Document.geometryOf(region).height;
        const keep = Math.min(from.width, Math.max(1, least));
        region.x = Math.max(0, Math.min(page.width - keep, from.x + dx));
        region.y = Math.max(0, Math.min(page.height - height, from.y + dy));
        if (keep < from.width)
            region.width = Math.max(keep, Math.min(from.width, page.width - region.x));
        return region;
    }

    /* Where a region being moved settles, and the guides that say why.
     *
     * `box` is where the drag put it (`x`, `y`, and the `width` and `height`
     * it shows).  Its left and top edges are drawn to what is near, within
     * `threshold` points: the margins (twice as far -- a margin resists
     * being crossed), the line the content starts on, the other regions'
     * left and right edges on the page (`others`, their shown rectangles),
     * the tops and bottoms of those beside it, the places just below and
     * just above those in its column (`gap` points apart), and the squared paper's
     * lines when `grid` is a step.  The right and bottom edges are drawn to
     * the right and bottom margins and to the other regions' right and
     * bottom edges.  The nearest candidate wins, each axis on its own.
     * Answers `{ x, y, guides }`, a guide `{ axis: "x" | "y", at }` being the
     * line the edge met (none for a grid line). */
    static snapMove(box, context) {
        const c = context;
        const t = c.threshold;
        const gap = c.gap === undefined ? 8 : c.gap;
        const xs = [], ys = [];
        const add = (list, value, guide, strength) =>
            list.push({ value: value, guide: guide, reach: t * (strength || 1) });
        const snap = c.snap || {};
        const snapMargins = snap.margins !== false;
        const snapObjects = snap.objects !== false;
        const snapGrid = snap.grid !== false;
        const snapGuides = snap.guides !== false;
        const right = c.page.width - c.margins.right;
        const bottom = c.page.height - c.margins.bottom;
        const top = c.margins.top;
        if (snapMargins) {
            add(xs, c.margins.left, c.margins.left, 2);
            add(xs, right - box.width, right, 2);
            /* The top margin's line is the top of the content area for
             * every region, title included. */
            add(ys, top, top, 2);
            add(ys, bottom - box.height, bottom, 2);
        }
        const others = c.others || [];
        for (let i = 0; snapObjects && i < others.length; i++) {
            const o = others[i];
            add(xs, o.x, o.x);
            add(xs, o.x + o.width - box.width, o.x + o.width);
            /* Side by side, the tops and bottoms line up; in one column,
             * the region settles a gap below or above the other -- lining
             * up their tops there would lay one over the other. */
            const column = box.x < o.x + o.width && o.x < box.x + box.width;
            if (column) {
                add(ys, o.y + o.height + gap, o.y + o.height + gap);
                const above = o.y - gap - box.height;
                /* Never draw a region above the top line by snapping it
                 * into the gap above a region below it. */
                if (above >= top - 0.01)
                    add(ys, above, o.y - gap);
            } else {
                add(ys, o.y, o.y);
                add(ys, o.y + o.height - box.height, o.y + o.height);
            }
        }
        if (snapGuides && Array.isArray(c.guides)) {
            for (const guide of c.guides) {
                if (guide.axis === "x") {
                    add(xs, guide.at, guide.at);
                    add(xs, guide.at - box.width, guide.at);
                } else {
                    add(ys, guide.at, guide.at);
                    add(ys, guide.at - box.height, guide.at);
                }
            }
        }
        if (snapGrid) {
            if (c.grid > 0) {
                const gx = c.margins.left +
                           Math.round((box.x - c.margins.left) / c.grid) * c.grid;
                const gy = c.margins.top +
                           Math.round((box.y - c.margins.top) / c.grid) * c.grid;
                add(xs, gx, null, 0.5);
                add(ys, gy, null, 0.5);
            }
            if (c.baseline > 0) {
                const gy = c.margins.top +
                           Math.round((box.y - c.margins.top) / c.baseline) *
                           c.baseline;
                add(ys, gy, null, 0.75);
            }
        }
        const pick = (list, at) => {
            let best = null;
            for (let i = 0; i < list.length; i++) {
                const d = Math.abs(list[i].value - at);
                if (d <= list[i].reach &&
                    (!best || d < Math.abs(best.value - at)))
                    best = list[i];
            }
            return best;
        };
        const sx = pick(xs, box.x), sy = pick(ys, box.y);
        const guides = [];
        if (sx && sx.guide !== null)
            guides.push({ axis: "x", at: sx.guide });
        if (sy && sy.guide !== null)
            guides.push({ axis: "y", at: sy.guide });
        return { x: sx ? sx.value : box.x, y: sy ? sy.value : box.y,
                 guides: guides };
    }

    /* One edge of a region being resized, drawn to its margin, the matching
     * edges of the other regions and the guides on its axis within
     * `threshold` (twice that for a margin).  Answers `{ at, guide }`. */
    static snapEdge(side, value, context) {
        const c = context;
        const snap = c.snap || {};
        const axis = side === "left" || side === "right" ? "x" : "y";
        let best = null, guide = null;
        const consider = (target, reach, draw) => {
            const d = Math.abs(target - value);
            if (d <= reach && (best === null || d < Math.abs(best - value))) {
                best = target;
                guide = draw === false ? null : target;
            }
        };
        if (snap.margins !== false) {
            const margin = side === "left" ? c.margins.left
                         : side === "right" ? c.page.width - c.margins.right
                         : side === "top" ? c.margins.top
                         : c.page.height - c.margins.bottom;
            consider(margin, c.threshold * 2);
        }
        const others = c.others || [];
        if (snap.objects !== false) {
            for (let i = 0; i < others.length; i++) {
                const o = others[i];
                const edge = side === "left" ? o.x
                           : side === "right" ? o.x + o.width
                           : side === "top" ? o.y : o.y + o.height;
                consider(edge, c.threshold);
            }
        }
        if (snap.guides !== false && Array.isArray(c.guides))
            for (const guide of c.guides)
                if (guide.axis === axis)
                    consider(guide.at, c.threshold);
        if (snap.grid !== false) {
            if (c.grid > 0) {
                const origin = axis === "x" ? c.margins.left : c.margins.top;
                consider(origin + Math.round((value - origin) / c.grid) * c.grid,
                         c.threshold * 0.5, false);
            }
            if (axis === "y" && c.baseline > 0)
                consider(c.margins.top +
                         Math.round((value - c.margins.top) / c.baseline) *
                         c.baseline, c.threshold * 0.75, false);
        }
        return best === null ? { at: value, guide: null }
                             : { at: best, guide: guide };
    }

    /* The right edge of a region being resized; `{ right, guide }` for the
     * callers that only snap that side. */
    static snapRight(right, context) {
        const snap = Document.snapEdge("right", right, context);
        return { right: snap.at, guide: snap.guide };
    }

    /* Separate regions, as Mathcad's Format menu does: on each page, in
     * reading order, a region that overlaps one placed before it moves down
     * until it clears it, `gap` points below.  Answers how many moved. */
    static separateRegions(document, gap) {
        const space = gap === undefined ? 6 : gap;
        const placed = [];
        const order = [];
        for (let i = 0; i < document.regions.length; i++) {
            const geometry = Document.geometryOf(document.regions[i]);
            if (geometry && document.regions[i].type !== "pagebreak" &&
                geometry.height > 0)
                order.push({ region: document.regions[i], geometry: geometry });
        }
        order.sort((a, b) => a.geometry.page - b.geometry.page ||
                             a.geometry.y - b.geometry.y ||
                             a.geometry.x - b.geometry.x);
        let moved = 0;
        for (let i = 0; i < order.length; i++) {
            const item = order[i];
            if (item.region.locked === true) {
                placed.push({ page: item.geometry.page, x: item.geometry.x,
                              y: item.geometry.y, width: item.geometry.width,
                              height: item.geometry.height });
                continue;
            }
            let y = item.geometry.y;
            let again = true;
            while (again) {
                again = false;
                for (let k = 0; k < placed.length; k++) {
                    const other = placed[k];
                    if (other.page !== item.geometry.page)
                        continue;
                    const across = item.geometry.x < other.x + other.width &&
                                   other.x < item.geometry.x + item.geometry.width;
                    const down = y < other.y + other.height && other.y < y + item.geometry.height;
                    if (across && down) {
                        y = other.y + other.height + space;
                        again = true;
                    }
                }
            }
            if (y !== item.geometry.y) {
                item.region.y = y;
                moved++;
            }
            placed.push({ page: item.geometry.page, x: item.geometry.x, y: y,
                          width: item.geometry.width, height: item.geometry.height });
        }
        return moved;
    }

    static geometryOf(region) {
        if (!region)
            return null;
        const page = Math.floor(Number(region.page));
        const x = Number(region.x), y = Number(region.y);
        const width = Number(region.width), height = Number(region.height);
        if (!Document.finite(page) || page < 1)
            return null;
        if (!Document.finite(x) || !Document.finite(y))
            return null;
        if (!Document.finite(width) || width < 1)
            return null;
        if (!Document.finite(height) || height < 0)
            return null;
        return { page: page, x: x, y: y, width: width, height: height };
    }

    static repeatUntilPageValue(value) {
        const number = Math.floor(Number(value));
        if (!Document.finite(number) || number < 1)
            return 0;
        if (number > 9999)
            return 9999;
        return number;
    }

    static repeatUntilPageOf(region) {
        return region ? Document.repeatUntilPageValue(region.repeatUntilPage) : 0;
    }

    /* A region drawn at its own coordinates on its page and the pages after
     * it: page furniture without becoming a page master or a per-page copy. */
    static repeatsOnFollowingPages(region) {
        return !!region && region.repeat === true && region.type !== "pagebreak";
    }

    /* Whether the region is drawn on this page: from its own page onward, and
     * up to `repeatUntilPage` when that is set. */
    static repeatsOnPage(region, page) {
        if (!Document.repeatsOnFollowingPages(region))
            return false;
        const geometry = Document.geometryOf(region);
        const start = geometry ? geometry.page : 1;
        const at = Math.max(1, Math.floor(Number(page) || 1));
        if (at < start)
            return false;
        const until = Document.repeatUntilPageOf(region);
        return !(until > 0 && at > until);
    }

    /* The migration from the flow format.  `Pdf.pageMap` is the old layout:
     * reuse it once, then the coordinates are the document. */
    static needsFlow(document) {
        for (let i = 0; i < document.regions.length; i++) {
            if (document.regions[i].type !== "pagebreak" &&
                !Document.geometryOf(document.regions[i]))
                return true;
        }
        return false;
    }

    /* A page break anchors an empty page in the application's geometry
     * layout; once another region lands on that page the page exists by that
     * region's own `page`, so the anchor is no longer needed.  Returns how
     * many anchors were dropped. */
    static prunePageAnchors(document) {
        if (!document || !document.regions)
            return 0;
        const filled = new Set();
        for (const region of document.regions) {
            if (region.type === "pagebreak")
                continue;
            const geometry = Document.geometryOf(region);
            if (geometry)
                filled.add(geometry.page);
        }
        let dropped = 0;
        for (let i = document.regions.length - 1; i >= 0; i--) {
            const region = document.regions[i];
            if (region.type !== "pagebreak")
                continue;
            const geometry = Document.geometryOf(region);
            if (geometry && filled.has(geometry.page)) {
                document.regions.splice(i, 1);
                dropped++;
            }
        }
        return dropped;
    }

    /* A flow text region taller than a page is split at paragraph
     * boundaries, and a too-tall paragraph at word boundaries, so it prints
     * on consecutive pages instead of being clipped.  Explicit geometry is
     * left alone. */
    static hasWideWord(region, width, textStyles, mathStyles) {
        const words = new Regex(/[\s]+/).Split(region.source || "");
        const limit = Math.max(16, width / 12);
        for (let i = 0; i < words.length; i++) {
            if (!words[i] || words[i].length <= limit)
                continue;
            if (Pdf.textNaturalWidth({ ...region, source: words[i] },
                                     textStyles, mathStyles) > width)
                return true;
        }
        return false;
    }

    static splitFlowText(document) {
        const page = Document.pageOf(document);
        const margins = Document.marginsOf(document);
        const width = page.width - margins.left - margins.right;
        const available = page.height - margins.bottom - Document.contentTop(document);
        if (width < 40 || available < 40)
            return;
        const regions = [];
        for (let i = 0; i < document.regions.length; i++) {
            const region = document.regions[i];
            if (region.type !== "text" || region.style === "title" ||
                Document.geometryOf(region) || !region.source) {
                regions.push(region);
                continue;
            }
            const whole = Pdf.height(region, width, document.mathStyles,
                                     document.textStyles);
            if (whole <= available &&
                !Document.hasWideWord(region, width, document.textStyles,
                                      document.mathStyles)) {
                regions.push(region);
                continue;
            }
            const pieces = Document.splitText(region, width, available,
                                              document);
            for (let p = 0; p < pieces.length; p++)
                regions.push({ ...region, source: pieces[p] });
        }
        document.regions = regions;
    }

    static splitText(region, width, available, document) {
        const source = region.source || "";
        const paragraphs = source.split("\n");
        const chunks = [];
        let current = [];
        const measure = (lines) =>
            Pdf.height({ ...region, source: lines.join("\n") }, width,
                       document.mathStyles, document.textStyles);
        const push = () => {
            if (current.length) {
                chunks.push(current.join("\n"));
                current = [];
            }
        };
        for (let p = 0; p < paragraphs.length; p++) {
            const paragraph = paragraphs[p];
            const paragraphRegion = { ...region, source: paragraph };
            const wide = Document.hasWideWord(paragraphRegion, width,
                                              document.textStyles,
                                              document.mathStyles);
            if (!wide &&
                measure(current.concat([paragraph])) <= available) {
                current.push(paragraph);
                continue;
            }
            push();
            if (!wide && measure([paragraph]) <= available) {
                current.push(paragraph);
                continue;
            }
            /* One paragraph is taller than the page: break it at spaces. */
            const words = paragraph.split(" ");
            let line = "";
            for (let w = 0; w < words.length; w++) {
                const candidate = line ? line + " " + words[w] : words[w];
                const natural = Pdf.textNaturalWidth(
                    { ...region, source: words[w] }, document.textStyles,
                    document.mathStyles);
                const tooTall = measure([words[w]]) > available;
                const tooWide = natural > width;
                if (!tooTall && !tooWide &&
                    measure([candidate]) <= available) {
                    line = candidate;
                    continue;
                }
                if (line) {
                    chunks.push(line);
                    line = "";
                }
                if (!tooTall && !tooWide) {
                    line = words[w];
                    continue;
                }
                /* A single word is taller or wider than the page: break it
                 * at characters, so even an unbroken URL survives. */
                let piece = "";
                for (let i = 0; i < words[w].length; i++) {
                    const candidate = piece + words[w][i];
                    if (!piece ||
                        (measure([candidate]) <= available &&
                         Pdf.textNaturalWidth(
                             { ...region, source: candidate },
                             document.textStyles,
                             document.mathStyles) <= width)) {
                        piece = candidate;
                    } else {
                        chunks.push(piece);
                        piece = words[w][i];
                    }
                }
                if (piece) {
                    if (measure([piece]) <= available &&
                        Pdf.textNaturalWidth({ ...region, source: piece },
                                             document.textStyles,
                                             document.mathStyles) <= width)
                        current.push(piece);
                    else
                        chunks.push(piece);
                }
            }
            if (line)
                current.push(line);
        }
        push();
        return chunks.length ? chunks : [source];
    }

    static placeFlow(document) {
        if (!Document.needsFlow(document))
            return document;

        Document.splitFlowText(document);
        const layout = Pdf.pageMap(document);
        for (let i = 0; i < document.regions.length; i++) {
            const region = document.regions[i];
            if (Document.geometryOf(region))
                continue;
            const entry = layout.map[i];
            if (!entry)
                continue;
            if (region.type === "pagebreak") {
                region.page = entry.page;
                region.x = 0;
                region.y = 0;
                region.width = 1;
                region.height = 0;
                continue;
            }
            region.page = entry.page;
            region.x = entry.x;
            region.y = entry.y;
            region.width = entry.width;
            region.height = entry.height;
        }
        Document.ensurePages(document, Document.pageCount(document));
        return document;
    }

    static parse(text) {
        let data;
        try {
            data = JSON.parse(text);
        } catch (error) {
            throw new Error(Locale.Text("this is not a Math Papper document (its JSON does not parse)"));
        }

        if (!data || data.format !== "bintana-mathpaper/1" ||
            !Array.isArray(data.regions))
            throw new Error(Locale.Text("this is not a Math Papper document (no bintana-mathpaper/1 regions)"));

        const document = new Document(typeof data.title === "string" ? data.title : "Untitled");
        document.author = typeof data.author === "string" ? data.author : "";
        document.subject = typeof data.subject === "string" ? data.subject : "";
        document.keywords = typeof data.keywords === "string" ? data.keywords : "";
        document.precision = Document.precisionValue(data.precision);
        document.page = Document.pageValue(data.page);
        document.margins = Document.marginsValue(data.margins, data.margin);
        document.header = Document.pageTextValue(data.header, "Math Papper",
                                                 "right");
        document.footer = Document.pageTextValue(data.footer,
                                                 "Page {page} of {pages}",
                                                 "center");
        document.headerFromPage =
            Document.headerFromPageValue(data.headerFromPage);
        document.footerFromPage =
            Document.footerFromPageValue(data.footerFromPage);
        document.pageNumberFrom =
            Document.pageNumberFromValue(data.pageNumberFrom);
        document.pageNumberStart =
            Document.pageNumberStartValue(data.pageNumberStart);
        document.grid = Document.gridValue(data.grid);
        document.watermark = Document.watermarkValue(data.watermark);
        document.units = Document.unitsValue(data.units);
        document.marginGuides = data.marginGuides === true;
        document.textStyles = Document.textStylesValue(data.textStyles);
        document.mathStyles = Document.mathStylesValue(data.mathStyles);
        document.regionStyles = Document.regionStylesValue(data.regionStyles);
        document.pages = Document.pagesValue(data.pages);
        document.stories = Document.storiesValue(data.stories);
        document.snapshots = Document.snapshotsValue(data.snapshots);
        document.guides = Document.guidesValue(data.guides);
        document.guidesVisible = data.guidesVisible !== false;
        document.baselineGrid = Document.baselineGridValue(data.baselineGrid);
        document.snap = Document.snapValue(data.snap);
        document.dropped = [];

        for (let i = 0; i < data.regions.length; i++) {
            const region = data.regions[i];
            if (!region || typeof region.type !== "string") {
                document.dropped.push({ index: i, type: "" });
                continue;
            }
            const read = Document.kinds.get(region.type);
            if (!read) {
                /* An unknown type is dropped, not guessed at; the window
                 * says so when it opens the paper. */
                document.dropped.push({ index: i, type: region.type });
                continue;
            }
            const parsed = read(region);
            Document.applyFrameData(parsed, region);
            const tag = Document.tagValue(region.tag);
            if (tag)
                parsed.tag = tag;
            if (region.locked === true)
                parsed.locked = true;
            if (Document.repeatsOnFollowingPages(region)) {
                parsed.repeat = true;
                const repeatUntil = Document.repeatUntilPageValue(
                    region.repeatUntilPage);
                if (repeatUntil > 0)
                    parsed.repeatUntilPage = repeatUntil;
            }
            const group = Document.groupValue(region.group);
            if (group)
                parsed.group = group;
            if (region.type === "plot3d") {
                const view = Document.plot3dView(region.view);
                if (view)
                    parsed.view = view;
            }
            Document.applyGeometry(parsed, Document.geometryOf(region));
            const format = ResultFormat.of(region.format);
            if (format)
                parsed.format = format;
            document.regions.push(parsed);
        }
        Document.ensurePages(document, Document.pageCount(document));
        /* A file saved with stories carries the text there once; the head
         * frame keeps the legacy source field in step when read. */
        if (document.stories.length) {
            const stories = new Map();
            for (const story of document.stories)
                stories.set(story.id, story);
            const idMap = new Map();
            for (let i = 0; i < document.regions.length; i++) {
                const region = document.regions[i];
                if (region.type !== "text")
                    continue;
                const id = Document.linkIdValue(region.id);
                if (id && !idMap.has(id))
                    idMap.set(id, i);
            }
            const incoming = new Set();
            for (let i = 0; i < document.regions.length; i++) {
                const region = document.regions[i];
                if (region.type !== "text")
                    continue;
                const next = Document.linkIdValue(region.next);
                const target = next ? idMap.get(next) : undefined;
                if (target !== undefined && target !== i)
                    incoming.add(target);
            }
            for (let i = 0; i < document.regions.length; i++) {
                const region = document.regions[i];
                if (region.type !== "text" || incoming.has(i))
                    continue;
                const story = stories.get(Document.linkIdValue(region.story));
                if (!story)
                    continue;
                region.source = story.source;
                region.rich = story.rich === true;
            }
        }
        Document.syncStories(document);
        return document;
    }

    /* What a new window opens with: enough to show the three regions and a
     * unit-aware calculation, and nothing that pretends to be a full paper. */
    static example() {
        const document = new Document("A calculation paper");

        document.regions.push({
            type: "text",
            source: "Math Papper\nA text region, live math with units, and a plot.\n" +
                    "Edit a math region; everything below it is calculated again in order."
        });
        document.regions.push({ type: "math", source: "mass := 2 kg" });
        document.regions.push({ type: "math", source: "accel := 3 m/s^2" });
        document.regions.push({ type: "math", source: "force := mass*accel" });
        document.regions.push({ type: "math", source: "force =" });
        document.regions.push({
            type: "plot",
            curves: [{ kind: "function", f: "sin(x)" }],
            xmin: 0,
            xmax: 6.283185307
        });
        document.regions.push({
            type: "text",
            source: "The force is mass·accel, and the plot samples sin(x) from 0 to 2π."
        });
        return document;
    }

    /* A sheet of the notation the typesetter knows.  It is a document like
     * any other, so the button that opens it and the tests use the same code. */
    static regionPayload(region) {
        const copy = Document.cloneRegion(region);
        if (!copy)
            return "";
        return JSON.stringify({
            format: "bintana-mathpaper-region/1",
            region: copy
        });
    }

    static pagePayload(regions) {
        const copies = [];
        for (let i = 0; i < regions.length; i++) {
            const copy = Document.cloneRegion(regions[i]);
            if (copy)
                copies.push(copy);
        }
        return JSON.stringify({
            format: "bintana-mathpaper-page/1",
            regions: copies
        });
    }

    static pageFromPayload(text) {
        let data;
        try {
            data = JSON.parse(text);
        } catch (error) {
            return null;
        }
        if (!data || data.format !== "bintana-mathpaper-page/1" ||
            !Array.isArray(data.regions))
            return null;
        const regions = [];
        for (let i = 0; i < data.regions.length; i++) {
            const region = Document.cloneRegion(data.regions[i]);
            if (region)
                regions.push(region);
        }
        return regions;
    }

    static regionFromPayload(text) {
        let data;
        try {
            data = JSON.parse(text);
        } catch (error) {
            return null;
        }
        if (!data || data.format !== "bintana-mathpaper-region/1")
            return null;
        return Document.cloneRegion(data.region);
    }

    /* Every occurrence of `query` in `text`, with its character offsets.
     * `options.matchCase` and `options.wholeWord` narrow it; a word character
     * is a name character or a non-ASCII letter, so `ola` does not match
     * inside `hola`. */
    static findOccurrences(text, query, options) {
        const source = String(text === undefined || text === null ? "" : text);
        const needle = String(query === undefined || query === null
                              ? "" : query);
        if (!needle || !source)
            return [];
        const pattern = new Regex(Regex.Escape(needle),
                                  { IgnoreCase: !(options && options.matchCase) });
        const whole = !!(options && options.wholeWord);
        const out = [];
        for (const match of pattern.Matches(source)) {
            if (whole) {
                const before = source[match.Index - 1];
                const after = source[match.Index + match.Length];
                if (Document.wordChar(before) || Document.wordChar(after))
                    continue;
            }
            out.push({ index: match.Index, length: match.Length });
        }
        return out;
    }

    static wordChar(c) {
        return !!c && (MathEdit.isNameChar(c) || c.charCodeAt(0) > 127);
    }

    /* The persisted shape of one region: every input, no computed field and
     * no cache.  `toData`, `cloneRegion` and the evaluator's cache key all
     * read the document through this one function. */
    /* The editable text a region keeps, by field: `source` is the linear
     * source of a math, text, data or matrix region; equations is a solve
     * block; expression a plot or an ODE; label a matrix or data name. */
    static editableFields(region) {
        return ["source", "equations", "expression", "label"];
    }

    /* Replace `query` in one region's editable fields, case-insensitively, and
     * answer how many occurrences changed.  A result is computed, never
     * replaced. */
    static replaceIn(region, query, replacement, options) {
        const text = String(query || "");
        if (!text || !region || region.locked === true)
            return 0;
        let count = 0;
        for (const field of Document.editableFields(region)) {
            const value = region[field];
            if (typeof value !== "string")
                continue;
            const found = Document.findOccurrences(value, text, options);
            if (!found.length)
                continue;
            let out = value;
            for (let i = found.length - 1; i >= 0; i--)
                out = out.slice(0, found[i].index) + replacement +
                      out.slice(found[i].index + found[i].length);
            region[field] = out;
            count += found.length;
        }
        return count;
    }

    /* The same across a paper, or only the region at `only`, in order. */
    static replaceText(document, query, replacement, only, options) {
        let count = 0;
        for (let i = 0; i < document.regions.length; i++) {
            if (only !== undefined && i !== only)
                continue;
            count += Document.replaceIn(document.regions[i], query,
                                        replacement, options);
        }
        return count;
    }

    /* A group is a document-local name shared by the regions that move and
     * select together; "" for none. */
    static groupValue(value) {
        return typeof value === "string" && value && value.length <= 64
             ? value : "";
    }

    static linkIdValue(value) {
        if (typeof value !== "string")
            return "";
        const text = value.trim();
        return text && text.length <= 64 ? text : "";
    }

    /* ---------------------------------------------------------- pages */

    static nextPageId(used) {
        let n = 1;
        while (used.has("p" + n))
            n++;
        return "p" + n;
    }

    static pagesValue(value, needed) {
        const out = [];
        const used = new Set();
        if (Array.isArray(value)) {
            for (const raw of value) {
                const candidate = typeof raw === "string" ? raw
                                : raw && typeof raw === "object" ? raw.id : "";
                let id = Document.linkIdValue(candidate);
                if (!id || used.has(id))
                    id = Document.nextPageId(used);
                used.add(id);
                out.push({ id: id });
            }
        }
        const count = Math.max(1, Math.floor(Number(needed) || 1));
        while (out.length < count) {
            const id = Document.nextPageId(used);
            used.add(id);
            out.push({ id: id });
        }
        return out;
    }

    static pageCount(document) {
        let count = 1;
        if (document && Array.isArray(document.pages))
            count = Math.max(count, document.pages.length);
        if (document && Array.isArray(document.regions)) {
            for (const region of document.regions) {
                const geometry = Document.geometryOf(region);
                if (geometry && geometry.page > count)
                    count = geometry.page;
            }
        }
        return count;
    }

    static ensurePages(document, count) {
        if (!document)
            return [];
        document.pages = Document.pagesValue(document.pages,
                                             Math.max(count || 1,
                                                      Document.pageCount(document)));
        return document.pages;
    }

    /* Insert a page after `after` (1-based; after the last by default) and
     * shift the later pages' regions one page down.  Returns its number. */
    static addPage(document, after) {
        if (!document)
            return 1;
        const pages = Document.ensurePages(document).slice();
        const last = pages.length;
        let at = after === undefined || after === null ? last : Math.floor(Number(after));
        if (!Document.finite(at) || at < 0)
            at = last;
        at = Math.max(0, Math.min(last, at));
        const used = new Set(pages.map((page) => page.id));
        const id = Document.nextPageId(used);
        pages.splice(at, 0, { id: id });
        document.pages = pages;
        for (const region of document.regions) {
            const geometry = Document.geometryOf(region);
            if (geometry && geometry.page > at)
                region.page = geometry.page + 1;
        }
        return at + 1;
    }

    /* Remove a page and the regions on it; later pages move up one. */
    static removePage(document, pageNumber) {
        if (!document || !Array.isArray(document.regions))
            return false;
        const count = Document.pageCount(document);
        const at = Math.floor(Number(pageNumber));
        if (!Document.finite(at) || at < 1 || at > count || count < 2)
            return false;
        Document.ensurePages(document, count);
        document.pages.splice(at - 1, 1);
        const keep = [];
        for (let i = 0; i < document.regions.length; i++) {
            const region = document.regions[i];
            const geometry = Document.geometryOf(region);
            if (geometry && geometry.page === at)
                continue;
            if (geometry && geometry.page > at)
                region.page = geometry.page - 1;
            keep.push(region);
        }
        document.regions = keep;
        return true;
    }

    /* Move a page to another position, renumbering every region's `page`
     * so the document order stays the page order. */
    static movePage(document, from, to) {
        if (!document || !Array.isArray(document.regions))
            return false;
        const count = Document.pageCount(document);
        const a = Math.floor(Number(from));
        const b = Math.floor(Number(to));
        if (!Document.finite(a) || !Document.finite(b) || a < 1 || a > count)
            return false;
        const target = Math.max(1, Math.min(count, b));
        if (target === a)
            return false;
        Document.ensurePages(document, count);
        const order = [];
        for (let page = 1; page <= count; page++)
            order.push(page);
        const moved = order.splice(a - 1, 1)[0];
        order.splice(target - 1, 0, moved);
        const map = new Map();
        for (let i = 0; i < order.length; i++)
            map.set(order[i], i + 1);
        const pages = [];
        for (const oldPage of order)
            pages.push(document.pages[oldPage - 1]);
        document.pages = pages;
        for (const region of document.regions) {
            const geometry = Document.geometryOf(region);
            if (geometry)
                region.page = map.get(geometry.page);
        }
        return true;
    }

    /* --------------------------------------------------------- stories */

    static storiesValue(value) {
        const out = [];
        const used = new Set();
        if (!Array.isArray(value))
            return out;
        for (const raw of value) {
            if (!raw || typeof raw !== "object" || Array.isArray(raw))
                continue;
            const id = Document.linkIdValue(raw.id);
            if (!id || used.has(id))
                continue;
            used.add(id);
            out.push({ id: id,
                       source: typeof raw.source === "string" ? raw.source : "",
                       rich: raw.rich === true });
        }
        return out;
    }

    static freshStoryId(document, used) {
        const taken = used instanceof Set ? used : new Set();
        if (!(used instanceof Set) && document && Array.isArray(document.stories))
            for (const story of document.stories)
                if (story && story.id)
                    taken.add(story.id);
        let n = 1;
        while (taken.has("s" + n))
            n++;
        return "s" + n;
    }

    /* Every text frame belongs to a story; a chain of linked frames shares
     * the head's story.  The head frame keeps its legacy `source` and `rich`
     * fields in step with the story, so old files and exports still read the
     * same paper. */
    static syncStories(document) {
        if (!document || !Array.isArray(document.regions))
            return;
        if (!Array.isArray(document.stories))
            document.stories = [];
        const stories = [];
        const byId = new Map();
        for (const raw of document.stories) {
            if (!raw || typeof raw !== "object")
                continue;
            const id = Document.linkIdValue(raw.id);
            if (!id || byId.has(id))
                continue;
            const story = { id: id,
                            source: typeof raw.source === "string" ? raw.source : "",
                            rich: raw.rich === true };
            stories.push(story);
            byId.set(id, story);
        }
        const regions = document.regions;
        const textIndexes = [];
        const idMap = new Map();
        for (let i = 0; i < regions.length; i++) {
            const region = regions[i];
            if (!region || region.type !== "text")
                continue;
            textIndexes.push(i);
            const id = Document.linkIdValue(region.id);
            if (id && !idMap.has(id))
                idMap.set(id, i);
        }
        const incoming = new Map();
        for (const i of textIndexes) {
            const next = Document.linkIdValue(regions[i].next);
            if (!next)
                continue;
            const target = idMap.get(next);
            if (target !== undefined && target !== i && !incoming.has(target))
                incoming.set(target, i);
        }
        const visited = new Set();
        const used = new Set();
        const assign = (head) => {
            const chain = [];
            let at = head;
            while (at !== undefined && at >= 0 && !visited.has(at)) {
                const region = regions[at];
                if (!region || region.type !== "text")
                    break;
                visited.add(at);
                chain.push(at);
                const next = Document.linkIdValue(region.next);
                at = next ? idMap.get(next) : undefined;
            }
            if (!chain.length)
                return;
            const headRegion = regions[chain[0]];
            let sid = Document.linkIdValue(headRegion.story);
            if (!sid || !byId.has(sid) || used.has(sid)) {
                sid = Document.freshStoryId(document, new Set([...used,
                                                               ...byId.keys()]));
                const story = { id: sid, source: "", rich: false };
                stories.push(story);
                byId.set(sid, story);
            }
            used.add(sid);
            for (let k = 0; k < chain.length; k++) {
                const frame = regions[chain[k]];
                frame.story = sid;
                if (k > 0)
                    frame.source = "";
            }
            const story = byId.get(sid);
            story.source = headRegion.source || "";
            story.rich = headRegion.rich === true;
        };
        for (const i of textIndexes)
            if (!incoming.has(i) && !visited.has(i))
                assign(i);
        for (const i of textIndexes)
            if (!visited.has(i))
                assign(i);
        document.stories = stories.filter((story) => used.has(story.id));
    }

    static storyOf(document, region) {
        if (!document || !region)
            return null;
        const id = Document.linkIdValue(region.story);
        if (!id)
            return null;
        if (!Array.isArray(document.stories))
            return null;
        for (const story of document.stories)
            if (story && story.id === id)
                return story;
        return null;
    }

    /* A region's frame: optional background fill and border lines on any
     * of the four sides of its shown rectangle.  Each side keeps a width in
     * points (0.25–12) and a `#rrggbb` colour; a side with no positive width
     * is absent.  It is display-only, so it is saved and cloned but never
     * invalidates a result. */
    /* A text frame's inner padding, in points: `{ top, right, bottom, left }`
     * each 0–144; null when every side is zero.  Insets are display-only and
     * move the text inside the frame without changing its border box. */
    static insetValue(value) {
        if (!value || typeof value !== "object" || Array.isArray(value))
            return null;
        const out = {};
        let any = false;
        for (const side of ["top", "right", "bottom", "left"]) {
            let number = Document.roundPoints(Number(value[side]));
            if (!Document.finite(number) || number < 0)
                number = 0;
            if (number > 144)
                number = 144;
            out[side] = number;
            if (number > 0)
                any = true;
        }
        return any ? out : null;
    }

    static insetOf(region) {
        const inset = region ? Document.insetValue(region.inset) : null;
        return inset || { top: 0, right: 0, bottom: 0, left: 0 };
    }

    /* A frame's top/bottom/left/right inner padding; `null` for no frame. */
    static frameValue(value) {
        if (!value || typeof value !== "object")
            return null;
        const out = {};
        let present = false;
        const fill = Rich.color(value.fill);
        if (fill) {
            out.fill = fill;
            present = true;
        }
        for (const side of ["top", "right", "bottom", "left"]) {
            const line = value[side];
            if (!line || typeof line !== "object")
                continue;
            let width = Number(line.width);
            if (!Document.finite(width) || width <= 0)
                continue;
            width = Math.max(0.25, Math.min(12, width));
            out[side] = {
                width: Math.round(width * 100) / 100,
                color: Rich.color(line.color) || "#000000"
            };
            present = true;
        }
        if (present) {
            let padding = Number(value.padding);
            if (Document.finite(padding) && padding > 0) {
                padding = Math.max(0, Math.min(24, padding));
                padding = Math.round(padding * 100) / 100;
                if (padding > 0)
                    out.padding = padding;
            }
        }
        return present ? out : null;
    }

    /* How far a region's frame reaches outside its content box on each side:
     * the frame's padding plus half the stroke width of that side's line
     * (when it has one).  Snap placement uses these so the visible border,
     * not the content box, meets guides and margins. */
    static frameOutsets(region) {
        const out = { top: 0, right: 0, bottom: 0, left: 0 };
        const frame = region ? Document.frameValue(region.frame) : null;
        if (!frame)
            return out;
        const pad = frame.padding || 0;
        for (const side of ["top", "right", "bottom", "left"]) {
            const line = frame[side];
            out[side] = pad + (line ? line.width / 2 : 0);
        }
        return out;
    }

    static applyFrameData(target, source) {
        const frame = Document.frameValue(source && source.frame);
        if (frame)
            target.frame = frame;
        return target;
    }

    /* A region's tag: the name a `#tag` link uses.  It is a document-local
     * name, case-sensitive, may have spaces and is no longer than 64
     * characters.  A leading `#` is accepted and dropped; quotes, brackets
     * and the link and page syntax's own characters are refused, since the
     * tag becomes a PDF destination name. */
    static tagValue(value) {
        let text = typeof value === "string" ? value.trim() : "";
        if (text[0] === "#")
            text = text.slice(1).trim();
        if (!text || text.length > 64)
            return "";
        if (new Regex(/[\u0000-\u001F\u007F#\[\]()'":]/).IsMatch(text))
            return "";
        return text;
    }

    /* A link to another paper beside this one: `other.mpaper`,
     * `other.mpaper#page:2` or `other.mpaper#tag` (a tag, heading slug or
     * `title`).  The path is relative and ends in `.mpaper`; a web address,
     * an absolute path or a link in this paper is not one. */
    static paperLink(target) {
        const text = String(target === undefined || target === null
                            ? "" : target).trim();
        if (!text || text[0] === "#")
            return null;
        if (new Regex(/^[A-Za-z][A-Za-z0-9+.-]*:/).IsMatch(text))
            return null;
        const hash = text.indexOf("#");
        const path = (hash >= 0 ? text.slice(0, hash) : text).trim();
        const fragment = hash >= 0 ? text.slice(hash) : "";
        if (!path || !new Regex(/\.mpaper$/i).IsMatch(path) || Path.IsAbsolute(path))
            return null;
        if (!fragment)
            return { path: path, fragment: "", page: 0 };
        if (fragment.length < 2)
            return null;
        if (fragment.slice(1, 6).toLowerCase() === "page:") {
            const page = Number(fragment.slice(6));
            if (!(Number.isInteger(page) && page >= 1))
                return null;
            return { path: path, fragment: fragment, page: page };
        }
        return { path: path, fragment: fragment, page: 0 };
    }

    /* Broken links in every text region of a paper, keyed by region index.
     * Internal `#tag`/heading and `#page:N` links are checked against this
     * paper; relative `.mpaper` links against `options.paperExists` and,
     * when a paper is there and the link has a page or a fragment, against
     * `options.paperDocument(relative)` (a parsed document or null).  Web and
     * mail links are valid when `Pdf.externalLink` takes them. */
    static linkProblems(document, options) {
        const out = new Map();
        if (!document || !Array.isArray(document.regions))
            return out;
        if (typeof TextFlow !== "undefined")
            TextFlow.resolve(document);
        let anchors = {};
        try {
            anchors = Pdf.outlineOf(document).anchors;
        } catch (error) {
            anchors = {};
        }
        const pages = Math.max(1, Pdf.pageCount(document));
        const paperExists = options && options.paperExists ? options.paperExists : null;
        const paperDocument = options && options.paperDocument
                            ? options.paperDocument : null;
        const targetDocs = new Map();
        const targetDocument = (path) => {
            if (!paperDocument)
                return null;
            if (targetDocs.has(path))
                return targetDocs.get(path);
            let target = null;
            try {
                target = paperDocument(path);
            } catch (error) {
                target = null;
            }
            targetDocs.set(path, target);
            return target;
        };
        const add = (index, message) => {
            const list = out.get(index) || [];
            if (list.indexOf(message) < 0)
                list.push(message);
            out.set(index, list);
        };
        for (let i = 0; i < document.regions.length; i++) {
            const region = document.regions[i];
            if (!region || region.type !== "text")
                continue;
            const model = region._flow && region._flow.model
                        ? region._flow.model
                        : Rich.parse(region.source || "", region.rich === true);
            const links = model.links || [];
            for (let l = 0; l < links.length; l++) {
                const target = String(links[l].target || "").trim();
                if (!target)
                    continue;
                if (target[0] === "#") {
                    if (target.slice(0, 6) === "#page:") {
                        const page = Number(target.slice(6));
                        if (!(Number.isInteger(page) && page >= 1 && page <= pages))
                            add(i, Locale.Text("link {0} goes to a page this paper does not have",
                                               target));
                        continue;
                    }
                    const name = target.slice(1);
                    const tag = Document.tagValue(name);
                    if (!(tag && Document.taggedRegions(document, tag).length) &&
                        !(anchors && Dictionary.Has(anchors, name)))
                        add(i, Locale.Text("link {0} has no tagged region or heading",
                                           target));
                    continue;
                }
                const paper = Document.paperLink(target);
                if (paper) {
                    if (paperExists && !paperExists(paper.path)) {
                        add(i, Locale.Text("link {0} has no paper beside this one",
                                           paper.path));
                        continue;
                    }
                    if ((paper.page >= 1 || paper.fragment) && paperDocument) {
                        const targetDoc = targetDocument(paper.path);
                        if (!targetDoc) {
                            add(i, Locale.Text("link {0} has no paper beside this one",
                                               paper.path));
                            continue;
                        }
                        if (paper.page >= 1) {
                            const targetPages = Math.max(1, Pdf.pageCount(targetDoc));
                            if (paper.page > targetPages)
                                add(i, Locale.Text("link {0} goes to a page {1} does not have",
                                                   target, paper.path));
                        } else {
                            const name = paper.fragment.slice(1);
                            const tag = Document.tagValue(name);
                            let targetAnchors = {};
                            try {
                                targetAnchors = Pdf.outlineOf(targetDoc).anchors;
                            } catch (error) {
                                targetAnchors = {};
                            }
                            let headingAnchor = name === "title" ||
                                                Dictionary.Has(targetAnchors, name);
                            if (!headingAnchor) {
                                const used = {};
                                for (let oi = 0; oi < targetDoc.regions.length; oi++) {
                                    const other = targetDoc.regions[oi];
                                    if (!other || other.type !== "text" ||
                                        other.toc === true ||
                                        (other.style !== "title" && other.style !== "heading") ||
                                        (other._flow && other._flow.head !== undefined &&
                                         other._flow.head !== oi))
                                        continue;
                                    const label = Pdf.bookmarkLabel(other, targetDoc);
                                    if (label &&
                                        Pdf.anchorName(label, used) === name) {
                                        headingAnchor = true;
                                        break;
                                    }
                                }
                            }
                            if (!(tag && Document.taggedRegions(targetDoc, tag).length) &&
                                !headingAnchor)
                                add(i, Locale.Text("link {0} has no tagged region or heading in {1}",
                                                   target, paper.path));
                        }
                    }
                    continue;
                }
                if (!Pdf.externalLink(target))
                    add(i, Locale.Text("link {0} is not a web, mail, tag or paper address",
                                       target));
            }
        }
        const joined = new Map();
        out.forEach((list, index) => joined.set(index, list.join(" · ")));
        return joined;
    }

    /* A table of contents' own heading; `""` hides it. */
    static tocTitleValue(value) {
        if (typeof value !== "string")
            return "Contents";
        return value.trim().slice(0, 80);
    }

    /* The regions tagged `tag`, in document order. */
    static taggedRegions(document, tag) {
        const out = [];
        const want = Document.tagValue(tag);
        if (!document || !want)
            return out;
        for (let i = 0; i < document.regions.length; i++) {
            if (Document.tagValue(document.regions[i].tag) === want)
                out.push(i);
        }
        return out;
    }

    /* Named snapshot sets: `{ name, targets: [tag...], auto? }`.  A name is
     * required and unique, targets are region tags and at least one, and
     * `auto` is kept only when true. */
    static snapshotsValue(value) {
        if (!Array.isArray(value))
            return [];
        const out = [], names = new Set();
        for (const raw of value) {
            if (!raw || typeof raw !== "object" || Array.isArray(raw))
                continue;
            const name = typeof raw.name === "string" ? raw.name.trim().slice(0, 80) : "";
            if (!name || names.has(name))
                continue;
            const targets = [];
            for (const item of Array.isArray(raw.targets) ? raw.targets : []) {
                const tag = Document.tagValue(item);
                if (tag && targets.indexOf(tag) < 0)
                    targets.push(tag);
                if (targets.length >= 16)
                    break;
            }
            if (!targets.length)
                continue;
            names.add(name);
            const snapshot = { name: name, targets: targets };
            if (raw.auto === true)
                snapshot.auto = true;
            out.push(snapshot);
            if (out.length >= 32)
                break;
        }
        return out;
    }

    static snapshotsOf(document) {
        return Document.snapshotsValue(document && document.snapshots);
    }

    /* The tags used in a paper, except the region at `exceptIndex`: what a
     * new tag must not repeat. */
    static documentTags(document, exceptIndex) {
        const out = [];
        if (!document)
            return out;
        for (let i = 0; i < document.regions.length; i++) {
            if (i === exceptIndex)
                continue;
            const tag = Document.tagValue(document.regions[i].tag);
            if (tag && out.indexOf(tag) < 0)
                out.push(tag);
        }
        return out;
    }

    static regionData(region) {
        if (!region)
            return null;
        const read = Document.kinds.get(region.type);
        if (!read)
            return null;
        const data = read(region);
        Document.applyFrameData(data, region);
        const tag = Document.tagValue(region.tag);
        if (tag)
            data.tag = tag;
        if (region.locked === true)
            data.locked = true;
        if (Document.repeatsOnFollowingPages(region)) {
            data.repeat = true;
            const repeatUntil = Document.repeatUntilPageValue(
                region.repeatUntilPage);
            if (repeatUntil > 0)
                data.repeatUntilPage = repeatUntil;
        }
        const group = Document.groupValue(region.group);
        if (group)
            data.group = group;
        return data;
    }

    /* A string that changes exactly when a region's input changes. */
    static regionKey(region) {
        const data = Document.regionData(region);
        if (!data)
            return "";
        /* A group, a tag or a frame is display-only: it must not invalidate
         * a result or trigger a pass. */
        delete data.group;
        delete data.tag;
        delete data.frame;
        delete data.locked;
        delete data.repeat;
        delete data.repeatUntilPage;
        delete data.id;
        delete data.next;
        delete data.story;
        delete data.inset;
        delete data.heightMode;
        delete data.valign;
        return JSON.stringify(data);
    }

    /* Whether a result shown in the region is older than its inputs: the
     * window records `evaluatedKey` after every pass.  A math style is
     * display-only, so it is not part of the key. */
    static resultKey(region) {
        const data = Document.regionData(region);
        if (!data)
            return "";
        if (data.type === "math") {
            delete data.nameStyles;
            delete data.numberStyles;
        }
        delete data.group;
        delete data.tag;
        delete data.frame;
        delete data.locked;
        delete data.repeat;
        delete data.repeatUntilPage;
        delete data.id;
        delete data.next;
        delete data.story;
        delete data.inset;
        delete data.heightMode;
        delete data.valign;
        return JSON.stringify(data);
    }

    static isStale(region) {
        if (!region || typeof region.evaluatedKey !== "string")
            return false;
        return region.evaluatedKey !== Document.resultKey(region);
    }

    static cloneRegion(region) {
        const data = Document.regionData(region);
        if (!data)
            return null;
        Document.applyGeometry(data, Document.geometryOf(region));
        const format = ResultFormat.of(region.format);
        if (format)
            data.format = format;
        Document.applyView(data, region);
        return data;
    }

    /* A 3D plot's view travels with the region but outside `regionData`. */
    static applyView(data, region) {
        if (data.type !== "plot3d")
            return;
        const view = Document.plot3dView(region.view);
        if (view)
            data.view = view;
    }

    static notation() {
        const document = new Document("Notation");
        const math = (source) => document.regions.push({ type: "math", source: source });
        const text = (source) => document.regions.push({ type: "text", source: source });

        text("The 2D typesetter\nThese regions show the forms it draws.\n" +
             "The engine evaluates the linear source each region stores.");
        math("f(x) := x^2");
        math("f(3) =");
        math("(1 + 2)/(3 - 1) =");
        math("sqrt(x^2 + 1)");
        math("root(x, 3)");
        math("log(x, 10)");
        math("integrate(x^2, 0, 1, x) =");
        math("sum(1/n^2, 1, 10, n) =");
        math("product(n, 1, 5, n) =");
        math("diff(x^3, x) =");
        math("limit(sin(x)/x, x, 0)");
        math("matrix(2,2,1,2,3,4)");
        math("v := [3, 5, 9]");
        math("v[2] =");
        math("k := 1..4");
        math("k^2 =");
        math("2 <= 3");
        math("5! =");
        math("abs(-3) =");
        text("Fractions, powers, roots, sums and integrals share one layout.\n" +
             "Derivatives, limits, matrices and comparisons do too.");

        return document;
    }

    toData() {
        Document.ensurePages(this, Document.pageCount(this));
        Document.syncStories(this);
        const regions = [];
        for (let i = 0; i < this.regions.length; i++) {
            const data = Document.regionData(this.regions[i]);
            if (!data)
                continue;
            Document.applyGeometry(data, Document.geometryOf(this.regions[i]));
            const format = ResultFormat.of(this.regions[i].format);
            if (format)
                data.format = format;
            Document.applyView(data, this.regions[i]);
            regions.push(data);
        }
        return {
            format: this.format,
            title: this.title,
            author: this.author || "",
            subject: this.subject || "",
            keywords: this.keywords || "",
            precision: Document.precisionValue(this.precision),
            page: Document.pageOf(this),
            margins: Document.marginsOf(this),
            margin: Document.marginsOf(this).left,
            header: Document.pageTextOf(this, "header"),
            footer: Document.pageTextOf(this, "footer"),
            headerFromPage: Document.headerFromPageValue(this.headerFromPage),
            footerFromPage: Document.footerFromPageValue(this.footerFromPage),
            pageNumberFrom: Document.pageNumberFromValue(this.pageNumberFrom),
            pageNumberStart: Document.pageNumberStartValue(this.pageNumberStart),
            grid: Document.gridOf(this),
            watermark: Document.watermarkOf(this),
            marginGuides: Document.marginGuidesOf(this),
            textStyles: Document.textStylesValue(this.textStyles),
            mathStyles: Document.mathStylesValue(this.mathStyles),
            regionStyles: Document.regionStylesValue(this.regionStyles),
            pages: Document.pagesValue(this.pages),
            stories: this.stories.map((story) => ({ id: story.id,
                                                   source: story.source || "",
                                                   rich: story.rich === true })),
            ...(this.snapshots && this.snapshots.length
                ? { snapshots: Document.snapshotsValue(this.snapshots) } : {}),
            guides: Document.guidesValue(this.guides),
            guidesVisible: this.guidesVisible !== false,
            baselineGrid: Document.baselineGridValue(this.baselineGrid),
            snap: Document.snapValue(this.snap),
            /* only when there are some: a paper without stays as it was */
            ...(this.units && this.units.length ? { units: Document.unitsValue(this.units) } : {}),
            regions: regions
        };
    }

    toJSON() {
        return JSON.stringify(this.toData(), null, 2);
    }
}

/* One normalizer per region kind: it reads a raw region (from a file, a
 * paste or a live region) and answers the persisted shape, with every input
 * and its default.  `parse` and `regionData` both go through this table, so a
 * field cannot be read and not saved, or saved and not read.  A kind missing
 * here is dropped on open and has no cache key; `Pdf`, `Latex`, `Mathml` and
 * the window keep their own tables keyed by the same type names. */
Document.kinds = new Map([
    ["math", (region) => {
        const data = { type: "math",
                       source: typeof region.source === "string"
                               ? region.source : "" };
        const names = Document.nameStylesValue(region.nameStyles);
        if (names)
            data.nameStyles = names;
        const numbers = Document.nameStylesValue(region.numberStyles);
        if (numbers)
            data.numberStyles = numbers;
        if (region.evaluate === false)
            data.evaluate = false;
        return data;
    }],
    ["pagebreak", () => ({ type: "pagebreak" })],
    ["separator", () => ({ type: "separator" })],
    ["control", (region) => SheetControl.normalize(region)],
    ["text", (region) => {
        const data = {
            type: "text",
            source: typeof region.source === "string" ? region.source : "",
            style: Document.textStyleName(region.style) || "body",
            align: Document.textAlign(region.align),
            rich: region.rich === true
        };
        /* Generated from the paper's headings and tags; the source is kept
         * so a reader without the window still sees it. */
        if (region.toc === true) {
            data.toc = true;
            if (typeof region.tocTitle === "string")
                data.tocTitle = region.tocTitle;
        }
        /* A linked text continuation: `id` names this frame and `next` the
         * frame after it.  Both are document-local, like a group. */
        const id = Document.linkIdValue(region.id);
        if (id)
            data.id = id;
        const next = Document.linkIdValue(region.next);
        if (next)
            data.next = next;
        const story = Document.linkIdValue(region.story);
        if (story)
            data.story = story;
        const inset = Document.insetValue(region.inset);
        if (inset)
            data.inset = inset;
        if (region.heightMode === "fixed")
            data.heightMode = "fixed";
        if (region.valign === "middle" || region.valign === "bottom")
            data.valign = region.valign;
        return data;
    }],
    ["table", (region) => Tabular.value(region)],
    ["image", (region) => {
        const width = Math.floor(Number(region.pixelWidth));
        const height = Math.floor(Number(region.pixelHeight));
        return {
            type: "image",
            data: typeof region.data === "string" ? region.data : "",
            pixelWidth: Document.finite(width) && width > 0 ? width : 0,
            pixelHeight: Document.finite(height) && height > 0 ? height : 0,
            crop: Document.imageCropValue(region.crop),
            alt: typeof region.alt === "string" ? region.alt : ""
        };
    }],
    ["ode", (region) => ({
        type: "ode",
        expression: typeof region.expression === "string"
                  ? region.expression : "",
        x0: typeof region.x0 === "string" ? region.x0 : "0",
        y0: typeof region.y0 === "string" ? region.y0 : "1",
        x1: typeof region.x1 === "string" ? region.x1 : "2",
        steps: typeof region.steps === "string" ? region.steps : "40",
        tolerance: typeof region.tolerance === "string"
                 ? region.tolerance : "",
        event: typeof region.event === "string" ? region.event : "",
        stiff: region.stiff === true,
        order: typeof region.order === "number" &&
               region.order >= 1 && region.order <= 6
               ? Math.floor(region.order) : 1,
        dy0: typeof region.dy0 === "string" ? region.dy0 : "",
        dae: region.dae === true,
        reduce: Document.reduceMode(region.reduce)
    })],
    ["solve", (region) => ({
        type: "solve",
        equations: typeof region.equations === "string"
                 ? region.equations : "",
        variables: typeof region.variables === "string"
                 ? region.variables : "",
        guess: typeof region.guess === "string" ? region.guess : "",
        bounds: typeof region.bounds === "string" ? region.bounds : "",
        weights: typeof region.weights === "string" ? region.weights : "",
        mode: region.mode === "minerr" ? "minerr" : "find",
        constraints: typeof region.constraints === "string"
                   ? region.constraints : ""
    })],
    ["plot3d", (region) => Document.plot3dValue(region)],
    ["plot", (region) => {
        let xmin = Number(region.xmin);
        let xmax = Number(region.xmax);
        if (!Document.finite(xmin)) xmin = 0;
        if (!Document.finite(xmax) || xmax === xmin) xmax = xmin + 1;
        return {
            type: "plot",
            /* each curve its kind and pieces (`Plot.curveValue`) */
            curves: (Array.isArray(region.curves) ? region.curves : []).slice(0, 64)
                        .map((c) => Plot.curveValue(c)).filter((c) => c),
            ...Document.plotPlane(region),
            xname: typeof region.xname === "string" && region.xname.trim()
                 ? region.xname.trim() : "x",
            xmin: xmin,
            xmax: xmax,
            ...Document.boundTexts(region, ["xminText", "xmaxText"]),
            xlabel: typeof region.xlabel === "string" ? region.xlabel : "",
            ylabel: typeof region.ylabel === "string" ? region.ylabel : "",
            legend: ["top-left", "top-right", "bottom-left",
                     "bottom-right", "none"].indexOf(region.legend) >= 0
                  ? region.legend : "none"
        };
    }]
]);

/* A surface colour a 3D plot accepts: #rrggbb. */
Document.colorPattern = new Regex(/^#[0-9a-fA-F]{6}$/);

/* The caballera's three true faces, and the eight octants: the signs of
 * the three axes drawn towards the viewer, the right and the up.  The
 * angle is 45 degrees, so those axes meet at 135. */
Document.plot3dFaceChoices = ["front", "right", "top"];
Document.plot3dSigns = [[1, 1, 1], [1, 1, -1], [1, -1, 1], [1, -1, -1],
                       [-1, 1, 1], [-1, 1, -1], [-1, -1, 1], [-1, -1, -1]];
/* How many surfaces a 3D plot holds: the dialog edits a list, and a scene
 * draws each in its own colour (four, then round again). */
Document.plot3dMaxSurfaces = 12;
/* What a curve two surfaces meet in can mark: its start and end, its centre
 * and its highest and lowest point. */
Document.plot3dMarks = ["start", "end", "center", "zmax", "zmin"];

/* The index of an octant's signs in `plot3dSigns`; 0 for anything else. */
Document.plot3dSignIndex = function (signs) {
    if (!Array.isArray(signs) || signs.length !== 3)
        return 0;
    const s = signs.map((v) => Number(v) < 0 ? -1 : 1);
    for (let i = 0; i < Document.plot3dSigns.length; i++)
        if (Document.plot3dSigns[i][0] === s[0] &&
            Document.plot3dSigns[i][1] === s[1] &&
            Document.plot3dSigns[i][2] === s[2])
            return i;
    return 0;
};
