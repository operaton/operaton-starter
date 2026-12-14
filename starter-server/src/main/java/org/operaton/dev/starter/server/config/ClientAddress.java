package org.operaton.dev.starter.server.config;

import jakarta.servlet.http.HttpServletRequest;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.net.Inet6Address;
import java.net.InetAddress;
import java.net.UnknownHostException;

/**
 * Resolves the client address of a request, as used for rate limiting and counter de-duplication.
 *
 * <p>Uses {@code getRemoteAddr()} only and never parses {@code X-Forwarded-For} itself: with
 * {@code server.forward-headers-strategy=native} Tomcat's RemoteIpValve rewrites the remote
 * address from that header, and only when the direct peer is an internal/private proxy, so a
 * spoofed header from a public client is ignored. A reverse proxy with a public IP must be
 * listed in {@code server.tomcat.remoteip.internal-proxies}.
 *
 * <p>IPv6 addresses are grouped by their /64 prefix: a single subscriber usually owns a whole /64
 * and can rotate through it freely, so the full address would let one client bypass the per-client
 * limits. IPv4 addresses are used as they are.
 */
public final class ClientAddress {

    private static final Logger log = LoggerFactory.getLogger(ClientAddress.class);

    private ClientAddress() {
    }

    public static String resolve(HttpServletRequest request) {
        return normalize(request.getRemoteAddr());
    }

    static String normalize(String address) {
        if (address == null || address.indexOf(':') < 0) {
            return address;
        }
        try {
            // an IP literal: getByName parses it without a DNS lookup
            InetAddress parsed = InetAddress.getByName(address);
            if (!(parsed instanceof Inet6Address)) {
                return parsed.getHostAddress(); // IPv4-mapped IPv6 literal
            }
            byte[] b = parsed.getAddress();
            StringBuilder prefix = new StringBuilder();
            for (int i = 0; i < 8; i += 2) {
                prefix.append(Integer.toHexString(((b[i] & 0xff) << 8) | (b[i + 1] & 0xff))).append(':');
            }
            return prefix.append(":/64").toString();
        } catch (UnknownHostException e) {
            log.warn("Client address '{}' is not an IP literal; using it unchanged", address);
            return address;
        }
    }
}
