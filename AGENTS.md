# AGENTS.md

This repository is **Bintana Math Papper**, a calculation-paper application
written as a Bintana project.  It is not the runtime.  The runtime lives in the
sibling `../bintana` checkout and is only a dependency; changes to the app and
its `lib/mathpaper` library belong here.

Read, in this order, before changing anything:

1. [`README.md`](README.md) — what the application is and how it is used.
2. [`docs/architecture.md`](docs/architecture.md) — the module map and the
   contracts between them.
3. [`docs/plan.md`](docs/plan.md) — what is done and what is deliberately not.

## Repository map

| path | what it is |
|---|---|
| `PaperForm.form`, `PaperForm.js` | the window: toolbar, title, scrollers and undo |
| `app.css` | the application's own stylesheet over the theme: the read-only bar's tint |
| `MathRegion.form`, `MathRegion.js` | one math source, its 2D editor and result |
| `MathField.js` | the 2D editor as a dialog's formula field, and `MathTools`, one bar of tools for several (the plot dialogs) |
| `TextRegion.form`, `TextRegion.js` | prose, edited on its own drawing of the page |
| `TableRegion.form`, `TableRegion.js`, `TableForm` | a table, edited on the sheet like a spreadsheet (`lib/mathpaper/TableEdit.js`), and its settings: a name makes it part of the paper |
| `ImportForm.form`, `ImportForm.js` | File > Import a table…, a dropped CSV/TSV/xlsx and pasted cells: a range of the raw cells into a table or a matrix |
| `InsertFunctionForm`, `InsertUnitForm` | Insert > Function and Unit, over `lib/mathpaper/Catalog.js`; Insert > Unit keeps the person's own units (`UnitForm`) |
| `PreferencesForm`, `ShortcutsForm` | Edit > Preferences (kept in `Settings`) and Help > Keyboard shortcuts |
| `PaperWatch.js` | the sidebar Watch tab: expressions in `Settings` (never the `.mpaper`), autocompleted or from the selected formula, evaluated with every pass and shown with errors and stale values |
| `PaperControls.js`, `ControlForm.form`, `ControlForm.js`, `ControlRegion.form`, `ControlRegion.js` | sheet controls (`Insert > Control…`): slider/stepper/check linked to a scalar definition, with range/step settings and pointer gestures |
| `lib/mathpaper/SheetControl.js` | pure control logic in the library: scalar target lookup, rewriting a definition's source, pointer geometry and PDF drawing |
| `PlotRegion.form`, `PlotRegion.js` | a formula plot |
| `PlaneTask.js` | a `Task` that traces a plane plot (`Plane.work`) off the window's thread |
| `EvalTask.js` | a `Task` that evaluates the paper (`Engine.workPass`) off the window's thread |
| `SceneTask.js` | a `Task` that builds a 3D plot's scene (`Scene3D`) off the window's thread |
| `StepsTask.js` | a `Task` that computes a step chain in the worker, with the engine's timeout |
| `Plot3DForm`, `Plot3DRegion` | a 3D plot's settings (with a preview that turns) and its region view; the geometry is `lib/mathpaper/Scene3D.js`, the drawing `Plot3D.js` |
| `SolveRegion.form`, `SolveRegion.js` | numeric solve block |
| `OdeRegion.form`, `OdeRegion.js` | initial-value ODE / ODE system |
| `StepsForm.form`, `StepsForm.js`, `FactsForm.form`, `FactsForm.js` | Show steps and What is this?, over the optional `giacflow` library |
| `lib/mathpaper/` | the document, evaluator, 2D typesetter, plot and PDF, **no widgets**; `Symbolic.js` asks the optional `giacflow` for the calculus; `UnitCatalog.js` is every unit, a line each, to extend |
| `../bintana-giac-flow/` | the `giacflow` library: giac-flow (FlowCE's step engine on Giac, GPL-3) as `giac-flow-server`, a process apart: one per pass or per step chain (`GiacFlow.Begin`/`End`, over the runtime's `Exec.Open`); a sibling checkout |
| `../giac-flow/` | the step engine itself (a C API over Giac) and the step corpus with its checkers; a sibling checkout, and a submodule of `../bintana-giac-flow` |
| `templates/` | starting points for **File > Templates**: a blank paper, units and conversions, a solve block, an ODE, data and a plot |
| `examples/` | papers to open: `3d-plots.mpaper`, intersection exercises with their statements, figures and solution sketches, and level curves; `parametric-surfaces.mpaper`, exercises on surfaces given as X = F(u, v), curves and bodies; `plane.mpaper`, plane curves, regions and fields; `odes.mpaper`, differential equations in closed form; `physics-sampler.mpaper`, seven classic physics problems with drawings and live graphs; `guide-examples.mpaper`, the guide's worked examples as exercises; `inline-math.mpaper`, math between dollars inside formatted prose; `worked-tour.mpaper`, a tour of the worked operations (`Worked.js`) by topic; `ranges.mpaper`, ranges, indices, a recurrence (Euler by hand) and its plot of columns; `robot-arm.mpaper`, a magazine-style tutorial on a robot arm's inverse kinematics with live figures; `data-and-fits.mpaper`, data in tables (one read from `coffee-cooling.csv` beside it), fits with errors and bands, error bars, histograms and box plots; `thermal-radiation.mpaper`, Planck's blackbody spectrum developed on log-log axes; `loan-cost.mpaper`, one loan's payments, interest shares, term and rate comparisons, with a doughnut and two bar charts |
| `tests/` | a `main` Bintana project; the library test suite |
| `docs/` | architecture, plan and this repository's agent notes |

