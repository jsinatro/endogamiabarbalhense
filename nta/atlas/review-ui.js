'use strict';
/* The review center is available only inside an authenticated local publisher. */
const AtlasReview=(()=>{
 const W=AtlasWorkspace,{el}=W,M=AtlasReviewModel;
 let enabled=false,collection='',state={kind:'audit',query:'',page:0,anchor:''},cache=null;
 const btn=(label,fn,primary=false)=>{const b=el('button',label,'tool-btn'+(primary?' edit-primary':''));b.type='button';b.onclick=fn;return b};
 const valid=()=>enabled&&W.getActive()&&!W.getActive().demo&&activeBytes;
 function activate(){enabled=true;if(typeof selected!=='undefined')decorate(selected)}
 function currentState(){
  const item=W.getActive();if(item.id!==collection){collection=item.id;state={kind:'audit',query:'',page:0,anchor:''};cache=null}
  if(!people[state.anchor])state.anchor=people[fsRoot]?fsRoot:people[selected]?selected:Object.keys(people)[0]||'';
  return state;
 }
 async function load(){
  const bytes=activeBytes,persons=people,{anchor}=currentState();
  if(cache?.bytes===bytes&&cache.anchor===anchor)return cache.data;
  const audit=await AtlasAuditUI.getAudit();if(bytes!==activeBytes)throw Error('O acervo mudou. Abra a revisão novamente.');
  const doc=AtlasEdit.parse(decodeAtlasGedcom(bytes)),data=M.inspect(persons,doc,AtlasRecords.events(doc),audit,anchor);
  cache={bytes,anchor,data};return data;
 }
 function act(id,issue){
  showPerson(id);const a=issue.action;if(!a)return;
  if(a.type==='audit')return AtlasAuditUI.open(id);
  if(a.type==='status')return applyFsTab('facts');
  if(a.type==='family')return applyFsTab('family');
  if(a.type==='sources')return AtlasSourceUI.manage(id);
  if(a.type==='relative'){
   // The existing validated flow asks which family and checks every link.
   return W.relationship(id,{role:a.role});
  }
  if(a.type==='event'){
   if(a.events.length>1){applyFsTab('facts');return}
   if(a.tag==='DEAT'&&!a.events.length){applyFsTab('facts');return}
   return AtlasRecordUI.eventForm(id,a.events[0]||null,a.tag);
  }
 }
 const actionLabel=i=>i.action?.type==='event'?(i.action.events.length>1||i.action.tag==='DEAT'&&!i.action.events.length?'Conferir dados vitais':'Editar '+(i.action.tag==='BIRT'?'nascimento':'falecimento')):i.action?.type==='relative'?'Procurar '+(i.action.role==='father'?'pai':'mãe'):i.action?.type==='sources'?'Vincular fonte':i.action?.type==='family'?'Revisar família':i.action?.type==='audit'?'Investigar alerta':'Conferir ficha';
 function open(personId=''){
  if(!valid())return;const st=currentState(),bytes=activeBytes;
  W.dialog(personId?'Revisar esta pessoa':'Qualidade do GEDCOM',(box,error,d)=>{
   d.classList.add('atlas-review-dialog');
   box.append(el('p','Aperfeiçoe a árvore com base em documentos. O Atlas não corrige, não exclui e não inventa informações automaticamente.','edit-muted'));
   const controls=el('div',undefined,'atlas-review-controls'),filter=el('select'),search=el('input');
   filter.setAttribute('aria-label','Tipo de pendência');search.type='search';search.placeholder='Nome, ID ou local';search.setAttribute('aria-label','Pesquisar pessoas');search.value=personId?'':st.query;
   const stats=el('p','Analisando o GEDCOM…','edit-muted');stats.setAttribute('role','status');
   const reference=el('div',undefined,'atlas-review-anchor'),metrics=el('div',undefined,'atlas-review-metrics'),summary=el('p','','edit-muted'),list=el('div',undefined,'atlas-review-list'),pager=el('div',undefined,'audit-pagination');
   const tools=el('div',undefined,'admin-actions');
   tools.append(btn('Auditoria completa',()=>{d.close();AtlasAuditUI.open(personId||null)}),btn('Possíveis duplicatas',()=>{d.close();document.getElementById('workspace-duplicates')?.click()}));
   controls.append(filter,search);box.append(stats,reference,metrics,controls,summary,list,pager,tools,error);
   let kind=personId?'all':st.kind,page=personId?0:st.page,data=null,serial=0;
   const draw=()=>{
    if(!data||bytes!==activeBytes||!d.open)return;
    const q=String(search.value).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
    const norm=s=>String(s).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
    const rows=data.rows.filter(r=>(!personId||r.id===personId)&&(kind==='all'||r.issues.some(i=>i.kind===kind))&&q.split(/\s+/).every(v=>norm([r.name,r.id,r.place].join(' ')).includes(v)));
    const pages=Math.max(1,Math.ceil(rows.length/24));page=Math.max(0,Math.min(page,pages-1));
    if(!personId){st.kind=kind;st.query=search.value;st.page=page}
    summary.textContent=rows.length+' pessoa(s) neste filtro. '+(M.categories[kind]?.help||'Uma pessoa pode ter mais de uma necessidade de pesquisa.');
    list.replaceChildren();
    for(const r of rows.slice(page*24,(page+1)*24)){
     const row=el('article',undefined,'atlas-review-row'),head=el('div',undefined,'atlas-review-person');
     head.append(el('strong',r.name),el('small',[r.id,(r.birthYear||'?')+' — '+(r.deathYear||'?'),r.place].filter(Boolean).join(' · ')));
     const top=el('div',undefined,'atlas-review-rowhead');top.append(head,btn('Abrir ficha',()=>{if(bytes!==activeBytes)return;d.close();showPerson(r.id)}));row.append(top);
     for(const i of r.issues.filter(i=>kind==='all'||i.kind===kind)){
      const line=el('div',undefined,'atlas-review-issue'),copy=el('div');copy.append(el('strong',M.categories[i.kind].label),el('small',i.detail));line.append(copy,btn(actionLabel(i),()=>{if(bytes!==activeBytes)return;d.close();act(r.id,i)}));row.append(line);
     }list.append(row);
    }
    if(!rows.length)list.append(el('p','Nenhuma pendência para este filtro. Isso não confirma a exatidão histórica dos registros.'));
    const back=btn('Anterior',()=>{page--;draw()}),next=btn('Próxima',()=>{page++;draw()});back.disabled=page===0;next.disabled=page===pages-1;pager.replaceChildren(back,el('span',(page+1)+' / '+pages),next);
   };
   async function refresh(){
    const ticket=++serial;stats.textContent='Analisando o GEDCOM…';controls.hidden=true;
    try{const result=await load();if(!d.open||ticket!==serial||bytes!==activeBytes)return;data=result;const scoped=personId?data.rows.filter(r=>r.id===personId):data.rows;
     stats.textContent=scoped.length+' '+(personId?'pessoa':'pessoa(s)')+' com itens de pesquisa'+(!personId?' de '+data.total+' cadastradas':'')+(!personId&&data.recordAlerts?' · '+data.recordAlerts+' alerta(s) de registros sem pessoa identificada (auditoria completa)':'');
     filter.replaceChildren(new Option('Todas as pendências ('+scoped.length+')','all'));
     for(const [key,c] of Object.entries(M.categories)){const n=personId?scoped.filter(r=>r.issues.some(i=>i.kind===key)).length:data.counts[key];filter.add(new Option(c.label+' ('+n+')',key))}
     filter.value=kind;controls.hidden=false;
     metrics.replaceChildren();if(!personId)for(const k of ['audit','disconnected','origins','sources']){
      const b=btn('',()=>{kind=k;filter.value=k;page=0;draw()});b.append(el('strong',String(data.counts[k])),el('small',M.categories[k].label));metrics.append(b)
     }
     reference.replaceChildren(el('small','Referência de conexão: '+(people[st.anchor]?.name||'Não definida')+' · '+(data.connected??'—')+' pessoas conectadas'));
     if(people[selected]&&selected!==st.anchor)reference.append(btn('Usar ficha atual como referência',()=>{st.anchor=selected;page=0;refresh()}));
     draw();
    }catch(e){if(d.open&&ticket===serial){stats.textContent='Não foi possível analisar a coleção.';error.textContent=e.message}}
   }
   filter.onchange=()=>{kind=filter.value;page=0;draw()};search.oninput=()=>{page=0;draw()};refresh();
  });
 }
 function decorate(id){
  if(!valid()||!people[id])return;
  const header=P.querySelector('.edit-actions');if(!header||header.querySelector('#atlas-review-person'))return;
  const b=btn('Revisar dados',()=>open(id));b.id='atlas-review-person';header.append(b);
  // No asynchronous badge or private content outside the authenticated session.
 }
 return {activate,open,decorate};
})();
