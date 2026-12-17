# LU and QR: representation research

Status: **open design decision**.  `lu` and `qr` are not implemented until a
representation is chosen that fits the paper from the start.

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

## Proposed path (not decided)

1. Decide whether Math Papper wants **indexing/extraction** (`m[0]` or
   `element`/`submatrix`) or **multiple assignment**.  This is a general
   feature, useful beyond `LU`/`QR`.
2. Once parts can be extracted, follow Mathcad's model:
   - `lu(M)` returns the nested vector `[P, L, U]`, with `P·M = L·U`;
   - `qr(M)` returns the block matrix `[Q | R]` (or a nested `[Q, R]` if
     uniformity with `lu` is preferred).
3. Show steps displays `P`, `L`, `U` or `Q`, `R` separately and names the
   factorization; formula cards state the relation.

Packing LU into one matrix or returning only `Q` would avoid the extraction
question, but would lose a factor or depart from the tools above; keep that
only as a fallback, not as the first choice.
