/*
 * TextRegion -- prose between the calculations, edited where it prints.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 *
 * The paragraph is drawn by the page's own code (`Pdf.textLayout` and
 * `Pdf.drawText`) at the sheet's scale, so what is edited is what prints:
 * the same font, the same breaks, bold and italic as bold and italic and the
 * list items with their bullets.  The text is a `TextEdit`; the canvas takes
 * typed text through the desktop's input method (`InputMethod`), so a dead
 * key and its letter are one character.
 */
"use strict";

class TextRegion extends Component {

    Load(data) {
        /* Keep `this.data` null while the editor is set up. */
        this.data = null;
        this.styleName = Document.textStyleName(data.style) || "body";
        this.align = Document.textAlign(data.align);
        this.syncingStyle = true;
        const names = Document.textStyleNames(this.textStyles);
        TextStyle.Items = Document.textStyleLabels(names);
        TextStyle.Index = names.indexOf(this.styleName);
        if (TextStyle.Index < 0) {
            this.styleName = "body";
            TextStyle.Index = Math.max(0, names.indexOf("body"));
        }
        TextAlign.Index = ["left", "center", "right", "justify"].indexOf(this.align);
        if (TextAlign.Index < 0)
            TextAlign.Index = 0;
        this.syncingStyle = false;
        const story = this.flowHead || data;
        this.edit = new TextEdit(story.source || "", story.rich === true);
        this.flowStart = 0;
        this.flowEnd = 0;
        this.zoom = this.zoom || 1;
        this.preedit = null;
        this.group = null;
        this.blink = true;
        /* An older runtime has no input method on a drawing; the canvas then
         * hears letters as keys and `KeyPress` types them. */
        this.typedKeys = false;
        try {
            TextCanvas.InputMethod = true;
        } catch (error) {
            this.typedKeys = true;
        }
        this.data = data;
        this.lastLayout = null;
        this.dragging = false;
        this.dragMoved = false;
        this.stopSpellTimer();
        this.clearSpell();
        this.applyStyle();
        if (this.spellEnabled())
            this.scanSpell();
    }

    applyStyle() {
        TextCanvas.Redraw();
    }

    applyAlign() {
        TextCanvas.Redraw();
    }

    /* ------------------------------------------------------------ layout */

    regionWidth() {
        const geometry = this.data ? Document.geometryOf(this.data) : null;
        return geometry ? geometry.width : 499;
    }

    /* The page's layout of what is being edited; an input method's
     * composition is shown at the caret, underlined, and not yet in the
     * text. */
    layout() {
        const source = this.data || {};
        const region = { type: "text", style: this.styleName,
                         align: this.align, rich: this.edit.rich,
                         inset: source.inset, height: source.height,
                         valign: source.valign };
        let model = this.edit.model;
        let underline = null;
        if (this.preedit && this.preedit.text) {
            const at = this.edit.caret;
            const text = this.preedit.text;
            const mark = this.edit.marksAt(at);
            const marks = model.marks.slice();
            const added = [];
            for (let i = 0; i < text.length; i++)
                added.push(mark);
            marks.splice(at, 0, ...added);
            const colours = Array.isArray(model.colors)
                          ? model.colors.slice() : [];
            const highlights = Array.isArray(model.bgs) ? model.bgs.slice() : [];
            if (colours.length) {
                const addedColors = [];
                for (let i = 0; i < text.length; i++)
                    addedColors.push(this.edit.colorAt("color", at));
                colours.splice(at, 0, ...addedColors);
            }
            if (highlights.length) {
                const addedBgs = [];
                for (let i = 0; i < text.length; i++)
                    addedBgs.push(this.edit.colorAt("bg", at));
                highlights.splice(at, 0, ...addedBgs);
            }
            const maths = Array.isArray(model.maths)
                        ? model.maths.map((span) => span.start >= at
                            ? { start: span.start + text.length,
                                end: span.end + text.length,
                                source: span.source }
                            : { start: span.start, end: span.end,
                                source: span.source })
                        : [];
            const next = { ...model,
                           text: model.text.slice(0, at) + text +
                                 model.text.slice(at),
                           marks: marks, maths: maths };
            if (colours.length)
                next.colors = colours;
            if (highlights.length)
                next.bgs = highlights;
            model = next;
            underline = [at, at + text.length];
        }
        let layoutRegion = region;
        if (this.flowDocument && this.data) {
            if (typeof TextFlow !== "undefined")
                TextFlow.resolve(this.flowDocument);
            const flow = this.data._flow;
            if (flow) {
                this.flowStart = flow.start;
                this.flowEnd = flow.end;
                /* Without a composition the edited model is the frame's
                 * resolved slice, so the shared layout cache serves the
                 * sheet, the height fit and this editor alike. */
                if (!underline)
                    return Pdf.textLayout(this.data, this.regionWidth(),
                                          this.textStyles, null, null,
                                          this.mathStyles);
                let localUnderline = underline;
                if (localUnderline) {
                    const a = Math.max(localUnderline[0], flow.start) - flow.start;
                    const b = Math.min(localUnderline[1], flow.end) - flow.start;
                    localUnderline = b > a ? [a, b] : null;
                }
                model = Rich.slice(model, flow.start, flow.end);
                layoutRegion = { type: "text", style: this.styleName,
                                 align: this.align,
                                 rich: flow.rich === true,
                                 inset: source.inset,
                                 height: source.height,
                                 valign: source.valign };
                underline = localUnderline;
            } else {
                this.flowStart = 0;
                this.flowEnd = this.edit.model.text.length;
            }
        } else {
            this.flowStart = 0;
            this.flowEnd = this.edit.model.text.length;
        }
        return Pdf.textLayout(layoutRegion, this.regionWidth(), this.textStyles,
                              model, underline, this.mathStyles);
    }

