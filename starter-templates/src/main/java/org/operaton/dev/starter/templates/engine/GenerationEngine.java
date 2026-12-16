package org.operaton.dev.starter.templates.engine;

import gg.jte.CodeResolver;
import gg.jte.ContentType;
import gg.jte.TemplateEngine;
import gg.jte.output.StringOutput;
import gg.jte.resolve.DirectoryCodeResolver;
import org.operaton.dev.starter.templates.model.DependencyUpdater;
import org.operaton.dev.starter.templates.model.ProjectConfig;
import org.operaton.dev.starter.templates.model.ProjectType;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Path;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

/**
 * Core generation engine for Operaton project archives.
 *
 * <p>Takes a {@link ProjectConfig} and returns a ZIP byte array.
 * All generation logic lives here — no per-channel duplication.
 *
 * <p>JTE templates are precompiled at build time by the {@code jte-maven-plugin}.
 * At runtime, templates are loaded from precompiled classes — zero file-system access.
 */
public class GenerationEngine {

    private final TemplateEngine jte;

    /**
     * Creates a GenerationEngine using precompiled JTE templates from classpath.
     * This is the production constructor — no file-system access required.
     */
    public GenerationEngine() {
        this.jte = TemplateEngine.createPrecompiled(ContentType.Plain);
    }

    /**
     * Creates a GenerationEngine using JTE templates from the specified directory.
     * Used for development and testing when templates may not yet be precompiled.
     */
    public GenerationEngine(Path templateRoot) {
        CodeResolver resolver = new DirectoryCodeResolver(templateRoot);
        this.jte = TemplateEngine.create(resolver, ContentType.Plain);
    }

    /**
     * Generates a project archive ZIP for the given configuration.
     *
     * @param config fully specified project configuration
     * @return ZIP archive as a byte array
     */
    public byte[] generate(ProjectConfig config) {
        var baos = new ByteArrayOutputStream();
        try (var zos = new ZipOutputStream(baos)) {
            if (config.projectType() == ProjectType.PROCESS_APPLICATION) {
                generateProcessApplication(config, zos);
            } else if (config.projectType() == ProjectType.DMN_PROJECT) {
                generateDmnProject(config, zos);
            } else {
                generateProcessArchive(config, zos);
            }
            generateCommonExtras(config, zos);
        } catch (IOException e) {
            throw new UncheckedIOException("Failed to generate project archive", e);
        }
        return baos.toByteArray();
    }

    private void generateProcessApplication(ProjectConfig config, ZipOutputStream zos) throws IOException {
        // Build files
        switch (config.buildSystem()) {
            case MAVEN -> {
                addTemplateEntry(zos, "pom.xml",
                        "process-application/maven/pom.xml.jte", config);
                addMavenWrapper(zos);
            }
            case GRADLE_GROOVY -> {
                addTemplateEntry(zos, "build.gradle",
                        "process-application/gradle-groovy/build.gradle.jte", config);
                addTemplateEntry(zos, "settings.gradle",
                        "process-application/gradle-groovy/settings.gradle.jte", config);
                addGradleWrapper(zos);
            }
            case GRADLE_KOTLIN -> {
                addTemplateEntry(zos, "build.gradle.kts",
                        "process-application/gradle-kotlin/build.gradle.kts.jte", config);
                addTemplateEntry(zos, "settings.gradle.kts",
                        "process-application/gradle-kotlin/settings.gradle.kts.jte", config);
                addGradleWrapper(zos);
            }
        }

        String pkgPath = config.packagePath();

        // Java sources
        addTemplateEntry(zos,
                "src/main/java/" + pkgPath + "/Application.java",
                "process-application/Application.java.jte", config);
        addTemplateEntry(zos,
                "src/main/java/" + pkgPath + "/delegate/SkeletonDelegate.java",
                "process-application/delegate/SkeletonDelegate.java.jte", config);

        // Resources
        addTemplateEntry(zos,
                "src/main/resources/" + config.artifactId() + ".bpmn",
                "process-application/process.bpmn.jte", config);
        addTemplateEntry(zos,
                "src/main/resources/application.properties",
                "process-application/application.properties.jte", config);

        // Test
        addTemplateEntry(zos,
                "src/test/java/" + pkgPath + "/ProcessIT.java",
                "process-application/ProcessIT.java.jte", config);

        // Banner
        addClasspathResource(zos, "src/main/resources/banner.txt", "process-application/banner.txt");
    }

