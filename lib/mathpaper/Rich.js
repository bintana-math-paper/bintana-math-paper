/*
 * Rich -- the small inline markup of a text region.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 *
 * `**bold**`, `*italic*`, `__underline__`, `~~strikethrough~~`, `^superscript^`,
 * `~subscript~`, `$…$` inline math, `- ` bullet items, `1. ` numbered items
 * and `[color=#rrggbb]…[/color]` or `[bg=#rrggbb]…[/bg]` spans.  A backslash
 * makes the next marker literal (`\*`, `\_`, `\~`, `\^`, `\-`, `\[`, `\]`,
 * `\$`, `\.` and `\\`); before anything else it is an ordinary character.
 * The source stays the authoritative text, markers included, and is what the
 * document saves.
 *
 * What a person reads and edits is the **model** `parse` gives:
 *
 *   { text, marks, bullets, numbers, colors, bgs, links, maths }
 *
 * `text` is the visible text, its paragraphs joined by "\n"; `marks` holds a
 * number per character of `text` (`Rich.Bold` | `Rich.Italic` |
 * `Rich.Underline` | `Rich.Strike` | `Rich.Superscript` | `Rich.Subscript`,
 * 0 for a newline); `bullets` and `numbers`
 * a flag per paragraph; `colors` and `bgs` a `#rrggbb` per character ("" for
 * none); `maths` a `{ start, end, source }` per inline formula, whose source
 * is the text between those offsets.  A plain region's model is its source
 * with no marks and no lists.  `serialize` is the inverse, so an editor works
 * on the model and the document keeps the source.
 */
"use strict";

export class Rich {

    static get Bold() { return 1; }
    static get Italic() { return 2; }
    static get Underline() { return 4; }
    static get Strike() { return 8; }
    static get Superscript() { return 16; }
    static get Subscript() { return 32; }
    static get LinkColor() { return "#1a5fb4"; }

