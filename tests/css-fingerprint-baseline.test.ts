import {describe,expect,it} from 'vitest'
import {readFileSync} from 'node:fs'
import {resolve} from 'node:path'

type Scenario={nodes:number;sha256:string}
type Baseline={
  schema:string
  createdAt:string
  sourceCommit:string
  artifactSha256:string
  browser:string
  routes:string[]
  viewports:string[]
  excluded:string[]
  scenarioCount:number
  styledNodeCount:number
  scenarios:Record<string,Scenario>
}

const baseline=JSON.parse(readFileSync(resolve(process.cwd(),'tests/e2e/css-fingerprint-baseline.json'),'utf8')) as Baseline

describe('tests/e2e/css-fingerprint-baseline.json',()=>{
  it('pins a complete Chromium non-graph style baseline',()=>{
    expect(baseline.schema).toBe('css-computed-fingerprint-baseline/1')
    expect(baseline.sourceCommit).toMatch(/^[a-f0-9]{40}$/)
    expect(baseline.artifactSha256).toMatch(/^[a-f0-9]{64}$/)
    expect(baseline.browser).toBe('Chromium')
    expect(baseline.excluded).toEqual(['[class*="lineage"]','[class*="graph"]'])
    expect(Number.isNaN(Date.parse(baseline.createdAt))).toBe(false)
  })

  it('covers every approved route at every responsive viewport',()=>{
    const expected=baseline.routes.flatMap(route=>
      baseline.viewports.map(viewport=>route+':'+viewport),
    ).sort()
    expect(Object.keys(baseline.scenarios).sort()).toEqual(expected)
    expect(baseline.scenarioCount).toBe(expected.length)
    for(const [key,scenario] of Object.entries(baseline.scenarios)){
      expect(scenario.nodes,key).toBeGreaterThan(0)
      expect(scenario.sha256,key).toMatch(/^[a-f0-9]{64}$/)
    }
    expect(Object.values(baseline.scenarios).reduce((sum,scenario)=>sum+scenario.nodes,0)).toBe(baseline.styledNodeCount)
  })
})
