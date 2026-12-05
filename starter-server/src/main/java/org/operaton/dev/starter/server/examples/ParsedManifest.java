package org.operaton.dev.starter.server.examples;

import java.util.List;

/**
 * Represents a parsed manifest from an examples repository.
 *
 * <p>Includes computed fields {@code sourceRepo} and {@code sourceRepoSha} that are
 * derived from the parser's input parameters.
 */
public record ParsedManifest(
        String apiVersion,
        List<Example> examples,
        String sourceRepo,
        String sourceRepoSha
) {

    /**
     * Represents a single example within a manifest.
     */
    /**
     * Represents a tag with label and category from the manifest.
     */
    public record Tag(
            String label,
            String category
    ) {}

    /**
     * Install coordinates of an extension: {@code type} is maven, npm, pypi, crates or go;
     * {@code name} is {@code groupId:artifactId} for maven, otherwise the package/module name.
     */
    public record Coordinate(
            String type,
            String name,
            String label,
            String version
    ) {}

    public record Example(
            String id,
            String title,
            String shortDescription,
            String path,
            List<Tag> tags,
            String icon,
            String longDescription,
            String buildSystem,
            String runtime,
            String operatonVersion,
            String javaVersion,
            String complexity,
            List<String> integrations,
            List<String> bpmnConcepts,
            String requires,
            List<Author> authors,
            String license,
            String documentationUrl,
            String demoVideoUrl,
            List<String> screenshots,
            String lastUpdated,
            String kind,
            List<Coordinate> coordinates
    ) {
        /** Kind of a gallery entry: example (default), connector, plugin or client-sdk. */
        public static final String DEFAULT_KIND = "example";

        /** Backwards-compatible constructor for entries without a kind (defaults to example). */
        public Example(String id, String title, String shortDescription, String path, List<Tag> tags,
                String icon, String longDescription, String buildSystem, String runtime,
                String operatonVersion, String javaVersion, String complexity,
                List<String> integrations, List<String> bpmnConcepts, String requires,
                List<Author> authors, String license, String documentationUrl,
                String demoVideoUrl, List<String> screenshots, String lastUpdated) {
            this(id, title, shortDescription, path, tags, icon, longDescription, buildSystem, runtime,
                    operatonVersion, javaVersion, complexity, integrations, bpmnConcepts, requires, authors,
                    license, documentationUrl, demoVideoUrl, screenshots, lastUpdated, DEFAULT_KIND, List.of());
        }

        /**
         * Represents an author of an example.
         */
        public record Author(
                String name,
                String url
        ) {}
    }
}
