package org.operaton.dev.starter.server.examples;

import org.operaton.dev.starter.server.model.Example;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/**
 * Immutable snapshot of examples loaded from all configured sources.
 *
 * <p>Each source may succeed (examples loaded) or fail (outcome like "skipped:timeout").
 * The snapshot captures per-source state: source token, outcome, examples list,
 * resolved SHA, and last fetch timestamp.
 *
 * <p>Also carries a list of {@link ExampleSourceStatus} entries for each load attempt,
 * used for diagnostics via the refresh endpoint and actuator.
 *
 * <p>Thread-safe: once created, snapshots are never mutated. New snapshots are created
 * and swapped atomically via {@link ExampleRegistry}.
 */
public record ExampleSnapshot(
        List<SourceState> sources,
        List<ExampleSourceStatus> statuses
) {
    public ExampleSnapshot {
        // Defensive copy and unmodifiable list
        sources = Collections.unmodifiableList(new ArrayList<>(sources));
        statuses = Collections.unmodifiableList(new ArrayList<>(statuses));
    }

    /**
     * Convenience constructor for backward compatibility when no statuses are available.
     *
     * @param sources the list of source states
     * @return a new ExampleSnapshot with empty statuses list
     */
    public static ExampleSnapshot of(List<SourceState> sources) {
        return new ExampleSnapshot(sources, List.of());
    }

    /**
     * Per-source state captured in the snapshot.
     *
     * @param source the source repository token (e.g., "owner/repo" or "owner/repo@ref")
     * @param outcome "success" or "skipped:<reason>" (e.g., "skipped:timeout", "skipped:http-404")
     * @param examples list of loaded examples (empty if source failed)
     * @param resolvedSha the resolved commit SHA if successful; null if skipped
     * @param lastFetchedAt ISO-8601 timestamp of the fetch attempt
     */
    public record SourceState(
            String source,
            String outcome,
            List<Example> examples,
            String resolvedSha,
            String lastFetchedAt
    ) {
        public SourceState {
            // Defensive copy and unmodifiable list
            examples = Collections.unmodifiableList(new ArrayList<>(examples));
        }
    }

    /** A located example with the owner and repo of the source it came from. */
    public record Match(String owner, String repo, Example example) {
        public String sourceRepo() {
            return owner + "/" + repo;
        }
    }

    /**
     * Exact lookup: a source matches when its token equals {@code owner/repo} or is
     * {@code owner/repo@ref}; a mere prefix (e.g. {@code owner/repo-x}) never matches.
     */
    public java.util.Optional<Match> find(String owner, String repo, String exampleId) {
        if (owner.indexOf('@') >= 0 || repo.indexOf('@') >= 0) {
            return java.util.Optional.empty();
        }
        String r = owner + "/" + repo;
        for (SourceState source : sources) {
            if (!source.source().equals(r) && !source.source().startsWith(r + "@")) {
                continue;
            }
            for (Example example : source.examples()) {
                if (exampleId.equals(example.getId())) {
                    return java.util.Optional.of(new Match(owner, repo, example));
                }
            }
        }
        return java.util.Optional.empty();
    }

    /**
     * Returns all examples from all sources in a single flat list.
     * Useful for the metadata response.
     */
    public List<Example> allExamples() {
        return sources.stream().flatMap(s -> s.examples().stream()).toList();
    }
}
