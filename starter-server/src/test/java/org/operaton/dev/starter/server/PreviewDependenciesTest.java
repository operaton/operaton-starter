package org.operaton.dev.starter.server;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.util.stream.Collectors;
import java.util.stream.IntStream;

import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** Real HTTP boundary: POST /api/v1/preview and the limits of GET/POST /api/v1/generate for dependencies. */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class PreviewDependenciesTest {

    private static final String AMQP = "io.example.connector:amqp-starter:0.1.0";

    private final HttpClient httpClient = HttpClient.newHttpClient();

    @LocalServerPort
    private int port;

    private HttpResponse<String> post(String path, String json) throws Exception {
        return httpClient.send(
            HttpRequest.newBuilder(URI.create("http://localhost:" + port + path))
                .header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(json))
                .build(),
            HttpResponse.BodyHandlers.ofString());
    }

    private static String config(String dependenciesJson) {
        return """
            {"projectType":"PROCESS_APPLICATION","buildSystem":"MAVEN",
             "groupId":"com.example","artifactId":"my-process","projectName":"My Process",
             "dependencies":%s}""".formatted(dependenciesJson);
    }

    @Test
    void preview_renders_dependencies_into_pom() throws Exception {
        var response = post("/api/v1/preview",
            "{\"templateId\":\"process-application/maven/pom.xml.jte\",\"config\":"
                + config("[\"" + AMQP + "\"]") + "}");

        assertEquals(200, response.statusCode(), response.body());
        assertTrue(response.body().contains("<artifactId>amqp-starter</artifactId>"), response.body());
        assertTrue(response.body().contains("<version>0.1.0</version>"), response.body());
    }

    @Test
    void preview_without_dependencies_renders_no_extra_dependency() throws Exception {
        var response = post("/api/v1/preview",
            "{\"templateId\":\"process-application/maven/pom.xml.jte\",\"config\":"
                + config("[]") + "}");

        assertEquals(200, response.statusCode(), response.body());
        assertTrue(!response.body().contains("amqp-starter"), response.body());
    }

    @org.junit.jupiter.params.ParameterizedTest
    @org.junit.jupiter.params.provider.ValueSource(strings = {
        "[\"io.example:a:1.0</version><x>\"]",
        "[\"io.example:a:1.+\"]",
        "[\"io.example:a:1.0\",\"io.example:a:2.0\"]",
        "[\"org.operaton.bpm:operaton-bpm-junit5:1.0\"]"
    })
    void preview_rejects_invalid_dependencies_as_client_error(String dependencies) throws Exception {
        var response = post("/api/v1/preview",
            "{\"templateId\":\"process-application/maven/pom.xml.jte\",\"config\":"
                + config(dependencies) + "}");

        assertEquals(400, response.statusCode(), response.body());
        assertTrue(response.body().contains("\"status\":400"), response.body());
    }

    @Test
    void preview_of_a_template_without_config_is_a_client_error() throws Exception {
        var response = post("/api/v1/preview",
            "{\"templateId\":\"process-application/maven/pom.xml.jte\"}");

        assertEquals(400, response.statusCode(), response.body());
    }

    @Test
    void generate_post_rejects_more_than_30_dependencies() throws Exception {
        String deps = IntStream.range(0, 31).mapToObj(i -> "\"io.example:a" + i + ":1.0\"")
            .collect(Collectors.joining(",", "[", "]"));
        assertEquals(400, post("/api/v1/generate", config(deps)).statusCode());
    }

    @Test
    void generate_get_rejects_more_than_30_dependencies() throws Exception {
        String query = IntStream.range(0, 31).mapToObj(i -> "dependencies=io.example:a" + i + ":1.0")
            .collect(Collectors.joining("&"));
        var response = httpClient.send(
            HttpRequest.newBuilder(URI.create("http://localhost:" + port
                + "/api/v1/generate?groupId=com.example&artifactId=my-process&projectName=P&" + query)).build(),
            HttpResponse.BodyHandlers.ofString());
        assertEquals(400, response.statusCode(), response.body());
    }

    @Test
    void generate_get_rejects_one_artifact_in_two_versions() throws Exception {
        var response = httpClient.send(
            HttpRequest.newBuilder(URI.create("http://localhost:" + port
                + "/api/v1/generate?groupId=com.example&artifactId=my-process&projectName=P"
                + "&dependencies=io.example:a:1.0&dependencies=io.example:a:2.0")).build(),
            HttpResponse.BodyHandlers.ofString());
        assertEquals(400, response.statusCode(), response.body());
    }
}
