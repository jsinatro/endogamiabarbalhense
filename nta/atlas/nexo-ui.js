'use strict';
const AtlasNexoUI=(()=>{
 const W=AtlasWorkspace,B=NTANexoTransfer,{el,dialog}=W;
 const btn=(label,fn,primary=false)=>{const b=el('button',label,'tool-btn'+(primary?' edit-primary':''));b.type='button';b.onclick=fn;return b};
 const p=s=>el('p',s,'edit-muted');
 function open(){dialog('Expandir árvore com o Nexo',(box,error,d)=>{
  box.append(p('O Atlas envia uma cópia local da árvore ativa. O Nexo incorpora o novo ramo em uma simulação; você decide se o resultado deve atualizar a árvore mestre. A cópia de troca expira após 24 horas e pode ser encerrada a qualquer momento.'));
  const area=el('div');box.append(area,error);
  async function draw(){area.replaceChildren();error.textContent='';try{
   const item=W.getActive(),x=await B.read();if(!d.open)return;
   if(!x){
    area.append(el('h3','1 · Enviar a árvore mestre'),p(item?item.name+' · revisão '+item.revision:'Salve ou importe uma árvore no Atlas primeiro.'));
    const send=btn('Preparar árvore para o Nexo',async()=>{send.disabled=true;try{
     if(W.getActive()!==item||W.isBusy())throw Error('A árvore mudou. Reabra a janela.');
     const outgoing=await B.prepare(item,selected);if(W.getActive()!==item||W.isBusy())throw Error('A árvore mudou. Reabra a janela.');await B.send(outgoing);await draw();
    }catch(e){error.textContent=e.message;send.disabled=false}},true);send.disabled=!item;area.append(send);return;
   }
   area.append(el('h3',x.status==='ready'?'3 · Resultado recebido':'2 · Aguardando o Nexo'),p(x.name+' · revisão '+x.revision+' · '+(x.status==='ready'?'resultado pronto':'cópia de trabalho preparada')));
   const link=el('a','Abrir Nexo');link.href='../nexo/?v=2';link.target='_blank';link.rel='noopener noreferrer';area.append(link,btn('Atualizar situação',draw));
   if(x.status==='ready'){
    let result;try{result=await B.verify(Crivo,x,item)}catch(e){area.append(p(e.message));result=null;}
    if(result){
     area.append(el('h3','Antes e depois'),p('Pessoas: '+result.before.people+' → '+result.after.people+' · Famílias: '+result.before.families+' → '+result.after.families),p('Registros novos: '+(result.after.records-result.before.records)+' · Registros mestres alterados: '+result.altered+'. IDs, estrutura e dados privados protegidos verificados.'));
     const list=el('details');list.append(el('summary','Ver amostra de registros novos e alterados (até 30 de cada)'));for(const z of result.added)list.append(p('Novo · '+z.tag+' · '+z.name+' · '+z.id));for(const z of result.changed)list.append(p('Alterado · '+z.tag+' · '+z.name+' · '+z.id));area.append(list);
     const backup=btn('Baixar GEDCOM atual (backup)',()=>W.download(item.bytes,item.name));area.append(backup);
     const apply=btn('Confirmar incorporação à árvore mestre',async()=>{apply.disabled=true;try{
      if(!check.checked||W.getActive()!==item||W.isBusy())throw Error('Confirme a revisão e a árvore ativa.');
      const live=await B.read();if(live?.token!==x.token||live.resultHash!==x.resultHash)throw Error('O resultado mudou. Atualize a situação.');
      await W.incorporateNexo(live);try{await B.clear(x.token)}catch(e){error.textContent='Árvore atualizada. A cópia de troca poderá ser descartada na próxima abertura.';return}
      d.close();dialog('Incorporação concluída',body=>body.append(p('O novo ramo integra a mesma coleção. O original, as mídias locais e a revisão anterior foram preservados.')));
     }catch(e){error.textContent=e.message;apply.disabled=false}},true);apply.disabled=true;
     const label=el('label'),check=el('input');check.type='checkbox';check.onchange=()=>apply.disabled=!check.checked;label.append(check,document.createTextNode(' Revisei o resultado no Nexo e quero atualizar esta árvore.'));area.append(label,apply);
    }
   }
   area.append(btn('Encerrar transferência sem alterar a árvore',async()=>{if(!confirm('Descartar apenas a cópia de troca local? O GEDCOM mestre e o trabalho aberto no Nexo não serão apagados.'))return;try{await B.clear(x.token);await draw()}catch(e){error.textContent=e.message}}));
  }catch(e){error.textContent=e.message}}
  // The dialog is attached before its asynchronous read finishes.
  draw();
 })}
 return {open};
})();
