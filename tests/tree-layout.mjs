import assert from 'node:assert/strict';
import fs from 'node:fs';
import {CARD_W, CARD_H, gruposFamilia,layoutFamilia} from '../familiasousa/assets/layout-familia.js';
import {catalogo} from '../familiasousa/assets/catalogo.js';
const raw=JSON.parse(fs.readFileSync(new URL('../familiasousa/familia.json',import.meta.url)));
const db=await catalogo(raw);
const ind=db.pessoas;
const groups=gruposFamilia(ind['0'],ind);
assert.deepEqual(groups.map(g=>[g.partner,g.kids.length]),[['1',5],['I0149',1],['I0037',6]]);
function validate(root,depth,ancDepth=depth){
 const {nodes,edges,info}=layoutFamilia(ind,root,depth,ancDepth);
 const byKey=new Map(nodes.map(n=>[n.key,n]));
 assert.equal(byKey.size,nodes.length,'unique occurrence keys');
 assert.equal(nodes.find(n=>n.role==='ego').x,0,'root anchored');
 const levels=new Map();
 for(const n of nodes){
  assert(Number.isFinite(n.x)&&Number.isFinite(n.y));
  if(!levels.has(n.y)) levels.set(n.y,[]);
  levels.get(n.y).push(n);
 }
 for(const level of levels.values()){
  level.sort((a,b)=>a.x-b.x);
  for(let i=1;i<level.length;i++) assert(level[i].x-level[i-1].x>=CARD_W-0.01,'no overlapping cards');
 }
 for(const e of edges){
  const a=byKey.get(e.from), b=byKey.get(e.to);
  assert(a);
  if(e.to)assert(b);
  for(const key of e.children){
   const c=byKey.get(key); assert(c);
   if(!e.uncertain){
    assert([c.fatherId,c.motherId].includes(a.id) || [c.fatherId,c.motherId].includes(b?.id),'documented parent');
    if(b)assert([c.fatherId,c.motherId].includes(a.id)&&[c.fatherId,c.motherId].includes(b.id),'both documented parents');
   }
   assert(c.y-a.y>CARD_H,'generation separation');
  }
 }
 return {nodes:nodes.length,edges:edges.length,capped:info.capped};
}
let tested=0;
for(const id of Object.keys(ind)){validate(id,1);tested++;}
for(const depth of [2,3,4,5,6])console.log('Reinaldo',depth,validate('0',depth));
// Expansões independentes: o lado oposto não ganha gerações extras.
const side = (graph, dir) => graph.nodes.filter(n => dir*n.y>0).map(n=>[n.id,n.y]).sort();
const baseline=layoutFamilia(ind,'0',1,1);
const ancestorBaseline=layoutFamilia(ind,'I0001',1,1);
const ascend=layoutFamilia(ind,'I0001',1,6);
const descend=layoutFamilia(ind,'0',6,1);
assert.deepEqual(side(ascend,1),side(ancestorBaseline,1));
assert.deepEqual(side(descend,-1),side(baseline,-1));
assert(side(ascend,-1).length>side(ancestorBaseline,-1).length);
assert(side(descend,1).length>side(baseline,1).length);
for (const id of ['0','I0001']) for (const [down,up] of [[1,10],[10,1],[10,10],[3,5],[5,3]]) {
 const result=validate(id,down,up);console.log('Independente',id,down,up,result);
 const graph=layoutFamilia(ind,id,down,up);
 assert.equal(graph.info.shownDescDepth,down);
 assert.equal(graph.info.shownAncDepth,up);
 assert(new Set(graph.nodes.filter(n=>n.y<0).map(n=>n.y)).size<=up);
 assert(new Set(graph.nodes.filter(n=>n.y>0).map(n=>n.y)).size<=down);
}
const sample={a:{id:'a',spouseIds:['b','d'],childrenIds:['c','e','f','g']},b:{id:'b'},d:{id:'d'},c:{id:'c',fatherId:'a',motherId:'b'},e:{id:'e',fatherId:'a',motherId:'d'},f:{id:'f',fatherId:'a'},g:{id:'g',fatherId:'b'}};
assert.deepEqual(gruposFamilia(sample.a,sample).map(g=>[g.partner,g.kids]),[['b',['c']],['d',['e']],[null,['f']],[null,['g']]]);
assert(gruposFamilia(sample.a,sample).at(-1).uncertain);
console.log('PASS:',tested,'raízes; profundidades 1–6 em Reinaldo; casos de filiação incompleta, não confirmada e múltiplos casais.');
