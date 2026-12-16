package org.operaton.dev.starter.server.examples;

import org.junit.jupiter.api.Test;

import java.nio.charset.StandardCharsets;

import static org.junit.jupiter.api.Assertions.*;

/**
 * Unit tests for {@link ExampleManifestParser}.
 */
class ExampleManifestParserTest {

    private final ExampleManifestParser parser = new ExampleManifestParser();

    @Test
    void testParseValidManifest() throws ManifestRejected {
        String yaml = """
                apiVersion: operaton-starter/v1
                examples:
                  - id: my-example
                    title: My Example
                    shortDescription: A test example
                    path: examples/basic
                    tags:
                      - beginner
                """;

        ParsedManifest manifest = parser.parse(
                yaml.getBytes(StandardCharsets.UTF_8),
                "owner/repo",
                "abc123"
        );

        assertEquals("operaton-starter/v1", manifest.apiVersion());
        assertEquals("owner/repo", manifest.sourceRepo());
        assertEquals("abc123", manifest.sourceRepoSha());
        assertEquals(1, manifest.examples().size());

        ParsedManifest.Example example = manifest.examples().getFirst();
        assertEquals("my-example", example.id());
        assertEquals("My Example", example.title());
        assertEquals("A test example", example.shortDescription());
        assertEquals("examples/basic", example.path());
        assertEquals(1, example.tags().size());
        assertEquals("beginner", example.tags().getFirst().label());
    }

    @Test
    void testParseManifestWithMultipleExamples() throws ManifestRejected {
        String yaml = """
                apiVersion: operaton-starter/v1
                examples:
                  - id: example-1
                    title: Example 1
                    shortDescription: First example
                    path: ex1
                  - id: example-2
                    title: Example 2
                    shortDescription: Second example
                    path: ex2
                    tags:
                      - advanced
                """;

        ParsedManifest manifest = parser.parse(
                yaml.getBytes(StandardCharsets.UTF_8),
                "user/examples",
                "def456"
        );

        assertEquals(2, manifest.examples().size());
        assertEquals("Example 1", manifest.examples().get(0).title());
        assertEquals("Example 2", manifest.examples().get(1).title());
    }

    @Test
    void testParseManifestWithIgnoredUnknownFields() throws ManifestRejected {
        String yaml = """
                apiVersion: operaton-starter/v1
                unknownField: should be ignored
                examples:
                  - id: example
                    title: Example
                    shortDescription: Test
                    path: test
                    unknownExampleField: ignored
                """;

        ParsedManifest manifest = parser.parse(
                yaml.getBytes(StandardCharsets.UTF_8),
                "owner/repo",
                "sha123"
        );

        assertEquals(1, manifest.examples().size());
        // No exception thrown; unknown fields are silently ignored
    }

    @Test
    void testParseManifestTooLarge() {
        byte[] largeContent = new byte[256 * 1024 + 1];
        for (int i = 0; i < largeContent.length; i++) {
            largeContent[i] = 'a';
        }

        ManifestRejected ex = assertThrows(ManifestRejected.class, () ->
                parser.parse(largeContent, "owner/repo", "sha")
        );
        assertEquals("manifest-too-large", ex.getReason());
    }

    @Test
    void testParseMissingApiVersion() {
        String yaml = """
                examples:
                  - name: Example
                    path: test
                """;

        ManifestRejected ex = assertThrows(ManifestRejected.class, () ->
                parser.parse(
                        yaml.getBytes(StandardCharsets.UTF_8),
                        "owner/repo",
                        "sha"
                )
        );
        assertEquals("api-version", ex.getReason());
    }

    @Test
    void testParseBadApiVersion() {
        String yaml = """
                apiVersion: operaton-starter/v2
                examples: []
                """;

        ManifestRejected ex = assertThrows(ManifestRejected.class, () ->
                parser.parse(
                        yaml.getBytes(StandardCharsets.UTF_8),
                        "owner/repo",
                        "sha"
                )
        );
        assertEquals("api-version", ex.getReason());
    }

