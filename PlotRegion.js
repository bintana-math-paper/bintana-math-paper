/*
 * PlotRegion -- an expression of x, a range, and a drawing.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 *
 * The canvas draws through the same library `Plot` the PDF uses.  A change to
 * any field asks the form to calculate again, which also redraws the canvas
 * with the current variables.  Dragging pans and the wheel zooms around the
 * pointer; the range fields are the document.  The expression field is one
 * expression per line (or semicolon), each drawn as its own curve, and the
 * comma-separated labels name the legend entries.
 */
"use strict";

class PlotRegion extends Component {

    get Formula() {
        return this.data ? (this.data.curves || []).map((c) => Plot.curveText(c)).join("\n") : "";
    }

    Load(data) {
        /* Keep `this.data` null while the fields raise Change. */
        this.data = null;
        this.pan = null;
        this.pointerX = null;
        this.adjusting = false;
        this.loadCurves(data.curves || []);
        XLabel.Text = data.xlabel || "";
        YLabel.Text = data.ylabel || "";
        /* a bound written as a formula comes back as written */
        Min.Text = data.xminText || String(data.xmin);
        Max.Text = data.xmaxText || String(data.xmax);
        YMin.Text = data.yminText ||
                    (Engine.finite(data.ymin) ? String(data.ymin) : "");
        YMax.Text = data.ymaxText ||
                    (Engine.finite(data.ymax) ? String(data.ymax) : "");
        Equal.Active = data.equal === true;
        XPi.Active = data.xpi === true;
        XAuto.Active = data.xauto === true;
        XLog.Active = data.xlog === true;
        YLog.Active = data.ylog === true;
        Equal.Enabled = data.xlog !== true && data.ylog !== true;
        Min.Enabled = Max.Enabled = data.xauto !== true;
        LegendPos.Index = ["top-left", "top-right", "bottom-left",
                           "bottom-right", "none"]
                          .indexOf(data.legend || "none");
        if (LegendPos.Index < 0)
            LegendPos.Index = 4;
        PaletteList.Index = Math.max(0, PlotRegion.palettes.indexOf(data.palette || ""));
        const variable = data.xname || "x";
        FromLabel.Text = Locale.Text("{0} range", variable);
        XLabel.Placeholder = Locale.Text(
            "optional, e.g. {0}",
            variable === "x" ? Locale.Text("time [s]") : variable);
        this.data = data;
        this.showProblems();
    }

    setEngine(engine) {
        this.engine = engine;
        Canvas.Redraw();
    }

    Redraw() {
        Canvas.Redraw();
    }

    SetFocusHere() {
        const curve = this.current();
        if (curve)
            this.firstField(curve).SetFocus();
        else
            AddKind.SetFocus();
    }

    /* ------------------------------------------------------------- curves
     * A list of curves, as the 3D plot's objects are: the selected one's
     * kind and that kind's fields, each formula in the paper's 2D editor
     * under one bar of tools, its name in the legend and its line.  The
     * region keeps each curve as its kind's pieces (`Plot.curveValue`). */

    /* A formula field of this dialog, under the shared bar. */
    mathField() {
        return new MathField({ mathStyles: this.mathStyles, textStyles: this.textStyles },
                             { tools: this.tools, onChange: () => this.editCurve(),
                               onEscape: () => {
                                   if (this.onEscape)
                                       this.onEscape();
                               } });
    }

    loadCurves(curves) {
        if (!this.fields) {
            this.tools = new MathTools();
            ToolsHost.Add(this.tools.bar);
            this.fields = {};
            const hosts = { func: FuncHost, paramX: ParamXHost, paramY: ParamYHost,
                            polarR: PolarRHost, implicit: ImplicitHost, family: FamilyHost,
                            fieldP: FieldPHost, fieldQ: FieldQHost };
            for (const entry of Dictionary.Entries(hosts)) {
                const field = this.mathField();
                this.fields[entry.Key] = field;
                entry.Value.Add(field.view);
            }
            this.conditionRows = [];
        }
        this.curves = curves.map((c) => PlotRegion.curveItem(c));
        this.list(this.curves.length ? 0 : -1);
    }

