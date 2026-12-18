/*
 * Edit > Preferences: how the application behaves, kept in `Settings`
 * (not in a paper).  OK hands the new values back; Cancel changes nothing.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 */
"use strict";

export class PreferencesForm extends Form {

    static edit(prefs, onAccept) {
        const dlg = new PreferencesForm();
        dlg.onAccept = onAccept;
        dlg.Modal = true;
        dlg.AutoCalc.Active = prefs.auto;
        dlg.Delay.Value = prefs.delay;
        dlg.DefaultPrecision.Value = prefs.precision;
        dlg.ShowSidebar.Active = prefs.sidebar;
        dlg.ReopenLast.Active = prefs.reopen;
        dlg.CarryUnits.Active = prefs.carryUnits === true;
        dlg.RecentCount.Value = prefs.recent;
        const decimal = MathSyntax.normalizeDecimal(prefs.decimalSymbol);
        const argument = MathSyntax.normalizeArgument(decimal, prefs.argumentSeparator);
        dlg.DecimalSymbol.Index = decimal === "," ? 1 : 0;
        dlg.ArgumentSeparator.Index = argument === ";" ? 1 : 0;
        const format = ResultFormat.of(prefs.resultFormat) ||
                       { mode: "general", places: 3, threshold: 3,
                         trailing: false };
        const modes = ["general", "decimal", "scientific", "engineering"];
        dlg.DefaultFormatOn.Active = !!prefs.resultFormat;
        dlg.DefaultFormatMode.Index = Math.max(0, modes.indexOf(format.mode));
        dlg.DefaultFormatPlaces.Value = format.places;
        dlg.DefaultFormatThreshold.Value = format.threshold;
        dlg.DefaultFormatTrailing.Active = format.trailing === true;
        dlg.Show();
        return dlg;
    }

    DecimalSymbol_Select() {
        if (!this.DecimalSymbol || !this.ArgumentSeparator)
            return;
        if (this.DecimalSymbol.Index === 1 &&
            this.ArgumentSeparator.Index === 0)
            this.ArgumentSeparator.Index = 1;
    }

    ArgumentSeparator_Select() {
        if (!this.DecimalSymbol || !this.ArgumentSeparator)
            return;
        if (this.DecimalSymbol.Index === 1 &&
            this.ArgumentSeparator.Index === 0)
            this.ArgumentSeparator.Index = 1;
    }

    BtnOk_Click() {
        const decimalSymbol = MathSyntax.normalizeDecimal(
            this.DecimalSymbol.Index === 1 ? "," : ".");
        const argumentSeparator = MathSyntax.normalizeArgument(
            decimalSymbol, this.ArgumentSeparator.Index === 1 ? ";" : ",");
        const modes = ["general", "decimal", "scientific", "engineering"];
        const resultFormat = DefaultFormatOn.Active === true
            ? ResultFormat.of({
                  mode: modes[DefaultFormatMode.Index || 0],
                  places: DefaultFormatPlaces.Value,
                  threshold: DefaultFormatThreshold.Value,
                  trailing: DefaultFormatTrailing.Active === true
              })
            : null;
        const prefs = {
            auto: AutoCalc.Active === true,
            delay: Math.round(Delay.Value),
            precision: Document.precisionValue(DefaultPrecision.Value),
            sidebar: ShowSidebar.Active === true,
            reopen: ReopenLast.Active === true,
            carryUnits: CarryUnits.Active === true,
            recent: Math.round(RecentCount.Value),
            resultFormat: resultFormat,
            decimalSymbol: decimalSymbol,
            argumentSeparator: argumentSeparator
        };
        const accept = this.onAccept;
        this.Close();
        if (accept)
            accept(prefs);
    }

    BtnCancel_Click() { this.Close(); }
}
