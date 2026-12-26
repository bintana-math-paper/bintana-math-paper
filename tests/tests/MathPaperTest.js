"use strict";

/*
 * The paper's bones without a window: definitions with units, `=` evaluation,
 * a clean variable table per recalculation, the document round trip, plot
 * samples and a real PDF.
 */
class MathPaperTest extends Test {

    Setup() {
        Engine.activePrecision = 10;
        this.engine = new Engine();
    }

    doc() {
        return new Document("Test");
    }

    math(document, source) {
        document.regions.push({ type: "math", source: source });
    }

    testDefinitionsWithUnits() {
        const document = this.doc();
        this.math(document, "mass := 2 kg");
        this.math(document, "accel := 3 m/s^2");
        this.math(document, "force := mass*accel");
        this.math(document, "force =");

        this.engine.evaluateDocument(document);

        this.Check(document.regions[0].result.indexOf("2 kg") === 0,
                   document.regions[0].result);
        this.Check(document.regions[1].result.indexOf("3 m") === 0,
                   document.regions[1].result);
        this.Eq(document.regions[2].result, "6 N");
        this.Eq(document.regions[3].result, "6 N");
        this.Check(document.regions[3].error === "", document.regions[3].error);
    }

    /* The selected regions of the window: a primary, a set extended by
     * Shift+click, groups, and indices checked against the document. */
    testRegionSelection() {
        const document = this.doc();
        for (let i = 0; i < 4; i++)
            this.math(document, String(i + 1) + " =");
        const selection = new RegionSelection();
        this.Eq(selection.primary, -1);
        this.Eq(selection.indices(document).length, 0);
        selection.select(1);
        this.Eq(selection.primary, 1);
        this.Eq(selection.indices(document).join(","), "1");
        selection.extend(3, document);
        this.Eq(selection.primary, 3);
        this.Eq(selection.indices(document).join(","), "1,3");
        this.Check(selection.contains(1) && selection.contains(3) && !selection.contains(2),
                   "contains");
        selection.extend(1, document);
        this.Eq(selection.primary, 3);
        this.Eq(selection.indices(document).join(","), "3");
        selection.extend(1, document);
        this.Eq(selection.indices(document).join(","), "3,1");
        selection.set([0, 2], 0);
        this.Eq(selection.primary, 0);
        this.Eq(selection.indices(document).join(","), "0,2");
        selection.select(9);
        this.Eq(selection.indices(document).join(","), "");
        selection.select(1);
        document.regions[1].group = "g";
        document.regions[3].group = "g";
        this.Eq(selection.groupIndices(0, document).join(","), "0");
        this.Eq(selection.groupIndices(1, document).join(","), "1,3");
        selection.select(2);
        selection.extendGroup(1, document);
        this.Eq(selection.indices(document).join(","), "2,1,3");
        selection.extendGroup(1, document);
        this.Eq(selection.indices(document).join(","), "2");
    }

    /* Find's query state and the occurrences it reads from the document,
     * apart from the find panel: case, whole word and a changed query. */
    testFindState() {
        const document = this.doc();
        document.regions.push({ type: "text", source: "The cat and the Cat sat" });
        this.math(document, "cat = 3");
        const find = new FindState();
        this.Eq(find.matches(document, "cat").length, 3);
        this.Eq(find.matches(document, "ca").length, 3);
        find.matchCase = true;
        this.Eq(find.matches(document, "cat").length, 2);
        find.matchCase = false;
        find.wholeWord = true;
        this.Eq(find.matches(document, "ca").length, 0);
        this.Eq(find.wholeWord, true);
        this.Check(find.options().wholeWord === true && find.options().matchCase === false,
                   "options");
        this.Check(find.note("cat"), "a new query");
        this.Check(!find.note("cat"), "the same query");
        find.at = 2;
        find.hit = { index: 0, start: 4, end: 7 };
        this.Check(find.note("cats"), "a changed query resets the match");
        this.Eq(find.at, -1);
        find.clear();
        this.Check(find.hit === null && find.at === -1, "clear");
    }

    /* The sheet's page view: zoom, the pages last drawn, and the Pages
     * thumbnails with the page they mark. */
    testSheetPages() {
        const pages = new SheetPages();
        this.Check(pages.zoom === 1 && pages.dirty && pages.thumbs.length === 0 &&
                   pages.at === 0 && pages.count === 0, "a fresh page view");
        pages.invalidate();
        this.Check(pages.dirty, "invalidate");
        pages.setThumbs([{ page: 1 }, { page: 2 }], 2, 1);
        this.Check(!pages.dirty && pages.timer === null && pages.count === 2 &&
                   pages.at === 1 && pages.thumbs.length === 2, "the thumbnails");
        pages.mark(2);
        this.Eq(pages.at, 2);
        pages.setThumbs([], 0, 0);
        this.Eq(pages.count, 0);
    }

    /* The open paper and its file: path, read-only example, unsaved changes
     * and the name the window title uses. */
    testDocumentState() {
        const file = new DocumentState();
        this.Check(file.document === null && file.path === "" && !file.dirty &&
                   !file.readOnly, "a new state has no paper");
        this.Eq(file.name(), "");
        const document = this.doc();
        file.load(document, "/tmp/paper.mpaper", false);
        this.Check(file.document === document && file.path === "/tmp/paper.mpaper" &&
                   !file.dirty && !file.readOnly, "a loaded paper is clean");
        this.Eq(file.name(), "paper.mpaper");
        file.markDirty();
        this.Check(file.dirty, "mark dirty");
        file.markSaved("/tmp/other.mpaper");
        this.Check(!file.dirty && file.path === "/tmp/other.mpaper", "mark saved");
        file.load(document, "/tmp/example.mpaper", true);
        this.Check(file.readOnly && file.examplePath === "/tmp/example.mpaper", "an example");
        this.Check(file.isExample(["/tmp/example.mpaper"]), "a shipped example");
        this.Check(!file.isExample(["/tmp/other.mpaper"]), "not another file");
        file.clear();
        this.Check(file.document === null && file.path === "" && !file.dirty &&
                   !file.readOnly && file.examplePath === "", "clear");
    }

    /* The command line a window starts with: debug outputs, checks, a
     * dropped paper, watermark arguments and the start page, parsed apart
     * from the window. */
    testLaunchOptions() {
        const none = LaunchOptions.parse([]);
        this.Check(!none.output && !none.startPage && none.startInline === -1 &&
                   none.dropArgs.length === 0, "empty flags");
        const options = LaunchOptions.parse([
            "--capture=/tmp/out", "--mathml=/tmp/f.mml", "--pdf=/tmp/f.pdf",
            "--check=/tmp/paper.mpaper", "--check-welcome", "--check-pages",
            "--check-split", "--watermark=NAME", "--watermark-angle=45",
            "--drop=/tmp/a.csv", "--page", "--no-sidebar", "--inline=2"
        ]);
        this.Eq(options.captureDirectory, "/tmp/out");
        this.Eq(options.mathmlPath, "/tmp/f.mml");
        this.Eq(options.pdfPath, "/tmp/f.pdf");
        this.Check(options.checkFlag && options.checkPath === "/tmp/paper.mpaper", "check");
        this.Check(options.checkWelcomeFlag && options.checkPagesFlag &&
                   options.checkSplitFlag, "the checks");
        this.Eq(options.watermarkArgs.length, 2);
        this.Eq(options.dropArgs.length, 1);
        this.Check(options.startPage && options.startNoSidebar, "the start");
        this.Eq(options.startInline, 2);
        this.Check(options.output, "an output run");
    }

    /* The window's views: a stub per region, replaced by the view when it
     * is made, with finding and the picked set in the collection. */
    testSheetViews() {
        const views = new SheetViews();
        this.Eq(views.count, 0);
        views.add({ data: { region: "a" }, picked: false });
        views.add({ data: { region: "b" }, picked: true });
        this.Eq(views.count, 2);
        this.Eq(views.at(1).data.region, "b");
        this.Eq(views.find((v) => v.data.region === "b"), 1);
        this.Eq(views.picked().length, 1);
        this.Eq(views.picked()[0].region, "b");
        views.set(0, { data: { region: "c" }, picked: true });
        this.Eq(views.at(0).data.region, "c");
        this.Eq(views.picked().length, 2);
        let seen = 0;
        views.forEach(() => seen++);
        this.Eq(seen, 2);
        views.clear();
        this.Eq(views.count, 0);
    }

    /* Undo/redo steps and the clean point, apart from the window: a step
     * stores one snapshot, a read-only history records nothing, and Undo and
     * Redo put each side back. */
    testHistory() {
        let state = "a", changes = 0;
        const history = new History(() => state,
                                    (text) => { state = text; },
                                    () => { changes++; });
        history.reset();
        this.Check(history.isClean() && !history.canUndo && !history.canRedo,
                   "a new document is clean with no steps");
        this.Check(!history.commit("Refused", true), "a read-only commit records nothing");
        state = "b";
        this.Check(history.commit("Edit", false), "commit records a step");
        this.Check(history.isClean() && history.canUndo && !history.canRedo, "after a commit");
        this.Check(!history.commit("Same", false), "the same snapshot is not a step");
        state = "uncommitted";
        this.Check(!history.isClean(), "an uncommitted change is not clean");

        state = "a";
        history.reset();
        state = "b";
        history.commit("One", false);
        state = "c";
        history.commit("Two", false);
        this.Check(history.undoStep(), "undo the second");
        this.Eq(state, "b");
        this.Check(history.isClean() && history.canRedo, "back at the first step");
        this.Check(history.undoStep(), "undo the first");
        this.Eq(state, "a");
        this.Check(!history.canUndo && history.canRedo, "at the start");
        this.Check(history.redoStep() && history.redoStep(), "redo both");
        this.Eq(state, "c");
        this.Check(!history.canRedo && history.canUndo, "at the end");

        state = "d";
        history.record("Formula", () => {}, () => {});
        this.Check(history.isClean() && history.canUndo, "a recorded step moves committed");
        this.Eq(history.committed, "d");
        history.sync();
        this.Eq(history.committed, "d");

        /* A recorded step followed by an ordinary commit: undoing the
         * ordinary step lands on the state the recorded step left, not on
         * the one before it. */
        state = "a";
        history.reset();
        state = "b";
        history.commit("One", false);
        state = "c";
        history.record("Formula", () => { state = "c"; },
                       () => { state = "b"; });
        state = "d";
        history.commit("Two", false);
        this.Check(history.undoStep(), "undo the edit after the formula");
        this.Eq(state, "c", "undo restores the state the formula step left");
        this.Check(history.undoStep(), "undo the formula step");
        this.Eq(state, "b", "the formula step's own undo restores before it");
        this.Check(history.redoStep() && history.redoStep(), "redo both steps");
        this.Eq(state, "d", "both steps are redone");

        history.clear();
        this.Check(!history.canUndo && !history.canRedo && history.committed === "",
                   "clear forgets the steps");
        this.Check(changes > 0, "onChange ran");
    }

    /* What is not a value: a sum of different dimensions and a division by
     * zero are errors; a name nothing defines is a warning.
     * Compatible units, complex numbers and angles stay values. */
    testSilentAnswers() {
        const document = this.doc();
        const sources = ["2 kg + 3 s =", "1/0 =", "2 m + 3 =", "w*3 =",
                         "1 m + 1 ft =", "2 + 3i =", "2 rad + 3 =",
                         "bad := 2 kg + 3 s", "1/0.5 ="];
        for (const source of sources)
            this.math(document, source);
        this.engine.evaluateDocument(document);
        const r = document.regions;
        this.Check(r[0].error.indexOf("units do not match") >= 0, r[0].error);
        this.Eq(r[1].error, "division by zero");
        this.Check(r[2].error.indexOf("units do not match") >= 0, r[2].error);
        this.Eq(r[3].error, "");
        this.Eq(r[3].result, "3w");
        this.Eq(r[3].warning, "not defined, kept as a symbol: w");
        this.Eq(r[4].error, "");
        this.Eq(r[4].result, "1.3048 m");
        this.Eq(r[5].error, "");
        this.Eq(r[6].error, "");
        this.Check(r[7].error.indexOf("units do not match") >= 0, r[7].error);
        this.Eq(r[8].result, "2");

        /* numbers a space apart are a product, as the sheet draws them */
        const apart = this.doc();
        this.math(apart, "4 1/s =");
        this.engine.evaluateDocument(apart);
        this.Eq(apart.regions[0].result, "4 Hz");
        this.Eq(apart.regions[0].warning, "");

        this.Eq(Engine.lastSide("200 ∕ 3 = 66 + 2 ∕ 3 ≈ 66.66666667"),
                "66.66666667");
        this.Eq(Engine.lastSide("x = 2 || x = 3"), "");
    }

    /* A quantity a calculator would name by a radiation dose or a
     * catalytic activity is given in base units, unless the source writes that unit
     * or asks for one; literal subscripts evaluate as names. */
    testBaseUnits() {
        const document = this.doc();
        const sources = [["(3 m/s)^2 =", "9 m² ∕ s²"],
                         ["1/(9.81 m/s^2) =", "0.1019367992 s² ∕ m"],
                         ["2 mol/s =", "2 mol ∕ s"],
                         ["2 Gy =", "2 Gy"],
                         ["(3 m/s)^2 to J/kg =", "9 J ∕ kg"],
                         ["v_0 := 3 m/s", "3 m ∕ s"],
                         ["v_0 * 2 s =", "6 m"]];
        for (const entry of sources)
            this.math(document, entry[0]);
        this.engine.evaluateDocument(document);
        for (let i = 0; i < sources.length; i++) {
            this.Eq(document.regions[i].error, "", sources[i][0]);
            this.Eq(document.regions[i].result, sources[i][1], sources[i][0]);
        }
    }

    /* A slash divides the way the engine reads it, so the sheet draws the
     * value it computes: spaced, by the juxtaposition after it; tight, by
     * a number with its unit, but a plain fraction between two numbers. */
    testDivisionReading() {
        const read = (text) => MathAst.source(MathAst.parse(text));
        this.Eq(read("6 / 3 m"), "6 / (3 m)");
        this.Eq(read("x / 2 y"), "x / (2 y)");
        this.Eq(read("6/3 m"), "(6 / 3) m");
        this.Eq(read("x/2 y"), "(x / 2) y");
        this.Eq(read("2.010 kg/0.010 kg"), "2.010 kg / (0.010 kg)");
        this.Eq(read("3 m/s"), "3 m / s");
        this.Eq(read("a / b * c"), "a / b * c");
        this.Eq(read("3 m ∕ s"), "3 m / s", "a result Qalculate wrote");
        /* and what is drawn is what the engine computes */
        const document = this.doc();
        this.math(document, "6 / 3 m * 1 m =");
        this.math(document, "(2.010 kg/0.010 kg) =");
        this.engine.evaluateDocument(document);
        this.Eq(document.regions[0].result, "2");
        this.Eq(document.regions[1].result, "201");
    }

    /* ℊ, the palette's script g, is standard gravity everywhere the
     * paper computes; g alone stays the gram.  It is drawn as its sign. */
    testStandardGravity() {
        const document = this.doc();
        this.math(document, "2 kg ℊ =");
        this.math(document, "g =");
        this.math(document, "sqrt(2 * 20 m / ℊ) =");
        document.regions.push({ type: "solve", equations: "m ℊ = 98.0665 N",
                                variables: "m [kg]" });
        this.engine.evaluateDocument(document);
        const r = document.regions;
        this.Eq(r[0].result, "19.6133 N");
        /* g is the gram, shown in the SI system's kg (decision 24) */
        this.Eq(r[1].result, "0.001 kg");
        this.Eq(r[2].error, "");
        this.Check(r[2].result.indexOf("2.0196") >= 0, r[2].result);
        this.Check(String(r[3].result).indexOf("10") >= 0, r[3].result + r[3].error);
        this.Eq(Catalog.help("ℊ"), "standard gravity · 9.80665 m/s²");
        const box = MathLayout.layout("2 kg ℊ", null, null);
        const slot = (box.slots || []).filter((s) => s.node && s.node.name === "ℊ")[0];
        this.Check(slot && slot.markup !== true && slot.text === "ℊ",
                   "drawn as its sign, not markup");

        /* a definition that hides a unit the paper also writes as one says
         * so, and so does the formula that wrote it; F, defined and never
         * written as a unit, says nothing */
        const hidden = this.doc();
        this.math(hidden, "m := 2 kg");
        this.math(hidden, "d := 2 * 20 m");
        this.math(hidden, "F := m ℊ");
        this.engine.evaluateDocument(hidden);
        this.Check(hidden.regions[0].warning.indexOf("m is also the metre") === 0,
                   hidden.regions[0].warning);
        this.Eq(hidden.regions[1].warning, "m is the paper's m, not the metre");
        this.Eq(hidden.regions[2].warning, "");
    }

    /* A single letter the paper does not define is a name, unless it is an
     * SI unit a letter writes or it is written as a unit (after its
     * number, under a quantity, after `to`); a definition always wins, and
     * a Greek letter is a name a paper defines. */
    testSingleLetters() {
        const document = this.doc();
        const sources = [
            ["b + 1 =", "b + 1", "b"],
            ["a*b =", "a ⋅ b", "a, b"],
            ["h =", "h", "h"],
            ["φ =", "φ", "φ"],
            ["2 h =", "7200 s", ""],
            ["60 km/h to m/s =", "16.66666667 m ∕ s", ""],
            ["m =", "1 m", ""],
            ["e =", "2.718281828", ""],
            ["ρ := 1000 kg/m^3", "1000 kg ∕ m³", ""],
            ["ρ*2 m^3 =", "2000 kg", ""],
            ["t := 5 s", "5 s",
             "=t is also the tonne: in this paper t is this value, also after a number"],
            ["3 t =", "15 s", "=t is the paper's t, not the tonne"],
            ["ω(x) := 2 x", null, ""],
            ["ω(3) =", "6", ""],
            ["diff(u^2, u) =", "2u", ""]
        ];
        for (const entry of sources)
            this.math(document, entry[0]);
        this.engine.evaluateDocument(document);
        for (let i = 0; i < sources.length; i++) {
            const region = document.regions[i];
            this.Eq(region.error, "", sources[i][0]);
            if (sources[i][1] !== null)
                this.Eq(region.result, sources[i][1], sources[i][0]);
            /* `=…` is the whole warning; a name is an undefined one */
            const warning = sources[i][2];
            this.Eq(region.warning, !warning ? ""
                    : warning[0] === "=" ? warning.slice(1)
                    : "not defined, kept as a symbol: " + warning,
                    sources[i][0]);
        }
    }

    /* v[i] and M[i, j]: an element counted from 1.  The bracket right after
     * a name is the index (with a space it is still a product); it is drawn
     * as a subscript with a place per index, exported as v_{i} and as a
     * MathML msub the import reads back; Numeric takes the element, alone
     * when the vector is written out, and GiAC's 0-based index is never
     * read back one off. */
    testIndex() {
        const parsed = MathAst.parse("M[i, j] + v[k + 1]^2");
        this.Eq(MathAst.source(parsed), "M[i, j] + v[k + 1] ^ 2");
        this.Eq(parsed.left.type, "index");
        this.Eq(MathAst.parse("v [2]").type, "binary", "a space keeps the product");
        this.Eq(Latex.tree(MathAst.parse("M[i, j]")), "M_{i,j}");
        this.Eq(Mathml.source("<math>" + Mathml.node(MathAst.parse("v[2]")) + "</math>"), "v[2]");
        const box = MathLayout.build(MathAst.parse("M[i, j]"), 0, true);
        this.Eq(box.slots.filter((s) => s.kind === "index.argument").length, 2);
        this.Check(StepSource.engine("u[2]") === null, "an unknown vector's index is not GiAC's");
        this.Eq(StepSource.engine("([p, q])[2]"), "([p, q])[(2) - 1]");
        const document = this.doc();
        const sources = [
            ["v := [3, 5, 9]", null, ""],
            ["v[2] =", "5", ""],
            ["k := 1", null, ""],
            ["v[k + 2] - v[1] =", "6", ""],
            ["M := [1, 2; 3, 4]", null, ""],
            ["M[2, 1] =", "3", ""],
            ["w := [2 m, 3 m]", null, ""],
            ["w[2] =", "3 m", ""],
            ["f(i) := v[i]^2", null, ""],
            ["f(3) =", "81", ""],
            ["v[4] =", null, "index 4 is outside 1..3"],
            ["v[1.5] =", null, "an index is a whole number from 1"],
            ["M[1] =", null, "a matrix takes a row and a column: M[i, j]"],
            ["u[2] =", null, "u has no value: an index takes an element of a vector or a matrix"]
        ];
        for (const entry of sources)
            this.math(document, entry[0]);
        if (Symbolic.Available) {
            this.math(document, "a := [p, q, 7]");
            this.math(document, "a[3] =");
            this.math(document, "a[1] =");
        }
        this.engine.evaluateDocument(document);
        sources.forEach((entry, i) => {
            const region = document.regions[i];
            this.Eq(region.error, entry[2], entry[0]);
            if (entry[1] !== null)
                this.Eq(region.result, entry[1], entry[0]);
        });
        if (Symbolic.Available) {
            const r = document.regions;
            this.Eq(r[r.length - 2].result, "7", "a[3] of [p, q, 7]");
            this.Eq(r[r.length - 1].result, "p", "a[1] of [p, q, 7]");
        }
    }

    /* Ranges: a..b and a, b..c are columns; a formula that uses one --
     * by name, written in it, or through a definition -- is worked out per
     * value; an index and a function of vectors take the whole column; two
     * ranges run together; the errors say what is wrong.  `1..5` is never
     * read as 1. and .5, and GiAC is not asked (its a..b is an interval). */
    testRanges() {
        this.Eq(MathAst.source(MathAst.parse("x := 0, 0.25..1")), "x := 0, 0.25..1");
        this.Eq(MathAst.parse("1..5").type, "range");
        this.Eq(MathAst.parse("1…5").type, "range");
        this.Eq(MathAst.parse("1.5").type, "num");
        this.Eq(Latex.tree(MathAst.parse("0, 0.5..2")), "0, 0.5 .. 2");
        this.Eq(Mathml.source("<math>" + Mathml.node(MathAst.parse("1..5")) + "</math>"), "1 .. 5");
        this.Check(StepSource.engine("x*(1..3)") === null, "GiAC is not asked about a range");
        const box = MathLayout.build(MathAst.parse("0, 0.25..1"), 0, true);
        this.Eq(box.slots.filter((s) => s.kind === "range.argument").length, 3);
        const document = this.doc();
        const sources = [
            ["x := 0, 0.25..1", null, ""],
            ["x =", "[0; 0.25; 0.5; 0.75; 1]", ""],
            ["f(t) := t^2 - 1", null, ""],
            ["f(x) =", "[−1; −0.9375; −0.75; −0.4375; 0]", ""],
            ["y := x^2", null, ""],
            ["y + 1 =", "[1; 1.0625; 1.25; 1.5625; 2]", ""],
            ["[x, f(x)] =", "[0  −1; 0.25  −0.9375; 0.5  −0.75; 0.75  −0.4375; 1  0]", ""],
            ["mean(x) =", "0.5", ""],
            ["mean(x^2) =", "0.375", ""],
            ["dimension(x) =", "5", ""],
            ["x[2] =", "0.25", ""],
            ["i := 1..5", null, ""],
            ["x + i =", "[1; 2.25; 3.5; 4.75; 6]", ""],
            ["5..1 =", "[5; 4; 3; 2; 1]", ""],
            ["(1..3)^2 =", "[1; 4; 9]", ""],
            ["T := 0 s, 0.5 s..1 s", null, ""],
            ["2*T =", "[(0 s); (1 s); (2 s)]", ""],
            ["j := 1..4", null, ""],
            ["x + j =", null, "ranges of 5 and 4 values in one formula"],
            ["0, 0..1 =", null, "a range's step is 0"],
            ["1, 0.5..3 =", null, "a range's step goes away from its end"],
            ["0 m..3 m =", null, "a range with units writes its step: a, b..c"],
            ["1..20000 =", null, "a range of more than 10000 values"],
            ["x*a =", null, "a is not defined"]
        ];
        for (const entry of sources)
            this.math(document, entry[0]);
        this.engine.evaluateDocument(document);
        sources.forEach((entry, i) => {
            const region = document.regions[i];
            this.Eq(region.error, entry[2], entry[0]);
            if (entry[1] !== null)
                this.Eq(region.result, entry[1], entry[0]);
        });
        /* a long table keeps every value in its text and draws its first
         * rows, a ⋮ and its last; beside its formula it hangs inside the
         * region, the formula set lower, never above the top */
        const long = this.doc();
        this.math(long, "(1..40)^2 =");
        this.engine.evaluateDocument(long);
        const table = long.regions[0];
        this.Check(table.result.indexOf("; 1600]") > 0, table.result);
        this.Eq(table.resultTree.rows.length, Numeric.shownRows + 2);
        this.Eq(table.resultTree.rows[Numeric.shownRows][0].name, "⋮");
        const ink = Pdf.mathInk(table, Document.defaultMathStyle ? Document.defaultMathStyle() : null);
        this.Check(Pdf.overhang(ink) > 0, "the table is taller than its formula");
        this.Check(Pdf.mathInkSize(ink).height >= ink.result.box.h, "the region holds the table");
    }

    /* A vector defined by its elements, in the paper's order, once per
     * value of a range: Euler's method by hand is euler(…), Fibonacci's
     * numbers read the two before them; a missing element, one used before
     * it is defined, a matrix element and a whole vector as an element say
     * so; y[1] := … and y[i + 1] := … are one y, not a redefinition. */
    testRecurrences() {
        const d = Engine.definition("y[i + 1] := y[i] + h");
        this.Eq(d.element.base, "y");
        this.Eq(d.element.index, "i + 1");
        this.Eq(Engine.baseName("y[i + 1]"), "y");
        const lhs = MathLayout.build(MathAst.parse("y[i + 1] := y[i] + h"), 0, true);
        this.Check(lhs.slots.some((s) => s.kind === "assign.lhs"), "the element is the left side");
        const document = this.doc();
        const sources = [
            ["h := 0.25", null, ""],
            ["x := 0, h..1", null, ""],
            ["i := 1..4", null, ""],
            ["y[1] := 1", null, ""],
            ["y[i + 1] := y[i] + h*(x[i] + y[i])", null, ""],
            ["y =", "[1; 1.25; 1.625; 2.15625; 2.8828125]", ""],
            ["y[5] =", "2.8828125", ""],
            ["euler(x + y, 0, 1, 1, 4) =", "2.8828125", ""],
            ["F[1] := 1", null, ""],
            ["F[2] := 1", null, ""],
            ["n := 3..10", null, ""],
            ["F[n] := F[n - 1] + F[n - 2]", null, ""],
            ["F[10] =", "55", ""],
            ["z[2] := 5", null, "z[1] is not defined"],
            ["w[1] := w[2]", null, "w[2] is used before it is defined"],
            ["w[2] := 3", null, "w[2] is used before it is defined"],
            ["q[1] := [1, 2]", null, "an element of q is a number"],
            ["M[1, 1] := 3", null, "a vector is defined element by element, M[i]; a matrix is not"]
        ];
        for (const entry of sources)
            this.math(document, entry[0]);
        this.engine.evaluateDocument(document);
        sources.forEach((entry, k) => {
            const region = document.regions[k];
            this.Eq(region.error, entry[2], entry[0]);
            if (entry[1] !== null)
                this.Eq(region.result, entry[1], entry[0]);
        });
        this.Eq(Engine.redefinitions(document).length, 0, "y[1] and y[i + 1] are one y");
    }

    /* A plot of two columns: (x, y) is a line through the paper's points
     * with a dot on each, points (x, y) the dots; a parametric curve keeps
     * its range; the columns come from the window's pass, and a worker
     * hands such a plot back. */
    testPlotColumns() {
        const kind = (line) => Plane.classify(line).kind;
        this.Eq(kind("(x, y)"), "data");
        this.Eq(Plane.classify("points (x, x + 1)").line, false);
        this.Eq(kind("(cos(t), sin(t)), 0 <= t <= 2pi"), "parametric");
        const document = this.doc();
        for (const s of ["h := 0.25", "x := 0, h..1", "i := 1..4", "y[1] := 1",
                         "y[i + 1] := y[i] + h*(x[i] + y[i])", "w := [1, 2]"])
            this.math(document, s);
        this.engine.evaluateDocument(document);
        const layout = Plane.layout(400, 300, this.engine,
                                    this.curves(["(x, y)", "points (x, x^2)", "2 exp(x) - x - 1"]),
                                    0, 1, "", "", {});
        this.Eq(layout.errors.length, 0, JSON.stringify(layout.errors));
        const euler = layout.geometry[0].lines[0];
        this.Eq(euler.points.length, 5);
        this.Eq(euler.dots.length, 5);
        this.Eq(euler.points[4][1], 2.8828125);
        this.Eq(layout.geometry[1].lines[0].points.length, 0, "points draw no line");
        this.Eq(layout.geometry[1].lines[0].dots[2][1], 0.25);
        this.Check(layout.box.y[1] >= 2.8828125, "the y range holds the points");
        const short = Plane.layout(400, 300, this.engine, this.curves("(x, w)"), 0, 1, "", "", {});
        this.Eq(short.errors[0], "(x, w) needs two columns of one length: 5 and 2");
        Compiled.unresolved = false;
        Plane.geometry(Plane.classify("(x, y)"), { x: [0, 1], y: [0, 3] },
                       { sample() { return []; } });
        this.Check(Compiled.unresolved, "a worker hands a plot of columns to the window");
        Compiled.unresolved = false;
        const request = Plane.request(400, 300, this.curves("(x, y)"), 0, 1, "", "", {});
        const saved = Compiled.functions;
        const answer = Plane.work(JSON.parse(JSON.stringify(request)));
        Compiled.functions = saved;
        Compiled.constants = null;
        Compiled.unresolved = false;
        this.Check(answer.window === true, JSON.stringify(answer).slice(0, 80));
    }

    /* A worked operation inside a formula is answered first, with every
     * digit its double has, and the rest is Numeric's: an element minus
     * euler(…), a test's p-value doubled, a quantile plus one. */
    testWorkedInside() {
        if (!Symbolic.Available) {
            this.Check(true, "no GiAC");
            return;
        }
        const document = this.doc();
        const sources = [
            ["h := 0.25", null],
            ["x := 0, h..1", null],
            ["i := 1..4", null],
            ["y[1] := 1", null],
            ["y[i + 1] := y[i] + h*(x[i] + y[i])", null],
            ["y[5] - euler(x + y, 0, 1, 1, 4) =", "0"],
            ["2*ttest([5.1, 4.9, 5.6, 5.8, 6.0, 5.3], 5)[2] =", "0.09587984933"],
            ["normalquantile(0.975) + 1 =", "2.959963985"],
            ["sqrt(distance([0, 0], [3, 4])) =", "2.236067977"]
        ];
        for (const entry of sources)
            this.math(document, entry[0]);
        this.engine.evaluateDocument(document);
        sources.forEach((entry, k) => {
            const region = document.regions[k];
            this.Eq(region.error, "", entry[0]);
            if (entry[1] !== null)
                this.Eq(region.result, entry[1], entry[0]);
        });
        this.Eq(this.engine.workedInside("euler(x + y, 0, 1, 1, 4)"), "euler(x + y, 0, 1, 1, 4)",
                "a formula that is one worked operation is its own");
    }

    /* A unit the paper defines is a name like any other, and `to` converts
     * to it: the value over the unit's, shown beside its text; a power, a
     * quotient with a catalogue unit, and a dimension that does not match
     * is the error it is. */
    testPaperUnits() {
        const document = this.doc();
        const sources = [
            ["nudo := 1852 m/h", null, ""],
            ["legua := 5572.7 m", null, ""],
            ["v := 12 nudo", null, ""],
            ["v to nudo =", "12 nudo", ""],
            ["3 legua to legua =", "3 legua", ""],
            ["3 legua^2 to legua^2 =", "3 legua²", ""],
            ["10 nudo to legua/h =", "3.32334416 legua ∕ h", ""],
            ["1 h * 3 nudo to legua =", "0.997003248 legua", ""],
            ["v to km/h =", "22.224 km ∕ h", ""],
            ["2 kg to nudo =", null, "cannot convert M to nudo"]
        ];
        for (const entry of sources)
            this.math(document, entry[0]);
        this.engine.evaluateDocument(document);
        sources.forEach((entry, k) => {
            const region = document.regions[k];
            this.Eq(region.error, entry[2], entry[0]);
            if (entry[1] !== null)
                this.Eq(region.result, entry[1], entry[0]);
        });
    }

    /* A unit the paper declares, 1 nudo := 1852 m/h: read in numbers and
     * units, a unit everywhere (after a number, alone, in `to`), listed by
     * Insert > Unit under its quantity; a taken symbol, one letter and an
     * unreadable definition are its region's error; the person's own units
     * (Engine.globalUnits) are every paper's, a paper's of the same symbol
     * wins, and the next paper starts without this one's. */
    testDeclaredUnits() {
        this.Eq(Engine.definition("1 nudo := 1852 m/h").unit, "nudo");
        const box = MathLayout.build(MathAst.parse("1 nudo := 1852 m/h"), 0, true);
        this.Check(box.slots.some((s) => s.kind === "assign.lhs"), "the declared unit is the left side");
        const saved = Engine.globalUnits;
        Engine.globalUnits = [{ symbol: "CV", definition: "735.49875 W", name: "caballo de vapor" },
                              { symbol: "legua", definition: "5000 m" }];
        try {
            const document = this.doc();
            const sources = [
                ["1 nudo := 1852 m/h", null, ""],
                ["1 legua := 5572.7 m", null, ""],
                ["v := 12 nudo", null, ""],
                ["v to nudo =", "12 nudo", ""],
                ["30 km/h to nudo =", "16.1987041 nudo", ""],
                ["3 legua to m =", "16718.1 m", ""],
                ["40 CV to kW =", "29.41995 kW", ""],
                ["1 kg := 3 m", null, "kg is a unit already"],
                ["1 b := 2 m", null, "\"b\" is not a unit symbol: two or more letters, no digits"],
                ["1 zz := 3 zorgs", null, "zz: \"3 zorgs\" is not numbers and units"]
            ];
            for (const entry of sources)
                this.math(document, entry[0]);
            this.engine.evaluateDocument(document);
            sources.forEach((entry, k) => {
                const region = document.regions[k];
                this.Eq(region.error, entry[2], entry[0]);
                if (entry[1] !== null)
                    this.Eq(region.result, entry[1], entry[0]);
            });
            const listed = Catalog.units.find((u) => u.symbol === "nudo");
            this.Eq(listed && listed.quantity, "Speed");
            this.Eq(Catalog.units.find((u) => u.symbol === "CV").name, "caballo de vapor");
            const next = this.doc();
            this.math(next, "2 nudo =");
            this.engine.evaluateDocument(next);
            this.Check(next.regions[0].error !== "" || next.regions[0].result.indexOf("nudo") >= 0,
                       "another paper has no nudo: " + next.regions[0].result);
            this.Check(!Units.isUnit("nudo"), "the paper's unit went with its paper");
            this.Check(Units.isUnit("CV"), "the person's own unit stays");
        } finally {
            Engine.globalUnits = saved;
            Units.defineUnits([]);
        }
    }

    /* The person's units a paper carries: the ones it uses and those their
     * definitions use, written only when there are some; a carried unit
     * wins over the person's of its symbol (and says so), a declared one
     * over both. */
    testCarriedUnits() {
        const saved = Engine.globalUnits;
        Engine.globalUnits = [{ symbol: "legua", definition: "5572.7 m" },
                              { symbol: "leguas", definition: "2 legua" },
                              { symbol: "CV", definition: "735.49875 W" },
                              { symbol: "nudo", definition: "1852 m/h" }];
        try {
            const document = this.doc();
            this.math(document, "d := 3 leguas");
            document.regions.push({ type: "plot", curves: [{ kind: "function", f: "x * nudo" }],
                                    xmin: 0, xmax: 1 });
            document.regions.push({ type: "text", source: "CV is not used here" });
            const carried = Engine.carriedUnits(document).map((u) => u.symbol);
            this.Eq(carried.join(","), "legua,leguas,nudo");
            this.Check(!("units" in this.doc().toData()), "a paper without carried units writes none");
            document.units = Engine.carriedUnits(document);
            const back = Document.parse(document.toJSON());
            this.Eq(back.units.map((u) => u.symbol).join(","), "legua,leguas,nudo");

            Engine.globalUnits = [{ symbol: "legua", definition: "5000 m" }];
            const paper = this.doc();
            paper.units = [{ symbol: "legua", definition: "5572.7 m" },
                           { symbol: "nudo", definition: "1852 m/h" }];
            this.math(paper, "1 nudo := 2 km/h");
            this.math(paper, "1 legua to m =");
            this.math(paper, "1 nudo to km/h =");
            this.engine.evaluateDocument(paper);
            this.Eq(paper.regions[1].result, "5572.7 m", "the carried legua wins over the person's");
            this.Eq(paper.regions[2].result, "2 km ∕ h", "the declared nudo wins over the carried");
            this.Eq(Engine.unitConflicts(paper).join(","), "legua");
        } finally {
            Engine.globalUnits = saved;
            Units.defineUnits([]);
        }
    }

    /* GiAC's path reads a letter as the numeric one does: `5 * t` is five
     * times the name t (only `5 t` is five tonnes), and `2t` in a function
     * of t is twice its parameter, so k(t) and a dsolve solution in t are
     * formulas, not "the paper does not work this out". */
    testLettersInFormulas() {
        if (!Symbolic.Available) {
            this.Check(true, "no GiAC: the calculator answers");
            return;
        }
        const document = this.doc();
        const sources = [
            ["cos(5*t) =", "cos(5t)", "t"],
            ["2*h + 1 =", "2h + 1", "h"],
            ["k(t) := 2t", null, ""],
            ["k(t) =", "2t", "t"],
            ["k(3) =", "6", ""],
            ["W(t) := dsolve(diff(x, t) = -2x, 1, 0)", null, ""],
            ["W(t) =", "e^(−2t)", "t"],
            ["X(t) := e^(-2t)*cos(5t)", null, ""],
            ["X(t) →", "e^(−2t) ⋅ cos(5t)", ""]
        ];
        for (const entry of sources)
            this.math(document, entry[0]);
        this.engine.evaluateDocument(document);
        for (let i = 0; i < sources.length; i++) {
            const region = document.regions[i];
            this.Eq(region.error, "", sources[i][0]);
            if (sources[i][1] !== null)
                this.Eq(region.result, sources[i][1], sources[i][0]);
            this.Eq(region.warning, sources[i][2]
                    ? "not defined, kept as a symbol: " + sources[i][2] : "", sources[i][0]);
        }
        /* a letter right after its number is still the unit */
        const tonne = this.doc();
        this.math(tonne, "2t + 1 =");
        this.engine.evaluateDocument(tonne);
        this.Check(tonne.regions[0].error !== "", "2t + 1 adds tonnes to a number");
    }

    /* Calculus as it is typed: a limit in either order (the palette
     * writes limit(f, x, a), the other order limit(f, a, x)); a bound
     * variable that is a unit or a constant elsewhere (t the tonne, θ
     * Heaviside's step, m the metre); the antiderivative integrate(f, x);
     * a function whose parameter is followed by a space (`a ` was the are). */
    testCalculusAsTyped() {
        const document = this.doc();
        const sources = [
            ["limit(sin(x)/x, x, 0) =", "1"],
            ["limit(sin(x)/x, 0, x) =", "1"],
            ["limit(1/x, x, 0, 1) =", "+∞"],
            ["diff(t^2, t) =", "2t"],
            ["diff(w^2 + t, w) =", "2w"],
            ["integrate(cos(θ), 0, pi/2, θ) =", "1"],
            ["integrate(x^3, x) =", "x⁴ ∕ 4 + C"],
            ["sum(k^2, 1, 10, k) =", "385"],
            ["integrate(integrate(x*y, 0, x, y), 0, 1, x) =", "0.125"],
            ["q(a) := (1 + a / 2) ^ 2", null],
            ["q(2) =", "4"],
            ["g(a) := limit((1 + a/m)^m, m, infinity)", null],
            ["g(2) =", "7.389056099"],
            ["F(t) := integrate(t*s, 0, 1, s)", null],
            ["F(4) =", "2"]
        ];
        for (const entry of sources)
            this.math(document, entry[0]);
        /* TP8 13: the work along X = (t − 1, t², 2t), 1 <= t <= 3, written in t */
        this.math(document, "integrate(3*(t-1)*1 - (t-1)*(2t)*(2t) + t^2*(2t)*2, 1, 3, t) =");
        this.engine.evaluateDocument(document);
        sources.forEach((entry, k) => {
            const region = document.regions[k];
            this.Eq(region.error, "", entry[0]);
            if (entry[1] !== null)
                this.Eq(region.result, entry[1], entry[0]);
        });
        /* 122/3, a decimal now (decision 12) */
        this.Eq(document.regions[sources.length].result, "40.66666667");
        /* "lim x→a" drawn from either order */
        const qalc = MathAst.limitParts(MathAst.parse("limit(sin(x)/x, 0, x)").args);
        const palette = MathAst.limitParts(MathAst.parse("limit(sin(x)/x, x, 0)").args);
        this.Eq(qalc.variable.name + " " + palette.variable.name, "x x");
        this.Eq(MathAst.source(qalc.point) + " " + MathAst.source(palette.point), "0 0");
        const both = MathAst.limitParts(MathAst.parse("limit(x*a, a, x)").args);
        this.Eq(both.variable.name, "x", "both bare: the one the body uses, Qalculate's order");
        const html = Mathml.node(MathAst.parse("limit(sin(x)/x, 0, x)"));
        this.Check(html.indexOf("<mi>x</mi><mo>&#x2192;</mo><mn>0</mn>") >= 0, html);
    }

    /* Vector calculus written out in diff: grad, div, curl, jacobian,
     * hessian, laplacian, a Taylor polynomial in one or two variables, the
     * derivative of a vector or of a function the paper defines as one;
     * a function defined by a derivative is worked out once (fx(1, 3) was
     * 0); dsolve keeps its own y and x. */
    testVectorCalculus() {
        const document = this.doc();
        const sources = [
            ["f(x, y) := x^2*y^3", null],
            ["fx(x, y) := diff(f(x, y), x)", null],
            ["fx(1, 3) =", "54"],
            ["curl([x - y, x + y], [x, y]) =", "2"],
            ["taylor(e^(x*y), [x, y], [1, 0], 2) =", "(2x ⋅ y + y² + 2) ∕ 2"],
            ["r(t) := [cos(t), sin(t), t]", null],
            ["diff(r(t), t) =", "[−sin(t)  cos(t)  1]"],
            ["diff([t^2, sin(t), t], t) =", "[2t  cos(t)  1]"],
            ["g(x, y) := grad(x^2 + y^2, [x, y])", null],
            ["g(1, 2) =", "[2  4]"],
            ["dsolve(diff(y, x) = 2x, 4, 1) =", "3 + x²"]
        ];
        for (const entry of sources)
            this.math(document, entry[0]);
        this.math(document, "grad(x^2, 3) =");
        this.engine.evaluateDocument(document);
        sources.forEach((entry, k) => {
            this.Eq(document.regions[k].error, "", entry[0]);
            if (entry[1] !== null)
                this.Eq(document.regions[k].result, entry[1], entry[0]);
        });
        this.Check(document.regions[sources.length].error.indexOf("a vector of names") >= 0,
                   document.regions[sources.length].error);
    }

    /* The vector calculus is GiAC's, component by component, each checked
     * with numbers: the paper's names go in first and a call's variables
     * stay free -- all of grad's list, so x := 2 and y := 3 leave the
     * gradient a formula in x and y (Qalculate answered [6x  4]); norm, dot
     * and cross of written vectors are their components, and a derivative
     * inside an integral is worked out first (the arc length). */
    testVectorCalculusGiac() {
        if (!Symbolic.Available) {
            this.Check(true, "no GiAC: the calculator answers");
            return;
        }
        const document = this.doc();
        const sources = [
            ["x := 2", null], ["y := 3", null],
            ["grad(x^2*y, [x, y]) =", "[2x ⋅ y  x²]"],
            ["div([x*y, y^2, z], [x, y, z]) =", "3y + 1"],
            ["curl([y, -x, 0], [x, y, z]) =", "[0  0  −2]"],
            ["hessian(x^2*y, [x, y]) =", "[2y  2x; 2x  0]"],
            ["norm(grad(u^2 + v^2, [u, v])) =", "2√(u² + v²)"],
            ["dot(grad(u^2*v, [u, v]), [1, 1]) =", "2u ⋅ v + u²"],
            ["cross(diff([cos(t), sin(t), t], t), [0, 0, 1]) =", "[cos(t)  sin(t)  0]"],
            ["integrate([1, t], 0, 1, t) =", "[1  0.5]"],
            ["integrate(norm(diff([cos(t), sin(t), t], t)), 0, 2*pi, t) =", "8.885765876"],
            ["integrate(norm(diff([cos(t), sin(t), t], t)), 0, 2*pi, t) →", "2√(2) ⋅ π"],
            ["grad(exp(-u^2), [u]) =", "[−2u ∕ e^(u²)]"]
        ];
        for (const entry of sources)
            this.math(document, entry[0]);
        this.engine.evaluateDocument(document);
        sources.forEach((entry, k) => {
            this.Eq(document.regions[k].error, "", entry[0]);
            if (entry[1] !== null)
                this.Eq(document.regions[k].result, entry[1], entry[0]);
        });
        this.Eq(document.regions[2].resultTree.type, "matrix", "a gradient's tree is a matrix");
    }

    /* implicitdiff(eq, x, y): dy/dx of the implicit relation, with y a
     * function of x; the paper's x and y stay free when they have values,
     * the result is checked by differentiating the relation, and Show steps
     * has its formula card. */
    testImplicitDiff() {
        const card = StepSource.formulaCard("implicitdiff(x^2 + y^2 = 25, x, y)");
        this.Check(card !== null && card.formula.indexOf("dy/dx") >= 0 &&
                   card.formula.indexOf("∂F/∂x") >= 0, "formula card");
        this.Check(StepSource.engine("implicitdiff(x^2 + y^2 = 25, x, y)")
                   .indexOf("implicitdiff(") === 0, "the order stays the engine's");
        this.Eq(StepSource.parameters("implicitdiff(x^2 + y^2 = a, x, y)", null).join(","),
                "a", "x and y are the relation's variables");
        if (!Symbolic.Available) {
            this.Check(true, "no GiAC");
            return;
        }
        const document = this.doc();
        this.math(document, "x := 2");
        this.math(document, "y := 3");
        this.math(document, "implicitdiff(x^2 + y^2 = 25, x, y) =");
        this.math(document, "implicitdiff(x*y = 6, x, y) =");
        this.engine.evaluateDocument(document);
        const r = document.regions;
        this.Eq(r[0].error, "");
        this.Eq(r[1].error, "");
        this.Eq(r[2].error, "");
        this.Check(r[2].result.indexOf("x") >= 0 && r[2].result.indexOf("y") >= 0 &&
                   r[2].result.indexOf("−") >= 0, r[2].result);
        this.Eq(StepSource.agrees(r[2].result, "-x/y", null), true,
                "the paper's and engine's answers agree");
        this.Check(r[3].result.indexOf("x") >= 0 && r[3].result.indexOf("y") >= 0,
                   r[3].result);
    }

    /* Directional derivatives and tangent planes: dirderiv and tangentplane,
     * with variables explicit or inferred, checked with numbers and with a
     * formula card for Show steps.  The old FlowCE names are not functions. */
    testCalculus3() {
        const cards = [
            ["dirderiv(x^2 + y^2, [x, y], [1, 2], [3, 4])", "Directional derivative"],
            ["tangentplane(x^2 + y^2, [x, y], [1, 2])", "Tangent plane"],
            ["tangentplane(x^2 + y^2 + z^2 = 14, [x, y, z], [1, 2, 3])", "Tangent plane"]
        ];
        for (const entry of cards) {
            const card = StepSource.formulaCard(entry[0]);
            this.Check(card !== null && card.title === entry[1] && card.formula.length > 10,
                       entry[0] + ": " + (card ? card.title + " " + card.formula : "none"));
        }
        this.Check(StepSource.formulaCard("diff(x^2, x)") === null,
                   "a derivative has no operation card of its own");
        this.Check(Worked.topics.vectorcalculus.operations.join(",") ===
                   "dirderiv,dirderivto,tangentplane,implicitdiff,linearize," +
                   "chainrule,changevars,secondderivtest,tripleproduct," +
                   "multiintegrate,averagevalue,centerofmass,surfacearea," +
                   "errorprop,lagrange,relatedrates,line,linedir,plane,planen," +
                   "lineeq,lineeqd,planeeq,distpointline,distpointplane," +
                   "distlines,projectpointline,projectpointplane," +
                   "intersectlineplane,unit,proj,angle",
                   "the worked topic lists its operations");
        this.Check(Worked.topics.linearalgebra.operations.join(",") ===
                   "rref,rank,trace,nullspace,eigenvalues,eigenvectors," +
                   "characteristicpoly,gramschmidt,columnspace,rowspace,lu,qr," +
                   "cholesky,linsolve,diagonalize,svd,svds",
                   "the linear algebra topic lists its operations");
        this.Check(Worked.topics.precalculus.operations.join(",") ===
                   "midpoint,slope,distance,completesquare",
                   "the precalculus topic lists its operations");
        this.Check(Worked.topics.algebra.operations.join(",") ===
                   "partialfractions,trigexpand",
                   "the algebra topic lists its operations");
        this.Check(Worked.topics.odes.operations.join(",") ===
                   "separable,firstorderlinear,secondorder," +
                   "byundeterminedcoefficients,byvariationofparameters," +
                   "cauchyEuler,bylaplacetransform,byseries,reduceorder",
                   "the differential equations topic lists its operations");
        this.Check(Worked.topics.statistics.operations.join(",") ===
                   "correlation,covariance,skewness,kurtosis,quartile," +
                   "percentile,mode,frequencytable,normalpdf,normalcdf," +
                   "normalquantile,binomialpdf,binomialcdf,binomialquantile," +
                   "studenttpdf,studenttcdf,studenttquantile,chisquarepdf," +
                   "chisquarecdf,chisquarequantile,poissonpdf,poissoncdf," +
                   "poissonquantile,ztest,ttest,ttest2,chi2test," +
                   "chi2independence,anova1,linregtest,ztest2,ttestpaired," +
                   "fpdf,fcdf,fquantile",
                   "the statistics topic lists its operations");
        this.Check(Worked.topics.numerical.operations.join(",") ===
                   "trapezoid,simpson,richardson,adaptive,bisection,brent," +
                   "newton,secant,broyden,neldermead,interpolate,euler,heun," +
                   "rungekutta,cubicspline,lspline,pspline,cspline",
                   "the numerical topic lists its operations");
        if (!Symbolic.Available) {
            this.Check(true, "no GiAC");
            return;
        }
        const document = this.doc();
        const sources = [
            ["x := 2", null, ""], ["y := 3", null, ""],
            ["dirderiv(x^2 + y^2, [x, y], [1, 2], [3, 4]) =", "4.4", ""],
            ["dirderiv(x^2 + y^2, [x, y], [1, 2], [3, 4]) →", "22 ∕ 5", ""],
            ["dirderiv(x^2 + y^2, [1, 2], [3, 4]) =", "4.4", ""],
            ["tangentplane(x^2 + y^2, [x, y], [x=1, y=2]) =",
             "z = 2x + 4y − 5", ""],
            ["tangentplane(x^2 + y^2, [x, y], [1, 2]) =",
             "z = 2x + 4y − 5", ""],
            ["tangentplane(x^2 + y^2 + z^2 = 14, [x, y, z], [1, 2, 3]) =",
             "2x + 4y + 6z = 28", ""],
            ["tangentplane(x^2 + y^2 + z^2 = 14, [1, 2, 3]) =",
             "2x + 4y + 6z = 28", ""],
            ["dirderiv(x^2 + y^2, [x, y], [1, 2], [0, 0]) =", null,
             "the zero vector: no direction"],
            ["tangentplane(x^2 + y^2 + z^2 = 9, [x, y, z], [1, 2, 3]) =", null,
             "this point is not on the surface"],
            ["dirv(x^2 + y^2, [x, y], [1, 2], [3, 4]) =", null,
             "not a function the paper knows"],
            ["tplane(x^2 + y^2, [x, y], [1, 2]) =", null,
             "not a function the paper knows"]
        ];
        for (const entry of sources)
            this.math(document, entry[0]);
        this.engine.evaluateDocument(document);
        sources.forEach((entry, k) => {
            const region = document.regions[k];
            if (entry[2])
                this.Check(region.error.indexOf(entry[2]) >= 0,
                           entry[0] + ": " + region.error);
            else
                this.Eq(region.error, "", entry[0]);
            if (entry[1] !== null)
                this.Eq(region.result, entry[1], entry[0]);
        });
        const plane = sources.findIndex((entry) =>
            entry[0] === "tangentplane(x^2 + y^2, [x, y], [1, 2]) =");
        this.Eq(document.regions[plane].resultTree.type, "binary",
                "a tangent plane is a relation");
    }

    /* A unit in a definite integral's or a limit's limits: x = s U, U the
     * limits' SI unit, leaves U a constant factor and the limits numbers;
     * GiAC answers, Numeric writes the quantity.  Limits of two dimensions
     * or on a temperature scale (decision 25) are the region's error. */
    testUnitLimits() {
        if (!Symbolic.Available) {
            this.Check(true, "no GiAC: the calculator answers");
            return;
        }
        const document = this.doc();
        const sources = [
            ["k := 200 N/m", null, ""],
            ["integrate(k*x, 0 m, 0.1 m, x) =", "1 J", ""],
            ["integrate(x^2, 0, 2 m, x) =", "2.666666667 m³", ""],
            ["integrate(1/x, 1 m, 2 m, x) =", "0.6931471806", ""],
            ["integrate(1, 0 km, 1 km, x) =", "1000 m", ""],
            ["sum(n, 1, 4, n) * 1 m =", "10 m", ""],
            ["limit(sin(x)/x, 0, x) * 1 m =", "1 m", ""],
            ["integrate(x, 0 m, 2 m, x) →", "2 m²", ""],
            ["integrate(x, 0 m, 2 s, x) =", null, "different units"],
            ["integrate(x, 0 °C, 2 °C, x) =", null, "temperature scale"]
        ];
        for (const entry of sources)
            this.math(document, entry[0]);
        this.engine.evaluateDocument(document);
        sources.forEach((entry, k) => {
            const region = document.regions[k];
            if (entry[2])
                this.Check(region.error.indexOf(entry[2]) >= 0, entry[0] + ": " + region.error);
            else
                this.Eq(region.error, "", entry[0]);
            if (entry[1] !== null)
                this.Eq(region.result, entry[1], entry[0]);
        });
    }

    /* Definitions are the paper's own: a name is Numeric's value, a
     * function its source, Y(x) := dsolve(…) the solution GiAC wrote out,
     * and no calculator beside it.  A final error
     * (a sum of two dimensions) is the region's; a formula in names with no
     * value is GiAC's, exact. */
    testOwnDefinitions() {
        if (!Symbolic.Available) {
            this.Check(true, "no GiAC: the calculator answers");
            return;
        }
        const document = this.doc();
        const sources = [
            ["x := 2 m + 3 ft", "2.9144 m", ""],
            ["k := 200 N/m", null, ""],
            ["E := k*(0.1 m)^2/2", "1 J", ""],
            ["f(t) := 3 t^2 m", "", ""],
            ["bad := 2 m + 3", null, "units do not match"],
            ["Y(x) := dsolve(diff(y, x, 2) - diff(y, x) - 2y = 4x^2, [1, 4], 0)", "", ""],
            ["Y(1) =", "12.51387108", ""],
            ["f(2) =", "12 m", ""],
            ["a*b + a*b =", "2a ⋅ b", ""],
            ["Y(u) =", "2e^(2u) + 2e^(−u) − 2u² + 2u − 3", ""]
        ];
        for (const entry of sources)
            this.math(document, entry[0]);
        this.engine.evaluateDocument(document);
        sources.forEach((entry, k) => {
            const region = document.regions[k];
            if (entry[2])
                this.Check(region.error.indexOf(entry[2]) >= 0, entry[0] + ": " + region.error);
            else
                this.Eq(region.error, "", entry[0]);
            if (entry[1] !== null)
                this.Eq(region.result, entry[1], entry[0]);
        });
        this.Eq(document.regions[5].worked.text, "2 e ^ (2 x) + 2 e ^ (-x) - 2 x ^ 2 + 2 x - 3",
                "the solution is the function");
        this.Eq(Engine.ownDefinitions, 5, "every definition but the bad one the paper's own");
        this.Check(document.regions[8].warning.indexOf("kept as a symbol: a, b") >= 0,
                   document.regions[8].warning);
    }

    /* The special functions GiAC writes by its own names (Zeta, Psi, Gamma,
     * LambertW) are the paper's, and an integral GiAC leaves as it was
     * asked has no closed form, which the region says. */
    testSpecialFunctionsInGiac() {
        if (!Symbolic.Available) {
            this.Check(true, "no GiAC");
            return;
        }
        const document = this.doc();
        for (const source of ["sum(1/k^3, 1, infinity, k) =", "sum(1/k^3, 1, infinity, k) →",
                              "diff(gamma(x), x) =", "integrate(sin(t)/t, t) =",
                              "integrate(x*tan(x), x) ="])
            this.math(document, source);
        this.engine.evaluateDocument(document);
        const r = document.regions;
        this.Eq(r[0].result, "1.202056903");
        this.Eq(r[1].result, "zeta(3)");
        this.Eq(r[2].result, "digamma(x) ⋅ gamma(x)");
        this.Eq(r[3].result, "Si(t) + C");
        this.Eq(r[4].error, "GiAC finds no closed form for this integral");
    }

    /* A GiAC server that stops without an answer is a crash, distinct from a
     * timeout: the region carries the failure kind and an agent request for
     * the formula, and a cached pass keeps both. */
    testSymbolicCrash() {
        const request = Symbolic.agentRequest(
            { source: "integrate(x^2, x)", failure: "crash",
              error: "GiAC crashed while working this out" },
            "giac-flow 0.1.0, Giac test");
        this.Check(request.indexOf("Formula: integrate(x^2, x)") >= 0, request);
        this.Check(request.indexOf("Kind: crash") >= 0, request);
        this.Check(request.indexOf("Engine: giac-flow") >= 0, request);

        if (!Symbolic.Available || typeof GiacFlow === "undefined") {
            this.Check(true, "no GiAC");
            return;
        }
        const original = GiacFlow.call;
        try {
            GiacFlow.call = (req) => GiacFlow.failed(
                req, false, "the engine stopped without an answer (exit 139)", 1, true);
            const document = this.doc();
            this.math(document, "integrate(x^2, x) =");
            this.engine.evaluateDocument(document);
            const region = document.regions[0];
            this.Check(region.error.indexOf("crashed") >= 0, region.error);
            this.Eq(region.failure, "crash");
            this.engine.evaluateDocument(document);
            this.Eq(region.failure, "crash", "a cached pass keeps the failure");
        } finally {
            GiacFlow.call = original;
        }
        this.Eq(GiacFlow.Eval("2+2"), "4");
    }

    /* A polynomial with no real root answers its complex roots: GiAC's
     * csolve when solve says none, each checked by substitution with
     * complex arithmetic. */
    testComplexSolve() {
        if (!Symbolic.Available) {
            this.Check(true, "no GiAC");
            return;
        }
        const document = this.doc();
        for (const source of ["solve(x^2 + 1 = 0, x) =",
                              "solve(x^2 + x + 1 = 0, x) =",
                              "solve(x^3 + 1 = 0, x) =",
                              "solve(x^2 - 4 = 0, x) ="])
            this.math(document, source);
        this.engine.evaluateDocument(document);
        const r = document.regions;
        this.Eq(r[0].error, "");
        this.Eq(r[0].result, "[i  −i]");
        this.Eq(r[1].error, "");
        this.Check(r[1].result.indexOf("√(3)") >= 0 &&
                   r[1].result.indexOf("i") >= 0, r[1].result);
        this.Check(r[2].result.indexOf("−1") >= 0 &&
                   r[2].result.indexOf("√(3)") >= 0, r[2].result);
        this.Eq(r[3].result, "[−2  2]");
    }

    /* A reason belongs to its region: a failed integral's diagnostic does
     * not explain a later formula, and a formula neither engine answers
     * says what Numeric saw (a logarithm of zero, a pole). */
    testDiagnosticsArePerRegion() {
        if (!Symbolic.Available) {
            this.Check(true, "no GiAC");
            return;
        }
        const document = this.doc();
        for (const source of ["integrate(1/x, -1, 1, x) =", "ln(0) =",
                              "tan(pi/2) =", "log(-1, 10) =", "atan2(0,0) ="])
            this.math(document, source);
        this.engine.evaluateDocument(document);
        const r = document.regions;
        this.Check(r[0].error.indexOf("not bounded near x = 0") >= 0, r[0].error);
        this.Eq(r[1].error, "the logarithm of zero is not defined");
        this.Eq(r[2].error, "a tangent across one of its poles");
        this.Eq(r[3].error, "the logarithm of a negative number is not defined");
        this.Eq(r[4].error, "an angle of a point that may be the origin");
    }

    /* A 3D scene's questions are the paper's: GiAC solves an equation for
     * z, each root checked where it is real (a sphere's two caps), and a
     * point's numbers are the plots' closures. */
    testSceneWithoutQalculate() {
        if (!Symbolic.Available) {
            this.Check(true, "no GiAC: nothing solves for z");
            return;
        }
        const sphere = Scene3D.solveForZ("x^2 + y^2 + z^2 = 4");
        this.Eq(sphere.length, 2, sphere.join(" | "));
        this.Eq(Scene3D.solveForZ("x = sqrt(y^2 + z^2)").length, 2);
        this.Eq(Scene3D.value("sqrt(2)/2"), Math.SQRT1_2);
    }

    /* dsolve in closed form, on the guide's equations (TP1, TP12): linear
     * of any order with constant coefficients (variation of parameters,
     * undetermined coefficients), first order linear, Bernoulli, exact
     * (with μ(x) or μ(y)) and homogeneous, linear systems with constant
     * coefficients; each answer checked in the equation and shown without
     * its decimal side.  GiAC's desolve answers first (decision 18), the
     * paper's own solver what GiAC does not solve in a form as good (an
     * implicit or exact solution, a system, a floor of x, constants mixed
     * between terms).  Qalculate's own said 0 to x y' − y = 2x² y. */
    testOdeClosedForm() {
        const document = this.doc();
        const sources = [
            ["dsolve(diff(y, x, 2) + y = sec(x)) =",
             "C2 ⋅ sin(x) + C1 ⋅ cos(x) + x ⋅ sin(x) + cos(x) ⋅ ln(|cos(x)|)"],
            ["dsolve(x*diff(y, x) - y = 2x^2*y) =",
             "C1 ⋅ x ⋅ e^(x²)"],
            ["dsolve(diff(y, x, 4) - y = 0) =",
             "C4 ⋅ sin(x) + C3 ⋅ cos(x) + C2 ⋅ e^x + C1 ∕ e^x"],
            ["dsolve(diff(y, x, 2) + 2diff(y, x) + 2y = sin(2x) + cos(2x), [0, 1], 0) =",
             "e^(−x) ⋅ ((3 ∕ 10) ⋅ cos(x) + (11 ∕ 10) ⋅ sin(x)) + (−3cos(2x) + sin(2x)) ∕ 10"],
            ["dsolve(diff(y, x) - 2y/x = x^2*sin(3x)) =", "(3C1 ⋅ x² − x² ⋅ cos(3x)) ∕ 3"],
            /* the form is GiAC's to write (with |x² − 1| or without); the
             * contract, checked below, is that it solves the equation */
            ["dsolve((x^2 - 1)*diff(y, x) + x*y*(1 - y) = 0) =", null],
            ["dsolve(diff(y, x) = (x*y^2 - 1)/(1 - x^2*y), 1, -1) =", "−y² ⋅ x² + 2y + 2x = −1"],
            ["dsolve(diff(y, x) = (y + x*cos(y/x)^2)/x, pi/4, 1) =", "x ⋅ atan(ln(x ⋅ e))"],
            ["dsolve(y^2*cos(x) + (4 + 5y*sin(x))*diff(y, x) = 0) =", "C1 = y⁵ ⋅ sin(x) + y⁴"],
            ["dsolve(diff(y, t, 2) + 4diff(y, t) + 5y = 0, [1, 0], 0) =",
             "e^(−2t) ⋅ (cos(t) + 2sin(t))"],
            ["dsolve(diff(y, x, 2) + w^2*y = 0) =", "C1 ⋅ cos(w ⋅ x) − C2 ⋅ sin(w ⋅ x)"],
            ["k := 4", null],
            ["dsolve(diff(y, x, 2) + k*y = 0) =", "C1 ⋅ cos(2x) + C2 ⋅ sin(2x)"],
            ["Y(t) := dsolve(diff(y, t, 2) + y = 0, [1, 0], 0)", null],
            ["Y(pi) =", "−1"],
            /* systems, by e^(tA): TP12 15e (a mass matrix) and 15f */
            ["dsolve([diff(a, t) + 2diff(b, t) = -a - b - c; diff(a, t) + diff(b, t) = -a - c; " +
             "-2diff(b, t) + diff(c, t) = b], [1, 1, -2], 0) =",
             "[−2e^(−t) + 3; e^(−t); e^(−t) − 3]"],
            ["dsolve([diff(x, t) = 3x - y/2 - 3t^2 - t/2 + 3/2; diff(y, t) = 2y - 2t - 1], [2, 3], 0) =",
             "[t² + t + e^(3t) + e^(2t); t + 2e^(2t) + 1]"],
            ["dsolve([diff(x, t) = -y; diff(y, t) = x], [1, 0], 0) =", "[cos(t); sin(t)]"]
        ];
        for (const entry of sources)
            this.math(document, entry[0]);
        this.math(document, "dsolve(diff(y, x, 2) + x*y = 0) =");
        this.math(document, "dsolve(diff(y, x, 2) - y = 0, 1, 0) =");
        this.math(document, "dsolve([diff(x, t) = x*y; diff(y, t) = x]) =");
        this.engine.evaluateDocument(document);
        sources.forEach((entry, k) => {
            this.Eq(document.regions[k].error, "", entry[0]);
            if (entry[1] !== null)
                this.Eq(document.regions[k].result, entry[1], entry[0]);
        });
        /* Bernoulli: y = 1/(1 + C√|x² − 1|), so for |x| > 1 a constant and a
         * root of x² − 1; whichever way GiAC writes it, it solves the equation */
        const bernoulli = "(x^2 - 1)*diff(y, x) + x*y*(1 - y) = 0";
        const found = Symbolic.dsolve("dsolve(" + bernoulli + ")", this.engine, {});
        this.Check(!!found && !!found.Tree, "the Bernoulli equation is answered");
        if (found && found.Tree) {
            this.Check(found.Text.indexOf("C1") >= 0 && found.Text.indexOf("√(x² − 1)") >= 0,
                       found.Text);
            this.Check(Symbolic.solves(MathAst.parse(bernoulli), "y", "x", 1, found.Tree, [], null),
                       "the answer solves it: " + found.Text);
        }
        const n = sources.length;
        this.Check(document.regions[n].error.indexOf("constant coefficients") >= 0,
                   document.regions[n].error);
        this.Check(document.regions[n + 1].error.indexOf("2 initial values") >= 0,
                   document.regions[n + 1].error);
        this.Check(document.regions[n + 2].error.indexOf("constant coefficients") >= 0,
                   document.regions[n + 2].error);
    }

    /* The guide's worked examples (examples/guide-examples.mpaper): ∞ from
     * the palette, a double integral whose antiderivative has complex
     * logarithms, a family's equation and its orthogonal trajectories, an
     * ODE run to both sides of x0, a cases function in a plot, a 3D box
     * whose z is scaled. */
    testGuideExamples() {
        const document = this.doc();
        const sources = [
            ["integrate(e^(-x^2), -∞, ∞, x) =", "1.772453851"],
            ["integrate(integrate(1, -sqrt(4 - y^2), 2 - y^2, x), -sqrt(3), sqrt(3), y) =",
             "9.384942627"],
            ["diffeq(y = C*e^x, C) =", "diff(y, x) = y"],
            ["orthogonal(y = C*e^x, C) =", "C1 = y² ∕ 2 + x"],
            ["diffeq(x^2 + 4y^2 = C) =", "diff(y, x) = −x ∕ (4y)"],
            ["orthogonal(x^2 + y^2 = 2a*x, a) =", "C1 = x² ∕ y + y"],
            ["orthogonal(y*(C*x + 1) = x) =", "cbrt(3C1 − x³)"],
            ["dsolve(diff(y, x) = -1/y) =", "C1 = y² ∕ 2 + x"],
            ["dsolve(diff(y, x) = -1/y, 1, 0) =", "√(−2x + 1)"],
            ["h(x, y) := cases([x^2 + y^2, x >= 0; -x^2 + y^2])", null],
            /* in a symbol the answer has no decimal side, which wrote π as
             * 1.570796327; defined as a function it takes values */
            ["integrate(x*cos(a*x), 0, π/2, x) =",
             "(a ⋅ π ⋅ sin(a ⋅ π ∕ 2) + 2cos(a ⋅ π ∕ 2)) ⋅ 1 ∕ 2 ∕ a² − 1 ∕ a²"],
            ["I(a) := integrate(x*cos(a*x), 0, π/2, x)", null],
            ["I(3) =", "−0.6347098867"],
            ["limit(I(a), a, 0) =", "1.23370055"]
        ];
        for (const entry of sources)
            this.math(document, entry[0]);
        document.regions.push({ type: "ode", expression: "2x", x0: "0", y0: "2",
                                x1: "-1, 1", steps: "20" });
        document.regions.push({ type: "ode", expression: "2x", x0: "0", y0: "2",
                                x1: "1, 2", steps: "20" });
        this.engine.evaluateDocument(document);
        sources.forEach((entry, k) => {
            this.Eq(document.regions[k].error, "", entry[0]);
            if (entry[1] !== null)
                this.Eq(document.regions[k].result, entry[1], entry[0]);
        });
        const both = document.regions[sources.length];
        this.Eq(both.result, "y(-1) = 3; y(1) = 3");
        this.Eq(both.xmin, -1);
        this.Eq(both.xmax, 1);
        this.Eq(both.samples.length, 21);
        this.Check(this.near(both.samples[10], 2, 1e-12), "y(0) in the middle: " + both.samples[10]);
        this.Check(document.regions[sources.length + 1].error.indexOf("each side of x0") >= 0,
                   document.regions[sources.length + 1].error);
        /* the paper's cases function, compiled for a plot */
        const h = Compiled.of("h(x, y)");
        this.Eq(h(-2, 3), 5);
        this.Eq(h(2, 3), 13);
        this.Eq(Compiled.of("if(x > 0, 1, 2)")(-1, 0), 2);
        /* z drawn to a box: 1:8 for z from −64 to 64 over 16, ×3 for a ribbon */
        this.Eq(Plot3D.zScale({ x: [-8, 8], y: [-8, 8], z: [-64, 64] }), 1 / 8);
        this.Eq(Plot3D.zScale({ x: [-6, 6], y: [-4, 4], z: [-0.5, 1.2] }), 3);
        this.Eq(Plot3D.zScale({ x: [-3, 3], y: [-3, 3], z: [0, 6] }), 1);
        /* the derivative at a point, diff(f, x, n, a), laid out for the 2D
         * editor: its fallback was given the arguments unbuilt, and the
         * paper did not open */
        const atPoint = MathLayout.layoutTree(MathAst.parse("diff(f(2 + 3t, 1 + 4t), t, 1, 0) ="));
        this.Check(atPoint !== null && atPoint.w > 0, "diff at a point");
        /* the panels: a projection needs the curve and a level panel its set,
         * so without them there is nothing to draw; the cut needs neither */
        const kinds = (scene, asked) => Plot3D.panelList(scene, asked).map((q) => q.kind).join(",");
        this.Eq(kinds({ curve: null, levelSets: [] }, [{ kind: "projection" }]), "");
        this.Eq(kinds({ curve: {}, levelSets: [] }, [{ kind: "projection" }, { kind: "cut-y0" }]),
                "projection,cut-y0");
        this.Eq(kinds({ curve: null, levelSets: [{ at: 1 }, { at: 2 }] },
                      [{ kind: "cut-y0" }, { kind: "levels" }, { kind: "levels" }, { kind: "levels" }]),
                "cut-y0,levels,levels");
        /* a surface with no y: its cut with y = 0 is its projection on xz */
        this.Check(Plot3D.alongY({ curve: null, surfaces: [{ kind: "z", pieces: ["sin(x)/x"] }] }), "sin(x)/x");
        this.Check(!Plot3D.alongY({ curve: null, surfaces: [{ kind: "z", pieces: ["y^2 - x^2"] }] }), "y^2 - x^2");
    }

    /* A single letter the paper does not define is a symbolic constant
     * inside a calculus call, as an answer "in terms of R" asks: R is not
     * the roentgen there, nor a the are.  A call that writes a quantity
     * (2 m) keeps its units, and a defined name its value. */
    testCalculusSymbolicConstants() {
        const document = this.doc();
        const sources = [
            ["integrate(integrate(integrate(ρ^2*sin(φ), 0, R, ρ), 0, pi, φ), 0, 2pi, θ) =",
             "4R³ ⋅ π ∕ 3"],
            ["integrate(R^2*sin(φ), 0, pi, φ) =", "2R²"],
            ["diff(m*g*h, h) =", "m ⋅ g"],
            ["integrate(2 m * x, 0, 1, x) =", "1 m"],
            ["integrate(b*x, 0, 2, x) =", "6"],
            ["b := 3", null]
        ];
        for (const entry of sources)
            this.math(document, entry[0]);
        this.engine.evaluateDocument(document);
        sources.forEach((entry, k) => {
            this.Eq(document.regions[k].error, "", entry[0]);
            if (entry[1] !== null)
                this.Eq(document.regions[k].result, entry[1], entry[0]);
        });
    }

    /* The 2D plane: each line of a plot read by its shape, as the guide's
     * exercises write it, and its geometry inside the box. */
    testPlotPlane() {
        const kind = (line) => Plane.classify(line).kind;
        this.Eq(["sin(x)", "y = x^2", "x = y^2 - 1", "(cos(t), sin(t)), 0 <= t <= pi",
                 "r = 1 + cos(θ), 0 <= θ <= 2pi", "x^2 + 4y^2 = 4", "x^2 + 4y^2 = C, C = 1, 2",
                 "(x+1)*(y-2x) > 0", "field (2y - x, x) through (1, 0)"].map(kind).join(" "),
                "explicit graph graph parametric polar implicit implicit region field");
        this.Check(!Plane.needed(this.curves(["sin(x)", "x^2"])) &&
                   Plane.needed(this.curves(["sin(x)", "x^2 + y^2 = 1"])),
                   "only a plane line needs the plane");
        const box = { x: [-3, 3], y: [-3, 3] };
        const off = (lines, f) => {
            let worst = 0;
            for (const line of lines)
                for (const q of line.points)
                    if (q)
                        worst = Math.max(worst, Math.abs(f(q)));
            return worst;
        };
        /* a family: one closed ellipse per value, on its curve */
        const family = Plane.geometry(Plane.classify("x^2 + 4y^2 = C, C = 1, 4"), box, null);
        this.Eq(family.lines.length, 2);
        this.Check(off(family.lines.filter((l) => l.value === "1"), (q) => q[0] * q[0] + 4 * q[1] * q[1] - 1) < 1e-6,
                   "on x^2 + 4y^2 = 1");
        /* polar: the cardioid starts at (2, 0) */
        const cardioid = Plane.geometry(Plane.classify("r = 1 + cos(θ), 0 <= θ <= 2pi"), box, null);
        const first = cardioid.lines[0].points[0];
        this.Check(this.near(first[0], 2, 1e-12) && this.near(first[1], 0, 1e-12), first.join(", "));
        /* TP2 05a: the natural domain of ln((x + 1)(y - 2x)), strict, so
         * its edges are dashed; every filled point is inside */
        const domain = Plane.geometry(Plane.classify("(x+1)*(y-2x) > 0"), box, null);
        let worst = 0, count = 0;
        for (const poly of domain.fills)
            for (const q of poly) {
                count++;
                worst = Math.min(worst, (q[0] + 1) * (q[1] - 2 * q[0]));
            }
        this.Check(count > 1000 && worst > -1e-9, count + " points, worst " + worst);
        this.Check(domain.lines.length > 0 && domain.lines.every((l) => l.dash), "dashed edges");
        /* a disc cut by y >= x: closed edges, filled half */
        const half = Plane.geometry(Plane.classify("x^2 + y^2 <= 4, y >= x"), box, null);
        let area = 0;
        for (const poly of half.fills)
            for (let i = 0; i < poly.length; i++) {
                const a = poly[i], b = poly[(i + 1) % poly.length];
                area += (a[0] * b[1] - b[0] * a[1]) / 2;
            }
        this.Check(this.near(area, 2 * Math.PI, 0.02), "half the disc: " + area);
        /* a field line of (-y, x) through (1, 0) is the unit circle */
        const swirl = Plane.geometry(Plane.classify("field (-y, x) through (1, 0)"), box, null);
        this.Check(swirl.arrows.length > 200, swirl.arrows.length + " arrows");
        this.Check(off(swirl.lines, (q) => Math.hypot(q[0], q[1]) - 1) < 1e-6, "on the unit circle");
        /* what it cannot read says so */
        let message = "";
        try { Plane.classify("field (x)"); } catch (e) { message = e.message; }
        this.Check(message.indexOf("field (P(x, y), Q(x, y))") >= 0, message);
        /* the region keeps a y range and equal units only when given */
        const plot = Document.parse(JSON.stringify({ format: "bintana-mathpaper/1", regions: [
            { type: "plot", curves: [{ kind: "implicit", equation: "x^2 + y^2 = 1" }], xmin: -2, xmax: 2, ymin: -1, ymax: 1, equal: true },
            { type: "plot", curves: [{ kind: "function", f: "sin(x)" }], xmin: 0, xmax: 1, ymin: 2, ymax: 1 }] })).regions;
        this.Check(plot[0].ymin === -1 && plot[0].ymax === 1 && plot[0].equal === true, JSON.stringify(plot[0]));
        this.Check(plot[1].ymin === undefined && plot[1].equal === undefined, JSON.stringify(plot[1]));
        /* a range end is a formula: its value, and the text kept beside it */
        this.Check(Math.abs(Plot.bound("2*pi") - 2 * Math.PI) < 1e-12, "2*pi");
        this.Check(Math.abs(Plot.bound("-π/2") + Math.PI / 2) < 1e-12, "-π/2");
        this.Check(Plot.bound("1,5") === 1.5 && Plot.bound("−3") === -3, "plain numbers");
        this.Check(Number.isNaN(Plot.bound("")) && Number.isNaN(Plot.bound("two")), "not a number");
        const texts = Document.parse(JSON.stringify({ format: "bintana-mathpaper/1", regions: [
            { type: "plot", curves: [{ kind: "function", f: "sin(x)" }], xmin: 0, xmax: 6.28, xmaxText: " 2*pi ", ymin: -1, ymax: 1, ymaxText: "1" }] })).regions[0];
        this.Check(texts.xmaxText === "2*pi" && texts.xminText === undefined && texts.ymaxText === "1", JSON.stringify(texts));
        /* a curve that cannot be read says why; a good one says nothing */
        this.Check(Plot.curveProblem({ kind: "function", f: "sin(x)" }) === "" &&
                   Plot.curveProblem({ kind: "implicit", equation: "x^2 + y^2 = 1" }) === "",
                   "good curves");
        for (const bad of [{ kind: "field", p: "1", q: "" },
                           { kind: "parametric", x: "cos(t)", y: "sin(t)", range: ["0", ""] },
                           { kind: "family", equation: "x^2 + y^2 = C", values: [] },
                           { kind: "implicit", equation: "x^2 + y^2" }]) {
            const why = Plot.curveProblem(bad);
            this.Check(why !== "", "no problem reported for " + JSON.stringify(bad) + ": " + why);
        }
        /* the x axis in radians */
        const pt = Plot.piTicks(0, 2 * Math.PI, 5);
        this.Check(pt && pt.map((v) => Plot.piText(v)).join(" ") === "0 π/2 π 3π/2 2π", JSON.stringify(pt));
        this.Check(Plot.piText(-Math.PI / 3) === "−π/3" && Plot.piText(5 * Math.PI / 12) === "5π/12" &&
                   Plot.piText(1.5) === "1.5", "piText");
        this.Check(Plot.piTicks(0, 0.5, 5) === null, "a narrow span keeps the plain marks");
        const radians = Document.parse(JSON.stringify({ format: "bintana-mathpaper/1", regions: [
            { type: "plot", curves: [{ kind: "function", f: "sin(x)" }], xmin: 0, xmax: 6.28, xpi: true }] })).regions[0];
        this.Check(radians.xpi === true && Plot.regionOptions(radians).xpi === true, JSON.stringify(radians));
        const png = Drawing.ToPng(400, 300, (p, w, h) =>
            Plot.draw(p, w, h, this.engine, this.curves("x^2 + y^2 <= 4, y >= x\nfield (-y, x) through (1, 0)"),
                      -3, 3, 240, "x", "", Plot.regionOptions(plot[0])));
        this.Check(png.Length > 3000, "drawn: " + png.Length);
    }

    /* A planar region's iterated integral: the bounds read off its
     * inequalities in either order, exact, and refused when unbounded. */
    testRegionIntegralBounds() {
        this.Check(!RegionBounds.hasRegion(this.curves("sin(x)")) &&
                   RegionBounds.hasRegion(this.curves("x^2 + y^2 <= 4, y >= x")),
                   "a region line is recognized");
        const area = (line, inner) => {
            const bounds = RegionBounds.integral(this.curves(line), inner, this.engine);
            const document = this.doc();
            this.math(document, bounds.source);
            this.engine.evaluateDocument(document);
            this.Eq(document.regions[0].error, "", bounds.source);
            return document.regions[0].result;
        };
        const rectangle = RegionBounds.integral(this.curves("0 <= x <= 2, 0 <= y <= 3"), null,
                                                this.engine);
        this.Eq(rectangle.inner, "y");
        this.Eq(rectangle.count, 1);
        this.Eq(rectangle.source,
                "integrate(integrate(1, 0, 3, y), 0, 2, x) =");
        this.Eq(area("0 <= x <= 2, 0 <= y <= 3", null), "6");
        this.Eq(area("x^2 + y^2 <= 4, y >= x", "y"), "6.283185307");
        this.Eq(RegionBounds.integral(this.curves("x^2 + y^2 <= 4, y >= x"), null,
                                      this.engine).count, 2);
        this.Eq(area("x^2 + y^2 <= 4, y >= x", "x"), "6.283185307");
        /* unit 9 item 01f: x first is one piece, y first two */
        const lens = RegionBounds.integral(this.curves("x^2 + y^2 <= 4, x + y^2 <= 2"), null,
                                           this.engine);
        this.Eq(lens.inner, "x");
        this.Eq(lens.count, 1);
        this.Eq(area("x^2 + y^2 <= 4, x + y^2 <= 2", null), "9.384942627");
        this.Eq(RegionBounds.integral(this.curves("x^2 + y^2 <= 4, x + y^2 <= 2"), "y",
                                      this.engine).count, 2);
        /* two bands in one x interval: the half disc without the small disc */
        const annulus = RegionBounds.integral(
            this.curves("x^2 + y^2 <= 4, x^2 + y^2 >= 2x, x >= 0"), "y", this.engine);
        this.Eq(annulus.intervals.length, 1);
        this.Eq(annulus.count, 2);
        this.Eq(area("x^2 + y^2 <= 4, x^2 + y^2 >= 2x, x >= 0", "y"),
                "3.141592654");
        for (const line of ["0 <= x <= 2, y >= 0", "(x+1)*(y-2x) > 0"]) {
            let why = "";
            try { RegionBounds.integral(this.curves(line), null, this.engine); }
            catch (error) { why = String(error.message || error); }
            this.Check(why.indexOf("unbounded") >= 0, line + ": " + why);
        }
    }

    /* examples/worked-tour.mpaper: a guided tour of the worked operations;
     * every formula evaluates without an error and the examples show the
     * answers of each topic. */
    testWorkedTourExample() {
        if (!Symbolic.Available) {
            this.Check(true, "no GiAC");
            return;
        }
        const path = Path.Join(Application.Directory, "..", "examples",
                               "worked-tour.mpaper");
        const document = Document.parse(File.Load(path));
        this.engine.evaluateDocument(document);
        const math = document.regions.filter((r) => r.type === "math");
        this.Check(math.length >= 40, String(math.length));
        for (const region of math)
            this.Eq(region.error, "", region.source);
        const resultOf = (source) => {
            const region = math.find((r) => r.source === source);
            return region ? String(region.result) : "";
        };
        this.Eq(resultOf("dirderiv(x^2 + y^2, [x, y], [1, 2], [3, 4]) ="), "4.4");
        this.Eq(resultOf("implicitdiff(x^2 + y^2 = 25, x, y, [3, 4]) ="), "−0.75");
        this.Eq(resultOf("multiintegrate(x*y, [x, 0, 1], [y, 0, x]) ="), "0.125");
        this.Eq(resultOf("multiintegrate(6 - x^2 - y^2 - sqrt(x^2 + y^2), [θ, 0, π/2], [r, 0, 2], polar) ="),
                "8.37758041");
        this.Eq(resultOf("line([1, 2], [4, 6]) ="), "[1  2; 3  4]");
        this.Eq(resultOf("rref([1, 2; 3, 4]) ="), "[1  0; 0  1]");
        this.Eq(resultOf("completesquare(x^2 + 4*x + 1, x) ="), "(x + 2)² − 3");
        this.Eq(resultOf("binomialpdf(2, 5, 0.3) ="), "0.3087");
        this.Eq(resultOf("simpson(x^2, 0, 1, 2) ="), "0.3333333333");
        this.Check(document.regions.some((r) => r.type === "text" &&
                   r.source.indexOf("Show steps") >= 0), "the guide explains Show steps");
    }

    /* examples/plane.mpaper: six exercises, each followed by what its
     * figure shows and a solution sketch; every line of every plot is read
     * and drawn without an error, and TP12 13a's field lines lie on the
     * family the solution finds. */
    testPlotPlaneExample() {
        const path = Path.Join(Application.Directory, "..", "examples", "plane.mpaper");
        const document = Document.parse(File.Load(path));
        this.engine.evaluateDocument(document);
        const plots = document.regions.filter((r) => r.type === "plot");
        this.Eq(plots.length, 6);
        for (const plot of plots) {
            const at = document.regions.indexOf(plot);
            this.Eq(document.regions[at - 1].type, "text");
            this.Check(document.regions[at + 1].source.indexOf("The figure:") === 0 &&
                       document.regions[at + 2].source.indexOf("Solution sketch:") === 0,
                       "explained: " + Plot.heading(plot));
            const box = { x: [plot.xmin, plot.xmax], y: [plot.ymin, plot.ymax] };
            for (const curve of plot.curves)
                Plane.geometry(Plane.item(curve), box, this.engine);
        }
        const field = Plane.geometry(Plane.item(plots[4].curves[0]),
                                     { x: [-3, 3], y: [-3, 3] }, this.engine);
        const K = [1, -4, -2, 2];
        field.lines.forEach((line, k) => {
            let worst = 0;
            for (const q of line.points)
                worst = Math.max(worst, Math.abs((q[0] - q[1]) * (q[0] + 2 * q[1]) ** 2 - K[k]));
            this.Check(worst < 1e-5, "the line through " + line.seed.join(", ") + " off K by " + worst);
        });
    }

    /* examples/data-and-fits.mpaper: every formula evaluates, the fits give
     * what the data were made of (70 e^(-0.08 t) over 20 °C, a spring of
     * 2.5 N/cm), every plot draws, and the coffee table is the CSV beside it,
     * cell for cell, so Reload finds what the paper shows. */
    testDataFitsExample() {
        const dir = Path.Join(Application.Directory, "..", "examples");
        const document = Document.parse(File.Load(Path.Join(dir, "data-and-fits.mpaper")));
        this.engine.evaluateDocument(document);
        const math = document.regions.filter((r) => r.type === "math");
        this.Check(math.length >= 15, String(math.length));
        for (const region of math)
            this.Eq(region.error, "", region.source);
        const result = (source) => (math.find((r) => r.source === source) || {}).result || "";
        const c = result("c := expfit(t, u)").split("−").join("-").replace("[", "").replace("]", "")
                     .split(" ").filter((s) => s).map(Number);
        this.Check(Math.abs(c[0] - 70) < 1 && Math.abs(c[1] + 0.08) < 0.002, JSON.stringify(c));
        const k = result("k := polyfit(x, F, 1)").replace("[", "").replace("]", "").split(" ")
                     .filter((s) => s).map(Number);
        this.Check(Math.abs(k[1] - 2.5) < 0.1, JSON.stringify(k));
        for (const plot of document.regions.filter((r) => r.type === "plot")) {
            const layout = Plane.layout(480, 300, this.engine, plot.curves, plot.xmin, plot.xmax, "x", "y",
                                        Plot.regionOptions(plot));
            if (layout)
                this.Eq(layout.errors.join("; "), "", JSON.stringify(plot.curves.map((x) => x.kind)));
        }
        const cafe = document.regions.find((r) => r.type === "table" && r.name === "coffee");
        this.Check(!!cafe && !!cafe.origin, "the coffee table remembers its file");
        const csv = Data.records(File.Load(Path.Join(dir, cafe.origin.path))).rows;
        this.Eq(JSON.stringify(cafe.rows.map((row) => row.map((cell) => Tabular.text(cell)))),
                JSON.stringify(csv), "the table is the file");
    }

    /* examples/thermal-radiation.mpaper: a single topic, Planck's spectrum,
     * developed on log-log axes.  Every formula evaluates, the solve block
     * finds Wien's root, and all four figures draw on logarithmic axes. */
    testThermalRadiationExample() {
        const dir = Path.Join(Application.Directory, "..", "examples");
        const document = Document.parse(File.Load(Path.Join(dir, "thermal-radiation.mpaper")));
        this.engine.evaluateDocument(document);
        const math = document.regions.filter((r) => r.type === "math");
        this.Check(math.length >= 18, String(math.length));
        for (const region of math)
            this.Eq(region.error, "", region.source);
        const result = (source) => {
            const r = math.find((m) => m.source === source);
            return String(r ? r.result : "").split("−").join("-").replace("≈", "").trim();
        };
        const at = (source) => Number(result(source));
        this.Check(Math.abs(at("planck(500e-9, 5800) =") - 8.44529e13) < 1e9,
                   result("planck(500e-9, 5800) ="));
        this.Check(Math.abs(at("sigmaSB := 2*pi^5*kBoltz^4/(15*hPlanck^3*cLight^2)") - 5.67037e-8) < 1e-12,
                   result("sigmaSB := 2*pi^5*kBoltz^4/(15*hPlanck^3*cLight^2)"));
        this.Check(Math.abs(at("totalM(5800) =") - 6.41688e7) < 1e4,
                   result("totalM(5800) ="));
        const solve = document.regions.find((r) => r.type === "solve");
        this.Check(!!solve && !solve.error && String(solve.result).indexOf("4.96511") >= 0,
                   JSON.stringify(solve && (solve.error || solve.result)));
        const plots = document.regions.filter((r) => r.type === "plot");
        this.Eq(plots.length, 4);
        for (const plot of plots) {
            this.Check(plot.xlog === true && plot.ylog === true,
                       "the example's plots are log-log");
            const layout = Plane.layout(480, 300, this.engine, plot.curves, plot.xmin, plot.xmax, "x", "y",
                                        Plot.regionOptions(plot));
            this.Eq(layout.errors.join("; "), "");
        }
    }

    /* examples/loan-cost.mpaper: one loan developed completely -- payment,
     * interest shares, term and rate comparisons and a budget solve block --
     * with a doughnut and two bar charts drawn from the paper's vectors. */
    testLoanCostExample() {
        const dir = Path.Join(Application.Directory, "..", "examples");
        const document = Document.parse(File.Load(Path.Join(dir, "loan-cost.mpaper")));
        this.engine.evaluateDocument(document);
        const math = document.regions.filter((r) => r.type === "math");
        this.Check(math.length >= 18, String(math.length));
        for (const region of math)
            this.Eq(region.error, "", region.source);
        const result = (source) => {
            const region = math.find((m) => m.source === source);
            return String(region ? region.result : "").split("−").join("-")
                         .replace("≈", "").trim();
        };
        const at = (source) => Number(result(source));
        this.Check(Math.abs(at("payment =") - 1798.651575) < 1e-4,
                   result("payment ="));
        this.Check(Math.abs(at("totalPaid =") - 647514.5672) < 0.01,
                   result("totalPaid ="));
        this.Check(Math.abs(at("totalInterest =") - 347514.5672) < 0.01,
                   result("totalInterest ="));
        this.Check(Math.abs(at("percentInterest =") - 53.668996) < 1e-3,
                   result("percentInterest ="));
        this.Check(Math.abs(at("termDifference =") - 191831.88) < 0.02,
                   result("termDifference ="));
        this.Check(Math.abs(at("monthlyDifference =") - 732.918909) < 1e-3,
                   result("monthlyDifference ="));
        this.Check(Math.abs(at("rateDifference =") - 131906.048) < 0.02,
                   result("rateDifference ="));
        this.Check(Math.abs(at("monthlyPayment(P, rateBudget, years) =") - 1500) < 0.01,
                   result("monthlyPayment(P, rateBudget, years) ="));
        const solve = document.regions.find((r) => r.type === "solve");
        this.Check(!!solve && !solve.error &&
                   String(solve.result).indexOf("0.04387") >= 0,
                   JSON.stringify(solve && (solve.error || solve.result)));

        const plots = document.regions.filter((r) => r.type === "plot");
        this.Eq(plots.length, 3);
        this.Eq(plots.map((p) => p.curves[0].kind).join(","), "pie,bar,bar");
        this.Eq(plots[0].curves[0].labels.join(","), "Principal,Interest");
        this.Check(plots[0].curves[0].hole === 0.45, JSON.stringify(plots[0].curves[0]));
        this.Eq(plots[1].curves[0].labels.join(","), "15 years,20 years,30 years");
        this.Check(plots[2].curves[0].horizontal === true,
                   JSON.stringify(plots[2].curves[0]));
        const pie = Plot.chartValues(plots[0].curves[0], this.engine);
        this.Check(pie.values.length === 2 &&
                   Math.abs(pie.values[0] - 300000) < 0.01 &&
                   Math.abs(pie.values[1] - 347514.5672) < 0.01,
                   JSON.stringify(pie.values));
        const terms = Plot.chartValues(plots[1].curves[0], this.engine);
        this.Check(terms.values.length === 3 &&
                   Math.abs(terms.values[0] - 155682.6871) < 0.01 &&
                   Math.abs(terms.values[1] - 215830.3621) < 0.01 &&
                   Math.abs(terms.values[2] - 347514.5672) < 0.01,
                   JSON.stringify(terms.values));
        const rates = Plot.chartValues(plots[2].curves[0], this.engine);
        this.Check(rates.values.length === 5 &&
                   Math.abs(rates.values[0] - 215608.5191) < 0.01 &&
                   Math.abs(rates.values[4] - 492465.7398) < 0.01,
                   JSON.stringify(rates.values));
        for (const plot of plots) {
            this.Eq(Plot.chartProblem(plot.curves), "");
            this.Eq(Plot.chartValues(plot.curves[0], this.engine).labels.length,
                    Plot.chartValues(plot.curves[0], this.engine).values.length);
        }
        const pdf = Path.Join(Application.CacheDirectory, "math-loan-cost.pdf");
        const pages = Pdf.write(pdf, document, this.engine);
        this.Check(pages >= 2, "the loan paper exports pages: " + pages);
        this.Check(File.Info(pdf).Size > 1000, "the loan paper PDF has content");
        File.Delete(pdf);
    }

    /* examples/optimization.mpaper: a closed tank minimized with units, a
     * matched load maximized with bounds and a production mix solved by
     * linprog, with its sensitivity and a power curve. */
    testOptimizationExample() {
        const dir = Path.Join(Application.Directory, "..", "examples");
        const document = Document.parse(File.Load(Path.Join(dir, "optimization.mpaper")));
        this.engine.evaluateDocument(document);
        const math = document.regions.filter((r) => r.type === "math");
        this.Check(math.length >= 25, String(math.length));
        for (const region of math)
            this.Eq(region.error, "", region.source);
        const result = (source) => {
            const region = math.find((m) => m.source === source);
            return String(region ? region.result : "");
        };
        const at = (source) => Number(result(source).replace("−", "-").split(" ")[0]);
        this.Check(Math.abs(at("r_best =") - 1.1675443) < 1e-5, result("r_best ="));
        this.Check(Math.abs(at("h_best =") - 2.3350886) < 1e-5, result("h_best ="));
        this.Check(Math.abs(at("steel(r_best, h_best) =") - 25.694956) < 1e-4,
                   result("steel(r_best, h_best) ="));
        this.Eq(result("r_exact ="), result("r_best ="));
        this.Check(Math.abs(at("load =") - 2) < 1e-5, result("load ="));
        this.Check(Math.abs(at("power(load) =") - 18) < 1e-4, result("power(load) ="));
        this.Eq(result("plan ="), "[6  4]");
        this.Check(Math.abs(at("profit_plan =") - 360) < 1e-4, result("profit_plan ="));
        this.Eq(result("2*plan[1] + plan[2] ="), "16");
        this.Eq(result("plan[1] + plan[2] ="), "10");
        this.Eq(result("plan[1] + 2*plan[2] ="), "14");
        this.Eq(result("more ="), "[5  6]");
        this.Check(Math.abs(at("profit_more =") - 380) < 1e-4, result("profit_more ="));
        const plots = document.regions.filter((r) => r.type === "plot");
        this.Eq(plots.length, 1);
        const layout = Plane.layout(480, 300, this.engine, plots[0].curves,
                                    plots[0].xmin, plots[0].xmax, "x", "y",
                                    Plot.regionOptions(plots[0]));
        this.Eq(layout.errors.join("; "), "");
        const pdf = Path.Join(Application.CacheDirectory, "math-optimization-example.pdf");
        const pages = Pdf.write(pdf, document, this.engine);
        this.Check(pages >= 2, "the optimization example exports pages: " + pages);
        this.Check(File.Info(pdf).Size > 1000, "the optimization example PDF has content");
        File.Delete(pdf);
    }

    /* examples/robot-arm.mpaper: a magazine-style tutorial whose figures are
     * plots of the paper's own numbers; every formula evaluates, the two
     * postures reach the target, and every figure draws. */
    /* A frame reaches outside its content box: the flow keeps the border
     * box between the margins and clear of the regions around it. */
    testFramedRegionsFlow() {
        const frame = { fill: "#eeeeee", padding: 9,
                        left: { width: 4, color: "#1c71d8" } };
        const text = (source, framed) => ({
            type: "text", source: source, ...(framed ? { frame: frame } : {}) });
        const document = Document.parse(JSON.stringify({
            format: "bintana-mathpaper/1", title: "t",
            margins: { top: 56, right: 48, bottom: 48, left: 48 },
            regions: [text("one", true), text("two", true), text("three", false)] }));
        Document.placeFlow(document);
        const [a, b, c] = document.regions.map((r) => Document.geometryOf(r));
        const margins = Document.marginsOf(document);
        const page = Document.pageOf(document);
        this.Check(a.x - 9 >= margins.left, "the border starts at the margin");
        this.Check(a.x + a.width + 9 <= page.width - margins.right,
                   "the border ends at the margin");
        this.Check(a.y + a.height + 9 < b.y - 9, "framed regions do not overlap");
        this.Check(b.y + b.height + 9 < c.y, "the next region clears the border");
    }

    testRobotArmExample() {
        const path = Path.Join(Application.Directory, "..", "examples", "robot-arm.mpaper");
        const document = Document.parse(File.Load(path));
        this.engine.evaluateDocument(document);
        const math = document.regions.filter((r) => r.type === "math");
        for (const region of math)
            this.Eq(region.error, "", region.source);
        const number = (source) => {
            const r = math.find((m) => m.source === source);
            return Number(String(r ? r.result : "").replace("≈", "").replace("°", "").split("−").join("-").trim());
        };
        this.Eq(number("r ="), 50);
        this.Check(Math.abs(number("θ1d rad to ° =") - 14.538) < 1e-3, String(number("θ1d rad to ° =")));
        this.Check(Math.abs(number("θ1 rad to ° =") - 59.202) < 1e-3, String(number("θ1 rad to ° =")));
        this.Eq(number("xcalc ="), 40);
        this.Eq(number("ycalc ="), 30);
        const plots = document.regions.filter((r) => r.type === "plot");
        this.Eq(plots.length, 5);
        for (const plot of plots) {
            const layout = Plane.layout(480, 300, this.engine, plot.curves, plot.xmin, plot.xmax, "x", "y",
                                        Plot.regionOptions(plot));
            this.Eq(layout.errors.join("; "), "");
        }
    }

    /* examples/odes.mpaper: the nine dsolve exercises evaluate without an
     * error, the two curves sample the functions they define, and the PDF
     * keeps the paper's pages. */
    testOdeExample() {
        const path = Path.Join(Application.Directory, "..", "examples",
                               "odes.mpaper");
        const document = Document.parse(File.Load(path));
        this.engine.evaluateDocument(document);

        const math = document.regions.filter((r) => r.type === "math");
        this.Eq(math.length, 12);
        for (const region of math)
            this.Eq(region.error, "", region.source.slice(0, 40));
        const solved = math.filter((r) => r.source.indexOf("dsolve(") === 0);
        this.Eq(solved.length, 9);
        for (const region of solved)
            this.Check(region.result && region.result.length > 0,
                       "solved: " + region.source.slice(0, 30));

        const plots = document.regions.filter((r) => r.type === "plot");
        this.Eq(plots.length, 2);
        for (const plot of plots) {
            const samples = this.engine.sample(plot.curves[0].f, plot.xmin,
                                               plot.xmax, 40,
                                               plot.xname || "x");
            this.Check(samples.some((value) => value !== null),
                       "drawn: " + plot.curves[0].f);
        }

        const pdf = Path.Join(Application.CacheDirectory,
                              "math-odes-example.pdf");
        const pages = Pdf.write(pdf, document, this.engine);
        this.Check(pages >= 5, "the ODE paper exports " + pages + " pages");
        this.Check(File.Info(pdf).Size > 4000, "the ODE PDF has content");
        File.Delete(pdf);
    }

    /* A plotted value whose exact form is a surd is its decimal, not a
     * hole: sqrt(4 - x^2) at x = ±1 is √3. */
    testPlotSampleSurds() {
        const points = Plot.sample(this.engine, "sqrt(4 - x^2)", -2, 2, 5);
        this.Eq(points.length, 5);
        this.Check(points.every((v) => v !== null), JSON.stringify(points));
        this.Check(this.near(points[1], Math.sqrt(3), 1e-8) && this.near(points[2], 2, 1e-12),
                   JSON.stringify(points));
        this.Eq(Engine.sampleValue("1 ∕ 8 = 0.125"), 0.125);
        this.Check(Number.isNaN(Engine.sampleValue("i")), "a complex value is no point");
    }

    testReadsUnits() {
        const document = this.doc();
        this.math(document, "1 m + 1 ft");
        this.engine.evaluateDocument(document);
        this.Eq(document.regions[0].result, "1.3048 m");
    }

    testTrailingEquals() {
        const document = this.doc();
        this.math(document, "1+1 =");
        this.engine.evaluateDocument(document);
        this.Eq(document.regions[0].result, "2");
    }

    testApproximate() {
        const document = this.doc();
        this.math(document, "sqrt(2)");
        this.engine.evaluateDocument(document);
        this.Check(document.regions[0].approximate === true, "sqrt(2) is approximate");
        this.Check(document.regions[0].result.indexOf("1.414") === 0,
                   document.regions[0].result);
    }

    testCleanVariablesPerRecalculation() {
        const first = this.doc();
        this.math(first, "x := 2");
        this.math(first, "x");
        this.engine.evaluateDocument(first);
        this.Eq(first.regions[1].result, "2");

        const second = this.doc();
        this.math(second, "x");
        this.engine.evaluateDocument(second);
        this.Check(second.regions[0].result.indexOf("x") === 0,
                   second.regions[0].result);
    }

    testBadDefinition() {
        const document = this.doc();
        this.math(document, "1x := 2");
        this.engine.evaluateDocument(document);
        this.Check(document.regions[0].error.indexOf("not a variable or function name") >= 0,
                   document.regions[0].error);
    }

    /* A result's LaTeX is written from its tree: a unit upright after its
     * number, a fraction, a root, the constant of integration a name. */
    testLatexResult() {
        const document = this.doc();
        this.math(document, "2 kg * 3 m/s^2 =");
        this.math(document, "sqrt(2)/3 →");
        this.math(document, "integrate(1/(1+x^2), x) =");
        this.math(document, "root(x, 3) =");
        this.math(document, "1e-20 kg =");
        this.engine.evaluateDocument(document);
        const tex = document.regions.map((r) => Latex.result(r));
        this.Eq(tex[0], "6\\,\\mathrm{N}");
        this.Eq(tex[1], "\\frac{\\sqrt{2}}{3}");
        this.Eq(tex[2], "\\arctan\\left(x\\right) + C");
        this.Eq(tex[3], "\\sqrt[3]{x}");
        this.Eq(tex[4], "1 \\times 10^{-20}\\,\\mathrm{kg}");
        const box = MathLayout.layout(tex[1]);
        this.Check(box !== null && box.ast !== null, "the result LaTeX lays out");
        this.Check(Latex.document(document).indexOf("\\frac{\\sqrt{2}}{3}") >= 0,
                   "the export carries it");

        this.Eq(Latex.tree(MathAst.parse("a := b + 1")), "a := b + 1",
                "an assignment keeps its left-hand side");
        const convert = Latex.tree(MathAst.parse("2 m to ft"));
        this.Check(convert.indexOf("\\to") > 0 &&
                   convert.indexOf("\\mathrm{ft}") > 0, convert);
    }

    testForwardDefinitions() {
        const document = this.doc();
        this.math(document, "force := mass*accel");
        this.math(document, "mass := 2 kg");
        this.math(document, "accel := 3 m/s^2");
        this.math(document, "force =");

        this.engine.evaluateDocument(document);

        this.Eq(document.regions[0].result, "6 N");
        this.Eq(document.regions[3].result, "6 N");
        this.Eq(document.regions[3].error, "");
    }

    testDependencyChain() {
        const document = this.doc();
        this.math(document, "a := b + 1");
        this.math(document, "b := c + 1");
        this.math(document, "c := 1");
        this.math(document, "a =");

        this.engine.evaluateDocument(document);
        this.Eq(document.regions[3].result, "3");
    }

    testFunctionDependency() {
        const document = this.doc();
        this.math(document, "f(x) := g(x) + 1");
        this.math(document, "g(x) := x^2");
        this.math(document, "f(2) =");

        this.engine.evaluateDocument(document);
        this.Eq(document.regions[2].result, "5");
    }

    testCircularDefinitions() {
        const document = this.doc();
        this.math(document, "a := b");
        this.math(document, "b := a");

        this.engine.evaluateDocument(document);
        this.Check(document.regions[0].error.indexOf("circular") >= 0,
                   document.regions[0].error);
        this.Check(document.regions[1].error.indexOf("circular") >= 0,
                   document.regions[1].error);
    }

    /* A name the paper defines twice: Mathcad flags the second definition,
     * and the window names the first it replaced. */
    testRedefinitions() {
        const document = this.doc();
        this.math(document, "x := 1");
        this.math(document, "x := 2");
        this.math(document, "f(t) := t");
        this.math(document, "f(t) := t + 1");

        const found = Engine.redefinitions(document);
        this.Eq(found.length, 2);
        this.Eq(found[0].name, "x");
        this.Eq(found[0].index, 1);
        this.Eq(found[0].first.index, 0);
        this.Eq(found[0].region, document.regions[1]);
        this.Eq(found[1].name, "f");
        this.Eq(found[1].index, 3);
        this.Eq(found[1].first.index, 2);
    }

    testSolveBlock() {
        const document = this.doc();
        document.regions.push({
            type: "solve",
            equations: "x + y = 3\nx - y = 1",
            variables: "x, y"
        });
        this.engine.evaluateDocument(document);
        this.Eq(document.regions[0].result, "x = 2, y = 1");
        this.Eq(document.regions[0].error, "");

        const singular = this.doc();
        singular.regions.push({
            type: "solve",
            equations: "x + y = 1\n2*x + 2*y = 2",
            variables: "x, y"
        });
        this.engine.evaluateDocument(singular);
        this.Check(singular.regions[0].error.indexOf("singular") >= 0,
                   singular.regions[0].error);

        const withValues = this.doc();
        this.math(withValues, "a := 2");
        this.math(withValues, "b := 3");
        withValues.regions.push({
            type: "solve",
            equations: "a*x + y = b\nx - y = 0",
            variables: "x, y"
        });
        this.engine.evaluateDocument(withValues);
        this.Eq(withValues.regions[2].result, "x = 1, y = 1");

        const roots = this.doc();
        roots.regions.push({
            type: "solve",
            equations: "x^2 = 4",
            variables: "x"
        });
        this.engine.evaluateDocument(roots);
        this.Eq(roots.regions[0].error, "");
        this.Check(roots.regions[0].result.indexOf("x = 2") >= 0,
                   roots.regions[0].result);
        this.Check(roots.regions[0].result.indexOf("x = -2") >= 0,
                   roots.regions[0].result);

        const guided = this.doc();
        guided.regions.push({
            type: "solve",
            equations: "x^2 = 4",
            variables: "x",
            guess: "-3"
        });
        this.engine.evaluateDocument(guided);
        this.Eq(guided.regions[0].error, "");
        this.Eq(guided.regions[0].result, "x = -2");

        const symbolicGuess = this.doc();
        symbolicGuess.regions.push({
            type: "solve", equations: "x^2 = 4", variables: "x",
            guess: "pi"
        });
        this.engine.evaluateDocument(symbolicGuess);
        this.Eq(symbolicGuess.regions[0].error, "");
        this.Eq(symbolicGuess.regions[0].result, "x = 2");
        this.Check(Math.abs(SolveBlock.readNumber("pi") - Math.PI) < 1e-9,
                   "" + SolveBlock.readNumber("pi"));
        this.Eq(SolveBlock.guessValues("3,5", 1)[0], 3.5);
        this.Eq(SolveBlock.guessValues("1, 2", 2)[1], 2);
        this.Check(this.near(SolveBlock.guessValues("max(1, 2), 2", 2)[0], 2, 1e-9),
                   "a comma inside a guess's expression is not a separator");
        const decimalBounds = SolveBlock.parseBounds(
            "x: 1,5..2,5, y: 0,5..1,5", ["x", "y"]);
        this.Check(this.near(decimalBounds.x.lower, 1.5, 1e-9) &&
                   this.near(decimalBounds.x.upper, 2.5, 1e-9) &&
                   this.near(decimalBounds.y.lower, 0.5, 1e-9) &&
                   this.near(decimalBounds.y.upper, 1.5, 1e-9),
                   JSON.stringify(decimalBounds));
        const expressionBound = SolveBlock.parseBounds("x: max(2, 3)..4",
                                                       ["x"]);
        this.Check(this.near(expressionBound.x.lower, 3, 1e-9) &&
                   this.near(expressionBound.x.upper, 4, 1e-9),
                   JSON.stringify(expressionBound));

        const badGuess = this.doc();
        badGuess.regions.push({
            type: "solve",
            equations: "x^2 = 4",
            variables: "x",
            guess: "1, 2"
        });
        this.engine.evaluateDocument(badGuess);
        this.Check(badGuess.regions[0].error.indexOf("guess") >= 0,
                   badGuess.regions[0].error);

        const bounded = this.doc();
        bounded.regions.push({
            type: "solve",
            equations: "x^2 = 4",
            variables: "x",
            bounds: "x: 0..5"
        });
        this.engine.evaluateDocument(bounded);
        this.Eq(bounded.regions[0].error, "");
        this.Eq(bounded.regions[0].result, "x = 2");

        const piBounds = this.doc();
        piBounds.regions.push({
            type: "solve", equations: "x^2 = 4", variables: "x",
            bounds: "x: 0..pi"
        });
        this.engine.evaluateDocument(piBounds);
        this.Eq(piBounds.regions[0].error, "");
        this.Eq(piBounds.regions[0].result, "x = 2");

        const badBounds = this.doc();
        badBounds.regions.push({
            type: "solve",
            equations: "x^2 = 4",
            variables: "x",
            bounds: "x: 5..0"
        });
        this.engine.evaluateDocument(badBounds);
        this.Check(badBounds.regions[0].error.indexOf("bound") >= 0,
                   badBounds.regions[0].error);

        const linearBounds = this.doc();
        linearBounds.regions.push({
            type: "solve",
            equations: "x + y = 4\nx - y = 2",
            variables: "x, y",
            bounds: "x: 0..2, y: 0..5"
        });
        this.engine.evaluateDocument(linearBounds);
        this.Check(linearBounds.regions[0].error.indexOf("outside") >= 0,
                   linearBounds.regions[0].error);

        const unitSystem = this.doc();
        unitSystem.regions.push({
            type: "solve",
            equations: "x*3 m/s^2 = 6 N\ny = 2 m",
            variables: "x, y"
        });
        this.engine.evaluateDocument(unitSystem);
        this.Eq(unitSystem.regions[0].error, "");
        this.Eq(unitSystem.regions[0].result, "x = 2 kg, y = 2 m");

        const leastSquares = this.doc();
        leastSquares.regions.push({
            type: "solve",
            equations: "x = 1\nx = 3",
            variables: "x"
        });
        this.engine.evaluateDocument(leastSquares);
        this.Eq(leastSquares.regions[0].error, "");
        this.Eq(leastSquares.regions[0].result, "x = 2");

        const weighted = this.doc();
        weighted.regions.push({
            type: "solve",
            equations: "x = 1\nx = 3",
            variables: "x",
            weights: "1, 3"
        });
        this.engine.evaluateDocument(weighted);
        this.Eq(weighted.regions[0].result, "x = 2.5");

        const nonlinearLeast = this.doc();
        nonlinearLeast.regions.push({
            type: "solve",
            equations: "x^2 = 1\nx^2 = 4",
            variables: "x"
        });
        this.engine.evaluateDocument(nonlinearLeast);
        this.Check(nonlinearLeast.regions[0].error === "",
                   nonlinearLeast.regions[0].error);
        this.Check(nonlinearLeast.regions[0].result.indexOf("1.581") >= 0,
                   nonlinearLeast.regions[0].result);

        const weightedNonlinear = this.doc();
        weightedNonlinear.regions.push({
            type: "solve",
            equations: "x^2 = 1\nx^2 = 4",
            variables: "x",
            weights: "1, 3"
        });
        this.engine.evaluateDocument(weightedNonlinear);
        this.Check(weightedNonlinear.regions[0].error === "",
                   weightedNonlinear.regions[0].error);
        this.Check(weightedNonlinear.regions[0].result.indexOf("1.803") >= 0 ||
                   weightedNonlinear.regions[0].result.indexOf("1.802") >= 0,
                   weightedNonlinear.regions[0].result);

        const units = this.doc();
        units.regions.push({
            type: "solve",
            equations: "mass*3 m/s^2 = 6 N",
            variables: "mass"
        });
        this.engine.evaluateDocument(units);
        this.Eq(units.regions[0].error, "");
        this.Eq(units.regions[0].result, "mass = 2 kg");

        const nonlinear = this.doc();
        nonlinear.regions.push({
            type: "solve",
            equations: "x^2 + y^2 = 25\nx + y = 7",
            variables: "x, y"
        });
        this.engine.evaluateDocument(nonlinear);
        this.Check(nonlinear.regions[0].error === "",
                   nonlinear.regions[0].error);
        this.Check((nonlinear.regions[0].result.indexOf("3") >= 0 &&
                    nonlinear.regions[0].result.indexOf("4") >= 0),
                   nonlinear.regions[0].result);

        const parsed = Document.parse(singular.toJSON());
        this.Eq(parsed.regions[0].type, "solve");
        this.Eq(parsed.regions[0].equations, singular.regions[0].equations);
        this.Eq(parsed.regions[0].variables, singular.regions[0].variables);
    }

    testMinerr() {
        const square = this.doc();
        square.regions.push({
            type: "solve", equations: "x^2 = -1", variables: "x",
            guess: "1", mode: "minerr"
        });
        this.engine.evaluateDocument(square);
        this.Eq(square.regions[0].error, "");
        this.Check(square.regions[0].result.indexOf("x = ") === 0,
                   square.regions[0].result);
        this.Check(square.regions[0].residual.indexOf(
                   "equation residual = 1") >= 0,
                   square.regions[0].residual);
        this.Check(square.regions[0].diagnostics.indexOf("minerr") >= 0,
                   square.regions[0].diagnostics);

        const find = this.doc();
        find.regions.push({
            type: "solve", equations: "x^2 = -1", variables: "x",
            guess: "1", mode: "find"
        });
        this.engine.evaluateDocument(find);
        this.Check(find.regions[0].error.indexOf("did not find") >= 0,
                   find.regions[0].error);

        const bounded = this.doc();
        bounded.regions.push({
            type: "solve", equations: "x = 2", variables: "x",
            guess: "0", mode: "minerr", constraints: "x <= 1"
        });
        this.engine.evaluateDocument(bounded);
        this.Eq(bounded.regions[0].error, "");
        this.Eq(bounded.regions[0].result, "x = 1");
        this.Check(bounded.regions[0].residual.indexOf("equation residual = 1") >= 0,
                   bounded.regions[0].residual);
        this.Check(bounded.regions[0].residual.indexOf("x <= 1 (ok)") >= 0,
                   bounded.regions[0].residual);

        const unicode = this.doc();
        unicode.regions.push({
            type: "solve", equations: "x = 2", variables: "x",
            guess: "0", mode: "minerr", constraints: "x ≤ 1"
        });
        this.engine.evaluateDocument(unicode);
        this.Eq(unicode.regions[0].error, "");
        this.Eq(unicode.regions[0].result, "x = 1");
        this.Check(unicode.regions[0].residual.indexOf("x ≤ 1 (ok)") >= 0,
                   unicode.regions[0].residual);

        const sum = this.doc();
        sum.regions.push({
            type: "solve", equations: "x = 0\ny = 0",
            variables: "x, y", guess: "1, 1", mode: "minerr",
            constraints: "x + y >= 2"
        });
        this.engine.evaluateDocument(sum);
        this.Eq(sum.regions[0].error, "");
        this.Eq(sum.regions[0].result, "x = 1, y = 1");
        this.Check(sum.regions[0].residual.indexOf(
                   "x + y >= 2 (ok)") >= 0,
                   sum.regions[0].residual);

        const linear = this.doc();
        linear.regions.push({
            type: "solve", equations: "x = 1\nx = 2", variables: "x",
            mode: "minerr"
        });
        this.engine.evaluateDocument(linear);
        this.Eq(linear.regions[0].result, "x = 1.5");
        this.Check(linear.regions[0].residual.indexOf(
                   "equation residual = 0.5") >= 0,
                   linear.regions[0].residual);

        /* a coarse grid of seeds can miss the better constrained basin; the
         * Halton spread reaches the minimum near (−0.43, −1.42), largest
         * equation residual 0.065 instead of 0.15 at (−0.79, 0.60) */
        const spread = Minerr.spreadSeeds(["x", "y"], new Map());
        this.Check(spread.length === 12 &&
                   spread[0][0] > -3 && spread[0][0] < 3 &&
                   spread[11][0] === spread[11][0], "the spread seeds are fixed");
        const other = this.doc();
        other.regions.push({
            type: "solve", mode: "minerr", variables: "x, y",
            equations: "sin(-0.4*x - 0.1*y) = 0.3\ncos(-0.1*x + 0.4*y) = 0.8",
            constraints: "x^2 + (y + 0.3)^2 <= 1.44"
        });
        this.engine.evaluateDocument(other);
        this.Eq(other.regions[0].error, "");
        const spreadResidual = Number(
            other.regions[0].residual.split("equation residual = ")[1].split("\n")[0]);
        this.Check(spreadResidual < 0.1,
                   "the spread found the better basin: " + other.regions[0].residual);
        this.Check(other.regions[0].residual.indexOf("(ok)") >= 0,
                   "its constraint holds");

        const bad = this.doc();
        bad.regions.push({
            type: "solve", equations: "x = 1", variables: "x",
            mode: "minerr", constraints: "x = 2"
        });
        this.engine.evaluateDocument(bad);
        this.Check(bad.regions[0].error.indexOf("<=, >=, < or >") >= 0,
                   bad.regions[0].error);

        const units = this.doc();
        units.regions.push({
            type: "solve", equations: "x = 2 kg", variables: "x [kg]",
            mode: "minerr"
        });
        this.engine.evaluateDocument(units);
        this.Check(units.regions[0].error.indexOf(
                   "minerr does not support units") >= 0,
                   units.regions[0].error);

        const parsed = Document.parse(square.toJSON());
        this.Eq(parsed.regions[0].mode, "minerr");
        this.Eq(parsed.regions[0].constraints, "");

        const path = Path.Join(Application.CacheDirectory,
                               "math-minerr-test.pdf");
        const pages = Pdf.write(path, bounded, this.engine);
        this.Check(pages >= 1, "the minerr PDF has a page");
        this.Check(File.Info(path).Size > 0, "the minerr PDF was written");
        File.Delete(path);
    }

    /* A Lagrange system in x, y and λ starts from the whole grid of signs
     * with no guess, so every constrained extremum is found; a guess still
     * picks one root in find mode, and minerr searches beyond its guess. */
    testLagrangeSeeds() {
        const lagrange = this.doc();
        lagrange.regions.push({
            type: "solve", equations: "y = L*2*x\nx = L*2*y\nx^2 + y^2 = 1",
            variables: "x, y, L"
        });
        this.engine.evaluateDocument(lagrange);
        const r = lagrange.regions[0];
        this.Eq(r.error, "");
        this.Eq(r.result.split("; ").length, 4, r.result);
        let posL = 0, negL = 0;
        for (const part of r.result.split("; ")) {
            if (part.indexOf("L = 0.5") >= 0) posL++;
            if (part.indexOf("L = -0.5") >= 0) negL++;
        }
        this.Eq(posL, 2, r.result);
        this.Eq(negL, 2, r.result);
        this.Check(r.result.indexOf("x = 0.7071067812, y = 0.7071067812") >= 0, r.result);
        this.Check(r.result.indexOf("x = -0.7071067812, y = 0.7071067812") >= 0, r.result);
        this.Check(r.result.indexOf("x = -0.7071067812, y = -0.7071067812") >= 0, r.result);
        this.Check(r.result.indexOf("x = 0.7071067812, y = -0.7071067812") >= 0, r.result);

        const one = this.doc();
        one.regions.push({
            type: "solve", equations: "y = L*2*x\nx = L*2*y\nx^2 + y^2 = 1",
            variables: "x, y, L", guess: "0.5, 0.5, 0.5"
        });
        this.engine.evaluateDocument(one);
        this.Eq(one.regions[0].result.split("; ").length, 1, one.regions[0].result);

        const global = this.doc();
        global.regions.push({
            type: "solve", equations: "x^2 = 1", variables: "x",
            guess: "1", mode: "minerr", constraints: "x <= 0"
        });
        this.engine.evaluateDocument(global);
        this.Eq(global.regions[0].error, "");
        this.Eq(global.regions[0].result, "x = -1");
        this.Check(global.regions[0].residual.indexOf("x <= 0 (ok)") >= 0,
                   global.regions[0].residual);

        /* a curved constraint is held exactly as well: the point of the
         * circle x² + y² = 4 nearest to (3, 0) */
        const circle = this.doc();
        circle.regions.push({
            type: "solve", equations: "x = 3\ny = 0", variables: "x, y",
            mode: "minerr", constraints: "x^2 + y^2 <= 4"
        });
        this.engine.evaluateDocument(circle);
        this.Eq(circle.regions[0].error, "");
        this.Eq(circle.regions[0].result, "x = 2, y = 0");
        this.Check(circle.regions[0].residual.indexOf(
                   "x^2 + y^2 <= 4 (ok)") >= 0, circle.regions[0].residual);
    }

    /* minimize/maximize: a deterministic local optimizer with constraints,
     * equality or inequality, declared units and a guess; the answer is the
     * vector of variable values, in order. */
    testOptimize() {
        const document = this.doc();
        const cases = [
            ["minimize((x - 3)^2 + 2, [x]) =", "[3]"],
            ["minimize((x - 3)^2, x) =", "3"],
            ["maximize(4*x - x^2, x) =", "2"],
            ["minimize(x^2 + y^2, [x, y], x + y >= 2) =", "[1  1]"],
            ["maximize(x*y, [x, y], x + y <= 4, x >= 0, y >= 0) =", "[2  2]"],
            ["minimize(x^2 + y^2, [x, y], x + y = 2) =", "[1  1]"],
            ["minimize(x^2, [x], 0 <= x <= 5) =", "[0]"],
            ["minimize(x^2, x, 1 <= x <= 4) =", "1"],
            ["minimize((x - 3)^2 + y^2, [x, y], x^2 + y^2 <= 4) =", "[2  0]"],
            ["maximize(sin(x), x) =", "1.570796327"],
            ["minimize(x^2 + y^2 + z^2, [x, y, z], x + y + z >= 3) =", "[1  1  1]"],
            ["minimize((x - 1)^2 + (y - 2)^2 + (z - 3)^2, [x, y, z], " +
             "x + y + z = 6, x >= 0, y >= 0, z >= 0) =", "[1  2  3]"],
            ["minimize(0.5*(100 N/m)*x^2, x to m, x >= 1 m) =", "1 m"],
            ["minimize(0.5*(100 N/m)*x^2, x to m, x >= 100 cm) =", "1 m"],
            ["maximize(-0.5*(100 N/m)*x^2 + (20 N)*x, x to m) =", "0.2 m"],
            ["minimize((x - 2 m)^2, [x to m]) =", "2 m"],
            ["minimize((x - 2 m)^2, [x to m], [1 m]) =", "2 m"],
            ["minimize((x - y)^2 + (x - 2 m)^2, [x to cm, y to mm]) =", "2 m"]
        ];
        for (const item of cases)
            this.math(document, item[0]);
        this.engine.evaluateDocument(document);
        cases.forEach((item, i) => {
            const region = document.regions[i];
            this.Eq(region.error, "", item[0]);
            this.Check(String(region.result).indexOf(item[1]) >= 0 ||
                       (item[0].indexOf("[x to cm") >= 0 &&
                        String(region.result).split("2 m").length - 1 >= 2),
                       item[0] + ": " + region.result);
        });

        const bad = this.doc();
        const errors = [
            ["minimize(x^2, [x], x != 1) =", "needs <=, >=, <, > or ="],
            ["minimize(x^2, [x], x >= 1, x <= 0) =", "no feasible point"],
            ["minimize((x - 2 m)^2, [x]) =", "units do not match"],
            ["minimize(x^2, [x], x >= 1 s) =", "units do not match"],
            ["minimize(x + 1 m, [x to m]) =", "stationary point"],
            ["minimize(x^2, [x to zz]) =", "not a unit"],
            ["minimize(x^2, [x, x]) =", "repeated"],
            ["minimize(x^2, []) =", "at least one variable"],
            ["minimize(x^2) =", "needs an objective"],
            ["maximize(x^2) =", "needs an objective"],
            ["minimize(x^2 + y^2, [x, y], 1) =", "needs one value per variable"]
        ];
        for (const item of errors)
            this.math(bad, item[0]);
        this.engine.evaluateDocument(bad);
        errors.forEach((item, i) => {
            const region = bad.regions[i];
            this.Check(region.error.indexOf(item[1]) >= 0,
                       item[0] + ": " + region.error);
        });

        const named = this.doc();
        this.math(named, "a := 4");
        this.math(named, "f(x) := (x - 7)^2");
        this.math(named, "minimize((x - a)^2, x) =");
        this.math(named, "minimize(f(x), x) =");
        this.math(named, "best := minimize(x^2 + y^2, [x, y], x + y >= 2)");
        this.math(named, "best =");
        this.engine.evaluateDocument(named);
        this.Eq(named.regions[2].result, "4");
        this.Eq(named.regions[3].result, "7");
        this.Eq(named.regions[4].result, "[1  1]");
        this.Eq(named.regions[5].result, "[1  1]");
        named.regions[0].source = "a := 6";
        this.engine.evaluateDocument(named);
        this.Eq(named.regions[2].result, "6");
        const reopened = Document.parse(named.toJSON());
        this.Eq(reopened.regions[3].source, "minimize(f(x), x) =");
        this.engine.evaluateDocument(reopened);
        this.Eq(reopened.regions[3].result, "7");

        const path = Path.Join(Application.CacheDirectory, "math-optimize-test.pdf");
        const pages = Pdf.write(path, named, this.engine);
        this.Check(pages >= 1, "the optimization PDF has a page");
        this.Check(File.Info(path).Size > 0, "the optimization PDF was written");
        File.Delete(path);
    }

    /* linprog: A x <= b, Aeq x = beq, lb <= x <= ub, a two-phase simplex;
     * x is nonnegative unless lb says otherwise. */
    testLinprog() {
        const document = this.doc();
        const cases = [
            ["linprog([-3, -2], [1, 1], [4]) =", "[4  0]"],
            ["linprog([-1, -2], [1, 1], [6], [1, -1], [0]) =", "[3  3]"],
            ["linprog([-1, -2], [1, 1], [4], [1, -1], [0], [1, 0]) =", "[2  2]"],
            ["linprog([-2, -3, -1], [1, 1, 1; 0, 1, 0], [10, 3]) =", "[7  3  0]"],
            ["linprog([1, 1], [], [], [1, -1], [-2], [0, 0]) =", "[0  2]"],
            ["linprog([1], [], [], [], [], [-3], [-1]) =", "[−3]"],
            ["linprog([-1], [], [], [], [], [-∞], [5]) =", "[5]"],
            ["linprog([1, 0], [0, 1], [3], [1, 1], [2], [-∞, -∞], [∞, ∞]) =",
             "[−1  3]"],
            ["linprog([1], [-1], [-2]) =", "[2]"],
            ["linprog([-1], [1], [-2], [], [], [-5], [0]) =", "[−2]"],
            ["linprog(1, 1, 2) =", "0"],
            ["linprog([1; 2], [1, 1], [4]) =", "[0; 0]"],
            ["linprog([0, 0], [1, 1], [4]) =", "[0  0]"]
        ];
        for (const item of cases)
            this.math(document, item[0]);
        this.engine.evaluateDocument(document);
        cases.forEach((item, i) => {
            const region = document.regions[i];
            this.Eq(region.error, "", item[0]);
            this.Eq(region.result, item[1], item[0]);
        });

        const bad = this.doc();
        const errors = [
            ["linprog([1], [1], [-1]) =", "infeasible"],
            ["linprog([-1], [], []) =", "unbounded"],
            ["linprog([1 m], [1], [2]) =", "plain numbers"],
            ["linprog([1, 2], [1], [2]) =", "one column per variable"],
            ["linprog([1], [1, 2], [2]) =", "one column per variable"],
            ["linprog([1, 2], [1, 1], [2, 3]) =", "one right-hand side per row"],
            ["linprog([1], [], [], [], [], [-3], [-4]) =", "lower greater than upper"],
            ["linprog([], [1], [2]) =", "empty"],
            ["linprog([1], [1]) =", "needs a cost vector"]
        ];
        for (const item of errors)
            this.math(bad, item[0]);
        this.engine.evaluateDocument(bad);
        errors.forEach((item, i) => {
            const region = bad.regions[i];
            this.Check(region.error.indexOf(item[1]) >= 0,
                       item[0] + ": " + region.error);
        });

        this.Check(Catalog.functions.some((fn) => fn.name === "minimize") &&
                   Catalog.functions.some((fn) => fn.name === "maximize") &&
                   Catalog.functions.some((fn) => fn.name === "linprog"),
                   "the catalog lists the optimization functions");
        this.Check(Numeric.knows("minimize") && Numeric.knows("maximize") &&
                   Numeric.knows("linprog"), "Numeric knows optimization");

        const path = Path.Join(Application.CacheDirectory, "math-linprog-test.pdf");
        const pages = Pdf.write(path, document, this.engine);
        this.Check(pages >= 1, "the linprog PDF has a page");
        this.Check(File.Info(path).Size > 0, "the linprog PDF was written");
        File.Delete(path);
    }

    /* Edge cases of minimize/maximize: duplicate constraints, flat and
     * unbounded objectives, infeasible constraints, affine and mismatched
     * guesses, and strict inequalities. */
    testOptimizeEdges() {
        const document = this.doc();
        const cases = [
            ["minimize(x^2 + y^2, [x, y], x + y = 2, x + y = 2) =", "[1  1]"],
            ["minimize(x^2, x, x >= 1, 2*x >= 2) =", "1"],
            ["minimize((x - 1)^2, x, x >= 1, x <= 3, [2]) =", "1"],
            ["minimize(x, [x], x >= 0) =", "[0]"],
            ["maximize(x, [x], x <= 0) =", "[0]"],
            ["maximize(0, x) =", "0"],
            ["minimize(0*x + 1, x) =", "0"],
            ["minimize(x^2, x, 1 <= x <= 3, [3]) =", "1"],
            ["minimize(x^2, x, x > 0, x < 5) =", "0"],
            ["minimize((x - 2 m)^2, [x to m], x >= 100 cm) =", "2 m"],
            ["maximize(20 N*x - 100 N/m*x^2, x to m, x >= 0 m, x <= 1 m) =",
             "0.1 m"]
        ];
        for (const item of cases)
            this.math(document, item[0]);
        this.engine.evaluateDocument(document);
        cases.forEach((item, i) => {
            const region = document.regions[i];
            this.Eq(region.error, "", item[0]);
            this.Check(String(region.result).indexOf(item[1]) >= 0,
                       item[0] + ": " + region.result);
        });

        const bad = this.doc();
        const errors = [
            ["maximize(x^2, x) =", "stationary point"],
            ["minimize(-x^2, x) =", "stationary point"],
            ["minimize(1, [x], 2 <= 1) =", "no feasible point"],
            ["minimize((x - 1)^2, x to °C) =", "affine temperature"],
            ["minimize(x^2, x to m, [1 s]) =", "different units"],
            ["minimize(x^2, x, [1], [2]) =", "only one guess"],
            ["minimize(x^2, x, x = 1, x = 2) =", "no feasible point"]
        ];
        for (const item of errors)
            this.math(bad, item[0]);
        this.engine.evaluateDocument(bad);
        errors.forEach((item, i) => {
            const region = bad.regions[i];
            this.Check(region.error.indexOf(item[1]) >= 0,
                       item[0] + ": " + region.error);
        });
    }

    /* Edge cases of linprog: free variables, equality with a negative
     * right-hand side, zero/duplicate rows, scale, inconsistent fixed
     * variables, unbounded free directions and infeasible bounds. */
    testLinprogEdges() {
        const document = this.doc();
        const cases = [
            ["linprog([-1, 0], [1, 1], [2], [], [], [-∞, 0], [∞, ∞]) =",
             "[2  0]"],
            ["linprog([1, 2], [], [], [1, 1], [-2], [-5, -5], [5, 5]) =",
             "[3  −5]"],
            ["linprog([1, 2], [0, 0; 1, 1], [0, 4]) =", "[0  0]"],
            ["linprog([-1, -2], [1e6, 1e6], [4e6]) =", "[0  4]"],
            ["linprog([-1, -1], [1, 0; 1, 0; 0, 1], [2, 2, 2]) =", "[2  2]"],
            ["linprog([1, 2], [1, 1], [4], [1, 1], [4], [0, 0], [10, 10]) =",
             "[4  0]"],
            ["linprog([1, 1], [1, 0], [2], [0, 1], [3], [0, 0], [10, 10]) =",
             "[0  3]"],
            ["linprog([-1, -2], [1e-6, 1e-6], [4e-6]) =", "[0  4]"]
        ];
        for (const item of cases)
            this.math(document, item[0]);
        this.engine.evaluateDocument(document);
        cases.forEach((item, i) => {
            const region = document.regions[i];
            this.Eq(region.error, "", item[0]);
            this.Eq(region.result, item[1], item[0]);
        });

        const bad = this.doc();
        const errors = [
            ["linprog([-1, -2], [1, 1], [4], [], [], [-∞, -∞], [∞, ∞]) =",
             "unbounded"],
            ["linprog([1, -1], [1, 1], [2], [], [], [-∞, -∞], [∞, ∞]) =",
             "unbounded"],
            ["linprog([1, 2], [0, 0], [-1]) =", "infeasible"],
            ["linprog([1], [1], [2], [], [], [3], [5]) =", "infeasible"],
            ["linprog([1, 2], [1, 1], [1], [1, 1], [2]) =", "infeasible"],
            ["linprog(1, [1, -1], [0]) =", "one column per variable"]
        ];
        for (const item of errors)
            this.math(bad, item[0]);
        this.engine.evaluateDocument(bad);
        errors.forEach((item, i) => {
            const region = bad.regions[i];
            this.Check(region.error.indexOf(item[1]) >= 0,
                       item[0] + ": " + region.error);
        });
    }

    /* A seed or a step where an equation has no real value is given up,
     * not the block; a root is polished past the convergence threshold;
     * and no real solution says so. */
    testSolveDomain() {
        const document = this.doc();
        const blocks = [["sqrt(x) + y = 3\nx - y = 1", "x, y"],
                        ["asin(x) = 0.5", "x"],
                        ["sqrt(x) = -1", "x"]];
        for (const block of blocks)
            document.regions.push({ type: "solve", equations: block[0],
                                    variables: block[1] });
        this.engine.evaluateDocument(document);
        const r = document.regions;
        this.Eq(r[0].error, "");
        this.Eq(r[0].result, "x = 2.438447187, y = 1.438447187");
        this.Eq(r[1].result, "x = 0.4794255386");
        this.Check(r[2].error.indexOf("no real solution") >= 0, r[2].error);
    }

    testSolveResidual() {
        const linear = this.doc();
        linear.regions.push({
            type: "solve", equations: "x + y = 3\nx - y = 1",
            variables: "x, y"
        });
        this.engine.evaluateDocument(linear);
        this.Eq(linear.regions[0].error, "");
        this.Eq(linear.regions[0].result, "x = 2, y = 1");
        this.Eq(linear.regions[0].residual, "max residual 0");

        const least = this.doc();
        least.regions.push({
            type: "solve", equations: "x = 1\nx = 3", variables: "x"
        });
        this.engine.evaluateDocument(least);
        this.Eq(least.regions[0].result, "x = 2");
        this.Eq(least.regions[0].residual, "max residual 1");
        this.Check(least.regions[0].diagnostics.indexOf(
                   "standard errors: x = 1") === 0,
                   least.regions[0].diagnostics);
        this.Check(least.regions[0].diagnostics.indexOf(
                   "covariance: [[1]]") > 0,
                   least.regions[0].diagnostics);
        this.Check(least.regions[0].diagnostics.indexOf(
                   "condition: 1") > 0,
                   least.regions[0].diagnostics);
        this.Check(least.regions[0].diagnostics.indexOf(
                   "95% normal interval: x = [0.04, 3.96]") > 0,
                   least.regions[0].diagnostics);

        const weighted = this.doc();
        weighted.regions.push({
            type: "solve", equations: "x = 1\nx = 3",
            variables: "x", weights: "1, 3"
        });
        this.engine.evaluateDocument(weighted);
        this.Eq(weighted.regions[0].result, "x = 2.5");
        this.Check(weighted.regions[0].diagnostics.indexOf(
                   "standard errors: x = 0.866025") === 0,
                   weighted.regions[0].diagnostics);
        this.Check(weighted.regions[0].diagnostics.indexOf(
                   "covariance: [[0.75]]") > 0,
                   weighted.regions[0].diagnostics);

        const roots = this.doc();
        roots.regions.push({
            type: "solve", equations: "x^2 = 4", variables: "x"
        });
        this.engine.evaluateDocument(roots);
        this.Eq(roots.regions[0].residual, "max residual 0");

        const unit = this.doc();
        unit.regions.push({
            type: "solve", equations: "mass*3 m/s^2 = 6 N",
            variables: "mass"
        });
        this.engine.evaluateDocument(unit);
        this.Eq(unit.regions[0].result, "mass = 2 kg");
        this.Eq(unit.regions[0].residual, "");
        this.Eq(unit.regions[0].diagnostics, "");
        this.Eq(linear.regions[0].diagnostics, "");

        const path = Path.Join(Application.CacheDirectory,
                               "math-solve-residual-test.pdf");
        const pages = Pdf.write(path, least, this.engine);
        this.Check(pages >= 1, "the residual PDF has a page");
        this.Check(File.Info(path).Size > 0, "the residual PDF was written");
        File.Delete(path);
    }

    /* Phase 2a: a solve block's residuals and an ODE's slopes are compiled
     * once (Numeric.compile), not read again at every step. */
    testCompiledSolvers() {
        const circle = this.doc();
        circle.regions.push({ type: "solve", equations: "x^2 + y^2 = 4\ny = x^2 - 1",
                              variables: "x, y" });
        new Engine().evaluateDocument(circle);
        this.Eq(circle.regions[0].error, "");

        const ode = this.doc();
        ode.regions.push({ type: "ode", expression: "-y", x0: "0 min", y0: "1 km",
                           x1: "2 min", steps: "100" });
        new Engine().evaluateDocument(ode);
        this.Eq(ode.regions[0].error, "");
        this.Check(ode.regions[0].result.indexOf("y(2 min) = 0.1353352836") === 0,
                   ode.regions[0].result);

        /* a paper's name inside a solve block is Numeric's value of it */
        const named = this.doc();
        this.math(named, "k := 3");
        named.regions.push({ type: "solve", equations: "k*x^2 = 12\nx*y = k",
                             variables: "x, y" });
        new Engine().evaluateDocument(named);
        this.Eq(named.regions[1].error, "");
        this.Eq(named.regions[1].result, "x = 2, y = 1.5; x = -2, y = -1.5");

        /* a solve block with units: each equation's unit is its dimensions' */
        const units = this.doc();
        units.regions.push({ type: "solve", variables: "x [m], y [s]", guess: "2, 1",
                             equations: "x^2 + (3 m/s)^2*y^2 = 25 m^2\nx = 1 m/s * y + 1 m" });
        new Engine().evaluateDocument(units);
        this.Eq(units.regions[0].error, "");
        this.Eq(units.regions[0].result, "x = 2.45241747 m, y = 1.45241747 s");

        /* a DAE and its event: y' is a variable of the compiled line */
        const dae = this.doc();
        dae.regions.push({ type: "ode", dae: true, expression: "y1' = -y2\n0 = y1 + y2 - 1",
                           x0: "0", y0: "0, 1", x1: "1", steps: "100", event: "y1 + 0.5" });
        new Engine().evaluateDocument(dae);
        this.Eq(dae.regions[0].error, "");
        this.Check(dae.regions[0].result.indexOf("(event)") > 0, dae.regions[0].result);

        /* An integer seed made Qalculate answer `cos(1) - 1 = approx. -0.46`,
         * which the solver could not read (found by the phase 0 baseline). */
        const seeded = this.doc();
        seeded.regions.push({ type: "solve", equations: "cos(x) = x", variables: "x",
                              guess: "1" });
        new Engine().evaluateDocument(seeded);
        this.Eq(seeded.regions[0].error, "");
        this.Eq(seeded.regions[0].result, "x = 0.7390851332");

        /* A fit from its integer seeds; the four-point Jacobian puts it at
         * the minimum to the digits shown (mpmath: 1.98413013952,
         * 0.404586326541). */
        const fit = this.doc();
        fit.regions.push({ type: "solve", variables: "a, b",
                           equations: "a*exp(b*0) = 2\na*exp(b*1) = 3\na*exp(b*2) = 4.4\n" +
                                      "a*exp(b*3) = 6.7" });
        new Engine().evaluateDocument(fit);
        this.Eq(fit.regions[0].error, "");
        this.Eq(fit.regions[0].result, "a = 1.98413014, b = 0.4045863265");
    }

    /* What Compiled.of does not read -- a unit that cancels, a factorial, a
     * postfix % -- Numeric compiles for a plot and a 3D surface, rather than
     * one evaluation per point. */
    testCompiledPlots() {
        try {
            this.Eq(Compiled.of("x*(2 m)/(1 m)", () => null), null);
            const samples = new Engine().sampleNow("x*(2 m)/(1 m)", 0, 1, 241);
            this.Eq(samples.length, 241);
            this.Check(Math.abs(samples[240] - 2) < 1e-12, "x*(2 m)/(1 m) at 1: " + samples[240]);

            const factorial = new Engine().sampleNow("t! + 50%", 0, 4, 5, "t");
            this.Eq(factorial.join(","), "1.5,1.5,2.5,6.5,24.5");

            Scene3D.closures.clear();
            const surface = Scene3D.compiled("x*y*(1 km)/(1000 m)");
            this.Check(surface !== null, "the surface compiles");
            this.Eq(surface(2, 3, 0), 6);
            this.Eq(surface.source, "x*y*(1 km)/(1000 m)");
            /* a value with a unit draws nothing, as the calculator's did */
            this.Eq(Numeric.plotClosure("x * 1 m", ["x"]), null);
        } finally {
            Scene3D.closures.clear();
        }
    }

    /* Completion words and hover help for a formula, apart from the widgets. */
    testMathAssist() {
        const words = ["sin", "sqrt", "cos", "sinh", "tan", "sec"];
        this.Eq(MathAssist.completions(words, "s", false).length, 0);
        this.Eq(MathAssist.completions(words, "s", true).join(","), "sin,sqrt,sinh,sec");
        this.Eq(MathAssist.completions(words, "si", false).join(","), "sin,sinh");
        this.Eq(MathAssist.completions(words, "sin", false).join(","), "sinh");
        this.Eq(MathAssist.completions(words, "zz", false).length, 0);
        const many = [];
        for (let i = 0; i < 20; i++)
            many.push("word" + i);
        this.Eq(MathAssist.completions(many, "wo", false).length, 8);

        const ast = MathAst.parse("sin(x) + mass");
        const call = ast.left, arg = call.args[0], mass = ast.right;
        const sinHelp = Catalog.help("sin");
        this.Eq(MathAssist.help(ast, { kind: "leaf", node: arg }, null), sinHelp);
        this.Eq(MathAssist.help(ast, { kind: "leaf", node: call }, null), sinHelp);
        this.Eq(MathAssist.help(ast, { kind: "leaf", node: mass },
                                (name) => name === "mass" ? "mass = 2 kg" : ""),
               "mass = 2 kg");
        this.Check(Catalog.help("kg").indexOf("kilogram") >= 0, Catalog.help("kg"));
        this.Eq(MathAssist.help(ast, null, null), "");
    }

    /* An editor's local undo trail: bounded history, redo side, and a new
     * edit dropping the future. */
    testEditTrail() {
        const trail = new EditTrail(2);
        this.Check(!trail.canUndo && !trail.canRedo, "a fresh trail");
        trail.record({ source: "a" });
        trail.record({ source: "b" });
        trail.record({ source: "c" });
        this.Eq(trail.history.length, 2);
        this.Eq(trail.history[0].source, "b");
        const back = trail.undo({ source: "d" });
        this.Eq(back.source, "c");
        this.Check(trail.canRedo && trail.canUndo, "after undo");
        const forward = trail.redo({ source: "c" });
        this.Eq(forward.source, "d");
        this.Check(!trail.canRedo, "after redo");
        trail.record({ source: "e" });
        this.Check(!trail.canRedo, "a new edit drops the redo side");
        this.Eq(trail.undo({}).source, "e");
        trail.clear();
        this.Check(!trail.canUndo && !trail.canRedo, "clear");
    }

    /* `5!!` is the double factorial 15; `(5!)!` is still 120!. */
    testDoubleFactorial() {
        const document = this.doc();
        for (const source of ["5!! =", "6!! =", "0!! =", "(3!)! =", "5! + 3!! =", "(-1)!! ="])
            this.math(document, source);
        this.engine.evaluateDocument(document);
        const r = document.regions;
        this.Eq(r[0].result, "15");
        this.Eq(r[1].result, "48");
        this.Eq(r[2].result, "1");
        this.Eq(r[3].result, "720");
        this.Eq(r[4].result, "123");
        this.Check(r[5].error.indexOf("double factorial") >= 0, r[5].error);
        this.Eq(MathAst.source(MathAst.parse("5!! + (3!)!")), "5!! + (3!)!");
        this.Eq(MathAst.parse("5!!").op, "!!");
        this.Check(Mathml.math("5!!").indexOf("<mo>!!</mo>") > 0, Mathml.math("5!!"));
        const compiled = new Engine().sampleNow("t!!", 0, 4, 5, "t");
        this.Eq(compiled.join(","), "1,1,2,3,8");
    }

    /* Numeric's result is drawn from the Formatter's tree: the text stays
     * as it was (1.844674407E19), the drawing writes × 10^19. */
    testResultTree() {
        const document = this.doc();
        this.math(document, "2^64 =");
        this.math(document, "1/2 + 1/4 =");
        this.math(document, "Si(3) =");
        this.engine.evaluateDocument(document);
        const r = document.regions;
        this.Eq(r[0].result, "1.844674407E19");
        this.Eq(r[0].resultTree.op, "×");
        const shown = Pdf.shownResult(r[0]);
        this.Eq(shown.op, "≈", "an approximate result is drawn after ≈");
        this.Eq(shown.arg.right.right.text, "19");
        this.Eq(Pdf.shownResult(r[1]).text, "0.75", "an exact one is drawn as it is");
        this.Eq(r[2].result, "1.848652528", "a special function is the paper's");
        this.Check(r[2].resultTree !== null, "and has its tree");
        this.Check(MathLayout.layout(shown).w > 0, "a tree lays out");
    }

    /* The calculus is GiAC's when it is there, and nothing it answers is
     * shown unchecked: a wrong answer, made up here, fails its check. */
    testSymbolic() {
        if (!Symbolic.Available) {
            this.Check(true, "no GiAC: the calculator answers the calculus");
            return;
        }
        const document = this.doc();
        const cases = [["integrate(x^2, 0, 1, x) =", "0.3333333333"],
                       ["integrate(x^2, x) =", "x³ ∕ 3 + C"],
                       ["diff(sin(x), x, 2) =", "−sin(x)"],
                       ["sum(1/k^2, 1, ∞, k) =", "1.644934067"],
                       ["sum(k, 1, n, k) =", "(n² + n) ∕ 2"],
                       ["solve(x^2 = 4, x) =", "[−2  2]"],
                       ["expand((x + 1)^3) =", "x³ + 3x² + 3x + 1"],
                       ["diff(3 m * t^2, t) =", "6 m ⋅ t"],
                       ["integrate(sqrt(4 - y^2), 0, 2, y) =", "3.141592654"]];
        for (const [source] of cases)
            this.math(document, source);
        /* KI-001: GiAC integrates x³ tan⁴(x) wrongly, and the check refuses it */
        this.math(document, "integrate(x^3 tan(x)^4, x) =");
        this.engine.evaluateDocument(document);
        cases.forEach(([source, want], k) => this.Eq(document.regions[k].result, want, source));
        this.Eq(Engine.symbolicRegions, cases.length, "each answered by GiAC");
        this.Check(document.regions[cases.length].result.indexOf("C") < 0,
                   "KI-001 is not GiAC's: " + document.regions[cases.length].result);
        this.Eq(document.regions[0].resultTree.type, "num", "a number is Numeric's tree");
        const check = (question, answer) =>
            Symbolic.checks(MathAst.parse(question), MathAst.parse(answer));
        this.Check(check("diff(x^3, x)", "3*x^2"), "a right derivative");
        this.Check(!check("diff(x^3, x)", "3*x^3"), "a wrong derivative");
        this.Check(check("integrate(x^2, x)", "x^3/3"), "a right antiderivative");
        this.Check(!check("integrate(x^2, x)", "x^3/2"), "a wrong antiderivative");
        this.Check(check("integrate(x^2, 0, 2, x)", "8/3"), "a right integral");
        this.Check(!check("integrate(x^2, 0, 2, x)", "3"), "a wrong integral");
        this.Check(!check("sum(1/k^2, 1, infinity, k)", "1.7"), "a wrong infinite sum");
        this.Check(!check("solve(x^2 = 4, x)", "[2, 3]"), "a wrong root");
        this.Check(!check("limit(sin(x)/x, 0, x)", "2"), "a wrong limit");
        this.Check(!check("taylor(exp(x), x, 0, 3)", "1 + x + x^2/2 + x^3/5"),
                   "a wrong Taylor coefficient");
        this.Check(!check("factor(x^2 - 1)", "(x - 1)*(x + 2)"), "a wrong factorisation");
        this.Check(!check("diff(x^2, x)", "2*y"), "an answer in a name the question has not");
    }

    /* dsolve is GiAC's desolve when its answer is one function, checked in
     * the equation and at the initial values (decision 18); the paper's own
     * solver takes the rest (an exact equation's implicit answer, a
     * system), and a made-up solution fails the check. */
    testSymbolicOde() {
        if (!Symbolic.Available) {
            this.Check(true, "no GiAC: OdeSolve solves them all");
            return;
        }
        const document = this.doc();
        this.math(document, "dsolve(diff(y, t, 2) + 4diff(y, t) + 5y = 0, [1, 0], 0) =");
        this.math(document, "dsolve(x*diff(y, x) - y = 2x^2*y) =");
        this.math(document, "dsolve(y^2*cos(x) + (4 + 5y*sin(x))*diff(y, x) = 0) =");
        this.math(document, "dsolve([diff(x, t) = -y; diff(y, t) = x], [1, 0], 0) =");
        this.engine.evaluateDocument(document);
        const r = document.regions;
        this.Eq(r[0].result, "e^(−2t) ⋅ (cos(t) + 2sin(t))");
        this.Eq(r[1].result, "C1 ⋅ x ⋅ e^(x²)");
        this.Eq(r[2].result, "C1 = y⁵ ⋅ sin(x) + y⁴", "an exact equation is the paper's");
        this.Eq(r[3].result, "[cos(t); sin(t)]", "a system is the paper's");
        this.Eq(Engine.symbolicRegions, 4, "GiAC's desolve two, the paper's solver two, GiAC writing them");
        const eq = MathAst.parse("diff(y, x, 2) + y = 0");
        const at0 = { type: "num", text: "0" };
        this.Check(Symbolic.solves(eq, "y", "x", 2, MathAst.parse("C1*cos(x) + C2*sin(x)"), [], null),
                   "a solution");
        this.Check(!Symbolic.solves(eq, "y", "x", 2, MathAst.parse("C1*cos(x) + C2*sin(2*x)"), [], null),
                   "not a solution");
        this.Check(Symbolic.solves(eq, "y", "x", 2, MathAst.parse("cos(x)"),
                                   [MathAst.parse("1"), MathAst.parse("0")], at0),
                   "the initial values");
        this.Check(!Symbolic.solves(eq, "y", "x", 2, MathAst.parse("sin(x)"),
                                    [MathAst.parse("1"), MathAst.parse("0")], at0),
                   "a solution with other initial values");
    }

    /* A definition with calculus is worked out once by GiAC, exactly and
     * checked, its parameters free names (x defined elsewhere stays the
     * parameter): Numeric and the plots compute with the answer. */
    testWorkedDefinitions() {
        if (!Symbolic.Available) {
            this.Check(true, "no GiAC: the calculator works them out");
            return;
        }
        const document = this.doc();
        for (const source of ["f(x, y) := x^2*y + sin(x)", "fx(x, y) := diff(f(x, y), x)",
                              "fx(1, 3) =", "I := integrate(x^2, 0, 1, x)", "I * 3 =",
                              "x := 5", "g(x) := diff(x^3, x)", "g(2) ="])
            this.math(document, source);
        this.engine.evaluateDocument(document);
        const r = document.regions;
        this.Eq(r[1].worked.text, "2 x * y + cos(x)");
        this.Eq(r[2].result, "6.540302306");
        this.Eq(r[3].worked.text, "1 / 3");
        this.Eq(r[4].result, "1");
        this.Eq(r[6].worked.text, "3 x ^ 2", "the parameter, not the paper's x");
        this.Eq(r[7].result, "12");
        this.Eq(Engine.numericRegions, 3, "each = Numeric's, with the worked forms");
        const f = Compiled.of("fx(x, y)");
        this.Check(f !== null && Math.abs(f(1, 3, 0) - 6.540302305868139) < 1e-12,
                   "a plot compiles the worked derivative");
    }

    /* `→` works a formula out symbolically, exact (decision 20): GiAC's
     * answer, checked as the calculus of `=` is, or an error that says why. */
    testArrow() {
        if (!Symbolic.Available) {
            const document = this.doc();
            this.math(document, "sqrt(8) →");
            this.engine.evaluateDocument(document);
            this.Check(document.regions[0].error.indexOf("giacflow") >= 0,
                       document.regions[0].error);
            return;
        }
        const document = this.doc();
        const cases = [["200/3 →", "200 ∕ 3"], ["sqrt(8) →", "2√(2)"],
                       ["(x + 1)^2 - x^2 →", "2x + 1"],
                       ["integrate(sqrt(4 - y^2), 0, 2, y) →", "π"],
                       ["sum(1/k^2, 1, ∞, k) →", "π² ∕ 6"],
                       ["factor(x^2 - 1) ->", "(x − 1) ⋅ (x + 1)"],
                       ["2 m * 3 →", "6 m"]];
        this.math(document, "a := 2");
        this.math(document, "a^2 + 1/a →");
        for (const [source] of cases)
            this.math(document, source);
        this.math(document, "integrate(x^3 tan(x)^4, x) →");
        this.math(document, "2 m → ft");
        this.engine.evaluateDocument(document);
        const r = document.regions;
        this.Eq(r[1].result, "9 ∕ 2", "the paper's names are written out");
        cases.forEach(([source, want], k) => {
            this.Eq(r[k + 2].error, "", source);
            this.Eq(r[k + 2].result, want, source);
            this.Check(Pdf.isEvaluation(r[k + 2]), source + " shows its answer");
        });
        const refused = r[cases.length + 2];
        /* GiAC leaves it unevaluated (its false antiderivative, refused
         * by the check, was fixed upstream): no closed form */
        this.Check(refused.error.indexOf("no closed form") >= 0, refused.error);
        this.Check(r[cases.length + 3].error.indexOf("written `to`") >= 0,
                   r[cases.length + 3].error);
        this.Eq(r[2].resultTree.type, "binary", "an exact answer is drawn from its tree");
    }

    /* What the calculator defines, Numeric may know is wrong. */
    testDefinitionErrors() {
        const document = this.doc();
        this.math(document, "x := 2 m + 3");
        this.math(document, "t := 20 °C + 5 °C");
        this.math(document, "w := 2 m");
        this.math(document, "w * 3 =");
        this.engine.evaluateDocument(document);
        this.Check(document.regions[0].error.indexOf("units do not match") >= 0,
                   document.regions[0].error);
        this.Check(document.regions[1].error.indexOf("do not add") >= 0,
                   document.regions[1].error);
        this.Eq(document.regions[2].error, "");
        this.Eq(document.regions[3].result, "6 m");
    }

    testSolveNonlinearDiagnostics() {
        const multi = this.doc();
        multi.regions.push({
            type: "solve", equations: "x^2 = 1\nx^2 = 4", variables: "x"
        });
        this.engine.evaluateDocument(multi);
        this.Eq(multi.regions[0].error, "");
        this.Check(multi.regions[0].diagnostics.indexOf("root 1:") === 0,
                   multi.regions[0].diagnostics);
        this.Check(multi.regions[0].diagnostics.indexOf("root 2:") > 0,
                   multi.regions[0].diagnostics);
        this.Check(multi.regions[0].diagnostics.indexOf(
                   "standard errors: x = 0.474342") > 0,
                   multi.regions[0].diagnostics);
        this.Check(multi.regions[0].diagnostics.indexOf(
                   "covariance: [[0.225]]") > 0,
                   multi.regions[0].diagnostics);
        this.Check(multi.regions[0].diagnostics.indexOf(
                   "condition: 1") > 0,
                   multi.regions[0].diagnostics);
        this.Check(multi.regions[0].diagnostics.indexOf(
                   "95% normal interval: x = [0.651429, 2.51085]") > 0,
                   multi.regions[0].diagnostics);
        this.Check(multi.regions[0].diagnostics.indexOf(
                   "root 2: 95% normal interval:") > 0,
                   multi.regions[0].diagnostics);
        this.Check(multi.regions[0].diagnostics.indexOf("iterations:") > 0,
                   multi.regions[0].diagnostics);
        this.Check(multi.regions[0].diagnostics.indexOf(
                   "final residual:") > 0,
                   multi.regions[0].diagnostics);

        const weighted = this.doc();
        weighted.regions.push({
            type: "solve", equations: "x^2 = 1\nx^2 = 4",
            variables: "x", weights: "1, 3"
        });
        this.engine.evaluateDocument(weighted);
        this.Check(weighted.regions[0].diagnostics.indexOf(
                   "standard errors: x = 0.360288") > 0,
                   weighted.regions[0].diagnostics);
        this.Check(weighted.regions[0].diagnostics.indexOf(
                   "covariance: [[0.129808]]") > 0,
                   weighted.regions[0].diagnostics);

        const square = this.doc();
        square.regions.push({
            type: "solve", equations: "x^2 = 4", variables: "x"
        });
        this.engine.evaluateDocument(square);
        this.Check(square.regions[0].diagnostics.indexOf("iterations:") === 0,
                   square.regions[0].diagnostics);
        this.Check(square.regions[0].diagnostics.indexOf("covariance:") < 0,
                   square.regions[0].diagnostics);

        const unit = this.doc();
        unit.regions.push({
            type: "solve", equations: "mass*3 m/s^2 = 6 N",
            variables: "mass"
        });
        this.engine.evaluateDocument(unit);
        this.Eq(unit.regions[0].diagnostics, "");

        /* A rank-deficient normal matrix has no inverse: the diagnostics
         * are empty rather than a TypeError over a valid result. */
        this.Eq(SolveBlock.nonlinearDiagnostics(
                    "x + y = 1\nx + y = 2\nx + y = 3", "x, y",
                    "x = 1, y = 1"), "",
                "a rank-deficient Jacobian leaves the diagnostics empty");

        const path = Path.Join(Application.CacheDirectory,
                               "math-solve-nonlinear-test.pdf");
        const pages = Pdf.write(path, multi, this.engine);
        this.Check(pages >= 1, "the nonlinear diagnostic PDF has a page");
        this.Check(File.Info(path).Size > 0,
                   "the nonlinear diagnostic PDF was written");
        File.Delete(path);
    }

    testSolveCondition() {
        const fit = this.doc();
        fit.regions.push({
            type: "solve", equations: "x = 1\ny = 2\nx = 3",
            variables: "x, y"
        });
        this.engine.evaluateDocument(fit);
        this.Eq(fit.regions[0].error, "");
        this.Eq(fit.regions[0].result, "x = 2, y = 2");
        this.Check(fit.regions[0].diagnostics.indexOf(
                   "standard errors: x = 1, y = 1.41421") === 0,
                   fit.regions[0].diagnostics);
        this.Check(fit.regions[0].diagnostics.indexOf(
                   "condition: 1.41421") > 0,
                   fit.regions[0].diagnostics);
    }

    testSolveUnitBlocks() {
        const linear = this.doc();
        linear.regions.push({
            type: "solve", equations: "x*3 m/s^2 = 6 N\nx*3 m/s^2 = 9 N",
            variables: "x [kg]"
        });
        this.engine.evaluateDocument(linear);
        this.Eq(linear.regions[0].error, "");
        this.Eq(linear.regions[0].result, "x = 2.5 kg");
        this.Check(linear.regions[0].residual.indexOf("eq 1 = 1.5 N") === 0,
                   linear.regions[0].residual);
        this.Check(linear.regions[0].residual.indexOf("eq 2 = -1.5 N") > 0,
                   linear.regions[0].residual);
        this.Check(linear.regions[0].diagnostics.indexOf(
                   "standard errors: x = 0.5 kg") === 0,
                   linear.regions[0].diagnostics);
        this.Check(linear.regions[0].diagnostics.indexOf(
                   "covariance: [[0.25 kg^2]]") > 0,
                   linear.regions[0].diagnostics);

        const weighted = this.doc();
        weighted.regions.push({
            type: "solve", equations: "x*3 m/s^2 = 6 N\nx*3 m/s^2 = 9 N",
            variables: "x [kg]", weights: "1/N^2, 3/N^2"
        });
        this.engine.evaluateDocument(weighted);
        this.Eq(weighted.regions[0].result, "x = 2.75 kg");
        this.Check(weighted.regions[0].diagnostics.indexOf(
                   "standard errors: x = 0.433013 kg") === 0,
                   weighted.regions[0].diagnostics);

        const nonlinear = this.doc();
        nonlinear.regions.push({
            type: "solve", equations: "x^2 = 4 m^2\nx^2 = 9 m^2",
            variables: "x [m]"
        });
        this.engine.evaluateDocument(nonlinear);
        this.Eq(nonlinear.regions[0].error, "");
        this.Check(nonlinear.regions[0].result.indexOf(
                   "x = 2.549509757 m") === 0,
                   nonlinear.regions[0].result);
        this.Check(nonlinear.regions[0].diagnostics.indexOf(
                   "root 1: covariance: [[0.240385 m^2]]") > 0,
                   nonlinear.regions[0].diagnostics);

        const inferred = this.doc();
        inferred.regions.push({
            type: "solve", equations: "x*3 m/s^2 = 6 N\nx*3 m/s^2 = 9 N",
            variables: "x"
        });
        this.engine.evaluateDocument(inferred);
        this.Eq(inferred.regions[0].error, "");
        this.Eq(inferred.regions[0].result, "x = 2.5 kg");

        const two = this.doc();
        two.regions.push({
            type: "solve",
            equations: "x = 2 kg\ny = 3 m\nx = 4 kg\ny = 5 m",
            variables: "x, y",
            weights: "1/kg^2, 1/m^2, 1/kg^2, 1/m^2"
        });
        this.engine.evaluateDocument(two);
        this.Eq(two.regions[0].error, "");
        this.Eq(two.regions[0].result, "x = 3 kg, y = 4 m");
        this.Check(two.regions[0].diagnostics.indexOf(
                   "standard errors: x = 1 kg, y = 1 m") === 0,
                   two.regions[0].diagnostics);

        const square = this.doc();
        square.regions.push({
            type: "solve", equations: "x*3 m/s^2 = 6 N\ny = 2 m",
            variables: "x [kg], y [m]", guess: "1, 1"
        });
        this.engine.evaluateDocument(square);
        this.Eq(square.regions[0].error, "");
        this.Eq(square.regions[0].result, "x = 2 kg, y = 2 m");
        this.Check(square.regions[0].diagnostics.indexOf("iterations:") === 0,
                   square.regions[0].diagnostics);
        this.Check(square.regions[0].diagnostics.indexOf("covariance:") < 0,
                   square.regions[0].diagnostics);

        const bad = this.doc();
        bad.regions.push({
            type: "solve", equations: "x*3 m/s^2 = 6 N\nx*3 m/s^2 = 9 N",
            variables: "x [kg]", weights: "1, 3 s"
        });
        this.engine.evaluateDocument(bad);
        this.Check(bad.regions[0].error.indexOf("do not share a unit") >= 0,
                   bad.regions[0].error);

        const crossing = this.doc();
        crossing.regions.push({
            type: "solve", equations: "1/x = 2 / m", variables: "x [m]",
            bounds: "x: -1..1"
        });
        this.engine.evaluateDocument(crossing);
        this.Eq(crossing.regions[0].error, "");
        this.Eq(crossing.regions[0].result, "x = 0.5 m");

        const withUnits = this.doc();
        withUnits.regions.push({
            type: "solve", equations: "x = 2 m", variables: "x [m]",
            guess: "100 cm", bounds: "x: 0 m..500 cm"
        });
        this.engine.evaluateDocument(withUnits);
        this.Eq(withUnits.regions[0].error, "");
        this.Eq(withUnits.regions[0].result, "x = 2 m");

        const inferredBound = this.doc();
        inferredBound.regions.push({
            type: "solve", equations: "x = 2 m", variables: "x",
            bounds: "x: 0 m..5 m"
        });
        this.engine.evaluateDocument(inferredBound);
        this.Eq(inferredBound.regions[0].error, "");
        this.Eq(inferredBound.regions[0].result, "x = 2 m");

        const path = Path.Join(Application.CacheDirectory,
                               "math-solve-units-test.pdf");
        const pages = Pdf.write(path, linear, this.engine);
        this.Check(pages >= 1, "the unit solve PDF has a page");
        this.Check(File.Info(path).Size > 0, "the unit solve PDF was written");
        File.Delete(path);
    }

    /* The least squares under the fit functions: exact models recovered,
     * the refusals, a noisy logistic that only the fixed starts get out of
     * its worse basin, and the covariance the errors and bands come from. */
    testDataFits() {
        const pts = (pairs) => pairs.map(([x, y]) => ({ x: x, y: y }));
        const quadratic = pts([[0, 1], [1, 2], [2, 5], [3, 10]]);
        const exact = Data.polynomial(quadratic, 2);
        this.Check(exact.coefficients.every((c, i) => Math.abs(c - [1, 0, 1][i]) < 1e-9),
                   JSON.stringify(exact.coefficients));
        this.Check(Math.abs(exact.r2 - 1) < 1e-12, String(exact.r2));
        this.Eq(Data.polynomial(pts([[0, 1], [1, 2]]), 3).degree, 1, "the degree the points allow");

        const expFit = Data.nonlinear(pts([[0, 2], [1, 5.436563657], [2, 14.7781122],
                                           [3, 40.17107385], [4, 109.1963001]]), "exponential");
        this.Check(expFit && Math.abs(expFit.coefficients[0] - 2) < 1e-6 &&
                   Math.abs(expFit.coefficients[1] - 1) < 1e-6, "the exponential model fits");
        const powerFit = Data.nonlinear(pts([[1, 3], [2, 12], [3, 27], [4, 48]]), "power");
        this.Check(powerFit && Math.abs(powerFit.coefficients[0] - 3) < 1e-6 &&
                   Math.abs(powerFit.coefficients[1] - 2) < 1e-6, "the power model fits");
        const logisticFit = Data.nonlinear(pts([[0, 1.192029221], [1, 2.689414214], [2, 5],
                                                [3, 7.310585786], [4, 8.807970779]]), "logistic");
        this.Check(logisticFit && Math.abs(logisticFit.coefficients[0] - 10) < 1e-6 &&
                   Math.abs(logisticFit.coefficients[1] - 1) < 1e-6 &&
                   Math.abs(logisticFit.coefficients[2] - 2) < 1e-6, "the logistic model fits");
        this.Check(Data.nonlinearProblem(pts([[0, 1], [1, 2], [2, 3]]), "logistic")
                       .indexOf("needs more than 3 points") > 0, "a short logistic");
        this.Check(Data.nonlinearProblem(pts([[-1, 2], [1, 3], [2, 5], [3, 8]]), "power")
                       .indexOf("needs positive x") > 0, "a power model through x < 0");

        /* a noisy decreasing logistic table has several local minima: the
         * first guess alone reaches sse 31.9; the deterministic starts find
         * the better basin, sse 8.41 */
        const noisyLogistic = pts([[-0.4713, 5.1085], [-0.0007, 3.3972], [0.1332, 5.4399],
            [0.2168, 3.1212], [0.6437, 6.2591], [2.9343, 2.435], [3.0966, 2.0712],
            [3.4304, 1.652], [3.8652, 1.7873], [4.6112, 1.183], [4.8656, 1.2602]]);
        this.Eq(Data.modelStarts(noisyLogistic, "logistic").length, 8, "the logistic starts are fixed");
        const noisyFit = Data.nonlinear(noisyLogistic, "logistic");
        const pinnedFit = Data.nonlinear(noisyLogistic, "logistic",
                                         Data.modelInitial(noisyLogistic, "logistic"));
        this.Check(noisyFit !== null && noisyFit.sse < 9, noisyFit ? String(noisyFit.sse) : "no fit");
        this.Check(pinnedFit !== null && pinnedFit.sse > 25, "the first guess alone stays in its worse basin");
        this.Check(Math.abs(noisyFit.coefficients[0] - 5.113) < 0.02 &&
                   Math.abs(noisyFit.coefficients[1] + 0.798) < 0.01 &&
                   Math.abs(noisyFit.coefficients[2] - 2.911) < 0.02, JSON.stringify(noisyFit.coefficients));

        const noisy = Data.polynomial(pts([[1, 2.1], [2, 3.9], [3, 6.2], [4, 7.8]]), 1);
        const d = Data.diagnostics(noisy);
        this.Check(d.residualSd > 0 && d.standardErrors[1] > 0, JSON.stringify(d.standardErrors));
        this.Check(d.intervals[1][0] < noisy.coefficients[1] && d.intervals[1][1] > noisy.coefficients[1],
                   "the slope is inside its interval");
        const center = Data.bandRow(noisy, [1, 2.5], false), edge = Data.bandRow(noisy, [1, 1], false);
        const predicted = Data.bandRow(noisy, [1, 2.5], true);
        this.Check(center.low < center.value && center.value < center.high, "the band surrounds the fit");
        this.Check(edge.high - edge.low > center.high - center.low, "the band is wider at the edge");
        this.Check(predicted.high - predicted.low > center.high - center.low,
                   "the prediction interval is wider than the confidence band");
        const plane = Data.multipleFit([{ xs: [1, 0], y: 3 }, { xs: [2, 1], y: 8 },
                                        { xs: [3, 0], y: 7 }, { xs: [4, 1], y: 12 }]);
        this.Check(plane.coefficients.every((c, i) => Math.abs(c - [1, 2, 3][i]) < 1e-9),
                   JSON.stringify(plane.coefficients));
    }

    matrixClose(left, right, tolerance) {
        if (left.length !== right.length)
            return false;
        for (let r = 0; r < left.length; r++) {
            if (left[r].length !== right[r].length)
                return false;
            for (let c = 0; c < left[r].length; c++)
                if (Math.abs(left[r][c] - right[r][c]) > tolerance)
                    return false;
        }
        return true;
    }

    /* A data table as an Excel sheet: an identifier with a leading zero
     * stays text, a numeric column becomes numbers. */
    /* A workbook read back, and its first sheet as the import dialog reads
     * it: every cell as the workbook has it. */
    testXlsxImport() {
        const path = Path.Join(Application.CacheDirectory,
                               "math-xlsx-import.xlsx");
        Xlsx.Write(path, [{ Name: "Data",
            Columns: [{ Text: "x" }, { Text: "y" }, { Text: "note" }],
            Rows: [["1", "2", "a"], ["3", "4"], ["5,0", "true", ""]] }]);
        const sheets = Xlsx.Read(path);
        this.Eq(sheets.length, 1);
        this.Eq(sheets[0].Name, "Data");
        const rows = Tabular.sheetRows(sheets[0]);
        this.Eq(rows[0].join("|"), "x|y|note");
        this.Eq(rows[3].slice(0, 2).join("|"), "5,0|true", "a cell as it was written");
        this.Eq(JSON.stringify(Tabular.cut(rows, { top: 2, left: 0, bottom: 2, right: 2 })),
                JSON.stringify([["3", "4", ""]]), "a short row is padded when it is cut");
        File.Delete(path);
    }

    testLatexImport() {
        this.Eq(MathLatex.source("\\frac{1}{2}"), "1 / 2");
        this.Eq(MathLatex.source("x^{2}"), "x ^ 2");
        this.Eq(MathLatex.source("\\sqrt{x}"), "sqrt(x)");
        this.Eq(MathLatex.source("\\frac{m}{s^2}"), "m / s ^ 2");
        this.Eq(MathLatex.source(
            "\\begin{bmatrix} 1 & 2 \\\\ 3 & 4 \\end{bmatrix}"),
            "[1, 2; 3, 4]");

        const document = this.doc();
        this.math(document,
                  MathLatex.source("\\frac{1}{2} + \\frac{1}{3}"));
        this.engine.evaluateDocument(document);
        this.Eq(document.regions[0].error, "");
        /* `=` is a decimal (decision 12): no exact 5/6 before it */
        this.Check(document.regions[0].result.indexOf("0.8333") === 0,
                   document.regions[0].result);

        const raw = this.doc();
        this.math(raw, "\\frac{1}{2} + \\frac{1}{3}");
        this.engine.evaluateDocument(raw);
        this.Eq(raw.regions[0].error, "");
        this.Check(raw.regions[0].result.indexOf("0.8333") === 0,
                   raw.regions[0].result);
        this.Eq(raw.regions[0].source, "\\frac{1}{2} + \\frac{1}{3}");
    }

    testMathml() {
        this.Check(Mathml.math("1/2").indexOf(
                   "<mfrac><mn>1</mn><mn>2</mn></mfrac>") > 0,
                   Mathml.math("1/2"));
        const power = Mathml.math("x^2 + sqrt(y)");
        this.Check(power.indexOf("<msup>") > 0, power);
        this.Check(power.indexOf("<msqrt>") > 0, power);
        const sum = Mathml.math("sum(1/n^2, 1, 10, n)");
        this.Check(sum.indexOf("<munderover>") > 0, sum);
        this.Check(sum.indexOf("&#x2211;") > 0, sum);
        this.Check(Mathml.math("[1,2;3,4]").indexOf("<mtable>") > 0,
                   Mathml.math("[1,2;3,4]"));
        this.Check(Mathml.math("a := b + 1").indexOf("<mo>:=</mo>") > 0,
                   Mathml.math("a := b + 1"));
        this.Check(Mathml.math("integrate(x^2, 0, 1, x)").indexOf(
                   "&#x222B;") > 0,
                   Mathml.math("integrate(x^2, 0, 1, x)"));
        this.Check(Mathml.math("1 <= 2").indexOf("&#x2264;") > 0,
                   Mathml.math("1 <= 2"));
        this.Check(Mathml.math("2 m to ft").indexOf("<mo>to</mo>") > 0,
                   Mathml.math("2 m to ft"));
        const minerrHtml = Mathml.region({ type: "solve", equations: "x = 1",
                                           variables: "x", mode: "minerr",
                                           constraints: "x <= 2" });
        this.Check(minerrHtml.indexOf("mode: minerr") > 0,
                   "MathML names the minerr mode like LaTeX does");
        const rich = this.doc();
        rich.regions.push({ type: "text", style: "title",
                            source: "A **bold** title", rich: true });
        rich.regions.push({ type: "text", style: "heading",
                            source: "An *italic* head", rich: true });
        const richHtml = Mathml.document(rich);
        this.Check(richHtml.indexOf("<h1>A <strong>bold</strong> title</h1>") >= 0,
                   "a rich title is HTML, not escaped markup");
        this.Check(richHtml.indexOf("<h2>An <em>italic</em> head</h2>") >= 0,
                   "a rich heading is HTML, not escaped markup");
        const richDoc = this.doc();
        richDoc.regions.push({ type: "text", style: "title",
                               source: "A **bold** title", rich: true });
        this.Check(Latex.document(richDoc).indexOf(
                    "\\title{A \\textbf{bold} title}") >= 0,
                   "LaTeX exports a rich title's markup");
        this.Check(Mathml.math("sqrt(8) →").indexOf("<mo>→</mo></mrow>") > 0,
                   Mathml.math("sqrt(8) →"));
        const diff = Mathml.math("diff(x^3, x)");
        this.Check(diff.indexOf("<mfrac><mo>d</mo><mrow><mo>d</mo>") >= 0 &&
                   diff.indexOf("</mfrac><msup>") > 0, diff);
        const log = Mathml.math("log(x, 10)");
        this.Check(log.indexOf("<msub><mi>log</mi><mn>10</mn></msub>") >= 0,
                   log);
        this.Check(Mathml.math("sum(1/n^2, 1, 10, n)").indexOf(
                   "<mo>=</mo>") > 0,
                   Mathml.math("sum(1/n^2, 1, 10, n)"));
        /* integrate(f, x) is the antiderivative: a sign with no limits */
        const antiderivative = Mathml.math("integrate(x^2, x)");
        this.Check(antiderivative.indexOf("&#x221E;") < 0 &&
                   antiderivative.indexOf("<msubsup>") < 0, antiderivative);
        this.Check(Mathml.math("\\frac{1}{2}").indexOf("<mfrac>") > 0,
                   Mathml.math("\\frac{1}{2}"));

        this.Eq(Mathml.source(Mathml.math("1/2")), "(1)/(2)");
        const powerBack = Mathml.source(Mathml.math("x^2 + sqrt(y)"));
        this.Check(powerBack.indexOf("sqrt(y)") > 0, powerBack);
        this.Check(powerBack.indexOf("^(2)") > 0, powerBack);
        this.Eq(Mathml.source(Mathml.math("[1,2;3,4]")),
                "[1, 2; 3, 4]");
        const sumBack = Mathml.source(Mathml.math("sum(1/n^2, 1, 10, n)"));
        this.Check(sumBack.indexOf("sum(") === 0, sumBack);
        const integralBack = Mathml.source(
            Mathml.math("integrate(x^2, 0, 1, x)"));
        this.Check(integralBack.indexOf("integrate(") === 0, integralBack);
        const limitBack = Mathml.source(
            Mathml.math("limit(sin(x)/x, x, 0)"));
        this.Check(limitBack.indexOf("limit(") === 0, limitBack);
        this.Eq(Mathml.source(Mathml.math("diff(x^3, x, 2)")),
                "diff((x)^(3), x, 2)");
        const atPoint = Mathml.source(Mathml.math("diff(x^3, x, 2, 1)"));
        this.Eq(atPoint, "diff((x)^(3) , x , 2 , 1)");
        const atPointDoc = this.doc();
        this.math(atPointDoc, atPoint + " =");
        this.engine.evaluateDocument(atPointDoc);
        this.Eq(atPointDoc.regions[0].result, "6");
        this.Check(Mathml.math("limit(1/x, x, 0, 1)").indexOf(
                       "<msup><mn>0</mn><mo>+</mo></msup>") > 0,
                   Mathml.math("limit(1/x, x, 0, 1)"));
        this.Eq(Mathml.source(Mathml.math("limit(1/x, x, 0, 1)")),
                "limit((1)/(x), x, 0, 1)");
        this.Eq(Mathml.source(Mathml.math("limit(1/x, x, 0, -1)")),
                "limit((1)/(x), x, 0, -1)");
        this.Eq(Mathml.source(Mathml.math("integrate(x^2, x)")),
                "integrate((x)^(2), x)");
        this.Eq(Mathml.source(Mathml.math("log(x, 10)")), "log(x, 10)");
        this.Eq(Mathml.source(Mathml.math("sum(1/n^2, 1, 10, n)")),
                "sum((1)/((n)^(2)), 1, 10, n)");
        this.Check(Mathml.parseSource(Mathml.math("1/2")) !== null,
                   "the imported source parses");
        this.Eq(Mathml.source(
            "<math><mstyle><mfrac><mn>1</mn><mn>2</mn></mfrac></mstyle></math>"),
            "(1)/(2)");
        this.Eq(Mathml.source(
            "<math><semantics><mrow><mn>1</mn><mo>+</mo><mn>2</mn></mrow>" +
            "<annotation>one plus two</annotation></semantics></math>"),
            "1 + 2");
        this.Eq(Mathml.source(
            "<math><mfenced open=\"(\" close=\")\">" +
            "<mn>1</mn><mo>+</mo><mn>2</mn></mfenced></math>"),
            "(1 + 2)");
        this.Eq(Mathml.source(
            "<math><mphantom><mn>1</mn></mphantom><mn>2</mn></math>"),
            "2");
        this.Eq(Mathml.source(
            "<math><menclose notation=\"box\"><mn>1</mn></menclose></math>"),
            "1");
        this.Eq(Mathml.source(
            "<math><mover><mi>x</mi><mo>^</mo></mover></math>"), "x");
        this.Eq(Mathml.source(
            "<math><munder><mi>max</mi><mi>x</mi></munder></math>"), "max_x");
        this.Eq(Mathml.source(
            "<math><mrow><msup><mi>sin</mi><mn>2</mn></msup>" +
            "<mo>&ApplyFunction;</mo><mo>(</mo><mi>x</mi><mo>)</mo></mrow></math>"),
            "(sin(x))^(2)");
        this.Eq(Mathml.source(
            "<math><mrow><msup><mi>sin</mi><mn>2</mn></msup><mo>(</mo>" +
            "<mi>x</mi><mo>)</mo></mrow></math>"), "(sin(x))^(2)");
        this.Eq(Mathml.source(
            "<math><mrow><msup><mi>log</mi><mn>2</mn></msup><mo>(</mo>" +
            "<mi>x</mi><mo>)</mo></mrow></math>"), "(log(x))^(2)");
        this.Eq(Mathml.source(
            "<math><mrow><msup><mi>sin</mi><mrow><mo>−</mo><mn>1</mn></mrow>" +
            "</msup><mo>&ApplyFunction;</mo><mo>(</mo><mi>x</mi><mo>)</mo>" +
            "</mrow></math>"), "asin(x)");
        this.Eq(Mathml.source(
            "<math><mrow><msup><mi>tan</mi><mn>-1</mn></msup>" +
            "<mo>&ApplyFunction;</mo><mi>x</mi></mrow></math>"), "atan(x)");
        this.Eq(Mathml.source(
            "<math><mrow><msup><mi>sin</mi><mn>2</mn></msup>" +
            "<mo>&ApplyFunction;</mo><mi>x</mi></mrow></math>"),
            "(sin(x))^(2)");
        this.Eq(Mathml.source(
            "<math><mrow><mi>sin</mi><mo>&ApplyFunction;</mo><mi>x</mi>" +
            "</mrow></math>"), "sin(x)");
        this.Eq(Mathml.source(
            "<math><mrow><mi>y</mi><mo>=</mo><mi>sin</mi>" +
            "<mo>&ApplyFunction;</mo><mi>x</mi><mo>+</mo><mn>1</mn>" +
            "</mrow></math>"), "y = sin(x) + 1");
        this.Eq(Mathml.source(
            "<math><mrow><mi>sin</mi><mo>&ApplyFunction;</mo><msup>" +
            "<mi>x</mi><mn>2</mn></msup></mrow></math>"), "sin((x)^(2))");
        this.Eq(Mathml.source(
            "<math><mrow><msup><mi>f</mi><mo>′</mo></msup><mo>(</mo>" +
            "<mi>x</mi><mo>)</mo></mrow></math>"), "diff(f(x), x)");
        this.Eq(Mathml.source(
            "<math><mrow><msup><mi>f</mi><mo>″</mo></msup>" +
            "<mo>&ApplyFunction;</mo><mi>x</mi></mrow></math>"),
            "diff(f(x), x, 2)");
        this.Eq(Mathml.source(
            "<math><mrow><mi>a</mi><mo>&leq;</mo><mi>b</mi><mo>&geq;</mo>" +
            "<mi>c</mi></mrow></math>"), "a <= b >= c");
        /* identity/congruence has no linear form here: not silently = */
        const equiv = this.Throws(() => Mathml.source(
            "<math><mrow><mi>x</mi><mo>&equiv;</mo><mn>1</mn></mrow></math>"));
        this.Check(String(equiv).indexOf("≡") >= 0 && String(equiv).indexOf("=") < 0,
                   String(equiv));
        this.Eq(Mathml.source(
            "<math><mrow><mn>2</mn><mo>∙</mo><mi>x</mi></mrow></math>"),
            "2 * x");
        const plusMinus = this.Throws(() => Mathml.source(
            "<math><mrow><mi>x</mi><mo>&plusmn;</mo><mn>1</mn></mrow></math>"));
        this.Check(String(plusMinus).indexOf("±") >= 0 &&
                   String(plusMinus).indexOf("linear form") >= 0, String(plusMinus));
        const aligned = Mathml.source(
            "<math><mrow><mtable displaystyle=\"true\" columnalign=\"right left\" " +
            "columnspacing=\"0em\"><mtr><mtd><mi>x</mi></mtd><mtd><mo>=</mo>" +
            "<mn>1</mn></mtd></mtr><mtr><mtd></mtd><mtd><mo>=</mo><mn>2</mn>" +
            "</mtd></mtr></mtable></mrow></math>");
        this.Eq(aligned, "align([x, 1; , 2])");
        this.Check(MathAst.parse(aligned) !== null, "the aligned table parses");
        this.Eq(Mathml.source(
            "<math><mrow><munder><mo>lim</mo><mrow><mi>x</mi><mo>→</mo>" +
            "<msup><mn>0</mn><mo>+</mo></msup></mrow></munder><mfrac><mn>1</mn>" +
            "<mi>x</mi></mfrac></mrow></math>"), "limit((1)/(x), x, 0, 1)");
        this.Eq(Mathml.source(
            "<math><mrow><munder><mo>lim</mo><mrow><mi>x</mi><mo>→</mo>" +
            "<msup><mn>0</mn><mo>−</mo></msup></mrow></munder><mfrac><mn>1</mn>" +
            "<mi>x</mi></mfrac></mrow></math>"), "limit((1)/(x), x, 0, -1)");
        this.Eq(Mathml.source(
            "<math><mover><mi>x</mi><mn>2</mn></mover></math>"), "(x)^(2)");
        this.Eq(Mathml.source(
            "<math><mover><mi>x</mi><mo>¯</mo></mover></math>"), "x",
            "a bar accent stays decoration");
        this.Check(Mathml.math("binomial(5, 2)").indexOf(
                   "<mfrac linethickness=\"0\">") > 0,
                   Mathml.math("binomial(5, 2)"));
        this.Eq(Mathml.source(Mathml.math("binomial(5, 2)")),
                "binomial(5, 2)");
        this.Eq(Mathml.source(
            "<math><mfenced><mfrac linethickness=\"0\"><mi>n</mi><mi>k</mi>" +
            "</mfrac></mfenced></math>"), "binomial(n, k)");
        this.Eq(Mathml.source(
            "<math><m:msubsup><m:mi>T</m:mi><m:mi>i</m:mi><m:mi>j</m:mi>" +
            "</m:msubsup></math>"), "T_i^j");
        this.Eq(Mathml.source(
            "<math><munderover><mi>f</mi><mn>0</mn><mn>1</mn></munderover></math>"),
            "f_0^1");
        this.Eq(Mathml.source(
            "<math><mmultiscripts><mi>x</mi><mn>1</mn><mn>2</mn><none/>" +
            "<mn>3</mn></mmultiscripts></math>"), "x_1^2^3");
        this.Check(this.Throws(() => Mathml.source(
            "<math><mmultiscripts><mi>x</mi><none/><none/>" +
            "<mprescripts/><mn>2</mn><mn>1</mn></mmultiscripts></math>"))
            .message.indexOf("prescripts") >= 0, "prescripts are refused");
        this.Eq(Mathml.source(
            "<math><menclose notation=\"radical\"><mi>x</mi></menclose></math>"),
            "sqrt(x)");
        this.Eq(Mathml.source(
            "<math><mpadded width=\"+1em\"><mn>7</mn></mpadded></math>"), "7");
        /* named MathML entities and the invisible application/operators */
        this.Eq(Mathml.source(
            "<math><mi>sin</mi><mo>&ApplyFunction;</mo><mo>(</mo><mi>x</mi>" +
            "<mo>)</mo></math>"), "sin(x)");
        this.Eq(Mathml.source(
            "<math><mn>2</mn><mo>&InvisibleTimes;</mo><mi>&pi;</mi></math>"),
            "2 * π");
        this.Eq(Mathml.source(
            "<math><mi>&alpha;</mi><mo>&ne;</mo><mn>0</mn></math>"),
            "α != 0");
        this.Eq(Mathml.source(
            "<math><mrow><mi>&#x1D465;</mi><mo>+</mo><mn>&#x1D7CF;</mn>" +
            "</mrow></math>"), "x + 1");
        this.Eq(Mathml.source(
            "<math><mrow><mi>&#x1D6FC;</mi><mo>=</mo><mi>&#x1D6FD;</mi>" +
            "</mrow></math>"), "α = β");
        this.Eq(Mathml.source(
            "<math><mrow><mi>&#x210E;</mi><mo>(</mo><mi>x</mi><mo>)</mo>" +
            "</mrow></math>"), "h(x)");
        this.Eq(Mathml.source(
            "<math><mi>&DifferentialD;</mi><mi>x</mi></math>"), "d x");
        this.Eq(Mathml.source(
            "<math><mi>&ExponentialE;</mi><mo>&InvisiblePlus;</mo>" +
            "<mn>1</mn></math>"), "e + 1");
        this.Check(Mathml.parseSource(
            "<math><mi>sin</mi><mo>&ApplyFunction;</mo><mo>(</mo>" +
            "<mi>&alpha;</mi><mo>)</mo></math>") !== null,
            "named entities import as a parsable formula");
        /* floor, ceiling and norm fences from LaTeX-like MathML */
        this.Eq(Mathml.source(
            "<math><mrow><mo>&lfloor;</mo><mfrac><mi>x</mi><mn>2</mn></mfrac>" +
            "<mo>&rfloor;</mo></mrow></math>"), "floor((x)/(2))");
        this.Eq(Mathml.source(
            "<math><mrow><mo>&lceil;</mo><mi>x</mi><mo>&rceil;</mo></mrow></math>"),
            "ceil(x)");
        this.Eq(Mathml.source(
            "<math><mrow><mo>&Vert;</mo><mi>v</mi><mo>&Vert;</mo></mrow></math>"),
            "norm(v)");
        this.Check(Mathml.parseSource(
            "<math><mrow><mo>&lceil;</mo><mi>x</mi><mo>&rceil;</mo></mrow></math>") !== null,
            "the ceiling fence parses");
        /* vertical bars around a matrix are a determinant, not abs(matrix) */
        const determinant = Mathml.source(
            "<math><mrow><mo>|</mo><mtable><mtr><mtd><mn>1</mn></mtd>" +
            "<mtd><mn>2</mn></mtd></mtr><mtr><mtd><mn>3</mn></mtd>" +
            "<mtd><mn>4</mn></mtd></mtr></mtable><mo>|</mo></mrow></math>");
        this.Eq(determinant, "det([1, 2; 3, 4])");
        const detDoc = this.doc();
        this.math(detDoc, determinant + " =");
        this.engine.evaluateDocument(detDoc);
        this.Eq(detDoc.regions[0].result, "−2");
        this.Eq(Mathml.source(
            "<math><mfenced open=\"|\" close=\"|\"><mtable><mtr><mtd><mn>1</mn>" +
            "</mtd><mtd><mn>2</mn></mtd></mtr><mtr><mtd><mn>3</mn></mtd>" +
            "<mtd><mn>4</mn></mtd></mtr></mtable></mfenced></math>"),
            "det([1, 2; 3, 4])");
        this.Eq(Mathml.source(
            "<math><mfenced open=\"⌊\" close=\"⌋\"><mi>x</mi></mfenced></math>"),
            "floor(x)");
        this.Eq(Mathml.source(
            "<math><mfenced open=\"|\" close=\"|\"><mi>x</mi></mfenced></math>"),
            "abs(x)");
        this.Eq(Mathml.source(
            "<math><mrow><mo>&lang;</mo><mi>x</mi><mo>&rang;</mo></mrow></math>"),
            "(x)");
        this.Eq(Mathml.source(
            "<math><mfenced open=\"⟨\" close=\"⟩\"><mi>x</mi></mfenced></math>"),
            "(x)");
        this.Eq(Mathml.source(
            "<math><mrow><mo>&mid;</mo><mtable><mtr><mtd><mn>1</mn></mtd>" +
            "<mtd><mn>2</mn></mtd></mtr><mtr><mtd><mn>3</mn></mtd>" +
            "<mtd><mn>4</mn></mtd></mtr></mtable><mo>&mid;</mo></mrow></math>"),
            "det([1, 2; 3, 4])");
        /* the division sign is the paper's slash, and InvisibleComma drops */
        this.Eq(Mathml.source(
            "<math><mfrac><mrow><mi>a</mi><mo>&divide;</mo><mi>b</mi></mrow>" +
            "<mn>2</mn></mfrac></math>"), "(a / b)/(2)");
        this.Check(Mathml.parseSource(
            "<math><mrow><mi>a</mi><mo>&divide;</mo><mi>b</mi></mrow></math>") !== null,
            "the division sign imports as a parsable formula");
        this.Eq(Mathml.source(
            "<math><mrow><msub><mi>x</mi><mn>1</mn></msub>" +
            "<mo>&InvisibleComma;</mo><msub><mi>x</mi><mn>2</mn></msub>" +
            "</mrow></math>"), "x_1 x_2");
        /* limits under/over vs sub/superscripts both import as sums and
         * integrals with the paper's argument orders */
        this.Eq(Mathml.source(
            "<math><mrow><msubsup><mo>∑</mo><mrow><mi>i</mi><mo>=</mo><mn>1</mn>" +
            "</mrow><mi>n</mi></msubsup><mi>i</mi></mrow></math>"),
            "sum(i, 1, n, i)");
        this.Eq(Mathml.source(
            "<math><mrow><munderover><mo>∫</mo><mn>0</mn><mn>1</mn>" +
            "</munderover><msup><mi>x</mi><mn>2</mn></msup><mo>d</mo><mi>x</mi>" +
            "</mrow></math>"), "integrate((x)^(2), 0, 1, x)");
        this.Check(Mathml.parseSource(
            "<math><mrow><munderover><mo>∫</mo><mn>0</mn><mn>1</mn>" +
            "</munderover><mi>x</mi><mo>d</mo><mi>x</mi></mrow></math>") !== null,
            "the displayed integral parses");
        /* derivatives in the fraction-of-differentials form */
        this.Eq(Mathml.source(
            "<math><mfrac><mrow><mi>d</mi><mi>f</mi></mrow>" +
            "<mrow><mi>d</mi><mi>x</mi></mrow></mfrac></math>"), "diff(f, x)");
        this.Eq(Mathml.source(
            "<math><mrow><mfrac><mrow><mi>d</mi><mi>y</mi></mrow>" +
            "<mrow><mi>d</mi><mi>x</mi></mrow></mfrac><mo>=</mo>" +
            "<mn>2</mn><mi>x</mi></mrow></math>"), "diff(y, x) = 2 x");
        const externalIntegral = Mathml.source(
            "<math><mrow><mn>1</mn><mo>+</mo><msubsup><mo>∫</mo><mn>0</mn>" +
            "<mn>1</mn></msubsup><mi>x</mi><mo>d</mo><mi>x</mi><mo>+</mo>" +
            "<mn>2</mn></mrow></math>");
        this.Eq(externalIntegral, "1 + integrate(x, 0, 1, x) + 2");
        this.Check(MathAst.parse(externalIntegral) !== null,
                   "the surrounding equation's terms survive");
        this.Eq(Mathml.source(
            "<math><mfrac><mrow><msup><mi>d</mi><mn>2</mn></msup><mi>f</mi>" +
            "</mrow><mrow><mi>d</mi><msup><mi>x</mi><mn>2</mn></msup></mrow>" +
            "</mfrac></math>"), "diff(f, x, 2)");
        this.Eq(Mathml.source(
            "<math><mfrac><mrow><mo>∂</mo><mi>f</mi></mrow>" +
            "<mrow><mo>∂</mo><mi>x</mi></mrow></mfrac></math>"), "diff(f, x)");
        this.Eq(Mathml.source(Mathml.math("diff(x^3, x, 2)")),
                "diff((x)^(3), x, 2)");
        /* cases: an empty / otherwise condition is the final else row, and
         * the browser's si or TeX's if label is not part of the condition */
        this.Eq(Mathml.source(
            "<math><mrow><mo>{</mo><mtable><mtr><mtd><mi>x</mi></mtd>" +
            "<mtd><mi>x</mi><mo>&gt;</mo><mn>0</mn></mtd></mtr>" +
            "<mtr><mtd><mn>0</mn></mtd><mtd></mtd></mtr></mtable></mrow></math>"),
            "cases([x, x > 0; 0])");
        this.Eq(Mathml.source(
            "<math><mrow><mo>{</mo><mtable><mtr><mtd><mi>x</mi></mtd>" +
            "<mtd><mtext>if </mtext><mi>x</mi><mo>&gt;</mo><mn>0</mn></mtd>" +
            "</mtr><mtr><mtd><mn>0</mn></mtd><mtd><mtext>otherwise</mtext>" +
            "</mtd></mtr></mtable></mrow></math>"), "cases([x, x > 0; 0])");
        this.Eq(Mathml.source(
            "<math><mfenced open=\"{\" close=\"}\"><mtable><mtr><mtd>" +
            "<mn>1</mn></mtd><mtd><mtext>si </mtext><mi>x</mi><mo>&gt;</mo>" +
            "<mn>0</mn></mtd></mtr></mtable></mfenced></math>"),
            "cases([1, x > 0])");
        this.Eq(Mathml.source(
            "<math><mtext><![CDATA[sin]]></mtext><mo>(</mo><mi>x</mi><mo>)</mo></math>"),
            "sin(x)");
        this.Eq(Mathml.source(
            "<math><m:r><m:t>2</m:t></m:r><m:r><m:t>+</m:t></m:r>" +
            "<m:r><m:t>x</m:t></m:r></math>"), "2 + x");
        this.Eq(Mathml.source("<m:math><m:mn>1</m:mn></m:math>"), "1");
        const invalid = this.Throws(
            () => Mathml.source("<div>no math</div>"));
        this.Check(String(invalid).indexOf("no <math>") >= 0,
                   String(invalid));

        const document = this.doc();
        document.title = "MathML paper";
        document.regions.push({ type: "text", source: "MathML paper",
                                style: "title" });
        document.regions.push({ type: "text", source: "A formula." });
        document.regions.push({
            type: "text", rich: true,
            source: "**bold** and *italic* and __under__ and ~~gone~~ " +
                    "[color=#ff0000]red[/color] [bg=#ffff00]mark[/bg] " +
                    "^2^ ~i~ and [a link](https://example.com)\n1. one\n2. two"
        });
        this.math(document, "1/2 + sqrt(x)");
        document.regions.push({ type: "table", header: true, rows: [["x", "y"], ["1", "2"], ["2", "4"]] });
        this.engine.evaluateDocument(document);
        const imported = this.doc();
        this.math(imported, Mathml.source(Mathml.math("1/2 + 1/3")));
        this.engine.evaluateDocument(imported);
        this.Eq(imported.regions[0].error, "");
        this.Check(imported.regions[0].result.indexOf("0.8333") === 0,
                   imported.regions[0].result);

        const html = Mathml.document(document);
        this.Check(html.indexOf("<!DOCTYPE html>") === 0, html.slice(0, 30));
        this.Check(html.indexOf("<title>MathML paper</title>") > 0,
                   "the title is escaped");
        this.Check(html.indexOf("<mfrac>") > 0, "the formula is MathML");
        this.Check(html.indexOf("A formula.") > 0, "the prose is there");
        this.Check(html.indexOf("<strong>bold</strong>") > 0,
                   "rich bold is HTML");
        this.Check(html.indexOf("<em>italic</em>") > 0,
                   "rich italic is HTML");
        this.Check(html.indexOf("<u>under</u>") > 0,
                   "rich underline is HTML");
        this.Check(html.indexOf("<s>gone</s>") > 0,
                   "rich strike is HTML");
        this.Check(html.indexOf("<span style=\"color:#ff0000;\">red</span>") > 0,
                   "a text colour is HTML");
        this.Check(html.indexOf("<span style=\"background:#ffff00;\">mark</span>") > 0,
                   "a highlight is HTML");
        this.Check(html.indexOf("<sup>2</sup>") > 0,
                   "a superscript is HTML");
        this.Check(html.indexOf("<sub>i</sub>") > 0,
                   "a subscript is HTML");
        this.Check(html.indexOf("1. one<br>2. two") > 0,
                   "a numbered list is HTML");
        this.Check(html.indexOf("<a href=\"https://example.com\">a link</a>") > 0,
                   "a link is HTML");
        this.Check(html.indexOf("<section class=\"region\">MathML paper") < 0,
                   "the title is not body prose");
        this.Check(html.indexOf("<table") > 0, "the table is there");
        this.Check(html.indexOf("</html>") > 0, "the document ends");

        const path = Path.Join(Application.CacheDirectory,
                               "math-mathml-test.html");
        File.Save(path, html);
        this.Check(File.Info(path).Size > 0, "the MathML HTML was written");
        File.Delete(path);
    }

    /* A value is 0 against the scale it is read against: the tiny matrix
     * keeps its entries, determinant, inverse and spectrum, while the same
     * 1e-13 against a unit-scale answer is noise. */
    testScaleAwareFormat() {
        this.Eq(SolveBlock.formatSolveValue(1e-13), "0",
                "without a scale the old floor stays");
        this.Eq(SolveBlock.formatSolveValue(1e-13, 1e-13), "1e-13");
        this.Eq(SolveBlock.formatSolveValue(1e-15, 1e-13), "1e-15");
        this.Eq(SolveBlock.formatSolveValue(1e-15, 1), "0");
    }

    /* Every file under templates/ is a paper that opens and evaluates
     * without an error; it is a starting point, not an example. */
    testTemplates() {
        const dir = Path.Join(Application.Directory, "..", "templates");
        let names = [];
        try {
            names = Directory.List(dir, "*.mpaper");
        } catch (error) {
            names = [];
        }
        this.Check(names.length >= 4, "templates: " + names.length);
        for (const name of names) {
            const path = Path.Join(dir, Path.Name(name));
            const document = Document.parse(File.Load(path));
            this.Eq(document.dropped.length, 0,
                    Path.Name(path) + " is a paper");
            this.engine.evaluateDocument(document);
            for (const region of document.regions) {
                const source = String(region.source || region.expression || "");
                if (!Symbolic.Available &&
                    (source.indexOf("dirderiv(") >= 0 ||
                     source.indexOf("tangentplane(") >= 0))
                    continue;   /* the student calculus needs GiAC */
                this.Eq(region.error || "", "",
                        Path.Name(path) + ": " +
                        (region.source || region.expression || region.type));
            }
        }
    }

    /* Every shipped example is healthy: it parses whole, its formulas,
     * solves, ODEs, 2D plots and charts have no error, every internal and
     * cross-paper link resolves, and its PDF has pages and content.  3D
     * scenes are left out here because each example's own test draws them. */
    testExamplesHealth() {
        const dir = Path.Join(Application.Directory, "..", "examples");
        let names = [];
        try {
            names = Directory.List(dir, "*.mpaper");
        } catch (error) {
            names = [];
        }
        names = names.map((name) => Path.Name(name)).sort();
        this.Check(names.length >= 15, "examples: " + names.length);
        const paperDocuments = new Map();
        const paperDocument = (relative) => {
            if (paperDocuments.has(relative))
                return paperDocuments.get(relative);
            let document = null;
            const path = Path.Join(dir, relative);
            if (File.Exists(path)) try {
                document = Document.parse(File.Load(path));
            } catch (error) {
                document = null;
            }
            paperDocuments.set(relative, document);
            return document;
        };
        for (const name of names) {
            const path = Path.Join(dir, name);
            const document = Document.parse(File.Load(path));
            this.Eq(document.dropped.length, 0, name + " is a complete paper");
            const engine = new Engine();
            engine.evaluateDocument(document, { scenes: false });
            for (const region of document.regions) {
                this.Eq(region.error || "", "",
                        name + ": " + (region.source || region.expression ||
                                       region.type));
                if (region.type === "math" &&
                    new Regex(/=\s*$/).IsMatch(String(region.source || "")))
                    this.Check(String(region.result || "").trim() !== "",
                               name + " shows a result for " + region.source);
            }
            const links = Document.linkProblems(document, {
                paperExists: (relative) => File.Exists(Path.Join(dir, relative)),
                paperDocument: paperDocument
            });
            links.forEach((message, index) =>
                this.Check(false, name + " region " + (index + 1) + ": " + message));
            for (const plot of document.regions.filter((region) => region.type === "plot")) {
                this.Eq(Plot.chartProblem(plot.curves), "", name + " chart problem");
                if (plot.curves.every((curve) => curve.kind === "bar" || curve.kind === "pie"))
                    continue;
                const layout = Plane.layout(480, 300, engine, plot.curves,
                                            plot.xmin, plot.xmax, "x", "y",
                                            Plot.regionOptions(plot));
                this.Check(!!layout, name + " plot layout");
                if (layout)
                    this.Eq(layout.errors.join("; "), "", name + " plot");
            }
            const pdf = Path.Join(Application.CacheDirectory,
                                  "math-example-health-" + names.indexOf(name) + ".pdf");
            const pages = Pdf.write(pdf, document, engine);
            this.Check(pages >= 1, name + " exports a page");
            this.Check(File.Info(pdf).Size > 500, name + " PDF has content");
            File.Delete(pdf);
        }
    }

    /* A group is saved with the region but is not part of either key;
     * bringing regions to the front or back moves them in the document. */
    testGroupsAndStacking() {
        const document = this.doc();
        for (const source of ["a", "b", "c", "d"])
            document.regions.push({ type: "text", source: source,
                                    x: 10, y: 10, width: 50, height: 20,
                                    page: 1 });
        document.regions[1].group = "g1";
        document.regions[3].group = "g1";
        this.Eq(Document.regionData(document.regions[1]).group, "g1");
        this.Eq(Document.regionKey(document.regions[1]),
                Document.regionKey({ ...document.regions[1], group: "" }),
                "a group is not part of the cache key");
        this.Eq(Document.resultKey(document.regions[1]),
                Document.resultKey({ ...document.regions[1], group: "" }),
                "a group is not part of the result key");
        this.Eq(Document.groupValue(3), "");
        this.Eq(Document.groupValue("x".repeat(65)), "");

        const parsed = Document.parse(document.toJSON());
        this.Eq(parsed.regions[1].group, "g1");
        this.Eq(parsed.regions[3].group, "g1");

        this.Eq(Document.reorderRegions(document, [0, 2], true).join(","),
                "2,3");
        this.Eq(document.regions.map((r) => r.source).join(""), "bdac");
        this.Eq(Document.reorderRegions(document, [2, 3], false).join(","),
                "0,1");
        this.Eq(document.regions.map((r) => r.source).join(""), "acbd");
    }

    /* A multi-selection aligns every horizontal and vertical edge or
     * center to its primary region, and distributes its gaps per page
     * without moving the first or the last on each page. */
    testAlignAndDistribute() {
        const document = this.doc();
        document.regions.push({ type: "text", source: "a", page: 1,
                                x: 100, y: 100, width: 100, height: 40 });
        document.regions.push({ type: "text", source: "b", page: 1,
                                x: 200, y: 200, width: 60, height: 20 });
        document.regions.push({ type: "text", source: "c", page: 1,
                                x: 400, y: 300, width: 40, height: 30 });
        const place = () => {
            document.regions[0].x = 100;
            document.regions[0].y = 100;
            document.regions[1].x = 200;
            document.regions[1].y = 200;
            document.regions[2].x = 400;
            document.regions[2].y = 300;
        };
        this.Eq(Document.alignSelected(document, [0, 1, 2], 0, "left"), 2);
        this.Eq(document.regions[1].x, 100);
        this.Eq(document.regions[2].x, 100);
        this.Eq(Document.alignSelected(document, [0, 1, 2], 0, "left"), 0,
                "already aligned regions are not moved or counted");

        place();
        this.Eq(Document.alignSelected(document, [0, 1, 2], 0, "hcenter"), 2);
        this.Eq(document.regions[1].x, 120);
        this.Eq(document.regions[2].x, 130);

        place();
        this.Eq(Document.alignSelected(document, [0, 1, 2], 0, "right"), 2);
        this.Eq(document.regions[1].x, 140);
        this.Eq(document.regions[2].x, 160);

        place();
        this.Eq(Document.alignSelected(document, [0, 1, 2], 0, "top"), 2);
        this.Eq(document.regions[1].y, 100);
        this.Eq(document.regions[2].y, 100);

        place();
        this.Eq(Document.alignSelected(document, [0, 1, 2], 0, "vcenter"), 2);
        this.Eq(document.regions[1].y, 110);
        this.Eq(document.regions[2].y, 105);

        place();
        this.Eq(Document.alignSelected(document, [0, 1, 2], 0, "bottom"), 2);
        this.Eq(document.regions[1].y, 120);
        this.Eq(document.regions[2].y, 110);

        document.regions[0].x = 10;
        document.regions[1].x = 30;
        document.regions[2].x = 200;
        document.regions[0].width = 50;
        document.regions[1].width = 60;
        document.regions[2].width = 40;
        this.Eq(Document.distributeSelected(document, [0, 1, 2], "x"), 1);
        /* span 230, widths 50 + 60 + 40, so the gap is 40 and the middle
         * starts at 10 + 50 + 40. */
        this.Eq(document.regions[0].x, 10);
        this.Eq(document.regions[1].x, 100);
        this.Eq(document.regions[2].x, 200);

        document.regions[0].y = 10;
        document.regions[1].y = 30;
        document.regions[2].y = 80;
        document.regions[0].height = 20;
        document.regions[1].height = 20;
        document.regions[2].height = 20;
        this.Eq(Document.distributeSelected(document, [0, 1, 2], "y"), 1);
        this.Eq(document.regions[1].y, 45);

        /* Pages distribute on their own: three per page, each first and
         * last fixed; a page with two stays untouched. */
        const multi = this.doc();
        const add = (page, x, width) =>
            multi.regions.push({ type: "text", source: "x", page: page,
                                 x: x, y: 100, width: width, height: 20 });
        add(1, 10, 50);
        add(1, 30, 60);
        add(1, 200, 40);
        add(2, 10, 50);
        add(2, 30, 60);
        add(2, 200, 40);
        add(3, 10, 50);
        add(3, 30, 60);
        this.Eq(Document.distributeSelected(multi, [0, 1, 2, 3, 4, 5, 6, 7],
                                            "x"), 2);
        this.Eq(multi.regions[1].x, 100);
        this.Eq(multi.regions[4].x, 100);
        this.Eq(multi.regions[7].x, 30);
    }

    /* A region frame: optional fill and per-side width and colour, saved
     * and cloned for every kind, not part of either cache key, drawn on
     * the page around its shown box (a title's column or a formula's ink). */
    testRegionFrame() {
        const normalized = Document.frameValue({
            fill: "rgb(255, 242, 204)",
            top: { width: 3, color: "rgb(28, 113, 216)" },
            bottom: { width: 0, color: "#000000" },
            left: { width: 99, color: "#abc" },
            right: { width: 0.1, color: "not-a-color" }
        });
        this.Eq(normalized.fill, "#fff2cc", "fill is #rrggbb");
        this.Check(normalized.top.width === 3 &&
                   normalized.top.color === "#1c71d8", "top side");
        this.Check(normalized.bottom === undefined, "zero width drops a side");
        this.Check(normalized.left.width === 12 &&
                   normalized.left.color === "#aabbcc", "width clamps");
        this.Check(normalized.right.width === 0.25 &&
                   normalized.right.color === "#000000",
                   "minimum width and default colour");
        this.Check(Document.frameValue({ top: { width: 0 } }) === null,
                   "an empty frame is absent");
        this.Check(Document.frameValue({ fill: "" }) === null,
                   "no fill is absent");

        const document = this.doc();
        const title = {
            type: "text", source: "Highlighted title", style: "title",
            page: 1, x: 40, y: 80, width: 300, height: 25,
            frame: {
                fill: "rgb(255, 242, 204)",
                top: { width: 3, color: "rgb(28, 113, 216)" },
                bottom: { width: 1.5, color: "#e01b24" },
                left: { width: 0.5, color: "#000" },
                right: { width: 2, color: "#0f0" }
            }
        };
        document.regions.push(title);
        const parsed = Document.parse(document.toJSON());
        this.Check(parsed.regions[0].frame &&
                   parsed.regions[0].frame.top.width === 3 &&
                   parsed.regions[0].frame.fill === "#fff2cc",
                   "the frame is saved and parsed");
        this.Eq(Document.regionKey(parsed.regions[0]),
                Document.regionKey({ ...parsed.regions[0], frame: undefined }),
                "a frame is not part of the input key");
        this.Eq(Document.resultKey(parsed.regions[0]),
                Document.resultKey({ ...parsed.regions[0], frame: undefined }),
                "a frame does not invalidate a result");
        const cloned = Document.cloneRegion(parsed.regions[0]);
        this.Check(cloned.frame && cloned.frame.right.width === 2,
                   "a cloned region keeps its frame");

        const calls = [];
        let color = "", lineWidth = 1;
        const painter = {
            set Color(value) { color = String(value); calls.push("color " + color); },
            get Color() { return color; },
            set LineWidth(value) { lineWidth = value; calls.push("width " + value); },
            get LineWidth() { return lineWidth; },
            set LineDash(value) { calls.push("dash " + JSON.stringify(value)); },
            get LineDash() { return []; },
            set Font(value) { calls.push("font " + value); },
            get Font() { return "Cantarell 11"; },
            set Antialias(value) { },
            get Antialias() { return true; },
            Push() { calls.push("push"); }, Pop() { calls.push("pop"); },
            Rectangle(x, y, w, h) {
                calls.push("rect " + [x, y, w, h].map(
                    (v) => Math.round(v * 100) / 100).join(" "));
            },
            Fill() { calls.push("fill"); },
            Stroke() { calls.push("stroke"); },
            MoveTo(x, y) { calls.push("move " + x + " " + y); },
            LineTo(x, y) { calls.push("line " + x + " " + y); },
            Text(text) { calls.push("text " + text); }
        };
        Pdf.draw(painter, parsed.regions[0], 80, 300, this.engine, 40,
                 parsed.mathStyles, parsed.textStyles);
        const fillAt = calls.indexOf("fill");
        const textAt = calls.findIndex((call) => call === "text Highlighted title");
        const firstStroke = calls.indexOf("stroke");
        this.Check(fillAt >= 0 && textAt > fillAt && firstStroke > textAt,
                   "the fill is behind the text and the border in front");
        this.Check(calls.indexOf("rect 40 80 300 25") === fillAt - 1,
                   "the fill covers the region box: " + calls.join(" | "));
        for (const expected of [
            "color #1c71d8", "width 3", "move 40 80", "line 340 80",
            "color #e01b24", "width 1.5", "move 40 105", "line 340 105",
            "color #000000", "width 0.5", "move 40 80", "line 40 105",
            "color #00ff00", "width 2", "move 340 80", "line 340 105"
        ])
            this.Check(calls.indexOf(expected) >= 0,
                       "the frame draws " + expected + ": " + calls.join(" | "));

        const math = { type: "math", source: "x =", result: "1",
                       page: 1, x: 48, y: 40, width: 400, height: 22,
                       frame: { top: { width: 1, color: "#000000" } } };
        const box = Pdf.frameBox(math, 400, parsed.mathStyles,
                                 parsed.textStyles, null);
        this.Check(box.width >= 60 && box.width < 400 && box.height >= 12,
                   "a formula's frame follows its ink, not the column: " +
                   JSON.stringify(box));

        const path = Path.Join(Application.CacheDirectory,
                               "math-frame-test.pdf");
        const pages = Pdf.write(path, parsed, this.engine);
        this.Check(pages >= 1, "the framed PDF has a page");
        this.Check(File.Info(path).Size > 0, "the framed PDF was written");
        File.Delete(path);
    }

    /* Reusable region styles: built-in title/note/code presets, custom
     * styles persisted with the paper, padded frame geometry, and matching
     * a region to the style it wears. */
    testRegionStyles() {
        const padded = Document.frameValue({
            fill: "#ffffff", padding: 99, top: { width: 1, color: "#000" }
        });
        this.Eq(padded.padding, 24, "padding clamps to 24 points");
        this.Check(Document.frameValue({ padding: 8 }) === null,
                   "padding alone is not a frame");
        this.Check(Document.frameValue({
            fill: "#fff", padding: 4, top: { width: 1, color: "#000" }
        }).padding === 4, "padding is kept with the frame");

        const document = this.doc();
        const names = Document.regionStyleNames(document);
        for (const name of ["Title highlight", "Note highlight", "Code block"])
            this.Check(names.indexOf(name) >= 0, "built-in style " + name);
        const title = Document.regionStyleSpec(document, "Title highlight");
        this.Check(title.frame.fill === "#fff2cc" &&
                   title.frame.padding === 4 &&
                   title.frame.top.width === 2 &&
                   title.frame.top.color === "#1c71d8" &&
                   title.textStyle === undefined &&
                   title.align === undefined,
                   JSON.stringify(title));
        const titleOut = Document.frameOutsets({ frame: title.frame });
        this.Check(titleOut.top === 5 && titleOut.right === 5 &&
                   titleOut.bottom === 5 && titleOut.left === 5,
                   "a framed region's outer edge includes padding and half its line: " +
                   JSON.stringify(titleOut));
        const noteOut = Document.frameOutsets({
            frame: Document.defaultRegionStyles()["Note highlight"].frame
        });
        this.Check(noteOut.left === 7.5 && noteOut.top === 6 &&
                   noteOut.right === 6 && noteOut.bottom === 6,
                   "only the side with a border adds half its width: " +
                   JSON.stringify(noteOut));
        const bareOut = Document.frameOutsets({});
        this.Check(bareOut.top === 0 && bareOut.right === 0 &&
                   bareOut.bottom === 0 && bareOut.left === 0,
                   "a region without a frame has no outsets");
        this.Eq(Document.customRegionStyleName("Title highlight"), "",
                "built-in style names are reserved");
        this.Eq(Document.customRegionStyleName("  My style  "), "My style",
                "custom style name trims");

        document.regionStyles = {
            "My style": {
                frame: { fill: "rgb(255, 0, 0)", padding: 6,
                         top: { width: 4, color: "#00f" } },
                textStyle: "heading", align: "center"
            },
            "": { frame: { fill: "#fff" } },
            "Bad": { frame: { top: { width: 0 } } }
        };
        const parsed = Document.parse(document.toJSON());
        this.Check(!!parsed.regionStyles["My style"] &&
                   parsed.regionStyles["My style"].frame.fill === "#ff0000" &&
                   parsed.regionStyles["My style"].frame.top.width === 4 &&
                   parsed.regionStyles["My style"].textStyle === undefined &&
                   parsed.regionStyles["My style"].align === undefined,
                   JSON.stringify(parsed.regionStyles));
        this.Check(parsed.regionStyles[""] === undefined &&
                   parsed.regionStyles.Bad === undefined,
                   "invalid custom styles are dropped");
        this.Check(Document.regionStyleNames(parsed).indexOf("My style") >= 0,
                   "the custom style is listed");

        const region = { type: "text", source: "Title", style: "title",
                         align: "left", width: 300, height: 25,
                         frame: title.frame };
        this.Eq(Document.regionStyleForRegion(parsed, region),
                "Title highlight", "a region matches the frame alone");
        region.style = "body";
        region.align = "center";
        this.Eq(Document.regionStyleForRegion(parsed, region),
                "Title highlight",
                "text style and alignment do not affect the frame match");
        region.frame = undefined;
        this.Eq(Document.regionStyleForRegion(parsed, region), "",
                "a region without a frame matches no frame style");
        region.frame = title.frame;
        const rect = Pdf.frameRect(region, 40, 80, 300, parsed.mathStyles,
                                   parsed.textStyles, null,
                                   { fill: "#ffffff", padding: 6 });
        this.Check(rect.x === 34 && rect.y === 74 &&
                   rect.width === 312 && rect.height === 37,
                   JSON.stringify(rect));
    }

    /* Convert to replaces an earlier target, keeps a trailing `=`, and
     * reads the quantity of a result's unit from the catalog. */
    testConvertSource() {
        this.Eq(Engine.convertSource("2 m", "ft"), "2 m to ft");
        this.Eq(Engine.convertSource("2 m =", "ft"), "2 m to ft =");
        this.Eq(Engine.convertSource("2 m to yd", "ft"), "2 m to ft");
        this.Eq(Engine.convertSource("mass := 2 kg", "lb"),
                "mass := 2 kg to lb");
        this.Eq(Engine.convertSource("", "ft"), "");

        this.Eq(Engine.resultQuantity("6 N"), "Force");
        this.Eq(Engine.resultQuantity("2 m/s"), "Speed");
        this.Eq(Engine.resultQuantity("1.5e-13 kg"), "Mass");
        this.Eq(Engine.resultQuantity("2"), "");
        this.Eq(Engine.resultQuantity("6 N·m"), "Energy");
        this.Eq(Engine.resultQuantity("9.84 ft ∕ s²"), "Acceleration");
        this.Eq(Engine.resultQuantity("0.001 g ∕ cm³"), "Density");
        this.Eq(Engine.resultQuantity("2 m³ ∕ s"), "Flow");

        /* A result's unit only when the result is one quantity: an
         * antiderivative's "+ C" is not the coulomb. */
        this.Eq(Engine.resultUnit("6 N"), "N");
        this.Eq(Engine.resultUnit("3 m/s^2"), "m/s^2");
        this.Eq(Engine.resultUnit("9.84 ft ∕ s²"), "ft ∕ s²");
        this.Eq(Engine.resultUnit("1/3"), "");
        this.Eq(Engine.resultUnit("arctan(x ∕ |a|) ∕ |a| + C"), "");
        this.Eq(Engine.resultUnit("a ∕ (a² + x²)"), "");

        const document = this.doc();
        this.math(document, Engine.convertSource("2 m =", "ft"));
        this.math(document, Engine.convertSource("3 m/s^2 =", "ft/s^2"));
        this.engine.evaluateDocument(document);
        this.Eq(document.regions[0].error, "");
        this.Check(document.regions[0].result.indexOf("ft") > 0,
                   document.regions[0].result);
        this.Eq(document.regions[1].result, "9.842519685 ft ∕ s²");

        /* A conversion with no unit yet -- `2 m to` is what the editor
         * leaves while the unit is being typed, and a saved paper can hold
         * it.  It parses to an empty target, and the region says what is
         * missing instead of answering `2 m "to"`. */
        const pending = MathAst.parse("2 m to");
        this.Check(pending !== null && pending.type === "convert",
                   "a conversion with no unit parses");
        this.Eq(pending.unit.type, "empty");
        this.Eq(MathAst.source(pending), "2 m to ");

        const lacking = this.doc();
        this.math(lacking, "2 m to  =");
        this.engine.evaluateDocument(lacking);
        this.Check(lacking.regions[0].error.indexOf("needs a unit") >= 0,
                   lacking.regions[0].error);
        this.Eq(lacking.regions[0].result, "");
    }

    /* The rectangle a formula draws in: the result after `=` belongs to it,
     * and so does an error line under the source.  The sheet's selectable
     * box is measured from this, so it covers what is drawn and no more. */
    testMathInkBox() {
        const document = this.doc();
        this.math(document, "circ(100 mm) =");
        this.math(document, "circ(r) := 2 * pi * r");
        this.math(document, "2 m to");
        this.engine.evaluateDocument(document);
        const styles = document.mathStyles;

        const evaluation = Pdf.mathInk(document.regions[0], styles);
        this.Check(evaluation.result !== null, "an evaluation draws its result");
        this.Check(evaluation.result.after === true,
                   "the result follows the = on the same line");
        const evaluationSize = Pdf.mathInkSize(evaluation);
        const beside = evaluation.source.w + 10 + evaluation.result.box.w;
        this.Check(Math.abs(evaluationSize.width - beside) < 0.01,
                   "the result after = is part of the width (" +
                   evaluationSize.width + " vs " + beside + ")");

        const definition = Pdf.mathInk(document.regions[1], styles);
        this.Check(definition.result === null,
                   "a definition shows no result of its own");
        this.Check(Math.abs(Pdf.mathInkSize(definition).width -
                            definition.source.w) < 0.01,
                   "a definition is as wide as its source");

        const error = Pdf.mathInk(document.regions[2], styles);
        this.Check(error.result !== null, "an error is drawn");
        this.Check(error.result.after === false,
                   "an error on a line with no = goes under the source");
        const errorSize = Pdf.mathInkSize(error);
        this.Check(errorSize.height > error.source.h + error.result.box.h,
                   "the error line adds its height (" + errorSize.height + ")");
    }

    /* An unknown `name(...)` is the region's error, which names it; the
     * regions after it are not touched. */
    testUnknownFunctionWarning() {        const document = this.doc();
        this.math(document, "sinn(x) =");
        this.math(document, "sqrt(4) =");
        this.math(document, "f(x) := x^2");
        this.math(document, "f(3) =");
        this.engine.evaluateDocument(document);
        /* the paper names the function it does not know */
        this.Check(document.regions[0].error.indexOf("sinn is not a function") === 0,
                   document.regions[0].error);
        this.Eq(document.regions[1].warning, "");
        this.Eq(document.regions[2].warning, "");
        this.Eq(document.regions[3].warning, "");
    }

    /* Hover help names a function with its signature or a unit with its
     * quantity, and stays quiet for anything else. */
    testCatalogHelp() {
        const fn = Catalog.help("factor");
        this.Check(fn.indexOf("factor(") === 0, fn);
        this.Check(fn.indexOf("Factors") >= 0, fn);
        const unit = Catalog.help("kg");
        this.Check(unit.indexOf("kilogram") >= 0, unit);
        this.Check(unit.indexOf("Mass") >= 0, unit);
        this.Eq(Catalog.help("nonsense"), "");
        this.Eq(Catalog.help(""), "");
    }

    /* The linear editor completes functions, units, constants and the
     * paper's definitions, without repeats and without signatures. */
    testCompletionWords() {
        const words = Catalog.completionWords(new Set(["mass", "f(x)"]));
        this.Check(words.indexOf("factor") >= 0, "a function is offered");
        this.Check(words.indexOf("kg") >= 0, "a unit is offered");
        this.Check(words.indexOf("pi") >= 0, "a constant is offered");
        this.Check(words.indexOf("mass") >= 0, "a definition is offered");
        this.Check(words.indexOf("f") >= 0,
                   "a function definition offers its name");
        this.Check(words.indexOf("f(x)") < 0,
                   "the signature is not offered");
        this.Eq(words.indexOf("factor"), words.lastIndexOf("factor"),
                "no word repeats");
    }

    /* Math > Simplify, Expand and Factor wrap an expression, an equation's
     * left side or a definition's right side, and refuse a comparison. */
    testFactorSource() {
        this.Eq(Engine.factorSource("x^2 - 1"), "factor(x^2 - 1)");
        this.Eq(Engine.factorSource("x^2 - 1 ="), "factor(x^2 - 1) =");
        this.Eq(Engine.factorSource("x^2 - 1 = 0"),
                "factor(x^2 - 1) = 0");
        this.Eq(Engine.factorSource("f(x) := x^2 - 1"),
                "f(x) := factor(x^2 - 1)");
        this.Eq(Engine.factorSource("x <= 2"), "");
        this.Eq(Engine.factorSource(""), "");
        this.Eq(Engine.symbolicSource("(x + 1)^2", "expand"),
                "expand((x + 1)^2)");
        this.Eq(Engine.symbolicSource("f(x) := (x + 1)^2", "expand"),
                "f(x) := expand((x + 1)^2)");
        this.Eq(Engine.symbolicSource("(x^2 - 1)/(x - 1) =", "simplify"),
                "simplify((x^2 - 1)/(x - 1)) =");

        if (!Symbolic.Available) {
            this.Check(true, "no GiAC: the source alone");
            return;
        }
        const document = this.doc();
        this.math(document, Engine.factorSource("x^2 - 1 ="));
        this.math(document, Engine.symbolicSource("(x + 1)^2 =", "expand"));
        this.math(document, Engine.symbolicSource("(x^2 - 1)/(x - 1) =", "simplify"));
        this.engine.evaluateDocument(document);
        this.Eq(document.regions[0].error, "");
        this.Check(document.regions[0].result.indexOf("x + 1") >= 0,
                   document.regions[0].result);
        this.Check(document.regions[0].result.indexOf("x − 1") >= 0,
                   document.regions[0].result);
        this.Eq(document.regions[1].result, "x² + 2x + 1");
        this.Eq(document.regions[2].result, "x + 1");
    }

    /* Scientific notation is one number, so a result such as 1.5e-13 can be
     * edited in place; `2e` stays 2 times Euler's number. */
    testScientificNotation() {
        const small = MathAst.parse("1e-3");
        this.Eq(small.type, "num");
        this.Eq(small.text, "1e-3");
        this.Eq(MathAst.source(small), "1e-3");
        this.Eq(MathAst.source(MathAst.parse("2.5E6")), "2.5E6");
        this.Eq(MathAst.source(MathAst.parse("1e+3")), "1e+3");

        const euler = MathAst.parse("2e");
        this.Eq(euler.type, "binary");
        this.Eq(euler.right.name, "e");
        this.Eq(MathAst.source(euler), "2 e");

        const document = this.doc();
        this.math(document, "1e-3 =");
        this.engine.evaluateDocument(document);
        this.Eq(document.regions[0].error, "");
        this.Eq(document.regions[0].result, "0.001");
    }

    testCases() {
        const source = "cases([x^2, x < 0; 2x + 1])";
        this.Eq(MathAst.source(MathAst.parse(source)),
                "cases([x ^ 2, x < 0; 2 x + 1])");

        const box = MathLayout.layout(source);
        this.Check(box !== null && box.w > 0 && box.h > 20,
                   "a cases block lays out");
        this.Check(this.hasSlot(box, "matrix.cell"),
                   "the cases cells are matrix slots");
        const cell = this.slot(box, "matrix.cell");
        this.Check(MathEdit.target(cell) !== null,
                   "a cases cell has an editable target");

        const document = this.doc();
        this.math(document, "f(x) := cases([x^2, x < 0; 2x + 1])");
        this.math(document, "f(-2) =");
        this.math(document, "f(3) =");
        this.engine.evaluateDocument(document);
        this.Eq(document.regions[0].error, "");
        this.Eq(document.regions[1].result, "4");
        this.Eq(document.regions[2].result, "7");

        const exported = Mathml.math(source);
        this.Check(exported.indexOf("fence=\"true\"") > 0 &&
                   exported.indexOf("<mtable") > 0,
                   "cases exports as a brace and a table");
        const imported = Mathml.source(exported);
        this.Check(imported.indexOf("cases(") === 0,
                   "cases imports from its MathML");
        this.Eq(Mathml.source(
            "<math><mrow><mo>{</mo><mtable><!-- first row -->" +
            "<mtr><mtd><mn>1</mn></mtd></mtr></mtable></mrow></math>"),
            "cases([1])");

        const display = this.doc();
        this.math(display, "F(x) = cases([x^2, x < 0; 2x + 1, x >= 0])");
        this.engine.evaluateDocument(display);
        this.Eq(display.regions[0].error, "");

        const displayOnly = this.doc();
        this.math(displayOnly, "cases([x^2, x < 0]) =");
        this.engine.evaluateDocument(displayOnly);
        this.Eq(displayOnly.regions[0].error, "");
        this.Eq(displayOnly.regions[0].result, "");

        const noElse = this.doc();
        this.math(noElse, "f(x) := cases([x^2, x < 0])");
        this.engine.evaluateDocument(noElse);
        this.Check(noElse.regions[0].error.indexOf("else") >= 0,
                   noElse.regions[0].error);

        const path = Path.Join(Application.CacheDirectory,
                               "math-cases-test.pdf");
        const pages = Pdf.write(path, document, this.engine);
        this.Check(pages >= 1, "the cases PDF has a page");
        this.Check(File.Info(path).Size > 0, "the cases PDF was written");
        File.Delete(path);
    }

    testAlign() {
        const source = "align([f(x), x^2 + 2x + 1; , (x+1)^2])";
        const parsed = MathAst.parse(source);
        this.Check(MathAst.source(parsed).indexOf("align([f(x),") === 0,
                   MathAst.source(parsed));

        const box = MathLayout.layout(source);
        this.Check(box !== null && box.w > 0 && box.h > 20,
                   "an align block lays out");
        this.Check(this.hasSlot(box, "matrix.cell"),
                   "the align cells are matrix slots");
        const cell = this.slot(box, "matrix.cell");
        this.Check(MathEdit.target(cell) !== null,
                   "an align cell has an editable target");

        const document = this.doc();
        this.math(document, source);
        this.engine.evaluateDocument(document);
        this.Eq(document.regions[0].error, "");

        const exported = Mathml.math(source);
        this.Check(exported.indexOf("mathpaper-align") > 0 &&
                   exported.indexOf("<mo>=</mo>") > 0,
                   "align exports as a table with an equals column");
        this.Check(Mathml.source(exported).indexOf("align(") === 0,
                   "align imports from its MathML");

        const path = Path.Join(Application.CacheDirectory,
                               "math-align-test.pdf");
        const pages = Pdf.write(path, document, this.engine);
        this.Check(pages >= 1, "the align PDF has a page");
        this.Check(File.Info(path).Size > 0, "the align PDF was written");
        File.Delete(path);
    }

    testDisplayOnly() {
        const document = this.doc();
        this.math(document, "\\frac{1}{2} + \\frac{1}{3} =");
        document.regions.push({ type: "math", source: "misplaced =",
                                evaluate: false });
        this.engine.evaluateDocument(document);
        this.Eq(document.regions[0].error, "");
        this.Check(document.regions[0].result.indexOf("0.8333") >= 0,
                   document.regions[0].result);
        this.Eq(document.regions[1].error, "");
        this.Eq(document.regions[1].result, "");

        const parsed = Document.parse(document.toJSON());
        this.Eq(parsed.regions[1].evaluate, false);
        this.Eq(parsed.regions[0].evaluate, undefined);

        const path = Path.Join(Application.CacheDirectory,
                               "math-display-only-test.pdf");
        const pages = Pdf.write(path, document, this.engine);
        this.Check(pages >= 1, "the display-only PDF has a page");
        this.Check(File.Info(path).Size > 0, "the display-only PDF was written");
        File.Delete(path);
    }

    testTable() {
        const document = this.doc();
        document.regions.push({
            type: "table",
            rows: [["x", "f(x)"], ["-2", "0"], ["0", "1"]],
            header: true, align: "center"
        });
        this.engine.evaluateDocument(document);
        const parsed = Document.parse(document.toJSON());
        this.Eq(parsed.regions[0].rows.length, 3);
        this.Eq(parsed.regions[0].rows[2][1], "1");
        this.Eq(parsed.regions[0].header, true);
        this.Eq(parsed.regions[0].align, "center");

        this.Check(Pdf.height(parsed.regions[0], 400,
                              parsed.mathStyles, parsed.textStyles) > 20,
                   "the table has a height");
        this.Eq(Tabular.rows({ rows: [["a", "b"], ["1"], []] }).length, 3,
                "a ragged table keeps its rows");
        this.Eq(Tabular.columns(Tabular.rows(
                    { rows: [["a", "b"], ["1"]] })), 2,
                "the widest row sets the columns");
        this.Eq(Tabular.rows({ rows: "not a table" }).length, 0,
                "a table without rows is empty");
        this.Check(Tabular.lineHeight(document.textStyles, "body") > 0,
                   "a body row has a line height");
        const html = Mathml.document(parsed);
        this.Check(html.indexOf("<table") > 0 &&
                   html.indexOf("<th") > 0, "the table is HTML");

        /* the exports keep what the sheet shows: each column's alignment, a
         * cell's own and its look, the rules, and the table's name */
        const looked = { type: "table", name: "lab", header: true, border: true,
                         columns: [{}, { align: "right" }],
                         rows: [["t", "v"], ["0", { text: "1.5", bold: true, color: "#ff0000" }],
                                [{ text: "1", align: "center" }, "2.5"]] };
        const tex = Latex.region(looked);
        this.Check(tex.indexOf("\\begin{tabular}{|l|r|}") >= 0, tex);
        this.Check(tex.indexOf("\\textcolor[RGB]{255,0,0}{\\textbf{1.5}}") >= 0, tex);
        this.Check(tex.indexOf("\\multicolumn{1}{|c|}{1}") >= 0, "a cell aligned apart: " + tex);
        this.Check(tex.indexOf("\\textit{lab}") >= 0, "the name");
        const page = Mathml.region(looked);
        this.Check(page.indexOf("text-align:right;font-weight:bold;color:#ff0000;") >= 0, page);
        this.Check(page.indexOf("text-align:center;\">1<") >= 0, page);
        this.Check(Mathml.region({ type: "table", border: false, rows: [["a"]] }).indexOf("border:1px") < 0,
                   "no rules, none in the HTML");

        const png = Path.Join(Application.CacheDirectory,
                              "math-table-draw.png");
        Drawing.Save(png, 300, 80, (p, width, height) => {
            Tabular.draw(p, width, height,
                         { rows: [["a", "b"], ["1", "2"]], header: true,
                           border: true, align: "center", style: "body" },
                         document.textStyles);
        });
        this.Check(File.Info(png).Size > 0, "the table draws a PNG");
        File.Delete(png);

        const path = Path.Join(Application.CacheDirectory,
                               "math-table-test.pdf");
        const pages = Pdf.write(path, parsed, this.engine);
        this.Check(pages >= 1, "the table PDF has a page");
        this.Check(File.Info(path).Size > 0, "the table PDF was written");
        File.Delete(path);
    }

    testFlowSplit() {
        const document = this.doc();
        const lines = [];
        for (let i = 1; i <= 150; i++)
            lines.push("Línea " + i +
                       ": texto de prueba para partir la región.");
        document.regions.push({ type: "text",
                                source: lines.join("\n"), rich: false });
        Document.placeFlow(document);
        this.Check(document.regions.length > 1,
                   "a long flow text region is split");
        const text = document.regions.map((region) => region.source)
                           .join("\n");
        this.Check(text.indexOf("Línea 1:") >= 0 &&
                   text.indexOf("Línea 150:") >= 0,
                   "every line survives the split");

        const path = Path.Join(Application.CacheDirectory,
                               "math-flow-split-test.pdf");
        const pages = Pdf.write(path, document, this.engine);
        this.Check(pages > 1, "the split text has more than one page");
        this.Check(File.Info(path).Size > 0, "the split PDF was written");
        File.Delete(path);

        const wide = this.doc();
        wide.regions.push({ type: "text", source: "a".repeat(1500),
                            rich: false });
        Document.placeFlow(wide);
        this.Check(wide.regions.length > 1,
                   "a single wide word is split");
    }

    /* A crop is real: the pixels outside the box leave the picture. */
    testRasterCutOut() {
        const png = "iVBORw0KGgoAAAANSUhEUgAAAAQAAAADCAIAAAA7ljmRAAAAKElEQVR4nAXBgQAAAAzDsIIdYhCFOM4gDvgEcHDxEOLEjRehTt169QHLbwyph25QkAAAAABJRU5ErkJggg==";
        const region = { type: "image", data: png, pixelWidth: 4, pixelHeight: 3 };
        this.Eq(Raster.cutOut(region, { x: 0, y: 0, width: 4, height: 3 }), false);
        this.Eq(region.data, png);
        this.Eq(Raster.cutOut(region, { x: 1, y: 1, width: 2, height: 1 }), true);
        this.Eq(region.pixelWidth, 2);
        this.Eq(region.pixelHeight, 1);
        this.Eq(region.crop, undefined);
        const bitmap = Bitmap.FromBytes(Bytes.FromBase64(region.data));
        this.Eq(bitmap.Width + "x" + bitmap.Height, "2x1");
        const again = Raster.bitmap(region);
        this.Eq(again.Width + "x" + again.Height, "2x1");
    }

    testImage() {
        const base64 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
        const document = this.doc();
        document.regions.push({
            type: "image", data: base64, pixelWidth: 1, pixelHeight: 1,
            crop: { x: 0, y: 0, width: 1, height: 1 },
            page: 1, x: 48, y: 120, width: 20, height: 20, alt: "dot"
        });
        const parsed = Document.parse(document.toJSON());
        this.Eq(parsed.regions[0].type, "image");
        this.Eq(parsed.regions[0].data, base64);
        this.Eq(parsed.regions[0].alt, "dot");
        const size = Raster.pixelSize(parsed.regions[0]);
        this.Eq(size.width, 1);
        this.Eq(size.height, 1);
        const crop = Raster.crop(parsed.regions[0]);
        this.Eq(crop.width, 1);
        this.Eq(Raster.bitmap(parsed.regions[0]).Width, 1);

        const html = Mathml.document(parsed);
        this.Check(html.indexOf("<img") > 0, "the image is HTML");

        const path = Path.Join(Application.CacheDirectory,
                               "math-image-test.pdf");
        const pages = Pdf.write(path, parsed, this.engine);
        this.Check(pages >= 1, "the image PDF has a page");
        this.Check(File.Info(path).Size > 0, "the image PDF was written");
        File.Delete(path);
    }

    testCorpus() {
        const cases = [
            ["2 kg * 3 m/s^2", "6 N"],
            ["1 m + 1 ft", "1.3048 m"],
            ["sqrt(2)", "1.414213562"],
            ["sin(pi/2)", "1"],
            ["integrate(x^2, 0, 1, x)", "0.3333333333"],
            ["sum(1/n^2, 1, 10, n)", "1.549767731"],
            ["5!", "120"],
            ["abs(-3)", "3"],
            ["1/3", "0.3333333333"],
            ["exp(1)", "2.718281828"]
        ];
        for (let i = 0; i < cases.length; i++) {
            const document = this.doc();
            this.math(document, cases[i][0]);
            this.engine.evaluateDocument(document);
            this.Eq(document.regions[0].error, "", cases[i][0]);
            this.Check(document.regions[0].result.indexOf(cases[i][1]) >= 0,
                       cases[i][0] + ": " + document.regions[0].result);
        }

        const sources = ["a/b", "x^2 + 1", "sqrt(x)", "f(x, y)",
                         "a := b + 1", "1 m/s^2", "sum(1/n^2, 1, 10, n)"];
        for (let i = 0; i < sources.length; i++) {
            const ast = MathAst.parse(sources[i]);
            const again = MathAst.source(ast);
            const second = MathAst.parse(again);
            this.Eq(MathAst.source(second), again, sources[i]);
            this.Check(MathLayout.layout(sources[i]) !== null, sources[i]);
        }
    }

    testLatexExport() {
        this.Eq(Latex.escape("50% of $x_1$ & {y}"),
                "50\\% of \\$x\\_1\\$ \\& \\{y\\}");
        this.Eq(Latex.escape("a\\b"), "a\\textbackslash{}b");

        const document = this.doc();
        document.title = "A & B";
        document.regions.push({ type: "text", source: "A & B",
                                style: "title" });
        document.regions.push({ type: "text", source: "50% of $x_1$" });
        this.math(document, "mass := 2 kg");
        this.math(document, "mass*3 =");
        document.regions.push({ type: "table", header: true, rows: [["x", "y"], ["1", "2"], ["2", "4"]] });
        this.math(document, "inverse([1, 2; 3, 4]) =");
        document.regions.push({ type: "solve",
                                equations: "x + y = 3\nx - y = 1",
                                variables: "x, y", mode: "minerr",
                                constraints: "x <= 2" });
        document.regions.push({ type: "ode", expression: "-y", x0: "0",
                                y0: "1", x1: "1", steps: "20" });
        document.regions.push({ type: "plot", curves: [{ kind: "function", f: "sin(x)" }],
                                xmin: 0, xmax: 6.283185307 });
        document.regions.push({ type: "image", data: "", alt: "a picture" });
        this.engine.evaluateDocument(document);

        const tex = Latex.document(document);
        this.Check(tex.indexOf("\\documentclass") === 0, tex.slice(0, 40));
        this.Check(tex.indexOf("\\title{A \\& B}") > 0, "the title is escaped");
        this.Check(tex.indexOf("50\\% of \\$x\\_1\\$") > 0,
                   "the text is escaped");
        this.Check(tex.indexOf("mass := 2 kg") > 0, "the definition is there");
        this.Check(tex.indexOf("\\begin{bmatrix}") > 0, "the matrix is there");
        this.Check(tex.indexOf("1 & 2 \\\\") > 0, "the matrix rows use &");
        this.Check(tex.indexOf("x + y = 3") > 0, "the solve equations are there");
        this.Check(tex.indexOf("y' = -y") > 0, "the ODE is there");
        this.Check(tex.indexOf("sin(x) over") > 0, "the plot is named");
        this.Check(tex.indexOf("mode: minerr") > 0, "the minerr mode is named");
        this.Check(tex.indexOf("constraints: x <= 2") > 0,
                   "the constraints are named");
        this.Check(tex.indexOf("[image: a picture]") > 0,
                   "an image is named");
        const body = tex.slice(tex.indexOf("\\maketitle"));
        this.Check(body.indexOf("A \\& B") < 0,
                   "the title is not repeated as body prose");
        this.Check(tex.indexOf("\\end{document}") > 0, "the document ends");

        const path = Path.Join(Application.CacheDirectory,
                               "math-latex-test.tex");
        File.Save(path, tex);
        this.Check(File.Info(path).Size > 0, "the LaTeX file was written");
        File.Delete(path);
    }

    testOde() {
        const document = this.doc();
        document.regions.push({
            type: "ode",
            expression: "-y",
            x0: "0",
            y0: "1",
            x1: "2",
            steps: "200"
        });
        this.engine.evaluateDocument(document);
        this.Eq(document.regions[0].error, "");
        this.Check(document.regions[0].result.indexOf("y(2) = 0.13533") === 0,
                   document.regions[0].result);
        this.Eq(document.regions[0].samples.length, 201);

        const system = this.doc();
        system.regions.push({
            type: "ode",
            expression: "-y1\n-2*y2",
            x0: "0",
            y0: "1, 1",
            x1: "1",
            steps: "200"
        });
        this.engine.evaluateDocument(system);
        this.Eq(system.regions[0].error, "");
        this.Check(system.regions[0].result.indexOf("y1(1) = 0.36787") === 0,
                   system.regions[0].result);
        this.Check(system.regions[0].result.indexOf("y2(1) = 0.13533") > 0,
                   system.regions[0].result);
        this.Eq(system.regions[0].series.length, 2);

        const parsed = Document.parse(document.toJSON());
        this.Eq(parsed.regions[0].type, "ode");
        this.Eq(parsed.regions[0].expression, "-y");
        this.Eq(parsed.regions[0].steps, "200");
    }

    testOdeAdaptive() {
        const document = this.doc();
        document.regions.push({
            type: "ode",
            expression: "-y",
            x0: "0",
            y0: "1",
            x1: "2",
            steps: "40",
            tolerance: "1e-9"
        });
        this.engine.evaluateDocument(document);
        this.Eq(document.regions[0].error, "");
        const result = document.regions[0].result;
        this.Check(result.indexOf("y(2) = 0.135335283") === 0, result);
        this.Eq(document.regions[0].samples.length, 41);
        const value = Number(result.substring(result.indexOf("= ") + 2));
        this.Check(Math.abs(value - Math.exp(-2)) < 1e-8,
                   "the adaptive answer is accurate, got " + value);

        const system = this.doc();
        system.regions.push({
            type: "ode",
            expression: "-y1\n-2*y2",
            x0: "0",
            y0: "1, 1",
            x1: "1",
            steps: "20",
            tolerance: "1e-9"
        });
        this.engine.evaluateDocument(system);
        this.Eq(system.regions[0].error, "");
        this.Check(system.regions[0].result.indexOf("y1(1) = 0.367879") === 0,
                   system.regions[0].result);
        this.Check(system.regions[0].result.indexOf("y2(1) = 0.135335") > 0,
                   system.regions[0].result);
        this.Eq(system.regions[0].series.length, 2);

        const growth = this.doc();
        growth.regions.push({
            type: "ode", expression: "y", x0: "0", y0: "1",
            x1: "1", steps: "20", tolerance: "1e-9"
        });
        this.engine.evaluateDocument(growth);
        this.Eq(growth.regions[0].error, "");
        this.Check(growth.regions[0].result.indexOf("y(1) = 2.71828") === 0,
                   growth.regions[0].result);

        const parsed = Document.parse(document.toJSON());
        this.Eq(parsed.regions[0].tolerance, "1e-9");

        const bad = this.doc();
        bad.regions.push({
            type: "ode", expression: "-y", x0: "0", y0: "1",
            x1: "1", steps: "20", tolerance: "many"
        });
        this.engine.evaluateDocument(bad);
        this.Check(bad.regions[0].error.indexOf("tolerance") >= 0,
                   bad.regions[0].error);
    }

    testOdeEvent() {
        const fixed = this.doc();
        fixed.regions.push({
            type: "ode", expression: "-y", x0: "0", y0: "1",
            x1: "2", steps: "100", event: "y - 0.5"
        });
        this.engine.evaluateDocument(fixed);
        this.Eq(fixed.regions[0].error, "");
        this.Check(fixed.regions[0].result.indexOf("y(0.693147") === 0,
                   fixed.regions[0].result);
        this.Check(fixed.regions[0].result.indexOf("(event)") > 0,
                   fixed.regions[0].result);
        this.Check(Math.abs(fixed.regions[0].xmax - Math.log(2)) < 1e-6,
                   "the fixed run stops at the event");
        this.Eq(fixed.regions[0].samples.length, 101);
        this.Check(Math.abs(fixed.regions[0].samples[100] - 0.5) < 1e-8,
                   "the curve ends on the event");

        const adaptive = this.doc();
        adaptive.regions.push({
            type: "ode", expression: "-y", x0: "0", y0: "1",
            x1: "2", steps: "40", tolerance: "1e-9", event: "y - 0.5"
        });
        this.engine.evaluateDocument(adaptive);
        this.Eq(adaptive.regions[0].error, "");
        this.Check(Math.abs(adaptive.regions[0].xmax - Math.log(2)) < 1e-8,
                   "the adaptive run stops at the event");

        const system = this.doc();
        system.regions.push({
            type: "ode", expression: "-y1\n-2*y2", x0: "0", y0: "1, 1",
            x1: "2", steps: "100", event: "y2 - 0.1"
        });
        this.engine.evaluateDocument(system);
        this.Eq(system.regions[0].error, "");
        this.Check(system.regions[0].result.indexOf("y2(") > 0,
                   system.regions[0].result);
        this.Check(system.regions[0].result.indexOf("= 0.1 (event)") > 0,
                   system.regions[0].result);

        const noEvent = this.doc();
        noEvent.regions.push({
            type: "ode", expression: "-y", x0: "0", y0: "1",
            x1: "2", steps: "100", event: "y - 2"
        });
        this.engine.evaluateDocument(noEvent);
        this.Eq(noEvent.regions[0].error, "");
        this.Eq(noEvent.regions[0].result.indexOf("(event)"), -1);
        this.Eq(noEvent.regions[0].xmax, 2);

        const atStart = this.doc();
        atStart.regions.push({
            type: "ode", expression: "-y", x0: "0", y0: "1",
            x1: "2", steps: "20", event: "y - 1"
        });
        this.engine.evaluateDocument(atStart);
        this.Eq(atStart.regions[0].result, "y(0) = 1 (event)");
        this.Eq(atStart.regions[0].samples.length, 1);

        const parsed = Document.parse(fixed.toJSON());
        this.Eq(parsed.regions[0].event, "y - 0.5");
    }

    testOdeEventDirections() {
        const many = this.doc();
        many.regions.push({
            type: "ode", expression: "-y", x0: "0", y0: "1",
            x1: "2", steps: "100", event: "y - 0.9\ny - 0.5"
        });
        this.engine.evaluateDocument(many);
        this.Eq(many.regions[0].error, "");
        this.Check(many.regions[0].result.indexOf("y(0.105360") === 0,
                   many.regions[0].result);
        this.Check(many.regions[0].result.indexOf("(event 1)") > 0,
                   many.regions[0].result);
        this.Check(Math.abs(many.regions[0].xmax + Math.log(0.9)) < 1e-6,
                   "the earliest event wins");
        this.Eq(many.regions[0].eventIndex, 0);

        const wrong = this.doc();
        wrong.regions.push({
            type: "ode", expression: "-y", x0: "0", y0: "1",
            x1: "2", steps: "100", event: "up: y - 0.5"
        });
        this.engine.evaluateDocument(wrong);
        this.Eq(wrong.regions[0].error, "");
        this.Eq(wrong.regions[0].result.indexOf("(event)"), -1);
        this.Eq(wrong.regions[0].xmax, 2);

        const down = this.doc();
        down.regions.push({
            type: "ode", expression: "-y", x0: "0", y0: "1",
            x1: "2", steps: "100", event: "down: y - 0.5"
        });
        this.engine.evaluateDocument(down);
        this.Check(down.regions[0].result.indexOf("(event down)") > 0,
                   down.regions[0].result);

        const second = this.doc();
        second.regions.push({
            type: "ode", expression: "-y", x0: "0", y0: "1",
            x1: "2", steps: "100", event: "up: y - 0.5\ndown: y - 0.9"
        });
        this.engine.evaluateDocument(second);
        this.Check(second.regions[0].result.indexOf("(event 2 down)") > 0,
                   second.regions[0].result);

        const adaptive = this.doc();
        adaptive.regions.push({
            type: "ode", expression: "-y", x0: "0", y0: "1",
            x1: "2", steps: "40", tolerance: "1e-9",
            event: "y - 0.9\ny - 0.5"
        });
        this.engine.evaluateDocument(adaptive);
        this.Eq(adaptive.regions[0].error, "");
        this.Check(adaptive.regions[0].result.indexOf("(event 1)") > 0,
                   adaptive.regions[0].result);
        this.Eq(adaptive.regions[0].eventIndex, 0);

        const bad = this.doc();
        bad.regions.push({
            type: "ode", expression: "-y", x0: "0", y0: "1",
            x1: "2", steps: "20", event: "sideways: y - 0.5"
        });
        this.engine.evaluateDocument(bad);
        this.Check(bad.regions[0].error.indexOf("prefix") >= 0,
                   bad.regions[0].error);

        const parsed = Document.parse(many.toJSON());
        this.Eq(parsed.regions[0].event, "y - 0.9\ny - 0.5");
    }

    testOdeEventRecords() {
        const record = this.doc();
        record.regions.push({
            type: "ode", expression: "-y", x0: "0", y0: "1",
            x1: "2", steps: "100", event: "record: y - 0.5"
        });
        this.engine.evaluateDocument(record);
        this.Eq(record.regions[0].error, "");
        this.Check(record.regions[0].result.indexOf("y(2) = 0.135") === 0,
                   record.regions[0].result);
        this.Eq(record.regions[0].records.length, 1);
        this.Eq(record.regions[0].markers.length, 1);
        this.Check(Math.abs(record.regions[0].markers[0].x - Math.log(2)) < 1e-6,
                   "the marker is at the crossing");
        this.Check(Math.abs(record.regions[0].markers[0].values[0] - 0.5) < 1e-8,
                   "the marker carries the state");
        this.Check(record.regions[0].records[0].indexOf("event at x = 0.693147") === 0,
                   record.regions[0].records[0]);
        this.Check(record.regions[0].records[0].indexOf("y = 0.5") > 0,
                   record.regions[0].records[0]);

        const pair = this.doc();
        pair.regions.push({
            type: "ode", expression: "-y", x0: "0", y0: "1",
            x1: "2", steps: "100",
            event: "record down: y - 0.9\nstop down: y - 0.5"
        });
        this.engine.evaluateDocument(pair);
        this.Check(pair.regions[0].result.indexOf("(event 2 down)") > 0,
                   pair.regions[0].result);
        this.Eq(pair.regions[0].records.length, 1);
        this.Check(pair.regions[0].records[0].indexOf("event 1 down") === 0,
                   pair.regions[0].records[0]);
        this.Check(pair.regions[0].records[0].indexOf("y = 0.9") > 0,
                   pair.regions[0].records[0]);

        const two = this.doc();
        two.regions.push({
            type: "ode", expression: "-y", x0: "0", y0: "1",
            x1: "2", steps: "100",
            event: "record: y - 0.75\nrecord: y - 0.5"
        });
        this.engine.evaluateDocument(two);
        this.Eq(two.regions[0].records.length, 2);
        this.Eq(two.regions[0].markers.length, 2);
        this.Check(two.regions[0].records[0].indexOf("0.287682") > 0,
                   two.regions[0].records[0]);
        this.Check(two.regions[0].records[1].indexOf("0.693147") > 0,
                   two.regions[0].records[1]);

        const start = this.doc();
        start.regions.push({
            type: "ode", expression: "-y", x0: "0", y0: "1",
            x1: "2", steps: "20", event: "record: y - 1"
        });
        this.engine.evaluateDocument(start);
        this.Eq(start.regions[0].records.length, 1);
        this.Check(start.regions[0].records[0].indexOf("x = 0") > 0,
                   start.regions[0].records[0]);

        const adaptive = this.doc();
        adaptive.regions.push({
            type: "ode", expression: "-y", x0: "0", y0: "1",
            x1: "2", steps: "40", tolerance: "1e-9",
            event: "record: y - 0.75\nrecord: y - 0.5"
        });
        this.engine.evaluateDocument(adaptive);
        this.Eq(adaptive.regions[0].records.length, 2);

        const unit = this.doc();
        unit.regions.push({
            type: "ode", expression: "-y", x0: "0 min", y0: "1 km",
            x1: "2 min", steps: "100", event: "record: y - 0.5 km"
        });
        this.engine.evaluateDocument(unit);
        this.Eq(unit.regions[0].records.length, 1);
        this.Check(unit.regions[0].records[0].indexOf("min") > 0,
                   unit.regions[0].records[0]);
        this.Check(unit.regions[0].records[0].indexOf("0.5 km") > 0,
                   unit.regions[0].records[0]);

        const path = Path.Join(Application.CacheDirectory,
                               "math-ode-records-test.pdf");
        const pages = Pdf.write(path, pair, this.engine);
        this.Check(pages >= 1, "the record PDF has a page");
        this.Check(File.Info(path).Size > 0, "the record PDF was written");
        File.Delete(path);

        const parsed = Document.parse(pair.toJSON());
        this.Eq(parsed.regions[0].event,
                "record down: y - 0.9\nstop down: y - 0.5");
    }

    testOdeUnits() {
        const document = this.doc();
        document.regions.push({
            type: "ode", expression: "-y", x0: "0 min", y0: "1 km",
            x1: "2 min", steps: "100"
        });
        this.engine.evaluateDocument(document);
        this.Eq(document.regions[0].error, "");
        this.Check(document.regions[0].result.indexOf("y(2 min) = 0.135335") === 0,
                   document.regions[0].result);
        this.Check(document.regions[0].result.indexOf(" km") > 0,
                   document.regions[0].result);
        this.Eq(document.regions[0].xUnit, "min");
        this.Eq(document.regions[0].units[0], "km");
        this.Eq(document.regions[0].legend[0], "y [km]");
        this.Eq(document.regions[0].samples.length, 101);

        const mixed = this.doc();
        mixed.regions.push({
            type: "ode", expression: "-y", x0: "0 min", y0: "1 km",
            x1: "120 s", steps: "100"
        });
        this.engine.evaluateDocument(mixed);
        this.Eq(mixed.regions[0].error, "");
        this.Eq(mixed.regions[0].xUnit, "min");
        this.Eq(mixed.regions[0].xmax, 2);

        const twoEnds = this.doc();
        twoEnds.regions.push({
            type: "ode", expression: "-y", x0: "0 min", y0: "1",
            x1: "-60 s, 60 s", steps: "20"
        });
        this.engine.evaluateDocument(twoEnds);
        this.Eq(twoEnds.regions[0].error, "");
        this.Eq(twoEnds.regions[0].xUnit, "min");
        this.Eq(twoEnds.regions[0].xmin, -1,
                "the left end is converted to x0's unit");
        this.Eq(twoEnds.regions[0].xmax, 1,
                "and so is the right end");
        this.Check(twoEnds.regions[0].result.indexOf("y(-1 min) = 2.7182") === 0 &&
                   twoEnds.regions[0].result.indexOf("y(1 min) = 0.367879") > 0,
                   twoEnds.regions[0].result);

        const explicit = this.doc();
        explicit.regions.push({
            type: "ode", expression: "-y/(1 min)", x0: "0 min",
            y0: "1 km", x1: "2 min", steps: "100"
        });
        this.engine.evaluateDocument(explicit);
        this.Eq(explicit.regions[0].error, "");
        this.Check(explicit.regions[0].result.indexOf("0.135335") > 0,
                   explicit.regions[0].result);

        const adaptive = this.doc();
        adaptive.regions.push({
            type: "ode", expression: "-y", x0: "0 min", y0: "1 km",
            x1: "2 min", steps: "40", tolerance: "1e-9"
        });
        this.engine.evaluateDocument(adaptive);
        this.Eq(adaptive.regions[0].error, "");
        this.Check(adaptive.regions[0].result.indexOf("y(2 min) = 0.135335") === 0,
                   adaptive.regions[0].result);

        const metres = this.doc();
        metres.regions.push({
            type: "ode", expression: "-y", x0: "0 min", y0: "0.5 m",
            x1: "2 min", steps: "100"
        });
        this.engine.evaluateDocument(metres);
        this.Eq(metres.regions[0].units[0], "m");
        this.Check(metres.regions[0].result.indexOf("y(2 min) = 0.067667") === 0,
                   metres.regions[0].result);

        const system = this.doc();
        system.regions.push({
            type: "ode", expression: "-y1\n-2*y2", x0: "0 min",
            y0: "1 km, 1 h", x1: "1 min", steps: "100"
        });
        this.engine.evaluateDocument(system);
        this.Eq(system.regions[0].error, "");
        this.Eq(system.regions[0].units[0], "km");
        this.Eq(system.regions[0].units[1], "s");
        this.Check(system.regions[0].result.indexOf("y1(1 min) = 0.367879") === 0,
                   system.regions[0].result);
        this.Check(system.regions[0].result.indexOf("y2(1 min) = 487.207") > 0,
                   system.regions[0].result);

        const event = this.doc();
        event.regions.push({
            type: "ode", expression: "-y", x0: "0 min", y0: "1 km",
            x1: "2 min", steps: "100", event: "y - 0.5 km"
        });
        this.engine.evaluateDocument(event);
        this.Eq(event.regions[0].error, "");
        this.Check(event.regions[0].result.indexOf("y(0.693147") === 0,
                   event.regions[0].result);
        this.Check(event.regions[0].result.indexOf("= 0.5 km (event)") > 0,
                   event.regions[0].result);

        const bad = this.doc();
        bad.regions.push({
            type: "ode", expression: "-y^2", x0: "0 min", y0: "1 km",
            x1: "2 min", steps: "20"
        });
        this.engine.evaluateDocument(bad);
        this.Check(bad.regions[0].error.indexOf("right-hand side") >= 0,
                   bad.regions[0].error);

        const badX = this.doc();
        badX.regions.push({
            type: "ode", expression: "-y", x0: "0 min", y0: "1 km",
            x1: "2 kg", steps: "20"
        });
        this.engine.evaluateDocument(badX);
        this.Check(badX.regions[0].error.indexOf("same unit") >= 0,
                   badX.regions[0].error);

        const path = Path.Join(Application.CacheDirectory,
                               "math-ode-units-test.pdf");
        const pages = Pdf.write(path, document, this.engine);
        this.Check(pages >= 1, "the unit ODE PDF has a page");
        this.Check(File.Info(path).Size > 0, "the unit ODE PDF was written");
        File.Delete(path);

        const parsed = Document.parse(document.toJSON());
        this.Eq(parsed.regions[0].y0, "1 km");
        this.Eq(parsed.regions[0].x0, "0 min");
    }

    testOdeStiff() {
        const decay = this.doc();
        decay.regions.push({
            type: "ode", expression: "-1000*y", x0: "0", y0: "1",
            x1: "1", steps: "100", stiff: true
        });
        this.engine.evaluateDocument(decay);
        this.Eq(decay.regions[0].error, "");
        const value = Number(decay.regions[0].result.substring(
            decay.regions[0].result.indexOf("= ") + 2));
        this.Check(Math.abs(value) < 1e-6,
                   "the stiff decay stays finite, got " + value);

        const approach = this.doc();
        approach.regions.push({
            type: "ode", expression: "-1000*(y-1)", x0: "0", y0: "0",
            x1: "1", steps: "100", stiff: true
        });
        this.engine.evaluateDocument(approach);
        const reached = Number(approach.regions[0].result.substring(
            approach.regions[0].result.indexOf("= ") + 2));
        this.Check(reached > 0.999, "the stiff approach reaches 1");

        const both = this.doc();
        both.regions.push({
            type: "ode", expression: "-y", x0: "0", y0: "1",
            x1: "1", steps: "20", stiff: true, tolerance: "1e-9"
        });
        this.engine.evaluateDocument(both);
        this.Eq(both.regions[0].error, "");
        const bothValue = Number(both.regions[0].result.substring(
            both.regions[0].result.indexOf("= ") + 2));
        this.Check(Math.abs(bothValue - Math.exp(-1)) < 1e-5,
                   "the adaptive stiff answer is accurate, got " + bothValue);
        this.Eq(both.regions[0].samples.length, 21);

        const adaptive = this.doc();
        adaptive.regions.push({
            type: "ode", expression: "-1000*y", x0: "0", y0: "1",
            x1: "1", steps: "20", stiff: true, tolerance: "1e-6"
        });
        this.engine.evaluateDocument(adaptive);
        this.Eq(adaptive.regions[0].error, "");
        const adaptiveValue = Number(adaptive.regions[0].result.substring(
            adaptive.regions[0].result.indexOf("= ") + 2));
        this.Check(Math.abs(adaptiveValue) < 1e-6,
                   "the adaptive stiff decay is stable, got " + adaptiveValue);
        this.Eq(adaptive.regions[0].samples.length, 21);

        const event = this.doc();
        event.regions.push({
            type: "ode", expression: "-1000*y", x0: "0", y0: "1",
            x1: "1", steps: "100", stiff: true, event: "y - 0.5"
        });
        this.engine.evaluateDocument(event);
        this.Eq(event.regions[0].error, "");
        this.Check(event.regions[0].result.indexOf("= 0.5 (event)") > 0,
                   event.regions[0].result);
        this.Check(event.regions[0].xmax < 0.002, "the stiff event is early");

        const record = this.doc();
        record.regions.push({
            type: "ode", expression: "-1000*y", x0: "0", y0: "1",
            x1: "1", steps: "100", stiff: true,
            event: "record: y - 0.9\nstop: y - 0.5"
        });
        this.engine.evaluateDocument(record);
        this.Eq(record.regions[0].error, "");
        this.Eq(record.regions[0].records.length, 1);
        this.Check(record.regions[0].result.indexOf("(event 2)") > 0,
                   record.regions[0].result);

        const unit = this.doc();
        unit.regions.push({
            type: "ode", expression: "-y", x0: "0 min", y0: "1 km",
            x1: "2 min", steps: "100", stiff: true
        });
        this.engine.evaluateDocument(unit);
        this.Eq(unit.regions[0].error, "");
        this.Check(unit.regions[0].result.indexOf("y(2 min) = 0.138") === 0,
                   unit.regions[0].result);
        this.Check(unit.regions[0].result.indexOf(" km") > 0,
                   unit.regions[0].result);

        const path = Path.Join(Application.CacheDirectory,
                               "math-ode-stiff-test.pdf");
        const pages = Pdf.write(path, unit, this.engine);
        this.Check(pages >= 1, "the stiff PDF has a page");
        this.Check(File.Info(path).Size > 0, "the stiff PDF was written");
        File.Delete(path);

        const parsed = Document.parse(decay.toJSON());
        this.Eq(parsed.regions[0].stiff, true);
    }

    testOdeSecondOrder() {
        const harmonic = this.doc();
        harmonic.regions.push({
            type: "ode", order: 2, expression: "-y", x0: "0", y0: "1",
            dy0: "0", x1: "1.57079632679", steps: "100"
        });
        this.engine.evaluateDocument(harmonic);
        this.Eq(harmonic.regions[0].error, "");
        this.Check(harmonic.regions[0].result.indexOf("y(1.570796327)") === 0,
                   harmonic.regions[0].result);
        this.Check(harmonic.regions[0].result.indexOf(", y'(1.570796327) = -1") > 0,
                   harmonic.regions[0].result);
        this.Eq(harmonic.regions[0].legend[0], "y");
        this.Eq(harmonic.regions[0].legend[1], "y'");

        const event = this.doc();
        event.regions.push({
            type: "ode", order: 2, expression: "-y", x0: "0", y0: "1",
            dy0: "0", x1: "3", steps: "100", event: "y' + 0.5"
        });
        this.engine.evaluateDocument(event);
        this.Eq(event.regions[0].error, "");
        this.Check(event.regions[0].result.indexOf("(event)") > 0,
                   event.regions[0].result);
        this.Check(Math.abs(event.regions[0].xmax - Math.PI / 6) < 1e-5,
                   "the slope event is at pi/6");

        const record = this.doc();
        record.regions.push({
            type: "ode", order: 2, expression: "-y", x0: "0", y0: "1",
            dy0: "0", x1: "2", steps: "100", event: "record: y' + 0.5"
        });
        this.engine.evaluateDocument(record);
        this.Eq(record.regions[0].records.length, 1);
        this.Check(record.regions[0].records[0].indexOf("y' = -0.5") > 0,
                   record.regions[0].records[0]);

        const third = this.doc();
        third.regions.push({
            type: "ode", order: 3, expression: "0", x0: "0", y0: "1",
            dy0: "2, 3", x1: "1", steps: "10"
        });
        this.engine.evaluateDocument(third);
        this.Eq(third.regions[0].error, "");
        this.Check(third.regions[0].result.indexOf("y(1) = 4.5") === 0,
                   third.regions[0].result);
        this.Check(third.regions[0].result.indexOf("y'(1) = 5") > 0,
                   third.regions[0].result);
        this.Check(third.regions[0].result.indexOf("y''(1) = 3") > 0,
                   third.regions[0].result);

        const unit = this.doc();
        unit.regions.push({
            type: "ode", order: 2, expression: "-y/(1 s^2)", x0: "0 s",
            y0: "1 m", dy0: "0 m/s", x1: "1 s", steps: "100"
        });
        this.engine.evaluateDocument(unit);
        this.Eq(unit.regions[0].error, "");
        this.Check(unit.regions[0].result.indexOf(
                   "y(1 s) = 0.5403023059 m") === 0,
                   unit.regions[0].result);
        this.Check(unit.regions[0].result.indexOf(
                   "y'(1 s) = -0.8414709848 m/s") > 0,
                   unit.regions[0].result);

        const tooMany = this.doc();
        tooMany.regions.push({
            type: "ode", order: 2, expression: "-y\n-2*y", x0: "0",
            y0: "1", dy0: "0", x1: "2", steps: "20"
        });
        this.engine.evaluateDocument(tooMany);
        this.Check(tooMany.regions[0].error.indexOf("order-2") >= 0,
                   tooMany.regions[0].error);

        const path = Path.Join(Application.CacheDirectory,
                               "math-ode-second-test.pdf");
        const pages = Pdf.write(path, harmonic, this.engine);
        this.Check(pages >= 1, "the second-order PDF has a page");
        this.Check(File.Info(path).Size > 0, "the second-order PDF was written");
        File.Delete(path);

        const parsed = Document.parse(harmonic.toJSON());
        this.Eq(parsed.regions[0].order, 2);
        this.Eq(parsed.regions[0].dy0, "0");
    }

    testDae() {
        const linear = this.doc();
        linear.regions.push({
            type: "ode", dae: true,
            expression: "y1' = -y2\n0 = y1 + y2 - 1",
            x0: "0", y0: "0, 1", x1: "1", steps: "100"
        });
        this.engine.evaluateDocument(linear);
        this.Eq(linear.regions[0].error, "");
        this.Check(linear.regions[0].result.indexOf("y1(1) = -1.731") === 0,
                   linear.regions[0].result);
        this.Check(linear.regions[0].result.indexOf("y2(1) = 2.731") > 0,
                   linear.regions[0].result);
        this.Eq(linear.regions[0].legend[0], "y1");
        this.Eq(linear.regions[0].legend[1], "y2");

        const reduced = this.doc();
        reduced.regions.push({
            type: "ode", dae: true, reduce: true,
            expression: "y1' = -y2\n0 = y1 + y2 - 1",
            x0: "0", y0: "0, 1", x1: "1", steps: "100"
        });
        this.engine.evaluateDocument(reduced);
        this.Eq(reduced.regions[0].error, "");
        this.Eq(reduced.regions[0].reduced, true);
        this.Check(reduced.regions[0].result.indexOf("y1(1) = -1.731") === 0,
                   reduced.regions[0].result);
        const reducedLast = reduced.regions[0].series[0].length - 1;
        const reducedY1 = reduced.regions[0].series[0][reducedLast];
        const reducedY2 = reduced.regions[0].series[1][reducedLast];
        this.Check(Math.abs(reducedY1 + reducedY2 - 1) < 1e-8,
                   "the reduced DAE stays on its constraint");

        const badReduce = this.doc();
        badReduce.regions.push({
            type: "ode", dae: true, reduce: true,
            expression: "y1' + y2' = 0\n0 = y1 + y2 - 1",
            x0: "0", y0: "0, 1", x1: "1", steps: "100"
        });
        this.engine.evaluateDocument(badReduce);
        this.Check(badReduce.regions[0].error.indexOf(
                   "index reduction needs") >= 0,
                   badReduce.regions[0].error);

        const pendulumReduced = this.doc();
        pendulumReduced.regions.push({
            type: "ode", dae: true, reduce: true,
            expression: "y1' = y3\ny2' = y4\ny3' = y5*y1\n" +
                        "y4' = y5*y2 - 9.81\n0 = y1^2 + y2^2 - 1",
            x0: "0", y0: "1, 0, 0, 0, 0", x1: "1", steps: "100"
        });
        this.engine.evaluateDocument(pendulumReduced);
        this.Eq(pendulumReduced.regions[0].error, "");
        this.Eq(pendulumReduced.regions[0].reduced, true);
        this.Eq(pendulumReduced.regions[0].reduceDepth, 1);
        const pendulumLast = pendulumReduced.regions[0].series[0].length - 1;
        const pendulumX = pendulumReduced.regions[0].series[0][pendulumLast];
        const pendulumY = pendulumReduced.regions[0].series[1][pendulumLast];
        this.Check(Math.abs(pendulumX * pendulumX +
                            pendulumY * pendulumY - 1) < 1e-8,
                   "the reduced pendulum stays on its constraint");

        const pendulumTwice = this.doc();
        pendulumTwice.regions.push({
            type: "ode", dae: true, reduce: "twice",
            expression: "y1' = y3\ny2' = y4\ny3' = y5*y1\n" +
                        "y4' = y5*y2 - 9.81\n0 = y1^2 + y2^2 - 1",
            x0: "0", y0: "1, 0, 0, 0, 0", x1: "1", steps: "30"
        });
        this.engine.evaluateDocument(pendulumTwice);
        this.Eq(pendulumTwice.regions[0].error, "");
        this.Eq(pendulumTwice.regions[0].reduced, true);
        this.Eq(pendulumTwice.regions[0].reduceDepth, 2);
        const twiceLast = pendulumTwice.regions[0].series[0].length - 1;
        const twiceX = pendulumTwice.regions[0].series[0][twiceLast];
        const twiceY = pendulumTwice.regions[0].series[1][twiceLast];
        this.Check(Math.abs(twiceX * twiceX + twiceY * twiceY - 1) < 1e-8,
                   "the twice-reduced pendulum stays on its constraint");
        const twiceLambda = pendulumTwice.regions[0].series[4][twiceLast];
        const twiceVx = pendulumTwice.regions[0].series[2][twiceLast];
        const twiceVy = pendulumTwice.regions[0].series[3][twiceLast];
        this.Check(Math.abs(twiceLambda -
                            (9.81 * twiceY - twiceVx * twiceVx -
                             twiceVy * twiceVy)) < 0.2,
                   "the twice-reduced multiplier satisfies g'' = 0");

        const badTwice = this.doc();
        badTwice.regions.push({
            type: "ode", dae: true, reduce: "twice",
            expression: "y1' + 0*y3' = y3\ny2' = y4\n" +
                        "y3' = y5*y1\ny4' = y5*y2 - 9.81\n" +
                        "0 = y1^2 + y2^2 - 1",
            x0: "0", y0: "1, 0, 0, 0, 0", x1: "1", steps: "100"
        });
        this.engine.evaluateDocument(badTwice);
        this.Check(badTwice.regions[0].error.indexOf(
                   "second differentiation needs an explicit") >= 0,
                   badTwice.regions[0].error);

        const reducedParsed = Document.parse(reduced.toJSON());
        this.Eq(reducedParsed.regions[0].reduce, "once");
        const twiceParsed = Document.parse(pendulumTwice.toJSON());
        this.Eq(twiceParsed.regions[0].reduce, "twice");

        const adaptive = this.doc();
        adaptive.regions.push({
            type: "ode", dae: true,
            expression: "y1' = -y2\n0 = y1 + y2 - 1",
            x0: "0", y0: "0, 1", x1: "1", steps: "20",
            tolerance: "1e-6"
        });
        this.engine.evaluateDocument(adaptive);
        this.Eq(adaptive.regions[0].error, "");
        this.Check(adaptive.regions[0].result.indexOf(
                   "y1(1) = -1.719") === 0,
                   adaptive.regions[0].result);
        this.Eq(adaptive.regions[0].samples.length, 21);

        const circle = this.doc();
        circle.regions.push({
            type: "ode", dae: true,
            expression: "y1' = y2\n0 = y1^2 + y2^2 - 1",
            x0: "0", y0: "0, 1", x1: "1", steps: "100"
        });
        this.engine.evaluateDocument(circle);
        this.Eq(circle.regions[0].error, "");
        this.Check(circle.regions[0].result.indexOf("y1(1) = 0.839") === 0,
                   circle.regions[0].result);
        const circleLast = circle.regions[0].series[0].length - 1;
        const circleY1 = circle.regions[0].series[0][circleLast];
        const circleY2 = circle.regions[0].series[1][circleLast];
        this.Check(Math.abs(circleY1 * circleY1 + circleY2 * circleY2 - 1) <
                   1e-8, "the circle stays on its constraint");

        const event = this.doc();
        event.regions.push({
            type: "ode", dae: true,
            expression: "y1' = -y2\n0 = y1 + y2 - 1",
            x0: "0", y0: "0, 1", x1: "1", steps: "100",
            event: "y1 + 0.5"
        });
        this.engine.evaluateDocument(event);
        this.Eq(event.regions[0].error, "");
        this.Check(event.regions[0].result.indexOf("(event)") > 0,
                   event.regions[0].result);
        this.Check(event.regions[0].xmax > 0.4 &&
                   event.regions[0].xmax < 0.41,
                   "the DAE event is near ln(1.5)");

        const derivative = this.doc();
        derivative.regions.push({
            type: "ode", dae: true,
            expression: "y1' = y2\n0 = y1 + y2 - 1",
            x0: "0", y0: "0, 1", x1: "1", steps: "100",
            event: "y1' - 0.5"
        });
        this.engine.evaluateDocument(derivative);
        this.Eq(derivative.regions[0].error, "");
        this.Check(derivative.regions[0].result.indexOf("(event)") > 0,
                   derivative.regions[0].result);
        this.Check(derivative.regions[0].xmax > 0.69 &&
                   derivative.regions[0].xmax < 0.70,
                   "the derivative event is near ln(2)");

        const derivativeAdaptive = this.doc();
        derivativeAdaptive.regions.push({
            type: "ode", dae: true,
            expression: "y1' = y2\n0 = y1 + y2 - 1",
            x0: "0", y0: "0, 1", x1: "1", steps: "20",
            tolerance: "1e-6", event: "y1' - 0.5"
        });
        this.engine.evaluateDocument(derivativeAdaptive);
        this.Eq(derivativeAdaptive.regions[0].error, "");
        this.Check(derivativeAdaptive.regions[0].xmax > 0.69 &&
                   derivativeAdaptive.regions[0].xmax < 0.70,
                   "the adaptive derivative event is near ln(2)");

        const algebraic = this.doc();
        algebraic.regions.push({
            type: "ode", dae: true,
            expression: "y1' = y2\n0 = y1 + y2 - 1",
            x0: "0", y0: "0, 1", x1: "1", steps: "100",
            event: "y2' + 0.5"
        });
        this.engine.evaluateDocument(algebraic);
        this.Eq(algebraic.regions[0].error, "");
        this.Check(algebraic.regions[0].result.indexOf("(event)") > 0,
                   algebraic.regions[0].result);
        this.Check(algebraic.regions[0].xmax > 0.69 &&
                   algebraic.regions[0].xmax < 0.70,
                   "the algebraic derivative event is near ln(2)");

        const algebraicAdaptive = this.doc();
        algebraicAdaptive.regions.push({
            type: "ode", dae: true,
            expression: "y1' = y2\n0 = y1 + y2 - 1",
            x0: "0", y0: "0, 1", x1: "1", steps: "20",
            tolerance: "1e-6", event: "y2' + 0.5"
        });
        this.engine.evaluateDocument(algebraicAdaptive);
        this.Eq(algebraicAdaptive.regions[0].error, "");
        this.Check(algebraicAdaptive.regions[0].xmax > 0.69 &&
                   algebraicAdaptive.regions[0].xmax < 0.70,
                   "the adaptive algebraic derivative event is near ln(2)");

        const pendulum = this.doc();
        pendulum.regions.push({
            type: "ode", dae: true,
            expression: "y1' = y3\ny2' = y4\ny3' = y5*y1\n" +
                        "y4' = y5*y2 - 9.81\n0 = y1^2 + y2^2 - 1",
            x0: "0", y0: "1, 0, 0, 0, 0", x1: "1", steps: "100",
            event: "y5'"
        });
        this.engine.evaluateDocument(pendulum);
        this.Check(pendulum.regions[0].error.indexOf(
                   "algebraic constraints") >= 0,
                   pendulum.regions[0].error);
        this.Check(pendulum.regions[0].error.indexOf("index reduction") >= 0,
                   pendulum.regions[0].error);

        const unit = this.doc();
        unit.regions.push({
            type: "ode", dae: true,
            expression: "y1' = -y2/(1 s)\n0 = y1 + y2 - 1 m",
            x0: "0 s", y0: "0 m, 1 m", x1: "1 s", steps: "100"
        });
        this.engine.evaluateDocument(unit);
        this.Eq(unit.regions[0].error, "");
        this.Check(unit.regions[0].result.indexOf(
                   "y1(1 s) = -1.731") === 0,
                   unit.regions[0].result);
        this.Eq(unit.regions[0].legend[0], "y1 [m]");

        /* the algebraic constraint compiles directly for the second
         * reduction, with its states' and x units, scaled to its equation
         * unit (0.1 m is 10 cm) */
        const constraint = OdeSolver.daeConstraintFunction(
            "0 = y1 + y2 - 1 m",
            [{ name: "y1", unit: "m" }, { name: "y2", unit: "m" }], "s", "cm");
        this.Check(constraint !== null, "the DAE constraint compiles");
        this.Check(Math.abs(constraint(0, [0.5, 0.4]) - 10) < 1e-9,
                   "the constraint is in centimetres: " + constraint(0, [0.5, 0.4]));

        const path = Path.Join(Application.CacheDirectory,
                               "math-dae-test.pdf");
        const pages = Pdf.write(path, linear, this.engine);
        this.Check(pages >= 1, "the DAE PDF has a page");
        this.Check(File.Info(path).Size > 0, "the DAE PDF was written");
        File.Delete(path);

        const parsed = Document.parse(linear.toJSON());
        this.Eq(parsed.regions[0].dae, true);
    }

    testIncrementalEvaluation() {
        const document = this.doc();
        this.math(document, "k := 2");
        this.math(document, "other := 5");
        this.math(document, "k*3 =");
        document.regions.push({ type: "ode", expression: "-k*y",
                                x0: "0", y0: "1", x1: "1", steps: "40" });
        this.engine.evaluateDocument(document);
        this.Eq(document.regions[2].result, "6");
        const first = document.regions[3].result;
        this.Check(first.indexOf("y(1) = 0.1353") === 0, first);
        this.Eq(document.regions[3].samples.length, 41);
        this.Eq(Engine.evaluated, 4);
        this.Eq(Engine.reused, 0);

        document.regions[2].source = "k*4 =";
        this.engine.evaluateDocument(document);
        this.Eq(document.regions[2].result, "8");
        this.Eq(document.regions[3].result, first);
        this.Eq(document.regions[3].samples.length, 41);
        this.Eq(Engine.evaluated, 3);
        this.Eq(Engine.reused, 1);

        document.regions[1].source = "other := 6";
        this.engine.evaluateDocument(document);
        this.Eq(document.regions[2].result, "8");
        this.Eq(document.regions[3].result, first);
        this.Eq(Engine.evaluated, 2);
        this.Eq(Engine.reused, 2);

        document.regions[0].source = "k := 3";
        this.engine.evaluateDocument(document);
        this.Eq(document.regions[2].result, "12");
        this.Check(document.regions[3].result.indexOf("y(1) = 0.049787") === 0,
                   document.regions[3].result);
        this.Eq(Engine.reused, 0);

        document.precision = 4;
        this.engine.evaluateDocument(document);
        this.Eq(Engine.reused, 0);
        this.Check(document.regions[3].result.indexOf("y(1) = 0.04979") === 0,
                   document.regions[3].result);

        /* A definition used only in a constraint, a path or a level value is
         * part of the region's dependency key; editing it must invalidate. */
        const solve = { type: "solve", equations: "x = 1", variables: "x",
                        constraints: "x <= cap" };
        this.Check(Engine.regionNames(solve).indexOf("cap") >= 0,
                   "a constraint names a definition");
        const plot3d = {
            type: "plot3d", surfaces: [{ equation: "z = x" }],
            paths: [{ label: "C", x: "t", y: "t", z: "lim", t: ["0", "1"] }],
            panels: [{ kind: "levels", values: ["low", "high"], gradient: ["gx", "gy"] }]
        };
        const names = Engine.regionNames(plot3d);
        for (const name of ["lim", "low", "high", "gx", "gy"])
            this.Check(names.indexOf(name) >= 0,
                       "a 3D plot names " + name);
        const cutPlot = {
            type: "plot3d", surfaces: [{ kind: "parametric", x: "u", y: "v", z: "0",
                                         u: ["0", "1"], v: ["0", "1"], cut: "cutG" }],
            tangents: [{ at: ["tanP", "1"] }]
        };
        const cutNames = Engine.regionNames(cutPlot);
        this.Check(cutNames.indexOf("cutG") >= 0,
                   "a surface's G cut names a definition");
        this.Check(cutNames.indexOf("tanP") >= 0,
                   "a tangent point names a definition");

        const stale = { type: "math", source: "1 + 1 =", result: "2" };
        stale.evaluatedKey = Document.resultKey(stale);
        this.Check(!Document.isStale(stale), "a result matches its inputs");
        stale.source = "1 + 2 =";
        this.Check(Document.isStale(stale), "an edit makes the result old");
        delete stale.evaluatedKey;
        this.Check(!Document.isStale(stale),
                   "a region that was never evaluated is not marked");
    }

    testMathStyles() {
        const document = this.doc();
        this.Eq(document.mathStyles.variables.italic, true,
                "variables are italic by default");
        this.Eq(document.mathStyles.constants.italic, false,
                "constants are upright by default");
        this.Eq(Document.fontValue(document.mathStyles.variables),
                "STIX Italic 11");

        document.mathStyles.user["Vectors"] = {
            family: "STIX", size: 14, bold: true, italic: false
        };
        document.mathStyles.color = "#0055aa";
        document.mathStyles.multiplication = "times";
        const region = { type: "math", source: "a x + 2",
                         nameStyles: { x: "Vectors" },
                         numberStyles: { "2": "Vectors" } };
        document.regions.push(region);

        const style = Document.mathStyleFor(region, document.mathStyles);
        this.Eq(style.names.x, "Vectors");
        this.Eq(style.numbers["2"], "Vectors");
        const previousStyle = MathLayout.activeStyle;
        MathLayout.activeStyle = style;
        this.Eq(MathLayout.styleFont("variables", "x"), "STIX Bold 14");
        this.Eq(MathLayout.styleFont("constants", "2"), "STIX Bold 14");
        this.Eq(MathLayout.styleFont("variables", "a"), "STIX Two Math 11");
        MathLayout.activeStyle = previousStyle;

        const parsedFont = Document.styleFromFont("STIX Bold 14", null);
        this.Eq(parsedFont.family, "STIX");
        this.Eq(parsedFont.size, 14);
        this.Eq(parsedFont.bold, true);
        this.Eq(parsedFont.italic, false);

        const parsed = Document.parse(document.toJSON());
        this.Eq(parsed.mathStyles.color, "#0055aa");
        this.Eq(parsed.mathStyles.multiplication, "times");
        this.Eq(parsed.mathStyles.user["Vectors"].bold, true);
        this.Eq(parsed.mathStyles.user["Vectors"].size, 14);
        this.Eq(parsed.regions[0].nameStyles.x, "Vectors");
        this.Eq(parsed.regions[0].numberStyles["2"], "Vectors");
        this.Eq(parsed.mathStyles.variables.italic, true);

        /* the italic h is U+210E: U+1D455 is a hole in the block and drew
         * a missing-glyph box */
        this.Eq(MathLayout.mathItalic("h"), "\u210E");
        this.Eq(MathLayout.mathItalic("g"), "\u{1D454}");
        this.Eq(MathLayout.mathItalic("i"), "\u{1D456}");

        /* pi and infinity, spelled in ASCII, are drawn as their signs */
        const shown = (source) => {
            const box = MathLayout.layout(source, null, null);
            return (box.slots || []).filter((slot) => slot.kind === "leaf")
                .map((slot) => slot.text).join(" ");
        };
        this.Check(shown("sin(pi/6)").indexOf("π") >= 0, shown("sin(pi/6)"));
        this.Check(Mathml.node(MathAst.parse("pi")).indexOf("π") >= 0,
                   "MathML writes π");
    }

    /* A long summary line is broken after a comma outside brackets, so a
     * fit's standard errors and intervals stay inside the margin. */
    testWrapLines() {
        const line = "se = [0.1826654501, 0.05507570547], 95% = [[-0.2680242822, " +
                     "0.4480242822], [1.862051617, 2.077948383]], residual sd = 0.174164673";
        const lines = Pdf.wrapLines("short\n" + line, 499, 8);
        this.Eq(lines[0], "short");
        this.Check(lines.length >= 3, String(lines.length));
        const most = Math.floor(499 / (0.62 * 8));
        for (const piece of lines)
            this.Check(piece.length <= most, piece);
        this.Eq(lines[1], "se = [0.1826654501, 0.05507570547],");
        this.Check(lines[2].indexOf("  95% = ") === 0, lines[2]);
        this.Eq(lines.slice(1).map((piece) => piece.trim()).join(" "), line);
    }

    /* A solve block's equations and answer are set as formulas, a row per
     * root; an error or a line the layout cannot read stays text.  An ODE's
     * single equation is y′ = …; a system is written out. */
    testTypesetBlocks() {
        const styles = Document.defaultMathStyles();
        const rows = Pdf.solveRows({ type: "solve", equations: "x + y = 3\nx - y = 1",
                                     result: "x = 2, y = 1" }, styles);
        this.Eq(rows.map((row) => row.kind).join(" "), "math math answer");
        this.Eq(rows[2].pieces, ["x = 2", "y = 1"]);
        const roots = Pdf.solveRows({ type: "solve", equations: "x^2 = 4",
                                      result: "x = 2; x = -2" }, styles);
        this.Eq(roots.map((row) => row.kind).join(" "), "math answer answer");
        const failed = Pdf.solveRows({ type: "solve", equations: "x = 1 +",
                                       error: "no solution" }, styles);
        this.Eq(failed.map((row) => row.kind).join(" "), "code result");
        this.Check(Pdf.height({ type: "solve", equations: "x = 1",
                                result: "x = 1" }, 499, styles) > 30,
                   "the measure reads the rows");

        this.Eq(Pdf.odeEquation({ expression: "-y" }), "y′ = -y");
        this.Eq(Pdf.odeEquation({ expression: "-y", order: 2 }), "y″ = -y");
        this.Eq(Pdf.odeEquation({ expression: "y2, -y1" }), "");
        this.Eq(Pdf.odeEquation({ expression: "max(y, 1)" }), "y′ = max(y, 1)");
        this.Eq(Pdf.odeEquation({ dae: true, expression: "y" }), "");
        this.Check(Pdf.odeLift({ expression: "-y/(1 + x^2)", order: 2 }, styles) > 0,
                   "a fraction moves the curve down");
        this.Eq(Pdf.odeLift({ expression: "-y" }, styles), 0);
    }

    /* Units wear a style of their own only when the paper gives them one:
     * a unit after its number, under a quantity or after `to`; a name in
     * the same place that is no unit, or a unit name alone, stays a name. */
    testUnitStyle() {
        const document = this.doc();
        this.Check(document.mathStyles.units === undefined &&
                   document.mathStyles.unitColor === undefined,
                   "a new paper has no unit style");
        this.Check(document.toJSON().indexOf("unitColor") < 0,
                   "and does not write one");

        const marked = (source) => {
            const names = [];
            for (const node of MathLayout.unitNodesOf(MathAst.parse(source)))
                names.push(node.name);
            return names.join(" ");
        };
        this.Eq(marked("F := 3 kg m/s^2"), "kg m s");
        this.Eq(marked("v := 60 km/h to m/s ="), "km h m s");
        this.Eq(marked("x := 2 μm + 5 kV"), "μm kV");
        this.Eq(marked("p := 3 hPa + 2 fPa"), "hPa fPa");
        this.Check(MathAst.isUnitName("zPa") && MathAst.isUnitName("fm") &&
                   MathAst.isUnitName("hPa"),
                   "every SI prefix is a unit on the sheet");
        this.Check(Latex.tree(MathAst.parse("3 hPa")).indexOf("\\mathrm{hPa}") > 0,
                   Latex.tree(MathAst.parse("3 hPa")));
        this.Eq(marked("m * g + 3 x"), "", "a lone name or a factor is no unit");

        document.mathStyles.units = { family: "STIX Two Math", size: 11,
                                      bold: false, italic: false };
        document.mathStyles.unitColor = "#1a5fb4";
        const parsed = Document.parse(document.toJSON());
        this.Eq(parsed.mathStyles.units.italic, false);
        this.Eq(parsed.mathStyles.unitColor, "#1a5fb4");

        /* a two-letter unit is upright in the Units style; a two-letter
         * name keeps the italic face of Variables */
        const fontOf = (style, source, name) => {
            const box = MathLayout.layout(source, null, style);
            for (const slot of box.slots || [])
                if (slot.node && slot.node.name === name)
                    return slot.font || "";
            return "";
        };
        const style = Document.mathStyleFor(null, parsed.mathStyles);
        this.Check(fontOf(style, "x := ab + 2 kg", "kg").indexOf("Italic") < 0,
                   fontOf(style, "x := ab + 2 kg", "kg"));
        this.Check(fontOf(style, "x := ab + 2 kg", "ab").indexOf("Italic") > 0,
                   fontOf(style, "x := ab + 2 kg", "ab"));
        const plain = Document.mathStyleFor(null, document.mathStyles);
        delete plain.units;
        delete plain.unitColor;
        this.Check(fontOf(plain, "x := ab + 2 kg", "kg").indexOf("Italic") > 0,
                   "without a Units style a unit is drawn as a name");
        this.Check(MathLayout.unitNodes === null,
                   "the marks do not outlive the layout");
    }

    testDocumentProperties() {
        const document = this.doc();
        this.Eq(document.page.width, 595.28);
        this.Eq(document.page.height, 841.89);
        this.Eq(Document.millimetersFromPoints(document.page.width), 210);
        this.Eq(Document.millimetersFromPoints(document.page.height), 297);
        /* A paper saved with whole points reads as the exact A4, a custom
         * size keeps its own, and a margin in millimetres comes back as
         * written. */
        this.Eq(Document.pageValue({ size: "a4", width: 595, height: 842 }).width, 595.28);
        this.Eq(Document.pageValue({ size: "a4", orientation: "landscape",
                                     width: 842, height: 595 }).height, 595.28);
        this.Eq(Document.pageValue({ size: "custom", width: 500, height: 700 }).width, 500);
        this.Eq(Document.millimetersFromPoints(Document.marginsValue(
            { top: Document.pointsFromMillimeters(15) }).top), 15);
        this.Eq(Document.pageSize("a3").width, 841.89);
        this.Eq(Document.pageSize("a5").width, 419.53);
        this.Eq(document.margin, 48, "the old single margin reads as the left one");

        document.margin = 72;
        this.Eq(document.margins.top, 72);
        this.Eq(document.margins.left, 72);

        document.page = { size: "letter", orientation: "landscape",
                          width: 792, height: 612 };
        document.margins = { top: 30, right: 40, bottom: 50, left: 60 };
        document.header = { enabled: true, text: "{title} / {page}",
                            align: "center" };
        document.footer = { enabled: true, text: "{page}/{pages}",
                            align: "right" };
        document.grid = { show: true, size: 12 };

        const parsed = Document.parse(document.toJSON());
        this.Eq(parsed.page.width, 792);
        this.Eq(parsed.page.height, 612);
        this.Eq(parsed.page.orientation, "landscape");
        this.Eq(parsed.margins.top, 30);
        this.Eq(parsed.margins.right, 40);
        this.Eq(parsed.margins.bottom, 50);
        this.Eq(parsed.margins.left, 60);
        this.Eq(parsed.header.align, "center");
        this.Eq(parsed.footer.text, "{page}/{pages}");
        this.Eq(parsed.grid.show, true);
        this.Eq(parsed.grid.size, 12);
        this.Eq(parsed.marginGuides, false, "the margins are hidden by default");
        document.marginGuides = true;
        this.Eq(Document.parse(document.toJSON()).marginGuides, true);
        this.Eq(Document.parse(JSON.stringify({ format: "bintana-mathpaper/1",
                                                regions: [] })).marginGuides, false);
        this.Eq(Document.pageText("{title} p{page}/{pages}", parsed, 2, 5),
                "Test p2/5");
        this.Eq(Document.pointsFromMillimeters(25.4), 72);
        this.Eq(Document.millimetersFromPoints(72), 25.4);
        this.Eq(Document.pointsFromMillimeters(5), 14.17);

        const map = Pdf.pageMap(parsed);
        this.Eq(map.width, 792);
        this.Eq(map.height, 612);
        this.Eq(map.margins.left, 60);
        this.Eq(map.margins.right, 40);
        this.Eq(map.usable, 612 - 30 - 50);
    }

    /* Header and footer start on their own pages; pages before are a cover
     * or front matter while page numbers stay physical. */
    testHeaderFooterPages() {
        const document = this.doc();
        Document.addPage(document);
        Document.addPage(document);
        Document.addPage(document);
        document.header = { enabled: true, text: "{title} / {page}",
                            align: "right" };
        document.footer = { enabled: true, text: "Page {page} of {pages}",
                            align: "center" };
        document.headerFromPage = 4;
        document.footerFromPage = 3;
        document.regions.push({
            type: "text", source: "Custom {page}", style: "body",
            page: 1, x: 48, y: 30, width: 200, height: 20, repeat: true
        });
        const parsed = Document.parse(document.toJSON());
        this.Eq(parsed.headerFromPage, 4, "the header start round-trips");
        this.Eq(parsed.footerFromPage, 3, "the footer start round-trips");
        this.Eq(Document.headerFromPageValue(0), 1);
        this.Eq(Document.headerFromPageValue("text"), 1);
        this.Eq(Document.headerFromPageValue(99999), 9999);
        this.Eq(Document.showsHeaderOn(parsed, 3), false);
        this.Eq(Document.showsHeaderOn(parsed, 4), true);
        this.Eq(Document.showsFooterOn(parsed, 2), false);
        this.Eq(Document.showsFooterOn(parsed, 3), true);
        this.Eq(Document.pageText("{title} p{page}/{pages}", parsed, 3, 4),
                "Test p3/4", "page numbers are physical");

        const texts = (page) => {
            const out = [];
            const p = {
                set Color(value) { }, set LineWidth(value) { },
                set Font(value) { },
                Push() { }, Pop() { },
                Translate() { }, Scale() { }, Rotate() { },
                ClipRectangle() { }, MoveTo() { }, LineTo() { }, Stroke() { },
                TextWidth(text) { return String(text).length * 10; },
                TextHeight() { return 20; },
                Text(text) { out.push(text); }
            };
            Pdf.drawPage(p, parsed, page, 600, 850, this.engine);
            return out;
        };
        const cover = texts(1);
        const blank = texts(2);
        const index = texts(3);
        const content = texts(4);
        this.Check(cover.indexOf("Test / 1") < 0 &&
                   cover.indexOf("Page 1 of 4") < 0 &&
                   cover.indexOf("Custom 1") >= 0,
                   "the cover drops header and footer but keeps the repeated text: " +
                   cover.join(" | "));
        this.Check(blank.indexOf("Test / 2") < 0 &&
                   blank.indexOf("Page 2 of 4") < 0,
                   "the blank page drops header and footer: " +
                   blank.join(" | "));
        this.Check(index.indexOf("Test / 3") < 0 &&
                   index.indexOf("Page 3 of 4") >= 0 &&
                   index.indexOf("Custom 3") >= 0,
                   "the index has only its footer: " + index.join(" | "));
        this.Check(content.indexOf("Test / 4") >= 0 &&
                   content.indexOf("Page 4 of 4") >= 0,
                   "page 4 has header and footer: " + content.join(" | "));
    }

    /* Numbering can start on a later page with a chosen first number;
     * pages before it skip page-number placeholders while title-only
     * header/footer text still shows. */
    testPageNumberStart() {
        const document = this.doc();
        for (let i = 0; i < 4; i++)
            Document.addPage(document);
        document.header = { enabled: true, text: "{title} / {page}",
                            align: "right" };
        document.footer = { enabled: true, text: "Page {page} of {pages}",
                            align: "center" };
        document.pageNumberFrom = 3;
        document.pageNumberStart = 1;
        document.regions.push({
            type: "text", source: "Custom {page}", style: "body",
            page: 1, x: 48, y: 30, width: 200, height: 20, repeat: true
        });
        const parsed = Document.parse(document.toJSON());
        this.Eq(parsed.pageNumberFrom, 3, "the numbering start round-trips");
        this.Eq(parsed.pageNumberStart, 1, "the first number round-trips");
        this.Eq(Document.pageNumberFromValue(0), 1);
        this.Eq(Document.pageNumberFromValue("text"), 1);
        this.Eq(Document.pageNumberFromValue(99999), 9999);
        this.Eq(Document.pageNumberStartValue(-1), 0);
        this.Eq(Document.pageNumberStartValue("text"), 1);
        this.Eq(Document.pageNumberStartValue(99999), 9999);
        this.Eq(Document.pageText("{title} p{page}/{pages}", parsed, 3, 5),
                "Test p1/3", "page 3 is number 1 of 3 numbered pages");
        this.Eq(Document.pageText("{title} p{page}/{pages}", parsed, 5, 5),
                "Test p3/3");
        this.Eq(Document.showsPageNumberOn(parsed, 2), false);
        this.Eq(Document.showsPageNumberOn(parsed, 3), true);
        this.Check(Document.hasPageNumberPlaceholder("x {page}") &&
                   Document.hasPageNumberPlaceholder("x {pages}") &&
                   !Document.hasPageNumberPlaceholder("x {title}"));

        const texts = (page) => {
            const out = [];
            const p = {
                set Color(value) { }, set LineWidth(value) { },
                set Font(value) { },
                Push() { }, Pop() { },
                Translate() { }, Scale() { }, Rotate() { },
                ClipRectangle() { }, MoveTo() { }, LineTo() { }, Stroke() { },
                TextWidth(text) { return String(text).length * 10; },
                TextHeight() { return 20; },
                Text(text) { out.push(text); }
            };
            Pdf.drawPage(p, parsed, page, 600, 850, this.engine);
            return out;
        };
        const cover = texts(1);
        const front = texts(2);
        const index = texts(3);
        const last = texts(5);
        this.Check(cover.indexOf("Test / -1") < 0 &&
                   cover.indexOf("Page -1 of 3") < 0 &&
                   cover.indexOf("Custom -1") < 0,
                   "before numbering, page-number text is skipped: " +
                   cover.join(" | "));
        this.Check(front.indexOf("Page 0 of 3") < 0 &&
                   front.indexOf("Custom 0") < 0,
                   "page 2 also skips page numbers: " + front.join(" | "));
        this.Check(index.indexOf("Test / 1") >= 0 &&
                   index.indexOf("Page 1 of 3") >= 0 &&
                   index.indexOf("Custom 1") >= 0,
                   "page 3 prints 1 of 3: " + index.join(" | "));
        this.Check(last.indexOf("Test / 3") >= 0 &&
                   last.indexOf("Page 3 of 3") >= 0 &&
                   last.indexOf("Custom 3") >= 0,
                   "page 5 prints 3 of 3: " + last.join(" | "));
        this.Check(Pdf.repeatedRegion(parsed.regions[0], parsed, 2, 5) === null,
                   "repeated page-number text is hidden before numbering");
        this.Eq(Pdf.repeatedRegion(parsed.regions[0], parsed, 3, 5).source,
                "Custom 1");
        parsed.header.text = "{title}";
        parsed.footer.text = "Footer";
        const titled = texts(1);
        this.Check(titled.indexOf("Test") >= 0 &&
                   titled.indexOf("Footer") >= 0,
                   "header/footer text without page placeholders still shows: " +
                   titled.join(" | "));
    }

    testTextStyles() {
        const document = this.doc();
        this.Eq(document.textStyles.body.size, 11);
        this.Eq(document.textStyles.heading.size, 16);
        this.Eq(document.textStyles.title.size, 20);

        document.textStyles.body = { family: "Cantarell", size: 13,
                                     bold: false, italic: false };
        document.textStyles.heading = { family: "Cantarell", size: 18,
                                        bold: true, italic: false };
        document.textStyles.title = { family: "Cantarell", size: 24,
                                      bold: true, italic: false };
        document.textStyles.code = { base: "body", family: "Monospace",
                                     size: 12 };
        document.textStyles.derived = { base: "heading" };
        const parsed = Document.parse(document.toJSON());
        this.Eq(Document.textStyleOf(parsed, "title").size, 24);
        this.Eq(Document.textStyleOf(parsed, "body").size, 13);
        this.Eq(Document.textStyleOf(parsed, "code").family, "Monospace");
        this.Eq(Document.textStyleOf(parsed, "code").size, 12);
        this.Eq(Document.textStyleOf(parsed, "derived").size, 18);
        this.Eq(Document.textStyleOf(parsed, "derived").bold, true);
        this.Check(Document.textStyleNames(parsed.textStyles)
                   .indexOf("code") >= 0,
                   "a made style is listed");

        /* the built-in styles derive from the three fonts, so they follow a
         * paper that changes Body or Heading, and a made style cannot take
         * their names */
        const built = Document.textStyleNames(parsed.textStyles);
        for (const name of ["subtitle", "subheading", "caption", "quote",
                            "note", "code"])
            this.Check(built.indexOf(name) >= 0, name + " is listed");
        this.Eq(Document.textStyleOf(parsed, "subheading").size, 13);
        this.Eq(Document.textStyleOf(parsed, "subheading").bold, true);
        this.Eq(Document.textStyleOf(parsed, "quote").italic, true);
        this.Eq(Document.textStyleOf(parsed, "quote").family, "Cantarell");
        this.Eq(Document.textStyleOf(parsed, "caption").size, 9);
        this.Eq(Document.textStyleOf(parsed, "note").size, 9.5);
        this.Eq(Document.customTextStyleName("caption"), "");
        this.Eq(Document.customTextStyleName("Margin"), "Margin");
        const fresh = Document.parse(new Document("Fresh").toJSON());
        this.Eq(Document.textStyleOf(fresh, "subtitle").size, 14);
        this.Eq(Document.textStyleOf(fresh, "subtitle").italic, true);

        /* the built-ins are listed with each title next to its subtitle */
        this.Eq(built.slice(0, 5).join(","), "title,subtitle,heading,subheading,body");

        this.Eq(Document.textStyleLabel("subtitle"), "Subtitle");
        this.Eq(Document.textStyleLabel("Margin"), "Margin");

        const body = { type: "text", source: "A line", style: "body" };
        const title = { type: "text", source: "A line", style: "title" };
        this.Check(Pdf.height(title, 499, undefined, parsed.textStyles) >
                   Pdf.height(body, 499, undefined, parsed.textStyles),
                   "the title style takes more room");

        const centered = { type: "text", source: "Centered", style: "body",
                           align: "center" };
        document.regions.push(centered);
        const aligned = Document.parse(document.toJSON());
        this.Eq(aligned.regions[0].align, "center");
        this.Eq(Document.textAlign("right"), "right");
        this.Eq(Document.textAlign("nonsense"), "left");
    }

    testTitleRegion() {
        const document = this.doc();
        document.title = "A paper";
        this.math(document, "x := 1");
        const title = Document.ensureTitleRegion(document);
        this.Eq(title.style, "title");
        this.Eq(title.source, "A paper");
        this.Eq(document.regions[0], title);
        /* The title is inside the top margin's edge, not in the margin with
         * the header and its rule. */
        const margins = Document.marginsOf(document);
        this.Eq(title.y, margins.top);
        this.Eq(Document.contentTop(document), margins.top,
                "content starts at the top margin, with the title");
        this.Eq(Document.titleText(document), "A paper");

        /* A paper saved with the old title at y 10 moves it down, and what
         * started under it moves just enough not to sit under it. */
        const old = this.doc();
        old.regions.push({ type: "text", source: "Old", style: "title",
                           page: 1, x: margins.left, y: 10, width: 499,
                           height: 46 });
        old.regions.push({ type: "math", source: "a := 1", page: 1,
                           x: margins.left, y: 58, width: 200, height: 34 });
        old.regions.push({ type: "math", source: "b := 2", page: 1,
                           x: margins.left, y: 120, width: 200, height: 34 });
        old.regions.push({ type: "math", source: "c := 3", page: 2,
                           x: margins.left, y: 58, width: 200, height: 34 });
        Document.ensureTitleRegion(old);
        const moved = old.regions[0];
        this.Eq(moved.y, margins.top);
        this.Eq(old.regions[1].y, moved.y + moved.height + 6);
        this.Eq(old.regions[2].y - old.regions[1].y, 62,
                "the objects below keep their spacing");
        this.Eq(old.regions[3].y, 58, "page 2 is not touched");
        Document.ensureTitleRegion(old);
        this.Eq(old.regions[1].y, moved.y + moved.height + 6,
                "a placed title is not moved twice");

        const parsed = Document.parse(document.toJSON());
        this.Eq(parsed.regions[0].style, "title");
        this.Eq(parsed.regions[0].source, "A paper");
        this.Eq(Document.titleText(parsed), "A paper");
        this.Eq(this.doc().grid.size, 5,
                "squared paper is 5 mm by default");
    }

    testMultiplicationDisplay() {
        const dot = Document.mathStylesValue(
            Document.defaultMathStyles());
        const space = Document.mathStylesValue(
            Document.defaultMathStyles());
        const times = Document.mathStylesValue(
            Document.defaultMathStyles());
        space.multiplication = "space";
        times.multiplication = "times";
        const dotBox = MathLayout.layout("a*b", undefined, dot);
        const spaceBox = MathLayout.layout("a*b", undefined, space);
        const timesBox = MathLayout.layout("a*b", undefined, times);
        this.Eq(dotBox.positions.length, 3);
        this.Eq(timesBox.positions.length, 3);
        this.Eq(spaceBox.positions.length, 2);
        this.Check(dotBox.w !== spaceBox.w, "the thin space is narrower");
        this.Check(timesBox.w !== dotBox.w ||
                   timesBox.children[1].text !== dotBox.children[1].text,
                   "the times sign differs from the dot");
    }

    testGreekAndImaginary() {
        this.Eq(MathEdit.greekLetter("f"), "φ");
        this.Eq(MathEdit.greekLetter("F"), "Φ");
        this.Eq(MathEdit.greekLetter("q"), "θ");
        this.Eq(MathEdit.greekLetter("v"), "");
        this.Eq(MathEdit.greekLetter("1"), "");

        const document = this.doc();
        this.math(document, "1j =");
        this.math(document, "2.5j =");
        this.math(document, "1j + 1j =");
        this.engine.evaluateDocument(document);
        this.Eq(document.regions[0].result, "i");
        this.Eq(document.regions[1].result, "2.5i");
        this.Eq(document.regions[2].result, "2i");
    }

    testPrecision() {
        const document = this.doc();
        document.precision = 4;
        this.math(document, "sqrt(2) =");
        this.math(document, "1/3 =");
        document.regions.push({ type: "solve", equations: "3*x = 1",
                                variables: "x" });
        document.regions.push({ type: "ode", expression: "-y", x0: "0",
                                y0: "1", x1: "2", steps: "40" });
        this.engine.evaluateDocument(document);
        this.Eq(document.regions[0].result, "1.414");
        this.Eq(document.regions[1].result, "0.3333");
        this.Eq(document.regions[2].result, "x = 0.3333");
        this.Check(document.regions[3].result.indexOf("y(2) = 0.1353") === 0,
                   document.regions[3].result);

        const parsed = Document.parse(document.toJSON());
        this.Eq(parsed.precision, 4);
        document.precision = 10;
        this.engine.evaluateDocument(document);
        this.Eq(document.regions[1].result, "0.3333333333");
    }

    testDaeInitialization() {
        const exact = this.doc();
        exact.regions.push({
            type: "ode", dae: true,
            expression: "y1' = -y2\n0 = y1 + y2 - 1",
            x0: "0", y0: "0.5, 0.5", x1: "1", steps: "100"
        });
        this.engine.evaluateDocument(exact);
        this.Eq(exact.regions[0].error, "");
        this.Eq(exact.regions[0].initialNote, "");

        const projected = this.doc();
        projected.regions.push({
            type: "ode", dae: true,
            expression: "y1' = -y2\n0 = y1 + y2 - 1",
            x0: "0", y0: "0, 0", x1: "1", steps: "100"
        });
        this.engine.evaluateDocument(projected);
        this.Eq(projected.regions[0].error, "");
        this.Eq(projected.regions[0].result, exact.regions[0].result);
        this.Check(projected.regions[0].initialNote.indexOf("y1 = 0.5") > 0,
                   projected.regions[0].initialNote);
        this.Check(projected.regions[0].initialNote.indexOf("y2 = 0.5") > 0,
                   projected.regions[0].initialNote);

        const algebraicAdaptive = this.doc();
        algebraicAdaptive.regions.push({
            type: "ode", dae: true,
            expression: "y1' = y2\n0 = y1 + y2 - 1",
            x0: "0", y0: "0, 1", x1: "1", steps: "20",
            tolerance: "1e-6", event: "y2' + 0.5"
        });
        this.engine.evaluateDocument(algebraicAdaptive);
        this.Eq(algebraicAdaptive.regions[0].error, "");
        this.Check(algebraicAdaptive.regions[0].xmax > 0.69 &&
                   algebraicAdaptive.regions[0].xmax < 0.70,
                   "the adaptive algebraic derivative event is near ln(2)");

        const pendulum = this.doc();
        pendulum.regions.push({
            type: "ode", dae: true,
            expression: "y1' = y3\ny2' = y4\ny3' = y5*y1\n" +
                        "y4' = y5*y2 - 9.81\n0 = y1^2 + y2^2 - 1",
            x0: "0", y0: "1.1, 0, 0, 0, 0", x1: "1", steps: "100"
        });
        this.engine.evaluateDocument(pendulum);
        this.Eq(pendulum.regions[0].error, "");
        this.Check(pendulum.regions[0].initialNote.indexOf("y1 = 1") > 0,
                   pendulum.regions[0].initialNote);

        const consistent = this.doc();
        consistent.regions.push({
            type: "ode", dae: true,
            expression: "y1' = y3\ny2' = y4\ny3' = y5*y1\n" +
                        "y4' = y5*y2 - 9.81\n0 = y1^2 + y2^2 - 1",
            x0: "0", y0: "1, 0, 0, 0, 0", x1: "1", steps: "100"
        });
        this.engine.evaluateDocument(consistent);
        this.Eq(consistent.regions[0].error, "");
        this.Eq(pendulum.regions[0].result, consistent.regions[0].result);
        const pendulumLast = pendulum.regions[0].series[0].length - 1;
        const pendulumX = pendulum.regions[0].series[0][pendulumLast];
        const pendulumY = pendulum.regions[0].series[1][pendulumLast];
        this.Check(Math.abs(pendulumX * pendulumX +
                            pendulumY * pendulumY - 1) < 1e-8,
                   "the pendulum stays on its constraint");

        const impossible = this.doc();
        impossible.regions.push({
            type: "ode", dae: true,
            expression: "y1' = y2\n0 = y1^2 + 1",
            x0: "0", y0: "0, 0", x1: "1", steps: "100"
        });
        this.engine.evaluateDocument(impossible);
        this.Check(impossible.regions[0].error.indexOf("do not satisfy") >= 0,
                   impossible.regions[0].error);
        this.Eq(impossible.regions[0].result, "");

        const path = Path.Join(Application.CacheDirectory,
                               "math-dae-initial-test.pdf");
        const pages = Pdf.write(path, projected, this.engine);
        this.Check(pages >= 1, "the adjusted DAE PDF has a page");
        this.Check(File.Info(path).Size > 0,
                   "the adjusted DAE PDF was written");
        File.Delete(path);

        const parsed = Document.parse(projected.toJSON());
        this.Check(parsed.regions[0].initialNote === undefined,
                   "the adjustment is computed, not saved");
    }

    testOdeHigherSystem() {
        const document = this.doc();
        document.regions.push({
            type: "ode", order: 2, expression: "-y1\n-4*y2",
            x0: "0", y0: "1, 1", dy0: "0, 0",
            x1: "1.57079632679", steps: "200"
        });
        this.engine.evaluateDocument(document);
        this.Eq(document.regions[0].error, "");
        const result = document.regions[0].result;
        this.Check(result.indexOf("y1(1.570796327) = ") === 0, result);
        this.Check(result.indexOf("y1'(1.570796327) = -1") > 0, result);
        this.Check(result.indexOf("y2(1.570796327) = -1") > 0, result);
        this.Check(result.indexOf("y2'(1.570796327) = ") > 0, result);
        this.Eq(document.regions[0].legend[0], "y1");
        this.Eq(document.regions[0].legend[1], "y1'");
        this.Eq(document.regions[0].legend[2], "y2");
        this.Eq(document.regions[0].legend[3], "y2'");

        const parsed = Document.parse(document.toJSON());
        this.Eq(parsed.regions[0].order, 2);
        this.Eq(parsed.regions[0].dy0, "0, 0");
    }

    testOdePdf() {
        const document = this.doc();
        document.regions.push({
            type: "ode", expression: "-y", x0: "0", y0: "1",
            x1: "1", steps: "40", tolerance: "1e-8", event: "y - 0.5"
        });
        this.engine.evaluateDocument(document);
        this.Eq(document.regions[0].error, "");
        this.Check(document.regions[0].result.indexOf("(event)") > 0,
                   document.regions[0].result);
        const path = Path.Join(Application.CacheDirectory, "math-ode-test.pdf");
        const pages = Pdf.write(path, document, this.engine);
        this.Check(pages >= 1, "the ODE PDF has a page");
        this.Check(File.Info(path).Size > 0, "the ODE PDF was written");
        File.Delete(path);

        const atStart = this.doc();
        atStart.regions.push({
            type: "ode", expression: "-y", x0: "0", y0: "1",
            x1: "1", steps: "20", event: "y - 1"
        });
        this.engine.evaluateDocument(atStart);
        this.Eq(atStart.regions[0].samples.length, 1);
        const startPath = Path.Join(Application.CacheDirectory,
                                    "math-ode-start-test.pdf");
        const startPages = Pdf.write(startPath, atStart, this.engine);
        this.Check(startPages >= 1, "the point event PDF has a page");
        this.Check(File.Info(startPath).Size > 0,
                   "the point event PDF was written");
        File.Delete(startPath);
    }

    /* A comma separates arguments on every desktop: with a decimal-comma
     * locale the engine read `log(8, 2)` as `ln(8.2)` and `min(1.5, 2)` as
     * 1.52, silently. */
    testArgumentsAreLocaleFree() {
        const document = this.doc();
        this.math(document, "log(8, 2) =");
        this.math(document, "min(1.5, 2) =");
        this.math(document, "mod(7, 3) =");
        this.engine.evaluateDocument(document);
        this.Eq(document.regions[0].result, "3");
        this.Eq(document.regions[1].result, "1.5");
        this.Eq(document.regions[2].result, "1");
    }

    testCatalog() {
        const functions = Catalog.functions;
        this.Check(functions.length > 50, String(functions.length));
        const document = this.doc();
        for (let i = 0; i < functions.length; i++)
            this.math(document, functions[i].example + " =");
        const units = Catalog.units;
        for (let i = 0; i < units.length; i++)
            this.math(document, "1 " + units[i].symbol + " =");
        this.engine.evaluateDocument(document);
        for (let i = 0; i < functions.length; i++) {
            const fn = functions[i];
            const region = document.regions[i];
            this.Check(!region.error && region.result &&
                       region.result.indexOf("\"") < 0,
                       fn.name + ": " + (region.error || region.result));
            if (fn.answer !== null)
                this.Check(String(region.result).indexOf(fn.answer) >= 0,
                           fn.name + ": " + region.result + ", want " + fn.answer);
            const node = MathAst.parse(fn.template.split(Catalog.Hole).join("2"));
            this.Check(node && node.type === "call" || fn.name === "solve",
                       fn.name + " template " + fn.template);
        }
        for (let i = 0; i < units.length; i++) {
            const region = document.regions[functions.length + i];
            this.Check(!region.error && region.result &&
                       region.result.indexOf("\"") < 0,
                       units[i].symbol + ": " + (region.error || region.result));
        }

        /* Every palette template parses once its slots are filled. */
        const groups = Catalog.palette;
        let templates = 0;
        for (let g = 0; g < groups.length; g++) {
            for (let k = 0; k < groups[g].buttons.length; k++) {
                const insert = groups[g].buttons[k].insert;
                if (insert[0] === "@")
                    continue;
                templates++;
                this.Check(MathAst.parse(insert.split(Catalog.Hole).join("2")) !== null,
                           groups[g].name + " " + insert);
            }
        }
        this.Check(templates > 40, String(templates));
        const names = groups.map((group) => group.name);
        for (const name of ["Boolean", "Programming", "Symbolic", "Multivariable"])
            this.Check(names.indexOf(name) >= 0, "palette group " + name);
        const group = (name) => groups[names.indexOf(name)].buttons
            .map((button) => button.insert).join(",");
        this.Eq(group("Boolean"), "■ ∧ ■,■ ∨ ■,not(■)");
        this.Check(group("Programming").indexOf("if(■, ■, ■)") === 0,
                   group("Programming"));
        this.Eq(group("Symbolic"), "factor(■),simplify(■),expand(■),commondenominator(■)");
        this.Check(StepSource.engine("commondenominator(1/x + 1/y)") === "normal(1 / x + 1 / y)",
                   "commondenominator reaches GiAC as normal");
        this.Check(group("Multivariable").indexOf("dirderiv(■, [x, y], [a, b], [u, v])") === 0,
                   group("Multivariable"));
        this.Check(group("Multivariable").indexOf("tangentplane(■ = ■, [x, y, z], [a, b, c])") >= 0,
                   group("Multivariable"));

        /* An editing action starts a new formula in its own shape. */
        let shapes = 0;
        for (let g = 0; g < groups.length; g++)
            for (let k = 0; k < groups[g].buttons.length; k++) {
                const shape = Catalog.templateOf(groups[g].buttons[k].insert);
                if (shape === null)
                    continue;
                shapes++;
                this.Check(MathAst.parse(shape.split(Catalog.Hole).join("2")) !== null,
                           "shape " + shape);
            }
        this.Check(shapes > templates, String(shapes));
        this.Eq(Catalog.templateOf("@fraction"), "■/■");
        this.Eq(Catalog.templateOf("@define"), null);

        this.Eq(Catalog.findFunctions("logarithm").map((fn) => fn.name).join(","),
                "ln,log,log10,log2");
        this.Eq(Catalog.findUnits("", "Mass").length, 14);
        this.Eq(Catalog.findUnits("pascal").length, 4);
    }

    /* A palette or Insert Function template placed in a formula. */
    testPlaceTemplate() {
        const hole = Catalog.Hole;
        const empty = MathEdit.empty();
        let placed = MathEdit.placeTemplate(empty, empty, "sin(■)", hole);
        this.Eq(placed.root.type, "call");
        this.Eq(placed.cursor.type, "empty");
        this.Eq(MathAst.source(placed.root), "sin()");

        /* A selection goes into the first slot. */
        let root = MathAst.parse("x + 1");
        placed = MathEdit.placeTemplate(root, root.left, "sin(■)", hole);
        this.Eq(MathAst.source(placed.root), "sin(x) + 1");

        /* A unit after a number multiplies it. */
        root = MathAst.parse("3");
        placed = MathEdit.placeTemplate(root, root, "kg", hole);
        this.Eq(MathAst.source(placed.root), "3 kg");
        this.Eq(placed.cursor.name, "kg");

        /* Two slots: the second stays empty for the caret. */
        root = MathAst.parse("8");
        placed = MathEdit.placeTemplate(root, root, "log(■, ■)", hole);
        this.Eq(MathAst.source(placed.root), "log(8, )");
        this.Eq(placed.cursor, placed.root.args[1]);

        /* A comparison and a matrix of slots. */
        placed = MathEdit.placeTemplate(empty, empty, "■ ≤ ■", hole);
        this.Eq(placed.root.type, "binary");
        placed = MathEdit.placeTemplate(empty, empty, "[■, ■; ■, ■]", hole);
        this.Eq(placed.root.type, "matrix");
        this.Eq(placed.cursor, placed.root.rows[0][0]);
    }

    /* A formula or a paragraph laid out to the right margin still moves
     * right: it gives up the width it does not draw in. */
    testMoveRegion() {
        const page = { width: 595, height: 842 };
        const region = { type: "math", source: "x", page: 1,
                         x: 64, y: 100, width: 467, height: 30 };
        const from = { x: 64, y: 100, width: 467 };
        Document.moveRegion(region, from, 300, 20, page, 80);
        this.Eq(region.x, 364);
        this.Eq(region.y, 120);
        this.Eq(region.width, 231);            // to the page's edge
        Document.moveRegion(region, from, 1000, 0, page, 80);
        this.Eq(region.x, 515);                // its ink still on the page
        this.Eq(region.width, 80);
        Document.moveRegion(region, from, -10, 0, page, 80);
        this.Eq(region.width, 467);            // all of it back with room
        /* A plot keeps its width and stops at the edge. */
        const plot = { type: "plot", page: 1, x: 64, y: 100, width: 300, height: 200 };
        Document.moveRegion(plot, { x: 64, y: 100, width: 300 }, 1000, 1000, page, 300);
        this.Eq(plot.x, 295);
        this.Eq(plot.y, 642);
        this.Eq(plot.width, 300);

        const styles = Document.defaultTextStyles();
        const short = Pdf.textNaturalWidth({ type: "text", source: "Hello", style: "body" }, styles);
        const two = Pdf.textNaturalWidth({ type: "text", source: "Hello\nHello, world", style: "body" }, styles);
        this.Check(short > 10 && short < 60, String(short));
        this.Check(two > short, two + " > " + short);
        this.Check(Pdf.textNaturalWidth({ type: "text", rich: true, source: "- Hello",
                                          style: "body" }, styles) >= short + Pdf.bulletIndent,
                   "a list item's indent counts");
    }

    /* A region moved near a margin or another region's edge settles on it. */
    testSnapMove() {
        const context = {
            page: { width: 595.28, height: 841.89 },
            margins: { top: 48, right: 48, bottom: 48, left: 48 },
            threshold: 6, gap: 8, grid: 0,
            others: [{ x: 120, y: 200, width: 100, height: 30 }]
        };
        const box = (x, y) => ({ x: x, y: y, width: 80, height: 20 });
        /* The left margin reaches twice as far as an edge: it resists. */
        let s = Document.snapMove(box(58, 400), context);
        this.Eq(s.x, 48);
        this.Eq(s.guides[0].axis, "x");
        this.Eq(s.guides[0].at, 48);
        s = Document.snapMove(box(62, 400), context);
        this.Eq(s.x, 62, "beyond the margin's reach the region is free");
        /* The right margin takes the right edge. */
        s = Document.snapMove(box(595.28 - 48 - 80 - 9, 400), context);
        this.Eq(s.x, 595.28 - 48 - 80);
        /* Another region's left edge, and in its column the places just
         * below and above it -- never its top, which would overlap. */
        s = Document.snapMove(box(123, 241), context);
        this.Eq(s.x, 120);
        this.Eq(s.y, 238, "just below it, a gap apart");
        this.Eq(s.guides.length, 2);
        s = Document.snapMove(box(124, 168), context);
        this.Eq(s.y, 172, "just above it");
        s = Document.snapMove(box(124, 198), context);
        this.Check(s.y !== 200, "a region in its column does not take its top");
        /* Beside it, the tops line up. */
        s = Document.snapMove(box(330, 197), context);
        this.Eq(s.y, 200);
        /* The right edges line up. */
        s = Document.snapMove(box(143, 400), context);
        this.Eq(s.x, 140);
        /* The top margin's line is the one content line for every region;
         * there is no hidden line ten points below it. */
        s = Document.snapMove(box(300, 50), context);
        this.Eq(s.y, 48, "the top margin's line");
        s = Document.snapMove(box(300, 58), context);
        this.Eq(s.y, 48, "the old content offset is not a guide");
        s = Document.snapMove(box(300, 64), context);
        this.Eq(s.y, 64, "beyond the margin's reach the region is free");
        /* A region dragged to the corner meets both margin lines. */
        s = Document.snapMove(box(55, 50), context);
        this.Eq(s.x, 48);
        this.Eq(s.y, 48);
        this.Check(s.guides.length === 2 && s.guides[1].at === 48,
                   JSON.stringify(s.guides));
        /* A gap above a region below never pulls a body region into the
         * top margin: the top line wins instead. */
        const nearTop = { ...context,
                          others: [{ x: 48, y: 110, width: 200, height: 22 }] };
        s = Document.snapMove({ x: 48, y: 50, width: 200, height: 56 },
                              nearTop);
        this.Eq(s.y, 48, "the top line, not the gap above the next region");
        const topGuide = s.guides.find((guide) => guide.axis === "y");
        this.Check(topGuide && topGuide.at === 48,
                   JSON.stringify(s.guides));
        /* Nothing near: where the drag put it, no guide. */
        s = Document.snapMove(box(300, 500), context);
        this.Eq(s.x, 300);
        this.Eq(s.y, 500);
        this.Eq(s.guides.length, 0);
        /* Squared paper: the nearest line, without a guide. */
        context.grid = 14.17;
        s = Document.snapMove(box(302, 500), context);
        this.Check(Math.abs(s.x - (48 + 18 * 14.17)) < 1e-9, String(s.x));
        this.Eq(s.guides.length, 0);
        /* A resized region's right edge meets the margin. */
        this.Eq(Document.snapRight(540, context).right, 595.28 - 48);
        this.Eq(Document.snapRight(400, context).guide, null);
    }

    testSeparateRegions() {
        const document = this.doc();
        const at = (y, x, height) => ({ type: "math", source: "1", page: 1,
                                         x: x, y: y, width: 100, height: height });
        document.regions.push(at(100, 50, 30));   // stays
        document.regions.push(at(110, 60, 30));   // overlaps the first
        document.regions.push(at(120, 300, 30));  // beside, no overlap
        document.regions.push(at(140, 55, 20));   // overlaps the moved second
        this.Eq(Document.separateRegions(document, 6), 2);
        this.Eq(document.regions[0].y, 100);
        this.Eq(document.regions[1].y, 136);
        this.Eq(document.regions[2].y, 120);
        this.Eq(document.regions[3].y, 172);
        this.Eq(Document.separateRegions(document, 6), 0);
        this.Eq(Catalog.matrixTemplate(2, 3), "[■, ■, ■; ■, ■, ■]");
    }

    testFunctionDefinition() {
        const document = this.doc();
        this.math(document, "f(x) := x^2");
        this.math(document, "f(3)");
        this.engine.evaluateDocument(document);
        this.Eq(document.regions[1].result, "9");
    }

    testRichText() {
        const runs = Rich.runs("a **b** c *d*");
        this.Eq(runs.length, 4);
        this.Eq(runs[0].text, "a ");
        this.Eq(runs[1].text, "b");
        this.Eq(runs[1].bold, true);
        this.Eq(runs[2].text, " c ");
        this.Eq(runs[3].text, "d");
        this.Eq(runs[3].italic, true);
        this.Eq(Rich.plain("a **b** c *d*"), "a b c d");
        this.Check(Rich.markup("a <b> **c**").indexOf("&lt;b&gt;") > 0,
                   Rich.markup("a <b> **c**"));
        this.Check(Rich.markup("a **c**").indexOf("<b>c</b>") > 0,
                   Rich.markup("a **c**"));
        this.Check(Rich.markup("- one\n- two").indexOf("• one") >= 0,
                   Rich.markup("- one\n- two"));
        this.Eq(Rich.pango("***both***"), "<b><i>both</i></b>");
        this.Eq(Rich.pango("- a & b"), "- a &amp; b");
        this.Eq(Rich.pango("__u__ ~~s~~"), "<u>u</u> <s>s</s>");
        this.Eq(Rich.pango("^2^ ~i~"), "<sup>2</sup> <sub>i</sub>");
        this.Eq(Rich.pango("[color=#ff0000]r[/color] [bg=#ffff00]h[/bg]"),
                '<span foreground="#ff0000">r</span> ' +
                '<span background="#ffff00">h</span>');
        this.Eq(Rich.color("rgb(224, 27, 36)"), "#e01b24");
        this.Eq(Rich.color("RGBA(255,255,0,0.5)"), "#ffff00");
        this.Eq(Rich.color("#AbC"), "#aabbcc");
        this.Eq(Rich.color("not a colour"), "");

        const document = this.doc();
        document.regions.push({ type: "text",
                                source: "A **bold** and *italic* line.",
                                rich: true });
        document.regions.push({
            type: "text", rich: true,
            source: "[bg=#ffff00]marked[/bg] and [color=#ff0000]red[/color], " +
                    "__under__, ~~gone~~, ^2^ and ~i~." });
        const parsed = Document.parse(document.toJSON());
        this.Eq(parsed.regions[0].rich, true);
        const tex = Latex.document(document);
        this.Check(tex.indexOf("\\textbf{bold}") > 0, tex);
        this.Check(tex.indexOf("\\textit{italic}") > 0, tex);
        this.Check(tex.indexOf("A ") >= 0, tex);

        const listDocument = this.doc();
        listDocument.regions.push({ type: "text", source: "- one\n- two",
                                    rich: true });
        const listTex = Latex.document(listDocument);
        this.Check(listTex.indexOf("\\begin{itemize}") > 0, listTex);
        this.Check(listTex.indexOf("\\item one") > 0, listTex);
        this.Check(listTex.indexOf("\\item two") > 0, listTex);

        const formatsDocument = this.doc();
        formatsDocument.regions.push({
            type: "text", rich: true,
            source: "__under__ ~~gone~~ [color=#ff0000]red[/color] " +
                    "^2^ ~i~\n1. first\n2. second" });
        const formatsTex = Latex.document(formatsDocument);
        this.Check(formatsTex.indexOf("\\underline{under}") > 0, formatsTex);
        this.Check(formatsTex.indexOf("\\sout{gone}") > 0, formatsTex);
        this.Check(formatsTex.indexOf("\\textcolor[RGB]{255,0,0}{red}") > 0,
                   formatsTex);
        this.Check(formatsTex.indexOf("\\textsuperscript{2}") > 0, formatsTex);
        this.Check(formatsTex.indexOf("\\textsubscript{i}") > 0, formatsTex);
        this.Check(formatsTex.indexOf("\\begin{enumerate}") > 0, formatsTex);
        this.Check(formatsTex.indexOf("\\item first") > 0, formatsTex);
        this.Check(formatsTex.indexOf("\\item second") > 0, formatsTex);

        const path = Path.Join(Application.CacheDirectory,
                               "math-rich-test.pdf");
        const pages = Pdf.write(path, document, this.engine);
        this.Check(pages >= 1, "the rich PDF has a page");
        this.Check(File.Info(path).Size > 0, "the rich PDF was written");
        File.Delete(path);

        /* The runs are drawn in the region's own style: a rich title is
         * the title's font, and the same text in it is taller than in body. */
        const richTitle = { type: "text", style: "title", rich: true,
                            source: "A **bold** and *italic* line." };
        const titleLayout = Pdf.textLayout(richTitle, 300, document.textStyles);
        this.Eq(titleLayout.font, "Cantarell Bold 20px");
        this.Eq(titleLayout.blocks[0].text,
                "A <b>bold</b> and <i>italic</i> line.");
        const richBody = { type: "text", style: "body", rich: true,
                           source: richTitle.source };
        this.Check(Pdf.height(richTitle, 300, null, document.textStyles) >
                   Pdf.height(richBody, 300, null, document.textStyles),
                   "a rich title is taller than the same text in body");

        /* A plain paragraph keeps its literal stars, and still draws a link
         * label blue and underlined. */
        const plainLink = { type: "text", rich: false,
                            source: "2*3 y [el sitio](https://x.test)." };
        const plainLayout = Pdf.textLayout(plainLink, 300,
                                           document.textStyles);
        this.Check(plainLayout.blocks[0].text.indexOf("2*3") >= 0,
                   plainLayout.blocks[0].text);
        this.Check(plainLayout.blocks[0].text.indexOf("<u>el sitio</u>") >= 0,
                   plainLayout.blocks[0].text);
        this.Check(plainLayout.blocks[0].text.indexOf(Rich.LinkColor) >= 0,
                   plainLayout.blocks[0].text);

        const coloredLayout = Pdf.textLayout(document.regions[1], 300,
                                             document.textStyles);
        this.Check(coloredLayout.blocks[0].text.indexOf(
                       'background="#ffff00"') >= 0,
                   coloredLayout.blocks[0].text);
        this.Check(coloredLayout.blocks[0].text.indexOf(
                       'foreground="#ff0000"') >= 0,
                   coloredLayout.blocks[0].text);
        this.Check(coloredLayout.blocks[0].text.indexOf("<u>under</u>") >= 0,
                   coloredLayout.blocks[0].text);
        this.Check(coloredLayout.blocks[0].text.indexOf("<s>gone</s>") >= 0,
                   coloredLayout.blocks[0].text);
        this.Check(coloredLayout.blocks[0].text.indexOf("<sup>2</sup>") >= 0,
                   coloredLayout.blocks[0].text);
        this.Check(coloredLayout.blocks[0].text.indexOf("<sub>i</sub>") >= 0,
                   coloredLayout.blocks[0].text);

        const list = { type: "text", rich: true,
                       source: "Intro **line**.\n- one\n- two" };
        const listLayout = Pdf.textLayout(list, 300, document.textStyles);
        this.Eq(listLayout.blocks.length, 3);
        this.Check(!listLayout.blocks[0].bullet, "the prose is not a bullet");
        this.Check(listLayout.blocks[1].bullet && listLayout.blocks[2].bullet,
                   "each item is a bullet");
        this.Eq(listLayout.blocks[1].indent, Pdf.bulletIndent);
        this.Eq(listLayout.blocks[2].y,
                listLayout.blocks[1].y + listLayout.blocks[1].height);

        const numbered = { type: "text", rich: true,
                           source: "1. one\n2. two\n10. ten" };
        const numberedLayout = Pdf.textLayout(numbered, 300,
                                              document.textStyles);
        this.Eq(numberedLayout.blocks.length, 3);
        this.Eq(numberedLayout.blocks[0].marker, "1.");
        this.Eq(numberedLayout.blocks[1].marker, "2.");
        this.Eq(numberedLayout.blocks[2].marker, "3.");
        this.Check(numberedLayout.blocks[0].number, "the item is numbered");
        this.Eq(numberedLayout.blocks[0].indent, Pdf.numberIndent);
        this.Eq(Pdf.textCaret(numberedLayout, 0).x, Pdf.numberIndent);
        /* A bullet list lines up on the same text column as a numbered one. */
        this.Eq(listLayout.blocks[1].indent, numberedLayout.blocks[0].indent);
        this.Eq(listLayout.blocks[1].marker, "•");
        this.Check(listLayout.blocks[1].markerWidth > 0,
                   "the bullet has a width to align by");

        const png = Path.Join(Application.CacheDirectory,
                              "math-rich-test.png");
        Drawing.Save(png, 320, 160, (p, width, height) => {
            Pdf.drawText(p, Pdf.textLayout(list, width - 20,
                                           document.textStyles), 10, 10);
        });
        this.Check(File.Info(png).Size > 0, "the rich list drew a PNG");
        File.Delete(png);
    }

    /* The model a text region is edited as, and its way back to the source
     * the document keeps. */
    testRichModel() {
        const model = Rich.parse("A **bold** and *it*.\n- one\n- **two**", true);
        this.Eq(model.text, "A bold and it.\none\ntwo");
        this.Eq(model.bullets.join(","), "false,true,true");
        this.Eq(model.marks[2], Rich.Bold);
        this.Eq(model.marks[11], Rich.Italic);
        this.Eq(model.marks[0], 0);
        this.Eq(Rich.serialize(model, true),
                "A **bold** and *it*.\n- one\n- **two**");

        /* A literal star, backslash and leading dash survive the trip. */
        const literal = { text: "2*3 \\ x\n- not an item",
                          marks: [], bullets: [false, false] };
        for (let i = 0; i < literal.text.length; i++)
            literal.marks.push(0);
        const saved = Rich.serialize(literal, true);
        this.Eq(saved, "2\\*3 \\\\ x\n\\- not an item");
        const back = Rich.parse(saved, true);
        this.Eq(back.text, literal.text);
        this.Eq(back.bullets.join(","), "false,false");
        this.Eq(Rich.plain("a \\*b\\* c"), "a *b* c");
        this.Eq(Rich.plain("C:\\temp"), "C:\\temp");

        /* Bold and italic together, and toggles that meet. */
        const both = Rich.parse("***x*** y", true);
        this.Eq(both.marks[0], Rich.Bold | Rich.Italic);
        this.Eq(Rich.serialize(both, true), "***x*** y");

        /* A plain region's model is its text. */
        const plain = Rich.parse("2*3\n- x", false);
        this.Eq(plain.text, "2*3\n- x");
        this.Eq(Rich.serialize(plain, false), "2*3\n- x");

        /* The markup of a slice is exactly that slice laid out. */
        this.Eq(Rich.markupRange(model, 2, 6), "<b>bold</b>");
        this.Eq(Rich.markupRange(Rich.parse("a<b", true), 0, 3, [1, 2]),
                "a<u>&lt;</u>b");

        /* A link hides its target, keeps the label, and nests parentheses in
         * the target so a URL of its own survives. */
        const linked = Rich.parse(
            "Ver [el sitio](https://example.com/a(b)) y [arriba](#metodo).",
            false);
        this.Eq(linked.text, "Ver el sitio y arriba.");
        this.Eq(linked.links.length, 2);
        this.Eq(linked.links[0].target, "https://example.com/a(b)");
        this.Eq(linked.links[0].start, 4);
        this.Eq(linked.links[0].end, 12);
        this.Eq(linked.links[1].target, "#metodo");
        this.Eq(Rich.serialize(linked, false),
                "Ver [el sitio](https://example.com/a(b)) y [arriba](#metodo).");
        this.Eq(Rich.markupRange(linked, 4, 12).indexOf("<u>") >= 0, true);
        this.Eq(Rich.markupRange(linked, 4, 12).indexOf(
                Rich.LinkColor) >= 0, true);

        /* A bold link keeps its marker outside the brackets. */
        const boldLink = Rich.parse("**[sitio](https://x.test)**", true);
        this.Eq(boldLink.text, "sitio");
        this.Eq(boldLink.marks[0], Rich.Bold);
        this.Eq(Rich.serialize(boldLink, true),
                "**[sitio](https://x.test)**");

        /* Underline, strike, colour and a highlight round-trip. */
        const decorated = Rich.parse(
            "__under__ ~~gone~~ [color=#ff0000]red[/color] " +
            "[bg=#ffff00]mark[/bg]", true);
        this.Eq(decorated.text, "under gone red mark");
        this.Eq(decorated.marks[0], Rich.Underline);
        this.Eq(decorated.marks[6], Rich.Strike);
        this.Eq(decorated.colors[11], "#ff0000");
        this.Eq(decorated.bgs[15], "#ffff00");
        this.Eq(Rich.serialize(decorated, true),
                "__under__ ~~gone~~ [color=#ff0000]red[/color] " +
                "[bg=#ffff00]mark[/bg]");
        this.Eq(Rich.markupRange(decorated, 0, decorated.text.length),
                '<u>under</u> <s>gone</s> ' +
                '<span foreground="#ff0000">red</span> ' +
                '<span background="#ffff00">mark</span>');
        const shifted = Rich.parse("^up^ ~down~", true);
        this.Eq(shifted.text, "up down");
        this.Eq(shifted.marks[0], Rich.Superscript);
        this.Eq(shifted.marks[3], Rich.Subscript);
        this.Eq(Rich.serialize(shifted, true), "^up^ ~down~");
        this.Eq(Rich.markupRange(shifted, 0, shifted.text.length),
                "<sup>up</sup> <sub>down</sub>");
        const literalShift = { text: "a^b~c", marks: [], bullets: [false],
                               numbers: [false] };
        for (let i = 0; i < literalShift.text.length; i++)
            literalShift.marks.push(0);
        const shiftSource = Rich.serialize(literalShift, true);
        this.Eq(shiftSource, "a\\^b\\~c");
        this.Eq(Rich.parse(shiftSource, true).text, "a^b~c");

        const nested = Rich.parse(
            "[color=#ff0000]a[bg=#ffff00]b[/bg]c[/color] d", true);
        this.Eq(nested.colors[1], "#ff0000");
        this.Eq(nested.bgs[1], "#ffff00");
        this.Eq(nested.colors[2], "#ff0000");
        this.Eq(nested.colors[3], "");
        this.Eq(Rich.serialize(nested, true),
                "[color=#ff0000]a[bg=#ffff00]b[/bg]c[/color] d");

        /* Numbered items: consecutive lines count from one, a bullet or the
         * prose starts a new list, and a paragraph that only looks numbered
         * is escaped. */
        const ordered = Rich.parse("1. one\n2. two\n- bullet\n1. again", true);
        this.Eq(ordered.text, "one\ntwo\nbullet\nagain");
        this.Eq(ordered.numbers.join(","), "true,true,false,true");
        this.Eq(ordered.bullets.join(","), "false,false,true,false");
        this.Eq(Rich.serialize(ordered, true),
                "1. one\n2. two\n- bullet\n1. again");
        const year = { text: "2026. was a year", marks: [],
                       bullets: [false], numbers: [false] };
        for (let i = 0; i < year.text.length; i++)
            year.marks.push(0);
        const yearSource = Rich.serialize(year, true);
        this.Eq(yearSource, "2026\\. was a year");
        this.Eq(Rich.parse(yearSource, true).text, "2026. was a year");
        this.Eq(Rich.markup("1. one\n2. two"), "1. one\n2. two");
    }

    /* Inline math: `$…$` in rich prose, its model and source round trip,
     * the atom the editor moves over, the mixed draw and its exports. */
    testInlineMath() {
        const model = Rich.parse("Energy $E = m c^2$ and \\$5.", true);
        this.Eq(model.text, "Energy E = m c^2 and $5.");
        this.Eq(model.maths.length, 1);
        this.Eq(model.maths[0].source, "E = m c^2");
        this.Eq(model.maths[0].start, 7);
        this.Eq(model.text.slice(model.maths[0].start, model.maths[0].end),
                "E = m c^2");
        this.Eq(Rich.serialize(model, true),
                "Energy $E = m c^2$ and \\$5.");
        this.Eq(Rich.plain("Energy $E = m c^2$ and \\$5."),
                "Energy E = m c^2 and $5.");
        this.Eq(Rich.parse("a $ b", true).maths.length, 0);
        this.Eq(Rich.parse("a $$ b", true).maths.length, 0);
        const dollar = Rich.parse("cost $a \\$ b$", true);
        this.Eq(dollar.maths.length, 1);
        this.Eq(dollar.maths[0].source, "a $ b");
        this.Eq(Rich.serialize(dollar, true), "cost $a \\$ b$");
        this.Eq(Rich.parse("a $x$ b", false).maths.length, 0);
        this.Eq(Rich.serialize(Rich.parse("a $x$ b", false), false),
                "a $x$ b");

        const edit = new TextEdit("The area is base times height.", true);
        const at = edit.text.indexOf("base");
        edit.moveTo(at);
        edit.moveTo(edit.text.indexOf("."), true);
        this.Check(edit.math("b*h"), "the selection became inline math");
        this.Eq(edit.source, "The area is $b*h$.");
        this.Eq(edit.maths[0].source, "b*h");
        const after = edit.caret;
        edit.left(false, false);
        this.Eq(edit.caret, edit.maths[0].start);
        edit.left(false, false);
        this.Eq(edit.caret, edit.maths[0].start - 1);
        edit.right(false, false);
        this.Eq(edit.caret, edit.maths[0].start);
        edit.right(false, false);
        this.Eq(edit.caret, edit.maths[0].end);
        this.Eq(edit.caret, after);

        edit.selectWord(edit.maths[0].start);
        this.Eq(edit.selectedText, "b*h");
        this.Eq(edit.mathAtSelection(), "b*h");
        this.Eq(edit.mathForEdit(), "b*h");
        edit.math("b*h/2");
        this.Eq(edit.source, "The area is $b*h/2$.");
        edit.selectAll();
        edit.insert("plain");
        this.Eq(edit.source, "plain");
        this.Eq(edit.maths.length, 0);

        const atom = new TextEdit("value $x^2$ now", true);
        atom.moveTo(atom.text.indexOf("x^2") + 3);
        atom.backspace(false);
        this.Eq(atom.source, "value  now");

        const second = new TextEdit("value $x^2$ now", true);
        second.moveTo(second.text.indexOf("x^2"));
        second.deleteForward(false);
        this.Eq(second.source, "value  now");

        const styles = Document.defaultTextStyles();
        const mathStyles = Document.defaultMathStyles();
        const region = { type: "text", rich: true, style: "body",
                         align: "left",
                         source: "The area of $x^2 + y^2$ is $1/2$ of the circle." };
        const layout = Pdf.textLayout(region, 320, styles, null, null,
                                      mathStyles);
        const block = layout.blocks[0];
        this.Check(!!block.mixed, "the paragraph has a mixed layout");
        this.Check(block.mixed.lines.length >= 1, "the mixed paragraph has lines");
        const spans = layout.model.maths;
        this.Eq(spans.length, 2);
        const start = Pdf.textCaret(layout, spans[0].start);
        const end = Pdf.textCaret(layout, spans[0].end);
        this.Check(end.x > start.x + 5, "the first formula takes room");
        const hit = Pdf.textIndexAt(layout,
                                    (start.x + end.x) / 2,
                                    start.y + start.height / 2);
        this.Check(hit === spans[0].start || hit === spans[0].end,
                   "a click inside the formula lands on its edge: " + hit);
        const boxes = Pdf.textSelection(layout, spans[0].start, spans[0].end);
        this.Check(boxes.length >= 1 && boxes[0].width > 5,
                   "the formula has a selection box");
        const mixedLines = Pdf.textLayout(
            { type: "text", rich: true, source: "before $x^2$ after" },
            300, styles, null, null, mathStyles);
        const drawn = [];
        const painter = {
            Font: "", Color: "", LineWidth: 1,
            Push() {}, Pop() {}, Translate() {}, Scale() {}, Rotate() {},
            Text(text, x, y, options) {
                drawn.push({ font: this.Font, text: text,
                             markup: !!(options && options.Markup) });
            },
            MoveTo() {}, LineTo() {}, CurveTo() {}, ClosePath() {},
            Fill() {}, Stroke() {}, Rectangle() {}, Clip() {},
            ClipRectangle() {}, Image() {}, Polygon() {}, Polyline() {},
            Arc() {}, ArcNegative() {}
        };
        Pdf.drawText(painter, mixedLines, 0, 0);
        const afterMath = drawn.filter((item) => item.text.indexOf("after") >= 0);
        this.Check(afterMath.length >= 1, "the text after a formula was drawn");
        for (const item of afterMath)
            this.Eq(item.font, mixedLines.font,
                    "the formula's font did not leak into the text after it");
        const narrow = Pdf.textLayout(region, 140, styles, null, null,
                                      mathStyles);
        this.Check(narrow.blocks[0].mixed.lines.length > 1,
                   "the text wraps around the formulas");
        this.Check(narrow.height > layout.height,
                   "the wrapped paragraph is taller");

        const document = this.doc();
        document.regions.push({ ...region, page: 1, x: 48, y: 100,
                                width: 320, height: layout.height });
        const saved = Document.parse(document.toJSON());
        this.Eq(saved.regions[0].source, region.source);
        this.Eq(saved.regions[0].rich, true);

        const tex = Latex.document(document);
        this.Check(tex.indexOf("$x^{2} + y^{2}$") >= 0, tex);
        this.Check(tex.indexOf("\\frac{1}{2}") >= 0, tex);
        const html = Mathml.document(document);
        this.Check(html.indexOf('display="inline"') >= 0, html);
        this.Check(html.indexOf("<msup>") >= 0, html);
        this.Check(html.indexOf("<mfrac>") >= 0, html);

        const path = Path.Join(Application.CacheDirectory,
                               "math-inline-test.pdf");
        const pages = Pdf.write(path, document, this.engine);
        this.Check(pages >= 1, "the inline-math PDF has a page");
        this.Check(File.Info(path).Size > 0, "the inline-math PDF was written");
        File.Delete(path);

        const png = Path.Join(Application.CacheDirectory,
                              "math-inline-test.png");
        Drawing.Save(png, 340, 180, (p, width, height) => {
            Pdf.drawText(p, layout, 10, 10);
        });
        this.Check(File.Info(png).Size > 0, "the inline math drew a PNG");
        File.Delete(png);
    }

    /* examples/inline-math.mpaper: every rich paragraph with `$…$` lays out
     * its mixed lines, the triangle's regions evaluate, and its PDF fits one
     * page. */
    testInlineMathExample() {
        const path = Path.Join(Application.Directory, "..", "examples",
                               "inline-math.mpaper");
        const document = Document.parse(File.Load(path));
        this.engine.evaluateDocument(document);
        const maths = document.regions.filter((region) => region.type === "math");
        this.Check(maths.length >= 5, "the example has live math regions");
        for (const region of maths)
            this.Eq(region.error, "", region.source);
        let formulas = 0, mixed = 0;
        for (const region of document.regions) {
            if (region.type !== "text" || region.rich !== true)
                continue;
            const model = Rich.parse(region.source, true);
            formulas += model.maths.length;
            if (!model.maths.length)
                continue;
            const layout = Pdf.textLayout(region, 499, document.textStyles,
                                          model, null, document.mathStyles);
            if (layout.blocks.some((block) => !!block.mixed))
                mixed++;
        }
        this.Check(formulas >= 12, "the example has inline formulas: " + formulas);
        this.Check(mixed >= 6, "every formula paragraph is laid out mixed: " +
                               mixed);
        const out = Path.Join(Application.CacheDirectory,
                              "inline-math-example.pdf");
        this.Eq(Pdf.write(out, document, this.engine), 1,
                "the example fits one page");
        this.Check(File.Info(out).Size > 0, "the example PDF was written");
        File.Delete(out);
    }

    /* Justified text stretches the word spaces of every soft-wrapped line to
     * the column width, leaving the last line of a paragraph on the left;
     * plain prose, rich runs and inline math share the same line layout. */
    testJustifiedText() {
        const styles = Document.defaultTextStyles();
        const mathStyles = Document.defaultMathStyles();
        this.Eq(Document.textAlign("justify"), "justify");
        this.Eq(Document.textAlign("nonsense"), "left");
        const plain = {
            type: "text", style: "body", align: "justify",
            source: "This is a paragraph long enough to wrap over several " +
                    "lines when the column is narrow, and it keeps going " +
                    "a little further so the last line is short."
        };
        const layout = Pdf.textLayout(plain, 200, styles, null, null,
                                      mathStyles);
        const block = layout.blocks[0];
        this.Check(!!block.mixed, "a justified plain paragraph is mixed");
        this.Check(block.mixed.lines.length > 2,
                   "the paragraph wraps into lines");
        const first = block.mixed.lines[0];
        this.Check(first.justified, "the first wrapped line is justified");
        this.Eq(first.width, block.options.Width,
               "the justified line fills the column");
        const last = block.mixed.lines[block.mixed.lines.length - 1];
        this.Check(!last.justified, "the last line is not stretched");
        this.Check(last.width < block.options.Width,
                   "the last line keeps its natural width");
        const right = first.segments[first.segments.length - 1];
        this.Check(Math.abs(right.x + right.width - block.options.Width) < 1,
                   "the justified line reaches the right edge: " +
                   JSON.stringify(right));
        /* Every soft-wrapped line is drawn word by word, including one whose
         * measured tokens happen to fill the column exactly, so the sheet's
         * hinted glyphs do not push its last word past the margin. */
        for (let l = 0; l < block.mixed.lines.length - 1; l++) {
            const line = block.mixed.lines[l];
            this.Check(line.segments.length > 1,
                       "wrapped line " + l + " is tokenized");
            const edge = line.segments[line.segments.length - 1];
            this.Check(edge.x + edge.width <= block.options.Width + 0.01,
                       "wrapped line " + l + " stays inside the column");
        }
        const started = Pdf.textCaret(layout, 0);
        this.Eq(started.x, 0);
        const boxes = Pdf.textSelection(layout, 0, 24);
        this.Check(boxes.length >= 1 && boxes[0].width > 0,
                   "a justified selection has boxes");
        const probe = Pdf.textIndexAt(layout,
                                      first.segments[1].x + 1,
                                      layout.top + block.y + first.top +
                                      first.height / 2);
        this.Check(probe >= first.start && probe <= first.end,
                   "a hit in a justified line lands in it: " + probe);

        const rich = {
            type: "text", rich: true, align: "justify", style: "body",
            source: "La fórmula $x^2 + y^2$ aparece en **un párrafo** " +
                    "justificado bastante largo para que se parta en varias " +
                    "líneas y se estiren los espacios entre las palabras."
        };
        const richLayout = Pdf.textLayout(rich, 210, styles, null, null,
                                          mathStyles);
        const richBlock = richLayout.blocks[0];
        this.Check(!!richBlock.mixed && richBlock.mixed.lines.length > 1,
                   "the rich justified paragraph wraps");
        this.Check(richBlock.mixed.lines[0].justified,
                   "its first line is justified");
        this.Check(!richBlock.mixed.lines[richBlock.mixed.lines.length - 1]
                       .justified,
                   "its last line is not");
        let mathSegments = 0;
        for (const line of richBlock.mixed.lines)
            for (const segment of line.segments)
                if (segment.kind === "math")
                    mathSegments++;
        this.Check(mathSegments >= 1, "the inline formula survives the layout");

        const path = Path.Join(Application.CacheDirectory,
                               "justified-text.png");
        Drawing.Save(path, 240, 220, (p, width, height) => {
            Pdf.drawText(p, richLayout, 10, 10);
        });
        this.Check(File.Info(path).Size > 0, "the justified text draws a PNG");
        File.Delete(path);
    }

    testTextEdit() {
        const edit = new TextEdit("hello", false);
        this.Eq(edit.caret, 5);
        edit.insert(" world");
        this.Eq(edit.source, "hello world");
        edit.left(false, true);
        this.Eq(edit.caret, 6);
        edit.left(true, true);
        this.Eq(edit.selectedText, "hello ");
        edit.insert("Hi ");
        this.Eq(edit.source, "Hi world");
        edit.backspace(false);
        this.Eq(edit.source, "Hiworld");
        edit.deleteForward(true);
        this.Eq(edit.source, "Hi");
        edit.moveTo(0);
        edit.deleteForward(false);
        this.Eq(edit.source, "i");

        /* A surrogate pair is one character to the caret. */
        const emoji = new TextEdit("a\u{1F600}", false);
        emoji.backspace(false);
        this.Eq(emoji.source, "a");

        /* A plain star stays a star; Ctrl+B makes the region rich and the
         * star is escaped rather than read as a marker. */
        const star = new TextEdit("2*3 ", false);
        star.toggle(Rich.Bold);
        this.Check(star.rich, "bold turns the region rich");
        star.insert("big");
        this.Eq(star.source, "2\\*3 **big**");
        this.Eq(Rich.parse(star.source, true).text, "2*3 big");
        star.toggle(Rich.Bold);
        star.insert("!");
        this.Eq(star.source, "2\\*3 **big**!");

        /* A selection is made bold, then not. */
        const word = new TextEdit("one two", true);
        word.selectWord(5);
        this.Eq(word.selectedText, "two");
        word.toggle(Rich.Bold);
        this.Eq(word.source, "one **two**");
        this.Check(word.active(Rich.Bold), "the selection reads as bold");
        word.toggle(Rich.Bold);
        this.Eq(word.source, "one two");

        /* A link's label is edited like text; the target follows the label. */
        const link = new TextEdit("ver [sitio](https://x.test) hoy", false);
        this.Eq(link.model.links.length, 1);
        link.moveTo(8);
        link.insert("X");
        this.Eq(link.source, "ver [sitiXo](https://x.test) hoy");
        link.moveTo(link.text.indexOf("hoy"));
        link.backspace(false);
        this.Eq(link.source, "ver [sitiXo](https://x.test)hoy");

        /* Typing continues the run it is in. */
        const run = new TextEdit("**ab**", true);
        run.insert("c");
        this.Eq(run.source, "**abc**");

        /* A list: "- " starts it, Return continues it, Return on an empty
         * item ends it, BackSpace at an item's start removes its bullet. */
        const list = new TextEdit("", true);
        list.insert("- ");
        this.Check(list.autoBullet(), "a typed dash and space is an item");
        list.insert("one");
        list.newline();
        list.insert("two");
        this.Eq(list.source, "- one\n- two");
        list.newline();
        list.newline();
        list.insert("after");
        this.Eq(list.source, "- one\n- two\nafter");
        list.moveTo(list.text.indexOf("two"));
        list.backspace(false);
        this.Eq(list.source, "- one\ntwo\nafter");
        list.backspace(false);
        this.Eq(list.source, "- onetwo\nafter");
        list.selectAll();
        list.toggleBullets();
        this.Eq(list.source, "- onetwo\n- after");

        /* Deleting across paragraphs keeps the first one's bullet. */
        const across = new TextEdit("- a\nb\n- c", true);
        across.moveTo(1);
        across.moveTo(across.text.length, true);
        across.deleteSelection();
        this.Eq(across.source, "- a");

        /* Underline and strike toggle like bold. */
        const marks = new TextEdit("one two", true);
        marks.selectWord(5);
        marks.toggle(Rich.Underline);
        this.Eq(marks.source, "one __two__");
        this.Check(marks.active(Rich.Underline), "the selection is underlined");
        marks.toggle(Rich.Underline);
        marks.toggle(Rich.Strike);
        this.Eq(marks.source, "one ~~two~~");
        marks.toggle(Rich.Strike);
        this.Eq(marks.source, "one two");

        /* Superscript and subscript replace each other. */
        const script = new TextEdit("x2", true);
        script.selectAll();
        script.toggle(Rich.Superscript);
        this.Eq(script.source, "^x2^");
        script.toggle(Rich.Subscript);
        this.Eq(script.source, "~x2~");
        script.toggle(Rich.Superscript);
        this.Eq(script.source, "^x2^");
        script.toggle(Rich.Superscript);
        this.Eq(script.source, "x2");

        /* A colour or highlight covers the selection; with no selection it is
         * the colour typed next. */
        const colored = new TextEdit("red blue", true);
        colored.moveTo(0);
        colored.moveTo(3, true);
        colored.setColor("color", "rgb(255, 0, 0)");
        this.Eq(colored.source, "[color=#ff0000]red[/color] blue");
        this.Eq(colored.activeColor("color"), "#ff0000");
        colored.setColor("color", "");
        this.Eq(colored.source, "red blue");
        colored.moveTo(colored.text.length);
        colored.setColor("bg", "#ffff00");
        colored.insert("!");
        this.Eq(colored.source, "red blue[bg=#ffff00]![/bg]");
        this.Eq(colored.activeColor("bg"), "#ffff00");

        /* A numbered list: "1. " starts it, Return continues the count and
         * BackSpace at its start takes the number away. */
        const ordered = new TextEdit("", true);
        ordered.insert("1. ");
        this.Check(ordered.autoBullet(), "a typed number and space is an item");
        ordered.insert("one");
        ordered.newline();
        ordered.insert("two");
        this.Eq(ordered.source, "1. one\n2. two");
        ordered.newline();
        ordered.newline();
        ordered.insert("after");
        this.Eq(ordered.source, "1. one\n2. two\nafter");
        ordered.moveTo(ordered.text.indexOf("two"));
        ordered.backspace(false);
        this.Eq(ordered.source, "1. one\ntwo\nafter");
        ordered.selectAll();
        ordered.toggleNumbers();
        this.Eq(ordered.source, "1. one\n2. two\n3. after");
        ordered.toggleNumbers();
        this.Eq(ordered.source, "one\ntwo\nafter");

        /* A selection becomes a link, and an empty address takes it away. */
        const linked = new TextEdit("one two", false);
        linked.selectWord(5);
        this.Check(linked.link("#detalle"), "the selection was linked");
        this.Eq(linked.source, "one [two](#detalle)");
        this.Eq(linked.linkAtSelection(), "#detalle");
        this.Eq(linked.linkAt(5).target, "#detalle");
        linked.link("");
        this.Eq(linked.source, "one two");
        this.Eq(linked.linkAtSelection(), "");

        /* An undo puts a source back and keeps the caret in range. */
        const undo = new TextEdit("long text", false);
        undo.load("ab", false, 9);
        this.Eq(undo.caret, 2);
    }

    /* Where the caret is drawn and which offset a point is, on the layout
     * the page prints. */
    testTextCaret() {
        const styles = Document.defaultTextStyles();
        const region = { type: "text", style: "body", rich: true,
                         source: "Intro **line** here.\n- one\n- two" };
        const layout = Pdf.textLayout(region, 300, styles);
        const start = Pdf.textCaret(layout, 0);
        this.Eq(start.x, 0);
        this.Eq(start.y, layout.top);
        this.Check(start.height > 8, JSON.stringify(start));

        const one = region.source.length > 0 ? layout.model.text.indexOf("one") : 0;
        const item = Pdf.textCaret(layout, one);
        this.Eq(item.x, Pdf.bulletIndent);
        this.Eq(item.y, layout.top + layout.blocks[1].y);
        this.Eq(Pdf.textIndexAt(layout, item.x + 1, item.y + item.height / 2), one);

        const end = layout.model.text.length;
        const last = Pdf.textCaret(layout, end);
        this.Check(last.y >= item.y + item.height - 1, JSON.stringify(last));
        this.Eq(Pdf.textIndexAt(layout, 299, layout.top + layout.height + 40), end);
        this.Eq(Pdf.textIndexAt(layout, 0, -10), 0);

        /* A point in the middle of the first line lands inside it. */
        const middle = Pdf.textIndexAt(layout, 40, start.y + 2);
        this.Check(middle > 0 && middle < layout.model.text.indexOf("\n"),
                   String(middle));
        this.Check(Math.abs(Pdf.textCaret(layout, middle).x - 40) < 12,
                   JSON.stringify(Pdf.textCaret(layout, middle)));

        /* A selection across the prose and an item is a rectangle each. */
        const boxes = Pdf.textSelection(layout, 2, one + 2);
        this.Check(boxes.length >= 2, JSON.stringify(boxes));
        this.Eq(boxes[boxes.length - 1].x, Pdf.bulletIndent);

        /* An empty paragraph has a caret too, and a plain region one block. */
        const empty = Pdf.textLayout({ type: "text", source: "", style: "body" },
                                     300, styles);
        this.Check(Pdf.textCaret(empty, 0).height > 8, "an empty region has a caret");
        const centred = Pdf.textLayout({ type: "text", source: "x", align: "center",
                                         style: "body" }, 300, styles);
        this.Check(Pdf.textCaret(centred, 0).x > 100, "a centred line starts centred");

        /* a plain paragraph's print lines are the sheet's lines, with the
         * caret offsets as their y; a markup block has no per-line list */
        const paragraph = Pdf.textLayout({ type: "text", style: "body",
            source: "The quick brown fox jumps over the lazy dog. Pack my box " +
                    "with five dozen liquor jugs. How vexingly quick daft zebras jump!" },
            200, styles);
        const plainLines = Pdf.textLines(paragraph.blocks[0], paragraph.font);
        const sheetLines = Text.Lines(paragraph.blocks[0].text, paragraph.font,
                                      { Width: paragraph.blocks[0].options.Width });
        this.Check(plainLines !== null && plainLines.length === sheetLines.length &&
                   plainLines.length > 1, "the print lines match the sheet lines");
        this.Eq(plainLines.map((line) => line.text).join("|"), sheetLines.join("|"));
        this.Check(plainLines[1].y > plainLines[0].y, "the lines step down by the layout");
        this.Eq(Pdf.textLines({ text: "**bold**", options: { Width: 200, Markup: true } },
                              paragraph.font), null);
        this.Check(plainLines[plainLines.length - 1].y +
                   Pdf.textCaret(paragraph, paragraph.model.text.length).height <=
                   paragraph.height + 2, "the lines fit the reserved height");

        const richParagraph = Pdf.textLayout({ type: "text", rich: true,
            source: "The quick **brown fox jumps** over the lazy dog. Pack my box " +
                    "with five dozen *liquor jugs*. How vexingly quick daft zebras jump!" },
            200, styles);
        const richLines = Pdf.textLines(richParagraph.blocks[0],
                                        richParagraph.font, richParagraph);
        this.Check(richLines !== null && richLines.length > 1,
                   "the rich paragraph splits at its lines");
        this.Check(richLines[0].text.indexOf("<b>") >= 0 ||
                   richLines.some((line) => line.text.indexOf("<b>") >= 0),
                   "the markup runs survive the split");
        this.Check(richLines[1].y > richLines[0].y,
                   "the rich lines step down too");
        const richPlain = new Regex(/<[^>]+>/g).Replace(
            richLines.map((line) => line.text).join(""), "");
        this.Eq(richPlain, richParagraph.model.text,
                "the lines cover the whole block");
    }

    testSeparator() {
        const document = this.doc();
        document.regions.push({ type: "text", source: "Before" });
        document.regions.push({ type: "separator", page: 1, x: 48, y: 120,
                                width: 400, height: 30 });
        document.regions.push({ type: "text", source: "After" });
        const parsed = Document.parse(document.toJSON());
        this.Eq(parsed.regions[1].type, "separator");
        this.Eq(parsed.regions[1].x, 48);
        this.Eq(parsed.regions[1].height, 30);
        this.Eq(Pdf.height(parsed.regions[1]), 16);
        this.Check(Latex.document(document).indexOf("\\rule{\\linewidth}{0.4pt}") > 0,
                   "the separator exports as a rule");
        this.Check(Mathml.document(document).indexOf("<hr>") > 0,
                   "the separator exports as a horizontal rule");
        const payload = Document.regionPayload(document.regions[1]);
        const copy = Document.regionFromPayload(payload);
        this.Eq(copy.type, "separator");
        this.Eq(copy.width, 400);
        const path = Path.Join(Application.CacheDirectory,
                               "math-separator-test.pdf");
        const pages = Pdf.write(path, document, this.engine);
        this.Eq(pages, 1);
        this.Check(File.Info(path).Size > 0, "the separator PDF was written");
        File.Delete(path);
    }

    testLockedRegion() {
        const raw = { type: "math", source: "a := 2", locked: true,
                      tag: "data", page: 1, x: 48, y: 100, width: 200,
                      height: 24 };
        const parsed = Document.parse(JSON.stringify({
            format: "bintana-mathpaper/1", regions: [raw]
        }));
        this.Eq(parsed.regions[0].locked, true);
        const data = Document.regionData(parsed.regions[0]);
        this.Eq(data.locked, true);
        const copy = Document.cloneRegion(parsed.regions[0]);
        this.Eq(copy.locked, true);
        const key = Document.regionKey(parsed.regions[0]);
        const resultKey = Document.resultKey(parsed.regions[0]);
        parsed.regions[0].locked = false;
        this.Eq(Document.regionKey(parsed.regions[0]), key,
                "protecting a region does not invalidate its result");
        this.Eq(Document.resultKey(parsed.regions[0]), resultKey,
                "protecting a region does not make its result stale");
        const unlocked = Document.parse(JSON.stringify({
            format: "bintana-mathpaper/1",
            regions: [{ type: "math", source: "a := 2", locked: "yes" }]
        }));
        this.Eq(unlocked.regions[0].locked, undefined,
                "only a real boolean protects a region");
    }

    testSnippets() {
        const document = this.doc();
        document.regions.push({ type: "math", source: "a := 2",
                                tag: "data", group: "g", locked: true,
                                page: 1, x: 48, y: 100, width: 300, height: 30 });
        document.regions.push({ type: "text", source: "A note",
                                toc: true,
                                page: 1, x: 48, y: 140, width: 420, height: 24 });
        const snippet = Snippets.fromSelection(document, [0, 1], "  Blocks  ",
                                                " two regions ");
        this.Eq(snippet.title, "Blocks");
        this.Eq(snippet.description, "two regions");
        this.Eq(snippet.regions.length, 2);
        this.Eq(snippet.regions[0].x, 0);
        this.Eq(snippet.regions[0].y, 0);
        this.Eq(snippet.regions[1].x, 0);
        this.Eq(snippet.regions[1].y, 40);
        this.Eq(snippet.regions[1].width, 420);
        this.Eq(snippet.regions[0].locked, undefined,
                "a snippet does not keep the source region's lock");
        this.Eq(snippet.regions[0].tag, undefined,
                "a snippet does not keep the source region's tag");
        this.Eq(snippet.regions[0].group, undefined,
                "a snippet does not keep the source region's group");
        this.Eq(snippet.regions[1].toc, undefined,
                "a snippet does not keep the generated contents flag");
        const extent = Snippets.extent(snippet);
        this.Eq(extent.width, 420);
        this.Eq(extent.height, 64);
        this.Eq(Snippets.search([snippet], "note").length, 0);
        this.Eq(Snippets.search([snippet], "blocks").length, 1);

        const stored = Snippets.normalizeList([
            snippet, { title: "", regions: snippet.regions },
            { title: "Empty", regions: [{ type: "nope" }] }, null
        ]);
        this.Eq(stored.length, 1);
        this.Eq(stored[0].title, "Blocks");
        this.Eq(Document.regionData(stored[0].regions[0]).type, "math");
        const again = Snippets.normalize(stored[0]);
        this.Eq(JSON.stringify(again), JSON.stringify(stored[0]),
                "a snippet normalizes to itself");
        this.Check(Snippets.fromSelection(document, [], "None", "") === null,
                   "no regions means no snippet");
    }

    testPageBreak() {
        const document = this.doc();
        document.regions.push({ type: "text", source: "Before" });
        document.regions.push({ type: "pagebreak" });
        document.regions.push({ type: "text", source: "After" });
        const parsed = Document.parse(document.toJSON());
        this.Eq(parsed.regions[1].type, "pagebreak");
        this.Eq(Pdf.height(parsed.regions[1]), 0);

        const path = Path.Join(Application.CacheDirectory,
                               "math-pagebreak-test.pdf");
        const pages = Pdf.write(path, document, this.engine);
        this.Eq(pages, 2, "the page break starts a second page");
        this.Check(File.Info(path).Size > 0, "the page-break PDF was written");
        File.Delete(path);

        const leading = this.doc();
        leading.regions.push({ type: "pagebreak" });
        leading.regions.push({ type: "text", source: "After" });
        const leadingPath = Path.Join(Application.CacheDirectory,
                                      "math-pagebreak-leading-test.pdf");
        const leadingPages = Pdf.write(leadingPath, leading, this.engine);
        this.Eq(leadingPages, 1, "a leading page break does not add a page");
        File.Delete(leadingPath);

        const tex = Latex.document(document);
        this.Check(tex.indexOf("\\newpage") > 0, tex);

        const placed = this.doc();
        placed.regions.push({ type: "text", source: "One", page: 1,
                              x: 48, y: 60, width: 300, height: 20 });
        placed.regions.push({ type: "text", source: "Two", page: 2,
                              x: 48, y: 60, width: 300, height: 20 });
        const placedTex = Latex.document(placed);
        this.Check(placedTex.indexOf("Two") >
                   placedTex.indexOf("\\newpage"), placedTex);

        const anchored = this.doc();
        anchored.regions.push({ type: "pagebreak", page: 2, x: 48, y: 58,
                                width: 400, height: 0 });
        anchored.regions.push({ type: "math", source: "1 + 1", page: 2,
                                x: 48, y: 66, width: 300, height: 30 });
        this.Eq(Document.prunePageAnchors(anchored), 1);
        this.Eq(anchored.regions.length, 1);
        this.Eq(anchored.regions[0].type, "math");
        const empty = this.doc();
        empty.regions.push({ type: "pagebreak", page: 2, x: 48, y: 58,
                             width: 400, height: 0 });
        this.Eq(Document.prunePageAnchors(empty), 0);
        this.Eq(empty.regions.length, 1);

        const payload = Document.regionPayload(document.regions[1]);
        const copy = Document.regionFromPayload(payload);
        this.Eq(copy.type, "pagebreak");
    }

    testTextFlow() {
        const document = this.doc();
        const long = [];
        for (let i = 0; i < 12; i++)
            long.push("Line " + (i + 1) + " of a story that must flow across two frames.");
        document.regions.push({
            type: "text", source: long.join("\n"), style: "body",
            align: "left", rich: false, page: 1, x: 48, y: 60,
            width: 220, height: 48
        });
        document.regions.push({
            type: "text", source: "", style: "body", align: "left",
            rich: false, page: 2, x: 48, y: 60, width: 220, height: 20
        });
        const first = document.regions[0], second = document.regions[1];
        const linked = TextFlow.link(document, 0, 1);
        this.Check(linked !== null, "two text regions link");
        this.Check(!!first.id && first.next === second.id && !!second.id,
                   JSON.stringify([first.id, first.next, second.id]));
        this.Eq(second.source, "", "the continuation keeps no second source");

        TextFlow.resolve(document);
        this.Check(first._flow && !first._flow.last &&
                   first._flow.start === 0 && first._flow.end > 0,
                   JSON.stringify(first._flow && {
                       start: first._flow.start, end: first._flow.end }));
        this.Check(second._flow && second._flow.last &&
                   second._flow.start === first._flow.end &&
                   second._flow.end === long.join("\n").length,
                   JSON.stringify(second._flow && {
                       start: second._flow.start, end: second._flow.end }));
        this.Eq(first._flow.model.text + second._flow.model.text,
                long.join("\n"), "the frames cover the story in order");

        const height = Pdf.height(second, 220, document.mathStyles,
                                  document.textStyles);
        this.Check(height > 20, "the last frame measures its remainder");
        const drawn = [];
        const painter = {
            set Color(value) { }, get Color() { return "#000000"; },
            set Font(value) { }, get Font() { return "Cantarell 11"; },
            Text(text) { drawn.push(String(text)); }
        };
        Pdf.draw(painter, second, 0, 220, null, 0, document.mathStyles,
                 document.textStyles);
        const shown = drawn.join(" ");
        this.Check(shown.indexOf("Line 12") >= 0 &&
                   shown.indexOf("Line 1 ") < 0,
                   "the continuation draws its own part of the story: " +
                   shown);
        const sampleSource = "one\ntwo\nthree\nfour";
        const sampleLayout = Pdf.textLayout(
            { type: "text", style: "body", align: "left", rich: false },
            200, document.textStyles, Rich.parse(sampleSource, false), null,
            document.mathStyles);
        this.Eq(Pdf.textFitOffset(sampleLayout, 13), 0,
                "less than a line fits nothing");
        this.Eq(Pdf.textFitOffset(sampleLayout, 14), 4,
                "one line ends where the second starts");
        this.Eq(Pdf.textFitOffset(sampleLayout, 27), 4,
                "the cut stays on a line boundary");
        this.Eq(Pdf.textFitOffset(sampleLayout, 28), 8,
                "two whole lines fit");
        this.Eq(Pdf.textFitOffset(sampleLayout, 42), 14,
                "three whole lines fit");
        this.Eq(Pdf.textFitOffset(sampleLayout, 56), 18,
                "the whole block fits");

        const richModel = Rich.parse("**ab** $x$ [cd](u)\nef", true);
        const slice = Rich.slice(richModel, 3, 10);
        this.Eq(slice.text, richModel.text.slice(3, 10),
                "a rich slice keeps its text range");
        this.Check(slice.maths.length === 1 && slice.links.length === 1,
                   JSON.stringify(slice));

        const before = first.source;
        this.Check(TextFlow.unlinkBefore(document, 1),
                   "the chain splits before the continuation");
        this.Check(!first.next && second.source.length > 0 &&
                   second._flow === undefined,
                   JSON.stringify([first.next, second.source.length]));
        TextFlow.resolve(document);
        this.Eq(Rich.parse(first.source, false).text +
               Rich.parse(second.source, false).text,
               Rich.parse(before, false).text,
               "separating keeps every word");

        /* Removing the head hands the story to its successor. */
        document.regions[0].source = before;
        document.regions[1].source = "";
        TextFlow.link(document, 0, 1);
        TextFlow.detach(document, 0);
        document.regions.splice(0, 1);
        this.Eq(document.regions[0].source, before,
                "detaching the head moves the story to the next frame");
        TextFlow.resolve(document);
        this.Check(!document.regions[0]._flow,
                   "a single frame is a standalone text region");
    }

    /* Joining text frames puts their stories into one chain in reading
     * order; the first keeps the concatenated story and each later frame
     * becomes a continuation. */
    testJoinTextFrames() {
        const document = this.doc();
        document.regions.push(
            { type: "text", source: "Second", style: "body", align: "left",
              page: 2, x: 48, y: 60, width: 200, height: 20 },
            { type: "text", source: "Third", style: "body", align: "left",
              page: 1, x: 48, y: 160, width: 200, height: 20 },
            { type: "text", source: "First", style: "body", align: "left",
              page: 1, x: 48, y: 60, width: 200, height: 20 }
        );
        const joined = TextFlow.join(document, [0, 1, 2]);
        this.Check(!!joined, "three standalone frames join");
        if (!joined)
            return;
        this.Eq(joined.head, 2, "the first frame in reading order is the head");
        this.Eq(joined.count, 3);
        const first = document.regions[2], third = document.regions[1],
              second = document.regions[0];
        this.Eq(first.source, "First\nThird\nSecond",
                "the stories are concatenated in reading order");
        this.Eq(third.source, "");
        this.Eq(second.source, "");
        this.Check(first.next === third.id && third.next === second.id &&
                   !second.next,
                   JSON.stringify([first.next, third.id, third.next,
                                   second.id, second.next]));
        this.Check(first.story === third.story &&
                   third.story === second.story &&
                   !!Document.storyOf(document, first),
                   JSON.stringify([first.story, third.story, second.story]));
        TextFlow.resolve(document);
        this.Eq(first._flow.model.text + third._flow.model.text +
                second._flow.model.text,
                "First\nThird\nSecond",
                "the joined chain slices the whole story");
        this.Check(TextFlow.join(document, [2, 1]) === null,
                   "frames already in one story are refused");

        const lines = this.doc();
        lines.regions.push(
            { type: "text", source: "One\n", style: "body", align: "left",
              page: 1, x: 48, y: 60, width: 200, height: 20 },
            { type: "text", source: "Two", style: "body", align: "left",
              page: 1, x: 48, y: 100, width: 200, height: 20 }
        );
        TextFlow.join(lines, [0, 1]);
        this.Eq(lines.regions[0].source, "One\nTwo",
                "an existing newline is not doubled between stories");
    }

    /* A text frame's style and alignment belong to its whole story: change
     * one frame of a shared story and every frame follows. */
    testStoryStyleShared() {
        const document = this.doc();
        document.regions.push(
            { type: "text", source: "Shared story", style: "body",
              align: "left", page: 1, x: 48, y: 60, width: 200, height: 30,
              id: "a", next: "b" },
            { type: "text", source: "", style: "body", align: "left",
              page: 2, x: 48, y: 60, width: 200, height: 30, id: "b" },
            { type: "text", source: "Alone", style: "body", align: "left",
              page: 2, x: 48, y: 120, width: 200, height: 30 }
        );
        TextFlow.resolve(document);
        this.Eq(TextFlow.setStoryStyle(document, 1, "heading"), true,
                "changing the continuation's style changes the story");
        this.Eq(document.regions[0].style, "heading");
        this.Eq(document.regions[1].style, "heading");
        this.Eq(document.regions[2].style, "body",
                "a standalone frame is not touched");
        this.Eq(TextFlow.setStoryStyle(document, 0, "heading"), false,
                "setting the style already shared reports no change");
        this.Eq(TextFlow.setStoryAlign(document, 0, "center"), true,
                "alignment also travels through the story");
        this.Eq(document.regions[0].align, "center");
        this.Eq(document.regions[1].align, "center");
        this.Eq(document.regions[2].align, "left");
        this.Eq(TextFlow.setStoryAlign(document, 1, "center"), false);
        this.Eq(TextFlow.setStoryStyle(document, 2, "heading"), true,
                "a standalone frame changes only itself");
        this.Eq(document.regions[0].align, "center");
        this.Eq(document.regions[2].style, "heading");
    }

    testGuidesAndSnap() {
        const document = this.doc();
        document.guides = [{ axis: "x", at: 100 }, { axis: "y", at: 200 },
                           { axis: "x", at: 100 }, { axis: "bad", at: 5 }];
        document.guidesVisible = false;
        document.baselineGrid = { show: true, step: 12 };
        document.snap = { margins: false, objects: true, grid: false,
                          guides: true };
        const parsed = Document.parse(document.toJSON());
        this.Eq(Document.guidesVisibleOf(parsed), false,
                "the guides visibility round-trips");
        this.Eq(parsed.guides.length, 2, "guides normalize and deduplicate");
        this.Eq(parsed.guides[0].axis, "x");
        this.Eq(parsed.guides[0].at, 100);
        this.Eq(Document.baselineGridOf(parsed).show, true);
        this.Eq(Document.baselineGridOf(parsed).step, 12);
        const snap = Document.snapOf(parsed);
        this.Eq(snap.margins, false);
        this.Eq(snap.objects, true);
        this.Eq(snap.grid, false);
        this.Eq(snap.guides, true);

        const context = {
            page: { width: 595.28, height: 841.89 },
            margins: { top: 48, right: 48, bottom: 48, left: 48 },
            threshold: 6, gap: 8, grid: 0,
            guides: [{ axis: "x", at: 120 }, { axis: "y", at: 200 }],
            snap: { margins: true, objects: true, grid: true, guides: true },
            others: [{ x: 300, y: 300, width: 100, height: 30 }]
        };
        const box = (x, y, width, height) =>
            ({ x: x, y: y, width: width === undefined ? 80 : width,
               height: height === undefined ? 20 : height });
        let result = Document.snapMove(box(118, 198), context);
        this.Eq(result.x, 120, "a vertical guide takes the left edge");
        this.Eq(result.y, 200, "a horizontal guide takes the top edge");
        this.Check(result.guides.some((g) => g.axis === "x" && g.at === 120) &&
                   result.guides.some((g) => g.axis === "y" && g.at === 200),
                   JSON.stringify(result.guides));
        result = Document.snapMove(box(120, 500), context);
        this.Eq(result.x, 120, "the right edge can meet a vertical guide");
        context.guides = [{ axis: "x", at: 200 }];
        result = Document.snapMove(box(118, 500), context);
        this.Eq(result.x, 120, "right edge at 200 keeps width 80");
        context.snap.guides = false;
        result = Document.snapMove(box(118, 500), context);
        this.Eq(result.x, 118, "snap to guides off leaves the box free");
        context.snap.guides = true;
        context.snap.margins = false;
        result = Document.snapMove(box(50, 500), context);
        this.Eq(result.x, 50, "snap to margins off leaves the margin free");
        context.snap.margins = true;
        context.snap.objects = false;
        result = Document.snapMove(box(298, 500), context);
        this.Eq(result.x, 298, "snap to regions off ignores another region");
        context.snap.objects = true;
        result = Document.snapMove(box(298, 500), context);
        this.Eq(result.x, 300, "snap to regions on meets another region");
        context.guides = [];
        context.others = [];
        context.snap.grid = true;
        context.grid = 14.17;
        result = Document.snapMove(box(302, 500), context);
        this.Check(Math.abs(result.x - (48 + 18 * 14.17)) < 1e-9,
                   String(result.x));
        context.snap.grid = false;
        result = Document.snapMove(box(302, 500), context);
        this.Eq(result.x, 302, "snap to grid off leaves the box free");
        context.grid = 0;
        context.baseline = 12;
        context.snap.grid = true;
        result = Document.snapMove(box(300, 70), context);
        this.Eq(result.y, 72, "the baseline grid takes the top edge");
        context.snap.grid = false;
        result = Document.snapMove(box(300, 70), context);
        this.Eq(result.y, 70, "baseline snap follows the grid switch");
        context.snap.grid = true;
        context.guides = [{ axis: "x", at: 140 }];
        this.Eq(Document.snapRight(138, context).right, 140,
                "a resized right edge meets a vertical guide");
        context.snap.guides = false;
        this.Eq(Document.snapRight(138, context).guide, null);
        /* Resizing any side uses the same edges around the box. */
        const edgeContext = {
            page: { width: 595.28, height: 841.89 },
            margins: { top: 48, right: 48, bottom: 48, left: 48 },
            threshold: 6,
            snap: { margins: true, objects: true, guides: true },
            guides: [{ axis: "x", at: 140 }, { axis: "y", at: 60 }],
            others: [{ x: 120, y: 200, width: 100, height: 30 }]
        };
        this.Eq(Document.snapEdge("left", 50, edgeContext).at, 48,
                "a resized left edge meets the left margin");
        this.Eq(Document.snapEdge("left", 138, edgeContext).at, 140,
                "a resized left edge meets a vertical guide");
        this.Eq(Document.snapEdge("left", 138, edgeContext).guide, 140);
        this.Eq(Document.snapEdge("top", 62, edgeContext).at, 60,
                "a resized top edge meets a horizontal guide");
        this.Eq(Document.snapEdge("top", 50, edgeContext).at, 48,
                "a resized top edge meets the top margin");
        this.Eq(Document.snapEdge("bottom", 232, edgeContext).at, 230,
                "a resized bottom edge meets another region's bottom");
        this.Eq(Document.snapEdge("bottom", 795, edgeContext).at, 841.89 - 48,
                "a resized bottom edge meets the bottom margin");
        const gridContext = {
            page: { width: 595.28, height: 841.89 },
            margins: { top: 48, right: 48, bottom: 48, left: 48 },
            threshold: 6, grid: 14.17, baseline: 12,
            snap: { margins: false, objects: false, grid: true, guides: false },
            guides: [], others: []
        };
        const gridAt = 48 + 18 * 14.17;
        const snappedGrid = Document.snapEdge("left", gridAt + 2, gridContext);
        this.Check(Math.abs(snappedGrid.at - gridAt) < 1e-9 &&
                   snappedGrid.guide === null,
                   "a resized edge meets the grid without a guide line: " +
                   JSON.stringify(snappedGrid));
        const snappedBaseline = Document.snapEdge("top", 70, gridContext);
        this.Check(Math.abs(snappedBaseline.at - 72) < 1e-9 &&
                   snappedBaseline.guide === null,
                   "a resized top edge meets the baseline grid: " +
                   JSON.stringify(snappedBaseline));
    }

    testTextFrameOptions() {
        const document = this.doc();
        const long = [];
        for (let i = 0; i < 12; i++)
            long.push("Line " + (i + 1) + " of a fixed text frame that overflows.");
        document.regions.push({
            type: "text", source: long.join("\n"), style: "body",
            align: "left", rich: false, page: 1, x: 48, y: 48,
            width: 150, height: 60,
            inset: { top: 10, right: 8, bottom: 6, left: 12 },
            heightMode: "fixed"
        });
        const parsed = Document.parse(document.toJSON());
        const region = parsed.regions[0];
        this.Eq(region.heightMode, "fixed");
        this.Eq(region.inset.top, 10);
        this.Eq(region.inset.right, 8);
        this.Eq(region.inset.bottom, 6);
        this.Eq(region.inset.left, 12);
        const source = Rich.parse(region.source, false);
        const layout = Pdf.textLayout(region, 150, parsed.textStyles,
                                      source, null, parsed.mathStyles);
        this.Eq(layout.left, 12, "the inset moves the text right");
        this.Eq(layout.width, 130, "the inset narrows the measured column");
        this.Check(layout.top >= 10, "the inset moves the text down");
        TextFlow.resolve(parsed);
        this.Check(region._flow && region._flow.fixed &&
                   region._flow.overflow > 0 &&
                   region._flow.model.text.length < region.source.length,
                   JSON.stringify(region._flow && {
                       overflow: region._flow.overflow,
                       shown: region._flow.model.text.length,
                       all: region.source.length }));
        const measured = Pdf.height(region, 150, parsed.mathStyles,
                                    parsed.textStyles);
        this.Check(measured >= 10 + 6, String(measured));

        const aligned = this.doc();
        aligned.regions.push({
            type: "text", source: "Short", style: "body", align: "left",
            rich: false, page: 1, x: 48, y: 48, width: 200, height: 120,
            valign: "bottom", heightMode: "fixed",
            inset: { top: 10, right: 0, bottom: 6, left: 0 }
        });
        const alignedParsed = Document.parse(aligned.toJSON());
        const alignedRegion = alignedParsed.regions[0];
        this.Eq(alignedRegion.valign, "bottom");
        const alignedLayout = Pdf.textLayout(
            alignedRegion, 200, alignedParsed.textStyles,
            Rich.parse("Short", false), null, alignedParsed.mathStyles);
        this.Check(alignedLayout.valign > 0,
                   "bottom alignment leaves the spare height above the text: " +
                   alignedLayout.valign);

        const key = Document.regionKey(region);
        region.inset = { top: 20, right: 0, bottom: 0, left: 0 };
        region.valign = "middle";
        this.Eq(Document.regionKey(region), key,
                "frame inset and alignment do not invalidate a calculation");
    }

    testPagesAndStories() {
        const document = this.doc();
        this.Eq(Document.pageCount(document), 1);
        document.regions.push({ type: "text", source: "One", style: "body",
                                page: 1, x: 48, y: 60, width: 200, height: 20 });
        this.Eq(Document.addPage(document), 2);
        this.Eq(Document.pageCount(document), 2);
        this.Eq(document.pages.length, 2);
        document.regions.push({ type: "text", source: "Two", style: "body",
                                page: 2, x: 48, y: 60, width: 200, height: 20 });
        const parsed = Document.parse(document.toJSON());
        this.Eq(parsed.pages.length, 2, "pages round-trip");
        this.Eq(parsed.stories.length, 2, "one story per text frame");
        this.Eq(parsed.regions[0].story, parsed.stories[0].id);
        this.Eq(parsed.stories[0].source, "One");
        this.Eq(parsed.stories[1].source, "Two");

        this.Eq(Document.addPage(parsed, 1), 2, "a page inserted after page 1");
        this.Eq(Document.pageCount(parsed), 3);
        this.Eq(parsed.regions[1].page, 3, "later regions move down a page");
        this.Check(Document.removePage(parsed, 2), "the empty page is removed");
        this.Eq(Document.pageCount(parsed), 2);
        this.Eq(parsed.regions[1].page, 2, "later regions move back up");
        this.Check(Document.removePage(parsed, 2), "a page with a region goes");
        this.Eq(parsed.regions.length, 1);
        this.Eq(Document.pageCount(parsed), 1);

        const chain = Document.parse(JSON.stringify({
            format: "bintana-mathpaper/1",
            regions: [
                { type: "text", source: "Hello", rich: true, style: "body",
                  page: 1, x: 48, y: 60, width: 100, height: 30,
                  id: "a", next: "b" },
                { type: "text", source: "", rich: false, style: "body",
                  page: 2, x: 48, y: 60, width: 100, height: 30, id: "b" }
            ]
        }));
        this.Eq(chain.stories.length, 1, "a linked chain is one story");
        this.Eq(chain.regions[0].story, chain.regions[1].story);
        this.Eq(chain.stories[0].source, "Hello");
        this.Eq(chain.stories[0].rich, true);
        const saved = JSON.parse(chain.toJSON());
        this.Check(Array.isArray(saved.pages) && saved.pages.length === 2,
                   JSON.stringify(saved.pages));
        this.Check(saved.stories.some((s) => s.id === chain.stories[0].id &&
                                            s.source === "Hello"),
                   JSON.stringify(saved.stories));
        const again = Document.parse(chain.toJSON());
        this.Eq(again.regions[0].source, "Hello");
        this.Eq(again.stories[0].source, "Hello");

        const moved = this.doc();
        moved.pages = [{ id: "a" }, { id: "b" }, { id: "c" }];
        moved.regions.push({ type: "math", source: "1", page: 1,
                             x: 48, y: 48, width: 100, height: 20 });
        moved.regions.push({ type: "math", source: "2", page: 2,
                             x: 48, y: 48, width: 100, height: 20 });
        moved.regions.push({ type: "math", source: "3", page: 3,
                             x: 48, y: 48, width: 100, height: 20 });
        this.Check(Document.movePage(moved, 3, 1),
                   "the third page moves to the front");
        this.Eq(moved.pages.map((page) => page.id).join(","), "c,a,b");
        this.Eq(moved.regions[0].page, 2, "old page 1 is now 2");
        this.Eq(moved.regions[1].page, 3, "old page 2 is now 3");
        this.Eq(moved.regions[2].page, 1, "old page 3 is now 1");
    }

    /* One region repeated on every page is drawn at its own place on each
     * page without becoming a page master or a copy per page. */
    testRepeatRegion() {
        const document = this.doc();
        Document.addPage(document);
        const repeated = { type: "separator", page: 1, x: 48, y: 100,
                           width: 200, height: 2, repeat: true };
        const once = { type: "separator", page: 1, x: 48, y: 200,
                       width: 200, height: 2 };
        document.regions.push(repeated, once);
        this.Check(Document.repeatsOnFollowingPages(repeated),
                   "an ordinary region repeats");
        this.Check(!Document.repeatsOnFollowingPages(once),
                   "a plain region stays on its page");
        this.Check(!Document.repeatsOnFollowingPages({ type: "pagebreak",
                                                       repeat: true }),
                   "a page break never repeats");
        const parsed = Document.parse(document.toJSON());
        this.Eq(parsed.regions[0].repeat, true, "repeat round-trips");
        this.Check(parsed.regions[1].repeat === undefined,
                   "an ordinary region has no repeat flag");
        this.Check(Document.repeatsOnFollowingPages(parsed.regions[0]));
        const key = Document.regionKey(parsed.regions[1]);
        const resultKey = Document.resultKey(parsed.regions[1]);
        parsed.regions[1].repeat = true;
        this.Eq(Document.regionKey(parsed.regions[1]), key,
                "repeating does not invalidate a result");
        this.Eq(Document.resultKey(parsed.regions[1]), resultKey,
                "repeating leaves a result current");
        delete parsed.regions[1].repeat;

        parsed.header.enabled = false;
        parsed.footer.enabled = false;
        parsed.watermark.enabled = false;
        parsed.grid.show = false;
        const draw = (page) => {
            const out = [];
            let from = null;
            const p = {
                Push() { }, Pop() { },
                Translate() { }, Scale() { },
                MoveTo(x, y) { from = [x, y]; },
                LineTo(x, y) {
                    if (from)
                        out.push({ x0: from[0], y0: from[1], x1: x, y1: y });
                    from = null;
                },
                Stroke() { }
            };
            Pdf.drawPage(p, parsed, page, 600, 850, this.engine);
            return out;
        };
        const onLine = (lines, y) => lines.some((line) =>
            Math.abs(line.y0 - y) < 1e-9 && Math.abs(line.y1 - y) < 1e-9);
        const first = draw(1);
        const second = draw(2);
        this.Check(onLine(first, 101) && onLine(first, 201),
                   "page 1 draws the repeated and the ordinary rule");
        this.Check(onLine(second, 101) && !onLine(second, 201),
                   "page 2 draws only the repeated rule");

        const templated = this.doc();
        Document.addPage(templated);
        templated.header.enabled = false;
        templated.footer.enabled = false;
        templated.watermark.enabled = false;
        templated.grid.show = false;
        templated.regions.push({
            type: "text", source: "Page {page} of {pages}", style: "body",
            page: 1, x: 48, y: 30, width: 200, height: 20, repeat: true
        });
        const header = templated.regions[0];
        this.Eq(Pdf.repeatedRegion(header, templated, 2, 2).source,
                "Page 2 of 2", "a repeated text fills in this page");
        this.Eq(header.source, "Page {page} of {pages}",
                "the saved region keeps its template");
        const drawText = (page) => {
            const texts = [];
            const p = {
                set Color(value) { }, set LineWidth(value) { },
                set Font(value) { },
                Push() { }, Pop() { },
                Translate() { }, Scale() { },
                MoveTo() { }, LineTo() { }, Stroke() { },
                Text(text) { texts.push(text); }
            };
            Pdf.drawPage(p, templated, page, 600, 850, this.engine);
            return texts;
        };
        this.Check(drawText(1).indexOf("Page 1 of 2") >= 0,
                   "the repeated text prints the first page number");
        this.Check(drawText(2).indexOf("Page 2 of 2") >= 0,
                   "the repeated text prints the second page number");
    }

    /* A repeated region covers its own page and the pages after it, and an
     * optional `repeatUntilPage` stops it on a later page. */
    testRepeatFollowingPages() {
        const document = this.doc();
        Document.addPage(document);
        Document.addPage(document);
        Document.addPage(document);
        document.header.enabled = false;
        document.footer.enabled = false;
        document.watermark.enabled = false;
        document.grid.show = false;
        document.regions.push({
            type: "separator", page: 2, x: 48, y: 100, width: 200,
            height: 2, repeat: true, repeatUntilPage: 3
        });
        const parsed = Document.parse(document.toJSON());
        const region = parsed.regions[0];
        this.Eq(region.repeatUntilPage, 3, "the repeat end round-trips");
        this.Eq(region.page, 2, "the region keeps its own page");
        this.Eq(Document.repeatUntilPageValue(0), 0);
        this.Eq(Document.repeatUntilPageValue("text"), 0);
        this.Eq(Document.repeatUntilPageValue(99999), 9999);
        this.Eq(Document.repeatsOnPage(region, 1), false,
                "a repeated region does not draw before its own page");
        this.Eq(Document.repeatsOnPage(region, 2), true);
        this.Eq(Document.repeatsOnPage(region, 3), true);
        this.Eq(Document.repeatsOnPage(region, 4), false,
                "until page 3 stops it afterwards");
        const key = Document.regionKey(region);
        region.repeatUntilPage = 4;
        this.Eq(Document.regionKey(region), key,
                "changing Until page does not invalidate a result");
        region.repeatUntilPage = 3;
        const draw = (page) => {
            const out = [];
            let from = null;
            const p = {
                Push() { }, Pop() { },
                Translate() { }, Scale() { },
                MoveTo(x, y) { from = [x, y]; },
                LineTo(x, y) {
                    if (from)
                        out.push({ x0: from[0], y0: from[1], x1: x, y1: y });
                    from = null;
                },
                Stroke() { }
            };
            Pdf.drawPage(p, parsed, page, 600, 850, this.engine);
            return out;
        };
        const onLine = (lines, y) => lines.some((line) =>
            Math.abs(line.y0 - y) < 1e-9 && Math.abs(line.y1 - y) < 1e-9);
        this.Check(!onLine(draw(1), 101) && onLine(draw(2), 101) &&
                   onLine(draw(3), 101) && !onLine(draw(4), 101),
                   "only its own page through Until page draw the rule");
        delete parsed.regions[0].repeatUntilPage;
        this.Eq(Document.repeatsOnPage(parsed.regions[0], 4), true,
                "without Until page it runs to the last page");

        parsed.regions.push({
            type: "text", source: "Desde {page}/{pages}", style: "body",
            page: 3, x: 48, y: 30, width: 200, height: 20, repeat: true
        });
        const fromThree = Document.parse(parsed.toJSON());
        this.Eq(fromThree.regions[1].page, 3);
        this.Eq(Document.repeatsOnPage(fromThree.regions[1], 2), false);
        this.Eq(Pdf.repeatedRegion(fromThree.regions[1], fromThree, 3, 4).source,
                "Desde 3/4");
    }

    testPageMap() {
        const long = this.doc();
        for (let i = 0; i < 8; i++) {
            let text = "";
            for (let line = 0; line < 8; line++)
                text += "Paragraph " + (i + 1) + " line " + (line + 1) + ".\n";
            long.regions.push({ type: "text", source: text.trim() });
        }
        const layout = Pdf.pageMap(long);
        this.Check(layout.pages >= 2, "the long paper has two pages");
        let first = -1;
        for (let i = 0; i < layout.map.length; i++)
            if (layout.map[i].startsPage && layout.map[i].page === 2) {
                first = i;
                break;
            }
        this.Check(first > 0, "the second page starts at a later region");
        this.Eq(layout.map[first].pagebreak, false);

        const broken = this.doc();
        broken.regions.push({ type: "text", source: "Before" });
        broken.regions.push({ type: "pagebreak" });
        broken.regions.push({ type: "text", source: "After" });
        const brokenLayout = Pdf.pageMap(broken);
        this.Eq(brokenLayout.pages, 2);
        this.Eq(brokenLayout.map[1].pagebreak, true);
        this.Eq(brokenLayout.map[1].page, 2);
    }

    testPageMapInline() {
        const document = this.doc();
        document.regions.push({ type: "text", source: "First region" });
        document.regions.push({ type: "text", source: "Second region" });
        document.regions.push({ type: "text", source: "Third region" });

        const plain = Pdf.pageMap(document);
        const editing = Pdf.pageMap(document,
            { inlineIndex: 1,
              inlineHeight: plain.map[1].height + 120 });

        this.Eq(editing.map[0].y, plain.map[0].y,
                "a region above the editor does not move");
        this.Eq(editing.map[1].height, plain.map[1].height + 120,
                "the edited region reserves the room the editor takes");
        this.Check(editing.map[2].y > plain.map[2].y,
                   "the regions below the editor reflow");
        this.Eq(Pdf.pageMap(document, { inlineIndex: 1,
                                        inlineHeight: 0 }).map[1].height,
                plain.map[1].height,
                "no room is reserved when the editor is not taller");
    }

    testSheetGeometry() {
        const document = this.doc();
        this.math(document, "mass := 2 kg");
        document.regions.push({ type: "text", source: "Prose" });
        document.regions.push({ type: "plot", curves: [{ kind: "function", f: "sin(x)" }],
                                xmin: 0, xmax: 6 });

        /* An old paper has no region geometry until it is opened.  The
         * document itself now has a page size, under its own `page`. */
        const oldJSON = document.toJSON();
        const oldData = JSON.parse(oldJSON);
        for (let i = 0; i < oldData.regions.length; i++)
            this.Check(oldData.regions[i].page === undefined,
                       "a region is saved without geometry until placed");

        const parsed = Document.parse(oldJSON);
        this.engine.evaluateDocument(parsed);
        Document.placeFlow(parsed);
        for (let i = 0; i < parsed.regions.length; i++) {
            const geometry = Document.geometryOf(parsed.regions[i]);
            this.Check(geometry !== null,
                       "the migration gives every region a place");
            this.Eq(geometry.page, 1, "the short paper stays on page 1");
            this.Eq(geometry.x, parsed.margin, "the region starts at the margin");
        }
        this.Check(parsed.regions[1].y > parsed.regions[0].y,
                   "the regions are placed in reading order");
        this.Eq(parsed.regions[2].height, 226, "the plot keeps its usual height");

        /* A resize is saved and read back, and it is not part of the result. */
        const plot = parsed.regions[2];
        const key = Document.regionKey(plot);
        plot.height = 300;
        plot.width = 400;
        this.Eq(Document.regionKey(plot), key,
                "resizing a region does not invalidate its result");
        const again = Document.parse(parsed.toJSON());
        this.Eq(again.regions[2].height, 300, "the new height is saved");
        this.Eq(again.regions[2].width, 400, "the new width is saved");
        this.Eq(Pdf.height(plot), 300, "the PDF reserves the resized height");

        const path = Path.Join(Application.CacheDirectory,
                               "math-sheet-geometry.pdf");
        this.Check(Pdf.write(path, parsed, this.engine) >= 1,
                   "the placed paper still writes a PDF");
        File.Delete(path);
    }

    testTextHeading() {
        const document = this.doc();
        document.regions.push({ type: "text", source: "A heading",
                                style: "heading" });
        document.regions.push({ type: "text", source: "Body text" });
        this.Check(Pdf.height(document.regions[0]) >
                   Pdf.height(document.regions[1]),
                   "a heading takes more room");

        const parsed = Document.parse(document.toJSON());
        this.Eq(parsed.regions[0].style, "heading");
        this.Eq(parsed.regions[1].style, "body");

        const tex = Latex.document(document);
        this.Check(tex.indexOf("\\section*{A heading}") > 0,
                   "the heading becomes a section");

        const path = Path.Join(Application.CacheDirectory,
                               "math-heading-test.pdf");
        const pages = Pdf.write(path, document, this.engine);
        this.Check(pages >= 1, "the heading PDF has a page");
        this.Check(File.Info(path).Size > 0, "the heading PDF was written");
        File.Delete(path);
    }

    /* A control links a slider, stepper or check to a scalar number
     * definition; the value lives in that definition's source, keeps its
     * unit, and the pass computes the control's runtime fields. */
    testControls() {
        const document = this.doc();
        this.math(document, "mass := 2 kg");
        this.math(document, "force := mass*3 m/s^2");
        this.math(document, "flag := 0");
        document.regions.push({ type: "control", name: "mass", kind: "slider",
                                min: 0, max: 10, step: 1,
                                page: 1, x: 48, y: 120, width: 240, height: 48 });
        document.regions.push({ type: "control", name: "mass", kind: "stepper",
                                min: 0, max: 10, step: 0.5,
                                page: 1, x: 48, y: 180, width: 240, height: 48 });
        document.regions.push({ type: "control", name: "flag", kind: "check",
                                page: 1, x: 48, y: 240, width: 240, height: 48 });
        this.engine.evaluateDocument(document);
        const slider = document.regions[3];
        const stepper = document.regions[4];
        const check = document.regions[5];
        this.Eq(slider.value, 2);
        this.Eq(slider.unit, "kg");
        this.Eq(slider.checked, true);
        this.Eq(slider.error, "");
        this.Eq(SheetControl.label(slider), "mass = 2 kg");
        this.Eq(check.value, 0);
        this.Eq(check.checked, false);
        this.Eq(SheetControl.quantize(stepper, 3.26), 3.5);
        this.Eq(SheetControl.stepValue(stepper, 1), 2.5);
        const track = SheetControl.trackGeometry(240, 48);
        this.Eq(SheetControl.trackValue(slider, 240, 48, track.x1), 10);
        this.Check(SheetControl.hit(slider, 240, 48, 120, track.y) === "track",
                   "the slider track is interactive");
        const boxes = SheetControl.stepGeometry(240, 48);
        this.Check(SheetControl.hit(stepper, 240, 48, boxes.plus.x + 2,
                               boxes.plus.y + 2) === "plus", "the plus button");
        this.Check(SheetControl.hit(stepper, 240, 48, boxes.minus.x + 2,
                               boxes.minus.y + 2) === "minus", "the minus button");
        const box = SheetControl.checkGeometry(240, 48);
        this.Check(SheetControl.hit(check, 240, 48, box.x + 2,
                               box.y + 2) === "check", "the check box");

        this.Check(SheetControl.writeValue(document, slider, 7.2), "the slider writes");
        this.Eq(document.regions[0].source, "mass := 7 kg");
        this.Eq(slider.value, 7);
        this.Check(SheetControl.writeValue(document, stepper, 7.5), "the stepper writes");
        this.Eq(document.regions[0].source, "mass := 7.5 kg");
        this.engine.evaluateDocument(document);
        this.Check(document.regions[1].result === "22.5 N",
                   document.regions[1].result);
        this.Check(SheetControl.writeValue(document, check, SheetControl.toggleValue(check)),
                   "the check toggles");
        this.Eq(document.regions[2].source, "flag := 1");
        this.Check(SheetControl.writeValue(document, check, SheetControl.toggleValue(check)),
                   "the check toggles back");
        this.Eq(document.regions[2].source, "flag := 0");

        document.regions[0].locked = true;
        this.Check(!SheetControl.writeValue(document, slider, 9),
                   "a protected definition is not driven");
        this.Eq(document.regions[0].source, "mass := 7.5 kg");
        delete document.regions[0].locked;

        const bad = { type: "control", name: "nope", kind: "slider",
                      page: 1, x: 48, y: 300, width: 240, height: 48 };
        document.regions.push(bad);
        this.engine.evaluateDocument(document);
        this.Check(bad.error.indexOf("single number") >= 0, bad.error);
        this.Check(SheetControl.label(bad) === bad.error, SheetControl.label(bad));

        const data = Document.regionData({ type: "control", kind: "check",
                                           name: "x", min: 4, max: 2, step: -1 });
        this.Eq(JSON.stringify(data),
                JSON.stringify({ type: "control", name: "x", kind: "check",
                                 min: 0, max: 1, step: 1 }));
        const parsed = Document.parse(document.toJSON());
        this.Eq(parsed.regions.filter((r) => r.type === "control").length, 4);
        this.Check(Latex.document(document).indexOf("mass = 7.5 kg") >= 0,
                   "the LaTeX export names the control value");
        this.Check(Mathml.document(document).indexOf("mass = 7.5 kg") >= 0,
                   "the MathML export names the control value");
        const path = Path.Join(Application.CacheDirectory,
                               "math-control-test.pdf");
        this.Check(Pdf.write(path, document, this.engine) >= 1,
                   "the control PDF has a page");
        this.Check(File.Info(path).Size > 0, "the control PDF was written");
        File.Delete(path);
    }

    /* Every kind the window and the exports know has one normalizer in
     * `Document.kinds`; parse and regionData both go through it, so a bare
     * region opens with its defaults and normalizing it twice changes
     * nothing.  An unknown type is dropped, not guessed at. */
    testRegionKinds() {
        const types = ["math", "text", "pagebreak", "separator", "control",
                       "table", "image", "plot", "plot3d", "solve", "ode"];
        this.Eq(Document.kinds.size, types.length,
                "every region kind is registered");
        this.Eq(Pdf.kinds.size, types.length,
                "every region kind has a PDF writer");
        this.Eq(Pdf.heights.size, types.length,
                "every region kind has a PDF measure");
        this.Eq(Latex.kinds.size, types.length,
                "every region kind has a LaTeX writer");
        this.Eq(Mathml.kinds.size, types.length,
                "every region kind has a MathML writer");
        for (const type of types) {
            this.Check(Document.kinds.has(type), type + " has a normalizer");
            this.Check(Pdf.kinds.has(type), type + " has a PDF writer");
            this.Check(Pdf.heights.has(type), type + " has a PDF measure");
            this.Check(Latex.kinds.has(type), type + " has a LaTeX writer");
            this.Check(Mathml.kinds.has(type), type + " has a MathML writer");
            const document = Document.parse(JSON.stringify({
                format: "bintana-mathpaper/1", regions: [{ type: type }]
            }));
            this.Eq(document.regions.length, 1,
                    type + " survives a bare parse");
            this.Eq(document.dropped.length, 0,
                    type + " is not dropped");
            const data = Document.regionData(document.regions[0]);
            this.Eq(data.type, type);
            this.Eq(JSON.stringify(Document.regionData(data)),
                    JSON.stringify(data),
                    type + " normalizes to itself");
        }

        const dropped = Document.parse(JSON.stringify({
            format: "bintana-mathpaper/1",
            regions: [{ type: "nope" }, null, { source: "no type" }]
        }));
        this.Eq(dropped.regions.length, 0, "unknown kinds are dropped");
        this.Eq(dropped.dropped.length, 3, "each drop is reported");
        this.Eq(dropped.dropped[0].type, "nope");
        this.Eq(Document.regionData({ type: "nope" }), null,
                "an unknown kind has no cache key");

        const plot = Document.regionData({ type: "plot", curves: 5,
                                           xmin: "x", xmax: "x" });
        this.Eq(plot.curves.length, 0, "curves that are no list are none");
        this.Eq(Document.regionData({ type: "plot", curves: [{ kind: "nope" }, { kind: "function", f: " " },
                                                             { kind: "function", f: "x", name: "a, b" }] })
                    .curves.map((c) => c.name).join("|"), "a, b",
                "an unknown kind and an empty function are dropped; a name keeps its comma");
        this.Eq(plot.xmin, 0, "a bad range starts at zero");
        this.Eq(plot.xmax, 1, "an empty range has a width");
        const text = Document.regionData({ type: "text", source: 7 });
        this.Eq(text.source, "", "a non-string source is empty");
    }

    /* A deterministic fuzz: any formula that parses must round-trip through
     * its source, and any region object (of any kind, with fields of any
     * type) must parse, normalize to itself and survive a second parse. */
    testParseFuzz() {
        let seed = 20261208;
        const random = () => {
            seed = (seed * 1103515245 + 12345) % 2147483648;
            return seed / 2147483648;
        };
        const pick = (list) => list[Math.floor(random() * list.length)];

        const atoms = ["x", "2", "3.5", "pi", "sin", "(", ")", "+", "-",
                       "*", "/", "^", ",", "=", ":=", "<=", "sqrt", "to",
                       "kg", " ", "−", "→", "matrix", "[", "]", "'", "!",
                       "integrate", "0", "1e-3", "∞", "θ", "diff", "{", "}"];
        let parsed = 0;
        for (let n = 0; n < 500; n++) {
            let text = "";
            const length = 1 + Math.floor(random() * 6);
            for (let i = 0; i < length; i++)
                text += pick(atoms);
            let node = null;
            try {
                node = MathAst.parse(text);
            } catch (error) {
                continue;
            }
            if (!node)
                continue;
            parsed++;
            const once = MathAst.source(node);
            const twice = MathAst.source(MathAst.parse(once));
            this.Eq(twice, once, "MathAst round trip: " + text);
        }
        this.Check(parsed > 20, "the fuzz parsed " + parsed + " formulas");

        const values = [null, 3, "text", [], {}, true, NaN, undefined,
                        "1, 2\n3, 4", "#ff0000", { a: 1 }, ["1", "2"]];
        const types = ["math", "text", "pagebreak", "separator", "control",
                       "data", "matrix", "table", "image", "plot", "plot3d",
                       "solve", "ode", "unknown"];
        const fields = ["source", "expression", "equations", "rows",
                        "xmin", "xmax", "ymin", "ymax", "surfaces", "view",
                        "crop", "pixelWidth", "pixelHeight", "order",
                        "reduce", "operation", "style", "rich", "format",
                        "x", "y", "width", "height", "nameStyles",
                        "name", "kind", "min", "max", "step"];
        for (let n = 0; n < 250; n++) {
            const region = { type: pick(types) };
            const count = Math.floor(random() * 6);
            for (let i = 0; i < count; i++)
                region[pick(fields)] = pick(values);
            const document = Document.parse(JSON.stringify({
                format: "bintana-mathpaper/1", regions: [region]
            }));
            const again = Document.parse(document.toJSON());
            this.Eq(again.regions.length, document.regions.length,
                    "a fuzzed region survives a second parse");
            if (document.regions.length)
                this.Eq(Document.regionKey(again.regions[0]),
                        Document.regionKey(document.regions[0]),
                        "a fuzzed region normalizes to itself");
        }
    }

    testDocumentRoundTrip() {
        const document = Document.example();
        const parsed = Document.parse(document.toJSON());

        this.Eq(parsed.title, document.title);
        this.Eq(parsed.regions.length, document.regions.length);
        this.Eq(parsed.regions[1].type, "math");
        this.Eq(parsed.regions[parsed.regions.length - 1].type, "text");
        for (let i = 0; i < document.regions.length; i++)
            this.Eq(Document.regionKey(parsed.regions[i]),
                    Document.regionKey(document.regions[i]),
                    "example region " + i + " survives the round trip");

        const wide = this.doc();
        wide.regions.push({ type: "text", source: "Prose", rich: true,
                            style: "body" });
        wide.regions.push({ type: "math", source: "x := 2" });
        wide.regions.push({ type: "table", rows: [["a", "b"], ["1", "2"]],
                            header: true, align: "center", border: true,
                            style: "body" });
        wide.regions.push({ type: "plot", curves: [{ kind: "function", f: "sin(x)" }], xmin: 0,
                            xmax: 1, ymin: -1, ymax: 1, equal: true });
        wide.regions.push({ type: "solve", equations: "x = 2", variables: "x",
                            mode: "minerr", constraints: "x <= 2" });
        wide.regions.push({ type: "ode", expression: "-y", x0: "0",
                            y0: "1", x1: "1", steps: "20" });
        const back = Document.parse(wide.toJSON());
        this.Eq(back.regions.length, wide.regions.length);
        for (let i = 0; i < wide.regions.length; i++)
            this.Eq(Document.regionKey(back.regions[i]),
                    Document.regionKey(wide.regions[i]),
                    "region " + i + " (" + wide.regions[i].type +
                    ") survives the round trip");
    }

    /* Find & Replace: the editable fields, case-insensitively, and never a
     * computed result. */
    testReplaceText() {
        const document = this.doc();
        document.regions.push({ type: "text", source: "The mass is mass", rich: false });
        document.regions.push({ type: "math", source: "mass := 2 kg", result: "2 kg" });
        document.regions.push({ type: "solve", equations: "mass = 2",
                                variables: "mass" });
        const count = Document.replaceText(document, "MASS", "weight");
        this.Eq(count, 4, "two in the text, one in the formula, one in the block");
        this.Eq(document.regions[0].source, "The weight is weight");
        this.Eq(document.regions[1].source, "weight := 2 kg");
        this.Eq(document.regions[1].result, "2 kg", "a result is not replaced");
        this.Eq(document.regions[2].equations, "weight = 2");
        this.Eq(document.regions[2].variables, "mass", "a variable list is not source");
        this.Eq(Document.replaceText(document, "weight", "mass", 1), 1,
                "only the region asked for");
        this.Eq(document.regions[1].source, "mass := 2 kg");
        this.Eq(Document.replaceText(document, "", "x"), 0, "an empty query does nothing");
        const locked = Document.parse(JSON.stringify({
            format: "bintana-mathpaper/1",
            regions: [{ type: "math", source: "mass := 2", locked: true }]
        }));
        this.Eq(Document.replaceText(locked, "mass", "weight"), 0,
                "a protected region is never replaced");
        this.Eq(locked.regions[0].source, "mass := 2",
                "its source is unchanged");

        const caseDoc = this.doc();
        caseDoc.regions.push({ type: "text", source: "mass Mass mass",
                               rich: false });
        this.Eq(Document.replaceText(caseDoc, "mass", "x", undefined,
                                     { matchCase: true }), 2);
        this.Eq(caseDoc.regions[0].source, "x Mass x");

        const wordDoc = this.doc();
        wordDoc.regions.push({ type: "text", source: "mass massive mass",
                               rich: false });
        this.Eq(Document.replaceText(wordDoc, "mass", "x", undefined,
                                     { wholeWord: true }), 2);
        this.Eq(wordDoc.regions[0].source, "x massive x");

        this.Eq(Document.findOccurrences("hola Hola hola", "hola", {}).length, 3);
        this.Eq(Document.findOccurrences("hola Hola hola", "hola",
                                         { matchCase: true }).length, 2);
        this.Eq(Document.findOccurrences("hola ola", "ola",
                                         { wholeWord: true }).length, 1);
    }

    /* The autosaved copy beside a paper: written, read back, removed, and no
     * copy for a paper that has never been saved. */
    testRecovery() {
        const path = Path.Join(Application.CacheDirectory, "math-recovery-test.mpaper");
        Recovery.clear(path);
        const document = Document.example();
        document.title = "Recover me";
        this.Check(Recovery.write(document, path), "the copy is written");
        this.Check(Recovery.exists(path), "and it is there");
        const read = Recovery.read(path);
        this.Check(read !== null, "and it reads back");
        if (read)
            this.Eq(read.title, "Recover me");
        Recovery.clear(path);
        this.Check(!Recovery.exists(path), "and it is removed");
        this.Check(Recovery.write(document, "") === false,
                   "a paper with no path has nowhere to put a copy");
    }

    testCloneRegion() {
        const document = Document.example();
        for (let i = 0; i < document.regions.length; i++) {
            const original = document.regions[i];
            const copy = Document.cloneRegion(original);
            this.Check(copy !== null, "every region can be duplicated");
            this.Check(copy !== original, "the copy is a new object");
            this.Eq(copy.type, original.type);
            if (copy.type === "math" || copy.type === "text")
                this.Eq(copy.source, original.source);
            else if (copy.type === "plot") {
                this.Eq(copy.expression, original.expression);
                this.Eq(copy.xmin, original.xmin);
                this.Eq(copy.xmax, original.xmax);
            }
        }
    }

    testRegionPayload() {
        const document = Document.example();
        const payload = Document.regionPayload(document.regions[1]);
        const copy = Document.regionFromPayload(payload);
        this.Check(copy !== null, "a region payload reads back");
        this.Eq(copy.type, document.regions[1].type);
        this.Eq(copy.source, document.regions[1].source);
        this.Eq(Document.regionFromPayload("not json"), null);
        this.Eq(Document.regionFromPayload("{}"), null);

        const page = Document.pagePayload(document.regions);
        const regions = Document.pageFromPayload(page);
        this.Check(regions !== null, "a page payload reads back");
        this.Eq(regions.length, document.regions.length);
        this.Eq(regions[1].source, document.regions[1].source);
        this.Eq(Document.pageFromPayload("{}"), null);
    }

    testBadDocument() {
        const error = this.Throws(() => Document.parse("{}"));
        this.Check(String(error).indexOf("not a Math Papper document") >= 0,
                   String(error));

        const dropped = Document.parse(JSON.stringify({
            format: "bintana-mathpaper/1",
            regions: [{ type: "nope" }, null,
                      { type: "math", source: "1 + 1 =" }]
        }));
        this.Eq(dropped.regions.length, 1);
        this.Eq(dropped.dropped.length, 2);
        this.Eq(dropped.dropped[0].index, 0);
        this.Eq(dropped.dropped[0].type, "nope");
        this.Eq(dropped.dropped[1].index, 1);
        this.Eq(dropped.dropped[1].type, "");
    }

    testNotationDocument() {
        const document = Document.notation();
        const parsed = Document.parse(document.toJSON());

        this.Eq(parsed.title, "Notation");
        this.Eq(parsed.regions.length, document.regions.length);
        this.Check(parsed.regions.length > 10, "the notation sheet has the forms");

        let integral = false, sum = false, limit = false, matrix = false;
        for (let i = 0; i < parsed.regions.length; i++) {
            const source = parsed.regions[i].source || "";
            if (source.indexOf("integrate(") === 0) integral = true;
            if (source.indexOf("sum(") === 0) sum = true;
            if (source.indexOf("limit(") === 0) limit = true;
            if (source.indexOf("matrix(") === 0) matrix = true;
        }
        this.Check(integral && sum && limit && matrix,
                   "the sheet names the harder forms");

        this.engine.evaluateDocument(parsed);
        for (let i = 0; i < parsed.regions.length; i++) {
            if (parsed.regions[i].type !== "math")
                continue;
            const source = parsed.regions[i].source;
            this.Eq(parsed.regions[i].error, "", source);
            const box = MathLayout.layout(source);
            this.Check(box !== null && box.ast !== null, source + " lays out");
        }
    }

    testMathAst() {
        const cases = [
            "mass := 2 kg",
            "sqrt(x^2 + 1)/(1 + x)",
            "integrate(x^2, 0, 1, x)",
            "sum(1/n^2, 1, 10, n)",
            "diff(x^3, x)",
            "limit(sin(x)/x, x, 0)",
            "2 m to ft",
            "[1,2;3,4]",
            "f(x) := x^2",
            "x^2 + 2*x + 1 =",
            "(a + b)*c"
        ];

        for (let i = 0; i < cases.length; i++) {
            const ast = MathAst.parse(cases[i]);
            const source = MathAst.source(ast);
            const again = MathAst.source(MathAst.parse(source));
            this.Eq(again, source);
        }

        const implicit = MathAst.parse("2 kg");
        this.Eq(implicit.type, "binary");
        this.Check(implicit.implicit === true, "juxtaposition is implicit multiplication");

        const conversion = MathAst.parse("2 m to ft");
        this.Eq(conversion.type, "convert");
        this.Eq(MathAst.source(conversion.value), "2 m");
        this.Eq(MathAst.source(conversion.unit), "ft");
        this.Eq(MathAst.source(MathAst.parse(MathAst.source(conversion))),
                "2 m to ft");
        /* `→` works a formula out, at its end (decision 20): an arrow
         * inside one is no conversion */
        this.Check(this.Throws(() => MathAst.parse("2 m → ft")).message.indexOf("to") >= 0);
        this.Check(this.Throws(() => MathAst.parse("2 m -> ft")).message.indexOf("to") >= 0);
        const arrow = MathAst.parse("x^2 - 1 ->");
        this.Eq(arrow.type, "eval");
        this.Eq(arrow.arrow, true);
        this.Eq(MathAst.source(arrow), "x ^ 2 - 1 →");
        this.Eq(MathAst.source(MathAst.parse("x^2 - 1 =")), "x ^ 2 - 1 =");

        const error = this.Throws(() => MathAst.parse("1 +"));
        this.Check(String(error).indexOf("ends too soon") >= 0, String(error));
    }

    testMathLatex() {
        const fraction = MathLatex.parse("$\\displaystyle \\frac{1}{3}$");
        this.Eq(fraction.type, "binary");
        this.Eq(fraction.op, "/");

        const integral = MathLatex.parse(
            "$\\displaystyle \\int_{0}^{1} x^{2} \\,dx = \\frac{1}{3}$");
        this.Eq(integral.type, "binary");
        this.Eq(integral.left.type, "call");
        this.Eq(integral.left.name, "integrate");
        this.Eq(integral.left.args.length, 4);
        this.Eq(MathAst.source(integral.left),
                "integrate(x ^ 2, 0, 1, x)");

        const sum = MathLatex.parse(
            "$\\displaystyle \\sum_{n=1}^{10} \\frac{1}{n^{2}}$");
        this.Eq(sum.type, "call");
        this.Eq(sum.name, "sum");
        this.Eq(sum.args.length, 4);
        this.Eq(MathAst.source(sum), "sum(1 / n ^ 2, 1, 10, n)");

        const limit = MathLatex.parse(
            "$\\displaystyle \\lim_{x \\to 0} \\frac{\\sin(x)}{x}$");
        this.Eq(limit.type, "call");
        this.Eq(limit.name, "limit");
        this.Eq(limit.args.length, 3);
        this.Eq(MathAst.source(limit), "limit(sin(x) / x, x, 0)");

        const matrix = MathLatex.parse(
            "$\\displaystyle \\begin{bmatrix}1 & 2 \\\\ 3 & 4\\end{bmatrix}$");
        this.Eq(matrix.type, "matrix");
        this.Eq(matrix.rows.length, 2);
        this.Eq(matrix.rows[0].length, 2);

        const root = MathLatex.parse("$\\displaystyle \\sqrt[3]{x^{2} + 1}$");
        this.Eq(root.type, "call");
        this.Eq(root.name, "root");
        this.Eq(root.args.length, 2);

        const diff = MathLatex.parse("$\\displaystyle \\operatorname{diff}(x^{3})$");
        this.Eq(diff.type, "call");
        this.Eq(diff.name, "diff");
        this.Eq(diff.args.length, 2);

        const subscript = MathLatex.parse("$x_{i} + 1$");
        this.Eq(subscript.type, "binary");
        this.Eq(subscript.left.type, "subscript");
        this.Check(this.hasSlot(MathLayout.layout("$x_{i} + 1$"), "subscript"),
                   "a subscript is a slot");

        const quantity = MathLatex.parse("$\\qty{6}{\\N}$");
        this.Eq(quantity.type, "binary");
        this.Eq(quantity.right.type, "unit");
        this.Eq(quantity.right.name, "N");
        this.Check(MathLayout.layout("$\\qty{6}{\\N}$").w > 0,
                   "a quantity with a unit lays out");
        this.Eq(MathLatex.unitText("\\mathrm{kg}\\cdot\\mathrm{m}"), "kg·m");
        this.Eq(MathLatex.unitText("\\mathrm{kg}\\cdot m"), "kg·m");
        this.Eq(MathLatex.unitText("\\frac{\\mathrm{kg}}{\\mathrm{s}^{2}}"),
                "kg/s^2");
        this.Eq(MathLatex.unitText("\\Omega"), "Ω");
        this.Eq(MathLatex.unitText("\\micro\\second"), "µs");

        const boxes = [
            "$\\displaystyle \\frac{1}{3}$",
            "$\\displaystyle \\int_{0}^{1} x^{2} \\,dx = \\frac{1}{3}$",
            "$\\displaystyle \\sum_{n=1}^{10} \\frac{1}{n^{2}}$",
            "$\\displaystyle \\lim_{x \\to 0} \\frac{\\sin(x)}{x}$",
            "$\\displaystyle \\begin{bmatrix}1 & 2 \\\\ 3 & 4\\end{bmatrix}$"
        ];
        for (let i = 0; i < boxes.length; i++) {
            const box = MathLayout.layout(boxes[i]);
            this.Check(box !== null && box.ast !== null, "LaTeX " + i + " lays out");
            this.slotsInside(box);
        }

        const error = this.Throws(() => MathLatex.parse("\\unknown{x}"));
        this.Check(String(error).indexOf("unknown command") >= 0, String(error));
    }

    testPrototypeNames() {
        this.Eq(Engine.substitute("constructor + x", { x: "2" }, ""),
                "constructor + (2)");
        this.Eq(Engine.substitute("toString", {}, ""), "toString");

        const error = this.Throws(() => MathLatex.parse("\\constructor{x}"));
        this.Check(String(error).indexOf("unknown command") >= 0, String(error));

        const document = this.doc();
        this.math(document, "constructor := 2");
        this.math(document, "constructor + 1");
        this.engine.evaluateDocument(document);
        this.Eq(document.regions[0].error, "");
        this.Eq(document.regions[1].result, "3");
    }

    testSyntaxPreferences() {
        try {
            const prefs = MathSyntax.set(",", ",");
            this.Eq(prefs.decimal, ",");
            this.Eq(prefs.argument, ";");
            this.Eq(MathSyntax.displayNumber("3.14"), "3,14");
            this.Eq(MathSyntax.displayNumber("1e-3"), "1e-3");
            this.Eq(MathSyntax.inputKey("KP_Decimal"), ".");
            this.Eq(MathSyntax.inputKey("KP_Separator"), ".");
            this.Eq(MathSyntax.inputKey("period"), ".");
            this.Eq(MathSyntax.inputKey("comma"), ".");
            this.Eq(MathSyntax.inputKey("semicolon"), ",");
            this.Eq(MathSyntax.displayArgument(), ";");
            const box = MathLayout.layout("f(1.5, 2)");
            const leaves = [];
            for (const slot of box.slots)
                if (slot.kind === "leaf")
                    leaves.push(slot.text);
            this.Check(leaves.indexOf("1,5") >= 0, JSON.stringify(leaves));

            MathSyntax.set(".", ",");
            this.Eq(MathSyntax.inputKey("comma"), ",");
            this.Eq(MathSyntax.inputKey("semicolon"), "");
            this.Eq(MathSyntax.inputKey("period"), ".");
            this.Eq(MathSyntax.inputKey("KP_Decimal"), ".", "keypad decimal");
            MathSyntax.set(".", ";");
            this.Eq(MathSyntax.inputKey("comma"), "");
            this.Eq(MathSyntax.inputKey("semicolon"), ",");
            this.Eq(MathSyntax.displayNumber("3.14"), "3.14");
            const canvas = MathLayout.layout("f(1.5, 2)");
            const plain = canvas.slots.filter((slot) => slot.kind === "leaf")
                                      .map((slot) => slot.text);
            this.Check(plain.indexOf("1.5") >= 0, JSON.stringify(plain));
        } finally {
            MathSyntax.set(".", ",");
        }
    }

    testResultFormat() {
        const decimal = ResultFormat.of({ mode: "decimal", places: 2,
                                          trailing: false });
        this.Eq(ResultFormat.text("1234.5678", decimal), "1234.57");
        this.Eq(ResultFormat.text("6 N", decimal), "6 N");
        this.Eq(ResultFormat.text("1/3 ≈ 0.333", decimal),
                "1/3 ≈ 0.333");
        const trailing = ResultFormat.of({ mode: "decimal", places: 2,
                                           trailing: true });
        this.Eq(ResultFormat.text("6 N", trailing), "6.00 N");

        const scientific = ResultFormat.of({ mode: "scientific", places: 3,
                                             trailing: false });
        this.Eq(ResultFormat.text("1234.5678", scientific), "1.235×10^3");
        /* A unit that begins with a symbol the source uses is still a unit:
         * µ (the prefixes Qalculate writes), Ω, Å, % and ° formatted, while
         * an exact side or a fraction keeps its source. */
        this.Eq(ResultFormat.text("123.4 μm ∕ s", scientific),
                "1.234×10^2 μm ∕ s");
        this.Eq(ResultFormat.text("2.5 Ω", scientific), "2.5×10^0 Ω");
        this.Eq(ResultFormat.text("12.5 %", scientific), "1.25×10^1 %");
        this.Eq(ResultFormat.text("123 + 57 ∕ 125 = 123.456", scientific),
                "123 + 57 ∕ 125 = 123.456");
        this.Eq(ResultFormat.text("5 ± 0.1", scientific), "5 ± 0.1");
        this.Eq(ResultFormat.scientific(1000, 3), "1.000×10^3");
        this.Eq(ResultFormat.scientific(1e6, 3), "1.000×10^6");
        this.Eq(ResultFormat.scientific(9.9999, 3), "1.000×10^1");
        this.Eq(ResultFormat.scientific(-1000, 3), "-1.000×10^3");
        const engineering = ResultFormat.of({ mode: "engineering", places: 2,
                                              trailing: false });
        this.Eq(ResultFormat.text("1234.5678", engineering), "1.23×10^3");
        this.Eq(ResultFormat.text("628.3185307 mm", engineering), "628.32 mm");
        this.Eq(ResultFormat.engineering(628.3185307, 2), "628.32");
        this.Eq(ResultFormat.engineering(1000, 2), "1.00×10^3");

        this.Eq(ResultFormat.engineering(1000, 2), "1.00×10^3");
        this.Eq(ResultFormat.engineering(1e6, 2), "1.00×10^6");
        this.Eq(ResultFormat.engineering(999.9999, 2), "1.00×10^3");

        const region = { type: "math", source: "x =", result: "1234.5678",
                         format: decimal };
        this.Eq(Pdf.result(region), "1234.57");
        this.Eq(Pdf.result({ type: "math", source: "1 + 2", result: "3" }), "");
        const key = Document.regionKey(region);
        region.format = ResultFormat.of({ mode: "decimal", places: 4,
                                          trailing: true });
        this.Eq(Document.regionKey(region), key,
                "formatting a result does not evaluate it again");

        const document = this.doc();
        document.regions.push(region);
        const parsed = Document.parse(document.toJSON());
        this.Eq(parsed.regions[0].format.places, 4,
                "the result format is saved");
        this.Eq(parsed.regions[0].format.trailing, true);

        /* A region with a format asks its unit unprefixed: the number the
         * paper writes is the value, and `123.4 µm` would hide it. */
        const unprefixed = this.doc();
        this.math(unprefixed, "v := 0.0001234 m/s");
        this.math(unprefixed, "v =");
        unprefixed.regions[1].format = scientific;
        this.engine.evaluateDocument(unprefixed);
        this.Eq(unprefixed.regions[1].error, "");
        this.Check(unprefixed.regions[1].result.indexOf("µm") < 0,
                   unprefixed.regions[1].result);
        this.Eq(ResultFormat.text(unprefixed.regions[1].result, scientific),
                "1.234×10^-4 m ∕ s");
    }

    testOperatorEdit() {
        const fraction = MathLayout.layout("1/2");
        let bar = null;
        for (let i = 0; i < fraction.slots.length; i++)
            if (fraction.slots[i].kind === "fraction.op")
                bar = fraction.slots[i];
        this.Check(bar !== null, "the fraction bar is a slot");
        const binary = MathEdit.target(bar);
        this.Eq(binary.type, "binary");
        this.Eq(binary.op, "/");
        binary.op = "*";
        this.Eq(MathAst.source(binary), "1 * 2");

        const sum = MathLayout.layout("1 + 2");
        let sign = null;
        for (let i = 0; i < sum.slots.length; i++)
            if (sum.slots[i].kind === "binary.op")
                sign = sum.slots[i];
        this.Check(sign !== null, "a binary operator is a slot");
        this.Eq(MathEdit.target(sign).op, "+");

        const result = MathLayout.layout("1 + 2 =");
        let equals = null;
        for (let i = 0; i < result.slots.length; i++)
            if (result.slots[i].kind === "eval.op")
                equals = result.slots[i];
        this.Check(equals !== null, "the trailing = is a slot");
        this.Eq(MathEdit.target(equals).type, "eval");
    }

    testMathEdit() {
        this.Eq(MathEdit.normalizeKey("KP_7"), "7");
        this.Eq(MathEdit.normalizeKey("KP_0"), "0");
        this.Eq(MathEdit.normalizeKey("KP_Add"), "+");
        this.Eq(MathEdit.normalizeKey("KP_Subtract"), "-");
        this.Eq(MathEdit.normalizeKey("KP_Multiply"), "*");
        this.Eq(MathEdit.normalizeKey("KP_Divide"), "/");
        this.Eq(MathEdit.normalizeKey("KP_Decimal"), ".");
        this.Eq(MathEdit.normalizeKey("KP_Equal"), "=");
        this.Eq(MathEdit.normalizeKey("KP_Left"), "Left");
        this.Eq(MathEdit.normalizeKey("a"), "a");

        const sum = MathAst.parse("1 + 2");
        this.Eq(MathEdit.lastLeaf(sum).text, "2");
        const evaluated = MathEdit.wrap(sum, sum, "=");
        this.Eq(evaluated.root.type, "eval");
        this.Eq(MathAst.source(evaluated.root), "1 + 2 =");

        const x = MathAst.parse("x");
        this.Eq(MathEdit.wrap(x, x, "paren").root.type, "group");
        this.Eq(MathEdit.wrap(x, x, "negate").root.type, "unary");
        const name = MathAst.parse("abc");
        const split = MathEdit.divide(name, name, 1);
        this.Eq(MathAst.source(split.root), "a / bc");
        this.Eq(MathAst.source(split.target), "bc");
        const n = MathAst.parse("n");
        this.Eq(MathEdit.wrap(n, n, "product").root.name, "product");
        const square = MathAst.parse("x^2");
        this.Eq(MathEdit.wrap(square, square, "diff").root.name, "diff");
        const ratio = MathAst.parse("sin(x)/x");
        this.Eq(MathEdit.wrap(ratio, ratio, "limit").root.name, "limit");

        const conversion = MathAst.parse("2 m to ft");
        this.Eq(MathEdit.target({ kind: "convert.unit", node: conversion }),
                conversion.unit);
        this.Eq(MathEdit.target({ kind: "convert.value", node: conversion }),
                conversion.value);
        this.Eq(MathEdit.target({ kind: "convert.op", node: conversion }),
                conversion);
        const converted = MathEdit.replace(conversion, conversion.unit,
                                           { type: "sym", name: "cm" });
        this.Eq(MathAst.source(converted), "2 m to cm");

        let root = MathAst.parse("x + 1");
        let box = MathLayout.layoutTree(root);
        let slot = null;
        for (let i = 0; i < box.slots.length; i++)
            if (box.slots[i].kind === "leaf" && box.slots[i].node.type === "sym")
                slot = box.slots[i];

        this.Check(slot !== null, "a leaf has an edit slot");
        let target = MathEdit.target(slot);
        this.Eq(target.name, "x");

        let typed = MathEdit.type(root, target, "2");
        this.Eq(MathAst.source(typed.root), "x2 + 1");

        let wrapped = MathEdit.wrap(root, target, "/");
        this.Eq(wrapped.root.left.type, "binary");
        this.Eq(wrapped.root.left.op, "/");
        this.Eq(wrapped.target.type, "empty");

        root = MathAst.parse("1/3");
        box = MathLayout.layoutTree(root);
        const denominator = this.slot(box, "fraction.denominator");
        this.Eq(MathEdit.target(denominator).text, "3");

        root = MathAst.parse("x");
        typed = MathEdit.type(root, MathEdit.target(MathLayout.layoutTree(root).slots[0]), "y");
        this.Eq(MathAst.source(typed.root), "xy");

        /* A division factor of a juxtaposition keeps its parentheses when it
         * is written back as linear source, or `2/3 kg` would read differently. */
        this.Eq(MathAst.source(MathAst.parse("2/3 kg")), "(2 / 3) kg");

        root = MathAst.parse("x + 1");
        box = MathLayout.layoutTree(root);
        const leaves = [];
        for (let i = 0; i < box.slots.length; i++)
            if (box.slots[i].kind === "leaf")
                leaves.push(box.slots[i].node);
        this.Eq(leaves.length, 2);
        this.Eq(MathEdit.commonAncestor(root, leaves[0], leaves[1]), root);
        this.Check(MathEdit.contains(root, leaves[0]), "a leaf is in its tree");
        this.Check(!MathEdit.contains(root, { type: "sym", name: "x" }),
                   "another node is not");
        /* a slot selection is the subexpression its common node writes:
         * a collapsed selection or one across the whole formula is null */
        root = MathAst.parse("diff(x*sin(x), x) + 1");
        const call = root.left;
        const product = call.args[0];
        this.Eq(MathEdit.selectionSource(root,
                    { kind: "leaf", node: product.left },
                    { kind: "leaf", node: product.right }),
                MathAst.source(product), "the selected argument");
        this.Eq(MathEdit.selectionSource(root,
                    { kind: "leaf", node: product.left },
                    { kind: "leaf", node: product.left }), null,
                "a collapsed selection");
        this.Eq(MathEdit.selectionSource(root,
                    { kind: "leaf", node: product.left },
                    { kind: "leaf", node: root.right }), null,
                "a selection across the root is the whole formula");
        this.Eq(MathEdit.selectionSource(root,
                    { kind: "leaf", node: MathEdit.empty() },
                    { kind: "leaf", node: product.right }), null,
                "an empty slot is not a subexpression");

        root = MathAst.parse("[1,2;3,4]");
        box = MathLayout.layoutTree(root);
        const cell = box.slots[0];
        const cellNode = MathEdit.target(cell);
        this.Check(cellNode !== null, "a matrix cell has a target");
        typed = MathEdit.type(root, cellNode, "5");
        this.Check(MathAst.source(typed.root).indexOf("15") >= 0,
                   MathAst.source(typed.root));

        root = MathAst.parse("f(x) := x^2");
        box = MathLayout.layoutTree(root);
        const nameSlot = this.slot(box, "assign.lhs");
        const nameNode = MathEdit.target(nameSlot);
        this.Eq(nameNode.type, "assign");
        MathEdit.nameEdit(root, nameNode, "", true);
        this.Eq(root.lhs, "(x)");
        MathEdit.nameEdit(root, nameNode, "g", false);
        this.Eq(root.lhs, "g(x)");
        this.Eq(MathAst.source(root), "g(x) := x ^ 2");

        root = MathAst.parse("[1,2;3,4]");
        box = MathLayout.layoutTree(root);
        let context = MathEdit.matrixContext(root, root);
        this.Check(context !== null, "a matrix has a context");
        MathEdit.matrixChange(root, context, "row+");
        this.Eq(root.rows.length, 3);
        context = MathEdit.matrixContext(root, root.rows[0][0]);
        MathEdit.matrixChange(root, context, "col+");
        this.Eq(root.rows[0].length, 3);
        context = MathEdit.matrixContext(root, root.rows[0][0]);
        MathEdit.matrixChange(root, context, "row-");
        this.Eq(root.rows.length, 2);
        context = MathEdit.matrixContext(root, root.rows[0][0]);
        MathEdit.matrixChange(root, context, "col-");
        this.Eq(root.rows[0].length, 2);

        root = MathAst.parse("f(x) := x");
        let signature = MathEdit.signatureContext(root, root, 0);
        this.Check(signature !== null, "a function has a signature");
        MathEdit.parameterChange(signature, "add");
        this.Eq(root.lhs, "f(x, y)");
        signature = MathEdit.signatureContext(root, root, 1);
        MathEdit.parameterChange(signature, "add");
        this.Eq(root.lhs, "f(x, y, z)");
        signature = MathEdit.signatureContext(root, root, 1);
        MathEdit.parameterChange(signature, "remove");
        this.Eq(root.lhs, "f(x, z)");
        signature = MathEdit.signatureContext(root, root, 0);
        MathEdit.parameterChange(signature, "remove");
        MathEdit.parameterChange(signature, "remove");
        this.Eq(root.lhs, "f()");
        this.Check(MathLayout.layoutTree(root) !== null, "an empty parameter list lays out");

        root = MathAst.parse("f(x, y) := x + y");
        box = MathLayout.layoutTree(root);
        const params = [];
        for (let i = 0; i < box.slots.length; i++)
            if (box.slots[i].kind === "assign.param")
                params.push(box.slots[i]);
        this.Eq(params.length, 2);
        MathEdit.parameterEdit(root, 1, "", true);
        MathEdit.parameterEdit(root, 1, "z", false);
        this.Eq(root.lhs, "f(x, z)");
        this.Eq(MathAst.source(root), "f(x, z) := x + y");

        root = MathAst.parse("x + 1");
        box = MathLayout.layoutTree(root);
        leaves.length = 0;
        for (let i = 0; i < box.slots.length; i++)
            if (box.slots[i].kind === "leaf")
                leaves.push(box.slots[i].node);
        let moved = MathEdit.move(root, leaves[0], leaves[1]);
        this.Check(moved !== null, "two leaves can swap");
        this.Eq(MathAst.source(moved.root), "1 + x");
        this.Check(MathEdit.move(root, root, leaves[0]) === null,
                   "a node cannot move into itself");

        root = MathAst.parse("x");
        box = MathLayout.layoutTree(root);
        const empty = { type: "empty" };
        const movedLeaf = root;
        root = { type: "binary", op: "+", left: root,
                 right: empty, implicit: false };
        moved = MathEdit.move(root, root.left, empty);
        this.Check(moved !== null && moved.root.right === movedLeaf,
                   "a leaf moves into an empty slot");

        root = MathAst.parse("x + 1");
        box = MathLayout.layoutTree(root);
        leaves.length = 0;
        for (let i = 0; i < box.slots.length; i++)
            if (box.slots[i].kind === "leaf")
                leaves.push(box.slots[i].node);
        const copied = MathEdit.copy(root, leaves[0], leaves[1]);
        this.Check(copied !== null, "a leaf can be copied");
        this.Eq(MathAst.source(copied.root), "x + x");
        this.Check(copied.root.left === leaves[0], "the source stays in place");
        this.Check(copied.root.right !== leaves[0], "the copy is a new tree");
        this.Check(MathEdit.copy(root, root, leaves[0]) === null,
                   "a node cannot be copied into itself");

        root = MathAst.parse("123");
        const number = root;
        let edited = MathEdit.typeAt(root, number, "9", 1);
        this.Eq(number.text, "1923");
        this.Eq(edited.index, 2);
        edited = MathEdit.backspaceAt(root, number, 2);
        this.Eq(number.text, "123");
        this.Eq(edited.index, 1);
        edited = MathEdit.typeAt(root, number, "0", 0);
        this.Eq(number.text, "0123");
        root = MathAst.parse("123");
        edited = MathEdit.typeAt(root, root, "x", 1);
        this.Eq(MathAst.source(edited.root), "1 x 23");
        this.Eq(edited.target.name, "x");
        this.Eq(edited.index, 1);

        /* a letter after a number is a unit or a factor, never its
         * replacement: 3m, a := 12 kg / 2 */
        root = MathAst.parse("a := 3");
        edited = MathEdit.typeAt(root, root.value, "m", 1);
        this.Eq(MathAst.source(edited.root), "a := 3 m");
        this.Eq(edited.target.name, "m");
        edited = MathEdit.typeAt(edited.root, edited.target, "s", 1);
        this.Eq(MathAst.source(edited.root), "a := 3 ms");
        root = MathAst.parse("12");
        edited = MathEdit.typeAt(root, root, "k", 2);
        edited = MathEdit.typeAt(edited.root, edited.target, "g", 1);
        this.Eq(MathAst.source(edited.root), "12 kg");
        /* scientific notation typed: 2e5 and 2.5e-3 are numbers, as the
         * linear source reads them; 2 e alone stays 2 times e */
        root = MathAst.parse("2");
        edited = MathEdit.typeAt(root, root, "e", 1);
        this.Eq(MathAst.source(edited.root), "2 e");
        edited = MathEdit.typeAt(edited.root, edited.target, "5", 1);
        this.Eq(MathAst.source(edited.root), "2e5");
        this.Eq(edited.target.type, "num");
        root = MathAst.parse("x := 2.5");
        edited = MathEdit.typeAt(root, root.value, "e", 3);
        edited = MathEdit.exponentSign(edited.root, edited.target, 1);
        edited = MathEdit.typeAt(edited.root, edited.target, "3",
                                 edited.index);
        this.Eq(MathAst.source(edited.root), "x := 2.5e-3");
        edited = MathEdit.typeAt(edited.root, edited.target, ".", 7);
        this.Eq(edited.target.text, "2.5e-3", "no point in an exponent");
        root = MathAst.parse("a e");
        this.Check(MathEdit.exponentSign(root, root.right, 1) === null,
                   "a name times e is no mantissa");

        /* a literal subscript: `.` or `_` at the end of a name, as Mathcad's
         * period; the name is v_0, never replaced by the number 0. */
        root = MathAst.parse("v");
        edited = MathEdit.typeAt(root, root, ".", 1);
        this.Eq(edited.target.name, "v_");
        edited = MathEdit.typeAt(edited.root, edited.target, "0", 2);
        this.Eq(MathAst.source(edited.root), "v_0");
        edited = MathEdit.typeAt(edited.root, edited.target, "_", 3);
        this.Eq(MathAst.source(edited.root), "v_0", "one subscript");
        this.Check(Mathml.node(MathAst.parse("v_0")).indexOf("<msub>") === 0,
                   Mathml.node(MathAst.parse("v_0")));

        root = MathAst.parse("acc / 2");
        edited = MathEdit.implicitProduct(root, root, "s");
        this.Eq(MathAst.source(edited.root), "(acc / 2) s");

        root = MathAst.parse("(a + b)/(c - 2)");
        const numerator = root.left;
        const path = MathEdit.path(root, numerator);
        this.Check(path !== null, "a node has a path");
        this.Eq(MathEdit.nodeAt(root, path), numerator);
        const leaf = MathEdit.firstLeaf(numerator);
        const leafPath = MathEdit.path(root, leaf);
        this.Check(leafPath !== null, "a leaf has a path");
        this.Eq(MathEdit.nodeAt(root, leafPath), leaf);
        this.Check(MathEdit.path(root, { type: "empty" }) === null,
                   "a foreign node has no path");

        const templates = ["integral", "sum", "matrix"];
        for (let i = 0; i < templates.length; i++) {
            root = MathAst.parse("x");
            const target = MathEdit.target(MathLayout.layoutTree(root).slots[0]);
            wrapped = MathEdit.wrap(root, target, templates[i]);
            this.Check(wrapped.root !== null, templates[i] + " makes a tree");
            this.Check(wrapped.target !== null, templates[i] + " has a cursor");
            const box = MathLayout.layoutTree(wrapped.root);
            this.Check(box !== null && box.slots.length > 0,
                       templates[i] + " lays out");
        }
    }

    testMathSlots() {
        const fraction = MathLayout.layout("1/3");
        this.Check(fraction !== null && fraction.w > 0, "a fraction has width");
        this.Check(fraction.h > 20, "a fraction is two lines high");
        this.Check(this.hasSlot(fraction, "fraction.numerator"), "the numerator is a slot");
        this.Check(this.hasSlot(fraction, "fraction.denominator"), "the denominator is a slot");

        const assignment = MathLayout.layout("mass := 2 kg");
        this.Check(assignment !== null && assignment.w > 20, "an assignment lays out");
        this.Check(this.hasSlot(assignment, "assign.lhs"), "the name is a slot");
        this.Check(this.hasSlot(assignment, "assign.value"), "the value is a slot");
        this.Eq(MathLayout.slotAt("mass := 2 kg", 4, 4).kind, "assign.lhs");

        const conversion = MathLayout.layout("2 m to ft =");
        this.Check(this.hasSlot(conversion, "convert.value"),
                   "the value before to is a slot");
        this.Check(this.hasSlot(conversion, "convert.unit"),
                   "the unit after to is a slot");
        this.Check(this.hasSlot(conversion, "convert.op"),
                   "the word to is a slot");

        /* The unit slot is still there when the unit has not been typed:
         * the empty box and the word are both reachable, so the conversion
         * can be filled or taken away. */
        const pending = MathLayout.layout("2 m to");
        this.Check(this.hasSlot(pending, "convert.op"),
                   "an unfinished conversion keeps its to");
        this.Check(this.hasSlot(pending, "empty"),
                   "the missing unit is an empty slot");

        /* An approximate result is drawn from its text, `≈` and all: a
         * leading relation parses and the box is math, not a text fallback. */
        const approximate = MathLayout.layout("≈ 6.283×10^2 mm");
        this.Check(approximate !== null && approximate.ast !== null,
                   "an approximate result lays out as math");
        this.Eq(MathAst.source(MathAst.parse("≈ 6.283×10^2 mm")),
                "≈ 6.283 × 10 ^ 2 mm");

        /* A `×` is a times sign and keeps its glyph; `·` is the
         * multiplication the style draws, and reads as `*`. */
        this.Eq(MathAst.source(MathAst.parse("2 × 3")), "2 × 3");
        this.Eq(MathAst.source(MathAst.parse("2·3")), "2 * 3");

        /* A quantity over a unit keeps the unit together: the value sits
         * beside a fraction of the unit alone (`25 · (m/s)`), not under one
         * bar with it, which reads as a division of the value.  `1/3` and
         * `x/y` are fractions of the whole ratio. */
        const speed = MathLayout.layout("1.234×10^-4 m/s");
        const numerator = this.slot(speed, "fraction.numerator");
        this.Check(numerator !== null, "the unit is a fraction of its own");
        this.Eq(MathAst.source(MathEdit.target(numerator)), "m");
        const ratio = MathLayout.layout("x/y");
        this.Check(this.slot(ratio, "fraction.numerator") !== null,
                   "x/y is a fraction of the whole ratio");
        this.Eq(MathAst.source(MathEdit.target(this.slot(ratio, "fraction.numerator"))),
                "x");
        const third = MathLayout.layout("1/3");
        this.Check(this.slot(third, "fraction.numerator") !== null,
                   "1/3 is a fraction");
        const square = MathLayout.layout("m/s^2");
        this.Eq(MathAst.source(MathEdit.target(this.slot(square, "fraction.numerator"))),
                "m");
        /* a result's power comes as one name (`s²`): the unit is still a
         * fraction of its own beside the value, not the value over `s²` */
        const squared = MathLayout.layout("3.267949192 m ∕ s²");
        this.Eq(MathAst.source(MathEdit.target(this.slot(squared, "fraction.numerator"))),
                "m");
        const ratioSquared = MathLayout.layout("a ∕ b²");
        this.Eq(MathAst.source(MathEdit.target(this.slot(ratioSquared, "fraction.numerator"))),
                "a");
        const unit = MathLayout.unitSplit(MathAst.parse("25 m/s"));
        this.Check(unit !== null, "25 m/s splits the unit from the value");
        this.Eq(MathAst.source(unit.rest), "25");
        this.Eq(MathAst.source(unit.unit), "m");
        this.Eq(MathLayout.unitSplit(MathAst.parse("1/3")) , null);

        this.Eq(MathLayout.MathConstants.AxisHeight, 0.258);
        this.Eq(MathLayout.MathConstants.ScriptPercentScaleDown, 0.70);
        this.Eq(MathLayout.scriptScale(1), 0.70);
        this.Eq(MathLayout.scriptScale(2), 0.55);
        this.Check(Math.abs(MathLayout.fontPixels("STIX 11") - 14.6667) < 0.01,
                   "a Pango point size becomes pixels");
        const nestedFraction = MathLayout.layout("1/(1 + 1/(1 + 1/x))");
        const scales = [];
        for (let i = 0; i < nestedFraction.slots.length; i++)
            if (nestedFraction.slots[i].kind === "leaf")
                scales.push(nestedFraction.slots[i].scale);
        this.Check(scales.indexOf(0.70) >= 0,
                   "a nested fraction is one script level down");
        this.Check(scales.indexOf(0.55) >= 0,
                   "a twice-nested fraction is two script levels down");
        const nestedPower = MathLayout.layout("x^(a^b)");
        const powerScales = [];
        for (let i = 0; i < nestedPower.slots.length; i++)
            if (nestedPower.slots[i].kind === "leaf")
                powerScales.push(nestedPower.slots[i].scale);
        this.Check(powerScales.indexOf(0.70) >= 0 &&
                   powerScales.indexOf(0.55) >= 0,
                   "a power of a power steps down two levels");

        const power = MathLayout.layout("x^2");
        this.Check(this.hasSlot(power, "power.exponent"), "the exponent is a slot");
        const exponent = this.slot(power, "power.exponent");
        const inside = MathLayout.slotAt("x^2", exponent.x + 1, exponent.y + 1);
        this.Check(inside !== null &&
                   (inside.kind === "power.exponent" || inside.kind === "leaf"),
                   "a click in the exponent finds the exponent");

        const matrix = MathLayout.layout("[1,2;3,4]");
        this.Eq(this.countSlot(matrix, "matrix.cell"), 4);
        /* a fence taller than the font's largest variant is drawn to size:
         * a column of fractions, a system of equations, stays inside it */
        for (const fence of ["[", "]", "(", ")"])
            this.Check(MathLayout.delimiter(fence, 200, 0).h >= 200,
                       fence + " is " + MathLayout.delimiter(fence, 200, 0).h + " high for 200");
        this.Check(this.hasSlot(matrix, "matrix.cell"), "a matrix has cells");

        const integral = MathLayout.layout("integrate(x^2, 0, 1, x)");
        this.Check(this.hasSlot(integral, "integral.expression"), "an integral has a body");
        this.Check(this.hasSlot(integral, "integral.upper"), "an integral has a ceiling");
        this.Check(this.hasSlot(integral, "integral.lower"), "an integral has a floor");
        this.Check(integral.w > 20 && integral.h > 24, "an integral is a tall box");
        const integralSign = this.slot(integral, "integral.operator");
        const integralUpper = this.slot(integral, "integral.upper");
        const integralLower = this.slot(integral, "integral.lower");
        this.Check(integralSign.h > 32,
                   "the integral sign is a display-sized operator");
        this.Check(integralLower.x < integralUpper.x,
                   "the lower limit is pulled left by the italics correction");
        this.Check(integralLower.y + integralLower.h >
                   integralSign.y + integralSign.h,
                   "the lower limit drops below the sign's foot");
        this.Check(integralUpper.y < integralSign.y,
                   "the upper integral limit sits above the sign top");
        this.Check(integralUpper.y < integralSign.y + integralSign.h / 2 &&
                   integralLower.y > integralSign.y + integralSign.h / 2,
                   "the integral's limits are at its top and bottom");
        /* A wide lower limit stays clear of the foot instead of sliding
         * under it, where the foot hid the minus of `−∞`. */
        for (const source of ["integrate(x^2, -1000, 1, x)", "integrate(x, -10, 10, x)"]) {
            const wide = MathLayout.layout(source);
            const wideSign = this.slot(wide, "integral.operator");
            const wideLower = this.slot(wide, "integral.lower");
            this.Check(wideLower.x > wideSign.x + wideSign.w * 0.3,
                       source + ": the lower limit starts past the foot (x " +
                       wideLower.x + ", sign width " + wideSign.w + ")");
        }

        const sum = MathLayout.layout("sum(1/n^2, 1, 10, n)");
        this.Check(this.hasSlot(sum, "sum.expression"), "a sum has a body");
        this.Check(this.hasSlot(sum, "sum.upper"), "a sum has a ceiling");
        this.Check(this.hasSlot(sum, "sum.lower"), "a sum has a floor");
        const sumUpper = this.slot(sum, "sum.upper");
        const sumLower = this.slot(sum, "sum.lower");
        const sumSign = this.slot(sum, "sum.operator");
        const sumBody = this.slot(sum, "sum.expression");
        this.Check(sumUpper.y + sumUpper.h <= sumLower.y,
                   "the sum's limits are stacked above and below");
        this.Check(sumBody.y + sumBody.h / 2 > sumSign.y &&
                   sumBody.y + sumBody.h / 2 < sumSign.y + sumSign.h,
                   "the summand sits beside the sign's centre");
        this.Check(Math.abs((sumUpper.x + sumUpper.w / 2) -
                            (sumSign.x + sumSign.w / 2)) < 2,
                   "the sum's limits are centred on the sign");
        const product = MathLayout.layout("product(n, 1, 5, n)");
        this.Check(this.hasSlot(product, "product.expression"), "a product has a body");
        this.Check(this.hasSlot(product, "product.upper"), "a product has a ceiling");

        const limit = MathLayout.layout("limit(sin(x)/x, x, 0)");
        this.Check(this.hasSlot(limit, "limit.expression"), "a limit has a body");

        const root = MathLayout.layout("sqrt(x^2 + 1)");
        this.Check(root !== null && root.w > 20, "a root has width");
        const tallRoot = MathLayout.layout("sqrt(1/2)");
        this.Check(tallRoot.h > root.h,
                   "a tall radicand makes the root sign taller");
        const plainRoot = MathLayout.layout("sqrt(x)");
        const plainContent = this.slot(plainRoot, "root.content");
        this.Check(plainRoot.h > plainContent.h &&
                   plainRoot.h < plainContent.h * 2.0,
                   "the root sign covers its radicand");
        const tallContent = this.slot(tallRoot, "root.content");
        this.Check(tallRoot.h < tallContent.h * 1.2,
                   "the tall root's tail stays close to the radicand");
        /* taller than the font's s3 variant: the MATH assembly stacks the
         * s4 base, x extenders and t top bar, one more extender per step */
        const one = MathLayout.radicalAssembly(3.0 * 11, 11);
        const two = MathLayout.radicalAssembly(3.6 * 11, 11);
        this.Check(one && one.assembly.count === 1 && one.top > 2.9,
                   "assembly for a 3 em radical: " + JSON.stringify(one));
        this.Check(two && two.assembly.count === 3,
                   "assembly adds extenders for 3.6 em: " + JSON.stringify(two));
        const huge = MathLayout.layout("sqrt(1/(1/(1/(1/(1/(1/2))))))");
        this.Check(huge !== null && huge.h > 3 * 11,
                   "a very tall root lays out");
        this.Check(this.hasSlot(root, "root.content"), "a root has a content slot");
        this.Check(this.hasSlot(MathLayout.layout("root(x, 3)"), "root.index"),
                   "a root can have an index");
        this.Check(this.hasSlot(MathLayout.layout("log(x, 10)"), "log.base"),
                   "a logarithm can have a base");

        const parentheses = MathLayout.layout("(a + b)*c");
        this.Check(this.hasSlot(parentheses, "paren.content"), "parentheses keep a slot");
        this.Check(this.hasSlot(parentheses, "row.gap"), "a row has gaps between terms");
        this.Check(this.hasSlot(MathLayout.layout("abs(x - 1)"), "abs.content"),
                   "absolute value keeps a slot");

        this.Eq(MathLayout.operatorText("-"), "−");
        this.Check(MathLayout.operatorGap("=", 0) >
                   MathLayout.operatorGap("+", 0),
                   "a relation is spaced wider than a binary operator");
        this.Check(MathLayout.operatorGap("+", 0) >
                   MathLayout.operatorGap(",", 0),
                   "a binary operator is spaced wider than a comma");
        this.Eq(MathLayout.operatorText("<="), "≤");
        this.Eq(MathLayout.operatorText(">="), "≥");
        this.Eq(MathLayout.operatorText("!="), "≠");
        this.Eq(MathLayout.operatorText("<"), "<");

        const boxes = [fraction, assignment, power, matrix, integral, sum,
                       product, limit, root, parentheses];
        for (let i = 0; i < boxes.length; i++)
            this.slotsInside(boxes[i]);

        const fallback = MathLayout.layout("1 +");
        this.Check(fallback !== null && fallback.w > 0, "what it cannot parse is still text");
        this.Eq(fallback.ast, null);
    }

    slot(box, kind) {
        for (let i = 0; i < box.slots.length; i++)
            if (box.slots[i].kind === kind)
                return box.slots[i];
        return null;
    }

    hasSlot(box, kind) {
        return this.slot(box, kind) !== null;
    }

    countSlot(box, kind) {
        let count = 0;
        for (let i = 0; i < box.slots.length; i++)
            if (box.slots[i].kind === kind)
                count++;
        return count;
    }

    slotsInside(box) {
        for (let i = 0; i < box.slots.length; i++) {
            const slot = box.slots[i];
            const inside = slot.x >= -0.5 && slot.y >= -0.5 &&
                           slot.x + slot.w <= box.w + 0.5 &&
                           slot.y + slot.h <= box.h + 0.5;
            this.Check(inside, slot.kind + " is inside its box");
        }
    }

    /* exp(u) is drawn as e^u, with the exponent still editable, and MathML
     * exports the same power. */
    testExpLayout() {
        const box = MathLayout.layout("exp(x^2 + 1)");
        this.Check(box !== null && box.w > 0, "exp lays out");
        this.Check(box.slots.some((slot) => slot.kind === "call.argument" &&
                                   slot.node && slot.node.name === "exp"),
                   "exp is drawn as a power with its argument editable");
        const target = MathEdit.target(box.slots.find((slot) =>
            slot.kind === "call.argument" && slot.node && slot.node.name === "exp"));
        this.Check(!!target && target.type === "binary", "the exponent target is the argument");
        const simple = MathLayout.layout("exp(x)");
        const explicit = MathLayout.layout("e^x");
        this.Check(simple !== null && explicit !== null &&
                   Math.abs(simple.w - explicit.w) < 1,
                   "exp(x) and e^x have the same width: " + simple.w + " / " + explicit.w);
        const mathml = Mathml.math("exp(x)");
        this.Check(mathml.indexOf("<msup><mi>e</mi>") >= 0, mathml);
        const path = Path.Join(Application.CacheDirectory, "math-layout-exp.png");
        Drawing.Save(path, 260, 80, (p, width, height) => {
            p.Color = p.Foreground;
            MathLayout.draw(p, 6, 4, "exp((x - 1)^2 + y^2)", width - 12, 60);
        });
        this.Check(File.Info(path).Size > 0, "exp draws a PNG");
        File.Delete(path);
    }

    testMathLayoutDraw() {
        const path = Path.Join(Application.CacheDirectory, "math-layout-test.png");
        Drawing.Save(path, 320, 180, (p, width, height) => {
            p.Color = p.Foreground;
            MathLayout.draw(p, 6, 4, "sqrt(x^2 + 1)/(1 + x)", width - 12, 70);
            MathLayout.draw(p, 6, 82, "integrate(x^2, 0, 1, x)", width - 12, 45);
            MathLayout.draw(p, 6, 134, "sum(1/n^2, 1, 10, n)", width - 12, 44);
        });

        this.Check(File.Info(path).Size > 0, "the layout drew a PNG");
        File.Delete(path);
    }

    /* ------------------------------------------------------------ plot3d */

    plot3d(surfaces, extra) {
        const region = { type: "plot3d", surfaces: surfaces,
                         curves: [{ of: [0, 1], name: "C", orientation: "ccw" }],
                         range: { x: [-3, 3], y: [-3, 3], z: [0, 6] } };
        if (extra)
            for (const entry of Dictionary.Entries(extra))
                region[entry.Key] = entry.Value;
        return Document.plot3dValue(this.lines3d(region));
    }

    /* A 2D plot's curves written as people write their lines, one a line,
     * put in pieces by the library's splitter (`Plot.split`). */
    curves(lines) {
        return Plot.split(Array.isArray(lines) ? lines.join("\n") : lines);
    }

    /* A 3D plot written as people write its lines -- a surface
     * "X = (…), 0 <= u <= 1, …" or "x^2 + y^2 <= 1, …", a point "1, 2, 3"
     * -- put in pieces by the library's splitter, as the dialog does with a
     * pasted line. */
    lines3d(region) {
        const tuple = (value) => typeof value === "string" ? Scene3D.tuple(value) : value;
        region.surfaces = (region.surfaces || []).map((s) => {
            if (!s || s.kind || typeof s.equation !== "string")
                return s;
            const out = Scene3D.surfacePieces(s.equation);
            for (const entry of Dictionary.Entries(s))
                if (entry.Key !== "equation" && entry.Key !== "g")
                    out[entry.Key] = entry.Value;
            if (typeof s.g === "string")
                out.cut = s.g;
            return out;
        });
        for (const q of region.points || [])
            q.at = tuple(q.at);
        region.paths = (region.paths || []).map((q) => {
            if (typeof q.at !== "string")
                return q;
            const out = Scene3D.pathPieces(q.at) || {};
            out.label = q.label;
            if (q.tnb)
                out.tnb = true;
            return out;
        });
        for (const c of region.curves || []) {
            c.from = tuple(c.from);
            c.to = tuple(c.to);
        }
        for (const t of region.tangents || [])
            t.at = tuple(t.at);
        for (const p of region.panels || []) {
            p.values = tuple(p.values);
            p.gradient = tuple(p.gradient);
        }
        return region;
    }

    near(a, b, tolerance) {
        return Math.abs(a - b) <= (tolerance || 1e-6);
    }

    /* A scene travels as plain data: its closures by source, no Map and no
     * cycle, and the window compiles it again and draws the same pixels. */
    testSceneRoundTrip() {
        const document = this.doc();
        document.regions.push(this.plot3d(
            [{ equation: "x + y + z = 5" }, { equation: "z = x^2 + y^2" }],
            { range: { x: [-2, 2], y: [-2, 2], z: [0, 6] } }));
        this.engine.evaluateDocument(document);
        const region = document.regions[0];
        this.Eq(region.error, "");
        const original = region.scene;
        const data = original.toData();
        const restored = Scene3D.fromData(JSON.parse(JSON.stringify(data)));
        this.Eq(restored.surfaces.length, original.surfaces.length);
        this.Check(typeof restored.surfaces[0].G === "function",
                   "a closure is compiled again");
        const before = Drawing.ToPng(400, 300, (p, w, h) =>
            Plot3D.drawRegion(p, w, h, region));
        region.scene = restored;
        const after = Drawing.ToPng(400, 300, (p, w, h) =>
            Plot3D.drawRegion(p, w, h, region));
        region.scene = original;
        this.Check(before.Equals(after),
                   "the restored scene draws the same (" + before.Length + " / " +
                   after.Length + " bytes)");
    }

    /* Final 16/12/2025, P2: the plane x + y + z = 5 and the elliptic cylinder
     * x^2/4 + y^2 = 2y meet in an ellipse centred at (0, 1, 4). */
    testPlot3DPlaneAndCylinder() {
        const document = this.doc();
        document.regions.push(this.plot3d(
            [{ equation: "x + y + z = 5" }, { equation: "x^2/4 + y^2 = 2y" }],
            { range: { x: [-3, 3], y: [-1, 3], z: [0, 9] } }));
        this.engine.evaluateDocument(document);
        const region = document.regions[0];
        this.Eq(region.error, "");
        const scene = region.scene;
        this.Check(scene !== null, "the plot has a scene");
        this.Eq(scene.surfaces[0].kind, "z");
        this.Eq(scene.surfaces[0].pieces[0], "-x - y + 5");
        this.Eq(scene.surfaces[1].kind, "cylinder");
        this.Eq(scene.curves.length, 1);
        this.Check(scene.curve.closed, "the ellipse is closed");
        const c = scene.curve.center;
        this.Check(this.near(c[0], 0, 1e-3) && this.near(c[1], 1, 1e-3) &&
                   this.near(c[2], 4, 1e-3), "centre " + c.join(", "));
        /* Every point is on both surfaces. */
        for (const q of scene.curve.points) {
            this.Check(this.near(q[0] + q[1] + q[2], 5, 1e-6), "on the plane");
            this.Check(this.near(q[0] * q[0] / 4 + q[1] * q[1] - 2 * q[1], 0, 1e-6),
                       "on the cylinder");
        }
        /* It starts at its rightmost point and turns counterclockwise. */
        this.Check(this.near(scene.curve.points[0][0], 2, 1e-6), "starts at x = 2");
        this.Check(scene.curve.points[1][1] > scene.curve.points[0][1],
                   "counterclockwise seen from +z");
        const labels = scene.points.map((q) => q.label);
        this.Check(labels.indexOf("C(0) = (2, 1, 2)") >= 0, labels.join(" | "));
        this.Check(labels.indexOf("z max ≈ 6.24") >= 0, labels.join(" | "));
        this.Check(labels.indexOf("z min ≈ 1.76") >= 0, labels.join(" | "));
    }

    /* Final 19/05/2026, P1: the cone and the paraboloid meet in the circle
     * x^2 + y^2 = 4 at z = 2; the cone's vertex is found, and the cut with
     * y = 0 is simplified by GiAC. */
    testPlot3DConeAndParaboloid() {
        const document = this.doc();
        document.regions.push(this.plot3d(
            [{ equation: "z = sqrt(x^2 + y^2)", domain: "disc" },
             { equation: "z = 6 - x^2 - y^2", domain: "disc" }],
            { references: { extrema: true }, panels: [{ kind: "cut-y0" }] }));
        this.engine.evaluateDocument(document);
        const region = document.regions[0];
        this.Eq(region.error, "");
        const scene = region.scene;
        const notes = scene.notes.map((n) => n.label);
        this.Check(notes.indexOf("r = 2") >= 0, notes.join(" | "));
        this.Check(notes.indexOf("z = 2") >= 0, notes.join(" | "));
        const labels = scene.points.map((q) => q.label);
        this.Check(labels.indexOf("min of S_1 = (0, 0, 0)") >= 0, labels.join(" | "));
        this.Check(labels.indexOf("max of S_2 = (0, 0, 6)") >= 0, labels.join(" | "));
        this.Eq(scene.cuts.length, 2);
        /* Qalculate's |x| is written abs(x), which the key can typeset */
        this.Check(scene.cuts[0].text.indexOf("abs(x)") >= 0, scene.cuts[0].text);
        this.Eq(scene.cuts[0].points.length, 201);
    }

    /* A surface may use the paper's definitions; changing one recomputes the
     * plot, and editing something else reuses it. */
    testPlot3DDefinitionsAndCache() {
        const document = this.doc();
        this.math(document, "top := 6");
        this.math(document, "other := 1");
        document.regions.push(this.plot3d(
            [{ equation: "z = top - x^2 - y^2" }, { equation: "z = 2" }]));
        this.engine.evaluateDocument(document);
        const plot = document.regions[2];
        this.Eq(plot.error, "");
        this.Check(plot.scene.notes.map((n) => n.label).indexOf("r = 2") >= 0,
                   "the definition is used");
        const scene = plot.scene;

        document.regions[1].source = "other := 2";
        this.engine.evaluateDocument(document);
        this.Check(plot.scene === scene, "an unrelated edit reuses the scene");

        plot.view = { rotation: [50, 40] };
        this.engine.evaluateDocument(document);
        this.Check(plot.scene === scene, "turning the view reuses the scene");

        document.regions[0].source = "top := 3";
        this.engine.evaluateDocument(document);
        this.Check(plot.scene !== scene, "the definition's edit recomputes");
        this.Check(plot.scene.notes.map((n) => n.label).indexOf("r = 1") >= 0,
                   plot.scene.notes.map((n) => n.label).join(" | "));
    }

    /* Final 24/02/2026, P3: an open curve, from P0 to P1, with the stretch
     * between them kept for the figure. */
    testPlot3DOpenStretch() {
        const document = this.doc();
        document.regions.push(this.plot3d(
            [{ equation: "z = x - y" }, { equation: "y = 2 - x^2" }],
            { range: { x: [-2, 2], y: [-2, 2], z: [-3, 4] },
              curves: [{ of: [0, 1], name: "C", from: "0, 2, -2", to: "1, 1, 0", marks: [] }],
              points: [{ label: "P_0", at: "0, 2, 0 - 2" }, { label: "P_1", at: "1, 1, 0" }] }));
        this.engine.evaluateDocument(document);
        const region = document.regions[0];
        this.Eq(region.error, "");
        const scene = region.scene;
        this.Check(!scene.curve.closed, "the curve is open");
        const arc = scene.curve.arc;
        this.Check(arc && arc.length > 3, "the stretch is kept");
        this.Eq(arc[0].join(","), "0,2,-2");
        this.Eq(arc[arc.length - 1].join(","), "1,1,0");
        const labels = scene.points.map((q) => q.label);
        this.Check(labels.indexOf("P_0 = (0, 2, −2)") >= 0, labels.join(" | "));

        /* A comma inside an expression is not a point coordinate separator. */
        const pointDoc = this.doc();
        pointDoc.regions.push(this.plot3d([{ equation: "z = 0" }], {
            points: [{ label: "Q", at: "root(8, 3), atan2(0, 1), 0" }]
        }));
        this.engine.evaluateDocument(pointDoc);
        this.Eq(pointDoc.regions[0].error, "");
        this.Check(pointDoc.regions[0].scene.points.some(
                       (q) => q.label.indexOf("Q = (2, 0, 0)") === 0),
                   pointDoc.regions[0].scene.points.map((q) => q.label).join(" | "));
    }

    /* An equation neither Qalculate can solve for z nor the compiler can
     * read (a function nobody defined) is the region's error; the other
     * regions are calculated as usual. */
    testPlot3DErrorStaysInItsRegion() {
        const document = this.doc();
        document.regions.push(this.plot3d(
            [{ equation: "z + sin(z) = nosuch(x)" }, { equation: "z = 1" }]));
        this.math(document, "2 + 2 =");
        this.engine.evaluateDocument(document);
        this.Check(document.regions[0].error.indexOf("S1") === 0,
                   document.regions[0].error);
        this.Eq(document.regions[1].result, "4");
    }

    /* The compiled closures answer what Numeric's intervals answer, or
     * null where it has no real value; what they cannot read is not
     * compiled. */
    testCompiledMatchesNumeric() {
        const corpus = ["6 - x^2 - y^2", "sqrt(x^2 + y^2)", "x*exp(-(x^2 + y^2)/2)",
                        "sin(x)*cos(y) + tan(z/4)", "(sqrt(x^2+y^2) - 2)^2 + z^2 - 0.49",
                        "x^3 - 3x + y^2", "abs(x) + 2y", "x^2/4 + y^2 - 2y", "root(x, 3) + y",
                        "log(x^2 + 1) + log(y^2 + 2, 2) + log10(z^2 + 3)", "ln(abs(x) + 1)",
                        "asin(x/4) + acos(y/4) + atan(z)", "sinh(x/2) - cosh(y/3) + tanh(z)",
                        "sec(x/3) + csc(y/3 + 2) + cot(z/5 + 1)", "round(x) + floor(y) + ceil(z)",
                        "cbrt(x) - sinc(y) + pi*e", "x^(1/3)", "(-x)^2.5", "2x y + 3(x - y)"];
        const points = [];
        for (let k = 0; k < 17; k++)
            points.push([-2.7 + 0.33 * k, 1.9 - 0.27 * k, 0.6 - 0.11 * k]);
        let compared = 0;
        for (const source of corpus) {
            const f = Compiled.of(source);
            this.Check(f !== null, "compiles: " + source);
            for (const q of points) {
                const text = Engine.substitute(source, { x: String(q[0]), y: String(q[1]),
                                                         z: String(q[2]) }, "");
                const near = Numeric.approximate(MathAst.parse(text), {});
                const expected = Number.isFinite(near) ? near : null;
                const got = f(q[0], q[1], q[2]);
                if (expected === null) {
                    this.Eq(got, null, source + " at " + q.join(", "));
                    continue;
                }
                compared++;
                this.Check(got !== null && Math.abs(got - expected) <= 1e-9 * Math.max(1, Math.abs(expected)),
                           source + " at " + q.join(", ") + ": " + got + " vs " + expected);
            }
        }
        this.Check(compared > 250, "compared " + compared + " values");
        for (const source of ["2 kg * x", "x!", "f(x)", "sign(x)", "x + unknown_name",
                              "cases([1, x > 0; 0])", "[x, y]"])
            this.Eq(Compiled.of(source), null, source + " is not compiled");
        /* A paper's numeric definition becomes a constant in the closure,
         * Numeric's value of it (SolveBlock.paperValue). */
        const paper = this.doc();
        this.math(paper, "height := 2.5");
        this.math(paper, "weight := 2 kg");
        this.engine.evaluateDocument(paper);
        this.Eq(Compiled.of("height - x")(1, 0, 0), 1.5);
        this.Eq(Compiled.of("weight * x"), null, "a quantity with a unit is not a closure's");
        this.Eq(Compiled.of("c * x"), null, "a constant with a unit is not a number");
    }

    /* Deterministic generated expressions answer the same in Compiled and
     * Numeric at sample points, and every catalog unit formats to SI and
     * reads back as the same quantity. */
    testPropertyChecks() {
        let seed = 20261215;
        const random = () => {
            seed = (seed * 1103515245 + 12345) % 2147483648;
            return seed / 2147483648;
        };
        const pick = (list) => list[Math.floor(random() * list.length)];
        const atom = () => pick(["x", "y", "z", "1.5", "2", "0.5", "pi"]);
        const expr = (depth) => {
            if (depth <= 0)
                return atom();
            const kind = Math.floor(random() * 12);
            const a = expr(depth - 1);
            switch (kind) {
            case 0: return "sin(" + a + ")";
            case 1: return "cos(" + a + ")";
            case 2: return "exp(sin(" + a + "))";
            case 3: return "abs(" + a + ")";
            case 4: return "ln(abs(" + a + ") + 1)";
            case 5: return "sqrt(abs(" + a + "))";
            case 6: return "(" + a + ")/(abs(" + a + ") + 1)";
            case 7: return "(abs(" + a + ") + 1)^2";
            case 8: return "(" + a + ")*(2 - abs(sin(" + a + ")))";
            case 9: return "-(" + a + ")";
            case 10: return "(" + a + ")^2";
            default: return "(" + a + ")" + pick(["+", "-", "*"]) + "(" + expr(depth - 1) + ")";
            }
        };
        const points = [[0.3, -1.1, 0.7], [-1.7, 0.4, -0.9], [1.2, 0.8, 0.2]];
        let compared = 0;
        for (let i = 0; i < 100; i++) {
            const source = expr(2);
            const f = Compiled.of(source);
            this.Check(f !== null, "compiles: " + source);
            for (const q of points) {
                const text = Engine.substitute(source, { x: String(q[0]),
                                                         y: String(q[1]),
                                                         z: String(q[2]) }, "");
                const near = Numeric.approximate(MathAst.parse(text), {});
                const expected = Number.isFinite(near) ? near : null;
                const got = f ? f(q[0], q[1], q[2]) : null;
                if (expected === null) {
                    this.Eq(got, null, source + " at " + q.join(", "));
                    continue;
                }
                compared++;
                this.Check(got !== null &&
                           Math.abs(got - expected) <= 1e-8 * Math.max(1, Math.abs(expected)),
                           source + " at " + q.join(", ") + ": " + got + " vs " + expected);
            }
        }
        this.Check(compared > 250, "compared " + compared + " generated values");

        for (const row of Catalog.units) {
            const q = Units.quantity(2.5, row.symbol);
            const shown = Units.format(q, { system: "SI" });
            const back = Units.quantity(shown.value, shown.unit);
            const same = back.dims.every((d, i) => Math.abs(d - q.dims[i]) <= 1e-9) &&
                         Math.abs(back.value - q.value) <= 1e-9 * Math.max(1, Math.abs(q.value));
            this.Check(same, row.symbol + " formats to " + shown.unit + " and reads back: " +
                       shown.value + " " + shown.unit);
        }
    }

    /* Two cylinders meet in vertical lines, found on one's mesh. */
    testPlot3DTwoCylinders() {
        const document = this.doc();
        document.regions.push(this.plot3d(
            [{ equation: "x^2 + y^2 = 4" }, { equation: "y = x" }],
            { range: { x: [-3, 3], y: [-3, 3], z: [0, 4] } }));
        this.engine.evaluateDocument(document);
        const region = document.regions[0];
        this.Eq(region.error, "");
        const scene = region.scene;
        this.Eq(scene.curves.length, 2);
        for (const c of scene.curves) {
            const first = c.points[0], last = c.points[c.points.length - 1];
            this.Check(this.near(Math.abs(first[0]), Math.SQRT2, 1e-9) &&
                       this.near(first[0], first[1], 1e-9), "on x = y, at radius 2: " + first.join(", "));
            this.Check(this.near(first[0], last[0], 1e-9) && this.near(first[1], last[1], 1e-9),
                       "vertical");
            this.Check(Math.abs(last[2] - first[2]) > 3.9, "from the bottom of the range to its top");
        }
    }

    /* A sphere solves for z in two branches: it is meshed as F = 0 instead,
     * so its equator has no seam, and the circle where z = 1 cuts it is whole. */
    testPlot3DTwoBranches() {
        const document = this.doc();
        document.regions.push(this.plot3d(
            [{ equation: "x^2 + y^2 + z^2 = 4" }, { equation: "z = 1" }],
            { range: { x: [-3, 3], y: [-3, 3], z: [-3, 3] } }));
        this.engine.evaluateDocument(document);
        const region = document.regions[0];
        this.Eq(region.error, "");
        const scene = region.scene;
        this.Eq(scene.surfaces[0].kind, "implicit");
        this.Check(scene.surfaces[0].meshes[0].triangles.length > 1000, "a closed mesh");
        this.Check(scene.curve.closed, "the circle is one closed curve");
        this.Check(this.near(scene.curve.radius, Math.sqrt(3), 1e-6), String(scene.curve.radius));
        const notes = scene.notes.map((n) => n.label);
        this.Check(notes.indexOf("z = 1") >= 0, notes.join(" | "));
        for (const q of scene.curve.points)
            this.Check(this.near(q[0] * q[0] + q[1] * q[1] + q[2] * q[2], 4, 1e-9) &&
                       this.near(q[2], 1, 1e-9), "on both: " + q.join(", "));
    }

    /* z = f is already solved: GiAC is not asked, and a free symbol in f
     * (which made its solve fail) is read like any other name. */
    testPlot3DSolveForZ() {
        this.Eq(Scene3D.solveForZ("z = a + x^2 + y^2").join(""), "a + x^2 + y^2");
        this.Eq(Scene3D.solveForZ("6 - x^2 - y^2").join(""), "6 - x^2 - y^2");
        this.Check(Scene3D.solveForZ("x + z = y")[0].indexOf("z") < 0, "a solve");
        const document = this.doc();
        this.math(document, "a := 2");
        document.regions.push(this.plot3d([{ equation: "z = a + x^2 + y^2" }],
                                          { curves: [] }));
        this.engine.evaluateDocument(document);
        const plot = document.regions[1];
        this.Eq(plot.error, "");
        this.Eq(plot.scene.surfaces[0].pieces[0], "a + x^2 + y^2");
    }

    /* z^3 + z = x cannot be solved for z: it is implicit by itself, and its
     * curve with a cylinder closes across the cylinder's seam. */
    testPlot3DImplicit() {
        const document = this.doc();
        document.regions.push(this.plot3d(
            [{ equation: "z^3 + z = x" }, { equation: "x^2 + y^2 = 4" }],
            { range: { x: [-3, 3], y: [-3, 3], z: [-2, 2] } }));
        this.engine.evaluateDocument(document);
        const region = document.regions[0];
        this.Eq(region.error, "");
        const scene = region.scene;
        this.Eq(scene.surfaces[0].kind, "implicit");
        this.Eq(scene.curves.length, 1);
        this.Check(scene.curve.closed, "closed around the cylinder");
        const labels = scene.points.map((q) => q.label);
        this.Check(labels.indexOf("C(0) = (2, 0, 1)") >= 0, labels.join(" | "));
        /* chosen in the dialog, an implicit surface needs plain arithmetic,
         * which a function the paper defines is, written out */
        const other = this.doc();
        this.math(other, "bowl(u, v) := u^2 + v^2");
        other.regions.push(this.plot3d(
            [{ equation: "z = bowl(x, y)", domain: "implicit" }, { equation: "z = 1" }]));
        other.regions.push(this.plot3d(
            [{ equation: "z = sinn(x)", domain: "implicit" }, { equation: "z = 1" }]));
        this.engine.evaluateDocument(other);
        this.Eq(other.regions[1].error, "");
        this.Check(other.regions[2].error.indexOf("plain arithmetic") >= 0, other.regions[2].error);
    }

    /* A closed curve on a sphere has every point at one distance from its
     * centre, and is still no circle: no centre and no radius unless the
     * curve is planar. */
    testPlot3DCurveNotPlanar() {
        const document = this.doc();
        document.regions.push(this.plot3d(
            [{ equation: "x^2 + y^2 + z^2 = 4" }, { equation: "z = x^2 - y^2" }],
            { range: { x: [-3, 3], y: [-3, 3], z: [-3, 3] } }));
        this.engine.evaluateDocument(document);
        const region = document.regions[0];
        this.Eq(region.error, "");
        const scene = region.scene;
        this.Check(scene.curve.closed, "closed");
        this.Eq(scene.curve.radius, undefined);
        this.Eq(scene.notes.filter((n) => n.kind === "radius").length, 0);
        this.Check(!scene.points.some((q) => q.label.indexOf("centre") === 0),
                   scene.points.map((q) => q.label).join(" | "));
    }

    /* The cut with y = 0 of an implicit surface is its level set there, the
     * two circles of a torus, and its equation is written F = 0. */
    testPlot3DImplicitCut() {
        const document = this.doc();
        document.regions.push(this.plot3d(
            [{ equation: "(sqrt(x^2 + y^2) - 2)^2 + z^2 = 1", label: "torus" },
             { equation: "z = x / 3 + 0.2" }],
            { range: { x: [-3.5, 3.5], y: [-3.5, 3.5], z: [-2, 2] }, panels: [{ kind: "cut-y0" }] }));
        this.engine.evaluateDocument(document);
        const region = document.regions[0];
        this.Eq(region.error, "");
        const scene = region.scene;
        this.Eq(scene.curves.length, 2);
        const cut = scene.cuts.filter((c) => c.surface === 0)[0];
        this.Check(!!cut && cut.math.indexOf("= 0") > 0 && cut.math.indexOf("|") < 0,
                   cut ? cut.math : "no cut");
        this.Eq(cut.points.filter((q) => q[1] === null).length, 1);
        for (const q of cut.points)
            if (q[1] !== null)
                this.Check(this.near(Math.pow(Math.abs(q[0]) - 2, 2) + q[1] * q[1], 1, 1e-6),
                           "on a circle: " + q.join(", "));
        this.Eq(Document.plot3dValue({ type: "plot3d",
            surfaces: [{ equation: "z = x", domain: "implicit" }, { equation: "z = y", domain: "box" }]
        }).surfaces.map((s) => s.domain).join(" "), "implicit rect");
        const png = Path.Join(Application.CacheDirectory, "math-plot3d-implicit.png");
        Drawing.Save(png, 800, 480, (p, w, h) => Plot3D.drawRegion(p, w, h, region));
        this.Check(File.Info(png).Size > 20000, "the torus draws");
        Drawing.Save(png, 400, 240, (p, w, h) => Plot3D.drawRegion(p, w, h, region, { draft: true }));
        this.Check(File.Info(png).Size > 0, "and its draft");
        File.Delete(png);
    }

    /* A parametric surface's components compile with a defined function
     * and a special function in them, and the mesh keeps the values. */
    testPlot3DParametricSpecial() {
        const document = this.doc();
        this.math(document, "f(x) := Si(x)");
        const plot = this.plot3d([
            { equation: "X = (u, v, f(u)), 0 <= u <= 1, 0 <= v <= 1" }
        ], { range: { x: [0, 1], y: [0, 1], z: [0, 1] }, curves: [] });
        document.regions.push(plot);
        this.engine.evaluateDocument(document);
        this.Eq(plot.error, "");
        const surface = plot.scene.surfaces[0];
        this.Eq(surface.kind, "parametric");
        this.Check(surface.uncompiled !== true, "the components compile");
        const q = surface.meshes[0].at(1, 0);
        this.Check(q && Math.abs(q[2] - 0.9460830704) < 1e-6,
                   q ? q[2] + "" : "no point");
        this.Check(Number.isFinite(surface.meshes[0].rows[20][10][2]) ||
                   surface.meshes[0].rows[20][10][2] === null,
                   "the mesh has values");

        const png = Path.Join(Application.CacheDirectory,
                              "math-plot3d-parametric-special.png");
        Drawing.Save(png, 800, 480, (p, w, h) =>
            Plot3D.drawRegion(p, w, h, plot));
        this.Check(File.Info(png).Size > 10000, "the surface draws");
        File.Delete(png);
    }

    /* A parametric surface may also give its equation (G): that G cuts the
     * surfaces it crosses, even though its own mesh is parametric. */
    testPlot3DParametricG() {
        const plot = this.plot3d([
            { equation: "X = (cos(u), sin(u), v), 0 <= u <= 2pi, 0 <= v <= 1",
              g: "x^2 + y^2 = 1" },
            { equation: "z = 0.5" }
        ], { range: { x: [-2, 2], y: [-2, 2], z: [0, 2] }, curves: [] });
        const document = this.doc();
        document.regions.push(plot);
        this.engine.evaluateDocument(document);
        this.Eq(plot.error, "");
        const S = plot.scene.surfaces;
        this.Eq(S[0].kind, "parametric");
        this.Check(typeof S[0].G === "function", "G is compiled");
        this.Check(S[1].meshes[0].cross.length > 0,
                   "the plane is cut by the cylinder's G");
        this.Eq(Document.plot3dValue(plot).surfaces[0].cut, "x^2 + y^2 = 1",
                "G is saved");

        const png = Path.Join(Application.CacheDirectory,
                              "math-plot3d-parametric-g.png");
        Drawing.Save(png, 800, 480, (p, w, h) =>
            Plot3D.drawRegion(p, w, h, plot));
        this.Check(File.Info(png).Size > 10000, "the cut draws");
        File.Delete(png);
    }

    /* T, N, B at the middle of a curve r(t): three unit, mutually
     * perpendicular arrows, with B = T × N. */
    testPlot3DTNB() {
        const plot = this.plot3d([{ equation: "z = 0" }], {
            range: { x: [-2, 2], y: [-2, 2], z: [0, 7] },
            paths: [{ label: "C",
                      at: "(cos(t), sin(t), t), 0 <= t <= 6.28", tnb: true }] });
        plot.curves = [];
        const document = this.doc();
        document.regions.push(plot);
        this.engine.evaluateDocument(document);
        this.Eq(plot.error, "");
        const frames = plot.scene.pathFrames;
        this.Eq(frames.length, 1, frames.length + " frames");
        const f = frames[0];
        const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
        const len = (v) => Math.hypot(v[0], v[1], v[2]);
        this.Check(this.near(len(f.T), 1, 1e-9), "T is a unit vector");
        this.Check(this.near(len(f.N), 1, 1e-9), "N is a unit vector");
        this.Check(this.near(len(f.B), 1, 1e-9), "B is a unit vector");
        this.Check(Math.abs(dot(f.T, f.N)) < 1e-6, "T ⟂ N");
        this.Check(Math.abs(dot(f.T, f.B)) < 1e-6, "T ⟂ B");
        this.Check(Math.abs(dot(f.N, f.B)) < 1e-6, "N ⟂ B");
        const B = [f.T[1] * f.N[2] - f.T[2] * f.N[1],
                   f.T[2] * f.N[0] - f.T[0] * f.N[2],
                   f.T[0] * f.N[1] - f.T[1] * f.N[0]];
        this.Check(this.near(B[0], f.B[0], 1e-6) &&
                   this.near(B[1], f.B[1], 1e-6) &&
                   this.near(B[2], f.B[2], 1e-6), "B = T × N");
        this.Eq(Document.plot3dValue(plot).paths[0].tnb, true,
                "the flag is saved");

        const png = Path.Join(Application.CacheDirectory,
                              "math-plot3d-tnb.png");
        Drawing.Save(png, 800, 480, (p, w, h) =>
            Plot3D.drawRegion(p, w, h, plot));
        this.Check(File.Info(png).Size > 20000, "the frame draws");
        File.Delete(png);
    }

    /* Boundary points are the critical points of the restriction to the
     * four edges: z = x² + y² on [-1, 1]² has a minimum at each midpoint. */
    testPlot3DBoundaryPoints() {
        const plot = this.plot3d([{ equation: "z = x^2 + y^2" }],
            { range: { x: [-1, 1], y: [-1, 1], z: [0, 2] }, panels: [{ kind: "levels",  of: 0, boundary: true  }] });
        plot.curves = [];
        const document = this.doc();
        document.regions.push(plot);
        this.engine.evaluateDocument(document);
        this.Eq(plot.error, "");
        const B = plot.scene.levelSets[0].criticalPoints.filter((c) => c.boundary);
        this.Eq(B.length, 4, B.length + " boundary points");
        const kinds = B.map((c) => c.kind + " " + c.at[0] + "," + c.at[1]).sort();
        this.Eq(kinds.join(" | "),
                "min -1,0 | min 0,-1 | min 0,1 | min 1,0");
        this.Check(plot.scene.points.some((q) =>
                       q.label.indexOf("(boundary)") >= 0),
                   plot.scene.points.map((q) => q.label).join(" | "));
        this.Eq(Document.plot3dValue(plot).panels[0].boundary, true,
                "the flag is saved");

        const png = Path.Join(Application.CacheDirectory,
                              "math-plot3d-boundary.png");
        Drawing.Save(png, 800, 480, (p, w, h) =>
            Plot3D.drawRegion(p, w, h, plot));
        this.Check(File.Info(png).Size > 20000, "the boundary points draw");
        File.Delete(png);
    }

    /* A gradient field is a grid of arrows on the base plane, each up the
     * slope and as long as its gradient relative to the strongest. */
    testPlot3DGradientField() {
        const plot = this.plot3d([{ equation: "z = x^2 + y^2" }],
            { range: { x: [-1, 1], y: [-1, 1], z: [0, 2] }, panels: [{ kind: "levels",  of: 0, gradientField: true  }] });
        plot.curves = [];
        const document = this.doc();
        document.regions.push(plot);
        this.engine.evaluateDocument(document);
        this.Eq(plot.error, "");
        const L = plot.scene.levelSets[0];
        this.Check(L.gradientField.length > 20,
                   L.gradientField.length + " arrows");
        const corner = L.gradientField.filter((q) =>
            Math.abs(q.at[0] - 1) < 1e-6 && Math.abs(q.at[1] - 1) < 1e-6)[0];
        this.Check(corner && corner.g[0] > 1.5 && corner.g[1] > 1.5,
                   corner ? corner.g.join(", ") : "no corner arrow");
        this.Check(corner && corner.len > 0.9, "the strongest arrow is long");
        this.Eq(Document.plot3dValue(plot).panels[0].gradientField, true,
                "the field is saved");
        const parsed = Document.parse(document.toJSON());
        this.Eq(parsed.regions[0].panels[0].gradientField, true,
                "and round-trips");

        const png = Path.Join(Application.CacheDirectory,
                              "math-plot3d-gradient-field.png");
        Drawing.Save(png, 800, 480, (p, w, h) =>
            Plot3D.drawRegion(p, w, h, plot));
        this.Check(File.Info(png).Size > 20000, "the field draws");
        File.Delete(png);
    }

    /* z = x^3 - 3x + y^2: the levels asked for lie on the surface, the
     * gradient at (1, 1) is (0, 2), and the critical points are a minimum
     * at (1, 0) and a saddle at (−1, 0), exact. */
    testPlot3DLevels() {
        const document = this.doc();
        const plot = this.plot3d([{ equation: "z = x^3 - 3x + y^2" }],
            { range: { x: [-2, 2], y: [-2, 2], z: [-3, 3] }, panels: [{ kind: "levels",  of: 0, values: "-2, -1, 0, 1, 2", gradient: "1, 1", critical: true  }] });
        plot.curves = [];
        document.regions.push(plot);
        this.engine.evaluateDocument(document);
        this.Eq(plot.error, "");
        this.Eq(plot.panels[0].kind, "levels");
        const L = plot.scene.levelSets[0];
        this.Eq(L.levels.map((l) => l.value).join(" "), "-2 -1 0 1 2");
        let checked = 0;
        for (const level of L.levels)
            for (const chain of level.chains)
                for (const q of chain.points) {
                    checked++;
                    this.Check(this.near(q[0] * q[0] * q[0] - 3 * q[0] + q[1] * q[1], level.value, 1e-9) &&
                               q[2] === level.value, "on f = " + level.value + ": " + q.join(", "));
                }
        this.Check(checked > 200, checked + " points");
        this.Eq(Plot3D.gradientLabel(L.gradient), "∇f(1, 1) = (0, 2)");
        const kinds = L.criticalPoints.map((c) => c.kind + " " + c.at.join(",")).sort();
        this.Eq(kinds.join(" | "), "min 1,0,-2 | saddle -1,0,2");
        const labels = plot.scene.points.map((q) => q.label);
        this.Check(labels.indexOf("saddle = (−1, 0, 2)") >= 0, labels.join(" | "));
        const png = Path.Join(Application.CacheDirectory, "math-plot3d-levels.png");
        Drawing.Save(png, 800, 480, (p, w, h) => Plot3D.drawRegion(p, w, h, plot));
        this.Check(File.Info(png).Size > 20000, "the levels draw");
        File.Delete(png);
        /* the surface is filled by height in the levels' ramp */
        const drawn = new Plot3D(plot.scene, plot, {});
        Drawing.ToPng(800, 480, (p, w, h) => drawn.draw(p, w, h));
        const fills = new Map();
        for (const bin of drawn.cover.values())
            for (const quad of bin)
                fills.set(quad.color, true);
        this.Check(fills.size > 40, fills.size + " fills");
        this.Check(Array.from(fills.keys()).some((c) => c.indexOf(",1)") > 0), "opaque");
        this.Check(Plot3D.describe(plot).some((line) => line.indexOf("level curves of S1") === 0),
                   Plot3D.describe(plot).join(" | "));
    }

    /* An |x| kink or a cone's vertex has no gradient, so Newton fails there;
     * the pattern-search fallback finds it inside the cell and samples f
     * around it for min/max/saddle. */
    testPlot3DCriticalKinks() {
        const cases = [
            ["z = abs(x) + y^2", "min", [0, 0, 0]],
            ["z = abs(x - 0.3) + (y - 0.4)^2", "min", [0.3, 0.4, 0]],
            ["z = -abs(x) - y^2", "max", [0, 0, 0]],
            ["z = abs(x) - y^2", "saddle", [0, 0, 0]],
            ["z = -abs(x) + y^2", "saddle", [0, 0, 0]],
            ["z = sqrt(x^2 + y^2)", "min", [0, 0, 0]]
        ];
        let drawn = null;
        for (const [source, kind, at] of cases) {
            const plot = this.plot3d([{ equation: source }],
                { range: { x: [-2, 2], y: [-2, 2], z: [-3, 3] }, panels: [{ kind: "levels",  of: 0, critical: true  }] });
            plot.curves = [];
            const document = this.doc();
            document.regions.push(plot);
            this.engine.evaluateDocument(document);
            this.Eq(plot.error, "");
            const cps = plot.scene.levelSets[0].criticalPoints;
            this.Eq(cps.length, 1, source + ": " + cps.length + " points");
            this.Eq(cps[0].kind, kind, source);
            this.Check(this.near(cps[0].at[0], at[0], 1e-4) &&
                       this.near(cps[0].at[1], at[1], 1e-4) &&
                       this.near(cps[0].at[2], at[2], 1e-4),
                       source + " at " + cps[0].at.join(", "));
            drawn = plot;
        }
        const radial = this.plot3d([{ equation: "z = (sqrt(x^2 + y^2) - 1)^2" }],
            { range: { x: [-2, 2], y: [-2, 2], z: [-2, 3] }, panels: [{ kind: "levels",  of: 0, critical: true  }] });
        radial.curves = [];
        const radialDocument = this.doc();
        radialDocument.regions.push(radial);
        this.engine.evaluateDocument(radialDocument);
        this.Eq(radial.error, "");
        const ring = radial.scene.levelSets[0].criticalPoints;
        this.Eq(ring.length, 1, "the minimum ring is one circle");
        this.Eq(ring[0].kind, "min");
        this.Check(ring[0].circle && ring[0].count > 20,
                   "the ring is a fitted circle, not hundreds of points");
        this.Check(this.near(ring[0].circle.center[0], 0, 1e-4) &&
                   this.near(ring[0].circle.center[1], 0, 1e-4) &&
                   this.near(ring[0].circle.radius, 1, 1e-4),
                   JSON.stringify(ring[0].circle));
        this.Check(radial.scene.points.some((q) =>
                       q.label.indexOf("min circle, r = 1") === 0),
                   radial.scene.points.map((q) => q.label).join(" | "));

        const png = Path.Join(Application.CacheDirectory,
                              "math-plot3d-critical-kinks.png");
        Drawing.Save(png, 800, 480, (p, w, h) =>
            Plot3D.drawRegion(p, w, h, drawn));
        this.Check(File.Info(png).Size > 20000, "the kink critical points draw");
        Drawing.Save(png, 800, 480, (p, w, h) =>
            Plot3D.drawRegion(p, w, h, radial));
        this.Check(File.Info(png).Size > 20000, "the critical circle draws");
        File.Delete(png);
    }

    /* A surface can be piecewise directly: cases([...]) (with a final else
     * row) and if(...) are explicit z = f(x, y), not mistaken for an
     * inequality body because their comparisons sit inside parentheses. */
    testPlot3DPiecewise() {
        const document = this.doc();
        const cases = this.plot3d([{ equation: "z = cases([x^2 + y^2, x >= 0; -x^2 + y^2])" }],
            { range: { x: [-2, 2], y: [-2, 2], z: [-3, 3] } });
        cases.curves = [];
        const directIf = this.plot3d([{ equation: "z = if(x >= 0, x^2 + y^2, -x^2 + y^2)" }],
            { range: { x: [-2, 2], y: [-2, 2], z: [-3, 3] } });
        directIf.curves = [];
        const threeRows = this.plot3d([{ equation: "z = cases([x + y, x < 0; x^2, x < 1; 2])" }],
            { range: { x: [-2, 2], y: [-2, 2], z: [-3, 3] } });
        threeRows.curves = [];
        const noElse = this.plot3d([{ equation: "z = cases([x, x < 0])" }]);
        noElse.curves = [];
        document.regions.push(cases, directIf, threeRows, noElse);
        this.engine.evaluateDocument(document);
        this.Eq(cases.error, "");
        this.Eq(directIf.error, "");
        this.Eq(threeRows.error, "");
        const surface = cases.scene.surfaces[0], alt = directIf.scene.surfaces[0];
        this.Eq(surface.kind, "z");
        this.Eq(alt.kind, "z");
        this.Check(this.near(surface.G(2, 0, 4), 0, 1e-9) &&
                   this.near(surface.G(-2, 0, -4), 0, 1e-9),
                   "the cases branches, x >= 0 and the else");
        this.Check(this.near(alt.G(2, 0, 4), 0, 1e-9) &&
                   this.near(alt.G(-2, 0, -4), 0, 1e-9),
                   "the if branches");
        const many = threeRows.scene.surfaces[0];
        this.Check(this.near(many.G(-2, 0, -2), 0, 1e-9) &&
                   this.near(many.G(0.5, 0, 0.25), 0, 1e-9) &&
                   this.near(many.G(1.5, 0, 2), 0, 1e-9),
                   "three cases rows reach their branches");
        this.Check(noElse.error.indexOf("final else row") >= 0, noElse.error);
        this.Eq(Scene3D.bodyConstraints("z = if(x >= 0, 1, 2)"), null,
                "a nested comparison is not a body inequality");

        const png = Path.Join(Application.CacheDirectory,
                              "math-plot3d-piecewise.png");
        Drawing.Save(png, 800, 480, (p, w, h) =>
            Plot3D.drawRegion(p, w, h, cases));
        this.Check(File.Info(png).Size > 20000, "the piecewise surface draws");
        File.Delete(png);
    }

    /* examples/3d-plots.mpaper: every statement is followed by its figure,
     * and the seven figures are calculated without an error. */
    testPlot3DExample() {
        const path = Path.Join(Application.Directory, "..", "examples", "3d-plots.mpaper");
        const document = Document.parse(File.Load(path));
        this.engine.evaluateDocument(document);
        const plots = document.regions.filter((r) => r.type === "plot3d");
        this.Eq(plots.length, 7);
        for (const plot of plots)
            this.Eq(plot.error, "");
        const headings = document.regions.filter((r) => r.type === "text" && r.style === "heading");
        this.Eq(headings.length, 7);
        /* each figure right after its text, each exercise on a page of its
         * own, followed by what the figure shows and a solution sketch */
        for (const plot of plots)
            this.Eq(document.regions[document.regions.indexOf(plot) - 1].type, "text");
        this.Eq(document.regions.filter((r) => r.type === "pagebreak").length, 7);
        for (const plot of plots.slice(0, 5)) {
            const at = document.regions.indexOf(plot);
            this.Check(document.regions[at + 1].source.indexOf("The figure:") === 0 &&
                       document.regions[at + 2].source.indexOf("Solution sketch:") === 0,
                       "explained: " + document.regions[at + 1].source.slice(0, 30));
        }
        this.Eq(plots[2].scene.curve.radius, undefined);
        this.Check(plots[4].scene.curve.closed, "the circle of the paraboloid and the plane");
        /* the flow reserves each paragraph at its printed width, and the
         * PDF draws the sheet's own line breaks */
        Document.placeFlow(document);
        let paragraphs = 0;
        for (const text of document.regions.filter((r) => r.type === "text")) {
            const full = Pdf.height(text, text.width, document.mathStyles, document.textStyles);
            this.Eq(text.height, full, "the printed height is reserved: " + text.source.slice(0, 30));
            paragraphs++;
        }
        this.Check(paragraphs > 0, "the paper has text paragraphs");
    }

    /* A surface is not cut where its formula has a removable singularity:
     * sin(x)/x is 1 at 0, and the grid fills the one line it cannot ask for
     * from the two sides; 1/x keeps its hole. */
    testPlot3DRemovableSingularity() {
        const document = this.doc();
        const region = this.plot3d([{ equation: "z = sin(x)/x" }],
            { range: { x: [-6, 6], y: [-4, 4], z: [-0.5, 1.2] },
              panels: [{ kind: "cut-y0" }] });
        region.curves = [];
        document.regions.push(region);
        this.engine.evaluateDocument(document);
        this.Eq(region.error, "");
        const rows = region.scene.surfaces[0].meshes[0].rows;
        const middle = rows[Math.floor(rows.length / 2)];
        this.Check(this.near(middle[0][0], 0, 1e-9), "the line is x = 0");
        let filled = 0;
        for (const q of middle) {
            this.Check(q[2] !== null && Number.isFinite(q[2]),
                       "the line x = 0 is drawn");
            if (this.near(q[2], 1, 1e-2))
                filled++;
        }
        this.Eq(filled, middle.length);
        const atZero = region.scene.cuts[0].points.find((q) => Math.abs(q[0]) < 1e-9);
        this.Check(atZero && this.near(atZero[1], 1, 1e-2),
                   "the cut is whole at x = 0");

        /* The singularity may be along y instead: then the x sides are still
         * undefined and the y sides are the ones that meet. */
        const column = this.doc();
        const across = this.plot3d([{ equation: "z = sin(y)/y" }],
            { range: { x: [-4, 4], y: [-6, 6], z: [-0.5, 1.2] } });
        across.curves = [];
        column.regions.push(across);
        this.engine.evaluateDocument(column);
        this.Eq(across.error, "");
        const acrossRows = across.scene.surfaces[0].meshes[0].rows;
        let drawnY = 0;
        for (const row of acrossRows)
            if (row[32][2] !== null && this.near(row[32][2], 1, 1e-2))
                drawnY++;
        this.Eq(drawnY, acrossRows.length);

        /* A pole has no limit: the two sides do not agree and the hole is
         * honest. */
        const pole = this.doc();
        const singular = this.plot3d([{ equation: "z = 1/x" }],
            { range: { x: [-2, 2], y: [-2, 2], z: [-3, 3] } });
        singular.curves = [];
        pole.regions.push(singular);
        this.engine.evaluateDocument(pole);
        this.Eq(singular.error, "");
        const poleRow = singular.scene.surfaces[0].meshes[0].rows[
            Math.floor(singular.scene.surfaces[0].meshes[0].rows.length / 2)];
        for (const q of poleRow)
            this.Eq(q[2], null);
    }

    /* examples/parametric-surfaces.mpaper: ten exercises, each statement
     * followed by its figure, what it shows and a solution sketch; every
     * figure has a parametric surface, a curve or a body and is calculated
     * without an error. */
    testPlot3DParametricExample() {
        const path = Path.Join(Application.Directory, "..", "examples", "parametric-surfaces.mpaper");
        const document = Document.parse(File.Load(path));
        this.engine.evaluateDocument(document);
        const plots = document.regions.filter((r) => r.type === "plot3d");
        this.Eq(plots.length, 10);
        for (const plot of plots) {
            this.Eq(plot.error, "");
            this.Check(plot.scene.surfaces.some((s) => s.kind === "parametric" || s.kind === "body") ||
                       plot.scene.paths.length > 0, "a parametric surface, a curve or a body");
            const at = document.regions.indexOf(plot);
            this.Eq(document.regions[at - 1].type, "text");
            this.Check(document.regions[at + 1].source.indexOf("The figure:") === 0 &&
                       document.regions[at + 2].source.indexOf("Solution sketch:") === 0,
                       "explained: " + document.regions[at + 1].source.slice(0, 30));
        }
        this.Check(plots.some((p) => p.scene.curve && p.scene.curve.seenFrom === "x"), "a curve seen from +x");
        this.Eq(plots.filter((p) => p.scene.surfaces.some((s) => s.kind === "body")).length, 2);
    }

    /* A compiled surface is sampled finely; its outline is drawn where it
     * turns from the viewer: on the paraboloid, where the true normal is
     * square to the line of sight. */
    /* A tangent plane on a plot3d: explicit z = f(x, y) from x, y, an
     * implicit surface from x, y, z on it; the plane is drawn, marked at P,
     * named in the key and saved with its surface index mapped. */
    testPlot3DTangentPlane() {
        const document = this.doc();
        const explicit = this.plot3d([{ equation: "z = x^2 + y^2" }], {
            range: { x: [-2, 2], y: [-2, 2], z: [-1, 9] },
            tangents: [{ of: 0, at: "1, 1", normal: true }], curves: [] });
        document.regions.push(explicit);
        this.engine.evaluateDocument(document);
        this.Eq(explicit.error, "");
        this.Check(!!explicit.scene.tangents[0], "the explicit tangent plane is built");
        if (explicit.scene.tangents[0]) {
            const t = explicit.scene.tangents[0];
            this.Check(Math.abs(t.at[2] - 2) < 1e-6, "z = f(1, 1) = 2");
            this.Check(Math.abs(t.normal[0] + 2 / 3) < 1e-5 &&
                       Math.abs(t.normal[1] + 2 / 3) < 1e-5 &&
                       Math.abs(t.normal[2] - 1 / 3) < 1e-5,
                       "the normal is (-2, -2, 1) normalized: " + t.normal.join(","));
        }
        this.Check(explicit.scene.surfaces.some((s) => s.kind === "tangent"),
                   "the plane is a surface of the scene");
        this.Eq(explicit.scene.tangents[0] && explicit.scene.tangents[0].normalLine, true,
                "the normal line is on");
        const plot = new Plot3D(explicit.scene, explicit, {});
        this.Check(plot.keyRows().some((row) =>
                  String(row.name || "").indexOf("normal of") >= 0),
                  "the key names the normal line");
        const png = Path.Join(Application.CacheDirectory, "math-plot3d-tangent.png");
        Drawing.Save(png, 800, 480, (p, w, h) => Plot3D.drawRegion(p, w, h, explicit));
        this.Check(File.Info(png).Size > 20000, "the tangent plane draws");
        File.Delete(png);
        const restored = Scene3D.fromData(JSON.parse(JSON.stringify(explicit.scene.toData())));
        this.Check(restored.surfaces.some((s) => s.kind === "tangent") &&
                   restored.tangents.length === 1, "the tangent plane survives the scene round trip");

        const implicitDoc = this.doc();
        const implicit = this.plot3d([{ equation: "x^2 + y^2 + z^2 = 9" }], {
            range: { x: [-3, 3], y: [-3, 3], z: [-3, 3] },
            tangents: [{ of: 0, at: "1, 2, 2" }], curves: [] });
        implicitDoc.regions.push(implicit);
        this.engine.evaluateDocument(implicitDoc);
        this.Eq(implicit.error, "");
        this.Check(!!implicit.scene.tangents[0] &&
                   Math.abs(implicit.scene.tangents[0].normal[0] - 1 / 3) < 1e-5 &&
                   Math.abs(implicit.scene.tangents[0].normal[1] - 2 / 3) < 1e-5 &&
                   Math.abs(implicit.scene.tangents[0].normal[2] - 2 / 3) < 1e-5,
                   "the implicit normal is the gradient");
        const paramPlot = this.plot3d([{
            equation: "X = (u - v^2, v^2/u, u/v), 1.2 <= u <= 2.8, 1.2 <= v <= 2.8"
        }], { range: { x: [-3, 3], y: [-3, 3], z: [0, 4] },
              tangents: [{ of: 0, at: "2, 2", normal: true }], curves: [] });
        const paramDoc = this.doc();
        paramDoc.regions.push(paramPlot);
        this.engine.evaluateDocument(paramDoc);
        this.Eq(paramPlot.error, "");
        const tp = paramPlot.scene.tangents[0];
        this.Check(!!tp && this.near(tp.at[0], -2, 1e-5) &&
                   this.near(tp.at[1], 2, 1e-5) && this.near(tp.at[2], 1, 1e-5),
                   "the parametric point is A = (−2, 2, 1): " +
                   (tp ? tp.at.join(",") : "none"));
        this.Check(!!tp && Math.abs(Math.abs(tp.normal[0] * 1 + tp.normal[1] * 3 +
                                            tp.normal[2] * 4) - Math.hypot(1, 3, 4)) < 1e-4,
                   "the parametric normal is parallel to (1, 3, 4): " +
                   (tp ? tp.normal.join(",") : "none"));
        const paramPng = Path.Join(Application.CacheDirectory, "math-plot3d-tangent-param.png");
        Drawing.Save(paramPng, 800, 480, (p, w, h) => Plot3D.drawRegion(p, w, h, paramPlot));
        this.Check(File.Info(paramPng).Size > 20000, "the parametric tangent plane draws");
        File.Delete(paramPng);
        const offDomain = this.plot3d([{
            equation: "X = (u, v, u^2 + v^2), 0 <= u <= 1, 0 <= v <= 1"
        }], { range: { x: [0, 1], y: [0, 1], z: [0, 2] },
              tangents: [{ of: 0, at: "2, 1" }], curves: [] });
        const offDomainDoc = this.doc();
        offDomainDoc.regions.push(offDomain);
        this.engine.evaluateDocument(offDomainDoc);
        this.Check(offDomain.error.indexOf("outside the parametric domain") >= 0,
                   offDomain.error);
        const off = this.plot3d([{ equation: "x^2 + y^2 + z^2 = 9" }], {
            range: { x: [-3, 3], y: [-3, 3], z: [-3, 3] },
            tangents: [{ of: 0, at: "1, 2, 3" }], curves: [] });
        const offDoc = this.doc();
        offDoc.regions.push(off);
        this.engine.evaluateDocument(offDoc);
        this.Check(off.error.indexOf("not on") >= 0, off.error);
        const mapped = Document.plot3dValue({
            type: "plot3d",
            surfaces: [{ equation: "" }, { equation: "z = x^2 + y^2" }],
            tangents: [{ of: 1, at: ["1", "1"], normal: true }] });
        this.Eq(mapped.tangents[0].of, 0, "the tangent plane's surface index follows the kept list");
        this.Eq(mapped.tangents[0].normal, true, "the normal flag is kept");
        this.Check(Plot3D.describe(explicit).some((line) => line.indexOf("tangent plane") >= 0) &&
                   Plot3D.describe(explicit).some((line) => line.indexOf("normal line") >= 0),
                   "the description names the tangent plane and normal line");
    }

    testPlot3DOutline() {
        const document = this.doc();
        const region = this.plot3d([{ equation: "z = 6 - x^2 - y^2" }],
                                   { range: { x: [-2, 2], y: [-2, 2], z: [-3, 7] },
                                     references: { translucent: true } });
        region.curves = [];
        document.regions.push(region);
        this.engine.evaluateDocument(document);
        this.Eq(region.error, "");
        this.Eq(region.scene.surfaces[0].meshes[0].rows.length, 65);
        const plot = new Plot3D(region.scene, region, {});
        Drawing.ToPng(800, 480, (p, w, h) => plot.draw(p, w, h));
        this.Check(plot.silhouettes.length > 20, plot.silhouettes.length + " outline edges");
        /* the far slope, seen from below through the near one, is fainter */
        let under = 0, over = 0, lined = 0, linedUnder = 0;
        for (const bin of plot.cover.values())
            for (const quad of bin) {
                if (quad.color.indexOf(",0.15)") > 0) under++;
                if (quad.color.indexOf(",0.34)") > 0) over++;
                if (quad.lines) lined++;
                if (quad.lines && quad.color.indexOf(",0.15)") > 0) linedUnder++;
            }
        this.Check(under > 0 && over > under, under + " fainter, " + over + " seen from above");
        /* mesh lines on the side seen from above only */
        this.Check(lined > 0 && linedUnder === 0, lined + " lined, " + linedUnder + " below");
        /* opaque by default: one opacity, the side seen from below darker */
        region.surfaces[0].translucent = false;
        const opaque = new Plot3D(region.scene, region, {});
        Drawing.ToPng(800, 480, (p, w, h) => opaque.draw(p, w, h));
        let thin = 0, solid = 0;
        for (const bin of opaque.cover.values())
            for (const quad of bin) {
                if (quad.color.indexOf(",1)") > 0) solid++;
                else thin++;
            }
        this.Check(solid > 0 && thin === 0, solid + " opaque, " + thin + " not");
        /* each surface says; the old `references.translucent` is every
         * surface's that does not, and is not written back */
        const read = Document.plot3dValue({ type: "plot3d", references: { translucent: true },
                                            surfaces: [{ equation: "z = x" },
                                                       { equation: "z = y", translucent: false }] });
        this.Eq(read.surfaces[0].translucent, true);
        this.Eq(read.surfaces[1].translucent, undefined);
        this.Eq(read.references.translucent, undefined);
        this.Eq(Document.plot3dValue({ type: "plot3d", surfaces: [{ equation: "z = x" }] })
                    .surfaces[0].translucent, undefined);
        /* the dialog edits a list: more than three surfaces are kept, and a
         * curve or a tangent plane names its surface by position */
        const many = Document.plot3dValue({ type: "plot3d",
            surfaces: ["z = x", "z = y", "z = 1", "z = 2", "z = 3"].map((e) => ({ equation: e })),
            curves: [{ of: [3, 4] }], tangents: [{ of: 4, at: ["0", "0"] }] });
        this.Eq(many.surfaces.length, 5);
        this.Eq(many.curves[0].of[1], 4);
        this.Eq(many.tangents[0].of, 4);
        /* several curves and several tangent planes, each its own */
        const twin = this.plot3d([{ equation: "z = x^2 + y^2" }, { equation: "z = 4" },
                                  { equation: "x + y + z = 3" }],
                                 { range: { x: [-3, 3], y: [-3, 3], z: [0, 6] },
                                   curves: [{ of: [0, 1] }, { of: [0, 2], name: "D" }],
                                   tangents: [{ of: 0, at: "1, 1" }, { of: 0, at: "-1, 1", normal: true }] });
        this.Eq(twin.curves.length, 2);
        this.Eq(twin.curves[0].name, "C");
        this.Eq(twin.curves[1].name, "D");
        this.Eq(twin.tangents.length, 2);
        this.Eq(twin.tangents[1].label, "T2");
        twin.scene = new Scene3D(twin).build();
        this.Eq(twin.scene.groups.length, 2, "each curve is found on its own");
        this.Eq(twin.scene.groups[1].name, "D");
        this.Check(twin.scene.curves.every((c) => c.group === 0 || c.group === 1),
                   "every chain says whose it is");
        this.Eq(twin.scene.tangents.length, 2, "each tangent plane is built");
        this.Eq(twin.scene.points.filter((q) => q.kind === "point").length, 2);
        /* a plane seen nearly edge on has no outline at all, suggestive or
         * not: its n·v is constant */
        const flat = this.doc();
        const plane = this.plot3d([{ equation: "z = 1" }], { range: { x: [-2, 2], y: [-2, 2], z: [0, 2] } });
        plane.curves = [];
        plane.view = { rotation: [80, 118] };
        flat.regions.push(plane);
        this.engine.evaluateDocument(flat);
        const edgeOn = new Plot3D(plane.scene, plane, {});
        Drawing.ToPng(800, 480, (p, w, h) => edgeOn.draw(p, w, h));
        this.Eq(edgeOn.silhouettes.length, 0);
        /* a bump's outline goes on past its cusp, fading */
        const bump = this.doc();
        const peak = this.plot3d([{ equation: "z = 3 exp(-(x^2 + y^2))" }],
                                 { range: { x: [-3, 3], y: [-3, 3], z: [0, 3] } });
        peak.curves = [];
        bump.regions.push(peak);
        this.engine.evaluateDocument(bump);
        const drawnPeak = new Plot3D(peak.scene, peak, {});
        Drawing.ToPng(800, 480, (p, w, h) => drawnPeak.draw(p, w, h));
        const fading = drawnPeak.silhouettes.filter((e) => e.color.indexOf(",0.85)") < 0);
        this.Check(fading.length > 10, fading.length + " suggestive edges");
        for (const e of fading)
            this.Check(Math.hypot(e.a[0], e.a[1]) > 0.5, "on the foot, not the top: " + e.a.join(", "));
        /* from straight above the z axis is a point: drawn, not a NaN */
        region.view = { rotation: [0, 0] };
        const top = Path.Join(Application.CacheDirectory, "math-plot3d-top.png");
        Drawing.Save(top, 800, 480, (p, w, h) => Plot3D.drawRegion(p, w, h, region));
        this.Check(File.Info(top).Size > 10000, "the view from above draws");
        File.Delete(top);
        for (const e of plot.silhouettes) {
            const m = [(e.a[0] + e.b[0]) / 2, (e.a[1] + e.b[1]) / 2];
            const n = [2 * m[0], 2 * m[1], 1], len = Math.hypot(n[0], n[1], n[2]);
            this.Check(Math.abs(Plot3D.dot(n, plot.v)) / len < 0.1,
                       "square to the view at " + m.join(", "));
        }
    }

    /* The caballera view: the x–z face true, the depth y oblique, towards
     * the viewer or back; its basis, the document round trip and a draw. */
    testPlot3DCavalier() {
        const half = 0.35355339059327373;
        const at = (basis, p) => ({ x: Plot3D.dot(p, basis.r), y: Plot3D.dot(p, basis.u),
                                    d: Plot3D.dot(p, basis.vp) });
        const cavalier = Plot3D.basisOf({ projection: "cavalier", angle: 45, reduction: 0.5 });
        this.near(at(cavalier, [1, 0, 0]).x, 1);
        this.near(at(cavalier, [1, 0, 0]).y, 0);
        this.near(at(cavalier, [0, 0, 1]).x, 0);
        this.near(at(cavalier, [0, 0, 1]).y, 1);
        const depth = at(cavalier, [0, 1, 0]);
        this.near(Math.hypot(depth.x, depth.y), 0.5);
        this.near(depth.x, -half);
        this.near(depth.y, -half);
        /* the kernel is the view: it lands on one pixel and carries depth */
        const kernel = [half, 1, half];
        this.near(at(cavalier, kernel).x, 0);
        this.near(at(cavalier, kernel).y, 0);
        this.Check(at(cavalier, [0, 1, 0]).d > at(cavalier, [0, 0, 0]).d,
                   "the caballera's front is nearer");
        this.near(Plot3D.dot(cavalier.r, cavalier.vp), 0);
        this.near(Plot3D.dot(cavalier.u, cavalier.vp), 0);

        /* the signed faces: front with y away (the old back), right, top */
        const behind = Plot3D.basisOf({ projection: "cavalier", angle: 45, reduction: 0.5,
                                        face: "back" });
        const legacy = Plot3D.basisOf({ projection: "cavalier", angle: 45,
                                        reduction: 0.5, depth: "back" });
        const far = at(behind, [0, 1, 0]);
        this.near(far.x, half);
        this.near(far.y, half);
        this.Check(at(behind, [0, 1, 0]).d < at(behind, [0, 0, 0]).d,
                   "the depth back is farther");
        this.near(at(legacy, [0, 1, 0]).x, half);
        this.near(Plot3D.dot(behind.r, behind.vp), 0);
        this.near(Plot3D.dot(behind.u, behind.vp), 0);
        this.Eq(Plot3D.basisOf({ rotation: [10, 20] }), null);

        /* the other true faces: y–z on the right, x–y on top */
        const right = Plot3D.basisOf({ projection: "cavalier", face: "right" });
        this.near(at(right, [0, 1, 0]).x, 1);
        this.near(at(right, [0, 0, 1]).y, 1);
        const side = at(right, [1, 0, 0]);
        this.near(side.x, -half);
        this.near(side.y, -half);
        const top = Plot3D.basisOf({ projection: "cavalier", face: "top" });
        this.near(at(top, [1, 0, 0]).x, 1);
        this.near(at(top, [0, 1, 0]).y, 1);
        const up = at(top, [0, 0, 1]);
        this.near(up.x, -half);
        this.near(up.y, -half);
        this.Check(up.d > at(top, [0, 0, 0]).d, "the top face is towards the viewer");
        const bottom = Plot3D.basisOf({ projection: "cavalier", face: "bottom" });
        this.near(at(bottom, [0, 0, 1]).x, half);
        this.near(at(bottom, [0, 0, 1]).y, half);
        this.Check(at(bottom, [0, 0, 1]).d < at(bottom, [0, 0, 0]).d,
                   "the bottom face is away");
        const left = Plot3D.basisOf({ projection: "cavalier", face: "left" });
        this.near(at(left, [1, 0, 0]).x, half);
        this.near(at(left, [1, 0, 0]).y, half);

        /* the octant with x negative on the top face: x is mirrored, its
         * negative values come to the right, and the signed axes keep 135 */
        const mirrored = Plot3D.basisOf({ projection: "cavalier", face: "top",
                                          signs: [-1, 1, 1] });
        this.near(at(mirrored, [1, 0, 0]).x, -1);
        this.near(at(mirrored, [-1, 0, 0]).x, 1);
        this.near(at(mirrored, [0, 1, 0]).y, 1);
        const down = at(mirrored, [0, 0, 1]);
        this.near(down.x, -half);
        this.near(down.y, -half);
        const xAngle = Math.atan2(at(mirrored, [-1, 0, 0]).y,
                                  at(mirrored, [-1, 0, 0]).x) * 180 / Math.PI;
        const zAngle = Math.atan2(down.y, down.x) * 180 / Math.PI;
        this.near(Math.abs(xAngle - zAngle), 135, 1e-9);

        /* the view read and written: the octant, the legacy names, bounds */
        let view = Document.plot3dView({ projection: "cavalier" });
        this.Eq(view.projection + "," + view.angle + "," + view.reduction,
                "cavalier,45,0.5");
        this.Eq(view.face + ":" + view.signs.join(","), "front:1,1,1");
        const topView = Document.plot3dView({ projection: "cavalier", face: "top",
                                              signs: [-1, 1, 1] });
        this.Eq(topView.face + ":" + topView.signs.join(","), "top:-1,1,1");
        const backView = Document.plot3dView({ projection: "cavalier", depth: "back" });
        this.Eq(backView.face + ":" + backView.signs.join(","), "front:1,-1,1");
        const leftView = Document.plot3dView({ projection: "cavalier", face: "left" });
        this.Eq(leftView.face + ":" + leftView.signs.join(","), "right:-1,1,1");
        const bottomView = Document.plot3dView({ projection: "cavalier", face: "bottom" });
        this.Eq(bottomView.face + ":" + bottomView.signs.join(","), "top:1,1,-1");
        const norm = Document.plot3dView({ projection: "cavalier", signs: [0, -3, 2] });
        this.Eq(norm.signs.join(","), "1,-1,1");
        view = Document.plot3dView({ projection: "cavalier", angle: 200, reduction: 3 });
        this.Eq(view.angle + "," + view.reduction, "80,1");
        this.Eq(Document.plot3dView({ projection: "isometric" }), null);
        this.Check(Document.plot3dView({ rotation: [10, 20] }) !== null,
                   "a free view still reads");

        const plot = this.plot3d([{ equation: "z = x + y" }]);
        plot.curves = [];
        plot.page = 1; plot.x = 48; plot.y = 100; plot.width = 480; plot.height = 290;
        plot.view = Document.plot3dView({ projection: "cavalier", angle: 45, reduction: 0.5 });
        const document = this.doc();
        document.regions.push(plot);
        this.engine.evaluateDocument(document);
        const stored = Document.parse(document.toJSON()).regions[0];
        this.Eq(stored.view.projection, "cavalier");
        this.near(stored.view.reduction, 0.5);
        const drawn = new Plot3D(plot.scene, plot, {});
        this.Eq(drawn.rotation, null);
        this.near(drawn.r[1], -half);
        this.near(drawn.u[1], -half);
        const png = Path.Join(Application.CacheDirectory, "math-plot3d-cavalier.png");
        Drawing.Save(png, 800, 480, (p, w, h) => Plot3D.drawRegion(p, w, h, plot));
        this.Check(File.Info(png).Size > 10000, "the caballera view draws");
        File.Delete(png);
    }

    /* The eight corners a free view starts from: the viewer's signs, the
     * cube's elevation, and the app's rotation convention. */
    testPlot3DFromOctant() {
        const signs = [[1, 1, 1], [1, 1, -1], [1, -1, 1], [1, -1, -1],
                       [-1, 1, 1], [-1, 1, -1], [-1, -1, 1], [-1, -1, -1]];
        for (const s of signs) {
            const view = Document.plot3dFromOctant(s);
            this.Check(view && view.rotation.length === 2, "a rotation");
            const a = view.rotation[0] * Math.PI / 180;
            const b = view.rotation[1] * Math.PI / 180;
            const vp = [Math.sin(a) * Math.sin(b), -Math.sin(a) * Math.cos(b),
                        Math.cos(a)];
            const side = (v) => v >= 0 ? 1 : -1;
            this.Check(side(vp[0]) === s[0] && side(vp[1]) === s[1] &&
                       side(vp[2]) === s[2],
                       "octant " + s.join(",") + ": " + vp.join(","));
            this.near(Math.hypot(vp[0], vp[1], vp[2]), 1, 1e-9);
        }
    }

    /* Automatic levels are round and inside the z range; a disc keeps its
     * levels inside it; the critical maximum replaces the mesh's vertex. */
    testPlot3DLevelsAutomatic() {
        this.Eq(Scene3D.niceLevels(0, 6).join(" "), "1 2 3 4 5");
        this.Eq(Scene3D.niceLevels(-1.98, 2.99).join(" "), "-1.5 -1 -0.5 0 0.5 1 1.5 2 2.5");
        const document = this.doc();
        document.regions.push(this.plot3d(
            [{ equation: "z = sqrt(x^2 + y^2)", domain: "disc" },
             { equation: "z = 6 - x^2 - y^2", domain: "disc" }],
            { references: { extrema: true }, panels: [{ kind: "levels",  of: 1, critical: true  }] }));
        this.engine.evaluateDocument(document);
        const region = document.regions[0];
        this.Eq(region.error, "");
        const L = region.scene.levelSets[0];
        this.Eq(L.levels.map((l) => l.value).join(" "), "1 2 3 4 5");
        for (const level of L.levels) {
            this.Eq(level.chains.length, 1);
            this.Check(level.chains[0].closed, "a whole circle at c = " + level.value);
        }
        const labels = region.scene.points.map((q) => q.label);
        this.Check(labels.indexOf("max = (0, 0, 6)") >= 0, labels.join(" | "));
        this.Check(labels.indexOf("max of S_2 = (0, 0, 6)") < 0, "not twice");
        this.Check(labels.indexOf("min of S_1 = (0, 0, 0)") >= 0, labels.join(" | "));
        /* a piece Qalculate also writes approximately still compiles */
        const bumps = this.doc();
        bumps.regions.push(this.plot3d(
            [{ equation: "z = 3 exp(-((x - 1)^2 + y^2)) - 2 exp(-((x + 1)^2 + (y - 1)^2))" }],
            { range: { x: [-3, 3], y: [-3, 3], z: [-2, 3] }, panels: [{ kind: "levels",  of: 0, critical: true  }] }));
        bumps.regions[0].curves = [];
        this.engine.evaluateDocument(bumps);
        this.Eq(bumps.regions[0].error, "");
        this.Check(Compiled.of(bumps.regions[0].scene.surfaces[0].pieces[0]) !== null,
                   bumps.regions[0].scene.surfaces[0].pieces[0]);
        this.Eq(bumps.regions[0].scene.levelSets[0].criticalPoints.map((c) => c.kind).sort().join(" "),
                "max min");
    }

    /* Level curves name one explicit surface, mapped like the curve's;
     * the level panel needs them; an implicit surface has none. */
    /* A 3D plot offers what the paper already has: equations in x, y or z,
     * and functions of two variables; not a definition of a value, a
     * comparison, a result or a line with no right side. */
    testPlot3DSurfaceCandidates() {
        const math = (source) => ({ type: "math", source: source });
        const found = Document.surfaceCandidates({ regions: [
            math("z = x^2 + y^2"), math("x^2 + y^2 = 4"), math("f(x, y) := x*y"),
            math("a := 3"), math("g(t) := t"), math("x >= 1"), math("x ="),
            math("a = 2"), math("z = x^2 + y^2"), { type: "text", source: "z = 1" },
            math("x == y"), math("h(x, y) := 1; ") ] });
        this.Eq(found.join(" | "),
                "z = x^2 + y^2 | x^2 + y^2 = 4 | z = f(x, y) | z = h(x, y)");
    }

    /* A 3D plot keeps its formulas as pieces, each one line of the paper's
     * source: a surface by its kind, a point's coordinates, a curve's
     * components and the ends of its range.  The splitter reads a whole
     * line into them, one inequality a row. */
    testPlot3DPieces() {
        const plot = Document.plot3dValue({ type: "plot3d", surfaces: [
            { kind: "parametric", x: " cos(u) ", y: "sin(u)", z: "v", u: ["0", "2pi"],
              v: ["0", "1"], cut: " x^2 + y^2 = 1 ", domain: "disc" },
            { kind: "body", conditions: ["x^2 + y^2 <= 1", " ", "z >= 0"] },
            { kind: "body", conditions: [""] },
            { equation: "z = x" },
            { kind: "parametric", x: "", y: "", z: "" }
        ], points: [{ label: "P", at: ["1", " 2", "3"] }, { label: "Q", at: ["", ""] }],
           paths: [{ label: "H", x: "cos(t)", y: "sin(t)", z: "t", t: ["0", "2pi"] }] });
        this.Eq(plot.surfaces.length, 3, "an empty body and an empty vector are dropped");
        this.Eq(JSON.stringify(plot.surfaces[0]),
                "{\"kind\":\"parametric\",\"x\":\"cos(u)\",\"y\":\"sin(u)\",\"z\":\"v\"," +
                "\"u\":[\"0\",\"2pi\"],\"v\":[\"0\",\"1\"],\"cut\":\"x^2 + y^2 = 1\",\"label\":\"\"}");
        this.Eq(plot.surfaces[1].conditions.join(" | "), "x^2 + y^2 <= 1 | z >= 0");
        this.Eq(plot.surfaces[2].kind, "equation", "an equation says so");
        this.Eq(plot.surfaces[2].domain, "rect");
        this.Eq(plot.points.length, 1);
        this.Eq(plot.points[0].at.join(","), "1,2,3");
        this.Eq(Document.plot3dSurfaceText(plot.surfaces[0]),
                "X = (cos(u), sin(u), v), 0 <= u <= 2pi, 0 <= v <= 1");
        this.Eq(Document.plot3dSurfaceText(plot.surfaces[1]), "x^2 + y^2 <= 1, z >= 0");
        this.Eq(Document.plot3dFormulas(plot).join(" | "),
                "cos(u) | sin(u) | v | x^2 + y^2 = 1 | 0 | 2pi | 0 | 1 | x^2 + y^2 <= 1 | z >= 0 | " +
                "z = x | 1 | 2 | 3 | cos(t) | sin(t) | t | 0 | 2pi");
        /* the splitter */
        this.Eq(JSON.stringify(Scene3D.surfacePieces("X = (u, v, u v), 0 <= u <= 1, -1 <= v <= 1")),
                "{\"kind\":\"parametric\",\"x\":\"u\",\"y\":\"v\",\"z\":\"u v\"," +
                "\"u\":[\"0\",\"1\"],\"v\":[\"-1\",\"1\"]}");
        this.Eq(Scene3D.surfacePieces("x^2 + y^2 <= 4, 0 <= z <= 2 - x").conditions.join(" | "),
                "x^2 + y^2 <= 4 | 0 <= z | z <= 2 - x", "a chain is two rows");
        this.Eq(Scene3D.surfacePieces("z = if(x < 0, 0, x)").kind, "equation",
                "a comparison inside a call is no body");
        this.Eq(JSON.stringify(Scene3D.pathPieces("(t, t^2, 1), 1 >= t >= -1")),
                "{\"x\":\"t\",\"y\":\"t^2\",\"z\":\"1\",\"t\":[\"1\",\"-1\"]}",
                "a range written downwards runs from its first end");
        this.Eq(Scene3D.tuple("(1, f(2, 3), -4)").join(" | "), "1 | f(2, 3) | -4");
        this.Eq(Scene3D.tuple(" ").length, 0);
    }

    testPlot3DLevelsDocument() {
        const plot = Document.plot3dValue({ type: "plot3d",
            surfaces: [{ equation: "" }, { equation: "z = x y" }],
            panels: [{ kind: "levels", of: 1, values: [" 1", "2 ", ""], gradient: ["1", "0"], critical: 1 }] });
        this.Eq(JSON.stringify(plot.panels), "[{\"kind\":\"levels\",\"of\":0,\"values\":[\"1\",\"2\"],\"gradient\":[\"1\",\"0\"],\"critical\":false}]");
        /* a level panel with no surface to name is dropped, and the paper's
         * silence on panels is the projection */
        const bare = Document.plot3dValue({ type: "plot3d", panels: [{ kind: "levels" }],
                                            surfaces: [{ equation: "z = x" }] });
        this.Eq(bare.panels.length, 0);
        this.Eq(Document.plot3dValue({ type: "plot3d" }).panels[0].kind, "projection");
        this.Eq(Document.plot3dValue({ type: "plot3d", panels: [] }).panels.length, 0);
        this.Eq(Document.plot3dValue({ type: "plot3d", panels: [{ kind: "projection" }, { kind: "projection" }] })
                    .panels.length, 1, "a projection once");
        const document = this.doc();
        const region = this.plot3d([{ equation: "x^2 + y^2 + z^2 = 4" }],
            { range: { x: [-3, 3], y: [-3, 3], z: [-3, 3] }, panels: [{ kind: "levels", of: 0 }] });
        region.curves = [];
        document.regions.push(region);
        this.engine.evaluateDocument(document);
        this.Check(region.error.indexOf("level curves need a surface z = f(x, y)") >= 0, region.error);
    }

    /* The circle where the cone meets the paraboloid: its far side is behind
     * the paraboloid's cap and is drawn dashed, its near side is seen.  The
     * cap's outline falls inside the circle's near its ends, and there the
     * cone's funnel, rising at 45°, is crossed again a little in front of
     * the curve; so only the points well behind (depth below -1.2, of a span
     * of -2.2 to 1.4) must be hidden and well in front (above 0.8) seen. */
    testPlot3DHiddenCurve() {
        const document = this.doc();
        document.regions.push(this.plot3d(
            [{ equation: "z = sqrt(x^2 + y^2)", domain: "disc" },
             { equation: "z = 6 - x^2 - y^2", domain: "disc" }]));
        this.engine.evaluateDocument(document);
        const region = document.regions[0];
        this.Eq(region.error, "");
        const plot = new Plot3D(region.scene, region, {});
        Drawing.ToPng(800, 480, (p, w, h) => plot.draw(p, w, h));
        this.Check(plot.anyHidden === true, "a stretch is hidden");
        let far = 0, near = 0;
        for (const q of region.scene.curve.points) {
            const d = plot.model(q).d;
            if (d < -1.2) {
                far++;
                this.Check(plot.hidden(q), "behind the cap: " + q.join(", "));
            } else if (d > 0.8) {
                near++;
                this.Check(!plot.hidden(q), "in front: " + q.join(", "));
            }
        }
        this.Check(far > 10 && near > 10, far + " far, " + near + " near");
        /* The centre of the circle is inside the paraboloid's cap: an open
         * circle, and a row in the key; the curve's start, in front, is a
         * dot.  Seen through, no point is covered. */
        const covered = (label) => plot.labels.find((l) => l.text.indexOf(label) === 0).covered;
        this.Check(covered("centre of C"), "the centre is covered");
        this.Check(!covered("C(0)"), "the start is seen");
        this.Check(plot.keyRows().some((r) => r.swatch === "ring"), "the key says so");
        const seen = (which) => {
            const spec = {};
            for (const entry of Dictionary.Entries(region))
                spec[entry.Key] = entry.Value;
            spec.surfaces = region.surfaces.map((s, i) => ({ equation: s.equation, domain: s.domain,
                                                             translucent: which.indexOf(i) >= 0 }));
            const drawn = new Plot3D(region.scene, spec, {});
            Drawing.ToPng(800, 480, (p, w, h) => drawn.draw(p, w, h));
            return drawn;
        };
        const through = seen([0, 1]);
        this.Check(through.labels.every((l) => !l.covered) && !through.anyCovered, "translucent");
        /* The paraboloid seen through, the cone opaque: the centre is in
         * view again; the paraboloid's quads are faint, the cone's solid. */
        const mixed = seen([1]);
        this.Check(!mixed.labels.find((l) => l.text.indexOf("centre of C") === 0).covered,
                   "seen through the paraboloid");
        let faint = 0, solid = 0;
        for (const bin of mixed.cover.values())
            for (const quad of bin) {
                if (quad.translucent) faint++;
                else if (quad.color.indexOf(",1)") > 0) solid++;
            }
        this.Check(faint > 100 && solid > 100, faint + " translucent, " + solid + " opaque");
        /* A sphere's outline behind an opaque plane is only a trace. */
        const sphere = this.doc();
        sphere.regions.push(this.plot3d(
            [{ equation: "x^2 + y^2 + z^2 = 9" }, { equation: "z = x/2 + 1" }],
            { range: { x: [-3.5, 3.5], y: [-3.5, 3.5], z: [-3.5, 3.5] } }));
        this.engine.evaluateDocument(sphere);
        this.Eq(sphere.regions[0].error, "");
        const ball = new Plot3D(sphere.regions[0].scene, sphere.regions[0], {});
        Drawing.ToPng(800, 480, (p, w, h) => ball.draw(p, w, h));
        const outline = ball.silhouettes.filter((e) => !e.suggestive);
        const hiddenEdges = outline.filter((e) => e.covered).length;
        this.Check(hiddenEdges > 10 && hiddenEdges < outline.length - 10,
                   hiddenEdges + " of " + outline.length + " outline edges covered");
        /* A lone point that disagrees with both neighbours takes theirs. */
        const runs = Plot3D.runs([[0], [1], [2], [3], [4], [5]],
                                 [false, false, true, false, true, true]);
        this.Eq(runs.map((r) => (r.hidden ? "h" : "s") + r.points.length).join(" "), "s5 h3");
    }

    /* A surface written as the guides write it, X = F(u, v) with (u, v)
     * in D: the range of v may depend on u, and the mesh is a grid of u
     * and v all the same. */
    testPlot3DParametric() {
        const P = Scene3D.parametric("X = (1 + cos(u), sin(u), v), 0 <= u <= pi, 0 <= v <= sqrt(2 - 2cos(u))");
        this.Eq(P.x + " | " + P.y + " | " + P.z, "1 + cos(u) | sin(u) | v");
        this.Eq(P.u.join(" .. ") + "; " + P.v.join(" .. "), "0 .. pi; 0 .. sqrt(2 - 2cos(u))");
        this.Eq(Scene3D.parametric("(u, v, u*v), -1 ≤ u ≤ 1, 0 < v < 2").v.join(" "), "0 2");
        this.Eq(Scene3D.parametric("x + y + z = 5"), null);
        this.Eq(Scene3D.parametric("(x - 1)^2 + y^2 = 4"), null);
        this.Eq(Scene3D.parametric("z = (x + y)"), null);
        let message = "";
        try { Scene3D.parametric("X = (u, v, u + v)"); } catch (e) { message = e.message; }
        this.Check(message.indexOf("both ranges") >= 0, message);

        /* TP10-05e: the piece of x^2 + y^2 = 2x inside the sphere of radius
         * 2, first octant; its top edge lies on the sphere. */
        const document = this.doc();
        const region = this.plot3d(
            [{ equation: "X = (1 + cos(u), sin(u), v), 0 <= u <= pi, 0 <= v <= sqrt(2 - 2cos(u))" },
             { equation: "x^2 + y^2 + z^2 = 4", translucent: true }],
            { range: { x: [0, 2.2], y: [0, 2.2], z: [0, 2.2] } });
        region.curves = [];
        document.regions.push(region);
        this.engine.evaluateDocument(document);
        this.Eq(region.error, "");
        const surface = region.scene.surfaces[0];
        this.Eq(surface.kind, "parametric");
        const rows = surface.meshes[0].rows;
        this.Eq(rows.length + " × " + rows[0].length, "49 × 49");
        let off = 0;
        for (const row of rows) {
            for (const q of row)
                off = Math.max(off, Math.abs((q[0] - 1) * (q[0] - 1) + q[1] * q[1] - 1));
            const top = row[row.length - 1];
            off = Math.max(off, Math.abs(top[0] * top[0] + top[1] * top[1] + top[2] * top[2] - 4));
        }
        this.Check(off < 1e-9, "on the cylinder, the top edge on the sphere: " + off);
        const plot = new Plot3D(region.scene, region, {});
        Drawing.ToPng(800, 480, (p, w, h) => plot.draw(p, w, h));
        const key = plot.keyRows();
        this.Check(key[0].name.indexOf("X(u, v) = (1 + cos(u), sin(u), v)") >= 0, key[0].name);
        this.Eq(key[1].note, "0 ≤ u ≤ π,  0 ≤ v ≤ √(2 - 2cos(u))");

        /* Not sampled over the range: clipped to the box. */
        const wide = this.doc();
        const sheet = this.plot3d([{ equation: "X = (u, v, 1 + u/4), -5 <= u <= 5, -5 <= v <= 5" }],
                                  { range: { x: [-3, 3], y: [-3, 3], z: [0, 6] } });
        sheet.curves = [];
        wide.regions.push(sheet);
        this.engine.evaluateDocument(wide);
        this.Eq(sheet.error, "");
        const flat = new Plot3D(sheet.scene, sheet, {});
        Drawing.ToPng(800, 480, (p, w, h) => flat.draw(p, w, h));
        let outside = 0, count = 0;
        for (const bin of flat.cover.values())
            for (const q of bin)
                for (const v of q.poly) {
                    count++;
                    if (!flat.inBox(v))
                        outside++;
                }
        this.Check(count > 1000 && outside === 0, outside + " of " + count + " outside");

        /* TP11-21: the circle where the cone x = √(y² + z²) meets the
         * sphere stands in the plane x = 2, edge on from +z: oriented seen
         * from +x, it runs (2, 2, 0) → (2, 0, 2) → (2, −2, 0), as the
         * guide's answer, and the disc that spans it is a parametric
         * surface beside the two equations. */
        const stokes = this.doc();
        const ring = this.plot3d(
            [{ equation: "x^2 + y^2 + z^2 = 8" }, { equation: "x = sqrt(y^2 + z^2)" },
             { equation: "X = (2, v cos(u), v sin(u)), 0 <= u <= 2pi, 0 <= v <= 2" }],
            { range: { x: [-3, 3], y: [-3, 3], z: [-3, 3] } });
        stokes.regions.push(ring);
        this.engine.evaluateDocument(stokes);
        this.Eq(ring.error, "");
        const c = ring.scene.curve;
        this.Eq(c.seenFrom, "x");
        const near = (q, to) => Math.hypot(q[0] - to[0], q[1] - to[1], q[2] - to[2]) < 0.05;
        this.Check(near(c.points[0], [2, 2, 0]), "starts at " + c.points[0].join(", "));
        this.Check(near(Scene3D.along(c.points, 0.25).at, [2, 0, 2]) &&
                   near(Scene3D.along(c.points, 0.5).at, [2, -2, 0]), "counterclockwise from +x");
        this.Check(Plot3D.describe(ring).some((l) => l.indexOf("seen from +x") >= 0), "described");

        /* The curve where a parametric surface meets an equation: the zero
         * of the equation's G on X(u, v), bisected on X, so it is on both.
         * The cone's circle crosses the seam u = 0 = 2π and is joined;
         * Viviani's figure eight is closed; the final's cylinder cut by
         * z = 4 is open, from (−√5, 5, 4) to (√5, 5, 4). */
        const meet = (surfaces, range) => {
            const d = this.doc();
            const r = this.plot3d(surfaces, { range: range });
            d.regions.push(r);
            this.engine.evaluateDocument(d);
            this.Eq(r.error, "");
            return r.scene;
        };
        const cone = meet([{ equation: "X = (v cos(u), v sin(u), sqrt(2) v), 0 <= u <= 2pi, 0 <= v <= 8" },
                           { equation: "x^2 + y^2 + z^2 = 144" }],
                          { x: [-12, 12], y: [-12, 12], z: [0, 12] });
        this.Eq(cone.curves.length, 1);
        this.Check(cone.curve.closed, "the circle is closed across the seam");
        let worst = 0;
        for (const q of cone.curve.points)
            worst = Math.max(worst, Math.abs(q[0] * q[0] + q[1] * q[1] + q[2] * q[2] - 144),
                             Math.abs(q[2] - Math.SQRT2 * Math.hypot(q[0], q[1])));
        this.Check(worst < 1e-9, "on the sphere and the cone: " + worst);
        this.Check(this.near(cone.curve.radius, 4 * Math.sqrt(3), 1e-6), "r = 4√3: " + cone.curve.radius);
        const viviani = meet([{ equation: "X = (1 + cos(u), sin(u), v), 0 <= u <= 2pi, -2.5 <= v <= 2.5" },
                              { equation: "x^2 + y^2 + z^2 = 4" }],
                             { x: [-2.5, 2.5], y: [-2.5, 2.5], z: [-2.5, 2.5] });
        this.Check(viviani.curves.length === 1 && viviani.curve.closed, "Viviani's curve, whole");
        const cut = meet([{ equation: "X = (u, u^2, v), -3 <= u <= 3, 0 <= v <= 9 - u^2" },
                          { equation: "z = 4" }], { x: [-3, 3], y: [0, 9], z: [0, 9] });
        const ends = cut.curve.points;
        this.Check(!cut.curve.closed && this.near(ends[0][0], -Math.sqrt(5), 1e-9) &&
                   this.near(ends[ends.length - 1][0], Math.sqrt(5), 1e-9) &&
                   this.near(ends[0][1], 5, 1e-9) && this.near(ends[0][2], 4, 1e-12),
                   "from (−√5, 5, 4) to (√5, 5, 4): " + ends[0].join(", "));

        /* The curve of two parametric surfaces: the zero of the signed
         * distance to the second along the first, projected in its (s, t).
         * Two perpendicular squares meet in a segment on the range box's
         * edge; a sphere and a cylinder in two closed circles. */
        const planes = meet([{ equation: "X = (u, v, 0), -1 <= u <= 1, -1 <= v <= 1" },
                             { equation: "X = (u, 0, v), -1 <= u <= 1, -1 <= v <= 1" }],
                            { x: [-2, 2], y: [-2, 2], z: [-2, 2] });
        this.Eq(planes.curves.length, 1);
        const seam = planes.curve;
        this.Check(!seam.closed && seam.points.length > 20, "the segment where two planes meet");
        let offPlane = 0;
        for (const q of seam.points)
            offPlane = Math.max(offPlane, Math.abs(q[1]), Math.abs(q[2]));
        this.Check(offPlane < 1e-7, "on both planes: " + offPlane);
        const xs = seam.points.map((q) => q[0]);
        this.Check(this.near(Math.min(...xs), -1, 1e-2) && this.near(Math.max(...xs), 1, 1e-2),
                   "from x = −1 to x = 1: " + Math.min(...xs) + " .. " + Math.max(...xs));

        const drum = meet([
            { equation: "X = (2 sin(u) cos(v), 2 sin(u) sin(v), 2 cos(u)), 0 <= u <= pi, 0 <= v <= 2pi" },
            { equation: "X = (cos(v), sin(v), u), -3 <= u <= 3, 0 <= v <= 2pi" }],
            { x: [-2.5, 2.5], y: [-2.5, 2.5], z: [-2.5, 2.5] });
        this.Eq(drum.curves.length, 2, "sphere and cylinder meet in two circles");
        let onBoth = 0;
        for (const circle of drum.curves) {
            this.Check(circle.closed, "a circle is closed across the seams");
            for (const q of circle.points)
                onBoth = Math.max(onBoth, Math.abs(q[0] * q[0] + q[1] * q[1] + q[2] * q[2] - 4),
                                  Math.abs(q[0] * q[0] + q[1] * q[1] - 1));
        }
        this.Check(onBoth < 1e-7, "on the sphere and the cylinder: " + onBoth);

        /* What it cannot do yet, said in the region. */
        const errors = (surfaces, extra) => {
            const d = this.doc();
            const r = this.plot3d(surfaces, extra);
            d.regions.push(r);
            this.engine.evaluateDocument(d);
            return r.error;
        };
        this.Check(errors([{ equation: "X = (u, v, u), 0 <= u <= v, 0 <= v <= 1" }], { curves: [] })
                       .indexOf("two numbers") >= 0, "u between numbers");
        this.Check(errors([{ equation: "X = (u, v, 2 m), 0 <= u <= 1, 0 <= v <= 1" }], { curves: [] })
                       .indexOf("units") >= 0, "a unit");
    }

    /* The boundary of a body given by inequalities, as the guides write
     * "the boundary of the body defined by …": each inequality's surface,
     * trimmed to where the others hold, its edges where two pieces meet,
     * and its normals pointing out. */
    testPlot3DBody() {
        const c = Scene3D.bodyConstraints("x^2 + y^2 <= 1, 0 <= z <= sqrt(x^2 + y^2)");
        this.Eq(c.map((k) => k.lhs + " | " + k.rhs).join("; "),
                "x^2 + y^2 | 1; 0 | z; z | sqrt(x^2 + y^2)");
        this.Eq(Scene3D.bodyConstraints("z >= 1").map((k) => k.lhs + " | " + k.rhs).join(""), "1 | z");
        this.Eq(Scene3D.bodyConstraints("x + y + z = 5"), null);
        let message = "";
        try { Scene3D.bodyConstraints("x <= 1, z = 2"); } catch (e) { message = e.message; }
        this.Check(message.indexOf("list of inequalities") >= 0, message);

        const body = (equation, range, extra) => {
            const d = this.doc();
            const surface = { equation: equation, normal: "n" };
            const r = this.plot3d([surface], { range: range, curves: [] });
            d.regions.push(r);
            this.engine.evaluateDocument(d);
            return r;
        };
        /* TP10-05f: a cylinder, a cone and a disc */
        const cup = body("x^2 + y^2 <= 1, 0 <= z <= sqrt(x^2 + y^2)",
                         { x: [-1.5, 1.5], y: [-1.5, 1.5], z: [-0.5, 1.5] });
        this.Eq(cup.error, "");
        const surface = cup.scene.surfaces[0];
        this.Eq(surface.kind + " " + surface.parts.length, "body 3");
        /* its edges: the circles of radius 1 at z = 1 and z = 0 */
        let rim = 0, foot = 0, off = 0;
        for (const edge of surface.edges)
            for (const q of edge) {
                off = Math.max(off, Math.abs(Math.hypot(q[0], q[1]) - 1));
                if (Math.abs(q[2] - 1) < 1e-6) rim++;
                else if (Math.abs(q[2]) < 1e-6) foot++;
                else off = Infinity;
            }
        this.Check(rim > 20 && foot > 20 && off < 1e-6, rim + " at the rim, " + foot + " at the foot, " + off);
        /* drawn only where the body is */
        const plot = new Plot3D(cup.scene, cup, {});
        Drawing.ToPng(800, 480, (p, w, h) => plot.draw(p, w, h));
        let outside = 0, count = 0;
        for (const bin of plot.cover.values())
            for (const q of bin)
                for (const v of q.poly) {
                    count++;
                    if (v[0] * v[0] + v[1] * v[1] > 1.01 || v[2] < -1e-9 || v[2] > Math.hypot(v[0], v[1]) + 0.01)
                        outside++;
                }
        this.Check(count > 1000 && outside === 0, outside + " of " + count + " outside the body");
        this.Check(plot.keyRows()[0].name.indexOf("the boundary of x^2 + y^2 ≤ 1, 0 ≤ z, z ≤ √(x^2 + y^2)") > 0,
                   plot.keyRows()[0].name);
        /* the tetrahedron of TP11-24: four faces, normals pointing out */
        const tetra = body("2x + 3y + 4z <= 12, x >= 0, y >= 0, z >= 0",
                           { x: [-0.5, 6.5], y: [-0.5, 4.5], z: [-0.5, 3.5] });
        this.Eq(tetra.error, "");
        const arrows = tetra.scene.surfaces[0].normals;
        this.Check(arrows.length >= 12 && arrows.length <= 16, arrows.length + " arrows");
        const centre = [1.5, 1, 0.75];
        for (const a of arrows)
            this.Check((a.at[0] - centre[0]) * a.n[0] + (a.at[1] - centre[1]) * a.n[1] +
                       (a.at[2] - centre[2]) * a.n[2] > 0, "out of the body at " + a.at.join(", "));
        /* a box whose faces lie on the range's own */
        const box = body("0 <= x <= 1, 0 <= y <= 2, 0 <= z <= 3", { x: [0, 1], y: [0, 2], z: [0, 3] });
        this.Check(box.error === "" && box.scene.surfaces[0].parts.length === 6 &&
                   box.scene.surfaces[0].edges.length >= 12, "six faces, twelve edges: " +
                   box.scene.surfaces[0].edges.length);
        /* what a body cannot be */
        this.Check(body("x^2 + y^2 <= 1 m", { x: [-1, 1], y: [-1, 1], z: [0, 1] }).error
                       .indexOf("plain arithmetic") >= 0, "a unit");
        /* The curve where a surface meets a body's boundary: each piece
         * where it crosses, cut to where the other inequalities hold. */
        const bodyCurve = (surfaces, range) => {
            const doc = this.doc();
            const region = this.plot3d(surfaces, { range: range });
            doc.regions.push(region);
            this.engine.evaluateDocument(doc);
            this.Eq(region.error, "");
            return region.scene;
        };
        const slab = bodyCurve([{ equation: "0 <= z <= 1" }, { equation: "z = x" }],
                               { x: [-2, 2], y: [-2, 2], z: [0, 2] });
        this.Eq(slab.curves.length, 2, "two lines where the plane crosses the slab");
        let onSlab = 0;
        for (const curve of slab.curves) {
            this.Check(!curve.closed, "open across the range");
            for (const q of curve.points)
                onSlab = Math.max(onSlab, Math.abs(q[2] - q[0]));
        }
        this.Check(onSlab < 1e-8, "on the plane z = x: " + onSlab);

        const clipped = bodyCurve([{ equation: "y >= 0, 0 <= z <= 1" }, { equation: "z = x" }],
                                  { x: [-2, 2], y: [-2, 2], z: [0, 2] });
        this.Eq(clipped.curves.length, 3,
                "two lines cut to y >= 0 and their crossing on the face y = 0");
        let cut = 0, alongY = 0, onFace = 0;
        for (const curve of clipped.curves) {
            this.Check(!curve.closed, "open");
            const first = curve.points[0], last = curve.points[curve.points.length - 1];
            if (this.near(first[1], 0, 1e-6) && this.near(last[1], 2, 1e-5))
                alongY++;
            else if (this.near(first[1], 0, 1e-6) && this.near(last[1], 0, 1e-6))
                onFace++;
            for (const q of curve.points)
                cut = Math.max(cut, -q[1]);
        }
        this.Eq(alongY, 2, "from y = 0 to y = 2");
        this.Eq(onFace, 1, "the segment on the body's face y = 0");
        this.Check(cut < 1e-7, "inside the body's other half-space: " + cut);

        const ballCut = bodyCurve([{ equation: "x^2 + y^2 + z^2 <= 1" }, { equation: "z = 0" }],
                                  { x: [-1.5, 1.5], y: [-1.5, 1.5], z: [-1.5, 1.5] });
        this.Eq(ballCut.curves.length, 1);
        this.Check(ballCut.curve.closed, "the great circle is closed");
        let onBall = 0;
        for (const q of ballCut.curve.points)
            onBall = Math.max(onBall, Math.abs(q[0] * q[0] + q[1] * q[1] - 1), Math.abs(q[2]));
        this.Check(onBall < 1e-7, "on the sphere and the plane: " + onBall);

        const drumCut = bodyCurve(
            [{ equation: "x^2 + y^2 <= 1, 0 <= z <= 2" },
             { equation: "X = (u, v, 1), -2 <= u <= 2, -2 <= v <= 2" }],
            { x: [-1.5, 1.5], y: [-1.5, 1.5], z: [-0.5, 2.5] });
        this.Eq(drumCut.curves.length, 1);
        this.Check(drumCut.curve.closed, "a parametric plane cuts the cylinder in a closed circle");
        let onDrum = 0;
        for (const q of drumCut.curve.points)
            onDrum = Math.max(onDrum, Math.abs(q[0] * q[0] + q[1] * q[1] - 1), Math.abs(q[2] - 1));
        this.Check(onDrum < 1e-7, "on the cylinder and the plane: " + onDrum);

        const twoBodies = this.doc();
        const refusal = this.plot3d([{ equation: "x^2 + y^2 <= 1, 0 <= z <= 1" },
                                     { equation: "z <= 1, z >= 0" }]);
        twoBodies.regions.push(refusal);
        this.engine.evaluateDocument(twoBodies);
        this.Check(refusal.error.indexOf("surface and a body") >= 0, refusal.error);
    }

    /* Curves X = g(t) the paper names, beside the surfaces: sampled in t,
     * clipped to the box, closed when they come back, run from the larger
     * end when the range is written downwards. */
    testPlot3DPaths() {
        const scene = (paths, range) => {
            const d = this.doc();
            const r = this.plot3d([{ equation: "x^2 + y^2 = 4" }], { range: range, curves: [], paths: paths });
            d.regions.push(r);
            this.engine.evaluateDocument(d);
            return r;
        };
        /* TP4-03: the helix on its cylinder */
        const helix = scene([{ label: "C", at: "X = (2cos(t), 2sin(t), t), 0 <= t <= 2pi" }],
                            { x: [-2.5, 2.5], y: [-2.5, 2.5], z: [0, 7] });
        this.Eq(helix.error, "");
        const path = helix.scene.paths[0];
        this.Check(path.runs.length === 1 && path.runs[0].length === Scene3D.pathSteps + 1 && !path.closed,
                   "one stretch, open");
        let off = 0;
        for (const q of path.runs[0])
            off = Math.max(off, Math.abs(q[0] * q[0] + q[1] * q[1] - 4));
        this.Check(off < 1e-12, "on the cylinder: " + off);
        this.Check(helix.scene.points.some((q) => q.label === "C(0) = (2, 0, 0)"), "its start, marked");
        /* clipped to the box: a helix twice as long leaves it at z = 7 */
        const long = scene([{ label: "C", at: "(2cos(t), 2sin(t), t), 0 <= t <= 4pi" }],
                           { x: [-2.5, 2.5], y: [-2.5, 2.5], z: [0, 7] });
        this.Check(long.scene.paths[0].runs[0].every((q) => q[2] <= 7 + 1e-9), "inside the box");
        /* a circle comes back to its start */
        const ring = scene([{ label: "K", at: "(2cos(t), 2sin(t), 1), 0 <= t <= 2pi" }],
                           { x: [-2.5, 2.5], y: [-2.5, 2.5], z: [0, 7] });
        this.Check(ring.scene.paths[0].closed, "closed");
        /* TP8-12: from (1, 1, 0) to (−1, 1, −2), t running down */
        const back = scene([{ label: "C", at: "(t, t^2, t - t^4), 1 >= t >= -1" }],
                           { x: [-1.5, 1.5], y: [0, 2], z: [-3, 1.5] });
        const run = back.scene.paths[0].runs[0];
        this.Check(this.near(run[0][0], 1) && this.near(run[0][2], 0) &&
                   this.near(run[run.length - 1][0], -1) && this.near(run[run.length - 1][2], -2),
                   "from (1, 1, 0) to (−1, 1, −2)");
        this.Check(back.scene.points.some((q) => q.label === "C(1) = (1, 1, 0)"), "C(1)");
        const plot = new Plot3D(back.scene, back, {});
        Drawing.ToPng(800, 480, (p, w, h) => plot.draw(p, w, h));
        const row = plot.keyRows().find((r) => r.name.indexOf("X(t)") >= 0);
        this.Eq(row.note, "t from 1 down to -1");
        /* what is not a curve says so; a curve written as a surface too */
        this.Check(scene([{ label: "C", x: "t", y: "t", z: "t" }], { x: [-1, 1], y: [-1, 1], z: [-1, 1] })
                       .error.indexOf("t from one value to another") >= 0, "no range");
        /* a line pasted as a surface that is a curve is told where it goes */
        let wrong = "";
        try {
            Scene3D.surfacePieces("X = (t, t, t), 0 <= t <= 1");
        } catch (error) {
            wrong = error.message;
        }
        this.Check(wrong.indexOf("Points and curves") >= 0, wrong);
        /* kept by the document, an empty one dropped */
        const kept = Document.plot3dValue({ type: "plot3d", surfaces: [{ equation: "z = 0" }],
                                            paths: [{ label: "C", x: "t", y: "0", z: "0", t: ["0", "1"] },
                                                    { label: "D", x: " " }] });
        this.Eq(kept.paths.length, 1);
        this.Eq(Document.plot3dValue({ type: "plot3d", surfaces: [] }).paths, undefined);
    }

    /* A surface's normals drawn as arrows, as the guides ask ("show the
     * orientation chosen for the normal"): X_u × X_v for a parametric
     * surface, ∇(left side − right side) for an equation, −n turned. */
    testPlot3DNormals() {
        const scene = (surfaces, range) => {
            const d = this.doc();
            const r = this.plot3d(surfaces, { range: range, curves: [] });
            d.regions.push(r);
            this.engine.evaluateDocument(d);
            this.Eq(r.error, "");
            return r;
        };
        /* The final's P2: X = (u, u², v) gives (2u, −1, 0), whose second
         * component is negative, as the exercise asks. */
        const p2 = scene([{ equation: "X = (u, u^2, v), -3 <= u <= 3, 0 <= v <= 9 - u^2", normal: "n" }],
                         { x: [-3, 3], y: [0, 9], z: [0, 9] });
        const arrows = p2.scene.surfaces[0].normals;
        this.Check(arrows.length >= 6, arrows.length + " arrows");
        for (const a of arrows) {
            const u = a.at[0], len = Math.hypot(2 * u, 1);
            this.Check(this.near(a.n[0], 2 * u / len, 1e-6) && this.near(a.n[1], -1 / len, 1e-6) &&
                       this.near(a.n[2], 0, 1e-9), "(2u, −1, 0) at u = " + u + ": " + a.n.join(", "));
        }
        const turned = scene([{ equation: "X = (u, u^2, v), -3 <= u <= 3, 0 <= v <= 9 - u^2", normal: "-n" }],
                             { x: [-3, 3], y: [0, 9], z: [0, 9] });
        this.Check(turned.scene.surfaces[0].normals.every((a) => a.n[1] > 0), "−n");
        /* A sphere's points out, nine of them; a plane z = 1 turned, down. */
        const ball = scene([{ equation: "x^2 + y^2 + z^2 = 4", normal: "n" }, { equation: "z = 1", normal: "-n" }],
                           { x: [-2.5, 2.5], y: [-2.5, 2.5], z: [-2.5, 2.5] });
        const out = ball.scene.surfaces[0].normals;
        this.Eq(out.length, 9);
        for (const a of out)
            this.Check(this.near(a.n[0] * a.at[0] + a.n[1] * a.at[1] + a.n[2] * a.at[2], 2, 1e-3),
                       "outward: " + a.at.join(", "));
        this.Check(ball.scene.surfaces[1].normals.every((a) => a.n[2] === -1), "z = 1, down");
        const plot = new Plot3D(ball.scene, ball, {});
        Drawing.ToPng(800, 480, (p, w, h) => plot.draw(p, w, h));
        this.Eq(plot.keyRows().filter((r) => r.swatch === "arrow").map((r) => r.note).join(" | "),
                "∇(left side − right side) | −∇(left side − right side)");
        /* Only "n" and "-n" are kept. */
        const kept = Document.plot3dValue({ type: "plot3d", surfaces: [{ equation: "z = x", normal: "-n" },
                                                                      { equation: "z = y", normal: "up" }] });
        this.Eq(kept.surfaces[0].normal + " " + kept.surfaces[1].normal, "-n undefined");
    }

    /* A polyline is simplified in screen space before it is stroked: a
     * straight run costs two points, a bend keeps the point that makes it. */
    testPlot3DSimplifiedCurves() {
        const line = [];
        for (let i = 0; i <= 100; i++)
            line.push({ x: i * 8, y: 50 });
        this.Eq(Plot3D.simplify(line, 0.5).length, 2);
        const bend = [{ x: 0, y: 0 }, { x: 50, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 50 }];
        this.Eq(Plot3D.simplify(bend, 0.5).length, 3);
        const bump = [{ x: 0, y: 0 }, { x: 50, y: 20 }, { x: 100, y: 0 }];
        this.Eq(Plot3D.simplify(bump, 0.5).length, 3);
        const flat = [{ x: 0, y: 0 }, { x: 50, y: 0.2 }, { x: 100, y: 0 }];
        this.Eq(Plot3D.simplify(flat, 0.5).length, 2);
        this.Check(Math.abs(Plot3D.segmentDistance({ x: 50, y: 3 }, { x: 0, y: 0 },
                                                   { x: 100, y: 0 }) - 3) < 1e-12,
                   "distance to a segment");
        /* a circle of 400 points keeps its shape with far fewer */
        const circle = [];
        for (let i = 0; i <= 400; i++)
            circle.push({ x: 300 * Math.cos(2 * Math.PI * i / 400), y: 300 * Math.sin(2 * Math.PI * i / 400) });
        const kept = Plot3D.simplify(circle, 0.5);
        this.Check(kept.length > 24 && kept.length < 200, kept.length + " of 401 points");
    }

    /* The side of a surface the viewer sees is lit by its own normal:
     * turned towards the viewer, and dark where it faces away from the
     * light, not lit by the cosine's absolute value. */
    testPlot3DTwoSidedLight() {
        const light = [0, 0, 1];
        this.Eq(Plot3D.lit([0, 0, 1], 1, light), 32);
        this.Eq(Plot3D.lit([0, 0, -1], -1, light), 32, "a normal seen from behind is turned");
        this.Eq(Plot3D.lit([0, 0, -1], 1, light), 0, "facing the viewer, away from the light");
        this.Eq(Plot3D.lit([0, 0, 2], 1, light, 2), 32, "an unnormalised normal and its length");
        this.Eq(Plot3D.lit([0.6, 0, 0.8], 1, light), 26);
    }

    /* A polygon is cut where another surface crosses it, so the painter's
     * order, by a polygon's centre, sorts each side of a crossing apart. */
    testPlot3DCrossCut() {
        const square = [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]];
        const area = (poly) => {
            let a = 0;
            for (let i = 0; i < poly.length; i++) {
                const p = poly[i], q = poly[(i + 1) % poly.length];
                a += p[0] * q[1] - q[0] * p[1];
            }
            return Math.abs(a) / 2;
        };
        const one = Plot3D.crossCut(square, [(x) => x - 0.25]);
        this.Eq(one.map((piece) => piece.key).join(" "), "+ -");
        this.Check(this.near(area(one[0].poly), 0.75, 1e-12) && this.near(area(one[1].poly), 0.25, 1e-12),
                   "the pieces cover the square");
        for (const piece of one)
            this.Check(piece.poly.every((q) => q[0] >= 0.25 - 1e-12) ||
                       piece.poly.every((q) => q[0] <= 0.25 + 1e-12), "each on one side");
        const four = Plot3D.crossCut(square, [(x) => x - 0.5, (x, y) => y - 0.5]);
        this.Eq(four.map((piece) => piece.key).sort().join(" "), "++ +- -+ --");
        const whole = Plot3D.crossCut(square, [(x) => x + 5]);
        this.Check(whole.length === 1 && whole[0].poly === square && whole[0].key === "+", "not crossed");
        this.Eq(Plot3D.crossCut(square, [() => NaN])[0].key, "?");
        const stretches = Plot3D.crossCutSegment([0, 0, 0], [1, 0, 0], [(x) => x - 0.75]);
        this.Eq(stretches.map((s) => s.key + s.b[0]).join(" "), "-0.75 +1");

        /* Two planes: every drawn polygon of one lies on one side of the
         * other, and some were cut. */
        const document = this.doc();
        document.regions.push(this.plot3d(
            [{ equation: "z = x + 3" }, { equation: "z = 3 - y" }]));
        this.engine.evaluateDocument(document);
        const region = document.regions[0];
        this.Eq(region.error, "");
        const surfaces = region.scene.surfaces;
        this.Check(typeof surfaces[0].G === "function" && typeof surfaces[1].G === "function",
                   "both planes keep their G");
        const plot = new Plot3D(region.scene, region, {});
        Drawing.ToPng(800, 480, (p, w, h) => plot.draw(p, w, h));
        const seen = new Set();
        let straddle = 0, cut = 0;
        for (const bin of plot.cover.values())
            for (const q of bin) {
                if (seen.has(q))
                    continue;
                seen.add(q);
                if (q.poly.length !== 4)
                    cut++;
                for (const s of surfaces) {
                    const g = q.poly.map((v) => s.G(v[0], v[1], v[2]));
                    if (g.some((v) => v > 1e-9) && g.some((v) => v < -1e-9))
                        straddle++;
                }
            }
        this.Check(seen.size > 4000, seen.size + " polygons");
        this.Eq(straddle, 0);
        this.Check(cut > 20, cut + " polygons cut");
    }

    /* A function the paper defines compiles, written out with its
     * arguments, and so does a special function: this surface (numerically
     * x^2 + y^2) is a closure, and its curve is a level curve, lifted. */
    testPlot3DSpecialPath() {
        const document = this.doc();
        this.math(document, "bowl(u, v) := u^2 + v^2");
        document.regions.push(this.plot3d(
            [{ equation: "z = (x^2 + y^2) * cos(Si(x/1e9))" }, { equation: "z = 1" }]));
        this.engine.evaluateDocument(document);
        const plot = document.regions[1];
        this.Eq(plot.error, "");
        this.Check(Compiled.of(plot.scene.surfaces[0].pieces[0]) !== null, "Si compiles");
        this.Eq(Compiled.of("bowl(x, y)")(1, 2), 5);
        this.Check(plot.scene.curve.closed && plot.scene.curves.length === 1,
                   plot.scene.curves.length + " pieces");
        this.Check(plot.scene.notes.map((n) => n.label).indexOf("r = 1") >= 0,
                   plot.scene.notes.map((n) => n.label).join(" | "));
    }

    /* The persisted shape: empty surfaces go and the curve follows the ones
     * left, unknown values fall back, the view travels beside the region. */
    testPlot3DDocument() {
        const plot = Document.plot3dValue({
            type: "plot3d", title: "Two surfaces",
            surfaces: [{ equation: "" }, { equation: "z = x", color: "#ff0000", domain: "disc" },
                       { equation: "z = -x", color: "red" }],
            curves: [{ of: [1, 2], name: "", orientation: "sideways", marks: ["start", "middle"] }],
            range: { x: [3, -3], y: [-1, 1], z: [0, 2] },
            panels: [{ kind: "elsewhere" }],
            references: { planes: "half" }
        });
        this.Eq(plot.surfaces.length, 2);
        this.Eq(plot.surfaces[0].color, "#ff0000");
        this.Eq(plot.surfaces[0].domain, "disc");
        this.Eq(plot.surfaces[1].color, undefined);
        this.Eq(plot.curves[0].of.join(","), "0,1");
        this.Eq(plot.curves[0].name, "C");
        this.Eq(plot.curves[0].orientation, "ccw");
        this.Eq(plot.range.x.join(","), "-3,3");
        this.Eq(plot.range.y.join(","), "-1,1");
        this.Eq(plot.panels.length, 0, "an unknown panel is dropped");
        this.Eq(plot.references.planes, "full");
        this.Eq(plot.curves[0].marks.join(","), "start");
        this.Eq(Document.plot3dValue({ type: "plot3d", surfaces: [{ equation: "z = x" }, { equation: "z = 1" }],
                                       curves: [{ of: [0, 1] }] }).curves[0].marks.join(","),
                "start,end,center,zmax,zmin", "a curve marks all it can by default");

        const document = this.doc();
        plot.page = 1; plot.x = 48; plot.y = 100; plot.width = 480; plot.height = 290;
        plot.view = { rotation: [60, 400] };
        document.regions.push(plot);
        const parsed = Document.parse(document.toJSON());
        const back = parsed.regions[0];
        this.Eq(back.type, "plot3d");
        this.Eq(back.title, "Two surfaces");
        this.Eq(back.surfaces[1].equation, "z = -x");
        this.Eq(back.view.rotation.join(","), "60,40");
        this.Eq(back.height, 290);
        this.Eq(Document.regionKey(back), Document.regionKey(plot));
        back.view = { rotation: [10, 20] };
        this.Eq(Document.regionKey(back), Document.regionKey(plot));
        this.Check(Document.regionKey(back).indexOf("rotation") < 0,
                   "the view is not part of the cache key");

        const copy = Document.regionFromPayload(Document.regionPayload(back));
        this.Eq(copy.view.rotation.join(","), "10,20");
        this.Eq(copy.surfaces.length, 2);
        this.Check(copy.scene === undefined, "a copy carries no scene");
    }

    /* The figure is drawn on a bitmap, into a PDF page, and described in the
     * exports that do not draw it. */
    testPlot3DOutputs() {
        const document = this.doc();
        const plot = Document.plot3dExample();
        plot.page = 1; plot.x = 48; plot.y = 100; plot.width = 480; plot.height = 290;
        document.regions.push(plot);
        this.engine.evaluateDocument(document);
        this.Eq(plot.error, "");

        const png = Path.Join(Application.CacheDirectory, "math-plot3d-test.png");
        Drawing.Save(png, 800, 480, (p, w, h) => Plot3D.drawRegion(p, w, h, plot));
        this.Check(File.Info(png).Size > 20000, "the figure has drawn something");
        File.Delete(png);
        const draft = Path.Join(Application.CacheDirectory, "math-plot3d-draft.png");
        Drawing.Save(draft, 400, 240, (p, w, h) =>
            Plot3D.drawRegion(p, w, h, plot, { draft: true }));
        this.Check(File.Info(draft).Size > 0, "the draft draws");
        File.Delete(draft);

        const pdf = Path.Join(Application.CacheDirectory, "math-plot3d-test.pdf");
        const pages = Pdf.write(pdf, document, this.engine);
        this.Eq(pages, 1);
        this.Check(File.Info(pdf).Size > 10000, "the PDF has the figure");
        File.Delete(pdf);

        const latex = Latex.document(document);
        this.Check(latex.indexOf("3D plot") >= 0 &&
                   latex.indexOf("z = sqrt(x\\textasciicircum{}2") >= 0, latex);
        const html = Mathml.document(document);
        this.Check(html.indexOf("C = S1 ∩ S2") >= 0, "the page describes the curve");

        /* No scene yet: a box that says so, not an exception. */
        const empty = Document.plot3dExample();
        const blank = Path.Join(Application.CacheDirectory, "math-plot3d-blank.png");
        Drawing.Save(blank, 200, 120, (p, w, h) => Plot3D.drawRegion(p, w, h, empty));
        this.Check(File.Info(blank).Size > 0, "an uncalculated plot draws a box");
        File.Delete(blank);
    }

    testPlotSamples() {
        const values = Plot.sample(this.engine, "sin(x)", 0, Math.PI, 5);
        this.Eq(values.length, 5);
        this.Check(Math.abs(values[0]) < 1e-9, "" + values[0]);
        this.Check(Math.abs(values[2] - 1) < 1e-9, "" + values[2]);
        this.Check(values[4] !== null && Math.abs(values[4]) < 1e-6, "" + values[4]);
    }

    testPlotRangeValidation() {
        this.Eq(Plot.rangeError(0, 1), "", "a valid range has no problem");
        this.Eq(Plot.rangeError(1, 0), "",
                "a backwards range is still drawn");
        this.Eq(Plot.rangeError(0, 0), "the plot range needs a width");
        this.Eq(Plot.rangeError(NaN, 1), "the plot needs a numeric range");
        this.Eq(Plot.rangeError(0, Infinity),
                "the plot needs a numeric range");

        /* A bad range draws its sentence where the curve would be, not a
         * blank canvas. */
        const png = Path.Join(Application.CacheDirectory,
                              "math-plot-range.png");
        Drawing.Save(png, 200, 120, (p, w, h) =>
            Plot.draw(p, w, h, this.engine, this.curves("sin(x)"), NaN, 1, 20,
                      "x", "y", {}));
        this.Check(File.Info(png).Size > 0, "a bad range draws a message");
        File.Delete(png);

        /* A planar curve takes the same range check before the plane draws. */
        const planar = Path.Join(Application.CacheDirectory,
                                 "math-plot-planar-range.png");
        let drew = false;
        Drawing.Save(planar, 200, 120, (p, w, h) => {
            Plot.draw(p, w, h, this.engine,
                      [{ kind: "parametric", x: "cos(t)", y: "sin(t)", range: ["0", "6.28"] }],
                      NaN, 1, 20, "x", "y", {});
            drew = true;
        });
        this.Check(drew && File.Info(planar).Size > 0,
                   "a planar curve with a bad range draws a message");
        File.Delete(planar);
    }

    /* A repaint reuses a plot's samples and a formula's box; the next pass
     * forgets the samples, so a redefined function is drawn anew. */
    testDrawingRemembered() {
        const paper = (rhs) => Document.parse(JSON.stringify({
            format: "bintana-mathpaper/1",
            regions: [{ type: "math", source: "g(x) := " + rhs }] }));
        this.engine.evaluateDocument(paper("x^2"));
        const square = this.engine.sample("g(x)", 0, 2, 3);
        this.Check(square === this.engine.sample("g(x)", 0, 2, 3),
                   "the same pass answers the same samples");
        this.Check(Math.abs(square[2] - 4) < 1e-9, "" + square[2]);
        this.engine.evaluateDocument(paper("x^3"));
        const cube = this.engine.sample("g(x)", 0, 2, 3);
        this.Check(Math.abs(cube[2] - 8) < 1e-9, "" + cube[2]);

        const box = Pdf.mathLayout("a/b + 1", null);
        this.Check(box && box === Pdf.mathLayout("a/b + 1", null),
                   "a box measured without a painter is kept everywhere");
        Drawing.ToPng(20, 20, (p) => {
            Pdf.sheetPixels = 2;
            try {
                const drawn = Pdf.mathLayout("a/b + 1", null, p);
                this.Check(drawn && drawn === Pdf.mathLayout("a/b + 1", null, p),
                           "the sheet keeps a painter's box");
            } finally {
                Pdf.sheetPixels = 0;
            }
            this.Check(Pdf.mathLayout("a/b + 1", null, p) !==
                       Pdf.mathLayout("a/b + 1", null, p),
                       "a PDF draws with a box laid out afresh");
        });
    }

    /* A paper evaluated the worker's way -- the message through JSON, the
     * pass with no reset and no scenes, the answer applied, the scenes built
     * after -- is the paper the window's pass leaves, region by region; and
     * the caches that come back make the next worker pass reuse them. */
    /* A scene built in a worker (`SceneTask`) has no pass of the paper: it
     * is sent the value of every name the plot writes and the paper's
     * functions, and builds what the window would; a name it was not sent
     * leaves the scene to the window. */
    /* A definite integral GiAC has no closed form for is the quadrature's
     * (NumericQuadrature), every digit right; a definition of one has the
     * value, and a pole inside is the region's error, which says where. */
    testQuadrature() {
        const document = this.doc();
        for (const source of ["integrate(x*tan(x), 0, 1, x) =",
                              "integrate(x*tan(x), 1, 0, x) =",
                              "a := integrate(e^(-x^2)*cos(x^3), 0, 2, x)",
                              "2a =",
                              "integrate(x*tan(x), 0, 2, x) =",
                              "integrate(x^2, 0, 3, x) ="])
            this.math(document, source);
        this.engine.evaluateDocument(document);
        const r = document.regions;
        this.Eq(r[0].result, "0.4280883014");
        this.Eq(r[0].approximate, true);
        this.Eq(r[1].result, "−0.4280883014");
        this.Eq(r[2].result, "0.6954087645");
        this.Eq(r[3].result, "1.390817529");
        this.Check(r[4].error.indexOf("not bounded near x = 1.5708") >= 0, r[4].error);
        this.Eq(r[5].result, "9", "a closed form is still GiAC's");
        /* the Taylor series on intervals, directly: ∫_0^1 e^x is e − 1 */
        const v = Numeric.evaluate(MathAst.parse("integrate(e^x, 0, 1, x)"),
                                   { digits: 20, quadrature: true });
        this.Eq(v.text, "1.7182818284590452354");
        this.Check(Numeric.evaluate(MathAst.parse("integrate(sin(x)*cos(x)^2, 0, pi, x)"),
                                    { digits: 15, quadrature: true }).text.indexOf("0.666666666666667") === 0,
                   "sin cos²: 2/3");
    }

    testSceneWorker() {
        const document = this.doc();
        this.math(document, "a := 2");
        this.math(document, "bowl(u, v) := u^2 + v^2");
        document.regions.push(this.plot3d([{ equation: "z = a*bowl(x, y)/4" },
                                           { equation: "z = 1" }]));
        this.engine.evaluateDocument(document);
        const region = document.regions[2];
        this.Eq(region.error, "");
        const crossed = (value) => JSON.parse(JSON.stringify(value));
        const request = crossed(Engine.sceneRequest(region));
        this.Check(request.constants.some((c) => c[0] === "a" && c[1] === 2),
                   JSON.stringify(request.constants));
        const engine = Engine.paperEngine;
        Engine.paperEngine = null;
        try {
            const answer = crossed(Engine.workScene(request));
            this.Eq(answer.error, "");
            this.Eq(JSON.stringify(answer.scene), JSON.stringify(crossed(region.scene.toData())));
            request.constants = request.constants.filter((c) => c[0] !== "a");
            this.Eq(Engine.workScene(request).unavailable, true, "a name not sent");
        } finally {
            Engine.paperEngine = engine;
        }
    }

    testWorkerPass() {
        const path = Path.Join(Application.Directory, "..", "examples",
                               "guide-examples.mpaper");
        const text = File.Load(path);
        const fields = (document) => JSON.stringify(document.regions.map((r) => {
            const out = { type: r.type };
            for (const name of Engine.workerFields(r.type))
                out[name] = r[name];
            if (r.type === "plot3d")
                out.scene = !!r.scene;
            return out;
        }));

        const window = Document.parse(text);
        new Engine().evaluateDocument(window);

        const worked = Document.parse(text);
        const engine = new Engine();
        const crossed = (value) => JSON.parse(JSON.stringify(value));
        const answer = crossed(Engine.workPass(crossed(Engine.passMessage(worked))));
        this.Check(answer.evaluated > 0, "the worker evaluated " + answer.evaluated);
        Engine.applyPass(worked, answer);
        engine.buildScenes(worked);
        this.Eq(fields(worked), fields(window));
        this.Check(worked.regions.some((r) => r.type === "plot3d" && r.scene),
                   "the scenes are built in the window");
        this.Eq(engine.sceneWork(worked).length, 0,
                "a scene built once is reused, not queued again");

        const again = crossed(Engine.workPass(crossed(Engine.passMessage(worked))));
        this.Check(again.reused > 0 && again.evaluated < answer.evaluated,
                   "the caches crossed: " + again.evaluated + " evaluated, " +
                   again.reused + " reused");

        this.Eq(JSON.stringify(Engine.plainIn(crossed(Engine.plainOut(
                    { a: [1, NaN, undefined, -Infinity], b: undefined })))),
                JSON.stringify({ a: [1, null, null, null] }));
        const back = Engine.plainIn(crossed(Engine.plainOut([NaN, Infinity])));
        this.Check(Number.isNaN(back[0]) && back[1] === Infinity,
                   "a number that is not finite crosses as itself");
    }

    /* Watched expressions: names, expressions with units, matrices and
     * functions evaluate against the pass's definitions; one bad row is its
     * own error and neither the counters nor the paper changes.  The same
     * list evaluates in the worker's pass. */
    testWatchValues() {
        const document = this.doc();
        for (const source of [
            "mass := 2 kg", "accel := 3 m/s^2", "force := mass*accel",
            "M := [1, 2; 3, 4]", "f(t) := 2*t"
        ])
            this.math(document, source);
        this.engine.evaluateDocument(document);
        const numeric = Engine.numericRegions;
        const symbolic = Engine.symbolicRegions;
        const values = this.engine.watchValues([
            "force", "mass*accel", "det(M)", "f(3)", "mass + 1 s", "1/0", ""
        ]);
        this.Eq(values.length, 7);
        this.Eq(values[0].text, "6 N");
        this.Eq(values[0].error, "");
        this.Eq(values[1].text, "6 N");
        this.Eq(values[2].text, "−2");
        this.Eq(values[3].text, "6");
        this.Check(values[4].error.indexOf("units") >= 0, values[4].error);
        this.Check(values[5].error.length > 0, JSON.stringify(values[5]));
        this.Check(values[6].error.indexOf("watch needs") >= 0, values[6].error);
        this.Eq(Engine.numericRegions, numeric, "a watch is not a region");
        this.Eq(Engine.symbolicRegions, symbolic, "a watch is not a region");
        this.Eq(values[0].approximate, false);

        const crossed = (value) => JSON.parse(JSON.stringify(value));
        const answer = crossed(Engine.workPass(crossed(
            Engine.passMessage(document, ["force", "f(3)", "unknownThing"]))));
        this.Eq(answer.watches.length, 3);
        this.Eq(answer.watches[0].text, "6 N");
        this.Eq(answer.watches[1].text, "6");
        this.Check(answer.watches[2].error.length > 0, answer.watches[2].error);
    }

    /* A worker traces a plane plot as the window does, from the request
     * alone (the paper's functions as source, its constants resolved), and
     * hands back one that needs Qalculate's samples. */
    testPlaneWorker() {
        this.engine.evaluateDocument(Document.parse(JSON.stringify({
            format: "bintana-mathpaper/1",
            regions: [{ type: "math", source: "a := 2" },
                      { type: "math", source: "g(x, y) := x^2 + a*y^2" }] })));
        const lines = this.curves(["g(x, y) = 4", "x^2 + y^2 <= a"]);
        const options = { equal: true };
        const local = Plane.layout(600, 300, this.engine, lines, -3, 3,
                                   "x", "y", options);
        const request = JSON.parse(JSON.stringify(
            Plane.request(600, 300, lines, -3, 3, "x", "y", options)));
        const functions = Compiled.functions;
        try {
            const answer = Plane.work(request);
            this.Check(!!answer.layout, JSON.stringify(answer).slice(0, 80));
            this.Eq(JSON.stringify(answer.layout), JSON.stringify(local));
            this.Check(local.geometry[0].lines.length > 0, "the ellipse is traced");
            this.Eq(local.errors.length, 0);

            const sampled = Plane.work(JSON.parse(JSON.stringify(
                Plane.request(600, 300, this.curves(["x^2 + y^2 = 1", "x = Ei(y)"]),
                              -3, 3, "x", "y", {}))));
            this.Check(!!sampled.layout, "a graph the closures sample is traced in the worker");
        } finally {
            Compiled.functions = functions;
            Compiled.constants = null;
            Compiled.unresolved = false;
        }
    }

    testPlotNegativeValues() {
        const values = Plot.sample(this.engine, "sin(x)", 0, 6.283185307, 9);
        this.Check(values[6] !== null, "the trough is a number");
        this.Check(Math.abs(values[6] + 1) < 1e-6, "" + values[6]);
    }

    testPlotRange() {
        const values = Plot.sample(this.engine, "x^2", -2, 2, 3);
        this.Eq(values.length, 3);
        this.Check(Math.abs(values[0] - 4) < 1e-9, "" + values[0]);
        this.Check(Math.abs(values[1]) < 1e-9, "" + values[1]);
        this.Check(Math.abs(values[2] - 4) < 1e-9, "" + values[2]);

        const series = [[0, 1, 2]];
        const fitted = Plot.yRange(series, {}, 0, 2, 100, 100);
        this.Eq(fitted.lo, 0);
        this.Eq(fitted.hi, 2);
        /* an automatic range ends on round values, and the grid marks them */
        const sine = Plot.yRange([[-0.99998, 0.3, 0.99998]], {}, 0, 6.28, 400, 180);
        this.Eq(sine.lo, -1);
        this.Eq(sine.hi, 1);
        this.Eq(Plot.ticks(-1, 1, 4), [-1, -0.5, 0, 0.5, 1]);
        this.Eq(Plot.ticks(0, 6.283185307, 6), [0, 1, 2, 3, 4, 5, 6]);
        this.Eq(Plot.ticks(0.1, 0.3, 2), [0.1, 0.2, 0.3]);
        const fixed = Plot.yRange(series, { ymin: -5, ymax: 5 }, 0, 2, 100, 100);
        this.Eq(fixed.lo, -5);
        this.Eq(fixed.hi, 5);
        const equal = Plot.yRange(series, { ymin: -5, ymax: 5, equal: true },
                                  0, 40, 200, 100);
        this.Check(Math.abs(equal.lo + 10) < 1e-9, "" + equal.lo);
        this.Check(Math.abs(equal.hi - 10) < 1e-9, "" + equal.hi);
        const narrow = Plot.yRange(series, { ymin: -5, ymax: 5, equal: true },
                                   0, 2, 200, 100);
        this.Eq(narrow.lo, -5);
        this.Eq(narrow.hi, 5);
    }

    testPlotFormat() {
        const values = Plot.sample(this.engine, "t^2", 0, 2, 3, "t");
        this.Eq(values.length, 3);
        this.Check(Math.abs(values[0]) < 1e-9, "" + values[0]);
        this.Check(Math.abs(values[2] - 4) < 1e-9, "" + values[2]);

        const document = this.doc();
        document.regions.push({
            type: "plot", xname: "t",
            curves: [{ kind: "function", f: "t^2", name: "Squared", style: "dashed", width: 3,
                       color: "#c64600" },
                     { kind: "function", f: "t", color: "red", style: "wavy", width: 9 }],
            xmin: 0, xmax: 2, xlabel: "", ylabel: "",
            ymin: -1, ymax: 5, equal: true,
            legend: "bottom-right"
        });
        const parsed = Document.parse(document.toJSON());
        const plot = parsed.regions[0];
        this.Eq(plot.xname, "t");
        this.Eq(plot.ymin, -1);
        this.Eq(plot.ymax, 5);
        this.Eq(plot.equal, true);
        this.Eq(JSON.stringify(plot.curves),
                JSON.stringify([{ kind: "function", f: "t^2", name: "Squared", style: "dashed",
                                  width: 3, color: "#c64600" },
                                { kind: "function", f: "t" }]),
                "a look that is not one is dropped");
        const look = Plot.regionOptions(plot).lines[0];
        this.Check(look.color === "#c64600" && look.width === 3 && look.dash.length > 0,
                   JSON.stringify(look));
        this.Eq(plot.legend, "bottom-right");
        const description = Plot.description(plot).join("\n");
        this.Check(description.indexOf("y over [-1, 5]") >= 0 &&
                   description.indexOf("equal units on both axes") >= 0 &&
                   description.indexOf("labels: Squared") >= 0 &&
                   description.indexOf("curve 1: #c64600 dashed 3 pt") >= 0 &&
                   description.indexOf("legend: bottom-right") >= 0,
                   description);
        this.Check(Latex.region(plot).indexOf("y over [-1, 5]") >= 0 &&
                   Latex.region(plot).indexOf("labels: Squared") >= 0,
                   Latex.region(plot));
        this.Check(Mathml.region(plot).indexOf("y over [-1, 5]") >= 0 &&
                   Mathml.region(plot).indexOf("curve 1: #c64600") >= 0,
                   Mathml.region(plot));

        const png = Path.Join(Application.CacheDirectory,
                              "math-plot-format-test.png");
        Drawing.Save(png, 320, 180, (p, width, height) => {
            Plot.draw(p, width, height, this.engine, plot.curves, 0, 2, 80,
                      "t", "t^2", Plot.regionOptions(plot));
        });
        this.Check(File.Info(png).Size > 0, "the styled plot drew a PNG");
        File.Delete(png);

        const pdf = Path.Join(Application.CacheDirectory,
                              "math-plot-format-test.pdf");
        this.Check(Pdf.write(pdf, parsed, this.engine) >= 1,
                   "the styled plot writes a PDF");
        this.Check(File.Info(pdf).Size > 0, "the styled plot PDF was written");
        File.Delete(pdf);

        const print = Path.Join(Application.CacheDirectory,
                                "math-print-page-test.pdf");
        Drawing.SavePdf(print, 400, 600, 1, (p, page) => {
            Pdf.drawPage(p, parsed, page, 400, 600, this.engine);
        });
        this.Check(File.Info(print).Size > 0,
                   "a page drawn at the printer size was written");
        File.Delete(print);
    }

    /* Logarithmic axes: positive bounds and data, powers-of-ten marks,
     * sampling in log x, both renderers, exports and the worker's key. */
    testPlotLogAxes() {
        this.Eq(Plot.scaleError({}, 0, 1), "", "linear axes have no scale error");
        this.Eq(Plot.scaleError({ xlog: true }, 0, 10),
                "a log x axis needs positive bounds");
        this.Eq(Plot.scaleError({ ylog: true, ymin: -1, ymax: 10 }, 1, 10),
                "a log y axis needs positive bounds");
        this.Check(Plot.scaleError({ xlog: true, equal: true }, 1, 10)
                   .indexOf("equal units cannot be combined") === 0,
                   "equal units and a log axis");
        this.Eq(Plot.scaleError({ xlog: true, xauto: true }, 0, 1), "",
                "an automatic range resolves the x bounds later");
        this.Eq(Plot.logTicks(1, 1000, 5).join(","), "1,10,100,1000");
        this.Eq(Plot.logTicks(0.1, 0.5, 5).join(","), "0.1,0.2,0.5");
        this.Eq(Plot.logTicks(1, 10, 4).join(","), "1,2,5,10");

        const samples = Plot.sample(this.engine, "x", 1, 1000, 4, "x", true);
        this.Check(samples.length === 4 && Math.abs(samples[1] - 10) < 1e-9 &&
                   Math.abs(samples[2] - 100) < 1e-9,
                   "log x samples evenly by decades: " + samples.join(", "));
        const range = Plot.yRange([[0.2, 5, 50, -3, 0]], { ylog: true },
                                  1, 1000, 400, 200);
        this.Eq(range.lo, 0.1);
        this.Eq(range.hi, 100);
        const dead = Plot.yRange([[0, -2]], { ylog: true }, 1, 10, 400, 200);
        this.Check(dead.lo === Infinity, "no positive values, no log y range");
        this.Eq(Plot.logEmpty(), "a log y axis needs positive values");
        const zoom = Plot.zoomRange(1, 1000, 10, 0.5, true);
        this.Check(Math.abs(zoom.xmin - Math.pow(10, 0.5)) < 1e-9 &&
                   Math.abs(zoom.xmax - 100) < 1e-9,
                   "zoom is multiplicative in log space: " + JSON.stringify(zoom));
        const pan = Plot.panRange(1, 1000, 0.5, true);
        this.Check(Math.abs(pan.xmin - Math.pow(10, 0.5)) < 1e-9 &&
                   Math.abs(pan.xmax - Math.pow(10, 3.5)) < 1e-6,
                   "pan is additive in log space: " + JSON.stringify(pan));

        const document = this.doc();
        document.regions.push({
            type: "plot", xlog: true, ylog: true,
            curves: [{ kind: "function", f: "x" }],
            xmin: 1, xmax: 1000, ymin: 1, ymax: 1000,
            page: 1, x: 48, y: 100, width: 360, height: 220
        });
        this.engine.evaluateDocument(document);
        const plot = document.regions[0];
        this.Check(plot.xlog === true && plot.ylog === true, "the plot keeps both flags");
        const parsed = Document.parse(document.toJSON()).regions[0];
        this.Check(parsed.xlog === true && parsed.ylog === true,
                   "the flags survive the round trip");
        const description = Plot.description(plot).join("\n");
        this.Check(description.indexOf("x axis logarithmic") >= 0 &&
                   description.indexOf("y axis logarithmic") >= 0, description);
        this.Check(Latex.region(plot).indexOf("x axis logarithmic") >= 0 &&
                   Mathml.region(plot).indexOf("y axis logarithmic") >= 0,
                   "the exports describe the logarithmic axes");

        /* Both renderers draw: the sampled functions and a plane curve. */
        const png = Path.Join(Application.CacheDirectory, "math-plot-log.png");
        Drawing.Save(png, 360, 220, (p, w, h) =>
            Plot.draw(p, w, h, this.engine, plot.curves, plot.xmin, plot.xmax,
                      100, "x", "y", Plot.regionOptions(plot)));
        this.Check(File.Info(png).Size > 0, "the log plot draws a PNG");
        File.Delete(png);
        const planePng = Path.Join(Application.CacheDirectory, "math-plot-log-plane.png");
        const plane = [{ kind: "implicit", equation: "x*y = 100" }];
        Drawing.Save(planePng, 360, 220, (p, w, h) =>
            Plot.draw(p, w, h, this.engine, plane, 1, 1000, "x", "y",
                      { xlog: true, ylog: true, ymin: 0.1, ymax: 1000 }));
        this.Check(File.Info(planePng).Size > 0, "the log plane draws a PNG");
        File.Delete(planePng);

        /* A field is refused on log axes with its reason, not drawn wrong. */
        const lines = this.curves(["field (-y, x) through (1, 0)"]);
        const layout = Plane.layout(360, 220, this.engine, lines, 1, 10, "x", "y",
                                    { xlog: true, ylog: true, ymin: 1, ymax: 10 });
        this.Check(layout.errors.some((e) => e.indexOf("field needs linear axes") >= 0),
                   JSON.stringify(layout.errors));
        /* The worker layout carries the flags in its request and key. */
        const key = Plane.layoutKey(360, 220, this.engine, plot.curves, 1, 1000,
                                    "x", "y", Plot.regionOptions(plot));
        const plainKey = Plane.layoutKey(360, 220, this.engine, plot.curves, 1, 1000,
                                         "x", "y", {});
        this.Check(JSON.stringify(key) !== JSON.stringify(plainKey),
                   "the log flags are part of the plane key");
        const request = Plane.request(360, 220, plot.curves, 1, 1000, "x", "y",
                                      Plot.regionOptions(plot));
        this.Check(request.options.xlog === true && request.options.ylog === true,
                   JSON.stringify(request.options));

        const pdf = Path.Join(Application.CacheDirectory, "math-plot-log.pdf");
        this.Check(Pdf.write(pdf, document, this.engine) >= 1,
                   "the log plot writes a PDF");
        this.Check(File.Info(pdf).Size > 0, "the log plot PDF is not empty");
        File.Delete(pdf);
    }

    /* A 2D plot keeps its curves as pieces, each one line of the paper's
     * source: the splitter reads every kind of line into them, `Plane.item`
     * reads them back as the line would be read, and a range written
     * downwards runs from its first end. */
    testPlotPieces() {
        const lines = ["sin(x)", "y = x^2", "x = y^2 - 1", "(cos(t), sin(t)), 0 <= t <= 2pi",
                       "r = 1 + cos(θ), 0 <= θ <= pi", "x^2 + y^2 = 4",
                       "x^2 + y^2 = C, C = 1, 2", "x^2 + y^2 <= 4, 0 <= y <= 1",
                       "field (y, -x) through (1, 0), (0, 1)", "(x, y)", "points (x, w)",
                       "(t, t^2), 1 >= t >= -1"];
        const curves = Plot.split(lines.join("\n"));
        this.Eq(curves.map((c) => c.kind).join(" "),
                "function function function parametric polar implicit family region field points points parametric");
        this.Eq(curves[2].of, "y");
        this.Eq(curves[4].range.join(","), "0,pi");
        this.Eq(JSON.stringify(curves[6].values), JSON.stringify(["1", "2"]));
        this.Eq(curves[7].conditions.join(" | "), "x^2 + y^2 <= 4 | 0 <= y | y <= 1", "a chain is two rows");
        this.Eq(JSON.stringify(curves[8].through), JSON.stringify([["1", "0"], ["0", "1"]]));
        this.Eq(curves[10].joined, false);
        this.Eq(curves[11].range.join(","), "1,-1", "downwards, from its first end");
        /* read back as the lines are read */
        for (let i = 0; i < lines.length; i++) {
            const a = Plane.classify(lines[i]), b = Plane.item(Plot.curveValue(curves[i]));
            if (a.kind === "graph" && a.of === "x")
                this.Eq(b.kind, "explicit", lines[i]);
            else if (a.kind === "region")
                this.Eq(JSON.stringify(b.constraints), JSON.stringify(a.constraints), lines[i]);
            else
                this.Eq(JSON.stringify(b), JSON.stringify(a), lines[i]);
        }
        /* the region keeps what is a curve, its look only when it is one */
        const kept = Document.regionData({ type: "plot", curves: [
            { kind: "parametric", x: "", y: "" }, { kind: "region", conditions: ["", " "] },
            { kind: "field", p: "y", q: "-x", through: [["1", ""], ["", ""]] },
            { kind: "points", x: "a", y: "b", joined: true, style: "dotted", color: "#123456" }] }).curves;
        this.Eq(kept.length, 2, "an empty parametric and an empty region are dropped");
        this.Eq(JSON.stringify(kept[0].through), JSON.stringify([["1", ""]]));
        this.Eq(JSON.stringify(kept[1]),
                "{\"kind\":\"points\",\"x\":\"a\",\"y\":\"b\",\"style\":\"dotted\",\"color\":\"#123456\"}");
        this.Eq(Plot.curveText(kept[0]), "field (y, -x) through (1, )");
        this.Check(Plot.curveProblem(kept[0]).indexOf("through points") >= 0, Plot.curveProblem(kept[0]));
        this.Eq(Plot.formulas({ curves: [curves[3], curves[8]] }).join(" | "),
                "cos(t) | sin(t) | 0 | 2pi | y | -x | 1 | 0 | 0 | 1");
    }

    /* A table keeps its cells raw, every row as long as the widest, a look
     * only on the cells that have one.  With a name it is part of the paper:
     * each column of numbers a vector named by its heading, and the table a
     * matrix when every cell is a number; a column of words is only shown. */
    testTableNamed() {
        const t = Tabular.value({ type: "table", name: " datos ", header: true,
            rows: [["t", "x", "note"], ["0", "1,5", "start"],
                   ["1", { text: "2.5", bold: true, color: "red", align: "middle" }], "nope"],
            columns: [{ align: "right", width: 40 }, { width: 3 }] });
        this.Eq(t.name, "datos");
        this.Eq(t.rows.length, 3, "a row that is no list is dropped");
        this.Eq(t.rows[2].length, 3, "every row as long as the widest");
        this.Eq(JSON.stringify(t.rows[2][1]), "{\"text\":\"2.5\",\"bold\":true}",
                "a look keeps what is one");
        this.Eq(JSON.stringify(t.columns), "[{\"align\":\"right\",\"width\":40},{},{}]");
        this.Eq(Tabular.value({ name: "2x", rows: [] }).name, undefined, "no name that is no name");
        this.Eq(Tabular.definitions(t).map((d) => d.source).join(" | "), "t := [0; 1] | x := [1.5; 2.5]",
                "the columns of numbers; a column of words keeps the matrix away");
        const plain = Tabular.value({ name: "M", rows: [["1", "2"], ["3", "4"]] });
        this.Eq(Tabular.definitions(plain).map((d) => d.source).join(" | "), "M := [1, 2; 3, 4]");
        this.Eq(Tabular.definitions(Tabular.value({ rows: [["1"]] })).length, 0, "no name, nothing defined");
        /* the paper uses them */
        const document = this.doc();
        document.regions.push(Tabular.value({ type: "table", name: "lab", header: true,
            rows: [["s", "v"], ["0", "1"], ["1", "3"], ["2", "5"]] }));
        this.math(document, "mean(v) =");
        this.math(document, "lab[3, 2] =");
        this.math(document, "v := 7");
        this.engine.evaluateDocument(document);
        this.Eq(document.regions[1].result, "3", "the mean of the column v");
        this.Eq(document.regions[2].result, "5", "the table is a matrix");
        this.Check(Engine.redefinitions(document).some((r) => r.name === "v" && r.first.index === 0),
                   "a name the table already gives is a redefinition");
        /* the page draws a look and the editor finds the cells */
        const png = Path.Join(Application.CacheDirectory, "math-table-named.png");
        let layout = null;
        Drawing.Save(png, 300, 120, (p, w, h) => { layout = Tabular.draw(p, w, h, t, null, 1); });
        this.Check(File.Info(png).Size > 0, "drawn");
        this.Eq(layout.columns, 3);
        this.Eq(layout.widths[0], 40, "a column's own width");
        const at = Tabular.cellAt(layout, layout.lefts[1] + 2, layout.tops[2] + 2);
        this.Eq(JSON.stringify(at), "{\"row\":2,\"column\":1}");
    }

    /* A table edited on the sheet: typing writes over a cell and Enter or
     * Tab keeps it, Tab past the last cell adds a row, rows and columns go
     * in and out and move, a look goes on the selection and stays with its
     * cell, a spreadsheet's copy pastes into as many cells as it has, and
     * every change is one undo step. */
    testTableEdit() {
        const region = { type: "table", rows: [["a", "b"], ["1", "2"]] };
        const e = new TableEdit(region);
        this.Eq(JSON.stringify(region.columns), "[{},{}]");
        e.moveTo(1, 1);
        e.type("4");
        e.type("2");
        this.Eq(e.cellText(1, 1), "2", "a draft is not the cell yet");
        e.backspace();
        e.type("0");
        e.tab();
        this.Eq(e.cellText(1, 1), "40", "Tab keeps it");
        this.Eq(region.rows.length, 3, "and past the last cell adds a row");
        this.Eq(e.row + "," + e.column, "2,0");
        e.begin();
        e.type("x");
        e.cancel();
        this.Eq(e.cellText(2, 0), "", "Escape gives the draft up");
        /* a column before the second, a row away */
        e.moveTo(0, 1);
        e.insertColumns(1, 1);
        this.Eq(region.rows.map((r) => r.join("|")).join(" / "), "a||b / 1||40 / ||");
        this.Eq(e.column, 2, "the cursor stays on its cell");
        e.moveTo(2, 0);
        this.Check(e.removeRows(), "a row goes");
        this.Eq(region.rows.length, 2);
        /* a look on a selection, and it moves with its cells */
        e.moveTo(0, 0);
        e.moveTo(1, 0, true);
        e.setLook("bold");
        this.Eq(JSON.stringify(region.rows[1][0]), "{\"text\":\"1\",\"bold\":true}");
        e.setLook("bold");
        this.Eq(region.rows[1][0], "1", "bold again on bold cells takes it away");
        e.setLook("background", "#ffeeaa");
        e.moveTo(0, 0);
        e.moveTo(0, 2, true);
        e.moveTo(1, 0);
        this.Check(e.moveRows(-1), "a row moves up");
        this.Eq(Tabular.text(region.rows[0][0]), "1");
        this.Eq(Tabular.look(region.rows[0][0]).background, "#ffeeaa", "its look with it");
        /* a spreadsheet's copy */
        e.moveTo(1, 1);
        e.paste("p\tq\tr\ns\tt\tu\n");
        this.Eq(region.rows.length, 3, "the table grows to hold it");
        this.Eq(Tabular.columns(region.rows), 4);
        this.Eq(region.columns.length, 4);
        this.Eq(e.copy(), "p\tq\tr\ns\tt\tu", "the pasted block is the selection");
        /* undo and redo, a step each */
        this.Check(e.undo(), "undo");
        this.Eq(region.rows.length, 2, "the paste is undone");
        this.Check(e.redo(), "redo");
        this.Eq(region.rows.length, 3);
        e.moveTo(0, 0);
        e.moveTo(2, 3, true);
        this.Check(!e.removeRows() && !e.removeColumns(), "a table keeps one row and one column");
        e.clear();
        this.Eq(region.rows.every((r) => r.every((c) => Tabular.text(c) === "")), true, "Delete empties");
        this.Eq(Tabular.look(region.rows[0][0]).background, "#ffeeaa", "the looks stay");
    }

    /* Importing is raw: the cells as written (a quoted comma, a decimal
     * comma, a short row padded), a range in a spreadsheet's words, and a
     * matrix only from numbers. */
    /* The fit functions on the paper's vectors: coefficients a reference
     * (numpy's lstsq) agrees with, the errors and band from the same
     * covariance, the models recovered from exact data, and refusals. */
    testFitFunctions() {
        const document = this.doc();
        for (const source of [
            "x := [1; 2; 3; 4; 5]", "y := [2; 4.1; 5.9; 8.2; 9.8]",
            "polyfit(x, y, 1) =", "polyfitc(x, y, 1) =", "polyfitstat(x, y, 1) =",
            "polyfitband(x, y, 1, 3) =",
            "e := 2 exp(0.5 x)", "expfit(x, e) =",
            "p := 3 exp(1.5 ln(x))", "powerfit(x, p) =",
            /* 10 ∕ (1 + e^(−1.2 (x − 3))): a vector is not divided cell by cell */
            "l := [0.8317269649392237; 2.3147521650098235; 5.0; 7.685247834990176; 9.168273035060777]", "logisticfit(x, l) =",
            "regress([1, 0; 2, 1; 3, 0; 4, 1; 5, 0], 1 + 2 x) =",
            "c := polyfit(x, y, 2)", "c[3] =",
            "polyfit(x, y, 9) =", "powerfit(x - 3, y) =", "polyfit(x, y, 4) =",
            "d := polyfit(x, y, 1)", "g(s) := d[1] + d[2] s"])
            this.math(document, source);
        this.engine.evaluateDocument(document);
        const answers = document.regions;
        const near = (text, want, tol) => {
            const got = String(text).split("−").join("-").split(" ").filter((s) => s && s !== "[" && s !== "]")
                .map((s) => Number(s.split("[").join("").split("]").join("").split(";").join("")));
            return got.length === want.length && got.every((v, i) => Math.abs(v - want[i]) <= tol);
        };
        this.Check(near(answers[2].result, [0.09, 1.97], 1e-9), answers[2].result);
        this.Check(near(answers[3].result, [0.09, 0.18266545, 0.09 - 1.96 * 0.18266545, 0.09 + 1.96 * 0.18266545,
                                             1.97, 0.05507571, 1.97 - 1.96 * 0.05507571, 1.97 + 1.96 * 0.05507571], 1e-7),
                   answers[3].result);
        this.Check(near(answers[4].result, [5, 3, 0.99766066838, 1 - (1 - 0.99766066838) * 4 / 3, 0.174164673], 1e-8),
                   answers[4].result);
        this.Check(near(answers[5].result, [6, 6 - 0.152662067, 6 + 0.152662067, 6 - 0.373944167, 6 + 0.373944167], 1e-7),
                   answers[5].result);
        this.Check(near(answers[7].result, [2, 0.5], 1e-6), "expfit " + answers[7].result + answers[7].error);
        this.Check(near(answers[9].result, [3, 1.5], 1e-6), "powerfit " + answers[9].result + answers[9].error);
        this.Check(near(answers[11].result, [10, 1.2, 3], 1e-5), "logisticfit " + answers[11].result + answers[11].error);
        this.Check(near(answers[12].result, [1, 2, 0], 1e-9), "regress " + answers[12].result + answers[12].error);
        this.Check(near(answers[14].result, [-0.03571428571], 1e-9), "a fit is a vector the paper indexes");
        this.Check(String(answers[15].error).indexOf("0 to 5") >= 0, answers[15].error);
        this.Check(String(answers[16].error).indexOf("positive") >= 0, answers[16].error);
        this.Check(!!answers[17].result && !answers[17].error, "a degree 4 through 5 points has no spare");
        /* a plot draws the fit: an element of the paper's vector compiles */
        this.Eq(JSON.stringify(this.engine.sampleNow("g(x)", 0, 2, 3, "x").map((v) => Math.round(v * 1e9) / 1e9)),
                "[0.09,2.06,4.03]", "the fit as a plot's function");
    }

    /* ^ and / on a vector are cell by cell (it has no other meaning), so
     * a fit's residuals are y − f(x); a square matrix's power stays one. */
    /* What the matrix region did is formulas now: the linear algebra on a
     * matrix the paper names, complex eigenvalues, the residual of a
     * solve, and the SVD. */
    testMatrixFormulas() {
        const document = this.doc();
        for (const source of ["A := [2, 1; 1, 3]", "b := [3; 5]", "eigenvalues(A) =", "trace(A) =",
                              "rank(A) =", "x := linsolve(A, b)", "A*x - b =", "eigenvalues([0, -1; 1, 0]) =",
                              "U, S, V := svd([3, 0; 4, 5])", "U*S*transpose(V) =", "svds([3, 0; 4, 5]) =",
                              "det(A) =", "A^-1 ="])
            this.math(document, source);
        this.engine.evaluateDocument(document);
        const r = document.regions;
        const answers = r.map((x) => x.error ? "ERR " + x.error : x.result);
        if (!Symbolic.Available) {
            this.Check(true, "no GiAC");
            return;
        }
        this.Eq(answers[2], "[(√(5) + 5) ∕ 2  (−√(5) + 5) ∕ 2]", "eigenvalues of a named matrix");
        this.Eq(answers[3], "5");
        this.Eq(answers[4], "2");
        this.Eq(answers[5], "[0.8; 1.4]", "x has b's shape");
        this.Eq(answers[6], "[0; 0]", "the residual");
        this.Eq(answers[7], "[−i  i]", "complex eigenvalues, checked against the spectrum");
        this.Eq(answers[9], "[3  0; 4  5]", "U S Vᵀ is the matrix");
        this.Eq(answers[10], "[6.708203932  2.236067977]");
        this.Eq(answers[11], "5");
        this.Eq(answers[12], "[0.6  −0.2; −0.2  0.4]");
    }

    testVectorCells() {
        const document = this.doc();
        for (const source of ["x := [1; 2; 3; 4]", "x^2 =", "1 / x =", "x / x =", "2^x =",
                              "[1 m; 2 m]^2 =", "M := [1, 2; 3, 4]", "M^2 =",
                              "y := [2; 4.1; 5.9; 8.2]", "c := polyfit(x, y, 1)",
                              "f(t) := c[1] + c[2] t", "y - f(x) =", "x / [1; 2] ="])
            this.math(document, source);
        this.engine.evaluateDocument(document);
        const r = document.regions;
        this.Eq(r[1].result, "[1; 4; 9; 16]");
        this.Eq(r[2].result, "[1; 0.5; 0.3333333333; 0.25]");
        this.Eq(r[3].result, "[1; 1; 1; 1]");
        this.Eq(r[4].result, "[2; 4; 8; 16]");
        this.Eq(r[5].result, "[(1 m²); (4 m²)]");
        this.Eq(r[7].result, "[7  10; 15  22]", "a square matrix's power");
        this.Eq(r[11].result, "[0.01; 0.07; −0.17; 0.09]", "the residuals");
        this.Check(r[12].error !== "", "vectors of different sizes");
    }

    /* A histogram and a box plot are kinds of a 2D plot's curve, of a
     * vector of the paper: Sturges' bins or the asked number, Tukey's
     * quartiles and whiskers, the pasted line read, the plot drawn. */
    testPlotStatistics() {
        const h = Plane.bins([1, 2, 2, 3, 3, 3, 4, 4, 5], 0);
        this.Eq(h.counts.length, 5, "Sturges: ⌈log₂ 9⌉ + 1");
        this.Eq(h.counts.join(","), "1,2,3,2,1");
        this.Eq(Plane.bins([1, 2, 3, 4], 2).counts.join(","), "2,2", "the last bin is closed");
        this.Eq(Plane.bins([7, 7], 3).counts.join(","), "0,2,0", "one value is a bin about it");
        const q = Plane.quartiles([1, 2, 3, 4, 5, 6, 7, 8, 100]);
        this.Eq([q.median, q.q1, q.q3, q.low, q.high].join(","), "5,2.5,7.5,1,8");
        this.Eq(q.outliers.join(","), "100");
        this.Eq(JSON.stringify(Plot.curvePieces("histogram(y, 8)")), "{\"kind\":\"histogram\",\"data\":\"y\",\"bins\":8}");
        this.Eq(JSON.stringify(Plot.curvePieces("box(y, 2)")), "{\"kind\":\"box\",\"data\":\"y\",\"at\":\"2\"}");
        this.Eq(JSON.stringify(Plot.curveValue({ kind: "histogram", data: "y", bins: "x" })),
                "{\"kind\":\"histogram\",\"data\":\"y\"}", "bins that are no number are automatic");
        this.Eq(Plot.curveText({ kind: "box", data: "y" }), "box(y)");

        const document = this.doc();
        this.math(document, "y := [1; 2; 2; 3; 3; 3; 4; 4; 5]");
        this.engine.evaluateDocument(document);
        const geometry = Plane.geometry(Plane.item({ kind: "histogram", data: "y" }),
                                        { x: [0, 6], y: [0, 4] }, this.engine);
        this.Eq(geometry.fills.length, 5, "a bar a bin");
        this.Eq(Math.max(...geometry.ys), 3);
        const box = Plane.geometry(Plane.item({ kind: "box", data: "y", at: "2" }),
                                   { x: [0, 4], y: [0, 6] }, this.engine);
        this.Eq(box.fills[0].map((p) => p[0]).join(","), "1.84,2.16,2.16,1.84", "the box about x = 2");
        let missing = "";
        try {
            Plane.geometry(Plane.item({ kind: "box", data: "w" }), { x: [0, 4], y: [0, 6] }, this.engine);
        } catch (error) {
            missing = error.message;
        }
        this.Check(missing !== "", "an unknown vector is the curve's error");
        const path = Path.Join(Application.CacheDirectory, "math-plot-statistics.png");
        Drawing.Save(path, 480, 300, (p, w, h) =>
            Plot.draw(p, w, h, this.engine, [{ kind: "histogram", data: "y" }, { kind: "box", data: "y", at: "5.5" }],
                      0, 6, 240, "y", "count", {}));
        this.Check(File.Info(path).Size > 0, "the plot drew");
        File.Delete(path);

        /* histograms in one plot share their bins; data is all inside the
         * automatic y range, a constant line does not squeeze it */
        this.math(document, "w := [10; 11; 12; 13]");
        this.engine.evaluateDocument(document);
        const shared = Plane.layout(480, 300, this.engine,
            [{ kind: "histogram", data: "y", bins: 4 }, { kind: "histogram", data: "w" }], 0, 14, "", "", {});
        const edges = (g) => g.fills.map((poly) => poly[0][0]);
        this.Eq(JSON.stringify(edges(shared.geometry[0]).concat(edges(shared.geometry[1]))),
                JSON.stringify([1, 4, 10]),
                "one set of edges, from 1 to 13 in 4 bins: y in the first two, w in the last");
        const boxes = Plane.layout(480, 300, this.engine,
            [{ kind: "box", data: "w" }, { kind: "function", f: "11.5" }], 0, 3, "", "", {});
        this.Check(boxes.box.y[0] < 10 && boxes.box.y[0] > 9.5 && boxes.box.y[1] > 13 && boxes.box.y[1] < 13.5,
                   JSON.stringify(boxes.box.y));

        /* an x range from the data: the histogram's whole spread, a box's
         * room about its x, kept when saved */
        const auto = Plane.layout(480, 300, this.engine, [{ kind: "histogram", data: "y" }], 100, 200, "", "",
                                  { xauto: true });
        this.Check(Math.abs(auto.box.x[0] - 0.8) < 1e-9 && Math.abs(auto.box.x[1] - 5.2) < 1e-9,
                   JSON.stringify(auto.box.x));
        const fixed = Plane.layout(480, 300, this.engine, [{ kind: "histogram", data: "y" }], 100, 200, "", "", {});
        this.Eq(JSON.stringify(fixed.box.x), "[100,200]", "without it the range is the plot's");
        this.Eq(JSON.stringify(Plane.dataXRange([{ kind: "box", data: "y", at: "2" }], this.engine)), "[1.45,2.55]");
        this.Eq(Plane.dataXRange([{ kind: "function", f: "x" }], this.engine), null, "no data, no range");
        this.Eq(Document.regionData({ type: "plot", curves: [], xauto: true }).xauto, true);

        /* a plot's palette: kept when it is one, the curves take it in turn */
        const plot = Document.regionData({ type: "plot", curves: [{ kind: "function", f: "x" }], palette: "warm" });
        this.Eq(plot.palette, "warm");
        this.Eq(Document.regionData({ type: "plot", curves: [], palette: "pink" }).palette, undefined);
        this.Eq(Plot.palette({ Dark: false }, "warm")[0], "#e01b24");
        this.Eq(Plot.palette({ Dark: true }, "nothing")[0], "#78aeed", "an unknown palette is the default");
        this.Eq(Plot.lineOf(Plot.regionOptions(plot), 1, Plot.palette({ Dark: false }, "mono")).color, "#77767b");
    }

    /* A table exported: a CSV of its cells as written, and a workbook
     * whose first row is the headings, numbers where a column holds only
     * numbers, an identifier with a leading zero kept as text; imported
     * back, the same cells. */
    testTableExport() {
        const region = { type: "table", header: true,
                         rows: [["id", "x", "note"], ["007", "1,5", "a, b"],
                                ["12", { text: "2", bold: true }, ""], ["13", "", "say \"hi\""]] };
        this.Eq(Tabular.csv(region), 'id,x,note\n007,"1,5","a, b"\n12,2,\n13,,"say ""hi"""\n');
        this.Eq(JSON.stringify(Data.records(Tabular.csv(region)).rows),
                JSON.stringify([["id", "x", "note"], ["007", "1,5", "a, b"], ["12", "2", ""], ["13", "", "say \"hi\""]]),
                "the CSV reads back as the cells");
        const sheet = Tabular.xlsxSheet(region, "lab");
        this.Eq(sheet.Columns.map((c) => c.Text + ":" + c.Kind).join(","), "id:text,x:number,note:text");
        this.Eq(JSON.stringify(sheet.Rows[0]), JSON.stringify(["007", 1.5, "a, b"]));
        const path = Path.Join(Application.CacheDirectory, "math-table-export.xlsx");
        Xlsx.Write(path, [sheet]);
        const back = Tabular.sheetRows(Xlsx.Read(path)[0]);
        this.Eq(JSON.stringify(Tabular.cut(back, { top: 0, left: 0, bottom: 2, right: 2 })),
                JSON.stringify([["id", "x", "note"], ["007", "1.5", "a, b"], ["12", "2", ""]]),
                "the workbook reads back as the cells, a decimal a point");
        File.Delete(path);
    }

    /* A fit and error bars are kinds of a plot's curve: the fitted curve
     * through the points, its 95% band around it (the prediction band the
     * wider), bars ± a vector or one number with caps; a named table plots
     * its columns against the first. */
    testPlotFitAndErrors() {
        const document = this.doc();
        this.math(document, "t := [0; 1; 2; 3; 4; 5]");
        this.math(document, "v := [1.2; 2.1; 2.9; 4.2; 4.8; 6.1]");
        this.math(document, "e := [0.1; 0.15; 0.1; 0.2; 0.15; 0.2]");
        this.engine.evaluateDocument(document);
        const box = { x: [0, 5], y: [0, 7] };
        const fit = Plane.geometry(Plane.item({ kind: "fit", x: "t", y: "v", model: "poly", degree: 1, band: "both" }),
                                   box, this.engine);
        const line = fit.lines[fit.lines.length - 1].points;
        const c = Data.polynomial([1.2, 2.1, 2.9, 4.2, 4.8, 6.1].map((y, x) => ({ x: x, y: y })), 1);
        this.Check(Math.abs(line[0][1] - c.coefficients[0]) < 1e-9, "the line starts at the intercept: " + line[0][1]);
        this.Eq(fit.fills.length, 2, "both bands");
        const width = (poly) => { const n = poly.length / 2; return poly[2 * n - 1][1] < poly[0][1] ? poly[0][1] - poly[2 * n - 1][1] : 0; };
        this.Check(width(fit.fills[0]) > width(fit.fills[1]), "the prediction band is the wider");
        const curve = Plane.geometry(Plane.item({ kind: "fit", x: "t", y: "v", model: "exp" }), box, this.engine);
        this.Eq(curve.fills.length, 0, "no band unless asked");
        let short = "";
        try {
            Plane.geometry(Plane.item({ kind: "fit", x: "t", y: "v", model: "poly", degree: 5, band: "confidence" }),
                           box, this.engine);
            Plane.geometry(Plane.item({ kind: "fit", x: "[1; 2]", y: "[1; 2]", model: "logistic" }), box, this.engine);
        } catch (error) {
            short = error.message;
        }
        this.Check(short.indexOf("logistic") >= 0, short);
        const bars = Plane.geometry(Plane.item({ kind: "errorbars", x: "t", y: "v", dy: "e", dx: "0.05" }), box, this.engine);
        this.Eq(bars.lines.filter((l) => l.capY).length, 6);
        this.Eq(bars.lines.filter((l) => l.capX).length, 6);
        this.Eq(JSON.stringify(bars.lines[0].points.map((q) => q.map((v) => Math.round(v * 1e9) / 1e9))),
                JSON.stringify([[0, 1.1], [0, 1.3]]));
        let long = "";
        try {
            Plane.geometry(Plane.item({ kind: "errorbars", x: "t", y: "v", dy: "[1; 2]" }), box, this.engine);
        } catch (error) {
            long = error.message;
        }
        this.Check(long !== "", "an error vector of another length is the curve's error");
        this.Eq(JSON.stringify(Plot.curveValue({ kind: "fit", x: "t", y: "v", model: "nope", degree: 9, band: "x" })),
                "{\"kind\":\"fit\",\"x\":\"t\",\"y\":\"v\",\"model\":\"poly\",\"degree\":1}");

        const plot = Tabular.plotOf({ type: "table", name: "lab", header: true,
                                      rows: [["t", "v", "note"], ["0", "1,2", "a"], ["10", "2", "b"]] });
        this.Eq(JSON.stringify(plot.curves), JSON.stringify([{ kind: "points", x: "t", y: "v", joined: false, name: "v" }]));
        this.Eq(plot.xmin + " " + plot.xmax, "-0.5 10.5");
        this.Check(!!Tabular.plotOf({ type: "table", header: true, rows: [["t", "v"], ["0", "1"]] }).problem,
                   "an unnamed table is not plotted");
    }

    /* Data in a 3D plot: points of three vectors, a plane or a quadratic
     * fitted to them and drawn as the z = f(x, y) it is (its residuals a
     * stick each), and a range from the data that takes in the fit; kept
     * when saved, and a table's columns plotted in 3D. */
    testPlot3dData() {
        const document = this.doc();
        this.math(document, "px := [0; 1; 2; 0; 1; 2; 0; 1; 2]");
        this.math(document, "py := [0; 0; 0; 1; 1; 1; 2; 2; 2]");
        this.math(document, "pz := 1 + 2 px - py");
        this.engine.evaluateDocument(document);
        const spec = Document.plot3dValue({
            type: "plot3d", autorange: true, panels: [{ kind: "levels", of: 0 }],
            surfaces: [{ kind: "fit", x: "px", y: "py", z: "pz", residuals: true, junk: 1 }],
            data: [{ label: "measured", x: "px", y: "py", z: "pz", joined: true }, { x: "" }]
        });
        this.Eq(JSON.stringify(spec.surfaces[0]),
                JSON.stringify({ kind: "fit", x: "px", y: "py", z: "pz", model: "plane", residuals: true, label: "" }));
        this.Eq(spec.data.length, 1, "a set with no vector is dropped");
        this.Eq(spec.autorange, true);
        const scene = new Scene3D(spec).build();
        this.Eq(scene.errors.join("; "), "");
        const plane = scene.surfaces[0];
        this.Eq(plane.equation, "z = 1 + 2 x - y");
        this.Eq(plane.kind, "z", "drawn as any z = f(x, y)");
        this.Check(Math.abs(plane.fit.r2 - 1) < 1e-12, String(plane.fit.r2));
        this.Eq(plane.residuals.length, 9);
        this.Eq(scene.levelSets.length, 1, "its level curves, as any explicit surface's");
        this.Eq(scene.dataSets[0].points.length, 9);
        this.Eq(scene.dataSets[0].joined, true);
        this.Eq(JSON.stringify([scene.x, scene.y]), "[[-0.1,2.1],[-0.1,2.1]]");
        /* z takes in the plane over the whole x, y range: 1 - 2 to 1 + 4 */
        this.Check(scene.z[0] <= -1 && scene.z[1] >= 5, JSON.stringify(scene.z));
        const curved = Scene3D.surfaceFit([[0, 0, 1], [1, 0, 2], [0, 1, 3], [1, 1, 5], [2, 0, 5], [0, 2, 9], [2, 2, 14]],
                                          "quadratic");
        this.Check(curved.source.indexOf("x^2") >= 0 && curved.source.indexOf("y^2") >= 0, curved.source);
        let few = "";
        try {
            Scene3D.surfaceFit([[0, 0, 1], [1, 1, 2]], "plane");
        } catch (error) {
            few = error.message;
        }
        this.Check(few.indexOf("3 points") >= 0, few);
        const uneven = new Scene3D(Document.plot3dValue({ type: "plot3d",
            data: [{ x: "px", y: "[1; 2]", z: "pz" }] })).build();
        this.Check(uneven.errors.join("").indexOf("one length") >= 0, uneven.errors.join("; "));
        /* the exports describe them, the fit by what it fitted */
        const region3 = spec;
        region3.scene = scene;
        const described = Plot3D.describe(region3).join("\n");
        this.Check(described.indexOf("S1: z = 1 + 2 x - y (plane fit of (px, py, pz), r² = 1.0000, with its residuals)") >= 0,
                   described);
        this.Check(described.indexOf("measured: points (px, py, pz), 9 of them, joined") >= 0, described);
        this.Check(described.indexOf("(from the data)") >= 0, described);
        this.Eq(Plot.heading({ curves: [{ kind: "points", x: "t", y: "v" }], xauto: true, xmin: 0, xmax: 1 }),
                "(t, v) over the data's x range");
        const three = Tabular.plot3dOf({ type: "table", name: "lab", header: true,
                                         rows: [["a", "b", "c", "d"], ["0", "1", "2", "3"], ["1", "2", "3", "5"]] });
        this.Eq(JSON.stringify(three.data.map((d) => [d.x, d.y, d.z])), JSON.stringify([["a", "b", "c"], ["a", "b", "d"]]));
        this.Eq(three.autorange, true);
        this.Check(!!Tabular.plot3dOf({ type: "table", name: "lab", header: true,
                                         rows: [["a", "b"], ["0", "1"]] }).problem, "two columns are not 3D");
    }

    /* A long table in frames, as text frames are: the first holds every
     * row, each shows the rows that fit its height, those that continue it
     * repeat the heading, the last grows; nothing is lost when printing. */
    testTableFrames() {
        const rows = [["t", "v"]];
        for (let i = 0; i < 100; i++)
            rows.push([String(i), String(i * 2)]);
        const document = this.doc();
        document.regions.push(Document.parse(JSON.stringify({ format: "bintana-mathpaper/1", regions: [
            { type: "table", name: "big", header: true, rows: rows, page: 1, x: 48, y: 600, width: 200, height: 100 }]
        })).regions[0]);
        this.engine.evaluateDocument(document);
        const head = document.regions[document.regions.length - 1];
        const at = document.regions.length - 1;
        const frames = Tabular.paginate(document, at);
        this.Check(frames.length >= 2, "a long table is laid out in frames: " + frames.length);
        document.regions.push(...frames);
        Tabular.resolve(document);
        const tables = document.regions.filter((r) => r.type === "table");
        const shown = tables.map((t) => Tabular.rows(t));
        this.Eq(JSON.stringify(shown[0][0]), '["t","v"]');
        this.Eq(JSON.stringify(shown[1][0]), '["t","v"]', "the heading is repeated");
        const body = shown.map((r) => r.slice(1)).reduce((a, b) => a.concat(b), []);
        this.Eq(body.length, 100, "every row is shown once");
        this.Eq(JSON.stringify(body[0]) + JSON.stringify(body[99]), '["0","0"]["99","198"]');
        this.Eq(tables[0].next, tables[1].id, "each names the next");
        this.Eq(tables[tables.length - 1].next, undefined, "the last has none");
        this.Eq(tables[1].page, tables[0].page + 1, "a page each");
        /* the columns are as wide in each frame */
        this.Eq(Tabular.layout(null, 1000, tables[0], document.textStyles, 1).widths.join(),
                Tabular.layout(null, 1000, tables[1], document.textStyles, 1).widths.join());
        /* the vectors are the whole table's, and the frames hold no rows of their own */
        this.Eq(tables[1].rows.length, 0);
        this.Eq(this.engine.columnValues("t").length, 100);
        /* kept when saved, a frame as a table with no rows */
        const again = Document.parse(document.toJSON());
        const back = again.regions.filter((r) => r.type === "table");
        this.Eq(back.length, tables.length);
        this.Eq(back[0].next, tables[0].next);
        Tabular.resolve(again);
        this.Eq(Tabular.rows(back[1]).length, shown[1].length);
        /* printing keeps every row: the pages of the frames */
        const out = Path.Join(Application.CacheDirectory, "table-frames.pdf");
        const pages = Pdf.write(out, document, this.engine);
        this.Check(pages >= tables.length, "a page for each frame: " + pages);
        File.Delete(out);
        /* a table that fits is left alone */
        const small = Document.parse(JSON.stringify({ format: "bintana-mathpaper/1", regions: [
            { type: "table", rows: [["a"], ["1"]], page: 1, x: 48, y: 100, width: 100, height: 40 }] }));
        this.Eq(Tabular.paginate(small, 0).length, 0);
    }

    /* A table of thousands of rows: its vectors are read once (the tree of a
     * source that long is kept, a literal of numbers answers once, and a
     * table's own definitions are not spelled out), and the answers are the
     * same as a short table's -- negative cells included. */
    testBigTable() {
        const rows = [["t", "v"]];
        let sum = 0;
        for (let i = 0; i < 3000; i++) {
            const v = (i % 7) - 3.5;
            sum += v;
            rows.push([String(i), String(v)]);
        }
        const document = Document.parse(JSON.stringify({ format: "bintana-mathpaper/1", regions: [
            { type: "table", name: "big", header: true, rows: rows, page: 1, x: 48, y: 100, width: 200, height: 100 },
            { type: "math", source: "mean(v) =" }, { type: "math", source: "big[3000, 2] =" },
            { type: "math", source: "c := polyfit(t, v, 1)" }] }));
        this.engine.evaluateDocument(document);
        const math = document.regions.filter((r) => r.type === "math");
        for (const region of math)
            this.Eq(region.error, "", region.source);
        const number = (text) => Number(text.replace("≈", "").split("−").join("-").trim());
        this.Check(Math.abs(number(math[0].result) - sum / 3000) < 1e-3, math[0].result);
        this.Eq(number(math[1].result), ((2999) % 7) - 3.5);
        this.Eq(this.engine.columnValues("v").length, 3000);
        /* the same source is the same tree, once */
        const source = "[" + rows.slice(1).map((r) => r[1]).join("; ") + "]";
        this.Check(MathAst.parse(source) === MathAst.parse(source), "a long source is read once");
        this.Check(MathAst.parse("[1; 2]") !== MathAst.parse("[1; 2]"), "a short one is read afresh");
    }

    testImportRaw() {
        const csv = Data.records('t;x;note\n0;1,5;"a; b"\n1;2,5\n\n');
        this.Eq(csv.separator, ";");
        this.Eq(JSON.stringify(csv.rows), JSON.stringify([["t", "x", "note"], ["0", "1,5", "a; b"], ["1", "2,5"]]),
                "nothing read into the cells");
        this.Eq(Data.records("a\tb\n1\t2").separator, "\t", "a tab is a TSV");
        this.Eq(Tabular.columnName(0) + Tabular.columnName(25) + Tabular.columnName(26) + Tabular.columnName(701),
                "AZAAZZ");
        this.Eq(Tabular.columnIndex("AB"), 27);
        this.Eq(JSON.stringify(Tabular.parseRange("b2:c3", 5, 4)), "{\"top\":1,\"bottom\":2,\"left\":1,\"right\":2}");
        this.Eq(JSON.stringify(Tabular.parseRange("B2:D", 5, 4)), "{\"top\":1,\"bottom\":4,\"left\":1,\"right\":3}",
                "to the last row");
        this.Eq(JSON.stringify(Tabular.parseRange("A:B", 5, 4)), "{\"top\":0,\"bottom\":4,\"left\":0,\"right\":1}");
        this.Eq(JSON.stringify(Tabular.parseRange("C4", 5, 4)), "{\"top\":3,\"bottom\":3,\"left\":2,\"right\":2}");
        this.Eq(Tabular.parseRange("A1:E1", 5, 4), null, "outside the sheet");
        this.Eq(Tabular.parseRange("1A", 5, 4), null);
        this.Eq(Tabular.rangeText({ top: 1, left: 0, bottom: 9, right: 2 }), "A2:C10");
        /* a range kept for Reload is open at the bottom when it reached the
         * last row, so the rows a file gains come in */
        this.Eq(Tabular.originRange({ top: 1, left: 0, bottom: 9, right: 2 }, 10), "A2:C");
        this.Eq(Tabular.originRange({ top: 1, left: 0, bottom: 5, right: 2 }, 10), "A2:C6");
        this.Eq(JSON.stringify(Tabular.parseRange("A2:C", 12, 3)), "{\"top\":1,\"bottom\":11,\"left\":0,\"right\":2}");
        const kept = Document.regionData({ type: "table", rows: [["a"]], origin: { path: "data/lab.xlsx", sheet: "Hoja1", range: "A1:B", junk: 1 } });
        this.Eq(JSON.stringify(kept.origin), "{\"path\":\"data/lab.xlsx\",\"range\":\"A1:B\",\"sheet\":\"Hoja1\"}");
        this.Eq(Document.regionData({ type: "table", rows: [["a"]], origin: { path: "" } }).origin, undefined);
        const cut = Tabular.cut(csv.rows, Tabular.parseRange("A2:B3", 3, 3));
        this.Eq(JSON.stringify(cut), JSON.stringify([["0", "1,5"], ["1", "2,5"]]));
        this.Eq(Tabular.matrixSource("M", cut), "M := [0, 1.5; 1, 2.5]");
        let why = "";
        try {
            Tabular.matrixSource("M", Tabular.cut(csv.rows, Tabular.parseRange("B2:C3", 3, 3)),
                                 Tabular.parseRange("B2:C3", 3, 3));
        } catch (error) {
            why = error.message;
        }
        this.Check(why.indexOf("C2") >= 0, why);
    }

    testPlotMultiple() {
        const list = Plot.split("sin(x)\ncos(x); x");
        this.Eq(list.map((c) => c.f).join(" | "), "sin(x) | cos(x) | x",
                "the splitter reads a line a curve");
        list[0].name = "velocity";
        list[1].name = "position";
        const names = Plot.curveNames(list);
        this.Eq(names.join(" | "), "velocity | position | x", "an unnamed curve is its formula");
        const curves = [{ kind: "function", f: "sin(x)", name: "velocity" },
                        { kind: "function", f: "cos(x)", name: "position" }];

        const path = Path.Join(Application.CacheDirectory,
                               "math-plot-multiple-test.png");
        Drawing.Save(path, 320, 180, (p, width, height) => {
            Plot.draw(p, width, height, this.engine, curves,
                      0, 6.283185307, 120, "time [s]", "position [m]");
        });
        this.Check(File.Info(path).Size > 0, "the multiple plot drew a PNG");
        File.Delete(path);

        const document = this.doc();
        document.regions.push({
            type: "plot", curves: curves,
            xmin: 0, xmax: 6.283185307,
            xlabel: "time [s]", ylabel: "position [m]"
        });
        const pdf = Path.Join(Application.CacheDirectory,
                              "math-plot-multiple-test.pdf");
        const pages = Pdf.write(pdf, document, this.engine);
        this.Check(pages >= 1, "the multiple plot PDF has a page");
        this.Check(File.Info(pdf).Size > 0, "the multiple plot PDF was written");
        File.Delete(pdf);

        const parsed = Document.parse(document.toJSON());
        this.Eq(parsed.regions[0].curves.map((c) => c.name).join(", "), "velocity, position");
        this.Eq(parsed.regions[0].xlabel, "time [s]");
        this.Eq(parsed.regions[0].ylabel, "position [m]");
    }

    testPlotZoom() {
        const center = Plot.zoomRange(0, 10, 5, 0.5);
        this.Eq(center.xmin, 2.5);
        this.Eq(center.xmax, 7.5);
        const edge = Plot.zoomRange(0, 10, 0, 0.5);
        this.Eq(edge.xmin, 0);
        this.Eq(edge.xmax, 5);
        const pan = Plot.panRange(0, 10, 2);
        this.Eq(pan.xmin, 2);
        this.Eq(pan.xmax, 12);
        const flat = Plot.zoomRange(1, 1, 1, 0.5);
        this.Eq(flat.xmin, 1);
        this.Eq(flat.xmax, 1);
    }

    testPlotMarkers() {
        const path = Path.Join(Application.CacheDirectory,
                               "math-plot-markers-test.png");
        Drawing.Save(path, 240, 140, (p, width, height) => {
            Plot.drawSeries(p, width, height, [[1, 0.5, 0.2]], 0, 2,
                            "y", "y", [{ x: 0.7, values: [0.5] }]);
        });
        this.Check(File.Info(path).Size > 0, "the marker plot drew a PNG");
        File.Delete(path);
    }

    testSavedFile() {
        const document = Document.example();
        const path = Path.Join(Application.CacheDirectory, "math-papper-test.mpaper");
        File.Save(path, document.toJSON());

        const parsed = Document.parse(File.Load(path));
        this.Eq(parsed.title, document.title);
        this.Eq(parsed.regions.length, document.regions.length);
        File.Delete(path);
    }

    testSolvePdf() {
        const document = this.doc();
        document.regions.push({
            type: "solve",
            equations: "x + y = 3\nx - y = 1",
            variables: "x, y"
        });
        this.engine.evaluateDocument(document);

        const path = Path.Join(Application.CacheDirectory, "math-solve-test.pdf");
        const pages = Pdf.write(path, document, this.engine);
        this.Check(pages >= 1, "the solve PDF has a page");
        this.Check(File.Info(path).Size > 0, "the solve PDF was written");
        File.Delete(path);
    }

    testPdfDefinitions() {
        const function_ = { type: "math", source: "f(x) := x^2", result: "\"\\x^2\"",
                            definition: true, name: "f(x)" };
        this.Eq(Pdf.result(function_), "");

        const variable = { type: "math", source: "mass := 2 kg", result: "2 kg",
                           definition: true, name: "mass" };
        this.Eq(Pdf.result(variable), "");
        this.Eq(Pdf.height(variable), Pdf.height(function_),
                "a definition takes only its source line");

        const evaluated = { type: "math", source: "mass*3 =", result: "6 kg" };
        this.Eq(Pdf.result(evaluated), "6 kg");
        this.Check(Pdf.isEvaluation(evaluated),
                   "a trailing = is an evaluation");
        this.Check(Pdf.height(evaluated) < Pdf.height(variable) + 24,
                   "the evaluation result is on the same line");
        this.Check(!Pdf.isEvaluation({ type: "math", source: "1 <= 2" }),
                   "a comparison is not an evaluation");
    }

    testPdfWrap() {
        let long = "";
        for (let i = 0; i < 12; i++)
            long += "This is a long paragraph that must wrap instead of " +
                    "running off the right edge. ";
        const short = { type: "text", source: "Short." };
        const wide = { type: "text", source: long };
        this.Check(Pdf.height(wide, 499) > Pdf.height(short, 499) * 4,
                   "the long paragraph takes several lines");

        /* The height is the laid-out paragraph's, in the style's own font:
         * a long title is not counted at a body font's average glyph. */
        const styles = Document.defaultTextStyles();
        const title = { type: "text", style: "title", source: long };
        const layout = Pdf.textLayout(title, 499, styles);
        this.Eq(layout.font, "Cantarell Bold 20px");
        this.Eq(layout.height,
                Text.Height(long, "Cantarell Bold 20px", { Width: 499 }));
        this.Eq(Pdf.height(title, 499, null, styles),
                Pdf.textTop(Pdf.textSpec(styles, "title")) + layout.height);
        this.Check(Pdf.height(title, 499, null, styles) >
                   Pdf.height(wide, 499, null, styles),
                   "the same paragraph is taller as a title than as body");

        /* A narrower box is taller, and an empty paragraph keeps one line. */
        this.Check(Pdf.height(wide, 250) > Pdf.height(wide, 499),
                   "a narrower paragraph is taller");
        this.Check(Pdf.height({ type: "text", source: "" }, 499) > 0,
                   "an empty paragraph has a line");

        /* An unknown or prototype style name is body, not a crash. */
        this.Eq(Pdf.textSpec(styles, "toString").family, "Cantarell");
        this.Eq(Pdf.textLayout({ type: "text", style: "constructor",
                                 source: "x" }, 200, styles).font,
                "Cantarell 11px");

        /* Alignment is the layout's: a centred line starts right of a left
         * one, and the measured height does not change. */
        const left = Pdf.textLayout({ type: "text", source: "- one",
                                      rich: true }, 300, styles);
        const centred = Pdf.textLayout({ type: "text", source: "- one",
                                         rich: true, align: "center" },
                                       300, styles);
        this.Check(centred.blocks[0].first > left.blocks[0].first + 50,
                   "a centred bullet sits before its centred text");
        this.Eq(centred.height, left.height);

        const document = this.doc();
        document.regions.push({ type: "text", source: long });
        const path = Path.Join(Application.CacheDirectory,
                               "math-wrap-test.pdf");
        const pages = Pdf.write(path, document, this.engine);
        this.Check(pages >= 1, "the wrapped PDF has a page");
        this.Check(File.Info(path).Size > 0, "the wrapped PDF was written");
        File.Delete(path);
    }

    /* The page is in points and its faces are absolute: an N pt style is N
     * page units, which is N points in the PDF, on any desktop.  A formula,
     * a plot and a chart are laid out in canvas units (96 per inch) and the
     * page draws them scaled back to points. */
    testPageUnits() {
        this.Eq(Document.pageFont("Cantarell Bold 20"), "Cantarell Bold 20px");
        this.Eq(Document.canvasFont("Cantarell 9"), "Cantarell 12px");
        this.Eq(Document.canvasFont("STIX Two Math 14px"), "STIX Two Math 14px");
        this.Eq(Document.absoluteFont("Sans 11", 2), "Sans 22px");
        this.Eq(MathLayout.fontPixels("STIX Two Math 15px"), 15);
        this.Eq(MathLayout.fontPixels("STIX Two Math 15"), 20);

        /* An 11 pt paragraph line is about 11 pt tall plus its leading,
         * not the 14.67 units of a 96 dpi face. */
        const line = Text.Height("Ag", Document.pageFont("Cantarell 11"));
        this.Check(line >= 11 && line < 16, "an 11 pt line is " + line + " units");

        const style = Document.defaultMathStyles();
        const source = "x^2 + 1";
        this.Eq(Pdf.mathHeight(source, style),
                MathLayout.height(source, style) * 72 / 96);
        const box = MathLayout.layout(source, undefined, style);
        this.Eq(Pdf.mathBox(source, style).w, box.w * 72 / 96);

        /* A paper with an 11 pt paragraph still writes; tests/golden.sh
         * reads the sizes back from the PDF. */
        const document = this.doc();
        document.regions.push({ type: "text", source: "Measured in points.",
                                style: "body", page: 1, x: 48, y: 100,
                                width: 400, height: 30 });
        const path = Path.Join(Application.CacheDirectory, "math-units-test.pdf");
        Pdf.write(path, document, this.engine);
        this.Check(File.Info(path).Size > 0, "the unit PDF was written");
        File.Delete(path);
    }

    testPdf() {
        const document = Document.example();
        this.engine.evaluateDocument(document);

        const path = Path.Join(Application.CacheDirectory, "math-papper-test.pdf");
        const pages = Pdf.write(path, document, this.engine);

        this.Check(pages >= 1, "the PDF has at least one page");
        const info = File.Info(path);
        this.Check(info !== null && info.Size > 0, "the PDF was written");

        if (typeof Probe.Pdf === "function") {
            let pdf = null;
            try {
                pdf = Probe.Pdf(path);
            } catch (error) {
                /* A display-less test host has the verb but no renderer. */
                pdf = null;
            }
            if (pdf !== null)
                this.Eq(pdf.Pages, pages, "the PDF reader sees the pages written");
        }

        File.Delete(path);

        document.margin = 72;
        this.Eq(Document.parse(document.toJSON()).margin, 72);
        document.margin = 200;
        this.Eq(Document.parse(document.toJSON()).margin, 96);
        document.margin = 10;
        this.Eq(Document.parse(document.toJSON()).margin, 24);
        document.margin = 72;
        const marginPath = Path.Join(Application.CacheDirectory,
                                     "math-papper-margin-test.pdf");
        const marginPages = Pdf.write(marginPath, document, this.engine);
        this.Check(marginPages >= 1, "the wide-margin PDF has a page");
        this.Check(File.Info(marginPath).Size > 0,
                   "the wide-margin PDF was written");
        File.Delete(marginPath);
    }

    /* A page as a PNG: the same page the PDF draws, at 1 point per pixel,
     * with no file in between except the one written. */
    testPdfPageBitmap() {
        const document = Document.example();
        this.engine.evaluateDocument(document);
        const bitmap = Pdf.pageBitmap(document, 1, 1, this.engine);
        const page = Document.pageOf(document);
        this.Eq(bitmap.Width, Math.round(page.width));
        this.Eq(bitmap.Height, Math.round(page.height));
        const path = Path.Join(Application.CacheDirectory, "math-page.png");
        bitmap.Save(path);
        const info = File.Info(path);
        this.Check(info !== null && info.Size > 0, "the page PNG was written");
        this.Eq(info.Type, "image/png", "and it is a PNG");
        File.Delete(path);
    }

    /* A graph region as a bitmap: white under it, at the size and scale
     * asked for; a PNG when saved. */
    testRegionBitmap() {
        const document = this.doc();
        document.regions.push({ type: "plot", curves: [{ kind: "function", f: "sin(x)" }],
                                xmin: 0, xmax: 6, ymin: -1, ymax: 1,
                                width: 400, height: 260, xname: "x" });
        document.regions.push({ type: "text", source: "A paragraph",
                                width: 300, height: 40 });
        this.engine.evaluateDocument(document);
        const bitmap = Pdf.regionBitmap(document, document.regions[0],
                                        400, 260, 1, this.engine);
        this.Eq(bitmap.Width, 400, "the graph's width");
        this.Eq(bitmap.Height, 260, "the graph's height");
        const text = Pdf.regionBitmap(document, document.regions[1],
                                      300, 40, 1, this.engine);
        this.Eq(text.Width, 300, "a text region has an image too");
        this.Eq(text.Height, 40);
        const path = Path.Join(Application.CacheDirectory, "math-region.png");
        bitmap.Save(path);
        const info = File.Info(path);
        this.Check(info !== null && info.Size > 0, "the region PNG was written");
        this.Eq(info.Type, "image/png", "and it is a PNG");
        File.Delete(path);
    }

    /* A selection export: the boxes of the selected regions only, grouped
     * by page, with their frames, a white margin, PNG and vector PDF. */
    testSelectionExport() {
        const document = this.doc();
        document.regions.push({
            type: "math", source: "1 + 2 =", page: 1, x: 48, y: 40,
            width: 400, height: 22
        });
        document.regions.push({
            type: "plot", curves: [{ kind: "function", f: "sin(x)" }],
            xmin: 0, xmax: 6.28, ymin: -1, ymax: 1, page: 1,
            x: 48, y: 100, width: 300, height: 180,
            frame: { fill: "#fff2cc", padding: 4,
                     top: { width: 2, color: "#1c71d8" } }
        });
        document.regions.push({
            type: "text", source: "A paragraph", page: 1,
            x: 400, y: 100, width: 200, height: 40
        });
        document.regions.push({
            type: "text", source: "Page two", page: 2,
            x: 72, y: 72, width: 200, height: 30
        });
        document.regions.push({ type: "pagebreak", page: 2 });
        this.engine.evaluateDocument(document);

        const rects = Pdf.selectionRects(document, [0, 1, 4],
                                         document.mathStyles, document.textStyles);
        this.Eq(rects.length, 2, "a pagebreak is not part of a selection export");
        const groups = Pdf.selectionPages(document, [0, 1],
                                          document.mathStyles, document.textStyles);
        this.Eq(groups.length, 1);
        this.Eq(groups[0].page, 1);
        this.Eq(groups[0].indices.join(","), "0,1");
        const mathBox = Pdf.frameBox(document.regions[0], 400,
                                     document.mathStyles, document.textStyles, null);
        const plotBox = Pdf.frameBox(document.regions[1], 300,
                                     document.mathStyles, document.textStyles, null);
        const outMath = Document.frameOutsets(document.regions[0]);
        const outPlot = Document.frameOutsets(document.regions[1]);
        const left = Math.min(48 - outMath.left, 48 - outPlot.left);
        const right = Math.max(48 + mathBox.width + outMath.right,
                               48 + plotBox.width + outPlot.right);
        const top = Math.min(40 - outMath.top, 100 - outPlot.top);
        const bottom = Math.max(40 + mathBox.height + outMath.bottom,
                                100 + plotBox.height + outPlot.bottom);
        this.Check(Math.abs(groups[0].x - (left - 4)) < 1e-6 &&
                   Math.abs(groups[0].y - (top - 4)) < 1e-6 &&
                   Math.abs(groups[0].width - (right - left + 8)) < 1e-6 &&
                   Math.abs(groups[0].height - (bottom - top + 8)) < 1e-6,
                   JSON.stringify(groups[0]) + " vs " + JSON.stringify([left, top, bottom, right]));
        this.Check(groups[0].width < 380, "the unselected paragraph is left out");

        const multi = Pdf.selectionPages(document, [0, 3],
                                         document.mathStyles, document.textStyles);
        this.Eq(multi.map((g) => g.page).join(","), "1,2");
        this.Check(Pdf.selectionPages(document, [], document.mathStyles,
                                      document.textStyles).length === 0,
                   "an empty selection has no pages");

        const bitmap = Pdf.selectionBitmap(document, groups[0], 1, this.engine,
                                           document.mathStyles, document.textStyles);
        this.Eq(bitmap.Width, Math.ceil(groups[0].width));
        this.Eq(bitmap.Height, Math.ceil(groups[0].height));
        const png = Path.Join(Application.CacheDirectory, "math-selection.png");
        bitmap.Save(png);
        const pngInfo = File.Info(png);
        this.Check(pngInfo !== null && pngInfo.Size > 0 &&
                   pngInfo.Type === "image/png",
                   "the selection PNG was written");
        File.Delete(png);

        const pdf = Path.Join(Application.CacheDirectory, "math-selection.pdf");
        Pdf.writeSelectionPdf(pdf, document, groups[0], this.engine,
                              document.mathStyles, document.textStyles);
        const pdfInfo = File.Info(pdf);
        this.Check(pdfInfo !== null && pdfInfo.Size > 0,
                   "the selection PDF was written");
        File.Delete(pdf);
    }

    /* Bar and pie/doughnut charts: data, labels, hole, horizontal bars,
     * errors for a mismatch or a negative pie slice, drawing and exports. */
    testPlotBarsPie() {
        const document = this.doc();
        this.math(document, "v := [3, 1, 2]");
        this.math(document, "neg := [1, -1]");
        this.math(document, "zero := [0, 0]");
        document.regions.push({
            type: "plot", page: 1, x: 48, y: 100, width: 360, height: 220,
            curves: [{ kind: "bar", data: "v", labels: ["A", "B", "C"],
                       horizontal: true }], xmin: 0, xmax: 1
        });
        document.regions.push({
            type: "plot", page: 1, x: 48, y: 340, width: 360, height: 220,
            curves: [{ kind: "pie", data: "v", labels: ["A", "B", "C"],
                       hole: 0.4 }], xmin: 0, xmax: 1
        });
        this.engine.evaluateDocument(document);
        const parsed = Document.parse(document.toJSON());
        const barRegion = parsed.regions.find((r) =>
            r.type === "plot" && r.curves.length && r.curves[0].kind === "bar");
        const pieRegion = parsed.regions.find((r) =>
            r.type === "plot" && r.curves.length && r.curves[0].kind === "pie");
        const bar = barRegion.curves[0];
        const pie = pieRegion.curves[0];
        this.Check(bar.kind === "bar" && bar.data === "v" &&
                   bar.labels.join(",") === "A,B,C" && bar.horizontal === true,
                   JSON.stringify(bar));
        this.Check(pie.kind === "pie" && pie.data === "v" &&
                   pie.labels.join(",") === "A,B,C" && pie.hole === 0.4,
                   JSON.stringify(pie));
        this.Check(Plot.curveValue({ kind: "pie", data: "v", hole: 2 }).hole === undefined,
                   "a hole over 0.9 is dropped");

        this.Eq(Plot.curveText(bar), "bar(v)");
        this.Eq(Plot.curveText(pie), "pie(v, 0.4)");
        this.Eq(JSON.stringify(Plot.curvePieces("bar(v)")),
                JSON.stringify({ kind: "bar", data: "v" }));
        this.Eq(JSON.stringify(Plot.curvePieces("pie(v, 0.4)")),
                JSON.stringify({ kind: "pie", data: "v", hole: 0.4 }));
        this.Check(Plot.curveProblem(bar) === "" && Plot.curveProblem(pie) === "",
                   "the curve reader accepts both chart kinds");
        this.Check(Plot.chartProblem([{ kind: "bar", data: "v" },
                                      { kind: "function", f: "x" }]).indexOf("mixed") >= 0,
                   "a chart cannot be mixed with curves");
        this.Check(Plot.chartProblem([{ kind: "bar", data: "v" },
                                      { kind: "pie", data: "v" }]).indexOf("one bar or pie") >= 0,
                   "one chart per plot");

        this.Eq(Plot.chartValues({ kind: "bar", data: "v", labels: ["A", "B", "C"] },
                                 this.engine).values.join(","), "3,1,2");
        let message = "";
        try { Plot.chartValues({ kind: "bar", data: "v", labels: ["A"] }, this.engine); }
        catch (error) { message = error.message; }
        this.Check(message.indexOf("values") >= 0 && message.indexOf("labels") >= 0,
                   "a label count mismatch says both: " + message);
        message = "";
        try { Plot.chartValues({ kind: "pie", data: "neg" }, this.engine); }
        catch (error) { message = error.message; }
        this.Check(message.indexOf("non-negative") >= 0, "a negative pie slice: " + message);
        message = "";
        try { Plot.chartValues({ kind: "pie", data: "zero" }, this.engine); }
        catch (error) { message = error.message; }
        this.Check(message.indexOf("positive total") >= 0, "an empty pie: " + message);
        message = "";
        try { Plot.chartValues({ kind: "bar", data: "nothingHere" }, this.engine); }
        catch (error) { message = error.message; }
        this.Check(message.indexOf("nothingHere") >= 0, "a missing column names it: " + message);

        const barDescription = Plot.description(barRegion).join("\n");
        this.Check(barDescription.indexOf("bars horizontal") >= 0 &&
                   barDescription.indexOf("bar labels: A, B, C") >= 0,
                   barDescription);
        const pieDescription = Plot.description(pieRegion).join("\n");
        this.Check(pieDescription.indexOf("pie labels: A, B, C") >= 0 &&
                   pieDescription.indexOf("pie hole: 40%") >= 0, pieDescription);
        this.Eq(Plot.heading(barRegion), "bar(v)");
        this.Check(Latex.region(barRegion).indexOf("bar labels: A, B, C") >= 0 &&
                   Mathml.region(pieRegion).indexOf("pie hole: 40%") >= 0,
                   "the exports describe the charts");

        for (const [label, region] of [["bars", barRegion],
                                       ["pie", pieRegion]]) {
            const png = Path.Join(Application.CacheDirectory, "math-chart-" + label + ".png");
            Drawing.Save(png, 360, 220, (p, w, h) =>
                Plot.draw(p, w, h, this.engine, region.curves, region.xmin, region.xmax,
                          100, "x", "y", Plot.regionOptions(region)));
            this.Check(File.Info(png).Size > 0, label + " chart draws a PNG");
            File.Delete(png);
        }
        const bad = Path.Join(Application.CacheDirectory, "math-chart-bad.png");
        Drawing.Save(bad, 240, 140, (p, w, h) =>
            Plot.draw(p, w, h, this.engine,
                      [{ kind: "bar", data: "v", labels: ["A"] }],
                      0, 1, 20, "x", "y", {}));
        this.Check(File.Info(bad).Size > 0, "a chart with a label mismatch draws its message");
        File.Delete(bad);

        const pdf = Path.Join(Application.CacheDirectory, "math-chart-test.pdf");
        this.Check(Pdf.write(pdf, parsed, this.engine) >= 1,
                   "the charts write a PDF");
        this.Check(File.Info(pdf).Size > 0, "the chart PDF is not empty");
        File.Delete(pdf);
    }

    /* Named snapshot sets are document state: names unique, valid tags,
     * auto only when true, and the field round-trips only when present. */
    testSnapshots() {
        const document = this.doc();
        this.Eq(Document.snapshotsOf(document).length, 0);
        const normalized = Document.snapshotsValue([
            { name: "figures", targets: ["fig", "#plot", "fig", "bad#tag", ""], auto: true },
            { name: "figures", targets: ["other"] },
            { name: "", targets: ["x"] },
            { name: "empty", targets: [] },
            { name: "manual", targets: ["tab"], auto: "yes" }
        ]);
        this.Eq(normalized.length, 2);
        this.Eq(normalized[0].name, "figures");
        this.Eq(normalized[0].targets.join(","), "fig,plot");
        this.Eq(normalized[0].auto, true);
        this.Eq(normalized[1].name, "manual");
        this.Check(normalized[1].auto === undefined, JSON.stringify(normalized[1]));
        this.Eq(JSON.stringify(Document.snapshotsValue(normalized)),
                JSON.stringify(normalized));
        document.snapshots = normalized;
        const parsed = Document.parse(document.toJSON());
        this.Eq(JSON.stringify(Document.snapshotsOf(parsed)),
                JSON.stringify(normalized));
        this.Eq(document.toJSON().indexOf('"snapshots"') >= 0, true);
        const plain = Document.parse(this.doc().toJSON());
        this.Eq(Document.snapshotsOf(plain).length, 0);
        this.Check(plain.toJSON().indexOf('"snapshots"') < 0,
                   "no snapshots, no snapshots field");
    }

    /* A live table of contents: its source follows the title and headings,
     * links to their own anchors, ignores tagged regions and is saved. */
    testTableOfContents() {
        const document = this.doc();
        document.title = "Informe";
        document.regions.push({
            type: "text", style: "title", source: "Informe",
            page: 1, x: 48, y: 48, width: 450, height: 30
        });
        document.regions.push({
            type: "text", style: "heading", source: "Método",
            page: 1, x: 48, y: 100, width: 450, height: 28
        });
        document.regions.push({
            type: "math", source: "detalle := 1", tag: "detalle",
            page: 1, x: 48, y: 140, width: 450, height: 28
        });
        document.regions.push({
            type: "text", toc: true, rich: true, source: "stale",
            page: 1, x: 48, y: 180, width: 450, height: 30
        });

        this.Check(Pdf.refreshToc(document), "the contents were refreshed");
        this.Check(document.regions[3].source.indexOf("**Contents**") === 0,
                   document.regions[3].source);
        this.Check(document.regions[3].source.indexOf(
                       "[Informe](#informe)") > 0,
                   document.regions[3].source);
        this.Eq(JSON.stringify(document.regions[3].tocPages),
                "[null,1,1]");
        const tocLayout = Pdf.textLayout(document.regions[3], 450,
                                         document.textStyles);
        this.Eq(tocLayout.blocks.length, 3);
        this.Eq(tocLayout.blocks[0].tocPage, null);
        this.Eq(tocLayout.blocks[1].tocPage, 1);
        this.Check(document.regions[3].source.indexOf("detalle") < 0,
                   "a tag is not an entry");
        this.Check(document.regions[3].height > 30,
                   "the contents region follows its lines");
        const tocSource = document.regions[3].source;

        const parsed = Document.parse(document.toJSON());
        this.Eq(parsed.regions[3].toc, true);
        this.Eq(parsed.regions[3].source, tocSource);

        /* A heading edit renames its anchor, and a tag stays out of the
         * contents. */
        document.regions[1].source = "Nuevo método";
        Pdf.refreshToc(document);
        this.Check(document.regions[3].source.indexOf(
                       "[Nuevo método](#nuevo-metodo)") > 0,
                   document.regions[3].source);
        this.Check(document.regions[3].source.indexOf("detalle") < 0,
                   "a tagged region that is not a heading is not an entry");

        const options = Pdf.exportOptions(document);
        const destinations = options.Links.map((link) => link.Dest || "");
        this.Check(destinations.indexOf("informe") >= 0,
                   "the title entry is a link");
        this.Check(destinations.indexOf("nuevo-metodo") >= 0,
                   "the heading entry is a link");

        document.regions[3].tocTitle = "Índice";
        Pdf.refreshToc(document);
        this.Check(document.regions[3].source.indexOf("**Índice**") === 0,
                   document.regions[3].source);
        document.regions[3].tocTitle = "";
        Pdf.refreshToc(document);
        this.Check(document.regions[3].source.indexOf("**") < 0,
                   "an empty title hides the heading");

        const empty = this.doc();
        empty.regions.push({
            type: "text", toc: true, tocTitle: "Contenido", rich: true,
            source: "", page: 1, x: 48, y: 48, width: 450, height: 30
        });
        Pdf.refreshToc(empty);
        this.Eq(empty.regions[0].source,
                "**Contenido**\n[Test](#title)");
        this.Eq(JSON.stringify(empty.regions[0].tocPages), "[null,1]");
        const custom = Document.parse(empty.toJSON());
        this.Eq(custom.regions[0].tocTitle, "Contenido");
    }

    /* A paper's own facts in the PDF: metadata, a bookmark per title/heading,
     * and the external, bookmark and page links a paragraph carries. */
    testPdfMetadataAndLinks() {
        const document = this.doc();
        document.title = "Informe de cálculo";
        document.author = "Matías";
        document.subject = "Examen";
        document.keywords = "cálculo, examen";
        document.regions.push({
            type: "text", source: "Informe de cálculo", style: "title",
            align: "left", rich: false, page: 1, x: 48, y: 70,
            width: 450, height: 30
        });
        document.regions.push({
            type: "text", source: "Método", style: "heading",
            align: "left", rich: false, page: 1, x: 48, y: 120,
            width: 450, height: 28
        });
        document.regions.push({
            type: "text",
            source: "Ver [el sitio](https://example.com) y [el método](#metodo),\n" +
                    "la [página 2](#page:2), [el detalle](#detalle) y [nada](#falta).",
            style: "body", align: "left", rich: true,
            page: 1, x: 48, y: 155, width: 450, height: 80
        });
        document.regions.push({
            type: "text", source: "Segunda página", style: "heading",
            align: "left", rich: false, page: 2, x: 48, y: 70,
            width: 450, height: 28
        });
        document.regions.push({
            type: "math", source: "detalle := 1", tag: "detalle",
            page: 2, x: 48, y: 110, width: 450, height: 28
        });

        const parsed = Document.parse(document.toJSON());
        this.Eq(parsed.author, "Matías");
        this.Eq(parsed.subject, "Examen");
        this.Eq(parsed.keywords, "cálculo, examen");
        this.Eq(parsed.regions[4].tag, "detalle");
        this.Eq(Document.tagValue(" #Intro "), "Intro");
        this.Eq(Document.tagValue("a'b"), "");
        this.Eq(Document.tagValue("#page:2"), "");
        this.Eq(Document.regionKey(parsed.regions[4]),
                Document.regionKey({ type: "math", source: "detalle := 1" }));
        this.Eq(Document.documentTags(parsed).join(","), "detalle");
        this.Eq(Document.taggedRegions(parsed, "detalle").join(","), "4");

        const used = {};
        this.Eq(Pdf.anchorName("Método", used), "metodo");
        this.Eq(Pdf.anchorName("Método", used), "metodo-2");

        const options = Pdf.exportOptions(document);
        this.Eq(options.Metadata.Title, "Informe de cálculo");
        this.Eq(options.Metadata.Author, "Matías");
        this.Eq(options.Metadata.Subject, "Examen");
        this.Eq(options.Metadata.Keywords, "cálculo, examen");
        this.Eq(options.Metadata.Creator, "Bintana Math Papper");
        this.Eq(options.Outline.length, 3);
        this.Eq(options.Outline[0].Title, "Informe de cálculo");
        this.Eq(options.Outline[1].Title, "Método");
        this.Eq(options.Outline[2].Page, 2);
        this.Eq(options.Destinations[1].Name, "metodo");
        this.Eq(options.Destinations[1].Page, 1);
        this.Eq(options.Destinations[3].Name, "detalle");
        this.Eq(options.Destinations[3].Page, 2);

        let uri = null, dest = null, page = null, tag = null;
        for (let i = 0; i < options.Links.length; i++) {
            const link = options.Links[i];
            if (link.Uri)
                uri = link;
            else if (link.Dest === "detalle")
                tag = link;
            else if (link.Dest)
                dest = link;
            else if (link.ToPage)
                page = link;
        }
        this.Check(uri !== null, "the external link is an annotation");
        this.Eq(uri.Uri, "https://example.com");
        this.Check(dest !== null, "the bookmark link is an annotation");
        this.Eq(dest.Dest, "metodo");
        this.Check(tag !== null, "the tag link is an annotation");
        this.Check(page !== null, "the page link is an annotation");
        this.Eq(page.ToPage, 2);
        this.Eq(options.Links.length, 4);

        const mixed = this.doc();
        mixed.regions.push({
            type: "text", rich: true, style: "body", page: 1,
            x: 48, y: 200, width: 450, height: 40,
            source: "[malo](file:///etc/passwd) y [bueno](https://example.com)"
        });
        const mixedLinks = Pdf.exportOptions(mixed).Links;
        let unsafe = 0, safe = 0;
        for (let i = 0; i < mixedLinks.length; i++) {
            const target = mixedLinks[i].Uri || "";
            if (target.indexOf("file:") === 0)
                unsafe++;
            else if (target === "https://example.com")
                safe++;
        }
        this.Eq(unsafe, 0, "a file: link is not an annotation");
        this.Check(safe > 0, "the https link beside it is");

        const path = Path.Join(Application.CacheDirectory,
                               "math-papper-metadata-test.pdf");
        const pages = Pdf.write(path, document, this.engine);
        this.Check(pages >= 1, "the paper with links has a page");
        this.Check(File.Info(path).Size > 0, "the paper with links was written");
        File.Delete(path);
    }

    /* A link to another paper is a relative `.mpaper` path, optionally with
     * `#page:N` or `#tag`; the PDF leaves it as text, the app opens it. */
    testPaperLinks() {
        const plain = Document.paperLink("other.mpaper");
        this.Eq(plain.path, "other.mpaper");
        this.Eq(plain.fragment, "");
        this.Eq(plain.page, 0);
        const page = Document.paperLink("sub/other.mpaper#page:3");
        this.Eq(page.path, "sub/other.mpaper");
        this.Eq(page.page, 3);
        const tag = Document.paperLink("other.mpaper#detalle");
        this.Eq(tag.fragment, "#detalle");
        this.Eq(tag.page, 0);
        this.Eq(Document.paperLink("#detalle"), null);
        this.Eq(Document.paperLink("https://example.com/other.mpaper"), null);
        this.Eq(Document.paperLink("/tmp/other.mpaper"), null);
        this.Eq(Document.paperLink("other.mpaper#page:0"), null);
        this.Eq(Document.paperLink("other.txt"), null);

        const source = "Abre [el otro](other.mpaper) y [la segunda](other.mpaper#page:2), " +
                       "[detalle](other.mpaper#detalle) y [web](https://example.com).";
        const model = Rich.parse(source, true);
        this.Eq(model.links.map((link) => link.target).join("|"),
                "other.mpaper|other.mpaper#page:2|other.mpaper#detalle|https://example.com");
        this.Eq(Rich.serialize(model, true), source);

        const document = this.doc();
        document.regions.push({
            type: "text", rich: true, source: source, page: 1,
            x: 48, y: 100, width: 450, height: 60
        });
        const links = Pdf.exportOptions(document).Links;
        this.Eq(links.length, 1, "only the web link is a PDF annotation");
        this.Eq(links[0].Uri, "https://example.com");
        const path = Path.Join(Application.CacheDirectory,
                               "math-papper-paper-links-test.pdf");
        const pages = Pdf.write(path, document, this.engine);
        this.Check(pages >= 1, "the paper with a paper link exports a page");
        this.Check(File.Info(path).Size > 0, "the paper with a paper link was written");
        File.Delete(path);
    }

    /* Broken links are warnings, not region errors: internal tags, heading
     * anchors and pages, and relative paper links with their pages and tags. */
    testLinkProblems() {
        const target = this.doc();
        target.regions.push({
            type: "text", style: "title", source: "Target", page: 1,
            x: 48, y: 48, width: 400, height: 30
        });
        target.regions.push({
            type: "math", source: "detalle := 1", tag: "detalle", page: 2,
            x: 48, y: 80, width: 200, height: 28
        });
        const document = this.doc();
        document.regions.push({
            type: "text", style: "title", source: "Title", page: 1,
            x: 48, y: 40, width: 400, height: 30
        });
        document.regions.push({
            type: "text", style: "heading", source: "Método", page: 1,
            x: 48, y: 80, width: 400, height: 28
        });
        document.regions.push({
            type: "math", source: "x := 1", tag: "detalle", page: 1,
            x: 48, y: 120, width: 200, height: 28
        });
        document.regions.push({
            type: "text", rich: true, page: 1, x: 48, y: 160, width: 480,
            height: 60,
            source: "[metodo](#metodo) [title](#title) [tag](#detalle) " +
                    "[page](#page:1) [web](https://example.com) " +
                    "[mail](mailto:a@b.test) [paper](other.mpaper) " +
                    "[ppage](other.mpaper#page:2) [ptag](other.mpaper#detalle)"
        });
        document.regions.push({
            type: "text", rich: true, page: 1, x: 48, y: 230, width: 480,
            height: 80,
            source: "[missing](#nope) [bad page](#page:9) [scheme](ftp://x) " +
                    "[absent](absent.mpaper) [bad ppage](other.mpaper#page:7) " +
                    "[bad ptag](other.mpaper#nope)"
        });
        const options = {
            paperExists: (path) => path === "other.mpaper",
            paperDocument: (path) => path === "other.mpaper" ? target : null
        };
        const problems = Document.linkProblems(document, options);
        this.Check(!problems.has(3), "valid links produce no warning");
        const broken = problems.get(4) || "";
        for (const targetText of ["#nope", "#page:9", "ftp://x",
                                  "absent.mpaper", "other.mpaper#page:7",
                                  "other.mpaper#nope"])
            this.Check(broken.indexOf(targetText) >= 0,
                       "broken link warning names " + targetText + ": " + broken);
        this.Check(broken.indexOf("https://example.com") < 0 &&
                   broken.indexOf("mailto:") < 0 &&
                   broken.indexOf("other.mpaper#page:2") < 0,
                   "valid targets are not named: " + broken);

        const missing = Document.linkProblems(document, {
            paperExists: () => false,
            paperDocument: () => null
        }).get(3) || "";
        this.Check(missing.indexOf("other.mpaper") >= 0,
                   "a missing paper is reported: " + missing);
        const unreadable = Document.linkProblems(document, {
            paperExists: () => true,
            paperDocument: () => null
        }).get(3) || "";
        this.Check(unreadable.indexOf("other.mpaper") >= 0,
                   "an unreadable paper is reported: " + unreadable);
    }

    /* Malformed fragments, invalid schemes, linked-story slices and a
     * heading fragment in an unplaced target are checked as link warnings. */
    testLinkEdgeCases() {
        this.Eq(Document.paperLink("other.mpaper#page:0"), null);
        this.Eq(Document.paperLink("other.mpaper#page:abc"), null);
        this.Eq(Document.paperLink("other.mpaper#"), null);
        this.Eq(Document.paperLink("other.mpaper#page:2#x"), null);
        this.Eq(Document.paperLink("/other.mpaper"), null);
        this.Eq(Document.paperLink("ftp://x/other.mpaper"), null);
        this.Eq(Document.paperLink("https://x/other.mpaper"), null);
        const upper = Document.paperLink("Other.MPAPER#page:2");
        this.Check(upper && upper.path === "Other.MPAPER" && upper.page === 2,
                   JSON.stringify(upper));
        const tag = Document.paperLink("other.mpaper#a tag");
        this.Check(tag && tag.fragment === "#a tag", JSON.stringify(tag));

        const document = this.doc();
        document.regions.push({
            type: "text", rich: true, page: 1, x: 48, y: 60, width: 450,
            height: 80,
            source: "[zero](#page:0) [abc](#page:abc) [blank](#) " +
                    "[ftp](ftp://x) [file](file:///tmp/a) [okpage](#page:1)"
        });
        const warnings = Document.linkProblems(document).get(0) || "";
        for (const target of ["#page:0", "#page:abc", "#", "ftp://x",
                              "file:///tmp/a"])
            this.Check(warnings.indexOf(target) >= 0,
                       "malformed target named: " + target + " in " + warnings);
        this.Check(warnings.indexOf("#page:1") < 0,
                   "a valid page is not warned: " + warnings);

        /* A link in the continuation frame of a linked story is still
         * checked through the resolved slice. */
        const story = this.doc();
        const long = [];
        for (let i = 0; i < 12; i++)
            long.push("Line " + (i + 1) + " of a story that flows.");
        long.push("A [roto](#no-existe) at the end.");
        story.regions.push({
            type: "text", rich: false, page: 1, x: 48, y: 60, width: 160,
            height: 48, source: long.join("\n")
        });
        story.regions.push({
            type: "text", rich: false, page: 2, x: 48, y: 60, width: 160,
            height: 40, source: ""
        });
        TextFlow.link(story, 0, 1);
        TextFlow.resolve(story);
        const linked = Document.linkProblems(story);
        this.Check(linked.has(1) && linked.get(1).indexOf("#no-existe") >= 0,
                   JSON.stringify(Array.from(linked.entries())));
        this.Check(!linked.has(0), "the head frame has no warning of its own");

        /* A heading fragment in an unplaced flow target is not falsely
         * called broken when the target has a heading. */
        const target = this.doc();
        target.regions.push({ type: "text", style: "title", source: "Target" });
        target.regions.push({ type: "text", style: "heading",
                              source: "Conclusión" });
        const cross = this.doc();
        cross.regions.push({
            type: "text", rich: true, page: 1, x: 48, y: 60, width: 450,
            height: 40, source: "[fin](other.mpaper#conclusion)"
        });
        const crossWarn = Document.linkProblems(cross, {
            paperExists: () => true,
            paperDocument: () => target
        }).get(0) || "";
        this.Check(crossWarn.indexOf("#conclusion") < 0,
                   "an unplaced target's heading is not false warning: " + crossWarn);
    }

    /* examples/getting-started.mpaper: a guided tour that evaluates and
     * links every other shipped example by its relative .mpaper path. */
    testGettingStartedExample() {
        const dir = Path.Join(Application.Directory, "..", "examples");
        const path = Path.Join(dir, "getting-started.mpaper");
        const document = Document.parse(File.Load(path));
        this.engine.evaluateDocument(document);
        const math = document.regions.filter((region) => region.type === "math");
        this.Check(math.length >= 7, String(math.length));
        for (const region of math)
            this.Eq(region.error, "", region.source);
        const result = (source) => {
            const region = math.find((item) => item.source === source);
            return String(region ? region.result : "");
        };
        this.Check(result("weight =").indexOf("19.62 N") >= 0, result("weight ="));
        this.Check(result("energy =").indexOf("58.86 J") >= 0, result("energy ="));
        this.Eq(result("minimize(x^2 + y^2, [x, y], x + y = 2) ="), "[1  1]");

        const names = Directory.List(dir, "*.mpaper")
            .map((item) => Path.Name(item))
            .filter((name) => name !== "getting-started.mpaper")
            .sort();
        const linked = [];
        let linkCount = 0;
        for (const region of document.regions) {
            if (region.type !== "text")
                continue;
            const model = Rich.parse(region.source || "", region.rich);
            for (const link of model.links || []) {
                const paper = Document.paperLink(link.target);
                if (!paper)
                    continue;
                linkCount++;
                this.Check(File.Exists(Path.Join(dir, paper.path)),
                           "the Getting started link exists: " + paper.path);
                if (linked.indexOf(paper.path) < 0)
                    linked.push(paper.path);
            }
        }
        this.Check(linkCount >= 15, "Getting started has " + linkCount + " example links");
        this.Eq(linked.sort().join(","), names.join(","));
        const pdf = Path.Join(Application.CacheDirectory,
                              "math-getting-started.pdf");
        const pages = Pdf.write(pdf, document, this.engine);
        this.Check(pages >= 2, "Getting started exports pages: " + pages);
        this.Check(File.Info(pdf).Size > 1000, "Getting started PDF has content");
        File.Delete(pdf);
    }

    /* A quantity literal is a unit, a lone letter is a variable; units the
     * engine can treat as constant factors are renamed, and the ones in a
     * limit, a function, an exponent or a solve are refused. */
    testStepUnits() {
        const names = (source, defined) =>
            StepSource.unitNames(source, defined).names.join(",");
        const error = (source) => StepSource.unitNames(source).error;
        const place = (source) => StepSource.unitNames(source).place;
        this.Eq(names("3 m/s^2 * x^2"), "m,s");
        this.Eq(names("diff(3 m/s^2 * x^2, x)"), "m,s");
        this.Eq(names("integrate(3 m*x, 0, 1, x)"), "m");
        this.Eq(names("diff(x^2, x)"), "", "a lone letter is not a unit");
        this.Eq(names("diff(3 m * x, x)", new Set(["m"])), "",
               "a paper definition is not a unit");

        this.Eq(error("integrate(3 m*x, 0 m, 1, x)"), "limits");
        this.Eq(place("integrate(3 m*x, 0 m, 1, x)"), "definite integral's limits");
        this.Eq(place("limit(3 m*x, 0 m, x)"), "limit's point");
        this.Eq(place("sum(3 m*n, 0 m, 2, n)"), "sum's bounds");
        this.Eq(error("diff(sin(3 m * x), x)"), "function");
        this.Eq(place("diff(sin(3 m * x), x)"), "sin()");
        this.Eq(place("diff(cos(3 m * x), x)"), "cos()");
        this.Eq(error("diff(x^(3 m), x)"), "exponent");
        this.Eq(error("solve(3 m = x, x)"), "solve");
        this.Eq(error("2 kg * 3 m/s^2"), "operation");

        const renamed = StepSource.renameUnits("3 m/s^2 * x^2", ["m", "s"]);
        this.Check(renamed.text.indexOf("btaunit0") >= 0 &&
                   renamed.text.indexOf("btaunit1") >= 0, renamed.text);
        this.Eq(StepSource.restoreUnits(renamed.text, renamed.safe),
                MathAst.source(MathAst.parse("3 m/s^2 * x^2")),
                "the units come back as the paper wrote them");
    }

    /* The names a chain treats as parameters, and those it may quietly
     * assume a condition about (a divisor, an exponent, a logarithm, a
     * bound, a symbolic solve, a sum to infinity). */
    testStepParameters() {
        const names = (source, defined) =>
            StepSource.parameters(source, defined).join(",");
        this.Eq(names("integrate(1/(a^2+x^2),x)"), "a");
        this.Eq(names("diff(x*y,x)"), "y");
        this.Eq(names("diff(x^2*sin(a*x),x)"), "a");
        this.Eq(names("solve(a*x=1,x)"), "a");
        this.Eq(names("diff(pi*x,x)"), "");
        this.Eq(names("factor(x^2-a^2)"), "");
        this.Eq(names("diff(atan(x/a),x)", new Set(["a"])), "",
               "a paper definition is not a parameter");

        const conditions = (source, defined) =>
            StepSource.conditions(source, defined).join(",");
        this.Eq(conditions("integrate(1/(a^2+x^2),x)"), "a");
        this.Eq(conditions("subst(diff(atan(x/a),x),x,0)"), "a");
        this.Eq(conditions("solve(a*x=1,x)"), "a");
        this.Eq(conditions("sum(x^n,n,0,+infinity)"), "x");
        this.Eq(conditions("integrate(x^2,x,a,1)"), "",
               "a polynomial over a parameter bound is not a condition");
        this.Eq(conditions("integrate(integrate(x*y,y,0,x),x,0,1)"), "",
               "nor is a variable bound over a product");
        this.Eq(conditions("diff(x*y,x)"), "",
               "a product by a parameter is not a condition");
        this.Eq(conditions("diff(x^2*sin(a*x),x)"), "",
               "nor is a parameter inside sin");
        this.Eq(conditions("integrate(1/(a^2+x^2),x)", new Set(["a"])), "",
               "a definition removes the condition");
    }

    /* An assumption for Show steps is written `assuming(a != 0, formula)`;
     * its comparisons are checked, the formula inside is what the region
     * evaluates, and a stated parameter settles the condition on it. */
    testStepAssumptions() {
        const parsed = StepSource.assumptions(
            "assuming(a != 0, integrate(1/(a^2+x^2), x))");
        this.Eq(parsed.error, "");
        this.Eq(parsed.conditions.join("|"), "a != 0");
        this.Check(parsed.source.indexOf("integrate(") === 0, parsed.source);
        this.Eq(StepSource.conditions(parsed.source, null).join(","), "a");
        this.Eq(StepSource.missingConditions(["a"], parsed.conditions).join(","), "");
        this.Eq(StepSource.missingConditions(["a", "b"], parsed.conditions).join(","), "b");
        const several = StepSource.assumptions(
            "assuming(a > 0, b <= 2, integrate(x, x))");
        this.Eq(several.error, "");
        this.Eq(several.conditions.join("|"), "a > 0|b <= 2");
        this.Eq(StepSource.assumptions("assuming(a > 0, assuming(a != 0, x))").conditions.join("|"),
                "a > 0|a != 0");
        this.Eq(StepSource.conditionEngine("a ≠ 0"), "a != 0");
        this.Eq(StepSource.assumptions("integrate(x, x)").conditions.length, 0,
                "a formula without assuming is unchanged");
        this.Check(StepSource.assumptions("assuming(a > 0)").error !== "",
                   "assuming needs a formula");
        this.Check(StepSource.assumptions("assuming(a + 1, x)").error !== "",
                   "an assumption is a comparison");
        this.Check(StepSource.assumptions("assuming(2 > 1, x)").error !== "",
                   "an assumption needs a parameter");
        this.Check(StepSource.assumptions("assuming(abs(a) > 0, x)").error !== "",
                   "an assumption takes arithmetic, not calls");
        this.Check(StepSource.assumptions("diff(assuming(a > 0, x), x)").error !== "",
                   "assuming wraps a whole formula");
        this.Check(StepSource.engine("assuming(a > 0, x)") === null,
                   "the engine never sees assuming");

        const document = this.doc();
        this.math(document, "assuming(a > 0, integrate(1/(a^2+x^2), x)) =");
        this.math(document, "assuming(x + 1, integrate(x, x)) =");
        this.engine.evaluateDocument(document);
        const r = document.regions;
        this.Eq(r[0].error, "");
        this.Check(r[0].result.indexOf("atan(") >= 0 &&
                   r[0].result.indexOf("a") >= 0, r[0].result);
        this.Check(r[1].error.indexOf("comparison") >= 0, r[1].error);
    }

    /* The step engine's math lines: the paper reads one when MathAst can
     * parse it, and refuses the notation the paper does not have (a ± root, a
     * series' ..., a GiAC unit) instead of drawing it wrong. */
    testStepSources() {
        const step = "diff(x^2*sin(x), x)=(diff(x^2, x)*sin(x)+x^2*diff(sin(x), x))";
        const source = StepSource.source(step);
        this.Check(source !== null, "a derivative step is readable");
        this.Check(MathAst.parse(source) !== null, source);
        this.Check(StepSource.source("integrate(x*sin(x),x)=(-x*cos(x)+integrate(cos(x),x))") !== null,
                   "an integral step is readable");
        this.Check(StepSource.source("x^2+1") !== null, "a plain expression is readable");
        this.Check(StepSource.source("x=(-5±sqrt(1))/2") === null, "a ± root is refused");
        this.Check(StepSource.source("integrate(3_m/s^2*x^2,x)") === null, "a GiAC unit is refused");
        this.Check(StepSource.source("order_size(x)") === null, "the series' order is refused");
        this.Check(StepSource.source("a=b=c") === null, "a chain of equal signs is refused");
        const facts = StepSource.clauses("(-2)*(-3)=6,(-2)+(-3)=-5");
        this.Check(facts !== null && facts.length === 2, "two facts split");
        this.Check(StepSource.clauses("x=(-5±1)/2") === null, "a clause with ± is refused");
        /* The engine writes GiAC's orders; the paper reads and evaluates its
         * own, so a definite integral's bounds come before its variable. */
        const paperOrder = (line, expected) =>
            StepSource.source(line) === MathAst.source(MathAst.parse(expected));
        this.Check(paperOrder("integrate(x^2,x,0,1)=(1/3)",
                              "integrate(x^2, 0, 1, x) = (1/3)"),
                   "a definite integral is written in the paper's order");
        this.Check(paperOrder("integrate(integrate(x^2-y,y,x,2x),x,1,2)=(1/3)",
                              "integrate(integrate(x^2-y, x, 2x, y), 1, 2, x) = (1/3)"),
                   "a nested integral too");
        this.Check(paperOrder("limit(sin(x)/x,x,0)=1", "limit(sin(x)/x, 0, x) = 1"),
                   "a limit in the paper's order");
        this.Check(paperOrder("subst(diff(x^3,x,2),x,1)=6",
                              "diff(x^3, x, 2, 1) = 6"),
                   "a derivative at a point is the paper's diff");
        this.Check(paperOrder("integrate(exp(-x),x,0,infinity)=1",
                              "integrate(exp(-x), 0, ∞, x) = 1"),
                   "infinity is the paper's ∞");
        this.Check(paperOrder("integrate(sin(x),x,0,pi)=2",
                              "integrate(sin(x), 0, π, x) = 2"),
                   "pi is the paper's π");
    }

    /* GiAC takes the paper's calculus with the variable second, reads a
     * fourth diff argument as a nested call, and does not know arctan; the
     * adapter rewrites each call before the engine sees it, and refuses the
     * operations the paper solves itself. */
    /* giac-flow's warning codes: a condition a right answer holds under is
     * a note, once per code; a choice the engine did not prove asks the
     * paper's agreement; an unknown code and GiAC's text are not read. */
    testStepWarnings() {
        const none = StepSource.warnings(undefined);
        this.Eq(none.notes.length, 0);
        this.Eq(none.unproved, "");
        const abs = StepSource.warnings([
            { code: "constant-sign", text: "Warning, integration of abs or sign ..." },
            { code: "constant-sign", text: "the same code again" }]);
        this.Eq(abs.notes.length, 1, "one note per code");
        this.Check(abs.notes[0].indexOf("abs or sign") >= 0, abs.notes[0]);
        this.Eq(abs.unproved, "");
        const root = StepSource.warnings([
            { code: "assumption", text: "Warning, assuming x>0" },
            { code: "root-choice", text: "Warning, choosing root of [1,0,-4,0,%%%{4,[4]%%%}]" }]);
        this.Eq(root.notes.length, 1);
        this.Check(root.unproved.indexOf("chose a root") >= 0, root.unproved);
        this.Check(root.unproved.indexOf("%%%") < 0, "GiAC's text is never shown");
        for (const code of ["root-sign", "unchecked-solutions", "approximate"])
            this.Check(StepSource.warnings([{ code: code, text: "" }]).unproved !== "", code);
        const unknown = StepSource.warnings([{ code: "other", text: "Warning, ..." },
                                             { code: "a-later-code" }, null, "text"]);
        this.Eq(unknown.notes.length + unknown.unproved.length, 0,
                "an unknown code is neither a note nor a refusal");
        for (const key in StepSource.warningNotes)
            this.Check(StepSource.warningNotes[key].length <= 110, key + " fits one line");
        for (const key in StepSource.warningChoices)
            this.Check(StepSource.warnings([{ code: key }]).unproved.length <= 110,
                       key + " fits one line");
    }

    /* The engine's answer is checked against the paper's own: a slip
     * that sent it another problem is caught, an antiderivative may differ
     * by a constant, and what cannot be told is not refused. */
    testStepAgreement() {
        const derivative = "cos(x) ⋅ x² + 2 ⋅ sin(x) ⋅ x";
        this.Eq(StepSource.agrees(derivative, "2*x*sin(x)+x^2*cos(x)", null), true);
        this.Eq(StepSource.agrees(derivative,
                    "2*(cos(x)*ln(x)+sin(x)/x)*x^(2*sin(x))", null), false,
                "the derivative of x^(2 sin(x)) is another problem's");
        const antiderivative = "e^x ⋅ x − e^x + C";
        this.Eq(StepSource.agrees(antiderivative, "x*exp(x)-exp(x)+5", null), true);
        this.Eq(StepSource.agrees(antiderivative, "x*exp(x)", null), false);
        this.Eq(StepSource.agrees("1 ∕ 3 ≈ 0.3333333333", "1/3", null), true);
        this.Eq(StepSource.agrees("1 ∕ 3 ≈ 0.3333333333", "1/2", null), false);
        this.Eq(StepSource.agrees("2", "x+1...", null), null, "unreadable");
        /* a constant keeps its value: the engine's symbol against the
         * paper's number */
        this.Eq(StepSource.agrees("(196133 ∕ 20000)t m ∕ s²", "ℊ*2*t/2", null),
                true, "diff(ℊ t^2/2, t)");
        this.Eq(StepSource.agrees("(196133 ∕ 20000)t m ∕ s²", "ℊ*t^2/2", null),
                false, "another answer, units and all");
        this.Eq(StepSource.agrees("z = 2x + 4y − 5", "z=(2*x+4*y-5)", null), true,
                "an explicit tangent plane's relation");
        this.Eq(StepSource.agrees("2x + 4y + 6z = 28", "2*x+4*y+6*z=28", null), true,
                "an implicit tangent plane's relation");
    }

    /* Show steps for the worked operations dirderiv and tangentplane: the
     * paper's Worked layer writes the chain, every line is the paper's
     * source, and the answer agrees with the paper's own result. */
    testStudentSteps() {
        const dir = "dirderiv(x^2 + y^2, [x, y], [1, 2], [3, 4])";
        const plane = "tangentplane(x^2 + y^2, [x, y], [1, 2])";
        const implicit = "tangentplane(x^2 + y^2 + z^2 = 14, [x, y, z], [1, 2, 3])";
        this.Check(Worked.handles(dir), "the worked layer has dirderiv");
        this.Check(Worked.handles(plane), "the worked layer has tangentplane");
        this.Check(!Worked.handles("implicitdiff(x^2 + y^2 = 25, x, y)"),
                   "the core implicitdiff keeps its own steps");
        this.Check(Worked.handles("implicitdiff(x^2 + y^2 = 25, x, y, [3, 4])"),
                   "the point form of implicitdiff is worked here");
        this.Check(StepSource.engine(dir) !== null, "the step engine keeps dirderiv syntax");
        this.Check(StepSource.engine(plane) !== null, "the step engine keeps tangentplane syntax");
        if (!Symbolic.Available) {
            this.Check(true, "no GiAC");
            return;
        }
        const r = Worked.steps(dir);
        this.Check(r && r.ok && r.steps.length >= 4, "dirderiv has steps");
        this.Eq(r.steps[0].title, "Gradient at the point");
        this.Check(StepSource.agrees("4.4", r.answer, null) === true,
                   "the worked dirderiv answer agrees: " + r.answer);
        for (const step of r.steps)
            this.Check(StepSource.source(step.math) !== null,
                       "readable step: " + step.math);
        const p = Worked.steps(plane);
        this.Check(p && p.ok && p.steps.length >= 3, "the explicit plane has steps");
        this.Check(StepSource.agrees("z = 2x + 4y − 5", p.answer, null) === true,
                   "the explicit plane's answer agrees: " + p.answer);
        const i = Worked.steps(implicit);
        this.Check(i && i.ok && i.steps.length >= 3, "the implicit plane has steps");
        this.Check(StepSource.agrees("2x + 4y + 6z = 28", i.answer, null) === true,
                   "the implicit plane's answer agrees: " + i.answer);
        for (const step of p.steps.concat(i.steps))
            this.Check(StepSource.source(step.math) !== null,
                       "readable plane step: " + step.math);
        for (const source of [
            "linearize(x^2 + y^2, [x, y], [1, 2])",
            "distance([0, 0], [3, 4])",
            "completesquare(x^2 + 4*x + 1, x)",
            "rref([1, 2; 3, 4])",
            "implicitdiff(x^2 + y^2 = 25, x, y, [3, 4])",
            "multiintegrate(x*y, [x, 0, 1], [y, 0, x])",
            "multiintegrate(6 - r^2 - r, [θ, 0, π/2], [r, 0, 2], polar)",
            "multiintegrate(z^2, [θ, 0, 2π], [φ, 0, π], [ρ, 0, 1], spherical)",
            "averagevalue(x*y, [x, 0, 1], [y, 0, 2])",
            "centerofmass(1, [x, 0, 1], [y, 0, 1])",
            "surfacearea(1, [x, 0, 1], [y, 0, 1])",
            "lagrange(x*y, x + y = 4)",
            "relatedrates(A = b*h, [b = 2, h = 3], [diff(b, t) = 1, diff(h, t) = 0], A)",
            "errorprop(x*y, [x, y], [10, 20], [0.1, 0.2])",
            "line([1, 2], [4, 6])",
            "linedir([1, 2], [3, 4])",
            "plane([0, 0, 0], [1, 0, 0], [0, 1, 0])",
            "planen([0, 0, 0], [1, 0, 0])",
            "lineeq([1, 2], [4, 6])",
            "lineeqd([1, 2], [3, 4])",
            "planeeq([1, 2, 3], [1, 1, 1])",
            "distpointline([0, 1], linedir([0, 0], [1, 0]))",
            "distpointplane([1, 1, 1], planen([0, 0, 0], [1, 0, 0]))",
            "distlines(linedir([0, 0, 0], [1, 0, 0]), linedir([0, 1, 0], [0, 0, 1]))",
            "projectpointline([2, 3], linedir([0, 0], [1, 0]))",
            "projectpointplane([2, 3, 4], planen([0, 0, 0], [0, 0, 1]))",
            "intersectlineplane(linedir([0, 0, 1], [0, 0, 1]), planen([0, 0, 0], [0, 0, 1]))",
            "eigenvectors([2, 1; 0, 3])",
            "gramschmidt([1, 0; 1, 1])",
            "columnspace([1, 2; 2, 4])",
            "rowspace([1, 2; 2, 4])",
            "partialfractions((x + 1)/(x^2 - 1), x)",
            "trigexpand(cos(x + y))",
            "correlation([1, 2, 3], [2, 4, 6])",
            "normalpdf(0)",
            "normalcdf(1.96)",
            "binomialpdf(2, 5, 0.3)",
            "trapezoid(x^2, 0, 1, 2)",
            "simpson(x^2, 0, 1, 2)",
            "separable(diff(y, x) = x*y)",
            "firstorderlinear(diff(y, x) + y = e^x)",
            "secondorder(diff(y, x, 2) + y = 0)",
            "byundeterminedcoefficients(diff(y, x, 2) - 3diff(y, x) + 2y = x)",
            "byvariationofparameters(diff(y, x, 2) + y = x^2)",
            "cauchyEuler(x^2*diff(y, x, 2) + x*diff(y, x) - y = 0)",
            "bylaplacetransform(diff(y, x, 2) + y = 0, [1, 0])",
            "byseries(diff(y, x) = y, 1, 4)",
            "reduceorder(diff(y, x, 2) - y = 0, e^x)",
            "covariance([1, 2, 3], [2, 4, 6])",
            "skewness([1, 2, 3])",
            "kurtosis([1, 2, 3])",
            "quartile([1, 2, 3, 4], 1)",
            "percentile([1, 2, 3, 4], 25)",
            "mode([1, 2, 2, 3])",
            "binomialcdf(2, 5, 0.3)",
            "normalquantile(0.975)",
            "bisection(x^2 - 2, 1, 2, 10)",
            "brent(x^2 - 2, 1, 2, 10)",
            "newton(x^2 - 2, 2, 5)",
            "secant(x^2 - 2, 1, 2, 6)",
            "broyden([x^2 + y^2 - 4, x - y], [x, y], [2, 1], 10)",
            "neldermead((x - 1)^2 + (y - 2)^2, [x, y], [0, 0], 80)",
            "interpolate([0, 1; 1, 3; 2, 7], 3)",
            "euler(y, 0, 1, 1, 2)",
            "rungekutta(y, 0, 1, 1, 1)",
            "lu([2, 1; 4, 3])",
            "qr([1, 1; 1, 0])",
            "studenttpdf(0, 5)",
            "studenttcdf(2, 5)",
            "studenttquantile(0.975, 5)",
            "chisquarepdf(2, 4)",
            "chisquarecdf(2, 4)",
            "chisquarequantile(0.95, 4)",
            "binomialquantile(0.5, 5, 0.3)",
            "frequencytable([1, 2, 2, 3])",
            "ztest([1, 2, 3], 2, 1)",
            "ttest([1, 2, 3], 2)",
            "chi2test([10, 20], [15, 15])",
            "poissonpdf(2, 3)",
            "poissoncdf(2, 3)",
            "poissonquantile(0.5, 3)",
            "ttest2([1, 2, 3], [2, 3, 4])",
            "chi2independence([10, 20; 30, 40])",
            "richardson(x^2, 0, 1, 2)",
            "adaptive(x^2, 0, 1, 1e-6)",
            "heun(y, 0, 1, 1, 2)",
            "cubicspline([0, 0; 1, 1; 2, 4], 0.5)",
            "lspline([0, 0; 1, 1; 2, 4], 0.5)",
            "pspline([0, 0; 1, 1; 2, 4], 0.5)",
            "cspline([0, 0; 1, 1; 2, 8; 3, 27], 0.5)",
            "linsolve([1, 1; 1, -1], [3, 1])",
            "diagonalize([2, 1; 0, 3])",
            "anova1([1, 2, 3], [2, 3, 4], [4, 5, 6])",
            "linregtest([1, 2, 3, 4], [2, 4, 5, 9])",
            "fpdf(1, 4, 6)",
            "fcdf(1, 4, 6)",
            "fquantile(0.95, 4, 6)",
            "ztest2([1, 2, 3], [2, 3, 4], 1, 1)",
            "ttestpaired([1, 2, 3], [2, 4, 5])",
            "cholesky([4, 2; 2, 3])",
            "svd([3, 0; 4, 5])",
            "svds([3, 0; 4, 5])",
            "polyfit([1, 2, 3, 4], [2, 4, 5, 9], 1)",
            "polyfitband([1, 2, 3, 4], [2, 4, 5, 9], 1, 2)",
            "expfitc([1, 2, 3, 4], [2.7, 7.4, 20, 55])",
            "regressstat([1, 0; 2, 1; 3, 0; 4, 1; 5, 0], [2, 4.1, 5.9, 8.2, 9.8])"
        ]) {
            const steps = Worked.steps(source);
            this.Check(steps && steps.ok && steps.steps.length >= 2,
                       "worked steps " + source);
            if (steps)
                for (const step of steps.steps)
                    this.Check(StepSource.source(step.math) !== null ||
                               StepSource.clauses(step.math) !== null,
                               "readable worked step: " + step.math);
        }
    }

    /* The rest of the worked operations: their values are checked with
     * numbers and shown in the paper's notation. */
    /* multiintegrate in polar, cylindrical and spherical coordinates: x,
     * y and z written in them, the Jacobian put in, the variables checked,
     * the card naming the coordinates; a paper's x does not reach it. */
    testMultiintegrateCoordinates() {
        if (!Symbolic.Available) {
            this.Check(true, "no GiAC");
            return;
        }
        const steps = Worked.steps("multiintegrate(6 - r^2 - r, [θ, 0, π/2], [r, 0, 2], polar)");
        this.Check(steps && steps.ok, "polar steps");
        this.Eq(steps.answer, "8 π / 3");
        this.Eq(steps.steps[0].math, "[x, y] = [r cos(θ), r sin(θ)]");
        this.Eq(steps.steps[1].math, "r");
        this.Eq(steps.steps[2].math, "(6 - r ^ 2 - r) * r");
        const card = StepSource.formulaCard("multiintegrate(1, [θ, 0, 2π], [φ, 0, π], [ρ, 0, 1], spherical)");
        this.Eq(card && card.title, "Iterated integral in spherical coordinates");
        const document = this.doc();
        for (const source of ["x := 5",
                              "multiintegrate(x^2, [θ, 0, 2π], [r, 0, 1], polar) =",
                              "multiintegrate(1, [x, 0, 1], [r, 0, 1], polar) =",
                              "multiintegrate(1, [θ, 0, 2π], [r, 0, 1], spherical) ="])
            this.math(document, source);
        this.engine.evaluateDocument(document);
        const r = document.regions;
        this.Eq(r[1].result, "0.7853981634", "x is the coordinate, not the paper's 5");
        this.Eq(r[2].error, "polar coordinates integrate over r, θ");
        this.Eq(r[3].error, "spherical coordinates integrate over ρ, θ, φ");
    }

    testWorkedOperations() {
        if (!Symbolic.Available) {
            this.Check(true, "no GiAC");
            return;
        }
        const document = this.doc();
        const sources = [
            ["dirderivto(x^2 + y^2, [x, y], [1, 2], [4, 6]) =", "4.4", ""],
            ["dirderiv(x^2 + y^2, [x, y], [1, 2], pi/3) =", "4.464101615", ""],
            ["implicitdiff(x^2 + y^2 = 25, x, y, [3, 4]) =", "−0.75", ""],
            ["implicitdiff(x^2 + y^2 + z^2 = 14, z, [1, 2, 3]) =", "−0.3333333333", ""],
            ["implicitdiff(x^2 + y^2 = 25, x, y, [1, 2]) =", null,
             "this point is not on the relation"],
            ["linearize(x^2 + y^2, [x, y], [1, 2]) =", "2x + 4y − 5", ""],
            ["chainrule(x*y, [x = t, y = t], t) =", "2t", ""],
            ["changevars(x*y, [x = u + v, y = u - v], [u, v]) =", "2u² − 2v²", ""],
            ["secondderivtest(x^2 + y^2, [0, 0]) =", "local minimum", ""],
            ["secondderivtest(x*y, [0, 0]) =", "saddle point", ""],
            ["secondderivtest(x*y, [1, 1]) =", null,
             "not a critical point"],
            ["tripleproduct([1, 2, 3], [4, 5, 6], [7, 8, 9]) =", "0", ""],
            ["tripleproduct([1, 0, 0], [0, 1, 0], [0, 0, 1]) =", "1", ""],
            ["multiintegrate(x*y, [x, 0, 1], [y, 0, x]) =", "0.125", ""],
            ["multiintegrate(6 - r^2 - r, [θ, 0, π/2], [r, 0, 2], polar) =", "8.37758041", ""],
            ["multiintegrate(x^2 + y^2, [θ, 0, 2π], [r, 0, 2], polar) =", "25.13274123", ""],
            ["multiintegrate(z, [θ, 0, 2π], [r, 0, 1], [z, 0, 3], cylindrical) =",
             "14.13716694", ""],
            ["multiintegrate(z^2, [θ, 0, 2π], [φ, 0, π], [ρ, 0, 1], spherical) =",
             "0.837758041", ""],
            ["averagevalue(x*y, [x, 0, 1], [y, 0, 2]) =", "0.5", ""],
            ["centerofmass(1, [x, 0, 1], [y, 0, 1]) =", "0.5", ""],
            ["surfacearea(1, [x, 0, 1], [y, 0, 1]) =", "1", ""],
            ["errorprop(x*y, [x, y], [10, 20], [0.1, 0.2]) =", "4", ""],
            ["lagrange(x*y, x + y = 4) =", "2", ""],
            ["relatedrates(A = b*h, [b = 2, h = 3], [diff(b, t) = 1, diff(h, t) = 0], A) =",
             "3", ""],
            ["line([1, 2], [4, 6]) =", "3  4", ""],
            ["linedir([1, 2, 3], [1, 0, 0]) =", "1  0  0", ""],
            ["plane([0, 0, 0], [1, 0, 0], [0, 1, 0]) =", "0  0  1", ""],
            ["planen([1, 2, 3], [1, 1, 1]) =", "1  1  1", ""],
            ["lineeq([1, 2], [4, 6]) =", "3y", ""],
            ["lineeqd([1, 2], [1, 0]) =", "y = 2", ""],
            ["planeeq([0, 0, 0], [1, 0, 0], [0, 1, 0]) =", "z = 0", ""],
            ["planeeq([1, 2, 3], [1, 1, 1]) =", "x + y + z = 6", ""],
            ["distpointline([0, 0], line([1, 0], [1, 1])) =", "1", ""],
            ["distpointline([1, 1, 1], line([0, 0, 0], [1, 0, 0])) =", "1.414213562", ""],
            ["distpointplane([1, 1, 1], planen([0, 0, 0], [1, 0, 0])) =", "1", ""],
            ["distlines(linedir([0, 0, 0], [1, 0, 0]), linedir([0, 2, 0], [1, 0, 0])) =", "2", ""],
            ["projectpointline([1, 2], line([0, 0], [1, 1])) =", "3 ∕ 2", ""],
            ["projectpointplane([1, 1, 1], planen([0, 0, 0], [1, 0, 0])) =", "0  1  1", ""],
            ["intersectlineplane(linedir([0, 0, 1], [0, 0, 1]), planen([0, 0, 0], [0, 0, 1])) =", "0  0  0", ""],
            ["midpoint([1, 2], [3, 4]) =", "2  3", ""],
            ["slope([1, 2], [4, 6]) =", "1.333333333", ""],
            ["slope([1, 2], [1, 4]) =", null, "the line is vertical"],
            ["distance([0, 0], [3, 4]) =", "5", ""],
            ["completesquare(x^2 + 4*x + 1, x) =", "(x + 2)² − 3", ""],
            ["completesquare(2*x^2 - 8*x + 5, x) =", "2(x − 2)² − 3", ""],
            ["partialfractions((x + 1)/(x^2 - 1), x) =", "1 ∕ (x − 1)", ""],
            ["trigexpand(cos(x + y)) =", "cos(x) ⋅ cos(y) − sin(x) ⋅ sin(y)", ""],
            ["rref([1, 2; 3, 4]) =", "1  0", ""],
            ["rref([1, 2, 3; 2, 4, 6]) =", "1  2  3", ""],
            ["rank([1, 2; 3, 4]) =", "2", ""],
            ["rank([1, 2; 2, 4]) =", "1", ""],
            ["trace([1, 2; 3, 4]) =", "5", ""],
            ["nullspace([1, 2; 2, 4]) =", "2  −1", ""],
            ["eigenvalues([1, 2; 3, 4]) =", "√(33)", ""],
            ["characteristicpoly([1, 2; 3, 4], lambda) =", "lambda² − 5lambda − 2", ""],
            ["unit([3, 4]) =", "3 ∕ 5", ""],
            ["proj([1, 2], [3, 4]) =", "33 ∕ 25", ""],
            ["angle([1, 0], [0, 1]) =", "1.570796327", ""],
            ["eigenvectors([2, 1; 0, 3]) =", "1  1", ""],
            ["gramschmidt([1, 0; 1, 1]) =", "1  0", ""],
            ["columnspace([1, 2; 2, 4]) =", "1  2", ""],
            ["rowspace([1, 2; 2, 4]) =", "1  2", ""],
            ["lu([2, 1; 4, 3]) =", "1 ∕ 2", ""],
            ["lu([1, 2; 2, 4]) =", null, "singular"],
            ["qr([1, 1; 1, 0]) =", "√(2)", ""],
            ["qr([1, 2; 2, 4]) =", null, "linearly dependent"],
            ["correlation([1, 2, 3], [2, 4, 6]) =", "1", ""],
            ["correlation([1, 2, 3, 4], [1, 3, 2, 4]) =", "0.8", ""],
            ["normalpdf(0) =", "0.3989422804", ""],
            ["normalcdf(1.96) =", "0.9750021049", ""],
            ["binomialpdf(2, 5, 0.3) =", "0.3087", ""],
            ["trapezoid(x^2, 0, 1, 2) =", "0.375", ""],
            ["simpson(x^2, 0, 1, 2) =", "0.3333333333", ""],
            ["simpson(x^2, 0, 1, 3) =", null, "n must be an even"],
            ["covariance([1, 2, 3], [2, 4, 6]) =", "2", ""],
            ["covariance([1, 2, 3], [2, 4, 6], population) =", "1.333333333", ""],
            ["covariance([1, 2, 3], [2, 4, 6], median) =", null, "sample or population"],
            ["skewness([1, 2, 3]) =", "0", ""],
            ["kurtosis([1, 2, 3]) =", "−1.5", ""],
            ["quartile([1, 2, 3, 4], 1) =", "1.75", ""],
            ["quartile([1, 2, 3, 4], 2) =", "2.5", ""],
            ["quartile([1, 2, 3, 4], 4) =", null, "1, 2 or 3"],
            ["percentile([1, 2, 3, 4], 25) =", "1.75", ""],
            ["percentile([1, 2, 3, 4], 90) =", "3.7", ""],
            ["percentile([1, 2, 3, 4], 101) =", null, "0 to 100"],
            ["mode([1, 2, 2, 3]) =", "2", ""],
            ["mode([1, 2, 2, 3, 3]) =", "2  3", ""],
            ["mode([1, 2, 3]) =", null, "no mode"],
            ["binomialcdf(2, 5, 0.3) =", "0.83692", ""],
            ["normalquantile(0.975) =", "1.959963985", ""],
            ["normalquantile(0.5, 10, 2) =", "10", ""],
            ["normalquantile(0) =", null, "0 to 1"],
            ["studenttpdf(0, 5) =", "0.3796066898", ""],
            ["studenttcdf(2, 5) =", "0.9490302606", ""],
            ["studenttquantile(0.975, 5) =", "2.570581836", ""],
            ["studenttpdf(0, 0) =", null, "positive"],
            ["chisquarepdf(2, 4) =", "0.1839397206", ""],
            ["chisquarecdf(2, 4) =", "0.2642411177", ""],
            ["chisquarequantile(0.95, 4) =", "9.487729037", ""],
            ["chisquarecdf(-1, 2) =", null, "x >= 0"],
            ["binomialquantile(0.5, 5, 0.3) =", "1", ""],
            ["binomialquantile(0, 5, 0.3) =", null, "prob in"],
            ["frequencytable([1, 2, 2, 3]) =", "1 ∕ 2", ""],
            ["ztest([1, 2, 3], 2, 1) =", "0  1", ""],
            ["ztest([1], 0, 1) =", null, "at least 2"],
            ["ttest([1, 2, 3], 2) =", "0  1", ""],
            ["ttest([1, 1], 1) =", null, "variance is 0"],
            ["chi2test([10, 20], [15, 15]) =", "0.06788915486", ""],
            ["chi2test([1, 2], [1, 0]) =", null, "positive"],
            ["poissonpdf(2, 3) =", "0.2240418077", ""],
            ["poissoncdf(2, 3) =", "0.4231900811", ""],
            ["poissonquantile(0.5, 3) =", "3", ""],
            ["poissonpdf(-1, 3) =", null, "nonnegative whole"],
            ["ttest2([1, 2, 3], [2, 3, 4]) =", "[−1.224744871  0.2878641347]", ""],
            ["ttest2([1, 1], [2, 2]) =", null, "standard error is 0"],
            ["chi2independence([10, 20; 30, 40]) =", "[0.7936507937  0.3729984836]", ""],
            ["chi2independence([1, 2]) =", null, "at least 2 rows"],
            ["richardson(x^2, 0, 1, 2) =", "0.3333333333", ""],
            ["richardson(x^2, 0, 1, 0) =", null, "whole number from 1"],
            ["adaptive(x^2, 0, 1, 1e-6) =", "0.3333333333", ""],
            ["adaptive(x^2, 0, 1, 0) =", null, "tol > 0"],
            ["heun(y, 0, 1, 1, 2) =", "2.640625", ""],
            ["heun(x + y, 0, 1, 1, 4) =", "3.38971138", ""],
            ["cubicspline([0, 0; 1, 1; 2, 4], 0.5) =", "0.3125", ""],
            ["cubicspline([0, 0; 0, 1], 0.5) =", null, "distinct"],
            ["cubicspline([0, 0; 1, 1], 2) =", null, "between the first and last"],
            ["lspline([0, 0; 1, 1; 2, 4], 0.5) =", "0.3125", ""],
            ["pspline([0, 0; 1, 1; 2, 4], 0.5) =", "0.25", ""],
            ["cspline([0, 0; 1, 1; 2, 4; 3, 9], 0.5) =", "0.25", ""],
            ["cspline([0, 0; 1, 1; 2, 8; 3, 27], 0.5) =", "0.125", ""],
            ["pspline([0, 0; 1, 1; 2, 8; 3, 27], 0.5) =", "−0.0625", ""],
            ["lspline([0, 0; 0, 1], 0.5) =", null, "distinct"],
            ["pspline([0, 0; 1, 1], 2) =", null, "between the first and last"],
            ["linsolve([1, 1; 1, -1], [3, 1]) =", "2  1", ""],
            ["linsolve([2, 1; 4, 3], [5, 6]) =", "9 ∕ 2", ""],
            ["linsolve([1, 2; 2, 4], [1, 2]) =", null, "infinitely many solutions"],
            ["linsolve([1, 1; 1, 1], [1, 2]) =", null, "inconsistent"],
            ["diagonalize([2, 1; 0, 3]) =", "3  0", ""],
            ["diagonalize([1, 0; 0, 2]) =", "1  0", ""],
            ["diagonalize([2, 1; 0, 2]) =", null, "not diagonalizable"],
            ["cholesky([4, 2; 2, 3]) =", "√(2)", ""],
            ["cholesky([4, 0; 0, 9]) =", "2  0", ""],
            ["cholesky([1, 2; 2, 1]) =", null, "not positive definite"],
            ["anova1([1, 2, 3], [2, 3, 4], [4, 5, 6]) =", "7", ""],
            ["anova1([1, 2; 3, 4; 5, 6]) =", "16", ""],
            ["linregtest([1, 2, 3, 4], [2, 4, 5, 9]) =", "2.2", ""],
            ["linregtest([1, 2, 3, 4], [2, 4, 6, 8]) =", null, "fit is exact"],
            ["fpdf(1, 4, 6) =", "0.41472", ""],
            ["fcdf(1, 4, 6) =", "0.5248", ""],
            ["fquantile(0.95, 4, 6) =", "4.53367695", ""],
            ["fpdf(0, 4, 6) =", null, "positive"],
            ["ztest2([1, 2, 3], [2, 3, 4], 1, 1) =", "[−1.224744871  0.2206713619]", ""],
            ["ztest2([1, 2, 3], [2, 3, 4], 0, 1) =", null, "must be positive"],
            ["ttestpaired([1, 2, 3], [2, 4, 5]) =", "−5", ""],
            ["ttestpaired([1, 2, 3], [2, 3, 4]) =", null, "no variance"],
            ["ttestpaired([1, 2], [2]) =", null, "two paired lists"],
            ["bisection(x^2 - 2, 1, 2, 10) =", "1.414550781", ""],
            ["bisection(x^2 - 2, 1, 2, 10, x) =", "1.414550781", ""],
            ["bisection(x^2 - 2, 2, 3, 5) =", null, "opposite signs"],
            ["newton(x^2 - 2, 2, 5) =", "1.414213562", ""],
            ["newton(x^2 - 2, 0, 3) =", null, "derivative is 0"],
            ["secant(x^2 - 2, 1, 2, 6) =", "1.414213562", ""],
            ["brent(x^2 - 2, 1, 2, 10) =", "1.414213562", ""],
            ["brent(x^2 - 2, 1, 2, 10, x) =", "1.414213562", ""],
            ["brent(x^2 - 2, 2, 3, 5) =", null, "opposite signs"],
            ["broyden([x^2 + y^2 - 4, x - y], [x, y], [2, 1], 10) =", "1.414213562", ""],
            ["broyden([x - 1, x - 1], [x, y], [2, 2], 3) =", null, "singular"],
            ["neldermead((x - 1)^2 + (y - 2)^2, [x, y], [0, 0], 80) =", "1  2", ""],
            ["neldermead((x - 1)^2, [x], [0, 0], 10) =", null, "one number per variable"],
            ["interpolate([0, 1; 1, 3; 2, 7], 3) =", "13", ""],
            ["interpolate([0, 1; 1, 3; 2, 7], t) =", "t² + t + 1", ""],
            ["interpolate([0, 1; 0, 2], 1) =", null, "distinct"],
            ["euler(y, 0, 1, 1, 2) =", "2.25", ""],
            ["euler(x + y, 0, 1, 1, 4) =", "2.8828125", ""],
            ["euler(x + y, 0, 1, 1, 2, t, y) =", null, "must depend on t and y"],
            ["rungekutta(y, 0, 1, 1, 1) =", "2.708333333", ""],
            ["rungekutta(x + y, 0, 1, 1, 4) =", "3.436419878", ""],
            ["separable(diff(y, x) = x*y) =", "C1 ⋅ e^(x² ∕ 2)", ""],
            ["separable(diff(y, x) = x*y, 1, 0) =", "e^(x² ∕ 2)", ""],
            ["separable(diff(y, x) = y^2) =", "1 ∕ (C1 − x)", ""],
            ["separable(diff(y, x) = x*y + 1) =", null, "not separable"],
            ["firstorderlinear(diff(y, x) + y = e^x) =", "e^(−x)", ""],
            ["secondorder(diff(y, x, 2) + y = 0) =", "C1 ⋅ cos(x) + C2 ⋅ sin(x)", ""],
            ["secondorder(diff(y, x, 2) + y = x) =", null, "homogeneous"],
            ["byundeterminedcoefficients(diff(y, x, 2) - 3diff(y, x) + 2y = x) =",
             "(2x + 3) ∕ 4", ""],
            ["byundeterminedcoefficients(diff(y, x, 2) + y = x^2, [1, 0], 0) =",
             "3cos(x) + x² − 2", ""],
            ["byvariationofparameters(diff(y, x, 2) + y = x^2) =", "x² − 2", ""],
            ["cauchyEuler(x^2*diff(y, x, 2) + x*diff(y, x) - y = 0) =",
             "C1 ⋅ x + C2 ∕ x", ""],
            ["cauchyEuler(diff(y, x, 2) + y = 0) =", null, "cauchyEuler needs"],
            ["bylaplacetransform(diff(y, x, 2) + y = 0, [1, 0]) =", "cos(x)", ""],
            ["bylaplacetransform(diff(y, x) + y = 1, 0) =", "−e^(−x) + 1", ""],
            ["bylaplacetransform(diff(y, x, 2) + y = 0, [1, 0], 1) =", null,
             "starts at 0"],
            ["byseries(diff(y, x) = y, 1, 4) =", "(x⁴ + 4x³ + 12x² + 24x + 24) ∕ 24", ""],
            ["byseries(diff(y, x, 2) + y = 0, [1, 0], 4) =", "(x⁴ − 12x² + 24) ∕ 24", ""],
            ["reduceorder(diff(y, x, 2) - y = 0, e^x) =", "C1 ⋅ e^x + C2 ⋅ e^(−x)", ""],
            ["reduceorder(diff(y, x, 2) - y = 0, x) =", null, "not a solution"]
        ];
        for (const entry of sources)
            this.math(document, entry[0]);
        this.engine.evaluateDocument(document);
        sources.forEach((entry, k) => {
            const region = document.regions[k];
            if (entry[2])
                this.Check(region.error.indexOf(entry[2]) >= 0,
                           entry[0] + ": " + region.error);
            else
                this.Eq(region.error, "", entry[0]);
            if (entry[1] !== null)
                this.Check(String(region.result).indexOf(entry[1]) >= 0,
                           entry[0] + ": " + region.result);
        });
        for (const name of ["dirderivto", "linearize", "chainrule", "changevars",
                            "secondderivtest", "tripleproduct", "multiintegrate",
                            "averagevalue", "centerofmass", "surfacearea",
                            "errorprop", "lagrange", "relatedrates", "line",
                            "linedir", "plane", "planen", "lineeq", "lineeqd",
                            "planeeq", "distpointline", "distpointplane",
                            "distlines", "projectpointline", "projectpointplane",
                            "intersectlineplane", "midpoint", "slope", "distance",
                            "completesquare", "partialfractions", "trigexpand",
                            "rref", "rank", "trace", "nullspace", "eigenvalues",
                            "characteristicpoly", "eigenvectors", "gramschmidt",
                            "columnspace", "rowspace", "unit", "proj", "angle",
                            "correlation", "normalpdf", "normalcdf", "binomialpdf",
                            "trapezoid", "simpson", "separable", "firstorderlinear",
                            "secondorder", "byundeterminedcoefficients",
                            "byvariationofparameters", "cauchyEuler",
                            "bylaplacetransform", "byseries", "reduceorder",
                            "covariance", "skewness", "kurtosis", "quartile",
                            "percentile", "mode", "binomialcdf", "normalquantile",
                            "bisection", "brent", "newton", "secant", "broyden",
                            "neldermead", "interpolate", "euler", "rungekutta",
                            "lu", "qr",
                            "binomialquantile", "studenttpdf", "studenttcdf",
                            "studenttquantile", "chisquarepdf", "chisquarecdf",
                            "chisquarequantile", "frequencytable", "ztest",
                            "ttest", "chi2test", "poissonpdf", "poissoncdf",
                            "poissonquantile", "ttest2", "chi2independence",
                            "richardson", "adaptive", "heun", "cubicspline",
                            "lspline", "pspline", "cspline", "linsolve", "diagonalize", "anova1", "linregtest",
                            "fpdf", "fcdf", "fquantile", "cholesky", "ztest2",
                            "ttestpaired", "svd", "svds", "polyfit", "polyfitc", "polyfitstat", "polyfitband", "expfit", "expfitc", "expfitstat", "expfitband", "powerfit", "powerfitc", "powerfitstat", "powerfitband", "logisticfit", "logisticfitc", "logisticfitstat", "logisticfitband", "regress", "regressc", "regressstat", "regressband"]) {
            const ast = MathAst.parse(name + "(x, y)");
            const top = ast.type === "eval" ? ast.value : ast;
            const card = Worked.formulaCard(top);
            this.Check(!!(card && card.title && card.formula),
                       "formula card " + name);
        }
    }

    /* Splines with linear, parabolic and cubic end conditions: interpolation
     * at every knot, the boundary choices that change a cubic and the
     * quadratic that pspline/cspline reproduce at three points. */
    testSplineBoundaryConditions() {
        if (!Symbolic.Available) {
            this.Check(true, "no GiAC");
            return;
        }
        const cubic = "([0, 0; 1, 1; 2, 8; 3, 27], 0.5)";
        const quadratic = "([0, 0; 1, 1; 2, 4; 3, 9], 0.5)";
        const document = this.doc();
        for (const source of [
            "lspline" + cubic + " =",
            "pspline" + cubic + " =",
            "cspline" + cubic + " =",
            "lspline" + quadratic + " =",
            "pspline" + quadratic + " =",
            "cspline" + quadratic + " =",
            "pspline([0, 0; 1, 1; 2, 4; 3, 9], 1) =",
            "cspline([0, 0; 1, 1; 2, 4; 3, 9], 2) =",
            "cspline([0, 0; 1, 1; 2, 4; 3, 9], 3) ="
        ])
            this.math(document, source);
        this.engine.evaluateDocument(document);
        const result = (i) => document.regions[i].result;
        for (const region of document.regions)
            this.Eq(region.error, "", region.source);
        this.Eq(result(0), "0.2");
        this.Eq(result(1), "−0.0625");
        this.Eq(result(2), "0.125", "cspline reproduces a cubic exactly");
        this.Check(result(3) !== "0.25", "lspline differs at a natural end");
        this.Eq(result(4), "0.25", "pspline reproduces a quadratic");
        this.Eq(result(5), "0.25", "cspline reproduces a quadratic");
        this.Eq(result(6), "1");
        this.Eq(result(7), "4");
        this.Eq(result(8), "9");
        this.Eq(StepSource.formulaCard("lspline([0, 0; 1, 1], 0.5)").title,
                "Linear-end cubic spline");
        this.Eq(StepSource.formulaCard("pspline([0, 0; 1, 1], 0.5)").title,
                "Parabolic-end cubic spline");
        this.Eq(StepSource.formulaCard("cspline([0, 0; 1, 1], 0.5)").title,
                "Cubic-end cubic spline");
        const steps = Worked.steps("pspline([0, 0; 1, 1; 2, 4], 0.5)");
        this.Check(steps && steps.ok &&
                   steps.steps.some((step) => step.title === "Spline coefficients"),
                   "the spline steps list the coefficients");
    }

    /* Brent, Broyden and Nelder-Mead: explicit iteration tables with the
     * values they report, and their refusal for a bad bracket, a singular
     * Jacobian and a mismatched vector. */
    testExplicitNumericalMethods() {
        if (!Symbolic.Available) {
            this.Check(true, "no GiAC");
            return;
        }
        const b = Worked.steps("brent(x^2 - 2, 1, 2, 10)");
        this.Check(b && b.ok, "Brent has steps");
        this.Check(b.steps.some((step) => step.title === "Iteration table" &&
                                 step.math.indexOf("[") === 0),
                   "Brent has an iteration table");
        const br = Worked.steps("broyden([x^2 + y^2 - 4, x - y], [x, y], [2, 1], 10)");
        this.Check(br && br.ok, "Broyden has steps");
        this.Check(br.steps.some((step) => step.title === "Initial Jacobian") &&
                   br.steps.some((step) => step.title === "Iteration table"),
                   "Broyden shows its Jacobian and iteration table");
        const nm = Worked.steps("neldermead((x - 1)^2 + (y - 2)^2, [x, y], [0, 0], 80)");
        this.Check(nm && nm.ok, "Nelder-Mead has steps");
        this.Check(nm.steps.some((step) => step.title === "Iteration table"),
                   "Nelder-Mead has an iteration table");
        this.Eq(StepSource.formulaCard("brent(x^2 - 2, 1, 2, 10)").title,
                "Brent's method");
        this.Eq(StepSource.formulaCard("broyden([f, g], [x, y], [1, 1], 5)").title,
                "Broyden's method");
        this.Eq(StepSource.formulaCard("neldermead(f, [x, y], [1, 1], 50)").title,
                "Nelder-Mead simplex");
        this.Check(Worked.handles("brent(x^2 - 2, 1, 2, 10)") &&
                   Worked.handles("broyden([x, y], [x, y], [1, 1], 5)") &&
                   Worked.handles("neldermead(x^2 + y^2, [x, y], [1, 1], 20)"),
                   "the worked layer handles the three methods");
    }

    /* Multiple assignment from a nested result: P, L, U := lu(A) and
     * Q, R := qr(B) define the factors for later formulas. */
    testMultipleAssignment() {
        if (!Symbolic.Available) {
            this.Check(true, "no GiAC");
            return;
        }
        const definition = Engine.definition("P, L, U := lu(A)");
        this.Check(definition && definition.names && definition.names.join(",") === "P,L,U",
                   "a multiple assignment names its parts");
        const layout = MathLayout.build(MathAst.parse("P, L, U := lu(A)"), 0, true);
        this.Check(layout.w > 0 && layout.h > 0, "the multiple assignment is laid out");
        const document = this.doc();
        for (const source of [
            "A := [2, 1; 4, 3]",
            "P, L, U := lu(A)",
            "P * A =",
            "L * U =",
            "B := [1, 1; 1, 0]",
            "Q, R := qr(B)",
            "Q * R =",
            "transpose(Q) * Q ="
        ])
            this.math(document, source);
        this.engine.evaluateDocument(document);
        const r = document.regions;
        for (let k = 0; k < r.length; k++)
            this.Eq(r[k].error, "", r[k].source);
        this.Eq(r[2].result, "[4  3; 2  1]", "P A");
        this.Eq(r[3].result, "[4  3; 2  1]", "L U");
        this.Eq(r[6].result, "[1  1; 1  0]", "Q R");
        this.Eq(r[7].result, "[1  0; 0  1]", "Q is orthonormal");
    }

    testStepEngine() {
        /* GiAC gets every product with its sign */
        const explicit = (node) => {
            if (!node || typeof node !== "object")
                return node;
            if (node.type === "binary" && node.op === "*")
                node.implicit = false;
            for (const key in node)
                explicit(node[key]);
            return node;
        };
        const same = (source, expected) =>
            StepSource.engine(source) ===
                MathAst.source(explicit(MathAst.parse(expected)));
        this.Eq(StepSource.engine("diff(x^2 sin(x), x)"),
                "diff(x ^ 2 * sin(x), x)",
                "x^2 sin(x) is a product, not x^(2 sin(x))");
        this.Eq(StepSource.engine("integrate(x e^x, x)"),
                "integrate(x * e ^ x, x)");
        this.Check(same("integrate(x^2, 0, 1, x)",
                        "integrate(x^2, x, 0, 1)"),
                   "a definite integral's variable moves second");
        this.Check(same("integrate(integrate(x^2 - y, x, 2x, y), 1, 2, x)",
                        "integrate(integrate(x^2 - y, y, x, 2x), x, 1, 2)"),
                   "a nested definite integral is rewritten inside out");
        this.Check(same("limit(sin(x)/x, 0, x)", "limit(sin(x)/x, x, 0)"),
                   "a limit's variable moves second");
        this.Check(same("sum(k^2, 1, 10, k)", "sum(k^2, k, 1, 10)"),
                   "a sum's variable moves second");
        this.Check(same("taylor(e^x, x, 0, 3)", "taylor(e^x, x, 3, 0)"),
                   "the Taylor degree and point swap");
        this.Check(same("diff(x^3, x, 2, 1)", "subst(diff(x^3, x, 2), x, 1)"),
                   "a derivative at a point becomes a substitution");
        this.Check(same("diff(arctan(x), x)", "diff(atan(x), x)"),
                   "arctan becomes atan");
        this.Check(same("diff(arccos(x), x)", "diff(acos(x), x)"),
                   "arccos becomes acos");
        const infinity = StepSource.engine("integrate(e^(-x^2), -∞, ∞, x)");
        this.Check(infinity.indexOf("∞") < 0 &&
                   infinity.indexOf("-infinity") >= 0 &&
                   infinity.indexOf("infinity") >= 0, infinity);
        this.Check(StepSource.engine("diff(π*x, x)").indexOf("π") < 0,
                   "π is pi");
        this.Check(StepSource.engine("dsolve(diff(y, x) = 2x, 4, 1)") === null,
                   "dsolve is the paper's, not the engine's");
        this.Check(StepSource.engine("diffeq(y = C*e^x, C)") === null,
                   "diffeq is the paper's");
        this.Check(StepSource.engine("diff(x^2, x)") !== null,
                   "a plain derivative passes through");
    }

    /* The step engine does not know the paper's functions: StepSource.expanded
     * writes them out, so diff(f(x, y), x) becomes diff(x^3 + x*y, x). */
    testStepExpanded() {
        const saved = Compiled.functions;
        Compiled.functions = new Map();
        Compiled.functions.set("f", { params: ["x", "y"],
                                      node: MathAst.parse("x^3 + x*y") });
        const expanded = StepSource.expanded("diff(f(x, y), x)");
        this.Check(expanded.indexOf("f(x, y)") < 0, expanded);
        this.Check(expanded.indexOf("x") >= 0 && expanded.indexOf("y") >= 0,
                   expanded);
        this.Check(StepSource.expanded("diff(z^2, z)").indexOf("diff(") >= 0,
                   StepSource.expanded("diff(z^2, z)"));
        Compiled.functions = saved;
    }

    /* The window's "Show steps": the engine's answer and its rules as text,
     * one line per step, a nested one indented. */
    testStepReport() {
        const result = {
            answer: "sin(x)-x*cos(x)",
            steps: [
                { title: "Integration by parts", depth: 0,
                  math: "integrate(x*sin(x),x)=(-x*cos(x)+integrate(cos(x),x))" },
                { title: null, depth: 0, math: "du=dx, v=(-cos(x))" },
                { title: "Known integral", depth: 1,
                  math: "integrate(cos(x),x)=(sin(x))" }
            ]
        };
        const text = StepSource.report(result);
        this.Check(text.indexOf("Answer: sin(x)-x*cos(x)") === 0, text);
        this.Check(text.indexOf("1. Integration by parts:") >= 0, text);
        this.Check(text.indexOf("2. Known integral:") >= 0, text);
        this.Check(StepSource.report({ steps: [], answer: "x" }).indexOf("No steps") >= 0,
                   "a refusal says so");
    }

    /* The mark across the page: it is drawn under the writing, turned and
     * faint, on the sheet and in the PDF alike (both go through
     * `Pdf.drawChrome`), and the document holds it to usable numbers. */
    testWatermark() {
        const painter = (calls) => ({
            set Color(value) { calls.push("color " + value); },
            set LineWidth(value) { },
            set Font(value) { calls.push("font " + value); },
            MoveTo() { }, LineTo() { }, Stroke() { },
            Push() { calls.push("push"); },
            Pop() { calls.push("pop"); },
            Translate(x, y) { calls.push("translate " + x + " " + y); },
            Rotate(angle) { calls.push("rotate " + angle); },
            ClipRectangle(x, y, w, h) { calls.push("clip " + x + " " + y + " " + w + " " + h); },
            TextWidth(text) { return text.length * 10; },
            TextHeight(text) { return 20; },
            Text(text, x, y) { calls.push("text " + text + " " + x + " " + y); }
        });

        const document = this.doc();
        this.math(document, "1 + 1 =");
        document.watermark = { enabled: true, text: "DRAFT {page}",
                               angle: -45, opacity: 0.1, size: 72 };

        const calls = [];
        Pdf.drawChrome(painter(calls), document, 1, 1);
        this.Check(calls.indexOf("rotate -45") >= 0, "the mark is turned");
        this.Check(calls.indexOf("color rgba(0,0,0,0.1)") >= 0,
                   "the mark is faint");
        this.Check(calls.some((c) => c.indexOf("text DRAFT 1 ") === 0),
                   calls.join(" | "));
        const page = Document.pageOf(document);
        this.Check(calls.indexOf("translate " + (page.width / 2) + " " +
                                 (page.height / 2)) >= 0,
                   "the mark is at the middle of the page");

        /* one mark is centred both ways: half its width and height back */
        this.Check(calls.indexOf("text DRAFT 1 -35 -10") >= 0,
                   "the mark is centred: " + calls.join(" | "));

        /* repeated: a grid a gap apart (the text is 70 wide, 20 high), all
         * inside the page's clip */
        document.watermark = { enabled: true, repeat: true, gap: 30,
                               text: "DRAFT", angle: 0, opacity: 0.1, size: 72 };
        calls.length = 0;
        Pdf.drawChrome(painter(calls), document, 1, 1);
        const marks = calls.filter((c) => c.indexOf("text DRAFT ") === 0)
                           .map((c) => c.split(" ").slice(2).map(Number));
        this.Check(marks.length > 20, "the mark is tiled: " + marks.length);
        this.Check(calls.indexOf("clip 0 0 " + page.width + " " + page.height) >= 0,
                   "the tiles are clipped to the page");
        this.Check(marks.some((m) => m[0] === -25 && m[1] === -10),
                   "one tile is at the page's middle");
        this.Check(marks.some((m) => m[0] === -25 + 80 && m[1] === -10) &&
                   marks.some((m) => m[0] === -25 && m[1] === -10 + 50),
                   "the tiles are a width and a gap, and a height and a gap, apart");
        const alone = Document.parse(Document.parse(document.toJSON()).toJSON()).watermark;
        this.Check(alone.repeat === true && alone.gap === 30, JSON.stringify(alone));
        this.Eq(Document.watermarkValue({ gap: -5 }).gap, 0);
        this.Eq(Document.watermarkValue({ gap: 9000 }).gap, 400);
        this.Check(Document.watermarkValue({}).repeat === false, "off by default");

        /* the command line's flags, laid over the paper's own mark */
        const flags = Document.watermarkFlags(["x.mpaper", "--pdf=a.pdf",
            "--watermark=Ana García", "--watermark-repeat", "--watermark-gap=25",
            "--watermark-opacity=15", "--watermark-angle=-30", "--watermark-size=20"]);
        this.Eq(flags.errors.length, 0);
        this.Check(flags.values.text === "Ana García" && flags.values.repeat === true &&
                   flags.values.gap === 25 && flags.values.angle === -30 &&
                   flags.values.size === 20 && Math.abs(flags.values.opacity - 0.15) < 1e-9,
                   JSON.stringify(flags));
        const base = this.doc();
        const marked = Document.watermarkWith(base, flags.values);
        this.Check(marked.enabled && marked.text === "Ana García" && marked.repeat &&
                   marked.gap === 25 && marked.opacity === 0.15, JSON.stringify(marked));
        this.Check(!Document.watermarkOf(base).enabled, "the paper's own mark is not touched");
        this.Check(Document.watermarkFlags(["a.mpaper"]).values === null, "no flag, no values");
        this.Check(!Document.watermarkWith(base, Document.watermarkFlags(["--watermark="]).values).enabled,
                   "an empty --watermark= takes the mark away");
        this.Check(Document.watermarkWith(base, Document.watermarkFlags(["--watermark-repeat"]).values).enabled,
                   "any flag turns the mark on");
        const bad = Document.watermarkFlags(["--watermark-gap=wide", "--watermark-size="]);
        this.Eq(bad.errors.length, 2);
        this.Check(bad.errors[0].indexOf("--watermark-gap needs a number") === 0, bad.errors[0]);

        document.watermark = { enabled: true, text: "DRAFT {page}",
                               angle: -45, opacity: 0.1, size: 72 };
        document.watermark.enabled = false;
        calls.length = 0;
        Pdf.drawChrome(painter(calls), document, 1, 1);
        this.Check(!calls.some((c) => c.indexOf("text DRAFT") === 0),
                   "an off watermark draws nothing");

        /* A paper that says impossible numbers gets usable ones, not a
         * refusal: the file still opens and the mark still prints. */
        document.watermark = { enabled: true, text: "BORRADOR", angle: -120,
                               opacity: 3, size: 2 };
        const parsed = Document.parse(document.toJSON());
        this.Eq(parsed.watermark.angle, -90);
        this.Eq(parsed.watermark.opacity, 1);
        this.Eq(parsed.watermark.size, 6);
        this.Eq(parsed.watermark.text, "BORRADOR");

        const pdf = Path.Join(Application.CacheDirectory, "watermark.pdf");
        const pages = Pdf.write(pdf, document, this.engine);
        this.Eq(pages, 1);
        this.Check(File.Info(pdf).Size > 1000, "the mark's PDF has content");
        File.Delete(pdf);
    }
}
