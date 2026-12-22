import unittest

from gerar_catalogo import build
from preparar_gedcom_publico import sanitize
from processar_gedcom_publico import validate_public_source


MASTER = """0 HEAD
1 CHAR UTF-8
0 @I1@ INDI
1 NAME Capitão Reinaldo /Alves de Sousa/
1 REFN 1
1 _FSFTID KZJS-B46
1 DEAT Y
0 @I2@ INDI
1 NAME Maria /Moreira/
1 REFN 2
1 DEAT Y
0 TRLR
"""


class PublicGedcomValidationTests(unittest.TestCase):
    def test_rejects_new_private_familysearch_id_even_if_catalog_hides_it(self):
        previous = build(MASTER, {})
        sanitized, _ = sanitize(MASTER, previous)
        injected = sanitized.replace("1 REFN 2\n", "1 REFN 2\n1 _FSFTID AB123-456\n")
        candidate = build(injected, previous)

        with self.assertRaisesRegex(ValueError, "ID FamilySearch"):
            validate_public_source(injected, candidate, previous)

    def test_accepts_sanitized_source_and_catalog_match(self):
        previous = build(MASTER, {})
        sanitized, _ = sanitize(MASTER, previous)
        candidate = build(sanitized, previous)

        validate_public_source(sanitized, candidate, previous)


if __name__ == "__main__":
    unittest.main()
