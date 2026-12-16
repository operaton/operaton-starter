package org.operaton.dev.starter.server.examples;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.operaton.dev.starter.server.config.StarterProperties;
import org.operaton.dev.starter.server.model.Author;
import org.operaton.dev.starter.server.model.Coordinate;
import org.operaton.dev.starter.server.model.Example;
import org.operaton.dev.starter.server.model.Tag;
import org.operaton.dev.starter.server.model.TagCategory;
import org.operaton.dev.starter.server.model.Technology;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

/**
 * Loads example manifests from configured sources in parallel at application startup.
 *
 * <p>Architecture A5: Dispatches one parallel fetch+parse task per configured source.
 * Failures are recorded per-source (skipped:<reason>); app starts successfully even if
 * all sources fail. Results are atomically swapped into {@link ExampleRegistry}.
 *
 * <p>Listens for {@link ApplicationReadyEvent} and runs the load cycle asynchronously.
 */
@Service
public class ExampleRepositoryLoader {
    private static final Logger log = LoggerFactory.getLogger(ExampleRepositoryLoader.class);

    /** Max concurrent include fetches; a dedicated pool so blocking IO stays off the common ForkJoinPool. */
    private static final int INCLUDE_FETCH_THREADS = 8;
    /** Max entries of the include-content cache (LRU). */
    static final int INCLUDE_CACHE_MAX_ENTRIES = 3000;
    /** Max skip reasons carried in a source status (the count is always exact). */
    private static final int MAX_REPORTED_SKIP_REASONS = 20;

    private static final ExecutorService INCLUDE_EXECUTOR = Executors.newFixedThreadPool(INCLUDE_FETCH_THREADS, r -> {
        var t = new Thread(r, "include-fetch");
        t.setDaemon(true);
        return t;
    });

    private record IncludeKey(String repo, String sha, String path) {}

    private final Map<IncludeKey, byte[]> includeCache = new LinkedHashMap<>(256, 0.75f, true) {
        @Override
        protected boolean removeEldestEntry(Map.Entry<IncludeKey, byte[]> eldest) {
            return size() > INCLUDE_CACHE_MAX_ENTRIES;
        }
    };

    private final GitHubManifestFetcher fetcher;
    private final ExampleManifestParser parser;
    private final ExampleRegistry registry;
    private final StarterProperties properties;

    public ExampleRepositoryLoader(
            GitHubManifestFetcher fetcher,
            ExampleManifestParser parser,
            ExampleRegistry registry,
            StarterProperties properties
    ) {
        this.fetcher = fetcher;
        this.parser = parser;
        this.registry = registry;
        this.properties = properties;
    }

    /**
     * Triggered by ApplicationReadyEvent. Dispatches parallel per-source tasks.
     */
    @EventListener
    public void onApplicationReady(ApplicationReadyEvent event) {
        load();
    }