    /* A linked frame lays out and edits one window of the story; the editor
     * still holds the whole story, so offsets translate between the two. */
    hasFlow() {
        return !!(this.flowDocument && this.data && this.data._flow);
    }

    localOffset(global) {
        const start = this.hasFlow() ? this.flowStart : 0;
        const end = this.hasFlow() ? this.flowEnd : this.edit.text.length;
        return Math.max(0, Math.min(end - start, global - start));
    }

    globalOffset(local) {
        return (this.hasFlow() ? this.flowStart : 0) + local;
    }

    /* The height the paragraph takes on the page, in points. */
    contentHeight() {
        const layout = this.layout();
        return layout.top + layout.height;
    }

    /* --------------------------------------------------------------- draw */

    TextCanvas_Draw(p, width, height) {
        if (!this.edit)
            return;
        const zoom = this.zoom || 1;
        const layout = this.layout();
        this.lastLayout = layout;

        p.Push();
        p.Color = this.background || "#ffffff";
        p.Rectangle(0, 0, width, height);
        p.Fill();
        p.Scale(zoom);

        if (this.edit.hasSelection) {
            p.Color = "rgba(53,132,228,0.25)";
            let from = this.edit.selectionStart;
            let to = this.edit.selectionEnd;
            if (this.hasFlow()) {
                from = Math.max(from, this.flowStart) - this.flowStart;
                to = Math.min(to, this.flowEnd) - this.flowStart;
            }
            if (to > from) {
                const boxes = PdfText.textScreenSelection(layout, from, to, zoom);
                for (let i = 0; i < boxes.length; i++) {
                    p.Rectangle(boxes[i].x / zoom, boxes[i].y / zoom,
                                Math.max(1 / zoom, boxes[i].width / zoom),
                                boxes[i].height / zoom);
                    p.Fill();
                }
            }
        }

        p.Color = this.styleName === "body" ? "#222222" : "#111111";
        Pdf.drawText(p, layout, 0, 0);
        this.drawSpell(p, layout);

        const at = this.edit.caret +
                   (this.preedit && this.preedit.text ? this.preedit.cursor : 0);
        let local = at;
        let visible = true;
        if (this.hasFlow()) {
            visible = at >= this.flowStart && at <= this.flowEnd;
            local = this.localOffset(at);
        }
        const caret = visible
                    ? PdfText.textScreenCaret(layout, local, zoom) : null;
        this.caretPoint = caret;
        if (caret && this.blink && TextCanvas.Focused) {
            /* One crisp screen-pixel column, on the pixel the caret's
             * boundary falls in; `textScreenCaret` measured the line at the
             * device face, as `drawText` painted it. */
            const column = caret.column === undefined
                         ? Math.floor(caret.x + 0.001) : caret.column;
            p.Color = "#3574e2";
            p.LineWidth = 1 / zoom;
            p.MoveTo((column + 0.5) / zoom, caret.y / zoom);
            p.LineTo((column + 0.5) / zoom, (caret.y + caret.height) / zoom);
            p.Stroke();
        }
        p.Pop();
        if (!this.typedKeys && caret)
            TextCanvas.SetCaret(Math.round(caret.x), Math.round(caret.y),
                                1, Math.max(1, Math.round(caret.height)));
    }

