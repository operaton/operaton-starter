package org.operaton.dev.starter.server.examples.counters;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;

class CounterKeysTest {

    @Test
    void entry_key_joins_owner_repo_id() {
        assertEquals("operaton/operaton-examples/x", CounterKeys.entryKey("operaton", "operaton-examples", "x"));
    }

    @Test
    void entry_key_strips_ref_from_source_token() {
        assertEquals("o/r/x", CounterKeys.entryKey("o/r@main", "x"));
        assertEquals("o/r/x", CounterKeys.entryKey("o/r", "x"));
    }

    @Test
    void keys_use_prefix_and_24_hex_chars_within_abacus_limits() {
        for (String entry : new String[]{"o/r/x", "operaton/operaton-examples/some-very-long-example-id-with.dots_and-more", "a/b/c"}) {
            String dl = CounterKeys.downloadKey(entry);
            String like = CounterKeys.likeKey(entry);
            assertTrue(dl.matches("^dl[a-f0-9]{24}$"), dl);
            assertTrue(like.matches("^like[a-f0-9]{24}$"), like);
            assertTrue(dl.length() >= 3 && dl.length() <= 64);
            assertTrue(like.length() >= 3 && like.length() <= 64);
        }
    }

    @Test
    void keys_are_stable_and_distinct() {
        assertEquals(CounterKeys.downloadKey("o/r/x"), CounterKeys.downloadKey("o/r/x"));
        assertNotEquals(CounterKeys.downloadKey("o/r/x"), CounterKeys.likeKey("o/r/x"));
        assertNotEquals(CounterKeys.downloadKey("o/r/x"), CounterKeys.downloadKey("o/r/y"));
        assertEquals(CounterKeys.downloadKey("o/r/x").substring(2), CounterKeys.likeKey("o/r/x").substring(4));
    }
}
