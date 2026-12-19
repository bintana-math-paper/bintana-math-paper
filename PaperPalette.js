/*
 * PaperPalette -- the sidebar's math palette: its folding groups, filter,
 * wrapping flow, insert action and the format bar's follow of the
 * selection.  Each function takes the window as `form`; the window keeps
 * methods of the same names.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 */
"use strict";

export class PaperPalette {

    static buildPalette(form) {
        form.paletteFlows = [];
        const search = new TextBox();
        search.Placeholder = Locale.Text("Filter the palette");
        search.Tooltip = Locale.Text("Show the buttons whose label or description matches");
        search.AccessibleName = Locale.Text("Filter the palette");
        search.On("Change", () => form.filterPalette(search.Text));
        form.PaletteHost.Add(search);
        form.paletteSearch = search;
        const groups = Catalog.palette;
        const open = ["Calculator", "Evaluation", "Calculus", "Greek"];
        for (let g = 0; g < groups.length; g++) {
            const section = new Expander();
            section.Text = groups[g].name;
            section.Style = "heading";
            section.Expanded = open.indexOf(groups[g].name) >= 0;
            /* **A Flow, and the tab's one Scroller is around the whole
             * palette.** A Flow does not scroll itself (the runtime's
             * `build_flow` is the flow box, nothing else); in an Expander's
             * Fixed slot it is given the width it asks for, so it is told the
             * sidebar's own (`fitPalette`). */
            const flow = new Flow();
            flow.Style = "body";
            flow.ColumnSpacing = 2;
            flow.RowSpacing = 2;
            flow.Width = form.paletteWidth();
            const entry = { flow: flow, section: section, items: [] };
            form.paletteFlows.push(entry);
            section.On("Toggle", () => form.fitPalette());
            for (let k = 0; k < groups[g].buttons.length; k++) {
                const spec = groups[g].buttons[k];
                const button = new Button();
                button.Text = spec.label;
                button.Tooltip = spec.tip;
                button.Focusable = false;
                button.Style = "flat";
                button.HAlign = "Start";
                button.Height = 28;
                button.Width = 48;
                button.On("Click", () => form.paletteInsert(spec.insert));
                flow.Add(button);
                entry.items.push({ button: button, spec: spec });
            }
            section.Add(flow);
            form.PaletteHost.Add(section);
        }
        form.fitPalette();
    }

    /* **The search shows the buttons whose label, tooltip or insert text
     * matches**, and opens the group that has one; clearing it puts the
     * groups and their folds back. */
    static filterPalette(form, text) {
        if (!form.paletteFlows)
            return;
        const query = String(text || "").trim().toLowerCase();
        for (const entry of form.paletteFlows) {
            let shown = 0;
            for (const item of entry.items) {
                const hay = (item.spec.label + " " + item.spec.tip + " " +
                             item.spec.insert).toLowerCase();
                const match = !query || hay.indexOf(query) >= 0;
                if (item.button.Visible !== match)
                    item.button.Visible = match;
                if (match)
                    shown++;
            }
            const visible = shown > 0;
            if (entry.section.Visible !== visible)
                entry.section.Visible = visible;
            if (query) {
                if (entry.wasExpanded === undefined)
                    entry.wasExpanded = entry.section.Expanded;
                if (visible && !entry.section.Expanded)
                    entry.section.Expanded = true;
            } else if (entry.wasExpanded !== undefined) {
                entry.section.Expanded = entry.wasExpanded;
                entry.wasExpanded = undefined;
            }
        }
        form.fitPalette();
        Timer.After(0, () => form.measurePalette());
    }

    /* How wide a palette flow is: the sidebar less its scrollbar and the
     * expander's own margin. */
    static paletteWidth(form) {
        return Math.max(80, Math.round(form.sidebarWidth) - 26);
    }

    /* The Expanders hold Fixed slots, so a flow is told the width of the
     * sidebar when it changes (`watchPalette`); its height is measured after
     * it is laid out (`measurePalette`).  One Scroller for the whole tab,
     * never one per group. */
    static fitPalette(form, width) {
        if (!form.paletteFlows)
            return;
        const content = width === undefined
                      ? form.paletteWidth()
                      : Math.max(80, Math.round(width) - 26);
        for (const entry of form.paletteFlows)
            if (entry.flow.Width !== content)
                entry.flow.Width = content;
    }