The application project is `project.btp`; it uses `mathpaper`, the runtime's
`dialog` (`Confirm`, `AboutBox`) and the optional `giacflow` library (named
`giacflow?` in `uses`, so a checkout without it still starts).  The
library project is `lib/mathpaper/project.btp`.  A library names its
dependencies in `uses`; this one names `giacflow?`.  The paper has no
calculator library: its numbers are `Numeric`'s, its calculus GiAC's.  The `giacflow` library is the
sibling `../bintana-giac-flow`: its interface is enough for the application to
start, and its program, `giac-flow-server`, gives the step actions
(`GiacFlow.Available` false without it).  A `Task` is handed the program's
path (`GiacFlow.Server`, then `GiacFlow.Use` in the worker).

## Commands

```sh
# Run the suite (checks the app and tests projects, then the library tests)
./tests/run.sh

# Every menu item names its handler, without a window
./tests/menus.sh

# Run against another runtime
BINTANA=/path/to/bintana ./tests/run.sh

# Leave out the window scripts that click at fixed coordinates, as CI does
MATH_PIXEL_SCRIPTS=skip ./tests/run.sh

# The parity corpus (part of run.sh): the engine reproduces the answers frozen
# in tests/parity/engine.json, case by case (tests/parity/qalculate.json is
# Qalculate 5.9.0's, frozen when it still answered, kept to compare with)
./tests/parity.sh

# Whether answers are right: judged against references no engine wrote (mpmath,
# unit definitions, SymPy); --against compares two engines, and `giac` puts the
# cases GiAC can take to it (python3 with mpmath and sympy)
python3 tests/parity/judge.py tests/parity/engine.json --show wrong
./tests/parity.sh run /tmp/answers.json
python3 tests/parity/judge.py /tmp/answers.json --against tests/parity/qalculate.json
BINTANA_LIB_PATH="$PWD/lib:$PWD/../bintana-giac-flow/build/lib" \
    ../bintana/build/bintana tests/parity giac "$PWD" /tmp/giac.json
python3 tests/parity/cases.py   # rewrites cases.json from its references (complex,
                                # statistics and numerical methods too)

# The library's costs with no display (not part of run.sh): compiled closures,
# a paper's pass and Scene3D builds, Plot3D over a silent painter, the PDF, and
# each solve and ODE path
./tests/perf.sh
BINTANA=/usr/bin/bintana ./tests/perf.sh

# A project check with no window
BINTANA_LIB_PATH="$PWD/lib:$PWD/../bintana-giac-flow/build/lib" \
    ../bintana/build/bintana check .

# The application, from a sibling runtime checkout
BINTANA_LIB_PATH="$PWD/lib:$PWD/../bintana-giac-flow/build/lib" \
    ../bintana/build/bintana-gui .

# Window and per-region PNGs through Widget.Capture(), on a private Xvfb
./tests/capture.sh paper.mpaper /tmp/capture

# MathML HTML, and a Firefox rendering beside it when Firefox is installed
./tests/mathml.sh paper.mpaper /tmp/formulas.html

# The formula corpus: MathLayout and MathML in one sheet, plus a Firefox render
./tests/audit.sh /tmp/math-audit

# The sheet, captured through Widget.Capture(); --inline=N also opens the
# in-place math editor on region N
./tests/page.sh tests/mathml.mpaper /tmp/page --inline=1

# The Chapter 2 typing flow, with xdotool; the saved document is the assertion
./tests/typing.sh

# The Chapter 4 editing rules (Space, Insert, unary minus, operator replacement,
# Ctrl+G and Ctrl+Shift+P)
./tests/editing.sh

# A conversion with no unit: the error it reports, and Backspace on the empty
# target taking the `to` away
./tests/conversion.sh

# In-process UI integration tests: the real window's widgets, menus and
# dialogs driven from tests/ui/Driver.js (document properties, result format,
# text styles, commands, examples, table of contents, unsaved changes,
# equation styles, facts, grouping, tags, palette, undo, untitled recovery,
# snapping, xlsx import, 3D plots, every pass in the worker); MATH_UI_ONLY=document
# runs one phase
./tests/ui.sh

# Text typed where it prints: a dead-key accent, a bold word, a list
./tests/textedit.sh

# The five intersection exercises as 3D plot regions, on the sheet
./tests/page.sh tests/plot3d.mpaper /tmp/plot3d

# Which declared icons this desktop has
BINTANA=../bintana/build/bintana-gui ./../bintana/tests/icons.sh "$PWD"

# The giacflow library (sibling repo): interface, the server and its tests
(cd ../bintana-giac-flow && LIB_ONLY=1 ./build.sh)          # interface only
(cd ../bintana-giac-flow && ./build.sh && ./tests/run.sh)   # the step engine

```

