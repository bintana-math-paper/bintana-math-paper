/*
 * PaperContext -- the region context menu and the settings dialogs it
 * opens: display only, linear source, LaTeX/MathML import, facts, steps,
 * conversion, tags, matrix and parameter tools, copy result, moving a
 * region to another page, text alignment, borders/region styles, copy/paste
 * format, region settings and align/distribute.
 * Each function takes the window as `form`; the window keeps methods of the
 * same names.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 */
"use strict";

export class PaperContext {

    static buildPageMenu(form) {
        const index = form.pageSelection;
        const region = index >= 0 && index < form.file.document.regions.length
                     ? form.file.document.regions[index] : null;
        const items = [];
        if (!region) {
            items.push({ name: "MnuCtxPaste", text: Locale.Text("Paste a region") });
            items.push({ separator: true });
            items.push({ name: "MnuCtxDoc",
                         text: Locale.Text("Document properties…") });
        } else if (region.locked === true) {
            items.push({ name: "MnuCtxUnprotect", text: Locale.Text("Unprotect region") });
            if (region.type === "math" && PaperWatch.sourceFor(region))
                items.push({ name: "MnuCtxWatch", text: Locale.Text("Watch") });
            items.push({ separator: true });
            if (region.result || region.latex)
                items.push({ name: "MnuCtxCopyResult", text: Locale.Text("Copy result") });
            items.push({ name: "MnuCtxCopy", text: Locale.Text("Copy this region") });
            if (form.selectedIndices().length) {
                items.push({ separator: true });
                items.push({ name: "MnuCtxExport", text: Locale.Text("Export selection"),
                             children: [
                    { name: "MnuCtxExportSelectionPng",
                      text: Locale.Text("As PNG…") },
                    { name: "MnuCtxExportSelectionPdf",
                      text: Locale.Text("As PDF…") }
                ] });
            }
        } else {
            const text = region.type === "text";
            const math = region.type === "math";
            const geometry = Document.geometryOf(region);

            if (region.type === "pagebreak") {
                items.push({ name: "MnuCtxFacts", text: Locale.Text("What is this?") });
                items.push({ separator: true });
                items.push({ name: "MnuCtxDelete", text: Locale.Text("Remove empty page") });
                form.PageCanvas.Menu = items;
                return;
            }

            /* The first block is what a person does to the region itself:
             * edit or tune it, ask about it, take its result.  Everything
             * else belongs to a named submenu, so a formula's menu does not
             * grow into a column taller than the sheet. */
            /* a table's rows, columns and cells, at the cell clicked */
            if (region.type === "table") {
                items.push({ name: "MnuTblEdit", text: Locale.Text("Edit in place") });
                for (const item of PaperContext.tableItems(false, region))
                    items.push(item);
                items.push({ separator: true });
            }
            if (text && region.toc === true) {
                items.push({ name: "MnuCtxToc",
                             text: Locale.Text("Table of contents…") });
                items.push({ name: "MnuCtxTocUpdate",
                             text: Locale.Text("Update table of contents") });
            } else if (math || text)
                items.push({ name: "MnuCtxEdit", text: Locale.Text("Edit in place") });
            else if (region.type === "plot") {
                items.push({ name: "MnuCtxPlot", text: Locale.Text("Plot settings…") });
                if (RegionBounds.hasRegion(region.curves)) {
                    items.push({ name: "MnuCtxRegionIntegral",
                                 text: Locale.Text("Iterated integral"), children: [
                        { name: "MnuCtxIntegralY", text: Locale.Text("Integrate in y first (dy dx)") },
                        { name: "MnuCtxIntegralX", text: Locale.Text("Integrate in x first (dx dy)") }
                    ] });
                }
            }
            else if (region.type !== "separator")
                items.push({ name: "MnuCtxSettings", text: Locale.Text("Settings…") });
            if (math && typeof GiacFlow !== "undefined" && GiacFlow.Available)
                items.push({ name: "MnuCtxSteps", text: Locale.Text("Show steps") });
            if (math && PaperWatch.sourceFor(region))
                items.push({ name: "MnuCtxWatch", text: Locale.Text("Watch") });
            if (math && PaperControls.scalarFor(region))
                items.push({ name: "MnuCtxControl", text: Locale.Text("Add control…") });
            if (math && region.failure === "crash")
                items.push({ name: "MnuCtxAgent", text: Locale.Text("Copy for an agent") });
            if (region.type === "image")
                items.push({ name: "MnuCtxCrop", text: Locale.Text("Crop…") });
            if (region.type !== "separator")
                items.push({ name: "MnuCtxFacts", text: Locale.Text("What is this?") });
            if (region.result || region.latex)
                items.push({ name: "MnuCtxCopyResult", text: Locale.Text("Copy result") });
            if (Latex.result(region) && Latex.result(region) !== region.result)
                items.push({ name: "MnuCtxCopyLatex",
                             text: Locale.Text("Copy result as LaTeX") });

            items.push({ separator: true });

            if (math) {
                const formula = [
                    { name: "MnuCtxResult", text: Locale.Text("Result format…") },
                    { name: "MnuCtxDisplay",
                      text: region.evaluate === false
                          ? Locale.Text("Evaluate again")
                          : Locale.Text("Display only") },
                    { separator: true },
                    { name: "MnuCtxSource", text: Locale.Text("Linear source…") },
                    { name: "MnuCtxFromLatex", text: Locale.Text("From LaTeX…") },
                    { name: "MnuCtxFromMathml", text: Locale.Text("From MathML…") }
                ];
                if (Engine.resultUnit(region.result) &&
                    Engine.resultQuantity(region.result))
                    formula.push({ name: "MnuCtxConvert", text: Locale.Text("Convert to…") });
                const view = form.views.at(index);
                formula.push({ name: "MnuCtxPick",
                               text: view && view.picked
                                   ? Locale.Text("Do not pick for copy")
                                   : Locale.Text("Pick for copy") });
                const tools = form.mathTools(region);
                if (tools.matrix) {
                    formula.push({ name: "MnuCtxMatrixTools", text: Locale.Text("Matrix"),
                                   children: [
                        { name: "MnuCtxRowAdd", text: Locale.Text("Add a row") },
                        { name: "MnuCtxRowDel", text: Locale.Text("Remove the last row") },
                        { name: "MnuCtxColAdd", text: Locale.Text("Add a column") },
                        { name: "MnuCtxColDel", text: Locale.Text("Remove the last column") }
                    ] });
                }
                if (tools.function) {
                    formula.push({ name: "MnuCtxFunctionTools", text: Locale.Text("Function"),
                                   children: [
                        { name: "MnuCtxArgAdd", text: Locale.Text("Add a parameter") },
                        { name: "MnuCtxArgDel", text: Locale.Text("Remove the last parameter") }
                    ] });
                }
                items.push({ name: "MnuCtxFormula", text: Locale.Text("Formula"),
                             children: formula });
            }

            if (text) {
                const textMenu = [
                    { name: "MnuCtxTextStyles", text: Locale.Text("Text styles…") }
                ];
                const continuation = [];
                if (typeof TextFlow !== "undefined") {
                    const previous = TextFlow.previousIndex(form.file.document,
                                                           index);
                    const next = TextFlow.nextIndex(form.file.document, index);
                    if (previous >= 0)
                        continuation.push({
                            name: "MnuCtxTextSeparate",
                            text: Locale.Text("Separate from previous region")
                        });
                    if (next >= 0)
                        continuation.push({
                            name: "MnuCtxTextUnlink",
                            text: Locale.Text("Stop continuation in region {0}",
                                              next + 1)
                        });
                    const selectedText = form.selectedIndices().filter((i) => {
                        const region = form.file.document.regions[i];
                        return region && region.type === "text" &&
                               region.toc !== true && region.style !== "title" &&
                               region.locked !== true;
                    });
                    if (selectedText.length >= 2) {
                        textMenu.push({ separator: true });
                        textMenu.push({ name: "MnuCtxTextJoin",
                                        text: Locale.Text("Join frames") });
                    }
                }
                if (continuation.length) {
                    textMenu.push({ separator: true });
                    textMenu.push.apply(textMenu, continuation);
                }
                textMenu.push({ separator: true });
                const formatting = [
                    { name: "MnuCtxBold", text: Locale.Text("Bold") },
                    { name: "MnuCtxItalic", text: Locale.Text("Italic") },
                    { name: "MnuCtxUnderline", text: Locale.Text("Underline") },
                    { name: "MnuCtxStrike", text: Locale.Text("Strikethrough") },
                    { separator: true },
                    { name: "MnuCtxSuperscript", text: Locale.Text("Superscript") },
                    { name: "MnuCtxSubscript", text: Locale.Text("Subscript") },
                    { separator: true },
                    { name: "MnuCtxBullets", text: Locale.Text("Bullet list") },
                    { name: "MnuCtxNumbers", text: Locale.Text("Numbered list") },
                    { separator: true },
                    { name: "MnuCtxColor", text: Locale.Text("Text color…") },
                    { name: "MnuCtxHighlight", text: Locale.Text("Highlight…") },
                    { name: "MnuCtxNoColor", text: Locale.Text("Remove text color") },
                    { name: "MnuCtxNoHighlight", text: Locale.Text("Remove highlight") },
                    { separator: true },
                    { name: "MnuCtxAlign", text: Locale.Text("Align text"), children: [
                        { name: "MnuCtxAlignLeft", text: Locale.Text("Left") },
                        { name: "MnuCtxAlignCenter", text: Locale.Text("Center") },
                        { name: "MnuCtxAlignRight", text: Locale.Text("Right") },
                        { name: "MnuCtxAlignJustify", text: Locale.Text("Justify") }
                    ] }
                ];
                textMenu.push.apply(textMenu, formatting);
                items.push({ name: "MnuCtxText", text: Locale.Text("Text"),
                             children: textMenu });
            }

            if (geometry && region.type !== "pagebreak") {
                const format = [
                    { name: "MnuCtxFrame",
                      text: Locale.Text("Borders and shading…") },
                    { name: "MnuCtxCopyFormat",
                      text: Locale.Text("Copy region format") },
                    { name: "MnuCtxApplyFormat",
                      text: Locale.Text("Paste region format") }
                ];
                const styleNames = Document.regionStyleNames(form.file.document);
                if (styleNames.length) {
                    const children = [];
                    const count = Math.min(12, styleNames.length);
                    for (let i = 0; i < count; i++)
                        children.push({ name: "MnuCtxRegionStyle" + (i + 1),
                                        text: styleNames[i] });
                    format.push({ name: "MnuCtxRegionStyles",
                                  text: Locale.Text("Apply frame style"),
                                  children: children });
                }
                items.push({ name: "MnuCtxRegionFormat", text: Locale.Text("Format"),
                             children: format });
            }

            if (geometry) {
                const selected = form.selectedIndices();
                items.push({ name: "MnuCtxRegions",
                             text: selected.length > 1
                                 ? Locale.Text("Align and distribute regions")
                                 : Locale.Text("Align nearby regions"),
                             children: [
                    { name: "MnuCtxRegionsLeft", text: Locale.Text("Left edges") },
                    { name: "MnuCtxRegionsCenter", text: Locale.Text("Horizontal centers") },
                    { name: "MnuCtxRegionsRight", text: Locale.Text("Right edges") },
                    { separator: true },
                    { name: "MnuCtxRegionsTop", text: Locale.Text("Top edges") },
                    { name: "MnuCtxRegionsMiddle", text: Locale.Text("Vertical centers") },
                    { name: "MnuCtxRegionsBottom", text: Locale.Text("Bottom edges") },
                    { separator: true },
                    { name: "MnuCtxDistributeH", text: Locale.Text("Distribute horizontally") },
                    { name: "MnuCtxDistributeV", text: Locale.Text("Distribute vertically") }
                ] });
            }

            const regionMenu = [];
            if (region.type !== "separator") {
                const tag = Document.tagValue(region.tag);
                regionMenu.push({ name: "MnuCtxTag",
                                  text: tag ? Locale.Text("Tag… (#{0})", tag)
                                            : Locale.Text("Tag…") });
            }
            if (geometry)
                regionMenu.push({ name: "MnuCtxPage", text: Locale.Text("Move to page…") });
            if (geometry)
                regionMenu.push({
                    name: "MnuCtxRepeat",
                    text: region.repeat === true
                        ? Locale.Text("Stop repeating")
                        : Locale.Text("Repeat on following pages")
                });
            regionMenu.push({ name: "MnuCtxSaveSnippet",
                              text: Locale.Text("Save selection as snippet…") });
            regionMenu.push({ name: "MnuCtxProtect", text: Locale.Text("Protect region") });
            items.push({ name: "MnuCtxRegion", text: Locale.Text("Region"),
                         children: regionMenu });

            items.push({ separator: true });
            if (form.selectedIndices().length) {
                items.push({ name: "MnuCtxExport", text: Locale.Text("Export selection"),
                             children: [
                    { name: "MnuCtxExportSelectionPng",
                      text: Locale.Text("As PNG…") },
                    { name: "MnuCtxExportSelectionPdf",
                      text: Locale.Text("As PDF…") }
                ] });
            }
            items.push({ name: "MnuCtxCopy", text: Locale.Text("Copy this region") });
            items.push({ name: "MnuCtxDuplicate", text: Locale.Text("Duplicate") });
            items.push({ name: "MnuCtxDelete", text: Locale.Text("Delete") });
        }
        form.PageCanvas.Menu = items;
    }

