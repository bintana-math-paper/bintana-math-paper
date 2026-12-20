/*
 * SheetEditor -- editing a formula or a text region in place: starting and
 * finishing the edit, placing the editor and its ring, new regions at the
 * cursor, converting math to text and the table of contents settings.
 * Each function takes the window as `form`; the window keeps methods of the
 * same names.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 */
"use strict";

export class SheetEditor {

    static createAtCursor(form, text, textRegion) {
        if (!form.session.insert || !form.file.document)
            return;
        const point = form.session.insert;
        form.session.insert = null;
        const page = form.pageSize();
        const margins = form.pageMargins();
        const x = Math.max(0, Math.min(page.width - margins.right - 120,
                                       point.x));
        const y = Math.max(Document.contentTop(form.file.document),
                           Math.min(page.height - 80, point.y));
        const width = Math.max(120, page.width - x - margins.right);
        const data = textRegion
            ? { type: "text", source: "", style: "body", rich: false }
            : form.newMathData({ type: "math", source: text });
        data.page = point.page;
        data.x = x;
        data.y = y;
        data.width = width;
        data.height = Math.max(30, Pdf.height(data, width,
                                              form.file.document.mathStyles,
                                              form.file.document.textStyles));

        form.flushEdits();
        form.file.document.regions.push(data);
        form.rebuild();
        form.recalculate();
        form.file.dirty = true;
        form.commit("Add a region");
        const index = form.file.document.regions.indexOf(data);
        form.pageSelection = index;
        form.renderPageView();
        Timer.After(0, () => form.startSheetEdit(index, !textRegion));
    }

    /* Space on a lone variable or number is Mathcad's way of turning the
     * math region into text; the source and the geometry stay. */
    static mathToText(form, index) {
        if (!form.file.document)
            return;
        const region = form.file.document.regions[index];
        if (!region || region.type !== "math")
            return;
        form.flushEdits();
        region.type = "text";
        region.style = "body";
        region.rich = false;
        /* The Space that turned the word into text is the first space of
         * the sentence: it stays, and typing goes on after it. */
        region.source = String(region.source || "") + " ";
        delete region.format;
        form.finishSheetEdit();
        form.commit("Turn math into text");
        form.file.dirty = true;
        form.pageSelection = index;
        form.startSheetEdit(index, true);
        form.Status.Text = Locale.Text("The math region is text now");
    }

    static commitSheetEdit(form) {
        if (!form.session.edit)
            return;
        const index = form.session.edit.index;
        const geometry = Document.geometryOf(form.file.document.regions[index]);
        if (!form.finishSheetEdit())
            return;
        if (!geometry) {
            form.PageCanvas.SetFocus();
            return;
        }
        let page = geometry.page;
        const pageSize = form.pageSize();
        const margins = form.pageMargins();
        let y = geometry.y + geometry.height + 8;
        if (y > pageSize.height - margins.bottom) {
            page++;
            y = Document.contentTop(form.file.document);
        }
        form.session.insert = { page: page, x: geometry.x, y: y };
        form.pageSelection = -1;
        form.renderPageView();
        form.PageCanvas.SetFocus();
        const zoom = form.sheetZoom();
        const sy = form.sheetPageY(page) + y * zoom;
        const viewHeight = form.Scroll.Bounds().Height || 560;
        if (sy < form.Scroll.ScrollY || sy > form.Scroll.ScrollY + viewHeight)
            form.Scroll.ScrollY = Math.max(0, sy - 80);
        form.Status.Text = Locale.Text(
            "Ready for the next region · page {0}", page);
    }

