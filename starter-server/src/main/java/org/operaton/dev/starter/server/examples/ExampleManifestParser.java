package org.operaton.dev.starter.server.examples;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import org.yaml.snakeyaml.DumperOptions;
import org.yaml.snakeyaml.LoaderOptions;
import org.yaml.snakeyaml.Yaml;
import org.yaml.snakeyaml.constructor.SafeConstructor;
import org.yaml.snakeyaml.error.YAMLException;
import org.yaml.snakeyaml.nodes.Tag;
import org.yaml.snakeyaml.representer.Representer;
import org.yaml.snakeyaml.resolver.Resolver;

import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/**
 * Parses and validates manifest YAML files using SnakeYAML's SafeConstructor.
 *
 * <p>Key safety properties:
 * <ul>
 *   <li>Uses {@link SafeConstructor} to prevent arbitrary class instantiation</li>
 *   <li>Sets {@code codePointLimit} to 256 KB to prevent DOS attacks</li>
 *   <li>Validates {@code apiVersion}, example paths, and manifest size</li>
 *   <li>Silently ignores unknown fields</li>
 * </ul>
 */
@Component
public class ExampleManifestParser {
    private static final Logger log = LoggerFactory.getLogger(ExampleManifestParser.class);
    private static final int CODE_POINT_LIMIT = 256 * 1024; // 256 KB
    private static final java.util.Set<String> KINDS = java.util.Set.of("example", "connector", "plugin", "client-sdk");
    private static final java.util.Set<String> COORDINATE_TYPES = java.util.Set.of("maven", "npm", "pypi", "crates", "go");
    /** Maximum number of {@code include:} entries honoured per descriptor. */
    static final int MAX_INCLUDES = 500;
    private static final String REQUIRED_API_VERSION_PREFIX = "operaton-starter/v1";

    /**
     * A YAML loader that keeps floats and timestamps as strings: every manifest value is text, and
     * {@code compatibility: [2.0, 2.10]} must not turn 2.10 into 2.1, nor {@code lastUpdated: 2026-06-10}
     * into a {@code java.util.Date}.
     */
    static Yaml newYaml(LoaderOptions loaderOptions) {
        return new Yaml(new SafeConstructor(loaderOptions), new Representer(new DumperOptions()),
                new DumperOptions(), loaderOptions, new TextScalarResolver());
    }

    /** SnakeYAML's default resolver without the float and timestamp implicit types. */
    private static final class TextScalarResolver extends Resolver {
        @Override
        protected void addImplicitResolvers() {
            addImplicitResolver(Tag.BOOL, BOOL, "yYnNtTfFoO", 10);
            addImplicitResolver(Tag.INT, INT, "-+0123456789");
            addImplicitResolver(Tag.MERGE, MERGE, "<", 10);
            addImplicitResolver(Tag.NULL, NULL, "~nN\0", 10);
            addImplicitResolver(Tag.NULL, EMPTY, null, 10);
        }
    }