    static MnuCtxPaste_Click(form) { form.pasteRegion(); }
    static MnuCtxDoc_Click(form) { form.openDocumentProperties(); }
    static MnuCtxEdit_Click(form) {
        if (form.pageSelection >= 0)
            form.openRegionSettings(form.pageSelection);
    }
    static MnuCtxSettings_Click(form) {
        if (form.pageSelection >= 0)
            form.openRegionSettings(form.pageSelection);
    }
    static MnuCtxPlot_Click(form) {
        if (form.pageSelection >= 0)
            form.openRegionSettings(form.pageSelection);
    }
    static MnuCtxIntegralY_Click(form) {
        return PaperContext.addRegionIntegral(form, "y");
    }
    static MnuCtxIntegralX_Click(form) {
        return PaperContext.addRegionIntegral(form, "x");
    }

    /* The iterated integral of the selected plot's region: its bounds read
     * off the inequalities, inserted under the plot as a math region. */
    static addRegionIntegral(form, inner) {
        if (!form.canEdit())
            return;
        const region = PaperContext.selectedRegion(form);
        if (!region || region.type !== "plot")
            return;
        try {
            const bounds = RegionBounds.integral(region.curves || [], inner,
                                                 form.engine);
            PaperContext.addMathFrom(form, bounds.source, "Iterated integral", region);
            form.Status.Text = Locale.Text("Inserted the iterated integral");
        } catch (error) {
            form.Status.Text = Locale.Text("No iterated integral: {0}",
                                           error.message);
        }
    }
    static MnuCtxResult_Click(form) { form.MnuFormatResult_Click(); }
    static MnuCtxCrop_Click(form) {
        if (!form.canEdit()) return;
        if (form.pageSelection >= 0 &&
            form.file.document &&
            form.file.document.regions[form.pageSelection] &&
            form.refuseLocked(form.file.document.regions[form.pageSelection]))
            return;
        const index = form.pageSelection;
        if (!form.file.document || index < 0 ||
            index >= form.file.document.regions.length)
            return;
        const region = form.file.document.regions[index];
        const geometry = region && Document.geometryOf(region);
        if (!geometry || region.type !== "image") {
            form.Status.Text = Locale.Text("Select an image to crop");
            return;
        }
        form.session.drag = null;
        form.session.resize = null;
        form.session.crop = {
            index: index, page: geometry.page, drag: null,
            box: { x0: geometry.x, y0: geometry.y,
                   x1: geometry.x + geometry.width,
                   y1: geometry.y + geometry.height }
        };
        form.Status.Text = Locale.Text("Drag a crop edge or corner; Enter crops; Esc cancels");
        form.PageCanvas.Redraw();
    }
    static MnuCtxDisplay_Click(form) {
        if (!form.canEdit()) return;
        const index = form.pageSelection;
        if (!form.file.document || index < 0 ||
            index >= form.file.document.regions.length)
            return;
        const region = form.file.document.regions[index];
        if (!region || region.type !== "math")
            return;
        form.flushEdits();
        if (region.evaluate === false)
            delete region.evaluate;
        else
            region.evaluate = false;
        form.recalculate();
        form.file.dirty = true;
        form.commit(region.evaluate === false ? "Display only"
                                              : "Evaluate again");
        form.updateSelectionInfo();
        form.updateStatus();
    }
    static MnuCtxSource_Click(form) {
        const index = form.pageSelection;
        const region = form.selectedRegion();
        if (!region || region.type !== "math")
            return;
        AskText.Prompt("Linear source", (text) => {
            form.setMathSource(index, text, "Edit the linear source");
        }, { Title: "Linear source", Initial: region.source || "" });
    }
    static MnuCtxFromLatex_Click(form) {
        const index = form.pageSelection;
        const region = form.selectedRegion();
        if (!region || region.type !== "math")
            return;
        AskText.Prompt("Paste LaTeX", (text) => {
            try {
                const linear = MathLatex.source(text);
                if (!linear)
                    throw new Error("there is nothing to convert");
                form.setMathSource(index, linear, "Read a formula from LaTeX");
            } catch (error) {
                Message.Error("Could not read the LaTeX: {0}", error.message);
            }
        }, { Title: "From LaTeX" });
    }
    static MnuCtxFromMathml_Click(form) {
        const index = form.pageSelection;
        const region = form.selectedRegion();
        if (!region || region.type !== "math")
            return;
        AskText.Prompt("Paste MathML", (text) => {
            try {
                const linear = Mathml.source(text);
                if (!linear)
                    throw new Error("there is nothing to convert");
                form.setMathSource(index, linear, "Read a formula from MathML");
            } catch (error) {
                Message.Error("Could not read the MathML: {0}", error.message);
            }
        }, { Title: "From MathML" });
    }
    static MnuCtxFacts_Click(form) {
        const index = form.pageSelection;
        if (!form.file.document || index < 0 ||
            index >= form.file.document.regions.length)
            return;
        const region = form.file.document.regions[index];
        if (region) {
            /* A read-only example shows the facts and the steps; its next
             * moves would write to the paper, so there are none. */
            const actions = form.file.readOnly ? null : {
                derivative: (expr) => form.addMathFrom(
                    "diff(" + expr + ", x) =", Locale.Text("Derivative"), region),
                integral: (expr) => form.addMathFrom(
                    "integrate(" + expr + ", x) =", Locale.Text("Integral"), region),
                plot: (expr) => form.addPlotFrom(expr, region),
                insert: (result, card) => form.addSteps(region, result, card)
            };
            FactsForm.show(region, actions, form.file.document.mathStyles,
                           form.definedNames());
        }
    }

