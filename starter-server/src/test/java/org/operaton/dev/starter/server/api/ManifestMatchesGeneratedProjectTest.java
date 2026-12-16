package org.operaton.dev.starter.server.api;

import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;
import org.operaton.dev.starter.server.model.TemplateManifestEntry;
import org.operaton.dev.starter.templates.engine.GenerationEngine;
import org.operaton.dev.starter.templates.model.BuildSystem;
import org.operaton.dev.starter.templates.model.DependencyUpdater;
import org.operaton.dev.starter.templates.model.DeploymentTarget;
import org.operaton.dev.starter.templates.model.ProjectConfig;
import org.operaton.dev.starter.templates.model.ProjectType;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;

import java.io.ByteArrayInputStream;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.stream.Stream;
import java.util.zip.ZipInputStream;

import static org.junit.jupiter.api.Assertions.assertEquals;

/**
 * The file tree the UI previews from {@code /api/v1/metadata} lists exactly the files the
 * generator writes, for every project type × build system × deployment target with every
 * optional extra switched on (build wrappers aside: the manifest does not list them).
 */
@SpringBootTest
class ManifestMatchesGeneratedProjectTest {

    @Autowired
    private MetadataController metadataController;

    @Autowired
    private GenerationEngine engine;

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

    @ParameterizedTest(name = "{0} x {1} x {2}")
    @MethodSource("allCombinations")
    void manifest_lists_every_generated_file(ProjectType type, BuildSystem buildSystem,
                                             DeploymentTarget target) throws Exception {
        var builder = ProjectConfig.builder()
                .groupId("com.example")
                .artifactId("my-project")
                .projectName("My Project")
                .projectType(type)
                .buildSystem(buildSystem)
                .dependencyUpdater(DependencyUpdater.RENOVATE)
                .dockerCompose(true)
                .githubActions(true);
        if (target != null) {
            builder.deploymentTarget(target);
        }
        var config = builder.build();

        Set<String> generated = new TreeSet<>();
        try (var zis = new ZipInputStream(new ByteArrayInputStream(engine.generate(config)))) {
            for (var e = zis.getNextEntry(); e != null; e = zis.getNextEntry()) {
                if (!isWrapperFile(e.getName())) {
                    generated.add(e.getName());
                }
            }
        }

        var manifest = metadataController.getMetadata().getProjectTypes().stream()
                .filter(info -> info.getId().equals(type.name()))
                .findFirst()
                .orElseThrow(() -> new AssertionError("no metadata for " + type))
                .getTemplateManifest();
        Map<String, String> values = Map.of(
                "buildSystem", "'" + buildSystem.name() + "'",
                "dependencyUpdater", "'RENOVATE'",
                "dockerCompose", String.valueOf(config.dockerCompose()),
                "githubActions", String.valueOf(config.githubActions()));
        Set<String> listed = new TreeSet<>();
        for (TemplateManifestEntry entry : manifest) {
            if (applies(entry.getCondition(), values)) {
                listed.add(entry.getPath()
                        .replace("{package}", config.packagePath())
                        .replace("{artifactId}", config.artifactId()));
            }
        }

        assertEquals(generated, listed);
    }

    private static boolean isWrapperFile(String path) {
        return path.equals("mvnw") || path.equals("mvnw.cmd") || path.startsWith(".mvn/")
                || path.equals("gradlew") || path.equals("gradlew.bat") || path.startsWith("gradle/wrapper/");
    }

    /** The manifest's conditions are all of the form {@code field == value}. */
    private static boolean applies(String condition, Map<String, String> values) {
        if (condition == null) {
            return true;
        }
        String[] parts = condition.split("==");
        if (parts.length != 2) {
            throw new IllegalStateException("unsupported manifest condition: " + condition);
        }
        String field = parts[0].trim();
        String actual = values.get(field);
        if (actual == null) {
            throw new IllegalStateException("manifest condition on an unknown field: " + condition);
        }
        return actual.equals(parts[1].trim());
    }
}
