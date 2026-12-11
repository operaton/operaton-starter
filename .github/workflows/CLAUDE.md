# .github/workflows/

GitHub Actions workflows: CI, the affected-template matrix, releases, labels, Dependabot
auto-merge and the workflow security check. Every change here is scanned by `zizmor-check.yml`.

## Conventions

- Every `uses:` is pinned to a full 40-character commit SHA followed by a `# v<version>` comment
  (29 of 30 `uses:` lines; the jreleaser action's comment at `release.yml:203` lacks the `v`). Dependabot
  bumps the SHA and the comment together.
  Verify: `grep -nE 'uses:' .github/workflows/*.yml | grep -vE '@[0-9a-f]{40} # v'` prints only `release.yml:203`.
- Every `actions/checkout` step sets `persist-credentials: false`, unless the step carries a
  `# zizmor: ignore[artipacked] <reason>` comment because it must push (11 of 13 checkout steps;
  the other two carry `zizmor: ignore[artipacked]`: `release.yml:152` and `:234`, which push the release and version-bump commits).
- Every workflow declares `permissions:`, least privilege, at the top or per job (8 of 8).
- A `# zizmor: ignore[<rule>]` comment always states why on the same line (8 of 8). Never add a
  bare ignore to silence the check.

## Local footguns

- `release.yml` is coupled to `jreleaser.yml`, `.env.template` and `.github/scripts/act/release.sh`:
  secret names and output references must match across all four. A rename in one silently breaks a
  release (one fix commit was exactly this).
- Patch releases from an older `release/<major>.<minor>.x` branch must not move the GitHub "latest"
  marker or the Docker `latest` / `v<major>` tags (`release.yml`, one fix commit). Keep that guard
  when touching the release job.
- `auto-merge.yml` reads only the latest check run per name. Counting superseded or cancelled runs
  blocks Dependabot merges (one fix commit).

## Enforced by

- `zizmor-check.yml` (zizmor, persona `regular`) on every push and PR that touches workflows,
  composite actions or `dependabot.yml`.

## Verification

- `zizmor .github/workflows` (installed locally; read-only).
- Release changes: `.github/scripts/act/release.sh` runs `release.yml` locally with `act`. It needs
  the secrets it lists. Ask before running it.

## Cross-references

- `docs/release.md`, `jreleaser.yml`, `.github/scripts/`, root `CLAUDE.md` (CI/CD).
