-- Retira somente o identificador da agenda externa usado pelo perfil antigo.
-- RESTRICT impede que a remoção apague objetos dependentes.
set local lock_timeout = '5s';
alter table public.app_users drop column if exists cal_com_link restrict;
