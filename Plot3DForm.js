/*
 * Plot3DForm -- a 3D plot's settings, with a preview that turns.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 *
 * The dialog edits a list of objects -- surfaces without a limit, points,
 * curves X = g(t), tangent planes, the curves two surfaces meet in, and the
 * panels drawn beside the figure: the projection of the curves, the cut with
 * y = 0 and the level curves of a surface (with a gradient and its critical
 * points), as many of the last as there are surfaces to name -- and a scene tab with the range, the references and the
 * side panel.  `read` writes them as the region's persisted shape
 * (`Document.plot3dValue`).  The preview builds a scene from the fields as they stand
 * -- with the paper's definitions from the last pass -- a
 * moment after the last change, and draws it with the sheet's `Plot3D`.
 * Dragging it turns the view (a draft while the button is down); the view is
 * kept beside the region, so OK after only a turn costs no new geometry.
 * The dialog offers the free view (elevation and turn) and the caballera
 * (cavalier) view, whose depth axis y has an angle, a reduction and a
 * direction (towards the viewer by default, or back).  A projection of its
 * own, not a turn, and a drag turns from it to the free one.
 *
 * While the paper is being evaluated in its worker, or a scene built in
 * one, the preview waits: the definitions a scene reads are the worker's
 * until its answer is applied (`Engine.passing`).
 */
"use strict";

export class Plot3DForm extends Form {

    /* What a surface without a colour of its own is drawn in (Scene3D's). */
    static get palette() { return ["#3584e4", "#e5a50a", "#2ec27e", "#813d9c"]; }
    /* the surface kinds, in the Kind list's order */
    static get shapes() { return ["equation", "parametric", "body", "fit"]; }

    /* A formula field of this dialog: the 2D editor, under the dialog's
     * bar of tools, Escape its Cancel. */
    mathField() {
        return new MathField(this.document, {
            tools: this.tools,
            onChange: () => this.edit(),
            onEscape: () => this.BtnCancel_Click()
        });
    }

    /* A list of pieces as so many fields: a point's three coordinates, a
     * range's two ends. */
    static three(list) {
        const out = (list || []).slice(0, 3);
        while (out.length < 3)
            out.push("");
        return out;
    }

    static two(list) {
        const out = (list || []).slice(0, 2);
        while (out.length < 2)
            out.push("");
        return out;
    }

    /* A surface of the region as the dialog edits it: every kind's pieces,
     * so changing the kind keeps what was written for the others. */
    static surfaceItem(s) {
        return {
            kind: "surface", shape: s.kind || "equation",
            equation: s.equation || "", domain: s.domain || "rect",
            x: s.kind === "fit" ? "" : s.x || "", y: s.kind === "fit" ? "" : s.y || "",
            z: s.kind === "fit" ? "" : s.z || "",
            u: Plot3DForm.two(s.u), v: Plot3DForm.two(s.v), cut: s.cut || "",
            conditions: (s.conditions || []).slice(),
            fx: s.kind === "fit" ? s.x || "" : "", fy: s.kind === "fit" ? s.y || "" : "",
            fz: s.kind === "fit" ? s.z || "" : "", model: s.model === "quadratic" ? "quadratic" : "plane",
            residuals: s.residuals === true,
            label: s.label || "", color: s.color || "",
            translucent: s.translucent === true, normal: s.normal || ""
        };
    }

    /* A surface written whole, as one line: what the region keeps of it. */
    static surfaceData(item) {
        const out = { kind: item.shape, label: item.label, color: item.color,
                      translucent: item.translucent, normal: item.normal };
        if (item.shape === "parametric") {
            out.x = item.x; out.y = item.y; out.z = item.z;
            out.u = item.u; out.v = item.v; out.cut = item.cut;
        } else if (item.shape === "body") {
            out.conditions = item.conditions;
        } else if (item.shape === "fit") {
            out.x = item.fx; out.y = item.fy; out.z = item.fz;
            out.model = item.model;
            out.residuals = item.residuals;
        } else {
            out.equation = item.equation;
            out.domain = item.domain;
        }
        return out;
    }

    static edit(region, document, onChanged) {
        const dlg = new Plot3DForm();
        dlg.region = region;
        dlg.known = Document.surfaceCandidates(document);
        dlg.document = document;
        /* every formula in the paper's 2D editor, under one bar of tools */
        dlg.tools = new MathTools();
        dlg.ToolsHost.Add(dlg.tools.bar);
        dlg.fields = {};
        for (const name of ["surfEq", "paramX", "paramY", "paramZ", "paramCut",
                            "pathX", "pathY", "pathZ"]) {
            const field = dlg.mathField();
            dlg.fields[name] = field;
            dlg[name[0].toUpperCase() + name.slice(1) + "Host"].Add(field.view);
        }
        dlg.conditionRows = [];
        dlg.onChanged = onChanged;
        dlg.Modal = true;
        dlg.pending = 0;
        dlg.closed = false;
        dlg.loading = true;
        dlg.fill(region);
        dlg.loading = false;
        dlg.Show();
        Timer.After(0, () => (dlg.items.length ? dlg.Objects : dlg.AddKind).SetFocus());
        dlg.preview();
        return dlg;
    }

