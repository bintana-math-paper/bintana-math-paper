/*
 * PaperWatch -- the sidebar's Watch tab: a short list of names or
 * expressions kept in view while the rest of the paper is edited.  The list
 * is a view of the window, kept in Settings and never in the .mpaper; each
 * pass evaluates it against the paper's definitions and hands back the rows.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 */
"use strict";

export class PaperWatch {

    static normalize(source) {
        let text = String(source === undefined || source === null
                          ? "" : source).trim();
        if (!text)
            return "";
        text = Engine.expression(text);
        return text.trim();
    }

    static load(form) {
        form.watches = [];
        let saved = [];
        try {
            saved = Settings.Get("watches", []);
        } catch (error) {
            saved = [];
        }
        if (!Array.isArray(saved))
            return;
        for (let i = 0; i < saved.length; i++) {
            const source = PaperWatch.normalize(saved[i]);
            if (source && form.watches.indexOf(source) < 0)
                form.watches.push(source);
        }
    }

    static save(form) {
        form.savePreference("watches", form.watches.slice());
    }

    static build(form) {
        if (!form.WatchHost)
            return;
        form.watchResults = new Map();
        form.watchInputs = "";
        form.watchSignature = null;
        form.watchCompletionKey = null;
        form.watchRows = [];
        PaperWatch.load(form);

        const addRow = new Panel();
        addRow.Name = "WatchAddRow";
        addRow.Arrangement = "Horizontal";
        addRow.Spacing = 4;
        addRow.HAlign = "Fill";
        addRow.HExpand = true;

        const input = new TextBox();
        input.Name = "WatchInput";
        input.Placeholder = Locale.Text("Watch an expression…");
        input.Tooltip = Locale.Text("A name or expression kept in view as the paper changes");
        input.AccessibleName = Locale.Text("Watch an expression");
        input.ActivatesDefault = false;
        input.HAlign = "Fill";
        input.HExpand = true;
        input.On("Activate", () => PaperWatch.addFromInput(form));
        addRow.Add(input);
        form.watchInput = input;

        const add = new Button();
        add.Name = "WatchAdd";
        add.Icon = "list-add-symbolic";
        add.Style = "flat";
        add.Tooltip = Locale.Text("Add to Watch");
        add.AccessibleName = Locale.Text("Add to Watch");
        add.On("Click", () => PaperWatch.addFromInput(form));
        addRow.Add(add);
        form.watchAdd = add;
        form.WatchHost.Add(addRow);

        const selected = new Button();
        selected.Name = "WatchSelected";
        selected.Text = Locale.Text("Add selected formula");
        selected.Ellipsize = true;
        selected.HAlign = "Fill";
        selected.HExpand = true;
        selected.Tooltip = Locale.Text("Select a formula on the sheet first");
        selected.AccessibleName = Locale.Text("Add selected formula to Watch");
        selected.On("Click", () => PaperWatch.addSelection(form));
        form.WatchHost.Add(selected);
        form.watchSelected = selected;

        const empty = new Label();
        empty.Text = Locale.Text("No watched expressions. Add a name or expression above.");
        empty.Style = "dim-label";
        empty.Wrap = true;
        empty.HAlign = "Fill";
        empty.HExpand = true;
        form.WatchHost.Add(empty);
        form.watchEmpty = empty;

        const rows = new Panel();
        rows.Name = "WatchRows";
        rows.Arrangement = "Vertical";
        rows.Spacing = 6;
        rows.HAlign = "Fill";
        rows.HExpand = true;
        form.WatchHost.Add(rows);
        form.watchRowsHost = rows;

        PaperWatch.update(form);
    }

    /* A watch expression as a name to go to: the first name it writes that
     * this paper defines, so `payment*12` goes to payment. */
    static definitionName(form, source) {
        const text = PaperWatch.normalize(source);
        if (!text || !form || !form.file.document)
            return "";
        const names = Engine.namesIn(text);
        for (let i = 0; i < names.length; i++)
            if (form.definitionRegion(names[i]))
                return names[i];
        return "";
    }

    static goTo(form, source) {
        const name = PaperWatch.definitionName(form, source);
        if (!name) {
            form.Status.Text = Locale.Text("{0} is not defined in this paper",
                                           source);
            return;
        }
        form.goToDefinition(name);
    }

    static show(form) {
        if (!form)
            return;
        form.showSideTab(3);
        PaperWatch.update(form);
        if (form.watchInput)
            form.watchInput.SetFocus();
    }

    /* The paper's names first, then the catalogue's functions, units and
     * constants: the Watch field completes them through TextBox.Completion. */
    static completions(form) {
        const words = [];
        const add = (word) => {
            const text = String(word === undefined || word === null
                                ? "" : word).trim();
            if (text && words.indexOf(text) < 0)
                words.push(text);
        };
        if (form && form.file && form.file.document) {
            for (const region of Engine.definers(form.file.document)) {
                let definition = null;
                try {
                    definition = Engine.definition(region.source || "");
                } catch (error) {
                    continue;
                }
                if (!definition || definition.unit)
                    continue;
                if (definition.names) {
                    for (const name of definition.names)
                        add(name);
                    continue;
                }
                const base = Engine.baseName(definition.name);
                add(base);
                if (!Engine.parameters(definition.name).length &&
                    definition.name !== base)
                    add(definition.name);
            }
        }
        for (const word of Catalog.completionWords(null))
            add(word);
        return words;
    }

