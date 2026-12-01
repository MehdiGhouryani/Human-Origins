import {describe,expect,it} from 'vitest'
import {execFileSync} from 'node:child_process'
import {mkdtempSync,readFileSync,readdirSync,rmSync} from 'node:fs'
import {join,relative,sep} from 'node:path'

const root=process.cwd()

function listCss(directory:string):string[]{
  return readdirSync(directory,{withFileTypes:true})
    .sort((a,b)=>a.name.localeCompare(b.name))
    .flatMap(entry=>{
      const full=join(directory,entry.name)
      if(entry.isDirectory()) return listCss(full)
      return entry.isFile()&&entry.name.endsWith('.css')
        ?[relative(root,full).split(sep).join('/')]
        :[]
    })
}

describe('CSS audit stylesheet coverage',()=>{
  it('includes every CSS file under app/',()=>{
    const directory=mkdtempSync(join(root,'.tmp-human-origins-css-audit-'))
    const reportPath=join(directory,'audit-css.json')
    const reportArgument=relative(root,reportPath).split(sep).join('/')
    try{
      execFileSync(process.execPath,[join(root,'scripts/audit-css.mjs'),'--json',reportArgument],{cwd:root,stdio:'pipe'})
      const report=JSON.parse(readFileSync(reportPath,'utf8'))
      const expected=listCss(join(root,'app'))
      expect(expected.length).toBeGreaterThan(2)
      expect(Object.keys(report.stylesheets).sort()).toEqual(expected)
    }finally{
      rmSync(directory,{recursive:true,force:true})
    }
  })
})
