## 2026-12-16 — fix/template-build-bugs — generated projects build out of the box on every combination

- Mode: isolated (two hybrid domain reviewers + zero-context; the Agent tool takes no name, so no peer roster) — Verdict: APPROVE-CONVERGENCE — Reviewers completed: 3/3
- Requirement source: synthetic (the user's request to fix five known template bugs, plus two product decisions taken in session: no Docker files for process archives; Gradle compiles with `--release` instead of a toolchain). Fidelity checked by the lead: all five bugs addressed.
- CRITICAL: 0 | WARNING: 6 | SUGGESTION: 9 | NOTE: 6 — Fixed: 5 | Deferred: 0 | Dismissed with evidence: rest
- Per reviewer: generation-engine-expert (+security): 3 RC, 5 SUGGEST, 5 NOTE; test-engineer (+frontend, api): 1 RC, 4 SUGGEST, 3 NOTE, 2 test classes written; zero-context: 11 RC, 9 SUGGEST, 4 NOTE
- Per source (actionable/total): fidelity (lead) 0/0; second-opinion-intent NOT_RUN (not configured); external tools NOT_RUN (none configured); generation-engine-expert 4/13; test-engineer 2/8; zero-context 2/24; second-opinion-gate NOT_RUN (not configured)

### Fixed in the review pass
1. Windows wrappers (`mvnw.cmd`, `gradlew.bat`) reached generated projects with LF endings whenever the checkout had LF (they are stored LF). Fixed at the runtime chokepoint: `GenerationEngine.addClasspathResource` writes `.cmd`/`.bat` entries with CRLF; `GeneratedProjectBuildabilityTest` asserts CRLF for every combination (a `.gitattributes` rule was tried and dropped: existing clones keep their LF copies).
2. Generated `ci.yml` ran the runner's `mvn` and a possibly non-executable `./gradlew`: now `chmod +x` and the project's own wrapper for both.
3. Dockerfile jar selection was last-match-wins: now excludes `-plain`, `-sources`, `-javadoc` jars and fails unless exactly one jar remains.
4. DMN `application.properties` hard-coded `server.port=8080` while Dockerfile/compose use `serverPort`: now `${config.serverPort()}` like the process application.
5. Test gaps closed by test-engineer: `ProjectConfigDockerNormalizationTest` (builder, direct record construction, `withGeneratorDefaults`), `ArchiveDockerFilesApiTest` (GET/POST generate with `dockerCompose=true` for an archive).

### Dismissed with evidence
- DMN pom failsafe "never runs" (zero-context #9): the DMN pom inherits `spring-boot-starter-parent`, whose failsafe pluginManagement binds `integration-test`/`verify`; the matrix build ran `DecisionIT` (it first failed on the missing history TTL, then passed).
- Gradle 9 compatibility unproven (zero-context #6, #7): every Gradle combination built and tested green on Gradle 9.9.4 under JDK 25 and JDK 17.
- Dockerfile/curl/jar concerns (zero-context #1, #2; engine NOTE): three images built from fresh unzips without exec bits; a process-application container returned `/actuator/health` UP; `curl` is present in `eclipse-temurin:21-jre`.
- Silent `dockerCompose=false` for archives (zero-context #4, #5): the user's decision in session ("No Docker for archives"); the UI hides the switch.
- Failsafe version as a constant (engine RC 3): the templates carry plugin versions as literals (e.g. maven-war-plugin 3.5.1, junit 6.1.3); kept consistent with that convention.

### Not covered by a test
- The missing-resource `IllegalStateException` in `addClasspathResource` (test-engineer RC 1): every bundled resource exists, and the method is private; verified by reading.

### Top patterns
- Instance-only checks over a combination matrix (wrapper presence was asserted for PROCESS_APPLICATION only, which let DMN Maven ship without `mvnw`); replaced by class-level tests over every type × build system × target.
- Integration tests shipped but never executed by the Maven build (surefire skips `*IT`), which hid the missing history TTL.

### Root cause + prevention
- The CI `test-matrix` job builds no generated project, so none of these failures could surface in CI; the generate-and-build run was done by hand for this change (all 12 combinations on JDK 25 and JDK 17, plus Docker images).
