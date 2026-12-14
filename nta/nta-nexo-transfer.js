'use strict';
/* Local, explicit, expiring handoff between Atlas and Nexo. No network or automatic imports. */
const NTANexoTransfer=(()=>{
 const FORMAT='NTA-NEXO-TRANSFER-1',TTL=24*60*60*1000,MAX=100*1024*1024;
 const bytes=x=>x instanceof Uint8Array?x:new Uint8Array(x);
 async function hash(x){const a=bytes(x);if(!a.length||a.length>MAX)throw Error('Arquivo vazio ou superior a 100 MB. Use a exportação GEDCOM para arquivos maiores.');return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',a)),v=>v.toString(16).padStart(2,'0')).join('')}
 function decode(x){const a=bytes(x);let e='utf-8';if(a[0]===255&&a[1]===254||a[1]===0&&a[3]===0)e='utf-16le';else if(a[0]===254&&a[1]===255||a[0]===0&&a[2]===0)e='utf-16be';return new TextDecoder(e,{fatal:true}).decode(a)}
 function valid(x,now=Date.now()){if(!x||x.format!==FORMAT||!['master','ready'].includes(x.status)||!x.token||!x.treeId||!Number.isInteger(x.revision)||!Number.isFinite(x.expires)||x.expires<=now)throw Error('Transferência inexistente, expirada ou inválida. Inicie novamente no Atlas.');return x}
 async function prepare(item,person='',now=Date.now()){
  if(!item?.id||!Number.isInteger(item.revision)||!item.bytes)throw Error('Salve a árvore no Atlas antes de enviar ao Nexo.');
  return {format:FORMAT,token:crypto.randomUUID(),status:'master',treeId:item.id,revision:item.revision,name:item.name,person,base:bytes(item.bytes).slice().buffer,baseHash:await hash(item.bytes),expires:now+TTL};
 }
 async function checkMaster(x,masterBytes){valid(x);if(await hash(masterBytes)!==x.baseHash||await hash(x.base)!==x.baseHash)throw Error('O mestre não é a cópia original enviada pelo Atlas. Recomece a transferência.')}
 async function complete(x,masterBytes,resultText){
  valid(x);if(x.status!=='master')throw Error('Já há um resultado aguardando revisão no Atlas.');
  await checkMaster(x,masterBytes);
  const result=new TextEncoder().encode(resultText).buffer;
  return {...x,status:'ready',result,resultHash:await hash(result)};
 }
 // Independent structural verification, keeping master record identifiers and private Atlas subtrees.
 const shape=n=>[n.tag,n.value,n.children.map(shape)],signature=n=>JSON.stringify(shape(n));
 function preview(C,baseText,resultText){
  const parse=t=>C.parse(t.replace(/\n[\r\n]+$/,'\n')),a=parse(baseText),b=parse(resultText);
  if(a.version!==b.version)throw Error('A versão GEDCOM mudou. Não é possível substituir a árvore mestre.');
  const errors=C.validate(b);if(errors.length)throw Error('O resultado tem '+errors.length+' problema(s) estrutural(is). Revise no Nexo/Crivo.');
  const A=C.index(a),B=C.index(b);let altered=0;const changed=[],added=[];
  for(const [id,r] of A){const q=B.get(id);if(!q||q.tag!==r.tag)throw Error('Registro mestre ausente ou alterado de tipo: '+id);
   const protectedBlocks=n=>[...C.walk(n)].filter(([x])=>/^_(?:ATLASID|ATASK|ABIO|APORTRAIT|APLACE|AEVENT|AIMPORT|APARENT|AROLE|ATAG|ATYPE)$/.test(x.tag)).map(([x])=>signature(x));
   const blocks=new Map();for(const s of protectedBlocks(q))blocks.set(s,(blocks.get(s)||0)+1);for(const s of protectedBlocks(r)){if(!blocks.get(s))throw Error('O resultado modificou dados privados protegidos do Atlas: '+id);blocks.set(s,blocks.get(s)-1)}
   if(signature(r)!==signature(q)){altered++;if(changed.length<30)changed.push({id,tag:r.tag,name:r.tag==='INDI'?C.label(r):id});}
  }
  for(const [id,r] of B)if(!A.has(id)&&added.length<30)added.push({id,tag:r.tag,name:r.tag==='INDI'?C.label(r):id});
  const counts=d=>{const m=C.model(d);return {people:m.people.size,families:m.families.size,records:C.index(d).size}};
  return {before:counts(a),after:counts(b),altered,changed,added};
 }
 async function verify(C,x,item){
  valid(x);if(x.status!=='ready')throw Error('O Nexo ainda não devolveu um resultado.');
  if(!item||x.treeId!==item.id||x.revision!==item.revision)throw Error('A árvore ativa ou sua revisão mudou. Não substitua dados novos; reinicie a mesclagem com a versão atual.');
  await checkMaster(x,item.bytes);if(await hash(x.result)!==x.resultHash)throw Error('O resultado está corrompido.');
  return preview(C,decode(item.bytes),decode(x.result));
 }
 let dbPromise;
 function db(){return dbPromise??=new Promise((resolve,reject)=>{const r=indexedDB.open('nta-nexo-transfer-v1',1);r.onupgradeneeded=()=>r.result.createObjectStore('exchange');r.onsuccess=()=>resolve(r.result);r.onerror=()=>{dbPromise=null;reject(r.error)};r.onblocked=()=>{dbPromise=null;reject(Error('Armazenamento de troca ocupado. Feche abas antigas.'))}})}
 async function transaction(fn){const d=await db();return new Promise((resolve,reject)=>{const tx=d.transaction('exchange','readwrite'),store=tx.objectStore('exchange'),q=store.get('active');let value,error;q.onsuccess=()=>{try{let old=q.result;if(old&&old.expires<=Date.now()){store.delete('active');old=null}value=fn(old,store)}catch(e){error=e;tx.abort()}};tx.oncomplete=()=>resolve(value);tx.onabort=()=>reject(error||tx.error||Error('Não foi possível gravar a transferência.'));tx.onerror=()=>reject(tx.error)})}
 const read=()=>transaction(old=>old||null);
 const send=x=>transaction((old,store)=>{valid(x);if(old)throw Error('Há uma transferência em andamento. Receba o resultado ou encerre a troca anterior.');store.put(x,'active');return x});
 const deliver=x=>transaction((old,store)=>{valid(x);if(!old||old.token!==x.token||old.status!=='master'||x.status!=='ready')throw Error('A transferência mudou. Reabra o Nexo pelo Atlas.');store.put(x,'active');return x});
 const clear=token=>transaction((old,store)=>{if(old?.token===token){store.delete('active');return true}return false});
 return {FORMAT,hash,decode,prepare,valid,checkMaster,complete,preview,verify,read,send,deliver,clear};
})();
if(typeof module!=='undefined')module.exports=NTANexoTransfer;
