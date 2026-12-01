import {readFileSync, existsSync, readdirSync, statSync} from 'node:fs'
import {createHash} from 'node:crypto'
import sharp from 'sharp'
import {join, resolve, sep} from 'node:path'

const root = resolve(import.meta.dirname, '..')
const assetsRoot = join(root, 'public/assets')
const manifestPath = join(assetsRoot, 'asset-manifest.json')
const errors = []

function listAssetFiles(directory, relative = '') {
  const files = []
  for (const entry of readdirSync(join(directory, relative), {withFileTypes: true})) {
    const child = join(relative, entry.name)
    if (entry.isDirectory()) files.push(...listAssetFiles(directory, child))
    else if (entry.isFile()) files.push('/assets/' + child.split(sep).join('/'))
    else errors.push(`public/assets/${child}: unsupported filesystem entry`)
  }
  return files
}

if (!existsSync(manifestPath)) {
  errors.push('missing: public/assets/asset-manifest.json')
} else {
  let data
  try {
    data = JSON.parse(readFileSync(manifestPath, 'utf8'))
  } catch (error) {
    errors.push(`public/assets/asset-manifest.json: invalid JSON (${error.message})`)
  }

  if (data) {
    const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
    if (data.version !== (pkg.version || '').replace('0.', '')) {
      errors.push(`asset-manifest version is not aligned with package release ${pkg.version}`)
    }

    if (!Array.isArray(data.assets)) {
      errors.push('asset-manifest assets must be an array')
    } else {
      const listed = new Set()
      const ids = new Set()

      for (const item of data.assets) {
        if (!item || typeof item !== 'object' || Array.isArray(item)) {
          errors.push('asset-manifest contains a non-object asset entry')
          continue
        }

        const id = typeof item.id === 'string' ? item.id : ''
        const path = typeof item.path === 'string' ? item.path : ''
        if (!id) errors.push('asset-manifest contains an asset without an id')
        else if (ids.has(id)) errors.push(`duplicate asset id: ${id}`)
        else ids.add(id)

        if (!path.startsWith('/assets/') || path.split('/').includes('..')) {
          errors.push(`invalid asset path: ${path || '(empty)'}`)
          continue
        }
        if (listed.has(path)) errors.push(`${path}: duplicate manifest entry`)
        listed.add(path)

        const fp = join(assetsRoot, path.slice('/assets/'.length))
        if (!existsSync(fp) || !statSync(fp).isFile()) {
          errors.push(`${path}: listed asset is missing or is not a file`)
          continue
        }

        if (typeof item.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(item.sha256)) {
          errors.push(`${path}: missing or invalid SHA-256 in manifest`)
        } else {
          const actual = createHash('sha256').update(readFileSync(fp)).digest('hex')
          if (actual !== item.sha256) errors.push(`${path}: sha256 mismatch`)
        }

        if (item.kind === 'hero') {
          if (item.format !== 'webp' || !Number.isInteger(item.width) || item.width <= 0 ||
              !Number.isInteger(item.height) || item.height <= 0) {
            errors.push(`${path}: hero manifest requires format=webp and positive width/height`)
          } else {
            try {
              const metadata = await sharp(fp).metadata()
              if (metadata.format !== item.format) {
                errors.push(`${path}: expected ${item.format}, got ${metadata.format || 'unknown'}`)
              }
              if (metadata.width !== item.width || metadata.height !== item.height) {
                errors.push(`${path}: expected ${item.width}x${item.height}, got ${metadata.width || '?'}x${metadata.height || '?'}`)
              }
            } catch {
              errors.push(`${path}: unreadable image`)
            }
          }
        }
      }

      const excluded = new Set([
        '/assets/asset-manifest.json',
        '/assets/catalog-runtime-manifest.json',
      ])
      for (const path of listAssetFiles(assetsRoot)) {
        if (!excluded.has(path) && !listed.has(path)) {
          errors.push(`${path}: missing from asset manifest`)
        }
      }
    }
  }
}

if (errors.length) {
  for (const error of errors) console.error('ERROR', error)
  process.exit(1)
}
console.log('Asset audit passed.')
