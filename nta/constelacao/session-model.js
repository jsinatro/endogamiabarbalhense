(function(root){
"use strict";
const kinds=["Pessoa","Tema","Recurso","Lugar","Limite","Outro elemento"],colors=["blue","rose","teal","purple","gray","ochre"],linkTypes={support:"Vínculo / Apoio",entanglement:"Emaranhamento / Identificação",rupture:"Ruptura / Exclusão",legacy:"Ligação anterior (sem tipo)"};
const copy=v=>JSON.parse(JSON.stringify(v)),txt=(v,max=5000)=>String(v??"").slice(0,max),num=(v,min,max,fallback)=>Number.isFinite(Number(v))?Math.max(min,Math.min(max,Number(v))):fallback;
const angle=v=>((Math.round(num(v,-1e9,1e9,0))%360)+360)%360;
const angleAt=(cx,cy,x,y)=>angle(Math.atan2(x-cx,cy-y)*180/Math.PI);
const pairKey=(a,b)=>JSON.stringify([a,b].sort());
function cleanBoard(value){
 if(!Array.isArray(value?.tokens)||value.tokens.length>250||!Array.isArray(value.links)||value.links.length>31250)throw Error("Arranjo inválido ou excede o limite de representantes.");
 const seen=new Set(),tokens=value.tokens.map(t=>{
  if(!t||typeof t!=="object")throw Error("Representante inválido.");
  const id=txt(t.id,80);if(!id||seen.has(id))throw Error("ID repetido ou inválido.");seen.add(id);
  return {id,name:txt(t.name,100).trim()||"Representante",kind:kinds.includes(t.kind)?t.kind:"Pessoa",color:colors.includes(t.color)?t.color:"gray",x:num(t.x,-1e5,1e5,0),y:num(t.y,-1e5,1e5,0),angle:angle(t.angle),size:num(t.size,20,55,27),note:txt(t.note),source:txt(t.source,100),sex:["M","F","U","X"].includes(t.sex)?t.sex:"U",deathRecorded:t.deathRecorded===true,lying:t.lying===true};
 });
 const pairs=new Set(),links=[];
 for(const l of value.links){if(!l||!seen.has(l.a)||!seen.has(l.b)||l.a===l.b)continue;const key=pairKey(l.a,l.b);if(pairs.has(key))continue;pairs.add(key);links.push({a:l.a,b:l.b,type:Object.hasOwn(linkTypes,l.type)?l.type:"legacy"});}
 return {tokens,links};
}
function cleanSession(data){
 if(data?.format!=="nta-constelador"||![1,2].includes(data.version)||!Array.isArray(data.snapshots)||data.snapshots.length>50)throw Error("Formato de sessão não reconhecido.");
 return {format:"nta-constelador",version:2,title:txt(data.title,200),notes:txt(data.notes,50000),...cleanBoard(data),snapshots:data.snapshots.map(s=>({name:txt(s?.name,80)||"Etapa",...cleanBoard(s)}))};
}
function empty(){return {format:"nta-constelador",version:2,title:"",notes:"",tokens:[],links:[],snapshots:[]}}
function hasContent(s){return !!(s.title||s.notes||s.tokens.length||s.snapshots.length)}
function bounds(tokens){if(!tokens.length)return {x:-160,y:-120,w:320,h:240};const x=Math.min(...tokens.map(t=>t.x-t.size-102)),y=Math.min(...tokens.map(t=>t.y-t.size-56));return {x,y,w:Math.max(...tokens.map(t=>t.x+t.size+102))-x,h:Math.max(...tokens.map(t=>t.y+t.size+64))-y}}
function history(limit=40,byteLimit=6e6){
 const undo=[],redo=[];let bytes=0;
 function push(stack,value){const s=JSON.stringify(value);stack.push(s);bytes+=s.length;while(stack.length>limit||bytes>byteLimit&&stack.length>1)bytes-=stack.shift().length}
 function pop(stack){if(!stack.length)return null;const s=stack.pop();bytes-=s.length;return JSON.parse(s)}
 return {record(before,after){if(JSON.stringify(before)===JSON.stringify(after))return false;while(redo.length)bytes-=redo.pop().length;push(undo,before);return true},undo(current){if(!undo.length)return null;const next=pop(undo);push(redo,current);return next},redo(current){if(!redo.length)return null;const next=pop(redo);push(undo,current);return next},clear(){undo.length=redo.length=0;bytes=0},canUndo:()=>undo.length>0,canRedo:()=>redo.length>0};
}
const api={kinds,colors,linkTypes,copy,txt,num,angle,angleAt,pairKey,cleanBoard,cleanSession,empty,hasContent,bounds,history};if(typeof module!=="undefined")module.exports=api;else root.ConstSession=api;
})(globalThis);
