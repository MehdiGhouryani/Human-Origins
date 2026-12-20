import type {useExplorerResearchData} from '../features/explorer/useResearchData'

export default function ResearchNotice({result}:{result:ReturnType<typeof useExplorerResearchData>}){
  if(result.loading) return <span className="sr-only" role="status">Loading sources…</span>
  if(!result.failed) return null
  return <div className="research-notice" role="status">
    Sources unavailable.
    <button type="button" onClick={result.retry}>Try again</button>
  </div>
}
