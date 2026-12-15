import {
  siAmazons3,
  siAmazonsqs,
  siApachekafka,
  siApachemaven,
  siApachepulsar,
  siApachetomcat,
  siAwslambda,
  siDotnet,
  siElasticsearch,
  siGithub,
  siGo,
  siGoogle,
  siGooglecloud,
  siGooglepubsub,
  siGradle,
  siGraphql,
  siHubspot,
  siJavascript,
  siJira,
  siKeycloak,
  siMongodb,
  siMqtt,
  siNatsdotio,
  siNotion,
  siOllama,
  siOpenjdk,
  siOpensearch,
  siOpentelemetry,
  siPagerduty,
  siPostgresql,
  siPrometheus,
  siPython,
  siQuarkus,
  siRabbitmq,
  siRedis,
  siRust,
  siSalesforce,
  siSpringboot,
  siStripe,
  siTelegram,
  siTwilio,
  type SimpleIcon
} from 'simple-icons'
import type { Example } from '@/generated/types'

export interface TechIcon {
  slug: string
  title: string
  hex: string
  path: string
  /** true when the logo needs the dark tile (very dark or very light brand color) */
  dark: boolean
}

/**
 * Curated catalog key -> logo table. Keys are catalog ids, integration names, runtimes,
 * build systems and artifact names. Only keys with a fitting icon in simple-icons 13.21.0 are listed;
 * others (azure-*, msgraph, servicenow, camel, grpc, wiremock, testcontainers, cloudevents, mcp,
 * ldap, mail, dmn, ai-llm, mockito-helpers) have no icon there and fall back to the card's other branches.
 * micrometer-metrics maps to Prometheus, the metrics backend Micrometer is used with.
 */
const TABLE: Record<string, SimpleIcon> = {
  kafka: siApachekafka,
  'history-kafka': siApachekafka,
  s3: siAmazons3,
  'history-archive-s3': siAmazons3,
  'aws-lambda': siAwslambda,
  'aws-sqs-sns': siAmazonsqs,
  'gcp-pubsub': siGooglepubsub,
  gcp: siGooglecloud,
  postgres: siPostgresql,
  postgresql: siPostgresql,
  jdbc: siPostgresql,
  'spring-boot': siSpringboot,
  spring: siSpringboot,
  quarkus: siQuarkus,
  'quarkus-arc': siQuarkus,
  maven: siApachemaven,
  gradle: siGradle,
  'gradle-groovy': siGradle,
  'gradle-kotlin': siGradle,
  'plain-java': siOpenjdk,
  java: siOpenjdk,
  tomcat: siApachetomcat,
  keycloak: siKeycloak,
  'opentelemetry-tracing': siOpentelemetry,
  opentelemetry: siOpentelemetry,
  'micrometer-metrics': siPrometheus,
  elasticsearch: siElasticsearch,
  opensearch: siOpensearch,
  'history-opensearch': siOpensearch,
  mongodb: siMongodb,
  redis: siRedis,
  mqtt: siMqtt,
  nats: siNatsdotio,
  pulsar: siApachepulsar,
  amqp: siRabbitmq,
  github: siGithub,
  'google-workspace': siGoogle,
  hubspot: siHubspot,
  jira: siJira,
  notion: siNotion,
  pagerduty: siPagerduty,
  salesforce: siSalesforce,
  stripe: siStripe,
  telegram: siTelegram,
  twilio: siTwilio,
  'graphql-api': siGraphql,
  ollama: siOllama,
  python: siPython,
  go: siGo,
  js: siJavascript,
  rust: siRust,
  dotnet: siDotnet
}

const DARK_BELOW = 0.05
const LIGHT_ABOVE = 0.7

/** WCAG relative luminance of a 6-digit hex color (no leading #). */
export function luminance(hex: string): number {
  if (!/^[0-9a-fA-F]{6}$/.test(hex)) throw new Error(`Not a 6-digit hex color: ${hex}`)
  const channel = (i: number) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * channel(0) + 0.7152 * channel(2) + 0.0722 * channel(4)
}

/** True when the brand color is too dark to read on the light tile. */
export function isVeryDark(hex: string): boolean {
  return luminance(hex) < DARK_BELOW
}

/** True when the brand color is too light to read on a white or light tile. */
export function isVeryLight(hex: string): boolean {
  return luminance(hex) > LIGHT_ABOVE
}

/** The tile surface a strip logo is drawn on: dark for near-black and near-white brands. */
export function tileSurface(icon: TechIcon): 'light' | 'dark' {
  return icon.dark ? 'dark' : 'light'
}

function toTechIcon(icon: SimpleIcon): TechIcon {
  const lum = luminance(icon.hex)
  return {
    slug: icon.slug,
    title: icon.title,
    hex: icon.hex,
    path: icon.path,
    dark: lum < DARK_BELOW || lum > LIGHT_ABOVE
  }
}

/** Keys of the curated table (for tests and tooling). */
export const techLogoKeys: readonly string[] = Object.keys(TABLE)

/** The raw simple-icons object behind a key (for tests). */
export function rawIconForKey(key: string): SimpleIcon | undefined {
  return Object.hasOwn(TABLE, key) ? TABLE[key] : undefined
}

export function logoForKey(key: string): TechIcon | undefined {
  const icon = rawIconForKey(key.toLowerCase())
  return icon ? toTechIcon(icon) : undefined
}

/** Exact key first, then each '-' separated token. */
// Tokens that describe packaging, not the integrated technology: "sms-connector-spring-boot-starter"
// must not resolve to the Spring Boot logo.
const GENERIC_TOKENS = new Set([
  'spring',
  'boot',
  'starter',
  'connector',
  'plugin',
  'client',
  'operaton',
  'extension',
  'core',
  'api'
])

function lookup(text: string | undefined): TechIcon | undefined {
  if (!text) return undefined
  const exact = logoForKey(text)
  if (exact) return exact
  for (const token of text.toLowerCase().split('-')) {
    if (GENERIC_TOKENS.has(token)) continue
    const hit = logoForKey(token)
    if (hit) return hit
  }
  return undefined
}

function firstHit(values: Array<string | undefined>): TechIcon | undefined {
  for (const v of values) {
    const hit = lookup(v)
    if (hit) return hit
  }
  return undefined
}

/** Maven artifactId, or the last path segment of a name for other ecosystems. */
function artifactName(name: string): string {
  const parts = name.split(/[:/]/)
  return parts[parts.length - 1] ?? name
}

/**
 * Best logo for an entry: its id (whole, then tokens), then integrations, then coordinate
 * artifact names. Never the runtime or build system: those describe how the entry
 * runs, not what it is, and belong in techStrip only.
 */
export function logoForEntry(example: Example): TechIcon | undefined {
  // Examples list the infrastructure they run on (postgres, rest, ...) as integrations; that says
  // nothing about what the example is, so only extensions take their logo from integrations.
  const isExample = (example.kind ?? 'example') === 'example'
  return (
    lookup(example.id) ??
    (isExample ? undefined : firstHit(example.integrations ?? [])) ??
    firstHit((example.coordinates ?? []).map((c) => artifactName(c.name)))
  )
}

/** Up to four distinct logos for the card strip: runtime, build system, integrations. */
export function techStrip(example: Example): TechIcon[] {
  const seen = new Set<string>()
  const out: TechIcon[] = []
  for (const value of [example.runtime, example.buildSystem, ...(example.integrations ?? [])]) {
    const icon = lookup(value)
    if (icon && !seen.has(icon.slug)) {
      seen.add(icon.slug)
      out.push(icon)
      if (out.length === 4) break
    }
  }
  return out
}
