/*
 * Rich -- the small inline markup of a text region.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 *
 * `**bold**` and `*italic*`; a run keeps its text and its two flags, and the
 * three renderers (Pango markup, the PDF and LaTeX) read the same runs.  The
 * source stays the authoritative text, markers included.
 */
"use strict";

export class Rich {

    static runs(text) {
        const source = String(text === undefined || text === null ? "" : text);
        const runs = [];
        let current = "";
        let bold = false, italic = false;
        const push = () => {
            if (current) {
                runs.push({ text: current, bold: bold, italic: italic });
                current = "";
            }
        };
        let i = 0;
        while (i < source.length) {
            if (source.slice(i, i + 2) === "**") {
                push();
                bold = !bold;
                i += 2;
                continue;
            }
            if (source[i] === "*") {
                push();
                italic = !italic;
                i++;
                continue;
            }
            current += source[i];
            i++;
        }
        push();
        return runs;
    }

    static plain(text) {
        const runs = Rich.runs(text);
        let out = "";
        for (let i = 0; i < runs.length; i++)
            out += runs[i].text;
        return out;
    }

    static markup(text) {
        const runs = Rich.runs(text);
        let out = "";
        for (let i = 0; i < runs.length; i++) {
            let value = runs[i].text;
            value = value.split("&").join("&amp;");
            value = value.split("<").join("&lt;");
            value = value.split(">").join("&gt;");
            if (runs[i].bold)
                value = "<b>" + value + "</b>";
            else if (runs[i].italic)
                value = "<i>" + value + "</i>";
            out += value;
        }
        out = out.split("\n- ").join("\n• ");
        if (out.slice(0, 2) === "- ")
            out = "• " + out.slice(2);
        return out;
    }
}
