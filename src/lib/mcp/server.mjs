import {hostedProfileSessionCookieName} from './hostedProfileSession.ts'
import {z} from 'zod'
import express from 'express'
import Provider, { errors } from 'oidc-provider'
import { randomBytes, timingSafeEqual } from 'node:crypto'
import { McpServer } from '@modelcontextprotocol/server'
import { NodeStreamableHTTPServerTransport } from '@modelcontextprotocol/node'
import { verifyToken, tokenSessionVersion } from '../authToken.ts'
import { isMcpDemo } from './demoPolicy.ts'
import { AnalyticsError } from '../analytics/policy.ts'
import { catalogInput,catalogOutput,summaryInput,summaryOutput,servingCatalog,servingSummary } from './schemas.mjs'

const html=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const safeEqual=(a,b)=>typeof a==='string'&&typeof b==='string'&&Buffer.byteLength(a)===Buffer.byteLength(b)&&timingSafeEqual(Buffer.from(a),Buffer.from(b))
const principalOf=row=>({id:row.actor,organizationId:row.organization,sessionVersion:row.session})

// Node OAuth core: dedicated synthetic server and the default-disabled hosted
// adapter share all authorization checks. There are no provider model requests.
export function createMcpApp({enabled=false,issuer,syntheticHttp=false,clients=/** @type {any[]} */([]),cookieKeys,jwks,store,analytics,trustedProxySecret,pathPrefix='',ingressGuard,ingressScope,syntheticPilot:fixture=undefined,servingAuthority=undefined}){
  const app=express();app.disable('x-powered-by')
  if(!enabled){app.use((_req,res)=>res.sendStatus(404));return {app}}
  const base=new URL(issuer)
  const organization=pathPrefix==='/api/legalhub/organizations'&&servingAuthority?.tenantMode===true&&store?.policy==='hosted-organizations-v1'
  if(!organization&&!['','/api/legalhub'].includes(pathPrefix)||base.origin+pathPrefix!==issuer||base.username||base.password||!(base.protocol==='https:'||(syntheticHttp&&base.protocol==='http:'&&['127.0.0.1','localhost'].includes(base.hostname))))throw new Error('Canonical HTTPS issuer required')
  const origin=base.origin
  if(servingAuthority && (fixture||syntheticHttp||base.protocol!=='https:'||!ingressGuard||
    servingAuthority.issuer!==issuer||servingAuthority!==analytics||!store.requireConsent||
    servingAuthority.syntheticOnly!==true||servingAuthority.splitLoopback))throw Error('INVALID_AUTHORITY')
  const pilot=fixture??servingAuthority
  const synthetic=Boolean(pilot)||analytics?.syntheticData===true
  // Distinct loopback-only application. Never install record tools on a hosted
  // issuer, the pinned pilot or an ordinary analytics grant.
  const detailApp=analytics?.currentDetails
  if(detailApp){
    if(!syntheticHttp||!synthetic||pilot||process.env.VERCEL||pathPrefix||
       base.hostname!=='127.0.0.1'||base.protocol!=='http:'||analytics!==detailApp||
       store.policy!=='current-records-v1'||!store.requireConsent||
       clients.length!==2||clients.some(c=>!c.client_id.startsWith('current-fixture-')))throw Error('DETAIL_MODE_REFUSED')
    app.use((req,res,next)=>req.socket.remoteAddress==='127.0.0.1'?next():res.sendStatus(403))
  }
  // Only the separate two-provider loopback rehearsal may exercise the pilot
  // lifetime outside the signed authority. Keep all other profiles unchanged.
  const rehearsal=store?.policy==='tenant-consent-loopback-v1'
  if(rehearsal&&(!syntheticHttp||!synthetic||pilot||detailApp||process.env.VERCEL||pathPrefix||
      base.hostname!=='127.0.0.1'||base.protocol!=='http:'||!store.requireConsent||
      clients.length!==2||clients[0].client_id!=='synthetic-chatgpt'||clients[1].client_id!=='synthetic-claude'))
    throw Error('TENANT_REHEARSAL_REFUSED')
  const durable=Boolean(servingAuthority)||rehearsal
  const label=organization?'LegalHub - immutable organization reports':'SYNTHETIC ONLY - NOT LIVE CRM DATA'
  if(analytics?.syntheticOnly && !pilot)throw Error('PILOT_REFUSED')
  if(fixture!==undefined){
    const split=issuer==='https://127.0.0.1:3443/api/legalhub'&&pathPrefix==='/api/legalhub'&&
      pilot?.splitLoopback===true&&typeof ingressGuard==='function'&&!syntheticHttp&&!process.env.VERCEL
    if(pilot?.syntheticOnly!==true||(!split&&(!syntheticHttp||base.hostname!=='127.0.0.1'||base.protocol!=='http:'||pathPrefix))||
       pilot.issuer!==issuer||analytics!==pilot||store.requireConsent!==true||
       store.consentPins?.get(pilot.pin.organizationId)?.consentActorId!==pilot.pin.id||
       store.consentPins.get(pilot.pin.organizationId).consentReference!==pilot.consent) throw Error('PILOT_REFUSED')
    app.use((req,res,next)=>req.socket.remoteAddress==='127.0.0.1'?next():res.sendStatus(403))
  }
  if(base.protocol==='https:'&&(!trustedProxySecret||trustedProxySecret.length<32)&&typeof ingressGuard!=='function')throw new Error('Explicit trusted ingress required for HTTPS issuer')
  if(!Array.isArray(cookieKeys)||!cookieKeys.length||cookieKeys.some(key=>typeof key!=='string'||key.length<32)||!jwks?.keys?.length)throw new Error('Persistent signing and cookie keys required')
  if(!clients.length||clients.some(c=>!c.client_id||!c.redirect_uris?.length||c.redirect_uris.some(uri=>{const u=new URL(uri);return u.protocol!=='https:'&&!(syntheticHttp&&u.protocol==='http:'&&['127.0.0.1','localhost'].includes(u.hostname))})))throw new Error('Exact preregistered clients required')
  const resource=issuer+'/mcp',scope=detailApp?'crm.current:read':'analytics:read'
  const extension=rehearsal?analytics.currentTools:servingAuthority?.currentTools
  const currentScope='crm.current:read'
  const supported=extension?[scope,currentScope]:[scope]
  const requested=details=>extension&&String(details.params.scope).split(' ').includes(currentScope)
  const callbackOrigins=[...new Set(clients.flatMap(client=>client.redirect_uris.map(uri=>new URL(uri).origin)))].join(' ')
  app.use(async(req,res,next)=>{
    // oidc-provider adds a hash for its own account-switch form script when a
    // script-src directive exists. Arbitrary inline scripts remain forbidden.
    res.set({'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':req.path.startsWith('/oauth/')?'same-origin':'no-referrer','Content-Security-Policy':`default-src 'none'; script-src 'none'; form-action 'self' ${callbackOrigins}; frame-ancestors 'none'; base-uri 'none'`})
    if(req.headers.host!==base.host||req.headers.origin&&req.headers.origin!==origin)return res.sendStatus(403)
    if(ingressGuard&&!ingressGuard(req))return res.sendStatus(403)
    if(trustedProxySecret&&(!['127.0.0.1','::ffff:127.0.0.1','::1'].includes(req.socket.remoteAddress)||!safeEqual(req.headers['x-legalhub-proxy'],trustedProxySecret)||req.headers['x-forwarded-proto']!=='https'||req.headers['x-forwarded-host']!==base.host))return res.sendStatus(403)
    try{await store.quota('ingress:'+issuer+':'+(ingressScope?ingressScope(req):req.socket.remoteAddress),240);next()}catch(error){res.status(error.status===429?429:503).json({error:'REQUEST_UNAVAILABLE'})}
  })
  // MCP OAuth clients commonly request offline_access without OIDC's prompt
  // parameter. This server ALWAYS presents explicit consent. Require that
  // consent in the provider too, rather than silently losing offline_access.
  // Never add a scope, override prompt=none, or rewrite signed request objects.
  app.get('/oauth/authorize',(req,_res,next)=>{
    const url=new URL(req.url,issuer)
    if(String(url.searchParams.get('scope')||'').split(' ').includes('offline_access')&&!['prompt','request','request_uri'].some(key=>url.searchParams.has(key))){
      url.searchParams.set('prompt','consent');req.url=url.pathname+url.search
    }
    next()
  })
  const provider=new Provider(issuer,{
    adapter:store.adapter(),clients,cookies:{keys:cookieKeys},jwks,
    responseTypes:['code'],scopes:['openid',...supported,'offline_access'],claims:{openid:['sub']},
    pkce:{required:()=>true},
    features:{devInteractions:{enabled:false},revocation:{enabled:true,allowedPolicy:(_ctx,client,token)=>client.clientId===token.clientId},userinfo:{enabled:false},
      resourceIndicators:{enabled:true,defaultResource:()=>{throw new errors.InvalidTarget()},useGrantedResource:()=>false,
        getResourceServerInfo:async(_ctx,target)=>{if(target!==resource)throw new errors.InvalidTarget();return {scope:supported.join(' '),audience:resource,accessTokenFormat:'opaque',accessTokenTTL:300}}}},
    ttl:{AccessToken:300,AuthorizationCode:60,RefreshToken:durable?90*86400:3600,Grant:durable?365*86400:3600,Session:3600,Interaction:300,IdToken:300},
    issueRefreshToken:(ctx,client,source)=>client.grantTypeAllowed('refresh_token')&&source.scopes.has('offline_access')&&ctx.oidc.grant.getOIDCScopeFiltered(['offline_access'])==='offline_access',rotateRefreshToken:true,
    extraTokenClaims:async(ctx)=>{if(ctx.oidc.params.resource!==resource)throw new errors.InvalidTarget();return undefined},
    revokeGrantPolicy:()=>true,
    loadExistingGrant:ctx=>ctx.oidc.result?.consent?.grantId?provider.Grant.find(ctx.oidc.result.consent.grantId):undefined,
    findAccount:async(_ctx,id)=>{try{await live(id,undefined,_ctx.oidc.client?.clientId);return {accountId:id,claims:async()=>({sub:id})}}catch(error){if([401,403].includes(error.status))return undefined;throw error}},
    interactions:{url:(_ctx,interaction)=>pathPrefix+'/consent/'+interaction.uid},
    routes:{authorization:'/oauth/authorize',token:'/oauth/token',revocation:'/oauth/revoke',end_session:'/oauth/logout',end_session_confirm:'/oauth/logout/confirm'},
    renderError:(ctx,_out,error)=>{ctx.status=error.statusCode||400;ctx.type='text';ctx.body='OAuth request rejected'},
  })
  // Never emit provider error objects, request URLs, headers, tokens or body logs.
  // Each pilot connection has a distinct accountId, even for the same CRM user.
  // Start and resume with explicit CRM consent. Preserve interaction/resume cookies.
  if(servingAuthority||detailApp)app.use('/oauth/authorize',(req,_res,next)=>{
    if(req.headers.cookie){
      const session=provider.cookieName('session')
      req.headers.cookie=req.headers.cookie.split(';').map(s=>s.trim())
        .filter(s=>!s.startsWith(session+'=')&&!s.startsWith(session+'.sig=')).join('; ')
    }
    next()
  })
  provider.silent=true
  provider.on('server_error',()=>{})
  provider.on('error',()=>{})
  // Forwarded headers are trusted only after the loopback + secret guard above.
  provider.proxy=Boolean(trustedProxySecret||ingressGuard)
  async function live(id,tx,client){
    const row=await store.connection(id,tx)
    if(!row||row.revoked||isMcpDemo({id:row.actor,organizationId:row.organization})||!await store.enabled(row.organization,tx))throw new AnalyticsError(401,'INVALID_TOKEN')
    if(organization){
      if((client&&row.client!==client)||!store.clients.has(row.client))throw new AnalyticsError(403,'CONSENT_REQUIRED')
    }else if(pilot){
      const pin=store.consentPins?.get(row.organization)
      if(!store.requireConsent||pin?.consentActorId!==row.actor||pin?.consentReference!==pilot.consent)throw new AnalyticsError(403,'PILOT_REFUSED')
      await pilot.grant(row,client)
    }
    else if(detailApp)await detailApp.authorize(principalOf(row),tx);else await analytics.catalog(principalOf(row))
    return row
  }
  async function session(req,details){
    if(pilot)return pilot.login(servingAuthority&&req.method==='POST'?req.body.ticket:req.headers['x-pilot-ticket'],details.uid,details.params.client_id,req.method==='POST')
    const cookiePrefix=hostedProfileSessionCookieName()+'='
    const raw=String(req.headers.cookie||'').split(';').map(s=>s.trim()).find(s=>s.startsWith(cookiePrefix))?.slice(cookiePrefix.length)
    const payload=raw&&await verifyToken(raw)
    if(!payload)throw new AnalyticsError(401,'CRM_LOGIN_REQUIRED')
    if(isMcpDemo(payload))throw new AnalyticsError(403,'FORBIDDEN')
    const principal={id:Number(payload.id),organizationId:payload.organizationId,sessionVersion:tokenSessionVersion(payload)}
    await analytics.catalog(principal);return principal
  }
  const challenge=async res=>{await store.journal('unauthenticated','transport','denied');return res.status(401).set('WWW-Authenticate',`Bearer resource_metadata="${issuer}/.well-known/oauth-protected-resource", scope="${extension?[...supported,'offline_access'].join(' '):scope}"`).json({error:'invalid_token'})}
  app.get('/.well-known/oauth-protected-resource',(_req,res)=>res.json({resource,authorization_servers:[issuer],scopes_supported:durable?[...supported,'offline_access']:[scope],bearer_methods_supported:['header']}))
  const consentAdapter=new (store.adapter())('Consent')
  app.get('/consent/:uid',async(req,res,next)=>{try{
    const details=await provider.interactionDetails(req,res)
    if(servingAuthority&&!req.headers['x-pilot-ticket']&&details.uid===req.params.uid){
      return res.redirect(303,servingAuthority.consentUrl(details.uid,details.params.client_id))
    }
    const principal=await session(req,details)
    if(details.uid!==req.params.uid||details.params.resource!==resource||!String(details.params.scope).split(' ').includes(scope))throw new AnalyticsError(400,'INVALID_AUTHORIZATION')
    if(!await store.enabled(principal.organizationId))throw new AnalyticsError(403,'INTEGRATION_DISABLED')
    const csrf=randomBytes(32).toString('base64url')
    const choice=rehearsal||organization?await store.choice(principal,details.params.client_id):undefined
    await consentAdapter.upsert(details.uid,{csrf,principal,choice},300)
    const callback=new URL(String(details.params.redirect_uri))
    // no-referrer makes native HTML form POSTs send Origin:null in browsers.
    // Preserve strict Origin/CSRF checks; suppress referrers across origins while
    // letting the same-origin consent submission carry its real Origin.
    res.set('Referrer-Policy','same-origin')
    // Chromium applies form-action to redirects too. Permit only this exact,
    // provider-validated preregistered callback origin, never an arbitrary URL.
    res.set('Content-Security-Policy',`default-src 'none'; form-action 'self' ${callback.origin}; frame-ancestors 'none'; base-uri 'none'`)
    const background=String(details.params.scope).split(' ').includes('offline_access')?'<p>Requested background access: refresh this read-only connection '+(durable?'for up to one year with a 90-day refresh inactivity limit':'for up to one hour')+' without keeping this CRM browser session open. Access tokens last five minutes. Revoke access at any time in CRM settings.</p>':''
    const option=requested(details)&&(!(rehearsal||organization)||choice?.mode==='current')?'<p>'+(rehearsal||organization?html(choice.name):'TestRezidents')+(organization?' · ':' · Только вымышленные данные. ')+'Дополнительно разрешить этой организации и выбранному приложению чтение актуальных сумм, малых выборок, статусов, меток сотрудников и ссылок на дела. Без контактов, файлов, переписки и изменений. Отзыв в CRM '+(rehearsal||organization?'/settings/ai-connections':'/bridge?manage=1')+'.</p><button name="decision" value="current">Разрешить текущие данные и отчёты</button>':''
    res.type('html').send(`<!doctype html><meta charset="utf-8"><title>LegalHub connection consent</title><h1>Connect LegalHub Analytics</h1><p>Client: ${html(details.params.client_id)}</p><p>Return to: ${html(callback.hostname)}</p><p>Organization: ${html(principal.organizationId)}. User: ${html(principal.id)}.</p>${organization?'<p>Вы разрешаете выбранному приложению читать данные указанной организации «'+html(choice.name)+'». В режиме отчётов доступны только зафиксированные показатели со скрытием малых групп. Изменения в CRM запрещены. Отозвать доступ можно в настройках подключений CRM.</p>':synthetic?'<p>'+label+'</p>':''}<p>${detailApp?'Allow this separate client to read current CRM counts including small groups, financial sums and paged individual records with links. No messages, credentials, personal contact fields, file contents or changes.':'Standard access includes frozen privacy-protected reports. No CRM changes.'}</p>${background}<form method="post"><input type="hidden" name="csrf" value="${csrf}">${option}<button name="decision" value="allow">Allow reports only</button><button name="decision" value="deny">Deny</button></form>`)
  }catch(error){if(error.code==='CRM_LOGIN_REQUIRED'&&/^[A-Za-z0-9_-]{20,128}$/.test(req.params.uid))return res.redirect(303,'/login?next='+encodeURIComponent(pathPrefix+'/consent/'+req.params.uid));next(error)}})
  app.post('/consent/:uid',express.urlencoded({extended:false,limit:'4kb'}),async(req,res,next)=>{try{
    if(req.headers.origin!==origin)throw new AnalyticsError(403,'CSRF_REJECTED')
    const ordinary=pilot?null:await session(req)
    const details=await provider.interactionDetails(req,res),pending=await consentAdapter.find(details.uid)
    if(details.uid!==req.params.uid||!pending||pending.consumed||!safeEqual(req.body.csrf,pending.csrf)||details.params.resource!==resource)throw new AnalyticsError(403,'CSRF_REJECTED')
    // A denied or forged form must never activate durable CRM approval.
    const includeCurrent=req.body.decision==='current'&&requested(details)
    if(servingAuthority&&!includeCurrent&&req.body.decision!=='allow'){
      await consentAdapter.consume(details.uid)
      return provider.interactionFinished(req,res,{error:'access_denied',error_description:'User denied access'},{mergeWithLastSubmission:false})
    }
    const principal=ordinary??await session(req,details)
    if(JSON.stringify(pending.principal)!==JSON.stringify(principal))throw new AnalyticsError(403,'CSRF_REJECTED')
    await consentAdapter.consume(details.uid)
    if(!includeCurrent&&req.body.decision!=='allow')return provider.interactionFinished(req,res,{error:'access_denied',error_description:'User denied access'},{mergeWithLastSubmission:false})
    const approved=rehearsal||organization?{...principal,nonce:pending.choice?.nonce,current:Boolean(includeCurrent)}:principal
    const accountId=await store.connect(approved,details.params.client_id)
    const grant=new provider.Grant({accountId,clientId:details.params.client_id})
    grant.addOIDCScope(String(details.params.scope).split(' ').filter(s=>['openid','offline_access',scope].includes(s)).join(' '))
    grant.addResourceScope(resource,scope)
    if(includeCurrent){
      grant.addOIDCScope(currentScope)
      grant.addResourceScope(resource,currentScope)
    }else if(requested(details)){
      grant.rejectOIDCScope(currentScope)
      grant.rejectResourceScope(resource,currentScope)
    }
    const grantId=await grant.save()
    await provider.interactionFinished(req,res,{login:{accountId},consent:{grantId}},{mergeWithLastSubmission:false})
  }catch(error){next(error)}})
  // Token endpoints remain parsed by oidc-provider, never Express JSON middleware.
  app.all('/mcp',express.json({limit:'16kb',strict:true}),async(req,res,next)=>{try{
    if(req.url!=='/mcp'||!/^Bearer [A-Za-z0-9._~-]{16,2048}$/.test(req.headers.authorization||''))return challenge(res)
    const token=await provider.AccessToken.find(req.headers.authorization.slice(7))
    if(!token||token.aud!==resource||!token.scopes.has(scope))return challenge(res)
    const row=await live(token.accountId,undefined,token.clientId)
    if(row.client!==token.clientId)return challenge(res)
    await store.quota('actor:'+row.organization+':'+row.actor,60)
    await store.quota('org:'+row.organization,120)
    const server=new McpServer({name:'LegalHub Analytics',version:'0.1.0'})
    const detailsEnabled=Boolean(extension&&token.scopes.has(currentScope))
    const register=(name,inputSchema,outputSchema,run)=>{
      const needsCurrent=Boolean(extension&&['crm_query','crm_records'].includes(name))
      const source=extension&&name.startsWith('crm_')?(name==='crm_help'?'LegalHub product guide':organization?'LegalHub - current organization CRM':rehearsal?'LegalHub - current synthetic CRM':'TestRezidents - current synthetic CRM'):label
      return server.registerTool(name,{description:extension&&name.startsWith('crm_')?extension.descriptions[name]:organization?(name==='analytics_catalog'?'List immutable report metrics.':'Read an immutable organization report for a closed Warsaw month. Small groups suppressed.'):detailApp?detailApp.descriptions[name]:servingAuthority?label+(name==='analytics_catalog'
      ?' List available periods, asOf and case availability. Case kind means service.'
      :' Use month YYYY-MM and omit metric for the full report including cases.atRelease (all existing), createdInMonth, active, closed, byStatus and byService. Suppressed and missing values are not zero.'):synthetic?label:name==='analytics_catalog'?'List privacy-protected Analytics metrics and population definitions.':'Read an immutable organization release for one closed Warsaw month. Current inventory is frozen at release, not historical state.',inputSchema,outputSchema:synthetic?outputSchema.extend({dataSource:z.literal(source)}):outputSchema,annotations:{readOnlyHint:true,destructiveHint:false,idempotentHint:true,openWorldHint:false},_meta:{securitySchemes:[{type:'oauth2',scopes:needsCurrent?[scope,currentScope]:[scope]}]}},async input=>{
      // Discovery must include the tools before ChatGPT can ask for their
      // scopes. A descriptor is never a grant. Do not call the reader here.
      if(needsCurrent&&!detailsEnabled){
        await store.locked(row.organization,tx=>extension.audit(tx,storeHash(row.id),name,'denied'))
        return {isError:true,content:[{type:'text',text:rehearsal||organization?'Approve current CRM access in settings and OAuth.':'Connect TestRezidents with current CRM access to continue.'}],
          _meta:{'mcp/www_authenticate':[
            `Bearer resource_metadata="${issuer}/.well-known/oauth-protected-resource", scope="${scope} ${currentScope} offline_access", error="insufficient_scope", error_description="Current CRM access requires separate consent"`
          ]}}
      }
      try{return await store.locked(row.organization,async tx=>{
        const current=await live(row.id,tx,token.clientId),value=outputSchema.parse(await run(principalOf(current),input,tx,current.id))
        await live(row.id,tx,token.clientId) // role/session/org changes while computing fail closed
        if(synthetic)value.dataSource=source
        if(Buffer.byteLength(JSON.stringify(value))>32768)throw new AnalyticsError(503,'RESPONSE_LIMIT')
        if(extension&&name.startsWith('crm_'))await extension.audit(tx,storeHash(row.id),name,'allowed')
        else await tx.$executeRaw`INSERT INTO mcp_private."Journal" (connection,tool,outcome) VALUES (${storeHash(row.id)},${name},'allowed')`
        return {content:[{type:'text',text:JSON.stringify(value)}],structuredContent:value}
      })}catch(error){try{if(extension&&name.startsWith('crm_'))await store.locked(row.organization,tx=>extension.audit(tx,storeHash(row.id),name,'denied'));else await store.journal(row.id,name,'denied')}catch{}return {isError:true,content:[{type:'text',text:error instanceof AnalyticsError?error.code:'ANALYTICS_UNAVAILABLE'}]}}
    })
    }
    if(detailApp)detailApp.register(register);else{
    extension?.register(register,true)
    register('analytics_catalog',catalogInput,servingAuthority&&!organization?servingCatalog:catalogOutput,servingAuthority?(principal,_args,tx)=>pilot.boundCatalog(tx,principal):async principal=>({schemaVersion:'2',metrics:await analytics.catalog(principal)}))
    register('analytics_summary',summaryInput,servingAuthority&&!organization?servingSummary:summaryOutput,(principal,input,tx)=>(servingAuthority||pilot?.splitLoopback)?pilot.boundSummary(tx,principal,input):analytics.query(principal,input))
    }
    const transport=new NodeStreamableHTTPServerTransport({sessionIdGenerator:undefined,enableJsonResponse:true})
    res.on('close',()=>{void transport.close();void server.close()})
    await server.connect(transport)
    // GET only listens for events after the token, live role and quota checks.
    if(req.method==='GET'&&servingAuthority)res.emit('legalhub:mcp-get-ready')
    await transport.handleRequest(req,res,req.body)
  }catch(error){if(error.status===401||error.status===403)return challenge(res);next(error)}})
  app.use(provider.callback())
  app.use((error,_req,res,_next)=>{if(!res.headersSent)res.status(error instanceof AnalyticsError?error.status:503).json({error:error instanceof AnalyticsError?error.code:'REQUEST_UNAVAILABLE'})})
  const entry=pathPrefix?express().use(pathPrefix,app):app
  return {app:entry,provider,session,resource}
}
import { createHash } from 'node:crypto'
const storeHash=value=>createHash('sha256').update(value).digest('hex')