    /**
     * Main load cycle. Dispatches one parallel task per configured source,
     * collects results into a snapshot, and atomically stores via registry.swap().
     *
     * <p>On any source failure, records skipped:<reason> and continues.
     *
     * <p>Architecture A5: Failed source on refresh preserves its previous in-memory snapshot.
     * Per-source result merged into fresh snapshot builder; missing/failed entries filled from previous.
     *
     * @return List of ExampleSourceStatus entries describing the load outcome
     */
    public List<ExampleSourceStatus> load() {
        var sources = properties.examples().repositories();
        if (sources.isEmpty()) {
            log.info("No example sources configured");
            registry.swap(ExampleSnapshot.of(List.of()));
            return List.of();
        }

        log.info("Loading examples from {} source(s)", sources.size());
        var startTime = System.currentTimeMillis();

        // Get previous snapshot for preserve-previous-on-failure merge
        ExampleSnapshot previousSnapshot = registry.snapshot();

        // Dispatch one parallel task per source
        List<CompletableFuture<LoadSourceResult>> futures = new ArrayList<>();
        for (String sourceToken : sources) {
            var future = CompletableFuture.supplyAsync(() -> loadSourceWithStatus(sourceToken));
            futures.add(future);
        }

        // Wait for all futures to complete (ignore exceptions)
        CompletableFuture.allOf(futures.toArray(new CompletableFuture[0])).join();

        // Collect results
        List<ExampleSnapshot.SourceState> sourceStates = new ArrayList<>();
        List<ExampleSourceStatus> statuses = new ArrayList<>();
        int successCount = 0;
        int exampleCount = 0;
        List<String> skippedReasons = new ArrayList<>();

        for (CompletableFuture<LoadSourceResult> future : futures) {
            try {
                var result = future.join();
                ExampleSourceStatus status = result.status();
                statuses.add(status);

                // Add source state, applying preserve-previous-on-failure
                ExampleSnapshot.SourceState sourceState = result.sourceState();
                if (!isLoaded(sourceState.outcome())) {
                    var sourceToken = sourceState.source();
                    var previousState = previousSnapshot.sources().stream()
                            .filter(s -> s.source().equals(sourceToken))
                            .findFirst().orElse(null);
                    if (previousState != null) {
                        log.debug("Preserving previous snapshot for failed source {}", sourceState.source());
                        var outcome = sourceState.outcome();
                        var reason = outcome.contains(":") ? outcome.substring(outcome.indexOf(':') + 1) : outcome;
                        sourceState = new ExampleSnapshot.SourceState(
                                sourceState.source(),
                                "stale:" + reason,
                                previousState.examples(),
                                previousState.resolvedSha(),
                                Instant.now().toString()
                        );
                    }
                }
                sourceStates.add(sourceState);

                if (isLoaded(sourceState.outcome())) {
                    successCount++;
                    exampleCount += sourceState.examples().size();
                } else {
                    skippedReasons.add(sourceState.source() + ": " + sourceState.outcome());
                }
            } catch (Exception e) {
                log.warn("Unexpected exception while collecting source results", e);
            }
        }

        // Atomic swap
        var snapshot = new ExampleSnapshot(sourceStates, statuses);
        registry.swap(snapshot);

        var elapsedMs = System.currentTimeMillis() - startTime;
        log.info("Examples loaded: {} sources, {} examples, {} skipped, {}ms",
                successCount, exampleCount, sources.size() - successCount, elapsedMs);

        if (!skippedReasons.isEmpty()) {
            log.warn("Skipped sources: {}", String.join("; ", skippedReasons));
        }

        return statuses;
    }

    /** "success" and "partial" both carry freshly loaded examples; anything else is a failure. */
    private static boolean isLoaded(String outcome) {
        return "success".equals(outcome) || "partial".equals(outcome);
    }

    private LoadSourceResult failedResult(String sourceToken, String outcome, String reason) {
        var now = Instant.now().toString();
        return new LoadSourceResult(
                new ExampleSnapshot.SourceState(sourceToken, outcome, List.of(), null, now),
                new ExampleSourceStatus(sourceToken, outcome, 0, null, now, java.util.Optional.of(reason))
        );
    }