    /* The table of contents' own heading.  The entries are not edited here:
     * they are the title and the headings of the paper. */
    static openTocSettings(form, index) {
        if (!form.canEdit() || !form.file.document)
            return;
        const region = form.file.document.regions[index];
        if (!region || region.toc !== true)
            return;
        if (form.refuseLocked(region))
            return;
        form.flushEdits();
        TocForm.edit(region.tocTitle, (title) => {
            region.tocTitle = title;
            form.file.dirty = true;
            Pdf.refreshToc(form.file.document);
            form.rebuild();
            form.pageSelection = index;
            form.updateSelectionInfo();
            form.renderPageView();
            form.commit("Table of contents");
            form.Status.Text = Locale.Text("Table of contents updated");
        });
    }

    /* Regenerate a table of contents from the paper as it is now. */
    static updateToc(form, index) {
        if (!form.canEdit() || !form.file.document)
            return;
        form.flushEdits();
        Pdf.refreshToc(form.file.document);
        form.rebuild();
        form.recalculate();
        form.pageSelection = index;
        form.updateSelectionInfo();
        form.renderPageView();
        form.revealRegion(index);
        form.commit("Update the table of contents");
        form.Status.Text = Locale.Text("Table of contents updated");
    }

    /* Edit a math region on its own sheet, with no panel: the live editor is
     * the formula, and the palette above the sheet acts on it. */
    static startSheetEdit(form, index, atEnd, point, caretOffset) {
        if (!form.canEdit()) return;
        if (!form.file.document)
            return;
        if (form.session.inlineMath)
            form.closeInlineMath(false, false);
        const target = form.file.document.regions[index];
        if (form.refuseLocked(target))
            return;
        if (target && target.type === "text" && target.toc === true) {
            form.openTocSettings(index);
            return;
        }
        if (form.session.edit && !form.finishSheetEdit())
            return;
        const region = form.file.document.regions[index];
        const view = form.viewAt(index);
        const geometry = Document.geometryOf(region);
        if (!region || !view || !geometry)
            return;
        if (view.setCompletion)
            view.setCompletion(Catalog.completionWords(form.engine.defined));
        if (view.stale)
            form.presentView(view);
        const text = region.type === "text";
        const table = region.type === "table";
        if (!text && !table && region.type !== "math")
            return;

        /* Text and formula editors draw at the sheet's zoom, so what is
         * edited is what prints; the MathCanvas below scales its own draw. */
        form.pageSelection = index;

        view.Remove();
        view.Style = "";
        view.Margin = 0;
        view.Spacing = 0;
        view.Border = "";
        /* a framed region is edited on its own fill; the frame itself is
         * drawn under the editor (`edit.frame`) */
        const frame = Document.frameValue(region.frame);
        const fill = frame && frame.fill ? frame.fill : "#ffffff";
        view.Background = fill;
        view.background = fill;
        view.Cursor = "Text";
        view.HAlign = "Fill";
        view.HExpand = true;
        view.Header.Visible = false;
        if (table) {
            /* the canvas is the table, at the sheet's scale
             * (`placeSheetEditor`) */
            view.TableCanvas.VExpand = true;
            view.zoom = form.sheetZoom();
            view.textStyles = form.file.document.textStyles;
            /* a frame of a long table is edited as its slice of the rows */
            Tabular.resolve(form.file.document);
            view.Load(Tabular.editable(form.file.document, index));
            view.startEditing();
        } else if (text) {
            /* The form asks for 84 pixels; on the sheet `placeSheetEditor`
             * makes the canvas exactly the region, as tall as its text. */
            view.TextCanvas.VExpand = true;
            view.zoom = form.sheetZoom();
            /* The view was loaded when the sheet was built; an undo, a style
             * or a paste may have changed the region since. */
            view.textStyles = form.file.document.textStyles;
            view.mathStyles = form.file.document.mathStyles;
            view.spellCheck = form.spellCheck !== false;
            view.spellLanguage = PaperSpell.language(form.spellLanguage);
            let flowHead = null;
            if (typeof TextFlow !== "undefined") {
                TextFlow.resolve(form.file.document);
                if (region._flow) {
                    flowHead = form.file.document.regions[region._flow.head] ||
                               region;
                }
            }
            view.flowDocument = flowHead ? form.file.document : null;
            view.flowHead = flowHead;
            view.flowLeaving = false;
            view.onFlowChange = flowHead
                ? () => SheetEditor.textFlowChanged(form, index, view)
                : null;
            view.onSplit = (offset) =>
                SheetEditor.splitTextAtCaret(form, index, offset);
            view.Load(region);
        } else if (view.setMode("2d")) {
            /* Keep the result line under the formula: it is part of the
             * object's height, and hiding it leaves a silent gap. */
            view.MathCanvas.Visible = true;
        } else {
            /* A source MathAst cannot read (an unfinished operator, say)
             * is exactly the formula the person has to correct: open its
             * linear source instead of refusing to edit it.  The preview
             * repeats what the source box shows, so it stays out of the
             * small editor placed over the region. */
            view.setMode("text");
            view.Preview.Visible = false;
            view.Input.On("Activate", () => form.commitSheetEdit());
        }

        const host = new Panel();
        host.Name = "SheetEditor";
        host.Arrangement = "Vertical";
        host.Spacing = 0;
        host.Margin = 0;
        host.Border = "";
        host.Background = fill;
        host.Add(view);
        let frameArea = null;
        if (frame) {
            frameArea = new DrawingArea();
            frameArea.Focusable = false;
            frameArea.On("Draw", (p) => form.drawEditFrame(p, frameArea));
            form.PageSurface.Add(frameArea);
        }
        form.PageSurface.Add(host);

        /* The page does not draw a region it is editing, so the selection
         * box would vanish.  Four thin bars redraw the same box the page
         * draws -- the region's selectable rectangle, not the editor's --
         * in green rather than the selection's blue, and above the editor
         * so a formula's full-width editor cannot hide it. */
        const ring = [];
        for (let edge = 0; edge < 4; edge++) {
            const bar = new DrawingArea();
            bar.Focusable = false;
            bar.On("Draw", (p) => form.drawEditRing(p, bar));
            form.PageSurface.Add(bar);
            ring.push(bar);
        }

        form.session.edit = { index: index, host: host, view: view, text: text,
                           table: table, ring: ring, box: null,
                           frame: frameArea };
        form.updateSelectionInfo();
        view.onBareEscape = () => form.finishSheetEdit();
        if (table) {
            view.onChange = () => {
                form.file.dirty = true;
                SheetGeometry.fitTable(form, region);
                form.placeEditRing();
            };
            /* the cursor went on into another frame of the table: the
             * editing follows, to the row and column it was on */
            view.onHop = (target, row, column) => Timer.After(0, () => {
                view.hopping = false;
                if (!form.session.edit || form.session.edit.view !== view)
                    return;
                if (!form.finishSheetEdit())
                    return;
                form.startSheetEdit(target);
                const next = form.session.edit;
                if (next && next.table && next.view.edit) {
                    const e = next.view.edit;
                    e.moveTo(row < 0 ? e.height - 1 : e.minRow + row, column);
                    next.view.TableCanvas.Redraw();
                }
            });
            view.onResize = () => form.placeSheetEditor();
            view.onContextMenu = (x, y) => form.openTableMenu(x, y);
        } else if (!text) {
            view.onCommit = () => form.commitSheetEdit();
            view.onToText = () => form.mathToText(index);
        } else {
            view.onTextEdit = (before, after) => form.recordTextEdit(view, before, after);
            view.onResize = () => form.placeSheetEditor();
            view.onFollowLink = (target) => form.followLink(target);
            view.onLink = () => form.openLinkDialog();
            view.onMath = () => form.openInlineMathDialog();
            view.onInlineClose = () => {
                if (!form.closeInlineMath(true, false))
                    form.closeInlineMath(false, false);
            };
            view.onTag = () => form.openTagDialog(index);
            view.onHoverLink = (target) => {
                if (target)
                    form.Status.Text = form.linkHint(target);
                else
                    form.updateStatus();
            };
        }
        form.applyPageView();
        /* The scroller no longer follows the focus (`FollowFocus` is off), so
         * editing in place leaves the sheet where it is: no reveal, which
         * would take it to the top of the region's page. */
        view.SetFocusHere();
        if (text && caretOffset !== undefined && caretOffset !== null)
            view.caretAtOffset(caretOffset);
        else if (atEnd && view.caretToEnd)
            view.caretToEnd();
        else if (text && point && point.page === geometry.page)
            view.caretAtPoint(point.x - geometry.x, point.y - geometry.y);
        if (table) {
            /* the cell clicked is the current one */
            const cell = point ? SheetGeometry.tableCellAt(form, region, point) : null;
            if (cell && view.edit) {
                view.edit.moveTo(cell.row, cell.column);
                view.TableCanvas.Redraw();
            }
            form.Status.Text = Locale.Text(
                "Editing table {0} on the sheet · type in a cell, Enter or F2 to write into it, the menu for rows and columns, Esc when done",
                index + 1);
            return;
        }
        const linear = !text && view.mode === "text";
        const hint = linear
            ? Locale.Text("linear source, Enter or click away when done")
            : Locale.Text("Esc or click away when done");
        form.Status.Text = text
            ? Locale.Text("Editing text region {0} on the sheet · {1}",
                          index + 1, hint)
            : Locale.Text("Editing math region {0} on the sheet · {1}",
                          index + 1, hint);
    }

