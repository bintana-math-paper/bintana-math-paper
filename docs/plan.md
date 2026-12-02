# Plan

The project is a Mathcad-like **calculation paper**, not a general CAS and not
an IDE.  The guiding rule is that the paper is a saved linear document; every
view (2D math, results, plots, solve answers, ODE curves, PDF) is recomputed
from it.

## Current state (December 2026)

The vertical slice is usable end to end:

- a `.mpaper` document of math, text, data, matrix, plot, solve and ODE regions;
- Qalculate evaluation with units, a real variable table, and definitions in
  dependency order;
- a first 2D cursor editor on the same source used by the renderer;
- numeric solve blocks with linear, nonlinear and weighted least-squares
  paths, guess/bounds, scalar definitions and a symbolic units fallback for one
  equation or a square system;
- explicit ODEs and ODE systems with RK4, adaptive Dormand-Prince, stop events
  with optional direction and drawn solution curves;
- save/open, duplicate, region/page clipboard, undo/redo and PDF export;
- a widget-free `lib/mathpaper` with a console test suite.

The application is still a vertical slice.  It is not a Mathcad replacement:
the editor is not fully WYSIWYG, the numeric breadth is modest and interop is
only beginning.

## Milestones

### M0 — document and evaluation (done)

- JSON format with an ordered region list and no saved results.
- Qalculate wrapper: units, functions, exact/approximate, safe mode.
- Definitions with dependency order and per-region errors.
- Plots, PDF and the example paper.

### M1 — 2D layout and slots (done)

- `MathAst` parse/source round trip.
- `MathLayout`: fractions, powers, roots, calls, matrices, sums, integrals,
  derivatives, limits, delimiters; STIX type; a body with slots.
- `MathLatex` for the Qalculate 5.12 display subset.
- 2D result rendering on 5.12.

### M2 — editor vertical slice (done)

- `MathCanvas`: click, caret, selection, templates, matrix cells, assignment
  names and function parameters.
- `MathEdit` pure tree mutations; source is always written back.
- Matrix rows/columns, parameter add/remove, move/copy drag with a ghost,
  local undo and sheet undo, clipboard, and a **Pick** subset for page copy.

### M3 — numerical solve (done, intentionally narrow)

- Square linear systems, Gaussian elimination.
- Overdetermined linear systems, normal equations and weights.
- Nonlinear systems, Newton/Gauss-Newton with a line search and multiple roots.
- Guess and bounds; scalar definitions; symbolic unit answers for one
  equation or a square system without guess, bounds or weights.
- Largest absolute residual for numeric roots.
- Standard errors, covariance, weighted-normal condition number and a 95%
  normal interval for linear and nonlinear least-squares fits; the nonlinear
  one is a local numerical Jacobian.
- Newton/Gauss-Newton iteration count and final residual for nonlinear roots.
- Units in square and overdetermined linear/nonlinear systems, declared or
  inferred; weights and covariance carry units.
- No constraints beyond bounds.

### M4 — ODEs (done, intentionally narrow)

- Explicit ODEs of order 1–6 (reduced internally), scalar or several
  variables, and index-1 DAEs.
- RK4, range, steps, final vector, solution curves and PDF curves.
- Adaptive Dormand-Prince when `tolerance` is set.
- One or more event expressions, optional direction, `stop` or `record`
  action; the earliest stop wins, records are listed and marked on the curve.
- Units in x and each state, with dimension checks and units in the result and
  plot legend.
- A stiff switch: fixed implicit Euler or adaptive implicit trapezoidal with
  Newton, units and events.

## Next increments, in order

### 1. Finish the editor's source-level editing

**Goal:** the 2D canvas is a credible primary editor for formulas it can parse.

- Function parameter add/remove is already present; complete its caret
  behavior and tests.
- Multi-region selection exists as the runtime **Pick** checkbox; it does not
  yet have a drag or keyboard selector.
- Local undo should restore the cursor/caret as well as the source.
- Make the Text fallback and 2D editor share the same modified/caret state
  more explicitly.
