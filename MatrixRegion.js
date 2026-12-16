/*
 * MatrixRegion -- a matrix and one operation on it.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 */
"use strict";

class MatrixRegion extends Component {

    Load(data) {
        this.data = null;
        Input.Text = MathSyntax.toDisplay(data.source || "");
        Operation.Items = ["Determinant", "Inverse", "Eigenvalues", "Trace",
                           "Rank", "Transpose", "Solve", "LU", "QR", "SVD",
                           "Multiply", "Residual"];
        Operation.Index = data.operation === "inverse" ? 1
                        : data.operation === "eigenvalues" ? 2
                        : data.operation === "trace" ? 3
                        : data.operation === "rank" ? 4
                        : data.operation === "transpose" ? 5
                        : data.operation === "solve" ? 6
                        : data.operation === "lu" ? 7
                        : data.operation === "qr" ? 8
                        : data.operation === "svd" ? 9
                        : data.operation === "multiply" ? 10
                        : data.operation === "residual" ? 11 : 0;
        Right.Text = MathSyntax.toDisplay(data.right || "");
        this.data = data;
        this.update();
    }

    update() {
        if (!this.data)
            return;
        const source = MathSyntax.toCanonical(String(Input.Text || ""));
        const right = MathSyntax.toCanonical(String(Right.Text || ""));
        this.data.source = source;
        this.data.operation = Operation.Index === 1 ? "inverse"
                           : Operation.Index === 2 ? "eigenvalues"
                           : Operation.Index === 3 ? "trace"
                           : Operation.Index === 4 ? "rank"
                           : Operation.Index === 5 ? "transpose"
                           : Operation.Index === 6 ? "solve"
                           : Operation.Index === 7 ? "lu"
                           : Operation.Index === 8 ? "qr"
                           : Operation.Index === 9 ? "svd"
                           : Operation.Index === 10 ? "multiply"
                           : Operation.Index === 11 ? "residual"
                           : "determinant";
        this.data.right = right;
        try {
            Result.Text = LinearAlgebra.summary(source, this.data.operation,
                                                right);
        } catch (error) {
            Result.Text = "Error: " + error.message;
        }
    }

    Present(data) {
        try {
            Result.Text = LinearAlgebra.summary(data.source || "",
                                                data.operation || "determinant",
                                                data.right || "");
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

    Right_Change() {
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
