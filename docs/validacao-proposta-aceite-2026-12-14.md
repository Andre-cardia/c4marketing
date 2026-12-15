# Validação local da proposta ao aceite • 14/12/2026

O fluxo passou no ambiente isolado. A versão testada inclui alterações locais sobre `3aa4eb3`. Não houve envio a clientes, alteração remota ou publicação.

## Ambiente e limites

- Node 20.20.2, instalação limpa com `npm ci`, build de produção servido por Vite Preview e Chrome em duas sessões distintas, gestor e visitante.
- PostgreSQL 17.12 temporário e PostgREST 16.8. As tabelas relevantes foram montadas a partir das definições do repositório, sem restaurar registros de clientes. Foram usados os modelos de serviço, as políticas necessárias para o teste, as funções de aceite anterior e nova e uma instância local de `create-client-user` em Deno.
- O serviço de autenticação e a entrega de e-mail foram simulados. O teste verificou a escrita em `app_users`, o pedido de envio e a resposta a falhas. Não comprovou a entrega do e-mail, acesso real ao provedor nem a configuração completa do Supabase publicado. Recursos do painel alheios ao teste, como tarefas e avisos, ficaram fora da base local.

## Evidências

| Verificação | Resultado local |
| --- | --- |
| TypeScript | O erro TS2339 anterior em AppErrorBoundary deixou de ocorrer após a inclusão de @types/react e @types/react-dom. `npm run typecheck` e `npm run build` passaram. O Vite avisou sobre arquivos acima de 500 kB. |
| Função de conta | A checagem separada com Deno detectou TS18046 no tratamento da exceção. O teste passou após a correção. |
| Proposta | Gestor abriu a lista, criou e salvou a proposta. O formulário impediu desconto sem preço e com duração superior ao contrato. |
| Cliente sem sessão | Conferiu o link e a minuta no celular. Houve três mensalidades de R$ 1.500 e três de R$ 2.500, com landing page de cortesia, sem total ou subtotal. CPF inválido bloqueou o avanço. |
| Aceite e arquivo | O banco gravou a cópia comercial v3 e a hora do aceite. O link reaberto suprimiu novo aceite. O gestor reabriu pelo ID e baixou o PDF A4 de três páginas, com condições e assinaturas visíveis. |
| Mesmo e-mail | As propostas locais 5, 9 e 11 produziram os aceites 6, 10 e 12. Cada aceite tinha um projeto de tráfego próprio e o mesmo cliente de teste. Uma falha simulada de e-mail no segundo caso não desfez o aceite. |
| Concorrência | Duas conexões confirmaram a mesma proposta com e-mails diferentes. Antes da correção, duas linhas foram gravadas. Com a nova função, a segunda operação aguardou a primeira e retornou P4001. Ficou uma linha. |
| Regras adicionais | A cópia com duração divergente foi recusada com P4002. Hospedagem isolada não criou projeto de tráfego. O formato histórico com lista de IDs continuou funcionando. |
| Revisão financeira | A janela de revisão que aparece após o aceite permitiu rolagem e cancelamento em 390 × 820 e 1280 × 720, sem salvar alterações financeiras. |

## Repetição

Para o frontend, executar `npm ci`, `npm run typecheck`, `npm run check:proposal:pricing`, `npm run check:contract:terms` e `npm run build`. A função fica fora do tsconfig e exige `deno check supabase/functions/create-client-user/index.ts`. Na validação local foi usada uma cópia temporária do arquivo de travamento do Deno.

Em uma base de testes descartável com as tabelas e a [migração de aceite](../supabase/migrations/20261214194113_serialize_proposal_acceptance.sql), executar [check_proposal_acceptance.sql](../scripts/check_proposal_acceptance.sql). O script termina com rollback. Para a concorrência, manter a primeira transação aberta após chamar a RPC, iniciar a segunda para a mesma proposta em outra conexão e confirmar a primeira quando a segunda estiver aguardando. Conferir o código de retorno e a quantidade de aceites.

## Publicação pendente

Validar em homologação se o esquema de tráfego tem a restrição única em `acceptance_id`, os campos obrigatórios e os gatilhos compatíveis com a inserção pelo ID do aceite. Verificar as permissões dos perfis reais, o cadastro de cliente e a entrega do e-mail com endereço de teste controlado. Aplicar a migração antes da função de conta e do frontend, pois a criação do projeto passa para a transação de aceite. A migração não reconcilia duplicidades históricas.
