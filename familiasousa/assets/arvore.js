import { photoForPerson, photosForPerson, photoURL, renderPhotoLinks } from "./fotos-acervo.js";
import { carregar, catalogo, autocomplete } from "./catalogo.js";
import { CARD_W as BASE_W, CARD_H, gruposFamilia, layoutFamilia } from "./layout-familia.js?v=20261209-15";
import {createFamilyExplorer} from "./explorador.js?v=1";
const $ = (id) => document.getElementById(id);
const compact=matchMedia("(max-width: 600px)").matches;
const CARD_W=compact?178:BASE_W;
const minZoom=()=>document.documentElement.classList.contains("grande")?1:.86;
const AppState = {
  individuals: Object.create(null),
  rootId: null,
  depth: 1,
  ancestorDepth: 1,
  privacyMode: true,
  transform: { x: 0, y: 0, scale: 1 },
  route: null,
};
function escapeHtml(str) {
  return String(str).replace(
    /[&<>"']/g,
    (m) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[m],
  );
}

// ============================================================================
function extractEgoSubgraph(rootId, maxDepth, ancestorDepth) {
  return layoutFamilia(AppState.individuals, rootId, maxDepth, ancestorDepth);
}

// ============================================================================
// 4. RENDERIZAÇÃO DO GRAFO SVG (MODO CLARO) & CONTROLES DE PAN/ZOOM
// ============================================================================
function formatLifespan(person) {
  if (person.restrita && AppState.privacyMode) {
    return "Vivo(a) • Privacidade ativa";
  }
  const b = person.birthYear || "?";
  const d = person.isLiving ? "Presente" : person.deathYear || "?";
  return `${b} — ${d}`;
}

const CARD_COLORS = {
  M: { fill: "#e6eef1", accent: "#718c9a", text: "#28343b", meta: "#5c6b74" },
  F: { fill: "#f0eaed", accent: "#927c89", text: "#342e35", meta: "#675c67" },
  U: { fill: "#eceff1", accent: "#7d858c", text: "#2f353a", meta: "#5e666d" },
};
function colorsFor(person) {
  return CARD_COLORS[person.sex] || CARD_COLORS.U;
}

function renderGraph() {
  const { nodes, edges, info } = AppState.route
    ? routeGraph()
    : extractEgoSubgraph(AppState.rootId, AppState.depth, AppState.ancestorDepth);
  if(compact)for(const n of nodes)n.x*=196/258;
  const nodeById = Object.create(null);
  let minX = Infinity,
    maxX = -Infinity,
    minY = Infinity,
    maxY = -Infinity;
  nodes.forEach((n) => {
    nodeById[n.key || n.id] = n;
    if (n.x - CARD_W / 2 < minX) minX = n.x - CARD_W / 2;
    if (n.x + CARD_W / 2 > maxX) maxX = n.x + CARD_W / 2;
    if (n.y - CARD_H / 2 < minY) minY = n.y - CARD_H / 2;
    if (n.y + CARD_H / 2 > maxY) maxY = n.y + CARD_H / 2;
  });
  for(const e of edges){
    if(e.type!=="family")continue;
    const a=nodeById[e.from],b=nodeById[e.to];
    if(!a)continue;
    if(b?.role==="spouse"){
      b.relationship=a.spouseIds?.includes(b.id)?(b.sex==="F"?"Esposa":b.sex==="M"?"Esposo":"Cônjuge"):"Outro genitor";
    }
    for(const id of e.children){
      const child=nodeById[id];
      if(child?.role!=="descendant"||e.uncertain)continue;
      const parents=[a,b].filter(Boolean).map(q=>q.restrita?"…":q.name.split(" ")[0]);
      child.relationship=(child.sex==="M"?"Filho":child.sex==="F"?"Filha":"Filho(a)")+" de "+parents.join(" e ");
    }
  }
  AppState.graph = {
    nodes,
    edges,
    nodeById,
    bounds: { minX, maxX, minY, maxY },
  };
  AppState.drawn = null;
  document.getElementById("family-svg").innerHTML =
    '<g id="viewport-group"><g id="edges-layer"></g><g id="nodes-layer"></g></g>';
  buildMinimapCache();
  populateFocus();
  updateGenerationControls(nodes);
  document.getElementById("status").textContent =
    AppState.individuals[AppState.rootId].name +
    " · " +
    new Set(nodes.map(n=>n.id)).size +
    " pessoas" +
    (info?.capped ? " · descendência parcial" : "");
  if (!AppState.route) analytics([...new Map(nodes.map(n=>[n.id,n])).values()]);
}

function currentView() {
  const r = document.getElementById("graph-container").getBoundingClientRect();
  const t = AppState.transform;
  return {
    w: r.width,
    h: r.height,
    minX: -t.x / t.scale,
    maxX: (r.width - t.x) / t.scale,
    minY: -t.y / t.scale,
    maxY: (r.height - t.y) / t.scale,
  };
}
function lodTier(s) {
  return s >= 0.75 ? 2 : 1;
}
const cardMeasure=document.createElement('canvas').getContext('2d');
function nodeSvg(n, tier) {
  const colors=colorsFor(n), c=colors.accent, x=n.x-CARD_W/2, y=n.y-CARD_H/2;
  const id=escapeHtml(n.id), key=escapeHtml(n.key||n.id), name=escapeHtml(n.name);
  const portrait=!custom&&!n.restrita?photoForPerson(n.id):null;
  const photoCount=!custom&&!n.restrita?photosForPerson(n.id).length:0;
  const large=document.documentElement.classList.contains("grande"),font=large?16:15,maxWidth=compact?153:photoCount?145:192;
  const measure=(str)=>{if(!cardMeasure)return str.length*font*.65;cardMeasure.font="650 "+font+"px Arial, sans-serif";return cardMeasure.measureText(str).width;};
  const trim=(str)=>{if(measure(str)<=maxWidth)return str;const chars=Array.from(str);while(chars.length&&measure(chars.join("")+"…")>maxWidth)chars.pop();return chars.join("")+"…";};
  const lines=[];
  for(const word of n.name.split(/\s+/)){
    if(!lines.length||measure(lines.at(-1)+" "+word)>maxWidth)lines.push(word);
    else lines[lines.length-1]+=" "+word;
  }
  if(lines.length>3){lines[2]=lines.slice(2).join(" ");lines.length=3;}
  const titleLines=lines.map((line,i)=>`<text x="12" y="${19+i*16}" fill="${colors.text}" font-size="${font}" font-weight="650">${escapeHtml(trim(line))}</text>`).join("");
  const sub=n.restrita?"Ficha protegida":[n.birthYear||"?",n.isLiving?"Presente":n.deathYear||"?"].join(" – ");
  if(tier===1)return `<g class="node-card${n.id===selected?" is-selected":""}" data-id="${id}" data-key="${key}" role="button" tabindex="0" aria-label="${name}" transform="translate(${x},${y})"><title>${name}</title><rect width="${CARD_W}" height="${CARD_H}" rx="9" fill="${colors.fill}" stroke="${c}" stroke-width="1.5" vector-effect="non-scaling-stroke"/>${titleLines}<text x="12" y="66" fill="${colors.meta}" font-size="12">${escapeHtml(sub)}</text></g>`;
  const rootPerson=AppState.individuals[AppState.rootId];
  const role=n.relationship || n.note || (n.repeated?"Repetição · mesma pessoa":n.role==="ego"?"Pessoa em foco":n.role==="spouse"?"Cônjuge / progenitor":n.role==="ancestor"?(n.y===-174&&n.id===rootPerson?.fatherId?"Pai":n.y===-174&&n.id===rootPerson?.motherId?"Mãe":"Ascendente"):n.role==="descendant"?(n.y===174?"Filho(a)":"Descendente"):"");
  return `<g class="node-card${n.id===selected?" is-selected":""}" data-id="${id}" data-key="${key}" role="button" tabindex="0" aria-label="${name}${role?" · "+escapeHtml(role):""}" transform="translate(${x},${y})">
    <title>${name}${role?" · "+escapeHtml(role):""}</title>
    <rect width="${CARD_W}" height="${CARD_H}" rx="9" fill="${colors.fill}" stroke="${n.role==="ego"?"#252a30":c}" stroke-width="${n.role==="ego"?3:1.5}" vector-effect="non-scaling-stroke"/>
    ${compact?"":portrait?`<image href="${escapeHtml(photoURL(portrait))}" x="168" y="8" width="43" height="46" preserveAspectRatio="xMidYMid slice" pointer-events="none"/>`:photoCount?`<g transform="translate(174,10)" pointer-events="none"><rect x="0" y="5" width="28" height="21" rx="4" fill="none" stroke="${colors.meta}"/><circle cx="14" cy="15" r="5" fill="none" stroke="${colors.meta}"/><text x="14" y="38" text-anchor="middle" fill="${colors.meta}" font-size="10">${photoCount} foto(s)</text></g>`:""}
    ${titleLines}<text x="12" y="66" fill="${colors.meta}" font-size="12">${escapeHtml(sub)}</text>
    ${role?`<text x="12" y="82" fill="${colors.text}" font-size="12" font-weight="600" ${role.length>(compact?23:30)?`textLength="${CARD_W-24}" lengthAdjust="spacingAndGlyphs"`:""}>${escapeHtml(role.length>35?role.slice(0,33)+"…":role)}</text>`:""}
    ${n.hidden?`<text x="${CARD_W-10}" y="66" text-anchor="end" fill="${colors.meta}" font-size="11">+${n.hidden} ${n.role==="ancestor"?"↑":"↓"}</text>`:""}
  </g>`;
}

// Desenha apenas o que está (ou quase está) na tela, com nível de detalhe conforme o zoom
function drawGraph() {
  const g = AppState.graph;
  if (!g) return;
  const v = currentView(),
    tier = lodTier(AppState.transform.scale);
  const mx = (v.maxX - v.minX) * 0.5,
    my = (v.maxY - v.minY) * 0.5;
  const reg = {
    minX: v.minX - mx,
    maxX: v.maxX + mx,
    minY: v.minY - my,
    maxY: v.maxY + my,
  };
  const ve = tier < 2 ? ' vector-effect="non-scaling-stroke"' : "";
  const hw = CARD_W / 2,
    hh = CARD_H / 2;
  let eh = "";
  g.edges.forEach((e) => {
    const a = g.nodeById[e.from], b = g.nodeById[e.to];
    if (e.type === "family") {
      if(!a) return;
      const cx=b?(a.x+b.x)/2:a.x, cy=a.y, bottom=cy+hh, joinY=bottom+28;
      const children=e.children.map(k=>g.nodeById[k]).filter(Boolean);
      const xs=[a.x,...(b?[b.x]:[]),...children.map(c=>c.x)], ys=[cy,...children.map(c=>c.y)];
      if(Math.max(...xs)+hw<reg.minX || Math.min(...xs)-hw>reg.maxX || Math.max(...ys)+hh<reg.minY || Math.min(...ys)-hh>reg.maxY)return;
      const active=[a,b,...children].some(n=>n?.id===selected);
      const color=e.uncertain?"#b77724":active?"var(--action)":"var(--family-edge,#647681)";
      const dash=e.uncertain?' stroke-dasharray="5 4"':'';
      if(b){
        const left=Math.min(a.x,b.x),right=Math.max(a.x,b.x);
        eh+=`<path class="family-couple" d="M ${left+hw} ${cy} H ${right-hw}" stroke="${color}" stroke-width="2" fill="none" vector-effect="non-scaling-stroke"/>`;
      }
      if(children.length){
        const x1=Math.min(cx,...children.map(c=>c.x)), x2=Math.max(cx,...children.map(c=>c.x));
        eh+=`<path class="family-branch" d="M ${cx} ${b?cy:bottom} V ${joinY} M ${x1} ${joinY} H ${x2} ${children.map(c=>`M ${c.x} ${joinY} V ${c.y-hh}`).join(" ")}" fill="none" stroke="${color}" stroke-width="${active?2.8:1.8}" vector-effect="non-scaling-stroke"${dash}/>`;
      }
      if(b||children.length){
        eh+=`<circle cx="${cx}" cy="${b?cy:bottom}" r="4" fill="${color}"/><text class="family-label" x="${cx}" y="${b?cy-hh-7:bottom+16}" text-anchor="middle" font-size="11" fill="${color}">${escapeHtml(e.label)}</text>`;
      }
      return;
    }
    if (!a || !b) return;
    if (
      Math.max(a.x, b.x) + hw < reg.minX ||
      Math.min(a.x, b.x) - hw > reg.maxX ||
      Math.max(a.y, b.y) + hh < reg.minY ||
      Math.min(a.y, b.y) - hh > reg.maxY
    )
      return;
    if (e.type === "spouse" || e.type === "sibling") {
      const dir = b.x >= a.x ? 1 : -1;
      const stroke = e.type === "spouse" ? "#59616a" : "#94a3b8";
      eh += `<line x1="${a.x + dir * hw}" y1="${a.y}" x2="${b.x - dir * hw}" y2="${b.y}" stroke="${stroke}" stroke-width="${tier < 2 ? 1 : 2}" stroke-dasharray="${e.type === "spouse" ? "4 4" : "2 3"}" opacity="0.85"${ve} />`;
    } else {
      const y1 = a.y + hh,
        y2 = b.y - hh,
        midY = (y1 + y2) / 2;
      eh += `<path d="M ${a.x} ${y1} V ${midY} H ${b.x} V ${y2}" fill="none" stroke="${AppState.route ? "#20252b" : "#69727b"}" stroke-linejoin="round" stroke-width="${AppState.route ? 3 : 1.5}"${ve} />`;
    }
  });
  let nh = "";
  g.nodes.forEach((n) => {
    if (
      n.role !== "ego" &&
      (n.x + hw < reg.minX ||
        n.x - hw > reg.maxX ||
        n.y + hh < reg.minY ||
        n.y - hh > reg.maxY)
    )
      return;
    nh += nodeSvg(n, tier);
  });
  document.getElementById("edges-layer").innerHTML = eh;
  document.getElementById("nodes-layer").innerHTML = nh;
  AppState.drawn = { reg, tier };

}

function applyViewportTransform() {
  const g = document.getElementById("viewport-group");
  if (g)
    g.setAttribute(
      "transform",
      `translate(${AppState.transform.x}, ${AppState.transform.y}) scale(${AppState.transform.scale})`,
    );
}

function requestDraw(force) {
  AppState._force = AppState._force || !!force;
  if (AppState._raf) return;
  AppState._raf = requestAnimationFrame(() => {
    AppState._raf = 0;
    applyViewportTransform();
    const d = AppState.drawn;
    let need = AppState._force || !d;
    AppState._force = false;
    if (!need) {
      const v = currentView();
      need =
        v.minX < d.reg.minX ||
        v.maxX > d.reg.maxX ||
        v.minY < d.reg.minY ||
        v.maxY > d.reg.maxY ||
        lodTier(AppState.transform.scale) !== d.tier;
    }
    if (need) drawGraph();
    drawMinimap();
    if($("zoom-info")) $("zoom-info").textContent=Math.round(AppState.transform.scale*100)+"%"+(AppState.transform.scale<0.75?" · visão geral; amplie para ler":"");
  });
}

function zoomAt(f, cx, cy) {
  const t = AppState.transform;
  const ns = Math.min(3, Math.max(minZoom(), t.scale * f)),
    k = ns / t.scale;
  AppState.transform = {
    scale: ns,
    x: cx - (cx - t.x) * k,
    y: cy - (cy - t.y) * k,
  };
  requestDraw();
}

function fitAll() {
  const g = AppState.graph;
  if (!g) return;
  const v = currentView(),
    b = g.bounds,
    pad = 48;
  const bw = Math.max(1, b.maxX - b.minX),
    bh = Math.max(1, b.maxY - b.minY);
  const s = Math.max(minZoom(), Math.min(1, (v.w - pad * 2) / bw, (v.h - pad * 2) / bh));
  AppState.transform = {
    scale: s,
    x: v.w / 2 - (b.minX + bw / 2) * s,
    y: v.h / 2 - (b.minY + bh / 2) * s,
  };
  requestDraw(true);
}

function populateFocus(){
  const select=$("familia-foco");
  if(!select)return;
  select.replaceChildren();
  const g=AppState.graph;
  AppState.families=AppState.route?[]:g.edges.filter(e=>e.type==="family"&&g.nodeById[e.from]?.id===AppState.rootId&&g.nodeById[e.from]?.level!==-1&&g.nodeById[e.from]?.y===0);
  for(const [i,e] of AppState.families.entries()){
    const partner=g.nodeById[e.to];
    select.add(new Option((partner?partner.name:e.uncertain?"Filiação a confirmar":"Outro progenitor não informado")+" · "+e.children.length+" filho(s)",String(i)));
  }
  if(!AppState.families.length)select.add(new Option("Pessoa em foco",""));
  select.disabled=AppState.families.length<2;
}
function focusFamily(i){
  const e=AppState.families?.[i],g=AppState.graph;
  if(!e||!g)return false;
  const a=g.nodeById[e.from],b=g.nodeById[e.to],v=currentView();
  const center=b?(a.x+b.x)/2:a.x;
  const width=b?Math.abs(a.x-b.x)+CARD_W:CARD_W;
  const desktop=v.w>800;
  const kids=e.children.map(k=>g.nodeById[k]).filter(Boolean);
  const horizontal=kids.length?Math.max(width,Math.max(...kids.map(k=>k.x))-Math.min(...kids.map(k=>k.x))+CARD_W):width;
  const scale=Math.max(minZoom(),desktop?Math.min(1.12,(v.w-130)/horizontal,(v.h-28)/(CARD_H+348)):Math.min(1.1,(v.w-8)/width));
  AppState.transform={scale,x:v.w/2-center*scale,y:v.h*(desktop?.50:.43)-a.y*scale};
  requestDraw(true);
  return true;
}
if($("familia-foco"))$("familia-foco").onchange=e=>focusFamily(+e.target.value);

const expandButton=$("btn-expand-tree");
if(expandButton)expandButton.onclick=()=>{
  const expanded=document.body.classList.toggle("tree-expanded");
  expandButton.textContent=expanded?"Sair da tela cheia":"Tela cheia";
  expandButton.setAttribute("aria-pressed",String(expanded));
  requestAnimationFrame(()=>goToRoot(1));
};
function goToRoot(scale) {
  if(!AppState.route&&focusFamily(Number($("familia-foco")?.value)||0))return;
  const v = currentView();
  AppState.transform = { scale: v.w <= 800 ? 1.1 : scale || 1, x: v.w / 2, y: v.h * (v.w <= 800 ? 0.5 : 0.42) };
  requestDraw(true);
}

// Visão inicial: a árvore inteira, se ainda ficar legível; senão, foco na raiz (use "Ver tudo" para a visão geral)
function fitGraphViewport() {
  const g = AppState.graph;
  if (!g) return;
  const v = currentView(),
    b = g.bounds,
    pad = 48;
  const fit = Math.min(
    1,
    (v.w - pad * 2) / Math.max(1, b.maxX - b.minX),
    (v.h - pad * 2) / Math.max(1, b.maxY - b.minY),
  );
  if (!AppState.route && AppState.families?.length) return goToRoot(1);
  if (fit >= minZoom()) fitAll();
  else goToRoot(1);
}

function buildMinimapCache() {
  const g = AppState.graph,
    cv = document.getElementById("minimap");
  if (!g || !cv) return;
  const W = cv.width,
    H = cv.height,
    b = g.bounds,
    pad = 8;
  const bw = Math.max(1, b.maxX - b.minX),
    bh = Math.max(1, b.maxY - b.minY);
  const s = Math.min((W - pad * 2) / bw, (H - pad * 2) / bh);
  const ox = (W - bw * s) / 2 - b.minX * s,
    oy = (H - bh * s) / 2 - b.minY * s;
  const off = document.createElement("canvas");
  off.width = W;
  off.height = H;
  const c = off.getContext("2d");
  g.nodes.forEach((n) => {
    c.fillStyle = colorsFor(n).accent;
    c.fillRect(n.x * s + ox - 1.2, n.y * s + oy - 1.2, 2.6, 2.6);
  });
  AppState.mini = { off, s, ox, oy, W, H };
}

function drawMinimap() {
  const m = AppState.mini,
    cv = document.getElementById("minimap");
  if (!m || !cv) return;
  const c = cv.getContext("2d");
  c.clearRect(0, 0, m.W, m.H);
  c.drawImage(m.off, 0, 0);
  const v = currentView();
  const x = v.minX * m.s + m.ox,
    y = v.minY * m.s + m.oy,
    w = (v.maxX - v.minX) * m.s,
    h = (v.maxY - v.minY) * m.s;
  c.fillStyle = "rgba(6,182,212,0.10)";
  c.strokeStyle = "#20252b";
  c.lineWidth = 1.5;
  c.fillRect(x, y, w, h);
  c.strokeRect(x, y, w, h);
}

function setupGraphInteractions() {
  const gc = document.getElementById("graph-container");
  gc.tabIndex=0;
  gc.setAttribute("aria-label","Árvore: setas deslocam, mais e menos ampliam, Enter abre a ficha em foco");
  gc.addEventListener("keydown",e=>{
    const delta={ArrowLeft:[80,0],ArrowRight:[-80,0],ArrowUp:[0,80],ArrowDown:[0,-80]}[e.key];
    if(delta){e.preventDefault();AppState.transform.x+=delta[0];AppState.transform.y+=delta[1];requestDraw();}
    else if(["+","=","-"].includes(e.key)){e.preventDefault();const c=center();zoomAt(e.key==="-"?1/1.35:1.35,c.x,c.y);}
    else if((e.key==="Enter"||e.key===" ")&&data){e.preventDefault();profile(e.target.closest(".node-card")?.dataset.id||AppState.rootId);}
  });
  const center = () => {
    const r = gc.getBoundingClientRect();
    return { x: r.width / 2, y: r.height / 2 };
  };
  document.getElementById("btn-zoom-in").addEventListener("click", () => {
    const c = center();
    zoomAt(1.35, c.x, c.y);
  });
  document.getElementById("btn-zoom-out").addEventListener("click", () => {
    const c = center();
    zoomAt(1 / 1.35, c.x, c.y);
  });
  document
    .getElementById("btn-reset-view")
    .addEventListener("click", () => goToRoot(1));
  const all=$("btn-fit-all");
  all.textContent="Lista";all.title="Ver todos os vínculos por família";
  all.onclick=()=>{
    const g=AppState.graph;if(!g)return;
    const d=document.createElement("dialog");
    d.className="family-list";d.setAttribute("aria-label","Famílias e filhos");
    d.style.cssText="width:min(96vw,580px);max-height:88dvh;overflow:auto;background:var(--card,#fff);color:var(--ink);padding:16px;border:1px solid var(--line);border-radius:14px";
    const close=button("Fechar",()=>d.close());close.style.cssText="position:sticky;top:0;float:right;z-index:1";
    d.append(close,el("h2",AppState.route?"Caminho de parentesco":"Famílias e filhos"));
    function person(q){
      if(!q)return;
      const b=button(q.name+(q.birthYear?" · "+q.birthYear:""),()=>{d.close();profile(q.id)});
      b.style.cssText="display:block;width:100%;margin:5px 0;text-align:left;white-space:normal";d.append(b);
    }
    const groups=g.edges.filter(e=>e.type==="family").sort((x,y)=>Number(g.nodeById[y.from]?.id===AppState.rootId)-Number(g.nodeById[x.from]?.id===AppState.rootId));
    if(!groups.length)g.nodes.forEach(person);
    groups.forEach(e=>{
      const a=g.nodeById[e.from],b=g.nodeById[e.to];
      const h=el("h3",e.label);h.style.cssText="margin-top:22px;font-size:1.1rem";d.append(h);
      person(a);person(b);
      let kids=e.children.map(k=>g.nodeById[k]).filter(Boolean);
      if(a.id===AppState.rootId){
        const group=gruposFamilia(a,data.pessoas).find(v=>v.partner==b?.id&&!!v.uncertain===!!e.uncertain);
        if(group)kids=group.kids.map(k=>data.pessoas[k]);
      }
      d.append(el("p",kids.length?(e.uncertain?"Filiação a confirmar":kids.length===1?"Filho ou filha":"Filhos e filhas")+" · "+kids.length:"Sem filhos exibidos"));
      kids.forEach(person);
    });
    d.onclose=()=>d.remove();document.body.append(d);d.showModal();
  };
  window.addEventListener("resize", () => {if(advanced&&AppState.graph)requestDraw(true);});

  gc.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      const r = gc.getBoundingClientRect();
      zoomAt(
        Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0018)),
        e.clientX - r.left,
        e.clientY - r.top,
      );
    },
    { passive: false },
  );

  // Ponteiros unificados (mouse, toque, caneta): arrastar, pinça e clique em cartão
  const pts = new Map();
  let pinchDist = 0,
    downNode = null,
    moved = 0;
  gc.addEventListener("pointerdown", (e) => {
    if (e.target.closest("#minimap-wrap") || (e.pointerType==="mouse" && e.button!==0)) return;
    gc.setPointerCapture(e.pointerId);
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 1) {
      downNode = e.target.closest(".node-card");
      moved = 0;
    }
    if (pts.size === 2) {
      const [a, b] = [...pts.values()];
      pinchDist = Math.hypot(a.x - b.x, a.y - b.y);
      downNode = null;
    }
  });
  gc.addEventListener("pointermove", (e) => {
    const prev = pts.get(e.pointerId);
    if (!prev) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 2) {
      const [a, b] = [...pts.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinchDist > 0) {
        const r = gc.getBoundingClientRect();
        zoomAt(
          d / pinchDist,
          (a.x + b.x) / 2 - r.left,
          (a.y + b.y) / 2 - r.top,
        );
      }
      pinchDist = d;
    } else if (pts.size === 1) {
      const dx = e.clientX - prev.x,
        dy = e.clientY - prev.y;
      moved += Math.abs(dx) + Math.abs(dy);
      AppState.transform = {
        ...AppState.transform,
        x: AppState.transform.x + dx,
        y: AppState.transform.y + dy,
      };
      requestDraw();
    }
  });
  const endPointer = (e) => {
    if (!pts.has(e.pointerId)) return;
    const wasSingle = pts.size === 1;
    pts.delete(e.pointerId);
    if (pts.size < 2) pinchDist = 0;
    if (wasSingle && e.type === "pointerup" && downNode && moved < 6) {
      const id = downNode.getAttribute("data-id");
      if (id) profile(id);
    }
    if (pts.size === 0) downNode = null;
  };
  gc.addEventListener("pointerup", endPointer);
  gc.addEventListener("pointercancel", endPointer);
  gc.addEventListener("lostpointercapture", endPointer);

  // Minimapa: clique ou arraste para navegar
  const mini = document.getElementById("minimap");
  let miniDrag = false;
  const jump = (e) => {
    const m = AppState.mini;
    if (!m) return;
    const r = mini.getBoundingClientRect();
    const gx = ((e.clientX - r.left) * (m.W / r.width) - m.ox) / m.s;
    const gy = ((e.clientY - r.top) * (m.H / r.height) - m.oy) / m.s;
    const v = currentView(),
      s = AppState.transform.scale;
    AppState.transform = { scale: s, x: v.w / 2 - gx * s, y: v.h / 2 - gy * s };
    requestDraw();
  };
  mini.addEventListener("pointerdown", (e) => {
    e.stopPropagation();
    mini.setPointerCapture(e.pointerId);
    miniDrag = true;
    jump(e);
  });
  mini.addEventListener("pointermove", (e) => {
    if (miniDrag) jump(e);
  });
  mini.addEventListener("pointerup", () => {
    miniDrag = false;
  });
  mini.addEventListener("pointercancel", () => {
    miniDrag = false;
  });
}

