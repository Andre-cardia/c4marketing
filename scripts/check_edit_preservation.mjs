// node scripts/check_edit_preservation.mjs — componentes reais, dados fictícios, sem acesso ao servidor.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { chromium } from 'playwright';
import { build } from 'vite';

const entry = 'edit-test.jsx';
const [{ output }] = await build({
    define: { 'process.env.NODE_ENV': JSON.stringify('production') },
    configFile: false, logLevel: 'error', envFile: false,
    build: { write: false, lib: { entry, formats: ['iife'], name: 'TestEdits' } },
    plugins: [{
        name: 'edit-fixture',
        resolveId(id) { if (id === entry || id.endsWith('/' + entry)) return process.cwd() + '/' + entry; },
        load(id) {
            if (!id.endsWith('/' + entry)) return;
            return `
                import React from 'react';
                import { createRoot } from 'react-dom/client';
                import FinancialReviewModal from './components/proposals/FinancialReviewModal';
                import FormConflict from './pages/external/FormConflict';
                const root = createRoot(document.body.appendChild(document.createElement('main')));
                window.review = acceptance => root.render(<FinancialReviewModal isOpen acceptance={acceptance}/>);
                window.conflict = (base,local,answers) => root.render(<FormConflict base={base} local={local}
                    remote={{version:2, answers}} editable resume={result => window.result = result}/>);
            `;
        },
    }],
});
const browser = await chromium.launch({ channel: existsSync(chromium.executablePath()) ? undefined : 'chrome' });
try {
    const page = await browser.newPage();
    await page.route('**/*', route => route.abort());
    await page.addScriptTag({content: output.find(file => file.type === 'chunk').code});
    await page.evaluate(() => window.review({
        id: 1, acceptedAt: '2026-01-10', monthlyFee: 0, nonRecurringTotal: 1200,
        financialReviewMode: 'installments', installments: [
            {label: 'Entrada', amount: 200, expected_date: '2027-01-10'},
            {label: 'Conclusão', amount: 1000, expected_date: '2027-02-10'},
        ],
    }));
    const inputs = () => page.locator('dialog input').evaluateAll(fields => fields.map(field => field.value));
    const total = page.getByLabel('Valor pontual total');
    await total.waitFor();
    const original = await inputs();
    assert(original.includes('200.00') && original.includes('1000.00'));
    await page.getByText('Valor pontual parcelado', {exact:true}).click();
    await total.fill('');
    await total.fill('1200.00');
    assert.deepEqual(await inputs(), original);
    const single = page.getByText('Valor pontual em 1 parcela', {exact:true});
    page.once('dialog', dialog => dialog.dismiss());
    await single.click();
    assert.deepEqual(await inputs(), original);
    page.once('dialog', dialog => dialog.accept());
    await single.click();
    await page.getByText('Desfazer alteração do cronograma').click();
    assert.deepEqual(await inputs(), original);

    await page.evaluate(() => window.conflict(
        {admin_password:'original', removed:'valor'},
        {admin_password:'local-test', meta_ads:'convite'},
        {admin_password:'remote-test', google_ads:'instruções', removed:'valor'}
    ));
    const resume = page.getByText('Retomar meu rascunho');
    await resume.waitFor();
    assert(await resume.isDisabled());
    assert.doesNotMatch(await page.locator('body').innerText(), /local-test|remote-test|original/);
    await page.getByRole('radio',{name:/Versão gravada/}).check();
    await resume.click();
    assert.deepEqual(await page.evaluate(() => window.result), {
        admin_password:'remote-test', meta_ads:'convite', google_ads:'instruções',
    });
    console.log('Cronograma, cancelamento, desfazer, conflito, senha e exclusão preservados.');
} finally {
    await browser.close();
}