    fill(region) {
        this.TxtTitle.Text = region.title || "";
        const surfaces = (region.surfaces || []).map((s) => Plot3DForm.surfaceItem(s));
        const items = surfaces.slice();
        const surface = (index) => surfaces[index] || surfaces[0];
        const refs = region.references || {};
        for (const c of region.curves || [])
            if (surfaces.length > 1)
                items.push({ kind: "intersection", a: surface(c.of[0]),
                             b: surface(c.of[1]), name: c.name || "C",
                             orientation: c.orientation === "cw" ? "cw" : "ccw",
                             from: Plot3DForm.three(c.from), to: Plot3DForm.three(c.to),
                             marks: (c.marks || Document.plot3dMarks).slice() });
        for (const q of region.points || [])
            items.push({ kind: "point", label: q.label || "P", at: Plot3DForm.three(q.at) });
        for (const q of region.paths || [])
            items.push({ kind: "path", label: q.label || "C", x: q.x || "", y: q.y || "",
                         z: q.z || "", t: Plot3DForm.two(q.t), tnb: q.tnb === true });
        for (const q of region.data || [])
            items.push({ kind: "data", label: q.label || "", x: q.x || "", y: q.y || "",
                         z: q.z || "", joined: q.joined === true, color: q.color || "" });
        for (const l of region.panels || []) {
            if (l.kind === "projection")
                items.push({ kind: "projection" });
            else if (l.kind === "cut-y0")
                items.push({ kind: "cut" });
            else if (l.kind === "levels" && surfaces.length)
                items.push({ kind: "levels", of: surface(l.of), values: (l.values || []).join(", "),
                             gradient: Plot3DForm.two(l.gradient), critical: l.critical !== false,
                             gradientField: l.gradientField === true,
                             boundary: l.boundary === true });
        }
        for (const tangent of region.tangents || [])
            if (surfaces.length)
                items.push({ kind: "tangent", of: surface(Number(tangent.of) || 0),
                             at: (tangent.at || []).join(", "), label: tangent.label || "",
                             normal: tangent.normal === true });
        this.items = items;
        const r = region.range;
        this.XMin.Text = String(r.x[0]); this.XMax.Text = String(r.x[1]);
        this.YMin.Text = String(r.y[0]); this.YMax.Text = String(r.y[1]);
        this.ZMin.Text = String(r.z[0]); this.ZMax.Text = String(r.z[1]);
        this.ChkAutoRange.Active = region.autorange === true;
        this.rangeFields();
        this.ChkAxes.Active = refs.axes !== false;
        this.ChkProjection.Active = refs.projection !== false;
        this.ChkExtrema.Active = refs.extrema === true;
        this.Planes.Index = Math.max(0, ["full", "positive", "none"].indexOf(refs.planes));
        const view = Document.plot3dView(region.view);
        const cavalier = view && view.projection === "cavalier";
        this.Projection.Index = cavalier ? 1 : 0;
        this.DepthScale.Value = cavalier ? Math.round(view.reduction * 100) : 50;
        this.FaceOf.Index = cavalier
            ? Math.max(0, Document.plot3dFaceChoices.indexOf(view.face))
            : 0;
        this.SignsOf.Index = Document.plot3dSignIndex(view && view.signs);
        this.ChkAutoView.Active = !view;
        this.CornerOf.Index = 0;
        this.RotX.Value = view && view.rotation ? view.rotation[0] : 64;
        this.RotZ.Value = view && view.rotation ? view.rotation[1] : 118;
        this.viewFields();
        this.list(this.items.length ? 0 : -1);
    }

    /* ---- the list of objects ----
     *
     * The dialog edits a list: surfaces without a limit, points, curves
     * X = g(t), and at most one each of the curve two surfaces meet in, the
     * level curves of a surface and a tangent plane.  Objects that name a
     * surface hold the surface itself, so moving or removing one never
     * leaves a stale index; `read` turns the list into the region's
     * persisted shape. */

    surfaces() {
        return this.items.filter((item) => item.kind === "surface");
    }

    surfaceName(item) {
        return "S" + (this.surfaces().indexOf(item) + 1);
    }

    /* The row of one object. */
    row(item) {
        const name = (surface) => this.surfaceName(surface);
        switch (item.kind) {
        case "surface":
            return name(item) + "  " + (Document.plot3dSurfaceText(Plot3DForm.surfaceData(item)) ||
                                        Locale.Text("(empty)"));
        case "point":
            return item.label + "  (" + item.at.map((one) => one.trim() || "…").join(", ") + ")";
        case "data":
            return (item.label || Locale.Text("Data")) + "  (" +
                   [item.x, item.y, item.z].map((one) => one.trim() || "…").join(", ") + ")";
        case "path":
            return item.label + "  (" + [item.x, item.y, item.z].map((one) => one.trim() || "…")
                                                                  .join(", ") + ")";
        case "intersection":
            return item.name + " = " + name(item.a) + " ∩ " + name(item.b);
        case "levels":
            return Locale.Text("Panel: level curves of {0}", name(item.of));
        case "projection":
            return Locale.Text("Panel: projection on the xy plane");
        case "cut":
            return Locale.Text("Panel: cut with the plane y = 0");
        default:
            return item.at.trim()
                 ? Locale.Text("Tangent plane of {0} at ({1})", name(item.of), item.at.trim())
                 : Locale.Text("Tangent plane of {0}", name(item.of));
        }
    }

    /* Rebuild the list and select an item (an index, -1 for none). */
    list(select) {
        this.loading = true;
        this.Objects.Items = this.items.map((item) => this.row(item));
        const names = this.surfaces().map((item) => this.surfaceName(item));
        for (const combo of [this.InterA, this.InterB, this.LevelsOf, this.TangentOf])
            combo.Items = names.length ? names : [""];
        this.Objects.Index = select;
        this.loading = false;
        this.show();
    }

    current() {
        const at = this.Objects.Index;
        return at >= 0 && at < this.items.length ? this.items[at] : null;
    }

