#!/usr/bin/env node
// Build review-only contact sheets and a SHA-256 manifest from Playwright visual candidates.
import sharp from 'sharp'
import {createHash} from 'node:crypto'
import {execSync} from 'node:child_process'
import {mkdirSync,readFileSync,statSync,writeFileSync} from 'node:fs'
import {join,resolve,dirname} from 'node:path'
import {devices} from '@playwright/test'

const args=process.argv.slice(2)
const option=(name,fallback)=>{
  const index=args.indexOf(name)
  return index<0?fallback:args[index+1]
}
const input=resolve(option('--input','tests/e2e/__screenshots__'))
const output=resolve(option('--out','visual-candidate-contacts'))
const names=[
  'about','compare-route','home-compare','home-evidence','home-journey',
  'home-migration','home-profile-sapiens','home-timeline','home-tree'
]
const projects=[
  {name:'desktop',viewport:{width:1440,height:900},browser:'Chromium'},
  {name:'phone',viewport:devices['Pixel 7'].viewport,browser:'Chromium'},
  {name:'iphone-se',viewport:devices['iPhone SE'].viewport,browser:'Chromium'},
  {name:'tablet',viewport:devices['iPad Mini'].viewport,browser:'Chromium'},
]
const cardWidth=360,cardHeight=466,thumbWidth=340,thumbHeight=410,gap=18,columns=3
const escapeXml=value=>String(value).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[char]))
const hash=buffer=>createHash('sha256').update(buffer).digest('hex')
const files=[]
mkdirSync(output,{recursive:true})

for(const project of projects){
  const cards=[]
  for(const name of names){
    const path=join(input,project.name,name+'.png')
    let buffer
    try{buffer=readFileSync(path)}catch{throw new Error('Missing visual candidate: '+path)}
    const meta=await sharp(buffer).metadata()
    const thumb=await sharp(buffer).rotate()
      .resize(thumbWidth,thumbHeight,{fit:'contain',background:'#0b1718'})
      .png().toBuffer()
    const label=Buffer.from(
      '<svg width="'+cardWidth+'" height="46" xmlns="http://www.w3.org/2000/svg">'+
      '<rect width="100%" height="100%" fill="#132326"/>'+
      '<text x="12" y="29" fill="#e8e5da" font-family="Arial,sans-serif" font-size="16">'+escapeXml(name)+'</text>'+
      '</svg>'
    )
    const card=await sharp({
      create:{width:cardWidth,height:cardHeight,channels:4,background:{r:11,g:23,b:25,alpha:1}}
    }).composite([
      {input:thumb,left:10,top:10},
      {input:label,left:0,top:cardHeight-46}
    ]).png().toBuffer()
    cards.push({input:card,left:(cards.length%columns)*(cardWidth+gap),top:Math.floor(cards.length/columns)*(cardHeight+gap)})
    files.push({
      project:project.name,name,path:project.name+'/'+name+'.png',
      width:meta.width??null,height:meta.height??null,sizeBytes:buffer.length,sha256:hash(buffer)
    })
  }
  const rows=Math.ceil(names.length/columns)
  const width=columns*cardWidth+(columns-1)*gap
  const height=rows*cardHeight+(rows-1)*gap
  const contact=join(output,project.name+'.png')
  await sharp({
    create:{width,height,channels:4,background:{r:5,g:13,b:15,alpha:1}}
  }).composite(cards).png().toFile(contact)
}

const commit=(()=>{try{return execSync('git rev-parse HEAD',{stdio:['ignore','pipe','ignore']}).toString().trim()}catch{return 'unknown'}})()
const manifest={
  schema:'human-origins-visual-candidates/1',
  status:'candidate-not-approved',
  createdAt:new Date().toISOString(),
  commit,
  browser:'Chromium (including iPhone SE and iPad Mini device emulation; not Safari/WebKit)',
  routes:names,
  projects:projects.map(project=>({name:project.name,viewport:project.viewport,browser:project.browser})),
  expectedSnapshotCount:names.length*projects.length,
  actualSnapshotCount:files.length,
  files,
  contactSheets:projects.map(project=>project.name+'.png')
}
writeFileSync(join(output,'manifest.json'),JSON.stringify(manifest,null,2)+'\n')
console.log('Generated '+files.length+' candidate screenshots across '+projects.length+' Chromium viewports.')
console.log('Contact sheets and SHA-256 manifest: '+output)
