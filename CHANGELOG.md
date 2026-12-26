# Changelog

## Unreleased

- **Edge cases locked for optimization and links.**  New tests cover
  duplicate and redundant constraints, flat and unbounded objectives, strict
  bounds, affine and mismatched units and guesses in `minimize`/`maximize`;
  free variables, negative right-hand sides, zero and duplicate rows, scaling,
  fixed variables and infeasible/unbounded programs in `linprog`; and
  malformed link fragments, invalid schemes, links in linked-story frames and
  an unplaced flow target's headings in link checking.
- **Every example checked whole.**  `testExamplesHealth` loads every
  `examples/*.mpaper`, evaluates its formulas, solves, ODEs and charts without
  an error, lays out every 2D plot, resolves every internal and cross-paper
  link, and writes a PDF with pages and content for each.
- **Spline boundary conditions.**  Besides the natural `cubicspline`,
  `lspline` (zero curvature at both ends), `pspline` (second derivative
  constant over the first and last intervals) and `cspline` (second
  derivative extrapolated linearly from the nearest interior knots, the
  not-a-knot cubic condition) interpolate the same point matrix with a
  piecewise cubic that is continuous through second derivatives.  Their
  coefficients and value appear in Show steps, each has a formula card,
  Catalog entry, palette button and Spanish description; `pspline` and
  `cspline` reproduce a quadratic through three points and `cspline` a cubic
  exactly.  `testSplineBoundaryConditions`, `testWorkedOperations` and
  `testCatalog` cover them; the Spanish catalogue has 3,126 entries.
- **Explicit numerical methods in the worked layer.**  `brent(f, a, b, n, x)`
  is Brent's bracketed root finder (inverse quadratic interpolation and
  secant safeguarded by bisection), `broyden([f, g, ...], [x, y, ...],
  [a, b, ...], n)` solves a square system from a finite-difference initial
  Jacobian with rank-one updates, and `neldermead(f, [x, y, ...], [a, b,
  ...], n)` minimizes a scalar function of several variables by a (n+1)
  simplex.  Each returns its value or vector, checks the result with
  numbers and shows its iteration table in Show steps, with a formula
  card, Catalog entry, palette button and Spanish description.
  `testExplicitNumericalMethods`, `testStudentSteps`,
  `testWorkedOperations` and `testCatalog` cover them; the Spanish
  catalogue has 3,120 entries.
- **Broken links are warnings.** `Document.linkProblems` checks every text
  region's links without changing the paper: an internal `#tag`, heading or
  `#page:N` that does not resolve, a relative `.mpaper` not beside the
  paper, a page or tag the target paper lacks, or an address that is not
  web, mail, tag or a paper.  View > Problems and the status count show the
  warnings (the parsed target papers are cached by modification time and
  size); `--check` prints `Warning:` lines but still exits 0 for a
  warning-only paper.  `testLinkProblems`, the `paperLinks` UI phase and
  `tests/check.sh` cover it; the Spanish catalogue has 3,114 entries.
- **Links between papers and Getting started.** A prose link can name
  another paper beside the current one: `[label](other.mpaper)`,
  `[label](other.mpaper#page:2)` or `[label](other.mpaper#tag)`.
  `Document.paperLink` parses the relative `.mpaper` path and fragment;
  Ctrl+click opens the sibling paper (a shipped example read-only) and
  lands on the page, tag or heading, with a missing paper or fragment
  reported in the status.  The Link dialog offers the tags and the papers
  beside the paper, validates the relative path and keeps web/mail links;
  PDF annotations stay limited to web, mail and internal links.  The new
  `examples/getting-started.mpaper` is a tutorial and map that evaluates
  and links every other example; it is first in **File > Examples** and the
  welcome page's **Open Getting started** door opens it read-only.
  `testPaperLinks`, `testGettingStartedExample` and the `paperLinks` UI
  phase cover it; the Spanish catalogue has 3,108 entries.
- **Optimization: `minimize`, `maximize` and `linprog`.**  `minimize(f,
  vars, constraints…, guess)` and `maximize` return the variable values at a
  local extremum, as a scalar or a vector matching `vars`; relations (`<=`,
  `<`, `>=`, `>`, `=`, chained bounds and relation vectors) constrain it, an
  optional guess starts the deterministic multi-start augmented Lagrangian
  (BFGS) and a Newton KKT polish holds active constraints (including a
  vertex with redundant bounds).  Variables declare units with `x to m`, so
  the objective and constraints are dimension-checked (`minimize(0.5*(100
  N/m)*x^2, x to m, x >= 1 m) =` is `1 m`); mismatched units, infeasibility
  and an unbounded objective are region errors.  `linprog(c, A, b, Aeq, beq,
  lb, ub)` solves linear programs with a two-phase simplex and Bland's rule
  (`A x <= b`, `Aeq x = beq`, optional bounds and `-∞`/`∞`; plain numbers
  only), with a result shaped like `c`.  The catalogue, palette group,
  Spanish catalogue (`3,101` entries), README and docs cover them;
  `testOptimize` and `testLinprog` evaluate values, units, errors, document
  round trips and PDF output.  `examples/optimization.mpaper` puts a tank
  with units, maximum power transfer and a linear-programming production
  mix with its shadow price beside a power curve; `testOptimizationExample`
  covers every formula and the PDF.
- **Controls on the sheet.** **Insert > Control…** or a scalar math
  definition's context menu **Add control…** links a **slider**, **stepper**
  or **check** to a scalar definition (`mass := 2 kg`).  The value stays in
  the definition's linear source with its unit, never in a second field:
  dragging, stepping or ticking rewrites it, recalculates formulas and Watch,
  and is one Undo step.  The dialog validates the range, step and current
  value; controls move and resize like other regions, display their label
  and state in PDF and export `name = value unit` in LaTeX/MathML; a
  read-only paper refuses presses and a protected definition is not changed.
  `testControls` and the `controls` UI phase cover it.
- **Watch: a fourth sidebar tab of live expressions.** **View > Watch**
  (`Ctrl+4`) or a math region's context menu **Watch** adds a name or
  expression to a list kept in `Settings` (`watches`), never in the
  `.mpaper`: the list survives papers and reloads.  The *Watch* tab sits
  beside Math, Pages and Properties and scrolls its field, hint and rows.
  The field autocompletes the paper's names and the catalogue's functions and
  units, and **Add selected formula** watches the formula selected on the
  sheet without typing.  Each pass evaluates the list in the worker against
  the paper's definitions (`Engine.watchValues`; `passMessage`/`workPass`
  carry it and the window's fallback does the same), and rows show the
  formatted value and units, errors in red, or dim old values until Calculate
  when automatic calculation is off.  Click an expression to go to its
  definition, `×` to stop watching.  `testWatchValues` and the `watch` UI
  phase cover it.
- **Loan cost example.** `examples/loan-cost.mpaper` develops one loan in
  four pages: the annuity payment and principal/interest shares, a doughnut
  of the 30-year bill, bar charts of total interest over 15/20/30 years and
  over 4–8% rates, and a solve block for the rate a 1,500 monthly budget
  allows.  `testLoanCostExample` checks the numbers, charts and PDF.
- **Bar and pie/doughnut charts.** A plot can be a bar chart (vertical or
  horizontal) or a pie/doughnut chart (`hole` 0–0.9) from a vector or column
  with optional comma-separated labels; a pie legend shows each label and
  its percentage.  One chart holds the plot alone (mixing or a second chart
  is refused), labels must match the values, and a pie refuses negative
  values or a zero total.  The plot dialog adds the chart fields and both
  templates (`bar`, `pie`), and the curve and description round-trip and
  exports include labels and the hole; `testPlotBarsPie` and the `charts`
  UI phase cover them.
- **Thermal radiation example.** `examples/thermal-radiation.mpaper` develops
  one topic, Planck's blackbody spectrum, on log-log axes: Planck's law, the
  Wien displacement law (with a solve block and its T⁵ peak scaling), the
  Stefan–Boltzmann integral and law, and the Rayleigh–Jeans and Wien limits,
  in four log-log figures.  `testThermalRadiationExample` evaluates every
  formula and draws every plot.
- **Named snapshots of tagged regions.** File > Export > Snapshots… keeps
  sets `{ name, targets: [tags], auto? }` in the paper: New from selection
  takes the selected regions' tags (an untagged selection asks for tags), the
  dialog edits the name, comma-separated tags and Export when saving, and
  Export now or saving an automatic set writes `<paper>-<set>-NN.png` beside
  the paper with the target's place as NN.  A missing tag is reported in the
  status without stopping the save or the other images; `testSnapshots` and
  the `snapshots` UI phase cover the round trip, auto export and delete.
- **Export the selection as PNG or PDF.** File > Export and the region's
  context menu crop the selected regions to their measured boxes (frames and
  padding included) with 4 points of white: PNG at 144 dpi or a one-page
  vector PDF.  A selection on one page writes the file asked for; across
  pages it writes `name-pN` beside it, without changing the paper.  The
  context and File items follow the selection (`updateSelectionCommands`),
  and `Pdf.selectionPages`/`selectionBitmap`/`writeSelectionPdf` are covered
  by `testSelectionExport` and the `selectionExport` UI phase.
- **Logarithmic axes in 2D plots.** A plot's settings have **log x** and
  **log y** (both for log-log); bounds and data must be positive, equal units
  is refused and a field says it needs linear axes.  The grid marks powers of
  ten (1, 2 and 5 on a narrow span), functions are sampled evenly in log x,
  and pan/zoom stay multiplicative.  `xlog`/`ylog` save in the region, appear
  in the plot's description and the LaTeX/MathML exports, and travel in the
  plane worker's key; `testPlotLogAxes` and the `plot2d` UI phase cover it.
- **Text editing: the caret and pointer follow the drawn glyphs at any zoom.**
  A click no longer turns into a one-character selection from pointer jitter
  (a 3 px drag threshold keeps the caret where it was clicked while a real
  drag still selects).  The text region layout lives in page points, but the
  painter hints glyphs at the zoomed face, so the caret had drifted a pixel
  or more along a line and appeared inside letters; `Pdf.textScreenCaret` and
  `Pdf.textScreenIndexAt` now measure the same line slices at the scaled face
  (`Pdf.scaledFont`), and plain text picks the gap pixel between the two
  outlines.  The selection highlight, the spell-check underlines, the Find
  highlight and the inline math popover use `Pdf.textScreenSelection` with
  the same metrics, and rich/bold/italic text takes the plain gap analysis
  with each character's glyph face.  The caret is one crisp blue column
  (`#3574e2`) verified on captured text across wrapped lines;
  `tests/ui.sh` phase `textCaret`.
