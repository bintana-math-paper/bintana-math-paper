/*
 * The calculation paper's costs, measured on this machine.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 *
 * A `main` project, so it runs with no display: `tests/perf.sh`.  It measures
 * the library's own work, not the window's:
 *
 *   - `Compiled.of`: a closure per expression, against the same arithmetic
 *     written inline, both with the loop included;
 *   - `Engine.evaluateDocument`: the pass of a paper with its 3D scenes left
 *     out (`scenes: false`), then each `Scene3D.build` on its own, and the
 *     total, each with the `Qalculate.Eval` calls it made;
 *   - `Plot3D.drawRegion` over a painter that does nothing, which is the
 *     figure's JavaScript without cairo;
 *   - `Pdf.write` of the same paper, after the scenes;
 *   - each way a solve block and an ODE region evaluate, alone in a paper:
 *     the pass's milliseconds (median of three, a new `Engine` each, so no
 *     cached answer) and how many times it called `Qalculate.Eval`, which is
 *     what `Numeric` replaces in the solvers; a call's share is the pass
 *     less an empty paper's, over the calls.
 *
 * The numbers are milliseconds or ns/call, as the label says.  They are for
 * comparing a change with the same machine and build, never for a promise.
 */
"use strict";

/* A painter that measures nothing and draws nothing: the figure's
 * JavaScript alone.  The text measurements are proportional to the text, so
 * the label layout still does its work. */
class SilentPainter {
    constructor() {
        this.Color = "#000000";
        this.Font = "Sans 10";
        this.LineWidth = 1;
        this.LineDash = [];
        this.LineCap = "Butt";
        this.LineJoin = "Miter";
        this.Antialias = false;
    }
    Push() {}
    Pop() {}
    Translate() {}
    Scale() {}
    Rectangle() {}
    Polygon() {}
    Arc() {}
    MoveTo() {}
    LineTo() {}
    CurveTo() {}
    ClosePath() {}
    Fill() {}
    Stroke() {}
    ClipRectangle() {}
    Image() {}
    Text() {}
    TextWidth(text) { return String(text).length * 8; }
    TextHeight() { return 16; }
}

/* A painter that records nothing but the shape of a draw list: how many
 * commands and how many bytes it would take to send the figure to another
 * context and paint it there.  It measures and draws nothing, like
 * `SilentPainter`. */
class ListPainter {
    constructor() {
        this.commands = 0;
        this.bytes = 0;
        this.points = 0;
        this.texts = 0;
        this.calls = {};
        this._color = "";
        this._font = "";
        this._width = 1;
        this._dash = [];
        this._cap = "";
        this._join = "";
        this._antialias = false;
    }
    count(name, bytes) {
        this.commands++;
        this.bytes += bytes;
        this.calls[name] = (this.calls[name] || 0) + 1;
    }
    set Color(value) { this._color = value; this.count("Color", 8); }
    get Color() { return this._color; }
    set Font(value) { this._font = value; this.count("Font", 8 + String(value).length); }
    get Font() { return this._font; }
    set LineWidth(value) { this._width = value; this.count("LineWidth", 8); }
    get LineWidth() { return this._width; }
    set LineDash(value) { this._dash = value; this.count("LineDash", 8 + (value ? value.length * 8 : 0)); }
    get LineDash() { return this._dash; }
    set LineCap(value) { this._cap = value; this.count("LineCap", 4); }
    get LineCap() { return this._cap; }
    set LineJoin(value) { this._join = value; this.count("LineJoin", 4); }
    get LineJoin() { return this._join; }
    set Antialias(value) { this._antialias = value; this.count("Antialias", 1); }
    get Antialias() { return this._antialias; }
    Push() { this.count("Push", 1); }
    Pop() { this.count("Pop", 1); }
    Translate() { this.count("Translate", 16); }
    Scale() { this.count("Scale", 16); }
    Rectangle() { this.count("Rectangle", 32); }
    Polygon(points) {
        this.points += points.length / 2;
        this.count("Polygon", 16 + points.length * 8);
    }
    Arc() { this.count("Arc", 32); }
    MoveTo() { this.count("MoveTo", 16); }
    LineTo() { this.count("LineTo", 16); }
    CurveTo() { this.count("CurveTo", 48); }
    ClosePath() { this.count("ClosePath", 1); }
    Fill() { this.count("Fill", 8); }
    Stroke() { this.count("Stroke", 8); }
    ClipRectangle() { this.count("ClipRectangle", 32); }
    Image() { this.count("Image", 16); }
    Text(text) {
        this.texts += String(text).length;
        this.count("Text", 8 + String(text).length);
    }
    TextWidth(text) { return String(text).length * 8; }
    TextHeight() { return 16; }
}

