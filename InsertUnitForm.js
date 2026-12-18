/*
 * Insert > Unit: units by quantity, with a search.  The detail line converts
 * the unit to SI base units with Numeric, so what is offered is what it
 * reads; Numeric needs no calculator, so it answers while a pass runs.
 * New unit…, Edit… and Delete keep the person's own units (UnitForm,
 * `options.onUnits` keeps the list); a unit the paper declares is listed
 * and is the paper's to change.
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
        dlg.onUnits = options.onUnits || null;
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

    /* "1 lb = 0.45359237 kg", by Numeric in SI base units; whose a unit is
     * when someone defined it. */
    details() {
        const unit = this.selected();
        BtnInsert.Enabled = !!unit;
        const own = InsertUnitForm.ownUnit(unit);
        BtnEditUnit.Enabled = !!own && !!this.onUnits;
        BtnDeleteUnit.Enabled = !!own && !!this.onUnits;
        BtnNewUnit.Enabled = !!this.onUnits;
        if (!unit) {
            Detail.Text = Locale.Text("No unit matches");
            return;
        }
        const whose = own ? " · " + Locale.Text("yours")
                    : unit.user ? " · " + Locale.Text("declared in this paper") : "";
        Detail.Text = unit.name + " · " + unit.quantity + whose + "\n1 " + unit.symbol +
                      InsertUnitForm.baseText(unit.symbol);
    }

    /* The person's own unit a listed one is, or null: in Engine.globalUnits
     * and not a paper's of the same symbol. */
    static ownUnit(unit) {
        if (!unit || !unit.user)
            return null;
        const extra = Units.extra.find((u) => u.symbol === unit.symbol);
        if (extra && extra.from === "paper")
            return null;
        return (Engine.globalUnits || []).find((u) => u.symbol === unit.symbol) || null;
    }

    /* The person's units as they are to be kept; the list shows them. */
    keepUnits(list, symbol) {
        if (!this.onUnits)
            return;
        this.onUnits(list);
        this.refresh();
        const at = this.shown.findIndex((u) => u.symbol === symbol);
        if (at >= 0) {
            UnitList.Index = at;
            this.details();
        }
    }

    BtnNewUnit_Click() {
        UnitForm.open(null, (unit) =>
            this.keepUnits((Engine.globalUnits || []).concat([unit]), unit.symbol));
    }

    BtnEditUnit_Click() {
        const own = InsertUnitForm.ownUnit(this.selected());
        if (!own)
            return;
        UnitForm.open(own, (unit) =>
            this.keepUnits((Engine.globalUnits || []).map((u) => u === own ? unit : u),
                           unit.symbol));
    }

    BtnDeleteUnit_Click() {
        const own = InsertUnitForm.ownUnit(this.selected());
        if (!own)
            return;
        Confirm.Ask(Locale.Text("Delete the unit {0}? A paper that uses it will not read it.", own.symbol),
                    () => this.keepUnits((Engine.globalUnits || []).filter((u) => u !== own), ""),
                    { Title: Locale.Text("Delete a unit"), Accept: Locale.Text("Delete"),
                      Cancel: Locale.Text("Keep") });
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