    /* A curve as the dialog edits it: every kind's pieces, so changing the
     * kind keeps what was written for the others. */
    static curveItem(c) {
        const two = (list) => [(list || [])[0] || "", (list || [])[1] || ""];
        const kind = c.kind === "function" && c.of === "y" ? "function-y" : c.kind || "function";
        const item = {
            shape: kind, f: c.f || "",
            x: c.kind === "parametric" ? c.x : "", y: c.kind === "parametric" ? c.y : "",
            variable: c.kind === "parametric" ? c.variable || "t" : "t",
            range: c.kind === "parametric" ? two(c.range) : ["0", "2*pi"],
            r: c.r || "", angle: c.kind === "polar" ? c.variable || "θ" : "θ",
            angles: c.kind === "polar" ? two(c.range) : ["0", "2*pi"],
            equation: c.equation || "", parameter: c.parameter || "C",
            values: (c.values || []).join(", "),
            conditions: (c.conditions || []).slice(),
            p: c.p || "", q: c.q || "",
            through: (c.through || []).map((q) => "(" + q.join(", ") + ")").join(", "),
            px: c.kind === "points" ? c.x : "", py: c.kind === "points" ? c.y : "",
            data: c.data || "", bins: c.kind === "histogram" && c.bins ? String(c.bins) : "",
            fx: c.kind === "fit" ? c.x : "", fy: c.kind === "fit" ? c.y : "",
            model: c.kind === "fit" ? c.model || "poly" : "poly",
            degree: c.kind === "fit" && c.degree !== undefined ? c.degree : 1,
            band: c.kind === "fit" ? c.band || "" : "",
            ex: c.kind === "errorbars" ? c.x : "", ey: c.kind === "errorbars" ? c.y : "",
            dy: c.dy || "", dx: c.dx || "",
            at: c.kind === "box" ? c.at || "" : "",
            labels: Array.isArray(c.labels) ? c.labels.slice() : [],
            hole: c.kind === "pie" && Number(c.hole) > 0
                  ? Math.round(Number(c.hole) * 100) : 0,
            horizontal: c.kind === "bar" && c.horizontal === true,
            joined: c.joined !== false,
            name: c.name || "", named: !!c.name,
            style: Math.max(0, PlotRegion.styles.indexOf(c.style)),
            width: c.width || 2,
            color: Math.max(0, PlotRegion.colors.indexOf(c.color)),
            problem: ""
        };
        return item;
    }

    /* A curve as the region keeps it: its kind's pieces and its look. */
    static curveData(item) {
        let out;
        switch (item.shape) {
        case "function-y":
            out = { kind: "function", f: item.f, of: "y" };
            break;
        case "parametric":
            out = { kind: "parametric", x: item.x, y: item.y, variable: item.variable,
                    range: item.range };
            break;
        case "polar":
            out = { kind: "polar", r: item.r, variable: item.angle, range: item.angles };
            break;
        case "implicit":
            out = { kind: "implicit", equation: item.equation };
            break;
        case "family":
            out = { kind: "family", equation: item.equation, parameter: item.parameter,
                    values: Scene3D.tuple(item.values) };
            break;
        case "region":
            out = { kind: "region", conditions: item.conditions };
            break;
        case "field":
            out = { kind: "field", p: item.p, q: item.q,
                    through: Scene3D.splitTop(item.through, (t, i) => t[i] === "," ? 1 : 0)
                             .map((one) => Scene3D.tuple(one)).filter((one) => one.length) };
            break;
        case "points":
            out = { kind: "points", x: item.px, y: item.py, joined: item.joined };
            break;
        case "histogram":
            out = { kind: "histogram", data: item.data, bins: item.bins };
            break;
        case "fit":
            out = { kind: "fit", x: item.fx, y: item.fy, model: item.model, degree: item.degree,
                    band: item.band };
            break;
        case "errorbars":
            out = { kind: "errorbars", x: item.ex, y: item.ey, dy: item.dy, dx: item.dx };
            break;
        case "box":
            out = { kind: "box", data: item.data, at: item.at };
            break;
        case "bar":
            out = { kind: "bar", data: item.data, labels: item.labels,
                    horizontal: item.horizontal === true };
            break;
        case "pie":
            out = { kind: "pie", data: item.data, labels: item.labels,
                    hole: Math.round(Number(item.hole) || 0) / 100 };
            break;
        default:
            out = { kind: "function", f: item.f };
        }
        out.name = item.name;
        if (item.style > 0)
            out.style = PlotRegion.styles[item.style];
        if (item.width !== 2)
            out.width = item.width;
        if (item.color > 0)
            out.color = PlotRegion.colors[item.color];
        return Plot.curveValue(out);
    }

    current() {
        const at = CurveList.Index;
        return this.curves && at >= 0 && at < this.curves.length ? this.curves[at] : null;
    }