    /* The caret blinks while the canvas has the focus, and is shown solid
     * right after anything moves it. */
    TextCanvas_GotFocus() {
        this.restartBlink();
    }

    TextCanvas_LostFocus() {
        this.stopBlink();
        this.preedit = null;
        this.dragging = false;
        this.dragMoved = false;
        this.closeGroup();
        TextCanvas.Redraw();
    }

    stopBlink() {
        if (this.blinkTimer) {
            this.blinkTimer.Stop();
            this.blinkTimer = null;
        }
    }

    /* The sheet is done with this editor: what was typed becomes its undo
     * step, and nothing keeps ticking. */
    stopEditing() {
        this.stopBlink();
        this.stopSpellTimer();
        this.clearSpell();
        this.preedit = null;
        this.dragging = false;
        this.dragMoved = false;
        this.closeGroup();
    }

    restartBlink() {
        this.blink = true;
        this.stopBlink();
        TextCanvas.Redraw();
        if (!TextCanvas.Focused)
            return;
        this.blinkTimer = Timer.Every(530, () => {
            this.blink = !this.blink;
            TextCanvas.Redraw();
        });
    }

    /* ------------------------------------------------------------- undo */

    /* Typing is grouped: one undo step for a burst of edits, closed by a
     * pause, a move, a format change or the end of the edit. */
    beginChange() {
        if (!this.group)
            this.group = this.edit.state;
        if (this.groupTimer)
            this.groupTimer.Stop();
        this.groupTimer = Timer.After(1200, () => {
            this.groupTimer = null;
            this.closeGroup();
        });
    }

    closeGroup() {
        if (this.groupTimer) {
            this.groupTimer.Stop();
            this.groupTimer = null;
        }
        const before = this.group;
        this.group = null;
        if (!before || !this.data)
            return;
        const after = this.edit.state;
        if (before.source === after.source && before.rich === after.rich)
            return;
        if (this.onTextEdit)
            this.onTextEdit(before, after);
    }

    /* The model changed: the region follows, the sheet re-measures. */
    changed() {
        this.goalX = null;
        if (this.data) {
            const story = this.flowHead || this.data;
            story.source = this.edit.source;
            story.rich = this.edit.rich;
            if (!this.flowHead) {
                this.data.source = this.edit.source;
                this.data.rich = this.edit.rich;
            }
        }
        this.lastLayout = null;
        this.spellChanged();
        this.restartBlink();
        if (this.onChange)
            this.onChange();
        if (this.onFlowChange)
            this.onFlowChange();
        if (this.onResize && !this.onFlowChange)
            this.onResize();
    }

    /* Put a state back, as the sheet's Undo/Redo does while this region is
     * being edited: the editor stays open. */
    applyState(state) {
        this.group = null;
        if (this.groupTimer) {
            this.groupTimer.Stop();
            this.groupTimer = null;
        }
        this.edit.load(state.source, state.rich, state.caret, state.anchor);
        if (this.data) {
            const story = this.flowHead || this.data;
            story.source = this.edit.source;
            story.rich = this.edit.rich;
            if (!this.flowHead) {
                this.data.source = this.edit.source;
                this.data.rich = this.edit.rich;
            }
        }
        this.lastLayout = null;
        this.rescanSpellNow();
        this.restartBlink();
        if (this.onFlowChange)
            this.onFlowChange();
        if (this.onResize && !this.onFlowChange)
            this.onResize();
    }

    /* --------------------------------------------------------- spelling */

    /* The checker and the wavy underline: `Spell.Scan` answers the visible
     * model's ranges (UTF-16 indices, the same as the layout's), and each
     * word's boxes come from `PdfText.textScreenSelection`, so rich text and inline
     * formulas need no separate mapping.  The scan is debounced like the
     * runtime editors' `SpellCheck`; only the visible frame's slice is
     * scanned, and inline formulas (`model.maths`) are never marked. */
    spellLanguageCode() {
        return typeof this.spellLanguage === "string" ? this.spellLanguage : "";
    }

    spellEnabled() {
        return this.spellCheck === true &&
               PaperSpell.ready(this.spellLanguageCode());
    }

    clearSpell() {
        this.spellRanges = [];
        this.spellText = null;
        this.spellCode = "";
        this.spellMenu = null;
    }

    stopSpellTimer() {
        if (this.spellTimer) {
            this.spellTimer.Stop();
            this.spellTimer = null;
        }
    }