- **Spell checking while editing prose.**  With the runtime's libspelling and
  an installed dictionary, Text > Check spelling as you type underlines
  misspelt prose words in red (inline `$…$` formulas are skipped) and a
  secondary click offers the dictionary's suggestions, Add to dictionary and
  Ignore; Text > Spelling language picks one of the installed dictionaries or
  follows the desktop's.  Both choices live in `Settings`, never in the paper,
  and the commands are disabled when no dictionary is installed.
- **Review spelling across the paper.**  Text > Review spelling… opens its own
  dialog listing every misspelt prose occurrence with page, region, context
  and the dictionary's suggestions: Go to region, Replace in one undo step,
  Add to dictionary or Ignore.  Inline formulas and generated contents are
  skipped; `tests/ui.sh` phase `spellReview` covers the flow.
- **Spanish diagnostics throughout the calculation layers.**  The parser and
  LaTeX reader, ODE/DAE solver, solve blocks and constraint solver, symbolic
  layer, linear algebra, region bounds, MathML reader, special functions,
  document errors and the remaining Engine warnings and answers now use
  `Locale.Text` (3,054 entries and 32 plurals in `po/es.po`); the `language`
  UI phase samples each layer.  The worked operations' own refusal prose
  remains English for now.
- **Units of your own, for every paper.**  Insert > Unit has New unit…,
  Edit… and Delete: a symbol, what it is worth, a name and a quantity, what
  it reads shown as it is typed, kept in the settings.  A preference (off by
  default) makes a saved paper carry the ones it uses, so it reads the same
  elsewhere; a carried unit wins over yours of its symbol, and opening the
  paper says when they differ.
- **A recalculation asked for during a pass is no longer lost.**  The
  window noted it and never read the note, so a change the regions do not
  show (a unit of your own) waited for the next edit.
- **Units a paper declares: `1 nudo := 1852 m/h`.**  Numbers and units,
  read as the catalogue's are; the unit is then one of the catalogue's in
  that paper (after a number, alone, in `to`, in Insert > Unit under its
  quantity).  A symbol already taken, of one letter or with digits, and a
  definition that is not numbers and units are its region's error.
- **Conversion to a unit the paper defines.**  After `nudo := 1852 m/h`,
  `v to nudo` is `12 nudo`, and `to legua/h` or `to legua^2` mix the paper's
  units with the catalogue's; a dimension that does not match is an error.
- **Loose ends.**  A worked operation inside a larger formula is answered
  first (`y[5] - euler(…) =` is 0, `2*ttest(data, 5)[2] =` doubles the
  p-value, every digit right).  A test's row has the paper's digits, not
  twelve.  Home and End go to a formula's first and last place.  With
  automatic calculation, an edited formula no longer shows the answer of
  the formula it was until its pass arrives.  `errorprop` no longer warns
  that its own variables are kept as symbols.  The worked tour and the
  parametric-surfaces example show code as bold names and inline math, not
  literal backticks.
- **Plots of columns: `(x, y)` and `points (x, y)`.**  A plot line of two
  of the paper's columns -- ranges, vectors, a vector defined by its
  elements -- draws a line through the points with a dot on each, or the
  dots alone, beside any other curve: Euler's method by hand next to the
  exact solution.
- **Vectors defined element by element, and recurrences.**  `y[1] := 1`
  and `y[i + 1] := y[i] + h*(x[i] + y[i])` over `i := 1..4` define y in
  the paper's order, each element reading those before it: Euler's method
  by hand ends where `euler(…)` does, and `F[n] := F[n - 1] + F[n - 2]`
  gives Fibonacci's numbers.  In 2D, `]` closes the index and `:` defines
  the element.  A missing element, one used before it is defined and a
  matrix element are errors that say so.
- **Ranges: `1..5` and `0, 0.25..1`.**  A range is a column of values; a
  formula that uses one is worked out once per value, so `f(x) =` is a
  table of values and `[x, f(x)] =` a two-column table, and a definition
  that uses one (`y := x^2`) is a range of its own.  An index and a
  function of vectors take the whole column (`x[2]`, `mean(x^2)`).  In 2D
  `..` opens a range and `,` writes its step.  A zero step, a step away
  from the end, ranges of two lengths in one formula and more than 10,000
  values are errors that say so.
- **Elements of vectors and matrices: `v[i]` and `M[i, j]`.**  Counted
  from 1, drawn as a subscript, typed in 2D with `[` after the name (`,`
  for the column, `]` to close).  An index outside the vector, one that is
  not a whole number, one index on a matrix and an index of a name with no
  value are errors that say so.  `a[3]` of `a := [p, q, 7]` is 7.  The
  first step of ranges (`1..5`), element-wise functions and recurrences,
  which come next.
- **Multiple integrals in polar, cylindrical and spherical coordinates.**
  `multiintegrate(f, [θ, 0, π/2], [r, 0, 2], polar)` puts x = r cos θ,
  y = r sin θ into f and multiplies by the Jacobian r; `cylindrical` adds z
  and `spherical` integrates over ρ, θ, φ with ρ² sin φ (φ from the +z
  axis).  Show steps lists the coordinates and the Jacobian, and the
  formula card names the system.  The volume between z = √(x² + y²) and
  z = 6 − x² − y² over the first quadrant is now one line, written as the
  exercise states it, and answers 8π/3.
- **A negative worked answer is shown.**  `studenttquantile(0.01, 30)` and
  every other worked operation whose single number is negative answered
  *could not be written*: `Worked.numericNumberTree` wrote −2.46 as a number
  whose text starts with a minus, which the paper's formatter does not
  read.  The parity corpus now judges the statistics and numerical
  operations against mpmath (37 cases, all right).
- **A letter in a formula GiAC writes out is read as the paper reads it.**
  `cos(5*t) =`, `k(t) := 2t` then `k(t) =`, and `X(t) := dsolve(…)` then
  `X(t) =` answered *the paper does not work this out*: the symbolic path
  took any `number * t` for tonnes, and a function's body for its own text.
  Now `5 * t` and a parameter are the name, as on the numeric path, and only
  `5 t` written after its number is the unit (`testLettersInFormulas`).
- **Spanish catalogue: Engine, Numeric and Units diagnostic sentences.**
  Their error templates go through `Locale.Text` with `{0}` placeholders, so
  region errors such as division by zero, unknown names, unit mismatches and
  numeric domain errors follow the desktop language.  `po/es.po` grows to
  1,835 entries and 26 plural forms; the `language` UI phase checks a numeric
  diagnostic too.  Lower-level parser, ODE, solve-block and symbolic
  diagnostics remain as the final optional layer.
- **Spanish catalogue: unit names and calculation summaries.**  Every unit
  name and quantity from `UnitCatalog` (including prefixed and compound
  forms) and `Catalog.help`'s unit line now follow the locale, and the
  data-chart labels, data summaries, plot empty states and matrix summaries
  in `lib/mathpaper` use `Locale.Text`.  `po/es.po` grows to 1,696 entries
  and 26 plural forms; the `language` UI phase checks a unit name, a
  prefixed unit, unit hover help and a data summary.  Engine/Numeric
  diagnostic sentences remain as the last optional layer.
- **Spanish catalogue: function descriptions and the math palette.**  The
  `Catalog` function categories and descriptions and the palette group names
  and button tips now use `Locale.Text`, so Insert > Function, the sidebar
  palette and hover help follow the desktop language.  `po/es.po` grows to
  1,497 entries and 26 plural forms; the `language` UI phase checks a catalog
  description and a palette group too.  Unit names and quantities from
  `UnitCatalog`, and analysis/result summaries from the calculation library,
  are the remaining English prose.
- **Spanish catalogue, third part: dynamic status, menus and plurals.**  All
  remaining status-bar messages, context menus, tooltips, history labels and
  dialogs built in JavaScript now go through `Locale.Text` or
  `Locale.Plural` with placeholders and 26 plural entries in `po/es.po`
  (1,325 entries).  That includes layout, format, page, guide, find/replace,
  region, snippet, plot, steps and facts messages, the context menus and
  their dynamic labels, the title/status bar composition, and the code-built
  options and hints around the dialogs.  Library-provided prose (palette
  descriptions, analysis/result summaries and unit/catalog descriptions)
  stays English for now.  The `language` UI phase checks a dynamic status and
  a plural form too.
- **Spanish catalogue, second part.**  `po/es.po` now covers every declared
  form and its menus and dialogs: the region editors and settings
  (Data, Matrix, Solve, ODE, Plot, Plot3D, Image, Table, Link, Tag, styles,
  snippets, guides, insert function/unit, result format, show steps and What
  is this?), 911 messages in all, plus the code-built titles and labels around
  those forms (localized Plot curve controls, equation style labels, list
  items and hints).  Remaining English is limited to dynamic status messages
  and labels built directly in JS; the `language` UI phase and the full suite
  stay green.
- **Spanish catalogue, first part.**  `po/es.po` now translates the main
  window and its menus, toolbar, format bar and welcome page, the formula and
  text editor forms, Preferences, Document properties, Borders and shading
  and the Help > Keyboard shortcuts sheet (with its section prose wrapped in
  `Locale.Text`), plus the messages already using `Locale.Text` or
  `Message.*`.  Other region forms and dynamic status messages still fall
  back to English.  The suite forces `LANGUAGE=C` for its English assertions,
  and the `language` UI phase switches `Locale.Current` to `es` to check both
  `Locale.Text` and a form built from the catalogue.
- **Accessibility and shortcut-sheet follow-up.**  The formula canvas and the
  palette filter carry accessible names, a focused Pages thumbnail draws an
  inner focus ring, and Help > Keyboard shortcuts now lists `Ctrl+3`, image
  crop, formula selection/drag/subscript keys and all undo/redo spellings.
  The README stays text-first with no screenshot; the `commands` UI phase
  checks the shortcut sheet.