`MathLayout.glyphOutline` asks the runtime for a glyph's outline with
`Text.Glyph` — the font's own shape by name, at a size in canvas pixels — and
fills it with `Painter`. There is no build step and no plugin to carry: the
radical, fence and display-operator variants are the font's real glyphs.

The app opens on the sheet; `--no-sidebar` hides the sidebar.
`tests/clipboard.sh` uses it, so its click coordinates are on the sheet.  `--inline=N` opens the
in-place math editor on region N.  `--capture=<dir>` and `--mathml=<file>`
are the app's debug flags: the first saves `window.png` through
`Form.Control(name).Capture()`, the second writes the MathML HTML, and both
close.  No screen capture, crop or window manager; use `tests/capture.sh` and
`tests/mathml.sh` rather than `import`/`xdotool` for a region or a formula.

Do not run a graphical command on the person's display.  The suite defaults to
a virtual display.  Use `tests/try.sh` in the runtime checkout or an explicit
`xvfb-run` when a window must be inspected.

## Ground rules

- **The linear source is the document.**  The `.mpaper` JSON stores a math
  region's `source`, never its evaluated result.  Results, `latex`, `samples`
  and `series` are runtime fields and disappear on reload; a recalculation may
  reuse a cached result, but the cache is never saved.
- **Everything a region can do has one path.**  A new region type is not done
  until it appears in `Document.parse`, `Document.regionData` (the one
  persisted shape `toData`, `cloneRegion` and the cache key read),
  `regionPayload`/`pagePayload` validation, `PaperForm.rebuild`,
  `PaperForm.recalculate`, `Pdf`, `Latex` and the tests that round-trip it.
- **Definitions are evaluated before expressions.**  `Engine` collects
  `:=` definitions, orders them by named dependencies, reports cycles, then
  evaluates solve blocks, ODE regions and expressions.  Do not turn this back
  into a simple top-to-bottom pass.
- **The library has no widgets.**  `lib/mathpaper` must keep working in a
  `main` project, where there is no `Widget` and no display.  A widget-specific
  decision belongs in a `.form`/component under the application root.
- **The 2D editor edits the same tree the renderer survives.**  A new notation
  belongs in `MathAst` (parse/source) and `MathLayout` (box/slot) together;
  editing operations belong in `MathEdit`, not in `MathRegion`.
- **Pattern matching goes through `Regex`.**  Use
  `new Regex(/.../).IsMatch(text)` (or `.Replace`, `.Split`, `.Match`) rather
  than a bare `/.../.test(text)` or a `String` regex method.  The application
  has no pattern matching today; the first one follows this rule.
- **A lookup with an outside key uses `Dictionary`.**  `Dictionary.Has` and
  `Dictionary.Get` for a name from a source, a file or a field; `bag[key]`
  answers `toString` and `constructor` for keys nobody put there.
