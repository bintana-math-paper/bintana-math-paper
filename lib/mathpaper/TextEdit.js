/*
 * TextEdit -- what a text region is while it is edited where it prints.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 *
 * The model `Rich.parse` gives (`text`, `marks`, `bullets`), a caret and a
 * selection anchor, and the operations a person types: insert, delete,
 * newline, word moves, bold and italic, list items.  `source` serializes the
 * model back, which is what the document keeps.  No widgets and no layout: a
 * move that needs lines (Up, Down, Home, End) is the caller's, through
 * `Pdf.textCaret` and `Pdf.textIndexAt`, and lands here as `moveTo`.
 *
 * Offsets are JS string indices into `text`, the same ones `Text.Caret` and
 * `Text.IndexAt` answer.
 */
"use strict";

export class TextEdit {

    constructor(source, rich) {
        this.rich = !!rich;
        this.model = Rich.parse(source, this.rich);
        this.caret = this.model.text.length;
        this.anchor = this.caret;
        /* The marks the next typed character takes when they were chosen
         * with no selection (Ctrl+B and type); null follows the text. */
        this.pending = null;
    }

    get text() { return this.model.text; }

    get source() { return Rich.serialize(this.model, this.rich); }

    get state() {
        return { source: this.source, rich: this.rich,
                 caret: this.caret, anchor: this.anchor };
    }

    /* Replace the whole text, as an undo does; the caret stays where it was
     * when the text still reaches it. */
    load(source, rich, caret, anchor) {
        this.rich = !!rich;
        this.model = Rich.parse(source, this.rich);
        const end = this.model.text.length;
        this.caret = Math.max(0, Math.min(end, caret === undefined ? end : caret));
        this.anchor = Math.max(0, Math.min(end,
                                           anchor === undefined ? this.caret : anchor));
        this.pending = null;
    }

    get hasSelection() { return this.caret !== this.anchor; }
    get selectionStart() { return Math.min(this.caret, this.anchor); }
    get selectionEnd() { return Math.max(this.caret, this.anchor); }

    get selectedText() {
        return this.model.text.slice(this.selectionStart, this.selectionEnd);
    }

    /* The inline formulas of the model, never undefined. */
    get maths() {
        if (!Array.isArray(this.model.maths))
            this.model.maths = [];
        return this.model.maths;
    }

    mathAt(offset) {
        const spans = this.maths;
        for (let i = 0; i < spans.length; i++)
            if (spans[i].start <= offset && offset < spans[i].end)
                return spans[i];
        return null;
    }

    /* A caret never falls inside an inline formula: it is one atom, so an
     * offset between its ends snaps to the nearer edge. */
    snapOffset(offset) {
        const span = this.mathAt(offset);
        if (!span || offset <= span.start || offset >= span.end)
            return offset;
        return offset - span.start <= span.end - offset ? span.start : span.end;
    }

    expandRange(from, to) {
        let a = from, b = to;
        if (b <= a)
            return [a, b];
        let changed = true;
        while (changed) {
            changed = false;
            for (let i = 0; i < this.maths.length; i++) {
                const span = this.maths[i];
                if (span.start < b && span.end > a) {
                    if (span.start < a) {
                        a = span.start;
                        changed = true;
                    }
                    if (span.end > b) {
                        b = span.end;
                        changed = true;
                    }
                }
            }
        }
        return [a, b];
    }

    /* ----------------------------------------------------------- moves */

    moveTo(offset, extend) {
        const end = this.model.text.length;
        offset = this.snapOffset(Math.max(0, Math.min(end, offset)));
        this.caret = offset;
        if (!extend)
            this.anchor = this.caret;
        this.pending = null;
    }

    selectAll() {
        this.anchor = 0;
        this.caret = this.model.text.length;
        this.pending = null;
    }

    /* One character, never half of a surrogate pair. */
    static stepLeft(text, at) {
        if (at <= 0)
            return 0;
        const low = text.charCodeAt(at - 1);
        if (low >= 0xDC00 && low <= 0xDFFF && at >= 2) {
            const high = text.charCodeAt(at - 2);
            if (high >= 0xD800 && high <= 0xDBFF)
                return at - 2;
        }
        return at - 1;
    }

