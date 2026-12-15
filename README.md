# operaton-starter

The open-source project generator for the [Operaton](https://operaton.org) BPM ecosystem — hosted at **[start.operaton.org](https://start.operaton.org)**.

Bootstrap Operaton-based projects as downloadable, ready-to-build, immediately runnable archives. Like Spring Initializr, but for Operaton.

## What It Generates

| Project Type | Description |
|-------------|-------------|
| **Process Application** | Spring Boot application embedding the Operaton engine; skeleton BPMN + Java delegate stub |
| **Process Archive** | Engine-agnostic WAR/JAR for deployment to a Standalone Engine or Tomcat |

**Build systems:** Maven · Gradle (Groovy DSL) · Gradle (Kotlin DSL)

Every generated project:
- Compiles and starts on first run — no manual configuration required
- Targets the current stable Operaton release (auto-updated via Renovate)
- Includes a GitHub Actions CI/CD skeleton that passes green on first push
- Propagates Group ID, Artifact ID, and project name into BPMN process IDs, Java packages, and `spring.application.name`
- Includes a purposeful README with next-step instructions and troubleshooting

## Examples Gallery

The web UI includes a curated **Examples Gallery** showcasing runnable Operaton examples from trusted repositories. Each example is a complete, ready-to-build project demonstrating specific patterns (approval workflows, event-driven processing, embedded engines) across different runtimes (Spring Boot, Quarkus, plain Java) and build systems (Maven, Gradle).

Users can browse, filter, and download examples directly from the gallery, jumpstarting their Operaton journey.

**→ [Publish your own examples](docs/examples-repository-format.md)**

### Like and download counters

Each gallery entry shows a like count and a download count.

- **Downloads** are counted when the example ZIP is downloaded. For extensions (connector, plugin, client-sdk), copying the install snippet counts as a download.
- **Likes** can be taken back: clicking the heart again unlikes. Abacus counters only go up, so unlikes are counted on a separate counter and the shown count is likes minus unlikes. The browser remembers your likes in `localStorage`, and the server counts each like, unlike, install-snippet copy and ZIP download once per client address and entry while it runs (IPv6 addresses are grouped by their /64; it keeps only SHA-256 hashes of address and entry, never raw IPs, and forgets the oldest of at most 100,000 when full).
- In the Docker image the counts live in the free public counter service [Abacus](https://abacus.jasoncameron.dev) (no API key, no host setup); the image sets `STARTER_EXAMPLES_COUNTERS_STORE=abacus`. Run any other way (`./mvnw spring-boot:run`, `java -jar`), the server simulates the counters in a local JSON file (`~/.operaton-starter/counters.json` by default) that survives restarts. Only the server calls the counter store. The server reads all counts every 5 minutes and serves the cached copy at `GET /api/v1/examples/counters`; `POST /api/v1/examples/{owner}/{repo}/{exampleId}/like`, `.../unlike` and `.../install` record a like, an unlike or an install-snippet copy (202; 400 without the `X-Starter-Client` request header; 404 for an unknown entry; 503 when counting is off).
- Counter failures are logged and never block a download. When counts are unavailable the UI shows "–" instead of 0.

Limits: anyone who knows the key names can raise counts; Abacus deletes a counter 6 months after its last access; there is no SLA (a similar service, countapi.xyz, shut down). A self-hosted instance that keeps the default namespace adds to and shows the same counts as start.operaton.org. Set its own namespace to keep separate counts, or switch counting off. See the [deployment view](docs/arc42/07-deployment-view.md#example-counters-configuration) for the settings.

## Access Channels

**Web UI** — `start.operaton.org`

Browser-based generator with a project gallery (Explorer path) and a configuration form (Practitioner path). Live file tree preview, IDE deep-links, shareable config URLs.

**CLI**
```bash
npx operaton-starter \
  --groupId com.example \
  --artifactId my-process \
  --projectName "My Process" \
  --projectType PROCESS_APPLICATION \
  --buildSystem GRADLE_KOTLIN \
  > my-process.zip
```

**curl**
```bash
curl -X POST https://start.operaton.org/api/v1/generate \
  -H "Content-Type: application/json" \
  -d '{"projectType":"PROCESS_APPLICATION","buildSystem":"MAVEN","groupId":"com.example","artifactId":"my-process","projectName":"My Process","javaVersion":17}' \
  -o my-process.zip
```

## Self-Hosting

Run your own instance with Docker:

```bash
docker run -p 8080:8080 \
  -e STARTER_DEFAULTS_GROUP_ID=com.myorg \
  docker.io/operaton/operaton-starter:latest
```

The image starts with zero external network calls. All configuration is via environment variables.

| Variable | Description |
|----------|-------------|
| `STARTER_DEFAULTS_GROUP_ID` | Pre-fills the Group ID field |
| `STARTER_DEFAULTS_MAVEN_REGISTRY` | Maven repository URL for generated projects |
| `STARTER_DEFAULTS_OPERATON_VERSION` | Pin Operaton version (self-hosted only) |
| `STARTER_CORS_ALLOWED_ORIGINS` | Comma-separated CORS allowlist for `/api/**` |

## Architecture

operaton-starter is a 5-module Maven monorepo:

```
operaton-starter/
├── starter-templates/   Pure-Java generation engine (zero Spring dependency)
├── starter-server/      Spring Boot REST API
├── starter-archetypes/  GenerationClient interface + mvn archetype:generate integration
├── starter-web/         Vue 3 SPA
└── starter-cli/         CLI npm package (operaton-starter)
```

All channels invoke the same `GenerationEngine.generate(ProjectConfig) → byte[]` — identical output guaranteed by a 6-combination CI test matrix (2 project types × 3 build systems).

See [`docs/arc42/`](docs/arc42/) for full architecture documentation.

## Contributing Examples

Want to share your Operaton example with the community?

1. **Author a new repository** with your example(s) and a `.operaton-starter.yml` manifest
2. **Read the format guide**: [`docs/examples-repository-format.md`](docs/examples-repository-format.md) documents the schema, repository structure, and registration process
3. **Register your repository** either via environment variable (self-hosted) or by opening a PR to add it to the default configuration
4. **Your examples appear** in the public Examples Gallery once deployed

See the [seed repository](https://github.com/operaton/operaton-examples) for a complete example.

## Development

See [CONTRIBUTING.md](CONTRIBUTING.md) for setup instructions and contribution guidelines.

## Releasing

See [`docs/release.md`](docs/release.md) for the release procedure, required GitHub Actions secrets, and troubleshooting guide.

## License

Apache 2.0
