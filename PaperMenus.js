/*
 * PaperMenus -- the menu bar and its commands: File, Edit, View, Insert,
 * Format and Math menus, the recent papers, templates and examples, Find
 * and replace, page thumbnails, problems, function and unit insertion,
 * region alignment and symbolic calls.
 * Each function takes the window as `form`; the window keeps methods of the
 * same names.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 */
"use strict";

export class PaperMenus {

    static MnuFileNew_Click(form) { form.BtnNew_Click(); }
    static MnuFileOpen_Click(form) { form.BtnOpen_Click(); }
    static MnuFileSave_Click(form) { form.BtnSave_Click(); }
    static MnuFileProperties_Click(form) { form.openDocumentProperties(); }
    static BtnDocProperties_Click(form) { form.openDocumentProperties(); }

    static openDocumentProperties(form) {
        if (!form.canEdit()) return;
        if (!form.file.document)
            return;
        form.flushEdits();
        const selected = form.selectedIndices();
        const primary = form.pageSelection;
        DocumentForm.edit(form.file.document, () => {
            if (form.history.isClean()) {
                form.renderPageView();
                return;
            }
            form.file.dirty = true;
            form.rebuild();
            if (primary >= 0 && primary < form.file.document.regions.length)
                form.selected.set(selected, primary);
            form.recalculate();
            form.renderPageView();
            form.updateSelectionInfo();
            form.commit("Document properties");
            form.Status.Text = Locale.Text("Document properties changed");
        });
    }
    static MnuFileSaveAs_Click(form) { form.saveAs(); }
    static MnuFilePdf_Click(form) { form.BtnPdf_Click(); }

    static saveAs(form) {
        const name = form.file.path ? Path.Name(form.file.path) : "paper.mpaper";
        Dialog.SaveFile("Save the calculation paper",
                        { Name: name,
                          Filters: [["Math Papper", "*.mpaper"],
                                    ["All files", "*"]] },
                        (path) => form.save(path));
    }

    static MnuFilePrint_Click(form) {
        if (!form.file.document)
            return;
        form.recalculate();
        form.whenCalculated(() => {
            try {
                Printer.Send(form.PrintArea, null, (info) => {
                    form.Status.Text = info && info.To
                        ? Locale.Text("Printing to {0}", info.To)
                        : Locale.Text("Printing");
                });
                form.Status.Text = Locale.Text("Printing the calculation paper");
            } catch (error) {
                Message.Error("Could not print: {0}", error.message);
            }
        });
    }

    static PrintArea_Paginate(form, width, height) {
        return form.file.document ? Pdf.pageCount(form.file.document) : 1;
    }

    static PrintArea_DrawPage(form, p, page, width, height) {
        if (form.file.document)
            Pdf.drawPage(p, form.file.document, page, width, height, form.engine);
    }
    static MnuFileQuit_Click(form) { form.Close(); }

    static MnuEditUndo_Click(form) { form.BtnUndo_Click(); }
    static MnuEditRedo_Click(form) { form.BtnRedo_Click(); }
    static MnuEditCopy_Click(form) { form.copyPage(); }
    static MnuEditPaste_Click(form) { form.pasteRegion(); }
    static MnuEditDelete_Click(form) { form.deleteSelected(); }

    static MnuViewZoomIn_Click(form) { form.setPageZoom(form.pageState.zoom + 0.1); }
    static MnuViewZoomOut_Click(form) { form.setPageZoom(form.pageState.zoom - 0.1); }
    static MnuViewZoomReset_Click(form) { form.setPageZoom(1); }

    static MnuViewGrid_Click(form, on) {
        if (!form.file.document || !form.canEdit())
            return;
        form.flushEdits();
        const grid = Document.gridOf(form.file.document);
        grid.show = on === undefined ? !grid.show : on === true;
        form.file.document.grid = grid;
        form.file.dirty = true;
        form.renderPageView();
        form.updatePageInfo();
        form.commit(grid.show ? "Show squared paper" : "Hide squared paper");
        form.Status.Text = grid.show ? Locale.Text("Squared paper is on")
                                     : Locale.Text("Squared paper is off");
    }

    static MnuViewMargins_Click(form, on) {
        if (!form.file.document || !form.canEdit())
            return;
        form.flushEdits();
        const show = on === undefined ? !Document.marginGuidesOf(form.file.document)
                                      : on === true;
        form.file.document.marginGuides = show;
        form.file.dirty = true;
        form.renderPageView();
        form.updatePageInfo();
        form.commit(show ? "Show the margins" : "Hide the margins");
        form.Status.Text = show
            ? Locale.Text("The margins are shown (they do not print)")
            : Locale.Text("The margins are hidden");
    }

    static MnuViewGuidesShow_Click(form, on) {
        if (!form.file.document || !form.canEdit())
            return;
        form.flushEdits();
        const show = on === undefined ? !Document.guidesVisibleOf(form.file.document)
                                      : on === true;
        form.file.document.guidesVisible = show;
        form.file.dirty = true;
        form.renderPageView();
        form.updatePageInfo();
        form.commit(show ? "Show guides" : "Hide guides");
        form.Status.Text = show ? Locale.Text("Guides are shown")
                                : Locale.Text("Guides are hidden");
    }

    static MnuViewBaseline_Click(form, on) {
        if (!form.file.document || !form.canEdit())
            return;
        form.flushEdits();
        const baseline = Document.baselineGridOf(form.file.document);
        baseline.show = on === undefined ? !baseline.show : on === true;
        form.file.document.baselineGrid = baseline;
        form.file.dirty = true;
        form.renderPageView();
        form.updatePageInfo();
        form.commit(baseline.show ? "Show baseline grid" : "Hide baseline grid");
        form.Status.Text = baseline.show ? Locale.Text("Baseline grid is shown")
                                        : Locale.Text("Baseline grid is hidden");
    }

    static MnuViewGuideSettings_Click(form) {
        if (!form.file.document || !form.canEdit())
            return;
        GuidesForm.edit(form.file.document, (result) => {
            form.file.document.guides = result.guides;
            form.file.document.baselineGrid = result.baseline;
            form.file.dirty = true;
            form.renderPageView();
            form.updatePageInfo();
            form.commit("Guides settings");
            form.Status.Text = Locale.Text("Guide settings updated");
        });
    }

    static MnuViewGuideX_Click(form) { PaperMenus.askGuide(form, "x"); }
    static MnuViewGuideY_Click(form) { PaperMenus.askGuide(form, "y"); }

    static askGuide(form, axis) {
        if (!form.canEdit() || !form.file.document)
            return;
        const page = form.pageSize();
        const max = axis === "x" ? page.width : page.height;
        const half = Math.round(Document.millimetersFromPoints(max / 2) * 10) / 10;
        AskText.Prompt(axis === "x"
                       ? Locale.Text("Vertical guide (mm from the left edge)")
                       : Locale.Text("Horizontal guide (mm from the top edge)"),
                       (text) => {
            const value = Number(String(text || "").replace(",", "."));
            if (!Document.finite(value) || value < 0 ||
                Document.pointsFromMillimeters(value) > max + 0.01) {
                form.Status.Text = Locale.Text("The guide position is not on the page");
                return;
            }
            const at = Document.pointsFromMillimeters(value);
            const guide = Document.addGuide(form.file.document, axis, at);
            if (!guide)
                return;
            form.file.dirty = true;
            form.renderPageView();
            form.commit(axis === "x" ? "Add vertical guide"
                                     : "Add horizontal guide");
            form.Status.Text = Locale.Text(
                axis === "x" ? "Added vertical guide at {0} mm"
                             : "Added horizontal guide at {0} mm",
                value);
        }, { Title: axis === "x" ? Locale.Text("Add vertical guide")
                                 : Locale.Text("Add horizontal guide"),
             Initial: String(half) });
    }

    /* Double-clicking a guide line: move or duplicate it, absolute (from the
     * page edge) or relative (an offset from its current position). */
    static openGuideDialog(form, index) {
        if (!form.canEdit() || !form.file.document)
            return;
        const document = form.file.document;
        const guides = Document.guidesOf(document);
        if (!guides[index])
            return;
        form.flushEdits();
        GuideForm.edit(document, index, (result) => {
            if (!result)
                return;
            const current = Document.guidesOf(document);
            if (!current[index])
                return;
            const axis = current[index].axis;
            if (result.action === "move" &&
                Math.abs(current[index].at - result.at) < 0.01) {
                form.Status.Text = Locale.Text("The guide is already at that position");
                return;
            }
            if (result.action === "duplicate") {
                const before = current.length;
                Document.addGuide(document, axis, result.at);
                if (Document.guidesOf(document).length === before) {
                    form.Status.Text = Locale.Text("There is already a guide there");
                    return;
                }
            } else {
                const next = [];
                for (let i = 0; i < current.length; i++)
                    next.push(i === index
                              ? { axis: axis, at: result.at }
                              : current[i]);
                document.guides = Document.guidesValue(next);
            }
            form.file.dirty = true;
            form.renderPageView();
            form.commit(result.action === "duplicate"
                        ? "Duplicate guide" : "Move guide");
            const axisWord = axis === "x" ? Locale.Text("vertical")
                                          : Locale.Text("horizontal");
            const mm = Document.millimetersFromPoints(result.at);
            form.Status.Text = result.action === "duplicate"
                ? Locale.Text("Duplicated {0} guide to {1} mm", axisWord, mm)
                : Locale.Text("Moved {0} guide to {1} mm", axisWord, mm);
        });
    }

