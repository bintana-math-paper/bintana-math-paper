# Worked operations

`lib/mathpaper/Worked.js` is Math Papper's student-facing layer: operations
worked out the way a course writes them, on top of the paper's core calculus
(`Symbolic` and giac-flow).  It is not part of giac-flow: the engine only
steps native GiAC expressions.

## Structure

- `Worked.js` holds the dispatch (`Worked.answer`, `Worked.handler`), the
  helpers more than one topic uses, the formula cards and the topic table;
  each topic's operations are a class of their own: `WorkedVector`
  (vector calculus, lines and planes), `WorkedLinear`, `WorkedStatistics`,
  `WorkedNumerical`, `WorkedAlgebra` (precalculus and algebra) and
  `WorkedOde`.  A helper only one topic calls lives in that topic's class.
- The handler table is built on first use: in a `Task`'s worker the
  library's files are modules, and another file's class is not a global
  while `Worked.js` itself is evaluated.  A top-level line that names a
  topic class breaks every pass in the worker, which the `worker` phase of
  `tests/ui.sh` catches.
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
not a prose string; the steps and cards carry the didactic text.

A worked operation inside a larger formula (`2*ttest(data, 5)[2]`,
`y[5] - euler(…)`) is answered first by `Engine.workedInside`, its answer
put in its place with every digit the double has (`options.inner`), and
the rest is Numeric's or GiAC's.  A test's row shown on its own has the
paper's digits, ≈ when they round it.

Beyond the catalogue's one example each, the statistics and numerical
operations are cases of the parity corpus (`tests/parity/cases.py`, groups
`statistics` and `numerical`): a distribution, quantile or test is judged
against mpmath's own (incomplete beta and gamma, `findroot`), and a method
against its rule written out at 120 digits.  Show steps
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
`characteristicpoly`, `gramschmidt`, `columnspace`, `rowspace`, `lu`, `qr`,
`cholesky`, `linsolve` and `diagonalize`; the vector topic adds `unit`, `proj` and `angle` on top
of the core `dot`, `cross` and `norm`.  The Differential equations topic adds
`separable`, `firstorderlinear`, `secondorder`, `byundeterminedcoefficients`,
`byvariationofparameters`, `cauchyEuler`, `bylaplacetransform`, `byseries`
and `reduceorder`, over `dsolve`/`OdeSolve`.  The Statistics topic adds
`correlation`, `covariance`, `skewness`, `kurtosis`, `quartile`, `percentile`,
`mode`, `frequencytable`, `normalpdf`, `normalcdf`, `normalquantile`,
`binomialpdf`, `binomialcdf`, `binomialquantile`, `studenttpdf`,
`studenttcdf`, `studenttquantile`, `chisquarepdf`, `chisquarecdf`,
`chisquarequantile`, `poissonpdf`, `poissoncdf`, `poissonquantile`,
`ztest`, `ttest`, `ttest2`, `ttestpaired`, `ztest2`, `chi2test`,
`chi2independence`, `anova1`, `linregtest`, `fpdf`, `fcdf` and `fquantile`;
the Curve fitting topic adds `polyfit`, `expfit`, `powerfit`, `logisticfit`
and `regress`, each with its `…c` (coefficients with standard errors and
95% intervals), `…stat` (n, degrees of freedom, r², adjusted r², residual
sd) and `…band` (the fit at x₀ with its confidence and prediction
intervals), over `Data`'s least squares (QR for the linear ones,
Gauss-Newton with damping for the others) and checked by the normal
equations (`WorkedStatistics.fitChecks`); a list argument that is no
written vector is read as the column the paper computes
(`Numeric.column`), so a table's column or `2 exp(0.5 x)` is one;
the Numerical analysis topic adds `trapezoid`, `simpson`,
`richardson`, `adaptive`, `heun` and `cubicspline`,
`bisection`, `newton`, `secant`, `interpolate`, `euler` and `rungekutta`.
New operations are added here, in their topic's class and in
`Worked.handlerTable`, with their answer checks, formula cards, Catalog entries and tests, not as
giac-flow student commands.


## Implemented operations (current cut)

