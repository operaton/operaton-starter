package org.operaton.dev.starter.templates;

import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;
import org.junit.jupiter.api.Test;
import org.operaton.dev.starter.templates.engine.GenerationEngine;
import org.operaton.dev.starter.templates.model.*;

import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.stream.Stream;
import java.util.zip.ZipInputStream;

import static org.junit.jupiter.api.Assertions.*;

/**
 * Story 2.2 + 2.3 + 2.4 + 2.5: Tests all ProjectType × BuildSystem combinations.
 *
 * <p>Uses DirectoryCodeResolver so tests pass without precompiling templates.
 */
class GenerationEngineTest {

    private static final Path JTE_ROOT = Path.of("src/main/jte");
    private final GenerationEngine engine = new GenerationEngine(JTE_ROOT);

    static Stream<Arguments> allCombinations() {
        List<Arguments> args = new ArrayList<>();
        for (var buildSystem : BuildSystem.values()) {
            // Process Application combinations
            args.add(Arguments.of(
                    ProjectType.PROCESS_APPLICATION, buildSystem, null
            ));
            // DMN Project combinations
            args.add(Arguments.of(
                    ProjectType.DMN_PROJECT, buildSystem, null
            ));
            // Process Archive combinations (need deploymentTarget)
            for (var deploymentTarget : DeploymentTarget.values()) {
                args.add(Arguments.of(
                        ProjectType.PROCESS_ARCHIVE, buildSystem, deploymentTarget
                ));
            }
        }
        return args.stream();
    }

    @ParameterizedTest(name = "{0} x {1} x {2}")
    @MethodSource("allCombinations")
    void generate_returns_valid_zip(ProjectType projectType, BuildSystem buildSystem,
                                    DeploymentTarget deploymentTarget) throws Exception {
        var configBuilder = ProjectConfig.builder()
                .groupId("com.example")
                .artifactId("my-process")
                .projectName("My Process")
                .projectType(projectType)
                .buildSystem(buildSystem);
        if (deploymentTarget != null) {
            configBuilder.deploymentTarget(deploymentTarget);
        }
        var config = configBuilder.build();

        byte[] zip = engine.generate(config);

        assertNotNull(zip);
        assertTrue(zip.length > 0, "ZIP should not be empty");

        // Verify valid ZIP format
        var entries = listZipEntries(zip);
        assertFalse(entries.isEmpty(), "ZIP should contain at least one file");
    }

    /**
     * Class-level check over every build file: both extra dependencies are rendered in request
     * order as one contiguous block among the main (non-test) dependencies, and removing that
     * block gives exactly the build file of a project without extra dependencies.
     */
    @ParameterizedTest(name = "extra dependencies: {0} x {1} x {2}")
    @MethodSource("allCombinations")
    void extra_dependencies_render_in_every_build_file(ProjectType projectType, BuildSystem buildSystem,
                                                       DeploymentTarget deploymentTarget) throws Exception {
        var first = MavenDependency.parse("org.example.ext:first-connector:1.0.0-RC1");
        var second = MavenDependency.parse("io.example:second_plugin:2.0-build_7");

        String withDeps = buildFile(projectType, buildSystem, deploymentTarget, List.of(first, second));
        String withEmptyList = buildFile(projectType, buildSystem, deploymentTarget, List.of());
        String withoutCall = buildFile(projectType, buildSystem, deploymentTarget, null);

        String block = rendered(buildSystem, first) + rendered(buildSystem, second);
        int at = withDeps.indexOf(block);
        assertTrue(at >= 0, "both dependencies in order, contiguous, in:\n" + withDeps);
        assertEquals(withEmptyList, withDeps.replace(block, ""),
                "the dependency block must be the only difference");

        String testMarker = buildSystem == BuildSystem.MAVEN ? "<scope>test</scope>" : "testImplementation";
        int firstTest = withDeps.indexOf(testMarker);
        assertTrue(firstTest < 0 || at < firstTest, "extra dependencies precede test dependencies");
        String mainDepsStart = buildSystem == BuildSystem.MAVEN ? "\n  <dependencies>\n" : "\ndependencies {\n";
        assertTrue(withDeps.indexOf(mainDepsStart) >= 0 && withDeps.indexOf(mainDepsStart) < at,
                "extra dependencies live in the main dependencies section");

        assertEquals(withoutCall, withEmptyList, "an empty list equals no list");
        assertFalse(withEmptyList.contains("first-connector") || withEmptyList.contains("second_plugin"));
    }