// ============================================================================
let advanced=false;
const explorer=createFamilyExplorer($("fx-explorer"),{onNavigate:id=>{root(id,true);$("fx-explorer").scrollTop=0;},onGraph:()=>setAdvanced(true)});
function setAdvanced(value){advanced=!!value;document.body.classList.toggle("family-simple",!advanced);$("fx-simple").setAttribute("aria-pressed",String(!advanced));$("fx-graph").setAttribute("aria-pressed",String(advanced));drawer(null);if(!advanced){document.body.classList.remove("tree-expanded");const b=$("btn-expand-tree");b.textContent="Tela cheia";b.setAttribute("aria-pressed","false");if(data&&AppState.rootId!=null)explorer.render(data,AppState.rootId,custom);}else if(data&&AppState.rootId!=null){requestAnimationFrame(()=>{if(advanced)redraw();});}}
$("fx-simple").onclick=()=>setAdvanced(false);$("fx-graph").onclick=()=>setAdvanced(true);
let data,
  custom = false,
  worker,
  shown = 0,
  selected;
function el(tag, text, cls) {
  const n = document.createElement(tag);
  if (text != null) n.textContent = text;
  if (cls) n.className = cls;
  return n;
}
function button(label, fn) {
  const b = el("button", label);
  b.onclick = fn;
  return b;
}
function drawer(id) {
  for (const key of ["bio", "toolbox"]) $(key).hidden = key !== id;
  if (id) { $(id).scrollTop = 0; $(id).querySelector(".close").focus({preventScroll:true}); }
}
function closeDrawer() {
  const bio = !$("bio").hidden;
  drawer(null);
  $(bio ? "ficha" : "tools").focus();
}
for (const b of document.querySelectorAll(".drawer .close"))
  b.onclick = closeDrawer;
