import 'server-only'
import type {ExplorerResearchRequest} from './research-data'
import {contentCatalog as baseCatalog,researchIndexes as baseResearchIndexes} from '../../content/catalog'
import {catalogRuntimeMetadata,createCatalogFingerprint} from '../../infrastructure/validation/fingerprint'
import {buildResearchIndexes} from '../../domain/research-indexes'
import {buildResearchGraph} from '../../domain/research-graph'
import {buildAdjacencyIndex,provenanceChainForClaim} from '../../domain/graph-traversal'
import type {ContentCatalog,EvidenceRecord,MediaAsset,ProvenanceClaim,RelationshipRecord,SourceRecord,TaxonRecord,EvidenceSite,PublicationRecord,InstitutionRecord,CollectionRecord,MaterialEntityRecord,TaxonNameRecord,CanonicalSiteContextRecord,InterpretationSetRecord,InterpretationPositionRecord,RelationshipHypothesisSetRecord,RelationshipHypothesisPositionRecord,MigrationCorridorRecord} from '../../domain/contracts'
import type {ResearchIndexes} from '../../domain/research-indexes'
import type {ExplorerMedia,ExplorerSpecies,ExplorerSpecimen,ExplorerOccurrence} from './types'
import {asClaimId,asEvidenceId,asMediaAssetId,asSiteId,asSourceId,asSpecimenId,asTaxonId,asOccurrenceId,asMaterialEntityId,asInterpretationSetId,asMigrationCorridorId} from '../../domain/ids'
import {deepFreeze} from '../../domain/immutability'
import {resolveTreeIconId} from '../../domain/media-slots'
import {featured} from '../../content/featured'
import {projectGraph,type GraphConfig,type GraphIssue,type GraphTaxonState} from '../../domain/graph-visibility'

export type ExplorerBootstrapIndexes={
  speciesById:Readonly<Record<string,number>>
  mediaById:Readonly<Record<string,number>>
  sourcesById:Readonly<Record<string,number>>
  publicationsById:Readonly<Record<string,number>>
  institutionsById:Readonly<Record<string,number>>
  collectionsById:Readonly<Record<string,number>>
  materialEntitiesById:Readonly<Record<string,number>>
  taxonNamesById:Readonly<Record<string,number>>
  siteContextsById:Readonly<Record<string,number>>
  occurrencesById:Readonly<Record<string,number>>
  sitesById:Readonly<Record<string,number>>
  evidenceById:Readonly<Record<string,number>>
  claimsById:Readonly<Record<string,number>>
  specimensById:Readonly<Record<string,number>>
  migrationCorridorsById:Readonly<Record<string,number>>
  claimsByTaxonId:Readonly<Record<string,readonly number[]>>
  evidenceByTaxonId:Readonly<Record<string,readonly number[]>>
  specimensByTaxonId:Readonly<Record<string,readonly number[]>>
  occurrencesByTaxonId:Readonly<Record<string,readonly number[]>>
  mediaByTaxonId:Readonly<Record<string,readonly number[]>>
  interpretationSetsByClaimId:Readonly<Record<string,readonly number[]>>
  interpretationPositionsBySetId:Readonly<Record<string,readonly number[]>>
}

export type ClaimProvenanceSummary={
  evidenceIds:readonly string[]
  specimenIds:readonly string[]
  siteIds:readonly string[]
  sourceIds:readonly string[]
  reachedSource:boolean
}

/** The public evolutionary graph: which taxa and relationships are drawn (see domain/graph-visibility.ts). */
export type ExplorerGraph={
  taxonIds:readonly string[]
  relationships:readonly RelationshipRecord[]
  contractedVia:Readonly<Record<string,readonly string[]>>
  off:readonly string[]
  dependents:Readonly<Record<string,readonly string[]>>
  states:Readonly<Record<string,GraphTaxonState|'dependent'>>
  issues:readonly GraphIssue[]
  /** Where the configuration came from: the built-in main path or a published CMS configuration. */
  source:'built-in'|'cms'
}

/** The editorial default: the 11-taxon main path, nothing switched off. */
export const DEFAULT_GRAPH_CONFIG:GraphConfig={shown:featured.mainPathTaxonIds.map(String),off:[],defaultTaxonId:String(featured.defaultTaxonId)}