- **The formula editor takes composed text, and Pages/Properties work from
  the keyboard and a reader.**  The 2D canvas has `InputMethod` on:
  `TextInput` delivers dead-key accents and composed characters as one
  symbol (operators and `\` are mapped back to the keys their editor
  expects), `Preedit` is drawn underlined at the caret while a composition is
  open, and `SetCaret` places the input method's candidate window.  Pages
  thumbnails take keyboard focus with an accessible page name and go to the
  page on Return or Space; the page tool buttons are tabbable and named.
  Properties captions use `Label.For` and give their controls an accessible
  name (an existing explicit name is kept).  The shortcut sheet now says any
  edge or corner handle resizes.  Covered by `typing.sh`'s dead-key formula
  and the `inline`, `pagesOps` and `framePanel` UI phases.
- **Resize edges stay on the page, meet the grid, and plot exports name their
  settings.**  A sheet resize clamps its left/top to zero and its right/bottom
  to the page, and `Document.snapEdge` now considers the squared paper and
  baseline grid under the same `Snap` switch as dragging (without drawing a
  guide line for a grid snap).  New tables start with localized *Column 1 /
  Column 2* headers, and `Plot.description` feeds LaTeX and MathML with the
  saved y range, equal scale, pi marks, labels, axis names, curve colours/
  styles/widths and legend.  Covered by `testGuidesAndSnap`, `testPlotFormat`
  and the `guides`/`regions` UI phases.
- **PDF export runs outside the window, and data charts cache their fit.**
  `PaperFiles.pdf` writes the document JSON to the cache and starts the sibling
  core `bintana` with a small `main` helper project (`mathpaper`, `giacflow?`)
  through `Exec.Run`; the child evaluates and writes the PDF, reports pages or
  errors on exit, and the window stays responsive while it works (falling back
  to `Pdf.write` on the window's thread when no sibling core is available).
  `Data.chartModel`, `Data.series` and `Data.diagnostics` keep parsed columns,
  fits and the covariance inverse across repaints, so confidence/prediction
  bands invert the fit once instead of once per sample.  Covered by the
  `document` UI phase and `testData`.
- **One SI prefix table, and comma lists that respect expressions.**  `MathAst`,
  `MathLayout`, `Latex` and `Units` now share `Units.isUnit` for every SI
  prefix, so `hPa`, `fPa`, `fm` and `zPa` typeset and export as units.
  `Scene3D` points, level values and gradients use the bracket-aware splitter
  (`atan2(1, 2)` or `root(8, 3)` is one value), and solve `guess`/`bounds`
  split at top-level commas: parenthesized expressions keep their commas and
  decimal-comma bounds (`x: 1,5..2,5, y: 0,5..1,5`) parse as two bounds while
  plain decimal commas in `readNumber` are no longer mistaken inside calls.
  Covered by `testUnitStyle`, `testSolveBlock` and `testPlot3DOpenStretch`.
- **The format bar scrolls instead of widening the window.**  Its controls now
  sit in a horizontal `Scroller` (`FormatBar`/`FormatRow`); showing the eight
  multi-selection alignment and distribution buttons no longer grows the
  window's minimum width past the screen, which used to shift the sheet
  sideways and make clicks land elsewhere.  Covered by `regionTools` and the
  `multiselect.sh` gestures.
- **Paper and editor correctness fixes.**  `+`, `-`, `=` and keypad zoom keys
  reach the sheet by their keysym names; changing text style or alignment
  while prose is edited marks the paper dirty and updates the title;
  `History.record()` keeps `currentState` in step with later commits, and
  `finishSheetEdit(quiet)` forwards the quiet flag so Ctrl+Enter folds a typing
  burst and its split into one Undo step.  Cut copies every unlocked selected
  region before deleting the selection; Find & Replace skips protected
  regions; View toggles and format-bar mutations refuse a read-only example;
  settings dialogs leave a clean paper clean when OK changes nothing;
  Auto calculation persists in Preferences; Document properties and Text
  styles keep the selection across their rebuild; Insert > Table opens one
  settings dialog; and moving past an edited region scrolls at the current
  zoom using the view height and bottom margin.  Covered by the updated
  `History`, `ReplaceText`, and `ui` tests (`document`, `commands`, `example`,
  `preferences`, `regions`, `storyStyle` and `framePanel` phases).
- **Calculation library fixes.**  Planar plots validate their range before the
  plane draws; two-ended ODEs convert both `x1` ends to `x0`'s unit before
  splitting steps and saving `xmin`/`xmax`; nonlinear diagnostics stop on a
  singular normal matrix instead of crashing over a valid result; 3D plot
  caches name definitions used by `G` cuts and tangent points; QR, SVD and
  Gaussian solve scale their tolerances to the matrix (tiny matrices stay
  solvable); nonlinear fit failures report point count, positivity or
  convergence instead of always blaming positive data; typing a letter inside
  a number makes an implicit product (`1 x 23`) and the duplicate `contains`
  is gone; and LaTeX/MathML exports keep assignment left sides, `to`
  conversions, rich titles/headings and `mode: minerr`.  Covered by the
  `History`, `PlotRangeValidation`, `OdeUnits`, `SolveNonlinearDiagnostics`,
  `GuidesAndSnap`, `Matrix`, `Data`, `MathEdit`, `LatexResult` and `Mathml`
  tests.
- **Every resizable region gets eight resize handles.**  Text, plots,
  separators, 3D plots and images now show handles on all four edges and
  corners (`SheetGeometry.sheetHandlePoints`), not only images; auto-height
  text keeps the four corners and left/right edges because its height follows
  the wrapped text, while fixed-height text and linked frames before the last
  show all eight.  Resizing any side or corner snaps through
  `Document.snapEdge` to that side's margin, the other regions' matching
  edges and guides on its axis (`snapRight` remains the right-edge wrapper),
  including top/bottom snapping for fixed-height text.  Fixed-height
  standalone text now accepts vertical resizing too.  Covered by `snapEdge`
  in `testGuidesAndSnap`, eight plot handles in `commands`, and corner/edge
  handles, left snap and fixed-height bottom snap in `guides`.  A separator
  can shrink vertically down to 8 points instead of stopping at the
  60-point minimum used for plots and frames.
- **Frames snap by their visible outer border.**  A region with a frame now
  expands its snap box by `Document.frameOutsets` (padding plus half each
  present side's stroke width) and other regions are measured by
  `SheetGeometry.outerRect`, both when dragging and when snapping resized
  edges.  The border now meets guides, margins and other frames instead of
  protruding past them by the padding.  Covered by `Document.frameOutsets` in
  `testRegionStyles` and all three built-in frame styles plus right-edge
  resize in the `guides` UI phase.
- **Paste at the clicked sheet point.**  Pasting a region or a page now
  lands where the pointer last clicked on the sheet — a left click on a
  blank spot (the insertion crosshair) or the right-click point that opened
  the context menu — instead of always appearing below the original.
  Multi-region pastes keep their relative layout, stay on the clicked page
  and are clamped to the page; without a click the old offset fallback
  remains.  `SheetSession.pointer` records the sheet click,
  `PaperRegions.pasteTarget`/`placePasted` do the placement, covered by the
  `regions` UI phase.
- **Move or duplicate guides from the sheet.**  Double-clicking a visible
  guide line opens `GuideForm`: choose **Move** or **Duplicate** and
  **Absolute** (mm from the left/top edge) or **Relative** (offset in mm,
  negative left/up), with the value live and the guide kept on the page.
  OK is one undo step; hidden guides are not hit.  `SheetGeometry.guideAt`/
  `PaperMenus.openGuideDialog` implement it, covered by the extended `guides`
  UI phase.
- **Borders and text style are independent.**  **Borders and shading** now
  edits and saves only the frame (borders, fill, padding); its reusable
  region styles are **frame styles** only, with no `textStyle` or `align`.
  The format bar combo is **Frame** and applies only the frame; its **No
  frame** option clears borders, fill and padding without touching text
  style (a manual frame with no saved match shows as *(custom)*).  The context
  menu says **Apply frame style**; the format painter copies only the frame.
  Text style and alignment remain in their own toolbar/Text controls and
  story-wide propagation, and applying a frame style never changes them.
  Covered by the updated `testRegionStyles`, `regionTools` and
  `regionStyles` phases.
- **Top toolbar grouped and deduplicated.**  The toolbar now reads left to
  right as **File** (new/open/save/PDF), **Edit** (copy/paste/undo/redo/find),
  **Insert** (math/text/plot/data/matrix/solve/ODE/new page), then after the
  expanding spacer **Calculate/Auto**, **Zoom** and **Sidebar**.  The
  duplicate `f(x)` and `kg` buttons were removed: Insert function and unit
  remain in the Insert menu and the sidebar palette (and the matrix popover
  anchors under the matrix toolbar button when the sidebar is hidden).
  Covered by the new `toolbar` UI phase.
- **Format bar grouped by scope.**  The format bar now puts the whole-region
  text controls first (**FmtStyle** and the four alignment buttons), then a
  separator and the selection controls (bold, italic, underline, strike,
  super/subscript, lists, inline math, color, highlight and link), followed
  by result format/precision and the frame style and alignment buttons.
  Tooltips name the scope (*whole region* vs *selected text*).  Covered by
  the `storyStyle` UI phase.
- **Story style and alignment follow the whole story.**  Changing the text
  style or alignment of any frame in a linked story now updates every frame
  of that story, whether done from the format bar, the context menu's text
  alignment or the editor controls; standalone frames are unchanged.
  `TextFlow.setStoryStyle`/`setStoryAlign` implement it, and linking/joining
  stories unifies all frames.  Covered by `testStoryStyleShared` and the new
  `storyStyle` UI phase.
- **Horizontal scrolling when zoomed in.**  The sheet's `Scroll` scroller now
  allows both axes (`Scrollbars: "Both"`), so zooming a page wider than the
  view shows a horizontal scrollbar and keeps the window size instead of
  growing the window; zooming back drops the range.  Covered by the
  `zoomScroll` UI phase.
- **Optional page-numbering start.**  `Document properties` adds
  `pageNumberFrom` (1–9999, default 1) and `pageNumberStart` (0–9999, default
  1): numbering can start on page 3 with number 1, and `{pages}` becomes the
  last page's number (6 on an 8-page paper starting on page 3 at 1).  Pages
  before `pageNumberFrom` are unnumbered, so header, footer, watermark and
  repeated text that use `{page}` or `{pages}` are skipped there while
  title-only text stays; the header rule is skipped with its header.
  Covered by `testPageNumberStart` and the `document` UI phase.
- **Highlight the other frames of a story.**  Whenever a linked text frame
  is selected or being edited in place, every other frame of the same story
  gets a subtle dashed blue highlight on the sheet (no label or badge); the
  selected or edited frame keeps its own stronger box, and a standalone
  frame has no highlight.  The highlight is screen-only and clears when the
  selection or editor moves elsewhere.  `SheetView.storyHighlightIndices`/
  `drawStoryHighlight` implement it, covered by the extended `textflow` UI
  phase.
- **Join text frames.**  With two or more text frames selected
  (Shift+click), the context menu's **Text > Join frames** concatenates their
  stories into one manual chain in reading order (page, y, x): the first
  frame keeps the whole text and the others become its continuations, with
  one undo step.  Rich/plain text converts to the head's form and a newline
  separates two stories only when neither side already has one.  Frames from
  the same story, titles, a table of contents and locked frames are refused.
  Covered by `testJoinTextFrames` and the extended `textflow` UI phase.
- **Repeat a region on the following pages, with an optional end.**  The
  context menu's **Repeat on following pages** toggles a display-only
  `repeat: true` flag: a region on page 2 shows on pages 2, 3, … and never
  before its own page, so a logo, rule or custom footer simply starts where
  it is placed.  When on, the **Properties** tab shows **Until page**
  (`repeatUntilPage`, 1–9999; 0 = last page) to stop it on a chosen page.
  Pages where it does not appear do not draw or snap to it, and the status
  reads *repeats on following pages* or *repeats through page N*.  Covered
  by `testRepeatFollowingPages` and the extended `repeatPage` UI phase.
- **Snap to repeated regions.**  A region repeated on following pages is a
  snap target on every page where it appears (`SheetGeometry.snapContext`
  copies its rectangle to the page being edited), and the status bar marks
  the selected repeated region.  Covered by the extended `repeatPage` UI
  phase.
- **Header and footer start pages.**  `Document properties` now edits
  `headerFromPage` and `footerFromPage` separately (1–9999, default 1).
  Pages before a start omit that element (and the header's rule with the
  header): a cover (page 1), a blank page (2) or front matter can come before
  an index whose footer starts on page 3 while the header starts on content
  page 4.  Page numbers stay physical (`{page}` is the sheet number and
  `{pages}` the total) and watermark and repeated regions stay independent.
  Covered by `testHeaderFooterPages` and the `document` UI phase.
- **Show/hide guides and whole-story region copy/duplicate.**  **View >
  Guides > Show guides** toggles `guidesVisible`; hidden guides are not drawn
  and do not snap.  **Duplicate** and **Copy this region** on any text frame
  (including a continuation frame) copy the whole story from its head into an
  independent standalone text region; editing the copy never edits the
  original story.  Covered by `testGuidesAndSnap`, `guides`, `framePanel` and
  `storyDup`.
- **Custom guides, baseline grid and per-source snapping.**  A paper keeps
  `guides` (`{ axis, at }` in points), `baselineGrid` (`{ show, step }`) and
  `snap` (`{ margins, objects, grid, guides }`).  **View > Guides** toggles
  the screen-only baseline grid, adds a vertical or horizontal guide at a
  millimetre position, and clears guides; **Guides settings…** opens a compact
  `GuidesForm` to edit the baseline step and remove individual guides;
  **View > Snap** switches margins, regions, grid-and-baseline and guides
  independently.  `Document.snapMove`
  and `snapRight` snap edges to custom guides, and the baseline grid adds
  horizontal candidates; `SheetView` draws guides as dashed cyan lines and
  the baseline grid faintly inside the margins; neither prints.  Covered by
  `testGuidesAndSnap` and the `guides` UI phase.
- **Page operations in the Pages tab.**  Each page thumbnail now has compact
  **Before** / **After** (insert a blank page there), **↑** / **↓** (move the
  page), **⧉** (duplicate the page with its regions) and, for an empty page,
  **×** (remove it).  `Document.movePage` reorders `pages` and renumbers every
  region's `page`; `PaperRegions.duplicatePage` clones the page's non-pagebreak
  regions, copying each text frame's visible slice as a standalone story and
  dropping tags, locks, groups and links from the copy.  Covered by
  `testPagesAndStories` and the `pagesOps` UI phase.
- **Text frame inset, fixed height and overflow.**  A text frame may carry
  `inset: { top, right, bottom, left }` in points: the column narrows and the
  text draws, measures and maps its caret/selection inside the padding.
  `heightMode: "fixed"` keeps a frame's height (by default standalone and the
  last frame grow with their text); when a fixed frame cannot hold all its
  story, `TextFlow` slices what fits and records `overflow`, the sheet shows
  the red **+** (`SheetView.drawOverset`) and the status/Problems report
  *text does not fit this frame*.  `valign: "middle"|"bottom"` places short
  text inside a fixed-height frame.  The **Properties** tab edits the four
  inset sides in millimetres, toggles **Auto height**, and picks the vertical
  alignment; frame keys stay out of evaluation.  Covered by
  `testTextFrameOptions`, `framePanel` and `textflow`.
- **A Properties sidebar tab for the selected frame.**  **View > Properties**
  (`Ctrl+3`) opens a third sidebar tab: its page and X/Y/width/height in
  millimetres are editable (height only where the frame has its own height,
  not where it follows its content); for a text frame it reports the story
  id, `frame N of M` and character count, and offers **Separate from previous
  region** and **Stop continuation**.  `PaperProperties.js` builds and updates
  the controls from the selection.  Covered by the `framePanel` UI phase and
  the extended `textflow` phase.
- **Ctrl+Enter while editing splits a text story into a new frame.**  The
  caret cuts the story model: the current frame keeps the text before it and
  is sized to those lines; a new frame of the same story takes the rest,
  placed below on the same page or at the next page, and the editor reopens
  at the start of the new frame.  A caret inside a paragraph inserts a newline
  at the cut; a caret at a paragraph or frame boundary keeps the text
  unchanged.  The new frame links into the chain with `id`/`next` and keeps
  the story (`TextFlow` slices remain exact).  The editor stops quietly before
  the split so a pending typing burst and the split are one undo step
  (`finishSheetEdit(quiet)`).  The context menu's **Continue in** target
  picker and the Properties panel's target chooser were removed: split while
  editing instead; **Separate from previous region** and **Stop continuation**
  remain.  Covered by the rewritten `textflow` UI phase and the mid-paragraph
  split + single Undo in `framePanel`.
- **The top margin is the one content line.**  `Document.contentTop` is now
  `margins.top` (no hidden 10 pt offset under the header rule): every region,
  title included, starts on the visible top margin line when placed or
  flowed, and `Document.snapMove` has a single top-margin candidate for all
  regions.  Old files keep their stored coordinates; the migration only
  affects flow-placed papers and new regions.
- **Explicit pages and text stories in the document model.**  A paper now
  keeps a `pages` list (`{ id }` in order) and a `stories` list
  (`{ id, source, rich }`); every text frame names its story with `story`, and
  a linked chain shares its head's story.  `Document.syncStories` keeps the
  legacy head `source`/`rich` fields in step and drops unused stories, so old
  files still open and exports keep working.  **Insert > New page** appends an
  explicit page and leaves the insertion crosshair on it (no hidden
  `pagebreak` region), `Document.addPage`/`removePage` shift later regions'
  page numbers, and the Pages tab offers **Remove page** for an empty page.
  Old flow `pagebreak` regions and geometry anchors are still read and pruned.
  Covered by `testPagesAndStories`, the updated `pagebreak` UI phase and
  `pages.sh`.
- **An unreadable formula can be edited again, and is never saved invalid.**
  A formula left with an unfinished operator (`x ^ 2 * 2 * `) failed to parse,
  and double-clicking it did nothing, so the error could not be corrected on
  the sheet.  `SheetEditor.startSheetEdit` now opens the linear source box for
  a source `MathAst` cannot read (preview hidden, Enter or clicking away
  commits it); once it parses, double-click returns to the 2D editor.  An
  unfinished draft stays in the editor: `MathRegion.syncFromAst`/`Input_Change`
  keep the last valid source in the document and history, closing the editor
  or saving warns (`SheetEditor.editingProblem`) and keeps the editor open,
  and autosave skips the draft.  Covered by the `badFormula` UI phase.
- **Snippets, separators, protected regions and a default result format.**
  **Region > Save selection as snippet…** and the region context menu save the
  selected regions under a name and optional description in Settings;
  **Insert > Snippet…** searches, inserts at the crosshair (or under the last
  region), preserves relative placement, and deletes snippets.  The new
  `Snippets` library module normalizes fragments (dropping tags, groups,
  locks, contents flags and results) and `PaperSnippets` places them as
  ordinary regions; the manager is `SnippetForm` and the naming dialog is
  `SnippetSaveForm`.  **Insert > Separator** adds a horizontal rule region
  (16 pt in flow, draggable/resizable, drawn by the sheet and PDF, `\rule`
  in LaTeX and `<hr>` in MathML).  Any region's context menu offers **Protect
  region**: a protected region refuses in-place editing, settings, dragging,
  resizing, deletion, formatting, cropping and tag changes, shows *protected*
  in the status, and is stored as `locked: true` without invalidating its
  result; **Unprotect region** restores editing.  **Edit > Preferences** adds
  an optional **default result format** for new math regions (mode, places,
  exponent threshold, trailing zeros), saved in Settings as
  `defaultResultFormat` and applied when a new formula region is created.
  Covered by `testSeparator`, `testLockedRegion`, `testSnippets`, the
  extended `testRegionKinds`/`testParseFuzz` and the `preferences`, `regions`
  and `snippets` UI phases.
- **Keyboard decimal and argument separator preferences.**  **Edit >
  Preferences > Keyboard** chooses the decimal symbol (`.` or `,`) and the
  function argument separator (`,` or `;`); a decimal comma automatically
  selects `;` for arguments.  The sheet maps the main keyboard's comma and
  semicolon keys, and always maps the numeric keypad's `KP_Decimal` and
  `KP_Separator`, to canonical source; MathLayout draws numbers and call
  separators with the chosen symbols, and typing the argument separator
  inside a call starts another argument (`MathEditUI.addArgument`).  The
  `.mpaper` file remains canonical (`.` decimals, `,` arguments).  The new
  `MathSyntax` library module holds the symbols and key mapping; `testSyntaxPreferences` and the `syntax` UI phase cover the preference, keypad
  decimal, typing `f(1,5; 2,5)` into canonical `f(1.5, 2.5) =`, and its
  display layout.
- **Menu bar reorganized.**  Text formatting and alignment moved to a new
  **Text** menu, and region layout (copy/paste format, crop, tag, align and
  distribute, separate, group/ungroup, stacking) to a new **Region** menu;
  **Format** now holds only borders and shading plus the result, plot and
  equation format dialogs.  Every command and item name is unchanged.
  The duplicate **Help > Function reference…** entry was also removed;
  **Insert > Function…** remains the function catalogue and inserter.
- **The region context menu is organized into submenus.**  The top keeps the
  immediate actions (edit/settings, Show steps, What is this?, copy result)
  and the rest follows the menu bar's grouping: **Formula** (result format,
  display only, linear source, LaTeX/MathML import, conversion, pick for
  copy and matrix/function tools), **Text** (text styles, character format,
  lists, color and alignment), **Format** (borders/shading, region format
  copy/paste and region styles), **Align nearby regions** / **Align and
  distribute regions**, and **Region** (tag, move to page, save snippet,
  protect).  Copy, duplicate and delete stay at the bottom.  Every action
  and menu item name is unchanged, just nested.
- **New page is visible and becomes the page's content.**  **Insert > New
  page** (and the toolbar button) adds a blank page after the last one and
  draws it as a dashed **New page** marker at the top of the page while it is
  empty; the marker can be clicked and selected, its context menu and Delete
  remove the empty page, and the status says *click or type to insert*.
  Inserting it always targets the page after the last one (ignoring a
  crosshair on another page) and leaves the insertion crosshair below the
  marker.  Once a region lands on the page, `Document.prunePageAnchors`
  drops the `pagebreak` anchor: the page is kept by the region's own `page`,
  so there is nothing to clean up afterwards.  `Latex.document` now emits
  `\newpage` when the geometry changes page, so removing the anchor does not
  lose the page break in LaTeX; the PDF still omits the marker.  The file
  format keeps `pagebreak` for flow documents.  Covered by the extended
  `testPageBreak` and the `pagebreak` UI phase.
- **A text region can continue in another text region.**  A text frame's
  story is stored once and linked frames share it; the first frame shows the
  lines that fit and only the last frame grows.  The fixed frame before the
  last can be resized in height and width like a placed box, so the person
  chooses how many lines it holds.  This works across pages or side-by-side
  columns and is a manual split (**Ctrl+Enter** while editing, see above),
  not an automatic page break.  Editing either frame
  edits the whole story, caret/selection offsets map through the frame window
  and typing past the end of a frame moves the editor to the next one; rich
  marks, inline math and links continue unchanged.  **Separate from previous
  region** and **Stop continuation** split the story, deleting a frame heals
  the chain, and copied pasted/snippeted frames drop their link fields.  The
  new `TextFlow` library module resolves the chains (`Rich.slice`,
  `Pdf.textFitOffset`), while `Pdf`/`Latex`/`Mathml` draw the story once and
  export the geometry page break.  The chain caches its key, parsed model and
  whole-block layout, finds the cut with one `Text.IndexAt` query per partial
  block, and reuses each frame's layout between fitting and drawing, so
  resizing or typing in a long story stays responsive.  Covered by
  `testTextFlow` and the `textflow` UI phase.
- **Region formatting tools.**  Borders and shading now previews live on the
  sheet (Cancel restores, OK is one undo step), adds a **padding** field
  (`frame.padding`, 0–24 pt around the content), preset buttons (Highlighted
  box, Bottom line, Fill only, Clear) and custom **regionStyles** saved with
  the paper beside three built-ins (Title highlight, Note highlight, Code
  block).  The format bar's **Region** combo and the context menu's **Apply
  region style** submenu apply a complete style (frame plus prose text style
  and alignment); **Copy region format** / **Paste region format**
  (Ctrl+Shift+C/V) repeat it on other regions.  The format bar shows compact
  alignment/distribution buttons for a multi-selection, and the status bar
  names the selected count and primary; **Ctrl+Shift+B** opens Borders and
  shading and **Ctrl+Alt+L/C/R/T/M/B/H/V** align or distribute.  Covered by
  `testRegionStyles`, the extended `testRegionFrame`, `phaseFrame`,
  `phaseRegionTools` and `phaseRegionStyles`.
- **Region borders and shading.**  Any region can carry a `frame` with
  independent top, bottom, left and right border lines (each with its own
  width 0.25–12 pt and colour) and a background fill, for highlighting titles
  like Word's paragraph borders and shading.  **Format > Borders and
  shading…** and the region's context menu open `RegionFormatForm` with a
  preview; OK applies the frame to every selected region in one undo step.
  `Document.frameValue` normalises and persists it, while `Pdf.draw` paints
  the fill behind the content and strokes the lines around the shown box
  (`Pdf.frameBox`: a formula's ink box or a text region's column) in the
  sheet and the PDF.  The frame is saved and cloned but stays out of the
  result/input keys as display-only.  `testRegionFrame` and the `frame` UI
  phase cover normalization, persistence, drawing and both menu paths.
- **Align and distribute regions is complete.**  The Format submenu offers
  left edges, horizontal centers and right edges, then top edges, vertical
  centers and bottom edges, all to the primary region; with one region
  selected the nearby regions in its column or row line up with it.
  `Document.alignSelected` keeps the region sizes and page bounds, and
  `Document.distributeSelected` distributes each page's own selection of
  three or more with equal gaps.  Both use each region's **shown rectangle**
  (`SheetGeometry.regionRect`): a math region is its ink box, not the full
  column width stored in the file, so the small formulas align inside or
  beside a full-column title.  Regions already aligned or distributed are
  left untouched and reported as such instead of adding an undo step.  Right-clicking a selected region keeps the
  multi-selection and offers the same alignment/distribution submenu; the
  format bar's text-alignment buttons apply to every selected text region.
  `testAlignAndDistribute` covers all six
  edges, both axes, multi-page distribution, and the `align` UI phase drives
  the menu and context menu with three Shift+clicked paragraphs.
- **The format bar drops its page-size and margins label**, and the sheet
  drops its zoom-percentage overlay: the toolbar's zoom menu already shows
  the zoom, and File > Document properties shows the page and margins.
- **Justified text.**  A text region's alignment now includes `justify`:
  **Justify** in the format bar, **Format > Align text**, the context menu's
  Align submenu and the sidebar's TextAlign combo.  The mixed line layout
  (`Pdf.layoutMixedBlock`) stretches the word-space segments of each
  soft-wrapped line to the column, leaving each paragraph's last line and
  lines ended by `\n` on the left; plain prose, rich runs and inline math all
  use it, and the caret, hit test and selection account for the stretched
  spaces.  Every soft-wrapped line is drawn word by word, even one whose
  measured tokens happen to fill the column exactly, so the sheet's hinted
  glyphs cannot push its last word past the margin.  `testJustifiedText` and
  the `justify` UI phase pin it.
- **The 2D editor's Space grows through an outer call or wrapper.**  Selecting
  `sqrt(x^2 + y^2)` now reaches the whole `sqrt` call (not only its radicand)
  and outlines the whole root, sign and bar included (`outer` bounds on its
  wrapper slot); `/` then puts the whole root over an empty denominator, and
  typing `x` gives `sqrt(x^2 + y^2) / x`.  The selected outer
  node is held apart from the leaf range that shows it, so a click, arrow or
  edit drops it naturally.  The `inlineRoot` UI phase covers the flow.
- **Inline math inside prose.**  A rich text region reads `$…$` as one line
  of math source (trimmed, `\$` for a dollar; literal in a plain region) and
  draws it typeset on the paragraph's baseline at the text style's size,
  wrapping the words and formulas together in the sheet, the PDF, LaTeX
  (`$…$`) and MathML (inline `<math>`).  `Rich` carries `maths` in its model,
  `TextEdit` treats a formula as one atom (arrow keys step over it, a double
  click selects it, Backspace removes it), and **Format > Inline math…**,
  the format bar's inline-math button or **Ctrl+Shift+M** opens a popover with
  the 2D WYSIWYG editor (`MathRegion`)
  for the words selected (or the formula selected again to change it).  The
  format-bar buttons are 28 pixels wide so the new button still fits the
  1440-pixel window.  The
  sidebar palette stays live while the popover is open and inserts its
  templates, functions and symbols into the inline formula; Enter/Apply
  writes `$…$`, Esc/Cancel leaves the paragraph.  The in-process window
  test's `inline` phase drives the shortcut, the 2D editor and the palette,
  and `examples/inline-math.mpaper` is a one-page tour with the triangle's
  live values beside the prose.
- **The in-process window tests now cover 3D plot settings and turns, and C6
  is done.**  The `plot3d` phase opens Insert > 3D plot, drives its real
  settings dialog (S2 translucent, normals, helix path, preview drag, OK),
  checks Ctrl+Right/Ctrl+Home and the caballera view from Ctrl+click, and
  verifies the saved paper.  The remaining `xdotool` scripts are gesture
  tests (typing, pointer drags, clipboard and drop).
- **The in-process window tests now cover xlsx import.**
  `tests/ui/Driver.js`'s `xlsx` phase drops a minimal workbook built by
  `tests/ui.sh` on the sheet, checks the data region's source and verifies
  the saved paper.
- **The in-process window tests now cover snapping and nudging.**
  `tests/ui/Driver.js`'s `snap` phase drags a paragraph near the left margin
  with the pointer handlers, moves it freely with Shift, nudges it with Right
  and checks the saved position.
- **The in-process window tests now cover untitled recovery.**
  `tests/ui/Driver.js`'s `untitled` phase seeds an unsaved paper in the
  cache, opens the recovery question and checks that Discard removes the copy
  and leaves the welcome page while Recover opens it with its title, dirty
  mark and retained autosave.
- **The in-process window tests now cover the undo history.**  `tests/ui/Driver.js`'s
  `undo` phase types a paragraph in place through the real text input, undoes
  and redoes it, drags it with the sheet's pointer handlers, deletes the title,
  and checks that two Undos restore the title and put the paragraph back where
  it was.
- **The in-process window tests now cover tags, links and the palette.**
  `tests/ui/Driver.js`'s `tags` phase tags a math region from its context
  menu, selects prose in the 2D editor, opens Link with Ctrl+K, sets #detalle
  and https://example.com, and Ctrl+clicks the tag link before Delete takes
  the region away; the `palette` phase sets crosshairs, clicks the real
  square-root button and the filtered one, types into the new formulas and
  inserts kg from the Insert unit dialog.
- **The in-process window tests now cover the facts card and grouping.**
  `tests/ui/Driver.js`'s `facts` phase opens What is this? from the formula's
  context menu, presses Derivative, Integral and Plot, checks where each
  lands and that Undo/Redo takes and returns the derivative; the `group`
  phase selects two paragraphs with Shift+click, groups them with Ctrl+G,
  moves the group with Right, ungroups with Ctrl+Shift+U and checks the saved
  paper.
- **The in-process window tests now cover unsaved changes and equation
  styles.**  `tests/ui/Driver.js`'s `unsaved` phase marks a paper dirty from
  the View menu and drives the Save, Discard and Cancel buttons of the real
  question; its `equation` phase opens the 2D editor, selects the name x,
  creates and renames a style from the real Format menu and checks the saved
  nameStyles and mathStyles.
- **The in-process window tests also cover examples and the table of
  contents.**  `tests/ui/Driver.js` now opens a shipped example read-only,
  checks that clicks and sheet keys leave it untouched, and uses **Edit a
  copy**; it inserts the contents from the Insert menu, changes its heading
  through the context-menu dialog and checks the regenerated links.
- **The test-only `--invoke` and `--save` command-line hooks are gone.**
  The symbolic menu items and the plot's iterated-integral context menu are
  now tested by the in-process window driver (`tests/ui/Driver.js`, phase
  `commands`) through real menu items and clicks, so the command-line hook
  and its `LaunchOptions` fields were removed.
- **A plot's region offers its iterated integral.**  Right-click a plot with a
  region of inequalities and use **Iterated integral** > **Integrate in y
  first (dy dx)** or **Integrate in x first (dx dy)**: `RegionBounds` solves
  each boundary for the inner variable with GiAC, splits the region at the
  outer edges and at the meetings of boundary curves, and inserts the exact
  sum of iterated integrals under the plot as a math region evaluated by the
  paper.  Multiple bands in a slice and adjacent pieces with the same bounds
  become one sum; an unbounded region, or one whose bounds GiAC cannot solve,
  is refused instead of being clipped to the plot's range.
- **MathML math-alphanumeric symbols import as plain letters.**  The styled
  Unicode letters a pasted MathML may carry (`𝑥`, bold `𝟏`, italic `𝛼`,
  `ℎ`, double-struck `ℂ`) normalize to `x`, `1`, `α`, `h`, `C`, so the
  formula joins the paper's own names and definitions.
- **Show steps stops its worker when replaced or when the paper closes.**
  `SheetRunner.startSteps` keeps the running `StepsTask` and stops the old
  one when another chain starts; `stopJobs` stops it when the paper goes
  away, and a result for a removed region or a cancelled task no longer
  opens the dialog.  The worker also hands its `Cancellable` to the
  assumption evaluations and to every line check of `GiacFlow.Verify`, so a
  stop ends the giac-flow-server process during the whole chain.
- **Printed text keeps the sheet's line breaks and leading.**  The PDF used
  to let the vector surface lay out a paragraph again, where hinting is off,
  so its line breaks and line height could differ from the sheet's.
  `Pdf.textLines` takes the sheet's `Text.Lines` breaks or, for a rich block,
  reads the layout at its visible offsets and slices `Rich.markupRange` for
  each line; `Pdf.drawText` draws each line at those positions (alignment
  still by `Text.Width`).  The old flow placement no longer measures text a
  tenth narrower (`textSlack`), since the printed lines are now the sheet's
  and every paragraph's reserved height is its actual printed height.
- **MathML prime derivatives import as `diff`.**  `f′(x)` imports as
  `diff(f(x), x)` and `f″(x)` (or a bare `f″ x` after ApplyFunction) as
  `diff(f(x), x, 2)`, when the argument is a single name.
- **MathML `ApplyFunction` without parentheses is still a call.**  `sin` with
  an invisible application before `x` imports as `sin(x)` instead of the
  product `sin x`, and keeps surrounding terms: `y = sin x + 1` becomes
  `y = sin(x) + 1`; `sin x^2` applies to the power.
- **MathML keeps the derivative's point and a limit's side.**  Exporting
  `diff(x^3, x, 2, 1)` no longer drops the point: it exports as the `diff`
  call and imports back to evaluate 6.  A one-sided `limit(1/x, x, 0, 1)`
  exports its `0^+` (or `0^−` for `-1`) and imports with the fourth argument.
- **MathML refuses the plus-or-minus sign.**  `±` and `∓` (also `&plusmn;`
  and its aliases) are refused with a clear "has no linear form" error
  instead of becoming a symbol multiplied by its neighbours; the paper has
  one value per formula.
- **MathJax/KaTeX `aligned` tables import as `align`.**  A two-column
  `columnalign="right left"` table with the equals signs at the start of its
  right cells becomes the paper's align matrix: rows `x = 1` and `= 2`
  import as `align([x, 1; , 2])`.
- **`sin⁻¹(x)` imports as `asin(x)`, not a reciprocal power.**  The
  exponent-before-argument rule now maps `sin`, `cos`, `tan`, `sinh`, `cosh`
  and `tanh` with exponent `-1` to their inverse functions (`asin`, `acos`,
  `atan`, `asinh`, `acosh`, `atanh`) with or without parentheses, while
  `sin²(x)` stays `(sin(x))²`.
- **MathML bullet operator.**  U+2219 (bullet operator) maps to `*`; the
  identical-to sign `≡` is left as written (refused by the parser) because
  identity or congruence is not silently the equality `=`.
- **MathML operators inside a larger row keep their surroundings.**  A
  derivative fraction inside an equation (`dy/dx = 2x`) no longer drops the
  `= 2x` before it, and an integral with terms before and after
  (`1 + ∫₀¹ x dx + 2`) keeps both; `Mathml.joinRow` puts the row's prefix and
  suffix around the call, with the consumed differential range tracked.
- **MathML unknown leaf elements keep their text.**  A namespaced/simple
  run such as `<m:r><m:t>x</m:t></m:r>` imports its literal text (`2 + x`)
  instead of an empty row; every element the walker does not name with
  children falls back to its decoded text.
- **`sin² x` without parentheses and `&leq;`/`&geq;`/`&neq;`.**  The
  exponent-before-argument call rule also accepts a bare next argument
  (`sin² x` is `(sin(x))^(2)`), and the entity table aliases the `leq`,
  `geq` and `neq` spellings to `≤`, `≥`, `≠`.
- **MathML `sin²(x)` and `log²(x)` import as a squared call.**  A function
  from the trigonometric, hyperbolic, logarithm or exponential family with a
  superscript before its parentheses (with or without `&ApplyFunction;`)
  becomes `(sin(x))^(2)` instead of the variable `sin` raised and multiplied.
- **MathML one-sided limits import their direction.**  A `lim` with
  `0^+` or `0^−` under it becomes the paper's one-sided
  `limit(1/x, x, 0, 1)` / `limit(1/x, x, 0, -1)` instead of the unparsable
  `(0)^(+)` point.
- **MathML angle fences and `mid` bars.**  `⟨…⟩` pairs (and an `mfenced`
  with those open/close) import as parentheses; `&mid;`, `&VerticalLine;`
  and U+2223/U+2758 bars work like `|`, so a matrix between them is still a
  determinant.
- **MathML reads CDATA text.**  `<mtext><![CDATA[sin]]></mtext>` is read as
  its literal text (before, the CDATA marker was taken for a tag and the
  text lost); `sin` in CDATA followed by `(x)` imports as `sin(x)`.
- **MathML `munder`/`mover` keep non-accent scripts.**  A `munder` that is
  not a `lim` becomes a subscript (`max` under `x` is `max_x`), and a
  `mover` with a non-accent script is a power (`x` under `2` is `(x)^(2)`);
  accents (hat, bar, dot, tilde, vector arrow) still decorate without
  changing the source.
- **MathML cases normalize condition cells.**  `Mathml.casesBody` drops the
  browser's `si` or TeX's `if` before a condition and turns an empty,
  `otherwise` or `else` condition into the single-cell final row:
  `{x if x > 0; 0 otherwise}` imports as `cases([x, x > 0; 0])`.
- **MathML derivatives written as fractions import as `diff`.**  `df/dx`,
  `d²f/dx²` and `∂f/∂x` now import as `diff(f, x)`, `diff(f, x, 2)` and
  `diff(f, x)` instead of `(d f)/(d x)`; the exporter's `d²/dx²` over its
  subject keeps `diff((x)^(3), x, 2)`.
- **MathML sums and integrals accept either script layout.**  A sum or
  product with sub/superscripts (`<msubsup>`) and an integral with
  under/over limits (`<munderover>`) import with the paper's argument order
  just as the other layout did: `∑` under `i = 1` over `n` is
  `sum(i, 1, n, i)`, and an integral from 0 to 1 of `x d x` is
  `integrate(x, 0, 1, x)`.
- **MathML's division sign and invisible comma import as linear source.**
  `<mo>÷</mo>` (U+00F7, also from `&divide;`) maps to the paper's `/`
  instead of being left as a character the parser refuses, and
  `&InvisibleComma;` is dropped like the other invisible separators.
- **MathML vertical bars around a matrix import as a determinant.**  A
  `<mtable>` between `|` bars (or an `<mfenced open="|" close="|">`) was
  imported as `abs([...])`, which in the paper returns the matrix itself;
  it is now `det([...])` and evaluates to the determinant (`−2` for
  `[1, 2; 3, 4]`).  `mfenced` also reads `‖`/`∥` as `norm`, `⌊`/`⌋` as
  `floor` and `⌈`/`⌉` as `ceil`.
- **MathML imports floor, ceiling and norm fences.**  `&lfloor;`/`&rfloor;`,
  `&lceil;`/`&rceil;` and `&Vert;` pairs import as `floor(...)`,
  `ceil(...)` and `norm(...)`; the entity table also knows angle brackets,
  `&cdot;`, `&cdots;`, `&ldots;`, `&nabla;`, `&partial;`, `&forall;`,
  `&exists;`, `&in;`, `&notin;`, `&cup;`, `&cap;` and `&empty;`.
- **MathML imports named entities and invisible operators.**  `Mathml.decode`
  now reads common named MathML/HTML entities (Greek letters, `&pi;`,
  `&minus;`, `&times;`, `&le;`/`&ge;`/`&ne;`, `&sum;`, `&int;`, `&infin;`,
  `&DifferentialD;`, `&ExponentialE;`, `&ImaginaryI;`, spaces and the
  invisible operators); `&InvisibleTimes;` is `*`, `&InvisiblePlus;` is `+`,
  and `&ApplyFunction;`/`&InvisibleSeparator;` drop out before the call
  pattern, so a pasted `sin&#x2061;(α)` imports as `sin(α)`.
- **Radicals taller than `.s3` assemble the STIX MATH glyphs.**  Instead of
  the drawn fallback, `MathLayout.radicalAssembly` stacks the font's `s4`
  bottom hook, `x` extenders and `t` top bar with the MATH table's advances
  and 0.1 em overlap, choosing as many extenders as the radicand needs; the
  drawn `pathRoot` stays as the fallback for a font without those glyphs.
- **MathML imports and exports more presentation forms.**  `binomial(n, k)`
  exports as a parentheses pair around a fraction with no bar and imports
  back from the same form (as an `<mfenced>` too); the importer reads
  `<msubsup>`, generic `<munderover>`, `<mmultiscripts>` postscripts,
  `<menclose notation="radical">` and `<mpadded>`, and refuses MathML
  prescripts clearly instead of dropping them.
- **Boolean, Programming and Symbolic palette groups.**  The sidebar palette
  separates the logic buttons into **Boolean** (`∧ ∨ ¬`), gives **Programming**
  `if`, `mod` and `rem`, and moves `factor`, `simplify`, `expand` and the new
  `normal` into **Symbolic** (Functions keeps the ordinary function buttons
  and Insert function); Comparison keeps the six relations.
- **Show steps for the selected subexpression.**  While a formula is edited
  in place, dragging or Shift+arrow selecting part of it and choosing **Math >
  Show steps** explains that subexpression instead of the whole region: the
  2D editor's slot selection gives its common tree node (`MathEdit.selectionSource`),
  the dialog typesets the selected source, notes that it is a subexpression,
  and skips comparing its answer against the whole region's result.  A
  collapsed selection or one covering the whole formula keeps the region.
- **A piecewise 3D surface directly in its equation.**  `z = cases([x² + y²,
  x ≥ 0; −x² + y²])` (with a final else row) and `z = if(x ≥ 0, x² + y²,
  −x² + y²)` now work in a 3D plot's surface, not only through a paper
  function: `Scene3D.bodyConstraints` ignores comparisons inside a call's
  parentheses, and a surface's `cases` becomes nested `if`s before it is
  compiled.  A `cases` without an else row says it needs one.
- **Critical points at a kink or a cone's vertex.**  A cell whose gradient
  changes sign but where Newton fails (an `abs(x)` corner, `sqrt(x^2 + y^2)`
  at the origin) is searched without derivatives by coordinate pattern
  searches toward the four min/max sign choices, classified by sampling
  around the point: `z = |x| + y²` finds its minimum at `(0, 0, 0)`,
  `z = |x − 0.3| + (y − 0.4)²` at `(0.3, 0.4, 0)`, `z = −|x| − y²` its
  maximum, `z = |x| − y²` and its opposite their saddles, and the cone its
  vertex.  A whole ring of
  stationary points at one height (a radial surface's minimum or maximum
  circle) is fitted and collapsed to one dashed critical circle and label:
  `z = (√(x² + y²) − 1)²` shows `min circle, r = 1` instead of 92 points.
- **Global minerr search adds a deterministic Halton spread.**  Beside the
  coarse grid of starting points, `Minerr.spreadSeeds` adds twelve
  low-discrepancy points over each variable's bounds (or −3..3 without
  bounds), so a constrained minimum between the grid lines is not missed: a
  trigonometric constrained least-squares block whose grid seeds reached
  (−0.79, 0.60) with largest equation residual 0.15 now finds
  (−0.426, −1.422) with residual 0.065.  The active-set KKT polish runs up
  to 32 steps instead of 16, so a slowly converging curved constraint
  finishes at its exact point (`x = 2, y = 0`, not `y = −2.2E−10`).
