# Architecture

Bintana Math Papper is a single-window application made of a widget layer and a
widget-free library.  The document is a calculation paper: an ordered list of
regions, each with a source.  The source is what is saved, what is edited and
what the engine evaluates; a result, a 2D layout, a solve answer or an ODE
curve is a view recomputed from it.

```text
PaperForm
  ├── TextRegion      prose, with inline math in a rich paragraph
  ├── TableRegion     a grid of text cells
  ├── TableForm       a table's name, header, borders, alignment and style
  ├── RegionFormatForm  borders and background fill of selected regions
  ├── ImageRegion     a base64 picture
  ├── ImageForm       crop and display size of an image
  ├── SeparatorRegion a horizontal rule
  ├── SnippetForm     Insert > Snippet: search, insert or delete saved snippets
  ├── SnippetSaveForm name and description of a saved selection
  ├── Latex           the paper as a LaTeX document
  ├── MathRegion      linear source + 2D canvas + result
  ├── PlotRegion      curves + range + plot
  ├── PlaneTask       a plane plot traced in a worker (Task)
  ├── EvalTask        the paper evaluated in a worker (Task)
  ├── SceneTask       a 3D scene built in a worker (Task)
  ├── Plot3DForm      a list of objects (surfaces, points, curves, intersection, levels, tangent), scene settings + a preview that turns
  ├── SolveRegion     equations + variables + numeric answer
  ├── OdeRegion       y' = f(x,y) + range + curves
  ├── StepsForm       a step engine's answer, step by step (the optional giacflow library)
  └── FactsForm       a region's kind, source, result and a function's analysis

lib/mathpaper
  Document → Engine
      │
      ├── Numeric ── Formatter, Special (`=` on BigFloat intervals), Optimize
      ├── Units ── UnitCatalog (quantities, conversions, unit systems)
      ├── Worked (worked operations: dispatch, shared helpers, answer checks)
      │     └── WorkedVector, WorkedLinear, WorkedStatistics, WorkedNumerical,
      │         WorkedAlgebra, WorkedOde (one class per topic)
      ├── Symbolic ── SymbolicCheck (calculus by GiAC, the optional giacflow library)
      ├── Compiled (closures of doubles for plots and solvers)
      ├── MathAst ── MathLatex
      ├── MathLayout ← MathEdit
      ├── OdeSolve
      ├── StepSource (the optional giac engine's bridge)
      ├── Snippets (named fragments: normalize, extract, search)
      ├── MathSyntax (keyboard decimal/argument symbols; canonical source)
      ├── Plot ── Plane ── RegionBounds
      ├── Scene3D ── Plot3D
      └── Pdf
```

The library is loaded by the application through `uses: ["mathpaper"]` and by
the tests through the same manifest.  It must keep working in a `main` project:
no library file may construct a widget or depend on a display.

## Module map

### `Document.js`

Defines `bintana-mathpaper/1`:

```json
{
  "format": "bintana-mathpaper/1",
  "title": "A calculation paper",
  "regions": []
}
```

Every region may also carry the document-local `tag` a `#tag` link reaches,
a `frame` of optional border lines, background fill and padding, or `locked`
when the user protected it from editing.  They are read by `Document.parse`
and `Document.regionData`, so they are saved and cloned, and left out of
`regionKey`/`resultKey`, since they change no result.  A frame's sides (`top`, `right`, `bottom`, `left`) each have a
width and colour; `Pdf.draw` paints its fill behind the region's content and
strokes the lines around the box `Pdf.frameRect` computes (`Pdf.frameBox`
plus `frame.padding`, a formula's ink box or another region's placed
rectangle).

`Document.regionStyles` keeps custom reusable **frame styles** only (borders,
fill and padding; no text style or alignment); `Document.defaultRegionStyles`
provides the built-ins *Title highlight*, *Note highlight* and *Code block*.
`Document.regionStyleSpec` and `Document.regionStyleForRegion` compare the
frame alone and feed the format bar's Frame combo and the context-menu frame
style submenu.

The region kinds are:

| type | persisted fields |
|---|---|
| `math` | `source`, `nameStyles`, `numberStyles`, `evaluate` (`false` is display-only) |
| `text` | `source`, `style` (a name from `textStyles`), `align`, `rich`; `toc` and `tocTitle` for a generated table of contents; `id` and `next` for a linked continuation |
| `table` | `rows` (array of string arrays), `header`, `align`, `border`, `style` |
| `image` | `data` (base64), `pixelWidth`, `pixelHeight`, `crop`, `alt`; display size in the region geometry |
| document | `title`, `precision` (1–15, default 10), `margin` (24–96 pt, default 48) |
| `plot` | `expression`, `xmin`, `xmax`, `labels` |
| `plot3d` | `title`, `surfaces`, `curves`, `range`, `points`, `references`, `tangents`, `panels`; `view` beside them |
| `solve` | `equations`, `variables`, `guess`, `bounds`, `weights` |
| `ode` | `expression`, `x0`, `y0`, `dy0`, `x1`, `steps`, `tolerance`, `event`, `stiff`, `order`, `dae` |
| `pagebreak` | none; starts a page in flow layout |
| `separator` | none; a horizontal rule drawn across its geometry |
| `control` | `name`, `kind` (`slider`, `stepper` or `check`), `min`, `max`, `step`; the value is the linked scalar definition's source |

`Document.parse` is deliberately defensive: unknown region kinds are dropped,
missing fields get defaults and a non-document throws a sentence.  `toData`
writes only the persisted fields.  One normalizer per kind in `Document.kinds`
reads a raw region into that shape; `parse` and `regionData` both use it, so a
field cannot be read and not saved, or saved and not read.  `cloneRegion` is
the single constructor for
copies used by duplicate, region clipboard and page clipboard.  Result fields
(`result`, `error`, `warning`, `latex`, `approximate`, `samples`, `series`, `names`,
`xmin`, `xmax`) are never serialised.  The complete field reference, including
the flow layout used when coordinates are omitted and a headless way to check
a hand-written paper, is [File format](format.md).

The example paper and the notation sheet are `Document` constructors, so the
"New" document and the demo use the same shape as an opened file.

### `Engine.js`

Owns all evaluation.  A document pass (`Engine.evaluateDocument`, its
questions to GiAC sharing one server between `GiacFlow.Begin` and `End`) is:

1. Collect every `name := expression` definition from math regions and the
   paper's names and functions (`Engine.prepare`).
2. Reset every region's result fields (a cached region is restored).
3. Build a dependency graph over definition base names, excluding function
   parameters and self references, and topologically order it.  A cycle marks
   the regions involved and stops those definitions.
4. Answer the definitions in graph order (`Engine.ownDefinition`).
5. Evaluate solve regions in document order.
6. Evaluate ODE regions in document order.
7. Build the scene of each 3D plot (`Scene3D`; its data and fits read
   the paper's columns through `Compiled.paperColumn`, with the names of
   the last paper prepared, `Engine.sceneNames`, and a worker is sent them
   by `Engine.sceneRequest`), so a surface sees the
   definitions.
8. Evaluate remaining math expressions in document order.

In the worker, after the pass, `Engine.watchValues` evaluates the window's
Watch list against the same names: each source becomes `{ source, text,
approximate, error }` (one error per row, region counters unchanged), and
`Engine.passMessage(document, watches)` / `workPass` carry it beside the
regions; the window's fallback calls the same method after its pass.

Expressions therefore see definitions written below them; expression results
themselves are not a dataflow graph.  A failed region records `error` and the
pass continues.  There is no calculator to reset: the paper's names are the
pass's `engine.names` (a name defined once, without parameters, by its
source) and `Compiled.functions` (a function the paper defines), both built
again by `prepare`.  `Numeric` writes a result in the system's coherent unit
with no prefix unless `to` asks, so a region with a result format spells the
value (`1.234 × 10⁻⁴ m/s`), not `123.4 µm/s`.

`Engine.expandCalculus` writes out, in `diff`, the vector calculus a guide
asks for: `grad`, `div`, `curl`, `jacobian`, `hessian`, `laplacian`,
`taylor` in several variables (each multi-index's derivative at the point by
`diff`'s fourth argument, one variable after another, a variable of order 0
put in; the polynomial's variables made unknowns of their own), and `diff`
or `integrate` of a vector, or of a function the paper defines as a vector
(`Engine.vectors`, from the pass's definitions), component by component;
`Symbolic.vectorAnswer` uses it before GiAC sees the formula.  A limit is
read in either order (`MathAst.limitParts`: the variable is the bare symbol,
or the one the body uses; the palette and LaTeX write `limit(f, x, a)`, and
the layout and MathML draw "lim x→a" from either), and `integrate(f, x)`
with a bare symbol is the antiderivative.

A definition whose right side has calculus is worked out once by GiAC
(`Engine.workOut`, in the definitions' dependency order): `Symbolic.answer`
in exact mode, the parameters kept as free names (`x := 5` elsewhere leaves
g(x) := diff(x^3, x) the parameter's), no `+ C`, checked as any answer.
The result is the region's `worked` (`{ from, text }`, a runtime field the
worker hands the window and the cache keeps), and `Engine.workedSource`
puts it in the paper's names and `Compiled.functions` while the source is
the one it came from: Numeric, the solvers and the plots compute with
2x·y + cos(x), not with a derivative at every point.  A definition by a
dsolve, `Y(x) := dsolve(…)`, is worked out the same way
(`Engine.odeFunction`): GiAC's desolve, checked, or `OdeSolve` written out
by GiAC, when the solution is one explicit formula in the definition's
parameter (a parameter named otherwise takes the equation's variable's
place; an implicit solution, a system or one with a free constant is not
worked out).

A definition's own answer is the paper's (`Engine.ownDefinition`): a name
is Numeric's value of its worked source, in the region's format, and a
final error (a division by zero, a sum of two dimensions) is the region's;
a function is its source, read and not evaluated, since its parameters'
units are its calls'.  A definition the paper reads but cannot evaluate --
a name defined twice, a dsolve that is not worked out, a value Numeric
cannot read (`p := x^2 + 1`) -- is kept as its formula, with an empty
result; a region that uses it is answered as any other formula is (GiAC's
formula in free names) or says what it cannot do.  `Engine.ownDefinitions`
counts the definitions answered.

An `=` formula in names with no value (`x^2 + 2x + x`, `Y(u)` of a
function the paper defines) is GiAC's exact answer, checked as `→`'s is
(`Symbolic.formula`), when every free name is written as a variable is
(a letter, then `_` or digits): a longer word is no variable.  A name the
paper does not define keeps the warning `not defined, kept as a symbol`.

The worked operations (`Worked.js` and a class per topic, `WorkedVector.js`
…`WorkedOde.js`) are the paper's student-facing layer:
`dirderiv(f, [x, y], [a, b], [u1, u2])` is `∇f(P) · u/|u|`, and
`tangentplane(f, [x, y], [a, b])` answers the explicit plane
`z = f(P) + ∇f(P) · (X − P)`, while `tangentplane(F = c, [x, y, z], [a, b, c])`
answers the implicit surface's plane `∇F(P) · (X − P) = 0`, expanded: the two
variables make it explicit, three make it implicit.  The variables may be
left out (the free names of `f` in `x, y, z` order are taken), and a point
may be positional `[1, 2]` or named `[x=1, y=2]`.  GiAC computes the partial
derivatives at the point; the answer is checked here with numbers: a
difference quotient for the gradient in the directional derivative, and the
value, normal and linearity of the plane at the point (the implicit form
also requires the point on the surface).  Each has its formula card
(`Worked.formulaCard`) and its chain (`Worked.steps`): the gradient at the
point, the length and unit direction, and the dot product for `dirderiv`; the
value and derivatives at the point, the plane formula, and the simplified
equation for `tangentplane`.  The layer is Math Papper's, not giac-flow's:
giac-flow only steps native GiAC expressions.

A source that is a `dsolve` call is GiAC's `desolve` first
(`Symbolic.dsolve`), then solved by `OdeSolve`, whose algebra is GiAC's too, which
answers the solution with its own unknowns and their names, and written out
by GiAC (`OdeSolve.shown`): the solver's text, its simplify, normal and
expand, the shortest, each side of an implicit solution on its own and
without fractions unless one side is the constant alone (C1 = y²/2 + x,
which goes first), exp(u) as e^u and exp(u)^n as e^(n u), abs(u) as |u|.

A `cases([...])` source with a final single-cell row is rewritten to nested
`if(cond, expr, else)` (`Engine.casesToIfSource`) before it is evaluated or
compiled; without that row it stays display-only.  The source keeps the
`cases` syntax.  An `align([...])` source is display-only:
`Engine.hasAlignSource` stops evaluation and keeps the derivation as
notation.

`Engine` also owns:

- `Engine.solveBlock`: linear extraction, Gaussian elimination, normal
  equations for weighted least squares, Newton/Gauss-Newton with a line search
  for nonlinear systems (residuals compiled once by `Numeric.compile`, a
  four-point Jacobian, a fit stopping on a step 1e-12 relative to its
  values), deterministic seeds, optional guess/bounds, and GiAC's exact solve
  (`Engine.solveSymbolic` for one equation, `Engine.solveSystemSymbolic` over
  `Symbolic.system` for a square system, each root checked) that gives unit
  answers when the numeric path cannot.  An overdetermined unit block goes to
  `Engine.solveUnitLeastSquares`: `inferUnits` fills missing units from
  equations where only one variable has an unknown unit, residuals are
  converted to the unit they had at the seed, and `unitWeightScales` makes the
  squared weighted residuals share a unit.  `Engine.solveResidual` evaluates every
  equation at each numeric root and reports the largest absolute residual;
  `Engine.solveDiagnostics` adds standard errors, the covariance matrix, the
  condition number of the weighted normal matrix and a 95% normal interval for
  a linear least-squares fit with residual degrees of freedom, and
  `Engine.nonlinearDiagnostics` does the same from a numerical Jacobian at each
  nonlinear root.  The interval is `solution ± 1.96·SE`, not a t interval.
  `Engine.solveIterations` adds the Newton/Gauss-Newton iteration count and the
  residual at each accepted root.  Unit/symbolic roots are skipped;
- `Engine.evaluateOde`: RK4 for one equation or a vector system, or adaptive
  Dormand-Prince 5(4) when `tolerance` is set, with an optional event that
  stops at its first crossing; an `x1` of two ends `a, b` around x0 is two
  runs from x0 (`evaluateOdeFrom`), the steps shared in proportion, joined
  into one curve from a to b;
- `Engine.sample`: numeric plot samples through `Compiled.of` or
  `Numeric.plotClosure`, with only the plot variable `x` given a value;
  what neither compiles has no samples (each is null).

The `giacflow` library is a separate repository (`../bintana-giac-flow`),
named `giacflow?` in the library's `uses`: without it the paper's calculus
has no answer, and everything `Numeric` reads still does.

### `Data.js`

`Data.records` reads a CSV's or TSV's cells as they are written, the
import's reader.  The rest is least squares for the paper's fit functions
(`polyfit`, `expfit`, `powerfit`, `logisticfit`, `regress` and their
`…c`/`…stat`/`…band`, in `WorkedStatistics.fit`), on points
`[{ x, y }]` (or `[{ xs, y }]`): `Data.polynomial` fits degree 0–5 through
a QR solve, `Data.multipleFit` a design `[1, x1, x2, …]` the same way, and
`Data.nonlinear` fits `a exp(b x)`, `a x^b` or a logistic curve by
Gauss-Newton with Levenberg-Marquardt damping and a line search from fixed
starts (`Data.modelStarts`), linearizing the final Jacobian for the
covariance.  `Data.diagnostics` turns a linear fit's QR triangle into
standard errors, 95% normal intervals, the covariance and the residual
standard deviation, and `Data.bandRow` is the confidence or prediction
interval at a design row.  There is no data region: a table holds the data
(`Tabular`), formulas fit it and a 2D plot draws it.

### `Tabular.js`

`Tabular.value` is a table region as it is kept: every row as long as the
widest, a cell its text or `{ text, … }` with its look (`Tabular.text`,
`Tabular.look`, `cellValue`), a `columns` entry per column, and a `name` only
when it is one the paper can use (`nameOk`).  `Tabular.definitions` is what
a named table defines -- each all-number column as `heading := [a; b; …]`,
the table as `name := [ … ]` -- which `Engine.definers` hands the pass as
math regions of the table's own (their first error is the table's).
`Tabular.csv` and `Tabular.xlsxSheet` are its Export (the table's menu,
`PaperContext.exportTable`).
`Tabular.layout` measures the columns (a column's own width or its widest
text's, with a painter or `Text.Width`; narrowed to the region when they do
not fit, never stretched to it), the rows and the fonts; `Tabular.width` is
the drawn width, which `SheetGeometry.regionContent` makes the region's
box, its hit area and its editing ring, as a formula's ink is; `draw` paints backgrounds,
grid lines and cells with it, and the editor finds a cell with `cellAt` and
`cellBox`.  `Tabular.height` is the flow height from the text style's line
height.  A header row is bold.
The `table` region keeps `rows`, `columns`, `header`, `name`, `align`, `border` and `style`;
a table added from the menu starts with localized *Column 1* / *Column 2*
headers.
the sheet and the PDF call the same draw.

The File menu's **Save as…** asks for a path and calls the same `save`;
**Print…** hands the hidden `PrintArea` to `Printer.Send`.  That control's
`Paginate` answers `Pdf.pageCount` and its `DrawPage` calls `Pdf.drawPage`,
the same sheet body `Pdf.write` uses, scaled into the paper the printer
gives.  `Pdf.write` and the print dialog therefore draw one implementation.
While a saved paper is dirty, `PaperForm.autosave` writes
`<paper>.autosave` every half minute through `Recovery`, and `open` offers
that copy after a crash; `save` and a clean close remove it.

`Pdf.pageBitmap` is the same page as a `Bitmap` (a PNG export in File >
Export), drawn with `Drawing.ToBitmap` when the runtime has it.
`Pdf.regionBitmap` is one region instead — a graph, text, formula, table,
matrix or solve/ODE block — and `Edit > Copy the region as an image` puts
its PNG on the clipboard.  `Pdf.selectionPages` groups selected regions by
page with the union of their measured boxes (frames' padding and stroke
included) plus 4 points of white; `Pdf.selectionBitmap` and
`Pdf.writeSelectionPdf` draw one group as PNG (144 dpi) or a one-page vector
PDF, without page chrome, outline or links.  The window's File > Export and
context menu crop a selection that way and write `name-pN` when the
selection spans pages.  `Document.snapshotsValue` normalises the paper's
`snapshots` list (names unique, valid tags, 16 targets per set, 32 sets);
`PaperSnapshots` writes each target as `<paper>-<set>-NN.png` through the
same selection bitmap, and `PaperSnapshots.autoExport` runs from
`PaperFiles.save` for sets marked `auto`, reporting a missing tag in the
status without aborting the save.  `SnapshotForm` edits the list in one
undo step through `PaperSnapshots.saveList`.

`Pdf.pageMap` is now the **old flow's** layout: it computes the page, y and
`startsPage` of every region from natural heights, and `Document.placeFlow`
uses it once to give an old document its coordinates.  The PDF itself reads
the geometry, so the sheet and `Pdf.write` share the coordinates rather than
the map.
A `pagebreak` region is a flow-layout page start and exports as `\newpage`.
The application's geometry pages live in `document.pages` (`{ id }` in
order): `Document.pageCount` is the larger of that list and the highest
region page, `Document.addPage`/`removePage`/`movePage` shift or remap the later regions'
`page` (and `movePage` reorders the `pages` list with its regions), and
**Insert > New page** appends a page with the insertion crosshair on it
instead of adding a hidden anchor.  In the **Pages** tab,
thumbnails are focusable DrawingAreas named *Page n* (Return or Space goes to
the page, and a focused thumbnail draws an inner blue focus ring on
GotFocus/LostFocus) and each page's Before/After, arrow, duplicate and remove
buttons carry an accessible name and stay in the tab order.
`PaperRegions.insertPage` inserts a blank page before/after a thumbnail,
`duplicatePage` clones that page's regions onto a new page (text copies its
visible slice as a standalone story; tags and locks do not travel),
`movePage` reorders pages, and `removePage` removes only an empty one.  Old geometry `pagebreak` anchors
are still read, drawn by `SheetView.drawPageBreak`, and pruned by
`Document.prunePageAnchors` once another region shares the page;
`Latex.document` emits `\newpage` on a change of geometry page.
`Document.repeatsOnFollowingPages` reads a region's display-only `repeat`
flag, and `Document.repeatsOnPage` checks that the page is its own page or a
later one, up to `repeatUntilPage` when set (default none): the region is
drawn on its page and the pages after it, not before.  `SheetView.PageCanvas_Draw`
draws it there on the sheet and `Pdf.drawPage` on the printed pages, at its
own `x`/`y`, while it remains one selectable region on its home page and
stays out of `Document.regionKey` and `Document.resultKey`.
`Document.repeatUntilPageValue`/`repeatUntilPageOf` normalise and read the
last page (0 = to the end), which `PaperProperties.applyRepeatUntil` edits and
the status names (*repeats on following pages* or *repeats through page N*).
A `repeatUntilPage` earlier than the region's page is raised to its page.  For
a repeated text region, `Pdf.repeatedRegion` makes a per-page copy (from its
`_flow` slice when it has one) with `{title}`, `{page}` and `{pages}` filled
in like the header/footer; the document keeps the template.  **Region >
Repeat on following pages** toggles the flag and **Until page** in Properties
sets the end.  `SheetGeometry.snapContext` copies a repeated region's
rectangle onto the drag's page only when it appears there, so a region on any
page snaps to a visible repeated header, footer or rule.

Text frames name a story in `document.stories`: `Document.syncStories` gives
every text frame a `story` id, makes every linked chain share its head's
story, keeps the head's legacy `source`/`rich` in step with it, and removes
unused stories.  The serialized file writes the `pages` and `stories` lists
beside the flat `regions` array, so older files keep opening and new files
keep their legacy head text fields.
A `separator` region is a horizontal rule; its flow height is 16 points and
its LaTeX export is a `\rule`.