    /**
     * Loads a single source and captures status. Returns LoadSourceResult with both state and status.
     * Never throws — always returns a result (success or skipped).
     *
     * <p>Iterates all {@link LocatedFetchResult}s returned by the fetcher (one per descriptor file
     * found in the repository). Each descriptor is parsed independently; parse failures are logged
     * and skipped without aborting the remaining descriptors. Duplicate example IDs across
     * descriptors are also logged and skipped (first occurrence wins).
     */
    private LoadSourceResult loadSourceWithStatus(String sourceToken) {
        try {
            // Step 1: Fetch all descriptor locations
            List<LocatedFetchResult> locatedResults;
            try {
                locatedResults = fetcher.fetch(sourceToken);
            } catch (SourceUnavailable e) {
                return failedResult(sourceToken, "skipped:" + e.getReason(), e.getReason());
            }

            if (locatedResults.isEmpty()) {
                return failedResult(sourceToken, "skipped:no-descriptors", "no-descriptors");
            }

            String repo = sourceToken.contains("@")
                    ? sourceToken.substring(0, sourceToken.indexOf('@')) : sourceToken;
            String resolvedSha = locatedResults.get(0).resolvedSha();
            String[] repoParts = repo.split("/", 2);
            if (repoParts.length != 2) {
                return failedResult(sourceToken, "skipped:invalid-token", "invalid-token");
            }
            String owner = repoParts[0];
            String repoName = repoParts[1];

            // Step 2: Parse each descriptor, resolve paths, collect examples (inline and included, in declared order)
            List<Example> allExamples = new ArrayList<>();
            Set<String> seenIds = new LinkedHashSet<>();
            List<String> skipped = new ArrayList<>();

            for (LocatedFetchResult located : locatedResults) {
                ParsedManifest parsedManifest;
                try {
                    parsedManifest = parser.parse(located.yamlBytes(), repo, located.resolvedSha());
                } catch (ManifestRejected e) {
                    log.warn("Skipping descriptor '{}' in source {}: {}", located.descriptorPath(), sourceToken, e.getReason());
                    skipped.add("descriptor '" + located.descriptorPath() + "': " + e.getReason());
                    continue;
                }

                String descriptorDir = descriptorDir(located.descriptorPath());

                // Fetch all includes of this descriptor concurrently; results keep the declared order.
                List<Future<IncludeResult>> includeFutures = new ArrayList<>();
                for (ParsedManifest.Include include : parsedManifest.includes()) {
                    includeFutures.add(INCLUDE_EXECUTOR.submit(() ->
                            loadInclude(include, descriptorDir, owner, repoName, repo, located.resolvedSha())));
                }

                List<ParsedManifest.Example> inline = parsedManifest.examples();
                List<ParsedManifest.Include> includes = parsedManifest.includes();
                int nextInclude = 0;
                for (int i = 0; i <= inline.size(); i++) {
                    // Includes declared before inline entry i come first (position = inline entries before it).
                    while (nextInclude < includes.size() && (i == inline.size() || includes.get(nextInclude).position() <= i)) {
                        addInclude(includes.get(nextInclude), includeFutures.get(nextInclude), parsedManifest,
                                located, sourceToken, seenIds, allExamples, skipped);
                        nextInclude++;
                    }
                    if (i == inline.size()) {
                        break;
                    }
                    ParsedManifest.Example parsedEx = inline.get(i);
                    if (!seenIds.add(parsedEx.id())) {
                        log.warn("Duplicate example id '{}' in descriptor '{}' of source {}; skipping",
                                parsedEx.id(), located.descriptorPath(), sourceToken);
                        skipped.add("duplicate id '" + parsedEx.id() + "' in descriptor '" + located.descriptorPath() + "'");
                        continue;
                    }
                    allExamples.add(toExample(parsedEx, parsedManifest,
                            resolveExamplePath(descriptorDir, parsedEx.path())));
                }
            }

            String outcome = skipped.isEmpty() ? "success" : "partial";
            if (!skipped.isEmpty()) {
                log.warn("Source {} loaded partially: {} entr{} skipped", sourceToken, skipped.size(),
                        skipped.size() == 1 ? "y" : "ies");
            }
            List<String> reportedReasons = skipped.size() > MAX_REPORTED_SKIP_REASONS
                    ? skipped.subList(0, MAX_REPORTED_SKIP_REASONS) : skipped;
            var sourceState = new ExampleSnapshot.SourceState(
                    sourceToken, outcome, allExamples, resolvedSha, Instant.now().toString());
            var status = new ExampleSourceStatus(
                    sourceToken, outcome, allExamples.size(), resolvedSha, Instant.now().toString(),
                    java.util.Optional.empty(), skipped.size(), reportedReasons);
            return new LoadSourceResult(sourceState, status);

        } catch (Exception e) {
            log.warn("Unexpected exception loading source {}", sourceToken, e);
            return failedResult(sourceToken, "skipped:error", "Unexpected error: " + e.getMessage());
        }
    }

    /** Outcome of fetching and parsing one include: either an entry or the reason it was skipped. */
    private record IncludeResult(ParsedManifest.Example entry, String includeDir, String skipReason) {}

    private IncludeResult loadInclude(ParsedManifest.Include include, String descriptorDir, String owner,
            String repoName, String repo, String sha) {
        // Same commit as the descriptor, path relative to the descriptor's directory.
        String includeFile = descriptorDir.isEmpty() ? include.path() : descriptorDir + "/" + include.path();
        try {
            byte[] bytes = fetchIncludeCached(owner, repoName, sha, includeFile);
            var entry = parser.parseIncluded(bytes, repo, include.kindRequired());
            return new IncludeResult(entry, descriptorDir(includeFile), null);
        } catch (SourceUnavailable e) {
            return new IncludeResult(null, null, "fetch failed: " + e.getReason());
        } catch (ManifestRejected e) {
            return new IncludeResult(null, null, e.getReason());
        } catch (RuntimeException e) {
            log.warn("Unexpected error loading include '{}' in {}/{}", include.path(), owner, repoName, e);
            return new IncludeResult(null, null, "error: " + e.getMessage());
        }
    }

