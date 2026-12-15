'use strict';
/* Read-only research queue. Missing evidence is not a factual error. */
const AtlasReviewModel=(()=>{
 const categories={
  audit:{label:'Alertas documentais',help:'Cronologia, referências e outras inconsistências para investigar.'},
  origins:{label:'Famílias de origem múltiplas',help:'Podem representar adoção, hipóteses ou registros distintos legítimos.'},
  disconnected:{label:'Fora do ramo de referência',help:'Não há caminho familiar registrado até a pessoa de referência. Não implica exclusão.'},
  birthDate:{label:'Nascimento sem data',help:'Datas aproximadas ou parciais existentes são preservadas.'},
  birthPlace:{label:'Nascimento sem local',help:'A localidade do nascimento ainda não está documentada.'},
  father:{label:'Pai não informado',help:'Filiação não documentada; não crie parentes por suposição.'},
  mother:{label:'Mãe não informada',help:'Filiação não documentada; não crie parentes por suposição.'},
  deathDate:{label:'Óbito registrado sem data',help:'Somente pessoas com indicação de óbito, nunca todos os vivos.'},
  deathPlace:{label:'Óbito registrado sem local',help:'Local de falecimento não informado; sepultamento não equivale ao local de óbito.'},
  sources:{label:'Sem citação individual',help:'Não há citação SOUR diretamente na ficha ou em seus campos. Isso não significa que não exista documentação externa.'}
 };
 function links(persons){
  const graph=new Map(Object.keys(persons).map(id=>[id,new Set()]));
  function connect(a,b){a=String(a??'');b=String(b??'');if(a!==b&&graph.has(a)&&graph.has(b)){graph.get(a).add(b);graph.get(b).add(a)}}
  for(const [id,p] of Object.entries(persons)){
   for(const spouse of p.spouseIds||[])connect(id,spouse);
   for(const fam of p.parentFamilies||[]){
    if(p.parentFamilyStatus?.[fam.id]?.hypothesis)continue;
    for(const parent of [fam.husbandId,fam.wifeId])connect(id,parent);
   }
   // Fallback for projections without full family records only.
   if(!(p.parentFamilies||[]).length){connect(id,p.fatherId);connect(id,p.motherId)}
  }return graph;
 }
 function reachable(graph,anchor){
  if(!graph.has(anchor))return null;
  const seen=new Set([anchor]),queue=[anchor];for(let i=0;i<queue.length;i++)for(const id of graph.get(queue[i]))if(!seen.has(id)){seen.add(id);queue.push(id)}
  return seen;
 }
 function inspect(persons,doc,events,audits,anchor){
  const graph=links(persons),connected=reachable(graph,anchor),index=new Map(),citations=new Set();
  for(const e of events){if(e.kind!=='INDI')continue;if(!index.has(e.record))index.set(e.record,[]);index.get(e.record).push(e)}
  for(const rec of doc.records){if(rec.tag==='INDI'&&rec.lines.some(l=>/^\s*[12]\s+SOUR(?:\s|$)/i.test(l)))citations.add(rec.id)}
  const rows=[],counts=Object.fromEntries(Object.keys(categories).map(k=>[k,0]));
  for(const [id,p] of Object.entries(persons)){
   const es=index.get(id)||[],birth=es.filter(e=>e.tag==='BIRT'),death=es.filter(e=>e.tag==='DEAT'),burial=es.filter(e=>['BURI','CREM'].includes(e.tag)),issues=[];
   const add=(kind,detail,action=null)=>{issues.push({kind,detail,action});counts[kind]++};
   const alerts=(audits?.byPerson?.get(id)||[]).filter(a=>!['alone','birth','origin'].includes(a.kind));
   if(alerts.length)add('audit',alerts.map(a=>a.type).filter((v,i,a)=>a.indexOf(v)===i).join(' · '),{type:'audit'});
   if((p.parentFamilies||[]).length>1)add('origins',p.parentFamilies.length+' famílias registradas. Confira a natureza de cada filiação.',{type:'family'});
   if(connected&&!connected.has(id))add('disconnected',graph.get(id)?.size?'Ramo separado da pessoa de referência.':'Nenhum vínculo familiar conectado.',{type:'family'});
   if(!birth.some(e=>e.date))add('birthDate','Não há data de nascimento registrada.',{type:'event',tag:'BIRT',events:birth});
   if(!birth.some(e=>e.place))add('birthPlace','Não há local de nascimento registrado.',{type:'event',tag:'BIRT',events:birth});
   if(!p.fatherId)add('father','Não há pai na filiação principal não hipotética.',{type:'relative',role:'father'});
   if(!p.motherId)add('mother','Não há mãe na filiação principal não hipotética.',{type:'relative',role:'mother'});
   const explicitLiving=death.some(e=>String(e.value).toUpperCase()==='N');
   const evidence=death.some(e=>String(e.value).toUpperCase()==='Y'||e.date||e.place)||burial.some(e=>String(e.value).toUpperCase()!=='N'&&(e.date||e.place||String(e.value).toUpperCase()==='Y'));
   // Explicit contradictory status is a research alert, never a death assumption.
   if(explicitLiving&&evidence){const previous=issues.find(i=>i.kind==='audit');if(previous)previous.detail+=' · Indicações de vida e óbito coexistem.';else add('audit','Indicações de vida e óbito coexistem; confira os documentos.',{type:'status'})}
   if(evidence&&!explicitLiving){
    if(!death.some(e=>e.date))add('deathDate','Óbito ou sepultamento indicado, sem data de falecimento.',{type:'event',tag:'DEAT',events:death});
    if(!death.some(e=>e.place))add('deathPlace','Óbito ou sepultamento indicado, sem local de falecimento.',{type:'event',tag:'DEAT',events:death});
   }
   if(!citations.has(id))add('sources','Nenhuma citação SOUR individual registrada.',{type:'sources'});
   if(issues.length)rows.push({id,name:p.name,issues,birthYear:p.birthYear,deathYear:p.deathYear,place:p.birthPlace||p.deathPlace||''});
  }
  rows.sort((a,b)=>Number(b.issues.some(i=>i.kind==='audit'))-Number(a.issues.some(i=>i.kind==='audit'))||a.name.localeCompare(b.name,'pt-BR')||a.id.localeCompare(b.id));
  return {rows,counts,total:Object.keys(persons).length,connected:connected?.size??null,anchor,recordAlerts:(audits?.alerts||[]).filter(a=>!a.peopleIds.length).length};
 }
 return {categories,links,reachable,inspect};
})();
