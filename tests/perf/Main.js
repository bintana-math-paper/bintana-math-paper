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
 *     total;
 *   - `Plot3D.drawRegion` over a painter that does nothing, which is the
 *     figure's JavaScript without cairo;
 *   - `Pdf.write` of the same paper, after the scenes.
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

    const pass = new Stopwatch().Start();
    engine.evaluateDocument(document, { scenes: false });
    pass.Stop();
    Console.WriteLine("pass without scenes: " + milliseconds(pass) + " ms");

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
                      plots.length + " plot" + (plots.length === 1 ? "" : "s"));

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
    }

    const out = Path.Join(Environment.TempDirectory, "perf-" + name + ".pdf");
    const pdf = new Stopwatch().Start();
    const pages = Pdf.write(out, document, engine);
    pdf.Stop();
    Console.WriteLine("Pdf.write: " + milliseconds(pdf) + " ms, " +
                      pages + " page" + (pages === 1 ? "" : "s") + " (" + out + ")");
}

function Main() {
    Console.WriteLine("Math Papper performance");
    compiled();
    paper("3d-plots.mpaper");
    paper("parametric-surfaces.mpaper");
    paper("guide-examples.mpaper");
    paper("odes.mpaper");
}
