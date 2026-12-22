import unittest

from gerar_catalogo import build, PublicIdentityError
from preparar_gedcom_publico import sanitize


MASTER = """0 HEAD
1 CHAR UTF-8
0 @I1@ INDI
1 NAME Capitão Reinaldo /Alves de Sousa/
1 SEX M
1 REFN 1
1 _FSFTID KZJS-B46
1 DEAT Y
1 NOTE @N1@
1 SOUR @S1@
1 OBJE @M1@
1 EMAIL privado@example.invalid
1 PHON 0000000000
1 FAMS @F1@
0 @I2@ INDI
1 NAME Maria /Moreira/
1 SEX F
1 REFN 2
1 DEAT Y
1 FAMS @F1@
0 @I3@ INDI
1 NAME Pessoa /Viva/
1 _LIVING Y
1 FAMC @F1@
0 @F1@ FAM
1 HUSB @I1@
1 WIFE @I2@
1 CHIL @I3@
1 MARR
2 DATE 1860
1 DIV Y
2 DATE 1882
0 @N1@ NOTE endereço e informação privada
0 @S1@ SOUR documento privado
0 TRLR
"""


class PublicGedcomPreparationTests(unittest.TestCase):
    def test_sanitized_gedcom_reproduces_catalog_and_removes_private_content(self):
        previous = build(MASTER, {})
        sanitized, rebuilt = sanitize(MASTER, previous)

        self.assertEqual(rebuilt, previous)
        self.assertIn("@I1@ INDI", sanitized)
        self.assertIn("@I2@ INDI", sanitized)
        self.assertIn("@F1@ FAM", sanitized)
        self.assertNotIn("@I3@", sanitized)
        self.assertNotIn("@N1@", sanitized)
        self.assertNotIn("@S1@", sanitized)
        self.assertNotIn("@M1@", sanitized)
        self.assertNotIn("privado@example.invalid", sanitized)
        self.assertNotIn("0000000000", sanitized)
        self.assertNotIn("endereço e informação privada", sanitized)
        self.assertNotIn("documento privado", sanitized)
        self.assertNotIn("Pessoa /Viva/", sanitized)
        self.assertNotIn("1882", sanitized)


    def test_rejects_contact_and_street_address_embedded_in_public_fields(self):
        previous = build(MASTER, {})
        email_source = MASTER.replace(
            "1 NAME Maria /Moreira/",
            "1 NAME Maria /Moreira/\\n1 NICK maria@example.invalid",
        )
        phone_source = MASTER.replace(
            "1 NAME Maria /Moreira/",
            "1 NAME Maria /Moreira/\\n1 NICK Telefone 88 99999-9999",
        )
        address_source = MASTER.replace(
            "1 NAME Maria /Moreira/",
            "1 NAME Maria /Moreira/\\n1 BIRT\\n2 PLAC Rua das Flores, 123, Barbalha",
        )

        with self.assertRaisesRegex(ValueError, "e-mail"):
            sanitize(email_source, previous)
        with self.assertRaisesRegex(ValueError, "telefone"):
            sanitize(phone_source, previous)
        with self.assertRaisesRegex(ValueError, "endereço"):
            sanitize(address_source, previous)

    def test_eligible_person_without_permanent_identity_is_rejected(self):
        source = """0 HEAD
1 CHAR UTF-8
0 @I1@ INDI
1 NAME Capitão Reinaldo /Alves de Sousa/
1 _FSFTID KZJS-B46
1 DEAT Y
0 @I2@ INDI
1 NAME Pessoa /Sem ID/
1 DEAT Y
0 TRLR
"""
        with self.assertRaises(PublicIdentityError):
            sanitize(source, {})


if __name__ == "__main__":
    unittest.main()