    /* A colour as `#rrggbb`, from the `rgb(…)`/`rgba(…)` a ColorButton or
     * Dialog.Color answers, or from a hex colour in the source.  `""` means
     * no colour, and anything that is not a colour is no colour too. */
    static color(value) {
        const text = String(value === undefined || value === null
                            ? "" : value).trim().toLowerCase();
        if (!text || text === "transparent")
            return "";
        let match = new Regex(/^#([0-9a-f]{6})$/).Match(text);
        if (match)
            return "#" + match.Group(1);
        match = new Regex(/^#([0-9a-f]{3})$/).Match(text);
        if (match) {
            const hex = match.Group(1);
            return "#" + hex[0] + hex[0] + hex[1] + hex[1] + hex[2] + hex[2];
        }
        match = new Regex(/^rgba?\(\s*([0-9.]+)\s*,\s*([0-9.]+)\s*,\s*([0-9.]+)/)
                .Match(text);
        if (!match)
            return "";
        let out = "#";
        for (let i = 1; i <= 3; i++) {
            const channel = Math.max(0, Math.min(255,
                Math.round(Number(match.Group(i)))));
            out += (channel < 16 ? "0" : "") + channel.toString(16);
        }
        return out;
    }

    /* A `[color=…]`, `[bg=…]`, `[/color]` or `[/bg]` tag at `at`. */
    static matchTag(source, at) {
        if (source[at] !== "[")
            return null;
        const close = new Regex(/^\[\/(color|bg)\]/).Match(source.slice(at));
        if (close)
            return { kind: close.Group(1), close: true, value: "",
                     end: at + close.Length };
        const open = new Regex(/^\[(color|bg)=([^\]]+)\]/).Match(source.slice(at));
        if (open) {
            const value = Rich.color(open.Group(2));
            if (value)
                return { kind: open.Group(1), close: false, value: value,
                         end: at + open.Length };
        }
        return null;
    }

    /* An inline formula `$…$` at `at`, if it is one: the content is one line
     * and non-empty after trimming, and `\$` inside is a literal dollar.  A
     * dollar with no closing partner is ordinary text. */
    static matchMath(source, at) {
        if (source[at] !== "$")
            return null;
        let i = at + 1;
        let value = "";
        while (i < source.length) {
            const c = source[i];
            if (c === "\n")
                return null;
            if (c === "\\" && i + 1 < source.length && source[i + 1] === "$") {
                value += "$";
                i += 2;
                continue;
            }
            if (c === "$") {
                const text = value.trim();
                if (!text)
                    return null;
                return { text: text, end: i + 1 };
            }
            value += c;
            i++;
        }
        return null;
    }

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

    /* The runs of one stretch of source, bold, italic, underline, strike,
     * colour and background toggled by the markers; `state` carries the flags
     * in and out, so a paragraph can continue where the line before it left
     * off. */
    static scan(source, state) {
        const runs = [];
        let current = "";
        let bold = !!(state && state.bold);
        let italic = !!(state && state.italic);
        let underline = !!(state && state.underline);
        let strike = !!(state && state.strike);
        let superscript = !!(state && state.superscript);
        let subscript = !!(state && state.subscript);
        let color = (state && state.color) || "";
        let bg = (state && state.bg) || "";
        const colorStack = state ? (state.colorStack || (state.colorStack = []))
                                 : [];
        const bgStack = state ? (state.bgStack || (state.bgStack = [])) : [];
        const push = () => {
            if (current) {
                runs.push({ text: current, bold: bold, italic: italic,
                            underline: underline, strike: strike,
                            superscript: superscript, subscript: subscript,
                            color: color, bg: bg });
                current = "";
            }
        };
        let i = 0;
        while (i < source.length) {
            const c = source[i];
            if (c === "\\" && i + 1 < source.length &&
                (source[i + 1] === "*" || source[i + 1] === "\\" ||
                 source[i + 1] === "-" || source[i + 1] === "[" ||
                 source[i + 1] === "]" || source[i + 1] === "_" ||
                 source[i + 1] === "~" || source[i + 1] === "^" ||
                 source[i + 1] === "$" || source[i + 1] === ".")) {
                current += source[i + 1];
                i += 2;
                continue;
            }
            if (c === "$") {
                const math = Rich.matchMath(source, i);
                if (math) {
                    push();
                    runs.push({ text: math.text, bold: bold, italic: italic,
                                underline: underline, strike: strike,
                                superscript: superscript, subscript: subscript,
                                color: color, bg: bg, math: math.text });
                    i = math.end;
                    continue;
                }
            }
            if (c === "[") {
                const link = Rich.matchLink(source, i);
                if (link) {
                    push();
                    runs.push({ text: link.text, bold: bold, italic: italic,
                                underline: underline, strike: strike,
                                superscript: superscript, subscript: subscript,
                                color: color, bg: bg, link: link.target });
                    i = link.end;
                    continue;
                }
                const tag = Rich.matchTag(source, i);
                if (tag) {
                    push();
                    if (tag.kind === "color") {
                        if (tag.close)
                            color = colorStack.length ? colorStack.pop() : "";
                        else {
                            colorStack.push(color);
                            color = tag.value;
                        }
                    } else {
                        if (tag.close)
                            bg = bgStack.length ? bgStack.pop() : "";
                        else {
                            bgStack.push(bg);
                            bg = tag.value;
                        }
                    }
                    i = tag.end;
                    continue;
                }
            }
            if (source.slice(i, i + 2) === "**") {
                push();
                bold = !bold;
                i += 2;
                continue;
            }
            if (source.slice(i, i + 2) === "__") {
                push();
                underline = !underline;
                i += 2;
                continue;
            }
            if (source.slice(i, i + 2) === "~~") {
                push();
                strike = !strike;
                i += 2;
                continue;
            }
            if (c === "^") {
                push();
                superscript = !superscript;
                if (superscript)
                    subscript = false;
                i++;
                continue;
            }
            if (c === "~") {
                push();
                subscript = !subscript;
                if (subscript)
                    superscript = false;
                i++;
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
            state.underline = underline;
            state.strike = strike;
            state.superscript = superscript;
            state.subscript = subscript;
            state.color = color;
            state.bg = bg;
        }
        return runs;
    }

    static runs(text) {
        return Rich.scan(Rich.string(text), null);
    }

    /* The link runs of a plain region: its `*`, `_`, `~` and `- ` are
     * literal, but a `[label](target)` is still one. */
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

    static freshState() {
        return { bold: false, italic: false, underline: false, strike: false,
                 superscript: false, subscript: false,
                 color: "", bg: "", colorStack: [], bgStack: [] };
    }

    /* The model of a region's source.  A rich source is read a line at a
     * time: a line that starts with `- ` is a bullet item, one that starts
     * with `1. ` a numbered one, and the marks carry from one prose line to
     * the next but start afresh at an item and after one, which is how the
     * blocks were always drawn. */
    static parse(source, rich) {
        const text = Rich.string(source);
        if (!rich) {
            let out = "";
            const marks = [];
            const colors = [];
            const bgs = [];
            const links = [];
            const maths = [];
            const runs = Rich.scanLinks(text);
            for (let r = 0; r < runs.length; r++) {
                const start = out.length;
                out += runs[r].text;
                for (let k = 0; k < runs[r].text.length; k++) {
                    marks.push(0);
                    colors.push("");
                    bgs.push("");
                }
                if (runs[r].link)
                    links.push({ start: start, end: out.length,
                                 target: runs[r].link });
            }
            return { text: out, marks: marks, links: links, maths: maths,
                     bullets: out.split("\n").map(() => false),
                     numbers: out.split("\n").map(() => false),
                     colors: colors, bgs: bgs };
        }
        const lines = text.split("\n");
        let out = "";
        const marks = [];
        const colors = [];
        const bgs = [];
        const links = [];
        const maths = [];
        const bullets = [];
        const numbers = [];
        let state = Rich.freshState();
        let afterItem = false;
        for (let l = 0; l < lines.length; l++) {
            const numbered = new Regex(/^\d+\. /).Match(lines[l]);
            const item = !numbered && lines[l].slice(0, 2) === "- ";
            if (item || numbered || afterItem)
                state = Rich.freshState();
            afterItem = item || !!numbered;
            if (l > 0) {
                out += "\n";
                marks.push(0);
                colors.push("");
                bgs.push("");
            }
            bullets.push(item);
            numbers.push(!!numbered);
            const body = numbered ? lines[l].slice(numbered.Length)
                                  : item ? lines[l].slice(2) : lines[l];
            const runs = Rich.scan(body, state);
            for (let r = 0; r < runs.length; r++) {
                const mark = (runs[r].bold ? Rich.Bold : 0) |
                             (runs[r].italic ? Rich.Italic : 0) |
                             (runs[r].underline ? Rich.Underline : 0) |
                             (runs[r].strike ? Rich.Strike : 0) |
                             (runs[r].superscript ? Rich.Superscript : 0) |
                             (runs[r].subscript ? Rich.Subscript : 0);
                const start = out.length;
                out += runs[r].text;
                for (let k = 0; k < runs[r].text.length; k++) {
                    marks.push(mark);
                    colors.push(runs[r].color || "");
                    bgs.push(runs[r].bg || "");
                }
                if (runs[r].math !== undefined)
                    maths.push({ start: start, end: out.length,
                                 source: runs[r].math });
                if (runs[r].link)
                    links.push({ start: start, end: out.length,
                                 target: runs[r].link });
            }
        }
        return { text: out, marks: marks, bullets: bullets, numbers: numbers,
                 links: links, maths: maths, colors: colors, bgs: bgs };
    }

    /* A model restricted to the half-open range `from`..`to` of its visible
     * text, for a text region that continues another.  Marks, colours,
     * links, inline formulas and paragraph flags keep their alignment with
     * the slice; a span cut by the range keeps its remaining part. */
    static slice(model, from, to) {
        const text = Rich.string(model && model.text);
        const n = text.length;
        from = Math.max(0, Math.min(n, Math.floor(Number(from) || 0)));
        to = Math.max(from, Math.min(n, Math.floor(Number(to) || 0)));
        const part = text.slice(from, to);
        const pick = (list, fallback) => {
            const source = Array.isArray(list) ? list : [];
            const out = [];
            for (let i = from; i < to; i++)
                out.push(source[i] === undefined ? fallback : source[i]);
            return out;
        };
        const marks = pick(model && model.marks, 0);
        const colors = pick(model && model.colors, "");
        const bgs = pick(model && model.bgs, "");
        const starts = [0];
        for (let i = 0; i < n; i++)
            if (text[i] === "\n")
                starts.push(i + 1);
        let line = 0;
        while (line + 1 < starts.length && starts[line + 1] <= from)
            line++;
        const paragraphs = part.split("\n");
        const bullets = [];
        const numbers = [];
        for (let p = 0; p < paragraphs.length; p++) {
            const at = line + p;
            bullets.push(Array.isArray(model && model.bullets) &&
                         model.bullets[at] === true);
            numbers.push(Array.isArray(model && model.numbers) &&
                         model.numbers[at] === true);
        }
        const spans = (list) => {
            const out = [];
            const source = Array.isArray(list) ? list : [];
            for (let i = 0; i < source.length; i++) {
                const span = source[i];
                const start = Math.max(from, Number(span.start) || 0);
                const end = Math.min(to, Number(span.end) || 0);
                if (end <= start)
                    continue;
                const copy = { ...span, start: start - from, end: end - from };
                out.push(copy);
            }
            return out;
        };
        return { text: part, marks: marks, colors: colors, bgs: bgs,
                 bullets: bullets, numbers: numbers,
                 links: spans(model && model.links),
                 maths: spans(model && model.maths) };
    }

    /* The source of a model.  A plain region saves its text; a rich one
     * writes each paragraph's markers and closes them at its end, so a list
     * item never starts inside a run.  A literal marker is escaped, and so is
     * a paragraph that is not an item but starts with `- ` or `1. `.  A link
     * is written back as `[label](target)`. */
    static serialize(model, rich) {
        const links = Array.isArray(model.links) ? model.links : [];
        const maths = Array.isArray(model.maths) ? model.maths : [];
        const colors = Array.isArray(model.colors) ? model.colors : [];
        const bgs = Array.isArray(model.bgs) ? model.bgs : [];
        const bullets = Array.isArray(model.bullets) ? model.bullets : [];
        const numbers = Array.isArray(model.numbers) ? model.numbers : [];
        const paragraphs = model.text.split("\n");
        const out = [];
        let at = 0;
        let ordinal = 0;
        for (let p = 0; p < paragraphs.length; p++) {
            const line = paragraphs[p];
            const start = at, end = at + line.length;
            const numbered = rich && !!numbers[p];
            if (numbered)
                ordinal++;
            else
                ordinal = 0;
            let written = numbered ? ordinal + ". "
                                   : rich && bullets[p] ? "- " : "";
            let bold = false, italic = false, underline = false, strike = false;
            let superscript = false, subscript = false;
            let color = "", bg = "";
            const setColor = (next) => {
                if (next === color)
                    return;
                if (bg)
                    written += "[/bg]";
                if (color)
                    written += "[/color]";
                color = next;
                if (color)
                    written += "[color=" + color + "]";
                if (bg)
                    written += "[bg=" + bg + "]";
            };
            const setBg = (next) => {
                if (next === bg)
                    return;
                if (bg)
                    written += "[/bg]";
                bg = next;
                if (bg)
                    written += "[bg=" + bg + "]";
            };
            const setMarks = (mark) => {
                const wantBold = (mark & Rich.Bold) !== 0;
                const wantItalic = (mark & Rich.Italic) !== 0;
                const wantUnderline = (mark & Rich.Underline) !== 0;
                const wantStrike = (mark & Rich.Strike) !== 0;
                const wantSuperscript = (mark & Rich.Superscript) !== 0;
                const wantSubscript = (mark & Rich.Subscript) !== 0;
                if (wantBold !== bold) {
                    written += "**";
                    bold = wantBold;
                }
                if (wantItalic !== italic) {
                    written += "*";
                    italic = wantItalic;
                }
                if (wantUnderline !== underline) {
                    written += "__";
                    underline = wantUnderline;
                }
                if (wantStrike !== strike) {
                    written += "~~";
                    strike = wantStrike;
                }
                if (wantSuperscript !== superscript) {
                    written += "^";
                    superscript = wantSuperscript;
                    if (superscript)
                        subscript = false;
                }
                if (wantSubscript !== subscript) {
                    written += "~";
                    subscript = wantSubscript;
                    if (subscript)
                        superscript = false;
                }
            };
            for (let i = start; i < end; i++) {
                const c = model.text[i];
                const starting = links.find(link => link.start === i);
                const inside = links.find(link => link.start <= i &&
                                                  i < link.end);
                const math = rich && !inside
                           ? maths.find(span => span.start <= i &&
                                                i < span.end) : null;
                if (!inside || starting) {
                    setMarks(model.marks[i] || 0);
                    if (rich) {
                        setColor(colors[i] || "");
                        setBg(bgs[i] || "");
                    }
                }
                if (starting)
                    written += "[";
                if (math) {
                    const value = Rich.string(math.source)
                                       .split("$").join("\\$");
                    written += "$" + value + "$";
                    i = math.end - 1;
                    continue;
                }
                if (inside) {
                    /* The label is literal to the reader: only the three
                     * characters that would end or nest it are escaped. */
                    if (c === "\\" || c === "]" || c === "[")
                        written += "\\" + c;
                    else
                        written += c;
                } else {
                    if (c === "\\" || c === "[" || c === "]")
                        written += "\\" + c;
                    else if (rich && c === "$")
                        written += "\\$";
                    else if (rich && c === "*")
                        written += "\\*";
                    else if (rich && (c === "^" || c === "~"))
                        written += "\\" + c;
                    else if (rich && c === "_" && model.text[i + 1] === "_")
                        written += "\\" + c;
                    else if (rich && c === "-" && i === start &&
                             !bullets[p] && line[1] === " ")
                        written += "\\-";
                    else if (rich && c === "." && !numbered &&
                             i - start >= 1 && model.text[i + 1] === " " &&
                             new Regex(/^\d+$/).IsMatch(
                                 model.text.slice(start, i)))
                        written += "\\.";
                    else
                        written += c;
                }
                const ending = links.find(link => link.end === i + 1);
                if (ending)
                    written += "](" + ending.target + ")";
            }
            if (bg)
                written += "[/bg]";
            if (color)
                written += "[/color]";
            if (bold)
                written += "**";
            if (italic)
                written += "*";
            if (underline)
                written += "__";
            if (strike)
                written += "~~";
            if (superscript)
                written += "^";
            if (subscript)
                written += "~";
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
        const colors = Array.isArray(model.colors) ? model.colors : [];
        const bgs = Array.isArray(model.bgs) ? model.bgs : [];
        const targetAt = (offset) => {
            const item = links.find(link => link.start <= offset &&
                                            offset < link.end);
            return item ? item.target : null;
        };
        let out = "";
        let i = from;
        while (i < to) {
            const mark = model.marks[i] || 0;
            const color = colors[i] || "";
            const bg = bgs[i] || "";
            const under = !!underline && i >= underline[0] && i < underline[1];
            const target = targetAt(i);
            let j = i + 1;
            while (j < to && (model.marks[j] || 0) === mark &&
                   (colors[j] || "") === color && (bgs[j] || "") === bg &&
                   (!!underline && j >= underline[0] && j < underline[1]) === under &&
                   targetAt(j) === target)
                j++;
            let value = Rich.escape(model.text.slice(i, j));
            if ((mark & Rich.Underline) || under || target)
                value = "<u>" + value + "</u>";
            if (mark & Rich.Strike)
                value = "<s>" + value + "</s>";
            if (mark & Rich.Superscript)
                value = "<sup>" + value + "</sup>";
            if (mark & Rich.Subscript)
                value = "<sub>" + value + "</sub>";
            const foreground = color || (target ? Rich.LinkColor : "");
            if (foreground || bg) {
                let span = "<span";
                if (foreground)
                    span += ' foreground="' + foreground + '"';
                if (bg)
                    span += ' background="' + bg + '"';
                value = span + ">" + value + "</span>";
            }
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
            if (runs[i].underline)
                value = "<u>" + value + "</u>";
            if (runs[i].strike)
                value = "<s>" + value + "</s>";
            if (runs[i].superscript)
                value = "<sup>" + value + "</sup>";
            if (runs[i].subscript)
                value = "<sub>" + value + "</sub>";
            if (runs[i].color || runs[i].bg) {
                let span = "<span";
                if (runs[i].color)
                    span += ' foreground="' + runs[i].color + '"';
                if (runs[i].bg)
                    span += ' background="' + runs[i].bg + '"';
                value = span + ">" + value + "</span>";
            }
            if (runs[i].italic)
                value = "<i>" + value + "</i>";
            if (runs[i].bold)
                value = "<b>" + value + "</b>";
            out += value;
        }
        return out;
    }

    /* The same markup with the list markers shown, for a label. */
    static markup(text) {
        const model = Rich.parse(text, true);
        const lines = [];
        let at = 0;
        let ordinal = 0;
        const paragraphs = model.text.split("\n");
        for (let p = 0; p < paragraphs.length; p++) {
            let marker = "";
            if (model.bullets[p]) {
                marker = "• ";
                ordinal = 0;
            } else if (model.numbers[p]) {
                ordinal++;
                marker = ordinal + ". ";
            } else {
                ordinal = 0;
            }
            lines.push(marker +
                       Rich.markupRange(model, at, at + paragraphs[p].length));
            at += paragraphs[p].length + 1;
        }
        return lines.join("\n");
    }
}
