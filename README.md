# Endogamia Barbalhense

Acervo genealógico e memorial digital das famílias do Cariri cearense, com origem na pesquisa sobre o Capitão Reinaldo Alves de Sousa e suas conexões familiares.

**[Acessar o portal oficial](https://jsinatro.github.io/endogamiabarbalhense/)**

## Organização

| Área | Conteúdo |
| --- | --- |
| `index.html`, `css/`, `js/` | Portal público: pesquisa, fichas, parentesco, calendário, galeria e recursos |
| `familiasousa/` | Árvore interativa, catálogo público e ferramentas de exportação |
| `galeria/acervo/` | Fotografias autorizadas, em WebP |
| `livro/` | Capítulos da pesquisa genealógica |
| `images/` | Identidade visual e demais imagens usadas pelas páginas |
| `tests/` | Verificações automatizadas |

## Manutenção

O GitHub Pages publica a raiz da branch `main`. Para testar localmente:

```sh
python3 -m http.server 8000 --bind 127.0.0.1
node tests/tree-layout.mjs
python3 tests/audit_portal.py
```

Acesse http://127.0.0.1:8000/ no navegador. Consulte [PORTAL.md](PORTAL.md) para detalhes técnicos e metodologia e [MANUTENCAO.md](MANUTENCAO.md) para alimentação, extração e publicação dos dados.

## Privacidade e contribuição

O GEDCOM mestre e as cópias privadas devem permanecer fora deste repositório. A base pública é derivada e anonimiza os registros classificados como vivos. Publique fotografias somente quando autorizadas, com identificação documentada e vínculos revisados.

Para enviar documentos, fotografias ou correções, utilize a seção **Contato** do portal.
