/*
 * PaperFormat -- the format bar and the Format menu: text styles and
 * alignment, region styles and alignment buttons, the format painter,
 * bold/italic/underline/strike, super- and subscript, colour, highlight,
 * links, tags, plot settings and result format.
 * Each function takes the window as `form`; the window keeps methods of the
 * same names.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 */
"use strict";

export class PaperFormat {

    static FmtStyle_Select(form) {
        if (form.syncingFormatBar || !form.file.document)
            return;
        const index = form.session.edit ? form.session.edit.index : form.pageSelection;
        const region = form.file.document.regions[index];
        if (!region || region.type !== "text")
            return;
        if (form.refuseLocked(region))
            return;
        const names = Document.textStyleNames(form.file.document.textStyles);
        const style = names[form.FmtStyle.Index || 0] || "body";
        if (form.session.edit && form.session.edit.text) {
            form.flushEdits();
            region.style = style;
            form.session.edit.view.styleName = style;
            form.session.edit.view.applyStyle();
            Pdf.refreshToc(form.file.document);
            form.recalculate();
            form.commit("Text style");
            form.session.edit.view.SetFocusHere();
            return;
        }
        region.style = style;
        const view = form.views.at(index);
        if (view && view.Load)
            view.Load(region);
        Pdf.refreshToc(form.file.document);
        form.file.dirty = true;
        form.renderPageView();
        form.commit("Text style");
        form.updateStatus();
    }

    static FmtBold_Click(form) { form.textFormat("bold"); }
    static FmtItalic_Click(form) { form.textFormat("italic"); }
    static FmtUnderline_Click(form) { form.textFormat("underline"); }
    static FmtStrike_Click(form) { form.textFormat("strike"); }
    static FmtSuperscript_Click(form) { form.textFormat("superscript"); }
    static FmtSubscript_Click(form) { form.textFormat("subscript"); }
    static FmtList_Click(form) { form.textFormat("list"); }
    static FmtNumbers_Click(form) { form.textFormat("numbers"); }
    static FmtMath_Click(form) { form.openInlineMathDialog(); }
    static FmtAlignLeft_Click(form) { form.alignFromBar("left"); }
    static FmtAlignCenter_Click(form) { form.alignFromBar("center"); }
    static FmtAlignRight_Click(form) { form.alignFromBar("right"); }
    static FmtAlignJustify_Click(form) { form.alignFromBar("justify"); }

    static FmtLink_Click(form) { form.openLinkDialog(); }

    static FmtColor_Change(form) {
        const value = Rich.color(form.FmtColor.Value);
        if (form.syncingFormatBar || value === form.formatColor ||
            !form.canEdit() || !form.file.document)
            return;
        form.formatColor = value;
        form.textColor("color", value);
    }

    static FmtHighlight_Change(form) {
        const value = Rich.color(form.FmtHighlight.Value);
        if (form.syncingFormatBar || value === form.formatHighlight ||
            !form.canEdit() || !form.file.document)
            return;
        form.formatHighlight = value;
        form.textColor("bg", value);
    }

    static alignFromBar(form, align) {
        if (form.session.edit && form.session.edit.text) {
            const index = form.session.edit.index;
            const region = form.file.document.regions[index];
            form.flushEdits();
            region.align = align;
            form.session.edit.view.align = align;
            form.session.edit.view.applyAlign();
            form.recalculate();
            form.commit("Align text");
            form.session.edit.view.SetFocusHere();
            return;
        }
        form.setTextAlign(align);
    }

    /* Format bar quick actions for a multi-selection. */
    static FmtRegionLeft_Click(form) { PaperMenus.alignRegions(form, "left"); }
    static FmtRegionCenter_Click(form) { PaperMenus.alignRegions(form, "hcenter"); }
    static FmtRegionRight_Click(form) { PaperMenus.alignRegions(form, "right"); }
    static FmtRegionTop_Click(form) { PaperMenus.alignRegions(form, "top"); }
    static FmtRegionMiddle_Click(form) { PaperMenus.alignRegions(form, "vcenter"); }
    static FmtRegionBottom_Click(form) { PaperMenus.alignRegions(form, "bottom"); }
    static FmtRegionDistributeH_Click(form) {
        PaperMenus.distributeRegions(form, "x");
    }
    static FmtRegionDistributeV_Click(form) {
        PaperMenus.distributeRegions(form, "y");
    }

