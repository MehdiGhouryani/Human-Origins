import {describe,expect,it} from 'vitest'
import {resolveConfiguredCmsPath} from '../infrastructure/cms/paths'

describe('CMS storage path configuration',()=>{
  const fallback='/srv/human-origins/.cms-data/cms.sqlite'

  it('uses the persistent default when the environment variable is absent',()=>{
    expect(resolveConfiguredCmsPath(undefined,fallback)).toBe(fallback)
  })

  it('uses the persistent default when the environment variable is empty or whitespace',()=>{
    expect(resolveConfiguredCmsPath('',fallback)).toBe(fallback)
    expect(resolveConfiguredCmsPath('      ',fallback)).toBe(fallback)
  })

  it('trims an explicitly configured path without replacing it',()=>{
    expect(resolveConfiguredCmsPath('  /data/cms.sqlite  ',fallback)).toBe('/data/cms.sqlite')
  })
})
