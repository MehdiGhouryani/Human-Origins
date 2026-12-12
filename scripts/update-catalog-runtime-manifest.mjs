import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {tmpdir} from 'node:os'
import {join} from 'node:path'

const root=process.cwd()
const output=mkdtempSync(join(tmpdir(),'human-origins-runtime-manifest-'))
try{
  const tsc=join(root,'node_modules/.bin/tsc')
  execFileSync(tsc,[
    'infrastructure/validation/fingerprint.ts',
    '--outDir',output,
    '--module','commonjs',
    '--target','ES2020',
    '--esModuleInterop',
    '--skipLibCheck'
  ],{cwd:root,stdio:'inherit'})
  const modulePath=join(output,'infrastructure/validation/fingerprint.js')
  const metadataText=execFileSync(process.execPath,[
    '-e',
    `const m=require(${JSON.stringify(modulePath)}).catalogRuntimeMetadata;console.log(JSON.stringify(m))`
  ],{cwd:root,encoding:'utf8'})
  const {release,schemaVersion,fingerprint}=JSON.parse(metadataText)
  const manifestPath=join(root,'public/assets/catalog-runtime-manifest.json')
  const manifest=JSON.parse(readFileSync(manifestPath,'utf8'))
  Object.assign(manifest,{release,schemaVersion,fingerprint})
  writeFileSync(manifestPath,JSON.stringify(manifest,null,2)+'\n')
  process.stdout.write(`Updated catalog runtime manifest for release ${release}; fingerprint ${fingerprint}.\n`)
}finally{
  rmSync(output,{recursive:true,force:true})
}
