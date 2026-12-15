# Arc42 Section 7: Deployment View

## Production Deployment: start.operaton.org

```mermaid
flowchart TD
    subgraph internet["Internet"]
        BROWSER["Browser"]
        CLI["CLI / curl"]
    end

    subgraph operaton_infra["operaton.org infrastructure"]
        LB["Reverse Proxy / Load Balancer\n(HTTPS termination, sets X-Forwarded-For)"]
        subgraph docker["Docker container"]
            APP["starter-server\n(Spring Boot JAR)\nJRE: eclipse-temurin:25"]
        end
    end

    subgraph registries["External Registries (CI only)"]
        DOCKERHUB["docker.io/operaton/operaton-starter"]
        NPM["npm Registry\noperaton-starter"]
    end

    BROWSER -->|HTTPS 443| LB
    CLI -->|HTTPS 443| LB
    LB -->|HTTP 8080| APP
    DOCKERHUB -->|docker pull| docker
```

**Deployment characteristics:**
- Stateless: any number of container replicas; no sticky sessions
- Zero external dependencies at runtime (no DB, no Redis, no external API calls)
- Docker image published to `docker.io/operaton/operaton-starter` on every tagged release
- Reverse proxy handles HTTPS; application serves HTTP on port 8080

## Docker Image

**Base image:** `eclipse-temurin:25-jre-alpine`

**Layer structure (Spring Boot layered JAR):**
```dockerfile
FROM eclipse-temurin:25-jre-alpine AS builder
WORKDIR /app
COPY starter-server/target/*.jar app.jar
RUN java -Djarmode=tools -jar app.jar extract --layers --launcher --destination extracted

FROM eclipse-temurin:25-jre-alpine
WORKDIR /app
COPY --from=builder /app/extracted/dependencies/ ./
COPY --from=builder /app/extracted/spring-boot-loader/ ./
COPY --from=builder /app/extracted/snapshot-dependencies/ ./
COPY --from=builder /app/extracted/application/ ./
ENTRYPOINT ["java", "org.springframework.boot.loader.launch.JarLauncher"]
```

Layer extraction maximizes Docker build cache efficiency — dependency layers (rarely change) are separated from application layers (change with every release).

**Network isolation test:** CI verifies the image starts and responds to `GET /actuator/health` with `--network none` (no outbound network access at runtime).

## CI/CD Pipeline

```mermaid
flowchart LR
    PR["PR / push to main"] --> BJ["build-java\nmvn verify"]
    PR --> TM["test-matrix\n9 parallel jobs\n(3 types × 3 build systems)"]
    PR --> AM["affected-matrix\ntemplate PRs only:\ndetect affected combinations"]
    PR --> CC["contract-check\nvalidate clients vs openapi.yaml\n⚠️ warning level"]
    PR --> LW["lint-web\nESLint + Vitest + axe-core"]

    TAG["on tag v*.*.* (release)"] --> RL["release.yml\nJReleaser full-release\n→ GitHub Release\n→ Docker Hub\n→ Maven Central\n→ npm"]
```

### CI Jobs Detail

**`build-java`** (`ci.yml`)
- `mvn verify` — compiles, runs unit tests, ArchUnit zero-Spring enforcement
- Includes `ZeroSpringDependencyTest` for `starter-templates`
- Hard block on failure

**`test-matrix`** (`ci.yml`)
- 9 parallel shell jobs: 3 project types × 3 build systems (`PROCESS_APPLICATION`, `PROCESS_ARCHIVE`, `DMN_PROJECT` × `MAVEN`, `GRADLE_GROOVY`, `GRADLE_KOTLIN`)
- Each job: call `POST /api/v1/generate` → extract ZIP → `cd` into project → run build command
- Smoke test for `PROCESS_APPLICATION` and `DMN_PROJECT`: start app → wait for `GET /actuator/health` to return 200 within 60s
- Pinned Java version (matches generated project Java floor)
- Hard block on failure

**`affected-matrix`** (`affected-matrix.yml`, template PRs only)
- Triggers only on PRs that touch `starter-templates/src/main/jte/**`
- Runs `affected-combinations.sh` to map changed template paths to affected project-type × build-system combinations
- Validates only the affected combinations (not all 9) — keeps PR feedback fast when changing a single template

**`contract-check`** (`ci.yml`)
- Regenerates OpenAPI clients → diffs against committed versions
- Warning-level PR status (not merge block) in Phase 1
- Promoted to hard block in Phase 2 once spec is stable

**`lint-web`** (`ci.yml`)
- ESLint + Prettier check
- Vitest unit tests
- axe-core accessibility audit (WCAG 2.1 AA, hard block)
- Covers `starter-web`, `starter-cli`

**`release.yml`** (on tag `v*.*.*`)
- JReleaser `full-release`: creates GitHub Release with conventional-commits changelog, pushes Docker image to Docker Hub, publishes to Maven Central (with GPG-signed artifacts), publishes npm packages
- Pre-steps: `mvn verify -Prelease` (activates source/javadoc/GPG/Central plugin), Docker image build, npm pack
- Replaces former separate `docker-publish` and `npm-publish` jobs

## Self-Hosted Deployment

Klaus persona deployment pattern:

```bash
docker run -d \
  -p 8080:8080 \
  -e STARTER_DEFAULTS_GROUP_ID=com.bank \
  -e STARTER_DEFAULTS_MAVEN_REGISTRY=https://nexus.bank.internal/repository/maven-public \
  -e STARTER_DEFAULTS_OPERATON_VERSION=1.0.0 \
  docker.io/operaton/operaton-starter:latest
```

