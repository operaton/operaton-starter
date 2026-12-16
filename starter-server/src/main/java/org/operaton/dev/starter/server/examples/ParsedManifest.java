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
        String sourceRepoSha,
        List<Include> includes
) {

    /** Backwards-compatible constructor for manifests without includes. */
    public ParsedManifest(String apiVersion, List<Example> examples, String sourceRepo, String sourceRepoSha) {
        this(apiVersion, examples, sourceRepo, sourceRepoSha, List.of());
    }

    /**
     * An unresolved {@code - include: <path>} entry. {@code path} is validated and relative to the
     * including descriptor's directory; {@code kindRequired} is true when it came from {@code extensions:}; {@code position} is the number of
     * inline entries declared before it, so the loader can process entries in declared order.
     */
    public record Include(String path, boolean kindRequired, int position) {

        /** Include that is processed after all inline entries. */
        public Include(String path, boolean kindRequired) {
            this(path, kindRequired, Integer.MAX_VALUE);
        }
    }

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
     * An external technology an extension adapts (e.g. a connector's target system), with the client
     * version it builds against; {@code version} may be null.
     */
    public record Technology(
            String name,
            String version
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
            List<Coordinate> coordinates,
            List<String> operatonVersions,
            List<Technology> technologies
    ) {
        /** Kind of a gallery entry: example (default), connector, plugin or client-sdk. */
        public static final String DEFAULT_KIND = "example";

        /** Constructor for entries without compatibility list and technologies. */
        public Example(String id, String title, String shortDescription, String path, List<Tag> tags,
                String icon, String longDescription, String buildSystem, String runtime,
                String operatonVersion, String javaVersion, String complexity,
                List<String> integrations, List<String> bpmnConcepts, String requires,
                List<Author> authors, String license, String documentationUrl,
                String demoVideoUrl, List<String> screenshots, String lastUpdated, String kind,
                List<Coordinate> coordinates) {
            this(id, title, shortDescription, path, tags, icon, longDescription, buildSystem, runtime,
                    operatonVersion, javaVersion, complexity, integrations, bpmnConcepts, requires, authors,
                    license, documentationUrl, demoVideoUrl, screenshots, lastUpdated, kind, coordinates,
                    List.of(), List.of());
        }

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