/** Record shapes the browser receives (phase 7.3). Fields that no browser component reads are left out, and the
    types make a component that starts reading one fail the type check rather than render undefined. */
export type ClientPublicationRecord=Omit<PublicationRecord,'identifiers'|'contributors'|'note'|'verifiedOn'|'verification'>
export type ClientSourceRecord=Omit<SourceRecord,'identifiers'>

const withoutKeys=<T extends object,K extends keyof T>(item:T,keys:readonly K[]):Omit<T,K>=>{
  const copy:Record<string,unknown>={...(item as unknown as Record<string,unknown>)}
  for(const key of keys) delete copy[String(key)]
  return copy as unknown as Omit<T,K>
}

export type ExplorerBootstrap={
  release:string
  graph:ExplorerGraph
  /** Editorial defaults (validated against the catalogue by tests); components never name taxon ids. */
  featured:{defaultTaxonId:string;compareTaxonIds:readonly string[]}
  /** Compact capability index only; full site records are deferred to the atlas request. */
  taxaWithMappedSites:readonly string[]
  schemaVersion:string
  fingerprint:string
  species:readonly ExplorerSpecies[]
  relationships:readonly RelationshipRecord[]
  taxonNames:readonly TaxonNameRecord[]
  /** Present in server read models; omitted from public client bootstrap by phase 7.3. */
  siteContexts?:readonly CanonicalSiteContextRecord[]
  media:readonly ExplorerMedia[]
  /** Present in server read models; loaded on demand for the public client. */
  sites?:readonly EvidenceSite[]
  evidence:readonly EvidenceRecord[]
  claims:readonly ProvenanceClaim[]
  /** Present in server read models; loaded on demand for the public client. */
  specimens?:readonly ExplorerSpecimen[]
  /** Present in server read models; loaded on demand for the public client. */
  occurrences?:readonly ExplorerOccurrence[]
  migrationCorridors:readonly MigrationCorridorRecord[]
  /** Present in server read models; loaded on demand for the public client. */
  sources?:readonly ClientSourceRecord[]
  /** Present in server read models; loaded on demand for the public client. */
  publications?:readonly ClientPublicationRecord[]
  institutions:readonly InstitutionRecord[]
  collections:readonly CollectionRecord[]
  /** Present in server read models; loaded on demand for the public client. */
  materialEntities?:readonly MaterialEntityRecord[]
  interpretationSets:readonly InterpretationSetRecord[]
  interpretationPositions:readonly InterpretationPositionRecord[]
  relationshipHypothesisSets:readonly RelationshipHypothesisSetRecord[]
  relationshipHypothesisPositions:readonly RelationshipHypothesisPositionRecord[]
  researchIndexes:ResearchIndexes
  copy:Readonly<Record<string,string>>
  indexes:ExplorerBootstrapIndexes
  provenanceChains:Readonly<Record<string,ClaimProvenanceSummary>>
}

function toExplorerMedia(media:MediaAsset):ExplorerMedia{
  const subject=media.subject.type==='taxon'
    ? {type:'taxon' as const,id:asTaxonId(String(media.subject.id))}
    : media.subject.type==='specimen'
      ? {type:'specimen' as const,id:asSpecimenId(String(media.subject.id))}
      : media.subject.type==='site'
        ? {type:'site' as const,id:asSiteId(String(media.subject.id))}
        : {type:'material' as const,id:asMaterialEntityId(String(media.subject.id))}
  return {
    id:asMediaAssetId(String(media.id)),
    subject,
    roles:media.roles,
    kind:media.kind,
    src:media.src,
    sourceUrl:media.sourceUrl,
    credit:media.credit,
    license:media.license,
    note:media.note,
    alt:media.alt,
    publicationStatus:media.publicationStatus,
    rightsStatus:media.rightsStatus,
    variants:media.variants,
    ...(media.placeholder?{placeholder:true as const}:{}),
    ...(media.slotId?{slotId:media.slotId}:{}),
    ...(media.evidenceClass?{evidenceClass:media.evidenceClass}:{}),
    ...(media.specimenRef?{specimenRef:media.specimenRef}:{}),
    ...(media.assumptions?{assumptions:media.assumptions}:{}),
    ...(media.generator?{generator:media.generator}:{}),
    ...(media.review?{review:media.review}:{}),
  }
}