- Add keyboard copy/paste tests that go through the actual clipboard.

**Acceptance:** a user can write, select, move, copy and undo a multi-term
formula without switching to Text; the source round-trips through save/open.

### 2. Units and numeric breadth

**Goal:** the calculator handles the quantities a calculation paper actually
contains.

- Units in weighted and nonlinear solve systems are done for square and
  overdetermined blocks.
- Units in nonlinear/weighted solve systems.
- Linear algebra helpers (determinant, inverse, eigenvalues) if they cannot be
  expressed cleanly through Qalculate already.
- Index reduction and orders beyond six.

**Acceptance:** a solve block and an ODE can use `kg`, `m`, `s` and a result
with a unit; a regression test covers the dimensional mismatch error.  (The
ODE half is now done; the solve-system half is still open.)

### 3. Interop and test corpus

**Goal:** formulas and results move in and out without a lossy screenshot.

- LaTeX export of a solved paper, using Qalculate 5.12 where available.
- LaTeX import beyond the Qalculate display subset.
- A curated corpus of linear formulas with expected source, layout slots and
  reference PNGs; optional adapters for MathML/KaTeX/CROHME/im2latex.
- `.mcdx` import only if the document model can represent it honestly.
- A small golden-PDF suite.

**Acceptance:** a documented corpus runs in `./tests/run.sh` and a formula can
round-trip through LaTeX without changing its evaluation.

### 4. Document polish

**Goal:** the paper feels like a paper.

- Rich text and headings in text regions.
- Better page flow, headers/footers, margins and print styles.
- More plot controls: axis units; multiple curves, labels and zoom/pan are
  done.
- Data tables with statistics, column choice, scatter/fit and a histogram are
  done; richer statistics remain.
- A matrix region with determinant, inverse, symmetric eigenvalues, trace,
  rank, transpose and solve is done; decompositions and non-symmetric
  eigenvalues remain.
- Save/open recent files and a document template.

**Acceptance:** a short engineering calculation exports a clean multi-page PDF
without hand-editing JSON or the source.

## Testing strategy

Three layers:

1. **Pure library tests** in `tests/tests/MathPaperTest.js` for the document,
   Engine, AST/LaTeX, layout, edit operations, solve and ODE.
2. **Visual library tests** through `Drawing.Save` and a real PDF; no window,
   no interactive timing.
3. **Application checks** with `bintana check`; manual UI work on an isolated
   `Xvfb` with a real window manager, using `Dump()`, `Bounds()` and a probe
   capture before looking at a screenshot.

Every new behavior needs the effect, not a flag: a solver test asserts the
value and the error path; an editor test asserts the resulting linear source;
a PDF test reads the file back where the build has poppler.

## Risks

- **Units semantics.** Qalculate is the evaluator, but a custom numeric solver
  must not silently drop units.  Refuse is better than a plausible wrong
  answer; a dimensional check is a prerequisite, not a polish item.
- **Two parsers.** `MathAst` (source) and `MathLatex` (display) overlap.  The
  source remains authoritative; never let the 2D view become the only copy.
- **Qalculate versions.** 5.9 and 5.12 are both supported today, but 5.12
  changes LaTeX results.  A feature must state its floor and test both when it
  touches the boundary.
- **Fixed metrics.** STIX is assumed by the fixed table; a missing font or a
  different DPI changes appearance.  Keep the Painter path exercised.
- **Local nonlinear roots.** Seeds and bounds are deterministic; they can miss
  a root.  Report that, do not call it a complete solve.
- **Editor scope.** A 2D editor grows without bound.  Keep the linear source,
  the Text mode and the source round trip working after every increment.

## Definition of done for a feature

- The source format either does not change or has a migration/parse path.
- The document, clone/page clipboard, application region and PDF all agree.
- Pure tests cover the value and the error; a UI path is checked manually if it
  cannot be tested without a window.
- `./tests/run.sh` and `bintana check .` pass; the README and the relevant
  `docs/` page say what changed and what remains impossible.
- The commit is local; the repository owner pushes.