    static stepRight(text, at) {
        if (at >= text.length)
            return text.length;
        const high = text.charCodeAt(at);
        if (high >= 0xD800 && high <= 0xDBFF && at + 1 < text.length) {
            const low = text.charCodeAt(at + 1);
            if (low >= 0xDC00 && low <= 0xDFFF)
                return at + 2;
        }
        return at + 1;
    }

    static isWord(c) {
        return new Regex(/[\p{L}\p{N}_]/u).IsMatch(c);
    }

    static mathAtChar(spans, index) {
        for (let i = 0; i < spans.length; i++)
            if (spans[i].start <= index && index < spans[i].end)
                return spans[i];
        return null;
    }

    /* The start of the word before `at`: spaces and punctuation first, then
     * the word.  An inline formula is one word. */
    static wordLeft(text, at, maths) {
        const spans = maths || [];
        let i = at;
        while (i > 0) {
            if (TextEdit.mathAtChar(spans, i - 1))
                break;
            if (TextEdit.isWord(text[i - 1]))
                break;
            i--;
        }
        if (i > 0) {
            const math = TextEdit.mathAtChar(spans, i - 1);
            if (math)
                return math.start;
            while (i > 0 && !TextEdit.mathAtChar(spans, i - 1) &&
                   TextEdit.isWord(text[i - 1]))
                i--;
        }
        return i;
    }

    static wordRight(text, at, maths) {
        const spans = maths || [];
        let i = at;
        while (i < text.length) {
            if (TextEdit.mathAtChar(spans, i))
                break;
            if (TextEdit.isWord(text[i]))
                break;
            i++;
        }
        if (i < text.length) {
            const math = TextEdit.mathAtChar(spans, i);
            if (math)
                return math.end;
            while (i < text.length && !TextEdit.mathAtChar(spans, i) &&
                   TextEdit.isWord(text[i]))
                i++;
        }
        return i;
    }

    leftOffset(text, at, word) {
        if (word)
            return TextEdit.wordLeft(text, at, this.maths);
        const spans = this.maths;
        for (let i = 0; i < spans.length; i++)
            if (spans[i].start < at && at <= spans[i].end)
                return spans[i].start;
        return TextEdit.stepLeft(text, at);
    }

    rightOffset(text, at, word) {
        if (word)
            return TextEdit.wordRight(text, at, this.maths);
        const spans = this.maths;
        for (let i = 0; i < spans.length; i++)
            if (spans[i].start <= at && at < spans[i].end)
                return spans[i].end;
        return TextEdit.stepRight(text, at);
    }

    left(extend, word) {
        if (this.hasSelection && !extend) {
            this.moveTo(this.selectionStart, false);
            return;
        }
        const text = this.model.text;
        this.moveTo(this.leftOffset(text, this.caret, word), extend);
    }

    right(extend, word) {
        if (this.hasSelection && !extend) {
            this.moveTo(this.selectionEnd, false);
            return;
        }
        const text = this.model.text;
        this.moveTo(this.rightOffset(text, this.caret, word), extend);
    }

    /* The word under an offset, for a double click.  A double click on an
     * inline formula takes the formula as a whole. */
    selectWord(offset) {
        const text = this.model.text;
        let from = Math.max(0, Math.min(text.length, offset));
        let to = from;
        const spans = this.maths;
        let math = TextEdit.mathAtChar(spans, from);
        if (!math && from > 0)
            math = TextEdit.mathAtChar(spans, from - 1);
        if (math) {
            this.anchor = math.start;
            this.caret = math.end;
            this.pending = null;
            return;
        }
        if (to < text.length && TextEdit.isWord(text[to]) ||
            from > 0 && TextEdit.isWord(text[from - 1])) {
            while (from > 0 && TextEdit.isWord(text[from - 1]))
                from--;
            while (to < text.length && TextEdit.isWord(text[to]))
                to++;
        } else if (to < text.length && text[to] !== "\n") {
            to++;
        }
        this.anchor = from;
        this.caret = to;
        this.pending = null;
    }

    /* --------------------------------------------------------- paragraphs */

