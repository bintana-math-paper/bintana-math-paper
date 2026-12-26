# Plan

The project is a Mathcad-like **calculation paper**, not a general CAS and not
an IDE.  The guiding rule is that the paper is a saved linear document; every
view (2D math, results, plots, solve answers, ODE curves, data tables, matrices
and the PDF) is recomputed from it.

## Current state

The vertical slice is usable end to end:

- a `.mpaper` document of math, text, data, matrix, plot, 3D plot, solve and
  ODE regions;
- evaluation with units on BigFloat intervals (`Numeric`, every shown digit
  right), calculus by GiAC checked with numbers (`Symbolic`), and
  definitions in dependency order;
- a first 2D cursor editor on the same source used by the renderer;
- numeric solve blocks with linear, nonlinear and weighted least-squares
  paths, guess/bounds, scalar definitions, units (declared or inferred),
  residual, covariance, condition number and iteration diagnostics;
- optimization: `minimize`/`maximize` with units, constraints and guesses,
  and `linprog` for linear programs;
- ODEs of order 1–6, scalar or several variables, with RK4, adaptive
  Dormand-Prince, fixed/adaptive stiff methods, units, events and records;
- `dsolve` in closed form: linear with constant coefficients at any order,
  first order linear, Bernoulli, exact, homogeneous, linear systems, each
  answer checked in the equation;
- index-1 DAEs, fixed or adaptive, with units and state events, consistent
  initialization by projection and index-2 constraints carried implicitly;
- data regions with CSV statistics, column choice, scatter, linear fit and
  histogram;
- matrix regions with determinant, inverse, real or complex eigenvalues,
  trace, rank, transpose, LU, QR, SVD, multiplication, solve and residual;
- save/open, duplicate, region/page clipboard, undo/redo and PDF export with
  metadata, bookmarks and external/internal links;
- 3D plots of up to twelve surfaces and their intersection curve, with the
  references an exercise needs, drawn with the Painter on the sheet and in
  the PDF;
