# Atlas das Linhagens — piloto 0.1

Experiência independente, centrada em pesquisa genealógica documental, sem reproduzir o FamilySearch.

## Publicação

Este piloto está na rota `/atlas-linhagens/` do portal GitHub Pages já existente, sem modificar a página inicial. Usa exclusivamente `../familiasousa/familia.json`, que é a cópia pública previamente anonimizada do GEDCOM. O GEDCOM mestre não foi incluído.

Funcionalidades: busca por nome e local, ficha biográfica derivada dos campos, datas, pais, cônjuges, filhos e instalação offline após o primeiro carregamento.

## Limitações

Não há importação de GEDCOM na interface, fontes documentais individualizadas nem mecanismos de colaboração. A proteção visual e o bloqueio de fichas não garantem anonimato das relações residuais no JSON público. Recomenda-se reforçar a política de publicação para pessoas vivas antes de um lançamento independente.

## Implantação futura

Para um repositório independente, sugere-se `atlas-das-linhagens` no usuário `jsinatro`. A implantação no Cloudflare Pages requer acesso ao projeto Cloudflare; ela não é necessária para a versão estática GitHub Pages.
