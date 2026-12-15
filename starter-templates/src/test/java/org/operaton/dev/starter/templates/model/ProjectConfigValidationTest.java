package org.operaton.dev.starter.templates.model;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;
import org.operaton.dev.starter.templates.engine.GenerationEngine;

import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.function.BiFunction;
import java.util.stream.Stream;
import java.util.zip.ZipInputStream;

import static org.junit.jupiter.api.Assertions.*;

/**
 * The identity fields of {@link ProjectConfig} are rendered verbatim (JTE plain content)
 * into pom.xml, settings.gradle(.kts), build.gradle(.kts) and ZIP entry names. The record's
 * compact constructor is the one chokepoint that restricts their character set for every
 * channel; these tests pin that boundary per field and prove that every allowed value still
 * renders verbatim in every project type x build system x deployment target.
 */
class ProjectConfigValidationTest {

    private static final Path JTE_ROOT = Path.of("src/main/jte");

    /** Payloads that must be rejected by every identity field. */
    private static final List<String> INJECTION_PAYLOADS = List.of(
            "x</groupId><build>",
            "a'; println 'x",
            "a\" + System.exit(0) + \"",
            "${'x'.execute()}",
            "../../x",
            "a\nb",
            "abc\n",
            "a\rb",
            "a\tb",
            "&amp;",
            " leading-space",
            ".leading-dot",
            "a/b",
            "a\\b",
            "a:b",
            "a$b",
            "a`b`",
            "a<b",
            "a>b",
            "a'b",
            "a\"b",
            "a;b",
            "a@b",
            "äbc",
            "a\u0000b"
    );

    private static final Map<String, BiFunction<ProjectConfig.Builder, String, ProjectConfig.Builder>> FIELDS =
            new LinkedHashMap<>();

    static {
        FIELDS.put("groupId", ProjectConfig.Builder::groupId);
        FIELDS.put("artifactId", ProjectConfig.Builder::artifactId);
        FIELDS.put("version", ProjectConfig.Builder::version);
        FIELDS.put("projectName", ProjectConfig.Builder::projectName);
    }

    private static final Map<String, Integer> MAX_LENGTHS = Map.of(
            "groupId", ProjectConfig.GROUP_ID_MAX_LENGTH,
            "artifactId", ProjectConfig.ARTIFACT_ID_MAX_LENGTH,
            "version", ProjectConfig.VERSION_MAX_LENGTH,
            "projectName", ProjectConfig.PROJECT_NAME_MAX_LENGTH
    );

    private static ProjectConfig.Builder validBuilder() {
        return ProjectConfig.builder()
                .groupId("com.example")
                .artifactId("my-process")
                .projectName("My Process")
                .version("1.0.0-SNAPSHOT");
    }

    private static ProjectConfig buildWith(String field, String value) {
        return FIELDS.get(field).apply(validBuilder(), value).build();
    }

    // ---- valid values per field --------------------------------------------------------

    static Stream<Arguments> validValues() {
        return Stream.of(
                Arguments.of("groupId", "com.example"),
                Arguments.of("groupId", "org.acme_co.x"),
                Arguments.of("groupId", "_x.y"),
                Arguments.of("groupId", "a"),
                Arguments.of("groupId", "G".repeat(ProjectConfig.GROUP_ID_MAX_LENGTH)),
                Arguments.of("artifactId", "my-process"),
                Arguments.of("artifactId", "App2"),
                Arguments.of("artifactId", "a".repeat(ProjectConfig.ARTIFACT_ID_MAX_LENGTH)),
                Arguments.of("version", "1.0.0-SNAPSHOT"),
                Arguments.of("version", "2.3.1.Final"),
                Arguments.of("version", "1.0_rc1"),
                Arguments.of("version", "v1"),
                Arguments.of("version", "1".repeat(ProjectConfig.VERSION_MAX_LENGTH)),
                Arguments.of("projectName", "My Process"),
                Arguments.of("projectName", "Test Project"),
                Arguments.of("projectName", "a"),
                Arguments.of("projectName", "My-Process_"),
                Arguments.of("projectName", "1st app_v2.0-beta"),
                Arguments.of("projectName", "N".repeat(ProjectConfig.PROJECT_NAME_MAX_LENGTH))
        );
    }

