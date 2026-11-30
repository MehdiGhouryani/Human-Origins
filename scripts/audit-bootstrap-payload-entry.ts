import {mkdirSync,writeFileSync} from 'node:fs'
import {dirname,resolve} from 'node:path'
import {gzipSync} from 'node:zlib'
import {buildExplorerBootstrap} from '../features/explorer/bootstrap'
import {buildExplorerResearchData} from '../features/explorer/research-data'

const fullBootstrap=buildExplorerBootstrap()
const initialBootstrap=buildExplorerBootstrap(undefined,{},undefined,{includeResearchData:false})
const defaultTaxonId=String(fullBootstrap.featured.defaultTaxonId)
const taxonResearch=buildExplorerResearchData(fullBootstrap,{scope:'taxon',taxonId:defaultTaxonId})
const atlasResearch=buildExplorerResearchData(fullBootstrap,{scope:'atlas'})
const relationshipResearch=buildExplorerResearchData(fullBootstrap,{scope:'relationships'})

const serialize=(value:unknown):string=>{
  const json=JSON.stringify(value)
  if(json===undefined) throw new Error('A bootstrap field cannot be serialized as JSON.')
  return json
}
const measure=(value:unknown)=>{
  const json=serialize(value)
  return {rawBytes:Buffer.byteLength(json),gzipBytes:gzipSync(json).byteLength}
}

// Keep the before/after reference collections together: gzip sizes are not additive per field.
const phase73=['publications','sources','specimens','occurrences','materialEntities','sites','siteContexts'] as const
const candidatePayload=Object.fromEntries(phase73.map(name=>{
  const value=fullBootstrap[name]
  if(!Array.isArray(value)) throw new Error(`Phase 7.3 candidate "${name}" is no longer present in the full read model.`)
  return [name,value]
}))
const candidate=measure(candidatePayload)

const fields=Object.entries(initialBootstrap).map(([name,value])=>({
  name,
  ...(Array.isArray(value)?{items:value.length}:{}),
  ...measure(value),
})).sort((a,b)=>b.rawBytes-a.rawBytes)

const whole=measure(initialBootstrap)
const deferredScopes={
  taxon:{taxonId:defaultTaxonId,...measure(taxonResearch),items:{
    publications:taxonResearch.publications.length,sources:taxonResearch.sources.length,
    specimens:taxonResearch.specimens.length,occurrences:taxonResearch.occurrences.length,
    materialEntities:taxonResearch.materialEntities.length,sites:taxonResearch.sites.length,
    siteContexts:taxonResearch.siteContexts.length,
  }},
  atlas:{...measure(atlasResearch),items:{
    publications:atlasResearch.publications.length,sources:atlasResearch.sources.length,
    sites:atlasResearch.sites.length,siteContexts:atlasResearch.siteContexts.length,
  }},
  relationships:{...measure(relationshipResearch),items:{
    publications:relationshipResearch.publications.length,sources:relationshipResearch.sources.length,
  }},
}
const report={
  schema:'bootstrap-payload/2',
  measuredAt:new Date().toISOString(),
  commit:process.env.GITHUB_SHA??'local',
  runtime:{node:process.version,platform:process.platform,arch:process.arch},
  source:'Built-in content catalog; published CMS media/copy are not included.',
  measurement:'JSON serialization only; the initial value is buildExplorerBootstrap(includeResearchData:false), deferred scopes are buildExplorerResearchData projections, and none is a React Flight wire measurement.',
  whole,
  initialClientBootstrap:{...whole,omittedResearchArrays:phase73},
  deferredScopes,
  phase73Candidates:{names:phase73,...candidate},
  fields,
}

console.log('── Explorer initial client bootstrap JSON payload (not React Flight wire size) ──')
console.log(`initial core bootstrap: ${whole.rawBytes} raw bytes · ${whole.gzipBytes} gzip bytes`)
console.log('initial top-level fields:')
for(const field of fields){
  const count='items' in field? ` · ${field.items} items`:''
  console.log(`  ${field.name.padEnd(28)} ${String(field.rawBytes).padStart(9)} raw · ${String(field.gzipBytes).padStart(8)} gzip${count}`)
}
console.log(`phase 7.3 candidate records before deferral: ${candidate.rawBytes} raw · ${candidate.gzipBytes} gzip bytes`)
console.log('deferred scope JSON payloads:')
for(const [name,scope] of Object.entries(deferredScopes)){
  console.log(`  ${name.padEnd(16)} ${scope.rawBytes} raw · ${scope.gzipBytes} gzip bytes`)
}

const output=process.env.BOOTSTRAP_PAYLOAD_OUT
if(output){
  const target=resolve(output)
  mkdirSync(dirname(target),{recursive:true})
  writeFileSync(target,JSON.stringify(report,null,2)+'\n')
  console.log(`written ${target}`)
}