    /* A curve's row: its legend name, or its formula, and a warning sign
     * when it cannot be read. */
    row(curve) {
        const data = PlotRegion.curveData(curve);
        const text = curve.name.trim() || (data ? Plot.curveText(data) : "") ||
                     Locale.Text("Curve {0}", this.curves.indexOf(curve) + 1);
        return (curve.problem ? "⚠ " : "") + text;
    }

    problemOf(curve) {
        const data = PlotRegion.curveData(curve);
        return data ? Plot.curveProblem(data) : "";
    }

    /* Rebuild the list and select a curve (an index, -1 for none). */
    list(select) {
        this.adjusting = true;
        for (const curve of this.curves)
            curve.problem = this.problemOf(curve);
        CurveList.Items = this.curves.map((curve) => this.row(curve));
        CurveList.Index = select;
        this.adjusting = false;
        this.show();
    }

    /* Show the selected curve's fields: those of its kind, and only when
     * there is one. */
    show() {
        const curve = this.current();
        const at = CurveList.Index;
        BtnRemoveCurve.Enabled = !!curve;
        BtnCurveUp.Enabled = !!curve && at > 0;
        BtnCurveDown.Enabled = !!curve && at < this.curves.length - 1;
        CurveFields.Visible = !!curve;
        const shape = curve ? curve.shape : "";
        const stat = shape === "histogram" || shape === "box";
        const chart = shape === "bar" || shape === "pie";
        const data = stat || chart || shape === "points" || shape === "fit" || shape === "errorbars";
        ToolsHost.Visible = !!curve && !data;
        FuncFields.Visible = shape === "function" || shape === "function-y";
        ParamFields.Visible = shape === "parametric";
        PolarFields.Visible = shape === "polar";
        ImplicitFields.Visible = shape === "implicit";
        FamilyFields.Visible = shape === "family";
        RegionFields.Visible = shape === "region";
        FieldFields.Visible = shape === "field";
        PointsFields.Visible = shape === "points";
        PointsJoined.Visible = shape === "points";
        StatFields.Visible = stat;
        FitFields.Visible = shape === "fit";
        ErrFields.Visible = shape === "errorbars";
        ChartFields.Visible = chart;
        LblChartHole.Visible = ChartHole.Visible = shape === "pie";
        ChartHorizontal.Visible = shape === "bar";
        KindsHint.Visible = !curve;
        const was = this.adjusting;
        this.adjusting = true;
        if (curve) {
            CurveKind.Index = Math.max(0, PlotRegion.kinds.indexOf(shape));
            LblFunc.Text = shape === "function-y" ? "x =" : "y =";
            this.fields.func.Text = curve.f;
            this.fields.paramX.Text = curve.x;
            this.fields.paramY.Text = curve.y;
            LblParamX.Text = "x(" + (curve.variable || "t") + ")";
            LblParamY.Text = "y(" + (curve.variable || "t") + ")";
            ParamVar.Text = curve.variable;
            ParamFrom.Text = curve.range[0];
            ParamTo.Text = curve.range[1];
            this.fields.polarR.Text = curve.r;
            LblPolarR.Text = "r(" + (curve.angle || "θ") + ")";
            PolarVar.Text = curve.angle;
            PolarFrom.Text = curve.angles[0];
            PolarTo.Text = curve.angles[1];
            this.fields.implicit.Text = curve.equation;
            this.fields.family.Text = curve.equation;
            FamilyParam.Text = curve.parameter;
            FamilyValues.Text = curve.values;
            this.showConditions(curve);
            this.fields.fieldP.Text = curve.p;
            this.fields.fieldQ.Text = curve.q;
            FieldThrough.Text = curve.through;
            PointsX.Text = curve.px;
            PointsY.Text = curve.py;
            PointsJoined.Active = curve.joined;
            StatData.Text = curve.data;
            LblStatExtra.Text = shape === "box" ? Locale.Text("At x") : Locale.Text("Bins");
            StatExtra.Placeholder = shape === "box" ? "1" : Locale.Text("automatic");
            StatExtra.Text = shape === "box" ? curve.at : curve.bins;
            FitX.Text = curve.fx;
            FitY.Text = curve.fy;
            FitModel.Index = Math.max(0, PlotRegion.models.indexOf(curve.model));
            FitDegree.Value = curve.degree;
            LblFitDegree.Visible = FitDegree.Visible = curve.model === "poly";
            FitBand.Index = Math.max(0, PlotRegion.bands.indexOf(curve.band));
            ErrX.Text = curve.ex;
            ErrY.Text = curve.ey;
            ErrDy.Text = curve.dy;
            ErrDx.Text = curve.dx;
            ChartData.Text = curve.data || "";
            ChartLabels.Text = (curve.labels || []).join(", ");
            ChartHole.Value = curve.hole || 0;
            ChartHorizontal.Active = curve.horizontal === true;
            CurveName.Text = curve.name;
            CurveStyle.Index = curve.style;
            CurveWidth.Value = curve.width;
            CurveColor.Index = curve.color;
            this.tools.use(this.firstField(curve));
        }
        this.adjusting = was;
        this.showProblems();
    }