    /* What the preview marks: the selected object, by its place among the
     * ones the scene keeps (the document drops a surface with no equation
     * and a point with no coordinates). */
    highlight() {
        const item = this.current();
        if (!item)
            return null;
        const kept = (kind, empty) =>
            this.items.filter((one) => one.kind === kind && !empty(one));
        switch (item.kind) {
        case "surface":
            return { kind: "surface",
                     index: kept("surface", (one) =>
                         !Document.plot3dSurfaceText(Document.plot3dValue(
                             { surfaces: [Plot3DForm.surfaceData(one)] }).surfaces[0])).indexOf(item) };
        case "point":
            return { kind: "point",
                     index: kept("point", (one) => !one.at.some((c) => c.trim())).indexOf(item) };
        case "path":
            return { kind: "path",
                     index: kept("path", (one) => !(one.x.trim() || one.y.trim() || one.z.trim()))
                                .indexOf(item) };
        case "data":
            return { kind: "data",
                     index: kept("data", (one) => !(one.x.trim() || one.y.trim() || one.z.trim()))
                                .indexOf(item) };
        case "intersection":
            return { kind: "curve", index: this.items.filter((one) => one.kind === "intersection")
                                              .indexOf(item) };
        case "tangent":
            return { kind: "tangent",
                     index: kept("tangent", (one) => !one.at.trim()).indexOf(item) };
        case "levels":
            return { kind: "levels",
                     index: this.items.filter((one) => one.kind === "levels").indexOf(item) };
        default:
            return null;
        }
    }

    /* Show the selected object's fields, and only those. */
    show() {
        const item = this.current();
        const kind = item ? item.kind : "";
        this.NoneHint.Visible = !item;
        this.SurfacePanel.Visible = kind === "surface";
        this.PointPanel.Visible = kind === "point";
        this.DataPanel.Visible = kind === "data";
        this.PathPanel.Visible = kind === "path";
        this.InterPanel.Visible = kind === "intersection";
        this.LevelsPanel.Visible = kind === "levels";
        this.PanelNote.Visible = kind === "projection" || kind === "cut";
        this.PanelNote.Text = kind === "cut"
            ? Locale.Text("The cut of the surfaces with the plane y = 0, drawn beside the figure.")
            : Locale.Text("The curves on the xy plane, drawn beside the figure.");
        this.TangentPanel.Visible = kind === "tangent";
        const at = this.Objects.Index;
        this.BtnRemove.Enabled = !!item;
        if (this.data && !this.closed)
            this.Preview.Redraw();
        this.BtnUp.Enabled = !!item && at > 0;
        this.BtnDown.Enabled = !!item && at < this.items.length - 1;
        if (!item)
            return;
        const was = this.loading;
        this.loading = true;
        const surfaces = this.surfaces();
        this.ToolsHost.Visible = (kind === "surface" && item.shape !== "fit") || kind === "path";
        switch (kind) {
        case "surface":
            this.showSurface(item);
            this.SurfLabel.Text = item.label;
            this.SurfDomain.Index = Math.max(0, ["rect", "disc", "implicit"].indexOf(item.domain));
            this.SurfNormal.Index = item.normal === "n" ? 1 : item.normal === "-n" ? 2 : 0;
            this.SurfColor.Value = item.color || Plot3DForm.palette[surfaces.indexOf(item) % 4];
            this.SurfSee.Active = item.translucent;
            /* the equations the paper already has, but the one it is */
            const known = (this.known || []).filter((text) => text !== item.equation.trim());
            this.pick = known;
            this.LblSurfPick.Visible = this.SurfPick.Visible = known.length > 0;
            this.SurfPick.Items = [Locale.Text("From the paper…")].concat(known);
            this.SurfPick.Index = 0;
            break;
        case "point":
            this.PointLabel.Text = item.label;
            this.PointX.Text = item.at[0];
            this.PointY.Text = item.at[1];
            this.PointZ.Text = item.at[2];
            break;
        case "data":
            this.DataLabel.Text = item.label;
            this.DataX.Text = item.x;
            this.DataY.Text = item.y;
            this.DataZ.Text = item.z;
            this.ChkJoined.Active = item.joined;
            break;
        case "path":
            this.PathLabel.Text = item.label;
            this.fields.pathX.Text = item.x;
            this.fields.pathY.Text = item.y;
            this.fields.pathZ.Text = item.z;
            this.PathTFrom.Text = item.t[0];
            this.PathTTo.Text = item.t[1];
            this.ChkTNB.Active = item.tnb;
            this.tools.use(this.fields.pathX);
            break;
        case "intersection":
            this.InterA.Index = Math.max(0, surfaces.indexOf(item.a));
            this.InterB.Index = Math.max(0, surfaces.indexOf(item.b));
            this.InterName.Text = item.name;
            this.InterOrient.Index = item.orientation === "cw" ? 1 : 0;
            this.FromX.Text = item.from[0];
            this.FromY.Text = item.from[1];
            this.FromZ.Text = item.from[2];
            this.ToX.Text = item.to[0];
            this.ToY.Text = item.to[1];
            this.ToZ.Text = item.to[2];
            this.ChkStart.Active = item.marks.indexOf("start") >= 0;
            this.ChkEnd.Active = item.marks.indexOf("end") >= 0;
            this.ChkCenter.Active = item.marks.indexOf("center") >= 0;
            this.ChkZmax.Active = item.marks.indexOf("zmax") >= 0;
            this.ChkZmin.Active = item.marks.indexOf("zmin") >= 0;
            break;
        case "levels":
            this.LevelsOf.Index = Math.max(0, surfaces.indexOf(item.of));
            this.LevelValues.Text = item.values;
            this.GradX.Text = item.gradient[0];
            this.GradY.Text = item.gradient[1];
            this.ChkCritical.Active = item.critical;
            this.ChkGradientField.Active = item.gradientField;
            this.ChkBoundary.Active = item.boundary;
            break;
        case "projection":
        case "cut":
            break;
        default:
            this.TangentOf.Index = Math.max(0, surfaces.indexOf(item.of));
            this.TangentAt.Text = item.at;
            this.TangentName.Text = item.label;
            this.ChkTangentNormal.Active = item.normal;
        }
        this.loading = was;
    }

