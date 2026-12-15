'use strict';
const AtlasAuditUI=(()=>{
const W=AtlasWorkspace,{el,dialog}=W;let cachedBytes=null,cached=null,timer=0,pending=null;
function btn(label,fn){const b=el('button',label,'tool-btn');b.type='button';b.onclick=fn;return b}
function refreshBadge(){const b=P.querySelector('#atlas-person-audit');if(!b)return;const items=cachedBytes===activeBytes?cached?.byPerson.get(String(selected))||[]:null;b.textContent=items===null?'Auditoria da pessoa':items.length?'Auditoria · '+items.length+' alerta(s)':'Auditoria · sem alertas';b.dataset.high=String(!!items?.some(a=>a.level==='Alta'))}
function getAudit(){
 if(!activeBytes)return Promise.reject(Error('Abra um GEDCOM primeiro.'));
 const bytes=activeBytes,persons=people;
 if(cachedBytes===bytes&&cached)return Promise.resolve(cached);
 if(pending?.bytes===bytes)return pending.promise;
 const promise=new Promise((resolve,reject)=>setTimeout(()=>{try{const data=AtlasAudit.inspect(decodeAtlasGedcom(bytes),persons);if(activeBytes===bytes){cachedBytes=bytes;cached=data;refreshBadge()}resolve(data)}catch(e){reject(e)}},0));
 pending={bytes,promise};promise.then(()=>{if(pending?.promise===promise)pending=null},()=>{if(pending?.promise===promise)pending=null});return promise;
}
function schedule(){clearTimeout(timer);timer=setTimeout(()=>{if(activeBytes)getAudit().catch(()=>{})},180)}
const normalize=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
function csvCell(v){let s=String(v??'');if(/^[\s\u0000-\u001f]*[=+\-@]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"'}
function auditDialog(personId=null){
 const bytes=activeBytes;if(!bytes)return;
 dialog(personId?'Auditoria da pessoa':'Auditoria genealógica',(box,error,d)=>{
  box.append(el('p','Alertas para investigação documental, não conclusões. Nenhum dado é corrigido automaticamente. Datas incertas sem limites seguros não geram alertas cronológicos.','edit-muted'),error);
  const status=el('p','Analisando coleção…');status.setAttribute('role','status');box.append(status);
  getAudit().then(data=>{
   if(!d.open||activeBytes!==bytes)return;
   const base=personId?data.byPerson.get(String(personId))||[]:data.alerts;
   const metrics=el('div',undefined,'audit-metrics');for(const level of ['Alta','Atenção','Informativa']){const cell=el('div',undefined,'audit-metric');cell.dataset.level=level;cell.append(el('strong',String(base.filter(a=>a.level===level).length)),el('small',level));metrics.append(cell)}box.append(metrics);
   const tools=el('div',undefined,'audit-tools'),search=el('input');search.type='search';search.placeholder='Buscar nome, ID ou descrição';search.setAttribute('aria-label','Buscar alertas');
   const level=el('select');level.setAttribute('aria-label','Prioridade');level.add(new Option('Todas as prioridades',''));for(const x of ['Alta','Atenção','Informativa'])level.add(new Option(x,x));
   const type=el('select');type.setAttribute('aria-label','Tipo de alerta');type.add(new Option('Todos os tipos',''));for(const [k,v] of Object.entries(AtlasAudit.kinds))if(base.some(a=>a.kind===k))type.add(new Option(v,k));
   tools.append(search,level,type);box.append(tools);
   const list=el('div',undefined,'audit-results'),pagination=el('div',undefined,'audit-pagination');box.append(list,pagination);
   let page=0,filtered=[];const size=30;
   function render(){
    const q=normalize(search.value.trim());filtered=base.filter(a=>(!level.value||a.level===level.value)&&(!type.value||a.kind===type.value)&&(!q||normalize([a.name,a.id,a.desc,a.type,...a.peopleIds.map(id=>people[id]?.name||id)].join(' ')).includes(q)));
    const pages=Math.max(1,Math.ceil(filtered.length/size));page=Math.max(0,Math.min(page,pages-1));status.textContent=filtered.length+' alerta(s) de '+base.length+' · '+data.people+' pessoas · '+data.families+' famílias';
    list.replaceChildren();for(const a of filtered.slice(page*size,(page+1)*size)){
     const row=el('article',undefined,'audit-alert');row.dataset.level=a.level;
     const title=el('div',undefined,'audit-alert-title');title.append(el('strong',a.type),el('small',a.level));row.append(title,el('small',a.name+' · '+a.id),el('p',a.desc));
     const links=el('div',undefined,'audit-links');for(const id of a.peopleIds.slice(0,8)){if(!people[id])continue;links.append(btn('Abrir '+people[id].name+' · '+id,()=>{if(activeBytes!==bytes)return;d.close();showPerson(id)}))}if(!links.children.length)links.append(el('small','Registro documental: revisar no GEDCOM ou no Prisma.'));row.append(links);list.append(row);
    }
    if(!filtered.length)list.append(el('p','Nenhum alerta para este filtro. Isso não garante a exatidão histórica dos dados.'));
    pagination.replaceChildren();const prev=btn('Anterior',()=>{page--;render()}),next=btn('Próxima',()=>{page++;render()});prev.disabled=page===0;next.disabled=page>=pages-1;pagination.append(prev,el('span',(page+1)+' / '+pages),next);
   }
   for(const control of [search,level,type])control.addEventListener(control===search?'input':'change',()=>{page=0;render()});
   box.append(btn('Exportar alertas filtrados (CSV)',()=>{const rows=[['Prioridade','Tipo','ID','Nome','Descrição','Pessoas relacionadas'],...filtered.map(a=>[a.level,a.type,a.id,a.name,a.desc,a.peopleIds.join(' | ')])];W.download(new TextEncoder().encode('\uFEFF'+rows.map(r=>r.map(csvCell).join(';')).join('\r\n')),'auditoria-atlas.csv')}));
   box.append(el('p','Critérios: longevidade > 115 anos; ausência de óbito após 110 anos; parentalidade abaixo de 13 ou acima de 65/85 anos; comparação conservadora por ano. Filiações não biológicas explicitamente identificadas são excluídas da idade parental. Duplicatas continuam no módulo próprio.','edit-muted'));render();
  }).catch(e=>{if(d.open){error.textContent=e.message;status.textContent='Não foi possível concluir a auditoria.'}});
 });
}
function decorate(id){const box=P.querySelector('.edit-actions');if(!box)return;const b=btn('Auditoria da pessoa',()=>auditDialog(id));b.id='atlas-person-audit';box.append(b);refreshBadge();if(cachedBytes!==activeBytes)schedule()}
function init(){document.getElementById('workspace-audit').onclick=()=>auditDialog();document.getElementById('fs-audit').onclick=()=>auditDialog()}
return {init,decorate,getAudit,open:auditDialog};
})();
