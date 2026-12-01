#!/usr/bin/env node
import {readFileSync,writeFileSync} from 'node:fs'

const files=process.argv.slice(2)
if(!files.length) throw new Error('Provide one or more npm audit JSON file paths.')

function readAudit(file){
  try{
    const report=JSON.parse(readFileSync(file,'utf8'))
    const vulnerabilities=report.vulnerabilities??{}
    const findings=Object.entries(vulnerabilities).map(([name,item])=>({
      package:name,
      severity:item.severity??'unknown',
      direct:Boolean(item.isDirect),
      range:item.range??null,
      fixAvailable:item.fixAvailable??false,
      nodes:item.nodes??[],
      via:(item.via??[]).map(entry=>{
        if(typeof entry==='string') return {dependency:entry}
        return {
          dependency:entry.name??null,
          title:entry.title??null,
          url:entry.url??null,
          severity:entry.severity??null,
          range:entry.range??null,
          cwe:entry.cwe??[],
          cvss:entry.cvss?.score??null,
        }
      })
    }))
    return {
      file,
      error:report.error?{
        code:report.error.code??null,
        summary:report.error.summary??null,
        detail:report.error.detail??null,
      }:null,
      counts:report.metadata?.vulnerabilities??null,
      findings
    }
  }catch(error){
    return {file,error:{message:String(error)},counts:null,findings:[]}
  }
}

const reports=files.map(readAudit)
const summary={
  schema:'human-origins-dependency-audit/1',
  createdAt:new Date().toISOString(),
  policy:'Report only. No packages are installed, upgraded, removed or remediated by this workflow.',
  reports
}
const out=process.env.AUDIT_SUMMARY_OUT
if(out) writeFileSync(out,JSON.stringify(summary,null,2)+'\n')
console.log(JSON.stringify(summary,null,2))
