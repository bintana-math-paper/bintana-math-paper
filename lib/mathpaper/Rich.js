/*
 * Rich -- the small inline markup of a text region.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 *
 * `**bold**`, `*italic*` and `- ` list items.  A backslash makes the next `*`,
 * `-` or backslash literal (`\*`, `\-`, `\\`); before anything else it is an
 * ordinary character.  The source stays the authoritative text, markers
 * included, and is what the document saves.
 *
 * What a person reads and edits is the **model** `parse` gives:
 *
 *   { text, marks, bullets }
 *
 * `text` is the visible text, its paragraphs joined by "\n"; `marks` holds a
 * number per character of `text` (`Rich.Bold` | `Rich.Italic`, 0 for a
 * newline); `bullets` a boolean per paragraph.  A plain region's model is its
 * source with no marks and no bullets.  `serialize` is the inverse, so an
 * editor works on the model and the document keeps the source.
 */
"use strict";

export class Rich {

    static get Bold() { return 1; }
    static get Italic() { return 2; }
    static get LinkColor() { return "#1a5fb4"; }

    /* `[label](target)` at `at`, if it is one: the label is visible text and
     * the target is a URI, `#name` or `#page:3`.  Escapes make `\]`, `\[`,
     * `\\)` and `\\(` literal, and parentheses in the target may nest, so a
     * URL with its own `(...)` survives. */
    static matchLink(source, at) {
        if (source[at] !== "[")
            return null;
        let label = "";
        let i = at + 1;
        while (i < source.length) {
            const c = source[i];
            if (c === "\\" && i + 1 < source.length &&
                (source[i + 1] === "]" || source[i + 1] === "[" ||
                 source[i + 1] === "\\")) {
                label += source[i + 1];
                i += 2;
                continue;
            }
            if (c === "]")
                break;
            if (c === "\n")
                return null;
            label += c;
            i++;
        }
        if (i + 1 >= source.length || source[i] !== "]" ||
            source[i + 1] !== "(" || !label)
            return null;
        i += 2;
        let depth = 1;
        let target = "";
        while (i < source.length) {
            const c = source[i];
            if (c === "\\" && i + 1 < source.length &&
                (source[i + 1] === ")" || source[i + 1] === "(" ||
                 source[i + 1] === "\\")) {
                target += source[i + 1];
                i += 2;
                continue;
            }
            if (c === "\n")
                return null;
            if (c === "(") {
                depth++;
            } else if (c === ")") {
                depth--;
                if (depth === 0) {
                    i++;
                    break;
                }
            }
            target += c;
            i++;
        }
        if (depth !== 0 || !target.trim())
            return null;
        return { text: label, target: target.trim(), end: i };
    }

    /* The runs of one stretch of source, bold and italic toggled by the
     * markers; `state` carries the flags in and out, so a paragraph can
     * continue where the line before it left off. */
    static scan(source, state) {
        const runs = [];
        let current = "";
        let bold = !!(state && state.bold), italic = !!(state && state.italic);
        const push = () => {
            if (current) {
                runs.push({ text: current, bold: bold, italic: italic });
                current = "";
            }
        };
        let i = 0;
        while (i < source.length) {
            const c = source[i];
            if (c === "\\" && i + 1 < source.length &&
                (source[i + 1] === "*" || source[i + 1] === "\\" ||
                 source[i + 1] === "-" || source[i + 1] === "[" ||
                 source[i + 1] === "]")) {
                current += source[i + 1];
                i += 2;
                continue;
            }
            if (c === "[") {
                const link = Rich.matchLink(source, i);
                if (link) {
                    push();
                    runs.push({ text: link.text, bold: bold,
                                italic: italic, link: link.target });
                    i = link.end;
                    continue;
                }
            }
            if (source.slice(i, i + 2) === "**") {
                push();
                bold = !bold;
                i += 2;
                continue;
            }
            if (c === "*") {
                push();
                italic = !italic;
                i++;
                continue;
            }
            current += c;
            i++;
        }
        push();
        if (state) {
            state.bold = bold;
            state.italic = italic;
        }
        return runs;
    }

