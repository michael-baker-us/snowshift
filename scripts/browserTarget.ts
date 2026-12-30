import { preview } from 'vite'

// Share the deployment URL and base path across functional and timing checks.
const pages = new URL('https://michael-baker-us.github.io/snowshift/')

export function localPreview(port: number) {
  return preview({ base: pages.pathname, preview: { host: '127.0.0.1', port } })
}

export async function browserTarget(port: number) {
  if (process.argv.includes('--pages')) return { url: pages.href, published: true }
  const server = await localPreview(port)
  return { url: server.resolvedUrls!.local[0], published: false, server }
}
