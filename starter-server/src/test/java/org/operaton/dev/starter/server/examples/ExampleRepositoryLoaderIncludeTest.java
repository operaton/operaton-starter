package org.operaton.dev.starter.server.examples;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.operaton.dev.starter.server.config.StarterProperties;
import org.operaton.dev.starter.server.model.Example;

import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.concurrent.atomic.AtomicInteger;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

/**
 * Loader tests with the REAL {@link ExampleManifestParser} (no parser mock): consumer-shaped entries,
 * declared order, duplicate ids, partial status and the include cache.
 */
class ExampleRepositoryLoaderIncludeTest {

    private static final String SOURCE = "kthoms/operaton-extensions@develop";
    private static final String SHA = "0123456789012345678901234567890123456789";

    private GitHubManifestFetcher fetcher;
    private ExampleRegistry registry;
    private ExampleRepositoryLoader loader;

    @BeforeEach
    void setUp() throws Exception {
        fetcher = mock(GitHubManifestFetcher.class);
        registry = mock(ExampleRegistry.class);
        var properties = mock(StarterProperties.class);
        when(properties.examples()).thenReturn(new StarterProperties.Examples(List.of(SOURCE), null, 50, null));
        when(registry.snapshot()).thenReturn(ExampleSnapshot.of(List.of()));
        loader = new ExampleRepositoryLoader(fetcher, new ExampleManifestParser(), registry, properties);
    }

    private static byte[] b(String s) {
        return s.getBytes(StandardCharsets.UTF_8);
    }

    private static String entry(String id, String kind) {
        return "id: " + id + "\nkind: " + kind + "\ntitle: T-" + id + "\nshortDescription: d\n";
    }

    private void descriptor(String yaml) throws Exception {
        when(fetcher.fetch(SOURCE)).thenReturn(List.of(new LocatedFetchResult(b(yaml), SHA, ".operaton-starter.yml")));
    }

    private void file(String path, String content) throws Exception {
        when(fetcher.fetchDescriptor("kthoms", "operaton-extensions", SHA, path)).thenReturn(b(content));
    }

    private ExampleSnapshot.SourceState loadOnce() {
        loader.load();
        var captor = ArgumentCaptor.forClass(ExampleSnapshot.class);
        verify(registry, atLeastOnce()).swap(captor.capture());
        return captor.getValue().sources().get(0);
    }

    @Test
    void realS3ConnectorAndClientSdkExtensionFilesLoadWithNormalisedCoordinates() throws Exception {
        descriptor("""
                apiVersion: operaton-starter/v1
                extensions:
                  - include: connectors/s3/extension.yml
                  - include: clients/js/extension.yml
                """);
        file("connectors/s3/extension.yml", """
                id: s3
                kind: connector
                title: "S3 Connector"
                shortDescription: "Store, fetch, list, copy, delete and presign objects on S3-compatible storage from BPMN processes."
                icon: "🔌"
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
                """);
        file("clients/js/extension.yml", """
                id: client-js
                kind: client-sdk
                title: "JS client"
                shortDescription: "d"
                buildSystem: npm
                coordinates:
                  - { type: npm, name: "@kthoms/operaton-external-task-client" }
                """);

        var state = loadOnce();

        assertEquals("success", state.outcome());
        assertEquals(List.of("s3", "client-js"), state.examples().stream().map(Example::getId).toList());
        var s3 = state.examples().get(0);
        assertEquals(Example.KindEnum.CONNECTOR, s3.getKind());
        assertEquals("connectors/s3", s3.getPath());
        assertEquals(2, s3.getCoordinates().size());
        assertEquals("io.github.kthoms.operaton.connector.s3:s3-connector", s3.getCoordinates().get(0).getName());
        assertEquals("0.1.0", s3.getCoordinates().get(0).getVersion());
        assertEquals("Spring Boot starter", s3.getCoordinates().get(1).getLabel());
        var client = state.examples().get(1);
        assertEquals(Example.KindEnum.CLIENT_SDK, client.getKind());
        assertEquals("clients/js", client.getPath());
        assertEquals("@kthoms/operaton-external-task-client", client.getCoordinates().get(0).getName());
    }

    @Test
    void firstOccurrenceOfADuplicateIdWinsInDeclaredOrderInlineBeforeInclude() throws Exception {
        descriptor("""
                apiVersion: operaton-starter/v1
                extensions:
                  - { id: dup, kind: plugin, title: INLINE, shortDescription: d }
                  - include: a/extension.yml
                """);
        file("a/extension.yml", entry("dup", "connector"));

        var state = loadOnce();

        assertEquals(1, state.examples().size());
        assertEquals("INLINE", state.examples().get(0).getTitle());
        assertEquals("partial", state.outcome());
    }

    @Test
    void includeDeclaredBeforeInlineWinsTheDuplicateId() throws Exception {
        descriptor("""
                apiVersion: operaton-starter/v1
                extensions:
                  - include: a/extension.yml
                  - { id: dup, kind: plugin, title: INLINE, shortDescription: d }
                """);
        file("a/extension.yml", entry("dup", "connector"));

        var state = loadOnce();

        assertEquals(1, state.examples().size());
        assertEquals("T-dup", state.examples().get(0).getTitle());
        assertEquals(Example.KindEnum.CONNECTOR, state.examples().get(0).getKind());
    }