    /* The field a curve of this kind is written in first. */
    firstField(curve) {
        switch (curve.shape) {
        case "parametric": return this.fields.paramX;
        case "polar": return this.fields.polarR;
        case "implicit": return this.fields.implicit;
        case "family": return this.fields.family;
        case "region": return this.conditionRows[0].field;
        case "field": return this.fields.fieldP;
        case "points": return PointsX;
        case "histogram": case "box": return StatData;
        case "fit": return FitX;
        case "errorbars": return ErrX;
        case "bar": case "pie": return ChartData;
        default: return this.fields.func;
        }
    }

    /* A region's inequalities, a row each with its 2D editor and a − to
     * take it away; an empty region shows one empty row to write in. */
    showConditions(curve) {
        const list = curve.conditions.length ? curve.conditions : [""];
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
            RegionRows.Add(row);
            this.conditionRows.push(entry);
        }
        while (this.conditionRows.length > list.length)
            this.conditionRows.pop().panel.Remove();
        list.forEach((text, i) => this.conditionRows[i].field.Text = text);
    }

    dropCondition(at) {
        const curve = this.current();
        if (!curve || at < 0)
            return;
        curve.conditions = this.conditionRows.map((row) => row.field.Text.trim());
        curve.conditions.splice(at, 1);
        this.show();
        this.editCurve();
    }

    BtnAddCondition_Click() {
        const curve = this.current();
        if (!curve)
            return;
        curve.conditions = this.conditionRows.map((row) => row.field.Text.trim());
        curve.conditions.push("");
        this.show();
        const last = this.conditionRows[this.conditionRows.length - 1];
        if (last)
            Timer.After(0, () => last.field.SetFocus());
    }

    /* the current curve that cannot be read says why */
    showProblems() {
        const curve = this.current();
        const shown = curve ? curve.problem : "";
        CurveProblem.Text = shown;
        CurveProblem.Visible = shown !== "";
    }

    /* The fields into the selected curve. */
    editCurve() {
        const curve = this.current();
        if (!curve || this.adjusting)
            return;
        curve.shape = PlotRegion.kinds[CurveKind.Index] || "function";
        curve.f = this.fields.func.Text.trim();
        curve.x = this.fields.paramX.Text.trim();
        curve.y = this.fields.paramY.Text.trim();
        curve.variable = ParamVar.Text.trim() || "t";
        curve.range = [ParamFrom.Text.trim(), ParamTo.Text.trim()];
        curve.r = this.fields.polarR.Text.trim();
        curve.angle = PolarVar.Text.trim() || "θ";
        curve.angles = [PolarFrom.Text.trim(), PolarTo.Text.trim()];
        curve.equation = (curve.shape === "family" ? this.fields.family : this.fields.implicit).Text.trim();
        curve.parameter = FamilyParam.Text.trim() || "C";
        curve.values = FamilyValues.Text;
        curve.conditions = this.conditionRows.map((row) => row.field.Text.trim());
        curve.p = this.fields.fieldP.Text.trim();
        curve.q = this.fields.fieldQ.Text.trim();
        curve.through = FieldThrough.Text;
        curve.px = PointsX.Text.trim();
        curve.py = PointsY.Text.trim();
        curve.joined = PointsJoined.Active === true;
        if (curve.shape === "bar" || curve.shape === "pie") {
            curve.data = ChartData.Text.trim();
            curve.labels = PlotRegion.parseLabels(ChartLabels.Text);
            curve.hole = Math.round(Number(ChartHole.Value) || 0);
            curve.horizontal = ChartHorizontal.Active === true;
        } else {
            curve.data = StatData.Text.trim();
        }
        curve.fx = FitX.Text.trim();
        curve.fy = FitY.Text.trim();
        curve.model = PlotRegion.models[FitModel.Index] || "poly";
        curve.degree = Math.round(FitDegree.Value);
        curve.band = PlotRegion.bands[FitBand.Index] || "";
        LblFitDegree.Visible = FitDegree.Visible = curve.shape === "fit" && curve.model === "poly";
        curve.ex = ErrX.Text.trim();
        curve.ey = ErrY.Text.trim();
        curve.dy = ErrDy.Text.trim();
        curve.dx = ErrDx.Text.trim();
        if (curve.shape === "box")
            curve.at = StatExtra.Text.trim();
        else if (curve.shape === "histogram")
            curve.bins = StatExtra.Text.trim();
        if (this.paste(curve))
            return;
        /* the first name a plot gets is worth showing: a legend that is
         * off turns on, once; the person can turn it off again */
        const name = CurveName.Text;
        const has = name.trim() !== "";
        if (has && !curve.named)
            this.legendOn();
        curve.named = has;
        curve.name = name;
        curve.style = CurveStyle.Index;
        curve.width = CurveWidth.Value;
        curve.color = CurveColor.Index;
        curve.problem = this.problemOf(curve);
        this.refreshRow();
        this.changed();
    }

    refreshRow() {
        const at = CurveList.Index;
        this.adjusting = true;
        CurveList.Items = this.curves.map((one) => this.row(one));
        CurveList.Index = at;
        this.adjusting = false;
        this.showProblems();
    }

    /* A whole line written as a function -- "(cos(t), sin(t)), 0 <= t <=
     * 2pi", "x^2 + y^2 <= 4, y >= x", "field (y, -x)" -- is split into its
     * kind's fields (`Plot.curvePieces`). */
    paste(curve) {
        if (curve.shape !== "function" || !new Regex(/[,<>=≤≥]|^field\b|^points\b/).IsMatch(curve.f))
            return false;
        let pieces = null;
        try {
            pieces = Plot.curvePieces(curve.f);
        } catch (error) {
            return false;
        }
        if (pieces.kind === "function" && pieces.of !== "y")
            return false;
        const look = { name: curve.name, named: curve.named, style: curve.style,
                       width: curve.width, color: curve.color };
        const fresh = PlotRegion.curveItem(pieces);
        for (const entry of Dictionary.Entries(fresh))
            curve[entry.Key] = entry.Value;
        for (const entry of Dictionary.Entries(look))
            curve[entry.Key] = entry.Value;
        curve.problem = this.problemOf(curve);
        this.show();
        this.refreshRow();
        this.changed();
        return true;
    }

    CurveList_Select() {
        if (!this.adjusting)
            this.show();
    }
    CurveKind_Select() {
        if (this.adjusting)
            return;
        this.editCurve();
        this.show();
    }
    CurveName_Change()   { this.editCurve(); }
    CurveStyle_Select()  { this.editCurve(); }
    CurveWidth_Change()  { this.editCurve(); }
    CurveColor_Select()  { this.editCurve(); }
    ParamVar_Change()    { this.editCurve(); }
    ParamFrom_Change()   { this.editCurve(); }
    ParamTo_Change()     { this.editCurve(); }
    PolarVar_Change()    { this.editCurve(); }
    PolarFrom_Change()   { this.editCurve(); }
    PolarTo_Change()     { this.editCurve(); }
    FamilyParam_Change() { this.editCurve(); }
    FamilyValues_Change() { this.editCurve(); }
    FieldThrough_Change() { this.editCurve(); }
    PointsX_Change()     { this.editCurve(); }
    PointsY_Change()     { this.editCurve(); }
    PointsJoined_Click() { this.editCurve(); }
    StatData_Change()    { this.editCurve(); }
    StatExtra_Change()   { this.editCurve(); }
    FitX_Change()        { this.editCurve(); }
    FitY_Change()        { this.editCurve(); }
    FitModel_Select()    { this.editCurve(); }
    FitDegree_Change()   { this.editCurve(); }
    FitBand_Select()     { this.editCurve(); }
    ErrX_Change()        { this.editCurve(); }
    ErrY_Change()        { this.editCurve(); }
    ErrDy_Change()       { this.editCurve(); }
    ErrDx_Change()       { this.editCurve(); }
    ChartData_Change()   { this.editCurve(); }
    ChartLabels_Change() { this.editCurve(); }
    ChartHole_Change()   { this.editCurve(); }
    ChartHorizontal_Click() { this.editCurve(); }

    /* Add…: a curve of that kind, written as an example to change. */
    AddKind_Select() {
        if (this.adjusting)
            return;
        const kind = PlotRegion.kinds[AddKind.Index - 1];
        this.adjusting = true;
        AddKind.Index = 0;
        this.adjusting = false;
        if (!kind)
            return;
        this.curves.push(PlotRegion.curveItem(PlotRegion.seeded(kind, this.curves)));
        if (this.curves.length === 2)
            this.legendOn();
        this.list(this.curves.length - 1);
        this.changed();
        const curve = this.current();
        Timer.After(0, () => this.firstField(curve).SetFocus());
    }

    /* Labels typed in the dialog, one comma-separated per value; a trailing
     * comma is not an empty label. */
    static parseLabels(text) {
        const out = String(text === undefined || text === null ? "" : text).split(",");
        for (let i = 0; i < out.length; i++)
            out[i] = out[i].trim();
        while (out.length && out[out.length - 1] === "")
            out.pop();
        return out;
    }

    /* A new curve of `kind`: the template, and for one that draws data the
     * vectors the plot already draws, so a fit or error bars added to a
     * table's points are of those points. */
    static seeded(kind, curves) {
        const out = JSON.parse(JSON.stringify(PlotRegion.templates[kind]));
        const shown = curves.map((c) => PlotRegion.curveData(c)).filter((c) => c);
        const pair = shown.find((c) => ["points", "fit", "errorbars"].indexOf(c.kind) >= 0 && c.x && c.y);
        const column = shown.find((c) => (c.kind === "histogram" || c.kind === "box") && c.data);
        if (["points", "fit", "errorbars"].indexOf(kind) >= 0 && pair) {
            out.x = pair.x;
            out.y = pair.y;
        } else if ((kind === "histogram" || kind === "box" ||
                    kind === "bar" || kind === "pie") && (pair || column)) {
            out.data = pair ? pair.y : column.data;
        }
        return out;
    }

    BtnRemoveCurve_Click() {
        const at = CurveList.Index;
        if (at < 0 || at >= this.curves.length)
            return;
        this.curves.splice(at, 1);
        this.list(Math.min(at, this.curves.length - 1));
        this.changed();
    }

    BtnCurveUp_Click()   { this.move(-1); }
    BtnCurveDown_Click() { this.move(1); }

    move(by) {
        const at = CurveList.Index, to = at + by;
        if (at < 0 || to < 0 || to >= this.curves.length)
            return;
        const curve = this.curves.splice(at, 1)[0];
        this.curves.splice(to, 0, curve);
        this.list(to);
        this.changed();
    }

    /* A second curve, or the first name, is when a legend starts to matter:
     * if it is off it turns on in the top left, and only then. */
    legendOn() {
        if (!this.data || this.adjusting || LegendPos.Index !== 4)
            return;
        LegendPos.Index = 0;
        this.data.legend = "top-left";
    }

    LegendPos_Select()   { this.styleChanged(); }
    PaletteList_Select() { this.styleChanged(); }

    styleChanged() {
        if (!this.data)
            return;
        this.data.legend = ["top-left", "top-right", "bottom-left",
                            "bottom-right", "none"]
                           [LegendPos.Index || 0] || "none";
        if (PaletteList.Index > 0)
            this.data.palette = PlotRegion.palettes[PaletteList.Index];
        else
            delete this.data.palette;
        Canvas.Redraw();
        if (this.onChange)
            this.onChange();
    }
    XLabel_Change()      { this.changed(); }
    YLabel_Change()      { this.changed(); }
    Min_Change()         { this.changed(); }
    Max_Change()         { this.changed(); }
    YMin_Change()        { this.changed(); }
    YMax_Change()        { this.changed(); }
    Equal_Click()        { this.changed(); }
    XPi_Click()          { this.changed(); }
    XAuto_Click()        { this.changed(); }
    XLog_Click()         { this.logToggled(); }
    YLog_Click()         { this.logToggled(); }

    logToggled() {
        if (!this.data || this.adjusting)
            return;
        if ((XLog.Active || YLog.Active) && Equal.Active)
            Equal.Active = false;
        this.changed();
    }

    changed() {
        if (!this.data || this.adjusting)
            return;
        this.data.curves = this.curves.map((curve) => PlotRegion.curveData(curve))
                                      .filter((c) => c);
        this.data.xlabel = XLabel.Text;
        this.data.ylabel = YLabel.Text;
        this.data.xmin = this.bound(Min.Text, "xminText");
        this.data.xmax = this.bound(Max.Text, "xmaxText");
        if (XLog.Active)
            this.data.xlog = true;
        else
            delete this.data.xlog;
        if (YLog.Active)
            this.data.ylog = true;
        else
            delete this.data.ylog;
        const logScale = this.data.xlog === true || this.data.ylog === true;
        Equal.Enabled = !logScale;
        if (logScale)
            Equal.Active = false;
        /* the y range only when both ends are numbers, lower first */
        const ylo = this.bound(YMin.Text, "yminText");
        const yhi = this.bound(YMax.Text, "ymaxText");
        let yGiven = false;
        if (YMin.Text.trim() && YMax.Text.trim() && Engine.finite(ylo) && Engine.finite(yhi) && yhi > ylo) {
            this.data.ymin = ylo;
            this.data.ymax = yhi;
        } else {
            yGiven = !!(YMin.Text.trim() || YMax.Text.trim());
            delete this.data.ymin;
            delete this.data.ymax;
            delete this.data.yminText;
            delete this.data.ymaxText;
        }
        if (Equal.Active)
            this.data.equal = true;
        else
            delete this.data.equal;
        if (XAuto.Active)
            this.data.xauto = true;
        else
            delete this.data.xauto;
        Min.Enabled = Max.Enabled = XAuto.Active !== true;
        if (XPi.Active)
            this.data.xpi = true;
        else
            delete this.data.xpi;
        /* A range or scale the plot cannot draw is a region error, so it
         * reaches the Problems panel; the canvas says the same where the
         * curve would be. */
        const problem = Plot.rangeError(this.data.xmin, this.data.xmax) ||
                        Plot.scaleError(Plot.regionOptions(this.data),
                                        this.data.xmin, this.data.xmax);
        if (problem)
            this.data.error = problem;
        else
            delete this.data.error;
        let note = problem || "";
        if (!note && yGiven)
            note = Locale.Text(
                "The y range needs both ends, the lower first; until then it fits the curves.");
        RangeNote.Text = note;
        RangeNote.Visible = note !== "";
        Canvas.Redraw();
        if (this.onChange)
            this.onChange();
    }

    /* A bound is a number or a formula (2*pi, pi/2, sqrt(3)).  The value
     * goes where the plot reads it; a formula is also kept as written, in
     * `key`, so the dialog shows what the person typed. */
    bound(text, key) {
        const value = Plot.bound(text);
        if (new Regex(/^\s*[-+−]?(?:[0-9]+[.,]?[0-9]*|[.,][0-9]+)\s*$/)
                .IsMatch(text))
            delete this.data[key];
        else if (Engine.finite(value))
            this.data[key] = text.trim();
        else
            delete this.data[key];
        return value;
    }

    rangeText(value) {
        return String(Number(value.toPrecision(10)));
    }

    setRange(xmin, xmax) {
        if (!Engine.finite(xmin) || !Engine.finite(xmax) || xmin >= xmax)
            return;
        /* a pan or a zoom makes the range the person's own again */
        if (this.data && this.data.xauto) {
            delete this.data.xauto;
            XAuto.Active = false;
            Min.Enabled = Max.Enabled = true;
        }
        this.adjusting = true;
        Min.Text = this.rangeText(xmin);
        Max.Text = this.rangeText(xmax);
        this.adjusting = false;
        if (!this.data)
            return;
        this.data.xmin = xmin;
        this.data.xmax = xmax;
        delete this.data.xminText;
        delete this.data.xmaxText;
        Canvas.Redraw();
        if (this.onChange)
            this.onChange();
    }

    Canvas_Draw(p, width, height) {
        if (!this.engine) {
            p.Text("No calculation engine", 12, 20);
            return;
        }
        Plot.draw(p, width, height, this.engine, this.data.curves || [],
                  this.data.xmin, this.data.xmax, this.pan ? 80 : 240,
                  this.data.xlabel || this.data.xname || "x", this.data.ylabel || "",
                  Plot.regionOptions(this.data));
    }

    /* The x range shown: the data's when it is automatic. */
    shownRange() {
        const range = this.data.xauto
                    ? Plane.dataXRange(this.data.curves || [], this.engine,
                                       this.data.xlog === true)
                    : null;
        return range ? { xmin: range[0], xmax: range[1] } : { xmin: this.data.xmin, xmax: this.data.xmax };
    }

    Canvas_MouseDown(x, y, button) {
        if (button !== 1 || !this.data)
            return;
        const shown = this.shownRange();
        const log = this.data.xlog === true && shown.xmin > 0 && shown.xmax > 0;
        this.pan = { x: x, xmin: shown.xmin, xmax: shown.xmax, log: log };
    }

    Canvas_MouseMove(x, y) {
        this.pointerX = x;
        if (!this.pan || !this.data)
            return;
        const span = this.pan.log
                   ? Math.log10(this.pan.xmax) - Math.log10(this.pan.xmin)
                   : this.pan.xmax - this.pan.xmin;
        const width = Math.max(1, Canvas.Width - 58);
        const delta = (this.pan.x - x) * span / width;
        const range = Plot.panRange(this.pan.xmin, this.pan.xmax, delta, this.pan.log);
        this.setRange(range.xmin, range.xmax);
    }

    Canvas_MouseUp() {
        if (!this.pan)
            return;
        this.pan = null;
        Canvas.Redraw();
    }

    Canvas_MouseCancel() {
        this.pan = null;
        Canvas.Redraw();
    }

    Canvas_MouseWheel(dx, dy, touch) {
        if (!this.data)
            return false;
        const shown = this.shownRange();
        const xlog = this.data.xlog === true;
        if (xlog && !(shown.xmin > 0 && shown.xmax > 0))
            return false;
        const span = xlog ? Math.log10(shown.xmax) - Math.log10(shown.xmin)
                          : shown.xmax - shown.xmin;
        if (!(span > 0))
            return false;
        const width = Math.max(1, Canvas.Width);
        const plotWidth = Math.max(1, width - 58);
        const at = this.pointerX === null ? width / 2 : this.pointerX;
        const t = Math.max(0, Math.min(1, (at - 46) / plotWidth));
        const center = xlog ? Math.pow(10, Math.log10(shown.xmin) + span * t)
                            : shown.xmin + span * t;
        const factor = dy > 0 ? 1.25 : 0.8;
        const range = Plot.zoomRange(shown.xmin, shown.xmax, center, factor, xlog);
        this.setRange(range.xmin, range.xmax);
        return true;
    }

    Pick_Click() {
        if (this.onPick)
            this.onPick(this, Pick.Active);
    }

    BtnCopyRegion_Click() {
        if (this.onCopyRegion)
            this.onCopyRegion(this);
    }

    BtnDuplicate_Click() {
        if (this.onDuplicate)
            this.onDuplicate(this);
    }

    BtnRemove_Click() {
        if (this.onRemove)
            this.onRemove(this);
    }
}

