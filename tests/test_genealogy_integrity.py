"""Synthetic GEDCOM regression tests. No real people or filesystem publication."""
import copy
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from gerar_catalogo import build, PublicIdentityError
from validar_publicacao import PublicationIntegrityError, catalog_findings, genealogy_warnings

HEAD = "0 HEAD\n1 CHAR UTF-8\n"
ROOT = "0 @I1@ INDI\n1 NAME Pessoa /Central Fictícia/\n1 _FSFTID KZJS-B46\n1 DEAT Y\n"
TAIL = "0 TRLR\n"


def person(i, number=None, extra="", deceased=True):
    return (f"0 @I{i}@ INDI\n1 NAME Pessoa /Fictícia {i}/\n"
            + (f"1 REFN EXT.{number}\n" if number is not None else "")
            + ("1 DEAT Y\n" if deceased else "") + extra)


def family(i, husband=None, wife=None, child=None, extra=""):
    return (f"0 @F{i}@ FAM\n"
            + (f"1 HUSB @I{husband}@\n" if husband else "")
            + (f"1 WIFE @I{wife}@\n" if wife else "")
            + (f"1 CHIL @I{child}@\n" if child else "") + extra)


def ged(*items):
    return HEAD + ROOT + "".join(items) + TAIL


class GenealogyIntegrity(unittest.TestCase):
    def blocked(self, source, code, previous=None):
        with self.assertRaises(PublicationIntegrityError) as ctx:
            build(source, previous)
        self.assertIn(code, {f[0] for f in ctx.exception.findings})

    def test_normal_family_and_reciprocity(self):
        db = build(ged(person(2, 2), person(3, 3), family(1, 1, 2, 3)))
        self.assertEqual(db["meta"]["totalFamilies"], 1)
        self.assertEqual(db["individuals"]["0"]["spouseIds"], ["EB-EXT-2"])
        self.assertEqual(db["individuals"]["EB-EXT-3"]["fatherId"], "0")
        self.assertEqual(db["individuals"]["EB-EXT-3"]["motherId"], "EB-EXT-2")
        self.assertEqual(catalog_findings(db), set())

    def test_public_cycle(self):
        self.blocked(ged(person(2, 2), family(1, 1, child=2),
                         family(2, 2, child=1)), "CICLO")

    def test_duplicate_xref(self):
        self.blocked(ged(person(2, 2), person(2, 3)), "XREF_DUPLICADO")

    def test_duplicate_fs_with_distinct_book_ids(self):
        self.blocked(ged(person(2, 2, "1 _FSFTID ABCD-123\n"),
                         person(3, 3, "1 _FSFTID ABCD-123\n")), "IDENTIDADE_DUPLICADA")

    def test_duplicate_fs_via_shared_note_private_person(self):
        self.blocked(ged(person(2, 2, "1 _FSFTID ABCD-123\n"),
                         person(3, 3, "1 NOTE @N1@\n1 _LIVING Y\n"),
                         "0 @N1@ NOTE FamilySearch ID: abcd-123\n"), "IDENTIDADE_DUPLICADA")

    def test_duplicate_atlas_permanent_id(self):
        aid = "ATLAS-" + "A" * 32
        self.blocked(ged(person(2, 2, f"1 _ATLASID {aid}\n"),
                         person(3, 3, f"1 _ATLASID {aid}\n")), "IDENTIDADE_DUPLICADA")

    def test_duplicate_book_id(self):
        self.blocked(ged(person(2, 2), person(3, 2)), "IDENTIDADE_DUPLICADA")

    def test_conflicting_identity_on_same_individual(self):
        self.blocked(ged(person(2, 2, "1 _FSFTID ABCD-123\n1 _FSFTID ABCD-124\n")),
                     "IDENTIDADE_CONFLITANTE")

    def test_same_fs_repeated_on_same_record_allowed(self):
        db = build(ged(person(2, 2, "1 _FSFTID ABCD-123\n1 NOTE FamilySearch ID: ABCD-123\n")))
        self.assertEqual(db["individuals"]["EB-EXT-2"]["familySearchId"], "")
        self.assertNotIn("ABCD-123", db["legacyIds"])

    def test_duplicate_origin_rejected_without_inference(self):
        self.blocked(ged(person(2, 2), person(3, 3), family(1, 1, child=3),
                         family(2, 2, child=3)), "ORIGEM_DIVERGENTE")

    def test_parent_spouse_rejected(self):
        self.blocked(ged(person(2, 2), family(1, 1, child=2),
                         family(2, 1, 2)), "PARENTESCO_CONJUGAL")

    def test_restricted_family_cannot_produce_relationship(self):
        self.blocked(ged(person(2, 2), family(1, 1, 2, extra="1 RESN confidential\n")),
                     "FAMILIA_RESTRITA")

    def test_restricted_family_with_no_public_relation(self):
        db = build(ged(person(2, 2, "1 _LIVING Y\n"), family(1, 1, 2, extra="1 RESN confidential\n")))
        self.assertEqual(list(db["individuals"]), ["0"])
        self.assertEqual(db["meta"]["totalFamilies"], 0)

    def test_restricted_event(self):
        self.blocked(ged(person(2, 2, "1 BIRT\n2 DATE 1 JAN 1880\n2 RESN confidential\n")),
                     "CAMPO_RESTRITO")

    def test_restricted_family_pointer(self):
        self.blocked(ged(person(2, 2, "1 FAMC @F1@\n2 RESN privacy\n"),
                         family(1, 1, child=2)), "CAMPO_RESTRITO")

    def test_dangling_family_pointer(self):
        self.blocked(ged(family(1, 1, child=9)), "FAMILIA_INVALIDA")

    def test_self_parent(self):
        self.blocked(ged(family(1, 1, child=1)), "FAMILIA_INVALIDA")

    def test_repeated_partners(self):
        self.blocked(ged(person(2, 2), family(1, 1, extra="1 HUSB @I2@\n")), "FAMILIA_INVALIDA")

    def test_explicit_origin_pointer_must_match_family(self):
        self.blocked(ged(person(2, 2, "1 FAMC @F99@\n")), "FAMILIA_PONTEIRO")
        self.blocked(ged(person(2, 2, "1 FAMC @F1@\n"), family(1, 1, 2)), "FAMILIA_PONTEIRO")

    def test_explicit_spouse_pointer_must_match_family(self):
        self.blocked(ged(person(2, 2, "1 FAMS @F1@\n"), family(1, 1, child=2)), "FAMILIA_PONTEIRO")

    def test_non_birth_or_disputed_origin_not_reduced_to_untyped_parent(self):
        for qualifier in ("2 PEDI adopted\n", "2 PEDI foster\n", "2 STAT challenged\n", "2 STAT disproven\n"):
            with self.subTest(qualifier=qualifier):
                self.blocked(ged(person(2, 2, "1 FAMC @F1@\n"+qualifier),
                                 family(1, 1, child=2)), "ORIGEM_QUALIFICADA")
        db=build(ged(person(2, 2, "1 FAMC @F1@\n2 PEDI birth\n2 STAT proven\n"), family(1, 1, child=2)))
        self.assertEqual(db["individuals"]["EB-EXT-2"]["fatherId"],"0")

    def test_duplicate_child_pointer_rejected(self):
        self.blocked(ged(person(2, 2), family(1, 1, child=2, extra="1 CHIL @I2@\n")), "FAMILIA_INVALIDA")

    def test_private_id_cannot_be_new_public_url(self):
        for id_tag in ("1 _FSFTID ABCD-123\n", "1 _ATLASID ATLAS-"+"A"*32+"\n"):
            with self.subTest(id_tag=id_tag), self.assertRaises(PublicIdentityError):
                build(ged(person(2, extra=id_tag)))

    def test_existing_legacy_id_still_resolves(self):
        # Reconstruct the outcome of a previous, pre-guard publication.
        old = build(ged(person(2, 2)))
        p = old["individuals"].pop("EB-EXT-2")
        p.update(id="ABCD-123", bookId="", familySearchId="ABCD-123")
        old["individuals"]["ABCD-123"] = p
        db = build(ged(person(2, extra="1 _FSFTID ABCD-123\n")), old)
        self.assertEqual(db["individuals"]["ABCD-123"]["familySearchId"], "ABCD-123")

    def test_new_number_and_private_id_keeps_private_key_out(self):
        db = build(ged(person(2, 2, "1 _FSFTID ABCD-123\n1 _ATLASID ATLAS-"+"A"*32+"\n")))
        self.assertIn("EB-EXT-2", db["individuals"])
        self.assertNotIn("ABCD-123", repr(db))
        self.assertNotIn("ATLAS-"+"A"*32, repr(db))

    def test_public_audit_read_only_and_bad_refs(self):
        db = build(ged(person(2, 2), family(1, 1, child=2)))
        db["individuals"]["EB-EXT-2"]["fatherId"] = None
        db["individuals"]["0"]["spouseIds"] = ["INEXISTENTE"]
        before = copy.deepcopy(db)
        errors = catalog_findings(db)
        self.assertIn(("ORIGEM_DIVERGENTE", "0", "EB-EXT-2"), errors)
        self.assertIn(("REFERENCIA", "0", "spouseIds"), errors)
        self.assertEqual(db, before)

    def test_historical_baseline_only_allows_identical_catalog(self):
        db = build(ged(person(2, 2), family(1, 1, child=2)))
        db["individuals"]["EB-EXT-2"]["fatherId"] = None
        with tempfile.TemporaryDirectory() as directory:
            base, candidate = Path(directory)/"base.json", Path(directory)/"candidate.json"
            base.write_text(json.dumps(db))
            candidate.write_bytes(base.read_bytes())
            command = [sys.executable, str(Path(__file__).resolve().parents[1]/"validar_publicacao.py"),
                       str(candidate), "--referencia", str(base)]
            self.assertEqual(subprocess.run(command,capture_output=True).returncode, 0)
            candidate.write_text(json.dumps(db,indent=2))
            self.assertNotEqual(subprocess.run(command,capture_output=True).returncode, 0)

    def test_read_only_cli_does_not_write_a_catalog(self):
        with tempfile.TemporaryDirectory() as directory:
            src = Path(directory)/"ficticio.ged"
            src.write_text(ged(person(2, 2)))
            command = [sys.executable, str(Path(__file__).resolve().parents[1]/"gerar_catalogo.py")]
            result = subprocess.run(command+[str(src), "--somente-validar"],
                                    capture_output=True, text=True)
            self.assertEqual(result.returncode, 0, result.stderr)
            self.assertEqual(list(Path(directory).iterdir()), [src])
            before = src.read_bytes()
            result = subprocess.run(command+[str(src), str(src)], capture_output=True, text=True)
            self.assertNotEqual(result.returncode, 0)
            self.assertEqual(src.read_bytes(), before)

    def test_cli_failed_build_leaves_output_untouched(self):
        with tempfile.TemporaryDirectory() as directory:
            src, out = Path(directory)/"ficticio.ged", Path(directory)/"catalogo.json"
            src.write_text(ged(person(2, 2), family(1, 1, child=2), family(2, 2, child=1)))
            out.write_text("original")
            result = subprocess.run([sys.executable, str(Path(__file__).resolve().parents[1]/"gerar_catalogo.py"),
                                     str(src), str(out)], capture_output=True, text=True)
            self.assertNotEqual(result.returncode, 0)
            self.assertIn("CICLO", result.stderr)
            self.assertEqual(out.read_text(), "original")


