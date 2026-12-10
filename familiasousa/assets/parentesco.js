const appState = { individuals: {} };
const isValidId = (id) => id != null && id !== "";
function findShortestNetworkPath(id1, id2) {
  const previous = new Map([[id1, null]]);
  const queue = [id1];
  for (let head = 0; head < queue.length; head++) {
    const curr = appState.individuals[queue[head]];
    if (curr.id === id2) {
      const path = [];
      let id = id2;
      while (id !== null) {
        const step = previous.get(id);
        path.push({
          person: appState.individuals[id],
          edgeFromPrev: step?.label,
          edgeType: step?.type,
        });
        id = step?.from ?? null;
      }
      return path.reverse();
    }
    const neighbors = [];
    if (isValidId(curr.fatherId) && appState.individuals[curr.fatherId]) {
      neighbors.push({ id: curr.fatherId, label: "Pai", type: "up" });
    }
    if (isValidId(curr.motherId) && appState.individuals[curr.motherId]) {
      neighbors.push({ id: curr.motherId, label: "Mãe", type: "up" });
    }
    curr.spouseIds.forEach((sid) => {
      if (isValidId(sid) && appState.individuals[sid]) {
        neighbors.push({ id: sid, label: "Cônjuge", type: "spouse" });
      }
    });
    curr.childrenIds.forEach((cid) => {
      if (isValidId(cid) && appState.individuals[cid]) {
        const ch = appState.individuals[cid];
        const lbl =
          ch.sex === "F" ? "Filha" : ch.sex === "M" ? "Filho" : "Filho(a)";
        neighbors.push({ id: cid, label: lbl, type: "down" });
      }
    });

    for (const nb of neighbors) {
      if (!previous.has(nb.id)) {
        previous.set(nb.id, { from: curr.id, label: nb.label, type: nb.type });
        queue.push(nb.id);
      }
    }
  }
  return null;
}

/**
 * Translates (up, down) steps from Person A to Person B into exact Portuguese kinship role of A relative to B
 * e.g. up=0, down=2 -> A is Avô/Avó of B. up=2, down=0 -> A is Neto/Neta of B.
 */
function translateBloodTerm(up, down, sexA, isFullSibling = true) {
  const isF = sexA === "F";
  const isM = sexA === "M";
  const g = (m, f, u) => (isM ? m : isF ? f : u);

  // Direct Ancestor (A is ancestor of B)
  if (up === 0 && down > 0) {
    if (down === 1) return g("Pai", "Mãe", "Pai/Mãe");
    if (down === 2) return g("Avô", "Avó", "Avô/Avó");
    if (down === 3) return g("Bisavô", "Bisavó", "Bisavô/Bisavó");
    if (down === 4) return g("Trisavô", "Trisavó", "Trisavô/Trisavó");
    if (down === 5) return g("Tetravô", "Tetravó", "Tetravô/Tetravó");
    if (down === 6) return g("Pentavô", "Pentavó", "Pentavô/Pentavó");
    if (down === 7) return g("Hexavô", "Hexavó", "Hexavô/Hexavó");
    return `${down - 1}º ${g("Avô", "Avó", "Avô/Avó")}`;
  }

  // Direct Descendant (A is descendant of B)
  if (down === 0 && up > 0) {
    if (up === 1) return g("Filho", "Filha", "Filho(a)");
    if (up === 2) return g("Neto", "Neta", "Neto(a)");
    if (up === 3) return g("Bisneto", "Bisneta", "Bisneto(a)");
    if (up === 4) return g("Trisneto", "Trisneta", "Trisneto(a)");
    if (up === 5) return g("Tetraneto", "Tetraneta", "Tetraneto(a)");
    if (up === 6) return g("Pentaneto", "Pentaneta", "Pentaneto(a)");
    if (up === 7) return g("Hexaneto", "Hexaneta", "Hexaneto(a)");
    return `${up - 1}º ${g("Neto", "Neta", "Neto(a)")}`;
  }

  // Siblings
  if (up === 1 && down === 1) {
    if (isFullSibling) return g("Irmão", "Irmã", "Irmão(ã)");
    return g("Meio-irmão", "Meia-irmã", "Meio-irmão(ã)");
  }

  // Aunt / Uncle (A is 1 step from LCA, B is >1 steps from LCA)
  if (up === 1 && down >= 2) {
    if (down === 2) return g("Tio", "Tia", "Tio(a)");
    if (down === 3) return g("Tio-avô", "Tia-avó", "Tio(a)-avô(ó)");
    if (down === 4) return g("Tio-bisavô", "Tia-bisavó", "Tio(a)-bisavô(ó)");
    if (down === 5) return g("Tio-trisavô", "Tia-trisavó", "Tio(a)-trisavô(ó)");
    return `Tio(a) em ${down - 1}º grau ascendente`;
  }

  // Niece / Nephew (A is >1 steps from LCA, B is 1 step from LCA)
  if (down === 1 && up >= 2) {
    if (up === 2) return g("Sobrinho", "Sobrinha", "Sobrinho(a)");
    if (up === 3)
      return g("Sobrinho-neto", "Sobrinha-neta", "Sobrinho(a)-neto(a)");
    if (up === 4)
      return g(
        "Sobrinho-bisneto",
        "Sobrinha-bisneta",
        "Sobrinho(a)-bisneto(a)",
      );
    if (up === 5)
      return g(
        "Sobrinho-trisneto",
        "Sobrinha-trisneta",
        "Sobrinho(a)-trisneto(a)",
      );
    return `Sobrinho(a) em ${up - 1}º grau descendente`;
  }

  // Cousins (up >= 2 && down >= 2)
  if (up === down) {
    const degree = up - 1;
    return `${g("Primo", "Prima", "Primo(a)")} em ${degree}º grau`;
  }

  const minDegree = Math.min(up, down) - 1;
  const diff = Math.abs(up - down);
  return `${g("Primo", "Prima", "Primo(a)")} em ${minDegree}º grau (${diff} ${diff === 1 ? "geração" : "gerações"} de diferença)`;
}

