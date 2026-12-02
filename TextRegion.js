/*
 * TextRegion -- prose between the calculations.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 */
"use strict";

class TextRegion extends Component {

    get Body() { return Input.Text; }
    set Body(value) { Input.Text = String(value); }

    Load(data) {
        /* Keep `this.data` null while Input raises Change. */
        this.data = null;
        Input.Text = data.source || "";
        Heading.Active = data.style === "heading";
        this.applyStyle();
        this.data = data;
    }

    applyStyle() {
        Input.Font = Heading.Active ? "Cantarell Bold 16" : "Cantarell 11";
    }

    Heading_Click() {
        if (!this.data)
            return;
        this.data.style = Heading.Active ? "heading" : "body";
        this.applyStyle();
        if (this.onChange)
            this.onChange();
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
