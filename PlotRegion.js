/*
 * PlotRegion -- an expression of x, a range, and a drawing.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 *
 * The canvas draws through the same library `Plot` the PDF uses.  A change to
 * any field asks the form to calculate again, which also redraws the canvas
 * with the current variables.
 */
"use strict";

class PlotRegion extends Component {

    get Formula() { return Expression.Text; }
    set Formula(value) { Expression.Text = String(value); }

    Load(data) {
        /* Keep `this.data` null while the fields raise Change. */
        this.data = null;
        Expression.Text = data.expression || "";
        Min.Text = String(data.xmin);
        Max.Text = String(data.xmax);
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
    Min_Change()         { this.changed(); }
    Max_Change()         { this.changed(); }

    changed() {
        if (!this.data)
            return;
        this.data.expression = Expression.Text;
        this.data.xmin = Number(Min.Text);
        this.data.xmax = Number(Max.Text);
        Canvas.Redraw();
        if (this.onChange)
            this.onChange();
    }

    Canvas_Draw(p, width, height) {
        if (!this.engine) {
            p.Text("No calculation engine", 12, 20);
            return;
        }
        Plot.draw(p, width, height, this.engine,
                  this.data.expression || "", this.data.xmin, this.data.xmax);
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
