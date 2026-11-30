#!/usr/bin/env node
// Read-only phase 7.3 diagnostic. Pass --json <path> to save a machine-readable report.
import {execFileSync} from 'node:child_process'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import {tscBin} from './lib/tsc-bin.mjs'

const root=process.cwd()
let jsonOut=null
for(let i=2;i<process.argv.length;i++){
  const arg=process.argv[i]
  if(arg==='--json') jsonOut=process.argv[++i]
  else throw new Error(`Unknown argument: ${arg}`)
}
if(jsonOut!==null&&!jsonOut) throw new Error('--json requires a file path.')

const out=mkdtempSync(join(tmpdir(),'human-origins-bootstrap-payload-'))
try{
  execFileSync(process.execPath,[tscBin,'scripts/audit-bootstrap-payload-entry.ts','--outDir',out,'--module','commonjs','--target','ES2020','--esModuleInterop','--skipLibCheck','--strict'],{cwd:root,stdio:'inherit'})
  const nodeOptions=[process.env.NODE_OPTIONS,'--conditions=react-server'].filter(Boolean).join(' ')
  execFileSync(process.execPath,[join(out,'scripts/audit-bootstrap-payload-entry.js')],{
    cwd:root,
    stdio:'inherit',
    env:{
      ...process.env,
      NODE_OPTIONS:nodeOptions,
      NODE_PATH:join(root,'node_modules'),
      ...(jsonOut?{BOOTSTRAP_PAYLOAD_OUT:resolve(root,jsonOut)}:{}),
    },
  })
}finally{
  rmSync(out,{recursive:true,force:true})
}