function toExplorerSpecies(taxon:TaxonRecord,mediaLookup:ReadonlyMap<string,ExplorerMedia>,sourceIds:ReadonlySet<string>):ExplorerSpecies{
  const allMedia=taxon.mediaIds.map(id=>mediaLookup.get(String(id))).filter((item):item is ExplorerMedia=>item!==undefined)
  const defaultMedia=mediaLookup.get(String(taxon.defaultMediaId))
  if(!defaultMedia) throw new Error(`Missing default media for taxon ${String(taxon.id)}`)
  return {
    id:String(taxon.id),
    name:taxon.name,
    short:taxon.short,
    group:taxon.group,
    date:taxon.date,
    start:taxon.start,
    end:taxon.end,
    status:taxon.status,
    description:taxon.description,
    media:allMedia,
    defaultMediaId:String(taxon.defaultMediaId),
    treeIconId:resolveTreeIconId({defaultMediaId:String(taxon.defaultMediaId),treeIconMediaId:taxon.treeIconMediaId?String(taxon.treeIconMediaId):undefined,mediaIds:taxon.mediaIds.map(String)},new Map(allMedia.map(item=>[String(item.id),{id:String(item.id),roles:item.roles}]))),
    facts:taxon.facts.map(([label,value])=>[label,value]),
    evidence:[...taxon.evidence],
    sourceIds:taxon.sourceIds.map(String).filter(id=>sourceIds.has(id)),
    taxonomy:{rank:taxon.taxonomy.rank,scientificName:taxon.taxonomy.scientificName,taxonomicStatus:taxon.taxonomy.taxonomicStatus},
    inferred:taxon.inferred,
  }
}

