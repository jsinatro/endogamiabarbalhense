'use strict';
/* Only initialized after the loopback publisher verifies its session. */
const AtlasAdmin=(()=>{
 const W=()=>AtlasWorkspace,el=(...a)=>W().el(...a),btn=(label,fn,primary=false)=>{
  const b=el('button',label,'tool-btn'+(primary?' edit-primary':''));b.type='button';b.onclick=fn;return b;
 };
 let installed=false,mergeBusy=false;
 const current=()=>{const a=W().getActive();return a&&!a.demo&&a.bytes?a:null};
 function needsMaster(){
  W().dialog('Abra o seu GEDCOM mestre',(box,error,d)=>{
   box.append(el('p','Importe uma única vez a versão privada oficial, com vivos e falecidos. O Atlas salva as próximas alterações neste computador.'));
   box.append(btn('Escolher GEDCOM mestre',()=>{d.close();document.getElementById('ged-file').click()},true),btn('Abrir acervo já salvo',()=>{d.close();document.getElementById('fs-library').click()}));
  });
 }
 function guarded(action){return ()=>{if(!current()){needsMaster();return}if(W().isBusy()||mergeBusy){feedback('Aguarde a operação atual.',true);return}action()}}
 function details(p,id){
  const parents=[p.fatherId,p.motherId].filter(Boolean).map(x=>people[x]?.name).filter(Boolean);
  return [[p.birthYear||'?',p.deathYear||'?'].join(' – '),p.birthPlace||p.deathPlace,parents.length?'Pais: '+parents.join(' e '):'',p.familySearchId||id].filter(Boolean).join(' · ');
 }
 function personSearch(title,onPick){
  const item=current();if(!item)return needsMaster();
  // Index explicit FamilySearch IDs once, including exact shared-note declarations.
  let indexed=people;
  try{const parsed=NexoBatch.parse(NTANexoTransfer.decode(item.bytes),item.name),ids=new Map(parsed.records.filter(r=>r.type==='INDI'&&r.fs.length===1).map(r=>[r.id.replace(/^@|@$/g,''),r.fs[0]]));indexed=Object.fromEntries(Object.entries(people).map(([id,p])=>[id,{...p,familySearchId:ids.get(id)||p.familySearchId}]))}catch{}
  W().dialog(title,(box,error,d)=>{
   const query=el('input');query.type='search';query.placeholder='Nome, sobrenome, ano ou ID';query.setAttribute('aria-label','Buscar pessoa');
   const list=el('div',undefined,'admin-results'),status=el('p','Digite um nome para localizar a pessoa.','edit-muted');status.setAttribute('aria-live','polite');
   box.append(query,status,list,error);
   const draw=()=>{
    if(W().getActive()!==item){error.textContent='O acervo mudou. Reabra a busca.';list.replaceChildren();return}
    const found=AtlasAdminModel.search(indexed,query.value);list.replaceChildren();
    status.textContent=!query.value.trim()?'Digite um nome para localizar a pessoa.':!found.length?'Nenhuma pessoa encontrada.':found.length>40?'Mais de 40 resultados. Refine a busca.':found.length+' resultado(s)';
    for(const [id,p] of found.slice(0,40)){
     const b=btn('',()=>{if(W().getActive()!==item)return;d.close();onPick(id)},false);b.classList.add('admin-person-result');b.append(el('strong',p.name),el('small',details(p,id)));list.append(b)
    }
   };
   query.oninput=draw;d.addEventListener('close',()=>{query.oninput=null});setTimeout(()=>{if(d.open)query.focus()},0);
  });
 }
 function quickEvent(id,tag,existing){
  const item=current();if(!item)return needsMaster();
  if(existing?.group||existing?.placeId||existing?.value==='N')return AtlasRecordUI.eventForm(id,existing,tag);
  const title=tag==='BIRT'?'Nascimento':'Falecimento';
  W().dialog('Editar '+title.toLowerCase(),(box,error,d)=>{
   box.append(el('h3',people[id]?.name||id));
   const form=el('form'),date=W().field(form,'Data','date',AtlasPersonInput.dateDisplay(existing?.date)),place=W().field(form,'Local','place',existing?.place||'');
   date.placeholder='Ex.: 12/04/1875 ou cerca de 1875';
   let marked=null;if(tag==='DEAT'&&!existing)marked=W().field(form,'Confirmo que esta pessoa faleceu','confirmed',false,'checkbox');
   if(existing?.citations)box.append(el('p',existing.citations+' fonte(s) vinculada(s) serão preservadas.','edit-muted'));
   box.append(el('p','Altere apenas os dados que deseja corrigir.','edit-muted'));
   W().submit(form,box,error,d,()=>{
    if(W().getActive()!==item)throw Error('O acervo mudou. Reabra a ficha.');
    if(marked&&!marked.checked)throw Error('Confirme o falecimento antes de registrar o evento.');
    const nextDate=AtlasPersonInput.date(date.value,existing?.date||''),nextPlace=place.value.trim();
    if(existing&&existing.date===nextDate&&existing.place===nextPlace)return;
    return W().change('Correção de '+title.toLowerCase(),doc=>AtlasRecords.saveEvent(doc,id,existing?.index??null,{tag,date:nextDate,place:nextPlace,type:existing?.type||'',value:existing?.value||(marked?.checked?'Y':''),placeId:''}));
   },'Salvar alteração');
   setTimeout(()=>{if(d.open)date.focus()},0);
  });
 }
 function correct(id){
  const item=current(),p=people[id];if(!item||!p)return;
  showPerson(id);
  const events=AtlasRecords.events(AtlasEdit.parse(decodeAtlasGedcom(item.bytes)),new Set([id]));
  W().dialog('Corrigir pessoa',(box,error,d)=>{
   box.append(el('h3',p.name),el('p',details(p,id),'edit-muted'));
   const go=action=>()=>{if(W().getActive()!==item){error.textContent='O acervo mudou. Abra a ficha novamente.';return}d.close();action()};
   const row=(title,value,action)=>{const x=el('div',undefined,'admin-data-row'),copy=el('div');copy.append(el('small',title),el('strong',value||'Não informado'));x.append(copy,btn('Editar',go(action)));x.lastChild.setAttribute('aria-label','Editar '+title);box.append(x)};
   row('Nome',p.name,()=>W().quickPersonEditor(id,'name'));
   for(const [tag,label] of [['BIRT','Nascimento'],['DEAT','Falecimento']]){
    const es=events.filter(e=>e.tag===tag);
    if(!es.length)row(label,'Não informado',()=>quickEvent(id,tag,null));
    else es.forEach((e,i)=>row(label+(es.length>1?' · registro '+(i+1):''),[AtlasPersonInput.dateDisplay(e.date),e.place,e.value==='Y'?'Registrado':''].filter(Boolean).join(' · '),()=>quickEvent(id,tag,e)));
   }
   const more=el('div',undefined,'admin-actions');more.append(btn('Ficha completa',go(()=>W().personEditor(id))),btn('Corrigir vínculos',go(()=>AtlasPersonUI.correctLinks(id))),btn('Adicionar familiar',go(()=>W().relationship(id))));box.append(more,error);
  });
 }
 function finish(name){
  W().dialog('Família incorporada',(box,error,d)=>{
   box.append(el('p',name+' foi incorporado ao GEDCOM mestre. A versão anterior continua no histórico. Nada foi publicado ainda.'),btn('Revisar e publicar árvore',()=>{d.close();AtlasPublisher.publishTree()},true),btn('Continuar pesquisando',()=>d.close()));
  });
 }
 function importBranch(){
  const item=current();if(!item)return needsMaster();
  W().dialog('Importar uma nova família',(box,error,d)=>{
   box.append(el('p','Escolha um GEDCOM complementar. O Atlas procura pessoas em comum pelo ID FamilySearch e não une ninguém apenas pelo nome.','edit-muted'));
   const file=el('input');file.type='file';file.accept='.ged,.gedcom';file.setAttribute('aria-label','GEDCOM complementar');
   const output=el('div',undefined,'admin-merge-review'),advanced=btn('Usar Nexo avançado',()=>{d.close();AtlasNexoUI.open()});
   const analyze=btn('Encontrar conexão',async()=>{
    if(mergeBusy)return;error.textContent='';output.replaceChildren();const f=file.files[0];
    if(!f){error.textContent='Selecione o arquivo GEDCOM complementar.';return}
    if(f.size>25*1024*1024){error.textContent='Arquivo acima de 25 MB. Utilize o Nexo avançado.';return}
    if(W().getActive()!==item){error.textContent='O mestre mudou. Reabra a importação.';return}
    mergeBusy=true;analyze.disabled=true;file.disabled=true;advanced.disabled=true;output.append(el('p','Conferindo identidades e vínculos familiares…'));
    try{
     await new Promise(r=>setTimeout(r,30));
     const masterText=NTANexoTransfer.decode(item.bytes),compText=NTANexoTransfer.decode(await f.arrayBuffer());
     const result=AtlasAdminModel.simulate(NexoBatch,Crivo,masterText,compText,item.name,f.name);
     if(!d.open)return;
     const exchange=await NTANexoTransfer.complete(await NTANexoTransfer.prepare(item,selected),item.bytes,result.merged.text);
     output.replaceChildren(el('h3','Confira a conexão'),el('p',result.before+' → '+result.after+' pessoas · '+result.familiesBefore+' → '+result.familiesAfter+' famílias'));
     if(!result.anchors.length)output.append(el('p','Não encontrei um ID FamilySearch em comum entre os arquivos.'));
     const label=el('label','Pessoa que conecta as duas árvores','edit-field'),anchor=el('select');anchor.setAttribute('aria-label','Pessoa em comum');label.append(anchor);output.append(label);
     anchor.add(new Option('Selecione uma pessoa em comum',''));
     for(const a of result.anchors){const o=new Option(a.master+' · '+a.fs+(a.eligible?'':' · fora do ramo principal'),a.id);o.disabled=!a.eligible;anchor.add(o)}
     if(result.anchors.filter(a=>a.eligible).length===1)anchor.value=result.anchors.find(a=>a.eligible).id;
     const matches=el('details');matches.open=true;matches.append(el('summary','Todas as correspondências exatas ('+result.anchors.length+')'));
     for(const a of result.anchors){const r=el('div',undefined,'admin-match-row');r.append(el('strong',a.fs),el('span',a.master+' ↔ '+a.complement));matches.append(r)}output.append(matches);
     const added=el('details');added.append(el('summary','Pessoas novas ('+result.newPeople.length+')'));for(const p of result.newPeople)added.append(el('p',p.name));output.append(added);
     if(result.divergences)output.append(el('p',result.divergences+' divergência(s) documental(is) preservada(s) como alternativa; o mestre continua prioritário.','edit-muted'));
     output.append(btn('Baixar relatório privado',()=>W().download(new TextEncoder().encode(JSON.stringify(result.merged.report,null,2)),'Nexo-revisao-privada.json')));
     const issue=el('div',undefined,'admin-merge-issues');issue.setAttribute('aria-live','polite');output.append(issue);
     const check=el('input');check.type='checkbox';const consent=el('label',' Conferi todas as correspondências e os novos registros.','admin-check');consent.prepend(check);output.append(consent);
     const apply=btn('Incorporar família',async()=>{
      if(mergeBusy||!check.checked||!result.checkAnchor(anchor.value).ok)return;
      if(W().getActive()!==item){error.textContent='O mestre mudou. Gere outra prévia.';return}
      mergeBusy=true;apply.disabled=true;file.disabled=true;analyze.disabled=true;advanced.disabled=true;anchor.disabled=true;check.disabled=true;
      try{await W().incorporateNexo(exchange);d.close();finish(f.name)}
      catch(e){error.textContent=e.message;mergeBusy=false;anchor.disabled=false;check.disabled=false;file.disabled=false;analyze.disabled=false;advanced.disabled=false;refresh()}
      finally{mergeBusy=false}
     },true);output.append(apply);
     function refresh(){
      const plan=result.checkAnchor(anchor.value);issue.replaceChildren();for(const m of plan.errors)issue.append(el('p',m,'edit-error'));
      if(result.multiple.length)issue.append(el('p','Filiações em revisão: '+result.multiple.map(p=>p.name).join('; '),'edit-muted'));
      if(plan.disconnected.length&&anchor.value)issue.append(el('p','Sem conexão: '+plan.disconnected.map(x=>x.name).join('; '),'edit-muted'));
      if(plan.ok)issue.append(el('p','Todas as pessoas novas estão conectadas à pessoa selecionada.','admin-success'));
      check.disabled=!plan.ok;apply.disabled=!plan.ok||!check.checked;
     }
     anchor.onchange=()=>{check.checked=false;refresh()};check.onchange=refresh;file.onchange=()=>{output.replaceChildren();error.textContent='';};refresh();
    }catch(e){error.textContent=e.message;output.replaceChildren()}
    finally{mergeBusy=false;if(d.open){analyze.disabled=false;file.disabled=false;advanced.disabled=false}}
   },true);
   const actions=el('div',undefined,'admin-actions');actions.append(analyze,advanced);box.append(file,actions,output,error);
   d.addEventListener('cancel',ev=>{if(mergeBusy)ev.preventDefault()});
  });
 }
 function addFamily(){
  W().dialog('Adicionar família',(box,error,d)=>{
   box.append(btn('Importar GEDCOM de outra linhagem',()=>{d.close();importBranch()},true),el('p','Use um arquivo exportado pelo FamilySearch ou por outro programa.','edit-muted'),btn('Cadastrar ou vincular um familiar',()=>{d.close();personSearch('A quem o novo familiar está ligado?',id=>{showPerson(id);W().relationship(id)})}),el('p','Adicione pai, mãe, cônjuge, filho ou irmão diretamente a uma pessoa já cadastrada.','edit-muted'),error);
  });
 }
 function init(){
  if(installed||location.origin!=='http://127.0.0.1:8769')return;installed=true;AtlasReview.activate();
  const bar=el('section',undefined,'admin-bar');bar.setAttribute('aria-label','Atualizar Endogamia Barbalhense');
  const header=el('div',undefined,'admin-bar-heading');header.append(el('strong','Administrar site'),el('small','Alterações privadas até você publicar.'));
  const actions=el('div',undefined,'admin-bar-actions');
  actions.append(btn('Corrigir pessoa',guarded(()=>personSearch('Encontrar pessoa',correct))),btn('Adicionar família',guarded(addFamily)),btn('Qualidade do GEDCOM',guarded(()=>AtlasReview.open())),btn('Relatórios e PDFs',guarded(()=>personSearch('Gerar relatório de quem?',id=>AtlasReports.open(id)))),btn('Buscar conexão familiar',()=>AtlasReports.openIntake()),btn('Publicar fotos / biografias',guarded(()=>AtlasPublisher.publishAll()),true),btn('Publicar árvore',guarded(()=>AtlasPublisher.publishTree())));
  bar.append(header,actions);const nav=document.querySelector('.atlas-context');nav?.before(bar);
 }
 return {init};
})();
