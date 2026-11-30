import {readFileSync, existsSync, readdirSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {join, resolve} from 'node:path'

const root = resolve(import.meta.dirname, '..')
const errors = []
const manifestPath = join(root, 'public/assets/asset-manifest.json')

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
      for (const item of data.assets) {
        const path = typeof item.path === 'string' ? item.path : ''
        if (!path.startsWith('/assets/')) {
          errors.push(`invalid asset path: ${path || '(empty)'}`)
          continue
        }
        if (listed.has(path)) errors.push(`${path}: duplicate manifest entry`)
        listed.add(path)

        const fp = join(root, 'public', path.replace(/^\//, ''))
        if (!existsSync(fp)) {
          errors.push(`${path}: listed asset is missing`)
          continue
        }

        if (item.sha256) {
          const actual = createHash('sha256').update(readFileSync(fp)).digest('hex')
          if (actual !== item.sha256) errors.push(`${path}: sha256 mismatch`)
        }
      }

      const samplesDir = join(root, 'public/assets/species/samples')
      if (existsSync(samplesDir)) {
        for (const file of readdirSync(samplesDir)) {
          const path = `/assets/species/samples/${file}`
          if (!listed.has(path)) errors.push(`${path}: missing from asset manifest`)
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
