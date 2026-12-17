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


## Estado actual (corte)

- **Temas y operaciones**: `vectorcalculus` (derivadas direccionales, plano
  tangente, `implicitdiff` con punto/parciales, linealización, regla de la
  cadena, cambio de variables, test de segunda derivada, producto triple,
  integrales múltiples, promedio, centro de masa, área de superficie, error,
  Lagrange, razones relacionadas, rectas y planos, `unit`, `proj`, `angle`);
  `linearalgebra` (`rref`, `rank`, `trace`, `nullspace`, `eigenvalues`,
  `eigenvectors`, `characteristicpoly`, `gramschmidt`, `columnspace`,
  `rowspace`); `precalculus` (`midpoint`, `slope`, `distance`,
  `completesquare`); `algebra` (`partialfractions`, `trigexpand`);
  `statistics` (`correlation`, `normalpdf`, `normalcdf`, `binomialpdf`);
  `numerical` (`trapezoid`, `simpson`).
- **Respuestas**: todas las operaciones `Worked` calculan con GiAC o en la capa
  JS y se comprueban con números antes de mostrarse; las que ya existían en el
  core (`implicitdiff` clásico, `grad`, `jacobian`, `taylor`, `dsolve`, …)
  siguen siendo del core.
- **Catálogo y paleta**: cada operación tiene `Catalog.functions` con ejemplo y
  respuesta comprobada, tarjeta de fórmula (`Worked.formulaCard`) y, por tema,
  botones en la paleta.
- **Show steps**: cadenas propias para `dirderiv`, `tangentplane` y una parte
  básica del resto (`implicitdiff` con punto, `linearize`, `chainrule`,
  `changevars`, `secondderivtest`, `tripleproduct`, `distance`, `midpoint`,
  `slope`, `completesquare`, `unit`, `proj`, `angle`, `rref`, `rank`, `trace`,
  `nullspace`, `eigenvalues`, `characteristicpoly`).  Las demás operaciones
  muestran respuesta y tarjeta de fórmula, pero todavía no cadena en Show
  steps.
- **Pruebas**: `tests/tests/MathPaperTest.js` cubre respuestas, errores,
  catálogo, paleta y las cadenas básicas; `tests/parity.sh` sigue en 437 casos
  iguales; `tests/ui.sh` cubre la ventana.

## Plan a largo plazo

1. **Completar Show steps** de las operaciones `Worked` que faltan
   (`multiintegrate`, `averagevalue`, `centerofmass`, `surfacearea`,
   `errorprop`, `lagrange`, `relatedrates`, rectas/planos, `eigenvectors`,
   `gramschmidt`, `columnspace`, `rowspace`, estadística y numéricos).
2. **ODEs**: métodos de `Student[ODEs]` sobre `dsolve`/`OdeSolve`
   (separables, primer orden lineal, segundo orden, coeficientes
   indeterminados, variación de parámetros, Laplace, series), con
   comprobación numérica de la solución.
3. **Linear algebra**: `LU` y `QR` cuando se decida cómo representar el par de
   matrices; sistemas lineales con pasos; diagonalización; más factorizaciones.
4. **Calculus1**: API de sesión para un paso a la vez (`Hint`, `Rule`, `Undo`),
   separada de las cadenas completas; visualización como datos para la UI, no
   en el motor.
5. **Statistics**: estadística descriptiva (con decisión explícita sobre
   muestra/población), distribuciones (CDF/PDF/cuantiles), pruebas de hipótesis
   y tablas.
6. **Numerical analysis**: búsqueda de raíces (bisección, Newton, secante),
   interpolación, métodos de EDO (Euler, Runge-Kutta), tablas de iteraciones.
7. **Core giac-flow**: mantenerlo puro (sin operaciones de alumno); mejorar
   cadenas nativas que falten (`gcd`, `lcm`, `mod`, etc.) y el corpus.
8. **Internacionalización**: traducir al español las descripciones nuevas de
   `Catalog` y `Worked` (`po/es.po`).
