/*
 * Save a snippet -- the name and description a saved selection gets.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 */
"use strict";

export class SnippetSaveForm extends Form {

    static edit(title, description, onAccept) {
        const dlg = new SnippetSaveForm();
        dlg.onAccept = onAccept;
        dlg.Modal = true;
        dlg.SnippetTitle.Text = title || "";
        dlg.SnippetDescription.Text = description || "";
        dlg.Hint.Text = "";
        dlg.Show();
        Timer.After(0, () => dlg.SnippetTitle.SetFocus());
        return dlg;
    }

    SnippetTitle_Change() { this.Hint.Text = ""; }
    SnippetTitle_Activate() { this.BtnSave_Click(); }
    SnippetDescription_Activate() { this.BtnSave_Click(); }

    BtnSave_Click() {
        const title = Snippets.title(this.SnippetTitle.Text);
        if (!title) {
            this.Hint.Text = Locale.Text("Give the snippet a name.");
            return;
        }
        const description = Snippets.description(this.SnippetDescription.Text);
        const accept = this.onAccept;
        this.Close();
        if (accept)
            accept(title, description);
    }

    BtnCancel_Click() { this.Close(); }
}
