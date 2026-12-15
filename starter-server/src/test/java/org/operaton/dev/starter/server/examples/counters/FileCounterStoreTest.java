package org.operaton.dev.starter.server.examples.counters;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.nio.file.Files;
import java.nio.file.Path;

import static org.junit.jupiter.api.Assertions.*;

class FileCounterStoreTest {

    @TempDir
    Path dir;

    @Test
    void missing_key_is_zero() {
        assertEquals(0L, new FileCounterStore(dir.resolve("c.json")).get("nope"));
    }

    @Test
    void hit_increments_and_creates_parent_dirs() throws Exception {
        Path file = dir.resolve("a/b/c.json");
        FileCounterStore store = new FileCounterStore(file);
        assertEquals(1L, store.hit("k"));
        assertEquals(2L, store.hit("k"));
        assertEquals(2L, store.get("k"));
        assertTrue(Files.exists(file));
    }

    @Test
    void persists_and_reloads_across_instances() throws Exception {
        Path file = dir.resolve("c.json");
        FileCounterStore first = new FileCounterStore(file);
        first.hit("k");
        first.hit("k");
        first.hit("other");
        FileCounterStore second = new FileCounterStore(file);
        assertEquals(2L, second.get("k"));
        assertEquals(1L, second.get("other"));
        assertEquals(3L, second.hit("k"));
    }

    @Test
    void corrupt_file_fails_loudly_with_path() throws Exception {
        Path file = dir.resolve("c.json");
        Files.writeString(file, "{not json");
        IllegalStateException e = assertThrows(IllegalStateException.class, () -> new FileCounterStore(file));
        assertTrue(e.getMessage().contains(file.toAbsolutePath().toString()), e.getMessage());
    }
}