    /* **The Expander's slot is a Fixed, so it does not ask a Flow for its
     * height-for-width.**  The Flow is laid out at the width it was given,
     * and the height it settled on is then the room the section asks for --
     * reading it afterwards is the only measurement that knows how many rows
     * the wrapping made. */
    static measurePalette(form) {
        if (!form.paletteFlows)
            return;
        for (const entry of form.paletteFlows) {
            let total = 0;
            if (entry.section.Expanded) {
                const height = entry.flow.Bounds().Height;
                if (!(height > 0))
                    continue;
                total = height + 24;
            }
            if (entry.section.Height !== total)
                entry.section.Height = total;
        }
    }

    /* The divider moved: the flows take the width the sidebar has now. */
    static watchPalette(form) {
        const width = Math.round(form.Workspace.Position);
        if (!form.sidebarVisible || width <= 0)
            return;
        if (width !== form.paletteAt) {
            form.paletteAt = width;
            form.fitPalette(width);
        }
        form.measurePalette();
    }

    /* A palette button, an Insert dialog's choice or a menu's Greek letter.
     * With a formula open it goes into the formula; with prose open a letter
     * or a symbol goes into the prose; otherwise a new math region starts at
     * the crosshair (or under the last region) with it, as Mathcad does. */
    static paletteInsert(form, insert) {
        if (!form.canEdit()) return;
        if (!form.file.document || !insert)
            return;
        if (insert === "@plot") {
            form.addRegion("plot");
            return;
        }
        if (insert === "@function") {
            form.insertFunction();
            return;
        }
        if (insert === "@unit") {
            form.insertUnit();
            return;
        }
        if (insert === "@matrix") {
            form.insertMatrix();
            return;
        }
        if (form.session.inlineMath) {
            const view = form.session.inlineMath.view;
            if (view.paletteAction && view.paletteAction(insert)) {
                if (view.SetFocusHere)
                    view.SetFocusHere();
                return;
            }
        }
        if (form.session.edit) {
            const view = form.session.edit.view;
            if (view.paletteAction && view.paletteAction(insert))
                return;
            if (form.session.edit.text) {
                form.Status.Text = Locale.Text("That goes in a formula, not in prose");
                return;
            }
        }
        if (!form.session.edit)
            form.newMathWith(Catalog.templateOf(insert));
    }

    /* A new math region holding `template`, at the crosshair when there is
     * one, else under the last region, opened in the editor. */
    static newMathWith(form, template) {
        if (!template)
            return;
        let data;
        if (form.session.insert) {
            const point = form.session.insert;
            form.session.insert = null;
            const page = form.pageSize();
            const margins = form.pageMargins();
            const x = Math.max(0, Math.min(page.width - margins.right - 120, point.x));
            const y = Math.max(Document.contentTop(form.file.document),
                               Math.min(page.height - 80, point.y));
            data = form.newMathData({
                type: "math", source: "", page: point.page, x: x, y: y,
                width: Math.max(120, page.width - x - margins.right),
                height: 30 });
            form.flushEdits();
            form.file.document.regions.push(data);
        } else {
            form.flushEdits();
            data = form.placeNewRegion(
                form.newMathData({ type: "math", source: "" }));
            form.file.document.regions.push(data);
        }
        form.rebuild();
        form.recalculate();
        form.file.dirty = true;
        form.commit("Add a region");
        /* found again: the rebuild may have dropped a page anchor before it */
        const index = form.file.document.regions.indexOf(data);
        if (index < 0)
            return;
        form.pageSelection = index;
        form.startSheetEdit(index);
        if (form.session.edit && form.session.edit.view.insertTemplate)
            form.session.edit.view.insertTemplate(template);
    }

