"""Local bare-repository integration tests; never connect to GitHub or use real records."""
import copy
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from gerar_catalogo import build
from publicacao_transacional import PublicationTransaction, TransactionError, CATALOG, MANIFEST
from validar_publicacao import PublicationIntegrityError

SOURCE = ("0 HEAD\n1 CHAR UTF-8\n0 @I1@ INDI\n1 NAME Central /Fictícia/\n"
          "1 _FSFTID KZJS-B46\n1 DEAT Y\n0 @I2@ INDI\n1 NAME Pessoa /Fictícia/\n"
          "1 REFN EXT.2\n1 DEAT Y\n0 TRLR\n")
PAGE = "pessoas/EB-EXT-2/index.html"


def run(base,*args):
    return subprocess.run(["git","-C",str(base),*args],check=True,capture_output=True,text=True).stdout.strip()


def raw(value):
    return json.dumps(value,ensure_ascii=False).encode()


class TransactionTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root=Path(self.temp.name)
        self.remote=self.root/"remote.git"
        self.work=self.root/"work"
        self.remote.mkdir();self.work.mkdir()
        run(self.remote,"init","--bare","--initial-branch=main")
        run(self.work,"init","--initial-branch=main")
        run(self.work,"config","user.name","Teste local")
        run(self.work,"config","user.email","teste@example.invalid")
        run(self.work,"remote","add","origin",str(self.remote))
        self.db=build(SOURCE)
        self.write(CATALOG,raw(self.db))
        self.write(MANIFEST,raw([PAGE]))
        self.write(PAGE,b"pagina sintetica")
        self.write("biografias.md",b"texto original")
        self.write("galeria/indice.json",b"[]")
        self.write("sitemap.xml",b"original")
        run(self.work,"add",".")
        run(self.work,"commit","-m","Base ficticia")
        run(self.work,"push","origin","main")
        self.tx=PublicationTransaction(self.work)
        self.base=self.tx.head()

    def write(self,path,content):
        f=self.work/path;f.parent.mkdir(parents=True,exist_ok=True);f.write_bytes(content)

    def stage(self,changes=None):
        return self.tx.stage(changes or {"biografias.md":b"texto revisado","sitemap.xml":b"novo"},self.base)

    def assert_clean_base(self):
        self.assertEqual(self.tx.head(),self.base)
        self.assertEqual(run(self.work,"status","--porcelain"),"")
        self.assertEqual((self.work/"biografias.md").read_bytes(),b"texto original")

    def test_stage_resume_confirmation_and_single_commit(self):
        review=self.stage()
        self.assert_clean_base()
        self.assertEqual(self.tx.remote_head(),self.base)
        reopened=PublicationTransaction(self.work)
        self.assertEqual(reopened.review(),review)
        with self.assertRaises(TransactionError):
            reopened.publish(review["candidate"])
        self.assertEqual(reopened.remote_head(),self.base)
        reopened.publish(review["candidate"],confirmed=True)
        self.assertIsNone(reopened.draft())
        self.assertEqual(reopened.head(),review["candidate"])
        self.assertEqual(reopened.remote_head(),review["candidate"])
        self.assertEqual((self.work/"biografias.md").read_bytes(),b"texto revisado")
        self.assertEqual((self.work/"sitemap.xml").read_bytes(),b"novo")
        self.assertEqual(run(self.work,"rev-list","--count",self.base+"..HEAD"),"1")

    def test_discard_only_local_draft(self):
        review=self.stage()
        self.tx.discard(review["candidate"])
        self.assertIsNone(self.tx.draft())
        self.assert_clean_base()
        self.assertEqual(self.tx.remote_head(),self.base)

    def test_preparation_failure_preserves_worktree_and_index(self):
        original=self.tx._git
        def interrupted(*args,**kw):
            if args[0]=="write-tree":
                raise subprocess.CalledProcessError(1,args)
            return original(*args,**kw)
        with patch.object(self.tx,"_git",side_effect=interrupted),self.assertRaises(subprocess.CalledProcessError):
            self.stage()
        self.assertIsNone(self.tx.draft())
        self.assert_clean_base()
        self.assertEqual(self.tx.remote_head(),self.base)

    def test_dirty_or_staged_local_files_not_overwritten(self):
        self.write("biografias.md",b"edicao manual")
        run(self.work,"add","biografias.md")
        with self.assertRaises(TransactionError):
            self.stage()
        self.assertEqual(run(self.work,"diff","--cached","--name-only"),"biografias.md")
        self.assertEqual((self.work/"biografias.md").read_bytes(),b"edicao manual")

    def test_different_draft_and_stale_review_rejected(self):
        review=self.stage()
        with self.assertRaises(TransactionError):self.stage()
        with self.assertRaises(TransactionError):self.tx.publish(self.base,confirmed=True)
        self.assertEqual(self.tx.draft(),review["candidate"])

    def test_remote_advanced_blocks_publish_without_force(self):
        review=self.stage()
        other=self.root/"other"
        run(self.root,"clone",str(self.remote),str(other))
        run(other,"config","user.name","Teste B")
        run(other,"config","user.email","b@example.invalid")
        (other/"biografias.md").write_text("alteracao concorrente")
        run(other,"add",".");run(other,"commit","-m","Concorrente");run(other,"push","origin","main")
        latest=self.tx.remote_head()
        with self.assertRaises(TransactionError):self.tx.publish(review["candidate"],confirmed=True)
        self.assertEqual(self.tx.remote_head(),latest)
        self.assert_clean_base()
        self.assertEqual(self.tx.draft(),review["candidate"])

    def test_remote_hook_rejection_preserves_draft_for_retry(self):
        review=self.stage()
        hook=self.remote/"hooks/pre-receive"
        hook.write_text("#!/bin/sh\nexit 1\n");hook.chmod(0o755)
        with self.assertRaises(subprocess.CalledProcessError):
            self.tx.publish(review["candidate"],confirmed=True)
        self.assertEqual(self.tx.draft(),review["candidate"])
        self.assert_clean_base()
        self.assertEqual(self.tx.remote_head(),self.base)
        hook.unlink()
        self.tx.publish(review["candidate"],confirmed=True)
        self.assertIsNone(self.tx.draft())

    def test_lost_response_after_success_does_not_send_twice(self):
        review=self.stage()
        original=self.tx._git
        def lost(*args,**kw):
            value=original(*args,**kw)
            if args[0]=="push":raise subprocess.CalledProcessError(1,args)
            return value
        with patch.object(self.tx,"_git",side_effect=lost):
            self.tx.publish(review["candidate"],confirmed=True)
        self.assertEqual(self.tx.head(),review["candidate"])
        self.assertEqual(self.tx.remote_head(),review["candidate"])

    def test_remote_success_local_merge_failure_resumes_without_push(self):
        review=self.stage()
        original=self.tx._git
        def fail_merge(*args,**kw):
            if args[0]=="merge":raise subprocess.CalledProcessError(1,args)
            return original(*args,**kw)
        with patch.object(self.tx,"_git",side_effect=fail_merge),self.assertRaises(subprocess.CalledProcessError):
            self.tx.publish(review["candidate"],confirmed=True)
        self.assertEqual(self.tx.remote_head(),review["candidate"])
        self.assertEqual(self.tx.draft(),review["candidate"])
        self.assert_clean_base()
        def no_push(*args,**kw):
            if args[0]=="push":self.fail("A publicacao ja foi confirmada")
            return original(*args,**kw)
        with patch.object(self.tx,"_git",side_effect=no_push):
            self.tx.publish(review["candidate"],confirmed=True)
        self.assertEqual(self.tx.head(),review["candidate"])
        self.assertIsNone(self.tx.draft())

    def test_private_paths_and_original_deletions_denied(self):
        for path,content in [("mestre.ged",b"privado"),("nta/atlas/admin.js",b"outro"),
                             ("../externo",b"fora"),("biografias.md",None),
                             (PAGE,None),("galeria/foto.webp",b"not webp")]:
            with self.subTest(path=path),self.assertRaises(TransactionError):
                self.stage({path:content})
        self.assert_clean_base()
        self.assertIsNone(self.tx.draft())

    def test_withdrawal_and_generated_page_deletion_require_confirmation(self):
        protected=SOURCE.replace("1 REFN EXT.2\n1 DEAT Y","1 REFN EXT.2\n1 DEAT Y\n1 _LIVING Y")
        db=build(protected,self.db)
        changes={CATALOG:raw(db),MANIFEST:raw([]),PAGE:None}
        with self.assertRaises(TransactionError):self.stage(changes)
        review=self.tx.stage(changes,self.base,allow_withdrawal=True)
        self.assertEqual((review["withdrawn"],review["deleted"]),(1,1))
        for kwargs in ({},{"withdrawal_confirmed":True},{"deletion_confirmed":True}):
            with self.assertRaises(TransactionError):
                self.tx.publish(review["candidate"],confirmed=True,**kwargs)
        self.assertTrue((self.work/PAGE).exists())
        self.tx.publish(review["candidate"],confirmed=True,withdrawal_confirmed=True,deletion_confirmed=True)
        self.assertFalse((self.work/PAGE).exists())
        self.assertEqual(run(self.work,"show",f"{self.base}:{PAGE}"),"pagina sintetica")

    def test_new_inconsistent_or_private_projection_rejected(self):
        for key,value in (("fatherId","INEXISTENTE"),("notes","nota privada"),
                          ("familySearchId","PRIV-123"),("isLiving",True)):
            db=copy.deepcopy(self.db)
            db["individuals"]["EB-EXT-2"][key]=value
            with self.subTest(key=key),self.assertRaises(PublicationIntegrityError):
                self.stage({CATALOG:raw(db)})
        self.assert_clean_base()

    def test_ignored_local_original_cannot_be_overwritten(self):
        path="blog/posts/artigo.md"
        (self.work/".git/info/exclude").write_text(path+"\n")
        review=self.stage({path:b"artigo preparado"})
        self.write(path,b"original local ignorado")
        self.assertEqual(run(self.work,"status","--porcelain"),"")
        with self.assertRaises(TransactionError):
            self.tx.publish(review["candidate"],confirmed=True)
        self.assertEqual(self.tx.remote_head(),self.base)
        self.assertEqual((self.work/path).read_bytes(),b"original local ignorado")
        self.tx.discard(review["candidate"])
        with self.assertRaises(TransactionError):self.stage({path:b"artigo preparado"})

    def test_duplicate_json_keys_blocked(self):
        value=raw(self.db).decode()
        ambiguous=value.replace('"individuals":','"individuals": {}, "individuals":',1)
        with self.assertRaises(PublicationIntegrityError):self.stage({CATALOG:ambiguous.encode()})
        self.assert_clean_base()

    def test_alias_of_retained_record_cannot_disappear(self):
        old=copy.deepcopy(self.db)
        old["legacyIds"]["LEGACY-2"]="EB-EXT-2"
        self.write(CATALOG,raw(old));run(self.work,"add",CATALOG)
        run(self.work,"commit","-m","Base com alias");run(self.work,"push","origin","main")
        self.base=self.tx.head()
        with self.assertRaises(PublicationIntegrityError):self.stage({CATALOG:raw(self.db)})
        self.assert_clean_base()

    def generated_fixture(self):
        from gerar_seo import generate
        template=(Path(__file__).resolve().parents[1]/"seo-template.html").read_bytes()
        self.write("seo-template.html",template)
        (self.work/PAGE).unlink()
        for path,content in generate(self.db,"texto original",[],template.decode(),self.work).items():
            self.write(path,content)
        run(self.work,"add","-A")
        run(self.work,"commit","-m","Portal sintetico");run(self.work,"push","origin","main")
        self.base=self.tx.head()

    def test_actual_preparation_generates_and_publishes_single_revision(self):
        import atualizar
        self.generated_fixture()
        with patch.multiple(atualizar,BASE=self.work,DATA=self.work/CATALOG,
                            BIO=self.work/"biografias.md",GALLERY=self.work/"galeria",
                            INDEX=self.work/"galeria/indice.json"):
            changes,db=atualizar.prepare(bio_id="EB-EXT-2",bio_text="Texto fictício revisado.")
        self.assertIn(self.work/"biografias.md",changes)
        self.assertIn(self.work/"sitemap.xml",changes)
        self.assert_clean_base()
        self.assertEqual(db,self.db)
        review=self.stage(changes)
        self.assert_clean_base()
        self.assertFalse((self.work/PAGE).exists())
        self.tx.publish(review["candidate"],confirmed=True)
        self.assertIn("Texto fictício revisado.",(self.work/PAGE).read_text())
        self.assertEqual(self.tx.remote_head(),self.tx.head())

    def test_actual_blog_preparation_is_part_of_one_revision(self):
        from editor_blog import prepare_post
        self.generated_fixture()
        changes,url=prepare_post(self.work,{"title":"Artigo fictício","description":"Teste",
                      "category":"Pesquisa genealógica","date":"2020-01-01"},"Texto de teste.")
        self.assertTrue(url.endswith("/blog/artigo-ficticio/"))
        self.assert_clean_base()
        review=self.stage(changes)
        self.assertIn("blog/posts/artigo-ficticio.md",review["paths"])
        self.assertIn("blog/artigo-ficticio/index.html",review["paths"])
        self.assertFalse((self.work/"blog/posts/artigo-ficticio.md").exists())
        self.tx.publish(review["candidate"],confirmed=True)
        self.assertTrue((self.work/"blog/posts/artigo-ficticio.md").exists())
        self.assertIn("Texto de teste.",(self.work/"blog/artigo-ficticio/index.html").read_text())

    def test_photo_preparation_keeps_original_and_metadata_private(self):
        try:
            from PIL import Image
        except ImportError:
            self.skipTest("Pillow não instalado")
        import atualizar
        self.generated_fixture()
        original=self.root/"original.jpg"
        exif=Image.Exif();exif[270]="metadado privado de teste"
        Image.new("RGB",(16,16),"white").save(original,exif=exif)
        private_bytes=original.read_bytes()
        with patch.multiple(atualizar,BASE=self.work,DATA=self.work/CATALOG,
                            BIO=self.work/"biografias.md",GALLERY=self.work/"galeria",
                            INDEX=self.work/"galeria/indice.json"):
            changes,db=atualizar.prepare(photo=original,photo_id="EB-EXT-2",credit="Crédito fictício")
        review=self.stage(changes)
        images=[p for p in review["paths"] if p.endswith(".webp")]
        self.assertEqual(len(images),1)
        self.assertFalse((self.work/images[0]).exists())
        self.tx.publish(review["candidate"],confirmed=True)
        self.assertEqual(original.read_bytes(),private_bytes)
        with Image.open(self.work/images[0]) as im:
            self.assertFalse(im.getexif())
        self.assertNotIn(b"metadado privado de teste",(self.work/images[0]).read_bytes())
        self.assertEqual(self.tx.remote_head(),self.tx.head())

    def test_identical_output_does_not_make_commit(self):
        self.assertIsNone(self.stage({"biografias.md":b"texto original"}))
        self.assertIsNone(self.tx.draft())

if __name__=="__main__":unittest.main()
