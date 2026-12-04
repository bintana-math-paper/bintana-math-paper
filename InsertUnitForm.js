/*
 * Insert > Unit: units by quantity, with a search.  The detail line converts
 * the unit to SI with the engine, so what is offered is what it reads.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 */
"use strict";

export class InsertUnitForm extends Form {

    static choose(engine, onPick) {
        const dlg = new InsertUnitForm();
        dlg.onPick = onPick;
        dlg.Modal = true;
        dlg.quantities = Catalog.unitQuantities();
        dlg.Quantities.Items = ["All"].concat(dlg.quantities);
        dlg.Quantities.Index = 0;
        dlg.refresh();
        dlg.Show();
        Timer.After(0, () => dlg.Search.SetFocus());
        return dlg;
    }

    quantity() {
        const at = Quantities.Index;
        return at > 0 ? this.quantities[at - 1] : "";
    }

    refresh() {
        this.shown = Catalog.findUnits(Search.Text, this.quantity());
        Units.Items = this.shown.map((unit) => unit.symbol + "    " + unit.name);
        Units.Index = this.shown.length ? 0 : -1;
        this.details();
    }

    selected() {
        const at = Units.Index;
        return this.shown && at >= 0 && at < this.shown.length ? this.shown[at] : null;
    }

    /* "1 lb = 0.45359237 kg", read from Qalculate in base units. */
    details() {
        const unit = this.selected();
        BtnInsert.Enabled = !!unit;
        if (!unit) {
            Detail.Text = "No unit matches";
            return;
        }
        let si = "";
        try {
            if (typeof Qalculate !== "undefined" && Qalculate.Available) {
                const answer = Qalculate.Eval("1 " + unit.symbol + " to base");
                if (answer && !answer.Error && answer.Text)
                    si = "  =  " + answer.Text;
            }
        } catch (error) {
            si = "";
        }
        Detail.Text = unit.name + " · " + unit.quantity + "\n1 " + unit.symbol + si;
    }

    Search_Change()   { this.refresh(); }
    Search_Activate() { this.BtnInsert_Click(); }
    Quantities_Select() { this.refresh(); }
    Units_Select()    { this.details(); }
    Units_Activate()  { this.BtnInsert_Click(); }

    BtnInsert_Click() {
        const unit = this.selected();
        if (!unit)
            return;
        const pick = this.onPick;
        this.Close();
        if (pick)
            pick(unit);
    }

    BtnCancel_Click() { this.Close(); }
}
