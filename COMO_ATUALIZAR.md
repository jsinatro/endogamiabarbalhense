# Como atualizar o Endogamia Barbalhense

Este guia descreve o funcionamento que já existe no código. Ele não descreve ainda a futura publicação pelo navegador; essa melhoria está planejada em [docs/PLANO-ATUALIZACAO-SIMPLES.md](docs/PLANO-ATUALIZACAO-SIMPLES.md).

## 1. O que você precisa

- Um computador com Linux e acesso à internet.
- Uma cópia local do repositório oficial `jsinatro/endogamiabarbalhense`, na branch `main`.
- Git e Python 3.
- Tkinter, para abrir a janela gráfica, e Pillow, para tratar fotografias.
- Acesso ao GitHub já autenticado pelo Git. O atualizador não pede token nem guarda senha.
- Para incluir pessoas: o GEDCOM mestre privado, guardado fora da pasta do repositório.

**Nunca coloque o GEDCOM mestre dentro da pasta do repositório nem o envie ao GitHub.** O programa lê o arquivo local e publica somente o catálogo e os arquivos públicos derivados.

## 2. Instalação (uma vez)

No Linux baseado em Debian/Ubuntu, abra o terminal e execute:

```sh
sudo apt install git python3 python3-tk python3-pil
git clone https://github.com/jsinatro/endogamiabarbalhense.git endogamia-oficial
cd endogamia-oficial
```

Se a pasta já existir, não faça outro clone: abra a pasta existente e atualize-a pelo GitHub ou pelo comando `git pull --ff-only`, somente se souber que não há alterações locais. No Fedora, os nomes dos pacotes podem variar; a instalação equivalente deve incluir Git, Python 3, Tkinter e Pillow (a confirmar na versão do Fedora instalada).

A autenticação do Git é independente do atualizador. Se o Git ainda não estiver autenticado, configure-o antes de publicar. Não cole tokens, senhas ou chaves em arquivos do projeto.

## 3. Abrir o atualizador

1. Abra a pasta local `endogamia-oficial`.
2. Confirme que é a cópia oficial e que está na branch `main`.
3. Confirme que não há alterações locais pendentes.
4. Execute `sh ATUALIZAR.sh` nessa pasta.

O arquivo `ATUALIZAR.sh` apenas chama `python3 atualizar.py`. O programa abre a janela **Endogamia Barbalhense · Atualizar acervo**.

Ao iniciar uma operação, o atualizador confere o endereço do repositório, a branch, as alterações locais e a versão remota. Se baixar uma versão nova do código, ele pede para fechar e abrir novamente a janela.

## 4. O que cada botão faz

Na janela principal:

| Botão | Função |
|---|---|
| **Atualizar GEDCOM direto** | Seleciona o GEDCOM mestre privado, calcula o recorte público e mostra pessoas/famílias novas, alteradas ou retiradas. Prepara catálogo e páginas derivadas para revisão; não publica imediatamente. |
| **Escolher GEDCOM** | Seleciona um GEDCOM para combinar com uma biografia e/ou fotografia na preparação comum. |
| **Atualizar biografia selecionada** | Ativa a edição da biografia da pessoa escolhida na lista. |
| **Carregar texto existente** | Carrega no editor o bloco atual daquela pessoa em `biografias.md`. |
| **Escolher foto** | Seleciona uma imagem do computador para incluir na galeria. |
| **Ou vincular foto existente** | Permite associar uma fotografia que já está na galeria a outra pessoa. |
| **Preparar atualização** | Valida o material, prepara uma revisão local e mostra os arquivos que serão publicados. Ainda não envia nada ao GitHub. |
| **Blog / Postagens** | Abre o editor separado do blog. |
| **Publicar no GitHub** | Só fica disponível quando existe uma revisão preparada. Abre a conferência final e, após a confirmação, envia a revisão ao GitHub. |
| **Descartar revisão** | Descarta somente o rascunho local preparado. Não desfaz uma publicação que já chegou ao GitHub. |

Na janela **Revisar publicação**, confira a quantidade de pessoas, famílias, registros e arquivos. A lista mostra arquivos novos, alterados e retirados. O botão **Confirmar publicação no GitHub** autoriza o envio. **Cancelar** fecha a revisão sem publicar.

