import {createHash} from 'node:crypto'
import {readFileSync,realpathSync,lstatSync} from 'node:fs'
import type {PrismaClient,Prisma} from '@prisma/client'
import type {HostedConfig} from './hostedProfileAttestation'
import {isMcpDemo} from './demoPolicy.ts'

export type CrmProfilePurpose='web-auth'|'analytics-reader'
export type MissingCrmProfile={purpose:CrmProfilePurpose;status:'missing'}
export type CrmProfileTransport={kind:'direct';username:string}|{kind:'supavisor-session';username:string;projectRef:string}
export type ReadyCrmProfile={
  purpose:CrmProfilePurpose;status:'ready';role:string;username:string;datasourceUrl:string;
  targetHash:string;bindingKind:'hosted-cluster-oid-name-v1';routeHash:string;caSha256:string;poolLimit:1|2;transport?:CrmProfileTransport;
}
export type CrmProfileDescriptor=MissingCrmProfile|ReadyCrmProfile
export type PreparedCrmProfiles={status:'UNKNOWN';reason:'MISSING_LOCAL_PROFILE';missing:CrmProfilePurpose[]}
  |{status:'READY';auth:ReadyCrmProfile;reader:ReadyCrmProfile}
const sha=(value:string|Buffer)=>createHash('sha256').update(value).digest('hex')
const hex=/^[a-f0-9]{64}$/
function refused():never{throw Error('MCP_CRM_PROFILE_REFUSED')}

// A missing local artifact is not evidence that a live PostgreSQL role is NOLOGIN.
// This layer constructs no client until BOTH complete, pinned profiles validate.
export function prepareCrmPilotProfiles(descriptors:readonly CrmProfileDescriptor[],privateTargetHash:string):PreparedCrmProfiles {
  if(descriptors.length!==2||new Set(descriptors.map(p=>p?.purpose)).size!==2
    ||!descriptors.every(p=>p&&['web-auth','analytics-reader'].includes(p.purpose))||!hex.test(privateTargetHash))refused()
  const missing=descriptors.filter(p=>p.status==='missing').map(p=>p.purpose)
  for(const p of descriptors){
    if(p.status!=='ready'&&p.status!=='missing')refused()
    const allowed=p.status==='missing'?['purpose','status']:['purpose','status','role','username','datasourceUrl','targetHash','bindingKind','routeHash','caSha256','poolLimit',...('transport' in p?['transport']:[])]
    if(Object.keys(p).sort().join(',')!==allowed.sort().join(','))refused()
  }
  if(missing.length)return {status:'UNKNOWN',reason:'MISSING_LOCAL_PROFILE',missing}
  const normalized=descriptors.map(input=>{try{
    const p=input as ReadyCrmProfile
    if(p.bindingKind!=='hosted-cluster-oid-name-v1'||!hex.test(p.targetHash)||p.targetHash===privateTargetHash||!hex.test(p.routeHash)||!hex.test(p.caSha256)
      ||!/^[_A-Za-z][_A-Za-z0-9]{0,62}$/.test(p.role)||![1,2].includes(p.poolLimit))refused()
    let url:URL
    try{url=new URL(p.datasourceUrl)}catch{refused()}
    if(url.protocol!=='postgresql:'||url.hash||!url.password||!url.hostname||url.pathname==='/'||decodeURIComponent(url.username)!==p.username
      ||!p.username||url.searchParams.get('sslmode')!=='require'||url.searchParams.get('sslaccept')!=='strict'
      ||url.searchParams.get('connection_limit')!==String(p.poolLimit)||url.searchParams.get('connect_timeout')!=='5'
      ||url.searchParams.get('pool_timeout')!=='5'||url.searchParams.get('socket_timeout')!=='5'
      ||new Set(url.searchParams.keys()).size!==[...url.searchParams.keys()].length
      ||[...url.searchParams.keys()].some(k=>!['sslmode','sslaccept','sslcert','connection_limit','connect_timeout','pool_timeout','socket_timeout'].includes(k)))refused()
    const transport=p.transport
    if(!transport&&p.username!==p.role)refused()
    let route=[url.hostname,url.port||'5432',url.pathname]
    if(transport){
      const allowed=transport.kind==='direct'?['kind','username']:['kind','username','projectRef']
      if(Object.keys(transport).sort().join(',')!==allowed.sort().join(',')||transport.username!==p.username)refused()
      if(transport.kind==='direct'){if(transport.username!==p.role)refused()}
      else if(transport.kind==='supavisor-session'){
        if(!/^[a-z0-9]{20}$/.test(transport.projectRef)||transport.username!==p.role+'.'+transport.projectRef||(url.port||'5432')!=='5432')refused()
        route=[...route,'supavisor-session',transport.projectRef]
      }else refused()
    }
    const caPath=url.searchParams.get('sslcert')
    if(!caPath||lstatSync(caPath).isSymbolicLink()||sha(readFileSync(realpathSync(caPath)))!==p.caSha256
      ||sha(route.join('|'))!==p.routeHash)refused()
    return Object.freeze({...p})
  }catch{refused()}})
  const auth=normalized.find(p=>p.purpose==='web-auth')!,reader=normalized.find(p=>p.purpose==='analytics-reader')!
  if(auth.role===reader.role||auth.targetHash!==reader.targetHash||auth.routeHash!==reader.routeHash)refused()
  return {status:'READY',auth,reader}
}

