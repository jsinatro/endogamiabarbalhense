(()=>{"use strict";
const $=id=>document.getElementById(id),S=ConstSession,world=$("fac-world"),view=$("fac-view"),stage=$("fac-stage"),NS="http://www.w3.org/2000/svg";
const STORAGE="constelacao-session-emergency-v2",history=S.history(),{copy,txt,num,angle,angleAt}=S;
const palettes={ light:{blue:"#3377ad",rose:"#a54c7b",teal:"#28796c",purple:"#7959a2",gray:"#69717d",ochre:"#986321"},dark:{blue:"#8bc5fa",rose:"#ed98c5",teal:"#7bcdbb",purple:"#c6a6f3",gray:"#c3c7cf",ochre:"#e9bd83"}};
let session=S.empty(),selected=null,stageIndex=-1,source=null,sourceSeq=0,cam={x:0,y:0,k:1},drag=null,editBefore=null,serial=0,popPoint=null,lastTap=null,lastMouseBlank=false,frame=0,saveTimer=0,pending=null,stored=null,conflict=false,storageOK=true,clientMode=false,oldCam=null,oldScrollY=0,selectionLink="";
const get=()=>session.tokens.find(t=>t.id===selected),opt=(v,t)=>new Option(t,v),status=t=>$("fac-status").textContent=t;
const docEl=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e};
function el(tag,attrs={},text){const x=document.createElementNS(NS,tag);for(const [k,v] of Object.entries(attrs))x.setAttribute(k,String(v));if(text!=null)x.textContent=text;return x}
function css(name){return getComputedStyle(document.documentElement).getPropertyValue(name).trim()}
function theme(){return document.documentElement.dataset.theme==="dark"?"dark":"light"}
function nextId(){let i;do{i=String(++serial)}while(session.tokens.some(t=>t.id===i)||session.snapshots.some(s=>s.tokens.some(t=>t.id===i)));return i}
function recomputeSerial(){serial=0;for(const t of [...session.tokens,...session.snapshots.flatMap(s=>s.tokens)])if(/^\d{1,9}$/.test(t.id))serial=Math.max(serial,Number(t.id))}
function transform(){world.setAttribute("transform",`translate(${cam.x} ${cam.y}) scale(${cam.k})`)}
function linkColor(type,exporting){return exporting?({support:"#617b75",entanglement:"#8466a4",rupture:"#a46761",legacy:"#747984"})[type]:({support:"var(--cg-support)",entanglement:"var(--cg-entanglement)",rupture:"var(--cg-rupture)",legacy:"var(--muted)"})[type]}
function draw(target=world,board=session,{exporting=false,mini=false}={}){
 target.replaceChildren();const colorSet=palettes[exporting?"light":theme()],ink=exporting?"#26354b":"var(--text)",background=exporting?"#fff":"var(--canvas)",index=new Map(board.tokens.map(t=>[t.id,t]));
 for(const l of board.links){
  const a=index.get(l.a),b=index.get(l.b);if(!a||!b)continue;
  const dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy);if(len<1)continue;
  const ux=dx/len,uy=dy/len,start=Math.min(a.size+3,len*.3),end=Math.min(b.size+3,len*.3),x1=a.x+ux*start,y1=a.y+uy*start,x2=b.x-ux*end,y2=b.y-uy*end,mx=(x1+x2)/2,my=(y1+y2)/2,c=linkColor(l.type,exporting);
  const g=el("g",{"data-link-type":l.type,"pointer-events":"none",opacity:mini?.9:.82});
  const line=(x1,y1,x2,y2,dash="none")=>el("line",{x1,y1,x2,y2,stroke:c,"stroke-width":mini?3:2,"stroke-dasharray":dash,"stroke-linecap":"round"});
  if(l.type==="rupture"){const gap=Math.min(12,Math.hypot(x2-x1,y2-y1)/4);g.append(line(x1,y1,mx-ux*gap,my-uy*gap),line(mx+ux*gap,my+uy*gap,x2,y2),el("text",{x:mx,y:my+4,fill:c,"text-anchor":"middle","font-size":mini?18:14,"font-weight":"700"},"×"))}
  else g.append(line(x1,y1,x2,y2,l.type==="entanglement"?"9 5":l.type==="legacy"?"2 5":"none"));
  if(!mini)g.append(el("title",{},S.linkTypes[l.type]||"Ligação simbólica"));target.append(g);
 }
 for(const t of board.tokens){
  const live=target===world&&!exporting&&!mini,c=colorSet[t.color]||colorSet.gray,r=t.size,g=el("g",{transform:`translate(${t.x} ${t.y})`,class:"fac-token","data-id":t.id});
  if(live){g.setAttribute("role","button");g.setAttribute("tabindex","-1");g.setAttribute("aria-label",t.name+", orientação "+t.angle+" graus"+(t.lying?", deitado":""));g.setAttribute("aria-pressed",String(t.id===selected))}
  if(live&&t.id===selected)g.append(el("circle",{r:r+8,fill:"none",stroke:"var(--accent)","stroke-width":1.5,"stroke-dasharray":"4 3","pointer-events":"none"}));
  const shape=el("g",{transform:`rotate(${t.angle})`});
  // At zero degrees the representative faces north. The cone and chevron rotate as one unit.
  const front=t.lying?r*.55:r;
  shape.append(el("path",{class:"fac-look",d:`M0 ${-front+2} L${-r*.62} ${-front-30} Q0 ${-front-38} ${r*.62} ${-front-30} Z`,fill:c,"fill-opacity":t.lying?.10:.18,"pointer-events":"none"}));
  const common={fill:c,"fill-opacity":t.lying?.12:.25,stroke:c,"stroke-width":2.6,"stroke-dasharray":t.lying?"5 3":"none"};
  if(t.lying)shape.append(el("ellipse",{rx:r,ry:r*.55,...common}));
  else if(t.kind==="Pessoa")shape.append(el("circle",{r,...common}));
  else if(t.kind==="Tema"||t.kind==="Outro elemento")shape.append(el("polygon",{points:`0,${-r} ${r},0 0,${r} ${-r},0`,...common}));
  else shape.append(el("rect",{x:-r,y:-r,width:2*r,height:2*r,rx:t.kind==="Limite"?1:9,...common,"stroke-dasharray":t.kind==="Limite"?"5 4":"none"}));
  shape.append(el("path",{d:`M0 ${-front-11} l-7 10 h14 z`,fill:c,"pointer-events":"none"}));
  g.append(shape);
  if(t.lying||t.deathRecorded)g.append(el("text",{x:r-4,y:-r+5,fill:ink,stroke:background,"stroke-width":2,"paint-order":"stroke","font-size":15,"font-weight":"650","text-anchor":"middle","pointer-events":"none"},"†"));
  if(!mini||board.tokens.length<=8){const label=t.name.length>28?t.name.slice(0,27)+"…":t.name;g.append(el("text",{class:"fac-token-label",x:0,y:r+17,"text-anchor":"middle",fill:ink,stroke:background,"stroke-width":4,"paint-order":"stroke","font-size":mini?10:13,"font-family":"system-ui,sans-serif","font-weight":"650","pointer-events":"none"},label))}
  if(live&&t.id===selected){
   const a=t.angle*Math.PI/180,d=r+36/cam.k,hx=Math.sin(a)*d,hy=-Math.cos(a)*d;
   g.append(el("line",{x1:Math.sin(a)*(r+11),y1:-Math.cos(a)*(r+11),x2:hx,y2:hy,stroke:"var(--accent)","stroke-width":1.4,"pointer-events":"none"}));
   const handle=el("g",{"data-handle":"rotate",class:"fac-rotation-handle",transform:`translate(${hx} ${hy})`,"aria-label":"Arrastar para girar "+t.name});
   handle.append(el("circle",{r:Math.max(10,16/cam.k),fill:"transparent",stroke:"none"}),el("circle",{r:9/cam.k,fill:"var(--panel)",stroke:"var(--accent)","stroke-width":2/cam.k}),el("path",{transform:`scale(${1/cam.k})`,d:"M-4 1 A4 4 0 1 1 3 3 M3 3 L3 -1 M3 3 L-1 3",fill:"none",stroke:"var(--accent)","stroke-width":1.5,"stroke-linecap":"round","stroke-linejoin":"round"}));
   g.append(handle,el("text",{class:"fac-angle-bubble",x:hx+14/cam.k,y:hy-12/cam.k,fill:ink,stroke:background,"stroke-width":4/cam.k,"paint-order":"stroke","font-size":12/cam.k,"font-weight":"700","pointer-events":"none"},t.angle+"°"));
  }
  if(!mini)g.append(el("title",{},t.name+" · "+t.kind+(t.lying?" · deitado (simbólico)":"")+(t.deathRecorded?" · óbito registrado no GEDCOM":"")+(t.source&&!exporting?" · GEDCOM "+t.source:"")));target.append(g);
 }
}
function list(){
 const s=$("fac-items"),p=get();s.replaceChildren(...session.tokens.map(t=>opt(t.id,t.name+" · "+t.kind)));s.value=selected||"";$("fac-edit").disabled=!p;
 $("fac-empty").textContent=p?(p.source?"GEDCOM "+p.source+(p.deathRecorded?" · Óbito registrado":" · Óbito não confirmado"):"Representante manual"):"Selecione um representante na mesa.";
 if(p){$("fac-edit-name").value=p.name;$("fac-edit-kind").value=p.kind;$("fac-color").value=p.color;$("fac-angle").value=p.angle;$("fac-angle-val").textContent=p.angle+"°";$("fac-size").value=p.size;$("fac-note").value=p.note;$("fac-lying").checked=p.lying}
 const rel=$("fac-link"),prev=rel.value||selectionLink;rel.replaceChildren(...session.tokens.filter(t=>t.id!==selected).map(t=>opt(t.id,t.name+(session.links.some(l=>S.pairKey(l.a,l.b)===S.pairKey(t.id,selected))?" · ligado":""))));if([...rel.options].some(o=>o.value===prev))rel.value=prev;selectionLink=rel.value;linkFields();
 status(session.tokens.length+" representante(s) · "+session.links.length+" ligação(ões) simbólica(s)");updateHistory();
}
function linkFields(){const p=get(),b=$("fac-link").value,l=session.links.find(l=>S.pairKey(l.a,l.b)===S.pairKey(selected,b));$("fac-link-add").disabled=!p||!b;$("fac-link-remove").disabled=!l;$("fac-link-type").value=l?.type||"support";$("fac-link-add").textContent=l?"Atualizar ligação":"Salvar ligação"}
function render(){draw();list();transform()}
function updateHistory(){$("fac-undo").disabled=!history.canUndo();$("fac-redo").disabled=!history.canRedo()}
function autosaveStatus(t){$("fac-autosave").textContent=t}
function saveNow(){
 clearTimeout(saveTimer);saveTimer=0;if(pending||conflict||!storageOK)return;
 try{const current=localStorage.getItem(STORAGE);if(current!==stored){conflict=true;autosaveStatus("Outra aba alterou a recuperação. Salvamento automático pausado; exporte o JSON.");return}
  if(!S.hasContent(session)){if(stored!==null)localStorage.removeItem(STORAGE);stored=null;autosaveStatus("Mesa limpa · nenhuma recuperação guardada.");return}
  const raw=JSON.stringify({savedAt:Date.now(),session});localStorage.setItem(STORAGE,raw);stored=raw;autosaveStatus("Recuperação salva localmente.");
 }catch(e){autosaveStatus("Não foi possível guardar a recuperação (espaço ou acesso). Exporte a sessão JSON.");}
}
function scheduleSave(){if(pending||conflict)return;if(!saveTimer)saveTimer=setTimeout(saveNow,180)}
function snapshot(){return copy(session)}
function commit(before){if(history.record(before,session))saveNow();updateHistory()}
function finishEdit(){if(editBefore){const b=editBefore;editBefore=null;commit(b)}}
function finishDrag(){if(!drag)return;const d=drag;drag=null;if(d.before)commit(d.before);if(d.kind==="rotate"||d.kind==="move"){list();draw()}view.classList.remove("fac-dragging")}
function mutate(fn,{stages=false,redraw=true}={}){if(pending)return false;finishDrag();finishEdit();const before=snapshot();fn();commit(before);if(stages)states();if(redraw)render();return true}
function syncSession(){ $("fac-title").value=session.title;$("fac-session-note").value=session.notes; if(!get())selected=null;recomputeSerial();states();render()}
function rewind(redo=false){if(pending)return;finishDrag();finishEdit();const next=redo?history.redo(session):history.undo(session);if(!next)return;session=next;stageIndex=Math.min(stageIndex,session.snapshots.length-1);syncSession();saveNow()}
function select(id){finishEdit();selected=id||null;selectionLink="";render()}
function centerPoint(){return {x:(view.clientWidth/2-cam.x)/cam.k,y:(view.clientHeight/2-cam.y)/cam.k}}
function fromClient(x,y){const r=view.getBoundingClientRect();return {x:(x-r.left-cam.x)/cam.k,y:(y-r.top-cam.y)/cam.k}}
function add(name,kind="Pessoa",meta={},point=null){
 if(pending){status("Restaure a sessão anterior ou inicie uma mesa limpa primeiro.");return false}
 if(session.tokens.length>=250){status("Limite de 250 representantes por sessão.");return false}
 const p=point||centerPoint();let x=p.x,y=p.y,i=session.tokens.length;
 if(!point){while(session.tokens.some(t=>Math.hypot(t.x-x,t.y-y)<68)){x+=47;y+=33}}
 const token={id:nextId(),name:txt(name,100).trim()||"Representante "+(i+1),kind:S.kinds.includes(kind)?kind:"Pessoa",color:meta.color|| (meta.sex==="F"?"rose":meta.sex==="M"?"blue":meta.source?"gray":kind==="Pessoa"?"blue":kind==="Tema"?"purple":"teal"),x:num(x,-1e5,1e5,0),y:num(y,-1e5,1e5,0),angle:0,size:27,note:"",source:txt(meta.source,100),sex:meta.sex||"U",deathRecorded:meta.deathRecorded===true,lying:false};
 mutate(()=>{session.tokens.push(token);selected=token.id;selectionLink=""});return true;
}
function fit(){const w=view.clientWidth,h=view.clientHeight;if(!w||!h)return;const b=S.bounds(session.tokens);if(!session.tokens.length){cam={x:w/2,y:h/2,k:1};transform();return}const k=num(Math.min((w-24)/b.w,(h-85)/b.h),.12,2,1);cam={x:w/2-(b.x+b.w/2)*k,y:h/2+10-(b.y+b.h/2)*k,k};transform();draw()}
function zoom(f,x=view.clientWidth/2,y=view.clientHeight/2){const k=num(cam.k*f,.12,5,1),r=k/cam.k;cam={k,x:x-(x-cam.x)*r,y:y-(y-cam.y)*r};transform();draw()}
function rotate(d){const p=get();if(p)mutate(()=>p.angle=angle(p.angle+d))}
function resize(d){const p=get();if(p)mutate(()=>p.size=num(p.size+d,20,55,27))}
function remove(){if(!get())return;mutate(()=>{session.tokens=session.tokens.filter(t=>t.id!==selected);session.links=session.links.filter(l=>l.a!==selected&&l.b!==selected);selected=null})}
function editInput(input,key,convert=v=>v){
 const e=$(input);e.addEventListener("focus",()=>{finishEdit();editBefore=snapshot()});e.addEventListener("input",()=>{
  const p=get();if(!p)return;if(!editBefore)editBefore=snapshot();p[key]=convert(e.value);if(key==="angle")$("fac-angle-val").textContent=p.angle+"°";if(key==="name"){const o=[...$("fac-items").options].find(o=>o.value===p.id);if(o)o.text=p.name+" · "+p.kind}draw();scheduleSave()
 });e.addEventListener("change",()=>{const p=get();if(p&&key==="name"&&!p.name.trim())p.name="Representante";finishEdit();list()});e.addEventListener("blur",finishEdit)
}
$("fac-add").onclick=()=>{if(add($("fac-label").value,$("fac-kind").value))$("fac-label").value=""};$("fac-label").onkeydown=e=>{if(e.key==="Enter"){e.preventDefault();$("fac-add").click()}};
document.querySelectorAll("[data-role]").forEach(b=>b.onclick=()=>add(b.dataset.role,b.dataset.kind,{color:b.dataset.color}));$("fac-items").onchange=e=>select(e.target.value);
editInput("fac-edit-name","name",v=>txt(v,100));editInput("fac-angle","angle",angle);editInput("fac-size","size",v=>num(v,20,55,27));editInput("fac-note","note",v=>txt(v));
for(const [id,key,convert] of [["fac-edit-kind","kind",v=>v],["fac-color","color",v=>v],["fac-lying","lying",()=> $("fac-lying").checked]])$(id).onchange=e=>{const p=get();if(p)mutate(()=>p[key]=convert(e.target.value))};
$("fac-turn-left").onclick=()=>rotate(-45);$("fac-turn-right").onclick=()=>rotate(45);$("fac-delete").onclick=remove;
$("fac-link").onchange=()=>{selectionLink=$("fac-link").value;linkFields()};
$("fac-link-add").onclick=()=>{const a=selected,b=$("fac-link").value,type=$("fac-link-type").value;if(!a||!b||a===b||!Object.hasOwn(S.linkTypes,type))return;mutate(()=>{const l=session.links.find(l=>S.pairKey(l.a,l.b)===S.pairKey(a,b));if(l)l.type=type;else session.links.push({a,b,type})})};
$("fac-link-remove").onclick=()=>{const b=$("fac-link").value;mutate(()=>session.links=session.links.filter(l=>S.pairKey(l.a,l.b)!==S.pairKey(selected,b)))};
function closePop(){ $("fac-popover").hidden=true;popPoint=null}
function openPop(clientX,clientY){if(pending)return;finishEdit();const r=view.getBoundingClientRect(),x=clientX-r.left,y=clientY-r.top;popPoint=fromClient(clientX,clientY);const form=$("fac-popover");form.hidden=false;form.style.left=Math.max(8,Math.min(x,view.clientWidth-form.offsetWidth-8))+"px";form.style.top=Math.max(8,Math.min(y,view.clientHeight-form.offsetHeight-8))+"px";$("fac-quick-name").value="";$("fac-quick-kind").value="Pessoa";$("fac-quick-name").focus()}
$("fac-popover").onsubmit=e=>{e.preventDefault();const name=$("fac-quick-name").value.trim();if(!name)return;if(add(name,$("fac-quick-kind").value,{},popPoint)){closePop();view.focus({preventScroll:true})}};
$("fac-popover").onkeydown=e=>{if(e.key==="Escape"){e.preventDefault();e.stopPropagation();closePop();view.focus({preventScroll:true})}};$("fac-quick-cancel").onclick=()=>{closePop();view.focus({preventScroll:true})};
$("fac-quick").onclick=()=>{const r=view.getBoundingClientRect();openPop(r.left+r.width/2,r.top+r.height/2)};
const uiTarget=e=>e.target.closest?.(".fac-floating,.fac-popover");
view.addEventListener("dblclick",e=>{if(lastMouseBlank&&!uiTarget(e)&&!e.target.closest?.("[data-id]")){e.preventDefault();openPop(e.clientX,e.clientY)}});
view.addEventListener("pointerdown",e=>{
 if(pending||uiTarget(e)||e.button!==0||drag)return;finishEdit();closePop();const node=e.target.closest?.("[data-id]"),p=node&&session.tokens.find(x=>x.id===node.dataset.id),handle=e.target.closest?.("[data-handle]");
 view.focus({preventScroll:true});if(p){selected=p.id;selectionLink="";drag={id:e.pointerId,kind:handle?"rotate":"move",t:p,x:e.clientX,y:e.clientY,ox:p.x,oy:p.y,before:snapshot(),moved:false};list();draw()}else{selected=null;drag={id:e.pointerId,kind:"pan",x:e.clientX,y:e.clientY,ox:cam.x,oy:cam.y,moved:false};list();draw()}
 view.setPointerCapture(e.pointerId);view.classList.add("fac-dragging");e.preventDefault();
});
view.addEventListener("pointermove",e=>{
 if(!drag||drag.id!==e.pointerId)return;const dx=e.clientX-drag.x,dy=e.clientY-drag.y;if(Math.hypot(dx,dy)>3)drag.moved=true;if(!drag.moved)return;
 if(drag.kind==="rotate"){const p=fromClient(e.clientX,e.clientY);drag.t.angle=angleAt(drag.t.x,drag.t.y,p.x,p.y);$("fac-angle").value=drag.t.angle;$("fac-angle-val").textContent=drag.t.angle+"°"}
 else if(drag.kind==="move"){drag.t.x=num(drag.ox+dx/cam.k,-1e5,1e5,0);drag.t.y=num(drag.oy+dy/cam.k,-1e5,1e5,0)}else{cam.x=drag.ox+dx;cam.y=drag.oy+dy;transform();return}
 if(!frame)frame=requestAnimationFrame(()=>{frame=0;draw()});scheduleSave()
});
function pointerEnd(e){
 if(!drag||drag.id!==e.pointerId)return;
 const d=drag;lastMouseBlank=e.type==="pointerup"&&d.kind==="pan"&&!d.moved&&e.pointerType==="mouse";finishDrag();
 if(e.type==="pointerup"&&d.kind==="pan"&&!d.moved&&e.pointerType==="touch"){const now=performance.now();if(lastTap&&now-lastTap.time<420&&Math.hypot(e.clientX-lastTap.x,e.clientY-lastTap.y)<32){lastTap=null;openPop(e.clientX,e.clientY)}else lastTap={time:now,x:e.clientX,y:e.clientY}}
}
for(const ev of ["pointerup","pointercancel","lostpointercapture"])view.addEventListener(ev,pointerEnd);
view.addEventListener("wheel",e=>{if(uiTarget(e))return;e.preventDefault();const r=view.getBoundingClientRect();zoom(Math.exp(-e.deltaY*.0015),e.clientX-r.left,e.clientY-r.top)},{passive:false});
function keyboard(e){
 if($("fac-mode").hidden||pending||e.defaultPrevented||e.target.closest?.("input,textarea,select,[contenteditable],.fac-popover"))return;
 const key=e.key.toLowerCase(),mod=e.ctrlKey||e.metaKey;
 if(mod&&!e.altKey&&(key==="z"||key==="y")){e.preventDefault();rewind(key==="y"||e.shiftKey);return}
 if(mod||e.altKey||e.target.closest?.("button")&&[" ","enter"].includes(key))return;
 const p=get(),delta={arrowleft:[-10,0],arrowright:[10,0],arrowup:[0,-10],arrowdown:[0,10]}[key];
 if(p&&(key==="q"||key==="e"||e.shiftKey&&delta)){e.preventDefault();rotate(key==="q"||key==="arrowleft"||key==="arrowup"?-5:5)}
 else if(p&&(key==="delete"||key==="backspace")){e.preventDefault();remove()}
 else if(key==="+"||key==="="||key==="-"){e.preventDefault();if(p)resize(key==="-"?-3:3);else zoom(key==="-"?1/1.2:1.2)}
 else if(delta&&view.contains(e.target)){e.preventDefault();if(p)mutate(()=>{p.x=num(p.x+delta[0],-1e5,1e5,0);p.y=num(p.y+delta[1],-1e5,1e5,0)});else{cam.x+=delta[0];cam.y+=delta[1];transform()}}
}
document.addEventListener("keydown",keyboard);
$("fac-undo").onclick=()=>rewind();$("fac-redo").onclick=()=>rewind(true);$("fac-minus").onclick=()=>zoom(1/1.25);$("fac-plus").onclick=()=>zoom(1.25);$("fac-fit").onclick=fit;
function client(on){
 if(on===clientMode)return;clientMode=on;closePop();
 if(on){oldCam={...cam};oldScrollY=window.scrollY;stage.classList.add("fac-client");document.body.classList.add("fac-client-active");$("fac-exit").hidden=false;$("fac-full").textContent="Sair da tela cheia";requestAnimationFrame(()=>{fit();view.focus({preventScroll:true})})}
 else{stage.classList.remove("fac-client");document.body.classList.remove("fac-client-active");$("fac-exit").hidden=true;$("fac-full").textContent="⛶ Tela cheia";if(oldCam){cam=oldCam;oldCam=null}requestAnimationFrame(()=>{window.scrollTo(0,oldScrollY);transform();draw();$("fac-full").focus({preventScroll:true})})}
}
async function exitClient(){if(document.fullscreenElement===stage){try{await document.exitFullscreen()}catch{}}client(false)}
$("fac-full").onclick=async()=>{if(clientMode){exitClient();return}client(true);try{await stage.requestFullscreen?.()}catch{/* CSS full-window fallback */}};
$("fac-exit").onclick=exitClient;document.addEventListener("fullscreenchange",()=>{if(document.fullscreenElement!==stage&&clientMode)client(false)});
document.addEventListener("keydown",e=>{if(e.key==="Escape"&&clientMode&&!e.defaultPrevented){e.preventDefault();exitClient()}});
function states(){
 const container=$("fac-snapshots");container.replaceChildren();
 session.snapshots.forEach((s,i)=>{const btn=docEl("button",undefined,"fac-stage-card");btn.type="button";btn.setAttribute("aria-pressed",String(i===stageIndex));const thumb=el("svg",{viewBox:Object.values(S.bounds(s.tokens)).join(" "),role:"img","aria-label":"Miniatura de "+s.name,class:"fac-thumb"}),g=el("g");draw(g,s,{mini:true});thumb.append(g);const details=docEl("span",undefined,"fac-stage-copy");details.append(docEl("strong",s.name),docEl("small",s.tokens.length+" representante(s)"));btn.append(thumb,details);btn.onclick=()=>{stageIndex=i;for(const [n,card] of [...container.children].entries())card.setAttribute("aria-pressed",String(n===i));stageButtons()};container.append(btn)});
 if(!session.snapshots.length)container.append(docEl("p","Nenhuma etapa registrada.","muted small"));stageButtons();
}
function stageButtons(){$("fac-restore").disabled=stageIndex<0||stageIndex>=session.snapshots.length;$("fac-remove-stage").disabled=$("fac-restore").disabled}
function capture(){if(session.snapshots.length>=50){status("Limite de 50 etapas.");return}const name=$("fac-stage-name").value.trim()||"Etapa "+(session.snapshots.length+1);mutate(()=>{session.snapshots.push({name,tokens:copy(session.tokens),links:copy(session.links)});stageIndex=session.snapshots.length-1;$("fac-stage-name").value=""},{stages:true});if(clientMode){const b=$("fac-capture-quick");b.textContent="Etapa "+session.snapshots.length+" registrada";setTimeout(()=>b.textContent="Registrar etapa",1800)}}
$("fac-capture").onclick=$("fac-capture-quick").onclick=capture;
$("fac-restore").onclick=()=>{const s=session.snapshots[stageIndex];if(!s)return;mutate(()=>{session.tokens=copy(s.tokens);session.links=copy(s.links);selected=null});fit()};
$("fac-remove-stage").onclick=()=>{if(stageIndex>=0)mutate(()=>{session.snapshots.splice(stageIndex,1);stageIndex=Math.min(stageIndex,session.snapshots.length-1)},{stages:true})};
function textSession(id,key,max){const e=$(id);e.addEventListener("focus",()=>{finishEdit();editBefore=snapshot()});e.addEventListener("input",()=>{if(!editBefore)editBefore=snapshot();session[key]=txt(e.value,max);scheduleSave()});e.addEventListener("blur",finishEdit);e.addEventListener("change",finishEdit)}
textSession("fac-title","title",200);textSession("fac-session-note","notes",50000);
function clearSource(){source=null;sourceSeq++;$("fac-ged-file").value="";$("fac-ged-search").value="";$("fac-ged-state").textContent="Opcional · processamento local.";gedList()}
function replaceSession(value){finishDrag();finishEdit();clearTimeout(saveTimer);session=value;selected=null;stageIndex=session.snapshots.length-1;history.clear();clearSource();closePop();syncSession();fit();saveNow()}
function canReset(){return !S.hasContent(session)||confirm("Substituir a sessão atual e sua recuperação local? Exporte o JSON antes se quiser preservá-la.")}
$("fac-new").onclick=()=>{if(canReset())replaceSession(S.empty())};
$("fac-demo").onclick=()=>{if(!canReset())return;const example=S.empty();example.title="Demonstração fictícia";example.tokens=[["Caio (cliente)","Pessoa",0,80,0,"blue"],["Célia (mãe)","Pessoa",-140,-55,135,"rose"],["Dário (pai)","Pessoa",140,-55,225,"teal"],["Tema","Tema",0,-120,180,"purple"]].map(([name,kind,x,y,a,color],i)=>({id:String(i+1),name,kind,x,y,angle:a,color,size:29,note:"",source:"",sex:"U",lying:false,deathRecorded:false}));example.snapshots.push({name:"Imagem inicial",tokens:copy(example.tokens),links:[]});replaceSession(example)};
function gedList(){const q=$("fac-ged-search").value.toLowerCase().trim(),s=$("fac-ged-person");const a=source?[...source.persons.values()].filter(p=>(p.name+" "+p.id).toLowerCase().includes(q)).slice(0,300):[];s.replaceChildren(...a.map(p=>opt(p.id,p.name+" · "+p.id)));$("fac-ged-add").disabled=!s.value}
function install(text,label){source=ConstModel.parse(text);$("fac-ged-state").textContent=label+" · "+source.persons.size+" pessoas";gedList()}
function addFromGedcom(p){if(!p)return false;return add(p.name,"Pessoa",{source:p.id,sex:p.sex,deathRecorded:p.dead})}
$("fac-ged-search").oninput=gedList;$("fac-ged-person").onchange=()=>{$("fac-ged-add").disabled=!$("fac-ged-person").value};$("fac-ged-add").onclick=()=>addFromGedcom(source?.persons.get($("fac-ged-person").value));
$("fac-ged-file").onchange=async e=>{const f=e.target.files[0],seq=++sourceSeq;if(!f)return;try{if(f.size>80*1024*1024)throw Error("Arquivo maior que 80 MB.");const data=ConstModel.decode(await f.arrayBuffer());if(seq===sourceSeq)install(data,f.name)}catch(err){if(seq===sourceSeq)$("fac-ged-state").textContent=err.message}};
$("fac-ged-demo").onclick=async()=>{let seq=++sourceSeq;try{const r=await fetch("./data/exemplo.ged");if(!r.ok)throw Error("Exemplo indisponível");const data=await r.text();if(seq===sourceSeq)install(data,"Árvore fictícia")}catch(e){if(seq===sourceSeq)$("fac-ged-state").textContent=e.message}};
function download(content,type,name){const url=URL.createObjectURL(new Blob([content],{type})),a=document.createElement("a");a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000)}
$("fac-save").onclick=()=>{finishDrag();finishEdit();saveNow();download(JSON.stringify(session,null,2),"application/json","sessao-constelador.json")};
$("fac-load").onclick=()=>$("fac-load-file").click();$("fac-load-file").onchange=async e=>{const f=e.target.files[0];e.target.value="";if(!f)return;try{if(f.size>15e6)throw Error("Arquivo excessivamente grande");const value=S.cleanSession(JSON.parse(await f.text()));if(canReset())replaceSession(value)}catch(e){status("Não foi possível abrir: "+e.message)}};
$("fac-svg").onclick=()=>{const b=S.bounds(session.tokens),out=el("svg",{xmlns:NS,viewBox:[b.x,b.y,b.w,b.h].join(" "),width:Math.ceil(b.w),height:Math.ceil(b.h)}),g=el("g");out.append(el("rect",{x:b.x,y:b.y,width:b.w,height:b.h,fill:"#fff"}),g);draw(g,session,{exporting:true});download(new XMLSerializer().serializeToString(out),"image/svg+xml","representacao.svg")};
function toggle(fac){if(clientMode&&!fac)exitClient();$("fac-mode").hidden=!fac;$("gedcom-mode").hidden=fac;$("tab-fac").setAttribute("aria-selected",String(fac));$("tab-ged").setAttribute("aria-selected",String(!fac));requestAnimationFrame(()=>{window.scrollTo(0,0);if(fac)fit();else $("fit").click()})}
$("tab-fac").onclick=()=>toggle(true);$("tab-ged").onclick=()=>toggle(false);
// Cross-context transfer is a copy of only the selected person's identifying fields.
window.ConstTable={send(p){if(pending){toggle(true);return false}finishEdit();toggle(true);if(!addFromGedcom(p))return false;requestAnimationFrame(()=>{fit();view.focus({preventScroll:true})});return true}};
function setRecovery(on){$("fac-recovery").hidden=!on;for(const node of document.querySelectorAll("#fac-mode > .fac-session,#fac-mode > .fac-work,#fac-mode > .fac-bottom"))node.inert=on}
function initRecovery(){
 try{stored=localStorage.getItem(STORAGE);if(stored===null)return;try{const parsed=JSON.parse(stored);pending={session:S.cleanSession(parsed.session),savedAt:parsed.savedAt};$("fac-recovery-title").textContent="Sessão anterior encontrada";$("fac-recovery-message").textContent="Existe uma cópia de emergência neste navegador"+(Number.isFinite(parsed.savedAt)?" · "+new Date(parsed.savedAt).toLocaleString("pt-BR"):"")+". Nenhum dado foi enviado.";if(!S.hasContent(pending.session)){pending=null;saveNow();return}}catch{pending={invalid:true};$("fac-recover").disabled=true;$("fac-recovery-title").textContent="Recuperação local incompatível";$("fac-recovery-message").textContent="A cópia de emergência não pôde ser lida. Você pode iniciar uma mesa limpa."}setRecovery(true)}
 catch{storageOK=false;autosaveStatus("Armazenamento local indisponível. Exporte o JSON para preservar a sessão.")}
}
$("fac-recover").onclick=()=>{if(!pending?.session)return;const value=pending.session;pending=null;setRecovery(false);replaceSession(value)};
$("fac-discard").onclick=()=>{if(!pending)return;if(!confirm("Apagar a recuperação anterior e começar uma mesa limpa?"))return;pending=null;setRecovery(false);replaceSession(S.empty())};
window.addEventListener("storage",e=>{if((e.key===STORAGE||e.key===null)&&e.newValue!==stored){conflict=true;autosaveStatus("Outra aba alterou a recuperação. Salvamento automático pausado nesta aba; exporte o JSON.")}});
window.addEventListener("pagehide",saveNow);document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="hidden")saveNow()});
new MutationObserver(()=>{draw();states()}).observe(document.documentElement,{attributes:true,attributeFilter:["data-theme"]});
window.addEventListener("resize",()=>{if(!view.clientWidth||!view.clientHeight)return;closePop();if(!session.tokens.length)fit()});
render();states();initRecovery();requestAnimationFrame(fit);
})();
