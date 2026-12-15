FROM eclipse-temurin:25-jre-alpine AS builder
WORKDIR /build
COPY assembly/{{distributionArtifactFileName}}.jar app.jar
RUN java -Djarmode=tools -jar app.jar extract --layers --launcher --destination extracted

FROM eclipse-temurin:25-jre-alpine
WORKDIR /app

COPY --from=builder /build/extracted/dependencies/ ./
COPY --from=builder /build/extracted/spring-boot-loader/ ./
COPY --from=builder /build/extracted/snapshot-dependencies/ ./
COPY --from=builder /build/extracted/application/ ./

EXPOSE 8080

# The released image uses the public Abacus counter service; local runs simulate counters in a file.
ENV STARTER_EXAMPLES_COUNTERS_STORE=abacus

ENTRYPOINT ["java", "org.springframework.boot.loader.launch.JarLauncher"]