export function crmProfilesFromHostedConfig(config:HostedConfig):CrmProfileDescriptor[] {
  if(!config.testTransport&&config.profile.pilots.length!==1)refused()
  return ([['web-auth',config.authRole,config.authUrl,config.profile.crm.authCaSha256,config.profile.capacity.authPool],
    ['analytics-reader',config.crmRole,config.crmUrl,config.profile.crm.readerCaSha256,config.profile.capacity.readerPool]] as const).map(([purpose,role,datasourceUrl,caSha256,poolLimit])=>({
    purpose,status:'ready',role,username:decodeURIComponent(new URL(datasourceUrl).username),datasourceUrl,
    targetHash:config.profile.crm.targetHash,bindingKind:'hosted-cluster-oid-name-v1',routeHash:config.profile.crm.routeHash,caSha256,poolLimit:poolLimit as 1|2,
    ...(config.profile.version!==2?{transport:purpose==='web-auth'?config.profile.crm.authTransport:config.profile.crm.readerTransport}:{}),
  }))
}

export function createCrmPilotClients(descriptors:readonly CrmProfileDescriptor[],privateTargetHash:string,makeClient:(options:{datasourceUrl:string;log:never[]})=>PrismaClient) {
  const prepared=prepareCrmPilotProfiles(descriptors,privateTargetHash)
  if(prepared.status==='UNKNOWN')return prepared
  // Prisma constructors are lazy; no network or data read occurs in this factory.
  // Exactly one of each raw client is retained by hostedProcessClients' global registry.
  const auth=makeClient({datasourceUrl:prepared.auth.datasourceUrl,log:[]})
  const reader=makeClient({datasourceUrl:prepared.reader.datasourceUrl,log:[]})
  return {status:'READY' as const,auth,reader}
}

export function namedCrmPilotActor(config:HostedConfig,actor:unknown,organization:unknown) {
  if(!config.testTransport&&config.profile.pilots.length!==1)return false
  return Number.isInteger(actor)&&config.profile.pilots.some(p=>p.consentActorId===actor&&p.organization===organization)
}

export async function assertNamedCrmPilotAdmin(tx:Pick<Prisma.TransactionClient,'user'>,config:HostedConfig) {
  // The old two-organization loopback fixture remains synthetic-only. Every real
  // profile has exactly one named principal, never an organization-wide admin set.
  if(config.testTransport&&config.profile.pilots.length>1)return
  if(config.profile.pilots.length!==1)throw Error('MCP_NAMED_PILOT_REFUSED')
  const pin=config.profile.pilots[0]
  const actor=await tx.user.findFirst({where:{id:pin.consentActorId,organizationId:pin.organization},
    select:{id:true,organizationId:true,role:true,restrictedAccess:true,sessionVersion:true,organization:{select:{status:true}}}})
  if(!actor||!['owner','admin'].includes(actor.role)||actor.restrictedAccess||actor.organization?.status!=='active'||isMcpDemo(actor))throw Error('MCP_NAMED_PILOT_REFUSED')
}

// Check the caller's current result too: a role change between two READ COMMITTED
// statements must not be hidden by the earlier exact-principal capability check.
export function assertNamedCrmReadResult(value:unknown,config:HostedConfig) {
  if(config.testTransport&&config.profile.pilots.length>1||value===null||value===undefined)return
  const pin=config.profile.pilots[0]
  if(!pin||config.profile.pilots.length!==1)throw Error('MCP_NAMED_PILOT_REFUSED')
  if(typeof value==='object'){
    const row=value as Record<string,unknown>
    if('role' in row&&(!['owner','admin'].includes(String(row.role))||row.restrictedAccess!==false||isMcpDemo(row)))throw Error('MCP_NAMED_PILOT_REFUSED')
    if(typeof row.id==='number'&&(row.id!==pin.consentActorId||row.organizationId!==pin.organization))throw Error('MCP_NAMED_PILOT_REFUSED')
    if(typeof row.id==='string'&&row.id!==pin.organization)throw Error('MCP_NAMED_PILOT_REFUSED')
  }
}

