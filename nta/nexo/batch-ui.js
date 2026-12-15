'use strict';
(()=>{
const $=id=>document.getElementById(id), el=(t,v,c)=>{const x=document.createElement(t);if(v!==undefined)x.textContent=v;if(c)x.className=c;return x;};
let worker=null,result=null;
const num=n=>Number(n||0).toLocaleString('pt-BR');
function status(s,bad=false){$('status').textContent=s;$('status').className=bad?'notice bad':'small muted';}
function reset(){if(worker){worker.terminate();worker=null;}$('review').hidden=true;$('finish').hidden=true;$('confirm').checked=false;$('export').disabled=true;result=null;$('cancel').hidden=true;$('analyse').disabled=!$('master').files.length||!$('branches').files.length;}
function refresh(){reset();$('files').replaceChildren();const m=$('master').files[0],b=[...$('branches').files];if(m)$('files').append(el('li','Mestre: '+m.name));for(const x of b)$('files').append(el('li','Complemento: '+x.name));status('');}
$('master').onchange=$('branches').onchange=refresh;
$('cancel').onclick=()=>{reset();status('Processamento cancelado. Os originais permanecem intactos.');};
function metric(label,value){const x=el('div',undefined,'metric');x.append(el('strong',num(value)),el('span',label,'small muted'));return x;}
function show(s){
 $('review').hidden=false;$('metrics').replaceChildren(metric('Pessoas antes (mestre)',s.inputs[0].counts.INDI),metric('Pessoas consolidadas',s.output.INDI),metric('Duplicidades evitadas',s.counts.peopleMerged),metric('Famílias consolidadas',s.output.FAM),metric('Famílias unificadas',s.counts.familiesMerged),metric('Erros estruturais',s.errorCount));
 const bridges=$('bridges');bridges.replaceChildren(el('h3','Pontes entre arquivos'));
 for(const p of s.pairs){const line=el('div',undefined,'batch-bridge');line.append(el('strong',p.a+' ↔ '+p.b),el('p',num(p.count)+' identidade(s) coincidente(s) por ID FamilySearch','small muted'),el('p',p.examples.map(x=>x.name+' — '+x.fs).join(' · '),'small'));bridges.append(line);}
 const reach=new Set([s.master]);let changed=true;while(changed){changed=false;for(const p of s.pairs)if(reach.has(p.a)!==reach.has(p.b)){reach.add(p.a);reach.add(p.b);changed=true;}}
 const unattached=s.inputs.filter(x=>!reach.has(x.name));if(unattached.length)bridges.append(el('p','Ramos sem conexão comprovada com o mestre: '+unattached.map(x=>x.name).join(', ')+'. Serão mantidos no arquivo integral de pesquisa, não aprovados para a árvore oficial.','notice warn'));
 const quality=$('quality');quality.replaceChildren(el('h3','Qualidade dos vínculos'));
 const counts=s.quality||{};const grid=el('div',undefined,'metrics');for(const [label,n] of Object.entries(counts))grid.append(metric(label,n));quality.append(grid,el('p',s.qualityPolicy||'', 'notice warn'));
 const issue=$('issues');issue.replaceChildren(el('h3','Pendências preservadas'));
 const list=el('ul');for(const [n,label] of [[s.counts.ambiguousSources,'IDs de fonte ambíguos — candidatos preservados, sem atribuição automática'],[s.counts.cycleLinksSuspended,'vínculos cíclicos suspensos para auditoria'],[s.divergences,'campos/eventos alternativos preservados'],[s.multiple,'pessoas com mais de uma origem familiar'],[s.unmergedIdentities,'identidades conflitantes mantidas separadas'],[s.unmergedFamilies,'famílias conflitantes mantidas separadas']])if(n)list.append(el('li',num(n)+' '+label));
 if(list.children.length)issue.append(list);else issue.append(el('p','Nenhuma pendência detectada.','notice good'));
 if(s.errorCount){issue.append(el('p','A exportação GEDCOM está bloqueada por '+num(s.errorCount)+' erro(s). O relatório permanece disponível.','notice bad'));for(const e of s.errors)issue.append(el('p',e,'small'));}
 $('finish').hidden=false;$('confirm').disabled=!!s.errorCount;
}
$('analyse').onclick=()=>{
 reset();if(!$('master').files.length||!$('branches').files.length)return;
 const files=[$('master').files[0],...$('branches').files],names=new Set(files.map(x=>x.name));if(names.size!==files.length){status('Renomeie cópias com nomes iguais para identificar corretamente cada origem.',true);return;}
 $('analyse').disabled=true;$('cancel').hidden=false;status('Preparando análise local…');worker=new Worker('batch-worker.js?v=2');
 worker.onerror=e=>{reset();status('Falha no processamento local. '+(e.message||'Tente arquivos menores.'),true);};
 worker.onmessage=({data})=>{if(data.type==='progress')status(data.message);if(data.type==='error'){reset();status(data.message,true);}if(data.type==='done'){worker.terminate();worker=null;result=data;$('cancel').hidden=true;$('analyse').disabled=false;show(data.summary);status('Análise concluída. Revise as conexões e pendências.');}};
 worker.postMessage({files});
};
$('confirm').onchange=()=>{$('export').disabled=!result||!$('confirm').checked||!!result.summary.errorCount;};
function download(name,blob){const a=el('a');a.href=URL.createObjectURL(blob);a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),5000);}
$('export').onclick=()=>{if(result&&$('confirm').checked&&!result.summary.errorCount)download('Nexo_base_integral_de_pesquisa.ged',result.ged);};
$('report').onclick=()=>{if(result)download('Nexo_relatorio_privado.json',result.report);};
$('theme').onclick=()=>{const dark=document.documentElement.dataset.theme==='dark';document.documentElement.dataset.theme=dark?'light':'dark';try{localStorage.setItem('nta-theme',dark?'light':'dark');}catch{}};
refresh();
})();
