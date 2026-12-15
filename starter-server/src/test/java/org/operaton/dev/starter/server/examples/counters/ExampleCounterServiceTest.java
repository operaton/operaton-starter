package org.operaton.dev.starter.server.examples.counters;

import com.github.tomakehurst.wiremock.WireMockServer;
import com.github.tomakehurst.wiremock.core.WireMockConfiguration;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.operaton.dev.starter.server.examples.ExampleRegistry;
import org.operaton.dev.starter.server.examples.ExampleSnapshot;
import org.operaton.dev.starter.server.model.Example;
import org.operaton.dev.starter.server.model.ExampleCounters;

import java.util.List;
import java.util.concurrent.TimeUnit;

import static com.github.tomakehurst.wiremock.client.WireMock.*;
import static org.junit.jupiter.api.Assertions.*;

class ExampleCounterServiceTest {

    private static final String ENTRY = "o/r/ex";
    private static final String LIKE = "/get/operatonstarter/" + CounterKeys.likeKey(ENTRY);
    private static final String UNLIKE = "/get/operatonstarter/" + CounterKeys.unlikeKey(ENTRY);
    private static final String DL = "/get/operatonstarter/" + CounterKeys.downloadKey(ENTRY);

    private WireMockServer server;
    private ExampleRegistry registry;

    @BeforeEach
    void setUp() {
        server = new WireMockServer(WireMockConfiguration.options().dynamicPort());
        server.start();
        registry = new ExampleRegistry();
        Example ex = new Example().id("ex").sourceRepo("o/r@main");
        registry.swap(ExampleSnapshot.of(List.of(
                new ExampleSnapshot.SourceState("o/r@main", "success", List.of(ex), "sha", "now"))));
    }

    @AfterEach
    void tearDown() {
        server.stop();
    }

    private ExampleCounterService service(boolean enabled) {
        return new ExampleCounterService(registry,
                new AbacusClient("http://localhost:" + server.port(), "operatonstarter", 100), enabled);
    }

    private void stubReads(int likes, int downloads) {
        server.stubFor(get(LIKE).willReturn(okJson("{\"value\":" + likes + "}")));
        server.stubFor(get(DL).willReturn(okJson("{\"value\":" + downloads + "}")));
        server.stubFor(get(UNLIKE).willReturn(okJson("{\"value\":0}")));
    }

    @Test
    void refresh_fills_cache_and_sets_refreshed_at() {
        stubReads(3, 9);
        ExampleCounterService s = service(true);
        assertFalse(s.isAvailable());
        s.refresh();
        ExampleCounters c = s.snapshot();
        assertTrue(c.getAvailable());
        assertNotNull(c.getRefreshedAt());
        assertEquals(3L, c.getCounters().get(ENTRY).getLikes());
        assertEquals(9L, c.getCounters().get(ENTRY).getDownloads());
    }

    @Test
    void total_failure_leaves_unavailable() {
        server.stubFor(get(urlPathMatching("/get/.*")).willReturn(serverError()));
        ExampleCounterService s = service(true);
        s.refresh();
        assertFalse(s.isAvailable());
        assertFalse(s.snapshot().getAvailable());
        assertTrue(s.snapshot().getCounters().isEmpty());
    }

    @Test
    void partial_failure_keeps_old_values() {
        stubReads(3, 9);
        ExampleCounterService s = service(true);
        s.refresh();
        server.stubFor(get(LIKE).willReturn(serverError()));
        server.stubFor(get(DL).willReturn(okJson("{\"value\":10}")));
        s.refresh();
        assertEquals(3L, s.snapshot().getCounters().get(ENTRY).getLikes());
        assertEquals(10L, s.snapshot().getCounters().get(ENTRY).getDownloads());
    }

    @Test
    void record_like_dedups_same_address_and_sends_different_one() throws Exception {
        stubReads(3, 9);
        server.stubFor(get("/hit/operatonstarter/" + CounterKeys.likeKey(ENTRY)).willReturn(okJson("{\"value\":4}")));
        ExampleCounterService s = service(true);
        s.refresh();
        s.recordLike(ENTRY, "1.2.3.4");
        s.recordLike(ENTRY, "1.2.3.4");
        awaitHits(1);
        s.recordLike(ENTRY, "5.6.7.8");
        awaitHits(2);
        server.verify(2, getRequestedFor(urlPathEqualTo("/hit/operatonstarter/" + CounterKeys.likeKey(ENTRY))));
        assertEquals(4L, s.snapshot().getCounters().get(ENTRY).getLikes());
    }

