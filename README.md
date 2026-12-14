# Star Puzzle

A simplified Japanese star puzzle derived from https://github.com/conao3/lean-pekopuzzle (Apache-2.0).

Changes: replaced the character theme with stars; fixed difficulty to hard; rebuilt the interface; immediate cross feedback; removed lives, scoring, sharing, reverse explanations, theme settings, language switching, and clear animations. The original Lean-generated deduction engine remains unchanged. Existing engine modules retain unused internal capabilities for compatibility, but the interface does not expose them.

## Local development

    npm ci
    npm run dev

## Build

    npm run build

## Puzzle generation

The generator samples alternative placements and prefers boundary edits that rule out more of them while keeping every region connected. Every displayed puzzle passes the original Lean solver at its highest level and needs its Lv5 deduction while seven or more stars are still unknown. This applies to the generated and reserve puzzles. A background worker generates the next puzzle while a reserve board is available for immediate play.

Run the reproducible generation audit with Node 22.18+ or Node 24:

    npm run audit:generation -- 100 52291

The audit independently enumerates all 47,622 non-touching row and column placements, checks unique candidates against that enumeration, and tries an experimental two-region deduction on boards that stall. The experimental rule runs only in the audit.

## GitHub Pages

Push this directory as the root of a GitHub repository. In Settings > Pages, choose GitHub Actions as the build source. The included workflow builds and deploys the site. Relative asset URLs support project pages.

Keep LICENSE and this attribution when redistributing. No original character artwork is included.

Validation: TypeScript and Vite build. Native Lean differential verification requires the upstream Lean/Nix toolchain and is not included in this environment.
