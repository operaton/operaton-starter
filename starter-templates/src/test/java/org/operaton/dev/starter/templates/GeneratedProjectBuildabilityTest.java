package org.operaton.dev.starter.templates;

import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;
import org.operaton.dev.starter.templates.engine.GenerationEngine;
import org.operaton.dev.starter.templates.model.BuildSystem;
import org.operaton.dev.starter.templates.model.DeploymentTarget;
import org.operaton.dev.starter.templates.model.ProjectConfig;
import org.operaton.dev.starter.templates.model.ProjectType;
import org.operaton.dev.starter.templates.model.VersionConstants;

import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Stream;
import java.util.zip.ZipInputStream;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Class-level checks, over every project type × build system × deployment target, for the
 * properties a generated project needs to build out of the box: its own build wrapper, a
 * wrapper that runs on current JDKs, history TTL on every deployed model, integration tests
 * that the build actually runs, a compile target that does not require one exact JDK, and a
 * Dockerfile that matches the build system (and none where the project cannot run on its own).
 *
 * <p>These assert the generated files; the generate-and-build run of every combination with
 * the included wrapper is what proves the projects build.
 */
class GeneratedProjectBuildabilityTest {

    private static final GenerationEngine ENGINE = new GenerationEngine(Path.of("src/main/jte"));

    static Stream<Arguments> allCombinations() {
        List<Arguments> args = new ArrayList<>();
        for (var buildSystem : BuildSystem.values()) {
            args.add(Arguments.of(ProjectType.PROCESS_APPLICATION, buildSystem, null));
            args.add(Arguments.of(ProjectType.DMN_PROJECT, buildSystem, null));
            for (var target : DeploymentTarget.values()) {
                args.add(Arguments.of(ProjectType.PROCESS_ARCHIVE, buildSystem, target));
            }
        }
        return args.stream();
    }

    private static Map<String, byte[]> generate(ProjectType type, BuildSystem buildSystem,
                                                DeploymentTarget target) throws Exception {
        var builder = ProjectConfig.builder()
                .groupId("com.example")
                .artifactId("my-project")
                .projectName("My Project")
                .projectType(type)
                .buildSystem(buildSystem)
                .dockerCompose(true)
                .githubActions(true);
        if (target != null) {
            builder.deploymentTarget(target);
        }
        Map<String, byte[]> entries = new LinkedHashMap<>();
        try (var zis = new ZipInputStream(new ByteArrayInputStream(ENGINE.generate(builder.build())))) {
            for (var e = zis.getNextEntry(); e != null; e = zis.getNextEntry()) {
                entries.put(e.getName(), zis.readAllBytes());
            }
        }
        return entries;
    }

    private static String text(Map<String, byte[]> entries, String path) {
        assertTrue(entries.containsKey(path), "missing entry " + path + " in " + entries.keySet());
        return new String(entries.get(path), StandardCharsets.UTF_8);
    }

    @ParameterizedTest(name = "{0} x {1} x {2}")
    @MethodSource("allCombinations")
    void every_entry_has_content(ProjectType type, BuildSystem buildSystem, DeploymentTarget target)
            throws Exception {
        generate(type, buildSystem, target).forEach((path, content) ->
                assertTrue(content.length > 0, "entry " + path + " is empty"));
    }

    @ParameterizedTest(name = "{0} x {1} x {2}")
    @MethodSource("allCombinations")
    void ships_the_wrapper_of_its_build_system(ProjectType type, BuildSystem buildSystem,
                                               DeploymentTarget target) throws Exception {
        var entries = generate(type, buildSystem, target);
        if (buildSystem == BuildSystem.MAVEN) {
            assertTrue(entries.containsKey("mvnw"), "mvnw");
            assertTrue(entries.containsKey("mvnw.cmd"), "mvnw.cmd");
            assertTrue(entries.containsKey(".mvn/wrapper/maven-wrapper.properties"), "maven-wrapper.properties");
            assertFalse(entries.containsKey("gradlew"), "a Maven project gets no Gradle wrapper");
        } else {
            assertTrue(entries.containsKey("gradlew"), "gradlew");
            assertTrue(entries.containsKey("gradlew.bat"), "gradlew.bat");
            assertTrue(entries.containsKey("gradle/wrapper/gradle-wrapper.jar"), "gradle-wrapper.jar");
            assertTrue(text(entries, "gradle/wrapper/gradle-wrapper.properties").contains(
                    "gradle-" + VersionConstants.GRADLE_VERSION + "-bin.zip"));
            assertFalse(entries.containsKey("mvnw"), "a Gradle project gets no Maven wrapper");
        }
        for (var windowsScript : List.of("mvnw.cmd", "gradlew.bat")) {
            if (entries.containsKey(windowsScript)) {
                String script = text(entries, windowsScript);
                long lines = script.lines().count();
                long crlf = script.split("\r\n", -1).length - 1;
                assertEquals(lines, crlf, windowsScript + " must use CRLF line endings for cmd.exe");
            }
        }
    }