    /* The paragraph an offset is in, and where it starts. */
    paragraphAt(offset) {
        const text = this.model.text;
        let index = 0, start = 0;
        for (let i = 0; i < offset && i < text.length; i++) {
            if (text[i] === "\n") {
                index++;
                start = i + 1;
            }
        }
        let end = text.indexOf("\n", start);
        if (end < 0)
            end = text.length;
        return { index: index, start: start, end: end };
    }

    /* ---------------------------------------------------------- editing */

    /* Remove `from`..`to`; paragraphs joined by it keep the first one's
     * bullet.  A selection that cuts into an inline formula takes the whole
     * formula. */
    removeRange(from, to) {
        const expanded = this.expandRange(from, to);
        from = expanded[0];
        to = expanded[1];
        if (to <= from)
            return;
        const model = this.model;
        const first = this.paragraphAt(from).index;
        let joined = 0;
        for (let i = from; i < to; i++)
            if (model.text[i] === "\n")
                joined++;
        const removed = to - from;
        if (Array.isArray(model.links)) {
            const kept = [];
            for (let i = 0; i < model.links.length; i++) {
                const link = model.links[i];
                if (link.end <= from) {
                    kept.push(link);
                } else if (link.start >= to) {
                    kept.push({ start: link.start - removed,
                                end: link.end - removed,
                                target: link.target });
                } else {
                    const start = link.start < from ? link.start : from;
                    const end = link.end > to ? link.end - removed : from;
                    if (end > start)
                        kept.push({ start: start, end: end,
                                    target: link.target });
                }
            }
            model.links = kept;
        }
        if (Array.isArray(model.maths)) {
            const kept = [];
            for (let i = 0; i < model.maths.length; i++) {
                const span = model.maths[i];
                if (span.end <= from) {
                    kept.push(span);
                } else if (span.start >= to) {
                    kept.push({ start: span.start - removed,
                                end: span.end - removed,
                                source: span.source });
                }
            }
            model.maths = kept;
        }
        model.text = model.text.slice(0, from) + model.text.slice(to);
        model.marks.splice(from, to - from);
        model.bullets.splice(first + 1, joined);
        if (Array.isArray(model.numbers))
            model.numbers.splice(first + 1, joined);
        if (Array.isArray(model.colors))
            model.colors.splice(from, to - from);
        if (Array.isArray(model.bgs))
            model.bgs.splice(from, to - from);
    }

    /* The marks a character typed at the caret takes: what was chosen with
     * Ctrl+B/Ctrl+I, else the character before it on the same paragraph,
     * else the one after. */
    marksAt(offset) {
        if (this.pending !== null)
            return this.pending.marks;
        const text = this.model.text;
        if (offset > 0 && text[offset - 1] !== "\n")
            return this.model.marks[offset - 1] || 0;
        if (offset < text.length && text[offset] !== "\n")
            return this.model.marks[offset] || 0;
        return 0;
    }

    /* The colour a character typed at the caret takes, the same way. */
    colorAt(kind, offset) {
        const array = kind === "bg" ? this.model.bgs : this.model.colors;
        if (this.pending !== null)
            return kind === "bg" ? this.pending.bg : this.pending.color;
        if (!Array.isArray(array))
            return "";
        const text = this.model.text;
        if (offset > 0 && text[offset - 1] !== "\n")
            return array[offset - 1] || "";
        if (offset < text.length && text[offset] !== "\n")
            return array[offset] || "";
        return "";
    }

