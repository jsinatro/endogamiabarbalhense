#!/usr/bin/env python3
"""Backup local verificável de um GEDCOM privado; nunca envia ou sobrescreve."""
import argparse
import datetime
import hashlib
import json
import os
from pathlib import Path
import shutil
import tempfile

REPO = Path(__file__).resolve().parent
DATA = "mestre.ged"
MANIFEST = "manifesto.json"


def outside_git(value):
    path = Path(value).expanduser().resolve()
    for part in (path, *path.parents):
        if part == REPO or (part / ".git").exists():
            raise ValueError("Use uma pasta privada fora de qualquer repositório Git.")
    return path


def digest(path):
    h = hashlib.sha256()
    size = 0
    with path.open("rb") as file:
        while True:
            block = file.read(1024 * 1024)
            if not block:
                break
            h.update(block)
            size += len(block)
    return h.hexdigest(), size


def copy_new(source, target):
    # Exclusive creation, not a replacement. Minimum local OS permissions.
    with source.open("rb") as original:
        fd = os.open(target, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        with os.fdopen(fd, "wb") as output:
            shutil.copyfileobj(original, output, 1024 * 1024)
            output.flush()
            os.fsync(output.fileno())


def create_backup(source, destination):
    source, destination = outside_git(source), outside_git(destination)
    if not source.is_file() or source.suffix.lower() not in (".ged", ".gedcom"):
        raise ValueError("Selecione um GEDCOM (.ged ou .gedcom) privado existente.")
    if not destination.is_dir():
        raise ValueError("Selecione uma pasta privada de backup já existente.")
    now = datetime.datetime.now().astimezone()
    folder = Path(tempfile.mkdtemp(prefix="endogamia-mestre-"+now.strftime("%Y%m%d-%H%M%S")+"-", dir=destination))
    previous = digest(source)
    copy_new(source, folder / DATA)
    copied = digest(folder / DATA)
    if previous != copied or digest(source) != copied:
        raise ValueError("O mestre mudou durante a cópia ou os hashes divergem. Backup incompleto; repita com o Atlas fechado.")
    metadata = {"format": 1, "source_file": source.name, "source_path": str(source),
                "created_at": now.isoformat(), "sha256": copied[0], "bytes": copied[1]}
    fd = os.open(folder / MANIFEST, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(fd, "w", encoding="utf-8") as output:
        json.dump(metadata, output, ensure_ascii=False, indent=2)
        output.flush()
        os.fsync(output.fileno())
    verify_backup(folder)
    return folder


def verify_backup(folder):
    folder = outside_git(folder)
    if (folder / DATA).is_symlink() or (folder / MANIFEST).is_symlink():
        raise ValueError("Backup não pode conter arquivos de referência simbólica.")
    meta = json.loads((folder / MANIFEST).read_text(encoding="utf-8"))
    if not isinstance(meta, dict) or meta.get("format") != 1 or digest(folder / DATA) != (meta.get("sha256"), meta.get("bytes")):
        raise ValueError("Backup inválido: conteúdo, tamanho ou SHA-256 divergente.")
    return meta


def restore_backup(folder, target):
    if Path(target).expanduser().is_symlink():
        raise ValueError("O destino não pode ser um link simbólico.")
    folder, target = outside_git(folder), outside_git(target)
    if target.suffix.lower() not in (".ged", ".gedcom") or not target.parent.is_dir():
        raise ValueError("Informe um novo arquivo GEDCOM em uma pasta privada existente.")
    meta = verify_backup(folder)
    if target.exists():
        raise FileExistsError("O destino já existe; não será sobrescrito.")
    copy_new(folder / DATA, target)
    if digest(target) != (meta["sha256"], meta["bytes"]):
        raise ValueError("A cópia restaurada não passou na verificação; não use esse arquivo.")
    return meta


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    create = commands.add_parser("criar")
    create.add_argument("mestre")
    create.add_argument("pasta_privada")
    verify = commands.add_parser("verificar")
    verify.add_argument("backup")
    restore = commands.add_parser("restaurar")
    restore.add_argument("backup")
    restore.add_argument("novo_gedcom")
    args = parser.parse_args()
    try:
        if args.command == "criar":
            path = create_backup(args.mestre, args.pasta_privada)
            meta = verify_backup(path)
            print("Backup privado verificado:", path)
        elif args.command == "verificar":
            meta = verify_backup(args.backup)
            print("Backup íntegro.")
        else:
            meta = restore_backup(args.backup, args.novo_gedcom)
            print("Restauração verificada; nenhum arquivo existente substituído.")
        print("SHA-256:", meta["sha256"], "| Bytes:", meta["bytes"])
    except (OSError, ValueError, TypeError) as exc:
        parser.exit(1, f"Operação não concluída: {exc}\n")


if __name__ == "__main__":
    main()
