"""Publicação local em uma única revisão Git, sem tocar no mestre ou no índice.

O rascunho contém apenas saídas públicas já selecionadas. Não é uma branch
remota: a ref local permite retomar a revisão depois de fechar o atualizador.
"""
from collections import Counter
import json
import os
from pathlib import Path
import re
import subprocess
from tempfile import TemporaryDirectory

from validar_publicacao import PublicationIntegrityError, transition_findings, parse_catalog

DRAFT = "refs/endogamia/publicacao-pendente"
MAIN = "refs/heads/main"
CATALOG = "data/catalogo-publico.json"
MANIFEST = "seo-manifest.json"
FIXED = {"biografias.md", "galeria/indice.json", CATALOG, MANIFEST,
         "sitemap.xml", "blog/rss.xml", "metodologia.html"}
NEW_PATH = re.compile(
    r"(?:pessoas/[A-Za-z0-9-]+/index\.html|blog/[a-z0-9]+(?:-[a-z0-9]+)*/index\.html"
    r"|blog/posts/[a-z0-9]+(?:-[a-z0-9]+)*\.md"
    r"|galeria/(?:blog/)?[A-Za-z0-9][A-Za-z0-9-]*\.webp)"
)
SEO_DELETE = re.compile(
    r"(?:pessoas/[A-Za-z0-9-]+|josefa-alves-de-sousa|reinaldo-severino-de-sousa"
    r"|severo-de-sousa-lima-mestre-sousa)/index\.html|api/pessoas/[A-Za-z0-9-]+\.json"
)
SEO_ROUTE = re.compile(r"(?:[A-Za-z0-9-]+/)+index\.html")


class TransactionError(ValueError):
    pass


def inspect_transition(before, after):
    """Never allow a new inconsistent projection or recycled public aliases."""
    if before == after:
        return 0
    old, new = parse_catalog(before), parse_catalog(after)
    errors = transition_findings(old, new)
    if errors:
        raise PublicationIntegrityError(errors)
    return len(set(old["individuals"])-set(new["individuals"]))


