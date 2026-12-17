#!/usr/bin/env python3
"""Auditoria local, somente leitura, do recorte público. Nunca carrega o mestre."""
import argparse
from collections import Counter, deque
import json
from pathlib import Path

MESSAGES = {
    "CATALOGO": "Estrutura ou totais do catálogo incompatíveis.",
    "PRIVACIDADE": "Pessoa pública sem elegibilidade explícita.",
    "ID": "Identificador canônico inconsistente.",
    "ALIAS": "Alias público inválido ou conflitante.",
    "REFERENCIA": "Referência sem destino público.",
    "AUTO_VINCULO": "Pessoa vinculada a si própria.",
    "DUPLO_PAPEL": "Pai e mãe apontam para a mesma pessoa.",
    "RECIPROCIDADE_PAI": "Pai/mãe não contém o filho.",
    "ORIGEM_DIVERGENTE": "Filho não reconhece o progenitor na origem projetada.",
    "RECIPROCIDADE_CONJUGE": "Relação conjugal não recíproca.",
    "PARENTESCO_CONJUGAL": "Vínculo simultâneo de progenitor e cônjuge.",
    "CICLO": "Ciclo no grafo de filiação (ou registro dependente do ciclo).",
    "XREF_DUPLICADO": "Referência interna do GEDCOM repetida.",
    "XREF_AUSENTE": "Registro INDI/FAM sem referência interna.",
    "IDENTIDADE_DUPLICADA": "Identidade permanente repetida em pessoas distintas.",
    "IDENTIDADE_CONFLITANTE": "Identificadores permanentes concorrentes na mesma pessoa.",
    "FAMILIA_RESTRITA": "Família restrita produziria vínculo público; revisar localmente.",
    "FAMILIA_INVALIDA": "Família contém referências ou papéis incompatíveis.",
    "CAMPO_RESTRITO": "Campo pessoal restrito produziria informação pública; revisar localmente.",
}
# Tuples contain only a code and identifiers (not names, notes or dates).
def finding(code, *refs):
    return (code, *map(str, refs))


class PublicationIntegrityError(ValueError):
    """Falha de validação; o gerador não deve escrever uma saída."""
    def __init__(self, findings):
        self.findings = tuple(sorted(set(findings)))
        counts = Counter(f[0] for f in self.findings)
        summary = "; ".join(f"{MESSAGES.get(code, code)} ({n})" for code, n in sorted(counts.items()))
        super().__init__(f"Publicação bloqueada: {len(self.findings)} pendência(s). {summary} "
                         "Revise no GEDCOM mestre; nenhum vínculo foi corrigido automaticamente.")

    def report(self):
        # Private/local report: identifiers may correspond to protected records.
        return "\n".join(f"{code}: {', '.join(refs)} — {MESSAGES.get(code, code)}"
                         for code, *refs in self.findings)


def catalog_findings(db):
    """Return deterministic structural findings, without mutating the input."""
    if not isinstance(db, dict) or not isinstance(db.get("individuals"), dict):
        return {finding("CATALOGO")}
    people = db["individuals"]
    aliases = db.get("legacyIds", {})
    meta = db.get("meta", {})
    errors = set()
    if (not isinstance(meta, dict) or meta.get("rootId") != "0" or "0" not in people
            or meta.get("totalIndividuals") != len(people)):
        errors.add(finding("CATALOGO"))
    if not isinstance(aliases, dict):
        errors.add(finding("CATALOGO", "legacyIds"))
    else:
        for alias, target in aliases.items():
            if not isinstance(target, str) or target not in people or alias in people:
                errors.add(finding("ALIAS", alias))
    # Normalize only structurally valid references for the following graph checks.
    parents, children, spouses = {}, {}, {}
    for ident, p in people.items():
        if not isinstance(p, dict):
            errors.add(finding("CATALOGO", ident))
            p = {}
        if p.get("id") != ident:
            errors.add(finding("ID", ident))
        if p.get("deathRecorded") is not True or p.get("isLiving") is not False:
            errors.add(finding("PRIVACIDADE", ident))
        pair = []
        for role in ("fatherId", "motherId"):
            ref = p.get(role)
            if ref is None:
                continue
            if not isinstance(ref, str) or ref not in people:
                errors.add(finding("REFERENCIA", ident, role))
            else:
                pair.append(ref)
        if len(pair) == 2 and pair[0] == pair[1]:
            errors.add(finding("DUPLO_PAPEL", ident, pair[0]))
        parents[ident] = set(pair)
        for field, edges in (("childrenIds", children), ("spouseIds", spouses)):
            values = p.get(field, [])
            edges[ident] = set()
            if not isinstance(values, list):
                errors.add(finding("CATALOGO", ident, field))
                continue
            for ref in values:
                if not isinstance(ref, str) or ref not in people:
                    errors.add(finding("REFERENCIA", ident, field))
                elif ref in edges[ident]:
                    errors.add(finding("CATALOGO", ident, field, ref))
                else:
                    edges[ident].add(ref)
        if ident in parents[ident] | children[ident] | spouses[ident]:
            errors.add(finding("AUTO_VINCULO", ident))
    for ident in people:
        for parent in parents[ident]:
            if ident not in children[parent]:
                errors.add(finding("RECIPROCIDADE_PAI", parent, ident))
            if parent in spouses[ident] or ident in spouses[parent]:
                errors.add(finding("PARENTESCO_CONJUGAL", parent, ident))
        for child in children[ident]:
            if ident not in parents[child]:
                errors.add(finding("ORIGEM_DIVERGENTE", ident, child))
        for spouse in spouses[ident]:
            if ident not in spouses[spouse]:
                errors.add(finding("RECIPROCIDADE_CONJUGE", ident, spouse))
    # Kahn: linear and iterative, so deep pedigrees do not exhaust recursion.
    # Include both representations to detect cycles concealed by a conflicting origin.
    outgoing = {ident: set(children[ident]) for ident in people}
    for child, refs in parents.items():
        for parent in refs:
            outgoing[parent].add(child)
    indegree = dict.fromkeys(people, 0)
    for refs in outgoing.values():
        for child in refs:
            indegree[child] += 1
    queue = deque(ident for ident, degree in indegree.items() if degree == 0)
    while queue:
        parent = queue.popleft()
        for child in outgoing[parent]:
            indegree[child] -= 1
            if indegree[child] == 0:
                queue.append(child)
    for ident, degree in indegree.items():
        if degree:
            errors.add(finding("CICLO", ident))
    return errors


def require_catalog(db):
    issues = catalog_findings(db)
    if issues:
        raise PublicationIntegrityError(issues)
    return db


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("catalogo", type=Path)
    parser.add_argument("--detalhes", action="store_true", help="Mostra IDs públicos; sem nomes.")
    parser.add_argument("--referencia", type=Path,
                        help="Aceita alertas históricos apenas se o catálogo for idêntico byte a byte.")
    args = parser.parse_args()
    raw = args.catalogo.read_bytes()
    issues = catalog_findings(json.loads(raw))
    if not issues:
        print("Catálogo: nenhuma pendência estrutural detectada.")
        return 0
    error = PublicationIntegrityError(issues)
    print(error)
    if args.detalhes:
        print(error.report())
    if args.referencia and raw == args.referencia.read_bytes():
        print("Catálogo inalterado: pendências históricas preservadas para revisão. "
              "Esta exceção não autoriza gerar/publicar um novo catálogo.")
        return 0
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