    static refreshCompletions(form) {
        if (!form || !form.watchInput)
            return;
        const key = form.file && form.file.document
                  ? Engine.definitionKey(form.file.document) : "";
        if (form.watchCompletionKey === key)
            return;
        form.watchCompletionKey = key;
        form.watchInput.Completion = PaperWatch.completions(form);
    }

    /* The watchable expression of every selected region, once each. */
    static selectedSources(form) {
        const sources = [];
        if (!form || !form.file || !form.file.document)
            return sources;
        const indices = form.selectedIndices ? form.selectedIndices() : [];
        for (let i = 0; i < indices.length; i++) {
            const region = form.file.document.regions[indices[i]];
            const source = PaperWatch.sourceFor(region);
            if (source && sources.indexOf(source) < 0)
                sources.push(source);
        }
        return sources;
    }

    static addSelection(form) {
        const sources = PaperWatch.selectedSources(form);
        if (!sources.length) {
            form.Status.Text = Locale.Text(
                "Select a formula on the sheet to watch");
            return false;
        }
        if (PaperWatch.addSources(form, sources))
            return true;
        PaperWatch.show(form);
        form.Status.Text = sources.length === 1
            ? Locale.Text("{0} is already watched", sources[0])
            : Locale.Text("The selected formulas are already watched");
        return false;
    }

    static addSources(form, sources) {
        if (!form)
            return false;
        const fresh = [];
        for (let i = 0; i < (sources || []).length; i++) {
            const text = PaperWatch.normalize(sources[i]);
            if (!text || form.watches.indexOf(text) >= 0 ||
                fresh.indexOf(text) >= 0)
                continue;
            fresh.push(text);
        }
        if (!fresh.length)
            return false;
        for (let i = 0; i < fresh.length; i++)
            form.watches.push(fresh[i]);
        PaperWatch.save(form);
        if (form.file.document)
            form.recalculate();
        form.showSideTab(3);
        form.watchSignature = null;
        PaperWatch.update(form);
        form.Status.Text = fresh.length === 1
            ? Locale.Text("Watching {0}", fresh[0])
            : Locale.Text("Watching {0} expressions", fresh.length);
        if (form.watchInput)
            form.watchInput.SetFocus();
        return true;
    }

    static addFromInput(form) {
        const source = form.watchInput ? form.watchInput.Text : "";
        if (PaperWatch.add(form, source)) {
            if (form.watchInput) {
                form.watchInput.Text = "";
                form.watchInput.SetFocus();
            }
        }
    }

    static add(form, source) {
        if (!form)
            return false;
        const text = PaperWatch.normalize(source);
        if (!text) {
            form.Status.Text = Locale.Text("Type a name or expression to watch");
            PaperWatch.show(form);
            return false;
        }
        if (form.watches.indexOf(text) >= 0) {
            form.Status.Text = Locale.Text("{0} is already watched", text);
            PaperWatch.show(form);
            return false;
        }
        return PaperWatch.addSources(form, [text]);
    }

    static remove(form, source) {
        if (!form || !form.watches)
            return;
        const at = form.watches.indexOf(source);
        if (at < 0)
            return;
        form.watches.splice(at, 1);
        if (form.watchResults)
            form.watchResults.delete(source);
        PaperWatch.save(form);
        form.Status.Text = Locale.Text("Stopped watching {0}", source);
        PaperWatch.update(form);
    }

    static reset(form) {
        if (!form)
            return;
        form.watchResults = new Map();
        form.watchInputs = "";
        form.watchSignature = null;
        form.watchCompletionKey = null;
        if (form.watchInput)
            form.watchInput.Text = "";
        PaperWatch.update(form);
    }

    static applyResults(form, results) {
        if (!form || !form.watchRowsHost)
            return;
        const map = new Map();
        if (Array.isArray(results))
            for (let i = 0; i < results.length; i++) {
                const entry = results[i];
                if (!entry || typeof entry.source !== "string")
                    continue;
                map.set(entry.source, {
                    source: entry.source,
                    text: typeof entry.text === "string" ? entry.text : "",
                    approximate: entry.approximate === true,
                    error: typeof entry.error === "string" ? entry.error : ""
                });
            }
        form.watchResults = map;
        form.watchInputs = form.runner && form.file && form.file.document
                         ? form.runner.passInputs() : "";
        PaperWatch.update(form);
    }

    static valueText(entry) {
        if (entry.error)
            return Locale.Text("Error: {0}", entry.error);
        const text = entry.text || "";
        if (!text)
            return "—";
        return entry.approximate ? "≈ " + text : text;
    }

