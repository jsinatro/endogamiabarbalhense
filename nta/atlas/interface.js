'use strict';
const AtlasLayout=(()=>{
function closeMenus(except){for(const d of document.querySelectorAll('.atlas-menu[open]'))if(d!==except)d.open=false}
function profile(){
 const header=P.querySelector('.person-header'),area=header?.querySelector('.edit-actions');if(!area)return;
 const actions=[...area.children],edit=actions.find(b=>b.textContent.trim()==='Editar pessoa'),family=actions.find(b=>b.textContent.trim()==='Adicionar familiar');
 if(edit){edit.classList.add('atlas-primary-action');edit.textContent='Editar'}
 const menu=document.createElement('details');menu.className='atlas-menu atlas-person-menu';
 const summary=document.createElement('summary');summary.textContent='Mais ações';
 const panel=document.createElement('div');panel.className='atlas-menu-panel';menu.append(summary,panel);
 for(const b of actions){if(b!==edit&&b!==family&&!b.classList.contains('atlas-direct-photos'))panel.append(b)}
 for(const b of header.querySelectorAll('.fs-copy,.fs-root,.profile-tree-jump,.profile-fan-jump')){panel.append(b);b.classList.add('atlas-moved-action')}
 // Moved controls preserve their existing click handlers and are not duplicated.
 area.append(menu);
 const nav=P.querySelector('.fs-tabs');if(nav){const order=['overview','facts','family','sources','photos','memories','tree','timeline','bio'];for(const key of order){const b=nav.querySelector('[data-fs-tab='+key+']');if(b)nav.append(b)}}
}
function init(){
 document.addEventListener('toggle',e=>{const t=e.target;if(t instanceof HTMLDetailsElement&&t.classList.contains('atlas-menu')&&t.open)closeMenus(t)},true);
 document.addEventListener('click',e=>{if(!e.target.closest('.atlas-menu'))closeMenus();else if(e.target.closest('.atlas-menu-panel button,.atlas-menu-panel a')&&!e.target.closest('.atlas-modes'))closeMenus()});
 document.addEventListener('keydown',e=>{if(e.key==='Escape')closeMenus()});
 const nav=document.querySelector('.atlas-local');
 if(nav&&typeof ResizeObserver==='function')new ResizeObserver(()=>document.documentElement.style.setProperty('--atlas-nav-height',nav.offsetHeight+'px')).observe(nav);
}
return {init,profile};
})();
