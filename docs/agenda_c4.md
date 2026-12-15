# Agenda C4

## Como usar

1. Em **Minha Conta → Minha Agenda C4**, salve o nome público, o endereço do link, os dias da semana, a duração e o intervalo. O link público começa desativado. A configuração sugerida é de segunda a sexta, das 9h às 18h, com reuniões de 30 minutos e pausas de 15 minutos. Cada dia admite uma faixa contínua.
2. Para agendar internamente, use **Agenda → Agendar reunião**. No CRM, abra **Agenda** no detalhe do lead. No Kanban, clique em **Agendar**. Esses atalhos preenchem os dados disponíveis e vinculam a reserva ao registro. Use **Vincular** para associar uma reserva pública a um projeto ativo ou a um lead. O histórico aparece nesses mesmos locais.
3. Para receber reservas externas, ative o link, salve e copie o endereço. Um exemplo de caminho é `/agendar/andre`. Os horários usam Brasília, com antecedência mínima de 30 minutos e horizonte de 60 dias. A página solicita um código de seis dígitos, válido por dez minutos e de uso único. O horário só é reservado na confirmação.
4. Com o Meet confirmado, o convidado recebe o convite do Google. Ao reservar pelo site, guarde o link pessoal da tela de confirmação para alterar ou cancelar antes do início. O convite do Google não contém esse link. Para reservas feitas pela equipe, solicite alterações ao responsável ou use o link do lembrete da C4, quando enviado. Desativar o link público interrompe novas reservas externas e preserva as existentes.
5. O painel mostra os próximos sete dias do titular. Em **Agenda**, a aba **Próximas** inclui reuniões em andamento. **Histórico** inclui as encerradas e canceladas. O limite por consulta é 200 reuniões.
6. O gestor pode marcar **Toda a equipe** e administrar reservas de outros titulares. No Segundo Cérebro, consultas simples como “Qual é minha agenda de hoje?” e “Quais as próximas reuniões da equipe?” retornam até 12 resultados. A consulta dedicada é somente leitura. A resposta da agenda não é adicionada ao histórico persistente ou à memória do assistente.

## Permissões e dados

| Perfil | Agenda C4 | Vínculos |
| --- | --- | --- |
| gestor | Própria e equipe | CRM e projetos |
| admin | Própria | CRM e projetos |
| comercial | Própria | CRM |
| operacional | Própria | Projetos |
| leitor, cliente e visitante | Somente o fluxo público, se ativado | Nenhum |

A função `agenda` valida a sessão das operações internas e resolve o perfil confirmado por `commercial_profile_role`. As tabelas têm RLS e acesso direto restrito ao servidor. O servidor revalida a disponibilidade antes de gravar. A restrição de exclusão do PostgreSQL protege o intervalo da reunião e da pausa por titular, inclusive em gravações concorrentes. O número de versão impede alterações sobre uma reserva que já mudou.

## Preparar homologação