class GenealogyWarnings(unittest.TestCase):
    def setUp(self):
        self.db = build(ged(person(2, 2), person(3, 3), person(4, 4),
                            family(1, 1, 2, 3, "1 CHIL @I4@\n")))
        self.people = self.db["individuals"]
        self.parent = self.people["0"]
        self.child = self.people["EB-EXT-3"]

    def cli(self, *flags):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "test.json"
            path.write_text(json.dumps(self.db))
            command = [sys.executable, str(Path(__file__).resolve().parents[1] /
                                           "validar_publicacao.py"), str(path)]
            result = subprocess.run(command + list(flags), capture_output=True, text=True)
            self.assertEqual(json.loads(path.read_text()), self.db)
            return result.returncode, result.stdout

    def test_spouse_parent_both_directions_and_structural_guard(self):
        for role in ("fatherId", "motherId"):
            parent = self.child[role]
            with self.subTest(role=role):
                self.child["spouseIds"] = [parent]
                self.people[parent]["spouseIds"].append(self.child["id"])
                expected = {("PARENTESCO_CONJUGAL", parent, self.child["id"])}
                self.assertEqual(genealogy_warnings(self.db), expected)
                self.assertEqual(catalog_findings(self.db), expected)
                self.assertEqual(self.cli()[0], 0)
                self.assertEqual(self.cli("--estrito")[0], 1)
                with tempfile.TemporaryDirectory() as directory:
                    base = Path(directory) / "base.json"
                    base.write_text(json.dumps(self.db, indent=2))
                    self.assertEqual(self.cli("--referencia", str(base))[0], 1)
                self.child[role] = None
                self.assertEqual(genealogy_warnings(self.db), expected)
                self.assertEqual(self.cli()[0], 1)  # origem divergente
                self.child[role] = parent
                self.people[parent]["spouseIds"].pop()

    def test_collective_threshold_and_labels(self):
        self.parent["childrenIds"] = list(map(str, range(1, 10)))
        self.assertFalse(genealogy_warnings(self.db))
        self.parent["childrenIds"].append("10")
        self.assertEqual(genealogy_warnings(self.db), {("PESSOA_COLETIVA", "0")})
        for field, value in (("place", "Vila"), ("birthYear", 1800), ("deathDate", "ABT 1900")):
            old = self.parent[field]
            self.parent[field] = value
            self.assertFalse(genealogy_warnings(self.db))
            self.parent[field] = old
        self.parent["childrenIds"] = []
        self.parent["name"] = "Fictícios do Norte"
        self.assertFalse(genealogy_warnings(self.db))
        self.child["name"] = "Fictícios do Sul"
        self.assertEqual(len(genealogy_warnings(self.db)), 2)

    def test_parent_age(self):
        self.parent.update(birthDate="2 MAY 1800")
        for value, flagged in (("2 MAY 1813", False), ("1 MAY 1813", True),
                               ("ABT 1812", True), ("1800", True), ("1799", True),
                               ("BEF 1800", False), ("", False)):
            self.child.update(birthDate=value)
            self.assertEqual(bool(genealogy_warnings(self.db)), flagged, value)

    def test_lifespan_and_cli(self):
        self.parent.update(birthYear=1800, deathYear=1910)
        self.assertFalse(genealogy_warnings(self.db))
        self.assertEqual(self.cli("--estrito")[0], 0)
        self.parent.update(deathYear=1911)
        before = copy.deepcopy(self.db)
        self.assertEqual(genealogy_warnings(self.db), {("LONGEVIDADE", "0")})
        self.assertEqual(before, self.db)
        code, output = self.cli("--detalhes")
        self.assertEqual(code, 0)
        self.assertIn("LONGEVIDADE: 0", output)
        self.assertNotIn(self.parent["name"], output)
        self.assertEqual(self.cli("--estrito")[0], 1)
        with tempfile.TemporaryDirectory() as directory:
            ref = Path(directory) / "base.json"
            ref.write_text(json.dumps(self.db))
            self.assertEqual(self.cli("--referencia", str(ref))[0], 0)
            self.assertEqual(self.cli("--referencia", str(ref), "--estrito")[0], 1)

    def test_possible_twins_require_two_parents_and_full_valid_date(self):
        other = self.people["EB-EXT-4"]
        self.child.update(name="Nome Fictício", birthDate="9 JAN 1880")
        other.update(name="nome  FICTÍCIO", birthDate="09 jan 1880")
        self.assertEqual(genealogy_warnings(self.db),
                         {("POSSIVEL_DUPLICATA", "EB-EXT-3", "EB-EXT-4")})
        for value in ("1880", "JAN 1880", "ABT 1880", "31 FEB 1880", "8 JAN 1880"):
            other["birthDate"] = value
            self.assertFalse(genealogy_warnings(self.db))
        other["birthDate"] = self.child["birthDate"]
        other["motherId"] = self.child["motherId"] = None
        self.assertFalse(genealogy_warnings(self.db))


if __name__ == "__main__":
    unittest.main()
