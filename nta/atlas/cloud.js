'use strict';
const AtlasCloud=(()=>{
const W=AtlasWorkspace,enabled=!!window.NTA_ACCOUNT_ID,limit=20*1024*1024,account=window.NTA_ACCOUNT_ID||'',storage='nta-atlas-cloud-v1-'+account;
let timer=0,working=false,initialized=false,notice='Sincronização desativada',failed=false,interval=0;
const {el,dialog}=W;
function status(s,error=false){notice=s;failed=error;const n=document.getElementById('atlas-cloud-status');if(n){n.textContent=s;n.dataset.error=String(error)}}
function state(){const x=JSON.parse(localStorage.getItem(storage)||'{}');return x&&typeof x==='object'&&!Array.isArray(x)?x:{}}
function setState(slot,value){const s=state();if(value)s[slot]=value;else delete s[slot];localStorage.setItem(storage,JSON.stringify(s))}
function linked(id){return Object.entries(state()).find(([slot,s])=>s.id===id&&/^[1-5]$/.test(slot))}
function button(t,fn){const b=el('button',t,'tool-btn');b.type='button';b.onclick=fn;return b}
function lock(fn){if(!enabled)throw Error('A nuvem só está disponível na edição autenticada.');if(!navigator.locks)throw Error('Este navegador não oferece bloqueio seguro entre abas. Use uma versão atualizada.');return navigator.locks.request(storage,async()=>{working=true;try{return await fn()}finally{working=false}})}
async function request(path='',opts={}){
 const r=await fetch('/api/atlas/trees'+path,{...opts,credentials:'same-origin',cache:'no-store',headers:{'X-NTA-Account':account,...opts.headers}});
 if(!r.ok&&r.status!==304){let message='Falha de comunicação ('+r.status+').';try{const j=await r.json();message=j.error||message}catch{}throw Object.assign(Error(message),{status:r.status})}return r
}
function pack(item){
 const encode=AtlasAdvanced.encode64;
 if(item.bytes.byteLength>limit||item.original.byteLength>limit)throw Error('GEDCOM excede o limite de sincronização.');
 const media=item.media||[],raw=item.bytes.byteLength+item.original.byteLength+media.reduce((s,m)=>s+m.bytes.byteLength,0);
 if(raw>Math.floor(limit*3/4))throw Error('A árvore e seus anexos excedem o limite de 20 MB do pacote na nuvem. A cópia local está preservada.');
 const payload={format:'NTA-ATLAS-CLOUD',version:1,name:item.name,demo:!!item.demo,gedcom:encode(item.bytes),original:encode(item.original),media:media.map(m=>({path:m.path,title:m.title,mime:m.mime,data:encode(m.bytes)}))};
 const blob=new Blob([JSON.stringify(payload)],{type:'application/octet-stream'});if(blob.size>limit)throw Error('Pacote excede 20 MB. A cópia local está preservada.');return blob
}
async function unpack(response){
 const blob=await response.blob();if(blob.size>limit)throw Error('Pacote remoto acima do limite.');
 const x=JSON.parse(await blob.text());if(x.format!=='NTA-ATLAS-CLOUD'||x.version!==1||typeof x.name!=='string'||!Array.isArray(x.media))throw Error('Pacote remoto incompatível.');
 const decode=AtlasAdvanced.decode64,bytes=decode(x.gedcom,limit),original=decode(x.original,limit);
 parseAtlasGedcom(decodeAtlasGedcom(bytes));parseAtlasGedcom(decodeAtlasGedcom(original));
 const mimeExt={'image/jpeg':'jpg','image/png':'png','image/webp':'webp','image/gif':'gif','application/pdf':'pdf'},paths=new Set();let total=0;
 const media=x.media.map(m=>{
  if(!Object.hasOwn(mimeExt,m.mime)||typeof m.path!=='string'||!new RegExp('^media/[A-Za-z0-9_-]+\\.'+mimeExt[m.mime]+'$').test(m.path)||paths.has(m.path)||typeof m.title!=='string')throw Error('Anexo remoto inválido.');
  paths.add(m.path);const bytes=decode(m.data,10*1024*1024);total+=bytes.byteLength;if(total>50*1024*1024||!AtlasAdvanced.validMedia(m.mime,bytes))throw Error('Anexo remoto inválido.');return {path:m.path,title:m.title.slice(0,200),mime:m.mime,bytes}
 });
 return {name:x.name.slice(0,200),demo:!!x.demo,bytes,original,media}
}
async function put(slot,item,etag){
 const body=pack(item),headers={'Content-Type':'application/octet-stream','X-Atlas-Name':encodeURIComponent(item.name.slice(0,200)),[etag?'If-Match':'If-None-Match']:etag||'*'};
 const response=await request('/'+slot,{method:'PUT',headers,body});const result=await response.json();if(!result.etag)throw Error('Servidor não confirmou a versão.');return result.etag
}
async function remote(slot,etag){const response=await request('/'+slot,{headers:etag?{'If-None-Match':etag}:{}});if(response.status===304)return null;const version=response.headers.get('ETag');if(!version)throw Error('Versão remota ausente.');return {etag:version,data:await unpack(response)}}
function displayIfCurrent(item,previous){const active=W.getActive();if(active?.id===previous.id&&active.revision===previous.revision&&!W.isBusy()){++loadTicket;W.display(item,selected)}}
async function sync(manual=false){
 if(!initialized||!enabled||working||W.isBusy()||document.visibilityState==='hidden'||(!manual&&document.querySelector('dialog[open]')))return;
 const active=W.getActive();if(!active){status('Importe uma árvore para iniciar a sincronização');return}
 try{await lock(async()=>{
  const pair=linked(active.id);if(!pair){status('Árvore somente local · sincronização não ativada');return}
  const [slot,s]=pair;if(s.conflict){status('Conflito de versões · abra Nuvem para resolver',true);return}
  const item=await W.get(active.id);if(!item)return;if(item.revision!==active.revision){status('Outra aba modificou esta árvore. Reabra a coleção local antes de sincronizar.',true);return}
  if(item.revision!==s.ack){
   status('Enviando versão local…');
   try{const etag=await put(slot,item,s.etag);setState(slot,{id:item.id,ack:item.revision,etag});status('Sincronizada · posição '+slot)}
   catch(e){if(e.status===409){setState(slot,{...s,conflict:true});status('Conflito de versões · nenhuma cópia sobrescrita',true)}else throw e}
   return
  }
  const result=await remote(slot,s.etag);if(!result){status('Sincronizada · posição '+slot);return}
  // Never apply a download over a local edit, even if another tab edited it during network IO.
  const latest=await W.get(item.id);if(!latest||latest.revision!==item.revision||W.isBusy()||(!manual&&document.querySelector('dialog[open]'))){status('Alteração local durante download · sincronize novamente',true);return}
  const next={...latest,...result.data,id:latest.id,revision:latest.revision+1,updated:Date.now(),history:[{bytes:latest.bytes,revision:latest.revision,at:Date.now(),label:'Antes da atualização da nuvem'},...(latest.history||[])].slice(0,15)};
  // Keep locally retained attachments from older revisions. The cloud snapshot only transports current files.
  const currentPaths=new Set(next.media.map(m=>m.path));
  const retained=(latest.media||[]).filter(m=>!currentPaths.has(m.path));
  if(next.media.reduce((n,m)=>n+m.bytes.byteLength,0)+retained.reduce((n,m)=>n+m.bytes.byteLength,0)>50*1024*1024)throw Error('A versão remota e os anexos históricos excedem o limite local. Abra a nuvem como nova cópia.');next.media.push(...retained);
  await W.write(next,latest.revision);setState(slot,{id:next.id,ack:next.revision,etag:result.etag});displayIfCurrent(next,latest);status('Versão da nuvem recebida · posição '+slot);
 })}catch(e){status(e.message+' · dados locais preservados',true)}
}
function schedule(){if(!enabled||!initialized)return;clearTimeout(timer);timer=setTimeout(sync,1500)}
function open(){
 if(!enabled)return;
 dialog('Minhas árvores na nuvem',(box,error,d)=>{
  box.append(el('p','A sincronização é opcional. Até cinco árvores, com pacote de até 20 MB cada, incluindo GEDCOM atual, original e anexos. O histórico permanece local. O armazenamento na nuvem não é criptografado ponta a ponta.','edit-muted'),error);
  const info=el('p',notice,'cloud-notice');info.dataset.error=String(failed);box.append(info);
  const list=el('div',undefined,'cloud-list');box.append(list);
  async function render(){
   const {slots}=await (await request()).json();if(!d.open)return;
   const map=state(),active=W.getActive();list.replaceChildren();
   for(const s of slots){
    const row=el('div',undefined,'edit-list'),link=map[s.slot],isCurrent=link&&active?.id===link.id;
    row.append(el('strong','Posição '+s.slot+' · '+(s.exists?s.name||'Árvore salva':'Vazia')),el('small',s.exists?Math.ceil(s.size/1024)+' KB · '+new Date(s.updated).toLocaleString('pt-BR'):'Disponível para vincular'));
    if(link)row.append(el('small',link.conflict?'Conflito de versões neste navegador':isCurrent?'Vinculada à árvore aberta':'Vinculada a outra árvore local'));
    if(!s.exists&&active&&!linked(active.id)&&!link){
     row.append(button('Ativar sincronização desta árvore',async()=>{if(!confirm('Enviar GEDCOM, original e anexos desta árvore ao armazenamento da sua conta?'))return;try{await lock(async()=>{if(linked(active.id)||state()[s.slot])throw Error('Árvore já vinculada. Atualize a lista.');const item=await W.get(active.id);if(!item)throw Error('Árvore local não encontrada.');const etag=await put(s.slot,item,null);setState(s.slot,{id:item.id,ack:item.revision,etag});status('Sincronização ativada · posição '+s.slot)});info.textContent=notice;await render()}catch(e){error.textContent=e.message}}))
    }
    if(s.exists){
     row.append(button(link?'Abrir nuvem como nova cópia':'Abrir árvore da nuvem',async()=>{if(link&&!confirm('A cópia local anterior será preservada e deixará de sincronizar. Abrir a nuvem como uma nova árvore vinculada?'))return;try{await lock(async()=>{const result=await remote(s.slot,null),item={...W.fresh(result.data.bytes,result.data.name,result.data.demo),...result.data};await W.write(item);setState(s.slot,{id:item.id,ack:item.revision,etag:result.etag});++loadTicket;W.display(item);status('Árvore da nuvem aberta · posição '+s.slot)});d.close()}catch(e){error.textContent=e.message}}))
    }
    if(link)row.append(button('Desvincular neste navegador',async()=>{if(!confirm('Parar a sincronização local? A árvore na nuvem e a cópia local serão mantidas.'))return;try{await lock(()=>{setState(s.slot,null);status('Sincronização desativada neste navegador')});info.textContent=notice;await render()}catch(e){error.textContent=e.message}}));
    list.append(row)
   }
  }
  box.append(button('Sincronizar árvore aberta agora',async()=>{await sync(true);info.textContent=notice;info.dataset.error=String(failed);try{await render()}catch(e){error.textContent=e.message}}));
  render().catch(e=>error.textContent=e.message)
 })
}
function init(){if(!enabled)return;for(const id of ['fs-cloud','workspace-cloud']){const b=document.getElementById(id);b.hidden=false;b.onclick=open}document.getElementById('atlas-cloud-status').hidden=false;initialized=true;window.addEventListener('focus',schedule);window.addEventListener('online',schedule);document.addEventListener('visibilitychange',()=>{if(!document.hidden)schedule()});interval=setInterval(sync,60000);schedule()}
return {init,schedule,pack,unpack};
})();