    /* The selected subexpression while the formula is edited in place, or
     * null when the selection is collapsed or covers the whole formula. */
    static selectedStepsSource(form, index) {
        const edit = form.session && form.session.edit;
        if (!edit || edit.index !== index || edit.text || !edit.view)
            return null;
        try {
            return MathEdit.selectionSource(edit.view.ast, edit.view.anchor,
                                            edit.view.cursor);
        } catch (error) {
            return null;
        }
    }

    /* The chain runs in a Task: an integral can hold GiAC for longer than a
     * window should be frozen, and the plugin's worker half is safe.  A
     * refusal (units, parameters, a missing engine) opens the dialog at once;
     * only the call itself waits for the worker. */
    static MnuCtxWatch_Click(form) {
        const region = PaperContext.selectedRegion(form);
        if (region)
            PaperWatch.watchRegion(form, region);
    }

    static MnuCtxControl_Click(form) {
        const region = PaperContext.selectedRegion(form);
        const scalar = PaperControls.scalarFor(region);
        if (scalar)
            PaperControls.open(form, scalar.name);
    }

    static MnuCtxSteps_Click(form) {
        const index = form.pageSelection;
        if (!form.file.document || index < 0 ||
            index >= form.file.document.regions.length)
            return;
        const region = form.file.document.regions[index];
        if (!region || region.type !== "math")
            return;
        const selected = PaperContext.selectedStepsSource(form, index);

        const actions = form.file.readOnly ? null : {
            insert: (result, card) => form.addSteps(region, result, card)
        };
        const styles = form.file.document.mathStyles;
        const defined = form.definedNames();
        let state = null;
        try {
            state = StepsForm.prepare(region, defined, selected);
        } catch (error) {
            state = null;
        }
        if (!state || state.refusal || state.engine === null || state.worked) {
            StepsForm.show(region, actions, styles, defined, null, selected);
            return;
        }

        const task = new StepsTask();
        const runner = form.runner;
        if (runner)
            runner.startSteps(task);
        const current = () => !runner || runner.stepsTask === task;
        const show = (computed) => {
            if (form.closing)
                return;
            if (!form.file.document ||
                form.file.document.regions.indexOf(region) < 0) {
                form.Status.Text = "";
                return;
            }
            if (computed && computed.cancelled) {
                form.Status.Text = "";
                return;
            }
            form.Status.Text = "";
            StepsForm.show(region, actions, styles, defined, computed, selected);
        };
        task.Done = (answer) => {
            if (!current())
                return;
            if (runner)
                runner.finishSteps(task);
            if (answer && answer.unavailable)
                show({ state: state,
                       error: "The engine is not available in the worker." });
            else if (answer && answer.error)
                show({ state: state, error: answer.error });
            else if (answer && answer.cancelled)
                show({ cancelled: true });
            else
                show({ state: state, result: answer.result,
                       problems: answer.problems });
        };
        task.Error = (why) => {
            if (!current())
                return;
            if (runner)
                runner.finishSteps(task);
            show({ state: state, error: why });
        };
        form.Status.Text = Locale.Text("Calculating the steps…");
        try {
            task.Start({ engine: state.engine, timeout: 20000, server: GiacFlow.Server,
                         assumes: state.assumes || [] });
        } catch (error) {
            if (runner)
                runner.finishSteps(task);
            form.Status.Text = "";
            StepsForm.show(region, actions, styles, defined, null, selected);
        }
    }

    /* A facts card's next move: a math or a plot region with the source it
     * names, under the formula the card describes when the page has room
     * (as the steps go), and at the end of the paper otherwise.  The
     * paper's definitions stay in the document; the engine evaluates the
     * new region like any other. */
    static addMathFrom(form, source, what, region) {
        if (!form.canEdit())
            return;
        const data = form.newMathData({ type: "math", source: source });
        if (region) {
            const index = form.file.document.regions.indexOf(region);
            if (index >= 0 && form.placeStepsUnder(region, index, [data], what))
                return;
        }
        form.placeNewRegion(data);
        form.file.document.regions.push(data);
        form.rebuild();
        form.recalculate();
        form.file.dirty = true;
        form.commit(what);
        const index = form.file.document.regions.indexOf(data);
        form.pageSelection = index;
        form.renderPageView();
        form.revealRegion(index);
    }

    static addPlotFrom(form, expression, region) {
        if (!form.canEdit())
            return;
        const data = PaperForm.regionDefaults.get("plot")();
        data.curves = [{ kind: "function", f: expression }];
        data.xmin = -10;
        data.xmax = 10;
        if (region) {
            const index = form.file.document.regions.indexOf(region);
            if (index >= 0 && form.placeStepsUnder(region, index, [data],
                                                     "Plot from the facts"))
                return;
        }
        form.placeNewRegion(data);
        form.file.document.regions.push(data);
        form.rebuild();
        form.recalculate();
        form.file.dirty = true;
        form.commit("Plot from the facts");
        const index = form.file.document.regions.indexOf(data);
        form.pageSelection = index;
        form.renderPageView();
        form.revealRegion(index);
    }

    /* The names the paper defines, so a step engine is not told that a
     * definition is a parameter (a := 2 makes `a` no assumption at all).
     * The definition's right side is not written out here; a definition that
     * depends on a real parameter still reaches the engine as that name. */
    static definedNames(form) {
        const names = new Set();
        if (!form.file.document)
            return names;
        for (const region of Engine.definers(form.file.document)) {
            if (!region.source)
                continue;
            let definition = null;
            try {
                definition = Engine.definition(region.source);
            } catch (error) {
                definition = null;
            }
            if (!definition)
                continue;
            names.add(Engine.baseName(definition.name).trim());
        }
        return names;
    }

    /* A derivation on the sheet: each rule's name as a text region and its
     * math as a math region, placed under the formula it explains when the
     * block and what follows still fit on that page; otherwise at the end of
     * the paper, as before.  The steps are paper objects from then on --
     * saved, moved and edited like any other. */
    static addSteps(form, region, result, formulaCard) {
        if (!form.canEdit())
            return;
        if (!result || !result.steps || !form.file.document)
            return;
        const index = form.file.document.regions.indexOf(region);
        if (index < 0)
            return;
        const specs = [];
        if (formulaCard && formulaCard.formula) {
            specs.push({ type: "text", align: "left", style: "body",
                         source: (formulaCard.title ? formulaCard.title + ": " : "") +
                                 formulaCard.formula });
        }
        for (const step of result.steps) {
            if (step.title)
                specs.push({ type: "text", source: step.title, style: "body",
                             align: "left" });
            if (step.formula) {
                const formula = StepSource.source(String(step.formula));
                if (formula !== null)
                    specs.push({ type: "math", source: formula, evaluate: false });
                else
                    specs.push({ type: "text",
                                 source: Locale.Text("Formula: {0}",
                                                     step.formula),
                                 style: "body", align: "left" });
            }
            const clauses = StepSource.clauses(step.math);
            if (clauses !== null) {
                for (const source of clauses)
                    specs.push({ type: "math", source: source, evaluate: false });
            } else if (step.math) {
                specs.push({ type: "text", source: step.math, style: "body",
                             align: "left" });
            }
        }
        if (!specs.length)
            return;
        if (!form.placeStepsUnder(region, index, specs))
            form.addStepsAtEnd(specs);
    }

