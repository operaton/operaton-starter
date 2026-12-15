package org.operaton.dev.starter.server.examples.counters;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.operaton.dev.starter.server.config.StarterProperties.Examples.Counters;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class CounterStoreConfigurationTest {

    private static Counters counters(boolean enabled, Counters.Store store, Path file) {
        return new Counters(enabled, "https://a.example.org", "operatonstarter", Duration.ofMinutes(5), 25, store, file);
    }

    @Test
    void file_store_is_selected_by_default_setting(@TempDir Path dir) {
        CounterStore store = CounterStoreConfiguration.select(counters(true, Counters.Store.FILE, dir.resolve("c.json")),
                () -> { throw new AssertionError("abacus must not be built"); });
        assertThat(store).isInstanceOf(FileCounterStore.class);
    }

    @Test
    void abacus_store_is_selected_when_configured(@TempDir Path dir) {
        CounterStore abacus = new CounterStore() {
            @Override public long get(String key) { return 0; }
            @Override public long hit(String key) { return 1; }
        };
        assertThat(CounterStoreConfiguration.select(counters(true, Counters.Store.ABACUS, dir.resolve("c.json")), () -> abacus))
                .isSameAs(abacus);
    }

    @Test
    void disabled_counting_opens_no_file_even_when_it_is_corrupt(@TempDir Path dir) throws IOException {
        Path corrupt = dir.resolve("c.json");
        Files.writeString(corrupt, "{not json");
        CounterStore store = CounterStoreConfiguration.select(counters(false, Counters.Store.FILE, corrupt),
                () -> { throw new AssertionError("abacus must not be built"); });
        assertThatThrownBy(() -> store.hit("k")).isInstanceOf(UnsupportedOperationException.class)
                .hasMessageContaining("counting is switched off");
        assertThatThrownBy(() -> CounterStoreConfiguration.select(counters(true, Counters.Store.FILE, corrupt), () -> null))
                .isInstanceOf(IllegalStateException.class).hasMessageContaining(corrupt.toString());
    }
}