- **No local machine paths in public prose.**  README and docs describe
  sibling checkouts as `../bintana`, `../bintana-giac-flow`, or installed
  locations, never a particular home directory.
- **Documentation changes with the feature.**  A new solver, region, field,
  user-visible shortcut or limitation updates `README.md`, the relevant
  `docs/` page, and the tests that pin it.  A stale count or a claim not in the
  code is a bug in the documentation.

## Evaluation contracts

- Each pass starts from the paper alone: definitions, compiled functions and
  caches are the pass's (`Engine.paperValue`, `Compiled.functions`); no
  table outlives a paper.
- The pass runs in a worker and the window stays alive; while it runs the
  window's plots wait for its definitions (`Engine.passing`).  A 3D plot's scene is built in the window after
  the answer, one per turn of the main loop (`Engine.sceneWork`,
  `PaperForm.nextScene`), and a new pass cancels those not built yet.  An
  answer whose inputs changed meanwhile is dropped for another pass.
- `Engine.definition` recognises a name or a function signature; function
  parameters are local names and are excluded from dependency edges.  A name
  may start with a Greek letter.
- An `=` region is `Numeric`'s when it can read it (`Engine.numericAnswer`):
  every shown digit right, a decimal (no exact form), SI's coherent units
  without a prefix unless `to` asks.  Its calculus is GiAC's (`Symbolic`,
  over the `giacflow` library's server), and no answer is shown unless
  `SymbolicCheck` agrees with it numerically.  Complex values are
  `Numeric`'s (principal branches, Mathcad's 10^-10 threshold).  What
  neither answers is the region's error, saying why (`Engine.unanswered`:
  a function the paper does not know, or GiAC's reason).
  A unit in a definite integral's or a limit's limits is a change of
  variable x = s U (`Symbolic.unitLimits`); limits of two dimensions or
  on a temperature scale are the region's error.  The special functions --
  gamma, beta, erf, erfc, lambertw (complex below −1/e), zeta, besselj,
  bessely, digamma, Si, Ci, Ei, li, airy -- are `Special`'s, on `Numeric`'s
  intervals with a bound on what each leaves out, and in doubles for the
  closures (`Special.viaIntervals`); the
  vector calculus is GiAC's, component by component
  (`Symbolic.vectorAnswer`), every variable of grad's list left free.
- A single letter the paper does not define is a name, not a non-SI unit or
  a constant (`Engine.symbolSource`), unless the source writes it as a
  unit; a division by zero and a sum of different dimensions are errors
  (`Engine.numericErrors`).