function nanoseconds(watch, calls) {
    return (watch.Elapsed * 1000000 / calls).toFixed(1);
}

function milliseconds(watch) {
    return watch.Elapsed.toFixed(1);
}

function compiled() {
    Console.WriteLine("== Compiled.of (loop included; the runtime printing this)");
    const count = 2000000;
    const sources = ["x", "x + y", "x^2 + y^2",
                     "sqrt(x^2 + y^2) + sin(x)*cos(y)",
                     "exp(-(x^2 + y^2)) + x/(1 + y^2)"];
    for (const source of sources) {
        const f = Compiled.of(source);
        if (!f) {
            Console.WriteLine(source + ": not compiled");
            continue;
        }
        let sum = 0;
        for (let i = 0; i < 100000; i++) {
            const t = (i & 1023) / 1024;
            sum += f(t, t + 1, 0) || 0;
        }
        const watch = new Stopwatch().Start();
        for (let i = 0; i < count; i++) {
            const t = (i & 1023) / 1024;
            sum += f(t, t + 1, 0) || 0;
        }
        watch.Stop();
        Console.WriteLine(source + ": " + nanoseconds(watch, count) +
                          " ns/call (" + sum.toFixed(1) + ")");
    }
    let sum = 0;
    const watch = new Stopwatch().Start();
    for (let i = 0; i < count; i++) {
        const t = (i & 1023) / 1024;
        const y = t + 1;
        sum += Math.sqrt(t * t + y * y) + Math.sin(t) * Math.cos(y);
    }
    watch.Stop();
    Console.WriteLine("inline sqrt(x^2+y^2)+sin(x)*cos(y): " +
                      nanoseconds(watch, count) + " ns/call (" + sum.toFixed(1) + ")");
}