    spellChanged(delay) {
        this.stopSpellTimer();
        this.clearSpell();
        if (!this.spellEnabled())
            return;
        const wait = delay === undefined ? 300 : delay;
        if (wait <= 0) {
            this.scanSpell();
            return;
        }
        this.spellTimer = Timer.After(wait, () => {
            this.spellTimer = null;
            this.scanSpell();
        });
    }

    rescanSpellNow() {
        this.stopSpellTimer();
        this.clearSpell();
        if (this.spellEnabled())
            this.scanSpell();
        else if (TextCanvas && TextCanvas.Redraw)
            TextCanvas.Redraw();
    }

    setSpellOptions(check, language) {
        this.spellCheck = check === true;
        this.spellLanguage = typeof language === "string" ? language : "";
        this.rescanSpellNow();
    }

    scanSpell() {
        if (!this.spellEnabled()) {
            this.clearSpell();
            if (TextCanvas && TextCanvas.Redraw)
                TextCanvas.Redraw();
            return;
        }
        const layout = this.layout();
        const model = layout.model || {};
        const text = typeof model.text === "string" ? model.text : "";
        const code = this.spellLanguageCode();
        const found = text ? PaperSpell.scan(text, code) : [];
        const maths = Array.isArray(model.maths) ? model.maths : [];
        const ranges = [];
        for (let i = 0; i < found.length; i++) {
            const range = found[i];
            if (!range || typeof range.Start !== "number" ||
                typeof range.End !== "number" || range.End <= range.Start)
                continue;
            let inMath = false;
            for (let m = 0; m < maths.length; m++) {
                const span = maths[m];
                if (span && span.start < range.End && span.end > range.Start) {
                    inMath = true;
                    break;
                }
            }
            if (inMath)
                continue;
            ranges.push({ Word: String(range.Word === undefined ? "" : range.Word),
                          Start: range.Start, End: range.End });
        }
        this.spellRanges = ranges;
        this.spellText = text;
        this.spellCode = code;
        if (TextCanvas && TextCanvas.Redraw)
            TextCanvas.Redraw();
    }

    drawSpell(p, layout) {
        if (!this.spellEnabled() || !this.spellRanges.length ||
            this.spellText === null ||
            this.spellCode !== this.spellLanguageCode())
            return;
        const model = layout.model || {};
        if (model.text !== this.spellText)
            return;
        const zoom = this.zoom || 1;
        let started = false;
        p.Push();
        p.Color = "#e01b24";
        p.LineWidth = 1.2 / zoom;
        for (let i = 0; i < this.spellRanges.length; i++) {
            const range = this.spellRanges[i];
            const boxes = PdfText.textScreenSelection(layout, range.Start,
                                                  range.End, zoom);
            for (let k = 0; k < boxes.length; k++) {
                const box = boxes[k];
                const width = box.width / zoom;
                if (!(width > 0.5))
                    continue;
                const left = box.x / zoom;
                const right = box.x / zoom + width;
                const y = (box.y + box.height) / zoom - 1;
                const half = Math.min(2, Math.max(1, width / 2));
                let at = left;
                let up = true;
                p.MoveTo(at, y);
                started = true;
                while (at < right - 0.01) {
                    const next = Math.min(right, at + half);
                    const span = next - at;
                    const a = at + span * 0.36;
                    const b = next - span * 0.36;
                    const crest = up ? y - 0.8 : y + 0.8;
                    p.CurveTo(a, crest, b, crest, next, y);
                    at = next;
                    up = !up;
                }
            }
        }
        if (started)
            p.Stroke();
        p.Pop();
    }

    showSpellMenu(x, y) {
        if (!this.edit || !this.spellEnabled())
            return;
        const layout = this.layout();
        const model = layout.model || {};
        const text = typeof model.text === "string" ? model.text : "";
        if (!text)
            return;
        const zoom = this.zoom || 1;
        const local = Math.max(0, Math.min(text.length,
            PdfText.textScreenIndexAt(layout, x, y, zoom)));
        const code = this.spellLanguageCode();
        if (this.spellText !== text || this.spellCode !== code)
            this.scanSpell();
        let range = null;
        for (let i = 0; i < this.spellRanges.length; i++) {
            const one = this.spellRanges[i];
            if (local >= one.Start && local <= one.End) {
                range = one;
                break;
            }
        }
        if (!range) {
            this.spellMenu = null;
            if (TextCanvas && TextCanvas.Menu)
                TextCanvas.Menu = null;
            return;
        }
        const corrections = PaperSpell.corrections(range.Word, code)
            .filter((one) => typeof one === "string" && one).slice(0, 10);
        const start = this.globalOffset(range.Start);
        const end = this.globalOffset(range.End);
        this.spellMenu = { start: start, end: end, word: range.Word,
                           text: this.edit.text, corrections: corrections };
        const items = [];
        if (corrections.length) {
            items.push({ name: "MnuSpellReplace",
                         text: Locale.Text("Replace with"), dynamic: true });
        } else {
            items.push({ name: "MnuSpellNone",
                         text: Locale.Text("No suggestions"), enabled: false });
        }
        items.push({ separator: true });
        items.push({ name: "MnuSpellAdd",
                     text: Locale.Text("Add to dictionary") });
        items.push({ name: "MnuSpellIgnore", text: Locale.Text("Ignore") });
        TextCanvas.Menu = items;
        if (corrections.length)
            this.MnuSpellReplace.Items = corrections;
    }

