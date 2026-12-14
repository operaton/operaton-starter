package org.operaton.dev.starter.server.config;

import jakarta.servlet.http.HttpServletRequest;

/**
 * Resolves the client address of a request.
 *
 * <p>Returns {@code getRemoteAddr()} only and never parses {@code X-Forwarded-For} itself: with
 * {@code server.forward-headers-strategy=native} Tomcat's RemoteIpValve rewrites the remote
 * address from that header, and only when the direct peer is an internal/private proxy, so a
 * spoofed header from a public client is ignored. A reverse proxy with a public IP must be
 * listed in {@code server.tomcat.remoteip.internal-proxies}.
 */
public final class ClientAddress {

    private ClientAddress() {
    }

    public static String resolve(HttpServletRequest request) {
        return request.getRemoteAddr();
    }
}