    @Test
    void testParsePathWithParentTraversal() {
        String yaml = """
                apiVersion: operaton-starter/v1
                examples:
                  - id: bad-example
                    title: Bad Example
                    shortDescription: test
                    path: ../../etc/passwd
                """;

        ManifestRejected ex = assertThrows(ManifestRejected.class, () ->
                parser.parse(
                        yaml.getBytes(StandardCharsets.UTF_8),
                        "owner/repo",
                        "sha"
                )
        );
        assertEquals("path-unsafe", ex.getReason());
    }

    @Test
    void testParsePathWithAbsolutePath() {
        String yaml = """
                apiVersion: operaton-starter/v1
                examples:
                  - id: bad-example
                    title: Bad Example
                    shortDescription: test
                    path: /etc/passwd
                """;

        ManifestRejected ex = assertThrows(ManifestRejected.class, () ->
                parser.parse(
                        yaml.getBytes(StandardCharsets.UTF_8),
                        "owner/repo",
                        "sha"
                )
        );
        assertEquals("path-unsafe", ex.getReason());
    }

    @Test
    void testParsePathWithSpaces() {
        // Paths with spaces are valid
        String yaml = """
                apiVersion: operaton-starter/v1
                examples:
                  - id: example
                    title: Example
                    shortDescription: test
                    path: test file with spaces
                """;

        ParsedManifest manifest = assertDoesNotThrow(() ->
                parser.parse(
                        yaml.getBytes(StandardCharsets.UTF_8),
                        "owner/repo",
                        "sha"
                )
        );
        assertEquals(1, manifest.examples().size());
        assertEquals("test file with spaces", manifest.examples().getFirst().path());
    }

    @Test
    void testParseMalformedYaml() {
        String yaml = """
                apiVersion: operaton-starter/v1
                examples:
                  - name: Example
                    path: test
                  invalid yaml content { [ ]
                """;

        ManifestRejected ex = assertThrows(ManifestRejected.class, () ->
                parser.parse(
                        yaml.getBytes(StandardCharsets.UTF_8),
                        "owner/repo",
                        "sha"
                )
        );
        assertEquals("malformed-yaml", ex.getReason());
    }

    @Test
    void testParseEmptyPath() {
        String yaml = """
                apiVersion: operaton-starter/v1
                examples:
                  - id: example
                    title: Example
                    shortDescription: test
                    path: ''
                """;

        ManifestRejected ex = assertThrows(ManifestRejected.class, () ->
                parser.parse(
                        yaml.getBytes(StandardCharsets.UTF_8),
                        "owner/repo",
                        "sha"
                )
        );
        assertEquals("path-unsafe", ex.getReason());
    }

    @Test
    void testParseSkipsExamplesMissingRequiredFields() throws ManifestRejected {
        String yaml = """
                apiVersion: operaton-starter/v1
                examples:
                  - path: minimal
                """;

        ParsedManifest manifest = parser.parse(
                yaml.getBytes(StandardCharsets.UTF_8),
                "owner/repo",
                "sha"
        );

        // Example missing id/title/shortDescription is skipped, not added
        assertEquals(0, manifest.examples().size());
    }

    @Test
    void testParseExample_pathIsOptional_defaultsToNull() throws ManifestRejected {
        String yaml = """
                apiVersion: operaton-starter/v1
                examples:
                  - id: my-example
                    title: My Example
                    shortDescription: A test example
                """;

        ParsedManifest manifest = parser.parse(
                yaml.getBytes(StandardCharsets.UTF_8), "owner/repo", "abc123");

        ParsedManifest.Example example = manifest.examples().getFirst();
        assertNull(example.path());
    }

    @Test
    void testParseExample_emptyPathIsRejected() {
        String yaml = """
                apiVersion: operaton-starter/v1
                examples:
                  - id: my-example
                    title: My Example
                    shortDescription: A test example
                    path: ""
                """;

        assertThrows(ManifestRejected.class, () ->
                parser.parse(yaml.getBytes(StandardCharsets.UTF_8), "owner/repo", "abc123"));
    }

