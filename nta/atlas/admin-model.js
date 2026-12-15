'use strict';
/* Conservative quick administration; Nexo and Crivo remain the authoritative engines. */
const AtlasAdminModel=(()=>{
 const norm=s=>String(s||'').normalize('NFD').replace(/\p{M}/gu,'').toLocaleLowerCase('pt-BR').trim();
 function search(people,query,limit=40){
  const q=norm(query).split(/\s+/).filter(Boolean);if(!q.length)return [];
  return Object.entries(people).filter(([id,p])=>{
   const value=norm([id,p.name,p.familySearchId,p.birthYear,p.deathYear,p.birthPlace,p.deathPlace,...(p.names||[])].join(' '));
   return q.every(x=>value.includes(x));
  }).sort((a,b)=>Number(norm(b[1].name).startsWith(q.join(' ')))-Number(norm(a[1].name).startsWith(q.join(' ')))||a[1].name.localeCompare(b[1].name,'pt-BR')).slice(0,limit+1);
 }
 function graph(C,text){
  const m=C.model(C.parse(text)),edges=new Map([...m.people.keys()].map(x=>[x,new Set()]));
  const link=(a,b)=>{if(a!==b&&edges.has(a)&&edges.has(b)){edges.get(a).add(b);edges.get(b).add(a)}};
  for(const [id,l] of m.links){
   for(const spouse of l.spouses)link(id,spouse);
   for(const o of l.origins)if((!o.stat||o.stat==='PROVEN')&&!['PESQUISA','HYPOTHESIS','REFUTED'].includes(o.pedi))for(const parent of o.ps)link(id,parent);
  }
  return {m,edges};
 }
 function reachable(edges,start){const seen=new Set(),q=[start];for(let i=0;i<q.length;i++){const p=q[i];if(seen.has(p)||!edges.has(p))continue;seen.add(p);for(const x of edges.get(p))if(!seen.has(x))q.push(x)}return seen}
 function simulate(N,C,masterText,compText,masterName='Mestre.ged',compName='Complemento.ged'){
  // Distinct source labels prevent confusion even if both files have the same filename.
  const a=N.parse(masterText,'Mestre · '+masterName),b=N.parse(compText,'Novo · '+compName);
  const merged=N.consolidate([a,b]),r=merged.report,old=graph(C,masterText),next=graph(C,merged.text);
  const roots=a.records.filter(x=>x.type==='INDI'&&x.fs.includes('KZJS-B46'));
  const root=roots.length===1?roots[0].id:null;
  const rootFamily=root?reachable(old.edges,root):null;
  const anchors=r.matches.filter(x=>x.records.some(y=>y.file===a.name)&&x.records.some(y=>y.file===b.name)).map(x=>{
   const m=x.records.find(y=>y.file===a.name),c=x.records.find(y=>y.file===b.name);
   return {id:x.consolidated,fs:x.fs,master:m.name.replace(/\//g,' ').trim(),complement:c.name.replace(/\//g,' ').trim(),eligible:!rootFamily||rootFamily.has(m.id)}
  });
  const newPeople=[...next.m.people].filter(([id])=>!old.m.people.has(id)).map(([id,p])=>({id,name:C.label(p)}));
  const multiple=[];for(const [id,l] of next.m.links){
   const count=l.origins.length,before=old.m.links.get(id)?.origins.length||0;
   if(count>1&&count>before)multiple.push({id,name:C.label(next.m.people.get(id)),before,after:count});
  }
  const blocked=[];
  if(!anchors.some(x=>x.eligible))blocked.push('Nenhuma identidade FamilySearch única e compatível conecta o novo GEDCOM à árvore principal.');
  if(r.errors.length)blocked.push(r.errors.length+' erro(s) estrutural(is) na simulação.');
  if(r.unmergedIdentities.length)blocked.push(r.unmergedIdentities.length+' identidade(s) ambígua(s); revise no Nexo avançado.');
  if(r.unmergedFamilies.length)blocked.push(r.unmergedFamilies.length+' família(s) com papéis conflitantes.');
  if(r.cycleQuarantine.length)blocked.push(r.cycleQuarantine.length+' vínculo(s) cíclico(s) suspenso(s); revise antes de incorporar.');
  if(r.ambiguousSources.length)blocked.push(r.ambiguousSources.length+' fonte(s) com identificador ambíguo.');
  if(multiple.length)blocked.push(multiple.length+' pessoa(s) ganhariam múltiplas famílias de origem.');
  const checkAnchor=id=>{
   const found=anchors.find(x=>x.id===id&&x.eligible);
   if(!found)return {ok:false,disconnected:newPeople,errors:['Escolha uma pessoa em comum vinculada à árvore principal.']};
   const connected=reachable(next.edges,id),disconnected=newPeople.filter(x=>!connected.has(x.id));
   return {ok:!blocked.length&&!disconnected.length,disconnected,errors:[...blocked,...(disconnected.length?[disconnected.length+' pessoa(s) nova(s) sem vínculo ativo com a conexão selecionada.']:[])]};
  };
  return {merged,anchors,newPeople,multiple,blocked,checkAnchor,before:old.m.people.size,after:next.m.people.size,familiesBefore:old.m.families.size,familiesAfter:next.m.families.size,divergences:r.divergences.length};
 }
 function masterFilename(now=new Date()){
  const fmt=new Intl.DateTimeFormat('en-GB',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
  const t=Object.fromEntries(fmt.formatToParts(now).map(x=>[x.type,x.value]));
  return 'engodamia-barbalhense-'+t.year+'-'+t.month+'-'+t.day+'_'+t.hour+'-'+t.minute+'-'+t.second+'.ged';
 }
 return {search,simulate,reachable,masterFilename};
})();
if(typeof module!=='undefined')module.exports=AtlasAdminModel;
