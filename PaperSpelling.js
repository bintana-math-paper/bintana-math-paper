/*
 * PaperSpelling -- the window's spelling menu and the paper-wide review:
 * Text > Check spelling as you type and Spelling language, kept in Settings,
 * the paragraph TextRegion's live options, and Review spelling… over every
 * prose region with Go to region, Replace (one undo step), Add and Ignore.
 * The optional runtime Spell global itself is behind PaperSpell.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 */
"use strict";

export class PaperSpelling {

    /* The settings live in Settings, never in the paper.  `PaperSpell`
     * owns the optional runtime global and its missing-dictionary guard. */
    static spellCode(form) {
        return form ? PaperSpell.language(form.spellLanguage) : "";
    }

    static spellReady(form) {
        return PaperSpell.ready(PaperSpelling.spellCode(form));
    }

    static spellChoices() {
        const out = [{ code: "", label: Locale.Text("Follow the desktop") }];
        const list = PaperSpell.languages();
        for (let i = 0; i < list.length; i++) {
            const one = list[i];
            if (!one || typeof one.Code !== "string" || !one.Code)
                continue;
            const label = typeof one.Name === "string" && one.Name
                        ? one.Name : one.Code;
            out.push({ code: one.Code, label: label });
        }
        return out;
    }

    static syncSpellMenu(form) {
        if (!form)
            return;
        const choices = PaperSpelling.spellChoices();
        const ready = PaperSpelling.spellReady(form);
        if (form.MnuSpellCheck) {
            form.MnuSpellCheck.Enabled = ready;
            form.MnuSpellCheck.Value = ready && form.spellCheck !== false;
        }
        if (form.MnuSpellLanguage) {
            form.MnuSpellLanguage.Items = choices.map((choice) => choice.label);
            form.MnuSpellLanguage.Enabled = choices.length > 1;
            const code = PaperSpelling.spellCode(form);
            let at = 0;
            for (let i = 0; i < choices.length; i++)
                if (choices[i].code === code) {
                    at = i;
                    break;
                }
            form.MnuSpellLanguage.Value = at;
        }
        if (form.MnuSpellReview)
            form.MnuSpellReview.Enabled = ready &&
                !!(form.file && form.file.document);
    }

    static applySpellSettings(form) {
        if (!form.session || !form.session.edit || !form.session.edit.text)
            return;
        const view = form.session.edit.view;
        if (view && typeof view.setSpellOptions === "function")
            view.setSpellOptions(form.spellCheck !== false,
                                 PaperSpelling.spellCode(form));
    }

    static MnuSpellCheck_Click(form, on) {
        const check = on === undefined ? form.spellCheck === false
                                       : on === true;
        if (check && !PaperSpelling.spellReady(form)) {
            PaperSpelling.syncSpellMenu(form);
            form.Status.Text = Locale.Text("No spelling dictionary is installed");
            return;
        }
        form.spellCheck = check;
        form.savePreference("checkSpelling", check);
        PaperSpelling.syncSpellMenu(form);
        PaperSpelling.applySpellSettings(form);
        form.Status.Text = check
            ? Locale.Text("Spelling while editing is on")
            : Locale.Text("Spelling while editing is off");
    }

    static MnuSpellLanguage_Click(form, index) {
        const choices = PaperSpelling.spellChoices();
        const choice = choices[index];
        if (!choice)
            return;
        form.spellLanguage = choice.code;
        form.savePreference("spellLanguage", choice.code);
        PaperSpelling.syncSpellMenu(form);
        PaperSpelling.applySpellSettings(form);
        form.Status.Text = choice.code
            ? Locale.Text("Spelling language: {0}", choice.label)
            : Locale.Text("Spelling follows the desktop's language");
    }

    static MnuSpellReview_Click(form) {
        if (!form.file || !form.file.document) {
            form.Status.Text = Locale.Text("Open a paper first");
            return;
        }
        if (!PaperSpelling.spellReady(form)) {
            form.Status.Text = Locale.Text("No spelling dictionary is installed");
            return;
        }
        SpellingForm.review(form.file.document, PaperSpelling.spellCode(form), {
            onReplace: (issue, replacement) =>
                PaperSpelling.replaceSpelling(form, issue, replacement),
            onGo: (issue) => PaperSpelling.goToSpelling(form, issue)
        });
    }

    static goToSpelling(form, issue) {
        const region = form.file && form.file.document
                     ? form.file.document.regions[issue.index] : null;
        if (!region)
            return;
        form.pageSelection = issue.index;
        form.updateSelectionInfo();
        form.renderPageView();
        form.revealRegion(issue.index);
        form.Status.Text = Locale.Text(
            "Region {0}, page {1}: “{2}” — {3}",
            issue.index + 1, issue.page, issue.word, issue.context);
    }

    /* Replace one occurrence of a misspelt word from the spelling review.
     * The model offsets are those `SpellingForm.issues` read; the edit is a
     * whole-paper undo step, like Find's Replace. */
    static replaceSpelling(form, issue, replacement) {
        if (!form || !form.file || !form.file.document)
            return { ok: false, message: Locale.Text("Open a paper first") };
        if (!form.canEdit())
            return { ok: false, message: Locale.Text("This paper is read-only") };
        const region = form.file.document.regions[issue.index];
        if (!region || region.type !== "text")
            return { ok: false,
                     message: Locale.Text("The paragraph is no longer there") };
        if (form.refuseLocked(region))
            return { ok: false,
                     message: form.Status.Text ||
                              Locale.Text("This region is protected") };
        if (form.session.edit && !form.finishSheetEdit())
            return { ok: false,
                     message: form.Status.Text ||
                              Locale.Text("Could not finish editing") };
        form.flushEdits();
        const edit = new TextEdit(region.source || "", region.rich === true);
        const model = edit.text;
        if (!(issue.start >= 0 && issue.end <= model.length &&
              issue.end > issue.start) ||
            model.slice(issue.start, issue.end) !== issue.word)
            return { ok: false,
                     message: Locale.Text(
                         "That word has changed; review spelling again.") };
        edit.moveTo(issue.start);
        edit.moveTo(issue.end, true);
        edit.insert(replacement);
        region.source = edit.source;
        region.rich = edit.rich;
        form.fitSheetGeometry();
        form.rebuild();
        form.recalculate();
        form.file.dirty = true;
        form.commit("Replace spelling");
        const title = Document.titleRegion(form.file.document);
        if (title && form.file.document.title !== title.source)
            form.file.document.title = title.source || "";
        form.updateTitle();
        form.Status.Text = Locale.Text("Replaced “{0}” with “{1}”",
                                       issue.word, replacement);
        return { ok: true, message: form.Status.Text };
    }
}
