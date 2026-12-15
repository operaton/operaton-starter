import type { ExampleCounters, Metadata, ProjectConfig, ProblemDetail } from './types'

/**
 * The server serializes absent optional fields as JSON `null`; the contract (openapi.yaml) models
 * them as absent. Removes `null` object properties recursively so the app sees what types.ts
 * promises. Array elements are kept (a null element is not an absent property).
 */
export function stripNulls<T>(value: unknown): T {
  if (Array.isArray(value)) return value.map((v) => stripNulls(v)) as T
  if (typeof value === 'object' && value !== null) {
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(value)) {
      if (v !== null) out[k] = stripNulls(v)
    }
    return out as T
  }
  return value as T
}

const BASE_URL = import.meta.env.VITE_API_BASE_URL ?? ''

export async function getMetadata(): Promise<Metadata> {
  const response = await fetch(`${BASE_URL}/api/v1/metadata`, {
    headers: { Accept: 'application/json' }
  })
  if (!response.ok) {
    const problem: ProblemDetail = await response.json()
    throw problem
  }
  return stripNulls<Metadata>(await response.json())
}

export async function generateProject(config: ProjectConfig): Promise<Blob> {
  const response = await fetch(`${BASE_URL}/api/v1/generate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/zip' },
    body: JSON.stringify(config)
  })
  if (!response.ok) {
    const problem: ProblemDetail = await response.json()
    throw problem
  }
  return response.blob()
}

export async function previewTemplate(
  templateId: string,
  config: ProjectConfig
): Promise<string | null> {
  try {
    const response = await fetch(`${BASE_URL}/api/v1/preview`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ templateId, config })
    })
    if (!response.ok) return null
    const data = await response.json()
    return data.content ?? null
  } catch {
    return null
  }
}

export async function downloadExample(
  owner: string,
  repo: string,
  exampleId: string
): Promise<Blob> {
  const response = await fetch(
    `${BASE_URL}/api/v1/examples/${owner}/${repo}/${exampleId}/download`,
    {
      headers: { Accept: 'application/zip' }
    }
  )
  if (!response.ok) {
    const problem: ProblemDetail = await response.json()
    throw problem
  }
  return response.blob()
}

export async function getExampleCounters(): Promise<ExampleCounters> {
  const response = await fetch(`${BASE_URL}/api/v1/examples/counters`, {
    headers: { Accept: 'application/json' }
  })
  if (!response.ok) {
    const problem: ProblemDetail = await response.json()
    throw problem
  }
  return stripNulls<ExampleCounters>(await response.json())
}

export async function likeExample(owner: string, repo: string, exampleId: string): Promise<void> {
  const response = await fetch(`${BASE_URL}/api/v1/examples/${owner}/${repo}/${exampleId}/like`, {
    method: 'POST',
    headers: { Accept: 'application/problem+json', 'X-Starter-Client': 'web' }
  })
  if (response.status !== 202) {
    const problem: ProblemDetail = await response.json()
    throw problem
  }
}

export async function unlikeExample(owner: string, repo: string, exampleId: string): Promise<void> {
  const response = await fetch(`${BASE_URL}/api/v1/examples/${owner}/${repo}/${exampleId}/unlike`, {
    method: 'POST',
    headers: { Accept: 'application/problem+json', 'X-Starter-Client': 'web' }
  })
  if (response.status !== 202) {
    const problem: ProblemDetail = await response.json()
    throw problem
  }
}

export async function recordExampleInstall(
  owner: string,
  repo: string,
  exampleId: string
): Promise<void> {
  const response = await fetch(
    `${BASE_URL}/api/v1/examples/${owner}/${repo}/${exampleId}/install`,
    {
      method: 'POST',
      headers: { Accept: 'application/problem+json', 'X-Starter-Client': 'web' }
    }
  )
  if (response.status !== 202) {
    const problem: ProblemDetail = await response.json()
    throw problem
  }
}