    static MnuViewGuideClear_Click(form) {
        if (!form.file.document)
            return;
        const guides = Document.guidesOf(form.file.document);
        if (!guides.length) {
            form.Status.Text = Locale.Text("There are no guides");
            return;
        }
        form.flushEdits();
        form.file.document.guides = [];
        form.file.dirty = true;
        form.renderPageView();
        form.commit("Clear guides");
        form.Status.Text = Locale.Text("Cleared the guides");
    }

    static MnuViewSnapMargins_Click(form, on) { PaperMenus.setSnap(form, "margins", on, "margins"); }
    static MnuViewSnapObjects_Click(form, on) { PaperMenus.setSnap(form, "objects", on, "regions"); }
    static MnuViewSnapGrid_Click(form, on) { PaperMenus.setSnap(form, "grid", on, "grid and baseline"); }
    static MnuViewSnapGuides_Click(form, on) { PaperMenus.setSnap(form, "guides", on, "guides"); }

    static setSnap(form, key, on, label) {
        if (!form.file.document || !form.canEdit())
            return;
        form.flushEdits();
        const snap = Document.snapOf(form.file.document);
        const next = on === undefined ? !snap[key] : on === true;
        if (snap[key] === next) {
            form.updatePageInfo();
            return;
        }
        snap[key] = next;
        form.file.document.snap = snap;
        form.file.dirty = true;
        form.updatePageInfo();
        form.commit("Snap settings");
        form.Status.Text = Locale.Text(
            "Snap to {0} is {1}", Locale.Text(label),
            next ? Locale.Text("on") : Locale.Text("off"));
    }

    static MnuInsertMath_Click(form) { form.addRegion("math"); }
    static MnuInsertText_Click(form) { form.addRegion("text"); }
    static MnuInsertPlot_Click(form) { form.addRegion("plot"); }
    static MnuInsertPlot3d_Click(form) { form.addRegion("plot3d"); }
    static MnuInsertTable_Click(form) {
        form.addRegion("table");
    }
    static MnuInsertImage_Click(form) {
        Dialog.OpenFile("Insert an image",
                        { Filters: [["Images",
                                     "*.png *.jpg *.jpeg *.webp *.bmp *.tif *.tiff"],
                                    ["Every file", "*"]] },
                        (path) => form.insertImage(path));
    }
    /* ------------------------------------------------------ drag and drop */

    /* A file dropped on the sheet: a paper opens, a table or a picture is
     * placed where it fell.  `--drop=<path>` hands the same paths for a
     * test. */
    static PageCanvas_FileDrop(form, paths, x, y) {
        form.dropFiles(paths, form.sheetPoint(x, y));
    }

    static dropPoint(form) {
        const margins = form.pageMargins();
        return { page: form.currentPageNumber(),
                 x: margins.left,
                 y: Document.contentTop(form.file.document) };
    }

    static dropFiles(form, paths, point) {
        if (!form.canEdit()) return;
        if (!form.file.document || !Array.isArray(paths) || !paths.length)
            return;
        for (let i = 0; i < paths.length; i++) {
            const path = paths[i];
            const ext = Path.Extension(path).toLowerCase();
            if (ext === "mpaper") {
                if (paths.length > 1)
                    form.Status.Text = Locale.Text(
                        "A paper replaces the sheet; only {0} is opened",
                        Path.Name(path));
                form.whenSaved(() => form.open(path));
                return;
            }
            if (["png", "jpg", "jpeg", "webp", "bmp", "tif", "tiff"]
                    .indexOf(ext) >= 0) {
                form.insertImage(path, point);
                continue;
            }
            if (["csv", "tsv", "txt", "xlsx"].indexOf(ext) >= 0) {
                form.importFile(path, point);
                continue;
            }
            Message.Warning("This file is not a paper, a table, a spreadsheet or an image: {0}",
                            Path.Name(path));
        }
    }

    /* A CSV, TSV or `.xlsx` into the paper, raw: the import dialog shows
     * its cells (a workbook's sheets to choose from) and brings a range in
     * as a table or a matrix (`importRegion`). */
    static importFile(form, path, point) {
        if (!form.canEdit())
            return;
        let source;
        try {
            if (Path.Extension(path).toLowerCase() === "xlsx") {
                if (typeof Xlsx === "undefined" || !Xlsx.Available)
                    throw new Error("this build of Bintana has no libxml2, " +
                                    "which reading a workbook needs");
                const names = Xlsx.Sheets(path);
                if (!names.length) {
                    form.Status.Text = Locale.Text("The workbook has no sheets");
                    return;
                }
                source = { title: Path.Name(path), sheets: names,
                           read: (which) => PaperMenus.sheetRows(path, which) };
            } else {
                const rows = Data.records(File.Load(path)).rows;
                source = { title: Path.Name(path), sheets: [], read: () => rows };
            }
        } catch (error) {
            Message.Error("Could not read {0}: {1}", Path.Name(path), error.message);
            return;
        }
        ImportForm.open(source, (result) => {
            /* a table remembers its file, to Reload it */
            if (result.as === "table")
                result.origin = { path: PaperMenus.originPath(form, path), sheet: result.sheet,
                                  range: result.range };
            PaperMenus.importRegion(form, result, point, "Import a table");
        });
    }

    /* A file as a table keeps it: relative to the paper's folder when it is
     * in it, so the two move together; absolute otherwise. */
    static originPath(form, path) {
        const paper = form.file.path;
        if (paper) {
            const folder = Path.Parent(paper);
            if (Path.Within(path, folder))
                return Path.Relative(path, folder);
        }
        return path;
    }

    /* The file a table's origin names, for this paper. */
    static originFile(form, origin) {
        if (Path.IsAbsolute(origin.path))
            return origin.path;
        return form.file.path ? Path.Join(Path.Parent(form.file.path), origin.path) : origin.path;
    }

    /* A table read again from its file: the same sheet and range, the
     * cells as written; a cell that had a look keeps it with its new text,
     * and the columns keep theirs. */
    static reloadTable(form, index) {
        if (!form.canEdit())
            return;
        const region = form.file.document.regions[index];
        if (!region || region.type !== "table" || !region.origin)
            return;
        const file = PaperMenus.originFile(form, region.origin);
        let rows;
        try {
            if (!File.Exists(file))
                throw new Error(Locale.Text("the file is not there any more"));
            if (Path.Extension(file).toLowerCase() === "xlsx") {
                const names = Xlsx.Sheets(file);
                const which = region.origin.sheet ? names.indexOf(region.origin.sheet) : 0;
                if (which < 0)
                    throw new Error(Locale.Text("the workbook has no sheet {0}", region.origin.sheet));
                rows = PaperMenus.sheetRows(file, which);
            } else {
                rows = Data.records(File.Load(file)).rows;
            }
            const range = Tabular.parseRange(region.origin.range, rows.length, Tabular.columns(rows));
            if (!range)
                throw new Error(Locale.Text("{0} is no longer a range of the file", region.origin.range));
            const cells = Tabular.cut(rows, range);
            region.rows = cells.map((row, r) => row.map((text, c) => {
                const old = region.rows[r] ? region.rows[r][c] : undefined;
                if (old && typeof old === "object") {
                    const kept = Tabular.look(old);
                    kept.text = text;
                    return Tabular.cellValue(kept);
                }
                return text;
            }));
        } catch (error) {
            Message.Error("Could not reload {0}: {1}", region.origin.path, Engine.message(error));
            return;
        }
        form.fitSheetGeometry();
        form.rebuild();
        form.recalculate();
        form.file.dirty = true;
        form.commit("Reload a table");
        form.pageSelection = form.file.document.regions.indexOf(region);
        form.renderPageView();
        form.Status.Text = Locale.Plural("Reloaded {0} row from {1}", "Reloaded {0} rows from {1}",
                                         region.rows.length, Path.Name(file));
    }

    /* A sheet's cells as rows of strings, every row as it is. */
    static sheetRows(path, which) {
        return Tabular.sheetRows(Xlsx.ReadSheet(path, which, {
            MaxRows: 5000, MaxColumns: 100, FillMerges: true
        }));
    }

    /* Cells copied from a spreadsheet or a CSV, through the same dialog. */
    static importText(form, text, point) {
        if (!form.canEdit())
            return;
        const rows = Data.records(text).rows;
        ImportForm.open({ title: Locale.Text("The clipboard"), sheets: [], read: () => rows },
                        (result) => PaperMenus.importRegion(form, result, point, "Paste a table"));
    }

