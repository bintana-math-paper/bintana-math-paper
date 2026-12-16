# Changelog

## Unreleased

- **Keyboard syntax in every formula field.**  The decimal symbol and
  argument separator chosen in **Preferences > Keyboard** now apply to the
  math region's linear source and **Linear source…** dialog, and to the
  formula fields of solve, ODE, plot, 3D plot and matrix regions: fields
  show the chosen symbols (`3,14`, `f(1; 2)`) while their regions keep the
  canonical `.` and `,` source.  `MathSyntax.toDisplay`/`toCanonical`
  translate single and multi-line expressions, lists, ranges (`..`) and
  matrix rows (a `|` row separator inside `[...]` while arguments use `;`).
  Covered by the extended `testSyntaxPreferences` and the `syntax` UI phase,
  which also checks the linear source, solve, matrix, plot and ODE views.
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
