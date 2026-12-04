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
        dlg.RecentCount.Value = prefs.recent;
        dlg.Show();
        return dlg;
    }

    BtnOk_Click() {
        const prefs = {
            auto: AutoCalc.Active === true,
            delay: Math.round(Delay.Value),
            precision: Document.precisionValue(DefaultPrecision.Value),
            sidebar: ShowSidebar.Active === true,
            reopen: ReopenLast.Active === true,
            recent: Math.round(RecentCount.Value)
        };
        const accept = this.onAccept;
        this.Close();
        if (accept)
            accept(prefs);
    }

    BtnCancel_Click() { this.Close(); }
}