    /**
     * Parses a manifest from raw YAML bytes.
     *
     * @param manifestBytes the YAML content as bytes
     * @param sourceRepo the source repository token (e.g., "owner/repo" or "owner/repo@ref")
     * @param sourceRepoSha the commit SHA or ref identifier
     * @return a validated ParsedManifest
     * @throws ManifestRejected if validation fails
     */
    public ParsedManifest parse(byte[] manifestBytes, String sourceRepo, String sourceRepoSha)
            throws ManifestRejected {
        try {
            // Check manifest size before parsing
            if (manifestBytes.length > CODE_POINT_LIMIT) {
                throw new ManifestRejected("manifest-too-large");
            }

            LoaderOptions loaderOptions = new LoaderOptions();
            loaderOptions.setCodePointLimit(CODE_POINT_LIMIT);

            Yaml yaml = newYaml(loaderOptions);
            String manifestContent = new String(manifestBytes, StandardCharsets.UTF_8);

            @SuppressWarnings("unchecked")
            Map<String, Object> parsed = yaml.load(manifestContent);

            if (parsed == null) {
                parsed = new java.util.HashMap<>();
            }

            // Validate apiVersion
            Object apiVersionObj = parsed.get("apiVersion");
            if (apiVersionObj == null) {
                throw new ManifestRejected("api-version");
            }
            String apiVersion = apiVersionObj.toString();
            if (!apiVersion.startsWith(REQUIRED_API_VERSION_PREFIX)) {
                throw new ManifestRejected("api-version");
            }

            // Parse examples
            List<ParsedManifest.Example> examples = new ArrayList<>();
            List<ParsedManifest.Include> includes = new ArrayList<>();
            boolean includeCapLogged = false;
            // "examples" entries default to kind=example; "extensions" entries must declare a kind.
            // Lists are processed in the order the keys appear in the file (SnakeYAML keeps document order).
            for (String listKey : parsed.keySet().stream().map(String::valueOf)
                    .filter(k -> "examples".equals(k) || "extensions".equals(k)).toList()) {
                boolean kindRequired = "extensions".equals(listKey);
                if (parsed.get(listKey) instanceof List<?> entries) {
                    for (Object ex : entries) {
                        if (ex instanceof Map<?, ?> exMap) {
                            if (exMap.containsKey("include")) {
                                Object includeValue = exMap.get("include");
                                if (includeValue == null) {
                                    throw new ManifestRejected("path-unsafe");
                                }
                                String includePath = includeValue.toString();
                                validatePath(includePath);
                                if (includes.size() >= MAX_INCLUDES) {
                                    if (!includeCapLogged) {
                                        log.warn("Descriptor in {} has more than {} include entries; ignoring the rest",
                                                sourceRepo, MAX_INCLUDES);
                                        includeCapLogged = true;
                                    }
                                    continue;
                                }
                                if (exMap.size() > 1) {
                                    log.warn("Include '{}' in {} has keys besides 'include' ({}); they are ignored",
                                            includePath, sourceRepo,
                                            exMap.keySet().stream().map(String::valueOf)
                                                    .filter(k -> !"include".equals(k)).sorted().toList());
                                }
                                // Remember the position among the inline entries so declared order is kept.
                                includes.add(new ParsedManifest.Include(includePath, kindRequired, examples.size()));
                                continue;
                            }
                            try {
                                @SuppressWarnings("unchecked")
                                Map<String, Object> exampleMap = (Map<String, Object>) exMap;
                                ParsedManifest.Example example = parseExample(exampleMap, sourceRepo, kindRequired);
                                if (example != null) {
                                    examples.add(example);
                                }
                            } catch (ManifestRejected e) {
                                throw e;
                            } catch (Exception e) {
                                throw new ManifestRejected("invalid-example", e);
                            }
                        }
                    }
                }
            }

            return new ParsedManifest(apiVersion, examples, sourceRepo, sourceRepoSha, includes);
        } catch (ManifestRejected e) {
            throw e;
        } catch (YAMLException e) {
            throw new ManifestRejected("malformed-yaml", e);
        } catch (Exception e) {
            throw new ManifestRejected("parse-error", e);
        }
    }