    /* The steps under `region` when the page has room for them and for what
     * follows; false when it has not, and the caller puts them at the end.
     * A block that would push a region past the bottom margin is not forced:
     * moving content across a page here would reflow the person's layout. */
    static placeStepsUnder(form, region, index, specs, what) {
        const base = Document.geometryOf(region);
        if (!base)
            return false;
        const page = form.pageSize();
        const margins = form.pageMargins();
        const bottom = page.height - margins.bottom;
        const x = base.x;
        const width = Math.max(80, base.width ||
                                   (page.width - x - margins.right));
        const gap = 6;
        const top = base.y + base.height + 8;
        let y = top;
        for (const spec of specs) {
            let height = 0;
            try {
                height = Pdf.height(spec, width, form.file.document.mathStyles,
                                    form.file.document.textStyles);
            } catch (error) {
                height = 0;
            }
            /* A clause that asks for its value shows the result on the same
             * line, which is taller than the source alone: the paper has
             * not evaluated it yet when this is measured. */
            const source = String(spec.source || "");
            if (spec.type === "math" &&
                new Regex(/=\s*$/).IsMatch(source) &&
                !new Regex(/(:=|>=|<=|!=)\s*$/).IsMatch(source))
                height += 12;
            spec.height = Math.max(spec.type === "text" ? 16 : 30, height || 0);
            spec.page = base.page;
            spec.x = x;
            spec.width = width;
            spec.y = y;
            y += spec.height + gap;
        }
        const height = y - gap - top;
        if (top + height > bottom)
            return false;
        /* The block starts 8 points under the formula; what follows keeps its
         * own gap after that whole footprint. */
        const footprint = height + 8;

        /* What is under the formula on this page must still fit after it. */
        for (let i = 0; i < form.file.document.regions.length; i++) {
            const other = form.file.document.regions[i];
            if (i <= index)
                continue;
            const geometry = Document.geometryOf(other);
            if (!geometry || geometry.page !== base.page ||
                geometry.y < base.y + base.height - 1)
                continue;
            if (geometry.y + footprint + geometry.height > bottom)
                return false;
        }

        for (let i = 0; i < specs.length; i++)
            form.file.document.regions.splice(index + 1 + i, 0, specs[i]);
        for (let i = 0; i < form.file.document.regions.length; i++) {
            const other = form.file.document.regions[i];
            if (other === region || specs.indexOf(other) >= 0)
                continue;
            const geometry = Document.geometryOf(other);
            if (geometry && geometry.page === base.page &&
                geometry.y >= base.y + base.height - 1)
                other.y += footprint;
        }

        /* The insertion is the step, before the pass can record its own
         * snapshot and leave nothing for Undo to take away. */
        form.file.dirty = true;
        form.commit(what || "Steps in the paper");
        form.rebuild();
        form.recalculate();
        const lastIndex = form.file.document.regions.indexOf(specs[specs.length - 1]);
        form.pageSelection = lastIndex;
        form.renderPageView();
        form.revealRegion(lastIndex);
        return true;
    }

    /* A region with no geometry of its own (an old file being read): the
     * steps go at the end of the paper, where every other new region goes. */
    static addStepsAtEnd(form, specs) {
        const added = [];
        for (const spec of specs) {
            form.placeNewRegion(spec);
            form.file.document.regions.push(spec);
            added.push(spec);
        }
        form.file.dirty = true;
        form.commit("Steps in the paper");
        form.rebuild();
        form.recalculate();
        const last = form.file.document.regions.indexOf(added[added.length - 1]);
        form.pageSelection = last;
        form.renderPageView();
        form.revealRegion(last);
    }

    /* Convert to: the region's value with `to <unit>`, over the units of
     * the quantity its result already has.  `resultUnit` first: a result
     * that is an expression ending in a variable is not the unit that
     * variable's letter also names. */
    static MnuCtxConvert_Click(form) {
        const index = form.pageSelection;
        const region = form.selectedRegion();
        if (!region || region.type !== "math")
            return;
        const unit = Engine.resultUnit(region.result);
        const quantity = unit ? Engine.resultQuantity(region.result) : "";
        if (!quantity) {
            form.Status.Text = Locale.Text("The result has no unit to convert");
            return;
        }
        InsertUnitForm.choose(form.engine, (unit) => {
            const source = Engine.convertSource(region.source, unit.symbol);
            if (source)
                form.setMathSource(index, source,
                                   Locale.Text("Convert to {0}", unit.symbol));
        }, { title: Locale.Text("Convert to unit"), quantity: quantity,
             onUnits: (list) => PaperMenus.keepUnits(form, list) });
    }

    static MnuCtxPick_Click(form) {
        const index = form.pageSelection;
        if (index < 0)
            return;
        const view = form.viewAt(index);
        if (view)
            form.pickRegion(view, !view.picked);
    }
    static MnuCtxRowAdd_Click(form) {
        form.matrixTool("row+", Locale.Text("Add a matrix row"));
    }
    static MnuCtxRowDel_Click(form) {
        form.matrixTool("row-", Locale.Text("Remove a matrix row"));
    }
    static MnuCtxColAdd_Click(form) {
        form.matrixTool("col+", Locale.Text("Add a matrix column"));
    }
    static MnuCtxColDel_Click(form) {
        form.matrixTool("col-", Locale.Text("Remove a matrix column"));
    }
    static MnuCtxArgAdd_Click(form) {
        form.parameterTool("add", Locale.Text("Add a parameter"));
    }
    static MnuCtxArgDel_Click(form) {
        form.parameterTool("remove", Locale.Text("Remove a parameter"));
    }

    /* What a formula's context menu can do to it without its cursor: a
     * matrix anywhere in the tree, and a function signature. */
    static mathTools(form, region) {
        let ast = null;
        try {
            ast = MathAst.parse(region.source || "");
        } catch (error) {
            return { matrix: false, function: false };
        }
        if (!ast)
            return { matrix: false, function: false };
        return {
            matrix: PaperContext.firstMatrix(ast) !== null,
            function: ast.type === "assign" &&
                      MathEdit.signatureContext(ast, ast) !== null
        };
    }

    static firstMatrix(node) {
        if (!node || typeof node !== "object")
            return null;
        if (node.type === "matrix")
            return node;
        const children = MathEdit.children(node);
        for (let i = 0; i < children.length; i++) {
            const found = PaperContext.firstMatrix(children[i]);
            if (found)
                return found;
        }
        return null;
    }

    static matrixTool(form, kind, label) {
        if (!form.canEdit()) return;
        const index = form.pageSelection;
        const region = form.selectedRegion();
        if (!region || region.type !== "math")
            return;
        let ast = null;
        try {
            ast = MathAst.parse(region.source || "");
        } catch (error) {
            return;
        }
        const matrix = PaperContext.firstMatrix(ast);
        if (!matrix)
            return;
        const context = MathEdit.matrixContext(ast, matrix);
        if (!context)
            return;
        let columns = 0;
        for (let r = 0; r < matrix.rows.length; r++)
            columns = Math.max(columns, matrix.rows[r].length);
        context.row = Math.max(0, matrix.rows.length - 1);
        context.column = Math.max(0, columns - 1);
        const answer = MathEdit.matrixChange(ast, context, kind);
        form.setMathSource(index, MathAst.source(answer.root), label);
    }