    /**
     * Class-level check: every build system declares the same Operaton artifacts as the Maven
     * build for the same project type and deployment target, so a Gradle project never silently
     * lacks a module (e.g. the webapp) that the Maven project ships. BOM imports are excluded.
     */
    @ParameterizedTest(name = "Operaton artifact parity: {0} x {1} x {2}")
    @MethodSource("allCombinations")
    void gradle_builds_declare_same_operaton_artifacts_as_maven(ProjectType projectType, BuildSystem buildSystem,
                                                                DeploymentTarget deploymentTarget) throws Exception {
        var expected = operatonArtifacts(buildFile(projectType, BuildSystem.MAVEN, deploymentTarget, null));
        var actual = operatonArtifacts(buildFile(projectType, buildSystem, deploymentTarget, null));
        assertFalse(expected.isEmpty(), "the Maven build declares Operaton artifacts");
        assertEquals(expected, actual, buildSystem + " must declare the same Operaton artifacts as Maven");
    }

    private static java.util.Set<String> operatonArtifacts(String buildFile) {
        var matcher = java.util.regex.Pattern.compile("\\boperaton-[a-z0-9-]+").matcher(buildFile);
        var artifacts = new java.util.TreeSet<String>();
        while (matcher.find()) {
            // BOMs only manage versions; Gradle process archives pin the engine version instead
            if (!matcher.group().endsWith("-bom")) {
                artifacts.add(matcher.group());
            }
        }
        return artifacts;
    }

    @ParameterizedTest(name = "ProcessApp {0} — demo admin user and task filter")
    @MethodSource("processApplicationCombinations")
    void process_application_configures_admin_user_and_filter(BuildSystem buildSystem) throws Exception {
        var config = ProjectConfig.builder()
                .groupId("com.example")
                .artifactId("my-process")
                .projectName("My Process")
                .projectType(ProjectType.PROCESS_APPLICATION)
                .buildSystem(buildSystem)
                .build();
        byte[] zip = engine.generate(config);
        String properties = readZipEntry(zip, "src/main/resources/application.properties");
        assertTrue(properties.contains("\noperaton.bpm.admin-user.id=admin\n"), properties);
        assertTrue(properties.contains("\noperaton.bpm.admin-user.password=admin\n"), properties);
        assertTrue(properties.contains("\noperaton.bpm.filter.create=All Tasks"), properties);
        String readme = readZipEntry(zip, "README.md");
        assertTrue(readme.contains("demo user `admin` / `admin`"), readme);
        assertFalse(readme.contains("asked to set up an admin user"), "README must match the preconfigured admin user");
    }

    private static String rendered(BuildSystem buildSystem, MavenDependency dependency) {
        return switch (buildSystem) {
            case MAVEN -> "\n    <dependency>\n"
                    + "      <groupId>" + dependency.groupId() + "</groupId>\n"
                    + "      <artifactId>" + dependency.artifactId() + "</artifactId>\n"
                    + "      <version>" + dependency.version() + "</version>\n"
                    + "    </dependency>";
            case GRADLE_GROOVY -> "\n    implementation '" + dependency + "'";
            case GRADLE_KOTLIN -> "\n    implementation(\"" + dependency + "\")";
        };
    }