    /* What the import dialog answered, on the sheet: a table region (its
     * cells raw, the first row naming the columns when asked, a name when
     * given) or a math region defining the matrix. */
    static importRegion(form, result, point, label) {
        const page = form.pageSize();
        const margins = form.pageMargins();
        let region;
        if (result.as === "matrix") {
            region = { type: "math", source: result.source };
        } else {
            /* a column of numbers lines up on the right, as a spreadsheet's */
            const body = result.header ? result.rows.slice(1) : result.rows;
            const columns = [];
            for (let c = 0; c < Tabular.columns(result.rows); c++)
                columns.push(body.length && body.every((row) => Tabular.number(Tabular.text(row[c])) !== null)
                             ? { align: "right" } : {});
            region = Tabular.value({ type: "table", rows: result.rows, header: result.header,
                                     name: result.name || undefined, origin: result.origin,
                                     columns: columns });
            const width = page.width - margins.left - margins.right;
            region.width = width;
            region.height = Tabular.height(region, width, form.file.document.textStyles);
        }
        if (point) {
            region.page = point.page;
            region.x = Math.max(0, Math.min(page.width - (region.width || 200), point.x));
            region.y = Math.max(0, point.y);
            if (!region.width) {
                region.width = page.width - margins.left - margins.right;
                region.height = 30;
            }
        }
        form.file.document.regions.push(region);
        if (!point)
            form.placeNewRegion(region);
        /* a table longer than its page goes on in frames, a page each, as a
         * long text does */
        let frames = [];
        if (result.as !== "matrix") {
            frames = Tabular.paginate(form.file.document, form.file.document.regions.indexOf(region));
            form.file.document.regions.push(...frames);
        }
        form.rebuild();
        form.recalculate();
        form.file.dirty = true;
        form.commit(label);
        const at = form.file.document.regions.indexOf(region);
        form.pageSelection = at;
        form.renderPageView();
        form.revealRegion(at);
        form.Status.Text = result.as === "matrix"
            ? Locale.Text("Imported the matrix {0}", result.name)
            : frames.length
            ? Locale.Text("Imported a table of {0} rows, in {1} frames: it does not fit a page",
                          result.rows.length, frames.length + 1)
            : Locale.Plural("Imported a table of {0} row", "Imported a table of {0} rows",
                            result.rows.length);
    }

    static insertImage(form, path, point) {
        if (!form.canEdit()) return;
        try {
            const bytes = File.LoadBytes(path);
            form.insertImageBytes(bytes, Path.Name(path), point,
                                  point ? "Drop an image" : "Insert image",
                                  !point);
        } catch (error) {
            Message.Error("Could not insert {0}: {1}", path, error.message);
        }
    }

    static insertImageBytes(form, bytes, alt, point, label, settings) {
        const bitmap = Bitmap.FromBytes(bytes);
        if (!bitmap || !(bitmap.Width > 0) || !(bitmap.Height > 0))
            throw new Error("there is no image");
        const page = form.pageSize();
        const margins = form.pageMargins();
        const content = page.width - margins.left - margins.right;
        const width = Math.min(bitmap.Width, content);
        const height = width * bitmap.Height / bitmap.Width;
        const data = {
            type: "image",
            data: bytes.ToBase64(),
            pixelWidth: bitmap.Width,
            pixelHeight: bitmap.Height,
            crop: { x: 0, y: 0, width: bitmap.Width, height: bitmap.Height },
            alt: alt || "Image"
        };
        if (point) {
            data.page = point.page;
            data.x = Math.max(0, Math.min(page.width - width,
                                          point.x - width / 2));
            data.y = Math.max(0, Math.min(page.height - height, point.y));
            data.width = width;
            data.height = height;
        }
        form.file.document.regions.push(data);
        if (!point) {
            form.placeNewRegion(data);
            data.width = width;
            data.height = height;
        }
        form.rebuild();
        form.recalculate();
        form.file.dirty = true;
        form.commit(label);
        const at = form.file.document.regions.indexOf(data);
        form.pageSelection = at;
        form.renderPageView();
        form.revealRegion(at);
        if (settings)
            Timer.After(0, () => form.openRegionSettings(at));
    }
    static MnuInsertMatrixFormula_Click(form) { form.insertMatrix(); }
    static MnuInsertSolve_Click(form) { form.addRegion("solve"); }
    static MnuInsertOde_Click(form) { form.addRegion("ode"); }
    static MnuInsertPage_Click(form) { form.addNewPage(); }
    static MnuInsertSeparator_Click(form) { form.addRegion("separator"); }
    static MnuInsertSnippet_Click(form) { PaperSnippets.openManager(form); }
    static MnuRegionSaveSnippet_Click(form) { PaperSnippets.saveSelection(form); }

    /* ------------------------------------------------------- preferences */

    static loadPreferences(form) {
        const get = (key, fallback) => {
            try {
                return Settings.Get(key, fallback);
            } catch (error) {
                return fallback;
            }
        };
        const decimalSymbol = MathSyntax.normalizeDecimal(
            get("decimalSymbol", "."));
        const argumentSeparator = MathSyntax.normalizeArgument(
            decimalSymbol, get("argumentSeparator", ","));
        form.prefs = {
            auto: get("autoCalculate", true) !== false,
            delay: Math.max(50, Math.min(5000, Number(get("calculateDelay", 250)) || 250)),
            sidebar: get("showSidebar", true) !== false,
            reopen: get("reopenLast", false) === true,
            carryUnits: get("carryUnits", false) === true,
            recent: Math.max(0, Math.min(20, Number(get("recentCount", 8)) || 0)),
            precision: Document.precisionValue(get("defaultPrecision", 10)),
            resultFormat: ResultFormat.of(get("defaultResultFormat", null)),
            decimalSymbol: decimalSymbol,
            argumentSeparator: argumentSeparator
        };
        MathSyntax.set(decimalSymbol, argumentSeparator);
        /* the person's own units, which every paper has (Insert > Unit) */
        const units = get("units", []);
        Engine.globalUnits = Array.isArray(units)
            ? units.filter((u) => u && typeof u.symbol === "string" && typeof u.definition === "string")
            : [];
        form.recentFiles = [];
        const recent = get("recentFiles", []);
        if (Array.isArray(recent))
            for (let i = 0; i < recent.length; i++)
                if (typeof recent[i] === "string" && recent[i])
                    form.recentFiles.push(recent[i]);
        form.autoCalc = form.prefs.auto;
        Pdf.hideStale = form.autoCalc !== false;
        const width = Number(get("sidebarWidth", 270));
        form.sidebarWidth = Math.max(160, Math.min(600,
            Number.isFinite(width) ? width : 270));
        form.spellCheck = get("checkSpelling", true) !== false;
        const spellLanguage = get("spellLanguage", "");
        form.spellLanguage = typeof spellLanguage === "string"
                           ? spellLanguage : "";
    }

    static savePreference(form, key, value) {
        try {
            Settings.Set(key, value);
        } catch (error) {
            Logger.Warning("math-papper: could not keep a setting: " + error.message);
        }
    }

    /* ------------------------------------------------------------- spelling */

    /* The settings live in Settings, never in the paper.  `PaperSpell`
     * owns the optional runtime global and its missing-dictionary guard. */
    static spellCode(form) {
        return form ? PaperSpell.language(form.spellLanguage) : "";
    }

    static spellReady(form) {
        return PaperSpell.ready(PaperMenus.spellCode(form));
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
        const choices = PaperMenus.spellChoices();
        const ready = PaperMenus.spellReady(form);
        if (form.MnuSpellCheck) {
            form.MnuSpellCheck.Enabled = ready;
            form.MnuSpellCheck.Value = ready && form.spellCheck !== false;
        }
        if (form.MnuSpellLanguage) {
            form.MnuSpellLanguage.Items = choices.map((choice) => choice.label);
            form.MnuSpellLanguage.Enabled = choices.length > 1;
            const code = PaperMenus.spellCode(form);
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
                                 PaperMenus.spellCode(form));
    }

    static MnuSpellCheck_Click(form, on) {
        const check = on === undefined ? form.spellCheck === false
                                       : on === true;
        if (check && !PaperMenus.spellReady(form)) {
            PaperMenus.syncSpellMenu(form);
            form.Status.Text = Locale.Text("No spelling dictionary is installed");
            return;
        }
        form.spellCheck = check;
        form.savePreference("checkSpelling", check);
        PaperMenus.syncSpellMenu(form);
        PaperMenus.applySpellSettings(form);
        form.Status.Text = check
            ? Locale.Text("Spelling while editing is on")
            : Locale.Text("Spelling while editing is off");
    }

    static MnuSpellLanguage_Click(form, index) {
        const choices = PaperMenus.spellChoices();
        const choice = choices[index];
        if (!choice)
            return;
        form.spellLanguage = choice.code;
        form.savePreference("spellLanguage", choice.code);
        PaperMenus.syncSpellMenu(form);
        PaperMenus.applySpellSettings(form);
        form.Status.Text = choice.code
            ? Locale.Text("Spelling language: {0}", choice.label)
            : Locale.Text("Spelling follows the desktop's language");
    }

