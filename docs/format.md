# The `.mpaper` file format

A calculation paper is one UTF-8 JSON file, saved with the `.mpaper`
extension by convention.  The file is the whole document: page furniture,
styles and an ordered list of regions with their sources.  Results, 2D
layouts, solve diagnostics, curves and PDFs are never stored; the engine
recomputes them from the sources every time the paper is opened or printed.

The reader is `Document.parse` in `lib/mathpaper/Document.js`; the writer is
`Document.toData`/`toJSON`.  This page is the contract between them, written
so that a program other than the application can produce a paper the
application opens unchanged.  Numbers always write `.` as the decimal point
and function arguments always use `,`; the application's **Preferences >
Keyboard** setting only changes what is typed and seen on the sheet.

## A smallest paper

```json
{
  "format": "bintana-mathpaper/1",
  "title": "A hand-written paper",
  "regions": [
    { "type": "text", "source": "Some prose with a **bold** word.", "rich": true },
    { "type": "math", "source": "mass := 2 kg" },
    { "type": "math", "source": "force := mass*3 m/s^2" },
    { "type": "math", "source": "force =" }
  ]
}
```

`regions` is required; every other top-level field is optional.  A paper with
no coordinates (`page`, `x`, `y`, `width`, `height`) is laid out top to bottom
in region order, exactly as the old flow documents printed; see
[Geometry](#geometry-on-the-sheet).

Open it with the application:

```sh
bintana-gui /path/to/bintana-math-papper paper.mpaper
```

## Top level

| field | type | default | meaning |
|---|---|---|---|
| `format` | string | required | exactly `"bintana-mathpaper/1"` |
| `title` | string | `"Untitled"` | paper metadata; the sheet's heading is a text region (see [The title](#the-title)) |
| `author` | string | `""` | PDF author metadata |
| `subject` | string | `""` | PDF subject metadata |
| `keywords` | string | `""` | PDF keywords metadata |
| `precision` | number | `10` | significant digits for results, 1–15 |
| `page` | object | A4 portrait | sheet size; see below |
| `margins` | object | 48 pt on each side | `{ top, right, bottom, left }` in PDF points, 12–144 |
| `margin` | number | — | legacy single margin; read as all four when `margins` is absent, always written beside `margins` |
| `header` | object | enabled, `"Math Papper"`, right | `{ enabled, text, align }` |
| `footer` | object | enabled, `"Page {page} of {pages}"`, center | `{ enabled, text, align }` |
| `headerFromPage` | number | `1` | first page that draws the header (and its rule), 1–9999 |
| `footerFromPage` | number | `1` | first page that draws the footer, 1–9999 |
| `pageNumberFrom` | number | `1` | first page that is numbered, 1–9999; earlier pages are unnumbered and skip page-number placeholders |
| `pageNumberStart` | number | `1` | number printed on `pageNumberFrom`'s page, 0–9999 |
| `grid` | object | hidden, 5 mm | `{ show, size }`, `size` in millimetres 2–25 |
| `guides` | array | `[]` | custom page guides: `{ "axis": "x"\|"y", "at": points }`, screen-only; double-click one on the sheet to move or duplicate it absolutely or relatively |
| `guidesVisible` | boolean | `true` | show the custom guides (hidden guides do not snap) |
| `baselineGrid` | object | hidden, 12 pt | `{ show, step }`; screen-only lines every `step` points inside the margins |
| `snap` | object | all on | `{ margins, objects, grid, guides }` booleans; `grid` covers squared paper and baseline |
| `units` | array | absent | the person's own units the paper carries, `{ symbol, definition, name?, quantity? }`, written when the preference asks; they win over the reader's units of the same symbol, and a `1 sym := …` declaration wins over them |
| `textStyles` | object | body/heading/title | named text styles; see [Styles](#styles) |
| `mathStyles` | object | STIX Two Math | equation fonts, colour and multiplication sign |
| `regionStyles` | object | `{}` | custom named frame styles (built-ins are always available); see [Frame styles](#regionstyles) |
| `pages` | array | one page | the explicit page list: `{ "id": "p1" }`, … in order; a blank page needs no region |
| `stories` | array | from text frames | text stories: `{ "id", "source", "rich" }`; a text frame names its story with `story` |
| `snapshots` | array | absent | named sets of tagged regions: `{ "name", "targets": ["tag", …], "auto": true? }`; each target exports the region with that tag as `<paper>-<name>-NN.png` beside the paper, on save when `auto` is true; NN is the target's 1-based position in the set |
| `regions` | array | required | the document, in order |

`Document.parse` throws `"this is not a Math Papper document (...)"` when the
text is not JSON, when `format` is not the string above, or when `regions` is
not an array.  It never throws for an unknown field, a wrong region `type` or
a missing value: those are defaulted or dropped (see
[What the reader normalises](#what-the-reader-normalises)).

### Page

```json
"page": { "size": "a4", "orientation": "portrait", "width": 595.28, "height": 841.89 }
```

| field | type | default | meaning |
|---|---|---|---|
| `size` | string | `"a4"` | `a4`, `a5`, `a3`, `letter`, `legal`, `custom` |
| `orientation` | string | `"portrait"` | `portrait` or `landscape` (swaps a preset size) |
| `width`, `height` | number | the preset | page in PDF points, 200–2000 |

The ISO presets are exact millimetres converted to points, not whole points:
A4 is 595.28 × 841.89, A5 419.53 × 595.28, A3 841.89 × 1190.55.  Letter is
612 × 792 and legal 612 × 1008.  Omit `width`/`height` for a preset; with
`"custom"` they are required.  Margins are in points too (48 pt is about
16.9 mm).

### Header and footer

```json
"header": { "enabled": true, "text": "{title}", "align": "right" },
"footer": { "enabled": true, "text": "Page {page} of {pages}", "align": "center" }
```

`text` may use `{title}`, `{page}` and `{pages}`; `align` is `left`,
`center` or `right`.  Numbering is physical by default (`{page}` is the page
and `{pages}` the total).  `pageNumberFrom` (default 1) starts numbering on a
later page and `pageNumberStart` (default 1) is the number that page prints;
for example from 3 with 1 on an 8-page paper gives pages 3..8 numbers 1..6
and `{pages}` 6.  Pages before `pageNumberFrom` are unnumbered: a header,
footer, watermark or repeated text that uses `{page}` or `{pages}` is skipped
there (a title-only header still shows).  `headerFromPage` and
`footerFromPage` each default to 1: pages before the header's page omit the
header and the rule under it, and pages before the footer's page omit the
footer, so a cover or front matter can stay clean while the index has only
its footer.  A repeated region and the watermark are independent of the
header/footer starts.  The header sits in the top margin and the footer at the
bottom of the page, outside the region area.  A `header` or `footer` object
without `enabled` is enabled; `"enabled": false` hides it.

## Regions

A region is one JSON object.  Every region has:

| field | type | meaning |
|---|---|---|
| `type` | string | one of the kinds below; unknown kinds are dropped |
| `page`, `x`, `y`, `width`, `height` | numbers | optional geometry in PDF points |
| `format` | object | optional result spelling; see [Result format](#result-format) |
| `tag` | string | optional name a `#tag` link reaches; see [Links and tags](#links-and-tags).  Case-sensitive, at most 64 characters, unique in the paper; it is display-only and not part of the cache key |
| `group` | string | optional name shared by regions that select and move together; a click on one selects them all.  It is display-only and not part of the cache key |
| `frame` | object | optional [borders and background fill](#borders-and-shading) of the shown rectangle; display-only and not part of the cache key |
| `locked` | boolean | `true` protects the region from editing, moving, resizing, formatting and deletion in the application; display-only and not part of the cache key |
| `repeat` | boolean | `true` draws the region at its own coordinates on its page and the pages after it (not before it) on the sheet and PDF; a repeated text region substitutes `{title}`, `{page}` and `{pages}` per page it shows.  It is also a snap target on every page where it appears.  Display-only and not part of the cache key |
| `repeatUntilPage` | number | `0` | with `repeat: true`, last page that draws the repeated region (1–9999; 0 or absent means through the last page).  Display-only and not part of the cache key |

The region's *inputs* are the type-specific fields listed below.  Anything
else is ignored by the reader, including computed fields such as `result`,
`error`, `latex`, `samples`, `series`, `records` or `names`; do not try to
write a result into the file.

`Document.placeFlow` gives regions without geometry the coordinates the PDF
flow would use.  The array order is the document order, and that is what the
flow follows.  The title is an ordinary text region (`style: "title"`); see
[The title](#the-title).

### Geometry on the sheet

Geometry is optional and is in PDF points, origin at the top-left of the
page:

```json
{ "type": "math", "source": "x =", "page": 1, "x": 48, "y": 106, "width": 499, "height": 24 }
```

| field | constraint |
|---|---|
| `page` | integer, 1 or more |
| `x`, `y` | finite numbers; `(0, 0)` is the page's top-left |
| `width` | finite, at least 1 |
| `height` | finite, 0 or more |

**Give geometry to all regions or to none.**  If any non-`pagebreak` region
lacks geometry, `placeFlow` lays out the regions that lack it from top to
bottom, using the natural height of each; regions that already have geometry
keep it, but the flow still reserves their height, so a mixture leaves gaps.
Writing a paper without geometry is the simple path and is fully supported:
the application computes the layout on open and writes coordinates when the
paper is saved.  A text region taller than a page is split at paragraph
boundaries when the flow is placed; a single paragraph that is still too tall
is split at word boundaries, and a word that is still too tall at characters.
The pieces become ordinary text regions, so
the sheet and the PDF show every line.  Explicitly placed text regions keep
their coordinates and are not split.

With explicit geometry, pages are selected by `page`, regions may overlap,
and the PDF draws them in array order.  A region with `repeat: true` is drawn
at the same page coordinates on every page instead of only its own; it stays
one region in the array.  A `pagebreak` region with geometry
only anchors an empty page there; use `page` on the regions for their place.
A math or text region's
height is recomputed from its content after evaluation; a plot keeps the
given height.

### Borders and shading (`frame`)

Any region may add a `frame`: an optional background fill and independent
border lines on the four sides of its shown rectangle (the region's column
box for text, its ink box for a formula).  Each side has its own width in
points and colour; a side whose width is absent or zero is not drawn.

```json
"frame": {
  "fill": "#fff2cc",
  "padding": 4,
  "top": { "width": 3, "color": "#1c71d8" },
  "bottom": { "width": 1.5, "color": "#e01b24" },
  "left": { "width": 0.5, "color": "#000000" },
  "right": { "width": 2, "color": "#00ff00" }
}
```

| field | type | default | meaning |
|---|---|---|---|
| `fill` | string | none | background colour behind the region, written `#rrggbb` |
| `padding` | number | `0` | space in points (0–24) added outside the content box; the frame surrounds the padded box |
| `top`, `right`, `bottom`, `left` | object | none | `{ width, color }` for that side |
| `width` | number | none | line width in points, 0.25–12; absent or 0 leaves the side undrawn |
| `color` | string | `"#000000"` | line colour, written `#rrggbb` |

The reader accepts `#rgb`, `#rrggbb` and `rgb(…)`/`rgba(…)` colours and
normalises them to `#rrggbb`.  Padding alone without a fill or any side is
not a frame and is dropped.  The frame is saved and cloned with the region
but is display-only: it never changes evaluation, the result cache or
whether a result is stale.  The sheet and the PDF draw the fill under the
content and the border lines over it, expanded by `padding`.  A paper
with no geometry (placed by flow) keeps that whole border box between the
margins and clear of its neighbours: the content gets the room left inside.
**Format >
Borders and shading…** (**Ctrl+Shift+B**) and the region's context menu edit
the frame of the selected regions with a **live preview on the sheet**:
Cancel restores the previous frames, OK keeps one undo step, and presets
offer a highlighted box, a bottom rule, fill only or clear.  **Copy region
format** (**Ctrl+Shift+C**) and **Paste region format** (**Ctrl+Shift+V**)
repeat the frame only; text style and alignment are independent controls.

### The title

`title` is metadata used by the LaTeX and MathML exports.  The heading on the
sheet is a normal text region with `"style": "title"`:

```json
{ "type": "text", "source": "Damped oscillator", "style": "title" }
```

When a paper has `title` metadata but no such region, the application inserts
the heading at the top margin on open and keeps `title` in step with it on
save.  `Document.parse` defaults a missing or empty `title` to `"Untitled"`,
so a paper with neither a title region nor a title of its own opens with an
`Untitled` heading; include a title region with an empty `source` if it should
have no heading.  In flow mode the simplest hand-written paper sets `title` and
leaves the region out.  A program that renders a paper without the application
must call `Document.ensureTitleRegion(document)` after
`Document.placeFlow(document)` (or write the region with explicit geometry) if
it wants the metadata title on the page.

### `text`

Prose.  One text region can hold paragraphs, inline bold, italic, underline,
strikethrough, superscript, subscript, coloured runs, inline math and bullet
or numbered lists.

| field | type | default | meaning |
|---|---|---|---|
| `source` | string | `""` | the prose; `\n` separates paragraphs |
| `style` | string | `"body"` | a name from `textStyles`, normally `body`, `heading` or `title` |
| `align` | string | `"left"` | `left`, `center`, `right` or `justify` |
| `rich` | boolean | `false` | read the inline markers in `source` |
| `toc` | boolean | `false` | this text region is a table of contents; its `source` is generated |
| `tocTitle` | string | `"Contents"` | the contents' own heading; `""` hides it.  Only read with `toc: true` |
| `id` | string | — | a document-local name for a linked text frame (`TextFlow`) |
| `next` | string | — | the `id` of the text frame that continues this one |
| `story` | string | — | the id of the `stories` entry this frame shows |
| `inset` | object | none | text padding inside the frame: `{ top, right, bottom, left }` in points, 0–144 |
| `heightMode` | string | `"auto"` | `"fixed"` keeps the frame's height and reports overflow; omitted means the frame grows with its text (a frame before the last keeps its frame height for the chain) |
| `valign` | string | `"top"` | `"middle"` or `"bottom"` places short text inside a fixed-height frame |

Every text frame belongs to a story; `stories` keeps the text once and a
chain of linked frames shares the head's story.  The head frame still writes
its legacy `source` and `rich` fields in step with the story, so a file keeps
opening in an older reader; the continuation frames leave `source` empty and
carry `id`/`next`.  Every frame but the last of a chain keeps its geometry
height and shows the part of the story that fits; the last frame shows the
rest and grows with it.  Text style and alignment belong to the story: a
change on any linked frame (`TextFlow.setStoryStyle`/`setStoryAlign`, called by
the format bar, context menu and editor controls) is applied to
every frame in its chain, while standalone frames keep their own.  They are
independent of frame styles and never stored there.  The
association is manual: while editing, **Ctrl+Enter**
splits the story at the caret into another frame of the same story; select
two or more text frames and use **Text > Join frames** to concatenate their
stories into one chain in reading order; copied, pasted and snippeted frames
drop their `id`, `next` and `story`.

A table of contents is generated from the paper's title and every `heading`
text region: one `[heading](#anchor)` per entry and the page number in a
column at the right.  It is not edited in place; double-click it for its own
heading.  Its `source` is refreshed when the paper opens, after a rebuild and
before a PDF or PNG, and a region tag does not add an entry.  It is not part
of the outline itself, even if its style is changed to `heading`.

`justify` stretches the word spaces of every wrapped line so it reaches the
column's right edge, except each paragraph's last line (and a line ended by
`\n`), which stays left-aligned; it applies equally to plain prose, rich runs
and inline math.  With `rich: false` the source is literal text.  With
`rich: true`:

- `**bold**`, `*italic*`, `__underline__`, `~~strikethrough~~`,
  `^superscript^` and `~subscript~` toggle; superscript and subscript replace
  each other;
- `$…$` is inline math: the text between the dollars is one line of the
  paper's math source (trimmed, with `\$` for a dollar sign) and is drawn
  typeset inside the paragraph at the text style's size, on the line's
  baseline.  It is notation, not a definition or an expression: it is not
  evaluated and does not enter the names.  With `rich: false` the dollars are
  literal text;
- `[color=#rrggbb]…[/color]` and `[bg=#rrggbb]…[/bg]` set a run's text colour
  and its background (a highlight); both may nest, and the application writes
  the colour as `#rrggbb`;
- a line that starts with `- ` is a bullet item, and one that starts with
  `1. ` a numbered item.  Consecutive numbered paragraphs count from one; a
  bullet or prose starts a new count, and the number in the source is rewritten
  to the one the page shows;
- `\*`, `\-`, `\_`, `\~`, `\^`, `\$`, `\.`, `\[`, `\]` and `\\` are the
  literal character;
- markers toggle within the prose; the application closes them at the end of
  each paragraph, and a list item starts with no marks.

Bold, italic, underline, strike, superscript, subscript, inline math, colour,
a highlight and a list also make a region rich when edited in the
application, so `rich` is an input, not a decoration.  A paragraph that only
looks like a list marker is escaped: `\- not an item` and `2026\. was a year`.
Inline math is edited through **Text > Inline math…** (**Ctrl+Shift+M**),
which opens the 2D editor in a popover: the sidebar's math palette inserts
its templates, functions and symbols into the formula, Enter/Apply replaces
the selected words (or the formula already selected) with `$…$`, and
Esc/Cancel leaves the paragraph as it was.  The PDF draws the paragraph's
text and formulas on the same lines and the LaTeX and MathML exports write
the formulas as `$…$` and inline `<math>`.

### Links and tags

A link is `[label](target)` in either mode; the format bar's link button,
**Text > Link…** or **Ctrl+K** over a selection writes it.  It draws the
label blue and underlined, turns the pointer into a link pointer with the
target in the status bar, follows a **Ctrl+click** in the window and becomes a
PDF annotation.  `target` is a full `https:` or `mailto:` URI, `#name` for a
bookmark or a region tag, or `#page:3` for a page.  A bookmark's `name` is the
title or heading text in lower-case ASCII with hyphens (`Método` is `metodo`);
the title and every `heading` text region become PDF bookmarks.

Any region may carry a `tag`, which is the name a `#tag` link uses.  It is
case-sensitive, may have spaces and is unique in the paper; the application
sets it with **Ctrl+Shift+T** or the context menu's **Tag…**, and refuses a
name another region already has.  A tagged region is a named PDF destination
but not an outline entry.  A tag that shares a name with a heading's bookmark
wins, since it is the explicit one.  A target may contain its own parentheses;
`\)` and `\(` make them literal.

A target may also name another paper beside this one: `other.mpaper`,
`sub/other.mpaper`, `other.mpaper#page:2` or `other.mpaper#tag` (a region
tag, a heading bookmark or `title`).  The path is relative to the open
paper's folder and ends in `.mpaper`; an absolute path and a web address are
not paper links.  In the window **Ctrl+click** opens the other paper (a
shipped example opens read-only) and lands on its page or anchor; the Link
dialog lints the relative path and lists the `.mpaper` files beside the
paper.  A PDF annotation carries web, mail, internal bookmark and page links;
links to another paper stay as blue underlined text because a PDF has no
other paper beside it.  `Document.linkProblems` checks the links of every
text region without changing the document: an internal tag, heading or page
that does not resolve, a relative paper that is not beside this one, a page
or tag the other paper lacks, or an address that is not web, mail, tag or a
paper is a region warning shown in View > Problems and printed by `--check`.

### `math`

A formula or a definition.  Its `source` is linear math syntax and is what
the engine evaluates.

| field | type | default | meaning |
|---|---|---|---|
| `source` | string | `""` | linear source; see [Math source](#math-source) |
| `nameStyles` | object | — | optional map from a name to `"Variables"`, `"Constants"`, `"Math Text Font"` or a user style |
| `numberStyles` | object | — | the same for a literal number's text, for example `{ "3": "Constants" }` |
| `evaluate` | boolean | `true` | `false` draws the source without evaluating it |

The 2D view and the result are derived from `source`.  A formula the
typesetter cannot parse is drawn as text, and its evaluation fails too.  Set
`evaluate` to `false` for a display equation the engine cannot read,
so it stays as notation instead of turning red.

A piecewise function is a `cases` call with a matrix argument.  Each row is
an expression and its condition; a final row with one cell is the else:

```text
cases([x^2, x < 0; 2x + 1])
```

It is drawn with a left brace and left-aligned rows, and its cells are matrix
cells (the matrix row/column tools edit them).  With the else row the engine
evaluates it as nested `if`s, so the function can be used in plots, solve
blocks and other formulas; without an else it is display-only (a definition
that would use it is an error).  MathML export
writes the stretchy brace and the table a browser renders, and the importer
turns that structure back into `cases([...])`.

An aligned derivation is an `align` call with a two-column matrix: the left
and right sides of the equals sign.  An empty left cell continues the line,
and a one-cell row is a full line:

```text
align([f(x), x^2 + 2x + 1; , (x+1)^2; , (x+1)(x+1)])
```

The layout right-aligns the left column, draws the `=`, and left-aligns the
right column.  It is display-only; MathML export marks the table with
`class="mathpaper-align"` and the importer reads it back.

### `plot`

```json
{
  "type": "plot",
  "curves": [
    { "kind": "function", "f": "2 exp(x) - x - 1", "name": "exact solution" },
    { "kind": "points", "x": "x", "y": "y", "name": "Euler, h = 0.25" },
    { "kind": "parametric", "x": "cos(t)", "y": "sin(2t)", "variable": "t",
      "range": ["0", "2pi"], "style": "dashed" }
  ],
  "xmin": 0, "xmax": 1, "legend": "top-left"
}
```

| field | type | default | meaning |
|---|---|---|---|
| `curves` | array | `[]` | the curves, each its `kind` and that kind's pieces (below); one with nothing in it is dropped |
| `curves[].name` | string | the curve's formula | its name in the legend; a comma is part of it |
| `curves[].style`, `.width`, `.color` | string, number, string | `solid`, `2`, the palette | `dashed` or `dotted`; 1–6; `#rrggbb` |
| `xname` | string | `"x"` | independent variable substituted by the sampler |
| `xmin`, `xmax` | number | `0`, `1` | range; equal values become `xmin + 1` |
| `ymin`, `ymax` | number | absent | the y range, kept only as two numbers, lower first; absent fits the curves |
| `equal` | boolean | absent | `true`: the same scale on both axes |
| `xlabel`, `ylabel` | string | `""` | axis labels; with no `ylabel` a plot of functions alone is labelled with the first one |
| `legend` | string | `"none"` | `top-left`, `top-right`, `bottom-left`, `bottom-right` or `none` |
| `xauto` | boolean | absent | the x range is the data's (points, bars, fits, histograms, boxes) with 5% on each side; `xmin`/`xmax` stay for when it is turned off; a pan or a zoom turns it off |
| `xlog`, `ylog` | boolean | absent | `true`: a logarithmic axis on x or y (both for log-log).  Bounds and data must be positive; `equal` is refused with a log axis, and a `field` needs linear axes |
| `palette` | string | absent | the colours the curves take in turn: `warm`, `cool` or `mono` (absent: the default); a curve's own `color` wins |

The kinds and their pieces, every string one formula, one line of the
paper's source as a math region or `$…$` in prose keeps it, and a list of
them an array:

| kind | pieces |
|---|---|
| `function` | `f`, y = f(x); with `of: "y"`, x = f(y) |
| `parametric` | `x`, `y` in `variable` (default `t`), `range: [from, to]` |
| `polar` | `r` in `variable` (default `θ`), `range: [from, to]` |
| `implicit` | `equation`, F(x, y) = G(x, y) |
| `family` | `equation` in the `parameter` (default `C`), one curve per entry of `values` |
| `region` | `conditions`, one inequality each, shaded where all hold |
| `field` | `p`, `q`, the field (P, Q), and `through`, the points `[x0, y0]` its lines go through |
| `points` | `x`, `y`, two vectors of the paper of one length: a line through the points with a dot on each, or the dots alone with `joined: false` |
| `histogram` | `data`, a vector of the paper; `bins`, 1 to 100 (absent: Sturges' ⌈log₂ n⌉ + 1), from the least value to the greatest, the last bin closed |
| `box` | `data`, a vector of the paper; `at`, the x it stands at (absent: 1): Tukey's box, whiskers to 1.5 IQR, the values past them as dots |
| `fit` | `x`, `y`, two vectors of the paper; `model`, `poly` (with `degree` 0–5, absent 1), `exp`, `power` or `logistic`; `band`, `confidence`, `prediction` or `both` (absent: none) -- the fitted curve across the plot and the 95% band shaded |
| `errorbars` | `x`, `y`, two vectors; `dy`, the error of y, a vector as long or one number; `dx`, the same for x (absent: none) |
| `bar` | `data`, a vector or column of the paper; `labels`, optional array of strings one per value; `horizontal: true` draws horizontal bars |
| `pie` | `data`, a vector or column of non-negative values with a positive total; `labels`, optional array of strings one per value; `hole`, 0 to 0.9 for a doughnut (absent: a pie) |

A range runs from its first end to its second, downwards when the first is
the larger.  A plot with a bar or pie chart holds that one chart and no
other curve; its labels must have one entry per value, and a pie chart
refuses a negative value or a zero total.  The functions alone are drawn by their samples; any other kind
puts the plot in the plane, with both ranges.  With `xlog` or `ylog`, the
marks are powers of ten (1, 2 and 5 on a narrow span), bounds and values
are positive, and the grid samples are logarithmic on that axis.  The dialog splits a whole
line written as people write it -- `(cos(t), sin(t)), 0 <= t <= 2pi`,
`x^2 + y^2 = C, C = 1, 2, 4`, `x^2 + y^2 <= 4, 0 <= y <= 1`,
`field (y, -x) through (1, 0)` -- into these pieces (`Plot.curvePieces`);
the file never holds such a line.

### `plot3d`

```json
{
  "type": "plot3d",
  "title": "Final 16/12/2025 – P2",
  "surfaces": [
    { "kind": "equation", "equation": "x + y + z = 5", "label": "plane" },
    { "kind": "equation", "equation": "x^2/4 + y^2 = 2y", "label": "elliptic cylinder" },
    { "kind": "parametric", "x": "2cos(u)", "y": "2sin(u)", "z": "v",
      "u": ["0", "2pi"], "v": ["0", "3"], "label": "cylinder" },
    { "kind": "body", "conditions": ["x^2 + y^2 <= 1", "z >= 0", "z <= 2"] }
  ],
  "points": [{ "label": "P", "at": ["1", "1", "3"] }],
  "curves": [{ "of": [0, 1], "name": "γ", "orientation": "ccw" }],
  "range": { "x": [-3, 3], "y": [-1, 3], "z": [0, 9] },
  "panels": [{ "kind": "projection" }],
  "view": { "rotation": [64, 118] }
}
```

| field | type | default | meaning |
|---|---|---|---|
| `title` | string | `""` | drawn at the figure's top left when not empty |
| `surfaces` | array | `[]` | up to twelve, `Document.plot3dMaxSurfaces` (more are dropped); each has a `kind` and that kind's pieces; one whose pieces are all empty is dropped |
| `surfaces[].kind` | string | `"equation"` | `equation`, `parametric`, `body` or `fit` |
| `surfaces[].x`, `.y`, `.z` of a `fit` | strings | required | three vectors of the paper of one length: z fitted on x and y by least squares, drawn as the `z = f(x, y)` it gives |
| `surfaces[].model` | string | `"plane"` | a `fit`'s: `plane` (a + b x + c y) or `quadratic` (and x², x y, y²) |
| `surfaces[].residuals` | boolean | absent | a `fit`'s: a line from each point to the surface |
| `surfaces[].equation` | string | required | an `equation`'s, in `x`, `y`, `z`; written `z = f(x, y)` it is read as it stands; with `z` elsewhere it is solved for `z` by GiAC (the optional `giacflow` library), each root checked; without `z` it is a cylinder `G(x, y) = 0`; with two branches of `z`, or no root GiAC checks, it is implicit when it compiles |
| `surfaces[].x`, `.y`, `.z`, `.u`, `.v` | strings; two-string arrays | required | a `parametric` surface X(u, v) = (x, y, z), u from `u[0]` to `u[1]` and v from `v[0]` to `v[1]` (u between two numbers, v between expressions in u).  The components may use the paper's definitions (a function written out, a name's value when it is a plain number); the ranges and `cut` stay plain arithmetic |
| `surfaces[].cut` | string | `""` | for a parametric surface, an equation in `x, y, z` whose G cuts the surfaces it crosses |
| `surfaces[].conditions` | array of strings | required | a `body`'s inequalities, one each (`<`, `<=`, `≤`, `>`, `>=`, `≥`), whose boundary is drawn: its pieces are the inequalities' surfaces where the others hold; an empty one is dropped |
| `surfaces[].label` | string | `""` | a word for the key, such as `"cone"` |
| `surfaces[].domain` | string | `"rect"` | an equation's: `rect` samples an explicit surface over the x/y range, `disc` over a disc around the z axis, `implicit` meshes `F(x, y, z) = 0` in the whole range box; another value is `rect` |
| `surfaces[].color` | string | the palette | `#rrggbb` |
| `surfaces[].normal` | string | none | `"n"` or `"-n"`: draw the surface's normal as arrows, n being X_u × X_v for a parametric surface and ∇(left side − right side) for an equation; another value is none |
| `surfaces[].translucent` | boolean | `false` | `true` to see through this surface; opaque, what it covers is dashed or faint.  An older paper's `references.translucent: true` is read as every surface's that does not say, and is not written back |
| `curves` | array | `[]` | `{ of, name, orientation, from, to, marks }` each: the intersection of `surfaces[of[0]]` and `surfaces[of[1]]`; a curve with no name is C, then D, E… |
| `curves[].marks` | array | all five | what the curve marks: `start`, `end`, `center`, `zmax` and `zmin` (any of them; `[]` marks none) |
| `curve.name` | string | `"C"` | `_` makes a subscript, as in labels |
| `curve.orientation` | string | `"ccw"` | `ccw` or `cw` seen from +z, for a closed curve |
| `curve.from`, `curve.to` | array | `[]` | `["x", "y", "z"]` (each an expression in numbers and the paper's names): an open curve runs from one to the other and that stretch is stressed |
| `range` | object | x −3..3, y −3..3, z 0..6 | `{ x: [min, max], y: [...], z: [...] }`; a pair that is not two numbers with min < max takes its default |
| `points` | array | `[]` | `{ label, at }`, `at` being `["x", "y", "z"]`; one with no coordinate is dropped |
| `paths` | array | absent | curves X = g(t), `{ label, x, y, z, t }`: three components in `t` and `t: [from, to]`, run from `from` to `to` (downwards when `from` is the larger); written only when there is one |
| `data` | array | absent | points of data, `{ label, x, y, z, joined, color }`: three vectors of the paper of one length, a dot each, joined in order when `joined`; written only when there is one |
| `autorange` | boolean | absent | the range is the data's and the fits' (z taking in the fitted surfaces) with 5% on each side; `range` stays for when it is turned off |
| `references` | object | see below | what the figure marks |
| `panels` | array | `[{ kind: "projection" }]` | the panels drawn beside the figure, one over the other, in this order: `{ kind: "projection" }` (the curves on the xy plane, once; drawn only with a curve), `{ kind: "cut-y0" }` (the cut with y = 0, once) and `{ kind: "levels", of, values, gradient, critical, gradientField, boundary }` (the level curves of `surfaces[of]`, which must be `z = f(x, y)` in one piece; as many as there are surfaces, a panel that names none is dropped).  Without the field a paper has the projection; `[]` has no panel.  The cut of surfaces z = f(x) with no y is titled as their projection on the xz plane; z in the cut is drawn at the figure's ratio |
| `levels.values` | array | `[]` | the values of `c` (expressions in numbers and the paper's names); empty for five to eleven round values inside the z range |
| `levels.gradient` | array | `[]` | `["x", "y"]`: where ∇f is drawn and written; empty for none |
| `levels.critical` | boolean | `false` | mark where ∇f = 0, as `max`, `min`, `saddle` (or `critical` when the Hessian cannot tell) |
| `levels.gradientField` | boolean | `false` | draw a grid of ∇f arrows on the base plane |
| `levels.boundary` | boolean | `false` | mark the critical points on the four edges of the range (Lagrange), as `max`, `min` (or `critical` when the second derivative cannot tell) |
| `tangents` | array | `[]` | `{ of, at, label, normal }` each: a translucent tangent plane to `surfaces[of]` drawn with its point marked (`P`, `P2`…); `at` is `["x", "y"]` for an explicit `z = f(x, y)`, `["x", "y", "z"]` on an implicit surface, or `["u", "v"]` on a parametric surface; `label` defaults to `"T"`, then `"T2"`…, and `normal: true` draws the normal line through `P` |
| `view` | object | automatic | `{ rotation: [rx, rz] }` in degrees: `rx` from the z axis (0–180), `rz` about it; or `{ projection: "cavalier", face, signs, angle, reduction }`: `face` is `front` (x–z true), `right` (y–z) or `top` (x–y), and `signs` is the octant, three `1`/`-1` for the x, y and z axes drawn towards the viewer, the right and the up (default `[1, 1, 1]`); a negative sign mirrors that axis, which keeps its name and puts its negative values on the other side.  `angle` (10–80°) and `reduction` (0.1–1) are read; the dialog writes 45° and the chosen 50/100 %.  `back`, `left` and `bottom` are read as the front/right/top faces with that depth sign, and an older `depth: "back"` as the front face with `signs: [1, -1, 1]` |

`references` holds `axes` (default `true`: axes numbered from O),
`planes` (`full`, `positive` or `none`; default `full`), `projection`
(default `true`: the curve on z = 0 with dashed drops), `extrema` (default
`false`: the vertices of the explicit surfaces).  A curve `X = g(t)` in
`paths` may say `tnb: true` for the tangent, normal and binormal at its middle.

Every string of a 3D plot is one formula, one line of the paper's source
as a math region or `$…$` in prose keeps it: a list of them (a point, a
range, the values of `c`) is an array, never a comma-separated text.  The
dialog's 2D editor edits each, and a whole line written as people write it
(`X = (…), 0 <= u <= 2pi, …`, `x^2 + y^2 <= 1, 0 <= z <= 2`, a curve's
`(…), 0 <= t <= 1`) is split into these pieces there (`Scene3D.surfacePieces`,
`Scene3D.pathPieces`); the file never holds such a line.

`curve.of` counts the surfaces that are kept: when an empty surface is
dropped, the indexes are mapped to the ones left, and a curve that no longer
names two different surfaces is dropped; `levels.of` and `tangent.of` are
mapped the same way, and dropped when their surface is.  The `view` is saved beside the
region, outside the fields the result cache reads, like `format`: turning
the figure never recomputes it.  Without `view` the figure looks along the
book's direction (x towards the reader) unless that sees a plane or the
curve edge on.

The surfaces may use the paper's definitions.  An equation that GiAC
cannot solve for `z` and that does not compile (a unit, a function the paper
defines), an `implicit` one that does not compile, two cylinders written with units or defined functions,
or surfaces that do not meet inside the range become the region's `error`;
the rest of the paper is calculated.  Two plain cylinders meet in vertical
lines, which are drawn.

### `table`

A grid of raw cells, edited on the sheet.

```json
{
  "type": "table",
  "name": "lab",
  "header": true,
  "rows": [["t", "x"], ["0", "0"], ["1", { "text": "1.1", "bold": true }]],
  "columns": [{ "align": "right" }, { "width": 60 }]
}
```

| field | type | default | meaning |
|---|---|---|---|
| `rows` | array | `[]` | the rows, each as long as the widest (a shorter one is padded with empty cells); a cell is its text, or `{ text, bold, italic, color, background, align }` when it has a look of its own, which goes with it when rows or columns move |
| `columns` | array | one `{}` a column | each column's `align` (`left`, `center`, `right`) and `width` in points (none fits the text); the table is as wide as its columns, narrowed to the region's width when they do not fit |
| `header` | boolean | `false` | the first row names the columns, drawn bold |
| `name` | string | absent | a name of the paper: the table is the matrix of its cells below the heading when every one is a number, and with `header` each column whose cells are all numbers is a vector named by its heading |
| `origin` | object | absent | where an imported table came from, for **Reload**: `path` (relative to the paper's folder when the file is in it, absolute otherwise), `sheet` (a workbook's sheet by name) and `range` (`A1:C20`, or open at the bottom, `A1:C`, when it reached the last row, so rows the file gains come in) |
| `id`, `next` | string | absent | a document-local name for the frame, and the name of the frame that continues it, as a text frame has (`Tabular.resolve`): the first frame holds every row, each shows the rows that fit its height, a frame that continues it repeats the heading row (`header`) and the last shows the rest and grows.  A frame after the first holds no rows of its own and takes the first's columns, name and look |
| `align` | string | `"left"` | the alignment of a cell that says none and whose column says none |
| `border` | boolean | `true` | draw the grid lines |
| `style` | string | `"body"` | a name from `textStyles` |

Cells are kept as written: a number is its text (`1,5` reads as 1.5 when the
table is used), and a unit is a cell like any other, so a column of units is
one more column.  A heading that is no name of the paper (`2x`, `v (m/s)`)
defines nothing; a name the table defines and a math region defines again is
a redefinition, as two math regions would be.

### `image`

A picture stored in the document as base64.

| field | type | default | meaning |
|---|---|---|---|
| `data` | string | required | the image bytes, base64 (PNG, JPEG, WebP, BMP or TIFF) |
| `pixelWidth`, `pixelHeight` | number | `0` | source size in pixels; used for flow height; decoded when omitted |
| `crop` | object | the whole image | `{ x, y, width, height }` in source pixels; read from older papers, never written: cropping is real |
| `alt` | string | `""` | alternative text for the HTML export |

The display rectangle is the region's geometry (`width` and `height` in
points); moving the bottom-right handle or the image dialog changes it.  The
crop in the application is real (`Raster.cutOut`): the box is cut out and
stored again as PNG, with its `pixelWidth` and `pixelHeight`, so the base64
holds only what shows.  Give the region
explicit geometry when it must keep a particular display size; in flow it uses
the content width and the crop's aspect ratio.

### `solve`

A numeric solve block.

| field | type | default | meaning |
|---|---|---|---|
| `equations` | string | `""` | one equation per line |
| `variables` | string | `""` | comma-separated names; an optional `[unit]` declares one |
| `guess` | string | `""` | one starting number per variable, comma-separated |
| `bounds` | string | `""` | `x: -5..5, y: 0..1` |
| `weights` | string | `""` | one non-negative number per equation |
| `mode` | string | `"find"` | `find` (solve) or `minerr` (least squares) |
| `constraints` | string | `""` | inequalities, one per line or semicolon, for `minerr` |

The linear path is exact for a square system and weighted least squares for
an overdetermined one.  Nonlinear equations use Newton/Gauss-Newton from
deterministic seeds and report every distinct root.  A single equation or a
square system without `guess`, `bounds` or `weights` may fall back to
GiAC's exact solve (each root checked in the equations); a block with units
that GiAC does not answer goes to the unit-aware least-squares path.  A declared
unit is written `x [kg]`; a missing unit can be inferred when it is the only
unknown unit in an equation.  A weight is one per equation (`weights` is not
per variable).  Constraints use `<=`, `>=`, `<` or `>`, for example
`x + y >= 2`.

### `ode`

An initial-value ODE, ODE system, higher-order equation or index-1 DAE.

| field | type | default | meaning |
|---|---|---|---|
| `expression` | string | `""` | the right-hand side, one per line; **not** `y' = ...` |
| `x0`, `x1` | string | `"0"`, `"2"` | interval endpoints; may carry a unit.  `x1` may be two ends `"a, b"` with a < x0 < b: the run goes from x0 to each |
| `y0` | string | `"1"` | one initial value per equation, comma-separated; each may carry a unit |
| `dy0` | string | `""` | initial lower derivatives for `order` > 1, grouped by derivative level |
| `steps` | string | `"40"` | fixed step count, or plotted sample count when adaptive |
| `tolerance` | string | `""` | empty means fixed RK4; a positive value selects adaptive Dormand-Prince 5(4) |
| `event` | string | `""` | events, one per line or semicolon; see below |
| `stiff` | boolean | `false` | implicit Euler (or adaptive implicit trapezoidal with a tolerance) |
| `order` | number | `1` | 1–6; the equation is `y` with that many primes |
| `dae` | boolean | `false` | read `expression` as full index-1 equations |
| `reduce` | string | `"none"` | `none`, `once` or `twice` (DAE only) |

For one state the name is `y`; for a system it is `y1..yn`.  `expression`
holds the right-hand side only: `y' = -y` is stored as `"-y"`.  With
`order: 2`, the right-hand side is the second derivative and may use `y` and
`y'`; `dy0` lists the initial first derivatives in variable order.  In a
system, write one right-hand side per line (`"-y1\n-2*y2"`) and one `y0` per
line's state (`"1, 1"`).  With `dae: true`, `expression` holds complete
equations such as `y1' = -y2` and `0 = y1 + y2 - 1`, one per line.

An event line is an expression over `x` and the state names, optionally
prefixed by a colon group: `record down: y - 0.5`.  The words are `stop` (the
default), `record`, `up`/`rising` and `down`/`falling`, in any order.  A
`record` event adds a line under the result and a marker on the curve and
integration continues; the earliest stop crossing ends the run.  A unitless
slope for a unitful state, an incompatible unit, a bad tolerance or an
explicit/implicit mismatch is reported as that region's error.

### `pagebreak`

`{ "type": "pagebreak" }`.  In flow layout it starts a new page and stays for
old files; **Insert > New page** now appends to the explicit `pages` list and
creates no hidden region.  A `pagebreak` anchor from an older geometry paper
is drawn as a dashed marker and is dropped once another region shares its
page; `Document.removePage` removes a page and its regions, while the Pages
tab's **Remove page** removes an empty one.

### `separator`

`{ "type": "separator" }` draws a horizontal rule across its box, centred
vertically: 16 points high in flow layout, or the region's own `height` when
placed.  It is a selectable, movable and resizable region with no source or
result; LaTeX exports it as a rule and MathML as `<hr>`.

## Result format

`format` is optional on any region and changes only how a numeric result is
spelled, never its value:

```json
"format": { "mode": "decimal", "places": 4, "threshold": 3, "trailing": false }
```

| field | type | default | meaning |
|---|---|---|---|
| `mode` | string | `"general"` | `general`, `decimal`, `scientific` or `engineering` |
| `places` | number | `3` | digits after the point, 0–12 |
| `threshold` | number | `3` | `general` switches to scientific at 10^threshold, 0–15 |
| `trailing` | boolean | `false` | keep trailing zeros |

It applies to a number followed by a unit or nothing; a fraction, a relation
or a symbolic answer keeps its mathematical form.  A unit may begin with any
symbol (`µm`, `Ω`, `Å`, `°C`, `%`), written as it is read.
Engineering writes a value between one and a thousand as it is, with no
`×10^0`, and scientific and engineering write their product with a `×` that
the equation style does not change.  A region with a format is evaluated with
its unit **unprefixed** (`0.0001234 m ∕ s`, not `123.4 µm ∕ s`), so the number
is the value the notation is about.  A bare expression (no `=`
and no `:=`) is notation and is displayed without a result; `:=` defines and
shows the value of the definition, and `=` asks for the value.

## Styles

### `textStyles`

A table of named fonts.  `body`, `heading` and `title` always exist; any
other name is a custom style.  A text region's `style` is one of these
names.  A style may derive from another with `base`:

```json
"textStyles": {
  "body": { "family": "Cantarell", "size": 11, "bold": false, "italic": false },
  "heading": { "family": "Cantarell", "size": 16, "bold": true, "italic": false },
  "title": { "family": "Cantarell", "size": 20, "bold": true, "italic": false },
  "quote": { "base": "body", "italic": true }
}
```

Fields: `family` (string), `size` (points, 6–96), `bold`, `italic`
(booleans) and `base` (another style name).  A field a style does not set
comes from its base; an unresolved name falls back to `body`.  The three
defaults above are used when the table omits them.  A font object inside
`mathStyles` is clamped to 6–72 points.

### `regionStyles`

Reusable named **frame styles** live in `regionStyles`, beside `textStyles`
and `mathStyles`.  Each entry is the frame only: borders, background fill and
padding.  Text style and alignment are independent (`style`/`align` on a
text region, set from the toolbar/Text controls) and are never stored or
applied by a frame style.  The built-ins **Title highlight**, **Note
highlight** and **Code block** are always available and are not written to
the file; the table stores the custom frame styles made by the user:

```json
"regionStyles": {
  "My note": {
    "frame": { "fill": "#f6f5f4", "padding": 6,
               "top": { "width": 4, "color": "#3584e4" } }
  }
}
```

| field | type | meaning |
|---|---|---|
| `frame` | object | the [frame](#borders-and-shading-frame) to apply |

A frame style applies the frame to any region.  The format bar's **Frame**
combo and the context menu's **Apply frame style** submenu apply a frame
style to the selected regions; the combo's first option, **No frame**, clears
the frame (borders, fill and padding) while leaving text style and alignment
alone, and a manual frame that matches no style is shown as `(custom)`.  In
**Borders and shading…** the style list,
**Save style** and **Delete** (custom styles only) manage the table.  Built-in
names are reserved and a custom style name is trimmed and at most 40
characters.

### `mathStyles`

```json
"mathStyles": {
  "variables": { "family": "STIX Two Math", "size": 11, "bold": false, "italic": true },
  "constants": { "family": "STIX Two Math", "size": 11, "bold": false, "italic": false },
  "text": { "family": "Cantarell", "size": 8, "bold": false, "italic": false },
  "color": "#333333",
  "multiplication": "dot",
  "user": {}
}
```

`variables`, `constants` and `text` are font objects as above; `color` is
the equation colour; `multiplication` is how an explicit `*` is drawn
(`dot`, `times` or `space`); `user` is a table of extra style names, each a
font object.  A math region's `nameStyles`/`numberStyles` values may name
`Variables`, `Constants`, `Math Text Font` or any key of `user`.  Computed
results always use the `constants` style.

Two optional keys style units, and are written only when set:

```json
"units": { "family": "STIX Two Math", "size": 11, "bold": false, "italic": false },
"unitColor": "#1a5fb4"
```

`units` is the font of a unit the formula writes as one -- after its
number (`2 kg`), under a quantity's fraction bar (`60 km/h`) or after `to`,
a unit the catalog knows with or without an SI prefix -- in the source and
in the result; `unitColor` is its colour.  Without them a unit is drawn as a
name.  `Units` is not a value for `nameStyles`.

## Math source

`source` is linear text.  The whole paper is one table of names per
evaluation pass:

- `name := expression` defines a name or a function (`f(x) := x^2`).  All
  definitions are collected first and ordered by their dependencies, so a
  formula may use a definition written below it.  Duplicate definitions are
  ambiguous; a dependency cycle stops the definitions involved.
- `expression =` asks for the value and shows the result beside it.
- a bare expression is notation: it is drawn, but no result is requested.
- `2 kg`, `9.81 m/s^2`, `mass*accel`, `sqrt(x)`, `root(x, 3)`,
  `integrate(x^2, 0, 1, x)`, `[1, 2; 3, 4]`, `2 <= 3`, `5!`, `2%` are all
  ordinary source.  `i` and `j` are the imaginary unit.
- `v[2]` and `M[2, 1]` are elements, counted from 1, the bracket written
  right after the name; `v [2]` (with a space) is a product, and `v_0` a
  name.
- `1..5` and `0, 0.25..1` are ranges: columns of values.  A formula that
  uses one is worked out per value (`f(x) =` is a table).
- `y[1] := 1` and `y[i + 1] := y[i] + h` define the vector y by its
  elements, in document order; every `y[…] :=` region is part of one y.
- `1 nudo := 1852 m/h` declares a unit of the paper: its definition is
  numbers and units, its symbol two or more letters, no digits.
- A definition that resolves to a finite scalar can be used as a constant in
  a solve block.  Definitions are document-wide.
- Names and units share a namespace: `m` is the metre and `F` the farad.
  Prefer descriptive names such as `mass` and `force` over `m` and `F`.

The 2D editor and the typesetter read the same source.  A LaTeX-looking
source is drawn as its 2D form and converted for evaluation, but linear
source is the portable form and the one to write.

## What the reader normalises

`Document.parse` is deliberately forgiving.  A hand-written file should rely
on only these guarantees:

- **Unknown region types are dropped** without an error.  If a paper opens
  with fewer regions than the file has, check the `type` spelling.
- **Unknown fields are ignored.**  Results can be present in the file but are
  not read; they disappear on the next save.
- **Missing fields take the defaults** in the tables above.
- **Out-of-range values are normalised.**  `precision` 1–15, margins 12–144
  pt, grid 2–25 mm, text sizes 6–96 pt (6–72 in math styles), plot width 1–6,
  ODE order 1–6, result places 0–12 and
  threshold 0–15, a 3D view's elevation 0–180° and turn modulo 360°; a page dimension outside 200–2000 pt falls back to the
  preset.
- **The reader does not validate semantics.**  A bad formula, matrix or solve
  block becomes that region's `error` (the PDF prints a matrix error as
  well), not a failure of the whole document; a malformed table produces the
  summary its rows allow.
- **`margin` is legacy.**  Writing `margins` is the current form; `toData`
  writes both so old readers keep working.
- **Saving adds geometry.**  The application places a flow paper on open and
  writes `page`, `x`, `y`, `width` and `height` when it saves.  A later hand
  edit may keep them, or may drop all of them to return to flow layout.

## Verifying without the application

The library is widget-free, so a small console project can parse, evaluate
and print a PDF.  It needs the runtime; the `giacflow` library, when it is
on the library path, adds the calculus:

```sh
mkdir -p /tmp/mpcheck
cat > /tmp/mpcheck/project.btp <<'EOF'
{
  "id": "local.mathpaper.check",
  "name": "mathpaper-check",
  "main": "Main",
  "uses": ["mathpaper"],
  "version": "0.1",
  "sources": ["Main.js"]
}
EOF
cat > /tmp/mpcheck/Main.js <<'EOF'
function Main() {
    const path = Application.Arguments[0];
    const document = Document.parse(File.Load(path));
    Console.WriteLine("regions: " + document.regions.length);

    const engine = new Engine();
    engine.evaluateDocument(document);
    Document.placeFlow(document);
    Document.ensureTitleRegion(document);

    for (let i = 0; i < document.regions.length; i++) {
        const region = document.regions[i];
        const text = region.error || region.result || "";
        if (text)
            Console.WriteLine(i + " " + region.type + ": " + text);
    }

    const out = new Regex(/\.mpaper$/).Replace(path, "", 1) + ".pdf";
    Console.WriteLine("pages: " + Pdf.write(out, document, engine) + " -> " + out);
}
EOF
```

From this repository, with the paper at `/tmp/mpcheck/paper.mpaper`:

```sh
BINTANA_LIB_PATH="$PWD/lib:$PWD/../bintana-giac-flow/build/lib" \
    ../bintana/build/bintana /tmp/mpcheck /tmp/mpcheck/paper.mpaper
```

It prints the region count, every math/solve/ODE result or error, and writes
`paper.pdf` next to the input.  Compare the region count with the file: a
lower number means a region `type` was misspelled and dropped.  The PDF is
the final check for plots, which are drawn there.  `Document.ensureTitleRegion` is what puts the metadata title
on the page in a headless render.

The scripts in `tests/` cover the rest: `./tests/capture.sh paper.mpaper
/tmp/capture` writes a window PNG, `./tests/mathml.sh paper.mpaper
/tmp/formulas.html` writes the MathML sheet, and `./tests/run.sh` runs the
whole suite.  Those scripts need `xvfb-run` because they open the real
window; the console project above does not.

## A longer example

```json
{
  "format": "bintana-mathpaper/1",
  "title": "Damped oscillator",
  "precision": 8,
  "page": { "size": "a4", "orientation": "portrait" },
  "margins": { "top": 56, "right": 48, "bottom": 48, "left": 48 },
  "header": { "enabled": true, "text": "{title}", "align": "right" },
  "footer": { "enabled": true, "text": "Page {page} of {pages}", "align": "center" },
  "regions": [
    { "type": "text", "source": "**Damped oscillator**\nA worked example written by hand.",
      "rich": true },
    { "type": "text", "source": "Parameters\n- mass: 2 kg\n- stiffness: 8 N/m\n- damping: 0.4 N s/m",
      "rich": true },
    { "type": "math", "source": "mass := 2 kg" },
    { "type": "math", "source": "stiffness := 8 N/m" },
    { "type": "math", "source": "omega := sqrt(stiffness/mass)" },
    { "type": "math", "source": "omega =", "format": { "mode": "decimal", "places": 4 } },
    { "type": "table", "name": "decay", "header": true,
      "rows": [["t", "x"], ["0", "1.00"], ["0.5", "0.72"], ["1.0", "0.31"], ["1.5", "0.02"]] },
    { "type": "math", "source": "polyfit(t, x, 1) =" },
    { "type": "matrix", "source": "[2, 1; 1, 3]", "operation": "eigenvalues" },
    { "type": "solve", "equations": "x + y = 3\nx - y = 1", "variables": "x, y" },
    { "type": "plot", "curves": [{ "kind": "function", "f": "sin(x)" }],
      "xmin": 0, "xmax": 6.283185307, "xlabel": "x", "ylabel": "sin(x)",
      "legend": "bottom-right" },
    { "type": "ode", "expression": "-y", "x0": "0", "y0": "1", "x1": "2",
      "steps": "40", "event": "record down: y - 0.5" },
    { "type": "pagebreak" },
    { "type": "text", "source": "A new page, started by a page break." }
  ]
}
```

It evaluates, prints three pages (the regions flow onto a second page, and the
page break starts a third), and opens in the application without geometry; the
application places every region in order.

## Authoring checklist

1. Start with `"format": "bintana-mathpaper/1"` and a `regions` array.
2. Omit `page`, `x`, `y`, `width` and `height` to get the flow layout; add
   them only when the paper needs absolute placement.
3. Write `expr =` where a result should appear and `name := expr` for a
   definition; a bare expression is only drawn.
4. In an `ode` region, put the right-hand side in `expression` (`"-y"`), not
   `"y' = -y"`.
5. Quote the ODE's `x0`, `y0`, `x1` and `steps`; they are strings in the
   format.
6. Set `rich: true` if a text region uses any of the inline markers above
   (bold, italic, underline, strike, colour, highlight, bullet or numbered
   items); otherwise they print literally.  `[label](target)` links work in
   either mode.
7. End a page with `{ "type": "pagebreak" }` in flow mode, or give the next
   region a higher `page` when every region has geometry.
8. Check the region count and the printed errors with the console project
   above, then look at the PDF.