    private String buildFile(ProjectType projectType, BuildSystem buildSystem, DeploymentTarget deploymentTarget,
                             List<MavenDependency> dependencies) throws Exception {
        var builder = ProjectConfig.builder()
                .groupId("com.example")
                .artifactId("my-process")
                .projectName("My Process")
                .projectType(projectType)
                .buildSystem(buildSystem)
                .deploymentTarget(deploymentTarget);
        if (dependencies != null) {
            builder.dependencies(dependencies);
        }
        String path = switch (buildSystem) {
            case MAVEN -> "pom.xml";
            case GRADLE_GROOVY -> "build.gradle";
            case GRADLE_KOTLIN -> "build.gradle.kts";
        };
        return readZipEntry(engine.generate(builder.build()), path);
    }

    @ParameterizedTest(name = "ProcessApp {1} — identity propagation")
    @MethodSource("processApplicationCombinations")
    void process_application_identity_propagates(BuildSystem buildSystem) throws Exception {
        var config = ProjectConfig.builder()
                .groupId("com.example")
                .artifactId("my-process")
                .projectName("My Process")
                .projectType(ProjectType.PROCESS_APPLICATION)
                .buildSystem(buildSystem)
                .build();

        byte[] zip = engine.generate(config);
        var entries = listZipEntries(zip);

        // Assert build file present (not pom.xml for Gradle)
        switch (buildSystem) {
            case MAVEN -> {
                assertTrue(entries.contains("pom.xml"), "Should contain pom.xml");
                String pom = readZipEntry(zip, "pom.xml");
                assertTrue(pom.contains("<artifactId>my-process</artifactId>"));
            }
            case GRADLE_GROOVY -> {
                assertTrue(entries.contains("build.gradle"), "Should contain build.gradle");
                assertFalse(entries.contains("pom.xml"), "Should NOT contain pom.xml");
                assertEquals("rootProject.name = 'My Process'", readZipEntry(zip, "settings.gradle").trim());
                String buildFile = readZipEntry(zip, "build.gradle");
                assertTrue(buildFile.contains("repositories {"));
                assertTrue(buildFile.contains("mavenCentral()"));
            }
            case GRADLE_KOTLIN -> {
                assertTrue(entries.contains("build.gradle.kts"), "Should contain build.gradle.kts");
                assertFalse(entries.contains("pom.xml"), "Should NOT contain pom.xml");
                assertEquals("rootProject.name = \"My Process\"", readZipEntry(zip, "settings.gradle.kts").trim());
                String buildFile = readZipEntry(zip, "build.gradle.kts");
                assertTrue(buildFile.contains("repositories {"));
                assertTrue(buildFile.contains("mavenCentral()"));
            }
        }

        // Core Java sources — hyphens stripped from artifactId in Java package
        String pkgPath = "com/example/myprocess";
        assertTrue(entries.contains("src/main/java/" + pkgPath + "/Application.java"));
        assertTrue(entries.contains("src/main/java/" + pkgPath + "/delegate/SkeletonDelegate.java"));
        assertTrue(entries.contains("src/test/java/" + pkgPath + "/ProcessIT.java"));

        // BPMN with artifact ID
        assertTrue(entries.contains("src/main/resources/my-process.bpmn"),
                "Should contain my-process.bpmn, got: " + entries);

        // README always present
        assertTrue(entries.contains("README.md"));

        // Banner present in process-application, not process-archive
        assertTrue(entries.contains("src/main/resources/banner.txt"),
                "Process application should contain banner.txt");
    }

    static Stream<Arguments> processApplicationCombinations() {
        return Stream.of(BuildSystem.values()).map(Arguments::of);
    }

    @Test
    void process_archive_maven_tomcat_contains_processes_xml() throws Exception {
        var config = ProjectConfig.builder()
                .groupId("com.example")
                .artifactId("my-archive")
                .projectName("My Archive")
                .projectType(ProjectType.PROCESS_ARCHIVE)
                .buildSystem(BuildSystem.MAVEN)
                .deploymentTarget(DeploymentTarget.TOMCAT)
                .build();

        byte[] zip = engine.generate(config);
        var entries = listZipEntries(zip);

        assertTrue(entries.contains("pom.xml"));
        assertTrue(entries.contains("src/main/resources/META-INF/processes.xml"));
        assertTrue(entries.contains("src/main/resources/my-archive.bpmn"));

        // Process Archive should NOT have embedded engine classes
        assertFalse(entries.stream().anyMatch(e -> e.contains("Application.java")));
        assertFalse(entries.stream().anyMatch(e -> e.contains("SkeletonDelegate.java")));
        assertFalse(entries.stream().anyMatch(e -> e.contains("ProcessIT.java")));

        // Banner belongs only in process-application (standalone Spring Boot), not in archive
        assertFalse(entries.contains("src/main/resources/banner.txt"),
                "Process archive should NOT contain banner.txt");
    }

