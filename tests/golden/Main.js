"use strict";

function Main() {
    const out = Application.Arguments[0];
    const document = Document.parse(
        File.Load(Path.Join(Application.Directory, "golden.mpaper")));
    const engine = new Engine();
    engine.evaluateDocument(document);
    Pdf.write(Path.Join(out, "golden.pdf"), document, engine);
    Drawing.Save(Path.Join(out, "golden.png"), 200, 100,
                 (p, width, height) => {
        p.Color = "#3584e4";
        p.Rectangle(10, 10, 80, 40);
        p.Fill();
        p.Color = "#e5a50a";
        p.LineWidth = 2;
        p.MoveTo(10, 80);
        p.LineTo(190, 20);
        p.Stroke();
        p.Color = "#2ec27e";
        p.Arc(150, 50, 20, 0, 360);
        p.Fill();
    });
}
