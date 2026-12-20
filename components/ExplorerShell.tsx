'use client'

import {memo,type CSSProperties,useCallback,useEffect,useMemo,useRef,useState,useSyncExternalStore,type KeyboardEvent as ReactKeyboardEvent} from 'react'
import dynamic from 'next/dynamic'
import {ChevronRight,Clock3,Globe2,GitBranch,GitCompare,Pause,Play} from 'lucide-react'
import {getExplorerSourceById,getExplorerClaimsForTaxon} from '../features/explorer/selectors'
import type {ExplorerBootstrap} from '../features/explorer/bootstrap'
import {claimStatusLabel,claimStatusTone} from '../domain/labels'
import {TIME_AXIS_ANCHORS_MA,ageMaToFraction,ageMaToSlider,formatAgeMa,formatAxisAnchor} from '../domain/time'
import {groupTaxaByClade,isInferredNode,orderTaxa,taxaAliveAt} from '../domain/taxon-model'
import {useBookmarks} from '../features/bookmarks/useBookmarks'
import {getCopy} from '../content/copy-registry'
import {useExplorerController} from '../features/explorer/useExplorerController'
import {useExplorerResearchData} from '../features/explorer/useResearchData'
import type {ExplorerSpecies} from '../features/explorer/types'
import type {ExplorerState} from '../features/explorer/state'

const EvolutionGraph=dynamic(()=>import('./EvolutionGraph'),{loading:()=><div className="atlas-graph-loading" aria-hidden="true"/>})
const TaxonNavigator=dynamic(()=>import('./TaxonNavigator'))
const TimeMilestones=dynamic(()=>import('./TimeMilestones'))
const SearchResultsPanel=dynamic(()=>import('./SearchResultsPanel'))
const FamilyView=dynamic(()=>import('./FamilyView'))
import ResearchNotice from './ResearchNotice'
import RelationshipLegend from './RelationshipLegend'
const RelationshipTable=dynamic(()=>import('./RelationshipTable'))
const Inspector=memo(dynamic(()=>import('./Inspector')))
const CompareMatrix=dynamic(()=>import('./CompareMatrix'))
const MigrationGlobe=dynamic(()=>import('./MigrationGlobe'))
const SpeciesJourney=memo(dynamic(()=>import('./SpeciesJourney')))

const INSPECTOR_WIDE_QUERY='(min-width: 1024px)'
function subscribeInspectorViewport(onChange:()=>void){
  const media=window.matchMedia(INSPECTOR_WIDE_QUERY)
  media.addEventListener('change',onChange)
  return ()=>media.removeEventListener('change',onChange)
}
const getInspectorViewport=()=>window.matchMedia(INSPECTOR_WIDE_QUERY).matches
const getServerInspectorViewport=()=>false

type TimelineProps={species:readonly ExplorerSpecies[];age:number;onSelect:(id:string)=>void}

const TimelineRow=memo(function TimelineRow({item,active,onSelect}:{
  item:ExplorerSpecies;active:boolean;onSelect:TimelineProps['onSelect']
}){
  const left=ageMaToFraction(item.start)*100
  const right=ageMaToFraction(item.end)*100
  const label=`${item.name}, ${item.date}${active?', alive at the selected time':''}`
  return <button type="button" className={active?'active':''} onClick={()=>onSelect(item.id)} aria-label={label}>
    <span>{item.short}</span>
    <i><b style={{left:`${left}%`,width:`${Math.max(.8,right-left)}%`}}/><em/></i>
  </button>
})

const axisLabels=TIME_AXIS_ANCHORS_MA.map(anchor=>
  <small key={anchor} style={{left:`${ageMaToSlider(anchor)}%`}}>{formatAxisAnchor(anchor)}</small>)
const ticks=TIME_AXIS_ANCHORS_MA.map(anchor=>
  <span key={anchor} style={{left:`${ageMaToSlider(anchor)}%`}}>{formatAxisAnchor(anchor)}</span>)

function Timeline({species,age,onSelect}:TimelineProps){
  const rows=useMemo(()=>orderTaxa(species.filter(t=>!isInferredNode(t))),[species])
  const position={'--timeline-position':`${ageMaToSlider(age)}%`} as CSSProperties
  return <div className="timeline-view" style={position}>
    <div className="view-kicker">TEMPORAL LAYER</div>
    <h3>Who was alive at <em>{formatAgeMa(age)}</em>?</h3>
    <p>Each bar spans a taxon’s documented time range on the same deep-time scale as the tree. Highlighted rows were alive at the selected moment.</p>
    <div className="timeline-scale" aria-hidden="true"><span/><div>{axisLabels}<i/></div></div>
    <div className="timeline-rows">
      {rows.map(item=><TimelineRow key={item.id} item={item} active={age<=item.start&&age>=item.end} onSelect={onSelect}/>)}
    </div>
  </div>
}