    /* A surface's fields: those of its kind, the others kept aside. */
    showSurface(item) {
        const shape = item.shape;
        this.SurfKind.Index = Math.max(0, Plot3DForm.shapes.indexOf(shape));
        this.SurfEqFields.Visible = shape === "equation";
        this.SurfParamFields.Visible = shape === "parametric";
        this.SurfBodyFields.Visible = shape === "body";
        this.SurfFitFields.Visible = shape === "fit";
        this.SurfDomain.Visible = this.LblSurfDomain.Visible = shape === "equation";
        this.FitX.Text = item.fx;
        this.FitY.Text = item.fy;
        this.FitZ.Text = item.fz;
        this.FitModel.Index = item.model === "quadratic" ? 1 : 0;
        this.ChkResiduals.Active = item.residuals;
        this.LblSurfaces.Text = shape === "fit"
            ? Locale.Text("z fitted on x and y by least squares, three vectors of the paper of one length; drawn as the z = f(x, y) it gives.")
            : shape === "parametric"
            ? Locale.Text("X(u, v) = (x, y, z), with u and v each from one value to another; paste a whole line X = (…), 0 <= u <= 1, … to split it.")
            : shape === "body"
            ? Locale.Text("The boundary of the body: one inequality a row, as x^2 + y^2 <= 1 and z >= 0.")
            : Locale.Text("An equation in x, y and z; one without z is a cylinder over the xy plane.");
        this.fields.surfEq.Text = item.equation;
        this.fields.paramX.Text = item.x;
        this.fields.paramY.Text = item.y;
        this.fields.paramZ.Text = item.z;
        this.fields.paramCut.Text = item.cut;
        this.ParamUFrom.Text = item.u[0];
        this.ParamUTo.Text = item.u[1];
        this.ParamVFrom.Text = item.v[0];
        this.ParamVTo.Text = item.v[1];
        this.showConditions(item);
        if (shape !== "fit")
            this.tools.use(shape === "parametric" ? this.fields.paramX
                           : shape === "body" ? this.conditionRows[0].field : this.fields.surfEq);
    }

    /* A body's inequalities, a row each with its 2D editor and a − to take
     * it away; an empty body shows one empty row to write in. */
    showConditions(item) {
        const list = item.conditions.length ? item.conditions : [""];
        while (this.conditionRows.length < list.length) {
            const row = new Panel();
            row.Arrangement = "Horizontal";
            row.Spacing = 6;
            row.HExpand = true;
            const field = this.mathField();
            field.view.HExpand = true;
            row.Add(field.view);
            const drop = new Button();
            drop.Text = "−";
            drop.Style = "flat";
            drop.VAlign = "Start";
            drop.Tooltip = Locale.Text("Remove this condition");
            const entry = { panel: row, field: field };
            drop.On("Click", () => this.dropCondition(this.conditionRows.indexOf(entry)));
            row.Add(drop);
            this.BodyRows.Add(row);
            this.conditionRows.push(entry);
        }
        while (this.conditionRows.length > list.length)
            this.conditionRows.pop().panel.Remove();
        list.forEach((text, i) => this.conditionRows[i].field.Text = text);
    }

    dropCondition(at) {
        const item = this.current();
        if (!item || item.kind !== "surface" || at < 0)
            return;
        item.conditions = this.conditionRows.map((row) => row.field.Text.trim());
        item.conditions.splice(at, 1);
        this.show();
        this.edit();
    }

    /* A whole line written where an equation goes -- a parametric surface
     * or a body as people write them -- is split into its kind's pieces. */
    paste(item) {
        if (item.shape !== "equation" || item.equation.indexOf(",") < 0)
            return false;
        let pieces = null;
        try {
            pieces = Scene3D.surfacePieces(item.equation);
        } catch (error) {
            return false;
        }
        if (pieces.kind === "equation")
            return false;
        item.shape = pieces.kind;
        if (pieces.kind === "parametric") {
            item.x = pieces.x; item.y = pieces.y; item.z = pieces.z;
            item.u = pieces.u; item.v = pieces.v;
        } else {
            item.conditions = pieces.conditions;
        }
        item.equation = "";
        this.refresh();
        return true;
    }

    /* "(cos(t), sin(t), t), 0 <= t <= 2pi" written in x(t) is the curve. */
    pastePath(item) {
        if (item.y || item.z || item.x.indexOf(",") < 0)
            return false;
        let pieces = null;
        try {
            pieces = Scene3D.pathPieces(item.x);
        } catch (error) {
            return false;
        }
        if (!pieces)
            return false;
        item.x = pieces.x; item.y = pieces.y; item.z = pieces.z;
        item.t = pieces.t;
        this.refresh();
        return true;
    }

    /* After the item changed under its fields: show it again, its row too. */
    refresh() {
        this.show();
        const at = this.Objects.Index;
        this.loading = true;
        this.Objects.Items = this.items.map((one) => this.row(one));
        this.Objects.Index = at;
        this.loading = false;
        this.changed();
    }

