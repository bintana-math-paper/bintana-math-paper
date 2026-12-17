/*
 * Insert > Function: the functions the engine knows, by category, with a
 * search, the signature, a description and an example.  The choice goes back
 * as a `Catalog` entry; the window places its template.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 */
"use strict";

export class InsertFunctionForm extends Form {

    static choose(onPick) {
        const dlg = new InsertFunctionForm();
        dlg.onPick = onPick;
        dlg.Modal = true;
        dlg.categories = Catalog.functionCategories();
        dlg.Categories.Items = [Locale.Text("All")].concat(dlg.categories);
        dlg.Categories.Index = 0;
        dlg.refresh();
        dlg.Show();
        Timer.After(0, () => dlg.Search.SetFocus());
        return dlg;
    }

    category() {
        const at = Categories.Index;
        return at > 0 ? this.categories[at - 1] : "";
    }

    refresh() {
        this.shown = Catalog.findFunctions(Search.Text, this.category());
        Functions.Items = this.shown.map((fn) => fn.signature + "    " + fn.description);
        Functions.Index = this.shown.length ? 0 : -1;
        this.details();
    }

    selected() {
        const at = Functions.Index;
        return this.shown && at >= 0 && at < this.shown.length ? this.shown[at] : null;
    }

    details() {
        const fn = this.selected();
        Signature.Text = fn ? fn.signature : "";
        Description.Text = fn ? fn.description + " · " + fn.category
                              : Locale.Text("No function matches");
        Example.Text = fn ? Locale.Text("Example: {0}{1}", fn.example,
                                        fn.answer !== null
                                            ? " = " + fn.answer : "") : "";
        BtnInsert.Enabled = !!fn;
    }

    Search_Change()      { this.refresh(); }
    Search_Activate()    { this.BtnInsert_Click(); }
    Categories_Select()  { this.refresh(); }
    Functions_Select()   { this.details(); }
    Functions_Activate() { this.BtnInsert_Click(); }

    BtnInsert_Click() {
        const fn = this.selected();
        if (!fn)
            return;
        const pick = this.onPick;
        this.Close();
        if (pick)
            pick(fn);
    }

    BtnCancel_Click() { this.Close(); }
}
