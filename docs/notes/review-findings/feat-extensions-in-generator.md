## 2026-12-15 — feat/extensions-in-generator — marketplace extensions reach the generated project; Extensions section; marketplace UI tweaks
- Mode: isolated (3 domain reviewers + zero-context; peer messaging not used, cross-domain reconciliation done by the lead) — Verdict: APPROVE-CONVERGENCE — Reviewers completed: 4/4
- Requirement fidelity: Fully addressed (source: the user's chat request + the implementation plan; no GitHub issue)
- Protected files changed, approved by the user in session: openapi.yaml, starter-server/src/main/resources/static/openapi.yaml, starter-web/src/generated/types.ts, starter-cli/src/generated/types.ts
- CRITICAL: 2 | WARNING: 14 | SUGGESTION: 15 | NOTE: 14 — Fixed: 16 | Moved to a separate branch by user decision: 2 | Not changed (by design or user decision): 4
- Per reviewer (BLOCK/REQUEST_CHANGES): security+engine 2/3, test+api 0/3, frontend 0/5, zero-context 0/6
- Per source (actionable/total): fidelity 3/3, lead audits 2/3, frontend-builder 7/15, test-engineer+api-engineer 2/3, security-reviewer+generation-engine-expert 7/15, zero-context 6/17, second-opinion-intent NOT_RUN (reason: not configured), external tools NOT_RUN (reason: none configured), second-opinion-gate NOT_RUN (reason: not configured)
- Quality gate commands: not configured (QUALITY_GATE_CMDS empty); ran instead: starter-templates tests (121 green), starter-server ApiControllerTest/PreviewDependenciesTest/OpenApiContractTest (33 green), starter-web vitest on all touched areas (420 green), vue-tsc type-check, eslint on touched files (with jiti 2 installed locally; CI's lint step is disabled by `|| true`), starter-cli tsc

### Fixed
- POST /api/v1/preview answered 500 for an invalid dependency (mapping ran inside a catch-all); now 400 Problem Details, and 400 for a missing config.
- The 30-dependency limit counted after de-duplication on GET but before on POST; now counted on the raw list everywhere.
- "+" accepted in dependency versions (Gradle dynamic versions); removed from the pattern in openapi.yaml, the served copy, MavenDependency, the CLI and the web UI (user decision).
- An API caller could add a coordinate the template already declares (engine, h2, BOMs, …); now 400, with a class-level test that ties the reserved sets to every rendered build file (user decision).
- Process-archive Gradle builds for Tomcat used compileOnly for the engine, so a transitive engine from an extension landed in the WAR; now providedCompile.
- Web: removed extensions came back when the catalog loaded late; focus fell to <body> after Remove; the extension search threw on a manifest without shortDescription; a label mentioning "Spring Boot" was taken as a starter; unsent extensions were not named in the copied CLI command; ExtensionsSection had no spec (15 tests added).
- CLI flag renamed --dependency → --dependencies to match the API field.
- GenerateController Javadoc falsely claimed it implements DefaultApi.

### Moved to its own branch (user decision)
- GET /api/v1/generate never validates groupId/artifactId/version (the controller does not implement the generated DefaultApi); projectName and version render unescaped into pom.xml and the Gradle files on GET and POST, so a crafted link can produce a project that runs foreign code on its first build. Pre-existing on main. Fix: restrict the characters in openapi.yaml and enforce them in the ProjectConfig builder.
- POST /api/v1/preview reads any classpath resource for a templateId not ending in .jte. Pre-existing.

### Not changed
- A shared link carrying `extensions` replaces the visitor's tray: the approved plan's behaviour.
- The DMN_PROJECT fix in the CLI is an out-of-scope fix folded in; the PR body must say so.
- useProjectForm.ts reflow of the groupId/version validation lines is prettier output.
- No starter-cli test harness exists; the CLI flag is covered by tsc and the web CLI-command tests only.

### Top patterns
- Validation that lives in bean-validation annotations is skipped wherever a handler binds plain parameters or catches everything; the fix is one validating chokepoint in the domain builder.
- Token-presence tests on rendered build files do not prove the generated project builds: none of the 12 combinations builds on main today (7 pre-existing template bugs, tracked as a separate task), so the domain invariant is unverified for this change beyond dependency resolution.

### Second pass (security + engine reviewer, on the fixed tree)
- All 7 fix groups verified fixed; 0 BLOCK, 0 REQUEST_CHANGES.
- Fixed after it: dependency rules moved from the builder into the ProjectConfig record constructor (one chokepoint; test for direct construction); stale `2.0+x` fixture in cli.spec.ts; GenerateController Javadoc no longer implies GET is fully validated.
- Open, not changed: a newer operaton-engine pulled in transitively by an extension may still land in a Gradle WAR (providedCompile covers the same version); unverified, needs a generated PROCESS_ARCHIVE × GRADLE × TOMCAT build, which the pre-existing template bugs block today. The web UI does not pre-check reserved coordinates; catalog extensions never use them, and the server answers 400.
- Seen in passing (pre-existing, belongs to the template-bugs task): process-application uses operaton-bpm-spring-boot-starter-webapp in Maven but operaton-bpm-spring-boot-starter in Gradle; process-archive Gradle builds lack junit-jupiter.