    static MnuSpellReview_Click(form) {
        if (!form.file || !form.file.document) {
            form.Status.Text = Locale.Text("Open a paper first");
            return;
        }
        if (!PaperMenus.spellReady(form)) {
            form.Status.Text = Locale.Text("No spelling dictionary is installed");
            return;
        }
        SpellingForm.review(form.file.document, PaperMenus.spellCode(form), {
            onReplace: (issue, replacement) =>
                PaperMenus.replaceSpelling(form, issue, replacement),
            onGo: (issue) => PaperMenus.goToSpelling(form, issue)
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

    /* Menu items built from data: recent files, zoom presets, Greek
     * letters, and the check items' starting ticks. */
    static buildMenus(form) {
        form.zoomPresets = [0.5, 0.75, 1, 1.25, 1.5, 2];
        form.MnuViewZoom.Items = form.zoomPresets.map((z) => Math.round(z * 100) + "%");
        form.greekLetters = "αβγδεζηθικλμνξπρστυφχψωΓΔΘΛΞΠΣΦΨΩ".split("");
        form.MnuInsertGreek.Items = form.greekLetters;
        form.MnuViewToolbar.Value = true;
        form.MnuViewFormatBar.Value = true;
        form.MnuViewSidebar.Value = true;
        form.MnuViewStatus.Value = true;
        form.MnuMathAuto.Value = form.autoCalc;
        form.AutoCalc.Active = form.autoCalc;
        form.showRecent();
        form.buildTemplates();
        form.buildExamples();
        form.syncZoomMenu();
        PaperMenus.syncSpellMenu(form);
    }

    /* One decision for the menu's Open recent and the welcome page's list:
     * the same papers, in the same order, with the folder beside a name that
     * two papers can share.  **With nothing to go back to, the door to
     * suggest is the other one** -- a first run's blue button is New, while
     * after one paper it is Open. */
    static showRecent(form) {
        const items = form.recentFiles.slice(0, form.prefs.recent);
        const labels = items.map((path) =>
            Path.Name(path) + "  —  " + Path.Parent(path));
        form.MnuFileRecent.Items = labels;
        form.MnuFileRecent.Enabled = items.length > 0;

        const empty = items.length === 0;
        form.WelcomeRecent.Items = empty ? [Locale.Text("(none yet)")] : labels;
        form.LblWelcomeRecent.Visible = !empty;
        form.WelcomeRecent.Visible    = !empty;
        form.WelcomeRecent.Enabled    = !empty;
        form.BtnWelcomeOpen.Style = empty ? "" : "suggested-action";
        form.BtnWelcomeNew.Style  = empty ? "suggested-action" : "";
    }

    /* The papers that show what the program does, from the project's
     * examples folder; a build without them has an empty, disabled menu. */
    static buildExamples(form) {
        form.exampleFiles = [];
        const dir = Path.Join(Application.Directory, "examples");
        let names = [];
        try {
            names = Directory.List(dir, "*.mpaper");
        } catch (error) {
            names = [];
        }
        names.sort();
        for (let i = 0; i < names.length; i++) {
            const name = Path.Name(names[i]);
            if (Path.Extension(name).toLowerCase() !== "mpaper")
                continue;
            form.exampleFiles.push(Path.Join(dir, name));
        }
        form.MnuFileExamples.Items = form.exampleFiles.map((path) =>
            Path.Stem(Path.Name(path)).split("-").join(" "));
        form.MnuFileExamples.Enabled = form.exampleFiles.length > 0;
    }

    static rememberRecent(form, path) {
        if (!path || !form.prefs || form.prefs.recent <= 0)
            return;
        const list = [path];
        for (let i = 0; i < form.recentFiles.length; i++)
            if (form.recentFiles[i] !== path)
                list.push(form.recentFiles[i]);
        form.recentFiles = list.slice(0, 20);
        form.savePreference("recentFiles", form.recentFiles);
        form.savePreference("lastFile", path);
        form.showRecent();
    }

    static MnuFileRecent_Click(form, index) { form.openRecent(index); }

    /* A row of the welcome page's list is the menu's entry of the same
     * index, so it opens the same paper.  The selection is dropped
     * afterwards: choosing the paper that is already chosen is not a change,
     * and GTK rightly does not report one -- so the same row twice would do
     * nothing the second time. */
    static WelcomeRecent_Select(form) {
        const index = form.WelcomeRecent.Index;
        form.WelcomeRecent.Index = -1;
        if (index >= 0)
            form.openRecent(index);
    }

    static openRecent(form, index) {
        const path = form.recentFiles[index];
        if (!path)
            return;
        if (!File.Exists(path)) {
            Message.Warning("{0} is not there any more", path);
            form.recentFiles.splice(index, 1);
            form.savePreference("recentFiles", form.recentFiles);
            form.showRecent();
            return;
        }
        form.whenSaved(() => form.open(path));
    }

    static buildTemplates(form) {
        form.templateFiles = [];
        const dir = Path.Join(Application.Directory, "templates");
        let names = [];
        try {
            names = Directory.List(dir, "*.mpaper");
        } catch (error) {
            names = [];
        }
        names.sort();
        for (let i = 0; i < names.length; i++) {
            const name = Path.Name(names[i]);
            if (Path.Extension(name).toLowerCase() !== "mpaper")
                continue;
            form.templateFiles.push(Path.Join(dir, name));
        }
        form.MnuFileTemplates.Items = form.templateFiles.map((path) =>
            Path.Stem(Path.Name(path)).split("-").join(" "));
        form.MnuFileTemplates.Enabled = form.templateFiles.length > 0;
    }

    /* A template opens as an untitled paper: the file is a starting point,
     * not the document. */
    static MnuFileTemplates_Click(form, index) {
        const path = form.templateFiles ? form.templateFiles[index] : null;
        if (!path)
            return;
        form.whenSaved(() => {
            try {
                const document = Document.parse(File.Load(path));
                form.newDocument(document, "");
                form.file.dirty = true;
                form.updateTitle();
                form.updateStatus();
                form.Status.Text = Locale.Text(
                    "New paper from {0}",
                    Path.Stem(Path.Name(path)).split("-").join(" "));
            } catch (error) {
                Message.Error("Could not open the template {0}: {1}",
                              Path.Name(path), error.message);
            }
        });
    }

    static MnuFileExamples_Click(form, index) {
        const path = form.exampleFiles ? form.exampleFiles[index] : null;
        if (path)
            form.whenSaved(() => form.open(path));
    }

    static syncZoomMenu(form) {
        if (!form.zoomPresets)
            return;
        const at = form.zoomPresets.indexOf(form.pageState.zoom || 1);
        form.MnuViewZoom.Value = at;
    }

    /* --------------------------------------------------- unsaved changes */

    /* Run `then` once the paper may be replaced: at once when it has no
     * unsaved changes; otherwise after Save, Discard or Cancel. */
    static whenSaved(form, then) {
        if (!form.file.dirty || !form.file.document) {
            then();
            return;
        }
        const name = form.file.path ? Path.Name(form.file.path) : "This paper";
        const dlg = new Form();
        dlg.Text = Locale.Text("Unsaved changes");
        dlg.Modal = true;
        dlg.Resizable = false;
        dlg.Width = 470;
        dlg.Height = 170;

        const panel = new Panel();
        panel.Arrangement = "Vertical";
        panel.Spacing = 16;
        panel.Margin = 16;
        panel.HAlign = "Fill";
        panel.VAlign = "Center";

        const message = new Label();
        message.Text = Locale.Text("{0} has changes that are not saved. What should be done with them?",
                                   name);
        message.Wrap = true;
        message.HAlign = "Start";
        panel.Add(message);

        const row = new Panel();
        row.Arrangement = "Horizontal";
        row.Spacing = 8;
        row.HAlign = "End";

        const discard = new Button();
        discard.Text = Locale.Text("Discard without saving");
        discard.On("Click", () => {
            dlg.Close();
            Timer.After(0, () => {
                form.file.dirty = false;
                form.forgetRecovery();
                then();
            });
        });
        const cancel = new Button();
        cancel.Text = Locale.Text("Cancel");
        cancel.Cancel = true;
        cancel.On("Click", () => dlg.Close());
        const save = new Button();
        save.Text = Locale.Text("Save");
        save.Default = true;
        save.Style = "suggested-action";
        save.On("Click", () => {
            dlg.Close();
            /* The dialog has to be gone before the main window is closed or
             * the file chooser is opened over it. */
            Timer.After(0, () => form.saveThen(then));
        });
        row.Add(discard);
        row.Add(cancel);
        row.Add(save);
        panel.Add(row);
        dlg.Add(panel);
        dlg.Show();
        /* Enter saves, Escape cancels, and the safe choice starts focused. */
        Timer.After(0, () => save.SetFocus());
    }

    /* Save, asking for a path when the paper has none, and run `then` only
     * when the file was written. */
    static saveThen(form, then) {
        if (!form.canEdit())
            return;
        if (form.file.path) {
            form.save(form.file.path);
            if (then && !form.file.dirty)
                then();
            return;
        }
        Dialog.SaveFile("Save the calculation paper",
                        { Name: "paper.mpaper",
                          Filters: [["Math Papper", "*.mpaper"],
                                    ["All files", "*"]] },
                        (path) => {
            form.save(path);
            if (then && !form.file.dirty)
                then();
        });
    }


    /* ---------------------------------------------------------- File menu */

    static MnuFileClose_Click(form) {
        form.whenSaved(() => form.closePaper());
    }

    /* ---------------------------------------------------------- Edit menu */

    static selectedView(form) {
        const index = form.pageSelection;
        return index >= 0 && index < form.views.count ? form.views.at(index) : null;
    }

    static MnuEditCut_Click(form) {
        return PaperRegions.cutSelected(form);
    }

    static MnuEditCopyRegion_Click(form) {
        const view = form.selectedView();
        if (view)
            form.copyRegion(view);
    }

    static MnuEditCopyImage_Click(form) {
        const index = form.pageSelection;
        const region = index >= 0 && form.file.document
                     ? form.file.document.regions[index] : null;
        if (!region || region.type === "pagebreak") {
            form.Status.Text = Locale.Text("Select a region first");
            return;
        }
        form.copyRegionImage(region);
    }

    static MnuEditDuplicate_Click(form) {
        if (!form.canEdit()) return;
        const view = form.selectedView();
        if (view)
            form.duplicateRegion(view);
    }

    static MnuEditPreferences_Click(form) {
        PreferencesForm.edit(form.prefs, (prefs) => {
            form.prefs = prefs;
            form.savePreference("autoCalculate", prefs.auto);
            form.savePreference("calculateDelay", prefs.delay);
            form.savePreference("showSidebar", prefs.sidebar);
            form.savePreference("reopenLast", prefs.reopen);
            form.savePreference("carryUnits", prefs.carryUnits);
            form.savePreference("recentCount", prefs.recent);
            form.savePreference("defaultPrecision", prefs.precision);
            form.savePreference("defaultResultFormat",
                                prefs.resultFormat ? ResultFormat.of(prefs.resultFormat) : null);
            form.savePreference("decimalSymbol", prefs.decimalSymbol);
            form.savePreference("argumentSeparator", prefs.argumentSeparator);
            MathSyntax.set(prefs.decimalSymbol, prefs.argumentSeparator);
            if (Pdf.layouts) {
                Pdf.layouts.clear();
                if (Pdf.lastLayouts)
                    Pdf.lastLayouts.clear();
            }
            form.setAutoCalc(prefs.auto);
            form.showRecent();
            form.renderPageView();
            if (form.session.edit &&
                form.session.edit.view.MathCanvas)
                form.session.edit.view.MathCanvas.Redraw();
            form.updateSelectionInfo();
            form.Status.Text = Locale.Text("Preferences saved");
        });
    }

    /* --------------------------------------------------------------- Find */

    static MnuEditFind_Click(form) { form.openFind(); }
    static BtnFind_Click(form) { form.openFind(); }
    static MnuEditFindNext_Click(form) { form.findNext(1); }

    static openFind(form) {
        if (!form.findPanel) {
            const panel = new Panel();
            panel.Arrangement = "Vertical";
            panel.Spacing = 4;
            panel.Margin = 6;

            const findRow = new Panel();
            findRow.Arrangement = "Horizontal";
            findRow.Spacing = 4;
            const box = new TextBox();
            box.Width = 220;
            box.Placeholder = Locale.Text("Find in formulas and text");
            box.On("Activate", () => form.findNext(1));
            box.On("Change", () => form.findNext(0));
            const previous = new Button();
            previous.Icon = "go-up-symbolic";
            previous.Tooltip = Locale.Text("Previous match");
            previous.On("Click", () => form.findNext(-1));
            const next = new Button();
            next.Icon = "go-down-symbolic";
            next.Tooltip = Locale.Text("Next match (F3)");
            next.On("Click", () => form.findNext(1));
            const count = new Label();
            count.Width = 70;
            count.Style = "dim-label";
            findRow.Add(box);
            findRow.Add(previous);
            findRow.Add(next);
            findRow.Add(count);

            const replaceRow = new Panel();
            replaceRow.Arrangement = "Horizontal";
            replaceRow.Spacing = 4;
            const replacement = new TextBox();
            replacement.Width = 220;
            replacement.Placeholder = Locale.Text("Replace with");
            replacement.On("Activate", () => form.replaceCurrent());
            const replace = new Button();
            replace.Text = Locale.Text("Replace");
            replace.Tooltip = Locale.Text("Replace the match in the selected region");
            replace.On("Click", () => form.replaceCurrent());
            const all = new Button();
            all.Text = Locale.Text("All");
            all.Tooltip = Locale.Text("Replace every match in the paper");
            all.On("Click", () => form.replaceAll());
            replaceRow.Add(replacement);
            replaceRow.Add(replace);
            replaceRow.Add(all);

            const optionRow = new Panel();
            optionRow.Arrangement = "Horizontal";
            optionRow.Spacing = 12;
            const matchCase = new CheckButton();
            matchCase.Text = Locale.Text("Match case");
            matchCase.On("Click", () => {
                form.findState.matchCase = matchCase.Active === true;
                form.findNext(0);
            });
            const wholeWord = new CheckButton();
            wholeWord.Text = Locale.Text("Whole word");
            wholeWord.On("Click", () => {
                form.findState.wholeWord = wholeWord.Active === true;
                form.findNext(0);
            });
            optionRow.Add(matchCase);
            optionRow.Add(wholeWord);

            panel.Add(findRow);
            panel.Add(replaceRow);
            panel.Add(optionRow);
            form.findPanel = panel;
            form.findBox = box;
            form.findCount = count;
            form.replaceBox = replacement;
            form.findCaseBox = matchCase;
            form.findWordBox = wholeWord;
        }
        Popover.Show(form.findPanel, form.BtnFind, { Position: "Bottom" });
        Timer.After(0, () => {
            form.findBox.SetFocus();
            form.findBox.SelectAll();
        });
    }

    /* The occurrences the paper holds, in reading order.  A text region
     * gives its plain words and the offsets the sheet can highlight; a
     * formula, solve, ODE or plot gives its fields, without an offset. */
    static findOptions(form) {
        return form.findState.options();
    }

    static findMatches(form, query) {
        return form.findState.matches(form.file.document, query);
    }

    /* `direction` 1 goes to the next occurrence after the one on screen, -1
     * to the one before, 0 stays on the first one from the selection on. */
    static findNext(form, direction) {
        const query = form.findBox ? form.findBox.Text : "";
        const matches = form.findMatches(query);
        form.findState.note(query);
        if (form.findCount)
            form.findCount.Text = query ? (matches.length ? "" : Locale.Text("No match")) : "";
        if (!matches.length) {
            form.findState.hit = null;
            form.findState.at = -1;
            if (form.file.document)
                form.PageCanvas.Redraw();
            return;
        }
        let at = form.findState.at;
        if (direction === 0 || at < 0 || at >= matches.length) {
            at = 0;
            for (let i = 0; i < matches.length; i++)
                if (matches[i].index >= form.pageSelection) {
                    at = i;
                    break;
                }
        } else {
            at = (at + direction + matches.length) % matches.length;
        }
        form.findState.at = at;
        const hit = matches[at];
        if (form.session.edit && !form.finishSheetEdit())
            return;
        form.pageSelection = hit.index;
        form.findState.hit = hit.highlight
                     ? { index: hit.index, start: hit.start, end: hit.end }
                     : null;
        form.updateSelectionInfo();
        form.renderPageView();
        form.revealRegion(hit.index);
        if (form.findCount)
            form.findCount.Text = Locale.Text("{0} of {1}", at + 1,
                                              matches.length);
        form.Status.Text = Locale.Text(
            "Region {0} · {1} of {2} for “{3}”",
            hit.index + 1, at + 1, matches.length, query);
    }

    /* Replace in the selected region, or the next match when that one holds
     * none; the paper is rebuilt and the change is one undo step. */
    static replaceCurrent(form) {
        if (!form.canEdit()) return;
        if (!form.findBox || !form.replaceBox || !form.file.document)
            return;
        const query = form.findBox.Text, replacement = form.replaceBox.Text;
        const at = form.pageSelection;
        const region = at >= 0 ? form.file.document.regions[at] : null;
        if (!region) {
            form.findNext(1);
            return;
        }
        if (form.session.edit && !form.finishSheetEdit())
            return;
        form.flushEdits();
        const count = Document.replaceIn(region, query, replacement,
                                         form.findOptions());
        if (!count) {
            form.Status.Text = Locale.Text("No “{0}” in region {1}",
                                           query, at + 1);
            form.findNext(1);
            return;
        }
        form.rebuild();
        form.recalculate();
        form.file.dirty = true;
        form.commit("Replace");
        form.Status.Text = Locale.Text("Replaced {0} in region {1}",
                                       count, at + 1);
        form.findNext(0);
    }

    /* Replace every match in the paper, in one undo step. */
    static replaceAll(form) {
        if (!form.canEdit()) return;
        if (!form.findBox || !form.replaceBox || !form.file.document)
            return;
        if (form.session.edit && !form.finishSheetEdit())
            return;
        form.flushEdits();
        const count = Document.replaceText(form.file.document, form.findBox.Text,
                                           form.replaceBox.Text, undefined,
                                           form.findOptions());
        if (!count) {
            form.Status.Text = Locale.Text("No “{0}” to replace",
                                           form.findBox.Text);
            return;
        }
        form.rebuild();
        form.recalculate();
        form.file.dirty = true;
        form.commit("Replace all");
        form.Status.Text = Locale.Plural(
            "Replaced {0} match", "Replaced {0} matches", count);
        form.findNext(0);
    }

    /* ---------------------------------------------------------- View menu */

    static MnuViewToolbar_Click(form, on) { form.Toolbar.Visible = on !== false; }
    static MnuViewFormatBar_Click(form, on) { form.FormatBar.Visible = on !== false; }
    static MnuViewStatus_Click(form, on) { form.Status.Visible = on !== false; }
    static MnuViewSidebar_Click(form, on) {
        form.setSidebar(on === undefined ? !form.sidebarVisible : on !== false);
    }
    static MnuViewPalette_Click(form) { form.showSideTab(0); }

    static showSideTab(form, index) {
        form.setSidebar(true);
        form.SideTabs.Current = index;
        if (index === 1)
            form.refreshPages();
        else if (index === 2)
            form.updateFramePanel();
    }

    static MnuViewPages_Click(form) { form.showSideTab(1); }
    static MnuViewFrame_Click(form) { form.showSideTab(2); }

    static pagesVisible(form) {
        return form.sidebarVisible && form.SideTabs.Current === 1;
    }

    /* A thumbnail per page, drawn at a quarter size; the current page has a
     * blue border.  The tab builds them when it is shown, not on every
     * keystroke. */
    static refreshPages(form) {
        if (!form.file.document || !form.PagesHost)
            return;
        if (form.runner.passJob || Engine.passing) {
            form.schedulePages();
            return;
        }
        form.pageState.dirty = false;
        form.pageState.timer = null;
        const host = form.PagesHost;
        host.Clear();
        form.pageState.thumbs = [];
        const page = Document.pageOf(form.file.document);
        const pages = Math.max(1, Pdf.pageCount(form.file.document));
        const scale = 0.25;
        const width = Math.max(80, Math.round(page.width * scale));
        const height = Math.max(60, Math.round(page.height * scale));
        for (let n = 1; n <= pages; n++) {
            let bitmap = null;
            try {
                bitmap = Pdf.pageBitmap(form.file.document, n, scale, form.engine);
            } catch (error) {
                bitmap = null;
            }
            const row = new Panel();
            row.Arrangement = "Vertical";
            row.Spacing = 2;
            row.HAlign = "Center";
            const area = new DrawingArea();
            area.Width = width;
            area.Height = height;
            area.Tooltip = Locale.Text("Page {0}", n);
            area.AccessibleName = Locale.Text("Page {0}", n);
            area.Focusable = true;
            const at = n;
            area.On("GotFocus", () => area.Redraw());
            area.On("LostFocus", () => area.Redraw());
            area.On("KeyPress", (key) => {
                if (key === "Return" || key === "KP_Enter" ||
                    key === "space" || key === "KP_Space") {
                    form.goToPage(at);
                    return true;
                }
                return false;
            });
            area.On("Draw", (p) => {
                p.Color = "#ffffff";
                p.Rectangle(0, 0, width, height);
                p.Fill();
                if (bitmap)
                    p.Image(bitmap, 0, 0, width, height);
                /* Every page has a hairline edge, or a white thumbnail on the
                 * sidebar's own background is a page nobody can see the shape
                 * of; the page in view takes the blue one. */
                p.Color = "#b6b6b6";
                p.LineWidth = 1;
                p.Rectangle(1, 1, width - 2, height - 2);
                p.Stroke();
                if (form.currentPageNumber() === at) {
                    p.Color = "#3584e4";
                    p.LineWidth = 2;
                    p.Rectangle(1, 1, width - 2, height - 2);
                    p.Stroke();
                }
                if (area.Focused) {
                    p.Color = "#1c71d8";
                    p.LineWidth = 2;
                    p.Rectangle(3, 3, width - 6, height - 6);
                    p.Stroke();
                }
            });
            area.On("MouseDown", (x, y, button) => {
                if (button === 1)
                    form.goToPage(at);
            });
            row.Add(area);
            const label = new Label();
            label.Text = Locale.Text("Page {0}", n);
            label.HAlign = "Center";
            label.Style = "dim-label";
            row.Add(label);
            let empty = true;
            for (const region of form.file.document.regions) {
                const geometry = Document.geometryOf(region);
                if (geometry && geometry.page === n &&
                    region.type !== "pagebreak") {
                    empty = false;
                    break;
                }
            }
            const tools = new Panel();
            tools.Arrangement = "Horizontal";
            tools.Spacing = 0;
            tools.HAlign = "Center";
            const tool = (text, tip, enabled, fn) => {
                const button = new Button();
                button.Text = text;
                button.Tooltip = tip;
                button.AccessibleName = tip;
                button.Style = "flat";
                button.Height = 26;
                button.Enabled = enabled;
                button.On("Click", fn);
                tools.Add(button);
                return button;
            };
            tool("Before", "Insert a page before this one", true,
                 () => form.insertPage(n, "before"));
            tool("After", "Insert a page after this one", true,
                 () => form.insertPage(n, "after"));
            tool("↑", "Move this page up", n > 1,
                 () => form.movePage(n, -1));
            tool("↓", "Move this page down", n < pages,
                 () => form.movePage(n, 1));
            tool("⧉", "Duplicate this page with its regions", true,
                 () => form.duplicatePage(n));
            if (empty && pages > 1)
                tool("×", "Remove this empty page", true,
                     () => form.removePage(n));
            row.Add(tools);
            host.Add(row);
            form.pageState.thumbs.push(area);
        }
        form.pageState.at = form.pageAtTop();
        form.pageState.count = pages;
    }

    /* The current page's border: only the page that lost it and the one that
     * took it are drawn again. */
    static markPages(form, previous) {
        if (!form.pageState.thumbs)
            return;
        const was = form.pageState.thumbs[(previous || 0) - 1];
        const now = form.pageState.thumbs[form.pageState.at - 1];
        if (was)
            was.Redraw();
        if (now && now !== was)
            now.Redraw();
    }

    /* Coalesce the rebuilds a burst of edits would ask for. */
    static schedulePages(form) {
        form.pageState.dirty = true;
        if (!form.pagesVisible() || form.pageState.timer)
            return;
        form.pageState.timer = Timer.After(400, () => {
            form.pageState.timer = null;
            if (!form.pagesVisible() || !form.pageState.dirty)
                return;
            if (form.runner.passJob || form.runner.sceneWork.length) {
                form.schedulePages();
                return;
            }
            form.refreshPages();
        });
    }

    static MnuViewZoom_Click(form, index) {
        const zoom = form.zoomPresets[index];
        if (zoom)
            form.setPageZoom(zoom);
    }

    static MnuViewZoomWidth_Click(form) {
        const size = form.sheetSize();
        const room = Math.max(200, form.Scroll.Width - 2 * size.pad - 24);
        form.setPageZoom(room / (size.width * Document.CanvasUnits));
    }

    static MnuViewPage_Click(form) {
        if (!form.file.document)
            return;
        const pages = Math.max(1, Pdf.pageCount(form.file.document));
        AskText.Prompt(Locale.Text("Page (1–{0})", pages), (text) => {
            const page = Math.floor(Number(text));
            if (page >= 1 && page <= pages)
                form.goToPage(page);
            else
                form.Status.Text = Locale.Text("There is no page {0}", text);
        }, { Title: Locale.Text("Go to page"), Initial: String(form.currentPageNumber()) });
    }

    static goToPage(form, page) {
        if (!form.file.document)
            return;
        const pages = Math.max(1, Pdf.pageCount(form.file.document));
        const at = Math.max(1, Math.min(pages, Math.floor(Number(page) || 1)));
        form.pageSelection = -1;
        form.updateSelectionInfo();
        form.Scroll.ScrollY = Math.max(0, form.sheetPageY(at) - 20);
        form.updateStatus();
        form.PageCanvas.SetFocus();
    }

    static stepPage(form, direction) {
        if (!form.file.document)
            return;
        const pages = Math.max(1, Pdf.pageCount(form.file.document));
        const at = Math.max(1, Math.min(pages,
                                        form.currentPageNumber() + direction));
        form.goToPage(at);
    }

    static MnuViewProblems_Click(form) { form.showProblems(); }

    /* Problems: Previous and Next walk the list without closing it. */
    static stepProblem(form, step) {
        const problems = form.problems || [];
        if (!problems.length)
            return;
        if (form.problemAt < 0)
            form.problemAt = step > 0 ? 0 : problems.length - 1;
        else
            form.problemAt = (form.problemAt + step + problems.length) %
                             problems.length;
        form.jumpToProblem(problems[form.problemAt]);
    }

    static jumpToProblem(form, problem) {
        if (!problem || !form.file.document)
            return;
        form.pageSelection = problem.index;
        form.updateSelectionInfo();
        form.renderPageView();
        form.revealRegion(problem.index);
        form.Status.Text = problem.error;
    }

    static showProblems(form) {
        if (!form.file.document)
            return;
        if (!form.problemsPanel) {
            const panel = new Panel();
            panel.Arrangement = "Vertical";
            panel.Spacing = 4;
            panel.Margin = 6;
            panel.Width = 420;
            const title = new Label();
            title.Text = Locale.Text("Problems");
            title.Style = "heading";
            title.HAlign = "Start";
            panel.Add(title);
            const list = new Panel();
            list.Arrangement = "Vertical";
            list.Spacing = 2;
            list.HAlign = "Fill";
            list.HExpand = true;
            list.Width = 400;
            const scroller = new Scroller();
            scroller.Scrollbars = "Vertical";
            scroller.HExpand = true;
            scroller.Width = 400;
            scroller.Height = 300;
            scroller.Add(list);
            panel.Add(scroller);
            form.problemsScroller = scroller;
            const nav = new Panel();
            nav.Arrangement = "Horizontal";
            nav.Spacing = 6;
            nav.HAlign = "End";
            const previous = new Button();
            previous.Text = Locale.Text("Previous");
            previous.Width = 110;
            previous.Height = 32;
            previous.On("Click", () => form.stepProblem(-1));
            nav.Add(previous);
            const next = new Button();
            next.Text = Locale.Text("Next");
            next.Width = 110;
            next.Height = 32;
            next.On("Click", () => form.stepProblem(1));
            nav.Add(next);
            panel.Add(nav);
            form.problemsPanel = panel;
            form.problemsList = list;
        }
        const list = form.problemsList;
        list.Clear();
        const problems = [];
        for (let i = 0; i < form.file.document.regions.length; i++) {
            const error = form.regionError(form.file.document.regions[i]);
            const warning = form.regionWarning(form.file.document.regions[i]);
            if (error)
                problems.push({ index: i, error: error });
            else if (warning)
                problems.push({ index: i,
                                error: Locale.Text("Warning: {0}", warning) });
        }
        if (!problems.length) {
            const none = new Label();
            none.Text = Locale.Text("No errors");
            none.HAlign = "Start";
            list.Add(none);
        }
        for (let p = 0; p < problems.length; p++) {
            const problem = problems[p];
            const region = form.file.document.regions[problem.index];
            const button = new Button();
            button.Text = Locale.Text("Region {0} · {1} — {2}",
                                      problem.index + 1,
                                      form.regionLabel(region),
                                      problem.error);
            button.Tooltip = problem.error;
            button.Style = "flat";
            button.HAlign = "Fill";
            button.Ellipsize = "End";
            button.Width = 396;
            button.On("Click", () => form.jumpToProblem(problem));
            list.Add(button);
        }
        /* A popover tall enough for its list and no taller: one problem
         * should not leave 300 points of blank paper under it. */
        form.problemsScroller.Height =
            Math.min(300, Math.max(56, problems.length * 34 + 8));
        form.problems = problems;
        form.problemAt = -1;
        Popover.Show(form.problemsPanel,
                     form.Status.Visible ? form.Status : form.PageCanvas,
                     { Position: "Top" });
    }

    static BtnZoomMenu_Click(form) {
        if (!form.zoomPanel) {
            const panel = new Panel();
            panel.Arrangement = "Vertical";
            panel.Spacing = 2;
            panel.Margin = 6;
            const presets = form.zoomPresets.concat(["width"]);
            for (let i = 0; i < presets.length; i++) {
                const zoom = presets[i];
                const button = new Button();
                button.Text = zoom === "width" ? Locale.Text("Fit the page width")
                                               : Math.round(zoom * 100) + "%";
                button.Style = "flat";
                button.On("Click", () => {
                    Popover.Close(panel);
                    if (zoom === "width")
                        form.MnuViewZoomWidth_Click();
                    else
                        form.setPageZoom(zoom);
                });
                panel.Add(button);
            }
            form.zoomPanel = panel;
        }
        Popover.Show(form.zoomPanel, form.BtnZoomMenu, { Position: "Bottom" });
    }

    /* -------------------------------------------------------- Insert menu */

    static MnuInsertFunction_Click(form) { form.insertFunction(); }
    static MnuInsertUnit_Click(form) { form.insertUnit(); }
    static MnuInsertGreek_Click(form, index) { form.paletteInsert(form.greekLetters[index]); }

    /* Insert > Function: the dialog answers a template, which goes where a
     * palette button's would. */
    static insertFunction(form) {
        if (!form.canEdit()) return;
        const back = form.session.edit ? form.session.edit.index : -1;
        InsertFunctionForm.choose((fn) => {
            if (back >= 0 && (!form.session.edit || form.session.edit.index !== back))
                form.startSheetEdit(back, true);
            form.paletteInsert(fn.template);
        });
    }

    static insertUnit(form) {
        if (!form.canEdit()) return;
        const back = form.session.edit ? form.session.edit.index : -1;
        InsertUnitForm.choose(form.engine, (unit) => {
            if (back >= 0 && (!form.session.edit || form.session.edit.index !== back))
                form.startSheetEdit(back, true);
            form.paletteInsert(unit.symbol);
        }, { onUnits: (list) => PaperMenus.keepUnits(form, list) });
    }

    /* The person's own units changed (Insert > Unit): kept in Settings,
     * read again with the paper's, and the paper worked out again. */
    static keepUnits(form, list) {
        Engine.globalUnits = list.slice();
        form.savePreference("units", Engine.globalUnits);
        if (form.file && form.file.document)
            form.engine.prepare(form.file.document);
        else
            Units.defineUnits(Engine.globalUnits);
        form.recalculate();
    }

    /* Insert > Matrix: rows and columns in a popover, then a matrix of empty
     * slots -- in the open formula, or as a new one. */
    static insertMatrix(form) {
        if (!form.matrixPanel) {
            const panel = new Panel();
            panel.Arrangement = "Vertical";
            panel.Spacing = 6;
            panel.Margin = 10;
            const caption = new Label();
            caption.Text = Locale.Text("Matrix size");
            caption.Style = "heading";
            const row = new Panel();
            row.Arrangement = "Horizontal";
            row.Spacing = 6;
            const rows = new SpinBox();
            rows.Min = 1;
            rows.Max = 12;
            rows.Decimals = 0;
            rows.Value = 2;
            const times = new Label();
            times.Text = "×";
            const columns = new SpinBox();
            columns.Min = 1;
            columns.Max = 12;
            columns.Decimals = 0;
            columns.Value = 2;
            row.Add(rows);
            row.Add(times);
            row.Add(columns);
            const insert = new Button();
            insert.Text = Locale.Text("Insert");
            insert.Style = "suggested-action";
            insert.On("Click", () => {
                Popover.Close(panel);
                form.paletteInsert(Catalog.matrixTemplate(rows.Value, columns.Value));
            });
            panel.Add(caption);
            panel.Add(row);
            panel.Add(insert);
            form.matrixPanel = panel;
        }
        /* Beside the palette that asked for it, or under the matrix button
         * when the sidebar is away. */
        if (form.sidebarVisible)
            Popover.Show(form.matrixPanel, form.SideTabs, { Position: "Right" });
        else
            Popover.Show(form.matrixPanel, form.BtnMatrix, { Position: "Bottom" });
    }

    /* --------------------------------------------------------- Format menu */

    static MnuFormatAlignLeft_Click(form) { form.alignFromBar("left"); }
    static MnuFormatAlignCenter_Click(form) { form.alignFromBar("center"); }
    static MnuFormatAlignRight_Click(form) { form.alignFromBar("right"); }
    static MnuFormatAlignJustify_Click(form) { form.alignFromBar("justify"); }

    /* Align regions: with several selected, the primary is the edge and
     * the rest of the selection on its page follows.  With one selected,
     * the regions around it that are near the same column (left, horizontal
     * centers, right) or row (top, vertical centers, bottom) line up. */
    static alignRegions(form, edge) {
        if (!form.canEdit()) return;
        const index = form.pageSelection;
        const anchorRegion = index >= 0 ? form.file.document.regions[index] : null;
        const anchorGeometry = anchorRegion ? Document.geometryOf(anchorRegion)
                                             : null;
        const anchor = index >= 0 ? form.regionRect(index) : null;
        if (!anchor || !anchorGeometry) {
            form.Status.Text = Locale.Text("Select the region the others line up with");
            return;
        }
        if (form.refuseLocked(anchorRegion))
            return;
        const rectAt = (i) => form.regionRect(i);
        const leastAt = (region, geometry) =>
            form.regionLeastWidth(region, geometry.width);
        const horizontal = edge === "left" || edge === "hcenter" ||
                           edge === "right";
        const labels = { left: "left edges", hcenter: "horizontal centers",
                         right: "right edges", top: "top edges",
                         vcenter: "vertical centers", bottom: "bottom edges" };
        const label = Locale.Text(labels[edge] || "edges");
        form.flushEdits();
        const indices = form.selectedIndices().filter((i) => {
            const region = form.file.document.regions[i];
            return region && region.locked !== true;
        });
        let moved = 0;
        if (indices.length > 1) {
            /* The primary is the edge; the rest of the selection follows. */
            moved = Document.alignSelected(form.file.document, indices, index,
                                           edge, rectAt, leastAt);
        } else {
            /* One region selected: the regions around it line up with it. */
            const value = (rect) => {
                if (edge === "left") return rect.x;
                if (edge === "right") return rect.x + rect.width;
                if (edge === "hcenter")
                    return rect.x + rect.width / 2;
                if (edge === "top") return rect.y;
                if (edge === "bottom") return rect.y + rect.height;
                return rect.y + rect.height / 2;
            };
            const anchorAt = value(anchor);
            const reach = horizontal ? 60 : 30;
            const page = form.pageSize();
            for (let i = 0; i < form.file.document.regions.length; i++) {
                if (i === index)
                    continue;
                const region = form.file.document.regions[i];
                const geometry = Document.geometryOf(region);
                const rect = geometry ? rectAt(i) : null;
                if (!geometry || !rect || region.locked === true ||
                    geometry.page !== anchorGeometry.page)
                    continue;
                if (horizontal) {
                    const apart = rect.y >= anchor.y + anchor.height ||
                                  rect.y + rect.height <= anchor.y;
                    if (!apart || Math.abs(value(rect) - anchorAt) >= reach)
                        continue;
                } else if (Math.abs(value(rect) - anchorAt) >= reach) {
                    continue;
                }
                const delta = anchorAt - value(rect);
                if (Math.abs(delta) < 1e-9)
                    continue;
                Document.moveRegion(region, geometry,
                                    horizontal ? delta : 0,
                                    horizontal ? 0 : delta, page,
                                    leastAt(region, geometry));
                moved++;
            }
        }
        if (!moved) {
            form.Status.Text = indices.length > 1
                ? Locale.Text(
                    "The selected regions are already aligned on their {0}",
                    label)
                : Locale.Text("No nearby region needed aligning to the {0}",
                              label);
            return;
        }
        form.file.dirty = true;
        form.renderPageView();
        form.updateSelectionInfo();
        form.commit(Locale.Text("Align {0}", label));
        form.Status.Text = Locale.Plural(
            "Aligned {0} region to {1}", "Aligned {0} regions to {1}",
            moved, label);
    }

    /* Distribute: the first and last selected stay, the gaps between the
     * others become equal. */
    static distributeRegions(form, axis) {
        if (!form.canEdit()) return;
        const indices = form.selectedIndices().filter((i) => {
            const region = form.file.document.regions[i];
            return region && region.locked !== true;
        });
        if (indices.length < 3) {
            form.Status.Text = Locale.Text("Select three regions to distribute");
            return;
        }
        form.flushEdits();
        const moved = Document.distributeSelected(
            form.file.document, indices, axis,
            (i) => form.regionRect(i),
            (region, geometry) =>
                form.regionLeastWidth(region, geometry.width));
        if (!moved) {
            form.Status.Text = Locale.Text("The selected regions are already distributed");
            return;
        }
        form.file.dirty = true;
        form.renderPageView();
        form.updateSelectionInfo();
        form.commit(axis === "x" ? "Distribute horizontally"
                                 : "Distribute vertically");
        form.Status.Text = Locale.Plural(
            "{0} region distributed", "{0} regions distributed", moved);
    }

    static MnuFormatCrop_Click(form) { form.MnuCtxCrop_Click(); }
    static MnuFormatRegionsLeft_Click(form) { form.alignRegions("left"); }
    static MnuFormatRegionsCenter_Click(form) { form.alignRegions("hcenter"); }
    static MnuFormatRegionsRight_Click(form) { form.alignRegions("right"); }
    static MnuFormatRegionsTop_Click(form) { form.alignRegions("top"); }
    static MnuFormatRegionsMiddle_Click(form) { form.alignRegions("vcenter"); }
    static MnuFormatRegionsBottom_Click(form) { form.alignRegions("bottom"); }
    static MnuFormatDistributeH_Click(form) { form.distributeRegions("x"); }
    static MnuFormatDistributeV_Click(form) { form.distributeRegions("y"); }
    static MnuFormatGroup_Click(form) { form.groupSelected(); }
    static MnuFormatUngroup_Click(form) { form.ungroupSelected(); }
    static MnuFormatFront_Click(form) { form.stackSelected(true); }
    static MnuFormatBack_Click(form) { form.stackSelected(false); }

    /* Separate regions: on each page, a region that overlaps one above it
     * moves down until it clears it, keeping 6 points between them. */
    static MnuFormatSeparate_Click(form) {
        if (!form.canEdit()) return;
        if (!form.file.document)
            return;
        form.flushEdits();
        const moved = Document.separateRegions(form.file.document, 6);
        if (!moved) {
            form.Status.Text = Locale.Text("No region overlaps another");
            return;
        }
        form.file.dirty = true;
        form.renderPageView();
        form.commit("Separate regions");
        form.Status.Text = Locale.Plural(
            "{0} region moved", "{0} regions moved", moved);
    }

    /* ----------------------------------------------------------- Math menu */

    static MnuMathCalculate_Click(form) {
        form.recalculate();
        form.Status.Text = Locale.Text("Calculated");
    }
    static MnuMathAuto_Click(form, on) { form.setAutoCalc(on !== false); }
    static AutoCalc_Click(form) { form.setAutoCalc(form.AutoCalc.Active === true); }

    static setAutoCalc(form, on) {
        if (form.autoCalc === on && form.AutoCalc.Active === on &&
            form.MnuMathAuto.Value === on)
            return;
        form.autoCalc = on;
        Pdf.hideStale = on;
        form.MnuMathAuto.Value = on;
        if (form.AutoCalc.Active !== on)
            form.AutoCalc.Active = on;
        if (form.prefs)
            form.prefs.auto = on;
        form.savePreference("autoCalculate", on);
        if (on)
            form.recalculate();
        form.Status.Text = on
            ? Locale.Text("Automatic calculation is on")
            : Locale.Text("Automatic calculation is off · F9 calculates");
    }

    static MnuMathPrecision_Click(form) {
        form.FormatBar.Visible = true;
        form.MnuViewFormatBar.Value = true;
        form.Precision.SetFocus();
    }

    /* Math > Show steps: the same dialog the formula's context menu opens. */
    static MnuMathSteps_Click(form) { form.MnuCtxSteps_Click(); }

    /* Math > Simplify, Expand and Factor: the selected formula wrapped in
     * the operation, keeping an equation's right side or a definition's
     * name.  With no formula selected it starts one with the call. */
    static symbolicRegion(form, operation, label) {
        if (!form.file.document)
            return;
        const index = form.pageSelection;
        const region = index >= 0 ? form.file.document.regions[index] : null;
        if (!region || region.type !== "math" ||
            !String(region.source || "").trim()) {
            form.addRegion("math");
            const at = form.file.document.regions.length - 1;
            if (at >= 0)
                form.setMathSource(at, operation + "()", label);
            return;
        }
        const source = Engine.symbolicSource(region.source, operation);
        if (!source) {
            form.Status.Text = Locale.Text("Select an expression to {0}",
                                           operation);
            return;
        }
        form.setMathSource(index, source, label);
    }

    static MnuMathFactor_Click(form) { form.symbolicRegion("factor", "Factor"); }
    static MnuMathExpand_Click(form) { form.symbolicRegion("expand", "Expand"); }
    static MnuMathSimplify_Click(form) { form.symbolicRegion("simplify", "Simplify"); }

    /* ------------------------------------------------------------ Help menu */

    static MnuHelpShortcuts_Click(form) { ShortcutsForm.show(); }

    static MnuHelpNotation_Click(form) { form.openNotation(); }
    static MnuHelpAbout_Click(form) {
        AboutBox.Show({
            Name: "Math Papper",
            Summary: Locale.Text("A calculation paper: text, live math with units, plots, solve blocks and ODEs."),
            Copyright: "GPL-2.0-or-later",
            Website: "https://github.com/bintana-math-paper/bintana-math-paper",
            Icon: "accessories-calculator"
        });
    }
}
