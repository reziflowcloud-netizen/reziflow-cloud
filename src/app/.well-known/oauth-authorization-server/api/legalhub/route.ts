import {NextResponse} from 'next/server'
import {mcpHostingConfig,hostedDiscovery} from '@/lib/mcp/hostingConfig.mjs'
export const dynamic='force-dynamic'
export async function GET(){try{const config=mcpHostingConfig();return config?NextResponse.json(hostedDiscovery(config),{headers:{'Cache-Control':'no-store'}}):new NextResponse(null,{status:404})}catch{return NextResponse.json({error:'MCP_UNAVAILABLE'},{status:503})}}
