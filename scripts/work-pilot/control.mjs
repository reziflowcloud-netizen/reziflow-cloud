import { randomBytes,createHash,timingSafeEqual } from 'node:crypto'
import { readFileSync,writeFileSync,renameSync } from 'node:fs'

export const digest=value=>createHash('sha256').update(value).digest('hex')
export function writeJson(file,value){const temp=file+'.tmp';writeFileSync(temp,JSON.stringify(value,null,2),{mode:0o600});renameSync(temp,file)}
const equal=(a,b)=>typeof a==='string'&&typeof b==='string'&&a.length===b.length&&timingSafeEqual(Buffer.from(a),Buffer.from(b))
export function workControl({config,stateFile,issuer,evidence,stop,record,clock=()=>Date.now()}){
  const sessions=new Set(),state=()=>JSON.parse(readFileSync(stateFile,'utf8'))
  const authorized=req=>{const cookie=String(req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith('__Host-work-pilot='))?.slice(18);return cookie&&(sessions.has(digest(cookie))||equal(digest(cookie),state().operatorHash))}
  const send=(res,status,value)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'});res.end(JSON.stringify(value))}
  async function handle(req,res,body){
    const path=new URL(req.url,issuer).pathname
    if(!path.startsWith('/work/'))return false
    if(req.method!=='GET'&&(req.method!=='POST'||req.headers.origin!==issuer)){send(res,403,{error:'ORIGIN_OR_METHOD_REFUSED'});return true}
    const current=state()
    if(path==='/work/unlock'&&req.method==='POST'){
      let value;try{value=JSON.parse(body)}catch{send(res,400,{error:'INVALID_INPUT'});return true}
      if(current.phase!=='armed'||current.claimed||clock()>=current.armExpiresAt||Object.keys(value||{}).join(',')!=='code'||typeof value.code!=='string'||value.code.length>128||!equal(digest(value.code),config.activationHash)){send(res,403,{error:'HANDOFF_REFUSED'});return true}
      // No await before consume: one Node process, one successful claimant.
      const token=randomBytes(32).toString('base64url');sessions.add(digest(token));current.claimed=true;current.operatorHash=digest(token);writeJson(stateFile,current)
      res.setHeader('Set-Cookie',`__Host-work-pilot=${token}; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=108000`)
      record('operator_claim','allowed');send(res,200,{ok:true});return true
    }
    if(!authorized(req)){send(res,403,{error:'OPERATOR_LOGIN_REQUIRED'});return true}
    if(path==='/work/status'&&req.method==='GET'){send(res,200,{phase:current.phase,startedAt:current.startedAt||null,expiresAt:current.activeExpiresAt?new Date(current.activeExpiresAt).toISOString():null,armExpiresAt:new Date(current.armExpiresAt).toISOString(),mcp:issuer+'/mcp',clientIds:config.clients.map(c=>c.client_id)});return true}
    if(path==='/work/start'&&req.method==='POST'){
      if(current.phase!=='armed'||clock()>=current.armExpiresAt){send(res,409,{error:'CANNOT_RESTART_OR_EXTEND'});return true}
      current.phase='active';current.startedAt=new Date(clock()).toISOString();current.activeExpiresAt=clock()+6*3600000;writeJson(stateFile,current)
      record('operator_start','allowed');send(res,200,{ok:true,expiresAt:new Date(current.activeExpiresAt).toISOString()});return true
    }
    if(path==='/work/credentials'&&req.method==='POST'){
      if(current.phase!=='active'||clock()>=current.activeExpiresAt){send(res,403,{error:'TRIAL_NOT_ACTIVE'});return true}
      send(res,200,{accounts:config.actors.map(a=>({organization:a.alias,organizationId:a.organizationId,userId:a.id,email:a.email,password:a.password,expectedLeads:a.expectedLeads})),login:issuer+'/login'});return true
    }
    if(path==='/work/evidence'&&req.method==='GET'){send(res,200,await evidence());return true}
    if(path==='/work/mark'&&req.method==='POST'){
      let value;try{value=JSON.parse(body)}catch{send(res,400,{error:'INVALID_INPUT'});return true}
      const allowed=['before_chatgpt','after_chatgpt','before_claude','after_claude','before_revoke_A','after_revoke_A','before_revoke_B','after_revoke_B','before_disable','after_disable']
      if(!value||Object.keys(value).join(',')!=='phase'||!allowed.includes(value.phase)){send(res,400,{error:'INVALID_PHASE'});return true}
      record(value.phase,'marked');send(res,200,{ok:true});return true
    }
    if(path==='/work/stop'&&req.method==='POST'){send(res,200,await stop('operator_stop'));return true}
    send(res,404,{error:'UNAVAILABLE'});return true
  }
  function page(req,res){
    if(new URL(req.url,issuer).pathname!=='/work'||req.method!=='GET')return false
    const nonce=randomBytes(20).toString('base64url')
    res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','Content-Security-Policy':`default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'`})
    res.end(`<!doctype html><meta charset="utf-8"><title>LegalHub Work synthetic trial</title><style nonce="${nonce}">body{font:16px system-ui;max-width:980px;margin:40px auto;padding:16px}button,input,select{padding:10px;margin:8px}pre{white-space:pre-wrap;overflow-wrap:anywhere}label{display:block}</style><h1>LegalHub Work — ARTIFICIAL DATA ONLY</h1><p>First unlock, prepare both vendor browsers, then Start. The six-hour test clock starts only at Start. No Production access.</p><form id="unlock"><label>One-use handoff code <input id="code" type="password" autocomplete="off" required></label><button>Unlock handoff</button></form><section id="panel" hidden><button id="start">Start six-hour trial</button><button id="credentials">Show artificial account credentials</button><button id="hide">Hide credentials</button><a href="/login" target="_blank" rel="noopener">Open synthetic CRM login</a><p><a href="https://chatgpt.com/plugins" target="_blank" rel="noopener">ChatGPT Plugins</a> · <a href="https://claude.ai/plugins" target="_blank" rel="noopener">Claude Plugins</a></p><pre id="accounts"></pre><pre id="status"></pre><label>Evidence marker <select id="phase">${['before_chatgpt','after_chatgpt','before_claude','after_claude','before_revoke_A','after_revoke_A','before_revoke_B','after_revoke_B','before_disable','after_disable'].map(x=>'<option>'+x+'</option>').join('')}</select></label><button id="mark">Record marker</button><button id="refresh">Refresh server evidence</button><button id="stop">Revoke ALL test grants and STOP endpoint</button><pre id="evidence"></pre></section><p id="message" role="alert"></p><script nonce="${nonce}">const byId=id=>document.getElementById(id);async function api(path,body){const r=await fetch('/work/'+path,{method:body===undefined?'GET':'POST',headers:{'Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});const value=await r.json();if(!r.ok)throw Error(value.error||'Refused');return value}async function refresh(){try{const s=await api('status');byId('unlock').hidden=true;byId('panel').hidden=false;byId('status').textContent=JSON.stringify(s,null,2);byId('start').disabled=s.phase!=='armed';byId('evidence').textContent=JSON.stringify(await api('evidence'),null,2)}catch(e){byId('message').textContent=e.message}}byId('unlock').onsubmit=async e=>{e.preventDefault();try{await api('unlock',{code:byId('code').value});byId('code').value='';await refresh()}catch(e){byId('message').textContent=e.message}};byId('start').onclick=async()=>{await api('start',{});await refresh()};byId('credentials').onclick=async()=>{byId('accounts').textContent=JSON.stringify(await api('credentials',{}),null,2)};byId('hide').onclick=()=>byId('accounts').textContent='';byId('mark').onclick=async()=>{await api('mark',{phase:byId('phase').value});await refresh()};byId('refresh').onclick=refresh;byId('stop').onclick=async()=>{byId('accounts').textContent='';byId('evidence').textContent=JSON.stringify(await api('stop',{}),null,2);byId('message').textContent='STOPPED. Save the displayed revocation receipt. The tunnel will close in seconds.'};refresh();</script>`)
    return true
  }
  return {handle,page}
}
