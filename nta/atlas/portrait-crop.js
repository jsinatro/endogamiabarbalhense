'use strict';
/* Coordinates are fractions of the oriented, uncropped photo. Only the circle preview is cropped. */
const AtlasPortraitCrop=(()=>{
 const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
 function fit(width,height,cx=.5,cy=.5,zoom=1){
  if(!(width>0&&height>0))throw Error('Fotografia inválida.');
  const side=Math.min(width,height)/clamp(zoom,1,12),w=side/width,h=side/height;
  return {x:clamp(cx-w/2,0,1-w),y:clamp(cy-h/2,0,1-h),w,h};
 }
 function place(image,crop){
  if(!crop)return;
  Object.assign(image.style,{position:'absolute',left:(-crop.x/crop.w*100)+'%',top:(-crop.y/crop.h*100)+'%',width:(100/crop.w)+'%',height:(100/crop.h)+'%',maxWidth:'none',maxHeight:'none',objectFit:'fill',borderRadius:'0'});
 }
 function mount(host,initial=null){
  const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text)n.textContent=text;if(cls)n.className=cls;return n};
  const img=new Image(),display=el('canvas',null,'atlas-crop-source'),circle=el('canvas',null,'atlas-crop-circle'),range=el('input'),label=el('label','Zoom do retrato','edit-field'),reset=el('button','Centralizar','tool-btn'),row=el('div',null,'atlas-crop-workspace'),side=el('div',null,'atlas-crop-side'),status=el('p','Escolha uma fotografia.','edit-muted');
  let crop=null,ready=false,zoom=1,drag=null,serial=0;
  display.tabIndex=0;display.setAttribute('aria-label','Enquadramento da foto. Clique no rosto e arraste; use as setas para mover.');
  circle.width=circle.height=240;circle.setAttribute('aria-label','Prévia circular da foto do perfil');
  range.type='range';range.min='1';range.max='12';range.step='.05';range.value='1';range.disabled=true;reset.type='button';reset.disabled=true;label.append(range);
  side.append(el('strong','Prévia do perfil'),circle,label,reset);row.append(display,side);
  host.append(el('h3','Enquadrar o rosto'),el('p','Clique no rosto, arraste o quadro e ajuste o zoom. A foto completa permanecerá na galeria.','edit-muted'),row,status);
  function draw(){
   if(!ready)return;const w=display.width,h=display.height,c=display.getContext('2d'),p=circle.getContext('2d'),d=crop;
   c.clearRect(0,0,w,h);c.drawImage(img,0,0,w,h);c.fillStyle='rgba(0,0,0,.53)';c.fillRect(0,0,w,h);c.save();c.beginPath();c.rect(d.x*w,d.y*h,d.w*w,d.h*h);c.clip();c.drawImage(img,0,0,w,h);c.restore();c.strokeStyle='#fff';c.lineWidth=2;c.strokeRect(d.x*w,d.y*h,d.w*w,d.h*h);
   c.beginPath();c.ellipse((d.x+d.w/2)*w,(d.y+d.h/2)*h,d.w*w/2,d.h*h/2,0,0,2*Math.PI);c.strokeStyle='#fff';c.setLineDash([3,4]);c.stroke();c.setLineDash([]);
   p.clearRect(0,0,240,240);p.drawImage(img,d.x*img.naturalWidth,d.y*img.naturalHeight,d.w*img.naturalWidth,d.h*img.naturalHeight,0,0,240,240);
  }
  function move(x,y,z=zoom){if(!ready)return;zoom=clamp(z,1,12);range.value=zoom;crop=fit(img.naturalWidth,img.naturalHeight,x,y,zoom);draw()}
  const center=()=>[crop.x+crop.w/2,crop.y+crop.h/2];
  function point(e){const r=display.getBoundingClientRect();return [(e.clientX-r.left)/r.width,(e.clientY-r.top)/r.height]}
  display.onpointerdown=e=>{if(!ready)return;const [x,y]=point(e),[cx,cy]=center();const inside=x>=crop.x&&x<=crop.x+crop.w&&y>=crop.y&&y<=crop.y+crop.h;drag=inside?[x-cx,y-cy]:[0,0];display.setPointerCapture(e.pointerId);move(x-drag[0],y-drag[1])};
  display.onpointermove=e=>{if(!drag)return;const [x,y]=point(e);move(x-drag[0],y-drag[1])};display.onpointerup=display.onpointercancel=display.onlostpointercapture=()=>{drag=null};
  display.onkeydown=e=>{if(!ready||!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key))return;e.preventDefault();const [x,y]=center(),step=e.shiftKey?.035:.009;move(x+({ArrowLeft:-step,ArrowRight:step}[e.key]||0),y+({ArrowUp:-step,ArrowDown:step}[e.key]||0))};
  range.oninput=()=>move(...center(),Number(range.value));reset.onclick=()=>move(.5,.5,1);
  return {load(src,saved=initial){const token=++serial;ready=false;crop=null;range.disabled=reset.disabled=true;display.getContext('2d').clearRect(0,0,display.width,display.height);circle.getContext('2d').clearRect(0,0,240,240);status.textContent=src?'Carregando fotografia…':'Escolha uma fotografia.';if(!src)return;img.onload=()=>{if(token!==serial)return;const w=img.naturalWidth,h=img.naturalHeight,scale=Math.min(680/w,480/h,1);display.width=Math.max(1,Math.round(w*scale));display.height=Math.max(1,Math.round(h*scale));ready=true;range.disabled=reset.disabled=false;status.textContent='';if(saved){const z=Math.min(w,h)/(saved.w*w);move(saved.x+saved.w/2,saved.y+saved.h/2,z)}else move(.5,.5,1)};img.onerror=()=>{if(token===serial)status.textContent='Não foi possível abrir a fotografia.'};img.src=src},value(){if(!ready||!crop)throw Error('Aguarde o carregamento da fotografia para enquadrar o rosto.');return {...crop}}};
 }
 return {fit,place,mount};
})();
