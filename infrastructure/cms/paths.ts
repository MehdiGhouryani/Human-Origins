import 'server-only'

/**
 * Environment variables may be present but empty when loaded from a template .env file.
 * Treat empty/whitespace values as unset so CMS storage always resolves to a durable default.
 */
export function resolveConfiguredCmsPath(value:string|undefined,fallback:string):string{
  const configured=value?.trim()
  return configured||fallback
}
