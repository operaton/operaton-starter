import { ref } from 'vue'
import { downloadExample } from '@/generated/api'
import type { Example } from '@/generated/types'

export type DownloadState = 'idle' | 'downloading' | 'success' | 'error'

export interface DownloadStatus {
  state: DownloadState
  error?: string
}

/** Two repositories can use the same example id, so status is keyed by `${sourceRepo}/${id}`. */
export function downloadKey(example: Example): string {
  return `${example.sourceRepo ?? ''}/${example.id}`
}

export function useExampleDownload() {
  const statusMap = ref<Map<string, DownloadStatus>>(new Map())

  function getStatus(example: Example): DownloadStatus {
    return statusMap.value.get(downloadKey(example)) ?? { state: 'idle' }
  }

  function setStatus(example: Example, status: DownloadStatus) {
    statusMap.value.set(downloadKey(example), status)
  }

  async function download(example: Example) {
    setStatus(example, { state: 'downloading' })

    try {
      const [owner, repo] = (example.sourceRepo ?? '').split('/')
      if (!owner || !repo) {
        throw new Error(`${example.title} has no source repository to download from`)
      }
      const blob = await downloadExample(owner, repo, example.id)
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `${example.id}.zip`
      document.body.appendChild(link)
      link.click()
      document.body.removeChild(link)
      URL.revokeObjectURL(url)

      setStatus(example, { state: 'success' })

      // Clear success message after 3 seconds
      setTimeout(() => {
        setStatus(example, { state: 'idle' })
      }, 3000)
    } catch (error) {
      console.error(`Download of ${downloadKey(example)} failed`, error)
      setStatus(example, {
        state: 'error',
        error: error instanceof Error ? error.message : 'Unknown error'
      })
    }
  }

  function retry(example: Example) {
    // Reset to idle to allow retry
    setStatus(example, { state: 'idle' })
  }

  return {
    getStatus,
    setStatus,
    download,
    retry
  }
}
