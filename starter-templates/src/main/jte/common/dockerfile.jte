@import org.operaton.dev.starter.templates.model.BuildSystem
@import org.operaton.dev.starter.templates.model.ProjectConfig
@param ProjectConfig config
!{var isMaven = config.buildSystem() == BuildSystem.MAVEN;}
!{var buildFile = config.buildSystem() == BuildSystem.GRADLE_KOTLIN ? "build.gradle.kts" : "build.gradle";}
!{var settingsFile = config.buildSystem() == BuildSystem.GRADLE_KOTLIN ? "settings.gradle.kts" : "settings.gradle";}
# Stage 1: build and verify with the project's own wrapper
FROM eclipse-temurin:${config.javaVersion()}-jdk AS builder
WORKDIR /app
@if(isMaven)
COPY mvnw pom.xml ./
COPY .mvn ./.mvn
COPY src ./src
# a wrapper unpacked from the ZIP is not executable, so set the bit here
RUN --mount=type=cache,target=/root/.m2 chmod +x mvnw && ./mvnw -B verify \
    && find target -maxdepth 1 -name '*.jar' ! -name '*-sources.jar' ! -name '*-javadoc.jar' > jars.txt \
    && test "$(wc -l < jars.txt)" -eq 1 && cp "$(cat jars.txt)" application.jar
@else
COPY gradlew ${buildFile} ${settingsFile} ./
COPY gradle ./gradle
COPY src ./src
# a wrapper unpacked from the ZIP is not executable, so set the bit here
RUN --mount=type=cache,target=/root/.gradle chmod +x gradlew && ./gradlew build --no-daemon \
    && find build/libs -maxdepth 1 -name '*.jar' ! -name '*-plain.jar' ! -name '*-sources.jar' ! -name '*-javadoc.jar' > jars.txt \
    && test "$(wc -l < jars.txt)" -eq 1 && cp "$(cat jars.txt)" application.jar
@endif

# Stage 2: runtime image
FROM eclipse-temurin:${config.javaVersion()}-jre
WORKDIR /app
COPY --from=builder /app/application.jar application.jar
EXPOSE ${config.serverPort()}
ENTRYPOINT ["java", "-jar", "application.jar"]
