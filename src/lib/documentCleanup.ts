import { createCipheriv,createDecipheriv,randomBytes,randomUUID } from 'node:crypto'
import { unlink } from 'node:fs/promises'
import type { Prisma,PrismaClient } from '@prisma/client'
import { deleteCloudinaryResource } from './cloudinary.ts'
import { deleteDropboxFile,getDropboxSettings } from './dropbox.ts'
import { boundLocalCleanupPath,boundLocalCleanupStorage } from './documentCleanupLocal.ts'

type Target={kind:'cloudinary';id:string;resourceType:'raw'|'image';authenticated:boolean}|{kind:'dropbox';id:string;accessToken:string}|{kind:'local';id:string;storage:string}
type Document={publicId?:string|null;fileType?:string|null;storageProvider?:string|null;storageId?:string|null;storagePath?:string|null;dropboxStorageId?:string|null;dropboxPath?:string|null}
function key(){const raw=process.env.DOCUMENT_CLEANUP_ENCRYPTION_KEY||'',value=Buffer.from(raw,'base64');if(value.length!==32||value.toString('base64')!==raw)throw new Error('DOCUMENT_CLEANUP_NOT_CONFIGURED');return value}
function seal(target:Target,context:string){const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key(),iv);cipher.setAAD(Buffer.from(context));const body=Buffer.concat([cipher.update(JSON.stringify(target),'utf8'),cipher.final()]);return ['v1',iv.toString('base64url'),body.toString('base64url'),cipher.getAuthTag().toString('base64url')].join('.')}
function open(payload:string,context:string):Target{const [version,iv,body,tag]=payload.split('.');if(version!=='v1')throw new Error('INVALID_CLEANUP_PAYLOAD');const decipher=createDecipheriv('aes-256-gcm',key(),Buffer.from(iv,'base64url'));decipher.setAAD(Buffer.from(context));decipher.setAuthTag(Buffer.from(tag,'base64url'));return JSON.parse(Buffer.concat([decipher.update(Buffer.from(body,'base64url')),decipher.final()]).toString('utf8'))}

export async function queueDocumentCleanup(tx:Prisma.TransactionClient,organizationId:string,documents:Document[],settings:unknown,mode:'client'|'case'|'organization'|'document'){
  const targets:Target[]=[],dropbox=mode==='client'?null:getDropboxSettings(settings)
  for(const doc of documents){
    if(doc.publicId&&!doc.publicId.startsWith('local:')&&doc.storageProvider!=='dropbox')targets.push({kind:'cloudinary',id:doc.publicId,authenticated:doc.storageProvider==='cloudinary_authenticated',resourceType:doc.storagePath==='raw'||doc.fileType==='pdf'?'raw':'image'})
    if((mode==='organization'||mode==='document')&&doc.publicId?.startsWith('local:'))targets.push({kind:'local',id:doc.publicId,storage:(await boundLocalCleanupStorage()).id})
    if(mode!=='client'){
      const id=doc.dropboxStorageId||doc.dropboxPath||(doc.storageProvider==='dropbox'?(doc.storageId||doc.storagePath||doc.publicId):null)
      if(id&&dropbox?.accessToken)targets.push({kind:'dropbox',id,accessToken:dropbox.accessToken})
    }
  }
  const unique=Array.from(new Map(targets.map(target=>[JSON.stringify(target),target])).values())
  if(!unique.length)return [] as string[]
  key() // Refuse BEFORE any file or DB deletion if encryption is unavailable.
  // Transaction-local context is required by the reviewed INSERT-only RLS policy.
  // It cannot leak to the next request through transaction pooling.
  await tx.$queryRaw`SELECT set_config('legalhub.cleanup_organization',${organizationId},true)`
  const jobs=unique.map(target=>{const id=randomUUID();return {id,organizationId,encryptedPayload:seal(target,organizationId+':'+id)}})
  await tx.documentCleanupJob.createMany({data:jobs})
  return jobs.map(job=>job.id)
}
// Web runtime only enqueues. A separately authenticated, narrowly privileged
// worker performs external cleanup; never fall back to the broad CRM login.
export function queuedDocumentCleanup(jobIds:string[]){
  return {completed:0,pending:jobIds.length,deletedCloudinaryFiles:0,status:jobIds.length?'pending':'complete'}
}
async function remove(target:Target){
  if(target.kind==='cloudinary')return deleteCloudinaryResource(target.id,{resourceType:target.resourceType,authenticated:target.authenticated})
  if(target.kind==='dropbox'){await deleteDropboxFile(target.accessToken,target.id);return true}
  if(target.kind==='local'){
    const path=await boundLocalCleanupPath(target.id,target.storage)
    try{await unlink(path);return true}catch(error:any){if(error.code==='ENOENT')return true;throw new Error('LOCAL_CLEANUP_FAILED')}
  }
  throw new Error('INVALID_CLEANUP_TARGET')
}
// Only post-commit. A leased, durable job survives request/process failure.
// Worker is internal/injected; no public cleanup route or scheduled job added.
export async function processDocumentCleanup(db:PrismaClient,jobIds:string[],execute:(target:Target)=>Promise<boolean>=remove){
  let completed=0,pending=jobIds.length,deletedCloudinaryFiles=0
  for(const id of jobIds.slice(0,3)){
    const leaseToken=randomUUID(),now=new Date()
    try{
      const claimed=await db.documentCleanupJob.updateMany({where:{id,attempts:{lt:10},OR:[{status:'pending',notBefore:{lte:now}},{status:'processing',leaseUntil:{lt:now}}]},data:{status:'processing',leaseToken,leaseUntil:new Date(now.getTime()+120000),attempts:{increment:1}}})
      if(claimed.count!==1)continue
      const job=await db.documentCleanupJob.findUniqueOrThrow({where:{id}}),target=open(job.encryptedPayload,job.organizationId+':'+job.id)
      let timer:ReturnType<typeof setTimeout>|undefined
      let ok:boolean
      try{ok=await Promise.race([execute(target),new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(new Error('CLEANUP_TIMEOUT')),5000)})])}finally{clearTimeout(timer)}
      if(!ok)throw new Error('CLEANUP_NOT_CONFIRMED')
      const done=await db.documentCleanupJob.updateMany({where:{id,status:'processing',leaseToken},data:{status:'done',encryptedPayload:'',leaseToken:null,leaseUntil:null,lastError:null}})
      if(done.count){completed++;pending--;if(target.kind==='cloudinary')deletedCloudinaryFiles++}
    }catch{
      // No raw provider errors, paths, credentials or payloads in logs/responses.
      try{const job=await db.documentCleanupJob.findUnique({where:{id},select:{attempts:true}});await db.documentCleanupJob.updateMany({where:{id,leaseToken},data:{status:(job?.attempts||0)>=10?'manual_review':'pending',leaseToken:null,leaseUntil:null,notBefore:new Date(Date.now()+60000),lastError:'CLEANUP_FAILED'}})}catch{}
    }
  }
  return {completed,pending,deletedCloudinaryFiles,status:pending?'pending':'complete'}
}
