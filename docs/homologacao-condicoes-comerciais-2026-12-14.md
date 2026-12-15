# C4 Marketing · Revisão do contrato e homologação local

14 de dezembro de 2026 · Condições 2026-12-14.2 · Sem publicação

## Resultado

A proposta fictícia 25 foi criada pelo gestor e conferida por um visitante sem sessão até a solicitação de assinatura. Ficou ativa, com documento pendente e zero aceites. Nenhuma assinatura foi solicitada a pessoas reais, testada ou reaproveitada nesta rodada. Não foi feito envio ao ITI. A parte posterior do fluxo foi verificada separadamente com testes transacionais de aceite e dados de homologações anteriores.

A via de conferência está em `output/pdf/Minuta-Homologacao-C4-Revisao-Comercial.pdf`. As oito páginas têm aviso de homologação. Os dados das partes, chave PIX, endereços eletrônicos, limites, datas e declaração de teste são fictícios. Não enviar esta via ao cliente. O SHA-256 do arquivo corresponde ao registrado para a revisão final da proposta 25.

`814b4437b08195b3a377828c0de838f925098d7d77bef17d306887c80124b458`

## Condições da versão comercial

- A equipe define validade, entregas, frequência e, para landing page, integração e teste. O formulário começa com duas revisões e cinco dias úteis para resposta, correção de descumprimento e transição. Esses valores são editáveis. Falhas em relação ao escopo não consomem revisões.
- A C4 registra os insumos e indica faltas em até dois dias úteis. Cada etapa começa após o recebimento do último item necessário. O contrato distingue o prazo de entrega, a vigência e a cobrança de trabalho efetivamente realizado.
- A estimativa de mídia não libera gastos. Pode-se deixar a verba pendente ou propor limites mensais por plataforma. Os tetos precisam de confirmação separada, contrato assinado por ambas as partes e identificação escrita das contas. O sistema registra o acordo. A gestão de gastos e pausas em Google e Meta continua operacional, sem integração automática com as plataformas.
- A proposta não promete resultados. Aprovação de peças e despesas exige registro escrito. Há regras de transferência de ativos, direitos de uso por entrega, portfólio, incidentes, proteção dos dados, aviso de suspensão, foro e arrependimento quando aplicável. O aviso entre as partes em até 24 horas é compromisso contratual proposto.
- A equipe preenche a sede da C4, cargos, e-mails formais, responsáveis por aprovação e instruções de dados. O cliente fornece o endereço completo após confirmar o e-mail. A via privada inclui essas informações. Os campos livres da proposta são públicos e não devem receber dados reservados.
- A multa por saída antecipada e imotivada do cliente no período inicial continua sendo o maior valor entre 20% do saldo recorrente e três mensalidades regulares, limitado ao saldo restante, sem duplicação pelo mesmo fato. A renovação permanece automática, com 30 dias de aviso e sem nova fidelização. O desconto na renovação segue a escolha de cada serviço.
- O PIX comercial continua em pix2@c4marketing.com.br. A cobrança permanece externa. Se a primeira data já passou quando se conclui o contrato, o financeiro deve reconfirmar o calendário por escrito. A nova regra deixa pendente o início operacional e conserva o calendário do PDF.

## Evidências

| Verificação | Resultado local |
| --- | --- |
| Criação, consulta anônima e minuta | Seis meses de gestão Google e Meta, três parcelas de R$ 1.500,00 e três de R$ 2.500,00, uma landing page em cortesia, sem total ou subtotal. Na simulação, o desconto se repete na renovação. |
| Calendário | 31/01, 28/02, 29/03, 30/04, 31/05 e 30/06 de 2027. A terceira parcela foi editada. Valores, datas e condições coincidiram nas duas telas e no PDF. |
| Liberação e privacidade | Código capturado no SMTP local. Endereço da C4, contatos privados, instruções de dados e endereço do cliente ficaram fora das duas telas públicas. |
| Endereço e versão | Endereço incompleto e CEP inválido bloqueados. Corrigir o número gerou novo PDF, invalidou a revisão anterior e exigiu nova conferência. |
| Confirmação da verba | Tetos fictícios de R$ 1.100,00 e R$ 800,00. A interface e o servidor recusaram prosseguir sem a confirmação específica. A versão confirmada ficou bloqueada contra alterações. |
| Banco local com reversão | Foram testados prazo vencido, primeira data no passado, orçamento pendente, confirmação repetida, proposta alterada, acesso à função de confirmação e virada de data em Brasília. |
| Aceite e projeto | O teste de banco confirmou a cópia das condições, criação de um projeto de tráfego por aceite, ausência de projeto de tráfego para hospedagem e recusa de segundo aceite. A cortesia não cria projeto separado. |
| Registros antigos | As propostas fictícias 15 e 16 conservaram um aceite, um projeto e uma conta de cliente cada. A 6, incompleta, continuou sem aceite, projeto ou conta. |
| Cliente e gestor | O cliente de teste da 16 acessou seu projeto e baixou o PDF anterior, idêntico byte a byte ao arquivo de referência. Os contratos 6 e 15 não apareceram na sessão dele. O gestor visualizou o endereço e as cláusulas originais do aceite 14. Não foi criada uma nova conta nesta rodada. |

