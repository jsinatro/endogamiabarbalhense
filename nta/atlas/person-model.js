'use strict';
/* Presentation adapters: never reinterpret an existing date or name on an
   untouched field. The GEDCOM editor remains the authority for mutations. */
const AtlasPersonInput=(()=>{
 const months=['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'];
 const pt=['jan','fev','mar','abr','mai','jun','jul','ago','set','out','nov','dez'];
 const full=['janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'];
 const normalized=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
 const rawName=s=>String(s??'');
 function splitName(raw){
  const m=/^([^/]*)\/([^/]*)\/(.*)$/.exec(rawName(raw));
  return m?{given:m[1].trim(),surname:m[2].trim(),suffix:m[3].trim(),structured:true}:{given:rawName(raw),surname:'',suffix:'',structured:false};
 }
 function name(given,surname,suffix,original=''){
  const old=splitName(original),g=String(given??'').trim(),s=String(surname??'').trim(),x=String(suffix??'').trim();
  if(String(given??'')===old.given&&String(surname??'')===old.surname&&String(suffix??'')===old.suffix)return original;
  if(g===old.given&&s===old.surname&&x===old.suffix)return original;
  if(!g)throw Error('Informe o nome da pessoa.');
  if([g,s,x].some(v=>v.includes('/')))throw Error('Use os campos de nome e sobrenome sem barras.');
  return s||x||old.structured?g+' /'+s+'/'+(x?' '+x:''):g;
 }
 function basicDisplay(s){
  const m=/^(?:(\d{1,2}) )?([A-Z]{3}) (\d{1,4})$/.exec(s);
  if(!m||!months.includes(m[2]))return s;
  const month=months.indexOf(m[2])+1;
  return m[1]?String(m[1]).padStart(2,'0')+'/'+String(month).padStart(2,'0')+'/'+m[3]:pt[month-1]+' '+m[3];
 }
 function dateDisplay(raw){
  const s=String(raw??'');let m;
  if((m=/^(ABT|BEF|AFT|CAL|EST) (.+)$/.exec(s)))return ({ABT:'cerca de',BEF:'antes de',AFT:'depois de',CAL:'calculada',EST:'estimada'})[m[1]]+' '+basicDisplay(m[2]);
  if((m=/^BET (.+) AND (.+)$/.exec(s)))return 'entre '+basicDisplay(m[1])+' e '+basicDisplay(m[2]);
  if((m=/^FROM (.+) TO (.+)$/.exec(s)))return 'de '+basicDisplay(m[1])+' a '+basicDisplay(m[2]);
  return basicDisplay(s);
 }
 function checked(day,month,year){
  if(!Number.isInteger(year)||year<1||year>9999||month<1||month>12||day<1||day>[31,year%4===0&&(year%100!==0||year%400===0)?29:28,31,30,31,30,31,31,30,31,30,31][month-1])throw Error('Data inválida. Confira o dia, mês e ano.');
  return day+' '+months[month-1]+' '+year;
 }
 function basicDate(s){
  let m,month;const n=normalized(s).replace(/\s+/g,' ');
  if(/^[0-9]{1,4}$/.test(n)&&Number(n)>0)return String(Number(n));
  if((m=/^(\d{1,2})[/.](\d{1,2})[/.](\d{4})$/.exec(n)))return checked(+m[1],+m[2],+m[3]);
  if((m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(n)))return checked(+m[3],+m[2],+m[1]);
  if((m=/^(\d{1,2})[/.](\d{4})$/.exec(n))){if(+m[1]<1||+m[1]>12||+m[2]<1)throw Error('Mês ou ano inválido.');return months[+m[1]-1]+' '+Number(m[2]);}
  if((m=/^(?:(\d{1,2}) (?:de )?)?([a-z]+) (?:de )?(\d{1,4})$/.exec(n))){
   month=months.findIndex((x,i)=>[normalized(x),pt[i],normalized(full[i])].includes(m[2]))+1;
   if(month&&+m[3]>0)return m[1]?checked(+m[1],month,+m[3]):months[month-1]+' '+Number(m[3]);
  }
  throw Error('Use dia/mês/ano, mês e ano ou somente o ano (ex.: 12/04/1875, abr 1875, 1875).');
 }
 function date(value,original=''){
  const raw=String(value??'');if(raw===String(original??'')||raw===dateDisplay(original))return original;const s=raw.trim();if(s===String(original??'')||s===dateDisplay(original))return original;
  if(!s)return '';
  // Explicit complex GEDCOM dates are passed through as entered, without guessing
  // their calendar, interpretation or text. Existing complex dates remain intact.
  if(/^\([^\n\r]+\)$/.test(s)||/^@#D[A-Z_ ]+@\s+[^\n\r]+$/.test(s)||/^INT\s+[^\n\r]+\s+\([^\n\r]+\)$/.test(s))return s;
  const n=normalized(s).replace(/\s+/g,' ');let m;
  if((m=/^(?:entre|bet) (.+) (?:e|and) (.+)$/.exec(n)))return 'BET '+basicDate(m[1])+' AND '+basicDate(m[2]);
  if((m=/^(?:de|from) (.+) (?:a|to) (.+)$/.exec(n)))return 'FROM '+basicDate(m[1])+' TO '+basicDate(m[2]);
  if((m=/^(from|to) (.+)$/.exec(n)))return m[1].toUpperCase()+' '+basicDate(m[2]);
  const qualifiers=[[/^(?:cerca de|aproximadamente|abt|c\.)\s+(.+)$/,'ABT'],[/^(?:antes de|bef)\s+(.+)$/,'BEF'],[/^(?:depois de|aft)\s+(.+)$/,'AFT'],[/^(?:calculada|cal)\s+(.+)$/,'CAL'],[/^(?:estimada|est)\s+(.+)$/,'EST']];
  for(const [regex,tag] of qualifiers)if((m=regex.exec(n)))return tag+' '+basicDate(m[1]);
  return basicDate(n);
 }
 function personText(p,people={}){
  const years=[p.birthYear||'?',p.deathYear||'?'].join('–'),parents=[p.fatherId,p.motherId].map(id=>people[id]?.name).filter(Boolean);
  return [p.name,years,p.birthPlace||p.deathPlace||p.place,parents.length?'Pais: '+parents.join(' e '):'',p.id].filter(Boolean).join(' · ');
 }
 function matches(p,query,people={}){
  const hay=normalized(personText(p,people)+' '+(p.names||[]).join(' '));
  return normalized(query).split(/\s+/).filter(Boolean).every(q=>hay.includes(q));
 }
 function searchRank(p,query){
  const q=normalized(query);if(!q)return 0;
  const names=[p.name,...(p.names||[])].filter(Boolean).map(normalized);
  const primary=names[0]||'',alternates=names.slice(1);
  if(names.some(n=>n===q))return 0;
  if(primary.startsWith(q))return 1;
  if(alternates.some(n=>n===q||n.startsWith(q)))return 2;
  if(primary.includes(q))return 3;
  if(alternates.some(n=>n.includes(q)))return 4;
  const id=normalized(p.id||'');
  if(id===q)return 5;
  if(id.includes(q))return 6;
  const places=[p.place,p.birthPlace,p.deathPlace].filter(Boolean).map(normalized);
  if(places.some(v=>v===q))return 7;
  if(places.some(v=>v.includes(q)))return 8;
  return Infinity;
 }
 function searchResults(items,query){
  const q=String(query??'').trim();
  if(!q)return [...items];
  return items.map((person,index)=>({person,index,rank:searchRank(person,q)}))
   .filter(x=>Number.isFinite(x.rank))
   .sort((a,b)=>a.rank-b.rank||String(a.person.name||'').localeCompare(String(b.person.name||''),'pt-BR')||a.index-b.index)
   .map(x=>x.person);
 }
 function parentSummary(p,people={},canView=()=>true){
  if(p.parentRestricted)return '';
  const ids=[p.fatherId,p.motherId].filter((id,i,all)=>id&&all.indexOf(id)===i&&people[id]&&canView(id,people[id]));
  const names=ids.map(id=>people[id].name).filter(Boolean);
  if(!names.length)return '';
  const subject=p.sex==='M'?'Filho':p.sex==='F'?'Filha':'Filho(a)';
  return subject+' de '+names.join(' e ');
 }
 return {splitName,name,dateDisplay,date,personText,matches,searchRank,searchResults,parentSummary};
})();