Se houver retirada de fichas ou páginas derivadas, o programa pede confirmações adicionais. Essas confirmações não devem ser aceitas sem conferir os motivos.

### Editor do blog

Em **Blog / Postagens**, os controles existentes são:

- **Artigo publicado** e **Carregar**: escolhem e carregam um artigo existente para edição.
- Campos **Título**, **Resumo / chamada**, **Categoria** e **Data**: definem os metadados. A data usa AAAA-MM-DD; o programa não agenda datas futuras.
- **Subtítulo**, **Lista** e **Link**: inserem estruturas Markdown no texto.
- **Novo artigo**: limpa o editor para começar outro artigo.
- **Usar da galeria**, **Nova foto** e **Remover**: reutilizam uma foto pública, selecionam uma imagem nova ou retiram a imagem do artigo.
- **Descrição da imagem**, **Crédito / acervo** e **Legenda**: documentam a imagem.
- **Salvar rascunho** e **Abrir rascunho**: guardam ou recuperam rascunhos locais. Eles não são publicados.
- **Pré-visualizar**: abre uma prévia local, não pública.
- **Preparar postagem**: valida e prepara os arquivos do artigo. A confirmação de publicação continua na janela principal, em **Publicar no GitHub**.

## 5. Onde ficam os conteúdos

- **Fotografias públicas:** `galeria/`. O arquivo `galeria/indice.json` relaciona cada imagem aos IDs públicos, título, legenda, crédito e indicação de retrato ou foto de grupo. O atualizador converte imagens para WebP, reduz o lado maior a até 1600 pixels e remove os metadados da imagem processada.
- **Biografias:** `biografias.md`. Cada bloco começa com um cabeçalho como `## ID: G6ML-4LZ`. Use o ID público exato da ficha. Subtítulos internos devem usar `###`, não outro `## ID:`.
- **Artigos do blog:** `blog/posts/`, um arquivo Markdown por artigo. O formato começa e termina o cabeçalho de metadados com `---`; exige título, descrição, categoria, data e texto. Os artigos publicados são convertidos em páginas estáticas.
- **Páginas e índices derivados:** são gerados por `gerar_seo.py`; não edite diretamente os HTML gerados.
- **Catálogo público:** `data/catalogo-publico.json`. É produzido a partir do GEDCOM privado e não deve ser editado manualmente.

## 6. Como conferir o resultado

Antes de confirmar, leia a janela **Revisar publicação** e confira os caminhos e as contagens. Para textos e fotos, confira também nomes, datas, legenda, crédito, procedência, direitos de uso e privacidade.

Depois da confirmação, o programa informa **Publicado** e orienta aguardar o GitHub Pages. A rotina confirma o envio ao GitHub, mas não verifica que a atualização já terminou de aparecer no site. Abra o endereço público do portal, a ficha ou a página do blog correspondente e confira o conteúdo. Se ainda não aparecer, aguarde a publicação do Pages e atualize a página do navegador.

## 7. Como desfazer uma publicação

O botão **Descartar revisão** só serve para uma revisão que ainda não foi enviada. Ele não desfaz uma publicação remota.

Depois que uma alteração foi publicada, a forma recomendada de desfazê-la é criar uma nova alteração de reversão no GitHub, revisá-la e mesclá-la. Na página do Pull Request ou do commit, procure a ação **Revert** (o nome pode variar conforme a tela e as permissões). Confira a proposta de reversão antes de confirmá-la. Não apague arquivos manualmente nem force o histórico. Se a ação não estiver disponível, solicite uma reversão técnica.

## 8. O que fazer quando der erro

As mensagens abaixo aparecem no código atual; o texto pode incluir detalhes adicionais.

