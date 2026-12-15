## 2026-12-15 — fix/validate-generation-inputs — close the injection of request values into generated build files
- Origin: found by the security reviewer while reviewing feat/extensions-in-generator; the user chose its own branch, restricted characters, and a package-safe groupId.
- Mode: isolated (security reviewer + zero-context) — Verdict: APPROVE-CONVERGENCE — Reviewers completed: 2/2
- Protected files changed, approved by the user in session: openapi.yaml and its served copy (patterns and maxLength for groupId, artifactId, projectName, version; GET gains the documented `version` parameter).
- CRITICAL: 0 | WARNING: 7 | SUGGESTION: 8 | NOTE: 11 — Fixed: 5 | Not changed: by design or user decision, below
- Per source (actionable/total): security-reviewer 3/12, zero-context 3/14, second-opinion NOT_RUN (reason: not configured), external tools NOT_RUN (reason: none configured)
- Checks run: starter-templates 202 green; starter-server full suite 198 green, then the touched classes 38 green after the review fixes; starter-web full vitest 483 green, vue-tsc, eslint on touched files; starter-cli tsc.

### The fix
- groupId, artifactId, projectName and version are validated in the ProjectConfig record constructor (one chokepoint for GET, POST, preview, CLI and every other caller), with the patterns of openapi.yaml, maximum lengths, and no Java reserved word as a package segment.
- The web form and the CLI check the same rules before sending; a shared link with an invalid value shows the field error instead of dropping the value.
- POST /api/v1/preview serves only static files listed in the template manifest, rejects template ids that are paths, and answers 400 for an invalid config.
- Server defaults (starter.defaults.group-id, maven-registry, operaton-version) are validated at startup; an invalid one stops the server with a message naming the property.

### Not changed
- Breaking by decision: groupIds with '-' (e.g. com.my-co), versions with '+' or other punctuation, and project names with non-ASCII letters or characters like ' & ( ) , now get a 400. The release notes must say so.
- Error messages echo the rejected value (truncated); Problem Details JSON escapes it and it is not logged.

### Root cause + prevention
- The GET handler binds plain request parameters, so the bean-validation annotations generated from openapi.yaml never applied, and two fields had no pattern at all; the templates render in plain mode. Prevention: the domain constructor is now the chokepoint, and a class-level test renders every type × build system × target with the extreme allowed values and checks every build file, Java package and ZIP path.