All of them have a `Catalog.functions` entry with an example and checked
answer, a formula card (`Worked.formulaCard`, or `StepSource.formulaCard` for
`implicitdiff`), an answer checked with numbers and a Show steps chain
(`Worked.steps`).  "Steps" is whether `Worked.steps` gives that chain.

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
| Vector calculus | `multiintegrate` (Cartesian, polar, cylindrical, spherical) | yes | yes |
| Vector calculus | `averagevalue` | yes | yes |
| Vector calculus | `centerofmass` | yes | yes |
| Vector calculus | `surfacearea` | yes | yes |
| Vector calculus | `errorprop` | yes | yes |
| Vector calculus | `lagrange` | yes | yes |
| Vector calculus | `relatedrates` | yes | yes |
| Vector calculus | `line`, `linedir` | yes | yes |
| Vector calculus | `plane`, `planen` | yes | yes |
| Vector calculus | `lineeq`, `lineeqd`, `planeeq` | yes | yes |
| Vector calculus | `distpointline`, `distpointplane`, `distlines` | yes | yes |
| Vector calculus | `projectpointline`, `projectpointplane` | yes | yes |
| Vector calculus | `intersectlineplane` | yes | yes |
| Vector calculus | `unit`, `proj`, `angle` | yes | yes |
| Differential equations | `separable` | yes | yes |
| Differential equations | `firstorderlinear` | yes | yes |
| Differential equations | `secondorder` | yes | yes |
| Differential equations | `byundeterminedcoefficients` | yes | yes |
| Differential equations | `byvariationofparameters` | yes | yes |
| Differential equations | `cauchyEuler` | yes | yes |
| Differential equations | `bylaplacetransform` | yes | yes |
| Differential equations | `byseries` | yes | yes |
| Differential equations | `reduceorder` | yes | yes |
| Linear algebra | `rref`, `rank`, `trace` | yes | yes |
| Linear algebra | `nullspace`, `eigenvalues` | yes | yes |
| Linear algebra | `characteristicpoly` | yes | yes |
| Linear algebra | `eigenvectors` | yes | yes |
| Linear algebra | `gramschmidt` | yes | yes |
| Linear algebra | `columnspace`, `rowspace` | yes | yes |
| Linear algebra | `lu`, `qr`, `cholesky` | yes | yes |
| Linear algebra | `linsolve`, `diagonalize` | yes | yes |
| Precalculus | `midpoint`, `slope`, `distance` | yes | yes |
| Precalculus | `completesquare` | yes | yes |
| Algebra | `partialfractions` | yes | yes |
| Algebra | `trigexpand` | yes | yes |
| Statistics | `correlation`, `covariance` | yes | yes |
| Statistics | `skewness`, `kurtosis` | yes | yes |
| Statistics | `quartile`, `percentile`, `mode`, `frequencytable` | yes | yes |
| Statistics | `normalpdf`, `normalcdf`, `normalquantile` | yes | yes |
| Statistics | `binomialpdf`, `binomialcdf`, `binomialquantile` | yes | yes |
| Statistics | `studenttpdf`, `studenttcdf`, `studenttquantile` | yes | yes |
| Statistics | `chisquarepdf`, `chisquarecdf`, `chisquarequantile` | yes | yes |
| Statistics | `poissonpdf`, `poissoncdf`, `poissonquantile` | yes | yes |
| Statistics | `ztest`, `ttest`, `ttest2`, `ttestpaired`, `ztest2`, `chi2test`, `chi2independence` | yes | yes |
| Statistics | `anova1`, `linregtest` | yes | yes |
| Statistics | `fpdf`, `fcdf`, `fquantile` | yes | yes |
| Curve fitting | `polyfit`, `expfit`, `powerfit`, `logisticfit`, `regress` | yes | yes |
| Curve fitting | the same with `c`, `stat` and `band` | yes | yes |
| Numerical | `trapezoid`, `simpson`, `richardson`, `adaptive` | yes | yes |
| Numerical | `bisection`, `brent`, `newton`, `secant` | yes | yes |
| Numerical | `broyden`, `neldermead` | yes | yes |
| Numerical | `interpolate`, `cubicspline`, `lspline`, `pspline`, `cspline` | yes | yes |
| Numerical | `euler`, `heun`, `rungekutta` | yes | yes |

