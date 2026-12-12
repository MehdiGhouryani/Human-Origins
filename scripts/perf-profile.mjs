#!/usr/bin/env node
// Diagnostic companion to perf:baseline. CPU profiling runs separately so sampling overhead
// does not contaminate the Long Task / Long Animation Frame observations.
import {chromium} from '@playwright/test'
import {TraceMap,originalPositionFor,GREATEST_LOWER_BOUND} from '@jridgewell/trace-mapping'
import {execSync} from 'node:child_process'
import {mkdirSync,writeFileSync} from 'node:fs'
import {dirname} from 'node:path'
import {arch,cpus,platform} from 'node:os'

const opts={base:process.env.PERF_BASE_URL||'http://127.0.0.1:3000',runs:1,out:'performance-profile.json',only:null}
for(let i=2;i<process.argv.length;i++){
  const arg=process.argv[i]
  if(arg==='--base') opts.base=process.argv[++i]
  else if(arg==='--runs') opts.runs=Number(process.argv[++i])
  else if(arg==='--out') opts.out=process.argv[++i]
  else if(arg==='--only') opts.only=new Set(process.argv[++i].split(',').map(value=>value.trim()).filter(Boolean))
  else throw new Error('Unknown argument: '+arg)
}
if(!Number.isInteger(opts.runs)||opts.runs<1||opts.runs>3) throw new Error('--runs must be an integer from 1 to 3.')

const SCENARIOS=[
  {id:'home-mobile',path:'/',viewport:{width:390,height:844},mobile:true},
  {id:'home-desktop',path:'/',viewport:{width:1440,height:900},mobile:false},
  {id:'species-mobile',path:'/species/neanderthal',viewport:{width:390,height:844},mobile:true},
  {id:'evidence-desktop',path:'/?mode=evidence',viewport:{width:1440,height:900},mobile:false},
  {id:'compare-mobile',path:'/?mode=compare&cmp=sapiens,neanderthal',viewport:{width:390,height:844},mobile:true},
  {id:'migration-mobile',path:'/?mode=migration',viewport:{width:390,height:844},mobile:true},
]
const unknown=[...(opts.only??[])].filter(id=>!SCENARIOS.some(s=>s.id===id))
if(unknown.length) throw new Error('Unknown scenario(s): '+unknown.join(', '))

const INIT=[
  '(()=>{',
  '  const m=window.__perfProfile={longTasks:[],longFrames:[],observerSupport:[]};',
  '  const supports=PerformanceObserver.supportedEntryTypes||[];',
  '  const capture=(type,callback)=>{',
  '    if(!supports.includes(type)) return;',
  '    try{',
  '      const observer=new PerformanceObserver(list=>callback(list.getEntries()));',
  '      observer.observe({type,buffered:true});',
  '      m.observerSupport.push(type);',
  '    }catch(error){m[type+\"Error\"]=String(error)}',
  '  };',
  '  capture(\"longtask\",entries=>{',
  '    for(const entry of entries){',
  '      m.longTasks.push({',
  '        startTime:Math.round(entry.startTime*100)/100,',
  '        duration:Math.round(entry.duration*100)/100,',
  '        attribution:Array.from(entry.attribution||[]).map(item=>({',
  '          name:item.name||\"\",entryType:item.entryType||\"\",containerType:item.containerType||\"\",',
  '          containerName:item.containerName||\"\",containerId:item.containerId||\"\",containerSrc:item.containerSrc||\"\"',
  '        }))',
  '      });',
  '    }',
  '  });',
  '  capture(\"long-animation-frame\",entries=>{',
  '    for(const entry of entries){',
  '      const scripts=Array.from(entry.scripts||[]).map(item=>({',
  '        invoker:item.invoker||\"\",invokerType:item.invokerType||\"\",',
  '        sourceURL:item.sourceURL||\"\",sourceFunctionName:item.sourceFunctionName||\"\",',
  '        sourceCharPosition:Number.isFinite(item.sourceCharPosition)?item.sourceCharPosition:null,',
  '        executionStart:Math.round((item.executionStart||0)*100)/100,',
  '        duration:Math.round((item.duration||0)*100)/100,',
  '        forcedStyleAndLayoutDuration:Math.round((item.forcedStyleAndLayoutDuration||0)*100)/100',
  '      }));',
  '      m.longFrames.push({',
  '        startTime:Math.round(entry.startTime*100)/100,',
  '        duration:Math.round(entry.duration*100)/100,',
  '        blockingDuration:Math.round((entry.blockingDuration||0)*100)/100,',
  '        renderStart:Math.round((entry.renderStart||0)*100)/100,',
  '        styleAndLayoutStart:Math.round((entry.styleAndLayoutStart||0)*100)/100,',
  '        scripts',
  '      });',
  '    }',
  '  });',
  '})();'
].join('\n')