    @ParameterizedTest(name = "ProcessArchive {0} / {1}")
    @MethodSource("processArchiveCombinations")
    void process_archive_build_files_match_target(BuildSystem buildSystem,
                                                  DeploymentTarget deploymentTarget) throws Exception {
        var config = ProjectConfig.builder()
                .groupId("com.example")
                .artifactId("my-archive")
                .projectName("My Archive")
                .projectType(ProjectType.PROCESS_ARCHIVE)
                .buildSystem(buildSystem)
                .deploymentTarget(deploymentTarget)
                .build();

        byte[] zip = engine.generate(config);
        var entries = listZipEntries(zip);

        assertTrue(entries.contains("src/main/resources/META-INF/processes.xml"));
        assertTrue(entries.contains("src/main/resources/my-archive.bpmn"));
        assertFalse(entries.stream().anyMatch(e -> e.contains("Application.java")));
        assertFalse(entries.stream().anyMatch(e -> e.contains("SkeletonDelegate.java")));
        assertFalse(entries.stream().anyMatch(e -> e.contains("ProcessIT.java")));

        String processesXml = readZipEntry(zip, "src/main/resources/META-INF/processes.xml");
        assertTrue(processesXml.contains("<process-archive name=\"my-archive\">"));

        switch (buildSystem) {
            case MAVEN -> {
                String pom = readZipEntry(zip, "pom.xml");
                String expectedPackaging = deploymentTarget == DeploymentTarget.TOMCAT ? "war" : "jar";
                assertTrue(pom.contains("<packaging>" + expectedPackaging + "</packaging>"));
            }
            case GRADLE_GROOVY -> {
                String buildFile = readZipEntry(zip, "build.gradle");
                String engineConfiguration = deploymentTarget == DeploymentTarget.TOMCAT ? "providedCompile" : "compileOnly";
                assertTrue(buildFile.contains(engineConfiguration + " \"org.operaton.bpm:operaton-engine:"), buildFile);
                assertTrue(buildFile.contains("repositories {"));
                assertTrue(buildFile.contains("mavenCentral()"));
                if (deploymentTarget == DeploymentTarget.TOMCAT) {
                    assertTrue(buildFile.contains("id 'war'"));
                    assertTrue(buildFile.contains("tasks.named('jar')"));
                } else {
                    assertFalse(buildFile.contains("id 'war'"));
                }
            }
            case GRADLE_KOTLIN -> {
                String buildFile = readZipEntry(zip, "build.gradle.kts");
                String engineConfiguration = deploymentTarget == DeploymentTarget.TOMCAT ? "providedCompile" : "compileOnly";
                assertTrue(buildFile.contains(engineConfiguration + "(\"org.operaton.bpm:operaton-engine:"), buildFile);
                assertTrue(buildFile.contains("repositories {"));
                assertTrue(buildFile.contains("mavenCentral()"));
                if (deploymentTarget == DeploymentTarget.TOMCAT) {
                    assertTrue(buildFile.contains("\n    war\n"));
                    assertTrue(buildFile.contains("tasks.named<Jar>(\"jar\")"));
                } else {
                    assertFalse(buildFile.contains("\n    war\n"));
                }
            }
        }
    }

    static Stream<Arguments> processArchiveCombinations() {
        return Stream.of(BuildSystem.values())
                .flatMap(buildSystem -> Stream.of(DeploymentTarget.values())
                        .map(target -> Arguments.of(buildSystem, target)));
    }

