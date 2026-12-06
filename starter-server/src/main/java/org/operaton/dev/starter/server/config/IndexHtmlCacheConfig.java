package org.operaton.dev.starter.server.config;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;

/**
 * Makes browsers revalidate the SPA entry point. {@code index.html} references content-hashed
 * assets, so it must never be reused from a heuristic cache after an upgrade (the jar's
 * resources carry a fixed 1980 timestamp, which invites heuristic caching). Hashed assets
 * under {@code /assets/} stay cacheable.
 */
@Configuration
public class IndexHtmlCacheConfig {

    @Bean
    OncePerRequestFilter indexHtmlNoCacheFilter() {
        return new OncePerRequestFilter() {
            @Override
            protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response,
                                            FilterChain chain) throws ServletException, IOException {
                String path = request.getRequestURI();
                if (path.equals("/") || path.equals("/index.html")) {
                    response.setHeader("Cache-Control", "no-cache");
                }
                chain.doFilter(request, response);
            }
        };
    }
}
