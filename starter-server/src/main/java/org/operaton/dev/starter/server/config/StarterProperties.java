package org.operaton.dev.starter.server.config;

import org.operaton.dev.starter.templates.model.ProjectConfig;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

import jakarta.annotation.PostConstruct;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.time.Duration;
import java.util.List;
import java.util.regex.Pattern;

/**
 * Configuration properties for self-hosting defaults, CORS, and examples.
 *
 * <p>All values are overridable via environment variables using Spring's relaxed binding:
 * <ul>
 *   <li>{@code STARTER_DEFAULTS_GROUP_ID} → {@code starter.defaults.group-id}</li>
 *   <li>{@code STARTER_DEFAULTS_MAVEN_REGISTRY} → {@code starter.defaults.maven-registry}</li>
 *   <li>{@code STARTER_DEFAULTS_OPERATON_VERSION} → {@code starter.defaults.operaton-version}</li>
 *   <li>{@code STARTER_CORS_ALLOWED_ORIGINS} → {@code starter.cors.allowed-origins}</li>
 *   <li>{@code STARTER_EXAMPLES_REPOSITORIES} → {@code starter.examples.repositories}</li>
 *   <li>{@code STARTER_EXAMPLES_CACHE_DIR} → {@code starter.examples.cache.dir}</li>
 *   <li>{@code STARTER_EXAMPLES_CACHE_MAXSIZEMB} → {@code starter.examples.cache.max-size-mb}</li>
 *   <li>{@code STARTER_EXAMPLES_MAXDOWNLOADSIZEMB} → {@code starter.examples.max-download-size-mb}</li>
 *   <li>{@code STARTER_EXAMPLES_COUNTERS_ENABLED} → {@code starter.examples.counters.enabled}</li>
 *   <li>{@code STARTER_EXAMPLES_COUNTERS_BASEURL} → {@code starter.examples.counters.base-url}</li>
 *   <li>{@code STARTER_EXAMPLES_COUNTERS_NAMESPACE} → {@code starter.examples.counters.namespace}</li>
 *   <li>{@code STARTER_EXAMPLES_COUNTERS_REFRESHINTERVAL} → {@code starter.examples.counters.refresh-interval}</li>
 *   <li>{@code STARTER_EXAMPLES_COUNTERS_REQUESTSPER10SECONDS} → {@code starter.examples.counters.requests-per10seconds}</li>
 *   <li>{@code STARTER_EXAMPLES_COUNTERS_STORE} → {@code starter.examples.counters.store} ({@code file} or {@code abacus})</li>
 *   <li>{@code STARTER_EXAMPLES_COUNTERS_FILE} → {@code starter.examples.counters.file}</li>
 * </ul>
 */
