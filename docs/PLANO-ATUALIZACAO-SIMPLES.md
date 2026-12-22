# Plano — atualização simples pelo navegador

Este documento descreve uma proposta para as Partes 2 e 3. **Nada deste plano está implementado nesta Parte 1.** O atualizador local continuará existindo como alternativa.

## Objetivo e fluxo proposto

A publicação será feita por Pull Request (PR): uma proposta de alteração no GitHub que pode ser revisada antes de entrar na branch principal `main`.

1. Sinatro cria uma branch no site do GitHub.
2. Envia os arquivos para a pasta de entrada correspondente.
3. Abre um Pull Request para `main`.
4. O GitHub Actions executa scripts Python de validação e preparação.
5. O processo organiza os arquivos no mesmo branch e publica um relatório em português no PR.
6. Sinatro confere o relatório, os arquivos alterados e as verificações automáticas; só então faz o merge.

O processo automático não fará merge, não publicará diretamente em `main`, não editará o GEDCOM mestre e não dispensará a revisão humana de conteúdo e privacidade.

## Parte 2 — histórias e fotografias

### Pastas de entrada

A proposta cria:

- `entrada/fotos/`: imagens com nome `ID--legenda.ext`. Mais de uma pessoa pode ser indicada separando IDs por `+`. Créditos opcionais ficam em `entrada/fotos/creditos.txt`.
- `entrada/historias/`: uma biografia Markdown por pessoa, nomeada `ID.md`.
- `entrada/blog/`: artigos Markdown no formato de metadados já aceito pelo blog.
- `entrada/LEIA-ME.md`: instruções curtas. Arquivos `_EXEMPLO` são modelos e nunca serão processados.

### O que o processador fará

Um script local e automatizável, `processar_entrada.py`, deverá:

- Conferir se cada ID existe no catálogo público; não aceitar pessoas ausentes ou protegidas.
- Converter fotografias para WebP, remover metadados incorporados e atualizar o índice da galeria usando a lógica já existente no atualizador, sem duplicá-la.
- Inserir ou atualizar biografias com a mesma regra de substituição por ID usada hoje. Rejeitar texto que tente abrir outro bloco `## ID:`.
- Validar artigos com o leitor editorial existente, gerar as páginas estáticas e atualizar os índices de SEO.
- Apagar da pasta de entrada somente o arquivo que tiver sido processado integralmente. Arquivos recusados permanecem para correção.
- Produzir relatório em português, identificando o que foi aceito e o que foi recusado, com motivo.

Os limites exatos de tamanho e formatos de imagem serão definidos na implementação e documentados antes de aceitar arquivos. A implementação deve limitar o tamanho do arquivo e as dimensões para reduzir consumo de memória e impedir arquivos excessivos.

### Workflow do GitHub

O workflow autorizado para esta fase será somente `.github/workflows/atualizar-conteudo.yml`. Ele deverá ser acionado em Pull Requests para `main` que alterem `entrada/**`, originados no próprio repositório. Deve ignorar forks, usar `pull_request` (nunca `pull_request_target`), versões fixas das Actions e permissões mínimas:

- `contents: write`: permite gravar o resultado no branch do PR.
- `pull-requests: write`: permite comentar o relatório no PR.

O workflow instala apenas dependências necessárias, executa o processador, grava um commit no mesmo branch, comenta o relatório e roda os testes e a validação de publicação já existentes. A lógica de processamento ficará em Python testável; o YAML do workflow será apenas a cola que chama esses scripts.

O workflow não terá segredos, não fará chamadas externas além da instalação das dependências, não publicará em `main`, não fará merge e não alterará `validacao-publicacao.yml`. A execução real do GitHub Actions só poderá ser confirmada depois de abrir um PR de teste no GitHub.

## Parte 3 — GEDCOM público saneado

### Geração local e envio controlado

O GEDCOM mestre continuará privado e fora do repositório. A proposta é criar um comando local para selecionar o mestre e gerar um segundo arquivo, separado, contendo somente pessoas elegíveis já publicáveis e os campos necessários ao catálogo público. Esse arquivo saneado poderá ser enviado em `entrada/gedcom-publico.ged`, nunca o mestre.

A geração deverá reaproveitar as funções e os critérios de elegibilidade de `gerar_catalogo.py`, em vez de criar uma segunda interpretação da regra de falecimento. O arquivo público deverá retirar notas, fontes, mídias, contatos, endereços e vínculos com pessoas excluídas. IDs permanentes e numeração pública serão preservados em campos apropriados. Se faltar identidade permanente, o gerador deverá parar e orientar a correção no Atlas; não inventará IDs.

