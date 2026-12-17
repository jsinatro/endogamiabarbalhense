# Fase 0 — segurança e validação genealógica

A continuação técnica está em [Fase 1 — publicação transacional](FASE_1.md).

Base de restauração do código: `dd55e212f553b42aeec29b0d45dd2f15890bfc4b`. A implementação é isolada na branch `auditoria/validacao-publicacao-v1`. O catálogo, as biografias, a galeria, o Atlas Visitante e a distribuição NTA não foram alterados.

## 1. Identifique e proteja o mestre (no computador local)

Feche o editor da árvore, confirme que está usando o GEDCOM mestre atual, não o recorte público nem uma cópia antiga. Mantenha GEDCOM e backups **fora de qualquer pasta Git**. Escolha uma pasta de backup privada existente, de preferência num disco externo. Nunca envie o mestre, os relatórios de pendências, os manifestos de backup, as notas ou os anexos privados ao GitHub.

Os comandos abaixo são executados a partir da pasta de testes do repositório (em uma cópia separada da instalação oficial).

```bash
python3 backup_mestre.py criar '/caminho/privado/mestre.ged' '/caminho/privado/backups'
```

O programa cria uma pasta exclusiva, que contém uma cópia do GEDCOM e um manifesto de verificação com data, origem, tamanho e SHA-256. O original não é editado. Copie o caminho da pasta retornada e use-o nos próximos comandos:

```bash
python3 backup_mestre.py verificar '/caminho/privado/backups/PASTA-RETORNADA'
python3 backup_mestre.py restaurar '/caminho/privado/backups/PASTA-RETORNADA' '/caminho/privado/restaurado-teste.ged'
```

A restauração cria um arquivo novo, nunca sobrescreve o mestre e confere o SHA-256. Abra a cópia restaurada no editor para homologar também a leitura genealógica, sem adotá-la automaticamente como mestre. O backup contém informações privadas: mantenha-o em armazenamento sob seu controle, com criptografia quando aplicável e cópias independentes (estratégia 3-2-1). O utilitário não implementa criptografia nem cópia remota e não garante consistência se o editor continuar gravando durante a cópia; por isso feche o editor antes.

## 2. Audite sem escrever arquivos

Catálogo público (inclui os IDs públicos das pendências, apenas na saída local):

```bash
python3 validar_publicacao.py data/catalogo-publico.json --detalhes
```

Mestre privado, em memória, sem criar catálogo:

```bash
python3 gerar_catalogo.py '/caminho/privado/mestre.ged' --previous data/catalogo-publico.json --somente-validar
```

A saída indica apenas projeção validada ou pendências. O mestre nunca é modificado. Se houver uma falha, revise com o Crivo/Atlas, consultando as fontes. A lista de IDs internos e nomes eventualmente exibida pelo gerador é de uso **privado**. Não cole em issues, pull requests ou commits.

## 3. Política

- Bloqueia referências internas GEDCOM duplicadas, identidades permanentes concorrentes ou duplicadas (inclusive entre indivíduos protegidos), ciclos de filiação, vínculos de origem divergentes e referência parental/conjugal simultânea.
- Bloqueia famílias com papéis incompatíveis ou referências ausentes. Não escolhe uma família concorrente nem aplica uma fusão.
- Família protegida que produziria um vínculo público, ou restrição em campo pessoal projetado: impede geração até revisão. Uma família restrita que não produziria nenhum vínculo público permanece fora do recorte. A regra é conservadora e pode exigir revisão do mestre.
- Para novos indivíduos, exige numeração de publicação REFN; IDs Atlas/FamilySearch privados não passam a ser URLs. Identificadores públicos legados continuam resolvidos pelo catálogo anterior. O identificador central reservado é preservado.
- Datas, locais, filiação e fontes não são corrigidos automaticamente. A validação estrutural não comprova a evidência documental, não cobre todas as variantes GEDCOM e não substitui revisão de texto livre/mídia.
- Pendências conhecidas da revisão atual: **17 relações de origem divergentes e 1 associação parental/conjugal**. Nenhum registro foi retirado ou corrigido. A geração de uma nova projeção inconsistente fica bloqueada; a leitura e consulta atuais, fotos e biografias permanecem intactas.
- Nos pull requests, o catálogo histórico idêntico byte a byte ao da base pode manter essas pendências para revisão. Assim, alterações de código/documentação não ficam impossibilitadas. Qualquer alteração do catálogo exige validação sem pendências. O check não faz deploy e não protege main por si só: requer configuração explícita de branch protection/ruleset para tornar-se obrigatório, após autorização.
- A checagem de arquivos rastreados é por nome/caminho, não inspeciona integralmente conteúdos, arquivos compactados nem o histórico Git. GEDCOM fictício NTA possui duas rotas já autorizadas. Não se trata de garantia de ausência de dados privados.

## 4. Verificações e publicação

```bash
python3 -m unittest discover -s tests -v
node --test tests/*.cjs nta/nexo/tests/*.js
```

Os testes adicionais usam apenas dados sintéticos. O workflow `Validação de publicação (sem deploy)` é somente leitura e não publica nenhuma alteração. O atualizador local apresenta a lista de pendências, sem gravar catálogo se o gerador falhar. A integração do serviço Atlas Publicador local do NTA e a proteção obrigatória de main precisam de homologação separada; não se pressupõe que estejam configuradas.

A fase 1 implementa a transação no Atualizador do portal e guardas adicionais. Permanecem pendentes a revisão de proveniência dos 18 vínculos, a validação de ida e volta com o mestre privado e a suíte de integração do Publicador no NTA (somente após autorização). A primeira etapa de consolidação não modifica o motor do Atlas. Não faça merge sem aprovação explícita.
