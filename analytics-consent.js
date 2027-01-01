/* Consentimento opcional e medição por categoria, sem acesso a dados genealógicos. */
(()=>{
  'use strict';
  if(window.__ebAnalyticsInstalled)return;
  window.__ebAnalyticsInstalled=true;
  const KEY='eb-analytics-consent-v1', SESSION='eb-analytics-session-v1', EXPIRES=180*86400000;
  const script=document.currentScript, root=new URL('.',script.src);
  let frame=null,ready=false,timer=null,last='',pending=null,choice=null,session=null,initAt=0;
  const gpc=()=>navigator.globalPrivacyControl===true;
  function saved(){try{const v=JSON.parse(localStorage.getItem(KEY));return v&&Date.now()-v.at<EXPIRES&&['yes','no'].includes(v.value)?v.value:null}catch(_){return null}}
  function store(value){choice=value;try{localStorage.setItem(KEY,JSON.stringify({value,at:Date.now()}))}catch(_){}}
  function getSession(){
    if(session)return session;
    try{const s=JSON.parse(sessionStorage.getItem(SESSION));if(s&&/^\d+\.\d+$/.test(s.client)&&Number.isSafeInteger(s.sid)){session=s;return s}}catch(_){}
    const n=crypto.getRandomValues(new Uint32Array(1))[0],sid=Math.floor(Date.now()/1000);
    session={client:String(n)+'.'+sid,sid};
    try{sessionStorage.setItem(SESSION,JSON.stringify(session))}catch(_){}
    return session;
  }
  const homeViews=new Set(['inicio','meu-ramo','familias','ramos','descendencia','parentesco','colabore','retratos','historias','barbalha','pesquisa']);
  function route(){
    const p=location.pathname.replace(/^\/endogamiabarbalhense(?=\/|$)/,'').replace(/index\.html$/,''),h=location.hash;
    if(document.body.classList.contains('eb-error'))return ['erro','erro'];
    if(p==='/arvore.html'||p==='/arvore/'){
      // A seleção inicial do Atlas pode atualizar a âncora por replaceState.
      if(document.querySelector('#status')?.textContent==='Preparando acervo…'&&Date.now()-initAt<6000)return null;
      return h.startsWith('#pessoa=')?['ficha-arvore','ficha-arvore:'+h]:['arvore','arvore'];
    }
    if(p==='/galeria.html'||p==='/galeria/')return h.startsWith('#foto=')?['foto','foto:'+h]:['galeria','galeria'];
    if(p==='/pessoas/')return ['pessoas','pessoas'];
    if(p.startsWith('/pessoas/'))return ['ficha','ficha'];
    if(p==='/familias/')return ['familias','familias'];
    if(p.startsWith('/familias/'))return ['familia','familia'];
    if(p==='/ramo-do-autor/'||p==='/ramo-do-autor')return ['ramo-do-autor','ramo-do-autor'];
    if(p==='/dossies/'||p==='/dossies')return ['dossies','dossies'];
    if(p==='/livro-2/'||p==='/livro-2'||p.startsWith('/livro/'))return null;
    if(p==='/metodologia.html')return ['metodologia','metodologia'];
    if(p==='/'||p===''){
      const v=document.body.dataset.portalView||'inicio',key=homeViews.has(v)?v:'inicio';
      return [key,key];
    }
    return ['artigos','artigos'];
  }
  function send(category){if(frame&&ready&&choice==='yes'&&!gpc()){const s=getSession();frame.contentWindow.postMessage({type:'eb-ga-view',category,client:s.client,sid:s.sid},'*')}}
  function measure(){if(choice!=='yes'||gpc()||!frame)return;const r=route();if(!r||r[1]===last)return;last=r[1];if(ready)send(r[0]);else pending=r[0]}
  function start(){
    if(frame||choice!=='yes'||gpc())return;
    initAt=Date.now();last='';pending=null;ready=false;
    frame=document.createElement('iframe');frame.hidden=true;frame.title='Medição estatística opcional';frame.setAttribute('sandbox','allow-scripts');frame.referrerPolicy='no-referrer';
    frame.src=new URL('analytics-frame.html?v=2',root).href;
    document.body.append(frame);timer=setInterval(measure,700);measure();
  }
  function stop(){
    clearInterval(timer);timer=null;frame?.remove();frame=null;ready=false;pending=null;last='';session=null;
    try{sessionStorage.removeItem(SESSION)}catch(_){}
  }
  window.addEventListener('message',e=>{
    if(!frame||e.source!==frame.contentWindow||e.origin!=='null'||choice!=='yes')return;
    if(e.data?.type==='eb-ga-ready'){ready=true;if(pending){send(pending);pending=null}else measure()}
    if(e.data?.type==='eb-ga-loaded')document.body.dataset.analyticsTag='loaded';
    if(e.data?.type==='eb-ga-processed')document.body.dataset.analyticsEvent='processed';
    if(e.data?.type==='eb-ga-error')document.body.dataset.analyticsTag='unavailable';
  });
  const panel=document.createElement('section');panel.className='eb-consent';panel.setAttribute('aria-label','Preferências de privacidade');panel.hidden=true;
  panel.innerHTML='<div class="eb-consent-copy"><h2>Privacidade e estatísticas</h2><p>Com sua autorização, usamos o Google Analytics para entender quais áreas do portal são visitadas e melhorar a navegação. Não enviamos nomes, fichas, identificadores, buscas ou relações genealógicas. As estatísticas utilizam um identificador aleatório da sessão, informações técnicas do navegador e o serviço do Google. A decisão é opcional e pode ser alterada a qualquer momento no rodapé.</p><details><summary>Mais informações</summary><p>O Google pode tratar dados técnicos de conexão e transferi-los para outros países. Não usamos recursos de publicidade ou personalização. Sua preferência é guardada neste navegador por até 180 dias; a medição não é carregada se você recusar. <a href="https://policies.google.com/privacy?hl=pt-BR" target="_blank" rel="noopener noreferrer">Privacidade do Google</a>.</p></details><p class="eb-consent-status" aria-live="polite"></p></div><div class="eb-consent-actions"><button type="button" data-eb-choice="no">Recusar</button><button type="button" data-eb-choice="yes">Aceitar estatísticas</button></div>';
  document.body.append(panel);
  const settings=document.createElement('button');settings.type='button';settings.className='eb-consent-settings';settings.textContent='Privacidade e estatísticas';
  const holder=document.querySelector('.eb-footer-bottom')||document.querySelector('footer');
  (holder||document.body).append(settings);
  const status=panel.querySelector('.eb-consent-status'),accept=panel.querySelector('[data-eb-choice="yes"]');
  function show(focus=false){
    panel.hidden=false;accept.disabled=gpc();status.textContent=gpc()?'A preferência de privacidade do navegador impede a medição.':choice==='yes'?'Estatísticas autorizadas. Você pode recusar para interrompê-las.':choice==='no'?'Estatísticas desativadas.':'Escolha se deseja autorizar as estatísticas.';
    if(focus)panel.querySelector('[data-eb-choice="no"]').focus({preventScroll:true});
  }
  settings.addEventListener('click',()=>{if(panel.hidden)show(true);else panel.hidden=true});
  panel.addEventListener('click',e=>{
    const value=e.target.closest('[data-eb-choice]')?.dataset.ebChoice;if(!value||value==='yes'&&gpc())return;
    store(value);panel.hidden=true;if(value==='yes')start();else{stop();delete document.body.dataset.analyticsTag;delete document.body.dataset.analyticsEvent}settings.focus({preventScroll:true});
  });
  window.addEventListener('storage',e=>{if(e.key!==KEY&&e.key!==null)return;choice=saved();if(choice==='yes'&&!gpc())start();else stop();if(!choice&&!gpc())show();else panel.hidden=true});
  choice=saved();
  if(choice==='yes'&&!gpc())start();else if(!choice&&!gpc())show();
})();
