import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {describe,expect,it} from 'vitest'

const baseline=JSON.parse(readFileSync(join(process.cwd(),'tests/perf/react-flight.json'),'utf8'))

describe('tracked initial React Flight budgets',()=>{
  it('records a measured production build and both approved routes',()=>{
    expect(baseline.schema).toBe('react-flight-initial-document/1')
    expect(baseline.commit).toMatch(/^[a-f0-9]{40}$/)
    expect(Number.isFinite(Date.parse(baseline.createdAt))).toBe(true)
    expect(baseline.scenarios.map(scenario=>scenario.id).sort())
      .toEqual(['home','species-neanderthal'])
  })

  it('keeps the initial Home and Species Flight models within their raw-byte budgets',()=>{
    const budgets=new Map([['home',160*1024],['species-neanderthal',120*1024]])
    for(const scenario of baseline.scenarios){
      const budget=budgets.get(scenario.id)
      expect(budget,scenario.id).toBeDefined()
      expect(scenario.status,scenario.id).toBe(200)
      expect(scenario.flight.chunkCount,scenario.id).toBeGreaterThan(0)
      expect(scenario.flight.budgetBytes,scenario.id).toBe(budget)
      expect(scenario.flight.withinBudget,scenario.id).toBe(true)
      expect(scenario.flight.rawBytes,scenario.id).toBeLessThanOrEqual(scenario.flight.budgetBytes)
    }
  })
})