- step-by-step explanations and a function's facts on the optional `giacflow`
  library (giac-flow: FlowCE's step engine on Giac), each chain checked before it is shown, and a
  derivation insertable as ordinary regions; literal units travel as constant
  factors or are refused, and a parameter the engine may assume a condition
  about is refused naming it;
- templates apart from the examples, which open read-only with an Edit copy;
  region groups and a stacking order; and a spreadsheet imported as a data
  region;
- a widget-free `lib/mathpaper` with a console test suite (326 tests).

The application is still a vertical slice.  It is not a Mathcad replacement:
the page editor keeps absolute geometry rather than a reflowing print layout,
the numeric breadth is intentionally finite and interop is only beginning.

## Milestones

### M0 — document and evaluation (done)

- JSON format with an ordered region list and no saved results.
- Qalculate wrapper: units, functions, exact/approximate, safe mode
  (replaced since; see increment 9).
- Definitions with dependency order and per-region errors.
- Plots, PDF and the example paper.

### M1 — 2D layout and slots (done)

- `MathAst` parse/source round trip.
- `MathLayout`: fractions, powers, roots, calls, matrices, sums, integrals,
  derivatives, limits and delimiters; STIX type; a body with slots.
- `MathLatex` for the Qalculate 5.12 display subset (now the reader of
  pasted and imported LaTeX).
- 2D result rendering on 5.12 (now from the result's tree, with no
  Qalculate).

### M2 — editor vertical slice (done)

- `MathCanvas`: click, caret, selection, templates, matrix cells, assignment
  names and function parameters.
- `MathEdit` pure tree mutations; source is always written back.
- Matrix rows/columns, parameter add/remove, move/copy drag with a ghost,
  local undo and sheet undo, clipboard, and a **Pick** subset for page copy.

### M3 — numerical solve (done, intentionally narrow)

- Square linear systems, Gaussian elimination.
- Overdetermined linear systems, normal equations and weights.
- Nonlinear systems, Newton/Gauss-Newton with a line search and multiple
  roots.
- Guess and bounds; scalar definitions; symbolic unit answers for one
  equation or a square system without guess, bounds or weights.
- Units in square and overdetermined linear/nonlinear systems, declared or
  inferred; weights and covariance carry units.
- Residual, covariance, standard errors, weighted-normal condition number,
  95% normal intervals and nonlinear iteration diagnostics.
- No constraints beyond bounds.

### M4 — ODEs and DAEs (done, intentionally narrow)

- Explicit ODEs of order 1–6, scalar or several variables, reduced internally.
- RK4, adaptive Dormand-Prince and fixed/adaptive stiff methods.
- Units in x and each state.
- Events with direction, `stop`/`record`, curve markers and PDF output.
- Index-1 DAEs, fixed or adaptive, with units and state events.

### M5 — data and matrices (done, intentionally narrow)

- CSV parsing, per-column statistics, linear fit and r².
- Column choice, scatter and histogram.
- Matrix determinant, inverse, eigenvalues (real or complex), trace, rank, transpose,
  LU and solve.
- Results and choices are persisted, recomputed and exported to the PDF.

## Completed increments, in order

### 1. Harden the DAE (done)

**Goal:** an index-1 DAE no longer depends on a hand-consistent initial state,
and a common index-2 constraint is supported.

- Done: the initial state is projected onto the algebraic constraints by a
  minimum-norm Gauss-Newton step; the result names the values that moved, and
  an impossible constraint is a precise per-region error.
- Done: a pendulum-like index-2 example starts from an arbitrary
  near-consistent state and is carried by the implicit backward-Euler step.
- Done: events on the derivatives of differential states, using the
  backward-Euler slope.
- Done: an algebraic state's derivative is solved from the numerically
  differentiated algebraic constraints when the system is square and
  nonsingular; otherwise it is refused with a request for index reduction.
- Done: every accepted step is projected back onto the algebraic constraints,
  so an index-2 constraint stays on its manifold.
- Done: an optional one-step index reduction (`Reduce`) differentiates each
  algebraic constraint and replaces it in the integrated system, keeping the
  originals for projection.  Deeper reduction (more than one differentiation)
  is not implemented.

**Acceptance:** a pendulum-like index-2 example starts from an arbitrary
near-consistent state, and an inconsistent initial state gets a precise
diagnostic instead of a Newton failure.  (Both hold.)

### 2. Complete the linear algebra (done)

**Goal:** the matrix region covers the decompositions an engineering paper
actually uses.

- Done: QR by Householder reflections, with Q and R.
- Done: SVD for small matrices by one-sided Jacobi.
- Done: non-symmetric eigenvalues through Faddeev-LeVerrier and
  Durand-Kerner, with complex pairs explicit.
- Done: matrix multiplication and a solve residual.

**Acceptance:** QR and SVD pass known 2×2 cases; a non-symmetric matrix
reports its real or complex spectrum without pretending they are all real.

### 3. Make evaluation incremental (done)

**Goal:** editing one region does not re-evaluate the whole paper.

- Done: a document precision (1–15, default 10) in the title row, applied to
  the evaluator, formatted solve/ODE values and the PDF.
- Done: a result cache keyed by the region's persisted inputs, the definitions
  it uses (transitively) and the precision; unchanged expressions, solves and
  ODEs are restored, and definitions are answered again on every pass.
- Done: `Engine.dependencyKey` walks the definition graph, so an unrelated
  definition edit leaves the other regions cached.  Duplicate definitions fall
  back to the whole list.

**Acceptance:** editing an independent region leaves the others' results
unchanged and measurably reduces the number of regions evaluated; a
dependency cycle still reports per region.  (All three hold.)

### 4. Interop and a golden corpus (done)

**Goal:** formulas and results move in and out without a screenshot.

- Done: LaTeX export of a solved paper, its results written from their trees
  (`Latex.result`; at first Qalculate 5.12's result LaTeX).
- Done: CSV import/export for data regions, with quoted cells.
- Done: LaTeX import for a display subset, through `MathLatex.source`; a
  pasted formula evaluates without changing its source, and `TeX→` rewrites
  it as linear math.
- Done: a formula corpus with expected results and source/layout round trips.
- Done: a fixed paper's `pdftotext` output and a fixed drawing's PNG, held
  to its size and the colour inside each shape, in `tests/golden.sh`, run by
  the suite when `pdftotext` is installed.

**Acceptance:** a documented corpus runs in `./tests/run.sh`, and a formula
round-trips through LaTeX without changing its evaluation.  (All hold.)

### 5. Editor and document polish (done)

**Goal:** the paper feels like a paper and the canvas is a credible editor.

- Done: `tests/clipboard.sh` selects two terms in the 2D editor, copies them,
  pastes them into another region and saves, on a private `Xvfb` display with
  the real clipboard.  The editor also stops swallowing Ctrl+S and the other
  form shortcuts.
- Done: local undo/redo restores the cursor and caret through `MathEdit.path`
  and `MathEdit.nodeAt`.
- Done: headings are a text-region style, drawn in the region, the PDF and the
  LaTeX export.
- Done: **real points**: an N pt style prints at N pt.  The page is in points
  and its faces are absolute (`Document.pageFont`); a formula, a plot and a
  data chart are laid out in canvas units (96 per inch, absolute faces too)
  and the page draws them scaled by 72/96.  The sheet shows the page at its
  physical size at 100 % (4/3 pixel per point), so a face looks the size it
  prints, and the PDF no longer depends on the desktop's text scale.  The
  title sits at the top margin, under the header and its rule, which are
  placed from the margin; a paper with the old title at y 10 is moved on
  load.
- Done: the PDF's page margin is a document setting (24–96 points); the header
  and page-number footer are already there.
- Done: text regions wrap at word boundaries in the PDF.  The wrap, the
  alignment, the bold/italic runs and the height are one Pango layout in the
  region's style (`Pdf.textLayout`), so a large or serif style no longer
  outgrows its region and a rich paragraph keeps its style's font.
- Done: **the full inline formatting of a text block**: `**bold**`,
  `*italic*`, `__underline__`, `~~strikethrough~~`, `^superscript^`,
  `~subscript~`, `- ` bullets, `1. ` numbers, a text colour
  (`[color=#rrggbb]…[/color]`) and a highlight (`[bg=#rrggbb]…[/bg]`), edited
  as they print (the format bar, the Format menu,
  Ctrl+B/I/Shift+D/Shift+X/Shift+Up/Shift+Down/Shift+L/Shift+O, `- ` and
  `1. ` + Space), in the PDF through Pango markup and in LaTeX with
  `\textbf`/`\textit`/`\underline`/`\sout`/`\textsuperscript`/
  `\textsubscript`/`\textcolor`/`\colorbox` and `itemize`/`enumerate`.
- Done: **Align and distribute regions**: left, horizontal center and right
  edges; top, vertical center and bottom edges to the primary selected
  region; per-page horizontal and vertical distribution with equal gaps for
  three or more selected regions; the analogous single-region heuristic for
  nearby regions in a column or row.  `testAlignAndDistribute` and the `align`
  UI phase cover it.
- Done: **justified text**: alignment `justify` stretches the word spaces of
  each soft-wrapped line to the column in plain, rich and inline-math
  paragraphs, leaving each paragraph's last line left-aligned; the format bar,
  menus, context menu and sidebar offer it, with `testJustifiedText` and a UI
  phase.
- Done: **borders and shading for regions**: every region can carry a `frame`
  with independent top, bottom, left and right lines (width 0.25–12 pt and
  colour per side) plus an optional fill; Format > Borders and shading… and
  the context menu edit all selected regions with a live preview, and the
  frame is drawn on the sheet and PDF around the shown box.  `testRegionFrame`
  and the `frame` UI phase cover it.
- Done: **region formatting tools**: reusable `regionStyles` (built-in Title
  highlight, Note highlight, Code block plus custom styles with Save/Delete),
  live preview, presets and padding in Borders and shading, the format bar's
  Region combo and multi-selection alignment buttons, copy/paste region
  format (Ctrl+Shift+C/V), and shortcuts for Borders (Ctrl+Shift+B) and
  align/distribute (Ctrl+Alt+…).  `testRegionStyles`, `testRegionFrame` and
  the `frame`, `regionTools` and `regionStyles` UI phases cover it.
- Done: **spell checking while editing prose**: optional behind the runtime's
  libspelling `Spell` global and an installed dictionary.  **Text > Check
  spelling as you type** and **Text > Spelling language** drive it from
  `Settings`; misspelt words in the edited paragraph get a red wavy underline
  (inline formulas skipped), and a secondary click offers the dictionary's
  suggestions, **Add to dictionary** and **Ignore**.  **Text > Review
  spelling…** lists every occurrence across the paper's prose regions with
  its page, context and suggestions, and offers Go to region, Replace (one
  undo step), Add to dictionary and Ignore.  `tests/ui.sh` phases `spell`
  and `spellReview` cover it and skip the commands without a dictionary.
- Done: **inline math in prose**: `$…$` in a rich text region is one line of
  math source drawn typeset on the paragraph's baseline at the text style's
  size (`Pdf.layoutMixedBlock`), with `Rich`'s `maths` model, the text editor
  treating it as one atom, Text > Inline math… / the format bar's
  inline-math button (Ctrl+Shift+M) opening the 2D WYSIWYG `MathRegion` in a
  popover that the sidebar palette acts on, and `$…$` / inline `<math>` in
  the LaTeX and MathML exports.
- Done: **region tags and links**: any region has a `tag`, set with
  Ctrl+Shift+T or the context menu's Tag…, and a prose selection is linked
  with Ctrl+K to a `#tag`, a `#page:3`, a website or a `mailto:` address.
  A Ctrl+click follows the link in the window, and the PDF has a named
  destination for every tag and an annotation for every link; the title and
  headings keep their own bookmarks.  `tests/tags.sh` tags a region, links
  prose to it and to a web page, and Ctrl+clicks the tag link.  Links to
  another paper (`other.mpaper`, `other.mpaper#page:2`,
  `other.mpaper#tag`) open the sibling read-only example and land on its
  page or tag; the Link dialog lists the papers beside it, the PDF keeps
  those links as styled text, and `examples/getting-started.mpaper` is the
  first example and the welcome door's tutorial that links every other
  example.  Broken links (missing internal tag/heading/page, sibling paper,
  its page or its tag) are warnings in View > Problems and the status, and
  `--check` names them without failing a warning-only paper.
  `testPaperLinks`, `testLinkProblems`, `testGettingStartedExample`, the
  `paperLinks` UI phase and `tests/check.sh` cover it.
- Done: **a live table of contents**: **Insert > Table of contents** makes a
  text region generated from the paper's title and `heading` regions, one
  link per entry with the page in a right-hand column.  Double-click it for
  its own heading (`Contents` by default, empty to hide it); it regenerates
  on open, after a rebuild and before a PDF or a bitmap, and never adds a
  tag or a non-heading region.  `tests/ui.sh` (the `toc` phase) inserts it
  from the menu, retitles it from the context menu and checks the generated
  links.
- Done: plot x/y axis labels, saved with the region and drawn in the PDF;
  per-curve labels already exist.  Logarithmic axes (`xlog`/`ylog`): tenfold
  grid marks, log-spaced function samples, positive-range validation,
  `equal` and field refused on a log axis, exports and the plane worker's
  key; `testPlotLogAxes` and the `plot2d` UI phase cover it, and
  `examples/thermal-radiation.mpaper` develops Planck's spectrum on log-log
  axes in four figures.
- Done: selection export (`File > Export` and the context menu): the selected
  regions of a page cropped to their measured boxes with frames and a white
  margin, as PNG (144 dpi) or one-page vector PDF, with `name-pN` for a
  selection across pages; `Pdf.selectionPages`/`selectionBitmap`/
  `writeSelectionPdf`, `testSelectionExport` and the `selectionExport` UI
  phase cover it.
- Done: named snapshots (`File > Export > Snapshots…`): document `snapshots`
  of tagged regions (unique names, comma-separated tags, auto on save),
  `PaperSnapshots.exportAll` writing `<paper>-<set>-NN.png` beside the paper,
  missing tags reported without stopping a save, and `SnapshotForm` editing
  one undo step; `testSnapshots` and the `snapshots` UI phase cover it.
- Done: bar and pie/doughnut charts as plot curve kinds (`bar`, `pie`):
  values from a vector or column, optional labels, horizontal bars and a
  doughnut hole, one chart per plot and no mixing with other curves, bar
  axes and a pie legend with percentages, dialog fields and a template, and
  labels/hole in the plot's description and exports; `testPlotBarsPie` and
  the `charts` UI phase cover it.
- Done: `examples/loan-cost.mpaper`, one loan developed completely (monthly
  payment, principal and interest shares, 15/20/30-year and 4–8% comparisons,
  a budget solve block) with a doughnut and two bar charts from the paper's
  vectors; `testLoanCostExample` evaluates it and writes its PDF.
- Done: **Watch** (`View > Watch`, `Ctrl+4`): a fourth sidebar tab beside
  Math, Pages and Properties keeps names or expressions in Settings
  (`watches`, never the paper), adds from a field/Enter with autocompletion
  of the paper's names and catalogue functions and units, from **Add selected
  formula** for the selected sheet formula, or from a math region's context
  menu, evaluates in the pass worker (`Engine.watchValues`), shows formatted
  values and units, errors in red, stale rows dimmed until Calculate when
  automatic calculation is off, click-to-definition and per-row removal;
  `testWatchValues` and the `watch` UI phase cover it.
- Done: **controls on the sheet** (`Insert > Control…` or **Add control…**
  in a scalar definition's context menu): a slider, stepper or check linked
  to a scalar numeric definition; the value stays in that definition's
  source with its unit and is rewritten by the gesture one undo step at a
  time, recalculating the paper.  Range/step/current-value validation,
  move/resize, PDF/LaTeX/MathML output, read-only and protected-target
  behavior; `testControls` and the `controls` UI phase cover it.

**Acceptance:** a short engineering calculation exports a clean multi-page PDF
without hand-editing JSON or the source, and the editor's selection and
clipboard work on a real window.

### 6. Data statistics (done)

**Goal:** the data region grows beyond the descriptive summary.

- Done: polynomial regression of degree 0–5 with r², drawn over the scatter.
- Done: configurable histogram bins (0 chooses automatically).
- Done: a Tukey box plot of the y column.
- Done: multiple regression with a comma-separated x column.
- Done: coefficient standard errors, 95% intervals, the residual standard
  deviation and optional 95% confidence and prediction bands around the fit.
- Done: a residuals-against-x chart for the current fit.
- Done: several y columns as a multi-series chart with a legend and a
  selected-column palette (default, warm, cool or mono).

**Acceptance:** a table can produce a documented fit and a plot whose binning
or series selection is saved with the document.  (All hold.)

### 7. 3D plots (done)

**Goal:** the figure an intersection exercise asks for (two surfaces, the
curve they meet in, its orientation) without leaving the paper.

- Done: a `plot3d` region of up to three surfaces written as equations; each
  is solved for `z` (by Qalculate then, by GiAC now, each root checked) or
  read as a cylinder over the xy plane, and a surface may use the paper's
  definitions.
- Done: the intersection as a refined level curve, oriented, with an open
  curve's stretch from one point to another; the start, centre, radius,
  height, highest and lowest points and the surfaces' vertices are marked,
  with `=` or `≈` as the value is exact or not.
- Done: the drawing with the Painter (no external program): coordinate planes
  and axes through O, translucent surfaces in depth order, the projection on
  z = 0, labels placed away from everything else, a key typeset by
  `MathLayout`, and a side panel with the projection or the cut with y = 0.
  The view avoids seeing a plane or the curve edge on.
- Done: a settings dialog whose preview turns by dragging; the view is kept
  beside the region and never recomputes the geometry; the sheet paints a
  cached bitmap and the PDF draws vectors.
- Done: `tests/ui.sh` (the `plot3d` phase) and twenty-eight library tests; `tests/plot3d.mpaper` has
  the five intersection exercises of a set of calculus finals.  An earlier
  proof of concept drew through gnuplot; it was dropped for the Painter,
  which already had the projection and the labels' positions.
- Done: plain-arithmetic surfaces are compiled to JavaScript (`Compiled`),
  checked against the evaluator on a corpus (`testCompiledMatchesNumeric`
  now), and the curve is the zero of one surface on a mesh of the other,
  refined by Newton on both; two cylinders give their vertical lines.  A
  surface no closure compiles is the plot's error now (it was sampled by
  Qalculate then).  A round of the five exercises (scenes, five
  PNGs and a PDF) went from 1.2 s to 0.67 s on an optimised runtime, after
  a profile showed where the drawing spent it.
- Done: the stretches of the curve behind a surface are drawn dashed and
  lighter, tested against the drawn mesh, with a row in the key.
- Done: every 3D polyline simplified in screen space (Douglas–Peucker)
  before it is stroked; the drawing is the same, the example PDFs 1–3 %
  smaller, the surfaces being most of them.
- Done: implicit surfaces `F(x, y, z) = 0`, meshed by marching tetrahedra
  in the box, chosen in the dialog or automatically when `z` has two
  branches or no solution; their curve, shading by the gradient, a coarse
  draft mesh for dragging, and their section with `y = 0`.  A sphere's two
  branches had never been read (`component` was not a Qalculate function;
  `element` was), and a curve on a sphere was called a circle; both fixed.
- Done: level curves of an explicit surface, listed or automatic, on the
  surface and on the base plane; the gradient at a point; the critical
  points, exact where they are and classified by the Hessian; a level-curve
  panel.  A piece Qalculate also wrote approximately (`… = aprox. …`) had
  never compiled and went through Qalculate point by point; it was cut to
  its exact side.
- Done: `examples/3d-plots.mpaper`: how a figure is made, the five
  exercises with their statements in English, what each figure shows and a
  solution sketch (each result checked by a numerical line integral), and
  level curves; a library test calculates it.
- Done: where surfaces cross, each polygon is cut along the other
  surface's zero (its compiled `lhs − rhs`), so the painter's order sorts
  the two sides apart and no quad pokes through in teeth along the curve; a
  cylinder needs 8 levels again, not 48.  Each mesh keeps the other
  surfaces' `G` at its points in the scene, so a turn does not evaluate
  them again; the five exercises draw in about three quarters of the time,
  a figure with no cylinder about 8 % slower.
- Done, as a proof of concept: Ctrl+arrows turn the selected figure on
  the sheet (a draft while the keys repeat), Ctrl+Home gives back the
  automatic view.  A drag on the sheet still moves the region.
- Done, a first version: parametric surfaces, written as the exercise
  guides write them (`X = (…), 0 <= u <= …, … <= v <= …`, the range of v an
  expression in u), meshed on a u, v grid with their coordinate lines,
  clipped to the box, cut by equation surfaces; a closed curve seen edge on
  from +z is oriented from +x or +y.  `examples/parametric-surfaces.mpaper`
  has ten exercises from an Análisis Matemático II guide and a final.
- Done: the curve where a parametric surface meets a surface given by an
  equation, on its u, v grid (marching squares on the other's `G` along
  X(u, v), each crossing bisected on X), joined across a periodic seam.
- Done: a surface's normal as arrows, n or −n, since eight exercises say
  "show the orientation chosen for the normal".
- Done: curves X = g(t) beside the surfaces (a helix, a path run from
  t = 1 down to −1), in the points box of the dialog.
- Done: a body given by its inequalities, as "the boundary of the body
  defined by …": each inequality's surface trimmed to where the others
  hold, its edges, its outward normals; a body is one surface of the three,
  whatever its pieces.
- Done: a parametric surface may give its equation after `; G =`, and that
  G cuts the surfaces it crosses; T, N, B at the middle of a curve r(t); the
  components may use the paper's definitions (written out, or their
  values).
- Done: boundary critical points (Lagrange), a gradient field, and turning
  the figure on the sheet with the mouse (Ctrl+drag, Ctrl+arrows).
- Done: the curve of two parametric surfaces, the zero of the signed
  distance to the second along the first's u, v grid (the distance projected
  onto the second's own parameters), joined across periodic seams and cut to
  the range; tested on two planes (a segment), a sphere and a cylinder (two
  closed circles) and a cone and a sphere.
- Done: the curve of a surface and a body, each boundary piece of the body
  meeting the surface and the curve cut to where the body's other
  inequalities hold; tested on a slab and a plane (two lines and the face
  between them), a sphere and a plane (the great circle) and a cylinder body
  and a parametric plane.  Two bodies have no curve drawn yet.

**Acceptance:** the five exercises draw from their equations alone, with
their notable values exact where they are exact.  (All hold.)

### 8. Step-by-step and the facts card (done, with limits)

**Goal:** the paper explains a formula the way a course writes it, and says
what a region is.

- Done: FlowCE's step engine on Giac as an optional library
  (`../bintana-giac-flow`, GPL-3) with `Steps`, `Eval` and `Analyze`;
  `giac-flow-server` runs apart, one per pass or step chain
  (`GiacFlow.Begin`/`End` over `Exec.Open`), so a crash or a hang in Giac is
  that call's error and a `Task` calls it beside the window.
- Done: `StepSource` bridges the engine and the paper: it writes the paper's
  functions out from `Compiled.functions` before the engine sees them,
  translates `arctan`/`arctg` to `atan`, reorders the paper's
  `integrate(f, a, b, x)` to Giac's argument order, splits a step's facts at
  top-level commas and refuses an answer that does not read back.
- Done: a `StepsTask` computes the chain in a worker, so a slow engine call
  does not freeze the window; GiAC stops at its interruption flag with a
  configurable budget, and a server still running past it and a margin is
  ended (a hard deadline).
- Done: **Show steps** typesets the formula, the answer and each rule with
  `MathLayout` in the document's math styles, numbers the rules, and refuses a
  chain it cannot explain; `GiacFlow.Verify` also refuses a chain that
  starts from another operation, whose last line misses the answer, that calls
  a real root "no real solution" (the corpus's `chains.py` rules on the live
  engine), or that has a line whose two sides differ by a number
  (`GiacFlow.Verify`'s line check, the numeric part of `check.py`; a symbolic
  difference is unproved, not wrong).  **Insert in the paper** places the
  derivation under the formula as text and math regions, moving what follows,
  or at the end of the paper when that page has no room; they then save, edit
  and evaluate like any other region.
- Done: a result is one quantity only when `Engine.resultUnit` reads it as
  `value unit` -- an antiderivative's `+ C` is not the coulomb, and a variable
  `a` is not the are -- and **Convert to…** uses it, so a primitive no longer
  offers an electrical conversion.
- Done: **What is this?** gives the region's kind, source and result, the
  quantity of a result, and, for a function, the domain, intercepts,
  symmetry, asymptotes and holes, monotonicity, extrema, concavity and
  inflection points, each formula the paper reads typeset.  Its Derivative,
  Integral and Plot buttons add that region at the end of the paper.
- Done: a corpus of the AM I and AM II guides, an oracle runner, a clause
  checker and a chain checker with goldens (`../giac-flow/corpus`); it pins the
  `implicitdiff` argument order, the `arctan`/`atan` spelling and the two
  known-wrong chains (`dsolve`, the quintic), which the dialogs refuse.
- Done: decimals found a crash in the pinned host build (`2.5+2.5` killed the
  process); each decimal is read as its exact fraction before Giac parses it
  (giac-flow does it now), so a step on `1.5*x^2` works and is exact.
- Done: the engine is giac-flow (`bintana-math-paper/giac-flow`): FlowCE's step
  engine on GeoGebra's desktop Giac, behind a JSON C API with a list of the
  functions an expression may use and a cooperative timeout, built and tested
  on Linux, macOS and Windows; `../bintana-giac-flow` runs its server, a thin
  layer over it.
- Done: literal units (`3 m/s^2 * x^2`) reach the unitless engine as safe
  constant symbols and come back as the paper wrote them, with a line in the
  dialog saying they are taken as nonzero constant factors; units in the
  limits, in a function, in an exponent or in a solve are refused, and a unit
  a definition carries is a symbol already.
- Done: assumptions are detected: `StepSource.parameters` names the chain's
  free names (a paper definition is not one) and `StepSource.conditions` the
  ones in a place the engine may quietly assume about (a divisor, an exponent,
  the inside of a logarithm or a square root, a bound of a definite integral
  over something singular, a symbolic solve, a sum to infinity); a chain with
  one is refused naming it, while `diff(x*y, x)` or a parameter inside `sin`
  is shown.  Assumptions are not yet *stated* or carried into GiAC; modelling
  them is a later feature.
- Limits: Giac is unitless.  A literal unit outside a limit, function, exponent
  or solve is taken as a constant factor (exact for these operations); the
  others are refused rather than dropped; the native half is built for Linux (its mutex is
  `pthread`), and Windows needs a lock and a build of its own; coverage is the
  corpus's, not every integrand.

**Acceptance:** the guide's integration, substitution and implicit
differentiation exercises produce a chain whose clauses check, and a chain
the engine gets wrong shows no steps.  (Holds for the corpus; the two known
wrong chains are refused.)

### 9. Replace Qalculate (done)

**Goal:** every shown digit right, the calculus checked, and one evaluator
the paper owns instead of a calculator per process.

- Done, in phases: `Units` and `UnitCatalog` (quantities, conversions, unit
  systems, one catalog file); `Numeric` and `Formatter` on the runtime's
  `BigFloat` intervals for `=`, and `Numeric.compile` for the solvers, ODEs
  and DAEs; `Symbolic` for the calculus and `→`, GiAC's answers checked with
  numbers (`SymbolicCheck`); `Special` for the special functions; the
  paper's own definitions (`Engine.ownDefinition`); 3D scenes solved by
  GiAC and sampled by closures; results drawn and exported from their trees
  (`Latex.tree`).
- Done, phase 7, the removal: `lib/mathpaper/project.btp` uses only
  `giacflow?`, and nothing calls Qalculate.  A formula neither `Numeric` nor
  GiAC answers is the region's error, saying why (`Engine.unanswered`); a
  definition `Numeric` cannot evaluate is kept as its formula; a curve no
  closure compiles has no samples, and such a surface is its plot's error.
  The last special functions (`bessely`, `digamma`, `Si`, `Ci`, `Ei`, `li`,
  `airy`, `lambertw`'s complex values below −1/e), `sinc` and `gcd`/`lcm`
  of more than two arguments are `Numeric`'s; one-sided limits and Taylor
  polynomials in several variables are GiAC's, checked.
- The parity corpus is judged against references no engine wrote: 400
  right, 0 wrong, 1 missed (`integrate(x^3 tan(x)^4, x)`: no closed form,
  which the region says).  Its `statistics` and `numerical` groups judge the
  worked layer's distributions, quantiles, tests and methods against mpmath's
  incomplete beta and gamma functions and the rules written out at 120
  digits, in a tail too (`normalcdf(-6)`, a t-test with p near 1e-9).  Its solve-root cases compare a root set against
  SymPy's numbers, so `solve(x^2 + 1 = 0, x)` and `solve(x^3 + 1 = 0, x)`
  (mixed real and complex roots) are pinned with the double factorials.
  `tests/parity/qalculate.json` stays as a frozen historical reference for
  `judge.py --against`.  The library suite (276 tests) passes with no
  Qalculate anywhere.
- Done: `tests/editing.sh` passes, including "the name after a Space
  selection", which was open at the removal.  A definite integral with no
  closed form is `NumericQuadrature`'s (Taylor series on intervals, every
  digit right); an infinite limit or a singular end point has no value that
  way yet.  GiAC's false antiderivative of x³ tan⁴(x) (giac-flow's KI-001)
  is fixed in the fork with upstream's patch.
