import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({
    configFile: false, envFile: false,
    server: { middlewareMode: true, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true },
});
try {
    const { businessDate } = await vite.ssrLoadModule('/lib/commercialConditions.ts');
    const { taskMetrics, formatDeadline, isAssignedTo, isOverdue } = await vite.ssrLoadModule('/lib/taskMetrics.ts');
    const today = businessDate(new Date('2027-01-01T02:59:59Z'));
    assert.equal(today, '2026-12-31');
    assert.equal(businessDate(new Date('2027-01-01T03:00:00Z')), '2027-01-01');
    const task = (id, due_date, status = 'in_progress', project_id = 7) =>
        ({ id, due_date, project_id, status, priority: 'high' });
    const rows = [
        task(1, '2027-01-06', 'approval'), task(2, '2026-12-31T00:00:00.000Z', 'backlog'),
        task(3, '2027-01-07'), task(4, '2026-12-30'), task(5, null),
        task(6, '2026-12-30', 'paused'), task(7, '2026-12-30', 'done'),
        task(8, '2027-01-01', 'in_progress', 9), task(9, '2027-01-01', 'paused'),
        { ...task(10, '2027-01-03'), priority: 'low' },
    ];
    const result = taskMetrics(rows, [7], today);
    assert.equal(result.deliveries, 3);
    assert.deepEqual(result.byProject.get(7), { active: 6, late: 1, near: 2, undated: 1 });
    assert.equal(result.byProject.has(9), false);
    assert.deepEqual(result.critical.map(t => t.id), [4, 2, 1, 3, 5]);
    assert.deepEqual(result.chart.map(t => t.id), [1, 2, 3, 4, 7, 10]);
    assert.deepEqual(rows.filter(t => isOverdue(t, today)).map(t => t.id), [4]);
    assert.equal(formatDeadline(rows[1].due_date), '31/12/2026');
    for (const date of [null, undefined, '', '2026-02-29', 'inválida']) assert.equal(formatDeadline(date), 'Sem prazo');
    assert.equal(formatDeadline('2028-02-29'), '29/02/2028');
    assert.equal(isAssignedTo('Ana Maria', 'Ana'), false);
    assert.equal(isAssignedTo('Ana', 'Ana Maria'), false);
    assert.equal(isAssignedTo('Ana', ''), false);
    assert.equal(isAssignedTo('', ''), false);
    assert.equal(isAssignedTo('  Ana  Maria ', 'ANA MARIA'), true);
    console.log('OK — prazos, virada do ano em São Paulo, entregas, projetos ativos, prioridades e responsáveis.');
} finally {
    await vite.close();
}
