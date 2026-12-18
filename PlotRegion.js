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

    get Formula() { return this.data ? this.data.expression : ""; }

    Load(data) {
        /* Keep `this.data` null while the fields raise Change. */
        this.data = null;
        this.pan = null;
        this.pointerX = null;
        this.adjusting = false;
        this.loadCurves(data.expression || "", data.labels || "", data.lines || []);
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
        LegendPos.Index = ["top-left", "top-right", "bottom-left",
                           "bottom-right", "none"]
                          .indexOf(data.legend || "none");
        if (LegendPos.Index < 0)
            LegendPos.Index = 4;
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
        if (this.current())
            this.formula.SetFocus();
        else
            AddKind.SetFocus();
    }

    /* ------------------------------------------------------------- curves
     * A list of curves, as the 3D plot's objects are: the selected one's
     * formula (in the paper's 2D editor), its name in the legend and its
     * line below the list.  The region keeps the same two strings as ever
     * -- one formula per line and the names, comma separated, in the same
     * order -- so a curve with no formula is not written, and a comma in a
     * name is a space. */

    loadCurves(expression, labels, lines) {
        if (!this.formula) {
            this.formula = new MathField(
                { mathStyles: this.mathStyles, textStyles: this.textStyles },
                { onChange: () => this.editCurve() });
            FormulaHost.Add(this.formula.view);
        }
        const list = Plot.expressions(expression);
        const names = labels ? labels.split(",") : [];
        this.curves = list.map((formula, i) => {
            const look = lines[i] || {};
            const name = i < names.length ? names[i].trim() : "";
            return { formula: formula, name: name, named: name !== "",
                     style: Math.max(0, PlotRegion.styles.indexOf(look.style)),
                     width: look.width || 2,
                     color: Math.max(0, PlotRegion.colors.indexOf(look.color)),
                     problem: "" };
        });
        this.list(this.curves.length ? 0 : -1);
    }

    current() {
        const at = CurveList.Index;
        return this.curves && at >= 0 && at < this.curves.length ? this.curves[at] : null;
    }

    /* A curve's row: its legend name, or its formula, and a warning sign
     * when the formula cannot be read. */
    row(curve) {
        const text = curve.name.trim() || curve.formula.trim() ||
                     Locale.Text("Curve {0}", this.curves.indexOf(curve) + 1);
        return (curve.problem ? "⚠ " : "") + text;
    }

    /* Rebuild the list and select a curve (an index, -1 for none). */
    list(select) {
        this.adjusting = true;
        for (const curve of this.curves)
            curve.problem = Plot.lineProblem(curve.formula);
        CurveList.Items = this.curves.map((curve) => this.row(curve));
        CurveList.Index = select;
        this.adjusting = false;
        this.show();
    }

    /* Show the selected curve's fields, and only when there is one. */
    show() {
        const curve = this.current();
        const at = CurveList.Index;
        BtnRemoveCurve.Enabled = !!curve;
        BtnCurveUp.Enabled = !!curve && at > 0;
        BtnCurveDown.Enabled = !!curve && at < this.curves.length - 1;
        CurveFields.Visible = !!curve;
        const was = this.adjusting;
        this.adjusting = true;
        if (curve) {
            this.formula.Text = curve.formula;
            CurveName.Text = curve.name;
            CurveStyle.Index = curve.style;
            CurveWidth.Value = curve.width;
            CurveColor.Index = curve.color;
        }
        this.adjusting = was;
        this.showProblems();
    }

    /* the current curve's formula that cannot be read says why */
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
        curve.formula = this.formula.Text.split("\n").join(" ");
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
        curve.problem = Plot.lineProblem(curve.formula);
        const at = CurveList.Index;
        this.adjusting = true;
        CurveList.Items = this.curves.map((one) => this.row(one));
        CurveList.Index = at;
        this.adjusting = false;
        this.showProblems();
        this.changed();
    }

    CurveList_Select() {
        if (!this.adjusting)
            this.show();
    }
    CurveName_Change()   { this.editCurve(); }
    CurveStyle_Select()  { this.editCurve(); }
    CurveWidth_Change()  { this.editCurve(); }
    CurveColor_Select()  { this.editCurve(); }

    /* Add…: a curve of that kind, written as an example to change. */
    AddKind_Select() {
        if (this.adjusting)
            return;
        const formula = PlotRegion.templates[AddKind.Index];
        this.adjusting = true;
        AddKind.Index = 0;
        this.adjusting = false;
        if (!formula)
            return;
        this.curves.push({ formula: formula, name: "", named: false,
                           style: 0, width: 2, color: 0, problem: "" });
        if (this.curves.length === 2)
            this.legendOn();
        this.list(this.curves.length - 1);
        this.changed();
        Timer.After(0, () => this.formula.SetFocus());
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

    styleChanged() {
        if (!this.data)
            return;
        this.data.legend = ["top-left", "top-right", "bottom-left",
                            "bottom-right", "none"]
                           [LegendPos.Index || 0] || "none";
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

    changed() {
        if (!this.data || this.adjusting)
            return;
        const formulas = [], names = [], lines = [];
        for (const curve of this.curves) {
            const text = curve.formula.trim();
            if (!text)
                continue;
            formulas.push(text);
            names.push(curve.name.split(",").join(" ").trim());
            const line = {};
            if (curve.color > 0)
                line.color = PlotRegion.colors[curve.color];
            if (curve.style > 0)
                line.style = PlotRegion.styles[curve.style];
            if (curve.width !== 2)
                line.width = curve.width;
            lines.push(line);
        }
        while (lines.length && lines[lines.length - 1].color === undefined &&
               lines[lines.length - 1].style === undefined &&
               lines[lines.length - 1].width === undefined)
            lines.pop();
        if (lines.length)
            this.data.lines = lines;
        else
            delete this.data.lines;
        this.data.expression = formulas.join("\n");
        this.data.labels = names.some((name) => name) ? names.join(", ") : "";
        this.data.xlabel = XLabel.Text;
        this.data.ylabel = YLabel.Text;
        this.data.xmin = this.bound(Min.Text, "xminText");
        this.data.xmax = this.bound(Max.Text, "xmaxText");
        /* A range the plot cannot draw is a region error, so it reaches the
         * Problems panel; the canvas says the same where the curve would
         * be. */
        const problem = Plot.rangeError(this.data.xmin, this.data.xmax);
        if (problem)
            this.data.error = problem;
        else
            delete this.data.error;
        let note = problem || "";
        /* the y range only when both ends are numbers, lower first */
        const ylo = this.bound(YMin.Text, "yminText");
        const yhi = this.bound(YMax.Text, "ymaxText");
        if (YMin.Text.trim() && YMax.Text.trim() && Engine.finite(ylo) && Engine.finite(yhi) && yhi > ylo) {
            this.data.ymin = ylo;
            this.data.ymax = yhi;
        } else {
            delete this.data.ymin;
            delete this.data.ymax;
            delete this.data.yminText;
            delete this.data.ymaxText;
            /* one end alone, or a reversed pair, is not a range: say why the
             * graph still fits the curves */
            if (!note && (YMin.Text.trim() || YMax.Text.trim()))
                note = Locale.Text(
                    "The y range needs both ends, the lower first; until then it fits the curves.");
        }
        RangeNote.Text = note;
        RangeNote.Visible = note !== "";
        if (Equal.Active)
            this.data.equal = true;
        else
            delete this.data.equal;
        if (XPi.Active)
            this.data.xpi = true;
        else
            delete this.data.xpi;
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
        const list = Plot.expressions(this.data.expression || "");
        Plot.draw(p, width, height, this.engine,
                  this.data.expression || "", this.data.xmin, this.data.xmax,
                  this.pan ? 80 : 240, this.data.labels || "",
                  this.data.xlabel || this.data.xname || "x",
                  this.data.ylabel || (list[0] || ""),
                  Plot.regionOptions(this.data));
    }

    Canvas_MouseDown(x, y, button) {
        if (button !== 1 || !this.data)
            return;
        this.pan = { x: x, xmin: this.data.xmin, xmax: this.data.xmax };
    }

    Canvas_MouseMove(x, y) {
        this.pointerX = x;
        if (!this.pan || !this.data)
            return;
        const span = this.pan.xmax - this.pan.xmin;
        const width = Math.max(1, Canvas.Width - 58);
        const delta = (this.pan.x - x) * span / width;
        const range = Plot.panRange(this.pan.xmin, this.pan.xmax, delta);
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
        const span = this.data.xmax - this.data.xmin;
        if (!(span > 0))
            return false;
        const width = Math.max(1, Canvas.Width);
        const plotWidth = Math.max(1, width - 58);
        const at = this.pointerX === null ? width / 2 : this.pointerX;
        const t = Math.max(0, Math.min(1, (at - 46) / plotWidth));
        const center = this.data.xmin + span * t;
        const factor = dy > 0 ? 1.25 : 0.8;
        const range = Plot.zoomRange(this.data.xmin, this.data.xmax,
                                    center, factor);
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
/* What Add… writes for each kind, in the order of its items. */
PlotRegion.templates = [null, "sin(x)", "(cos(t), sin(t)), 0 <= t <= 2*pi",
                        "r = 1 + cos(θ), 0 <= θ <= 2*pi", "x^2 + y^2 = 4",
                        "x^2 + y^2 = C, C = 1, 2, 4", "x^2 + y^2 <= 4, y >= x",
                        "field (y, -x)"];
PlotRegion.colors = ["", "#3584e4", "#e5a50a", "#2ec27e", "#c64600",
                     "#813d9c", "#1a1a1a"];
