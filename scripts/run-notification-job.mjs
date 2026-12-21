// Operator CLI keeps its original atomic filesystem checkpoint adapter.
import {readFile,writeFile,rename,mkdir} from 'node:fs/promises'
import {dirname,resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {randomUUID} from 'node:crypto'
import {runNotificationJob as runCore} from '../src/lib/notificationJobCore.mjs'
export async function runNotificationJob(options){
  const checkpoint=options.checkpoint
  const checkpointStore=options.checkpointStore||{
    read:async()=>JSON.parse(await readFile(checkpoint,'utf8')),
    write:async state=>{await mkdir(dirname(checkpoint),{recursive:true});const temporary=checkpoint+'.'+randomUUID()+'.tmp';await writeFile(temporary,JSON.stringify(state),{mode:0o600});await rename(temporary,checkpoint)},
  }
  return runCore({...options,checkpointStore})
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const metrics = await runNotificationJob({ origin: process.env.NOTIFICATION_JOB_ORIGIN || '', secret: process.env.CRON_SECRET, initialCursor: process.env.NOTIFICATION_JOB_MODE === 'daily' ? 'case:' : null, checkpoint: resolve(process.env.NOTIFICATION_JOB_CHECKPOINT || '.qa/notification-job-checkpoint.json') })
  console.log(JSON.stringify(metrics))
  // A bounded continuation is successful; the next cadence resumes the checkpoint.
}