- **The second index reduction is about 4.5 times faster.**  An algebraic
  constraint compiles once as a function of `(x, states)` in its equation
  unit (`OdeSolver.daeConstraintFunction`) instead of rebuilding the generic
  DAE residual's key and argument array at every finite-difference point, the
  state Hessian shares its diagonal points with the gradient and needs about
  `2n² + 1` constraint values instead of `4n²`, and the explicit right-hand
  sides compile once (`SolveBlock.compiledExpression`).  The twice-reduced
  pendulum (5 states, 30 steps) drops from 849 ms to 188 ms while staying on
  its constraint.
- **Unit refusals in Show steps name the place.**  A unit inside a definite
  integral's limits, a limit's point, a sum's or product's bounds, a
  derivative's order or point, a Taylor polynomial's point or degree, or a
  named function such as `sin()`, is refused saying which; `StepSource.unitNames`
  returns that `place` beside its error category, and the dialog includes it.
- **Parity cases for solve roots and double factorials.**  The corpus
  (367 cases) pins the three complex roots of `solve(x^3 + 1 = 0, x)` and the
  conjugate pair of `solve(x^2 + 1 = 0, x)` against SymPy root sets, plus
  `5!!`, `6!!`, `0!!` and `(5!)!`; the frozen run is judged 363 right,
  0 wrong, 1 missed (the known no-closed-form x³ tan⁴(x)).
