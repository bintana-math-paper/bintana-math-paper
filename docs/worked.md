# Worked operations

`lib/mathpaper/Worked.js` is Math Papper's student-facing layer: operations
worked out the way a course writes them, on top of the paper's core calculus
(`Symbolic` and giac-flow).  It is not part of giac-flow: the engine only
steps native GiAC expressions.

## Structure

- `Worked.topics` groups operations by the paper's own topics (`vectorcalculus`,
  `linearalgebra`, `precalculus`, `algebra`, `statistics`, `numerical`), not by
  Maple's package names.
- `Worked.operations` is the set of implemented call names.
- `Worked.answer(ast, engine, options, exact, capture)` computes and checks an
  answer; with `capture` it also records the step lines.
- `Worked.steps(source)` returns `{ok, steps, answer, warnings}` for Show steps.
- `Worked.formulaCard(top)` gives the reference card shown above a chain.
- `Worked.handles(source)` tells the step dialog whether a formula belongs to
  this layer.

`examples/worked-tour.mpaper` is a guided tour of the layer by topic: open it
from **File > Open**, each formula evaluates in place and the text explains
the notation and Show steps.

Each operation returns a mathematical value (number, vector, relation, list),
not a prose string; the steps and cards carry the didactic text.  Show steps
asks `Worked.steps` directly and does not send the worked call to giac-flow.

## Names

Names are lowercase, concatenated English like the existing Catalog
(`implicitdiff`, `dirderiv`, `tangentplane`, `jacobian`, `hessian`,
`laplacian`, `curl`, `div`, `grad`, `taylor`).  No course suffix (`3`) and no
form-field variant (`chaing`); an operation that already exists in the paper
is extended or reused instead of adding a near-duplicate:

| FlowCE personal name | Math Papper name |
|---|---|
| `impl3` | `implicitdiff` (extend the existing call) |
| `chain3`, `chaing` | `chainrule` |
| `dirv`, `dirq`, `dirr`, `dirdg` | `dirderiv` (and `dirderivto` if needed) |
| `grad3` | `grad` (extend the existing call) |
| `lin3` | `linearize` |
| `quad3` | existing `taylor(f, vars, P, 2)` |
| `tplane`, `tplanei` | existing `tangentplane` |
| `jac3` | existing `jacobian` |
| `chg3` | `changevars` |
| `sdt3` | `secondderivtest` |
| `tsp3` | `tripleproduct` |
| `mint3` | `multiintegrate` |
| `favg3` | `averagevalue` |
| `com3` | `centerofmass` |
| `sarea3` | `surfacearea` |
| `lag3` | `lagrange` |
| `rates3` | `relatedrates` |
| `err3` | `errorprop` |

Implemented in this layer: `dirderiv` (a vector or an angle in radians),
`dirderivto` (from P toward Q), `tangentplane`, `implicitdiff` (the core form
plus a point and the partials: `implicitdiff(eq, x, y, P)` or
`implicitdiff(eq, y, P)`), `linearize`, `chainrule`, `changevars`,
`secondderivtest`, `tripleproduct`, `multiintegrate`, `averagevalue`,
`centerofmass`, `surfacearea`, `errorprop`, `lagrange` and `relatedrates`.
`grad`, `jacobian` and `taylor` stay core operations; the extra steepest
direction information of `grad` is `grad` plus `norm` and the direction
`grad ∕ norm(grad)`.  The lines and planes block is pure functions over points and vectors (no
stateful `Line`/`Plane` objects): `line`, `linedir`, `plane`, `planen`,
`lineeq`, `lineeqd`, `planeeq`, `distpointline`, `distpointplane`, `distlines`,
`projectpointline`, `projectpointplane` and `intersectlineplane`; a line is
`[point; direction]` and a plane `[point; normal]`.  The Precalculus topic adds `midpoint`, `slope`, `distance` and
`completesquare`; the Algebra topic adds `partialfractions` and `trigexpand`.
The other Basics operations (`factor`, `expand`, `simplify`, `solve`, `gcd`,
`lcm`, `mod`, `normal`) are core operations already; their chains come from
giac-flow's Show steps where the engine has them.  The Linear algebra topic
adds `rref`, `rank`, `trace`, `nullspace`, `eigenvalues`, `eigenvectors`,
`characteristicpoly`, `gramschmidt`, `columnspace` and `rowspace`; the vector topic adds `unit`, `proj` and `angle` on top
of the core `dot`, `cross` and `norm`.  The Statistics topic adds
`correlation`, `normalpdf`, `normalcdf` and `binomialpdf`; the Numerical
analysis topic adds `trapezoid` and `simpson`.  New operations are added here with
their answer checks, formula cards, Catalog entries and tests, not as
giac-flow student commands.


## Implemented operations (current cut)

All of them have a `Catalog.functions` entry with an example and checked
answer, a formula card (`Worked.formulaCard`, or `StepSource.formulaCard` for
`implicitdiff`), and an answer checked with numbers.  "Steps" is whether
`Worked.steps` gives a Show steps chain.

