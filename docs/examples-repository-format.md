# Examples Repository Format

## Overview

The operaton-starter **Examples Gallery** displays curated, runnable Operaton examples sourced from public GitHub repositories. This document is the **single source of truth** for the `.operaton-starter.yml` manifest format, enabling example authors to publish their work without trial-and-error.

### Rationale

The manifest-based approach decouples example discovery and metadata from the starter source code:

- **Distributed authorship**: Any GitHub repository can contribute examples via a `.operaton-starter.yml` manifest at its root
- **Flexible metadata**: Examples describe themselves with rich fields (buildSystem, tags, integrations, complexity)
- **Responsive gallery**: Operators can register new example sources (via environment variable or PR) without rebuilding the starter
- **Forward compatibility**: Unknown manifest fields are silently ignored, so new examples work with older starter versions
- **Pinned deployments**: Each manifest source is resolved to a commit SHA, so the gallery view and downloaded archives stay synchronized even as repositories advance

## Repository Structure

Descriptor files (`.operaton-starter.yml` or `.operaton-starter.yaml`) can be placed **anywhere** in the repository tree. The starter scans the full repository and loads every descriptor it finds.

### Pattern A: Central root manifest (original pattern, still supported)

```
example-repo/
├── .operaton-starter.yml         # lists all examples with explicit paths
├── examples/
│   ├── leave-request-spring-boot/
│   └── order-fulfillment-quarkus/
└── README.md
```

### Pattern B: Per-directory descriptors (new)

```
example-repo/
├── examples/
│   ├── leave-request-spring-boot/
│   │   ├── .operaton-starter.yml  # describes this example; path defaults to "."
│   │   ├── pom.xml
│   │   └── src/
│   └── order-fulfillment-quarkus/
│       ├── .operaton-starter.yml  # describes this example; path defaults to "."
│       ├── build.gradle
│       └── src/
└── README.md
```

Both patterns can coexist in the same repository.

**Key rules:**

- At least one descriptor file must exist in the repository (at root or in any subdirectory)
- Descriptor filename must be `.operaton-starter.yml` **or** `.operaton-starter.yaml`; if both exist in the same directory, `.yml` is used and `.yaml` is ignored (a warning is logged)
- Multiple descriptor files per repository are supported; example `id` values must be unique across all descriptors in a repository
- Each `examples[].path:` is relative to the descriptor's directory and must exist
- No `..` path traversal; no leading `/`; no null bytes
- Unknown manifest fields (at any nesting level) are silently ignored
- `apiVersion` is major-version gated: only `operaton-starter/v1*` manifests are accepted

## Full `.operaton-starter.yml` Schema

### Top-level

```yaml
apiVersion: operaton-starter/v1    # required
repository:                        # optional
  name: "Operaton Examples"        # optional, string
  description: "..."               # optional, string
  maintainer:                      # optional
    name: "..."                    # optional, string
    url: "..."                     # optional, URL
examples: [...]                    # list of entries (kind defaults to `example`)
extensions: [...]                  # optional list of connectors/plugins/client SDKs (`kind` required)
```

Both lists share the entry schema below. The gallery shows them together with kind tabs
(All / Examples / Connectors / Plugins / Client SDKs) and a search across title, id, description, tags and integrations.
The default registry includes `kthoms/operaton-extensions`.

### Install coordinates for extensions

Connectors, plugins and client SDKs are libraries, not projects, so alongside the downloadable source an entry
should say how to depend on it:

```yaml
extensions:
  - id: pdf
    kind: connector
    title: "PDF connector"
    shortDescription: "Generate PDF documents from templates ..."
    path: connectors/pdf
    coordinates:
      - { type: maven, name: "io.github.kthoms.operaton.connector.pdf:pdf-connector" }
      - { type: maven, name: "io.github.kthoms.operaton.connector.pdf:pdf-connector-spring-boot-starter", label: "Spring Boot starter" }
  - id: go
    kind: client-sdk
    title: "Go External Task Client"
    shortDescription: "..."
    path: clients/go
    coordinates:
      - { type: go, name: "github.com/kthoms/operaton-extensions/clients/go" }
```