| Mensagem ou situação | O que significa e o que fazer |
|---|---|
| **Existem alterações locais pendentes. Revise-as antes de sincronizar. Nenhum arquivo foi descartado.** | Há arquivos modificados ou não rastreados na cópia local. Não prossiga às cegas. Preserve-os e peça revisão antes de sincronizar. |
| **Existem commits locais não sincronizados. Revise-os antes de atualizar; nenhum envio foi feito.** | A branch local tem commits que não estão no GitHub. Não tente forçar o envio. Identifique e revise esses commits. |
| **Use a cópia oficial jsinatro/endogamiabarbalhense.** | A origem Git configurada não corresponde ao repositório oficial. |
| **Use a branch main do repositório oficial.** | O atualizador local exige a branch `main`; não troque de branch durante a publicação. |
| **Numeração do livro/ID permanente ausente** | Uma pessoa elegível não tem a numeração/identidade permanente aceita pelo gerador. O programa interrompe a geração. Atribuição de ID no Atlas Publicador: procedimento exato a confirmar com o Sinatro. |
| **Publicação bloqueada: ...** | A validação encontrou pendências no recorte público ou identificadores ausentes. Não tente contornar a validação; revise o GEDCOM localmente com as ferramentas genealógicas e evidências documentais. |
| **A atualização retiraria pessoas que possuem fotos ou biografias publicadas.** | A mudança deixaria uma foto ou biografia sem pessoa correspondente. Corrija o vínculo ou a decisão editorial antes de publicar. |
| **Retirada de fichas exige autorização explícita.** | A revisão remove uma ou mais fichas. É necessária a confirmação própria e a conferência das consequências. |
| **Já existe uma publicação preparada. Conclua ou descarte-a.** | Há um rascunho transacional local pendente. Retome a revisão, publique-o ou descarte-o conscientemente. |
| **O GitHub mudou desde a preparação. Nenhum envio foi feito.** | A branch remota avançou depois da preparação. Preserve o rascunho e sincronize/reprepare a partir da versão atual; não force o envio. |
| **Envio confirmado; sincronização local pendente.** | O GitHub recebeu a publicação, mas a cópia local não terminou de acompanhar o commit. Não publique de novo sem verificar o estado remoto. |
| **Não foi possível confirmar a revisão remota.** | A conexão não permitiu confirmar o estado do GitHub. O rascunho é preservado; verifique a conexão e o estado do repositório antes de tentar novamente. |
| **Fotografia não convertida para WebP.** | O arquivo preparado não está no formato de imagem esperado pelo publicador. Selecione novamente a imagem original pelo atualizador. |
| **O blog não agenda publicações futuras. Escolha hoje ou uma data anterior.** | A data informada é posterior à data atual. Corrija a data antes de preparar o artigo. |

Se a mensagem não estiver nesta lista, copie o texto completo do erro para análise. Não envie GEDCOM mestre, notas privadas, backups, relatórios com nomes de pessoas protegidas, tokens ou senhas.

## 9. Limites que ainda precisam de confirmação

- A interface e o código do portal mostram que o gerador aceita a numeração do livro, ID Atlas ou ID FamilySearch em situações previstas. O procedimento operacional exato para atribuir e exportar IDs no Atlas Publicador não está documentado neste repositório: **a confirmar com o Sinatro**.
- O atualizador exige Linux com Tkinter e Git; os comandos de instalação para distribuições diferentes de Debian/Ubuntu dependem da versão instalada.
- O processo atual não é uma publicação pelo navegador. A proposta para reduzir essa dependência está descrita no plano das Partes 2 e 3.

## 10. Publicar fotos, histórias e artigos pelo navegador

Depois que a Parte 2 estiver mesclada, você poderá enviar esses materiais pelo site do GitHub, sem instalar o atualizador local. O envio cria uma proposta de alteração; **nada vai ao ar até você revisar e fazer o merge do Pull Request**.

### Preparação comum

