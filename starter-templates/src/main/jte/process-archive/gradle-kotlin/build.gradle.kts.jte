@import org.operaton.dev.starter.templates.model.ProjectConfig
@import org.operaton.dev.starter.templates.model.DeploymentTarget
@param ProjectConfig config
!{var tomcat = config.deploymentTarget().filter(t -> t == DeploymentTarget.TOMCAT).isPresent();}
plugins {
    java
@if(tomcat)
    war
@endif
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

dependencies {
@if(tomcat)
    // providedCompile keeps the engine out of the WAR, also when an extension pulls it in transitively
    providedCompile("org.operaton.bpm:operaton-engine:${config.effectiveOperatonVersion()}")@else
    compileOnly("org.operaton.bpm:operaton-engine:${config.effectiveOperatonVersion()}")@endif@for(var dependency : config.dependencies())
    implementation("${dependency.groupId()}:${dependency.artifactId()}:${dependency.version()}")@endfor
}

tasks.withType<Test> {
    useJUnitPlatform()
}

@if(tomcat)
tasks.named<Jar>("jar") {
    enabled = false
}
@endif
