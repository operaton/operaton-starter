# Local development image (used by docker-compose.dev.yml).
# Build the fat JAR first: ./mvnw verify -pl starter-templates,starter-server -am
#
# Releases do NOT use this file: JReleaser renders its image from
# src/jreleaser/distributions/operaton-starter/docker/Dockerfile.tpl, so the JAR
# name here is matched by a wildcard and never needs a version bump.

# ─── Stage 1: Extract layered JAR ────────────────────────────────────────────
FROM eclipse-temurin:25-jre-alpine AS builder
WORKDIR /build
ARG JAR_FILE=starter-server/target/starter-server-*.jar
COPY ${JAR_FILE} app.jar
RUN java -Djarmode=tools -jar app.jar extract --layers --launcher --destination extracted

# ─── Stage 2: Runtime image ──────────────────────────────────────────────────
FROM eclipse-temurin:25-jre-alpine
WORKDIR /app

# Copy layers in dependency-stable order for maximum cache reuse
COPY --from=builder /build/extracted/dependencies/ ./
COPY --from=builder /build/extracted/spring-boot-loader/ ./
COPY --from=builder /build/extracted/snapshot-dependencies/ ./
COPY --from=builder /build/extracted/application/ ./

EXPOSE 8080

# No secrets or env-specific values baked in — configure via environment variables:
#   STARTER_DEFAULTS_GROUP_ID          Default groupId pre-filled in the UI
#   STARTER_DEFAULTS_MAVEN_REGISTRY    Custom Maven registry URL for generated projects
#   STARTER_DEFAULTS_OPERATON_VERSION  Pin Operaton version for generated projects
#   STARTER_CORS_ALLOWED_ORIGINS       Comma-separated list of allowed CORS origins

# The container uses the public Abacus counter service; local runs simulate counters in a file.
ENV STARTER_EXAMPLES_COUNTERS_STORE=abacus

ENTRYPOINT ["java", "org.springframework.boot.loader.launch.JarLauncher"]
