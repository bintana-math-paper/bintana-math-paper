/*
 * PaperFormat -- the format bar and the Format menu: text styles and
 * alignment, bold/italic/underline/strike, super- and subscript, colour,
 * highlight, links, tags, plot settings and result format.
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
    static FmtAlignLeft_Click(form) { form.alignFromBar("left"); }
    static FmtAlignCenter_Click(form) { form.alignFromBar("center"); }
    static FmtAlignRight_Click(form) { form.alignFromBar("right"); }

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

    static FmtResult_Select(form) {
        if (form.syncingFormatBar || !form.file.document)
            return;
        const index = form.pageSelection;
        const region = form.file.document.regions[index];
        if (!region || region.type !== "math")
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
                form.file.document.regions[index].type === "math")
                region = form.file.document.regions[index];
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

    /* Put linear math inside the prose being edited: the selection becomes
     * `$…$` (or its source, when it already was one), and with no selection
     * the formula is inserted at the caret. */
    static openInlineMathDialog(form) {
        if (!form.canEdit() || !form.file.document)
            return;
        if (!(form.session.edit && form.session.edit.text)) {
            form.Status.Text = "Edit a paragraph to put math inside it";
            return;
        }
        const view = form.session.edit.view;
        const edit = view.edit;
        const current = edit.mathAtSelection();
        const initial = current ||
                        (edit.hasSelection ? edit.selectedText : "");
        AskText.Prompt("Formula inside the text", (source) => {
            if (!view.applyMath(source)) {
                form.Status.Text = "Write a one-line formula";
                return;
            }
            view.SetFocusHere();
            form.file.dirty = true;
            form.Status.Text = "Inline math: " + source;
        }, { Title: "Inline math", Initial: initial });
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