    static FmtRegionStyle_Select(form) {
        if (form.syncingFormatBar || !form.file.document)
            return;
        const index = form.FmtRegionStyle.Index || 0;
        if (index <= 0)
            return;
        const names = Document.regionStyleNames(form.file.document);
        const name = names[index - 1];
        if (name)
            PaperFormat.applyRegionStyleName(form, name);
    }

    /* Apply a region style (frame, and for prose its text style and
     * alignment) to the selected regions. */
    static applyRegionStyleName(form, name) {
        const spec = Document.regionStyleSpec(form.file.document, name);
        if (!spec)
            return;
        const selected = form.selectedIndices();
        const changed = PaperFormat.applyRegionSpec(form, selected, spec,
                                                     "Apply region style");
        if (!changed) {
            form.Status.Text = "The selected region already uses the style " +
                               name;
            form.updateSelectionInfo();
            return;
        }
        form.Status.Text = "Region style " + name + " applied to " +
                           changed + " region" + (changed === 1 ? "" : "s");
    }

    /* One persisted frame/region style on one region.  `baseline` restores
     * the prose style and alignment when `spec` does not carry them, which
     * is how the frame dialog's live preview can return to the original
     * after trying a preset. */
    static applySpecToRegion(document, region, spec, baseline) {
        if (!document || !region || region.type === "pagebreak")
            return false;
        let changed = false;
        const frame = spec && spec.frame
                    ? Document.frameValue(spec.frame) : null;
        const beforeFrame = JSON.stringify(Document.frameValue(region.frame));
        if (frame)
            region.frame = frame;
        else
            delete region.frame;
        if (beforeFrame !== JSON.stringify(Document.frameValue(region.frame)))
            changed = true;
        if (region.type === "text") {
            let style = region.style || "body";
            let align = Document.textAlign(region.align);
            if (spec && spec.textStyle) {
                const wanted = Document.textStyleName(spec.textStyle);
                const names = Document.textStyleNames(document.textStyles);
                if (wanted && names.indexOf(wanted) >= 0)
                    style = wanted;
            } else if (baseline && baseline.style !== undefined) {
                style = baseline.style;
            }
            if (spec && spec.align)
                align = Document.textAlign(spec.align);
            else if (baseline && baseline.align !== undefined)
                align = baseline.align;
            if ((region.style || "body") !== style) {
                region.style = style;
                changed = true;
            }
            if (Document.textAlign(region.align) !== align) {
                region.align = align;
                changed = true;
            }
        }
        return changed;
    }

    /* Apply a region style to the selected regions in one undo step. */
    static applyRegionSpec(form, indices, spec, label) {
        if (!form.canEdit() || !form.file.document)
            return 0;
        const targets = [];
        for (const index of indices || []) {
            const region = form.file.document.regions[index];
            if (region && region.type !== "pagebreak" &&
                region.locked !== true)
                targets.push(region);
        }
        if (!targets.length) {
            form.Status.Text = "Select a region to format";
            return 0;
        }
        form.flushEdits();
        let changed = 0;
        let textChanged = false;
        for (const region of targets) {
            const wasText = region.type === "text";
            if (PaperFormat.applySpecToRegion(form.file.document, region,
                                              spec)) {
                changed++;
                if (wasText)
                    textChanged = true;
            }
        }
        if (!changed)
            return 0;
        if (textChanged)
            form.fitSheetGeometry();
        form.file.dirty = true;
        form.renderPageView();
        form.updateSelectionInfo();
        form.updateStatus();
        form.commit(label || "Format region");
        return changed;
    }

