'use strict';
/* Explicit private interchange: never applies corrections from an audit. */
const AtlasCrivo=(()=>{
const FORMAT='NTA-CRIVO-PENDENCIAS',MAX=2000;
const norm=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[/\s]+/g,' ').trim().toLowerCase();
const cleanId=s=>String(s||'').trim().replace(/^@([^@]+)@$|^$/,'$1');
function str(x,n,label,required=false){if(x==null)x='';if(typeof x!=='string'||x.length>n||/[\x00-\x08\x0b-\x0c\x0e-\x1f]/.test(x)||required&&!x.trim())throw Error('Campo inválido: '+label);return x.trim()}
function person(x={}){if(!x||typeof x!=='object'||Array.isArray(x))throw Error('Referência de pessoa inválida.');return {id:cleanId(str(x.id,160,'ID GEDCOM')),name:str(x.name,300,'nome'),atlas:str(x.atlas,160,'ID Atlas'),fs:str(x.fs,40,'FamilySearch').toUpperCase(),book:str(x.book,160,'ID do livro'),ambiguous:x.ambiguous===true}}
function typeFor(a){let t=norm(a);if(/duplic|homonim|identidade|variantes de nome/.test(t))return 'Possível duplicata';if(/contradi|diverg|cronolog|data|idade|sexo/.test(t))return 'Contradição';if(/parent|famil|filiac|ciclo|vincul|pedigree/.test(t))return 'Parentesco';if(/local|lugar|acervo/.test(t))return 'Onde pesquisar?';if(/hipotes/.test(t))return 'Hipótese';return 'Documento'}
function normalize(o){
 if(!o||typeof o!=='object')throw Error('Relatório inválido.');
 if(o.format===FORMAT&&o.version===1){
  if(!Array.isArray(o.findings)||o.findings.length>MAX)throw Error('Relatório Crivo inválido (máximo 2.000 pendências).');
  const seen=new Set();return {source:'Crivo',rows:o.findings.map(a=>{if(!a||typeof a!=='object')throw Error('Pendência inválida.');const id=str(a.id,200,'ID da pendência',true);if(seen.has(id))throw Error('ID de pendência duplicado.');seen.add(id);
   if(!['pending','deferred','investigated'].includes(a.status))throw Error('Situação desconhecida no relatório Crivo.');
   if(a.related!=null&&(!Array.isArray(a.related)||a.related.length>20))throw Error('Referências relacionadas inválidas.');return {id,source:'Crivo',target:person(a.person),related:(a.related||[]).map(person),when:str(a.when,100,'data da decisão'),title:str(a.title,180,'título',true).replace(/[\r\n]+/g,' '),type: str(a.type,100,'tipo'),status:a.status,description:str(a.description,3400,'descrição'),reason:str(a.reason,1800,'justificativa'),where:str(a.where,2000,'onde pesquisar'),link:str(a.link,1500,'link'),priority:str(a.priority,100,'prioridade')};})}
 }
 if(o.format==='NTA-REVIEW-2'){
  if(!Array.isArray(o.decisions)||o.decisions.length>MAX||typeof o.working!=='string'||o.working.length>20000000)throw Error('Sessão Prisma inválida ou grande demais.');
  const parsed=AtlasEdit.parse(o.working),ident=identities(parsed),records=new Map(parsed.records.filter(r=>r.tag==='INDI').map(r=>[r.id,r])),seen=new Set();return {source:'Prisma',rows:o.decisions.map((a,i)=>{if(!Array.isArray(a)||a.length!==2||typeof a[0]!=='string'||!a[1]||!['deferred','investigated'].includes(a[1].status))throw Error('Decisão inválida na sessão Prisma.');if(seen.has(a[0]))throw Error('Decisão duplicada.');seen.add(a[0]);const v=a[1],id=cleanId(str(v.id,160,'registro')),x=ident.get(id);
   return {id:str(a[0],4096,'chave da decisão',true),source:'Prisma',target:x||person({id}),title:str(v.type||'Revisão documental',180,'tipo',true),type:str(v.type,100,'tipo'),status:v.status,description:str(v.desc,3400,'descrição'),reason:str(v.reason,1800,'justificativa'),where:'',link:'',priority:'',when:str(v.when,100,'data da decisão'),legacyRecord:records.get(id)?comparable(records.get(id)):'',legacyTitle:('Auditoria NTA: '+String(v.type||'Revisão')).slice(0,180).replace(/[\r\n]/g,' '),legacyDetail:['Decisão original: '+(v.status==='deferred'?'Adiada':'Investigada'),'Alerta: '+String(v.desc||''),'Justificativa: '+v.reason,'Data: '+String(v.when||''),'Referência da revisão: '+a[0]].join('\n').replace(/\r\n?/g,'\n')};})}
 }
 throw Error('Formato não reconhecido. Use um relatório NTA-CRIVO-PENDENCIAS v1 ou a sessão privada NTA-REVIEW-2 do Prisma.');
}
function identities(doc){
 const map=new Map();for(const r of doc.records){if(r.tag!=='INDI'||!r.id)continue;
 const lines=r.lines.map(l=>{const m=/^(\d+)\s+(\S+)(?:\s+(.*))?$/.exec(l);return m?{level:+m[1],tag:m[2],value:m[3]||''}:null}).filter(Boolean),level1=lines.filter(s=>s.level===1),get=t=>level1.find(s=>s.tag===t)?.value||'',unique=a=>[...new Set(a.map(x=>String(x||'').trim()).filter(Boolean))];
 const fs=unique([...level1.filter(s=>['_FSFTID','_FSID'].includes(s.tag)).map(s=>s.value),...level1.filter(s=>s.tag==='NOTE').map(s=>/^FamilySearch ID:\s*([A-Z0-9]+-[A-Z0-9]+)$/i.exec(s.value)?.[1]),...lines.flatMap((s,i)=>s.level===1&&s.tag==='EXID'&&lines.slice(i+1,lines.findIndex((x,j)=>j>i&&x.level<=1)<0?lines.length:lines.findIndex((x,j)=>j>i&&x.level<=1)).some(x=>x.level===2&&x.tag==='TYPE'&&/familysearch/i.test(x.value))?[s.value]:[])].filter(Boolean).map(s=>s.toUpperCase()));
 const book=unique(level1.filter(s=>s.tag==='REFN').map(s=>s.value).filter(s=>/^(?:[0-9]+(?:\.[A-Z0-9]+)*|EXT\.[0-9]+)$/.test(s))),atlas=unique(level1.filter(s=>s.tag==='_ATLASID').map(s=>s.value));
 map.set(r.id,{id:r.id,name:get('NAME').replace(/\//g,' ').replace(/\s+/g,' ').trim(),atlas:atlas.length===1?atlas[0]:'',fs:fs.length===1?fs[0]:'',book:book.length===1?book[0]:'',ambiguous:atlas.length>1||fs.length>1||book.length>1,identifiers:{atlas,fs,book},comparable:comparable(r)})
 }return map
}
function comparable(r){let skip=false;return r.lines.filter(l=>{if(/^\s*[01]\s/.test(l))skip=/^1 _ATASK(?:\s|$)/.test(l);return !skip&&l.trim()}).join('\n')}
// Index identifiers once per collection instead of rescanning every person for every row.
const identifierIndexes=new WeakMap();
function suggest(target,index,row=null){
 if(row?.source==='Prisma'&&row.legacyRecord!==index.get(target.id)?.comparable)return {id:'',message:'Registro da sessão diferente ou ausente: confirme manualmente a pessoa.'};
 if(target.ambiguous)return {id:'',message:'Há identificadores conflitantes no relatório; escolha a pessoa manualmente.'};
 const fields=['atlas','fs','book'].filter(k=>target[k]);if(fields.length){
  let maps=identifierIndexes.get(index);if(!maps){maps={atlas:new Map(),fs:new Map(),book:new Map()};for(const p of index.values())for(const k of Object.keys(maps))for(const v of p.identifiers?.[k]||(p[k]?[p[k]]:[])){if(!maps[k].has(v))maps[k].set(v,[]);maps[k].get(v).push(p)}identifierIndexes.set(index,maps)}
  const all=(maps[fields[0]].get(target[fields[0]])||[]).filter(p=>!p.ambiguous&&fields.every(k=>maps[k].get(target[k])?.length===1&&p[k]===target[k]));
  if(all.length===1)return {id:all[0].id,message:'Identificador genealógico correspondente — confirme a pessoa.',strong:!!(target.atlas||target.fs)&&!!target.name&&norm(target.name)===norm(all[0].name)};
  return {id:'',message:'Identificador ausente, conflitante ou duplicado. Selecione manualmente.'}
 }
 const x=index.get(target.id);if(x&&!x.ambiguous&&target.name&&norm(x.name)===norm(target.name))return {id:x.id,message:'ID GEDCOM e nome coincidem — confirme a pessoa.'};
 return {id:'',message:'Sem identificação segura; selecione manualmente.'}
}
async function origin(row){const bytes=new TextEncoder().encode(JSON.stringify([row.source,row.id,row.target.atlas||row.target.fs||row.target.book||row.target.id]));const hash=await crypto.subtle.digest('SHA-256',bytes);return Array.from(new Uint8Array(hash),v=>v.toString(16).padStart(2,'0')).join('')}
function task(row){const detail=[row.description,row.reason?'Justificativa da revisão: '+row.reason:'',row.priority?'Prioridade na auditoria: '+row.priority:'',row.when?'Data da decisão: '+row.when:'','Origem: '+row.source+' · '+(row.status==='deferred'?'Adiada':row.status==='investigated'?'Investigada (não implica resolução)':'Pendente')].filter(Boolean).join('\n\n');return {title:row.title,type:typeFor(row.type||row.title),status:row.status==='investigated'?'Em andamento':'Aberta',detail,where:row.where,link:row.link}}
function existing(doc){const set=new Set();for(const r of doc.records)if(r.tag==='INDI')for(const l of r.lines)if(/^2 _AIMPORT [a-f0-9]{64}$/.test(l))set.add(r.id+':'+l.slice(11));return set}
function legacyDuplicate(tasks,personId,row){return row.source==='Prisma'&&tasks.some(t=>t.person===personId&&t.title===row.legacyTitle&&t.detail===row.legacyDetail)}
function importSelected(doc,choices){if(!Array.isArray(choices)||!choices.length||choices.length>MAX)throw Error('Selecione as pendências que deseja importar.');const seen=existing(doc),index=identities(doc),oldTasks=AtlasStudioModel.index(doc,parseAtlasGedcom(AtlasEdit.serialize(doc)).individuals).tasks;let count=0,skipped=0;
 for(const {row,personId,key} of choices){if(!index.has(personId)||!row||!/^[a-f0-9]{64}$/.test(key))throw Error('Pessoa ou identificação de pendência inválida.');const identity=personId+':'+key;if(seen.has(identity)||legacyDuplicate(oldTasks,personId,row)){skipped++;continue}
  AtlasStudioModel.saveImportedTask(doc,personId,task(row),key);seen.add(identity);count++}
 return {count,skipped}
}
return {FORMAT,normalize,identities,suggest,origin,task,existing,legacyDuplicate,importSelected};
})();
