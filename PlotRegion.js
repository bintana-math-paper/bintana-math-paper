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

    get Formula() { return Expression.Text; }
    set Formula(value) { Expression.Text = String(value); }

    Load(data) {
        /* Keep `this.data` null while the fields raise Change. */
        this.data = null;
        this.pan = null;
        this.pointerX = null;
        this.adjusting = false;
        Expression.Text = data.expression || "";
        Labels.Text = data.labels || "";
        XLabel.Text = data.xlabel || "";
        YLabel.Text = data.ylabel || "";
        Min.Text = String(data.xmin);
        Max.Text = String(data.xmax);
        YMin.Text = Engine.finite(data.ymin) ? String(data.ymin) : "";
        YMax.Text = Engine.finite(data.ymax) ? String(data.ymax) : "";
        Equal.Active = data.equal === true;
        LineStyle.Index = ["solid", "dashed", "dotted"]
                          .indexOf(data.style || "solid");
        if (LineStyle.Index < 0)
            LineStyle.Index = 0;
        LineWidth.Value = data.lineWidth || 2;
        const color = ["#3584e4", "#e5a50a", "#2ec27e",
                       "#c64600", "#813d9c", "#1a1a1a"]
                      .indexOf(data.color);
        LineColor.Index = color >= 0 ? color : 0;
        LegendPos.Index = ["top-left", "top-right", "bottom-left",
                           "bottom-right", "none"]
                          .indexOf(data.legend || "none");
        if (LegendPos.Index < 0)
            LegendPos.Index = 4;
        this.data = data;
    }

    setEngine(engine) {
        this.engine = engine;
        Canvas.Redraw();
    }

    Redraw() {
        Canvas.Redraw();
    }

    SetFocusHere() {
        Expression.SetFocus();
    }

    Expression_Change()  { this.changed(); }
    LineStyle_Select()   { this.styleChanged(); }
    LineWidth_Change()   { this.styleChanged(); }
    LineColor_Select()   { this.styleChanged(); }
    LegendPos_Select()   { this.styleChanged(); }

    styleChanged() {
        if (!this.data)
            return;
        this.data.style = ["solid", "dashed", "dotted"]
                          [LineStyle.Index || 0] || "solid";
        this.data.lineWidth = LineWidth.Value;
        this.data.color = ["#3584e4", "#e5a50a", "#2ec27e",
                           "#c64600", "#813d9c", "#1a1a1a"]
                          [LineColor.Index || 0] || "";
        this.data.legend = ["top-left", "top-right", "bottom-left",
                            "bottom-right", "none"]
                           [LegendPos.Index || 0] || "none";
        Canvas.Redraw();
        if (this.onChange)
            this.onChange();
    }
    Labels_Change()      { this.changed(); }
    XLabel_Change()      { this.changed(); }
    YLabel_Change()      { this.changed(); }
    Min_Change()         { this.changed(); }
    Max_Change()         { this.changed(); }
    YMin_Change()        { this.changed(); }
    YMax_Change()        { this.changed(); }
    Equal_Click()        { this.changed(); }

    changed() {
        if (!this.data || this.adjusting)
            return;
        this.data.expression = Expression.Text;
        this.data.labels = Labels.Text;
        this.data.xlabel = XLabel.Text;
        this.data.ylabel = YLabel.Text;
        this.data.xmin = Number(Min.Text);
        this.data.xmax = Number(Max.Text);
        /* A range the plot cannot draw is a region error, so it reaches the
         * Problems panel; the canvas says the same where the curve would
         * be. */
        const problem = Plot.rangeError(this.data.xmin, this.data.xmax);
        if (problem)
            this.data.error = problem;
        else
            delete this.data.error;
        /* the y range only when both ends are numbers, lower first */
        const ylo = Number(YMin.Text), yhi = Number(YMax.Text);
        if (YMin.Text.trim() && YMax.Text.trim() && Engine.finite(ylo) && Engine.finite(yhi) && yhi > ylo) {
            this.data.ymin = ylo;
            this.data.ymax = yhi;
        } else {
            delete this.data.ymin;
            delete this.data.ymax;
        }
        if (Equal.Active)
            this.data.equal = true;
        else
            delete this.data.equal;
        Canvas.Redraw();
        if (this.onChange)
            this.onChange();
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
