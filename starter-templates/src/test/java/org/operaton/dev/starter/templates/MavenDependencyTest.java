package org.operaton.dev.starter.templates;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.operaton.dev.starter.templates.model.MavenDependency;

import java.util.stream.Stream;

import static org.junit.jupiter.api.Assertions.*;

/**
 * {@link MavenDependency#parse(String)} is the single validating chokepoint that keeps
 * user-supplied coordinates from breaking out of XML, Groovy and Kotlin strings in build files.
 */
class MavenDependencyTest {

    static Stream<Arguments> validCoordinates() {
        return Stream.of(
                Arguments.of("org.example:lib:1.0.0", "org.example", "lib", "1.0.0"),
                Arguments.of("org.example:lib:1.0.0-RC1", "org.example", "lib", "1.0.0-RC1"),
                Arguments.of("io.github.kthoms.operaton.connector.amqp:amqp-connector-spring-boot-starter:0.1.0",
                        "io.github.kthoms.operaton.connector.amqp", "amqp-connector-spring-boot-starter", "0.1.0"),
                Arguments.of("a_b.C-9:x_Y.z-1:1_2.3-SNAPSHOT", "a_b.C-9", "x_Y.z-1", "1_2.3-SNAPSHOT")
        );
    }

    @ParameterizedTest(name = "valid: {0}")
    @MethodSource("validCoordinates")
    void parses_valid_coordinates(String value, String groupId, String artifactId, String version) {
        var dependency = MavenDependency.parse(value);

        assertEquals(groupId, dependency.groupId());
        assertEquals(artifactId, dependency.artifactId());
        assertEquals(version, dependency.version());
        assertEquals(groupId + ":" + artifactId, dependency.coordinates());
        assertEquals(value, dependency.toString());
    }

    @ParameterizedTest(name = "invalid: [{0}]")
    @ValueSource(strings = {
            "org.example:lib",                 // missing version
            "org.example:lib:",                // empty version
            "org.example:lib:1.0:jar",         // four parts
            ":lib:1.0",                        // empty groupId
            "org.example::1.0",                // empty artifactId
            "",                                // empty
            "org.example:lib<x:1.0",           // XML tag
            "org.example:lib:1.0\"",           // double quote
            "org.example:lib:1.0'",            // single quote
            "org.example:lib:${evil}",         // Groovy/Kotlin interpolation
            "org.example:lib:1.0$",            // dollar
            "org.example:lib:{1.0}",           // brace
            "org.example:lib:1.0 2",           // space
            "org.example:lib:1.0\n",           // trailing newline
            "org.exa\nmple:lib:1.0",           // embedded newline
            "org.example:lib+x:1.0",           // '+' in artifactId
            "org.example:lib:1.+",             // Gradle dynamic version, literal in Maven
            "org.example:lib:2.0+build",       // '+' in version
            "org.example:lib:+",               // Gradle "latest"
            "org.example:lib:1.0&amp;"         // entity
    })
    void rejects_invalid_coordinates_naming_the_value(String value) {
        var e = assertThrows(IllegalArgumentException.class, () -> MavenDependency.parse(value));
        assertTrue(e.getMessage().contains(value),
                "message should name the offending value, was: " + e.getMessage());
    }

    @Test
    void rejects_null() {
        assertThrows(IllegalArgumentException.class, () -> MavenDependency.parse(null));
    }

    @Test
    void canonical_constructor_validates_every_part() {
        assertThrows(IllegalArgumentException.class, () -> new MavenDependency("g<", "a", "1"));
        assertThrows(IllegalArgumentException.class, () -> new MavenDependency("g", "a'", "1"));
        assertThrows(IllegalArgumentException.class, () -> new MavenDependency("g", "a", "1\""));
        assertThrows(IllegalArgumentException.class, () -> new MavenDependency(null, "a", "1"));
        assertThrows(IllegalArgumentException.class, () -> new MavenDependency("g", "", "1"));
        assertThrows(IllegalArgumentException.class, () -> new MavenDependency("g", "a", null));
    }
}