    /* Copy the selected region's visual format (frame and, for prose, text
     * style and alignment) to paste it on other regions. */
    static copyRegionFormat(form) {
        if (!form.file.document)
            return;
        const index = form.pageSelection;
        const region = index >= 0
                     ? form.file.document.regions[index] : null;
        if (!region || region.type === "pagebreak") {
            form.Status.Text = "Select a region to copy its format";
            return;
        }
        const spec = Document.regionStyleValue({
            frame: region.frame,
            textStyle: region.type === "text" ? region.style : "",
            align: region.type === "text"
                 ? Document.textAlign(region.align) : ""
        });
        form.formatClipboard = { spec: spec };
        const parts = spec && spec.frame
                    ? "borders/shading" : "format";
        form.Status.Text = "Copied the region's " + parts +
                           (region.type === "text"
                            ? ", text style and alignment" : "") +
                           " · Ctrl+Shift+V pastes it";
    }

    static applyRegionFormat(form) {
        if (!form.canEdit() || !form.file.document)
            return;
        if (!form.formatClipboard) {
            form.Status.Text =
                "Copy a region's format first (Ctrl+Shift+C)";
            return;
        }
        const indices = form.selectedIndices();
        if (!indices.length) {
            form.Status.Text = "Select regions to paste the format";
            return;
        }
        const changed = PaperFormat.applyRegionSpec(
            form, indices, form.formatClipboard.spec, "Paste region format");
        if (!changed) {
            form.Status.Text =
                "The selected region already has that format";
            form.updateSelectionInfo();
            return;
        }
        form.Status.Text = "Pasted the format to " + changed + " region" +
                           (changed === 1 ? "" : "s");
    }

    static FmtResult_Select(form) {
        if (form.syncingFormatBar || !form.file.document)
            return;
        const index = form.pageSelection;
        const region = form.file.document.regions[index];
        if (!region || region.type !== "math")
            return;
        if (form.refuseLocked(region))
            return;
        form.flushEdits();
        const modes = ["general", "decimal", "scientific", "engineering"];
        const current = ResultFormat.of(region.format) ||
                        { mode: "general", places: 3, threshold: 3,
                          trailing: false };
        current.mode = modes[form.FmtResult.Index || 0];
        region.format = ResultFormat.of(current);
        form.resultFormatChanged(region);
        form.commit("Result format");
    }

    /* Hit testing and crops live in SheetGeometry.js. */

    static MnuFormatEquation_Click(form) {
        if (!form.canEdit()) return;
        if (!form.file.document)
            return;
        let region = null, names = [], numbers = [];
        let style = "Variables";
        if (form.session.edit && !form.session.edit.text) {
            const view = form.session.edit.view;
            region = view.data;
            const selected = view.selectionStyles();
            names = selected.names;
            numbers = selected.numbers;
            style = view.styleOfSelection();
        } else {
            const index = form.pageSelection;
            if (index >= 0 && index < form.file.document.regions.length &&
                form.file.document.regions[index].type === "math") {
                region = form.file.document.regions[index];
                if (form.refuseLocked(region))
                    return;
            }
        }
        form.flushEdits();
        let closed = false;
        EquationForm.edit(form.file.document,
                          { region: region, names: names, numbers: numbers,
                            style: style },
                          () => {
                              form.file.dirty = true;
                              for (let i = 0; i < form.views.count; i++) {
                                  const view = form.views.at(i);
                                  if (view.data && view.data.type === "math" &&
                                      view.StyleChanged)
                                      view.StyleChanged();
                              }
                              form.renderPageView();
                          },
                          () => {
                              if (closed)
                                  return;
                              closed = true;
                              form.commit("Format equations");
                          });
        form.Status.Text = region
                         ? "Equation format for the selection"
                         : "Equation format for the whole paper";
    }

    static MnuFormatBold_Click(form) { form.textFormat("bold"); }
    static MnuFormatItalic_Click(form) { form.textFormat("italic"); }
    static MnuFormatUnderline_Click(form) { form.textFormat("underline"); }
    static MnuFormatStrike_Click(form) { form.textFormat("strike"); }
    static MnuFormatSuperscript_Click(form) { form.textFormat("superscript"); }
    static MnuFormatSubscript_Click(form) { form.textFormat("subscript"); }
    static MnuFormatList_Click(form) { form.textFormat("list"); }
    static MnuFormatNumbers_Click(form) { form.textFormat("numbers"); }