    /**
     * Parses an included file: ONE entry mapping with the regular entry schema and no apiVersion.
     * The entry's {@code path} is returned as written (validated, not resolved); the caller resolves it
     * relative to the included file's directory.
     *
     * @param bytes the included file content
     * @param sourceRepo source repo token for logging context
     * @param kindRequired true when included from {@code extensions:}, false from {@code examples:}
     * @return the parsed entry, never null
     * @throws ManifestRejected if the file is too large, malformed, nested-include, unsafe or an invalid entry
     */
    public ParsedManifest.Example parseIncluded(byte[] bytes, String sourceRepo, boolean kindRequired)
            throws ManifestRejected {
        if (bytes.length > CODE_POINT_LIMIT) {
            throw new ManifestRejected("manifest-too-large");
        }
        try {
            LoaderOptions loaderOptions = new LoaderOptions();
            loaderOptions.setCodePointLimit(CODE_POINT_LIMIT);
            Object parsed = newYaml(loaderOptions)
                    .load(new String(bytes, StandardCharsets.UTF_8));
            if (!(parsed instanceof Map<?, ?> map)) {
                throw new ManifestRejected("invalid-entry");
            }
            if (map.containsKey("include")) {
                throw new ManifestRejected("nested-include");
            }
            @SuppressWarnings("unchecked")
            Map<String, Object> entryMap = (Map<String, Object>) map;
            ParsedManifest.Example example = parseExample(entryMap, sourceRepo, kindRequired);
            if (example == null) {
                throw new ManifestRejected("invalid-entry");
            }
            return example;
        } catch (ManifestRejected e) {
            throw e;
        } catch (YAMLException e) {
            throw new ManifestRejected("malformed-yaml", e);
        } catch (Exception e) {
            throw new ManifestRejected("parse-error", e);
        }
    }

    /**
     * Parses a single example entry from the manifest.
     * Returns null if required fields (id, title, shortDescription) are missing — caller skips those entries.
     *
     * @param exampleMap the example map
     * @param sourceRepo source repo token for logging context
     * @return a parsed Example, or null if required fields are absent
     * @throws ManifestRejected if path validation fails
     */
    private ParsedManifest.Example parseExample(Map<String, Object> exampleMap, String sourceRepo, boolean kindRequired)
            throws ManifestRejected {
        String id = getStringValue(exampleMap, "id", "");
        String title = getStringValue(exampleMap, "title", "");
        String shortDescription = getStringValue(exampleMap, "shortDescription", "");
        String path = getStringValue(exampleMap, "path", null);

        // Validate required fields
        if (id.isEmpty() || title.isEmpty() || shortDescription.isEmpty()) {
            log.warn("Skipping example in {} with missing required fields: id='{}', title='{}', shortDescription='{}'",
                    sourceRepo, id, title, shortDescription.isEmpty() ? "" : "<present>");
            return null;
        }

        String kind = getStringValue(exampleMap, "kind", kindRequired ? "" : ParsedManifest.Example.DEFAULT_KIND);
        if (!KINDS.contains(kind)) {
            log.warn("Skipping entry '{}' in {} with missing or unknown kind '{}'", id, sourceRepo, kind);
            return null;
        }

        // Validate path only when explicitly provided
        if (path != null) {
            validatePath(path);
        }

        List<ParsedManifest.Tag> tags = parseTags(exampleMap);

        String icon = getStringValue(exampleMap, "icon", null);
        String longDescription = getStringValue(exampleMap, "longDescription", null);
        String buildSystem = getStringValue(exampleMap, "buildSystem", null);
        String runtime = getStringValue(exampleMap, "runtime", null);
        String operatonVersion = getStringValue(exampleMap, "operatonVersion", null);
        String javaVersion = getStringValue(exampleMap, "javaVersion", null);
        String complexity = getStringValue(exampleMap, "complexity", null);
        List<String> integrations = getStringList(exampleMap, "integrations");
        List<String> bpmnConcepts = getStringList(exampleMap, "bpmnConcepts");
        String requires = getStringValue(exampleMap, "requires", null);
        List<ParsedManifest.Example.Author> authors = parseAuthors(exampleMap);
        String license = getStringValue(exampleMap, "license", null);
        String documentationUrl = getStringValue(exampleMap, "documentationUrl", null);
        String demoVideoUrl = getStringValue(exampleMap, "demoVideoUrl", null);
        List<String> screenshots = getStringList(exampleMap, "screenshots");
        String lastUpdated = getStringValue(exampleMap, "lastUpdated", null);

        return new ParsedManifest.Example(id, title, shortDescription, path, tags,
                icon, longDescription, buildSystem, runtime, operatonVersion, javaVersion,
                complexity, integrations, bpmnConcepts, requires, authors,
                license, documentationUrl, demoVideoUrl, screenshots, lastUpdated, kind,
                parseCoordinates(exampleMap, id, sourceRepo),
                parseCompatibility(exampleMap, id, sourceRepo),
                parseTechnologies(exampleMap, id, sourceRepo));
    }

