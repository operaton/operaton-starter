package org.operaton.dev.starter.server.config;

import jakarta.servlet.http.HttpServletRequest;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;

import static org.junit.jupiter.api.Assertions.assertEquals;

/**
 * Proves on a real embedded Tomcat that {@code server.forward-headers-strategy=native} is active:
 * the RemoteIpValve takes the client address from X-Forwarded-For only behind a trusted (here: loopback)
 * proxy and walks the header from the right, so a value the client put in front is ignored.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@Import(ForwardedHeadersIntegrationTest.EchoController.class)
class ForwardedHeadersIntegrationTest {

    @Value("${local.server.port}")
    int port;

    private final HttpClient http = HttpClient.newHttpClient();

    @Test
    void without_forwarded_header_the_peer_address_is_used() throws Exception {
        assertEquals("127.0.0.1", resolvedAddress(null));
    }

    @Test
    void forwarded_header_from_loopback_proxy_is_honoured() throws Exception {
        assertEquals("198.51.100.9", resolvedAddress("198.51.100.9"));
    }

    @Test
    void client_supplied_entry_in_front_of_the_proxy_appended_one_is_ignored() throws Exception {
        assertEquals("198.51.100.9", resolvedAddress("1.2.3.4, 198.51.100.9"));
    }

    private String resolvedAddress(String forwardedFor) throws Exception {
        HttpRequest.Builder request = HttpRequest.newBuilder(
                URI.create("http://127.0.0.1:" + port + "/api/test-only/client-address"));
        if (forwardedFor != null) {
            request.header("X-Forwarded-For", forwardedFor);
        }
        HttpResponse<String> response = http.send(request.build(), HttpResponse.BodyHandlers.ofString());
        assertEquals(200, response.statusCode(), response.body());
        return response.body();
    }

    @RestController
    static class EchoController {
        @GetMapping("/api/test-only/client-address")
        String clientAddress(HttpServletRequest request) {
            return ClientAddress.resolve(request);
        }
    }
}
