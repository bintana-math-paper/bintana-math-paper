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
        this.isTitle = data.style === "title";
        Input.Text = data.source || "";
        Heading.Active = data.style === "heading";
        RichText.Active = data.rich === true;
        this.applyStyle();
        this.applyRich();
        this.data = data;
    }

    applyStyle() {
        const font = this.isTitle || Heading.Active
                   ? "Cantarell Bold 16" : "Cantarell 11";
        Input.Font = font;
        Preview.Font = font;
    }

    applyRich() {
        Preview.Visible = RichText.Active;
        Preview.Text = RichText.Active ? Rich.markup(Input.Text) : "";
    }

    Heading_Click() {
        if (!this.data)
            return;
        this.isTitle = false;
        this.data.style = Heading.Active ? "heading" : "body";
        this.applyStyle();
        if (this.onChange)
            this.onChange();
    }

    RichText_Click() {
        if (!this.data)
            return;
        this.data.rich = RichText.Active === true;
        this.applyRich();
        if (this.onChange)
            this.onChange();
    }

    SetFocusHere() {
        Input.SetFocus();
    }

    Input_KeyPress(key, ctrl, shift, alt) {
        if (key === "Escape" && this.onBareEscape) {
            this.onBareEscape();
            return true;
        }
        if (ctrl && !shift && (key === "g" || key === "G")) {
            this.greek();
            return true;
        }
        if (ctrl && shift && (key === "p" || key === "P")) {
            this.insertText("π");
            return true;
        }
        return false;
    }

    /* Ctrl+G in prose, the same shortcut as in a formula.  The letter is
     * the selection when there is one, otherwise the one before the caret. */
    greek() {
        const picked = Input.Selection || "";
        let start, length;
        if (picked.length === 1) {
            start = Input.Offset - picked.length;
            length = 1;
        } else {
            const text = Input.Text || "";
            start = Input.Offset - 1;
            length = 1;
            if (start < 0 || start >= text.length)
                return false;
        }
        const text = Input.Text || "";
        if (start < 0 || start >= text.length)
            return false;
        const greek = MathEdit.greekLetter(text[start]);
        if (!greek)
            return false;
        this.replaceText(start, length, greek);
        return true;
    }

    replaceText(start, length, text) {
        const source = Input.Text || "";
        Input.Text = source.slice(0, start) + text +
                     source.slice(start + length);
        Input.Select(start + text.length, 0);
    }

    insertText(text) {
        const picked = Input.Selection || "";
        const start = Input.Offset - picked.length;
        this.replaceText(Math.max(0, start), picked.length, text);
    }

    Input_Change() {
        if (this.data)
            this.data.source = Input.Text;
        if (RichText.Active)
            this.applyRich();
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
