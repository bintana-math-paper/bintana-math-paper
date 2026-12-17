# Opportunities

This page collects what can be improved, added or made easier to use, in one
place, with the evidence in the code and the tests.  It is not a roadmap: the
mathematical increments (solvers, 3D figures, symbolic breadth) stay in
[Plan](plan.md).  This page is about the paper, the window and the work around
them.

It was written from a pass over the README, `docs/`, the application layer,
`lib/mathpaper`, the examples, a full `./tests/run.sh` run and captures of the
sheet on a private `Xvfb`.  Items marked **Done** are already in the tree;
the rest are ordered by what they cost against what they return.

| Effort | Meaning |
|---|---|
| XS | an hour or less |
| S | about a day |
| M | two to four days |
| L | a week or more |

## Where the project is strong

- The suite is an executable contract: 276 library tests, the golden PDF, and
  twenty-eight scripts that drive the real window.  It passes.
- The widget-free library, the worker pass, the per-region cache, the saved
  linear source and the PDF that draws the sheet's own coordinates are the
  right shape; most work below builds on them rather than replacing them.
- Autosave and recovery for saved papers, recent files, the two Insert
  dialogs, Find/Replace, CSV/Excel export and the four export formats are
  already there.

## A. Usability quick wins

| ID | Opportunity | Evidence | Effort | Status |
|---|---|---|---|---|
| A1 | **The unsaved-changes prompt has no Save.** It offers only “Discard changes” and “Keep editing”. | `PaperForm.js`, `whenSaved()` | S | **Done** (Save / Discard / Cancel) |
| A2 | **New paper opens the example instead of a blank sheet.** The menu promises a new paper; Close actually creates the blank one. | `PaperForm.js`, `BtnNew_Click()` | XS | **Done** |
| A3 | **The formula's own tools are unreachable on the sheet.** The in-place editor hides `Header`, so `TeX→`, `MML→`, the linear `Text` mode, `Pick`, `arg+/−`, `row+/−` and the local undo arrows cannot be clicked anywhere. The README documents them. | `PaperForm.js`, `startSheetEdit()`; `MathRegion.form` | S | **Done**: source, LaTeX/MathML, Pick, a Matrix submenu for rows/columns and a Function submenu for parameters; the local history is the sheet's Ctrl+Z |
| A4 | **No standard edit shortcuts on the sheet.** `Ctrl+Z/Y`, `Ctrl+C/X/V` and `Ctrl+D` only worked inside an editor. | `PaperForm.js`, `PageCanvas_KeyPress()` | S | **Done** |
| A5 | **The toolbar's copy button copied the whole paper**, not the selected region, and the “Pick” flow was invisible. | `PaperForm.js`, `BtnCopyPage_Click()` | S | **Done** |
| A6 | **The window title never named the file** or said it had unsaved changes. | `PaperForm.form`, `PaperForm.js` | XS | **Done** |
| A7 | **The status bar showed the Qalculate version**, not the page, and no “calculating” page context. | `PaperForm.js`, `updateStatus()` | XS | **Done** |
| A8 | **A region cannot be moved to another page.** Dragging clamps it to its page; pasting a region from another paper keeps its `page` and can add blank pages. | `Document.js`, `moveRegion()`/`nudgeGeometry()` | S | **Done**: Move to page… in the context menu; a paste from a longer paper lands on the page on screen |
| A9 | **Unit conversion works but is hidden and drawn wrong.** `2 m to ft =` evaluates, but `to` is typeset as an italic variable; `2 m -> ft` evaluates and does not parse, so the region cannot be edited in place. | `MathAst.js`; verified with the engine | S | **Done**: a `convert` node, `to` upright, `->` and `→` read as the same, both sides editable |
| A10 | **A result cannot be copied** as text, LaTeX or MathML; only the whole region can. | `PaperForm.js`, region context menu | S | **Done**: Copy result, and as LaTeX from the result's tree (`Latex.result`) |
| A11 | **Autosave skips papers that were never saved**, exactly the ones a crash loses. | `Recovery.js`, `pathFor()`; `PaperForm.js`, `autosave()` | S | **Done**: each window keeps its own named copy in the cache, and the newest is offered at start |
| A12 | **An unknown function name is silently read as multiplication.** `sinn(x) =` answers `"sinn" · x`; `foo(2) =` answers `2 "foo"`. | `Engine.js`; verified | S | **Done**: the region's error names it (*sinn is not a function the paper knows*, `Engine.unanswered`); the status bar counts it and View > Problems lists it |
| A13 | **With automatic calculation off, nothing marks a result as stale.** | `PaperForm.js`, `edited()` | S | **Done**: the result is amber and the status bar counts it until Calculate |
| A14 | **Find selects the region, not the occurrence**, and has no case/whole-word option. | `PaperForm.js`, `findMatches()`/`findNext()` | S | **Done**: an occurrence count, Match case and Whole word, and the hit in prose is highlighted |
| A15 | **The settings dialogs for data, matrix, solve, ODE and plot have only Close**, no Cancel: every change is already in the region. | `PaperForm.js`, `openRegionSettings()` | M | **Done**: Cancel puts the region back as it was; OK (it was Close) keeps the changes |
| A16 | **Plot ranges are read with `Number()` and no validation**; a bad bound leaves a blank plot with no message. | `Plot.rangeError`, checked by `Plot.draw` and the region's `changed()` | S | **Done** |
| A17 | **No inline completion or hover help** for functions, units and defined variables. | `MathRegion.form`/`MathRegion.js` | M | **Done**: the linear editor and the 2D canvas complete functions, units, constants and the paper's definitions; hovering an argument shows the function's signature and a unit its quantity |
| A22 | **A definition was only in the removed Variables list**: a name's value and the region that defines it were not reachable from a formula, and the palette and Problems were menus away. | `MathRegion.js`, `PaperForm.js` | M | **Done**: hover a name for its value and region, Ctrl+click to go to the definition; a palette filter; the status opens Problems on a click; `tests/definition.sh` |
| A21 | **The Paper tab was a second sidebar tab with an outline and a variables list**: useful for a long paper, but it competed with the palette, had no window test, and Mathcad's model is Find plus redefinition warnings, not a document tab. | `PaperForm.form`, `PaperForm.js`, `Engine.redefinitions` | S | **Done**: two tabs (Math, Pages); the selection is in the status; a redefinition is a warning in View > Problems; `testRedefinitions` |
| A20 | **The Properties tab was a fourth sidebar tab with two editors for what the format bar and the region dialogs already edit**: 51 controls, a whole tab, and a second source of truth for the text style, the result format and a plot. | `PaperForm.form`, `PaperForm.js` | S | **Done**: three tabs; the selection is a line under the Paper lists; `ResultFormatForm` is the detailed result format dialog; plot and per-type settings keep their dialogs |
| A19 | **A window with no paper was the whole workspace with nothing in it**: a toolbar whose every button needs a document, a sheet of no regions and a status line that had to say “No paper”. A start with nothing named opened the example nobody asked for, and Close paper opened a blank one. | `PaperForm.form`, `PaperForm.js`, `Form_Open()` | S | **Done**: a welcome page (New, Open, the recents and the example) with the document commands greyed; Close paper returns there; `tests/welcome.sh` |
| A18 | **The window title is translated but the rest of the UI is not** (the default table headers now use `Locale.Text`, and all other prose is still English). | `PaperForm.js`, `addRegion()` | L | **Done** for the application UI and `Catalog`: 1,497 entries and 26 plurals cover forms, menus, dialogs, context menus, dynamic status, JS-built labels, function descriptions and palette tips; unit names and calculation summaries remain English |

