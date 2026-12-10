"""Gera a cópia pública do JSON convertido do GEDCOM. Use destinos distintos."""
import argparse
import json
from datetime import date
from pathlib import Path

def exportar(original, destino):
    if original.resolve() == destino.resolve():
        raise ValueError("Escolha um destino distinto do arquivo mestre.")
    data = json.loads(original.read_text(encoding="utf-8"))
    for pessoa in data["individuals"].values():
        ano = pessoa.get("birthYear")
        privada = pessoa.get("isLiving") is True or (
            pessoa.get("isLiving") is not False and not pessoa.get("deathYear")
            and (not ano or int(ano) >= date.today().year - 110))
        if privada:
            vinculos = {k: pessoa[k] for k in (
                "id", "fatherId", "motherId", "spouseIds", "childrenIds", "generation"
            ) if k in pessoa}
            pessoa.clear()
            pessoa.update(vinculos, name="Pessoa protegida", isLiving=True)
    destino.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("original", type=Path)
    parser.add_argument("destino", type=Path)
    args = parser.parse_args()
    exportar(args.original, args.destino)
