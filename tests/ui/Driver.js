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
    eq("the PDF author is saved", saved.author, "Ada Lovelace");
    eq("the PDF subject is saved", saved.subject, "Analytical engine");
    eq("the PDF keywords are saved", saved.keywords, "notes, engine");
    eq("the watermark is on", saved.watermark.enabled, true);
    eq("and keeps its text", saved.watermark.text, "DRAFT");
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
        { type: "plot", expression: "x^2 + y^2 <= 4, y >= x",
          xmin: -3, xmax: 3, ymin: -3, ymax: 3, equal: true,
          page: 1, x: 48, y: 204, width: 300, height: 220 }
    ]), path);
    yield;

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
    check("the plot menu offers Iterated integral in both orders",
          !!form.MnuCtxIntegralY && !!form.MnuCtxIntegralX,
          "missing MnuCtxIntegralY/X");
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
        eq("the plot's expression is the formula's", plot.expression, "x^3");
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

    yield* clickRegion(form, alpha, 1);
    yield* clickRegion(form, beta, 1, true);
    yield* clickRegion(form, gamma, 1, true);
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

    /* A built-in region style from the format bar carries the text style. */
    yield* clickRegion(form, beta, 1);
    const titleAt = form.FmtRegionStyle.Items.indexOf("Title highlight");
    check("the format bar has Title highlight", titleAt > 0,
          JSON.stringify(form.FmtRegionStyle.Items));
    if (titleAt > 0) {
        form.FmtRegionStyle.Index = titleAt;
        form.FmtRegionStyle.Emit("Select");
        yield;
    }
    check("the format bar applies Title highlight to text",
          form.file.document.regions[beta].style === "title" &&
          form.file.document.regions[beta].frame.fill === "#fff2cc" &&
          form.file.document.regions[beta].frame.padding === 4,
          form.file.document.regions[beta].style + " / " +
          JSON.stringify(form.file.document.regions[beta].frame));

    /* The context menu keeps the selection and lists region styles. */
    yield* clickRegion(form, gamma, 3);
    check("the context menu offers region styles",
          !!form.MnuCtxRegionStyle2 && !!form.MnuCtxRegionStyle3 &&
          !!form.MnuCtxCopyFormat && !!form.MnuCtxApplyFormat,
          "missing context region-style items");
    if (form.MnuCtxRegionStyle2)
        form.MnuCtxRegionStyle2.Click();
    yield;
    check("Note highlight from the context menu sets frame and text style",
          form.file.document.regions[gamma].style === "note" &&
          form.file.document.regions[gamma].frame.left.width === 3 &&
          form.file.document.regions[gamma].frame.fill === "#f6f5f4" &&
          form.file.document.regions[gamma].frame.padding === 6,
          form.file.document.regions[gamma].style + " / " +
          JSON.stringify(form.file.document.regions[gamma].frame));

    /* Copying from a title-styled region carries its text style too. */
    yield* clickRegion(form, beta, 1);
    form.PageCanvas_KeyPress("c", true, true, false);
    yield* clickRegion(form, gamma, 1);
    form.PageCanvas_KeyPress("v", true, true, false);
    yield;
    check("the format painter copies text style and alignment too",
          form.file.document.regions[gamma].style === "title" &&
          form.file.document.regions[gamma].frame.top.width === 2 &&
          form.file.document.regions[gamma].frame.fill === "#fff2cc",
          form.file.document.regions[gamma].style + " / " +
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
    check("Save style writes the custom region style",
          !!savedStyle && savedStyle.frame.top.width === 4 &&
          savedStyle.frame.top.color === "#3584e4" &&
          savedStyle.frame.fill === "#f6f5f4" &&
          savedStyle.frame.padding === 6 &&
          savedStyle.textStyle === "body",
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
    yield;
    pop = form.session.inlineMath;
    check("selecting the formula opens the popover again", !!pop,
          form.Status.Text);
    if (!pop) return;
    eq("the editor shows the existing formula",
       String(pop.view.Input.Text), withPi);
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
    form.BtnUnit.Click();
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
    function* drag(dx, dy, shift) {
        const rect = form.sheetRect(index);
        const x = rect.x + Math.min(40, rect.width / 2);
        const y = rect.y + rect.height / 2;
        form.PageCanvas_MouseDown(x, y, 1, false, false);
        form.PageCanvas_MouseMove(x + dx * zoom, y + dy * zoom, 1, false, shift === true);
        form.PageCanvas_MouseUp(x + dx * zoom, y + dy * zoom, 1, false, false);
        yield;
    }

    yield* drag(-20, 0, false);
    check("dragging near the margin settles on it",
          Math.abs(region.x - 48) < 0.6, String(region.x));
    yield* drag(7.5, 0, true);
    check("Shift moves it freely to x 55.5",
          Math.abs(region.x - 55.5) < 0.6, String(region.x));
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

/* An .xlsx dropped on the sheet becomes a data region: its first sheet is
 * read and its first row is the header. */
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
    yield;
    let data = null;
    for (const region of form.file.document.regions)
        if (region.type === "data") data = region;
    check("the workbook becomes one data region", !!data, form.Status.Text);
    if (!data) return;
    const source = String(data.source || "");
    check("its first row is the header and the rows are the cells",
          source.indexOf("x,y") === 0 && source.indexOf("1,2") >= 0 &&
          source.indexOf("3,4") >= 0, source);
    form.BtnSave.Click();
    yield* until(() => File.Exists(path));
    const saved = JSON.parse(File.Load(path));
    let savedData = null;
    for (const region of saved.regions)
        if (region.type === "data") savedData = region;
    check("the saved paper keeps the imported sheet",
          !!savedData && String(savedData.source || "").indexOf("x,y") >= 0,
          savedData ? savedData.source : "missing");
}

/* Insert > 3D plot opens its settings: S2 translucent and with normals, a
 * helix in the points box, a drag on the preview, then turns on the sheet and
 * the caballera view from Ctrl+click. */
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
    dlg.See2.Active = true;
    dlg.Normal2.Index = 1;
    dlg.PointsText.Text = "H: (2cos(t), 2sin(t), t/2), 0 <= t <= 2pi";
    dlg.ChkTangent.Active = true;
    dlg.ChkTangentNormal.Active = true;
    dlg.TangentAt.Text = "1, 1";
    yield;
    yield* until(() => !!dlg.data && !!dlg.data.scene && !!dlg.data.scene.tangent, 200);
    check("the tangent plane is in the preview",
          !!dlg.data && !!dlg.data.scene && !!dlg.data.scene.tangent,
          dlg.PreviewStatus.Text);
    check("the normal line is in the preview",
          !!dlg.data && !!dlg.data.scene && !!dlg.data.scene.tangent &&
          dlg.data.scene.tangent.normalLine === true,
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
    eq("the side panel is cut-y0", region.panel, "cut-y0");
    check("the drag left a rotation", !!region.view &&
          Array.isArray(region.view.rotation), JSON.stringify(region.view));
    eq("S2 is translucent", region.surfaces[1].translucent, true);
    eq("S2 has normals", region.surfaces[1].normal, "n");
    eq("the tangent plane is saved with its point", region.tangent && region.tangent.at, "1, 1");
    eq("the normal line flag is saved", region.tangent && region.tangent.normal, true);
    check("the helix is a path", !!region.paths && region.paths.length === 1 &&
          region.paths[0].label === "H", JSON.stringify(region.paths));

    yield* until(() => !Engine.passing && !!region.scene, 400);
    check("the scene was built", !!region.scene, "no scene");
    check("the scene has the tangent plane", !!region.scene && !!region.scene.tangent &&
          region.scene.surfaces.some((surface) => surface.kind === "tangent"),
          "no tangent plane");
    check("the scene has the normal line", !!region.scene && !!region.scene.tangent &&
          region.scene.tangent.normalLine === true, "no normal line");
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

    /* Every formula field uses the same keyboard symbols while the paper
     * keeps canonical source. */
    const fields = scratchPath("syntax-fields.mpaper");
    form.newDocument(makeDocument("Syntax fields", [
        { type: "math", source: "max(1.5, 2)", page: 1, x: 48, y: 120,
          width: 300, height: 30 },
        { type: "solve", equations: "x + y = 3.5\nx - y = 1",
          variables: "x, y", guess: "3.5, 1", bounds: "x: -5..5, y: 0..3",
          weights: "", constraints: "", mode: "find", page: 1,
          x: 48, y: 160, width: 300, height: 120 },
        { type: "matrix", source: "1.5, 2\n3, 4", operation: "determinant",
          right: "1.5, 2", page: 1, x: 48, y: 300, width: 300, height: 80 },
        { type: "plot", expression: "max(1.5, 2)", xmin: 0, xmax: 6.283185307,
          page: 1, x: 48, y: 420, width: 360, height: 220 },
        { type: "ode", expression: "-y * cos(0.5)", x0: "0.5", y0: "1",
          x1: "2.5", steps: "40", tolerance: "", event: "", stiff: false,
          order: 1, dy0: "", dae: false, page: 1, x: 48, y: 680,
          width: 300, height: 100 }
    ]), fields);
    yield;
    const mathAt = regionIndex(form, "math", "max(1.5, 2)");
    const solveAt = regionIndex(form, "solve");
    const matrixAt = regionIndex(form, "matrix");
    const plotAt = regionIndex(form, "plot");
    const odeAt = regionIndex(form, "ode");
    check("the formula-field regions exist",
          mathAt >= 0 && solveAt >= 0 && matrixAt >= 0 &&
          plotAt >= 0 && odeAt >= 0,
          [mathAt, solveAt, matrixAt, plotAt, odeAt].join(","));
    if (mathAt < 0 || solveAt < 0 || matrixAt < 0 || plotAt < 0 || odeAt < 0)
        return;

    const mathView = form.viewAt(mathAt);
    eq("the linear source shows the chosen decimal and argument symbols",
       String(mathView.Input.Text), "max(1,5; 2)");
    mathView.Input.Text = "min(1,5; 2,5)";
    mathView.Input_Change();
    yield;
    eq("the linear source stores canonical source",
       form.file.document.regions[mathAt].source, "min(1.5, 2.5)");

    const solveView = form.viewAt(solveAt);
    check("the solve fields show local syntax",
          String(solveView.Equations.Text) === "x + y = 3,5\nx - y = 1" &&
          String(solveView.Variables.Text) === "x; y" &&
          String(solveView.Guess.Text) === "3,5; 1" &&
          String(solveView.Limits.Text) === "x: -5..5; y: 0..3",
          [solveView.Equations.Text, solveView.Variables.Text,
           solveView.Guess.Text, solveView.Limits.Text].join(" | "));
    solveView.Equations.Text = "x + y = 4,5";
    solveView.Equations_Change();
    solveView.Guess.Text = "2,5; 0,5";
    solveView.Guess_Change();
    yield;
    check("the solve block stores canonical equations and guess",
          form.file.document.regions[solveAt].equations === "x + y = 4.5" &&
          form.file.document.regions[solveAt].guess === "2.5, 0.5",
          JSON.stringify([form.file.document.regions[solveAt].equations,
                          form.file.document.regions[solveAt].guess]));

    const matrixView = form.viewAt(matrixAt);
    check("the matrix fields show local syntax",
          String(matrixView.Input.Text) === "1,5; 2\n3; 4" &&
          String(matrixView.Right.Text) === "1,5; 2",
          matrixView.Input.Text + " / " + matrixView.Right.Text);
    matrixView.Input.Text = "1,5; 2,5\n3; 4";
    matrixView.Right.Text = "1,5; 2,5";
    matrixView.Input_Change();
    matrixView.Right_Change();
    yield;
    check("the matrix stores canonical source and right side",
          form.file.document.regions[matrixAt].source === "1.5, 2.5\n3, 4" &&
          form.file.document.regions[matrixAt].right === "1.5, 2.5",
          JSON.stringify([form.file.document.regions[matrixAt].source,
                          form.file.document.regions[matrixAt].right]));

    const plotView = form.viewAt(plotAt);
    check("the plot curve shows local syntax",
          String(plotView.curves[0].editor.Text) === "max(1,5; 2)",
          String(plotView.curves[0].editor.Text));
    plotView.curves[0].editor.Text = "max(1,5; 3)";
    plotView.changed();
    plotView.Min.Text = "0,5";
    plotView.Min_Change();
    yield;
    check("the plot stores canonical curve and range formula",
          form.file.document.regions[plotAt].expression === "max(1.5, 3)" &&
          form.file.document.regions[plotAt].xmin === 0.5,
          JSON.stringify([form.file.document.regions[plotAt].expression,
                          form.file.document.regions[plotAt].xmin]));

    const odeView = form.viewAt(odeAt);
    check("the ODE fields show local syntax",
          String(odeView.Expression.Text) === "-y * cos(0,5)" &&
          String(odeView.X0.Text) === "0,5",
          odeView.Expression.Text + " / " + odeView.X0.Text);
    odeView.Expression.Text = "-y * cos(1,5)";
    odeView.Expression_Change();
    odeView.X0.Text = "1,5";
    odeView.X0_Change();
    yield;
    check("the ODE stores canonical expression and initial point",
          form.file.document.regions[odeAt].expression === "-y * cos(1.5)" &&
          form.file.document.regions[odeAt].x0 === "1.5",
          JSON.stringify([form.file.document.regions[odeAt].expression,
                          form.file.document.regions[odeAt].x0]));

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

    yield* clickRegion(form, index, 3);
    check("the context menu offers Protect region",
          !!form.MnuCtxProtect, form.Status.Text);
    if (!form.MnuCtxProtect) return;
    form.MnuCtxProtect.Click();
    yield;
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
    ["regionTools", phaseRegionTools],
    ["regionStyles", phaseRegionStyles],
    ["tags", phaseTags],
    ["inline", phaseInlineMath],
    ["inlineRoot", phaseInlineRoot],
    ["justify", phaseJustify],
    ["palette", phasePalette],
    ["undo", phaseUndo],
    ["untitled", phaseUntitled],
    ["snap", phaseSnap],
    ["xlsx", phaseXlsx],
    ["plot3d", phasePlot3d],
    ["preferences", phasePreferences],
    ["regions", phaseRegions],
    ["snippets", phaseSnippets],
    ["syntax", phaseSyntax]
];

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