/**
 * Classifies affinal (marriage-connected) paths
 */
function classifyAffinalChain(path, p1, p2) {
  const types = path.slice(1).map((step) => step.edgeType);
  const sig = types.join("-");
  const g1 = (m, f, u) => (p1.sex === "M" ? m : p1.sex === "F" ? f : u);
  const g2 = (m, f, u) => (p2.sex === "M" ? m : p2.sex === "F" ? f : u);

  if (sig === "spouse") {
    return {
      title: "Cônjuges",
      p1ToP2: g1("Esposo / Cônjuge", "Esposa / Cônjuge", "Cônjuge"),
      p2ToP1: g2("Esposo / Cônjuge", "Esposa / Cônjuge", "Cônjuge"),
    };
  }
  if (sig === "spouse-up") {
    return {
      title: `${g1("Genro / Nora", "Nora", "Genro/Nora")} e ${g2("Sogro", "Sogra", "Sogro(a)")}`,
      p1ToP2: g1("Genro", "Nora", "Genro/Nora"),
      p2ToP1: g2("Sogro", "Sogra", "Sogro(a)"),
    };
  }
  if (sig === "down-spouse") {
    return {
      title: `${g1("Sogro", "Sogra", "Sogro(a)")} e ${g2("Genro", "Nora", "Genro/Nora")}`,
      p1ToP2: g1("Sogro", "Sogra", "Sogro(a)"),
      p2ToP1: g2("Genro", "Nora", "Genro/Nora"),
    };
  }
  if (sig === "up-spouse") {
    return {
      title: `${g1("Enteado", "Enteada", "Enteado(a)")} e ${g2("Padrasto", "Madrasta", "Padrasto/Madrasta")}`,
      p1ToP2: g1("Enteado", "Enteada", "Enteado(a)"),
      p2ToP1: g2("Padrasto", "Madrasta", "Padrasto/Madrasta"),
    };
  }
  if (sig === "spouse-down") {
    return {
      title: `${g1("Padrasto", "Madrasta", "Padrasto/Madrasta")} e ${g2("Enteado", "Enteada", "Enteado(a)")}`,
      p1ToP2: g1("Padrasto", "Madrasta", "Padrasto/Madrasta"),
      p2ToP1: g2("Enteado", "Enteada", "Enteado(a)"),
    };
  }
  if (sig === "spouse-up-down" || sig === "up-down-spouse") {
    return {
      title: `${g1("Cunhado", "Cunhada", "Cunhado(a)")}`,
      p1ToP2: g1("Cunhado", "Cunhada", "Cunhado(a)"),
      p2ToP1: g2("Cunhado", "Cunhada", "Cunhado(a)"),
    };
  }
  if (sig === "spouse-up-down-spouse") {
    return {
      title: `${g1("Concunhado", "Concunhada", "Concunhado(a)")}`,
      p1ToP2: g1("Concunhado", "Concunhada", "Concunhado(a)"),
      p2ToP1: g2("Concunhado", "Concunhada", "Concunhado(a)"),
    };
  }
  if (sig === "down-spouse-up") {
    return {
      title: `${g1("Consogro", "Consogra", "Consogro(a)")}`,
      p1ToP2: g1("Consogro", "Consogra", "Consogro(a)"),
      p2ToP1: g2("Consogro", "Consogra", "Consogro(a)"),
    };
  }

  const stepsCount = types.length;
  return {
    title: `Parentesco por Afinidade (${stepsCount} graus na rede)`,
    p1ToP2: `Parente por afinidade (${stepsCount} elos de distância)`,
    p2ToP1: `Parente por afinidade (${stepsCount} elos de distância)`,
  };
}