    /* Ctrl+Enter while editing prose splits the story at the caret: the
     * current frame keeps the text before it and is sized to those lines;
     * a new frame after it continues the same story with the rest (with a
     * newline inserted at the cut when the caret is mid-paragraph). */
    static splitTextAtCaret(form, index, offset) {
        if (!form.file.document || form.file.readOnly)
            return false;
        const document = form.file.document;
        const beforeRegion = document.regions[index];
        if (!beforeRegion || beforeRegion.type !== "text")
            return false;
        /* A pending typing burst is folded into this split's single undo
         * step: stop the editor quietly and let the final commit capture
         * both the typed text and the new frame. */
        const quiet = !!(form.session.edit && form.session.edit.text);
        if (!form.finishSheetEdit(quiet))
            return false;
        const current = document.regions[index];
        if (typeof TextFlow !== "undefined")
            TextFlow.resolve(document);
        Document.syncStories(document);
        const story = Document.storyOf(document, current);
        if (!story)
            return false;
        const rich = story.rich === true;
        const model = Rich.parse(story.source || "", rich);
        const text = model.text;
        const cut = Math.max(0, Math.min(text.length,
                                        Math.floor(Number(offset) || 0)));
        const flow = current._flow;
        const start = flow ? flow.start : 0;
        const oldEnd = flow ? flow.end : text.length;
        const oldNext = typeof TextFlow !== "undefined"
                      ? TextFlow.nextIndex(document, index) : -1;
        const oldNextRegion = oldNext >= 0 ? document.regions[oldNext] : null;
        let fullSource = story.source || "";
        let splitCut = cut;
        let heightEnd = cut;
        let inserted = false;
        if (cut > 0 && cut < text.length) {
            if (text[cut] === "\n") {
                splitCut = cut + 1;
                heightEnd = cut;
            } else if (text[cut - 1] === "\n") {
                splitCut = cut;
                heightEnd = cut - 1;
            } else if (cut === oldEnd && oldNextRegion) {
                splitCut = cut;
                heightEnd = cut;
            } else {
                const before = Rich.serialize(Rich.slice(model, 0, cut), rich);
                const after = Rich.serialize(Rich.slice(model, cut, text.length),
                                             rich);
                fullSource = before + "\n" + after;
                splitCut = cut + 1;
                heightEnd = cut;
                inserted = true;
            }
        } else if (cut === 0) {
            splitCut = start;
            heightEnd = start;
        }
        if (heightEnd < start)
            heightEnd = start;
        const full = Rich.parse(fullSource, rich);
        const fullTextLength = full.text.length;
        splitCut = Math.max(0, Math.min(fullTextLength, splitCut));
        heightEnd = Math.max(0, Math.min(fullTextLength, heightEnd));

        const geometry = Document.geometryOf(current);
        const pageSize = form.pageSize();
        const margins = form.pageMargins();
        const inset = Document.insetOf(current);
        const measure = (from, to) => {
            if (to <= from)
                return 0;
            const slice = Rich.slice(full, from, to);
            const layout = Pdf.textLayout(
                { type: "text", style: current.style, align: current.align,
                  rich: rich, inset: current.inset },
                geometry.width, document.textStyles, slice, null,
                document.mathStyles);
            return layout.top + layout.height + inset.bottom;
        };
        const prefixHeight = measure(start, heightEnd);
        current.height = Math.max(1, Document.roundPoints(prefixHeight));

        const suffixEnd = oldNextRegion
                        ? Math.min(fullTextLength, oldEnd + (inserted ? 1 : 0))
                        : fullTextLength;
        const suffixHeight = Math.max(1, Document.roundPoints(
            measure(splitCut, suffixEnd) ||
            Pdf.height({ type: "text", source: "", style: current.style,
                         align: current.align, rich: rich,
                         inset: current.inset },
                       geometry.width, document.mathStyles,
                       document.textStyles)));
        const newHeight = oldNextRegion && suffixEnd <= splitCut
                        ? 1 : suffixHeight;
        let newPage = geometry.page;
        let newX = geometry.x;
        let newY = Document.roundPoints(current.y + current.height + 8);
        const bottom = pageSize.height - margins.bottom;
        if (newY + newHeight > bottom) {
            newPage = geometry.page + 1;
            Document.ensurePages(document, newPage);
            newY = Document.contentTop(document);
            newX = Math.max(0, Math.min(geometry.x,
                pageSize.width - margins.right - geometry.width));
        }
        if (!Document.linkIdValue(current.id))
            current.id = TextFlow.newId(document);
        if (oldNextRegion && !Document.linkIdValue(oldNextRegion.id))
            oldNextRegion.id = TextFlow.newId(document);
        const newRegion = {
            type: "text", source: "", style: current.style,
            align: current.align, rich: rich, story: story.id,
            id: TextFlow.newId(document), page: newPage, x: newX, y: newY,
            width: geometry.width, height: newHeight
        };
        if (current.inset)
            newRegion.inset = Document.insetValue(current.inset);
        if (current.valign === "middle" || current.valign === "bottom")
            newRegion.valign = current.valign;
        if (oldNextRegion)
            newRegion.next = oldNextRegion.id;
        current.next = newRegion.id;
        const headIndex = typeof TextFlow !== "undefined"
                        ? TextFlow.headIndex(document, index) : index;
        const head = document.regions[headIndex] || current;
        head.source = fullSource;
        head.rich = rich;
        story.source = fullSource;
        story.rich = rich;
        document.regions.splice(index + 1, 0, newRegion);

        form.file.dirty = true;
        form.rebuild();
        form.fitSheetGeometry();
        form.recalculate();
        const newIndex = document.regions.indexOf(newRegion);
        form.pageSelection = newIndex;
        form.renderPageView();
        form.updateSelectionInfo();
        form.commit("Split text");
        form.startSheetEdit(newIndex, false, null, splitCut);
        return true;
    }