Antes de qualquer envio, uma segunda verificação deverá reler o GEDCOM gerado e rejeitar pessoas sem falecimento documentado, pessoas vivas, notas, mídias, e-mails ou telefones. Testes serão feitos somente com GEDCOM fictício. Um teste de regressão deverá demonstrar que o catálogo obtido do mestre fictício é idêntico ao catálogo obtido do GEDCOM saneado derivado dele.

### Tratamento no Pull Request

Quando o PR contiver `entrada/gedcom-publico.ged`, o workflow deverá revalidá-lo como segunda barreira, gerar catálogo e páginas SEO, e mover o arquivo aceito para `fonte/gedcom-publico.ged`, substituindo a versão pública anterior. O relatório deverá listar pessoas novas, alteradas e retiradas por nome e ID público, além de fotos ou biografias que ficariam sem vínculo.

As proteções existentes serão adaptadas para a ausência do mestre no servidor:

- Retirada de pessoa com foto ou biografia vinculada continuará bloqueada.
- Retiradas restantes só serão aceitas com `entrada/CONFIRMAR-RETIRADAS.txt` contendo exatamente a quantidade de retiradas.
- IDs públicos conflitantes ou reutilizados serão bloqueados.
- A comparação será feita entre o catálogo público anterior e o candidato, usando IDs estáveis, nunca apenas nomes.
- A verificação atual que compara o catálogo anterior com todas as identidades do GEDCOM mestre não pode ser repetida no servidor, pois o mestre não estará disponível. Será substituída por validação estrutural do GEDCOM saneado, comparação entre versões públicas e confirmação explícita de retiradas. Essa limitação e a proteção equivalente deverão ser descritas no relatório e na documentação.

O arquivo saneado é público por definição: antes de enviá-lo, o responsável deve revisar o conteúdo e entender que qualquer pessoa poderá baixá-lo. Mesmo com campos filtrados, nomes, datas, lugares, relações familiares e identificadores públicos podem ser dados pessoais de pessoas falecidas e de seus parentes. Não incluir dados de pessoas vivas, notas livres, fontes privadas, documentos digitalizados ou informações de contato.

## Riscos e controles de privacidade

| Risco | Controle planejado |
|---|---|
| Envio acidental do GEDCOM mestre | O workflow aceitará somente o caminho e nome do GEDCOM saneado; o mestre nunca estará disponível no runner. |
| Pessoa viva ou protegida no arquivo | Regra compartilhada de elegibilidade e segunda leitura independente antes de aceitar. |
| Nota ou mídia com informação privada | Remoção na geração e verificação posterior do conteúdo saneado. |
| Foto ligada a ID incorreto | Conferência de ID no catálogo público e relatório de vínculo. |
| Biografia contendo dados privados | Revisão humana obrigatória; bloqueio de cabeçalho interno `## ID:` e validação do ID público. |
| Exclusão acidental de ficha | Bloqueio de órfãos e confirmação numérica exata das retiradas. |
| Execução de código de fork com permissão de escrita | Ignorar PRs de forks e usar evento `pull_request`, não `pull_request_target`. |
| Alteração de arquivos fora do escopo | Workflow e script limitarão caminhos permitidos; validação existente será executada. |

## Decisões que precisam de revisão do Sinatro

**1. Significado de “galerias”**

- **A)** Uma galeria única, com fotos associadas a uma ou mais pessoas; legenda e crédito descrevem a imagem.
- **B)** Álbuns temáticos separados (por família, evento ou local), além das associações às pessoas.

**Recomendação:** começar pela opção A, que corresponde ao índice atual `galeria/indice.json` e evita criar uma nova organização editorial sem necessidade. Álbuns temáticos podem ser planejados depois, se houver demanda real.

**2. Quem gera o GEDCOM público de falecidos**

- **A)** O script local `preparar_gedcom_publico.py`, usando o mestre privado e as regras já existentes.
- **B)** O Atlas Publicador exporta o recorte e o script local apenas verifica e saneia o resultado.

**Recomendação:** opção A, desde que a implementação consiga reaproveitar com segurança a regra de elegibilidade e preservar os identificadores. O procedimento de atribuição de IDs no Atlas continua sendo uma etapa manual separada, a confirmar. Não enviar o GEDCOM mestre em nenhuma hipótese.

## Limites e critérios de aceite

- O atualizador local permanece disponível e inalterado.
- `data/catalogo-publico.json`, IDs e URLs atuais permanecem intactos durante a Parte 1 e deverão ser preservados nas fases seguintes.
- Nenhuma alteração no Atlas, nas regras de privacidade ou no consentimento de analytics.
- Testes com registros e arquivos fictícios; nunca usar GEDCOM mestre em CI.
- Os três comandos de teste e a validação do catálogo deverão ser executados antes e depois de cada implementação. O resultado deverá ser registrado sem declarar como executado o que não foi rodado.
- A primeira execução do workflow real será no GitHub, após a implementação e abertura de um PR de teste.