// ============================================================================
// 6. ATUALIZAÇÃO DA UI (DOSSIÊ, TELEMETRIA E BUSCAS)
// ============================================================================
// Inverte só as arestas ascendentes alcançáveis a partir de B. Os percursos
// ficam no iterador do worker e continuam da mesma posição na página seguinte.
function* percursos(inicio, vizinhos, bloqueados = new Set()) {
  const stack = [{ id: inicio, i: -1 }],
    usados = new Set(bloqueados);
  usados.add(inicio);
  while (stack.length) {
    const top = stack.at(-1);
    if (top.i === -1) {
      top.i = 0;
      yield stack.map((x) => x.id);
      top.next = vizinhos(top.id);
    }
    if (top.i >= top.next.length) {
      usados.delete(top.id);
      stack.pop();
      continue;
    }
    const prox = top.next[top.i++];
    if (!usados.has(prox)) {
      usados.add(prox);
      stack.push({ id: prox, i: -1 });
    }
  }
}
export function* caminhos(pessoas, a, b) {
  appState.individuals = pessoas;
  if (a === b) {
    yield { ids: [a], titulo: "A mesma pessoa" };
    return;
  }
  const pais = (id) =>
    [...new Set([pessoas[id].fatherId, pessoas[id].motherId])].filter(
      (k) => k != null && Object.hasOwn(pessoas, k),
    );
  const filhos = new Map(),
    fila = [b],
    visitados = new Set(fila);
  for (let i = 0; i < fila.length; i++)
    for (const pai of pais(fila[i])) {
      if (!filhos.has(pai)) filhos.set(pai, []);
      filhos.get(pai).push(fila[i]);
      if (!visitados.has(pai)) {
        visitados.add(pai);
        fila.push(pai);
      }
    }
  const p = pessoas[a],
    q = pessoas[b];
  const rede = findShortestNetworkPath(a, b);
  if (rede?.some((x) => x.edgeType === "spouse"))
    yield {
      ids: rede.map((x) => x.person.id),
      titulo: "Via conjugal · " + classifyAffinalChain(rede, p, q).title,
    };
  let sangue = false;
  for (const subida of percursos(a, (id) => (id === b ? [] : pais(id)))) {
    const comum = subida.at(-1);
    if (!visitados.has(comum)) continue;
    for (const descida of percursos(
      comum,
      (id) => (id === b ? [] : filhos.get(id) || []),
      new Set(subida.slice(0, -1)),
    )) {
      if (descida.at(-1) !== b) continue;
      sangue = true;
      const mesmos =
        !!p.fatherId &&
        !!p.motherId &&
        p.fatherId === q.fatherId &&
        p.motherId === q.motherId;
      const termo = translateBloodTerm(
        subida.length - 1,
        descida.length - 1,
        p.sex,
        mesmos,
      );
      const lado =
        subida.length < 2
          ? "linha direta"
          : subida[1] === p.fatherId
            ? "lado paterno"
            : "lado materno";
      yield {
        ids: [...subida, ...descida.slice(1)],
        titulo: termo + " · " + lado + " · via " + pessoas[comum].name,
      };
    }
  }
  if (!sangue && rede && !rede.some((x) => x.edgeType === "spouse"))
    yield {
      ids: rede.map((x) => x.person.id),
      titulo: "Vínculo familiar registrado",
    };
}
let iterator;
self.onmessage = ({ data }) => {
  if (data.pessoas)
    iterator = caminhos(
      Object.assign(Object.create(null), data.pessoas),
      data.a,
      data.b,
    );
  const rows = [];
  let done = false;
  while (rows.length < 20) {
    const n = iterator.next();
    if (n.done) {
      done = true;
      break;
    }
    rows.push(n.value);
  }
  self.postMessage({ rows, done });
};
