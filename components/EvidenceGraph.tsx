'use client'
import {ExternalLink,GitBranch,MapPin,Dna,Landmark,Clock3} from 'lucide-react'
import type {EvidenceRecord,CanonicalSiteContextRecord} from '../domain/contracts'
import type {ExplorerSpecies as Species} from '../features/explorer/types'
import type {ExplorerBootstrap,ClientSourceRecord} from '../features/explorer/bootstrap'
import type {ExplorerResearchData} from '../features/explorer/research-data'
import {getExplorerEvidenceForTaxon,getExplorerSourceById,getExplorerSiteContextsForSite} from '../features/explorer/selectors'
import {datingClassLabel} from '../domain/labels'

const icon={fossil:Landmark,archaeology:MapPin,genetics:Dna,dating:Clock3}

type CompactProps={
  speciesName:string
  records:readonly EvidenceRecord[]
  sources:readonly ClientSourceRecord[]
  siteContexts:readonly CanonicalSiteContextRecord[]
  onRevealSite?:(siteId:string)=>void
}
type ExplorerProps={
  bootstrap:ExplorerBootstrap
  species:Species
  onRevealSite?:(siteId:string)=>void
  researchData?:ExplorerResearchData
}
type Props=CompactProps|ExplorerProps

export default function EvidenceGraph(props:Props){
 const compact='records' in props
 const speciesName=compact?props.speciesName:props.species.name
 const records=compact?props.records:getExplorerEvidenceForTaxon(props.bootstrap,props.species.id)
 const onRevealSite=props.onRevealSite
 const sourcesById=compact?new Map(props.sources.map(source=>[String(source.id),source])):undefined
 const contextsBySiteId=compact?new Map(props.siteContexts.map(context=>[String(context.siteId),context])):undefined
 const sourceFor=(id:string)=>compact
   ?sourcesById?.get(id)
   :getExplorerSourceById(props.bootstrap,id,props.researchData)
 const datingClassFor=(siteId:string)=>compact
   ?contextsBySiteId?.get(siteId)?.timeInterval?.datingClass
   :getExplorerSiteContextsForSite(props.bootstrap,siteId,props.researchData)[0]?.timeInterval?.datingClass

 return <section className="evidence-graph" aria-label={"Evidence graph for "+speciesName}>
  <div className="graph-head"><div><span>TRACEABLE EVIDENCE</span><h3>Evidence graph</h3></div><b>{records.length} linked record{records.length===1?'':'s'}</b></div>
  <div className="graph-core"><div className="graph-species"><GitBranch size={15}/><strong>{speciesName}</strong><small>taxon</small></div><div className="graph-lines"/>
   <div className="graph-records">{records.map(r=>{const I=icon[r.kind];const source=sourceFor(String(r.sourceIds[0]));const datingClass=datingClassFor(String(r.siteId));const footer=<em>{(r.status==='documented'?'Documented record':'Interpretive synthesis')+' · '+r.sourceIds.length+' source'+(r.sourceIds.length===1?'':'s')+(datingClass?' · '+datingClassLabel[datingClass]:'')}</em>;return <div key={r.id} className="graph-record">{onRevealSite?<button type="button" onClick={()=>onRevealSite(String(r.siteId))} className="graph-record-main"><div className="record-icon"><I size={13}/></div><div><small>{r.kind} · {r.ageLabel}</small><strong>{r.title}</strong><p>{r.claim}</p>{footer}</div></button>:<div className="graph-record-main"><div className="record-icon"><I size={13}/></div><div><small>{r.kind} · {r.ageLabel}</small><strong>{r.title}</strong><p>{r.claim}</p>{footer}</div></div>}{source?<a href={source.url} target="_blank" rel="noreferrer" aria-label={"Open source for "+r.title}><ExternalLink size={13}/></a>:<span className="graph-source-missing" aria-label="Source record unavailable"><ExternalLink size={13}/></span>}</div>})}</div>
  </div>
  <p className="graph-note">The graph distinguishes a documented observation from an interpretive synthesis. The external-link action opens the first linked source; the Sources section lists the full source set.</p>
 </section>
}
