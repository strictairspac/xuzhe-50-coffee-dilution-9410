import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'

export async function resolve(specifier, context, nextResolve) {
  if (specifier.startsWith('.') || specifier.startsWith('/')) {
    try {
      return await nextResolve(specifier, context)
    } catch (error) {
      if (error?.code !== 'ERR_MODULE_NOT_FOUND') throw error
      const base = new URL(specifier, context.parentURL)
      const path = fileURLToPath(base)
      for (const candidate of [`${path}.ts`, `${path}.vue`, `${path}.json`]) {
        if (existsSync(candidate)) return { url: pathToFileURL(candidate).href, shortCircuit: true }
      }
      throw error
    }
  }
  return nextResolve(specifier, context)
}

export async function load(url, context, nextLoad) {
  if (url.endsWith('.json')) {
    const path = fileURLToPath(url)
    return { format: 'json', source: readFileSync(path, 'utf8'), shortCircuit: true }
  }
  return nextLoad(url, context)
}