    /* Type `value` at the caret, over the selection.  A newline in it starts
     * a paragraph that is an item when the one it splits is. */
    insert(value) {
        const text = String(value === undefined || value === null ? "" : value)
            .split("\r\n").join("\n").split("\r").join("\n");
        let from = this.selectionStart;
        let to = this.selectionEnd;
        const expanded = this.expandRange(from, to);
        from = expanded[0];
        to = expanded[1];
        const mark = this.marksAt(from);
        const color = this.colorAt("color", from);
        const bg = this.colorAt("bg", from);
        const pending = this.pending;
        this.removeRange(from, to);
        const model = this.model;
        const grew = text.length;
        if (Array.isArray(model.links)) {
            for (let i = 0; i < model.links.length; i++) {
                const link = model.links[i];
                if (link.start < from && from < link.end) {
                    /* Typing inside a label extends it; a newline cannot,
                     * since a link is one paragraph. */
                    if (text.indexOf("\n") < 0)
                        link.end += grew;
                    else
                        link.end = from;
                } else if (link.start >= from) {
                    link.start += grew;
                    link.end += grew;
                }
            }
            model.links = model.links.filter(link => link.end > link.start);
        }
        if (Array.isArray(model.maths)) {
            for (let i = 0; i < model.maths.length; i++) {
                const span = model.maths[i];
                if (span.start < from && from < span.end) {
                    if (text.indexOf("\n") < 0)
                        span.end += grew;
                    else
                        span.end = from;
                } else if (span.start >= from) {
                    span.start += grew;
                    span.end += grew;
                }
            }
            model.maths = model.maths.filter(span => span.end > span.start);
        }
        const paragraph = this.paragraphAt(from).index;
        const bullet = !!model.bullets[paragraph];
        const numbered = Array.isArray(model.numbers) && !!model.numbers[paragraph];
        const marks = [];
        const colors = [];
        const bgs = [];
        let breaks = 0;
        for (let i = 0; i < text.length; i++) {
            const newline = text[i] === "\n";
            marks.push(newline ? 0 : (this.rich ? mark : 0));
            colors.push(newline ? "" : (this.rich ? color : ""));
            bgs.push(newline ? "" : (this.rich ? bg : ""));
            if (newline)
                breaks++;
        }
        model.text = model.text.slice(0, from) + text + model.text.slice(from);
        model.marks.splice(from, 0, ...marks);
        if (Array.isArray(model.colors))
            model.colors.splice(from, 0, ...colors);
        if (Array.isArray(model.bgs))
            model.bgs.splice(from, 0, ...bgs);
        const added = [];
        for (let i = 0; i < breaks; i++)
            added.push(this.rich && bullet);
        model.bullets.splice(paragraph + 1, 0, ...added);
        if (Array.isArray(model.numbers)) {
            const addedNumbers = [];
            for (let i = 0; i < breaks; i++)
                addedNumbers.push(this.rich && numbered);
            model.numbers.splice(paragraph + 1, 0, ...addedNumbers);
        }
        this.caret = from + text.length;
        this.anchor = this.caret;
        this.pending = text.length ? null : pending;
    }

    /* Return.  On an empty item it ends the list instead of adding another;
     * otherwise the new paragraph continues it. */
    newline() {
        if (!this.hasSelection && this.rich) {
            const paragraph = this.paragraphAt(this.caret);
            if (paragraph.start === paragraph.end && this.isItem(paragraph.index)) {
                this.takeItem(paragraph.index);
                return;
            }
        }
        this.insert("\n");
    }

    /* Whether a paragraph is a bullet or a numbered item. */
    isItem(index) {
        if (this.model.bullets[index])
            return true;
        return Array.isArray(this.model.numbers) && !!this.model.numbers[index];
    }

    takeItem(index) {
        this.model.bullets[index] = false;
        if (Array.isArray(this.model.numbers))
            this.model.numbers[index] = false;
    }

    /* BackSpace.  At the start of an item it takes the marker away first. */
    backspace(word) {
        if (this.hasSelection) {
            this.deleteSelection();
            return;
        }
        const paragraph = this.paragraphAt(this.caret);
        if (this.caret === paragraph.start && this.isItem(paragraph.index)) {
            this.takeItem(paragraph.index);
            return;
        }
        const text = this.model.text;
        let from = this.leftOffset(text, this.caret, word);
        const expanded = this.expandRange(from, this.caret);
        from = expanded[0];
        this.removeRange(from, this.caret);
        this.caret = from;
        this.anchor = from;
        this.pending = null;
    }

    /* Delete, forward. */
    deleteForward(word) {
        if (this.hasSelection) {
            this.deleteSelection();
            return;
        }
        const text = this.model.text;
        let to = this.rightOffset(text, this.caret, word);
        const expanded = this.expandRange(this.caret, to);
        to = expanded[1];
        this.removeRange(this.caret, to);
        this.pending = null;
    }

    deleteSelection() {
        const expanded = this.expandRange(this.selectionStart, this.selectionEnd);
        const from = expanded[0];
        this.removeRange(from, expanded[1]);
        this.caret = from;
        this.anchor = from;
        this.pending = null;
    }

