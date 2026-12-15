package org.operaton.dev.starter.templates.model;

import java.util.regex.Pattern;

/**
 * An extra Maven dependency ({@code groupId:artifactId:version}) added to a generated build file
 * with compile scope (Gradle: {@code implementation}).
 *
 * <p>Every instance is validated, so its parts contain only letters, digits and {@code _ . -}.
 * The version deliberately excludes {@code +}: Gradle reads {@code 1.+} as a dynamic version
 * while Maven takes it literally, so one coordinate would resolve differently per build system.
 * The build templates render the parts verbatim into XML, Groovy
 * and Kotlin strings, and this restriction is what keeps them from breaking out of those strings.
 * The character classes match the {@code dependencies} item pattern in {@code openapi.yaml}.
 */
public record MavenDependency(String groupId, String artifactId, String version) {

    private static final Pattern ID_PART = Pattern.compile("[A-Za-z0-9_.\\-]+");

    public MavenDependency {
        requireMatch("groupId", groupId, ID_PART);
        requireMatch("artifactId", artifactId, ID_PART);
        requireMatch("version", version, ID_PART);
    }

    /**
     * Parses {@code groupId:artifactId:version}.
     *
     * @throws IllegalArgumentException when the value is null, does not have exactly three
     *                                  non-empty parts, or a part contains a disallowed character
     */
    public static MavenDependency parse(String value) {
        if (value == null) {
            throw new IllegalArgumentException("dependency must not be null");
        }
        String[] parts = value.split(":", -1);
        if (parts.length != 3) {
            throw new IllegalArgumentException(
                    "dependency '" + value + "' must have the form groupId:artifactId:version");
        }
        try {
            return new MavenDependency(parts[0], parts[1], parts[2]);
        } catch (IllegalArgumentException e) {
            throw new IllegalArgumentException(
                    "dependency '" + value + "' is invalid: " + e.getMessage(), e);
        }
    }

    /** Returns {@code groupId:artifactId}, the identity used to detect version conflicts. */
    public String coordinates() {
        return groupId + ":" + artifactId;
    }

    /** Returns {@code groupId:artifactId:version}. */
    @Override
    public String toString() {
        return groupId + ":" + artifactId + ":" + version;
    }

    private static void requireMatch(String name, String value, Pattern pattern) {
        if (value == null || !pattern.matcher(value).matches()) {
            throw new IllegalArgumentException(
                    name + " '" + value + "' must match " + pattern.pattern());
        }
    }
}
