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
            ["Paper", [
                ["Ctrl+N", "New paper"], ["Ctrl+O", "Open"], ["Ctrl+S", "Save"],
                ["Ctrl+Shift+S", "Save as"], ["Ctrl+E", "Export PDF"],
                ["Ctrl+P", "Print"], ["Ctrl+W", "Close the paper"], ["Ctrl+Q", "Quit"],
                ["Ctrl+F", "Find"], ["F3 / Ctrl+Shift+G", "Find next"], ["F9 / Ctrl+R", "Calculate now"],
                ["Ctrl+Plus / Ctrl+Minus / Ctrl+0", "Zoom in, out, actual size"],
                ["Ctrl+1 / 2 / 3", "Palette, pages, properties"],
                ["Ctrl+,", "Preferences"], ["F1 / Ctrl+?", "This list"]]],
            ["On the sheet", [
                ["Click", "Select a region, or put the crosshair on blank paper"],
                ["Type", "Start a math region at the crosshair"],
                ["\"", "Start a text region at the crosshair"],
                ["Double-click", "Edit a region where it is"],
                ["Right-click", "The region's menu: source, LaTeX, MathML, page, result"],
                ["Drag", "Move a region; a handle on an edge or corner resizes it"],
                ["Shift+drag", "Move without being drawn to margins and regions"],
                ["Shift+click", "Add a region to the selection"],
                ["C", "Crop the selected image"],
                ["Ctrl+G / Ctrl+Shift+U", "Group / ungroup the selection"],
                ["Ctrl+Shift+B", "Borders and shading of the selected region(s)"],
                ["Ctrl+Shift+C / Ctrl+Shift+V", "Copy / paste the region format"],
                ["Ctrl+Shift+T", "Tag the selected region"],
                ["Ctrl+Alt+L / C / R", "Align left edges / horizontal centers / right edges"],
                ["Ctrl+Alt+T / M / B", "Align top edges / vertical centers / bottom edges"],
                ["Ctrl+Alt+H / V", "Distribute horizontally / vertically"],
                ["Arrows / Shift+arrows", "Move the selection 1 / 10 points"],
                ["Ctrl+arrows / Ctrl+Shift+arrows", "Turn the selected 3D plot 5° / 15°"],
                ["Ctrl+drag", "Turn the 3D plot under the pointer (Ctrl+click: settings)"],
                ["Ctrl+Home", "The selected 3D plot back to its automatic view"],
                ["Delete", "Delete the selected region(s)"],
                ["Ctrl+C / Ctrl+X / Ctrl+V", "Copy, cut, paste a region"],
                ["Ctrl+D", "Duplicate the selected region"],
                ["Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y", "Undo, redo the sheet"],
                ["Escape", "Leave the editor, or clear the selection"],
                ["Ctrl+PageUp / Ctrl+PageDown", "Previous / next page"],
                ["Ctrl+M / Ctrl+T", "Insert math / text"],
                ["F2 or Ctrl+Shift+F", "Insert a function"],
                ["F4 or Ctrl+U", "Insert a unit"],
                ["+ / − / 0", "Zoom while nothing is edited"]]],
            ["In a formula", [
                [":", "Definition (:=)"], ["=", "Evaluate"],
                ["Ctrl+.", "Work out symbolically (→)"], ["/", "Fraction"],
                ["^", "Power"], ["\\", "Square root"], ["'", "Parentheses around the selection"],
                ["Space", "Grow the selection; on a lone word, turn it into text"],
                ["Insert", "Swap the caret to the other side"],
                ["Ctrl+G", "Greek letter of the Roman one before the caret"],
                ["Ctrl+Shift+P", "π"], ["Ctrl+Space", "Complete a name"],
                ["Shift+arrow / drag a handle", "Extend the selection"],
                ["Ctrl+drag / Ctrl+Shift+drag", "Move / copy the selected expression"],
                ["Backspace / Delete", "Remove the selection, or go to an operator"],
                [". or _", "Start a literal subscript in a name"],
                ["Hover a name", "Its value and the region that defines it"],
                ["Ctrl+click a name", "Go to its definition"],
                ["Ctrl+C / X / V", "Copy, cut, paste"],
                ["Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y", "Undo, redo"],
                ["Enter", "Done; crosshair on the next line"],
                ["Esc", "Done"]]],
            ["In text", [
                ["Ctrl+B / Ctrl+I", "Bold / italic"],
                ["Ctrl+Shift+D / Ctrl+Shift+X", "Underline / strikethrough"],
                ["Ctrl+Shift+Up / Ctrl+Shift+Down", "Superscript / subscript"],
                ["Ctrl+Shift+L / Ctrl+Shift+O", "Bullet / numbered list"],
                ["Ctrl+K / Ctrl+Shift+K", "Link the selection / remove its link"],
                ["Ctrl+Shift+M", "Inline math in the paragraph"],
                ["Ctrl+Shift+T", "Tag the selected region"],
                ["- and Space", "Start a bullet item"],
                ["1. and Space", "Start a numbered item"],
                ["Enter", "New paragraph; ends an empty item"],
                ["Ctrl+Enter", "Split the story into a new frame here"],
                ["Ctrl+← / Ctrl+→", "Word left / right"], ["Home / End", "Start / end of the line"],
                ["Ctrl+Home / Ctrl+End", "Start / end of the text"],
                ["Shift+move", "Select"], ["Double / triple click", "Select a word / paragraph"],
                ["Ctrl+A", "Select all"], ["Ctrl+C / X / V", "Copy, cut, paste"],
                ["Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y", "Undo, redo"],
                ["Ctrl+G", "Greek letter"],
                ["Esc", "Done"]]]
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
            grid.ColumnSpacing = 16;
            grid.RowSpacing = 2;
            for (let k = 0; k < sections[s][1].length; k++) {
                const key = new Label();
                key.Text = sections[s][1][k][0];
                key.HAlign = "Start";
                key.Style = "monospace";
                const what = new Label();
                what.Text = sections[s][1][k][1];
                what.HAlign = "Start";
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