    @Test
    void examplesDefaultToKindExample() throws ManifestRejected {
        String yaml = """
                apiVersion: operaton-starter/v1
                examples:
                  - { id: a, title: A, shortDescription: d }
                """;
        var m = parser.parse(yaml.getBytes(StandardCharsets.UTF_8), "o/r", "sha");
        assertEquals("example", m.examples().getFirst().kind());
    }

    @Test
    void extensionsListParsesKinds() throws ManifestRejected {
        String yaml = """
                apiVersion: operaton-starter/v1
                extensions:
                  - { id: pdf, kind: connector, title: PDF, shortDescription: d, path: connectors/pdf }
                  - { id: go, kind: client-sdk, title: Go, shortDescription: d, path: clients/go }
                  - { id: nokind, title: X, shortDescription: d }
                  - { id: bad, kind: widget, title: X, shortDescription: d }
                """;
        var m = parser.parse(yaml.getBytes(StandardCharsets.UTF_8), "o/r", "sha");
        assertEquals(2, m.examples().size());
        assertEquals("connector", m.examples().get(0).kind());
        assertEquals("client-sdk", m.examples().get(1).kind());
    }

    @Test
    void coordinatesAreParsedAndInvalidOnesDropped() throws ManifestRejected {
        String yaml = """
                apiVersion: operaton-starter/v1
                extensions:
                  - id: pdf
                    kind: connector
                    title: PDF
                    shortDescription: d
                    coordinates:
                      - { type: maven, name: "g:a" }
                      - { type: maven, name: "g:a-starter", label: "Spring Boot starter", version: "1.0.0" }
                      - { type: rpm, name: "x" }
                      - { type: npm }
                """;
        var c = parser.parse(yaml.getBytes(StandardCharsets.UTF_8), "o/r", "sha").examples().getFirst().coordinates();
        assertEquals(2, c.size());
        assertEquals("g:a", c.get(0).name());
        assertEquals("Spring Boot starter", c.get(1).label());
        assertEquals("1.0.0", c.get(1).version());
    }

    private static final String EXTENSION_ENTRY = """
            id: kafka
            kind: connector
            title: Kafka
            shortDescription: d
            compatibility: [2.0, 2.9, 2.10]
            since: 2.2
            operatonVersion: "2.10"
            javaVersion: 21
            lastUpdated: 2026-06-10
            technologies:
              - { name: "Apache Kafka", version: 4.4 }
              - { name: "Confluent Schema Registry" }
              - { version: "1.0" }
              - "not a map"
            """;

    /** Both YAML loaders (descriptor and included entry) keep version- and date-like scalars as text. */
    private static java.util.stream.Stream<ParsedManifest.Example> extensionEntryViaBothLoaders() throws ManifestRejected {
        var parser = new ExampleManifestParser();
        var descriptor = "apiVersion: operaton-starter/v1\nextensions:\n  - "
                + EXTENSION_ENTRY.strip().replace("\n", "\n    ") + "\n";
        var viaDescriptor = parser.parse(descriptor.getBytes(StandardCharsets.UTF_8), "o/r", "sha").examples().getFirst();
        var viaInclude = parser.parseIncluded(EXTENSION_ENTRY.getBytes(StandardCharsets.UTF_8), "o/r", true);
        return java.util.stream.Stream.of(viaDescriptor, viaInclude);
    }

    @org.junit.jupiter.params.ParameterizedTest
    @org.junit.jupiter.params.provider.MethodSource("extensionEntryViaBothLoaders")
    void compatibilityKeepsMinorVersionsAsWritten(ParsedManifest.Example e) {
        assertEquals(java.util.List.of("2.0", "2.9", "2.10"), e.operatonVersions());
        assertEquals("2.10", e.operatonVersion());
        assertEquals("21", e.javaVersion());
    }

    @org.junit.jupiter.params.ParameterizedTest
    @org.junit.jupiter.params.provider.MethodSource("extensionEntryViaBothLoaders")
    void unquotedLastUpdatedStaysAnIsoDate(ParsedManifest.Example e) {
        assertEquals("2026-06-10", e.lastUpdated());
    }