@ConfigurationProperties(prefix = "starter")
public record StarterProperties(
        @DefaultValue Defaults defaults,
        @DefaultValue Cors cors,
        @DefaultValue Examples examples
) {
    private static final Logger log = LoggerFactory.getLogger(StarterProperties.class);
    /** Registry URLs are rendered verbatim into pom.xml and Gradle files: no quotes, '$', '&', '<' or whitespace. */
    static final Pattern MAVEN_REGISTRY_REGEX = Pattern.compile("^https?://[A-Za-z0-9._~:/@%+\\-]+$");
    private static final Pattern SOURCE_TOKEN_REGEX = Pattern.compile(
            "^[A-Za-z0-9._-]+/[A-Za-z0-9._-]+(@[A-Za-z0-9._/-]+)?$"
    );

    @PostConstruct
    public void validate() {
        validateDefaults(defaults);
        if (examples != null && examples.repositories != null) {
            examples.repositories.removeIf(token -> {
                if (!SOURCE_TOKEN_REGEX.matcher(token).matches()) {
                    log.warn("Invalid source token dropped from starter.examples.repositories: '{}'. " +
                            "Token must match pattern: ^[A-Za-z0-9._-]+/[A-Za-z0-9._-]+(@[A-Za-z0-9._/-]+)?$",
                            token);
                    return true;
                }
                return false;
            });
        }
    }

    /**
     * The defaults are rendered into generated build files like request values, so an invalid one
     * fails startup instead of pre-filling a value every request would reject (or worse, inject).
     */
    static void validateDefaults(Defaults defaults) {
        if (defaults == null) {
            return;
        }
        String groupId = defaults.groupId();
        if (groupId == null
                || groupId.length() > ProjectConfig.GROUP_ID_MAX_LENGTH
                || !ProjectConfig.GROUP_ID_PATTERN.matcher(groupId).matches()) {
            throw new IllegalStateException("starter.defaults.group-id '" + groupId + "' must match "
                    + ProjectConfig.GROUP_ID_PATTERN.pattern() + " (at most "
                    + ProjectConfig.GROUP_ID_MAX_LENGTH + " characters)");
        }
        for (String segment : groupId.split("\\.")) {
            if (ProjectConfig.JAVA_RESERVED_WORDS.contains(segment)) {
                throw new IllegalStateException("starter.defaults.group-id '" + groupId
                        + "' contains the Java reserved word '" + segment + "'");
            }
        }
        String operatonVersion = defaults.operatonVersion();
        if (operatonVersion != null && !operatonVersion.isEmpty()
                && (operatonVersion.length() > ProjectConfig.VERSION_MAX_LENGTH
                    || !ProjectConfig.VERSION_PATTERN.matcher(operatonVersion).matches())) {
            throw new IllegalStateException("starter.defaults.operaton-version '" + operatonVersion
                    + "' must match " + ProjectConfig.VERSION_PATTERN.pattern());
        }
        String mavenRegistry = defaults.mavenRegistry();
        if (mavenRegistry != null && !mavenRegistry.isEmpty()
                && !MAVEN_REGISTRY_REGEX.matcher(mavenRegistry).matches()) {
            throw new IllegalStateException("starter.defaults.maven-registry '" + mavenRegistry
                    + "' must be an http(s) URL matching " + MAVEN_REGISTRY_REGEX.pattern());
        }
    }

    public record Defaults(
            @DefaultValue("org.operaton.example") String groupId,
            @DefaultValue("") String mavenRegistry,
            @DefaultValue("") String operatonVersion
    ) {}

    public record Cors(
            @DefaultValue("https://start.operaton.org") List<String> allowedOrigins
    ) {}

    public record Examples(
            @DefaultValue("operaton/operaton-examples") List<String> repositories,
            @DefaultValue Cache cache,
            @DefaultValue("50") long maxDownloadSizeMb,
            @DefaultValue Counters counters
    ) {
        /**
         * Like/download counters kept in the public Abacus counter service.
         *
         * @param enabled switches counting on or off
         * @param baseUrl Abacus base URL
         * @param namespace Abacus namespace; must match {@code ^[a-z0-9]{3,64}$}
         * @param refreshInterval delay between cache refreshes
         * @param requestsPer10Seconds outbound request budget per 10 seconds for all Abacus calls
         * @param store {@code file} (simulated, persisted locally; default) or {@code abacus} (the public service)
         * @param file counter file used by the {@code file} store; default {@code ~/.operaton-starter/counters.json}
         */
        public record Counters(
                @DefaultValue("true") boolean enabled,
                @DefaultValue("https://abacus.jasoncameron.dev") String baseUrl,
                @DefaultValue("operatonstarter") String namespace,
                @DefaultValue("PT5M") Duration refreshInterval,
                @DefaultValue("25") int requestsPer10Seconds,
                @DefaultValue("file") Store store,
                Path file
        ) {
            /** Where counters are kept. */
            public enum Store { FILE, ABACUS }

            private static final Pattern NAMESPACE_REGEX = Pattern.compile("^[a-z0-9]{3,64}$");

            public Counters {
                if (store == null) {
                    throw new IllegalArgumentException("starter.examples.counters.store must be 'file' or 'abacus'");
                }
                if (file == null) {
                    file = Paths.get(System.getProperty("user.home"), ".operaton-starter", "counters.json");
                }
                if (namespace == null || !NAMESPACE_REGEX.matcher(namespace).matches()) {
                    throw new IllegalArgumentException(
                            "Invalid starter.examples.counters.namespace '" + namespace
                                    + "': must match ^[a-z0-9]{3,64}$");
                }
                if (refreshInterval == null || refreshInterval.compareTo(Duration.ofSeconds(30)) < 0) {
                    throw new IllegalArgumentException(
                            "starter.examples.counters.refresh-interval must be >= PT30S, was " + refreshInterval);
                }
                if (requestsPer10Seconds < 2) {
                    // split into a write bucket and a read bucket of at least 1 each
                    throw new IllegalArgumentException(
                            "starter.examples.counters.requests-per10seconds must be >= 2, was "
                                    + requestsPer10Seconds);
                }
            }
        }

        public record Cache(
                Path dir,
                @DefaultValue("512") long maxSizeMb
        ) {
            public Cache(Path dir, long maxSizeMb) {
                this.dir = dir != null ? dir : Paths.get(
                        System.getProperty("java.io.tmpdir"),
                        "operaton-starter",
                        "examples-cache"
                );
                this.maxSizeMb = maxSizeMb;
            }
        }
    }
}
