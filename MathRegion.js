/*
 * MathRegion -- one line of source and its result.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 *
 * The component is a view: the document owns the plain object in `data`, this
 * only edits its `source` and shows what the engine wrote in `result`.
 */
"use strict";

class MathRegion extends Component {

    get Formula() { return Input.Text; }
    set Formula(value) { Input.Text = String(value); }

    Load(data) {
        this.data = data;
        Input.Text = data.source || "";
        Output.Text = "";
        this.resizePreview();
        Preview.Redraw();
    }

    Present(data) {
        if (data.error) {
            Output.Text = "Error: " + data.error;
            return;
        }
        let text = data.result || "";
        if (data.approximate)
            text = "≈ " + text;
        if (data.definition && data.name) {
            /* A function definition answers with Qalculate's escaped body
             * ("\x^2"); the source is what the person wrote, so show that. */
            if (data.name.indexOf("(") >= 0)
                text = "";
            else
                text = data.name + " := " + text;
        }
        Output.Text = text;
    }

    SetFocusHere() {
        Input.SetFocus();
    }

    Input_Change() {
        if (this.data)
            this.data.source = Input.Text;
        this.resizePreview();
        Preview.Redraw();
        if (this.onChange)
            this.onChange();
    }

    resizePreview() {
        const box = MathLayout.layout(Input.Text);
        const height = box ? Math.ceil(box.h) + 8 : 28;
        Preview.Height = Math.max(28, Math.min(140, height));
    }

    Preview_Draw(p, width, height) {
        if (!Input.Text || !Input.Text.trim())
            return;
        MathLayout.draw(p, 4, 3, Input.Text, width - 8, height - 6);
    }

    BtnRemove_Click() {
        if (this.onRemove)
            this.onRemove(this);
    }
}
