package org.operaton.dev.starter.server.examples.counters;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;

/** Key derivation for example counters. Pure functions. */
public final class CounterKeys {

    static final String DOWNLOAD_PREFIX = "dl";
    static final String LIKE_PREFIX = "like";
    static final String UNLIKE_PREFIX = "unlike";
    private static final int HASH_HEX_CHARS = 24;

    private CounterKeys() {
    }

    /** Entry key {@code owner/repo/exampleId}. */
    public static String entryKey(String owner, String repo, String exampleId) {
        return owner + "/" + repo + "/" + exampleId;
    }

    /** Entry key from a source token ({@code owner/repo} or {@code owner/repo@ref}) and an example id. */
    public static String entryKey(String sourceRepo, String exampleId) {
        int at = sourceRepo.indexOf('@');
        String repo = at >= 0 ? sourceRepo.substring(0, at) : sourceRepo;
        return repo + "/" + exampleId;
    }

    public static String downloadKey(String entryKey) {
        return DOWNLOAD_PREFIX + hash(entryKey);
    }

    public static String likeKey(String entryKey) {
        return LIKE_PREFIX + hash(entryKey);
    }

    public static String unlikeKey(String entryKey) {
        return UNLIKE_PREFIX + hash(entryKey);
    }

    /** Full SHA-256 hex of the input. */
    public static String sha256Hex(String input) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            return HexFormat.of().formatHex(digest.digest(input.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 is required by the Java platform but missing", e);
        }
    }

    private static String hash(String entryKey) {
        return sha256Hex(entryKey).substring(0, HASH_HEX_CHARS);
    }
}
