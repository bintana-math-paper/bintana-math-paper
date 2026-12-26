/*
 * Help > Keyboard shortcuts: every key the sheet, the formula editor and the
 * text editor answer, by where it works.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 */
"use strict";

export class ShortcutsForm extends Form {

    static get sections() {
        return [
            [Locale.Text("Paper"), [
                ["Ctrl+N", Locale.Text("New paper")], ["Ctrl+O", Locale.Text("Open")], ["Ctrl+S", Locale.Text("Save")],
                ["Ctrl+Shift+S", Locale.Text("Save as")], ["Ctrl+E", Locale.Text("Export PDF")],
                ["Ctrl+P", Locale.Text("Print")], ["Ctrl+W", Locale.Text("Close the paper")], ["Ctrl+Q", Locale.Text("Quit")],
                ["Ctrl+F", Locale.Text("Find")], ["F3 / Ctrl+Shift+G", Locale.Text("Find next")], ["F9 / Ctrl+R", Locale.Text("Calculate now")],
                ["Ctrl+Plus / Ctrl+Minus / Ctrl+0", Locale.Text("Zoom in, out, actual size")],
                ["Ctrl+1 / 2 / 3", Locale.Text("Palette, pages, properties")],
                ["Ctrl+4", Locale.Text("Watch")],
                ["Ctrl+,", Locale.Text("Preferences")], ["F1 / Ctrl+?", Locale.Text("This list")]]],
            [Locale.Text("On the sheet"), [
                ["Click", Locale.Text("Select a region, or put the crosshair on blank paper")],
                ["Type", Locale.Text("Start a math region at the crosshair")],
                ["\"", Locale.Text("Start a text region at the crosshair")],
                ["Double-click", Locale.Text("Edit a region where it is")],
                ["Right-click", Locale.Text("The region's menu: source, LaTeX, MathML, page, result")],
                ["Drag", Locale.Text("Move a region; a handle on an edge or corner resizes it")],
                ["Ctrl+drag", Locale.Text("Move or resize without being drawn to margins and regions")],
                ["Shift+drag", Locale.Text("Move along one axis; resize an image or a plot freely")],
                ["Shift+click", Locale.Text("Add a region to the selection")],
                ["C", Locale.Text("Crop the selected image")],
                ["Ctrl+G / Ctrl+Shift+U", Locale.Text("Group / ungroup the selection")],
                ["Ctrl+Shift+B", Locale.Text("Borders and shading of the selected region(s)")],
                ["Ctrl+Shift+C / Ctrl+Shift+V", Locale.Text("Copy / paste the region format")],
                ["Ctrl+Shift+T", Locale.Text("Tag the selected region")],
                ["Ctrl+Alt+L / C / R", Locale.Text("Align left edges / horizontal centers / right edges")],
                ["Ctrl+Alt+T / M / B", Locale.Text("Align top edges / vertical centers / bottom edges")],
                ["Ctrl+Alt+H / V", Locale.Text("Distribute horizontally / vertically")],
                ["Arrows / Shift+arrows", Locale.Text("Move the selection 1 / 10 points")],
                ["Ctrl+arrows / Ctrl+Shift+arrows", Locale.Text("Turn the selected 3D plot 5° / 15°")],
                ["Ctrl+drag", Locale.Text("Turn the 3D plot under the pointer (Ctrl+click: settings)")],
                ["Ctrl+Home", Locale.Text("The selected 3D plot back to its automatic view")],
                ["Delete", Locale.Text("Delete the selected region(s)")],
                ["Ctrl+C / Ctrl+X / Ctrl+V", Locale.Text("Copy, cut, paste a region")],
                ["Ctrl+D", Locale.Text("Duplicate the selected region")],
                ["Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y", Locale.Text("Undo, redo the sheet")],
                ["Escape", Locale.Text("Leave the editor, or clear the selection")],
                ["Ctrl+PageUp / Ctrl+PageDown", Locale.Text("Previous / next page")],
                ["Ctrl+M / Ctrl+T", Locale.Text("Insert math / text")],
                ["F2 or Ctrl+Shift+F", Locale.Text("Insert a function")],
                ["F4 or Ctrl+U", Locale.Text("Insert a unit")],
                ["+ / − / 0", Locale.Text("Zoom while nothing is edited")]]],
            [Locale.Text("In a formula"), [
                [":", Locale.Text("Definition (:=)")], ["=", Locale.Text("Evaluate")],
                ["Ctrl+.", Locale.Text("Work out symbolically (→)")], ["/", Locale.Text("Fraction")],
                ["^", Locale.Text("Power")], ["\\", Locale.Text("Square root")], ["'", Locale.Text("Parentheses around the selection")],
                ["Space", Locale.Text("Grow the selection; on a lone word, turn it into text")],
                ["Insert", Locale.Text("Swap the caret to the other side")],
                ["Ctrl+G", Locale.Text("Greek letter of the Roman one before the caret")],
                ["Ctrl+Shift+P", Locale.Text("π")], ["Ctrl+Space", Locale.Text("Complete a name")],
                ["Shift+arrow / drag a handle", Locale.Text("Extend the selection")],
                ["Ctrl+drag / Ctrl+Shift+drag", Locale.Text("Move / copy the selected expression")],
                ["Backspace / Delete", Locale.Text("Remove the selection, or go to an operator")],
                [". or _", Locale.Text("Start a literal subscript in a name")],
                ["[ … ]", Locale.Text("An element, v[i]; ] closes it")],
                ["..", Locale.Text("A range, 1..5; a comma before it gives the step")],
                ["Home / End", Locale.Text("The formula's first / last place")],
                ["Hover a name", Locale.Text("Its value and the region that defines it")],
                ["Ctrl+click a name", Locale.Text("Go to its definition")],
                ["Ctrl+C / X / V", Locale.Text("Copy, cut, paste")],
                ["Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y", Locale.Text("Undo, redo")],
                ["Enter", Locale.Text("Done; crosshair on the next line")],
                ["Esc", Locale.Text("Done")]]],
            [Locale.Text("In text"), [
                ["Ctrl+B / Ctrl+I", Locale.Text("Bold / italic")],
                ["Ctrl+Shift+D / Ctrl+Shift+X", Locale.Text("Underline / strikethrough")],
                ["Ctrl+Shift+Up / Ctrl+Shift+Down", Locale.Text("Superscript / subscript")],
                ["Ctrl+Shift+L / Ctrl+Shift+O", Locale.Text("Bullet / numbered list")],
                ["Ctrl+K / Ctrl+Shift+K", Locale.Text("Link the selection / remove its link")],
                ["Ctrl+Shift+M", Locale.Text("Inline math in the paragraph")],
                ["Ctrl+Shift+T", Locale.Text("Tag the selected region")],
                ["- and Space", Locale.Text("Start a bullet item")],
                ["1. and Space", Locale.Text("Start a numbered item")],
                ["Enter", Locale.Text("New paragraph; ends an empty item")],
                ["Ctrl+Enter", Locale.Text("Split the story into a new frame here")],
                ["Ctrl+← / Ctrl+→", Locale.Text("Word left / right")], ["Home / End", Locale.Text("Start / end of the line")],
                ["Ctrl+Home / Ctrl+End", Locale.Text("Start / end of the text")],
                ["Shift+move", Locale.Text("Select")], ["Double / triple click", Locale.Text("Select a word / paragraph")],
                ["Ctrl+A", Locale.Text("Select all")], ["Ctrl+C / X / V", Locale.Text("Copy, cut, paste")],
                ["Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y", Locale.Text("Undo, redo")],
                ["Ctrl+G", Locale.Text("Greek letter")],
                ["Esc", Locale.Text("Done")]]]
        ];
    }

    static show() {
        const dlg = new ShortcutsForm();
        const sections = ShortcutsForm.sections;
        for (let s = 0; s < sections.length; s++) {
            const heading = new Label();
            heading.Text = sections[s][0];
            heading.Style = "heading";
            heading.HAlign = "Start";
            dlg.Body.Add(heading);
            const grid = new Grid();
            grid.Columns = 2;
            grid.ColumnSpacing = 24;
            grid.RowSpacing = 4;
            grid.HExpand = true;
            for (let k = 0; k < sections[s][1].length; k++) {
                const key = new Label();
                key.Text = sections[s][1][k][0];
                key.HAlign = "Start";
                key.Style = "monospace";
                const what = new Label();
                what.Text = sections[s][1][k][1];
                what.Wrap = true;
                what.HAlign = "Fill";
                what.HExpand = true;
                grid.Add(key);
                grid.Add(what);
            }
            dlg.Body.Add(grid);
        }
        dlg.Show();
        return dlg;
    }

    BtnClose_Click() { this.Close(); }
}
