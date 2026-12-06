import {afterEach,describe,expect,it} from 'vitest'
import {DatabaseSync} from 'node:sqlite'
import {spawnSync} from 'node:child_process'
import {mkdtempSync,mkdirSync,existsSync,readFileSync,rmSync,writeFileSync,readdirSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'

const repoRoot=process.cwd()
const backupScript=resolve(repoRoot,'scripts/backup-cms.mjs')
const restoreScript=resolve(repoRoot,'scripts/restore-cms.mjs')
const fixtures:string[]=[]

function fixture(){
  const root=mkdtempSync(join(tmpdir(),'human-origins-cms-backup-'))
  fixtures.push(root)
  const dataDir=join(root,'.cms-data')
  const dbPath=join(dataDir,'cms.sqlite')
  const mediaDir=join(dataDir,'media')
  const mediaId='cms-media-backup-fixture'
  const mediaFile=join(mediaDir,mediaId,'thumbnail.webp')
  mkdirSync(join(mediaDir,mediaId),{recursive:true})
  const bytes=Buffer.from('fixture-webp-bytes')
  writeFileSync(mediaFile,bytes)
  const db=new DatabaseSync(dbPath)
  db.exec('CREATE TABLE media_assets(id TEXT PRIMARY KEY, variants TEXT NOT NULL)')
  db.prepare('INSERT INTO media_assets(id,variants) VALUES (?,?)').run(
    mediaId,
    JSON.stringify([{purpose:'thumbnail',src:`/cms-media/${mediaId}/thumbnail.webp`}]),
  )
  db.close()
  return {root,dbPath,mediaDir,mediaFile,mediaId,bytes}
}

function run(script:string,args:string[],cwd:string,env:Record<string,string>={}){
  return spawnSync(process.execPath,[script,...args],{
    cwd,
    env:{...process.env,CMS_DB_PATH:'',CMS_MEDIA_DIR:'',...env},
    encoding:'utf8',
  })
}

afterEach(()=>{
  for(const root of fixtures.splice(0)) rmSync(root,{recursive:true,force:true})
})

describe('CMS backup and restore scripts',()=>{
  it('creates a consistent backup and restores it into a new directory',()=>{
    const source=fixture()
    const backupDir=join(source.root,'backups','snapshot')
    const restoreDir=join(source.root,'restored')
    const backup=run(backupScript,[backupDir],source.root,{
      CMS_DB_PATH:source.dbPath,
      CMS_MEDIA_DIR:source.mediaDir,
    })
    expect(backup.status,backup.stderr||backup.stdout).toBe(0)
    expect(existsSync(join(backupDir,'cms.sqlite'))).toBe(true)
    expect(readFileSync(join(backupDir,'media',source.mediaId,'thumbnail.webp'))).toEqual(source.bytes)

    const restored=run(restoreScript,[backupDir,restoreDir],source.root)
    expect(restored.status,restored.stderr||restored.stdout).toBe(0)
    expect(readFileSync(join(restoreDir,'media',source.mediaId,'thumbnail.webp'))).toEqual(source.bytes)

    const db=new DatabaseSync(join(restoreDir,'cms.sqlite'),{readOnly:true})
    expect(Object.values(db.prepare('PRAGMA integrity_check').get()??{})[0]).toBe('ok')
    expect(db.prepare('SELECT id FROM media_assets').get()).toEqual({id:source.mediaId})
    db.close()
  })

  it('uses the persistent .cms-data defaults when path variables are blank',()=>{
    const source=fixture()
    const backupDir=join(source.root,'backups','blank-env')
    const backup=run(backupScript,[backupDir],source.root,{
      CMS_DB_PATH:'   ',
      CMS_MEDIA_DIR:'   ',
    })
    expect(backup.status,backup.stderr||backup.stdout).toBe(0)
    expect(existsSync(join(backupDir,'cms.sqlite'))).toBe(true)
    expect(existsSync(join(backupDir,'media',source.mediaId,'thumbnail.webp'))).toBe(true)
  })

  it('refuses an incomplete media backup and removes the temporary staging directory',()=>{
    const source=fixture()
    rmSync(source.mediaFile)
    const backupDir=join(source.root,'backups','incomplete')
    const backup=run(backupScript,[backupDir],source.root,{
      CMS_DB_PATH:source.dbPath,
      CMS_MEDIA_DIR:source.mediaDir,
    })
    expect(backup.status).not.toBe(0)
    expect(existsSync(backupDir)).toBe(false)
    const backupParent=join(source.root,'backups')
    expect(existsSync(backupParent)?readdirSync(backupParent):[]).toEqual([])
  })
})
