# Worked operations

`lib/mathpaper/Worked.js` is Math Papper's student-facing layer: operations
worked out the way a course writes them, on top of the paper's core calculus
(`Symbolic` and giac-flow).  It is not part of giac-flow: the engine only
steps native GiAC expressions.

## Structure

- `Worked.topics` groups operations by the paper's own topics (`vectorcalculus`
  today: `dirderiv`, `tangentplane`), not by Maple's package names.
- `Worked.operations` is the set of implemented call names.
- `Worked.answer(ast, engine, options, exact, capture)` computes and checks an
  answer; with `capture` it also records the step lines.
- `Worked.steps(source)` returns `{ok, steps, answer, warnings}` for Show steps.
- `Worked.formulaCard(top)` gives the reference card shown above a chain.
- `Worked.handles(source)` tells the step dialog whether a formula belongs to
  this layer.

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