// Only species change order. All other projections preserve catalogue positions.
function buildIndexes(species:readonly ExplorerSpecies[],catalog:ContentCatalog):ExplorerBootstrapIndexes{
  const {media,sources,publications,institutions,collections,materialEntities,taxonNames,siteContexts,
    occurrences,siteViews:sites,claims,evidence,specimens,interpretationSets,interpretationPositions,migrationCorridors}=catalog
  const speciesById:Record<string,number>={}
  const mediaById:Record<string,number>={}
  const sourcesById:Record<string,number>={}
  const publicationsById:Record<string,number>={}
  const institutionsById:Record<string,number>={}
  const collectionsById:Record<string,number>={}
  const materialEntitiesById:Record<string,number>={}
  const taxonNamesById:Record<string,number>={}
  const siteContextsById:Record<string,number>={}
  const occurrencesById:Record<string,number>={}
  const sitesById:Record<string,number>={}
  const evidenceById:Record<string,number>={}
  const claimsById:Record<string,number>={}
  const specimensById:Record<string,number>={}
  const migrationCorridorsById:Record<string,number>={}
  const claimsByTaxonId:Record<string,number[]>={}
  const evidenceByTaxonId:Record<string,number[]>={}
  const specimensByTaxonId:Record<string,number[]>={}
  const occurrencesByTaxonId:Record<string,number[]>={}
  const mediaByTaxonId:Record<string,number[]>={}
  const interpretationSetsByClaimId:Record<string,number[]>={}
  const interpretationPositionsBySetId:Record<string,number[]>={}

  species.forEach((item,index)=>{speciesById[item.id]=index})
  media.forEach((item,index)=>{mediaById[String(item.id)]=index; const key=item.subject.type==='taxon'?String(item.subject.id):undefined;if(key)(mediaByTaxonId[key]??=[]).push(index)})
  sources.forEach((item,index)=>{sourcesById[String(item.id)]=index})
  publications.forEach((item,index)=>{publicationsById[String(item.id)]=index})
  institutions.forEach((item,index)=>{institutionsById[String(item.id)]=index})
  collections.forEach((item,index)=>{collectionsById[String(item.id)]=index})
  materialEntities.forEach((item,index)=>{materialEntitiesById[String(item.id)]=index})
  taxonNames.forEach((item,index)=>{taxonNamesById[String(item.id)]=index})
  siteContexts.forEach((item,index)=>{siteContextsById[String(item.id)]=index})
  occurrences.forEach((item,index)=>{occurrencesById[String(item.id)]=index; const key=item.taxonId;(occurrencesByTaxonId[key]??=[]).push(index)})
  sites.forEach((item,index)=>{sitesById[String(item.id)]=index})
  evidence.forEach((item,index)=>{evidenceById[String(item.id)]=index; const key=String(item.taxonId);(evidenceByTaxonId[key]??=[]).push(index)})
  claims.forEach((item,index)=>{claimsById[String(item.id)]=index; const key=String(item.taxonId);(claimsByTaxonId[key]??=[]).push(index)})
  specimens.forEach((item,index)=>{specimensById[String(item.id)]=index; const key=item.taxonId;(specimensByTaxonId[key]??=[]).push(index)})
  migrationCorridors.forEach((item,index)=>{migrationCorridorsById[String(item.id)]=index})
  interpretationSets.forEach((item,index)=>{const key=String(item.claimId);(interpretationSetsByClaimId[key]??=[]).push(index)})
  interpretationPositions.forEach((item,index)=>{const key=String(item.setId);(interpretationPositionsBySetId[key]??=[]).push(index)})

  const freezeIndex=(value:Record<string,number>)=>Object.freeze(value)
  const freezeMulti=(value:Record<string,number[]>)=>Object.freeze(Object.fromEntries(Object.entries(value).map(([key,indices])=>[key,Object.freeze([...indices])])) )

  return Object.freeze({
    speciesById:freezeIndex(speciesById),
    mediaById:freezeIndex(mediaById),
    sourcesById:freezeIndex(sourcesById),
    publicationsById:freezeIndex(publicationsById),
    institutionsById:freezeIndex(institutionsById),
    collectionsById:freezeIndex(collectionsById),
    materialEntitiesById:freezeIndex(materialEntitiesById),
    taxonNamesById:freezeIndex(taxonNamesById),
    siteContextsById:freezeIndex(siteContextsById),
    occurrencesById:freezeIndex(occurrencesById),
    sitesById:freezeIndex(sitesById),
    evidenceById:freezeIndex(evidenceById),
    claimsById:freezeIndex(claimsById),
    specimensById:freezeIndex(specimensById),
    migrationCorridorsById:freezeIndex(migrationCorridorsById),
    claimsByTaxonId:freezeMulti(claimsByTaxonId),
    evidenceByTaxonId:freezeMulti(evidenceByTaxonId),
    specimensByTaxonId:freezeMulti(specimensByTaxonId),
    occurrencesByTaxonId:freezeMulti(occurrencesByTaxonId),
    mediaByTaxonId:freezeMulti(mediaByTaxonId),
    interpretationSetsByClaimId:freezeMulti(interpretationSetsByClaimId),
    interpretationPositionsBySetId:freezeMulti(interpretationPositionsBySetId),
  })
}

function projectSpecimens(contentCatalog:ContentCatalog,records:ContentCatalog['specimens']):ExplorerSpecimen[]{
  return records.map(record=>{
    const source=contentCatalog.sources.find(item=>record.sourceIds.some(sourceId=>String(sourceId)===String(item.id)))
    const site=contentCatalog.sites.find(item=>String(item.id)===String(record.siteId))
    const material=contentCatalog.materialEntities.find(item=>String(item.id)===String(record.materialEntityId))
    return {
      ...record,
      id:String(asSpecimenId(String(record.id))),
      taxonId:String(asTaxonId(String(record.taxonId))),
      siteId:String(asSiteId(String(record.siteId))),
      sourceIds:record.sourceIds.map(id=>String(asSourceId(String(id)))),
      sourceUrl:source?.url ?? '',
      siteLabel:site?.name ?? 'Site context not registered',
      country:site?.country ?? '',
      viewerUrl:material?.viewerUrl,
      viewerLabel:material?.viewerLabel,
      originalInstitution:material?.originalInstitution,
      recordId:material?.recordId,
      metadataUsage:material?.metadataUsage,
      objectIdentifier:material?.objectIdentifier,
    }
  })
}

const oldestFirst=(a:Pick<ExplorerSpecies,'id'|'start'|'end'>,b:Pick<ExplorerSpecies,'id'|'start'|'end'>)=>
  b.start-a.start||a.end-b.end||a.id.localeCompare(b.id)