- Done: a reason is the region's own.  A failed integral's diagnostic no
  longer explains the next formula (`Symbolic.why` is cleared per region),
  and a formula neither engine answers keeps Numeric's reason (`ln(0) =` is
  *the logarithm of zero is not defined*, `tan(pi/2) =` names its pole)
  instead of *the paper does not work this out*.

**Acceptance:** the application starts and the suite passes with a library
path that has only `giacflow`.  (Both hold.)

## Next plan

The nine increments above are done, and so are the next steps the previous
plan listed: the constraint solve (`minerr`), the second index reduction and
the nonlinear data models.  What remains, in the order worth tackling it:

### 1. Package the step engine

**Goal:** another machine gets Show steps by installing the application, not
by building a plugin by hand.

- A release build of `giac-flow-server` (`-O2`, stripped, with its version) in the
  sibling `bintana-giac-flow` library directory, installed or found through the
  library path, and the same for a Flatpak or an installer.
- Decide whether the native half ships as a binary or is built per platform;
  the combined work is GPL-3 and the application GPL-2, as the README says.
- Windows: a lock that is not `pthread` and a build of the pinned Giac and
  FlowCE's engine (its mutex is the Linux prototype's).
- The library's own tests run from `../bintana-giac-flow/tests/run.sh`; they should
  be part of whatever builds it, not of `tests/run.sh`.