**Environment variables:**

| Variable | Description |
|----------|-------------|
| `STARTER_DEFAULTS_GROUP_ID` | Pre-fills Group ID field in web UI and metadata defaults |
| `STARTER_DEFAULTS_MAVEN_REGISTRY` | Maven repository URL injected into generated `pom.xml` / `build.gradle` |
| `STARTER_DEFAULTS_OPERATON_VERSION` | Pins Operaton version; public instance uses version baked at build time |
| `STARTER_CORS_ALLOWED_ORIGINS` | Comma-separated additional CORS origins |

Old-form names (`DEFAULT_GROUP_ID`, `MAVEN_REGISTRY`, `CORS_ALLOWED_ORIGINS`) are supported as fallbacks for backwards compatibility.

**Key property:** All configuration is via environment variables. Generation itself makes no external network calls; the gallery counters call Abacus (see below) unless switched off or set to the local `file` store.

### Reverse proxy and client address

The server does not parse `X-Forwarded-For` itself. `server.forward-headers-strategy=native` makes Tomcat's RemoteIpValve rewrite the remote address from `X-Forwarded-For`, and only when the direct peer is a private or loopback proxy. This client address is used for rate limiting and for counter de-duplication; IPv6 addresses are grouped by their /64 prefix, because one subscriber usually owns a whole /64. A reverse proxy with a public IP must be listed in `server.tomcat.remoteip.internal-proxies` (env `SERVER_TOMCAT_REMOTEIP_INTERNALPROXIES`); otherwise all clients share one rate-limit bucket.

### Example counters configuration

The gallery's like and download counters are kept in a counter store chosen by `STARTER_EXAMPLES_COUNTERS_STORE`. Both Docker images (the released one from `src/jreleaser/.../docker/Dockerfile.tpl` and the root `Dockerfile`) set it to `abacus`: the public Abacus service (`https://abacus.jasoncameron.dev`, no API key, no host setup). The application default is `file`: a local JSON file (`STARTER_EXAMPLES_COUNTERS_FILE`), so a server started locally simulates the counters without network access and keeps them across restarts. Only `starter-server` calls the store. Each entry has three counters in one namespace; the key is `dl`, `like` or `unlike` plus the first 24 hex characters of SHA-256 of `owner/repo/exampleId`. The server reads all counts every 5 minutes and serves the cached copy (`GET /api/v1/examples/counters`); `available` is true only after a successful read. Outbound calls are throttled to a total of 25 per 10 s (Abacus allows 30 per 10 s per IP), split into a write bucket (`max(1, total*2/5)` per 10 s) and a read bucket (the rest), so scheduled reads never wait on user actions. Scheduling is switched on in the server (`@EnableScheduling`) with a pool of 2 threads. Downloads are counted only for `GET` (not `HEAD`).

`POST .../like`, `.../unlike` and `.../install` require the request header `X-Starter-Client` (400 without it) and are de-duplicated per client address while the server runs (hashes only), and so are ZIP downloads. The client address is the one resolved by Tomcat's RemoteIpValve (see "Reverse proxy and client address" above).

| Variable | Default | Description |
|----------|---------|-------------|
| `STARTER_EXAMPLES_COUNTERS_ENABLED` | `true` | Switch counting on or off. Off: counter endpoints answer 503 and `available` is false |
| `STARTER_EXAMPLES_COUNTERS_STORE` | `file` (`abacus` in the Docker image) | Counter store: `abacus` (public Abacus service) or `file` (local JSON file, for development) |
| `STARTER_EXAMPLES_COUNTERS_FILE` | `~/.operaton-starter/counters.json` | JSON file of the `file` store; created on first write, a corrupt file stops startup |
| `STARTER_EXAMPLES_COUNTERS_BASEURL` | `https://abacus.jasoncameron.dev` | Counter service base URL; must be https (http only for `localhost` / `127.0.0.1`) |
| `STARTER_EXAMPLES_COUNTERS_NAMESPACE` | `operatonstarter` | Abacus namespace, 3-64 characters `a-z0-9` |
| `STARTER_EXAMPLES_COUNTERS_REFRESHINTERVAL` | `PT5M` | How often the server re-reads all counts (ISO-8601 duration, minimum `PT30S`) |
| `STARTER_EXAMPLES_COUNTERS_REQUESTSPER10SECONDS` | `25` | Total outbound call throttle per 10 s, at least 2 (split into a write and a read bucket) |

A self-hosted instance that keeps the default namespace adds to and shows the same counts as start.operaton.org. Set `STARTER_EXAMPLES_COUNTERS_NAMESPACE` to keep separate counts, or set `STARTER_EXAMPLES_COUNTERS_ENABLED=false`.

Known limits: anyone who knows the key names can raise counts; Abacus deletes a counter 6 months after its last access; there is no SLA (countapi.xyz, a similar service, shut down). Counter failures are logged and never block a download; the UI shows "–" instead of 0 when counts are unavailable.

## Local Development Environment

`docker-compose.dev.yml` at project root (distinct from `docker-compose.yml` generated inside project archives):

```bash
# Build the fat JAR first
./mvnw verify -pl starter-templates,starter-server -am

# Start the backend container
docker compose -f docker-compose.dev.yml up
```

Allows `starter-web` frontend developers to run the backend locally:
```bash
cd starter-web && npm run dev  # Vite dev server proxies /api/** to localhost:8080
```

See [`docs/release.md`](../release.md) for full release procedure.
