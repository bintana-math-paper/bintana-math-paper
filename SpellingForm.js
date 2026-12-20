/*
 * Spelling -- review every prose region against the installed dictionary:
 * occurrences with their page and region, the dictionary's suggestions and
 * Add to dictionary, Ignore or Replace.  The paper changes only on Replace,
 * which goes through `PaperSpelling.replaceSpelling` as one undo step.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 */
"use strict";

export class SpellingForm extends Form {

    /* Every misspelt word of the paper's prose regions, in reading order:
     * `{ index, page, word, start, end, context }`, with offsets into the
     * model `Rich.parse(region.source, region.rich).text`.  Inline formulas
     * (`model.maths`) are skipped as on the canvas. */
    static issues(document, language) {
        const out = [];
        if (!document || !Array.isArray(document.regions))
            return out;
        const code = typeof language === "string" ? language : "";
        if (!PaperSpell.ready(code))
            return out;
        for (let i = 0; i < document.regions.length; i++) {
            const region = document.regions[i];
            if (!region || region.type !== "text" || region.toc === true ||
                !region.source)
                continue;
            const model = Rich.parse(region.source, region.rich === true);
            const text = model.text;
            if (!text)
                continue;
            const found = PaperSpell.scan(text, code);
            const maths = Array.isArray(model.maths) ? model.maths : [];
            const geometry = Document.geometryOf(region);
            const page = geometry ? geometry.page : 1;
            for (let k = 0; k < found.length; k++) {
                const range = found[k];
                if (!range || typeof range.Start !== "number" ||
                    typeof range.End !== "number" ||
                    range.End <= range.Start)
                    continue;
                let inMath = false;
                for (let m = 0; m < maths.length; m++) {
                    const span = maths[m];
                    if (span && span.start < range.End &&
                        span.end > range.Start) {
                        inMath = true;
                        break;
                    }
                }
                if (inMath)
                    continue;
                out.push({
                    index: i, page: page,
                    word: String(range.Word === undefined ? "" : range.Word),
                    start: range.Start, end: range.End,
                    context: SpellingForm.snippet(text, range.Start,
                                                  range.End)
                });
            }
        }
        return out;
    }

    static snippet(text, start, end) {
        const from = Math.max(0, start - 24);
        const to = Math.min(text.length, end + 24);
        let body = text.slice(from, to).split("\n").join(" ")
                       .split("\t").join(" ");
        while (body.indexOf("  ") >= 0)
            body = body.split("  ").join(" ");
        return (from > 0 ? "…" : "") + body + (to < text.length ? "…" : "");
    }

    static review(document, language, actions) {
        const dlg = new SpellingForm();
        dlg.document = document;
        dlg.language = typeof language === "string" ? language : "";
        dlg.actions = actions || {};
        dlg.Modal = true;
        dlg.Issues.Items = [];
        dlg.Issues.Index = -1;
        dlg.Hint.Text = Locale.Text("Double-click a word to show its region.");
        dlg.refresh();
        dlg.Show();
        Timer.After(60, () => {
            if (dlg.issues.length)
                dlg.Issues.SetFocus();
            else
                dlg.BtnClose.SetFocus();
        });
        return dlg;
    }

    selected() {
        const at = this.Issues.Index;
        return this.issues && at >= 0 && at < this.issues.length
             ? this.issues[at] : null;
    }

    refresh(keep) {
        const ready = PaperSpell.ready(this.language);
        const issues = ready ? SpellingForm.issues(this.document,
                                                   this.language) : [];
        this.issues = issues;
        this.Summary.Text = !ready
            ? Locale.Text("No spelling dictionary is installed")
            : issues.length
              ? Locale.Plural("{0} word to review",
                              "{0} words to review", issues.length)
              : Locale.Text("No misspellings found");
        this.Issues.Items = issues.map((issue) =>
            Locale.Text("{0} — page {1}, region {2}", issue.word,
                        issue.page, issue.index + 1));
        let at = keep === undefined ? 0 : keep;
        if (at >= issues.length)
            at = issues.length - 1;
        this.Issues.Index = at;
        this.details();
    }

    details() {
        const issue = this.selected();
        const ready = PaperSpell.ready(this.language);
        if (!issue) {
            this.Context.Text = ready
                ? Locale.Text("Select a word to review.")
                : Locale.Text("Install libspelling and a dictionary to check spelling.");
            this.suggestions = [];
            this.Suggestion.Items = [Locale.Text("No suggestions")];
            this.Suggestion.Index = 0;
            this.Suggestion.Enabled = false;
            this.BtnAdd.Enabled = false;
            this.BtnIgnore.Enabled = false;
            this.BtnReplace.Enabled = false;
            this.BtnGo.Enabled = false;
            return;
        }
        this.Context.Text = Locale.Text("“{0}” — page {1}, region {2}\n{3}",
                                        issue.word, issue.page,
                                        issue.index + 1, issue.context);
        this.suggestions = PaperSpell.corrections(issue.word, this.language)
            .filter((one) => typeof one === "string" && one).slice(0, 10);
        this.Suggestion.Items = this.suggestions.length
            ? this.suggestions : [Locale.Text("No suggestions")];
        this.Suggestion.Index = 0;
        this.Suggestion.Enabled = this.suggestions.length > 0;
        this.BtnAdd.Enabled = ready;
        this.BtnIgnore.Enabled = ready;
        this.BtnReplace.Enabled = this.suggestions.length > 0 &&
                                  !!this.actions.onReplace;
        this.BtnGo.Enabled = true;
    }

    Issues_Select() {
        this.Hint.Text = "";
        this.details();
    }

    Issues_Activate() {
        this.BtnGo_Click();
    }

    BtnAdd_Click() {
        const issue = this.selected();
        if (!issue || !PaperSpell.ready(this.language))
            return;
        const at = this.Issues.Index;
        try {
            PaperSpell.add(issue.word, this.language);
        } catch (error) {
            this.Hint.Text = String(error.message || error);
            return;
        }
        this.refresh(at);
        this.Hint.Text = Locale.Text("Added “{0}” to the dictionary",
                                     issue.word);
    }

    BtnIgnore_Click() {
        const issue = this.selected();
        if (!issue || !PaperSpell.ready(this.language))
            return;
        const at = this.Issues.Index;
        try {
            PaperSpell.ignore(issue.word, this.language);
        } catch (error) {
            this.Hint.Text = String(error.message || error);
            return;
        }
        this.refresh(at);
        this.Hint.Text = Locale.Text("Ignored “{0}” for this session",
                                     issue.word);
    }

    BtnReplace_Click() {
        const issue = this.selected();
        if (!issue || !this.actions || !this.actions.onReplace ||
            !this.suggestions || !this.suggestions.length)
            return;
        const choice = this.suggestions[this.Suggestion.Index];
        if (!choice)
            return;
        const answer = this.actions.onReplace(issue, choice);
        if (!answer || !answer.ok) {
            this.Hint.Text = answer && answer.message
                           ? answer.message
                           : Locale.Text("Could not replace the word");
            return;
        }
        this.refresh(this.Issues.Index);
        this.Hint.Text = Locale.Text("Replaced “{0}” with “{1}”",
                                     issue.word, choice);
    }

    BtnGo_Click() {
        const issue = this.selected();
        if (!issue)
            return;
        const go = this.actions ? this.actions.onGo : null;
        this.Close();
        if (go)
            go(issue);
    }

    BtnClose_Click() { this.Close(); }
}