    static textFormatLabel(form, kind) {
        return kind === "bold" ? "Bold"
             : kind === "italic" ? "Italic"
             : kind === "underline" ? "Underline"
             : kind === "strike" ? "Strikethrough"
             : kind === "superscript" ? "Superscript"
             : kind === "subscript" ? "Subscript"
             : kind === "numbers" ? "Numbered list" : "Bullet list";
    }

    /* Bold, italic, underline, strike or a list: on the selection of the text
     * being edited, or on the whole of a selected text region. */
    static textFormat(form, kind) {
        if (!form.canEdit()) return;
        if (!form.file.document)
            return;
        if (form.session.edit && form.session.edit.text) {
            form.session.edit.view.formatAction(kind);
            form.session.edit.view.SetFocusHere();
            return;
        }
        const region = form.file.document.regions[form.pageSelection];
        if (!region || region.type !== "text") {
            form.Status.Text = "Select a text region, or edit one, to format it";
            return;
        }
        if (form.refuseLocked(region))
            return;
        form.flushEdits();
        const edit = new TextEdit(region.source || "", region.rich === true);
        edit.selectAll();
        TextRegion.applyFormat(edit, kind);
        region.source = edit.source;
        region.rich = edit.rich;
        form.recalculate();
        form.commit(form.textFormatLabel(kind));
        form.file.dirty = true;
    }

    /* A text colour or a highlight: on the selection of the text being
     * edited, or on the whole of a selected text region. */
    static textColor(form, kind, value) {
        if (!form.canEdit() || !form.file.document)
            return;
        if (form.session.edit && form.session.edit.text) {
            form.session.edit.view.colorAction(kind, value);
            form.colorBar(kind, value);
            form.session.edit.view.SetFocusHere();
            return;
        }
        const region = form.file.document.regions[form.pageSelection];
        if (!region || region.type !== "text") {
            form.Status.Text = "Select a text region, or edit one to colour it";
            return;
        }
        if (form.refuseLocked(region))
            return;
        form.flushEdits();
        const edit = new TextEdit(region.source || "", region.rich === true);
        edit.selectAll();
        edit.setColor(kind, value);
        region.source = edit.source;
        region.rich = true;
        form.recalculate();
        form.commit(kind === "bg" ? "Highlight" : "Text color");
        form.file.dirty = true;
        form.colorBar(kind, value);
    }

    /* The selected words of the text being edited become a link: a web or
     * mail address, a #tag of this paper or a page.  The dialog offers the
     * paper's tags so a name does not have to be remembered. */
    static openLinkDialog(form) {
        if (!form.canEdit() || !form.file.document)
            return;
        if (!(form.session.edit && form.session.edit.text)) {
            form.Status.Text = "Edit a paragraph and select the words to link";
            return;
        }
        const view = form.session.edit.view;
        const edit = view.edit;
        if (!edit.hasSelection) {
            form.Status.Text = "Select the words to link";
            return;
        }
        const tags = Document.documentTags(form.file.document, -1);
        const anchors = Pdf.outlineOf(form.file.document).anchors;
        const known = Dictionary.Keys(anchors).sort();
        LinkForm.edit(edit.selectedText, edit.linkAtSelection(), tags, known,
                      (target) => {
            if (!view.applyLink(target)) {
                form.Status.Text = "Select the words to link";
                return;
            }
            view.SetFocusHere();
            form.file.dirty = true;
            form.Status.Text = target ? "Linked the selection to " + target
                                      : "Removed the link";
        });
    }

