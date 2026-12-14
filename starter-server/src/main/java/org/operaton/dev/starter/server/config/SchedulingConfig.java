package org.operaton.dev.starter.server.config;

import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.annotation.EnableScheduling;

/** Enables {@code @Scheduled} tasks (example counter refresh, example ZIP cache pruning). */
@Configuration
@EnableScheduling
public class SchedulingConfig {
}