`multiintegrate(f, [θ, 0, π/2], [r, 0, 2], polar)` integrates in polar
coordinates; `cylindrical` takes r, θ and z, `spherical` ρ, θ and φ, with φ
measured from the +z axis (x = ρ sin φ cos θ, y = ρ sin φ sin θ,
z = ρ cos φ, as in Stewart; physics books often swap θ and φ).  The bounds
must name exactly those variables.  x, y and z in the integrand are written
in them, so the integrand can stay as the exercise states it, and the
Jacobian (r, or ρ² sin φ) multiplies it; an integrand already in r and θ
only gains the Jacobian.  A paper's own x is not put in: inside the call x is
the coordinate.  Show steps lists the coordinates, the Jacobian, the
integrand, the nested integral and the value, under a card for the
coordinates.

`lu(M)` returns the nested vector `[P, L, U]` with `P A = L U`, and `qr(M)`
returns `[Q, R]` with `A = Q R` (thin QR, `m >= n` and independent columns).
Multiple assignment `P, L, U := lu(A)` and `Q, R := qr(B)` binds each matrix
to a name for later formulas.

The numerical operations return their final number and include the iteration
table in Show steps: `bisection`, `brent`, `newton` and `secant` for scalar
roots; `broyden([f, g, ...], [x, y, ...], [a, b, ...], n)` for a square
system with an initial finite-difference Jacobian and rank-one updates, its
answer `[x, y]`; `neldermead(f, [x, y, ...], [a, b, ...], n)` for the best
simplex point of a scalar multivariate function, its answer `[x, y]`;
`interpolate` for Lagrange interpolation (a value or a polynomial in a
symbol); and `euler` and `rungekutta` for `y' = f(x, y)`.  Brent's method
safeguards inverse quadratic interpolation and the secant step with bisection
in a sign-changing bracket.  `cubicspline`, `lspline`, `pspline` and
`cspline` all interpolate the same point matrix with a piecewise cubic whose
first and second derivatives are continuous; `lspline` (like `cubicspline`)
has zero curvature at both ends (the natural spline), `pspline` holds the
second derivative constant over the first and last intervals, and `cspline`
extrapolates the second derivative linearly from the nearest two interior
knots (the not-a-knot condition, exact for a cubic).  A quadratic through
three points is reproduced by `pspline`/`cspline`; `cspline` with three
points uses the same parabola because the cubic condition is degenerate.  The ODE operations
cover first-order separable and linear equations,
constant-coefficient second-order equations (homogeneous, undetermined
coefficients and variation of parameters), Cauchy-Euler equations, Laplace
initial value problems at 0, truncated power series and reduction of order.
Every solution is checked in the equation and, when given, at its initial
values.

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
| Linear algebra | eigenvalues with multiplicity, SVD | systems, diagonalization, `lu`, `qr` and Cholesky are done |
| Statistics | post-hoc tests | descriptive statistics, normal/binomial/Student t/chi-square/Poisson/F distributions, one- and two-sample tests (z/t), paired t-test, chi-square tests, ANOVA, regression inference and frequency tables are done |
| Numerical analysis | more ODE methods (Adams, implicit) | quadrature, Richardson, adaptive Simpson, splines (natural, parabolic and cubic ends), root finding (bisection, Brent, Newton, secant, Broyden, Nelder-Mead), interpolation, Euler, Heun and RK4 are done |
| Core giac-flow | more native chains and corpus coverage | `gcd`, `lcm`, `irem`, `iquo`, `normal` and `simplify` are done; keep giac-flow pure: no student operations |
| Internationalization | Spanish for the worked operations' own refusal prose | done for the `Catalog`, palette, formula cards, Worked step titles and the parser/LaTeX/ODE/solve-block/symbolic/matrix/region/special-function diagnostics in `po/es.po` |

The Calculus1 interactive session API (`hint`, `rule`, `undo`) is intentionally
deferred: a minimal version would add little, and a complete one would open a
large area of unfinished UI and engine work.