    @Test
    void record_download_updates_cache_from_hit_response() throws Exception {
        stubReads(3, 9);
        server.stubFor(get("/hit/operatonstarter/" + CounterKeys.downloadKey(ENTRY)).willReturn(okJson("{\"value\":10}")));
        ExampleCounterService s = service(true);
        s.refresh();
        s.recordDownload(ENTRY, "1.2.3.4");
        awaitHits(1);
        long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(5);
        while (s.snapshot().getCounters().get(ENTRY).getDownloads() != 10L && System.nanoTime() < deadline) {
            Thread.sleep(20);
        }
        assertEquals(10L, s.snapshot().getCounters().get(ENTRY).getDownloads());
    }

    @Test
    void repeated_download_from_the_same_address_is_counted_once() throws Exception {
        stubReads(3, 9);
        server.stubFor(get("/hit/operatonstarter/" + CounterKeys.downloadKey(ENTRY)).willReturn(okJson("{\"value\":10}")));
        ExampleCounterService s = service(true);
        s.refresh();
        s.recordDownload(ENTRY, "1.2.3.4");
        s.recordDownload(ENTRY, "1.2.3.4");
        s.recordDownload(ENTRY, "5.6.7.8");
        awaitHits(2);
        Thread.sleep(200);
        assertEquals(2, server.findAll(getRequestedFor(urlPathMatching("/hit/.*"))).size());
    }

    @Test
    void dedup_set_evicts_the_oldest_entry_instead_of_clearing_everything() {
        ExampleCounterService s = service(false);
        for (int i = 0; i <= ExampleCounterService.MAX_LIKE_HASHES; i++) {
            assertTrue(s.reserve("h" + i));
        }
        // the very first one was evicted, so it can be reserved again ...
        assertTrue(s.reserve("h0"));
        // ... while a recent one is still remembered
        assertFalse(s.reserve("h" + ExampleCounterService.MAX_LIKE_HASHES));
    }

    @Test
    void disabled_makes_no_http_calls() throws Exception {
        ExampleCounterService s = service(false);
        s.refresh();
        s.recordDownload(ENTRY, "1.2.3.4");
        s.recordLike(ENTRY, "1.2.3.4");
        s.recordInstall(ENTRY, "1.2.3.4");
        Thread.sleep(200);
        assertTrue(server.getAllServeEvents().isEmpty());
        assertFalse(s.snapshot().getAvailable());
    }

    private void stubHit(String key, int value) {
        server.stubFor(get(urlPathEqualTo("/hit/operatonstarter/" + key)).willReturn(okJson("{\"value\":" + value + "}")));
    }

    private long likes(ExampleCounterService s) {
        return s.snapshot().getCounters().get(ENTRY).getLikes();
    }

    private void awaitLikes(ExampleCounterService s, long expected) throws InterruptedException {
        long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(5);
        while (likes(s) != expected && System.nanoTime() < deadline) {
            Thread.sleep(20);
        }
        assertEquals(expected, likes(s));
    }

    @Test
    void like_then_unlike_nets_zero() throws Exception {
        stubReads(0, 0);
        stubHit(CounterKeys.likeKey(ENTRY), 1);
        stubHit(CounterKeys.unlikeKey(ENTRY), 1);
        ExampleCounterService s = service(true);
        s.refresh();
        s.recordLike(ENTRY, "1.2.3.4");
        awaitLikes(s, 1);
        s.recordUnlike(ENTRY, "1.2.3.4");
        awaitLikes(s, 0);
    }

    @Test
    void like_unlike_like_nets_one() throws Exception {
        stubReads(0, 0);
        stubHit(CounterKeys.likeKey(ENTRY), 1);
        stubHit(CounterKeys.unlikeKey(ENTRY), 1);
        ExampleCounterService s = service(true);
        s.refresh();
        s.recordLike(ENTRY, "1.2.3.4");
        awaitLikes(s, 1);
        s.recordUnlike(ENTRY, "1.2.3.4");
        awaitLikes(s, 0);
        stubHit(CounterKeys.likeKey(ENTRY), 2);
        s.recordLike(ENTRY, "1.2.3.4");
        awaitLikes(s, 1);
        server.verify(2, getRequestedFor(urlPathEqualTo("/hit/operatonstarter/" + CounterKeys.likeKey(ENTRY))));
        server.verify(1, getRequestedFor(urlPathEqualTo("/hit/operatonstarter/" + CounterKeys.unlikeKey(ENTRY))));
    }