    static runs(text) {
        return Rich.scan(Rich.string(text), null);
    }

    /* The link runs of a plain region: its `*` and `- ` are literal, but a
     * `[label](target)` is still one. */
    static scanLinks(source) {
        const runs = [];
        let current = "";
        const push = () => {
            if (current) {
                runs.push({ text: current });
                current = "";
            }
        };
        let i = 0;
        while (i < source.length) {
            const c = source[i];
            if (c === "\\" && i + 1 < source.length &&
                (source[i + 1] === "\\" || source[i + 1] === "[" ||
                 source[i + 1] === "]")) {
                current += source[i + 1];
                i += 2;
                continue;
            }
            if (c === "[") {
                const link = Rich.matchLink(source, i);
                if (link) {
                    push();
                    runs.push({ text: link.text, link: link.target });
                    i = link.end;
                    continue;
                }
            }
            current += c;
            i++;
        }
        push();
        return runs;
    }

    static string(text) {
        return String(text === undefined || text === null ? "" : text);
    }

    static plain(text) {
        const runs = Rich.runs(text);
        let out = "";
        for (let i = 0; i < runs.length; i++)
            out += runs[i].text;
        return out;
    }

    /* The model of a region's source.  A rich source is read a line at a
     * time: a line that starts with `- ` is a list item, and the bold and
     * italic flags carry from one prose line to the next but start afresh at
     * an item and after one, which is how the blocks were always drawn. */
    static parse(source, rich) {
        const text = Rich.string(source);
        if (!rich) {
            let out = "";
            const marks = [];
            const links = [];
            const runs = Rich.scanLinks(text);
            for (let r = 0; r < runs.length; r++) {
                const start = out.length;
                out += runs[r].text;
                for (let k = 0; k < runs[r].text.length; k++)
                    marks.push(0);
                if (runs[r].link)
                    links.push({ start: start, end: out.length,
                                 target: runs[r].link });
            }
            return { text: out, marks: marks, links: links,
                     bullets: out.split("\n").map(() => false) };
        }
        const lines = text.split("\n");
        let out = "";
        const marks = [];
        const links = [];
        const bullets = [];
        let state = { bold: false, italic: false };
        let afterItem = false;
        for (let l = 0; l < lines.length; l++) {
            const item = lines[l].slice(0, 2) === "- ";
            if (item || afterItem)
                state = { bold: false, italic: false };
            afterItem = item;
            if (l > 0) {
                out += "\n";
                marks.push(0);
            }
            bullets.push(item);
            const runs = Rich.scan(item ? lines[l].slice(2) : lines[l], state);
            for (let r = 0; r < runs.length; r++) {
                const mark = (runs[r].bold ? Rich.Bold : 0) |
                             (runs[r].italic ? Rich.Italic : 0);
                const start = out.length;
                out += runs[r].text;
                for (let k = 0; k < runs[r].text.length; k++)
                    marks.push(mark);
                if (runs[r].link)
                    links.push({ start: start, end: out.length,
                                 target: runs[r].link });
            }
        }
        return { text: out, marks: marks, bullets: bullets, links: links };
    }