    @org.junit.jupiter.params.ParameterizedTest
    @org.junit.jupiter.params.provider.MethodSource("extensionEntryViaBothLoaders")
    void technologiesAreParsedAndEntriesWithoutNameDropped(ParsedManifest.Example e) {
        assertEquals(java.util.List.of(
                new ParsedManifest.Technology("Apache Kafka", "4.4"),
                new ParsedManifest.Technology("Confluent Schema Registry", null)), e.technologies());
    }

    @Test
    void entryWithoutCompatibilityOrTechnologiesHasEmptyLists() throws ManifestRejected {
        var e = parseYaml("""
                apiVersion: operaton-starter/v1
                examples:
                  - { id: a, title: A, shortDescription: d, technologies: "Kafka" }
                """).examples().getFirst();
        assertTrue(e.operatonVersions().isEmpty());
        assertTrue(e.technologies().isEmpty());
    }

    @Test
    void compatibilityKeepsOnlyMinorVersionsAndIgnoresAScalar() throws ManifestRejected {
        var m = parseYaml("""
                apiVersion: operaton-starter/v1
                examples:
                  - { id: a, title: A, shortDescription: d, compatibility: [2.0, "2.1.1", latest, 2.2] }
                  - { id: b, title: B, shortDescription: d, compatibility: "2.0 - 2.2" }
                """).examples();
        assertEquals(java.util.List.of("2.0", "2.2"), m.get(0).operatonVersions());
        assertTrue(m.get(1).operatonVersions().isEmpty());
    }

    @Test
    void booleansNullsAndIntegersStillResolve() throws ManifestRejected {
        var e = parseYaml("""
                apiVersion: operaton-starter/v1
                examples:
                  - { id: a, title: A, shortDescription: d, javaVersion: 17, requires: ~, icon: true }
                """).examples().getFirst();
        assertEquals("17", e.javaVersion());
        assertNull(e.requires());
        assertEquals("true", e.icon());
    }

    private ParsedManifest parseYaml(String yaml) throws ManifestRejected {
        return parser.parse(yaml.getBytes(StandardCharsets.UTF_8), "o/r", "sha");
    }

    @Test
    void mavenGroupIdArtifactIdIsNormalisedToName() throws ManifestRejected {
        var c = parseYaml("""
                apiVersion: operaton-starter/v1
                extensions:
                  - id: pdf
                    kind: connector
                    title: PDF
                    shortDescription: d
                    coordinates:
                      - { type: maven, groupId: "io.x.pdf", artifactId: "pdf-connector", version: "1.2.3", label: "Core" }
                      - { type: maven, groupId: "io.x.pdf", artifactId: "pdf-connector", name: "io.x.pdf:pdf-connector" }
                      - { type: maven, name: "g:a" }
                """).examples().getFirst().coordinates();
        assertEquals(3, c.size());
        assertEquals("io.x.pdf:pdf-connector", c.get(0).name());
        assertEquals("1.2.3", c.get(0).version());
        assertEquals("Core", c.get(0).label());
        assertEquals("io.x.pdf:pdf-connector", c.get(1).name());
        assertEquals("g:a", c.get(2).name());
    }

    @Test
    void mavenCoordinateWithMismatchingNameOrIncompleteIdsIsDropped() throws ManifestRejected {
        var c = parseYaml("""
                apiVersion: operaton-starter/v1
                extensions:
                  - id: pdf
                    kind: connector
                    title: PDF
                    shortDescription: d
                    coordinates:
                      - { type: maven, groupId: "g", artifactId: "a", name: "other:thing" }
                      - { type: maven, groupId: "g" }
                      - { type: maven, artifactId: "a" }
                      - { type: npm, name: "kept" }
                """).examples().getFirst().coordinates();
        assertEquals(1, c.size());
        assertEquals("kept", c.getFirst().name());
    }

    @Test
    void includeEntriesAreCollectedWithKindRequirement() throws ManifestRejected {
        var m = parseYaml("""
                apiVersion: operaton-starter/v1
                extensions:
                  - include: connectors/s3/extension.yml
                examples:
                  - include: ex/one/.operaton-starter-entry.yml
                  - id: inline
                    title: T
                    shortDescription: d
                """);
        assertEquals(1, m.examples().size());
        assertEquals(2, m.includes().size());
        // lists are processed in the order they appear in the file; position = inline entries before the include
        assertEquals(new ParsedManifest.Include("connectors/s3/extension.yml", true, 0), m.includes().get(0));
        assertEquals(new ParsedManifest.Include("ex/one/.operaton-starter-entry.yml", false, 0), m.includes().get(1));
    }

