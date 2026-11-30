import {NextResponse} from 'next/server'
import {buildExplorerBootstrap} from '../../../../features/explorer/bootstrap'
import {buildExplorerResearchData,type ExplorerResearchRequest} from '../../../../features/explorer/research-data'
import {getLiveContent} from '../../../../infrastructure/cms/live'

export const dynamic='force-dynamic'

export function GET(request:Request){
  const params=new URL(request.url).searchParams
  const taxon=params.get('taxon')
  const scope=params.get('scope')

  const query:ExplorerResearchRequest|undefined=taxon
    ?taxon.length<=100?{scope:'taxon',taxonId:taxon}:undefined
    :scope==='atlas'||scope==='relationships'?{scope}:undefined
  if(!query) return NextResponse.json({error:'Provide a valid taxon or research scope.'},{status:400,headers:{'Cache-Control':'no-store'}})

  const live=getLiveContent()
  const bootstrap=buildExplorerBootstrap(live.catalog,live.copy,live.graphConfig)
  if(query.scope==='taxon'&&bootstrap.indexes.speciesById[query.taxonId]===undefined){
    return NextResponse.json({error:'Unknown taxon.'},{status:404,headers:{'Cache-Control':'no-store'}})
  }
  const data=buildExplorerResearchData(bootstrap,query)
  return NextResponse.json(data,{headers:{'Cache-Control':'no-store'}})
}