## Verificações técnicas

Passaram com Node 20 os comandos `npm run typecheck`, `npm run build`, `npm run check:contract:terms` e `npm run check:proposal:pricing`. O Deno verificou separadamente as funções `contract-signing` e `create-client-user`. Passaram `git diff --check`, `scripts/check_commercial_conditions.sql` e `scripts/check_proposal_acceptance.sql`. Os testes SQL são para banco local descartável. Permaneceram avisos de tamanho de pacotes, Tailwind via CDN e compatibilidade de dependência do Deno.

## Antes de publicar

1. Validar com a direção e o jurídico o piso da multa, que pode consumir o saldo inteiro, a redação sobre indenização, os direitos por entrega e os prazos operacionais. Conferir a sede, representação individual, contatos, escopo e instruções de dados de cada cliente. A conferência dos titulares e dos poderes continua humana.
2. Revalidar permissões em ambiente equivalente ao destino. A base local é parcial, com GoTrue, PostgREST, Deno, SMTP de teste e políticas locais descritas em [homologação do endereço](homologacao-aceite-endereco-2026-12-14.md). Este ensaio não certifica a configuração de produção.
3. Coordenar as migrações anteriores de aceite, assinatura e datas com `20261214225914_proposal_commercial_conditions.sql` e `20261214230903_flag_outdated_billing_schedule.sql`, função de borda e interface. Liberações antigas ainda sem solicitação de assinatura exigirão nova conferência. Documentos já em assinatura ou concluídos conservam sua versão.
4. No uso real, conferir a identidade e os poderes de cada titular, as duas assinaturas da mesma via e o relatório oficial do VALIDAR. A proposta 25 é exclusivamente uma demonstração.

## Conferência após aprovação da minuta

Em 14/12/2026, André aprovou a minuta comercial. A conferência do destino foi somente de leitura. Não houve implantação, criação de usuário, mudança de permissões, envio de e-mail ou teste de assinatura em produção.

O destino associado ao projeto C4 Marketing na Vercel inclui `sistema.c4marketing.com.br`. No Supabase vinculado, a última migração registrada era `20261103140000`. O índice único do projeto por aceite existe. A função `contract-signing` ainda não estava publicada. Os nomes das configurações SMTP não apareceram nos segredos das funções. O fluxo novo exige o código enviado por e-mail antes de gerar o PDF. Ativar apenas parte da versão pode interromper os aceites atuais.

As políticas encontradas permitiam leitura ampla de propostas e aceites e gestão ampla de projetos de tráfego por contas autenticadas. A verificação usou metadados e contagens agregadas. Não investigou acessos passados. A versão local acrescenta as migrações `20261214232208_scope_commercial_access.sql` e `20261214232434_protect_traffic_project_ownership.sql`. As telas públicas consultam uma única proposta pelo link. Um link encerrado mostra apenas o estado a quem não tem acesso. As funções internas de propostas utilizadas pelo Segundo Cérebro ficam reservadas ao servidor.

Quatro dos cinco gestores tinham identificadores de perfil diferentes dos de autenticação. Os cinco tinham correspondência por e-mail confirmado, sem duplicidade. A função local usa a conta autenticada e exige perfil único correspondente ao e-mail confirmado. Os testes incluíram perfil legado, conta sem confirmação e dois clientes fictícios.

Passaram os três testes SQL locais de acesso comercial, condições e aceite, com reversão das gravações. O teste de acesso incluiu políticas permissivas antigas, formulário do próprio cliente, isolamento entre empresas, proteção de perfil e bloqueio de criação, alteração de status e exclusão de projeto pelo cliente. Também passaram a consulta pública da proposta e da minuta, o aviso de proposta encerrada, a consulta pelo gestor e a leitura do projeto e PDF pelo cliente de homologação. A proposta 25 continuou pendente. TypeScript, build, Deno e testes de preços e cláusulas passaram novamente. A base local continua parcial.

Antes de ativar, configurar no gerenciador de segredos do Supabase os campos `C4_SMTP_HOST`, `C4_SMTP_USER` (e-mail remetente) e `C4_SMTP_PASSWORD`. A porta padrão é 465 com TLS. Para outra porta com STARTTLS, definir `C4_SMTP_PORT`. Não armazenar senhas no repositório. Validar o canal com um destinatário interno autorizado e coordenar banco, funções e interface na mesma janela. Conferir as integrações de formulários externos e do Segundo Cérebro no ambiente de destino. Não executar os scripts de teste SQL em produção.

## Verificações finais de 14/12/2026

A caixa de contratos do domínio c4host.com.br recebeu o envio interno. A conferência por IMAP usou o identificador da mensagem enviada pelo SMTP autenticado a partir da máquina local. Os quatro parâmetros de SMTP das funções foram conferidos no Supabase. Esse teste não representa um envio pela função em produção. A recuperação de acesso permanece no Supabase Auth.

A simulação isolou as sete migrações comerciais de 14/12. A execução do esquema em uma transação revertida no destino passou. Os testes de aceite, acesso e condições com dados fictícios foram repetidos apenas no banco local. Não houve novo teste de assinatura nem aceite real do cliente.
