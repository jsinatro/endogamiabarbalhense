# Fase 1 — Integridade e publicação transacional

## Escopo e revisão

Base técnica: `11873367dfbbb1151e10a839a9bbe2242acb8ea4` (fase 0, ramificação
`auditoria/validacao-publicacao-v1`). A base pública em main era
`dd55e212f553b42aeec29b0d45dd2f15890bfc4b` na revisão. Esta mudança não
altera catálogo público, fontes, biografias, fotografia, Atlas Visitante,
livro, interface do portal, nem a distribuição NTA.

## Fluxo local que substitui a gravação antecipada

1. Confirme o repositório oficial e uma cópia limpa (inclusive o índice Git).
   O atualizador verifica URLs de leitura e envio, autor Git e revisão remota.
   Se o código mudou ao sincronizar, reinicie o atualizador.
2. Escolha GEDCOM, biografia e/ou fotografia, ou prepare uma postagem. O
   gerador lê o mestre privado somente em memória; pode preparar catálogo,
   índices e páginas SEO. Não escreve na pasta de trabalho.
3. O módulo `publicacao_transacional.py` monta uma árvore Git com um índice
   temporário, valida os caminhos e o catálogo, e cria **um único commit
   local** com os arquivos autorizáveis. A referência local
   `refs/endogamia/publicacao-pendente` preserva o rascunho mesmo ao fechar e
   reabrir o programa. Nenhum arquivo bruto GEDCOM é incluído; não exporte
   essa ref nem faça push --mirror. O rascunho ainda não é uma publicação.
4. Na janela de revisão, confira contagem de pessoas, famílias, aliases e
   arquivos criados, modificados e retirados. Texto livre e fotografias
   exigem revisão humana da procedência, privacidade e direitos. Retirada
   de fichas e de páginas derivadas exige confirmação separada. Só o botão
   **Confirmar publicação no GitHub** autoriza o envio.
5. O atualizador confere novamente a revisão remota e envia apenas o commit
   revisado a main, sem force-push. Se o GitHub mudou, o envio fica bloqueado.
   Um push rejeitado ou interrompido mantém o rascunho. Antes de tentar
   novamente, verifica o SHA remoto: se já foi enviado, não duplica o commit.
6. Com o SHA remoto confirmado, a cópia local avança por fast-forward.
   Se esse passo falhar, a revisão permanece recuperável; não é feito reset,
   stash, clean nem exclusão automática de arquivos. O botão **Descartar
   revisão** apaga somente a referência local, não reverte um envio.
   O GitHub Pages atualiza o site depois do commit; o deploy não é verificado
   por esta rotina.

Para auditar um rascunho, sem enviá-lo (no repositório local):

```sh
git log -1 refs/endogamia/publicacao-pendente
git diff --stat refs/endogamia/publicacao-pendente^ refs/endogamia/publicacao-pendente
git diff --name-status refs/endogamia/publicacao-pendente^ refs/endogamia/publicacao-pendente
```

Consulte diferenças de arquivos específicos em ambiente local. O commit
preparado contém apenas o material selecionado para publicação, que ainda
pode exigir revisão. O Git pode conservar objetos descartados até a coleta
normal; não o considere uma ferramenta de apagamento seguro, criptografia
ou remoção do histórico público.

As rotinas independentes `gerar_catalogo.py` e `gerar_seo.py` continuam
sendo geradores para uso controlado/testes, não um publicador transacional.
Para validar sem gerar, utilize `--somente-validar`. Não execute scripts
de geração na pasta pública em substituição ao atualizador.

## Validação e tratamento das pendências

- O catálogo v1 tem campos/formatos autorizados: campos extras, JSON
  ambíguo (chaves repetidas), novas identidades internas expostas, perda
  ou troca de aliases e novos IDs sem numeração pública são bloqueados.
  Identificadores já públicos continuam compatíveis com o Atlas.
- Ponteiros explícitos INDI/FAMC/FAMS incoerentes com FAM e filhos repetidos
  em uma família são bloqueados. Origem explicitamente adotiva, de acolhimento,
  outra qualificação ou contestada que o v1 não consegue representar
  também exige revisão. Não se deduz filiação biológica quando o tipo
  falta; esta versão continua sendo um recorte documental não tipado.
- Nenhum alerta é corrigido por heurística. Nenhum documento original ou
  relacionamento comprovado é removido pelo corretor.
- A estrutura pública existente apresenta 17 divergências de origem e
  uma associação parental/conjugal incompatível. Esses são **alertas
  estruturais**, não conclusões históricas. O catálogo anterior permanece
  exatamente igual; o CI permite somente sua exceção byte a byte. Uma
  projeção modificada deve passar sem essas pendências, sem novos problemas
  e sem perda de aliases de pessoas retidas.
- Identifique os casos em ambiente local:
  `python3 validar_publicacao.py data/catalogo-publico.json --detalhes`.
  Confronte cada alerta com as famílias e documentos do mestre privado,
  usando Crivo/Atlas; registre decisão, tipo de relação, fonte/assento,
  justificativa, data e estado (confirmado, hipótese, refutado ou pendente).
  Não publique o relatório privado nem escolha um vínculo para passar no
  teste. Quando confirmado, corrija no mestre com autorização e gere uma
  nova projeção; quando incerto, mantenha pendente, sem inventar ou excluir.
  O schema v2 deverá representar origens múltiplas e qualificações com
  proveniência; o v1 não pode fazê-lo com segurança.
- A proteção contra GEDCOM antigo considera identidades permanentes,
  não nomes ou XREFs. A retirada de uma pessoa ainda presente e protegida
  requer consentimento; fotos e biografias vinculadas bloqueiam uma retirada
  que as deixaria órfãs. Apenas HTML derivado constante do manifesto e
  elegível para retirada pode ser apagado, com confirmação.
- O catálogo e a checagem por caminhos não provam a ausência de qualquer
  informação privada em arquivos editoriais, imagens, arquivos compactados
  ou histórico. A revisão humana permanece obrigatória.

## Testes e aceite

```sh
python3 -m unittest discover -s tests -v
node --test tests/*.cjs nta/nexo/tests/*.js
python3 validar_publicacao.py data/catalogo-publico.json --detalhes
```

As integrações Git dos testes usam exclusivamente repositórios temporários
e bare locais com registros fictícios: preparação sem alteração do índice
e da pasta, cancelamento, reinício, arquivo ignorado, falha de gravação,
rejeição do remoto, concorrência, resposta de push perdida, falha no
fast-forward, retirada confirmada, caminhos não autorizados e projeções
inválidas. Nenhum teste publica no GitHub.

**Limites do aceite:** a branch de trabalho não deve ser mesclada sem
aprovação. Teste restaurar o backup real e rodar a validação com o mestre
atual no computador privado. Não se presume que os 18 alertas foram
documentalmente resolvidos, que uma configuração obrigatória de proteção
de main esteja ativa, ou que o Publicador local do NTA use este fluxo.
O desenvolvimento interno do Atlas/NTA deve ser autorizado e homologado
separadamente. Não existe garantia de remoção do histórico/caches de
terceiros nem de publicação atômica em todos os servidores GitHub Pages.