    MnuSpellReplace_Click(index, text) {
        const menu = this.spellMenu;
        if (!menu || !Array.isArray(menu.corrections) ||
            index < 0 || index >= menu.corrections.length)
            return;
        this.applySpellReplacement(menu, menu.corrections[index]);
    }

    applySpellReplacement(menu, replacement) {
        if (!this.edit || typeof replacement !== "string" || !replacement)
            return;
        if (this.edit.text !== menu.text)
            return;
        if (!(menu.start >= 0 && menu.end <= menu.text.length &&
              menu.end > menu.start) ||
            menu.text.slice(menu.start, menu.end) !== menu.word)
            return;
        this.spellMenu = null;
        this.closeGroup();
        this.beginChange();
        this.edit.moveTo(menu.start);
        this.edit.moveTo(menu.end, true);
        this.edit.insert(replacement);
        this.closeGroup();
        this.changed();
        this.rescanSpellNow();
    }

    MnuSpellAdd_Click() {
        const menu = this.spellMenu;
        if (!menu || !this.spellEnabled())
            return;
        this.spellMenu = null;
        try {
            PaperSpell.add(menu.word, this.spellLanguageCode());
        } catch (error) {
            Logger.Warning("math-papper: spelling: " + error.message);
        }
        this.rescanSpellNow();
    }

    MnuSpellIgnore_Click() {
        const menu = this.spellMenu;
        if (!menu || !this.spellEnabled())
            return;
        this.spellMenu = null;
        try {
            PaperSpell.ignore(menu.word, this.spellLanguageCode());
        } catch (error) {
            Logger.Warning("math-papper: spelling: " + error.message);
        }
        this.rescanSpellNow();
    }

    /* ------------------------------------------------------------ typing */

    TextCanvas_TextInput(text) {
        this.type(text);
    }

    type(text) {
        if (!text)
            return;
        this.beginChange();
        this.edit.insert(text);
        if (text === " ")
            this.edit.autoBullet();
        this.preedit = null;
        this.changed();
    }

    TextCanvas_Preedit(text, cursor) {
        this.preedit = text ? { text: text, cursor: cursor } : null;
        this.lastLayout = null;
        TextCanvas.Redraw();
    }

    /* A single printable key, for a runtime with no input method on a
     * drawing: the key's name is the character for a letter or a digit. */
    static keyText(key) {
        const named = { space: " ", period: ".", comma: ",", minus: "-",
                        plus: "+", equal: "=", slash: "/", colon: ":",
                        semicolon: ";", question: "?", exclam: "!",
                        apostrophe: "'", quotedbl: "\"", parenleft: "(",
                        parenright: ")", asterisk: "*", underscore: "_" };
        if (Dictionary.Has(named, key))
            return Dictionary.Get(named, key);
        return key.length === 1 ? key : "";
    }