    /* The fields of the selected object into it, then the preview. */
    edit() {
        const item = this.current();
        if (this.loading || !item)
            return;
        const surfaces = this.surfaces();
        switch (item.kind) {
        case "surface": {
            item.shape = Plot3DForm.shapes[this.SurfKind.Index] || "equation";
            item.fx = this.FitX.Text.trim();
            item.fy = this.FitY.Text.trim();
            item.fz = this.FitZ.Text.trim();
            item.model = this.FitModel.Index === 1 ? "quadratic" : "plane";
            item.residuals = this.ChkResiduals.Active === true;
            item.equation = this.fields.surfEq.Text.trim();
            item.x = this.fields.paramX.Text.trim();
            item.y = this.fields.paramY.Text.trim();
            item.z = this.fields.paramZ.Text.trim();
            item.cut = this.fields.paramCut.Text.trim();
            item.u = [this.ParamUFrom.Text.trim(), this.ParamUTo.Text.trim()];
            item.v = [this.ParamVFrom.Text.trim(), this.ParamVTo.Text.trim()];
            item.conditions = this.conditionRows.map((row) => row.field.Text.trim());
            if (this.paste(item))
                return;
            item.label = this.SurfLabel.Text;
            item.domain = ["rect", "disc", "implicit"][this.SurfDomain.Index] || "rect";
            item.normal = ["", "n", "-n"][this.SurfNormal.Index] || "";
            item.translucent = this.SurfSee.Active === true;
            /* the palette's own colour stays automatic */
            break;
        }
        case "point":
            item.label = this.PointLabel.Text;
            item.at = [this.PointX.Text.trim(), this.PointY.Text.trim(), this.PointZ.Text.trim()];
            break;
        case "data":
            item.label = this.DataLabel.Text;
            item.x = this.DataX.Text.trim();
            item.y = this.DataY.Text.trim();
            item.z = this.DataZ.Text.trim();
            item.joined = this.ChkJoined.Active === true;
            break;
        case "path":
            item.label = this.PathLabel.Text;
            item.x = this.fields.pathX.Text.trim();
            item.y = this.fields.pathY.Text.trim();
            item.z = this.fields.pathZ.Text.trim();
            item.t = [this.PathTFrom.Text.trim(), this.PathTTo.Text.trim()];
            item.tnb = this.ChkTNB.Active === true;
            if (this.pastePath(item))
                return;
            break;
        case "intersection": {
            item.a = surfaces[this.InterA.Index] || item.a;
            item.b = surfaces[this.InterB.Index] || item.b;
            item.name = this.InterName.Text;
            item.orientation = this.InterOrient.Index === 1 ? "cw" : "ccw";
            item.from = [this.FromX.Text.trim(), this.FromY.Text.trim(), this.FromZ.Text.trim()];
            item.to = [this.ToX.Text.trim(), this.ToY.Text.trim(), this.ToZ.Text.trim()];
            const marks = [];
            if (this.ChkStart.Active) marks.push("start");
            if (this.ChkEnd.Active) marks.push("end");
            if (this.ChkCenter.Active) marks.push("center");
            if (this.ChkZmax.Active) marks.push("zmax");
            if (this.ChkZmin.Active) marks.push("zmin");
            item.marks = marks;
            break;
        }
        case "levels":
            item.of = surfaces[this.LevelsOf.Index] || item.of;
            item.values = this.LevelValues.Text.trim();
            item.gradient = [this.GradX.Text.trim(), this.GradY.Text.trim()];
            item.critical = this.ChkCritical.Active === true;
            item.gradientField = this.ChkGradientField.Active === true;
            item.boundary = this.ChkBoundary.Active === true;
            break;
        case "projection":
        case "cut":
            break;
        default:
            item.of = surfaces[this.TangentOf.Index] || item.of;
            item.at = this.TangentAt.Text.trim();
            item.label = this.TangentName.Text.trim();
            item.normal = this.ChkTangentNormal.Active === true;
        }
        /* the row follows the text, and a surface's name may be in others */
        const at = this.Objects.Index;
        this.loading = true;
        this.Objects.Items = this.items.map((one) => this.row(one));
        this.Objects.Index = at;
        this.loading = false;
        this.changed();
    }

    /* Add Surface, Point, ...: one of a kind that is single selects the one
     * there is. */
    AddKind_Select() {
        if (this.loading)
            return;
        const kind = [null, "surface", "point", "path", "data", "intersection",
                      "tangent", "levels", "projection", "cut"][this.AddKind.Index];
        this.loading = true;
        this.AddKind.Index = 0;
        this.loading = false;
        if (!kind)
            return;
        const surfaces = this.surfaces();
        const existing = this.items.findIndex((item) => item.kind === kind);
        if ((kind === "projection" || kind === "cut") && existing >= 0) {
            this.list(existing);
            return;
        }
        if (kind === "intersection" && surfaces.length < 2) {
            this.PreviewStatus.Text = Locale.Text("An intersection needs two surfaces.");
            return;
        }
        if ((kind === "levels" || kind === "tangent") && !surfaces.length) {
            this.PreviewStatus.Text = Locale.Text("Add a surface first.");
            return;
        }
        let item;
        switch (kind) {
        case "projection":
        case "cut":
            item = { kind: kind };
            break;
        case "surface":
            item = Plot3DForm.surfaceItem({});
            break;
        case "point":
            item = { kind: kind, label: "P", at: ["", "", ""] };
            break;
        case "data":
            item = { kind: kind, label: "", x: "x", y: "y", z: "z", joined: false, color: "" };
            break;
        case "path":
            item = { kind: kind, label: "H", x: "", y: "", z: "", t: ["", ""], tnb: false };
            break;
        case "intersection":
            item = { kind: kind, a: surfaces[0], b: surfaces[1],
                     name: "CDEFGH"[this.items.filter((one) => one.kind === kind).length % 6],
                     orientation: "ccw", from: ["", "", ""], to: ["", "", ""],
                     marks: Document.plot3dMarks.slice() };
            break;
        case "levels":
            item = { kind: kind, of: surfaces[0], values: "", gradient: ["", ""],
                     critical: true, gradientField: false, boundary: false };
            break;
        default:
            item = { kind: kind, of: surfaces[0], at: "", label: "", normal: false };
        }
        /* a surface goes after the last surface, so the S numbers stay in
         * the order they are listed */
        const at = kind === "surface" && surfaces.length
                 ? this.items.indexOf(surfaces[surfaces.length - 1]) + 1
                 : this.items.length;
        this.items.splice(at, 0, item);
        this.list(at);
        this.changed();
        const first = { surface: this.fields.surfEq, point: this.PointX, path: this.fields.pathX,
                        data: this.DataX,
                        intersection: this.InterName, levels: this.LevelValues,
                        tangent: this.TangentAt, projection: this.Objects, cut: this.Objects }[kind];
        Timer.After(0, () => first.SetFocus());
    }