## B. Features

| ID | Feature | Why it matters | Effort |
|---|---|---|---|
| B1 | **Multiple selection** with align/distribute/group, plus Bring to front / Send to back. Today there is one selection and “Align regions” is a heuristic around it. | **Done**: Shift+click selects several; the set drags, nudges, aligns and distributes; Ctrl+G groups and Ctrl+Shift+U ungroups; Bring to front / Send to back reorder the document. | M |
| B2 | **Page navigation**: “Page n of m” in the status (done), Ctrl+PageUp/Down, a go-to-page dialog, thumbnails. | **Done**: the status, the keys, *Go to page…* and a *Pages* sidebar tab of thumbnails that go to the page on a click. | M |
| B3 | **A problems panel** listing errors with jump-to-region and next/previous; the status count does not include data/matrix errors. | **Done** as View > Problems…, with every region's error, a jump and Previous/Next. | M |
| B4 | **Spanish catalogue** for the UI, with the runtime's `Locale` API; the examples and exercise guides are in Spanish. | **Done** for the application UI and `Catalog` (functions and palette): `po/es.po` (1,497 entries, 26 plurals) covers every form, menu, dialog, shortcut, context menu, status line, code-built label, function description and palette tip; unit names/quantities and calculation-library analysis/result summaries stay English for now. | L |
| B5 | **Drag and drop and the clipboard**: a `.mpaper` dropped on the window opens it, a CSV or image dropped on the sheet inserts it, and `Clipboard.PasteImage`/TSV paste feed an image or data region. | **Done**: drops and Ctrl+V for a table or a picture. | M |
| B6 | **A real unit-conversion flow**: a Convert action or palette button, compatible units, and `to`/`->` drawn as an operator. | **Done**: `to`/`->` is an operator, the Units palette has a **to** button, and a math region's context menu has **Convert to…** over the quantity of its result unit; a compound unit is read by its dimensions (`N⋅m` is Energy). | M |
| B7 | **Symbolic helpers**: the engine answers `factor`, `expand`, `simplify` and `normal` through GiAC, each checked with numbers. | **Done**: all four are in `Catalog`, the Functions palette and **Math > Simplify/Expand/Factor**. | S |
| B8 | **A template gallery** (the `examples/` papers) reachable from New or Help. | **Done**: File > Templates (separate from File > Examples) opens a starting point as an untitled paper; examples open read-only, with a bar under the toolbars and an Edit a copy button that makes a copy. | S |
| B9 | **XLSX import** and pasted-table import. `Xlsx` is write-only today. | **Done**: File > Import spreadsheet… and a dropped `.xlsx` become a data region from the chosen sheet; the first row is the header. | M |
| B10 | **Headless export**: `--pdf=<file>` and `--check=<paper>` next to `--capture`/`--mathml`. | **Done**: `--pdf` (tests/pdf.sh) and `--check` (tests/check.sh), which exits 1 and names every region error or dropped region. | S |
| B11 | **3D on the sheet with the mouse**, plus the remaining guide items (Lagrange, gradient field, two parametric surfaces, body–surface curves). | **Done**: Ctrl+drag turns the figure; the dialog draws a gradient field, marks boundary (Lagrange) critical points, the T, N, B frame, a parametric surface may give a `G` that cuts other surfaces, the curve of two parametric surfaces is drawn by projection, and a surface meets a body's boundary in a curve cut to the body. | M |
| B12 | **Packaging**: a Flatpak manifest and the Windows registry entry, with the app icon; the optional `giacflow` server needs a release build. | Nobody installs a checkout. | M |