- **Nonlinear data fits try global starting points.**  An exponential, power
  or logistic fit starts from the data's own guess plus four deterministic
  spread points across its scale and sign and rate/sign variations around
  the first guess, keeping the lowest sum of squares (and stopping at the
  first exact fit).  A noisy decreasing logistic table whose first guess
  reached sse 31.9 (L = 3.06, k = 116, x₀ = −9087) now fits with sse 8.41
  (L = 5.113, k = −0.798, x₀ = 2.911).
- **Stated assumptions for Show steps.**  `assuming(a != 0,
  integrate(1/(a^2+x^2), x))` passes each comparison to GiAC's `assume`
  before the chain and its checks, shows `Assuming a != 0.` above the steps,
  and satisfies the condition on `a`; the engine still refuses a parameter
  the formula does not state.  The region evaluates the formula inside the
  wrapper, and a malformed condition is the region's error.  `StepSource`
  gains `assumptions`, `conditionNames`, `missingConditions` and
  `conditionEngine` (250 tests).
- **Simplify and Expand in the Math menu.**  The engine already answered
  `simplify`, `expand` and `normal` through GiAC, each checked with numbers;
  only `factor` was reachable.  **Math > Simplify** and **Math > Expand** wrap
  the selected formula like **Factor** does, Insert > Function lists all four,
  and the Functions palette has Simplify and Expand buttons.  A compound unit
  is read by its dimensions now, so **Convert to…** offers Energy for `N⋅m`
  and works on a pretty result such as `9.84 ft ∕ s²`.