    /* A "- " typed at the start of a paragraph of a rich region makes it a
     * list item, as a word processor does.  Called after a space is typed. */
    autoBullet() {
        if (!this.rich || this.hasSelection)
            return false;
        const paragraph = this.paragraphAt(this.caret);
        if (this.isItem(paragraph.index))
            return false;
        const prefix = this.model.text.slice(paragraph.start, this.caret);
        const numbered = new Regex(/^\d+\. $/).Match(prefix);
        if (prefix !== "- " && !numbered)
            return false;
        this.removeRange(paragraph.start, this.caret);
        if (numbered) {
            if (!Array.isArray(this.model.numbers))
                this.model.numbers = this.model.bullets.map(() => false);
            this.model.numbers[paragraph.index] = true;
        } else {
            this.model.bullets[paragraph.index] = true;
        }
        this.caret = paragraph.start;
        this.anchor = this.caret;
        return true;
    }

    /* ---------------------------------------------------------- formatting */

    /* Make the region rich, keeping what it says: its literal `*` and
     * backslashes are escaped by the next `source`, never read as markers. */
    makeRich() {
        this.rich = true;
    }

    /* Bold or italic (`Rich.Bold`, `Rich.Italic`) on the selection: on when
     * any selected character lacks it, off when all have it.  With no
     * selection it is the style of what is typed next. */
    toggle(flag) {
        this.makeRich();
        const model = this.model;
        const other = flag === Rich.Superscript ? Rich.Subscript
                    : flag === Rich.Subscript ? Rich.Superscript : 0;
        if (!this.hasSelection) {
            let marks = this.marksAt(this.caret) ^ flag;
            if (other && (marks & flag))
                marks &= ~other;
            this.pending = { marks: marks,
                             color: this.colorAt("color", this.caret),
                             bg: this.colorAt("bg", this.caret) };
            return;
        }
        const from = this.selectionStart, to = this.selectionEnd;
        let all = true;
        for (let i = from; i < to; i++)
            if (model.text[i] !== "\n" && !(model.marks[i] & flag))
                all = false;
        for (let i = from; i < to; i++) {
            if (model.text[i] === "\n")
                continue;
            if (all) {
                model.marks[i] &= ~flag;
            } else {
                model.marks[i] |= flag;
                if (other)
                    model.marks[i] &= ~other;
            }
        }
    }

    /* Whether the caret's next character is bold/italic: what a toolbar
     * button shows. */
    active(flag) {
        if (this.hasSelection) {
            for (let i = this.selectionStart; i < this.selectionEnd; i++)
                if (this.model.text[i] !== "\n" && !(this.model.marks[i] & flag))
                    return false;
            return true;
        }
        return (this.marksAt(this.caret) & flag) !== 0;
    }

    /* The selected paragraphs become bullet items, or stop being ones when
     * they all are.  A numbered item becomes a bullet. */
    toggleBullets() {
        this.makeRich();
        const first = this.paragraphAt(this.selectionStart).index;
        const last = this.paragraphAt(this.selectionEnd).index;
        let all = true;
        for (let p = first; p <= last; p++) {
            if (!this.model.bullets[p])
                all = false;
            if (Array.isArray(this.model.numbers))
                this.model.numbers[p] = false;
        }
        for (let p = first; p <= last; p++)
            this.model.bullets[p] = !all;
    }

    /* The selected paragraphs become numbered items, or stop being ones when
     * they all are.  A bullet becomes a numbered item. */
    toggleNumbers() {
        this.makeRich();
        if (!Array.isArray(this.model.numbers))
            this.model.numbers = this.model.bullets.map(() => false);
        const first = this.paragraphAt(this.selectionStart).index;
        const last = this.paragraphAt(this.selectionEnd).index;
        let all = true;
        for (let p = first; p <= last; p++) {
            if (!this.model.numbers[p])
                all = false;
            this.model.bullets[p] = false;
        }
        for (let p = first; p <= last; p++)
            this.model.numbers[p] = !all;
    }

    /* The link under an offset, or null. */
    linkAt(offset) {
        const links = Array.isArray(this.model.links) ? this.model.links : [];
        for (let i = 0; i < links.length; i++)
            if (links[i].start <= offset && offset < links[i].end)
                return links[i];
        return null;
    }

