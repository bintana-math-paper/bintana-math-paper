/*
 * Insert > Unit: units by quantity, with a search.  The detail line converts
 * the unit to SI with the engine, so what is offered is what it reads.
 *
 * While the paper is being evaluated in its worker the conversion waits: the
 * process has one Qalculate, and asking it now would hold the dialog on the
 * pass's lock and share its definitions.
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
        dlg.detailToken = 0;
        dlg.quantities = Catalog.unitQuantities();
        dlg.Quantities.Items = ["All"].concat(dlg.quantities);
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

    /* "1 lb = 0.45359237 kg", read from Qalculate in base units.  While a
     * pass runs in its worker the conversion waits (see the top): the line
     * shows the unit meanwhile and asks again when the pass ends. */
    details() {
        const unit = this.selected();
        BtnInsert.Enabled = !!unit;
        if (!unit) {
            Detail.Text = "No unit matches";
            return;
        }
        const token = this.detailToken = (this.detailToken || 0) + 1;
        const show = (si) => {
            if (this.closed || token !== this.detailToken)
                return;
            Detail.Text = unit.name + " · " + unit.quantity + "\n1 " + unit.symbol + si;
        };
        if (Engine.passing || Engine.sceneTasks > 0) {
            show("  =  …");
            Timer.After(150, () => {
                if (!this.closed && token === this.detailToken)
                    this.details();
            });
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
        show(si);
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

    /* A pending "ask again when the pass ends" ends here. */
    Form_Close() {
        this.closed = true;
        this.detailToken = (this.detailToken || 0) + 1;
    }
}