**Acceptance:** a clean install on a second machine opens a guide exercise,
shows its chain and inserts it, with no local build.

### 2. Units and assumptions, phase 2

**Goal:** the two cases the step engine refuses today stop being refusals, or
say exactly what they assume.

- Done: units outside the limits, functions, exponents and solves are a
  constant factor (`3 m/s^2 * x^2`); a unit in a definite integral's limits,
  a limit's point, a sum's or product's bounds, a derivative's order or
  point, a Taylor polynomial's point or degree, or inside a named function
  is refused by Show steps naming that place (`StepSource.unitNames`'s
  `place`).
- Done: `assuming(a != 0, formula)` states one or more comparisons for Show
  steps; `StepSource.assumptions` checks them, `StepSource.missingConditions`
  settles the condition on the stated parameter, `StepsTask` and the dialog's
  fallback call GiAC's `assume` before the chain and its checks (in one run),
  and the dialog notes `Assuming a != 0.`.  The region evaluates the formula
  inside.  Detection stays as the gate for a chain with no stated condition.
- Done: compound units in **Convert to…**: `m/s^2`, `kg/m^3` and `m^3/s` are
  catalog quantities (Acceleration, Density, Flow), and a result's unit is
  matched by its dimensions, so `6 N·m` converts as Energy.

