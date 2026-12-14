package org.operaton.dev.starter.server.examples.counters;

import jakarta.annotation.PreDestroy;
import org.operaton.dev.starter.server.config.StarterProperties;
import org.operaton.dev.starter.server.examples.ExampleRegistry;
import org.operaton.dev.starter.server.examples.ExampleSnapshot;
import org.operaton.dev.starter.server.model.Example;
import org.operaton.dev.starter.server.model.ExampleCounter;
import org.operaton.dev.starter.server.model.ExampleCounters;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

import java.io.IOException;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;

/**
 * Cached like/download counters backed by Abacus. Reads happen on a schedule; writes are
 * fire-and-forget on a bounded single-thread queue and never block or throw into the caller.
 */
@Service
public class ExampleCounterService {

    private static final Logger log = LoggerFactory.getLogger(ExampleCounterService.class);
    static final int QUEUE_CAPACITY = 1000;
    static final int MAX_LIKE_HASHES = 100_000;

    record Counts(long likes, long downloads) {
    }

    private final ExampleRegistry registry;
    private final AbacusClient abacus;
    private final boolean enabled;
    private final ConcurrentHashMap<String, Counts> cache = new ConcurrentHashMap<>();
    // Least-recently-used set of hashed (action, client address, entry) triples: when full, the oldest
    // entry is evicted instead of clearing everything, so a flood of new addresses cannot reset the
    // de-duplication for everyone at once.
    private final Set<String> likeHashes = java.util.Collections.synchronizedSet(
            java.util.Collections.newSetFromMap(new LinkedHashMap<String, Boolean>(1024, 0.75f, true) {
                @Override
                protected boolean removeEldestEntry(Map.Entry<String, Boolean> eldest) {
                    return size() > MAX_LIKE_HASHES;
                }
            }));
    private final ThreadPoolExecutor executor;
    private volatile Instant refreshedAt;

    @Autowired
    public ExampleCounterService(ExampleRegistry registry, AbacusClient abacus, StarterProperties properties) {
        this(registry, abacus, properties.examples().counters().enabled());
    }

    ExampleCounterService(ExampleRegistry registry, AbacusClient abacus, boolean enabled) {
        this.registry = registry;
        this.abacus = abacus;
        this.enabled = enabled;
        this.executor = new ThreadPoolExecutor(1, 1, 0L, TimeUnit.MILLISECONDS,
                new LinkedBlockingQueue<>(QUEUE_CAPACITY), r -> {
            Thread t = new Thread(r, "example-counter-writer");
            t.setDaemon(true);
            return t;
        });
    }

    public boolean isEnabled() {
        return enabled;
    }

    public boolean isAvailable() {
        return enabled && refreshedAt != null;
    }

    /** Snapshot of the cached counters in the API shape. */
    public ExampleCounters snapshot() {
        Instant at = refreshedAt;
        if (!isAvailable()) {
            return new ExampleCounters(false, new LinkedHashMap<>());
        }
        Map<String, ExampleCounter> map = new LinkedHashMap<>();
        cache.forEach((k, v) -> map.put(k, new ExampleCounter(v.likes(), v.downloads())));
        return new ExampleCounters(true, map).refreshedAt(at.atOffset(ZoneOffset.UTC));
    }

