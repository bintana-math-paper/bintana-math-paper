# Changelog

## Unreleased

- The window opens on a **welcome page** with New, Open, the recent papers and
  the example, instead of a paper nobody asked for.  Close paper returns to
  it, and the commands that need a paper are greyed while nothing is open.
- The **Pages** thumbnails have a hairline edge, and the page a thumbnail
  opens is the one marked: a scroll that landed exactly on a fractional page
  top used to leave the mark (and the status) on the page before.
- A **3D surface** is no longer cut at a removable singularity: `sin(x)/x` on
  `x = 0` is filled from the limit of its two sides, while a pole or a jump
  stays a hole.
- The **sidebar divider** can be dragged again (the sheet's view width had
  left the split nothing to give), its width is remembered, and it survives
  hiding and showing the sidebar.
- The **Math palette's buttons wrap** with the sidebar: a `Flow` whose width
  follows it, and the tab keeps one scroll instead of one per group.
- The **Properties tab is gone**: the detailed result format is a dialog
  (Format > Result format), and plots keep their settings dialog.
- The **Paper tab is gone** too; the sidebar is Math and Pages.  The status
  names the selection's type, page, size and position, and a name the paper
  defines twice is a **warning** in View > Problems, as Mathcad flags a
  redefinition.
- **Hovering a name** in a formula shows its value and region, and a
  **Ctrl+click** goes to the definition; the **palette has a filter**, and
  clicking the status when it counts a problem opens **Problems**.
- The **plot settings** carry the same canvas as a **live preview**: an
  expression or a range takes effect as it is typed, and Cancel puts the
  region back.

## 0.1 — 2026-12-08

The first usable slice of the calculation paper.

- A vertical paper of prose, live math with units, data, matrices, tables,
  images, plots, 3D plots, solve blocks and ODEs, saved as linear JSON
  (`.mpaper`) and recomputed from the source.
- Qalculate evaluation with units and conversions; definitions in dependency
  order; numeric solve blocks with guesses, bounds, weights and constraints;
  RK4, Dormand–Prince and implicit Euler ODEs; `dsolve` in closed form.
- A 2D formula editor with an editable linear source, a PDF that follows the
  sheet's coordinates, LaTeX and MathML export, and the headless `--pdf` and
  `--check` runs.
- The window: menus, palette, sidebar, undo, autosave and recovery, find and
  replace, drag and drop, multi-selection with align and distribute, page
  navigation, and a problems panel.
- The console test suite, the golden PDF and the window scripts that
  `tests/run.sh` runs.
