export const normal = (value) =>
  String(value ?? "")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLocaleLowerCase("pt-BR")
    .trim();
export const base = new URL("../familia.json", import.meta.url);
const tokens = (value) => normal(value).match(/[\p{L}\p{N}]+/gu) || [];
const clean = (value) =>
  normal(value) === "local nao registrado" ? "" : String(value || "").trim();
export async function catalogo(raw, complemento = null) {
  const source = raw.individuals ?? raw;
  if (!source || typeof source !== "object")
    throw Error("Estrutura de pessoas inválida.");
  const pessoas = Object.create(null),
    prefixos = new Map();
  let processados = 0;
  const pausa = () => new Promise((resolve) => setTimeout(resolve, 0));
  for (const [key, r] of Object.entries(source)) {
    if (++processados % 512 === 0) await pausa();
    if (!r || typeof r !== "object" || (!r.name && !r.isLiving))
      throw Error("Ficha individual inválida.");
    const id = String(r.id ?? key);
    if (Object.hasOwn(pessoas, id)) throw Error("ID duplicado.");
    const privada =
      r.isLiving === true ||
      (r.isLiving !== false &&
        !r.deathYear &&
        (!r.birthYear || +r.birthYear >= new Date().getFullYear() - 110));
    const nascimento = privada ? null : complemento?.birthdays?.[id];
    const campo = (k) => (privada ? "" : clean(r[k]));
    const ids = (k) => [
      ...new Set((Array.isArray(r[k]) ? r[k] : []).map(String)),
    ];
    pessoas[id] = {
      id,
      name: privada ? "Pessoa protegida" : String(r.name),
      restrita: privada,
      dataNascimento: nascimento?.date,
      fonteNascimento: nascimento?.source,
      isLiving: privada,
      sex: privada ? "U" : r.sex,
      birthYear: +campo("birthYear") || null,
      deathYear: +campo("deathYear") || null,
      place: campo("place"),
      birthPlace: campo("birthPlace"),
      deathPlace: campo("deathPlace"),
      generation: +r.generation || null,
      fatherId: r.fatherId == null ? null : String(r.fatherId),
      motherId: r.motherId == null ? null : String(r.motherId),
      spouseIds: ids("spouseIds"),
      childrenIds: ids("childrenIds"),
    };
  }
  const lista = Object.values(pessoas);
  if (!lista.length) throw Error("Acervo vazio.");
  const ref = String(raw.meta?.sosaRoot ?? (pessoas["0"] ? "0" : lista[0].id));
  if (!pessoas[ref]) throw Error("Raiz Sosa desconhecida.");
  const sosa = new Map(),
    numeros = new Map();
  // Posições conhecidas até 16 gerações ascendentes. Um ancestral pode ocupar várias.
  function visitar(id, n, ramo) {
    if (!pessoas[id] || ramo.has(id) || n >= 2 ** 17) return;
    if (!sosa.has(id)) sosa.set(id, []);
    sosa.get(id).push(n);
    numeros.set(n, id);
    ramo.add(id);
    const p = pessoas[id];
    if (p.fatherId !== null) visitar(p.fatherId, 2 * n, ramo);
    if (p.motherId !== null) visitar(p.motherId, 2 * n + 1, ramo);
    ramo.delete(id);
  }
  visitar(ref, 1, new Set());
  const nomes = new Map();
  for (const p of lista) {
    if (++processados % 256 === 0) await pausa();
    for (const id of [p.fatherId, p.motherId])
      if (id !== null && pessoas[id] && !pessoas[id].childrenIds.includes(p.id))
        pessoas[id].childrenIds.push(p.id);
    for (const id of p.spouseIds)
      if (pessoas[id] && !pessoas[id].spouseIds.includes(p.id))
        pessoas[id].spouseIds.push(p.id);
    if (p.restrita) continue;
    const palavras = tokens(
      [p.name, p.place, p.birthPlace, p.deathPlace].join(" "),
    );
    for (const t of new Set(palavras))
      for (let i = 1; i <= t.length; i++) {
        const k = t.slice(0, i);
        if (!prefixos.has(k)) prefixos.set(k, new Set());
        prefixos.get(k).add(p.id);
      }
    const nome = p.name.trim().split(/\s+/);
    if (nome.length > 1) {
      const k = normal(nome.at(-1));
      nomes.set(k, (nomes.get(k) || 0) + 1);
    }
  }
  function buscar(query, limit = 15) {
    const q = normal(query);
    if (!q) return [];
    const numero = q.match(/^(?:sosa\s*#?\s*|#)?(\d+)$/);
    if (numero) {
      const id = numeros.get(+numero[1]);
      return id != null && !pessoas[id].restrita ? [pessoas[id]] : [];
    }
    if (pessoas[query] && !pessoas[query].restrita) return [pessoas[query]];
    const sets = tokens(q)
      .map((t) => prefixos.get(t))
      .sort((a, b) => (a?.size || 0) - (b?.size || 0));
    if (!sets.length || !sets[0]) return [];
    const out = [];
    for (const id of sets[0])
      if (sets.every((s) => s?.has(id))) {
        out.push(pessoas[id]);
        if (out.length >= limit) break;
      }
    return out;
  }
  return { pessoas, lista, sosa, numeros, ref, nomes, buscar };
}
export async function carregar() {
  const r = await fetch(base);
  if (!r.ok) throw Error("Acervo indisponível.");
  const acervo = await r.json();
  let complemento = null;
  try {
    const extra = await fetch(new URL("../datas-historicas.json", import.meta.url));
    if (extra.ok) complemento = await extra.json();
  } catch {
    // A árvore histórica permanece disponível mesmo sem o calendário.
  }
  return catalogo(acervo, complemento);
}
export function autocomplete(input, results, obter, selecionar) {
  let current = -1,
    hits = [];
  input.setAttribute("role", "combobox");
  input.setAttribute("aria-autocomplete", "list");
  input.setAttribute("aria-controls", results.id);
  results.setAttribute("role", "listbox");
  const fechar = () => {
    results.hidden = true;
    input.setAttribute("aria-expanded", "false");
    input.removeAttribute("aria-activedescendant");
    current = -1;
  };
  fechar();
  function abrir() {
    hits = obter()?.buscar(input.value) || [];
    current = -1;
    input.removeAttribute("aria-activedescendant");
    results.replaceChildren();
    if (!input.value.trim()) {
      fechar();
      return;
    }
    if (!hits.length) results.textContent = "Nenhuma ficha encontrada.";
    hits.forEach((p, i) => {
      const el = document.createElement("div");
      el.id = results.id + "-" + i;
      el.role = "option";
      el.textContent =
        p.name +
        " · " +
        [p.birthYear, p.place || p.birthPlace, p.id]
          .filter(Boolean)
          .join(" · ");
      el.onmousedown = (e) => e.preventDefault();
      el.onclick = () => {
        fechar();
        selecionar(p.id);
      };
      results.append(el);
    });
    results.hidden = false;
    input.setAttribute("aria-expanded", "true");
  }
  input.addEventListener("input", abrir);
  input.addEventListener("focus", abrir);
  input.addEventListener("blur", fechar);
  input.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      fechar();
      return;
    }
    if (results.hidden || !hits.length) return;
    if (e.key === "Enter") {
      e.preventDefault();
      const p = hits[Math.max(0, current)];
      fechar();
      selecionar(p.id);
      return;
    }
    if (!["ArrowDown", "ArrowUp"].includes(e.key)) return;
    e.preventDefault();
    current =
      (current + (e.key === "ArrowDown" ? 1 : -1) + hits.length) % hits.length;
    [...results.children].forEach((el, i) =>
      el.setAttribute("aria-selected", String(i === current)),
    );
    input.setAttribute("aria-activedescendant", results.children[current].id);
    results.children[current].scrollIntoView({ block: "nearest" });
  });
}
