import {readFile,writeFile,mkdir,readdir,cp} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
const root=new URL('../',import.meta.url);
const html=await readFile(new URL('chaengyeojwo.html',root),'utf8');
const ruleText=html.match(/const AI_RULES = (\[[\s\S]*?\n  \]);/)?.[1];
if(!ruleText)throw Error('Missing v2 packing rules');
const rules=runInNewContext(ruleText).map(r=>({source:r.match.source,flags:r.match.flags,tag:r.tag,items:r.items}));
const types={html:'text/html; charset=utf-8',js:'text/javascript; charset=utf-8',svg:'image/svg+xml',png:'image/png',webmanifest:'application/manifest+json'};
const assets={};
for(const name of ['index.html','chaengyeojwo.html','calendar.html','connect.html','bluecloud.html'])assets[name]={data: (await readFile(new URL(name,root))).toString('base64'),type:types.html};
for(const name of await readdir(new URL('public/',root))){const ext=name.split('.').pop();if(types[ext])assets[name]={data:(await readFile(new URL('public/'+name,root))).toString('base64'),type:types[ext]}}
const template=await readFile(new URL('src/worker-template.mjs',root),'utf8');
const bc=await readFile(new URL('src/bluecloud.mjs',root),'utf8');
const output=template.replace('__BLUECLOUD__',()=>bc).replace('__ASSETS__',()=>JSON.stringify(assets)).replace('__RULES__',()=>JSON.stringify(rules));
await mkdir(new URL('dist/server/',root),{recursive:true});await writeFile(new URL('dist/server/index.js',root),output);
console.log('Built worker with',Object.keys(assets).length,'assets and',rules.length,'packing rules');

await cp(new URL('drizzle/',root),new URL('dist/drizzle/',root),{recursive:true});

await mkdir(new URL('dist/.openai/',root),{recursive:true});
await cp(new URL('.openai/hosting.json',root),new URL('dist/.openai/hosting.json',root));
await cp(new URL('drizzle/',root),new URL('dist/.openai/drizzle/',root),{recursive:true});