    static update(form) {
        if (!form || !form.watchRowsHost)
            return;
        const list = form.watches || [];
        const results = form.watchResults || new Map();
        const inputs = form.watchInputs || "";
        const hasPaper = !!(form.file && form.file.document);
        const current = hasPaper && form.runner ? form.runner.passInputs() : "";
        const stale = hasPaper && inputs !== "" && inputs !== current;
        const entries = [];
        for (let i = 0; i < list.length; i++) {
            const source = list[i];
            const result = results.get(source) || null;
            entries.push({ source: source, result: result,
                           stale: stale && !!result });
        }
        PaperWatch.refreshCompletions(form);
        if (form.watchSelected) {
            const selected = PaperWatch.selectedSources(form);
            const enabled = selected.length > 0;
            if (form.watchSelected.Enabled !== enabled)
                form.watchSelected.Enabled = enabled;
            const tip = enabled
                      ? Locale.Text("Watch the selected formula: {0}",
                                    selected.join(", "))
                      : Locale.Text("Select a formula on the sheet first");
            if (form.watchSelected.Tooltip !== tip)
                form.watchSelected.Tooltip = tip;
        }
        const signature = JSON.stringify([hasPaper, stale, entries]);
        if (form.watchSignature === signature)
            return;
        form.watchSignature = signature;
        form.watchStale = stale;
        form.watchRows = [];

        form.watchRowsHost.Clear();
        for (let i = 0; i < entries.length; i++) {
            const entry = entries[i];
            const row = new Panel();
            row.Arrangement = "Vertical";
            row.Spacing = 0;
            row.HAlign = "Fill";
            row.HExpand = true;

            const top = new Panel();
            top.Arrangement = "Horizontal";
            top.Spacing = 2;
            top.HAlign = "Fill";
            top.HExpand = true;

            const expression = new Label();
            expression.Text = entry.source;
            expression.Ellipsize = true;
            expression.HAlign = "Fill";
            expression.HExpand = true;
            expression.VAlign = "Center";
            expression.Cursor = "Hand";
            expression.Tooltip = Locale.Text("Go to the region that defines this watch");
            expression.AccessibleName = Locale.Text("Watch {0}", entry.source);
            expression.On("MouseDown", (x, y, button) => {
                if (button === 1)
                    PaperWatch.goTo(form, entry.source);
            });
            top.Add(expression);

            const remove = new Button();
            remove.Icon = "window-close-symbolic";
            remove.Style = "flat";
            remove.Width = 26;
            remove.Height = 24;
            remove.Tooltip = Locale.Text("Stop watching this expression");
            remove.AccessibleName = Locale.Text("Stop watching {0}", entry.source);
            remove.On("Click", () => PaperWatch.remove(form, entry.source));
            top.Add(remove);
            row.Add(top);

            const value = new Label();
            let style = "";
            if (!hasPaper) {
                value.Text = Locale.Text("No paper open");
                style = "dim-label";
            } else if (!entry.result) {
                value.Text = Locale.Text("Calculating…");
                style = "dim-label";
            } else {
                value.Text = PaperWatch.valueText(entry.result);
                if (entry.result.error)
                    style = "error";
                else if (entry.stale)
                    style = "dim-label";
            }
            value.Style = style;
            value.Ellipsize = true;
            value.HAlign = "Fill";
            value.HExpand = true;
            value.Selectable = true;
            value.Tooltip = entry.stale
                          ? Locale.Text("Needs Calculate (F9)")
                          : value.Text;
            row.Add(value);
            form.watchRowsHost.Add(row);
            form.watchRows.push({
                source: entry.source, row: row, expression: expression,
                value: value, remove: remove, stale: entry.stale,
                error: entry.result ? entry.result.error : ""
            });
        }

        const showEmpty = entries.length === 0;
        form.watchEmpty.Visible = showEmpty;
        if (showEmpty) {
            form.watchEmpty.Text = !hasPaper
                ? Locale.Text("Open a paper to evaluate watched expressions.")
                : Locale.Text("No watched expressions. Add a name or expression above.");
            form.watchEmpty.Style = "dim-label";
        }
        form.watchRowsHost.Visible = !showEmpty;
    }

    /* The expression a math region would add to Watch: a defined name, an
     * element of one, or the formula without its trailing `=`. */
    static sourceFor(region) {
        if (!region || region.type !== "math")
            return "";
        const source = String(region.source || "").trim();
        if (!source)
            return "";
        let definition = null;
        try {
            definition = Engine.definition(source);
        } catch (error) {
            definition = null;
        }
        if (definition) {
            if (definition.unit || Engine.parameters(definition.name).length)
                return "";
            return definition.name.split(",")[0].trim();
        }
        return PaperWatch.normalize(source);
    }

    static watchRegion(form, region) {
        const source = PaperWatch.sourceFor(region);
        if (!source) {
            form.Status.Text = Locale.Text("This formula has nothing to watch");
            return false;
        }
        return PaperWatch.add(form, source);
    }
}