    /**
     * Validates an example path to prevent traversal attacks.
     *
     * @param path the path to validate
     * @throws ManifestRejected if path is unsafe
     */
    private void validatePath(String path) throws ManifestRejected {
        // path is guaranteed non-null here (caller checks)
        if (path.isBlank()) {
            throw new ManifestRejected("path-unsafe");
        }
        if (path.startsWith("/")) {
            throw new ManifestRejected("path-unsafe");
        }
        if (path.contains("..")) {
            throw new ManifestRejected("path-unsafe");
        }
        for (int i = 0; i < path.length(); i++) {
            char c = path.charAt(i);
            // NUL and other control characters, plus characters that change the meaning of a URL path.
            if (Character.isISOControl(c) || c == '%' || c == '?' || c == '#' || c == '\\') {
                throw new ManifestRejected("path-unsafe");
            }
        }
    }

    /**
     * Safely extracts a string value from a map.
     *
     * @param map the map to extract from
     * @param key the key to extract
     * @param defaultValue the default value if key is missing
     * @return the string value or default
     */
    private String getStringValue(Map<String, Object> map, String key, String defaultValue) {
        Object value = map.get(key);
        if (value == null) {
            return defaultValue;
        }
        return value.toString();
    }

    /**
     * Extracts a list of strings from a map value.
     */
    private List<String> getStringList(Map<String, Object> map, String key) {
        Object value = map.get(key);
        if (value instanceof List<?> list) {
            return list.stream().map(Object::toString).toList();
        }
        return List.of();
    }

    /**
     * Parses the tags field — supports both a list of strings and a list of maps with label/category.
     * Prioritizes the map form (extracts both label and category).
     */
    private List<ParsedManifest.Tag> parseTags(Map<String, Object> exampleMap) {
        Object tagsObj = exampleMap.get("tags");
        if (!(tagsObj instanceof List<?> tagsList)) {
            return List.of();
        }
        List<ParsedManifest.Tag> result = new ArrayList<>();
        for (Object tag : tagsList) {
            if (tag instanceof Map<?, ?> tagMap) {
                Object label = tagMap.get("label");
                Object category = tagMap.get("category");
                if (label != null) {
                    result.add(new ParsedManifest.Tag(
                            label.toString(),
                            category != null ? category.toString() : null
                    ));
                }
            } else if (tag != null) {
                result.add(new ParsedManifest.Tag(tag.toString(), null));
            }
        }
        return result;
    }

    private static final java.util.regex.Pattern MINOR_VERSION = java.util.regex.Pattern.compile("^[0-9]+\\.[0-9]+$");

    /**
     * Parses {@code compatibility}: a list of Operaton minor versions ({@code x.y}). A value that is not a list,
     * or an entry that is not a minor version, is dropped with a warning.
     */
    private List<String> parseCompatibility(Map<String, Object> exampleMap, String id, String sourceRepo) {
        Object value = exampleMap.get("compatibility");
        if (value == null) {
            return List.of();
        }
        if (!(value instanceof List<?> list)) {
            log.warn("Ignoring compatibility of '{}' in {}: not a list of minor versions: {}", id, sourceRepo, value);
            return List.of();
        }
        List<String> result = new ArrayList<>();
        for (Object item : list) {
            if (item != null && MINOR_VERSION.matcher(item.toString()).matches()) {
                result.add(item.toString());
            } else {
                log.warn("Dropping compatibility entry of '{}' in {}: not a minor version (x.y): {}", id, sourceRepo, item);
            }
        }
        return result;
    }

