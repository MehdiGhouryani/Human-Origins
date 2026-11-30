#!/usr/bin/env node
// Read-only phase 7.3 diagnostic: measure the real, normalized client bootstrap by top-level field.
// No files are written and no thresholds are imposed; this establishes evidence before data is moved.
import {execFileSync} from 'node:child_process'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {tscBin} from './lib/tsc-bin.mjs'

const root=process.cwd()
const out=mkdtempSync(join(tmpdir(),'human-origins-bootstrap-payload-'))
try{
  execFileSync(process.execPath,[tscBin,'scripts/audit-bootstrap-payload-entry.ts','--outDir',out,'--module','commonjs','--target','ES2020','--esModuleInterop','--skipLibCheck','--strict'],{cwd:root,stdio:'inherit'})
  const nodeOptions=[process.env.NODE_OPTIONS,'--conditions=react-server'].filter(Boolean).join(' ')
  execFileSync(process.execPath,[join(out,'scripts/audit-bootstrap-payload-entry.js')],{
    cwd:root,
    stdio:'inherit',
    env:{...process.env,NODE_OPTIONS:nodeOptions,NODE_PATH:join(root,'node_modules')},
  })
}finally{
  rmSync(out,{recursive:true,force:true})
}
