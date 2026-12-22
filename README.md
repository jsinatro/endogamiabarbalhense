# Endogamia Barbalhense — genealogia e ancestralidade

**[Como atualizar o portal — guia passo a passo](COMO_ATUALIZAR.md)**


[Abrir o portal](https://jsinatro.github.io/endogamiabarbalhense/) · [Explorador](https://jsinatro.github.io/endogamiabarbalhense/arvore.html)

Portal oficial do projeto de genealogia e ancestralidade. A pesquisa passa a ser alimentada exclusivamente por três componentes:

1. **GEDCOM mestre**, mantido localmente (base privada: `Endogamia_Barbalhense_Base_Privada.ged`). O mestre nunca é enviado ao GitHub. O script local `preparar_gedcom_publico.py` gera um GEDCOM separado e saneado; somente essa cópia pode ser enviada ao repositório público. O catálogo `data/catalogo-publico.json` é reconstruído a partir dela e deve ser idêntico ao resultado calculado diretamente do mestre.
2. **`biografias.md`** — blocos por ID estável. A ficha exibe o texto editorial quando preenchido; caso contrário, gera um resumo do catálogo.
3. **`galeria/`** — fotografias e índice gerenciado pelo atualizador. O ID conecta a foto à ficha e à árvore. As imagens são otimizadas em WebP sem metadados EXIF; originais permanecem com o pesquisador.

## Atualização prática (Linux)

A partir da migração, use exclusivamente a cópia do repositório oficial. Se já utilizava o NTA, mantenha-o como cópia histórica e clone o oficial em uma nova pasta.

Instalação uma única vez, em um terminal:

```sh
sudo apt install git python3-tk python3-pil
git clone https://github.com/jsinatro/endogamiabarbalhense.git endogamia-oficial
cd endogamia-oficial
sh ATUALIZAR.sh
```

Se o repositório já estiver clonado, use a cópia existente (sincronizada com a branch main), abra a pasta do repositório oficial e execute `sh ATUALIZAR.sh`.

O GEDCOM mestre utiliza a numeração do livro como identificador; os IDs FamilySearch são mantidos nas notas privadas. O gerador lê esses IDs para preservar as URLs anteriores e usa a numeração para novas fichas. Ao atualizar no Atlas, conserve o GEDCOM mestre e seus identificadores. Somente pessoas com falecimento ou sepultamento registrado, sem proteção explícita, integram o catálogo público; idade isolada não é suficiente.

Na janela **Atualizar o portal**, para atualizar apenas o GEDCOM, use **Atualizar GEDCOM direto**: selecione o arquivo mestre, confira quantas pessoas foram adicionadas, alteradas ou removidas do recorte e confirme a publicação. A ferramenta sincroniza a cópia limpa com o GitHub por avanço rápido, valida os IDs e bloqueia novos vínculos órfãos de fotos e biografias, bem como a regressão de identidades ausentes do GEDCOM mestre. Retiradas intencionais de pessoas ainda identificadas exigem confirmação específica no fluxo exclusivo da árvore. Nenhuma modificação local é descartada. O catálogo público, as páginas HTML derivadas e o sitemap são publicados; o GEDCOM original permanece privado. Se o envio falhar após a preparação, mantenha a janela aberta e use **Publicar no GitHub** para repetir a tentativa.

Para atualizações de biografias, fotos ou operações combinadas:
- Escolha um novo GEDCOM, se houver. A prévia indica quantas pessoas e famílias serão públicas.
- Marque **Atualizar biografia**, procure a pessoa pelo nome ou ID e escreva o texto. Opcionalmente carregue o texto anterior.
- Escolha uma foto e selecione a pessoa correspondente; legenda e crédito são opcionais. Para associar uma foto já publicada, escolha-a em **Ou vincular foto existente**.
- Clique em **Preparar atualização**. Revise a indicação de arquivos públicos.
- Clique em **Publicar no GitHub**. O Git precisa estar autenticado e sincronizado; o envio é feito sem força e somente com confirmação.

É possível atualizar apenas um componente por vez. Nunca coloque GEDCOMs privados no repositório público. O atualizador não copia o GEDCOM bruto, não pede tokens e não armazena credenciais.

### GEDCOM público — exportação local e envio por Pull Request

A exportação pública é feita localmente, a partir do GEDCOM mestre privado. Na raiz do repositório, execute:

```sh
sh PREPARAR-GEDCOM.sh
```

Selecione o GEDCOM mestre. O script cria `entrada/gedcom-publico.ged` somente se todos os registros elegíveis tiverem identidade permanente e se o catálogo reconstruído a partir do arquivo saneado for idêntico ao catálogo gerado diretamente do mestre. Notas, fontes, mídia, endereços e contatos não são copiados. O mestre permanece no computador e não é aberto pelo workflow do GitHub.

Revise o arquivo gerado antes de enviá-lo. Em seguida, no GitHub, crie uma branch e um Pull Request contendo somente `entrada/gedcom-publico.ged`. O workflow valida novamente o conteúdo, atualiza o catálogo e as páginas SEO, e move o GEDCOM aprovado para `fonte/gedcom-publico.ged`. O processamento não faz merge. Revise o relatório automático antes de mesclar.

Se a contribuição retirar pessoas do catálogo, o workflow bloqueia a atualização quando houver fotos ou biografias vinculadas. Para confirmar retiradas intencionais sem esses vínculos, inclua `entrada/CONFIRMAR-RETIRADAS.txt` contendo somente o número exato de pessoas retiradas. Não use esse arquivo para contornar bloqueios de fotos ou biografias.

**Atenção:** o repositório e os Pull Requests são públicos. Nunca selecione nem envie o GEDCOM mestre para `entrada/gedcom-publico.ged`. O workflow não consegue tornar privado um arquivo que já entrou em um Pull Request público.

### Atualização manual (alternativa)

```sh
python3 gerar_catalogo.py '/caminho/Endogamia_Barbalhense_Base_Privada.ged' catalogo-novo.json --previous data/catalogo-publico.json
```

Revise e substitua o catálogo público. Biografias podem ser editadas diretamente em `biografias.md`, com cabeçalhos `## ID: 0` (Reinaldo) ou o identificador público permanente (Atlas ou FamilySearch legado) da pessoa. Para galerias, o atualizador mantém `galeria/indice.json`; cada foto pode ter mais de um ID. IDs ausentes ficam sem ligação até constarem no GEDCOM.

## Arquitetura

- `index.html`, `portal-v9.js`: portal, pesquisa, ramos, parentesco e colaboração.
- `arvore.html`: Atlas em modo visitante, com fichas, árvores, leque, zoom, pan e tela cheia. Interface gráfica alinhada ao Atlas v23 (controles flutuantes e fundo neutro). `acervo.html` redireciona os links anteriores. `atlas-logo.svg` e `atlas-visitante.css` são exclusivos desta seção.
- `tema-v9.css`: paleta verde mineral, branco neutro, grafite e névoa azul; sem tons terra/âmbar.
- `galeria.js`: conexão entre fotografias, biografias e IDs públicos.
- `gerar_catalogo.py`, `atualizar.py`, `ATUALIZAR.sh`: ferramentas locais de atualização.
- `sw.js`: cache de escopo próprio.

Não há dependência de arquivos do portal antigo. Os registros, fotografias e biografias publicados são consultados localmente pelo navegador. O catálogo mantém a proteção de pessoas vivas e não publica o GEDCOM mestre. A versão anterior está preservada na branch `backup-pre-migracao-2026-12-10`. O NTA não é mais o destino de atualização.

## Acervo editorial e SEO

As páginas estáticas do livro público, famílias, fichas históricas selecionadas e artigos são geradas por `gerar_seo.py`, apenas com o catálogo público, biografias já autorizadas e índice fotográfico. O atualizador local regenera esses arquivos e o sitemap na mesma atualização de GEDCOM, fotos ou biografia. Não é necessário executar uma etapa a mais. Para regenerar manualmente: `python3 gerar_seo.py`. Não altere os HTML gerados diretamente; edite o gerador, a biografia ou o catálogo pelo fluxo oficial. O manifesto controla apenas arquivos HTML criados pelo gerador para evitar fichas antigas quando um registro deixa de ser público. Os endereços históricos do livro e dos artigos mais vistos são preservados; os redirecionamentos HTML são uma compatibilidade para hospedagem estática (não são respostas HTTP 301). O livro público é um roteiro histórico resumido, não o manuscrito privado.


## Blog — Entre gerações

O endereço público é https://endogamiabarbalhense.com.br/blog/. Os quatro artigos anteriores permanecem nos mesmos endereços; os novos artigos são arquivos Markdown públicos em `blog/posts/`. Para adicionar um texto, copie um dos modelos já publicados, dando-lhe um nome em minúsculas com hífens e alterando título, descrição, categoria e data (AAAA-MM-DD). Categorias: Comece por aqui; Fotografias e histórias; Pesquisa genealógica; Conceitos de genealogia; História de Barbalha. O campo opcional de imagem deve referenciar uma foto autorizada da galeria e incluir alt, credit e caption.

**Não salve rascunhos, dados de pessoas vivas ou documentos privados dentro do repositório público.** Revise o artigo antes de inseri-lo em `blog/posts/`. O comando `python3 gerar_seo.py` reconstrói o índice do blog, artigos, RSS e sitemap. A publicação segue o fluxo normal do GitHub Pages. Atualizações genealógicas também regeneram o blog sem sobrescrever seus arquivos Markdown.


Antes de atualizar o acervo depois de uma nova versão do portal, feche o Atualizador, faça `git pull --ff-only` na cópia oficial e abra-o novamente. Assim, o processo carrega o gerador editorial atualizado, inclusive o blog.

## Minha árvore genealógica — ascendência direta

O endereço histórico `/livro-2/` é mantido para preservar links. O gerador `gerar_seo.py` apresenta as posições Sosa 1–127 a partir dos identificadores `bookId` do catálogo público, com aliases explícitos para posições repetidas na numeração original. As posições 1–3 são sempre anônimas e não clicáveis; posições não elegíveis não mostram nomes. Divergências de filiação entre posições numeradas e os vínculos públicos são marcadas para revisão, sem fusão de IDs. O GEDCOM mestre e o manuscrito original continuam privados. A seção é regenerada pelo Atualizador junto das demais páginas.

### Postagens pelo Atualizador

Abra **Blog / Postagens** no Atualizador. Crie um artigo ou carregue um dos textos Markdown publicados; o endereço de um artigo editado permanece estável. Preencha título, resumo, categoria, data e texto. É possível reutilizar uma foto da galeria ou importar uma imagem nova (convertida para WebP sem metadados do original); informe a descrição e os créditos. Salve rascunhos fora do repositório, visualize localmente e clique em **Preparar postagem**. Depois confirme em **Publicar no GitHub** na janela principal. O gerador atualiza os artigos, índice do blog, RSS, sitemap e manifesto, sem modificar o GEDCOM. Os quatro artigos históricos embutidos no gerador são preservados; este editor permite editar os artigos Markdown. Revise a privacidade e os direitos das imagens e textos antes de publicar.
