package org.operaton.dev.starter.templates;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.EnumSource;
import org.junit.jupiter.params.provider.MethodSource;
import org.operaton.dev.starter.templates.engine.GenerationEngine;
import org.operaton.dev.starter.templates.model.BuildSystem;
import org.operaton.dev.starter.templates.model.DeploymentTarget;
import org.operaton.dev.starter.templates.model.MavenDependency;
import org.operaton.dev.starter.templates.model.ProjectConfig;
import org.operaton.dev.starter.templates.model.ProjectType;

import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.regex.Pattern;
import java.util.stream.Stream;
import java.util.zip.ZipInputStream;

import static org.junit.jupiter.api.Assertions.*;

/**
 * Class-level guard for {@link ProjectType#reservedDependencyCoordinates()}: the reserved set of a
 * project type must equal exactly the coordinates its rendered build files declare, across every
 * build system (and deployment target). A dependency added to a template without updating the set,
 * or a stale set entry, fails here.
 */
class ReservedDependencyCoordinatesTest {

    private static final Path JTE_ROOT = Path.of("src/main/jte");
    private static final GenerationEngine ENGINE = new GenerationEngine(JTE_ROOT);

    /** Maven: groupId/artifactId of a {@code <dependency>} or {@code <parent>} element (not plugins). */
    private static final Pattern MAVEN_COORDINATE = Pattern.compile(
            "<(?:dependency|parent)>\\s*<groupId>([^<]+)</groupId>\\s*<artifactId>([^<]+)</artifactId>");

    /** Gradle: a quoted string {@code g:a} or {@code g:a:v}, in Groovy or Kotlin DSL. */
    private static final Pattern GRADLE_COORDINATE = Pattern.compile(
            "['\"]([A-Za-z0-9_.\\-]+):([A-Za-z0-9_.\\-]+)(?::[^'\"\\s]*)?['\"]");

    private static final Map<BuildSystem, String> BUILD_FILE = Map.of(
            BuildSystem.MAVEN, "pom.xml",
            BuildSystem.GRADLE_GROOVY, "build.gradle",
            BuildSystem.GRADLE_KOTLIN, "build.gradle.kts");

    static Stream<Arguments> allCombinations() {
        List<Arguments> args = new ArrayList<>();
        for (ProjectType type : ProjectType.values()) {
            for (BuildSystem buildSystem : BuildSystem.values()) {
                for (DeploymentTarget target : targetsFor(type)) {
                    args.add(Arguments.of(type, buildSystem, target));
                }
            }
        }
        return args.stream();
    }

    static Stream<Arguments> reservedCoordinatesPerType() {
        List<Arguments> args = new ArrayList<>();
        for (ProjectType type : ProjectType.values()) {
            for (String coordinates : new TreeSet<>(type.reservedDependencyCoordinates())) {
                args.add(Arguments.of(type, coordinates));
            }
        }
        return args.stream();
    }

    @ParameterizedTest(name = "{0} / {1} / {2}")
    @MethodSource("allCombinations")
    void every_declared_coordinate_is_reserved(ProjectType type, BuildSystem buildSystem,
                                               DeploymentTarget target) throws Exception {
        Set<String> declared = declaredCoordinates(type, buildSystem, target);

        assertFalse(declared.isEmpty(), "extraction found no coordinates; the patterns no longer match the template");
        Set<String> unreserved = new TreeSet<>(declared);
        unreserved.removeAll(type.reservedDependencyCoordinates());
        assertEquals(Set.of(), unreserved,
                "declared by the " + buildSystem + " build file but missing from "
                        + type + ".reservedDependencyCoordinates()");
    }

    @ParameterizedTest
    @EnumSource(ProjectType.class)
    void every_reserved_coordinate_is_declared_by_some_build_file(ProjectType type) throws Exception {
        Set<String> declaredAnywhere = new TreeSet<>();
        for (BuildSystem buildSystem : BuildSystem.values()) {
            for (DeploymentTarget target : targetsFor(type)) {
                declaredAnywhere.addAll(declaredCoordinates(type, buildSystem, target));
            }
        }

        assertEquals(new TreeSet<>(type.reservedDependencyCoordinates()), declaredAnywhere);
    }

    @ParameterizedTest(name = "{0} rejects {1}")
    @MethodSource("reservedCoordinatesPerType")
    void rejects_a_reserved_coordinate_naming_it(ProjectType type, String coordinates) {
        var builder = base(type).dependencies(List.of(
                MavenDependency.parse("org.example:other:1.0"),
                MavenDependency.parse(coordinates + ":9.9.9")));

        var e = assertThrows(IllegalStateException.class, builder::build);
        assertEquals("dependency " + coordinates + " is already part of the generated project", e.getMessage());
    }

    @ParameterizedTest
    @EnumSource(ProjectType.class)
    void accepts_an_unreserved_coordinate(ProjectType type) {
        var dependency = MavenDependency.parse("org.example:other:1.0");

        assertEquals(List.of(dependency), base(type).dependencies(List.of(dependency)).build().dependencies());
    }

    @Test
    void rejects_a_null_project_type_when_dependencies_are_given() {
        var builder = base(null).dependencies(List.of(MavenDependency.parse("org.example:other:1.0")));

        var e = assertThrows(IllegalStateException.class, builder::build);
        assertEquals("projectType is required when dependencies are given", e.getMessage());
    }

    private static List<DeploymentTarget> targetsFor(ProjectType type) {
        return type == ProjectType.PROCESS_ARCHIVE
                ? List.of(DeploymentTarget.values())
                : java.util.Collections.singletonList(null);
    }

    private static ProjectConfig.Builder base(ProjectType type) {
        return ProjectConfig.builder()
                .groupId("com.example")
                .artifactId("my-process")
                .projectName("My Process")
                .projectType(type)
                .deploymentTarget(type == ProjectType.PROCESS_ARCHIVE ? DeploymentTarget.TOMCAT : null);
    }

    private static Set<String> declaredCoordinates(ProjectType type, BuildSystem buildSystem,
                                                   DeploymentTarget target) throws Exception {
        var config = base(type).buildSystem(buildSystem).deploymentTarget(target).build();
        String buildFile = readZipEntry(ENGINE.generate(config), BUILD_FILE.get(buildSystem));
        Pattern pattern = buildSystem == BuildSystem.MAVEN ? MAVEN_COORDINATE : GRADLE_COORDINATE;
        Set<String> coordinates = new TreeSet<>();
        var matcher = pattern.matcher(buildFile);
        while (matcher.find()) {
            coordinates.add(matcher.group(1).trim() + ":" + matcher.group(2).trim());
        }
        return coordinates;
    }

    private static String readZipEntry(byte[] zip, String path) throws Exception {
        try (var zis = new ZipInputStream(new ByteArrayInputStream(zip))) {
            var entry = zis.getNextEntry();
            while (entry != null) {
                if (path.equals(entry.getName())) {
                    return new String(zis.readAllBytes(), StandardCharsets.UTF_8);
                }
                entry = zis.getNextEntry();
            }
        }
        return fail("ZIP entry not found: " + path);
    }
}
