# Guia do pesquisador e mantenedor

O portal é estático, publicado na branch `main` do GitHub Pages. Não é o banco de dados mestre do pesquisador, nem possui painel administrativo autenticado.

## Dados genealógicos

1. Mantenha o GEDCOM mestre, fotografias originais e fichas completas em uma pasta privada, fora do repositório, com backup.
2. Edite e exporte o GEDCOM pelo seu programa genealógico. O NTA permite analisar um GEDCOM localmente, sem publicar seu conteúdo.
3. Converta o GEDCOM atualizado para o esquema JSON do motor (objeto `meta` + dicionário `individuals` indexado por ID). O conversor GEDCOM → JSON não está incluído neste repositório; a ferramenta abaixo recebe o JSON mestre já convertido. Preserve os IDs anteriores, inclusive o ID `0` de Reinaldo, para não romper links, fotos e fichas. Revise a classificação de vivos.
4. A partir da raiz do repositório, gere uma cópia pública separada:

```sh
python3 familiasousa/tools/exportar_publico.py /caminho/privado/mestre.json /caminho/privado/publico-revisao.json
```

5. Confira o JSON derivado (inclusive campos livres, metadados e ligações). Só depois substitua `familiasousa/familia.json` pelo arquivo revisado.
6. Revise o site localmente e rode os testes antes da publicação:

```sh
python3 tests/audit_portal.py
node tests/tree-layout.mjs
python3 -m http.server 8000 --bind 127.0.0.1
```

7. Revise `git status` e `git diff`. Inclua no commit apenas os arquivos públicos selecionados, nunca o GEDCOM ou o JSON mestre. Envie as alterações aprovadas à branch `main`.

## Atualização editorial

- Fotografias autorizadas: `galeria/acervo/`, com vínculos por ID em `familiasousa/assets/fotos-acervo.js`.
- Datas históricas: `familiasousa/datas-historicas.json` (confira o caminho e o esquema na versão do repositório).
- Links: seção `#ferramentas` de `index.html`.
- Livros e histórias: páginas em `livro/`, com referências às fontes e vínculos `../#pessoa/ID`. Identifique transcrição, relato oral, hipótese e fato documentado.
- Nunca coloque originais com dados pessoais de vivos na pasta publicada, mesmo sem criar um link para eles.

## Extração

- O arquivo `familiasousa/familia.json` pode ser copiado do repositório; contém apenas a projeção pública, não o GEDCOM completo.
- A exportação integral, inclusive pessoas vivas e fontes detalhadas, deve vir do seu GEDCOM mestre privado.
- O JSON da página necessariamente é acessível ao navegador. A anonimização reduz exposição de dados biográficos, mas IDs e vínculos permanecem públicos; não equivale a um banco privado ou a controle de acesso.
- Não importe o JSON público sobre a base mestre: os campos removidos não podem ser recuperados dele.

## Próxima etapa recomendada

Criar uma ferramenta de administração offline para importar GEDCOM, manter uma tabela estável de IDs, auditar mudanças, editar histórias e imagens, exportar dados privados e gerar exclusivamente os arquivos públicos revisados para publicação. O GitHub deve continuar sendo o destino do portal, não o arquivo mestre da genealogia.


## Acervo e contribuições

O portal público é um acervo familiar com revisão editorial pelo responsável. Os formulários existentes recebem informações, fotos, documentos e relatos; não alteram o catálogo automaticamente. A revisão das filiações, datas, homônimos e classificação de privacidade deve ocorrer no arquivo mestre antes da próxima exportação. Não use a projeção pública como mestre. As seções `#documentos`, `#memorias`, `#biblioteca` e `#colabore` organizam a publicação editorial; `#raizes` procura caminhos ascendentes pelos campos de pai e mãe, sem cadastrar visitantes. Os capítulos antigos não foram reintegrados ao menu enquanto aguardam revisão editorial e de privacidade.
