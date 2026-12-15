package org.operaton.dev.starter.server;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.util.List;

import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class PreviewControllerTest {

    private static final String VALID_CONFIG = """
        {"groupId":"com.example","artifactId":"my-process","projectName":"My Process",
         "projectType":"PROCESS_APPLICATION","buildSystem":"MAVEN","javaVersion":17}""";

    private final HttpClient httpClient = HttpClient.newHttpClient();

    @LocalServerPort
    private int port;

    private HttpResponse<String> preview(String body) throws Exception {
        return httpClient.send(
            HttpRequest.newBuilder(URI.create("http://localhost:" + port + "/api/v1/preview"))
                .header("Content-Type", "application/json")
                .header("Accept", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(body))
                .build(),
            HttpResponse.BodyHandlers.ofString());
    }

    private HttpResponse<String> previewStatic(String templateId) throws Exception {
        String escaped = templateId.replace("\\", "\\\\").replace("\"", "\\\"");
        return preview("{\"templateId\":\"" + escaped + "\"}");
    }

    @Test
    void listed_static_resource_previews() throws Exception {
        var response = previewStatic("process-application/banner.txt");
        assertEquals(200, response.statusCode());
        assertTrue(response.body().contains("\"content\":\""));
    }

    @Test
    void unlisted_or_traversal_template_ids_return_404_without_leaking_content() throws Exception {
        for (String id : List.of(
                "application.properties",
                "META-INF/MANIFEST.MF",
                "../application.properties",
                "/etc/passwd",
                "process-application/../application.properties",
                "..\\application.properties",
                "file:/etc/passwd",
                "process-application/other.txt")) {
            var response = previewStatic(id);
            assertEquals(404, response.statusCode(), "templateId " + id);
            assertFalse(response.body().contains("\"content\""), "leak for " + id);
            assertFalse(response.body().contains("spring") || response.body().contains("root:"),
                "leak for " + id);
        }
    }

    @Test
    void jte_template_ids_that_are_paths_return_404() throws Exception {
        for (String id : List.of("../../x.jte", "/etc/x.jte", "common\\README.md.jte",
                "file:common/README.md.jte", "common/../common/README.md.jte")) {
            var response = preview("{\"templateId\":\"" + id.replace("\\", "\\\\") + "\",\"config\":" + VALID_CONFIG + "}");
            assertEquals(404, response.statusCode(), "templateId " + id);
            assertFalse(response.body().contains("\"content\""), "content for " + id);
        }
    }

    @Test
    void jte_template_renders_with_valid_config() throws Exception {
        var response = preview("{\"templateId\":\"common/README.md.jte\",\"config\":" + VALID_CONFIG + "}");
        assertEquals(200, response.statusCode());
        assertTrue(response.body().contains("my-process") || response.body().contains("My Process"));
    }

    @Test
    void invalid_config_returns_400() throws Exception {
        String blank = VALID_CONFIG.replace("\"groupId\":\"com.example\"", "\"groupId\":\"\"");
        var response = preview("{\"templateId\":\"common/README.md.jte\",\"config\":" + blank + "}");
        assertEquals(400, response.statusCode());
    }

    @Test
    void jte_template_without_config_returns_400() throws Exception {
        var response = preview("{\"templateId\":\"common/README.md.jte\"}");
        assertEquals(400, response.statusCode());
    }
}