    /* The source of a model.  A plain region saves its text; a rich one
     * writes each paragraph's markers and closes them at its end, so a list
     * item never starts inside a run.  A literal `*`, bracket or backslash
     * is escaped, and so is a paragraph that is not an item but starts with
     * `- `.  A link is written back as `[label](target)`. */
    static serialize(model, rich) {
        const links = Array.isArray(model.links) ? model.links : [];
        const paragraphs = model.text.split("\n");
        const out = [];
        let at = 0;
        for (let p = 0; p < paragraphs.length; p++) {
            const line = paragraphs[p];
            const start = at, end = at + line.length;
            let written = rich && model.bullets[p] ? "- " : "";
            let bold = false, italic = false;
            for (let i = start; i < end; i++) {
                const c = model.text[i];
                const starting = links.find(link => link.start === i);
                const inside = links.find(link => link.start <= i &&
                                                  i < link.end);
                if (starting) {
                    /* The label is one run: its first character's marks
                     * decide the markers around it. */
                    if (rich) {
                        const mark = model.marks[i] || 0;
                        const wantBold = (mark & Rich.Bold) !== 0;
                        const wantItalic = (mark & Rich.Italic) !== 0;
                        if (wantBold !== bold) {
                            written += "**";
                            bold = wantBold;
                        }
                        if (wantItalic !== italic) {
                            written += "*";
                            italic = wantItalic;
                        }
                    }
                    written += "[";
                }
                if (inside) {
                    /* The label is literal to the reader: only the three
                     * characters that would end or nest it are escaped. */
                    if (c === "\\" || c === "]" || c === "[")
                        written += "\\" + c;
                    else
                        written += c;
                } else {
                    if (rich) {
                        const mark = model.marks[i] || 0;
                        const wantBold = (mark & Rich.Bold) !== 0;
                        const wantItalic = (mark & Rich.Italic) !== 0;
                        if (wantBold !== bold) {
                            written += "**";
                            bold = wantBold;
                        }
                        if (wantItalic !== italic) {
                            written += "*";
                            italic = wantItalic;
                        }
                    }
                    if (c === "\\" || c === "[" || c === "]")
                        written += "\\" + c;
                    else if (rich && c === "*")
                        written += "\\*";
                    else if (rich && c === "-" && i === start &&
                             !model.bullets[p] && line[1] === " ")
                        written += "\\-";
                    else
                        written += c;
                }
                const ending = links.find(link => link.end === i + 1);
                if (ending)
                    written += "](" + ending.target + ")";
            }
            if (bold)
                written += "**";
            if (italic)
                written += "*";
            out.push(written);
            at += line.length + 1;
        }
        return out.join("\n");
    }

    static escape(text) {
        return text.split("&").join("&amp;")
                   .split("<").join("&lt;")
                   .split(">").join("&gt;");
    }

    /* Pango markup for `model.text` from `from` to `to`, whose laid-out text
     * is exactly that slice: an index into one is an index into the other.
     * `underline` is an optional [from, to) range drawn underlined (what an
     * input method is still composing). */
    static markupRange(model, from, to, underline) {
        const links = Array.isArray(model.links) ? model.links : [];
        const targetAt = (offset) => {
            const item = links.find(link => link.start <= offset &&
                                            offset < link.end);
            return item ? item.target : null;
        };
        let out = "";
        let i = from;
        while (i < to) {
            const mark = model.marks[i] || 0;
            const under = !!underline && i >= underline[0] && i < underline[1];
            const target = targetAt(i);
            let j = i + 1;
            while (j < to && (model.marks[j] || 0) === mark &&
                   (!!underline && j >= underline[0] && j < underline[1]) === under &&
                   targetAt(j) === target)
                j++;
            let value = Rich.escape(model.text.slice(i, j));
            if (under || target)
                value = "<u>" + value + "</u>";
            if (target)
                value = '<span foreground="' + Rich.LinkColor + '">' +
                        value + "</span>";
            if (mark & Rich.Italic)
                value = "<i>" + value + "</i>";
            if (mark & Rich.Bold)
                value = "<b>" + value + "</b>";
            out += value;
            i = j;
        }
        return out;
    }

    /* The runs as Pango markup, escaped, with no bullet. */
    static pango(text) {
        const runs = Rich.runs(text);
        let out = "";
        for (let i = 0; i < runs.length; i++) {
            let value = Rich.escape(runs[i].text);
            if (runs[i].italic)
                value = "<i>" + value + "</i>";
            if (runs[i].bold)
                value = "<b>" + value + "</b>";
            out += value;
        }
        return out;
    }

    /* The same markup with `- ` list items shown as bullets, for a label. */
    static markup(text) {
        const model = Rich.parse(text, true);
        const lines = [];
        let at = 0;
        const paragraphs = model.text.split("\n");
        for (let p = 0; p < paragraphs.length; p++) {
            lines.push((model.bullets[p] ? "• " : "") +
                       Rich.markupRange(model, at, at + paragraphs[p].length));
            at += paragraphs[p].length + 1;
        }
        return lines.join("\n");
    }
}