| Topic | Operation | Answer | Steps |
|---|---|:---:|:---:|
| Vector calculus | `dirderiv` (vector or angle) | yes | yes |
| Vector calculus | `dirderivto` | yes | yes |
| Vector calculus | `tangentplane` | yes | yes |
| Vector calculus | `implicitdiff` (point / partials) | yes | yes |
| Vector calculus | `linearize` | yes | yes |
| Vector calculus | `chainrule` | yes | yes |
| Vector calculus | `changevars` | yes | yes |
| Vector calculus | `secondderivtest` | yes | yes |
| Vector calculus | `tripleproduct` | yes | yes |
| Vector calculus | `multiintegrate` | yes | — |
| Vector calculus | `averagevalue` | yes | — |
| Vector calculus | `centerofmass` | yes | — |
| Vector calculus | `surfacearea` | yes | — |
| Vector calculus | `errorprop` | yes | — |
| Vector calculus | `lagrange` | yes | — |
| Vector calculus | `relatedrates` | yes | — |
| Vector calculus | `line`, `linedir` | yes | — |
| Vector calculus | `plane`, `planen` | yes | — |
| Vector calculus | `lineeq`, `lineeqd`, `planeeq` | yes | — |
| Vector calculus | `distpointline`, `distpointplane`, `distlines` | yes | — |
| Vector calculus | `projectpointline`, `projectpointplane` | yes | — |
| Vector calculus | `intersectlineplane` | yes | — |
| Vector calculus | `unit`, `proj`, `angle` | yes | yes |
| Linear algebra | `rref`, `rank`, `trace` | yes | yes |
| Linear algebra | `nullspace`, `eigenvalues` | yes | yes |
| Linear algebra | `characteristicpoly` | yes | yes |
| Linear algebra | `eigenvectors` | yes | — |
| Linear algebra | `gramschmidt` | yes | — |
| Linear algebra | `columnspace`, `rowspace` | yes | — |
| Precalculus | `midpoint`, `slope`, `distance` | yes | yes |
| Precalculus | `completesquare` | yes | yes |
| Algebra | `partialfractions` | yes | — |
| Algebra | `trigexpand` | yes | — |
| Statistics | `correlation` | yes | — |
| Statistics | `normalpdf`, `normalcdf` | yes | — |
| Statistics | `binomialpdf` | yes | — |
| Numerical | `trapezoid`, `simpson` | yes | — |

The core keeps the native GiAC operations: `diff`, `integrate`, `limit`,
`sum`, `product`, `taylor`, `solve`, `factor`, `expand`, `simplify`, `normal`,
the classic `implicitdiff(eq, x, y)`, `grad`, `div`, `curl`, `jacobian`,
`hessian` and `laplacian`.  Show steps uses giac-flow's chains for them where
the engine has one; `dsolve`, `diffeq` and `orthogonal` are answered by
Math Papper/OdeSolve and have no giac-flow chain.

`examples/worked-tour.mpaper` is a guided tour of the layer by topic: open it
from **File > Open**, each formula evaluates in place and the text explains
the notation and Show steps.

## Planned operations (long-term plan)

| Topic | Planned | Notes / dependency |
|---|---|---|
| Show steps | chains for the 32 operations above marked `—` | first the basic ones: lines/planes, `partialfractions`, `trigexpand`, statistics, numerical, `eigenvectors`, `gramschmidt`, `columnspace`, `rowspace`, `multiintegrate`, `averagevalue`, `centerofmass`, `surfacearea`, `errorprop`, `lagrange`, `relatedrates` |
| ODEs | `separable`, `firstorderlinear`, `secondorder`, `byundeterminedcoefficients`, `byvariationofparameters`, `cauchyEuler`, `bylaplacetransform`, `byseries`, `reduceorder` | over `dsolve`/`OdeSolve`; check each solution numerically |
| Linear algebra | `lu`, `qr` | decide the representation of a pair of matrices in one result; then linear systems with steps, diagonalization, more factorizations |
| Calculus1 | session API for one step at a time (`hint`, `rule`, `undo`) | separate from the complete chains; visualization as data for the UI, not in the engine |
| Statistics | `covariance` (sample or population decision), `quartile`, `percentile`, `mode`, `skewness`, `kurtosis`, `binomialcdf`, distributions (CDF/PDF/quantiles), hypothesis tests, tables | descriptive first; tests and tables later |
| Numerical analysis | `bisection`, `newton`, `secant`, interpolation, `euler`, `rungekutta`, iteration tables | numeric answers with error bounds or iteration counts |
| Core giac-flow | native chains still missing (`gcd`, `lcm`, `mod`, …) and corpus coverage | keep giac-flow pure: no student operations |
| Internationalization | Spanish descriptions for the new `Catalog` and `Worked` entries | `po/es.po` |
