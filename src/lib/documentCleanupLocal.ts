import path from 'node:path'
import {lstat,readFile,realpath} from 'node:fs/promises'
import {resolveLocalDocumentPath} from './documentSecurity.ts'

// The web process and separate worker must prove the SAME persistent store.
// Never infer it from process.cwd(), a checkout or an absent target file.
export async function boundLocalCleanupStorage(expected?:string){
  const root=process.env.DOCUMENT_CLEANUP_LOCAL_ROOT||''
  const id=process.env.DOCUMENT_CLEANUP_LOCAL_STORAGE_ID||''
  if(!path.isAbsolute(root)||!root||!id.match(/^[A-Za-z0-9_-]{16,80}$/)||(expected!==undefined&&expected!==id))throw Error('LOCAL_CLEANUP_STORAGE_UNAVAILABLE')
  try{
    if((await lstat(root)).isSymbolicLink())throw Error('root')
    const resolved=await realpath(root),marker=path.join(resolved,'.legalhub-cleanup-storage-id'),metadata=await lstat(marker)
    if(!metadata.isFile()||metadata.isSymbolicLink()||metadata.size>128||(await readFile(marker,'utf8')).trim()!==id)throw Error('marker')
    return {root:resolved,id}
  }catch{throw Error('LOCAL_CLEANUP_STORAGE_UNAVAILABLE')}
}
export async function boundLocalCleanupPath(id:string,storage:string){
  if(typeof storage!=='string')throw Error('LOCAL_CLEANUP_STORAGE_UNAVAILABLE')
  const binding=await boundLocalCleanupStorage(storage)
  const target=resolveLocalDocumentPath(binding.root,id)
  try{
    const parent=await realpath(path.dirname(target)),relative=path.relative(binding.root,parent)
    if(relative==='..'||relative.startsWith('..'+path.sep)||path.isAbsolute(relative))throw Error('parent')
  }catch(error:any){
    // Missing files/directories count as absent only AFTER store identity proof.
    if(error.code!=='ENOENT')throw Error('LOCAL_CLEANUP_STORAGE_UNAVAILABLE')
  }
  return target
}