export type SearchCatalog=Pick<ExplorerBootstrap,'sites'|'specimens'|'evidence'|'claims'|'institutions'|'sources'|'publications'> & {
  species:readonly Pick<ExplorerSpecies,'id'|'name'|'short'|'group'|'description'|'date'>[]
  indexes:Pick<ExplorerBootstrapIndexes,'publicationsById'>
}

export function projectSearchCatalog(catalog:ContentCatalog):SearchCatalog{
  const {taxa,siteViews:sites,evidence,claims,institutions,sources,publications}=catalog
  const publicationsById=Object.fromEntries(publications.map((item,index)=>[item.id,index]))
  return {
    species:[...taxa].sort(oldestFirst),
    specimens:projectSpecimens(catalog,catalog.specimens),
    sites,evidence,claims,institutions,sources,publications,
    indexes:{publicationsById},
  }
}

function projectResearchRecords(contentCatalog:ContentCatalog,request?:ExplorerResearchRequest){
  // Client projection (phase 7.3): fields no browser component reads are not sent (see the Client* types above).
  const sources:readonly ClientSourceRecord[]=contentCatalog.sources.map(item=>withoutKeys(item,['identifiers']))
  const publications:readonly ClientPublicationRecord[]=contentCatalog.publications.map(item=>withoutKeys(item,['identifiers','contributors','note','verifiedOn','verification']))
  if(request?.scope==='relationships') return {sources,publications}
  const sites=contentCatalog.siteViews.map(item=>({...item,id:asSiteId(String(item.id)),sourceIds:item.sourceIds.map(id=>asSourceId(String(id))),relatedTaxonIds:item.relatedTaxonIds.map(id=>asTaxonId(String(id)))}))
  const siteContexts=contentCatalog.siteContexts
  if(request?.scope==='atlas') return {sources,publications,sites,siteContexts}

  const selected=<T extends {taxonId:string}>(items:readonly T[])=>request?.scope==='taxon'
    ?items.filter(item=>String(item.taxonId)===request.taxonId)
    :items
  const specimens=projectSpecimens(contentCatalog,selected(contentCatalog.specimens))
  const occurrences:ExplorerOccurrence[]=selected(contentCatalog.occurrences).map(record=>({
    ...record,
    id:String(asOccurrenceId(String(record.id))),
    taxonId:String(asTaxonId(String(record.taxonId))),
    siteId:String(asSiteId(String(record.siteId))),
    specimenId:record.specimenId?String(asSpecimenId(String(record.specimenId))):undefined,
    sourceIds:record.sourceIds.map(id=>String(asSourceId(String(id)))),
  }))
  return {sites,specimens,occurrences,sources,publications,materialEntities:contentCatalog.materialEntities,siteContexts}
}

export function projectResearchInputs(catalog:ContentCatalog,request:ExplorerResearchRequest){
  const {taxa,claims,evidence,relationships,migrationCorridors}=catalog
  return {species:taxa,claims,evidence,relationships,migrationCorridors,...projectResearchRecords(catalog,request)}
}

export type ExplorerBootstrapOptions={includeResearchData?:boolean}