    static parameterTool(form, kind, label) {
        if (!form.canEdit()) return;
        const index = form.pageSelection;
        const region = form.selectedRegion();
        if (!region || region.type !== "math")
            return;
        let ast = null;
        try {
            ast = MathAst.parse(region.source || "");
        } catch (error) {
            return;
        }
        if (!ast || ast.type !== "assign")
            return;
        const context = MathEdit.signatureContext(ast, ast);
        if (!context)
            return;
        context.index = kind === "remove"
                      ? Math.max(0, context.parameters.length - 1) : 0;
        MathEdit.parameterChange(context, kind);
        form.setMathSource(index, MathAst.source(ast), label);
    }
    static MnuCtxCopyResult_Click(form) {
        const region = form.selectedRegion();
        const text = region ? (region.result || region.latex || "") : "";
        if (!text) {
            form.Status.Text = Locale.Text("This region has no result");
            return;
        }
        Clipboard.Copy(text);
        form.Status.Text = Locale.Text("Copied the result");
    }
    static MnuCtxAgent_Click(form) {
        const region = form.selectedRegion();
        if (!region || region.type !== "math" || region.failure !== "crash")
            return;
        const version = typeof GiacFlow !== "undefined" && GiacFlow.Available
                      ? GiacFlow.Version : "";
        const request = typeof Symbolic !== "undefined"
                      ? Symbolic.agentRequest(region, version) : "";
        if (!request)
            return;
        Clipboard.Copy(request);
        form.Status.Text = Locale.Text("Copied the formula and the engine failure for an agent");
    }
    static MnuCtxCopyLatex_Click(form) {
        const region = form.selectedRegion();
        const latex = Latex.result(region);
        if (!latex)
            return;
        Clipboard.Copy(latex);
        form.Status.Text = Locale.Text("Copied the result as LaTeX");
    }
    static MnuCtxPage_Click(form) {
        const index = form.pageSelection;
        const region = form.selectedRegion();
        const geometry = region ? Document.geometryOf(region) : null;
        if (!geometry) {
            form.Status.Text = Locale.Text("Select a region with a place on the page");
            return;
        }
        const pages = Math.max(1, Pdf.pageCount(form.file.document));
        AskText.Prompt(Locale.Text("Move the region to a page (1–{0})", pages),
                       (text) => {
            const page = Math.floor(Number(text));
            if (!(page >= 1 && page <= pages)) {
                form.Status.Text = Locale.Text("There is no page {0}", text);
                return;
            }
            form.moveRegionToPage(index, page);
        }, { Title: Locale.Text("Move to page"), Initial: String(geometry.page) });
    }

    static selectedRegion(form) {
        const index = form.pageSelection;
        if (!form.file.document || index < 0 ||
            index >= form.file.document.regions.length)
            return null;
        return form.file.document.regions[index];
    }

    static setMathSource(form, index, source, label) {
        if (!form.canEdit()) return;
        const region = form.file.document && form.file.document.regions[index];
        const text = String(source === undefined || source === null ? ""
                                                                    : source).trim();
        if (!region || region.type !== "math" || !text ||
            text === region.source)
            return;
        form.flushEdits();
        region.source = text;
        form.file.dirty = true;
        form.rebuild();
        form.recalculate();
        form.pageSelection = index;
        form.renderPageView();
        form.updateSelectionInfo();
        form.commit(label);
        form.Status.Text = label;
    }

    static moveRegionToPage(form, index, page) {
        if (!form.canEdit()) return;
        const region = form.file.document && form.file.document.regions[index];
        const geometry = region ? Document.geometryOf(region) : null;
        if (!geometry || geometry.page === page)
            return;
        form.flushEdits();
        const size = form.pageSize();
        region.page = page;
        region.x = Math.max(0, Math.min(size.width - Math.max(1, region.width),
                                        region.x));
        region.y = Math.max(0, Math.min(size.height - geometry.height,
                                        region.y));
        form.file.dirty = true;
        form.rebuild();
        form.pageSelection = index;
        form.renderPageView();
        form.updateSelectionInfo();
        form.commit("Move a region to another page");
        form.revealRegion(index);
        form.Status.Text = Locale.Text("Region {0} on page {1}",
                                       index + 1, page);
    }

    static MnuCtxTag_Click(form) {
        if (form.pageSelection >= 0)
            form.openTagDialog(form.pageSelection);
    }
    static MnuCtxToc_Click(form) {
        if (form.pageSelection >= 0)
            form.openTocSettings(form.pageSelection);
    }
    static MnuCtxTocUpdate_Click(form) {
        if (form.pageSelection >= 0)
            form.updateToc(form.pageSelection);
    }
    static MnuCtxTextStyles_Click(form) { form.MnuFormatText_Click(); }
    static MnuCtxBold_Click(form) { form.MnuFormatBold_Click(); }
    static MnuCtxItalic_Click(form) { form.MnuFormatItalic_Click(); }
    static MnuCtxUnderline_Click(form) { form.MnuFormatUnderline_Click(); }
    static MnuCtxStrike_Click(form) { form.MnuFormatStrike_Click(); }
    static MnuCtxSuperscript_Click(form) { form.MnuFormatSuperscript_Click(); }
    static MnuCtxSubscript_Click(form) { form.MnuFormatSubscript_Click(); }
    static MnuCtxBullets_Click(form) { form.MnuFormatList_Click(); }
    static MnuCtxNumbers_Click(form) { form.MnuFormatNumbers_Click(); }
    /* ----------------------------------------------- a table being edited
     * The menu a secondary click on a table opens while it is edited: rows,
     * columns, the selected cells' look, the clipboard and the settings.
     * Each item calls the table's view (`TableRegion`). */
    /* The table being edited, written to a file: a CSV or a workbook of
     * one sheet named as the table. */
    static exportTable(form, as) {
        const edit = form.session.edit;
        const index = edit && edit.table ? edit.index : form.pageSelection;
        const region = form.file.document.regions[index];
        if (!region || region.type !== "table")
            return;
        const name = region.name || Locale.Text("table");
        const csv = as === "csv";
        Dialog.SaveFile(csv ? "Export the table as CSV" : "Export the table as an Excel workbook",
                        { Name: name + (csv ? ".csv" : ".xlsx"),
                          Filters: csv ? [["CSV", "*.csv"]] : [["Excel workbook", "*.xlsx"]] },
                        (path) => {
            try {
                if (csv)
                    File.Save(path, Tabular.csv(region));
                else
                    Xlsx.Write(path, [Tabular.xlsxSheet(region, name)]);
                form.Status.Text = Locale.Text("Exported {0}", Path.Name(path));
            } catch (error) {
                Message.Error("Could not export {0}: {1}", Path.Name(path), error.message);
            }
        });
    }

    /* A table's commands; `editing` adds the clipboard's, which the sheet's
     * own Copy and Paste are when the table is only selected. */
    static tableItems(editing, region) {
        const items = [
            { name: "MnuTblRowAbove", text: Locale.Text("Insert a row above") },
            { name: "MnuTblRowBelow", text: Locale.Text("Insert a row below") },
            { name: "MnuTblColumnLeft", text: Locale.Text("Insert a column to the left") },
            { name: "MnuTblColumnRight", text: Locale.Text("Insert a column to the right") },
            { separator: true },
            { name: "MnuTblRemoveRows", text: Locale.Text("Remove the rows") },
            { name: "MnuTblRemoveColumns", text: Locale.Text("Remove the columns") },
            { name: "MnuTblMove", text: Locale.Text("Move"), children: [
                { name: "MnuTblRowsUp", text: Locale.Text("Rows up") },
                { name: "MnuTblRowsDown", text: Locale.Text("Rows down") },
                { name: "MnuTblColumnsLeft", text: Locale.Text("Columns left") },
                { name: "MnuTblColumnsRight", text: Locale.Text("Columns right") }
            ] },
            { separator: true },
            { name: "MnuTblBold", text: Locale.Text("Bold") },
            { name: "MnuTblItalic", text: Locale.Text("Italic") },
            { name: "MnuTblAlign", text: Locale.Text("Align"), children: [
                { name: "MnuTblAlignLeft", text: Locale.Text("Left") },
                { name: "MnuTblAlignCenter", text: Locale.Text("Center") },
                { name: "MnuTblAlignRight", text: Locale.Text("Right") },
                { name: "MnuTblAlignColumn", text: Locale.Text("As its column") }
            ] },
            { name: "MnuTblColor", text: Locale.Text("Text color…") },
            { name: "MnuTblBackground", text: Locale.Text("Background…") },
            { name: "MnuTblPlain", text: Locale.Text("Plain look") },
            { separator: true },
            { name: "MnuTblCut", text: Locale.Text("Cut") },
            { name: "MnuTblCopy", text: Locale.Text("Copy") },
            { name: "MnuTblPaste", text: Locale.Text("Paste") },
            { separator: true },
            { name: "MnuTblExport", text: Locale.Text("Export"), children: [
                { name: "MnuTblExportCsv", text: Locale.Text("As CSV…") },
                { name: "MnuTblExportXlsx", text: Locale.Text("As an Excel workbook…") }
            ] },
            { name: "MnuTblSettings", text: Locale.Text("Table settings…") }
        ];
        items.splice(items.length - 1, 0, { name: "MnuTblPlot", text: Locale.Text("Plot the columns") });
        /* in 3D only a table that has three columns */
        const long = region && !region.next && !region.id &&
                     Tabular.rows({ rows: region.rows }).length > 12;
        if (long)
            items.splice(items.length - 1, 0, { name: "MnuTblContinue", text: Locale.Text("Continue on the next pages") });
        const three = region && Tabular.columns(region.rows || []) >= 3;
        if (three)
            items.splice(items.length - 1, 0, { name: "MnuTblPlot3D", text: Locale.Text("Plot the columns in 3D") });
        const reload = region && region.origin
            ? { name: "MnuTblReload", text: Locale.Text("Reload from {0}", Path.Name(region.origin.path)) } : null;
        if (reload)
            items.splice(items.length - 1, 0, reload);
        if (editing)
            return items;
        /* on the sheet's menu, beside the region's own items: three
         * submenus, so the menu stays shorter than the sheet */
        const pick = (names) => items.filter((item) => names.indexOf(item.name) >= 0);
        return [
            { name: "MnuTblRowsColumns", text: Locale.Text("Rows and columns"), children:
                pick(["MnuTblRowAbove", "MnuTblRowBelow", "MnuTblColumnLeft", "MnuTblColumnRight"])
                .concat([{ separator: true }],
                        pick(["MnuTblRemoveRows", "MnuTblRemoveColumns", "MnuTblMove"])) },
            { name: "MnuTblCells", text: Locale.Text("Cells"), children:
                pick(["MnuTblBold", "MnuTblItalic", "MnuTblAlign", "MnuTblColor", "MnuTblBackground",
                      "MnuTblPlain"]) },
            pick(["MnuTblExport"])[0],
            { name: "MnuTblPlot", text: Locale.Text("Plot the columns") }
        ].concat(long ? [{ name: "MnuTblContinue", text: Locale.Text("Continue on the next pages") }] : [])
         .concat(three ? [{ name: "MnuTblPlot3D", text: Locale.Text("Plot the columns in 3D") }] : [])
         .concat(reload ? [reload] : []);
    }