function paper(name) {
    const path = Path.Join(Application.Directory, "..", "..", "examples", name);
    if (!File.Exists(path)) {
        Console.WriteLine("== " + name + ": not found at " + path);
        return;
    }
    Console.WriteLine("== " + name);
    const document = Document.parse(File.Load(path));
    const engine = new Engine();

    const eval0 = Qalculate.Eval;
    let calls = 0;
    Qalculate.Eval = function (...args) {
        calls++;
        return eval0.apply(Qalculate, args);
    };
    const pass = new Stopwatch().Start();
    engine.evaluateDocument(document, { scenes: false });
    pass.Stop();
    Console.WriteLine("pass without scenes: " + milliseconds(pass) + " ms, " +
                      calls + " Qalculate.Eval; = regions: " + Engine.numericRegions +
                      " by Numeric, " + Engine.symbolicRegions + " by GiAC, " +
                      Engine.qalculateRegions + " by Qalculate");
    calls = 0;

    const plots = [];
    for (const region of document.regions)
        if (region.type === "plot3d")
            plots.push(region);

    let total = 0;
    for (let i = 0; i < plots.length; i++) {
        const watch = new Stopwatch().Start();
        const scene = new Scene3D(plots[i]).build();
        watch.Stop();
        plots[i].scene = scene;
        plots[i].error = scene.errors.join("; ");
        total += watch.Elapsed;
        Console.WriteLine("  scene " + (i + 1) + ": " + milliseconds(watch) +
                          " ms (" + scene.curves.length + " curves, " +
                          scene.points.length + " points)");
    }
    Console.WriteLine("scenes: " + total.toFixed(1) + " ms over " +
                      plots.length + " plot" + (plots.length === 1 ? "" : "s") +
                      ", " + calls + " Qalculate.Eval");
    Qalculate.Eval = eval0;

    if (plots.length) {
        /* the figure's JavaScript, without a painter: warm, then three timed
         * draws and the best, since the machine is not quiet */
        const painter = new SilentPainter();
        Plot3D.drawRegion(painter, 540, 380, plots[0]);
        let best = 0, runs = [];
        for (let r = 0; r < 3; r++) {
            const draw = new Stopwatch().Start();
            for (const plot of plots)
                Plot3D.drawRegion(painter, 540, 380, plot);
            draw.Stop();
            runs.push(draw.Elapsed);
            if (r === 0 || draw.Elapsed < best)
                best = draw.Elapsed;
        }
        Console.WriteLine("Plot3D, silent painter: " + best.toFixed(1) +
                          " ms best of 3 over " + plots.length + " draw" +
                          (plots.length === 1 ? "" : "s") + " (" +
                          runs.map((v) => v.toFixed(0)).join(", ") + ")");

        /* what a worker draw list would cost to send and replay */
        const list = new ListPainter();
        const listed = new Stopwatch().Start();
        for (const plot of plots)
            Plot3D.drawRegion(list, 540, 380, plot);
        listed.Stop();
        Console.WriteLine("Plot3D, list: " + list.commands + " commands, " +
                          list.points.toFixed(0) + " points, " +
                          list.texts + " text chars, " +
                          (list.bytes / 1000000).toFixed(2) + " MB, " +
                          milliseconds(listed) + " ms to build");
        const names = [];
        for (const name in list.calls)
            names.push(name);
        names.sort();
        const summary = [];
        for (const name of names)
            summary.push(name + "=" + list.calls[name]);
        Console.WriteLine("  " + summary.join(" "));

        /* the sheet bitmap's two ways out: cairo's PNG decoded again, and the
         * surface kept as a Bitmap */
        if (typeof Drawing.ToBitmap === "function") {
            const w = 540, h = 380;
            const draw = (p, pw, ph) => {
                p.Scale(pw / w);
                Plot3D.drawRegion(p, w, h, plots[0]);
            };
            const viaPng = new Stopwatch().Start();
            const bytes2 = Drawing.ToPng(w, h, draw);
            const decoded = Bitmap.FromBytes(bytes2);
            viaPng.Stop();
            const direct = new Stopwatch().Start();
            const kept = Drawing.ToBitmap(w, h, draw);
            direct.Stop();
            Console.WriteLine("bitmap: png+decode " + milliseconds(viaPng) +
                              " ms (" + bytes2.Length + " bytes, " +
                              decoded.Width + "x" + decoded.Height +
                              "), tobitmap " +
                              milliseconds(direct) + " ms (" + kept.Width + "x" +
                              kept.Height + ")");
            /* the same figure with `ClipRectangle` shadowed by a no-op */
            const noClip = (p, pw, ph) => {
                p.ClipRectangle = () => {};
                p.Scale(pw / w);
                Plot3D.drawRegion(p, w, h, plots[0]);
            };
            const unclipped = new Stopwatch().Start();
            Drawing.ToBitmap(w, h, noClip);
            unclipped.Stop();
            Console.WriteLine("bitmap: no clip " + milliseconds(unclipped) + " ms");
        }
    }

    const out = Path.Join(Environment.TempDirectory, "perf-" + name + ".pdf");
    const pdf = new Stopwatch().Start();
    const pages = Pdf.write(out, document, engine);
    pdf.Stop();
    Console.WriteLine("Pdf.write: " + milliseconds(pdf) + " ms, " +
                      pages + " page" + (pages === 1 ? "" : "s") + " (" + out + ")");
}

/* Every solver path, one region per paper.  The answer is printed too, so a
 * faster path that answers otherwise shows. */
