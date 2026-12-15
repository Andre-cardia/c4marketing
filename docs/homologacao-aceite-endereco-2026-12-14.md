# Aceite, endereço e acesso do cliente

**14/12/2026 · Teste local com dados fictícios · Sem publicação**

A proposta 6 conserva a assinatura de teste do participante da C4. A via permaneceu inalterada e o cliente real ainda não assinou. O estado interno `client_signed` significa que o primeiro arquivo foi recebido pela tela do participante. Para a proposta 6, a consulta confirmou zero aceites, zero projetos e zero contas vinculadas.

## Fluxo das novas propostas

1. O gestor confere os representantes e libera o código. O cliente confirma o e-mail e informa CEP, logradouro, número ou S/N, complemento se houver, bairro, município e UF da sede brasileira. A validação é de formato e preenchimento. O sistema não consulta bases postais ou cadastrais.
2. A função gera o PDF com o endereço na identificação da contratante. O cliente pode corrigir os dados antes do consentimento. Uma correção exige novo download e nova confirmação. A versão anterior deixa de ser aceita. Após a confirmação, o endereço fica bloqueado. A assinatura deve recair sobre o arquivo conferido.
3. O endereço fica no registro privado da assinatura e na via do contrato. A função que o fornece à cópia de consulta confere o acesso do gestor, administrador ou titular do e-mail. O endereço não é copiado para a proposta pública nem para o resumo financeiro.
4. Liberações antigas ainda sem consentimento precisam de nova liberação pelo gestor. As versões já em assinatura ou concluídas preservam o documento original.

## Redação revisada

Nos contratos com tráfego pago, a cláusula 3.4 descreve a execução e o acompanhamento das campanhas, sem garantia de metas comerciais. O texto inclui orçamento, concorrência, regras das plataformas, sazonalidade, oferta, anúncios, página e atendimento. A [documentação do Google Ads](https://support.google.com/google-ads/answer/1722122?hl=pt-BR) explica os fatores do leilão. As obrigações da C4 permanecem expressas.

A seção 4 de todos os novos contratos exige orçamento e autorização prévia e expressa por escrito para cada despesa extra, inclusive aumentos. A numeração varia conforme o calendário de pagamentos. A regra inclui aumentos da verba de mídia nos contratos de tráfego. Para revisão jurídica, consultar os [arts. 39 e 40 do CDC](https://www.planalto.gov.br/ccivil_03/leis/l8078compilado.htm) quando aplicáveis. Esta redação não é um parecer jurídico.

## Resultados

| Proposta fictícia | Resultado observado |
| --- | --- |
| 15 | A função de assinatura concluiu o aceite 13. Criou um projeto de tráfego e uma conta. A navegação após o login revelou que a permissão da rota anterior era reutilizada. Após a correção, o cliente entrou na área dele e baixou a via arquivada. |
| 16 | O navegador recusou CEP incompleto. O servidor recusou endereço incompleto e consentimento sem endereço. A correção do número gerou novo PDF e invalidou o anterior. A alteração depois do consentimento foi recusada. O gestor viu o endereço corrigido e as cláusulas 3.4 e 4.12. |
| 16 | O aceite 14 originou um projeto de tráfego vinculado a ele e uma conta. A primeira competência foi 31/01/2027. A repetição da conclusão foi recusada. Com a caixa local, o cliente definiu a senha, entrou em outra sessão, viu o projeto e baixou a via com as duas assinaturas simuladas. A cópia conferiu byte a byte. Outra conta e uma sessão anônima foram recusadas nas consultas de endereço e arquivo. |

PDF de conferência da proposta 16 antes das assinaturas simuladas, SHA-256 `9661c66c4a5de4dce1b7b3e669b27fa1a5a957ec94e0ababfeaaa607e2b3c2f0`. O arquivo contém dados fictícios e a finalidade de teste em todas as páginas.

## Limites da validação

- A criação das propostas de ensaio, as assinaturas sintéticas e a conclusão usaram chamadas locais e dados simulados. O relatório de teste foi gerado localmente. O sistema exige revisão humana do relatório e não autentica seu conteúdo por conta própria. Nenhum PDF foi enviado ao ITI neste ensaio.
- O ambiente foi montado com banco parcial, autenticação GoTrue, SMTP local e serviços Deno. Foram incluídas tabelas auxiliares vazias, a política de leitura de projetos do backup e uma política local de leitura do próprio aceite. Revalidar as políticas e permissões reais em ambiente separado antes da publicação. O ensaio não confirma a configuração de produção.
- A rotina cria automaticamente o projeto de tráfego. A landing page de cortesia consta do contrato. Não foi criado um projeto separado de landing page.
- TypeScript, build, Deno, testes de preços e cláusulas, conferências SQL de primeiro aceite e repetição e testes da cadeia GOV.BR passaram. O build manteve o aviso de tamanho dos pacotes.
- Continuam pendentes as duas assinaturas reais da mesma versão, o relatório oficial do VALIDAR do ITI e a revisão dos poderes dos representantes.