    @Scheduled(fixedDelayString = "${starter.examples.counters.refresh-interval:PT5M}", initialDelay = 10_000)
    public void refresh() {
        if (!enabled) {
            return;
        }
        ExampleSnapshot snapshot = registry.snapshot();
        int calls = 0;
        int failures = 0;
        Set<String> seen = new java.util.HashSet<>();
        IOException lastFailure = null;
        for (ExampleSnapshot.SourceState source : snapshot.sources()) {
            for (Example example : source.examples()) {
                String sourceRepo = example.getSourceRepo() != null ? example.getSourceRepo() : source.source();
                String entry = CounterKeys.entryKey(sourceRepo, example.getId());
                seen.add(entry);
                Counts old = cache.get(entry);
                Long likes = null;
                Long downloads = null;
                calls++;
                try {
                    likes = abacus.get(CounterKeys.likeKey(entry));
                } catch (IOException e) {
                    failures++;
                    lastFailure = e;
                }
                calls++;
                try {
                    downloads = abacus.get(CounterKeys.downloadKey(entry));
                } catch (IOException e) {
                    failures++;
                    lastFailure = e;
                }
                // Counts only go up: a refresh can race a newer hit, so never lower a cached value.
                if (old != null) {
                    likes = likes == null ? old.likes() : Math.max(old.likes(), likes);
                    downloads = downloads == null ? old.downloads() : Math.max(old.downloads(), downloads);
                }
                if (likes != null && downloads != null) {
                    // merge, not put: a hit recorded while this entry's reads were in flight must not be lowered
                    cache.merge(entry, new Counts(likes, downloads), (current, read) -> new Counts(
                            Math.max(current.likes(), read.likes()),
                            Math.max(current.downloads(), read.downloads())));
                }
            }
        }
        if (calls == 0) {
            log.debug("Example counter refresh skipped: no examples in the registry yet");
            return;
        }
        if (failures == calls) {
            log.warn("Example counter refresh failed completely ({} calls); counters stay unavailable/stale. Last cause: {}",
                    calls, lastFailure.getMessage());
            return;
        }
        if (failures > 0) {
            log.warn("Example counter refresh: {} of {} calls failed, old values kept. Last cause: {}",
                    failures, calls, lastFailure.getMessage());
        }
        cache.keySet().retainAll(seen);
        refreshedAt = Instant.now();
    }

    /** Counts a ZIP download once per client address and entry while the server runs. */
    public void recordDownload(String entryKey, String clientAddress) {
        if (!enabled) {
            return;
        }
        String hash = CounterKeys.sha256Hex("download|" + clientAddress + "|" + entryKey);
        if (!reserve(hash)) {
            return;
        }
        submit(entryKey, CounterKeys.downloadKey(entryKey), false, hash);
    }

    public void recordInstall(String entryKey, String clientAddress) {
        if (!enabled) {
            return;
        }
        String hash = CounterKeys.sha256Hex("install|" + clientAddress + "|" + entryKey);
        if (!reserve(hash)) {
            return;
        }
        submit(entryKey, CounterKeys.downloadKey(entryKey), false, hash);
    }

    public void recordLike(String entryKey, String clientAddress) {
        if (!enabled) {
            return;
        }
        String hash = CounterKeys.sha256Hex("like|" + clientAddress + "|" + entryKey);
        if (!reserve(hash)) {
            return;
        }
        submit(entryKey, CounterKeys.likeKey(entryKey), true, hash);
    }

    /** Adds the hash to the de-dup set; false when it was already present. Never stores raw addresses. */
    boolean reserve(String hash) {
        return likeHashes.add(hash);
    }

    private void submit(String entryKey, String abacusKey, boolean like, String likeHash) {
        try {
            executor.execute(() -> {
                try {
                    long value = abacus.hit(abacusKey);
                    cache.computeIfPresent(entryKey, (k, c) -> like
                            ? new Counts(value, c.downloads())
                            : new Counts(c.likes(), value));
                } catch (IOException | RuntimeException e) {
                    if (likeHash != null) {
                        likeHashes.remove(likeHash);
                    }
                    log.warn("Failed to record {} for {}: {}", like ? "like" : "download", entryKey, e.getMessage());
                }
            });
        } catch (RejectedExecutionException e) {
            if (likeHash != null) {
                likeHashes.remove(likeHash);
            }
            log.warn("Counter write queue full or stopped; dropped {} for {}", like ? "like" : "download", entryKey);
        }
    }

    @PreDestroy
    public void shutdown() {
        int dropped = executor.shutdownNow().size();
        if (dropped > 0) {
            log.warn("Example counter service stopped with {} queued writes dropped", dropped);
        }
    }
}
