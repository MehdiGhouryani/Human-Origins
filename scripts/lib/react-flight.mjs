import {gzipSync} from 'node:zlib'

const MARKER='self.__next_f.push('

function findArrayEnd(source,start){
  let depth=0
  let inString=false
  let escaped=false
  for(let index=start;index<source.length;index++){
    const character=source[index]
    if(inString){
      if(escaped){escaped=false;continue}
      if(character==='\\'){escaped=true;continue}
      if(character==='"') inString=false
      continue
    }
    if(character==='"'){inString=true;continue}
    if(character==='[') depth++
    else if(character===']'){
      depth--
      if(depth===0) return index
    }
  }
  return -1
}

/**
 * Extract the initial React Flight model chunks embedded by Next App Router.
 * Next pushes type-1 chunks as JSON arrays: self.__next_f.push([1, "…"]).
 */
export function extractInitialFlight(html){
  const chunks=[]
  let calls=0
  let cursor=0
  while(true){
    const markerIndex=html.indexOf(MARKER,cursor)
    if(markerIndex===-1) break
    let start=markerIndex+MARKER.length
    while(/\\s/.test(html[start]??'')) start++
    if(html[start]!=='[') throw new Error('Malformed Next Flight push: expected an array argument.')
    const end=findArrayEnd(html,start)
    if(end===-1) throw new Error('Malformed Next Flight push: unterminated array argument.')
    let entry
    try{entry=JSON.parse(html.slice(start,end+1))}
    catch(error){throw new Error('Malformed Next Flight push: array argument is not valid JSON.',{cause:error})}
    calls++
    if(Array.isArray(entry)&&entry[0]===1&&typeof entry[1]==='string') chunks.push(entry[1])
    cursor=end+1
  }
  const payload=chunks.join('')
  const bytes=Buffer.from(payload,'utf8')
  return {
    calls,
    chunkCount:chunks.length,
    rawBytes:bytes.byteLength,
    standaloneGzipBytes:gzipSync(bytes).byteLength,
    payload,
  }
}
