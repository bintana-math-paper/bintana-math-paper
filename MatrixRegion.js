/*
 * MatrixRegion -- a matrix and one operation on it.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 */
"use strict";

class MatrixRegion extends Component {

    Load(data) {
        this.data = null;
        Input.Text = data.source || "";
        Operation.Items = ["determinant", "inverse", "eigenvalues"];
        Operation.Index = data.operation === "inverse" ? 1
                        : data.operation === "eigenvalues" ? 2 : 0;
        this.data = data;
        this.update();
    }

    update() {
        if (!this.data)
            return;
        this.data.source = Input.Text;
        this.data.operation = Operation.Index === 1 ? "inverse"
                           : Operation.Index === 2 ? "eigenvalues"
                           : "determinant";
        try {
            Result.Text = LinearAlgebra.summary(Input.Text, this.data.operation);
        } catch (error) {
            Result.Text = "Error: " + error.message;
        }
    }

    Present(data) {
        try {
            Result.Text = LinearAlgebra.summary(data.source || "",
                                                data.operation || "determinant");
        } catch (error) {
            Result.Text = "Error: " + error.message;
        }
    }

    SetFocusHere() {
        Input.SetFocus();
    }

    Input_Change() {
        if (!this.data)
            return;
        this.update();
        if (this.onChange)
            this.onChange();
    }

    Operation_Select() {
        if (!this.data)
            return;
        this.update();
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