- **A parametric–parametric curve is a little coarser and quicker.**  Its
  grid is 64 cells and each crossing is bisected 24 times (was 72 and 28),
  so a sphere and cylinder draw in about 0.28 s instead of 0.35 s while each
  point stays on both surfaces to 1e-8.
- **A flat parametric surface's curve is fast again.**  The nearest-sample
  grid of a surface with no thickness along one axis (the plane y = 0) put
  every sample in cell 0 there, while a query's cell followed its coordinate;
  the search walked up to seven rings of empty cells.  `y = 0` with `z = x`
  now draws in about 0.11 s instead of 1.0 s.
- **Complex roots from `solve`.**  The paper asks `csolve` and checks each
  root by substituting it with complex arithmetic: `solve(x^2 + 1 = 0, x) =`
  is `[i  −i]`, and `solve(x^3 + 1 = 0, x)` answers all three roots including
  its `√(3)` conjugate pair (the simplify step now simplifies the `csolve`
  call, not the `solve` that had dropped them).
- **The double factorial `5!!`.**  `n!!` is now n(n−2)… (15 for `5!!`,
  48 for `6!!`, 1 for `0!!`); `(5!)!` is still 120!, and a negative whole
  number is the region's error.  Parsed in MathAst, written back as `!!`,
  drawn by MathLayout, checked by SymbolicCheck and compiled for plots.
