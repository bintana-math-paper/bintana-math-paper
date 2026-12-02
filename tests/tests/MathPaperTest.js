"use strict";

/*
 * The paper's bones without a window: definitions with units, `=` evaluation,
 * a clean variable table per recalculation, the document round trip, plot
 * samples and a real PDF.
 */
class MathPaperTest extends Test {

    Setup() {
        this.Check(typeof Qalculate !== "undefined" && Qalculate.Available,
                   "Qalculate is loaded");
        if (Qalculate.Available)
            Qalculate.Reset();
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

    testFunctionDefinition() {
        const document = this.doc();
        this.math(document, "f(x) := x^2");
        this.math(document, "f(3)");
        this.engine.evaluateDocument(document);
        this.Eq(document.regions[1].result, "9");
    }

    testDocumentRoundTrip() {
        const document = Document.example();
        const parsed = Document.parse(document.toJSON());

        this.Eq(parsed.title, document.title);
        this.Eq(parsed.regions.length, document.regions.length);
        this.Eq(parsed.regions[1].type, "math");
        this.Eq(parsed.regions[parsed.regions.length - 1].type, "text");
    }

    testBadDocument() {
        const error = this.Throws(() => Document.parse("{}"));
        this.Check(String(error).indexOf("not a Math Papper document") >= 0,
                   String(error));
    }

    testMathLayout() {
        const fraction = MathLayout.layout("1/3");
        this.Check(fraction !== null && fraction.w > 0, "a fraction has width");
        this.Check(fraction.h > 20, "a fraction is two lines high");

        const root = MathLayout.layout("sqrt(x^2 + 1)");
        this.Check(root !== null && root.w > 20, "a root has width");

        const assignment = MathLayout.layout("mass := 2 kg");
        this.Check(assignment !== null && assignment.w > 20, "an assignment lays out");

        const fallback = MathLayout.layout("1 +");
        this.Check(fallback !== null && fallback.w > 0, "what it cannot parse is still text");
    }

    testMathLayoutDraw() {
        const path = Path.Join(Application.CacheDirectory, "math-layout-test.png");
        Drawing.Save(path, 260, 90, (p, width, height) => {
            p.Color = p.Foreground;
            MathLayout.draw(p, 6, 6, "sqrt(x^2 + 1)/(1 + x)", width - 12, height - 12);
        });

        this.Check(File.Info(path).Size > 0, "the layout drew a PNG");
        File.Delete(path);
    }

    testPlotSamples() {
        const values = Plot.sample(this.engine, "sin(x)", 0, Math.PI, 5);
        this.Eq(values.length, 5);
        this.Check(Math.abs(values[0]) < 1e-9, "" + values[0]);
        this.Check(Math.abs(values[2] - 1) < 1e-9, "" + values[2]);
        this.Check(values[4] !== null && Math.abs(values[4]) < 1e-6, "" + values[4]);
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

    testPdf() {
        const document = Document.example();
        this.engine.evaluateDocument(document);

        const path = Path.Join(Application.CacheDirectory, "math-papper-test.pdf");
        const pages = Pdf.write(path, document, this.engine);

        this.Check(pages >= 1, "the PDF has at least one page");
        const info = File.Info(path);
        this.Check(info !== null && info.Size > 0, "the PDF was written");

        if (typeof Probe.Pdf === "function") {
            const pdf = Probe.Pdf(path);
            if (pdf !== null)
                this.Eq(pdf.Pages, pages, "the PDF reader sees the pages written");
        }

        File.Delete(path);
    }
}
