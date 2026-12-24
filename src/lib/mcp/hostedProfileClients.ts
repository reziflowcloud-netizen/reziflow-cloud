import {PrismaClient} from '@prisma/client'
import type {HostedConfig} from './hostedProfileAttestation'
import {createCrmPilotClients,crmProfilesFromHostedConfig} from './crmPilotProfiles'
type Clients={profileDigest:string;auth:PrismaClient;reader:PrismaClient;private:PrismaClient}
const registryKey=Symbol.for('legalhub.mcp.hosted-profile-v2.clients')

// Next may bundle App Router and Pages independently in one JavaScript isolate.
// A module-local singleton would multiply pools. One process-global record is
// deliberately separate from ordinary globalForPrisma and refuses mixed inputs.
export function hostedProcessClients(config:HostedConfig){
  const globals=globalThis as unknown as {[key:symbol]:Clients|undefined}
  const retained=globals[registryKey]
  if(retained){if(retained.profileDigest!==config.profileDigest)throw Error('MCP_HOSTED_PROCESS_CONFIGURATION_REFUSED');return retained}
  const crm=createCrmPilotClients(crmProfilesFromHostedConfig(config),config.profile.private.targetHash,options=>new PrismaClient(options))
  if(crm.status!=='READY')throw Error('MCP_CRM_PROFILE_UNAVAILABLE')
  const clients={profileDigest:config.profileDigest,auth:crm.auth,reader:crm.reader,private:new PrismaClient({datasourceUrl:config.privateUrl,log:[]})}
  globals[registryKey]=clients
  return clients
}