    /* Build the one reusable inline-math popover: the 2D math editor
     * (`MathRegion`) with Cancel and Insert/Apply, so the sidebar palette
     * acts on the formula through `PaperPalette.paletteInsert`. */
    static buildInlineMath(form) {
        const host = new Panel();
        host.Arrangement = "Vertical";
        host.Spacing = 4;
        host.Margin = 8;
        host.Width = 420;
        const top = new Panel();
        top.Arrangement = "Horizontal";
        top.Spacing = 6;
        const title = new Label();
        title.Text = "Inline math";
        title.Style = "heading";
        title.HAlign = "Start";
        title.HExpand = true;
        const cancel = new Button();
        cancel.Text = "Cancel";
        cancel.On("Click", () => PaperFormat.closeInlineMath(form, false, true));
        const accept = new Button();
        accept.Text = "Insert";
        accept.Style = "suggested-action";
        accept.On("Click", () => PaperFormat.closeInlineMath(form, true, true));
        top.Add(title);
        top.Add(cancel);
        top.Add(accept);
        const view = new MathRegion();
        view.HExpand = true;
        view.Width = 400;
        view.Margin = 0;
        view.Spacing = 0;
        view.Header.Visible = false;
        view.Output.Visible = false;
        view.ResultView.Visible = false;
        view.onCommit = () => PaperFormat.closeInlineMath(form, true, true);
        view.onBareEscape = () => PaperFormat.closeInlineMath(form, false, true);
        view.onChange = () => {};
        view.onDefinition = (name) => {
            PaperFormat.closeInlineMath(form, false, true);
            if (form.goToDefinition)
                form.goToDefinition(name);
        };
        view.Input.On("Activate",
                      () => PaperFormat.closeInlineMath(form, true, true));
        host.Add(top);
        host.Add(view);
        form.inlineMathHost = host;
        form.inlineMathView = view;
        form.inlineMathTitle = title;
        form.inlineMathCancel = cancel;
        form.inlineMathAccept = accept;
    }

    /* Where the popover points, in the text canvas's own pixels: the first
     * line of the selection, or the caret when nothing is selected. */
    static inlineMathRect(textView) {
        const layout = textView.lastLayout || textView.layout();
        const edit = textView.edit;
        let box = null;
        if (edit.hasSelection) {
            const boxes = Pdf.textSelection(layout, edit.selectionStart,
                                            edit.selectionEnd);
            if (boxes.length)
                box = boxes[0];
        }
        if (!box) {
            const caret = Pdf.textCaret(layout, edit.caret);
            box = { x: caret.x, y: caret.y, width: 1, height: caret.height };
        }
        const zoom = textView.zoom || 1;
        return { X: box.x * zoom, Y: box.y * zoom,
                 Width: Math.max(1, box.width * zoom),
                 Height: Math.max(1, box.height * zoom) };
    }

    /* Open the WYSIWYG editor for the selected inline math, the selected
     * words, or an insertion at the caret.  The palette stays available:
     * `PaperPalette.paletteInsert` sends its buttons here while the popover
     * is open, and the sheet's text editor remains the selection's owner. */
    static openInlineMathDialog(form) {
        if (!form.canEdit() || !form.file.document)
            return;
        if (!(form.session.edit && form.session.edit.text)) {
            form.Status.Text = "Edit a paragraph to put math inside it";
            return;
        }
        if (form.session.inlineMath)
            PaperFormat.closeInlineMath(form, false, false);
        const textView = form.session.edit.view;
        const edit = textView.edit;
        const current = edit.mathForEdit();
        const initial = current ||
                        (edit.hasSelection ? edit.selectedText : "");
        const editing = current !== "";
        if (!form.inlineMathHost)
            PaperFormat.buildInlineMath(form);
        const view = form.inlineMathView;
        const host = form.inlineMathHost;
        view.mathStyles = form.file.document.mathStyles;
        view.textStyles = form.file.document.textStyles;
        view.zoom = 1;
        view.definitionOf = (name) => form.definitionOf(name);
        if (view.setCompletion)
            view.setCompletion(Catalog.completionWords(form.engine.defined));
        view.data = { type: "math", source: initial };
        view.Load(view.data);
        view.Header.Visible = false;
        view.Output.Visible = false;
        view.ResultView.Visible = false;
        view.onCommit = () => PaperFormat.closeInlineMath(form, true, true);
        view.onBareEscape = () => PaperFormat.closeInlineMath(form, false, true);
        view.onChange = () => {};
        if (view.mode === "2d" && view.caretToEnd)
            view.caretToEnd();
        form.inlineMathTitle.Text = editing ? "Edit inline math" : "Inline math";
        form.inlineMathAccept.Text = editing ? "Apply" : "Insert";
        const session = { host: host, view: view, textView: textView,
                          accept: form.inlineMathAccept,
                          cancel: form.inlineMathCancel,
                          editing: editing };
        form.session.inlineMath = session;
        const rect = PaperFormat.inlineMathRect(textView);
        try {
            Popover.Show(host, textView.TextCanvas, {
                Position: "Bottom",
                Autohide: false,
                Rect: rect,
                Closed: () => {
                    if (form.session.inlineMath === session) {
                        form.session.inlineMath = null;
                        if (textView.SetFocusHere)
                            textView.SetFocusHere();
                    }
                }
            });
        } catch (error) {
            form.session.inlineMath = null;
            form.Status.Text = "Could not open the inline math editor: " +
                               Engine.message(error);
            return;
        }
        Timer.After(0, () => {
            if (form.session.inlineMath !== session)
                return;
            if (view.SetFocusHere)
                view.SetFocusHere();
            if (view.MathCanvas && view.MathCanvas.Redraw)
                view.MathCanvas.Redraw();
        });
        form.Status.Text = "Editing inline math · the palette acts on the " +
                           "formula · Enter applies, Esc cancels";
    }