Coordinates with an unknown `type` or without a `name` are dropped (and logged as a warning).

A `maven` coordinate may give `groupId` and `artifactId` as separate fields instead of `name`; they are
normalised to `name: groupId:artifactId`. `name` keeps working, and if both forms are given and disagree
(or only one of `groupId`/`artifactId` is given) the coordinate is dropped with a warning.

```yaml
    coordinates:
      - { type: maven, groupId: "io.github.kthoms.operaton.connector.pdf", artifactId: "pdf-connector", version: "1.0.0" }
```

### Composite manifests (`include:`)

Instead of an inline entry, `extensions:` and `examples:` may list `- include: <path>`, so each extension keeps
its own entry next to its code:

```yaml
# .operaton-starter.yml
apiVersion: operaton-starter/v1
extensions:
  - include: connectors/s3/extension.yml
  - include: connectors/pdf/extension.yml
```

```yaml
# connectors/s3/extension.yml  (one entry mapping, no apiVersion)
id: s3
kind: connector
title: "S3 connector"
shortDescription: "Read and write S3 objects"
coordinates:
  - { type: maven, groupId: "io.github.kthoms.operaton.connector.s3", artifactId: "s3-connector" }
```

Rules:

- The include path is relative to the directory of the including descriptor and follows the `path` safety rules
  (no `..`, no leading `/`); an unsafe include path rejects the descriptor, like an unsafe `path`.
- The file is fetched at the same commit as the descriptor and holds exactly one entry with the regular entry schema
  (unknown keys ignored). It has no `apiVersion`. Max 256 KB.
- The entry's `path` is relative to the included file's directory and defaults to that directory.
- `kind` is required for entries included from `extensions:` and defaults to `example` under `examples:`.
- Entries and includes are processed in the order they appear in the file, so for a duplicate `id` the first occurrence wins, whether inline or included.
- An unsafe include path rejects the whole descriptor. An included file that cannot be fetched, parsed or validated (including an unsafe `path` inside it) skips only that entry with a warning; the other entries still load. Skipped entries are reported in the source status (`outcome: "partial"`, `skippedEntries`, `skippedReasons`) of `POST /api/v1/examples/refresh` and `GET /actuator/examples`.
- Keys next to `include` (such as `id` or `title`) are ignored and logged as a warning.
- Include and `path` values must not contain `%`, `?`, `#`, a backslash or control characters (besides `..`, a leading `/` and blank values).
- Included files are fetched concurrently (at most 8 at a time) and cached by repository, commit and path, so refreshing an unchanged commit does not fetch them again.
- Includes cannot be nested (an included file containing `include` is skipped), and at most 500 includes per descriptor are honoured.

### Example Entry

