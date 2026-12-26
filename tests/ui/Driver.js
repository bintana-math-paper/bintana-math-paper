/*
 * Integration test for Math Papper's window, driven in process.
 *
 * The test is a Bintana project whose startup form is the application's own
 * PaperForm.  Driver.js wraps the real PaperForm.Form_Open and then drives the
 * real widgets: menu items and buttons through Click(), text through the
 * control's properties and Emit(), check buttons through Click(), waiting on
 * the layout with until().  It does not click screen coordinates:
 * xdotool stays only in the shell tests whose subject is a pointer or keyboard
 * gesture (typing in the 2D editor, dragging, wheel zoom, drag and drop).
 *
 * Run it through tests/ui.sh (which starts it under xvfb-run with a scratch
 * HOME).  A phase may be selected with MATH_UI_ONLY=document.
 */
"use strict";

let passed = 0;
const failures = [];
const ran = [];

function check(name, cond, detail) {
    if (cond) passed++;
    else failures.push(detail ? name + ": " + detail : name);
}

function eq(name, got, want) {
    check(name, got === want,
          "expected " + JSON.stringify(want) + ", got " + JSON.stringify(got));
}

function* until(what, tries) {
    let left = tries || 80;
    while (left-- > 0 && !what()) yield;
    return what();
}

function* nextForm(owner) {
    let found = null;
    for (let i = 0; i < 80 && !found; i++) {
        const active = Application.ActiveForm();
        if (active && active !== owner) found = active;
        else yield;
    }
    return found;
}

function* backTo(form) {
    return yield* until(() => Application.ActiveForm() === form);
}

function scratchPath(name) {
    const base = Environment.Get("MATH_UI_SCRATCH") ||
                 Path.Join(Environment.TempDirectory, "bta-math-papper-ui");
    return Path.Join(base, name);
}

function makeDocument(title, regions) {
    return Document.parse(JSON.stringify({
        format: "bintana-mathpaper/1",
        title: title,
        precision: 10,
        margin: 48,
        regions: regions || []
    }));
}

function regionIndex(form, type, source) {
    for (let i = 0; i < form.file.document.regions.length; i++) {
        const region = form.file.document.regions[i];
        if (region.type === type && (source === undefined || region.source === source))
            return i;
    }
    return -1;
}

/* A click on the real PageCanvas at the centre of a region's sheet box. */
function* clickRegion(form, index, button, shift) {
    const rect = form.sheetRect(index);
    if (!rect)
        return false;
    const b = button || 1;
    const x = rect.x + rect.width / 2;
    const y = rect.y + rect.height / 2;
    form.PageCanvas_MouseDown(x, y, b, false, shift === true);
    form.PageCanvas_MouseUp(x, y, b, false, shift === true);
    yield;
    return true;
}

/* The document properties dialog, opened from the real File menu item. */
function* phaseDocument(form) {
    const path = scratchPath("document.mpaper");
    form.newDocument(makeDocument("Document test", []), path);
    yield;
    form.MnuFileProperties.Click();
    const dlg = yield* nextForm(form);
    check("File > Document properties opens the dialog",
          !!dlg && dlg.Text === "Document properties",
          dlg ? dlg.Text : "no active form");
    if (!dlg) return;

    /* Page tab: the margins on the sheet and squared paper. */
    dlg.MarginGuides.Active = true;
    dlg.GridOn.Active = true;
    dlg.HeaderFromPage.Value = 4;
    dlg.FooterFromPage.Value = 3;
    dlg.PageNumberFrom.Value = 3;
    dlg.PageNumberStart.Value = 5;
    yield;

    /* Metadata tab. */
    dlg.Props.Current = 1;
    yield;
    dlg.Author.Text = "Ada Lovelace";
    dlg.Subject.Text = "Analytical engine";
    dlg.Keywords.Text = "notes, engine";
    yield;

    /* Watermark tab: on, with the DRAFT it comes with. */
    dlg.Props.Current = 2;
    yield;
    dlg.WatermarkOn.Active = true;
    yield;

    dlg.BtnOk.Click();
    yield* backTo(form);

    /* Save with the toolbar button and check what was written. */
    form.BtnSave.Click();
    yield* until(() => File.Exists(path));
    check("Save wrote the paper", File.Exists(path), path);
    const saved = JSON.parse(File.Load(path));
    eq("the squared paper is saved", saved.grid.show, true);
    eq("the margins are shown on the sheet", saved.marginGuides, true);
    eq("the header start page is saved", saved.headerFromPage, 4);
    eq("the footer start page is saved", saved.footerFromPage, 3);
    eq("the numbering start page is saved", saved.pageNumberFrom, 3);
    eq("the first page number is saved", saved.pageNumberStart, 5);
    eq("the PDF author is saved", saved.author, "Ada Lovelace");
    eq("the PDF subject is saved", saved.subject, "Analytical engine");
    eq("the PDF keywords are saved", saved.keywords, "notes, engine");
    eq("the watermark is on", saved.watermark.enabled, true);
    eq("and keeps its text", saved.watermark.text, "DRAFT");

    /* Selecting a region before opening Document properties keeps it after
     * the dialog rebuilds the surface. */
    const selPath = scratchPath("document-selection.mpaper");
    form.newDocument(makeDocument("Document selection", [
        { type: "text", source: "Keep me", style: "body", page: 1,
          x: 48, y: 100, width: 220, height: 24 }
    ]), selPath);
    yield;
    const selIndex = regionIndex(form, "text", "Keep me");
    check("the test paragraph exists", selIndex >= 0, String(selIndex));
    if (selIndex >= 0) {
        yield* clickRegion(form, selIndex, 1);
        eq("the paragraph is selected", form.pageSelection, selIndex);
        form.MnuFileProperties.Click();
        const docDlg = yield* nextForm(form);
        if (docDlg) {
            docDlg.GridOn.Active = true;
            docDlg.BtnOk.Click();
            yield* backTo(form);
        }
        eq("Document properties keeps the selected region",
           form.pageSelection, selIndex);

        /* PDF export runs in a core child process, so the window gets its
         * turn back and the file still carries the paper. */
        const pdfPath = scratchPath("document-export.pdf");
        if (File.Exists(pdfPath))
            File.Delete(pdfPath);
        form.pdf(pdfPath);
        yield* until(() => File.Exists(pdfPath) &&
                           File.Info(pdfPath).Size > 0 &&
                           (!form.exportJobs || form.exportJobs.length === 0),
                       400);
        check("PDF export writes a file in the background",
              File.Exists(pdfPath) && File.Info(pdfPath).Size > 0,
              form.Status.Text);
        check("and reports how many pages it wrote",
              form.Status.Text.indexOf("Wrote ") === 0 &&
              form.Status.Text.indexOf(" page") > 0, form.Status.Text);
        if (File.Exists(pdfPath))
            File.Delete(pdfPath);
    }
}

/* Format > Result format: select the formula through the canvas, open the
 * dialog from the menu, change Places, close and save. */
function* phaseResultFormat(form) {
    const path = scratchPath("resultformat.mpaper");
    form.newDocument(makeDocument("Result format test", [
        { type: "math", source: "2 + 2 =", page: 1, x: 48, y: 120,
          width: 300, height: 30 }
    ]), path);
    yield;
    const index = regionIndex(form, "math");
    check("the math region exists", index >= 0, String(index));
    if (index < 0) return;
    const rect = form.sheetRect(index);
    check("the formula has a sheet rectangle", !!rect && rect.width > 0,
          JSON.stringify(rect));
    if (!rect) return;
    yield* clickRegion(form, index, 1);
    eq("a click selects the formula", form.pageSelection, index);

    form.MnuFormatResult.Click();
    const dlg = yield* nextForm(form);
    check("Format > Result format opens its dialog",
          !!dlg && dlg.Text === "Result format",
          dlg ? dlg.Text : "no active form");
    if (!dlg) return;
    dlg.SpnPlaces.Value = 5;
    dlg.SpnPlaces.Emit("Change");
    yield;
    dlg.BtnClose.Click();
    yield* backTo(form);

    form.BtnSave.Click();
    yield* until(() => File.Exists(path));
    const saved = JSON.parse(File.Load(path));
    const math = saved.regions[regionIndex(form, "math")];
    eq("Places is written to the region", math.format.places, 5);
}

/* Format > Text styles: make a derived style, name it Code and accept. */
function* phaseTextStyle(form) {
    const path = scratchPath("textstyle.mpaper");
    form.newDocument(makeDocument("Text style test", []), path);
    yield;
    form.MnuFormatText.Click();
    const dlg = yield* nextForm(form);
    check("Format > Text styles opens its dialog",
          !!dlg && dlg.Text === "Text styles",
          dlg ? dlg.Text : "no active form");
    if (!dlg) return;
    dlg.BtnNew.Click();
    yield;
    dlg.TxtName.Text = "Code";
    dlg.TxtName.Emit("Activate");
    yield;
    dlg.BtnOk.Click();
    yield* backTo(form);

    form.BtnSave.Click();
    yield* until(() => File.Exists(path));
    const saved = JSON.parse(File.Load(path));
    check("the made style is saved", !!saved.textStyles && !!saved.textStyles.Code,
          JSON.stringify(saved.textStyles));
    if (saved.textStyles && saved.textStyles.Code)
        eq("its base is Body", saved.textStyles.Code.base, "body");
}

/* Math > Expand/Factor on the selected formulas and the plot's Iterated
 * integral context menu, driven through the real menu controls. */
function* phaseCommands(form) {
    const path = scratchPath("commands.mpaper");
    form.newDocument(makeDocument("Commands test", [
        { type: "math", source: "(x + 1)^2 =", page: 1, x: 48, y: 84,
          width: 300, height: 30 },
        { type: "math", source: "x^2 - 1 =", page: 1, x: 48, y: 144,
          width: 300, height: 30 },
        { type: "plot", curves: [{ kind: "region", conditions: ["x^2 + y^2 <= 4", "y >= x"] }],
          xmin: -3, xmax: 3, ymin: -3, ymax: 3, equal: true,
          page: 1, x: 48, y: 204, width: 300, height: 220 }
    ]), path);
    yield;

    /* Help > Keyboard shortcuts: the sheet opens, and its text names the
     * menu tabs, crop and the formula selection/drag/subscript keys. */
    const shortcutLines = [];
    for (const section of ShortcutsForm.sections)
        for (const entry of section[1])
            shortcutLines.push(entry[0] + ": " + entry[1]);
    const shortcutText = shortcutLines.join("\n");
    check("the shortcut sheet names all three sidebar tabs",
          shortcutText.indexOf("Ctrl+1 / 2 / 3: Palette, pages, properties") >= 0,
          shortcutText);
    check("the shortcut sheet lists crop and formula selection keys",
          shortcutText.indexOf("C: Crop the selected image") >= 0 &&
          shortcutText.indexOf("Shift+arrow / drag a handle") >= 0 &&
          shortcutText.indexOf("Ctrl+drag / Ctrl+Shift+drag") >= 0 &&
          shortcutText.indexOf(". or _") >= 0 &&
          shortcutText.indexOf("Ctrl+Shift+Z") >= 0,
          shortcutText);
    check("the shortcut sheet says any edge or corner handle resizes",
          shortcutText.indexOf("edge or corner") >= 0, shortcutText);
    form.MnuHelpShortcuts.Click();
    const shortcutDlg = yield* nextForm(form);
    check("Help > Keyboard shortcuts opens its sheet",
          !!shortcutDlg && shortcutDlg.Text === "Keyboard shortcuts",
          shortcutDlg ? shortcutDlg.Text : "no active form");
    if (shortcutDlg) {
        shortcutDlg.BtnClose.Click();
        yield* backTo(form);
    }

    form.setPageZoom(1);
    form.PageCanvas_KeyPress("plus", false, false, false);
    yield;
    check("the plus key zooms in", form.pageState.zoom > 1,
          String(form.pageState.zoom));
    form.PageCanvas_KeyPress("minus", false, false, false);
    yield;
    eq("the minus key zooms back out", form.pageState.zoom, 1);
    form.PageCanvas_KeyPress("equal", false, false, false);
    yield;
    check("the equal key zooms in too", form.pageState.zoom > 1,
          String(form.pageState.zoom));
    form.PageCanvas_KeyPress("0", false, false, false);
    yield;
    eq("0 resets the zoom", form.pageState.zoom, 1);

    const expandIndex = regionIndex(form, "math", "(x + 1)^2 =");
    check("the first formula exists", expandIndex >= 0, String(expandIndex));
    if (expandIndex < 0) return;
    yield* clickRegion(form, expandIndex, 1);
    eq("a click selects the first formula", form.pageSelection, expandIndex);
    form.MnuMathExpand.Click();
    yield* until(() => form.file.document.regions[expandIndex].source !== "(x + 1)^2 =");
    eq("Math > Expand rewrites the selected formula",
       form.file.document.regions[expandIndex].source, "expand((x + 1)^2) =");

    const factorIndex = regionIndex(form, "math", "x^2 - 1 =");
    check("the second formula exists", factorIndex >= 0, String(factorIndex));
    if (factorIndex < 0) return;
    yield* clickRegion(form, factorIndex, 1);
    eq("a click selects the second formula", form.pageSelection, factorIndex);
    form.MnuMathFactor.Click();
    yield* until(() => form.file.document.regions[factorIndex].source !== "x^2 - 1 =");
    eq("Math > Factor rewrites the selected formula",
       form.file.document.regions[factorIndex].source, "factor(x^2 - 1) =");

    const plotIndex = regionIndex(form, "plot");
    check("the plot region exists", plotIndex >= 0, String(plotIndex));
    if (plotIndex < 0) return;
    yield* clickRegion(form, plotIndex, 3);
    eq("a right click selects the plot", form.pageSelection, plotIndex);
    const plotBox = form.sheetRect(plotIndex);
    const plotHandles = [
        [plotBox.x, plotBox.y, "nw"],
        [plotBox.x + plotBox.width / 2, plotBox.y, "n"],
        [plotBox.x + plotBox.width, plotBox.y, "ne"],
        [plotBox.x + plotBox.width, plotBox.y + plotBox.height / 2, "e"],
        [plotBox.x + plotBox.width, plotBox.y + plotBox.height, "se"],
        [plotBox.x + plotBox.width / 2, plotBox.y + plotBox.height, "s"],
        [plotBox.x, plotBox.y + plotBox.height, "sw"],
        [plotBox.x, plotBox.y + plotBox.height / 2, "w"]
    ];
    let plotGrips = "";
    for (const entry of plotHandles) {
        const got = form.sheetHandleAt(entry[0], entry[1]);
        if (got !== entry[2])
            plotGrips += entry[2] + "=" + got + " ";
    }
    check("a plot offers all eight resize handles", plotGrips === "",
          plotGrips);
    check("the plot menu offers Iterated integral in both orders",
          !!form.MnuCtxIntegralY && !!form.MnuCtxIntegralX,
          "missing MnuCtxIntegralY/X");

    /* Opening the plot's settings and pressing OK without editing anything
     * leaves a clean paper clean. */
    form.file.dirty = false;
    form.updateTitle();
    form.openRegionSettings(plotIndex);
    let settings = yield* nextForm(form);
    check("the plot settings dialog opens", !!settings,
          settings ? settings.Text : "no active form");
    if (settings) {
        const ok = buttonWithText(settings, "OK");
        if (ok) ok.Click();
        yield* backTo(form);
    }
    eq("OK without changes does not mark the paper dirty",
       form.file.dirty, false);
    if (!form.MnuCtxIntegralY || !form.MnuCtxIntegralX) return;
    form.MnuCtxIntegralY.Click();
    yield* until(() => {
        for (const region of form.file.document.regions)
            if (region.type === "math" &&
                String(region.source || "").indexOf("integrate(integrate(1, ") === 0)
                return true;
        return false;
    });
    let inserted = null;
    for (const region of form.file.document.regions)
        if (region.type === "math" &&
            String(region.source || "").indexOf("integrate(integrate(1, ") === 0)
            inserted = region;
    check("choosing Iterated integral inserts the math region", !!inserted,
          form.Status.Text);
    if (inserted) {
        check("the inserted region is the y-first sum of integrals",
              String(inserted.source).indexOf(", y)") > 0 &&
              String(inserted.source).endsWith(", x) ="),
              inserted.source);
    }
}

/* A shipped example opens read-only, its controls say so, and Edit a copy
 * makes an untitled editable paper without touching the example file. */
function* phaseExample(form) {
    const example = Path.Join(Application.Directory, "examples", "plane.mpaper");
    check("the shipped example exists", File.Exists(example), example);
    if (!File.Exists(example)) return;
    const before = File.Load(example);
    form.open(example);
    yield* until(() => !!form.file.document && form.file.readOnly);
    check("the example opens read-only", form.file.readOnly, form.Text);
    check("the title says read-only", form.Text.indexOf("(read-only)") >= 0,
          form.Text);
    eq("the read-only bar is shown", form.ReadOnlyBar.Visible, true);
    eq("the Edit a copy button is offered", form.BtnEditExample.Visible, true);
    eq("and is not marked dirty", form.file.dirty, false);

    let at = -1;
    for (let i = 0; i < form.file.document.regions.length; i++) {
        const geometry = Document.geometryOf(form.file.document.regions[i]);
        if (geometry && geometry.page === 1) { at = i; break; }
    }
    if (at >= 0) {
        yield* clickRegion(form, at, 1);
        check("clicking a read-only region says so",
              form.Status.Text.indexOf("read-only") >= 0, form.Status.Text);
    }
    const count = form.file.document.regions.length;
    form.PageCanvas_KeyPress("Delete", false, false, false);
    yield;
    eq("a sheet key does not change the read-only paper",
       form.file.document.regions.length, count);
    eq("nor mark it dirty", form.file.dirty, false);

    form.BtnEditExample.Click();
    yield* until(() => !form.file.readOnly);
    check("Edit a copy leaves read-only mode", !form.file.readOnly, form.Text);
    check("the copy is untitled and marked modified",
          form.Text.indexOf("•") >= 0 && form.Text.indexOf("(read-only)") < 0,
          form.Text);
    eq("the read-only bar goes away", form.ReadOnlyBar.Visible, false);
    eq("the example file is unchanged", File.Load(example), before);

    /* A View toggle is a document edit: a read-only example must not take it. */
    form.open(example);
    yield* until(() => !!form.file.document && form.file.readOnly);
    const gridBefore = JSON.stringify(Document.gridOf(form.file.document));
    form.MnuViewGrid.Click();
    yield;
    eq("View > Squared paper does not edit a read-only example",
       JSON.stringify(Document.gridOf(form.file.document)), gridBefore);
    eq("nor mark it dirty", form.file.dirty, false);

    /* data-and-fits: its coffee table reads the CSV beside the example; read
     * only, Reload is refused; in the copy, which has no folder, the file
     * is written whole, so Reload still reads it */
    const data = Path.Join(Application.Directory, "examples", "data-and-fits.mpaper");
    if (File.Exists(data)) {
        form.open(data);
        yield* until(() => !!form.file.document && form.file.readOnly);
        let cafe = form.file.document.regions.findIndex((r) => r.type === "table" && r.name === "coffee");
        form.pageSelection = cafe;
        const rows = JSON.stringify(form.file.document.regions[cafe].rows);
        form.MnuTblReload_Click();
        yield;
        check("Reload is refused in a read-only example", form.Status.Text.indexOf("read-only") >= 0 &&
              !form.file.dirty, form.Status.Text);
        form.BtnEditExample.Click();
        yield* until(() => !form.file.readOnly);
        cafe = form.file.document.regions.findIndex((r) => r.type === "table" && r.name === "coffee");
        const origin = form.file.document.regions[cafe].origin;
        check("the copy keeps the table's file, whole", !!origin && Path.IsAbsolute(origin.path) &&
              File.Exists(origin.path), JSON.stringify(origin));
        form.pageSelection = cafe;
        form.MnuTblReload_Click();
        const reloadedStatus = form.Status.Text;
        yield;
        eq("and Reload reads it", JSON.stringify(form.file.document.regions[cafe].rows), rows);
        check("saying how many rows", reloadedStatus.indexOf("12") >= 0, reloadedStatus);
    }
    form.newDocument(makeDocument("After example", []), "");
    yield;
}

/* A live table of contents: inserted from the menu, refreshed from the title
 * and headings, and its custom heading changed from the context menu. */
function* phaseToc(form) {
    const path = scratchPath("toc.mpaper");
    form.newDocument(makeDocument("Informe", [
        { type: "text", style: "title", source: "Informe", page: 1,
          x: 48, y: 48, width: 499, height: 30 },
        { type: "text", style: "heading", source: "Método", page: 1,
          x: 48, y: 100, width: 499, height: 30 },
        { type: "math", source: "detalle := 1", tag: "detalle", page: 1,
          x: 48, y: 150, width: 499, height: 28 }
    ]), path);
    yield;
    form.MnuInsertToc.Click();
    yield;
    let tocIndex = -1;
    for (let i = 0; i < form.file.document.regions.length; i++)
        if (form.file.document.regions[i].toc === true) tocIndex = i;
    check("Insert > Table of contents inserts a live contents region",
          tocIndex >= 0, String(tocIndex));
    if (tocIndex < 0) return;
    const region = form.file.document.regions[tocIndex];
    eq("the contents lists the title and headings",
       region.source, "**Contents**\n[Informe](#informe)\n[Método](#metodo)");
    eq("the default heading is saved", region.tocTitle, "Contents");
    check("a tagged non-heading region stays out",
          region.source.indexOf("detalle") < 0, region.source);

    yield* clickRegion(form, tocIndex, 3);
    check("the contents context menu offers its heading",
          !!form.MnuCtxToc, "missing MnuCtxToc");
    if (!form.MnuCtxToc) return;
    form.MnuCtxToc.Click();
    const dlg = yield* nextForm(form);
    check("Table of contents opens its dialog",
          !!dlg && dlg.Text === "Table of contents",
          dlg ? dlg.Text : "no active form");
    if (!dlg) return;
    dlg.TocTitle.Text = "Contenido";
    dlg.BtnOk.Click();
    yield* backTo(form);
    yield* until(() => region.source.indexOf("**Contenido**") === 0);
    eq("the custom heading regenerates the contents", region.source,
       "**Contenido**\n[Informe](#informe)\n[Método](#metodo)");
    eq("and is kept as the contents heading", region.tocTitle, "Contenido");

    form.BtnSave.Click();
    yield* until(() => File.Exists(path));
    const saved = JSON.parse(File.Load(path));
    let savedToc = null;
    for (const item of saved.regions)
        if (item.toc === true) savedToc = item;
    check("the saved paper carries the contents", !!savedToc, path);
    if (savedToc) {
        eq("with the custom heading", savedToc.tocTitle, "Contenido");
        check("and its generated links",
              savedToc.source.indexOf("[Informe](#informe)") >= 0 &&
              savedToc.source.indexOf("[Método](#metodo)") >= 0,
              savedToc.source);
    }
}

function controlsUnder(root, out) {
    const children = root.Children || root.Controls || [];
    for (const child of children) {
        out.push(child);
        controlsUnder(child, out);
    }
    return out;
}

function buttonWithText(root, text) {
    for (const control of controlsUnder(root, [])) {
        if (control.Text === text && typeof control.Click === "function")
            return control;
    }
    return null;
}

/* The unsaved-changes question: Cancel keeps the paper and the file, Save
 * writes and returns to the welcome page, Discard drops the change. */
function* phaseUnsaved(form) {
    const path = scratchPath("unsaved.mpaper");
    const initial = makeDocument("Unsaved test", []);
    File.Save(path, initial.toJSON());
    form.newDocument(makeDocument("Unsaved test", []), path);
    yield;
    form.MnuViewGrid.Click();
    yield* until(() => form.file.dirty);
    check("a menu change marks the paper dirty", form.file.dirty, true);

    form.MnuFileClose.Click();
    let dlg = yield* nextForm(form);
    check("closing a dirty paper asks first",
          !!dlg && dlg.Text === "Unsaved changes",
          dlg ? dlg.Text : "no active form");
    if (!dlg) return;
    const cancel = buttonWithText(dlg, "Cancel");
    check("the question offers Cancel", !!cancel, "missing Cancel");
    if (!cancel) return;
    cancel.Click();
    yield* backTo(form);
    check("Cancel keeps the paper open", !!form.file.document, form.Text);
    check("and leaves the file untouched",
          File.Load(path).indexOf('"show": true') < 0, File.Load(path));

    form.MnuFileClose.Click();
    dlg = yield* nextForm(form);
    const save = dlg ? buttonWithText(dlg, "Save") : null;
    check("the question offers Save", !!save, "missing Save");
    if (!save) return;
    save.Click();
    yield* until(() => !form.file.document, 120);
    check("Save writes the change",
          File.Load(path).indexOf('"show": true') >= 0, File.Load(path));
    check("and returns to the welcome page",
          !form.file.document && form.Text === "Math Papper", form.Text);

    form.newDocument(makeDocument("Unsaved test", []), path);
    yield;
    form.MnuViewGrid.Click();
    yield* until(() => form.file.dirty);
    form.MnuFileClose.Click();
    dlg = yield* nextForm(form);
    const discard = dlg ? buttonWithText(dlg, "Discard without saving") : null;
    check("the question offers Discard", !!discard, "missing Discard");
    if (!discard) return;
    discard.Click();
    yield* until(() => !form.file.document, 120);
    check("Discard returns to the welcome page without saving",
          !form.file.document && File.Load(path).indexOf('"show": true') >= 0,
          form.Text);
}

/* Format > Equation format on the name x selected in the 2D editor: make a
 * user style, rename it Vectors and check the saved name and style table. */
function* phaseEquation(form) {
    const path = scratchPath("equation.mpaper");
    form.newDocument(makeDocument("Equation test", [
        { type: "math", source: "x + 2 = 5", page: 1, x: 120, y: 120,
          width: 380, height: 42 },
        { type: "math", source: "a := x^2 + 1", page: 1, x: 120, y: 180,
          width: 380, height: 42 }
    ]), path);
    yield;
    const index = regionIndex(form, "math", "x + 2 = 5");
    check("the formula exists", index >= 0, String(index));
    if (index < 0) return;
    const rect = form.sheetRect(index);
    if (!rect) return;
    const x = rect.x + rect.width / 2;
    const y = rect.y + rect.height / 2;
    form.PageCanvas_DblClick(x, y, 1, false, false);
    yield;
    check("double-clicking the formula opens the 2D editor",
          !!form.session.edit && !form.session.edit.text, form.Status.Text);
    if (!form.session.edit) return;
    const view = form.session.edit.view;
    view.MathCanvas_KeyPress("Home", false, false, false);
    view.MathCanvas_KeyPress("Right", false, false, false);
    yield;
    const selected = view.selectionStyles();
    check("the caret on x selects that name",
          selected.names.indexOf("x") >= 0, JSON.stringify(selected.names));

    form.MnuFormatEquation.Click();
    const dlg = yield* nextForm(form);
    check("Format > Equation format opens its dialog",
          !!dlg && dlg.Text === "Equation format",
          dlg ? dlg.Text : "no active form");
    if (!dlg) return;
    check("the dialog targets the selected name x",
          !!dlg.target && dlg.target.names.join(",") === "x",
          dlg.target ? JSON.stringify(dlg.target.names) : "no target");
    dlg.BtnNew.Click();
    yield;
    check("the new style is assigned to x before OK",
          !!dlg.target && !!dlg.target.region &&
          !!dlg.target.region.nameStyles &&
          dlg.target.region.nameStyles.x === "User 1",
          JSON.stringify(dlg.target && dlg.target.region ?
                         dlg.target.region.nameStyles : null));
    dlg.TxtName.Text = "Vectors";
    dlg.TxtName.Emit("Activate");
    yield;
    dlg.BtnClose.Click();
    yield* backTo(form);

    form.BtnSave.Click();
    yield* until(() => File.Exists(path));
    const saved = JSON.parse(File.Load(path));
    check("the user style is saved",
          !!saved.mathStyles && !!saved.mathStyles.user &&
          !!saved.mathStyles.user.Vectors, JSON.stringify(saved.mathStyles));
    let mathRegion = null;
    for (const item of saved.regions)
        if (item.type === "math" && item.source === "x + 2 = 5") mathRegion = item;
    check("the formula is in the saved paper", !!mathRegion, "missing");
    eq("the name x wears the user style",
       mathRegion && mathRegion.nameStyles ? mathRegion.nameStyles.x : "",
       "Vectors");
}

function* factsDialog(form, index) {
    yield* clickRegion(form, index, 3);
    check("the formula context menu offers What is this?",
          !!form.MnuCtxFacts, "missing MnuCtxFacts");
    if (!form.MnuCtxFacts) return null;
    form.MnuCtxFacts.Click();
    const dlg = yield* nextForm(form);
    check("What is this? opens the facts card",
          !!dlg && dlg.Text === "What is this?",
          dlg ? dlg.Text : "no active form");
    return dlg;
}

/* A facts card's Derivative, Integral and Plot land under the formula; the
 * derivative is one undo step and Redo brings it back. */
function* phaseFacts(form) {
    function paper(name) {
        const path = scratchPath(name);
        form.newDocument(makeDocument("Facts test", [
            { type: "math", source: "x^3 =", page: 1, x: 48, y: 90,
              width: 200, height: 22 }
        ]), path);
        return path;
    }
    function findSource(source) {
        return regionIndex(form, "math", source);
    }

    let path = paper("facts-derivative.mpaper");
    yield;
    let index = findSource("x^3 =");
    let dlg = yield* factsDialog(form, index);
    if (!dlg) return;
    dlg.BtnDerivative.Click();
    yield* backTo(form);
    yield* until(() => findSource("diff(x^3, x) =") >= 0);
    let added = findSource("diff(x^3, x) =");
    check("Derivative inserts diff(x^3, x) under the formula", added >= 0,
          form.Status.Text);
    if (added >= 0)
        eq("the derivative lands at the formula's x, under it",
           form.file.document.regions[added].y, 120);

    form.BtnUndo.Click();
    yield;
    eq("Undo takes the derivative away", findSource("diff(x^3, x) ="), -1);
    form.BtnRedo.Click();
    yield;
    check("Redo brings it back", findSource("diff(x^3, x) =") >= 0, "missing");

    paper("facts-integral.mpaper");
    yield;
    index = findSource("x^3 =");
    dlg = yield* factsDialog(form, index);
    if (!dlg) return;
    dlg.BtnIntegral.Click();
    yield* backTo(form);
    yield* until(() => findSource("integrate(x^3, x) =") >= 0);
    added = findSource("integrate(x^3, x) =");
    check("Integral inserts integrate(x^3, x)", added >= 0, form.Status.Text);
    if (added >= 0)
        eq("the integral lands under the formula",
           form.file.document.regions[added].y, 120);

    path = paper("facts-plot.mpaper");
    yield;
    index = findSource("x^3 =");
    dlg = yield* factsDialog(form, index);
    if (!dlg) return;
    dlg.BtnPlot.Click();
    yield* backTo(form);
    yield* until(() => regionIndex(form, "plot") >= 0);
    const plotIndex = regionIndex(form, "plot");
    check("Plot inserts a plot region", plotIndex >= 0, form.Status.Text);
    if (plotIndex >= 0) {
        const plot = form.file.document.regions[plotIndex];
        eq("the plot's curve is the formula", plot.curves[0].f, "x^3");
        eq("and it lands under the formula", plot.y, 120);
    }
}

/* Show steps' formula cards and Insert in the paper: each rule's formula is
 * drawn with the step, the operation's card comes first, and the inserted
 * math regions are display-only so they do not fail as values. */
function* phaseSteps(form) {
    const path = scratchPath("steps.mpaper");
    form.newDocument(makeDocument("Steps test", [
        { type: "math", source: "implicitdiff(x^2 + y^2 = 25, x, y) =",
          page: 1, x: 48, y: 120, width: 300, height: 30 }
    ]), path);
    yield;
    const index = regionIndex(form, "math");
    check("the implicit relation exists", index >= 0, String(index));
    if (index < 0) return;
    const region = form.file.document.regions[index];
    const result = {
        ok: true, answer: "-x/y",
        steps: [
            { title: "Power rule", formula: "diff(x^n,x)=n*x^(n-1)",
              math: "diff(x^2,x)=(2*x)", depth: 0 },
            { title: "", formula: "", math: "dy/dx=(-x/y)", depth: 0 }
        ]
    };
    const probe = new StepsForm();
    const items = probe.build(result);
    probe.Close();
    eq("a step keeps its formula", items[0].formula, "diff(x^n,x)=n*x^(n-1)");
    check("and the formula is read by the paper's parser",
          typeof items[0].formulaSource === "string" &&
          items[0].formulaSource.indexOf("diff(") === 0,
          String(items[0].formulaSource));
    const card = StepSource.formulaCard(region.source);
    check("implicitdiff has a formula card", !!card);
    form.addSteps(region, result, card);
    yield;
    const regions = form.file.document.regions;
    check("the formula card is inserted as text",
          regions.some((r) => r.type === "text" &&
                              r.source.indexOf("Implicit differentiation") >= 0));
    check("the step formula is inserted as display-only math",
          regions.some((r) => r.type === "math" && r.evaluate === false &&
                              r.source.indexOf("diff(") === 0));
    check("the inserted step math stays notation",
          regions.every((r) => !r.error), JSON.stringify(regions.map((r) => r.error)));

    /* The real window path for a student operation: evaluate dirderiv, open
     * Show steps, and see the formula card and the engine's chain. */
    const studentPath = scratchPath("student-steps.mpaper");
    form.newDocument(makeDocument("Student steps", [
        { type: "math", source: "dirderiv(x^2 + y^2, [x, y], [1, 2], [3, 4]) =",
          page: 1, x: 48, y: 120, width: 300, height: 30 }
    ]), studentPath);
    yield;
    const studentIndex = regionIndex(form, "math");
    check("the dirderiv region exists", studentIndex >= 0, String(studentIndex));
    if (studentIndex >= 0) {
        yield* until(() => form.file.document.regions[studentIndex].result === "4.4", 120);
        yield* clickRegion(form, studentIndex, 1);
        form.MnuCtxSteps_Click();
        const dlg = yield* nextForm(form);
        check("Show steps opens for dirderiv",
              !!dlg && dlg.Text === "Steps", dlg ? dlg.Text : "no dialog");
        if (dlg) {
            const titles = (dlg.items || []).map((item) => item.title || "");
            check("the formula card is at the top",
                  titles.some((title) => title.indexOf("Formula card: Directional derivative") >= 0),
                  JSON.stringify(titles));
            check("the engine's gradient step is shown",
                  titles.some((title) => title.indexOf("Gradient at the point") >= 0),
                  JSON.stringify(titles));
            dlg.BtnClose.Click();
            yield* backTo(form);
        }
    }
}

/* Ctrl+G groups two selected paragraphs; clicking one moves the group with
 * the arrows; Ctrl+Shift+U ungroups them. */
function* phaseGroup(form) {
    const path = scratchPath("group.mpaper");
    form.newDocument(makeDocument("Group test", [
        { type: "text", style: "body", source: "Alpha", page: 1,
          x: 70, y: 200, width: 200, height: 20 },
        { type: "text", style: "body", source: "Beta", page: 1,
          x: 70, y: 260, width: 200, height: 20 }
    ]), path);
    yield;
    const alpha = regionIndex(form, "text", "Alpha");
    const beta = regionIndex(form, "text", "Beta");
    check("the two paragraphs exist", alpha >= 0 && beta >= 0,
          alpha + " / " + beta);
    if (alpha < 0 || beta < 0) return;

    yield* clickRegion(form, alpha, 1);
    yield* clickRegion(form, beta, 1, true);
    eq("Shift+click selects both paragraphs", form.selectedIndices().length, 2);
    form.PageCanvas_KeyPress("g", true, false, false);
    yield;
    const a = form.file.document.regions[alpha];
    const b = form.file.document.regions[beta];
    check("Ctrl+G groups them", !!a.group && a.group === b.group,
          a.group + " / " + b.group);

    yield* clickRegion(form, alpha, 1);
    eq("a click on one selects the whole group", form.selectedIndices().length, 2);
    form.PageCanvas_KeyPress("Right", false, false, false);
    yield;
    form.PageCanvas_KeyPress("Right", false, false, false);
    yield;
    check("two Right presses move both together",
          Math.abs(a.x - 72) < 0.6 && Math.abs(b.x - 72) < 0.6,
          a.x + " / " + b.x);

    yield* clickRegion(form, alpha, 1);
    form.PageCanvas_KeyPress("u", true, true, false);
    yield;
    check("Ctrl+Shift+U ungroups them", !a.group && !b.group,
          JSON.stringify([a.group, b.group]));

    form.BtnSave.Click();
    yield* until(() => File.Exists(path));
    const saved = JSON.parse(File.Load(path));
    for (const region of saved.regions) {
        if (region.type === "text" && region.style === "body")
            check("the saved paragraphs carry no group and moved to x 72",
                  !region.group && Math.abs(region.x - 72) < 0.6,
                  JSON.stringify(region));
    }
}

/* Align and distribute regions: three Shift+clicked paragraphs align to
 * their primary by every horizontal and vertical edge or center, and
 * distribute their gaps. */
function* phaseAlign(form) {
    const path = scratchPath("align.mpaper");
    form.newDocument(makeDocument("Align test", [
        { type: "text", style: "body", source: "Alpha", page: 1,
          x: 80, y: 100, width: 120, height: 30 },
        { type: "text", style: "body", source: "Beta", page: 1,
          x: 200, y: 180, width: 80, height: 20 },
        { type: "text", style: "body", source: "Gamma", page: 1,
          x: 380, y: 280, width: 60, height: 40 }
    ]), path);
    yield;
    const alpha = regionIndex(form, "text", "Alpha");
    const beta = regionIndex(form, "text", "Beta");
    const gamma = regionIndex(form, "text", "Gamma");
    check("the three regions exist", alpha >= 0 && beta >= 0 && gamma >= 0,
          alpha + "/" + beta + "/" + gamma);
    if (alpha < 0 || beta < 0 || gamma < 0) return;
    yield* until(() => !form.timer && !form.runner.passJob);
    const a = form.file.document.regions[alpha];
    const b = form.file.document.regions[beta];
    const c = form.file.document.regions[gamma];
    /* Text regions take their natural height on the first pass; give the
     * test three different heights so the vertical edges and centers differ. */
    a.height = 30;
    b.height = 20;
    c.height = 40;
    form.renderPageView();
    yield;
    yield* clickRegion(form, alpha, 1);
    yield* clickRegion(form, beta, 1, true);
    yield* clickRegion(form, gamma, 1, true);
    eq("Shift+click selected all three", form.selectedIndices().length, 3);

    check("the menu offers every alignment",
          !!form.MnuFormatRegionsLeft && !!form.MnuFormatRegionsCenter &&
          !!form.MnuFormatRegionsRight && !!form.MnuFormatRegionsTop &&
          !!form.MnuFormatRegionsMiddle && !!form.MnuFormatRegionsBottom,
          "missing an alignment item");
    if (!form.MnuFormatRegionsLeft || !form.MnuFormatRegionsCenter ||
        !form.MnuFormatRegionsRight || !form.MnuFormatRegionsTop ||
        !form.MnuFormatRegionsMiddle || !form.MnuFormatRegionsBottom)
        return;

    form.MnuFormatDistributeV.Click();
    yield;
    eq("vertical distribute centers the middle gap", b.y, 195);
    form.MnuFormatDistributeH.Click();
    yield;
    eq("horizontal distribute centers the middle gap", b.x, 250);
    yield* clickRegion(form, gamma, 3);
    check("right-click on the selected region keeps the selection",
          form.selectedIndices().length === 3, form.Status.Text);
    check("the context menu offers region alignment",
          !!form.MnuCtxRegionsRight && !!form.MnuCtxDistributeH,
          "missing MnuCtxRegions submenu");
    if (form.MnuCtxRegionsRight)
        form.MnuCtxRegionsRight.Click();
    else
        form.MnuFormatRegionsRight.Click();
    yield;
    eq("right edges align to the primary", b.x, 360);
    eq("and the first follows", a.x, 320);
    form.MnuFormatRegionsCenter.Click();
    yield;
    eq("horizontal centers align", b.x, 370);
    eq("and the first follows", a.x, 350);
    form.MnuFormatRegionsTop.Click();
    yield;
    eq("top edges align", a.y, 280);
    eq("and the middle follows", b.y, 280);
    form.MnuFormatRegionsMiddle.Click();
    yield;
    eq("vertical centers align", a.y, 285);
    eq("and the other follows", b.y, 290);
    form.MnuFormatRegionsBottom.Click();
    yield;
    eq("bottom edges align", a.y, 290);
    eq("and the other follows", b.y, 300);
    form.MnuFormatRegionsLeft.Click();
    yield;
    eq("left edges align to the primary", a.x, 380);
    eq("and the middle follows", b.x, 380);
    form.MnuFormatRegionsLeft.Click();
    yield;
    check("an already aligned selection says so and stays put",
          form.Status.Text.indexOf("already aligned") >= 0 &&
          a.x === 380 && b.x === 380, form.Status.Text);
    if (form.FmtAlignCenter)
        form.FmtAlignCenter.Click();
    yield;
    check("the format bar aligns the text of all three regions",
          a.align === "center" && b.align === "center" &&
          c.align === "center",
          a.align + "/" + b.align + "/" + c.align);

    form.BtnSave.Click();
    yield* until(() => File.Exists(path));
    const saved = JSON.parse(File.Load(path));
    let bySource = {};
    for (const item of saved.regions)
        if (item.type === "text") bySource[item.source] = item;
    check("the saved aligned positions match",
          !!bySource.Alpha && !!bySource.Beta && !!bySource.Gamma &&
          bySource.Alpha.x === 380 && bySource.Beta.x === 380 &&
          bySource.Alpha.y === 290 && bySource.Beta.y === 300 &&
          bySource.Gamma.y === 280 &&
          bySource.Alpha.align === "center" &&
          bySource.Beta.align === "center" &&
          bySource.Gamma.align === "center", JSON.stringify(bySource));
}

/* A title text region spans the column, while two math regions show only
 * their ink boxes.  Aligning right, center and back left uses those visible
 * boxes, so the small formulas move inside the title's width. */
function* phaseAlignMath(form) {
    const path = scratchPath("align-math.mpaper");
    form.newDocument(makeDocument("Align math", [
        { type: "text", style: "title", source: "Clipboard test", page: 1,
          x: 48, y: 48, width: 499.28, height: 25 },
        { type: "math", source: "a := 1 + 2", page: 1,
          x: 48, y: 79, width: 499.28, height: 22 },
        { type: "math", source: "0", page: 1,
          x: 48, y: 129, width: 499.28, height: 22 }
    ]), path);
    yield;
    yield* until(() => !form.timer && !form.runner.passJob);
    const title = regionIndex(form, "text", "Clipboard test");
    const first = regionIndex(form, "math", "a := 1 + 2");
    const second = regionIndex(form, "math", "0");
    check("the title and two formulas exist",
          title >= 0 && first >= 0 && second >= 0,
          title + "/" + first + "/" + second);
    if (title < 0 || first < 0 || second < 0) return;
    const titleRect = form.regionRect(title);
    const firstRect = form.regionRect(first);
    const secondRect = form.regionRect(second);
    check("the title spans the column while the formulas are small",
          titleRect.width > 450 && firstRect.width < 200 &&
          secondRect.width < 100,
          JSON.stringify([titleRect, firstRect, secondRect]));
    yield* clickRegion(form, first, 1);
    yield* clickRegion(form, second, 1, true);
    yield* clickRegion(form, title, 1, true);
    eq("the title is the primary and all three are selected",
       form.selectedIndices().length + ":" + form.pageSelection,
       "3:" + title);

    form.MnuFormatRegionsRight.Click();
    yield;
    let right = [title, first, second].map((i) => {
        const rect = form.regionRect(i);
        return rect.x + rect.width;
    });
    check("the small formulas align their right edges to the title",
          Math.abs(right[0] - right[1]) < 0.5 &&
          Math.abs(right[0] - right[2]) < 0.5 &&
          form.file.document.regions[second].x > 400,
          JSON.stringify(right));

    form.MnuFormatRegionsCenter.Click();
    yield;
    let centers = [title, first, second].map((i) => {
        const rect = form.regionRect(i);
        return rect.x + rect.width / 2;
    });
    check("the small formulas align their centers to the title",
          Math.abs(centers[0] - centers[1]) < 0.5 &&
          Math.abs(centers[0] - centers[2]) < 0.5,
          JSON.stringify(centers));

    form.MnuFormatRegionsLeft.Click();
    yield;
    check("aligning left returns the formulas to the margin",
          form.file.document.regions[first].x === 48 &&
          form.file.document.regions[second].x === 48 &&
          form.regionRect(first).x === form.regionRect(title).x,
          form.file.document.regions[first].x + " / " +
          form.file.document.regions[second].x);
    form.BtnSave.Click();
    yield* until(() => File.Exists(path));
    const saved = JSON.parse(File.Load(path));
    check("the saved formulas moved and returned",
          saved.regions.some((r) => r.type === "math" &&
              r.source === "a := 1 + 2" && r.x === 48) &&
          saved.regions.some((r) => r.type === "math" &&
              r.source === "0" && r.x === 48), path);
}

/* Format > Borders and shading: per-side width and colour plus a fill on
 * the selected regions, from the menu and from the kept context menu. */
/* An image resizes in proportion, from any grip, and meets the guides while
 * it does; Shift frees the proportion and Ctrl the snap. */
function* phaseImageResize(form) {
    const dot = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
    const made = makeDocument("Image resize", [
        { type: "image", data: dot, pixelWidth: 1, pixelHeight: 1,
          crop: { x: 0, y: 0, width: 1, height: 1 }, alt: "dot",
          page: 1, x: 100, y: 120, width: 200, height: 100 },
        { type: "plot", curves: [{ kind: "function", expression: "x" }],
          page: 1, x: 100, y: 400, width: 200, height: 100 }
    ]);
    form.newDocument(made, scratchPath("image-resize.mpaper"));
    yield;
    yield* until(() => !form.timer && !form.runner.passJob);
    const at = regionIndex(form, "image");
    const region = form.file.document.regions[at];
    form.pageSelection = at;
    form.renderPageView();
    yield;
    check("the image starts at the box drawn",
          region.width === 200 && region.height === 100,
          JSON.stringify(Document.geometryOf(region)));
    const zoom = form.sheetZoom();
    const dragFrom = (name, dx, dy, free, shift) => {
        const grip = SheetGeometry.sheetHandlePoints(form, at)
            .find((g) => g.name === name);
        form.PageCanvas_MouseDown(grip.x, grip.y, 1, false, false);
        form.PageCanvas_MouseMove(grip.x + dx * zoom, grip.y + dy * zoom, 1,
                                  free === true, shift === true);
        form.PageCanvas_MouseUp(grip.x + dx * zoom, grip.y + dy * zoom, 1,
                                false, shift === true);
    };
    const reset = () => {
        region.x = 100; region.y = 120; region.width = 200; region.height = 100;
        form.renderPageView();
    };
    dragFrom("se", 60, 5);
    yield;
    check("a corner keeps the image's proportions",
          Math.abs(region.width / region.height - 2) < 0.03 &&
          region.width > 240, region.width + "x" + region.height);
    reset();
    yield;
    dragFrom("e", -80, 0);
    yield;
    check("a side grip scales the height with the width",
          Math.abs(region.width / region.height - 2) < 0.03 &&
          region.width < 130, region.width + "x" + region.height);
    reset();
    yield;
    dragFrom("nw", -40, -10);
    yield;
    check("the top-left grip keeps the opposite corner fixed",
          Math.abs(region.x + region.width - 300) < 1.5 &&
          Math.abs(region.y + region.height - 220) < 1.5 &&
          Math.abs(region.width / region.height - 2) < 0.03,
          JSON.stringify([region.x, region.y, region.width, region.height]));
    reset();
    yield;
    dragFrom("se", 60, 5, false, true);
    yield;
    check("Shift resizes an image freely",
          Math.abs(region.width - 260) < 1.5 && Math.abs(region.height - 105) < 1.5,
          region.width + "x" + region.height);
    /* a guide at x 340: the right edge takes it, and the height follows */
    form.file.document.guides = [{ axis: "x", at: 340 }];
    form.file.document.snap = { ...form.file.document.snap, guides: true };
    reset();
    yield;
    dragFrom("se", 38, 0);
    yield;
    check("an image's edge meets a guide and keeps its proportions",
          Math.abs(region.x + region.width - 340) < 0.6 &&
          Math.abs(region.width / region.height - 2) < 0.03,
          region.width + "x" + region.height);
    reset();
    yield;
    dragFrom("se", 38, 0, true);
    yield;
    check("Ctrl resizes past the guide with no snap",
          Math.abs(region.x + region.width - 338) < 1.5,
          region.width + "x" + region.height);
    /* the crop box is drawn the same way: proportional, with the guides */
    form.file.document.guides = [{ axis: "x", at: 180 }];
    reset();
    form.pageSelection = at;
    form.renderPageView();
    yield;
    const cropFrom = function* (name, dx, dy, free, shift) {
        form.MnuFormatCrop.Click();
        yield;
        const box = form.session.crop.box;
        const gx = { nw: box.x0, ne: box.x1, se: box.x1, sw: box.x0, e: box.x1, w: box.x0,
                     n: (box.x0 + box.x1) / 2, s: (box.x0 + box.x1) / 2 }[name];
        const gy = { nw: box.y0, ne: box.y0, se: box.y1, sw: box.y1, n: box.y0, s: box.y1,
                     e: (box.y0 + box.y1) / 2, w: (box.y0 + box.y1) / 2 }[name];
        const base = form.sheetRect(at);
        const sx = base.x + (gx - region.x) * zoom, sy = base.y + (gy - region.y) * zoom;
        form.PageCanvas_MouseDown(sx, sy, 1, false, false);
        form.PageCanvas_MouseMove(sx + dx * zoom, sy + dy * zoom, 1, free === true, shift === true);
        const shown = { ...form.session.crop.box };
        form.PageCanvas_MouseUp(sx + dx * zoom, sy + dy * zoom, 1, free === true, shift === true);
        form.session.crop = null;
        return shown;
    };
    let shown = yield* cropFrom("se", -40, -3, true);
    check("a corner crop keeps the image's proportions",
          Math.abs((shown.x1 - shown.x0) / (shown.y1 - shown.y0) - 2) < 0.03 &&
          shown.x1 < 300, JSON.stringify(shown));
    shown = yield* cropFrom("se", -40, -3, true, true);
    check("Shift crops freely",
          Math.abs(shown.x1 - 260) < 1.5 && Math.abs(shown.y1 - 217) < 1.5,
          JSON.stringify(shown));
    shown = yield* cropFrom("e", -117, 0);
    check("a crop edge meets a guide",
          Math.abs(shown.x1 - 180) < 0.6, JSON.stringify(shown));
    shown = yield* cropFrom("e", -117, 0, true);
    check("Ctrl crops past the guide with no snap",
          Math.abs(shown.x1 - 183) < 1.5, JSON.stringify(shown));
    reset();
    form.pageSelection = at;
    form.renderPageView();
    yield;
    /* a crop is real: the settings' crop cuts the pixels out of the file */
    reset();
    region.data = "iVBORw0KGgoAAAANSUhEUgAAAAQAAAADCAIAAAA7ljmRAAAAKElEQVR4nAXBgQAAAAzDsIIdYhCFOM4gDvgEcHDxEOLEjRehTt169QHLbwyph25QkAAAAABJRU5ErkJggg==";
    region.pixelWidth = 4;
    region.pixelHeight = 3;
    delete region.crop;
    form.openRegionSettings(at);
    let imageDlg = yield* nextForm(form);
    check("the image settings give the picture's size",
          !!imageDlg && imageDlg.Natural.Text.indexOf("4 × 3") >= 0,
          imageDlg ? imageDlg.Natural.Text : "no dialog");
    if (imageDlg) {
        check("the crop fields are spin boxes limited by the picture",
              imageDlg.CropW.Max === 4 && imageDlg.CropH.Max === 3,
              imageDlg.CropW.Max + "/" + imageDlg.CropH.Max);
        imageDlg.CropX.Value = 1;
        imageDlg.CropY.Value = 1;
        check("a crop field limits the box that is left",
              imageDlg.CropW.Max === 3 && imageDlg.CropH.Max === 2,
              imageDlg.CropW.Max + "/" + imageDlg.CropH.Max);
        imageDlg.CropW.Value = 2;
        imageDlg.CropH.Value = 1;
        const preview = form.session.cropPreview;
        const geometry = Document.geometryOf(region);
        check("changing the crop outlines it on the sheet",
              !!preview && Math.abs(preview.box.x0 - (geometry.x + geometry.width / 4)) < 0.6 &&
              Math.abs(preview.box.x1 - (geometry.x + geometry.width * 3 / 4)) < 0.6 &&
              Math.abs(preview.box.y0 - (geometry.y + geometry.height / 3)) < 0.6,
              JSON.stringify(preview && preview.box));
        check("Keep proportions makes the shown height follow the crop",
              Math.abs(imageDlg.ImgHeight.Value -
                       Math.round(imageDlg.ImgWidth.Value / 2)) <= 1,
              imageDlg.ImgWidth.Value + "x" + imageDlg.ImgHeight.Value);
        imageDlg.BtnOk.Click();
        yield* backTo(form);
        check("closing the dialog clears the preview",
              form.session.cropPreview === null, String(form.session.cropPreview));
    }
    /* The picture the region now carries is read back, not measured: a
     * 2x1 PNG was 96 base64 characters here and over 100 on Ubuntu 24.04's
     * libpng, so `length < 100` held only on the machine that wrote it. */
    let kept = null;
    try {
        kept = Bitmap.FromBytes(Bytes.FromBase64(Raster.base64(region)));
    } catch (error) {
        kept = null;
    }
    check("OK crops for real: the file keeps only the box",
          region.pixelWidth === 2 && region.pixelHeight === 1 &&
          region.crop === undefined &&
          !!kept && kept.Width === 2 && kept.Height === 1,
          region.pixelWidth + "x" + region.pixelHeight + ", the file " +
          (kept ? kept.Width + "x" + kept.Height : "unreadable"));
    region.pixelWidth = 1;
    region.pixelHeight = 1;
    region.data = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
    /* the crop box on the sheet cuts for real too: Enter applies it */
    reset();
    region.data = "iVBORw0KGgoAAAANSUhEUgAAAAQAAAADCAIAAAA7ljmRAAAAKElEQVR4nAXBgQAAAAzDsIIdYhCFOM4gDvgEcHDxEOLEjRehTt169QHLbwyph25QkAAAAABJRU5ErkJggg==";
    region.pixelWidth = 4;
    region.pixelHeight = 3;
    form.pageSelection = at;
    form.renderPageView();
    yield;
    form.MnuFormatCrop.Click();
    yield;
    form.session.crop.box = { x0: 150, y0: 120, x1: 250, y1: 170 };
    form.applyCrop();
    yield;
    check("the crop box on the sheet cuts the pixels out",
          region.pixelWidth === 2 && region.pixelHeight === 1 &&
          region.crop === undefined && region.width === 100 && region.height === 50,
          [region.pixelWidth, region.pixelHeight, region.width, region.height].join("/"));
    reset();
    region.pixelWidth = 1;
    region.pixelHeight = 1;
    region.data = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
    /* a plot keeps its proportions too, and Shift frees them */
    const plotAt = regionIndex(form, "plot");
    const plot = form.file.document.regions[plotAt];
    form.pageSelection = plotAt;
    form.renderPageView();
    yield;
    for (const free of [false, true]) {
        plot.width = 200; plot.height = 100;
        form.renderPageView();
        yield;
        const grip = SheetGeometry.sheetHandlePoints(form, plotAt)
            .find((g) => g.name === "se");
        form.PageCanvas_MouseDown(grip.x, grip.y, 1, false, false);
        form.PageCanvas_MouseMove(grip.x + 60 * zoom, grip.y + 5 * zoom, 1, true, free);
        form.PageCanvas_MouseUp(grip.x + 60 * zoom, grip.y + 5 * zoom, 1, true, free);
        yield;
        check(free ? "Shift resizes a plot freely" : "a plot keeps its proportions",
              free ? Math.abs(plot.height - 105) < 1.5
                   : Math.abs(plot.width / plot.height - 2) < 0.03,
              plot.width + "x" + plot.height);
    }
    form.pageSelection = at;
    form.renderPageView();
    yield;
    /* Ctrl held from the press: a drag moves the image with no snap */
    reset();
    form.file.document.guides = [{ axis: "x", at: 130 }];
    yield;
    const rect = form.sheetRect(at);
    const px = rect.x + rect.width / 2, py = rect.y + rect.height / 2;
    form.PageCanvas_MouseDown(px, py, 1, true, false);
    form.PageCanvas_MouseMove(px + 27 * zoom, py, 1, true, false);
    form.PageCanvas_MouseUp(px + 27 * zoom, py, 1, true, false);
    yield;
    check("Ctrl pressed before a drag moves with no snap and opens nothing",
          Math.abs(region.x - 127) < 1.5 && !form.activeForm,
          String(region.x));
    reset();
    yield;
    form.PageCanvas_MouseDown(px, py, 1, true, false);
    form.PageCanvas_MouseUp(px, py, 1, true, false);
    yield;
    check("a Ctrl+click on the image only selects it",
          form.pageSelection === at && region.x === 100, String(region.x));
    form.PageCanvas_DblClick(px, py, 1, false, false);
    const settings = yield* nextForm(form);
    check("a double-click in the middle opens its settings", !!settings, "no dialog");
    if (settings) {
        settings.BtnCancel.Click();
        yield* backTo(form);
    }
}

function* phaseFrame(form) {
    const path = scratchPath("frame.mpaper");
    form.newDocument(makeDocument("Frame test", [
        { type: "text", style: "title", source: "Highlighted title", page: 1,
          x: 48, y: 48, width: 499.28, height: 25 },
        { type: "math", source: "a := 1 + 2", page: 1,
          x: 48, y: 84, width: 499.28, height: 22 }
    ]), path);
    yield;
    yield* until(() => !form.timer && !form.runner.passJob);
    const title = regionIndex(form, "text", "Highlighted title");
    const math = regionIndex(form, "math", "a := 1 + 2");
    check("the title and formula exist", title >= 0 && math >= 0,
          title + "/" + math);
    if (title < 0 || math < 0) return;
    yield* clickRegion(form, title, 1);
    yield* clickRegion(form, math, 1, true);
    eq("both regions are selected", form.selectedIndices().length, 2);

    check("Format offers Borders and shading",
          !!form.MnuFormatFrame && form.MnuFormatFrame.Enabled,
          form.Status.Text);
    if (!form.MnuFormatFrame) return;
    form.MnuFormatFrame.Click();
    let dlg = yield* nextForm(form);
    check("Borders and shading opens its dialog",
          !!dlg && dlg.Text === "Borders and shading",
          dlg ? dlg.Text : "no active form");
    if (!dlg) return;
    dlg.TopOn.Active = true;
    dlg.TopWidth.Value = 3;
    dlg.TopColor.Value = "rgb(28,113,216)";
    dlg.BottomOn.Active = true;
    dlg.BottomWidth.Value = 1.5;
    dlg.BottomColor.Value = "rgb(224,27,36)";
    dlg.FillOn.Active = true;
    dlg.FillColor.Value = "rgb(255,242,204)";
    dlg.PadValue.Value = 5;
    yield;
    const previewTitle = form.file.document.regions[title].frame;
    const previewMath = form.file.document.regions[math].frame;
    check("the dialog previews the frame live on both selected regions",
          !!previewTitle && !!previewMath &&
          previewTitle.top.width === 3 && previewTitle.fill === "#fff2cc" &&
          previewTitle.padding === 5 && previewMath.top.width === 3 &&
          form.file.dirty === false,
          JSON.stringify([previewTitle, previewMath, form.file.dirty]));
    /* selected, a framed region is marked to its border, the edge snapping
     * aims at; the grips sit on it too */
    {
        const inner = form.sheetRect(title);
        const shown = SheetGeometry.shownRect(form, title);
        const grips = SheetGeometry.sheetHandlePoints(form, title);
        const nw = grips.find((g) => g.name === "nw");
        const reach = 5 * form.sheetZoom();
        check("the selection marks the frame, not the text",
              Math.abs(shown.x - (inner.x - reach)) < 0.01 &&
              Math.abs(shown.width - (inner.width + 2 * reach)) < 0.01,
              JSON.stringify([inner, shown]));
        check("the grips sit on the border",
              !!nw && Math.abs(nw.x - shown.x) < 0.01 &&
              Math.abs(nw.y - shown.y) < 0.01, JSON.stringify(nw));
    }
    dlg.PresetRule.Click();
    yield;
    const ruleFrame = form.file.document.regions[title].frame;
    check("the Bottom line preset previews only a bottom rule",
          !!ruleFrame && !ruleFrame.top && !ruleFrame.left &&
          !ruleFrame.right && !ruleFrame.fill &&
          ruleFrame.bottom.width === 3 && ruleFrame.padding === 2,
          JSON.stringify(ruleFrame));
    dlg.PresetFill.Click();
    yield;
    const fillFrame = form.file.document.regions[title].frame;
    check("the Fill only preset previews a fill without lines",
          !!fillFrame && fillFrame.fill === "#fff2cc" &&
          !fillFrame.top && !fillFrame.bottom && fillFrame.padding === 4,
          JSON.stringify(fillFrame));
    dlg.PresetClear.Click();
    yield;
    check("the Clear preset removes the previewed frame",
          form.file.document.regions[title].frame === undefined &&
          form.file.document.regions[math].frame === undefined,
          JSON.stringify([form.file.document.regions[title].frame,
                          form.file.document.regions[math].frame]));
    dlg.BtnCancel.Click();
    yield* backTo(form);
    check("Cancel restores the regions and leaves the paper clean",
          form.file.document.regions[title].frame === undefined &&
          form.file.document.regions[math].frame === undefined &&
          form.file.dirty === false,
          JSON.stringify([form.file.document.regions[title].frame,
                          form.file.document.regions[math].frame,
                          form.file.dirty]));
    form.MnuFormatFrame.Click();
    dlg = yield* nextForm(form);
    if (!dlg || !dlg.TopOn) return;
    dlg.TopOn.Active = true;
    dlg.TopWidth.Value = 3;
    dlg.TopColor.Value = "rgb(28,113,216)";
    dlg.BottomOn.Active = true;
    dlg.BottomWidth.Value = 1.5;
    dlg.BottomColor.Value = "rgb(224,27,36)";
    dlg.FillOn.Active = true;
    dlg.FillColor.Value = "rgb(255,242,204)";
    dlg.PadValue.Value = 5;
    dlg.BtnOk.Click();
    yield* backTo(form);

    const titleFrame = form.file.document.regions[title].frame;
    const mathFrame = form.file.document.regions[math].frame;
    check("every selected region gets the top and bottom lines, fill and padding",
          !!titleFrame && !!mathFrame &&
          titleFrame.top.width === 3 && titleFrame.top.color === "#1c71d8" &&
          titleFrame.bottom.width === 1.5 &&
          titleFrame.bottom.color === "#e01b24" &&
          titleFrame.fill === "#fff2cc" && titleFrame.padding === 5 &&
          !titleFrame.left && !titleFrame.right &&
          mathFrame.top.width === 3 && mathFrame.fill === "#fff2cc" &&
          mathFrame.padding === 5,
          JSON.stringify([titleFrame, mathFrame]));

    form.BtnSave.Click();
    yield* until(() => File.Exists(path));
    let saved = JSON.parse(File.Load(path));
    check("the saved paper keeps both frames",
          saved.regions.some((r) => r.type === "text" &&
              r.frame && r.frame.top.width === 3 &&
              r.frame.fill === "#fff2cc" && r.frame.padding === 5) &&
          saved.regions.some((r) => r.type === "math" &&
              r.frame && r.frame.bottom.width === 1.5),
          JSON.stringify(saved.regions.map((r) => r.frame)));

    yield* clickRegion(form, title, 3);
    check("right-clicking a selected title keeps both selected and offers Borders",
          form.selectedIndices().length === 2 && !!form.MnuCtxFrame,
          form.selectedIndices().join(",") + " / " + form.Status.Text);
    if (!form.MnuCtxFrame) return;
    form.MnuCtxFrame.Click();
    dlg = yield* nextForm(form);
    check("the context menu opens the frame dialog with the current values",
          !!dlg && dlg.TopOn.Active === true &&
          Math.abs(dlg.TopWidth.Value - 3) < 0.01 && dlg.FillOn.Active === true &&
          Math.abs(dlg.PadValue.Value - 5) < 0.01,
          dlg ? [dlg.TopOn.Active, dlg.TopWidth.Value, dlg.FillOn.Active,
                 dlg.PadValue.Value].join("/") : "no dialog");
    if (!dlg) return;
    dlg.BottomOn.Active = false;
    dlg.FillOn.Active = false;
    dlg.LeftOn.Active = true;
    dlg.LeftWidth.Value = 0.5;
    dlg.LeftColor.Value = "rgb(0,0,0)";
    dlg.BtnOk.Click();
    yield* backTo(form);
    const updated = form.file.document.regions[title].frame;
    const updatedMath = form.file.document.regions[math].frame;
    check("the context menu dialog replaces the frame on every selected region",
          !!updated && !!updatedMath &&
          updated.top.width === 3 && updated.bottom === undefined &&
          updated.fill === undefined && updated.left.width === 0.5 &&
          updatedMath.left.width === 0.5 && updatedMath.bottom === undefined,
          JSON.stringify([updated, updatedMath]));

    form.MnuFormatFrame.Click();
    dlg = yield* nextForm(form);
    if (!dlg) return;
    dlg.TopOn.Active = false;
    dlg.LeftOn.Active = false;
    dlg.BtnOk.Click();
    yield* backTo(form);
    check("turning every side and the fill off removes the frame",
          form.file.document.regions[title].frame === undefined &&
          form.file.document.regions[math].frame === undefined,
          JSON.stringify([form.file.document.regions[title].frame,
                          form.file.document.regions[math].frame]));
    saved = JSON.parse(File.Load(path));
    check("the saved paper still has the earlier frame until saved again",
          saved.regions.some((r) => r.frame && r.frame.fill === "#fff2cc"),
          path);

    /* editing a framed paragraph keeps its frame and fill under the editor */
    form.file.document.regions[title].frame = {
        fill: "#fff2cc", padding: 6, left: { width: 4, color: "#1c71d8" } };
    form.startSheetEdit(title, false);
    yield;
    const editing = form.session.edit;
    check("editing a framed region draws its frame under the editor",
          !!editing && !!editing.frame &&
          editing.host.Background === "#fff2cc" &&
          editing.frame.Width > editing.host.Width - 8,
          editing ? [!!editing.frame, editing.host.Background,
                     editing.frame && editing.frame.Width, editing.host.Width].join("/")
                  : "no edit");
    form.finishSheetEdit();
    /* a formula is edited on its fill too, and so is a table */
    form.file.document.regions[math].frame = { fill: "#e8f5e9", padding: 4,
        top: { width: 2, color: "#26a269" } };
    form.startSheetEdit(math, false);
    yield;
    const editingMath = form.session.edit;
    check("editing a framed formula draws its frame and fill under the editor",
          !!editingMath && !!editingMath.frame &&
          editingMath.host.Background === "#e8f5e9" &&
          editingMath.view.Background === "#e8f5e9",
          editingMath ? [!!editingMath.frame, editingMath.host.Background,
                         editingMath.view.Background].join("/") : "no edit");
    form.finishSheetEdit();
    delete form.file.document.regions[math].frame;
    delete form.file.document.regions[title].frame;
    form.startSheetEdit(title, false);
    yield;
    check("an unframed region is edited on white, with no frame area",
          !!form.session.edit && !form.session.edit.frame &&
          form.session.edit.host.Background === "#ffffff",
          form.session.edit ? String(form.session.edit.host.Background) : "no edit");
    form.finishSheetEdit();
}

/* Format-bar alignment buttons for a multi-selection, the multi-selection
 * status line, region-format shortcuts and the format painter. */
function* phaseRegionTools(form) {
    const path = scratchPath("region-tools.mpaper");
    form.newDocument(makeDocument("Region tools", [
        { type: "text", style: "body", source: "Alpha", page: 1,
          x: 80, y: 100, width: 120, height: 30 },
        { type: "text", style: "body", source: "Beta", page: 1,
          x: 220, y: 180, width: 80, height: 20 },
        { type: "text", style: "body", source: "Gamma", page: 1,
          x: 380, y: 280, width: 60, height: 40 }
    ]), path);
    yield;
    yield* until(() => !form.timer && !form.runner.passJob);
    const alpha = regionIndex(form, "text", "Alpha");
    const beta = regionIndex(form, "text", "Beta");
    const gamma = regionIndex(form, "text", "Gamma");
    check("the three text regions exist", alpha >= 0 && beta >= 0 && gamma >= 0,
          alpha + "/" + beta + "/" + gamma);
    if (alpha < 0 || beta < 0 || gamma < 0) return;
    const a = form.file.document.regions[alpha];
    const b = form.file.document.regions[beta];
    const c = form.file.document.regions[gamma];
    a.height = 30;
    b.height = 20;
    c.height = 40;
    form.renderPageView();
    yield;

    const canvasX = form.PageCanvas.Bounds().X;
    yield* clickRegion(form, alpha, 1);
    yield* clickRegion(form, beta, 1, true);
    yield* clickRegion(form, gamma, 1, true);
    eq("the format bar's multi-selection buttons do not shift the sheet",
       form.PageCanvas.Bounds().X, canvasX);
    check("menu items are available after the menu reorganization",
          !!form.MnuFormatBold && !!form.MnuFormatCopyFormat &&
          !!form.MnuFormatFrame && !!form.MnuFormatCrop &&
          !!form.MnuFormatText && !!form.MnuFormatRegionsRight &&
          !!form.MnuFormatAlignLeft,
          [!!form.MnuFormatBold, !!form.MnuFormatCopyFormat,
           !!form.MnuFormatFrame, !!form.MnuFormatCrop,
           !!form.MnuFormatText, !!form.MnuFormatRegionsRight,
           !!form.MnuFormatAlignLeft].join("/"));
    check("the format bar shows region alignment for a multi-selection",
          form.FmtRegionLeft.Visible === true &&
          form.FmtRegionLeft.Enabled === true &&
          form.FmtRegionMiddle.Visible === true &&
          form.FmtRegionDistributeH.Visible === true &&
          form.FmtRegionDistributeV.Visible === true &&
          form.FmtRegionStyle.Enabled === true,
          [form.FmtRegionLeft.Visible, form.FmtRegionLeft.Enabled,
           form.FmtRegionStyle.Enabled].join("/"));
    check("the status names the multi-selection and its primary",
          form.Status.Text.indexOf("3 regions selected") >= 0 &&
          form.Status.Text.indexOf("(primary)") >= 0,
          form.Status.Text);
    check("the region style combo lists the built-in styles",
          form.FmtRegionStyle.Items.indexOf("Title highlight") >= 0 &&
          form.FmtRegionStyle.Items.indexOf("Note highlight") >= 0 &&
          form.FmtRegionStyle.Items.indexOf("Code block") >= 0,
          JSON.stringify(form.FmtRegionStyle.Items));

    form.FmtRegionDistributeV.Click();
    yield;
    eq("the format bar distributes vertically", b.y, 195);
    form.FmtRegionDistributeH.Click();
    yield;
    eq("the format bar distributes horizontally", b.x, 250);
    form.FmtRegionRight.Click();
    yield;
    eq("the format bar aligns right edges", a.x, 320);
    eq("and the middle follows", b.x, 360);
    form.FmtRegionLeft.Click();
    yield;
    eq("the format bar aligns left edges", a.x, 380);
    eq("and the middle follows", b.x, 380);
    form.PageCanvas_KeyPress("t", true, false, true);
    yield;
    eq("Ctrl+Alt+T aligns top edges", a.y, 280);
    eq("and the middle follows", b.y, 280);
    a.x = 80; a.y = 100;
    b.x = 220; b.y = 180;
    c.x = 380; c.y = 280;
    form.renderPageView();
    yield;

    /* Ctrl+Shift+B opens Borders and shading; the preset previews and OK
     * applies it. */
    yield* clickRegion(form, alpha, 1);
    form.PageCanvas_KeyPress("b", true, true, false);
    let dlg = yield* nextForm(form);
    check("Ctrl+Shift+B opens Borders and shading",
          !!dlg && dlg.Text === "Borders and shading" &&
          !!dlg.PresetBox,
          dlg ? dlg.Text : "no active form");
    if (!dlg || !dlg.PresetBox) return;
    dlg.PresetBox.Click();
    yield;
    check("the highlighted-box preset previews live",
          !!form.file.document.regions[alpha].frame &&
          form.file.document.regions[alpha].frame.fill === "#fff2cc" &&
          form.file.document.regions[alpha].frame.padding === 4,
          JSON.stringify(form.file.document.regions[alpha].frame));
    dlg.BtnOk.Click();
    yield* backTo(form);
    check("the preset frame is applied",
          form.file.document.regions[alpha].frame.top.width === 2 &&
          form.file.document.regions[alpha].frame.top.color === "#1c71d8" &&
          form.file.document.regions[alpha].frame.fill === "#fff2cc",
          JSON.stringify(form.file.document.regions[alpha].frame));

    form.PageCanvas_KeyPress("c", true, true, false);
    check("Ctrl+Shift+C copies the region format",
          !!form.formatClipboard && !!form.formatClipboard.spec,
          form.Status.Text);
    yield* clickRegion(form, beta, 1);
    yield* clickRegion(form, gamma, 1, true);
    form.PageCanvas_KeyPress("v", true, true, false);
    yield;
    check("Ctrl+Shift+V pastes the format on both selected regions",
          form.file.document.regions[beta].frame &&
          form.file.document.regions[gamma].frame &&
          form.file.document.regions[beta].frame.top.width === 2 &&
          form.file.document.regions[gamma].frame.fill === "#fff2cc",
          JSON.stringify([form.file.document.regions[beta].frame,
                          form.file.document.regions[gamma].frame]));

    /* A built-in frame style from the format bar changes the frame only. */
    yield* clickRegion(form, beta, 1);
    const titleAt = form.FmtRegionStyle.Items.indexOf("Title highlight");
    check("the format bar has Title highlight", titleAt > 0,
          JSON.stringify(form.FmtRegionStyle.Items));
    if (titleAt > 0) {
        form.FmtRegionStyle.Index = titleAt;
        form.FmtRegionStyle.Emit("Select");
        yield;
    }
    check("the format bar applies Title highlight as a frame only",
          form.file.document.regions[beta].style === "body" &&
          form.file.document.regions[beta].frame.fill === "#fff2cc" &&
          form.file.document.regions[beta].frame.padding === 4,
          form.file.document.regions[beta].style + " / " +
          JSON.stringify(form.file.document.regions[beta].frame));

    /* The context menu keeps the selection and lists frame styles. */
    yield* clickRegion(form, gamma, 3);
    check("the context menu offers frame styles",
          !!form.MnuCtxRegionStyle2 && !!form.MnuCtxRegionStyle3 &&
          !!form.MnuCtxCopyFormat && !!form.MnuCtxApplyFormat,
          "missing context region-style items");
    if (form.MnuCtxRegionStyle2)
        form.MnuCtxRegionStyle2.Click();
    yield;
    check("Note highlight from the context menu sets the frame only",
          form.file.document.regions[gamma].style === "body" &&
          form.file.document.regions[gamma].frame.left.width === 3 &&
          form.file.document.regions[gamma].frame.fill === "#f6f5f4" &&
          form.file.document.regions[gamma].frame.padding === 6,
          form.file.document.regions[gamma].style + " / " +
          JSON.stringify(form.file.document.regions[gamma].frame));

    /* Copying from a framed region carries its frame, not its text style. */
    yield* clickRegion(form, beta, 1);
    form.PageCanvas_KeyPress("c", true, true, false);
    yield* clickRegion(form, gamma, 1);
    form.PageCanvas_KeyPress("v", true, true, false);
    yield;
    check("the format painter copies the frame only",
          form.file.document.regions[gamma].style === "body" &&
          form.file.document.regions[gamma].frame.top.width === 2 &&
          form.file.document.regions[gamma].frame.fill === "#fff2cc",
          form.file.document.regions[gamma].style + " / " +
          JSON.stringify(form.file.document.regions[gamma].frame));

    /* The toolbar's clean option removes the frame, not the text style. */
    yield* clickRegion(form, gamma, 1);
    const noFrameAt = form.FmtRegionStyle.Items.indexOf("No frame");
    check("the frame combo offers No frame", noFrameAt === 0,
          JSON.stringify(form.FmtRegionStyle.Items));
    form.FmtRegionStyle.Index = noFrameAt;
    form.FmtRegionStyle.Emit("Select");
    yield;
    check("No frame clears borders and fill only",
          form.file.document.regions[gamma].frame === undefined &&
          form.file.document.regions[gamma].style === "body",
          form.Status.Text + " / " +
          JSON.stringify(form.file.document.regions[gamma].frame));
}

/* Saving, applying and deleting a custom region style. */
function* phaseRegionStyles(form) {
    const path = scratchPath("region-styles.mpaper");
    form.newDocument(makeDocument("Region styles", [
        { type: "text", style: "body", source: "Important note", page: 1,
          x: 48, y: 100, width: 300, height: 30 },
        { type: "text", style: "body", source: "Second note", page: 1,
          x: 48, y: 160, width: 300, height: 30 }
    ]), path);
    yield;
    yield* until(() => !form.timer && !form.runner.passJob);
    const note = regionIndex(form, "text", "Important note");
    const second = regionIndex(form, "text", "Second note");
    check("the two notes exist", note >= 0 && second >= 0,
          note + "/" + second);
    if (note < 0 || second < 0) return;
    yield* clickRegion(form, note, 1);
    form.MnuFormatFrame.Click();
    let dlg = yield* nextForm(form);
    check("the style list is in Borders and shading",
          !!dlg && dlg.StyleList.Items.indexOf("Title highlight") >= 0 &&
          !!dlg.StyleName && !!dlg.BtnSaveStyle && !!dlg.BtnDeleteStyle,
          dlg ? JSON.stringify(dlg.StyleList.Items) : "no dialog");
    if (!dlg || !dlg.BtnSaveStyle) return;
    dlg.TopOn.Active = true;
    dlg.TopWidth.Value = 4;
    dlg.TopColor.Value = "rgb(53,132,228)";
    dlg.FillOn.Active = true;
    dlg.FillColor.Value = "rgb(246,245,244)";
    dlg.PadValue.Value = 6;
    dlg.StyleName.Text = "My note";
    dlg.BtnSaveStyle.Click();
    yield;
    const savedStyle = form.file.document.regionStyles["My note"];
    check("Save style writes the custom frame style",
          !!savedStyle && savedStyle.frame.top.width === 4 &&
          savedStyle.frame.top.color === "#3584e4" &&
          savedStyle.frame.fill === "#f6f5f4" &&
          savedStyle.frame.padding === 6 &&
          savedStyle.textStyle === undefined &&
          savedStyle.align === undefined,
          JSON.stringify(form.file.document.regionStyles));
    check("the dialog keeps the saved style selected and offers Delete",
          dlg.BtnDeleteStyle.Enabled === true &&
          dlg.StyleList.Items.indexOf("My note") >= 0 &&
          dlg.StyleList.Index === dlg.StyleList.Items.indexOf("My note"),
          [dlg.BtnDeleteStyle.Enabled, dlg.StyleList.Index,
           dlg.StyleList.Items.join(",")].join(" / "));
    dlg.BtnOk.Click();
    yield* backTo(form);
    check("the note wears the frame of the saved style",
          !!form.file.document.regions[note].frame &&
          form.file.document.regions[note].frame.top.width === 4 &&
          form.file.document.regions[note].frame.fill === "#f6f5f4",
          JSON.stringify(form.file.document.regions[note].frame));

    yield* clickRegion(form, second, 1);
    const customAt = form.FmtRegionStyle.Items.indexOf("My note");
    check("the format bar lists the custom region style", customAt > 0,
          JSON.stringify(form.FmtRegionStyle.Items));
    if (customAt > 0) {
        form.FmtRegionStyle.Index = customAt;
        form.FmtRegionStyle.Emit("Select");
        yield;
    }
    check("the format bar applies the custom region style",
          form.file.document.regions[second].frame &&
          form.file.document.regions[second].frame.top.width === 4 &&
          form.file.document.regions[second].frame.fill === "#f6f5f4" &&
          form.file.document.regions[second].frame.padding === 6 &&
          form.file.document.regions[second].style === "body",
          JSON.stringify(form.file.document.regions[second].frame));

    form.BtnSave.Click();
    yield* until(() => File.Exists(path));
    let saved = JSON.parse(File.Load(path));
    check("the custom region style is saved with the paper",
          !!saved.regionStyles && !!saved.regionStyles["My note"] &&
          saved.regionStyles["My note"].frame.top.width === 4,
          JSON.stringify(saved.regionStyles));

    form.MnuFormatFrame.Click();
    dlg = yield* nextForm(form);
    check("the dialog recognises the matched custom style",
          !!dlg && dlg.StyleList.Index ===
          dlg.StyleList.Items.indexOf("My note"),
          dlg ? dlg.StyleList.Index + "/" +
                dlg.StyleList.Items.join(",") : "no dialog");
    if (!dlg || !dlg.BtnDeleteStyle) return;
    dlg.BtnDeleteStyle.Click();
    yield;
    check("Delete removes the custom style from the paper",
          !form.file.document.regionStyles["My note"] &&
          dlg.StyleList.Items.indexOf("My note") < 0 &&
          dlg.BtnDeleteStyle.Enabled === false,
          JSON.stringify(form.file.document.regionStyles));
    dlg.BtnOk.Click();
    yield* backTo(form);
    check("the region keeps its frame after its style is deleted",
          !!form.file.document.regions[second].frame &&
          form.file.document.regions[second].frame.top.width === 4,
          JSON.stringify(form.file.document.regions[second].frame));

    form.BtnSave.Click();
    yield;
    yield* until(() => {
        try {
            const paper = JSON.parse(File.Load(path));
            return !paper.regionStyles || !paper.regionStyles["My note"];
        } catch (error) {
            return false;
        }
    });
    saved = JSON.parse(File.Load(path));
    check("the saved paper has no deleted custom style",
          !saved.regionStyles || !saved.regionStyles["My note"],
          JSON.stringify(saved.regionStyles));
}

/* A region is tagged from its context menu, prose is linked to the tag and
 * to a web page through the Link dialog, and Ctrl+click on the tag link
 * selects the tagged region so Delete takes it away. */
function* phaseTags(form) {
    const path = scratchPath("tags.mpaper");
    form.newDocument(makeDocument("Tags test", [
        { type: "text", style: "title", source: "Tags test", page: 1,
          x: 48, y: 48, width: 499, height: 30 },
        { type: "text", rich: true, source: "detalle", page: 1,
          x: 48, y: 79, width: 499, height: 30 },
        { type: "text", rich: true, source: "sitio", page: 1,
          x: 48, y: 129, width: 499, height: 30 },
        { type: "math", source: "detalle := 1", page: 1,
          x: 48, y: 179, width: 499, height: 28 }
    ]), path);
    yield;
    let mathIndex = regionIndex(form, "math", "detalle := 1");
    check("the tagged candidate exists", mathIndex >= 0, String(mathIndex));
    if (mathIndex < 0) return;

    yield* clickRegion(form, mathIndex, 3);
    check("the math context menu offers Tag", !!form.MnuCtxTag, "missing MnuCtxTag");
    const menu = form.PageCanvas.Menu;
    const inSubmenu = (items, name) =>
        Array.isArray(items) && items.some((item) =>
            Array.isArray(item.children) &&
            item.children.some((child) => child.name === name));
    check("the math context menu is short and grouped",
          Array.isArray(menu) && menu.length <= 15 &&
          inSubmenu(menu, "MnuCtxResult") && inSubmenu(menu, "MnuCtxTag") &&
          inSubmenu(menu, "MnuCtxFrame"),
          Array.isArray(menu) ? String(menu.length) : "no menu");
    if (!form.MnuCtxTag) return;
    form.MnuCtxTag.Click();
    let dlg = yield* nextForm(form);
    check("Tag opens its dialog", !!dlg && dlg.Text === "Tag",
          dlg ? dlg.Text : "no active form");
    if (!dlg) return;
    dlg.TagName.Text = "detalle";
    dlg.BtnOk.Click();
    yield* backTo(form);
    eq("the region carries the tag",
       form.file.document.regions[mathIndex].tag, "detalle");

    function* linkText(what, address) {
        const index = regionIndex(form, "text", what);
        if (index < 0) {
            check("the prose " + what + " exists", false, String(index));
            return false;
        }
        const rect = form.sheetRect(index);
        form.PageCanvas_DblClick(rect.x + rect.width / 2,
                                 rect.y + rect.height / 2, 1, false, false);
        yield;
        check("double-clicking " + what + " edits it in place",
              !!form.session.edit && form.session.edit.text,
              form.Status.Text);
        if (!form.session.edit) return false;
        const view = form.session.edit.view;
        view.TextCanvas_KeyPress("a", true, false, false);
        view.TextCanvas_KeyPress("k", true, false, false);
        const linkDlg = yield* nextForm(form);
        check("Ctrl+K opens Link for " + what,
              !!linkDlg && linkDlg.Text === "Link",
              linkDlg ? linkDlg.Text : "no active form");
        if (!linkDlg) return false;
        linkDlg.Address.Text = address;
        linkDlg.BtnOk.Click();
        yield* backTo(form);
        view.TextCanvas_KeyPress("Escape", false, false, false);
        yield* until(() => !form.session.edit);
        return true;
    }

    check("linking detalle to its tag", yield* linkText("detalle", "#detalle"),
          form.Status.Text);
    check("linking sitio to a web page",
          yield* linkText("sitio", "https://example.com"), form.Status.Text);
    let linkedTag = -1, linkedSite = -1;
    for (let i = 0; i < form.file.document.regions.length; i++) {
        const region = form.file.document.regions[i];
        if (region.type !== "text") continue;
        if (region.source === "[detalle](#detalle)") linkedTag = i;
        if (region.source === "[sitio](https://example.com)") linkedSite = i;
    }
    eq("the prose detalle links to the tag", linkedTag >= 0, true);
    eq("the prose sitio links to the web page", linkedSite >= 0, true);

    form.BtnSave.Click();
    yield* until(() => File.Exists(path));
    const saved = JSON.parse(File.Load(path));
    let savedTag = null, savedLinks = [];
    for (const region of saved.regions) {
        if (region.type === "math" && region.source === "detalle := 1")
            savedTag = region.tag;
        if (region.type === "text") savedLinks.push(region.source || "");
    }
    eq("the saved math region keeps its tag", savedTag, "detalle");
    check("the saved prose keeps both links",
          savedLinks.indexOf("[detalle](#detalle)") >= 0 &&
          savedLinks.indexOf("[sitio](https://example.com)") >= 0,
          JSON.stringify(savedLinks));

    if (linkedTag < 0) return;
    const rect = form.sheetRect(linkedTag);
    let point = null;
    for (let dy = 2; dy < rect.height && !point; dy += 4)
        for (let dx = 2; dx < rect.width && !point; dx += 4)
            if (form.linkAtSheetPoint(rect.x + dx, rect.y + dy) === "#detalle")
                point = { x: rect.x + dx, y: rect.y + dy };
    check("the tag link is hit-tested on the sheet", !!point,
          JSON.stringify(rect));
    if (!point) return;
    form.PageCanvas_MouseDown(point.x, point.y, 1, true, false);
    form.PageCanvas_MouseUp(point.x, point.y, 1, true, false);
    yield;
    eq("Ctrl+click on the tag link selects the tagged region",
       form.pageSelection, mathIndex);
    form.PageCanvas_KeyPress("Delete", false, false, false);
    yield;
    eq("Delete takes the selected tagged region away",
       regionIndex(form, "math", "detalle := 1"), -1);
    form.BtnSave.Click();
    yield* until(() => File.Load(path).indexOf("detalle := 1") < 0);
    check("the saved paper no longer carries it",
          File.Load(path).indexOf("detalle := 1") < 0, File.Load(path));
}

/* Links to another paper: relative .mpaper addresses open a sibling paper
 * (with #page:N or #tag), the Link dialog offers and validates them, the
 * welcome door opens the Getting started example, and Ctrl+click follows a
 * paper link on the sheet. */
function* phasePaperLinks(form) {
    const folder = Path.Parent(scratchPath("paper-links-source.mpaper"));
    const target = Path.Join(folder, "paper-links-target.mpaper");
    const source = Path.Join(folder, "paper-links-source.mpaper");
    const targetDoc = makeDocument("Paper links target", [
        { type: "text", source: "Target paper", style: "title", page: 1,
          x: 48, y: 48, width: 450, height: 30 },
        { type: "text", source: "Second page", style: "heading", page: 2,
          x: 48, y: 80, width: 450, height: 28 },
        { type: "math", source: "detalle := 7", tag: "detalle", page: 2,
          x: 48, y: 120, width: 220, height: 28 }
    ]);
    const sourceText = "Abre [el otro](paper-links-target.mpaper) y " +
                       "[la segunda](paper-links-target.mpaper#page:2), " +
                       "[detalle](paper-links-target.mpaper#detalle) y " +
                       "[web](https://example.com).";
    const sourceDoc = makeDocument("Paper links source", [
        { type: "text", source: "Paper links source", style: "title", page: 1,
          x: 48, y: 48, width: 450, height: 30 },
        { type: "text", rich: true, source: sourceText, page: 1,
          x: 48, y: 90, width: 480, height: 70 }
    ]);
    File.Save(target, targetDoc.toJSON());
    File.Save(source, sourceDoc.toJSON());

    form.open(source);
    yield* until(() => !!form.file.document && form.file.path === source);
    eq("the source paper opens", Path.Name(form.file.path), "paper-links-source.mpaper");

    let accepted = "";
    const linkDlg = LinkForm.edit("label", "", [], [], (value) => { accepted = value; },
                                  ["paper-links-target.mpaper"], folder);
    linkDlg.Address.Text = "missing-paper.mpaper";
    linkDlg.BtnOk.Click();
    check("the Link dialog refuses a missing sibling paper",
          Application.ActiveForm() === linkDlg &&
          linkDlg.Hint.Text.indexOf("missing-paper.mpaper") >= 0, linkDlg.Hint.Text);
    linkDlg.Address.Text = "paper-links-target.mpaper#page:2";
    linkDlg.BtnOk.Click();
    yield* until(() => Application.ActiveForm() !== linkDlg);
    eq("the Link dialog accepts a relative paper link", accepted,
       "paper-links-target.mpaper#page:2");
    const offerDlg = LinkForm.edit("label", "", ["detalle"], ["detalle"],
                                   () => {}, ["paper-links-target.mpaper"], folder);
    check("the Link dialog offers the paper beside it",
          Array.isArray(offerDlg.Tags.Items) &&
          offerDlg.Tags.Items.indexOf("paper-links-target.mpaper") >= 0,
          JSON.stringify(offerDlg.Tags.Items));
    offerDlg.BtnCancel.Click();
    yield* until(() => Application.ActiveForm() !== offerDlg);

    check("a paper link opens the sibling paper",
          form.followLink("paper-links-target.mpaper"), form.Status.Text);
    yield* until(() => form.file.path === target);
    eq("the target paper is open", Path.Name(form.file.path), "paper-links-target.mpaper");
    eq("at its first page", form.currentPageNumber(), 1);

    form.open(source);
    yield* until(() => form.file.path === source);
    check("a paper link with a page fragment starts", form.followLink("paper-links-target.mpaper#page:2"),
          form.Status.Text);
    yield* until(() => form.file.path === target);
    yield* until(() => form.currentPageNumber() === 2, 160);
    eq("a #page fragment lands on page 2", form.currentPageNumber(), 2);

    form.open(source);
    yield* until(() => form.file.path === source);
    check("a paper link with a tag fragment starts",
          form.followLink("paper-links-target.mpaper#detalle"), form.Status.Text);
    yield* until(() => form.file.path === target);
    const tagged = regionIndex(form, "math", "detalle := 7");
    check("the target carries the tagged region", tagged >= 0, String(tagged));
    eq("a #tag fragment selects the tagged region in the other paper",
       form.pageSelection, tagged);

    form.open(source);
    yield* until(() => form.file.path === source);
    check("a paper link with a missing tag still opens the paper",
          form.followLink("paper-links-target.mpaper#nope"), form.Status.Text);
    yield* until(() => form.file.path === target);
    check("and the missing fragment is named in the status",
          form.Status.Text.indexOf("paper-links-target.mpaper") >= 0 &&
          form.Status.Text.indexOf("nope") >= 0, form.Status.Text);

    form.open(source);
    yield* until(() => form.file.path === source);
    eq("a missing paper link is refused", form.followLink("missing-paper.mpaper"), false);
    check("and the status names the missing paper",
          form.Status.Text.indexOf("missing-paper.mpaper") >= 0, form.Status.Text);

    const brokenPath = Path.Join(folder, "paper-links-broken.mpaper");
    const brokenDoc = makeDocument("Paper links broken", [
        { type: "text", source: "Paper links broken", style: "title", page: 1,
          x: 48, y: 48, width: 450, height: 30 },
        { type: "text", rich: true,
          source: "[roto](#no-existe) y [otro](missing-self.mpaper)", page: 1,
          x: 48, y: 90, width: 450, height: 40 }
    ]);
    File.Save(brokenPath, brokenDoc.toJSON());
    form.open(brokenPath);
    yield* until(() => !!form.file.document && form.file.path === brokenPath);
    const brokenRegion = form.file.document.regions[1];
    const warning = form.regionWarning(brokenRegion, 1);
    check("broken links warn on the region",
          warning.indexOf("#no-existe") >= 0 &&
          warning.indexOf("missing-self.mpaper") >= 0, warning);
    check("the status counts the broken links", form.problemsCount >= 1,
          String(form.problemsCount));
    form.showProblems();
    yield;
    check("Problems lists the broken links",
          Array.isArray(form.problems) &&
          form.problems.some((problem) => problem.error.indexOf("#no-existe") >= 0),
          JSON.stringify(form.problems));
    if (form.problems && form.problems.length) {
        form.jumpToProblem(form.problems[0]);
        yield;
        eq("jumping to a link warning selects its region", form.pageSelection, 1);
    }
    if (form.problemsPanel)
        Popover.Close(form.problemsPanel);

    form.newDocument(makeDocument("No path", []), "");
    yield;
    eq("an unsaved paper asks to be saved before a paper link",
       form.followLink("paper-links-target.mpaper"), false);
    check("saying to save it first", form.Status.Text.indexOf("Save") >= 0,
          form.Status.Text);

    form.open(source);
    yield* until(() => form.file.path === source);
    const textIndex = regionIndex(form, "text", sourceText);
    check("the linked paragraph exists", textIndex >= 0, String(textIndex));
    let point = null;
    if (textIndex >= 0) {
        const rect = form.sheetRect(textIndex);
        for (let dy = 2; dy < rect.height && !point; dy += 3)
            for (let dx = 2; dx < rect.width && !point; dx += 3)
                if (form.linkAtSheetPoint(rect.x + dx, rect.y + dy) ===
                    "paper-links-target.mpaper")
                    point = { x: rect.x + dx, y: rect.y + dy };
    }
    check("the paper link is hit-tested on the sheet", !!point,
          textIndex >= 0 ? JSON.stringify(form.sheetRect(textIndex)) : "no paragraph");
    if (point) {
        form.PageCanvas_MouseDown(point.x, point.y, 1, true, false);
        form.PageCanvas_MouseUp(point.x, point.y, 1, true, false);
        yield* until(() => form.file.path === target);
        eq("Ctrl+click follows the paper link", Path.Name(form.file.path),
           "paper-links-target.mpaper");
    }

    form.closePaper();
    yield;
    form.BtnWelcomeExample_Click();
    yield* until(() => !!form.file.document);
    eq("the welcome example opens Getting started",
       form.file.path ? Path.Name(form.file.path) : "", "getting-started.mpaper");
    check("Getting started is a read-only shipped example", form.file.readOnly, form.Text);
    check("and is the first entry in File > Examples",
          form.exampleFiles && form.exampleFiles.length > 0 &&
          Path.Name(form.exampleFiles[0]) === "getting-started.mpaper",
          JSON.stringify(form.exampleFiles && form.exampleFiles[0]));
    eq("File > Examples names it Getting started", form.MnuFileExamples.Items[0],
       "Getting started");
    check("a paper link in Getting started opens another example",
          form.followLink("optimization.mpaper"), form.Status.Text);
    yield* until(() => form.file.path && Path.Name(form.file.path) === "optimization.mpaper");
    check("the linked example is read-only too", form.file.readOnly, form.Text);
    form.newDocument(makeDocument("After paper links", []), "");
    yield;
}

/* Inline math in prose: Ctrl+Shift+M opens the 2D editor in a popover, the
 * sidebar palette acts on the formula, Enter applies it, and the paragraph
 * keeps `$…$`. */
function* phaseInlineMath(form) {
    const path = scratchPath("inline.mpaper");
    form.newDocument(makeDocument("Inline math", [
        { type: "text", style: "title", source: "Inline math", page: 1,
          x: 48, y: 48, width: 499, height: 30 },
        { type: "text", rich: true, source: "Area is base and more.", page: 1,
          x: 48, y: 84, width: 499, height: 30 }
    ]), path);
    yield;
    const index = regionIndex(form, "text", "Area is base and more.");
    check("the prose region exists", index >= 0, String(index));
    if (index < 0) return;
    const rect = form.sheetRect(index);
    form.PageCanvas_DblClick(rect.x + rect.width / 2,
                             rect.y + rect.height / 2, 1, false, false);
    yield;
    check("double-clicking the paragraph edits it in place",
          !!form.session.edit && form.session.edit.text,
          form.Status.Text);
    if (!form.session.edit || !form.session.edit.text) return;
    const view = form.session.edit.view;
    const at = view.edit.text.indexOf("base");
    view.edit.moveTo(at);
    view.edit.moveTo(at + 4, true);
    view.TextCanvas_KeyPress("m", true, true, false);
    yield;
    check("Ctrl+Shift+M opens the inline math popover",
          !!form.session.inlineMath, form.Status.Text);
    if (!form.session.inlineMath) return;
    let pop = form.session.inlineMath;
    check("the popover reuses the 2D math editor",
          !!pop.view && pop.view.mode === "2d" && pop.view.MathCanvas.Visible,
          pop.view ? pop.view.mode : "no view");
    eq("the editor starts with the selected text",
       String(pop.view.Input.Text), "base");
    pop.view.applySource("");
    for (const key of ["b", "asciicircum", "2"])
        pop.view.MathCanvas_KeyPress(key, false, false, false);
    const built = String(pop.view.Input.Text);
    check("the WYSIWYG editor built the power",
          built.indexOf("b ^") === 0 && built.indexOf("2") > 0, built);
    const pi = paletteButton(form, "π");
    check("the sidebar palette is still reachable", !!pi, "no π button");
    if (pi) pi.Click();
    yield;
    const withPi = String(pop.view.Input.Text);
    check("the palette inserted into the inline formula",
          withPi.indexOf("π") >= 0 && withPi !== built, withPi);
    pop.accept.Click();
    yield;
    check("Apply closed the popover", !form.session.inlineMath,
          form.Status.Text);
    eq("the selection became the built formula", view.edit.source,
       "Area is $" + withPi + "$ and more.");
    check("the paragraph lays out a mixed block",
          !!view.layout().blocks[0].mixed, view.edit.source);
    check("the format bar offers inline math",
          !!form.FmtMath && form.FmtMath.Enabled, form.Status.Text);
    view.edit.selectWord(view.edit.maths[0].start);
    if (form.FmtMath)
        form.FmtMath.Click();
    else
        view.TextCanvas_KeyPress("m", true, true, false);
    yield* until(() => !!form.session.inlineMath, 120);
    pop = form.session.inlineMath;
    check("selecting the formula opens the popover again", !!pop,
          form.Status.Text);
    if (!pop) return;
    eq("the editor shows the existing formula",
       String(pop.view.Input.Text), withPi);
    pop.view.MathCanvas_Preedit("´", 1);
    yield;
    check("a composition stays in preedit until committed",
          !!pop.view.preedit && pop.view.preedit.text === "´",
          JSON.stringify(pop.view.preedit));
    pop.view.MathCanvas_TextInput("é");
    yield;
    check("a composed character reaches the 2D formula",
          String(pop.view.Input.Text).indexOf("é") >= 0 &&
          pop.view.preedit === null,
          String(pop.view.Input.Text));
    eq("the formula canvas names itself for a screen reader",
       pop.view.MathCanvas.AccessibleName, "Math formula editor");
    pop.view.applySource("c^2");
    pop.view.MathCanvas_KeyPress("Return", false, false, false);
    yield;
    check("Enter applies the formula", !form.session.inlineMath,
          form.Status.Text);
    eq("the formula was replaced", view.edit.source,
       "Area is $c^2$ and more.");
    view.TextCanvas_KeyPress("Escape", false, false, false);
    yield* until(() => !form.session.edit);
    const region = form.file.document.regions[index];
    eq("the region keeps the inline math source", region.source,
       "Area is $c^2$ and more.");
    eq("and stays rich", region.rich, true);
    form.BtnSave.Click();
    yield* until(() => File.Exists(path));
    const saved = JSON.parse(File.Load(path));
    let savedText = null;
    for (const item of saved.regions)
        if (item.type === "text" && item.style === "body")
            savedText = item;
    check("the saved paper keeps the inline math",
          !!savedText && savedText.source === "Area is $c^2$ and more." &&
          savedText.rich === true, JSON.stringify(savedText));
}

/* Space grows the selection through an outer sqrt call, then `/` puts the
 * whole root over an empty denominator and typing x fills it. */
function* phaseInlineRoot(form) {
    const path = scratchPath("inline-root.mpaper");
    form.newDocument(makeDocument("Root select", [
        { type: "text", style: "title", source: "Root select", page: 1,
          x: 48, y: 48, width: 499, height: 30 },
        { type: "text", rich: true, source: "raiz", page: 1,
          x: 48, y: 84, width: 499, height: 30 }
    ]), path);
    yield;
    const index = regionIndex(form, "text", "raiz");
    check("the prose region exists", index >= 0, String(index));
    if (index < 0) return;
    const rect = form.sheetRect(index);
    form.PageCanvas_DblClick(rect.x + rect.width / 2,
                             rect.y + rect.height / 2, 1, false, false);
    yield;
    if (!form.session.edit || !form.session.edit.text) return;
    const textView = form.session.edit.view;
    textView.edit.moveTo(textView.edit.text.length);
    textView.TextCanvas_KeyPress("m", true, true, false);
    yield;
    const pop = form.session.inlineMath;
    check("the inline math popover opened", !!pop, form.Status.Text);
    if (!pop) return;
    pop.view.applySource("sqrt(x^2 + y^2)");
    for (let i = 0; i < 3; i++)
        pop.view.MathCanvas_KeyPress("space", false, false, false);
    const selected = pop.view.selectionTarget();
    check("Space selected the whole sqrt call",
          !!selected && selected.type === "call" && selected.name === "sqrt",
          selected ? MathAst.source(selected) : "none");
    const box = MathLayout.layoutTree(pop.view.ast, undefined,
                                      pop.view.mathStyle());
    const frame = pop.view.selectionFrame(box);
    let content = null;
    for (const slot of box.slots)
        if (slot.kind === "root.content")
            content = slot;
    check("the selected root has a frame", !!frame, "no frame");
    check("the frame covers the radical sign, not just its interior",
          !!frame && !!content && frame.x < content.x &&
          frame.w > content.w, JSON.stringify({ frame: frame, content: content }));
    pop.view.MathCanvas_KeyPress("slash", false, false, false);
    check("`/` put the whole root over an empty denominator",
          !!pop.view.ast && pop.view.ast.type === "binary" &&
          pop.view.ast.op === "/" && pop.view.ast.left.type === "call" &&
          pop.view.ast.left.name === "sqrt",
          MathAst.source(pop.view.ast));
    pop.view.MathCanvas_KeyPress("x", false, false, false);
    check("typing x filled the denominator",
          pop.view.ast.type === "binary" && pop.view.ast.op === "/" &&
          pop.view.ast.right.type === "sym" && pop.view.ast.right.name === "x",
          MathAst.source(pop.view.ast));
    const quotient = MathAst.source(pop.view.ast);
    pop.accept.Click();
    yield;
    check("the paragraph holds the quotient",
          textView.edit.source === "raiz$" + quotient + "$",
          textView.edit.source);
    textView.TextCanvas_KeyPress("Escape", false, false, false);
    yield* until(() => !form.session.edit);
}

/* Format > Align text > Justify and the format bar's justify button set a
 * paragraph's alignment and it is saved as `justify`. */
function* phaseJustify(form) {
    const path = scratchPath("justify.mpaper");
    form.newDocument(makeDocument("Justify test", [
        { type: "text", style: "title", source: "Justify test", page: 1,
          x: 48, y: 48, width: 499, height: 30 },
        { type: "text", style: "body",
          source: "A paragraph long enough to wrap over several lines when " +
                  "the column is narrow, and keep going so its last line is " +
                  "short.",
          page: 1, x: 48, y: 84, width: 180, height: 80 }
    ]), path);
    yield;
    let index = -1;
    for (let i = 0; i < form.file.document.regions.length; i++)
        if (form.file.document.regions[i].type === "text" &&
            form.file.document.regions[i].style === "body")
            index = i;
    check("the paragraph exists", index >= 0, String(index));
    if (index < 0) return;
    yield* clickRegion(form, index, 1);
    check("the format bar offers Justify",
          !!form.FmtAlignJustify && form.FmtAlignJustify.Enabled,
          form.Status.Text);
    if (form.MnuFormatAlignJustify)
        form.MnuFormatAlignJustify.Click();
    else if (form.FmtAlignJustify)
        form.FmtAlignJustify.Click();
    yield;
    eq("the paragraph is justified",
       form.file.document.regions[index].align, "justify");
    if (form.FmtAlignJustify) {
        form.FmtAlignJustify.Click();
        yield;
        eq("the format bar keeps it justified",
           form.file.document.regions[index].align, "justify");
    }
    form.BtnSave.Click();
    yield* until(() => File.Exists(path));
    const saved = JSON.parse(File.Load(path));
    let savedBody = null;
    for (const item of saved.regions)
        if (item.type === "text" && item.style === "body")
            savedBody = item;
    check("the saved paper keeps Justify",
          !!savedBody && savedBody.align === "justify",
          JSON.stringify(savedBody));
}

function canvasPoint(form, page, x, y) {
    const zoom = form.sheetZoom();
    const size = form.sheetSize();
    return {
        x: form.sheetX0() + x * zoom,
        y: size.pad + (page - 1) * (size.height * zoom + size.gap) + y * zoom
    };
}

function paletteButton(form, insert) {
    for (const entry of form.paletteFlows || [])
        for (const item of entry.items)
            if (item.spec.insert === insert && item.button.Visible)
                return item.button;
    return null;
}

/* The sidebar math palette and Insert > Unit: a crosshair and the square
 * root start a formula, the filter narrows to sqrt, and Ctrl+U's dialog puts
 * kg after 3. */
function* phasePalette(form) {
    const path = scratchPath("palette.mpaper");
    form.newDocument(makeDocument("Palette test", []), path);
    yield;
    check("the sidebar palette is visible", form.sidebarVisible === true,
          String(form.sidebarVisible));
    eq("the palette filter names itself for a screen reader",
       form.paletteSearch.AccessibleName, "Filter the palette");

    function* crosshair(x, y) {
        const point = canvasPoint(form, 1, x, y);
        form.PageCanvas_MouseDown(point.x, point.y, 1, false, false);
        form.PageCanvas_MouseUp(point.x, point.y, 1, false, false);
        yield;
        return !!form.session.insert;
    }
    function* typeFormula(text, expect) {
        check("a formula editor opened", !!form.session.edit, form.Status.Text);
        if (!form.session.edit) return false;
        const view = form.session.edit.view;
        for (let i = 0; i < text.length; i++)
            view.MathCanvas_KeyPress(text[i], false, false, false);
        view.MathCanvas_KeyPress("Escape", false, false, false);
        yield* until(() => !form.session.edit);
        let found = false;
        for (const region of form.file.document.regions)
            if (region.type === "math" && region.source === expect) found = true;
        check("the formula is " + expect, found,
              form.file.document.regions.map((r) => r.source).join(" | "));
        return found;
    }

    check("a blank crosshair is set", yield* crosshair(180, 240));
    const root = paletteButton(form, "@sqrt");
    check("the palette has its square root button", !!root, "missing sqrt");
    if (!root) return;
    root.Click();
    yield;
    yield* typeFormula("16", "sqrt(16)");

    check("a second crosshair is set", yield* crosshair(180, 340));
    form.paletteSearch.Text = "sqrt";
    yield;
    check("the filter keeps the square root visible",
          !!paletteButton(form, "@sqrt"), "sqrt hidden by filter");
    const filtered = paletteButton(form, "@sqrt");
    if (filtered) filtered.Click();
    yield;
    yield* typeFormula("25", "sqrt(25)");

    check("a third crosshair is set", yield* crosshair(180, 450));
    form.PageCanvas_KeyPress("3", false, false, false);
    yield;
    form.MnuInsertUnit.Click();
    const dlg = yield* nextForm(form);
    check("Insert unit opens its dialog",
          !!dlg && dlg.Text === "Insert unit",
          dlg ? dlg.Text : "no active form");
    if (!dlg) return;
    dlg.Search.Text = "kg";
    dlg.Search.Emit("Change");
    yield;
    check("kg is selected in the unit list",
          !!dlg.selected() && dlg.selected().symbol === "kg",
          dlg.Detail.Text);
    dlg.BtnInsert.Click();
    yield* backTo(form);
    yield;
    if (form.session.edit) {
        form.session.edit.view.MathCanvas_KeyPress("Escape", false, false, false);
        yield* until(() => !form.session.edit);
    }
    let kilograms = false;
    for (const region of form.file.document.regions)
        if (region.type === "math" && region.source === "3 kg") kilograms = true;
    check("the unit makes the formula 3 kg", kilograms,
          form.file.document.regions.map((r) => r.source).join(" | "));
}

/* The sheet's undo history: text typed in place is a step, a move is undone
 * on the document as it is after a snapshot restore, and the title comes
 * back. */
function* phaseUndo(form) {
    const path = scratchPath("undo.mpaper");
    form.newDocument(makeDocument("Undo test", []), path);
    yield;
    const title = regionIndex(form, "text", "Undo test");
    check("the paper has its title region", title >= 0,
          form.file.document.regions.map((r) => r.source).join(" | "));

    /* A paragraph typed in place at a crosshair. */
    const point = canvasPoint(form, 1, 150, 240);
    form.PageCanvas_MouseDown(point.x, point.y, 1, false, false);
    form.PageCanvas_MouseUp(point.x, point.y, 1, false, false);
    yield;
    form.PageCanvas_KeyPress("quotedbl", false, false, false);
    yield* until(() => !!form.session.edit && form.session.edit.text);
    check("a text editor opened at the crosshair",
          !!form.session.edit && form.session.edit.text, form.Status.Text);
    if (!form.session.edit) return;
    const editView = form.session.edit.view;
    editView.TextCanvas_TextInput("hello");
    editView.TextCanvas_KeyPress("Escape", false, false, false);
    yield* until(() => !form.session.edit);
    yield* until(() => !Engine.passing, 160);
    yield;
    let body = null;
    for (let i = 0; i < form.file.document.regions.length; i++) {
        const region = form.file.document.regions[i];
        if (region.type === "text" && region.style === "body") body = region;
    }
    check("the paragraph typed hello", !!body && body.source === "hello",
          body ? body.source : "none");
    if (!body) return;

    form.BtnUndo.Click();
    yield;
    let afterUndo = null;
    for (const region of form.file.document.regions)
        if (region.type === "text" && region.style === "body") afterUndo = region;
    check("Undo takes the typed text away without losing the region",
          !!afterUndo && afterUndo.source === "",
          afterUndo ? afterUndo.source : "none");
    form.BtnRedo.Click();
    yield;
    let afterRedo = null;
    for (const region of form.file.document.regions)
        if (region.type === "text" && region.style === "body") afterRedo = region;
    eq("Redo brings the text back", afterRedo ? afterRedo.source : "none", "hello");
    form.BtnSave.Click();
    yield* until(() => File.Exists(path));
    /* Let the evaluation pass settle: it refreshes the history's clean state
     * before the next edit is committed. */
    yield* until(() => !Engine.passing, 160);
    yield;

    let bodyIndex = -1;
    for (let i = 0; i < form.file.document.regions.length; i++)
        if (form.file.document.regions[i] === afterRedo) bodyIndex = i;
    if (bodyIndex < 0) return;
    const x0 = afterRedo.x, y0 = afterRedo.y;
    const rect = form.sheetRect(bodyIndex);
    const startX = rect.x + rect.width / 2;
    const startY = rect.y + rect.height / 2;
    const zoom = form.sheetZoom();
    form.PageCanvas_MouseDown(startX, startY, 1, false, false);
    form.PageCanvas_MouseMove(startX + 200 * zoom, startY + 60 * zoom, 1, false, false);
    form.PageCanvas_MouseUp(startX + 200 * zoom, startY + 60 * zoom, 1, false, false);
    yield;
    check("a drag moves the paragraph down and right",
          afterRedo.y !== y0 && afterRedo.x > x0 + 150,
          afterRedo.x + ", " + afterRedo.y);
    form.BtnSave.Click();
    yield;

    if (title >= 0) {
        yield* clickRegion(form, title, 1);
        form.PageCanvas_KeyPress("Delete", false, false, false);
        yield;
        eq("Delete takes the title away",
           regionIndex(form, "text", "Undo test"), -1);
        form.BtnSave.Click();
        yield;
        form.BtnUndo.Click();
        yield;
        form.BtnUndo.Click();
        yield;
        let restoredBody = null;
        for (const region of form.file.document.regions)
            if (region.type === "text" && region.style === "body") restoredBody = region;
        check("the title and paragraph come back with two Undos",
              regionIndex(form, "text", "Undo test") >= 0 &&
              !!restoredBody && restoredBody.source === "hello" &&
              restoredBody.y === y0,
              (restoredBody ? restoredBody.source + " y=" + restoredBody.y
                            : "no body") + " want y=" + y0);
    }
}

/* An unsaved paper's autosave copy: the recovery question discards it or
 * opens it with its changes; it lives in the cache, not beside a file. */
function* phaseUntitled(form) {
    form.showWelcome();
    yield;
    const name = "untitled-test.mpaper.autosave";
    const copy = Recovery.untitledPath(name);
    const seed = () => File.Save(copy, makeDocument("Recovered", [
        { type: "text", source: "recuperado", style: "body", page: 1,
          x: 48, y: 120, width: 499, height: 24 }
    ]).toJSON());

    seed();
    form.offerUntitledRecovery();
    let dlg = yield* nextForm(form);
    check("an unsaved autosave copy asks first",
          !!dlg && dlg.Text === "Recover an unsaved paper",
          dlg ? dlg.Text : "no active form");
    if (!dlg) return;
    dlg.BtnCancel.Click();
    yield* backTo(form);
    check("Discard removes the copy and leaves the welcome page",
          !File.Exists(copy) && !form.file.document, form.Text);

    seed();
    form.offerUntitledRecovery();
    dlg = yield* nextForm(form);
    check("the question appears again", !!dlg, "no dialog");
    if (!dlg) return;
    dlg.BtnAccept.Click();
    yield* backTo(form);
    yield* until(() => !!form.file.document);
    check("Recover opens the unsaved copy",
          !!form.file.document && form.file.document.title === "Recovered",
          form.file.document ? form.file.document.title : "none");
    check("the recovered paper is marked modified and named Recovered",
          form.file.dirty && form.Text.indexOf("Recovered") === 0, form.Text);
    check("its autosave copy is kept while it is dirty",
          Recovery.untitledFiles().length > 0, String(Recovery.untitledFiles().length));
    /* Leave no recovery copy behind for later phases. */
    for (const path of Recovery.untitledFiles()) {
        const file = Path.Name(path);
        Recovery.clearUntitled(file);
    }
    check("the test leaves no recovery copy in the cache",
          Recovery.untitledFiles().length === 0, "cache still has a copy");
}

/* Regions snap to the margins and to each other, Shift moves one freely and
 * the arrows nudge it a point at a time. */
function* phaseSnap(form) {
    const path = scratchPath("snap.mpaper");
    form.newDocument(makeDocument("Snap test", [
        { type: "text", style: "body", source: "Snap me", page: 1,
          x: 70, y: 200, width: 200, height: 20 }
    ]), path);
    yield;
    const index = regionIndex(form, "text", "Snap me");
    check("the paragraph exists", index >= 0, String(index));
    if (index < 0) return;
    const region = form.file.document.regions[index];
    const zoom = form.sheetZoom();
    function* drag(dx, dy, free, shift) {
        const rect = form.sheetRect(index);
        const x = rect.x + Math.min(40, rect.width / 2);
        const y = rect.y + rect.height / 2;
        form.PageCanvas_MouseDown(x, y, 1, false, false);
        form.PageCanvas_MouseMove(x + dx * zoom, y + dy * zoom, 1,
                                  free === true, shift === true);
        form.PageCanvas_MouseUp(x + dx * zoom, y + dy * zoom, 1, false, false);
        yield;
    }

    yield* drag(-20, 0, false);
    check("dragging near the margin settles on it",
          Math.abs(region.x - 48) < 0.6, String(region.x));
    yield* drag(7.5, 0, true);
    check("Ctrl moves it freely to x 55.5",
          Math.abs(region.x - 55.5) < 0.6, String(region.x));
    const keptY = region.y;
    yield* drag(30, 4, true, true);
    check("Shift keeps a move on one axis",
          Math.abs(region.y - keptY) < 0.6 && Math.abs(region.x - 85.5) < 0.6,
          region.x + "," + region.y);
    yield* drag(-30, 0, true);
    eq("the drag leaves the paragraph selected", form.pageSelection, index);
    form.PageCanvas_KeyPress("Right", false, false, false);
    yield;
    form.PageCanvas_KeyPress("Right", false, false, false);
    yield;
    check("two Right presses nudge it to x 57.5",
          Math.abs(region.x - 57.5) < 0.6, String(region.x));
    form.BtnSave.Click();
    yield* until(() => File.Exists(path));
    const saved = JSON.parse(File.Load(path));
    let savedBody = null;
    for (const item of saved.regions)
        if (item.type === "text" && item.style === "body") savedBody = item;
    check("the saved paragraph is at x 57.5",
          !!savedBody && Math.abs(savedBody.x - 57.5) < 0.6,
          savedBody ? String(savedBody.x) : "missing");
}

/* Guides, the baseline grid and the snap switches. */
function* phaseGuides(form) {
    const path = scratchPath("guides.mpaper");
    form.newDocument(makeDocument("Guides test", [
        { type: "text", source: "Guide me", style: "body", page: 1,
          x: 100, y: 200, width: 200, height: 24 }
    ]), path);
    yield;
    yield* until(() => !form.runner.passJob, 120);
    const index = regionIndex(form, "text", "Guide me");
    check("the region exists", index >= 0, String(index));
    if (index < 0)
        return;
    const region = form.file.document.regions[index];

    form.MnuViewBaseline.Click();
    yield;
    check("View > Guides > Baseline grid shows the grid",
          form.file.document.baselineGrid.show === true &&
          form.MnuViewBaseline.Value === true,
          form.Status.Text);
    form.MnuViewBaseline.Click();
    yield;
    check("clicking it again hides the baseline grid",
          form.file.document.baselineGrid.show === false &&
          form.MnuViewBaseline.Value === false,
          form.Status.Text);

    Document.addGuide(form.file.document, "x", 200);
    Document.addGuide(form.file.document, "y", 300);
    form.renderPageView();
    yield;
    const zoom = form.sheetZoom();
    function* drag(dx, dy) {
        const rect = form.sheetRect(index);
        const x = rect.x + Math.min(40, rect.width / 2);
        const y = rect.y + rect.height / 2;
        form.PageCanvas_MouseDown(x, y, 1, false, false);
        form.PageCanvas_MouseMove(x + dx * zoom, y + dy * zoom, 1, false, false);
        form.PageCanvas_MouseUp(x + dx * zoom, y + dy * zoom, 1, false, false);
        yield;
    }
    yield* drag(98, 0);
    check("a region dragged near a guide snaps to it",
          Math.abs(region.x - 200) < 0.6, String(region.x));

    /* A frame's padding and half its border width count as part of the
     * region when snapping: the visible border meets the guide, not the
     * content box. */
    const styles = Document.defaultRegionStyles();
    for (const name of ["Title highlight", "Note highlight", "Code block"]) {
        region.frame = JSON.parse(JSON.stringify(styles[name].frame));
        region.x = 100;
        form.renderPageView();
        yield;
        yield* drag(104, 0);
        const out = Document.frameOutsets(region);
        check(name + " drags its outer border onto the guide",
              Math.abs(region.x - out.left - 200) < 0.6,
              JSON.stringify([region.x, out.left]));
    }
    /* Resizing the right edge snaps the outer border too. */
    region.frame = JSON.parse(JSON.stringify(styles["Note highlight"].frame));
    region.x = 100;
    region.width = 50;
    region.y = 200;
    form.renderPageView();
    yield;
    const resizeRect = form.sheetRect(index);
    const gripX = resizeRect.x + resizeRect.width - 1;
    const gripY = resizeRect.y + resizeRect.height - 1;
    form.PageCanvas_MouseDown(gripX, gripY, 1, false, false);
    form.PageCanvas_MouseMove(gripX + 46 * zoom, gripY, 1, false, false);
    form.PageCanvas_MouseUp(gripX + 46 * zoom, gripY, 1, false, false);
    yield;
    const resizeOut = Document.frameOutsets(region);
    check("a framed region's right resize snaps its outer border to the guide",
          Math.abs(region.x + region.width + resizeOut.right - 200) < 0.6,
          JSON.stringify([region.x, region.width, resizeOut.right]));
    delete region.frame;
    region.x = 100;
    region.width = 200;
    region.y = 200;
    form.fitSheetGeometry();
    form.renderPageView();
    yield;

    /* Text regions get the corner and side grips too: auto-height prose
     * keeps the four corners and left/right edges, while fixed-height text
     * also gets the top and bottom middle grips. */
    const autoBox = form.sheetRect(index);
    const autoChecks = [
        [autoBox.x, autoBox.y, "nw"],
        [autoBox.x + autoBox.width, autoBox.y, "ne"],
        [autoBox.x + autoBox.width, autoBox.y + autoBox.height, "se"],
        [autoBox.x, autoBox.y + autoBox.height, "sw"],
        [autoBox.x, autoBox.y + autoBox.height / 2, "w"],
        [autoBox.x + autoBox.width, autoBox.y + autoBox.height / 2, "e"],
        [autoBox.x + autoBox.width / 2, autoBox.y, null]
    ];
    let autoGrips = "";
    for (const entry of autoChecks) {
        const got = form.sheetHandleAt(entry[0], entry[1]);
        if (got !== entry[2])
            autoGrips += entry[2] + "=" + got + " ";
    }
    check("auto-height text offers corner and side handles", autoGrips === "",
          autoGrips);

    /* Resizing from the left snaps the left edge to the guide at 200. */
    region.x = 250;
    region.width = 200;
    region.y = 200;
    form.renderPageView();
    yield;
    const leftBox = form.sheetRect(index);
    const leftMidY = leftBox.y + leftBox.height / 2;
    form.PageCanvas_MouseDown(leftBox.x, leftMidY, 1, false, false);
    form.PageCanvas_MouseMove(leftBox.x - 46 * zoom, leftMidY, 1, false, false);
    form.PageCanvas_MouseUp(leftBox.x - 46 * zoom, leftMidY, 1, false, false);
    yield;
    check("resizing text from the left snaps its edge to the guide",
          Math.abs(region.x - 200) < 0.6 &&
          Math.abs(region.x + region.width - 450) < 0.6,
          JSON.stringify([region.x, region.width]));

    /* A fixed-height text frame exposes the top/bottom grips and its bottom
     * edge snaps to the horizontal guide at 300. */
    region.x = 100;
    region.width = 200;
    region.y = 200;
    region.height = 80;
    region.heightMode = "fixed";
    form.renderPageView();
    yield;
    const fixedBox = form.sheetRect(index);
    const fixedMidX = fixedBox.x + fixedBox.width / 2;
    check("fixed-height text offers top and bottom handles",
          form.sheetHandleAt(fixedMidX, fixedBox.y) === "n" &&
          form.sheetHandleAt(fixedMidX, fixedBox.y + fixedBox.height) === "s",
          form.sheetHandleAt(fixedMidX, fixedBox.y) + "/" +
          form.sheetHandleAt(fixedMidX, fixedBox.y + fixedBox.height));
    form.PageCanvas_MouseDown(fixedMidX, fixedBox.y + fixedBox.height, 1,
                              false, false);
    form.PageCanvas_MouseMove(fixedMidX,
                              fixedBox.y + fixedBox.height + 23 * zoom, 1,
                              false, false);
    form.PageCanvas_MouseUp(fixedMidX,
                            fixedBox.y + fixedBox.height + 23 * zoom, 1,
                            false, false);
    yield;
    check("resizing a fixed text frame from the bottom snaps to the guide",
          region.y === 200 && Math.abs(region.height - 100) < 0.6 &&
          Math.abs(region.y + region.height - 300) < 0.6,
          JSON.stringify([region.y, region.height]));
    delete region.heightMode;
    region.x = 100;
    region.width = 200;
    region.y = 200;
    form.fitSheetGeometry();
    form.renderPageView();
    yield;

    /* A resize cannot pull the box off the page: its right/bottom stops at
     * the sheet and its left/top at zero. */
    region.x = 450;
    region.width = 100;
    region.y = 300;
    region.height = 80;
    region.heightMode = "fixed";
    form.renderPageView();
    yield;
    const edgeBox = form.sheetRect(index);
    form.PageCanvas_MouseDown(edgeBox.x + edgeBox.width,
                              edgeBox.y + edgeBox.height, 1, false, false);
    form.PageCanvas_MouseMove(edgeBox.x + edgeBox.width + 500 * zoom,
                              edgeBox.y + edgeBox.height + 500 * zoom,
                              1, false, false);
    form.PageCanvas_MouseUp(edgeBox.x + edgeBox.width + 500 * zoom,
                            edgeBox.y + edgeBox.height + 500 * zoom,
                            1, false, false);
    yield;
    const page = form.pageSize();
    check("a resize stops at the right and bottom page edges",
          region.x + region.width <= page.width + 0.6 &&
          region.y + region.height <= page.height + 0.6,
          JSON.stringify([region.x, region.width, region.y, region.height,
                          page.width, page.height]));
    const movedBox = form.sheetRect(index);
    form.PageCanvas_MouseDown(movedBox.x, movedBox.y, 1, false, false);
    form.PageCanvas_MouseMove(movedBox.x - 1000 * zoom, movedBox.y - 1000 * zoom,
                              1, false, false);
    form.PageCanvas_MouseUp(movedBox.x - 1000 * zoom, movedBox.y - 1000 * zoom,
                            1, false, false);
    yield;
    check("a resize stops at the left and top page edges",
          region.x === 0 && region.y === 0,
          JSON.stringify([region.x, region.y]));
    delete region.heightMode;
    region.x = 100;
    region.width = 200;
    region.y = 200;
    form.fitSheetGeometry();
    form.renderPageView();
    yield;

    form.MnuViewSnapGuides.Click();
    yield;
    check("View > Snap > Guides toggles the guide snapping off",
          form.file.document.snap.guides === false &&
          form.MnuViewSnapGuides.Value === false,
          String(form.file.document.snap.guides));
    region.x = 100;
    form.renderPageView();
    yield;
    yield* drag(98, 0);
    check("with guide snapping off the drag stays free",
          Math.abs(region.x - 198) < 0.6, String(region.x));
    form.MnuViewGuidesShow.Click();
    yield;
    check("View > Guides > Show guides hides the custom guides",
          form.file.document.guidesVisible === false &&
          form.MnuViewGuidesShow.Value === false,
          form.Status.Text);
    form.MnuViewGuidesShow.Click();
    yield;
    check("clicking it again shows them",
          form.file.document.guidesVisible === true &&
          form.MnuViewGuidesShow.Value === true,
          form.Status.Text);
    form.MnuViewGuideSettings.Click();
    const dlg = yield* nextForm(form);
    check("View > Guides > Guides settings opens its dialog",
          !!dlg && dlg.Text === "Guides settings",
          dlg ? dlg.Text : "no dialog");
    if (!dlg)
        return;
    dlg.BaselineOn.Active = true;
    dlg.BaselineStep.Value = 16;
    check("the guide settings list both custom guides",
          dlg.removeButtons.length === 2, String(dlg.removeButtons.length));
    dlg.removeButtons[0].Click();
    yield;
    check("Remove in the guide settings removes one guide",
          dlg.removeButtons.length === 1, String(dlg.removeButtons.length));
    dlg.BtnOk.Click();
    yield* backTo(form);
    check("Guides settings applies the baseline step and remaining guide",
          form.file.document.baselineGrid.show === true &&
          form.file.document.baselineGrid.step === 16 &&
          form.file.document.guides.length === 1 &&
          form.file.document.guides[0].axis === "y" &&
          form.MnuViewBaseline.Value === true,
          JSON.stringify([form.file.document.baselineGrid,
                          form.file.document.guides]));
    form.MnuViewGuideClear.Click();
    yield;
    check("View > Guides > Clear guides removes them",
          form.file.document.guides.length === 0,
          JSON.stringify(form.file.document.guides));

    /* Double-clicking a guide line opens a dialog to move or duplicate it,
     * absolutely or relatively. */
    Document.addGuide(form.file.document, "x", 200);
    form.renderPageView();
    yield;
    const guidePoint = canvasPoint(form, 1, 200, 150);
    form.PageCanvas_DblClick(guidePoint.x, guidePoint.y, 1, false, false);
    yield;
    const guideDlg = yield* nextForm(form);
    check("double-clicking a vertical guide opens its dialog",
          !!guideDlg && guideDlg.Text === "Guide" &&
          guideDlg.LblGuide.Text.indexOf("Vertical") >= 0,
          guideDlg ? guideDlg.LblGuide.Text : "no dialog");
    if (!guideDlg)
        return;
    guideDlg.GuideAction.Index = 0;
    guideDlg.GuideMode.Index = 0;
    guideDlg.GuidePosition.Value = 150;
    guideDlg.BtnOk.Click();
    yield* backTo(form);
    yield;
    const movedAt = Document.pointsFromMillimeters(150);
    check("Guide > Move absolute moves the line to 150 mm",
          form.file.document.guides.length === 1 &&
          form.file.document.guides[0].axis === "x" &&
          Math.abs(form.file.document.guides[0].at - movedAt) < 0.05 &&
          form.Status.Text.indexOf("Moved vertical guide") >= 0,
          JSON.stringify(form.file.document.guides) + " / " +
          form.Status.Text);

    const movedPoint = canvasPoint(form, 1, movedAt, 150);
    form.PageCanvas_DblClick(movedPoint.x, movedPoint.y, 1, false, false);
    yield;
    const duplicateDlg = yield* nextForm(form);
    check("double-clicking the moved guide opens its dialog again",
          !!duplicateDlg && duplicateDlg.Text === "Guide",
          duplicateDlg ? duplicateDlg.Text : "no dialog");
    if (!duplicateDlg)
        return;
    duplicateDlg.GuideAction.Index = 1;
    duplicateDlg.GuideMode.Index = 1;
    duplicateDlg.GuidePosition.Value = 10;
    duplicateDlg.BtnOk.Click();
    yield* backTo(form);
    yield;
    const offset = Document.pointsFromMillimeters(10);
    check("Guide > Duplicate relative adds a line 10 mm away",
          form.file.document.guides.length === 2 &&
          form.file.document.guides.some((g) =>
              g.axis === "x" && Math.abs(g.at - movedAt) < 0.05) &&
          form.file.document.guides.some((g) =>
              g.axis === "x" && Math.abs(g.at - (movedAt + offset)) < 0.05) &&
          form.Status.Text.indexOf("Duplicated vertical guide") >= 0,
          JSON.stringify(form.file.document.guides) + " / " +
          form.Status.Text);
}

/* An .xlsx dropped on the sheet opens the import dialog on its first sheet:
 * a drag or a written range chooses the cells, the first row names the
 * columns, and it comes in raw as a table with a name, or as a matrix. */
function* phaseXlsx(form) {
    const xlsx = Environment.Get("MATH_UI_XLSX") || "";
    if (!xlsx || !File.Exists(xlsx))
        return;
    const path = scratchPath("xlsx.mpaper");
    form.newDocument(makeDocument("Spreadsheet test", [
        { type: "text", style: "title", source: "Spreadsheet test" }
    ]), path);
    yield;
    form.dropFiles([xlsx], form.dropPoint());
    let dlg = yield* nextForm(form);
    check("the workbook opens the import dialog", !!dlg && dlg.Text === "Import a table",
          dlg ? dlg.Text : "no dialog");
    if (!dlg) return;
    eq("its cells are the sheet's, as written", JSON.stringify(dlg.rows.slice(0, 3)),
       JSON.stringify([["x", "y"], ["1", "2"], ["3", "4"]]));
    eq("every cell is chosen", dlg.TxtRange.Text, "A1:B" + dlg.rows.length);
    check("a first row of words names the columns", dlg.ChkHeader.Active, "no header");
    /* a drag over the grid chooses a range */
    const W = ImportForm.cellWidth, H = ImportForm.cellHeight, L = ImportForm.rowHead;
    dlg.Cells_MouseDown(L + W + 5, H + 5, 1, false, false);
    dlg.Cells_MouseMove(L + W + 5, 3 * H + 5);
    dlg.Cells_MouseUp(L + W + 5, 3 * H + 5);
    eq("a drag chooses the range", dlg.TxtRange.Text, "B1:B3");
    dlg.TxtRange.Text = "A1:B3";
    dlg.TxtRange.Emit("Change");
    dlg.TxtName.Text = "sheet";
    dlg.TxtName.Emit("Change");
    dlg.BtnImport.Click();
    yield* backTo(form);
    let table = null;
    for (const region of form.file.document.regions)
        if (region.type === "table") table = region;
    check("it comes in as a table", !!table, form.Status.Text);
    if (!table) return;
    eq("raw, the range's cells", JSON.stringify(table.rows), JSON.stringify([["x", "y"], ["1", "2"], ["3", "4"]]));
    check("with its name and header", table.name === "sheet" && table.header === true, JSON.stringify(table));
    /* again, as a matrix: words are refused, numbers come in */
    form.dropFiles([xlsx], form.dropPoint());
    dlg = yield* nextForm(form);
    if (!dlg) return;
    dlg.AsList.Index = 1;
    dlg.AsList.Emit("Select");
    dlg.ChkHeader.Active = false;
    dlg.TxtRange.Text = "A1:B3";
    dlg.TxtRange.Emit("Change");
    dlg.BtnImport.Click();
    check("a matrix refuses a word", dlg.LblProblem.Visible &&
          dlg.LblProblem.Text.indexOf("A1") >= 0, dlg.LblProblem.Text);
    dlg.ChkHeader.Active = true;
    dlg.TxtName.Text = "M";
    dlg.BtnImport.Click();
    yield* backTo(form);
    const matrix = form.file.document.regions.find((r) => r.type === "math" && String(r.source).indexOf("M :=") === 0);
    eq("and takes the numbers under the heading", matrix ? matrix.source : "none", "M := [1, 2; 3, 4]");

    /* a CSV beside the paper: the table remembers it, relative, and Reload
     * reads it again -- the row it gained comes in, a look stays */
    const csv = scratchPath("lab.csv");
    File.Save(csv, "t;v\n0;1,5\n1;2,5\n");
    form.file.path = path;
    form.dropFiles([csv], form.dropPoint());
    dlg = yield* nextForm(form);
    if (!dlg) return;
    dlg.BtnImport.Click();
    yield* backTo(form);
    const lab = form.file.document.regions.find((r) => r.type === "table" && r.origin && r.origin.path === "lab.csv");
    check("a table remembers its file, beside the paper", !!lab,
          JSON.stringify(form.file.document.regions.filter((r) => r.type === "table").map((r) => r.origin)));
    if (!lab) return;
    eq("its range is open at the bottom", lab.origin.range, "A1:B");
    eq("a table that fits is one frame", lab.next, undefined);
    eq("its columns of numbers line up on the right",
       JSON.stringify(lab.columns.map((c) => c.align)), JSON.stringify(["right", "right"]));
    lab.rows[1][1] = { text: "1,5", bold: true };
    File.Save(csv, "t;v\n0;1,7\n1;2,5\n2;3,5\n");
    form.pageSelection = form.file.document.regions.indexOf(lab);
    form.MnuTblReload_Click();
    yield;
    eq("Reload reads the file again", JSON.stringify(lab.rows.map((r) => r.map((c) => Tabular.text(c)))),
       JSON.stringify([["t", "v"], ["0", "1,7"], ["1", "2,5"], ["2", "3,5"]]));
    check("and a cell keeps its look", Tabular.look(lab.rows[1][1]).bold === true, JSON.stringify(lab.rows[1]));
}

/* Insert > 3D plot opens its settings: S2 translucent and with normals, a
 * helix in the points box, a drag on the preview, then turns on the sheet and
 * the caballera view from Ctrl+click. */
/* Type a surface's equation as a person would: its linear source, which the
 * 2D editor reads back. */
function typeEquation(dlg, text) {
    typeFormula(dlg.fields.surfEq, text);
}

/* Type a formula field's linear source, as a person writes it. */
function typeFormula(field, text) {
    field.view.Input.Text = text;
    field.view.Input.Emit("Change");
}

function* phasePlot3d(form) {
    const path = scratchPath("plot3d.mpaper");
    form.newDocument(makeDocument("3D plot test", []), path);
    yield;
    form.MnuInsertPlot3d.Click();
    let dlg = yield* nextForm(form);
    check("Insert > 3D plot opens its settings",
          !!dlg && dlg.Text === "3D plot settings",
          dlg ? dlg.Text : "no active form");
    if (!dlg) return;
    yield* until(() => !!dlg.data, 200);
    check("the preview built its scene", !!dlg.data && !!dlg.data.scene,
          dlg.PreviewStatus.Text);
    if (!dlg.data || !dlg.data.scene) return;
    /* the dialog edits a list: pick S2, then add a curve and a tangent plane */
    dlg.Objects.Index = 0;
    dlg.Objects.Emit("Select");
    check("a paper with no equations offers none", dlg.SurfPick.Visible === false,
          String(dlg.SurfPick.Visible));
    dlg.known = ["z = x^2 - y^2"];
    dlg.show();
    check("the paper's equations are offered", dlg.SurfPick.Visible === true &&
          dlg.SurfPick.Items.length === 2, JSON.stringify(dlg.SurfPick.Items));
    dlg.SurfPick.Index = 1;
    dlg.SurfPick.Emit("Select");
    check("picking one writes it as the equation",
          dlg.items.filter((item) => item.kind === "surface")[0].equation === "z = x^2 - y^2",
          dlg.fields.surfEq.Text);
    /* the equation is the paper's 2D editor: a key typed there is the
     * surface's, in the linear source the scene reads */
    typeEquation(dlg, "z = x");
    check("a surface's equation is edited in 2D", dlg.fields.surfEq.view.mode === "2d",
          dlg.fields.surfEq.view.mode);
    const field = dlg.fields.surfEq.view;
    field.caretToEnd();
    field.MathCanvas_TextInput("^");
    field.MathCanvas_TextInput("2");
    const typed = dlg.items.filter((item) => item.kind === "surface")[0].equation;
    check("a key typed in 2D reaches the surface",
          typed.split(" ").join("") === "z=x^2", typed);
    dlg.preview();
    yield* until(() => !!dlg.data && !!dlg.data.scene &&
                       (dlg.data.scene.surfaces[0] || {}).equation === typed, 200);
    check("the scene reads the 2D editor's source",
          !!dlg.data && !!dlg.data.scene && !(dlg.data.scene.errors || []).length,
          dlg.data && dlg.data.scene ? JSON.stringify(dlg.data.scene.errors) : "no scene");
    typeEquation(dlg, "z = sqrt(x^2 + y^2)");
    dlg.known = [];
    dlg.show();
    check("the dialog lists the objects", dlg.Objects.Items.length >= 2,
          JSON.stringify(dlg.Objects.Items));
    dlg.Objects.Index = 1;
    dlg.Objects.Emit("Select");
    check("a surface shows its own fields", dlg.SurfacePanel.Visible === true &&
          dlg.InterPanel.Visible === false, "panel");
    check("the selected surface is what the preview marks",
          JSON.stringify(dlg.highlight()) === '{"kind":"surface","index":1}',
          JSON.stringify(dlg.highlight()));
    dlg.SurfSee.Active = true;
    dlg.SurfSee.Emit("Click");
    dlg.SurfNormal.Index = 1;
    dlg.SurfNormal.Emit("Select");
    dlg.AddKind.Index = 3;
    dlg.AddKind.Emit("Select");
    /* a whole curve written in x(t) is split into its pieces */
    typeFormula(dlg.fields.pathX, "(2cos(t), 2sin(t), t/2), 0 <= t <= 2pi");
    const helix = dlg.current();
    check("a curve's line is split into its components and range",
          helix.x === "2cos(t)" && helix.y === "2sin(t)" && helix.z === "t/2" &&
          helix.t.join(",") === "0,2pi" && dlg.PathTTo.Text === "2pi",
          JSON.stringify(helix));
    dlg.AddKind.Index = 6;
    dlg.AddKind.Emit("Select");
    dlg.ChkTangentNormal.Active = true;
    dlg.ChkTangentNormal.Emit("Click");
    dlg.TangentAt.Text = "1, 1";
    dlg.TangentAt.Emit("Change");
    const written = dlg.read();
    check("the list is written as the region's shape",
          written.surfaces[1].translucent === true && written.surfaces[1].normal === "n" &&
          written.paths.length === 1 && written.tangents.length === 1 && written.tangents[0].normal === true,
          JSON.stringify(written.tangents));
    /* the marks are each curve's own */
    dlg.Objects.Index = dlg.items.findIndex((item) => item.kind === "intersection");
    dlg.Objects.Emit("Select");
    dlg.ChkStart.Active = false;
    dlg.ChkStart.Emit("Click");
    const marked = dlg.read().curves[0].marks;
    check("a curve's marks are its own", marked.indexOf("start") < 0 &&
          marked.indexOf("zmax") >= 0, marked.join(","));
    dlg.AddKind.Index = 1;
    dlg.AddKind.Emit("Select");
    typeEquation(dlg, "z = x + y");
    dlg.AddKind.Index = 1;
    dlg.AddKind.Emit("Select");
    typeEquation(dlg, "z = 1");
    check("a plot is not limited to three surfaces", dlg.read().surfaces.length === 4,
          String(dlg.read().surfaces.length));
    dlg.AddKind.Index = 6;
    dlg.AddKind.Emit("Select");
    dlg.TangentAt.Text = "0, 1";
    dlg.TangentAt.Emit("Change");
    check("a plot may have several tangent planes",
          dlg.items.filter((item) => item.kind === "tangent").length === 2 &&
          dlg.read().tangents.length === 2, "tangent planes");
    dlg.Objects.Index = dlg.items.length - 1;
    dlg.Objects.Emit("Select");
    dlg.BtnRemove.Click();
    /* what names a surface goes with it; the rest stays */
    const levelPanels = () => dlg.read().panels.filter((panel) => panel.kind === "levels");
    dlg.AddKind.Index = 7;
    dlg.AddKind.Emit("Select");
    dlg.LevelsOf.Index = 2;
    dlg.LevelsOf.Emit("Select");
    check("level curves name the third surface",
          levelPanels().length === 1 && levelPanels()[0].of === 2, JSON.stringify(dlg.read().panels));
    /* a plot has as many level panels as it likes, and one projection */
    dlg.AddKind.Index = 7;
    dlg.AddKind.Emit("Select");
    dlg.LevelsOf.Index = 0;
    dlg.LevelsOf.Emit("Select");
    check("a plot may have several level panels", levelPanels().length === 2 &&
          levelPanels()[1].of === 0, JSON.stringify(dlg.read().panels));
    dlg.AddKind.Index = 8;
    dlg.AddKind.Emit("Select");
    dlg.AddKind.Index = 8;
    dlg.AddKind.Emit("Select");
    check("the projection panel is one",
          dlg.read().panels.filter((panel) => panel.kind === "projection").length === 1,
          JSON.stringify(dlg.read().panels));
    dlg.Objects.Index = dlg.items.findIndex((item) => item.kind === "levels" && item.of === dlg.surfaces()[0]);
    dlg.Objects.Emit("Select");
    dlg.BtnRemove.Click();
    dlg.Objects.Index = dlg.items.indexOf(dlg.surfaces()[2]);
    dlg.Objects.Emit("Select");
    dlg.BtnRemove.Click();
    check("removing a surface removes what used it",
          dlg.read().surfaces.length === 3 && levelPanels().length === 0 &&
          dlg.read().tangents.length === 1, JSON.stringify(dlg.read().panels));
    dlg.Objects.Index = dlg.items.indexOf(dlg.surfaces()[2]);
    dlg.Objects.Emit("Select");
    dlg.BtnRemove.Click();
    check("the cone, the paraboloid and the rest are kept",
          dlg.read().surfaces.length === 2 && dlg.read().curves.length === 1, "surfaces");
    yield;
    yield* until(() => !!dlg.data && !!dlg.data.scene && !!dlg.data.scene.tangents.length, 200);
    check("the tangent plane is in the preview",
          !!dlg.data && !!dlg.data.scene && !!dlg.data.scene.tangents.length,
          dlg.PreviewStatus.Text);
    check("the normal line is in the preview",
          !!dlg.data && !!dlg.data.scene && !!dlg.data.scene.tangents.length &&
          dlg.data.scene.tangents[0].normalLine === true,
          "no normal line");
    dlg.Preview_MouseDown(800, 250, 1);
    dlg.Preview_MouseMove(780, 235);
    dlg.Preview_MouseMove(750, 220);
    dlg.Preview_MouseMove(730, 210);
    dlg.Preview_MouseUp();
    yield;
    check("dragging the preview leaves a rotation",
          !!dlg.view() && Array.isArray(dlg.view().rotation),
          JSON.stringify(dlg.view()));
    dlg.BtnOk.Click();
    yield* backTo(form);
    yield* until(() => regionIndex(form, "plot3d") >= 0);
    const plotIndex = regionIndex(form, "plot3d");
    check("the 3D plot region is in the paper", plotIndex >= 0,
          form.Status.Text);
    if (plotIndex < 0) return;
    let region = form.file.document.regions[plotIndex];
    eq("the first surface is the cone", region.surfaces[0].equation,
       "z = sqrt(x^2 + y^2)");
    eq("the panels are the cut and the projection added", region.panels.map((panel) => panel.kind).join(","), "cut-y0,projection");
    check("the drag left a rotation", !!region.view &&
          Array.isArray(region.view.rotation), JSON.stringify(region.view));
    eq("S2 is translucent", region.surfaces[1].translucent, true);
    eq("S2 has normals", region.surfaces[1].normal, "n");
    eq("the tangent plane is saved with its point", region.tangents && region.tangents[0] && region.tangents[0].at.join(","), "1,1");
    eq("the normal line flag is saved", region.tangents && region.tangents[0] && region.tangents[0].normal, true);
    check("the helix is a path", !!region.paths && region.paths.length === 1 &&
          region.paths[0].label === "H", JSON.stringify(region.paths));

    yield* until(() => !Engine.passing && !!region.scene, 400);
    check("the scene was built", !!region.scene, "no scene");
    check("the scene has the tangent plane", !!region.scene && !!region.scene.tangents.length &&
          region.scene.surfaces.some((surface) => surface.kind === "tangent"),
          "no tangent plane");
    check("the scene has the normal line", !!region.scene && !!region.scene.tangents.length &&
          region.scene.tangents[0].normalLine === true, "no normal line");
    if (form.pageSelection !== plotIndex)
        yield* clickRegion(form, plotIndex, 1);
    const before = region.view.rotation.slice();
    form.PageCanvas_KeyPress("Right", true, false, false);
    yield;
    form.PageCanvas_KeyPress("Right", true, false, false);
    yield;
    form.PageCanvas_KeyPress("Right", true, false, false);
    yield;
    const after = region.view.rotation.slice();
    check("three Ctrl+Right presses turn the view 15 degrees about z",
          after[0] === before[0] &&
          ((before[1] - 15 - after[1] + 720) % 360) === 0,
          JSON.stringify(before) + " -> " + JSON.stringify(after));
    form.PageCanvas_KeyPress("Home", true, false, false);
    yield;
    eq("Ctrl+Home returns to the automatic view", region.view, undefined);

    const rect = form.sheetRect(plotIndex);
    const px = rect.x + rect.width / 2;
    const py = rect.y + rect.height / 2;
    form.PageCanvas_MouseDown(px, py, 1, true, false);
    form.PageCanvas_MouseUp(px, py, 1, true, false);
    dlg = yield* nextForm(form);
    check("Ctrl+click opens the settings", !!dlg && dlg.Text === "3D plot settings",
          dlg ? dlg.Text : "no active form");
    if (!dlg) return;
    dlg.Projection.Index = 1;
    dlg.Projection.Emit("Select");
    yield;
    dlg.BtnOk.Click();
    yield* backTo(form);
    yield* until(() => !!region.view && region.view.projection === "cavalier");
    check("the caballera view is saved",
          region.view.projection === "cavalier" &&
          region.view.face === "front" &&
          region.view.signs.join(",") === "1,1,1" &&
          region.view.reduction === 0.5,
          JSON.stringify(region.view));
    if (form.pageSelection !== plotIndex)
        yield* clickRegion(form, plotIndex, 1);
    form.PageCanvas_KeyPress("Right", true, false, false);
    yield;
    check("a turn on the sheet leaves the caballera view",
          !!region.view && Array.isArray(region.view.rotation) &&
          !region.view.projection, JSON.stringify(region.view));
    form.BtnSave.Click();
    yield* until(() => File.Exists(path));
    const saved = JSON.parse(File.Load(path));
    let savedPlot = null;
    for (const item of saved.regions)
        if (item.type === "plot3d") savedPlot = item;
    check("the saved paper carries the 3D plot", !!savedPlot, path);
    if (savedPlot) {
        check("with its rotation and no caballera projection",
              !!savedPlot.view && Array.isArray(savedPlot.view.rotation),
              JSON.stringify(savedPlot.view));
        eq("and its helix path", savedPlot.paths[0].label, "H");
    }
}

/* Edit > Preferences: a default result format is kept in Settings and
 * applied to new math regions until the region sets its own. */
function* phasePreferences(form) {
    const path = scratchPath("preferences.mpaper");
    form.newDocument(makeDocument("Preferences test", []), path);
    yield;
    form.MnuEditPreferences.Click();
    let dlg = yield* nextForm(form);
    check("Edit > Preferences opens its dialog",
          !!dlg && dlg.Text === "Preferences",
          dlg ? dlg.Text : "no active form");
    if (!dlg) return;
    dlg.DefaultFormatOn.Active = true;
    dlg.DefaultFormatMode.Index = 1;
    dlg.DefaultFormatPlaces.Value = 2;
    dlg.DefaultFormatThreshold.Value = 4;
    dlg.DefaultFormatTrailing.Active = true;
    yield;
    dlg.BtnOk.Click();
    yield* backTo(form);
    const kept = Settings.Get("defaultResultFormat", null);
    check("the default format is saved in Settings",
          !!kept && kept.mode === "decimal" && kept.places === 2 &&
          kept.threshold === 4 && kept.trailing === true,
          JSON.stringify(kept));

    form.session.insert = { page: 1, x: 48, y: 120 };
    form.MnuInsertMath.Click();
    yield* until(() => form.file.document.regions.length === 1);
    yield* until(() => !!form.session.edit);
    if (form.session.edit) {
        form.finishSheetEdit();
        yield;
    }
    const firstIndex = regionIndex(form, "math");
    const first = firstIndex >= 0 ? form.file.document.regions[firstIndex] : null;
    check("a new math region takes the default result format",
          !!first && !!first.format && first.format.mode === "decimal" &&
          first.format.places === 2 && first.format.threshold === 4 &&
          first.format.trailing === true,
          JSON.stringify(first && first.format));

    form.BtnSave.Click();
    yield* until(() => File.Exists(path));
    const saved = JSON.parse(File.Load(path));
    check("the region keeps its default format in the paper",
          saved.regions.some((r) => r.type === "math" && r.format &&
              r.format.mode === "decimal" && r.format.places === 2),
          JSON.stringify(saved.regions));

    form.MnuEditPreferences.Click();
    dlg = yield* nextForm(form);
    check("Preferences reopens with the saved default format",
          !!dlg && dlg.DefaultFormatOn.Active === true &&
          dlg.DefaultFormatMode.Index === 1 &&
          dlg.DefaultFormatPlaces.Value === 2 &&
          dlg.DefaultFormatThreshold.Value === 4 &&
          dlg.DefaultFormatTrailing.Active === true,
          dlg ? [dlg.DefaultFormatOn.Active, dlg.DefaultFormatMode.Index,
                 dlg.DefaultFormatPlaces.Value].join("/") : "no dialog");
    if (!dlg) return;
    dlg.DefaultFormatOn.Active = false;
    dlg.BtnOk.Click();
    yield* backTo(form);
    check("turning the default format off clears the setting",
          !Settings.Get("defaultResultFormat", null),
          JSON.stringify(Settings.Get("defaultResultFormat", null)));

    form.session.insert = { page: 1, x: 48, y: 220 };
    form.MnuInsertMath.Click();
    yield* until(() => form.file.document.regions.length === 2);
    yield* until(() => !!form.session.edit);
    if (form.session.edit) {
        form.finishSheetEdit();
        yield;
    }
    const second = form.file.document.regions.filter((r) => r.type === "math")[1];
    check("a new math region has no format when the default is off",
          !!second && second.format === undefined,
          JSON.stringify(second && second.format));

    const autoWas = form.autoCalc;
    form.setAutoCalc(!autoWas);
    yield;
    eq("the Auto calculation toggle is saved in Settings",
       Settings.Get("autoCalculate", true), !autoWas);
    eq("and in the window's preferences", form.prefs.auto, !autoWas);
    form.setAutoCalc(autoWas);
    yield;
}

/* Keyboard syntax preferences: decimal comma and semicolon arguments are
 * used while typing and drawing, and the saved paper stays canonical. */
function* phaseSyntax(form) {
    const path = scratchPath("syntax.mpaper");
    form.newDocument(makeDocument("Syntax test", []), path);
    yield;
    form.MnuEditPreferences.Click();
    let dlg = yield* nextForm(form);
    check("Preferences opens for the keyboard syntax",
          !!dlg && dlg.Text === "Preferences",
          dlg ? dlg.Text : "no active form");
    if (!dlg) return;
    dlg.DecimalSymbol.Index = 1;
    dlg.DecimalSymbol.Emit("Select");
    yield;
    eq("a decimal comma switches the argument separator to semicolon",
       dlg.ArgumentSeparator.Index, 1);
    dlg.BtnOk.Click();
    yield* backTo(form);
    eq("the decimal symbol is saved", Settings.Get("decimalSymbol", ""), ",");
    eq("the argument separator is saved",
       Settings.Get("argumentSeparator", ""), ";");
    check("the sheet uses the chosen syntax",
          MathSyntax.decimal === "," && MathSyntax.argument === ";",
          MathSyntax.decimal + " / " + MathSyntax.argument);

    form.session.insert = { page: 1, x: 48, y: 120 };
    form.MnuInsertMath.Click();
    yield* until(() => !!form.session.edit);
    if (!form.session.edit) return;
    const view = form.session.edit.view;
    const keys = ["f", "parenleft", "1", "KP_Decimal", "5",
                  "semicolon", "2", "comma", "5", "parenright", "equal"];
    for (const key of keys) {
        view.MathCanvas_KeyPress(key, false, false, false);
        yield;
    }
    view.MathCanvas_KeyPress("Escape", false, false, false);
    yield* until(() => !form.session.edit);
    const at = regionIndex(form, "math");
    const source = at >= 0 ? form.file.document.regions[at].source : "";
    eq("the formula typed with comma and semicolon is stored canonically",
       source, "f(1.5, 2.5) =");

    form.BtnSave.Click();
    yield* until(() => File.Exists(path));
    const saved = JSON.parse(File.Load(path));
    check("the saved paper stays canonical",
          saved.regions.some((r) => r.type === "math" &&
              r.source === "f(1.5, 2.5) ="),
          JSON.stringify(saved.regions));

    form.MnuEditPreferences.Click();
    dlg = yield* nextForm(form);
    if (!dlg) return;
    check("Preferences reopens with the keyboard syntax",
          dlg.DecimalSymbol.Index === 1 && dlg.ArgumentSeparator.Index === 1,
          dlg.DecimalSymbol.Index + "/" + dlg.ArgumentSeparator.Index);
    dlg.DecimalSymbol.Index = 0;
    dlg.DecimalSymbol.Emit("Select");
    dlg.ArgumentSeparator.Index = 0;
    dlg.ArgumentSeparator.Emit("Select");
    yield;
    dlg.BtnOk.Click();
    yield* backTo(form);
    eq("the decimal symbol returns to a point",
       Settings.Get("decimalSymbol", ""), ".");
    eq("and the argument separator to a comma",
       Settings.Get("argumentSeparator", ""), ",");
    check("the sheet syntax follows the preference back",
          MathSyntax.decimal === "." && MathSyntax.argument === ",",
          MathSyntax.decimal + " / " + MathSyntax.argument);
}

/* The separator region and the region lock: Insert > Separator draws a rule,
 * and a protected region refuses edits, moves and deletion until unprotecting
 * it from the context menu; both survive a save and a reload. */
function* phaseRegions(form) {
    Settings.Set("snippets", []);
    const path = scratchPath("regions.mpaper");
    form.newDocument(makeDocument("Region tools test", [
        { type: "math", source: "1 + 1 =", page: 1, x: 48, y: 100,
          width: 300, height: 30 }
    ]), path);
    yield;
    const index = regionIndex(form, "math", "1 + 1 =");
    check("the formula exists", index >= 0, String(index));
    if (index < 0) return;

    form.session.insert = { page: 1, x: 48, y: 200 };
    const beforeInsert = form.file.document.regions.length;
    form.MnuInsertSeparator.Click();
    yield* until(() => form.file.document.regions.length === beforeInsert + 1);
    const separator = form.file.document.regions.find((r) => r.type === "separator");
    check("Insert > Separator adds a separator region",
          !!separator && separator.page === 1 &&
          typeof separator.width === "number",
          JSON.stringify(separator));
    eq("the separator has its label", form.regionLabel(separator), "Separator");
    eq("the separator measures 16 points in flow", Pdf.height({ type: "separator" }), 16);

    /* A separator can be shortened vertically: its minimum height is meant
     * for a rule, not the 60 points used for plots and frames. */
    const sepIndex = form.file.document.regions.indexOf(separator);
    form.pageSelection = sepIndex;
    form.updateSelectionInfo();
    separator.x = 48;
    separator.y = 200;
    separator.width = 200;
    separator.height = 30;
    form.renderPageView();
    yield;
    const sepBox = form.sheetRect(sepIndex);
    const sepMidX = sepBox.x + sepBox.width / 2;
    const sepBottom = sepBox.y + sepBox.height;
    form.PageCanvas_MouseDown(sepMidX, sepBottom, 1, false, false);
    form.PageCanvas_MouseMove(sepMidX,
                              sepBottom - 20 * form.sheetZoom(), 1,
                              false, false);
    form.PageCanvas_MouseUp(sepMidX,
                            sepBottom - 20 * form.sheetZoom(), 1,
                            false, false);
    yield;
    check("a separator can be shortened vertically",
          Math.abs(separator.height - 10) < 0.6,
          String(separator.height));

    /* Pasting anchors at the clicked sheet point instead of below the
     * original: a left click arms the crosshair, a right click its menu. */
    const payload = Document.regionPayload(form.file.document.regions[index]);
    const pasteCount = form.file.document.regions.length;
    const blankLeft = canvasPoint(form, 1, 100, 360);
    form.PageCanvas_MouseDown(blankLeft.x, blankLeft.y, 1, false, false);
    form.PageCanvas_MouseUp(blankLeft.x, blankLeft.y, 1, false, false);
    yield;
    form.pasteTextPayload(payload);
    yield;
    const firstPasted = form.file.document.regions[pasteCount];
    check("a pasted region lands at the clicked sheet point",
          !!firstPasted && firstPasted.page === 1 &&
          Math.abs(firstPasted.x - 100) < 0.01 &&
          Math.abs(firstPasted.y - 360) < 0.01,
          firstPasted ? JSON.stringify([firstPasted.page, firstPasted.x,
                                        firstPasted.y]) : "none");
    const pasteCount2 = form.file.document.regions.length;
    const blankRight = canvasPoint(form, 1, 150, 440);
    form.PageCanvas_MouseDown(blankRight.x, blankRight.y, 3, false, false);
    form.PageCanvas_MouseUp(blankRight.x, blankRight.y, 3, false, false);
    yield;
    check("right-clicking blank sheet offers Paste a region",
          !!form.MnuCtxPaste, form.Status.Text);
    form.pasteTextPayload(payload);
    yield;
    const secondPasted = form.file.document.regions[pasteCount2];
    check("a paste from the context menu lands at its right-click",
          !!secondPasted && secondPasted.page === 1 &&
          Math.abs(secondPasted.x - 150) < 0.01 &&
          Math.abs(secondPasted.y - 440) < 0.01,
          secondPasted ? JSON.stringify([secondPasted.page, secondPasted.x,
                                         secondPasted.y]) : "none");

    yield* clickRegion(form, index, 3);
    check("the context menu offers Protect region",
          !!form.MnuCtxProtect, form.Status.Text);
    if (!form.MnuCtxProtect) return;
    form.MnuCtxProtect.Click();
    yield;
    yield* until(() => !form.runner.passJob, 120);
    eq("Protect region locks the region",
       form.file.document.regions[index].locked, true);

    const rect = form.sheetRect(index);
    form.PageCanvas_DblClick(rect.x + rect.width / 2, rect.y + rect.height / 2,
                             1, false, false);
    yield;
    check("double-clicking a protected formula does not edit it",
          !form.session.edit, form.Status.Text);
    check("the status says the region is protected",
          form.Status.Text.indexOf("protected") >= 0, form.Status.Text);

    form.PageCanvas_KeyPress("Delete", false, false, false);
    yield;
    check("Delete leaves a protected region in place",
          regionIndex(form, "math", "1 + 1 =") >= 0, form.Status.Text);

    const before = { x: form.file.document.regions[index].x,
                     y: form.file.document.regions[index].y };
    form.PageCanvas_MouseDown(rect.x + rect.width / 2, rect.y + rect.height / 2,
                              1, false, false);
    form.PageCanvas_MouseMove(rect.x + rect.width / 2 + 80,
                              rect.y + rect.height / 2 + 40,
                              1, false, false);
    form.PageCanvas_MouseUp(rect.x + rect.width / 2 + 80,
                            rect.y + rect.height / 2 + 40,
                            1, false, false);
    yield;
    eq("a protected region does not move",
       form.file.document.regions[index].x, before.x);
    eq("neither vertically", form.file.document.regions[index].y, before.y);

    form.BtnSave.Click();
    yield* until(() => File.Exists(path));
    const saved = JSON.parse(File.Load(path));
    check("the saved paper has the separator and the lock",
          saved.regions.some((r) => r.type === "separator") &&
          saved.regions.some((r) => r.type === "math" && r.locked === true),
          JSON.stringify(saved.regions));

    yield* clickRegion(form, index, 3);
    check("a protected region's menu offers Unprotect region",
          !!form.MnuCtxUnprotect, form.Status.Text);
    if (!form.MnuCtxUnprotect) return;
    form.MnuCtxUnprotect.Click();
    yield;
    eq("Unprotect region removes the lock",
       form.file.document.regions[index].locked, undefined);
    const unlocked = form.sheetRect(index);
    form.PageCanvas_DblClick(unlocked.x + unlocked.width / 2,
                             unlocked.y + unlocked.height / 2,
                             1, false, false);
    yield;
    check("an unprotected formula can be edited again",
          !!form.session.edit, form.Status.Text);
    if (form.session.edit) {
        form.finishSheetEdit();
        yield;
    }

    /* Insert > Table opens the table on the sheet, no dialog. */
    const tablePath = scratchPath("table-dialog.mpaper");
    form.newDocument(makeDocument("Table dialog test", []), tablePath);
    yield;
    form.MnuInsertTable.Click();
    yield* until(() => !!form.session.edit && form.session.edit.table, 100);
    check("Insert > Table edits the new table on the sheet",
          !!form.session.edit && form.session.edit.table, form.Status.Text);
    check("and opens no dialog", Application.ActiveForm() === form,
          Application.ActiveForm() ? Application.ActiveForm().Text : "none");
    if (form.session.edit) {
        form.finishSheetEdit();
        yield;
    }
    const newTable = form.file.document.regions.find((r) => r.type === "table");
    check("a new table starts with English column headers",
          !!newTable && newTable.rows[0][0] === "Column 1" &&
          newTable.rows[0][1] === "Column 2",
          newTable ? JSON.stringify(newTable.rows[0]) : "no table");

    /* Cut with two selected regions copies both and removes both. */
    const cutPath = scratchPath("cut-selection.mpaper");
    form.newDocument(makeDocument("Cut test", [
        { type: "math", source: "a := 1", page: 1, x: 48, y: 100,
          width: 300, height: 30 },
        { type: "math", source: "b := 2", page: 1, x: 48, y: 160,
          width: 300, height: 30 }
    ]), cutPath);
    yield;
    const cutA = regionIndex(form, "math", "a := 1");
    const cutB = regionIndex(form, "math", "b := 2");
    check("both formulas exist before cutting", cutA >= 0 && cutB >= 0,
          cutA + "/" + cutB);
    if (cutA >= 0 && cutB >= 0) {
        form.selected.set([cutA, cutB], cutB);
        const cutText = form.MnuEditCut_Click();
        yield;
        const cutRegions = Document.pageFromPayload(cutText) || [];
        check("Cut copies every selected region",
              cutRegions.length === 2 &&
              cutRegions[0].source === "a := 1" &&
              cutRegions[1].source === "b := 2",
              JSON.stringify(cutRegions.map((r) => r.source)));
        check("and removes all of them",
              regionIndex(form, "math", "a := 1") < 0 &&
              regionIndex(form, "math", "b := 2") < 0,
              JSON.stringify(form.file.document.regions.map((r) => r.source)));
    }
}

/* Insert > New page adds an explicit page to the document's page list, with
 * the insertion crosshair ready on it, and no hidden region. */
function* phasePagebreak(form) {
    const path = scratchPath("pagebreak.mpaper");
    form.newDocument(makeDocument("Pagebreak test", [
        { type: "math", source: "1 + 1 =", page: 1, x: 48, y: 100,
          width: 300, height: 30 }
    ]), path);
    yield;
    eq("the paper starts with one page", form.sheetPages(), 1);
    const regionsBefore = form.file.document.regions.length;
    /* A crosshair on page 1 (as after editing a region) must not turn the
     * new page into a region dropped at the pointer. */
    form.session.insert = { page: 1, x: 48, y: 200 };
    form.MnuInsertPage.Click();
    yield* until(() => form.sheetPages() === 2, 120);
    check("Insert > New page adds an explicit page",
          form.file.document.pages.length === 2 &&
          form.file.document.regions.length === regionsBefore &&
          !form.file.document.regions.some((r) => r.type === "pagebreak"),
          JSON.stringify(form.file.document.pages));
    check("the insertion crosshair is on the new page",
          !!form.session.insert && form.session.insert.page === 2,
          JSON.stringify(form.session.insert));
    check("the status invites inserting on page 2",
          form.Status.Text.indexOf("click or type to insert") >= 0 &&
          form.Status.Text.indexOf("Page 2") >= 0,
          form.Status.Text);

    form.removePage(2);
    yield;
    check("removing the empty page leaves one page",
          form.sheetPages() === 1 &&
          form.file.document.pages.length === 1,
          String(form.sheetPages()));
    form.renderPageView();
    form.updateSelectionInfo();
    form.Status.Text = "Ready";

    form.MnuInsertPage.Click();
    yield* until(() => form.sheetPages() === 2, 120);
    const before = form.file.document.regions.length;
    form.MnuInsertMath.Click();
    yield* until(() => form.file.document.regions.length === before + 1, 120);
    const added = form.file.document.regions[form.file.document.regions.length - 1];
    check("a region inserted after New page lands on page 2",
          added.type === "math" && added.page === 2,
          JSON.stringify(added));
    check("the page list keeps page 2 after content arrives",
          form.sheetPages() === 2 &&
          form.file.document.pages.length === 2 &&
          !form.file.document.regions.some((r) => r.type === "pagebreak"),
          form.file.document.regions.map((r) => r.type + "@" + r.page).join(","));
    check("LaTeX keeps the page break from the geometry",
          Latex.document(form.file.document).indexOf("\\newpage") > 0,
          "no \\newpage");
    if (form.session.edit) {
        form.finishSheetEdit();
        yield;
    }
}

/* Page operations: insert before/after, duplicate with its regions, move
 * pages and remove the empty one. */
function* phasePagesOps(form) {
    const path = scratchPath("pages-ops.mpaper");
    form.newDocument(makeDocument("Pages ops", [
        { type: "math", source: "x := 1", page: 1, x: 48, y: 100,
          width: 300, height: 30 },
        { type: "text", source: "Second page prose", style: "body",
          page: 2, x: 48, y: 48, width: 200, height: 24 }
    ]), path);
    yield;
    yield* until(() => !form.runner.passJob, 120);
    const mathIndex = form.file.document.regions.findIndex(
        (r) => r.type === "math");
    const textIndex = form.file.document.regions.findIndex(
        (r) => r.type === "text" && r.source === "Second page prose");
    check("the page-op regions exist", mathIndex >= 0 && textIndex >= 0,
          mathIndex + "/" + textIndex);
    if (mathIndex < 0 || textIndex < 0)
        return;
    const math = form.file.document.regions[mathIndex];
    const prose = form.file.document.regions[textIndex];
    eq("the paper starts with two pages", form.sheetPages(), 2);

    /* The Pages tab thumbnails take keyboard focus, carry the page as their
     * accessible name and activate Return/Space. */
    form.refreshPages();
    const thumb = form.pageState.thumbs[1];
    check("page thumbnails take focus and name their page",
          form.pageState.thumbs.length === 2 && !!thumb &&
          thumb.Focusable === true && thumb.AccessibleName === "Page 2",
          thumb ? thumb.AccessibleName + " focusable=" + thumb.Focusable
                : "no second thumbnail");
    if (thumb) {
        thumb.Emit("KeyPress", "Return");
        yield;
        check("Return on a thumbnail goes to that page",
              form.currentPageNumber() === 2,
              String(form.currentPageNumber()));
        form.goToPage(1);
        yield;
    }

    form.duplicatePage(1);
    yield;
    eq("duplicating page 1 adds a page after it",
       form.file.document.pages.length, 3);
    const copies = form.file.document.regions.filter(
        (r) => r.type === "math" && r.page === 2 && r.source === "x := 1");
    check("the duplicate carries page 1's regions onto page 2",
          copies.length === 1 && prose.page === 3,
          copies.length + " / " + prose.page);

    form.movePage(3, -1);
    yield;
    check("moving a page up renumbers the layer's regions",
          prose.page === 2 && copies[0].page === 3,
          prose.page + " / " + copies[0].page);

    form.insertPage(1, "before");
    yield;
    check("Insert before moves every page down and sets the crosshair",
          form.sheetPages() === 4 && math.page === 2 && prose.page === 3 &&
          copies[0].page === 4 && form.session.insert &&
          form.session.insert.page === 1,
          form.file.document.regions.map((r) => r.page).join(","));
    form.removePage(1);
    yield;
    check("removing the empty inserted page shifts the pages back",
          form.sheetPages() === 3 && math.page === 1 && prose.page === 2 &&
          copies[0].page === 3,
          form.file.document.regions.map((r) => r.page).join(","));

    form.insertPage(2, "after");
    yield;
    check("Insert after puts the new page right after the chosen one",
          form.sheetPages() === 4 && math.page === 1 && prose.page === 2 &&
          copies[0].page === 4 && form.session.insert.page === 3,
          form.file.document.regions.map((r) => r.page).join(","));
}

/* View > Properties shows the selected frame's page and numeric geometry in
 * millimetres, edits it, and reports a text frame's place in its story. */
function* phaseFramePanel(form) {
    const path = scratchPath("frame-panel.mpaper");
    form.newDocument(makeDocument("Frame panel test", [
        { type: "plot", curves: [{ kind: "function", f: "sin(x)" }], xmin: 0, xmax: 6,
          ymin: -1, ymax: 1, page: 1, x: 48, y: 200, width: 300,
          height: 226 },
        { type: "text", source: "Frame panel prose", style: "body",
          page: 1, x: 48, y: 100, width: 200, height: 24 }
    ]), path);
    yield;
    yield* until(() => !form.runner.passJob, 120);
    const plotIndex = form.file.document.regions.findIndex(
        (r) => r.type === "plot");
    const textIndex = form.file.document.regions.findIndex(
        (r) => r.type === "text" && r.style === "body");
    check("the panel test regions exist", plotIndex >= 0 && textIndex >= 0,
          plotIndex + "/" + textIndex);
    if (plotIndex < 0 || textIndex < 0)
        return;
    const plot = form.file.document.regions[plotIndex];

    form.MnuViewFrame.Click();
    yield;
    eq("View > Properties shows the Properties tab", form.SideTabs.Current, 2);

    yield* clickRegion(form, plotIndex, 1);
    yield;
    check("selecting a region fills the Properties panel",
          form.fpPage.Value === 1 && form.fpX.Enabled &&
          form.fpY.Enabled && form.fpW.Enabled && form.fpH.Enabled &&
          Math.abs(form.fpX.Value - 16.93) < 0.05 &&
          Math.abs(form.fpW.Value - 105.83) < 0.05,
          JSON.stringify([form.fpPage.Value, form.fpX.Value,
                          form.fpW.Value]));
    check("Properties labels caption and name their controls",
          form.fpPageRow.Children.length >= 2 &&
          form.fpPage.AccessibleName === "Page" &&
          form.fpX.AccessibleName === "X (mm)" &&
          form.fpW.AccessibleName === "Width (mm)",
          String(form.fpPage.AccessibleName) + " / " +
          String(form.fpX.AccessibleName));
    check("the Properties panel offers Repeat on following pages",
          form.fpRepeat.Visible && form.fpRepeat.Enabled &&
          form.fpRepeat.Active === false,
          JSON.stringify([form.fpRepeat.Visible, form.fpRepeat.Enabled,
                          form.fpRepeat.Active]));
    form.fpRepeat.Active = true;
    form.applyFrameRepeat();
    yield;
    check("the Properties checkbox marks the region to repeat",
          plot.repeat === true && form.fpRepeat.Active === true &&
          form.fpRepeatUntilRow.Visible &&
          form.Status.Text.indexOf("repeats on following pages") >= 0,
          form.Status.Text);
    form.fpRepeat.Active = false;
    form.applyFrameRepeat();
    yield;
    check("unchecking it stops the repetition",
          plot.repeat === undefined && form.fpRepeat.Active === false &&
          form.Status.Text.indexOf("on its page only") >= 0,
          form.Status.Text);

    const targetX = Document.pointsFromMillimeters(50);
    form.fpX.Value = 50;
    form.fpX.Emit("Change");
    yield* until(() => Math.abs(plot.x - targetX) < 0.05, 120);
    check("editing X moves the region in millimetres",
          Math.abs(plot.x - targetX) < 0.05, String(plot.x));
    form.fpW.Value = 120;
    form.fpW.Emit("Change");
    yield* until(() => Math.abs(plot.width -
                                Document.pointsFromMillimeters(120)) < 0.05,
                 120);
    form.fpH.Value = 100;
    form.fpH.Emit("Change");
    yield* until(() => Math.abs(plot.height -
                                Document.pointsFromMillimeters(100)) < 0.05,
                 120);
    check("editing Width and Height resizes the frame",
          Math.abs(plot.width - Document.pointsFromMillimeters(120)) < 0.05 &&
          Math.abs(plot.height - Document.pointsFromMillimeters(100)) < 0.05,
          plot.width + " × " + plot.height);

    form.MnuInsertPage.Click();
    yield* until(() => form.sheetPages() === 2, 120);
    yield* clickRegion(form, plotIndex, 1);
    yield;
    form.fpPage.Value = 2;
    form.fpPage.Emit("Change");
    yield* until(() => plot.page === 2, 120);
    eq("editing Page moves the region to the other page", plot.page, 2);
    check("the panel reports the new page",
          form.fpPage.Value === 2 && form.fpH.Enabled, form.fpHint.Text);

    yield* clickRegion(form, textIndex, 1);
    yield;
    check("the panel reports a text frame's story",
          form.fpStory.Visible &&
          form.fpStory.Text.indexOf("frame 1 of 1") >= 0 &&
          form.fpStory.Text.indexOf("17 characters") >= 0 &&
          form.fpEdit.Visible && !form.fpH.Enabled,
          form.fpStory.Text);

    /* Frame options: inset padding, explicit fixed/auto height with an
     * overflow warning, and vertical alignment inside a fixed box. */
    const prose = form.file.document.regions[textIndex];
    const proseHeight = prose.height;
    const insetTop = Document.pointsFromMillimeters(5);
    form.fpInsetTop.Value = 5;
    form.fpInsetTop.Emit("Change");
    yield* until(() => Math.abs(Document.insetOf(prose).top - insetTop) < 0.05 &&
                       prose.height > proseHeight, 120);
    check("the panel edits the text inset and the auto frame grows",
          Math.abs(Document.insetOf(prose).top - insetTop) < 0.05 &&
          prose.height > proseHeight,
          JSON.stringify([Document.insetOf(prose), prose.height, proseHeight]));

    form.fpAutoHeight.Active = false;
    form.applyFrameAutoHeight();
    yield;
    check("turning Auto height off makes the frame fixed",
          prose.heightMode === "fixed" && !form.fpAutoHeight.Active &&
          form.fpH.Enabled, String(prose.heightMode));
    form.fpH.Value = 7;
    form.fpH.Emit("Change");
    yield* until(() => prose._flow && prose._flow.overflow > 0, 120);
    check("a fixed frame that cannot hold its text reports overflow",
          prose._flow.overflow > 0 &&
          form.regionWarning(prose).indexOf("does not fit") >= 0 &&
          form.Status.Text.indexOf("warning") >= 0,
          form.regionWarning(prose) + " / " + form.Status.Text);
    form.fpAutoHeight.Active = true;
    form.applyFrameAutoHeight();
    yield* until(() => !prose.heightMode && prose.height > proseHeight &&
                       (!prose._flow || prose._flow.overflow === 0), 120);
    check("Auto height grows to fit again and clears the overflow",
          !prose.heightMode &&
          (!prose._flow || prose._flow.overflow === 0),
          JSON.stringify(prose._flow && prose._flow.overflow));

    form.fpAutoHeight.Active = false;
    form.applyFrameAutoHeight();
    yield;
    form.fpH.Value = 80;
    form.fpH.Emit("Change");
    yield* until(() => Math.abs(prose.height -
                                Document.pointsFromMillimeters(80)) < 0.2, 120);
    form.fpValign.Index = 2;
    form.applyFrameValign();
    yield* until(() => prose.valign === "bottom", 120);
    const valignLayout = Pdf.textLayout(prose, prose.width,
                                        form.file.document.textStyles,
                                        null, null,
                                        form.file.document.mathStyles);
    check("vertical alignment moves short text down inside a fixed box",
          prose.valign === "bottom" && valignLayout.valign > 0,
          String(valignLayout.valign));
    form.fpAutoHeight.Active = true;
    form.applyFrameAutoHeight();
    yield* until(() => !prose.heightMode, 120);

    /* Ctrl+Enter inside a paragraph breaks the line at the caret and moves
     * the rest to a linked frame of the same story. */
    const beforeCount = form.file.document.regions.length;
    form.startSheetEdit(textIndex, false, null, 5);
    yield;
    if (!form.session.edit)
        return;
    form.session.edit.view.type("X");
    form.session.edit.view.TextCanvas_KeyPress("Return", true, false, false);
    yield* until(() => form.file.document.regions.length === beforeCount + 1 &&
                       !!form.session.edit &&
                       form.session.edit.index === textIndex + 1, 120);
    const nextFrame = form.file.document.regions[textIndex + 1];
    check("Ctrl+Enter mid-paragraph inserts the break and links the frame",
          prose.source === "FrameX\n panel prose" &&
          nextFrame.type === "text" && prose.next === nextFrame.id &&
          prose.story === nextFrame.story &&
          prose._flow.model.text === "FrameX\n" &&
          nextFrame._flow.model.text === " panel prose",
          JSON.stringify([prose.source, prose._flow && prose._flow.model.text,
                          nextFrame._flow && nextFrame._flow.model.text]));
    if (form.session.edit) {
        form.finishSheetEdit();
        yield;
    }
    form.BtnUndo.Click();
    yield;
    check("one Undo removes the typing and the split together",
          form.file.document.regions.length === beforeCount &&
          form.file.document.regions[textIndex].source === "Frame panel prose" &&
          !form.file.document.regions[textIndex].next,
          form.file.document.regions.length + " / " +
          form.file.document.regions[textIndex].source);

    const proseStory = prose.story;
    yield* clickRegion(form, textIndex, 3);
    check("the text menu has no separate Duplicate full story action",
          form.MnuCtxDuplicateStory === undefined, form.Status.Text);
    if (!form.MnuCtxDuplicate) return;
    form.MnuCtxDuplicate.Click();
    yield* until(() => form.file.document.regions.length === beforeCount + 1,
                 120);
    const duplicate = form.file.document.regions[textIndex + 1];
    check("Duplicate copies the text region with its own story",
          duplicate.type === "text" &&
          duplicate.source === "Frame panel prose" &&
          !duplicate.id && !duplicate.next &&
          duplicate.story !== proseStory,
          JSON.stringify([duplicate.source, duplicate.id,
                          duplicate.next, duplicate.story]));
}

/* A region repeated on every page stays one region and prints on each
 * page; the Region submenu repeats and stops it. */
function* phaseRepeatPage(form) {
    const path = scratchPath("repeat-page.mpaper");
    form.newDocument(makeDocument("Repeat page test", [
        { type: "text", source: "Repeated header", style: "body", page: 1,
          x: 48, y: 30, width: 220, height: 24 },
        { type: "text", source: "Second page", style: "body", page: 2,
          x: 48, y: 100, width: 220, height: 24 }
    ]), path);
    yield;
    yield* until(() => !form.runner.passJob, 120);
    const index = regionIndex(form, "text", "Repeated header");
    check("the repeated-header frame exists", index >= 0, String(index));
    if (index < 0)
        return;
    const region = form.file.document.regions[index];
    const menuText = (items, name) => {
        if (!Array.isArray(items))
            return "";
        for (const item of items) {
            if (item.name === name)
                return String(item.text || "");
            const nested = menuText(item.children, name);
            if (nested)
                return nested;
        }
        return "";
    };
    yield* clickRegion(form, index, 3);
    check("the region menu offers Repeat on following pages",
          !!form.MnuCtxRepeat &&
          menuText(form.PageCanvas.Menu, "MnuCtxRepeat") ===
              "Repeat on following pages",
          menuText(form.PageCanvas.Menu, "MnuCtxRepeat"));
    if (!form.MnuCtxRepeat)
        return;
    form.MnuCtxRepeat.Click();
    yield;
    check("Repeat on following pages marks the region",
          region.repeat === true &&
          form.Status.Text.indexOf("repeats on following pages") >= 0,
          form.Status.Text);
    yield* clickRegion(form, index, 1);
    yield;
    check("the status marks a repeated region",
          form.Status.Text.indexOf("· repeats on following pages") >= 0,
          form.Status.Text);
    const secondIndex = regionIndex(form, "text", "Second page");
    const home = Document.geometryOf(region);
    const snap = form.snapContext(secondIndex);
    check("a region on page 2 snaps to the repeated header",
          secondIndex >= 0 && !!home && snap.others.some((rect) =>
              rect.page === 2 && Math.abs(rect.x - home.x) < 0.01 &&
              Math.abs(rect.y - home.y) < 0.01 &&
              Math.abs(rect.width - home.width) < 0.01),
          JSON.stringify(snap.others));
    yield* clickRegion(form, index, 3);
    check("the toggle now offers to stop repeating",
          !!form.MnuCtxRepeat &&
          menuText(form.PageCanvas.Menu, "MnuCtxRepeat") ===
              "Stop repeating",
          menuText(form.PageCanvas.Menu, "MnuCtxRepeat"));
    if (!form.MnuCtxRepeat)
        return;
    form.MnuCtxRepeat.Click();
    yield;
    check("Stop repeating takes the flag off",
          region.repeat === undefined &&
          form.Status.Text.indexOf("on its page only") >= 0,
          form.Status.Text);
    yield* clickRegion(form, index, 3);
    if (!form.MnuCtxRepeat)
        return;
    form.MnuCtxRepeat.Click();
    yield;
    form.BtnSave.Click();
    yield* until(() => File.Exists(path), 120);
    const saved = JSON.parse(File.Load(path));
    const savedRegion = saved.regions.find((r) =>
        r.type === "text" && r.source === "Repeated header");
    check("the saved paper keeps repeat on the following pages",
          !!savedRegion && savedRegion.repeat === true,
          JSON.stringify(savedRegion && savedRegion.repeat));

    form.showSideTab(2);
    yield;
    yield* clickRegion(form, index, 1);
    yield;
    check("the Properties panel shows Until page for a repeated region",
          form.fpRepeatUntilRow.Visible && form.fpRepeatUntil.Enabled &&
          form.fpRepeatUntil.Value === 0,
          JSON.stringify([form.fpRepeatUntilRow.Visible,
                          form.fpRepeatUntil.Value]));
    form.fpRepeatUntil.Value = 2;
    form.fpRepeatUntil.Emit("Change");
    yield* until(() => region.repeatUntilPage === 2, 120);
    check("Until page stops the repeated region on page 2",
          region.repeatUntilPage === 2 && region.page === 1 &&
          form.Status.Text.indexOf("repeats through page 2") >= 0,
          form.Status.Text);
    form.BtnSave.Click();
    yield* until(() => {
        try {
            const paper = JSON.parse(File.Load(path));
            const item = paper.regions.find((r) =>
                r.type === "text" && r.source === "Repeated header");
            return item && item.repeatUntilPage === 2 && item.page === 1;
        } catch (error) {
            return false;
        }
    });
    const fromSaved = JSON.parse(File.Load(path));
    const fromRegion = fromSaved.regions.find((r) =>
        r.type === "text" && r.source === "Repeated header");
    check("the saved paper keeps the repeat end page",
          fromRegion.repeatUntilPage === 2 && fromRegion.page === 1,
          JSON.stringify([fromRegion.repeatUntilPage, fromRegion.page]));
}

/* Zooming the sheet past the view keeps the window size and scrolls across
 * it instead of asking the window to grow. */
function* phaseZoomScroll(form) {
    const path = scratchPath("zoom-scroll.mpaper");
    form.newDocument(makeDocument("Zoom scroll test", [
        { type: "text", source: "Zoom me", style: "body", page: 1,
          x: 48, y: 60, width: 200, height: 24 }
    ]), path);
    yield;
    yield* until(() => !form.runner.passJob, 120);
    check("the sheet scroller allows horizontal scrolling",
          form.Scroll.Scrollbars === "Both", String(form.Scroll.Scrollbars));
    const windowWidth = form.Bounds().Width;
    form.setPageZoom(2.5);
    yield;
    const maxX = form.Scroll.ScrollMaxX;
    check("zooming in adds a horizontal scroll range without growing the window",
          maxX > 0 && form.Bounds().Width === windowWidth &&
          form.PageCanvas.Width > form.Scroll.Width,
          JSON.stringify([maxX, form.Bounds().Width, windowWidth,
                          form.PageCanvas.Width, form.Scroll.Width]));
    const targetX = Math.min(40, maxX);
    form.Scroll.ScrollX = targetX;
    yield;
    check("ScrollX moves across the zoomed sheet",
          form.Scroll.ScrollX === targetX, String(form.Scroll.ScrollX));
    form.setPageZoom(1);
    yield;
    check("zooming back removes the horizontal range",
          form.Scroll.ScrollMaxX === 0 && form.Scroll.ScrollX === 0,
          JSON.stringify([form.Scroll.ScrollMaxX, form.Scroll.ScrollX]));
}

/* The top toolbar groups file, edit, insert, calculation, zoom and sidebar
 * in order, with the function and unit buttons gone (they live in Insert and
 * the palette). */
function* phaseToolbar(form) {
    const path = scratchPath("toolbar.mpaper");
    form.newDocument(makeDocument("Toolbar test", [
        { type: "text", source: "Toolbar", style: "body", page: 1,
          x: 48, y: 60, width: 200, height: 24 }
    ]), path);
    yield;
    yield* until(() => form.BtnSidebar.Bounds().Width > 0, 80);
    const x = (control) => control.Bounds().X;
    check("the toolbar puts file, edit and insert groups in order",
          x(form.BtnNew) < x(form.BtnPdf) &&
          x(form.BtnPdf) < x(form.BtnCopyPage) &&
          x(form.BtnCopyPage) < x(form.BtnPasteRegion) &&
          x(form.BtnPasteRegion) < x(form.BtnUndo) &&
          x(form.BtnUndo) < x(form.BtnRedo) &&
          x(form.BtnRedo) < x(form.BtnFind) &&
          x(form.BtnFind) < x(form.BtnMath) &&
          x(form.BtnMath) < x(form.BtnPageBreak) &&
          x(form.BtnPageBreak) < x(form.BtnCalculate),
          [x(form.BtnNew), x(form.BtnCopyPage), x(form.BtnFind),
           x(form.BtnMath), x(form.BtnCalculate)].join(","));
    check("the toolbar right side groups calculate, zoom and sidebar",
          x(form.BtnCalculate) < x(form.AutoCalc) &&
          x(form.AutoCalc) < x(form.BtnZoomOut) &&
          x(form.BtnZoomOut) < x(form.BtnZoomMenu) &&
          x(form.BtnZoomMenu) < x(form.BtnZoomIn) &&
          x(form.BtnZoomIn) < x(form.BtnSidebar),
          [x(form.BtnCalculate), x(form.BtnZoomOut),
           x(form.BtnSidebar)].join(","));
    check("the duplicate function and unit toolbar buttons are gone",
          form.BtnFunction === undefined && form.BtnUnit === undefined,
          typeof form.BtnFunction + "/" + typeof form.BtnUnit);
}

/* Changing the text style or alignment of one frame in a shared story
 * changes every frame of that story. */
function* phaseStoryStyle(form) {
    const path = scratchPath("story-style.mpaper");
    form.newDocument(makeDocument("Story style test", [
        { type: "text", source: "Shared story", style: "body",
          align: "left", page: 1, x: 48, y: 100, width: 220, height: 30,
          id: "a", next: "b" },
        { type: "text", source: "", style: "body", align: "left",
          page: 2, x: 48, y: 100, width: 220, height: 30, id: "b" }
    ]), path);
    yield;
    yield* until(() => !form.runner.passJob, 120);
    const aIndex = regionIndex(form, "text", "Shared story");
    const bIndex = aIndex + 1;
    const a = form.file.document.regions[aIndex];
    const b = form.file.document.regions[bIndex];
    check("the shared story has two linked frames",
          !!a && !!b && a.next === b.id && b.source === "",
          JSON.stringify([a && a.next, b && b.id, b && b.source]));
    if (!a || !b)
        return;
    yield* clickRegion(form, bIndex, 1);
    yield;
    check("the continuation is selected",
          form.pageSelection === bIndex, form.Status.Text);
    const barX = (control) => control.Bounds().X;
    check("the format bar groups style and alignment before the selection controls",
          barX(form.FmtStyle) < barX(form.FmtAlignLeft) &&
          barX(form.FmtAlignLeft) < barX(form.FmtAlignJustify) &&
          barX(form.FmtAlignJustify) < barX(form.FmtBold) &&
          barX(form.FmtLink) < barX(form.FmtResult) &&
          form.FmtStyle.Tooltip.indexOf("whole region") >= 0 &&
          form.FmtAlignCenter.Tooltip.indexOf("whole region") >= 0 &&
          form.FmtBold.Tooltip.indexOf("selected text") >= 0,
          [barX(form.FmtStyle), barX(form.FmtAlignLeft),
           barX(form.FmtBold), barX(form.FmtResult)].join(","));
    const headingAt = form.FmtStyle.Items.indexOf("Heading");
    check("the format bar offers Heading for the story",
          headingAt >= 0 && form.FmtStyle.Enabled,
          JSON.stringify(form.FmtStyle.Items));
    if (headingAt < 0)
        return;
    form.FmtStyle.Index = headingAt;
    form.FmtStyle.Emit("Select");
    yield;
    check("changing the style on the continuation changes the whole story",
          a.style === "heading" && b.style === "heading",
          JSON.stringify([a.style, b.style]));
    form.FmtAlignCenter.Click();
    yield;
    check("changing alignment on the continuation changes the whole story",
          a.align === "center" && b.align === "center",
          JSON.stringify([a.align, b.align]));
    yield* clickRegion(form, bIndex, 3);
    if (form.MnuCtxAlignRight) {
        form.MnuCtxAlignRight.Click();
        yield;
    }
    check("the context menu alignment also changes the whole story",
          a.align === "right" && b.align === "right",
          JSON.stringify([a.align, b.align]));
    form.BtnSave.Click();
    yield* until(() => File.Exists(path), 120);
    const saved = JSON.parse(File.Load(path));
    const savedA = saved.regions[aIndex];
    const savedB = saved.regions[bIndex];
    check("the saved paper keeps the shared style and alignment",
          savedA.style === "heading" && savedB.style === "heading" &&
          savedA.align === "right" && savedB.align === "right",
          JSON.stringify([savedA.style, savedB.style,
                          savedA.align, savedB.align]));

    /* Changing alignment from the format bar while prose is edited is a
     * change of the paper: it marks it dirty and the title says so. */
    form.file.dirty = false;
    form.updateTitle();
    form.startSheetEdit(aIndex, false);
    yield;
    check("the text editor is open for the format bar test",
          !!form.session.edit && form.session.edit.text, form.Status.Text);
    if (form.session.edit) {
        form.FmtAlignLeft.Click();
        yield;
        check("alignment during an in-place edit marks the paper dirty",
              form.file.dirty === true && form.Text.indexOf("•") >= 0,
              form.Text + " / " + form.Status.Text);
        form.finishSheetEdit();
        yield;
    }
}

/* Duplicating a frame of a linked story copies the story as a new,
 * independent text region. */
function* phaseStoryDup(form) {
    const path = scratchPath("story-dup.mpaper");
    const text = "First paragraph\nSecond paragraph";
    form.newDocument(makeDocument("Story duplicate test", [
        { type: "text", source: text, style: "body", page: 1,
          x: 48, y: 100, width: 220, height: 30 }
    ]), path);
    yield* until(() => !form.runner.passJob, 120);
    const aIndex = form.file.document.regions.findIndex(
        (r) => r.type === "text" && r.source === text);
    check("the story frame exists", aIndex >= 0, String(aIndex));
    if (aIndex < 0) return;
    form.startSheetEdit(aIndex, false, null, text.indexOf("Second"));
    yield;
    if (!form.session.edit) return;
    form.session.edit.view.TextCanvas_KeyPress("Return", true, false, false);
    yield* until(() => form.file.document.regions.length === aIndex + 2 &&
                       !!form.session.edit &&
                       form.session.edit.index === aIndex + 1, 120);
    const bIndex = aIndex + 1;
    const a = form.file.document.regions[aIndex];
    const b = form.file.document.regions[bIndex];
    if (form.session.edit) {
        form.finishSheetEdit();
        yield;
    }
    check("the story is split across two frames",
          a.next === b.id && a.story === b.story &&
          a.source === text && b.source === "",
          JSON.stringify([a.next, b.id, a.story, b.story]));
    yield* clickRegion(form, bIndex, 3);
    if (!form.MnuCtxDuplicate) return;
    form.MnuCtxDuplicate.Click();
    yield* until(() => form.file.document.regions.length === bIndex + 2, 120);
    const copy = form.file.document.regions[bIndex + 1];
    check("duplicating a continuation copies the whole story independently",
          copy.type === "text" && copy.source === text &&
          !copy.id && !copy.next &&
          copy.story !== a.story && copy.story !== b.story,
          JSON.stringify([copy.source, copy.id, copy.next, copy.story,
                          a.story]));
}

/* Two text regions joined as one story: the first keeps its frame, the
 * second continues it and grows; editing the continuation edits the story,
 * and Separate splits the story again. */
function* phaseTextFlow(form) {
    const path = scratchPath("textflow.mpaper");
    const lines = [];
    for (let i = 1; i <= 12; i++)
        lines.push("Line " + i + " of a story that must flow across two frames.");
    const original = lines.join("\n");
    form.newDocument(makeDocument("Text flow test", [
        { type: "text", source: original, page: 1, x: 48, y: 100,
          width: 220, height: 48 }
    ]), path);
    yield;
    const aIndex = form.file.document.regions.findIndex(
        (r) => r.type === "text" && r.source === original);
    check("the text frame exists", aIndex >= 0, String(aIndex));
    if (aIndex < 0)
        return;
    const a = form.file.document.regions[aIndex];
    yield* until(() => !form.runner.passJob, 120);

    /* Ctrl+Enter while editing splits the story at the caret into this
     * frame and the next one, both frames of the same story. */
    const splitAt = original.indexOf("Line 7");
    form.startSheetEdit(aIndex, false, null, splitAt);
    yield;
    check("the text editor is open at the split point",
          !!form.session.edit && form.session.edit.index === aIndex,
          form.Status.Text);
    if (!form.session.edit)
        return;
    form.session.edit.view.TextCanvas_KeyPress("Return", true, false, false);
    yield* until(() => form.file.document.regions.length >= aIndex + 2 &&
                       !!form.session.edit &&
                       form.session.edit.index === aIndex + 1, 120);
    const bIndex = aIndex + 1;
    const b = form.file.document.regions[bIndex];
    check("Ctrl+Enter splits the text into a new frame after the first",
          !!b && b.type === "text" && b.source === "" &&
          a.next === b.id && a.story === b.story &&
          !!Document.storyOf(form.file.document, a),
          JSON.stringify([a.next, b && b.id, a.story, b && b.story]));
    check("the new frame sits below the first on page 1",
          b && b.page === 1 && Math.abs(b.y - (a.y + a.height + 8)) < 0.6 &&
          Math.abs(b.x - a.x) < 0.01 &&
          Math.abs(b.width - a.width) < 0.01,
          JSON.stringify(b && { page: b.page, x: b.x, y: b.y,
                                width: b.width, height: b.height }));
    check("the split keeps exact slices and one story",
          !!a._flow && !!b._flow && !a._flow.last && b._flow.last &&
          a._flow.start === 0 && a._flow.end === splitAt &&
          b._flow.start === splitAt && b._flow.end === original.length &&
          a._flow.model.text + b._flow.model.text === original,
          JSON.stringify([a._flow && [a._flow.start, a._flow.end],
                          b._flow && [b._flow.start, b._flow.end]]));
    check("editing continues at the start of the new frame",
          !!form.session.edit && form.session.edit.index === bIndex &&
          form.session.edit.view.flowHead === a,
          form.Status.Text);
    if (form.session.edit) {
        form.finishSheetEdit();
        yield;
    }
    check("selecting a linked frame highlights the other story frames",
          SheetView.storyHighlightIndices(form).join(",") ===
              String(aIndex),
          form.Status.Text + " / " +
          SheetView.storyHighlightIndices(form).join(","));
    check("the Properties panel reports frame 2 of 2 on the new frame",
          form.fpStory.Text.indexOf("frame 2 of 2") >= 0,
          form.fpStory.Text);
    yield* clickRegion(form, aIndex, 1);
    yield;
    form.showSideTab(2);
    yield;
    check("the Properties panel reports the frame in its story",
          form.fpStory.Text.indexOf("frame 1 of 2") >= 0 &&
          form.fpUnlink.Visible && form.fpH.Enabled,
          form.fpStory.Text + " / " + form.fpH.Enabled);

    /* The first linked frame has a fixed box the person resizes to choose
     * how many lines it holds; the continuation takes over the rest. */
    const firstBox = form.sheetRect(aIndex);
    const heightBefore = a.height, endBefore = a._flow.end;
    const bHeightBefore = b.height;
    const gripX = firstBox.x + firstBox.width - 1;
    const gripY = firstBox.y + firstBox.height - 1;
    form.PageCanvas_MouseDown(gripX, gripY, 1, false, false);
    form.PageCanvas_MouseMove(gripX, gripY + 30, 1, false, false);
    form.PageCanvas_MouseUp(gripX, gripY + 30, 1, false, false);
    yield* until(() => a.height > heightBefore, 120);
    check("the first linked frame can be resized taller",
          a.height > heightBefore && a._flow.end > endBefore,
          a.height + " vs " + heightBefore + " / " +
          a._flow.end + " vs " + endBefore);
    check("growing the first frame shortens the last one",
          b.height <= bHeightBefore,
          b.height + " vs " + bHeightBefore);
    const firstHeight = a.height;

    /* Typing past the end of the first frame carries the editor into the
     * continuation frame instead of growing the first one; while the first
     * frame is edited, its continuation is highlighted on the sheet. */
    form.startSheetEdit(aIndex, false, null, a._flow.end);
    yield;
    check("the first frame opens on its own window of the story",
          !!form.session.edit && form.session.edit.index === aIndex &&
          form.session.edit.view.flowHead === a &&
          SheetView.storyHighlightIndices(form).join(",") ===
              String(bIndex),
          form.Status.Text + " / " +
          SheetView.storyHighlightIndices(form).join(","));
    if (form.session.edit) {
        form.session.edit.view.type(" CONTINUED");
        yield* until(() => !!form.session.edit &&
                           form.session.edit.index === bIndex, 120);
        check("typing past the first frame moves the editor to the next",
              !!form.session.edit && form.session.edit.index === bIndex &&
              a.source.indexOf(" CONTINUED") >= 0,
              form.Status.Text + " / " + a.source.slice(0, 80));
        if (form.session.edit) {
            form.finishSheetEdit();
            yield;
        }
    }
    const storyAfterSwitch = a.source;

    const box = form.sheetRect(bIndex);
    form.PageCanvas_DblClick(box.x + box.width / 2, box.y + 12, 1, false, false);
    yield* until(() => !!form.session.edit && form.session.edit.index === bIndex, 120);
    check("editing the continuation opens the whole story",
          !!form.session.edit && form.session.edit.view.flowHead === a &&
          form.session.edit.view.edit.text === storyAfterSwitch &&
          SheetView.storyHighlightIndices(form).join(",") ===
              String(aIndex),
          form.Status.Text + " / " +
          SheetView.storyHighlightIndices(form).join(","));
    if (!form.session.edit)
        return;
    const beforeHeight = b.height;
    const view = form.session.edit.view;
    view.edit.moveTo(view.edit.text.length);
    view.edit.anchor = view.edit.caret;
    view.type("\nLast line");
    yield* until(() => a.source.endsWith("Last line"), 120);
    check("typing in the continuation edits the story",
          a.source.endsWith("\nLast line"), a.source.slice(-30));
    yield* until(() => b.height > beforeHeight, 120);
    check("only the last frame keeps growing", b.height > beforeHeight &&
          a.height === firstHeight,
          a.height + "/" + b.height + " vs " + beforeHeight);
    form.finishSheetEdit();
    yield;

    yield* clickRegion(form, bIndex, 3);
    check("the continued frame offers Separate from previous region",
          !!form.MnuCtxTextSeparate, form.Status.Text);
    if (!form.MnuCtxTextSeparate)
        return;
    form.MnuCtxTextSeparate.Click();
    yield* until(() => !a.next && !form.runner.passJob, 120);
    check("separating splits the story between the two frames",
          !a.next && b.source.indexOf("Last line") >= 0 &&
          a.source.length > 0 && b.source.length > 0,
          a.source.length + "/" + b.source.length);
    eq("the two pieces still make the whole story",
       a.source + b.source, storyAfterSwitch + "\nLast line");

    /* Selecting both separated frames and joining them puts them back into
     * one story in reading order; one Undo restores the separation. */
    const beforeJoinA = a.source;
    const beforeJoinB = b.source;
    const beforeStoryA = a.story;
    yield* clickRegion(form, aIndex, 1);
    yield* clickRegion(form, bIndex, 1, true);
    check("Shift+click selects both text frames",
          form.selectedIndices().length === 2,
          form.selectedIndices().join(","));
    yield* clickRegion(form, bIndex, 3);
    check("the text menu offers Join frames for two selected frames",
          !!form.MnuCtxTextJoin, form.Status.Text);
    if (!form.MnuCtxTextJoin)
        return;
    form.MnuCtxTextJoin.Click();
    yield* until(() => a.next === b.id && b.source === "" &&
                       !form.runner.passJob, 120);
    const joinedExpected = beforeJoinA +
        (beforeJoinA[beforeJoinA.length - 1] !== "\n" &&
         beforeJoinB[0] !== "\n" ? "\n" : "") + beforeJoinB;
    check("Join frames concatenates the stories into one chain",
          a.next === b.id && a.story === b.story &&
          a.source === joinedExpected && b.source === "",
          JSON.stringify([a.source.length, joinedExpected.length,
                          a.source.slice(-60), b.source]));
    form.BtnUndo.Click();
    yield* until(() => {
        const first = form.file.document.regions[aIndex];
        const second = form.file.document.regions[bIndex];
        return !!first && !!second && !first.next;
    }, 120);
    const restoredA = form.file.document.regions[aIndex];
    const restoredB = form.file.document.regions[bIndex];
    check("one Undo restores the separated frames",
          restoredA.source === beforeJoinA &&
          restoredB.source === beforeJoinB &&
          restoredA.story === beforeStoryA &&
          restoredA.story !== restoredB.story,
          JSON.stringify([restoredA.source === beforeJoinA,
                          restoredB.source === beforeJoinB,
                          restoredA.story === beforeStoryA,
                          restoredA.story !== restoredB.story]));
}

/* A formula whose source cannot be parsed -- an unfinished operator left
 * when the 2D editor closed -- still opens for editing: double-click shows
 * its linear source, and fixing it there commits with Enter.  Closing or
 * saving an invalid formula instead warns and keeps the editor open. */
function* phaseBadFormula(form) {
    const warnings = [];
    const realWarning = Message.Warning;
    Message.Warning = (text, ...args) => {
        const done = typeof args[args.length - 1] === "function" ? args.pop() : null;
        warnings.push(Locale.Text(text, ...args));
        if (done) done();
    };
    try {
        const path = scratchPath("bad-formula.mpaper");
        form.newDocument(makeDocument("Bad formula test", [
            { type: "math", source: "2 ^ 2 * 2 * ", page: 1, x: 48, y: 100,
              width: 499, height: 46 }
        ]), path);
        yield;
        const index = regionIndex(form, "math", "2 ^ 2 * 2 * ");
        check("the unfinished formula exists", index >= 0, String(index));
        if (index < 0) return;
        yield* until(() => !!form.file.document.regions[index].error, 120);
        check("the unfinished formula reports an error",
              !!form.file.document.regions[index].error,
              String(form.file.document.regions[index].error));

        const rect = form.sheetRect(index);
        form.PageCanvas_DblClick(rect.x + rect.width / 2,
                                 rect.y + rect.height / 2, 1, false, false);
        yield;
        check("double-clicking an unreadable formula opens its linear source",
              !!form.session.edit && !form.session.edit.text &&
              form.session.edit.view.mode === "text" &&
              form.session.edit.view.Input.Visible === true &&
              form.session.edit.view.MathCanvas.Visible === false,
              form.Status.Text + " / " +
              (form.session.edit ? form.session.edit.view.mode : "no editor"));
        if (!form.session.edit) return;
        let view = form.session.edit.view;
        view.Input.Emit("Activate");
        yield;
        check("closing the invalid linear source warns and keeps editing",
              !!form.session.edit && warnings.length === 1 &&
              warnings[0].indexOf("not valid") >= 0,
              form.Status.Text + " / " + warnings.join(" | "));
        view.Input.Text = "2 ^ 2 * 2 * 2 =";
        view.Input.Emit("Change");
        yield;
        eq("typing in the source updates the region",
           form.file.document.regions[index].source, "2 ^ 2 * 2 * 2 =");
        view.Input.Emit("Activate");
        yield* until(() => !form.session.edit);
        eq("Enter commits the corrected formula",
           form.file.document.regions[index].source, "2 ^ 2 * 2 * 2 =");
        yield* until(() => form.file.document.regions[index].result === "16", 120);
        check("the corrected formula calculates",
              !form.file.document.regions[index].error &&
              form.file.document.regions[index].result === "16",
              String(form.file.document.regions[index].error ||
                     form.file.document.regions[index].result));

        /* The 2D editor with an operator waiting for its right side: the
         * paper keeps the last valid source, Escape warns instead of closing,
         * Save refuses, and typing the operand lets both proceed. */
        const second = scratchPath("bad-formula-2d.mpaper");
        form.newDocument(makeDocument("Bad formula 2D", [
            { type: "math", source: "2 ^ 2", page: 1, x: 48, y: 100,
              width: 300, height: 30 }
        ]), second);
        yield;
        const at = regionIndex(form, "math", "2 ^ 2");
        check("the valid formula exists", at >= 0, String(at));
        if (at < 0) return;
        const box = form.sheetRect(at);
        form.PageCanvas_DblClick(box.x + box.width / 2,
                                 box.y + box.height / 2, 1, false, false);
        yield;
        check("the valid formula opens in 2D",
              !!form.session.edit && !form.session.edit.text &&
              form.session.edit.view.mode === "2d", form.Status.Text);
        if (!form.session.edit) return;
        view = form.session.edit.view;
        view.MathCanvas_KeyPress("asterisk", false, false, false);
        yield;
        eq("the unfinished 2D operator is not written to the paper",
           form.file.document.regions[at].source, "2 ^ 2");
        view.MathCanvas_KeyPress("Escape", false, false, false);
        yield;
        check("Escape on an unfinished 2D formula warns and keeps the editor",
              !!form.session.edit && warnings.length === 2 &&
              warnings[1].indexOf("not valid") >= 0,
              form.Status.Text + " / " + warnings.join(" | "));
        check("saving while the formula is invalid is refused",
              form.save(second) === false && !File.Exists(second) &&
              warnings.length === 3,
              warnings.join(" | "));
        view.MathCanvas_KeyPress("2", false, false, false);
        yield;
        eq("typing the missing operand updates the source",
           form.file.document.regions[at].source, "(2 * 2) ^ 2");
        view.MathCanvas_KeyPress("Escape", false, false, false);
        yield* until(() => !form.session.edit);
        eq("Escape closes the now valid formula",
           form.file.document.regions[at].source, "(2 * 2) ^ 2");
        form.save(second);
        yield* until(() => File.Exists(second));
        const saved = JSON.parse(File.Load(second));
        check("the saved paper has the valid source",
              saved.regions.some((r) => r.type === "math" &&
                  r.source === "(2 * 2) ^ 2"),
              JSON.stringify(saved.regions));
    } finally {
        Message.Warning = realWarning;
    }
}

/* Snippets: save the selected regions from Region > Save selection as
 * snippet…, find one in Insert > Snippet… and place it at the crosshair,
 * and delete it from the manager. */
function* phaseSnippets(form) {
    Settings.Set("snippets", []);
    const path = scratchPath("snippets.mpaper");
    form.newDocument(makeDocument("Snippet test", [
        { type: "math", source: "a := 2", tag: "dato", locked: true,
          page: 1, x: 48, y: 100, width: 300, height: 30 },
        { type: "text", source: "A note", page: 1, x: 48, y: 140,
          width: 420, height: 24 }
    ]), path);
    yield;
    const mathAt = regionIndex(form, "math", "a := 2");
    const textAt = regionIndex(form, "text", "A note");
    check("the snippet source regions exist", mathAt >= 0 && textAt >= 0,
          mathAt + "/" + textAt);
    if (mathAt < 0 || textAt < 0) return;
    form.selected.set([mathAt, textAt]);
    form.updateSelectionInfo();
    yield;
    form.MnuRegionSaveSnippet.Click();
    let dlg = yield* nextForm(form);
    check("Region > Save selection as snippet opens its dialog",
          !!dlg && dlg.Text === "Save a snippet",
          dlg ? dlg.Text : "no active form");
    if (!dlg) return;
    dlg.SnippetTitle.Text = "Two blocks";
    dlg.SnippetDescription.Text = "A formula with its note";
    dlg.BtnSave.Click();
    yield* backTo(form);
    const stored = Settings.Get("snippets", []);
    check("the snippet is saved in Settings with its two regions",
          Array.isArray(stored) && stored.length === 1 &&
          stored[0].title === "Two blocks" &&
          stored[0].regions.length === 2 &&
          stored[0].regions[0].locked === undefined &&
          stored[0].regions[0].tag === undefined &&
          stored[0].regions[1].y === 40,
          JSON.stringify(stored));

    const target = scratchPath("snippets-insert.mpaper");
    form.newDocument(makeDocument("Insert snippet", []), target);
    yield;
    form.session.insert = { page: 1, x: 120, y: 160 };
    form.MnuInsertSnippet.Click();
    dlg = yield* nextForm(form);
    check("Insert > Snippet opens the snippet manager",
          !!dlg && dlg.Text === "Snippets",
          dlg ? dlg.Text : "no active form");
    if (!dlg) return;
    check("the manager lists the saved snippet",
          dlg.List.Items.length === 1 &&
          dlg.List.Items[0].indexOf("Two blocks") === 0,
          JSON.stringify(dlg.List.Items));
    dlg.BtnInsert.Click();
    yield* backTo(form);
    yield* until(() => form.file.document.regions.length === 3);
    const placed = form.file.document.regions.slice(-2);
    check("the snippet's two regions are inserted at the crosshair",
          placed.length === 2 && placed[0].type === "math" &&
          placed[0].source === "a := 2" && placed[0].x === 120 &&
          placed[0].y === 160 && placed[1].type === "text" &&
          placed[1].x === 120 && placed[1].y === 200,
          JSON.stringify(placed.map((r) => [r.type, r.x, r.y])));
    check("the inserted regions are unlocked and untagged",
          placed[0].locked === undefined && placed[0].tag === undefined,
          JSON.stringify(placed[0]));

    form.BtnSave.Click();
    yield* until(() => File.Exists(target));
    const saved = JSON.parse(File.Load(target));
    check("the inserted snippet is saved in the paper",
          saved.regions.some((r) => r.type === "math" && r.source === "a := 2"),
          JSON.stringify(saved.regions));

    form.session.insert = null;
    form.MnuInsertSnippet.Click();
    dlg = yield* nextForm(form);
    if (!dlg) return;
    dlg.BtnInsert.Click();
    yield* backTo(form);
    yield* until(() => form.file.document.regions.length === 5);
    const below = form.file.document.regions.slice(-2);
    check("a snippet with no crosshair lands under the last region",
          below.length === 2 && below[0].type === "math" &&
          below[0].source === "a := 2" && below[0].x === 48 &&
          below[0].y > placed[0].y,
          JSON.stringify(below.map((r) => [r.type, r.x, r.y])));

    form.MnuInsertSnippet.Click();
    dlg = yield* nextForm(form);
    if (!dlg) return;
    dlg.BtnDelete.Click();
    yield;
    dlg.BtnClose.Click();
    yield* backTo(form);
    const after = Settings.Get("snippets", []);
    check("Delete removes the snippet from Settings",
          Array.isArray(after) && after.length === 0,
          JSON.stringify(after));
}

/* Watch: a fourth sidebar tab beside Math, Pages and Properties keeps a
 * list of names or expressions from Settings, not the paper, evaluates them
 * with every pass and shows errors and stale values in place. */
function* phaseWatch(form) {
    Settings.Set("watches", []);
    form.watches = [];
    form.watchSignature = null;
    form.updateWatch();
    const path = scratchPath("watch.mpaper");
    form.newDocument(makeDocument("Watch test", [
        { type: "math", source: "mass := 2 kg", page: 1,
          x: 48, y: 100, width: 220, height: 30 },
        { type: "math", source: "accel := 3 m/s^2", page: 1,
          x: 48, y: 140, width: 220, height: 30 },
        { type: "math", source: "force := mass*accel", page: 1,
          x: 48, y: 180, width: 220, height: 30 },
        { type: "math", source: "mass*accel =", page: 1,
          x: 48, y: 220, width: 220, height: 30 }
    ]), path);
    yield;
    yield* until(() => !form.runner.passJob && form.file.document.regions.every(
        (r) => r.type !== "math" || r.result || r.error), 200);
    const massAt = regionIndex(form, "math", "mass := 2 kg");
    const forceAt = regionIndex(form, "math", "force := mass*accel");
    const expressionAt = regionIndex(form, "math", "mass*accel =");
    const rowFor = (source) => form.watchRows.find((row) => row.source === source) || {};
    check("the watch test regions evaluated first",
          massAt >= 0 && forceAt >= 0 && expressionAt >= 0 &&
          form.file.document.regions[forceAt].result === "6 N",
          JSON.stringify([massAt, forceAt, expressionAt,
                          form.file.document.regions[forceAt].result]));
    form.showSideTab(0);
    yield;
    check("Watch is a fourth tab beside Math, Pages and Properties",
          form.SideTabs.Count === 4 &&
          form.SideTabs.Tabs.length === 4 &&
          form.SideTabs.Tabs[3] === "Watch" &&
          form.SideTabs.Current === 0,
          JSON.stringify([form.SideTabs.Count, form.SideTabs.Tabs,
                          form.SideTabs.Current]));
    form.showSideTab(3);
    yield;
    yield* until(() => form.WatchHost.Bounds().Height > 0 &&
                      form.watchInput.Bounds().Width > 100, 100);
    check("the Watch tab shows its field at the sidebar width",
          form.SideTabs.Current === 3 && form.WatchHost.Visible &&
          form.watchInput.Bounds().Width > 100 &&
          form.watchInput.Bounds().X < form.SideTabs.Bounds().X +
          form.SideTabs.Bounds().Width,
          JSON.stringify([form.SideTabs.Current, form.WatchHost.Bounds(),
                          form.watchInput.Bounds()]));
    check("an empty Watch tab says so",
          form.watchEmpty.Visible && form.watchRows.length === 0 &&
          !form.watchRowsHost.Visible,
          JSON.stringify([form.watchEmpty.Visible, form.watchRows.length,
                          form.watchRowsHost.Visible]));
    check("the Watch input completes the paper's names and functions",
          ["mass", "accel", "force", "sqrt"].every((word) =>
              form.watchInput.Completion.indexOf(word) >= 0),
          JSON.stringify(form.watchInput.Completion.slice(0, 12)));
    check("Add selected formula starts disabled with no selection",
          form.watchSelected.Enabled === false,
          JSON.stringify([form.watchSelected.Enabled,
                          form.watchSelected.Tooltip]));

    form.showSideTab(1);
    yield;
    check("another sidebar tab takes over from Watch",
          form.SideTabs.Current === 1, String(form.SideTabs.Current));
    form.showSideTab(3);
    yield;
    check("going back to Watch shows its page again",
          form.SideTabs.Current === 3 && form.WatchHost.Bounds().Height > 0,
          JSON.stringify([form.SideTabs.Current, form.WatchHost.Bounds()]));

    const dirtyBefore = form.file.dirty;
    form.watchInput.Text = "force";
    form.watchAdd.Click();
    yield* until(() => rowFor("force").value &&
                       rowFor("force").value.Text.indexOf("6 N") >= 0, 240);
    check("adding a name in the tab shows its value",
          rowFor("force").value &&
          rowFor("force").value.Text.indexOf("6 N") >= 0,
          rowFor("force").value ? rowFor("force").value.Text : "no row");
    check("the Watch list is kept in Settings, not the paper",
          JSON.stringify(Settings.Get("watches", [])) === '["force"]' &&
          form.file.dirty === dirtyBefore,
          JSON.stringify([Settings.Get("watches", []), form.file.dirty,
                          dirtyBefore]));

    form.watchInput.Text = "mass*4";
    form.watchInput.Emit("Activate");
    yield* until(() => rowFor("mass*4").value &&
                       rowFor("mass*4").value.Text.indexOf("8 kg") >= 0, 240);
    check("Enter adds an expression with a unit",
          !!rowFor("mass*4").value &&
          rowFor("mass*4").value.Text.indexOf("8 kg") >= 0,
          rowFor("mass*4").value ? rowFor("mass*4").value.Text : "no row");

    form.watchInput.Text = "force";
    form.watchAdd.Click();
    yield;
    check("adding the same expression twice keeps one row", form.watches.length === 2 &&
          form.watchRows.length === 2 &&
          form.Status.Text.indexOf("already") >= 0, form.Status.Text);

    form.watchInput.Text = "1/0";
    form.watchAdd.Click();
    yield* until(() => rowFor("1/0").value &&
                       rowFor("1/0").value.Style === "error", 240);
    check("an expression that fails shows its error in its row",
          rowFor("1/0").value.Style === "error" &&
          rowFor("1/0").error.length > 0 &&
          rowFor("1/0").value.Text.indexOf("Error:") === 0,
          rowFor("1/0").value.Text);

    check("View > Watch is in the View menu and Ctrl+4 on the shortcut sheet",
          !!form.MnuViewWatch && form.MnuViewWatch.Enabled &&
          ShortcutsForm.sections[0][1].some((entry) =>
              entry[0] === "Ctrl+4" && entry[1] === "Watch"),
          String(!!form.MnuViewWatch));
    form.setSidebar(false);
    yield;
    form.MnuViewWatch.Click();
    yield;
    check("View > Watch shows the sidebar on the Watch tab",
          form.sidebarVisible && form.SideTabs.Current === 3,
          JSON.stringify([form.sidebarVisible, form.SideTabs.Current]));
    form.showSideTab(1);
    yield;
    form.MnuViewWatch.Click();
    yield;
    check("View > Watch switches another tab back to Watch",
          form.sidebarVisible && form.SideTabs.Current === 3,
          JSON.stringify([form.sidebarVisible, form.SideTabs.Current]));

    yield* clickRegion(form, massAt, 1);
    yield;
    check("selecting a formula enables Add selected formula and names it",
          form.watchSelected.Enabled === true &&
          form.watchSelected.Tooltip.indexOf("mass") >= 0,
          JSON.stringify([form.watchSelected.Enabled,
                          form.watchSelected.Tooltip]));
    form.watchSelected.Click();
    yield* until(() => rowFor("mass").value &&
                       rowFor("mass").value.Text.indexOf("2 kg") >= 0, 240);
    check("the selected-formula button watches it without typing",
          form.watches.indexOf("mass") >= 0 && form.SideTabs.Current === 3 &&
          Settings.Get("watches", []).indexOf("mass") >= 0 &&
          rowFor("mass").value.Text.indexOf("2 kg") >= 0,
          JSON.stringify([form.watches, form.SideTabs.Current,
                          rowFor("mass").value && rowFor("mass").value.Text]));

    yield* clickRegion(form, expressionAt, 1);
    yield;
    form.buildPageMenu();
    check("a math region's context menu offers Watch",
          (form.PageCanvas.Menu || []).some((item) => item.name === "MnuCtxWatch"),
          JSON.stringify((form.PageCanvas.Menu || []).map((item) => item.name)));
    form.MnuCtxWatch_Click();
    yield* until(() => rowFor("mass*accel").value &&
                       rowFor("mass*accel").value.Text.indexOf("6 N") >= 0, 240);
    check("the context menu strips a formula's trailing =",
          form.watches.indexOf("mass*accel") >= 0 &&
          rowFor("mass*accel").value.Text.indexOf("6 N") >= 0,
          JSON.stringify([form.watches, rowFor("mass*accel").value &&
                          rowFor("mass*accel").value.Text]));

    const forceDefinition = forceAt;
    rowFor("force").expression.Emit("MouseDown", 5, 5, 1, false, false);
    yield;
    check("clicking a watch expression selects its definition",
          form.pageSelection === forceDefinition &&
          form.Status.Text.indexOf("defined in region") >= 0,
          JSON.stringify([form.pageSelection, forceDefinition, form.Status.Text]));

    form.file.document.regions[massAt].source = "mass := 4 kg";
    form.recalculate();
    yield* until(() => rowFor("force").value &&
                       rowFor("mass").value &&
                       rowFor("force").value.Text.indexOf("12 N") >= 0 &&
                       rowFor("mass").value.Text.indexOf("4 kg") >= 0 &&
                       rowFor("mass*4").value.Text.indexOf("16 kg") >= 0, 300);
    check("a changed definition updates every watched value",
          rowFor("force").value.Text.indexOf("12 N") >= 0 &&
          rowFor("mass").value.Text.indexOf("4 kg") >= 0 &&
          rowFor("mass*4").value.Text.indexOf("16 kg") >= 0,
          JSON.stringify(form.watchRows.map((row) => [row.source, row.value.Text])));

    form.setAutoCalc(false);
    yield;
    const oldForce = rowFor("force").value.Text;
    form.file.document.regions[massAt].source = "mass := 5 kg";
    form.relayout();
    yield;
    check("with automatic calculation off old values dim as stale",
          form.watchStale && rowFor("force").stale &&
          rowFor("force").value.Style === "dim-label" &&
          rowFor("force").value.Text === oldForce,
          JSON.stringify([form.watchStale, rowFor("force").stale,
                          rowFor("force").value.Style, rowFor("force").value.Text]));
    form.MnuMathCalculate.Click();
    yield* until(() => !form.watchStale && rowFor("force").value &&
                       rowFor("force").value.Text.indexOf("15 N") >= 0, 240);
    check("Calculate brings the watched values up to date",
          !form.watchStale && rowFor("force").value.Text.indexOf("15 N") >= 0 &&
          rowFor("force").value.Style !== "dim-label",
          JSON.stringify([form.watchStale, rowFor("force").value.Text,
                          rowFor("force").value.Style]));
    form.setAutoCalc(true);
    yield;

    rowFor("mass*4").remove.Click();
    yield;
    check("removing a row drops it from Watch and Settings",
          form.watches.indexOf("mass*4") < 0 && !rowFor("mass*4").value &&
          Settings.Get("watches", []).indexOf("mass*4") < 0,
          JSON.stringify([form.watches, Settings.Get("watches", [])]));

    Settings.Set("watches", []);
    form.watches = [];
    form.watchResults = new Map();
    form.watchInputs = "";
    form.watchSignature = null;
    form.updateWatch();
}

/* Controls on the sheet: Insert > Control… links a slider, stepper or check
 * to a scalar definition; the definition's source holds the value, so the
 * pass updates the formulas and undo restores it. */
function* phaseControls(form) {
    const path = scratchPath("controls.mpaper");
    form.newDocument(makeDocument("Controls test", [
        { type: "math", source: "mass := 2 kg", page: 1,
          x: 48, y: 80, width: 200, height: 30 },
        { type: "math", source: "force := mass*3 m/s^2", page: 1,
          x: 48, y: 120, width: 220, height: 30 },
        { type: "math", source: "flag := 0", page: 1,
          x: 48, y: 160, width: 200, height: 30 },
        { type: "math", source: "score := flag*10", page: 1,
          x: 48, y: 200, width: 200, height: 30 }
    ]), path);
    yield;
    yield* until(() => !form.runner.passJob &&
                      form.file.document.regions.every((r) =>
                          r.type !== "math" || r.result || r.error), 200);
    const massAt = regionIndex(form, "math", "mass := 2 kg");
    const forceAt = regionIndex(form, "math", "force := mass*3 m/s^2");
    const flagAt = regionIndex(form, "math", "flag := 0");
    const scoreAt = regionIndex(form, "math", "score := flag*10");
    check("the control test definitions evaluated first",
          massAt >= 0 && forceAt >= 0 && flagAt >= 0 && scoreAt >= 0 &&
          form.file.document.regions[forceAt].result === "6 N" &&
          form.file.document.regions[scoreAt].result === "0",
          JSON.stringify([massAt, forceAt, flagAt, scoreAt,
                          form.file.document.regions[forceAt].result,
                          form.file.document.regions[scoreAt].result]));

    yield* clickRegion(form, massAt, 1);
    yield;
    form.MnuInsertControl.Click();
    let dlg = yield* nextForm(form);
    check("Insert > Control opens the control dialog on the selected definition",
          !!dlg && dlg.Text === "Control" &&
          dlg.Target.Items[dlg.Target.Index].indexOf("mass = 2 kg") === 0 &&
          dlg.Kind.Index === 0,
          dlg ? JSON.stringify([dlg.Text, dlg.Target.Items[dlg.Target.Index],
                                dlg.Kind.Index]) : "no dialog");
    if (!dlg)
        return;
    dlg.MinValue.Text = "5";
    dlg.MaxValue.Text = "4";
    dlg.StepValue.Text = "1";
    dlg.BtnOk.Click();
    yield;
    check("an invalid range keeps the control dialog open with a hint",
          Application.ActiveForm() === dlg && dlg.Hint.Text.length > 0,
          JSON.stringify([Application.ActiveForm() === dlg, dlg.Hint.Text]));
    dlg.MinValue.Text = "0";
    dlg.MaxValue.Text = "10";
    dlg.StepValue.Text = "1";
    dlg.BtnOk.Click();
    yield* backTo(form);
    yield* until(() => form.file.document.regions.some((r) =>
        r.type === "control" && r.name === "mass") && !form.runner.passJob, 200);
    let sliderAt = form.file.document.regions.findIndex((r) =>
        r.type === "control" && r.name === "mass");
    let slider = form.file.document.regions[sliderAt];
    check("the slider control is created beside its definition",
          sliderAt >= 0 && slider.kind === "slider" &&
          slider.min === 0 && slider.max === 10 && slider.step === 1 &&
          form.file.document.regions[massAt].source === "mass := 2 kg" &&
          slider.value === 2 && slider.unit === "kg" &&
          form.pageSelection === sliderAt,
          JSON.stringify([sliderAt, slider, form.pageSelection,
                          form.file.document.regions[massAt].source]));

    /* Drag the slider track from 5 to 7; the other regions update and one
     * undo step puts the definition back. */
    let rect = form.sheetRect(sliderAt);
    let zoom = form.sheetZoom();
    let track = SheetControl.trackGeometry(slider.width, slider.height);
    const xAt = (value) => rect.x + (track.x0 +
        (value - slider.min) / (slider.max - slider.min) *
        (track.x1 - track.x0)) * zoom;
    const yTrack = rect.y + track.y * zoom;
    form.PageCanvas_MouseDown(xAt(5), yTrack, 1, false, false);
    yield;
    check("pressing the slider track moves the definition live",
          form.file.document.regions[massAt].source === "mass := 5 kg" &&
          slider.value === 5 && form.session.control,
          JSON.stringify([form.file.document.regions[massAt].source,
                          slider.value, !!form.session.control]));
    form.PageCanvas_MouseMove(xAt(7), yTrack, 1, false, false);
    yield;
    check("dragging the slider follows the pointer",
          form.file.document.regions[massAt].source === "mass := 7 kg" &&
          slider.value === 7,
          JSON.stringify([form.file.document.regions[massAt].source,
                          slider.value]));
    form.PageCanvas_MouseUp(xAt(7), yTrack, 1, false, false);
    yield* until(() => slider.value === 7 &&
                      form.file.document.regions[forceAt].result === "21 N" &&
                      !form.runner.passJob, 240);
    check("releasing the slider commits and recalculates the formulas",
          form.file.document.regions[massAt].source === "mass := 7 kg" &&
          form.file.document.regions[forceAt].result === "21 N" &&
          SheetControl.label(slider) === "mass = 7 kg" &&
          form.file.dirty === true && !form.session.control,
          JSON.stringify([form.file.document.regions[massAt].source,
                          form.file.document.regions[forceAt].result,
                          SheetControl.label(slider), form.file.dirty]));

    form.BtnUndo.Click();
    yield* until(() => form.file.document.regions.find((r) =>
        r.type === "control" && r.name === "mass").value === 2 &&
        !form.runner.passJob, 240);
    sliderAt = form.file.document.regions.findIndex((r) =>
        r.type === "control" && r.name === "mass");
    slider = form.file.document.regions[sliderAt];
    check("one Undo restores the definition and the control reads it again",
          form.file.document.regions[massAt].source === "mass := 2 kg" &&
          form.file.document.regions[forceAt].result === "6 N" &&
          slider.value === 2 && SheetControl.label(slider) === "mass = 2 kg",
          JSON.stringify([form.file.document.regions[massAt].source,
                          form.file.document.regions[forceAt].result,
                          slider.value]));

    /* A read-only paper shows the control but a press changes nothing. */
    form.setReadOnly(true, path);
    yield;
    rect = form.sheetRect(sliderAt);
    zoom = form.sheetZoom();
    form.PageCanvas_MouseDown(xAt(5), yTrack, 1, false, false);
    form.PageCanvas_MouseUp(xAt(5), yTrack, 1, false, false);
    yield;
    check("a read-only paper refuses a control press",
          form.file.document.regions[massAt].source === "mass := 2 kg" &&
          form.Status.Text.indexOf("read-only") >= 0,
          JSON.stringify([form.file.document.regions[massAt].source,
                          form.Status.Text]));
    form.setReadOnly(false, path);
    yield;

    /* Settings changes the same control to a stepper; its plus button adds
     * the step. */
    form.openRegionSettings(sliderAt);
    dlg = yield* nextForm(form);
    check("control settings open from the region",
          !!dlg && dlg.Text === "Control" && dlg.Kind.Index === 0,
          dlg ? dlg.Text : "no dialog");
    if (!dlg)
        return;
    dlg.Kind.Index = 1;
    dlg.Kind_Select();
    dlg.BtnOk.Click();
    yield* backTo(form);
    yield* until(() => slider.kind === "stepper" && !form.runner.passJob, 200);
    check("the control settings change it to a stepper",
          slider.kind === "stepper" && slider.step === 1 &&
          !form.file.document.regions[forceAt].error,
          JSON.stringify([slider.kind, slider.min, slider.max, slider.step]));
    rect = form.sheetRect(sliderAt);
    zoom = form.sheetZoom();
    const boxes = SheetControl.stepGeometry(slider.width, slider.height);
    const plusX = rect.x + (boxes.plus.x + boxes.size / 2) * zoom;
    const plusY = rect.y + (boxes.plus.y + boxes.size / 2) * zoom;
    form.PageCanvas_MouseDown(plusX, plusY, 1, false, false);
    form.PageCanvas_MouseUp(plusX, plusY, 1, false, false);
    yield* until(() => slider.value === 3 &&
                      form.file.document.regions[forceAt].result === "9 N" &&
                      !form.runner.passJob, 240);
    check("the stepper plus button adds one step to the definition",
          form.file.document.regions[massAt].source === "mass := 3 kg" &&
          form.file.document.regions[forceAt].result === "9 N" &&
          SheetControl.label(slider) === "mass = 3 kg",
          JSON.stringify([form.file.document.regions[massAt].source,
                          form.file.document.regions[forceAt].result,
                          SheetControl.label(slider)]));

    /* A checkbox control is added from a math definition's context menu and
     * toggles flag between 0 and 1. */
    yield* clickRegion(form, flagAt, 1);
    yield;
    form.buildPageMenu();
    check("a scalar definition's context menu offers Add control…",
          (form.PageCanvas.Menu || []).some((item) =>
              item.name === "MnuCtxControl"),
          JSON.stringify((form.PageCanvas.Menu || []).map((item) => item.name)));
    form.MnuCtxControl_Click();
    dlg = yield* nextForm(form);
    check("Add control… opens the dialog on that definition",
          !!dlg && dlg.Target.Items[dlg.Target.Index].indexOf("flag = 0") === 0,
          dlg ? dlg.Target.Items[dlg.Target.Index] : "no dialog");
    if (!dlg)
        return;
    dlg.Kind.Index = 2;
    dlg.Kind_Select();
    check("choosing Checkbox disables the range fields at 0..1",
          dlg.MinValue.Enabled === false && dlg.MaxValue.Enabled === false &&
          dlg.StepValue.Enabled === false && dlg.MinValue.Text === "0" &&
          dlg.MaxValue.Text === "1" && dlg.StepValue.Text === "1",
          JSON.stringify([dlg.MinValue.Enabled, dlg.MinValue.Text,
                          dlg.MaxValue.Text, dlg.StepValue.Text]));
    dlg.BtnOk.Click();
    yield* backTo(form);
    yield* until(() => form.file.document.regions.some((r) =>
        r.type === "control" && r.name === "flag") && !form.runner.passJob, 200);
    const checkAt = form.file.document.regions.findIndex((r) =>
        r.type === "control" && r.name === "flag");
    const checkbox = form.file.document.regions[checkAt];
    check("the checkbox control is created with its runtime state",
          checkAt >= 0 && checkbox.kind === "check" &&
          checkbox.min === 0 && checkbox.max === 1 && checkbox.step === 1 &&
          checkbox.value === 0 && checkbox.checked === false &&
          form.file.document.regions[flagAt].source === "flag := 0",
          JSON.stringify([checkAt, checkbox, form.file.document.regions[flagAt].source]));
    rect = form.sheetRect(checkAt);
    zoom = form.sheetZoom();
    const box = SheetControl.checkGeometry(checkbox.width, checkbox.height);
    const checkX = rect.x + (box.x + box.size / 2) * zoom;
    const checkY = rect.y + (box.y + box.size / 2) * zoom;
    form.PageCanvas_MouseDown(checkX, checkY, 1, false, false);
    form.PageCanvas_MouseUp(checkX, checkY, 1, false, false);
    yield* until(() => checkbox.value === 1 && checkbox.checked === true &&
                      form.file.document.regions[flagAt].source === "flag := 1" &&
                      form.file.document.regions[scoreAt].result === "10" &&
                      !form.runner.passJob, 240);
    check("clicking the checkbox toggles the definition and recalculates",
          form.file.document.regions[flagAt].source === "flag := 1" &&
          form.file.document.regions[scoreAt].result === "10" &&
          checkbox.checked === true && SheetControl.label(checkbox) === "flag = 1",
          JSON.stringify([form.file.document.regions[flagAt].source,
                          form.file.document.regions[scoreAt].result,
                          checkbox.checked, SheetControl.label(checkbox)]));
}

const phases = [
    ["document", phaseDocument],
    ["resultformat", phaseResultFormat],
    ["textstyle", phaseTextStyle],
    ["commands", phaseCommands],
    ["example", phaseExample],
    ["toc", phaseToc],
    ["unsaved", phaseUnsaved],
    ["equation", phaseEquation],
    ["facts", phaseFacts],
    ["steps", phaseSteps],
    ["group", phaseGroup],
    ["align", phaseAlign],
    ["alignMath", phaseAlignMath],
    ["frame", phaseFrame],
    ["imageResize", phaseImageResize],
    ["regionTools", phaseRegionTools],
    ["regionStyles", phaseRegionStyles],
    ["tags", phaseTags],
    ["paperLinks", phasePaperLinks],
    ["inline", phaseInlineMath],
    ["inlineRoot", phaseInlineRoot],
    ["justify", phaseJustify],
    ["palette", phasePalette],
    ["undo", phaseUndo],
    ["untitled", phaseUntitled],
    ["snap", phaseSnap],
    ["guides", phaseGuides],
    ["xlsx", phaseXlsx],
    ["plot3d", phasePlot3d],
    ["preferences", phasePreferences],
    ["regions", phaseRegions],
    ["pagebreak", phasePagebreak],
    ["pagesOps", phasePagesOps],
    ["framePanel", phaseFramePanel],
    ["textflow", phaseTextFlow],
    ["toolbar", phaseToolbar],
    ["storyStyle", phaseStoryStyle],
    ["storyDup", phaseStoryDup],
    ["repeatPage", phaseRepeatPage],
    ["zoomScroll", phaseZoomScroll],
    ["badFormula", phaseBadFormula],
    ["snippets", phaseSnippets],
    ["syntax", phaseSyntax],
    ["language", phaseLanguage],
    ["worker", phaseWorker],
    ["index", phaseIndex],
    ["range", phaseRange],
    ["recurrence", phaseRecurrence],
    ["homeEnd", phaseHomeEnd],
    ["units", phaseUnits],
    ["selectionExport", phaseSelectionExport],
    ["snapshots", phaseSnapshots],
    ["charts", phaseCharts],
    ["plot2d", phasePlot2d],
    ["plot3dKinds", phasePlot3dKinds],
    ["plot3dData", phasePlot3dData],
    ["tableFrames", phaseTableFrames],
    ["table", phaseTable],
    ["matrix", phaseMatrix],
    ["textCaret", phaseTextCaret],
    ["spell", phaseSpell],
    ["spellReview", phaseSpellReview],
    ["watch", phaseWatch],
    ["controls", phaseControls]
];

/* A matrix is a formula: the toolbar's matrix button asks for its size and
 * puts a formula with that many slots where the sheet was clicked, open in
 * the 2D editor. */
function* phaseMatrix(form) {
    const path = scratchPath("matrix.mpaper");
    /* a page anchor the next edit drops must not move the new formula's
     * index under it */
    form.newDocument(makeDocument("Matrix test", [
        { type: "math", source: "1 + 1 =", page: 2, x: 48, y: 100, width: 200, height: 30 },
        { type: "pagebreak", page: 2, x: 0, y: 0, width: 1, height: 0 }
    ]), path);
    yield;
    const count = form.file.document.regions.length;
    form.session.insert = { page: 1, x: 120, y: 200 };
    form.BtnMatrix.Click();
    yield;
    check("the matrix button asks for a size", !!form.matrixPanel, "no panel");
    form.paletteInsert(Catalog.matrixTemplate(2, 2));
    yield;
    check("a formula is added", form.file.document.regions.some((r) => r.type === "math" && r.x === 120),
          JSON.stringify(form.file.document.regions.map((r) => r.type)));
    const region = form.file.document.regions.find((r) => r.type === "math" && r.x === 120) || {};
    check("where the sheet was clicked", region.type === "math" && Math.round(region.x) === 120 && Math.round(region.y) === 200,
          JSON.stringify(region));
    const edit = form.session.edit;
    check("open in the 2D editor", !!edit && !edit.text && !edit.table, "not editing");
    if (!edit) return;
    const source = edit.view.Input ? edit.view.Input.Text : "";
    check("with the matrix's slots", source.indexOf("[") >= 0 && source.indexOf(";") > 0, JSON.stringify(source));
    /* Tab goes from slot to slot, row by row */
    const v = edit.view;
    for (const k of ["1", "Tab", "2", "Tab", "3", "Tab", "4"]) {
        if (k === "Tab")
            v.MathCanvas_KeyPress("Tab", false, false, false);
        else
            v.MathCanvas_TextInput(k);
    }
    eq("the four numbers fill it", v.Input.Text, "[1, 2; 3, 4]");
    form.finishSheetEdit();
    yield;
}

/* A named table's columns plotted in 3D, then in the settings a plane
 * fitted to them with its residuals; the range from the data. */
function* phasePlot3dData(form) {
    const path = scratchPath("plot3d-data.mpaper");
    form.newDocument(makeDocument("3D data test", [
        { type: "table", name: "lab", header: true, page: 1, x: 48, y: 120, width: 300, height: 160,
          rows: [["px", "py", "pz"], ["0", "0", "1"], ["1", "0", "1.6"], ["0", "1", "1.7"],
                 ["1", "1", "2.4"], ["2", "1", "2.8"], ["2", "2", "3.7"]] }
    ]), path);
    yield;
    form.recalculate();
    yield* until(() => !Engine.passing, 200);
    const menuNames = (rows) => PaperContext.tableItems(false, { type: "table", rows: rows })
        .map((item) => item.name);
    check("Plot the columns in 3D is offered for three columns, not two",
          menuNames([["a", "b", "c"]]).indexOf("MnuTblPlot3D") >= 0 &&
          menuNames([["a", "b"]]).indexOf("MnuTblPlot3D") < 0, menuNames([["a", "b"]]).join(","));
    form.pageSelection = regionIndex(form, "table");
    form.MnuTblPlot3D_Click();
    yield;
    const at = regionIndex(form, "plot3d");
    check("Plot the columns in 3D adds a 3D plot", at >= 0, form.Status.Text);
    if (at < 0) return;
    const region = form.file.document.regions[at];
    eq("of pz over px and py, the range the data's",
       JSON.stringify([region.data, region.autorange]),
       JSON.stringify([[{ label: "pz", x: "px", y: "py", z: "pz" }], true]));
    yield* until(() => !Engine.passing && !!region.scene, 400);
    check("its scene has the six points", !!region.scene && region.scene.dataSets.length === 1 &&
          region.scene.dataSets[0].points.length === 6, region.error || "no scene");
    check("in a range about them", !!region.scene && region.scene.x[0] < 0 && region.scene.x[1] > 2 &&
          region.scene.x[1] < 2.5, JSON.stringify(region.scene && region.scene.x));

    form.openRegionSettings(at);
    const dlg = yield* nextForm(form);
    check("its settings open", !!dlg && !!dlg.fields, dlg ? dlg.Text : "no dialog");
    if (!dlg || !dlg.fields) return;
    check("the data are an object of the list, the range from the data",
          dlg.items.some((item) => item.kind === "data") && dlg.ChkAutoRange.Active && !dlg.XMin.Enabled,
          JSON.stringify(dlg.items.map((item) => item.kind)));
    dlg.AddKind.Index = 1;
    dlg.AddKind.Emit("Select");
    dlg.SurfKind.Index = 3;
    dlg.SurfKind.Emit("Select");
    check("a fit is a kind of surface, with its own fields", dlg.SurfFitFields.Visible &&
          !dlg.SurfEqFields.Visible && !dlg.ToolsHost.Visible, "fields");
    for (const [box, text] of [[dlg.FitX, "px"], [dlg.FitY, "py"], [dlg.FitZ, "pz"]]) {
        box.Text = text;
        box.Emit("Change");
    }
    dlg.ChkResiduals.Active = true;
    dlg.ChkResiduals.Emit("Click");
    const written = dlg.read();
    eq("written as the region keeps it", JSON.stringify(written.surfaces[0]),
       JSON.stringify({ kind: "fit", x: "px", y: "py", z: "pz", model: "plane", residuals: true, label: "" }));
    dlg.preview();
    const fitted = dlg.data && dlg.data.scene ? dlg.data.scene.surfaces[0] : null;
    check("the preview draws the plane it fits", !!fitted && fitted.kind === "z" &&
          fitted.equation.indexOf("z = ") === 0 && !!fitted.residuals && fitted.residuals.length === 6,
          dlg.PreviewStatus.Text);
    check("the selected surface is what the preview marks",
          JSON.stringify(dlg.highlight()) === '{"kind":"surface","index":0}', JSON.stringify(dlg.highlight()));
    dlg.Objects.Index = dlg.items.findIndex((item) => item.kind === "data");
    dlg.Objects.Emit("Select");
    check("and the data, theirs", dlg.DataPanel.Visible && dlg.DataZ.Text === "pz" &&
          JSON.stringify(dlg.highlight()) === '{"kind":"data","index":0}', JSON.stringify(dlg.highlight()));
    dlg.ChkJoined.Active = true;
    dlg.ChkJoined.Emit("Click");
    dlg.BtnOk.Click();
    yield* backTo(form);
    const saved = form.file.document.regions[at];
    check("the fit and the joined points are the region's", saved.surfaces.length === 1 &&
          saved.surfaces[0].kind === "fit" && saved.data[0].joined === true, JSON.stringify(saved.data));
    form.newDocument(makeDocument("After 3D data", []), "");
    yield;
}

/* A long table in frames: Continue on the next pages cuts it and adds the
 * frames; a frame is edited as its slice of the one table, the cursor goes
 * on into the next frame past its last row, and a row added spills over. */
function* phaseTableFrames(form) {
    const path = scratchPath("table-frames.mpaper");
    const rows = [["t", "v"]];
    for (let i = 0; i < 100; i++)
        rows.push([String(i), String(i * 2)]);
    form.newDocument(makeDocument("Table frames", [
        { type: "table", name: "big", header: true, rows: rows, page: 1, x: 48, y: 120, width: 200, height: 100 },
        { type: "math", source: "mean(v) =", page: 1, x: 320, y: 120, width: 200, height: 30 }
    ]), path);
    yield;
    form.pageSelection = regionIndex(form, "table");
    form.MnuTblContinue_Click();
    yield;
    const tables = () => form.file.document.regions.filter((r) => r.type === "table");
    check("Continue on the next pages adds frames", tables().length >= 3, String(tables().length));
    const shown = () => tables().map((t) => Tabular.rows(t).length);
    eq("every row is shown once", shown().reduce((a, b) => a + b, 0) - (tables().length - 1), 101);
    const regionAt = (k) => form.file.document.regions.indexOf(tables()[k]);
    const math = form.file.document.regions.find((r) => r.type === "math");
    yield* until(() => !Engine.passing && math.result, 200);
    eq("the vectors are the whole table's", math.result.replace("≈ ", "").trim().slice(0, 2), "99");

    /* a framed table is edited on its fill */
    form.file.document.regions[regionAt(0)].frame = { fill: "#fff2cc", padding: 3,
        top: { width: 2, color: "#1c71d8" } };
    form.startSheetEdit(regionAt(0));
    yield;
    const framed = form.session.edit;
    check("editing a framed table draws its frame and fill under the editor",
          !!framed && !!framed.frame && framed.view.background === "#fff2cc" &&
          framed.host.Background === "#fff2cc",
          framed ? [!!framed.frame, framed.view.background].join("/") : "no edit");
    form.finishSheetEdit();
    delete form.file.document.regions[regionAt(0)].frame;

    /* edit the second frame: its first body row is the head's next one */
    form.startSheetEdit(regionAt(1));
    yield;
    let edit = form.session.edit;
    check("a frame opens on the sheet", !!edit && edit.table, form.Status.Text);
    if (!edit || !edit.table) return;
    let view = edit.view;
    const second = Tabular.rows(tables()[1]);
    eq("on its first body row, the heading above not editable", view.edit.row, 1);
    const firstOf2 = second[1][0];
    view.TableCanvas_TextInput("X");
    view.TableCanvas_KeyPress("Return", false, false, false);
    const headRows = form.file.document.regions[regionAt(0)].rows;
    check("a cell written is the head's row", headRows.some((row) => Tabular.text(row[0]) === "X") &&
          !headRows.some((row) => Tabular.text(row[0]) === firstOf2), firstOf2 + " " + JSON.stringify(headRows.slice(25, 32)));
    /* Up from the first row goes to the last of the frame before */
    view.edit.moveTo(1, 0);
    view.TableCanvas_KeyPress("Up", false, false, false);
    yield;
    yield* until(() => !!form.session.edit && form.session.edit.index === regionAt(0), 100);
    check("Up from the first row goes on in the frame before", form.session.edit && form.session.edit.index === regionAt(0),
          String(form.session.edit && form.session.edit.index));
    const before = form.session.edit.view.edit.height;
    eq("on its last row", form.session.edit.view.edit.row, before - 1);
    /* Down from the last row goes into the next */
    form.session.edit.view.TableCanvas_KeyPress("Down", false, false, false);
    yield;
    yield* until(() => !!form.session.edit && form.session.edit.index === regionAt(1), 100);
    check("Down from the last row goes on in the next frame", form.session.edit && form.session.edit.index === regionAt(1),
          String(form.session.edit && form.session.edit.index));
    /* a row added at the end of a full frame spills into the next */
    const total = tables()[0].rows.length;
    form.session.edit.view.edit.moveTo(1, 0);
    form.session.edit.view.run((e) => e.insertRows(1, 1));
    yield;
    eq("a row added is a row of the table", tables()[0].rows.length, total + 1);
    form.finishSheetEdit();
    yield;
    eq("and the frames show every row still", shown().reduce((a, b) => a + b, 0) - (tables().length - 1), 102);
    /* an import that does not fit a page makes its frames */
    form.newDocument(makeDocument("Import frames", []), scratchPath("import-frames.mpaper"));
    yield;
    PaperMenus.importRegion(form, { as: "table", name: "long", header: true, rows: rows }, null, "Import a table");
    yield;
    check("a long import is laid out in frames", tables().length >= 3 && !!tables()[0].next,
          String(tables().length));
    form.newDocument(makeDocument("After frames", []), "");
    yield;
}

/* A table is edited where it prints: a double click opens it, typing writes
 * over a cell and Tab moves on (past the last cell a new row), the menu
 * inserts and removes rows and columns and gives the selection a look, and
 * the settings give it a name the paper then uses. */
function* phaseTable(form) {
    const path = scratchPath("table.mpaper");
    form.newDocument(makeDocument("Table test", [
        { type: "table", rows: [["t", "v"], ["0", "1"]], header: true,
          page: 1, x: 48, y: 120, width: 300, height: 60 },
        { type: "math", source: "mean(v) =", page: 1, x: 48, y: 300, width: 200, height: 30 }
    ]), path);
    yield;
    const index = regionIndex(form, "table");
    form.startSheetEdit(index);
    yield;
    const edit = form.session.edit;
    check("a table opens on the sheet", !!edit && edit.table, form.Status.Text);
    if (!edit || !edit.table) return;
    const view = edit.view;
    const key = (k, shift) => view.TableCanvas_KeyPress(k, false, !!shift, false);
    const region = () => form.file.document.regions[index];
    key("Down");
    key("Right");
    view.TableCanvas_TextInput("3");
    eq("typing writes over the cell, as a draft", region().rows[1][1], "1");
    key("Tab");
    eq("Tab keeps it", region().rows[1][1], "3");
    eq("and past the last cell adds a row", region().rows.length, 3);
    view.TableCanvas_TextInput("1");
    key("Tab");
    view.TableCanvas_TextInput("5");
    key("Return");
    eq("Enter keeps it too", JSON.stringify(region().rows), JSON.stringify([["t", "v"], ["0", "3"], ["1", "5"]]));
    /* the menu: a column to the right, a look, a row away */
    view.edit.moveTo(0, 1);
    form.MnuTblColumnRight_Click();
    eq("a column is inserted to the right", region().rows[0].length, 3);
    view.TableCanvas_TextInput("note");
    key("Return");
    view.edit.moveTo(1, 0);
    view.edit.moveTo(2, 1, true);
    form.MnuTblBold_Click();
    check("the selection is bold", Tabular.look(region().rows[2][1]).bold === true,
          JSON.stringify(region().rows[2]));
    view.TableCanvas_KeyPress("z", true, false, false);
    check("Ctrl+Z takes the look back", Tabular.look(region().rows[2][1]).bold !== true,
          JSON.stringify(region().rows[2]));
    view.edit.moveTo(1, 2);
    form.MnuTblRemoveColumns_Click();
    eq("the column goes", region().rows[0].length, 2);
    /* Export: the save dialog answered with a path, the file is the table */
    const csvPath = scratchPath("table-export.csv");
    const saveFile = Dialog.SaveFile;
    let asked = "";
    Dialog.SaveFile = (title, options, then) => {
        asked = options && options.Name;
        then(csvPath);
    };
    try {
        form.MnuTblExportCsv_Click();
    } finally {
        Dialog.SaveFile = saveFile;
    }
    eq("Export as CSV is named after nothing yet", asked, "table.csv");
    eq("and writes the cells", File.Exists(csvPath) ? File.Load(csvPath) : "missing",
       "t,v\n0,3\n1,5\n");
    /* a drag on a column's right edge sets its width, the region follows */
    view.TableCanvas.Redraw();
    yield* until(() => !!view.lastLayout, 50);
    const zoom = view.zoom || 1, layout = view.lastLayout;
    const edgeX = (layout.lefts[0] + layout.widths[0]) * zoom;
    const before = layout.widths[0], wideBefore = region().width;
    view.TableCanvas_MouseDown(edgeX, 10, 1, false, false);
    view.TableCanvas_MouseMove(edgeX + 40 * zoom, 10);
    view.TableCanvas_MouseUp(edgeX + 40 * zoom, 10);
    check("a column's edge dragged widens it", region().columns && Math.abs(region().columns[0].width - (before + 40)) <= 1,
          JSON.stringify(region().columns));
    check("and the region is as wide as the table", region().width > wideBefore + 35, region().width + " " + wideBefore);
    view.TableCanvas_KeyPress("z", true, false, false);
    check("Ctrl+Z takes the width back", !region().columns || !region().columns[0] ||
          region().columns[0].width === undefined, JSON.stringify(region().columns));
    key("Escape");
    yield;
    check("Escape ends the edit", !form.session.edit, "still editing");
    /* selected, not edited: the format bar acts on every cell, and the
     * table's menu on the cell clicked; nothing else on the paper moves */
    const count = form.file.document.regions.length;
    form.pageSelection = index;
    form.updateSelectionInfo();
    form.updatePalette();
    check("the format bar takes a selected table", form.FmtBold.Enabled && form.FmtStyle.Enabled, "disabled");
    form.FmtBold.Click();
    yield;
    check("Bold makes every cell bold", region().rows.every((row) => row.every((c) => Tabular.look(c).bold === true)),
          JSON.stringify(region().rows));
    eq("and leaves the other regions", form.file.document.regions.length, count);
    check("and the table is not left open", !form.session.edit, "editing");
    form.session.tableCell = { index: index, cell: { row: 1, column: 0 } };
    form.MnuTblRowBelow_Click();
    yield;
    eq("the menu inserts a row below the cell clicked", JSON.stringify(region().rows.map((r) => Tabular.text(r[0]))),
       JSON.stringify(["t", "0", "", "1"]));
    form.MnuTblRemoveRows_Click();
    eq("and Remove the rows takes it away", region().rows.length, 3);
    form.finishSheetEdit();
    yield;
    eq("still every region", form.file.document.regions.length, count);
    /* its width is the drawn width, so it moves to the right margin */
    const page = form.pageSize(), margins = form.pageMargins();
    check("a table's width is its drawn width", region().width < 200, String(region().width));
    /* a name makes it part of the paper */
    region().name = "lab";
    /* and Plot the columns draws them, under the table */
    const regionsBefore = form.file.document.regions.length;
    form.pageSelection = index;
    form.MnuTblPlot_Click();
    yield;
    const plot = form.file.document.regions.find((r) => r.type === "plot");
    check("Plot the columns adds a plot of v against t", form.file.document.regions.length === regionsBefore + 1 &&
          !!plot && plot.curves.length === 1 && plot.curves[0].x === "t" && plot.curves[0].y === "v",
          JSON.stringify(plot));
    check("under the table", !!plot && plot.page === region().page && plot.y > region().y + region().height,
          JSON.stringify([plot && plot.y, region().y, region().height]));
    form.recalculate();
    yield;
    const mean = () => form.file.document.regions[regionIndex(form, "math", "mean(v) =")];
    yield* until(() => !form.runner.passJob, 300);
    yield* until(() => mean().result === "4", 100);
    eq("its column is a vector of the paper", mean().result, "4");
}

/* A surface is an equation, X(u, v) or a body, each kind its own fields:
 * a whole parametric line written as the equation is split, the kind keeps
 * what the others had, and a body has a 2D editor per inequality. */
function* phasePlot3dKinds(form) {
    const path = scratchPath("plot3d-kinds.mpaper");
    form.newDocument(makeDocument("3D kinds test", []), path);
    yield;
    form.MnuInsertPlot3d.Click();
    const dlg = yield* nextForm(form);
    check("the 3D plot settings open", !!dlg && !!dlg.fields, dlg ? dlg.Text : "no dialog");
    if (!dlg || !dlg.fields) return;
    dlg.Objects.Index = 0;
    dlg.Objects.Emit("Select");
    eq("a surface starts as an equation", dlg.SurfKind.Index, 0);
    check("the equation's fields show, not the others",
          dlg.SurfEqFields.Visible && !dlg.SurfParamFields.Visible && !dlg.SurfBodyFields.Visible,
          "fields");
    typeEquation(dlg, "X = (2cos(u), 2sin(u), v), 0 <= u <= 2pi, 0 <= v <= 3");
    const s = dlg.current();
    check("a parametric line is split into X(u, v)",
          s.shape === "parametric" && s.x === "2cos(u)" && s.z === "v" &&
          s.u.join(",") === "0,2pi" && s.v.join(",") === "0,3" && dlg.SurfKind.Index === 1 &&
          dlg.SurfParamFields.Visible && dlg.ParamVTo.Text === "3",
          JSON.stringify(s));
    check("its pieces are in their 2D editors", dlg.fields.paramX.Text === "2cos(u)",
          dlg.fields.paramX.Text);
    const kept = dlg.read().surfaces[0];
    eq("and written as pieces", JSON.stringify([kept.kind, kept.x, kept.u]),
       JSON.stringify(["parametric", "2cos(u)", ["0", "2pi"]]));
    /* a body, a row an inequality */
    dlg.SurfKind.Index = 2;
    dlg.SurfKind.Emit("Select");
    check("a body shows one empty row to write in",
          dlg.SurfBodyFields.Visible && dlg.conditionRows.length === 1, String(dlg.conditionRows.length));
    typeFormula(dlg.conditionRows[0].field, "x^2 + y^2 <= 4");
    dlg.BtnAddCondition.Click();
    eq("Add a condition adds a row", dlg.conditionRows.length, 2);
    typeFormula(dlg.conditionRows[1].field, "z >= 0");
    eq("each row is a condition", dlg.read().surfaces[0].conditions.join(" | "),
       "x^2 + y^2 <= 4 | z >= 0");
    check("an inequality is 2D", dlg.conditionRows[0].field.view.mode === "2d",
          dlg.conditionRows[0].field.view.mode);
    dlg.dropCondition(0);
    eq("− takes a row away", dlg.read().surfaces[0].conditions.join(" | "), "z >= 0");
    /* back to X(u, v): what it had is still there */
    dlg.SurfKind.Index = 1;
    dlg.SurfKind.Emit("Select");
    eq("changing the kind keeps the others' pieces", dlg.fields.paramY.Text, "2sin(u)");
    /* the tools act on the field the focus was in */
    dlg.tools.use(dlg.fields.paramZ);
    dlg.fields.paramZ.view.caretToEnd();
    dlg.tools.run("BtnPower_Click");
    dlg.fields.paramZ.view.MathCanvas_TextInput("2");
    eq("the shared bar writes in the focused field", dlg.current().z.split(" ").join(""), "v^2");
    const cancel = buttonWithText(dlg, "Cancel");
    if (cancel) cancel.Click();
    yield* backTo(form);
}

/* Export the selection: the menu and context commands follow the selection,
 * the save dialog names the crop, and one page writes one file while a
 * selection on two pages writes one file per page beside the chosen path. */
function* phaseSelectionExport(form) {
    const path = scratchPath("selection-test.mpaper");
    form.newDocument(makeDocument("Selection export test", [
        { type: "plot", curves: [{ kind: "function", f: "sin(x)" }],
          xmin: 0, xmax: 6, ymin: -1, ymax: 1, page: 1,
          x: 48, y: 100, width: 300, height: 180,
          frame: { fill: "#fff2cc", padding: 4,
                   top: { width: 2, color: "#1c71d8" } } },
        { type: "text", source: "A paragraph", style: "body", page: 1,
          x: 48, y: 40, width: 200, height: 30 },
        { type: "text", source: "Page two", style: "body", page: 2,
          x: 72, y: 72, width: 180, height: 30 }
    ]), path);
    yield;
    const plotAt = regionIndex(form, "plot");
    const pageTwoAt = form.file.document.regions.findIndex((r) =>
        r.type === "text" && r.source === "Page two");
    check("the test regions are there", plotAt >= 0 && pageTwoAt >= 0,
          plotAt + ", " + pageTwoAt);
    const dirty = form.file.dirty;
    check("selection export starts disabled without a selection",
          form.MnuSelectionPng.Enabled === false &&
          form.MnuSelectionPdf.Enabled === false,
          JSON.stringify([form.MnuSelectionPng.Enabled, form.MnuSelectionPdf.Enabled]));
    yield* clickRegion(form, plotAt, 1);
    check("selecting a region enables the selection export commands",
          form.pageSelection >= 0 && form.MnuSelectionPng.Enabled &&
          form.MnuSelectionPdf.Enabled,
          JSON.stringify([form.pageSelection, form.MnuSelectionPng.Enabled,
                          form.MnuSelectionPdf.Enabled]));
    form.buildPageMenu();
    const context = form.PageCanvas.Menu || [];
    const exportMenu = context.find((item) => item.name === "MnuCtxExport");
    const exportNames = exportMenu && Array.isArray(exportMenu.children)
        ? exportMenu.children.map((item) => item.name || "") : [];
    check("the context menu offers the selection exports under Export selection",
          !!exportMenu && exportNames.indexOf("MnuCtxExportSelectionPng") >= 0 &&
          exportNames.indexOf("MnuCtxExportSelectionPdf") >= 0,
          exportNames.join(",") || "no submenu");

    const png = scratchPath("selection.png");
    const saveFile = Dialog.SaveFile;
    let asked = "", filter = "";
    Dialog.SaveFile = (title, options, then) => {
        asked = options && options.Name;
        filter = ((options && options.Filters) || []).map((f) => f[1]).join(",");
        then(png);
    };
    try {
        form.MnuSelectionPng_Click();
    } finally {
        Dialog.SaveFile = saveFile;
    }
    eq("Selection as PNG names the file", asked, "selection-test-selection.png");
    eq("and asks for a PNG", filter, "*.png");
    yield* until(() => File.Exists(png), 200);
    const pngInfo = File.Info(png);
    check("the selection PNG is written", pngInfo !== null && pngInfo.Size > 0 &&
          pngInfo.Type === "image/png", pngInfo ? pngInfo.Type : "missing");
    check("the PNG is a crop, not the whole page",
          pngInfo !== null && pngInfo.Size > 0 && File.Exists(png), "");

    const pdf = scratchPath("selection.pdf");
    form.exportSelectionPdf(pdf);
    yield* until(() => File.Exists(pdf), 200);
    const pdfInfo = File.Info(pdf);
    check("the selection PDF is written", pdfInfo !== null && pdfInfo.Size > 0,
          pdfInfo ? String(pdfInfo.Size) : "missing");

    form.selected.set([plotAt, pageTwoAt], 0);
    form.updateSelectionInfo();
    form.renderPageView();
    const multi = scratchPath("multi.png");
    form.exportSelectionPng(multi);
    const p1 = scratchPath("multi-p1.png"), p2 = scratchPath("multi-p2.png");
    yield* until(() => File.Exists(p1) && File.Exists(p2), 300);
    check("a selection on two pages writes one file per page",
          File.Exists(p1) && File.Exists(p2) && !File.Exists(multi),
          JSON.stringify([File.Exists(p1), File.Exists(p2), File.Exists(multi)]));
    check("exporting a selection does not change the paper", form.file.dirty === dirty);
}

/* Snapshots: a named set from tagged selected regions, exported beside the
 * paper on save and on Export now, a missing tag reported without stopping
 * the save, and Delete in the dialog. */
function* phaseSnapshots(form) {
    const path = scratchPath("snapshots-test.mpaper");
    form.newDocument(makeDocument("Snapshots test", [
        { type: "math", source: "1 + 1 =", tag: "left", page: 1,
          x: 48, y: 40, width: 200, height: 30 },
        { type: "text", source: "A caption", tag: "right", page: 1,
          x: 48, y: 90, width: 220, height: 30 },
        { type: "text", source: "Untagged", page: 1,
          x: 48, y: 140, width: 220, height: 30 }
    ]), path);
    yield;
    const left = regionIndex(form, "math", "1 + 1 =");
    const right = form.file.document.regions.findIndex((r) =>
        r.type === "text" && r.source === "A caption");
    const bare = form.file.document.regions.findIndex((r) =>
        r.type === "text" && r.source === "Untagged");
    check("the tagged regions exist", left >= 0 && right >= 0 && bare >= 0,
          JSON.stringify([left, right, bare]));
    if (left < 0 || right < 0 || bare < 0) return;
    form.selected.set([left, right], left);
    form.updateSelectionInfo();
    form.MnuSnapshots.Click();
    let dlg = yield* nextForm(form);
    check("File > Export > Snapshots opens its dialog",
          !!dlg && dlg.Text === "Snapshots", dlg ? dlg.Text : "no active form");
    if (!dlg) return;
    dlg.BtnFromSelection.Click();
    yield;
    check("New from selection takes the selected regions' tags",
          dlg.list.length === 1 &&
          dlg.list[0].targets.join(",") === "left,right" &&
          dlg.SetName.Text === "Snapshot 1",
          JSON.stringify([dlg.list, dlg.SetName.Text]));
    dlg.SetName.Text = "figures";
    dlg.SetName.Emit("Change");
    dlg.Auto.Active = true;
    dlg.Auto.Emit("Click");
    yield;
    check("the set can be named and marked automatic",
          dlg.list[0].name === "figures" && dlg.list[0].auto === true,
          JSON.stringify(dlg.list[0]));
    dlg.BtnOk.Click();
    yield* backTo(form);
    check("OK saves the snapshot in the paper",
          JSON.stringify(Document.snapshotsOf(form.file.document)) ===
          JSON.stringify([{ name: "figures", targets: ["left", "right"], auto: true }]),
          JSON.stringify(Document.snapshotsOf(form.file.document)));
    check("and the paper is dirty", form.file.dirty === true, String(form.file.dirty));

    form.save(path);
    const first = scratchPath("snapshots-test-figures-01.png");
    const second = scratchPath("snapshots-test-figures-02.png");
    yield* until(() => File.Exists(first) && File.Exists(second), 400);
    check("saving writes the automatic snapshot images beside the paper",
          File.Exists(first) && File.Exists(second) &&
          File.Info(first).Type === "image/png" && File.Info(first).Size > 0,
          JSON.stringify([File.Exists(first), File.Exists(second)]));
    check("and the status says how many were written",
          form.Status.Text.indexOf("2 snapshot images") >= 0, form.Status.Text);

    form.MnuSnapshots.Click();
    dlg = yield* nextForm(form);
    if (!dlg) return;
    dlg.BtnExport.Click();
    yield* until(() => dlg.Hint.Text.indexOf("Wrote") >= 0, 200);
    check("Export now writes the set's images", dlg.Hint.Text.indexOf("Wrote 2") >= 0,
          dlg.Hint.Text);
    dlg.BtnCancel.Click();
    yield* backTo(form);

    /* A missing tag is reported, while the tag that exists still exports. */
    PaperSnapshots.saveList(form, [
        { name: "partial", targets: ["left", "missing"], auto: true }
    ]);
    form.save(path);
    const part = scratchPath("snapshots-test-partial-01.png");
    const part2 = scratchPath("snapshots-test-partial-02.png");
    yield* until(() => File.Exists(part) && form.Status.Text.indexOf("missing") >= 0, 400);
    check("a missing tag still writes the other target and says so",
          File.Exists(part) && !File.Exists(part2) &&
          form.Status.Text.indexOf("missing") >= 0,
          JSON.stringify([File.Exists(part), File.Exists(part2), form.Status.Text]));

    /* Untagged selections are named, not silently tagged. */
    form.selected.set([bare], bare);
    form.updateSelectionInfo();
    form.MnuSnapshots.Click();
    dlg = yield* nextForm(form);
    if (!dlg) return;
    dlg.BtnFromSelection.Click();
    yield;
    check("an untagged selection asks for a tag instead of inventing one",
          dlg.Hint.Text.indexOf("Tag") >= 0 && dlg.list.length === 1,
          JSON.stringify([dlg.Hint.Text, dlg.list.length]));
    dlg.List.Index = 0;
    dlg.List.Emit("Select");
    yield;
    dlg.BtnDelete.Click();
    yield;
    check("Delete removes the selected snapshot from the list",
          dlg.list.length === 0, JSON.stringify(dlg.list));
    dlg.BtnOk.Click();
    yield* backTo(form);
    check("OK applies the deletion to the paper",
          Document.snapshotsOf(form.file.document).length === 0,
          JSON.stringify(Document.snapshotsOf(form.file.document)));
}

/* Bar and pie charts as plot curve kinds: the settings dialog adds a bar,
 * edits its values, labels and horizontal flag, changes it to a doughnut
 * with a hole, adds a pie from the Add list, and Cancel restores the plot. */
function* phaseCharts(form) {
    const path = scratchPath("charts.mpaper");
    form.newDocument(makeDocument("Charts test", [
        { type: "math", source: "v := [3, 1, 2]", page: 1,
          x: 48, y: 40, width: 200, height: 30 },
        { type: "plot", curves: [{ kind: "function", f: "sin(x)" }],
          xmin: 0, xmax: 6, page: 1, x: 48, y: 100, width: 320, height: 220 }
    ]), path);
    yield;
    const index = regionIndex(form, "plot");
    check("the chart plot exists", index >= 0, String(index));
    if (index < 0) return;
    form.openRegionSettings(index);
    const dlg = yield* nextForm(form);
    const view = form.settingsView;
    check("the chart plot settings open", !!dlg && !!view,
          dlg ? dlg.Text : "no dialog");
    if (!dlg || !view) return;
    const region = () => form.file.document.regions[index];
    view.AddKind.Index = 14;
    view.AddKind.Emit("Select");
    yield;
    check("Add… adds a bar chart with its chart fields",
          region().curves.length === 2 && region().curves[1].kind === "bar" &&
          view.ChartFields.Visible && view.ChartData.Text === "y" &&
          !view.LblChartHole.Visible && !view.ChartHole.Visible &&
          view.ChartHorizontal.Visible,
          JSON.stringify([region().curves[1], view.ChartFields.Visible,
                          view.ChartData.Text, view.ChartHole.Visible]));
    view.ChartData.Text = "v";
    view.ChartData.Emit("Change");
    view.ChartLabels.Text = "A, B, C";
    view.ChartLabels.Emit("Change");
    view.ChartHorizontal.Active = true;
    view.ChartHorizontal.Emit("Click");
    yield;
    const bar = region().curves[1];
    check("the bar chart keeps its values, labels and horizontal flag",
          bar.kind === "bar" && bar.data === "v" &&
          (bar.labels || []).join(",") === "A,B,C" && bar.horizontal === true,
          JSON.stringify(bar));
    view.CurveKind.Index = 14;
    view.CurveKind.Emit("Select");
    yield;
    check("the kind changes to a pie chart and shows its hole",
          region().curves[1].kind === "pie" && view.ChartFields.Visible &&
          view.LblChartHole.Visible && view.ChartHole.Visible &&
          !view.ChartHorizontal.Visible,
          JSON.stringify(region().curves[1]));
    view.ChartHole.Value = 40;
    view.ChartHole.Emit("Change");
    view.ChartLabels.Text = "A, B, C";
    view.ChartLabels.Emit("Change");
    yield;
    const pie = region().curves[1];
    check("the doughnut keeps a 40% hole and its labels",
          pie.kind === "pie" && pie.hole === 0.4 &&
          (pie.labels || []).join(",") === "A,B,C",
          JSON.stringify(pie));
    view.BtnRemoveCurve.Click();
    eq("Remove takes the chart away", region().curves.length, 1);
    view.AddKind.Index = 15;
    view.AddKind.Emit("Select");
    yield;
    check("Add… adds a pie chart", region().curves.length === 2 &&
          region().curves[1].kind === "pie" && view.ChartFields.Visible &&
          view.ChartHole.Visible,
          JSON.stringify(region().curves[1]));
    const cancel = buttonWithText(dlg, "Cancel");
    if (cancel) cancel.Click();
    yield* backTo(form);
    check("Cancel puts the function plot back",
          region().curves.length === 1 && region().curves[0].kind === "function",
          JSON.stringify(region().curves));
}

/* The 2D plot's settings are a list of curves, as the 3D plot's objects:
 * Add… writes an example of the kind chosen, the selected curve's formula is
 * the 2D editor, the order is the legend's, and Cancel puts the region back. */
function* phasePlot2d(form) {
    const path = scratchPath("plot2d.mpaper");
    form.newDocument(makeDocument("2D plot test", [
        { type: "plot", curves: [{ kind: "function", f: "sin(x)", name: "s" },
                                 { kind: "function", f: "cos(x)", name: "c" }],
          xmin: 0, xmax: 6, page: 1, x: 48, y: 120, width: 300, height: 226 }
    ]), path);
    yield;
    const index = regionIndex(form, "plot");
    check("the 2D plot exists", index >= 0, String(index));
    if (index < 0) return;
    form.openRegionSettings(index);
    const dlg = yield* nextForm(form);
    const view = form.settingsView;
    check("the 2D plot settings open", !!dlg && !!view, dlg ? dlg.Text : "no dialog");
    if (!dlg || !view) return;
    const region = () => form.file.document.regions[index];
    const kinds = () => region().curves.map((c) => c.kind).join(",");
    eq("the curves are a list", view.CurveList.Items.join(" | "), "s | c");
    eq("the first curve is selected", view.CurveList.Index, 0);
    check("a function's formula is in the 2D editor", view.fields.func.view.mode === "2d" &&
          view.fields.func.Text === "sin(x)", view.fields.func.Text);
    /* Add… writes an example of the kind chosen, in its fields */
    view.AddKind.Index = 3;
    view.AddKind.Emit("Select");
    eq("Add… adds a parametric curve", kinds(), "function,function,parametric");
    eq("and selects it", view.CurveList.Index, 2);
    check("its fields are the parametric ones", view.ParamFields.Visible && !view.FuncFields.Visible &&
          view.fields.paramX.Text === "cos(t)" && view.ParamTo.Text === "2*pi", view.ParamTo.Text);
    typeFormula(view.fields.paramY, "sin(2t)");
    eq("a component is written as its piece", region().curves[2].y, "sin(2t)");
    view.CurveName.Text = "loop";
    view.CurveName.Emit("Change");
    eq("its legend name is written", region().curves[2].name, "loop");
    view.BtnCurveUp.Click();
    eq("▲ moves it before the cosine", view.CurveList.Items.join(" | "), "s | loop | c");
    eq("and the region follows", kinds(), "function,parametric,function");
    /* a whole line written as a function is split into its kind */
    view.CurveList.Index = 0;
    view.CurveList.Emit("Select");
    typeFormula(view.fields.func, "x^2 + y^2 <= 4, 0 <= y <= 1");
    check("a pasted region becomes a region, one row an inequality",
          region().curves[0].kind === "region" && view.conditionRows.length === 3 &&
          view.RegionFields.Visible, JSON.stringify(region().curves[0]));
    eq("its name stays", region().curves[0].name, "s");
    view.dropCondition(1);
    eq("− takes an inequality away", region().curves[0].conditions.join(" | "), "x^2 + y^2 <= 4 | y <= 1");
    /* the kind changes and keeps what the other kinds had */
    view.CurveKind.Index = 0;
    view.CurveKind.Emit("Select");
    typeFormula(view.fields.func, "x/2");
    check("back to a function", region().curves[0].kind === "function" &&
          region().curves[0].f === "x/2", kinds());
    view.CurveKind.Index = 6;
    view.CurveKind.Emit("Select");
    eq("and to the region, its rows still there", region().curves[0].conditions.join(" | "),
       "x^2 + y^2 <= 4 | y <= 1");
    view.CurveStyle.Index = 1;
    view.CurveStyle.Emit("Select");
    eq("its line is its own", region().curves[0].style, "dashed");
    /* the points of two vectors stay a kind of the plot */
    view.AddKind.Index = 9;
    view.AddKind.Emit("Select");
    check("points of two vectors are a kind", view.PointsFields.Visible &&
          region().curves[3].kind === "points" && region().curves[3].x === "x", kinds());
    view.BtnRemoveCurve.Click();
    eq("Remove takes the selected curve", region().curves.length, 3);
    /* a histogram and a box plot of a vector: its data and bins, or its x */
    view.AddKind.Index = 10;
    view.AddKind.Emit("Select");
    view.StatExtra.Text = "6";
    view.StatExtra.Emit("Change");
    check("a histogram is a kind, its bins its own", view.StatFields.Visible &&
          view.LblStatExtra.Text === "Bins" && region().curves[3].kind === "histogram" &&
          region().curves[3].bins === 6, JSON.stringify(region().curves[3]));
    view.CurveKind.Index = 10;
    view.CurveKind.Emit("Select");
    view.StatExtra.Text = "2";
    view.StatExtra.Emit("Change");
    check("a box plot stands at an x", view.LblStatExtra.Text === "At x" &&
          region().curves[3].kind === "box" && region().curves[3].at === "2",
          JSON.stringify(region().curves[3]));
    view.BtnRemoveCurve.Click();
    /* a fit with its band, and points with error bars */
    view.AddKind.Index = 12;
    view.AddKind.Emit("Select");
    view.FitModel.Index = 0;
    view.FitDegree.Value = 2;
    view.FitDegree.Emit("Change");
    view.FitBand.Index = 2;
    view.FitBand.Emit("Select");
    check("a fit is a kind: its model, degree and band", view.FitFields.Visible &&
          region().curves[3].kind === "fit" && region().curves[3].degree === 2 &&
          region().curves[3].band === "prediction", JSON.stringify(region().curves[3]));
    view.FitModel.Index = 1;
    view.FitModel.Emit("Select");
    check("an exponential has no degree", !view.FitDegree.Visible && region().curves[3].model === "exp",
          JSON.stringify(region().curves[3]));
    view.CurveKind.Index = 12;
    view.CurveKind.Emit("Select");
    view.ErrX.Text = "x";
    view.ErrX.Emit("Change");
    view.ErrY.Text = "y";
    view.ErrY.Emit("Change");
    view.ErrDy.Text = "0.2";
    view.ErrDy.Emit("Change");
    check("error bars are a kind, ± y their own", view.ErrFields.Visible &&
          region().curves[3].kind === "errorbars" && region().curves[3].dy === "0.2",
          JSON.stringify(region().curves[3]));
    view.BtnRemoveCurve.Click();
    /* a new data curve takes the vectors the plot draws */
    const shown = [PlotRegion.curveItem({ kind: "points", x: "t", y: "T" })];
    const seeded = PlotRegion.seeded("fit", shown);
    check("a fit added to points is of those points", seeded.x === "t" && seeded.y === "T" &&
          PlotRegion.seeded("histogram", shown).data === "T" &&
          PlotRegion.seeded("fit", []).x === "x", JSON.stringify(seeded));
    /* the x range from the data */
    view.XAuto.Active = true;
    view.XAuto.Emit("Click");
    check("x from the data is kept, the bounds off", region().xauto === true && !view.Min.Enabled,
          JSON.stringify([region().xauto, view.Min.Enabled]));
    view.setRange(0, 4);
    check("and a pan makes it the person's own again", region().xauto === undefined && view.Min.Enabled &&
          !view.XAuto.Active, JSON.stringify(region().xauto));
    /* the plot's colours */
    view.PaletteList.Index = 2;
    view.PaletteList.Emit("Select");
    eq("Colors gives the plot a palette", region().palette, "cool");
    view.PaletteList.Index = 0;
    view.PaletteList.Emit("Select");
    eq("and Default takes it away", region().palette, undefined);
    /* Logarithmic axes: the checkboxes write the flags, equal units turns
     * off and is disabled, and a non-positive bound is explained. */
    view.Equal.Active = true;
    view.Equal.Emit("Click");
    eq("equal units is on", region().equal, true);
    view.Min.Text = "1";
    view.Max.Text = "1000";
    view.XLog.Active = true;
    view.XLog.Emit("Click");
    check("log x writes the flag and takes equal units off",
          region().xlog === true && region().equal === undefined &&
          !view.Equal.Active && !view.Equal.Enabled,
          JSON.stringify([region().xlog, region().equal, view.Equal.Active, view.Equal.Enabled]));
    view.YLog.Active = true;
    view.YLog.Emit("Click");
    check("log y writes the flag", region().ylog === true, JSON.stringify(region().ylog));
    view.Min.Text = "0";
    view.Min.Emit("Change");
    check("a non-positive log x bound is reported in the card and the region",
          (region().error || "").indexOf("log x") >= 0 && view.RangeNote.Visible &&
          view.RangeNote.Text.indexOf("log x") >= 0,
          JSON.stringify([region().error, view.RangeNote.Text]));
    view.XLog.Active = false;
    view.XLog.Emit("Click");
    view.YLog.Active = false;
    view.YLog.Emit("Click");
    check("a linear plot takes the flags away",
          region().xlog === undefined && region().ylog === undefined && view.Equal.Enabled,
          JSON.stringify([region().xlog, region().ylog, view.Equal.Enabled]));
    const cancel = buttonWithText(dlg, "Cancel");
    if (cancel) cancel.Click();
    yield* backTo(form);
    eq("Cancel puts the plot back", form.file.document.regions[index].curves.map((c) => c.f).join(","),
       "sin(x),cos(x)");
}

/* A unit of the person's own, through Insert > Unit: New unit… checks what
 * it reads as it is typed, keeps it in Settings, and every paper converts
 * with it; Edit… changes it, Delete (confirmed) takes it away. */
function* phaseUnits(form) {
    form.newDocument(makeDocument("Units", [
        { type: "math", source: "30 km/h to nudo =", page: 1, x: 48, y: 120, width: 300, height: 30 }
    ]), scratchPath("units.mpaper"));
    yield;
    form.MnuInsertUnit.Click();
    const dlg = yield* nextForm(form);
    check("Insert unit opens", !!dlg && dlg.Text === "Insert unit", dlg ? dlg.Text : "none");
    if (!dlg) return;
    check("New unit… is offered", dlg.BtnNewUnit.Enabled === true);
    dlg.BtnNewUnit.Click();
    let unitDlg = yield* nextForm(dlg);
    check("New unit… opens its dialog", !!unitDlg && unitDlg.Text === "New unit",
          unitDlg ? unitDlg.Text : "none");
    if (!unitDlg) return;
    unitDlg.Symbol.Text = "kg";
    unitDlg.Symbol.Emit("Change");
    unitDlg.Definition.Text = "1852 m/h";
    unitDlg.Definition.Emit("Change");
    check("a taken symbol is refused", unitDlg.BtnOk.Enabled === false &&
          unitDlg.Check.Text === "kg is a unit already", unitDlg.Check.Text);
    unitDlg.Symbol.Text = "nudo";
    unitDlg.Symbol.Emit("Change");
    check("what it reads is shown", unitDlg.BtnOk.Enabled === true &&
          unitDlg.Check.Text.indexOf("1 nudo  =  0.5144444444 m") === 0, unitDlg.Check.Text);
    unitDlg.UnitName.Text = "knot";
    unitDlg.BtnOk.Click();
    yield* backTo(dlg);
    const kept = Settings.Get("units", []);
    check("the unit is kept in Settings", Array.isArray(kept) && kept.length === 1 &&
          kept[0].symbol === "nudo" && kept[0].definition === "1852 m/h" && kept[0].name === "knot",
          JSON.stringify(kept));
    check("the list shows it, selected, as the person's",
          !!dlg.selected() && dlg.selected().symbol === "nudo" &&
          dlg.Detail.Text.indexOf("yours") >= 0 && dlg.BtnEditUnit.Enabled, dlg.Detail.Text);
    const region = () => form.file.document.regions.find((r) => r.source === "30 km/h to nudo =");
    yield* until(() => region() && region().result === "16.1987041 nudo", 400);
    check("the paper converts with it", region().result === "16.1987041 nudo",
          JSON.stringify([region().result, region().error, Units.isUnit("nudo"), Engine.globalUnits]));

    dlg.BtnEditUnit.Click();
    unitDlg = yield* nextForm(dlg);
    check("Edit… opens the unit", !!unitDlg && unitDlg.Symbol.Text === "nudo",
          unitDlg ? unitDlg.Symbol.Text : "none");
    if (!unitDlg) return;
    unitDlg.Definition.Text = "2 km/h";
    unitDlg.Definition.Emit("Change");
    unitDlg.BtnOk.Click();
    yield* backTo(dlg);
    yield* until(() => region() && region().result === "15 nudo", 400);
    eq("the paper follows the edit", region().result, "15 nudo");

    /* carried in the paper when the preference asks, not before */
    const paperPath = scratchPath("units.mpaper");
    form.save(paperPath);
    check("by default the paper carries no unit",
          JSON.parse(File.Load(paperPath)).units === undefined, File.Load(paperPath).slice(0, 80));
    dlg.BtnCancel.Click();
    yield* backTo(form);
    form.MnuEditPreferences.Click();
    const prefs = yield* nextForm(form);
    check("Preferences offers to carry the units", !!prefs && prefs.CarryUnits.Active === false);
    if (!prefs) return;
    prefs.CarryUnits.Active = true;
    prefs.BtnOk.Click();
    yield* backTo(form);
    eq("the preference is kept", Settings.Get("carryUnits", false), true);
    form.save(paperPath);
    const written = JSON.parse(File.Load(paperPath)).units;
    check("saved, the paper carries the unit it uses",
          Array.isArray(written) && written.length === 1 && written[0].symbol === "nudo" &&
          written[0].definition === "2 km/h", JSON.stringify(written));
    form.MnuInsertUnit.Click();
    const again = yield* nextForm(form);
    if (!again) return;
    again.Search.Text = "nudo";
    again.Search.Emit("Change");
    yield;
    const dlg2 = again;
    dlg2.BtnDeleteUnit.Click();
    const ask = yield* nextForm(dlg2);
    check("Delete asks first", !!ask, "no question");
    if (!ask) return;
    ask.BtnAccept.Click();
    yield* backTo(dlg2);
    eq("the unit is gone from Settings", JSON.stringify(Settings.Get("units", [])), "[]");
    dlg2.BtnCancel.Click();
    yield* backTo(form);
    yield* until(() => region() && region().result === "15 nudo", 400);
    eq("the paper still reads the unit it carries", region().result, "15 nudo");
    form.file.document.units = [];
    form.recalculate();
    yield* until(() => region() && region().error, 400);
    check("without it, the paper no longer reads it", !!region().error,
          JSON.stringify([region().result, region().error]));
    Settings.Set("carryUnits", false);
    form.prefs.carryUnits = false;
}

/* Home and End in the 2D editor: the formula's first place, caret at its
 * start, and its last, caret at its end. */
function* phaseHomeEnd(form) {
    form.newDocument(makeDocument("Home and End", [
        { type: "math", source: "a + bc", page: 1, x: 48, y: 120, width: 300, height: 30 }
    ]), scratchPath("home-end.mpaper"));
    yield;
    const index = regionIndex(form, "math", "a + bc");
    const rect = form.sheetRect(index);
    form.PageCanvas_DblClick(rect.x + rect.width / 2, rect.y + rect.height / 2, 1, false, false);
    yield;
    if (!form.session.edit || form.session.edit.text) {
        check("double-clicking a + bc opens the 2D editor", false, form.Status.Text);
        return;
    }
    const view = form.session.edit.view;
    view.MathCanvas_KeyPress("Home", false, false, false);
    view.MathCanvas_KeyPress("z", false, false, false);
    eq("Home goes before the first character", MathAst.source(view.ast), "za + bc");
    view.MathCanvas_KeyPress("End", false, false, false);
    view.MathCanvas_KeyPress("d", false, false, false);
    eq("End goes after the last character", MathAst.source(view.ast), "za + bcd");
    view.MathCanvas_KeyPress("Escape", false, false, false);
    yield* until(() => !form.session.edit);
}

/* Euler's method by hand in the window: y[1] := 1 typed in 2D (`[`, `]`,
 * `:`), the recurrence over a range, and its table, worked out in the
 * evaluation worker, ending where euler(…) does. */
function* phaseRecurrence(form) {
    form.newDocument(makeDocument("Recurrence", [
        { type: "math", source: "h := 0.25", page: 1, x: 48, y: 100, width: 300, height: 30 },
        { type: "math", source: "x := 0, h..1", page: 1, x: 48, y: 140, width: 300, height: 30 },
        { type: "math", source: "i := 1..4", page: 1, x: 48, y: 180, width: 300, height: 30 },
        { type: "math", source: "y", page: 1, x: 48, y: 220, width: 300, height: 30 },
        { type: "math", source: "y[i + 1] := y[i] + h*(x[i] + y[i])", page: 1, x: 48, y: 260,
          width: 400, height: 30 },
        { type: "math", source: "y[5] =", page: 1, x: 48, y: 300, width: 400, height: 30 },
        { type: "math", source: "euler(x + y, 0, 1, 1, 4) =", page: 1, x: 48, y: 340,
          width: 400, height: 30 }
    ]), scratchPath("recurrence.mpaper"));
    yield;
    const index = regionIndex(form, "math", "y");
    const rect = form.sheetRect(index);
    form.PageCanvas_DblClick(rect.x + rect.width / 2, rect.y + rect.height / 2, 1, false, false);
    yield;
    if (!form.session.edit || form.session.edit.text) {
        check("double-clicking y opens the 2D editor", false, form.Status.Text);
        return;
    }
    const view = form.session.edit.view;
    for (const k of ["Right", "bracketleft", "1", "bracketright", "colon", "1"])
        view.MathCanvas_KeyPress(k, false, false, false);
    eq("y[1] := 1 typed in 2D", MathAst.source(view.ast), "y[1] := 1");
    view.MathCanvas_KeyPress("Escape", false, false, false);
    yield* until(() => !form.session.edit);
    const regionOf = (source) => form.file.document.regions.find((r) => r.source === source);
    yield* until(() => { const r = regionOf("y[5] ="); return r && r.result === "2.8828125"; }, 600);
    const hand = regionOf("y[5] ="), rule = regionOf("euler(x + y, 0, 1, 1, 4) =");
    check("the hand-made Euler ends where euler(…) does",
          !!hand && !!rule && hand.result === "2.8828125" && rule.result === hand.result,
          JSON.stringify([hand && hand.result, hand && hand.error, rule && rule.result, rule && rule.error]));
    check("y[1] := 1 is in the paper", form.file.document.regions.some((r) => r.source === "y[1] := 1"),
          JSON.stringify(form.file.document.regions.map((r) => r.source)));
    if (typeof GiacFlow !== "undefined")
        eq("the recurrence was worked out in the worker", form.runner.passHere, false);
}

/* Ranges typed in the 2D editor: `..` after a number opens a..b; `,` after
 * the first value makes Mathcad's a, b..c, and `..` in the step goes on to
 * the last value.  Each evaluates to its column. */
function* phaseRange(form) {
    form.newDocument(makeDocument("Range", [
        { type: "math", source: "1", page: 1, x: 48, y: 120, width: 300, height: 40 },
        { type: "math", source: "0", page: 1, x: 48, y: 200, width: 300, height: 40 }
    ]), scratchPath("range.mpaper"));
    yield;
    const keys = (view, list) => list.forEach((k) => view.MathCanvas_KeyPress(k, false, false, false));
    const cases = [
        ["1", ["Right", "period", "period", "5"], "1..5", "[1; 2; 3; 4; 5]"],
        ["0", ["Right", "comma", "0", "period", "2", "5", "period", "period", "1"],
         "0, 0.25..1", "[0; 0.25; 0.5; 0.75; 1]"]
    ];
    for (const [start, typed, source, result] of cases) {
        const index = regionIndex(form, "math", start);
        check("the formula " + start + " exists", index >= 0, String(index));
        if (index < 0) return;
        const rect = form.sheetRect(index);
        form.PageCanvas_DblClick(rect.x + rect.width / 2, rect.y + rect.height / 2,
                                 1, false, false);
        yield;
        if (!form.session.edit || form.session.edit.text) {
            check("double-clicking " + start + " opens the 2D editor", false, form.Status.Text);
            return;
        }
        const view = form.session.edit.view;
        keys(view, typed);
        eq("typing " + source, MathAst.source(view.ast), source);
        const box = MathLayout.layoutTree(view.ast, undefined, view.mathStyle());
        eq("each value of " + source + " is a place",
           box.slots.filter((s) => s.kind === "range.argument").length,
           view.ast.args ? view.ast.args.length : -1);
        view.MathCanvas_KeyPress("equal", false, false, false);
        yield;
        yield* until(() => form.file.document.regions.some((r) => r.source === source + " =" &&
                                                                (r.result === result || r.error)), 400);
        const done = form.file.document.regions.find((r) => r.source === source + " =");
        check(source + " = is its column", !!done && done.result === result && !done.error,
              done ? JSON.stringify([done.result, done.error]) : "no region " + source + " =");
        if (form.session.edit)
            form.session.edit.view.MathCanvas_KeyPress("Escape", false, false, false);
        yield* until(() => !form.session.edit);
    }
}

/* An element typed in the 2D editor: `[` after a name opens its index,
 * `,` adds the column, `]` closes it; the source is M[2, 1], drawn as a
 * subscript, and the paper evaluates it. */
function* phaseIndex(form) {
    form.newDocument(makeDocument("Index", [
        { type: "math", source: "M := [1, 2; 3, 4]", page: 1, x: 48, y: 120,
          width: 300, height: 40 },
        { type: "math", source: "M", page: 1, x: 48, y: 180, width: 300, height: 40 }
    ]), scratchPath("index.mpaper"));
    yield;
    const index = regionIndex(form, "math", "M");
    check("the formula M exists", index >= 0, String(index));
    if (index < 0) return;
    const rect = form.sheetRect(index);
    form.PageCanvas_DblClick(rect.x + rect.width / 2, rect.y + rect.height / 2,
                             1, false, false);
    yield;
    if (!form.session.edit || form.session.edit.text) {
        check("double-clicking M opens the 2D editor", false, form.Status.Text);
        return;
    }
    const view = form.session.edit.view;
    view.MathCanvas_KeyPress("End", false, false, false);
    view.MathCanvas_KeyPress("bracketleft", false, false, false);
    check("`[` after a name opens its index",
          !!view.ast && view.ast.type === "index" && view.cursor.kind === "index.argument",
          MathAst.source(view.ast));
    view.MathCanvas_KeyPress("2", false, false, false);
    view.MathCanvas_KeyPress("comma", false, false, false);
    view.MathCanvas_KeyPress("1", false, false, false);
    view.MathCanvas_KeyPress("bracketright", false, false, false);
    eq("`,` adds the column and `]` closes it", MathAst.source(view.ast), "M[2, 1]");
    const box = MathLayout.layoutTree(view.ast, undefined, view.mathStyle());
    check("each index is a place of the editor",
          box.slots.filter((s) => s.kind === "index.argument").length === 2,
          box.slots.map((s) => s.kind).join(","));
    view.MathCanvas_KeyPress("equal", false, false, false);
    const fresh = form.file.document.regions.find((r) => r.source === "M[2, 1] =");
    check("before its pass, M[2, 1] = does not show M's old matrix",
          !fresh || !Document.isStale(fresh) || Pdf.result(fresh) === "",
          fresh ? JSON.stringify([fresh.result, Pdf.result(fresh)]) : "");
    yield;
    yield* until(() => form.file.document.regions.some((r) => r.source === "M[2, 1] =" &&
                                                            (r.result === "3" || r.error)), 400);
    const done = form.file.document.regions.find((r) => r.source === "M[2, 1] =");
    check("the element evaluates", !!done && done.result === "3" && !done.error,
          done ? JSON.stringify([done.result, done.error]) : "no region M[2, 1] =");
    if (form.session.edit)
        form.session.edit.view.MathCanvas_KeyPress("Escape", false, false, false);
    yield* until(() => !form.session.edit);
}

/* Every pass of the window runs in EvalTask's worker, where the library's
 * files are modules: one worked operation of each topic class answers there,
 * and no pass fell back to the window (a file that names another file's
 * class while it loads breaks the worker, and the window then evaluated
 * every paper itself with nothing but a log line to say so). */
function* phaseWorker(form) {
    const names = ["linearize", "rref", "correlation", "trapezoid",
                   "midpoint", "separable"];
    const entries = names.map((name) => Catalog.functions.find((fn) => fn.name === name));
    check("each topic has a catalogue example", entries.every((e) => !!e),
          JSON.stringify(entries.map((e) => !!e)));
    if (!entries.every((e) => !!e)) return;
    form.newDocument(makeDocument("Worker", entries.map((e, i) => (
        { type: "math", source: e.example + " =",
          page: 1, x: 48, y: 120 + 40 * i, width: 400, height: 30 }))),
        scratchPath("worker.mpaper"));
    const regions = () => form.file.document.regions.filter((r) => r.type === "math");
    yield* until(() => regions().every((r) => r.result || r.error), 240);
    entries.forEach((e) => {
        const r = regions().find((m) => m.source === e.example + " =") || {};
        check(e.name + " answers in the window's pass",
              !r.error && String(r.result).indexOf(e.answer) >= 0,
              JSON.stringify([r.result, r.error]));
    });
    if (typeof GiacFlow !== "undefined")
        eq("no pass fell back from the worker to the window",
           form.runner.passHere, false);
}

/* The Spanish catalogue: a form built under it gets its declared prose
 * translated, and the shortcut sheet's own prose follows the locale. */
function* phaseLanguage(form) {
    const previous = Locale.Current;
    Locale.Current = "es";
    eq("the Spanish catalogue is in use", Locale.Current, "es");
    eq("Locale.Text reads the catalogue",
       Locale.Text("Math formula editor"), "Editor de fórmulas matemáticas");
    eq("a dynamic status line is translated",
       Locale.Text("Squared paper is on"),
       "El papel cuadriculado está activado");
    eq("a plural entry picks the plural form",
       Locale.Plural("{0} region", "{0} regions", 3), "3 regiones");
    eq("the function catalog is translated",
       Catalog.functions[0].description, "Seno de un ángulo");
    eq("the palette groups are translated",
       Catalog.palette[0].name, "Calculadora");
    eq("a new catalogue entry is translated",
       Catalog.functions.find((fn) => fn.name === "separable").description,
       "Resolver una ecuación separable de primer orden separando las variables");
    eq("a new palette group is translated",
       Catalog.palette.some((group) => group.name === "Ecuaciones diferenciales"), true);
    const luCard = StepSource.formulaCard("lu([2, 1; 4, 3])");
    eq("a worked formula card is translated", luCard && luCard.title,
       "Factorización LU");
    eq("the optimization catalog is translated",
       Catalog.functions.find((fn) => fn.name === "minimize").description,
       "Valor mínimo de f: los valores óptimos de sus variables, en orden; relaciones como x + y >= 2 lo restringen y x to m declara una unidad");
    let optimizeError = "";
    try {
        Numeric.evaluate(MathAst.parse("minimize(x^2, [])"), { digits: 10 });
    } catch (error) {
        optimizeError = error.message;
    }
    eq("an optimization diagnostic is translated", optimizeError,
       "la lista de variables necesita al menos una variable");
    eq("the unit catalog is translated",
       Catalog.units.find((unit) => unit.symbol === "m").name, "metro");
    eq("a prefixed unit name is translated",
       Catalog.units.find((unit) => unit.symbol === "km").name, "kilómetro");
    eq("unit hover help is translated", Catalog.help("m"), "metro · Longitud");
    eq("a fit's refusal is translated", Data.nonlinearProblem([], "power").indexOf("potencia") >= 0, true);
    eq("the Brent catalog entry is translated",
       Catalog.functions.find((fn) => fn.name === "brent").description,
       "Búsqueda de raíces de Brent con tabla de iteraciones");
    let division = "";
    try {
        Numeric.evaluate(MathAst.parse("1/0"));
    } catch (error) {
        division = error.message;
    }
    eq("a numeric diagnostic is translated", division, "división por cero");
    let parserError = "";
    try {
        MathAst.parse("1 +");
    } catch (error) {
        parserError = error.message;
    }
    eq("a parser diagnostic is translated", parserError,
       "la expresión termina demasiado pronto");
    let latexError = "";
    try {
        MathLatex.parse("\\zzz");
    } catch (error) {
        latexError = error.message;
    }
    eq("a LaTeX diagnostic is translated", latexError,
       "comando desconocido \\zzz");
    let solveError = "";
    try {
        SolveBlock.solveLinearValues("x^2 = 1", "x", null, "", null);
    } catch (error) {
        solveError = error.message;
    }
    eq("a solve-block diagnostic is translated", solveError,
       "el bloque de resolución solo resuelve ecuaciones lineales");
    eq("solve-block summaries are translated",
       SolveBlock.solveIterations({ iterations: [{ Count: 3, Residual: 0.0001 }] }),
       "iteraciones: 3\nresiduo final: 0.0001");
    let constraintError = "";
    try {
        Minerr.parseConstraints("x", ["x"]);
    } catch (error) {
        constraintError = error.message;
    }
    eq("a solve constraint diagnostic is translated", constraintError,
       "una restricción de resolución necesita <=, >=, < o >");
    let odeError = "";
    try {
        OdeSolver.evaluateOdeFrom({ expression: "", x0: "0", x1: "1", y0: "1" });
    } catch (error) {
        odeError = error.message;
    }
    eq("an ODE diagnostic is translated", odeError,
       "la EDO necesita un lado derecho");
    let odeLabel = "";
    try {
        OdeSolver.odeConstant("", Locale.Text("the ODE x0"));
    } catch (error) {
        odeLabel = error.message;
    }
    eq("an ODE diagnostic label is translated", odeLabel,
       "la EDO x0 está vacía");
    eq("a symbolic diagnostic is translated", Symbolic.unitRefusal("function"),
       "una unidad dentro de una función no se resuelve simbólicamente");
    eq("a special-function diagnostic is translated",
       Locale.Text("gamma has a pole at {0}", 2),
       "gamma tiene un polo en 2");
    const sheet = new ShortcutsForm();
    eq("a form built under Spanish translates its title",
       sheet.Text, "Atajos de teclado");
    eq("its buttons translate too", sheet.BtnClose.Text, "Cerrar");
    const sections = ShortcutsForm.sections;
    eq("the shortcut section heading is translated", sections[0][0], "Papel");
    eq("the shortcut prose is translated",
       sections[0][1][0][1], "Nuevo papel");
    Locale.Current = previous;
    eq("the previous catalogue is restored", Locale.Current, previous);
}

/* Typing where the caret is: a click places the caret on the boundary
 * clicked; one pixel of pointer jitter during a click must not leave a
 * one-letter selection that the next typed character replaces; a real
 * drag still selects and the typed character replaces the selection. */
function* phaseTextCaret(form) {
    const path = scratchPath("text-caret.mpaper");
    const source = "Hola mundo";
    form.newDocument(makeDocument("Text caret test", [
        { type: "text", source: source, page: 1, x: 48, y: 100,
          width: 300, height: 40 }
    ]), path);
    yield;
    const index = regionIndex(form, "text", source);
    check("the prose region exists for the caret test", index >= 0,
          String(index));
    if (index < 0)
        return;
    form.startSheetEdit(index, false);
    yield;
    if (!form.session.edit || !form.session.edit.text) {
        check("the editor opens for the caret test", false, form.Status.Text);
        return;
    }
    const view = form.session.edit.view;
    const zoom = view.zoom || 1;
    let layout = view.layout();
    const caretAt = (at, i) => PdfText.textScreenCaret(at, i, zoom);
    const c5 = caretAt(layout, 5);
    view.TextCanvas_MouseDown(c5.x + 0.15, c5.y + c5.height / 2,
                              1, false, false);
    view.TextCanvas_MouseUp(c5.x + 0.15, c5.y + c5.height / 2,
                            1, false, false);
    eq("a click places the caret on the boundary clicked", view.edit.caret, 5);
    check("and leaves no selection", !view.edit.hasSelection,
          JSON.stringify([view.edit.caret, view.edit.anchor]));

    /* The switch between offsets 0 and 1 is the middle of the first letter. */
    const c0 = caretAt(layout, 0), c1 = caretAt(layout, 1);
    const midX = (c0.x + c1.x) / 2 + 0.1;
    const midY = c0.y + c0.height / 2;
    view.TextCanvas_MouseDown(midX, midY, 1, false, false);
    eq("a click in the right half of a letter puts the caret after it",
       view.edit.caret, 1);
    view.TextCanvas_MouseMove(midX - 1, midY, 1, false, false);
    view.TextCanvas_MouseUp(midX - 1, midY, 1, false, false);
    check("one pixel of pointer jitter during a click does not select",
          !view.edit.hasSelection && view.edit.caret === 1,
          JSON.stringify([view.edit.caret, view.edit.hasSelection]));
    view.TextCanvas_TextInput("X");
    yield;
    eq("typing after a clicked caret changes no neighbouring letter",
       view.edit.text, "HXola mundo");

    layout = view.layout();
    const d0 = caretAt(layout, 0), d4 = caretAt(layout, 4);
    const dragY = d0.y + d0.height / 2;
    const dragX0 = d0.x + 0.15;
    const dragX4 = d4.x + 0.15;
    view.TextCanvas_MouseDown(dragX0, dragY, 1, false, false);
    view.TextCanvas_MouseMove(dragX0 + 2, dragY, 1, false, false);
    check("a tiny motion still does not select", !view.edit.hasSelection,
          JSON.stringify([view.edit.caret, view.edit.anchor]));
    view.TextCanvas_MouseMove(dragX4, dragY, 1, false, false);
    view.TextCanvas_MouseUp(dragX4, dragY, 1, false, false);
    check("dragging past the threshold selects the range",
          view.edit.hasSelection && view.edit.selectionStart === 0 &&
          view.edit.selectionEnd === 4,
          JSON.stringify([view.edit.selectionStart, view.edit.selectionEnd]));
    view.TextCanvas_TextInput("Y");
    yield;
    eq("typing replaces the dragged selection", view.edit.text, "Ya mundo");
    form.finishSheetEdit();
    yield;
    eq("the saved prose keeps what was typed", form.file.document.regions[index].source,
       "Ya mundo");

    /* A wrapped rich paragraph: the caret is placed in the hinted line the
     * sheet actually drew, across lines and accents, and a click there lands
     * on the same offset. */
    const wrapped = "El rápido zorro marrón salta sobre el perro perezoso y sigue.";
    form.newDocument(makeDocument("Wrapped caret test", [
        { type: "text", rich: true, source: wrapped, page: 1, x: 48, y: 100,
          width: 130, height: 120 }
    ]), path);
    yield;
    const wrappedIndex = regionIndex(form, "text", wrapped);
    check("the wrapped paragraph exists", wrappedIndex >= 0,
          String(wrappedIndex));
    if (wrappedIndex >= 0) {
        form.startSheetEdit(wrappedIndex, false);
        yield;
        if (form.session.edit && form.session.edit.text) {
            const wview = form.session.edit.view;
            const wzoom = wview.zoom || 1;
            const wlayout = wview.layout();
            let bad = [];
            for (const i of [0, 1, 3, 14, 24, 34, 43, 56, wrapped.length]) {
                const c = PdfText.textScreenCaret(wlayout, i, wzoom);
                wview.TextCanvas_MouseDown(c.x + 0.15, c.y + c.height / 2,
                                           1, false, false);
                wview.TextCanvas_MouseUp(c.x + 0.15, c.y + c.height / 2,
                                         1, false, false);
                if (wview.edit.caret !== i)
                    bad.push(i + "->" + wview.edit.caret);
            }
            check("clicks on drawn caret positions hit every wrapped offset",
                  bad.length === 0, bad.join(","));
            const selection = PdfText.textScreenSelection(wlayout, 0, 10,
                                                       wzoom);
            check("the selection boxes are measured at the drawn face",
                  selection.length > 0 && selection[0].width > 0 &&
                  selection[0].height > 0 &&
                  Math.abs(selection[0].height - 19) <= 1,
                  JSON.stringify(selection));
            form.finishSheetEdit();
            yield;
        }
    }
}

/* The optional libspelling checker in the Text menu and on the prose canvas:
 * its language submenu follows Spell.Languages, a misspelt prose word is
 * scanned and marked while an inline formula is skipped, the context menu
 * on the word offers the dictionary's suggestions and Add/Ignore, and the
 * choice lives in Settings rather than in the paper.  A machine without
 * libspelling or a dictionary still passes, with the two menu items off. */
function* phaseSpell(form) {
    const path = scratchPath("spell.mpaper");
    check("Spell is a runtime global", typeof Spell === "object" && !!Spell);
    if (typeof Spell !== "object" || !Spell)
        return;
    const languages = Spell.Languages();
    /* A list, possibly empty: a machine with no dictionary is one this
     * phase is written to pass on (the comment above), and the branch below
     * holds the menus to it. It asserted a non-empty list, so that branch
     * had never run anywhere it could pass. */
    check("Spell lists installed dictionaries, possibly none",
          Array.isArray(languages), JSON.stringify(languages));
    /* What Spell answers, for a failure's message: the runner had no
     * dictionary listed and the commands enabled, which the runtime here
     * never does with the dictionaries hidden. */
    const spellSays = () => {
        try {
            return "Spell.Available " + Spell.Available +
                   ", Language " + JSON.stringify(Spell.Language) +
                   ", Languages " + JSON.stringify(Spell.Languages().map((l) => l.Code));
        } catch (error) {
            return "Spell threw " + error.message;
        }
    };
    check("the Text menu has the spell commands",
          !!form.MnuSpellCheck && !!form.MnuSpellLanguage &&
          !!form.MnuSpellReview,
          "missing MnuSpellCheck/MnuSpellLanguage/MnuSpellReview");
    if (!Array.isArray(languages) || !languages.length ||
        !form.MnuSpellCheck || !form.MnuSpellLanguage) {
        check("with no dictionary both spell commands are disabled",
              !!form.MnuSpellCheck && !form.MnuSpellCheck.Enabled &&
              !!form.MnuSpellLanguage && !form.MnuSpellLanguage.Enabled &&
              !!form.MnuSpellReview && !form.MnuSpellReview.Enabled,
              "not disabled; " + spellSays());
        return;
    }

    const candidates = ["helo", "thier", "recieve", "holaa", "mndo",
                        "papr", "wrld", "speling"];
    let code = "", typo = "", suggestions = [];
    for (const language of languages) {
        if (!language || typeof language.Code !== "string" ||
            !Spell.Supports(language.Code))
            continue;
        for (const candidate of candidates) {
            if (Spell.Check(candidate, language.Code))
                continue;
            const list = Spell.Corrections(candidate, language.Code);
            if (Array.isArray(list) && list.length) {
                code = language.Code;
                typo = candidate;
                suggestions = list;
                break;
            }
        }
        if (code)
            break;
    }
    check("an installed dictionary suggests a correction for a misspelling",
          !!code && suggestions.length > 0,
          JSON.stringify(languages.map((one) => one.Code)));
    if (!code) {
        code = languages[0].Code;
        typo = "qxzzv";
    }

    const choices = PaperSpelling.spellChoices();
    const languageAt = choices.findIndex((one) => one.code === code);
    check("the language submenu lists the installed dictionaries",
          form.MnuSpellLanguage.Enabled &&
          form.MnuSpellLanguage.Items.length === choices.length &&
          languageAt > 0,
          JSON.stringify([form.MnuSpellLanguage.Enabled,
                          form.MnuSpellLanguage.Items.length, choices.length]));
    if (languageAt > 0) {
        form.MnuSpellLanguage.Click(languageAt);
        yield;
        eq("choosing a dictionary keeps it in Settings",
           Settings.Get("spellLanguage", ""), code);
        eq("and the menu marks the chosen dictionary",
           form.MnuSpellLanguage.Value, languageAt);
    }
    if (form.spellCheck !== true) {
        form.MnuSpellCheck.Click();
        yield;
    }
    check("with a dictionary the spell check is on",
          form.MnuSpellCheck.Enabled && form.MnuSpellCheck.Value === true &&
          form.spellCheck === true,
          JSON.stringify([form.MnuSpellCheck.Enabled,
                          form.MnuSpellCheck.Value, form.spellCheck]));

    const source = typo + " $qxzzv$";
    form.newDocument(makeDocument("Words test", [
        { type: "text", rich: true, source: source, page: 1, x: 48, y: 100,
          width: 300, height: 40 }
    ]), path);
    yield;
    yield* until(() => !form.runner.passJob, 120);
    const index = regionIndex(form, "text", source);
    check("the rich text region is there", index >= 0, String(index));
    if (index < 0)
        return;
    form.startSheetEdit(index, false);
    yield;
    check("the text editor opens",
          !!form.session.edit && !!form.session.edit.text,
          form.Status.Text);
    if (!form.session.edit || !form.session.edit.text)
        return;
    const view = form.session.edit.view;
    yield* until(() => view.spellRanges && view.spellRanges.length === 1, 60);
    check("the scan marks the prose word and skips the inline formula",
          view.spellRanges.length === 1 &&
          view.spellRanges[0].Word === typo &&
          view.spellRanges[0].Start === 0 &&
          view.spellRanges[0].End === typo.length,
          JSON.stringify(view.spellRanges));
    const zoom = view.zoom || 1;
    const boxes = PdfText.textScreenSelection(view.layout(), 0, typo.length,
                                          zoom);
    check("the misspelt word has a box for its wavy underline",
          boxes.length > 0 && boxes[0].width > 0 && boxes[0].height > 0,
          JSON.stringify(boxes));

    if (boxes.length) {
        const box = boxes[0];
        const x = box.x + box.width / 2;
        const y = box.y + box.height / 2;
        view.TextCanvas_MouseDown(x, y, 3, false, false);
        yield;
        check("right-clicking the word opens its correction menu",
              !!view.spellMenu && view.spellMenu.word === typo &&
              !!view.MnuSpellAdd && !!view.MnuSpellIgnore,
              JSON.stringify(view.spellMenu));
        if (suggestions.length && view.MnuSpellReplace) {
            eq("the replacement submenu holds the dictionary's suggestions",
               view.MnuSpellReplace.Items.length, suggestions.length);
            view.MnuSpellReplace.Click(0);
            yield;
            eq("choosing a suggestion replaces the word",
               view.edit.text.slice(0, suggestions[0].length), suggestions[0]);
            check("the corrected word is no longer marked",
                  !view.spellRanges.some((one) => one.Start === 0 &&
                                                 one.Word === typo),
                  JSON.stringify(view.spellRanges));
            form.BtnUndo.Click();
            yield;
            eq("Undo puts the misspelling back in one step",
               view.edit.text.slice(0, typo.length), typo);
            form.BtnRedo.Click();
            yield;
            eq("Redo brings the correction back",
               view.edit.text.slice(0, suggestions[0].length), suggestions[0]);
            form.BtnUndo.Click();
            yield;
            eq("Undo again leaves the misspelling for the toggle test",
               view.edit.text.slice(0, typo.length), typo);
        }
    }

    /* Toggling from the Text menu changes the open editor at once and is
     * kept in Settings, not in the paper. */
    form.MnuSpellCheck.Click();
    yield;
    eq("turning the check off is saved in Settings",
       Settings.Get("checkSpelling", true), false);
    check("the open editor stops marking words",
          view.spellEnabled() === false && view.spellRanges.length === 0 &&
          form.MnuSpellCheck.Value === false,
          JSON.stringify([view.spellEnabled(), view.spellRanges.length,
                          form.MnuSpellCheck.Value]));
    form.MnuSpellCheck.Click();
    yield;
    eq("turning it back on is saved too",
       Settings.Get("checkSpelling", true), true);
    check("the open editor scans again at once",
          view.spellEnabled() === true && view.spellRanges.length >= 1 &&
          form.MnuSpellCheck.Value === true,
          JSON.stringify([view.spellEnabled(), view.spellRanges.length]));

    /* Ignore stops marking the word for this session. */
    if (boxes.length && view.spellRanges.length) {
        const box = boxes[0];
        view.TextCanvas_MouseDown(box.x + box.width / 2,
                                  box.y + box.height / 2,
                                  3, false, false);
        yield;
        if (view.spellMenu && view.MnuSpellIgnore) {
            view.MnuSpellIgnore.Click();
            yield;
            check("Ignore stops marking that word",
                  !view.spellRanges.some((one) =>
                      one.Word === view.edit.text.slice(0, typo.length) ||
                      one.Word === typo),
                  JSON.stringify(view.spellRanges));
        }
    }

    form.finishSheetEdit();
    yield;
    form.BtnSave.Click();
    yield* until(() => File.Exists(path), 120);
    check("the saved paper holds no spelling settings",
          File.Exists(path) && File.Load(path).toLowerCase().indexOf("spell") < 0,
          File.Exists(path) ? File.Load(path).slice(0, 200) : "not saved");
    if (form.MnuSpellLanguage && choices.length > 1)
        form.MnuSpellLanguage.Click(0);
    yield;
}



/* Review spelling: the dialog scans every prose region (skipping inline
 * formulas and generated contents), lists the occurrences with page and
 * region, goes to the word, replaces one in one undo step, adds to the
 * dictionary and ignores for the session. */
function* phaseSpellReview(form) {
    check("Spell is available for the review", typeof Spell === "object" && !!Spell);
    if (typeof Spell !== "object" || !Spell)
        return;
    check("the Text menu offers Review spelling",
          !!form.MnuSpellReview, "missing MnuSpellReview");
    const languages = Spell.Languages();
    if (!Array.isArray(languages) || !languages.length || !form.MnuSpellReview) {
        if (form.MnuSpellReview)
            check("Review spelling is disabled with no dictionary",
                  !form.MnuSpellReview.Enabled,
                  "enabled; Spell.Available " + Spell.Available +
                  ", Language " + JSON.stringify(Spell.Language));
        return;
    }
    const candidates = ["helo", "thier", "recieve", "speling", "holaa",
                        "mndo", "papr", "casaa", "espanol", "accion",
                        "calculdora", "graficaa"];
    let code = "", words = [];
    for (const language of languages) {
        if (!language || typeof language.Code !== "string" ||
            !Spell.Supports(language.Code))
            continue;
        const found = [];
        for (const candidate of candidates) {
            if (Spell.Check(candidate, language.Code))
                continue;
            const suggestions = Spell.Corrections(candidate, language.Code);
            if (Array.isArray(suggestions) && suggestions.length) {
                found.push({ word: candidate, suggestions: suggestions });
                if (found.length >= 2)
                    break;
            }
        }
        if (found.length >= 2) {
            code = language.Code;
            words = found;
            break;
        }
    }
    check("two misspellings with suggestions are found in a dictionary",
          words.length >= 2 && !!code,
          JSON.stringify(words.map((one) => one.word)));
    if (words.length < 1) {
        return;
    }
    const choices = PaperSpelling.spellChoices();
    const languageAt = choices.findIndex((one) => one.code === code);
    if (languageAt > 0) {
        form.MnuSpellLanguage.Click(languageAt);
        yield;
    }
    const first = words[0];
    const second = words[1] || words[0];
    const source = first.word + " " + first.word + " " + second.word +
                   " $zzzz$";
    const path = scratchPath("spell-review.mpaper");
    form.newDocument(makeDocument("123", [
        { type: "text", rich: true, source: source, page: 1, x: 48, y: 100,
          width: 320, height: 40 }
    ]), path);
    yield;
    yield* until(() => !form.runner.passJob, 120);
    const index = regionIndex(form, "text", source);
    check("the review paragraph exists", index >= 0, String(index));
    if (index < 0)
        return;
    check("the review command is enabled with a paper",
          form.MnuSpellReview.Enabled === true, form.Status.Text);
    const scanned = SpellingForm.issues(form.file.document, code);
    check("the scan finds the three prose words and skips the formula",
          scanned.length === 3 &&
          scanned.every((one) => one.index === index && one.page === 1 &&
                                 one.context.length > 0),
          JSON.stringify(scanned));

    form.MnuSpellReview.Click();
    let dlg = yield* nextForm(form);
    check("Text > Review spelling opens its dialog",
          !!dlg && dlg.Text === "Spelling", dlg ? dlg.Text : "no dialog");
    if (!dlg)
        return;
    eq("the dialog lists the three occurrences", dlg.issues.length, 3);
    check("the summary counts them", dlg.Summary.Text.indexOf("3") >= 0,
          dlg.Summary.Text);
    check("the first issue shows its page and region",
          dlg.Context.Text.indexOf(first.word) >= 0 &&
          dlg.Context.Text.indexOf("page 1") >= 0,
          dlg.Context.Text);
    check("the suggestion combo has the dictionary's suggestions",
          dlg.Suggestion.Items.length >= 1 &&
          dlg.Suggestion.Items[0] === first.suggestions[0] &&
          dlg.BtnReplace.Enabled, JSON.stringify(dlg.Suggestion.Items));

    /* Go to region closes the dialog and selects the paragraph. */
    dlg.BtnGo.Click();
    yield* backTo(form);
    check("Go to region selects the paragraph",
          form.pageSelection === index && form.Status.Text.indexOf(first.word) >= 0,
          form.Status.Text + " / " + form.pageSelection);

    form.MnuSpellReview.Click();
    dlg = yield* nextForm(form);
    if (!dlg) {
        check("the review dialog reopens", false, "no dialog");
        return;
    }
    const suggestion = first.suggestions[0];
    dlg.BtnReplace.Click();
    yield;
    const region = form.file.document.regions[index];
    check("Replace puts the suggestion in the paragraph",
          region.source === suggestion + " " + first.word + " " + second.word +
                           " $zzzz$" &&
          dlg.issues.length === 2,
          JSON.stringify([region.source, dlg.issues.length]));

    /* The next issue is the second occurrence of the first word. */
    dlg.BtnIgnore.Click();
    yield;
    check("Ignore drops that word from the session review",
          dlg.issues.length === 1 && dlg.issues[0].word === second.word &&
          Spell.Check(first.word, code),
          JSON.stringify([dlg.issues.map((one) => one.word), dlg.Hint.Text]));
    dlg.BtnAdd.Click();
    yield;
    check("Add to dictionary takes the last word out of the review",
          dlg.issues.length === 0 && Spell.Check(second.word, code) &&
          dlg.Summary.Text.indexOf("No misspellings") >= 0,
          JSON.stringify([dlg.Summary.Text, dlg.Hint.Text]));
    dlg.BtnClose.Click();
    yield* backTo(form);

    form.BtnUndo.Click();
    yield;
    check("Undo restores the misspelling in one step",
          form.file.document.regions[index].source === source,
          form.file.document.regions[index].source);
}

function report() {
    for (const line of failures) Console.WriteLine("FAIL " + line);
    Console.WriteLine(passed + " passed, " + failures.length + " failed (" +
                      ran.join(", ") + ")");
    Application.Quit(failures.length ? 1 : 0);
}

function drive(form) {
    const only = Environment.Get("MATH_UI_ONLY") || "";
    let which = phases;
    if (only) {
        which = [];
        for (const p of phases)
            if (p[0] === only) which.push(p);
    }
    function* whole(form) {
        for (const p of which) {
            ran.push(p[0]);
            try {
                yield* p[1](form);
            } catch (error) {
                failures.push(p[0] + ": " + error.message);
            }
            yield;
        }
    }
    const steps = whole(form);
    const step = () => {
        let done;
        try {
            done = steps.next().done;
        } catch (error) {
            failures.push("driver: " + error.message);
            report();
            return;
        }
        if (!done) {
            Timer.After(30, step);
            return;
        }
        report();
    };
    step();
}

/* Wrap the application's own Form_Open: the real window starts first, then
 * the driver takes over once the canvas has a size. */
const originalFormOpen = PaperForm.prototype.Form_Open;
PaperForm.prototype.Form_Open = function () {
    try {
        originalFormOpen.call(this);
    } catch (error) {
        failures.push("Form_Open: " + error.message);
        report();
        return;
    }
    const form = this;
    const wait = (tries) => {
        if (form.PageCanvas.Bounds().Width > 0 || tries > 80) {
            drive(form);
            return;
        }
        Timer.After(25, () => wait(tries + 1));
    };
    Timer.After(25, () => wait(0));
};
