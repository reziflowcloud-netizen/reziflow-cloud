// Observed on the isolated Node 24 dub1 deployment. No prefix-based allowances.
export const platformNames=[
  'AWS_DEFAULT_REGION','AWS_REGION','LANG','NODE_OPTIONS','NODE_PATH','NOW_REGION','NX_DAEMON','PWD','TZ',
  'TURBO_CACHE','TURBO_DOWNLOAD_LOCAL_ENABLED','TURBO_PLATFORM_ENV','TURBO_REMOTE_ONLY','TURBO_RUN_SUMMARY',
  'VERCEL_AUTOMATION_BYPASS_SECRET','VERCEL_CACHE_HANDLER_MEMORY_CACHE','VERCEL_CONNECT_GUARD','VERCEL_DEPLOYMENT_KEY','VERCEL_FLUID',
  'VERCEL_GIT_PREVIOUS_SHA','VERCEL_HANDLER','VERCEL_VDC_REMOTE_CACHE_ENABLED',
  'VERCEL_SKEW_PROTECTION_ENABLED','VERCEL_GIT_PROVIDER','VERCEL_GIT_REPO_SLUG','VERCEL_GIT_REPO_OWNER',
  'VERCEL_GIT_REPO_ID','VERCEL_GIT_COMMIT_REF','VERCEL_GIT_COMMIT_SHA','VERCEL_GIT_COMMIT_MESSAGE',
  'VERCEL_GIT_COMMIT_AUTHOR_LOGIN','VERCEL_GIT_COMMIT_AUTHOR_NAME','VERCEL_GIT_PULL_REQUEST_ID'
]
export const requestMetadata=['TRACEPARENT','TRACESTATE','VERCEL_PARENT_SPAN_ID','VERCEL_IPC_PATH']

// Vercel's production Node 24 launcher injects these before the handler.
const launcher={
  LD_PRELOAD:'/opt/rust/connect_guard.so',
  LD_LIBRARY_PATH:'/var/lang/lib:/lib64:/usr/lib64:/var/runtime:/var/runtime/lib:/var/task:/var/task/lib:/opt/lib',
  OPENSSL_CONF:'/opt/rust/openssl/openssl-pqc-aws-node.cnf',
  SHLVL:'0'
}
export function launcherNames(){
  return process.env.VERCEL==='1' ? Object.keys(launcher).filter(k=>process.env[k]===launcher[k]) : []
}
