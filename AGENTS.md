# Manutenção do Endogamia Barbalhense

Esta diretriz permanente vale para todo o repositório `jsinatro/endogamiabarbalhense`. Consulte-a antes de cada manutenção.

## Responsabilidades

Apresente o Endogamia Barbalhense como um projeto de genealogia e ancestralidade, com foco na descoberta das raízes, linhagens, parentescos e história das famílias. Evite terminologia de homenagem funerária na identidade editorial e nos textos de navegação.

O Endogamia Barbalhense é um projeto de genealogia, ancestralidade, história familiar e pesquisa documental. O Atlas é o motor oficial de processamento, navegação e visualização genealógica. Seu desenvolvimento interno pertence ao NTA, Núcleo de Tecnologia Ancestral, em `jsinatro/nta`. O portal integra exclusivamente a [edição para visitantes](https://jsinatro.github.io/endogamiabarbalhense/arvore.html).

O trabalho neste repositório abrange página inicial, galeria, biografias, acervo, textos, causos, navegação geral, páginas institucionais, identidade visual do portal e alimentação a partir do GEDCOM mestre com preservação da compatibilidade.

Se uma melhoria exigir mudanças internas no Atlas, interrompa a parte afetada, explique previamente a necessidade e o impacto ao responsável pelo portal e encaminhe a demanda para desenvolvimento no projeto NTA. Aguarde autorização expressa antes de qualquer alteração interna. Preserve essa separação mesmo em reformulações amplas.

## Proteção do Atlas

- Preserve os motores de ascendência e descendência, o leque Sosa-Stradonitz, os cálculos de parentesco e as relações genealógicas.
- Preserve a navegação entre pessoas e famílias, a integração entre fichas, biografias e árvores, os identificadores estáveis e os endereços compartilháveis.
- Preserve zoom, centralização, movimentação, renderização, desempenho, identidade visual e logotipo exclusivo do Atlas.
- Preserve a estrutura dos dados, a interface de integração e as regras de privacidade e publicação. Não reescreva, simplifique ou substitua a lógica do motor.
- Incorpore novas versões de forma controlada, com revisão das diferenças e testes da edição pública. Nunca copie integralmente a edição particular ou comercial para o portal.

## Privacidade na origem

O GEDCOM mestre é a fonte oficial de genealogia e permanece privado, fora do repositório público. Ele nunca deve ser enviado, nem mesmo em branch ou Pull Request. A única cópia GEDCOM autorizada no repositório é `fonte/gedcom-publico.ged`, produzida localmente por `preparar_gedcom_publico.py` a partir do mestre. O arquivo temporário de contribuição é `entrada/gedcom-publico.ged`; ele também deve conter exclusivamente o recorte saneado. Nunca coloque o mestre nessa pasta: o repositório é público e o conteúdo de um Pull Request pode ser visto antes da execução do workflow.

O exportador deve reutilizar as regras de elegibilidade e identidade de `gerar_catalogo.py`, retirar notas, fontes, mídia e dados de contato, preservar apenas IDs permanentes já autorizados e interromper quando houver pessoa elegível sem identificação permanente. Antes de gravar, deve reconstruir o catálogo a partir do GEDCOM saneado e exigir igualdade com o catálogo gerado diretamente do mestre. O workflow revalida o arquivo recebido, compara IDs e vínculos com o catálogo anterior, bloqueia pessoas com fotos ou biografias órfãs e exige confirmação numérica exata para retiradas intencionais.

Na validação de transições, inconsistências genealógicas de vínculo já presentes no catálogo de referência podem ser preservadas, mas somente quando os mesmos alertas permanecem inalterados. Não permita novos alertas de grafo nem flexibilize verificações de estrutura, privacidade, identidade ou aliases.

Verifique os arquivos finais antes da publicação, inclusive nomes, datas, vínculos, textos livres, mídias, índices e arquivos acessíveis diretamente ou em cache. Ocultar informações na tela é insuficiente.

Mantenha o Atlas do portal exclusivamente em modo visitante, para leitura. Nunca habilite edição de pessoas ou famílias, importação ou exportação do GEDCOM mestre, acesso a dados particulares ou protegidos, nem funções administrativas ou comerciais.

## Verificações antes e depois de cada atualização

1. Antes de editar, confira a versão atual no GitHub e identifique as dependências de cada arquivo previsto. Registre a revisão anterior para restauração. Limite a mudança aos arquivos necessários.
2. Verifique especialmente `arvore.html`, `atlas-visitante.css` e `atlas-logo.svg`. Confira também os pontos de integração existentes, como `tema-v9.css`, `galeria.js`, `galeria/indice.json`, `biografias.md`, `data/catalogo-publico.json`, `portal-v9.js`, `sw.js` e os scripts de atualização. Reconheça novas dependências quando a estrutura mudar.
3. Evite mudanças desnecessárias em arquivos compartilhados. Restrinja estilos e eventos do portal às páginas e aos componentes correspondentes. Uma troca de paleta do portal deve preservar os estilos internos, gráficos e controles do Atlas.
4. Revise as diferenças, os links, a navegação, os temas visuais e a privacidade. Se houver possibilidade de impacto no Atlas, teste os três gráficos em computador e celular. Confira ascendência, descendência e leque, seleção de pessoa, abertura de fichas, zoom, centralização, deslocamento e legibilidade. Confira também a navegação por links diretos e a consulta somente para leitura.
5. Mantenha a alteração reversível pelo histórico do GitHub. Informe os arquivos modificados, as verificações realizadas, eventuais testes pendentes e qualquer impacto sobre o Atlas. Não declare um teste concluído sem executá-lo.

## Identidade e sincronização das páginas

Mantenha o cabeçalho, a navegação e o rodapé em sincronia entre `index.html`, `galeria.html`, `arvore.html` (somente a moldura externa do Atlas) e `404.html`, utilizando `portal-navigation.css` e `portal-navigation.js`. O rodapé compartilhado reúne Sobre, contato e redes sociais; não recrie uma seção ou item de menu separado para Sobre. Preserve os endereços legados que apontam para `#sobre`.

## Estatísticas e privacidade

A medição GA4 G-2D39DR9BCR é opcional, com consentimento prévio (modo básico), recusa equivalente e retirada no rodapé. As páginas públicas e o template SEO carregam exclusivamente o controlador local `analytics-consent.js`. A tag Google é isolada em `analytics-frame.html` com sandbox sem acesso à origem, aos registros, URLs, títulos e formulários do portal. Somente categorias genéricas de página e identificadores aleatórios de sessão são permitidos. Não introduza outras tags, leitura de dados genealógicos, parâmetros atribuíveis a pessoas, buscas, publicidade ou personalização. Mantenha os redirecionamentos sem medição para não duplicar visitas; conte a página final.
