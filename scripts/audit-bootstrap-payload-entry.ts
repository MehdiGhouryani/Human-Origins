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

const fields=Object.entries(bootstrap).map(([name,value])=>({
  name,
  ...(Array.isArray(value)?{items:value.length}:{}),
  ...measure(value),
})).sort((a,b)=>b.rawBytes-a.rawBytes)

const whole=measure(bootstrap)
const phase73=['publications','sources','specimens','occurrences','materialEntities','sites','siteContexts']
const selected=fields.filter(field=>phase73.includes(field.name))
const selectedRaw=selected.reduce((sum,field)=>sum+field.rawBytes,0)
const selectedGzip=selected.reduce((sum,field)=>sum+field.gzipBytes,0)

console.log('── Explorer bootstrap payload (read-only) ──')
console.log(`whole object: ${whole.rawBytes} raw bytes · ${whole.gzipBytes} gzip bytes`)
console.log('top-level fields:')
for(const field of fields){
  const count='items' in field? ` · ${field.items} items`:''
  console.log(`  ${field.name.padEnd(28)} ${String(field.rawBytes).padStart(9)} raw · ${String(field.gzipBytes).padStart(8)} gzip${count}`)
}
console.log(`phase 7.3 candidates (sum of field payloads; shared keys/container overhead excluded): ${selectedRaw} raw · ${selectedGzip} gzip bytes`)
