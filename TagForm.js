/*
 * Tag -- the name a `#tag` link uses to reach a region.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 *
 * A tag is document-local and case-sensitive.  An empty name removes the
 * region's tag.  The dialog refuses a name another region already uses; the
 * stored name is what the paper keeps, so an older paper needs no change.
 */
"use strict";

export class TagForm extends Form {

    /* `current` is the region's tag, `used` the tags of the other regions,
     * and `onAccept` is handed the new tag ("" for none). */
    static edit(current, used, onAccept) {
        const dlg = new TagForm();
        dlg.onAccept = onAccept;
        dlg.current = current || "";
        dlg.used = used || [];
        dlg.Modal = true;
        dlg.TagName.Text = dlg.current;
        dlg.Hint.Text = "";
        dlg.Show();
        Timer.After(60, () => dlg.TagName.SetFocus());
        return dlg;
    }

    TagName_Change() {
        this.Hint.Text = "";
    }

    TagName_Activate() { this.BtnOk_Click(); }

    BtnOk_Click() {
        const raw = String(this.TagName.Text || "").trim();
        const tag = raw ? Document.tagValue(raw) : "";
        if (raw && !tag) {
            this.Hint.Text = Locale.Text("Write letters, digits, spaces, - and _ only.");
            return;
        }
        if (tag && tag !== this.current && this.used.indexOf(tag) >= 0) {
            this.Hint.Text = Locale.Text("Another region already has the tag #{0}.", tag);
            return;
        }
        const accept = this.onAccept;
        this.Close();
        if (accept)
            accept(tag);
    }

    BtnCancel_Click() { this.Close(); }
}
