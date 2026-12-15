"use strict";

/*
 * The parity corpus, evaluated by the paper's engine.
 *
 *   bintana tests/parity run   <root> <out.json>
 *   bintana tests/parity check <root> <frozen.json>
 *
 * `run` evaluates every case of tests/parity/cases.json and every math,
 * solve and ode region of examples/ and templates/, and writes what each
 * answered in a shape that does not depend on the engine: the result text,
 * the error, the text a region format shows, the exact side as linear
 * source (MathAst) and the value in SI with its dimensions (Units).  An
 * engine's answers are judged against the cases' independent references by
 * tests/parity/judge.py, not against another engine's.
 *
 * `check` runs the same and compares the texts with a frozen run: the
 * engine reproduces what was frozen, or the difference is printed.
 */

class Parity {

    /* The same cases through GiAC (the optional giacflow library), for
     * judging it beside Qalculate: a case with one source, no unit and a
     * translation StepSource.engine writes; any other is not tried.  A case
     * whose reference is a number is asked for an approximation at the
     * case's precision, so GiAC's own arithmetic is what is judged, not an
     * exact form the judge would evaluate itself. */
    static giac() {
        const corpus = File.LoadJson(Parity.root + "/tests/parity/cases.json");
        const answers = {};
        for (const item of corpus.cases) {
            if (!item.source) {
                answers[item.id] = { skipped: "definitions" };
                continue;
            }
            const source = Parity.trailingEquals.Replace(item.source, "");
            const units = StepSource.unitNames(source, new Set());
            if (units.error || units.names.length || Parity.conversion.IsMatch(source) ||
                source.indexOf("°") >= 0) {
                answers[item.id] = { skipped: "units" };
                continue;
            }
            const engine = StepSource.engine(source);
            if (engine === null) {
                answers[item.id] = { skipped: "no translation" };
                continue;
            }
            const request = { op: "eval", expr: engine, timeout_ms: 10000 };
            if (item.reference && item.reference.value !== undefined)
                request.digits = item.precision || 10;
            const reply = GiacFlow.call(request);
            const result = reply.ok ? Parity.giacNumbers(reply.answer) : "";
            const answer = { result: result, error: reply.ok ? "" : (reply.error || "no answer"),
                             engine: engine };
            if (result) {
                answer.linear = result;
                const measure = Parity.measure(result);
                if (measure)
                    answer.si = measure;
            }
            answers[item.id] = answer;
        }
        return { format: "math-papper-parity-results/1",
                 engine: GiacFlow.Version, answers: answers };
    }

    /* GiAC writes 1.97007111402e+434; the corpus reads 1.97007111402E434. */
    static giacNumbers(text) {
        return Parity.giacExponent.Replace(String(text), (m) => "E" + m.Group(1));
    }

    static run(root) {
        const corpus = File.LoadJson(root + "/tests/parity/cases.json");
        const engine = new Engine();
        const answers = {};
        for (const item of corpus.cases)
            answers[item.id] = Parity.evaluateCase(engine, item);
        const papers = Parity.papers(root);
        if (papers) {
            for (const path of papers) {
                const file = root + "/" + path;
                if (!File.Exists(file)) {
                    Console.WriteLine("parity: no paper " + path);
                    continue;
                }
                const found = Parity.evaluatePaper(engine, file);
                const id = path.replace(Parity.paperExt, "");
                for (const index in found)
                    answers[id + "#" + index] = found[index];
            }
        } else {
            /* no manifest: every paper, as earlier builds did */
            for (const folder of ["examples", "templates"])
                for (const name of Directory.List(root + "/" + folder, "*.mpaper")) {
                    const papers = Parity.evaluatePaper(engine, root + "/" + folder + "/" + name);
                    for (const index in papers)
                        answers[folder + "/" + name + "#" + index] = papers[index];
                }
        }
        return {
            format: "math-papper-parity-results/1",
            engine: "Numeric" + (Symbolic.Available ? ", GiAC (" + GiacFlow.Version + ")" : ""),
            answers: answers
        };
    }

    /* The paths in tests/parity/papers.txt, or null when there is no
     * manifest (every example is evaluated then). */
    static papers(root) {
        const path = root + "/tests/parity/papers.txt";
        if (!File.Exists(path))
            return null;
        const out = [];
        for (const raw of File.Load(path).split("\n")) {
            const line = raw.trim();
            if (line && line[0] !== "#")
                out.push(line);
        }
        return out;
    }

    /* A case: one source, or regions (sources, or region objects) whose last
     * is the one asked about. */
    static evaluateCase(engine, item) {
        const regions = (item.regions || [item.source]).map((region) =>
            typeof region === "string" ? { type: "math", source: region } : region);
        const data = { format: "bintana-mathpaper/1", title: item.id,
                       precision: item.precision || 10, regions: regions };
        const document = Document.parse(JSON.stringify(data));
        engine.evaluateDocument(document, { scenes: false });
        const last = document.regions[document.regions.length - 1];
        const answer = Parity.answer(last);
        const before = [];
        for (let i = 0; i < document.regions.length - 1; i++)
            if (document.regions[i].error)
                before.push(document.regions[i].error);
        if (before.length)
            answer.before = before;
        if (item.format)
            answer.shown = ResultFormat.text(last.result || "", ResultFormat.of(item.format));
        return answer;
    }

