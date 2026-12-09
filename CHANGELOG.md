# Changelog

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
