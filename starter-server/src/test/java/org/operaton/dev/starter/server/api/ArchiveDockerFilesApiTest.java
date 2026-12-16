package org.operaton.dev.starter.server.api;

import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;

import java.io.ByteArrayInputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.util.HashSet;
import java.util.Set;
import java.util.zip.ZipInputStream;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** Through Spring MVC: a process archive gets no Docker files on any channel; other types do. */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class ArchiveDockerFilesApiTest {

    private final HttpClient http = HttpClient.newHttpClient();

    @LocalServerPort
    private int port;

    private static Set<String> names(byte[] zip) throws Exception {
        Set<String> names = new HashSet<>();
        try (var zis = new ZipInputStream(new ByteArrayInputStream(zip))) {
            for (var e = zis.getNextEntry(); e != null; e = zis.getNextEntry()) {
                names.add(e.getName());
            }
        }
        return names;
    }

    private HttpResponse<byte[]> get(String query) throws Exception {
        return http.send(HttpRequest.newBuilder(URI.create("http://localhost:" + port
                + "/api/v1/generate?groupId=com.example&artifactId=my-project&projectName=My%20Project&" + query))
                .build(), HttpResponse.BodyHandlers.ofByteArray());
    }

    private HttpResponse<String> post(String path, String body) throws Exception {
        return http.send(HttpRequest.newBuilder(URI.create("http://localhost:" + port + path))
                .header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(body)).build(), HttpResponse.BodyHandlers.ofString());
    }

    @Test
    void get_archive_with_dockerCompose_true_has_no_docker_files() throws Exception {
        var response = get("projectType=PROCESS_ARCHIVE&buildSystem=MAVEN&deploymentTarget=TOMCAT&dockerCompose=true");
        assertEquals(200, response.statusCode());
        var names = names(response.body());
        assertFalse(names.contains("Dockerfile"), names.toString());
        assertFalse(names.contains("docker-compose.yml"), names.toString());
    }

    @Test
    void post_archive_with_dockerCompose_true_has_no_docker_files() throws Exception {
        var response = http.send(HttpRequest.newBuilder(URI.create("http://localhost:" + port + "/api/v1/generate"))
                .header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString("""
                    {"projectType":"PROCESS_ARCHIVE","buildSystem":"GRADLE_KOTLIN","deploymentTarget":"STANDALONE_ENGINE",
                     "groupId":"com.example","artifactId":"my-project","projectName":"My Project","dockerCompose":true}"""))
                .build(), HttpResponse.BodyHandlers.ofByteArray());
        assertEquals(200, response.statusCode());
        var names = names(response.body());
        assertFalse(names.contains("Dockerfile") || names.contains("docker-compose.yml"), names.toString());
    }

    @Test
    void get_application_with_dockerCompose_true_has_both_docker_files() throws Exception {
        var response = get("projectType=PROCESS_APPLICATION&buildSystem=GRADLE_GROOVY&dockerCompose=true");
        assertEquals(200, response.statusCode());
        var names = names(response.body());
        assertTrue(names.contains("Dockerfile") && names.contains("docker-compose.yml"), names.toString());
    }

    @Test
    void preview_of_the_dockerfile_template_follows_the_build_system() throws Exception {
        var maven = post("/api/v1/preview", """
            {"templateId":"common/dockerfile.jte","config":{"groupId":"com.example","artifactId":"my-project",
             "projectName":"My Project","projectType":"DMN_PROJECT","buildSystem":"MAVEN","dockerCompose":true}}""");
        assertEquals(200, maven.statusCode());
        assertTrue(maven.body().contains("./mvnw"), maven.body());
        var gradle = post("/api/v1/preview", """
            {"templateId":"common/dockerfile.jte","config":{"groupId":"com.example","artifactId":"my-project",
             "projectName":"My Project","projectType":"PROCESS_APPLICATION","buildSystem":"GRADLE_KOTLIN","dockerCompose":true}}""");
        assertEquals(200, gradle.statusCode());
        assertTrue(gradle.body().contains("./gradlew") && gradle.body().contains("build.gradle.kts"), gradle.body());
    }
}