    static evaluatePaper(engine, path) {
        const document = Document.parse(File.Load(path));
        engine.evaluateDocument(document, { scenes: false });
        const out = {};
        document.regions.forEach((region, index) => {
            if (region.type === "math" || region.type === "solve" || region.type === "ode") {
                const answer = Parity.answer(region);
                answer.source = region.source || "";
                out[index] = answer;
            }
        });
        return out;
    }

    static answer(region) {
        const answer = { result: region.result || "", error: region.error || "" };
        if (region.warning)
            answer.warning = region.warning;
        if (region.type === "solve" && region.residual)
            answer.residual = region.residual;
        if (region.type !== "math" || !answer.result)
            return answer;
        const exact = Parity.exactSide(answer.result);
        if (exact) {
            try {
                answer.linear = MathAst.source(MathAst.parse(exact));
            } catch (error) {
            }
        }
        const measure = Parity.measure(answer.result);
        if (measure)
            answer.si = measure;
        return answer;
    }

    /* `200 ∕ 3 = 66 + 2∕3 ≈ 66.67` → `66 + 2∕3`: the last side before ≈. */
    static exactSide(text) {
        let side = text;
        const approximate = side.indexOf("≈");
        if (approximate >= 0)
            side = side.slice(0, approximate);
        const equal = side.lastIndexOf(" = ");
        if (equal >= 0)
            side = side.slice(equal + 3);
        return side.trim();
    }

    /* The result's value in SI and its dimensions, when it is a number and
     * a unit Units reads; null otherwise (an expression, a list). */
    static measure(text) {
        const side = Engine.asciiMinus(Engine.lastSide(text));
        if (!side)
            return null;
        const match = Parity.number.Match(side);
        if (!match)
            return null;
        const value = Number(match.Value);
        if (!Number.isFinite(value))
            return null;
        let rest = side.slice(match.Length).trim();
        /* an interval, 4.6E-41±4.6E-41: its centre and its half width */
        let spread = null;
        if (rest[0] === "±") {
            const width = Parity.number.Match(rest.slice(1).trim());
            if (!width)
                return null;
            spread = Number(width.Value);
            rest = rest.slice(1).trim().slice(width.Length).trim();
        }
        try {
            const quantity = Units.quantity(value, rest);
            const out = { value: quantity.value, dims: quantity.dims.join(" ") };
            if (spread !== null)
                out.spread = Units.quantity(spread, rest).value -
                             (quantity.affine ? Units.quantity(0, rest).value : 0);
            return out;
        } catch (error) {
            return null;
        }
    }

    static check(root, frozenPath) {
        const frozen = File.LoadJson(frozenPath);
        const now = Parity.run(root);
        let differences = 0;
        let same = 0;
        const fields = ["result", "error", "shown"];
        for (const id in frozen.answers) {
            const was = frozen.answers[id];
            const is = Dictionary.Has(now.answers, id) ? now.answers[id] : null;
            if (!is) {
                Console.WriteLine("missing  " + id);
                differences++;
                continue;
            }
            let changed = false;
            for (const field of fields)
                if ((was[field] || "") !== (is[field] || "")) {
                    if (!changed)
                        Console.WriteLine("changed  " + id);
                    Console.WriteLine("  " + field + ": " + JSON.stringify(was[field] || "") +
                                      " -> " + JSON.stringify(is[field] || ""));
                    changed = true;
                }
            if (changed)
                differences++;
            else
                same++;
        }
        for (const id in now.answers)
            if (!Dictionary.Has(frozen.answers, id)) {
                Console.WriteLine("new      " + id);
                differences++;
            }
        Console.WriteLine("parity: " + same + " same, " + differences + " different (" +
                          frozen.engine + " frozen, " + now.engine + " now)");
        if (differences)
            Console.WriteLine("parity: review each difference; a deliberate change is " +
                              "frozen with ./tests/parity.sh update");
        return differences;
    }
}

Parity.number = new Regex(/^[-+]?(\d+\.?\d*|\.\d+)(E[-+]?\d+)?/);
Parity.conversion = new Regex(/\sto\s/);
Parity.trailingEquals = new Regex(/\s*=\s*$/);
Parity.paperExt = new Regex(/\.mpaper$/);
Parity.giacExponent = new Regex(/(?<=\d)e\+?(-?\d+)/);

function Main() {
    const [mode, root, path] = Application.Arguments;
    if (mode === "run" && root && path) {
        const out = Parity.run(root);
        File.SaveJson(path, out);
        Console.WriteLine("parity: froze " + Dictionary.Keys(out.answers).length +
                          " answers in " + path);
        return;
    }
    if (mode === "giac" && root && path) {
        if (typeof GiacFlow === "undefined" || !GiacFlow.Available) {
            Console.WriteLine("parity: the giacflow library is not loaded");
            Application.Quit(2);
            return;
        }
        Parity.root = root;
        File.SaveJson(path, Parity.giac());
        return;
    }
    if (mode === "check" && root && path) {
        Application.Quit(Parity.check(root, path) ? 1 : 0);
        return;
    }
    Console.WriteLine("usage: bintana tests/parity run|check|giac <root> <file.json>");
    Application.Quit(2);
}