class PublicationTransaction:
    def __init__(self, base):
        self.base = Path(base).resolve()

    def _run(self, *args, data=None, index=None, check=True):
        # Avoid inheriting an alternate index or repository from the calling shell.
        env = os.environ.copy()
        for key in ("GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE", "GIT_COMMON_DIR",
                    "GIT_OBJECT_DIRECTORY", "GIT_ALTERNATE_OBJECT_DIRECTORIES"):
            env.pop(key, None)
        if index is not None:
            env["GIT_INDEX_FILE"] = str(index)
        return subprocess.run(["git", "-C", str(self.base), *args], input=data,
                              capture_output=True, env=env, check=check)

    def _git(self, *args, **kw):
        return self._run(*args, **kw).stdout.decode("utf-8").strip()

    def head(self):
        return self._git("rev-parse", "HEAD")

    def draft(self):
        r = self._run("rev-parse", "--verify", "--quiet", DRAFT, check=False)
        if r.returncode == 1:
            return None
        r.check_returncode()
        return r.stdout.decode().strip()

    def _clean(self):
        if self._git("branch", "--show-current") != "main":
            raise TransactionError("Use a branch main do atualizador oficial.")
        if self._git("status", "--porcelain", "--untracked-files=all"):
            raise TransactionError("Há alterações locais. Preserve-as e revise-as antes de publicar.")

    def _blob(self, revision, path):
        return self._run("show", f"{revision}:{path}").stdout

    def _manifest(self, revision):
        items = json.loads(self._blob(revision, MANIFEST))
        if not isinstance(items, list) or any(not isinstance(p, str) for p in items):
            raise TransactionError("Manifesto SEO inválido.")
        return set(items)

    def _path(self, key):
        p = Path(key)
        if not p.is_absolute():
            p = self.base/p
        try:
            rel = p.relative_to(self.base)
        except ValueError as exc:
            raise TransactionError("Arquivo fora da pasta oficial.") from exc
        # Reject symbolic path components and lexical traversal, even for new files.
        if not rel.parts or ".." in rel.parts or p.resolve() != p:
            raise TransactionError("Caminho de publicação não autorizado.")
        return rel.as_posix()

    @staticmethod
    def _allowed(path, prior):
        if path.startswith(("nta/", "docs/", "private/", "privado/", ".git/")):
            return False
        return (path in FIXED or NEW_PATH.fullmatch(path)
                or (path in prior and SEO_ROUTE.fullmatch(path)))

    def _validate_paths(self, changes, prior, following):
        for path, content in changes.items():
            if not self._allowed(path, prior):
                raise TransactionError(f"Arquivo fora do escopo de publicação: {path}")
            if content is None:
                if path not in prior or path in following or not SEO_DELETE.fullmatch(path):
                    raise TransactionError("Retirada de arquivo original ou não gerenciado proibida.")
            elif not isinstance(content, bytes):
                raise TransactionError("Conteúdo de publicação inválido.")
            elif path.endswith(".webp") and not (content[:4] == b"RIFF" and content[8:12] == b"WEBP"):
                raise TransactionError("Fotografia não convertida para WebP.")

    def _read_delta(self, parent, candidate):
        # Disable rename heuristics; each deletion and addition must be reviewed.
        raw = self._run("diff", "--no-renames", "--name-status", "-z", parent, candidate).stdout
        parts = raw.decode("utf-8").split("\0")
        if parts[-1] != "" or (len(parts)-1) % 2:
            raise TransactionError("Diferenças Git não reconhecidas.")
        changes = {}
        statuses = {}
        for i in range(0, len(parts)-1, 2):
            status, path = parts[i:i+2]
            if status not in ("A", "M", "D") or self._path(path) != path:
                raise TransactionError("Tipo ou caminho de alteração não autorizado.")
            if status != "D":
                mode = self._git("ls-tree", candidate, "--", path).split(" ", 1)[0]
                if mode != "100644":
                    raise TransactionError("Modo de arquivo não autorizado.")
            changes[path] = None if status == "D" else self._blob(candidate, path)
            statuses[path] = status
        return changes, statuses

    def review(self, candidate=None):
        candidate = candidate or self.draft()
        if not candidate:
            raise TransactionError("Nenhum rascunho preparado.")
        parents = self._git("rev-list", "--parents", "-n", "1", candidate).split()
        if len(parents) != 2:
            raise TransactionError("Rascunho deve possuir exatamente uma revisão anterior.")
        parent = parents[1]
        changes, statuses = self._read_delta(parent, candidate)
        if not changes:
            raise TransactionError("Nenhuma alteração a publicar.")
        prior = self._manifest(parent)
        following = self._manifest(candidate)
        self._validate_paths(changes, prior, following)
        before = self._blob(parent, CATALOG)
        after = self._blob(candidate, CATALOG)
        withdrawn = inspect_transition(before, after)
        old, new = parse_catalog(before), parse_catalog(after)
        counts = Counter(statuses.values())
        op, np = old["individuals"], new["individuals"]
        def comparable(person):
            return {k:v for k,v in person.items() if k != "gedcomId"}
        return dict(base=parent, candidate=candidate, paths=statuses,
                    added=counts["A"], modified=counts["M"], deleted=counts["D"],
                    old_people=len(op), new_people=len(np),
                    new_records=len(set(np)-set(op)),
                    changed_records=sum(comparable(op[i]) != comparable(np[i]) for i in set(op)&set(np)),
                    old_families=old["meta"]["totalFamilies"], new_families=new["meta"]["totalFamilies"],
                    old_aliases=len(old.get("legacyIds", {})), new_aliases=len(new.get("legacyIds", {})),
                    withdrawn=withdrawn)

    def stage(self, changes, expected_head, *, allow_withdrawal=False):
        self._clean()
        if self.draft():
            raise TransactionError("Já existe uma publicação preparada. Conclua ou descarte-a.")
        if self.head() != expected_head:
            raise TransactionError("A revisão local mudou durante a preparação.")
        normalized = {self._path(path): content for path, content in changes.items()}
        prior = self._manifest(expected_head)
        following = prior
        if MANIFEST in normalized:
            following = set(json.loads(normalized[MANIFEST]))
        self._validate_paths(normalized, prior, following)
        before = self._blob(expected_head, CATALOG)
        after = normalized.get(CATALOG, before)
        if inspect_transition(before, after) and not allow_withdrawal:
            raise TransactionError("Retirada de fichas exige autorização explícita.")
        # Only content-addressed blobs are written. The real Git index and working
        # directory are never changed by preparation, even if a command fails.
        with TemporaryDirectory(prefix="endogamia-index-") as tmp:
            index = Path(tmp)/"index"
            self._git("read-tree", expected_head, index=index)
            for path, content in sorted(normalized.items()):
                if content is None:
                    self._git("update-index", "--force-remove", "--", path, index=index)
                else:
                    blob = self._git("hash-object", "-w", "--stdin", data=content)
                    self._git("update-index", "--add", "--cacheinfo", f"100644,{blob},{path}", index=index)
            tree = self._git("write-tree", index=index)
            if tree == self._git("rev-parse", expected_head+"^{tree}"):
                return None
            commit = self._git("commit-tree", tree, "-p", expected_head,
                               "-m", "Atualiza acervo Endogamia Barbalhense")
        review = self.review(commit)
        self._check_new_paths(review)
        self._clean()
        if self.head() != expected_head:
            raise TransactionError("A revisão local mudou; nenhum rascunho foi adotado.")
        self._git("update-ref", DRAFT, commit, "0"*len(commit))
        return review

    def _check_new_paths(self, review):
        # git status intentionally hides ignored files. Do not create a draft
        # or push if its new path would overwrite an ignored local original.
        for path, action in review["paths"].items():
            target = self.base/path
            if action == "A" and (target.exists() or target.is_symlink()):
                raise TransactionError("Um novo arquivo público conflita com um arquivo local.")

    def discard(self, candidate):
        # Compare-and-delete: never discard a different draft. No reset or clean.
        self._git("update-ref", "-d", DRAFT, candidate)

    def remote_head(self):
        # Do not trust a potentially stale tracking ref after a network error.
        output = self._git("ls-remote", "--exit-code", "origin", MAIN)
        fields = output.split()
        if len(fields) != 2 or fields[1] != MAIN:
            raise TransactionError("Não foi possível confirmar a revisão remota.")
        return fields[0]

    def publish(self, candidate, *, confirmed=False, withdrawal_confirmed=False,
                deletion_confirmed=False):
        if not confirmed:
            raise TransactionError("É necessária confirmação explícita antes de publicar.")
        if self.draft() != candidate:
            raise TransactionError("O rascunho revisado mudou.")
        review = self.review(candidate)
        if review["withdrawn"] and not withdrawal_confirmed:
            raise TransactionError("Confirme separadamente a retirada de fichas.")
        if review["deleted"] and not deletion_confirmed:
            raise TransactionError("Confirme separadamente a retirada de páginas derivadas.")
        self._clean()
        if self.head() not in (review["base"], candidate):
            raise TransactionError("A revisão local mudou; preserve o rascunho para revisão.")
        if self.head() == review["base"]:
            self._check_new_paths(review)
        remote = self.remote_head()
        if remote != candidate:
            if remote != review["base"] or self.head() != review["base"]:
                raise TransactionError("O GitHub mudou desde a preparação. Nenhum envio foi feito.")
            try:
                # One ref, one commit; no force, no tags and no push of the draft ref.
                self._git("push", "--no-follow-tags", "origin", f"{candidate}:{MAIN}")
            except subprocess.CalledProcessError:
                # Push may have succeeded although the response was lost.
                # Keep the local draft; allow retry only after remote verification.
                if self.remote_head() != candidate:
                    raise
            if self.remote_head() != candidate:
                raise TransactionError("Não foi possível confirmar o envio. Rascunho preservado.")
        # A confirmed server commit is never undone automatically. If the local
        # checkout changed or fails to fast-forward, the draft remains resumable.
        self._clean()
        if self.head() == review["base"]:
            self._git("merge", "--ff-only", "--no-overwrite-ignore", candidate)
        if self.head() != candidate:
            raise TransactionError("Envio confirmado; sincronização local pendente.")
        self._clean()
        self.discard(candidate)
        return review
