package org.operaton.dev.starter.templates.model;

import java.util.Set;

/**
 * Supported Operaton project types.
 */
public enum ProjectType {

    /**
     * Spring Boot application with embedded Operaton engine.
     * Generates Application.java, JavaDelegate stub, BPMN, and end-to-end test.
     */
    PROCESS_APPLICATION,

    /**
     * Deployable archive for a shared Operaton engine (Tomcat or Standalone).
     * Generates processes.xml, BPMN, and packaging config. No embedded engine.
     */
    PROCESS_ARCHIVE,

    /**
     * Spring Boot application focused on DMN decision evaluation.
     * Generates a skeleton DMN decision table and an integration test that evaluates it.
     */
    DMN_PROJECT;

    private static final String OPERATON_BOM = "org.operaton.bpm:operaton-bom";
    private static final String OPERATON_STARTER = "org.operaton.bpm.springboot:operaton-bpm-spring-boot-starter";
    private static final String SPRING_BOOT_STARTER_WEB = "org.springframework.boot:spring-boot-starter-web";
    private static final String SPRING_BOOT_STARTER_ACTUATOR = "org.springframework.boot:spring-boot-starter-actuator";
    private static final String SPRING_BOOT_STARTER_TEST = "org.springframework.boot:spring-boot-starter-test";
    private static final String H2 = "com.h2database:h2";
    private static final String OPERATON_JUNIT5 = "org.operaton.bpm:operaton-bpm-junit5";

    /**
     * Returns every {@code groupId:artifactId} the generated build file of this project type
     * declares in at least one build system: dependencies (any scope), BOM imports and the Maven
     * parent. Build plugins are not included.
     *
     * <p>An extra dependency with one of these coordinates is rejected by
     * {@link ProjectConfig.Builder#build()}, because it would duplicate or override what the
     * template already declares. Keep this in sync with the build templates under
     * {@code src/main/jte/<project-type>/}; {@code ReservedDependencyCoordinatesTest} fails when
     * a template declares a coordinate missing here.
     */
    public Set<String> reservedDependencyCoordinates() {
        return switch (this) {
            case PROCESS_APPLICATION -> Set.of(
                    "org.springframework.boot:spring-boot-dependencies",
                    OPERATON_BOM,
                    "org.operaton.bpm.springboot:operaton-bpm-spring-boot-starter-webapp",
                    OPERATON_STARTER,
                    SPRING_BOOT_STARTER_WEB,
                    SPRING_BOOT_STARTER_ACTUATOR,
                    H2,
                    SPRING_BOOT_STARTER_TEST,
                    OPERATON_JUNIT5);
            case PROCESS_ARCHIVE -> Set.of(
                    OPERATON_BOM,
                    "org.operaton.bpm:operaton-engine",
                    "org.junit.jupiter:junit-jupiter");
            case DMN_PROJECT -> Set.of(
                    "org.springframework.boot:spring-boot-starter-parent",
                    OPERATON_BOM,
                    OPERATON_STARTER,
                    SPRING_BOOT_STARTER_WEB,
                    SPRING_BOOT_STARTER_ACTUATOR,
                    H2,
                    SPRING_BOOT_STARTER_TEST,
                    OPERATON_JUNIT5);
        };
    }
}
