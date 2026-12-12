import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {describe,expect,it} from 'vitest'

type Rect={x:number;y:number;width:number;height:number}
type Scenario={
  mobile:boolean
  path:string
  viewport:{width:number;height:number}
  ttfb:number
  fcp:number
  lcp:number
  cls:number
  tbt:number
  inp:number|null
  dom:number
  controlsAboveFold:number
  controlsNonGraph:number
  requests:number
  bytes:Record<'document'|'script'|'stylesheet'|'image'|'font'|'other'|'total',number>
  scriptResources:{path:string;bytes:number}[]
  lcpRuns:number[]
  tbtRuns:number[]
  clsEntries:{value:number;startTime:number;run:number;sources:{className:string|null;previousRect:Rect|null;currentRect:Rect|null}[]}[]
}
type Baseline={
  schema:string
  createdAt:string
  commit:string
  base:string
  runs:number
  environment:{platform:string;arch:string;cpu:string;node:string}
  protocol:{mobile:string;desktop:string;metrics:string;controls:string}
  scenarios:Record<string,Scenario>
}

const baseline=JSON.parse(readFileSync(join(process.cwd(),'tests/perf/baseline.json'),'utf8')) as Baseline
const previous=JSON.parse(readFileSync(join(process.cwd(),'tests/perf/baseline-before-cls-fix-2026-12-03.json'),'utf8')) as Baseline
const scenarioIds=[
  'about-mobile',
  'compare-mobile',
  'evidence-desktop',
  'home-desktop',
  'home-mobile',
  'migration-mobile',
  'species-desktop',
  'species-mobile',
] as const
const nonGraphMobile=['about-mobile','compare-mobile','migration-mobile'] as const

describe('tracked performance baseline',()=>{
  it('records a versioned five-run measurement tied to its source commit and environment',()=>{
    expect(baseline.schema).toBe('perf-baseline/1')
    expect(Number.isFinite(Date.parse(baseline.createdAt))).toBe(true)
    expect(baseline.commit).toMatch(/^[a-f0-9]{40}$/)
    expect(baseline.runs).toBe(5)
    expect(baseline.environment.platform).toBeTruthy()
    expect(baseline.environment.arch).toBeTruthy()
    expect(baseline.environment.cpu).toBeTruthy()
    expect(baseline.environment.node).toMatch(/^v\d+\./)
    expect(baseline.protocol.mobile).toContain('CPU x4')
    expect(baseline.protocol.mobile).toContain('Fast 4G')
    expect(baseline.protocol.desktop).toContain('1440x900')
  })

  it('contains all eight approved routes and five raw LCP/TBT samples per route',()=>{
    expect(Object.keys(baseline.scenarios).sort()).toEqual([...scenarioIds].sort())
    for(const [id,scenario] of Object.entries(baseline.scenarios)){
      expect(scenario.viewport.width,id).toBe(scenario.mobile?390:1440)
      expect(scenario.viewport.height,id).toBe(scenario.mobile?844:900)
      expect(scenario.lcpRuns,id).toHaveLength(baseline.runs)
      expect(scenario.tbtRuns,id).toHaveLength(baseline.runs)
      expect(scenario.lcpRuns.every(Number.isFinite),id).toBe(true)
      expect(scenario.tbtRuns.every(Number.isFinite),id).toBe(true)
      expect(scenario.scriptResources.length,id).toBeGreaterThan(0)
      expect(scenario.scriptResources.every(resource=>
        resource.path.startsWith('/_next/static/chunks/')&&Number.isFinite(resource.bytes)
      ),id).toBe(true)
      expect(scenario.scriptResources.reduce((sum,resource)=>sum+resource.bytes,0),id).toBe(scenario.bytes.script)
      expect(Array.isArray(scenario.clsEntries),id).toBe(true)
      expect(scenario.clsEntries.every(entry=>
        entry.run>=1&&entry.run<=baseline.runs&&Number.isFinite(entry.value)&&
        entry.sources.length>0&&entry.sources.every(source=>source.previousRect!==null&&source.currentRect!==null)
      ),id).toBe(true)
      for(const metric of ['ttfb','fcp','lcp','cls','tbt','dom','controlsAboveFold','controlsNonGraph','requests'] as const){
        expect(Number.isFinite(scenario[metric]),`${id}.${metric}`).toBe(true)
      }
      expect(scenario.inp===null||Number.isFinite(scenario.inp),`${id}.inp`).toBe(true)
      const resourceBytes=scenario.bytes.document+scenario.bytes.script+scenario.bytes.stylesheet+
        scenario.bytes.image+scenario.bytes.font+scenario.bytes.other
      // Each resource bucket and the total are medians calculated independently; medians are not additive.
      expect(Math.abs(scenario.bytes.total-resourceBytes),`${id}.bytes.total median delta`)
        .toBeLessThanOrEqual(Math.ceil(scenario.bytes.total*0.01))
    }
  })

  it('meets the current HTML and non-graph mobile TBT budgets',()=>{
    for(const [id,scenario] of Object.entries(baseline.scenarios)){
      expect(scenario.bytes.document,`${id}.document`).toBeLessThan(150*1024)
    }
    // Home and species contain the frozen evolutionary graph; their TBT budgets remain outside this phase.
    for(const id of nonGraphMobile){
      expect(baseline.scenarios[id].mobile,`${id}.mobile`).toBe(true)
      expect(baseline.scenarios[id].tbt,`${id}.tbt`).toBeLessThan(200)
    }
  })

  it('does not increase font transfer against the tracked reference',()=>{
    for(const id of scenarioIds){
      expect(baseline.scenarios[id].bytes.font,`${id}.font`)
        .toBeLessThanOrEqual(previous.scenarios[id].bytes.font)
    }
  })
})
