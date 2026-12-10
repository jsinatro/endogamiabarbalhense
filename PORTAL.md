# Portal Endogamia Barbalhense

## Pastas e publicação

O portal oficial e a árvore genealógica são publicados no mesmo repositório GitHub Pages. O portal carrega a folha de estilo, o módulo de consulta e o JSON do motor por caminhos relativos. O catálogo permanece em um único arquivo.

| Pasta | Responsabilidade |
| --- | --- |
| / | Home editorial, narrativa original, galeria, metodologia e livro |
| js/familia.js | Busca, ficha, calendário, galeria, parentesco e navegação |
| familiasousa/ | Motor interativo e cópia pública de familia.json |
| familiasousa/assets/ | design-system.css, catalogo.js, arvore.js e parentesco.js |
| galeria/acervo/ | Fotografias autorizadas em WebP, vinculadas por IDs em fotos-acervo.js |
| livro/ | Capítulos da pesquisa e índice integrado ao catálogo |
| tests/ | Testes de layout e integridade do portal |
| familiasousa/tools/ | Exportação da cópia pública a partir de um JSON mestre privado |

Para testar no Linux, abra um terminal na raiz do repositório e execute:

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

Abra http://127.0.0.1:8000/ ou http://127.0.0.1:8000/familiasousa/?ego=0 para consultar Reinaldo. O GitHub Pages publica a raiz da branch main; o motor está na subpasta familiasousa/.

## Dados e método

- A consulta de uma ficha por ID usa dicionário. O autocomplete indexa prefixos de palavras e cruza listas de candidatos quando há vários termos. O custo depende dos termos e resultados.
- A base identifica 0 como ID de Reinaldo Alves de Sousa. Ele ocupa a posição Sosa 1. Para escolher outra referência editorial, configure meta.sosaRoot. Trocar a raiz do grafo altera a exploração e mantém a referência editorial.
- O implexo apresentado é a proporção de posições ascendentes documentadas repetidas, excluindo a raiz. A contagem percorre até 16 gerações, preserva ocorrências distintas e interrompe ciclos. O valor sempre se refere à pessoa indicada.
- O painel conta as gerações distintas informadas no arquivo. Os sobrenomes são agrupados pelo último componente do nome público. Sobrenomes compostos precisam de campos próprios para agrupamento rigoroso.
- A calculadora enumera caminhos consanguíneos simples que sobem até um ancestral comum e descem, sem repetir pessoas. Dois ascendentes de um casal compartilhado geram dois caminhos documentais. A enumeração ocorre em worker, em páginas de 20. O número de caminhos pode crescer exponencialmente. Uma ligação conjugal encontrada pelo caminho mínimo da rede é apresentada à parte. Certos vínculos como adoção exigem campos de tipo de filiação para distinção.
- A demografia considera os indivíduos únicos da sub-rede exibida. Somente birthPlace e deathPlace são atribuídos aos respectivos eventos. O campo place fica na categoria de localidade sem evento identificado. A longevidade é uma estimativa pela diferença entre anos.
- O JSON público conserva IDs e vínculos, mas remove campos biográficos das pessoas marcadas como vivas. Para atualizar a base, parta do mestre privado e gere a cópia de publicação com `python3 tools/exportar_publico.py /caminho/mestre.json familia.json` dentro da pasta do motor. A qualidade dessa proteção depende da classificação de cada registro. O histórico anterior de Git e o texto livre de capítulos e legendas exigem revisão editorial própria.
- O modo de inspeção lê JSON local no mesmo esquema e não altera o acervo. Links de compartilhamento correspondem à base pública.
- A leitura diplomática do batismo é provisória e identifica os trechos incertos. O capítulo 5 e o briefing divergem sobre o ano da morte de Frei Murilo.

A descrição da numeração pode ser confrontada com a apresentação dos Archives départementales de la Charente-Maritime em https://la.charente-maritime.fr/actualites/genealogie-partez-recherche-vos-ancetres .

## Famílias prioritárias

Sousa, Saraiva, Viardo, Vidal de Lima, Caldas, Vieira Cavalcante, Gonçalves, Lima e Melo. A seleção por sobrenome é uma porta de entrada para o catálogo, não uma prova de parentesco. A filiação e as fontes devem ser conferidas nas fichas. A revisão do GEDCOM mestre é uma etapa separada da manutenção editorial do portal.
