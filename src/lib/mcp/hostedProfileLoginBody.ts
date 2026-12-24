export class HostedLoginBodyError extends Error {
  status:number
  constructor(status:number){super('MCP_HOSTED_LOGIN_REQUEST_REFUSED');this.status=status}
}
const MAX_BYTES=2048,DEADLINE_MS=2000
// A streaming bound applies even without Content-Length. Invalid/oversized/
// stalled input never reaches the rate counter, password lookup or bcrypt.
export async function hostedProfileLoginBody(request:Request){
  const length=request.headers.get('content-length'),type=request.headers.get('content-type')||''
  if(length&&(!/^[0-9]+$/.test(length)||!Number.isSafeInteger(Number(length))))throw new HostedLoginBodyError(400)
  if(length&&Number(length)>MAX_BYTES){void request.body?.cancel().catch(()=>{});throw new HostedLoginBodyError(413)}
  if(!/^application\/json(?:\s*;|$)/i.test(type)||!request.body)throw new HostedLoginBodyError(400)
  const reader=request.body.getReader(),deadline=Date.now()+DEADLINE_MS,chunks:Uint8Array[]=[],decoder=new TextDecoder('utf-8',{fatal:true})
  let bytes=0,complete=false
  try{
    while(true){
      const remaining=deadline-Date.now();if(remaining<=0)throw new HostedLoginBodyError(408)
      let timer:ReturnType<typeof setTimeout>|undefined
      let part:ReadableStreamReadResult<Uint8Array>
      try{part=await Promise.race([reader.read(),new Promise<never>((_resolve,reject)=>{timer=setTimeout(()=>reject(new HostedLoginBodyError(408)),remaining)})])}
      finally{if(timer)clearTimeout(timer)}
      if(part.done){complete=true;break}
      bytes+=part.value.byteLength;if(bytes>MAX_BYTES)throw new HostedLoginBodyError(413)
      chunks.push(part.value)
    }
    if(length&&bytes!==Number(length))throw new HostedLoginBodyError(400)
    const body=new Uint8Array(bytes);let offset=0;for(const chunk of chunks){body.set(chunk,offset);offset+=chunk.byteLength}
    const value=JSON.parse(decoder.decode(body))
    if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).sort().join(',')!=='email,password'||typeof value.email!=='string'||value.email.length<1||value.email.length>320||typeof value.password!=='string'||!value.password.length)throw new HostedLoginBodyError(400)
    return value as {email:string;password:string}
  }catch(error){if(error instanceof HostedLoginBodyError)throw error;throw new HostedLoginBodyError(400)}
  finally{if(!complete)void reader.cancel().catch(()=>{});reader.releaseLock()}
}