/* the line choices of a curve, by combo index (colour 0 is automatic) */
PlotRegion.styles = ["solid", "dashed", "dotted"];
/* the plot's colours, by the Colors list's index */
PlotRegion.palettes = ["", "warm", "cool", "mono"];
/* The kinds of the Kind and Add… lists, in their order. */
PlotRegion.kinds = ["function", "function-y", "parametric", "polar", "implicit",
                    "family", "region", "field", "points", "histogram", "box", "fit", "errorbars",
                    "bar", "pie"];
/* a fit's models and bands, by their lists' index */
PlotRegion.models = ["poly", "exp", "power", "logistic"];
PlotRegion.bands = ["", "confidence", "prediction", "both"];
/* What Add… writes for each kind: an example to change. */
PlotRegion.templates = {
    "function": { kind: "function", f: "sin(x)" },
    "function-y": { kind: "function", f: "y^2 - 1", of: "y" },
    "parametric": { kind: "parametric", x: "cos(t)", y: "sin(t)", variable: "t",
                    range: ["0", "2*pi"] },
    "polar": { kind: "polar", r: "1 + cos(θ)", variable: "θ", range: ["0", "2*pi"] },
    "implicit": { kind: "implicit", equation: "x^2 + y^2 = 4" },
    "family": { kind: "family", equation: "x^2 + y^2 = C", parameter: "C",
                values: ["1", "2", "4"] },
    "region": { kind: "region", conditions: ["x^2 + y^2 <= 4", "y >= x"] },
    "field": { kind: "field", p: "y", q: "-x", through: [["1", "0"]] },
    "points": { kind: "points", x: "x", y: "y" },
    "histogram": { kind: "histogram", data: "y" },
    "box": { kind: "box", data: "y" },
    "fit": { kind: "fit", x: "x", y: "y", model: "poly", degree: 1, band: "confidence" },
    "errorbars": { kind: "errorbars", x: "x", y: "y", dy: "0.1" },
    "bar": { kind: "bar", data: "y", labels: [] },
    "pie": { kind: "pie", data: "y", labels: [], hole: 0 }
};
PlotRegion.colors = ["", "#3584e4", "#e5a50a", "#2ec27e", "#c64600",
                     "#813d9c", "#1a1a1a"];