    /** Content at a fixed commit sha is immutable, so successful fetches are cached (bounded LRU). */
    private byte[] fetchIncludeCached(String owner, String repoName, String sha, String path) throws SourceUnavailable {
        var key = new IncludeKey(owner + "/" + repoName, sha, path);
        synchronized (includeCache) {
            byte[] hit = includeCache.get(key);
            if (hit != null) {
                return hit;
            }
        }
        byte[] bytes = fetcher.fetchDescriptor(owner, repoName, sha, path);
        synchronized (includeCache) {
            includeCache.put(key, bytes);
        }
        return bytes;
    }

    private void addInclude(ParsedManifest.Include include, Future<IncludeResult> future, ParsedManifest manifest,
            LocatedFetchResult located, String sourceToken, Set<String> seenIds, List<Example> allExamples,
            List<String> skipped) {
        IncludeResult result;
        try {
            result = future.get();
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            result = new IncludeResult(null, null, "interrupted");
        } catch (ExecutionException e) {
            log.warn("Unexpected error loading include '{}' in source {}", include.path(), sourceToken, e);
            result = new IncludeResult(null, null, "error: " + e.getCause());
        }
        if (result.entry() == null) {
            log.warn("Skipping include '{}' of descriptor '{}' in source {}: {}",
                    include.path(), located.descriptorPath(), sourceToken, result.skipReason());
            skipped.add("include '" + include.path() + "': " + result.skipReason());
            return;
        }
        var parsedEx = result.entry();
        if (!seenIds.add(parsedEx.id())) {
            log.warn("Duplicate example id '{}' from include '{}' of descriptor '{}' in source {}; skipping",
                    parsedEx.id(), include.path(), located.descriptorPath(), sourceToken);
            skipped.add("duplicate id '" + parsedEx.id() + "' from include '" + include.path() + "'");
            return;
        }
        // The entry's path is relative to the included file's directory and defaults to it.
        allExamples.add(toExample(parsedEx, manifest, resolveExamplePath(result.includeDir(), parsedEx.path())));
    }

