'use client'
import {useEffect,useId,useMemo,useRef,useState} from 'react'
import Link from 'next/link'
import {ExternalLink,Search,X} from 'lucide-react'
import {MAX_QUERY_LENGTH,normalizeQuery,SEARCH_KIND_SINGULAR,type SearchGroup} from '../features/search/targets'

type ApiItem={id:string;title:string;subtitle?:string;href:string;external:boolean}
type ApiGroup={kind:SearchGroup['kind'];label:string;items:ApiItem[]}
type Status='idle'|'loading'|'done'|'error'

/**
 * Header search: an ARIA combobox over a server-side typed search. The popup is positioned against its own wrapper (no
 * viewport offsets). Options are real links, so open-in-new-tab, copy-link and no-JS fallback all work natively.
 */
export default function GlobalSearch({initialQuery}:{initialQuery:string}){
  const uid=useId()
  const listId=`${uid}-list`
  const [value,setValue]=useState(()=>initialQuery.slice(0,MAX_QUERY_LENGTH))
  const [result,setResult]=useState<{q:string;groups:ApiGroup[];error:boolean}>({q:'',groups:[],error:false})
  const [open,setOpen]=useState(false)
  const [attempt,setAttempt]=useState(0)
  const [active,setActive]=useState(-1)
  const wrapRef=useRef<HTMLDivElement>(null)
  const inputRef=useRef<HTMLInputElement>(null)
  const query=normalizeQuery(value)
  const dismiss=()=>{setOpen(false);setActive(-1)}
  // Loading and empty states are derived, so the effect below only ever sets state from an async callback.
  const settled=result.q===query
  const status:Status=query.length<2?'idle':!settled?'loading':result.error?'error':'done'
  const groups=useMemo(()=>settled&&!result.error&&query.length>=2?result.groups:[],[settled,result,query])
  const flat=useMemo(()=>groups.flatMap(g=>g.items.map(item=>({...item,kind:g.kind}))),[groups])
  const groupStart=useMemo(()=>groups.map((_,gi)=>groups.slice(0,gi).reduce((n,g)=>n+g.items.length,0)),[groups])

  useEffect(()=>{
    if(!open||query.length<2) return
    const controller=new AbortController()
    const timer=window.setTimeout(async()=>{
      try{
        const response=await fetch(`/api/search?q=${encodeURIComponent(query)}`,{signal:controller.signal})
        if(!response.ok) throw new Error(String(response.status))
        const data=await response.json() as {query:string;groups:ApiGroup[]}
        if(controller.signal.aborted) return
        if(data.query!==query) throw new Error('Search query mismatch')
        setResult({q:query,groups:data.groups,error:false});setActive(-1)
      }catch(error){if(!controller.signal.aborted&&(error as Error).name!=='AbortError') setResult({q:query,groups:[],error:true})}
    },200)
    return ()=>{window.clearTimeout(timer);controller.abort()}
  },[open,query,attempt])

  useEffect(()=>{
    if(!open) return
    const onPointer=(event:PointerEvent)=>{if(!wrapRef.current?.contains(event.target as Node)) dismiss()}
    document.addEventListener('pointerdown',onPointer)
    return ()=>document.removeEventListener('pointerdown',onPointer)
  },[open])

  const optionId=(index:number)=>`${uid}-opt-${index}`
  const activeEl=()=>active>=0?document.getElementById(optionId(active)) as HTMLAnchorElement|null:null
  useEffect(()=>{activeEl()?.scrollIntoView({block:'nearest'})})   // keep the active option visible inside the popup

  const onKeyDown=(event:React.KeyboardEvent<HTMLInputElement>)=>{
    if(event.key==='ArrowDown'){event.preventDefault();setOpen(true);setActive(i=>Math.min(flat.length-1,i+1))}
    else if(event.key==='ArrowUp'){event.preventDefault();setActive(i=>Math.max(-1,i-1))}
    else if(event.key==='Escape'){if(open){event.preventDefault();dismiss()}else if(value){setValue('')}}
    else if(event.key==='Enter'){const el=activeEl();if(el){event.preventDefault();el.click()}}
  }

  const showPanel=open&&query.length>=2
  const live=!showPanel?'':status==='loading'?'Searching…':status==='done'?(flat.length?`${flat.length} results. Use the up and down arrow keys to review them.`:`No results for ${query}.`):''

  return <div className="global-search" ref={wrapRef} role="search"
    onBlur={event=>{if(event.relatedTarget&&!event.currentTarget.contains(event.relatedTarget)) dismiss()}}
    onKeyDown={event=>{if(event.key==='Escape'&&open&&event.target!==inputRef.current){event.preventDefault();inputRef.current?.focus();dismiss()}}}>
    <form className="search" action="/" method="get" onSubmit={event=>{
      if(activeEl()) event.preventDefault()
      if(showPanel&&status==='error'){
        event.preventDefault()
        setResult({q:'',groups:[],error:false})
        setAttempt(n=>n+1)
      }
    }}>
      <Search size={15} aria-hidden="true"/>
      <label className="sr-only" htmlFor={`${uid}-input`}>Search taxa, specimens, sites, evidence or sources</label>
      <input ref={inputRef} id={`${uid}-input`} name="q" type="search" role="combobox" aria-expanded={showPanel&&flat.length>0} aria-controls={showPanel&&flat.length>0?listId:undefined} aria-autocomplete="list" aria-activedescendant={showPanel&&active>=0&&active<flat.length?optionId(active):undefined}
        placeholder="Search species or evidence..." autoComplete="off" maxLength={MAX_QUERY_LENGTH} value={value}
        onChange={event=>{setValue(event.target.value);setActive(-1);setOpen(true)}} onFocus={()=>setOpen(true)} onKeyDown={onKeyDown}/>
      <input type="hidden" name="mode" value="tree"/>
      {value&&<button type="button" className="search-clear-btn" aria-label="Clear search" onClick={()=>{setValue('');setOpen(false);inputRef.current?.focus()}}><X size={14} aria-hidden="true"/></button>}
    </form>
    <p className="sr-only" role="status">{live}</p>
    {showPanel&&<div className="global-search-panel">
      {status==='loading'&&!flat.length&&<p className="gs-note">Searching…</p>}
      {status==='error'&&<p className="gs-note" role="alert">Search unavailable. Press Enter to retry.</p>}
      {status==='done'&&!flat.length&&<p className="gs-note">No results found.</p>}
      {flat.length>0&&<div id={listId} role="listbox" aria-label="Search results">
        {groups.map((group,gi)=><div role="group" aria-label={group.label} key={group.kind} className="gs-group">
          <div className="gs-group-title" aria-hidden="true">{group.label}</div>
          {group.items.map((item,ii)=>{const i=groupStart[gi]+ii;return <a key={`${group.kind}:${item.id}`} id={optionId(i)} role="option" aria-selected={i===active} className={`gs-option ${i===active?'active':''}`} href={item.href}
            {...(item.external?{target:'_blank',rel:'noopener noreferrer'}:{})} onMouseMove={()=>setActive(i)}>
            <span className="gs-option-main"><strong>{item.title}</strong>{item.subtitle&&<small>{item.subtitle}</small>}</span>
            <span className="gs-kind">{SEARCH_KIND_SINGULAR[group.kind]}{item.external&&<><ExternalLink size={11} aria-hidden="true"/><span className="sr-only"> (opens in a new tab)</span></>}</span>
          </a>})}
        </div>)}
      </div>}
      {flat.length>0&&<Link className="gs-all" href={`/?${new URLSearchParams({q:query,mode:'tree'}).toString()}`}>View all results</Link>}
    </div>}
  </div>
}