    TextCanvas_KeyPress(key, ctrl, shift, alt) {
        if (!this.edit)
            return false;
        const edit = this.edit;
        if (key === "Escape") {
            this.closeGroup();
            if (this.onBareEscape)
                this.onBareEscape();
            return true;
        }
        if (ctrl) {
            const k = key.length === 1 ? key.toLowerCase() : key;
            if (k === "Return" || k === "KP_Enter" || k === "Enter" ||
                k === "return" || k === "kp_enter" || k === "enter") {
                if (this.onSplit) {
                    this.onSplit(this.edit.caret);
                    return true;
                }
            }
            if (k === "z" && !shift) { this.closeGroup(); if (this.onUndo) this.onUndo(); return true; }
            if ((k === "z" && shift) || k === "y") { this.closeGroup(); if (this.onRedo) this.onRedo(); return true; }
            if (k === "a") { edit.selectAll(); this.moved(); return true; }
            if (k === "c") { this.copy(); return true; }
            if (k === "x") { this.cut(); return true; }
            if (k === "v") { this.paste(); return true; }
            if (k === "b") { this.formatAction("bold"); return true; }
            if (k === "i") { this.formatAction("italic"); return true; }
            if (k === "d" && shift) { this.formatAction("underline"); return true; }
            if (k === "x" && shift) { this.formatAction("strike"); return true; }
            if (k === "Up" && shift) { this.formatAction("superscript"); return true; }
            if (k === "Down" && shift) { this.formatAction("subscript"); return true; }
            if (k === "l" && shift) { this.formatAction("list"); return true; }
            if (k === "o" && shift) { this.formatAction("numbers"); return true; }
            if (k === "k" && !shift) {
                if (this.onLink)
                    this.onLink();
                return true;
            }
            if (k === "k" && shift) { this.applyLink(""); return true; }
            if (k === "m" && shift) {
                if (this.onMath)
                    this.onMath();
                return true;
            }
            if (k === "t" && shift) {
                if (this.onTag)
                    this.onTag();
                return true;
            }
            if (k === "g" && !shift) { this.greek(); return true; }
            if (k === "p" && shift) { this.type("π"); return true; }
        }
        switch (key) {
        case "Left":
            edit.left(shift, ctrl);
            this.moved();
            return true;
        case "Right":
            edit.right(shift, ctrl);
            this.moved();
            return true;
        case "Up":
        case "Down":
            this.vertical(key === "Up" ? -1 : 1, shift);
            return true;
        case "Home":
        case "End":
            if (ctrl)
                edit.moveTo(key === "Home" ? 0 : edit.text.length, shift);
            else
                this.lineEdge(key === "End", shift);
            this.moved();
            return true;
        case "BackSpace":
            this.beginChange();
            edit.backspace(ctrl);
            this.changed();
            return true;
        case "Delete":
        case "KP_Delete":
            this.beginChange();
            edit.deleteForward(ctrl);
            this.changed();
            return true;
        case "Return":
        case "KP_Enter":
            this.beginChange();
            edit.newline();
            this.changed();
            return true;
        case "Tab":
        case "ISO_Left_Tab":
            return true;
        }
        if (this.typedKeys && !ctrl && !alt) {
            const text = TextRegion.keyText(key);
            if (text) {
                this.type(text);
                return true;
            }
        }
        return false;
    }

    /* The caret moved without the text changing.  Up and Down set their
     * column again after this. */
    moved() {
        this.goalX = null;
        this.closeGroup();
        this.restartBlink();
    }

    /* Bold, italic, underline, strike or a list item, as one undo step: from
     * the shortcuts or the Format menu. */
    formatAction(kind) {
        this.closeGroup();
        this.beginChange();
        TextRegion.applyFormat(this.edit, kind);
        this.closeGroup();
        this.changed();
    }

    static applyFormat(edit, kind) {
        if (kind === "bold")
            edit.toggle(Rich.Bold);
        else if (kind === "italic")
            edit.toggle(Rich.Italic);
        else if (kind === "underline")
            edit.toggle(Rich.Underline);
        else if (kind === "strike")
            edit.toggle(Rich.Strike);
        else if (kind === "superscript")
            edit.toggle(Rich.Superscript);
        else if (kind === "subscript")
            edit.toggle(Rich.Subscript);
        else if (kind === "list")
            edit.toggleBullets();
        else if (kind === "numbers")
            edit.toggleNumbers();
    }

    /* A text colour or a highlight, on the selection or on what is typed
     * next, as one undo step. */
    colorAction(kind, value) {
        this.closeGroup();
        this.beginChange();
        this.edit.setColor(kind, value);
        this.closeGroup();
        this.changed();
    }

    /* The selection becomes a link to `target`; an empty target removes the
     * links over it, as one undo step. */
    applyLink(target) {
        this.closeGroup();
        this.beginChange();
        const linked = this.edit.link(target);
        this.closeGroup();
        this.changed();
        return linked;
    }

    /* The selection (or the caret) becomes an inline formula, as one undo
     * step. */
    applyMath(source) {
        this.closeGroup();
        this.beginChange();
        const added = this.edit.math(source);
        this.closeGroup();
        this.changed();
        return added;
    }

