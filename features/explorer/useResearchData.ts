'use client'

import {useEffect,useSyncExternalStore} from 'react'
import type {ExplorerResearchData,ExplorerResearchRequest} from './research-data'

// A failed request is distinct from an empty result. Both evidence views share retries.
const cache=new Map<string,ExplorerResearchData|null>()
const pending=new Set<string>()
const listeners=new Set<()=>void>()
function subscribe(listener:()=>void){
  listeners.add(listener)
  return ()=>{listeners.delete(listener)}
}
function notify(){for(const listener of listeners) listener()}
const serverSnapshot=()=>undefined

function requestKey(request:ExplorerResearchRequest):string{
  return request.scope==='taxon'? `taxon:${request.taxonId}`:request.scope
}
function requestUrl(request:ExplorerResearchRequest):string{
  if(request.scope==='taxon') return `/api/explorer/research?taxon=${encodeURIComponent(request.taxonId)}`
  return `/api/explorer/research?scope=${request.scope}`
}
async function load(request:ExplorerResearchRequest){
  const key=requestKey(request)
  if(cache.get(key)||pending.has(key)) return
  pending.add(key)
  if(cache.delete(key)) notify()
  try{
    const response=await fetch(requestUrl(request),{cache:'no-store',headers:{Accept:'application/json'}})
    if(!response.ok) throw new Error(`Research data request failed (${response.status})`)
    const data=await response.json() as ExplorerResearchData
    if(data.scope!==request.scope) throw new Error('Research data scope mismatch')
    if(request.scope==='taxon'&&data.taxonId!==request.taxonId) throw new Error('Research data taxon mismatch')
    cache.set(key,data)
  }catch{
    cache.set(key,null)
  }finally{
    pending.delete(key)
    notify()
  }
}

export function useExplorerResearchData(request:ExplorerResearchRequest,enabled=true){
  const key=requestKey(request)
  const scope=request.scope
  const taxonId=request.scope==='taxon'?request.taxonId:undefined
  const entry=useSyncExternalStore(subscribe,()=>enabled?cache.get(key):undefined,serverSnapshot)
  useEffect(()=>{
    if(enabled) void load(scope==='taxon'?{scope,taxonId:taxonId!}:{scope})
  },[enabled,scope,taxonId])
  return {
    data:entry??undefined,
    failed:entry===null,
    loading:enabled&&entry===undefined,
    retry:()=>void load(request),
  }
}
