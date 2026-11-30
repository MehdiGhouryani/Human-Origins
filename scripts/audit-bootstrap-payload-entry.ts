import {mkdirSync,writeFileSync} from 'node:fs'
import {dirname,resolve} from 'node:path'
import {gzipSync} from 'node:zlib'
import {buildExplorerBootstrap} from '../features/explorer/bootstrap'

const bootstrap=buildExplorerBootstrap()
const serialize=(value:unknown):string=>{
  const json=JSON.stringify(value)
  if(json===undefined) throw new Error('A bootstrap field cannot be serialized as JSON.')
  return json
}
const measure=(value:unknown)=>{
  const json=serialize(value)
  return {rawBytes:Buffer.byteLength(json),gzipBytes:gzipSync(json).byteLength}
}

// These are the exact collections named by phase 7.3. Keep graph inputs out of this set.
const phase73=['publications','sources','specimens','occurrences','materialEntities','sites','siteContexts'] as const
const candidatePayload=Object.fromEntries(phase73.map(name=>{
  const value=bootstrap[name]
  if(!Array.isArray(value)) throw new Error(`Phase 7.3 candidate "${name}" is no longer an array.`)
  return [name,value]
}))
const candidate=measure(candidatePayload)

const fields=Object.entries(bootstrap).map(([name,value])=>({
  name,
  ...(Array.isArray(value)?{items:value.length}:{}),
  ...measure(value),
})).sort((a,b)=>b.rawBytes-a.rawBytes)

const whole=measure(bootstrap)
const report={
  schema:'bootstrap-payload/1',
  measuredAt:new Date().toISOString(),
  commit:process.env.GITHUB_SHA??'local',
  runtime:{node:process.version,platform:process.platform,arch:process.arch},
  source:'Built-in content catalog; published CMS media/copy are not included.',
  measurement:'JSON serialization of buildExplorerBootstrap; not the React Flight wire payload.',
  whole,
  phase73Candidates:{names:phase73,...candidate},
  fields,
}

console.log('── Explorer bootstrap JSON payload (read-only; not React Flight wire size) ──')
console.log(`whole object: ${whole.rawBytes} raw bytes · ${whole.gzipBytes} gzip bytes`)
console.log('top-level fields (each field measured as a separate JSON value; gzip values are not additive):')
for(const field of fields){
  const count='items' in field? ` · ${field.items} items`:''
  console.log(`  ${field.name.padEnd(28)} ${String(field.rawBytes).padStart(9)} raw · ${String(field.gzipBytes).padStart(8)} gzip${count}`)
}
console.log(`phase 7.3 candidates together (one JSON object including keys/container): ${candidate.rawBytes} raw · ${candidate.gzipBytes} gzip bytes`)

const output=process.env.BOOTSTRAP_PAYLOAD_OUT
if(output){
  const target=resolve(output)
  mkdirSync(dirname(target),{recursive:true})
  writeFileSync(target,JSON.stringify(report,null,2)+'\n')
  console.log(`written ${target}`)
}