    /* Up and Down keep the caret's x on the next line, as long as the
     * paragraph has one. */
    vertical(direction, extend) {
        const layout = this.lastLayout || this.layout();
        const zoom = this.zoom || 1;
        const local = this.localOffset(this.edit.caret);
        const caret = PdfText.textScreenCaret(layout, local, zoom);
        const goal = this.goalX === undefined || this.goalX === null
                   ? caret.x : this.goalX;
        const y = direction < 0 ? caret.y - caret.height / 2
                                : caret.y + caret.height * 1.5;
        this.edit.moveTo(this.globalOffset(
            PdfText.textScreenIndexAt(layout, goal, y, zoom)), extend);
        this.moved();
        this.goalX = goal;
    }

    /* Home and End: the start or end of the line the caret is drawn on.  An
     * offset at a soft wrap is drawn at the start of the next line, so End
     * stops before the break. */
    lineEdge(end, extend) {
        const layout = this.lastLayout || this.layout();
        const zoom = this.zoom || 1;
        const caret = PdfText.textScreenCaret(
            layout, this.localOffset(this.edit.caret), zoom);
        const y = caret.y + caret.height / 2;
        let at = PdfText.textScreenIndexAt(layout, end ? 1e6 : -1e6, y, zoom);
        if (end && at > 0 &&
            PdfText.textScreenCaret(layout, at, zoom).y > caret.y + 1)
            at--;
        this.edit.moveTo(this.globalOffset(at), extend);
    }

    /* ------------------------------------------------------------- mouse */

    pointAt(x, y) {
        const zoom = this.zoom || 1;
        const layout = this.lastLayout || this.layout();
        return this.globalOffset(
            PdfText.textScreenIndexAt(layout, x, y, zoom));
    }

    TextCanvas_MouseDown(x, y, button, ctrl, shift) {
        if (!this.edit)
            return;
        if (button === 3) {
            this.showSpellMenu(x, y);
            return;
        }
        if (button !== 1)
            return;
        if (this.onInlineClose)
            this.onInlineClose();
        const offset = this.pointAt(x, y);
        if (ctrl) {
            const link = this.edit.linkAt(offset);
            if (link && this.onFollowLink) {
                this.onFollowLink(link.target);
                return;
            }
        }
        TextCanvas.SetFocus();
        this.closeGroup();
        /* A third click soon after a double click takes the paragraph. */
        if (this.doubleAt && Date.now() - this.doubleAt < 450) {
            this.doubleAt = 0;
            const paragraph = this.edit.paragraphAt(offset);
            this.edit.moveTo(paragraph.start);
            this.edit.moveTo(paragraph.end, true);
            this.dragging = false;
            this.dragMoved = false;
        } else {
            this.edit.moveTo(offset, shift);
            this.dragging = true;
            this.dragMoved = false;
            this.dragX = x;
            this.dragY = y;
        }
        this.goalX = null;
        this.restartBlink();
    }

    /* A double click takes the word. */
    TextCanvas_DblClick(x, y, button) {
        if (!this.edit || button !== 1)
            return;
        this.edit.selectWord(this.pointAt(x, y));
        this.dragging = false;
        this.doubleAt = Date.now();
        this.restartBlink();
    }

    hoverAt(x, y) {
        const link = this.edit.linkAt(this.pointAt(x, y));
        const target = link ? link.target : "";
        if (target === this.hoverTarget)
            return;
        this.hoverTarget = target;
        TextCanvas.Cursor = target ? "Hand" : "Text";
        if (this.onHoverLink)
            this.onHoverLink(target || null);
    }

    /* Opening or entering the editor puts the pointer over a link without a
     * motion having arrived yet. */
    TextCanvas_MouseEnter(x, y) {
        this.hoverAt(x, y);
    }

    TextCanvas_MouseMove(x, y) {
        if (!this.dragging) {
            this.hoverAt(x, y);
            return;
        }
        /* A click is a caret placement, not a selection: a pixel of pointer
         * jitter across a character boundary must not leave a one-letter
         * selection that the next typed character replaces. */
        if (!this.dragMoved) {
            const dx = x - (this.dragX === undefined ? x : this.dragX);
            const dy = y - (this.dragY === undefined ? y : this.dragY);
            if (dx * dx + dy * dy < 9)
                return;
            this.dragMoved = true;
        }
        this.edit.moveTo(this.pointAt(x, y), true);
        this.restartBlink();
    }

    TextCanvas_MouseUp(x, y) {
        this.dragging = false;
        this.dragMoved = false;
    }

    TextCanvas_MouseCancel(x, y) {
        this.dragging = false;
        this.dragMoved = false;
    }