    static openTableMenu(form, x, y) {
        const edit = form.session.edit;
        if (!edit || !edit.table)
            return;
        /* the sheet's canvas holds the menu: a popup from the editor's
         * panel, over the page, opened away from the pointer */
        form.PageCanvas.Menu = PaperContext.tableItems(true, form.file.document.regions[edit.index]);
        form.PageCanvas.PopupMenu(edit.host.X + x, edit.host.Y + y);
    }

    /* A table laid out in frames: the head cut to what fits under it on its
     * page, and a frame a page for the rest (`Tabular.paginate`). */
    static continueTable(form) {
        const edit = form.session.edit;
        const index = edit && edit.table ? edit.index : form.pageSelection;
        const document = form.file.document;
        const table = document.regions[index];
        if (!table || table.type !== "table")
            return;
        if (edit && !form.finishSheetEdit())
            return;
        const chain = Tabular.chain(document, index);
        if (chain.length > 1) {
            form.Status.Text = Locale.Text("The table is already in {0} frames", chain.length);
            return;
        }
        const head = chain[0];
        const frames = Tabular.paginate(document, head);
        if (!frames.length) {
            form.Status.Text = Locale.Text("The table fits on its page");
            return;
        }
        document.regions.splice(head + 1, 0, ...frames);
        form.rebuild();
        form.recalculate();
        form.file.dirty = true;
        form.commit("Continue a table");
        form.pageSelection = head;
        form.renderPageView();
        form.Status.Text = Locale.Plural("Continued in {0} more frame", "Continued in {0} more frames",
                                         frames.length);
    }

    /* A plot of the table's columns, under it when the room is free and
     * at the end of the paper otherwise. */
    static plotTable(form, three) {
        const edit = form.session.edit;
        const index = edit && edit.table ? edit.index : form.pageSelection;
        const table = form.file.document.regions[index];
        if (!table || table.type !== "table")
            return;
        const plot = three ? Tabular.plot3dOf(table) : Tabular.plotOf(table);
        if (plot.problem) {
            form.Status.Text = plot.problem;
            return;
        }
        if (edit && !form.finishSheetEdit())
            return;
        const geometry = Document.geometryOf(table);
        const page = form.pageSize(), margins = form.pageMargins();
        const width = page.width - margins.left - margins.right;
        const height = three ? Math.round(width * 0.6) : 226;
        let placed = false;
        if (geometry) {
            const y = geometry.y + geometry.height + 12;
            const free = y + height <= page.height - margins.bottom &&
                form.file.document.regions.every((other) => {
                    const g = Document.geometryOf(other);
                    return !g || other === table || g.page !== geometry.page ||
                           g.y + g.height <= y || g.y >= y + height;
                });
            if (free) {
                plot.page = geometry.page;
                plot.x = margins.left;
                plot.y = y;
                plot.width = width;
                plot.height = height;
                placed = true;
            }
        }
        if (!placed)
            form.placeNewRegion(plot);
        form.file.document.regions.push(plot);
        form.rebuild();
        form.recalculate();
        form.file.dirty = true;
        form.commit("Plot a table");
        const at = form.file.document.regions.indexOf(plot);
        form.pageSelection = at;
        form.renderPageView();
        form.revealRegion(at);
        form.Status.Text = Locale.Text("Plotted the columns of {0}", table.name);
    }

    /* The table a command acts on, being edited: the one being edited, or
     * the selected one, opened at the cell its menu was asked on (every
     * cell, with `all`).  The view, or null. */
    static tableView(form, all) {
        const edit = form.session.edit;
        if (edit && edit.table)
            return edit.view;
        const index = form.pageSelection;
        const region = form.file.document && form.file.document.regions[index];
        if (!region || region.type !== "table")
            return null;
        form.startSheetEdit(index);
        const now = form.session.edit;
        if (!now || !now.table || !now.view.edit)
            return null;
        const e = now.view.edit;
        const asked = form.session.tableCell;
        if (all) {
            e.moveTo(0, 0);
            e.moveTo(e.rows.length - 1, Tabular.columns(e.rows) - 1, true);
        } else if (asked && asked.index === index && asked.cell) {
            e.moveTo(asked.cell.row, asked.cell.column);
        }
        return now.view;
    }

    /* A command on the table, by its view's method: on the one being
     * edited, or on the selected one opened at the cell asked on. */
    static tableCommand(form, action) {
        const view = PaperContext.tableView(form, false);
        if (view)
            action(view);
    }

    static tableColor(form, key, title) {
        const view = PaperContext.tableView(form, false);
        if (!view || !view.edit)
            return;
        const e = view.edit;
        const current = Tabular.look(e.rows[e.row][e.column])[key] || "";
        Dialog.Color(title, { Current: current }, (value) => {
            PaperContext.tableCommand(form, (view) => view.look(key, Rich.color(value)));
        });
    }

    static MnuCtxColor_Click(form) { form.MnuFormatColor_Click(); }
    static MnuCtxHighlight_Click(form) { form.MnuFormatHighlight_Click(); }
    static MnuCtxNoColor_Click(form) { form.MnuFormatNoColor_Click(); }
    static MnuCtxNoHighlight_Click(form) { form.MnuFormatNoHighlight_Click(); }
    static MnuCtxAlignLeft_Click(form) { form.setTextAlign("left"); }
    static MnuCtxAlignCenter_Click(form) { form.setTextAlign("center"); }
    static MnuCtxAlignRight_Click(form) { form.setTextAlign("right"); }
    static MnuCtxAlignJustify_Click(form) { form.setTextAlign("justify"); }
    static MnuCtxFrame_Click(form) { form.openRegionFrameDialog(); }
    static MnuCtxCopyFormat_Click(form) { PaperFormat.copyRegionFormat(form); }
    static MnuCtxApplyFormat_Click(form) { PaperFormat.applyRegionFormat(form); }
    static MnuCtxRegionStyleSlot_Click(form, slot) {
        const names = Document.regionStyleNames(form.file.document);
        const name = names[slot - 1];
        if (name)
            PaperFormat.applyRegionStyleName(form, name);
        else
            form.Status.Text = Locale.Text("That frame style is no longer available");
    }
    static MnuCtxRegionsLeft_Click(form) { form.alignRegions("left"); }
    static MnuCtxRegionsCenter_Click(form) { form.alignRegions("hcenter"); }
    static MnuCtxRegionsRight_Click(form) { form.alignRegions("right"); }
    static MnuCtxRegionsTop_Click(form) { form.alignRegions("top"); }
    static MnuCtxRegionsMiddle_Click(form) { form.alignRegions("vcenter"); }
    static MnuCtxRegionsBottom_Click(form) { form.alignRegions("bottom"); }
    static MnuCtxDistributeH_Click(form) { form.distributeRegions("x"); }
    static MnuCtxDistributeV_Click(form) { form.distributeRegions("y"); }
    static MnuCtxExportSelectionPng_Click(form) {
        if (form.MnuSelectionPng_Click)
            return form.MnuSelectionPng_Click();
    }

