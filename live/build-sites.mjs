import {mkdir,readdir,readFile,writeFile} from 'node:fs/promises';
import {gzipSync} from 'node:zlib';
import {build} from 'vite';

await build({configFile:'live/vite.config.ts'});
const assets={};
const types={css:'text/css; charset=utf-8',js:'text/javascript; charset=utf-8',png:'image/png',webp:'image/webp',svg:'image/svg+xml',woff2:'font/woff2'};
for(const file of await readdir('live-dist/assets')) {
  const type=types[file.split('.').pop()];
  if(!type)throw Error('Unsupported asset: '+file);
  assets['/assets/'+file]={type,body:gzipSync(await readFile('live-dist/assets/'+file)).toString('base64')};
}
const html=await readFile('live-dist/live/index.html','utf8');
const gateway=(await readFile('live/gateway.mjs','utf8')).replace('export function createGateway','function createGateway');
const assistant=(await readFile('live/assistant-handler.mjs','utf8')).replace('export async function handleAssistant','async function handleAssistant');
const handler=(await readFile('live/sites-handler.mjs','utf8')).replace("import {createGateway} from './gateway.mjs';",'').replace("import {handleAssistant} from './assistant-handler.mjs';",'').replace('export const siteHeaders','const siteHeaders').replace('export function createSiteHandler','function createSiteHandler');
await mkdir('dist/server',{recursive:true});
await mkdir('dist/.openai',{recursive:true});
await writeFile('dist/server/index.js',gateway+'\n'+assistant+'\n'+handler+'\nconst handle=createSiteHandler('+JSON.stringify({html,assets})+');\nexport default {fetch:handle};\n');
await writeFile('dist/.openai/hosting.json',await readFile('.openai/hosting.json'));
console.log('Private TEMİZ Worker built from the current live application.');