    /* A linked text frame changed the story: fit the last frame to the new
     * remainder, redraw the other frames, and follow the caret into the next
     * or previous frame when typing crossed its edge. */
    static textFlowChanged(form, index, view) {
        if (!form.file.document || !form.session.edit ||
            form.session.edit.view !== view)
            return;
        SheetEditor.fitSheetGeometry(form);
        form.renderPageView();
        if (!form.session.edit || form.session.edit.view !== view ||
            view.flowLeaving || !view.edit)
            return;
        const region = form.file.document.regions[index];
        const flow = region && region._flow;
        if (!flow)
            return;
        const caret = view.edit.caret;
        let target = -1;
        if (caret > flow.end && flow.next >= 0)
            target = flow.next;
        else if (caret < flow.start && flow.prev >= 0)
            target = flow.prev;
        if (target < 0)
            return;
        view.flowLeaving = true;
        const offset = caret;
        Timer.After(0, () => {
            view.flowLeaving = false;
            if (!form.session.edit || form.session.edit.view !== view)
                return;
            if (!form.finishSheetEdit())
                return;
            form.startSheetEdit(target, false, null, offset);
        });
    }

    static placeSheetEditor(form) {
        if (!form.session.edit)
            return;
        const geometry = Document.geometryOf(
            form.file.document.regions[form.session.edit.index]);
        if (!geometry)
            return;
        const zoom = form.sheetZoom();
        const size = form.sheetSize();
        const x0 = form.sheetX0();
        const y0 = size.pad + (geometry.page - 1) *
                             (size.height * zoom + size.gap);
        const edit = form.session.edit;
        if (edit.table) {
            const tall = Math.max(edit.view.contentHeight(), 12);
            const width = Math.round(geometry.width * zoom) + 3;
            const height = Math.round(tall * zoom) + 2;
            edit.view.zoom = zoom;
            edit.view.TableCanvas.Height = height;
            edit.host.X = Math.round(x0 + geometry.x * zoom);
            edit.host.Y = Math.round(y0 + geometry.y * zoom);
            edit.host.Width = width;
            edit.host.Height = height;
            edit.view.TableCanvas.Redraw();
        } else if (edit.text) {
            /* The canvas is the region itself: it draws the paragraph with the
             * page's code at the sheet's scale, so it sits exactly where the
             * region prints, as tall as its text, and three pixels wider so
             * a caret at the right edge shows. */
            const tall = Math.max(geometry.height, edit.view.contentHeight(), 12);
            const width = Math.round(geometry.width * zoom) + 3;
            const height = Math.round(tall * zoom) + 2;
            edit.view.zoom = zoom;
            edit.view.TextCanvas.Height = height;
            edit.host.X = Math.round(x0 + geometry.x * zoom);
            edit.host.Y = Math.round(y0 + geometry.y * zoom);
            edit.host.Width = width;
            edit.host.Height = height;
            edit.view.TextCanvas.Redraw();
        } else {
            edit.view.zoom = form.pageState.zoom || 1;
            if (edit.view.baseHeight)
                edit.view.MathCanvas.Height =
                    Math.round(edit.view.baseHeight * (form.pageState.zoom || 1));
            edit.host.X = Math.round(x0 + geometry.x * zoom - 4);
            edit.host.Y = Math.round(y0 + geometry.y * zoom - 1);
            edit.host.Width = Math.round(geometry.width * zoom + 8);
            edit.host.Height = Math.round(Math.max(30, geometry.height) *
                                          zoom + 6);
        }
        form.placeEditRing();
    }