1. Abra o repositório oficial `jsinatro/endogamiabarbalhense` no GitHub.
2. Crie uma branch nova a partir de `main`. No seletor de branch, digite um nome, por exemplo `contribuicao-fotos-dezembro`, e escolha a opção de criar a branch (rótulo do botão a confirmar na interface atual do GitHub).
3. Abra a pasta `entrada/` e entre na subpasta adequada: `fotos/`, `historias/` ou `blog/`.
4. Use **Add file → Upload files** (rótulos a confirmar) e selecione os arquivos. Faça o envio na branch nova, nunca diretamente em `main`.
5. Crie um Pull Request dessa branch para `main`. O workflow processa os arquivos, grava os resultados na mesma branch e comenta um relatório em português.
6. Leia o relatório e a aba **Files changed**. Se houver recusa, corrija o arquivo indicado e envie uma nova alteração. O workflow falha enquanto houver recusas.
7. Só depois de conferir texto, imagens, créditos, privacidade e diferenças, faça o merge. O site será atualizado pelo GitHub Pages após o merge.

Os arquivos chamados `_EXEMPLO` são ignorados. Não os renomeie para usar como conteúdo; crie um arquivo novo seguindo o modelo.

### Foto

- Entre em `entrada/fotos/` e envie um arquivo com o padrão `ID--legenda.jpg`. Também são aceitos `.jpeg`, `.png` e `.webp`.
- O ID deve existir no catálogo público. Para ligar uma foto a mais de uma pessoa, separe os IDs por `+`, por exemplo `EB-123+EB-456--reuniao-familiar.jpg`.
- O arquivo original pode ter até **20 MB** e **40 megapixels**. O processador converte a imagem para WebP, limita o lado maior a 1600 pixels e remove os metadados incorporados.
- Para registrar crédito, edite `entrada/fotos/creditos.txt` com uma linha por arquivo: `nome-exato-da-foto.jpg = Acervo pessoal de ...`. O crédito é opcional; a autorização de uso não é.
- O processador adiciona a fotografia à galeria e atualiza `galeria/indice.json`. Uma foto ligada a várias pessoas é marcada como foto de grupo.

### História de uma pessoa

- Entre em `entrada/historias/` e envie um arquivo chamado exatamente com o ID público, seguido de `.md`: por exemplo, `EB-123.md`.
- Escreva o texto em Markdown. Use `###` para subtítulos.
- Não inclua um segundo cabeçalho `## ID:`: o processador cria ou atualiza o bloco correto em `biografias.md`.
- O texto deve ter até 300 KB. O ID precisa estar no catálogo público. Um ID desconhecido ou um cabeçalho interno é recusado e o arquivo permanece na pasta de entrada.

### Artigo do blog

- Entre em `entrada/blog/` e envie um arquivo com nome em letras minúsculas, números e hífens, terminado em `.md`, por exemplo `historia-da-familia.md`.
- Copie o formato de um artigo existente em `blog/posts/`. O cabeçalho entre dois separadores `---` precisa conter `title`, `description`, `category` e `date` (AAAA-MM-DD). Depois do segundo `---`, escreva o artigo.
- Use uma das categorias já existentes: Comece por aqui; Fotografias e histórias; Pesquisa genealógica; Conceitos de genealogia; História de Barbalha.
- A data não pode ser futura. Se incluir imagem, indique um arquivo existente da galeria em `image: /galeria/nome-da-foto.webp` e preencha também `alt` e `credit`.
- O processador cria o arquivo em `blog/posts/` e regenera as páginas, o índice, o RSS e o sitemap. Não sobrescreve um artigo que já exista.

### Como entender o relatório

- **Processado com sucesso:** o arquivo foi incorporado às estruturas públicas e removido de `entrada/` na branch da proposta.
- **Recusado:** o arquivo permanece em `entrada/`; o relatório explica o motivo. Corrija o nome, ID, formato ou conteúdo e envie novamente.
- **Falha de validação:** os testes ou a validação do catálogo não passaram. Não faça merge até a causa ser resolvida.
- **Workflow não executado:** confira se a alteração foi feita em uma branch do próprio repositório, se o Pull Request tem como destino `main` e se algum arquivo em `entrada/**` foi alterado. Pull Requests originados de forks são ignorados.

O processador pode ser usado localmente, na raiz de uma cópia de trabalho:

```sh
python3 -m pip install Pillow==11.3.0
python3 processar_entrada.py
```

Esse comando altera os arquivos da cópia local e remove da pasta `entrada/` somente os arquivos processados com sucesso. Faça-o apenas em uma branch/cópia que possa revisar. O script não lê nem envia GEDCOM.

