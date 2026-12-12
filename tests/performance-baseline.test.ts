import {describe,expect,it} from 'vitest'
import {readFileSync} from 'node:fs'
import {resolve} from 'node:path'

type Scenario={
  path:string
  tbt:number
  tbtRuns:number[]
  lcp:number
  lcpRuns:number[]
  cls:number
  clsEntries?:Array<{value:number;sources?:Array<{className:string|null}>}>
  bytes:{total:number}
}
type Report={
  schema:string
  createdAt:string
  commit:string
  runs:number
  environment:{platform:string;arch:string;cpu:string;node:string}
  scenarios:Record<string,Scenario>
}

const report=JSON.parse(readFileSync(resolve(process.cwd(),'tests/perf/baseline.json'),'utf8')) as Report
const median=(values:number[])=>{
  const sorted=[...values].sort((a,b)=>a-b)
  const middle=Math.floor(sorted.length/2)
  return sorted.length%2?sorted[middle]:(sorted[middle-1]+sorted[middle])/2
}

describe('tests/perf/baseline.json',()=>{
  it('records an exact source commit and its measurement environment',()=>{
    expect(report.schema).toBe('perf-baseline/1')
    expect(report.commit).toMatch(/^[a-f0-9]{40}$/)
    expect(Number.isNaN(Date.parse(report.createdAt))).toBe(false)
    expect(report.runs).toBe(5)
    expect(report.environment.node).toMatch(/^v\d+\.\d+\.\d+$/)
    expect(report.environment.cpu.length).toBeGreaterThan(0)
  })

  it('keeps all required scenarios and internally consistent medians',()=>{
    const expected=[
      'about-mobile',
      'compare-mobile',
      'evidence-desktop',
      'home-desktop',
      'home-mobile',
      'migration-mobile',
      'species-desktop',
      'species-mobile',
    ]
    expect(Object.keys(report.scenarios).sort()).toEqual(expected)

    for(const [name,scenario] of Object.entries(report.scenarios)){
      expect(scenario.path.startsWith('/'), name).toBe(true)
      expect(scenario.tbtRuns, name).toHaveLength(report.runs)
      expect(scenario.lcpRuns, name).toHaveLength(report.runs)
      expect(scenario.tbt, name).toBe(median(scenario.tbtRuns))
      expect(scenario.lcp, name).toBe(median(scenario.lcpRuns))
      expect(scenario.cls, name).toBeGreaterThanOrEqual(0)
      expect(scenario.bytes.total, name).toBeGreaterThan(0)
    }
  })

  it('keeps the migration map within the layout-shift budget',()=>{
    const migration=report.scenarios['migration-mobile']
    expect(migration.cls).toBeLessThan(0.01)
    expect(
      (migration.clsEntries??[]).some(entry=>
        entry.value>=0.01&&entry.sources?.some(source=>source.className==='atlas-bottom'),
      ),
    ).toBe(false)
  })

  it('keeps non-graph mobile routes below the phase 7 TBT budget',()=>{
    // Home and species contain the owner-frozen evolutionary graph; their TBT is recorded
    // for visibility but is not a release gate until graph work is explicitly reopened.
    for(const name of ['about-mobile','compare-mobile','migration-mobile']){
      expect(report.scenarios[name].tbt, name).toBeLessThan(200)
    }
    expect(report.scenarios['home-mobile'].tbt).toBeGreaterThanOrEqual(200)
    expect(report.scenarios['species-mobile'].tbt).toBeLessThan(200)
  })
})
