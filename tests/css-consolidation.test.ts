import {describe,expect,it} from 'vitest'
import {readdirSync,readFileSync} from 'node:fs'
import {join,relative,sep} from 'node:path'

const root=process.cwd()
const collectCss=(directory:string):string[]=>readdirSync(directory,{withFileTypes:true})
  .sort((a,b)=>a.name.localeCompare(b.name))
  .flatMap(entry=>{
    const full=join(directory,entry.name)
    if(entry.isDirectory()) return collectCss(full)
    return entry.isFile()&&entry.name.endsWith('.css')?[full]:[]
  })
const cssFiles=collectCss(join(root,'app')).map(path=>({path:relative(root,path).split(sep).join('/'),lines:readFileSync(path,'utf8').split('\n')}))
const topLevelRuleCount=(selector:string)=>cssFiles.reduce((count,file)=>count+file.lines.filter(line=>line===`${selector} {`).length,0)

describe('CSS base-rule consolidation',()=>{
  it.each([
    '.timebar',
    '.world',
    '.world:hover',
    '.inspector h2',
    '.inspector p',
    '.facts div',
    '.facts strong',
    '.cta',
    '.source-intel-card',
    '.evidence-head',
    '.evidence-head strong',
    '.evidence-head span',
  ])('keeps one top-level base rule for %s',selector=>{
    expect(topLevelRuleCount(selector)).toBe(1)
  })

const retiredClassParts=[
  ['cinematic','-bar'],['detail-close','-btn'],['detail-kind','-pill'],
  ['globe','-caption'],['globe','-controls'],['globe-empty','-state'],['globe','-stage'],['globe','-wrap'],
  ['map-filter','-label'],['map','-info'],['map-info','-icon'],['map','-toolbar'],['marker','-hit'],
  ['migration-context','-bar'],['migration-details','-area'],['mode-tab','-link'],['mode-toggle','-btn'],
  ['route','-card'],['route','-cards'],['route-cards','-label'],['route-cards','-section'],['route','-detail'],
  ['route-detail','-top'],['route-progress','-tag'],['site','-detail'],['site-detail','-top'],
  ['site-kind','-badge'],['site-temporal','-badge'],['story','-copy'],['story','-counter'],['story','-note'],
  ['story','-progress'],['temporal-mode','-header'],['temporal-mode','-switcher'],['timelapse','-badge'],
  ['trail','-explanation'],['unbounded-exclusion','-note'],['window','-explanation'],
]
const retiredClasses=retiredClassParts.map(parts=>parts.join(''))
const cssText=cssFiles.map(file=>file.lines.join('\n')).join('\n').replace(/\/\*[\s\S]*?\*\//g,' ')

  it.each(retiredClasses)('removes retired non-graph class %s from app stylesheets',className=>{
    const escaped=className.replace(/[.*+?^${}()|[\\]\\]/g,'\\    const escaped=className.replace(/[.*+?^${}()|[\\]\\\\]/g,'\\\\$&')
    expect(cssText).not.toMatch(new RegExp(`\\\\.${escaped}(?![\\\\w-])`))')
    expect(cssText).not.toMatch(new RegExp(`\\.${escaped}(?![\\w-])`))
  })

})
