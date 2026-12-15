/* Nexo — consolidação em lote, local, GEDCOM 5.5.1. */
'use strict';
const NexoBatch=(()=>{
const norm=s=>String(s||'').normalize('NFD').replace(/\p{M}/gu,'').toUpperCase().replace(/\s+/g,' ').trim();
const uniq=x=>[...new Set(x)];
// Compare fully specified dates in GEDCOM and Portuguese without changing either original value.
const months={JAN:1,JANEIRO:1,FEB:2,FEV:2,FEVEREIRO:2,MAR:3,MARCO:3,APR:4,ABR:4,ABRIL:4,MAY:5,MAI:5,MAIO:5,JUN:6,JUNHO:6,JUL:7,JULHO:7,AUG:8,AGO:8,AGOSTO:8,SEP:9,SET:9,SETEMBRO:9,OCT:10,OUT:10,OUTUBRO:10,NOV:11,NOVEMBRO:11,DEC:12,DEZ:12,DEZEMBRO:12};
function dateKey(s){
 const n=norm(s),m=/^(\d{1,2}) (?:DE )?([A-Z]+) (?:DE )?(\d{4})$/.exec(n);
 if(!m||!months[m[2]])return n;
 const day=+m[1],month=months[m[2]],year=+m[3],d=new Date(Date.UTC(year,month-1,day));
 if(year<1000||d.getUTCFullYear()!==year||d.getUTCMonth()!==month-1||d.getUTCDate()!==day)return n;
 return [year,month,day].join('-');
}

const fsPattern=/^[A-Z0-9]{4}-[A-Z0-9]{3}$/;
const rootRE=/^0 (?:(@[^@\s]+@) )?([A-Za-z0-9_]+)(?: (.*))?$/;
const linkRE=/^(\d+) ([A-Za-z0-9_]+) (@[^@\s]+@) *$/gm;
const first=(s,t)=>new RegExp('^1 '+t+'(?: (.*))?$','m').exec(s)?.[1]?.trim()||'';
const values=(s,t)=>[...s.matchAll(new RegExp('^1 '+t+' (.+)$','gm'))].map(m=>m[1].trim());
const allFS=s=>uniq([...values(s,'_FSFTID'),...values(s,'_FSID')].map(norm).filter(x=>fsPattern.test(x)));
const tags=s=>({husb:values(s,'HUSB'),wife:values(s,'WIFE'),child:values(s,'CHIL'),famc:values(s,'FAMC'),fams:values(s,'FAMS')});
function event(s,t){return blocks(s).find(b=>b.tag===t)?.raw||'';}
function field(s,level,t){return new RegExp('^'+level+' '+t+'(?: (.*))?$','m').exec(s)?.[1]?.trim()||'';}
function parse(text,name='GEDCOM'){
 text=text.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n').replace(/\n+$/,'');
 const records=[], groups=new Map();let head='',tail=false,prev=0,count=0;
 const starts=[...text.matchAll(/^0 /gm)];
 if(!starts.length||starts[0].index!==0)throw Error(name+': cabeçalho inválido.');
 for(let i=0;i<starts.length;i++){
  const raw=text.slice(starts[i].index,starts[i+1]?.index??text.length).replace(/\n+$/,'');
  const p=raw.indexOf('\n'),intro=p<0?raw:raw.slice(0,p),m=rootRE.exec(intro);
  if(!m)throw Error(name+': linha de registro inválida.');
  const [,id,type,value='']=m;let body=p<0?'':raw.slice(p+1);
  if(type==='HEAD'){if(i!==0)throw Error(name+': mais de um HEAD.');head=raw;continue;}
  if(type==='TRLR'){if(i!==starts.length-1)throw Error(name+': TRLR fora do fim.');tail=true;continue;}
  if(!id)throw Error(name+': registro sem XREF ('+type+'). Revise no modo avançado.');
  // Check every hierarchy level. Do not silently discard malformed data.
  prev=0;for(const line of body?body.split('\n'):[]){let x=/^(\d+) [A-Za-z0-9_]+(?: .*)?$/.exec(line);if(!x||+x[1]<1||+x[1]>prev+1)throw Error(name+': hierarquia inválida em '+id);prev=+x[1];}
  const r={id,type,value,body,fs:type==='INDI'||type==='FAM'?allFS(body):[],file:name,ordinal:count++};
  if(type==='INDI'){r.sex=first(body,'SEX');r.name=first(body,'NAME');}
  if(type==='FAM'){r.roles=tags(body);r.marriage=field(event(body,'MARR'),2,'DATE');}
  records.push(r);if(!groups.has(id))groups.set(id,[]);groups.get(id).push(r);
 }
 const version=field(event(head,'GEDC'),2,'VERS');
 if(!head||!tail||!/^5\.5(?:\.1)?$/.test(version))throw Error(name+': o modo simples aceita GEDCOM 5.5/5.5.1; não converte versões.');
 if(!/^1 CHAR UTF-8 *$/mi.test(head))throw Error(name+': exporte em UTF-8.');
 // FamilySearch ID in a Gramps shared NOTE is recognized only when the
 // *entire* note is precisely the identity declaration, never a citation mention.
 const declaredNote=new Map();
 for(const r of records)if(['NOTE','SNOTE'].includes(r.type)){
  let value=r.value.trim();
  for(const x of blocks(r.body)){if(x.tag==='CONT')value+='\n'+x.value;else if(x.tag==='CONC')value+=x.value;else break;}
  const m=/^FamilySearch ID:\s*([A-Z0-9]{4}-[A-Z0-9]{3})$/i.exec(value);
  if(m)declaredNote.set(r.id,m[1].toUpperCase());
 }
 for(const r of records)if(r.type==='INDI'){
  const fromNotes=blocks(r.body).filter(x=>['NOTE','SNOTE'].includes(x.tag)).flatMap(x=>{
   if(declaredNote.has(x.value))return [declaredNote.get(x.value)];
   const m=/^FamilySearch ID:\s*([A-Z0-9]{4}-[A-Z0-9]{3})$/i.exec(x.value);return m?[m[1].toUpperCase()]:[];
  });
  const refs=blocks(r.body).filter(x=>x.tag==='REFN'&&/familysearch|\bfsid\b/i.test(field(x.raw,2,'TYPE'))&&fsPattern.test(norm(x.value))).map(x=>norm(x.value));
  r.fs=uniq([...r.fs,...fromNotes,...refs]);
 }
 for(const [id,rs] of groups)if(rs.length>1&&!rs.every(r=>r.type==='SOUR'))throw Error(name+': XREF não documental repetido '+id+'. Revise no Crivo.');
 for(const r of records)for(const m of r.body.matchAll(linkRE))if(!['CONT','CONC'].includes(m[2])&&m[3]!=='@VOID@'&&!groups.has(m[3]))throw Error(name+': referência ausente '+m[3]+' em '+r.id);
 return {name,head,records,groups,version};
}
function blocks(s,level=1){
 const re=new RegExp('^'+level+' ([A-Za-z0-9_]+)(?: (.*))?$','gm'),m=[...s.matchAll(re)];
 return m.map((x,i)=>({tag:x[1],value:(x[2]||'').trim(),raw:s.slice(x.index,m[i+1]?.index??s.length).replace(/\n+$/,'')}));
}
const renderBlocks=b=>b.map(x=>x.raw).filter(Boolean).join('\n');
const rewrite=(s,map)=>s.replace(linkRE,(full,lev,tag,id)=>['CONT','CONC'].includes(tag)||id==='@VOID@'?full:lev+' '+tag+' '+(map.get(id)||(()=>{throw Error('Referência não mapeada '+id)})()));
const block=(raw,level=1)=>{const first=raw.split('\n',1)[0],m=new RegExp('^'+level+' (\\S+)(?: (.*))?$').exec(first);return {tag:m[1],value:(m[2]||'').trim(),raw};};
function alt(b,level=1){return block(b.raw.replace(new RegExp('^'+level+' '+b.tag+'(?= |\\n|$)'),level+' _NEXO_ALT '+b.tag),level);}
function sub(b){return b.raw.includes('\n')?b.raw.slice(b.raw.indexOf('\n')+1):'';}
const events=new Set(['BIRT','DEAT','BURI','CHR','BAPM','CREM','MARR','DIV','ADOP']);
const links=new Set(['FAMC','FAMS','HUSB','WIFE','CHIL','SOUR','NOTE','OBJE','NAME']);
const singular=new Set(['SEX','DATE','PLAC','TYPE','PEDI','STAT','_FSFTID','_FSID','UID','_UID','RIN','RESN','LATI','LONG']);
function fuseBody(old,newer,report,owner,level=1){
 let a=blocks(old,level),b=blocks(newer,level),raws=new Set(a.map(x=>x.raw));
 // Preserve the master choice and all incompatible structures as alternatives.
 for(const x of b){
  if(raws.has(x.raw))continue;
  const peers=a.filter(y=>y.tag===x.tag),same=peers.find(y=>y.value===x.value);
  let target=null;
  if(events.has(x.tag)&&peers.length){
   target=peers.find(y=>(!y.value||!x.value||norm(y.value)===norm(x.value))&&['DATE','PLAC'].every(t=>{const l=field(y.raw,level+1,t),r=field(x.raw,level+1,t);return !l||!r||norm(l)===norm(r);}));
   if(!target){const q=alt(x,level);a.push(q);raws.add(q.raw);report.divergences.push({owner,field:x.tag,reason:'Evento alternativo mantido; dado mestre prioritário'});continue;}
  }else if(same&&(links.has(x.tag)||singular.has(x.tag)))target=same;
  if(target){
   const top=target.raw.split('\n',1)[0];
   let combined=fuseBody(sub(target),sub(x),report,owner,level+1);
   const next=(target.value||!x.value?top:level+' '+target.tag+' '+x.value)+(combined?'\n'+combined:'');
   raws.delete(target.raw);target.raw=next;target.value=target.value||x.value;raws.add(next);
  }else if(singular.has(x.tag)&&peers.length){
   const q=alt(x,level);a.push(q);raws.add(q.raw);report.divergences.push({owner,field:x.tag,reason:'Valor alternativo preservado'});
  }else{a.push(x);raws.add(x.raw);}
 }
 return renderBlocks(a);
}
function stats(records){const o={};for(const r of records)o[r.type]=(o[r.type]||0)+1;return o;}
function graphCycles(records){
 const people=new Map(records.filter(r=>r.type==='INDI').map(r=>[r.out,r])),adj=new Map(),rev=new Map(),edges=[];
 for(const f of records.filter(r=>r.type==='FAM')){
  const r=tags(f.body);
  for(const p of [...r.husb,...r.wife])for(const c of r.child){
   if(!people.has(p)||!people.has(c))continue;
   if(!adj.has(p))adj.set(p,new Set());adj.get(p).add(c);
   if(!rev.has(c))rev.set(c,new Set());rev.get(c).add(p);
   edges.push({p,c,f});
  }
 }
 const visited=new Set(),order=[];
 for(const k of people.keys()){
  if(visited.has(k))continue;visited.add(k);const stack=[[k,(adj.get(k)||new Set()).values()]];
  while(stack.length){const top=stack.at(-1),n=top[1].next();if(n.done){order.push(top[0]);stack.pop();}else if(!visited.has(n.value)){visited.add(n.value);stack.push([n.value,(adj.get(n.value)||new Set()).values()]);}}
 }
 const comp=new Map(),sizes=[];for(const k of order.reverse()){if(comp.has(k))continue;const ix=sizes.length,q=[k];comp.set(k,ix);for(let i=0;i<q.length;i++)for(const n of rev.get(q[i])||[])if(!comp.has(n)){comp.set(n,ix);q.push(n);}sizes.push(q.length);}
 return edges.filter(e=>comp.get(e.p)===comp.get(e.c)&&(e.p===e.c||sizes[comp.get(e.p)]>1));
}
function validate(records,head){
 const errors=[],ix=new Map();for(const r of records){if(ix.has(r.out))errors.push('ID duplicado '+r.out);ix.set(r.out,r);}
 function refCheck(s,id){for(const m of s.matchAll(linkRE))if(!['CONT','CONC'].includes(m[2])&&m[3]!=='@VOID@'&&!ix.has(m[3]))errors.push('Referência ausente '+id+' → '+m[3]);}
 refCheck(head,'HEAD');const rel=new Map();for(const r of records){refCheck(r.body,r.out);if(r.type==='INDI'||r.type==='FAM')rel.set(r.out,tags(r.body));}
 for(const r of records){const z=rel.get(r.out);if(!z)continue;
  if(r.type==='INDI'){for(const [list,roles] of [[z.famc,['child']],[z.fams,['husb','wife']]]){if(uniq(list).length!==list.length)errors.push('Vínculo repetido '+r.out);for(const f of list)if(ix.get(f)?.type!=='FAM'||!roles.some(k=>rel.get(f)[k].includes(r.out)))errors.push('Vínculo não recíproco '+r.out+' → '+f);}}
  else{const p=[...z.husb,...z.wife];if(z.husb.length>1||z.wife.length>1||uniq(p).length!==p.length||uniq(z.child).length!==z.child.length||p.some(x=>z.child.includes(x)))errors.push('Papéis incompatíveis '+r.out);for(const [list,role] of [[p,'fams'],[z.child,'famc']])for(const x of list)if(ix.get(x)?.type!=='INDI'||!rel.get(x)[role].includes(r.out))errors.push('Vínculo não recíproco '+r.out+' → '+x);}
 }
 if(graphCycles(records).length)errors.push('Ciclo de ascendência remanescente');
 return errors;
}
// Audit documentary mentions and individual-level links, not merely file-level overlaps.
// This never asserts a family link or modifies the original/master.
function assessQuality(records,report){
 const people=new Map(records.filter(r=>r.type==='INDI').map(r=>[r.out,r]));
 const master=new Set(report.maps.filter(r=>r.type==='INDI'&&r.file===report.master).map(r=>r.consolidated));
 const notes=new Map(records.filter(r=>r.type==='NOTE'||r.type==='SNOTE').map(r=>[r.out,norm(r.value+' '+r.body.replace(/^\d+ (?:CONC|CONT) ?/gm,''))]));
 const evidence=r=>norm(r.body+' '+values(r.body,'NOTE').map(n=>notes.get(n)||'').join(' '));
 const group=new Set(),mentions=new Set(),origin=new Set(),g=new Map([...people.keys()].map(i=>[i,new Set()]));
 const ambiguous=new Set(report.ambiguousSources.map(s=>s.placeholder));
 const sources=new Set(records.filter(r=>r.type==="SOUR"&&!ambiguous.has(r.out)&&!values(r.body,"_NEXO_CANDIDATE").length).map(r=>r.out));
 const directSources=r=>[...r.body.matchAll(/^\d+ SOUR (@[^@]+@)$/gm)].some(m=>sources.has(m[1]));
 const document=new Set(),blocked=new Set();
 for(const [i,r] of people){
  const x=evidence(r);
  if(/AGRUPAMENTO NOMINAL DE PESQUISA|AINDA NAO FORAM CONFIRMADOS/.test(x)||first(r.body,'_NEXO_STATUS')==='AGRUPAMENTO_NOMINAL')group.add(i);
  if(/PESSOA IDENTIFICADA POR MENCAO DOCUMENTAL/.test(x)||first(r.body,'_NEXO_STATUS')==='MENCAO_DOCUMENTAL')mentions.add(i);
  if(values(r.body,'FAMC').length>1)origin.add(i);
  if(directSources(r))document.add(i);
 }
 const connect=(a,b)=>{if(a!==b&&g.has(a)&&g.has(b)){g.get(a).add(b);g.get(b).add(a);}};
 for(const r of records.filter(r=>r.type==='FAM')){
  const t=tags(r.body),all=[...t.husb,...t.wife,...t.child];
  if(all.some(i=>group.has(i))||/FAMILIA DE AGRUPAMENTO DE PESQUISA/.test(evidence(r))){for(const i of all)blocked.add(i);continue;}
  const parents=[...t.husb,...t.wife];
  if(parents.length===2)connect(...parents);
  for(const c of t.child){if(origin.has(c)){blocked.add(c);continue;}for(const p of parents)connect(p,c);}
  if(directSources(r))for(const i of all)document.add(i);
 }
 // The nearest original individual is not automatically a verified genealogical
 // anchor: isolated master mentions and artificial groups cannot admit a new branch.
 const seed=[...master].filter(i=>g.has(i)&&g.get(i).size&&!group.has(i)&&!mentions.has(i)&&!origin.has(i));
 const dist=new Map(seed.map(i=>[i,0])),q=[...seed];
 for(let k=0;k<q.length;k++)for(const j of g.get(q[k]))if(!dist.has(j)){dist.set(j,dist.get(q[k])+1);q.push(j);}
 const counts={},items=[];
 for(const [i,r] of people){
  let status;
  if(group.has(i))status='agrupamento nominal';
  else if(mentions.has(i)&&!g.get(i).size)status='menção documental';
  else if(origin.has(i)||blocked.has(i))status='revisar filiação';
  else if(master.has(i))status=g.get(i).size?'mestre com vínculo':'mestre sem vínculo';
  else if(!dist.has(i))status='ramo sem ponte';
  else if(dist.get(i)>3)status='ramo distante';
  else if(!document.has(i))status='sem fonte não ambígua';
  else status='candidato à revisão';
  counts[status]=(counts[status]||0)+1;
  items.push({id:i,name:first(r.body,'NAME'),master:master.has(i),status,distance:dist.get(i)??null,hasSource:document.has(i)});
 }
 return {policy:'Sem promoção automática: proximidade de até três passos familiares e fonte não ambígua são apenas critérios de triagem. Identidade e filiação exigem revisão humana.',counts,items,masterAnchors:seed.length};
}

function consolidate(docs,onProgress=()=>{}){
 if(docs.length<2)throw Error('Selecione um GEDCOM mestre e pelo menos um complemento.');
 if(docs.some(d=>d.version!==docs[0].version))throw Error('Use arquivos com a mesma versão GEDCOM; o modo simples não converte versões.');
 const report={format:'NEXO_BATCH_1',master:docs[0].name,inputs:docs.map(d=>({name:d.name,counts:stats(d.records)})),matches:[],familyMatches:[],ambiguousSources:[],unmergedIdentities:[],unmergedFamilies:[],cycleQuarantine:[],divergences:[],maps:[],warnings:[],errors:[]};
 const output=[],outById=new Map(),used=new Set(docs[0].groups.keys()),sourceGroups=new Map(),personGroups=new Map(),famGroups=new Map();let seq=0;
 const allocate=()=>{let id;do{id='@NX'+(++seq)+'@'}while(used.has(id));used.add(id);return id;};
 const addGroup=(m,k,v)=>{if(!m.has(k))m.set(k,[]);m.get(k).push(v);};
 const maps=docs.map(()=>new Map());
 const mark=(r,out,f,criterion)=>{r.out=out;r.f=f;report.maps.push({file:docs[f].name,original:r.id,ordinal:r.ordinal,type:r.type,consolidated:out,criterion});};
 // All individual identities are resolved globally, not file-pair by file-pair.
 for(let f=0;f<docs.length;f++)for(const r of docs[f].records)if(r.type==='INDI'){r.f=f;if(r.fs.length===1)addGroup(personGroups,r.fs[0],r);}
 const grouped=new Set();
 for(const d of docs)for(const r of d.records)if(r.type==='INDI'&&r.fs.length>1)report.unmergedIdentities.push({fs:r.fs.join(', '),reason:'Mais de um ID FamilySearch distinto na própria ficha',records:[{file:r.file,id:r.id,name:r.name}]});
 for(const [fs,rs] of personGroups){
  if(rs.length<2)continue;
  const files=new Set(rs.map(r=>r.f)),sex=new Set(rs.map(r=>r.sex).filter(x=>['M','F'].includes(x)));
  if(files.size!==rs.length||sex.size>1){report.unmergedIdentities.push({fs,reason:files.size!==rs.length?'ID FamilySearch repetido no mesmo arquivo':'Sexo incompatível',records:rs.map(r=>({file:r.file,id:r.id,name:r.name}))});continue;}
  const anchor=rs[0],out=anchor.f===0?anchor.id:allocate();
  for(const r of rs){mark(r,out,r.f,'ID FamilySearch coincidente');maps[r.f].set(r.id,out);grouped.add(r);}
  report.matches.push({fs,consolidated:out,records:rs.map(r=>({file:r.file,id:r.id,name:r.name}))});
 }
 for(let f=0;f<docs.length;f++)for(const r of docs[f].records)if(r.type==='INDI'&&!grouped.has(r)){const out=f===0?r.id:allocate();mark(r,out,f,'Preservado sem fusão');maps[f].set(r.id,out);}
 // Family matching: same family ID and compatible roles; no guessing by surname.
 for(let f=0;f<docs.length;f++)for(const r of docs[f].records)if(r.type==='FAM'){
  r.f=f;r.mapped={husb:r.roles.husb.map(x=>maps[f].get(x)),wife:r.roles.wife.map(x=>maps[f].get(x)),child:r.roles.child.map(x=>maps[f].get(x))};
  if(r.fs.length===1)addGroup(famGroups,r.fs[0],r);
 }
 const fg=new Set();
 const compatible=rs=>['husb','wife'].every(k=>new Set(rs.flatMap(r=>r.mapped[k])).size<=1)&&(()=>{let a=rs.flatMap(r=>[...r.mapped.husb,...r.mapped.wife]),b=rs.flatMap(r=>r.mapped.child);return !a.some(x=>b.includes(x))&&!(a.length&&rs.some(r=>r.mapped.husb.some(x=>rs.some(y=>y.mapped.wife.includes(x)))));})();
 function famGroup(key,rs,criterion){
  if(rs.length<2)return false;
  const files=new Set(rs.map(r=>r.f));if(files.size!==rs.length||!compatible(rs)){report.unmergedFamilies.push({fs:key,reason:'Papéis ou multiplicidade incompatíveis; mantidos separados',records:rs.map(r=>({file:r.file,id:r.id}))});return false;}
  const a=rs[0],out=a.f===0?a.id:allocate();for(const r of rs){mark(r,out,r.f,criterion);maps[r.f].set(r.id,out);fg.add(r);}
  report.familyMatches.push({key,consolidated:out,records:rs.map(r=>({file:r.file,id:r.id}))});return true;
 }
 for(const [key,rs] of famGroups)famGroup(key,rs,'ID familiar FamilySearch coincidente');
 // Families without FS: only both confirmed partners AND a shared child or exact date,
 // one candidate per file, with no distinct explicit family IDs. No union by couple alone.
 const pairs=new Map();
 for(const d of docs)for(const r of d.records)if(r.type==='FAM'&&r.mapped.husb.length===1&&r.mapped.wife.length===1)addGroup(pairs,r.mapped.husb[0]+'|'+r.mapped.wife[0],r);
 for(const [key,rs] of pairs){
  const remaining=rs.filter(r=>!fg.has(r));if(remaining.length!==2||remaining.every(r=>r.fs.length)||remaining[0].f===remaining[1].f)continue;
  const [a,b]=remaining,common=a.mapped.child.some(x=>b.mapped.child.includes(x)),sameDate=a.marriage&&b.marriage&&dateKey(a.marriage)===dateKey(b.marriage);
  if((common||sameDate)&&(!a.marriage||!b.marriage||sameDate))famGroup(key,remaining,'Casal identificado e filho/data coincidente');
 }
 for(let f=0;f<docs.length;f++)for(const r of docs[f].records)if(r.type==='FAM'&&!fg.has(r)){const out=f===0?r.id:allocate();mark(r,out,f,'Família preservada sem fusão');maps[f].set(r.id,out);}
 onProgress('Identidades e famílias mapeadas');
 // Documentary IDs reused for distinct sources are ambiguous in the original.
 // A synthetic SOUR keeps each original citation structured without attributing it to a wrong source.
 for(let f=0;f<docs.length;f++)for(const [id,rs] of docs[f].groups){
  if(rs[0].type==='INDI'||rs[0].type==='FAM')continue;
  const base=f===0?id:allocate();maps[f].set(id,base);
  if(rs.length===1){mark(rs[0],base,f,'Documento preservado');continue;}
  const alternatives=[];for(const r of rs){const out=allocate();mark(r,out,f,'Fonte concorrente preservada');alternatives.push(out);}
  const body='1 TITL Fonte ambígua na origem — revisar atribuição\n1 NOTE O identificador '+id+' foi reutilizado em documentos distintos. As citações vinculadas a esta ficha não atribuem autoria documental a nenhum candidato.\n'+alternatives.map(x=>'1 _NEXO_CANDIDATE '+x).join('\n');
  const placeholder={id,type:'SOUR',value:'',body,out:base,f,synthetic:true};output.push(placeholder);outById.set(base,placeholder);
  report.ambiguousSources.push({file:docs[f].name,original:id,placeholder:base,alternatives});
 }
 // Preserve complete records, pointers and citations. Master fields remain first.
 const originalMasterLinks=new Set();
 for(let f=0;f<docs.length;f++){
  onProgress('Incorporando '+docs[f].name);
  for(const r of docs[f].records){
   const body=rewrite(r.body,maps[f]),e=outById.get(r.out);
   if(f===0&&r.type==='FAM')for(const c of values(body,'CHIL'))originalMasterLinks.add(r.out+'|'+c);
   if(e){if(e.type!==r.type)throw Error('Tipos incompatíveis em '+r.out);e.body=fuseBody(e.body,body,report,e.out);}
   else{const q={type:r.type,value:r.value,body,out:r.out,f};output.push(q);outById.set(q.out,q);}
  }
 }
 // Quarantine cyclic child links without inventing alternative parentage.
 // No original master child link is automatically suspended.
 const cyclic=graphCycles(output),suspects=new Map();
 for(const {p,c,f} of cyclic){const k=f.out+'|'+c;if(!originalMasterLinks.has(k))suspects.set(k,{f,c});}
 function suspend(r,tag,value,altTag){const b=blocks(r.body);for(const x of b)if(x.tag===tag&&x.value===value){x.raw=x.raw.replace(new RegExp('^1 '+tag+' '),'1 '+altTag+' ');x.raw+='\n2 NOTE Vínculo suspenso por ciclo de ascendência; revisar documentação.';x.tag=altTag;}r.body=renderBlocks(b);}
 for(const {f,c} of suspects.values()){
  suspend(f,'CHIL',c,'_NEXO_CHIL');suspend(outById.get(c),'FAMC',f.out,'_NEXO_FAMC');report.cycleQuarantine.push({family:f.out,child:c,reason:'Ciclo de ascendência; vínculo original preservado como pendência não operacional'});
 }
 // Report multiple origin families without changing already documented parentage.
 for(const r of output)if(r.type==='INDI'&&values(r.body,'FAMC').length>1)report.warnings.push({type:'Múltiplas famílias de origem',person:r.out});
 const head=rewrite(docs[0].head,maps[0]);
 report.errors=validate(output,head);report.output=stats(output);
 report.counts={peopleMerged:report.matches.reduce((n,x)=>n+x.records.length-1,0),familiesMerged:report.familyMatches.reduce((n,x)=>n+x.records.length-1,0),ambiguousSources:report.ambiguousSources.length,cycleLinksSuspended:report.cycleQuarantine.length};
 // Preserve master header, document complementary headers in private report.
 report.headers=docs.map(d=>({file:d.name,header:d.head}));
 report.quality=assessQuality(output,report);
 const text=[head,...output.map(r=>'0 '+r.out+' '+r.type+(r.value?' '+r.value:'')+(r.body?'\n'+r.body:'')),'0 TRLR',''].join('\n');
 return {text,report};
}
return {parse,consolidate,validate,graphCycles,assessQuality};
})();
if(typeof module!=='undefined')module.exports=NexoBatch;
