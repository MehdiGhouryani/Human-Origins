#!/usr/bin/env node
import {createHash,randomBytes} from 'node:crypto'
import {readFile} from 'node:fs/promises'
import sharp from 'sharp'
import {MEDIA_SLOTS} from '../../content/media-slots.generated'
import {contentCatalog} from '../../content/catalog'
import {specimenRecords} from '../../content/specimens'
import {asMediaAssetId,asMediaSlotId,asSourceId,asTaxonId} from '../../domain/ids'
import type {MediaEvidenceClass,MediaKind,MediaRole,MediaVariant} from '../../domain/contracts'
import type {CreateMediaInput,CmsMediaRecord} from '../../infrastructure/cms/store'

type TreeAsset={
  taxonId:string;slotId:string;specimenId:string;specimenRef:string;sourceId:string;sourcePageUrl:string;downloadUrl:string;
  creator:string;license:string;licenseUrl:string;evidenceClass:string;kind:string;isDefault:boolean;alt:string;note:string
}
type CmsApi={
  listMedia:()=>readonly CmsMediaRecord[]
  createMedia:(input:CreateMediaInput)=>CmsMediaRecord
  processUploadedImage:(id:string,buffer:Buffer,options:{aspect:number})=>Promise<{width:number;height:number;variants:readonly MediaVariant[]}>
  deleteProcessedImage:(id:string)=>void
}
const MAX_SOURCE_BYTES=20*1024*1024
const ALLOWED_LICENSES=new Set(['CC0 1.0','CC BY 2.0','CC BY-SA 2.0','CC BY-SA 2.0 Germany','CC BY-SA 3.0','CC BY-SA 4.0'])
const BACKGROUND={r:244,g:241,b:233,alpha:1}

function validateAsset(asset:TreeAsset){
  if(!ALLOWED_LICENSES.has(asset.license)) throw new Error(`${asset.slotId}: license is not in the approved allowlist: ${asset.license}`)
  const page=new URL(asset.sourcePageUrl),download=new URL(asset.downloadUrl),license=new URL(asset.licenseUrl)
  if(page.protocol!=='https:'||page.hostname!=='commons.wikimedia.org'||!page.pathname.startsWith('/wiki/File:')) throw new Error(`${asset.slotId}: invalid Wikimedia source page.`)
  if(download.protocol!=='https:'||download.hostname!=='upload.wikimedia.org') throw new Error(`${asset.slotId}: download host must be upload.wikimedia.org.`)
  if(license.protocol!=='https:'||license.hostname!=='creativecommons.org') throw new Error(`${asset.slotId}: invalid Creative Commons license URL.`)
  const taxon=contentCatalog.taxa.find(item=>String(item.id)===asset.taxonId)
  if(!taxon) throw new Error(`${asset.slotId}: unknown taxon ${asset.taxonId}.`)
  const source=contentCatalog.sources.find(item=>String(item.id)===asset.sourceId)
  if(!source) throw new Error(`${asset.slotId}: unknown linked scientific source ${asset.sourceId}.`)
  const specimen=specimenRecords.find(item=>String(item.id)===asset.specimenId)
  if(!specimen) throw new Error(`${asset.slotId}: specimen ID ${asset.specimenId} is not in the specimen catalog.`)
  const slot=MEDIA_SLOTS.find(item=>String(item.id)===asset.slotId)
  if(!slot) throw new Error(`${asset.slotId}: slot is missing; run npm run images:build first.`)
  if(String(slot.taxonId)!==asset.taxonId||slot.series!=='S01'||slot.role!=='tree-thumbnail') throw new Error(`${asset.slotId}: slot does not match the requested tree-icon taxon/role.`)
  if(!slot.applicable||slot.holdReason) throw new Error(`${asset.slotId}: slot is blocked: ${slot.holdReason||'not applicable'}`)
  if(slot.evidenceClass!==asset.evidenceClass||slot.kind!==asset.kind) throw new Error(`${asset.slotId}: manifest media class/kind differs from generated slot.`)
  if(slot.ratio!=='1:1'||slot.width!==512||slot.height!==512) throw new Error(`${asset.slotId}: tree slot must be 512x512.`)
  return slot
}

async function downloadAndNormalize(asset:TreeAsset){
  const response=await fetch(asset.downloadUrl,{
    headers:{'User-Agent':'Human-Origins-specimen-media-import/1.0 (https://github.com/MehdiGhouryani/Human-Origins)'},
    signal:AbortSignal.timeout(30000)
  })
  if(!response.ok) throw new Error(`${asset.slotId}: source download returned HTTP ${response.status}.`)
  const finalUrl=new URL(response.url)
  if(finalUrl.hostname!=='upload.wikimedia.org') throw new Error(`${asset.slotId}: source redirected outside upload.wikimedia.org.`)
  const contentType=response.headers.get('content-type')??''
  if(!contentType.startsWith('image/')) throw new Error(`${asset.slotId}: source is not an image (${contentType}).`)
  const declared=Number(response.headers.get('content-length')??0)
  if(declared>MAX_SOURCE_BYTES) throw new Error(`${asset.slotId}: source exceeds the 20 MB safety limit.`)
  const source=Buffer.from(await response.arrayBuffer())
  if(source.byteLength===0||source.byteLength>MAX_SOURCE_BYTES) throw new Error(`${asset.slotId}: source is empty or exceeds the 20 MB safety limit.`)
  const metadata=await sharp(source,{limitInputPixels:100_000_000}).metadata()
  if(!metadata.width||!metadata.height||!['jpeg','png','webp'].includes(metadata.format??'')) throw new Error(`${asset.slotId}: unsupported or invalid source image.`)
  const normalized=await sharp(source,{limitInputPixels:100_000_000})
    .rotate().resize(512,512,{fit:'contain',background:BACKGROUND}).png({compressionLevel:9}).toBuffer()
  const normalizedMetadata=await sharp(normalized).metadata()
  if(normalizedMetadata.width!==512||normalizedMetadata.height!==512) throw new Error(`${asset.slotId}: square normalization failed.`)
  return {normalized,sha256:createHash('sha256').update(source).digest('hex')}
}