    /**
     * Parses {@code technologies}: a list of maps with a required {@code name} and an optional
     * {@code version}. An entry that is not a map or has no name is dropped with a warning.
     */
    private List<ParsedManifest.Technology> parseTechnologies(Map<String, Object> exampleMap, String id, String sourceRepo) {
        Object value = exampleMap.get("technologies");
        if (value == null) {
            return List.of();
        }
        if (!(value instanceof List<?> list)) {
            log.warn("Ignoring technologies of '{}' in {}: not a list", id, sourceRepo);
            return List.of();
        }
        List<ParsedManifest.Technology> result = new ArrayList<>();
        for (Object item : list) {
            if (item instanceof Map<?, ?> map && map.get("name") != null && !map.get("name").toString().isBlank()) {
                Object version = map.get("version");
                result.add(new ParsedManifest.Technology(map.get("name").toString(),
                        version == null ? null : version.toString()));
            } else {
                log.warn("Dropping technology of '{}' in {} without a name: {}", id, sourceRepo, item);
            }
        }
        return result;
    }

    /**
     * Parses install coordinates. A {@code maven} coordinate may give {@code groupId} + {@code artifactId}
     * instead of {@code name}; both are normalised to {@code groupId:artifactId}. Dropped (with a warning):
     * unknown type, no name, incomplete groupId/artifactId, or a name that disagrees with them.
     */
    private List<ParsedManifest.Coordinate> parseCoordinates(Map<String, Object> exampleMap, String id, String sourceRepo) {
        if (!(exampleMap.get("coordinates") instanceof List<?> list)) {
            return List.of();
        }
        List<ParsedManifest.Coordinate> result = new ArrayList<>();
        for (Object c : list) {
            if (!(c instanceof Map<?, ?> m)) {
                log.warn("Dropping non-mapping coordinate of entry '{}' in {}", id, sourceRepo);
                continue;
            }
            Object typeObj = m.get("type");
            if (typeObj == null || !COORDINATE_TYPES.contains(typeObj.toString())) {
                log.warn("Dropping coordinate of entry '{}' in {} with missing or unknown type '{}'", id, sourceRepo, typeObj);
                continue;
            }
            String type = typeObj.toString();
            String name = m.get("name") != null ? m.get("name").toString() : null;
            if ("maven".equals(type) && (m.get("groupId") != null || m.get("artifactId") != null)) {
                String groupId = m.get("groupId") != null ? m.get("groupId").toString().trim() : "";
                String artifactId = m.get("artifactId") != null ? m.get("artifactId").toString().trim() : "";
                if (groupId.isEmpty() || artifactId.isEmpty()) {
                    log.warn("Dropping maven coordinate of entry '{}' in {}: groupId and artifactId must both be given",
                            id, sourceRepo);
                    continue;
                }
                String composed = groupId + ":" + artifactId;
                if (name != null && !name.equals(composed)) {
                    log.warn("Dropping maven coordinate of entry '{}' in {}: name '{}' disagrees with groupId/artifactId '{}'",
                            id, sourceRepo, name, composed);
                    continue;
                }
                name = composed;
            }
            if (name == null) {
                log.warn("Dropping {} coordinate of entry '{}' in {} without a name", type, id, sourceRepo);
                continue;
            }
            result.add(new ParsedManifest.Coordinate(type, name,
                    m.get("label") != null ? m.get("label").toString() : null,
                    m.get("version") != null ? m.get("version").toString() : null));
        }
        return result;
    }

    /**
     * Parses the authors field — a list of maps with name and optional url.
     */
    private List<ParsedManifest.Example.Author> parseAuthors(Map<String, Object> exampleMap) {
        Object authorsObj = exampleMap.get("authors");
        if (!(authorsObj instanceof List<?> authorsList)) {
            return List.of();
        }
        List<ParsedManifest.Example.Author> result = new ArrayList<>();
        for (Object author : authorsList) {
            if (author instanceof Map<?, ?> authorMap) {
                Object name = authorMap.get("name");
                Object url = authorMap.get("url");
                if (name != null) {
                    result.add(new ParsedManifest.Example.Author(
                            name.toString(),
                            url != null ? url.toString() : null
                    ));
                }
            }
        }
        return result;
    }
}
