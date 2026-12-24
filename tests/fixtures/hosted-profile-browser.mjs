// Browser form/JS proof through verified Node TLS, not native Chromium trust.
import assert from 'node:assert/strict'
import {randomBytes,randomUUID,createHash} from 'node:crypto'
import {chromium} from 'playwright'
import {installVerifiedCdpTransport} from './hosted-profile-cdp.mjs'
export async function runHostedProfileBrowserRelay({root,origin,issuer,resource,callback,sessionCookie,owners,clients,summary,denied}){
  const browser=await chromium.launch();let formPosts=0,blockedExternal=0
  try{
    const install=(context,page,onCallback)=>installVerifiedCdpTransport({page,context,root,origin,callback,onCallback,onBlocked:()=>blockedExternal++,onRequest:request=>{if(new URL(request.url).pathname==='/api/auth/login'&&request.method==='POST')formPosts++}})
    for(const next of ['', '?next=https%3A%2F%2Fevil.invalid']){
      const context=await browser.newContext({serviceWorkers:'block',viewport:{width:next?390:1440,height:840}});let transport
      try{
        await context.addCookies([{name:'auth-token',value:'unrelated-synthetic-CRM-cookie',url:origin,secure:true,httpOnly:true,sameSite:'Lax'}])
        const page=await context.newPage();transport=await install(context,page);page.setDefaultTimeout(15000);await page.goto(origin+'/login'+next)
        await page.locator('input[type=email]').fill(owners[0].email);await page.locator('input[type=password]').fill(owners[0].password);await page.locator('button[type=submit]').click();await page.waitForURL(origin+'/settings/ai-connections')
        const cookies=await context.cookies();assert.ok(cookies.some(c=>c.name===sessionCookie&&c.secure&&c.httpOnly&&c.path==='/'&&c.domain==='127.0.0.1'));assert.ok(cookies.some(c=>c.name==='auth-token'&&c.value==='unrelated-synthetic-CRM-cookie'))
        const again=await context.request.get(origin+'/login?'+new URLSearchParams({next:'https://evil.invalid'}),{maxRedirects:0});const location=again.headers().location?new URL(again.headers().location,origin):null;console.log(JSON.stringify({event:'HOSTED_PROFILE_BROWSER_REPEAT_LOGIN',status:again.status(),sameOrigin:location?.origin===origin,controlPath:location?.pathname==='/settings/ai-connections'}));assert.ok([303,307,308].includes(again.status()));assert.equal(location?.href,origin+'/settings/ai-connections')
      }finally{try{await context.close()}finally{await transport?.close()}}
    }
    const context=await browser.newContext({serviceWorkers:'block',viewport:{width:1440,height:840}});let transport
    try{
      const verifier=randomBytes(32).toString('base64url'),state=randomUUID(),client=clients[1].client_id,params=new URLSearchParams({response_type:'code',client_id:client,redirect_uri:callback,scope:'analytics:read offline_access',resource,code_challenge:createHash('sha256').update(verifier).digest('base64url'),code_challenge_method:'S256',state});let returned
      const page=await context.newPage();transport=await install(context,page,async(route,url)=>{
        assert.equal(url.searchParams.get('state'),state);assert.equal(url.searchParams.get('iss'),issuer);assert.ok(url.searchParams.get('code'));returned=url
        // Explicit owned callback capture: no DNS/provider request or code in logs.
        await route.fulfill({status:200,contentType:'text/html',body:'<h1>Synthetic callback captured</h1>'})
      })
      page.setDefaultTimeout(15000);await page.goto(issuer+'/oauth/authorize?'+params);await page.waitForURL(url=>url.origin===origin&&url.pathname==='/login')
      await page.locator('input[type=email]').fill(owners[1].email);await page.locator('input[type=password]').fill(owners[1].password);await page.locator('button[type=submit]').click();await page.getByRole('button',{name:'Allow analytics access',exact:true}).click();await page.getByRole('heading',{name:'Synthetic callback captured'}).waitFor()
      const response=await context.request.post(issuer+'/oauth/token',{form:{grant_type:'authorization_code',code:returned.searchParams.get('code'),code_verifier:verifier,redirect_uri:callback,client_id:client,resource}});assert.equal(response.status(),200);const grant=await response.json();await summary(grant,5)
      const row=(await(await context.request.get(origin+'/api/mcp-connections')).json()).connections.find(c=>!c.revoked);assert.ok(row);await context.request.post(origin+'/api/mcp-connections',{headers:{Origin:origin},data:{action:'revoke',id:row.id}});await denied(grant)
      assert.equal(new URL(page.url()).origin,new URL(callback).origin)
      assert.equal(transport.stats.transportErrors.length,0);assert.equal(transport.stats.blocked,0)
    }finally{try{await context.close()}finally{await transport?.close()}}
    assert.equal(formPosts,3,'Every browser case must submit the actual password form')
    console.log(JSON.stringify({event:'HOSTED_PROFILE_BROWSER_RELAY_PASS',actualPasswordForms:formPosts,widths:[1440,390],defaultAndUnsafeReturn:true,consentContinuation:true,secureHostOnlyCookie:true,crmCookiePreserved:true,nodeVerifiedRelay:true,nativeBrowserTlsAttested:false,providerInvocations:0,blockedExternalRequests:blockedExternal}))
  }catch(error){const code=/\bnet::(ERR_[A-Z_]+)\b/.exec(String(error?.message||''))?.[1];if(code)console.log(JSON.stringify({event:'HOSTED_PROFILE_BROWSER_NETWORK_REFUSED',code}));throw error}finally{await browser.close()}
}
