import type {ExplorerResearchData} from '../features/explorer/research-data'

type Props={taxonId:string;researchData?:ExplorerResearchData}

export default function MaterialCultureGallery({taxonId,researchData}:Props){
  const records=(researchData?.materialEntities??[]).filter(item=>
    item.materialType==='artifact'&&String(item.taxonId??'')===taxonId,
  )
  if(records.length===0) return null

  return <section className="material-culture-gallery" aria-labelledby={`material-culture-${taxonId}`}>
    <div className="material-culture-heading">
      <div>
        <p className="material-culture-kicker">ARCHAEOLOGICAL MATERIAL</p>
        <h3 id={`material-culture-${taxonId}`}>Tools and material culture</h3>
        <p>Artefacts are shown with their site, date and attribution limits. “Associated with” does not mean that a particular species or individual is proven to have made every object.</p>
      </div>
      <span className="material-culture-count">{records.length} records</span>
    </div>
    <div className="material-culture-grid">
      {records.map(item=>{
        const site=item.siteId?researchData?.sites.find(candidate=>String(candidate.id)===String(item.siteId)):undefined
        const sources=item.sourceIds
          .map(id=>researchData?.sources.find(source=>String(source.id)===String(id)))
          .filter((source):source is NonNullable<typeof source>=>Boolean(source))
        return <article className="material-culture-card" key={String(item.id)}>
          <p className="material-culture-type">ARCHAEOLOGICAL ARTEFACT</p>
          <h4>{item.objectType??item.objectIdentifier??'Material evidence'}</h4>
          <div className="material-culture-meta">
            {item.objectIdentifier&&<span>{item.objectIdentifier}</span>}
            {site&&<span>{site.name}</span>}
            {item.ageLabel&&<span>{item.ageLabel}</span>}
          </div>
          {item.associationNote&&<p className="material-culture-caveat">{item.associationNote}</p>}
          {sources.length>0&&<div className="material-culture-sources">
            <span>Research</span>
            {sources.map(source=><a key={String(source.id)} href={source.url} target="_blank" rel="noreferrer">{source.title}</a>)}
          </div>}
        </article>
      })}
    </div>
  </section>
}