    private void generateDmnProject(ProjectConfig config, ZipOutputStream zos) throws IOException {
        // Build files
        switch (config.buildSystem()) {
            case MAVEN -> {
                addTemplateEntry(zos, "pom.xml",
                        "dmn-project/maven/pom.xml.jte", config);
                addMavenWrapper(zos);
            }
            case GRADLE_GROOVY -> {
                addTemplateEntry(zos, "build.gradle",
                        "dmn-project/gradle-groovy/build.gradle.jte", config);
                addTemplateEntry(zos, "settings.gradle",
                        "dmn-project/gradle-groovy/settings.gradle.jte", config);
                addGradleWrapper(zos);
            }
            case GRADLE_KOTLIN -> {
                addTemplateEntry(zos, "build.gradle.kts",
                        "dmn-project/gradle-kotlin/build.gradle.kts.jte", config);
                addTemplateEntry(zos, "settings.gradle.kts",
                        "dmn-project/gradle-kotlin/settings.gradle.kts.jte", config);
                addGradleWrapper(zos);
            }
        }

        String pkgPath = config.packagePath();

        // Java sources
        addTemplateEntry(zos,
                "src/main/java/" + pkgPath + "/Application.java",
                "dmn-project/Application.java.jte", config);

        // Resources
        addTemplateEntry(zos,
                "src/main/resources/skeleton-decision.dmn",
                "dmn-project/skeleton-decision.dmn.jte", config);
        addTemplateEntry(zos,
                "src/main/resources/application.properties",
                "dmn-project/application.properties.jte", config);

        // Test
        addTemplateEntry(zos,
                "src/test/java/" + pkgPath + "/DecisionIT.java",
                "dmn-project/DecisionIT.java.jte", config);
    }

    private void generateProcessArchive(ProjectConfig config, ZipOutputStream zos) throws IOException {
        // Build files
        switch (config.buildSystem()) {
            case MAVEN -> {
                addTemplateEntry(zos, "pom.xml",
                        "process-archive/maven/pom.xml.jte", config);
                addMavenWrapper(zos);
            }
            case GRADLE_GROOVY -> {
                addTemplateEntry(zos, "build.gradle",
                        "process-archive/gradle-groovy/build.gradle.jte", config);
                addTemplateEntry(zos, "settings.gradle",
                        "process-archive/gradle-groovy/settings.gradle.jte", config);
                addGradleWrapper(zos);
            }
            case GRADLE_KOTLIN -> {
                addTemplateEntry(zos, "build.gradle.kts",
                        "process-archive/gradle-kotlin/build.gradle.kts.jte", config);
                addTemplateEntry(zos, "settings.gradle.kts",
                        "process-archive/gradle-kotlin/settings.gradle.kts.jte", config);
                addGradleWrapper(zos);
            }
        }

        // Resources
        addTemplateEntry(zos,
                "src/main/resources/META-INF/processes.xml",
                "process-archive/processes.xml.jte", config);
        addTemplateEntry(zos,
                "src/main/resources/" + config.artifactId() + ".bpmn",
                "process-archive/process.bpmn.jte", config);
    }

    private void generateCommonExtras(ProjectConfig config, ZipOutputStream zos) throws IOException {
        addTemplateEntry(zos, "README.md", "common/README.md.jte", config);

        // Dependency updater — mutually exclusive
        switch (config.dependencyUpdater()) {
            case RENOVATE -> addTemplateEntry(zos, "renovate.json", "common/renovate.json.jte", config);
            case DEPENDABOT -> addTemplateEntry(zos, ".github/dependabot.yml", "common/dependabot.yml.jte", config);
            case NONE -> {} // No dependency updater selected
        }

        // Optional GitHub Actions CI
        if (config.githubActions()) {
            addTemplateEntry(zos, ".github/workflows/ci.yml", "common/ci.yml.jte", config);
        }

        if (config.dockerCompose()) {
            addTemplateEntry(zos, "docker-compose.yml", "common/docker-compose.yml.jte", config);
            addTemplateEntry(zos, "Dockerfile", "common/dockerfile.jte", config);
        }
    }

