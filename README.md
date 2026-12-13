# Star Puzzle

A simplified Japanese star puzzle derived from https://github.com/conao3/lean-pekopuzzle (Apache-2.0).

Changes: replaced the character theme with stars; fixed difficulty to hard; rebuilt the interface; immediate cross feedback; removed lives, scoring, sharing, reverse explanations, theme settings, language switching, and clear animations. The original Lean-generated deduction engine remains unchanged. Existing engine modules retain unused internal capabilities for compatibility, but the interface does not expose them.

## Local development

    npm ci
    npm run dev

## Build

    npm run build

## GitHub Pages

Push this directory as the root of a GitHub repository. In Settings > Pages, choose GitHub Actions as the build source. The included workflow builds and deploys the site. Relative asset URLs support project pages.

Keep LICENSE and this attribution when redistributing. No original character artwork is included.

Validation: TypeScript and Vite build. Native Lean differential verification requires the upstream Lean/Nix toolchain and is not included in this environment.
