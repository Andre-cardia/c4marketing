// PostgreSQL isolado, sem URL ou credenciais externas.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

const migration = name => readFile('supabase/migrations/' + name + '.sql', 'utf8');
const db = new PGlite();
const rows = async sql => (await db.query(sql)).rows;
const count = async table => (await rows('select count(*)::int as n from ' + table))[0].n;
try {
    await db.exec(`
        create role anon;
        create role authenticated;
        create role service_role bypassrls;
        create schema auth;
        create table auth.users (id uuid primary key, email text, email_confirmed_at timestamptz, deleted_at timestamptz);
        create function auth.uid() returns uuid language sql as $$select current_setting('test.uid')::uuid$$;
        create function auth.jwt() returns jsonb language sql as $$select jsonb_build_object('email',current_setting('test.email'))$$;
        create function auth.role() returns text language sql as $$select current_user::text$$;
        grant usage on schema auth to authenticated;
        create function public.uuid_generate_v4() returns uuid language sql as $$select gen_random_uuid()$$;
        create table app_users (email text, role text);
        create table acceptances (id bigint primary key, status text);
        insert into acceptances values (1, 'Ativo'), (2, 'Suspenso'), (3, 'Ativo');
        create function public.query_task_telemetry(p_days integer default 30) returns jsonb
            language sql security definer as $$select jsonb_build_object('days',p_days)$$;
        create function public.query_access_summary() returns int language sql security definer as $$select 1$$;
        create function public.query_all_tasks() returns int language sql security definer as $$select 1$$;
    `);
    const roles = ['gestor', 'admin', 'operacional', 'comercial', 'leitor', 'cliente'];
    for (const [index, role] of roles.entries()) {
        await db.exec(`
            insert into auth.users values ('00000000-0000-4000-8000-00000000000${index}', '${role}@example.test', now(), null);
            insert into app_users values ('${role}@example.test', '${role}');
        `);
    }
    const profile = await migration('20261214232208_scope_commercial_access');
    await db.exec(profile.slice(profile.indexOf('create function public.commercial_profile_role'), profile.indexOf('-- Protect the role')));
    await db.exec(await migration('20260205214500_create_project_tasks'));
    await db.exec(await migration('20260209140000_create_task_history'));
    await db.exec(await readFile('supabase/access_logs.sql', 'utf8'));
    await db.exec(`
        grant all on project_tasks, task_history, access_logs to authenticated, anon, service_role;
        set timezone = 'UTC';
        insert into project_tasks(project_id, title, status, due_date)
        select project_id, 'Título privado', status, (now() at time zone 'America/Sao_Paulo')::date + delta
        from (values (1,'backlog',0),(1,'approval',6),(1,'in_progress',7),(1,'paused',2),
            (2,'in_progress',1),(1,'done',0),(1,'backlog',-1)) as examples(project_id,status,delta);
        insert into task_history(project_id, action) values (1, 'created');
        insert into access_logs(user_id) select id from auth.users limit 1;
    `);
    await db.exec(await migration('20261215132416_dashboard_task_access'));
    for (const [index, role] of roles.entries()) {
        const team = index < 3;
        await db.exec(`set test.uid = '00000000-0000-4000-8000-00000000000${index}';
            set test.email = '${role}@example.test'; set role authenticated;`);
        assert.equal(await count('project_tasks'), team ? 7 : 0, role);
        assert.equal(await count('task_history'), team ? 1 : 0, role);
        assert.equal(await count('access_logs'), role === 'gestor' ? 1 : 0, role);
        await db.exec('insert into access_logs(user_id) values (auth.uid())');
        const changed = await rows("update project_tasks set title = 'Tarefa interna' returning id");
        assert.equal(changed.length, team ? 7 : 0);
        await assert.rejects(rows('select public.query_all_tasks()'), { code: '42501' });
        await assert.rejects(rows('select public.query_access_summary()'), { code: '42501' });
        await assert.rejects(rows('select public.task_telemetry_internal(7)'), { code: '42501' });
        if (role === 'gestor') {
            assert.equal((await rows('select public.query_task_telemetry(7) as stats'))[0].stats.days, 7);
        } else {
            await assert.rejects(rows('select public.query_task_telemetry(7)'), { code: '42501' });
        }
        if (!team) {
            await assert.rejects(rows("insert into project_tasks(project_id,title) values(1,'teste')"), { code: '42501' });
            await assert.rejects(rows("insert into task_history(project_id,action) values(1,'teste')"), { code: '42501' });
        }
        if (role === 'comercial') {
            const { summary } = (await rows('select public.dashboard_task_indicators() as summary'))[0];
            assert.deepEqual(Object.keys(summary).sort(), ['active','deliveries','months']);
            assert.equal(summary.active, 2);
            assert.equal(summary.deliveries, 2);
            assert.equal(Object.values(summary.months).flatMap(Object.values).reduce((a,b) => a+b, 0), 5);
            for (const counts of Object.values(summary.months)) {
                assert.deepEqual(Object.keys(counts).sort(), ['approval','backlog','done','in_progress']);
            }
        } else {
            await assert.rejects(rows('select public.dashboard_task_indicators()'), { code: '42501' });
        }
        await db.exec('reset role');
        console.log('Banco OK — ' + role);
    }
    await db.exec('set role anon');
    for (const table of ['project_tasks','task_history','access_logs']) await assert.rejects(count(table), { code: '42501' });
    await assert.rejects(rows('select public.dashboard_task_indicators()'), { code: '42501' });
    await db.exec('reset role; set role service_role');
    assert.equal(await count('project_tasks'), 7);
    await rows('select public.query_all_tasks()');
    console.log('Banco OK — anônimo e serviço.');
} finally {
    await db.close();
}
