/*
 * SolveRegion -- a small numeric solve block.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 *
 * The equations live one per line and the variables are comma separated.
 * Engine solves a linear system exactly, or falls back to Newton for a
 * nonlinear one; this component only edits the source and shows the answer.
 * It is deliberately a slice, not Mathcad's full solve block.
 */
"use strict";

class SolveRegion extends Component {

    get EquationsText() { return Equations.Text; }
    set EquationsText(value) { Equations.Text = String(value); }

    Load(data) {
        /* Keep `this.data` null while the fields raise Change. */
        this.data = null;
        Equations.Text = MathSyntax.toDisplay(data.equations || "");
        Variables.Text = MathSyntax.toDisplay(data.variables || "");
        Mode.Items = ["Find", "Minimise the error"];
        Mode.Index = data.mode === "minerr" ? 1 : 0;
        Constraints.Text = MathSyntax.toDisplay(data.constraints || "");
        this.updateMode();
        Guess.Text = MathSyntax.toDisplay(data.guess || "");
        Limits.Text = MathSyntax.toDisplay(data.bounds || "");
        Weights.Text = MathSyntax.toDisplay(data.weights || "");
        Result.Text = "";
        Residual.Text = "";
        Residual.Visible = false;
        Diagnostics.Text = "";
        Diagnostics.Visible = false;
        this.data = data;
    }

    Present(data) {
        Result.Text = data.error ? "Error: " + data.error : (data.result || "");
        Residual.Text = data.residual || "";
        Residual.Visible = Residual.Text !== "";
        Diagnostics.Text = data.diagnostics || "";
        Diagnostics.Visible = Diagnostics.Text !== "";
    }

    SetFocusHere() {
        Equations.SetFocus();
    }

    Equations_Change() { this.changed(); }
    Mode_Select()      { this.updateMode(); this.changed(); }
    Constraints_Change() { this.changed(); }
    Variables_Change()  { this.changed(); }
    Guess_Change()      { this.changed(); }
    Limits_Change()     { this.changed(); }
    Weights_Change()    { this.changed(); }

    updateMode() {
        ConstraintsRow.Visible = Mode.Index === 1;
    }

    changed() {
        if (!this.data)
            return;
        this.data.equations = MathSyntax.toCanonical(Equations.Text);
        this.data.variables = MathSyntax.toCanonical(Variables.Text);
        this.data.mode = Mode.Index === 1 ? "minerr" : "find";
        this.data.constraints = MathSyntax.toCanonical(Constraints.Text);
        this.data.guess = MathSyntax.toCanonical(Guess.Text);
        this.data.bounds = MathSyntax.toCanonical(Limits.Text);
        this.data.weights = MathSyntax.toCanonical(Weights.Text);
        if (this.onChange)
            this.onChange();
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