    @Test
    void duplicateIdBetweenTwoIncludesKeepsTheFirstAndReportsTheSecond() throws Exception {
        descriptor("""
                apiVersion: operaton-starter/v1
                extensions:
                  - include: a/extension.yml
                  - include: b/extension.yml
                """);
        file("a/extension.yml", entry("dup", "connector"));
        file("b/extension.yml", entry("dup", "plugin"));

        loader.load();
        var captor = ArgumentCaptor.forClass(ExampleSnapshot.class);
        verify(registry).swap(captor.capture());
        var state = captor.getValue().sources().get(0);
        var status = captor.getValue().statuses().get(0);

        assertEquals(1, state.examples().size());
        assertEquals("a", state.examples().get(0).getPath().substring(0, 1));
        assertEquals(Example.KindEnum.CONNECTOR, state.examples().get(0).getKind());
        assertEquals("partial", status.outcome());
        assertEquals(1, status.skippedEntries());
        assertTrue(status.skippedReasons().get(0).contains("duplicate id 'dup'"), status.skippedReasons().toString());
    }

    @Test
    void failedIncludesAreReportedInTheStatusNotOnlyLogged() throws Exception {
        descriptor("""
                apiVersion: operaton-starter/v1
                extensions:
                  - include: missing/extension.yml
                  - include: broken/extension.yml
                  - include: ok/extension.yml
                """);
        when(fetcher.fetchDescriptor("kthoms", "operaton-extensions", SHA, "missing/extension.yml"))
                .thenThrow(new SourceUnavailable("http-404"));
        file("broken/extension.yml", "id: x\n");
        file("ok/extension.yml", entry("ok", "plugin"));

        loader.load();
        var captor = ArgumentCaptor.forClass(ExampleSnapshot.class);
        verify(registry).swap(captor.capture());
        var status = captor.getValue().statuses().get(0);

        assertEquals("partial", status.outcome());
        assertEquals(1, status.examplesLoaded());
        assertEquals(2, status.skippedEntries());
        assertTrue(status.skippedReasons().get(0).contains("missing/extension.yml"));
        assertTrue(status.skippedReasons().get(0).contains("http-404"));
        assertTrue(status.skippedReasons().get(1).contains("broken/extension.yml"));
    }

    @Test
    void cleanLoadReportsSuccessWithoutSkips() throws Exception {
        descriptor("apiVersion: operaton-starter/v1\nextensions:\n  - include: ok/extension.yml\n");
        file("ok/extension.yml", entry("ok", "plugin"));

        loader.load();
        var captor = ArgumentCaptor.forClass(ExampleSnapshot.class);
        verify(registry).swap(captor.capture());
        var status = captor.getValue().statuses().get(0);

        assertEquals("success", status.outcome());
        assertEquals(0, status.skippedEntries());
        assertTrue(status.skippedReasons().isEmpty());
    }

    @Test
    void repeatedLoadsAtTheSameShaDoNotRefetchIncludes() throws Exception {
        descriptor("""
                apiVersion: operaton-starter/v1
                extensions:
                  - include: a/extension.yml
                  - include: b/extension.yml
                """);
        file("a/extension.yml", entry("a", "plugin"));
        file("b/extension.yml", entry("b", "plugin"));

        loader.load();
        loader.load();
        loader.load();

        verify(fetcher, times(1)).fetchDescriptor("kthoms", "operaton-extensions", SHA, "a/extension.yml");
        verify(fetcher, times(1)).fetchDescriptor("kthoms", "operaton-extensions", SHA, "b/extension.yml");
    }

    @Test
    void failedFetchesAreNotCached() throws Exception {
        descriptor("apiVersion: operaton-starter/v1\nextensions:\n  - include: a/extension.yml\n");
        when(fetcher.fetchDescriptor(any(), any(), any(), eq("a/extension.yml")))
                .thenThrow(new SourceUnavailable("timeout"))
                .thenReturn(b(entry("a", "plugin")));

        loader.load();
        loader.load();

        verify(fetcher, times(2)).fetchDescriptor("kthoms", "operaton-extensions", SHA, "a/extension.yml");
        var captor = ArgumentCaptor.forClass(ExampleSnapshot.class);
        verify(registry, times(2)).swap(captor.capture());
        assertEquals(1, captor.getValue().sources().get(0).examples().size());
    }

    @Test
    void includesAreFetchedConcurrentlyButKeepDeclaredOrder() throws Exception {
        int n = 6;
        var yaml = new StringBuilder("apiVersion: operaton-starter/v1\nextensions:\n");
        for (int i = 0; i < n; i++) {
            yaml.append("  - include: e").append(i).append("/extension.yml\n");
        }
        descriptor(yaml.toString());
        var inFlight = new AtomicInteger();
        var maxInFlight = new AtomicInteger();
        when(fetcher.fetchDescriptor(eq("kthoms"), eq("operaton-extensions"), eq(SHA), any())).thenAnswer(inv -> {
            String path = inv.getArgument(3);
            int cur = inFlight.incrementAndGet();
            maxInFlight.accumulateAndGet(cur, Math::max);
            try {
                Thread.sleep(150);
            } finally {
                inFlight.decrementAndGet();
            }
            // reverse completion order: later includes finish quickly, earlier ones slowly is not needed;
            // the declared order must hold regardless of completion order.
            String id = path.substring(0, path.indexOf('/'));
            return b(entry(id, "plugin"));
        });

        var state = loadOnce();

        assertEquals(List.of("e0", "e1", "e2", "e3", "e4", "e5"),
                state.examples().stream().map(Example::getId).toList());
        assertTrue(maxInFlight.get() > 1, "includes must be fetched concurrently, max in flight: " + maxInFlight.get());
        assertTrue(maxInFlight.get() <= 8, "bounded to 8 threads, max in flight: " + maxInFlight.get());
    }
}