document.addEventListener("keydown", (e) => {
  if (
    e.key === "Escape" &&
    !$("modal").open &&
    (!$("bio").hidden || !$("toolbox").hidden)
  )
    closeDrawer();
});
function profile(id) {
  const p = data.pessoas[id],
    box = $("perfil");
  selected = id;
  requestDraw(true);
  updateWhatsAppLink(id);
  box.replaceChildren(
    el("h2", p.name),
    el(
      "p",
      p.restrita ? "Ficha protegida" : (p.isLiving ? "Pessoa viva" : "Ficha familiar"),
      "label",
    ),
    el("p", "ID " + p.id, "caption"),
  );
  const photos=!custom&&!p.restrita?photosForPerson(id):[];
  if(photos.length)box.append(el("h3","Fotografias do acervo"),renderPhotoLinks(photos,"../#fotos/"));
  const ns = data.sosa.get(id);
  if (ns)
    box.append(
      el(
        "p",
        "Sosa " +
          ns.join(", ") +
          " · referência: " +
          data.pessoas[data.ref].name,
      ),
    );
  if (!p.restrita) {
    box.append(
      el(
        "p",
        "Nascimento · " +
          ([p.birthYear, p.birthPlace].filter(Boolean).join(", ") ||
            "sem registro"),
      ),
    );
    box.append(
      el(
        "p",
        "Óbito · " +
          ([p.deathYear, p.deathPlace].filter(Boolean).join(", ") ||
            "sem registro"),
      ),
    );
    if (p.place) box.append(el("p", "Localidade registrada · " + p.place));
  }
  for (const [label, ids] of [
    ["Pais", [p.fatherId, p.motherId]],
    ["Cônjuges", p.spouseIds],

  ]) {
    const family = ids.filter((k) => k != null && data.pessoas[k]);
    box.append(el("h3", label));
    if (!family.length) box.append(el("small", "Sem vínculo registrado."));
    for (const k of family)
      box.append(button(data.pessoas[k].name, () => profile(k)));
  }
  box.append(el("h3","Filhos por núcleo familiar"));
  const groups=gruposFamilia(p,data.pessoas);
  if(!groups.length) box.append(el("small","Sem filhos ou cônjuges registrados."));
  for(const g of groups){
    const section=el("section",null,"tree-family-group");
    section.append(el("strong",g.partner?data.pessoas[g.partner].name:g.uncertain?"Filiação a confirmar":"Outro progenitor não informado"));
    section.append(el("p",g.kids.length+" filho(s) registrado(s)","caption"));
    for(const k of g.kids) section.append(button(data.pessoas[k].name,()=>profile(k)));
    box.append(section);
  }
  const controls = el("div", null, "actions");
  controls.append(
    button("Centrar a árvore nesta pessoa", () => {
      root(id, true);
      drawer(null);
    }),
  );
  if (!custom) {
    const fullProfile=el("a","Abrir ficha completa","button");fullProfile.href="../#pessoa/"+encodeURIComponent(id);controls.append(fullProfile);
    const link = el("a", "Link desta ficha ↗", "button");
    const url = new URL(location.href);
    url.searchParams.set("ego", id);
    link.href = url;
    controls.append(link);
  }
  box.append(controls);
  const timeline = el("details");
  timeline.append(el("summary", "Ver na linha do tempo"));
  const dates = p.restrita
    ? []
    : [
        [p.birthYear, "Nascimento", p.birthPlace],
        [p.deathYear, "Óbito", p.deathPlace],
      ]
        .filter((x) => x[0])
        .sort((a, b) => a[0] - b[0]);
  for (const [y, label, place] of dates)
    timeline.append(el("p", [y, label, place].filter(Boolean).join(" · ")));
  if (!dates.length) timeline.append(el("p", "Sem eventos públicos datados."));
  box.append(timeline);
  drawer("bio");
}
function analytics(nodes) {
  const box = $("demografia");
  box.replaceChildren();
  const ages = nodes.filter(
    (p) =>
      !p.isLiving && p.birthYear && p.deathYear && p.deathYear >= p.birthYear,
  );
  box.append(
    el(
      "p",
      "Longevidade média · " +
        (ages.length
          ? (
              ages.reduce((s, p) => s + p.deathYear - p.birthYear, 0) /
              ages.length
            ).toLocaleString("pt-BR", { maximumFractionDigits: 1 }) +
            " anos (" +
            ages.length +
            " fichas)"
          : "sem datas suficientes"),
    ),
  );
  for (const [label, key] of [
    ["Nascimentos por século", "birthYear"],
    ["Locais de nascimento", "birthPlace"],
    ["Locais de óbito", "deathPlace"],
    ["Localidades sem evento identificado", "place"],
  ]) {
    box.append(el("h3", label));
    const counts = new Map();
    for (const p of nodes) {
      if (p.isLiving || !p[key]) continue;
      const v =
        key === "birthYear" ? "Século " + Math.ceil(p[key] / 100) : p[key];
      counts.set(v, (counts.get(v) || 0) + 1);
    }
    const rows = [...counts].sort((a, b) => b[1] - a[1]).slice(0, 5);
    if (!rows.length)
      box.append(el("small", "Sem dados identificados na sub-rede."));
    for (const [name, n] of rows) {
      const row = el("div", null, "chartline");
      row.append(el("span", name), el("span", String(n)));
      const ns = "http://www.w3.org/2000/svg",
        svg = document.createElementNS(ns, "svg"),
        rect = document.createElementNS(ns, "rect");
      rect.setAttribute("width", (100 * n) / rows[0][1] + "%");
      rect.setAttribute("height", "5");
      svg.setAttribute("aria-hidden", "true");
      svg.append(rect);
      row.append(svg);
      box.append(row);
    }
  }
}
function routeGraph() {
  const ids = AppState.route;
  const nodes = ids.map((id, i) => ({
    ...data.pessoas[id],
    role: i ? "ancestor" : "ego",
    x: 0,
    y: i * 128,
  }));
  return {
    nodes,
    edges: ids
      .slice(1)
      .map((id, i) => ({ from: ids[i], to: id, type: "route" })),
  };
}
function redraw() {
  renderGraph();
  fitGraphViewport();
}
function clearRoutes() {
  worker?.terminate();
  worker = null;
  shown = 0;
  AppState.route = null;
  $("rotas").replaceChildren();
  $("mais").hidden = $("voltar").hidden = true;
}
function root(id, push) {
  if (!data?.pessoas[id]) return;
  clearRoutes();
  if($("familia-foco"))$("familia-foco").value="0";
  AppState.rootId = id;
  const fanLink=$("tree-fan-link");
  if(fanLink){fanLink.hidden=custom;fanLink.href=custom?"../#leque":"../#leque/"+encodeURIComponent(data.pessoas[id].restrita?"0":id);}
  selected = id;
  updateWhatsAppLink(id);
  $("ego").textContent = data.pessoas[id].name;
  $("alvo").value = "";
  if (push && !custom) {
    const url = new URL(location.href);
    url.searchParams.set("ego", id);
    if (url.href !== location.href) history.pushState(null, "", url);
  }
  if(advanced)redraw();else {explorer.render(data,id,custom);$("status").textContent="Explore os familiares de "+data.pessoas[id].name;}
}
function updateWhatsAppLink(id) {
  const share = $("share-whatsapp");
  if (!share) return;
  share.hidden=custom;
  if(custom){share.removeAttribute("href");return;}
  const url = new URL(location.href);
  if (!custom && id != null) url.searchParams.set("ego", id);
  const person = data?.pessoas[id];
  share.href =
    "https://wa.me/?text=" +
    encodeURIComponent(
      (person ? "Conheça " + person.name + " na árvore da família" : "Árvore Endogamia Barbalhense") +
        " — " +
        url.href,
    );
}
function compare(id) {
  clearRoutes();
  redraw();
  $("alvo").value = data.pessoas[id].name;
  const box = $("rotas"),
    heading = el("p", "Pesquisando caminhos…");
  box.append(heading);
  worker = new Worker(new URL("./parentesco.js", import.meta.url), {
    type: "module",
  });
  worker.onerror = () => {
    heading.textContent = "Não foi possível concluir a comparação.";
    $("mais").hidden = true;
  };
  worker.onmessage = ({ data: page }) => {
    for (const route of page.rows) {
      const b = button(route.titulo, () => {
        AppState.route = route.ids;
        redraw();
        $("voltar").hidden = false;
        box
          .querySelectorAll("button")
          .forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
        drawer(null);
      });
      b.className = "route";
      b.append(
        el(
          "small",
          route.ids.map((k) => data.pessoas[k].name).join(" → "),
          "caption",
        ),
      );
      box.append(b);
      shown++;
    }
    heading.textContent = shown
      ? shown + " caminho(s) " + (page.done ? "encontrado(s)." : "exibido(s).")
      : "Nenhum vínculo registrado.";
    $("mais").hidden = page.done;
    if (page.done) {
      worker?.terminate();
      worker = null;
    }
  };
  worker.postMessage({ pessoas: data.pessoas, a: AppState.rootId, b: id });
}
$("mais").onclick = () => {
  $("mais").hidden = true;
  worker?.postMessage({ next: true });
};
$("voltar").onclick = () => {
  AppState.route = null;
  redraw();
  $("voltar").hidden = true;
};
$("ficha").onclick = () => {
  if (data) profile(selected);
};
$("tools").onclick = () => {
  if (data) drawer("toolbox");
};
$("random").onclick = () => {
  root(data.lista[Math.floor(Math.random() * data.lista.length)].id, true);
  drawer(null);
};
// Os dois sentidos são independentes. O seletor antigo continua funcionando
// nas páginas que ainda usam a interface anterior.
function updateGenerationControls(nodes = []) {
  const up = $("ancestor-depth"), down = $("descendant-depth");
  if (!up || !down) return;
  up.disabled = down.disabled = !AppState.rootId || !!AppState.route;
  up.value = String(AppState.ancestorDepth);
  down.value = String(AppState.depth);
  const ys = nodes.map(n => n.y);
  const visibleUp = new Set(ys.filter(y => y < 0)).size;
  const visibleDown = new Set(ys.filter(y => y > 0)).size;
  const help = $("generation-status");
  if (help) help.textContent = AppState.route ? "Volte à árvore familiar para alterar as gerações." :
    `Gerações registradas exibidas: ${visibleUp} ascendentes e ${visibleDown} descendentes.`;
}
function changeGeneration(direction, value) {
  if (!data || AppState.route) return;
  const n = Math.max(1, Math.min(10, Number(value) || 1));
  const key = direction === "up" ? "ancestorDepth" : "depth";
  const previous = AppState[key];
  if (n === previous) return;
  const old = AppState.graph?.bounds;
  const familyIndex = $("familia-foco")?.value;
  AppState[key] = n;
  renderGraph();
  if (familyIndex != null && AppState.families?.[Number(familyIndex)]) $("familia-foco").value = familyIndex;
  // Não reajustar o zoom ao tamanho total: manter os cartões legíveis.
  // Se a nova geração estiver fora da janela, deslocar na direção escolhida.
  const b=AppState.graph.bounds, v=currentView(), t=AppState.transform;
  const expanded = old && (direction==="up" ? b.minY<old.minY : b.maxY>old.maxY);
  if(n>previous && expanded) {
    const scale = Math.max(t.scale, .72);
    if(scale !== t.scale) {
      t.x = v.w/2 - (v.w/2-t.x)*scale/t.scale;
      t.y = v.h/2 - (v.h/2-t.y)*scale/t.scale;
      t.scale = scale;
    }
    if(direction==="up" && b.minY<old.minY && b.minY*t.scale+t.y<32) t.y=32-b.minY*t.scale;
    if(direction==="down" && b.maxY>old.maxY && b.maxY*t.scale+t.y>v.h-32) t.y=v.h-32-b.maxY*t.scale;
  } else if(n<previous) {
    // Ao recolher um ramo, evitar ficar olhando para uma área vazia da árvore.
    const top=b.minY*t.scale+t.y, bottom=b.maxY*t.scale+t.y;
    if(top>v.h-32 || bottom<32) t.y=v.h/2;
    const left=b.minX*t.scale+t.x, right=b.maxX*t.scale+t.x;
    if(left>v.w-32 || right<32) t.x=v.w/2;
  }
  requestDraw(true);
}
if ($("ancestor-depth")) $("ancestor-depth").onchange = e => changeGeneration("up", e.target.value);
if ($("descendant-depth")) $("descendant-depth").onchange = e => changeGeneration("down", e.target.value);
if ($("depth")) $("depth").onchange = e => {
  AppState.depth = AppState.ancestorDepth = +e.target.value;
  AppState.route = null;
  $("voltar").hidden = true;
  redraw();
};
$("sobre").onclick = () => $("modal").showModal();
function install(db, isLocal) {
  data = db;
  custom = isLocal;
  if(isLocal)setAdvanced(true);
  AppState.individuals = db.pessoas;
  $("busca").disabled = false;
  $("busca").value = "";
  const param = isLocal ? null : new URL(location.href).searchParams.get("ego");
  root(db.pessoas[param] && param != null ? param : db.ref, false);
  if (param != null && db.pessoas[param]) drawer(null);
  else if (param != null)
    $("status").textContent =
      "Ficha desconhecida. Exibindo a raiz de referência.";
}
autocomplete(
  $("busca"),
  $("hits"),
  () => data,
  (id) => {
    root(id, true);
    if(advanced)profile(id);
  },
);
autocomplete($("alvo"), $("opcoes"), () => data, compare);
window.addEventListener("popstate", () => {
  if (data && !custom) install(data, false);
});
$("arquivo").onchange = async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  try {
    const db = await catalogo(JSON.parse(await file.text()));
    drawer(null);
    install(db, true);
    const url = new URL(location.href);
    url.searchParams.delete("ego");
    history.replaceState(null, "", url);
    $("erro").textContent = "";
    $("modal").close();
  } catch {
    $("erro").textContent =
      "Arquivo inválido. Confira a estrutura de fichas por ID.";
  }
  e.target.value = "";
};
if ($("depth")) $("depth").value = String(AppState.depth);
const fontButton = $("letra");
function adjustFont(large){
  document.documentElement.classList.toggle("grande",large);
  fontButton?.setAttribute("aria-pressed",String(large));
  try{localStorage.setItem("eb-fonte",large?"1":"0")}catch{}
  if (advanced&&AppState.graph) goToRoot(1);
}
if(fontButton){
  try{adjustFont(localStorage.getItem("eb-fonte")==="1")}catch{}
  fontButton.onclick=()=>adjustFont(!document.documentElement.classList.contains("grande"));
  const menu=$("nav-more");
  document.addEventListener("click",e=>{if(!menu.contains(e.target))menu.open=false});
  document.addEventListener("keydown",e=>{if(e.key==="Escape"&&menu.open){menu.open=false;menu.querySelector("summary").focus()}});
}
setupGraphInteractions();
try {
  const db = await carregar();
  if (!custom) install(db, false);
} catch {
  if (!custom)
    $("status").textContent = "Acervo indisponível. Tente recarregar a página.";
}