    @Test
    void dependency_updater_options_are_mutually_exclusive_and_optional() throws Exception {
        var noneConfig = ProjectConfig.builder()
                .groupId("com.example")
                .artifactId("test-project")
                .projectName("Test Project")
                .dependencyUpdater(DependencyUpdater.NONE)
                .build();
        var renovateConfig = ProjectConfig.builder()
                .groupId("com.example")
                .artifactId("test-project")
                .projectName("Test Project")
                .dependencyUpdater(DependencyUpdater.RENOVATE)
                .build();
        var dependabotConfig = ProjectConfig.builder()
                .groupId("com.example")
                .artifactId("test-project")
                .projectName("Test Project")
                .dependencyUpdater(DependencyUpdater.DEPENDABOT)
                .build();

        var noneEntries = listZipEntries(engine.generate(noneConfig));
        var renovateEntries = listZipEntries(engine.generate(renovateConfig));
        var dependabotEntries = listZipEntries(engine.generate(dependabotConfig));

        assertFalse(noneEntries.contains("renovate.json"), "NONE should not include renovate.json");
        assertFalse(noneEntries.contains(".github/dependabot.yml"), "NONE should not include dependabot.yml");

        assertTrue(renovateEntries.contains("renovate.json"));
        assertFalse(renovateEntries.contains(".github/dependabot.yml"));

        assertTrue(dependabotEntries.contains(".github/dependabot.yml"));
        assertFalse(dependabotEntries.contains("renovate.json"));
    }

    @Test
    void githubActions_true_includes_ci_yml() throws Exception {
        var config = ProjectConfig.builder()
                .groupId("com.example")
                .artifactId("test-project")
                .projectName("Test Project")
                .githubActions(true)
                .build();
        var entries = listZipEntries(engine.generate(config));
        assertTrue(entries.contains(".github/workflows/ci.yml"));
    }

    @Test
    void githubActions_false_excludes_ci_yml() throws Exception {
        var config = ProjectConfig.builder()
                .groupId("com.example")
                .artifactId("test-project")
                .projectName("Test Project")
                .githubActions(false)
                .build();
        var entries = listZipEntries(engine.generate(config));
        assertFalse(entries.stream().anyMatch(e -> e.contains(".github/workflows")));
    }

    @Test
    void dockerCompose_true_includes_docker_compose_yml() throws Exception {
        var config = ProjectConfig.builder()
                .groupId("com.example")
                .artifactId("test-project")
                .projectName("Test Project")
                .dockerCompose(true)
                .build();
        var entries = listZipEntries(engine.generate(config));
        assertTrue(entries.contains("docker-compose.yml"));
    }

    @Test
    void dockerCompose_false_excludes_docker_compose_yml() throws Exception {
        var config = ProjectConfig.builder()
                .groupId("com.example")
                .artifactId("test-project")
                .projectName("Test Project")
                .dockerCompose(false)
                .build();
        var entries = listZipEntries(engine.generate(config));
        assertFalse(entries.contains("docker-compose.yml"));
    }

    @Test
    void generation_defaults_override_operaton_version_and_maven_registry() throws Exception {
        var gradleConfig = ProjectConfig.builder()
                .groupId("com.example")
                .artifactId("gradle-project")
                .projectName("Gradle Project")
                .buildSystem(BuildSystem.GRADLE_GROOVY)
                .operatonVersionOverride("9.9.9")
                .mavenRegistryUrl("https://repo.example.test/maven")
                .build();

        String gradleBuild = readZipEntry(engine.generate(gradleConfig), "build.gradle");
        assertTrue(gradleBuild.contains("org.operaton.bpm:operaton-bom:9.9.9"));
        assertTrue(gradleBuild.contains("https://repo.example.test/maven"));

        var mavenConfig = ProjectConfig.builder()
                .groupId("com.example")
                .artifactId("maven-project")
                .projectName("Maven Project")
                .buildSystem(BuildSystem.MAVEN)
                .operatonVersionOverride("9.9.9")
                .mavenRegistryUrl("https://repo.example.test/maven")
                .build();

        String pom = readZipEntry(engine.generate(mavenConfig), "pom.xml");
        assertTrue(pom.contains("<operaton.version>9.9.9</operaton.version>"));
        assertTrue(pom.contains("<url>https://repo.example.test/maven</url>"));
    }

