/*
 * OdeRegion -- an initial-value problem y' = f(x,y), solved with RK4 or an
 * adaptive Dormand-Prince method when a tolerance is given.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 *
 * The right-hand side is compiled with x and y as quantities
 * (`OdeSolver.compiledOde`), or evaluated with them substituted
 * (`Engine.calculator`), so it can use the paper's scalar definitions and
 * units.  The
 * stiff switch uses implicit Euler at fixed steps, or adaptive implicit
 * trapezoidal steps with a tolerance.  DAE uses full index-1 equations and
 * backward Euler, fixed or adaptive by tolerance.  Record events add a line under the result and
 * let the integration continue.
 */
"use strict";

class OdeRegion extends Component {

    Load(data) {
        /* The fields raise Change as they are set; `this.data` stays null
         * until they hold the loaded values, or changed() writes the form's
         * defaults back over the document. */
        this.data = null;
        Expression.Text = MathSyntax.toDisplay(data.expression || "");
        X0.Text = MathSyntax.toDisplay(String(data.x0 === undefined ? 0 : data.x0));
        Y0.Text = MathSyntax.toDisplay(String(data.y0 === undefined ? 1 : data.y0));
        X1.Text = MathSyntax.toDisplay(String(data.x1 === undefined ? 2 : data.x1));
        Steps.Text = String(data.steps === undefined ? 40 : data.steps);
        Tolerance.Text = MathSyntax.toDisplay(data.tolerance || "");
        Event.Text = MathSyntax.toDisplay(data.event || "");
        Stiff.Active = data.stiff === true;
        /* the box says what it chooses: a bare "1" beside "stiff" did not */
        OrderBox.Items = ["y′", "y″", "y‴", "y⁽⁴⁾", "y⁽⁵⁾", "y⁽⁶⁾"];
        OrderBox.Index = Math.max(0, Math.min(5, (data.order || 1) - 1));
        Dae.Active = data.dae === true;
        Reduce.Items = ["None", "Once", "Twice"];
        Reduce.Index = data.reduce === "twice" ? 2
                     : (data.reduce === true || data.reduce === "once") ? 1 : 0;
        DY0.Text = MathSyntax.toDisplay(data.dy0 || "");
        this.updateMode();
        Result.Text = "";
        Records.Text = "";
        Records.Visible = false;
        this.data = data;
        Curve.Redraw();
    }

    Present(data) {
        let text = data.error ? "Error: " + data.error : (data.result || "");
        if (data.initialNote)
            text += (text ? "\n" : "") + data.initialNote;
        Result.Text = text;
        const records = data.records || [];
        Records.Text = records.join("\n");
        Records.Visible = records.length > 0;
        Curve.Redraw();
    }

    SetFocusHere() {
        Expression.SetFocus();
    }

    Expression_Change() { this.changed(); }
    X0_Change()         { this.changed(); }
    Y0_Change()         { this.changed(); }
    X1_Change()         { this.changed(); }
    Steps_Change()      { this.changed(); }
    Tolerance_Change()  { this.changed(); }
    Event_Change()      { this.changed(); }
    Stiff_Click()       { this.changed(); }
    OrderBox_Select()   { this.updateMode(); this.changed(); }
    Dae_Click()         { this.updateMode(); this.changed(); }
    Reduce_Select()     { this.changed(); }
    DY0_Change()        { this.changed(); }

    updateMode() {
        const dae = Dae.Active === true;
        const order = OrderBox.Index >= 0 ? OrderBox.Index + 1 : 1;
        Reduce.Visible = dae;
        ExpressionLabel.Text = dae
            ? "F = 0"
            : "y" + "'".repeat(order) + " =";
        OrderLabel.Visible = !dae;
        OrderBox.Visible = !dae;
        Stiff.Visible = !dae;
        ToleranceRow.Visible = true;
        EventRow.Visible = true;
        DerivativeRow.Visible = !dae && order > 1;
        DY0Label.Text = order > 1 ? "derivatives" : "y′0";
    }

    changed() {
        if (!this.data)
            return;
        this.data.expression = MathSyntax.toCanonical(Expression.Text);
        this.data.x0 = MathSyntax.toCanonical(X0.Text);
        this.data.y0 = MathSyntax.toCanonical(Y0.Text);
        this.data.x1 = MathSyntax.toCanonical(X1.Text);
        this.data.steps = Steps.Text;
        this.data.tolerance = MathSyntax.toCanonical(Tolerance.Text);
        this.data.event = MathSyntax.toCanonical(Event.Text);
        this.data.stiff = Stiff.Active;
        this.data.order = OrderBox.Index >= 0 ? OrderBox.Index + 1 : 1;
        this.data.dy0 = MathSyntax.toCanonical(DY0.Text);
        this.data.dae = Dae.Active === true;
        this.data.reduce = Reduce.Index === 1 ? "once"
                         : Reduce.Index === 2 ? "twice" : "none";
        if (this.onChange)
            this.onChange();
    }

    Curve_Draw(p, width, height) {
        if (!this.data)
            return;
        const title = this.data.dae
                    ? "F = 0"
                    : "y" + "'".repeat(this.data.order || 1) + " = " +
                      (this.data.expression || "") +
                      (this.data.stiff ? "  [stiff]" : "") +
                      (this.data.xUnit ? "  (x in " + this.data.xUnit + ")" : "");
        if (this.data.series && this.data.series.length > 1) {
            Plot.drawSeries(p, width, height, this.data.series,
                            this.data.xmin, this.data.xmax, title,
                            this.data.legend || this.data.names,
                            this.data.markers);
            return;
        }
        if (!this.data.samples || this.data.samples.length < 2)
            return;
        Plot.drawSamples(p, width, height, this.data.samples,
                         this.data.xmin, this.data.xmax, title,
                         this.data.markers);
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
