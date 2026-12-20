import {describe,expect,it} from 'vitest'
import {contentCatalog} from '../content/catalog'
import {buildExplorerBootstrap,projectResearchInputs,projectSearchCatalog} from '../features/explorer/bootstrap'
import {buildExplorerResearchData,stripExplorerResearchData} from '../features/explorer/research-data'
import {groupSearchResults} from '../features/search/targets'
import {searchExplorerCatalog,getExplorerSpeciesById,getExplorerClaimsForTaxon,getExplorerSpecimensForTaxon,getExplorerSourcesForTaxon,getExplorerSourceById,getExplorerProvenanceChainForClaim} from '../features/explorer/selectors'

describe('Explorer read model',()=>{
  it('preserves search ranking, groups and links without the full explorer',()=>{
    const full=buildExplorerBootstrap()
    const catalog=projectSearchCatalog(contentCatalog)
    for(const q of ['Dmanisi',' HOMO ','smithsonian','10.','Olduvai','Africa','zzzz']){
      const results=searchExplorerCatalog(catalog,q,80)
      const expected=searchExplorerCatalog(full,q,80)
      expect(results).toEqual(expected)
      expect(groupSearchResults(catalog,results)).toEqual(groupSearchResults(full,expected))
    }
  })

  it('matches the full research payload for every deferred request',()=>{
    const full=buildExplorerBootstrap()
    const queries=[{scope:'atlas'},{scope:'relationships'},
      ...full.species.map(({id})=>({scope:'taxon' as const,taxonId:id})),
    ] as const
    for(const query of queries){
      const inputs=projectResearchInputs(contentCatalog,query)
      expect(buildExplorerResearchData(inputs,query)).toEqual(buildExplorerResearchData(full,query))
      if(query.scope!=='taxon'){
        expect(inputs.specimens).toBeUndefined()
        expect(inputs.occurrences).toBeUndefined()
      }
    }
  })

  it('shares media references and preserves deferred lookup positions',()=>{
    const full=buildExplorerBootstrap()
    const core=buildExplorerBootstrap(undefined,{},undefined,{includeResearchData:false})
    expect(core.indexes).toEqual(full.indexes)
    expect(core).toEqual(stripExplorerResearchData(full))
    for(const species of core.species){
      for(const image of species.media){
        expect(image).toBe(core.media[core.indexes.mediaById[image.id]])
      }
    }
  })
  it('exposes deterministic release metadata and frozen indexes',()=>{
    const bootstrap=buildExplorerBootstrap()
    expect(bootstrap.release).toBe('0.33.0')
    expect(bootstrap.schemaVersion).toBe('4.2.0')
    expect(bootstrap.fingerprint).toMatch(/^[a-f0-9]{32}$/)
    expect(Object.isFrozen(bootstrap)).toBe(true)
    expect(Object.isFrozen(bootstrap.indexes)).toBe(true)
    expect(Object.isFrozen(bootstrap.researchIndexes)).toBe(true)
    expect(bootstrap.indexes.mediaById['media:neanderthal']).toBeDefined()
    expect(bootstrap.researchIndexes.taxonNamesByTaxonId.neanderthal).toEqual([12])
    expect(bootstrap.materialEntities?.length).toBe(22)
    expect(bootstrap.siteContexts?.length).toBe(bootstrap.sites?.length)
  })
  it('resolves indexed lookups without falling back to another record',()=>{
    const bootstrap=buildExplorerBootstrap()
    expect(getExplorerSpeciesById(bootstrap,'neanderthal').name).toContain('neanderthal')
    expect(()=>getExplorerSpeciesById(bootstrap,'not-a-real-taxon')).toThrow('Unknown taxon id')
  })
  it('keeps indexed relationship subsets aligned with canonical arrays',()=>{
    const bootstrap=buildExplorerBootstrap()
    expect(getExplorerClaimsForTaxon(bootstrap,'neanderthal').length).toBeGreaterThan(0)
    expect(getExplorerSpecimensForTaxon(bootstrap,'neanderthal').length).toBeGreaterThan(0)
    expect(getExplorerSourceById(bootstrap,'si-neanderthal-species')).toBeTruthy()
  })
  it('precomputes a traversal-backed provenance chain for every claim',()=>{
    const bootstrap=buildExplorerBootstrap()
    expect(Object.isFrozen(bootstrap.provenanceChains)).toBe(true)
    for(const claim of bootstrap.claims){
      const chain=getExplorerProvenanceChainForClaim(bootstrap,String(claim.id))
      expect(chain).toBeDefined()
      expect(chain?.reachedSource).toBe(true)
      expect(chain?.sourceIds.length).toBeGreaterThan(0)
    }
    expect(getExplorerProvenanceChainForClaim(bootstrap,'not-a-real-claim')).toBeUndefined()
  })
  it('keeps research records out of the public bootstrap and resolves a taxon-scoped projection',()=>{
    const full=buildExplorerBootstrap()
    const researchData=buildExplorerResearchData(full,{scope:'taxon',taxonId:'neanderthal'})
    const slim=stripExplorerResearchData(full)
    const configuredCore=buildExplorerBootstrap(undefined,{},undefined,{includeResearchData:false})
    expect(configuredCore.sources).toBeUndefined()
    expect(configuredCore.specimens).toBeUndefined()
    expect(configuredCore.sites).toBeUndefined()
    expect(configuredCore.taxaWithMappedSites).toEqual(expect.arrayContaining(['sahelanthropus','habilis','boisei','robustus']))
    expect(slim.taxaWithMappedSites).toEqual(full.taxaWithMappedSites)
    expect(slim.sources).toBeUndefined()
    expect(slim.publications).toBeUndefined()
    expect(slim.specimens).toBeUndefined()
    expect(slim.occurrences).toBeUndefined()
    expect(slim.materialEntities).toBeUndefined()
    expect(slim.sites).toBeUndefined()
    expect(slim.siteContexts).toBeUndefined()
    expect(slim.species).toEqual(full.species)
    expect(researchData.specimens.length).toBeGreaterThan(0)
    expect(researchData.specimens.every(item=>item.taxonId==='neanderthal')).toBe(true)
    expect(getExplorerSpecimensForTaxon(slim,'neanderthal',researchData).length).toBe(researchData.specimens.length)
    expect(getExplorerSourcesForTaxon(slim,'neanderthal',researchData).length).toBeGreaterThan(0)
  })
  it('loads atlas and relationship research scopes separately from the core read model',()=>{
    const full=buildExplorerBootstrap()
    const atlas=buildExplorerResearchData(full,{scope:'atlas'})
    const relationships=buildExplorerResearchData(full,{scope:'relationships'})
    expect(atlas.sites.length).toBe(full.sites?.length)
    expect(atlas.siteContexts.length).toBe(full.siteContexts?.length)
    expect(atlas.sources.length).toBeGreaterThan(0)
    expect(relationships.sources.length).toBeGreaterThan(0)
    expect(relationships.sites).toHaveLength(0)
  })

})