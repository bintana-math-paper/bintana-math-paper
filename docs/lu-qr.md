# LU and QR: representation research

Status: **decided and implemented**.  The paper uses nested vectors for both
factors and supports multiple assignment to bind them.

## What other tools do

| Tool | LU | QR |
|---|---|---|
| PTC Mathcad | `LU(M)` returns a **vector of three nested matrices** `P, L, U` with `P·M = L·U`; the example indexes `m1[0]`, `m1[1]`, `m1[2]` | `qr(A)` returns **one matrix** whose first `n` columns are the square orthonormal `Q` and whose remaining columns are the upper triangular `R` (a block matrix `[Q | R]`) |
| Maple `LinearAlgebra` | `LUDecomposition(A)` returns an **expression sequence** `P, L, U` by default (`output=['P','L','U']`, `A = P·L·U`); assigned with `p,l,u := LUDecomposition(A)`.  Options include `output=['P','L','U1','R']`, `output=U`, `output=R`, and `output=NAG` (a pivot vector plus a compact matrix with `U` above and `L` multipliers below the diagonal) | `QRDecomposition(A)` returns an **expression sequence** `Q, R` by default; `Q,R := QRDecomposition(A)`.  Options include `output=['Q','R','rank']` and `output=NAG` (reflector data) |
| SMath Studio | No native `LU` found in the standard function documentation; Cholesky is built in and LU/QR come from user sheets or linear-algebra plugins | No native `QR` found in the standard function documentation; linear-algebra plugins provide QR/LQ/SVD |
| Bintana Math Papper today | not implemented | not implemented |

Sources: PTC Mathcad help (`LU Factorization`, `Example: LU Matrix
Factorization`, Mathcad Users Guide for `qr`); Maple online help
(`LinearAlgebra[LUDecomposition]`, `LinearAlgebra[QRDecomposition]`); SMath
forum and built-in function documentation.

## What Math Papper can represent today

- The AST already supports **nested matrices**: a matrix cell is any
  expression, including another matrix.  `MathAst.parse` and
  `MathAst.source` round-trip `[[1, 0; 2, 1], [2, 1; 0, 1]]`, and
  `MathLayout.matrixBox` draws nested matrices; PDF uses the same layout.
- Matrix multiplication (`*`) and `transpose` work on matrices.
- A math region has **one result** (`result` text and one `resultTree`).
- A definition is a single `name := expression`; there is no multiple
  assignment such as `p, l, u := lu(M)`.
- There is no user-facing matrix indexing (`m[0]`, `m[i, j]`) nor
  `element`/`submatrix` in the Catalog.  `v_0` is a display subscript, not an
  index into a value.

## Consequences

Mathcad already uses a nested vector of matrices for `LU`, so that idea is
not foreign.  The real gap in Math Papper is not drawing the result, but
**using the parts afterwards**:

1. A nested `[P, L, U]` or `[Q | R]` can be shown, but a later formula cannot
   extract `L`, `U`, `Q` or `R` without indexing or extraction operations.
2. Maple's multiple assignment is natural in a worksheet, but adding
   expression sequences and multiple assignment is a deeper change to the
   parser, definitions and result model.

## Decided representation

- `lu(M)` returns the nested vector `[P, L, U]`, with `P·M = L·U`.  `P` is
  the pivoting matrix (identity when no row exchange is needed), `L` is unit
  lower triangular and `U` is upper triangular.  It uses partial pivoting and
  supports rectangular matrices with `m` rows and `n` columns.
- `qr(M)` returns the nested vector `[Q, R]` with `A = Q R`.  It is a thin QR
  factorization for `m >= n` with independent columns: `Q` is `m x n` with
  orthonormal columns, `R` is `n x n` upper triangular.  Dependent columns
  are refused with a clear error.
- Both results are nested matrices, which the AST, layout and PDF already
  render; Show steps displays the factors separately and names the relation.
- Math Papper supports **multiple assignment** for these results:
  `P, L, U := lu(A)` and `Q, R := qr(B)` define each matrix as a normal paper
  name, usable in later formulas (`P * A`, `L * U`, `Q * R`,
  `transpose(Q) * Q`).  The right side must evaluate to a row of matrices
  with the same number of parts as names on the left.

Packing LU into one matrix or returning only `Q` was rejected because it
loses a factor or departs from the tools above.