    static MnuCtxExportSelectionPdf_Click(form) {
        if (form.MnuSelectionPdf_Click)
            return form.MnuSelectionPdf_Click();
    }

    static MnuCtxCopy_Click(form) {
        if (form.pageSelection >= 0 &&
            form.pageSelection < form.views.count)
            form.copyRegion(form.views.at(form.pageSelection));
    }
    static MnuCtxDuplicate_Click(form) {
        if (form.pageSelection >= 0 &&
            form.pageSelection < form.views.count)
            form.duplicateRegion(form.views.at(form.pageSelection));
    }

    static MnuCtxDelete_Click(form) { form.deleteSelected(); }

    static MnuCtxRepeat_Click(form) {
        if (!form.canEdit())
            return;
        form.flushEdits();
        const index = form.pageSelection;
        const document = form.file.document;
        const region = document && index >= 0 ? document.regions[index] : null;
        if (!region || region.type === "pagebreak" || region.locked === true)
            return;
        if (region.repeat === true) {
            delete region.repeat;
            delete region.repeatUntilPage;
        } else {
            region.repeat = true;
            delete region.repeatUntilPage;
        }
        const repeating = region.repeat === true;
        form.file.dirty = true;
        form.renderPageView();
        form.updateSelectionInfo();
        form.commit(repeating ? "Repeat region on following pages"
                              : "Stop repeating the region");
        form.Status.Text = repeating
            ? Locale.Text("Region {0} repeats on following pages", index + 1)
            : Locale.Text("Region {0} is on its page only", index + 1);
    }

    /* A text frame continued by another keeps the story; the chain is laid
     * out again and only its last frame stretches. */
    static settleTextFlow(form, index, label, status) {
        form.file.dirty = true;
        form.rebuild();
        form.fitSheetGeometry();
        form.recalculate();
        form.pageSelection = index;
        form.renderPageView();
        form.updateSelectionInfo();
        form.commit(label);
        form.Status.Text = status;
    }

    static MnuCtxTextUnlink_Click(form) {
        if (!form.canEdit() || !form.file.document)
            return;
        const index = form.pageSelection;
        const region = form.file.document.regions[index];
        if (!region || region.type !== "text")
            return;
        form.flushEdits();
        if (!TextFlow.unlinkAfter(form.file.document, index)) {
            form.Status.Text = Locale.Text("This text does not continue anywhere");
            return;
        }
        PaperContext.settleTextFlow(form, index, "Stop text continuation",
                                    "Text continuation removed");
    }

    static MnuCtxTextJoin_Click(form) {
        if (!form.canEdit() || !form.file.document)
            return;
        const indices = form.selectedIndices().filter((i) => {
            const region = form.file.document.regions[i];
            return region && region.type === "text" &&
                   region.toc !== true && region.style !== "title" &&
                   region.locked !== true;
        });
        if (indices.length < 2) {
            form.Status.Text = Locale.Text("Select two text regions to join");
            return;
        }
        form.flushEdits();
        const result = TextFlow.join(form.file.document, indices);
        if (!result) {
            form.Status.Text = Locale.Text("Those text regions are already joined or cannot be joined");
            return;
        }
        form.file.dirty = true;
        form.rebuild();
        form.fitSheetGeometry();
        form.recalculate();
        form.pageSelection = result.head;
        form.renderPageView();
        form.updateSelectionInfo();
        form.updateStatus();
        form.commit("Join text frames");
        form.Status.Text = Locale.Plural(
            "{0} text frame joined into one story",
            "{0} text frames joined into one story", result.count);
    }

    static MnuCtxTextSeparate_Click(form) {
        if (!form.canEdit() || !form.file.document)
            return;
        const index = form.pageSelection;
        const region = form.file.document.regions[index];
        if (!region || region.type !== "text")
            return;
        form.flushEdits();
        if (!TextFlow.unlinkBefore(form.file.document, index)) {
            form.Status.Text = Locale.Text("This text does not continue a previous region");
            return;
        }
        PaperContext.settleTextFlow(form, index,
                                    Locale.Text("Separate text region"),
                                    Locale.Text("Text region separated from the previous one"));
    }

    static setProtected(form, locked) {
        if (!form.canEdit() || !form.file.document)
            return;
        const index = form.pageSelection;
        const region = index >= 0 ? form.file.document.regions[index] : null;
        if (!region || (region.locked === true) === locked)
            return;
        form.flushEdits();
        if (locked)
            region.locked = true;
        else
            delete region.locked;
        form.file.dirty = true;
        form.rebuild();
        form.pageSelection = index;
        form.renderPageView();
        form.updateSelectionInfo();
        form.commit(locked ? "Protect region" : "Unprotect region");
        form.Status.Text = locked
            ? Locale.Text("Region {0} protected", index + 1)
            : Locale.Text("Region {0} unprotected", index + 1);
    }
    static MnuCtxProtect_Click(form) { PaperContext.setProtected(form, true); }
    static MnuCtxUnprotect_Click(form) { PaperContext.setProtected(form, false); }
    static MnuCtxSaveSnippet_Click(form) { PaperSnippets.saveSelection(form); }

    static setTextAlign(form, align) {
        if (!form.canEdit())
            return;
        if (!form.file.document)
            return;
        const value = Document.textAlign(align);
        const indices = form.selectedIndices();
        let aligned = 0, changed = 0;
        for (const index of indices) {
            const region = form.file.document.regions[index];
            if (!region || region.type !== "text" || region.locked === true)
                continue;
            aligned++;
            const storyChanged = typeof TextFlow !== "undefined"
                ? TextFlow.setStoryAlign(form.file.document, index, value)
                : region.align !== value;
            if (!storyChanged && Document.textAlign(region.align) === value)
                continue;
            if (typeof TextFlow === "undefined")
                region.align = value;
            changed++;
            const view = form.views.at(index);
            if (view && view.Load)
                view.Load(region);
        }
        if (!aligned) {
            form.Status.Text = Locale.Text("Select a text region to align its text");
            return;
        }
        if (!changed) {
            form.Status.Text = Locale.Text(
                "The selected text is already aligned {0}", value);
            return;
        }
        form.file.dirty = true;
        form.renderPageView();
        form.commit("Align text");
        form.updateSelectionInfo();
        form.updateStatus();
        form.Status.Text = Locale.Plural(
            "Aligned {0} text region {1}", "Aligned {0} text regions {1}",
            aligned, value);
    }