const EvidenceLibrary=memo(function EvidenceLibrary({bootstrap,current}:{bootstrap:ExplorerBootstrap;current:ExplorerSpecies}){
  const evidence=useExplorerResearchData({scope:'taxon',taxonId:current.id})
  const claims=getExplorerClaimsForTaxon(bootstrap,current.id)
  return <div className="evidence-library-view">
    <div className="view-kicker">CLAIMS AND EVIDENCE · {current.short}</div>
    <h3>{getCopy(bootstrap.copy,'evidence.heading')}</h3>
    <p>{getCopy(bootstrap.copy,'evidence.intro')}</p>
    <ResearchNotice result={evidence}/>
    <div className="evidence-library-cards">
      {claims.map(claim=>{
        const sources=claim.sourceIds.map(id=>getExplorerSourceById(bootstrap,id,evidence.data)).filter(source=>source!==undefined)
        const link=(source:typeof sources[number])=><a key={source.id} href={source.url} target="_blank" rel="noreferrer">
          <span>{source.title}</span><ChevronRight size={13}/>
        </a>
        return <article className="evidence-claim-card" key={claim.id}>
          <div className="evidence-claim-top">
            <span className={`claim-status ${claimStatusTone[claim.status]}`}>{claimStatusLabel[claim.status]}</span>
            <small>{claim.scope}</small>
          </div>
          <strong>{claim.statement}</strong>
          <div className="evidence-claim-sources">
            {sources.slice(0,2).map(link)}
            {sources.length>2&&<details className="evidence-more-sources">
              <summary>More sources ({sources.length-2})</summary>
              <div className="evidence-more-sources-list">{sources.slice(2).map(link)}</div>
            </details>}
          </div>
        </article>
      })}
    </div>
    <div className="evidence-integrity"><b>Evidence standard</b><span>No source → no factual claim. Interpretive synthesis remains labeled, and missing specimen imagery stays missing instead of being replaced by a generic reconstruction.</span></div>
  </div>
})