## C. Robustness and architecture

| ID | Opportunity | Evidence | Effort |
|---|---|---|---|
| C1 | **A region registry**: `parse`/`toData`, the window, `Pdf` and `Latex` all switch on the type; a new kind is complete only if every switch is edited. | **Done**: `Document.kinds` (normalizers), `Pdf.kinds`/`Pdf.heights` (writer and measure), `Latex.kinds`, `Mathml.kinds` and the window's editor/label/default table; a test checks every table has every kind. | M |
| C2 | **Split the window and the large library modules**: `PaperForm` is already split into the `Paper*` modules and `MathRegion` is internal, while `Scene3D.js`, `Document.js`, `Pdf.js`, `Numeric.js`, `Plot3D.js` and `Engine.js` remain the large files. A region-capability descriptor and smaller modules would lower the cost of every change above. | file sizes | M |
| C3 | **The undo stack stores two full JSON snapshots per step**, and stops at 100; with base64 images that is twice the memory it needs. Now each state is one object shared with the step beside it. | `PaperForm.js`, `commit()`/`snapshot()` | S, **done** |
| C5 | **The status error count omits data and matrix errors.** Now a matrix's summary is probed once per input and counted; a data summary too if it throws. | `PaperForm.js`, `regionError()`; `LinearAlgebra.errorOf()` | XS, **done** |
| C6 | **Tests that click pixels**: the UI scripts use `xdotool mousemove x y`; a test hook to invoke a command by name would make refactors safe. | **Done**: `tests/ui` is an in-process Bintana project whose `Driver.js` wraps the real `PaperForm.Form_Open` and drives the real widgets with `Click()`, `Emit()`, `Bounds()` and the real pointer/key handlers (no screen coordinates for menus or dialogs); its `document`, `resultformat`, `textstyle`, `commands`, `example`, `toc`, `unsaved`, `equation`, `facts`, `group`, `tags`, `palette`, `undo`, `untitled`, `snap`, `xlsx` and `plot3d` phases replaced seventeen xdotool scripts, and `tests/ui.sh` runs it from `tests/run.sh`. The `--invoke`/`--save` hooks are gone. The remaining xdotool scripts (`typing`, `editing`, `textedit`, `complete`, `conversion`, `definition`, `clipboard`, `paste`, `drop`, `multiselect`) are deliberately real keyboard/pointer gesture tests. | M |
| C7 | **Coverage**: `Tabular` has no direct test (only through the PDF); no fuzz of `Document.parse`/`MathAst` round trips. | The document round trip compares every region's key, Tabular has direct tests, and `testParseFuzz` fuzzes `MathAst` and `Document.parse` deterministically. | S, **done** |
| C8 | **CI**: `tests/run.sh` ran only by hand. | **Added**: `.github/workflows/tests.yml` checks out the runtime and step-engine siblings, builds them and runs the suite; first GitHub run pending. | S |