    /* The box the page draws around a selected region, in the editing
     * colour: the same `sheetRect` the selection uses, so a formula is
     * boxed by its ink and a paragraph by its column. */
    static placeEditRing(form) {
        const edit = form.session.edit;
        if (!edit || !edit.ring)
            return;
        const rect = form.sheetRect(edit.index);
        if (!rect)
            return;
        /* A paragraph grows as it is typed, before the sheet re-measures it:
         * the box follows the editor, which is taller than the region's old
         * height. */
        if (edit.text || edit.table)
            rect.height = Math.max(rect.height, edit.host.Height - 2);
        if (edit.frame) {
            const out = Document.frameOutsets(
                form.file.document.regions[edit.index]);
            const zoom = form.sheetZoom();
            edit.frame.X = Math.round(rect.x - out.left * zoom);
            edit.frame.Y = Math.round(rect.y - out.top * zoom);
            edit.frame.Width = Math.round(rect.width +
                                          (out.left + out.right) * zoom);
            edit.frame.Height = Math.round(rect.height +
                                           (out.top + out.bottom) * zoom);
            edit.frame.Redraw();
        }
        const box = form.selectionBox(rect);
        edit.box = box;
        const bands = form.selectionBands(box);
        const bars = edit.ring;
        for (let i = 0; i < bars.length; i++) {
            bars[i].X = bands[i].x;
            bars[i].Y = bands[i].y;
            bars[i].Width = bands[i].width;
            bars[i].Height = bands[i].height;
            bars[i].Redraw();
        }
    }

