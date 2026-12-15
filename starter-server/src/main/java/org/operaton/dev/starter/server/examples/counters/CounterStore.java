package org.operaton.dev.starter.server.examples.counters;

import java.io.IOException;

/** Backing store for the example counters. */
public interface CounterStore {

    /** Current value of the key; a missing key counts as 0. */
    long get(String key) throws IOException;

    /** Increments the key by one (creating it if missing) and returns the new value. */
    long hit(String key) throws IOException;
}
