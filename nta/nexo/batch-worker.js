'use strict';
importScripts('batch.js?v=3');
onmessage=async ({data})=>{
 try{
  const docs=[];
  for(const file of data.files){postMessage({type:'progress',message:'Lendo '+file.name});docs.push(NexoBatch.parse(await file.text(),file.name));}
  const result=NexoBatch.consolidate(docs,message=>postMessage({type:'progress',message}));
  const r=result.report;
  const pairs=new Map();
  for(const m of r.matches)for(let i=0;i<m.records.length;i++)for(let j=i+1;j<m.records.length;j++){
   const a=m.records[i].file,b=m.records[j].file,k=JSON.stringify([a,b]);if(!pairs.has(k))pairs.set(k,{a,b,count:0,examples:[]});const p=pairs.get(k);p.count++;if(p.examples.length<3)p.examples.push({name:m.records[i].name.replace(/\//g,' ').trim(),fs:m.fs});
  }
  const summary={master:r.master,inputs:r.inputs,output:r.output,counts:r.counts,pairs:[...pairs.values()],divergences:r.divergences.length,multiple:r.warnings.length,unmergedIdentities:r.unmergedIdentities.length,unmergedFamilies:r.unmergedFamilies.length,errors:r.errors.slice(0,30),errorCount:r.errors.length,quality:r.quality.counts,qualityPolicy:r.quality.policy};
  // Blobs are cloned by reference; do not copy the full report as UI objects.
  const ged=new Blob([result.text],{type:'application/octet-stream'}),report=new Blob([JSON.stringify(r)],{type:'application/json'});
  postMessage({type:'done',summary,ged,report});
 }catch(error){postMessage({type:'error',message:error.message||String(error)});}
};
