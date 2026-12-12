import {slotAspect,type MediaSlotDefinition} from '../../domain/media-slots'
import {needsCrop} from './handoff'

export type LicensedAssetRecord={slotId:string;taxonId:string;title:string;sourceUrl:string;downloadUrl:string;expectedWidth:number;expectedHeight:number;creator:string;credit:string;license:string;licenseUrl:string;specimenRef:string;alt:string;note:string}

const LICENSE_URLS:Readonly<Record<string,string>>={
  'CC0 1.0':'https://creativecommons.org/publicdomain/zero/1.0/',
  'CC BY 4.0':'https://creativecommons.org/licenses/by/4.0/',
  'CC BY-SA 3.0':'https://creativecommons.org/licenses/by-sa/3.0/',
  'CC BY-SA 4.0':'https://creativecommons.org/licenses/by-sa/4.0/',
}

export function validateLicensedAssetRecord(asset:LicensedAssetRecord,slot:MediaSlotDefinition|undefined):string[]{
  const errors:string[]=[]
  const add=(message:string)=>errors.push(message)
  if(!slot){add('unknown slot '+asset.slotId);return errors}
  if(String(slot.id)!==asset.slotId)add('slot id does not match the resolved slot')
  if(slot.taxonId===null||String(slot.taxonId)!==asset.taxonId)add('taxon does not match the slot')
  if(!slot.applicable||slot.holdReason)add('slot is closed')
  if(slot.evidenceClass!=='C'||slot.kind!=='specimen-photo')add('licensed artefact importer only accepts class-C specimen-photo slots')
  if(slot.series!=='L2')add('this importer currently accepts key-tool L2 slots only')
  if(!asset.sourceUrl.startsWith('https://commons.wikimedia.org/wiki/File:'))add('source URL must be a Wikimedia Commons file page')
  if(!asset.downloadUrl.startsWith('https://upload.wikimedia.org/wikipedia/commons/'))add('download URL must be a direct Wikimedia Commons original')
  if(!LICENSE_URLS[asset.license]||LICENSE_URLS[asset.license]!==asset.licenseUrl)add('licence and licence URL are not an approved matching pair')
  if(!asset.creator.trim()||!asset.credit.includes(asset.creator)||!asset.credit.includes('Wikimedia Commons'))add('credit must identify the creator and Wikimedia Commons')
  if(!asset.title.trim()||!asset.specimenRef.trim()||!asset.alt.trim()||!asset.note.trim())add('title, specimen reference, alt text and note are required')
  if(!Number.isInteger(asset.expectedWidth)||!Number.isInteger(asset.expectedHeight)||asset.expectedWidth<1||asset.expectedHeight<1)add('expected image dimensions must be positive integers')
  const aspect=slotAspect(slot)
  if(aspect&&needsCrop(asset.expectedWidth,asset.expectedHeight,aspect))add('source aspect ratio would require a crop greater than 2%; do not import this image into this slot')
  if(slot.width&&asset.expectedWidth<slot.width*0.9)add('source image is too narrow for the slot target')
  return errors
}
