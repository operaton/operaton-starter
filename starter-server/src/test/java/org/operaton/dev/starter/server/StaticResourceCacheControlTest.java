package org.operaton.dev.starter.server;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Stream;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.MethodSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.ApplicationContext;
import org.springframework.core.io.Resource;
import org.springframework.core.io.support.PathMatchingResourcePatternResolver;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Every release ships jar entries with the same fixed 1980 timestamp. Unhashed files must never be
 * answered with 304 from that timestamp (the browser would keep the previous release's index.html,
 * whose hashed bundles are gone); hashed /assets/ bundles stay long-term cacheable.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class StaticResourceCacheControlTest {

    /**
     * A validator newer than any file's timestamp. In the released jar every entry is dated
     * 1980-02-01, so a browser's If-Modified-Since from the previous release always matches; in
     * the reactor build the files carry real mtimes. A far-future date reproduces "the cached copy
     * looks current" in both cases: any handler still honouring Last-Modified answers 304.
     */
    private static final String STALE_CLIENT_VALIDATOR = "Fri, 01 Jan 2100 00:00:00 GMT";

    private static final Pattern ENTRY_SCRIPT = Pattern.compile("<script[^>]+src=\"/(assets/index-[^\"]+\\.js)\"");

    private final HttpClient httpClient = HttpClient.newHttpClient();

    @LocalServerPort
    private int port;

    @Autowired
    private ApplicationContext context;

    static Stream<String> unhashedPaths() {
        return Stream.of(
            "/",
            "/index.html",
            "/configure",        // SPA route, forwarded to index.html
            "/gallery",          // SPA route, forwarded to index.html
            "/favicon.ico",
            "/openapi.yaml",
            "/api/v1/docs/index.html");
    }

    @ParameterizedTest
    @MethodSource("unhashedPaths")
    void unhashed_file_ignores_if_modified_since_and_must_be_revalidated(String path) throws Exception {
        assertAlwaysServedFresh(path, "GET");
    }

    @Test
    void head_request_for_entry_point_is_never_304() throws Exception {
        assertAlwaysServedFresh("/", "HEAD");
    }

    /**
     * Class guard: every unhashed file packaged under {@code static/} (from starter-web or
     * starter-server), including ones added after this test was written, follows the rule.
     */
    @Test
    void every_packaged_unhashed_static_file_is_never_304() throws Exception {
        List<String> paths = packagedStaticPaths().stream()
            .filter(path -> !path.startsWith("/assets/"))
            .toList();
        assertTrue(paths.contains("/index.html"), "index.html not found among packaged static files: " + paths);
        for (String path : paths) {
            assertAlwaysServedFresh(path, "GET");
        }
    }

    @Test
    void hashed_assets_stay_cacheable_and_revalidate_with_304() throws Exception {
        HttpResponse<String> index = send("/index.html", "GET", null);
        Matcher matcher = ENTRY_SCRIPT.matcher(index.body());
        assertTrue(matcher.find(), "index.html does not reference an entry bundle");
        String asset = "/" + matcher.group(1);

        HttpResponse<String> first = send(asset, "GET", null);
        assertEquals(200, first.statusCode());
        String cacheControl = first.headers().firstValue("Cache-Control").orElse("");
        assertTrue(cacheControl.contains("max-age=31536000"), "Cache-Control was: " + cacheControl);
        assertTrue(cacheControl.contains("immutable"), "Cache-Control was: " + cacheControl);
        String lastModified = first.headers().firstValue("Last-Modified")
            .orElseThrow(() -> new AssertionError("hashed asset must keep Last-Modified"));

        assertEquals(304, send(asset, "GET", lastModified).statusCode());
    }

    @Test
    void every_packaged_hashed_asset_revalidates_with_304() throws Exception {
        List<String> assets = packagedStaticPaths().stream()
            .filter(path -> path.startsWith("/assets/"))
            .toList();
        assertFalse(assets.isEmpty(), "no hashed assets packaged under static/assets/");
        for (String asset : assets) {
            HttpResponse<String> first = send(asset, "GET", null);
            assertEquals(200, first.statusCode(), asset);
            assertTrue(first.headers().firstValue("Cache-Control").orElse("").contains("immutable"),
                "Cache-Control of " + asset);
            String lastModified = first.headers().firstValue("Last-Modified")
                .orElseThrow(() -> new AssertionError("hashed asset must keep Last-Modified: " + asset));
            assertEquals(304, send(asset, "GET", lastModified).statusCode(), asset);
        }
    }

    @Test
    void missing_asset_is_404_and_never_cached_as_immutable() throws Exception {
        HttpResponse<String> response = send("/assets/index-doesnotexist.js", "GET", null);
        assertEquals(404, response.statusCode());
        assertFalse(response.headers().firstValue("Cache-Control").orElse("").contains("immutable"),
            "a missing asset must not be cached for a year");
    }

    private void assertAlwaysServedFresh(String path, String method) throws Exception {
        HttpResponse<String> response = send(path, method, STALE_CLIENT_VALIDATOR);
        assertEquals(200, response.statusCode(), method + " " + path);
        assertEquals("no-cache", response.headers().firstValue("Cache-Control").orElse(null),
            "Cache-Control of " + path);
        assertTrue(response.headers().firstValue("Last-Modified").isEmpty(),
            "Last-Modified must not be sent for " + path);
        assertTrue(response.headers().firstValue("ETag").isEmpty(), "ETag must not be sent for " + path);
    }

    private List<String> packagedStaticPaths() throws Exception {
        Resource[] resources = new PathMatchingResourcePatternResolver(context.getClassLoader())
            .getResources("classpath*:/static/**");
        List<String> paths = new ArrayList<>();
        for (Resource resource : resources) {
            String url = resource.getURL().toString();
            if (url.endsWith("/") || !resource.isReadable()) {
                continue; // directory entry
            }
            int index = url.lastIndexOf("/static/");
            if (index < 0) {
                throw new IllegalStateException("static resource outside a static/ folder: " + url);
            }
            paths.add(url.substring(index + "/static".length()));
        }
        return paths;
    }

    private HttpResponse<String> send(String path, String method, String ifModifiedSince) throws Exception {
        HttpRequest.Builder builder = HttpRequest.newBuilder(URI.create("http://localhost:" + port + path))
            .method(method, HttpRequest.BodyPublishers.noBody());
        if (ifModifiedSince != null) {
            builder.header("If-Modified-Since", ifModifiedSince);
        }
        return httpClient.send(builder.build(), HttpResponse.BodyHandlers.ofString());
    }
}