function gitCommit(){
  try{return execSync('git rev-parse HEAD',{stdio:['ignore','pipe','ignore']}).toString().trim()}
  catch{return 'unknown'}
}
const round=(value,places=2)=>Number(value.toFixed(places))
const fast4g={offline:false,latency:150,downloadThroughput:200000,uploadThroughput:93750,connectionType:'cellular4g'}

async function createPage(browser,scenario){
  const context=await browser.newContext({
    viewport:scenario.viewport,hasTouch:scenario.mobile,deviceScaleFactor:1,
    reducedMotion:'reduce'
  })
  const page=await context.newPage()
  const cdp=await context.newCDPSession(page)
  if(scenario.mobile){
    await cdp.send('Emulation.setCPUThrottlingRate',{rate:4})
    await cdp.send('Network.enable')
    await cdp.send('Network.emulateNetworkConditions',fast4g)
  }
  return {context,page,cdp}
}

async function runTimelineOnce(browser,scenario){
  const {context,page,cdp}=await createPage(browser,scenario)
  try{
    await context.addInitScript(INIT)
    await cdp.send('Debugger.enable')
    const parsedScripts=new Map()
    cdp.on('Debugger.scriptParsed',event=>{
      if(!event.url?.includes('/_next/static/chunks/')) return
      parsedScripts.set(event.url,{
        url:event.url,
        sourceMapURL:event.sourceMapURL||'',
        hash:event.hash||'',
        length:event.length??null,
        hasSourceURL:Boolean(event.hasSourceURL)
      })
    })
    const started=Date.now()
    await page.goto(opts.base+scenario.path,{waitUntil:'load',timeout:120000})
    await page.waitForTimeout(1500)
    const observed=await page.evaluate(()=>{
      const m=window.__perfProfile||{}
      const resources=performance.getEntriesByType('resource').map(item=>({
        path:(()=>{try{return new URL(item.name).pathname}catch{return item.name}})(),
        initiatorType:item.initiatorType||'',
        duration:Math.round(item.duration*100)/100,
        transferSize:item.transferSize||0,
        encodedBodySize:item.encodedBodySize||0,
        decodedBodySize:item.decodedBodySize||0
      }))
      return {
        observerSupport:m.observerSupport||[],
        observerErrors:{longtask:m.longtaskError||null,longAnimationFrame:m['long-animation-frameError']||null},
        longTasks:m.longTasks||[],
        longFrames:m.longFrames||[],
        resources
      }
    })
    const scriptMetadata=[...parsedScripts.values()].sort((a,b)=>a.url.localeCompare(b.url))
    const scriptResources=observed.resources.filter(item=>item.initiatorType==='script')
      .sort((a,b)=>b.transferSize-a.transferSize).slice(0,20)
    const longTasks=observed.longTasks.sort((a,b)=>b.duration-a.duration)
    const longFrames=observed.longFrames.sort((a,b)=>b.blockingDuration-a.blockingDuration||b.duration-a.duration)
    return {
      elapsedMs:Date.now()-started,
      taskCount:longTasks.length,
      blockingTimeMs:round(longTasks.reduce((sum,item)=>sum+Math.max(0,item.duration-50),0)),
      observerSupport:observed.observerSupport,
      observerErrors:observed.observerErrors,
      longTasks:longTasks.slice(0,20),
      longFrames:longFrames.slice(0,15),
      topScriptResources:scriptResources,
      scriptMetadata
    }
  }finally{
    await cdp.detach().catch(()=>undefined)
    await context.close()
  }
}