## D. Documentation and process

| ID | Opportunity | Status |
|---|---|---|
| D1 | The test count in `plan.md` said 128; the suite has 163. | **Done** |
| D2 | The module map called the matrix eigenvalues symmetric, while non-symmetric and complex spectra are implemented. | **Done** |
| D3 | The README is 940 lines long; a short “Getting started” would help the first ten minutes. | **Done**: contents list and “Getting started” are there; the README stays text-first with no screenshot. |
| D4 | The README, the shortcut dialog and `tests/` should name the same keys; the shortcut dialog now lists the sheet's edit keys. | **Done**: the dialog adds the three sidebar tabs (`Ctrl+1 / 2 / 3`), image crop, formula selection/drag/subscript and undo/redo spellings, and says any edge or corner handle resizes; `commands` checks the sheet. |
| D5 | A release note (version, date, what changed) is missing; `project.btp` says `0.1`. | **Done**: `CHANGELOG.md` has the 0.1 entry, linked from the README. |

## E. Correctness of the calculation layer

These come from a pass over `lib/mathpaper`; they matter more than most UI
polish because a calculation paper must not answer wrongly and quietly.

| ID | Issue | Evidence | Effort | Status |
|---|---|---|---|---|
| E1 | **A plot's saved `ymin`/`ymax` and “equal units” are ignored** for every `y = f(x)` curve: the dialog saves them, `Plot.drawSeries` never reads them. | `Plot.js`, `drawSeries()` | M | **Done**: `Plot.yRange` honours `ymin`/`ymax` and grows y to the x scale, with the curves clipped to the frame |
| E2 | **Scientific and engineering notation is wrong at exact powers of ten.** `1000` came out as `10×10^2`, `1e6` as `1000×10^3`; a value that rounds up to 10 was not carried. | `ResultFormat.js` | XS | **Done** |
| E3 | **The incremental cache misses definitions named only in a solve block's `constraints`**, a 3D plot's `paths` or its level `values`/`gradient`; editing one leaves the old answer. | `Engine.js`, `regionNames()` | S | **Done** |
| E4 | **A unit-aware solve fails on the all-zero seed** even when a valid guess is given, because the probe at the seed throws instead of being skipped. | `Engine.js`, `solveUnitLeastSquares()` | S | **Done**: the equation's unit is read at the first seed that can evaluate it, and a bound crossing a pole finds its root |
| E5 | **A `cases` block without a final else row defines nothing and reports nothing.** It is documented as display-only, but used in a definition the silence is a trap. | `Engine.js`, `casesToIf()` | S | **Done**: a definition without the else row is an error; a top-level block stays display-only |
| E6 | **`Latex.escape` mangled any backslash**: it wrote `\textbackslash{}` and then escaped the braces it had just produced. | `Latex.js` | XS | **Done** |
| E7 | **`MathLatex.unitText` corrupted units with a command**: `\mathrm{kg}\cdot\mathrm{m}` became `mathrm{kg}cdot m`. | `MathLatex.js` | S | **Done** |
| E8 | **`formatSolveValue` hides any value below `1e-12` as `0`**, so a genuine `1e-13 kg` answer or residual disappears. The exact-zero rule is worse (fit noise of `1e-15` then prints), so the real fix is a scale-aware format. | `Engine.js`, `formatSolveValue()` | S | **Done**: an optional scale sets the floor; the matrix summary passes the entry, determinant, inverse, right-hand side and residual scales |
| E9 | **Numeric fields written by hand use `Number()`**: decimal commas, `pi`, expressions and units are refused or read as zero, and a Spanish CSV silently yields no numeric columns. | `Data.js`, `LinearAlgebra.js`, `Engine.js` | M | **Done** for the editable fields; a matrix cell stays unitless by design (README, Known limits) |
| E10 | **`Document.parse` drops an unknown or malformed region silently**, and `toData` drops it again on save. | `Document.js` | S | **Done**: `document.dropped`, and the window names them on open |
| E11 | **Plot samples were computed on the window's thread**, one Qalculate call per point; only plane plots could defer. | `Engine.sample`, `Plot.draw` | M | **Done**: a curve is compiled once and sampled in JavaScript (`Compiled.of`, then `Numeric.plotClosure` for a unit that cancels, a factorial, %); what neither compiles has no samples, and nothing is evaluated per point |
| E12 | **All matrix singularity/symmetry thresholds are absolute**, so a matrix scaled by `1e-9` is “singular” and one scaled by `1e9` is not. | `LinearAlgebra.js` | M | **Done**: every threshold follows the matrix scale; the eigen-solvers normalize the matrix and report a run that does not converge |
| E13 | **PDF link targets are not checked**: any non-`#` target becomes a URI, including `javascript:` and `file:`. | `Pdf.js`, `linkAreas` | S | **Done**: only `http:`, `https:` and `mailto:` become annotations |
| E14 | **LaTeX export repeats the title as body prose and omits images**; a data fit is exported with the default model and a solve block without its constraints. | `Latex.js` | S | **Done**: the title is only \maketitle, an image is a named placeholder, and the data model and solve mode/constraints are written |
| E15 | **MathML export writes the title twice and escapes rich prose literally** (`**bold**`, links, bullets). | `Mathml.js` | S | **Done**: the title is only the page heading, and the inline formatting, lists and links are HTML |
| E16 | **A solve constraint written with the palette's `≤`/`≥` is rejected**; the parser only scans `<`, `<=`, `>`, `>=`. | `Engine.js`, `constraints`; `Catalog.js` | XS | **Done** |
| E17 | **`minerr` drops a declared unit** and never runs the unit-aware path. | `Engine.js` | S | **Done**: a declared unit is refused with a message that says to use `find` |
| E18 | **Bounds and guesses cannot use `pi`, `e`, expressions or units**, which the plan already asks for. | `Engine.js` | S | **Done**: `pi`, `e`, expressions, a decimal comma and a unit the variable declares or infers are read |
| E19 | **`MathAst` cannot read `√(…)` or scientific notation**, so a result with a surd is drawn as plain text. | `MathAst.js` | M | **Done**: `1e-3` and `2.5E6` are one number (`2e` stays 2·e), and `√(…)` already reads as a call and evaluates as `sqrt` |
| E20 | **Two implementations of the persisted shape**: `Document.parse` and `regionData` repeat every field and default; a field added to one and forgotten in the other still passes the round-trip test. | `Document.js` | M | **Done**: `Document.kinds` is the one normalizer both read |
| E21 | **`examples/odes.mpaper` is never evaluated by the suite**, and the PDF tests only assert `Size > 0`. | `tests/` | S | **Done**: the ODE paper's twelve regions evaluate, its nine dsolve answers and both curves sample, and its PDF keeps five pages |

