#!/usr/bin/env node
// Measures the initial React Flight model embedded in production App Router HTML.
// This is a diagnostic, not an HTTP transfer-size or subsequent-navigation measurement.
import {chromium} from '@playwright/test'
import {execSync} from 'node:child_process'
import {mkdirSync,writeFileSync} from 'node:fs'
import {dirname,resolve} from 'node:path'
import {gzipSync} from 'node:zlib'
import {extractInitialFlight} from './lib/react-flight.mjs'

const options={base:process.env.PERF_BASE_URL||'http://127.0.0.1:3000',out:null,enforce:false}
for(let index=2;index<process.argv.length;index++){
  const argument=process.argv[index]
  if(argument==='--base') options.base=process.argv[++index]
  else if(argument==='--out') options.out=process.argv[++index]
  else if(argument==='--enforce') options.enforce=true
  else throw new Error('Unknown argument: '+argument)
}
if(!options.base||!options.base.startsWith('http')) throw new Error('--base must be an HTTP(S) URL.')

const routes=[
  {id:'home',path:'/',budgetBytes:160*1024},
  {id:'species-neanderthal',path:'/species/neanderthal',budgetBytes:120*1024},
]
const gitCommit=()=>{
  try{return execSync('git rev-parse HEAD',{stdio:['ignore','pipe','ignore']}).toString().trim()}
  catch{return process.env.GITHUB_SHA??'unknown'}
}
const browser=await chromium.launch({executablePath:process.env.PW_CHROMIUM_PATH||undefined,headless:true})
const scenarios=[]
try{
  for(const route of routes){
    const page=await browser.newPage({viewport:{width:1440,height:900}})
    try{
      const response=await page.goto(new URL(route.path,options.base).toString(),{waitUntil:'load',timeout:120000})
      if(!response) throw new Error(`No document response for ${route.id}.`)
      if(response.status()!==200) throw new Error(`${route.id} returned HTTP ${response.status()}.`)
      const html=await response.text()
      const flight=extractInitialFlight(html)
      if(flight.chunkCount===0) throw new Error(`No initial React Flight chunks were found for ${route.id}; the measurement would be misleading.`)
      const htmlBytes=Buffer.from(html,'utf8')
      const result={
        id:route.id,
        path:route.path,
        status:response.status(),
        contentEncoding:response.headers()['content-encoding']??'identity',
        flight:{
          chunkCount:flight.chunkCount,
          rawBytes:flight.rawBytes,
          standaloneGzipBytes:flight.standaloneGzipBytes,
          budgetBytes:route.budgetBytes,
          withinBudget:flight.rawBytes<=route.budgetBytes,
        },
        html:{
          decodedBytes:htmlBytes.byteLength,
          standaloneGzipBytes:gzipSync(htmlBytes).byteLength,
        },
      }
      scenarios.push(result)
      const status=result.flight.withinBudget?'within budget':'over budget'
      console.log(`${route.id}: ${flight.rawBytes} / ${route.budgetBytes} Flight bytes (${status}); ${htmlBytes.byteLength} decoded HTML bytes; ${flight.chunkCount} Flight chunks`)
    }finally{
      await page.close()
    }
  }
}finally{
  await browser.close()
}

const report={
  schema:'react-flight-initial-document/1',
  createdAt:new Date().toISOString(),
  commit:gitCommit(),
  base:options.base,
  measurement:'Concatenated UTF-8 bytes from initial type-1 self.__next_f.push chunks embedded in the document HTML. This is not compressed HTTP transfer size and excludes later RSC navigation requests.',
  scenarios,
}
const output=JSON.stringify(report,null,2)+'\n'
if(options.out){
  const target=resolve(options.out)
  mkdirSync(dirname(target),{recursive:true})
  writeFileSync(target,output)
  console.log('written '+target)
}else{
  console.log(output)
}

const violations=scenarios.filter(scenario=>!scenario.flight.withinBudget)
if(options.enforce&&violations.length){
  console.error('React Flight budget exceeded: '+violations.map(item=>item.id+' '+item.flight.rawBytes+'/'+item.flight.budgetBytes+' bytes').join(', '))
  process.exitCode=1
}
