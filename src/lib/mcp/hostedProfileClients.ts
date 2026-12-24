import {PrismaClient} from '@prisma/client'
import type {HostedConfig} from './hostedProfileAttestation'
type Clients={profileDigest:string;auth:PrismaClient;reader:PrismaClient;private:PrismaClient}
const registryKey=Symbol.for('legalhub.mcp.hosted-profile-v2.clients')

// Next may bundle App Router and Pages independently in one JavaScript isolate.
// A module-local singleton would multiply pools. One process-global record is
// deliberately separate from ordinary globalForPrisma and refuses mixed inputs.
export function hostedProcessClients(config:HostedConfig){
  const globals=globalThis as unknown as {[key:symbol]:Clients|undefined}
  const retained=globals[registryKey]
  if(retained){if(retained.profileDigest!==config.profileDigest)throw Error('MCP_HOSTED_PROCESS_CONFIGURATION_REFUSED');return retained}
  const clients={profileDigest:config.profileDigest,auth:new PrismaClient({datasourceUrl:config.authUrl,log:[]}),reader:new PrismaClient({datasourceUrl:config.crmUrl,log:[]}),private:new PrismaClient({datasourceUrl:config.privateUrl,log:[]})}
  globals[registryKey]=clients
  return clients
}