    /* Borders, background fill, padding and reusable frame styles of the
     * selected regions.  The dialog previews its changes live on the sheet;
     * Cancel restores the frames, and OK applies the frame to every selected
     * region in one undo step.  Text style and alignment are independent. */
    static openRegionFrameDialog(form) {
        if (!form.canEdit() || !form.file.document)
            return;
        const selected = form.selectedIndices();
        if (!selected.length) {
            form.Status.Text = Locale.Text("Select a region to format its borders");
            return;
        }
        const targets = [];
        for (const index of selected) {
            const region = form.file.document.regions[index];
            if (region && region.type !== "pagebreak" &&
                region.locked !== true && Document.geometryOf(region))
                targets.push(index);
        }
        if (!targets.length) {
            form.Status.Text = Locale.Text("Select a region on the sheet to format its borders");
            return;
        }
        const primary = targets.indexOf(form.pageSelection) >= 0
                      ? form.pageSelection : targets[0];
        const region = form.file.document.regions[primary];
        form.flushEdits();
        const wasDirty = form.file.dirty;
        const initialJson = form.file.document.toJSON();
        const snapshots = [];
        for (const index of targets) {
            const target = form.file.document.regions[index];
            snapshots.push({
                index: index,
                frame: target.frame ? JSON.parse(JSON.stringify(target.frame))
                                    : null
            });
        }
        let stylePending = false;
        let styleLabel = "Frame styles";
        const applySpec = (spec) => {
            for (const snapshot of snapshots) {
                const target = form.file.document.regions[snapshot.index];
                if (target)
                    PaperFormat.applySpecToRegion(form.file.document,
                                                  target, spec);
            }
        };
        const restore = () => {
            for (const snapshot of snapshots) {
                const target = form.file.document.regions[snapshot.index];
                if (!target)
                    continue;
                if (snapshot.frame)
                    target.frame = Document.frameValue(snapshot.frame);
                else
                    delete target.frame;
            }
            form.renderPageView();
            form.updateSelectionInfo();
            form.updateStatus();
        };
        const finish = (label) => {
            const changed = form.file.document.toJSON() !== initialJson;
            form.fitSheetGeometry();
            form.renderPageView();
            form.updateSelectionInfo();
            form.updateStatus();
            if (!changed) {
                form.file.dirty = wasDirty;
                return false;
            }
            form.file.dirty = true;
            form.commit(label);
            return true;
        };
        RegionFormatForm.edit(form.file.document, region, targets.length, {
            preview: (spec) => {
                applySpec(spec);
                form.fitSheetGeometry();
                form.renderPageView();
                form.updateSelectionInfo();
                form.updateStatus();
            },
            styleChange: (label) => {
                stylePending = true;
                styleLabel = label || styleLabel;
                form.updateSelectionInfo();
            },
            cancel: () => {
                restore();
                if (stylePending) {
                    finish(styleLabel);
                    form.Status.Text = styleLabel;
                } else {
                    form.file.dirty = wasDirty;
                    form.updateStatus();
                }
            },
            accept: (spec) => {
                applySpec(spec);
                const label = spec && spec.frame
                            ? Locale.Text("Borders and shading")
                            : stylePending ? styleLabel
                                           : Locale.Text("Clear borders and shading");
                if (finish(label)) {
                    form.Status.Text = targets.length === 1
                        ? Locale.Text("Borders and shading changed")
                        : Locale.Text(
                            "Borders and shading of {0} regions changed",
                            targets.length);
                } else {
                    form.Status.Text = Locale.Text("The region format did not change");
                }
            }
        });
    }

    static openRegionSettings(form, index) {
        if (!form.canEdit()) return;
        if (!form.file.document || index < 0 ||
            index >= form.file.document.regions.length)
            return;
        const region = form.file.document.regions[index];
        if (!region)
            return;
        if (form.refuseLocked(region))
            return;
        const before = Document.cloneRegion(region);
        const wasDirty = form.file.dirty;
        const changed = () => !!before &&
            JSON.stringify(Document.regionData(region)) !==
            JSON.stringify(Document.regionData(before));
        if (region.type === "math" || region.type === "text") {
            form.startSheetEdit(index);
            return;
        }
        if (region.type === "image") {
            form.flushEdits();
            ImageForm.edit(region, () => {
                if (!changed()) {
                    form.updateSelectionInfo();
                    form.updateStatus();
                    return;
                }
                form.recalculate();
                form.file.dirty = true;
                form.commit("Image settings");
                form.updateSelectionInfo();
                form.updateStatus();
            }, (box) => {
                /* the crop the dialog describes, on the sheet: the box in
                 * source pixels over the picture as it shows now */
                const geometry = Document.geometryOf(region);
                if (!box || !geometry) {
                    form.session.cropPreview = null;
                } else {
                    const shown = Raster.crop(region);
                    const at = (value, origin, span, size) =>
                        Math.max(origin, Math.min(origin + size,
                            origin + (value - span.start) / span.length * size));
                    const sx = { start: shown.x, length: shown.width };
                    const sy = { start: shown.y, length: shown.height };
                    form.session.cropPreview = {
                        page: geometry.page,
                        box: {
                            x0: at(box.x, geometry.x, sx, geometry.width),
                            y0: at(box.y, geometry.y, sy, geometry.height),
                            x1: at(box.x + box.width, geometry.x, sx, geometry.width),
                            y1: at(box.y + box.height, geometry.y, sy, geometry.height)
                        },
                        geometry: geometry
                    };
                }
                form.PageCanvas.Redraw();
            });
            return;
        }
        if (region.type === "plot3d") {
            form.flushEdits();
            Plot3DForm.edit(region, form.file.document, () => {
                if (!changed()) {
                    form.updateSelectionInfo();
                    form.updateStatus();
                    return;
                }
                form.recalculate();
                form.file.dirty = true;
                form.commit("3D plot settings");
                form.updateSelectionInfo();
                form.updateStatus();
            });
            return;
        }
        if (region.type === "control") {
            PaperControls.settings(form, index);
            return;
        }
        if (region.type === "table") {
            form.flushEdits();
            TableForm.edit(region, form.file.document.textStyles, () => {
                if (!changed()) {
                    form.updateSelectionInfo();
                    form.updateStatus();
                    return;
                }
                form.recalculate();
                form.file.dirty = true;
                form.commit("Table settings");
                form.updateSelectionInfo();
                form.updateStatus();
            });
            return;
        }
        let view = null;
        if (region.type === "solve")
            view = new SolveRegion();
        else if (region.type === "ode")
            view = new OdeRegion();
        else if (region.type === "plot")
            view = new PlotRegion();
        if (!view)
            return;

        form.flushEdits();
        if (view.setCompletion)
            view.setCompletion(Catalog.completionWords(form.engine.defined));
        /* Cancel puts the region back as it was; the dialog edits it live,
         * so a copy is the only record of the inputs. */
        let cancelled = false;
        view.data = region;
        view.mathStyles = form.file.document.mathStyles;
        view.textStyles = form.file.document.textStyles;
        view.Load(region);
        view.onChange = () => form.edited();
        if (view.setEngine)
            view.setEngine(form.engine);
        /* the region's own header -- Pick, copy, duplicate and remove -- is
         * the sheet's; in its settings a × beside Cancel and Close would
         * read as one of them */
        view.Header.Visible = false;
        /* the dialog shows the last result, and the next pass's: it is
         * presented after every pass while it is open (`calculated`) */
        form.settingsView = view;
        form.presentView(view);

        const dlg = new Form();
        dlg.Text = Locale.Text("{0} settings", form.regionLabel(region));
        dlg.Modal = true;
        /* a plot and an ODE have a preview to see: the larger dialog */
        const wide = region.type === "plot" || region.type === "ode";
        /* a plot is laid out as the 3D plot's dialog: its curves and axes
         * on the left, the preview on the right */
        const plot = region.type === "plot";
        const dlgWidth = plot ? 1100 : wide ? 700 : 660;
        const dlgHeight = plot ? 680 : wide ? 760 : 620;
        dlg.Width = dlgWidth;
        dlg.Height = dlgHeight;

        const host = new Panel();
        host.X = 0;
        host.Y = 0;
        host.Width = dlgWidth;
        host.Height = dlgHeight;
        host.Arrangement = "Vertical";
        host.Spacing = 6;
        host.Margin = 8;
        host.HAlign = "Fill";
        host.VExpand = true;

        view.HExpand = true;
        if (plot) {
            dlg.Resizable = true;
            host.Margin = 14;
            view.VExpand = true;
            host.Add(view);
        } else {
            const scroller = new Scroller();
            scroller.Scrollbars = "Vertical";
            scroller.HExpand = true;
            scroller.VExpand = true;
            view.Width = dlgWidth - 28;
            scroller.Add(view);
            host.Add(scroller);
        }

        const row = new Panel();
        row.Arrangement = "Horizontal";
        row.HAlign = "End";
        row.Spacing = 6;
        const cancel = new Button();
        cancel.Text = Locale.Text("Cancel");
        cancel.Cancel = true;
        cancel.Width = 110;
        cancel.Height = 34;
        cancel.On("Click", () => {
            cancelled = true;
            dlg.Close();
        });
        row.Add(cancel);
        /* Escape in a curve's 2D editor is the dialog's Cancel, as in the 3D
         * plot's */
        if (plot)
            view.onEscape = () => {
                cancelled = true;
                dlg.Close();
            };
        const close = new Button();
        close.Text = Locale.Text("OK");
        close.Default = true;
        close.Width = 110;
        close.Height = 34;
        close.On("Click", () => dlg.Close());
        row.Add(close);
        host.Add(row);

        dlg.Add(host);
        dlg.On("Close", () => {
            form.settingsView = null;
            if (cancelled && before)
                form.file.document.regions[index] = before;
            const didChange = !cancelled && changed();
            form.file.dirty = didChange ? true : wasDirty;
            form.rebuild();
            form.recalculate();
            form.renderPageView();
            form.pageSelection = index;
            form.updateSelectionInfo();
            form.PageCanvas.Redraw();
            if (didChange)
                form.commit(form.regionLabel(form.file.document.regions[index]) +
                            " settings");
        });
        dlg.Show();
    }

    /* -------------------------------------------------------------- status */
}