    /* The frame of the region being edited, as the page draws it, under the
     * editor: its fill and lines on the content box grown by the padding,
     * inside an area that also holds half of each line. */
    static drawEditFrame(form, p, area) {
        const edit = form.session.edit;
        if (!edit)
            return;
        const region = form.file.document.regions[edit.index];
        const frame = Document.frameValue(region.frame);
        if (!frame)
            return;
        const out = Document.frameOutsets(region);
        const pad = frame.padding || 0;
        const zoom = form.sheetZoom();
        p.Push();
        p.Scale(zoom);
        const x = out.left - pad, y = out.top - pad;
        const width = area.Width / zoom - x - (out.right - pad);
        const height = area.Height / zoom - y - (out.bottom - pad);
        Pdf.drawFrameFill(p, frame, x, y, width, height);
        Pdf.drawFrameLines(p, frame, x, y, width, height);
        p.Pop();
    }

    /* The green box, with the same rectangle and the same 1.5px stroke the
     * page draws in blue.  Each thin drawing paints the whole box and GTK
     * clips it to its strip, so the line is a real stroke -- antialias and
     * all -- rather than a filled two-pixel bar. */
    static drawEditRing(form, p, bar) {
        const edit = form.session.edit;
        if (!edit || !edit.box)
            return;
        p.Push();
        p.Translate(-bar.X, -bar.Y);
        p.Color = PaperForm.editingColour;
        p.LineWidth = edit.box.lineWidth;
        p.Rectangle(edit.box.x, edit.box.y, edit.box.width, edit.box.height);
        p.Stroke();
        p.Pop();
    }

