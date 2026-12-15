package org.operaton.dev.starter.server.examples.counters;

import org.operaton.dev.starter.server.config.StarterProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/** Selects exactly one {@link CounterStore} from {@code starter.examples.counters.store}. */
@Configuration
public class CounterStoreConfiguration {

    @Bean
    public CounterStore counterStore(StarterProperties properties) {
        return select(properties.examples().counters(), () -> new AbacusClient(properties));
    }

    static CounterStore select(StarterProperties.Examples.Counters counters,
                               java.util.function.Supplier<CounterStore> abacus) {
        if (!counters.enabled()) {
            // Counting is off: open no file and no connection. The service never calls the store then.
            return new CounterStore() {
                @Override
                public long get(String key) {
                    throw new UnsupportedOperationException("not implemented: counting is switched off");
                }

                @Override
                public long hit(String key) {
                    throw new UnsupportedOperationException("not implemented: counting is switched off");
                }
            };
        }
        return switch (counters.store()) {
            case FILE -> new FileCounterStore(counters.file());
            case ABACUS -> abacus.get();
        };
    }
}
