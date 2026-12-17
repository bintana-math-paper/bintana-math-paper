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


## Current state (cut)

- **Topics and operations**: `vectorcalculus` (directional derivatives,
  tangent plane, `implicitdiff` with a point/partials, linearization, chain
  rule, change of variables, second derivative test, triple product, multiple
  integrals, average value, center of mass, surface area, error propagation,
  Lagrange multipliers, related rates, lines and planes, `unit`, `proj`,
  `angle`); `linearalgebra` (`rref`, `rank`, `trace`, `nullspace`,
  `eigenvalues`, `eigenvectors`, `characteristicpoly`, `gramschmidt`,
  `columnspace`, `rowspace`); `precalculus` (`midpoint`, `slope`, `distance`,
  `completesquare`); `algebra` (`partialfractions`, `trigexpand`);
  `statistics` (`correlation`, `normalpdf`, `normalcdf`, `binomialpdf`);
  `numerical` (`trapezoid`, `simpson`).
- **Answers**: every `Worked` operation computes with GiAC or in the JS layer
  and is checked with numbers before it is shown; the operations that already
  existed in the core (the classic `implicitdiff`, `grad`, `jacobian`,
  `taylor`, `dsolve`, …) stay in the core.
- **Catalog and palette**: every operation has a `Catalog.functions` entry
  with an example and checked answer, a formula card (`Worked.formulaCard`)
  and, per topic, palette buttons.
- **Show steps**: chains of its own for `dirderiv`, `tangentplane` and a basic
  part of the rest (`implicitdiff` with a point, `linearize`, `chainrule`,
  `changevars`, `secondderivtest`, `tripleproduct`, `distance`, `midpoint`,
  `slope`, `completesquare`, `unit`, `proj`, `angle`, `rref`, `rank`,
  `trace`, `nullspace`, `eigenvalues`, `characteristicpoly`).  The other
  operations show the answer and formula card, but no Show steps chain yet.
- **Tests**: `tests/tests/MathPaperTest.js` covers answers, errors, the
  catalog, the palette and the basic chains; `tests/parity.sh` stays at 437
  same cases; `tests/ui.sh` covers the window.

## Long-term plan

1. **Finish Show steps** for the remaining `Worked` operations
   (`multiintegrate`, `averagevalue`, `centerofmass`, `surfacearea`,
   `errorprop`, `lagrange`, `relatedrates`, lines and planes, `eigenvectors`,
   `gramschmidt`, `columnspace`, `rowspace`, statistics and numerical).
2. **ODEs**: `Student[ODEs]` methods over `dsolve`/`OdeSolve` (separable,
   first-order linear, second order, undetermined coefficients, variation of
   parameters, Laplace, series), with numerical checks of the solution.
3. **Linear algebra**: `LU` and `QR` once the representation of the pair of
   matrices is decided; linear systems with steps; diagonalization; more
   factorizations.
4. **Calculus1**: a session API for one step at a time (`Hint`, `Rule`,
   `Undo`), separate from the complete chains; visualization as data for the
   UI, not in the engine.
5. **Statistics**: descriptive statistics (with an explicit choice of sample
   or population), distributions (CDF/PDF/quantiles), hypothesis tests and
   tables.
6. **Numerical analysis**: root finding (bisection, Newton, secant),
   interpolation, ODE methods (Euler, Runge-Kutta), iteration tables.
7. **Core giac-flow**: keep it pure (no student operations); improve missing
   native chains (`gcd`, `lcm`, `mod`, etc.) and the corpus.
8. **Internationalization**: translate the new `Catalog` and `Worked`
   descriptions into Spanish (`po/es.po`).