    /* --------------------------------------------------------- clipboard */

    copy() {
        if (this.edit.hasSelection)
            Clipboard.Copy(this.edit.selectedText);
    }

    cut() {
        if (!this.edit.hasSelection)
            return;
        this.copy();
        this.closeGroup();
        this.beginChange();
        this.edit.deleteSelection();
        this.closeGroup();
        this.changed();
    }

    paste() {
        Clipboard.Paste((text) => {
            if (!text || !this.edit)
                return;
            this.closeGroup();
            this.beginChange();
            this.edit.insert(text);
            this.closeGroup();
            this.changed();
        });
    }

    /* Ctrl+G in prose, the same shortcut as in a formula: the selected
     * letter, or the one before the caret, becomes its Greek letter. */
    greek() {
        const edit = this.edit;
        const one = edit.hasSelection && edit.selectionEnd - edit.selectionStart === 1;
        const at = one ? edit.selectionStart : edit.caret - 1;
        if (at < 0 || at >= edit.text.length || edit.text[at] === "\n")
            return false;
        const letter = MathEdit.greekLetter(edit.text[at]);
        if (!letter)
            return false;
        this.closeGroup();
        this.beginChange();
        edit.moveTo(at);
        edit.moveTo(at + 1, true);
        edit.insert(letter);
        this.closeGroup();
        this.changed();
        return true;
    }

    /* A palette button while prose is edited: a letter or a symbol is typed
     * at the caret; a formula template is not prose and is refused. */
    paletteAction(insert) {
        if (!insert || insert[0] === "@" || insert.indexOf(Catalog.Hole) >= 0 ||
            insert.length > 3)
            return false;
        this.type(insert);
        TextCanvas.SetFocus();
        return true;
    }

    /* ----------------------------------------------------------- the rest */

    SetFocusHere() {
        TextCanvas.SetFocus();
    }

    caretToEnd() {
        const layout = this.layout();
        this.edit.moveTo(this.hasFlow() ? this.flowEnd
                                        : this.edit.text.length);
        TextCanvas.Redraw();
    }

    /* Put the caret at a story offset, when editing continues in another
     * frame. */
    caretAtOffset(offset) {
        const layout = this.layout();
        this.edit.moveTo(Math.max(0, Math.min(this.edit.text.length,
                                             Number(offset) || 0)));
        this.goalX = null;
        this.restartBlink();
        TextCanvas.Redraw();
    }

    /* Put the caret under a point of the sheet, given in the region's own
     * points, as the double click that opened the editor did. */
    caretAtPoint(x, y) {
        const layout = this.layout();
        const zoom = this.zoom || 1;
        this.edit.moveTo(this.globalOffset(
            PdfText.textScreenIndexAt(layout, x * zoom, y * zoom, zoom)));
        TextCanvas.Redraw();
    }

    TextStyle_Select() {
        if (this.syncingStyle || !this.data)
            return;
        const names = Document.textStyleNames(this.textStyles);
        this.styleName = names[TextStyle.Index || 0] || "body";
        if (this.flowDocument && typeof TextFlow !== "undefined" &&
            this.data) {
            const index = this.flowDocument.regions.indexOf(this.data);
            if (index >= 0)
                TextFlow.setStoryStyle(this.flowDocument, index,
                                       this.styleName);
            else
                this.data.style = this.styleName;
        } else {
            this.data.style = this.styleName;
        }
        this.applyStyle();
        if (this.onChange)
            this.onChange();
    }

    TextAlign_Select() {
        if (this.syncingStyle || !this.data)
            return;
        this.align = ["left", "center", "right", "justify"][TextAlign.Index || 0] || "left";
        if (this.flowDocument && typeof TextFlow !== "undefined" &&
            this.data) {
            const index = this.flowDocument.regions.indexOf(this.data);
            if (index >= 0)
                TextFlow.setStoryAlign(this.flowDocument, index, this.align);
            else
                this.data.align = this.align;
        } else {
            this.data.align = this.align;
        }
        this.applyAlign();
        if (this.onChange)
            this.onChange();
    }

    Pick_Click() {
        if (this.onPick)
            this.onPick(this, Pick.Active);
    }

    BtnCopyRegion_Click() {
        if (this.onCopyRegion)
            this.onCopyRegion(this);
    }

    BtnDuplicate_Click() {
        if (this.onDuplicate)
            this.onDuplicate(this);
    }

    BtnRemove_Click() {
        if (this.onRemove)
            this.onRemove(this);
    }
}
