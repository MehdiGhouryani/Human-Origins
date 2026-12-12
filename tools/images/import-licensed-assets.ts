import {createHash,randomBytes} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {dirname,join,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import sharp from 'sharp'
import {validateLicensedAssetRecord,type LicensedAssetRecord} from './licensed-assets'

type Args={dryRun:boolean;db?:string;media?:string;only?:Set<string>}
type Manifest={schemaVersion:number;verifiedAt:string;assets:LicensedAssetRecord[]}

function parseArgs(argv:string[]):Args{
  const args:Args={dryRun:false}
  for(let i=0;i<argv.length;i++){
    const arg=argv[i],next=()=>argv[++i]
    if(arg==='--dry-run')args.dryRun=true
    else if(arg==='--db')args.db=next()
    else if(arg==='--media')args.media=next()
    else if(arg==='--only')args.only=new Set(next().split(',').map(v=>v.trim()).filter(Boolean))
    else throw new Error('Unknown argument: '+arg)
  }
  if(!args.dryRun&&(!args.db||!args.media))throw new Error('Importing needs --db and --media. Use --dry-run to validate sources without writing.')
  return args
}

async function main(){
  const args=parseArgs(process.argv.slice(2))
  const root=dirname(fileURLToPath(import.meta.url))
  const manifest=JSON.parse(readFileSync(join(root,'licensed-assets.json'),'utf8')) as Manifest
  if(manifest.schemaVersion!==1||!Array.isArray(manifest.assets))throw new Error('Unsupported licensed-assets manifest.')
  if(!args.dryRun){process.env.CMS_DB_PATH=resolve(args.db!);process.env.CMS_MEDIA_DIR=resolve(args.media!)}
  const {MEDIA_SLOTS}=await import('../../content/media-slots.generated')
  const {findSlot,isSlotOpen,slotAspect}=await import('../../domain/media-slots')
  const store=args.dryRun?null:await import('../../infrastructure/cms/store')
  const cmsAssets=args.dryRun?null:await import('../../infrastructure/cms/assets')
  const input=args.dryRun?null:await import('../../infrastructure/cms/mediaInput')
  const occupied=new Set((store?.listMedia()??[]).map(item=>String(item.slotId??'')).filter(Boolean))
  const outcomes:{slotId:string;action:'import'|'skip'|'error';reason:string;sha256?:string}[]=[]
  for(const asset of manifest.assets){
    const outcome:{slotId:string;action:'import'|'skip'|'error';reason:string;sha256?:string}={slotId:asset.slotId,action:'skip',reason:''}
    outcomes.push(outcome)
    if(args.only&&!args.only.has(asset.slotId)){outcome.reason='not selected (--only)';continue}
    const slot=findSlot(MEDIA_SLOTS,asset.slotId)
    const issues=validateLicensedAssetRecord(asset,slot)
    if(issues.length){outcome.action='error';outcome.reason=issues.join('; ');continue}
    if(!isSlotOpen(slot!)){outcome.reason='slot is closed';continue}
    if(occupied.has(asset.slotId)){outcome.reason='the CMS already has a row for this slot';continue}
    let bytes:Buffer
    try{
      const response=await fetch(asset.downloadUrl,{headers:{'User-Agent':'Human-Origins licensed media importer/1.0'},signal:AbortSignal.timeout(30000)})
      if(!response.ok)throw new Error('source returned HTTP '+response.status)
      const type=response.headers.get('content-type')??''
      if(!type.startsWith('image/'))throw new Error('source returned a non-image content type: '+(type||'missing'))
      bytes=Buffer.from(await response.arrayBuffer())
      if(bytes.byteLength===0||bytes.byteLength>20*1024*1024)throw new Error('download is empty or exceeds the 20 MB import limit')
      const meta=await sharp(bytes,{failOn:'error'}).metadata()
      if(meta.width!==asset.expectedWidth||meta.height!==asset.expectedHeight)throw new Error('source dimensions changed: expected '+asset.expectedWidth+'×'+asset.expectedHeight+', received '+(meta.width??'?')+'×'+(meta.height??'?'))
      const aspect=slotAspect(slot!)
      if(aspect&&Math.abs((meta.width!/meta.height!)-aspect)/aspect>0.02)throw new Error('source would need a destructive crop for this slot')
      outcome.sha256=createHash('sha256').update(bytes).digest('hex')
    }catch(error){outcome.action='error';outcome.reason=error instanceof Error?error.message:String(error);continue}
    outcome.action='import'
    outcome.reason=args.dryRun?'source verified; would create a CMS draft':'created a CMS draft'
    if(args.dryRun||!store||!cmsAssets||!input)continue
    const id='cms-media-'+Date.now().toString(36)+'-'+randomBytes(3).toString('hex')
    try{
      const assignment=input.resolveSlotAssignment(asset.slotId,asset.taxonId,[],slot!.kind)
      const processed=await cmsAssets.processUploadedImage(id,bytes!,{aspect:slotAspect(slot!)})
      store.createMedia({id,subjectId:asset.taxonId,roles:assignment.roles,kind:assignment.kind,filePath:'/cms-media/'+id,width:processed.width,height:processed.height,variants:processed.variants,credit:asset.credit,license:asset.license,sourceUrl:asset.sourceUrl,linkedSourceId:null,note:asset.note,alt:asset.alt,publicationStatus:'approved',rightsStatus:'clear',isDefault:false,slotId:asset.slotId,evidenceClass:assignment.evidenceClass,specimenRef:asset.specimenRef,assumptions:'',generator:null,review:null})
      occupied.add(asset.slotId)
    }catch(error){cmsAssets.deleteProcessedImage(id);outcome.action='error';outcome.reason=error instanceof Error?error.message:String(error)}
  }
  for(const item of outcomes)console.log(item.action.toUpperCase().padEnd(6)+' '+item.slotId.padEnd(24)+' '+item.reason+(item.sha256?' [sha256 '+item.sha256+']':''))
  const count=(action:'import'|'skip'|'error')=>outcomes.filter(item=>item.action===action).length
  console.log('\n'+count('import')+' '+(args.dryRun?'importable':'imported as drafts')+', '+count('skip')+' skipped, '+count('error')+' errors')
  if(count('error'))process.exitCode=1
}

main().catch(error=>{console.error(error instanceof Error?error.message:error);process.exit(1)})
