package org.operaton.dev.starter.templates.model;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.operaton.dev.starter.templates.engine.GenerationEngine;

import java.io.ByteArrayInputStream;
import java.nio.file.Path;
import java.util.HashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.zip.ZipInputStream;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * A process archive gets no Docker files: the compact constructor is the one chokepoint, so
 * every construction path (builder, direct record construction, withGeneratorDefaults) must
 * normalise dockerCompose to false for it and leave other project types untouched.
 */
class ProjectConfigDockerNormalizationTest {

    private static ProjectConfig direct(ProjectType type, boolean dockerCompose) {
        return new ProjectConfig("com.example", "my-project", "My Project", "1.0.0",
                type, BuildSystem.MAVEN, 21,
                type == ProjectType.PROCESS_ARCHIVE ? Optional.of(DeploymentTarget.TOMCAT) : Optional.empty(),
                null, dockerCompose, false, null, null, 8080, List.of());
    }

    @Test
    void direct_construction_of_an_archive_drops_dockerCompose() {
        assertFalse(direct(ProjectType.PROCESS_ARCHIVE, true).dockerCompose());
    }

    @Test
    void builder_of_an_archive_drops_dockerCompose() {
        var config = ProjectConfig.builder().groupId("com.example").artifactId("my-project")
                .projectName("My Project").projectType(ProjectType.PROCESS_ARCHIVE)
                .deploymentTarget(DeploymentTarget.STANDALONE_ENGINE).dockerCompose(true).build();
        assertFalse(config.dockerCompose());
    }

    @Test
    void withGeneratorDefaults_keeps_an_archive_without_dockerCompose() {
        var config = direct(ProjectType.PROCESS_ARCHIVE, true).withGeneratorDefaults("2.1.0", null);
        assertFalse(config.dockerCompose());
    }

    @ParameterizedTest
    @EnumSource(value = ProjectType.class, names = {"PROCESS_APPLICATION", "DMN_PROJECT"})
    void other_project_types_keep_dockerCompose_both_ways(ProjectType type) {
        assertTrue(direct(type, true).dockerCompose());
        assertTrue(direct(type, true).withGeneratorDefaults("2.1.0", null).dockerCompose());
        assertFalse(direct(type, false).dockerCompose());
    }

    @ParameterizedTest
    @EnumSource(BuildSystem.class)
    void an_archive_zip_has_no_docker_entries_even_when_requested(BuildSystem buildSystem) throws Exception {
        var config = ProjectConfig.builder().groupId("com.example").artifactId("my-project")
                .projectName("My Project").projectType(ProjectType.PROCESS_ARCHIVE).buildSystem(buildSystem)
                .deploymentTarget(DeploymentTarget.TOMCAT).dockerCompose(true).build();
        Set<String> names = new HashSet<>();
        try (var zis = new ZipInputStream(new ByteArrayInputStream(
                new GenerationEngine(Path.of("src/main/jte")).generate(config)))) {
            for (var e = zis.getNextEntry(); e != null; e = zis.getNextEntry()) {
                names.add(e.getName());
            }
        }
        assertFalse(names.contains("Dockerfile"), names.toString());
        assertFalse(names.contains("docker-compose.yml"), names.toString());
    }
}
