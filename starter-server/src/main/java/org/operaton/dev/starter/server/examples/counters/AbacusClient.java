package org.operaton.dev.starter.server.examples.counters;

import io.github.bucket4j.Bandwidth;
import io.github.bucket4j.Bucket;
import org.operaton.dev.starter.server.config.StarterProperties;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Minimal client for the Abacus counter service. All calls share one outbound token bucket
 * and block until a token is available.
 */
@Component
public class AbacusClient {

    private static final Duration TIMEOUT = Duration.ofSeconds(5);
    private static final int MAX_BODY_BYTES = 8 * 1024;
    private static final Pattern KEY_NOT_FOUND = Pattern.compile("\"error\"\\s*:\\s*\"[^\"]*Key not found");
    private static final Pattern VALUE = Pattern.compile("\"value\"\\s*:\\s*(\\d{1,18})\\b");

    private final String baseUrl;
    private final String namespace;
    private final HttpClient http;
    private final Bucket readBucket;
    private final Bucket writeBucket;

    @Autowired
    public AbacusClient(StarterProperties properties) {
        this(properties.examples().counters().baseUrl(),
                properties.examples().counters().namespace(),
                properties.examples().counters().requestsPer10Seconds());
    }

    AbacusClient(String baseUrl, String namespace, int requestsPer10Seconds) {
        validateBaseUrl(baseUrl);
        this.baseUrl = baseUrl.endsWith("/") ? baseUrl.substring(0, baseUrl.length() - 1) : baseUrl;
        this.namespace = namespace;
        this.http = HttpClient.newBuilder().connectTimeout(TIMEOUT).build();
        // Writes (user actions) and scheduled reads get separate budgets so refresh never waits on writes.
        int writes = Math.max(1, requestsPer10Seconds * 2 / 5);
        int reads = Math.max(1, requestsPer10Seconds - writes);
        this.writeBucket = bucket(writes);
        this.readBucket = bucket(reads);
    }

    private static Bucket bucket(int perTenSeconds) {
        return Bucket.builder()
                .addLimit(Bandwidth.builder()
                        .capacity(perTenSeconds)
                        .refillIntervally(perTenSeconds, Duration.ofSeconds(10))
                        .build())
                .build();
    }

    static void validateBaseUrl(String baseUrl) {
        URI uri;
        try {
            uri = URI.create(baseUrl);
        } catch (IllegalArgumentException e) {
            throw new IllegalArgumentException("Invalid starter.examples.counters.base-url '" + baseUrl + "'", e);
        }
        String scheme = uri.getScheme();
        String host = uri.getHost();
        boolean local = "localhost".equals(host) || "127.0.0.1".equals(host);
        if (host == null || !("https".equals(scheme) || ("http".equals(scheme) && local))) {
            throw new IllegalArgumentException("starter.examples.counters.base-url must use https "
                    + "(http only for localhost/127.0.0.1), was '" + baseUrl + "'");
        }
    }

    /** Current value of the key; a missing key counts as 0. */
    public long get(String key) throws IOException {
        Response response = send("get", key, readBucket);
        if (response.status() == 404) {
            if (KEY_NOT_FOUND.matcher(response.body()).find()) {
                return 0L;
            }
            throw new IOException("Abacus get " + key + " failed with status 404 (not a key-not-found response)");
        }
        return parse(response, "get", key);
    }

    /** Increments the key by one (creating it if missing) and returns the new value. */
    public long hit(String key) throws IOException {
        return parse(send("hit", key, writeBucket), "hit", key);
    }

    private record Response(int status, String body) {
    }

    private Response send(String op, String key, Bucket bucket) throws IOException {
        try {
            bucket.asBlocking().consume(1);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new IOException("Interrupted while waiting for the Abacus request budget (" + op + " " + key + ")", e);
        }
        HttpRequest request = HttpRequest.newBuilder(URI.create(baseUrl + "/" + op + "/" + namespace + "/" + key))
                .timeout(TIMEOUT)
                .GET()
                .build();
        try {
            HttpResponse<java.io.InputStream> response = http.send(request, HttpResponse.BodyHandlers.ofInputStream());
            try (java.io.InputStream in = response.body()) {
                String body = new String(in.readNBytes(MAX_BODY_BYTES), java.nio.charset.StandardCharsets.UTF_8);
                return new Response(response.statusCode(), body);
            }
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new IOException("Interrupted during Abacus " + op + " " + key, e);
        }
    }

    private long parse(Response response, String op, String key) throws IOException {
        int status = response.status();
        if (status < 200 || status >= 300) {
            throw new IOException("Abacus " + op + " " + key + " failed with status " + status);
        }
        Matcher m = VALUE.matcher(response.body());
        if (!m.find()) {
            throw new IOException("Abacus " + op + " " + key + " returned an unparseable body (status " + status + ")");
        }
        return Long.parseLong(m.group(1));
    }
}
