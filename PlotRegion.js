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
        const curve = this.curves[CurveTabs.Current] || this.curves[0];
        if (curve)
            curve.editor.SetFocus();
    }

    /* ------------------------------------------------------------- curves
     * One tab per curve: its formula and the name it has in the legend.
     * The region keeps the same two strings as ever -- one formula per line
     * and the names, comma separated, in the same order -- so a tab with no
     * formula is not written, and a comma in a name is a space. */

    loadCurves(expression, labels, lines) {
        if (!this.curves) {
            this.curves = [];
            const actions = new Panel();
            actions.Arrangement = "Horizontal";
            actions.Spacing = 2;
            const add = new Button();
            add.Text = "+";
            add.Style = "flat";
            add.Tooltip = Locale.Text("Add a curve");
            add.Focusable = false;
            add.On("Click", () => this.addCurve("", "", true));
            actions.Add(add);
            const del = new Button();
            del.Text = "×";
            del.Style = "flat";
            del.Tooltip = Locale.Text("Remove this curve");
            del.Focusable = false;
            del.On("Click", () => this.removeCurve());
            actions.Add(del);
            CurveTabs.SetAction(actions, "End");
        }
        while (this.curves.length) {
            this.curves.pop();
            CurveTabs.RemovePage(this.curves.length);
        }
        const list = Plot.expressions(expression);
        const names = labels ? labels.split(",") : [];
        for (let i = 0; i < list.length; i++)
            this.addCurve(list[i], i < names.length ? names[i].trim() : "",
                          false, lines[i] || {});
        if (!list.length)
            this.addCurve("", "", false);
        CurveTabs.Current = 0;
    }

    /* a curve whose formula cannot be read says so on its tab, and the
     * current one says why under the tabs */
    showProblems() {
        let shown = "";
        const current = this.curves[CurveTabs.Current];
        for (const curve of this.curves) {
            curve.problem = Plot.lineProblem(curve.editor.Text.split("\n").join(" "));
            curve.tab.Text = this.caption(curve);
            if (curve === current)
                shown = curve.problem;
        }
        CurveProblem.Text = shown;
        CurveProblem.Visible = shown !== "";
    }

    CurveTabs_Switch() { this.showProblems(); }

    caption(curve) {
        const named = curve.name.Text.trim();
        const text = named || curve.editor.Text.trim();
        const short = !text ? Locale.Text("Curve {0}",
                                          this.curves.indexOf(curve) + 1)
                    : text.length > 16 ? text.slice(0, 15) + "…" : text;
        return curve.problem ? "⚠ " + short : short;
    }

    addCurve(formula, name, select, look) {
        look = look || {};
        const page = new Panel();
        page.Arrangement = "Vertical";
        page.Spacing = 8;
        page.Margin = 10;
        page.HExpand = true;
        const editor = new TextEditor();
        editor.HExpand = true;
        editor.Height = 48;
        editor.Wrap = true;
        editor.Font = "Monospace 11";
        editor.Style = "frame";
        editor.AccessibleName = Locale.Text("Curve formula");
        editor.Tooltip = Locale.Text("e.g. sin(x), or (cos(t), sin(t)), or x^2 + y^2 = 1");
        editor.Text = formula;
        page.Add(editor);
        const row = new Panel();
        row.Arrangement = "Horizontal";
        row.Spacing = 8;
        row.HAlign = "Fill";
        const label = new Label();
        label.Text = Locale.Text("legend name");
        label.Style = "dim-label";
        label.VAlign = "Center";
        row.Add(label);
        const box = new TextBox();
        box.HExpand = true;
        box.Text = name;
        box.Placeholder = Locale.Text("optional; the formula by default");
        box.AccessibleName = Locale.Text("Curve legend name");
        row.Add(box);
        page.Add(row);
        /* the curve's own line: style, width and colour */
        const lineRow = new Panel();
        lineRow.Arrangement = "Horizontal";
        lineRow.Spacing = 8;
        lineRow.HAlign = "Fill";
        const styleLabel = new Label();
        styleLabel.Text = Locale.Text("line");
        styleLabel.Style = "dim-label";
        styleLabel.VAlign = "Center";
        styleLabel.Width = 76;
        lineRow.Add(styleLabel);
        const style = new ComboBox();
        style.Items = [Locale.Text("Solid"), Locale.Text("Dashed"),
                       Locale.Text("Dotted")];
        style.Index = Math.max(0, PlotRegion.styles.indexOf(look.style));
        style.Width = 110;
        style.AccessibleName = Locale.Text("Curve line style");
        lineRow.Add(style);
        const widthLabel = new Label();
        widthLabel.Text = Locale.Text("width");
        widthLabel.Style = "dim-label";
        widthLabel.VAlign = "Center";
        lineRow.Add(widthLabel);
        const width = new SpinBox();
        width.Min = 1;
        width.Max = 6;
        width.Value = look.width || 2;
        width.Width = 64;
        width.AccessibleName = Locale.Text("Curve line width");
        lineRow.Add(width);
        const colorLabel = new Label();
        colorLabel.Text = Locale.Text("color");
        colorLabel.Style = "dim-label";
        colorLabel.VAlign = "Center";
        lineRow.Add(colorLabel);
        const color = new ComboBox();
        color.Items = [Locale.Text("Automatic"), Locale.Text("Blue"),
                       Locale.Text("Orange"), Locale.Text("Green"),
                       Locale.Text("Red"), Locale.Text("Purple"),
                       Locale.Text("Black")];
        color.Index = Math.max(0, PlotRegion.colors.indexOf(look.color));
        color.HExpand = true;
        color.AccessibleName = Locale.Text("Curve line color");
        lineRow.Add(color);
        page.Add(lineRow);
        const tab = new Label();
        const curve = { page: page, editor: editor, name: box, tab: tab,
                        named: name.trim() !== "", problem: "",
                        style: style, width: width, color: color };
        this.curves.push(curve);
        tab.Text = this.caption(curve);
        CurveTabs.Append(page, tab);
        editor.On("Change", () => {
            this.changed();
            this.showProblems();
        });
        box.On("Change", () => {
            /* the first name a plot gets is worth showing: a legend that is
             * off turns on, once; the person can turn it off again */
            const has = box.Text.trim() !== "";
            if (has && !curve.named)
                this.legendOn();
            curve.named = has;
            tab.Text = this.caption(curve);
            this.changed();
        });
        style.On("Select", () => this.changed());
        width.On("Change", () => this.changed());
        color.On("Select", () => this.changed());
        if (select) {
            if (this.curves.length === 2)
                this.legendOn();
            CurveTabs.Current = this.curves.length - 1;
            editor.SetFocus();
            this.changed();
        }
    }

    /* A second curve, or the first name, is when a legend starts to matter:
     * if it is off it turns on in the top left, and only then. */
    legendOn() {
        if (!this.data || this.adjusting || LegendPos.Index !== 4)
            return;
        LegendPos.Index = 0;
        this.data.legend = "top-left";
    }

    removeCurve() {
        const index = CurveTabs.Current;
        if (index < 0 || index >= this.curves.length)
            return;
        if (this.curves.length === 1) {
            this.curves[0].editor.Text = "";
            this.curves[0].name.Text = "";
            return;
        }
        this.curves.splice(index, 1);
        CurveTabs.RemovePage(index);
        this.curves.forEach((curve) => curve.tab.Text = this.caption(curve));
        this.changed();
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
            const text = curve.editor.Text.split("\n").join(" ").trim();
            if (!text)
                continue;
            formulas.push(text);
            names.push(curve.name.Text.split(",").join(" ").trim());
            const line = {};
            if (curve.color.Index > 0)
                line.color = PlotRegion.colors[curve.color.Index];
            if (curve.style.Index > 0)
                line.style = PlotRegion.styles[curve.style.Index];
            if (curve.width.Value !== 2)
                line.width = curve.width.Value;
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
PlotRegion.colors = ["", "#3584e4", "#e5a50a", "#2ec27e", "#c64600",
                     "#813d9c", "#1a1a1a"];