function summarizeCpuProfile(profile,rawMaps){
  const nodes=new Map((profile.nodes||[]).map(node=>[node.id,node]))
  const byFunction=new Map()
  const byScript=new Map()
  const bySource=new Map()
  const runtime={idleMs:0,programMs:0,garbageCollectionMs:0,nativeOtherMs:0}
  const sourceMaps=new Map()
  const mapErrors=[]
  for(const entry of rawMaps){
    if(!entry.map) continue
    try{sourceMaps.set(entry.url,new TraceMap(entry.map,entry.url))}
    catch(error){mapErrors.push({url:entry.url,error:String(error)})}
  }
  const samples=profile.samples||[]
  const deltas=profile.timeDeltas||[]
  for(let i=0;i<samples.length;i++){
    const node=nodes.get(samples[i])
    if(!node) continue
    const frame=node.callFrame||{}
    const url=frame.url||''
    const name=frame.functionName||'(anonymous)'
    const line=Number.isInteger(frame.lineNumber)?frame.lineNumber+1:null
    const column=Number.isInteger(frame.columnNumber)?frame.columnNumber+1:null
    const elapsed=Math.max(0,deltas[i]||0)/1000
    if(name==='(idle)'){runtime.idleMs+=elapsed;continue}
    if(name==='(program)'){runtime.programMs+=elapsed;continue}
    if(name==='(garbage collector)'){runtime.garbageCollectionMs+=elapsed;continue}
    if(!url){runtime.nativeOtherMs+=elapsed;continue}
    const functionKey=url+'|'+name+'|'+(line??'')+'|'+(column??'')
    const fn=byFunction.get(functionKey)||{url,functionName:name,line,column,samples:0,sampledMs:0}
    fn.samples++;fn.sampledMs+=elapsed;byFunction.set(functionKey,fn)
    const file=byScript.get(url)||{url,samples:0,sampledMs:0}
    file.samples++;file.sampledMs+=elapsed;byScript.set(url,file)

    const trace=sourceMaps.get(url)
    if(trace&&line!==null&&column!==null){
      try{
        const mapped=originalPositionFor(trace,{line,column:Math.max(0,column-1),bias:GREATEST_LOWER_BOUND})
        if(mapped.source&&mapped.line!==null){
          const sourceKey=mapped.source+'|'+(mapped.name||name)+'|'+mapped.line
          const source=bySource.get(sourceKey)||{
            source:mapped.source,name:mapped.name||name,line:mapped.line,column:mapped.column,
            generatedUrl:url,samples:0,sampledMs:0
          }
          source.samples++;source.sampledMs+=elapsed;bySource.set(sourceKey,source)
        }
      }catch(error){mapErrors.push({url,error:String(error)})}
    }
  }
  const sorted=map=>[...map.values()].map(item=>({...item,sampledMs:round(item.sampledMs)}))
    .sort((a,b)=>b.sampledMs-a.sampledMs)
  const applicationSampledMs=round([...byScript.values()].reduce((sum,item)=>sum+item.sampledMs,0))
  const loadedMaps=rawMaps.filter(entry=>entry.map)
  return {
    sampleCount:samples.length,
    sampledMs:round(deltas.reduce((sum,value)=>sum+Math.max(0,value),0)/1000),
    runtime:{
      idleMs:round(runtime.idleMs),
      programMs:round(runtime.programMs),
      garbageCollectionMs:round(runtime.garbageCollectionMs),
      nativeOtherMs:round(runtime.nativeOtherMs)
    },
    applicationSampledMs,
    sourceMaps:{
      discovered:rawMaps.length,
      loaded:loadedMaps.length,
      mappedScripts:sourceMaps.size,
      errors:mapErrors.slice(0,20),
      entries:rawMaps.map(entry=>({url:entry.url,sourceMapURL:entry.sourceMapURL,status:entry.status,sources:entry.map?.sources?.length??0}))
    },
    topOriginalSources:sorted(bySource).slice(0,35),
    topFunctions:sorted(byFunction).slice(0,35),
    topScripts:sorted(byScript).slice(0,15)
  }
}

