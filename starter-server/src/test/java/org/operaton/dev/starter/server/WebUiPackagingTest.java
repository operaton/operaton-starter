package org.operaton.dev.starter.server;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

/**
 * Guards against packaging a stale web UI (issue #68): the served index.html must reference the
 * bundle built in this reactor build, which embeds the project version.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class WebUiPackagingTest {

    private static final Pattern ENTRY_SCRIPT = Pattern.compile("<script[^>]+src=\"/(assets/index-[^\"]+\\.js)\"");

    private final HttpClient httpClient = HttpClient.newHttpClient();

    @LocalServerPort
    private int port;

    private HttpResponse<String> get(String path) throws Exception {
        return httpClient.send(
            HttpRequest.newBuilder(URI.create("http://localhost:" + port + path)).build(),
            HttpResponse.BodyHandlers.ofString());
    }

    @Test
    void served_web_ui_is_built_for_the_project_version() throws Exception {
        HttpResponse<String> index = get("/index.html");
        assertEquals(200, index.statusCode());
        Matcher matcher = ENTRY_SCRIPT.matcher(index.body());
        assertTrue(matcher.find(), "index.html does not reference an entry bundle");

        HttpResponse<String> bundle = get("/" + matcher.group(1));
        assertEquals(200, bundle.statusCode(), "entry bundle referenced by index.html is not served");

        String version = projectVersion();
        assertTrue(bundle.body().contains("\"" + version + "\""),
            "entry bundle was not built for version " + version);
    }

    @Test
    void missing_static_resource_returns_404() throws Exception {
        HttpResponse<String> response = get("/assets/does-not-exist.js");
        assertEquals(404, response.statusCode());
    }

    private static String projectVersion() {
        String version = System.getProperty("project.version");
        assumeTrue(version != null, "project.version system property not set (set by Maven Surefire)");
        return version;
    }
}