    @ParameterizedTest(name = "{0} x {1} x {2}")
    @MethodSource("allCombinations")
    void every_deployed_model_sets_history_time_to_live(ProjectType type, BuildSystem buildSystem,
                                                        DeploymentTarget target) throws Exception {
        var entries = generate(type, buildSystem, target);
        var models = entries.keySet().stream()
                .filter(p -> p.endsWith(".bpmn") || p.endsWith(".dmn"))
                .toList();
        assertFalse(models.isEmpty(), "every project type deploys at least one model");
        for (var model : models) {
            String xml = text(entries, model);
            String element = model.endsWith(".bpmn") ? "<process " : "<decision ";
            int count = xml.split(element, -1).length - 1;
            int withTtl = xml.split(element + "[^>]*operaton:historyTimeToLive=\"", -1).length - 1;
            assertTrue(count > 0, model + " has no " + element.trim() + " element");
            assertEquals(count, withTtl, model + ": every " + element.trim()
                    + " needs operaton:historyTimeToLive, or the engine refuses to deploy it");
        }
    }

    @ParameterizedTest(name = "{0} x {1} x {2}")
    @MethodSource("allCombinations")
    void maven_build_runs_the_integration_tests(ProjectType type, BuildSystem buildSystem,
                                                DeploymentTarget target) throws Exception {
        var entries = generate(type, buildSystem, target);
        boolean hasIntegrationTest = entries.keySet().stream()
                .anyMatch(p -> p.startsWith("src/test/") && p.endsWith("IT.java"));
        if (buildSystem == BuildSystem.MAVEN && hasIntegrationTest) {
            assertTrue(text(entries, "pom.xml").contains("<artifactId>maven-failsafe-plugin</artifactId>"),
                    "surefire skips *IT classes, so the pom needs failsafe to run them");
        }
    }

    @ParameterizedTest(name = "{0} x {1} x {2}")
    @MethodSource("allCombinations")
    void gradle_compiles_with_release_not_an_exact_toolchain(ProjectType type, BuildSystem buildSystem,
                                                             DeploymentTarget target) throws Exception {
        if (buildSystem == BuildSystem.MAVEN) {
            return;
        }
        String buildFile = text(generate(type, buildSystem, target),
                buildSystem == BuildSystem.GRADLE_KOTLIN ? "build.gradle.kts" : "build.gradle");
        assertFalse(buildFile.contains("toolchain"),
                "a toolchain needs that exact JDK installed; compile with --release instead");
        assertTrue(buildFile.contains("options.release = " + ProjectConfig.DEFAULT_JAVA_VERSION));
    }

    @ParameterizedTest(name = "{0} x {1} x {2}")
    @MethodSource("allCombinations")
    void dockerfile_matches_the_build_system_or_is_absent(ProjectType type, BuildSystem buildSystem,
                                                          DeploymentTarget target) throws Exception {
        var entries = generate(type, buildSystem, target);
        if (type == ProjectType.PROCESS_ARCHIVE) {
            assertFalse(entries.containsKey("Dockerfile"), "a process archive cannot run on its own");
            assertFalse(entries.containsKey("docker-compose.yml"), "a process archive cannot run on its own");
            assertFalse(text(entries, "README.md").contains("docker-compose"),
                    "the README must not describe Docker files the archive does not have");
            return;
        }
        assertTrue(entries.containsKey("docker-compose.yml"));
        String dockerfile = text(entries, "Dockerfile");
        if (buildSystem == BuildSystem.MAVEN) {
            assertTrue(dockerfile.contains("./mvnw"), dockerfile);
            assertFalse(dockerfile.contains("gradle"), dockerfile);
        } else {
            assertTrue(dockerfile.contains("./gradlew"), dockerfile);
            assertFalse(dockerfile.contains("mvn"), dockerfile);
            String buildFile = buildSystem == BuildSystem.GRADLE_KOTLIN ? "build.gradle.kts" : "build.gradle";
            assertTrue(dockerfile.contains(buildFile), "the Dockerfile copies " + buildFile);
        }
        assertTrue(dockerfile.contains("eclipse-temurin:" + ProjectConfig.DEFAULT_JAVA_VERSION + "-jdk"),
                "the build stage uses the project's Java version");
    }
}
