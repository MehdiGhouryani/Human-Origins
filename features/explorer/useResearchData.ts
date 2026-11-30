'use client'

import {useEffect,useState} from 'react'
import type {ExplorerResearchData,ExplorerResearchRequest} from './research-data'

const cache=new Map<string,ExplorerResearchData>()
const pending=new Map<string,Promise<ExplorerResearchData>>()

function requestKey(request:ExplorerResearchRequest):string{
  return request.scope==='taxon'? `taxon:${request.taxonId}`:request.scope
}
function requestUrl(request:ExplorerResearchRequest):string{
  if(request.scope==='taxon') return `/api/explorer/research?taxon=${encodeURIComponent(request.taxonId)}`
  return `/api/explorer/research?scope=${request.scope}`
}
async function load(request:ExplorerResearchRequest):Promise<ExplorerResearchData>{
  const key=requestKey(request)
  const cached=cache.get(key)
  if(cached) return cached
  const existing=pending.get(key)
  if(existing) return existing
  const promise=(async()=>{
    const response=await fetch(requestUrl(request),{cache:'no-store',headers:{Accept:'application/json'}})
    if(!response.ok) throw new Error(`Research data request failed (${response.status})`)
    const data=await response.json() as ExplorerResearchData
    if(data.scope!==request.scope) throw new Error('Research data scope mismatch')
    if(request.scope==='taxon'&&data.taxonId!==request.taxonId) throw new Error('Research data taxon mismatch')
    cache.set(key,data)
    return data
  })()
  pending.set(key,promise)
  try{return await promise}
  finally{pending.delete(key)}
}

/** Loads evidence, source and specimen records only for the selected taxon or active atlas surface. */
export function useExplorerResearchData(
  request:ExplorerResearchRequest,
  enabled=true,
):ExplorerResearchData|undefined{
  const scope=request.scope
  const taxonId=request.scope==='taxon'?request.taxonId:undefined
  const key=scope==='taxon'? `taxon:${taxonId}`:scope
  const url=scope==='taxon'? `/api/explorer/research?taxon=${encodeURIComponent(taxonId??'')}`:`/api/explorer/research?scope=${scope}`
  const [entry,setEntry]=useState<{key:string;data?:ExplorerResearchData}>({key})
  useEffect(()=>{
    let active=true
    if(!enabled){setEntry({key});return ()=>{active=false}}
    const cached=cache.get(key)
    if(cached){setEntry({key,data:cached});return ()=>{active=false}}
    setEntry({key})
    const query:ExplorerResearchRequest=scope==='taxon'?{scope:'taxon',taxonId:taxonId??''}:{scope}
    void load(query).then(data=>{
      if(active) setEntry({key,data})
    }).catch(()=>{
      if(active) setEntry({key})
    })
    return ()=>{active=false}
  },[key,url,enabled,scope,taxonId])
  return enabled&&entry.key===key?entry.data:undefined
}