const solverCases = [
    ["an empty paper (the pass's own cost)", null],
    ["solve, linear 2x2", { type: "solve", equations: "x + y = 3\nx - y = 1", variables: "x, y" }],
    ["solve, circle and parabola (all roots)", { type: "solve", equations: "x^2 + y^2 = 4\ny = x^2 - 1", variables: "x, y" }],
    ["solve, cos(x) = x from a guess", { type: "solve", equations: "cos(x) = x", variables: "x", guess: "0.5" }],
    ["solve, exponential fit (4 equations, 2 unknowns)", { type: "solve", equations: "a*exp(b*0) = 2\na*exp(b*1) = 3\na*exp(b*2) = 4.4\na*exp(b*3) = 6.7", variables: "a, b", guess: "1.5, 0.4" }],
    ["solve, units (x [m])", { type: "solve", equations: "x^2*2 kg = 8 kg*m^2", variables: "x [m]" }],
    ["solve, a name of the paper", { type: "solve", equations: "k*x^2 = 12\nx*y = k", variables: "x, y" }, "k := 3"],
    ["ode, RK4 -y, 100 steps", { type: "ode", expression: "-y", x0: "0", y0: "1", x1: "2", steps: "100" }],
    ["ode, RK4 with units, 100 steps", { type: "ode", expression: "-y", x0: "0 min", y0: "1 km", x1: "2 min", steps: "100" }],
    ["ode, Dormand-Prince 1e-9", { type: "ode", expression: "-y", x0: "0", y0: "1", x1: "2", steps: "40", tolerance: "1e-9" }],
    ["ode, system of 2, Dormand-Prince 1e-9", { type: "ode", expression: "-y1\n-2*y2", x0: "0", y0: "1, 1", x1: "1", steps: "20", tolerance: "1e-9" }],
    ["ode, stiff -1000*y, 100 steps", { type: "ode", expression: "-1000*y", x0: "0", y0: "1", x1: "1", steps: "100", stiff: true }],
    ["ode, RK4 with an event, 100 steps", { type: "ode", expression: "-y", x0: "0", y0: "1", x1: "2", steps: "100", event: "y - 0.5" }],
    ["ode, second order, 100 steps", { type: "ode", order: 2, expression: "-y", x0: "0", y0: "1", dy0: "0", x1: "1.57079632679", steps: "100" }],
    ["solve, units, nonlinear (x [m], y [s])", { type: "solve", equations: "x^2 + (3 m/s)^2*y^2 = 25 m^2\nx = 1 m/s * y + 1 m", variables: "x [m], y [s]", guess: "2, 1" }],
    ["dae, y1' = -y2 with y1 + y2 = 1, 100 steps", { type: "ode", dae: true, expression: "y1' = -y2\n0 = y1 + y2 - 1", x0: "0", y0: "0, 1", x1: "1", steps: "100" }],
    ["dae with an event, 100 steps", { type: "ode", dae: true, expression: "y1' = -y2\n0 = y1 + y2 - 1", x0: "0", y0: "0, 1", x1: "1", steps: "100", event: "y1 + 0.5" }],
    ["ode, van der Pol, Dormand-Prince 1e-6", { type: "ode", expression: "y2\n(1 - y1^2)*y2 - y1", x0: "0", y0: "2, 0", x1: "20", steps: "200", tolerance: "1e-6" }]
];

function solvers() {
    Console.WriteLine("== solve blocks and ODE regions (median of 3 passes; Qalculate.Eval calls per pass)");
    const eval0 = Qalculate.Eval;
    let calls = 0;
    let empty = 0;
    Qalculate.Eval = function (...args) {
        calls++;
        return eval0.apply(Qalculate, args);
    };
    try {
        for (const [label, region, definition] of solverCases) {
            const times = [];
            let answer = "";
            let counted = 0;
            for (let run = 0; run < 3; run++) {
                const document = new Document("Perf");
                if (definition)
                    document.regions.push({ type: "math", source: definition });
                if (region)
                    document.regions.push(JSON.parse(JSON.stringify(region)));
                const engine = new Engine();
                calls = 0;
                const watch = new Stopwatch().Start();
                engine.evaluateDocument(document, { scenes: false });
                watch.Stop();
                times.push(watch.Elapsed);
                counted = calls;
                const done = region ? document.regions[document.regions.length - 1] : null;
                answer = !done ? "" : done.error ? "error: " + done.error
                                                 : String(done.result).split("\n")[0];
            }
            times.sort((a, b) => a - b);
            const ms = times[1];
            if (!region)
                empty = ms;
            const each = counted ? (ms - empty) * 1000 / counted : 0;
            Console.WriteLine(label + ": " + ms.toFixed(1) + " ms, " + counted + " Eval" +
                              (counted ? " (" + Math.max(each, 0).toFixed(0) +
                                         " us each past the empty pass)" : "") +
                              (answer ? " -> " + answer.substring(0, 70) : ""));
        }
    } finally {
        Qalculate.Eval = eval0;
    }
}

function Main() {
    Console.WriteLine("Math Papper performance");
    compiled();
    paper("3d-plots.mpaper");
    paper("parametric-surfaces.mpaper");
    paper("guide-examples.mpaper");
    paper("odes.mpaper");
    solvers();
}