    BtnRemove_Click() {
        const at = this.Objects.Index;
        const item = this.current();
        if (!item)
            return;
        /* what names a removed surface goes with it */
        const gone = (one) => one === item || (item.kind === "surface" &&
            (one.a === item || one.b === item || one.of === item));
        const dropped = this.items.filter((one) => one !== item && gone(one)).length;
        this.items = this.items.filter((one) => !gone(one));
        if (dropped)
            this.PreviewStatus.Text = Locale.Text(
                "The objects that used {0} went with it.", this.surfaceName(item));
        this.list(Math.min(at, this.items.length - 1));
        this.changed();
    }

    move(by) {
        const at = this.Objects.Index, to = at + by;
        if (at < 0 || to < 0 || to >= this.items.length)
            return;
        const item = this.items[at];
        this.items[at] = this.items[to];
        this.items[to] = item;
        this.list(to);
        this.changed();
    }

    BtnUp_Click()   { this.move(-1); }
    BtnDown_Click() { this.move(1); }

    Objects_Select() {
        if (!this.loading)
            this.show();
    }

    /* The list as a region's persisted shape, normalised. */
    read() {
        const surfaces = this.surfaces();
        const index = (surface) => Math.max(0, surfaces.indexOf(surface));
        return Document.plot3dValue({
            type: "plot3d",
            title: this.TxtTitle.Text,
            surfaces: surfaces.map((s) => Plot3DForm.surfaceData(s)),
            curves: this.items.filter((item) => item.kind === "intersection")
                .map((inter) => ({ of: [index(inter.a), index(inter.b)], name: inter.name,
                                   orientation: inter.orientation, from: inter.from,
                                   to: inter.to, marks: inter.marks })),
            range: { x: [Number(this.XMin.Text), Number(this.XMax.Text)],
                     y: [Number(this.YMin.Text), Number(this.YMax.Text)],
                     z: [Number(this.ZMin.Text), Number(this.ZMax.Text)] },
            points: this.items.filter((item) => item.kind === "point")
                .map((item) => ({ label: item.label, at: item.at })),
            paths: this.items.filter((item) => item.kind === "path")
                .map((item) => ({ label: item.label, x: item.x, y: item.y, z: item.z,
                                  t: item.t, tnb: item.tnb })),
            data: this.items.filter((item) => item.kind === "data")
                .map((item) => ({ label: item.label, x: item.x, y: item.y, z: item.z,
                                  joined: item.joined, color: item.color })),
            autorange: this.ChkAutoRange.Active === true,
            references: { axes: this.ChkAxes.Active, projection: this.ChkProjection.Active,
                          extrema: this.ChkExtrema.Active,
                          planes: ["full", "positive", "none"][this.Planes.Index] || "full" },
            tangents: this.items.filter((item) => item.kind === "tangent")
                .map((item) => ({ of: index(item.of), at: Scene3D.tuple(item.at), label: item.label,
                                  normal: item.normal })),
            panels: this.items.filter((item) => ["projection", "cut", "levels"].indexOf(item.kind) >= 0)
                .map((item) => item.kind === "levels"
                    ? { kind: "levels", of: index(item.of), values: Scene3D.tuple(item.values),
                        gradient: item.gradient, critical: item.critical,
                        gradientField: item.gradientField, boundary: item.boundary }
                    : { kind: item.kind === "cut" ? "cut-y0" : "projection" })
        });
    }

    view() {
        const projection = ["", "cavalier"][this.Projection.Index];
        if (projection)
            return Document.plot3dView({ projection: projection,
                                         face: Document.plot3dFaceChoices[this.FaceOf.Index],
                                         signs: Document.plot3dSigns[this.SignsOf.Index],
                                         reduction: this.DepthScale.Value / 100 });
        return this.ChkAutoView.Active ? null
             : Document.plot3dView({ rotation: [this.RotX.Value, this.RotZ.Value] });
    }

    /* What each view has: the free view its angles, the caballera its
     * depth, and the automatic view nothing of its own. */
    viewFields() {
        const cavalier = this.Projection.Index === 1;
        this.ChkAutoView.Enabled = !cavalier;
        this.RotX.Enabled = !cavalier;
        this.RotZ.Enabled = !cavalier;
        this.CornerOf.Enabled = !cavalier;
        this.DepthScale.Enabled = cavalier;
        this.FaceRow.Visible = cavalier;
        this.SignsRow.Visible = cavalier;
        this.ViewRow1.Visible = !cavalier;
        this.ViewRow2.Visible = !cavalier;
        this.LblDepth.Text = Locale.Text("Depth");
        this.DepthScale.Tooltip = Locale.Text(
            "How much of the depth's length is drawn: 50 % is the book's caballera, 100 % the cavalier");
    }

