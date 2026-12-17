/*
 * Insert > Unit: units by quantity, with a search.  The detail line converts
 * the unit to SI base units with Numeric, so what is offered is what it
 * reads; Numeric needs no calculator, so it answers while a pass runs.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 */
"use strict";

export class InsertUnitForm extends Form {

    /* `options.title` renames the dialog and `options.quantity` preselects
     * a quantity, so Convert to opens on the units the value can become. */
    static choose(engine, onPick, options) {
        options = options || {};
        const dlg = new InsertUnitForm();
        dlg.onPick = onPick;
        dlg.Modal = true;
        dlg.closed = false;
        dlg.quantities = Catalog.unitQuantities();
        dlg.Quantities.Items = [Locale.Text("All")].concat(dlg.quantities);
        const at = options.quantity
                 ? dlg.quantities.indexOf(options.quantity) : -1;
        dlg.Quantities.Index = at >= 0 ? at + 1 : 0;
        if (options.title)
            dlg.Text = options.title;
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
        UnitList.Items = this.shown.map((unit) => unit.symbol + "    " + unit.name);
        UnitList.Index = this.shown.length ? 0 : -1;
        this.details();
    }

    selected() {
        const at = UnitList.Index;
        return this.shown && at >= 0 && at < this.shown.length ? this.shown[at] : null;
    }

    /* "1 lb = 0.45359237 kg", by Numeric in SI base units. */
    details() {
        const unit = this.selected();
        BtnInsert.Enabled = !!unit;
        if (!unit) {
            Detail.Text = Locale.Text("No unit matches");
            return;
        }
        Detail.Text = unit.name + " · " + unit.quantity + "\n1 " + unit.symbol +
                      InsertUnitForm.baseText(unit.symbol);
    }

    /* "  =  0.45359237 kg" for "lb", or "" for a unit Numeric does not read. */
    static baseText(symbol) {
        try {
            return "  =  " + Numeric.evaluate(MathAst.parse("1 " + symbol + " to base"),
                                              { digits: 10 }).text;
        } catch (error) {
            return "";
        }
    }

    Search_Change()   { this.refresh(); }
    Search_Activate() { this.BtnInsert_Click(); }
    Quantities_Select() { this.refresh(); }
    UnitList_Select()    { this.details(); }
    UnitList_Activate()  { this.BtnInsert_Click(); }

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

    Form_Close() {
        this.closed = true;
    }
}
