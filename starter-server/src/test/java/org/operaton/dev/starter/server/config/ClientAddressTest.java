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

    @org.junit.jupiter.params.ParameterizedTest(name = "{0} -> {1}")
    @org.junit.jupiter.params.provider.CsvSource({
            "203.0.113.7, 203.0.113.7",
            "2001:db8:1:2:aaaa:bbbb:cccc:dddd, 2001:db8:1:2::/64",
            "2001:db8:1:2:1111:2222:3333:4444, 2001:db8:1:2::/64",
            "2001:db8::1, 2001:db8:0:0::/64",
            "::1, 0:0:0:0::/64",
            "::ffff:192.0.2.10, 192.0.2.10"
    })
    void ipv6_addresses_are_grouped_by_their_64_prefix(String raw, String expected) {
        assertEquals(expected, ClientAddress.normalize(raw));
    }

    @Test
    void request_budget_below_two_is_rejected() {
        assertThrows(IllegalArgumentException.class, () ->
                new StarterProperties.Examples.Counters(true, "https://a.example.org", "operatonstarter", Duration.ofMinutes(5), 1, StarterProperties.Examples.Counters.Store.FILE, null));
        assertDoesNotThrow(() ->
                new StarterProperties.Examples.Counters(true, "https://a.example.org", "operatonstarter", Duration.ofMinutes(5), 2, StarterProperties.Examples.Counters.Store.FILE, null));
    }

    @Test
    void refresh_interval_below_30_seconds_is_rejected() {
        assertThrows(IllegalArgumentException.class, () ->
                new StarterProperties.Examples.Counters(true, "https://a.example.org", "operatonstarter", Duration.ofSeconds(29), 25, StarterProperties.Examples.Counters.Store.FILE, null));
        assertDoesNotThrow(() ->
                new StarterProperties.Examples.Counters(true, "https://a.example.org", "operatonstarter", Duration.ofSeconds(30), 25, StarterProperties.Examples.Counters.Store.FILE, null));
    }
}
