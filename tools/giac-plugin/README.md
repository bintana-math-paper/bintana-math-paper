# Stage 2 — the `giac` plugin

The native half of the step-by-step work: FlowCE's step engine
(`src/steps.cc`) and the pinned Giac (`tommyb3ll/ti-ce-giac`) compiled as one
Bintana plugin.  It answers the **structured** steps the stage 1 corpus was
parsed from, so nothing parses the `-S` text.

It lives here as a prototype until the library is a repository of its own
(`bintana-giac`); it is not part of the application and `tests/run.sh` does not
run it.

## What it installs

`giac.so` installs `GiacNative`; `Giac.js` wraps it:

```js
Giac.Available              // the plugin was built and loaded
Giac.Version                // "flowce-steps"
Giac.Steps("integrate(x*sin(x),x)")
// { ok: true, answer: "sin(x)-x*cos(x)",
//   steps: [{ title: "Integration by parts", formula: "",
//             math: "integrate(x*sin(x),x)=(-x*cos(x)+integrate(cos(x),x))",
//             depth: 0 }, ...],
//   method: "", methods: 0 }
Giac.Eval("2+2")            // "4"
Giac.Analyze("x^3-3*x")     // { ok, lines: [{kind, text, math, sep}] }
```

`ok: false` with no steps is the engine refusing to explain the answer; the
answer is still there.  `math` is GiAC syntax; `lib/mathpaper/StepSource.js`
turns it into the paper's source.  `depth` nests a part worked out inside a
step.

## Build

The build needs:

- a **FlowCE** checkout with `src/giac` at the pinned commit, and
- the tree its host build prepares (pinned Giac, uSTL, `host.patch`):

```sh
cd /path/to/FlowCE
SAN= bash tools/hostgiac/build.sh worktree     # ~/hostgiac/tree-worktree
```

- `bta_plugin.h` from the runtime (`pkg-config --cflags bintana`, or the
  runtime's `runtime/include`).

```sh
FLOWCE=/path/to/FlowCE \
T=/path/to/hostgiac/tree-worktree \
BINTANA_INC=/path/to/bintana/runtime/include \
./build.sh
```

The build compiles the pinned Giac, uSTL, tommath, `steps.cc`, `answer.cc`,
`kdisplay.cc` (the step engine uses its `has_radical`/`ispnt`) and the UI C
files as `-fPIC`, then links `build/lib/giac/giac.so` (about 40 MB with `-g`)
with `Giac.js` and `project.btp` beside it.

The application's library directory is `lib/giac` (its `Giac.js` and
`project.btp` are the same two files).  Build the plugin there to give the
application its steps:

```sh
FLOWCE=... T=... BINTANA_INC=... \
    ./build.sh PLUGIN=$PWD/../../lib/giac/giac.so
```

## Test

```sh
BINTANA=/path/to/bintana ./test/run.sh
```

The project links `test/lib/giac` to the built directory and runs eight
checks: an integral's steps, a factorisation, a refusal (a non-elementary
integral), an implicit derivative, an analysis, two calls in a row, decimal
sources (a decimal on its own and one in a substitution) and an evaluation.

## What it is not

- **Worker-safe, with a lock.** Giac's context is one object and `steps.cc`
  writes globals; every call takes a `pthread_mutex_t`, and the plugin
  declares `BTA_PLUGIN_WORKER_SAFE` so a `Task` can call it too.  The
  `pthread` lock is the Linux prototype's; Windows needs one of its own.
- **Decimals, written as exact fractions.** The host build segfaults on a
  decimal literal in its input (`Giac.Eval("2.5+2.5")` killed the process);
  the corpus is integers and fractions, so nothing had shown it.  Every entry
  point now rewrites each decimal as the fraction it names before GiAC parses
  it (`0.5` is `(1/2)`, `1e-3` is `(1/1000)`), so the arithmetic is exact
  where it used to be decimal.  The paper's step verification relies on it.
- **No units.** The host build trades them away; the paper normalizes units
  around the engine.
- **GPL-3.0-or-later**, because it links FlowCE's `steps.cc` and Giac.  The
  application is GPL-2.0-or-later, so the combined work is GPL-3 when this
  plugin is distributed.
- **GiAC's argument orders.**  The plugin passes an expression to the engine
  as GiAC writes it: the paper's `integrate(f, a, b, x)`, `limit(f, a, x)`
  and `sum(f, a, b, n)` are `integrate(f, x, a, b)`, `limit(f, x, a)` and
  `sum(f, x, a, b)` here, and `diff(f, x, n, a)` at a point is
  `subst(diff(f, x, n), x, a)`.  The application's adapter,
  `lib/mathpaper/StepSource.js` (`engine`, and `paper` for the lines that come
  back), does the rewriting; a caller outside it must write GiAC's order.
- **`arctan`/`arctg`** must become `atan` (and `arcsin`/`arccos` their `a`
  forms); the engine reads `arctan` as `a*r*c*tan` and answers a confident
  wrong derivative.  The adapter renames them; π and ∞ are `pi` and
  `infinity`.
- **`implicitdiff` order**: the engine takes `(eq, independent, dependent)`,
  the reverse of Giac's own `(eq, dependent, independent)`; called Giac's way
  it answers the reciprocal, labelled `dx/dy`.  The adapter swaps.
