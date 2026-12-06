import {execFileSync} from 'node:child_process'
import {existsSync,readdirSync} from 'node:fs'
import {join,relative} from 'node:path'

const root=process.cwd()
const roots=['scripts','tools']
const files=[]

function collect(directory){
  for(const entry of readdirSync(directory,{withFileTypes:true})){
    const full=join(directory,entry.name)
    if(entry.isDirectory()) collect(full)
    else if(entry.isFile() && /\\.(?:mjs|cjs|js)$/.test(entry.name)) files.push(full)
  }
}

for(const directory of roots){
  const full=join(root,directory)
  if(existsSync(full)) collect(full)
}
for(const entry of readdirSync(root,{withFileTypes:true})){
  if(entry.isFile() && /\\.(?:mjs|cjs)$/.test(entry.name)) files.push(join(root,entry.name))
}

const errors=[]
for(const file of files.sort()){
  try{
    execFileSync(process.execPath,['--check',file],{cwd:root,stdio:'pipe'})
  }catch(error){
    const detail=error.stderr?.toString().trim() || error.message
    errors.push(`${relative(root,file)}: ${detail}`)
  }
}

if(errors.length){
  for(const error of errors) console.error(`NODE SYNTAX ${error}`)
  process.exit(1)
}
console.log(`Node.js syntax check passed: ${files.length} JavaScript files checked.`)
