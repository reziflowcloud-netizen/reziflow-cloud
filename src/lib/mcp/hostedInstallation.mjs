// Server/Edge-only v4 installation contract. No I/O, credentials or activation.
// v2/v3 deployment-specific documents are deliberately outside this resolver.
const fail=()=>{throw Error('MCP_HOSTED_INSTALLATION_REFUSED')};
const exact=(value,keys)=>value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).sort().join(',')===[...keys].sort().join(',');
const rootKeys=['version','issuer','projectId','environment','sharedDemoBindingSha256','ingress','crm','private','publisher','pilots','clients','capacity'];
const capacityKeys=['status','mechanism','admissionScope','instanceUnit','reference','verifiedAt','expiresAt','projectId','bindingKind','credentialScopeSha256','hardMaxInstances','authPool','readerPool','privatePool','publisherPool','publisherInstances','crmAllocation','privateAllocation','crmServerMaxConnections','privateServerMaxConnections','authRoleLimit','readerRoleLimit','privateRoleLimit','publisherRoleLimit','crmClusterHash','privateClusterHash','crmTargetHash','privateTargetHash','crmRouteHash','privateRouteHash','crmReservedConnections','privateReservedConnections','crmHeadroom','privateHeadroom'];
export function installationCredentialScopeDocument(profile){
  const c=profile.capacity;
  return JSON.stringify({version:1,kind:'project-credential-set-v1',projectId:profile.projectId,
    crm:{targetHash:profile.crm.targetHash,routeHash:profile.crm.routeHash,authRole:profile.crm.authRole,readerRole:profile.crm.readerRole,authPool:c.authPool,readerPool:c.readerPool},
    private:{targetHash:profile.private.targetHash,routeHash:profile.private.routeHash,role:profile.private.role,pool:c.privatePool},
    publisher:{role:profile.publisher.role,instances:c.publisherInstances,pool:c.publisherPool}});
}
function installationCapacity(profile,now){
  const c=profile.capacity,integer=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
  if(c.status!=='verified'||c.mechanism!=='hard-instance-admission-v1'||c.admissionScope!=='credential-set-all-revisions'||c.instanceUnit!=='node-runtime-isolate'
    ||typeof c.reference!=='string'||c.reference.length<8||c.reference.length>160||c.publisherPool!==1||c.publisherInstances!==0||c.publisherRoleLimit!==1||c.privatePool!==2)fail();
  for(const key of ['authPool','readerPool'])if(!integer(c[key],1,2))fail();
  if(!integer(c.hardMaxInstances,1,16))fail();
  for(const key of ['crmAllocation','privateAllocation','authRoleLimit','readerRoleLimit','privateRoleLimit'])if(!integer(c[key],1,64))fail();
  for(const key of ['crmServerMaxConnections','privateServerMaxConnections'])if(!integer(c[key],4,100000))fail();
  for(const key of ['crmReservedConnections','privateReservedConnections'])if(!integer(c[key],0,100000))fail();
  for(const key of ['crmHeadroom','privateHeadroom'])if(!integer(c[key],1,100000))fail();
  for(const key of ['crmClusterHash','privateClusterHash','crmTargetHash','privateTargetHash','crmRouteHash','privateRouteHash'])if(!/^[a-f0-9]{64}$/.test(c[key]))fail();
  const verified=Date.parse(c.verifiedAt),expires=Date.parse(c.expiresAt);
  if(!Number.isFinite(verified)||!Number.isFinite(expires)||verified>now+30000||expires<=now||expires<=verified||expires-verified>86400000)fail();
  if(c.crmTargetHash!==profile.crm.targetHash||c.privateTargetHash!==profile.private.targetHash||c.crmRouteHash!==profile.crm.routeHash||c.privateRouteHash!==profile.private.routeHash)fail();
  const crm=c.hardMaxInstances*(c.authPool+c.readerPool),priv=c.hardMaxInstances*c.privatePool;
  if(c.crmAllocation<crm||c.privateAllocation<priv||c.crmAllocation>=c.crmServerMaxConnections||c.privateAllocation>=c.privateServerMaxConnections
    ||c.authRoleLimit!==c.hardMaxInstances*c.authPool||c.readerRoleLimit!==c.hardMaxInstances*c.readerPool||c.privateRoleLimit!==c.hardMaxInstances*c.privatePool)fail();
  if(c.crmClusterHash===c.privateClusterHash){if(c.crmServerMaxConnections!==c.privateServerMaxConnections||c.crmReservedConnections!==c.privateReservedConnections||c.crmAllocation+c.privateAllocation+c.crmHeadroom+c.privateHeadroom>c.crmServerMaxConnections-c.crmReservedConnections)fail();}
  else if(c.crmAllocation+c.crmHeadroom>c.crmServerMaxConnections-c.crmReservedConnections||c.privateAllocation+c.privateHeadroom>c.privateServerMaxConnections-c.privateReservedConnections)fail();
}
export function resolveHostedInstallation(profile,builtDocument,now=Date.now()){
  try{
    if(!exact(profile,rootKeys)||profile.version!==4||!Array.isArray(profile.pilots)||profile.pilots.length!==1||!exact(profile.ingress,['kind','projectId','environment'])||!exact(profile.capacity,capacityKeys))fail();
    installationCapacity(profile,now);
    const c=profile.capacity,built=JSON.parse(builtDocument.json);
    if(c.bindingKind!=='project-credential-set-v1'||c.projectId!==profile.projectId||!/^[a-f0-9]{64}$/.test(c.credentialScopeSha256)
      ||profile.ingress.kind!=='vercel'||profile.ingress.projectId!==profile.projectId||profile.ingress.environment!==profile.environment
      ||built.projectId!==profile.projectId||built.environment!==profile.environment||!/^dpl_[A-Za-z0-9]{8,100}$/.test(built.deploymentId))fail();
    // Only the effective ingress is derived. The immutable capacity receipt and
    // raw template remain unchanged; their digest is always the prebuild input.
    return {...profile,deploymentId:built.deploymentId,ingress:{...profile.ingress,deploymentId:built.deploymentId}};
  }catch{return fail();}
}
