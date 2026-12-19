'use strict';
function parseAtlasGedcom(text){
 const lines=text.replace(/^\uFEFF/,'').split(/\r\n|\n|\r/),records=[];let current=null,header=false,trailer=false;
 for(const line of lines){const m=line.trim().match(/^(\d+)\s+(?:(@[^@\s]+@)\s+)?([A-Z0-9_]+)(?:\s+(.*))?$/i);if(!m)continue;
 const level=Number(m[1]),tag=m[3].toUpperCase(),value=(m[4]||'').trim();
 if(level===0){if(tag==='HEAD')header=true;if(tag==='TRLR')trailer=true;current={id:m[2]?.slice(1,-1),tag,value,lines:[]};records.push(current);}
 else if(current)current.lines.push({level,tag,value});}
 if(!header||!trailer)throw Error('Arquivo inválido: HEAD ou TRLR não encontrado.');
 const people=Object.create(null),families=[];
 const getYear=value=>{const matches=value.match(/(?:^|\D)(\d{4})(?!\d)/g);return matches?.length===1?Number(matches[0].match(/\d{4}/)[0]):null};
 for(const r of records){
  if(r.tag==='FAM'){families.push(r);continue;}if(r.tag!=='INDI'||!r.id)continue;
  if(people[r.id])throw Error('Identificador duplicado no GEDCOM: '+r.id);
  let p={id:r.id,name:'Nome não informado',sex:'U',birthYear:null,deathYear:null,birthDate:'',deathDate:'',birthPlace:'',deathPlace:'',place:'',fatherId:null,motherId:null,spouseIds:[],childrenIds:[],names:[],unions:[],parentFamilies:[],restricted:r.lines.some(x=>x.level===1&&x.tag==='RESN'&&/^(privacy|confidential|confidentiality)$/i.test(x.value))},event='',named=false;
  for(const {level,tag,value} of r.lines){
   if(level===1){event=tag;if(tag==='NAME'&&!named){p.name=value.replace(/\//g,' ').replace(/\s+/g,' ').trim()||p.name;named=true;}if(tag==='SEX')p.sex=value.toUpperCase();if(tag==='DEAT'&&value.toUpperCase()==='Y')p.deathRecorded=true;}
   if(level===2&&(event==='BIRT'||event==='DEAT')){
    const kind=event==='BIRT'?'birth':'death';
    if(tag==='DATE'&&!p[kind+'Date']){p[kind+'Date']=value;p[kind+'Year']=getYear(value);if(event==='DEAT'&&value)p.deathRecorded=true;}
    if(tag==='PLAC'&&!p[kind+'Place'])p[kind+'Place']=value;
   }
  }
  p.names=[...new Set(r.lines.filter(x=>x.level===1&&x.tag==='NAME').map(x=>x.value.replace(/\//g,' ').replace(/\s+/g,' ').trim()).filter(Boolean))];
  p.place=p.birthPlace||p.deathPlace;people[r.id]=p;
 }
 if(!Object.keys(people).length)throw Error('O GEDCOM não contém registros INDI.');
 const ref=v=>v.match(/^@([^@]+)@$/)?.[1],add=(p,key,id)=>{if(id&&people[id]&&!p[key].includes(id))p[key].push(id)};
 for(const fam of families){const husband=ref(fam.lines.find(x=>x.level===1&&x.tag==='HUSB')?.value||''),wife=ref(fam.lines.find(x=>x.level===1&&x.tag==='WIFE')?.value||'');const children=fam.lines.filter(x=>x.level===1&&x.tag==='CHIL').map(x=>ref(x.value)).filter(id=>people[id]);
  const family={id:fam.id||'',parents:[husband,wife].filter(id=>id&&people[id]),husbandId:people[husband]?husband:null,wifeId:people[wife]?wife:null,children,restricted:fam.lines.some(x=>x.level===1&&x.tag==='RESN'&&/^(privacy|confidential|confidentiality)$/i.test(x.value)),marriageDate:'',marriagePlace:''};
  let inMarriage=false;for(const x of fam.lines){if(x.level===1)inMarriage=x.tag==='MARR';else if(inMarriage&&x.level===2){if(x.tag==='DATE')family.marriageDate=x.value;if(x.tag==='PLAC')family.marriagePlace=x.value;}}
  for(const id of new Set(family.parents))people[id].unions.push(family);
  for(const id of new Set(children))people[id].parentFamilies.push(family);
  if(people[husband]&&people[wife]){add(people[husband],'spouseIds',wife);add(people[wife],'spouseIds',husband);}
  for(const child of children){if(people[husband]&&husband!==child){people[child].fatherId??=husband;add(people[husband],'childrenIds',child);}if(people[wife]&&wife!==child){people[child].motherId??=wife;add(people[wife],'childrenIds',child);}}
 }

 const recMap=new Map(records.filter(r=>r.id).map(r=>[r.id,r]));
 const valRef=v=>/^@([^@]+)@$/.exec(v)?.[1];
 const direct=(r,t)=>r?.lines.find(x=>x.level===1&&x.tag===t)?.value||'';
 function blocks(lines,level=1){const out=[];let cur;for(const x of lines){if(x.level===level){cur={...x,children:[]};out.push(cur)}else if(x.level>level&&cur)cur.children.push(x)}return out}
 function fullText(node){let s=node.value||'';for(const x of node.children||[]){if(x.level===node.level+1&&(x.tag==='CONT'||x.tag==='CONC'))s+=(x.tag==='CONT'?'\n':'')+x.value}return s}
 function note(n){const r=recMap.get(valRef(n.value));if(!r)return fullText(n);let s=r.value||direct(r,'TEXT');for(const x of r.lines)if(x.level===1&&(x.tag==='CONT'||x.tag==='CONC'))s+=(x.tag==='CONT'?'\n':'')+x.value;return s||n.value}
 function source(n,context){const r=recMap.get(valRef(n.value));const title=r?(fullText(blocks(r.lines).find(x=>x.tag==='TITL')||{value:direct(r,'ABBR')||n.value})||n.value):fullText(n);const children=blocks(n.children,n.level+1),page=children.find(x=>x.tag==='PAGE'),data=children.filter(x=>x.tag==='DATA').flatMap(x=>blocks(x.children,x.level+1).filter(y=>y.tag==='TEXT')),texts=[...children.filter(x=>x.tag==='TEXT'),...data];return {title,context,page:page?fullText(page):'',text:texts.map(fullText).join('\n')}}
 function media(n,context){const r=recMap.get(valRef(n.value)),ls=r?r.lines:n.children;return {title:ls.find(x=>x.tag==='TITL')?.value||'',files:ls.filter(x=>x.tag==='FILE').map(x=>x.value),context,ref:valRef(n.value)||''}}
 const labels={BIRT:'Nascimento',CHR:'Batismo',BAPM:'Batismo',DEAT:'Falecimento',BURI:'Sepultamento',CREM:'Cremação',ADOP:'Adoção',RESI:'Residência',OCCU:'Ocupação',EDUC:'Escolaridade',EMIG:'Emigração',IMMI:'Imigração',CENS:'Censo',RELI:'Religião',NATU:'Naturalização',MARR:'Casamento',DIV:'Divórcio',ENGA:'Noivado',EVEN:'Evento',FACT:'Informação',WILL:'Testamento',PROB:'Inventário',RETI:'Aposentadoria',GRAD:'Formatura'};
 function details(r){const events=[],sources=[],notes=[],mediaItems=[];if(!r)return {events,sources,notes,mediaItems};for(const n of blocks(r.lines)){if(n.tag==='SOUR')sources.push(source(n,'Registro'));if(['NOTE','SNOTE'].includes(n.tag))notes.push({text:note(n),context:'Registro'});if(n.tag==='OBJE')mediaItems.push(media(n,'Registro'));const child=tag=>n.children.find(x=>x.level===n.level+1&&x.tag===tag)?.value||'';const label=labels[n.tag]||(n.tag.startsWith('_')&&(child('DATE')||child('PLAC'))?n.tag:'');if(label)events.push({label:child('TYPE')||label,date:child('DATE'),year:getYear(child('DATE')),place:child('PLAC'),value:n.value==='Y'||n.value==='N'?'':n.value});for(const k of blocks(n.children,n.level+1)){const context=label||n.tag;if(k.tag==='SOUR')sources.push(source(k,context));if(['NOTE','SNOTE'].includes(k.tag))notes.push({text:note(k),context});if(k.tag==='OBJE')mediaItems.push(media(k,context))}}return {events,sources,notes,mediaItems}}

 // Choose one coherent origin family; an explicit birth pedigree takes priority.
 for(const [id,p] of Object.entries(people)){
  const r=recMap.get(id),links=[];
  for(const block of blocks(r?.lines||[])){if(block.tag==='FAMC'){const get=t=>block.children.find(x=>x.level===2&&x.tag===t)?.value||'';const mark=get('_CRIVO_PEDI').toLowerCase(),status=get('_NEXO_STATUS');links.push({id:valRef(block.value),pedigree:mark||get('PEDI').toLowerCase(),hypothesis:!!status||['pesquisa','hipotese'].includes(mark)})}}
  p.parentFamilyStatus=Object.fromEntries(links.map(x=>[x.id,{pedigree:x.pedigree,hypothesis:x.hypothesis}]));
  const ordered=p.parentFamilies.filter(f=>!p.parentFamilyStatus[f.id]?.hypothesis).sort((a,b)=>{const rank=f=>{const k=links.findIndex(x=>x.id===f.id);return k>=0&&links[k].pedigree==='birth'?0:k>=0?1:2};return rank(a)-rank(b)});
  const primary=ordered[0];p.primaryParentFamilyId=primary?.id||null;p.parentRestricted=!!primary?.restricted;
  p.fatherId=primary?.husbandId!==id?primary?.husbandId||null:null;p.motherId=primary?.wifeId!==id?primary?.wifeId||null:null;
 }

 // Documentary hypothesis links remain in the family cards, not the ordinary descent graph.
 for(const p of Object.values(people))p.childrenIds=p.childrenIds.filter(id=>p.unions.some(f=>f.children.includes(id)&&!people[id]?.parentFamilyStatus?.[f.id]?.hypothesis));
 for(const person of Object.values(people)){Object.assign(person,details(recMap.get(person.id)));for(const f of person.unions){const d=details(recMap.get(f.id));for(const key of ['events','sources','notes','mediaItems'])person[key].push(...d[key])}}

 return {individuals:people,meta:{totalIndividuals:Object.keys(people).length,totalFamilies:families.length}};
}
function decodeAtlasGedcom(buffer){
 const bytes=new Uint8Array(buffer);let encoding='utf-8';
 if(bytes[0]===0xff&&bytes[1]===0xfe)encoding='utf-16le';else if(bytes[0]===0xfe&&bytes[1]===0xff)encoding='utf-16be';
 else if(bytes[1]===0&&bytes[3]===0)encoding='utf-16le';else if(bytes[0]===0&&bytes[2]===0)encoding='utf-16be';
 try{return new TextDecoder(encoding,{fatal:true}).decode(bytes)}catch{throw Error('Codificação não suportada. Exporte seu GEDCOM como UTF-8 ou UTF-16 e tente novamente.');}
}
