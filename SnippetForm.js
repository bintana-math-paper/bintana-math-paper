/*
 * Snippets -- the list of saved fragments, with search and delete, over
 * `Snippets` and the window's Settings.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 */
"use strict";

export class SnippetForm extends Form {

    /* `snippets` is the live list; `onPick(snippet)` inserts one and
     * `onChange(list)` persists a deletion. */
    static choose(snippets, onPick, onChange) {
        const dlg = new SnippetForm();
        dlg.all = snippets || [];
        dlg.onPick = onPick;
        dlg.onChange = onChange;
        dlg.Modal = true;
        dlg.refresh();
        dlg.Show();
        Timer.After(0, () => dlg.Search.SetFocus());
        return dlg;
    }

    refresh() {
        this.shown = Snippets.search(this.all, this.Search.Text);
        this.List.Items = this.shown.map((snippet) =>
            snippet.title + "  (" +
            Locale.Plural("{0} region", "{0} regions",
                          snippet.regions.length) + ")");
        this.List.Index = this.shown.length ? 0 : -1;
        this.details();
    }

    selected() {
        const index = this.List.Index;
        return this.shown && index >= 0 && index < this.shown.length
             ? this.shown[index] : null;
    }

    details() {
        const snippet = this.selected();
        if (!snippet) {
            this.Preview.Text = this.all.length
                ? Locale.Text("No snippet matches")
                : Locale.Text("No snippets saved yet. Select a region in a paper and choose Save selection as snippet…");
        } else {
            const kinds = snippet.regions.map((region) => region.type).join(", ");
            this.Preview.Text = snippet.title + " · " + kinds +
                (snippet.description ? "\n" + snippet.description : "");
        }
        this.BtnInsert.Enabled = !!snippet;
        this.BtnDelete.Enabled = !!snippet;
    }

    Search_Change()  { this.refresh(); }
    Search_Activate() { this.BtnInsert_Click(); }
    List_Select() { this.details(); }
    List_Activate() { this.BtnInsert_Click(); }

    BtnInsert_Click() {
        const snippet = this.selected();
        if (!snippet)
            return;
        const pick = this.onPick;
        this.Close();
        if (pick)
            pick(snippet);
    }

    BtnDelete_Click() {
        const snippet = this.selected();
        if (!snippet)
            return;
        const at = this.all.indexOf(snippet);
        if (at < 0)
            return;
        this.all.splice(at, 1);
        const change = this.onChange;
        if (change)
            change(this.all);
        this.refresh();
    }

    BtnClose_Click() { this.Close(); }
}
