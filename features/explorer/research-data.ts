import type {EvidenceSite,CanonicalSiteContextRecord,MaterialEntityRecord} from '../../domain/contracts'
import type {ExplorerBootstrap,ClientPublicationRecord,ClientSourceRecord} from './bootstrap'
import type {ExplorerOccurrence,ExplorerSpecimen} from './types'

export type ExplorerResearchScope='taxon'|'atlas'|'relationships'
export type ExplorerResearchRequest=
  | {scope:'taxon';taxonId:string}
  | {scope:'atlas'|'relationships'}

export type ExplorerResearchData={
  scope:ExplorerResearchScope
  taxonId?:string
  publications:readonly ClientPublicationRecord[]
  sources:readonly ClientSourceRecord[]
  specimens:readonly ExplorerSpecimen[]
  occurrences:readonly ExplorerOccurrence[]
  materialEntities:readonly MaterialEntityRecord[]
  sites:readonly EvidenceSite[]
  siteContexts:readonly CanonicalSiteContextRecord[]
}

const freeze=<T,>(items:readonly T[]):readonly T[]=>Object.freeze([...items])
const idOf=(value:unknown)=>String(value)
const collectPublications=(bootstrap:ExplorerBootstrap,sources:readonly ClientSourceRecord[])=>{
  const ids=new Set(sources.map(source=>source.publicationId).filter((id):id is NonNullable<typeof id>=>id!==undefined).map(idOf))
  return freeze((bootstrap.publications??[]).filter(item=>ids.has(idOf(item.id))))
}

/** Projects the seven phase-7.3 arrays into the smallest request-specific public payload. */
export function buildExplorerResearchData(
  bootstrap:ExplorerBootstrap,
  request:ExplorerResearchRequest,
):ExplorerResearchData{
  const allSources=bootstrap.sources??[]
  const allSites=bootstrap.sites??[]
  const allSiteContexts=bootstrap.siteContexts??[]
  const allSpecimens=bootstrap.specimens??[]
  const allOccurrences=bootstrap.occurrences??[]
  const allMaterials=bootstrap.materialEntities??[]
  const allPublications=bootstrap.publications??[]

  if(request.scope==='taxon'){
    const taxonId=request.taxonId
    const species=bootstrap.species.find(item=>item.id===taxonId)
    if(!species) throw new Error(`Unknown taxon id: ${taxonId}`)

    const claims=bootstrap.claims.filter(item=>idOf(item.taxonId)===taxonId)
    const evidence=bootstrap.evidence.filter(item=>idOf(item.taxonId)===taxonId)
    const specimens=allSpecimens.filter(item=>idOf(item.taxonId)===taxonId)
    const occurrences=allOccurrences.filter(item=>idOf(item.taxonId)===taxonId)
    const siteIds=new Set<string>([
      ...evidence.map(item=>idOf(item.siteId)),
      ...specimens.map(item=>idOf(item.siteId)),
      ...occurrences.map(item=>idOf(item.siteId)),
    ])
    const sites=allSites.filter(site=>
      site.relatedTaxonIds.some(id=>idOf(id)===taxonId)||siteIds.has(idOf(site.id)),
    )
    for(const site of sites) siteIds.add(idOf(site.id))

    const relationships=bootstrap.relationships.filter(item=>
      idOf(item.from)===taxonId||idOf(item.to)===taxonId,
    )
    const sourceIds=new Set<string>([
      ...species.sourceIds.map(idOf),
      ...claims.flatMap(item=>item.sourceIds.map(idOf)),
      ...evidence.flatMap(item=>item.sourceIds.map(idOf)),
      ...specimens.flatMap(item=>item.sourceIds.map(idOf)),
      ...occurrences.flatMap(item=>item.sourceIds.map(idOf)),
      ...sites.flatMap(item=>item.sourceIds.map(idOf)),
      ...relationships.flatMap(item=>item.sourceIds.map(idOf)),
    ])
    const sources=allSources.filter(item=>sourceIds.has(idOf(item.id)))
    const publicationIds=new Set(sources.map(item=>item.publicationId===undefined?'':idOf(item.publicationId)))
    const publications=allPublications.filter(item=>publicationIds.has(idOf(item.id)))
    const materialIds=new Set(specimens.map(item=>idOf(item.materialEntityId)))
    const materialEntities=allMaterials.filter(item=>materialIds.has(idOf(item.id)))
    const siteContexts=allSiteContexts.filter(item=>siteIds.has(idOf(item.siteId)))

    return Object.freeze({
      scope:'taxon',taxonId,
      publications:freeze(publications),
      sources:freeze(sources),
      specimens:freeze(specimens),
      occurrences:freeze(occurrences),
      materialEntities:freeze(materialEntities),
      sites:freeze(sites),
      siteContexts:freeze(siteContexts),
    })
  }

  const relationshipScope=request.scope==='relationships'
  const sites=relationshipScope?[]:allSites
  const siteContexts=relationshipScope?[]:allSiteContexts
  const sourceIds=new Set<string>([
    ...(relationshipScope?[]:sites.flatMap(item=>item.sourceIds.map(idOf))),
    ...(relationshipScope?bootstrap.relationships.flatMap(item=>item.sourceIds.map(idOf)):[]),
    ...(relationshipScope?[]:(bootstrap.migrationCorridors??[]).flatMap(item=>[
      ...item.sourceIds.map(idOf),
      ...item.sourceLinks.map(link=>idOf(link.sourceId)),
    ])),
  ])
  const sources=allSources.filter(item=>sourceIds.has(idOf(item.id)))
  const publicationIds=new Set(sources.map(item=>item.publicationId===undefined?'':idOf(item.publicationId)))
  const publications=allPublications.filter(item=>publicationIds.has(idOf(item.id)))

  return Object.freeze({
    scope:request.scope,
    publications:freeze(publications),
    sources:freeze(sources),
    specimens:freeze([]),
    occurrences:freeze([]),
    materialEntities:freeze([]),
    sites:freeze(sites),
    siteContexts:freeze(siteContexts),
  })
}

/** Returns only the small, first-paint read model for the public client. */
export function stripExplorerResearchData(bootstrap:ExplorerBootstrap):ExplorerBootstrap{
  const core={...bootstrap}
  delete core.publications
  delete core.sources
  delete core.specimens
  delete core.occurrences
  delete core.materialEntities
  delete core.sites
  delete core.siteContexts
  return Object.freeze(core)
}