    @ParameterizedTest(name = "{0} accepts \"{1}\"")
    @MethodSource("validValues")
    void accepts_valid_value(String field, String value) {
        var config = buildWith(field, value);
        var actual = switch (field) {
            case "groupId" -> config.groupId();
            case "artifactId" -> config.artifactId();
            case "version" -> config.version();
            case "projectName" -> config.projectName();
            default -> throw new IllegalArgumentException("unknown field " + field);
        };
        assertEquals(value, actual);
    }

    // ---- injection payloads and other rejected values, per field -----------------------

    static Stream<Arguments> rejectedValues() {
        var args = new ArrayList<Arguments>();
        for (var field : FIELDS.keySet()) {
            for (var payload : INJECTION_PAYLOADS) {
                args.add(Arguments.of(field, payload));
            }
            args.add(Arguments.of(field, "a".repeat(MAX_LENGTHS.get(field) + 1)));
        }
        // field-specific restrictions beyond the shared payloads
        args.add(Arguments.of("groupId", "1com.example"));
        args.add(Arguments.of("groupId", "com example"));
        args.add(Arguments.of("groupId", "com.my-co"));
        args.add(Arguments.of("groupId", "a..b"));
        args.add(Arguments.of("groupId", "com."));
        args.add(Arguments.of("groupId", ".com"));
        args.add(Arguments.of("groupId", "com.class"));
        args.add(Arguments.of("groupId", "org.true"));
        args.add(Arguments.of("groupId", "null.x"));
        args.add(Arguments.of("groupId", "com._"));
        args.add(Arguments.of("artifactId", "class"));
        args.add(Arguments.of("artifactId", "int"));
        args.add(Arguments.of("artifactId", "in-t"));
        args.add(Arguments.of("projectName", "My Process."));
        args.add(Arguments.of("projectName", "My Process "));
        args.add(Arguments.of("artifactId", "my.process"));
        args.add(Arguments.of("artifactId", "my process"));
        args.add(Arguments.of("artifactId", "my_process"));
        args.add(Arguments.of("artifactId", "-x"));
        args.add(Arguments.of("artifactId", "1app"));
        args.add(Arguments.of("version", "1.0 beta"));
        args.add(Arguments.of("version", "-1"));
        args.add(Arguments.of("projectName", "-name"));
        args.add(Arguments.of("projectName", "_name"));
        return args.stream();
    }

    @ParameterizedTest(name = "{0} rejects [{1}]")
    @MethodSource("rejectedValues")
    void rejects_unsafe_value_naming_field_and_value(String field, String value) {
        var ex = assertThrows(IllegalArgumentException.class, () -> buildWith(field, value));
        assertTrue(ex.getMessage().startsWith(field + " "),
                "message should name the field: " + ex.getMessage());
        var shown = value.length() > MAX_LENGTHS.get(field)
                ? value.substring(0, MAX_LENGTHS.get(field))
                : value;
        if (ex.getMessage().contains("Java reserved word")) {
            var reserved = ex.getMessage().replaceFirst("^[a-zA-Z]+ segment '([^']*)'.*$", "$1");
            assertTrue(ProjectConfig.JAVA_RESERVED_WORDS.contains(reserved), ex.getMessage());
            assertTrue(value.replace("-", "").contains(reserved), ex.getMessage());
            return;
        }
        assertTrue(ex.getMessage().contains(shown),
                "message should name the rejected value: " + ex.getMessage());
    }

    // ---- the compact constructor is the chokepoint for every construction path ----------

    @Test
    void direct_construction_is_validated() {
        var ex = assertThrows(IllegalArgumentException.class, () -> new ProjectConfig(
                "com.example", "../../x", "My Process", "1.0.0",
                ProjectType.PROCESS_APPLICATION, BuildSystem.MAVEN, 17, Optional.empty(),
                DependencyUpdater.NONE, false, false, "", "", 8080, List.of()));
        assertTrue(ex.getMessage().contains("artifactId"), ex.getMessage());
    }

