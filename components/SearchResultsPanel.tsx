'use client'

import {useEffect,useState} from 'react'
import {ExternalLink} from 'lucide-react'
import {normalizeQuery} from '../features/search/targets'

type SearchItem={id:string;title:string;subtitle?:string;href:string;external:boolean}
type SearchGroup={kind:string;label:string;items:SearchItem[]}
type SearchResponse={query:string;total:number;groups:SearchGroup[]}
type SearchSnapshot={query:string;response?:SearchResponse;error:boolean}

export default function SearchResultsPanel({query,onClear,onSelectTaxon}:{query:string;onClear:()=>void;onSelectTaxon:(id:string)=>void}){
  const q=normalizeQuery(query)
  const [snapshot,setSnapshot]=useState<SearchSnapshot>({query:'',error:false})

  useEffect(()=>{
    if(q.length<2) return
    const controller=new AbortController()
    let active=true
    void fetch(`/api/search?q=${encodeURIComponent(q)}`,{
      cache:'no-store',
      headers:{Accept:'application/json'},
      signal:controller.signal,
    })
      .then(async response=>{
        if(!response.ok) throw new Error(`Search request failed (${response.status})`)
        return await response.json() as SearchResponse
      })
      .then(response=>{
        if(active&&response.query===q) setSnapshot({query:q,response,error:false})
        else if(active) setSnapshot({query:q,error:true})
      })
      .catch(error=>{
        if(active&&!controller.signal.aborted&&(error as Error).name!=='AbortError') setSnapshot({query:q,error:true})
      })
    return ()=>{
      active=false
      controller.abort()
    }
  },[q])

  if(q.length<2) return null
  const response=snapshot.query===q?snapshot.response:undefined
  const error=snapshot.query===q&&snapshot.error

  return <section className="search-page" aria-labelledby="search-page-title">
    {!response&&!error&&<p role="status">Searching the full atlas catalogue…</p>}
    {error&&<p role="alert">Search is temporarily unavailable. Please try again.</p>}
    {response&&<>
      <h2 id="search-page-title">{response.total? `${response.total} ${response.total===1?'result':'results'} for “${q}”`:`No results for “${q}”`}</h2>
      {response.total===0&&<p className="empty-state">Nothing in the atlas matches that. Try a taxon name (for example “erectus”), a site, or a source title. Searching covers taxa, specimens, sites, evidence, claims, sources, publications and institutions.</p>}
      {response.groups.map(group=><div key={group.kind} className="search-page-group"><h3>{group.label}</h3><ul>{group.items.map(item=><li key={`${group.kind}:${item.id}`}>
        {group.kind==='taxon'?<button type="button" className="search-taxon" onClick={()=>onSelectTaxon(item.id)}><strong>{item.title}</strong>{item.subtitle&&<small>{item.subtitle}</small>}</button>:<a href={item.href} {...(item.external?{target:'_blank',rel:'noopener noreferrer'}:{})}>
          <strong>{item.title}</strong>{item.subtitle&&<small>{item.subtitle}</small>}
          {item.external&&<><ExternalLink size={12} aria-hidden="true"/><span className="sr-only"> (opens in a new tab)</span></>}
        </a>}</li>)}</ul></div>)}
    </>}
    <p><button type="button" className="search-clear" onClick={onClear}>Clear search</button></p>
  </section>
}