    @Test
    void unlike_without_prior_like_counts_once_and_repeats_are_ignored() throws Exception {
        stubReads(3, 0);
        stubHit(CounterKeys.unlikeKey(ENTRY), 1);
        ExampleCounterService s = service(true);
        s.refresh();
        s.recordUnlike(ENTRY, "1.2.3.4");
        s.recordUnlike(ENTRY, "1.2.3.4");
        awaitHits(1);
        Thread.sleep(200);
        server.verify(1, getRequestedFor(urlPathEqualTo("/hit/operatonstarter/" + CounterKeys.unlikeKey(ENTRY))));
        assertEquals(1, server.findAll(getRequestedFor(urlPathMatching("/hit/.*"))).size());
        awaitLikes(s, 2);
    }

    @Test
    void snapshot_likes_never_negative() {
        stubReads(1, 0);
        server.stubFor(get(UNLIKE).willReturn(okJson("{\"value\":5}")));
        ExampleCounterService s = service(true);
        s.refresh();
        assertEquals(0L, likes(s));
    }

    @Test
    void failed_unlike_hit_restores_the_like_dedup_state() throws Exception {
        stubReads(0, 0);
        stubHit(CounterKeys.likeKey(ENTRY), 1);
        server.stubFor(get(urlPathEqualTo("/hit/operatonstarter/" + CounterKeys.unlikeKey(ENTRY))).willReturn(serverError()));
        ExampleCounterService s = service(true);
        s.refresh();
        s.recordLike(ENTRY, "1.2.3.4");
        awaitLikes(s, 1);
        s.recordUnlike(ENTRY, "1.2.3.4");
        awaitHits(2);
        Thread.sleep(200);
        // like hash was restored, so a second like is still de-duplicated
        s.recordLike(ENTRY, "1.2.3.4");
        Thread.sleep(200);
        server.verify(1, getRequestedFor(urlPathEqualTo("/hit/operatonstarter/" + CounterKeys.likeKey(ENTRY))));
    }

    private void awaitHits(int count) throws InterruptedException {
        long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(5);
        while (server.findAll(getRequestedFor(urlPathMatching("/hit/.*"))).size() < count
                && System.nanoTime() < deadline) {
            Thread.sleep(20);
        }
    }

    @Test
    void empty_registry_does_not_make_counters_available() {
        registry.swap(ExampleSnapshot.of(List.of()));
        ExampleCounterService s = service(true);
        s.refresh();
        assertFalse(s.isAvailable());
        assertTrue(server.getAllServeEvents().isEmpty());
    }

    @Test
    void refresh_never_lowers_cached_values_and_drops_removed_entries() {
        stubReads(5, 9);
        ExampleCounterService s = service(true);
        s.refresh();
        stubReads(2, 12);
        s.refresh();
        assertEquals(5L, s.snapshot().getCounters().get(ENTRY).getLikes());
        assertEquals(12L, s.snapshot().getCounters().get(ENTRY).getDownloads());
        Example other = new Example().id("other").sourceRepo("o/r");
        registry.swap(ExampleSnapshot.of(List.of(
                new ExampleSnapshot.SourceState("o/r", "success", List.of(other), "sha", "now"))));
        server.stubFor(get(urlPathMatching("/get/.*")).willReturn(okJson("{\"value\":1}")));
        s.refresh();
        assertFalse(s.snapshot().getCounters().containsKey(ENTRY));
        assertTrue(s.snapshot().getCounters().containsKey("o/r/other"));
    }

    @Test
    void record_install_dedups_per_address_with_own_namespace_from_likes() throws Exception {
        stubReads(3, 9);
        server.stubFor(get(urlPathEqualTo("/hit/operatonstarter/" + CounterKeys.downloadKey(ENTRY))).willReturn(okJson("{\"value\":10}")));
        server.stubFor(get(urlPathEqualTo("/hit/operatonstarter/" + CounterKeys.likeKey(ENTRY))).willReturn(okJson("{\"value\":4}")));
        ExampleCounterService s = service(true);
        s.refresh();
        s.recordInstall(ENTRY, "1.2.3.4");
        s.recordInstall(ENTRY, "1.2.3.4");
        s.recordLike(ENTRY, "1.2.3.4");
        awaitHits(2);
        Thread.sleep(150);
        server.verify(1, getRequestedFor(urlPathEqualTo("/hit/operatonstarter/" + CounterKeys.downloadKey(ENTRY))));
        server.verify(1, getRequestedFor(urlPathEqualTo("/hit/operatonstarter/" + CounterKeys.likeKey(ENTRY))));
    }
}