    /* A new scene from the fields, then a redraw.  An error is the
     * preview's, as it would be the region's on the sheet.  A pass in the
     * worker comes first, so the scene waits for it: built now, it would
     * read the definitions the pass is replacing (see the note at the
     * top). */
    preview() {
        if (this.closed)
            return;
        if (Engine.passing || Engine.sceneTasks > 0) {
            this.PreviewStatus.Text = Locale.Text(
                "Waiting for the paper's calculation to finish…");
            const token = this.pending = (this.pending || 0) + 1;
            Timer.After(150, () => {
                if (!this.closed && token === this.pending)
                    this.preview();
            });
            return;
        }
        const data = this.read();
        const started = Date.now();
        try {
            data.scene = new Scene3D(data).build();
            data.error = data.scene.errors.join("; ");
        } catch (error) {
            data.scene = null;
            data.error = Engine.message(error);
        }
        data.view = this.view();
        this.data = data;
        /* a range from the data is the scene's: its fields show it */
        if (data.autorange && data.scene) {
            const was = this.loading;
            this.loading = true;
            this.XMin.Text = String(data.scene.x[0]); this.XMax.Text = String(data.scene.x[1]);
            this.YMin.Text = String(data.scene.y[0]); this.YMax.Text = String(data.scene.y[1]);
            this.ZMin.Text = String(data.scene.z[0]); this.ZMax.Text = String(data.scene.z[1]);
            this.loading = was;
        }
        const ranges = data.scene ? { x: data.scene.x, y: data.scene.y, z: data.scene.z } : data.range;
        let status = data.surfaces.length + " surface" + (data.surfaces.length === 1 ? "" : "s");
        const found = data.scene && data.scene.groups ? data.scene.groups.length : 0;
        if (found === 1)
            status += ", a " + (data.scene.curve.closed ? "closed" : "open") + " curve";
        else if (found > 1)
            status += ", " + found + " curves";
        status += " in x " + ranges.x.join("..") + ", y " + ranges.y.join("..") +
                  ", z " + ranges.z.join("..") + " (" + (Date.now() - started) + " ms)";
        if (data.error)
            status += "\n" + data.error;
        this.PreviewStatus.Text = status;
        this.Preview.Redraw();
    }

    /* A field changed: the preview follows a moment after the last change,
     * since a scene takes a second or two. */
    changed() {
        if (this.loading || this.closed)
            return;
        const token = ++this.pending;
        Timer.After(700, () => {
            if (token === this.pending)
                this.preview();
        });
    }

    viewChanged() {
        if (this.loading || this.turning || !this.data)
            return;
        this.data.view = this.view();
        this.Preview.Redraw();
    }

    Preview_Draw(p, width, height) {
        p.Color = "#ffffff";
        p.Rectangle(0, 0, width, height);
        p.Fill();
        if (this.data)
            Plot3D.drawRegion(p, width, height, this.data,
                              { draft: !!this.drag, highlight: this.highlight() });
    }

    Preview_MouseDown(x, y, button) {
        if (button !== 1 || !this.data || !this.data.scene)
            return;
        /* Start from what is on screen, automatic or not; a caballera
         * view turns into the free one from the book's angles. */
        const rotation = this.data.view && this.data.view.rotation
                       ? this.data.view.rotation
                       : Plot3D.chooseView(this.data.scene, this.data);
        this.drag = { x: x, y: y, rx: rotation[0], rz: rotation[1] };
    }

    Preview_MouseMove(x, y) {
        if (!this.drag)
            return;
        const rx = Math.max(0, Math.min(180, this.drag.rx - (y - this.drag.y) * 0.4));
        const rz = (((this.drag.rz - (x - this.drag.x) * 0.5) % 360) + 360) % 360;
        this.turning = true;
        this.Projection.Index = 0;
        this.ChkAutoView.Active = false;
        this.RotX.Value = Math.round(rx);
        this.RotZ.Value = Math.round(rz);
        this.viewFields();
        this.turning = false;
        this.data.view = { rotation: [Math.round(rx), Math.round(rz)] };
        this.Preview.Redraw();
    }

    Preview_MouseUp() {
        this.drag = null;
        this.Preview.Redraw();
    }

    Preview_MouseCancel() {
        this.drag = null;
        this.Preview.Redraw();
    }

    ChkAutoView_Click() { this.viewChanged(); }

    /* A corner is a starting point for the free view: it turns automatic
     * off and leaves the exact angles in the sliders, which still refine. */
    CornerOf_Select() {
        if (this.loading)
            return;
        const at = this.CornerOf.Index - 1;
        this.CornerOf.Index = 0;
        if (at < 0)
            return;
        const signs = [[1, 1, 1], [1, 1, -1], [1, -1, 1], [1, -1, -1],
                       [-1, 1, 1], [-1, 1, -1], [-1, -1, 1], [-1, -1, -1]][at];
        const view = Document.plot3dFromOctant(signs);
        this.ChkAutoView.Active = false;
        this.RotX.Value = view.rotation[0];
        this.RotZ.Value = view.rotation[1];
        this.viewChanged();
    }
    Projection_Select() {
        if (this.loading)
            return;
        if (this.Projection.Index > 0)
            this.ChkAutoView.Active = false;
        this.viewFields();
        this.viewChanged();
    }
    DepthScale_Change() { this.viewChanged(); }
    FaceOf_Select() { this.viewChanged(); }
    SignsOf_Select() { this.viewChanged(); }
    RotX_Change()       { if (!this.turning) { this.ChkAutoView.Active = false; this.viewChanged(); } }
    RotZ_Change()       { if (!this.turning) { this.ChkAutoView.Active = false; this.viewChanged(); } }

