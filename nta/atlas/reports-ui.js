'use strict';
/* Acesso somente após o servidor local validar a sessão do Publicador. */
const AtlasReports=(()=>{
 let enabled=false;
 const W=()=>AtlasWorkspace,el=(...args)=>W().el(...args);
 function activate(){enabled=location.origin==='http://127.0.0.1:8769'}
 function open(id){
  if(!enabled)return;
  const item=W().getActive();if(!item||item.demo||!item.bytes){feedback('Abra o GEDCOM mestre privado antes de gerar um PDF.',true);return}
  if(!people[id])return;
  W().dialog('Relatórios e PDFs',(box,error,d)=>{
   box.append(el('h3',people[id].name),el('p','Escolha o material para enviar à família ou revisar sua pesquisa. Nenhuma alteração será publicada.','edit-muted'));
   const form=el('form'),typeLabel=el('label','Tipo de relatório','edit-field'),type=el('select');typeLabel.append(type);type.setAttribute('aria-label','Tipo de relatório');
   for(const [value,label] of Object.entries(AtlasReportsModel.labels))type.add(new Option(label+(value==='gift'?' · presente para a família':''),value));
   const depthLabel=el('label','Gerações (incluindo a pessoa selecionada)','edit-field'),depth=el('select');depthLabel.append(depth);for(let i=2;i<=10;i++)depth.add(new Option(String(i),String(i)));depth.value='5';
   const include=el('input');include.type='checkbox';const privacy=el('label',' Incluir pessoas vivas ou sem óbito registrado (somente para uso privado).','admin-check');privacy.prepend(include);
   const review=el('input');review.type='checkbox';const reviewLabel=el('label',' Acrescentar pendências da pessoa ao álbum.','admin-check');reviewLabel.prepend(review);
   const formFields=el('input');formFields.type='checkbox';formFields.checked=true;const fieldsLabel=el('label',' Incluir duas páginas preenchíveis para receber correções e novos parentes.','admin-check');fieldsLabel.prepend(formFields);
   const result=el('div',undefined,'admin-actions');
   let url=null;const release=()=>{if(url){URL.revokeObjectURL(url);url=null}};d.addEventListener('close',()=>{if(url){const old=url;setTimeout(()=>URL.revokeObjectURL(old),60000);url=null}});
   const note=el('p','O PDF comum contém apenas pessoas com óbito/sepultamento registrado. Não envia dados ao site.','edit-muted');
   const go=el('button','Gerar PDF A4','tool-btn edit-primary');go.type='submit';
   const sync=()=>{depthLabel.hidden=!['gift','ancestors','descendants'].includes(type.value);reviewLabel.hidden=type.value!=='gift';note.textContent=include.checked?'A prévia conterá informações privadas. Confira os dados e obtenha autorização antes de compartilhar.':'O relatório exclui vivos, pessoas sem registro de óbito e registros protegidos. Nada será publicado.'};const invalidate=()=>{release();result.replaceChildren();error.textContent='';sync()};type.onchange=invalidate;include.onchange=invalidate;depth.onchange=invalidate;review.onchange=invalidate;formFields.onchange=invalidate;sync();
   form.append(typeLabel,depthLabel,privacy,reviewLabel,fieldsLabel,note,go);box.append(form,result,error);
   form.onsubmit=e=>{
    e.preventDefault();error.textContent='';result.replaceChildren();release();
    if(W().getActive()!==item||W().isBusy()){error.textContent='O acervo mudou ou está ocupado. Reabra o relatório.';return}
    try{
     const text=decodeAtlasGedcom(item.bytes),options={type:type.value,depth:Number(depth.value),include:include.checked,review:review.checked,form:formFields.checked};
     const audit=options.type==='audit'||options.type==='gift'&&options.review?AtlasAudit.inspect(text,people):null;
     const model=AtlasReportsModel.make(Crivo,text,id,options,audit);
     try{
      const pdf=AtlasReportsPDF.create(model,AtlasReportBrand);
      url=URL.createObjectURL(new Blob([pdf],{type:'application/pdf'}));
      const slug=people[id].name.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-zA-Z0-9]+/g,'_').replace(/^_|_$/g,'').slice(0,100)||'Relatorio';
      const download=el('a','Baixar PDF','tool-btn edit-primary');download.href=url;download.download='Endogamia_'+slug+'.pdf';
      const view=el('a','Visualizar PDF','tool-btn');view.href=url;view.target='_blank';view.rel='noopener';
      const label=el('p','PDF pronto. Confira o arquivo antes de compartilhar.','edit-muted');result.append(label,download,view);
     }catch(pdfError){
      error.textContent=pdfError.message;
      const fallback=el('button','Abrir prévia HTML (impressão alternativa)','tool-btn');fallback.type='button';fallback.onclick=()=>{
       const html=AtlasReportsModel.render(model),preview=window.open('','_blank');if(!preview){error.textContent='O navegador bloqueou a prévia.';return}
       preview.opener=null;preview.document.open();preview.document.write(html);preview.document.close();const print=preview.document.getElementById('print');if(print)print.onclick=()=>preview.print();
      };result.append(fallback,el('p','A impressão alternativa não contém campos digitais preenchíveis.','edit-muted'));
     }
    }catch(err){error.textContent=err.message}
   };
  });
 }
 function openIntake(){
  if(!enabled)return;
  W().dialog('Buscar conexão familiar',(box,error,d)=>{
   box.append(el('p','Gere uma ficha genérica preenchível, sem cadastrar o destinatário. Se desejar, personalize com o nome da pessoa.','edit-muted'));
   const form=el('form'),label=el('label','Nome da pessoa (opcional)','edit-field'),name=el('input');
   name.type='text';name.maxLength=120;name.placeholder='Nome completo ou deixe em branco para uma ficha genérica';label.append(name);
   const go=el('button','Gerar PDF A4','tool-btn edit-primary');go.type='submit';
   const result=el('div',undefined,'admin-actions');let url=null;
   const release=()=>{if(url){URL.revokeObjectURL(url);url=null}};
   name.oninput=()=>{release();result.replaceChildren();error.textContent=''};
   d.addEventListener('close',()=>{if(url){const old=url;setTimeout(()=>URL.revokeObjectURL(old),60000);url=null}});
   form.append(label,go);box.append(form,result,error);
   form.onsubmit=e=>{
    e.preventDefault();release();result.replaceChildren();error.textContent='';
    try{
     const pdf=AtlasReportsPDF.createIntake(name.value,AtlasReportBrand);
     url=URL.createObjectURL(new Blob([pdf],{type:'application/pdf'}));
     const slug=name.value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-zA-Z0-9]+/g,'_').replace(/^_|_$/g,'').slice(0,100)||'Familia';
     const download=el('a','Baixar PDF','tool-btn edit-primary');download.href=url;download.download=name.value.trim()?'Em_busca_das_raizes_de_'+slug+'.pdf':'Em_busca_das_suas_raizes.pdf';
     const view=el('a','Visualizar PDF','tool-btn');view.href=url;view.target='_blank';view.rel='noopener';
     result.append(el('p','PDF pronto para enviar. Nenhuma pessoa foi cadastrada e nada foi publicado.','edit-muted'),download,view);
    }catch(err){error.textContent=err.message}
   };
  });
 }
 function decorate(id){
  if(!enabled)return;const area=P.querySelector('.person-header .edit-actions');if(!area||area.querySelector('[data-atlas-report]'))return;
  const b=el('button','Relatórios / PDF','tool-btn');b.type='button';b.dataset.atlasReport='1';b.onclick=()=>open(id);area.append(b);
 }
 return {activate,open,openIntake,decorate};
})();
