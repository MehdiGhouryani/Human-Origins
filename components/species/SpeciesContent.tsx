import {Fragment,type ReactNode} from 'react'
import type {Certainty,PageBlock,PageSection,SpeciesPageContent} from '../../domain/species-page'
import {SECTION_TITLES} from '../../domain/species-page'
import type {ReferenceNumbering} from '../../domain/species-page-render'
import {citationKey,parseRichText} from '../../domain/species-page-render'
import ResponsiveDetails from './ResponsiveDetails'

/** Text with `*italic*` markup. */
export function RichText({text}:{text:string}){
  return <>{parseRichText(text).map((segment,index)=>segment.italic?<em key={index}>{segment.text}</em>:<span key={index}>{segment.text}</span>)}</>
}

/** Superscript citation numbers for the given references. The first citation of a reference carries the anchor the list links back to. */
export function Cite({refs,numbering,where}:{refs:readonly string[];numbering:ReferenceNumbering;where:string}){
  const numbers=refs.map(ref=>({ref,n:numbering.numbers.get(ref)})).filter((item):item is {ref:string;n:number}=>item.n!==undefined).sort((a,b)=>a.n-b.n)
  if(!numbers.length) return null
  return <sup className="sp-cite" aria-label={`References ${numbers.map(item=>item.n).join(', ')}`}>
    {numbers.map((item,index)=><span key={item.ref}>
      {index>0&&<span className="sp-cite-sep" aria-hidden="true">,</span>}
      <a href={`#ref-${item.n}`} id={numbering.firstAt.get(item.ref)===where?`cite-${item.n}`:undefined}>{item.n}</a>
    </span>)}
  </sup>
}

export const CERTAINTY_LABEL:Record<Certainty,string>={established:'Established',estimated:'Estimated',debated:'Debated',unknown:'Unknown'}
const CERTAINTY_HINT:Record<Certainty,string>={
  established:'Supported by several independent lines of evidence.',
  estimated:'An estimate with stated uncertainty.',
  debated:'Researchers disagree; see “What is debated”.',
  unknown:'Not known from the evidence available.',
}

export function CertaintyBadge({certainty}:{certainty:Certainty}){
  return <span className={`sp-badge sp-badge-${certainty}`} title={CERTAINTY_HINT[certainty]}>{CERTAINTY_LABEL[certainty]}</span>
}

/** The “At a glance” table: one row per fact with its certainty and citations. */
export function AtAGlance({page,numbering}:{page:SpeciesPageContent;numbering:ReferenceNumbering}){
  return <section className="sp-card" id="at-a-glance" aria-labelledby="at-a-glance-h">
    <h2 id="at-a-glance-h">At a glance</h2>
    <dl className="sp-facts">
      {page.facts.map(fact=><div key={fact.label} className="sp-fact">
        <dt>{fact.label}</dt>
        <dd>
          <span className="sp-fact-value"><RichText text={fact.value}/><Cite refs={fact.refs} numbering={numbering} where={citationKey.fact(fact.label)}/></span>
          <CertaintyBadge certainty={fact.certainty}/>
        </dd>
      </div>)}
    </dl>
  </section>
}

function Block({block,sectionId,index,numbering}:{block:PageBlock;sectionId:string;index:number;numbering:ReferenceNumbering}){
  switch(block.type){
    case 'paragraph':
      return <p><RichText text={block.text}/><Cite refs={block.refs} numbering={numbering} where={citationKey.block(sectionId,index)}/>{block.singleSource&&<span className="sp-single" title="This statement rests on one study."> · single study</span>}</p>
    case 'note':
      return <aside className="sp-note" role="note"><RichText text={block.text}/><Cite refs={block.refs} numbering={numbering} where={citationKey.block(sectionId,index)}/>{block.singleSource&&<span className="sp-single"> · single study</span>}</aside>
    case 'list':
      return <ul>{block.items.map((item,itemIndex)=><li key={itemIndex}><RichText text={item.text}/><Cite refs={item.refs} numbering={numbering} where={citationKey.block(sectionId,index,itemIndex)}/></li>)}</ul>
    case 'table':
      return <table className="sp-table"><caption>{block.caption}</caption><tbody>{block.rows.map((row,rowIndex)=><tr key={rowIndex}><th scope="row">{row.label}</th><td><RichText text={row.value}/><Cite refs={row.refs} numbering={numbering} where={citationKey.block(sectionId,index,rowIndex)}/></td></tr>)}</tbody></table>
  }
}

/** The eight narrative sections; each is an accordion on phones and open on wide screens. */
export function NarrativeSections({sections,numbering,figures}:{sections:readonly PageSection[];numbering:ReferenceNumbering;/** Images that belong beside a section's text, keyed by section id. They follow its first block. */figures?:Partial<Record<string,ReactNode>>}){
  return <>{sections.map((section,sectionIndex)=><section key={section.id} className="sp-section" aria-labelledby={`${section.id}-h`}>
    <ResponsiveDetails id={section.id} keepOpenOnMobile={sectionIndex===0} summary={<h2 id={`${section.id}-h`}>{SECTION_TITLES[section.id]}</h2>}>
      <div className="sp-prose">{section.blocks.map((block,index)=><Fragment key={index}><Block block={block} sectionId={section.id} index={index} numbering={numbering}/>{index===0&&figures?.[section.id]}</Fragment>)}{section.blocks.length===0&&figures?.[section.id]}</div>
    </ResponsiveDetails>
  </section>)}</>
}

const formatDate=(iso:string)=>new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB',{year:'numeric',month:'long',timeZone:'UTC'})

/** “What is debated” and “What is not known”. */
export function Debates({page,numbering}:{page:SpeciesPageContent;numbering:ReferenceNumbering}){
  return <>
    <section className="sp-section sp-debates" id="debated" aria-labelledby="debated-h">
      <h2 id="debated-h">What is debated</h2>
      {page.debates.map((debate,debateIndex)=><article key={debate.id} className="sp-debate" aria-labelledby={`debate-${debate.id}-q`}>
        <ResponsiveDetails id={`debate-${debate.id}`} keepOpenOnMobile={debateIndex===0} summary={<h3 id={`debate-${debate.id}-q`}>{debate.question}</h3>}>
        <ol className="sp-positions">{debate.positions.map((position,index)=><li key={index}>
          <strong>{position.label}</strong>
          <p><RichText text={position.summary}/><Cite refs={position.refs} numbering={numbering} where={citationKey.position(debate.id,index)}/></p>
        </li>)}</ol>
        <p className="sp-updated">Updated {formatDate(debate.updated)}</p>
        </ResponsiveDetails>
      </article>)}
    </section>
    <section className="sp-section sp-unknowns" id="unknown" aria-labelledby="unknown-h">
      <h2 id="unknown-h">What is not known</h2>
      <ul>{page.unknowns.map((item,index)=><li key={index}><RichText text={item.text}/><Cite refs={item.refs} numbering={numbering} where={citationKey.unknown(index)}/></li>)}</ul>
    </section>
  </>
}

/** Everything that comes from the page's content file: facts, sections, debates and unknowns. */
export default function SpeciesNarrative({page,numbering,figures}:{page:SpeciesPageContent;numbering:ReferenceNumbering;figures?:Partial<Record<string,ReactNode>>}){
  return <>
    <AtAGlance page={page} numbering={numbering}/>
    <NarrativeSections sections={page.sections} numbering={numbering} figures={figures}/>
    <Debates page={page} numbering={numbering}/>
  </>
}