    TxtTitle_Change()      { this.changed(); }
    XMin_Change()          { this.changed(); }
    XMax_Change()          { this.changed(); }
    YMin_Change()          { this.changed(); }
    YMax_Change()          { this.changed(); }
    ZMin_Change()          { this.changed(); }
    ZMax_Change()          { this.changed(); }
    ChkAutoRange_Click() {
        this.rangeFields();
        this.changed();
    }

    /* The range is the data's, or the one written: its fields say which. */
    rangeFields() {
        const auto = this.ChkAutoRange.Active === true;
        for (const box of [this.XMin, this.XMax, this.YMin, this.YMax, this.ZMin, this.ZMax])
            box.Enabled = !auto;
    }
    ChkAxes_Click()        { this.changed(); }
    ChkProjection_Click()  { this.changed(); }
    ChkExtrema_Click()     { this.changed(); }
    Planes_Select()        { this.changed(); }

    /* every field of an object edits the selected one */
    SurfPick_Select() {
        if (this.loading || this.SurfPick.Index < 1)
            return;
        this.fields.surfEq.Text = this.pick[this.SurfPick.Index - 1];
        this.edit();
        this.show();
    }
    SurfKind_Select() {
        if (this.loading)
            return;
        this.edit();
        this.show();
    }
    ParamUFrom_Change()    { this.edit(); }
    ParamUTo_Change()      { this.edit(); }
    ParamVFrom_Change()    { this.edit(); }
    ParamVTo_Change()      { this.edit(); }
    BtnAddCondition_Click() {
        const item = this.current();
        if (!item || item.kind !== "surface")
            return;
        item.conditions.push("");
        this.show();
        const last = this.conditionRows[this.conditionRows.length - 1];
        if (last)
            Timer.After(0, () => last.field.SetFocus());
    }
    SurfLabel_Change()     { this.edit(); }
    SurfDomain_Select()    { this.edit(); }
    SurfNormal_Select()    { this.edit(); }
    SurfSee_Click()        { this.edit(); }
    SurfColor_Change() {
        const item = this.current();
        if (this.loading || !item || item.kind !== "surface")
            return;
        item.color = this.SurfColor.Value || "";
        this.edit();
    }
    BtnSurfAuto_Click() {
        const item = this.current();
        if (!item || item.kind !== "surface")
            return;
        item.color = "";
        this.show();
        this.edit();
    }
    PointLabel_Change()    { this.edit(); }
    DataLabel_Change()     { this.edit(); }
    DataX_Change()         { this.edit(); }
    DataY_Change()         { this.edit(); }
    DataZ_Change()         { this.edit(); }
    ChkJoined_Click()      { this.edit(); }
    FitX_Change()          { this.edit(); }
    FitY_Change()          { this.edit(); }
    FitZ_Change()          { this.edit(); }
    FitModel_Select()      { this.edit(); }
    ChkResiduals_Click()   { this.edit(); }
    PointX_Change()        { this.edit(); }
    PointY_Change()        { this.edit(); }
    PointZ_Change()        { this.edit(); }
    PathLabel_Change()     { this.edit(); }
    PathTFrom_Change()     { this.edit(); }
    PathTTo_Change()       { this.edit(); }
    InterA_Select()        { this.edit(); }
    InterB_Select()        { this.edit(); }
    InterName_Change()     { this.edit(); }
    InterOrient_Select()   { this.edit(); }
    FromX_Change()         { this.edit(); }
    FromY_Change()         { this.edit(); }
    FromZ_Change()         { this.edit(); }
    ToX_Change()           { this.edit(); }
    ToY_Change()           { this.edit(); }
    ToZ_Change()           { this.edit(); }
    ChkStart_Click()       { this.edit(); }
    ChkEnd_Click()         { this.edit(); }
    ChkCenter_Click()      { this.edit(); }
    ChkZmax_Click()        { this.edit(); }
    ChkZmin_Click()        { this.edit(); }
    ChkTNB_Click()         { this.edit(); }
    LevelsOf_Select()      { this.edit(); }
    LevelValues_Change()   { this.edit(); }
    GradX_Change()         { this.edit(); }
    GradY_Change()         { this.edit(); }
    ChkCritical_Click()    { this.edit(); }
    ChkGradientField_Click() { this.edit(); }
    ChkBoundary_Click()    { this.edit(); }
    TangentOf_Select()     { this.edit(); }
    TangentAt_Change()     { this.edit(); }
    TangentName_Change()   { this.edit(); }
    ChkTangentNormal_Click() { this.edit(); }

    /* The fields into the region; the view beside them.  The scene is the
     * next document pass's, so the cache decides whether it is new. */
    BtnOk_Click() {
        if (!this.region)
            return;
        const data = this.read();
        for (const entry of Dictionary.Entries(data))
            if (entry.Key !== "type")
                this.region[entry.Key] = entry.Value;
        const view = this.view();
        if (view)
            this.region.view = view;
        else
            delete this.region.view;
        if (this.onChanged)
            this.onChanged();
        this.Close();
    }

    BtnCancel_Click() {
        this.Close();
    }

    /* The preview's timer and a wait for the pass both end here. */
    Form_Close() {
        this.closed = true;
        this.pending = (this.pending || 0) + 1;
    }
}