    /* The format bar follows the selection: text style, bold, italic,
     * underline, strike, lists, colour and alignment for prose; the result
     * format for a formula. */
    static updatePalette(form) {
        if (!form.file.document)
            return;
        const index = form.session.edit ? form.session.edit.index : form.pageSelection;
        const region = index >= 0 && index < form.file.document.regions.length
                     ? form.file.document.regions[index] : null;
        const text = !!region && region.type === "text";
        const math = !!region && region.type === "math";
        /* a table takes a text style, bold, italic, colours and alignment:
         * its selected cells while it is edited, all of them otherwise */
        const table = !!region && region.type === "table" && form.canEdit();
        form.syncingFormatBar = true;
        form.FmtStyle.Enabled = text || table;
        for (const button of [form.FmtBold, form.FmtItalic, form.FmtUnderline, form.FmtStrike,
                              form.FmtSuperscript, form.FmtSubscript,
                              form.FmtList, form.FmtNumbers, form.FmtMath, form.FmtColor,
                              form.FmtHighlight, form.FmtLink, form.FmtAlignLeft, form.FmtAlignCenter,
                              form.FmtAlignRight, form.FmtAlignJustify])
            button.Enabled = text;
        if (table) {
            for (const button of [form.FmtBold, form.FmtItalic, form.FmtColor, form.FmtHighlight,
                                  form.FmtAlignLeft, form.FmtAlignCenter, form.FmtAlignRight])
                button.Enabled = true;
            const names = Document.textStyleNames(form.file.document.textStyles);
            form.FmtStyle.Items = Document.textStyleLabels(names);
            const at = names.indexOf(region.style || "body");
            form.FmtStyle.Index = at >= 0 ? at : names.indexOf("body");
            const edit = form.session.edit && form.session.edit.table && form.session.edit.view
                       ? form.session.edit.view.edit : null;
            const cell = edit && edit.rows[edit.row] ? edit.rows[edit.row][edit.column] : null;
            const look = Tabular.look(cell);
            form.FmtColor.Value = look.color || "";
            form.FmtHighlight.Value = look.background || "";
        } else if (text) {
            const names = Document.textStyleNames(form.file.document.textStyles);
            form.FmtStyle.Items = Document.textStyleLabels(names);
            const at = names.indexOf(region.style || "body");
            form.FmtStyle.Index = at >= 0 ? at : names.indexOf("body");
            let edit = null;
            if (form.session.edit && form.session.edit.text && form.session.edit.view)
                edit = form.session.edit.view.edit;
            if (!edit)
                edit = new TextEdit(region.source || "", region.rich === true);
            if (!form.session.edit || !form.session.edit.text) {
                edit.selectAll();
            }
            form.FmtColor.Value = edit.activeColor("color");
            form.FmtHighlight.Value = edit.activeColor("bg");
        } else {
            form.FmtColor.Value = "";
            form.FmtHighlight.Value = "";
        }
        form.formatColor = Rich.color(form.FmtColor.Value);
        form.formatHighlight = Rich.color(form.FmtHighlight.Value);
        form.FmtResult.Enabled = math;
        if (math) {
            const modes = ["general", "decimal", "scientific", "engineering"];
            const format = region.format ? ResultFormat.of(region.format) : null;
            form.FmtResult.Index = format ? Math.max(0, modes.indexOf(format.mode)) : 0;
        }
        const styleNames = Document.regionStyleNames(form.file.document);
        const selectable = !!region && region.type !== "pagebreak" &&
                           !form.session.edit && form.canEdit();
        const matched = selectable
            ? Document.regionStyleForRegion(form.file.document, region) : "";
        const hasFrame = selectable &&
                         !!Document.frameValue(region.frame);
        const styleItems = ["No frame"];
        let customIndex = -1;
        if (hasFrame && !matched) {
            customIndex = styleItems.length;
            styleItems.push("(custom)");
        }
        for (let i = 0; i < styleNames.length; i++)
            styleItems.push(styleNames[i]);
        form.FmtRegionStyle.Items = styleItems;
        form.FmtRegionStyle.Tooltip =
            Locale.Text("Frame style: borders, shading and padding");
        form.FmtRegionStyle.Enabled = selectable;
        if (!selectable)
            form.FmtRegionStyle.Index = 0;
        else if (matched)
            form.FmtRegionStyle.Index = styleItems.indexOf(matched);
        else if (hasFrame)
            form.FmtRegionStyle.Index = customIndex;
        else
            form.FmtRegionStyle.Index = 0;
        const multi = !form.session.edit &&
                      form.selectedIndices().length > 1;
        for (const button of [form.FmtRegionLeft, form.FmtRegionCenter,
                              form.FmtRegionRight, form.FmtRegionTop,
                              form.FmtRegionMiddle, form.FmtRegionBottom,
                              form.FmtRegionDistributeH,
                              form.FmtRegionDistributeV]) {
            button.Visible = multi;
            button.Enabled = multi && form.canEdit();
        }
        form.syncingFormatBar = false;
    }
}