    @Test
    void unsafeIncludePathsAreRejectedLikeUnsafePaths() {
        for (String bad : new String[] {"../x.yml", "/abs/x.yml", "a/../x.yml", " ", "a%2e%2e/x.yml", "a?b.yml",
                "a#b.yml", "a\\\\b.yml", "a\\u0007b.yml"}) {
            var e = assertThrows(ManifestRejected.class, () -> parseYaml(
                    "apiVersion: operaton-starter/v1\nextensions:\n  - include: \"" + bad + "\"\n"),
                    "include path: " + bad);
            assertEquals("path-unsafe", e.getReason());
        }
    }

    @Test
    void includesBeyondTheCapAreIgnored() throws ManifestRejected {
        var yaml = new StringBuilder("apiVersion: operaton-starter/v1\nextensions:\n");
        for (int i = 0; i < ExampleManifestParser.MAX_INCLUDES + 5; i++) {
            yaml.append("  - include: e").append(i).append("/extension.yml\n");
        }
        assertEquals(ExampleManifestParser.MAX_INCLUDES, parseYaml(yaml.toString()).includes().size());
    }

    @Test
    void parseIncludedParsesOneEntryWithoutApiVersion() throws ManifestRejected {
        var e = parser.parseIncluded("""
                id: s3
                kind: connector
                title: S3
                shortDescription: d
                path: sub
                coordinates:
                  - { type: maven, groupId: g, artifactId: a }
                """.getBytes(StandardCharsets.UTF_8), "o/r", true);
        assertEquals("s3", e.id());
        assertEquals("connector", e.kind());
        assertEquals("sub", e.path());
        assertEquals("g:a", e.coordinates().getFirst().name());
    }

    @Test
    void parseIncludedKindDefaultsToExampleOnlyWhenNotRequired() throws ManifestRejected {
        byte[] bytes = "id: x\ntitle: T\nshortDescription: d\n".getBytes(StandardCharsets.UTF_8);
        assertEquals("example", parser.parseIncluded(bytes, "o/r", false).kind());
        assertEquals("invalid-entry", assertThrows(ManifestRejected.class,
                () -> parser.parseIncluded(bytes, "o/r", true)).getReason());
    }

    @Test
    void parseIncludedRejectsNestedIncludeUnsafePathInvalidAndOversized() {
        assertEquals("nested-include", assertThrows(ManifestRejected.class, () -> parser.parseIncluded(
                "include: other.yml\n".getBytes(StandardCharsets.UTF_8), "o/r", true)).getReason());
        assertEquals("path-unsafe", assertThrows(ManifestRejected.class, () -> parser.parseIncluded(
                "id: x\ntitle: T\nshortDescription: d\nkind: plugin\npath: ../up\n".getBytes(StandardCharsets.UTF_8),
                "o/r", true)).getReason());
        assertEquals("invalid-entry", assertThrows(ManifestRejected.class, () -> parser.parseIncluded(
                "- a\n- b\n".getBytes(StandardCharsets.UTF_8), "o/r", true)).getReason());
        assertEquals("malformed-yaml", assertThrows(ManifestRejected.class, () -> parser.parseIncluded(
                "id: [unclosed\n".getBytes(StandardCharsets.UTF_8), "o/r", true)).getReason());
        assertEquals("manifest-too-large", assertThrows(ManifestRejected.class, () -> parser.parseIncluded(
                new byte[256 * 1024 + 1], "o/r", true)).getReason());
    }