**Acceptance:** `integrate(1/(a^2+x^2), x)` shows its chain with the stated
`a != 0`, and a unit in an integral's limit is either explained or refused
with that place named; no chain is shown under an unstated condition.

### 3. Corpus and verification (done)

**Goal:** the confidence the dialogs claim is measured on more than the AM I
and AM II selections.

- Done: the corpus is 289 problems across the six corpora: `guide2` now has 54
  items (AM II Prácticas 4, 6, 8, 9 and 10, plus the `guide-examples.mpaper`
  definitions expanded into derivatives and integrals), `guide` adds 12 Mac
  Laurin series and 2 limits by series from AM I, `core` has 8 decimal-literal
  cases (tag `decimal`), and `known.txt` records six refused ODE `dsolve`
  exercises from the AM II guide and `guide-examples.mpaper`.  The two
  known-wrong chains stay out; every new case passes the checkers or is a
  recorded refusal.  `tests/corpus.sh` requires 289 run, 267 with steps,
  1 285 proved lines, 0 failed, no chain problem, the three cubics refused and
  the six ODE items refused.
- Done: `check.py` probes each unproved identity-shaped clause at three
  deterministic rational points; both sides must have the same non-empty free
  names, a top-level indefinite integral is compared by differentiating both
  sides (an antiderivative may differ by a constant), and a sample that is
  undefined, non-real or huge (near a pole) is skipped, so identities are not
  refused at singular points.  A real difference is `failed`, makes `check.py`
  exit nonzero, and fails `tests/corpus.sh`; `test_check.py` pins the probe.
  `chains.py` normalizes decimal literals to their exact fractions before
  matching a chain's first line, and `test_chains.py` pins it.

**Acceptance:** the corpus report keeps its coverage and the dialogs' checks
find no line or chain the corpus calls wrong.  (Both hold: 267 of 289 with
steps, 1 285 proved and 0 wrong, no chain problem.)

### 4. Steps usability

**Goal:** a next move lands where the person is looking, not at the end of
the paper.

- Done: **Derivative**, **Integral** and **Plot** from the facts card go
  under the formula the card describes, as **Insert in the paper** does, and
  the insertion is one undo step (`tests/ui.sh`, the `facts` phase).
