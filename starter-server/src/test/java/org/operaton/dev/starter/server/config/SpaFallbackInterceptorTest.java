package org.operaton.dev.starter.server.config;

import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

import static org.junit.jupiter.api.Assertions.assertEquals;

class SpaFallbackInterceptorTest {

    @ParameterizedTest(name = "{0} forwarded={1}")
    @CsvSource({
            "/configure, true",
            "/catalog, true",
            "/catalog/operaton/operaton-examples/leave-request, true",
            "/catalog/someone/someone.github.io/my.example, true",
            "/some/unknown/route, true",
            "/, false",
            "/index.html, false",
            "/assets/index-abc123.js, false",
            "/favicon.ico, false",
            "/api/v1/metadata, false",
            "/actuator/health, false"
    })
    void forwards_client_routes_and_passes_everything_else(String path, boolean forwarded) throws Exception {
        MockHttpServletRequest request = new MockHttpServletRequest("GET", path);
        MockHttpServletResponse response = new MockHttpServletResponse();

        boolean proceed = new SpaWebMvcConfigurer.SpaFallbackInterceptor().preHandle(request, response, new Object());

        assertEquals(!forwarded, proceed);
        assertEquals(forwarded ? "/index.html" : null, response.getForwardedUrl());
    }
}
