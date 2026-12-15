import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';

const vite = await createServer({
    configFile: false,
    server: { middlewareMode: true, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true },
});
try {
    const { pricingError, negotiatedServices, proposalSchedule } = await vite.ssrLoadModule('/lib/proposalPricing.ts');
    const { default: Schedule } = await vite.ssrLoadModule('/components/proposals/ProposalSchedule.tsx');
    const traffic = { id: 'traffic_management', price: 2500, introductoryRate: { price: 1500, months: 3 } };
    const gift = { id: 'landing_page', price: 0, complimentary: true };
    const services = [traffic, gift];
    assert.equal(pricingError(services, 6), null);
    assert.deepEqual(proposalSchedule(services, 6), {
        regular: 2500, setup: 0, saving: 3000, total: 12000,
        periods: [
            { start: 1, end: 3, monthly: 1500, subtotal: 4500 },
            { start: 4, end: 6, monthly: 2500, subtotal: 7500 },
        ],
    });
    const html = renderToStaticMarkup(createElement(Schedule, { services, duration: 6 }));
    assert.deepEqual(html.match(/R\$\s[\d.,]+/g)?.map(s => s.replace(/\s/g, ' ')), ['R$ 1.500,00', 'R$ 2.500,00']);
    for (const text of ['1ª à 3ª parcela', '4ª à 6ª parcela', 'Com desconto', 'Sem desconto', 'Cortesia']) assert.ok(html.includes(text));
    assert.doesNotMatch(html, /total|economia|entrada|%/i);
    assert.equal(negotiatedServices(['traffic_management']), null);
    assert.equal(negotiatedServices([{ id: 'landing_page', price: 0 }]), null);
    assert.equal(proposalSchedule([traffic], 3).periods.length, 1);
    for (const months of [0, -1, 1.5, 7, NaN]) {
        assert.ok(pricingError([{ ...traffic, introductoryRate: { months, price: 1 } }], 6));
    }
    for (const price of [-1, 0.001, 2500, 2501, NaN, Infinity]) {
        assert.ok(pricingError([{ ...traffic, introductoryRate: { months: 2, price } }], 6));
    }
    assert.ok(pricingError(services, 2));
    assert.ok(pricingError([{ ...gift, paymentTerms: 'Entrada' }], 6));
    assert.ok(pricingError([{ ...gift, price: 1 }], 6));
    const combo = proposalSchedule([
        traffic, { id: 'website', price: 900.23 },
        { id: 'ai_agents', price: 0, recurringPrice: 100.30, setupPrice: 0.10, introductoryRate: { months: 1, price: 0 } },
        { id: 'hosting', price: 0.10 },
    ], 6);
    assert.deepEqual(combo.periods.map(p => p.monthly), [1500.10, 1600.40, 2600.40]);
    assert.equal(combo.setup, 900.33);
    assert.equal(combo.total, 13402.43);
    console.log('OK — parcelas, cortesia, limites, centavos, modalidades combinadas e apresentação comercial');
} finally {
    await vite.close();
}
