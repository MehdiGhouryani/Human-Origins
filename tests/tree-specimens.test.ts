import {describe,it,expect} from 'vitest'
import {readFileSync} from 'node:fs'
import {MEDIA_SLOTS} from '../content/media-slots.generated'
import {contentCatalog} from '../content/catalog'
import {specimenRecords} from '../content/specimens'
import {TAXA} from '../tools/images/taxa'

const manifest=JSON.parse(readFileSync('tools/images/tree-specimens.json','utf8')) as {
  schemaVersion:number
  assets:{taxonId:string;slotId:string;specimenId:string;specimenRef:string;sourceId:string;sourcePageUrl:string;downloadUrl:string;creator:string;license:string;licenseUrl:string;evidenceClass:string;kind:string;isDefault:boolean;alt:string;note:string}[]
}

describe('licensed main-path tree specimen media',()=>{
  it('has one unique, licensed S01 source for every main-path taxon',()=>{
    expect(manifest.schemaVersion).toBe(1)
    expect(manifest.assets).toHaveLength(TAXA.length)
    expect(new Set(manifest.assets.map(asset=>asset.taxonId)).size).toBe(TAXA.length)
    expect(new Set(manifest.assets.map(asset=>asset.slotId)).size).toBe(TAXA.length)
    expect(manifest.assets.map(asset=>asset.taxonId).sort()).toEqual(TAXA.map(taxon=>taxon.id).sort())
  })

  it('matches every source, specimen, taxon, and generated tree slot',()=>{
    for(const asset of manifest.assets){
      const taxon=TAXA.find(item=>item.id===asset.taxonId)
      expect(taxon?.treeIconSpecimen).toBe(asset.specimenRef)
      expect(taxon?.treeIconEvidenceClass).toBe(asset.evidenceClass)
      expect(taxon?.treeIconMediaKind).toBe(asset.kind)
      expect(contentCatalog.taxa.some(item=>String(item.id)===asset.taxonId)).toBe(true)
      expect(contentCatalog.sources.some(item=>String(item.id)===asset.sourceId)).toBe(true)
      expect(specimenRecords.some(item=>String(item.id)===asset.specimenId)).toBe(true)

      const slot=MEDIA_SLOTS.find(item=>String(item.id)===asset.slotId)
      expect(slot).toBeDefined()
      expect(String(slot?.taxonId)).toBe(asset.taxonId)
      expect(slot?.series).toBe('S01')
      expect(slot?.role).toBe('tree-thumbnail')
      expect(slot?.applicable).toBe(true)
      expect(slot?.holdReason).toBe('')
      expect(slot?.evidenceClass).toBe(asset.evidenceClass)
      expect(slot?.kind).toBe(asset.kind)
      expect(slot?.ratio).toBe('1:1')
      expect(slot?.width).toBe(512)
      expect(slot?.height).toBe(512)
    }
  })

  it('uses only approved Creative Commons or CC0 licenses and Wikimedia source URLs',()=>{
    const allowed=new Set(['CC0 1.0','CC BY 2.0','CC BY-SA 2.0','CC BY-SA 2.0 Germany','CC BY-SA 3.0','CC BY-SA 4.0'])
    for(const asset of manifest.assets){
      expect(allowed.has(asset.license)).toBe(true)
      expect(asset.sourcePageUrl).toMatch(/^https:\/\/commons\.wikimedia\.org\/wiki\/File:/)
      expect(asset.downloadUrl).toMatch(/^https:\/\/upload\.wikimedia\.org\/wikipedia\/commons\//)
      expect(asset.licenseUrl).toMatch(/^https:\/\/creativecommons\.org\//)
      expect(asset.creator.trim().length).toBeGreaterThan(1)
      expect(asset.alt.trim().length).toBeGreaterThan(20)
      expect(asset.note.trim().length).toBeGreaterThan(20)
      expect(asset.isDefault).toBe(true)
    }
  })
})