    @Test
    void unsafeUrlCharactersInEntryPathRejectTheDescriptor() {
        for (String bad : new String[] {"a%2e%2e/x", "a?b", "a#b", "a\\\\b", "a\\u0001b"}) {
            var e = assertThrows(ManifestRejected.class, () -> parseYaml(
                    "apiVersion: operaton-starter/v1\nexamples:\n  - id: x\n    title: T\n    shortDescription: d\n"
                            + "    path: \"" + bad + "\"\n"), "path: " + bad);
            assertEquals("path-unsafe", e.getReason());
        }
    }

    @Test
    void includePositionsFollowDeclaredOrderAcrossInlineEntries() throws ManifestRejected {
        var m = parseYaml("""
                apiVersion: operaton-starter/v1
                extensions:
                  - include: a.yml
                  - { id: i1, kind: plugin, title: T, shortDescription: d }
                  - include: b.yml
                  - { id: i2, kind: plugin, title: T, shortDescription: d }
                  - include: c.yml
                """);
        assertEquals(java.util.List.of(0, 1, 2),
                m.includes().stream().map(ParsedManifest.Include::position).toList());
    }

    private static final String S3_EXTENSION_YML = """
            id: s3
            kind: connector
            title: "S3 Connector"
            shortDescription: "Store, fetch, list, copy, delete and presign objects on S3-compatible storage from BPMN processes."
            icon: "\uD83D\uDD0C"
            buildSystem: maven
            compatibility: [2.0, 2.1, 2.2]
            since: 2.2
            status: incubating
            operatonVersion: "2.2"
            requires: "Operaton 2.0, 2.1, 2.2"
            tags:
              - { label: "Java", category: runtime }
              - { label: "Incubating", category: concept }
            coordinates:
              - { type: maven, groupId: "io.github.kthoms.operaton.connector.s3", artifactId: s3-connector, version: "0.1.0" }
              - { type: maven, groupId: "io.github.kthoms.operaton.connector.s3", artifactId: s3-connector-spring-boot-starter, label: "Spring Boot starter", version: "0.1.0" }
            authors:
              - { name: "Karsten Thoms", url: "https://github.com/kthoms" }
            license: "Apache-2.0"
            documentationUrl: "https://github.com/kthoms/operaton-extensions/blob/develop/connectors/s3/README.md"
            """;

    @Test
    void parseIncludedLoadsTheRealS3ConnectorExtensionFile() throws ManifestRejected {
        var e = parser.parseIncluded(S3_EXTENSION_YML.getBytes(StandardCharsets.UTF_8), "kthoms/operaton-extensions", true);
        assertEquals("s3", e.id());
        assertEquals("connector", e.kind());
        assertNull(e.path(), "path defaults later to the included file's directory");
        assertEquals("maven", e.buildSystem());
        assertEquals("2.2", e.operatonVersion());
        assertEquals(2, e.tags().size());
        assertEquals("runtime", e.tags().get(0).category());
        assertEquals(1, e.authors().size());
        assertEquals(2, e.coordinates().size());
        var first = e.coordinates().get(0);
        assertEquals("maven", first.type());
        assertEquals("io.github.kthoms.operaton.connector.s3:s3-connector", first.name());
        assertEquals("0.1.0", first.version());
        assertNull(first.label());
        var second = e.coordinates().get(1);
        assertEquals("io.github.kthoms.operaton.connector.s3:s3-connector-spring-boot-starter", second.name());
        assertEquals("Spring Boot starter", second.label());
        assertEquals("0.1.0", second.version());
    }

    @Test
    void parseIncludedLoadsAClientSdkExtensionFile() throws ManifestRejected {
        var e = parser.parseIncluded("""
                id: external-task-client-js
                kind: client-sdk
                title: "JS External Task Client"
                shortDescription: "External task client for Node.js."
                buildSystem: npm
                coordinates:
                  - { type: npm, name: "@kthoms/operaton-external-task-client" }
                """.getBytes(StandardCharsets.UTF_8), "kthoms/operaton-extensions", true);
        assertEquals("external-task-client-js", e.id());
        assertEquals("client-sdk", e.kind());
        assertNull(e.path());
        assertEquals(1, e.coordinates().size());
        assertEquals("npm", e.coordinates().get(0).type());
        assertEquals("@kthoms/operaton-external-task-client", e.coordinates().get(0).name());
    }
}
