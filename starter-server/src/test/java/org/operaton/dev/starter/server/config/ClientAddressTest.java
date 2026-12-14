package org.operaton.dev.starter.server.config;

import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;

import java.time.Duration;

import static org.junit.jupiter.api.Assertions.*;

class ClientAddressTest {

    @Test
    void spoofed_forwarded_for_from_public_address_is_ignored() {
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.setRemoteAddr("203.0.113.7");
        request.addHeader("X-Forwarded-For", "10.0.0.1, 1.1.1.1");
        assertEquals("203.0.113.7", ClientAddress.resolve(request));
    }

    @Test
    void request_budget_below_two_is_rejected() {
        assertThrows(IllegalArgumentException.class, () ->
                new StarterProperties.Examples.Counters(true, "https://a.example.org", "operatonstarter", Duration.ofMinutes(5), 1));
        assertDoesNotThrow(() ->
                new StarterProperties.Examples.Counters(true, "https://a.example.org", "operatonstarter", Duration.ofMinutes(5), 2));
    }

    @Test
    void refresh_interval_below_30_seconds_is_rejected() {
        assertThrows(IllegalArgumentException.class, () ->
                new StarterProperties.Examples.Counters(true, "https://a.example.org", "operatonstarter", Duration.ofSeconds(29), 25));
        assertDoesNotThrow(() ->
                new StarterProperties.Examples.Counters(true, "https://a.example.org", "operatonstarter", Duration.ofSeconds(30), 25));
    }
}
