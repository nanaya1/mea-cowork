import { escapeRegExp } from 'es-toolkit'

// Electron may compact the application name into a single product token.
export function webviewUserAgent(original: string, appName: string): string {
  const product = appName.trim().split(/\s+/).map(escapeRegExp).join('\\s*')
  const products = product ? `(?:${product}|Electron)` : 'Electron'
  return original.replace(new RegExp(`(^|\\s)${products}/\\S+`, 'gi'), '').trim()
}