- Solve blocks are numeric by default.  Linear square systems use Gaussian
  elimination; overdetermined systems use normal equations (weighted when
  `weights` is present).  Nonlinear systems use Newton/Gauss-Newton with
  deterministic seeds, optional `guess`, optional `bounds`, and all distinct
  roots; a seed outside an equation's real domain is given up, not the
  block, and a root is polished past the 1e-7 test.  Their residuals (with
  units too), an ODE's slopes and events and a DAE's lines and events are
  compiled once per pass (`Numeric.compile`,
  `Engine.compiled`), with the paper's names read when compiled from
  `Engine.paperValue` (Numeric's value of a definition); an
  expression that does not compile is evaluated with its values put in by
  `Engine.calculator` (Numeric's).  A fit stops on
  a step 1e-12 relative to its values, and its Jacobian is a four-point
  difference.  A unit block uses the unit-aware least-squares path (square or
  overdetermined); a missing unit is declared as `x [kg]` or inferred when it
  is the sole unknown unit in an equation, and weights may carry units.  A numeric result carries `max residual`, the largest absolute
  equation residual over its roots; a linear or nonlinear least-squares fit
  with spare equations also carries standard errors, covariance and the
  weighted-normal condition number and a 95% normal interval from 1.96·SE
  (the nonlinear one from a numerical Jacobian).  A nonlinear root also reports
  its iteration count and final residual.  A single equation/one variable may
  be solved symbolically for units: GiAC's roots, checked, the units constant
  factors (`Engine.solveSymbolic`), and a square system with units the
  same way (`Symbolic.system`); a variable whose unit is not declared takes
  its unit from GiAC's root (`Engine.solvedQuantity`).
- ODEs are explicit first-order equations or systems, integrated with RK4, or
  with adaptive Dormand-Prince 5(4) when `tolerance` is set.  State names are
  `y` for one equation and `y1..yn` for a system; initial values are comma
  separated.  The optional `event` field is one expression per line (or
  semicolon), with optional direction and `stop`/`record` action; the earliest
  stop crossing ends the run, curve and PDF while records are listed below the
  result and marked on the curve.  `stiff` selects implicit Euler with Newton; it uses `steps` and
  refuses a tolerance.  `x0`/`x1` and each `y0` may carry units; an implicit
  right-hand side is read per x unit, an explicit one in state/x also works,
  and time states are kept in seconds.
- `dsolve` is GiAC's `desolve` first (`Symbolic.dsolve`), checked in the
  equation and at its initial values (`Symbolic.solves`); what GiAC does not
  answer as one checked function in a form as good is `OdeSolve`'s, written
  out by GiAC (`OdeSolve.shown`).
- A definition's answer is the paper's (`Engine.ownDefinition`: Numeric's
  value of a name, a function's source, `Y(x) := dsolve(…)` worked out to
  its solution); a definition Numeric cannot evaluate (`p := x^2 + 1`) is
  its formula, and a region that uses it says what it cannot do.  An `=`
  formula in names with no value is GiAC's (`Symbolic.formula`).
- `OdeSolve` solves, its algebra GiAC's (`OdeSolve.q`, translated from
  the solver's own dialect by `OdeSolve.giac`): linear with constant
  coefficients at any order, first order linear, Bernoulli, exact (μ(x),
  μ(y)), homogeneous, linear systems with constant coefficients; `diffeq`
  and `orthogonal` take a family of curves.  Every explicit answer is
  substituted back and refused when it fails.
- An error belongs to its region; one bad region must not stop the others.
- The step engine is optional and unitless.  `StepSource` writes the paper's
  calculus in GiAC's orders and names and back; `StepsTask` runs the chain in
  a worker (the chain and its checks share one giac-flow server,
  `GiacFlow.Begin`/`End`, ended past a call's time or by the task's Stop, so
  the window stays alive);
  `GiacFlow.Verify` in the sibling library checks the chain before the dialog
  shows it (start, end, claim, and each line's numeric difference);
  `StepSource.agrees` checks the engine's answer against the paper's own
  result at sample points (`Numeric.approximate`, in SI), since a consistent chain may answer
  another problem a translation slip sent it; `StepSource.warnings` reads
  giac-flow's warning codes, never GiAC's text: a choice the engine did not
  prove (`root-choice`, `root-sign`, `unchecked-solutions`, `approximate`)
  needs that agreement, and a condition a right answer holds under
  (`constant-sign`, `discontinuity`, `assumption`) is a note; and
  `StepSource` refuses a chain whose parameters carry an unstated condition.  A literal
  unit is a safe constant factor or a refusal; never a GiAC symbol that may be
  `C` or `T`.  The corpus and its checkers are in the sibling
  `../giac-flow/corpus`.

## Tests and verification

The suite is a `main` project: a test that does not go through GTK proves
nothing about a `Widget`, and a test that needs a frame must wait on a
condition, not count frames.

- Pure library tests live in `tests/tests/MathPaperTest.js`, `Units`' in
  `tests/tests/UnitsTest.js`, and `Numeric`'s and `Formatter`'s in
  `tests/tests/NumericTest.js` and `tests/tests/FormatterTest.js` (which need
  a runtime with `BigFloat`).
- Tests for text rendering use `Drawing.Save` and `File.Info`; the core test
  project has no `Probe.Image` or `Probe.Pdf`.
- Checks print the number of tests; read it.  A parser that stops seeing a
  case goes quiet, not red.
- For a visual question, use the running app (`Dump()`, `Bounds()`), then
  `tests/probe.sh` on an `Xvfb` capture, and only then look at a screenshot.

## Git

- The repository owner performs pushes.  Commit locally and leave the push
  commands; never use HTTPS, tokens or another remote to push.
- The author is the repository's configured owner.  An agent adds its own
  `Co-Authored-By:` trailer naming itself and the model that wrote the change.
- Do not `git checkout <file>` over uncommitted work; use the inverse edit or
  `git stash` first.

## Index

- [`README.md`](README.md) — user-facing overview and commands.
- [`docs/architecture.md`](docs/architecture.md) — module map, formats, evaluation and 2D pipeline.
- [`docs/plan.md`](docs/plan.md) — milestones, status, risks and the next increments.
- [`docs/README.md`](docs/README.md) — short documentation index.
- [`tests/tests/MathPaperTest.js`](tests/tests/MathPaperTest.js) — the executable contract.
