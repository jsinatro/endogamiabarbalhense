/* Nexo v0.1 — motor transacional. Compartilha o parser e validador do Crivo. */
'use strict';
const Nexo=(()=>{
const C=typeof module!=='undefined'?require('../crivo/engine.js'):Crivo;
const cp=x=>JSON.parse(JSON.stringify(x)), {kids,val,refs,walk,render,names,label,fs}=C;
const norm=s=>String(s||'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const uniq=x=>[...new Set(x.filter(Boolean))], ptr=s=>/^@[^@\s]+@$/.test(s)&&s!=='@VOID@';
const node=(tag,value='',children=[])=>({tag,value,children,id:null});
const canonical=n=>JSON.stringify([n.tag,n.value,n.children.map(canonical)]);
const key=n=>canonical(n), equal=(a,b)=>key(a)===key(b);
const idfs=r=>uniq([...fs(r),...kids(r,'REFN').filter(x=>/familysearch|\bfsid\b/i.test(val(x,'TYPE'))).map(x=>x.value)].map(x=>x.trim().toUpperCase()));
const artificial=r=>names(r).some(n=>/^(familia |parentes? desconhecidos?|agrupamento |ancestrais? desconhecidos?)/u.test(norm(n))||(!['M','F'].includes(val(r,'SEX'))&&!C.events(r).some(e=>e.date)&&/^[\p{L}]+s (do|da|de|dos|das) [\p{L}]+(?: [\p{L}]+)?$/u.test(norm(n))));
function parse(text){const d=C.parse(text.replace(/\n[\r\n]+$/,'\n'));const e=C.validate(d);if(e.some(x=>x.type==='ID duplicado'))throw Error('IDs repetidos no arquivo. Corrija no Crivo antes de continuar.');return d;}
function stats(d){const r=d.roots, c=t=>r.filter(x=>x.tag===t).length;let citations=0,mediaRefs=0,notes=0;for(const root of r)for(const [x] of walk(root)){if(x!==root&&x.tag==='SOUR'&&root.tag!=='HEAD')citations++;if(x!==root&&x.tag==='OBJE')mediaRefs++;if(['NOTE','SNOTE'].includes(x.tag))notes++}return {version:d.version,people:c('INDI'),families:c('FAM'),sources:c('SOUR'),citations,notes,fs:r.filter(x=>x.tag==='INDI'&&idfs(x).length).length,fsIds:new Set(r.filter(x=>x.tag==='INDI').flatMap(idfs)).size,media:c('OBJE'),mediaRefs};}
const addIndex=(m,k,id)=>{if(!k)return;if(!m.has(k))m.set(k,new Set());m.get(k).add(id)};
function profiles(d){const m=C.model(d),p=new Map(),idx=new Map(),fsidx=new Map(),tokenidx=new Map();
 for(const [id,r] of m.people){const nn=uniq(names(r).map(norm)),ident=idfs(r),ev=C.events(r),sources=C.sourceInfo(m,r).map(s=>norm(s.title)+'|'+norm(s.page)+'|'+norm(s.text)).filter(s=>s.split('|')[1]&&s.split('|')[2]);
 const z=m.links.get(id),rel={parents:[...z.parents],spouses:[...z.spouses],children:[...z.children],siblings:uniq(z.origins.flatMap(o=>refs(m.families.get(o.fid),'CHIL'))).filter(x=>x!==id)};
 const v={id,r,names:nn,ident,ev,sources,sex:val(r,'SEX'),rel,artificial:artificial(r)};p.set(id,v);nn.forEach(n=>{addIndex(idx,n,id);const t=n.split(' ');if(t.length>1)addIndex(tokenidx,t[0]+' '+t.at(-1),id)});ident.forEach(x=>addIndex(fsidx,x,id));}
 return {m,p,idx,fsidx,tokenidx};}
const anySame=(a,b)=>a.some(x=>b.includes(x));
function compare(a,b,master,comp,approvals={}){
 const evidence=[],warnings=[],risks=[];let score=0,context=0;
 const plus=(s,v,c=false)=>{evidence.push(s);score+=v;if(c)context++};
 const sameFS=anySame(a.ident,b.ident);if(sameFS)plus('Identificador FamilySearch coincidente',100);
 if(a.ident.length&&b.ident.length&&!sameFS)warnings.push('Identificadores FamilySearch distintos');
 if(anySame(a.names,b.names))plus('Nome completo / variante coincidente',15);else if(a.names.some(n=>b.names.some(o=>{const x=n.split(' '),y=o.split(' ');return x.length>1&&y.length>1&&x[0]===y[0]&&x.at(-1)===y.at(-1)})))plus('Variante nominal aproximada',7);
 if(a.sex&&b.sex&&a.sex!==b.sex&&a.sex!=='U'&&b.sex!=='U')warnings.push('Sexo registrado divergente');
 for(const tags of [['BIRT'],['CHR','BAPM'],['DEAT']]){const x=a.ev.filter(e=>tags.includes(e.tag)),y=b.ev.filter(e=>tags.includes(e.tag));const xDates=x.filter(e=>e.date).map(e=>C.date(e.date)),yDates=y.filter(e=>e.date).map(e=>C.date(e.date));const dx=xDates.filter(d=>d.valid&&Number.isFinite(d.lo)&&Number.isFinite(d.hi)),dy=yDates.filter(d=>d.valid&&Number.isFinite(d.lo)&&Number.isFinite(d.hi));if(dx.length&&dy.length){if(dx.some(d=>dy.some(e=>d.lo===d.hi&&e.lo===e.hi&&d.lo===e.lo)))plus(tags[0]+': data exata coincidente',30,true);else if(dx.some(d=>dy.some(e=>d.lo<=e.hi&&e.lo<=d.hi)))plus(tags[0]+': datas compatíveis',12,true);else warnings.push(tags[0]+': datas incompatíveis');}if(x.some(e=>e.place&&y.some(f=>norm(e.place)===norm(f.place))))plus(tags[0]+': localidade coincidente',8);}
 for(const [rel,title] of Object.entries({parents:'Pais',spouses:'Cônjuges',children:'Filhos',siblings:'Irmãos'})){
  const ma=a.rel[rel].map(i=>master.p.get(i)).filter(Boolean),co=b.rel[rel].map(i=>comp.p.get(i)).filter(Boolean);
  if(co.some(q=>ma.some(p=>approvals[q.id]?.target===p.id||anySame(p.ident,q.ident))))plus(title+': identidade vinculada por ID ou revisão',22,true);
  else if(co.some(q=>ma.some(p=>anySame(p.names,q.names))))plus(title+': nomes coincidentes (não é prova independente)',5);
 }
 if(anySame(a.sources,b.sources))plus('Localizador e transcrição documental coincidentes (conferir menções)',12,true);
 if(a.artificial||b.artificial)risks.push('Possível agrupamento de pesquisa, não tratar como identidade biológica');
 for(const [p,graph] of [[a,master],[b,comp]])for(const sibId of p.rel.siblings){const sib=graph.p.get(sibId);if(!sib)continue;const dates=x=>x.ev.filter(e=>e.tag==='BIRT'&&e.date).map(e=>e.date);if(anySame(p.names,sib.names)){risks.push('Irmão homônimo registrado na mesma árvore: diferenciar as fichas.');const death=sib.ev.find(e=>e.tag==='DEAT'&&e.date),birth=p.ev.find(e=>e.tag==='BIRT'&&e.date);if(death&&birth){const x=C.date(death.date),y=C.date(birth.date);if(x.valid&&y.valid&&Number.isFinite(x.hi)&&Number.isFinite(y.lo)&&x.hi<y.lo)risks.push('Possível reutilização de nome após falecimento de irmão.');}}
 if(anySame(dates(p),dates(sib)))risks.push('Possível gemelaridade: mesma data de nascimento de irmão.');}
 
 // A confirmed relative can appear by several paths in an endogamous tree. Scores are ranking only.
 let classification=warnings.length?'contraditória':sameFS?'FamilySearch':risks.length?'possível duplicata':score>=53&&context>=2?'contextual forte':context?'possível duplicata':score?'homônimo':'sem evidência';
 return {target:a.id,score,classification,evidence,warnings:uniq([...warnings,...risks])};
}
function suggestions(master,comp,ids,decisions={}){const a=profiles(master),b=profiles(comp),approved=Object.fromEntries(Object.entries(decisions).filter(([,v])=>v.action==='merge'));return [...ids].map(id=>{const p=b.p.get(id);if(!p)return null;const set=new Set();for(const f of p.ident)for(const x of a.fsidx.get(f)||[])set.add(x);for(const n of p.names){for(const x of a.idx.get(n)||[])set.add(x);const t=n.split(' ');for(const x of a.tokenidx.get(t[0]+' '+t.at(-1))||[])set.add(x);}
 // Graph expansion from explicitly confirmed neighbors, including different names.
 for(const rel of Object.keys(p.rel))for(const other of p.rel[rel]){const target=approved[other]?.target;if(!target)continue;const m=a.p.get(target);const inverse={parents:'children',children:'parents',spouses:'spouses',siblings:'siblings'}[rel];for(const x of m?.rel[inverse]||[])set.add(x);}
 const candidates=[...set].map(x=>compare(a.p.get(x),p,a,b,approved)).sort((x,y)=>y.score-x.score||x.target.localeCompare(y.target));
 return {id,artificial:p.artificial,candidates,classification:candidates[0]?.classification||'novo indivíduo'};}).filter(Boolean);}
function scope(d,anchor,mode='all',depth=8){const {people,families,links}=C.model(d);if(mode==='all')return {people:new Set(people.keys()),families:new Set(families.keys())};if(!people.has(anchor))throw Error('Selecione o ancestral complementar.');const included=new Set([anchor]),fams=new Set(),q=[[anchor,0]],visited=new Set([anchor]);for(let i=0;i<q.length;i++){const [id,k]=q[i],z=links.get(id);if(k>=depth)continue;const fs=mode==='anc'?z.origins.map(o=>o.fid):mode==='desc'?z.unions:[...z.origins.map(o=>o.fid),...z.unions];for(const f of fs){fams.add(f);const r=families.get(f);const parents=[...refs(r,'HUSB'),...refs(r,'WIFE')],children=refs(r,'CHIL');const targets=mode==='anc'?parents:mode==='desc'?[...parents,...children]:[...parents,...children];for(const x of targets)if(people.has(x)){included.add(x);if(!visited.has(x)&&(mode!=='desc'||children.includes(x))){visited.add(x);q.push([x,k+1]);}}}}return {people:included,families:fams};}
function familyCases(master,comp,selected,decisions){const a=C.model(master),b=C.model(comp),map=new Map(Object.entries(decisions).filter(([k,v])=>selected.people.has(k)&&v.action==='merge').map(([k,v])=>[k,v.target]));const couples=new Map();for(const [id,f] of a.families){const ps=[...refs(f,'HUSB'),...refs(f,'WIFE')];if(ps.length===2)addIndex(couples,ps.sort().join('|'),id)}
 return [...selected.families].map(id=>{const r=b.families.get(id),ps=[...refs(r,'HUSB'),...refs(r,'WIFE')],mapped=ps.map(x=>map.get(x)),cs=refs(r,'CHIL').map(x=>map.get(x)).filter(Boolean);
 const targets=mapped.length===2&&mapped.every(Boolean)?[...(couples.get(mapped.sort().join('|'))||[])]:[];
 // Families with one known parent and shared child are offered for manual review, never merged automatically.
 if(mapped.includes(undefined)||mapped.length<2)for(const ch of cs)for(const fid of a.links.get(ch)?.origins.map(x=>x.fid)||[]){const f=a.families.get(fid);if(mapped.some(p=>p&&[...refs(f,'HUSB'),...refs(f,'WIFE')].includes(p))&&!targets.includes(fid))targets.push(fid)}
 const candidates=targets.map(target=>{const f=a.families.get(target),x=val(kids(f,'MARR')[0],'DATE'),y=val(kids(r,'MARR')[0],'DATE'),sameChild=cs.some(c=>refs(f,'CHIL').includes(c));const roleConflict=['HUSB','WIFE'].some(t=>refs(f,t).length&&refs(r,t).some(p=>map.get(p)!==refs(f,t)[0]));return {target,evidence:[sameChild?'Filho confirmado em comum':'',x&&y&&x===y?'Data de casamento igual':'',x&&y&&x!==y?'Datas de casamento diferentes — união sucessiva possível':'',roleConflict?'Papéis de cônjuge incompatíveis':''].filter(Boolean),blocked:roleConflict};});return {id,candidates};});}
function csv(rows){const cell=v=>{let s=String(v??'');if(/^[=+\-@\t\r]/.test(s)&&!/^@[A-Za-z0-9_]+@$/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"'};return rows.map(r=>r.map(cell).join(';')).join('\r\n')+'\r\n';}
function simulate(master,comp,opts={}){
 const selected=opts.selected||scope(comp,null,'all'), decisions=opts.decisions||{}, familyDecisions=opts.familyDecisions||{}, conflictDecisions=opts.conflictDecisions||{};
 if(master.version!==comp.version)throw Error('Versões GEDCOM diferentes. Exporte ambos na mesma versão antes de mesclar; conversão automática poderia perder estruturas.');
 const d=cp(master),mi=C.index(d),ci=C.index(comp),used=new Set(mi.keys()),mapping=new Map(),mapRows=[],changes=[],divergences=[],omissions=[],alloc={};
 const reserved=new Set([...mi.keys(),...ci.keys()]);function allocate(tag){const prefix=({INDI:'I',FAM:'F',SOUR:'S',NOTE:'N',SNOTE:'N',OBJE:'O',REPO:'R'})[tag]||'X';let id;do{id='@'+prefix+'NX'+String(alloc[prefix]=(alloc[prefix]||0)+1)+'@'}while(used.has(id)||reserved.has(id));used.add(id);return id;}
 const decisionsUsed=new Set();
 for(const id of selected.people){const v=decisions[id];if(v?.action==='merge'){if(!mi.has(v.target)||mi.get(v.target).tag!=='INDI'||!String(v.reason||'').trim())throw Error('Correspondência inválida ou sem justificativa: '+id);if(decisionsUsed.has(v.target))throw Error('Duas pessoas complementares apontam para '+v.target+'. Revise duplicatas de origem no Crivo.');decisionsUsed.add(v.target);mapping.set(id,v.target);}else if(v?.action==='ignore'){omissions.push({id,reason:v.reason||'Ignorado pelo usuário'});}else mapping.set(id,allocate('INDI'));}
 const famCases=familyCases(master,comp,selected,decisions),famUsed=new Set();for(const {id,candidates} of famCases){const v=familyDecisions[id];if(candidates.length&&!v?.action)throw Error('Família ainda não revisada: '+id);if(v?.action==='merge'){const cand=candidates.find(x=>x.target===v.target&&!x.blocked);if(!cand||!String(v.reason||'').trim()||famUsed.has(v.target))throw Error('Fusão familiar inválida: '+id);mapping.set(id,v.target);famUsed.add(v.target);}else mapping.set(id,allocate('FAM'));}
 // Include dependencies transitively. Never silently drop references outside a requested branch.
 const docset=new Set();if(opts.mode==='all'||!opts.mode)for(const [id,r] of ci)if(!['INDI','FAM'].includes(r.tag))docset.add(id);
 for(const id of [...mapping.keys(),...docset]){const r=ci.get(id);if(!r)continue;for(const [n] of walk(r))if(ptr(n.value)&&ci.has(n.value)&&!['INDI','FAM'].includes(ci.get(n.value).tag))docset.add(n.value);}
 for(const id of docset){const r=ci.get(id);mapping.set(id,allocate(r.tag));for(const [n] of walk(r))if(ptr(n.value)&&ci.has(n.value)&&!['INDI','FAM'].includes(ci.get(n.value).tag))docset.add(n.value);}
 function rewrite(n,owner,track=true){const v=cp(n);if(ptr(v.value)&&v.tag!=='CONT'&&v.tag!=='CONC'){if(mapping.has(v.value)){const next=mapping.get(v.value);if(v.value!==next){v.value=next;delete v.raw;}}else if(ci.has(v.value)){if(track)omissions.push({id:owner,reason:'Vínculo fora do recorte/ignorado: '+v.tag+' '+v.value,original:render(n).join('\n')});return null;}else{ // avoid accidental binding to a master record with same ID
  throw Error('Referência complementar sem declaração: '+v.value+' em '+owner);
 }}v.children=v.children.map(x=>rewrite(x,owner,track)).filter(Boolean);return v;}
 function copyRecord(r,track=true){const q=rewrite(r,r.id,track);if(q.id!==mapping.get(r.id)){q.id=mapping.get(r.id);delete q.raw;}return q;}
 // Exact whole-document match only, never URL-only. Do not dedup potentially relative media paths.
 const docIndex=new Map();for(const [id,r] of mi)if(!['INDI','FAM','OBJE'].includes(r.tag))addIndex(docIndex,key(r),id);
 for(let pass=0;pass<4;pass++){let changed=false;for(const id of docset){const r=ci.get(id);if(r.tag==='OBJE')continue;const q=copyRecord(r,false),hits=docIndex.get(key(q));if(hits?.size===1&&mapping.get(id)!==[...hits][0]){mapping.set(id,[...hits][0]);changed=true}}if(!changed)break;}
 // Conflict retains complete tagged subtree with source references remapped. Primary field remains first.
 const singleton=new Set(['SEX','BIRT','DEAT','CHR','BAPM','BURI','CREM','MARR','DIV','DATE','PLAC','TYPE','_FSFTID','_FSID','UID','RIN','HUSB','WIFE','PEDI','STAT']);
 const alt=(other)=>node('_NEXO_ALT',other.tag+(other.value?' '+other.value:''),other.children.map(cp));
 function mergeChildren(dest,src,owner,path=''){
  for(const other of src.children){if(dest.children.some(x=>equal(x,other)))continue;const peers=kids(dest,other.tag),p=peers[0],isPointerLink=['FAMC','FAMS','CHIL','HUSB','WIFE','SOUR','OBJE','NOTE','SNOTE'].includes(other.tag);
   const same=peers.find(x=>x.value===other.value&&(['NAME','FAMC','FAMS','CHIL','HUSB','WIFE'].includes(other.tag)));
   if(same){mergeChildren(same,other,owner,path+'/'+other.tag);continue;}
   if(p&&singleton.has(other.tag)&&!isPointerLink){const id=owner+'|'+path+'/'+other.tag+'|'+key(other);
    // Compatible partial events merge fields, differing date/place remain alternatives.
    if(['BIRT','DEAT','CHR','BAPM','BURI','CREM','MARR','DIV'].includes(other.tag)&&(!p.value||!other.value||p.value===other.value)&&['DATE','PLAC'].every(t=>!val(p,t)||!val(other,t)||norm(val(p,t))===norm(val(other,t)))){if(!p.value&&other.value){p.value=other.value;delete p.raw;}mergeChildren(p,other,owner,path+'/'+other.tag);continue;}
    if(p.value===other.value&&!p.children.length&&other.children.length){p.children=cp(other.children);continue;}
    const cd=conflictDecisions[id],action=cd?.action||'later';divergences.push({id,owner,field:path+'/'+other.tag,master:render(p).join('\n'),complement:render(other).join('\n'),action,reason:cd?.reason||'Preservar mestre; investigar alternativa'});
    if(action==='complement'){const i=dest.children.indexOf(p);dest.children[i]=cp(other);dest.children.push(alt(p));}else dest.children.push(alt(other));
    if(dest===mi.get(owner)){const message='Nexo: divergência '+other.tag+' — consultar extensão _NEXO_ALT e relatório da sessão.';if(!kids(dest,'NOTE').some(n=>n.value===message))dest.children.push(node('NOTE',message));}
    continue;
   }
   if(p&&['HUSB','WIFE'].includes(other.tag)&&p.value!==other.value)throw Error('Papéis familiares contraditórios em '+owner);
   dest.children.push(cp(other));
  }
 }
 const header=d.roots[0],trailer=d.roots.pop();
 const char=kids(header,'CHAR')[0];if(char&&char.value!=='UTF-8'){changes.push({id:'HEAD',action:'Codificação do arquivo de saída: UTF-8',original:char.value});char.value='UTF-8';delete char.raw;}
 if(d.version.startsWith('7')){
  let schema=kids(header,'SCHMA')[0];const remote=kids(comp.roots[0],'SCHMA')[0];
  if(remote){if(!schema){schema=node('SCHMA');header.children.push(schema);}for(const item of kids(remote,'TAG')){const [tag,uri]=item.value.split(/\s+/,2);const byTag=kids(schema,'TAG').find(x=>x.value.split(/\s+/,2)[0]===tag),byUri=kids(schema,'TAG').find(x=>x.value.split(/\s+/,2)[1]===uri);if(byTag&&byTag.value!==item.value||byUri&&byUri.value!==item.value)throw Error('Esquemas GEDCOM 7 incompatíveis para '+tag+'. Revise no Crivo antes de mesclar.');if(!byTag)schema.children.push(cp(item));}}
 }
 for(const id of mapping.keys()){const r=ci.get(id),target=mapping.get(id);if(!r)continue;
 const existing=mi.get(target);let q=copyRecord(r);
 if(r.tag==='INDI'&&artificial(r)){q.children.push(node('_NEXO_PESQUISA','Possível agrupamento artificial; não comprova ancestralidade'));changes.push({id:target,action:'Agrupamento de pesquisa sinalizado'});}
 if(existing){if(existing.tag!==r.tag)throw Error('Tipo de registro incompatível: '+target);if(['INDI','FAM'].includes(q.tag))mergeChildren(existing,q,target);else if(!equal(existing,q))throw Error('Fonte não idêntica: '+target);}
 else{d.roots.push(q);mi.set(target,q);}
 const choice=decisions[id]||familyDecisions[id];mapRows.push({file:opts.complementName||'Complementar',original:id,consolidated:target,fs:r.tag==='INDI'?idfs(r).join(' '):'',criterion:choice?.reason||(existing?'Documento integralmente idêntico':'Novo registro'),type:r.tag});changes.push({id:target,source:id,action:existing?'Consolidado':'Incorporado'});
 }
 // Preserve complementary header metadata in journal, not as a second operational HEAD.
 if(key(master.roots[0])!==key(comp.roots[0]))changes.push({id:'HEAD',action:'Cabeçalho complementar preservado na sessão (mestre mantido)',original:render(comp.roots[0]).join('\n')});
 for(const r of comp.roots.filter(x=>!x.id&&!['HEAD','TRLR'].includes(x.tag))){if(opts.mode==='all'||!opts.mode){const q=rewrite(r,r.tag);if(q&&!d.roots.some(x=>!x.id&&equal(x,q)))d.roots.push(q);changes.push({id:r.tag,action:'Registro sem ID preservado'});}else omissions.push({id:r.tag,reason:'Registro sem ID fora do recorte',original:render(r).join('\n')});}
 for(const [id,r] of ci)if(!mapping.has(id))mapRows.push({file:opts.complementName||'Complementar',original:id,consolidated:'',fs:r.tag==='INDI'?idfs(r).join(' '):'',criterion:decisions[id]?.reason||'Fora do recorte',type:r.tag});
 d.roots.push(trailer);
 // Retain and mark conflicting origin families; never assert either new lineage as biological.
 const m=C.model(d),masterModel=C.model(master);
 for(const [id,z] of m.links){const orig=z.origins,sets=new Set(orig.filter(o=>!o.pedi||o.pedi==='BIRTH').map(o=>o.ps.slice().sort().join('|')));const p=m.people.get(id);
 for(const origin of orig){const introduced=!masterModel.links.get(id)?.origins.some(o=>o.fid===origin.fid);const group=origin.ps.some(x=>artificial(m.people.get(x))||val(m.people.get(x),'_NEXO_PESQUISA'));
 if(introduced&&(sets.size>1||group)){let link=kids(p,'FAMC').find(n=>n.value===origin.fid);if(!link){link=node('FAMC',origin.fid);p.children.push(link);}if(!val(link,'_CRIVO_PEDI'))link.children.push(node('_CRIVO_PEDI',group?'PESQUISA':'HIPOTESE'));if(!val(link,'_NEXO_STATUS'))link.children.push(node('_NEXO_STATUS',group?'Agrupamento de pesquisa':'Filiação alternativa não confirmada'));divergences.push({id:id+'|'+origin.fid,owner:id,field:'FAMC',master:'Filiação mestre preservada',complement:origin.fid,action:'later',reason:group?'Possível agrupamento artificial':'Mais de uma origem biológica possível'});}
 }
 }
 // Duplicate reciprocal pointer lines can carry distinct metadata. merge same pointer children already handled.
 // Complete reciprocity only for included family members and safely known roles.
 const now=C.model(d);for(const [fid,f] of now.families){for(const [t,rt] of [['HUSB','FAMS'],['WIFE','FAMS'],['CHIL','FAMC']])for(const id of refs(f,t)){const p=now.people.get(id);if(p&&!refs(p,rt).includes(fid)){p.children.push(node(rt,fid));changes.push({id,action:'Reciprocidade incluída '+rt+' '+fid});}}}
 if(d.version.startsWith('7')){
  const defs={'_NEXO_ALT':'alternativa','_NEXO_PESQUISA':'agrupamento','_NEXO_STATUS':'status'};
  const usedTags=new Set(d.roots.flatMap(r=>[...walk(r)].map(([x])=>x.tag)));
  let schema=kids(header,'SCHMA')[0];
  for(const [tag,slug] of Object.entries(defs))if(usedTags.has(tag)){if(!schema){schema=node('SCHMA');header.children.push(schema);}const uri='https://jsinatro.github.io/nta/nexo-genealogico/#'+slug,old=kids(schema,'TAG').find(x=>x.value.startsWith(tag+' '));if(old&&old.value!==tag+' '+uri)throw Error('Extensão Nexo conflita com schema existente: '+tag);if(!old)schema.children.push(node('TAG',tag+' '+uri));}
 }
 const errors=C.validate(d);const result={doc:d,text:C.serialize(d),errors,changes,divergences,omissions,mapRows,before:stats(master),complement:stats(comp),after:stats(d)};
 return result;
}
return {parse,stats,profiles,compare,suggestions,scope,familyCases,simulate,csv,artificial,label,names,fs:idfs,validate:C.validate,serialize:C.serialize,model:C.model,render:C.render,kids,val,refs};
})();
if(typeof module!=='undefined')module.exports=Nexo;
