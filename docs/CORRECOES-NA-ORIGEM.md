# Correções para acertar na origem

Anoto aqui o que eu corrijo no catálogo público do site e que ainda precisa
ser acertado no GEDCOM mestre. Sem esse acerto, a próxima exportação desfaz
a correção.

## Maria de Sousa Lima — fichas fundidas (2027-01-01)

No catálogo público havia duas fichas da mesma pessoa:

- `EB-13` — Maria de Sousa Lima, nascida em 2 de maio de 1914, em Barbalha,
  filha de Raymundo Alves de Sousa e Ana Vidal de Lima, casada com Severino
  Saraiva de Sousa, falecimento registrado só como 1994, sem local, 4 filhos.
- `GDWY-F1L` — a mesma Maria, mesmos pais, mesmo nascimento e mesmo marido,
  falecimento em 8 de agosto de 1996, em Barbalha, 7 filhos.

Fundi as duas mantendo `GDWY-F1L` como ficha principal: é a mais completa,
tem o falecimento com data e local e o ID do FamilySearch. Os 11 filhos das
duas fichas ficaram reunidos nela, os nomes alternativos também (Maria,
Maria Saraiva de Sousa e Mãe Maria), e `EB-13` virou apelido apontando para
`GDWY-F1L`, para os endereços antigos continuarem chegando na ficha certa.

O falecimento que ficou é 8 de agosto de 1996, por ser o registro mais
completo. O ano de 1994 da outra ficha não foi conferido em documento: se o
óbito certo for 1994, é corrigir no mestre e me avisar.

**Para acertar no mestre:** fundir os dois registros de Maria de Sousa Lima
num só, conferindo o ano do falecimento (1994 × 1996) no documento, e
exportar de novo. Observação: entre os 11 filhos há Manuel Severino de
Sousa e Manoel Severino de Sousa com as mesmas datas de nascimento e
falecimento — parece outra duplicata, que eu não fundi.

## Auditoria de duplicatas (2027-01-01)

Varri o catálogo inteiro por nome normalizado com mesmo ano de nascimento,
mesmo cônjuge com mesmos pais, datas exatas coincidentes e ID do
FamilySearch repetido (nenhum). Fundi só as duplicatas claras, mantendo a
ficha mais completa, reunindo relações e nomes alternativos e deixando o
endereço antigo redirecionando para a principal:

- `EB-12-13-10` Manoel Severino de Sousa → `GDCS-N72` Manuel Severino de
  Sousa: mesmos pais, nascimento (26 abr 1949), falecimento (31 ago 2007) e
  nome alternativo "Jesus"; a principal tem o local do falecimento e o ID
  do FamilySearch.
- `EB-14-15-4` Maria de Lourdes de Sousa → `GDPY-YH7` Maria Lourdes de
  Sousa: mesmos pais, nascimento (28 abr 1937) e falecimento (29 mar 2023);
  a principal tem cônjuge, local do falecimento e ID do FamilySearch.
- `GLV4-YLQ` Maria Alves de Sousa → `GLV4-G7F` Maria Alves de Sousa: fichas
  idênticas (mesmos pais, nascimento em 9 jan 1885 em Barbalha, sem
  cônjuge nem filhos); cada uma tem um ID do FamilySearch, então conferir
  no mestre qual ID fica.
- `PF18-N8K` João Saraiva do Monte → `P6FT-1D7` João Saraiva do Monte:
  mesmo nascimento (1871), mesma esposa e falecimento em 1899 no Crato; a
  principal tem mês do falecimento e local de nascimento, e o pai da outra
  ficha foi reunido nela.
- `EB-EXT-21411` Maria Alves de Sousa → `EB-EXT-21379` Maria Alves de
  Souza: mesmo nascimento (17 nov 1924 em Barbalha); a principal tem os
  pais, e o cônjuge da outra ficha foi reunido nela.

Com isso o catálogo público foi de 1.121 para 1.116 pessoas e de 436 para
435 famílias.

**Para acertar no mestre:** fundir cada par acima num registro só antes da
próxima exportação, conferindo em especial o ID do FamilySearch que fica
para Maria Alves de Sousa (1885).

### Possíveis duplicatas — não fundi

- José Alves de Sousa `EB-18` (1860) × `PZMB-KYD` (c.1846): mesmos pais e
  mesmo falecimento (10 fev 1905), mas nascimentos e famílias diferentes.
  Conferir se são irmãos homônimos ou a mesma pessoa com nascimento errado.
- Antônio Severino de Sousa `EB-6-7-3` × Antônio Milton de Sousa
  `GDKT-KDD`: mesmo pai, nascimento (15 set 1965) e falecimento (1985),
  nomes do meio diferentes e mãe ausente nas duas. Conferir o nome certo.
- Manoel Alves de Sousa `LZFR-HWZ` × Manoel Benício Alves `G69W-M23`:
  mesmos pais e nascimento (25 set 1900 em Barbalha); uma ficha tem local
  de falecimento em Barbalha sem data, a outra falecimento em 1970 em
  Barra do Piraí, cônjuge e filhos. Conferir se é a mesma pessoa.
- Cândida Olindina da Nóbrega `9SQH-SB5` (1880) × Anna Maria Casimiro
  `GL2S-9ZY` (1886): mesmas pais e mesmo marido. Podem ser irmãs casadas
  em sequência com o mesmo homem; conferir os casamentos antes de fundir.

Homônima que deixei como está: as duas "Maria" nascidas em 1930 em Sousa
(`PH58-DZR` e `P6HD-WHX`) têm pais diferentes, e só uma tem falecimento
registrado — são pessoas distintas até prova em contrário.