| Field | Required | Type | Notes |
|-------|----------|------|-------|
| `id` | yes | slug | Unique within the repo, `[a-z0-9-]+`, e.g., `leave-request-spring-boot` |
| `kind` | no | enum | `example` (default), `connector`, `plugin` or `client-sdk`. Required for entries under `extensions:` |
| `coordinates` | no | list of `{type, name \| groupId+artifactId (maven), label?, version?}` | How to install an extension. `type` is `maven` (`name` = `groupId:artifactId`, or give `groupId` and `artifactId` separately), `npm`, `pypi`, `crates` or `go` (`name` = package/module). `version` is optional; when omitted the gallery tells users to consult the documentation. The gallery renders a ready-to-copy snippet per coordinate under "Install & details". Intended for `connector`, `plugin` and `client-sdk` entries |
| `title` | yes | string | Display name, e.g., `"Leave Request (Spring Boot)"` |
| `icon` | no | emoji or path | Single emoji char (e.g., `📝`), or repo-relative path to SVG/PNG ≤ 64×64 |
| `path` | no | path | Relative to the directory containing this descriptor. Omit (or use `.`) to mean "the same directory as this descriptor". No `..`, no leading `/`. |
| `shortDescription` | yes | string ≤ 200 | One-line teaser for cards and list views |
| `longDescription` | no | markdown | Multi-paragraph description with bullet points, code blocks, etc. |
| `buildSystem` | no | enum | `maven` or `gradle` |
| `runtime` | no | enum | `spring-boot`, `quarkus`, `plain-java`, or `other` |
| `operatonVersion` | no | string | e.g., `"2.1.1"` or `"1.0.0-beta-5"` |
| `compatibility` | no | list of minor versions | Operaton minors the entry works with, e.g. `[2.0, 2.1, 2.2]` (unquoted is fine: `2.10` stays `2.10`). When present, the detail page shows it as "Operaton version" instead of `operatonVersion`: one or two minors as a list (`2.1, 2.2`), more as a range (`2.0 - 2.2`) |
| `javaVersion` | no | string | e.g., `"21"` or `"17+"` |
| `complexity` | no | enum | `beginner`, `intermediate`, or `advanced` |
| `tags` | no | list of `{label, category}` | Facets for filtering: see section below |
| `integrations` | no | list of strings | Free-form: e.g., `[rest, dmn, kafka, external-task]` |
| `bpmnConcepts` | no | list of strings | Covered patterns: e.g., `[user-task, exclusive-gateway, compensation]` |
| `requires` | no | string | Free-form prerequisites, e.g., `"Java 21+, Docker (for Postgres)"` |
| `technologies` | no | list of `{name, version?}` | External technologies an extension adapts (a connector's target system or protocol) with the client version it builds against, e.g. `- { name: "Apache Kafka", version: "4.4" }`. When present, the detail page shows them as "Requires" (`Apache Kafka 4.4`) instead of `requires`. An entry without `name` is ignored |
| `authors` | no | list of `{name, url?}` | Author names and GitHub/website links |
| `license` | no | SPDX ID | e.g., `"Apache-2.0"` |
| `documentationUrl` | no | URL | Link to example README or docs site |
| `demoVideoUrl` | no | URL | Link to demo/tutorial video |
| `screenshots` | no | list of paths | Repo-relative image paths for detail view |
| `lastUpdated` | no | ISO date | e.g., `"2026-06-10"`; falls back to GitHub commit date if omitted |

> **Path resolution**: The `path` field is resolved relative to the directory where the descriptor lives. A root-level manifest (`/.operaton-starter.yml`) with `path: examples/foo` behaves identically to before. A descriptor at `examples/foo/.operaton-starter.yml` with no `path` (or `path: .`) means the example occupies `examples/foo/`.

### Tags: Faceted Search

Tags enable filtering in the gallery. Each tag has a `label` (display string) and a `category`:

| Category | Examples | Purpose |
|----------|----------|---------|
| `runtime` | Spring Boot, Quarkus, Plain Java | Runtime environment filter |
| `buildSystem` | Maven, Gradle | Build tool filter |
| `complexity` | Beginner, Intermediate, Advanced | Skill level indicator |
| `concept` | Approval, DMN, REST, User Task, Compensation | Process pattern or domain concept |
| `integration` | Kafka, REST, Database, External Task | External system integration |

**Example tag list:**

```yaml
tags:
  - { label: "Approval", category: "concept" }
  - { label: "DMN", category: "concept" }
  - { label: "REST", category: "integration" }
  - { label: "Spring Boot", category: "runtime" }
  - { label: "Maven", category: "buildSystem" }
  - { label: "Beginner", category: "complexity" }
```

## Annotated Complete Example

```yaml
apiVersion: operaton-starter/v1

repository:
  name: "Operaton Examples"
  description: "Curated, runnable examples illustrating common Operaton patterns and integrations."
  maintainer:
    name: "Karsten Thoms"
    url: "https://github.com/kthoms"

examples:
  # Spring Boot + Maven: Simple approval flow with DMN policy
  - id: leave-request-spring-boot
    title: "Leave Request (Spring Boot + Maven)"
    icon: "📝"
    path: examples/leave-request-spring-boot
    shortDescription: >
      Classic leave-request approval flow with a REST API, a user task, and a DMN-based vacation policy.
    longDescription: |
      A complete, runnable Spring Boot example showing how to model a leave-request
      approval process in Operaton. Demonstrates:

      - Submitting a request via REST
      - Routing to a manager user task
      - Evaluating a DMN policy for auto-approval thresholds
      - Sending a notification on completion

      Includes integration tests and a `docker-compose.yml` for a Postgres backend.
    buildSystem: maven
    runtime: spring-boot
    operatonVersion: "2.1.1"
    javaVersion: "21"
    complexity: beginner
    tags:
      - { label: "Approval", category: "concept" }
      - { label: "DMN", category: "concept" }
      - { label: "REST", category: "integration" }
    integrations: [rest, dmn, postgres]
    bpmnConcepts: [user-task, exclusive-gateway, business-rule-task, service-task]
    requires: "Java 21+, Docker (for Postgres)"
    authors:
      - { name: "Karsten Thoms", url: "https://github.com/kthoms" }
    license: "Apache-2.0"
    documentationUrl: "https://github.com/operaton/operaton-examples/blob/main/examples/leave-request-spring-boot/README.md"
    screenshots:
      - examples/leave-request-spring-boot/docs/process.png
    lastUpdated: "2026-06-10"

  # Quarkus + Gradle: Event-driven with external task workers
  - id: order-fulfillment-quarkus
    title: "Order Fulfillment (Quarkus + Gradle)"
    icon: "📦"
    path: examples/order-fulfillment-quarkus
    shortDescription: >
      End-to-end order fulfillment process on Quarkus with Kafka events and external task workers.
    longDescription: |
      A Quarkus-based example modeling order intake, payment, and shipping.

      - Kafka inbound trigger for new orders
      - External task pattern for payment and shipment services
      - Compensation on payment failure
    buildSystem: gradle
    runtime: quarkus
    operatonVersion: "2.1.1"
    javaVersion: "21"
    complexity: intermediate
    tags:
      - { label: "Order Mgmt", category: "concept" }
      - { label: "Kafka", category: "integration" }
      - { label: "External Task", category: "concept" }
    integrations: [kafka, rest, external-task]
    bpmnConcepts: [message-start-event, parallel-gateway, compensation, external-task]
    requires: "Java 21+, Docker (Kafka, Postgres)"
    authors:
      - { name: "Karsten Thoms", url: "https://github.com/kthoms" }
    license: "Apache-2.0"
    documentationUrl: "https://github.com/operaton/operaton-examples/blob/main/examples/order-fulfillment-quarkus/README.md"
    lastUpdated: "2026-06-12"

  # Plain Java embedded: Minimal footprint with timers
  - id: incident-escalation-plain-java
    title: "Incident Escalation (Plain Java embedded)"
    icon: "🚨"
    path: examples/incident-escalation-plain-java
    shortDescription: >
      Minimal example embedding the Operaton engine in a plain Java app, no framework, with timer escalation.
    buildSystem: maven
    runtime: plain-java
    operatonVersion: "2.1.1"
    javaVersion: "17"
    complexity: advanced
    tags:
      - { label: "Embedded", category: "runtime" }
      - { label: "Timer", category: "concept" }
    integrations: []
    bpmnConcepts: [timer-boundary-event, escalation, sub-process]
    requires: "Java 17+"
    authors:
      - { name: "Karsten Thoms", url: "https://github.com/kthoms" }
    license: "Apache-2.0"
    lastUpdated: "2026-06-08"
```

## Forward Compatibility Contract

### Unknown Fields Are Silently Ignored

The parser accepts any unknown fields at any nesting level and ignores them gracefully. This allows example authors to:

- Add custom metadata fields for their own tooling
- Future-proof examples against starter schema extensions

```yaml
apiVersion: operaton-starter/v1
examples:
  - id: my-example
    path: examples/my-example
    shortDescription: "Example"
    customField: "This is silently ignored by the starter"
    myCompanyMetadata:
      someKey: value
```

**Result:** The example parses successfully; custom fields are not exposed in the gallery but do not break validation.

### `apiVersion` Major-Version Gating

The manifest `apiVersion` must start with `operaton-starter/v1`. Manifests with `v2` or higher are rejected at parse time.

| apiVersion | Status |
|------------|--------|
| `operaton-starter/v1` | Accepted |
| `operaton-starter/v1.2.3` | Accepted (v1 prefix) |
| `operaton-starter/v2` | Rejected |
| `operaton-starter/v0.5` | Rejected |
| (missing) | Rejected |

This ensures **backward compatibility**: old starter versions safely ignore newer manifests, and new starter versions can introduce breaking changes in `v2` without ambiguity.

## Registration: Adding Your Example Repository

### Option 1: Environment Variable (Self-Hosted)

When running operaton-starter in Docker or standalone mode, set the `STARTER_EXAMPLES_REPOSITORIES` environment variable to a comma-separated list of GitHub repository tokens:

```bash
docker run -p 8080:8080 \
  -e STARTER_EXAMPLES_REPOSITORIES="operaton/operaton-examples,myorg/my-examples" \
  operaton/operaton-starter:latest
```

The starter will fetch `.operaton-starter.yml` from each repository's default branch at startup (and on manual `/api/v1/examples/refresh` POST).

### Option 2: Pull Request (Upstream starter-starter)

Contribute your repository to the default configuration by opening a PR to the operaton-starter repository:

1. Edit [`starter-server/src/main/resources/application.properties`](../starter-server/src/main/resources/application.properties)
2. Extend `starter.examples.repositories` with your repository token, e.g.:
   ```
   starter.examples.repositories=${STARTER_EXAMPLES_REPOSITORIES:operaton/operaton-examples,myorg/my-examples}
   ```
3. Open a PR and describe your examples in the commit message
4. Once merged and released, your examples appear in the public `start.operaton.org` gallery

### Example Registration Checklist

Before registering your repository, verify:

- [ ] At least one `.operaton-starter.yml` or `.operaton-starter.yaml` exists in the repository (at root or in any subdirectory)
- [ ] `apiVersion: operaton-starter/v1` is present
- [ ] All `path` values (when provided) reference existing directories relative to their descriptor's location
- [ ] At least 3 examples cover the runtime matrix (Spring Boot, Quarkus, plain Java)
- [ ] Each example has a long description, emoji icon, and tags spanning multiple categories
- [ ] All URLs in `authors[].url`, `documentationUrl`, `demoVideoUrl` are live
- [ ] Examples build and run without errors
- [ ] License is declared (Apache-2.0 recommended for consistency)

## Testing Your Manifest

The starter includes a **smoke test** that validates example manifests against the committed fixture at build time:

```bash
./mvnw test -Dtest=ExampleManifestParserSmokeTest
```

This ensures your examples parse without rejection. For local testing before committing:

```bash
# Parse your manifest locally
java -cp starter-server/target/classes:... \
  org.operaton.dev.starter.server.examples.ExampleManifestParser \
  .operaton-starter.yml
```

Or use the **refresh endpoint** in a running starter instance:

```bash
curl -X POST http://localhost:8080/api/v1/examples/refresh \
  -H "Content-Type: application/json"
```

The response includes per-source success/failure details and example counts.

## References

- **Architecture Decisions**: [`docs/arc42/decisions.md`](../arc42/decisions.md) (Decisions A4, A12, A13)
- **API Schema**: Auto-generated OpenAPI documentation at `/v3/api-docs` (see `Example` model)
- **Seed Repository**: [`operaton/operaton-examples`](https://github.com/operaton/operaton-examples) with 3+ examples
