# Star Puzzle

A simplified Japanese star puzzle derived from https://github.com/conao3/lean-pekopuzzle (Apache-2.0).

The Japanese game uses a neutral star theme, immediate cross feedback, and a fixed top difficulty. The deduction engine at `src/_lean/Pekopuzzle/Api.ts` is generated upstream from [lean-pekopuzzle at 8beb411](https://github.com/conao3/lean-pekopuzzle/tree/8beb411). Hints reuse results while the board is unchanged, and the upstream engine ranks same-level elimination hints by the number of newly excluded cells. Optional auto-star assistance places one star at a time using only basic rules. Touching the board interrupts the chain, and Undo reverts the triggering move and its automatic placements together.

## Local development

    npm ci
    npm run dev

## Build

    npm run build

## Solve a custom board

Open `solver.html` and enter one line per row, using the same label for cells in the same region. A square board of side length N must have exactly N region labels. The solver reports no solution, a unique solution, or two example solutions when there is more than one.

The complete search chooses one column per row. It rejects only choices forbidden by the column, region, adjacency or supplied mark constraints. Every valid placement therefore has a branch. The solver must exhaust the search to establish uniqueness, and can stop immediately on finding a second solution. Larger boards may take longer to check and the page allows the user to cancel.

`StarExact.lean` defines the executable search and proves `solveFlat_of_unique` for arbitrary board sizes and allowed-cell masks. The stronger `solve_singleton_iff` also proves that returning exactly one placement implies it is the unique valid answer. `Valid` requires one permitted cell per row and pairwise compatibility. On a normalized board, distinct columns and regions among N stars imply exactly one star in each column and region.

The browser's complete solver, puzzle acceptance check, and fallback hint call `solveFlat` generated from that source. The TypeScript input adapter and leanfran compiler/runtime are outside the Lean proof.

Verify and regenerate the browser implementation with Lean 4.35.0 and leanfran 0.17.0:

```sh
lake build
leanfran --lang typescript module generate --module-name StarExact --roots StarExact.solveFlat --search-path .lake/build/lib/lean --output-file src/_lean/StarExact.ts --output text
npm run audit:exact
```

If leanfran cannot locate the Lean toolchain, set `LEAN_SYSROOT` to your Lean installation directory (`lean --print-prefix`).

## Puzzle generation

The generator uses a lightweight search to sample alternative placements and prefers boundary edits that rule out more of them while keeping every region connected. To accept a puzzle, the Lean-generated exhaustive solver must find exactly one solution and agree with the deduction solver. The deduction solver checks the required difficulty and provides the proof trace.

Every displayed puzzle needs its first Lv5 deduction while seven or more stars are still unknown. It must then need another Lv5 deduction with different premises or constraints after at least 41 cells are settled and at least one more star has been placed. Several exclusions from the same argument count as one deduction. Both generated and reserve puzzles pass these checks. The background worker tries both boundary variants and fresh layouts. It skips recently screened duplicates and uses Lean to screen for three immediately forced opening stars before applying the Hall screen and final verification. The game remembers the last 256 displayed layouts in browser storage. A new board must differ from each of the last eight by at least ten edges where neighboring cells change from being in the same region to being in different regions or vice versa. The game selects an eligible reserve while the worker prepares another puzzle, or waits for generation when no reserve qualifies.

Run the reproducible generation audit with Node 22.18+ or Node 24:

    npm run audit:generation -- 100 52291

The solver can resume a stalled Lv5 trace by enumerating the compatible ways to put one star in each of two regions. If every pair rules out a cell, the solver marks that cell and resumes ordinary deductions. The same rule is available in the game's hints, with the actual pairs shown on request. When the game cannot find a deduction, complete search can supply a single forced placement.

The audit independently enumerates all 47,622 non-touching row and column placements and checks the new solver and hint steps against that enumeration. The two-region rule is implemented and checked in TypeScript. The Lean formal verification still covers the original deductions and the solver used to accept generated puzzles.

## GitHub Pages

Push this directory as the root of a GitHub repository. In Settings > Pages, choose GitHub Actions as the build source. The included workflow builds and deploys the site. Relative asset URLs support project pages.

Keep LICENSE and this attribution when redistributing. No original character artwork is included.

Validation: TypeScript and Vite build. Native Lean differential verification requires the upstream Lean/Nix toolchain and is not included in this environment.
