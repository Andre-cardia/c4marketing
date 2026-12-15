# Painel, tarefas e agenda da equipe

## Permissões desta versão

| Perfil | Indicadores do painel | Tarefas e Kanban | Acessos recentes e relatório | Agenda da equipe |
| --- | --- | --- | --- | --- |
| Gestor | Sim | Sim | Sim | Sim |
| Admin | Sim | Sim | Não | Sim |
| Operacional | Sim | Sim | Não | Sim |
| Comercial | Totais e gráfico | Não | Não | Sim |
| Leitor | Não | Não | Não | Não |
| Cliente | Não | Não | Não | Não |

O Comercial recebe as contagens de projetos ativos, entregas e tarefas por mês e status pela função `dashboard_task_indicators()`. Ela não recebe filtros por pessoa ou projeto. A restrição diz respeito aos dados de tarefas. As permissões de propostas e CRM permanecem independentes.

A atribuição em Minha Conta ainda usa o nome cadastrado em `app_users.name`, com alternativa em `full_name`. Homônimos e alterações de nome continuam sendo uma limitação. A comparação não usa partes de nomes.

Os prazos representam dias de calendário. Entregas em sete dias considera hoje em São Paulo e os seis dias seguintes. Entram tarefas em backlog, execução ou aprovação de projetos ativos. O gráfico também conta as concluídas com data de vencimento, agrupadas pelo mês desse prazo. O relatório de acessos soma os registros do mês em páginas de 500 e mostra a situação atual das tarefas.

## Dependências de publicação

1. Confira a [configuração da Agenda C4](agenda_c4.md) e teste a disponibilidade de cada titular. Gestor, admin, operacional e comercial podem agendar reuniões. A visualização de toda a equipe fica disponível ao gestor.
2. A migração [dashboard_task_access](../supabase/migrations/20261215132416_dashboard_task_access.sql) depende de `commercial_actor()`, das tabelas de tarefas e acessos e da função de telemetria preexistente. Coordenar a aplicação com a publicação do site. A versão anterior do painel não consulta os novos totais do Comercial.
3. Confirme no domínio que a agenda retorna reuniões ou uma lista vazia válida e que os perfis restritos não carregam detalhes.

## Verificação local

Após `npm ci` em Node 20, rode `npm run typecheck`, `npm run check:tasks`, `npm run check:access`, `npm run check:agenda`, `npm run check:navigation` e `npm run build`. Os testes de calendário usam Deno. O teste de navegação usa Chrome ou Chromium do Playwright. O teste de banco usa PostgreSQL em memória com perfis sintéticos e as políticas carregadas do repositório. Não requer acesso à produção.