    @Test
    void maven_zip_contains_maven_wrapper() throws Exception {
        var config = ProjectConfig.builder()
                .groupId("com.example")
                .artifactId("my-process")
                .projectName("My Process")
                .projectType(ProjectType.PROCESS_APPLICATION)
                .buildSystem(BuildSystem.MAVEN)
                .build();

        var entries = listZipEntries(engine.generate(config));

        assertTrue(entries.contains("mvnw"), "Should contain mvnw");
        assertTrue(entries.contains("mvnw.cmd"), "Should contain mvnw.cmd");
        assertTrue(entries.contains(".mvn/wrapper/maven-wrapper.properties"),
                "Should contain maven-wrapper.properties");
    }

    @ParameterizedTest(name = "Gradle wrapper present — {0}")
    @MethodSource("gradleBuildSystems")
    void gradle_zip_contains_gradle_wrapper(BuildSystem buildSystem) throws Exception {
        var config = ProjectConfig.builder()
                .groupId("com.example")
                .artifactId("my-process")
                .projectName("My Process")
                .projectType(ProjectType.PROCESS_APPLICATION)
                .buildSystem(buildSystem)
                .build();

        var entries = listZipEntries(engine.generate(config));

        assertTrue(entries.contains("gradlew"), "Should contain gradlew");
        assertTrue(entries.contains("gradlew.bat"), "Should contain gradlew.bat");
        assertTrue(entries.contains("gradle/wrapper/gradle-wrapper.jar"),
                "Should contain gradle-wrapper.jar");
        assertTrue(entries.contains("gradle/wrapper/gradle-wrapper.properties"),
                "Should contain gradle-wrapper.properties");
    }

    static Stream<Arguments> gradleBuildSystems() {
        return Stream.of(BuildSystem.GRADLE_GROOVY, BuildSystem.GRADLE_KOTLIN).map(Arguments::of);
    }

    @Test
    void readme_contains_chmod_instruction_for_maven() throws Exception {
        var config = ProjectConfig.builder()
                .groupId("com.example")
                .artifactId("my-process")
                .projectName("My Process")
                .projectType(ProjectType.PROCESS_APPLICATION)
                .buildSystem(BuildSystem.MAVEN)
                .build();

        String readme = readZipEntry(engine.generate(config), "README.md");

        assertTrue(readme.contains("chmod +x"), "README should mention chmod +x");
        assertTrue(readme.contains("mvnw"), "README should reference mvnw");
        assertTrue(readme.contains("./mvnw"), "README build commands should use ./mvnw");
    }

    @ParameterizedTest(name = "README uses wrapper commands — {0}")
    @MethodSource("gradleBuildSystems")
    void readme_contains_chmod_instruction_for_gradle(BuildSystem buildSystem) throws Exception {
        var config = ProjectConfig.builder()
                .groupId("com.example")
                .artifactId("my-process")
                .projectName("My Process")
                .projectType(ProjectType.PROCESS_APPLICATION)
                .buildSystem(buildSystem)
                .build();

        String readme = readZipEntry(engine.generate(config), "README.md");

        assertTrue(readme.contains("chmod +x"), "README should mention chmod +x");
        assertTrue(readme.contains("gradlew"), "README should reference gradlew");
        assertTrue(readme.contains("./gradlew"), "README build commands should use ./gradlew");
    }

    private static List<String> listZipEntries(byte[] zip) throws Exception {
        var entries = new ArrayList<String>();
        try (var zis = new ZipInputStream(new ByteArrayInputStream(zip))) {
            var entry = zis.getNextEntry();
            while (entry != null) {
                entries.add(entry.getName());
                entry = zis.getNextEntry();
            }
        }
        return entries;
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
        fail("ZIP entry not found: " + path);
        return "";
    }
}
