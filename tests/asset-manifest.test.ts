import {existsSync,readFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {describe,expect,it} from 'vitest'

const root=resolve(import.meta.dirname,'..')

describe('public asset manifest and retired assets',()=>{
  const manifest=JSON.parse(readFileSync(join(root,'public/assets/asset-manifest.json'),'utf8')) as {
    assets:{id:string;path:string;sha256?:string;kind?:string;format?:string;width?:number;height?:number}[]
    rules:Record<string,string>
  }

  it('does not publish the retired single-size hero',()=>{
    expect(manifest.assets.some(asset=>asset.id==='hero-evolution')).toBe(false)
    expect(manifest.assets.some(asset=>asset.path==='/assets/hero-evolution.webp')).toBe(false)
    expect(existsSync(join(root,'public/assets/hero-evolution.webp'))).toBe(false)
  })

  it('tracks each responsive hero variant with an integrity hash',()=>{
    const page=readFileSync(join(root,'app/page.tsx'),'utf8')
    const expected=[
      {id:'hero-mobile',file:'hero-mobile.webp',width:1080,height:480},
      {id:'hero-tablet',file:'hero-tablet.webp',width:1536,height:420},
      {id:'hero-desktop',file:'hero-desktop.webp',width:2560,height:550},
    ]
    expect(manifest.rules.hero).toContain('hero-mobile.webp')
    expect(manifest.rules.hero).toContain('hero-tablet.webp')
    expect(manifest.rules.hero).toContain('hero-desktop.webp')

    for(const {id,file,width,height} of expected){
      const path=`/assets/${file}`
      const asset=manifest.assets.find(item=>item.id===id)
      expect(asset?.path,path).toBe(path)
      expect(asset?.sha256,path).toMatch(/^[a-f0-9]{64}$/)
      expect(asset?.format,path).toBe('webp')
      expect(asset?.width,path).toBe(width)
      expect(asset?.height,path).toBe(height)
      expect(existsSync(join(root,'public/assets',file)),file).toBe(true)
      expect(page).toContain(file)
    }
  })

  it('keeps every manifest-listed asset on disk',()=>{
    for(const asset of manifest.assets){
      expect(existsSync(join(root,'public',asset.path.slice(1))),asset.path).toBe(true)
    }
  })

  it('records the retired hero digest and original byte size in the append-only migration',()=>{
    const record=readFileSync(join(root,'migrations/v32-to-v33.ts'),'utf8')
    expect(record).toContain('6830afdca25f921614c94126ad98ffedc92479755f1bf26dca3e77dae9b8aa55')
    expect(record).toContain('bytes:68230')
    expect(record).toContain('hero-mobile.webp')
  })

  it('uses the JavaScript validator and no longer ships the duplicate Python validator',()=>{
    const pkg=JSON.parse(readFileSync(join(root,'package.json'),'utf8')) as {scripts:Record<string,string>}
    expect(pkg.scripts['validate:assets']).toBe('node scripts/validate-assets.mjs')
    expect(existsSync(join(root,'scripts/validate-assets.py'))).toBe(false)
  })
})
