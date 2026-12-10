export function caminhosAscendentes(pessoas,inicio,alvo='0',{maxDepth=16,maxPaths=30,maxSteps=50000}={}){
 const stack=[[String(inicio)]],paths=[];let steps=0,limited=false;
 while(stack.length){if(++steps>maxSteps||paths.length>=maxPaths){limited=true;break}
 const path=stack.pop(),id=path.at(-1);if(!pessoas[id])continue;if(id===String(alvo)){paths.push(path);continue}
 const parents=[...new Set([pessoas[id].fatherId,pessoas[id].motherId])].filter(x=>x!=null&&pessoas[x]&&!path.includes(x));
 if(path.length>maxDepth){if(parents.length)limited=true;continue}for(const parent of parents)stack.push([...path,parent]);}
 paths.sort((a,b)=>a.length-b.length);return {paths,limited};
}
export function pedigree(pessoas,root,depth=5){
 const rows=[];const walk=(id,g,index,branch)=>{
 const p=id!=null?pessoas[id]:null,cycle=p&&branch.has(id);rows.push({g,index,id:p&&!cycle?id:null,cycle:!!cycle});
 if(g>=depth)return;const next=new Set(branch);if(p)next.add(id);
 walk(p&&!cycle?p.fatherId:null,g+1,index*2,next);walk(p&&!cycle?p.motherId:null,g+1,index*2+1,next);
 };walk(String(root),0,0,new Set());return rows;
}