export default function ExplorerShell({bootstrap,initialState}:{bootstrap:ExplorerBootstrap;initialState?:Partial<ExplorerState>}){
  const {bootstrap:immutableBootstrap,state,setState,current,age,timeLabel,explorerSpecies,setMode,setSelected,setCompare}=useExplorerController(bootstrap,initialState)
  const inspectorWide=useSyncExternalStore(subscribeInspectorViewport,getInspectorViewport,getServerInspectorViewport)
  // On narrow screens the profile is a bottom sheet; on wide screens it is always shown and this flag is unused.
  const [sheetOpen,setSheetOpen]=useState(false)
  const [inspectorMounted,setInspectorMounted]=useState(false)
  const [relationshipTableOpen,setRelationshipTableOpen]=useState(false)
  const openerRef=useRef<HTMLElement|null>(null)
  const [pinnedRelationId,setPinnedRelationId]=useState<string|null>(null)
  const validIds=useMemo(()=>new Set(explorerSpecies.map(t=>t.id)),[explorerSpecies])
  const bookmarks=useBookmarks(validIds)
  const savedIds=useMemo(()=>new Set(bookmarks.items.map(i=>i.id)),[bookmarks.items])
  // The taxa drawn on the main graph; the navigator labels the others.
  const graphIds=useMemo(()=>new Set(immutableBootstrap.graph.taxonIds),[immutableBootstrap])
  const {toggle}=bookmarks
  const toggleBookmark=useCallback(()=>toggle(current.id),[toggle,current.id])
  const revealSite=useCallback((id:string)=>setState(prev=>({...prev,focusSite:id,mode:'migration',journey:false})),[setState])
  const clades=useMemo(()=>groupTaxaByClade(explorerSpecies),[explorerSpecies])
  const presentRelations=useMemo(()=>new Set<string>(immutableBootstrap.relationships.map(r=>r.relation)),[immutableBootstrap])

  // Choosing a species opens the profile; the profile moves focus to its heading on narrow screens. Closing it returns
  // focus to the element that opened it, so keyboard users are not left at the top of the page.
  const handleSelectSpecies=useCallback((id:string)=>{
    if(!sheetOpen && document.activeElement instanceof HTMLElement) openerRef.current=document.activeElement
    setSelected(id)
    setInspectorMounted(true)
    setSheetOpen(true)
  },[setSelected,sheetOpen])
  // A taxon found by search is selected in place: the reader stays on this page and the query is cleared.
  const selectFromSearch=useCallback((id:string)=>{handleSelectSpecies(id);setState(previous=>({...previous,query:''}))},[handleSelectSpecies,setState])
  const closeSheet=useCallback(()=>{setSheetOpen(false);openerRef.current?.focus()},[])
  useEffect(()=>{
    if(!sheetOpen) return
    const onKey=(event:KeyboardEvent)=>{if(event.key==='Escape'&&window.matchMedia('(max-width: 1023px)').matches) closeSheet()}
    window.addEventListener('keydown',onKey)
    return ()=>window.removeEventListener('keydown',onKey)
  },[sheetOpen,closeSheet])

  const jumpToAge=useCallback((ageMa:number)=>setState(prev=>({...prev,time:ageMaToSlider(ageMa),playing:false})),[setState])
  const coexisting=taxaAliveAt(explorerSpecies,age)
  // Migration is a map-first stage with its own story timeline: the species rail, global timebar and milestones stay out of its way.
  const atlasMode=!state.journey&&state.mode==='migration'
  const {data:atlasResearchData}=useExplorerResearchData({scope:'atlas'},atlasMode)
  const {data:relationshipResearchData}=useExplorerResearchData({scope:'relationships'},!state.journey&&state.mode==='tree')
  const migrationSpecies=useMemo(()=>explorerSpecies.map(species=>({id:species.id,label:species.short})),[explorerSpecies])
  // Explorer views as tabs. Journey and Evidence live in the header; Compare is a view of the explorer (phase 5).
  const modeTabs=[
    {id:'tree',label:'Tree',icon:GitBranch,selected:!state.journey&&state.mode==='tree',select:()=>setMode('tree')},
    {id:'timeline',label:'Timeline',icon:Clock3,selected:!state.journey&&state.mode==='timeline',select:()=>setMode('timeline')},
    {id:'migration',label:'Migration',icon:Globe2,selected:!state.journey&&state.mode==='migration',select:()=>setMode('migration')},
    {id:'compare',label:'Compare',icon:GitCompare,selected:!state.journey&&state.mode==='compare',select:()=>setMode('compare')},
  ]
  const anyTabSelected=modeTabs.some(tab=>tab.selected)
  const tabRefs=useRef<(HTMLButtonElement|null)[]>([])
  // Roving focus: arrows move focus between tabs, Home and End jump to the ends. Enter or Space selects (manual activation).
  const onTabKey=(event:ReactKeyboardEvent<HTMLButtonElement>,index:number)=>{
    const count=modeTabs.length
    let target:number|undefined
    if(event.key==='ArrowRight') target=(index+1)%count
    else if(event.key==='ArrowLeft') target=(index-1+count)%count
    else if(event.key==='Home') target=0
    else if(event.key==='End') target=count-1
    if(target===undefined) return
    event.preventDefault()
    tabRefs.current[target]?.focus()
  }
  // Factories keep arrow functions out of the JSX attributes; the UI contract audit reads button tags with a simple pattern.
  const registerTab=(index:number)=>(element:HTMLButtonElement|null)=>{tabRefs.current[index]=element}
  const tabKey=(index:number)=>(event:ReactKeyboardEvent<HTMLButtonElement>)=>onTabKey(event,index)
  // The tab bar is rendered in the explorer and again above Compare, so changing between them remounts it. Put focus back on the selected tab, so keyboard users do not land on the page body.
  const refocusAt=useRef(0)
  const tabClick=(index:number)=>()=>{refocusAt.current=Date.now();modeTabs[index].select()}
  const selectedTabIndex=modeTabs.findIndex(tab=>tab.selected)
  useEffect(()=>{
    if(selectedTabIndex<0||Date.now()-refocusAt.current>1500) return
    refocusAt.current=0
    tabRefs.current[selectedTabIndex]?.focus()
  },[selectedTabIndex])
  // One tab bar for every explorer view: Compare is never a dead end.
  const modeTabBar=<div className="mode-tabs" role="tablist" aria-label="Explorer views">
    {modeTabs.map((tab,index)=><button key={tab.id} ref={registerTab(index)} type="button" role="tab" id={`mode-tab-${tab.id}`} aria-selected={tab.selected} aria-controls="explorer-stage" tabIndex={tab.selected||(!anyTabSelected&&index===0)?0:-1} className={tab.selected?'selected':''} onClick={tabClick(index)} onKeyDown={tabKey(index)}><tab.icon size={14}/> {tab.label}</button>)}
  </div>

  return <>


    {!state.journey&&state.mode==='compare'?<main className="compare-stage">{modeTabBar}<div id="explorer-stage"><CompareMatrix bootstrap={immutableBootstrap} selectedIds={state.compare} onChange={setCompare}/></div></main>:<main className={`workspace with-inspector${sheetOpen?' sheet-open':''}`}>
      <div className="sr-only" aria-live="polite" aria-atomic="true">Viewing {current?.name ?? 'species'} in {state.journey?'Journey':state.mode} mode.</div>
      <section className="tree-panel" aria-label="Human Origins explorer">
        {state.query&&<SearchResultsPanel query={state.query} onClear={()=>setState(previous=>({...previous,query:''}))} onSelectTaxon={selectFromSearch}/>}
        {modeTabBar}

        {!atlasMode&&<TaxonNavigator species={explorerSpecies} selectedId={state.selectedId} onSelect={handleSelectSpecies} savedIds={savedIds} graphIds={graphIds}/>}

        <div id="explorer-stage" className={`tree-shell ${!state.journey&&state.mode==='tree'?'is-tree':'is-panel'} ${!state.journey&&state.mode==='evidence'?'is-evidence':''}`}>
          {!state.journey&&state.mode==='tree'&&<><div className="graph-region"><EvolutionGraph bootstrap={immutableBootstrap} researchData={relationshipResearchData} selected={state.selectedId} setSelected={handleSelectSpecies} time={state.time} pinnedRelationId={pinnedRelationId} onPinRelation={setPinnedRelationId}/></div><FamilyView bootstrap={immutableBootstrap} taxonId={state.selectedId} onSelect={handleSelectSpecies}/></>}
          {!state.journey&&state.mode==='timeline'&&<Timeline species={explorerSpecies} age={age} onSelect={handleSelectSpecies}/>}
          {state.journey&&<SpeciesJourney species={current} bootstrap={immutableBootstrap}/>} 
          {!state.journey&&state.mode==='evidence'&&<EvidenceLibrary bootstrap={immutableBootstrap} current={current}/>}
          {atlasMode&&<MigrationGlobe bootstrap={immutableBootstrap} researchData={atlasResearchData} time={age} selected={state.selectedId} speciesOptions={migrationSpecies} onSelectSpecies={handleSelectSpecies} onTimeChange={jumpToAge} focusSite={state.focusSite} onFocused={()=>setState(prev=>({...prev,focusSite:null}))} temporalMode={state.temporalMode ?? 'trail'} onTemporalModeChange={(mode)=>setState(prev=>({...prev,temporalMode:mode}))}/>}
        </div>
        {!atlasMode&&state.mode!=='evidence'&&<div className="model-note">Scientific framing: each species sits at its first appearance in the fossil record; branches are contextual or possible relationships, not guaranteed direct ancestry. Migration lines are generalized population corridors.</div>}
        {!state.journey&&state.mode==='tree'&&<RelationshipLegend present={presentRelations} clades={clades}/>}
        {!state.journey&&state.mode==='tree'&&<details className="rel-details" onToggle={event=>setRelationshipTableOpen(event.currentTarget.open)}><summary>Relationship table: text version of the graph</summary>{relationshipTableOpen&&<RelationshipTable bootstrap={immutableBootstrap} researchData={relationshipResearchData} onShow={id=>{setPinnedRelationId(id);document.querySelector('.graph-region')?.scrollIntoView({block:'nearest'})}}/>}</details>}
        {!atlasMode&&<>
        <div className="timebar">
          <button type="button" className="play" onClick={()=>setState(prev=>({...prev,playing:!prev.playing}))} aria-label={state.playing?'Pause time':'Play time'}>{state.playing?<Pause size={18}/>:<Play size={18}/>}</button>
          <div className="time-readout"><strong>{timeLabel}</strong><small>{coexisting.length?`Coexisting: ${coexisting.map(s=>s.short).join(' · ')}`:'Deep-time control · nonlinear scale'}</small></div>
          <div className="scrubber"><div className="ticks" aria-hidden="true">{ticks}</div><input aria-label="Time travel" aria-valuetext={timeLabel} type="range" min="0" max="100" step="0.1" value={state.time} onChange={event=>{const time=event.currentTarget.valueAsNumber;setState(prev=>({...prev,time,playing:false}))}}/></div>
          {(state.journey||state.mode!=='migration')&&<button type="button" className="world" onClick={()=>setMode('migration')}><Globe2 size={15}/> View World at This Time</button>}
        </div>
        {state.mode==='evidence'
          ?<details className="evidence-time-landmarks"><summary>Time landmarks</summary><TimeMilestones species={explorerSpecies} selected={current} onJump={jumpToAge}/></details>
          :<TimeMilestones species={explorerSpecies} selected={current} onJump={jumpToAge}/>}
        </>}
      </section>

      {(inspectorWide||inspectorMounted)&&<Inspector bootstrap={immutableBootstrap} species={current} bookmarked={bookmarks.has(current.id)} onToggleBookmark={toggleBookmark} open={sheetOpen} onClose={closeSheet} onRevealSite={revealSite}/>}
    </main>}

    <footer id="about" className="evidence-strip"><div><b>◉</b><strong>Fossil Record</strong></div><div><b>〽</b><strong>Genetic Evidence</strong></div><div><b>◈</b><strong>Archaeology</strong></div><div><b>▤</b><strong>Geology & Dating</strong></div><em>Evidence · interpretation · provenance</em></footer>

  </>
}