// A role-scoped immutable PostgreSQL policy is an independent security boundary.
// This query reads catalog booleans only; no policy text or principal IDs escape.
export async function assertCrmPilotDbScope(tx:Pick<Prisma.TransactionClient,'$queryRaw'>,kind:'auth'|'reader',config:HostedConfig) {
  // Retain accepted synthetic multi-tenant transport only. No real exemption.
  if(config.testTransport&&config.profile.pilots.length>1)return
  if(config.profile.pilots.length!==1)throw Error('MCP_CRM_DB_SCOPE_REFUSED')
  const pin=config.profile.pilots[0]
  const rows=await tx.$queryRaw<{table:string;rls:boolean;owner:boolean;name:string|null;command:string|null;permissive:boolean|null;rolesExact:boolean;withCheckAbsent:boolean;predicateMatches:boolean;publicOnly:boolean;legacyMatches:boolean}[]>`
    SELECT c.relname AS table,c.relrowsecurity AS rls,pg_get_userbyid(c.relowner)=current_user AS owner,
      p.polname AS name,p.polcmd::text AS command,p.polpermissive AS permissive,
      p.polroles=ARRAY[(SELECT oid FROM pg_roles WHERE rolname=current_user)] AS "rolesExact",p.polroles=ARRAY[0::oid] AS "publicOnly",p.polwithcheck IS NULL AS "withCheckAbsent",
      pg_get_expr(p.polqual,p.polrelid)=format('(CURRENT_USER = %L::name)',current_user) AS "legacyMatches",
      pg_get_expr(p.polqual,p.polrelid)=CASE WHEN c.relname='Organization' THEN format('((CURRENT_USER = %L::name) AND (id = %L::text))',current_user,${pin.organization}::text)
       WHEN ${kind}::text='auth' THEN format('((CURRENT_USER = %L::name) AND ("organizationId" = %L::text) AND (id = %s))',current_user,${pin.organization}::text,${pin.consentActorId}::integer)
       ELSE format('((CURRENT_USER = %L::name) AND ("organizationId" = %L::text))',current_user,${pin.organization}::text) END AS "predicateMatches"
    FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    LEFT JOIN pg_policy p ON p.polrelid=c.oid AND (0=ANY(p.polroles) OR (SELECT oid FROM pg_roles WHERE rolname=current_user)=ANY(p.polroles))
    WHERE n.nspname='public' AND c.relkind='r' AND
      ((${kind}::text='auth' AND c.relname IN('User','Organization')) OR (${kind}::text='reader' AND c.relname IN('Organization','User','Lead','Client','Case','Service','Task')))
    LIMIT 101`
  const tables=kind==='auth'?['User','Organization']:['Organization','User','Lead','Client','Case','Service','Task']
  if(rows.length!==tables.length*2&&!(kind==='reader'&&rows.length===tables.length*3))throw Error('MCP_CRM_DB_SCOPE_REFUSED')
  for(const table of tables){
    const policies=rows.filter(r=>r.table===table)
    if(policies.length!==2&&!(kind==='reader'&&policies.length===3))throw Error('MCP_CRM_DB_SCOPE_REFUSED')
    if(policies.length===3){
      const baseline=policies.find(r=>r.name==='legalhub_reader_v1')
      if(!baseline||!baseline.rls||baseline.owner||baseline.command!=='r'||baseline.permissive!==true||!baseline.publicOnly||!baseline.withCheckAbsent||!baseline.legacyMatches)throw Error('MCP_CRM_DB_SCOPE_REFUSED')
    }
    for(const mode of ['allow','fence'] as const){
      const p=policies.find(r=>r.name===`legalhub_crm_pilot_${kind}_${mode}_v2`)
      if(!p||!p.rls||p.owner||p.command!=='r'||p.permissive!==(mode==='allow')||!p.rolesExact||!p.withCheckAbsent||!p.predicateMatches)throw Error('MCP_CRM_DB_SCOPE_REFUSED')
    }
  }
  const [escape]=await tx.$queryRaw<{unsafe:boolean}[]>`SELECT EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname NOT IN('pg_catalog','information_schema') AND n.nspname NOT LIKE 'pg_temp_%' AND (pg_get_userbyid(p.proowner)=current_user OR (p.prosecdef AND has_function_privilege(current_user,p.oid,'EXECUTE')))) AS unsafe`
  if(!escape||escape.unsafe)throw Error('MCP_CRM_DB_SCOPE_REFUSED')
}