    @Test
    void direct_construction_rejects_null_and_blank_as_required() {
        var nullEx = assertThrows(IllegalStateException.class, () -> new ProjectConfig(
                null, "my-process", "My Process", "1.0.0",
                ProjectType.PROCESS_APPLICATION, BuildSystem.MAVEN, 17, Optional.empty(),
                DependencyUpdater.NONE, false, false, "", "", 8080, List.of()));
        assertEquals("groupId is required", nullEx.getMessage());

        var blankEx = assertThrows(IllegalStateException.class, () -> new ProjectConfig(
                "com.example", "my-process", "My Process", " ",
                ProjectType.PROCESS_APPLICATION, BuildSystem.MAVEN, 17, Optional.empty(),
                DependencyUpdater.NONE, false, false, "", "", 8080, List.of()));
        assertEquals("version is required", blankEx.getMessage());
    }

    @Test
    void with_generator_defaults_keeps_validated_values() {
        var config = validBuilder().build().withGeneratorDefaults("1.2.3", "https://repo.example.org/maven2");
        assertEquals("com.example", config.groupId());
        assertEquals("1.0.0-SNAPSHOT", config.version());
    }

    @Test
    void builder_keeps_required_messages_for_blank_values() {
        assertEquals("groupId is required",
                assertThrows(IllegalStateException.class, () -> buildWith("groupId", " ")).getMessage());
        assertEquals("artifactId is required",
                assertThrows(IllegalStateException.class, () -> buildWith("artifactId", "")).getMessage());
        assertEquals("projectName is required",
                assertThrows(IllegalStateException.class, () -> buildWith("projectName", null)).getMessage());
    }

    @Test
    void builder_defaults_blank_version() {
        assertEquals(ProjectConfig.DEFAULT_PROJECT_VERSION, buildWith("version", " ").version());
        assertEquals(ProjectConfig.DEFAULT_PROJECT_VERSION, buildWith("version", null).version());
    }

    // ---- class-level: every allowed value renders verbatim in every combination ---------

    /** Longest allowed values, each containing every punctuation character its field allows. */
    private static final String MAX_GROUP_ID =
            pad("com.ex_ample.", ProjectConfig.GROUP_ID_MAX_LENGTH);
    private static final String MAX_ARTIFACT_ID =
            pad("my-art-", ProjectConfig.ARTIFACT_ID_MAX_LENGTH);
    private static final String MAX_VERSION =
            pad("1.0_rc-", ProjectConfig.VERSION_MAX_LENGTH);
    private static final String MAX_PROJECT_NAME =
            pad("My Pro_ject.v1-", ProjectConfig.PROJECT_NAME_MAX_LENGTH);

    private static String pad(String prefix, int length) {
        return prefix + "x".repeat(length - prefix.length());
    }

    static Stream<Arguments> allCombinations() {
        var args = new ArrayList<Arguments>();
        for (var buildSystem : BuildSystem.values()) {
            args.add(Arguments.of(ProjectType.PROCESS_APPLICATION, buildSystem, null));
            args.add(Arguments.of(ProjectType.DMN_PROJECT, buildSystem, null));
            for (var target : DeploymentTarget.values()) {
                args.add(Arguments.of(ProjectType.PROCESS_ARCHIVE, buildSystem, target));
            }
        }
        return args.stream();
    }

