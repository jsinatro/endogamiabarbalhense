'use strict';
const AtlasSources=(()=>{
const info=s=>{const m=s.match(/^\s*(\d+)\s+(?:(@[^@\s]+@)\s+)?([A-Z0-9_]+)(?:[ \t]+(.*))?$/i);return m?{level:+m[1],tag:m[3].toUpperCase(),value:m[4]||''}:null};
const ref=s=>/^@([^@\s]+)@$/.exec(s||'')?.[1];
const pointer=id=>'@'+id+'@';
const normalize=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
function spans(lines,level,start=1,end=lines.length){const out=[];let current;for(let i=start;i<end;i++){const q=info(lines[i]);if(q&&q.level<=level){if(current)current.end=i;current=null;if(q.level===level){current={...q,index:i,end};out.push(current)}}}if(current){while(current.end>current.index+1&&!lines[current.end-1].trim())current.end--}return out}
function get(doc,id,tag){const r=doc.records.find(x=>x.id===id&&(!tag||x.tag===tag));if(!r)throw Error('Registro não encontrado: '+id);return r}
const is7=doc=>doc.records[0].lines.some(x=>{const q=info(x);return q?.tag==='VERS'&&q.level===2&&/^7(?:\.|$)/.test(q.value)});
function read(lines,b){if(!b)return '';let s=b.value;for(const c of spans(lines,b.level+1,b.index+1,b.end))if(c.tag==='CONT'||c.tag==='CONC')s+=(c.tag==='CONT'?'\n':'')+c.value;return s.replace(/@@/g,'@')}
function encoded(doc,level,tag,value){
 const v=String(value??'').replace(/\r\n|\r/g,'\n');if(v.length>12000||/[\x00-\x08\x0b-\x1f]/.test(v))throw Error('Texto inválido ou superior a 12.000 caracteres.');
 const out=[],seven=is7(doc);for(const [i,line] of v.split('\n').entries()){
 const escaped=line.replace(/@/g,'@@'),parts=[];let part='',bytes=0;for(const c of escaped){const n=c.codePointAt(0),size=n<128?1:n<2048?2:n<65536?3:4;if(!seven&&bytes+size>180){parts.push(part);part='';bytes=0}part+=c;bytes+=size}parts.push(part);
 for(const [j,p] of parts.entries()){const prefix=j?level+1+' CONC':i?level+1+' CONT':level+' '+tag;out.push(prefix+(p?' '+p:''))}
 }return out
}
function insert(lines,end,items){while(end>1&&!lines[end-1].trim())end--;lines.splice(end,0,...items);return end}
function set(doc,lines,level,tag,value,start=1,end=lines.length){
 const found=spans(lines,level,start,end).filter(x=>x.tag===tag),v=String(value??'');
 if(found.length>1)throw Error('Há múltiplos campos '+tag+'. Edite este registro no GEDCOM para evitar perda de dados.');
 const b=found[0];if(b&&read(lines,b)===v)return;
 if(b){const children=spans(lines,level+1,b.index+1,b.end);const extra=children.filter(x=>!['CONT','CONC'].includes(x.tag)).flatMap(x=>lines.slice(x.index,x.end));
 if(!v&&extra.length)throw Error('O campo '+tag+' contém dados subordinados. Não é seguro apagá-lo.');
 lines.splice(b.index,b.end-b.index,...(v?encoded(doc,level,tag,v).concat(extra):[]))}
 else if(v)insert(lines,end,encoded(doc,level,tag,v));
}
const fields={title:'TITL',author:'AUTH',publication:'PUBL',abbr:'ABBR',text:'TEXT'};
function details(doc,id,record=null){const r=record||get(doc,id,'SOUR'),bs=spans(r.lines,1),out={id};for(const [k,t] of Object.entries(fields))out[k]=read(r.lines,bs.find(b=>b.tag===t));out.media=bs.filter(b=>b.tag==='OBJE').map(b=>ref(b.value)).filter(Boolean);out.repositories=bs.filter(b=>b.tag==='REPO').map(b=>ref(b.value)||b.value);return out}
function catalog(doc){const counts=new Map();for(const r of doc.records)for(const s of r.lines.slice(1)){const q=info(s),id=q?.tag==='SOUR'?ref(q.value):null;if(id)counts.set(id,(counts.get(id)||0)+1)}return doc.records.filter(r=>r.tag==='SOUR'&&r.id).map(r=>({...details(doc,r.id,r),count:counts.get(r.id)||0})).sort((a,b)=>(a.title||a.id).localeCompare(b.title||b.id,'pt-BR'))}
function newId(doc,prefix){let n=1;while(doc.ids.has(prefix+n))n++;const id=prefix+n;doc.ids.add(id);return id}
function saveSource(doc,id,input){if(!String(input.title||'').trim())throw Error('Informe o título da fonte.');if(!id){id=newId(doc,'NTAS');doc.records.splice(doc.records.length-1,0,{id,tag:'SOUR',level:0,lines:['0 '+pointer(id)+' SOUR']})}const r=get(doc,id,'SOUR');for(const [k,t] of Object.entries(fields))if(Object.hasOwn(input,k))set(doc,r.lines,1,t,input[k]);return id}
const events=new Set(['BIRT','DEAT','BURI','CREM','CHR','BAPM','ADOP','RESI','OCCU','EDUC','EMIG','IMMI','CENS','RELI','NATU','MARR','DIV','ENGA','EVEN','FACT','WILL','PROB','RETI','GRAD','MARB','MARC','MARL','MARS','ANUL','DIVF','ORDN','CONF','BLES','FCOM','PROP','TITL','CAST']);
function targets(doc,id,record=null){const r=record||get(doc,id);if(!['INDI','FAM'].includes(r.tag))throw Error('Registro não é uma pessoa ou família.');return [{key:'record',label:r.tag==='INDI'?'Pessoa — registro geral':'Família — registro geral',level:1,start:1,end:r.lines.length},...spans(r.lines,1).filter(b=>events.has(b.tag)||b.tag.startsWith('_')&&spans(r.lines,2,b.index+1,b.end).some(c=>c.tag==='DATE'||c.tag==='PLAC')).map(b=>({key:String(b.index),label:b.tag+' · '+[read(r.lines,b),...spans(r.lines,2,b.index+1,b.end).filter(c=>['DATE','PLAC','TYPE'].includes(c.tag)).map(c=>read(r.lines,c))].filter(Boolean).join(' · '),level:2,start:b.index+1,end:b.end}))]}
function cites(doc,id,record=null){const r=record||get(doc,id),out=[];for(const t of targets(doc,id,r))for(const b of spans(r.lines,t.level,t.start,t.end).filter(x=>x.tag==='SOUR')){const children=spans(r.lines,b.level+1,b.index+1,b.end),data=children.find(x=>x.tag==='DATA'),txt=data&&spans(r.lines,b.level+2,data.index+1,data.end).find(x=>x.tag==='TEXT');out.push({index:b.index,target:t.key,context:t.label,sourceId:ref(b.value)||'',inline:ref(b.value)?'':read(r.lines,b),page:read(r.lines,children.find(x=>x.tag==='PAGE')),quality:read(r.lines,children.find(x=>x.tag==='QUAY')),text:read(r.lines,txt)})}return out}
function saveCitation(doc,id,targetKey,sourceId,input,index=null){
 const r=get(doc,id),t=targets(doc,id).find(x=>x.key===targetKey);if(!t)throw Error('Evento não encontrado. Abra a ficha novamente.');
 let b;
 if(index!==null){b=spans(r.lines,t.level,t.start,t.end).find(x=>x.index===index&&x.tag==='SOUR');if(!b)throw Error('Citação não encontrada.');if(!ref(b.value))throw Error('Citação textual legada: preserve o original ou vincule uma nova fonte estruturada.');if(ref(b.value)!==sourceId)throw Error('A fonte de uma citação existente não pode ser substituída.')}
 else{get(doc,sourceId,'SOUR');const pos=insert(r.lines,t.end,[t.level+' SOUR '+pointer(sourceId)]);b=spans(r.lines,t.level,t.start,r.lines.length).find(x=>x.index===pos&&x.tag==='SOUR');if(!b)throw Error('Falha ao inserir citação.')}
 const at=b.index,L=t.level+1,locate=()=>spans(r.lines,t.level,t.start,r.lines.length).find(x=>x.index===at);
 if(!['','0','1','2','3'].includes(String(input.quality??'')))throw Error('Qualidade inválida.');
 for(const [tag,value] of [['PAGE',input.page],['QUAY',input.quality]]){b=locate();set(doc,r.lines,L,tag,value,at+1,b.end)}
 b=locate();const data=spans(r.lines,L,at+1,b.end).filter(x=>x.tag==='DATA');if(data.length>1)throw Error('Citação com múltiplos blocos DATA.');let d=data[0];if(!d&&input.text){insert(r.lines,b.end,[L+' DATA']);b=locate();d=spans(r.lines,L,at+1,b.end).find(x=>x.tag==='DATA')}if(d)set(doc,r.lines,L+1,'TEXT',input.text,d.index+1,d.end);return id
}
function removeCitation(doc,id,index){const r=get(doc,id),c=cites(doc,id).find(x=>x.index===index);if(!c)throw Error('Citação não encontrada.');const t=targets(doc,id).find(x=>x.key===c.target),b=spans(r.lines,t.level,t.start,t.end).find(x=>x.index===index);r.lines.splice(b.index,b.end-b.index);return id}
function attach(doc,id,path,title,mime){const r=get(doc,id,'SOUR');if(!/^media\/[a-zA-Z0-9_-]+\.(jpg|png|webp|gif|pdf)$/.test(path))throw Error('Caminho inválido.');const mid=newId(doc,'NTAM'),seven=is7(doc),format=mime==='image/jpeg'?'jpg':mime.split('/')[1];const lines=['0 '+pointer(mid)+' OBJE','1 FILE '+path,'2 FORM '+(seven?mime:format),...encoded(doc,2,'TITL',title)];doc.records.splice(doc.records.length-1,0,{id:mid,tag:'OBJE',level:0,lines});insert(r.lines,r.lines.length,['1 OBJE '+pointer(mid)]);return mid}
function media(doc,id){const r=get(doc,id,'SOUR');return details(doc,id).media.flatMap(mid=>{const ob=doc.records.find(x=>x.id===mid&&x.tag==='OBJE');return ob?spans(ob.lines,1).filter(x=>x.tag==='FILE').map(b=>({path:b.value,title:read(ob.lines,spans(ob.lines,2,b.index+1,b.end).find(x=>x.tag==='TITL'))||mid})):[]})}
return {catalog,details,saveSource,targets,cites,saveCitation,removeCitation,attach,media,normalize};
})();