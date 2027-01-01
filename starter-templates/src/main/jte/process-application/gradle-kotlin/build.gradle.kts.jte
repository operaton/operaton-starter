@import org.operaton.dev.starter.templates.model.ProjectConfig
@import org.operaton.dev.starter.templates.model.VersionConstants
@param ProjectConfig config
plugins {
    java
    id("org.springframework.boot") version "${VersionConstants.SPRING_BOOT_VERSION}"
    id("io.spring.dependency-management") version "1.1.7"
}

group = "${config.groupId()}"
version = "${config.version()}"

// compile for Java ${config.javaVersion()} with whichever JDK runs Gradle (that JDK or newer)
tasks.withType<JavaCompile>().configureEach {
    options.release = ${config.javaVersion()}
}

repositories {
@if(config.hasCustomMavenRegistry())
    maven {
        url = uri("${config.mavenRegistryUrl()}")
    }
@else
    mavenCentral()
@endif
}

dependencyManagement {
    imports {
        mavenBom("org.operaton.bpm:operaton-bom:${config.effectiveOperatonVersion()}")
    }
}

dependencies {
    implementation("org.operaton.bpm.springboot:operaton-bpm-spring-boot-starter-webapp")
    implementation("org.springframework.boot:spring-boot-starter-web")
    implementation("org.springframework.boot:spring-boot-starter-actuator")
    runtimeOnly("com.h2database:h2")@for(var dependency : config.dependencies())
    implementation("${dependency.groupId()}:${dependency.artifactId()}:${dependency.version()}")@endfor
    testImplementation("org.springframework.boot:spring-boot-starter-test")
    testImplementation("org.operaton.bpm:operaton-bpm-junit5")
}

tasks.withType<Test> {
    useJUnitPlatform()
}
