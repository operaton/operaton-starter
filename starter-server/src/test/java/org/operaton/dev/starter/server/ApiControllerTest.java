package org.operaton.dev.starter.server;

import java.io.ByteArrayInputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

@SpringBootTest(
    webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
    properties = "starter.defaults.group-id=com.bank"
)
class ApiControllerTest {

    private final HttpClient httpClient = HttpClient.newHttpClient();

    @LocalServerPort
    private int port;

    @Test
    void metadata_exposes_configured_default_group_id() throws Exception {
        var response = httpClient.send(
            HttpRequest.newBuilder(URI.create("http://localhost:" + port + "/api/v1/metadata"))
                .header("Accept", "application/json")
                .build(),
            HttpResponse.BodyHandlers.ofString()
        );

        assertEquals(200, response.statusCode());
        assertTrue(response.body().contains("\"defaultGroupId\":\"com.bank\""));
    }

    @Test
    void metadata_returns_preview_content_for_template_entries() throws Exception {
        var response = httpClient.send(
            HttpRequest.newBuilder(URI.create("http://localhost:" + port + "/api/v1/metadata"))
                .header("Accept", "application/json")
                .build(),
            HttpResponse.BodyHandlers.ofString()
        );

        assertEquals(200, response.statusCode());
        assertTrue(response.body().contains("\"previewContent\":\""),
            "Expected metadata to include at least one non-null previewContent on a template entry");
    }

    @Test
    void metadata_and_generate_default_to_java_21() throws Exception {
        var metadata = httpClient.send(
            HttpRequest.newBuilder(URI.create("http://localhost:" + port + "/api/v1/metadata")).build(),
            HttpResponse.BodyHandlers.ofString());
        assertEquals(200, metadata.statusCode());
        assertTrue(metadata.body().matches("(?s).*\"javaVersions\":\\{[^}]*\"default\":21.*"),
            "metadata javaVersions default must be 21: " + metadata.body());
    }

    @Test
    void generate_endpoint_supports_query_parameters_for_ide_deep_links() throws Exception {
        var response = httpClient.send(
            HttpRequest.newBuilder(URI.create(
                    "http://localhost:" + port +
                        "/api/v1/generate?groupId=com.example" +
                        "&artifactId=my-process" +
                        "&projectName=My%20Process" +
                        "&projectType=PROCESS_APPLICATION" +
                        "&buildSystem=MAVEN" +
                        "&javaVersion=17"))
                .header("Accept", "application/zip")
                .build(),
            HttpResponse.BodyHandlers.ofByteArray()
        );

        assertEquals(200, response.statusCode());
        assertEquals("application/zip", response.headers().firstValue("content-type").orElseThrow());
        assertEquals("attachment; filename=\"my-process.zip\"",
            response.headers().firstValue("content-disposition").orElseThrow());
        assertTrue(response.body().length > 0);
    }

    private static final String AMQP_STARTER =
        "io.github.kthoms.operaton.connector.amqp:amqp-connector-spring-boot-starter:0.1.0";
    private static final String MAIL_STARTER =
        "io.github.kthoms.operaton.connector.mail:mail-connector-spring-boot-starter:0.2.0";

    @Test
    void generate_get_adds_repeated_dependencies_to_the_build_file() throws Exception {
        var response = httpClient.send(
            HttpRequest.newBuilder(URI.create(
                    "http://localhost:" + port +
                        "/api/v1/generate?groupId=com.example&artifactId=my-process" +
                        "&projectName=My%20Process&buildSystem=MAVEN" +
                        "&dependencies=" + AMQP_STARTER + "&dependencies=" + MAIL_STARTER))
                .build(),
            HttpResponse.BodyHandlers.ofByteArray()
        );

        assertEquals(200, response.statusCode());
        String pom = entryEndingWith(response.body(), "pom.xml");
        assertDependency(pom, "io.github.kthoms.operaton.connector.amqp",
            "amqp-connector-spring-boot-starter", "0.1.0");
        assertDependency(pom, "io.github.kthoms.operaton.connector.mail",
            "mail-connector-spring-boot-starter", "0.2.0");
    }

    @Test
    void generate_post_adds_dependencies_to_the_gradle_build_file() throws Exception {
        var response = postGenerate("""
            {"projectType":"PROCESS_APPLICATION","buildSystem":"GRADLE_KOTLIN",
             "groupId":"com.example","artifactId":"my-process","projectName":"My Process",
             "dependencies":["%s"]}""".formatted(AMQP_STARTER));

        assertEquals(200, response.statusCode());
        String build = new String(entryBytes(response.body(), "build.gradle.kts"), StandardCharsets.UTF_8);
        assertTrue(build.contains("implementation(\"" + AMQP_STARTER + "\")"), build);
    }

    @ParameterizedTest
    @ValueSource(strings = {
        "io.example:no-version",
        "io.example:a:1.0:extra",
        "io.example:a:1.0</version><x>",
        "io.example:a:1.0\\\" + evil",
        "io.example:a:1.+",
        "org.operaton.bpm.springboot:operaton-bpm-spring-boot-starter-webapp:1.0.0"
    })
    void generate_post_rejects_malformed_dependencies(String dependency) throws Exception {
        var response = postGenerate("""
            {"projectType":"PROCESS_APPLICATION","buildSystem":"MAVEN",
             "groupId":"com.example","artifactId":"my-process","projectName":"My Process",
             "dependencies":["%s"]}""".formatted(dependency));

        assertEquals(400, response.statusCode());
    }

