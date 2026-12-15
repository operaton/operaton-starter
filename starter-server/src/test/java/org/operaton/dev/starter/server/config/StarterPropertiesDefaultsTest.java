package org.operaton.dev.starter.server.config;

import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** Server defaults are rendered into generated build files, so invalid ones fail startup. */
class StarterPropertiesDefaultsTest {

    @ParameterizedTest
    @CsvSource(delimiter = '|', value = {
        "org.operaton.example||",
        "com.bank|https://nexus.example.com/repository/maven-public|1.0.0",
        "_x.y|http://localhost:8081/repo|2.0.0-SNAPSHOT"
    })
    void accepts_valid_defaults(String groupId, String registry, String version) {
        var defaults = new StarterProperties.Defaults(groupId, nullToEmpty(registry), nullToEmpty(version));
        assertDoesNotThrow(() -> StarterProperties.validateDefaults(defaults));
    }

    @ParameterizedTest
    @ValueSource(strings = {"com.my-company", "a..b", "com.class", "x</groupId><build>", ""})
    void rejects_an_invalid_default_group_id(String groupId) {
        var defaults = new StarterProperties.Defaults(groupId, "", "");
        var e = assertThrows(IllegalStateException.class, () -> StarterProperties.validateDefaults(defaults));
        assertTrue(e.getMessage().contains("starter.defaults.group-id"), e.getMessage());
    }

    @ParameterizedTest
    @ValueSource(strings = {"ftp://repo", "https://repo/x\"); evil(\"", "https://repo/${x}", "https://a/b?c=1&d=2", "https://a b"})
    void rejects_an_unsafe_default_maven_registry(String registry) {
        var defaults = new StarterProperties.Defaults("com.example", registry, "");
        var e = assertThrows(IllegalStateException.class, () -> StarterProperties.validateDefaults(defaults));
        assertTrue(e.getMessage().contains("starter.defaults.maven-registry"), e.getMessage());
    }

    @ParameterizedTest
    @ValueSource(strings = {"1.0\"x", "${x}", "1.0 2"})
    void rejects_an_unsafe_default_operaton_version(String version) {
        var defaults = new StarterProperties.Defaults("com.example", "", version);
        var e = assertThrows(IllegalStateException.class, () -> StarterProperties.validateDefaults(defaults));
        assertTrue(e.getMessage().contains("starter.defaults.operaton-version"), e.getMessage());
    }

    private static String nullToEmpty(String s) {
        return s == null ? "" : s;
    }
}