- Verifique o projeto Supabase e a origem do frontend. Use contas de teste. A função envia mensagens para os participantes e, com Google conectado, pode disparar convites reais.
- Confira as migrações existentes de CRM, aceites e acesso comercial. Para este conjunto de mudanças, revise a ordem de `20261215132416_dashboard_task_access.sql` e `20261215143619_c4_agenda.sql`. A segunda cria a extensão `btree_gist`. Revise separadamente quaisquer migrações locais alheias antes de aplicar mudanças.
- Ative `pg_cron` e `pg_net` antes da migração da agenda para instalar a tarefa `c4-agenda-notices`. Se as extensões forem habilitadas depois, confira `cron.job` e registre a tarefa ausente com `select cron.schedule('c4-agenda-notices','* * * * *','select public.agenda_dispatch()');`.
- Configure os segredos da função no Supabase. Use `C4_AGENDA_ORIGIN` com a origem HTTPS do frontend de homologação, sem barra final. O padrão é `https://sistema.c4marketing.com.br`. A caixa padrão da Agenda usa `C4_AGENDA_SMTP_HOST`, `C4_AGENDA_SMTP_PORT`, `C4_AGENDA_SMTP_USER` e `C4_AGENDA_SMTP_PASSWORD`. Ao trocar a senha no cPanel, atualize o segredo correspondente no Supabase. Não versione segredos.
- Em 15/12/2026, após a rejeição `550 AUP#SNDR` da conta `agendamentos@c4host.com.br` (HostGator #30872), configuramos temporariamente `C4_AGENDA_SMTP_PROFILE=contratos` em produção. Essa opção usa o conjunto `C4_SMTP_*` de `contratos@c4host.com.br` para todos os avisos e códigos da Agenda. Para voltar à conta própria após validar a entrega, remova apenas `C4_AGENDA_SMTP_PROFILE` no Supabase. A troca é manual e preserva as credenciais das duas caixas.
- Publique a função no ambiente escolhido com `npx supabase functions deploy agenda --project-ref <referencia> --no-verify-jwt`. O callback OAuth e a reserva pública precisam de acesso anônimo. A própria função valida as ações internas, os códigos e links privados e a credencial exclusiva do agendador.
- Salve a disponibilidade de um titular de teste para registrar a URL do worker no ambiente. Confira o cron e os registros de execução. Sem as extensões, a tentativa imediata continua disponível, porém lembretes, limpeza periódica e novas tentativas automáticas ficam inativos.
- A C4 avisa o responsável e envia a confirmação inicial ao convidado somente quando o Google não sincronizou um evento com Meet. Se o evento foi criado e o Meet ainda está sendo gerado, a fila aguarda um ciclo de três minutos antes de recorrer à confirmação da C4. Falhas de criação e reservas sem Google usam a C4 de imediato. A API confirma a sincronização, sem comprovar a entrega na caixa postal.
- Códigos de acesso, reagendamentos, cancelamentos e lembretes continuam pela C4. Dentro da última hora, a confirmação também vale como lembrete. A fila tenta novamente após três minutos, com até oito reservas por ciclo, e deixa de processá-las depois do término. O sistema indica pendências de envio e sincronização.

## Google Agenda e Meet

A Agenda C4 pode operar sem Google. Para ativar o botão de conexão, habilite a API Google Calendar no projeto da C4, configure o consentimento e crie um cliente OAuth do tipo **Aplicativo da Web**. Use contas de teste autorizadas durante a homologação.

- URI de retorno por ambiente — `https://<referencia>.supabase.co/functions/v1/agenda`. Para o projeto C4 identificado nesta revisão, o endereço correspondente é `https://xffdrdoaysxfkpebhywl.supabase.co/functions/v1/agenda`.
- Configure `C4_GOOGLE_CLIENT_ID`, `C4_GOOGLE_CLIENT_SECRET` e `C4_AGENDA_ENCRYPTION_KEY` no servidor. Use uma chave aleatória de 32 bytes ou mais, codificada em base64, exclusiva por ambiente. Mantenha-a estável. Uma troca sem recriptografia exigirá reconectar os usuários.
- Os escopos são `calendar.events.owned`, `calendar.freebusy` e `userinfo.email`. Cada titular autoriza a própria conta em **Minha Conta**. O token de renovação é armazenado com AES-GCM e vinculado ao titular. A reconexão exige a mesma conta enquanto houver vínculo. Para trocar de conta, regularize as reuniões futuras e desconecte primeiro.
- A função verifica horários ocupados na agenda principal. Se a conta conectada falhar na consulta, a reserva não prossegue. A criação de evento solicita o Meet e os convites. A geração do link pode ser assíncrona. A reserva local permanece registrada se o Google falhar após a gravação.
- Faça alterações na C4. O sistema não importa edições feitas diretamente no Google nem converte automaticamente reservas criadas antes da conexão. Uma alteração externa entre a consulta de disponibilidade e a criação do evento pode causar conflito. A proteção transacional cobre as reservas da C4.

Consulte [OAuth para servidores web](https://developers.google.com/identity/protocols/oauth2/web-server), [consulta de disponibilidade](https://developers.google.com/workspace/calendar/api/v3/reference/freebusy/query) e [criação de eventos e conferências](https://developers.google.com/workspace/calendar/api/guides/create-events).

## Validação antes de publicar

- Em Node 20, execute `npm ci`, `npx tsc --noEmit` e `npm run build`. O TypeScript da aplicação exclui as funções. Execute também `deno check --no-lock --node-modules-dir=none supabase/functions/agenda/index.ts`.
- `npm run check:agenda` usa a migração em PostgreSQL local via PGlite, um adaptador para as consultas da função e respostas simuladas para Auth, SMTP e Google. `npm run check:navigation` usa Playwright com rede interceptada.
- Em homologação, valide com dois titulares e convidados controlados. Confira entrega e reenvio de e-mail, link privado, disputa pelo mesmo horário, lembrete do cron, indisponibilidade de evento externo, criação de um Meet distinto por reserva, reagendamento e cancelamento no Google. Confira isolamento nas telas e por chamada direta.
