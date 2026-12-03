"use strict";

function Main() {
    const out = Application.Arguments[0] || "/tmp/math-audit";
    Directory.Make(out);
    const corpus = JSON.parse(File.Load(
        Path.Join(Application.Directory, "corpus.json")));
    let html = "<!DOCTYPE html>\n<html lang=\"en\">\n<head>\n" +
               "<meta charset=\"utf-8\">\n<title>Formula audit</title>\n" +
               "<style>\n" +
               "body { font-family: sans-serif; margin: 2em; }\n" +
               "section { border-bottom: 1px solid #ddd; padding: .8em 0; }\n" +
               ".source { font-family: monospace; color: #555; }\n" +
               ".row { display: flex; gap: 3em; align-items: center; }\n" +
               ".app img { background: #fff; border: 1px solid #eee; }\n" +
               ".mml { font-size: 1.8em; }\n" +
               ".note { color: #444; max-width: 60em; }\n" +
               "</style>\n</head>\n<body>\n" +
               "<h1>Formula audit: MathLayout vs MathML</h1>\n" +
               "<p class=\"source\">The left image is MathLayout; the right " +
               "is the same source as MathML rendered by the browser.</p>\n" +
               "<p class=\"note\">Two differences are deliberate: a whole " +
               "numerator or denominator is set without the parentheses that " +
               "wrapped it (the fraction bar groups), and the app draws at " +
               "its document font size while the browser page uses 1.8em.</p>\n";

    for (let i = 0; i < corpus.formulas.length; i++) {
        const formula = corpus.formulas[i];
        const box = MathLayout.layout(formula);
        if (!box) {
            html += "<section><div class=\"source\">" + formula +
                    "</div><p>MathLayout could not lay this out.</p></section>\n";
            continue;
        }
        const width = Math.max(180, Math.ceil(box.w + 28));
        const height = Math.max(56, Math.ceil(box.h + 28));
        const scale = 1.5;
        const name = "app-" + (i + 1) + ".png";
        Drawing.Save(Path.Join(out, name), width * scale, height * scale,
                     (p, w, h) => {
            p.Scale(scale);
            p.Color = "#111111";
            MathLayout.draw(p, 14, 14, formula, width - 28, height - 28);
        });
        html += "<section><div class=\"source\">" + formula +
                "</div><div class=\"row\"><div class=\"app\"><img src=\"" +
                name + "\"></div><div class=\"mml\">" +
                Mathml.math(formula) + "</div></div></section>\n";
    }
    html += "</body>\n</html>\n";
    File.Save(Path.Join(out, "audit.html"), html);
    Console.WriteLine(out);
}
