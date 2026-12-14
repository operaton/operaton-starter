package org.operaton.dev.starter.server.config;

import java.time.Duration;

import org.springframework.context.annotation.Configuration;
import org.springframework.http.CacheControl;
import org.springframework.web.servlet.config.annotation.ResourceHandlerRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

/**
 * HTTP caching for the static web UI.
 *
 * <p>Every file in the starter-web jar carries the same fixed 1980 timestamp (reproducible
 * build), so {@code Last-Modified} never changes between releases. A browser revalidating
 * {@code index.html} with {@code If-Modified-Since: 1980} would get {@code 304 Not Modified}
 * and keep the previous release's {@code index.html}, whose hashed {@code /assets/*} bundles
 * no longer exist (blank or stale app after every release). The timestamp is therefore useless
 * as a validator for any unhashed file.
 *
 * <p>Two rules, applied at the resource handler that serves every static file (including the
 * SPA routes {@link SpaWebMvcConfigurer} forwards to {@code index.html}):
 * <ul>
 *   <li>Unhashed files ({@code /**}: {@code /}, {@code index.html}, SPA routes,
 *       {@code favicon.ico}, {@code openapi.yaml}, the API docs page) are served with
 *       {@code Cache-Control: no-cache} and without {@code Last-Modified}, so a conditional
 *       request always gets {@code 200} with the current file. Configured in
 *       {@code application.properties} ({@code spring.web.resources.cache.*}) because those
 *       properties drive Spring Boot's own {@code /**} handler.</li>
 *   <li>Content-hashed bundles under {@code /assets/} change their name on every build and are
 *       registered here as long-lived and immutable, keeping {@code Last-Modified} so a
 *       revalidation can still answer {@code 304}.</li>
 * </ul>
 * Controller responses (everything under {@code /api/} not backed by a static file) are not
 * affected. A missing asset is still a 404 (thrown before any cache header is written), so it is
 * never cached as immutable.
 *
 * <p>The assets location is fixed to {@code classpath:/static/assets/}, where the starter-web
 * jar (Vite {@code outDir}) puts the bundles; it deliberately does not follow
 * {@code spring.web.resources.static-locations}.
 */
@Configuration
public class StaticResourceCacheConfig implements WebMvcConfigurer {

    static final String HASHED_ASSETS_PATTERN = "/assets/**";
    static final String HASHED_ASSETS_LOCATION = "classpath:/static/assets/";

    @Override
    public void addResourceHandlers(ResourceHandlerRegistry registry) {
        registry.addResourceHandler(HASHED_ASSETS_PATTERN)
                .addResourceLocations(HASHED_ASSETS_LOCATION)
                .setCacheControl(CacheControl.maxAge(Duration.ofDays(365)).cachePublic().immutable())
                .setUseLastModified(true);
    }
}
