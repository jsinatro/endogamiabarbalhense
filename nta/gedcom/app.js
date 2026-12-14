"use strict";
const maxBytes = 100 * 1024 * 1024;
function inspectGedcom(arrayBuffer) {
  const bytes = new Uint8Array(arrayBuffer);
  if (!bytes.length) throw new Error("Arquivo vazio.");
  if (bytes.length > maxBytes) throw new Error("Arquivo superior ao limite de 100 MB.");
  let text, encoding = "UTF-8", fallback = false;
  if(bytes[0] === 255 && bytes[1] === 254){encoding="UTF-16 LE";text=new TextDecoder("utf-16le").decode(bytes);}
  else if(bytes[0] === 254 && bytes[1] === 255){encoding="UTF-16 BE";text=new TextDecoder("utf-16be").decode(bytes);}
  else {
    try {text=new TextDecoder("utf-8",{fatal:true}).decode(bytes);}
    catch {encoding="Windows-1252 (estimativa)";fallback=true;text=new TextDecoder("windows-1252").decode(bytes);}
  }
  if (text.includes("\u0000")) throw new Error("Formato binário ou codificação não suportada. Exporte um GEDCOM em UTF-8.");
  const lines=text.split(/\r\n|\n|\r/), ids=new Set(), links=new Set(), warnings=[];
  let first="", last="", people=0, families=0, sources=0, heads=0, trailers=0, malformed=0, gaps=0, duplicates=0, previous=null, header=false, gedc=false, version="";
  for(const raw of lines){
    if(!raw.trim()) continue;
    const m=/^(\d+)\s+(?:(@[^@\s]+@)\s+)?([A-Za-z_][A-Za-z0-9_]*)(?:\s+(.*))?$/.exec(raw.trimStart());
    if(!m){malformed++;continue;}
    const level=Number(m[1]), id=m[2], tag=m[3].toUpperCase(), val=m[4]||"";
    if(!first)first=level===0?tag:"INVALID";
    last=level===0?tag:"CHILD";
    if((previous===null&&level!==0)||(previous!==null&&level>previous+1))gaps++;
    previous=level;
    if(level===0){
      header=tag==="HEAD";gedc=false;
      if(tag==="HEAD")heads++;if(tag==="TRLR")trailers++;
      if(tag==="INDI")people++;if(tag==="FAM")families++;if(tag==="SOUR")sources++;
      if(id){if(ids.has(id))duplicates++;ids.add(id);}
      if((tag==="INDI"||tag==="FAM"||tag==="SOUR")&&!id)malformed++;
    }
    if(header&&level===1)gedc=tag==="GEDC";
    if(header&&gedc&&level===2&&tag==="VERS")version=val.slice(0,30);
    if(level>0 && /^(FAMC|FAMS|HUSB|WIFE|CHIL|SOUR|OBJE|REPO|NOTE|SUBM|SUBN|ASSO)$/.test(tag) && /^@[^@\s]+@$/.test(val.trim()))links.add(val.trim());
  }
  if(fallback) warnings.push("Codificação estimada. Confira acentos e caracteres no Linhara (prefira UTF-8).");
  if(heads!==1||first!=="HEAD")warnings.push("Cabeçalho HEAD não localizado corretamente.");
  if(trailers!==1||last!=="TRLR")warnings.push("Registro final TRLR ausente, repetido ou fora do fim do arquivo.");
  if(!people)warnings.push("Nenhum registro de pessoa (INDI) encontrado.");
  if(!version)warnings.push("Versão GEDCOM não identificada.");
  if(duplicates)warnings.push(duplicates+" identificador(es) repetido(s).");
  if(malformed)warnings.push(malformed+" linha(s)/registro(s) com estrutura não reconhecida.");
  if(gaps)warnings.push(gaps+" salto(s) inválido(s) na hierarquia de níveis.");
  let unresolved=0;for(const link of links)if(!ids.has(link))unresolved++;
  if(unresolved)warnings.push(unresolved+" referência(s) distinta(s) sem destino localizado.");
  return {people,families,sources,version:version||"não identificada",encoding,warnings};
}
if(typeof module!=="undefined")module.exports={inspectGedcom};
if(typeof document!=="undefined"){
const input=document.getElementById("gedcom"), result=document.getElementById("result"), clear=document.getElementById("clear"), theme=document.getElementById("theme");let seq=0;
const renderTheme=t=>{theme.textContent=t==="dark"?"Modo claro":"Modo escuro";theme.setAttribute("aria-pressed",String(t==="dark"));document.documentElement.dataset.theme=t;};
const choose=window.NTATheme?.bind(renderTheme)??renderTheme;theme.addEventListener("click",()=>choose(document.documentElement.dataset.theme==="dark"?"light":"dark"));
function item(tag,text,cls){const e=document.createElement(tag);e.textContent=text;if(cls)e.className=cls;return e;}
input.addEventListener("change",async()=>{
  const request=++seq, file=input.files[0];result.replaceChildren();result.hidden=!file;clear.hidden=!file;if(!file)return;
  try{
    if(file.size>maxBytes)throw new Error("Arquivo superior ao limite de 100 MB.");
    result.append(item("p","Conferindo localmente…"));
    const stats=inspectGedcom(await file.arrayBuffer());if(seq!==request)return;
    result.replaceChildren(item("strong",stats.warnings.length?"Conferência: pontos a revisar":"Estrutura básica reconhecida",stats.warnings.length?"bad":"good"),item("p",stats.people.toLocaleString("pt-BR")+" pessoas · "+stats.families.toLocaleString("pt-BR")+" famílias · "+stats.sources.toLocaleString("pt-BR")+" fontes"),item("p","GEDCOM "+stats.version+" · "+stats.encoding));
    if(stats.warnings.length){const ul=item("ul","");stats.warnings.forEach(w=>ul.append(item("li",w)));result.append(ul);}
    result.append(item("p","O arquivo permanece inalterado. Revise os dados e importe-o manualmente."));
  }catch(err){if(seq===request)result.replaceChildren(item("strong","Não foi possível conferir o arquivo.","bad"),item("p",err.message));}
});
clear.addEventListener("click",()=>{seq++;input.value="";result.replaceChildren();result.hidden=true;clear.hidden=true;});
}