    /** Maps a parsed entry to the API model; {@code resolvedPath} is already relative to the repository root. */
    private Example toExample(ParsedManifest.Example parsedEx, ParsedManifest parsedManifest, String resolvedPath) {
        var example = new Example()
                .id(parsedEx.id())
                .title(parsedEx.title())
                .kind(Example.KindEnum.fromValue(parsedEx.kind()))
                .path(resolvedPath)
                .shortDescription(parsedEx.shortDescription())
                .sourceRepo(parsedManifest.sourceRepo())
                .sourceRepoSha(parsedManifest.sourceRepoSha())
                .sourceRepoUrl("https://github.com/" + parsedManifest.sourceRepo()
                        + "/tree/" + parsedManifest.sourceRepoSha() + (resolvedPath.isEmpty() ? "" : "/" + resolvedPath))
                .icon(parsedEx.icon())
                .longDescription(parsedEx.longDescription())
                .operatonVersion(parsedEx.operatonVersion())
                .javaVersion(parsedEx.javaVersion())
                .integrations(parsedEx.integrations().isEmpty() ? null : parsedEx.integrations())
                .bpmnConcepts(parsedEx.bpmnConcepts().isEmpty() ? null : parsedEx.bpmnConcepts())
                .requires(parsedEx.requires())
                .license(parsedEx.license())
                .documentationUrl(parsedEx.documentationUrl())
                .demoVideoUrl(parsedEx.demoVideoUrl())
                .screenshots(parsedEx.screenshots().isEmpty() ? null : parsedEx.screenshots());

        if (!parsedEx.coordinates().isEmpty()) {
            example.coordinates(parsedEx.coordinates().stream()
                    .map(c -> new Coordinate().type(Coordinate.TypeEnum.fromValue(c.type()))
                            .name(c.name()).label(c.label()).version(c.version()))
                    .toList());
        }
        if (!parsedEx.operatonVersions().isEmpty()) {
            example.operatonVersions(parsedEx.operatonVersions());
        }
        if (!parsedEx.technologies().isEmpty()) {
            example.technologies(parsedEx.technologies().stream()
                    .map(t -> new Technology().name(t.name()).version(t.version()))
                    .toList());
        }
        if (parsedEx.buildSystem() != null) {
            try { example.buildSystem(Example.BuildSystemEnum.fromValue(parsedEx.buildSystem())); }
            catch (IllegalArgumentException e) { log.warn("Unknown buildSystem value in entry '{}': {}", parsedEx.id(), parsedEx.buildSystem()); }
        }
        if (parsedEx.runtime() != null) {
            try { example.runtime(Example.RuntimeEnum.fromValue(parsedEx.runtime())); }
            catch (IllegalArgumentException e) { log.warn("Unknown runtime value in entry '{}': {}", parsedEx.id(), parsedEx.runtime()); }
        }
        if (parsedEx.complexity() != null) {
            try { example.complexity(Example.ComplexityEnum.fromValue(parsedEx.complexity())); }
            catch (IllegalArgumentException e) { log.warn("Unknown complexity value in entry '{}': {}", parsedEx.id(), parsedEx.complexity()); }
        }
        if (parsedEx.lastUpdated() != null) {
            try { example.lastUpdated(java.time.LocalDate.parse(parsedEx.lastUpdated())); }
            catch (Exception e) { log.warn("Could not parse lastUpdated date in entry '{}': {}", parsedEx.id(), parsedEx.lastUpdated()); }
        }
        if (!parsedEx.tags().isEmpty()) {
            List<Tag> modelTags = parsedEx.tags().stream()
                    .map(t -> new Tag().label(t.label()).category(mapTagCategory(t.category())))
                    .toList();
            example.tags(modelTags);
        }
        if (!parsedEx.authors().isEmpty()) {
            List<Author> modelAuthors = parsedEx.authors().stream()
                    .map(a -> new Author().name(a.name()).url(a.url()))
                    .toList();
            example.authors(modelAuthors);
        }

        return example;
    }

    /** Returns the directory containing a descriptor, e.g., "examples/foo" for "examples/foo/.operaton-starter.yml". */
    private static String descriptorDir(String descriptorPath) {
        int slash = descriptorPath.lastIndexOf('/');
        return slash < 0 ? "" : descriptorPath.substring(0, slash);
    }

    /**
     * Resolves an example's path relative to its descriptor's directory.
     *
     * <p>Resolution rules:
     * <ul>
     *   <li>null or empty path → defaults to "." → resolves to the descriptor dir ("" for a root-level descriptor)</li>
     *   <li>"." → same as above</li>
     *   <li>non-empty path → prepend descriptor dir (empty dir leaves path unchanged for backward compat)</li>
     * </ul>
     */
    static String resolveExamplePath(String descriptorDir, String examplePath) {
        String effective = (examplePath == null || examplePath.isEmpty()) ? "." : examplePath;
        if (effective.equals(".")) {
            return descriptorDir;  // "" for root-level descriptor, "examples/foo" for sub-dir
        }
        return descriptorDir.isEmpty() ? effective : descriptorDir + "/" + effective;
    }

    /**
     * Maps a manifest tag category string (lowercase) to a TagCategory enum value.
     * Unknown categories fall back to TECHNOLOGY.
     */
    private TagCategory mapTagCategory(String category) {
        if (category == null) {
            return TagCategory.TECHNOLOGY;
        }
        return switch (category.toLowerCase()) {
            case "concept", "bpmn_concept", "bpmn-concept" -> TagCategory.BPMN_CONCEPT;
            case "runtime" -> TagCategory.RUNTIME;
            case "integration", "technology" -> TagCategory.TECHNOLOGY;
            case "platform" -> TagCategory.PLATFORM;
            case "standard" -> TagCategory.STANDARD;
            case "build_system", "build-system", "buildsystem" -> TagCategory.BUILD_SYSTEM;
            case "complexity" -> TagCategory.COMPLEXITY;
            default -> TagCategory.TECHNOLOGY;
        };
    }

    /**
     * Internal record to carry both SourceState and ExampleSourceStatus from loadSourceWithStatus.
     */
    private record LoadSourceResult(
            ExampleSnapshot.SourceState sourceState,
            ExampleSourceStatus status
    ) {}
}
