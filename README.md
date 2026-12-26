# Math Papper

A Mathcad-like **calculation paper** for [Bintana](https://github.com/getbintana/bintana):
a vertical document of prose, live math with units, plots, solve blocks and
ODEs, with a 2D cursor editor and a PDF export.

The application is a Bintana project; its calculation engine and typesetter
live in [`lib/mathpaper`](lib/mathpaper).  The source is linear and saved as
JSON.  Every result, 2D view, curve and PDF is recomputed from that source.

> **Status:** usable vertical slice, not a Mathcad replacement.  The 2D editor,
> solve blocks and ODEs are deliberately narrow; see
> [`docs/plan.md`](docs/plan.md) for what is next.

## Contents

- [Getting started](#getting-started)
- [What works](#what-works)
- [Requirements and run](#requirements-and-run)
- [A calculation paper](#a-calculation-paper) — [Solve blocks](#solve-blocks),
  [ODE regions](#ode-regions), [Plots](#plots), [3D plots](#3d-plots)
- [Typesetting and 2D editing](#typesetting-and-2d-editing)
- [Documents, regions and PDF](#documents-regions-and-pdf)
- [Layout](#layout)
- [Tests](#tests)
- [Documentation](#documentation)
- [Known limits](#known-limits)
- [License](#license)

## Getting started

The window opens on a **welcome page**: it offers a new paper, a paper to
open, the papers opened recently and the example, and the sheet and its tools
arrive when one of them is taken.  **Close paper** (`Ctrl+W`) returns there,
with nothing open.  Once a paper is on the sheet, click a formula and type;
`Enter` evaluates the line, `:=` defines a name and a trailing `=` shows the
result:

```text
mass := 2 kg
force := mass * 9.81 m/s^2
force =
```

`Ctrl+S` saves the `.mpaper`, `Ctrl+E` exports a PDF, `Ctrl+Z` undoes and
`F1` lists every key.  [Requirements and run](#requirements-and-run) builds
the giacflow library and starts the application.

On a Spanish desktop the whole application UI speaks Spanish from
`po/es.po`: main window, menus, region editors and settings dialogs,
shortcut sheet, context menus, status messages, dynamic labels, the function
catalog, unit names and quantities, the palette, data/plot/matrix summaries,
Engine/Numeric/Units messages, and the parser, ODE, solve-block, symbolic,
matrix, region and special-function diagnostics.  The worked operations' own
refusal prose remains English for now.  The `.mpaper` format itself stays
English.

## What works

- A **menu bar** in the Mathcad/SMath shape: **File** (recent papers, templates, examples, Open…, Import a table…, Save
  as, Export ▸ LaTeX/MathML/PNG of this page, selection as PNG or PDF, snapshots, Print, Close), **Edit** (cut/copy/paste/duplicate
  a region, Find, Preferences), **View** (toolbar, format bar, sidebar and
  status bar on and off, squared paper, the margins, Math palette, Pages,
  Properties, Watch, **Guides** (baseline grid, add vertical/horizontal guide, clear)
  and **Snap** (margins, regions, grid and baseline, guides), zoom presets, *Fit the page
  width*, *Go to page…* and *Problems…*, with Previous and Next), **Insert** (every region, Function…, Unit…, a
  matrix of slots in a formula, a Greek letter, new page, separator, Control…, table of contents, Snippet…), **Text** (text styles, character
  formatting, lists, colours, links, inline math, text alignment, spelling while editing, its language and review), **Region** (copy/paste region format,
  crop, tag, *Save selection as snippet…*, *Align and distribute regions*, separate, group/ungroup and stacking), **Format** (borders and
  shading, result, plot and equation formats), **Math** (Calculate now, Automatic
  calculation, Simplify, Expand, Factor) and
  **Help** (keyboard shortcuts, notation sheet, About).
  **File > New paper** starts a blank sheet; a window with no paper is the
  welcome page, which offers New, Open, the papers opened recently and the
  example, and **Close paper** goes back to it.  The window title names the
  paper and marks it with `•` while it has unsaved changes.  A paper with unsaved changes asks before it
  is closed, replaced or the window goes, and that question can **save** the
  paper, discard the changes or cancel the action.  A paper's changes are
  also copied to a `.autosave` beside it every half minute, and a paper that
  has never been saved keeps its own named copy in the application's cache; opening
  the paper after a crash, or starting the application again without another
  paper, offers that copy, and a clean save or close removes it.
- An **icon toolbar** in five groups: **File** (new, open, save, export PDF),
  **Edit** (copy, paste, undo, redo, find), **Insert** (math, text, plot,
  data, matrix, solve, ODE and new page), then on the right **Calculate**
  (calculate now and the *Auto* toggle), **Zoom** (out, presets, in) and the
  **Sidebar** toggle.  Insert function `f(x)` and unit `kg` are reached from
  the **Insert** menu and the sidebar palette, not duplicated on the toolbar.
  The **format bar** below follows
  the selection: a paragraph's style, bold, italic, underline, strikethrough,
  superscript, subscript, bullet and numbered lists, inline math, text
  colour, highlight, a link to the selected words and alignment; a
  formula's result format; the selected region's saved **frame style**; the
  paper's significant digits.  With two or more regions selected it also
  shows compact buttons for the six region alignments and both distributions
  (also **Ctrl+Alt+L/C/R/T/M/B**, **Ctrl+Alt+H/V**).  **Text >
  Inline math…**, its calculator button in the format bar or **Ctrl+Shift+M**
  opens the 2D math editor in a popover over the paragraph; the sidebar's palette acts
  on that formula, and Enter writes it as `$…$` in the source.
- **Templates and examples**, apart.  **File > Templates** opens a starting
  point (units, a solve block, an ODE, data, a plot, a multivariable calculus sheet or a
  blank paper) as an untitled paper that can be changed and saved.  **File > Examples** opens the
  shipped papers read-only, with a bar under the toolbars that says so and an
  **Edit a copy** button that makes an untitled copy; the example file is never
  written.  `getting-started.mpaper` is the guided tour and map of the
  examples, first in **File > Examples** and behind the welcome page's
  *Open Getting started* door; its relative links open every other example.
  The
  `physics-sampler.mpaper` example is a seven-problem tour of a first physics
  course, with drawings, live graphs and an English text; `inline-math.mpaper`
  is a one-page tour of `$…$` in paragraphs, headings, lists and colours;
  `ranges.mpaper` puts ranges, indices, Euler's method by hand and its plot
  beside the exact solution together; `robot-arm.mpaper` is a magazine-style
  tutorial, a two-link robot arm and the right triangle that moves it, its
  figures drawn from the paper's own numbers; `data-and-fits.mpaper`
  is data in named tables -- one of them read from the CSV beside it, to
  Reload -- with fits and their errors, error bars, fit bands, residuals,
  histograms, box plots and a t test; `thermal-radiation.mpaper` develops
  Planck's blackbody spectrum on log-log axes -- Planck's law, Wien's peak,
  the Stefan–Boltzmann law and the Rayleigh–Jeans and Wien limits -- in
  four figures; `loan-cost.mpaper` follows one loan -- its monthly payment,
  the principal and interest shares, and the price of terms and rates -- with
  a doughnut chart, two bar charts and a budget solve block;
  `optimization.mpaper` solves three design and planning problems -- a steel
  tank minimized with units, a matched load maximized on a power curve and a
  production mix with `linprog` and its shadow price.
- A **sidebar with four tabs**: *Math*, *Pages*, *Properties* and *Watch*.
  *Math* is the palette in folding groups
  (Calculator, Evaluation, Comparison, Calculus, Multivariable, Matrix, Functions,
  Units, Greek, Graph, Boolean, Programming, Symbolic), built from `Catalog`; a
  button goes into the open formula,
  types a letter into open prose, or **starts a new formula at the
  crosshair** with empty slots, as in Mathcad.  *Pages* shows a thumbnail of
  every page, each with a hairline edge and the one in view in blue; click one
  or press Return/Space on its focused thumbnail to go there.  Under each
  thumbnail, **Before** / **After** insert a page
  there, **↑** / **↓** move the page, **⧉** duplicates the page with its
  regions, and an empty page offers **×** to remove it.  *Properties*
  (**View > Properties**, `Ctrl+3`) edits the selected frame's page and its
  X, Y, width and height in millimetres; its captions label their controls
  for a screen reader.  For a text frame it also names the
  story and frame position, and offers **Separate from previous region** and
  **Stop continuation**; pressing **Ctrl+Enter** while editing text splits the
  story into a new frame.  For text frames the panel also edits the inner
  **inset** (top/right/bottom/left in millimetres), **Auto height** versus a
  fixed box, and vertical alignment (**Top**, **Middle**, **Bottom**); a fixed
  frame whose text does not fit shows a red **+** on the sheet and a
  *text does not fit this frame* warning.
  *Watch* (**View > Watch**, `Ctrl+4`) keeps a short list of names or
  expressions in `Settings` (`watches`), never in the `.mpaper`: add one in
  the tab's field with Enter or `+` (the field autocompletes the paper's
  names and the catalogue's functions and units), with **Add selected
  formula** for the formula selected on the sheet, or from a math region's
  context menu **Watch** (a definition's name, or the formula without its
  trailing `=`).  Each pass evaluates the list in the worker and every row
  shows the expression, its formatted value and units (`≈` when
  approximate), or an error in red; click the expression to go to its
  definition and `×` to stop watching it.  With **Automatic calculation**
  off, values older than the inputs dim until **Calculate**; the tab scrolls
  when the list is long.
  The palette has a **filter** at its top: a word in it shows
  the buttons whose label or description matches and opens their group.  Its
  **buttons wrap** with the sidebar: a `Flow`
  whose width follows it, with one scroll for the whole tab.  The **divider**
  between the sidebar and the sheet can be dragged as narrow or wide as the
  room allows, and the width is remembered; hiding the sidebar and showing it
  again keeps it.  The status bar names the **selection** (type, page, size
  and position), and a name the paper defines twice is a **warning** in View >
  Problems and in the status, as Mathcad flags a redefinition; when there is a
  warning or an error, a click on the status opens **Problems**.
- **Controls on the sheet** (**Insert > Control…**, or **Add control…** in a
  scalar math definition's context menu): a **slider**, **stepper** or
  **check** linked to a scalar number definition such as `mass := 2 kg`.
  The control's value lives in that definition's source, never in a second
  field: dragging the slider, pressing **−** / **+**, or ticking the box
  rewrites `mass := 7 kg` (keeping its unit), recalculates the paper and its
  formulas and is one Undo step; the range and step are validated in the
  dialog, and a range or step that excludes the current value is refused.
  Controls can be moved and resized like other regions, print in PDF with
  their label and state, and export their `name = value unit` in LaTeX and
  MathML.  A read-only paper keeps its values, and a protected definition is
  not changed by its control.
- **Show steps** (Math > Show steps…, and the formula's context menu, with the
  optional `giacflow` library): FlowCE's step engine on Giac typesets the formula,
  its answer and the rules that reach it, one formula per step, with the paper's own
  `MathLayout`; the paper's functions are written out first (`f(x, y)` reaches
  the engine as `x^3 + x*y`), the paper's calculus is written in GiAC's
  argument order and names on the way in (`integrate(f, a, b, x)` becomes
  `integrate(f, x, a, b)`, `arctan` becomes `atan`) and read back in the
  paper's on the way out.  A chain that does not begin from the operation
  asked, whose last line does not reach the answer, that calls a real root
  "no real solution", or that has a line whose two sides differ by a number,
  is refused rather than shown (`GiacFlow.Verify`, the corpus's chain check on the
  live engine in the sibling library, plus its numeric line check), and so is
  one whose answer is not the paper's own value at sample points
  (`StepSource.agrees`; an antiderivative may differ by a constant); an
  answer the engine reached by a choice it did not prove (a root picked at
  sample values, solutions not checked, floating point: giac-flow's warning
  codes) is shown only when that comparison ran and agreed, and a condition a
  right answer holds under (an antiderivative of `abs` that holds by
  intervals, one that jumps where the integrand is undefined, an assumption)
  is a note above the steps (`StepSource.warnings`); a literal
  unit (`3 m/s^2`) is written to the unitless engine as a safe constant
  factor, and the dialog says so, when it sits outside functions, exponents
  and the limits -- in a limit, a function, an exponent or a solve it is
  refused -- while a unit a definition carries is just a symbol; and a
  parameter the steps may quietly assume something about -- one being divided
  by, an exponent, the inside of a logarithm or a square root, a symbolic
  solve, a sum to infinity -- is refused naming it, since the engine does not
  state its conditions -- unless a formula states one: Show steps reads
  `assuming(a != 0, integrate(1/(a^2+x^2), x))` (one or more comparisons
  `a > 0`, `b <= 2`, before the formula), passes each to GiAC's `assume`
  before the chain and its checks, and shows it above the steps as
  `Assuming a != 0.`; the region itself evaluates the formula inside.  While
  a formula is edited in place, selecting a subexpression and choosing Show
  steps explains that subexpression (noted above the steps), skipping the
  whole region's answer comparison; a collapsed selection keeps the region.
  A parameter that is only added or multiplied, or a name the paper defines,
  is not a condition.  The worked numerical methods also include
  `brent(f, a, b, n, x)`, `broyden([f, g, ...], [x, y, ...], [a, b, ...], n)`
  and `neldermead(f, [x, y, ...], [a, b, ...], n)`, each with its iteration
  table in Show steps; `lspline`, `pspline` and `cspline` choose the spline's
  end condition (natural, parabolic ends or not-a-knot cubic ends) beside
  `cubicspline`.  **Insert
  in the paper** places the derivation under the formula it explains -- each
  rule's name as text and its formula as math -- moving what follows down,
  or at the end of the paper when that page has no room; either way they are
  ordinary regions, saved, edited and evaluated like anything else on the
  sheet.  The sibling [`bintana-giac-flow`](../bintana-giac-flow) carries the `giacflow`
  library's JavaScript and builds the engine (giac-flow, GPL-3) as the
  program `build/lib/giacflow/giac-flow-server`, which runs apart, one per
  pass or step chain: nothing of Giac is loaded into the application, a crash
  in it is that call's error, and a call past its time ends the server (the
  next call starts another).  A `StepsTask`
  waits for the chain off the window's thread.  Without the program the
  formula's context-menu
  action is absent, and the dialog says the library is not available.
  Above the chain, a formula card gives the reference rule for
  `implicitdiff`, `dirderiv` and `tangentplane`; the last two are worked
  operations (`lib/mathpaper/Worked*.js`) on top of `grad`, `diff`, `dot`
  and `norm`, and the paper builds their chains too (the gradient at the
  point, the unit direction and dot product; the value and partial
  derivatives, the plane equation and its simplified form).
- **What is this?** (a region's context menu): the region's kind, source and
  result, the quantity of a result, and, with the optional `giacflow` library, a
  function's analysis: domain, intercepts, symmetry, asymptotes and holes,
  monotonicity, extrema, concavity and inflection points, each formula
  typeset with `MathLayout`; its buttons add a Derivative, an Integral or a
  Plot of the function under the formula, as an ordinary region (and at the
  end of the paper when the page has no room).
- **Snippets**, **separators** and **protected regions**.  Select one or more
  regions and use **Region > Save selection as snippet…** (or the region's
  context menu) to keep them in Settings as a named block with an optional
  description; **Insert > Snippet…** searches them, inserts one at the
  crosshair or under the last region, preserving the selection's relative
  placement, and deletes snippets that are no longer wanted.  A snippet is
  saved without tags, groups, locks or results, and its inserted regions start
  unlocked.  **Insert > Separator** places a horizontal rule that can be
  dragged and resized on the sheet and exports as a LaTeX rule and an HTML
  `<hr>`.  Any region can be **protected** from its context menu: a protected
  region refuses in-place editing, settings, moving, resizing, deletion,
  formatting and cropping, and shows *protected* in the status bar; **Unprotect
  region** restores editing.  The lock is saved in the paper as `locked: true`
  and never invalidates a result.  **Region > Repeat on following pages** (in
  a region's context menu) draws that one region at its own place on its own
  page and the pages after it, on the sheet, in the PDF and on the printer,
  without making a copy per page or a page master; it stays an ordinary
  region on its own page, where selecting it again turns the repeat off.  The
  **Properties** tab also has a **Repeat on following pages** checkbox and,
  when it is on, an **Until page** field so the repetition can stop on a
  chosen page (0 means the last page).  A repeated text region fills in
  `{title}`, `{page}` and `{pages}` on each page it shows like the header and
  footer.  The `repeat` flag is saved and stays out of the result cache.
- **Insert function** (F2 or Ctrl+Shift+F) and **Insert unit** (F4 or Ctrl+U)
  dialogs search by name and description, by category or quantity; every
  function and unit they offer is evaluated by the test suite.  **Find**
  (Ctrl+F, F3) is a popover that steps through every occurrence in a region's
  source or result, highlighting the one in prose; **Match case** and
  **Whole word** narrow it.  It also replaces in the selected region or across
  the paper, one undo step, in the fields a person edits (never a computed
  result).  **Preferences** (Ctrl+,) keep automatic
  calculation, the delay after typing, the digits of a new paper, an optional
  default result format for new formulas (mode, places, exponent threshold and
  trailing zeros), the keyboard's **decimal symbol** (`.` or `,`) and
  **argument separator** (`,` or `;`), the sidebar at start, reopening the
  last paper, the number of recent papers and whether a saved paper carries
  the units of your own it uses.  The keyboard setting changes
  what is typed and drawn on the sheet (`3,14`, `f(1; 2)`); the `.mpaper`
  file always keeps `.` decimals and `,` arguments, so papers stay portable.
  **Format > Result format…** brings the result card into view;
  **Format > Plot format…** opens the plot settings dialog, laid out as the
  3D plot's: a list of curves (Add… writes an example of a function, a
  parametric, polar, implicit curve, a family, a region, a field or the
  points of two vectors) with the selected one's kind and its fields below
  it, each formula in the 2D editor, its legend name and its line, an Axes
  tab, and the preview on the right.  Its x and y
  range ends take a number or a formula (`2*pi`, `-π/2`) and whose x axis can be
  marked in multiples of π; **Format >
  Equation format…** and **Text > Text styles…** open the style dialogs.  **File >
  Document properties…** (or the page-setup button) edits the page size and
  orientation, the four margins (in millimetres), the header and footer with
  `{title}`, `{page}` and `{pages}`, the page each starts on (pages before
  the header's page omit the header and its rule; pages before the footer's
  page omit the footer), the page where numbering starts and its first
  number (pages before it skip header, footer, watermark and repeated text
  that use `{page}` or `{pages}`), squared paper, the watermark and the
  margin guides;
  **View > Squared paper** toggles the grid without opening the dialog.  The
  grid is 5 × 5 mm by default and is drawn only inside the margins.  **View >
  Margins** shows the margins as a dashed frame on the sheet; like the grid
  it is saved with the paper, but it is a guide for the screen and is never
  printed or written to the PDF.
- **Type on the paper**: click a blank spot, get a crosshair, and start
  typing — a math region grows there.  `:` defines (`t:10`), `=` evaluates
  with the result on the same line, Enter commits and puts the crosshair on
  the next line, and `"` starts a text region.
- **Edit the way Chapter 4 describes**: Space grows the selection one
  expression at a time and one more returns to where it started (on a lone
  variable it turns the region into text, keeps the space and goes on typing
  after it), a name typed then multiplies the selection instead of replacing
  it (`v*2` Space `s` is `v · 2 s`), a letter after a number is its unit
  with or without the space (`3m`, `2 kg`), `.` or `_` at the end of a
  name starts its literal subscript as Mathcad's period does (`v.0` is
  `v_0`, drawn v₀), Home and End go to the formula's first and last
  place (with Shift the selection grows), `2e5` and `2.5e-3` are numbers
  as the linear source reads them (`2e` alone is 2·e), Insert moves the editing line to
  the other side, a minus there is negation, `/` moves what follows the caret
  into the denominator, Backspace just after an operator selects it so typing
  replaces it, `'` puts parentheses around the selection, and `\` inserts a
  square root.  `Ctrl+G` turns a Roman letter into its Greek equivalent and
  `Ctrl+Shift+P` inserts π; `1i` and `2.5j` are the imaginary unit, displayed
  without the 1, and the Equation dialog chooses whether `*` draws as a dot,
  a times sign or a thin space.
- **Math styles, as Chapter 4 has them**: **Format > Equation format…**
  edits the Variables, Constants and Math Text Font styles, the default
  equation color, and any number of user styles; a new style can be renamed
  and deleted.  Choosing a style with a name or number selected assigns it to
  that name or number, and the paper draws the name in its own font while
  computed results stay in Constants.  A fourth style, **Units**, is
  optional: until it is changed a unit is drawn as a name; its font can make
  units upright (as ISO prints them) and, with Units chosen, the color row
  gives them their own color.  A unit is what the formula writes as one:
  after its number (`2 kg`), under a quantity (`60 km/h`) or after `to`.
- **Text, math, table, plot, 3D plot, solve and ODE regions** placed on a
  sheet.  The sheet is the editor: click selects, drag moves (anywhere on the
  page: a formula or a paragraph laid out to the margin gives up the width
  it does not draw in as it nears the right edge), a formula is boxed by its
  ink (its source and the result drawn after the `=`, not the page width),
  text, plots, separators, 3D plots and images show eight resize handles on
  their edges and corners (auto-height text shows the four corners and the
  left/right edges, since its height follows its text; fixed-height text also
  shows the top and bottom ones), and `Delete` removes.  A moved region is **drawn to the
  margins** (which hold it twice as far as anything else), to the other
  regions' left and right edges, to the tops of those beside it and to the
  places just above or below those in its column, to the squared paper's
  lines, to custom page guides and to the baseline grid when shown; a dashed
  guide shows the line it met, and **Ctrl**, held before or during the drag, moves freely (**Shift** keeps the move on one axis).  A framed region
  snaps by its visible outer edge (frame padding plus half the border's
  stroke width), so the border meets the guide instead of protruding past
  it; resizing any edge snaps it the same way to its margin, the other
  regions' matching edges and the guides, and **Ctrl** resizes without them.  An image, a plot and a 3D plot keep their proportions by default and **Shift** frees them.  A region repeated
  on every page is a snap target on every page, and the status bar marks a
  selected repeated region.  **View > Guides**
  adds vertical/horizontal guides (in mm from the page edge), clears them and
  toggles the baseline grid, and **Show guides** hides or shows the custom
  guides (hidden guides also stop snapping); **Guides settings…** edits the
  baseline step and removes individual guides.  A **double click on a visible
  guide line** opens its **Guide** dialog to **Move** or **Duplicate** it,
  **Absolute** (mm from the page's left/top edge) or **Relative** (an offset
  in mm from its current position); negative relative values move left/up.
  The dialog previews the guide's current position and keeps it on the page,
  and OK is one undo step.  **View > Snap** switches margins, regions,
  grid-and-baseline and guides independently.  **Shift+click** adds a region to the
  selection, so a drag, the arrows and *Align and distribute regions* act on
  the whole set.  That menu aligns the selected regions' **left edges,
  horizontal centers or right edges**, and their **top edges, vertical
  centers or bottom edges**, to the primary region, or with one region
  selected lines up the nearby regions in its column or row; **Distribute
  horizontally** and **Distribute vertically** equalize the gaps between
  three or more regions on each page.  It uses the boxes shown on the sheet:
  a math region is its small ink box, while a text region spans its column.  **Ctrl+G** groups the selection and
  **Ctrl+Shift+U** ungroups it; a click on a member then selects the group.
  The same alignment and distribution actions are in the region's right-click
  menu while the multi-selection is kept, in the format bar's compact
  alignment buttons with a status line naming how many regions are selected
  and which is primary, and on the keyboard (**Ctrl+Alt+L/C/R/T/M/B** to align,
  **Ctrl+Alt+H/V** to distribute).
  Any region can carry **borders and a background fill**: **Format > Borders
  and shading…** (**Ctrl+Shift+B**), or **Borders and shading…** in the
  region's right-click menu, checks each side of its rectangle (Top, Bottom,
  Left, Right) with its own width and color, an optional fill behind the
  region and **padding** that moves the frame out from the content.  A title
  can therefore get a shaded box, a rule underneath or a colored frame like
  Word's paragraph borders.  The dialog previews the frame **live on the sheet**
  (Cancel restores it, OK keeps one undo step), offers presets (**Highlighted
  box**, **Bottom line**, **Fill only**, **Clear**) and manages **frame
  styles**: built-ins *Title highlight*, *Note highlight* and *Code block*,
  or custom frame styles saved with the paper (borders, fill and padding
  only).  A frame style is applied from the dialog, the format bar's **Frame**
  combo or the context menu's **Apply frame style** submenu; the combo's
  **No frame** option clears borders, fill and padding without touching the
  text style (a manual frame with no saved match shows as *Custom*).  The same
  frame is applied to every selected region; the sheet and the PDF draw the
  fill behind the content and the lines around its shown box plus padding (a
  formula's ink box, a title's column).  Text style and alignment are
  **independent** controls: change them from the format bar's Text group or
  the Text menu, never from Borders and shading.  **Copy region format**
  (**Ctrl+Shift+C**) and **Paste region format** (**Ctrl+Shift+V**) repeat a
  region's borders and shading on other selected regions.
  *Region > Bring to front* and *Region > Send to back* change the stacking order.  Any resized edge meets its margin, the other regions' matching edges and the guides the same way.  The **arrows** move the selection a point at a time, ten with Shift.  Double-click a data,
  matrix, solve or ODE block to open its settings in a dialog; the sidebar's
  **Region settings…** button does the same.  The dialog's **Cancel** puts
  the region back as it was; **Close** keeps the changes.  **Insert > New
  page** adds an explicit page to the paper after the last one and puts the
  insertion crosshair at its top margin, so the next region, or simply
  typing, continues there.  The page is part of the paper's `pages` list even
  while empty; its thumbnail appears in the **Pages** tab, where an empty page
  has **Remove page**.  Text frames belong to stories (`stories` in the
  file): linked frames share one story and its text, while a frame still
  carries the legacy `source` on the head so older files keep opening.
  A text region wears a **text style** chosen in the sidebar or the context
  menu: **Body**, **Heading**, **Title**, **Subtitle**, **Subheading**,
  **Caption**, **Quote**, **Note** and **Code**, or any style made in
  **Text > Text styles…**; its **alignment** (Left, Center, Right, Justify) is in the sidebar
  and in the context menu's **Text > Align text** submenu.  A text style or
  alignment changed on any frame of a linked story changes every frame of that
  story together.  The format bar groups **style and alignment** first, since
  they format the whole region (and its story); after a separator come bold,
  italic, underline, strike, super/subscript, lists, inline math, color,
  highlight and link, which format the selected text (or the whole selected
  region when not editing).  That dialog edits the built-in styles (the last six derive from Body or
  Heading, so they follow a change to those) and creates styles
  derived from an existing one (change the base or the font); deleting a style
  returns its regions to its base.  A heading is a `\section*` in the LaTeX
  export.  A paragraph is **typed where it prints**: double-click it and the
  page's own drawing of it takes a caret, so the font, the line breaks and
  the alignment are the printed ones at any zoom.  **Justify** stretches the
  word spaces of every wrapped line except the last line of a paragraph, in
  plain prose, rich runs and paragraphs with inline math.  Accents from a dead key
  and an input method work.  **Ctrl+B** and **Ctrl+I** make the selection
  bold or italic, **Ctrl+Shift+D** underlines it, **Ctrl+Shift+X** strikes it
  through, **Ctrl+Shift+Up** and **Ctrl+Shift+Down** make it superscript or
  subscript, and the format bar or **Format** also sets a **text colour** and
  a **highlight**; `- ` at the start of a paragraph or **Ctrl+Shift+L** makes
  a bullet item, and `1. ` or **Ctrl+Shift+O** a numbered one, that Return
  continues and a second Return ends.  Math sits inside the prose too:
  select the words, or put the caret where the formula goes, and **Text >
  Inline math…** (**Ctrl+Shift+M**) turns them into `$x^2$`; the formula is
  drawn typeset on the line at the paragraph's size in the sheet, the PDF
  and the LaTeX and MathML exports, and double-clicking it with the paragraph
  and Ctrl+Shift+M reopens the 2D editor popover, where the sidebar's palette
  inserts its templates, functions and symbols.  It is notation, not
  evaluated.  The
  file keeps `**bold**`, `*italic*`,
  `__underline__`, `~~strikethrough~~`, `^superscript^`, `~subscript~`,
  `$…$`, `[color=#e01b24]…[/color]`, `[bg=#fff3a3]…[/bg]`, `- ` and `1. `
  markers, with a backslash for a literal one.  A paragraph can also carry links:
  `[label](https://example.com)` opens outside, `[label](#metodo)` goes to
  the bookmark of that title or heading and `[label](#page:3)` to a page;
  any region can instead carry a **tag** (**Ctrl+Shift+T** or the context
  menu's **Tag…**), and `[label](#tag)` goes to it.  A link to another paper
  is a relative `.mpaper` path beside this one -- `[Making the best
  choice](optimization.mpaper)` opens it, and `other.mpaper#page:2` or
  `other.mpaper#tag` lands on its page or tag.  Select the words and
  **Ctrl+K** opens the link dialog, which offers the paper's tags and the
  papers beside it and takes a web address or a relative paper link;
  **Ctrl+click** follows a link in the window, the pointer becomes a link
  pointer over one and the status bar says where it goes.  A shipped example
  opens read-only, with **Edit a copy** to change it.  The label is drawn
  blue and underlined in a plain or rich paragraph, with the same rectangle
  as a PDF annotation.  Only `http:`, `https:`, `mailto:`, internal `#tag`
  and `#page:N` targets become PDF annotations; another scheme and a link to
  another paper are left as styled text in the PDF.  Broken links -- a tag,
  heading or page this paper lacks, a paper not beside it, or a missing page
  or tag in that paper -- are warnings of their region in **View > Problems**
  and the status bar, and `--check` prints them without failing the paper.
  Prose is **checked while it is edited** when
  the runtime has libspelling and an installed dictionary: misspelt words get a red wavy underline
  (inline `$…$` formulas are not checked), and a right-click on one offers the dictionary's
  suggestions, **Add to dictionary** and **Ignore**.  **Text > Check spelling as you type** switches
  it on and off and **Text > Spelling language** chooses one of the installed dictionaries or follows
  the desktop's; both are kept in `Settings`, never in the `.mpaper`, and both are unavailable in a
  build or on a machine without a dictionary.  **Text > Review spelling…** opens its own dialog with
  every misspelt prose occurrence, its page, region, context and the dictionary's suggestions, to go
  to the region, **Replace** in one undo step, **Add to dictionary** or **Ignore** (inline formulas
  and the generated contents are skipped).  While editing prose,
  **Ctrl+Enter** splits the story into a new frame after the current one: the
  text before the caret stays in this frame (sized to those lines), the rest
  continues in the new frame of the same story (a newline is inserted at the
  caret when it is mid-paragraph), placed below or on the next page, and the
  editor continues at the start of the new frame; a pending typing burst and
  the split are one undo step.  The first frame shows the
  lines that fit (drag its corner to choose how many lines it holds), the
  continuation can span a page or sit beside it as a column, and only the
  last frame grows as the text does.  Whenever a linked frame is selected or
  being edited, the other frames of its story get a subtle dashed highlight
  on the sheet, with no label.  Editing a frame edits the whole
  story, and typing past the end of one frame carries the editor into the
  next.
  **Separate from previous region** and **Stop continuation** split the story
  again; **Text > Join frames** with two or more text frames selected
  (Shift+click) joins their stories into one chain in reading order (page, y,
  x), the first frame keeping the concatenated text, in one undo step.  **Duplicate**
  or **Copy this region** on any text frame copies the
  whole story as a new, independent text region (with no links) so the copy
  can be edited on its own.
  The PDF and exports print the story once.  A plot is
  an X-Y graph with its x and y expressions drawn at the axes (click them to edit),
  automatic y limits, a line style, width, color and legend; double-click the
  graph for its card.
- **A live table of contents** (**Insert > Table of contents**): the paper's
  title and every heading, each a link to its own place, with the page at the
  right of the column as in a book's index.  Double-click it for its own
  heading (**Contents** by default, empty to hide it); the entries regenerate
  on open, after an edit and before an export, so a renamed heading updates
  its text and its link.  Tagged regions that are not headings stay out.
- **Calculus as it is typed**: a limit from the palette or LaTeX
  (`limit(f, x, a)`, "lim x→a") or in the order `limit(f, a, x)`;
  any letter as the variable of a derivative, an integral, a limit, a sum
  or a product (`diff(t^2, t)`, `integrate(cos(θ), 0, pi/2, θ)`);
  `integrate(f, x)` for the antiderivative; ∞ from the palette as a bound
  (`integrate(e^(-x^2), -∞, ∞, x)` is √π); and a letter the paper does not
  define is a symbolic constant there (`integrate(R^2 sin(φ), 0, pi, φ)` is
  `2R²`), unless the call writes a quantity such as `2 m`.  An answer in
  such a symbol is exact only, with no decimal side (it would write π as
  1.570796327 inside sin(1.570796327a)); defined as a function,
  `I(a) := integrate(x cos(a x), 0, π/2, x)`, it takes values.
- **Vector calculus**: `grad(f, [x, y, z])`, `div([P, Q, R], [x, y, z])`,
  `curl` (of a plane field, `Q'x − P'y`), `jacobian`, `hessian`, `laplacian`,
  `taylor(f, [x, y], [a, b], n)` (one variable: `taylor(f, x, a, n)`), the
  derivative at a point `diff(f, x, n, a)`, and `diff`/`integrate` of a vector
  component by component, a function the paper defines as one included
  (`r(t) := [cos(t), sin(t), t]`, then `diff(r(t), t)`).  A function defined
  by a derivative, `fx(x, y) := diff(f(x, y), x)`, is worked out once by
  GiAC (and checked), so `fx(1, 3)` is the derivative there and a plot of
  `fx` draws the formula 2x·y + cos(x), not a derivative at every point.
  GiAC works each component out and each is checked with numbers; the
  paper's names go in first and every variable of the call stays free, so
  with `x := 2` and `y := 3`, `grad(x^2*y, [x, y])` is `[2x ⋅ y  x²]`.
  `norm`, `dot` and `cross` of written vectors are their components:
  `norm(grad(x^2 + y^2, [x, y]))` is `2√(x² + y²)`, and the arc length
  `integrate(norm(diff(r(t), t)), 0, 2*pi, t)` is `8.885765876` (`→`:
  `2√(2) ⋅ π`).  Insert > Function lists them.
- **Differential equations in closed form**: `dsolve(equation)` is the
  general solution, in constants C1, C2, …, by GiAC's `desolve` when it
  answers with one function that checks in the equation and at its initial
  values, and by the paper's own solver otherwise (an exact equation's
  implicit answer, a system, an answer GiAC writes worse); `dsolve(diff(y, x) = 2x, 4, 1)`
  the one with y(1) = 4 (the value first), and an equation of order n takes
  `[y(x0), y'(x0), …], x0`.  Any letters serve (`diff(T, t) = -k (T - A)`,
  k a constant of the answer unless the paper defines it).  Linear equations
  with constant coefficients are solved at any order (characteristic roots,
  undetermined coefficients for p(x) e^(ax) cos bx terms, variation of
  parameters otherwise); first-order ones as linear (integrating factor),
  Bernoulli, exact (also with an integrating factor of x or of y alone, which
  covers the separable ones), homogeneous, or by GiAC's `desolve`; a
  linear system with constant coefficients, `dsolve([diff(x, t) = -y;
  diff(y, t) = x], [1, 0], 0)`, through e^(tA), its answer a column.  Every
  answer is put back into the equation first, and one that does not satisfy
  it is an error; an exact or homogeneous equation that cannot be solved for
  y answers implicitly, `C1 = x² + x y + y²`, and so does one whose explicit
  form would keep one branch of two (`y' = −1/y` is `C1 = y²/2 + x`, not
  `√(C1 − 2x)`) unless an initial value chooses it.  `diffeq(y = C*e^x, C)`
  is a family's differential equation, `dy/dx = y`, and
  `orthogonal(y = C*e^x, C)` its orthogonal trajectories, solved; the
  constant may be left out when it is the family's only free letter.  The
  answer is shown without its decimal side.  `examples/odes.mpaper` has
  nine exercises solved this way, and `examples/guide-examples.mpaper` the
  guide's fifteen worked examples: level curves, surfaces, derivatives,
  integrals and differential equations.  Still out: equations of higher order with variable coefficients and
  nonlinear ones above first order (the ODE region integrates those
  numerically).
- `name := expression` definitions, functions such as `f(x) := x^2`, and
  evaluated lines ending in `=`, whose result is drawn after the sign and can
  be formatted per region (display only; the value is unchanged).  A
  definition shows only what it defines, and an expression with no `=` is
  displayed without a result.  Inside the 2D editor a sign is a slot:
  click a fraction bar or an operator and type another to correct it, and
  Backspace in the empty side of a trailing `=` removes it.
- **`→` works a formula out exactly**, as Mathcad's and SMath's arrow:
  `sqrt(8) →` is `2√(2)`, `200/3 →` is `200 ∕ 3`, `(x + 1)^2 - x^2 →` is
  `2x + 1`, `integrate(sqrt(4 - y^2), 0, 2, y) →` is `π`, where `=` gives the
  decimal.  It ends a formula as `=` does (typed `->` too); **Ctrl+.** and
  the Evaluation palette's **→** put it there, and `=` typed on it turns it
  back.  GiAC (the sibling `giacflow` library) works it out, the paper's
  names written out first, units kept as constant factors, and the answer is
  shown only when it checks with numbers; otherwise the region says why
  (*GiAC's answer does not check with numbers*), and without the library
  that `→` needs GiAC.
- **Factorials**: `5!` is 120 and `5!!` is the double factorial 15
  (`(5!)!` is 120!), from exact integers to the paper's interval factorial.
- **Complex roots of a polynomial**: `solve(x^2 + 1 = 0, x) =` answers
  `[i  −i]`, and `solve(x^3 + 1 = 0, x)` all three roots including the
  conjugate pair, each checked by substitution with complex arithmetic.
- **Complex numbers** with every digit right too: `sqrt(-4) =` is `2i`,
  `(1+2i)*(3-i) =` is `5 + 5i`, `(3 + 4i) Ω * 2 =` is `(6 + 8i) Ω`, and
  `e^(i*pi) + 1 =` is `0` where a double leaves 1.2E−16i.  A real function
  past its real domain gives its principal value, as Mathcad does (`ln(-1)` is `3.141592654i`, `(-8)^(1/3)` is `1 + 1.732050808i`, while
  `root(-8, 3)` is −2), and a part below 10^-10 of the other is left out,
  as Mathcad's complex threshold does.  `re`, `im`, `conj`, `arg` and `abs`
  take them; they have no order.
- **Every digit a result shows is right.**  A formula with `=` is evaluated
  on intervals of the runtime's `BigFloat`, every operation rounded down for
  one end and up for the other, with more bits until both ends agree on the
  digits shown: `1 - cos(1e-6)` keeps its thirteen digits where a double
  keeps four, and `(1 + 1e-12)^1e12 - e` is `−1.359140914E−12`.  `=` is a
  decimal (`200/3` is `66.66666667`, without `66 + 2/3` before it); a
  result is marked `≈` when its digits cannot be the value itself (`1/3`)
  and not when they can (`0.1 + 0.2` is `0.3`), and trailing zeros are left
  out.  The calculus (`diff`, `integrate`, `limit`, `sum`, `product`,
  `taylor`, `solve`, `factor`, `expand`) is worked out by GiAC through the
  sibling `giacflow` library and checked with numbers before it is shown:
  a derivative against a difference quotient, an integral against a
  quadrature, an antiderivative by its derivative, a limit by approaching
  it, a sum by its partial sums, a root by substitution.  An answer that
  does not check is not shown, and a calculus GiAC leaves as it was asked
  says so (`integrate(x*tan(x), x) =` is *GiAC finds no closed form for
  this integral*).  GiAC's own names for the special functions are the
  paper's (`sum(1/k^3, 1, ∞, k) →` is `zeta(3)`); a closed answer is a decimal (`integrate(x^2, 0, 1, x) =` is
  `0.3333333333`), one in a free name is a formula (`x³ ∕ 3 + C`).  A
  definite integral with no closed form is worked out numerically, every
  digit shown right (`integrate(x*tan(x), 0, 1, x) =` is ≈ `0.4280883014`),
  over finite limits; a pole inside is an error that says where.
  An element is `v[i]` or `M[i, j]`, counted from 1 and drawn as a
  subscript (v₂, M₂,₁); in the 2D editor `[` after a name opens it, `,`
  adds the column and `]` closes it.  `v [2]` with a space is still v times
  the vector [2], and `v_0` is still a name with a literal subscript.
  `dimension(v)` is the number of elements.  A worked operation inside a
  larger formula is answered first, with every digit its double has, and
  the rest is worked out as usual: `y[5] - euler(…) =`,
  `2*ttest(data, 5)[2] =` (the test's p-value, doubled).
  **Curve fitting** is a function of two columns, so a fit reads a named
  table's columns, an imported matrix's or any vector the paper computes:
  `polyfit(x, y, n)` (degree 0 to 5), `expfit(x, y)` (y = a e^(b x)),
  `powerfit(x, y)` (y = a x^b, x > 0), `logisticfit(x, y)`
  (y = L ∕ (1 + e^(−k (x − x₀)))) and `regress(X, y)` (y = b₀ + b₁x₁ + …,
  a column of X for each x) answer the coefficients, a vector to index:
  `c := polyfit(t, v, 2)` then `f(x) := c[1] + c[2] x + c[3] x^2`, and a
  plot draws the points `(t, v)` beside `f(x)`.  Each has three companions
  of the same arguments: `…c` a row per coefficient [value, standard error,
  95% low, 95% high]; `…stat` [n, degrees of freedom, r², adjusted r²,
  residual sd]; and `…band` with one more argument x₀ (a vector for
  `regressband`) [ŷ, confidence low, high, prediction low, high].  The
  intervals are the normal ±1.96 standard errors the solve block also
  gives, and a fit is shown only when its residuals check orthogonal to the
  model (the normal equations).
  A **range** is a column of values: `i := 1..5`, `x := 0, 0.25..1` (the
  second value sets the step; `5..1` counts down; with units the step is
  written, `0 s, 0.5 s..2 s`).  A formula that uses a range is worked out
  once per value and answers the column, so `f(x) =` is a table of values,
  `[x, f(x)] =` a two-column table, and `y := x^2` is a range of its own.
  Ranges in one formula run together and must have the same length.  On a
  vector, `+`, `−`, a number's `*` and the functions are cell by cell, and
  so are `/` and `^`, which have no other meaning there (`1 ∕ v`, `v ∕ w`,
  `v^2`, `2^v`); `v*w` is the matrix product, and a square matrix's power
  is the matrix power.  An
  index and a function of vectors take the whole column: `x[2]`,
  `mean(x^2)`, `max(x)`, `dimension(x)`.  At most 10,000 values; a long
  table draws its first 12 rows, `⋮` and its last (copying the result
  keeps every value).  In 2D,
  `..` after a number or a name opens a range and `,` after the first value
  writes its step.
  A vector can be **defined element by element**, in the paper's order:
  `y[1] := 1` and `y[i + 1] := y[i] + h*(x[i] + y[i])` over `i := 1..4` is
  Euler's method written by hand (its last element is `euler(…)`'s answer),
  and `F[n] := F[n - 1] + F[n - 2]` Fibonacci's numbers.  Each definition
  runs over its range in order, reading the elements defined before it;
  together they are one vector, a column like a range's.  An element left
  undefined, or used before it is defined, is an error that names it; a
  matrix is not defined by its elements.
  Matrices and vectors are read the same way (`inverse([1, 2; 3, 4])`
  is `[−2  1; 1.5  −0.5]`, `stdev`, `det`, `cross`, `M^-1`), each element
  with its own digits right.  So are the special functions `gamma`,
  `beta`, `erf`, `erfc` and `lambertw` (`lambertw(x, -1)` the other real
  branch): `gamma(1000.25)` is `2.262577706E2565` and `erfc(10)` is
  `2.088487584E−45`, each an interval with a bound on what its series
  leaves out, and a plot or a solver compiles them in doubles.  `gamma(-3)`
  is a pole, an error.  A unit in a definite integral's or a limit's limits
  is read as a change of variable: with `k := 200 N/m`,
  `integrate(k*x, 0 m, 0.1 m, x)` is `1 J`, and `integrate(1/x, 1 m, 2 m,
  x)` is `0.6931471806`; limits of two dimensions, or in °C or °F (which
  take a difference and `to`, nothing else), are an error.  A formula in
  names with no value is GiAC's, exact (`x^2 + 2x + x =` is `x² + 3x`), and
  a function defined by a dsolve, `Y(x) := dsolve(…)`, is its solution, so
  `Y(1) =` is a number and `Y(u) =` the formula.  What neither answers is
  the region's error, and it says why: a function the paper does not know,
  or GiAC's reason.
- **Units and conversions**: `2 kg`, `3 m/s^2`, `1 m + 1 ft`, results such as
  `6 N`.  Some 150 units are known, from one table anyone can extend
  (`lib/mathpaper/UnitCatalog.js`, a line per unit defined in the units
  above it): torr, mmHg, ksi, kgf, slug, light-year, parsec, ångström, US
  cups and barrels, therm, gray and sievert, curie, lux, poise, stokes,
  gradian, and full names such as `3 feet`.  A unit is its exact definition
  (a horsepower is 745.69987158227022 W, a `kWh` and a `BTU` are known), and
  a unit the source writes that SI would rename is kept (`2 Gy` is `2 Gy`,
  `1 Ci` is `37000000000 Bq`); otherwise a result is shown
  in SI's coherent units with the named one when there is one, without a
  prefix (`100 cm/2` is `0.5 m`, `1 g` is `0.001 kg`); another unit is asked
  for with `to`, which must have the result's dimensions (`2 m to s` is an
  error).  A paper declares a unit of its own as a book writes it,
  `1 nudo := 1852 m/h` or `1 legua := 5572.7 m`: numbers and units (the
  catalogue's and those declared before it), a symbol of two or more letters
  and no digits that is not a unit already.  It is then a unit like the
  catalogue's -- `12 nudo`, `30 km/h to nudo` is `16.1987041 nudo`, Insert >
  Unit lists it under its quantity -- in that paper only.  **Units of your
  own**, which every paper has, are made in Insert > Unit: **New unit…** asks
  for the symbol, what it is worth (`1852 m/h`), a name and a quantity, shows
  what it reads as it is typed (`1 nudo = 0.5144444444 m/s`) and keeps it in
  the settings; **Edit…** and **Delete** change your own (a unit a paper
  declares is the paper's to change).  A paper written with them reads
  only where they exist, unless the preference to carry them is on: then a
  saved paper keeps a copy of the ones it uses (and those their definitions
  use), which wins over yours of the same symbol, and opening it says when
  they differ.  A unit the paper declares wins over both.  `to` also takes a
  quantity the paper defines as a name (`v to nudo` after `nudo := 1852
  m/h`), alone or with units (`to legua/h`, `to legua^2`).  The compounds metres per second, `m/s^2`, `ft/s^2`, `kg/m^3`,
  `g/cm^3`, `lb/ft^3` and `m^3/s` / `L/s` are listed with their quantity, so
  **Convert to…** works on accelerated and density results too.  An angle
  rate converts to a frequency in turns (`1 rpm to Hz` is `0.01666666667 Hz`,
  `1 Hz to rad/s` is `6.283185307 rad/s`), and a plain number to a pure angle
  is in radians (`asin(1) to °` is `90°`).  `°C` and `°F` are a temperature after their number: two of them
  subtract to a difference in K (`20 °C - 10 °C` is `10 K`), a difference in
  K adds to one, and adding two or multiplying one is an error.  `2 m to ft`
  converts (an arrow is no conversion: `2 m → ft` says to write `to`); the
  word is drawn upright, and the value, the word and the unit are
  slots of the 2D editor, so a click on `to` or on the unit it has not got yet
  plus `Backspace` takes the conversion away.  A conversion with no unit is
  reported (*a conversion needs a unit after `to`*) instead of being read as
  the word `to` times the value.  The Units palette has a **to** button that
  inserts the conversion with two slots, and a math region's context menu has
  **Convert to…**, which lists the units of the result's quantity (found by
  dimensions, so `N⋅m` is Energy) and appends `to <unit>`, replacing an
  earlier target.
- **Symbolic rewriting**: `factor(x^2 - 1)` is `(x − 1) ⋅ (x + 1)`,
  `simplify((x^2 - 1)/(x - 1))` is `x + 1`, `expand((x + 1)^2)` is
  `x² + 2x + 1` and `normal(1/x + 1/y)` puts a sum over one denominator.  Insert >
  Function and the Functions palette list them, and **Math > Simplify/Expand/Factor**
  wraps the selected formula (an equation's left side or a definition's right
  side).
- **Unknown functions are named**: `sinn(x) =` is an error, *sinn is not a
  function the paper knows*.  A name nothing defines is kept: `w*3 =`
  answers `3w`, drawn in amber, with *not defined, kept as a symbol: w*,
  counted as a warning in the status bar and listed by **View > Problems…**.
- **Base units over a stranger's unit**: a result is never named in grays,
  sieverts or katals (`(3 m/s)^2`, `g h`, `2 mol/s`) but in base units,
  `9 m²/s²`, unless the formula asks for one with `to`.
- **A slash is drawn the way it is computed**: with a space on each side it
  divides by the whole product after it (`6 / 3 m` is 6/(3 m)); written
  tight, by a number with its unit (`2.010 kg/0.010 kg` is a ratio of
  masses), and between two plain numbers it is a fraction (`6/3 m` is
  (6/3) m).  The sheet draws the same grouping, and the source written back
  carries the parentheses.
- **Numbers side by side are a product**, as the sheet draws them:
  `4 1/s` is 4 Hz.
- **No quiet wrong answers**: a sum whose units do not match (`2 kg + 3 s`,
  `2 m + 3`) and a division by zero are errors in their region, a
  definition's (`x := 2 m + 3`) included.  Angles count as dimensionless (`2 rad + 3`).
- **Standard gravity is ℊ**, the script g on the Calculator palette:
  9.80665 m/s² wherever the paper computes (formulas, solve blocks, ODEs,
  plots), drawn as its own slanted sign, so `g` alone stays the gram and a
  name a paper may define.
- **A definition that hides a unit says so** when the paper also writes
  that name as a unit: after `m := 2 kg`, a later `20 m` is 20 times the
  mass, and both regions warn (`m is the paper's m, not the metre`).  A name
  such as `F` or `t`, defined and never written after a number, says
  nothing.
- **A single letter is a name unless it is written as a unit.**  A letter
  the paper does not define is an SI unit only if it is one of
  `m g s A K N J W V C F H T L S Ω`; `t`, `h`, `d`, `l`, `a`, `b`, `u` and
  the Greek `φ`, `ρ`, `σ`, `α`, `γ`, `τ`, `θ`, `δ` are names (with the
  *not defined* warning) unless they follow their number (`3 t`, `2 h`),
  sit under a quantity (`60 km/h`) or follow `to`; `5*t` and a function's
  parameter (`k(t) := 2t`) are the name, in a number and in a formula GiAC
  writes out.  `e`, `i`, `π`, `c` and `G` keep their meaning, and a
  definition always wins.  Greek names can be defined (`ρ := 1000 kg/m^3`).
- **Definitions in dependency order**: a definition can use a value written
  below it; cycles are reported per region.
- **Significant digits** in the strip above the sheet: results, formatted
  solve/ODE values and the PDF follow the document's precision (1–15,
  default 10).  A formula's own **result format** (General, Decimal,
  Scientific or Engineering, with places, threshold and trailing zeros) is
  applied to the value, not to its text, so its digits are right too (`1.005`
  to two places is `1.01`, where a double rounds it to `1.00`), and its unit
  is unprefixed: `v =` is
  `1.234 × 10⁻⁴ m ∕ s`, not `123.4 µm ∕ s`, and engineering leaves out a
  `×10⁰`.  The title is ordinary page text drawn with its own style; it
  is edited in Document properties, not in an input beside the toolbar.
- **Reuse of unchanged results**: an edit to an expression or text keeps the
  other expressions, solves and ODEs from being recalculated; a definition
  change invalidates only the regions whose names depend on it, directly or
  through another definition.
- **Calculation in the background**: the paper is evaluated in a worker
  (a Bintana `Task`), so the window scrolls, zooms and takes typing while a
  pass runs; the status bar says *calculating…*, and the PDF and printing wait
  for the answer; a worker that does not answer leaves the paper to be
  evaluated in the window.  A 3D plot's scene is built in another worker
  (`SceneTask`) and comes back as plain data the window compiles again; a
  plot waiting for its turn says *calculating…*.
- **A 2D typesetter**: fractions, powers, roots, calls, parentheses, integrals,
  sums, products, derivatives, limits, matrices and comparisons.  It is STIX
  math type and carries editable **slots**.  A quantity over a unit keeps the
  unit together: `1.234 × 10⁻⁴ m/s` sets the value beside a fraction of `m`
  over `s`, not under one bar with it; `1/3` and `x/y` are fractions of the
  whole ratio.
- **A 2D cursor editor**: click a term or a character, type, wrap in `/`, `^`,
  `+`, `-`, `*`, `=`, use `a/b`, `x²`, `√`, `∫`, `∑` and matrix templates,
  select with `Shift`+arrow or handles, move/copy with `Ctrl`+drag, and edit
  matrix rows/columns, assignment names and function parameters.  The
  region's own undo/redo restores the cursor and caret with the source.
- **LaTeX input**: a pasted formula is drawn in 2D and evaluated through
  its linear reading, and the math region's `TeX→` button rewrites the
  source as linear math.  The formula's right-click menu offers the same
  conversion (**From LaTeX…**), **From MathML…**, and **Linear source…** to
  edit the source as text.  **Copy result as LaTeX** and **File > Export
  LaTeX** write a result from its tree: `6\,\mathrm{N}`,
  `\frac{\sqrt{2}}{3}`.  A table exports as the sheet shows it, in LaTeX
  and MathML alike: its name above it, each column's alignment (a cell
  aligned apart is a `\multicolumn`), its rules, and each cell's bold,
  italic, colour and background.  A plot exports as words: its curves, a fit
  by its model, a 3D fit by the formula it found and its r², the data sets
  and the range drawn -- "over the data's x range", or a 3D range "(from
  the data)".
- **Numeric solve blocks**: linear systems, weighted least squares, nonlinear
  systems with multiple roots, a line search for Newton/Gauss-Newton, optional
  guess and bounds, scalar definitions, a one-equation units fallback, and a
  `minerr` mode with box bounds and inequality constraints.
- **Optimization**: `minimize(f, vars, constraints, guess)` and `maximize`
  return the optimal variable values, with declared units (`x to m`),
  inequality and equality constraints, chained bounds and a deterministic
  multi-start augmented Lagrangian with KKT polish; `linprog(c, A, b, Aeq,
  beq, lb, ub)` is a two-phase simplex for linear programs.
- **ODE regions**: explicit equations of order 1–6 (`y'' = f(x, y, y')`
  and higher), one or more variables, or an index-1 DAE; fourth-order
  Runge-Kutta, adaptive Dormand-Prince or implicit Euler for stiff equations,
  units in x and the states, events that stop or record, final values and
  solution curves in the PDF.
- **Data** is a table: imported raw or typed on the sheet, a name makes its
  columns vectors of the paper, and formulas do the rest -- `mean`,
  `stdev`, `median`, `min`, `max`, the fit functions with their errors,
  intervals and bands, and a 2D plot of the points with the fitted curve
  (**File > Templates > Data and a fit**).
- **Matrices are formulas**: `A := [2, 1; 1, 3]` (typed in 2D, inserted
  with **Insert > Matrix…** or the toolbar's matrix button at a chosen size,
  or imported from a sheet), then `det(A) =`, `A^-1 =`, `transpose(A) =`,
  `rank(A) =`, `trace(A) =`, `eigenvalues(A) =` (real or complex, each
  checked against the numeric spectrum), `eigenvectors(A) =`,
  `P, L, U := lu(A)`, `Q, R := qr(A)`, `U, S, V := svd(A)` and `svds(A) =`,
  `A*B =`, and `x := linsolve(A, b)` with x in b's shape, so `A*x - b =`
  is the residual.
- **Region actions**: duplicate, copy to the system clipboard, paste a region
  or the whole page; with a region selected, **Ctrl+C**, **Ctrl+X**,
  **Ctrl+V** and **Ctrl+D** do the same and **Ctrl+Z**/**Ctrl+Shift+Z** undo
  and redo the sheet.  A pasted region (or page) lands at the sheet point
  last clicked — a left click on a blank spot or a right click for the
  context menu — keeping the relative layout of a multi-region paste and
  staying inside the page.  The toolbar's copy button copies the selected region,
  or every region when nothing is selected.  A region's right-click menu also
  copies its **result** (and the result's LaTeX when the calculator supplies
  it), moves it to another page, and for a formula offers its **linear
  source**, **From LaTeX…**, **From MathML…**, a **Matrix** submenu for a row
  or a column and a **Function** submenu for a parameter.  **Edit > Copy the region as an
  image** puts the selected
  graph, text, formula, table, matrix, solve/ODE block or image on the
  clipboard as a PNG.  Each is
  undoable.
- **Importing a table** is raw: **File > Import a table…**, a CSV, TSV or
  `.xlsx` dropped on the sheet, or cells copied from a spreadsheet and pasted
  with **Ctrl+V** open one dialog that shows the cells as a spreadsheet does
  (columns A, B, …, rows from 1, a workbook's sheets to choose from).  A
  drag over them -- or a heading, for whole columns or rows -- or a range
  written as `A2:C20` chooses what comes in, a check says whether its first
  row names the columns, and it comes in as a **table** (its cells as they
  are written, `1,5` included, with an optional name that makes it part of
  the paper) or as a **matrix of numbers** under a name, refused when a cell
  is no number.  Nothing is added: no summary, no fit, no chart; a column
  whose cells are all numbers lines up on the right.  A table
  imported from a file remembers it (beside the paper, its path relative,
  so the two move together; **Save as** elsewhere finds it again), and its
  menu's **Reload from …** reads the same sheet and range again -- a range
  that reached the last row takes the rows the file has gained -- keeping
  each cell's look and the columns'.  Table settings show the file and can
  forget it.  A table longer than its page goes on in **frames**, as a long
  text does: its menu's **Continue on the next pages** cuts it to what fits
  under it and adds a frame a page for the rest, linked in a chain, the
  heading repeated in each.  It stays one table -- one name, one set of
  vectors -- and nothing is lost when printing.  A table imported with more
  rows than fit its page is laid out in frames at once.  A frame is edited on
  the sheet as its slice of the one table: the heading it repeats is not
  edited there, a row added or removed is the table's, and the cursor goes on
  into the next frame past the last row of one (Up from the first row, back).
- **Drag and drop**: a `.mpaper` dropped on the sheet opens it, a table or
  a workbook is imported as above, and a PNG, JPEG, WebP, BMP or TIFF is an
  image.  **Ctrl+V** on the sheet does the same for a picture copied from
  another program.
- **Save/open** `.mpaper` (JSON, no hidden state), with each region's page and
  rectangle saved beside its source; **PDF export** draws those same
  coordinates, with wrapped text, 2D source, solve blocks, ODE curves and
  plots (a plan plot's y range, equal scale, labels, axis names, curve
  styles and legend are written beside it); **LaTeX export** with prose, math
  source/results, data, matrices, solves and ODE results; and a **sheet**
  where double-click edits a formula
  in place (no panel), with a global math palette and `+`/`-`/`0` zoom,
  **MathML HTML export** that shows each formula's source beside its MathML,
  and **MML→** in a math region converts pasted MathML back to linear source,
  including `mstyle`, `semantics`, `mfenced`, `menclose` (a radical too),
  `mpadded`, `msubsup`/`munderover`, `mmultiscripts`, displayed binomials
  and namespaced tags.
- Recalculate after a pause while typing, or `F9`/`Ctrl+R` / **Calculate**.
  With **Math > Automatic calculation** off, the sheet still re-measures as
  you type and evaluates only on F9; a result older than its region's inputs
  is drawn in amber, and the status bar counts the results that need
  **Calculate**.

## Requirements and run

The paper's numbers, units, solvers, ODEs and plots are its own.  Its
calculus -- derivatives, integrals, limits, series, `→`, dsolve, a formula
in names -- is GiAC's, through the **giacflow** library from
[`bintana-giac-flow`](../bintana-giac-flow) and its program,
`giac-flow-server`, which also gives **Show steps** and **What is this?**.
Without the program the paper starts and computes its numbers, and a
calculus region says it has no answer.  Build it once, or install it:

```sh
# A sibling checkout, not installed
cd ../bintana-giac-flow
LIB_ONLY=1 ./build.sh      # the interface only
# or, with FlowCE and its host tree: ./build.sh  (GiAC and the step engine)

cd ../bintana-math-papper
BINTANA_LIB_PATH="$PWD/lib:$PWD/../bintana-giac-flow/build/lib" \
    ../bintana/build/bintana-gui .
```

`BINTANA_LIB_PATH=.../bintana-giac-flow/lib` (the source tree, without building)
also starts the paper, with the step actions absent.  Without `giacflow` at all,
`uses: ["giacflow?"]` leaves it out.  If the library is installed in the
normal Bintana search path, simply:

```sh
bintana-gui .
```

A paper can be written without the window, for a batch or a test:

```sh
bintana-gui . paper.mpaper --pdf=paper.pdf
```

A copy with somebody's name on it -- one PDF per student, so that a copy
that is passed on says whose it was -- takes the watermark from the command
line, over the paper's own, without changing or saving the paper:

```sh
for name in "Ana García" "Luis Pérez"; do
  bintana-gui . exam.mpaper --pdf="exam-$name.pdf" \
      --watermark="$name" --watermark-repeat --watermark-gap=40
done
```

`--watermark=<text>` turns the mark on with that text (`{title}`, `{page}` and
`{pages}` work; an empty `--watermark=` takes the paper's own away);
`--watermark-repeat` tiles it over the page, `--watermark-gap=<pt>`,
`--watermark-angle=<degrees>`, `--watermark-opacity=<percent>` and
`--watermark-size=<pt>` set the rest, and any of them alone turns the paper's
own mark on.  A number that is not one writes `error: …` on the console and
exits 2 without a file; a paper or a file that cannot be written exits 1.
The window opens for a moment, so on a machine with no display run it under
`xvfb-run`.

`--check` evaluates the paper instead, prints one line per region error (and
one per region dropped on open), and exits 1 when there is any; a clean paper
prints `ok: <paper>` and exits 0.

```sh
bintana-gui . paper.mpaper --check
```

The same run writes `--capture=<dir>/window.png` or `--mathml=<file>.html`
instead, and closes.  `--check-welcome` starts with no paper and asserts the
welcome page: nothing is open, the commands that need a paper are greyed, and
New, Open and the recents are the ways in.  `--check-pages` opens a
multi-page paper and asserts that every page has a thumbnail and that the one
a page opens is the one marked.  `--check-split` opens a paper and asserts
that the sidebar divider moves and that the sheet's own width is only the
minimum the Scroller is handed.

The app opens on the welcome page, whose *Open Getting started* door opens
`examples/getting-started.mpaper`, the read-only tutorial that links every
other example (a build without the examples falls back to the small example).
**Notation** opens a sheet with every
form the 2D typesetter knows.  **Help > Keyboard shortcuts** (F1) lists every
key of the sheet, the formula editor and the text editor.

## A calculation paper

```text
mass := 2 kg
accel := 3 m/s^2
force := mass*accel
force =
```

The last line shows `6 N`.  Definitions can be used before they are written;
the engine orders them by dependency.  A function:

```text
f(x) := x^2
f(3) =
```

**Names can collide with units.**  `m` is the metre and `F` is the farad, so
`m := 2 kg` shadows the unit and `3 m/s^2` changes meaning.  Prefer names such
as `mass`, `accel` and `force`.

### Solve blocks

A solve region has equations (one per line), comma-separated variables, and
optional `guess`, `bounds` and `weights`.  The sheet and the PDF set the
equations and the answer as formulas, in the paper's math style, with a
row per root; the residual and the diagnostics are small print.

```text
x + y = 3
x - y = 1
variables: x, y
```

answers `x = 2, y = 1`.  Linear systems are solved exactly; more equations
than variables use weighted least squares when `weights` is present.  A
nonlinear system uses Newton/Gauss-Newton from deterministic seeds and reports
all distinct roots.  A system in three or four variables starts from a 3×3×… grid
over the box (or −1, 0, 1), so a Lagrange system in `x, y, λ` finds every
constrained extremum without a guess; a guess in `find` mode narrows the
search to that one root.  A seed where an equation has no real value (`sqrt(x)` at
x < 0) is given up rather than the block, and when no seed finds a root in the
domain the block says there is no real solution:

```text
x^2 = 4
variables: x
```

answers `x = 2; x = -2`.  `guess: -3` chooses `x = -2`; `bounds: x: 0..5`
keeps only `x = 2`.  A guess or a bound may be an expression such as
`pi` or `2*pi`, and a one-variable guess may use a decimal comma (`3,5`);
a guess or a bound may also carry a unit, converted to the unit the
variable has, declared or inferred (`guess: 100 cm`, `bounds: x: 0 m..5 m`).  Set `mode` to
`minerr` to minimize the
weighted squared residuals instead of requiring zero, with optional
inequalities in `constraints` (minerr is unitless: a declared unit is
refused):

```text
x = 2
variables: x
mode: minerr
constraints: x <= 1
```

answers `x = 1`, reports `equation residual = 1` and `x <= 1 (ok)`.
`x = 0; y = 0` with `x + y >= 2` answers `x = 1, y = 1`.  The penalty rounds
find the basin and an active-set KKT polish holds the constraints on their
boundary exactly (`x = 3; y = 0` with `x² + y² <= 4` answers `x = 2, y = 0`).
A guess in `minerr` is the first of several deterministic starts, so the best
feasible minimum is returned even when the guess sits in another basin; the
search is still deterministic and local to those seeds, not a global optimizer.

Scalar definitions such as `a := 2` can appear in the
coefficients.  A single equation, or a square system without guess, bounds or
weights, is GiAC's exact solve when the numeric path cannot take its units,
each solution checked in every equation and written by Numeric:

```text
x*3 m/s^2 = 6 N
y = 2 m
variables: x, y
```

answers `x = 2 kg, y = 2 m`.  A unit can be declared with brackets:

```text
variables: x [kg]
```

or inferred from the equations when only one variable in an equation has an
unknown unit.  An overdetermined unit system uses a unit-aware least-squares
fallback; weights may carry units, and they must make the weighted residuals
commensurable.  The answer and its confidence intervals carry the variable
units; the residual is listed per equation in that equation's unit.

A numeric answer also reports `max residual` under it: zero for an exact
system, non-zero for a least-squares fit.  A **linear or nonlinear
least-squares fit** with spare equations also reports standard errors, the
covariance matrix and the condition number of the weighted normal matrix; the
nonlinear case uses a numerical Jacobian at each root, plus a 95% normal
interval from 1.96 standard errors.  A nonlinear solve also reports its
Newton/Gauss-Newton iteration count and the residual it stopped at.
A square system has no residual degrees of freedom, and symbolic/unit answers
omit the diagnostics.

### Optimization

`minimize(f, vars, constraints…, guess)` and `maximize` return the values of
the variables at a local extremum, in the order they were written: a scalar
for one variable or a row/column vector matching `vars`.  A variable declares
its unit with `to`; the objective and every constraint are compiled with those
units and checked for dimension:

```text
minimize(0.5*(100 N/m)*x^2, x to m, x >= 1 m) =
```

answers `1 m`.  The remaining arguments are constraints written as relations
(`<=`, `<`, `>=`, `>`, `=`), or a vector of relations; chained bounds
(`0 <= x <= 5`) are read as two constraints.  An optional guess vector may
appear among them (plain numbers are in the variable's unit, quantities are
converted to it).  Without a unit declaration a variable is dimensionless:

```text
minimize(x^2 + y^2, [x, y], x + y >= 2) =
maximize(x*y, [x, y], x + y <= 4, x >= 0, y >= 0) =
linprog([-3, -2], [1, 1], [4]) =
```

answer `[1  1]`, `[2  2]` and `[4  0]`.  The search is deterministic and
local: a seeded grid plus a Halton spread starts a BFGS solve of the augmented
Lagrangian, and the best feasible point is polished by a Newton KKT step on
its active constraints (including redundant ones at a vertex).  A constant
linear objective with no minimum says the optimization did not find a
stationary point rather than returning a huge value.  The objective or a
constraint with units that do not match is a region error, as is an affine
temperature unit.

`linprog(c, A, b, Aeq, beq, lb, ub)` minimizes `c·x` subject to `A x <= b`,
`Aeq x = beq` and `lb <= x <= ub`; empty or omitted matrices/bounds skip
those constraints, `x` starts nonnegative when `lb` is absent, and `-∞`/`∞`
express unbounded sides.  Its result has the shape of `c`.  It takes plain
numbers (use `minimize`/`maximize` with units), solves with a two-phase
simplex and Bland's rule, and reports an infeasible or unbounded program.

### ODE regions

The sheet and the PDF set a single equation as a formula (`y′ = −y`,
`y″ = …`); a system and a DAE are written out.

```text
y' = -y
x0 = 0
y0 = 1
x1 = 2
steps = 40
```

answers `y(2) = 0.1353352979` and draws the solution curve.  `x1` may be
two ends around x0, `x1 = -1, 1`: the region integrates from x0 to each and
draws the solution on the whole interval (`y(-1) = 3; y(1) = 3` for
y' = 2x, y(0) = 2).  Filling
`tolerance` (for example `1e-8`) switches to an adaptive Dormand-Prince 5(4)
method: it chooses its own internal steps and `steps` becomes the number of
points in the drawn curve.  A system uses one equation per line and one
initial value per equation:

```text
y1' = -y1
y2' = -2*y2
y0 = 1, 1
```

The state names are `y` for one equation and `y1..yn` for a system.  The
**order** selector turns one or more equations into `y'' = ...`, `y''' = ...`
and higher; `y0` has one initial value per equation and `initial derivatives`
takes one comma-separated value per lower derivative, grouped by derivative
level.  The result and legend report `y1`, `y1'`, `y2`, ... and the expressions
can use those derivatives.  Adaptive integration reports an error when the
tolerance is not positive or the step becomes too small.

The `event` field takes one event per line (or semicolon).  Each line is an
expression over `x` and the state names; its prefix may say `up`/`rising`,
`down`/`falling`, `stop` (the default) or `record`, in any order.  For example,
with `event: y - 0.5` on `y' = -y`, the answer is
`y(0.6931471806) = 0.5 (event)` and the curve ends there.  With several stop
events the earliest allowed crossing wins and the answer names it, for example
`y(0.1053605157) = 0.9 (event 2 down)`.  A `record` event lets the integration
continue, writes a line under the result and marks its state on the curve:

```text
event: record down: y - 0.9
       stop down: y - 0.5
```

shows the final `(event 2 down)`, `event 1 down at x = 0.105...: y = 0.9`
and a dot on the curve at that point.  Events apply to fixed, adaptive and
stiff integration.

Both x and the states may carry units.  `x0` and `x1` must have the same unit;
`y0` may carry its own unit per state.  A right-hand side in the state's unit
is read per x unit, and an explicit `state/x` unit also works:

```text
y' = -y
x0 = 0 min
y0 = 1 km
x1 = 2 min
```

answers `y(2 min) = 0.1353352836 km`.  A unit mismatch, such as `y^2` for a
state in `km`, is reported instead of integrated.  For a higher-order equation
the right-hand side is the highest derivative, so with units write it
explicitly, for example `y'' = -y/(1 s^2)`, `y0 = 1 m`, `y'0 = 0 m/s`.  Time states are
kept in seconds internally; the result says so.

The **DAE** checkbox turns the expression into index-1 equations in `y1..yn`
and their derivatives, one per line, with one initial value per equation.  The
**Reduce** selector differentiates each algebraic constraint once or twice and
uses the differentiated equation in the integrated system, while the original
constraints are still projected after every step.  It needs one algebraic
equation per algebraic variable; the second differentiation also needs an
explicit `y_i' = f_i` equation for every state the constraint depends on, and
is noticeably slower.  For
example:

```text
y1' = -y2
0 = y1 + y2 - 1
y0 = 0, 1
```

It uses backward Euler with Newton and a line search, fixed-step or adaptive
by step doubling when a `tolerance` is set.  After each accepted step the state
is projected the shortest distance back onto the algebraic constraints, so an
index-2 constraint does not drift.  Initial values and `x0`/`x1` may
carry units; write derivative terms with their rate unit, for example
`y1' = -y2/(1 s)`.  Before the first step the initial state is moved the
shortest distance onto the algebraic constraints, and the result names what
changed; a constraint that cannot be satisfied is reported instead of failing
inside Newton.  A constraint that does not determine an algebraic variable
(an index-2 or higher constraint) is still enforced numerically by the
implicit step, but there is no symbolic index reduction.  Events may use the
state names (`y1`, `y2`, ...) and derivatives (`y1'`, `y2'`, ...); a
derivative event starts being checked after the first step.  An algebraic
state's derivative is solved from the differentiated algebraic constraints
when they determine it, and refused with a request for index reduction when
they do not.

The **stiff** checkbox switches to an implicit method with a Newton step:
implicit Euler at fixed steps, or adaptive implicit trapezoidal steps when a
`tolerance` is present.  `steps` is the step count (and the plotted sample
count in adaptive mode).  It is the stable choice for an equation such as
`y' = -1000*y`.

### Plots

A plot region has its curves and an x range; each curve has a kind, its
own color and line and a legend entry, and its formulas are pieces the
settings dialog edits in the paper's 2D editor, under one bar of tools:
a **function** y = f(x) such as `sin(x)` (or x = g(y)); a **parametric**
curve, x(t) and y(t) with t from one value to another, drawn with arrows
the way t runs (from 1 to 0 runs it backwards); a **polar** curve r(θ); an
**implicit** curve `x^2 + 4y^2 = 4`; a **family** `x^2 + 4y^2 = C` for
C = 1, 2, 4; a **region**, one inequality a row (`x^2 + y^2 <= 4`,
`y >= x`), shaded where every one holds, its edge dashed where one is
strict, as the natural domain of a function or an integration region is
drawn; a **vector field** (P, Q) and its field lines through given points,
oriented by the field; and the **points of two vectors** of the paper
(ranges, vectors, a vector defined by its elements), a line through them
with a dot on each or the dots alone, so Euler's method by hand is drawn
beside the exact solution; a **histogram** of a vector, with a number of
bins or Sturges' (⌈log₂ n⌉ + 1); and a **box plot** of a vector at an x
(the median, the quartiles as medians of the halves, whiskers to the
furthest values within 1.5 IQR and the values past them as dots), so data
in a table is drawn as the data region drew it; a **fit** of two vectors
(a polynomial of degree 0 to 5, exponential, power or logistic, by the fit
functions' least squares) drawn across the plot with, if asked, its 95%
confidence band, prediction band or both shaded around it; and **points
with error bars**, ± y a vector of the paper or one number, ± x if given.
Shading is drawn under every curve's lines and dots, whatever their order.
A named table's menu has **Plot the columns**: each column of numbers as
points against the first, in a plot under the table.  A fit, error bars, a
histogram or a box added to a plot that already draws points takes their
vectors to start with.  Histograms in one plot
share their bins, and an automatic y range holds every value of points,
bars and boxes.  `histogram(y, 8)` and
`box(y, 2)` pasted as a line are split the same way.  A whole line written as a function, as an
exercise writes it -- `(cos(t), sin(2t)), 0 <= t <= 2pi`,
`x^2 + 4y^2 = C, C = 1, 2, 4`, `field (2y - x, x) through (1, 0), (0, 1)`
-- is split into its kind's fields.  The columns are in SI and of one length;
the x range is still the plot's own.  A plot
with a region has **Iterated integral** in its context menu: **Integrate in
y first (dy dx)** or **Integrate in x first (dx dy)** reads that region's
bounds off the inequalities (splitting into bands or several outer intervals
where needed) and inserts the exact iterated integral under the plot as a
math region the paper evaluates; a region with no finite bounds is refused
rather than clipped to the plot's range.  Beside the
x range a plot takes a **y range** (empty fits the curves and ends on round
values) and **equal units**, so a circle is round.  Either axis can be
**logarithmic**: check **log x** or **log y** (both for a log-log plot).
A logarithmic axis needs positive bounds and positive values, and equal
units is disabled; the marks fall on powers of ten (1, 2 and 5 on a narrow
span), functions are sampled evenly by decade, and a value outside the
positive domain is left out rather than drawn at a made-up place.  A field
is refused on a logarithmic axis with a message.  The grid lines fall on
round values (1, 2 or 5 times a power of ten) and both axes write them.  Every line but a graph is plain arithmetic
with the paper's constants.  A graph written in that plain arithmetic is
sampled by its compiled form, not one calculator call per point; a unit or
a function with no compiled form keeps the calculator.  `examples/plane.mpaper` has six exercises drawn
this way: a natural domain, orthogonal families, two areas by Green's
theorem, field lines and a circulation along a half circle.  The optional **labels**
field takes one comma-separated label per curve, so `velocity, position` names
the two curves above.  The legend's swatch is a line, a dot for points
not joined, or a filled square for bars and boxes, and **Colors** gives
the plot a palette the curves take in turn (default, warm, cool or gray).
The x range can be **from the data**: the points', bars', fits',
histograms' and boxes' own, with a little room (a pan or a zoom makes it
the person's again); Plot the columns starts that way.
**Drag** the canvas to pan and **scroll** over it to
zoom around the pointer; the range fields follow and are saved with the
document.  The plot's **settings** (double-click the region, or its menu) carry
the same canvas as a **live preview**: an expression or a range takes effect
as it is typed, and Cancel puts the region back.  A plot can also be a
**bar chart** (vertical, or **Horizontal bars**) or a **pie / doughnut
chart** (a **Hole (%)** from 0 to 90): the values are a vector or a column
of the paper, the optional labels one per value (comma-separated in the
dialog) and a pie's legend gives each label with its percentage.  One chart
holds the plot alone (a bar or pie cannot be mixed with other curves, and a
plot holds one chart); a chart exports with its labels and hole in the
plot's description.

### 3D plots

**Insert > 3D plot (surfaces)** draws surfaces (twelve at most), the curve two of
them meet in, and the references an intersection exercise needs.  Its settings
are a list of objects -- surfaces, points, curves `X = g(t)`, intersections,
tangent planes -- and the panels drawn beside the figure: the
projection, the cut with `y = 0` and as many level-curve panels as there are
surfaces to name -- with the fields of the selected one below it, and a Scene
tab for the range, the axes and the planes.  An object that names a surface keeps it when the list
is reordered, and goes with it when it is removed.  A surface has a kind --
an equation, a parametric surface X(u, v) or a body -- and that kind's
fields, each formula in the paper's 2D editor under one bar of tools (a/b,
x², √, ∫, ∑, undo and the 2D/text switch) that acts on the field the focus
was in.  An equation may also be picked from the equations the paper
already has: an equation in x, y or z, or `f(x, y) := ...` as `z = f(x, y)`.
A whole line written in the equation, as the guides write it, is split into
its kind's fields: `X = (cos(u), sin(u), v), 0 <= u <= 2pi, 0 <= v <= 1`
becomes a parametric surface and `x^2 + y^2 <= 1, 0 <= z <= 2` a body of
three rows; the paper keeps the pieces, never the line.
Data come into a 3D plot as they come into a 2D one.  **Data points** are an
object of the list: three vectors of the paper of one length, a dot each (an
open ring where an opaque surface covers it), joined in their order when
asked.  A surface's kind may be a **fit to data**: z fitted on x and y by
least squares, a plane `a + b x + c y` or the quadratic with `x²`, `x y` and
`y²` too, drawn as the `z = f(x, y)` it gives -- so its level curves, cuts,
intersections and tangent planes are any surface's -- with the formula and
r² in the key and, when asked, its **residuals**, a thin line from each point
to the surface.  The Scene tab's range can be **from the data**: the points'
and fits' own, z taking in the fitted surfaces, with a little room.  A named
table's menu has **Plot the columns in 3D**: the first two columns of
numbers are x and y, each other one a set of points over them.
A surface is the equation as it is written: `x + y + z = 5`, `z = sqrt(x^2 + y^2)`,
`x^2/4 + y^2 = 2y`.  One written `z = f(x, y)` is read as it stands; one with
`z` elsewhere is solved for `z` by GiAC, each root checked in the equation
where it is real (a sphere's two caps); one without `z` is a cylinder over
the xy plane.  An explicit surface is sampled over the
square range or, for a surface of revolution, a disc around the z axis; it
may use the paper's definitions.  Where the expression is undefined at a
sample but both sides approach the same value -- `sin(x)/x` on `x = 0` -- the
grid fills it with that limit, so the surface is not cut; a pole or a jump
(`1/x`, `sign(x)`) stays a hole.  A surface with no single explicit piece is
**implicit**: `F(x, y, z) = 0` meshed in the whole box (marching
tetrahedra).  That is automatic when `z` comes in two branches (a sphere, a
torus, `x^4 + y^4 + z^4 = 16`) or cannot be solved for (`z^3 + z = x`,
`sin(x) + sin(y) + sin(z) = 0`), and the **Implicit** domain asks for it; it
needs plain arithmetic, without units.  A function the paper defines, also
by cases (`h(x, y) := cases([x^2 + y^2, x >= 0; -x^2 + y^2])`), is
written out with its arguments, so it is plain arithmetic too, in a 3D plot
and in a 2D plot's implicit curves and families (`h(x, y) = C, C = 0, 25,
100`).  A surface may also be written piecewise directly:
`z = cases([x^2 + y^2, x >= 0; -x^2 + y^2])` (with a final else row) or
`z = if(x >= 0, x^2 + y^2, -x^2 + y^2)`.  The three axes have equal units unless the z range is more than
twice the wider of x and y, or under a quarter of it: then z is drawn
shorter or longer by a whole ratio, written beside the axis, `z (1:8)` for
z = y² − x² on [−8, 8]², `z (×3)` for sin(x)/x; the numbers on the axis
stay z's own.

Every surface is read as `G(x, y, z) = 0` (`z − f` for an explicit one) and
compiled to a JavaScript function when it is plain arithmetic, which is
hundreds of times faster than evaluating it point by point.  The curve is where
the second surface's `G` changes sign on a fine mesh of the first, and each
point is moved onto both surfaces by Newton's method, so it is exact to
about 10⁻¹³; two cylinders meet in vertical lines this way.  A unit that
cancels and a function the paper defines are compiled too; a surface no
closure reads (a unit that stays, a function the paper does not know) is
its plot's error, which says why.  A closed curve starts at its rightmost point and runs
counterclockwise or clockwise seen from +z; an open one runs **from** one
point **to** another, and that stretch is drawn thicker.  The figure marks
what it can compute: the start, the centre, the radius and the height of a
circle, the highest and lowest points, the vertices of the surfaces, and any
points you name (`P_0: 0, 2, -2`).  An exact value is written with `=`, an
approximate one with `≈`.

The coordinate planes pass through O and the axes are numbered on
themselves; the curve is projected onto `z = 0` with dashed drops.  Where a
surface is in front of the curve, that stretch is drawn dashed and lighter,
and the key says so.  Surfaces are opaque and smoothly shaded, with their
outline drawn where they turn away from you, and the side you see from
below (the inside of a pit or a sphere) darker; what a surface covers --
the curve, its projection, the drops, another surface's outline -- is
dashed or faint, and a point it covers (the centre of a circle inside a
solid) is an open circle, with a row in the key.  The **see-through**
box beside a surface in the dialog makes that one translucent, the side
seen from below then fainter: a sphere seen through with the plane that
cuts it opaque, or the other way round.  An
explicit surface carries faint mesh lines, so a slope shows down to where
it meets a flat part, and its outline goes on past the point where it
would stop, fading as the surface flattens, as you would draw it by hand.  The view
is the book's (x towards the reader) unless that would see a plane or the
curve edge on, in which case it turns about z just enough.  The panels
beside the figure show the projection on the xy plane, the cut with `y = 0`
and the level curves, one over the other.  Labels are placed away from the numbers, the lines, the curve and
each other, and the key's equations are typeset like a formula.

**Tangent plane** (the dialog's last tab) draws a translucent plane tangent
to one surface at a point, with the tangency point marked `P`: write `1, 1`
for `z = f(x, y)`, `1, 2, 2` on an implicit surface, or `u, v` on a
parametric surface.  Its equation is the
plane `z = f(P) + ∇f(P) · (X − P)` or `∇F(P) · (X − P) = 0`; a point off the
surface is refused with the reason.  **Normal line** draws the line through
`P` along the surface's normal, solid where seen and faint where a surface
covers it.  **Level curves** belong to one explicit surface `z = f(x, y)`: the values
you list (`-2, -1, 0, 1, 2`, each may use the paper's definitions), or five
to eleven round ones inside the z range.  They are drawn on the surface,
coloured from violet (low) to yellow (high), with their shadow dashed on the
base plane; that surface is itself coloured by height in the same scale, so
each ring lies on the band of its colour.  **Gradient at** `1, 1` draws ∇f there as an arrow on the base
plane and writes its value; **Gradient field** draws a grid of such arrows,
each as long as its gradient relative to the strongest; **Critical points**
finds where ∇f = 0 and names each max, min or saddle by the Hessian, exact
when it is (`saddle = (−1, 0, 2)`); and **Boundary points** finds the critical
points of the restriction to the four edges of the range, by Lagrange's
condition, and names each max or min.  The **Level curves** panel is the xy plane coloured
by `f`, each level named on its own line, with the critical points, the
gradient and a colour bar.

Double-click the figure for its settings.  The preview builds the scene a
moment after each change, and **dragging the preview turns the view**.  On
the sheet, **Ctrl+drag** on the figure turns it with the pointer (a Ctrl+click
without a drag opens its settings), and **Ctrl+arrows** turn the selected
figure as that drag would
(Left/Right about z, Up/Down its elevation) 5° at a time, 15° with Shift,
drawn as a draft while the keys repeat; **Ctrl+Home** gives it back its
automatic view; the
view is saved beside the region, so turning it never recomputes the
geometry.  The settings choose between a **free view**, which turns, and a
**caballera**, which draws one of the three faces true and the third axis
oblique at 45°, so the three axes meet at 135°: **Front** (x–z), **Right**
(y–z) and **Top** (x–y, the plan).  The **Octant** chooses the signs of the
three axes drawn towards the viewer, the right and the up: with
`−x +y +z` the x axis is mirrored (it keeps its name and its negative
values come to the other side), so the octant with negative x is in front
while the drawn axes keep the 135°.  The axes drawn towards the viewer are
labelled with their signs (`+x`/`−x`, `+y`/`−y`, `+z`/`−z`), so the octant in
front reads at a glance.  The depth is drawn at 50 % (cabinet) or 100 %
(cavalier).  The
free view can start from any of the eight corners of the space (**From a
corner…**, with the signs of the viewer's x, y and z) and then be turned;
the caballera has no separate depth direction because the face says which
side is in front.  `examples/3d-plots.mpaper` explains how such a figure is made,
then has five intersection exercises from calculus finals, each statement
in English followed by its figure, what the figure shows and a solution
sketch, and pages of level curves with the gradient and the critical points;
`tests/plot3d.mpaper` has the same five figures for the tests.

**Parametric surfaces** are X = F(u, v) with (u, v) in D, as the exercise
guides write them: three components, x(u, v), y(u, v) and z(u, v), and u
and v each from one value to another, as in
X = (1 + cos(u), sin(u), v), 0 ≤ u ≤ π, 0 ≤ v ≤ √(2 − 2cos u).  The
range of u is two numbers and the range of v may depend on u, so a domain
like `0 <= v <= u` or `0 <= v <= 9 - u^2` is drawn all the same.  The surface
carries its coordinate lines, is cut where a surface given by an equation
crosses it, may be seen through, and is clipped to the range box; the key
writes it out with its domain.  A parametric surface may also give the
equation that cuts the others, **Cut G = 0** (`x^2 + y^2 - 1`); its own mesh
stays parametric, and that `G` cuts the surfaces it crosses.  The curve where it
meets a surface given by
an equation is found on its own u, v grid, each point on it exactly and on
the other surface to about 10⁻¹³; a closed curve cut by a periodic domain's
seam (u = 0 and u = 2π) is joined.  The curve of **two parametric surfaces**
is found on the first's u, v grid as the zero of the signed distance to the
second (projected onto its own parameters in (s, t) at every sample), so a
sphere and a cylinder draw both circles and join them across the seams.  **Normals** (S1 n, S1 −n, … beside
Automatic view) draws a surface's normal as nine arrows spread over it, as
an exercise asks to "show the orientation chosen for the normal": X_u × X_v
for a parametric surface, ∇(left side − right side) for an equation (out of
a sphere written x² + y² + z² = 4, up from z = f), or the opposite one; the
key says which.  A **curve** X = g(t) is its three components in t and t
from one value to another: x = 2cos(t), y = 2sin(t), z = t for t from 0 to
2π, a helix (`(2cos(t), 2sin(t), t), 0 <= t <= 2pi` written in x(t) is split
into them).
It is drawn in purple with arrows the way t runs, dashed where a surface
covers it, clipped to the range box, and its first point is marked with the
value of t (`C(0) = (2, 0, 0)`); t from 1 to −1 runs it from 1 down, as a
circulation "from A to B" sometimes asks.  **T, N, B** draws the
Frenet frame at the middle of each curve — the unit tangent, normal and
binormal, labelled and coloured — so an exercise can ask for the frame at a
point of r(t).  A **body** is its inequalities, one a row, as an exercise
writes "the boundary of the body defined by …": `x^2 + y^2 <= 1`, `0 <= z`
and `z <= sqrt(x^2 + y^2)`.  Each inequality's surface is drawn only where the
others hold, so a cylinder, a cone and a disc make a closed cup; the edges
where two pieces meet are drawn dark, and Normals draws the outward ones
(the gradient of left side − right side of each inequality written as left
side `<=` right side).  It must be plain arithmetic; a curve may be between
two surfaces or between a surface and a body, whose boundary pieces meet it
and are cut to where the body's other inequalities hold, but not between two
bodies.  The components may use a function the paper
defines or a special function, compiled as the rest; the ranges and the `G` stay plain
arithmetic.  A closed curve seen edge on from +z,
such as the circle where a cone along x meets a sphere, is oriented seen
from +x or +y instead, and the key says which.
`examples/parametric-surfaces.mpaper` has ten exercises (a helix that is
no plane curve, the area of a body's boundary, a flux by the divergence
theorem through a paraboloid closed by a disc, a circulation along a curve run backwards, a tangent plane,
two areas, one with the circle where a cone meets a sphere, the curl theorem with the disc that spans a curve, a flux
through a piece whose range of v depends on u, and the sphere inside a
cylinder, whose two circles of intersection come from two parametric
surfaces), each with its figure and a solution sketch.

## Typesetting and 2D editing

`MathAst` parses the linear source; `MathLayout` lays it out as boxes and
slots.  `MathLatex` reads display LaTeX into the same tree, and
`Latex.tree` writes a result's tree back as LaTeX.

The source is always linear and is what the engine evaluates.  The 2D view is a
view of it; a formula the parser cannot read is shown as text.

A piecewise function is a `cases` call whose one argument is a matrix:
`cases([x^2, x < 0; 2x + 1, x >= 0])`.  A final row with one cell is the
`else`: `cases([x^2, x < 0; 2x + 1])`.  It is drawn with a left brace and
left-aligned rows; the cells are matrix cells, so the matrix row/column tools
edit them.  With an `else` row it is evaluated as nested `if`s, so the
function also works in plots, solve blocks and other formulas.  Without the
`else` row the block is display-only; a definition that would use it is an
error.

A derivation with aligned equals signs is an `align` call with a two-column
matrix: the left side and the right side.  An empty left cell continues the
same line; a row with one cell is a full line:

```text
align([f(x), x^2 + 2x + 1; , (x+1)^2; , (x+1)(x+1)])
```

The layout right-aligns the left column, draws the `=`, and left-aligns the
right column.  It is display-only.  Both `cases` and `align` export to the
MathML table a browser renders and import back from it.

A math region opens in 2D when its source parses; a source that does not
(an unfinished operator in an older paper, say) opens its linear source box
instead, and Enter or clicking away commits it.  Closing the editor on a
formula that still does not parse warns and keeps the editor open; the paper
keeps its last valid source and Save refuses until the formula is fixed.
Click a token (or inside a number for a character caret), type, and use:

- `/`, `^`, `+`, `-`, `*`, `=`, `\` and `'` wrap the selected term;
- `a/b`, `x²`, `√`, `∫`, `∑`, matrix in the header for templates;
- `BackSpace` and arrows for editing; `Tab` to walk slots;
- dead keys and composed characters arrive as one symbol through the input
  method; `.` or `_` starts a literal subscript in a name;
- `Shift`+arrow or drag a selection handle to select a range;
- `Ctrl`+drag to move, `Ctrl+Shift`+drag to copy, with a ghost;
- `Ctrl+C`, `Ctrl+X`, `Ctrl+V` for expressions;
- `Ctrl+Z` / `Ctrl+Shift+Z` / `Ctrl+Y` for the sheet undo; the header
  arrows are the local 2D history;
- `Escape` or **Text** for the linear editor; it completes function
  names, units, constants and the paper's definitions as you type.  The 2D
  canvas offers the same list after two letters (`Ctrl+Space` forces it);
  hovering a function's argument shows its signature or a unit its quantity,
  and hovering a name the paper defines shows its value and region.  A
  **Ctrl+click** on that name goes to the definition (a Ctrl+drag still moves
  it).

When the cursor is in a matrix, `row+`, `col+`, `row−` and `col−` edit its
shape.  Clicking an assignment name edits it; a function signature exposes its
name and each parameter, and `arg+`/`arg−` add or remove parameters.

## Documents, regions and PDF

A `.mpaper` document is JSON:

```json
{
  "format": "bintana-mathpaper/1",
  "title": "A calculation paper",
  "page": { "size": "a4", "orientation": "portrait",
            "width": 595.28, "height": 841.89 },
  "margins": { "top": 48, "right": 48, "bottom": 48, "left": 48 },
  "header": { "enabled": true, "text": "Math Papper", "align": "right" },
  "footer": { "enabled": true, "text": "Page {page} of {pages}",
              "align": "center" },
  "grid": { "show": false, "size": 5 },
  "watermark": { "enabled": false, "text": "DRAFT", "angle": -45,
                 "opacity": 0.1, "size": 72, "repeat": false, "gap": 60 },
  "textStyles": {
    "body": { "family": "Cantarell", "size": 11,
              "bold": false, "italic": false },
    "heading": { "family": "Cantarell", "size": 16,
                 "bold": true, "italic": false },
    "title": { "family": "Cantarell", "size": 20,
               "bold": true, "italic": false },
    "caption": { "base": "body", "size": 9, "italic": true }
  },
  "regions": [
    { "type": "text", "source": "A calculation paper",
      "style": "title", "rich": false }
  ]
}
```

The title on the sheet is that ordinary text region; the `title` field is the
metadata the LaTeX and MathML exports use and follows the region's text.
**File > Document properties…** also edits `author`, `subject` and
`keywords`.  A PDF carries all four, a bookmark for the title and for every
`heading` text region, and the links a paragraph writes.  The **watermark**
the same dialog sets is drawn on every page, on the sheet and in the PDF,
under the writing: `text` takes `{title}`, `{page}` and `{pages}`, `angle`
is degrees (negative reads upward), `opacity` a fraction and `size` points.
With `repeat` the mark is tiled over the whole page, `gap` points between one
copy and the next (0 to 400).

The complete field-by-field reference — every region type, the flow layout
used when coordinates are omitted, the math source, the styles and a headless
way to check a hand-written paper — is
[`docs/format.md`](docs/format.md).  The JSON is deliberately all there is, so
another tool can write a paper the application opens unchanged.

The dialog presents page dimensions and margins in millimetres; the document
itself stores the sheet in PDF points, like every region coordinate, and the
grid size in millimetres.  Type sizes are real points: an 11 pt style prints
at 11 pt whatever the desktop's resolution or text scale, and the sheet shows
the page at its physical size at 100 %.  Zooming in past the view scrolls
the sheet horizontally and vertically instead of widening the window.  The
title sits at the top margin,
under the header and its rule.  `margin` is still written beside `margins` for a
reader of the old format; `margin` on a `Document` reads the left margin and
sets all four.

Regions are `math`, `text`, `table`, `image`, `plot`,
`plot3d`, `solve`, `ode`, `pagebreak` and `separator`; any region may also
carry `locked: true` to protect it from edits.  Only source fields are saved; results are recomputed on open.  The
**Pick** checkbox is runtime selection only.  `Copy` stores a versioned region
payload; `Copy picked` or `Copy all` stores a page payload.  PDF export uses
the same 2D typesetter and plot code as the screen.

**File > Export > Selection as PNG… / Selection as PDF…** (also in a region's
right-click menu) draws only the selected regions, cropped to their boxes
including frames and padding with a little white around them: PNG at 144 dpi
and a vector PDF.  A selection on one page writes the file asked for; a
selection across pages writes `name-pN` beside it.  Exporting does not change
the paper.

**File > Export > Snapshots…** keeps named sets of tagged regions: **New from
selection** takes the tags of the selected (already tagged) regions, the
dialog edits the name, the comma-separated tags and **Export when saving**.
**Export now**, or saving a paper with automatic sets, writes each target in
`<paper>-<set>-NN.png` beside the paper, numbered by the target's place in
the set (a missing tag is reported in the status without stopping the save or
the other images).  Snapshot sets live in the document as `snapshots`; an
untagged selection asks for a tag instead of inventing one.

A **table** is edited where it prints, as a spreadsheet is: a double click
(or **Insert > Table**) opens it on the sheet; on a cell the arrows move and
typing writes over it, Enter, F2 or a double click write into it, Enter and
Tab keep what was written and move on (Tab past the last cell adds a row)
and Escape gives it up; Shift with the arrows or a drag selects a block,
Delete empties it, Ctrl+C/X/V copy and paste it as a spreadsheet does (a
block pasted from one fills as many cells, the table growing to hold it),
Ctrl+B and Ctrl+I make it bold or italic and Ctrl+Z undoes.  Its context
menu inserts rows and columns, removes and moves them, and gives the
selected cells an alignment, a text colour and a background; a drag on a
column's right edge sets that column's width.  A table that is only
selected is a region like the others: it moves anywhere on the page, its
side handles widen or narrow it (every column in proportion, its height
the rows'), the format bar's text style, bold, italic, colours and
alignment apply to all its cells (to the selected ones while it is
edited), and its context menu has **Rows and columns** and **Cells**,
which open it at the cell clicked.  A table is as wide as its columns,
and its region with it.  **Export**
writes the table as a CSV (its cells as written) or an Excel workbook (the
first row the headings, numbers where a column holds only numbers, `007`
kept as text), which imports back as the same cells.  The cells are
kept raw, as they were written; a unit is a cell like any other.
**Settings…** gives the table a **name**: it is then part of the paper, the
matrix of its numbers under that name, and with the first row naming the
columns each column of numbers is a vector by its heading, so
`mean(v) =` and a plot of the points `(t, v)` read it.

**Insert > Image…** reads a PNG, JPEG, WebP, BMP or TIFF, stores its bytes as
base64 in the `.mpaper`, and opens the image dialog.  The crop and display
size are separate: the crop is in source pixels and the rectangle is the
region's geometry.  A selected image shows eight handles, on its four edges
and four corners; drag one to resize, or use the dialog.  Select an image
and use **Region > Crop image…** (or press **C**), or
right-click it and choose **Crop…**.  A crop box appears with handles on its
four edges and four corners; drag a handle (or the box itself) and press
**Enter** to apply; Esc cancels.  The box becomes the region's rectangle:
the picture stays in place and only what the box encloses remains, with no
change of scale.  The crop is real: the picture is cut and stored again as
PNG, so what was cropped away is not in the file any more (Undo brings it
back; a JPEG that is cropped is saved as PNG).  The box is drawn like a resize: its edges meet the guides
and the other regions, and it keeps the picture's proportions; **Shift** frees
them, **Ctrl** drops the snap, and Shift while moving the box keeps it on one
axis.

A math region may set `evaluate: false` to be drawn without asking the
engine for a value.  A formula the engine cannot read then stays as notation instead
of turning red.  Right-click a math region for **Display only** or **Evaluate
again**.

In flow layout, a text region taller than a page is split at paragraph
boundaries when the paper is placed; a single too-tall paragraph is split at
word boundaries, and a too-tall word at characters.  Explicitly placed regions keep their coordinates.

## Layout

```text
project.btp          the application
PaperForm            window, menus, toolbar, format bar, sidebar, regions and undo
InsertFunctionForm   Insert > Function: search, category, signature, example
InsertUnitForm       Insert > Unit: search, quantity, value in base units; your units
UnitForm             a unit of your own: symbol, what it is worth, name, quantity
PreferencesForm      Edit > Preferences, kept in Settings
SnippetForm          Insert > Snippet: search, insert or delete snippets
SpellingForm         Text > Review spelling: occurrences, suggestions, replace/add/ignore
SnippetSaveForm      name and description of a saved selection
PaperSnippets        saving, loading and placing snippets on the sheet
PaperWatch           the Watch tab of live expressions, kept in Settings
PaperControls        the Insert > Control dialog, control settings and sheet gestures
ControlForm          the link, kind, range and step of a control
ControlRegion        the control's region header and selection view
SheetControl         the pure control logic: target lookup, value writing, drawing
SeparatorRegion      the view class of a horizontal separator
ShortcutsForm        Help > Keyboard shortcuts
DocumentForm         page, margins, header, footer, grid and watermark
ResultFormatForm     places, exponent threshold and trailing zeros of a result
TextStyleForm        the named text styles and their bases
TagForm              the tag of the selected region
LinkForm             the address and tag of a prose selection
TocForm              the heading of a table of contents
MathRegion           linear source, 2D canvas and result
TextRegion           prose, edited on its own drawing
PlotRegion           formula and range
PlaneTask            a plane plot traced in a worker for the sheet
EvalTask             the paper evaluated in a worker
SceneTask            a 3D plot's scene built in a worker
StepsTask            a step chain computed in a worker
Plot3DRegion         a 3D plot's view in the region list
Plot3DForm           a 3D plot's settings and the preview that turns
SolveRegion          equations, variables and answer
OdeRegion            ODE, range and curves
StepsForm            Show steps: formula, answer, rules and Insert in the paper
FactsForm            What is this?: a region's facts and a function's analysis
lib/mathpaper/       the widget-free library
  Document.js          document shape, cloning and clipboard payloads
  Engine.js            dependency order, `=` and `→`, solve and ODE
  Numeric.js           numbers and units on intervals, every digit shown right
  Special.js           gamma, erf, Lambert's W, zeta, Bessel, Si, Ci, Ei, li, digamma, Airy
  Units.js             units, from UnitCatalog.js, one line each
  Symbolic.js          the calculus, GiAC's through the optional giacflow library
  StepSource.js        the optional step engine's math <-> the paper's source
  Data.js              CSV parsing, statistics and the linear fit
  Rich.js              bold, italic, underline, strike, lists, colours and links: source <-> model
  TextEdit.js          caret, selection and typing over that model
  Catalog.js           functions, units and palette buttons, with templates
  MathSyntax.js        keyboard decimal/argument symbols over canonical source
  Snippets.js          named paper fragments: normalize, extract and search
  LinearAlgebra.js     determinant, inverse and eigenvalues (real or complex)
  MathAst.js           source tree and linear round trip
  MathLatex.js         display-LaTeX reader
  Latex.js             a paper and a result's tree as LaTeX
  Mathml.js            MathML and the HTML formula check
  MathLayout.js        2D boxes, metrics and slots
  MathEdit.js          editor tree mutations
  Plot.js              formula and sampled-curve drawing
  Plane.js             the 2D plane: parametric, polar, implicit curves, families, regions, fields
  OdeSolve.js          dsolve in closed form: linear, Bernoulli, exact, homogeneous, systems
  Compiled.js          a plain-arithmetic expression as a JavaScript function
  Scene3D.js           3D plot geometry: surfaces, intersection, notable points
  Plot3D.js            3D plot drawing: projection, depth order, labels, panel
  Pdf.js               page flow and Drawing.SavePdf
  PdfText.js           screen-space text caret, pointer and selection metrics
tests/                the library's main-project suite
docs/                 architecture, plan and index
```

The library has no widgets; the test project runs it in a `main` context with
no display.  On screen and in the PDF the same layout tree is drawn.

## Tests

```sh
./tests/run.sh
```

The script checks the application and test projects and runs the library
suite; `.github/workflows/tests.yml` runs the same on GitHub after building the
sibling runtime and step engine: document round trip, dependency order, solver paths, ODEs, AST/LaTeX,
layout slots, edit operations, plots, 3D plots and a real PDF.  A small corpus fixes
expected results for units, integrals, sums and powers and checks that each
formula's source survives a parse/layout round trip.  The parity corpus
evaluates the papers listed in `tests/parity/papers.txt`, so a new example
enters it deliberately and its reviewed answers are frozen with
`./tests/parity.sh update`.  `tests/golden.sh` builds
a fixed paper, compares its `pdftotext` output and checks a fixed drawing's
PNG by its size and the colour inside each shape (ImageMagick's `identify`; a
file hash held only on the machine that wrote it); it is skipped when
`pdftotext` is not installed, and the PNG half without ImageMagick.  `tests/clipboard.sh`
runs the real window on a private `Xvfb` display, selects `1 + 2`, copies it,
pastes it into another math region and saves; `tests/ui.sh` runs the
in-process window test (`tests/ui/Driver.js`), which drives the real
`PaperForm` widgets, menu items and dialogs with `Click()`, `Emit()` and
`Bounds()` rather than screen coordinates: the document properties, result
format, text styles, table-of-contents and equation-format dialogs, the
symbolic/context-menu commands, the facts card's Derivative, Integral and
Plot insertions, the read-only example flow, the unsaved-changes question,
grouping, tags and links, the palette with Insert unit, the sheet's undo
history, untitled recovery, snapping to the margins and arrows, xlsx
import and 3D plot settings and turns are operated through their controls and
checked in the saved paper, and a worked operation of each topic must answer
in the evaluation worker, with no pass left to the window;
`tests/typing.sh` and `tests/editing.sh`
type the Chapter 2 flow and the Chapter 4 editing rules into the real window
and check the saved document; `tests/welcome.sh` checks the
page a start with no paper lands on, with its greyed commands and its ways in;
`tests/pages.sh` checks that every page has a thumbnail and that opening one
marks the page it opened; `tests/split.sh` checks that the sidebar divider
moves and narrows; `tests/drop.sh` drops a CSV
onto the sheet and a paper on top; `tests/paste.sh` pastes a table and a
picture; `tests/pdf.sh` writes a paper with `--pdf` and reads its title back;
`tests/watermark.sh` writes one copy per student with `--watermark` and reads each name back;
`tests/check.sh` checks a clean paper and a broken one with `--check`;
`testExamplesHealth` scans every shipped example's formulas, links, charts,
2D plots and PDF;
`tests/complete.sh` types a name in the 2D editor and takes the completion;
`tests/menus.sh` checks that every menu item names its handler, with no
window;
`tests/textedit.sh` types a
paragraph with a dead-key accent, a bold and underlined word, a bullet list, a
numbered list and a literal star;
`tests/definition.sh` Ctrl+clicks a name in a formula and deletes the
definition it went to; `tests/plot3d.mpaper` gives it back
its automatic view with Ctrl+Home and checks each saved view.  The window
scripts are skipped when `xdotool` or `xvfb-run` is missing, and the eight
that click at fixed window coordinates (`typing`, `conversion`, `drop`,
`paste`, `textedit`, `definition`, `multiselect`, `complete`) when
`MATH_PIXEL_SCRIPTS=skip`, which CI sets: they were measured on one machine,
and another's fonts move the page under the pointer; `tests/menus.sh`
needs neither, since it only reads the forms.  `tests/capture.sh paper.mpaper /tmp/capture` opens the
sheet and saves the window through the runtime's `Widget.Capture()`, without a
screen capture or a crop.  A glyph's outline comes from the runtime's
`Text.Glyph`: the font's own shape by name (`uni221A`, `uni221A.s1`, ...) is
drawn with `Painter`, so a tall radical is the font's real variant rather
than an approximation.  `tests/page.sh tests/mathml.mpaper /tmp/page` captures the sheet
through `Widget.Capture()`, with the coordinates the PDF uses; `--inline=N`
opens the in-place editor on that region first.  `tests/mathml.sh`
writes the MathML HTML and, when
Firefox is installed, a rendering of it; compare the source column with the
MathML column.  `tests/audit.sh /tmp/math-audit` goes further: it renders a
formula corpus twice, once through `MathLayout` and once as MathML in Firefox,
and puts both in one sheet to compare row by row.

`tests/perf.sh` is the other half of the tests: it measures the library with
no display -- `Compiled.of` against the same arithmetic written inline, a
paper's pass and its `Scene3D` builds, `Plot3D` over a painter that draws
nothing (the figure's JavaScript without cairo) and `Pdf.write`.  It is not
part of `run.sh`; its numbers compare a change on the same machine and build.

## Documentation

- [`AGENTS.md`](AGENTS.md) — repository rules and commands.
- [`docs/architecture.md`](docs/architecture.md) — the module and format
  contracts.
- [`docs/plan.md`](docs/plan.md) — milestones, next increments and risks.
- [`docs/opportunities.md`](docs/opportunities.md) — usability, features,
  correctness and process opportunities, with their status.
- [`docs/README.md`](docs/README.md) — the index.
- [`CHANGELOG.md`](CHANGELOG.md) — what each version changed.

## Known limits

- A matrix cell is a number or a plain-arithmetic expression (`pi`, `1/2`,
  `sqrt(2)`); a unit in a cell is not supported, so a matrix is unitless.
- Unit inference is a heuristic: every unknown unit must become the only
  unknown in some equation, otherwise declare it with brackets.  A square unit
  system with a guess, bounds or weights uses the same numeric unit-aware path;
  every weighted residual must share a unit, so weights may need units.
- ODE units are supported in x and the states, but an implicit right-hand side
  is read per x unit and the two sides must be dimensionally consistent.  Time
  states are normalized to seconds, so a state entered in hours reports
  seconds.  Fixed stiff steps are implicit Euler; with a tolerance they are
  adaptive implicit trapezoidal.  A very tight tolerance on a very stiff
  equation can exhaust the adaptive attempts.
- `dsolve` in closed form does not solve equations of higher order with
  variable coefficients, nonlinear ones above first order, or one whose
  solution needs an integral GiAC cannot do; it says so, and the ODE
  region integrates them numerically.  A decimal in the equation is read as
  its fraction.  A solution defined as `X(t) := dsolve(…)` is a function of
  t like any other: `X(t) =` writes it out and `X(2) =` evaluates it.  Only
  `t` right after a number (`2t`, `3 t`) is the tonne; `2*t` and a
  function's parameter are the name.
- The DAE path is backward Euler with events on states; with a tolerance it
  adapts by step doubling.  Units follow the same explicit derivative-unit
  rule as the other ODE paths.  The initial state is projected onto the
  algebraic constraints; a constraint that cannot be met is an error.  Index-2
  constraints run through the implicit step; **Reduce** differentiates each
  algebraic constraint once or twice and projects the originals, but deeper
  reduction is not implemented.  The second differentiation needs explicit
  `y_i' = f_i` equations and is slow on larger systems.  An algebraic
  derivative is solved from the differentiated constraints when that system is
  square and nonsingular, and refused otherwise.  A very tight
  tolerance can exhaust the adaptive attempts.
- Nonlinear solving and the exponential/power/logistic fits are local and
  deterministic; seeds and starting parameters can miss a global optimum.  The
  power model needs positive x and y.  `Minerr` starts from several deterministic
  seeds and spreads the best four, then polishes the constraints' active set
  with KKT, but it is still local to those seeds and not a global optimizer.
  `minimize`/`maximize` uses the same deterministic multi-start idea with an
  augmented Lagrangian, BFGS and a KKT Newton polish, so it is local too and
  can miss a global optimum; variables without `to` are dimensionless and
  `linprog` takes plain numbers.  Nonlinear covariance is a local numerical
  approximation.
- The dependency graph covers definitions and the regions that name them.  A
  duplicate definition falls back to invalidating every region, and a
  definition cycle is still reported per region.
- The sheet edits **math and text** in place.  Text is edited on the page's
  own drawing of the paragraph, so the editor, the sheet, the print preview
  and the PDF lay it out with one Pango layout.  The pointer is an I-beam
  over a text or formula region.  The region's selection box stays while the
  editor has the focus, drawn green instead of blue, and the region is still
  selected when the editor closes.  A formula is edited at the sheet's zoom,
  so it is as large as it prints.  Both the prose and the 2D formula editor
  take text through the desktop input method, so a dead key and its letter
  arrive as one character (the formula canvas shows a composition underlined
  at the caret until it is committed).  A paragraph that is
  not a list item but starts with `- ` is saved as `\- `, and one that starts
  like a number (`2026. was a year`) as `2026\. was a year`.
  The block types with settings (data, matrix, solve, ODE, plot, 3D plot)
  open a settings dialog on double-click.
- A 3D plot refuses a surface it can neither solve for `z` nor compile (one
  written with units or a function the paper defines that `z` cannot be
  isolated in), and two cylinders written with units or defined functions.
  An implicit surface is meshed with cubes of a 26th of the box, so a
  feature much smaller than that is lost.  The surfaces are quadrilaterals painted far
  to near, each cut where another surface crosses it; a parametric surface,
  which has no equation to cut by, cuts nothing, and where it crosses
  another a sliver of the farther one can be drawn in front.  The geometry
  takes a few hundred milliseconds, and is cached like any result; on the
  sheet the figure is a bitmap at the zoom's resolution, in the PDF it is
  vectors, where a viewer that smooths edges may show faint seams between the
  quadrilaterals when zoomed in.
- The fixed layout metrics and the OpenType `MATH` constants in
  `MathLayout.MathConstants` are STIX Two Math's; a different family needs its
  own table.  The runtime does not expose a font's `MATH` table yet.
- The radical's real STIX variants come from the runtime's `Text.Glyph`
  (Pango and HarfBuzz, no plugin to build); a font without them falls back to
  the internal path, which is a little plainer.

## License

**GPL-2.0-or-later**.  The Bintana runtime is MIT and loads this application as a
project; it does not link the application's engine.  The optional `giacflow`
library and its program (giac-flow: FlowCE's step engine and Giac, from
`../bintana-giac-flow`) is
GPL-3.0-or-later; distributed with it, the application is distributed under
GPL-3.0-or-later.