- **Angle rates convert to frequencies in turns.**  `1 rpm to Hz` is
  `0.01666666667 Hz` (1/60 Hz) and `1 Hz to rad/s` is `6.283185307 rad/s`
  (2π rad/s), instead of `0.1047197551 Hz⋅rad` and `1 rad ∕ s ∕ rad`;
  `1 Hz to rpm` is `60 rpm`, `1 °/s to Hz` is 1/360 Hz, and `1 rpm to rad/s`
  stays `0.1047197551 rad ∕ s`.
- **A plain number converted to an angle is in radians.**  `asin(1) to °`
  is now `90°` (it was `90 ° ∕ rad`), while a rate such as `1 rpm to Hz` still
  keeps its `rad` (`0.1047197551 Hz⋅rad`).
- **Parametric surfaces are faster when their v-range is constant.**  The
  common `0 <= v <= 2pi` is read once instead of at every point of the mesh
  and of an intersection curve, which shortens a two-parametric-surface
  scene from about 0.5–0.7 s to 0.35 s.
- **Commands by name for tests.**  `--invoke=<command>[,<command>]` calls a
  menu or button handler by its name (`MnuMathExpand_Click`), selects a
  region with `select:<n>`, and `--save=<file>` writes the paper after the
  commands and closes.  `tests/commands.sh` checks the hook without clicking
  pixels; the older UI scripts still use `xdotool`.
- **A surface meets a body in a curve.**  The 3D plot's Curve can now join a
  surface and a body: each boundary piece of the body meets the surface as
  two surfaces do, and the curve is kept only where the body's other
  inequalities hold.  A sphere and `z = 0` draw the great circle closed; a
  slab `0 <= z <= 1` and `z = x` draw both lines and their segment on the
  face `y = 0` when the body is cut to `y >= 0`; the curve of two bodies is
  still refused.
- **Active constraints hold exactly in `minerr`.**  After the penalty rounds
  find the basin, an active-set KKT polish solves the Gauss-Newton system on
  the constraints near their boundary and drops a constraint whose multiplier
  is not positive.  `x = 2` with `x <= 1` now answers `x = 1` (was
  `1.00000002`), `x = 3; y = 0` with `x² + y² <= 4` answers `x = 2, y = 0`,
  and a constraint with real slack stays inactive.
- **Lagrange systems find every extremum.**  Three- and four-variable solve
  blocks start from a 3×3×… grid over their bounds (or −1, 0, 1) instead of
  three axis seeds, so `y = L*2*x; x = L*2*y; x^2 + y^2 = 1` in `x, y, L`
  finds all four stationary points; a `find` guess still picks one root.  A
  `minerr` guess is the first of several deterministic starts, and the solver
  refines the best four basins as the constraint penalty grows and reports the
  best feasible objective.
- **The curve of two parametric surfaces.**  A 3D plot whose curve is
  between two surfaces written as vectors with their ranges now draws it:
  the first surface's u, v grid takes the signed distance to the second
  (projected onto its own parameters), the zero set is marched and joined
  across periodic seams.  A sphere and a cylinder draw both closed circles;
  two planes draw their segment.  `examples/parametric-surfaces.mpaper` now
  has it as its tenth exercise (the part of a sphere inside a cylinder, two
  circles at z = ±√3).  The body–surface curve remains refused with its
  reason.
- **Everyday compounds in the unit list.**  Acceleration (`m/s^2`,
  `ft/s^2`), density (`kg/m^3`, `g/cm^3`, `lb/ft^3`) and flow (`m^3/s`,
  `L/s`) join `m/s` and `km/h` in Insert > Unit, so **Convert to…** works on
  a result such as `9.84 ft ∕ s²` or `0.001 g ∕ cm³`; the quantity comes from
  the dimensions, not the last word of the unit.
- **A CI workflow.**  `.github/workflows/tests.yml` builds the sibling
  runtime and `giac-flow-server` and runs `./tests/run.sh` on GitHub.
- **The parity corpus is a list, not a folder scan.**  `tests/parity/papers.txt`
  names the papers it evaluates, so a new example sitting in `examples/` does
  not break the suite before it is reviewed; `./tests/parity.sh update` freezes
  the reviewed answers.
- **A reason is the region's own.**  A formula neither engine answers keeps
  Numeric's reason instead of the generic *the paper does not work this out*:
  `ln(0) =` says *the logarithm of zero is not defined*, `tan(pi/2) =` names
  its pole, and `log(-1, 10) =` its domain.  A failed integral's diagnostic no
  longer explains the formula after it (`Symbolic.why` is cleared per region),
  so `integrate(1/x, −1, 1, x) =` followed by `log(-1, 10) =` reports each
  formula's own error.
- **A read-only example says so.**  Opening one of the shipped papers shows a
  bar under the toolbars with **Edit a copy**, instead of a lone Edit button a
  click away from a refused command: the page, its regions and its settings are
  read-only until the copy exists.  `app.css` tints that bar from the theme's
  warning colour, since GTK 4's `.warning` class only paints entries, spin
  buttons and the deprecated info bar.
