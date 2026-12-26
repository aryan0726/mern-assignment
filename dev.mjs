import {spawn} from 'node:child_process';
import {setTimeout as wait} from 'node:timers/promises';
const run = (cwd,args) => spawn(process.execPath,args,{cwd,stdio:'inherit'});
const api = run('server',['--env-file=.env','src/server.js']);
let web;
let stopping = false;
function stop(code) {
  if (stopping) return;
  stopping = true;
  web?.kill();
  api.kill();
  process.exitCode = code ?? 0;
}
process.on('SIGINT',()=>stop(0));
process.on('SIGTERM',()=>stop(0));
api.on('exit',stop);
for (let i=0; i<70 && !stopping; i++) {
  try {
    const res = await fetch('http://127.0.0.1:5000/api/v1/health',{signal:AbortSignal.timeout(800)});
    if ((await res.json()).data?.status === 'ok' && !stopping) {
      web = run('client',['node_modules/vite/bin/vite.js','--strictPort']);
      web.on('exit',stop);
      break;
    }
  } catch {}
  await wait(500);
}
if (!web && !stopping) {
  console.error('Check MongoDB and API port 5000.');
  stop(1);
}
