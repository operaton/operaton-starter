# HumanMaxxing follow-ups

These are proposals from the agent onboarding, not filed issues. Do them in order; delete an item when it is done.

## Live check of the hooks

**Change:** in the first Claude Code session started in this checkout after the merge, run `/hooks` (it lists 4 handlers) and make one edit of a protected file (it prints a warn-only message).
**Evidence:** hooks verified offline only (`bash .claude/hooks/hooks-check.sh` → PASS).
**Needs first:** the merge, and `.claude/` copied into this checkout.

## Switch on the web type check and unit tests

**Change:** fill `TYPECHECK_CMD=cd starter-web && npm run type-check` and `TEST_CMD=cd starter-web && npm run test:unit` in `checkpoint` and `ship` (and their `allowed-tools`).
**Evidence:** tried once: type check 0 errors; unit tests 16 files, 113 passed.
**Needs first:** nothing.

## Switch on the Java build and tests

**Change:** fill `TEST_CMD`/`BUILD_CMD` with `./mvnw -q verify` (or a scoped `-pl` form per change) in `checkpoint` and `ship`.
**Evidence:** tried once: passed (exit 0). Whole build, slow; CI runs it too.
**Needs first:** decide whether a whole-build gate per commit is worth the time.

## Correct the module-architecture class names in CLAUDE.md

**Change:** replace `MetadataProvider`, `GenerationService`, `MetadataService`, `RestGenerationClient` with the classes the code has (e.g. `MetadataController`).
**Evidence:** `git grep -w` finds none of them outside docs; carried over from the old `CLAUDE.md`.
**Needs first:** nothing.

## Confirm or drop `npm run test:a11y` and the `useShareableLink.test.ts` example

**Change:** remove both from `CLAUDE.md`'s test commands, or add the a11y audit script.
**Evidence:** neither exists in `starter-web` (`starter-web/package.json:6-16`); carried over from the old `CLAUDE.md`.
**Needs first:** a team decision on the a11y audit.

## Make the CI test matrix build each generated project

**Change:** in `ci.yml`'s test-matrix, generate each project type × build system and build it, as `affected-matrix.yml` already does for template changes.
**Evidence:** `ci.yml:47-53` runs the same `mvn verify -pl starter-templates` in every cell; `affected-matrix.yml:8-12` covers only PRs touching `starter-templates/src/main/jte/**`.
**Needs first:** nothing.

## Build DMN projects and deployment targets in CI

**Change:** add `DMN_PROJECT` and both deployment targets to the matrix and to `affected-combinations.sh`; name the gap in `CLAUDE.md` until then.
**Evidence:** `ci.yml:35` lists only process-application and process-archive; `.github/scripts/affected-combinations.sh:14-19` maps only those two. The domain invariant covers all three types and both targets.
**Needs first:** nothing.

## Make contract-check and lint-web real checks

**Change:** implement the OpenAPI client-regeneration diff in contract-check and drop `continue-on-error`; drop `|| true` from the ESLint step; or describe them in `CLAUDE.md` as placeholders.
**Evidence:** `ci.yml:58` `continue-on-error: true` with an echo-only step (`ci.yml:69-76`); `ci.yml:95` `npx eslint . --max-warnings 0 || true`.
**Needs first:** the lint fix below.

## Fix the read-only lint

**Change:** update `jiti` in `starter-web` devDependencies so `npx eslint .` starts; then fill `LINT_CMD` with the check-only form (`npm run lint` uses `--fix` and writes).
**Evidence:** tried once: ESLint 9.39.4 fails to start, "outdated version of the 'jiti' library" loading `eslint.config.ts`.
**Needs first:** nothing.

## Sync the static openapi.yaml copy

**Change:** make `starter-server/src/main/resources/static/openapi.yaml` identical to `openapi.yaml` (or generate it at build time).
**Evidence:** `cmp` reports the files differ at line 71.
**Needs first:** nothing.