    /* A region added from the toolbar starts under the last one on the
     * sheet. */
    static placeNewRegion(form, region) {
        const pageSize = form.pageSize();
        const margins = form.pageMargins();
        const width = pageSize.width - margins.left - margins.right;
        if (region.type === "pagebreak") {
            /* A page break is a blank page after the last one; the flow's
             * separators and the old format still read it. */
            let page = 1;
            for (let i = 0; i < form.file.document.regions.length; i++) {
                const other = Document.geometryOf(form.file.document.regions[i]);
                if (other && other.page >= page)
                    page = other.page;
            }
            region.page = page + 1;
            region.x = margins.left;
            region.y = Document.contentTop(form.file.document);
            region.width = width;
            region.height = 0;
            return region;
        }
        const height = Math.max(30, Pdf.height(region, width,
                                               form.file.document.mathStyles,
                                               form.file.document.textStyles));
        let page = 1, y = Document.contentTop(form.file.document), found = false;
        for (let i = 0; i < form.file.document.regions.length; i++) {
            const other = form.file.document.regions[i];
            if (other === region)
                continue;
            const geometry = Document.geometryOf(other);
            if (!geometry)
                continue;
            page = geometry.page;
            y = geometry.y + geometry.height + 8;
            found = true;
        }
        if (!found)
            y = Document.contentTop(form.file.document);
        if (y + height > pageSize.height - 36) {
            page++;
            y = Document.contentTop(form.file.document);
        }
        region.page = page;
        region.x = margins.left;
        region.y = y;
        region.width = width;
        region.height = height;
        return region;
    }

