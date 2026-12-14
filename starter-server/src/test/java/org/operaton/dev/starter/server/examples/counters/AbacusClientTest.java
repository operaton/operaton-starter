package org.operaton.dev.starter.server.examples.counters;

import com.github.tomakehurst.wiremock.WireMockServer;
import com.github.tomakehurst.wiremock.core.WireMockConfiguration;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.io.IOException;

import static com.github.tomakehurst.wiremock.client.WireMock.*;
import static org.junit.jupiter.api.Assertions.*;

class AbacusClientTest {

    private WireMockServer server;
    private AbacusClient client;

    @BeforeEach
    void setUp() {
        server = new WireMockServer(WireMockConfiguration.options().dynamicPort());
        server.start();
        client = new AbacusClient("http://localhost:" + server.port(), "operatonstarter", 100);
    }

    @AfterEach
    void tearDown() {
        server.stop();
    }

    @Test
    void get_returns_value() throws IOException {
        server.stubFor(get("/get/operatonstarter/k1").willReturn(okJson("{\"value\": 42}")));
        assertEquals(42L, client.get("k1"));
    }

    @Test
    void get_404_is_zero() throws IOException {
        server.stubFor(get("/get/operatonstarter/k1").willReturn(notFound().withBody("{\"error\":\"Key not found\"}")));
        assertEquals(0L, client.get("k1"));
    }

    @Test
    void hit_returns_new_value() throws IOException {
        server.stubFor(get("/hit/operatonstarter/k1").willReturn(okJson("{\"value\":7}")));
        assertEquals(7L, client.hit("k1"));
    }

    @Test
    void status_429_throws_with_status() {
        server.stubFor(get("/hit/operatonstarter/k1").willReturn(aResponse().withStatus(429).withHeader("Retry-After", "5")));
        IOException e = assertThrows(IOException.class, () -> client.hit("k1"));
        assertTrue(e.getMessage().contains("429"));
    }

    @Test
    void status_500_throws_with_status() {
        server.stubFor(get("/get/operatonstarter/k1").willReturn(serverError()));
        IOException e = assertThrows(IOException.class, () -> client.get("k1"));
        assertTrue(e.getMessage().contains("500"));
    }

    @Test
    void malformed_json_throws() {
        server.stubFor(get("/get/operatonstarter/k1").willReturn(okJson("not json")));
        assertThrows(IOException.class, () -> client.get("k1"));
    }

    @Test
    void get_404_without_key_not_found_error_throws() {
        server.stubFor(get("/get/operatonstarter/k1").willReturn(notFound().withBody("<html>nope</html>")));
        IOException e = assertThrows(IOException.class, () -> client.get("k1"));
        assertTrue(e.getMessage().contains("404"));
    }

    @Test
    void oversized_body_is_truncated_and_fails_to_parse() {
        String padding = "x".repeat(20_000);
        server.stubFor(get("/get/operatonstarter/k1").willReturn(okJson(padding + "{\"value\": 5}")));
        assertThrows(IOException.class, () -> client.get("k1"));
    }

    @Test
    void base_url_must_be_https_except_for_localhost() {
        assertDoesNotThrow(() -> new AbacusClient("https://abacus.example.org", "operatonstarter", 25));
        assertDoesNotThrow(() -> new AbacusClient("http://127.0.0.1:1234", "operatonstarter", 25));
        assertDoesNotThrow(() -> new AbacusClient("http://localhost:1234", "operatonstarter", 25));
        assertThrows(IllegalArgumentException.class, () -> new AbacusClient("http://abacus.example.org", "operatonstarter", 25));
        assertThrows(IllegalArgumentException.class, () -> new AbacusClient("ftp://localhost", "operatonstarter", 25));
        assertThrows(IllegalArgumentException.class, () -> new AbacusClient("abacus.example.org", "operatonstarter", 25));
    }
}