    @Test
    void generate_get_rejects_malformed_dependency() throws Exception {
        var response = httpClient.send(
            HttpRequest.newBuilder(URI.create(
                    "http://localhost:" + port +
                        "/api/v1/generate?groupId=com.example&artifactId=my-process" +
                        "&projectName=My%20Process&dependencies=io.example:no-version"))
                .build(),
            HttpResponse.BodyHandlers.ofString()
        );

        assertEquals(400, response.statusCode());
        assertTrue(response.body().contains("io.example:no-version"), response.body());
    }

    @Test
    void generate_post_rejects_one_artifact_in_two_versions() throws Exception {
        var response = postGenerate("""
            {"projectType":"PROCESS_APPLICATION","buildSystem":"MAVEN",
             "groupId":"com.example","artifactId":"my-process","projectName":"My Process",
             "dependencies":["io.example:a:1.0","io.example:a:2.0"]}""");

        assertEquals(400, response.statusCode());
    }

    private HttpResponse<byte[]> postGenerate(String json) throws Exception {
        return httpClient.send(
            HttpRequest.newBuilder(URI.create("http://localhost:" + port + "/api/v1/generate"))
                .header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(json))
                .build(),
            HttpResponse.BodyHandlers.ofByteArray()
        );
    }

    private static void assertDependency(String pom, String groupId, String artifactId, String version) {
        String compact = pom.replaceAll("\\s+", "");
        assertTrue(compact.contains("<dependency><groupId>" + groupId + "</groupId><artifactId>"
                + artifactId + "</artifactId><version>" + version + "</version></dependency>"),
            pom);
    }

    private static String entryEndingWith(byte[] zip, String suffix) throws Exception {
        return new String(entryBytes(zip, suffix), StandardCharsets.UTF_8);
    }

    private static byte[] entryBytes(byte[] zip, String suffix) throws Exception {
        try (var in = new ZipInputStream(new ByteArrayInputStream(zip))) {
            for (ZipEntry e = in.getNextEntry(); e != null; e = in.getNextEntry()) {
                if (e.getName().equals(suffix) || e.getName().endsWith("/" + suffix)) {
                    return in.readAllBytes();
                }
            }
        }
        throw new AssertionError("No ZIP entry ending with " + suffix);
    }

    @org.junit.jupiter.params.ParameterizedTest
    @org.junit.jupiter.params.provider.ValueSource(strings = {
        "groupId=x%3C%2FgroupId%3E%3Cbuild%3E&artifactId=a&projectName=p",
        "groupId=com.example&artifactId=..%2F..%2Fx&projectName=p",
        "groupId=com.example&artifactId=a&projectName=a%27%3B%20println%20%27x",
        "groupId=com.example&artifactId=a&projectName=a%22%20%2B%20System.exit(0)%20%2B%20%22",
        "groupId=com.example&artifactId=a&projectName=p&version=%24%7B%27x%27.execute()%7D",
        "groupId=com.example&artifactId=a&projectName=p&buildSystem=GRADLE_GROOVY&version=1.0%22%3Bx"
    })
    void generate_get_rejects_values_that_would_break_out_of_the_build_file(String query) throws Exception {
        var response = httpClient.send(
            HttpRequest.newBuilder(URI.create("http://localhost:" + port + "/api/v1/generate?" + query)).build(),
            HttpResponse.BodyHandlers.ofString());

        assertEquals(400, response.statusCode(), response.body());
    }

    @Test
    void generate_post_rejects_a_project_name_that_would_break_out_of_the_build_file() throws Exception {
        var response = httpClient.send(
            HttpRequest.newBuilder(URI.create("http://localhost:" + port + "/api/v1/generate"))
                .header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString("""
                    {"projectType":"PROCESS_APPLICATION","buildSystem":"GRADLE_KOTLIN",
                     "groupId":"com.example","artifactId":"a","projectName":"a\\" + x + \\""}"""))
                .build(),
            HttpResponse.BodyHandlers.ofString());

        assertEquals(400, response.statusCode(), response.body());
    }

    @Test
    void generate_get_puts_a_valid_version_into_the_build_file() throws Exception {
        var response = httpClient.send(
            HttpRequest.newBuilder(URI.create("http://localhost:" + port
                + "/api/v1/generate?groupId=com.example&artifactId=my-process&projectName=My%20Process"
                + "&version=2.3.1.Final")).build(),
            HttpResponse.BodyHandlers.ofByteArray());

        assertEquals(200, response.statusCode());
        try (var zip = new java.util.zip.ZipInputStream(new java.io.ByteArrayInputStream(response.body()))) {
            for (var e = zip.getNextEntry(); e != null; e = zip.getNextEntry()) {
                if (e.getName().endsWith("pom.xml")) {
                    String pom = new String(zip.readAllBytes(), java.nio.charset.StandardCharsets.UTF_8);
                    assertTrue(pom.contains("<version>2.3.1.Final</version>"), pom);
                    return;
                }
            }
        }
        throw new AssertionError("no pom.xml in the generated ZIP");
    }
}