- Done: Show steps for a selected subexpression while a formula is edited in
  place (`MathEdit.selectionSource` reads its common node, the dialog notes
  the subexpression and skips the whole region's answer comparison); the
  collapsed selection keeps the region source.
- Done: the chain runs in `StepsTask`; `giac-flow-server` is a process of
  its own, and the runtime's `Session.Ask` ends it on its timeout or a
  `Cancellable` (which `StepsTask` passes to the assumptions and every
  `GiacFlow.Verify` line check too).  `SheetRunner.startSteps`/`stopJobs`
  stop a replaced chain or one whose paper closed, and stale results are
  ignored.

**Acceptance:** a fact's next move appears under its formula, undoable and
selected, like an inserted derivation.

### 5. Editor, paper and interchange (ongoing)

- Done: the window has a real menu bar (the form's `menus`, not a row of
  buttons), an icon toolbar and a sidebar with insert tools, the math palette,
  the region outline and the selection's page and size.  The toolbar and
  sidebar icons are checked by `tests/icons.sh`.
- Done: the outline selects and reveals a region on the sheet; double-click
  edits it.  The sidebar hides and returns from the toolbar.  The old Flow
  region-list view is gone: data, matrix, solve and ODE settings open in a
  dialog, and the sheet is the only view.

- Done: the PDF's automatic page breaks appear as `Page N` separators in the
  flow, and `Pg` adds an explicit break.
- Done: the sheet is the main view.  Regions have `page`, `x`, `y`, `width`
  and `height`; the PDF draws those coordinates, and an old flow document is
  migrated from `Pdf.pageMap` after its first evaluation.
- Done: **typing on blank paper** starts a math region at a crosshair, `"`
  starts text, `:` is `:=`, Enter commits and puts the crosshair on the next
  line, Space selects a term, and a formula ending in `=` shows its result on
  the same line.  A definition shows no result, and a plain expression is
  displayed without evaluating.  `tests/typing.sh` types the Chapter 2
  sequence and checks the saved document.
- Done: the Chapter 4 editing rules: Space grows and cycles back, a lone
  variable becomes text, Insert swaps sides, the minus is unary on the left,
  `/` splits at the caret, Backspace selects an operator for replacement, `'`
  wraps in parentheses, `\` in a square root, and a group's parentheses go
  as a pair.  `tests/editing.sh` types these cases and checks the document.
- Done: a Spanish UI catalogue (`po/es.po`, 3,126 entries and 32
  plurals) translates every declared form, menu, dialog, shortcut, context
  menu, dynamic status, JS-built label, function/unit catalog, palette,
  data/plot/matrix summary, Engine/Numeric/Units diagnostic and the
  parser/LaTeX, ODE/DAE, solve-block, symbolic, matrix, region, document and
  special-function diagnostics; the worked operations' own refusal prose
  remains English for now.  The runtime picks it from the desktop language;
  the test suite forces `LANGUAGE=C`.
- Done: **Result format** per math region: General, Decimal, Scientific or
  Engineering, places, exponential threshold and trailing zeros.  It is saved
  beside the region, never invalidates the result, and the Format menu reveals
  the sidebar card.  The LaTeX export keeps the original form.
- Done: **X-Y plots**: x and y expressions drawn at the axes, an independent
  variable, a range, automatic y limits, line style/width/color and a legend
  in the chosen corner.  Double-click or the axis labels reveal the Plot card;
  the Format menu opens the plot settings dialog, and so does a double-click
  on the graph.  `Engine.sample` takes the variable name.
- Done: a math region is edited **where it is**: double-click puts the live 2D
  editor over the formula with no panel, the sidebar palette acts on it,
  and Esc/click-away returns to the sheet.  A fraction bar and a binary
  operator are clickable slots, so the sign itself can be corrected; an empty
  side of a binary and the trailing `=` can be deleted with Backspace/Delete.  Both prose and the 2D formula editor take text through the input
  method, so dead-key accents and compositions arrive as one character (`tests/textedit.sh` and `tests/typing.sh` type one).  Click selects,
  drag moves, a handle on any edge or corner resizes a plot, text or other resizable region, `Delete` removes; all
  are undoable.  The Pages thumbnails take keyboard focus and open their page on Return/Space, and Properties captions label their fields for a reader.  Every sheet edit is in the undo history: a dialog, text typed
  in place or a sidebar change is a step, or folds into the next one, and a
  move is undone even after a snapshot restore.  `tests/ui.sh` (the `undo`
  phase) pins both.  `+`/`-`/`0` zoom for reading.
- Done: `tests/page.sh` captures the sheet and `--inline=N` the in-place
  editor; the geometry round trip and its migration are pinned by the suite.
- Done: the **title is a text region** like any other, with the `title`
  style; it is not an input and not a separate document style.  **File >
  Document properties…** has the page size and orientation (A4, Letter,
  Legal, A5, A3 or custom), the four margins in millimetres, the header and
  footer (with `{title}`, `{page}` and `{pages}`), optional 5 mm squared paper
  inside the margins, which **View > Squared paper** also toggles, and a
  watermark (text, angle, opacity and size) drawn under the writing on every
  page, on the sheet and in the PDF;
  **View > Margins** (or the dialog) shows the margins as a dashed frame on
  the sheet only.  `tests/ui.sh` (the `document` phase) opens the dialog from
  the File menu, turns the margins and the grid on, fills the metadata and
  watermark, saves and checks the JSON;
  `testDocumentProperties` pins the round trip and `Pdf.pageMap`.
- Done: **text styles** are a table of named fonts.  Body, Heading and Title
  are the defaults; **Text > Text styles…** edits them and creates any
  number of styles derived from an existing one (with its own base and font).
  A text region picks its style in the sidebar or in the context menu;
  deleting a style sends its regions back to its base.  Text regions also
  choose Left, Center or Right alignment, and the sheet's right-click menu has
  the actions for the selected region (edit, settings, result/plot format,
  text style, alignment, copy, duplicate and delete).  Plot double-click and
  Format > Plot format open a settings dialog with the expression, range,
  labels, line style, width, color and legend.  `tests/ui.sh` (the
  `textstyle` phase) makes a style in the dialog and checks the saved
  document.
- Done: the **window in the Mathcad/SMath shape**: File (recent papers,
  Export, Close), Edit (region clipboard, Find, Preferences), View (bars on
  and off, zoom presets, fit width), Insert (Function…, Unit…, a matrix of
  slots, a Greek letter), Format (bold/italic/underline/strike, superscript
  and subscript, bullet and numbered lists, colour and highlight, Align and distribute
  regions, Separate regions), Math (Calculate now, Automatic calculation) and
  Help (keyboard shortcuts, notation sheet, About); a format bar that
  follows the selection; a sidebar of two tabs (palette, page thumbnails);
  the selection's details and a redefinition warning in the status and
  View > Problems; Insert Function and Insert Unit dialogs
  over `Catalog`; Find, zoom and matrix popovers; Preferences in `Settings`; a
  question before unsaved changes are lost.  `tests/palette.sh` drives the palette and
  Insert unit.
- Done: **Save as…** and **Print…** in File; the print dialog uses a hidden
  `PrintArea` whose `Paginate`/`DrawPage` call `Pdf.pageCount` and
  `Pdf.drawPage`, the same page body as the PDF.
- Done: the sidebar math palette is grouped as Calculator, Evaluation,
  Comparison, Calculus, Matrix, Functions, Units, Greek and Graph; a button
  goes into the open formula or starts one at the crosshair, and Graph
  inserts a plot.
- Done: **Math styles** (**Format > Equation**): Variables, Constants and
  Math Text Font; the default equation color; user styles created, renamed
  and deleted.  A style is assigned to a name or number (the region keeps
  `nameStyles`/`numberStyles`), the font of a style is edited with the
  desktop's font button, and the preview redraws it.  Computed results always
  draw in Constants.  `tests/ui.sh` (the `equation` phase) opens the 2D
  editor on a formula, selects a name, makes and renames a style, assigns it
  and checks the saved document.
- Done: **Greek and complex entry**: `Ctrl+G` converts the Roman letter at
  the caret (in a formula and in prose), `Ctrl+Shift+P` inserts π, and a
  numeric `j` suffix is read as the imaginary unit (`1j`, `2.5j`).  The
  Equation dialog also chooses the
  multiplication display: a dot, a times sign or a thin space.
- Done: the sidebar palette's **Boolean** (`∧ ∨ ¬`), **Programming**
  (`if`, `mod`, `rem`) and **Symbolic** (`factor`, `simplify`, `expand`,
  `normal`) groups, with Comparison keeping the relations and Functions the
  ordinary functions.
- Done by choice: names are style-insensitive (two `x`s with different
  equation styles are the same variable); distinct names use literal
  subscripts such as `v_0`, `v_1`, which the parser, definitions and engine
  read as names.  Done: printed text uses the sheet's line breaks and
  leading (`Pdf.textLines`/`Pdf.drawText` draw each plain or markup line at
  the sheet's offsets), so old flow placement no longer measures a tenth
  narrower; a composition underline still uses one Pango layout.
- Done: a MathML HTML export shows each formula's source beside its MathML
  for an independent renderer.
- Done: `Mathml.source` and the math region's `MML→` import the exported
  subset back to linear source, plus `mstyle`, `semantics`, `mfenced`,
  `menclose`, `mphantom`, `mover` and namespaced tags.
- Done: `tests/audit.sh` compares a formula corpus rendered by `MathLayout`
  with the same sources as MathML in Firefox.  It found and fixed the row
  axis (fractions and bodies beside big operators), display limits for sums
  and products, integral limits at the sign's top and bottom, and the
  exporter's `diff`, `log`, `sum` and improper-integral forms.
- Done: `MathLayout` uses STIX Two Math's OpenType `MATH` constants for the
  axis, fraction shifts/gaps/rule, 70 %/55 % script scales, super/subscript
  shifts and radical gaps; a fraction inside a fraction steps down one script
  level.
- Done: `Text.Glyph` in the runtime reads a glyph outline by name with
  HarfBuzz (Pango resolves the font); radicals use the real `uni221A`/`.s1`/
  `.s2`/`.s3` variants, not a scaled or hand-drawn sign.
- Done: the MATH glyph assembly (base `s4`, `x` extender, top bar `t`) for
  radicals taller than `.s3` (`MathLayout.radicalAssembly`), with the drawn
  `pathRoot` as fallback.
- Remaining: a full MathML importer, Flatpak, DOCX or Mathcad import; LaTeX
  remains the interchange format.

### 6. Numerical edges

- Done: constraint solve's global search adds twelve deterministic Halton
  spread seeds (`Minerr.spreadSeeds`) beside the grid, and the active-set KKT
  polish holds active constraints and bounds; the penalty method is the
  starting path.  A constrained trigonometric least-squares block drops its
  largest equation residual from 0.15 to 0.065 by finding the basin between
  the grid lines.
- Done: the second index reduction compiles each constraint and explicit
  right-hand side once and computes the state Hessian sharing its diagonal
  points with the gradient (`2n² + 1` constraint values instead of `4n²`);
  the twice-reduced pendulum (5 states, 30 steps) takes 188 ms, was 849 ms.
- Done: nonlinear data fits (exponential, power, logistic) start from
  `Data.modelStarts` -- the data's own guess, deterministic spread starts and
  sign/rate variations -- and keep the lowest sum of squares; an exact fit
  stops at the first seed.  A noisy decreasing logistic table drops from sse
  31.9 to 8.41.
- Done: `minimize(f, vars, constraints…, guess)` and `maximize` return the
  optimal variable values with units declared by `x to m` and relations as
  constraints (`Optimize.js`); a deterministic multi-start augmented
  Lagrangian with BFGS is polished by a Newton KKT step on an independent
  active set, and `linprog(c, A, b, Aeq, beq, lb, ub)` is a two-phase
  simplex with Bland's rule.  `examples/optimization.mpaper` puts a tank,
  matched-load power with its curve and a production mix with its shadow
  price; `testOptimize`, `testLinprog` and `testOptimizationExample` cover
  the contract.
- Done: explicit numerical methods in the worked layer: `brent`
  (inverse quadratic/secant safeguarded by bisection in a bracket),
  `broyden([f, g, ...], [x, y, ...], [a, b, ...], n)` (square system,
  finite-difference initial Jacobian plus rank-one updates) and
  `neldermead(f, [x, y, ...], [a, b, ...], n)` (simplex minimization),
  each with a Show steps iteration table, formula card, Catalog entry,
  palette button and Spanish description; `testExplicitNumericalMethods`,
  `testStudentSteps` and `testWorkedOperations` cover them.
- Done: edge-case tests lock `minimize`/`maximize` (duplicate constraints, flat
  and unbounded objectives, strict bounds, affine and mismatched units,
  guesses and infeasible systems), `linprog` (free variables, negative
  right-hand sides, zero/duplicate rows, scale, fixed variables and
  infeasible/unbounded cases) and links (malformed fragments, bad schemes,
  linked-story slices and unplaced flow target headings).
- Done: spline boundary choices `lspline` (natural/linear ends),
  `pspline` (constant second derivative over the end intervals) and `cspline`
  (linear extrapolation of the second derivative at both ends, exact for a
  cubic) beside `cubicspline`, on the same point matrix, with coefficients
  and values in Show steps, formula cards, Catalog entries, palette buttons
  and Spanish descriptions; `testSplineBoundaryConditions`,
  `testWorkedOperations` and `testCatalog` cover them.

### 7. Ranges and indices (done)

**Goal:** tables of values and recurrences written the way a course writes
them, Mathcad's range variables on the paper's vectors.

Decided: a range is a vector (`1..5` is `[1 2 3 4 5]`), not an iteration
of its own; indices count from 1; an element is `v[i]`, drawn as a
subscript, because `v_0` is already a name with a literal subscript.

- Done (phase 1): `v[i]`, `M[i, j]` read, evaluated, drawn, typed in 2D,
  exported and imported back (`testIndex`, the `index` parity group and UI
  phase).
- Done (phase 2): ranges `1..5` and `0, 0.25..1` as columns; a formula
  that uses a range, by name, written or through a definition, worked out
  per value (a row per value is a table); an index and a function of
  vectors take the whole column (`testRanges`, the `range` parity group
  and UI phase).  An ordinary vector is not iterated: `v*v` keeps its
  meaning.
- Done (phase 3): definition by elements and recurrences, `y[1] := 1`,
  `y[i+1] := y[i] + h f(x[i], y[i])` over a range, in order
  (`testRecurrences`, the `recurrence` parity group and UI phase).  The
  acceptance holds: Euler by hand ends where `euler(…)` does, and
  `y[5] - euler(…) =` answers 0: a worked operation inside a formula is
  answered first (`Engine.workedInside`).
- Done (phase 4): an X-Y plot line `(x, y)` of two columns, a line
  through the points with a dot on each, or `points (x, y)` the dots
  (`testPlotColumns`).  The x range stays the plot's own.

**Acceptance:** Euler's method written by hand over a range gives the same
table as `euler(…)`.

### 8. Data as tables, fits as functions (done)

**Goal:** data is a table or a matrix of the paper, and what was the data
region's -- fits, their errors, bands, plots -- is formulas over it, as in
Mathcad and MATLAB.

Decided: an import is raw (no summary columns, a range chosen at import
time); it lands in a table or a matrix, the person's choice; a unit is one
more column, not a row of its own.

- Done: a table edited on the sheet as a spreadsheet; a name makes its
  numbers a matrix and each column of numbers a vector by its heading
  (`testTableNamed`, `testTableEdit`, UI phase `table`).
- Done: File > Import a table…, a dropped CSV/TSV/xlsx and pasted cells
  through one dialog with a range (`testImportRaw`, UI phase `xlsx`,
  `drop.sh`, `paste.sh`).
- Done: `polyfit`, `expfit`, `powerfit`, `logisticfit`, `regress` with
  `…c`, `…stat` and `…band` (`testFitFunctions`).
- Done: the data region is gone; the data template is a named table,
  `mean`/`stdev`/`median`, `polyfit` with its errors and band, and a 2D plot
  of the points and the line.  An element of a paper's vector (`c[2]`)
  compiles, so a fit is a plot's function.
- Done: `/` and `^` on a vector are cell by cell (`testVectorCells`), so
  the residuals are `y - f(x)`, a plot's points.
- Done: `histogram` and `box` kinds of a 2D plot's curve
  (`testPlotStatistics`); the legend's swatch follows the kind.
- Done: a plot's `palette` (warm, cool, mono) for its curves.
- Done: a table's Export as CSV or as an Excel workbook (`testTableExport`,
  UI phase `table`).
- Done: the matrix region is gone, as the data region went: a matrix is a
  formula, and what the region did is formulas over it (`testMatrixFormulas`:
  the linear algebra on a named matrix, complex eigenvalues, the residual
  of `linsolve`, `svd` and `svds`).
- Done: a plot's `fit` (the curve and its 95% band) and `errorbars` kinds,
  and a table's Plot the columns (`testPlotFitAndErrors`, UI phases
  `plot2d` and `table`).
- Done: an imported table remembers its file and Reloads it
  (`testImportRaw`, UI phase `xlsx`).
- Done: a plot's x range from the data (`xauto`, `Plane.dataXRange`), and a
  one-letter function drawn in math italic in a call, as `f(x) :=` draws it.
- Done: tables of thousands of rows evaluate in a fraction of the time (20,000
  rows of three columns: 7.5 s to 1.8 s) -- a long source is read once, a
  literal of numbers answers once, a table's own definitions are not spelled
  out (`testBigTable`).
- Done: a long table in linked frames (`Tabular.resolve`, `paginate`,
  `TableFrame`): the PDF no longer loses the rows past the page, the sheet
  edits through the frames, and an import that does not fit makes them
  (`testTableFrames`, UI phase `tableFrames`).
- Done: `examples/data-and-fits.mpaper`, all of the above on a cooling cup,
  a spring and two pendulums, its coffee table read from the CSV beside it
  (`testDataFitsExample`, the parity corpus, UI phase `example`).
- Done: data in 3D plots -- points of three vectors, a plane or quadratic
  fit drawn as its z = f(x, y) with residuals, the range from the data, and a
  table's Plot the columns in 3D (`testPlot3dData`, UI phase `plot3dData`).
- Done: the LaTeX and MathML exports keep a table's alignment, rules, name
  and cell looks (`Tabular.alignAt`, the sheet's rule) and describe the data
  and fits of plots; a coloured run in LaTeX is xcolor's `RGB` model, 0 to
  255, not `rgb`.

**Acceptance:** the data template rebuilt with a table, `polyfit` and a plot
says what the data region said.  (Holds.)

## Plan: the Análisis Matemático II exercise guide

A pass over a university exercise guide of Análisis Matemático II (twelve
units, about 330 items) and one of its finals, each kind of exercise tried
in the app, found what a student cannot do on the paper yet.  About 70 items
are theory and need nothing; the 3D figures and the iterated integrals (with
variable bounds, polar, cylindrical and spherical) are covered.  The rest,
ordered by what gives wrong answers silently first and then by the items a
gap blocks:

### A. Silent wrong answers (bugs)

- **A1. The limit as it is typed.** (done)  The palette, the LaTeX reader, the
  layout and MathML build `limit(f, x, a)`; Qalculate, the evaluator then,
  and the Catalog read `limit(f, a, x)`, so a limit typed with the palette
  came back unevaluated (about 50 items).  `MathAst.limitParts` tells the
  variable from the point (the bare symbol; when both are, the one in the
  body; else the order `limit(f, a, x)`), and the engine reads either
  order, the layout and MathML draw "lim x→a" from either; papers need no
  migration.  The palette keeps building `limit(f, x, a)`.
- **A2. A bound variable that is a unit or a constant.** (done; the same
  pass made a function's parameters Qalculate's \x, \y, …, since
  `q(a) := (1 + a / 2) ^ 2` gave q(2) = 1: `a ` followed by a space was the
  are.)  `diff(t^2, t)`
  read t as the tonne, `integrate(u^2, 0, 1, u)` and θ, φ, ρ failed (about
  60 items: every curve in t, surface in u, v, polar and spherical angle).
  The variable of `diff`, `integrate`, `limit`, `sum` and `product` that
  the paper did not define was renamed to a free single-letter unknown
  (`\t`) inside that call, and back in the result.  `integrate(f, x)` with
  a bare symbol is the antiderivative, not a lower bound.  Unknowns were
  shown without Qalculate's quotes ('t').  With Qalculate gone the calculus is
  GiAC's (`Symbolic`), and a single letter is a unit only where it is
  written as one (`testSingleLetters`).
- **A3. Holes in 2D plots.** (done)  A sample whose exact value is a surd
  (`√(3) ≈ 1.73`) becomes null; take its decimal.
- **A4. Free symbolic constants** (done, as symbols rather than a
  report: inside a calculus call a single letter the paper does not define
  is an unknown, unless the call writes a number with a unit) (a, h, R in an answer "in terms of R"):
  a name the paper uses as an unknown but Qalculate knew as a unit or a
  constant was reported in the region, with the way out.

### B. A richer 2D plot (about 75 items together) (done)

One plot region, a line per item, beside today's y = f(x):

- **B1. Parametric and polar curves**: `(x(t), y(t)), a <= t <= b` with
  arrows the way t runs; `r = f(θ), a <= θ <= b`.  (TP2, TP3, TP8, TP11; the
  final's semicircle.)
- **B2. Implicit curves and families**: `F(x, y) = G(x, y)`, and a family
  `x^2 + 4y^2 = C, C = 1, 2, 4`; `x = g(y)`.  Level sets as in `Scene3D`.
  (Orthogonal trajectories, families of curves: TP1, TP12.)
- **B3. Regions from inequalities**, shaded where all hold, with their
  boundary: the natural domain of a function, an integration region, a
  Green region.  (done; about 42 items, 14 asking for the drawing: TP2, TP8,
  TP9, TP11.)  The **Iterated integral** plot menu reads the bounds off the
  region (`RegionBounds`) in either order: each boundary equation is solved
  for the inner variable by GiAC, the outer critical values are the vertical
  edges and the meetings of boundary curves (including a quadratic's two
  branches), the feasible bands are found between them, and the exact sum of
  iterated integrals is inserted under the plot; an unbounded region or one
  whose boundaries cannot be solved is refused, not clipped to the range.
- **B4. Fields**: a direction or vector field `field (2y - x, x)` and field
  lines through chosen points, oriented, by the ODE code.  (TP12 13, TP1.)
- The plot keeps equal units on demand (a circle is round) and a y range.

### C. Vector calculus in math regions (about 40 items) (done)

- **C1.** `diff` and `integrate` on a vector, component by component.
- **C2.** A function defined by a derivative, `fx(x, y) := diff(f(x, y),
  x)`, evaluates at a point (today `fx(1, 3)` differentiates by 3).
- **C3.** Catalog functions: gradient, Jacobian, Hessian, divergence, curl,
  a two- and three-variable Taylor polynomial, the derivative at a point,
  the antiderivative; `dsolve` with its real argument order (y0, x0).

### D. ODEs solved in closed form (about 41 items; TP1 and TP12) (done)

Qalculate's `dsolve`, the evaluator then, did first order only, and answered
some wrongly without a word (TP1 07b gave 0).  `OdeSolve` solves it on the
tree, its algebra GiAC's now, after GiAC's own `desolve`;
`examples/odes.mpaper` has nine of the guide's exercises.

- **D1.** (done) Every closed-form answer checked by substituting it back;
  one that fails is reported, not shown.
- **D2.** (done) Linear with constant coefficients, any order: characteristic
  roots, undetermined coefficients for polynomial · exponential · sine and
  cosine right-hand sides, variation of parameters otherwise; initial
  values.
- **D3.** (done) First order: linear by an integrating factor, exact
  (μ(x), μ(y)), homogeneous, Bernoulli, separable; `diffeq(family, C)` the
  family's equation and `orthogonal(family, C)` its orthogonal
  trajectories.
- **D4.** (done) Linear systems with constant coefficients by the matrix
  exponential (Leonard's theorem), with a mass matrix B X' = A X + g.
- Out: higher order with variable coefficients (x y'' − 2y' = 0 by w = y'
  is written by hand), nonlinear above first order.

### The guide's worked examples (done)

The guide works fifteen examples with a computer algebra system beside its
units; `examples/guide-examples.mpaper` has them as exercises.  What they
needed: ∞ as a bound, complex logarithms of a real area written out, a
paper function (also by cases) in a plot's level curves, a 3D box whose z
is scaled when its range is lopsided, the family's equation and its
orthogonal trajectories, both branches of y² = 2(k − x), and an ODE region
run to both sides of x0.  Each exercise says how it is solved on the paper:
the menus, dialogs, fields and palette buttons that build it.  An answer in a free symbol (the integral
with the parameter a) is exact only, and a 3D plot draws a side panel only
when it has something for it: a projection needs the curve.

### E. Solve blocks for Lagrange (5–6 items) (done)

- Done: `pi` and `e` are accepted in guesses and bounds, and a seed where an
  equation is undefined is given up, not the block.
- Done: `Engine.nonlinearSeeds` gives 3 and 4 variables a 3×3×… grid (bounds or
  −1, 0, 1) and more variables 32 deterministic spread starts, so a Lagrange
  system in x, y and λ finds every constrained extremum; a guess in `find`
  still picks one root.
- Done: `minerr` starts from the guess and the other seeds, refines the best
  four basins as the penalty grows, keeps the best feasible minimum, and
  polishes its active inequalities with a KKT step (`x = 2` under `x <= 1` is
  now `x = 1` exactly; `x = 3, y = 0` under `x² + y² <= 4` is `x = 2, y = 0`).

### F. Smaller

Done: a piecewise 3D surface (`z = cases([...])` or `if(...)` directly in
the equation), critical points of a surface with `abs` or a cone's vertex
(pattern-search fallback when Newton fails, classified by sampling around
the point), and a radial surface's ring of stationary points (fitted as one
critical circle, drawn dashed and labelled, instead of dozens of points).

**Order:** A, then B (B1, B2, B3, B4), C, D, E, F.  Each step brings its
tests, its README and docs lines, and a page of exercises to
`examples/` that shows it.

## Testing strategy

Three layers:

1. **Pure library tests** in `tests/tests/MathPaperTest.js` for the document,
   Engine, AST/LaTeX, layout, edit operations, solve, ODE/DAE, data and
   matrices.
2. **Visual library tests** through `Drawing.Save` and a real PDF; no window,
   no interactive timing.
3. **Application checks** with `bintana check`; manual UI work on an isolated
   `Xvfb` with a real window manager, using `Dump()`, `Bounds()` and a probe
   capture before looking at a screenshot.

Every new behavior needs the effect, not a flag: a solver test asserts the
value and the error path; an editor test asserts the resulting linear source;
a PDF test reads the file back where the build has poppler.  `testExamplesHealth`
scans every shipped `examples/*.mpaper` for region errors, broken internal and
cross-paper links, chart and 2D plot layout errors, and a written PDF with
pages and content; 3D scenes stay in the examples' own tests.

## Risks

- **Units semantics.** `Numeric` checks dimensions on every operation, and a
  solver must not silently drop units either.  Refuse is better than a
  plausible wrong answer; a dimensional check is a prerequisite, not a
  polish item.
- **Two parsers.** `MathAst` (source) and `MathLatex` (display) overlap.  The
  source remains authoritative; never let the 2D view become the only copy.
- **GiAC's answers.** GiAC answers some calculus wrongly (giac-flow's
  KI-001, the antiderivative of x³ tan⁴(x), until upstream's fix the fork
  carries); every answer is checked with
  numbers (`SymbolicCheck`) and one that fails is refused.  The check is the
  guard: a calculus the check cannot sample yet is refused, not shown.
- **Fixed metrics.** STIX is assumed by the fixed table; a missing font
  changes appearance.  The desktop's resolution and text scale no longer do:
  every face on the page and the canvases is an absolute size.  Keep the
  Painter path exercised.
- **Local nonlinear roots.** Seeds and bounds are deterministic; they can miss
  a root.  Report that, do not call it a complete solve.
- **DAE index reduction.** Differentiating a constraint can change the
  conditioning and the consistent manifold; a reduction that cannot prove
  itself should be refused.
- **3D plot cost.** A scene takes a few hundred milliseconds compiled; it
  must stay a cached result, and nothing on the drawing side may evaluate
  text, or a redraw will freeze the window.  `Compiled` must keep `Numeric`'s
  meaning of every function it accepts; the corpus test
  (`testCompiledMatchesNumeric`) is the guard.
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
