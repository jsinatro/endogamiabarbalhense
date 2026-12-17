# Fase 2 — Base do modelo genealógico de pesquisa v2

## Escopo e compatibilidade

Base oficial aprovada (fases 0 e 1): `68e6c51c61f04b09e2436e2f351e5c9499e78d96`.
Desenvolvimento da fase 2 em uma ramificação separada, sem substituir
`data/catalogo-publico.json` nem mudar o atualizador transacional,
o Atlas Visitante, o livro ou a distribuição NTA.

O novo contrato está em `schemas/genealogia-v2.schema.json` (JSON Schema
Draft 2020-12). O módulo Python `modelo_genealogico_v2.py` implementa uma
**base de pesquisa local e somente leitura na origem**, não um publicador.
Duas modalidades ficam explicitamente separadas:

| Modalidade | Origem | Significado |
| --- | --- | --- |
| `private-gedcom` | GEDCOM UTF-8 privado | Observações extraídas do arquivo original, com linha e SHA-256 da revisão |
| `v1-observation` | Catálogo v1 já público | Observações dos campos existentes, com JSON Pointer e SHA-256 da revisão |

Ambas carregam `schemaVersion: 2` e `publicationReady: false`. Não há rota
web, API remota, servidor ou integração automática com a publicação. O v1
continua sendo a interface da edição pública do Atlas.

## Estruturas

- **Pessoas**: XREF local no GEDCOM, ou ID canônico existente no v1.
  O XREF e a linha só são válidos na revisão identificada por SHA-256;
  não constituem identidade permanente entre exportações.
- **Identidades**: referências REFN, IDs FamilySearch/Atlas explícitos e
  a ponte `FamilySearch ID: …` em notas diretas ou compartilhadas.
  Cada declaração guarda valor original, normalização quando reconhecida,
  pessoa e localização da evidência. Repetições entre pessoas são alerta,
  nunca fusão automática. Aliases públicos anteriores são preservados na
  modalidade v1; nenhum novo alias público é atribuído pelo modelo privado.
- **Famílias**: um registro por FAM explícito da origem, inclusive famílias
  com múltiplos vínculos de origem, sem preenchimento de pais ausentes.
- **Relações**: uma observação por ponteiro FAMC/FAMS/CHIL/HUSB/WIFE, com
  direção, papel, qualificações e linha do original. HUSB/WIFE registram
  papéis da família; não fabricam casamento formal. PEDI e STAT são
  preservados literalmente. Não se deduz que uma relação de tipo ausente
  seja biológica, nem se transforma a existência de uma citação em prova.
  As declarações inversas permanecem separadas; divergências, ausências
  e múltiplas origens são sinalizadas, não resolvidas por heurística.
- **Eventos**: eventos reconhecidos de INDI/FAM com data/local/atributos
  literais, incluindo datas aproximadas, intervalos e alternativas.
  Tipos fora do conjunto reconhecido permanecem nos atributos e no arquivo
  original; não são descartados da origem.
- **Fontes e repositórios**: registros SOUR/REPO explícitos.
- **Citações**: ponteiro de fonte, texto literal/atributos, contexto e linha.
  Quando a citação está aninhada em um evento ou membro de família,
  referencia também aquela declaração específica. Uma fonte inexistente,
  citação inline ou ausência de citação não gera documento fictício.
- **Pendências**: referência e evidência de origem quando disponível. A
  saída padrão do programa mostra apenas contagens e códigos; não nomes,
  IDs de pessoas, conteúdo de notas ou dados dos documentos.
- **Revisões**: decisões privadas adicionadas pela função `record_review`,
  com autor informado, data, justificativa, citação e estado:
  `confirmed` (confirmado pelo pesquisador), `hypothesis`, `refuted`,
  `pending`. Nenhuma decisão é inferida automaticamente; as declarações
  importadas possuem estado estrutural separado (`recorded`,
  `unresolved`, `conflicting`). O método cria uma nova versão em memória
  e acrescenta a decisão ao histórico, sem apagar as anteriores nem alterar
  a declaração. Para confirmar/refutar, exige citação vinculada àquela
  declaração e fonte identificada; confirmação de vínculo estruturalmente
  pendente é bloqueada. Isso não autentica o documento nem a conclusão
  humana. O histórico não é um log criptograficamente inviolável.

A modalidade v1 contém **observações**, não famílias reconstruídas. Na
revisão auditada, produziu:

| Métrica | Resultado |
| --- | ---: |
| Pessoas com ID canônico preservado | 1.122 |
| Aliases preservados | 817 |
| Declarações de identidade observadas | 1.217 |
| Vínculos direcionados observados | 3.287 |
| Famílias informadas pela metadata do catálogo | 437 |
| Registros FAM explicitamente disponíveis no v1 | 0 |
| Divergências de origem | 17 |
| Vínculo parental/conjugal incompatível | 1 |

Os 3.287 itens são declarações direcionadas, não relações únicas.
Zero registros FAM no adaptador v1 não significa exclusão nem ausência
histórica de famílias: o formato v1 não fornece os respectivos registros
completos. O mesmo vale para eventos e citações explícitas no adaptador;
os campos de data/local já públicos permanecem nos atributos.