export function buildExplorerBootstrap(contentCatalog:ContentCatalog=baseCatalog,copy:Readonly<Record<string,string>>={},graphConfig?:GraphConfig,options:ExplorerBootstrapOptions={}):ExplorerBootstrap{
  const isBase=contentCatalog===baseCatalog
  // React Flight can reuse one media record across the catalogue and species.
  const media=contentCatalog.media.map(toExplorerMedia)
  const mediaLookup=new Map(media.map(item=>[String(item.id),item]))
  const sourceIds=new Set(contentCatalog.sources.map(item=>String(item.id)))
  const {institutions,collections}=contentCatalog
  const species=contentCatalog.taxa.map(taxon=>toExplorerSpecies(taxon,mediaLookup,sourceIds)).sort(oldestFirst)
  const migrationCorridors:MigrationCorridorRecord[]=contentCatalog.migrationCorridors.map(record=>({
    ...record,
    id:asMigrationCorridorId(String(record.id)),
    taxonId:asTaxonId(String(record.taxonId)),
    claimIds:record.claimIds.map(id=>asClaimId(String(id))),
    evidenceIds:record.evidenceIds.map(id=>asEvidenceId(String(id))),
    sourceIds:record.sourceIds.map(id=>asSourceId(String(id))),
    sourceLinks:record.sourceLinks.map(link=>({...link,sourceId:asSourceId(String(link.sourceId))})),
  }))
  const relationships=contentCatalog.relationships.map(item=>({...item,from:asTaxonId(String(item.from)),to:asTaxonId(String(item.to)),sourceIds:item.sourceIds.map(id=>asSourceId(String(id)))}))
  const evidence=contentCatalog.evidence.map(item=>({...item,id:asEvidenceId(String(item.id)),taxonId:asTaxonId(String(item.taxonId)),siteId:asSiteId(String(item.siteId)),sourceIds:item.sourceIds.map(id=>asSourceId(String(id)))}))
  const claims=contentCatalog.claims.map(item=>({...item,id:asClaimId(String(item.id)),taxonId:asTaxonId(String(item.taxonId)),evidenceIds:item.evidenceIds.map(id=>asEvidenceId(String(id))),sourceIds:item.sourceIds.map(id=>asSourceId(String(id))),interpretationSetIds:item.interpretationSetIds.map(id=>asInterpretationSetId(String(id)))}))
  const interpretationSets=contentCatalog.interpretationSets
  const interpretationPositions=contentCatalog.interpretationPositions
  const relationshipHypothesisSets=contentCatalog.relationshipHypothesisSets
  const relationshipHypothesisPositions=contentCatalog.relationshipHypothesisPositions
  const fingerprint=isBase?catalogRuntimeMetadata.fingerprint:createCatalogFingerprint(contentCatalog)
  const researchGraph=buildResearchGraph(contentCatalog,fingerprint)
  const researchGraphIndex=buildAdjacencyIndex(researchGraph)
  const provenanceChains:Record<string,ClaimProvenanceSummary>=Object.fromEntries(contentCatalog.claims.map(claim=>{
    const chain=provenanceChainForClaim(researchGraph,researchGraphIndex,String(claim.id))
    return [String(claim.id),{
      evidenceIds:chain.evidence.map(node=>node.entityId),
      specimenIds:chain.specimens.map(node=>node.entityId),
      siteIds:chain.sites.map(node=>node.entityId),
      sourceIds:chain.sources.map(node=>node.entityId),
      reachedSource:chain.reachedSource,
    }]
  }))
  const projection=projectGraph(
    contentCatalog.taxa.map(taxon=>({id:String(taxon.id),name:taxon.name,short:taxon.short,start:taxon.start,end:taxon.end,inferred:taxon.inferred})),
    relationships,
    graphConfig??DEFAULT_GRAPH_CONFIG,
  )
  const graph:ExplorerGraph={
    taxonIds:projection.taxonIds,
    relationships:projection.relationships.map(item=>({...item,from:asTaxonId(String(item.from)),to:asTaxonId(String(item.to)),sourceIds:item.sourceIds.map(id=>asSourceId(String(id)))})),
    contractedVia:projection.contractedVia,
    off:projection.off,
    dependents:projection.dependents,
    states:projection.states,
    issues:projection.issues,
    source:graphConfig?'cms':'built-in',
  }
  const normalized:ExplorerBootstrap={
    release:catalogRuntimeMetadata.release,
    graph,
    featured:{defaultTaxonId:projection.defaultTaxonId||String(featured.defaultTaxonId),compareTaxonIds:featured.compareTaxonIds.map(String)},
    taxaWithMappedSites:Object.freeze([...new Set(contentCatalog.siteViews.flatMap(site=>site.relatedTaxonIds.map(String)))]),
    schemaVersion:catalogRuntimeMetadata.schemaVersion,
    fingerprint,
    species,
    relationships,
    media,
    evidence,
    claims,
    migrationCorridors,
    institutions,
    collections,
    ...(options.includeResearchData===false?{}:projectResearchRecords(contentCatalog)),
    interpretationSets,
    interpretationPositions,
    relationshipHypothesisSets,
    relationshipHypothesisPositions,
    taxonNames:contentCatalog.taxonNames,
    researchIndexes:isBase?baseResearchIndexes:buildResearchIndexes(contentCatalog),
    copy,
    indexes:buildIndexes(species,contentCatalog),
    provenanceChains,
  }
  return deepFreeze(normalized)
}
