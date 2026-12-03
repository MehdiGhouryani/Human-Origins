import {expect,test} from '@playwright/test'

// Candidate coverage for the nine primary product surfaces across all four Chromium viewports.
// The candidate workflow generates fresh PNGs as an artifact; it does not commit snapshots or enable a release gate.
const SHOTS=[
  ['about','/about'],
  ['compare-route','/compare?cmp=sapiens,neanderthal'],
  ['home-compare','/?mode=compare&cmp=sapiens,neanderthal,erectus'],
  ['home-evidence','/?mode=evidence'],
  ['home-journey','/?journey=1'],
  ['home-migration','/?mode=migration'],
  ['home-profile-sapiens','/?species=sapiens'],
  ['home-timeline','/?mode=timeline'],
  ['home-tree','/?mode=tree'],
] as const

for(const [name,path] of SHOTS){
  test(`visual: ${name}`,async({page})=>{
    await page.route(/^https?:\/\/(?!127\.0\.0\.1|localhost)/,route=>route.abort())
    await page.goto(path,{waitUntil:'networkidle'})
    await page.addStyleTag({content:'*,*::before,*::after{animation:none!important;transition:none!important}'})
    await page.waitForTimeout(400)
    await expect(page).toHaveScreenshot(`${name}.png`,{fullPage:true})
  })
}


import {createHash} from 'node:crypto'
import {mkdirSync,writeFileSync} from 'node:fs'
import {dirname,join} from 'node:path'

const FINGERPRINT_ROUTES=[
  {id:'home-tree',path:'/?mode=tree'},
  {id:'home-timeline',path:'/?mode=timeline'},
  {id:'home-migration',path:'/?mode=migration'},
  {id:'home-evidence',path:'/?mode=evidence'},
  {id:'home-compare',path:'/?mode=compare&cmp=sapiens,neanderthal'},
  {id:'about',path:'/about'},
  {id:'species-neanderthal',path:'/species/neanderthal'},
]
const FINGERPRINT_VIEWPORTS=[
  {id:'phone',width:390,height:844},
  {id:'tablet',width:768,height:1024},
  {id:'small-desktop',width:1024,height:900},
  {id:'desktop',width:1440,height:900},
]
const FINGERPRINT_EXCLUDED=['[class*="lineage"]','[class*="graph"]']
const FINGERPRINT_PROPERTIES=[
  'display','position','visibility','opacity','box-sizing','width','height','min-width','max-width','min-height','max-height',
  'margin-top','margin-right','margin-bottom','margin-left','padding-top','padding-right','padding-bottom','padding-left',
  'color','background-color','font-family','font-size','font-weight','font-style','line-height','letter-spacing','text-align',
  'text-transform','white-space','overflow-x','overflow-y','border-top-width','border-right-width','border-bottom-width',
  'border-left-width','border-top-style','border-right-style','border-bottom-style','border-left-style','border-top-color',
  'border-right-color','border-bottom-color','border-left-color','border-radius','box-shadow','z-index','cursor',
  'align-items','align-content','justify-content','flex-direction','flex-wrap','gap','grid-template-columns','grid-template-rows',
  'object-fit','object-position','transform','outline-style','outline-width','outline-color',
]
const FINGERPRINT_PSEUDO_PROPERTIES=['content','display','position','color','background-color','width','height','border-color','border-width']

test('visual: computed-style fingerprint baseline',async({page},testInfo)=>{
  if(testInfo.project.name!=='desktop') test.skip()
  await page.route(/^https?:\/\/(?!127\.0\.0\.1|localhost)/,route=>route.abort())
  const scenarios:Record<string,{route:string;viewport:{id:string;width:number;height:number};nodes:number;title:string;sha256:string;fingerprint:unknown[]} >={}
  for(const route of FINGERPRINT_ROUTES){
    for(const viewport of FINGERPRINT_VIEWPORTS){
      await page.setViewportSize({width:viewport.width,height:viewport.height})
      await page.goto(route.path,{waitUntil:'networkidle',timeout:120000})
      await page.evaluate(async()=>{if(document.fonts?.ready) await document.fonts.ready})
      await page.waitForTimeout(150)
      const result=await page.evaluate(({excluded,properties,pseudoProperties})=>{
        const compactStyle=(style:CSSStyleDeclaration,keys:string[])=>Object.fromEntries(keys.map(property=>[property,style.getPropertyValue(property)]))
        const isExcluded=(element:Element)=>excluded.some(selector=>Boolean(element.closest(selector)))
        const pathOf=(element:Element)=>{
          const parts=[]
          let current:Element|null=element
          while(current&&current!==document.body){
            let part=current.tagName.toLowerCase()
            if(current.id) part+='#'+current.id
            if(current.classList?.length) part+='.'+[...current.classList].sort().join('.')
            const parent:Element|null=current.parentElement
            const index=parent?Array.prototype.indexOf.call(parent.children,current):0
            part+=':nth('+index+')'
            parts.unshift(part)
            current=parent
          }
          return 'body>'+parts.join('>')
        }
        const candidates=[...document.querySelectorAll('body *')].filter((element:Element)=>
          !isExcluded(element)&&(element.id||element.classList?.length||element.matches('a,button,input,select,textarea,summary,svg,details,h1,h2,h3,main,header,footer,nav,section,article')),
        )
        const nodes=candidates.map((element:Element)=>{
          const style=getComputedStyle(element)
          return {
            path:pathOf(element),
            tag:element.tagName.toLowerCase(),
            id:element.id||'',
            classes:[...element.classList].sort(),
            style:compactStyle(style,properties),
            before:compactStyle(getComputedStyle(element,'::before'),pseudoProperties),
            after:compactStyle(getComputedStyle(element,'::after'),pseudoProperties),
          }
        }).sort((a,b)=>a.path.localeCompare(b.path))
        return {title:document.title,nodeCount:nodes.length,nodes}
      },{excluded:FINGERPRINT_EXCLUDED,properties:FINGERPRINT_PROPERTIES,pseudoProperties:FINGERPRINT_PSEUDO_PROPERTIES})
      const serialized=JSON.stringify(result.nodes)
      scenarios[route.id+':'+viewport.id]={
        route:route.path,viewport,nodes:result.nodeCount,title:result.title,
        sha256:createHash('sha256').update(serialized).digest('hex'),
        fingerprint:result.nodes,
      }
      console.log('[css-fingerprint] '+route.id+' '+viewport.id+': '+result.nodeCount+' nodes')
    }
  }
  const report={
    schema:'css-computed-fingerprint/1',
    createdAt:new Date().toISOString(),
    commit:process.env.GITHUB_SHA||'local',
    browser:'Chromium',
    excluded:FINGERPRINT_EXCLUDED,
    properties:FINGERPRINT_PROPERTIES,
    pseudoProperties:FINGERPRINT_PSEUDO_PROPERTIES,
    scenarios,
  }
  const outputDir=process.env.RUNNER_TEMP
    ?join(process.env.RUNNER_TEMP,'human-origins-css-fingerprint')
    :dirname(testInfo.outputPath('css-fingerprint.json'))
  mkdirSync(outputDir,{recursive:true})
  writeFileSync(join(outputDir,'css-fingerprint.json'),JSON.stringify(report,null,2)+'\n')
})
