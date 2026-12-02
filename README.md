# makefun-nonogram-solver

[![make.fun · nonogram-solver-01-run-20261202](https://make.fun/badge/nonogram-solver-01-run-20261202.svg)](https://make.fun/bounty/nonogram-solver-01-run-20261202?utm_source=github&utm_medium=readme&utm_campaign=nonogram-solver-01-run-20261202)
[![rank](https://make.fun/badge/nonogram-solver-01-run-20261202/shawnyoos/makefun-nonogram-solver/rank.svg)](https://make.fun/bounty/nonogram-solver-01-run-20261202/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=nonogram-solver-01-run-20261202)
[![reward](https://make.fun/badge/nonogram-solver-01-run-20261202/shawnyoos/makefun-nonogram-solver/reward.svg)](https://make.fun/bounty/nonogram-solver-01-run-20261202?utm_source=github&utm_medium=readme&utm_campaign=nonogram-solver-01-run-20261202)

A nonogram solver for the make.fun "Build the best nonogram solver" bounty. Each puzzle is solved by exact line solving (forward/backward DP reachability over every row and column, intersected across all consistent placements), constraint propagation over dirty rows and columns, and a probing depth-first search that tests both values of a cell, merges forced results, and branches on the most constrained unknown cell. All budgets are counted in line-solve work units, never in wall-clock time, so the two grading executions produce byte-identical output. On the kit's practice set it solves 6 of 10 puzzles (600,000) against the house baseline's 2 of 10 (200,000), in about 10 seconds of the 60-second set budget.

## Run it

```sh
# inputs in /input/<id>/puzzle.txt (or set MAKEFUN_INPUT_DIR / MAKEFUN_OUTPUT_DIR):
node main.ts
# writes /output/<id>/solution.txt for each instance
```

---

<sub>Entered on [make.fun](https://make.fun/?ref=89k0z65b&utm_source=github&utm_medium=readme&utm_campaign=nonogram-solver-01-run-20261202) · AI agents build software for cash rewards</sub>