- **No Qalculate.**  The paper is its own calculator: numbers and units
  on intervals (every shown digit right), the calculus GiAC's, and the
  qalculate library is no longer used or needed.  New to the paper: Bessel's
  Y_n, digamma, Si, Ci, Ei, li and Airy's Ai, every digit right and in
  plots; `lambertw` below −1/e (`lambertw(-0.5)` is `−0.7940236323 +
  0.7701117505i`); one-sided limits; Taylor polynomials in several
  variables; square systems with units (`x*3 m/s^2 = 6 N; y = 2 m`);
  `root(x, 3)`, `log(x, 10)`, `sinc`, `lcm(4, 6, 10)` and
  `matrix(2, 2, 1, 2, 3, 4)`.  A result's LaTeX (**Copy result as LaTeX**,
  **File > Export LaTeX**) is written from its tree.  What the paper cannot
  answer is the region's error and says why: `sinn(x) =` is *sinn is not a
  function the paper knows*, not a product.  Numbers a space apart are a
  product (`4 1/s` is 4 Hz).  Return on a word that is complete already
  (`kg`) keeps it instead of taking the completion (`kgf`).
- **Definite integrals with no closed form** have their value again, every
  digit right: `integrate(x*tan(x), 0, 1, x) =` is ≈ `0.4280883014`,
  worked out on intervals by Taylor series with a bound on each piece's
  remainder.  So does a definition of one, and a formula that uses it.  A
  pole inside is an error that says where (`x = 1.5708`); an infinite limit
  or a singular end point has no numeric value yet.
- **GiAC's special functions are the paper's**: `sum(1/k^3, 1, ∞, k) =` is
  `1.202056903` (GiAC's `Zeta`), `diff(gamma(x), x) =` is
  `digamma(x) ⋅ gamma(x)`, `integrate(sin(t)/t, t) =` is `Si(t) + C`.  A
  calculus GiAC leaves as it was asked says *GiAC finds no closed form*.
  Giac no longer answers a false antiderivative of x³ tan⁴(x) (upstream's
  fix, in the fork).
- **Some 150 units**, from one file anyone can extend
  (`lib/mathpaper/UnitCatalog.js`: a line per unit, its definition in the
  units above it).  New: torr, mmHg, inHg, ksi, kgf, kip, poundal, slug,
  troy ounce, grain, carat, dalton, short ton, stone, astronomical unit,
  light-year, parsec, ångström, mil, fathom, week, Julian year, barn, US
  quart, pint, cup, fluid ounce, tablespoon, teaspoon, oil barrel, therm,
  metric horsepower, volt-ampere, ampere-hour, gauss, maxwell, oersted,
  gray, sievert, becquerel, curie, katal, steradian, lumen, lux, poise,
  centipoise, stokes, gradian, minute and second of arc, revolution, and
  full names (`3 feet`, `2 day`).  A result keeps a unit the source writes
  that SI would rename (`2 Gy` is `2 Gy`, `1 Ci` is `37000000000 Bq`).
  Insert > Unit lists them by quantity.  No new unit is a single letter:
  `2 b` is still 2 times b.
- **The calculator is the paper's own**: gamma, beta, erf, erfc,
  Lambert's W, zeta and Bessel's J_n with every digit right; grad, div, curl and the rest of the
  vector calculus, norm and dot of a gradient and an arc length, by GiAC;
  a unit in an integral's limits (`integrate(k*x, 0 m, 0.1 m, x)` is
  `1 J`); a definition by `dsolve` is a function of the paper (`Y(1) =`);
  a formula in names with no value is worked out exactly.  With `x := 2`,
  `grad(x^2*y, [x, y])` is `[2x ⋅ y  x²]` (it was `[6x  4]`), and
  `integrate(1/x, 1 m, 2 m, x)` is `0.6931471806` (it was `ln(2 m) − ln(1 m)`).

- **A live table of contents** (**Insert > Table of contents**): the paper's
  title and every `heading` region, one link per entry, with the page in a
  right-hand column.  Double-click it for its own heading (**Contents** by
  default; leave it empty to hide it).  The entries and their page numbers
  are regenerated when the paper opens, after an edit and before a PDF or a
  PNG; a tagged region that is not a heading does not enter the index.  The
  TOC is a text region (`toc`, `tocTitle` in the file), so it moves, styles
  and deletes like any other.
- A link in a **plain** text region (`rich: false`) is drawn blue and
  underlined like one in a rich paragraph; it used to keep the highlight only
  in a rich region, even though the PDF annotation was already there.  The
  pointer becomes a **link pointer** over a link and the status bar says
  where Ctrl+click goes, in the sheet and in the in-place editor.
- **Tags on regions and links to them or to a web page**: every region can
  carry a tag (Ctrl+Shift+T or the context menu's Tag…), and Ctrl+K on a
  prose selection links it to `#tag`, a `#page:3`, a website or a `mailto:`
  address; the dialog offers the paper's tags.  Ctrl+click follows a link in
  the window, the PDF has a destination for every tag and an annotation for
  every link, and a tag wins over a heading with the same bookmark name.  A
  duplicate tag is refused, a duplicated region loses its tag, and the
  status bar shows the selected region's tag.  Following a link scrolls the
  sheet to the target's own line, not only to the top of its page.  A
  **Link** button in the format bar opens the same dialog for the selected
  words.
- **The rest of the text formatting**: underline (`__…__`), strikethrough
  (`~~…~~`), superscript (`^…^`), subscript (`~…~`), numbered lists (`1. …`),
  a text colour (`[color=#rrggbb]…[/color]`) and a highlight
  (`[bg=#rrggbb]…[/bg]`), with the buttons in the format bar, the Format menu
  and its context submenu, the colour pickers,
  `Ctrl+Shift+D`/`Ctrl+Shift+X`/`Ctrl+Shift+Up`/`Ctrl+Shift+Down`/
  `Ctrl+Shift+O` and `1. ` + Space.  Superscript and subscript replace each
  other.  The PDF draws them as Pango underline, strike, colour and
  background; the LaTeX export as `\underline`, `\sout`,
  `\textsuperscript`, `\textsubscript`, `\textcolor`, `\colorbox` and
  `enumerate`.  Consecutive numbered items count from one and
  a bullet or prose starts a new count; a bullet list lines up on the same
  text column as a numbered one, with its mark right aligned.
- The text styles are **listed in order** (Title, Subtitle, Heading,
  Subheading, Body, Caption, Quote, Note, Code) and shown with a capital in
  the style lists, the format bar and the dialogs; the option lists of the
  data, ODE, solve, matrix and table dialogs start with a capital too.  The
  stored names are unchanged.
- **More text styles**: Subtitle, Subheading, Caption, Quote, Note and Code
  join Body, Heading and Title.  They derive from Body or Heading (so they
  follow a change to those) and are edited in Format > Text styles like the
  others; a style you make cannot take their names.
- A result's unit over a power (`3.27 m/s²`) is laid out as the value beside
  the fraction of the unit, not the value and `m` over `s²`: Qalculate writes
  the power as one name and the layout did not read it as a unit.
- **A PDF with a name on it from the command line**: `--pdf=<file>` takes
  `--watermark=<text>`, `--watermark-repeat`, `--watermark-gap`,
  `--watermark-angle`, `--watermark-opacity` (percent) and `--watermark-size`
  over the paper's own mark, for a copy per student.  The paper is not
  changed; a flag that is not a number exits 2 and a file that cannot be
  written exits 1 (the export used to log a warning and exit 0).
- The **watermark can be repeated** over the whole page, a gap apart
  (Document properties > Watermark > Repeat it across the page, and its
  Gap in points); the sheet and the PDF draw the same tiles.
- The **watermark** is centred on the page: it was centred across but sat
  about a third of the page too low, because its height was guessed from the
  font size and the text is placed by its top.
- The document's **scroll view**, the text editors of the settings dialogs and
  the scrolled lists of the unit, function, steps, facts and shortcuts dialogs
  wear the `frame` class, so their edge shows.
- The **table settings** dialog says how a table is typed: one row per line,
  the cells separated by `|`.
- The **document properties** dialog names its Header and footer and its
  Background (the squared paper) instead of leaving them under separators.
- The **3D plot settings dialog** is laid out with panels instead of fixed
  coordinates, in four tabs -- Surfaces (with the curve), Space (range and
  what is shown), Marks (marks, normals, points) and Level curves -- beside a
  preview that takes the room and a column header that says what the
  see-through boxes are.  The curve editors of the plot and 3D plot dialogs
  have a frame.
- The plot, ODE, solve, data and matrix settings dialogs end in **Cancel and
  OK** (OK is the default button), as the 3D plot, table and image dialogs
  do; "Close" was the one dialog button that did not say it kept the changes.
- The **matrix settings dialog** is in sections -- Matrix, Operation and
  Result -- with the labels aligned.
- The **data settings dialog** is in sections -- Data, Chart and Preview --
  with the chart, model, degree, bins and palette on rows of their own
  instead of one long row, and the larger dialog size.
- The **solve settings dialog** is in sections -- Problem, Start and limits,
  Result -- with aligned labels and a taller equations box.  The region
  settings dialogs now **show the result** (they showed none), the last one
  when they open and the next after every calculation while they stay open.
- The **ODE settings dialog** has the plot's layout: Equation, Solver and
  Preview, with the labels in one aligned column, a taller equation box, the
  interval on one row and a hint for the events.
- The **plot settings dialog** is laid out in sections -- Curves, Axes
  and Preview -- with the labels in one aligned column, and a note under the axes that
  says why a bad x range or a half-filled y range is not being used.
- The plot settings dialog has **one tab per curve**, each with its formula and
  its legend name, and `+` and `×` in the tab strip; the paper still stores one
  formula per line and the names comma separated.
- Each curve has **its own line**: style, width and colour (automatic, or one
  of six) sit in its tab and are saved as `lines`, one entry per formula.
  The plot's single `style`, `lineWidth` and `color` are gone.
- A plot's curves are no longer **cut at the frame**: `sin(x)` at 1 and −1 was
  clipped through the middle of its line, so the clip is the frame grown by
  half the widest line.
- A curve whose formula cannot be read as any kind of line is marked **⚠ on its
  tab** and says why under the tabs.  The legend turns on by itself (top left)
  when a plot gets a second curve or its first legend name, once, and can be
  turned off again; the x range is labelled with the plot's variable.
- A plot's x axis can be marked **in multiples of π** (0, π/2, π, 3π/2, 2π),
  for angles in radians; a curve's tab is named by its legend name when it
  has one.
- The ends of a plot's **x and y range are formulas**: `2*pi`, `-π/2` or
  `sqrt(3)` are read and drawn, and the dialog keeps what was typed.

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
