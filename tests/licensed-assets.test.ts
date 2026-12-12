import {describe,expect,it} from 'vitest'
import {readFileSync} from 'node:fs'
import {MEDIA_SLOTS} from '../content/media-slots.generated'
import {findSlot,slotAspect} from '../domain/media-slots'
import {needsCrop} from '../tools/images/handoff'
import {validateLicensedAssetRecord,type LicensedAssetRecord} from '../tools/images/licensed-assets'

const manifest=JSON.parse(readFileSync('tools/images/licensed-assets.json','utf8')) as {schemaVersion:number;assets:LicensedAssetRecord[]}

describe('licensed stone-tool image sources',()=>{
  it('has one source record for every taxon with a documented key lithic type',()=>{
    expect(manifest.schemaVersion).toBe(1)
    expect(manifest.assets.map(asset=>asset.slotId).sort()).toEqual(['erectus.L2','habilis.L2','heidelbergensis.L2','neanderthal.L2','sapiens.L2'])
  })
  it('uses open class-C slots, exact licence metadata and stable Wikimedia source pages',()=>{
    for(const asset of manifest.assets){
      const slot=findSlot(MEDIA_SLOTS,asset.slotId)
      expect(validateLicensedAssetRecord(asset,slot),asset.slotId).toEqual([])
      expect(slot?.evidenceClass).toBe('C')
      expect(slot?.kind).toBe('specimen-photo')
      expect(asset.sourceUrl).toMatch(/^https:\/\/commons\.wikimedia\.org\/wiki\/File:/)
      expect(asset.downloadUrl).toMatch(/^https:\/\/upload\.wikimedia\.org\/wikipedia\/commons\//)
      expect(asset.licenseUrl).toMatch(/^https:\/\/creativecommons\.org\//)
    }
  })
  it('matches source aspect ratios so the CMS will not crop diagnostic artefact features',()=>{
    for(const asset of manifest.assets){
      const slot=findSlot(MEDIA_SLOTS,asset.slotId)!
      expect(needsCrop(asset.expectedWidth,asset.expectedHeight,slotAspect(slot)!),asset.slotId).toBe(false)
    }
  })
  it('keeps attribution uncertainty visible instead of asserting a named toolmaker',()=>{
    for(const asset of manifest.assets){
      expect(asset.note.length,asset.slotId).toBeGreaterThan(80)
      expect(asset.specimenRef.length,asset.slotId).toBeGreaterThan(25)
      expect(asset.credit,asset.slotId).toContain(asset.creator)
    }
    expect(manifest.assets.find(asset=>asset.slotId==='habilis.L2')?.note).toContain('individual maker is unknown')
    expect(manifest.assets.find(asset=>asset.slotId==='heidelbergensis.L2')?.note).toContain('not identified')
    expect(manifest.assets.find(asset=>asset.slotId==='neanderthal.L2')?.note).toContain('not taxon-exclusive')
  })
})
