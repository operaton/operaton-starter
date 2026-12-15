package org.operaton.dev.starter.templates;

import org.junit.jupiter.api.Test;
import org.operaton.dev.starter.templates.model.MavenDependency;
import org.operaton.dev.starter.templates.model.ProjectConfig;

import java.util.ArrayList;
import java.util.List;
import java.util.stream.IntStream;

import static org.junit.jupiter.api.Assertions.*;

/** Duplicate, conflict and size rules for {@link ProjectConfig#dependencies()}. */
class ProjectConfigDependenciesTest {

    private static ProjectConfig.Builder base() {
        return ProjectConfig.builder()
                .groupId("com.example")
                .artifactId("my-process")
                .projectName("My Process");
    }

    private static MavenDependency dep(String value) {
        return MavenDependency.parse(value);
    }

    @Test
    void defaults_to_empty() {
        assertEquals(List.of(), base().build().dependencies());
        assertEquals(List.of(), base().dependencies(null).build().dependencies());
    }

    @Test
    void keeps_request_order() {
        var config = base().dependencies(List.of(dep("z:z:1"), dep("a:a:1"), dep("m:m:1"))).build();

        assertEquals(List.of(dep("z:z:1"), dep("a:a:1"), dep("m:m:1")), config.dependencies());
    }

    @Test
    void drops_exact_duplicates_keeping_first_position() {
        var config = base().dependencies(List.of(
                dep("a:a:1"), dep("b:b:1"), dep("a:a:1"), dep("c:c:1"), dep("b:b:1"))).build();

        assertEquals(List.of(dep("a:a:1"), dep("b:b:1"), dep("c:c:1")), config.dependencies());
    }

    @Test
    void rejects_same_coordinates_with_two_versions() {
        var builder = base().dependencies(List.of(dep("org.x:lib:1.0"), dep("org.y:other:1"), dep("org.x:lib:2.0")));

        var e = assertThrows(IllegalStateException.class, builder::build);
        assertEquals("dependency org.x:lib requested with two versions: 1.0 and 2.0", e.getMessage());
    }

    @Test
    void accepts_thirty_and_rejects_thirty_one() {
        List<MavenDependency> thirty = IntStream.range(0, ProjectConfig.MAX_DEPENDENCIES)
                .mapToObj(i -> dep("g:a" + i + ":1")).toList();
        assertEquals(30, base().dependencies(thirty).build().dependencies().size());

        var thirtyOne = new ArrayList<>(thirty);
        thirtyOne.add(dep("g:extra:1"));
        var e = assertThrows(IllegalStateException.class, () -> base().dependencies(thirtyOne).build());
        assertTrue(e.getMessage().contains("30"), e.getMessage());
    }

    @Test
    void duplicates_count_against_the_limit_like_openapi_max_items() {
        var list = new ArrayList<MavenDependency>();
        IntStream.range(0, ProjectConfig.MAX_DEPENDENCIES).forEach(i -> list.add(dep("g:a" + i + ":1")));
        list.add(dep("g:a0:1"));

        var e = assertThrows(IllegalStateException.class, () -> base().dependencies(list).build());
        assertTrue(e.getMessage().contains("got 31"), e.getMessage());
    }

    @Test
    void rejects_null_entry() {
        var list = new ArrayList<MavenDependency>();
        list.add(null);
        assertThrows(IllegalStateException.class, () -> base().dependencies(list).build());
    }

    @Test
    void list_is_immutable_and_detached_from_the_input() {
        var input = new ArrayList<>(List.of(dep("a:a:1")));
        var config = base().dependencies(input).build();
        input.add(dep("b:b:1"));

        assertEquals(List.of(dep("a:a:1")), config.dependencies());
        assertThrows(UnsupportedOperationException.class, () -> config.dependencies().add(dep("c:c:1")));
    }

    @Test
    void generator_defaults_keep_dependencies() {
        var config = base().dependencies(List.of(dep("a:a:1"), dep("b:b:2"))).build()
                .withGeneratorDefaults("9.9.9", "https://repo.example.com/maven");

        assertEquals(List.of(dep("a:a:1"), dep("b:b:2")), config.dependencies());
    }

    @Test
    void direct_construction_applies_the_same_dependency_rules() {
        ProjectConfig c = base().build();
        var reserved = List.of(dep("com.h2database:h2:2.0"));
        var e = assertThrows(IllegalStateException.class, () -> new ProjectConfig(
                c.groupId(), c.artifactId(), c.projectName(), c.version(), c.projectType(),
                c.buildSystem(), c.javaVersion(), c.deploymentTarget(), c.dependencyUpdater(),
                c.dockerCompose(), c.githubActions(), c.operatonVersionOverride(),
                c.mavenRegistryUrl(), c.serverPort(), reserved));
        assertTrue(e.getMessage().contains("com.h2database:h2"), e.getMessage());
    }
}
