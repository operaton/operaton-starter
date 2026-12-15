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
 * Cached like/unlike/download counters backed by a {@link CounterStore}. Reads happen on a schedule; writes are
 * fire-and-forget on a bounded single-thread queue and never block or throw into the caller.
 */
@Service
public class ExampleCounterService {

    private static final Logger log = LoggerFactory.getLogger(ExampleCounterService.class);
    static final int QUEUE_CAPACITY = 1000;
    static final int MAX_LIKE_HASHES = 100_000;

    record Counts(long likes, long downloads, long unlikes) {
    }

    private enum Action {
        LIKE("like"), UNLIKE("unlike"), DOWNLOAD("download");

        private final String label;

        Action(String label) {
            this.label = label;
        }
    }

    private final ExampleRegistry registry;
    private final CounterStore store;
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
    public ExampleCounterService(ExampleRegistry registry, CounterStore store, StarterProperties properties) {
        this(registry, store, properties.examples().counters().enabled());
    }

    ExampleCounterService(ExampleRegistry registry, CounterStore store, boolean enabled) {
        this.registry = registry;
        this.store = store;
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
        cache.forEach((k, v) -> map.put(k, new ExampleCounter(Math.max(0L, v.likes() - v.unlikes()), v.downloads())));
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
                Long unlikes = null;
                calls += 3;
                try {
                    likes = store.get(CounterKeys.likeKey(entry));
                } catch (IOException e) {
                    failures++;
                    lastFailure = e;
                }
                try {
                    downloads = store.get(CounterKeys.downloadKey(entry));
                } catch (IOException e) {
                    failures++;
                    lastFailure = e;
                }
                try {
                    unlikes = store.get(CounterKeys.unlikeKey(entry));
                } catch (IOException e) {
                    failures++;
                    lastFailure = e;
                }
                // Counts only go up: a refresh can race a newer hit, so never lower a cached raw value.
                if (old != null) {
                    likes = likes == null ? old.likes() : Math.max(old.likes(), likes);
                    downloads = downloads == null ? old.downloads() : Math.max(old.downloads(), downloads);
                    unlikes = unlikes == null ? old.unlikes() : Math.max(old.unlikes(), unlikes);
                }
                if (likes != null && downloads != null && unlikes != null) {
                    // merge, not put: a hit recorded while this entry's reads were in flight must not be lowered
                    cache.merge(entry, new Counts(likes, downloads, unlikes), (current, read) -> new Counts(
                            Math.max(current.likes(), read.likes()),
                            Math.max(current.downloads(), read.downloads()),
                            Math.max(current.unlikes(), read.unlikes())));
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
        submit(entryKey, CounterKeys.downloadKey(entryKey), Action.DOWNLOAD, () -> likeHashes.remove(hash));
    }

    public void recordInstall(String entryKey, String clientAddress) {
        if (!enabled) {
            return;
        }
        String hash = CounterKeys.sha256Hex("install|" + clientAddress + "|" + entryKey);
        if (!reserve(hash)) {
            return;
        }
        submit(entryKey, CounterKeys.downloadKey(entryKey), Action.DOWNLOAD, () -> likeHashes.remove(hash));
    }

    public void recordLike(String entryKey, String clientAddress) {
        if (!enabled) {
            return;
        }
        String hash = CounterKeys.sha256Hex("like|" + clientAddress + "|" + entryKey);
        if (!reserve(hash)) {
            return;
        }
        submit(entryKey, CounterKeys.likeKey(entryKey), Action.LIKE, () -> likeHashes.remove(hash));
    }

    /**
     * Takes back a like. When this address liked the entry (while the server runs) the like de-dup
     * entry is released and the unlike counter is hit; otherwise the unlike counts once per address.
     */
    public void recordUnlike(String entryKey, String clientAddress) {
        if (!enabled) {
            return;
        }
        String likeHash = CounterKeys.sha256Hex("like|" + clientAddress + "|" + entryKey);
        if (likeHashes.remove(likeHash)) {
            submit(entryKey, CounterKeys.unlikeKey(entryKey), Action.UNLIKE, () -> likeHashes.add(likeHash));
            return;
        }
        String unlikeHash = CounterKeys.sha256Hex("unlike|" + clientAddress + "|" + entryKey);
        if (!reserve(unlikeHash)) {
            return;
        }
        submit(entryKey, CounterKeys.unlikeKey(entryKey), Action.UNLIKE, () -> likeHashes.remove(unlikeHash));
    }

    /** Adds the hash to the de-dup set; false when it was already present. Never stores raw addresses. */
    boolean reserve(String hash) {
        return likeHashes.add(hash);
    }

    private void submit(String entryKey, String storeKey, Action action, Runnable rollback) {
        try {
            executor.execute(() -> {
                try {
                    long value = store.hit(storeKey);
                    cache.computeIfPresent(entryKey, (k, c) -> switch (action) {
                        case LIKE -> new Counts(value, c.downloads(), c.unlikes());
                        case UNLIKE -> new Counts(c.likes(), c.downloads(), value);
                        case DOWNLOAD -> new Counts(c.likes(), value, c.unlikes());
                    });
                } catch (IOException | RuntimeException e) {
                    rollback.run();
                    log.warn("Failed to record {} for {}: {}", action.label, entryKey, e.getMessage());
                }
            });
        } catch (RejectedExecutionException e) {
            rollback.run();
            log.warn("Counter write queue full or stopped; dropped {} for {}", action.label, entryKey);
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