    private void addTemplateEntry(ZipOutputStream zos, String entryPath, String template,
                                   ProjectConfig config) throws IOException {
        String content = renderTemplate(template, config);
        addEntry(zos, entryPath, content.getBytes(java.nio.charset.StandardCharsets.UTF_8));
    }

    /**
     * Renders a single JTE template with the given config and returns the content as a String.
     * Used by the preview endpoint to show rendered file content in the UI.
     */
    public String renderSingleTemplate(String templateId, ProjectConfig config) {
        return renderTemplate(templateId, config);
    }

    private String renderTemplate(String templateName, ProjectConfig config) {
        StringOutput output = new StringOutput();
        jte.render(templateName, config, output);
        return output.toString();
    }

    private void addEntry(ZipOutputStream zos, String path, byte[] content) throws IOException {
        zos.putNextEntry(new ZipEntry(path));
        zos.write(content);
        zos.closeEntry();
    }

    private void addGradleWrapper(ZipOutputStream zos) throws IOException {
        addClasspathResource(zos, "gradlew", "gradle-wrapper/gradlew");
        addClasspathResource(zos, "gradlew.bat", "gradle-wrapper/gradlew.bat");
        addClasspathResource(zos, "gradle/wrapper/gradle-wrapper.jar",
                "gradle-wrapper/gradle-wrapper.jar");

        // gradle-wrapper.properties is always generated with the pinned version constant
        String wrapperProps =
                "distributionBase=GRADLE_USER_HOME\n" +
                "distributionPath=wrapper/dists\n" +
                "distributionUrl=https\\://services.gradle.org/distributions/gradle-" +
                org.operaton.dev.starter.templates.model.VersionConstants.GRADLE_VERSION + "-bin.zip\n" +
                "networkTimeout=10000\n" +
                "validateDistributionUrl=true\n" +
                "zipStoreBase=GRADLE_USER_HOME\n" +
                "zipStorePath=wrapper/dists\n";
        addEntry(zos, "gradle/wrapper/gradle-wrapper.properties",
                wrapperProps.getBytes(java.nio.charset.StandardCharsets.UTF_8));
    }

    private void addMavenWrapper(ZipOutputStream zos) throws IOException {
        addClasspathResource(zos, "mvnw", "maven-wrapper/mvnw");
        addClasspathResource(zos, "mvnw.cmd", "maven-wrapper/mvnw.cmd");
        addClasspathResource(zos, ".mvn/wrapper/maven-wrapper.properties",
                "maven-wrapper/.mvn/wrapper/maven-wrapper.properties");
    }

    private void addClasspathResource(ZipOutputStream zos, String entryPath,
                                       String resourcePath) throws IOException {
        try (var is = getClass().getClassLoader().getResourceAsStream(resourcePath)) {
            if (is == null) {
                throw new IllegalStateException("Classpath resource '" + resourcePath
                        + "' for project entry '" + entryPath + "' is missing from the generator");
            }
            byte[] content = is.readAllBytes();
            if (entryPath.endsWith(".cmd") || entryPath.endsWith(".bat")) {
                // cmd.exe needs CRLF; the repository may store or check out these scripts with LF
                content = toCrlf(content);
            }
            addEntry(zos, entryPath, content);
        }
    }

    private static byte[] toCrlf(byte[] content) {
        String text = new String(content, java.nio.charset.StandardCharsets.UTF_8);
        return text.replace("\r\n", "\n").replace("\n", "\r\n")
                .getBytes(java.nio.charset.StandardCharsets.UTF_8);
    }
}
