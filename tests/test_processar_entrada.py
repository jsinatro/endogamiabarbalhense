import json
import tempfile
import unittest
from datetime import date
from pathlib import Path
from unittest.mock import patch

import processar_entrada as entrada


class ProcessarEntradaTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.base = Path(self.temp.name)
        for folder in ("entrada/fotos", "entrada/historias", "entrada/blog",
                       "data", "galeria", "blog/posts"):
            (self.base / folder).mkdir(parents=True, exist_ok=True)
        (self.base / "data/catalogo-publico.json").write_text(
            json.dumps({
                "individuals": {
                    "EB-1": {"id": "EB-1", "name": "Pessoa Um"},
                    "EB-2": {"id": "EB-2", "name": "Pessoa Dois"},
                },
                "legacyIds": {"ANTIGO-1": "EB-1"},
            }),
            encoding="utf-8",
        )
        (self.base / "biografias.md").write_text("# Biografias\n", encoding="utf-8")
        (self.base / "galeria/indice.json").write_text("[]\n", encoding="utf-8")
        (self.base / "entrada/fotos/_EXEMPLO.txt").write_text("não processar", encoding="utf-8")
        (self.base / "entrada/historias/_EXEMPLO.md").write_text("não processar", encoding="utf-8")
        (self.base / "entrada/blog/_EXEMPLO.md").write_text("não processar", encoding="utf-8")
        self.seo = patch.object(entrada, "seo_changes", return_value={})
        self.seo.start()
        self.addCleanup(self.seo.stop)

    def tearDown(self):
        self.temp.cleanup()

    def test_historia_valida_e_recusas_ficam_na_entrada(self):
        ok = self.base / "entrada/historias/ANTIGO-1.md"
        nested = self.base / "entrada/historias/EB-2.md"
        unknown = self.base / "entrada/historias/NAO-PUBLICO.md"
        ok.write_text("História documentada da pessoa.", encoding="utf-8")
        nested.write_text("## ID: EB-1\nTexto que não pode criar outro bloco.", encoding="utf-8")
        unknown.write_text("Registro que não está no catálogo.", encoding="utf-8")

        report, changed = entrada.process(self.base)

        self.assertFalse(ok.exists())
        self.assertTrue(nested.exists())
        self.assertTrue(unknown.exists())
        self.assertIn("## ID: EB-1", (self.base / "biografias.md").read_text(encoding="utf-8"))
        self.assertIn("História: ANTIGO-1.md", report)
        self.assertIn("não pode conter outro título ## ID:", report)
        self.assertIn("ID não encontrado no catálogo público", report)
        self.assertIn("entrada/historias/ANTIGO-1.md", changed)
        self.assertTrue((self.base / "entrada/historias/_EXEMPLO.md").exists())

    def test_artigo_valido_e_modelo_ignorado(self):
        post = self.base / "entrada/blog/historia-da-familia.md"
        post.write_text(
            "---\n"
            "title: Uma história familiar\n"
            "description: Relato documental de exemplo.\n"
            "category: História de Barbalha\n"
            f"date: {date.today().isoformat()}\n"
            "---\n"
            "Texto editorial de teste.\n",
            encoding="utf-8",
        )

        report, changed = entrada.process(self.base)

        self.assertFalse(post.exists())
        saved = self.base / "blog/posts/historia-da-familia.md"
        self.assertTrue(saved.is_file())
        self.assertIn("Artigo: historia-da-familia.md", report)
        self.assertIn("blog/posts/historia-da-familia.md", changed)
        self.assertTrue((self.base / "entrada/blog/_EXEMPLO.md").exists())

    def test_foto_com_dois_ids_e_credito(self):
        try:
            from PIL import Image
        except ImportError:
            self.skipTest("Pillow não está instalado neste ambiente.")
        photo = self.base / "entrada/fotos/EB-1+EB-2--reuniao-familiar.jpg"
        Image.new("RGB", (80, 60), "white").save(photo, format="JPEG")
        (self.base / "entrada/fotos/creditos.txt").write_text(
            "EB-1+EB-2--reuniao-familiar.jpg = Acervo fictício de teste\n",
            encoding="utf-8",
        )

        report, changed = entrada.process(self.base)

        self.assertFalse(photo.exists())
        index = json.loads((self.base / "galeria/indice.json").read_text(encoding="utf-8"))
        self.assertEqual(index[0]["ids"], ["EB-1", "EB-2"])
        self.assertFalse(index[0]["portrait"])
        self.assertEqual(index[0]["credit"], "Acervo fictício de teste")
        self.assertTrue((self.base / "galeria" / index[0]["file"]).is_file())
        self.assertIn("Foto: EB-1+EB-2--reuniao-familiar.jpg", report)
        self.assertIn("galeria/" + index[0]["file"], changed)
        self.assertTrue((self.base / "entrada/fotos/_EXEMPLO.txt").exists())

    def test_foto_de_pessoa_nao_publica_e_recusada(self):
        photo = self.base / "entrada/fotos/NAO-PUBLICO--foto.jpg"
        photo.write_bytes(b"conteudo ficticio")
        report, _ = entrada.process(self.base)
        self.assertTrue(photo.exists())
        self.assertIn("ID não encontrado no catálogo público: NAO-PUBLICO", report)

    def test_foto_acima_de_20_mb_e_recusada_sem_ser_removida(self):
        photo = self.base / "entrada/fotos/EB-1--arquivo-grande.jpg"
        photo.write_bytes(b"x" * (entrada.MAX_PHOTO_BYTES + 1))
        report, _ = entrada.process(self.base)
        self.assertTrue(photo.exists())
        self.assertIn("A fotografia deve ter até 20 MB", report)

    def test_pasta_vazia_nao_altera_arquivos(self):
        report, changed = entrada.process(self.base)
        self.assertEqual(changed, [])
        self.assertIn("Processados com sucesso: 0", report)
        self.assertIn("Recusados: 0", report)


if __name__ == "__main__":
    unittest.main()
