/* Este documento é carregado somente após consentimento, em iframe de origem opaca.
   Não consegue ler o DOM, a URL, o título, o armazenamento ou os formulários do portal. */
(()=>{
  'use strict';
  if(parent===window)return;
  const ID='G-2D39DR9BCR',origin=new URL(location.href).origin,canonical='https://endogamiabarbalhense.com.br';
  const categories=Object.freeze({
    inicio:['/','Início'], 'meu-ramo':['/meu-ramo/','Meu ramo'], familias:['/familias/','Famílias'],
    ramos:['/ramos/','Ramos familiares'], descendencia:['/descendencia/','Descendência'], parentesco:['/parentesco/','Parentesco'],
    colabore:['/colabore/','Colabore'], retratos:['/retratos/','Retratos'], historias:['/historias/','Histórias'],
    barbalha:['/barbalha/','História local'], pesquisa:['/pesquisa/','Pesquisa'], arvore:['/arvore.html','Árvore'],
    'ficha-arvore':['/medicao/ficha-arvore/','Ficha no Atlas'], galeria:['/galeria.html','Galeria'], foto:['/medicao/foto/','Fotografia'],
    pessoas:['/pessoas/','Catálogo de pessoas'], ficha:['/medicao/ficha-historica/','Ficha histórica'],
    familia:['/medicao/familia/','Página de família'], livro:['/livro-2/','Livro'], metodologia:['/metodologia.html','Metodologia'],
    'ramo-do-autor':['/ramo-do-autor/','Ramo do Autor'], dossies:['/dossies/','Dossiês e Sites Familiares'],
    artigos:['/blog/','Artigos'], erro:['/medicao/404/','Página não encontrada']
  });
  const tell=type=>parent.postMessage({type},origin);
  let initialized=false;
  function view(d){
    const entry=Object.hasOwn(categories,d.category)?categories[d.category]:null;
    if(!entry||typeof d.client!=='string'||!/^\d+\.\d+$/.test(d.client)||!Number.isSafeInteger(d.sid))return;
    const safe={page_location:canonical+entry[0],page_title:entry[1],page_referrer:'',ignore_referrer:true};
    if(!initialized){
      initialized=true;
      window.dataLayer=[];window.gtag=function(){window.dataLayer.push(arguments)};
      gtag('consent','default',{analytics_storage:'denied',ad_storage:'denied',ad_user_data:'denied',ad_personalization:'denied'});
      gtag('consent','update',{analytics_storage:'granted',ad_storage:'denied',ad_user_data:'denied',ad_personalization:'denied'});
      gtag('set',{...safe,allow_google_signals:false,allow_ad_personalization_signals:false});
      gtag('js',new Date());
      gtag('config',ID,{...safe,send_page_view:false,allow_google_signals:false,allow_ad_personalization_signals:false,client_id:d.client,cookie_domain:'none'});
      const tag=document.createElement('script');tag.async=true;tag.src='https://www.googletagmanager.com/gtag/js?id='+ID;tag.referrerPolicy='no-referrer';tag.onload=()=>tell('eb-ga-loaded');tag.onerror=()=>tell('eb-ga-error');document.head.append(tag);
    }
    gtag('set',safe);
    gtag('event','page_view',{...safe,send_to:ID,session_id:d.sid,event_callback:()=>tell('eb-ga-processed'),event_timeout:4000});
  }
  window.addEventListener('message',e=>{if(e.source!==parent||e.origin!==origin||e.data?.type!=='eb-ga-view')return;view(e.data)});
  tell('eb-ga-ready');
})();
