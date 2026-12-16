/*
 * Plot3DForm -- a 3D plot's settings, with a preview that turns.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 *
 * The fields are the region's persisted shape (`Document.plot3dValue`): up
 * to three surfaces, the curve they meet in, the range, the references, the
 * level curves of one surface (with a gradient and its critical points) and
 * the side panel.  The preview builds a scene from the fields as they stand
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

    static edit(region, onChanged) {
        const dlg = new Plot3DForm();
        dlg.region = region;
        dlg.onChanged = onChanged;
        dlg.Modal = true;
        dlg.pending = 0;
        dlg.closed = false;
        dlg.loading = true;
        dlg.fill(region);
        dlg.loading = false;
        dlg.Show();
        dlg.Eq1.SetFocus();
        dlg.preview();
        return dlg;
    }

    fill(region) {
        this.TxtTitle.Text = region.title || "";
        const surfaces = region.surfaces || [];
        for (let i = 0; i < 3; i++) {
            const s = surfaces[i] || {};
            this["Eq" + (i + 1)].Text = MathSyntax.toDisplay(s.equation || "") +
                (s.g ? " ; G = " + MathSyntax.toDisplay(s.g) : "");
            this["Name" + (i + 1)].Text = s.label || "";
            this["Dom" + (i + 1)].Index = Math.max(0, ["rect", "disc", "implicit"].indexOf(s.domain));
            this["See" + (i + 1)].Active = s.translucent === true;
            this["Normal" + (i + 1)].Index = s.normal === "n" ? 1 : s.normal === "-n" ? 2 : 0;
        }
        const c = region.curve;
        this.ChkCurve.Active = !!c;
        this.CurveA.Index = c ? Math.min(2, c.of[0]) : 0;
        this.CurveB.Index = c ? Math.min(2, c.of[1]) : 1;
        this.CurveName.Text = c ? c.name : "C";
        this.Orientation.Index = c && c.orientation === "cw" ? 1 : 0;
        this.CurveFrom.Text = MathSyntax.toDisplay(c ? c.from || "" : "");
        this.CurveTo.Text = MathSyntax.toDisplay(c ? c.to || "" : "");
        const r = region.range;
        this.XMin.Text = MathSyntax.toDisplay(String(r.x[0]));
        this.XMax.Text = MathSyntax.toDisplay(String(r.x[1]));
        this.YMin.Text = MathSyntax.toDisplay(String(r.y[0]));
        this.YMax.Text = MathSyntax.toDisplay(String(r.y[1]));
        this.ZMin.Text = MathSyntax.toDisplay(String(r.z[0]));
        this.ZMax.Text = MathSyntax.toDisplay(String(r.z[1]));
        const refs = region.references;
        this.ChkAxes.Active = refs.axes !== false;
        this.ChkProjection.Active = refs.projection !== false;
        this.ChkExtrema.Active = refs.extrema === true;
        this.Planes.Index = Math.max(0, ["full", "positive", "none"].indexOf(refs.planes));
        const marks = refs.curvePoints || [];
        this.ChkStart.Active = marks.indexOf("start") >= 0;
        this.ChkEnd.Active = marks.indexOf("end") >= 0;
        this.ChkCenter.Active = marks.indexOf("center") >= 0;
        this.ChkTNB.Active = !!(region.references && region.references.tnb);
        this.ChkZmax.Active = marks.indexOf("zmax") >= 0;
        this.ChkZmin.Active = marks.indexOf("zmin") >= 0;
        this.SidePanel.Index = Math.max(0, ["projection", "cut-y0", "levels", "none"].indexOf(region.panel));
        const l = region.levels;
        this.ChkLevels.Active = !!l;
        this.LevelsOf.Index = l ? Math.min(2, l.of) : 0;
        this.LevelValues.Text = MathSyntax.toDisplay(l ? l.values : "");
        this.GradientAt.Text = MathSyntax.toDisplay(l ? l.gradient : "");
        this.ChkCritical.Active = l ? l.critical : true;
        this.ChkGradientField.Active = l ? l.gradientField === true : false;
        this.ChkBoundary.Active = l ? l.boundary === true : false;
        const tangent = region.tangent;
        this.ChkTangent.Active = !!tangent;
        this.TangentOf.Index = tangent ? Math.max(0, Math.min(2, Number(tangent.of) || 0)) : 0;
        this.TangentAt.Text = MathSyntax.toDisplay(tangent ? tangent.at : "");
        this.ChkTangentNormal.Active = tangent ? tangent.normal === true : false;
        this.PointsText.Text = (region.points || []).concat(region.paths || [])
            .map((q) => q.label + ": " + MathSyntax.toDisplay(q.at)).join("\n");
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
    }

    /* The fields as a region's persisted shape, normalised. */
    read() {
        const surfaces = [];
        for (let i = 1; i <= 3; i++) {
            const text = String(this["Eq" + i].Text || "");
            /* Only an explicit "; G =" introduces the parametric equation:
             * a cases block's semicolons are part of the equation. */
            const bar = text.indexOf("; G =");
            surfaces.push({
                equation: MathSyntax.toCanonical(
                    bar >= 0 ? text.slice(0, bar) : text).trim(),
                g: bar >= 0 ? MathSyntax.toCanonical(text.slice(bar + 5)).trim() : "",
                label: this["Name" + i].Text,
                domain: ["rect", "disc", "implicit"][this["Dom" + i].Index] || "rect",
                translucent: this["See" + i].Active,
                normal: ["", "n", "-n"][this["Normal" + i].Index] || ""
            });
        }
        /* a line whose value is a vector with its range is a curve X = g(t) */
        const points = [], paths = [];
        const isCurve = (at) => {
            try {
                return Scene3D.vectorAndRanges(at) !== null;
            } catch (error) {
                return true;
            }
        };
        for (const line of String(this.PointsText.Text || "").split("\n")) {
            const colon = line.indexOf(":");
            if (colon < 0) {
                const at = MathSyntax.toCanonical(line).trim();
                if (at)
                    (isCurve(at) ? paths : points).push({ label: isCurve(at) ? "C" : "P",
                                                          at: at });
                continue;
            }
            const at = MathSyntax.toCanonical(line.slice(colon + 1)).trim();
            if (isCurve(at))
                paths.push({ label: line.slice(0, colon).trim() || "C", at: at });
            else
                points.push({ label: line.slice(0, colon).trim() || "P", at: at });
        }
        const marks = [];
        if (this.ChkStart.Active) marks.push("start");
        if (this.ChkEnd.Active) marks.push("end");
        if (this.ChkCenter.Active) marks.push("center");
        if (this.ChkZmax.Active) marks.push("zmax");
        if (this.ChkZmin.Active) marks.push("zmin");
        return Document.plot3dValue({
            type: "plot3d",
            title: this.TxtTitle.Text,
            surfaces: surfaces,
            curve: this.ChkCurve.Active
                 ? { of: [this.CurveA.Index, this.CurveB.Index],
                     name: this.CurveName.Text,
                     orientation: this.Orientation.Index === 1 ? "cw" : "ccw",
                     from: MathSyntax.toCanonical(this.CurveFrom.Text).trim(),
                     to: MathSyntax.toCanonical(this.CurveTo.Text).trim() }
                 : null,
            range: {
                x: [Number(MathSyntax.toCanonical(this.XMin.Text)),
                    Number(MathSyntax.toCanonical(this.XMax.Text))],
                y: [Number(MathSyntax.toCanonical(this.YMin.Text)),
                    Number(MathSyntax.toCanonical(this.YMax.Text))],
                z: [Number(MathSyntax.toCanonical(this.ZMin.Text)),
                    Number(MathSyntax.toCanonical(this.ZMax.Text))]
            },
            points: points,
            paths: paths,
            references: { axes: this.ChkAxes.Active, projection: this.ChkProjection.Active,
                          extrema: this.ChkExtrema.Active,
                          planes: ["full", "positive", "none"][this.Planes.Index] || "full",
                          curvePoints: marks, tnb: this.ChkTNB.Active },
            levels: this.ChkLevels.Active
                  ? { of: this.LevelsOf.Index,
                      values: MathSyntax.toCanonical(this.LevelValues.Text).trim(),
                      gradient: MathSyntax.toCanonical(this.GradientAt.Text).trim(),
                      critical: this.ChkCritical.Active,
                      gradientField: this.ChkGradientField.Active,
                      boundary: this.ChkBoundary.Active }
                  : null,
            tangent: this.ChkTangent.Active
                   ? { of: this.TangentOf.Index,
                       at: MathSyntax.toCanonical(this.TangentAt.Text).trim(),
                       normal: this.ChkTangentNormal.Active === true }
                   : null,
            panel: ["projection", "cut-y0", "levels", "none"][this.SidePanel.Index] || "projection"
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
        this.LblDepth.Text = "Depth";
        this.DepthScale.Tooltip =
            "How much of the depth's length is drawn: 50 % is the book's caballera, 100 % the cavalier";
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
            this.PreviewStatus.Text = "Waiting for the paper's calculation to finish…";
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
        const ranges = data.range;
        let status = data.surfaces.length + " surface" + (data.surfaces.length === 1 ? "" : "s");
        if (data.scene && data.scene.curve)
            status += ", a " + (data.scene.curve.closed ? "closed" : "open") + " curve";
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
            Plot3D.drawRegion(p, width, height, this.data, { draft: !!this.drag });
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
    Eq1_Change()           { this.changed(); }
    Eq2_Change()           { this.changed(); }
    Eq3_Change()           { this.changed(); }
    Name1_Change()         { this.changed(); }
    Name2_Change()         { this.changed(); }
    Name3_Change()         { this.changed(); }
    Dom1_Select()          { this.changed(); }
    Dom2_Select()          { this.changed(); }
    Dom3_Select()          { this.changed(); }
    ChkCurve_Click()       { this.changed(); }
    CurveA_Select()        { this.changed(); }
    CurveB_Select()        { this.changed(); }
    CurveName_Change()     { this.changed(); }
    Orientation_Select()   { this.changed(); }
    CurveFrom_Change()     { this.changed(); }
    CurveTo_Change()       { this.changed(); }
    XMin_Change()          { this.changed(); }
    XMax_Change()          { this.changed(); }
    YMin_Change()          { this.changed(); }
    YMax_Change()          { this.changed(); }
    ZMin_Change()          { this.changed(); }
    ZMax_Change()          { this.changed(); }
    ChkAxes_Click()        { this.changed(); }
    ChkProjection_Click()  { this.changed(); }
    ChkExtrema_Click()     { this.changed(); }
    Normal1_Select()       { this.changed(); }
    Normal2_Select()       { this.changed(); }
    Normal3_Select()       { this.changed(); }
    See1_Click()           { this.changed(); }
    See2_Click()           { this.changed(); }
    See3_Click()           { this.changed(); }
    Planes_Select()        { this.changed(); }
    ChkStart_Click()       { this.changed(); }
    ChkEnd_Click()         { this.changed(); }
    ChkCenter_Click()      { this.changed(); }
    ChkTNB_Click()         { this.changed(); }
    ChkZmax_Click()        { this.changed(); }
    ChkZmin_Click()        { this.changed(); }
    SidePanel_Select()     { this.changed(); }
    ChkLevels_Click()      { this.changed(); }
    LevelsOf_Select()      { this.changed(); }
    LevelValues_Change()   { this.changed(); }
    GradientAt_Change()    { this.changed(); }
    ChkCritical_Click()    { this.changed(); }
    ChkGradientField_Click() { this.changed(); }
    ChkBoundary_Click()    { this.changed(); }
    ChkTangent_Click()     { this.changed(); }
    TangentOf_Select()     { this.changed(); }
    TangentAt_Change()     { this.changed(); }
    ChkTangentNormal_Click() { this.changed(); }
    PointsText_Change()    { this.changed(); }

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