async function main(){
  const args=process.argv.slice(2)
  const value=(name:string)=>{const i=args.indexOf(name);return i>=0?args[i+1]:undefined}
  const write=args.includes('--write')
  if(write&&args.includes('--dry-run')) throw new Error('Choose either --write or --dry-run, not both.')
  const onlyValues:string[]=[]
  for(let i=0;i<args.length;i++) if(args[i]==='--only'&&args[i+1]) onlyValues.push(...args[i+1].split(','))
  const only=new Set(onlyValues)
  const manifestPath=value('--manifest')??'tools/images/tree-specimens.json'
  if(value('--db')) process.env.CMS_DB_PATH=value('--db')!
  if(value('--media-dir')) process.env.CMS_MEDIA_DIR=value('--media-dir')!
  const manifest=JSON.parse(await readFile(manifestPath,'utf8')) as {schemaVersion:number;assets:TreeAsset[]}
  if(manifest.schemaVersion!==1||!Array.isArray(manifest.assets)) throw new Error('Unsupported tree specimen manifest.')
  const selected=manifest.assets.filter(asset=>only.size===0||only.has(asset.slotId))
  if(selected.length===0) throw new Error('No manifest assets matched --only.')

  const report:{mode:string;validated:string[];created:{slotId:string;mediaId:string;status:string}[];skipped:{slotId:string;reason:string}[];errors:{slotId:string;error:string}[]}={
    mode:write?'write-draft':'dry-run',validated:[],created:[],skipped:[],errors:[]
  }
  let cms:CmsApi|undefined
  if(write){
    process.env.CMS_DB_PATH??='.cms-data/cms.sqlite'
    process.env.CMS_MEDIA_DIR??='.cms-data/media'
    const [store,db,assets]=await Promise.all([
      import('../../infrastructure/cms/store'),
      import('../../infrastructure/cms/db'),
      import('../../infrastructure/cms/assets')
    ])
    db.getDb()
    cms={listMedia:store.listMedia,createMedia:store.createMedia,processUploadedImage:assets.processUploadedImage,deleteProcessedImage:assets.deleteProcessedImage}
  }
  const existing=cms?.listMedia()??[]
  for(const asset of selected){
    try{
      const slot=validateAsset(asset)
      const occupied=existing.find(item=>String(item.slotId)===asset.slotId)
      if(occupied){
        report.skipped.push({slotId:asset.slotId,reason:`slot already has a ${occupied.status} media record; importer never overwrites`})
        continue
      }
      const downloaded=await downloadAndNormalize(asset)
      report.validated.push(asset.slotId)
      if(!write||!cms) continue
      const mediaId=`cms-media-${Date.now().toString(36)}-${randomBytes(4).toString('hex')}`
      const processed=await cms.processUploadedImage(mediaId,downloaded.normalized,{aspect:1})
      try{
        cms.createMedia({
          id:asMediaAssetId(mediaId),subjectId:asTaxonId(asset.taxonId),roles:[slot.role as MediaRole],kind:slot.kind as MediaKind,
          filePath:`/cms-media/${mediaId}`,width:processed.width,height:processed.height,variants:processed.variants,
          credit:`${asset.creator} via Wikimedia Commons (${asset.license})`,license:asset.license,
          sourceUrl:asset.sourcePageUrl,linkedSourceId:asSourceId(asset.sourceId),
          note:`${asset.note} License details: ${asset.licenseUrl} Source SHA-256: ${downloaded.sha256}. Image normalized to a 512x512 square frame using contain; source anatomy was not altered.`,
          alt:asset.alt,publicationStatus:'review-required',rightsStatus:'clear',isDefault:asset.isDefault,
          slotId:asMediaSlotId(asset.slotId),evidenceClass:slot.evidenceClass as MediaEvidenceClass,specimenRef:asset.specimenRef,
          assumptions:'',generator:null,review:null
        })
        report.created.push({slotId:asset.slotId,mediaId,status:'draft'})
      }catch(error){
        cms.deleteProcessedImage(mediaId)
        throw error
      }
    }catch(error){
      report.errors.push({slotId:asset.slotId,error:error instanceof Error?error.message:String(error)})
    }
  }
  process.stdout.write(JSON.stringify(report,null,2)+'\n')
  if(report.errors.length) process.exitCode=1
}

main().catch(error=>{
  process.stderr.write((error instanceof Error?error.stack:String(error))+'\n')
  process.exitCode=1
})
