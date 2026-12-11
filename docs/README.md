# Documentation

The documentation is deliberately small and kept beside the code it explains.

- [README](../README.md) — what the application is, how to run it, the source
  syntax and the user-visible limits.
- [Architecture](architecture.md) — modules, the `.mpaper` format, evaluation
  order, the 2D layout/editor pipeline, plots and PDF.
- [File format](format.md) — the `.mpaper` JSON field by field, flow layout,
  math source, styles and a headless way to check a hand-written paper.
- [Plan](plan.md) — milestones, the next increments, testing strategy and
  risks.
- [Opportunities](opportunities.md) — usability, features, correctness and
  process opportunities, with evidence and status.
- [Step corpus](../../bintana-giac-flow/corpus/README.md) — the step engine's
  corpus, oracle runner and its line and chain checkers.
- [giac-flow for Bintana](../../bintana-giac-flow/README.md) — the optional library and
  native half: build, API and limits.
- [AGENTS](../AGENTS.md) — repository rules and the commands a coding agent
  should run before changing it.

The tests are the executable contract: `tests/tests/MathPaperTest.js` for the
library and `tests/run.sh` for the application check plus that suite.
