# Math Papper

A vertical slice of a Mathcad-like **calculation paper** for
[Bintana](https://github.com/getbintana/bintana): a document of text, live
math with units, and plots, evaluated top to bottom.

This is not Mathcad yet.  It is a calculation document with a working engine,
a plot, a PDF, and a first 2D cursor editor.  The editor is a vertical slice --
arithmetic, fractions, powers and roots -- and the linear source remains
available for everything else.

## What works

- **Text regions** and **math regions** in one vertical paper.
- `name := expression` defines a value; definitions are ordered by their
  dependencies, so a value can be written below the expression that uses it.
- A trailing `=` shows the value, the way Mathcad writes an evaluation.
- **Function definitions**: `f(x) := x^2`, then `f(3)`.
- **Units and conversions** through [Qalculate](../bintana-qalculate): `2 kg`,
  `3 m/s^2`, `1 m + 1 ft`, and a result such as `6 N`.
- **Numeric solve blocks**: equations one per line and comma-separated
  variables.  Linear systems use Gaussian elimination; nonlinear ones use a
  small Newton fallback with a few deterministic starts and report every
  distinct root (`x = 2; x = -2`); an optional **guess** selects one root.
  Optional **bounds** such as `x: -5..5, y: 0..3` constrain the nonlinear
  search; a linear exact solution outside them is an error, since there is no
  second solution to choose.  Scalar definitions such as `a := 2` can appear
  in the coefficients; units and non-numeric equations are refused, not
  guessed.  More equations than variables use least squares: normal equations
  for a linear system, Gauss-Newton for a nonlinear one.  Optional
  **weights** (one per equation) weight either normal-equation system.
- **A 2D typesetter**: stacked fractions, raised powers, roots, functions and
  parentheses, plus integrals, sums, products, derivatives, limits and
  matrices.  Variables are set in italic math type, and the box tree carries
  **slots** -- the editable places.
- **A first 2D cursor editor**: click a term, type a number or a name, and
  use `/`, `^`, `+`, `-`, `*`; the header has `a/b`, `x²`, `√`, `∫`, `∑` and
  matrix templates, plus its own undo/redo.  The linear source stays in sync,
  and **Text** switches back to it.
- **LaTeX input** for the subset Qalculate 5.12 exports (`\frac`, `\sqrt`,
  `\int`, `\sum`, `\begin{bmatrix}`, ...); anything outside it is drawn as
  text.  The preview draws LaTeX with any libqalculate; evaluating it needs
  5.12.  On 5.12+ the **result** is drawn from that LaTeX too; on an older
  libqalculate it stays text.
- **Plot regions**: an expression of `x`, a range, a curve, axes and labels.
- **ODE regions**: one equation `y' = f(x,y)`, or a system with one
  equation per line (`y1' = ..., y2' = ...`) and comma-separated initial
  values.  `x0`, `x1` and a step count drive fourth-order Runge-Kutta; each
  equation's solution curve is drawn in the region and the PDF.
- **Duplicate a region** with the ⧉ button; math, text, plot and solve
  regions keep their content and the copy is one undo entry.
- **Copy/paste a region** with the ⎘ header button and the toolbar **Paste**;
  **Copy all** copies every region and Paste appends them together.  The
  clipboard carries versioned JSON payloads, so regions move between
  documents.
- **Save/open** a `.mpaper` document (JSON, no hidden state, diffable).
- **PDF export**: the paper as a document, with text, the 2D math, solve
  blocks, ODE answers and curves and the same plot.
- Undo/redo of region changes and 2D formula edits; the editors keep their own
  text or local 2D undo too.
- Recalculation after a pause while typing, and `F9`/Calculate now.

## Requirements and run

The app needs the **qalculate** library (GPL, from
[`bintana-qalculate`](../bintana-qalculate)).  Build/install that library, or
point `BINTANA_LIB_PATH` at its build directory:

```sh
# In ../bintana-qalculate: build the plugin if it is not built yet
cmake -S . -B build && cmake --build build

cd ../bintana-math-papper
BINTANA_LIB_PATH="$PWD/lib:$PWD/../bintana-qalculate/build/lib" \
    /path/to/bintana/build/bintana-gui .
```

LaTeX results need **libqalculate 5.12 or newer**; with 5.9 the paper still
works and the result is text.

If qalculate is installed under `~/.local/share/bintana/lib`, the app is
simply:

```sh
bintana-gui .
```

Opening the app shows a small paper; edit `mass`, `accel` or `force`, or add
regions with the toolbar.  **Notation** opens a sheet with every form the 2D
typesetter draws.  `New`, `Open…`, `Save`, `PDF…`, `Copy all`, `Paste`, `Notation`, `Calculate`,
`Undo` and `Redo` are in the toolbar; the keyboard shortcuts are the ones the
buttons list.

## Syntax

```
mass := 2 kg
accel := 3 m/s^2
force := mass*accel
force =
```

The last line shows `6 N`.  The result of a definition is its value; a
definition can use the units Qalculate knows and the names defined above it.
A function is the same idea:

```
f(x) := x^2
f(3) =
```

**A name can collide with a unit.**  `m` is the metre and `F` is the farad, so
`m := 2 kg` shadows the unit and `3 m/s^2` becomes a different quantity.  Use
names such as `mass`, `accel` and `force`; Qalculate's variable table is what
resolves them.

## Typesetting

`MathAst` parses the linear source and `MathLayout` lays it out.  `MathLatex`
reads the LaTeX subset Qalculate 5.12 writes into the same tree, so a result in
LaTeX can be drawn without a second renderer.  The source stays linear and is
what Qalculate evaluates; the 2D picture is a view of it.

```
a/b              a stacked fraction
x^2              a raised power
sqrt(x)          a root, or root(x, n) with an index
f(x)             a function call
abs(x)           bars
integrate(f, a, b, x)   an integral with limits
sum(f, a, b, n)         a sum; product(f, a, b, n) a product
diff(f, x)              a derivative, d/dx
limit(f, x, a)          a limit
[1,2;3,4]        a matrix
a <= b           ≤, ≥, ≠ and ≈
n!               a factorial
```

A formula the parser does not understand is drawn as text, and the paper still
works: Qalculate is the evaluator, not this parser.  The layout is STIX math
type; a Painter measures each token while drawing, and a fixed table lets a
box tree be built and tested with no display.  On screen and in the PDF the
same tree is drawn.

## 2D editing

A math region opens in **2D** when its source parses.  Click a token to put
the cursor there; click inside a number to place the caret between characters.
Typing inserts there, `BackSpace` deletes the character before the caret, and
the left/right arrows move within the number before crossing to the next
slot.  The keys
`/`, `^`, `+`, `-`, `*` and `=` wrap the selected term in a template and put
the cursor in the new empty place.  `Shift`+arrow extends the selection, two
handles appear at its ends, and dragging a handle changes the range; a
template then wraps the common expression.  The arrow keys and `Tab` walk the
slots, and `Escape` (or **Text**) returns to the linear editor.  The buttons do
the same templates with the mouse: **a/b**, **x²**, **√**, **∫**, **∑** and a
2×2 matrix.  `Ctrl+Z`/`Ctrl+Shift+Z` and the sheet
Undo/Redo include formula edits; the two header arrows undo and redo the
region-local 2D history.

**Ctrl+drag** moves a selected term.  Dropping on another term swaps the two;
dropping on an empty place moves it there and leaves the source empty.
**Ctrl+Shift+drag** copies instead (the source stays), and the drop uses the
nearest editable slot, so releasing between glyphs still lands.  A translucent
ghost follows the pointer, blue for a move and green for a copy.

`Ctrl+C`, `Ctrl+X` and `Ctrl+V` copy, cut and paste the selected expression
through the system clipboard.  Cut leaves an empty slot; paste replaces the
selected term (or an empty slot) with the parsed clipboard text.

A matrix is a grid of slots: click a cell (empty or not), type, and `Tab` moves
to the next cell.  When the cursor is in a matrix, the header adds **row+**,
**col+**, **row−** and **col−**.  Clicking an assignment name edits it; for a
function definition the name before the parameter list is the part that
changes, so `f(x)` can become `g(x)`; each parameter has its own slot too, so
`f(x, y)` can become `f(x, z)`.  When the cursor is in a signature the header
adds **arg+** and **arg−**, which append a fresh parameter (`x`, `y`, ...) or
remove the current one; `f()` is valid.

The linear source is always the document, so every edit keeps the same format.

## Layout

```
project.btp          the app
PaperForm           the window: toolbar, title, regions, status
MathRegion          one source line and its result
TextRegion          prose
PlotRegion          expression, range and a DrawingArea
SolveRegion         equations, variables and the linear answer
OdeRegion           y' = f(x,y), range, steps and the RK4 answer
lib/mathpaper/      the document, engine, plot and PDF, with no widgets
  Engine.js           Define/Reset, dependency order, linear solve, samples
  Document.js         the JSON shape and the example paper
  MathAst.js          the expression tree and the linear source round trip
  MathLatex.js        the LaTeX reader for Qalculate's display output
  MathLayout.js       the 2D typesetter with editable slots
  MathEdit.js         the tree mutations behind the 2D cursor
  Plot.js             sampling and the Painter drawing
  Pdf.js              page layout and Drawing.SavePdf
tests/               a console project for the library
```

The library has no widget code, so the tests run in a `main` project with no
display and the same code draws the window and the PDF.

## Tests

```sh
./tests/run.sh
```

The script checks the app and the tests and runs the library's tests:
definitions with units, function definitions, `=` evaluation, clean variables
per recalculation, bad names, the JSON round trip, the AST and its source round
trip, the LaTeX reader, the layout slots and hit testing, the 2D edit
operations, the notation sheet, region cloning and single/page clipboard
payloads, numeric solve blocks with scalar definitions and a symbolic
single-equation fallback, weighted linear and nonlinear least squares, their
refusal of singular/non-numeric systems, an ODE integration, plot samples, a
drawn PNG and a real PDF (read back when this build has poppler).
It needs the qalculate library; `QALCULATE_LIB` names it when it is not the
sibling checkout's `build/lib`.

## The next steps

1. **A fuller 2D editor**: copy/paste of whole regions across documents, and a
   richer clipboard (multiple regions, formatting).  The cursor, character
   caret, range selection with handles, matrix cells, matrix rows/columns,
   names, parameters, move/copy drag with a ghost, local undo, sheet undo,
   region duplicate and clipboard are here; the linear source remains the
   document.
2. **A full dependency graph for expressions**: definitions are already
   ordered, but expression results are still evaluated in document order.
   Dataflow between expressions would be the next step.
3. **More numeric breadth**: ODE events/adaptive steps, systems with units,
   constrained least squares, linear algebra and more plots.
4. **Rich text** and a document layout closer to Mathcad's page, then import
   from `.mcdx` if it matters.

## License

**GPL-2.0-or-later**, because the app uses Qalculate, which is GPL-2.0-or-later.
The Bintana runtime is MIT and loads this app as a project; it does not link
the app's engine.
