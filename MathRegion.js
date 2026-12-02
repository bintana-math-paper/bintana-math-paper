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
    }

    Present(data) {
        if (data.error) {
            Output.Text = "Error: " + data.error;
            return;
        }
        let text = data.result || "";
        if (data.approximate)
            text = "≈ " + text;
        if (data.definition && data.name)
            text = data.name + " := " + text;
        Output.Text = text;
    }

    SetFocusHere() {
        Input.SetFocus();
    }

    Input_Change() {
        if (this.data)
            this.data.source = Input.Text;
        if (this.onChange)
            this.onChange();
    }

    BtnRemove_Click() {
        if (this.onRemove)
            this.onRemove(this);
    }
}