## Rate limiter trusts a spoofable header

**Change:** key the per-IP bucket on the proxy-appended `X-Forwarded-For` value or the remote address behind a trusted-proxy config.
**Evidence:** `starter-server/src/main/java/org/operaton/dev/starter/server/config/RateLimitFilter.java:77-79` uses the first `X-Forwarded-For` value, which any client can set.
**Needs first:** the proxy chain of the deployment (start.operaton.org).

## Decide whether the examples refresh endpoint needs authentication

**Change:** keep it public (documented in `CLAUDE.md` Project Rules) or add auth.
**Evidence:** `ExampleRefreshController.java:21` (Architecture A9: unauthenticated in v1; PRD open question Q-1).
**Needs first:** a product decision.

## Secret scan allowlist

**Change:** add a `.gitleaksignore` (or allowlist) for the example curl logins, then use `gitleaks detect --no-banner --redact` as `SECRET_SCAN_CMD` and as the hooks' `COMMIT_CHECK_CMD`.
**Evidence:** tried once: 17 hits, all rule `curl-auth-user` (example logins), e.g. `docs/bmad/implementation-artifacts/10-4-rest-api-documentation-leave-request.md:38`; 13 exist only in history.
**Needs first:** nothing.

## Protect the architecture tests

**Change:** add `starter-templates/src/test/java/org/operaton/dev/starter/templates/NoSpringDependencyTest.java` and the server's `arch` tests to `.claude/protected-files.txt`.
**Evidence:** they enforce the Spring-free and layering rules (`retro.env` `GUARD_GLOBS` already treats them as guards).
**Needs first:** a team decision.

## Scope the whole-project type check in reviewer allowlists

**Change:** confirm, or remove `cd starter-web && npm run type-check` (`vue-tsc --build --force`, writes build info) from `code-reviewer` and `frontend-builder`.
**Evidence:** `.claude/agents/code-reviewer.md:5`, `.claude/agents/frontend-builder.md:5`; `CLAUDE.md` Subagent Dispatch forbids whole-project typechecks for workers.
**Needs first:** nothing.

## Give gh the read:project scope

**Change:** `gh auth refresh -s read:project`, so the worktree skill can read a project board if one is introduced.
**Evidence:** `gh project list` was refused for missing scope.
**Needs first:** a project board to read.

## Wire differential-review as an external review tool

**Change:** add the installed `differential-review` plugin to review-code's `EXTERNAL_REVIEW_TOOLS` as a security-focused diff lens.
**Evidence:** plugin installed (local scope).
**Needs first:** nothing.

## Fill SECOND_OPINION_CMD

**Change:** set `SECOND_OPINION_CMD` in `review-plan` and `review-code` to the installed `second-opinion` plugin's call. This sends plans and diffs to another vendor (Codex or Gemini).
**Evidence:** plugin installed (local scope); not yet checked from a shell.
**Needs first:** consent to sending code to that vendor.

## Switch on the critical-path gate

**Change:** `sed -i.bak 's/^# off: //' .claude/critical-paths.txt && rm .claude/critical-paths.txt.bak` (a protected file), then remove the "Not switched on yet" line under the Test Thoroughness Gate in `CLAUDE.md`. Paths: `openapi.yaml`, `starter-server/src/main/java/org/operaton/dev/starter/server/api/**`.
**Evidence:** the gate is off by design during the install.
**Needs first:** the check slots filled.

## Switch the guards on

**Change:** the protected-file guard asks before a change to a protected file, the commit check refuses a commit while its check fails, and the review nudge holds a stop once when a change has no review. Run `bash <download>/hooks/bin/hooks-install.sh plan --hooks protected-file-guard,commit-check,pending-question-reprint,review-nudge --settings .claude/settings.local.json --mode enforce`, then the same with `apply --approved <hash>`.
**Evidence:** warn-only since the install; no warnings recorded yet.
**Needs first:** the live check, and a commit-check command that passes on `main`.