    /* The target of the link that covers the whole selection, or "". */
    linkAtSelection() {
        if (!this.hasSelection)
            return "";
        const links = Array.isArray(this.model.links) ? this.model.links : [];
        for (let i = 0; i < links.length; i++)
            if (links[i].start <= this.selectionStart &&
                this.selectionEnd <= links[i].end)
                return links[i].target;
        return "";
    }

    /* The source of the inline formula the selection is exactly, or "". */
    mathAtSelection() {
        if (!this.hasSelection)
            return "";
        const from = this.selectionStart, to = this.selectionEnd;
        for (let i = 0; i < this.maths.length; i++) {
            const span = this.maths[i];
            if (span.start === from && span.end === to)
                return span.source;
        }
        return "";
    }

    /* The formula under the caret or the one the selection is exactly, so a
     * double-click and Ctrl+Shift+M reopen the formula for editing. */
    mathForEdit() {
        const exact = this.mathAtSelection();
        if (exact)
            return exact;
        if (!this.hasSelection) {
            for (let i = 0; i < this.maths.length; i++) {
                const span = this.maths[i];
                if (span.start < this.caret && this.caret < span.end)
                    return span.source;
            }
        }
        return "";
    }

    /* Replace the selection (or insert at the caret) with an inline formula,
     * as one undoable model change.  Its source is linear math, one line. */
    math(source) {
        const value = String(source === undefined || source === null
                             ? "" : source).trim();
        if (!value || value.indexOf("\n") >= 0)
            return false;
        this.makeRich();
        const expanded = this.expandRange(this.selectionStart, this.selectionEnd);
        const from = expanded[0], to = expanded[1];
        this.anchor = from;
        this.caret = to;
        this.insert(value);
        const end = from + value.length;
        this.maths.push({ start: from, end: end, source: value });
        this.maths.sort((a, b) => a.start - b.start);
        return true;
    }

    /* Make the selection a link.  An empty `target` removes the links that
     * overlap it.  A link is a property of the text, so the source keeps the
     * label and the address is written back as `[label](target)`. */
    link(target) {
        if (!this.hasSelection)
            return false;
        const from = this.selectionStart, to = this.selectionEnd;
        for (let i = 0; i < this.maths.length; i++)
            if (this.maths[i].start < to && this.maths[i].end > from)
                return false;
        const value = String(target === undefined || target === null
                             ? "" : target).trim();
        const links = Array.isArray(this.model.links) ? this.model.links : [];
        const kept = links.filter(link => link.end <= from || link.start >= to);
        if (value) {
            kept.push({ start: from, end: to, target: value });
            kept.sort((a, b) => a.start - b.start);
        }
        this.model.links = kept;
        this.pending = null;
        return true;
    }

    /* A text colour or a background over the selection, or the one typed
     * next with no selection.  `value` is a CSS colour or "" for none. */
    setColor(kind, value) {
        this.makeRich();
        const color = Rich.color(value);
        if (!this.hasSelection) {
            this.pending = { marks: this.marksAt(this.caret),
                             color: kind === "bg" ? this.colorAt("color", this.caret)
                                                  : color,
                             bg: kind === "bg" ? color
                                               : this.colorAt("bg", this.caret) };
            return;
        }
        const array = kind === "bg" ? this.model.bgs : this.model.colors;
        if (!Array.isArray(array))
            return;
        for (let i = this.selectionStart; i < this.selectionEnd; i++)
            if (this.model.text[i] !== "\n")
                array[i] = color;
    }

    /* The colour the caret's next character takes, or the one every selected
     * character shares; "" when there is none or they differ. */
    activeColor(kind) {
        if (!this.hasSelection)
            return this.colorAt(kind, this.caret);
        const array = kind === "bg" ? this.model.bgs : this.model.colors;
        if (!Array.isArray(array))
            return "";
        let value = null;
        for (let i = this.selectionStart; i < this.selectionEnd; i++) {
            if (this.model.text[i] === "\n")
                continue;
            if (value === null)
                value = array[i] || "";
            else if (value !== (array[i] || ""))
                return "";
        }
        return value === null ? "" : value;
    }
}