    @ParameterizedTest(name = "{0} x {1} x {2}")
    @MethodSource("allCombinations")
    void longest_allowed_values_render_verbatim(ProjectType type, BuildSystem buildSystem,
                                                DeploymentTarget target) throws Exception {
        var builder = ProjectConfig.builder()
                .groupId(MAX_GROUP_ID)
                .artifactId(MAX_ARTIFACT_ID)
                .version(MAX_VERSION)
                .projectName(MAX_PROJECT_NAME)
                .projectType(type)
                .buildSystem(buildSystem)
                .dockerCompose(true)
                .githubActions(true);
        if (target != null) {
            builder.deploymentTarget(target);
        }
        var config = builder.build();
        assertEquals(MAX_GROUP_ID, config.groupId());
        assertEquals(MAX_PROJECT_NAME, config.projectName());

        var files = unzip(new GenerationEngine(JTE_ROOT).generate(config));

        for (var name : files.keySet()) {
            assertFalse(name.startsWith("/") || name.contains("..") || name.contains("\\"),
                    "ZIP entry escapes project root: " + name);
        }

        switch (buildSystem) {
            case MAVEN -> {
                var pom = file(files, "pom.xml");
                assertContains(pom, "<groupId>" + MAX_GROUP_ID + "</groupId>");
                assertContains(pom, "<artifactId>" + MAX_ARTIFACT_ID + "</artifactId>");
                assertContains(pom, "<version>" + MAX_VERSION + "</version>");
                assertContains(pom, "<name>" + MAX_PROJECT_NAME + "</name>");
            }
            case GRADLE_GROOVY -> {
                assertContains(file(files, "settings.gradle"), "rootProject.name = '" + MAX_PROJECT_NAME + "'");
                var build = file(files, "build.gradle");
                assertContains(build, "group = '" + MAX_GROUP_ID + "'");
                assertContains(build, "version = \"" + MAX_VERSION + "\"");
            }
            case GRADLE_KOTLIN -> {
                assertContains(file(files, "settings.gradle.kts"), "rootProject.name = \"" + MAX_PROJECT_NAME + "\"");
                var build = file(files, "build.gradle.kts");
                assertContains(build, "group = \"" + MAX_GROUP_ID + "\"");
                assertContains(build, "version = \"" + MAX_VERSION + "\"");
            }
        }

        assertContains(file(files, "README.md"), "# " + MAX_PROJECT_NAME);

        var javaSources = files.keySet().stream().filter(n -> n.endsWith(".java")).toList();
        for (var source : javaSources) {
            assertTrue(source.contains("/" + config.packagePath() + "/"),
                    "Java source not under packagePath(): " + source);
            var dir = source.substring(source.indexOf(config.packagePath()), source.lastIndexOf('/'));
            var declared = files.get(source).lines()
                    .filter(l -> l.startsWith("package ")).findFirst()
                    .orElseThrow(() -> new AssertionError("no package line in " + source));
            assertEquals("package " + dir.replace('/', '.') + ";", declared, source);
            assertTrue(declared.startsWith("package " + config.javaPackage()), declared + " in " + source);
        }
        if (type != ProjectType.DMN_PROJECT) {
            assertTrue(files.containsKey("src/main/resources/" + MAX_ARTIFACT_ID + ".bpmn"),
                    "BPMN entry should be named after the artifactId: " + files.keySet());
        }
    }

    @Test
    void artifactId_pattern_cannot_yield_digit_leading_package_segment() {
        assertThrows(IllegalArgumentException.class, () -> buildWith("artifactId", "1app"));
        assertThrows(IllegalArgumentException.class, () -> buildWith("artifactId", "-1app"));
        assertEquals("com.example.a1", validBuilder().artifactId("a-1").build().javaPackage());
    }

    private static void assertContains(String content, String expected) {
        assertTrue(content.contains(expected), "expected verbatim [" + expected + "] in:\n" + content);
    }

    private static String file(Map<String, String> files, String name) {
        var content = files.get(name);
        assertNotNull(content, "ZIP entry not found: " + name + " in " + files.keySet());
        return content;
    }

    private static Map<String, String> unzip(byte[] zip) throws Exception {
        var files = new LinkedHashMap<String, String>();
        try (var zis = new ZipInputStream(new ByteArrayInputStream(zip))) {
            var entry = zis.getNextEntry();
            while (entry != null) {
                files.put(entry.getName(), new String(zis.readAllBytes(), StandardCharsets.UTF_8));
                entry = zis.getNextEntry();
            }
        }
        return files;
    }
}