    /* Close the inline-math popover: accept writes the formula into the
     * text, cancel leaves the paragraph as it was. */
    static closeInlineMath(form, accept, refocus) {
        const session = form.session.inlineMath;
        if (!session)
            return false;
        if (accept) {
            const source = String(session.view.sourceText
                                 ? session.view.sourceText()
                                 : session.view.Input.Text || "").trim();
            if (!source) {
                form.Status.Text = "Write a formula, or Cancel to leave it";
                return false;
            }
            if (!session.textView.applyMath(source)) {
                form.Status.Text = "Write a one-line formula";
                return false;
            }
            form.file.dirty = true;
            form.Status.Text = "Inline math: " + source;
        } else {
            form.updateStatus();
        }
        form.session.inlineMath = null;
        Popover.Close(session.host);
        if (refocus !== false && session.textView && session.textView.SetFocusHere)
            session.textView.SetFocusHere();
        return true;
    }

    static MnuFormatMath_Click(form) {
        PaperFormat.openInlineMathDialog(form);
    }

    /* Edit or remove the selected region's tag, the name its `#tag` links
     * use. */
    static openTagDialog(form, index) {
        if (!form.canEdit() || !form.file.document)
            return;
        const region = form.file.document.regions[index];
        if (!region)
            return;
        if (form.refuseLocked(region))
            return;
        if (!Document.geometryOf(region)) {
            form.Status.Text = "A page break has no region to tag; link to a page";
            return;
        }
        form.flushEdits();
        const current = Document.tagValue(region.tag);
        const used = Document.documentTags(form.file.document, index);
        TagForm.edit(current, used, (tag) => {
            if (tag)
                region.tag = tag;
            else
                delete region.tag;
            form.file.dirty = true;
            form.rebuild();
            form.pageSelection = index;
            form.updateSelectionInfo();
            form.renderPageView();
            form.commit(tag ? "Tag a region" : "Remove a region's tag");
            form.Status.Text = tag
                ? form.regionLabel(region) + " is tagged #" + tag
                : "The tag was removed";
        });
    }

    /* The format bar's swatch follows a colour chosen from the menu or a
     * dialog; setting it here is not another change. */
    static colorBar(form, kind, value) {
        form.syncingFormatBar = true;
        if (kind === "bg") {
            form.formatHighlight = Rich.color(value);
            form.FmtHighlight.Value = value;
        } else {
            form.formatColor = Rich.color(value);
            form.FmtColor.Value = value;
        }
        form.syncingFormatBar = false;
    }