## F. Stabilization review (December 2026)

A pass with feature work stopped: the suite, the templates and examples
opened on a private `Xvfb`, and the paper typed the way a newcomer types it.

| ID | Issue | Evidence | Effort | Status |
|---|---|---|---|---|
| F1 | **A letter after a number replaced the number.** `a:3m` gave `a := m`, `c:12 kg/2` gave `c := kg/2`; a name typed after a Space selection replaced the selection (`v*2` Space `s` became `s`). The most common input of the paper lost data without a word. | `MathEdit.typeAt`; `MathRegion.js`, Space | S | **Done**: an implicit product (`3 m`), a lone number and a space wait for the unit; `tests/typing.sh`, `tests/editing.sh` |
| F3 | **A Greek name could not be defined**: `ρ := 1000 kg/m^3` was refused (*not a variable or function name*), and `ρ*2 =` then answered with Qalculate's plastic number, 2.649, with no word.  The same for `φ` (golden ratio), `σ` (Stefan), `α`, `γ`, `τ`, `θ`, `δ`, and every other Greek letter of the palette. | `Engine.start` | XS | **Done** |
| F4 | **A lone letter was whatever Qalculate had under it**: `t` a tonne, `h` an hour, `d` a day, `a·b` an are times a barn (`0.01 μm⁴`), `φ` 1.618. | `Numeric` (`Engine.symbolLetters`) | S | **Done**: a name with a warning, unless it is an SI letter or written as a unit (`testSingleLetters`) |
| F5 | **Nothing told a unit from a name on the sheet**, so `b` read as a barn looked like a variable. | `MathLayout.unitNodesOf`; `EquationForm` | S | **Done**: an optional Units style (upright face, own color) in Format > Equation format, off until set |
| F6 | **A variable named `h` drew as a missing-glyph box**: the math italic block has a hole at U+1D455; the italic h is U+210E. | `MathLayout.mathItalic` | XS | **Done** |
| F7 | **A one-letter name on the left of `:=` was upright** (`v := …`) while the same name on the right, and `mass :=`, were italic. | `MathLayout.signatureBox` | XS | **Done**: the left side goes through `symbolBox` |
| F8 | **The sheet's tooltip covered the paper** whenever the pointer rested on it, which is always. | `PaperForm.form` | XS | **Done**: removed; selecting a region names its kind, and its error or warning, in the status bar |
| F9 | **Three toolbar icons said something else**: Solve was Find's magnifier, ODE a play button beside Calculate, New page the Document properties icon. | `PaperForm.form` | XS | **Done**: `x=?`, `y′` and a pages icon |
| F10 | **The menus hid the main shortcuts**: Ctrl+N/O/S/E/M/T belonged to toolbar buttons, so File and Insert did not show them. | `PaperForm.form` | XS | **Done**: they belong to the menu items |
| F11 | **A data fit's summary ran past the right margin** (standard errors and intervals on one line), and a long matrix summary could too. | `Pdf.wrapLines` | XS | **Done**: broken after a comma outside brackets, for the sheet, the measure and the PDF |
| F12 | **A plot's axes wrote only their two ends** (`-1.000`, `6.283`) over a grid in quarters, and a data fit stopped short of the last point because the frame ended on the largest value. | `Plot.ticks`, `Plot.yRange`, `Data.draw` | S | **Done**: grid and numbers at round values, an automatic range ends on them; the golden text follows |
| F13 | **Scientific notation could not be typed in 2D**: `2e5` became `2 · e5`, while the linear source reads it as 200000. | `MathEdit.mantissaOf`/`exponentSign` | XS | **Done** |
| F14 | **Formulas stood far apart**: a one-line formula (12 pt of ink) reserved 42 pt, so a template, an old flow paper and lines typed with Enter read as islands rather than lines. | `Pdf.heights` (math) | XS | **Done**: the ink and 8 pt of air, at least 22 pt; `tests/clipboard.mpaper` now places its regions |
| F15 | **Solve and ODE blocks were monospaced source** beside typeset math regions, and a plot legend's labels sat half a row under their swatches. | `Pdf.solveRows`, `Pdf.odeEquation`, `Plot.drawLegend` | S | **Done**: equations and answers set as formulas; a system, a DAE or an unreadable line stays text |
| F16 | **One point outside an equation's domain stopped the whole solve**: `√x + y = 3, x − y = 1` failed with *needs scalar equations, got −3 + 0.0032i* because a seed's derivative looked at x < 0; and a root stopped at a residual of 1e-7 showed wrong digits (`asin(x) = 0.5` gave 0.4794255445). | `Engine.solveNonlinear`, `Engine.slope` | S | **Done**: such a seed is given up, a derivative is one-sided at a domain edge, a root is polished, and *no real solution* says so (`testSolveDomain`) |
| F17 | **A matrix region was written out**: `1, 2` / `3, 4` and `det = -2`, `inverse = [[-2, 1], [1.5, -0.5]]`. | `Pdf.matrixRows`, `Pdf.drawRows` | S | **Done**: set in brackets with textbook names; a matrix or solve block grows to its formulas on the sheet; the golden text follows |
| F18 | **A literal subscript could not be typed or seen**: `_` did nothing in the 2D editor, `.` after a name replaced it with `0.`, and `v_0` was drawn with its underscore. | `MathEdit.typeAt`, `MathLayout.symbolBox`, `Mathml.node` | S | **Done**: `.` or `_` starts the subscript, v₀ on the sheet and in the PDF, `<msub>` in MathML; the caret in such a name goes to its ends |
| F19 | **A derived unit from another field named a mechanics answer**: `(3 m/s)^2` was 9 Gy, `g h` 19.62 Gy, `1/g` 101.9 mm/Sv, `2 mol/s` 2 kat. | `Engine.evaluate`, `Engine.oddUnit` | XS | **Done**: in base units without a prefix, unless the source writes that unit or asks with `to` (`testBaseUnits`) |
| F20 | **Show steps explained another problem**: `diff(x^2 sin(x), x)` was sent to GiAC as `x ^ 2 sin(x)`, which binds the juxtaposition first, and the dialog derived x^(2 sin x) step by step; the chain was consistent, so the check passed. The header and answer were also laid out with estimated widths (`x ²`, `sin ( x )`). | `StepSource.engine`, `StepsForm` | XS | **Done**: products go to GiAC with their sign; the header and answer are measured by the painter |
| F21 | **`pi` and `infinity` were drawn as words** (`sin(pi/6)` in italic letters) where `π` typed was a sign. | `MathLayout.shownName` | XS | **Done**: drawn π and ∞ on the sheet, the PDF and MathML; the source keeps its spelling |
| F22 | **Numbers a space apart were joined without a word**: `4 1/s` was 41/s, `x^2 3` x^23, `f(2 3)` f(23), drawn as products. | `Engine.joinedNumbers` | XS | **Done**: a warning naming the number read; `1 000 000` keeps its meaning |
| F23 | **A slash was drawn in one order and computed in another**: `2.010 kg/0.010 kg` (the physics sampler) was drawn (2.010 kg/0.010)·kg while Qalculate computed the ratio of masses; `6 / 3 m` drawn (6/3)·m was 6/(3 m). | `MathAst` (`denominator`, `spaceAfter`) | S | **Done**: the parser reads a slash as it is computed -- spaced, the juxtaposition after it; tight, a number with its unit, a plain fraction between numbers (`testDivisionReading`) |
| F24 | **A chain checked only against itself**: the F20 slip passed `GiacFlow.Verify` because the derivation was consistent with the problem the engine was sent. | `StepSource.agrees`, `StepsForm.show` | S | **Done**: the engine's answer must be the paper's own value at sample points (a constant apart for an antiderivative), or the steps are refused; what cannot be told is not refused |
| F25 | **Two undo histories in sight**: the Calculator palette had ↶ ↷ for the formula editor's own history beside the toolbar's sheet undo; and the digits field opened with its text selected, because GTK gave it the first focus. | `Catalog`, `PaperForm.Form_Open` | XS | **Done**: the palette keeps calculator keys; the sheet has the keyboard from the start |
| F26 | **The settings dialogs carried the region's sheet header**, with a × (Remove this region) beside Cancel and Close; the plot's curve hint was cut to "lines: y = f(x), …", its x axis name ran off the canvas, and the ODE order was a bare "1" beside "stiff". | `PaperForm.openRegionSettings`, `PlotRegion.form`, `Plot.drawSeries`, `OdeRegion` | XS | **Done**: no header in a dialog, the hint on its own row, the axis name inside, the order written y′, y″ … |
| F27 | **No gravity but a user's `g`, and units hidden in silence**: `g` is the gram, so standard gravity had to be defined by hand; and after `m := 2 kg`, `20 m` meant 20 times the mass with no word. | `Engine.constants`, `Engine.warnHiddenUnits` | S | **Done**: ℊ on the palette is standard gravity; a hidden unit the paper also writes after a number warns in both regions |
| F2 | **Answers Qalculate left without a message were shown as values**: `2 kg + 3 s =` answered `2 kg + 3 s`, `1/0 =` answered `1 ∕ 0`, `w*3 =` answered `3'w'`. | `Engine.evaluate`, `Numeric` | S | **Done**: mismatched units and division by zero are Numeric's errors; an undefined name is a warning without the quotes (`testSilentAnswers`) |
| F28 | **The Pages thumbnails had no edge and the mark stayed on the page before**: a white page on the sidebar's own background had no shape, and a click landed on a fractional page top while `ScrollY` read back rounded, so `pageAtTop` answered `N - 1`. The sheet showed the right page and the status and blue border did not. | `PaperForm.js`, `refreshPages()`, `pageAtTop()` | XS | **Done**: a hairline edge on every thumbnail, and a page whose top is within a pixel of the scroll line is the page in view; `tests/pages.sh` |
| F29 | **A 3D surface was cut at a removable singularity**: `z = sin(x)/x` sampled at `x = 0` gave NaN, and the two columns of quads around it were dropped, a slot in the cylindrical surface of guide exercise 5. | `Scene3D.explicitMesh` | S | **Done**: a sample the expression leaves undefined is filled from the two sides when they agree, so the limit is the point; a pole or a jump keeps its hole (`testPlot3DRemovableSingularity`) |
| F31 | **The Math palette was cut when the sidebar narrowed**, and a `Flow` per group brought its own Scroller: one scroll per section and only one line of each group. | `PaperForm.js`, `buildPalette()` | S | **Done**: a `Flow` whose width follows the sidebar (`fitPalette`, a timer after a drag, the height measured after the wrap) and the one `PaletteScroller` for the tab; `tests/palette.sh` |
| F30 | **The sidebar could not be resized**: the sheet's canvas was as wide as the view, and a `Scroller` hands its child its minimum, so the `Split` had no room to give; the divider was frozen. The fixed `Width: 270` on the tabs also pinned the other side, and every `View > Math palette` reset the position. | `PaperForm.form`, `PaperForm.js`, `renderPageView()`, `setSidebar()` | S | **Done**: the sheet's own width is the scroller's minimum, the surface is centred and the scroller wears the desk's grey, and `sidebarWidth` is remembered; `tests/split.sh` |
| F32 | **A resize could leave the page, and `snapEdge` ignored the squared paper and baseline grid**. | `SheetInput.js`, `Document.snapEdge` | XS | **Done**: each resized box stays within its page and edges meet the grid/baseline under the same Snap switches as dragging, without a guide line for a grid snap; `testGuidesAndSnap`, `guides` UI phase |
| F33 | **Plot exports dropped saved settings, and new tables started with Spanish headers**: LaTeX and MathML wrote only the expression and x range, while the y range, equal scale, pi marks, labels, axis names, curve styles and legend were lost. | `Latex.js`, `Mathml.js`, `Plot.js`, `PaperForm.js` | S | **Done**: `Plot.description` writes every saved plot setting in both exports, and new tables use `Locale.Text` for their *Column 1* / *Column 2* headers; `testPlotFormat`, `regions` UI phase |
| F34 | **The formula editor ignored the desktop input method** and the Pages/Properties panel was not keyboard- and reader-accessible. | `MathRegion.js`, `MathCanvasUI.js`, `PaperMenus.js`, `PaperProperties.js` | S | **Done**: 2D text arrives through `InputMethod` (`TextInput`, underlined `Preedit`, `SetCaret` for candidates), Pages thumbnails take focus and open with Return/Space, page tool buttons stay focusable and named, Properties captions use `Label.For` and `AccessibleName`; `tests/typing.sh`, `inline`/`pagesOps`/`framePanel` UI phases |
| F35 | **The formula canvas and palette filter had no accessible name**, and a keyboard-focused Pages thumbnail had no visible focus ring. | `MathRegion.form`, `PaperPalette.js`, `PaperMenus.js` | XS | **Done**: both controls carry an accessible name, and a focused thumbnail draws an inner blue ring on GotFocus/LostFocus; `inline`/`palette`/`pagesOps` UI phases |

## Suggested order

1. **Spanish catalogue completion**: A18/B4 now cover the whole application
   UI and `Catalog`'s functions and palette; unit names/quantities from
   `UnitCatalog` and calculation-library analysis/result summaries are the
   remaining optional polish.
2. **Structure**: C2's remaining large modules (`Scene3D`, `Document`, `Pdf`,
   `Numeric`, `Plot3D`, `Engine`) and a UI region-capability descriptor.
3. **Scale**: C8's CI breadth/cache and B12's packaging of the step engine.
4. **Done**: accessibility, shortcut-sheet and README polish (F32–F35,
   D3/D4); the symbolic menu is done (B7).

Every item that changes what a person sees should land with its README line,
its documentation line and the test that pins it, as the repository rules ask.