async function runCpuProfileOnce(browser,scenario){
  const {context,page,cdp}=await createPage(browser,scenario)
  const parsedScripts=new Map()
  try{
    await cdp.send('Debugger.enable')
    cdp.on('Debugger.scriptParsed',event=>{
      if(!event.url?.includes('/_next/static/chunks/')) return
      parsedScripts.set(event.url,{
        url:event.url,
        sourceMapURL:event.sourceMapURL||'',
        hash:event.hash||'',
        length:event.length??null
      })
    })
    await cdp.send('Profiler.enable')
    await cdp.send('Profiler.setSamplingInterval',{interval:1000})
    await cdp.send('Profiler.start')
    await page.goto(opts.base+scenario.path,{waitUntil:'load',timeout:120000})
    await page.waitForTimeout(1500)
    const result=await cdp.send('Profiler.stop')
    const rawMaps=await page.evaluate(async scripts=>{
      const output=[]
      for(const script of scripts){
        if(!script.sourceMapURL){
          output.push({...script,status:'missing-url',map:null})
          continue
        }
        try{
          const mapUrl=new URL(script.sourceMapURL,script.url).toString()
          const response=await fetch(mapUrl,{credentials:'same-origin'})
          if(!response.ok) throw new Error('HTTP '+response.status)
          const map=await response.json()
          output.push({
            ...script,sourceMapURL:mapUrl,status:'loaded',
            map:{
              version:map.version,
              file:map.file,
              sourceRoot:map.sourceRoot,
              sources:map.sources,
              names:map.names,
              mappings:map.mappings
            }
          })
        }catch(error){
          output.push({...script,status:'fetch-error',map:null,error:String(error)})
        }
      }
      return output
    },[...parsedScripts.values()])
    return summarizeCpuProfile(result.profile,rawMaps)
  }finally{
    await cdp.send('Profiler.disable').catch(()=>undefined)
    await cdp.send('Debugger.disable').catch(()=>undefined)
    await cdp.detach().catch(()=>undefined)
    await context.close()
  }
}

const selected=SCENARIOS.filter(s=>!opts.only||opts.only.has(s.id))
const browser=await chromium.launch({executablePath:process.env.PW_CHROMIUM_PATH||undefined,headless:true})
const scenarios={}
try{
  for(const scenario of selected){
    const runs=[]
    for(let i=0;i<opts.runs;i++){
      const timeline=await runTimelineOnce(browser,scenario)
      runs.push({run:i+1,...timeline})
      console.log(scenario.id+' run '+(i+1)+': '+timeline.taskCount+' long tasks, '+timeline.blockingTimeMs+'ms blocking time, '+timeline.longFrames.length+' long animation frames')
    }
    const cpu=await runCpuProfileOnce(browser,scenario)
    scenarios[scenario.id]={path:scenario.path,viewport:scenario.viewport,runs,cpuProfile:cpu}
  }
}finally{
  await browser.close()
}

const report={
  schema:'performance-profile/1',
  createdAt:new Date().toISOString(),
  commit:gitCommit(),
  base:opts.base,
  runs:opts.runs,
  environment:{platform:platform(),arch:arch(),cpu:cpus()[0]?.model||'unknown',node:process.version},
  protocol:'Mobile scenarios use Chromium 390x844, CPU x4 and Fast 4G (150ms latency, 1.6Mbps down, 0.75Mbps up); desktop scenarios use Chromium 1440x900 without CPU/network throttling. Long Task/LAF capture and CPU sampling use separate page loads; CPU profile is diagnostic and must not be used as a TBT measurement.',
  scenarios
}
mkdirSync(dirname(opts.out),{recursive:true})
writeFileSync(opts.out,JSON.stringify(report,null,2)+'\n')
console.log('written '+opts.out)