    /* A formula and a paragraph grow with their content; a matrix or a
     * solve block grows to its set formulas but keeps a taller size the
     * person gave it; a plot or a data block keeps its size. */
    static fitSheetGeometry(form) {
        if (!form.file.document)
            return;
        if (typeof TextFlow !== "undefined")
            TextFlow.resolve(form.file.document);
        for (let i = 0; i < form.file.document.regions.length; i++) {
            const region = form.file.document.regions[i];
            const geometry = Document.geometryOf(region);
            if (!geometry)
                continue;
            /* In a linked text chain only the last frame stretches; a frame
             * with a fixed height keeps the box the person gave it. */
            if (region.type === "text" &&
                (region.heightMode === "fixed" ||
                 (region._flow && !region._flow.last)))
                continue;
            if (region.type === "table")
                SheetGeometry.fitTable(form, region);
            /* a frame that goes on in another keeps the height it was given */
            if (region.type === "table" && Document.linkIdValue(region.next))
                continue;
            const fits = region.type === "math" || region.type === "text" ||
                         region.type === "table";
            if (fits || region.type === "solve") {
                const height = Pdf.height(region, geometry.width,
                                          form.file.document.mathStyles,
                                          form.file.document.textStyles);
                if (height > 0 && (fits ? height !== geometry.height
                                        : height > geometry.height))
                    region.height = height;
            }
        }
    }

    /* Why the open math editor's source cannot be committed, or "" when it
     * can.  Text editors have no formula syntax to check. */
    static editingProblem(form) {
        const edit = form && form.session ? form.session.edit : null;
        if (!edit || edit.text || !edit.view)
            return "";
        const view = edit.view;
        if (!view.sourceProblem)
            return "";
        const source = view.Input ? String(view.Input.Text || "")
                                  : String((view.data && view.data.source) || "");
        return view.sourceProblem(source);
    }

    static warnInvalidFormula(form, problem) {
        const text = "This formula is not valid: {0}. Fix it before closing the editor.";
        form.Status.Text = Locale.Text(text, problem);
        const edit = form.session && form.session.edit;
        Message.Warning(text, problem, () => {
            if (edit && form.session && form.session.edit === edit &&
                edit.view && edit.view.SetFocusHere)
                edit.view.SetFocusHere();
        });
    }

    static finishSheetEdit(form, quiet) {
        if (!form.session.edit)
            return true;
        const problem = SheetEditor.editingProblem(form);
        if (problem) {
            SheetEditor.warnInvalidFormula(form, problem);
            return false;
        }
        if (form.session.inlineMath &&
            !form.closeInlineMath(true, false))
            form.closeInlineMath(false, false);
        const edit = form.session.edit;
        if (edit.text && edit.view.stopEditing) {
            if (quiet)
                edit.view.onTextEdit = null;
            edit.view.stopEditing();
        }
        if (edit.table)
            edit.view.stopEditing();
        form.session.edit = null;
        edit.view.onBareEscape = null;
        edit.view.Remove();
        edit.host.Remove();
        if (edit.frame)
            edit.frame.Remove();
        if (edit.ring)
            for (let i = 0; i < edit.ring.length; i++)
                edit.ring[i].Remove();
        if (quiet) {
            form.PageCanvas.Redraw();
            return true;
        }
        form.rebuild();
        form.recalculate();
        /* The region that was edited stays selected, so the sheet shows the
         * selection box again once the green editing box is gone. */
        form.pageSelection = edit.index;
        form.updateSelectionInfo();
        form.PageCanvas.Redraw();
        form.commit(edit.view.data && edit.view.data.type === "text" ? "Edit text"
                    : edit.table ? "Edit a table" : "Edit a region");
        form.Status.Text = Locale.Text("Region {0} back on the sheet",
                                       edit.index + 1);
        form.PageCanvas.SetFocus();
        return true;
    }
}