A region's `x` is its own (the old flow put every one at the document
`margin`); the header, the footer, the watermark and the migration use the
margin and the page.  A text
region is one Pango layout per block: `Pdf.textLayout` measures it with
`Text.Height` in the region's style font, and `Pdf.drawText` draws the same
blocks with `Painter.Text({ Width, Markup, Align })`.  The break, the
alignment, the bold/italic runs and the line height are Pango's in both, so
`Pdf.height` (the sheet's geometry and the page map) reserves exactly the
height the paragraph draws in, in the sheet, the print preview and the PDF.
`Text`, the `Drawing` painter and a widget's painter share the desktop's font
resolution, so the measurement holds without a painter.

A block with inline math is laid out by `Pdf.layoutMixedBlock` instead: its
text runs are still measured by Pango, but each `$…$` is a `MathLayout` box
scaled to the text style's size and treated as one unbreakable word, wrapped
with the words into lines and placed on the text baseline with its axis in
step.  `block.mixed` holds those lines, their text segments and math boxes;
`Pdf.drawText` draws a math box with `MathLayout.drawBox` in the same
coordinates, and the caret, hit test and selection read those lines through
`Pdf.mixedCaret`, `Pdf.mixedIndexAt` and `Pdf.mixedSelection`.  A block with
no formula keeps Pango's own wrapping and line splitting, so nothing changes
for ordinary prose.

A **justified** block (plain, rich or with inline math) uses the same mixed
line layout with Pango as its measurer: on each soft-wrapped line the extra
width (`available - line width`) is shared equally among the space tokens,
each space becomes its own segment stretched to that width, and the words and
math boxes after it move right; a paragraph's last line and a line ended by
`\n` keep their natural width on the left.  The caret, hit test and selection
understand those stretched space segments, so editing a justified paragraph is
the same as editing any other.  Pango has no Justify alignment; this is
`Pdf.layoutMixedBlock`'s own.

### `TextFlow.js`

A text story may continue from one text frame to another by an explicit
association: the first frame carries the whole `source`, and `id`/`next`
strings name the chain (`Document.linkIdValue`; they are document-local like a
group and stay out of the result key).  `TextFlow.resolve(document)` leaves
`_flow` on every frame of a chain: `head`, `prev`, `next`, `start`, `end`,
`last`, `fixed`, `overflow`, `rich` and `model` -- the slice of the story
that belongs to that frame (`Rich.slice`).  Every frame but the last, and a
frame with `heightMode: "fixed"`, is measured with
`Pdf.textFitOffset(layout, geometry.height - inset.bottom)` so its fixed rect
shows the lines that fit and its remainder starts the next frame (or sets
`_flow.overflow` on a fixed last/standalone frame); the last auto frame shows
the rest and `SheetEditor.fitSheetGeometry` lets only it change height.
`SheetView.drawOverset` draws the red `+` of an overflowed frame and
`PaperForm.regionWarning` reports *text does not fit this frame*.  `TextFlow.setStoryStyle` and `TextFlow.setStoryAlign` apply a style or
alignment to every frame in a chain and return whether anything changed; the
format bar (`PaperFormat.FmtStyle_Select`/`alignFromBar`), the context menu
(`PaperContext.setTextAlign`) and the editor controls (`TextRegion`) all go
through them.  Frame styles and the format painter do not touch text style or
alignment.  `TextFlow.link`, `TextFlow.join` and the split keep the story's
frames on the same style and alignment.  `link`, `unlinkBefore`/`unlinkAfter` and `detach`
maintain the chain when a
person associates frames, separates them or deletes one.  `TextFlow.join`
takes two or more selected text frames (different stories), sorts them by
reading order (page, y, x), concatenates their stories (converting rich/plain
as needed, adding a newline only when neither side has one at the join) and
wires all frames into one `id`/`next` chain, the first frame head; it refuses
frames from the same chain, titles, a table of contents and locked frames.
**Text > Join frames** in the context menu appears when two or more text
frames are selected and calls it in one undo step (`tests/ui/textflow`).  `Pdf.textLayout` reads the
frame's `_flow.model`, `Pdf.drawPage`/`exportOptions` resolve the chain before
drawing, and `Latex`/`Mathml`/the outline write the story once from its head.
`TextRegion` edits the full story through a frame window: `layout` slices the
model for drawing and the caret/selection map between story and frame offsets;
typing past a frame's end carries the editor into the next frame
(`SheetEditor.textFlowChanged`).  `SheetView.storyHighlightIndices` returns
the other frames of the story while a text frame is being edited or while
text frames are selected, and `SheetView.drawStoryHighlight` draws a subtle
dashed blue box around each of them on the sheet; it is screen-only, has no
label, and the selected or edited frame keeps its own stronger box.
Prose under edit is checked with the runtime's optional `Spell` global when a
dictionary is installed.  `PaperSpell` owns that guard — `available`,
`languages`, `supports`, `language` (the installed code or `""` for the
desktop's), `ready`, `scan`, `corrections`, `add` and `ignore` — so the window,
the review dialog and the editor never test the global themselves and a build
without libspelling or a dictionary simply gets empty answers.  `TextRegion`
asks `PaperSpell.ready`, `scanSpell` scans `layout.model.text` after a 300 ms
pause (`spellChanged`) and keeps the ranges that do not overlap `model.maths`;
`drawSpell` maps each range through `PdfText.textScreenSelection` at the editor's
zoom and strokes a red wavy line with `Painter`, screen-only.  A secondary
click maps the pointer with `PdfText.textScreenIndexAt`, finds the range under it
and opens `TextCanvas.Menu` with `PaperSpell.corrections` (a dynamic
submenu), **Add to dictionary** and **Ignore**; replacing a suggestion is one
`TextEdit` undo step.  `PaperSpelling` fills **Text > Check spelling as you type**
and **Text > Spelling language** from `PaperSpell.languages`, keeps
`checkSpelling` and `spellLanguage` in `Settings`, and `SheetEditor` passes the
choice to `TextRegion`; without libspelling or a dictionary the commands are
disabled.  **Text > Review spelling…** opens `SpellingForm`:
`SpellingForm.issues(document, language)` scans every text region's model
(skipping generated contents and `model.maths`) and the dialog lists each
occurrence with page, region, context and the dictionary's suggestions.  Its
buttons call `PaperSpelling.goToSpelling` (select and reveal the region),
`PaperSpelling.replaceSpelling` (edit the model with `TextEdit`, rebuild and
commit one undo step), `PaperSpell.add` and `PaperSpell.ignore`.
`lib/mathpaper` does not know `Spell`.
The editor's layout is in page points while `Painter.Text` hints the glyphs
at the painter's zoom, so its advances differ from a point layout scaled by
the zoom by up to a pixel or more along a line.  `PdfText.scaledFont` makes
the face string for the zoomed size, and `PdfText.textScreenCaret` /
`PdfText.textScreenIndexAt` place the caret and answer a pointer through the
same line slices and `Pdf.textLines` metadata `Pdf.drawText` draws; plain text
picks the pixel column between the two neighbouring `Text.Glyph` ink
outlines.  `TextRegion` draws the caret as one crisp `#3574e2` column from
those screen helpers and uses them for clicks, Home/End and Up/Down;
`PdfText.textScreenSelection` places the selection highlight, the spell-check
underlines, the Find highlight and the inline math popover on the same
metrics, and rich, bold or italic text reads the glyph face from the model's
marks.  The screen helpers live in `PdfText.js`; the point-based
`Pdf.textCaret` / `Pdf.textIndexAt` stay in `Pdf.js` for the PDF and the
library.

### `Rich.js`

The source of a rich region is the file's: `**bold**`, `*italic*`,
`__underline__`, `~~strikethrough~~`, `^superscript^`, `~subscript~`,
`$…$` inline math, `[color=#rrggbb]…[/color]`, `[bg=#rrggbb]…[/bg]`, `- `
bullets, `1. ` numbers and `[label](target)` links, and a backslash before a
marker for the literal character.  `Rich.parse(source, rich)` turns it into
the **model** that is read and edited -- `{ text, marks, bullets, numbers,
colors, bgs, links, maths }`: the visible text with its paragraphs joined by
`\n`, a
`Rich.Bold | Rich.Italic | Rich.Underline | Rich.Strike | Rich.Superscript |
Rich.Subscript` mark per character, a bullet and a number flag per paragraph,
a `#rrggbb` colour and
background per character, a `{ start, end, target }` per link, and a
`{ start, end, source }` per inline formula -- and
`Rich.serialize(model, rich)` writes it back, closing the markers at each
paragraph's end and escaping what would read as one.  A plain region's model is
its source, with links still read.  `Rich.markupRange(model, from, to)` is the
Pango markup whose laid-out text is exactly that slice, with the link label
underlined and in `Rich.LinkColor`, the runs bold, italic, underlined, struck
through, raised or lowered, coloured or highlighted, so an index into a block is an index into
the model.  `Rich.runs`/`plain`/`pango` read a source directly (the LaTeX
exporter uses them).  `TextEdit` moves and trims `links`, `maths`, `colors`
and `bgs` with the text: an inline formula is one atom to the caret and the
selection, deleted as a whole by Backspace/Delete, and `math(source)`
replaces the selection with one (one line, trimmed), while `mathAtSelection`
and `mathForEdit` answer the source of the selected formula or the formula
under the selection/caret.  A numbered or
bullet paragraph that is split or joined keeps its marker.

`Pdf.textLayout(region, width, styles, [model], [underline], [mathStyles])`
builds the blocks from the model: a run of prose paragraphs is one block and
each item a block of its own, indented by `Pdf.listIndent` with its bullet or
number right aligned a `Pdf.markerGap` before its first character, so both
kinds of list line up; each block knows its `start`..`end` in the model, and
a numbered one counts its run.  A text frame's `inset` narrows the laid-out
column and offsets `layout.left`/`layout.top` (included by `drawText`,
`textCaret`, `textIndexAt` and `textSelection`); `valign` adds a
`layout.valign` offset that skips the spare height of a fixed frame, and the
layout cache keys on both.  Inline math uses the text style's size and
the paper's math fonts (`Pdf.inlineMathStyle`), with no color of its own so it
follows the paragraph's colour.
A table of contents is a text region with `toc: true`: one block per line,
its entries are `[heading](#anchor)` and its page number is drawn in a
column of its own at the region's right, so the link stays on the label.
`Pdf.refreshToc` regenerates it from `Pdf.tocEntries` (the title and every
heading, never a tag) and stores the pages in the runtime `tocPages`, which
is not saved.
`Pdf.textCaret`, `Pdf.textIndexAt` and `Pdf.textSelection` answer the caret,
the offset under a point and a selection's rectangles on that same layout
(`Text.Caret`, `Text.IndexAt` and `Text.Bounds`), from the region's top-left.
LaTeX writes an `itemize` or `enumerate` list, `\underline`, `\sout`,
`\textsuperscript`, `\textsubscript`, `\textcolor` and `\colorbox` for the
runs, and `$…$` for inline math; MathML writes an inline `<math>` for it.
**Text > Inline math…**, the format bar's inline-math button or
**Ctrl+Shift+M** opens a popover anchored to the
prose selection (or an existing formula selected by double-clicking it) with
a `MathRegion` in its 2D view: `PaperFormat.buildInlineMath` creates the
reusable popover (`form.session.inlineMath`), `PaperPalette.paletteInsert`
sends the sidebar's palette buttons to that view's `paletteAction`, Enter or
Apply writes `$…$` into the paragraph through `TextRegion.applyMath`, and
Esc or Cancel leaves it as it was.  `TextEdit.mathForEdit` answers the
formula under the selection or caret so a double-click reopens its source.

### `SheetControl.js`

The library's half of a sheet control: `SheetControl.normalize` is the
`Document.kinds` normalizer (valid range, step and kind; `check` is 0..1
with step 1).  `SheetControl.target` finds the last plain scalar definition
`name := number [unit]`, `targets` lists them for the dialog (protected
definitions excluded), and `writeValue` replaces that definition's right
side with the quantized number and its existing unit -- the value never
lives in a second field.  `SheetControl.sync` runs at the end of every
`Engine` pass (its runtime `value`, `unit`, `checked` and `error` fields
travel in `Engine.workerFields`), so `SheetControl.draw` and the PDF,
LaTeX and MathML kinds can show the current value and error without a
widget.  `trackGeometry`, `stepGeometry`, `checkGeometry`, `hit`,
`trackValue`, `stepValue` and `toggleValue` are the shared gesture shape.

### `PaperWatch.js`

The fourth sidebar tab (**View > Watch**, `Ctrl+4`): `PaperForm.Form_Open`
calls `PaperWatch.build` once, `SideTabs` holds its `WatchScroller` with a
`WatchHost` panel, and `PaperWatch.update` runs after every status or pass
and when the tab opens.  The list lives in `Settings` (`watches`, a
deduplicated array of expressions) and never in the `.mpaper`.  The tab's
scroller lays out `WatchHost` at the sidebar width, so its add field, hint
and rows fill it like the Properties host; no inner scroller or fit is
needed.  The field's `TextBox.Completion` is refreshed from the paper's
definitions plus `Catalog.completionWords` (`PaperWatch.completions`), and
the **Add selected formula** button (`watchSelected`, `addSelection`) adds
the watchable sources of every selected sheet region (`selectedSources`),
enabled only while a selection has one.  A row is an expression label (hand
cursor and `MouseDown` call `goTo`, the first identifier the paper defines)
over a selectable value label (`≈` when approximate, units from `Engine`,
red on error, dimmed when stale) with a `remove` button.  `addSources`
normalises with `Engine.expression`, saves Settings, shows the tab,
recalculates and focuses the field; `remove` deletes the row/result.
`applyResults` stores the pass's `{ source, text, approximate, error }`
answers and the inputs they were made for (`SheetRunner.passInputs`), so a
later edit with automatic calculation off marks rows stale until Calculate.
Context menu **Watch** (`PaperContext.MnuCtxWatch_Click`) adds a math
region's definition name or formula with its trailing `=` stripped
(`PaperWatch.sourceFor`).

### `PaperControls.js`, `ControlForm.js`, `ControlRegion.js`

The window's controls: **Insert > Control…** (`PaperMenus.MnuInsertControl_Click` -> `PaperControls.open`) and a scalar math region's **Add control…** (`PaperContext.MnuCtxControl_Click`) open `ControlForm` over the paper's scalar definitions, kind (`Slider`, `Stepper`, `Checkbox`), range and step (validated; Checkbox fixes 0..1/1).  `PaperControls.add` places the region below its target (or on the next page) and commits; `PaperControls.settings` edits it (`PaperContext.openRegionSettings`).  On the sheet `SheetInput.PageCanvas_MouseDown` asks `PaperControls.at`; a press on a stepper button or check toggles/rewrites and commits at once, a press on a slider track starts `form.session.control`, `PageCanvas_MouseMove` previews by rewriting the target source and syncing the control, `PageCanvas_MouseUp` commits one `Adjust a control` step and recalculates, and `PageCanvas_MouseCancel` restores the original source and dirty flag.  A read-only paper's early return and a protected target's guard keep the definition unchanged; `ControlRegion` is the region header view the sheet registry expects.

### `PaperProperties.js`

The third sidebar tab (**View > Properties**, `Ctrl+3`): `PaperForm` adds a
`FrameHost` and `PaperProperties.build` makes its page and millimetre
geometry SpinBoxes, a **Repeat on following pages** checkbox with **Until
page** (`PaperProperties.applyRepeat`/`applyRepeatUntil`) and the selected
region's controls,
editing the selected region through
`PaperProperties.applyField`/`applyPage` (display changes do not echo back
into the paper while the panel fills).  Every row's caption is bound with
`Label.For` to its control and fills `AccessibleName` when the control has
none (an explicit name such as the repeat-until spin box's is kept), so a
screen reader names the field.  For a text frame it resolves
`TextFlow`, reports the story id, `frame N of M` and character count, and
offers **Separate from previous region** and **Stop continuation** (with a
hint that **Ctrl+Enter** splits the text into a new frame).
It also edits a text frame's inner `inset` (in millimetres), **Auto height**
against `heightMode: "fixed"` and the vertical alignment (`valign`); the
height field is editable only for a fixed frame, and a fixed frame before the
last stays fixed for the chain.  `PaperProperties.update` runs from
`PaperForm.updateSelectionInfo` and when the tab opens.
`SheetEditor.splitTextAtCaret` performs the **Ctrl+Enter** split: it ends
the edit quietly (`finishSheetEdit(quiet)` so a pending typing burst and the
split are one undo step), cuts the story model at the caret (inserting a
newline at the cut when mid-paragraph), sizes the current frame to the lines
before it, adds the new linked frame below (or at the next page) and reopens
the editor at the start of the new frame.

`GuidesForm` is the small **Guides settings…** dialog: baseline grid
visibility and step plus a Remove button per custom guide; `GuidesForm.edit`
works on copies and hands one result back to `PaperMenus`.
`PaperMenus.MnuViewGuideSettings_Click` applies it.  **Show guides**
(`guidesVisible`) hides them from the sheet and from `snapContext`.
`SheetGeometry.guideAt` finds the nearest visible guide line within six
screen pixels of a sheet point; `SheetInput.PageCanvas_DblClick` calls
`PaperMenus.openGuideDialog` for it when no region is under the pointer.
`GuideForm` edits one guide with **Move/Duplicate** and **Absolute/Relative**
choices in millimetres, validates that the result stays on the page, and OK
moves or adds the guide as one undo step (`form.guides`, deduplicated by
`Document.guidesValue`).
`PaperRegions.copyRegion` and `duplicateRegion` copy a text frame's whole
story from the chain head as an independent standalone story, so editing the
copy never changes the original.

### `Catalog.js`

What can be inserted: `Catalog.functions` (name, template, signature,
description, category, an example and its answer), `Catalog.units` (symbol,
name, quantity), `Catalog.palette` (groups of `{ label, insert, tip }`),
`templateOf` (the shape a palette action starts a formula with) and
`matrixTemplate(rows, columns)`.  A template is linear source with `■` for each
empty slot; `MathEdit.fillHoles` turns those into empty nodes and
`MathEdit.placeTemplate` puts the result at the selection -- an empty slot is
filled, a selection goes into the first slot (`x` and `sin(■)` is `sin(x)`),
and a template with no slot multiplies it (`3` and `kg` is `3 kg`).
`testCatalog` evaluates every function's example and every unit, and fails on
an error, on an answer that is not the example's, or on a quoted name.  The
palette's **Multivariable** group offers `dirderiv`, the explicit and implicit
`tangentplane`, and the other worked operations (`linearize`, `chainrule`,
`changevars`, `secondderivtest`, `tripleproduct`, `multiintegrate`,
`averagevalue`, `centerofmass`, `surfacearea`, `errorprop`, `lagrange`,
`relatedrates`), with literal variable and point slots so the signature is
visible when it is inserted.

### `Units.js`

Quantities with units.  A `Quantity` is a value in SI, eight dimension
exponents (the seven SI bases and the angle, which counts as dimensionless
when two quantities are compared) and, for `°C` and `°F`, the scale.
`Units.unit` reads a unit expression (`m/s^2`, `kg/(m*s²)`, `N m`, `1/s`); a
symbol of its table wins over a prefix (`min`, `mol`, `cd`, `ha`, `PS`,
`ct`).  `add`, `subtract`, `multiply`, `divide`, `power` and `negate`
check dimensions; `convert` is `to` (an angle rate to a frequency counts
turns: `1 rpm to Hz` is 1/60 Hz and `1 Hz to rad/s` is 2π rad/s; `2 m to s`
is an error).  `format` writes a
result in a unit system
whatever the source wrote: `SI` by default, `CGS` or `US`, with the system's
named unit when one has the dimensions (`N`, `Pa`, `J`, `lbf`, `psi`,
`BTU`...), a named unit times one base power when that is shorter (`Pa*s`,
`N*s`), else the bases (`kg/m^3`); `prefixes: true` gives a named unit alone
the engineering prefix that puts its number in [1, 1000) (`3 kPa`, `10.8 MJ`,
never `m³` or `m/s`).  `°C` and `°F` take a difference (another temperature
subtracted, a difference in K added) and a conversion; anything else is a
`UnitError` of kind `affine`.  Errors carry a `kind` (`syntax`, `unknown`,
`mismatch`, `conversion`, `affine`) for the evaluator to word.

**The catalog** (decision 2) is `UnitCatalog.js`, a text table of some 110
lines and 167 symbols: `symbols | definition | flags | quantity | name |
listed`.  A definition is exact, in the units above it, numbers, `pi`,
`* / ^` and brackets, a base unit its dimensions in brackets (`0.001 [M]`
for the gram); `Units.table` reads it once (`Units.definition`, a small
parser) into exact factor text composed down to numbers -- `hp` is
`550 ft*lbf/s` -- and a unit defined twice or a definition that names a
unit below it is the catalog's error.  Flags: `p` takes an SI prefix, `a
<offset>` is a scale (°C, °F), `k <unit>` keeps a result in that unit when
the source writes this one (`Numeric.keptUnits`: `2 Gy` is `2 Gy`, `1 Ci`
is `37000000000 Bq`, where SI's named units would write `m²/s²` and `Hz`).
A factor's double is asked when needed and rounded once from Numeric's
value (`Units.nearest`), not built a double at a time.  `Catalog.units` is
the same table (each row's first symbol, the prefixed forms it lists, and
m², m³, m/s, km/h), so Insert > Unit, the parser's and the 2D editor's unit
names and GiAC's safe unit names (`StepSource.unitAtoms`) grow with it.  No
symbol of one letter is added beyond the SI's and h, d, t (`testCatalog`):
`2 b` is 2 times b.  The extended units are held to their definitions by
law or convention in `testExtended` and in the corpus's `units-extended`
group, whose references `cases.py` writes apart (NIST SP 811, IAU 2012,
CODATA 2018) and cross-checks with SymPy where SymPy agrees.
`Units.constant` has the constants the paper knows by name, with their units:
`c`, `G` and `ℊ`.

### `Numeric.js`

An expression's value with every digit it shows right, and its unit;
`Engine.numericAnswer` answers `=` with it (see Evaluation below).
`Numeric.evaluate(node, { digits, names, system, prefixes })` evaluates a
`MathAst` on intervals of the runtime's
`BigFloat` (two values, every operation rounded down for one and up for the
other, so the exact value is between them).  At 128 bits first; while the two
ends differ in the digits to show, or the interval touches 0 without being
it, the whole expression is evaluated again with twice the bits, up to 4096.
There an interval narrower than 2^-2000 around 0 is `0` (`sqrt(2)^2 - 2`,
`cos(pi/2)`: decision 23, provisionally), and anything else unsettled is shown
with the digits both ends agree on, or as `value±error`.  An operation that
cannot decide at the bits it has -- a divisor or a square root's argument that
may be zero, a condition too close to call -- asks for more bits too; at 4096
that is a `NumericError` of kind `precision`.  The functions are `Compiled`'s,
with the same meanings (`log(x)` natural, radians); sin and cos find their
extremes inside the
interval, and the hyperbolic functions are written on `Exp` and `Log`, whose
cancellations near 0 the bits absorb.  Errors carry a `kind` (`syntax`,
`name`, `function`, `domain`, `division`, `overflow`, `unsupported`,
`precision`).  A paper's name is evaluated once per run (`c := b*b` over
`b := a*a` does not double at each step), and a name met inside itself is a
`name` error, *circular definition*.  The catalog's elementary functions
are here too, on intervals and compiled: `hypot`, `sgn`, `trunc`, `frac`,
`mod` (the sign of n) and `rem` (of a), `gcd` and `lcm` (of two or more,
two at a time), `factorial`, `binomial`, `min`, `max`, `sinc` (sin(x)/x, 1
at 0); at a jump of `frac`, `mod` or `rem`,
or a sign too close to 0, more bits are asked for.

A matrix (`NumericMatrix`, rows of values) is read too: `+` and `-` element
by element (a number to each element), a product of matrices or by a
number, a division by a number, a whole power of a square matrix (`^-1` the
inverse), a one-argument function on each element (`sqrt([4, 9])`), and
`det`, `inverse`, `transpose`, `identity`, `rows`, `columns`, `dimension`,
`dot`, `cross`, `norm`, `mean`, `median`, `var`, `stdev` (the sample's),
`min` and `max`.  `det` and `inverse` are Gaussian elimination on intervals
(`NumericRun.gauss`): the pivot is the element surely not zero with the
largest magnitude, a column that may be all zero asks for more bits, and
one that is exactly zero makes the determinant 0.  `matrix(rows, columns,
a, b, …)` is the matrix its cells fill row by row.  The answer is written
`[0.5  0; 0  0.25]` (a quantity in parentheses) with a `matrix` tree for
the drawing; `≈` marks a matrix with a rounded element.  What it does not
read -- sizes that do not fit, a singular inverse, `det` or `inverse` with
units, a matrix converted -- goes on as any formula Numeric does not read
(see Evaluation below).

A complex value is a `NumericValue` with `im`, the imaginary part's
interval (decision 5); `i` is the imaginary unit unless the paper names
something `i`.  The arithmetic is rectangular on intervals, a whole power by
squaring (exact for exact parts, (2 + 3i)^10), a half by the principal root
√((|z| + a)/2) + i sgn(b) √((|z| − a)/2) (exact for a real: √−4 is 2i),
any other power e^(w ln z); `exp`, `ln` (arg in (−π, π], `atan2` on
intervals, more bits near the cut), the trigonometric and hyperbolic
functions and their inverses (by ln and √: asin z = −i ln(iz + √(1 − z²))),
`re`, `im`, `conj`, `arg` and `abs`.  A real function past its real domain
gives the principal complex value -- `sqrt(-4)`, `ln(-1)`, `asin(2)`,
`(-8)^(1/3)` is 1 + 1.732i -- as Mathcad and mpmath do, while
`root(-8, 3)` stays the real −2 (Mathcad's radical).  The answer is written
`a + bi` (Numeric.complexSpelled), each part by the Formatter; a part that
is exactly 0 or that the zero rule writes as 0 is left out, and so is one
below 10^-10 of the other (Mathcad's complex threshold, `≈`).  Complex
values have units ((6 + 8i) Ω) and no order; a solver's compiled closures
stay real, and a definition whose value is complex is no value for them.

The special functions are `Special` (decision 6), each over the intervals
with a bound on what it leaves out: `gamma` by Stirling's series for
ln Γ(x + N), its remainder bounded by the first term left out (exact
Bernoulli numbers from the tangent numbers, at most 120 terms; the plan
picks K and N from double estimates, and gamma past what that reaches,
some 2048 bits, is refused as `unsupported`), divided by x (x+1) … (x+N−1),
the reflection below 0 and a factorial at a whole number; `beta` from it;
`erf` by the series of positive terms 2/√π e^(−x²) Σ 2ⁿ x^(2n+1)/(2n+1)!!,
its tail bounded once the ratio is below 1/2, and past the bits by
0 < erfc(x) < e^(−x²)/(x√π); `erfc` as 1 − erf (more bits when it is
small); `lambertw` (branches 0 and −1) by Newton in BigFloat, then checked
by the sign of w e^w − x at both ends, and below −1/e, where both real
branches end, the principal branch's complex value (`Special.lambertwComplex`:
Newton in complex doubles, then in BigFloat, the root proved by an interval
Newton step on a square around it), branch −1 its conjugate.  erf and W are
monotone, so an interval's ends are worked out alone.  A pole is a
`division` error, final.  `zeta` is Euler–Maclaurin, its remainder bounded
by the first term left out (Rademacher's bound for real s), the reflection
below −1, a pole at 1 a `division` error and the negative even numbers
exact zeros; `besselj(n, x)`, n whole, is its alternating series, the tail
bounded by the first term left out once the terms fall; `bessely(n, x)`, n
whole and x > 0, J_n's series and the logarithmic one; `digamma` by the
recurrence up to where its asymptotic series holds, the reflection below 0,
and Euler's γ is −ψ(1); `Si` and `Ci` by their power series and, past about
0.77 times the bits (`Special.asymptoticFrom`), by the auxiliary functions'
asymptotic series; `Ei` by its power series and far below 0 as −E1(−x) by
the asymptotic one, `li(x)` as Ei(ln x); `airy` (Ai) by its two power
series, for |x| up to 100.  A power series is summed by `Special.series`:
it stops once a term is below the bits and the ratio between terms is at
most 1/2 from there on, so what is left is at most twice that term.

`Compiled.unary`, `Compiled.call` and `NumericCompiler.binary` have the
doubles: `Special.gammaDouble` (Lanczos, g = 7), `erfcDouble` (a continued
fraction from 2), `lambertwDouble` (Halley), `zetaDouble`
(Euler–Maclaurin) and `besseljDouble` (the series up to |x| = 4 and the
trapezoid rule on Bessel's integral past it, exponential for a periodic
integrand); the rest (`bessely`, `digamma`, `Si`, `Ci`, `Ei`, `li`,
`airy`) are their interval versions at the bits x needs
(`Special.viaIntervals`, through `Numeric.runDouble`), the interval's
centre.

A value carries `Units`' eight dimension exponents: a unit symbol is its exact
factor to SI, a single letter outside SI (`h`, `d`, `t`) a unit only where a
unit is written (after a number or a quantity, as `Engine.symbolSource`
reads it), `c`, `G` and `ℊ` the constants.  Sums need the same dimensions,
but an exact zero is any unit's, as in Mathcad (`0 + 2 m` is `2 m`, and a
DAE or solve line written `0 = y1 + y2 - 1 m` compiles); a
function takes a number (an angle is one), except `sqrt`, `cbrt`, `root`,
`abs`, `floor`, `ceil` and `round`, which keep the unit; `20 °C` is the
number after which `°C` is written, and `°C`/`°F` follow decision 25 as
`Units.sum` does.  The result is shown in the unit `to` asks for (one of its
dimensions, or a `conversion` error), else in the system's (`system`,
`prefixes`: decision 24, `Units.format`), its interval divided by that unit's
exact factor.  `NumericTest` holds the plan's §2.4 cancellations at 10, 15
and 30 digits to mpmath at 300 (a double keeps four digits of
`1 - cos(1e-6)` and none of `(1 + 1e-12)^1e12 - e`), and the parity corpus'
105 unit, conversion and error cases to their definitions at 25 digits.

`Numeric.compile(node, variables, { constant })` is the solvers' half: the
expression read and its dimensions checked once, then a closure of doubles in
SI with `Compiled`'s functions, folding what does not depend on the
variables.  A variable may come in a unit (`{ name, unit }`: an ODE's state
in km, its x in min); a paper's name is the `constant` callback's number or
`{ value, dims }`, and wins over a constant and a unit.  A domain is `NaN`,
not a throw.  `Engine.compiled` keeps one per expression for the pass
(`Engine.compiledCache`, cleared by `evaluateDocument`), and
`Engine.nonlinearResidual`, `expressionValue`, `odeSlope`, `odeEventValue`,
`unitResidualNumber`, `daeResidualNumber` and `daeEventValue` use it, with
the paper's names through `Compiled.paperConstant`.  A DAE line's `y'` is a
variable of its own (`Engine.compiledDae`), in the state's unit per x's; a
residual in units is given in the equation's unit (`Engine.compiledInUnit`).
An expression that does not compile (a function `Numeric` lacks, a name
whose value has a unit) is evaluated with its values put in by
`Engine.calculator` (below).  A hundred RK4 or DAE steps, or a solve block
with units, only read their inputs and units once (`testCompiledSolvers`;
`tests/perf.sh` measures each path).

`Numeric.plotClosure(source, names)` gives a plot the same: what
`Compiled.of` does not read -- a unit that cancels, a factorial, a postfix %
-- as `(a, b, c) → number or null`, null for a value with a unit (a plot
draws numbers).  `Engine.sampleNow` and `Scene3D.compiled` (and so `Plane`
and both workers, which compile again from source) try `Compiled.of`, then
it; what neither compiles has no samples (`testCompiledPlots`).  A scene's
questions are the paper's: `Scene3D.solveForZ` reads `z = f` as it stands
and is GiAC's solve for the rest (Symbolic's, each root checked where it is
real: `Symbolic.checkRoots` takes smaller samples and the values in the
other order too, and a root must hold at one of them), a cut's label is GiAC's exact formula (`Scene3D.cutText`), and a
point's, a level's or a gradient's numbers are the plots' closures
(`Scene3D.value`, null for what none reads; `testSceneWithoutQalculate`).
A surface no closure compiles is its plot's error, worded by
`Engine.unanswered` (`Scene3D.evaluate`).

The solvers' and the ODEs' own questions are the paper's too.  A residual,
a slope, an event, a DAE line or a weight that does not compile is
evaluated with its values put in by `Engine.calculator`, which answers
`{ Error, Text }` (a number and an ASCII unit in SI) from Numeric -- the
paper's names its own, a final error its error -- and an `Error` for what
Numeric does not read (a °C or °F after a substitution, a complex value).
A one-equation block with units is GiAC's exact solve
(`Engine.solveSymbolic`), each root written by Numeric (`mass*3 m/s^2 = 6
N` is `mass = 2 kg`, no residual), and a square system with units is
GiAC's too (`Engine.solveSystemSymbolic`, `Symbolic.system`: each solution
checked in every equation); an undeclared unit comes from GiAC's root
(`Engine.solvedQuantity`); what GiAC does not answer goes to the unit
least-squares path.  `x0`, `y0` and a unit's spelling
(`Engine.odeConstant`, `Engine.odeConvert`, `normalizeUnit`) are read by
Numeric and `Units`, the unit kept as written.

Without the `giacflow` library (`Symbolic.Available` false) the calculus,
`→`, a formula in names with no value and the symbolic solves have no
answer, each the region's error, and everything Numeric reads is answered
the same.  A formula neither Numeric nor GiAC answers is the region's error
from `Engine.unanswered`: *<name> is not a function the paper knows* for a
call no table has (the catalog, the paper's functions, `Symbolic`'s
operations, `Numeric.knows`), else GiAC's reason (`Symbolic.why`), else
Numeric's own reason when it kept one (`Engine.numericReasons`: a logarithm
of zero, a tangent's pole), else *the paper does not work this out*.
`Symbolic.why` is cleared at the start of every region, so one region's
failed integral does not explain the next.  An `align` source is drawn and
has no value.  A one-sided limit is GiAC's, checked from its side
(`SymbolicCheck.limit(f, to, side)`); a Taylor polynomial in several
variables is written out in derivatives at the point before GiAC sees it;
`root(x, n)` goes to GiAC as its real root `surd(x, n)` and `log(x, b)` as
`ln(x)/ln(b)`.

**A definite integral with no closed form** is `NumericQuadrature`'s, on
Numeric's intervals, when GiAC has no answer that checks
(`Engine.quadratureAnswer`, the run's `quadrature` option): [a, b] is cut
into pieces, first at uneven places so a centre is not a point such as 0;
on a piece [c − r, c + r] the integrand is its Taylor polynomial at c to
order 15, worked out by automatic differentiation on intervals (sums,
products, quotients, powers, exp, ln, the trigonometric, hyperbolic and
inverse functions, the paper's own functions written out), and the
Lagrange remainder's coefficient is the order-16 coefficient of the series
over the whole piece, so ∫ f = Σ_(k even) a_k 2 r^(k+1)/(k+1) ±
|a_16(X)| 2 r^17/17.  A piece wider than its share of the tolerance (10^-(digits+3)
of ∫|f|, tighter at each doubling of the bits), or one the series cannot
bound (a pole, a point off the domain), is halved; one still unbounded past
40 halvings is the region's error, *the integrand is not bounded near x =
1.5708*.  The limits are finite, and the integrand and the limits plain
numbers: an infinite limit, a singular end point (`ln(x)` at 0) or a unit
has no value this way.  A definition of such an integral
(`a := integrate(x*tan(x), 0, 1, x)`) has its value, and so has every
formula that uses it; a formula's own closed-form calculus stays GiAC's.
`testQuadrature` and the corpus's `quadrature` group (mpmath) pin it.

### `Symbolic.js`

An `=` region's calculus -- `diff`, `integrate`, `limit`, `sum`, `product`,
`taylor`, `solve`, `factor`, `expand`, `simplify` -- worked out by GiAC (the
`giacflow` library's server, one process per pass) and checked here before it
is shown.  `Engine.evaluate` asks it after `Numeric`; `Engine.symbolicRegions`
counts its answers.  The paper's functions and names
are written out first (a call's variable is left alone), a limit written in
GiAC's order is put in the paper's (`MathAst.limitParts`), and the paper's
units become safe constant factors (`StepSource.unitNames`, decision 7: a
unit after a number, `5 N`, or after a product that ends in one,
`sum(…) * 1 m`); a one-sided limit is checked from its side, and a solve,
Taylor polynomial or antiderivative inside something else is not this
module's yet.  A unit in
a definite integral's or a limit's limits (`Symbolic.unitLimits`) is a
change of variable, x = s U with U the limits' SI unit:
`integrate(f, a, b, x)` is `1 U · integrate(f(s · 1 U), a/U, b/U, s)` and
`limit(f, a, x)` is `limit(f(s · 1 U), a/U, s)`, a/U Numeric's number, so U
is a constant factor like any other; limits of two dimensions, or on a
temperature scale (decision 25), throw, the region's error.  An exact answer
keeps a unit's space (`2 m²`, not
`2m²`): `Symbolic.text` joins a number to a letter, but not to a unit.

The vector calculus (`Symbolic.vectorial`, `vectorAnswer`): the paper's
names are put in first, every name of grad's (div's, …) list bound as a
call's variable (`Symbolic.inline`), so x := 2 does not reach ∂/∂y; then
`Engine.expandCalculus` (taylor kept, GiAC's) writes it out in diff,
`Symbolic.vectorProducts` writes `norm`, `dot` and `cross` of written
vectors in their components, a diff or an integrate inside another one is
worked out first, exactly (GiAC answers an arc length's integral of a norm
of a derivative only then), and each component of a matrix answer is
`Symbolic.answer`'s, checked on its own, with the names already in; a
scalar (div, laplacian, a plane curl) is answered whole.  A matrix
answer's tree is the matrix of the components' trees.  What stays a vector
inside other arithmetic (2 grad(f, [x, y])) is not this module's yet.  `StepSource.engine` writes GiAC's orders, and its answer
is read back as a tree (`Symbolic.read`: `list[...]` is a row, a series'
order term goes, `undef` or `i` is no answer).

**The check** (`Symbolic.checks`, `SymbolicCheck`): at three sets of sample
values for the free names (whole numbers for a name a sum counts to), the
question is computed in doubles with its calculus done numerically -- a
derivative by Ridders' extrapolated difference, a definite integral by
adaptive Gauss-Kronrod (7, 15) with an infinite end mapped onto a finite
one, a limit by approaching it from both sides by halves (from 0.1 to
10⁻⁹, the value where two steps agree best, since nearer still a formula
that cancels loses its digits in doubles), a sum or a product term by
term (an infinite sum by its partial sums, the tail no larger than its last
step) -- and must agree with the answer to 1e-7 (1e-4 past a limit or an
infinite sum).  An antiderivative is checked by its derivative, a Taylor
polynomial by its error shrinking as h^(n+1), a solve by substituting each
root.  `Symbolic.solveRoots` solves one plain equation for one variable and
checks each root the same way, returning the real roots as trees (an empty
list for none); the plot's `RegionBounds` reads a region's boundary curves
and crossings with it.  An answer that names something the question did not, or that does
not check, is not shown: the region's error is GiAC's reason
(`Symbolic.why`).  An answer that still holds the calculus it was asked
(`Symbolic.leftUndone`: GiAC left the integral, sum, limit, derivative or
series as it was) is not checked: the region says GiAC finds no closed form
for it.  GiAC's names of the special functions are read as the paper's and
written so when asked (`StepSource.giacFunctions`: `Zeta`, `Psi`, `Gamma`,
`LambertW`; `gamma`, `digamma` and `lambertw` go to it as `Gamma`, `Psi`
and `LambertW`).  The antiderivative of x³ tan⁴(x) needs polylogarithms;
GiAC once answered a false one (giac-flow's KI-001), which the check
refused, and now leaves it unevaluated: the fork carries upstream's fix
(0e1782dfcd) to the integration by parts in `intg.cc`.

`dsolve(equation, [y(x0), …], x0) =`, one equation in one function, is
`Symbolic.dsolve`'s first (decision 18): GiAC's `desolve` with y as y(x) and
the initial values as conditions, its constants c_0, c_1, … as C1, C2, ….
`Symbolic.solves` checks the answer: GiAC writes its derivatives, and both
sides of the equation agree at sample points (the constants and free names
sampled too), and so do the initial values.  An answer that does not check,
a list of branches, one with a floor of x or an `approximate` warning (y''
+ y = sec x), or one whose constants are mixed between terms (GiAC writes a
general solution in its initial values) is left to the paper's own solver,
`OdeSolve`, as are a system, `diffeq`, `orthogonal`, an equation with a
unit and a definition (`Y(t) := dsolve(…)`).  GiAC's simplify is asked
too, and its answer shown when shorter and a solution.

A formula that ends in `→` (`{ type: "eval", arrow: true }`, written back
as ` →`; `->` reads the same) is `Symbolic.exact`'s: any formula, not only
calculus, its answer exact (never `Numeric`'s decimal) and checked the same
way, and units outside calculus kept as the symbols they are; what it
cannot answer is the region's error, with the reason (`Symbolic.why`).  An
arrow inside a formula is a parse error (a conversion is `to`), and
`Engine.asksUnit` and `Engine.convertSource` read only `to`.  The editor's
`evaluate(sign)` wraps the formula or switches its sign (Ctrl+., the
palette's `@symbolic`).

An answer with no free name is a number, which `Numeric` writes (`=` is a
decimal); one with free names is drawn from its tree, written in the result
spelling (`Symbolic.text`: `x³ ∕ 3 + C`, `(1 ∕ 2) ⋅ x²`, `2u`), and an
antiderivative has its `+ C`.  When an answer has free names, GiAC's
`simplify` is asked too and the shorter of the two that check is shown
(`3*m*2*t` is `6 m ⋅ t`; a derivative of `x³ sin(x)` stays as it was, where
`simplify` writes tangents of half angles).

### `Formatter.js`

How `Numeric` writes a value, and the reason its digits are right: both ends
of the interval are rounded to what will be shown, and only when they agree
is that the answer; otherwise `Numeric` evaluates again with more bits.  The
general form is `digits` significant digits, with an exponent once the number
needs more digits than that before or after the point (`1.844674407E19`,
`5E−13`), with the trailing zeros gone, as `ResultFormat` without `trailing`
does -- an interval cannot tell `0.1 + 0.2` is exactly 0.3.  `ResultFormat`'s
modes (decimal, scientific, engineering, `places`, `threshold`, `trailing`) are
applied to the value, not to text, with its spelling (`×10^`); a tie rounds
half away from zero on the exact value (`1.005` to two places is `1.01`, where
a double's `toFixed` says `1.00`), and a decimal tie, which no binary interval
can make a point, is settled at 4096 bits by the end away from zero (decision
23's provisional rule, for ties).  What 4096 bits leave unsettled is written
with fewer digits, or as `value±error`.  The answer is also a MathAst (`ast`):
`−`, the mantissa `× 10^e`, `±`, and the unit as a product, for the typesetter
and LaTeX.  `FormatterTest` holds the modes to `ResultFormat.text` on 300
twelve-digit values in doubles (over 5000 spellings), and the carries
(`9.9996` to `10.000`, `999.996` to `1.00×10^3`), ties, `±` and the tree.
`BigFloat` is in the runtime from `e3a1cfd` on.

### `TextEdit.js`

What a text region is while it is edited: the model, a caret and an anchor,
and the operations -- insert over the selection, BackSpace/Delete by character
(never half a surrogate pair) or word, Return (an item continues the list; on
an empty item it ends it), `- ` + Space or `1. ` + Space as a new item,
BackSpace at an item's start removing its marker, bold, italic, underline,
strike, superscript, subscript, a colour on a selection or as the style of
what is typed next,
bullet or numbered items on the selected paragraphs, and an inline formula as
one atom (`math`, `mathAtSelection`): arrow keys step over it, a double click
selects it, and a selection can wrap all of it.  A typed character takes
the marks and colour of the one before it in its paragraph.  A mark, a colour,
a list or an inline formula turns a plain region rich (its literal stars are
escaped, never read).  Moves that
need lines (Up/Down, Home/End) are the view's, through the layout.

### `Mathml.js`

`Mathml.node` writes presentation MathML for every `MathAst` node: `mfrac`,
`msup`, `msqrt`, `mroot`, `msubsup`/`munderover` for integrals, sums and
products, `mtable` for matrices, and `mo` for the operators.  A `cases` call
is written as a stretchy `<mo>{</mo>` beside an `<mtable>`; the importer turns
that pair back into `cases([...])` (the `si` labels of a browser cases table
are dropped).  An `align` call is an `<mtable class="mathpaper-align">` with a
right, center and left column; the importer detects the class and rebuilds the
two-column source.  `Mathml.document`
wraps the paper in an HTML file that shows each formula's source beside its
MathML, so a browser with MathML support (Firefox or Safari) renders it
independently of this application.  A planar plot is written as its
expression and x range followed by `Plot.description`: saved y range, equal
scale, pi marks, labels, axis names, curve colours/styles/widths and legend,
the same lines `Latex.kinds.plot` writes.  `Mathml.source` reads the same subset back: a small XML walker decodes
numeric and common named entities (Greek letters, operators, `DifferentialD`,
the invisible application and operators) and turns `mfrac`, `msup`, `msqrt`, `mtable`, integrals, sums,
products and limits into linear source, and the math region's `MML→` button
uses it.  It also unwraps `mstyle`, `semantics`, `menclose` (turning
`notation="radical"` into `sqrt`), `mpadded`, `mphantom`, `maction` and
`mover`, reads `mfenced` (a `linethickness="0"` fraction as `binomial`),
`msubsup`, generic `munderover`, `mmultiscripts` postscripts and namespaced
tags, refuses pre-scripts clearly, and ignores annotations.  `binomial` also
exports as that barless fraction in parentheses.  It is a best-effort
importer, not a full MathML engine.

### `Latex.js`

`Latex.document` writes a small `article`: prose as escaped paragraphs, math
as its source and its result's LaTeX (`Latex.result`); data as a verbatim
block and its summary; matrices as `bmatrix`; solves and ODEs as
their source and result.  Curves are not reproduced, so a plot and an ODE name
themselves and leave the drawing to the PDF: a planar plot writes its source
and x range followed by `Plot.description`'s lines for its y range, equal
scale, pi marks, labels, axis names, curve colours/styles/widths and legend;
a 3D plot is written as
`Plot3D.describe` has it: its surfaces, curve, range and the points it marks.  `Latex.escape` is the one place
special characters are quoted.

`Latex.result(region)` is a result as LaTeX, written from the region's
`resultTree` by `Latex.tree` (`\approx` before an approximate one): units
upright after a number, fractions, roots, Greek letters, matrices, and a
single letter that is no unit (C, the constant of integration) a name.  The
LaTeX export and the context menu's *Copy result as LaTeX* use it;
`region.latex`, a runtime field, is always empty now.

### Evaluation and the result cache

`Engine.evaluateDocument` prepares the paper's names, answers every
definition in dependency order, and then evaluates solves, ODEs, scenes and
expressions.  Each
region keeps a cache keyed by its persisted shape (`Document.regionKey`,
built from `Document.regionData`), the definitions it uses and the document
precision.  `Engine.dependencyKey` walks the names in the region's inputs and
expands them through the definition graph, so editing an unrelated definition
leaves the cached result alone.  An unchanged expression, solve or ODE is
restored instead of recalculated; definitions are always answered again,
since the paper's names are the pass's.  The cache is computed state, never
saved.  `Engine.evaluated` and `Engine.reused` count the two paths.

An expression region (`=`) is first `Engine.numericAnswer`'s: `Numeric` with
the paper's names (`engine.names`, each name defined once and without
parameters, by its source; a function from `Compiled.functions`), the
document's digits and the region's format, so the answer is already written
(`region.formatted`, which `Pdf.result` does not format again) in the
result spelling (`m ∕ s²`, `Units.spelled`).  A labelled value (`R = 2 m · 3
=`, a
name the paper does not define) is its right side.  `≈` marks a result whose
digits cannot be the value (`Numeric.couldBe`).  A calculus call, `dsolve`,
or anything `Numeric` refuses as not its own (a function or a name it lacks,
`precision`) goes to GiAC (`Symbolic.answer`, then `Symbolic.formula`, then
`Symbolic.dsolve` and `OdeSolve`), and past them is the region's error
(`Engine.unanswered`); an alignment is drawn with no value.  An error
Numeric is sure of (`division`, `mismatch`, `affine`, `conversion`:
`Engine.numericErrors`) is the region's.  `Engine.numericRegions` and
`Engine.symbolicRegions` count each pass's (`tests/perf.sh` prints them).
The answer's tree (the Formatter's `ast`) is the region's `resultTree`, a
runtime field the cache and the worker carry and the file never has;
`Pdf.shownResult` draws it (with `≈` before it when approximate) in the
window (`MathRegion.Present`) and the PDF, so `1.844674407E19` is drawn
`1.844674407 × 10¹⁹`, while the text stays as the Formatter wrote it.
`MathLayout.layout` takes a tree as well as text.
A definition's value is Numeric's.  `Engine.paperValue` evaluates a name the
paper defines once, without parameters, once per pass (`{ value, dims }` in
SI; null for one Numeric cannot evaluate), and `Engine.compiledConstant`
(the solvers), the linear solve block's `resolve` and `Compiled.paperConstant`
(the plots) read it; a name the paper does not define is read by Numeric
itself (a unit, π, c).  A definition Numeric knows is wrong (`x := 2 m + 3`)
has that error (`Engine.paperErrors`).

A quantity a person writes in a field -- an ODE's x0, x1 and y0, a solve
block's guess and bounds -- is `Engine.writtenQuantity`'s: a number, or a
number and its unit as written (`2 min`), read by Numeric, the unit kept as
written because an implicit right-hand side is read per it; a state's time
goes to seconds by its exact factor.  An equation's unit, in a solve block
with units and in a DAE, is its compiled dimensions' SI unit
(`Engine.dimsUnit`); a block that declares units goes straight to the
unit-aware path.  `Engine.odeConvert`, which takes a value to the unit asked, goes by the
units' exact factors too.  A plot's closure reads a paper's name from
`Engine.paperValue` and any other name from `Units.constants`
(`Compiled.namedConstant`).  `Engine.calculator` reads what these do not (a
name whose value has a unit), and has no answer for a `°C` after a
substitution (`testCompiledSolvers`).

### Names, units and answers

A calculation paper reads a name the way Mathcad does, with a short list of
what a name nothing defines may be:

- a name the paper defines always wins (`t := 5 s` makes `3 t` 15 s);
- a single letter outside SI that is also a unit or a constant elsewhere
  (`Engine.symbolLetters`: `a b d h l o t u B D P R U`, `α γ δ θ ρ σ τ φ Π
  Σ`) is a unit only where the source writes it as one: right after its
  number (`3 t`, `2 h`) or a quantity (`60 km/h`), or after `to`
  (`Numeric`'s `value(n, unit)`); elsewhere it is a name, and a formula in
  it is GiAC's with the warning *not defined, kept as a symbol*.  The SI
  letters (`m g s A K N J W V C F H T L S Ω`) are units, `e i π` the
  numbers and `c`, `G`, `ℊ` the constants of `Units.constants` (ℊ is
  standard gravity, 9.80665 m/s²; `MathLayout.signs` draws it as its
  glyph) (`testSingleLetters`);
- a name may start with a Greek letter (`Engine.start`), so `ρ := …` defines
  the density;
- `Engine.warnHiddenUnits`, after the pass, warns a definition whose name is
  a catalog unit the paper also writes after a number, and the formula that
  wrote it (`MathLayout.unitNodesOf` finds the unit positions);
- a division by zero and a sum of different dimensions (`2 kg + 3 s`) are
  Numeric's final errors, the region's (`testSilentAnswers`); angles count
  as dimensionless.

### The pass in a worker

The window does not evaluate.  `PaperForm.recalculate` starts an `EvalTask`
with `Engine.passMessage`: the paper as it is saved, each region's cache (a
3D plot's stays home, since it holds the scene) and the path of GiAC's
server (`GiacFlow.Server`, which the worker hands to `GiacFlow.Use`, having
no library path of its own).  A task has only the libraries its file
imports -- `mathpaper`'s own `giacflow?` does not come with it -- so
`EvalTask` and `SceneTask` import `giacflow`, which puts the `GiacFlow` global
`Symbolic` reads there; without it a definition's calculus (`Y(x) :=
dsolve(…)`) was never worked out in the worker, and a plot of it had no
values.  A window without the library evaluates and builds the scenes itself.
The worker runs `Engine.workPass`, which is
`evaluateDocument` with `{ scenes: false }`, and answers each region's
computed fields
(`Engine.workerFields`) and its new cache, so the next worker pass reuses
what did not change.  A number that is not finite crosses as
`{ $number: "NaN" }` (`plainOut`/`plainIn`), since a message refuses it.

The answer is applied (`Engine.applyPass`) only when the inputs it was asked
about (`passInputs`: every `Document.regionKey` and the precision; a move is
not an input) are still the paper's; otherwise another pass starts.  A
`recalculate` during a pass asks for that instead of starting a second one.
After the answer the window forgets what drawings remembered, restores the 3D
scenes the pass would have reused and queues the others (`Engine.sceneWork`:
a scene keeps compiled functions and is drawn where it is built), and finishes
as a pass on its own thread does (`calculated`).  Only the queued scenes on
the pages the view shows -- and one view above and below -- go to `sceneWork`
now (`queueScenes`); the rest wait in `sceneLater` for a scroll that brings
their page near (`resumeScenes`, from `warmSheet`) or for a print, an export
or a capture, which need every scene (`forceScenes`, from `whenCalculated`).
`PaperForm.startScene` hands an active one to a `SceneTask`: the worker builds
it with the paper's functions (`Engine.sceneRequest`), and answers
`Scene3D.toData`, the scene as plain data -- a closure
is its source, `contours` and `parts` are the build's and do not travel.  The
window compiles it again (`Scene3D.fromData`, with a fresh `serial` for the
bitmaps) and keeps it as the region's cache, so the next pass reuses an
unchanged scene.  A worker that does not answer, or an answer that does not
restore, falls back to `Engine.buildScene` in the window.  A plot
waiting for its scene says *calculating…* (`scenePending`); `nextScene` starts
one at a time and the window is free while the worker has it.  While a task
is live (`Engine.sceneTasks`), the settings preview waits, and a plot that
would sample asks for a remembered value instead.  A new pass cancels the
scenes not built yet (`cancelScenes`), since it replaces the definitions
they read; they are uncached, so the pass
after queues them again.

A 3D plot's sheet bitmap (`Plot3D.sheetRaster`, keyed by scene, view and size)
was made the first time the plot was drawn: a scroll reaching it stopped for
that long.  `Drawing.ToBitmap` keeps the drawn surface as a `Bitmap` when the
runtime has it; an older one goes through `ToPng` and `Bitmap.FromBytes`.
Once the pass and the scenes the view shows are done, `warmSheet`
makes the bitmaps of the plots on the pages the view shows -- and one view
above and
below -- one per turn, nearest first (`Pdf.prepareSheet`, with the same size
the draw asks for); a plot further away is made when a scroll brings its page
near, which starts the turns again.  While the sheet
scrolls (`scrolling`: a scroll in the last 300 ms) the scene and bitmap turns
wait, and a plot with no bitmap draws as *drawing…* (`Pdf.sheetWait`); the
turns resume when the scroll stops and draw the sheet again.  Formulas are not
measured ahead: a box measured by another painter could differ by a pixel.  `prepare` is the
part of a pass that evaluates nothing -- precision, definitions and their
graph, `Compiled.functions` -- and both halves run it.

While the worker evaluates, the definitions a plot reads are the worker's
until its answer is applied: `Engine.passing` makes `Engine.sample` answer
only what the last pass remembered (a plot it did not draws
*Calculating…*) and the plane workers wait.  While a `SceneTask` builds
(`Engine.sceneTasks`) the settings preview (`Plot3DForm`) waits too, and a
plot asks for a remembered value; the step dialog compares its answer with
the paper's only when neither runs.  The unit dialog's SI line
(`InsertUnitForm.baseText`) is Numeric's `1 lb to base` and answers at
once.  The PDF, the printer, the LaTeX and
MathML exports and
the debug captures run `whenCalculated`, which waits for the pass and its
scenes; a capture then waits a frame more, for GTK to lay out the sheet the
results resized.  Where no worker can evaluate -- a runtime without tasks,
a worker that does not start or answer -- the first pass falls back to
`recalculateHere`, the same pass on the window's thread, and the paper stays
there.  The in-place editors are hidden until one opens, so each is made the first
time it is needed (`viewAt`, `makeView`): until then `views[i]` is a record of
the region and whether it is picked.  A hundred editors were most of the
second a paper took to open, and every edit in place ends in a `rebuild`.  A
pass presents only the open editor and marks the rest stale (`presentView`
when one opens).

Duplicate definitions fall back to the whole definition list, since the
effective one is ambiguous; a cycle is reported per region and keeps its
cache empty.  A text edit, an expression edit or a matrix/data edit leaves the
other regions alone.

`MathLatex.source` is the import half: it parses the display subset and writes
the linear source back through `MathAst.source`.  `Engine.evaluate` uses it on
a pasted LaTeX expression without changing the region's source, and the math
region's `TeX→` button uses it to rewrite the source itself.

`MathEditUI` (in `MathEditUI.js`) holds the formula view's editing actions
(wrapping, templates, palette, define/minus/divide/Greek/π/evaluate, the local
snapshots through EditTrail) and its cursor/selection/space-cycle helpers,
taking the MathRegion as `view`.

`MathCanvasUI` (in `MathCanvasUI.js`) draws the 2D formula canvas and handles
its slots, pointer gestures and keyboard input, taking the MathRegion as
`view`; the region keeps the widget handler wrappers.

`MathField` (in `MathField.js`) puts the same editor in a dialog: a
`MathRegion` without its result and region buttons, loaded by assigning
`Text` and heard through `onChange(text)` for every source, read or not
(`MathRegion.onSource`), so a list the 2D editor cannot read stays the linear
source with its preview.  Several fields of a panel share a `MathTools`
bar, which acts on the field the focus was in last (`GotFocus`); such a
field draws its caret only while it has the focus (`quietCaret`).  The 3D plot dialog edits a surface's equation in
one, and offers the paper's equations beside it (`Document.surfaceCandidates`).

`MathAssist` (in `lib/mathpaper/MathAssist.js`) gives a formula's completion
words and the hover help for a slot (a function's signature or a definition/
unit/constant), without the editor widgets.

`EditTrail` (in `lib/mathpaper/EditTrail.js`) owns an in-place editor's local
undo history and its bounded length; `MathRegion` keeps one.

`FindState` (in `lib/mathpaper/FindState.js`) owns Find's options, query
identity, current match and the occurrences it reads from the document.

`SheetPages` (in `lib/mathpaper/SheetPages.js`) owns the page-view state: the
zoom and its timer, the pages last drawn, and the thumbnails with their page.

`DocumentState` (in `lib/mathpaper/DocumentState.js`) owns the open document,
its path, read-only example identity and unsaved flag, with clear/load/
mark-saved and the title name; the window's `this.file` is one.

`LaunchOptions` (in `lib/mathpaper/LaunchOptions.js`) parses the command line
-- capture, MathML, PDF, the checks, `--check=`, dropped files, watermark
and the starting page -- apart from the window.

`SheetViews` (in `lib/mathpaper/SheetViews.js`) owns the view per region --
a stub until the view is made -- with finding, iteration and the picked set;
the window's `views` is one.

`SheetSession` (in `SheetSession.js`) owns the sheet's transient interaction
state -- the in-place editor and the drag, resize, crop and insertion boxes --
so a rebuild or a closed paper clears it in one place.

`SheetRunner` (in `SheetRunner.js`) owns the running state of evaluation and
3D scenes: the pass job and its waiters, plane-plot worker jobs, the queued
and deferred scenes, their timers and cancelling them; the window creates one
`this.runner` and its methods delegate to it.

`RegionSelection` (in `lib/mathpaper/RegionSelection.js`) owns the window's
selected regions: one primary index and a set, checked against the document's
regions, extended by Shift+click and group membership.  The window's
`pageSelection` is its primary and `selection` its set.  `History` (in
`lib/mathpaper/History.js`) owns the undo/redo stack and the clean point: the
window gives it snapshot/restore callbacks; `commit`, `flush`, `record`,
`undoStep` and `redoStep` replace the window's own snapshot bookkeeping.

`MathEdit.path`/`MathEdit.nodeAt` address a node by keys and array indices.
`MathRegion` keeps a local history of `{ source, cursor path, anchor path,
caret }` snapshots, so its undo/redo puts the 2D cursor back where it was
instead of at the first slot.

### Solve blocks and `Minerr`

`Engine.solveBlock` keeps the exact/least-squares `find` paths.  With
`mode: "minerr"` it calls `Engine.minerr`: a Gauss-Newton least-squares
minimizer with Levenberg-Marquardt damping, a projected line search for box
bounds, and a penalty for `<=`/`>=` constraints.  `Engine.nonlinearSeeds` gives
a deterministic grid for 3–4 variables (3×3×… over the bounds, else −1, 0, 1)
and 32 spread starts beyond four, so a Lagrange system in x, y and λ finds all
its extrema; in `find` a guess still pins the one start.  `minerr` uses the
guess first and the other seeds after it, refines the best four basins as the
penalty grows over six rounds, and keeps the best feasible objective; then
`Engine.minerrPolish` solves the Gauss-Newton KKT system on the active
constraints (dropping one whose multiplier is not positive) so an active
constraint holds to the linear solve's precision.  The region reports the
equation residual, each constraint and the objective.  It is still
deterministic and local, not a global optimizer.

### `Optimize.js`

`NumericRun.call` hands `minimize`, `maximize` and `linprog` to `Optimize`
before their arguments are evaluated, because optimization variables are
names and constraints are relations rather than values.  `minimize(f, vars,
constraints…, guess)` / `maximize` parses a variable list (`x` or a vector,
each optionally `x to m`) and compiles the objective and each relation with
`Numeric.compile`, so units are checked by dimension and constants come from
the paper.  Relations are `<=`, `<`, `>=`, `>`, `=`, chained bounds flatten
to adjacent pairs, and a non-relation vector is the guess (plain numbers in
the variable's unit, quantities converted from SI).  Simple variable bounds
seed `SolveBlock.nonlinearSeeds` and `Minerr.spreadSeeds`; the objective and
constraints are scaled to a unitless merit, and a deterministic handful of
starts minimizes an augmented Lagrangian with BFGS (central differences and
an Armijo line search).  The best feasible points get a Newton KKT polish:
five-point derivatives, the Lagrangian Hessian by finite differences, active
inequalities/equalities with a linearly independent gradient set, and a
Newton step on stationarity plus active constraints.  An unbounded objective
or a point whose KKT system cannot converge is an error, not a candidate.
The result is a scalar or matrix of `NumericValue`s in the variables' units;
`NumericError` kind `optimization` is final in `Engine.numericErrors`.
`linprog(c, A, b, Aeq, beq, lb, ub)` reads plain numeric vectors/matrices
(units are refused), shifts bounded variables to nonnegative ones, adds
upper-bound rows, splits free variables into two, builds a two-phase tableau
with slacks and artificials and runs simplex with Bland's rule; infeasible
and unbounded programs are errors.  `Catalog.functions` lists all three and
the palette has an Optimization group; `testOptimize` and `testLinprog`
cover the contract.

### `LinearAlgebra.js`

Rows of numbers, for what works in doubles: the fits (`Data`), the worked
operations' checks (`WorkedLinear`) and the 3D scenes.  `determinant` and
`inverse` use Gaussian elimination, `rank` row-reduces, `transpose` swaps
rows and columns, `qr` builds Q and R by Householder reflections, `svd` is a
one-sided Jacobi decomposition (thin `U`, the singular values and `V`), and
`multiply` is the dense product.  `spectrum` uses the symmetric Jacobi
routine when the matrix is symmetric and otherwise the Faddeev-LeVerrier
characteristic polynomial with Durand-Kerner roots, so a complex pair is
reported as such; `eigenvalues(A)` checks GiAC's complex answer against it
(`WorkedLinear.complexSpectrumAgrees`).  There is no matrix region: a
matrix is a formula.

### `MathAst.js`

A small expression parser for the linear source:

- numbers, symbols, implicit and explicit multiplication;
- `+ - * / ^`, comparisons, postfix `!` and `%`;
- function calls, matrices `[1,2;3,4]`, groups and assignments;
- `index` for an element, `v[i]` or `M[i, j]` (`arg` the vector, `args` the
  indices, so the generic walkers see both): the bracket written right after
  a name, a call or a parenthesis; `v [2]` with a space stays the product of
  v and a vector.  Indices count from 1.  `Numeric` takes the element
  (`NumericRun.element`; of a vector written out, alone, so `a[3]` of
  `a := [p, q, 7]` is 7), `Symbolic.elements` does the same in the tree,
  `StepSource.engine` sends GiAC `v[(i) - 1]` and refuses an index of a name
  with no value (GiAC's 0-based answer would be read one off), `MathLayout`
  draws a subscript with an `index.argument` slot per index, LaTeX writes
  `v_{i}` and MathML an `msub class="index"` that `Mathml.source` reads back.
  The solvers' compiler does not read it: such a residual is evaluated with
  its values put in;
- `range` for `a..b` and `a, b..c` (`args` the values; the loosest of all,
  `1..n + 1` runs to n + 1; `…` is `..`, and `1..5` is never read as `1.`
  and `.5`).  `a, b..c` is read by `MathAst.parse` alone, where a comma
  cannot be a call's.  A range is a column, `NumericRun.rangeValues` (the
  step 1, −1 counting down, or b − a; with units the step is written; at
  most `Numeric.rangeLimit` values).  `NumericRun.top` works a formula out
  once per value of the ranges it uses (`rangedItems`: names defined as a
  range or from one, `isRanged`, and ranges written in it), all of one
  length, value k with value k, and its answers are the column; a row per
  value is a table (`[x, f(x)]`).  An index and the arguments of a function
  of vectors (`NumericRun.matrixCalls`) take the whole column
  (`rangeVector`, `iterated`).  GiAC is not asked (its `a..b` is an
  interval): what Numeric could not do is the region's error
  (`Symbolic.failure` "range", `Engine.numericLast`).  `MathLayout.rangeBox`
  gives a `range.argument` place per value; in 2D `..` after a number or a
  name opens a range, a `.` after a decimal opens it at once, and `,` at
  the top of a formula makes `a, ■..■`;
- a vector defined by its elements: `Engine.definition` reads `y[i + 1] :=
  …` as `{ element: { base, index } }` (`Engine.elementSide`; a matrix
  element is refused); `prepare` gives every `y[…]` record the same right
  side, `paperelements(y, (i1), (v1), …)` in document order
  (`Engine.elementsSource`, `Numeric.elementsCall`), so the cache key, the
  order, `ownDefinition` and Numeric's names see one y, and two such
  records are not a duplicate nor a redefinition.
  `NumericRun.buildElements` runs each pair over its ranges in order
  (`eachValue`, shared with `iterated`), an element read inside y's own
  definitions from those already set (`building`), and the result is a
  column that iterates like a range.  A missing element, one used early
  and a matrix as an element are `elements` errors, final
  (`Engine.numericErrors`).  `MathLayout.signatureBox` draws the left side
  as a subscript; in 2D `]` selects the whole element and `:` defines it;
- units a person defines: `Units.defineUnits(list)` puts them after the
  catalogue's in `Units.table()` (one that cannot be read or takes a
  symbol is its own `Units.extraError`, not the table's) and starts every
  cache built on the table again; `Catalog.units` lists them under their
  quantity (given, or the catalogue's for their dimensions, or *Your
  units*).  `prepare` gives it `Engine.globalUnits` (the person's, which a
  worker receives in the pass's message) and the paper's `1 nudo := …`
  declarations (`Engine.definition`'s `unit`), the paper's winning; the
  units' signature is in every cache key.  A declaration's region shows
  nothing or its error.  The person's own are kept in Settings (`units`)
  and made in Insert > Unit with `UnitForm`; `PaperMenus.keepUnits` saves
  them, prepares the paper again and recalculates.  `Document.units` is
  what a paper carries (`Engine.carriedUnits` on save when the preference
  `carryUnits` is on: the ones its regions name and those their
  definitions use); `prepare` reads the person's, then the carried (which
  win), then the declared (which win over both), and `Engine.unitConflicts`
  names a carried one that differs from the person's;
- `to` with a name the paper defines (`v to nudo`, `to legua/h`) is
  `NumericRun.convert`'s paper target: the target evaluated as a quantity,
  its dimensions checked, and the value shown over it beside the target's
  text (`shownIn.paper`);
- `Engine.workedInside` answers each worked operation a formula holds (not
  a formula that is one) first and puts its answer in its place, with the
  full double (`options.inner`), so `y[5] - euler(…)` is Numeric's;
- with automatic calculation, a result whose own region changed is not drawn
  until its pass (`Pdf.hideStale`, set by `PaperMenus`); without it, it is
  drawn amber until Calculate;
- a plot's `points` curve (`joined: false` without the line) is `Plane.item`'s `data`: `Engine.columnPoints` reads both
  columns with `Numeric.column` (a range, a vector, a formula over ranges,
  in SI) and `Plane.drawGeometry` draws a dot on each point; a `histogram`
  or `box` curve reads one column (`Engine.columnValues`) and is fills,
  lines and dots like any other (`Plane.bins`, `Plane.quartiles`); a `fit`
  curve fits the two columns with `Data.modelFit` (the fit functions' least
  squares) and samples the curve and its band across the plot
  (`Plane.fitCurve`), and `errorbars` draws a bar and caps for each point
  (`Plane.errorBars`).  `Plane.draw` paints every curve's fills before any
  line, so shading stays under the curves.  `Tabular.plotOf` is a named
  table's Plot the columns.  A worker has
  no paper's vectors, so such a plot is the window's (`Compiled.unresolved`
  in `Plane.geometry`, then `Plane.work` answers `{ window: true }`);
- a relation written before its expression (`≈ 6.283×10^2 mm`) is a `unary`
  with that sign, which is how an approximate result is drawn from its text;
  it has the precedence of a relation, and a sign keeps its own;
- `cases([expr, cond; expr, cond; else])` is a call with a matrix argument,
  not a node of its own; the last single-cell row is the `else`;
- `align([left, right; , continuation])` is a call with a two-column matrix;
  an empty left cell continues the derivation and a one-cell row is a full
  line;
- `eval` for a trailing `=` and an `empty` node used by the editor.

`MathAst.parse` is the one parser of the linear source: `Numeric`,
`Compiled`, `Symbolic` and the layout all read its tree.  `MathAst.source` is
the inverse and is the only path from an edited tree back to the document.
Unknown syntax causes a parse failure; the renderer then falls back to the
text it was given, and the region's evaluation fails with it.

### `StepSource.js`

The bridge for the step-by-step work (`../giac-flow/corpus`): a step engine (FlowCE on
GiAC) writes its math in GiAC syntax, and `StepSource.source` parses it with
`MathAst` and answers the paper's own source.  It answers null for what the
paper does not have -- a `±` root, a series' `...`, the `order_size` of a
series, a GiAC unit (`3_m`), an inequality sign the parser does not know and a
chain of equal signs -- and the caller falls back to the engine's text.
`StepSource.clauses` splits a step written as facts at its top-level commas.
`StepsForm` and `FactsForm` read every formula through it, which is why these
two dialogs show the paper's notation rather than the engine's; it is also
what "Insert in the paper" writes, one math region per clause.
`testStepSources` pins what it accepts and refuses.

### The window

**Math > Show steps…** and a formula's context menu open `StepsForm` when the
optional `giacflow` library is available: `StepSource.expanded` writes the paper's
functions out (`diff(f(x, y), x)` reaches the engine as `diff(x^3 + x*y, x)`,
from `Compiled.functions`), `StepSource.engine` rewrites the paper's calculus
to GiAC's argument orders and names (`integrate(f, a, b, x)` is
`integrate(f, x, a, b)`; `arctan`, π and ∞ are `atan`, `pi` and `infinity`;
`diff(f, x, n, a)` is `subst(diff(f, x, n), x, a)`) and refuses dsolve, diffeq
and orthogonal, which are `OdeSolve`'s.  It calls `GiacFlow.Steps`, then
`StepSource.source`/`paper` turn each line back into the paper's order and
decide what the paper can read, and each rule's name and formula is drawn with
`MathLayout` in the document's `mathStyles`, with the formula and its answer
in the dialog's two drawing areas above the scroller; a line the parser cannot
read stays as the engine's text.  A rule's own formula (`step.formula`, such
as `diff(x^n,x)=n*x^(n-1)` or `integrate(u,v)=u*v-integrate(v,u)`) is drawn
under its title in the steps list, and `PaperForm.addSteps` writes it into
the paper as a display-only math region before the rule's line; when the
parser cannot read it (a `±` root) it stays as a `Formula: …` text line.
The operation's `StepSource.formulaCard` (implicit differentiation,
`dirderiv`, `tangentplane`) is the reference card above the chain; it is
shown even when the step engine refuses the operation, and
**Insert in the paper** writes it as the first text region of the block.
The engine is unitless: `StepSource.
unitNames` finds the literal units a formula writes (`3 m/s^2` is a quantity;
a lone `m` is a variable; a letter of `Engine.symbolLetters` is read through
`Engine.symbolSource`, so `5 t` is tonnes and `5 * t` the name), refuses them in the limits, in a function, in an
exponent or in a solve, and otherwise `renameUnits`/`restoreUnits` carry them
past GiAC as safe names that the steps treat as nonzero constant factors,
restored for the dialog and for Insert.  A unit a paper definition carries is
a symbol already and needs none of this.
`StepSource.parameters` names the chain's free symbols -- what the steps would
treat as a parameter, excluding the operation's variable, the constants and
the names the paper defines -- and `StepSource.conditions` keeps those in a
place the engine may quietly assume something about: a divisor, an exponent,
the inside of a logarithm or a square root, a parameter bound over a singular
integrand, a symbolic solve, a sum to infinity.  A chain with one is refused
naming it (`The steps depend on a, and the engine does not state the
conditions it assumes`); `diff(x*y, x)` or a parameter inside `sin` is shown.
The conditions are detected, not modelled: no assumption is passed to GiAC.
`StepsTask` runs the call in a worker: `MnuCtxSteps_Click` prepares the engine
text on the window, checks the units and parameters, and hands `StepsTask` the
translated input and the server's path (`GiacFlow.Server`; a worker has no
`Runtime.LibraryPath`); its result and problems come back to `StepsForm`.
The chain and its checks share one `giac-flow-server` (`GiacFlow.Begin`
and `End` around them, over the runtime's `Exec.Open`): GiAC's own timeout
arrives late, so a server still running past a call's budget and a margin
is ended, and the task's `Cancellable` ends it at once; `StepsTask` passes
that token to the assumption evaluations and to every `GiacFlow.Verify`
line check.  `SheetRunner.startSteps` stops a chain replaced by another,
`stopJobs` stops it when the paper closes, and a result for a task or
region no longer current is ignored.  `GiacFlow.Verify` in the sibling library is the corpus's chain check on the live
engine: the chain must begin from the operation asked, its last non-check line
must reach the answer (`GiacFlow.Eval` of the difference, zero or numeric), and a
"no real solution" claim must not sit beside a real root; a chain that fails
is refused with the reason instead of shown.  It also checks each line: each
`A=B` in a step is evaluated as `evalf(A-B)`, and only a non-zero *number* is
refused -- a symbolic difference may be an identity GiAC did not reduce, so it
stays unproved -- with the same skip list (`±`, `...`, inequalities, units,
series order).  Every giac-flow answer also says what it rests on, as
warning codes (`warnings`, `[{code, text}]`), and `StepSource.warnings` reads
the codes, never GiAC's text: `root-choice`, `root-sign`,
`unchecked-solutions` and `approximate` are a choice the engine did not
prove, and such an answer is shown only when `StepSource.agrees` ran and
answered true (a pass in progress, or units renamed for the engine, leave it
unchecked, and then the steps are refused); `constant-sign`, `discontinuity`
and `assumption` are conditions a right answer holds under, which no sample
point sees, and each is a note above the steps, beside the unit note.  A code
the paper does not know is neither.  `StepSource` keeps the paper side around it: the translated
input, the expanded functions, the units and the parameter conditions.  When
the engine explains the formula, **Insert in the paper** places the steps
under it: `PaperForm.placeStepsUnder` writes each rule's name as a text region
and each clause as a math region, lays them out from the formula's bottom
margin and moves what follows down by exactly the block's height.  When the
block, or a region below it, would cross the bottom margin, `addStepsAtEnd`
puts them at the end of the paper through `placeNewRegion` instead: a page
here is absolute geometry, and moving content across pages would reflow the
person's layout.  The inserted math regions are display-only
(`evaluate: false`), so a rule's equation stays notation instead of failing
as a value; they are saved, moved and edited like any other region, and
**Evaluate again** makes one live if it is a value.  The native half is
FlowCE's step engine on Giac
(the sibling `../bintana-giac-flow`, GPL-3); its library directory is
`build/lib/giacflow` there, and `GiacFlow.Available` is false until that half is
built.

**What is this?** in a region's context menu opens `FactsForm`: its kind,
source and result, the quantity of a result, and, with the optional `giacflow`
library, `GiacFlow.Analyze` (FlowCE's `analyze.cc`) for a function's domain,
intercepts, symmetry, asymptotes and holes, monotonicity, extrema, concavity
and inflection points; a formula the paper reads is drawn with `MathLayout`,
and a value it cannot read (a prime, a root pair) stays text.  Its Derivative,
Integral and Plot buttons add a normal math or plot region under the formula,
with the steps' placement (`placeStepsUnder`: its x and width, measured, and
the regions below moved down) and the end of the paper when the page has no
room; the insertion is one undo step, taken before the pass can record its
own snapshot.  The region evaluates and its own Show steps works.

The form carries a real menu bar: the top-level `menus` in `PaperForm.form`
are built by the runtime as a `GtkPopoverMenuBar`, and each item names a
`Mnu…_Click` method on the form.  `tests/menus.sh` checks that every item has
one.  **File > Templates** opens a `templates/*.mpaper` as an untitled paper
(including `multivariable.mpaper`, a worked sheet for `dirderiv` and
`tangentplane`);
**File > Examples** opens the shipped papers read-only (`readOnly`), a bar
between the toolbars and the paper says so, and its **Edit a copy** button
makes an untitled copy (`editExampleCopy`).  **File > Import a table…**,
a dropped CSV, TSV or workbook and a pasted block of cells all open
`ImportForm` (`PaperMenus.importFile`, `importText`): the cells as read --
`Data.records`, which reads a CSV's cells as they are written (the
separator a tab, a semicolon or a comma), or a sheet through the `xlsx`
library (`PaperMenus.sheetRows`) -- on a grid with spreadsheet headings, a
range chosen by a drag or written (`Tabular.parseRange`, `rangeText`,
`cut`), and `PaperMenus.importRegion` puts in a `table` region (raw cells,
header and name as asked) or a math region `name := [ … ]`
(`Tabular.matrixSource`, which names the first cell that is no number).
A long table goes on in linked frames (`Tabular.resolve` gives each frame a
view, `_eff`, of its slice of the head's rows, which every `Tabular`
function reads; `Tabular.paginate` makes the frames; `TableFrame` is a frame as `TableEdit`
edits it -- its slice of the head's rows, written back by `sync` -- and
`TableRegion` hops to the next or previous frame at an edge); it is called from
`TextFlow.resolve`, so it runs wherever the paper is laid out.
A table of thousands of rows costs one reading of its vectors: `MathAst.parse`
keeps the tree of a source of 5,000 characters or more (a few at a time),
`Numeric.evaluate` keeps the answer of a literal of numbers on its tree, and
the definitions a table makes are not spelled out (`Engine.ownDefinition`) or
worked out for their value (`SolveBlock.paperValue`).  A pass over 20,000 rows
of three columns takes under two seconds.
A table imported from a file keeps `origin` (`PaperMenus.originPath`,
`Tabular.originRange`); `PaperMenus.reloadTable` reads it again
(`originFile` resolves a relative path against the paper's folder) and
`PaperFiles.save` rewrites the path when the paper moves.  The icon
toolbar below it uses names from the desktop icon theme
(`document-save-symbolic`, `folder-open-symbolic`, `edit-undo-symbolic`, ...),
with tooltips and the shortcuts the buttons declare; the app does not ship a
stylesheet or draw its own glyphs.  It is grouped left to right as File,
Edit, Insert, then after the expanding spacer Calculate/Auto, Zoom and the
Sidebar toggle; Insert function and Unit are only in the Insert menu and the
palette, not duplicated on the toolbar.
`tests/icons.sh` on this directory reports whether every declared icon is on
the desktop and draws.

Under the toolbar, `FormatBar` follows the selection or the open editor
(`updatePalette`): a paragraph's style, bold, italic, underline, strike,
superscript, subscript, bullet or numbered list, text colour, highlight, a
link and alignment act on the open text editor's selection or on the whole
selected region; a
formula's result mode; the paper's precision.  Menu shortcuts are window
accelerators, which GTK runs **before** the focused widget, so no menu item
takes a key the editors use (Ctrl+B/I/Z/Y/C/X/V/A/G); Bold and friends show
their keys in the label instead.  A bare function key has a modified
alternative (F9/Ctrl+R, F2/Ctrl+Shift+F, F4/Ctrl+U, F3/Ctrl+Shift+G,
F1/Ctrl+?), because a desktop may take the bare key.

The body is a `Split`: the sidebar and the sheet.  The sidebar is a
`Notebook` (`SideTabs`) of four pages: Math, Pages, Properties and Watch
(`WatchHost`, built by `PaperWatch.build`).  **Math** is the palette, built in
`buildPalette` from `Catalog.palette`: an `Expander` per group holding a
`Flow` of buttons.  The Flow does not scroll itself; it is told the sidebar's
width (`fitPalette`) so it wraps, and its height is measured after it is laid
out (`measurePalette`) because the Expander's Fixed slot does not ask for
height-for-width.  The whole tab keeps the one `PaletteScroller`.  A
fifth-of-a-second timer (`watchPalette`) notices a divider drag, which a
`Split` does not raise an event for.  A button's `insert` is a template
(linear source with `■`
for each slot) or an editing action (`@fraction`, `@sum`, `@plot`,
`@function`…); `paletteInsert` sends it to the open formula
(`MathRegion.paletteAction`, which places a template with
`MathEdit.placeTemplate`), to open prose (a letter or a symbol), or starts a
new formula at the crosshair with `Catalog.templateOf(insert)`.  A filter
at the top of the palette (`filterPalette`) hides the buttons whose label and
description do not match and opens the group that does; its filter box is
named *Filter the palette* for a screen reader.
`MathRegion.hoverHelpAt` asks the paper's `definitionOf` for a name the paper
defines, and a Ctrl+click on it (a press that does not become a drag) calls
`goToDefinition`, which selects and reveals the defining region.
`Engine.redefinitions` names a definition the paper gives twice; the later
one wears the warning, and `refreshRedefinitions` puts it in the status and
View > Problems, where a click on the status opens it.  The status bar names the selection's type, page, size and
position.  The detailed result format -- places, exponent threshold, trailing
zeros -- is a dialog (`ResultFormatForm`, Format > Result format); the format
bar keeps the mode and the digits, and a plot's settings are its own dialog.
**Pages**
draws a quarter-size thumbnail of every page (`Pdf.pageBitmap`), each with a
hairline edge and the current one in blue, and a click goes to it (`goToPage`);
the tab builds
them when shown, not on every keystroke.  The divider is the `Split`'s and can
be dragged; the width it is left at is kept in `Settings` (`sidebarWidth`) and
put back when the sidebar is shown again, and hiding sets `Position` to `0`.
The sheet's canvas is as wide as the sheet itself, not the view
(`renderPageView`, again on `Form_Resize`).  `Scroll.Scrollbars` is `Both`:
when zooming makes the sheet wider than the view the scroller gets a
horizontal scrollbar and the window keeps its size, instead of asking its
parent for room (which `Scrollbars: "Vertical"` would do).  The fixed
surface is centred in the view while it fits and the scroller has the same
grey as the desk, so the view is one colour and the page is centred.

The document's array order is the stacking order: **Bring to front** and
**Send to back** move the selected regions to its end or its start
(`Document.reorderRegions`).  **Region > Align and distribute regions**
calls `Document.alignSelected` for left edges, horizontal centers, right
edges, top edges, vertical centers or bottom edges to the primary selected
region, and `Document.distributeSelected` for equal gaps between the first
and last selected regions on each page; with one region selected,
`PaperMenus.alignRegions` lines up the nearby regions in its column or row.
Both use `form.regionRect` (the rectangle shown on the sheet, so a math
region is its ink box rather than its stored full-column width) and move
with `form.regionLeastWidth`, so a small formula can move right or to the
center beside a title without leaving the page.
Regions may also share a `group` name: a click
on one selects the whole group and a drag moves it together; the field is
display-only and stays out of the result cache.

Dialogs are forms with a `static` entry point and `Modal`: `InsertFunctionForm`
and `InsertUnitForm` list `Catalog` entries; `TagForm` names a region,
`LinkForm` links a prose selection, offering the paper's tags, and `TocForm`
titles a table of contents;
`PreferencesForm` edits what `Settings` keeps (automatic calculation, the
delay, a new paper's digits, an optional default result format for new math
regions, the keyboard's decimal symbol and argument separator, the sidebar
at start, reopening the last paper, the number of recent papers); `SnippetForm` searches the snippets `PaperSnippets` keeps in Settings
and `SnippetSaveForm` names a saved selection; `SeparatorRegion` is the view
class of a separator; `ShortcutsForm` lists the keys; About is `AboutBox` from `lib/dialog`.  The
zoom presets, the matrix size and Find are popovers built in code
(`Popover.Show`).  `whenSaved(then)` asks with `Confirm` before a paper with
unsaved changes is closed or replaced, and `Form_Close` returns true to keep
the window while it asks.

### Plots

A plot region carries its y expression, the independent variable (`xname`,
`x` by default), the range, and the display fields: `lines` (one
`{ color, style, width }` per formula, the defaults left out), `xpi` (the x axis in
multiples of π), `xlog`/`ylog` (logarithmic axes, positive bounds and values,
no `equal`, no field) and `legend`.  `Engine.sample(expression, xmin, xmax, count, name, log)`
substitutes that variable (not a fixed `x`), so a plot of `d(t)` samples `t`;
with `log`, samples are evenly spaced in `log10 x`.  `Plot.logTicks` gives
the powers-of-ten marks, `Plot.scaleError` the reason a log axis cannot be
drawn, and `Plane` maps geometry through `log10` while sampling its grid
logarithmically; the flags are part of `Plane.layoutKey`/`request`.  A bar or pie
chart is a plot with one `bar` or `pie` curve: `Plot.chartProblem` refuses
mixing or a second chart, `Plot.chartValues` reads the column and checks
labels and a pie's values, and `Plot.drawBar`/`drawPie` paint the axes or
the slices and legend; the dialog edits data, labels, horizontal bars and
the doughnut hole (`PlotRegion.ChartFields`).
`Plot.draw` takes the same `{ variable, lines, legend, xpi }` options
from `Plot.regionOptions`, draws the x name at the bottom and the first y
expression at the left (the axis placeholders), finds the y limits from the
samples, and draws the legend in the chosen corner.  The sheet and the PDF share it.  The sidebar's Plot card and the Format menu edit the
selected plot; double-clicking the graph (or one of its axis labels) opens
the plot settings dialog, which embeds the same `PlotRegion` with its live
`Canvas`, so an expression or a range is drawn as it is typed and Cancel
restores the region.  It is laid out as the 3D plot's dialog: a list of
curves with Add… (an example of each kind, `PlotRegion.templates`), Remove
and ▲▼; the selected curve's kind and that kind's fields, each formula a
`MathField` under one `MathTools` bar, a region one inequality a row; its
legend name and line; an Axes tab; and the preview on the right.  A whole
line written as a function is split into its kind (`PlotRegion.paste`,
`Plot.curvePieces`).

### Keyboard syntax

`MathSyntax` carries the two symbols the person types and sees on the sheet:
`decimal` (`.` or `,`) and `argument` (`,` or `;`; a decimal comma forces the
semicolon argument separator).  The `.mpaper` source is always canonical:
`MathSyntax.inputKey` maps the main keyboard's comma and semicolon keys (and
always the keypad's `KP_Decimal`/`KP_Separator`) to canonical `.` and `,` for
the 2D editor, `MathLayout` draws numbers and argument separators with the
chosen symbols, and `Pdf.mathLayout` includes both symbols in its cache key
so a preference change redraws the sheet.  `MathEditUI.addArgument` lets the
argument separator start another place in the enclosing call.

### Result format

`ResultFormat` spells a calculated result without touching its value.  A
region may carry `{ mode, places, threshold, trailing }` beside its geometry;
`Document.toData` saves it and `regionData`/`regionKey` do not see it, so
changing the spelling never invalidates the calculation.  `Pdf.result` applies
it to the text result and `Pdf.draw` uses that text instead of the LaTeX when
a format is present; the LaTeX export keeps the mathematical form.  The
sidebar's Result format card edits the selected region; the Format menu
reveals it.  A math region without `=` is displayed without a result, which is
Mathcad's rule: `=` is what asks for the value.

### The welcome page and the sheet

The window has two pages in a `Switcher` with no strip: **the welcome page**
(`WelcomeBox`) and the workspace (`WorkBox`, the toolbars, the split and the
status).  A start with no paper named shows the welcome page instead of a
sheet nobody asked for; its doors are New, Open, the recent papers and the
example, and `documentCommands(false)` greys every menu item that needs a
document.  `newDocument` is the one place that switches to the workspace, and
`MnuFileClose_Click` is the way back.  The recent list is one decision for the
menu and the page (`showRecent`), so the two cannot disagree.

Once a paper is open, the window is the sheet: one `PageCanvas` draws the
pages and the regions are **objects with a place**, `{ page, x, y, width, height }` in
points.  The document is the only state.  `Pdf.write` draws the same objects
at the same coordinates, so the sheet and the PDF agree by construction, and
moving a plot is a geometry change that never invalidates a result
(`Document.regionKey` reads `regionData`, which has no geometry).

A document from the old flow format has no geometry.  `Document.placeFlow`
gives it the coordinates `Pdf.pageMap` would have printed; the window evaluates
first, because a result is part of the height the region below must clear.
A text region's height is reserved from its full width.  The sheet's
`Pdf.textLayout` line breaks are what the PDF draws too: `Pdf.drawText` places
each line (plain or markup) at the sheet's offsets instead of letting the
vector surface re-wrap it.
Saving writes the geometry, so an old paper opens where it printed and never
needs the flow again.  Before `pageMap`, `Document.splitFlowText` splits a
flow text region taller than a page at paragraph boundaries (a too-tall
paragraph at spaces, and a too-tall word at characters); the pieces are
ordinary text regions, so the flow and
the PDF print every line.  Explicitly placed text regions are not split.

**A math region is edited where it is.**  Double-click moves its live view into
a host over the sheet with the header, source box and preview hidden: what is
left is the 2D editor, drawing the formula and its caret at the object's
coordinates.  When the source cannot be parsed -- an operator left without its
right side in an older paper -- the host shows the linear source box instead
(preview hidden, Enter or clicking away commits it), so the formula can be
corrected and later double-clicks return to 2D.  An unfinished edit stays
a draft in the view: `MathRegion.syncFromAst`/`Input_Change` do not write an
unparseable source into the region or its history, and `SheetEditor.editingProblem`
makes `finishSheetEdit` and `PaperFiles.save` warn and refuse until the formula
parses, while autosave skips the draft.  The sidebar's palette acts on it through
`MathRegion.paletteAction`.  Esc or a click elsewhere ends the edit and
`rebuild` recreates the region views from the document.  The formula editor
draws at the sheet's zoom, and the canvas and its hit tests are scaled with
it, so the formula is as large as it prints and a click lands on the glyph
it points at.  The canvas turns `InputMethod` on (`MathCanvas_TextInput`/
`MathCanvas_Preedit` in `MathCanvasUI`): committed text arrives as `TextInput`
with dead-key accents and compositions as one character and punctuation
mapped back to the key names the editor's `KeyPress` reads; `Preedit` is
drawn underlined at the caret until committed, and `SetCaret` gives the input
method the caret's position.  `MathCanvas_LostFocus` drops a half-composed
preedit, and the canvas is named *Math formula editor* for a screen reader.

Inside a formula, the signs are editable too: a fraction bar and a binary
operator are slots of their own, so clicking one highlights it and typing
another replaces the sign (`/` becomes `*` without touching either side);
Backspace on it keeps the left side, Delete keeps the right, and Backspace in
the empty right side of a trailing `=` removes the `=` and leaves the
expression.  A click selects an object (thin outline, no chrome); dragging its
body moves it (`Document.moveRegion`: the region stays on the page, and a
formula or a paragraph, created as wide as the margin allows, keeps only the
width it draws in -- the formula's ink, the paragraph's longest line,
`Pdf.textNaturalWidth` -- when the page's edge comes close, so it can go
right; then `Document.snapMove` draws its edges to the margins, the other
regions, the squared paper, the baseline grid and the custom page guides
within six screen pixels (twice that for a margin, half for the grid), unless
Ctrl is held (Shift keeps a move on one axis, and frees the proportions of an
image, a plot or a 3D plot in a resize), and `snapGuides` draws the lines met; `snapContext` is computed
once per drag and carries the paper's `snap` switches, `guides` and
`baselineGrid`, with other regions measured by `SheetGeometry.outerRect` so a
framed region's outer border is what they align to.  A dragged or resized
region's own box is expanded by `Document.frameOutsets` (frame padding plus
half each present border's stroke width) before snapping and contracted back
after, so a frame's visible border, not its content box, meets the guide;
both dragging (`Document.snapMove`) and each resized edge
(`Document.snapEdge`, with `snapRight` the right-edge wrapper) snap to the
matching margin, objects and guides, and `snapEdge` also considers the
squared paper and baseline grid under the same Snap switches as dragging
(without drawing a guide line for a grid snap).  A resize keeps its box on
the page: left/top stop at zero and right/bottom at the sheet edge after
snapping.  `SheetView.drawGuides`/
`drawBaselineGrid` draw the custom guides and baseline grid on the sheet
only; they never print.  **View > Guides** adds/clears guides and toggles
the baseline grid; **View > Snap** toggles each snap source.  The handles
resize the selection: every resizable region (text, plot, separator, 3D plot
and image) shows the eight around its box from `SheetGeometry.sheetHandlePoints`
(edge and corner drags, `sheetHandleAt` returns which), except that
auto-height text leaves out the top and bottom middle handles because its
height follows the wrapped text — fixed-height text and linked frames before
the last keep all eight.  Any side or corner drag resizes, and its moved
edges snap by `snapEdge`; the drag minimum is 80×60 points except a
separator's height, which can shrink to 8 points.  The arrows nudge it
(`nudgeSelected`, one undo step per run of presses), Ctrl+arrows turn a 3D
plot (`turnSelected`: its `view` from `Plot3D.chooseView`, 5° or 15°, the
figure drawn as a draft straight to the sheet while `_plot3dTurning` is set
and the cached bitmap again half a second after the last press; one undo
step per run; Ctrl+Home deletes the `view`),
`Delete` removes it, and all three are one `UndoStack` step.  Math and text height follow their
content after each evaluation.  Text is edited in place too, and on its own
drawing: `TextRegion` is a `DrawingArea` the size of the region at the sheet's
scale, drawing `Pdf.textLayout`/`Pdf.drawText` -- the page's code -- with the
selection and a blinking caret over it, so nothing re-wraps when the edit ends
and the zoom is kept.  The canvas has `InputMethod` on: typed text arrives as
`TextInput` (a dead key and its letter are one character) and an input
method's composition as `Preedit`, drawn underlined at the caret; keys
(arrows, Home/End, BackSpace, Return, Ctrl shortcuts) are `KeyPress`.  Typing
is grouped into undo steps (a pause, a move, a format change or the end of the
edit closes one); each is `PaperForm.recordTextEdit`, which records the
region's `source` and `rich`, and an Undo while the region is open puts the
state back into the editor (`applyTextState`).  Data, matrix, solve, ODE, plot and 3D plot regions open their
settings in a modal dialog on double-click.  A secondary click builds the sheet's
context menu for the selected region in `PaperContext.buildPageMenu`: immediate
actions first, then Formula, Text, Format, alignment and Region submenus, and
copy/duplicate/delete at the bottom.

### `MathLatex.js`

Reads a LaTeX display subset into the same `MathAst` shape:
`\frac`, `\sqrt`, powers, subscripts, integrals, sums, products, limits,
matrices, `\qty` quantities and `\operatorname`.  It is intentionally not a
TeX implementation; unknown commands raise and the caller falls back.  The
reader is used for pasted and imported LaTeX (`TeX→`) and the notation
tests.

### `MathLayout.js`

Builds a box tree from `MathAst`:

```text
MathBox { w, h, ascent, axis, size, draw(p, x, y), slots[], node }
Slot    { x, y, w, h, kind, node, ... }
```

Every box also carries a mathematical axis.  A row aligns its boxes on that
axis, not on their feet: text's axis is just above its baseline, a fraction's
is its bar, a big operator's is its centre, and a root's follows its content.
That is why a fraction beside `Σ` or `∫` sits on the sign's centre instead of
hanging from its bottom.  Sums and products set their limits above and below
the sign; an integral sets them at the sign's top and bottom.

`size` is the font's pixel size, and the layout takes its distances from the
OpenType `MATH` table of STIX Two Math: `AxisHeight`, the fraction shifts,
gaps and rule, the 70 %/55 % script percentages, the super/subscript shifts,
and the radical gaps.  They live in `MathLayout.MathConstants`; a different
family needs its own table.  A fraction inside a fraction steps down one
script level, so the outer fraction stays full size and the inner ones shrink,
as MathML Core's `math-depth` rule requires.  The radical is built at the
radicand's size and grows like the font's glyph assembly: the base glyph's
hook and the bottom of the stroke stay put, a vertical stem extends to the
bar, and the top arm is drawn.  Its ink bbox, stem, hook top and the font
ascent are STIX's, so the bar starts at the arm and the sign's tail stays
close to the radicand instead of stretching the whole glyph.

`exp(u)` is set as `e^u`, as the results and LaTeX write it, with the
exponent still a `call.argument` slot so a click edits the argument; MathML
exports the same power.  `casesBox` reuses the matrix cell layout with a `braceBox` path on the left;
its cells are `matrix.cell` slots, so the matrix row/column tools edit a
piecewise function without a second editor.  `alignBox` right-aligns the left
column, draws the `=` and left-aligns the right column; a one-cell row spans
the block as a full line.

A division whose denominator is a unit keeps the unit together: the value is
set beside a fraction of the unit alone -- `1.234 × 10⁻⁴` then `m` over `s` --
because a bar under the value reads as a division of the value.
`MathLayout.unitSplit` takes the unit among the numerator's last factors
(`25 m`, `kg·m`) and leaves the rest outside; the numerator slot's `target`
makes the editor type in the unit, not in the whole numerator. The catalog's
unit symbols decide what a unit is, so `1/3` and `x/y` keep the bar they were
written with.

A slot is an editable place: a leaf, an empty slot, a fraction numerator or
denominator, a power exponent, a root content/index, a call argument, a matrix
cell, an integral/sum limit, an assignment name/value/parameter, a parenthesis
or absolute-value content, a subscript, or a row gap.  Slots carry the parent
node and, where needed, the argument/cell index.  This is the contract the
editor uses; a renderer that draws a picture without slots is not enough.

Text is drawn in STIX Two Math by default (`MathLayout.Family`), the same
face Firefox and the MATH table use; a single Latin identifier becomes its
Mathematical Italic code point.  `MathLayout.activeStyle` carries the fonts of
the three base styles and of the document's user styles, the equation color,
and the region's per-name and per-number choices; `styleFont(kind, name)`
resolves them while the tree is built.  A computed result is laid out with
`Document.resultStyle`, which maps variables to Constants, because the guide
makes results always display in Constants.  `activeStyle.multiplication`
chooses how an explicit `*` is drawn, and `Document.mathStyles.multiplication`
persists that choice.  `Ctrl+G` is a Roman-to-Greek table in `MathEdit`;
`Engine.imaginaryJ` turns a numeric `j` suffix into the imaginary unit `i`
before evaluation, and the palette's ∞ is written `infinity`, which
`Symbolic` gives GiAC as `inf` (+∞).  A `Painter` measures each token while
drawing, so a proportional face stays aligned.  The fixed `metrics` table is
the no-display path used by tests and by preview sizing.
`drawBox` exposes the transform used to map a pointer back into box
coordinates; `MathRegion` uses it for the caret and hit-testing.

Single-glyph symbols are drawn in italic through Pango markup.  Delimiters,
brackets and radicals are drawn as paths where a glyph would not stretch;
with `Text.Glyph` a fence is the font's variant up to its largest (3.82
times the body size), and a drawn path above that, so a column of fractions
or a system of equations stays inside its brackets.  `integrate(f, x)` is
drawn as ∫ f dx with no limits, the antiderivative it means.  A result written
with bars, `ln(|x|)` (`Symbolic.text`), is
read as `abs` (`Scene3D.bars`) when it does not parse, and drawn with bars
again.

### `MathEdit.js`

Pure tree mutations for the editor:

- `target(slot)` resolves a slot to the node it edits;
- `replace`, `typeAt` (a letter after a number makes an implicit product,
  `implicitProduct`), `backspaceAt`, `clone`, `copy` and `move`;
- `parentOf`, `commonAncestor`, `contains`, `firstLeaf`;
- `matrixContext`/`matrixChange` for rows and columns;
- name and parameter editing.

The editor's source is always `MathAst.source(root)` after a mutation.  A
division factor of an implicit product is parenthesised when written back, so
`(2/3) kg` cannot turn into `2/(3 kg)`.

### `Raster.js`

An `image` region stores the picture bytes as base64, the source size and a
crop in source pixels.  `Raster.baseBitmap` decodes the bytes with
`Bitmap.FromBytes` and caches them on the region; `Raster.crop` clamps the
geometry; `Raster.draw` gives the cropped `Bitmap` to `Painter.Image` at the
region's display rectangle.  Cropping, from the sheet's box or the image
dialog, is `Raster.cutOut`: it cuts the box with `Bitmap.Crop`, stores it as
PNG (`ToPng`) and drops `crop`, so the file keeps only what shows; an older
paper's `crop` is still read.  The decoded picture is runtime data and never
enters `regionData`.

### `Plot.js`

`Plot.sample` asks `Engine` for formula samples.  A region keeps its
`curves` as pieces: `Plot.curveValue` normalises one by its kind (dropping
what holds nothing), `Plot.curveText` writes it as one line for a legend
entry with no name and the exports, `Plot.curveFormulas` lists its
formulas for Find, and `Plot.curveShape` is it without its look, the key
of a traced plane.  The splitter -- `Plot.curvePieces` (a line through
`Plane.classify`) and `Plot.split` (one a line or semicolon) -- turns a line
pasted into the dialog into pieces; the region never keeps one.
`Plot.curveNames` is each curve's name, or its line.  `Plot.draw` samples
the functions and draws them through
`Plot.drawSeries`, which owns the frame, grid, axes, labels and legend.  It also takes optional event markers (`{ x, values }`)
drawn as dots.  The ODE region and PDF use the same series path.  The curve
colors are chosen from the theme's dark/light ink.  A plot with any line
that is not y = f(x) (`Plane.needed`) is drawn by `Plane.draw` instead.

### `Plane.js`

The 2D plane: `Plane.item` reads a curve's pieces into the item the plane
draws, and `Plane.classify`, the splitter's reading, reads a line by its
shape into the same item (in this order): `field (P, Q) through (x0, y0), …`; a vector with one range,
`(x(t), y(t)), a <= t <= b` (`Scene3D.vectorAndRanges`, two components);
`r = f(θ), a <= θ <= b` (`Scene3D.rangeOf`); a line with `<`, `>`, `≤` or
`≥`, a region (`Scene3D.bodyConstraints`, which keeps whether each is
strict); an equation at one `=` outside brackets (`Plane.sides`), a family
when a part `C = 1, 2, 4` follows, a graph when one side is `y` (or `x`) and
the other does not use it, implicit otherwise; anything else y = f(x).
`Plane.geometry` gives each item's polylines, polygons and arrows in plane
coordinates, compiled (`Scene3D.compiled`; a parameter renamed to x on the
tree, so θ is as t; a y = f(x) that does not compile keeps `Engine.sample`):
a curve in `Plane.samples` (400) steps, twice that for a parametric one; an
implicit curve or a family member `Scene3D.levelSet` on 160 cells; a region
a 120 × 120 grid whose cells are each cut to g <= 0 for every inequality,
linearly, and its edges each g = 0 where the others hold, dashed when
strict; a field an arrow of unit direction at each of 17 × 17 points and,
through each seed, both halves of the line by RK4 on the unit field (h a
300th of the box, stopping out of the box or back at the seed).
`Plane.draw` fits the y range to the curves when none is given (2 % to 98 %
of their values, padded), widens the shorter span for equal units, draws a
grid at round steps (`Plane.step`), the axes through O, and the items
clipped to the frame, a region at 0.28, a parametric curve or a field line
with three arrows the way it runs.

### `RegionBounds.js`

The iterated integral of a plot's region of inequalities.  `RegionBounds.plotRegion`
finds the one region curve (`Plane.item`) and `RegionBounds.integral`
returns the bounds for `inner` `"y"` or `"x"`, or the order with fewer
pieces: `{ inner, outer, intervals, count, source }`, the source ending in
`=` so the paper evaluates it.  Each constraint's boundary equation is solved
for the inner variable through `Symbolic.solveRoots` (GiAC's `solve`, every
root checked in the equation); a constraint independent of the inner
variable is solved for the outer edge instead.  Outer critical values are
those edges and every meeting of two boundary root curves (so a quadratic's
two branches meet at the discriminant zero); consecutive values that are the
same or a meeting that changes nothing merge.  Between two critical values
the root values split the inner line and one test point between each pair
finds the feasible bands, whose boundaries are the exact root expressions.
A band reaching infinity or a feasible tail interval refuses the region as
unbounded; a change of bands inside an interval that was not split refuses
rather than returning wrong bounds.  `source` writes one outer integral per
interval, summing its bands inside, with the nested calls in the paper's
`integrate(integrand, lo, hi, var)` order.  The plot context menu's
**Iterated integral** inserts it under the plot through `PaperContext.addMathFrom`.

### `OdeSolve.js`

`dsolve` in closed form.  `OdeSolve.read` takes a source that is one
`dsolve` call; `OdeSolve.solve` reads the equation on its tree, the function
and the variable from its `diff` calls, and puts y and each derivative as
unknowns (`\a`, `\b`, …), the variable as `\x`, a lone or
subscripted letter the paper does not define as one more unknown, a decimal
as its fraction (4.35 would make every answer approximate).  The
coefficients are `diff(L, y⁽ᵏ⁾)` of L = left − right; the equation is linear
when none has y in it.  Linear with constant coefficients: the
characteristic polynomial's roots (GiAC's `csolve`, the roots found
divided out and the rest solved again, a multiplicity from the derivatives
at the root, a complex pair as e^(αx) cos βx and sin βx, a root with a
parameter whose sign is unknown kept as e^(root x)); the right-hand side by
undetermined coefficients when each term is p(x) e^(αx) cos or sin βx (the
trial's coefficients from the residual's derivatives at 0, exact numbers,
by normal equations), by variation of parameters otherwise (Wronskian,
Cramer, an antiderivative per term).  First order linear: e^(−∫p), each
c·ln u of the exponent taken out as u^c (`OdeSolve.exponential`), since
the algebra leaves e^(2 ln x) as it is.  First order not linear, M + N y' = 0,
in this order: Bernoulli for each candidate n (the powers of y written, 2,
−1, 3, 1/2, −2), linear in y¹⁻ⁿ; exact, as written and multiplied by each
denominator of the equation, with μ(x) or μ(y) when (M_y − N_x)/N or
(N_x − M_y)/M depends on one variable; homogeneous, y = u x, separable
(GiAC's own `desolve` was asked first, by `Symbolic.dsolve`).  An exact or
homogeneous answer Φ(x, y) = C is solved for y when it has one root, or one
through the initial value, and stays implicit otherwise.  Initial values
fix the constants by Cramer on the values of the solutions and their
derivatives at x0.  A linear system with constant coefficients (a vector of
equations, B X' = A' X + g) is X' = A X + f with A = −B⁻¹A'; e^(tA) is
Σ x_k(t) A^(k−1) (Leonard), the x_k the scalar solutions of A's
characteristic polynomial with x_k^(j)(0) = δ(j, k − 1); X = e^(tA)(C +
∫e^(−sA) f(s) ds), C from the initial values.  Every explicit answer is put
back into the equation (exactly, or at three points with the constants and
parameters at sample values) and refused when it fails; an implicit one is
checked by Φ_x N − Φ_y M = 0 (an exact residual GiAC's `normal` leaves, as
cos² + sin² − 1, is asked of `simplify` before the numbers decide).

**The algebra is GiAC's** (decision 18): `OdeSolve.q` asks a giac-flow
server for each step, `normal(…)` of it, and `OdeSolve.numeric` for
`evalf(…)` to 15 digits (GiAC's negative zero, `0.-000…`, read as 0).  The
solver writes its queries in the dialect it was written for, and
`OdeSolve.giac` reads them into GiAC's: an unknown `\c` is `oz_c`, `E
where a = 1, b = 2` is `subst(E, [a, b], [1, 2])` in the bracket it stands
in, `[a, b; c, d]` is `[[a, b], [c, d]]`, `element(M, i, j)` is `M[i-1,
j-1]`, `dimension` is `size`, `inverse` is `inv`, `cbrt(u)` is `surd(u, 3)`,
`diff(f, x, n, a)` is `subst(diff(f, x, n), x, a)`, an antiderivative
`integrate(f, undefined, undefined, x)` is `integrate(simplify(f), x)` (as
written, GiAC integrates −sin x / cos x in half angles), and a determinant
is written out by cofactors (GiAC's `det` turns sin and cos into tangents
of half angles).  `OdeSolve.fromGiac` reads the answer back: `oz_c` is
`\c`, a list of one root is that root, `(u)^(1/3)` is `cbrt(u)`.  The
queries write decimals as fractions and e^u as exp(u).  A pass's questions
share one server (`Engine.evaluateDocument` wraps the pass in
`GiacFlow.Begin`/`End`, which keeps `giac-flow-server` open with the
runtime's `Exec.Open`): a process per question cost some 3 ms, a question
to the open server well under one, and `odes.mpaper`'s first pass went from
1.6 s to 0.3 s.  Independent queries still go in one call as a list (`OdeSolve.many`, `OdeSolve.numerics`: a row of
coefficients, a system's matrices, the initial values, the minors and
integrals of variation of parameters), a polynomial's roots are read from
the one list `csolve` gives, and every answer is kept across passes
(`OdeSolve.kept`, bounded): GiAC's answers are repeatable.  `Engine.evaluate` shows a solved equation's exact side
only (`Engine.exactPart`).  `diffeq(family, C)` and `orthogonal(family,
C)` (`OdeSolve.family`) solve the family for C = c(x, y); along a curve c
does not change, so y' = −c_x / c_y, the family's equation (shown with
"diff(y, x) = " before it, the result's `prefix`), and the orthogonal one,
y' = c_y / c_x, is solved as dsolve solves it.  A Bernoulli answer with a
root (y = √(C1 − 2x)) keeps one branch: without an initial value a level
curve Φ = C goes first, and the root is the fallback.

### `Compiled.js`

`Compiled.of(source)` turns an expression of `x`, `y` and `z` into a
JavaScript closure from its `MathAst` tree: numbers, the three variables,
`pi`/`π`/`e`, `+ − · / ^`, the elementary functions and the special ones in
doubles (`Special`'s).  A point costs about 0.07 µs, where evaluating the
text on intervals at every point would cost the plot its redraws.  The
functions mean what they mean to `Numeric` (`log(x)` is natural, `log(x, b)`
has a base, `round` goes half away from zero, radians), and a value whose
real function has no real value is null.  Any other name is the paper's
value of it (`Compiled.paperConstant`: `Engine.paperValue`, Numeric's) and
becomes a constant when it is a plain number, so a paper's `a := 2` works;
a name the paper does not define is a constant of `Units.constants`
(`Compiled.namedConstant`), and a definition Numeric cannot evaluate has no
value here.  A function the paper defines is written out with its arguments
in place of its parameters (`Compiled.functions`, set by each
`Engine.evaluateDocument` pass, a `cases` already as `if`), `if(c, a, b)`
and the comparisons compile (a condition is 1 or 0), so a cases function's
level curves are drawn by the plane and a surface z = f(x, y) by the 3D
plot.  A unit, `!`, a matrix or a function with no compiled form answer
null, and the caller tries `Numeric.plotClosure`.
`testCompiledMatchesNumeric` compares the two on a corpus.

### `Scene3D.js` and `Plot3D.js`

A `plot3d` region is computed by `Scene3D` during the document pass and
drawn by `Plot3D`, which evaluates nothing but a surface's compiled `G`,
plain JavaScript, to cut where surfaces cross.  `Scene3D.build` classifies
each surface: `Scene3D.solveForZ` reads `z = f` as it stands and asks GiAC
for `solve(eq, z)` for the rest, each root checked, which gives the explicit
pieces (`5 - x - y`; two for a sphere), and an equation without `z` is a
cylinder `G(x, y) = 0`.  An equation with
no single explicit piece (two branches, or no root GiAC checks) is implicit
when its `F = lhs − rhs` compiles, and so is one whose domain is
`implicit`.  An expression is evaluated by its closure (`Scene3D.compiled`:
`Compiled.of`, then `Numeric.plotClosure`); one no closure compiles is the
surface's error (`Scene3D.evaluate`, worded by `Engine.unanswered`).  An
explicit piece is a mesh over the square range or a disc
around the z axis; a cylinder's trace (marching squares on `G`) is raised
over the z range in 8 levels (tall quads are enough: `Plot3D` cuts a quad
where another surface crosses it).  An explicit piece is sampled 64 × 64
(32 × 96 on a disc); `Plot3D.rowNormals`
gives each grid point a normal from its neighbours and a quad is shaded by
its corners'.  A sample the expression leaves undefined is `null`, which
`Plot3D` leaves out; one whose two sides approach the same value --
`sin(x)/x` at 0 -- is filled with that limit from a thousandth of a cell
away, so a removable singularity is not a slot in the surface, while a pole
or a jump stays a hole (`Scene3D.filled`).  An implicit surface is meshed by
marching tetrahedra
(`implicitMesh`): the box in cubes, 26 along its longest side
(`Scene3D.implicitCells`), each cube in six tetrahedra around its main
diagonal, one or two triangles where `F` changes sign; a vertex on a grid
edge or diagonal is shared through its key, so the mesh is connected.  Each
vertex is moved onto `F = 0` by one Newton step along the gradient (kept
only inside the box and within a cell) and keeps the unit gradient as its
normal, which `Plot3D` shades by, so the facets do not show.  A second mesh
of 14 cubes (`draftCells`) is drawn while a preview is dragged.

A 3D plot keeps its formulas as pieces (`Document.plot3dValue`): a surface
has a `kind` -- `equation`, `parametric` with `x`, `y`, `z`, `u`, `v` and
`cut`, or `body` with its `conditions` -- and a point, a range or the values
of `c` are arrays of formulas.  `Scene3D.build` reads the pieces;
`Document.plot3dSurfaceText` writes a surface as one line for what shows it
whole (the key's body, `Plot3D.describe`), and `Document.plot3dFormulas`
lists every formula for `Engine.regionNames` and Find.  The readers of a
whole line -- `Scene3D.parametric` (`X = (x(u, v), y(u, v), z(u, v)),
a <= u <= b, c(u) <= v <= d(u)`: a bracketed triple, split at commas outside
every bracket, then each range a chain of `<`, `<=` or `≤` around `u` or
`v`), `Scene3D.parametricCurve`, `Scene3D.conditions` (a chain cut in its
links) and `Scene3D.tuple` -- are the splitter: `Scene3D.surfacePieces` and
`Scene3D.pathPieces` turn a line pasted into the dialog into pieces, and
the scene never reads one.

A parametric surface is `kind: "parametric"`:
its components and the bounds of v compiled with u and v put in the places
of x and y by `Engine.substitute`, and `parametricMesh` a grid of
`Scene3D.paramCells` (48)
steps of u, each row v's steps between its bounds at that u.  The rows take
the explicit path in `Plot3D` (corner normals, outline, coordinate lines
every eighth row and column) except that its quads are clipped to the whole
range box (`clipBox`, Sutherland–Hodgman on six planes), as nothing keeps
it inside.  It has no `G`: it is cut by the others but cuts none.  The
mesh keeps `at(s, t)`, the domain on the unit square (s runs u, t runs v
between its bounds at that u), and `paramIntersection` finds a curve with
a surface given by an equation as `Scene3D.levelSet` of the other's `G`
composed with `at` on a 120 × 120 grid (`paramCurveCells`): marching
squares in the parameter plane, each crossing bisected along its grid edge
on X itself, so a point is on the parametric surface exactly and on the
other to the bisection's precision.  Lifted to space, the pieces a periodic
domain's seam cut are joined end to end (`joinEnds`) and go through `keep`
like every curve.  Two parametric surfaces are an error ("not drawn
yet").

A curve X = g(t) of `paths` (`x`, `y`, `z` in t and `t: [from, to]`, run
downwards when `from` is the larger) is sampled by `userPath` in
`Scene3D.pathSteps` (400) steps of t, compiled with t in the place of x, cut
into the stretches inside the box, closed when it comes back to its start,
and its first point marked with the value of t there; `Plot3D.drawPaths`
draws it with the curve's hidden test, in `Scene3D.pathColor`, arrows the
way t runs and a row in the key.

A body (its `conditions`, read by `Scene3D.bodyConstraints` each as
lhs − rhs <= 0) is `kind: "body"`:
`bodySurface` builds each inequality's surface lhs = rhs with
`equationSurface`, the same path as an equation's (one that misses the
range adds nothing), and gives its meshes `keep`, the other inequalities'
compiled g, and `G`, its own; `crossValues` stores `inside`, their values at
the mesh's points.  `Plot3D` trims a polygon to g <= 0 for each (`keepSide`,
the crossing cut keeping one side; a quad whose corners are all inside is
kept whole, one with all outside on one of them dropped), keeps only the
outline edges whose midpoint is inside (`keepOutline`), and shades a piece
seen from the inside, the side its outward ∇g points away from
(`outwardSign`), as the side seen from below.  The edges are each pair of
pieces' intersection curve (`equationIntersection`, its curves and errors
kept apart) where the other inequalities hold, drawn dark with the curve's
hidden test (`drawEdges`).  Its normals (`bodyNormals`) are four per
piece, ∇g, at points at least a quarter of the piece's largest distance
from the other inequalities (−g/|∇g|), the most inside first, then the
farthest apart: an arrow at a corner belongs to no face.

A surface whose entry has `normal` (`"n"` or `"-n"`) gets `normals` from
`normalArrows`: nine points per mesh (a grid's rows and columns at a sixth,
a half and five sixths; an implicit mesh's vertices by farthest-point
sampling from the highest) inside the box, each with its unit normal, the
gradient of the compiled `G` (∇ of left side − right side) for an equation
and the grid's own cross product for a parametric surface, whose t runs v
the same way at every u, so it is X_u × X_v; turned for `-n`.  `Plot3D`
draws them as arrows a tenth of the box long, faint where an opaque surface
covers the foot, with a row in the key.

Each piece is also `G(x, y, z) = 0`: `z − f` for an explicit piece, `G(x, y)`
for a cylinder, `F` for an implicit surface (`Scene3D.pieces`).  When both
compile, the intersection is the zero of one on a mesh of the other
(`meshCurve`), the mesh being an explicit piece's when there is one, a
cylinder's next and an implicit surface's last: an explicit piece over a
90 × 90 xy grid, a cylinder's trace raised over 60 z levels, or the implicit
surface again with 64 cubes (`curveCells`), as triangles
with shared vertices; a segment per triangle the other `G` changes sign on,
joined through the mesh edges; every point moved onto both surfaces by
Newton's minimal-norm step for `[G_a, G_b]` with numerical gradients (it stays
put where the normals are parallel, at a point where the surfaces touch); and
`keep` drops points off either surface or out of the range and splits a
chain at a step far longer than the typical one; a chain that comes back to
its start (across a cylinder's seam, where the first column is repeated) is
closed.  Two cylinders meet in
vertical lines this way.  A piece with no compiled `G` keeps the earlier
path (`Scene3D.contour`): marching squares for `f − g = 0` or `G = 0` on the
same grid, regula
falsi on each cut edge in three batched steps, and each point lifted with
`z = f`.  A closed curve is turned to the requested orientation by its shoelace area and
starts at its rightmost point (when its xy area is under a tenth of its
vector area, by Newell's sums, it is seen from +x or +y, whichever sees it
best: its area in (y, z) or (z, x), and it starts where y or z is largest;
`curve.seenFrom` keeps which, for the key and `describe`); an open one runs from the smaller x, or from
`curve.from` to `curve.to`, whose stretch is kept as `arc`.  `notable` adds
the start, the end, and for a planar closed curve (`Scene3D.planar`: every
point within a thousandth of its size of the plane through its centroid
with Newell's normal) the arc-length centre and a circle's radius (every
point at the same distance from the centre: a curve on a sphere is that
too, and no circle), a constant height or the highest and lowest points;
`surfaceExtrema` the interior extrema of each mesh, and `cut` the panel's
sections with `y = 0`, simplified by GiAC (`Scene3D.cutText`; `|x|` written
back as `abs(x)`, which `MathLayout` reads); an implicit surface's section is
its
level set `F(x, 0, z) = 0` (`Scene3D.levelSet`, marching squares on a
compiled function with each crossing bisected).  The
scene is computed state (`Engine.cacheFields("plot3d")` is `scene` and
`error`); `Document.regionKey` does not see the `view`, so turning the
figure reuses it.

`levelCurves` serves each `levels` panel (`scene.levelSets`, one per panel): an explicit surface in one piece (else an
error), its values on a 61 × 61 grid for the panel's colours and for the
automatic values (`niceLevels`: the largest step of 1, 2, 2.5 or 5 times a
power of ten that gives five values strictly inside the function's range
clipped to z), and each level as `Scene3D.levelSet` of `f − c`
(`Scene3D.contour` when `f` does not compile), cut at a disc domain's edge
and lifted to `z = c`.  The gradient is a central difference.
`tangentPlane` serves each of `tangents`: for an explicit `z = f(x, y)` it evaluates
`f` and its gradient at `x, y`, for an implicit surface or cylinder its
gradient at `x, y, z` (refusing a point off the surface), and for a
parametric `X = F(u, v)` the point and its derivatives `X_u`, `X_v` at
`u, v` (requiring the point inside its domain and `X_u × X_v` nonzero); the
normal is normalized and a large square in the plane, marked `param: true`
so the drawer clips it to the box, is added as a translucent `tangent`
surface with its point `P` marked.  `Plot3D` draws it in the depth order like any other
surface and the key names the surface it touches; `tangent.normal: true`
also draws the normal line through `P`, with an arrow at its positive end.
`criticalPoints` seeds Newton on ∇f (numerical Hessian) from each cell of a
48 × 48 grid where both partial derivatives change sign, takes a root at a
nearby half-integer point when that point's gradient is as small (the exact
one, usually), and classifies it by the Hessian's determinant and `fxx`;
those points replace `surfaceExtrema`'s vertex for that surface.

`Plot3D` projects orthographically with equal units on the three axes, in
gnuplot's `rx, rz` convention, unless the z range is lopsided
(`Plot3D.zScale`: over twice the wider of x and y, or under a quarter):
then z is drawn `zs` times its length, a whole ratio written beside the z
axis, with its own tick step.  The projection scales z in `model`; a normal
of the scene faces the viewer by n · (vx, vy, vz / zs), which is `this.v`,
while `this.vp` is the projection's own.  `chooseView` keeps the book's view (64°,
118°: x towards the reader) unless an explicit surface or the curve's plane
is seen edge on, and then takes the nearest turn about z that sees them all.
The dialogs' view can also be a caballera: `Plot3D.basisOf` reads
`{ projection: "cavalier", face, angle, reduction }`, and `Plot3D.faces`
names the six true faces (front/back on x–z, right/left on y–z, top/bottom
on x–y): the face's two axes are the screen's right and up, the third is the
oblique depth at `angle` and `reduction`, and `near` says which side of it
is towards the viewer.  The dialog offers the three positive faces, whose
projection axis is at 135° from the plane's axes (the angle is 45°); the
other three are read from older papers.  A free view can start from one of the eight octants
(`Document.plot3dFromOctant`: the cube's 35.264° elevation and the four
turns) and then be turned; an older `depth` is read as the back or front
face.
The figure is laid out in `Plot3D.Design` units and scaled to the region.
The key is an obstacle for the labels (without a side panel it lies in
the figure's area).  Drawing order: the coordinate planes through O (faint), the surfaces as
quadrilaterals clipped to the z range (Sutherland–Hodgman) and cut where
another surface crosses them (`crossCut`: every surface whose `F = lhs −
rhs` compiles keeps it as `G`, `Scene3D.crossValues` stores each mesh's
points' values of the other surfaces' `G` in the cached scene, and a
polygon whose vertices give one both signs is split along its linear zero, each piece then on one side of every
other surface; the painter's order is by a polygon's centre, and a quad
sorted whole across a crossing poked through the other surface in teeth
along the curve), shaded by their
angle to a light beside the viewer (`Plot3D.lit`: the normal turned
towards the viewer, Lambert's cosine, none on a side turned from the
light) and filled translucent from the farthest
to the nearest, opaque (`Plot3D.opaque`, each polygon pushed out 1.2
design pixels, about 0.6 pt, so neighbours overlap by more than a screen
pixel: a PDF viewer antialiases every edge alone and left a hair of paper
along each seam) unless the surface's entry has `translucent`, which
asks for 0.34 (`Plot3D.translucent`, `Plot3D.lookOf`; its quads keep
`translucent`, are not pushed out, and the hidden tests of the reference
lines, outlines and points pass through them) (an explicit surface's quads on every eighth row and column
stroke that edge right after their fill, faintly, as mesh lines, except on
the side seen from below), the side seen from below darker on an opaque
surface (shade × 0.7) or fainter on a translucent one (0.15 against 0.34: an
explicit mesh's normals point up, an implicit one's along the gradient; a
cylinder's way is its trace's, so it is not told apart), then each
surface's outline (the mesh edges between quads, or triangles, that face
opposite ways, in a dark shade of its colour; on an explicit mesh also its
suggestive contours, after DeCarlo et al.: on the side facing the viewer,
where n·v is below 0.45 and has a minimum along the view's direction on
the surface, turning back up by at least `Plot3D.suggestCurve`, fading
with n·v, so an outline that ends in a cusp goes on and flattens), then the projection, drops, radius, axes with their numbers,
the level curves (the surface they belong to filled by height in 97 bands
of their ramp at 0.45, 0.2 from below, so each ring lies on its own colour;
each curve in that violet-to-yellow ramp, darkened, solid where seen and
dashed where hidden, as the curve, and their shadow on the base plane) with
the gradient's arrow, and the curve with its orientation arrows over
everything, then the key.  Under opaque surfaces the reference lines -- the
curve's projection, the drops, the radius, the height, the level curves'
shadows -- go through the same hidden test as the curve (`refLine`): a
covered stretch is only a faint trace, not a line painted on the surface in
front of it.  So does each outline edge, at its midpoint (a covered one at
0.15, a covered suggestive contour not at all: drawn whole, the back of a
sphere showed through the plane in front of it), and each labelled point:
a covered one is an open circle (`ring`), and the key gets a row for it.  The `levels` panel paints the xy plane by `f`
in the same ramp, lightened (a disc's staircase edge covered by a white
ring), writes each level's value on its longest piece where it covers no
other value, and places the critical points and the gradient as labels.
The curve is solid where it is seen and dashed, thinner and lighter, where a
drawn surface is in front of it; every polyline is simplified in screen
space before it is stroked (`Plot3D.simplify`, Douglas–Peucker at
`Plot3D.curveTolerance`, half a design pixel), so a straight stretch costs
two points and a bend keeps the points that make it.  A draw projects each
scene point once (`Plot3D.at` keeps the result by the point's identity, and a
grid point is a corner of four quads).  `drawSurfaces` keeps every projected quad
with its vertices' depths in 24-pixel screen cells (`Plot3D.cover`), and a
curve point is hidden when one of its cell's fan triangles holds its pixel
and is nearer the viewer by more than the mesh's own error (1.5 % of the
range plus a quarter of the quad's depth spread, as the curve lies on two of
the surfaces and an edge-on quad is far from flat in depth).  Testing the
drawn mesh, not the equations, keeps a surface clipped by the z range from
hiding anything, and works for any surface the mesh draws; a lone
point that disagrees with both neighbours takes theirs.  Labels are placed
last: every tick number, axis letter, sampled line and curve point is an
obstacle, and each label takes, of eight directions at five distances, the
box that covers least, measured with `Painter.TextWidth` (Pango markup turns
`V_{cone}` into a subscript); one pushed away gets a leader line.  The key's
equations are `MathLayout` boxes.  The panel draws the projection or the cut
to scale, with its own labels and key.

The sheet redraws on every click, so `Pdf.draw` paints a 3D plot through
`Plot3D.drawSheet` while `Pdf.sheetPixels` is set (by `PageCanvas_Draw`, to
the zoom times the screen scale): a bitmap of the figure at that resolution,
kept on the region until the scene, the view or the size changes.  The PDF
and the printer leave `sheetPixels` at 0 and get vectors.  The settings
dialog draws a draft (every other row of the meshes, no label layout) while
its preview is being dragged.  `Plot3D.describe` is the figure in words for
the LaTeX and MathML exports and the outline.

The rest of the sheet is also drawn again on every repaint (a zoom step, the
window growing, a click), and nothing a repaint draws is computed again
until the next pass.  `Engine.remember` keeps a plot's samples
(`Engine.sample`), a plane's geometry (an implicit curve, a region, a field:
thousands of compiled values each) and a matrix or data summary, keyed by
what they read; `evaluateDocument` forgets it all, since the paper's values
and `Compiled.functions` are the pass's.  `Pdf.mathLayout` keeps the sheet's
formula boxes by source, style and `sheetPixels` (a face measures a pixel or
two apart at another zoom); the PDF and the printer lay out afresh.  A zoom
step sets `Pdf.sheetQuick` until the steps stop for 250 ms: a 3D plot
stretches its last bitmap and a formula keeps its last box, then the sheet
is drawn sharp at the new zoom.  Nothing of this is saved.

Every sheet is drawn as a white page, but only the pages the view shows,
and one view's height above and below, carry their regions
(`PaperForm.sheetShown`).  `Scroll_Scroll` repaints when a page comes within
that reach and was left blank, so opening a long paper computes the plots of
its first pages only, and each later one the first time it is scrolled near.

A plane plot (an implicit curve, a region, a field) can take a second or
two to trace, so the sheet does not trace it on the window's thread.
`Plane.draw` is `Plane.layout`, plain data with no painter, then the
painting; while the sheet draws, `Plane.defer` is `PaperForm.planeDefer`,
which starts a `PlaneTask` with `Plane.request` (the plot, the paper's
functions as source, and the window's `Compiled.paperConstant` value for
every name they write) and the sheet shows the plot as the last pass drew
it, or a frame saying *Calculating…*, until the answer is kept with
`Engine.keep` and the sheet is drawn again.  The worker has no pass of its
own: it samples a graph as the window would (`Engine.sampleNow`), and
`Plane.work` answers `{ window: true }` only for a name the request did not
resolve, and the window traces that plot itself, so a worker's layout is
the window's or none.  An answer for an
earlier pass (`Engine.pass`) is dropped and its task stopped.  The PDF, the
printer and the region list leave `Plane.defer` null and trace in place.

### `Pdf.js`

A deliberately simple vertical flow: heading, title, then regions in order,
with a page break when the next region does not fit.  Math source is drawn with
`MathLayout`; its result is drawn from its tree (`Pdf.shownResult`) or as
text, solve blocks show
their equations and answer, ODEs show their curves, a table uses
`Tabular.draw`, and an image uses `Raster.draw`.  `Document.splitFlowText` splits a flow text region that is
taller than a page before `pageMap`, so every line prints.  The same module
writes from the window and from a `main` project.

`Pdf.mathInk` is where a math region's ink goes: the source box, the height of
its line, and the result with the box it is set in -- after the `=` on the same
line, or under the source when the line has no `=` and the answer is an error.
`Pdf.kinds` draws from it, and `Pdf.mathInkSize` gives the rectangle it covers.
The painter measures a face character by character and `MathLayout` alone
estimates it, so the draw records its own rectangle on the region
(`region.inkBox`, page points, never saved) and `PaperForm.regionContent`
reads that, falling back to `Pdf.mathInkSize` before the first paint; the
selection box, the hit area (with a few points of reach) and the editor's
green ring are the ink that is drawn -- the source and its result -- never the
stored width or the page's.

`Pdf.exportOptions` is what `Drawing.SavePdf` writes beside the pages: the
title/author/subject/keywords metadata, an outline item for the title and every
`heading` text region, a named destination for each of those and for every
tagged region, and one link rectangle per `[label](target)` in a text region.
`Pdf.anchorName` gives a heading or a tag its PDF destination name; `#name`
links to it and `#page:3` to a page.  `Document.paperLink` parses a link to
another paper -- a relative `.mpaper` path with an optional `#page:N` or
`#tag` fragment -- and `PaperForm.followPaperLink` opens it relative to the
current paper's folder (a shipped example read-only), landing on the page or
anchor after the target lays out.  The Link dialog lists the tags and the
sibling `.mpaper` files (`PaperFormat.openLinkDialog` -> `LinkForm.edit`) and
lints the paper path; `PaperForm.followLink` follows the same links on a
Ctrl+click -- `Desktop.OpenUri` for a web or mail address, the region for a
tag, another paper for a paper link -- with a link pointer and the target in
the status bar while the pointer is over one, while the text editor opens the
link dialog on Ctrl+K.  `Document.linkProblems` parses each text region's
links (or its `TextFlow` slice) and returns broken internal/paper links as
warnings; `PaperForm.paperLinkOptions` resolves sibling `.mpaper` files and
caches their parsed documents by modification time and size for fragment
checks, `PaperForm.regionWarning` joins those warnings with the region's
others in View > Problems and the status count, and `--check` prints them as
`Warning:` lines while only region errors fail the check.  A PDF carries
only web, mail, internal bookmark and page annotations; a link to another
paper stays styled text.  A table of
contents is refreshed before the page count and the options, so its links
and page numbers are current.  The runtime applies the options to cairo's PDF
surface and tags each page.  `PaperMenus.buildExamples` puts
`examples/getting-started.mpaper` first in **File > Examples** and
`PaperForm.BtnWelcomeExample_Click` opens it as the welcome door's tutorial,
falling back to `Document.example()` when the examples folder is absent.

## Application layer

`PaperForm` owns the document, the `Engine`, the views, the current path, the
dirty flag and one `UndoStack` for region/document actions.

`MathRegion` is both the linear source editor and the 2D canvas.  It loads the
source, parses it, and opens 2D when it can.  `MathCanvas` draws via
`MathLayout`; keyboard/mouse handlers maintain the cursor, selection, caret,
clipboard, drag, matrix/signature tools and the local 2D history.  `Text`
switches back to the linear `TextBox`; `Escape` does the same from the canvas.
Every edit writes the linear source back and calls the form's debounced
recalculate.

The 2D editor follows the guide's editing model.  **Space** grows the editing
lines one expression at a time, including an outer call or wrapper such as
`sqrt(…)`, `(…)` or `|…|` whose leaves alone would only name its argument
(`MathEditUI.expandSelection` holds that selected node and frames it on the
canvas); it remembers where the cycle began, and one press past the whole
formula puts them back there, and on a lone variable or number it turns the
region into text (`PaperForm.mathToText`, one undo step); the Space stays as
the sentence's first space and the caret goes after it.
**Insert** swaps the caret to the other side of a leaf.  A minus on the left
of the leaf is a unary negation and on the right a subtraction.  `/` splits
the leaf at the caret and moves what follows into the denominator.
Backspace just after an operator puts the cursor on the sign, so typing
replaces it and a second Backspace deletes it.  `'` wraps the selection in
parentheses, `\` in a square root, and Backspace/Delete at a group's edge
removes the pair.  `:` still defines, `=` evaluates and `(` after a name
starts a call.

`SolveRegion` owns equations, variables, guess, bounds, weights and the result
label.  `OdeRegion` owns the right-hand side(s), x0/y0/x1/steps/tolerance/event,
the result, the recorded-event lines and a curve canvas.  `TextRegion` and `PlotRegion` remain small.
`TableRegion` is the table edited on the sheet, as `TextRegion` is prose: a
canvas the region's size at the sheet's scale that draws with `Tabular.draw`
and adds the selection, the current cell and the caret of the cell being
written; `TableEdit` (in `lib/mathpaper`) is the editing -- the current cell
and its anchor, the draft and its caret, rows, columns, looks, a
spreadsheet's clipboard and an undo step per change -- writing into the
region itself.  A secondary click opens `PaperContext.openTableMenu`, whose
`MnuTbl…` items call the view's commands; on a table that is only
selected the sheet's menu holds them in **Rows and columns** and **Cells**
(`PaperContext.tableItems`), and `PaperContext.tableView` opens the table
at the cell clicked first (`SheetGeometry.tableCellAt`); the format bar
goes through `PaperFormat.tableBar`, every cell when the table is not
being edited.  `SheetGeometry.fitTable` keeps a table's region as wide as
the table is drawn, so a move is not held back by room it does not use; a
side handle scales every column (`SheetInput`), and a drag on a column's
edge in the editor sets that column (`TableRegion.edgeAt`).
`ImageRegion` is the same kind of hidden view for `Raster`; `ImageForm` edits
the crop, display rectangle and alternative text, and **Insert > Image…**
stores the file as base64 and opens it.  The image context menu's **Crop…**, **Region > Crop image…** or the `C`
key sets `PaperForm.sheetCrop`; `PageCanvas` draws the box with eight handles and
`PageCanvas_MouseMove` resizes or moves it.  **Enter** maps it into the current
source crop and makes the box the region's rectangle, so the picture keeps
its place and scale and only the box remains.  Esc cancels.
`TableForm` edits what belongs to the whole table: its name (refused when
it is no name of the paper), the header row, borders, alignment and style.  `RegionFormatForm` edits the selected region's (or regions') `frame`
and reusable frame style with a live preview: a checkbox, width and colour for
each side, an optional background fill, padding, presets and a frame style
list with **Save style** / **Delete**.  `PaperContext.openRegionFrameDialog`
snapshots the target frames and previews every change on the sheet; Cancel
restores them, while OK applies the frame to every selected region in one undo
step.  Text style and alignment are independent controls and the dialog never
changes them.  `PaperFormat` applies `Document.regionStyleSpec` from the format
bar or context menu and carries **Copy region format** / **Paste region
format** (frame only) in `form.formatClipboard`.
The format bar reads left to right as region controls first (text style and
alignment), then selection controls (bold through link), then the formula's
result format and precision, then the frame style and alignment buttons;
`PaperPalette.updatePalette` enables each group from the selected/edited
region; the frame combo offers **No frame** (clears a frame through
`PaperFormat.clearRegionFrame`), `(custom)` only when a manual frame matches
no saved style, and the frame styles.

The sheet's furniture is the document's: `page` (size, orientation, width,
height), `margins` (four), `header` and `footer` (enabled, text, alignment,
with `{title}`, `{page}` and `{pages}`), `grid` (show and size in millimetres)
and `marginGuides` (a boolean).  `Pdf.drawChrome` draws the first four for
both the window and the PDF; `marginGuides` is the sheet's alone
(`PaperForm.drawMarginGuides`, a dashed frame), so the PDF and the printer,
which go through `drawChrome`, never show it.  The page and margins are kept
to a hundredth of a point (`Document.roundPoints`; the ISO sizes are their
millimetres, A4 595.28 × 841.89); the
title is an ordinary text region whose style is `title`, not a widget and not
a separate document style.  The document also keeps `author`, `subject` and
`keywords` for the PDF; the properties dialog edits them beside the page and
margins, in millimetres (`Document.pointsFromMillimeters`), while the document and every
region coordinate stay in PDF points; the grid is in millimetres and is drawn
only between the margins.  Every face drawn on the page is an absolute size
in page units (`Document.pageFont`: `"Cantarell 11"` is `"Cantarell 11px"`,
11 points in the PDF) rather than points at the desktop's resolution, which
drew an 11 pt style at 14.7 pt and grew with the desktop's text scale.  The
2D math, plots and data charts keep their numbers in canvas units
(`Document.CanvasUnits`, 4/3 per point, with absolute faces from
`Document.canvasFont`), and `Pdf.drawMath`/`Pdf.drawCanvas` draw them scaled
by 3/4; `Pdf.mathHeight` and `Pdf.mathBox` answer their size in points.  The
sheet shows a point as 4/3 pixel at 100 % (`PaperForm.sheetZoom`), so a canvas
on the sheet is at its own scale and the in-place math editor matches it.
`Document.pageText` substitutes `{page}` and `{pages}` in a header, footer,
watermark or repeated text: physical by default, or counting from
`pageNumberStart` on the page `pageNumberFrom` (`pageNumberFromOf`/
`pageNumberStartOf`, `pageNumberText`/`pageNumberCountText`), with earlier
pages unnumbered (`showsPageNumberOn` false).  `hasPageNumberPlaceholder`
recognises those two placeholders; before `pageNumberFrom`, `Pdf.drawChrome`
skips page-number-bearing header, footer and watermark text (and the header
rule when its header is skipped) while `{title}`-only text stays, and
`Pdf.repeatedRegion` returns null for repeated text that uses them.
`headerFromPage` and
`footerFromPage` (`headerFromPageOf`/`footerFromPageOf`, each 1–9999,
default 1) are independent: `showsHeaderOn` and `showsFooterOn` decide
whether `Pdf.drawChrome` draws that element on a page, with the header's rule
following the header.  Pages before each start omit only that element; a
cover and a blank page can precede an index with a footer, while the header
waits for the content.  Repeated regions and the watermark stay on every
page unless hidden by numbering.  **File > Document properties…** edits both
starts and the numbering start/first number in `DocumentForm`;
`testHeaderFooterPages` pins the separate starts and physical numbering and
`testPageNumberStart` pins `pageNumberFrom`/`pageNumberStart`.
The header's text and rule are in the top margin (18 and 4 points above
it); the title region and every other object start at `margins.top`
(`Document.contentTop` is that line, with no hidden offset).  `Document.placeTitle`
moves the objects below a title that would cover them, and a title saved at
the old default (y 10, at the left margin) is placed again when the paper
opens.
`Document.margin` is an
accessor over the four margins, and old documents that only have `margin` are
read into all four.  `Document.fitToPage` keeps a region on the sheet when the
page or a margin changes.

`textStyles` is a table of named fonts: `body`, `heading` and `title` are the
defaults, and any other name is a style the person made.  A style may name a
`base`; the fields it does not set are taken from that base, so a made style
derives from another.  A text region stores only the style name;
`Document.textStylesResolved` turns the raw table into concrete fonts for the
editor, the PDF and both dialogs.  The sidebar and the sheet's context menu
list every name, and `Text > Text styles…` edits the defaults, creates
styles and reassigns regions when a style is deleted.

The app's undo has two layers:

- the sheet's `UndoStack` records whole-document snapshots for region
  add/remove/duplicate/paste, move and resize, the dialogs (document
  properties, text styles, equation format, a region's settings), text typed
  in place, a paragraph's style and alignment, the result format reset and
  the precision, plus one index-based entry per 2D formula edit.  A step's
  "before" is `PaperForm.committed`, the document as the last step left it,
  never a fresh snapshot: a change that recorded no step of its own (a
  sidebar field, the linear source) is folded into the next step by
  `flushEdits`, which also runs before Undo and Redo, so a later restore
  cannot drop it.  A recalculation that only changes derived heights moves
  `committed` along and records nothing.  A step never holds a region object:
  a restore replaces them all;
- a math region keeps its own source history and header arrows for the local
  2D edits.  A 2D edit records both.

`Ctrl+Z` and `Ctrl+Shift+Z` go to the sheet in the canvas; the local arrows use
the region history.  A clipboard payload is versioned JSON:

```json
{ "format": "bintana-mathpaper-region/1", "region": { ... } }
{ "format": "bintana-mathpaper-page/1", "regions": [ ... ] }
```

The `⎘` button in a region header copies that region through the system
clipboard; the toolbar `Paste` reads either a region or a page.
`PaperRegions.pasteTarget` takes the last sheet click kept in
`SheetSession` — the insertion crosshair from a left click on a blank spot,
or `session.pointer` recorded by `SheetInput.PageCanvas_MouseDown` for a
right click that opened the menu.  `PaperRegions.placePasted` places the
pasted region(s) there, preserving their relative offsets and keeping each
inside its page; with no click, `pasteTextPayload` keeps the small
`Document.nudgeGeometry` offset and the page-shift fallback.  The **Pick**
checkbox is runtime selection only (never saved); while any region is picked
the toolbar button becomes **Copy picked** and writes just those regions,
otherwise **Copy all** writes the page.

### `po/es.po`

The Spanish catalogue is read by the runtime from the project's `po/`
directory and chosen from the desktop's language (`g_get_language_names`, so
`es_AR` finds `es.po`).  It covers the prose declared in every `.form` file
— the main window, region editors, all settings dialogs and the shortcut
sheet — plus every code-built title, label, hint, context menu and dynamic
status line, wrapped in `Locale.Text` or `Locale.Plural` (3,126 entries and 32 plurals).  The
function catalog's categories/descriptions, the palette's group names and
tips, `UnitCatalog`'s unit names/quantities (base, prefixed and compound),
data/plot/matrix summary labels, Engine/Numeric/Units templates, parser and
LaTeX messages, ODE/DAE diagnostics, solve-block summaries, symbolic refusals
and the matrix, region, document and special-function errors are translated
too.  The worked operations' own refusal sentences remain English for now.
The tests set `LANGUAGE=C` so their English assertions stay stable; the
`language` UI phase switches `Locale.Current` to `es` and checks `Locale.Text`,
dynamic messages, plurals, parser/LaTeX/solve/ODE/symbolic/numeric diagnostics,
form and catalogue entries.

## Rendering and evaluation details

- The source is linear; the 2D tree is a view.  A source that `MathAst` cannot
  read but `MathLatex` can is viewed as LaTeX; if neither reads it, the region
  draws it as text.
- The 2D editor handles arithmetic, fractions, powers, roots, calls,
  parentheses, matrices, assignment names and function signatures.  It does
  not make the linear source optional.
- Solve blocks are numeric.  The linear extractor understands numbers,
  variables, `+ - * /` and `^` with literal 0/1; definitions that resolve to
  finite scalars are constants.  Nonlinear equations fall back to Newton.
  Overdetermined systems use normal equations; weights are non-negative and
  one per equation.  A one-equation/one-variable block or a square system
  without guess, bounds or weights may use GiAC's exact solve for units.
- An order-N region (`order: N`, 1–6 in the UI) reduces each variable to
  `[y_i, y_i', ..., y_i^(N-1)]`; `dy0` is the comma-separated list of the lower
  derivatives, grouped by derivative level (all first derivatives, then all
  second, ...).  The expressions and events replace `y_i'`, `y_i''`, ... with
  the reduced states.  The result and legend use `y1`, `y1'`, ... .
- A DAE region (`dae: true`) has full index-1 equations in `y1..yn` and
  `y1'..yn'`; `daeStep` solves backward Euler `F(x+h, y_next, (y_next-y)/h)=0`
  by Newton with a numerical Jacobian and a line search.  It is fixed-step,
  requires consistent initial values, and refuses units, events and a
  tolerance.
- ODEs are explicit first-order and numeric.  Systems use `y1..yn` and one
  initial value per equation.  `steps` is clamped to 2..10000 and doubles as
  the plotted sample count.  An empty `tolerance` keeps fixed
  RK4; a positive value switches to adaptive Dormand-Prince 5(4), which
  resamples its accepted points uniformly for the plot and caps attempts at
  10000.
- A `stiff` region without a tolerance uses implicit Euler: each step solves
  `y_next = y + h f(x+h, y_next)` by Newton with a numerical Jacobian and
  `Engine.solveGaussian`.  With a tolerance it uses adaptive implicit
  trapezoidal step doubling.  `steps` is the fixed count, or the plotted sample
  count in adaptive mode.  Events use the same implicit step for their
  bisection, and the plot and PDF title say `[stiff]`.
- ODE units: `x0`/`x1` are parsed as quantities and must share a unit; the
  first unit is kept, so an implicit right-hand side is read per that unit.
  Each `y0` may carry its own unit.  A slope is accepted when it is in the
  state's unit (implicit per x) or in state/x; compatible units are converted
  by their exact factors (`Engine.odeConvert`).  Time states are kept in
  seconds.  A unitless slope for a unitful state,
  a unitful slope for a unitless state, or an incompatible unit is an error.
  The state units become the plot legend and the result text.
- The ODE `event` field is one expression per line (or semicolon), each over
  `x` and the state names.  The prefix may hold `up`/`rising`, `down`/`falling`,
  `stop` (the default) or `record`, in any order.  Every event is checked at
  the ends of each accepted step; a sign change is bisected on the step's own
  integration path.  Record events append a runtime line (name, x and state),
  add a marker for the curve, and integration continues; the earliest stop
  event ends the run.  The answer
  names the stop event (`event 2 down`) and the curve and PDF end at it.  A
  zero exactly at a checked point ends the run there.  `region.records` and `region.markers` are never serialised; the region shows
  the lines, the plot/PDF draw the markers and the PDF adds room for the lines.
- The PDF is a document, not a screenshot.  Math source and results use the
  same layout code as the screen; a page break is computed from region height.

## Known limits

- Units in solve blocks come from GiAC's exact solve (one equation or a
  square system without guess, bounds or weights) or from the unit-aware
  least-squares path.
- ODE units follow the implicit-per-x convention; time states display in
  seconds.  Fixed stiff steps are implicit Euler; with a tolerance they are
  adaptive implicit trapezoidal.  An extremely tight tolerance on a very
  stiff equation can exhaust the adaptive attempts.
- An event is either `stop` or `record`; there are no arbitrary actions or
  state output beyond a record's name, x and state.  A tangent zero that does
  not change sign is not detected, and only the first crossing within a step
  is used.
- Nonlinear solving is local and deterministic.  `guess` chooses one seed;
  `bounds` filter, they do not constrain the Newton step.
- Expressions are evaluated in document order after definitions; only
  definitions form a dependency graph.
- The 2D editor has no multi-region selection or drag-and-drop of a subtree
  outside the current canvas, and the local undo cursor history is coarse.
- The default layout metrics assume STIX; another font changes the picture.
- Without the `giacflow` library the calculus, `→`, a formula in free names
  and the symbolic solves have no answer; what `Numeric` reads is answered
  as with it.

## Tests

`tests/` is a `main` project.  `tests/run.sh` checks the app and tests project,
then runs `tests/tests/MathPaperTest.js`.  The suite covers the document,
definitions, dependency order, solver paths, ODEs, the AST/LaTeX/layout/edit
contracts, plots and a real PDF.  Tests that need a drawing use
`Drawing.Save`; they do not need a window.