    static colorAtSelection(form, kind) {
        const region = form.file.document &&
                       form.file.document.regions[form.pageSelection];
        if (!region || region.type !== "text")
            return "";
        const edit = new TextEdit(region.source || "", region.rich === true);
        edit.selectAll();
        return edit.activeColor(kind);
    }

    static MnuFormatColor_Click(form) {
        if (!form.canEdit() || !form.file.document)
            return;
        const current = form.session.edit && form.session.edit.text
                      ? form.session.edit.view.edit.activeColor("color")
                      : form.colorAtSelection("color");
        Dialog.Color("Text color", { Current: current }, (value) => {
            form.textColor("color", value);
        });
    }

    static MnuFormatHighlight_Click(form) {
        if (!form.canEdit() || !form.file.document)
            return;
        const current = form.session.edit && form.session.edit.text
                      ? form.session.edit.view.edit.activeColor("bg")
                      : form.colorAtSelection("bg");
        Dialog.Color("Highlight", { Current: current }, (value) => {
            form.textColor("bg", value);
        });
    }

    static MnuFormatNoColor_Click(form) { form.textColor("color", ""); }
    static MnuFormatNoHighlight_Click(form) { form.textColor("bg", ""); }
    static MnuFormatLink_Click(form) { form.openLinkDialog(); }
    static MnuFormatUnlink_Click(form) {
        if (form.session.edit && form.session.edit.text) {
            if (form.session.edit.view.applyLink(""))
                form.Status.Text = "Removed the link";
            else
                form.Status.Text = "Select the linked words";
            return;
        }
        form.Status.Text = "Edit a paragraph and select the linked words";
    }
    static MnuFormatTag_Click(form) {
        if (form.pageSelection >= 0)
            form.openTagDialog(form.pageSelection);
        else
            form.Status.Text = "Select a region to tag";
    }

    static MnuFormatText_Click(form) {
        if (!form.canEdit()) return;
        if (!form.file.document)
            return;
        form.flushEdits();
        TextStyleForm.edit(form.file.document, () => {
            if (form.history.isClean())
                return;
            form.file.dirty = true;
            form.rebuild();
            form.recalculate();
            form.renderPageView();
            form.commit("Text styles");
            form.Status.Text = "Text styles changed";
        });
    }

    static MnuFormatFrame_Click(form) {
        PaperContext.openRegionFrameDialog(form);
    }

    static MnuFormatPlot_Click(form) {
        const index = form.pageSelection;
        if (!form.file.document || index < 0 ||
            index >= form.file.document.regions.length ||
            form.file.document.regions[index].type !== "plot") {
            form.Status.Text = "Select a plot to format it";
            return;
        }
        form.openRegionSettings(index);
    }

    static refreshRegion(form, region) {
        for (let i = 0; i < form.views.count; i++) {
            const view = form.views.at(i);
            if (view.data !== region)
                continue;
            if (region.type === "plot" && view.Load) {
                view.Load(region);
                if (view.Redraw)
                    view.Redraw();
            } else if (view.Present) {
                view.Present(region);
            }
            return;
        }
    }

    static MnuFormatResult_Click(form) {
        const index = form.pageSelection;
        if (!form.file.document || index < 0 ||
            index >= form.file.document.regions.length ||
            form.file.document.regions[index].type !== "math") {
            form.Status.Text = "Select a math region to format its result";
            return;
        }
        const region = form.file.document.regions[index];
        if (form.refuseLocked(region))
            return;
        form.flushEdits();
        ResultFormatForm.edit(region,
            () => form.resultFormatChanged(region),
            () => form.commit("Result format"));
        form.Status.Text = "Result format for region " + (index + 1);
    }

    /* The dialog edits `region.format` itself; a change asks the pass for a
     * new spelling and the unit is asked unprefixed. */
    static resultFormatChanged(form, region) {
        if (!form.canEdit())
            return;
        region.cache = null;
        form.file.dirty = true;
        form.recalculate();
        form.refreshRegion(region);
        form.renderPageView();
        form.updatePalette();
        form.updateStatus();
    }

    /* Bring a page point near the top of the view; `y` is in page points. */
}
