/*
 * A unit of the person's own, from Insert > Unit's New unit… and Edit…:
 * its symbol, what it is worth in numbers and units, a name and a
 * quantity.  What it reads is shown as it is typed (1 nudo = 0.514… m/s)
 * and OK waits until it can be read.  Every paper has it (Engine.globalUnits,
 * kept in Settings as `units`).
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 */
"use strict";

export class UnitForm extends Form {

    /* `unit` to edit, or null for a new one; `onDone(unit)` with the unit
     * as it is to be kept. */
    static open(unit, onDone) {
        const dlg = new UnitForm();
        dlg.Modal = true;
        dlg.original = unit || null;
        dlg.onDone = onDone;
        if (unit) {
            dlg.Text = Locale.Text("Edit unit");
            dlg.Symbol.Text = unit.symbol;
            dlg.Definition.Text = unit.definition;
            dlg.UnitName.Text = unit.name || "";
            dlg.UnitQuantity.Text = unit.quantity || "";
        }
        dlg.check();
        dlg.Show();
        Timer.After(0, () => (unit ? dlg.Definition : dlg.Symbol).SetFocus());
        return dlg;
    }

    /* The unit the fields write, or null with the reason in `Check`. */
    check() {
        const unit = UnitForm.read(this.Symbol.Text, this.Definition.Text,
                                   this.original ? this.original.symbol : "");
        this.Check.Text = unit.error || unit.reads;
        BtnOk.Enabled = !unit.error;
        return unit.error ? null : unit;
    }

    /* Whether a symbol and a definition make a unit: { error } or
     * { reads }, the line "1 nudo = 0.5144444444 m/s".  `editing` is the
     * symbol the unit had, which it may keep. */
    static read(symbol, definition, editing) {
        const s = String(symbol || "").trim(), d = String(definition || "").trim();
        if (!s || !d)
            return { error: Locale.Text("A symbol and what it is worth") };
        if (!new Regex(/^[^\s\d*\/^()\[\]°.,;:=+\-]{2,}$/).IsMatch(s))
            return { error: Locale.Text("\"{0}\" is not a unit symbol: two or more letters, no digits", s) };
        if (s !== editing && Units.isUnit(s))
            return { error: Locale.Text("{0} is a unit already", s) };
        try {
            Units.definition(d);
        } catch (error) {
            return { error: Locale.Text("{0}: \"{1}\" is not numbers and units", s, d) };
        }
        let reads = "";
        try {
            reads = "1 " + s + "  =  " + Numeric.evaluate(MathAst.parse("(" + d + ") to base"),
                                                          { digits: 10 }).text;
        } catch (error) {
            return { error: Locale.Text("{0}: \"{1}\" is not numbers and units", s, d) };
        }
        return { reads: reads };
    }

    Symbol_Change()     { this.check(); }
    Definition_Change() { this.check(); }

    BtnOk_Click() {
        if (!this.check())
            return;
        const unit = { symbol: this.Symbol.Text.trim(), definition: this.Definition.Text.trim() };
        if (this.UnitName.Text.trim())
            unit.name = this.UnitName.Text.trim();
        if (this.UnitQuantity.Text.trim())
            unit.quantity = this.UnitQuantity.Text.trim();
        const done = this.onDone;
        this.Close();
        if (done)
            done(unit);
    }

    BtnCancel_Click() { this.Close(); }
}
