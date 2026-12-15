'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../sw.js'),'utf8');
function fixture(status, pathname, stored){
 const handlers={},deleted=[];
 const cache={match:async()=>stored,keys:async()=>[new Request('https://example.test'+pathname+'?old=1'),new Request('https://example.test'+pathname)],delete:async req=>{deleted.push(req.url);return true},put:async()=>{}};
 const context={self:{registration:{scope:'https://example.test/'},location:{origin:'https://example.test'},addEventListener:(name,fn)=>handlers[name]=fn},caches:{open:async()=>cache},fetch:async()=>new Response('current',{status}),URL,Request,Response,AbortController,setTimeout,clearTimeout};
 vm.runInNewContext(source,context);
 const req=new Request('https://example.test'+pathname);
 let response;handlers.fetch({request:req,respondWith:r=>{response=r}});
 return {response,deleted};
}
test('removed public dossier is not served offline after an observed 404',async()=>{
 const f=fixture(404,'/pessoas/ABCD-123/index.html',new Response('old'));
 assert.equal((await f.response).status,404);
 assert.equal(f.deleted.length,2);
});
test('410 invalidates cached resource; 404 CSS keeps legacy compatibility',async()=>{
 const gone=fixture(410,'/galeria/photo.webp',new Response('old'));
 assert.equal((await gone.response).status,410);assert.equal(gone.deleted.length,2);
 const css=fixture(404,'/tema.css',new Response('old'));
 assert.equal(await (await css.response).text(),'old');assert.equal(css.deleted.length,0);
});
test('public NTA tools are excluded from the portal cache',()=>{
 assert.equal(fixture(200,'/nta/atlas/index.html',null).response,undefined);
});
