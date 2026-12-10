import assert from 'node:assert/strict';
import {sector,fitLabel,fitsSector,lineage} from '../js/leque-geometria.js';
import {pedigree} from '../js/linhagem.js';
const names=['Maria Avelina de Sousa','Capitão Reinaldo Alves de Sousa','João','Francisco Antônio Vieira Cavalcante'];
const measure=(s,z)=>s.length*z*.62;
let count=0;
for(let g=1;g<=7;g++)for(let i=0;i<2**g;i++)for(const n of names){
 const s=sector(g,i),f=fitLabel(s,n,'1840 – 1910',measure);
 assert(f,'nome ou abreviação deve caber');assert(fitsSector(s,f.center,f.rot,f.w,f.h),'texto dentro do setor');count++;
}
assert.deepEqual(lineage(13),[1,3,6,13]);
const db={r:{fatherId:'p',motherId:'m'},p:{fatherId:'a'},m:{motherId:'a'},a:{}};
const rows=pedigree(db,'r',2).map(r=>({...r,sosa:2**r.g+r.index}));
assert.deepEqual(rows.filter(r=>r.id==='a').map(r=>r.sosa),[4,7]);
console.log('OK:',count,'casos geométricos, posições Sosa e ancestral repetido.');