## Como testar localmente

Requer Python 3.10+ e Git para as verificações integradas de teste.
Não requer servidor, conexão de rede ou acesso ao FamilySearch.

Análise apenas agregada do catálogo público existente:

```sh
python3 modelo_genealogico_v2.py catalogo-v1 data/catalogo-publico.json
```

Análise apenas agregada do mestre **fora de qualquer repositório Git**:

```sh
python3 modelo_genealogico_v2.py gedcom '/pasta/privada/mestre.ged'
```

Exportação opcional para análise privada, com nome novo obrigatório:

```sh
python3 modelo_genealogico_v2.py gedcom '/pasta/privada/mestre.ged' \
    --saida-privada '/pasta/privada/pesquisa.genealogia-privada.json'
```

A exportação cria um novo arquivo completo (sem sobrescrever, usando
permissão local restrita e criação por link exclusivo no mesmo diretório).
Pode conter vivos, fontes, nomes, notas, identificadores e informações
sensíveis: **não copie o JSON ou o mestre para GitHub, Sites, pasta pública
ou cache**. O padrão de nome é ignorado pelo Git e rejeitado pelo CI;
isso não detecta todos os possíveis arquivos renomeados nem substitui
criptografia, controle de acesso, backup ou revisão humana.

O leitor aceita UTF-8 (incluindo BOM, linhas LF/CRLF/CR, sem newline final;
ASCII declarado apenas quando compatível), exige HEAD/TRLR e rejeita
hierarquia inválida e XREF duplicado. Outras codificações precisam de
conversão local controlada, preservando o original. A reconstrução dos bytes
originais foi testada, inclusive extensões desconhecidas; **não é ainda
um exportador GEDCOM editável**. Para editar/conciliar, use apenas o mestre
privado, com backup, decisão humana e procedimento NTA autorizado.

### Contrato para revisão privada

A API abaixo é para integração local futura. `subject_id` e os IDs de
citação devem vir do próprio modelo privado, nunca de exemplos inventados
sobre pessoas reais.

```python
from modelo_genealogico_v2 import record_review

# Valores de revisão explicitamente fornecidos pelo pesquisador.
revisado = record_review(
    modelo, subject_id,
    status=estado_documental,
    citation_ids=citacoes_revisadas,
    reviewer=nome_do_revisor,
    reviewed_at=data_iso_da_revisao,
    rationale=justificativa_documental,
)
```

Essa API não escreve no GEDCOM, não seleciona uma relação concorrente,
não concede autorização de publicação e não modifica o catálogo v1.

## Integração futura e critérios de aceite

1. **Crivo**: consumir observações e pendências por revisão da origem,
   reconciliar com o relatório privado sem converter alerta em decisão.
2. **Nexo**: usar a ponte de identidades com proveniência; exigir
   correspondência explicitamente revisada antes de qualquer mesclagem.
   XREF local não basta para identificar uma pessoa em dois mestres.
3. **Atlas (NTA)**: consumir famílias, eventos e vínculos qualificados
   mantendo o modo visitante v1 e os endereços permanentes até uma
   homologação de compatibilidade. Não substituir a árvore atual.
4. **Publicador**: desenvolver uma projeção pública v2 com autorização
   explícita de cada campo/vínculo/citação/mídia, IDs públicos estáveis,
   testes de privacidade e compatibilidade. Não utilizar este modelo
   privado como JSON público ou como entrada direta de cálculos de
   consanguinidade. Ausência de evidência não significa parentesco zero.
5. **Homologação**: mestre verdadeiro e backup restaurado no computador
   privado, comparação de edição/exportação GEDCOM real (ainda não
   implementada, fora da presente base), revisão das 18 pendências,
   validação das interfaces desktop/móvel após integração.

Os passos 1–3 que envolvem implementação interna de aplicativos pertencem
a `jsinatro/nta`. Devem ser autorizados, desenvolvidos e testados
separadamente conforme AGENTS.md. Esta entrega é a base técnica
do modelo v2; a fase 2 integral ainda depende dessas etapas.

## Testes

```sh
python3 -m unittest discover -s tests -v
node --test tests/*.cjs nta/nexo/tests/*.js
python3 validar_publicacao.py data/catalogo-publico.json --referencia data/catalogo-publico.json
```

Testes v2 usam registros fictícios e repositórios temporários, incluindo
round-trip de bytes, múltiplas origens, filiação qualificada/contestada,
fontes, vínculo exato de citação, identidade compartilhada sem fusão,
preservação dos aliases, revisão documental explícita e exportação
privada exclusiva. A validação formal do schema é exercitada quando
`jsonschema` está instalado; as invariantes internas não dependem dele.
O teste de fotografia da fase 1 é opcional quando Pillow não está
instalado. A execução local de referência teve 68 testes Python e 12
JavaScript aprovados, inclusive schema e fotografia. A validação estrita
do v1 permanece com os 18 alertas históricos; a exceção só é permitida
quando o catálogo permanece idêntico ao da base.

O GEDCOM mestre real não foi acessado ou homologado. Nenhum dado
genealógico novo foi publicado e nenhuma informação histórica foi corrigida
automaticamente.
