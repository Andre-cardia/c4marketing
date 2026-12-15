import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

const vite = await createServer({
    configFile: false,
    server: { middlewareMode: true, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true },
});
try {
    const { earlyTerminationFee } = await vite.ssrLoadModule('/lib/proposalPricing.ts');
    const { buildContract, serviceScope, TERMINATION_CLAUSE } = await vite.ssrLoadModule('/lib/commercialTerms.ts');
    const { default: ContractDetails } = await vite.ssrLoadModule('/components/ContractDetails.tsx');
    const { default: Pricing } = await vite.ssrLoadModule('/components/Pricing.tsx');
    const { ContractPrices, ContractSection, ContractScope } = await vite.ssrLoadModule('/components/proposals/ContractSections.tsx');
    const render = (component, props) => renderToStaticMarkup(createElement(component, props)).replace(/\s+/g, ' ');
    const traffic = { id: 'traffic_management', price: 2500, introductoryRate: { months: 3, price: 1500 } };
    const gift = { id: 'landing_page', price: 0, complimentary: true };
    const proposal = { services: [traffic, gift], contract_duration: 6, monthly_fee: 2500, setup_fee: 0 };
    const { businessDate, readConditions, emptyConditions, readPartyDetails, partyLines } =
        await vite.ssrLoadModule('/lib/commercialConditions.ts');
    assert.equal(businessDate(new Date('2027-01-01T02:59:59Z')), '2026-12-31');
    const proposed = { ...emptyConditions(), deliveries: 'Até quatro anúncios por mês.', validUntil: '2027-02-28',
        landingIntegration: 'Teste do formulário no CRM.', agencyEmail: 'privado@example.invalid' };
    const read = (changes, list = proposal.services) => readConditions({ ...proposed, ...changes }, list, '2027-02-28');
    for (const invalid of [{validUntil:'2027-02-27'}, {validUntil:'2027-02-29'}, {revisions:-1}, {reviewDays:0},
        {handoverDays:0}, {correctionDays:1.5}, {landingIntegration:''}, {deliveries:'  '},
        {media:{google:0,meta:0}}, {media:{google:1.001,meta:4}}, {media:{google:-2,meta:2}}]) {
        assert.throws(() => read(invalid));
    }
    const offer = read({media:{google:1950.55,meta:0}});
    assert.equal(offer.agencyEmail, undefined);
    const onlySite = read({media:offer.media}, ['website']);
    assert.equal(onlySite.media, undefined);
    assert.equal(onlySite.landingIntegration, undefined);
    const withLimits = buildContract({...proposal, commercial_conditions:offer, media_limit:5555}, []);
    assert.equal(withLimits.terms.mediaApproval, true);
    const preview = render(ContractDetails,withLimits);
    assert.match(preview, /1.950,55/);
    assert.doesNotMatch(preview, /5.555,00|privado@example/);
    for (const clause of ['24 horas da ciência','controle','não significa aprovação','arrependimento',
        'sem mora retroativa','documentará a transição','pelo prazo de proteção legal','sem duplicidade','dias úteis por entrega']) {
        assert.ok(preview.includes(clause), clause);
    }
    const withoutLimits = buildContract({...proposal,commercial_conditions:read({}),media_limit:876}, []);
    assert.equal(withoutLimits.terms.mediaApproval, false);
    assert.match(render(ContractDetails,withoutLimits), /876,00.*não autoriza gastos/);
    const details = {agencyAddress:'Rua A, 100, Centro, Florianópolis, SC 88010-000', agencyRole:'Diretora',
        clientRole:'Procurador', agencyEmail:'teste@example.invalid', dataPlan:'Dados fictícios em ambiente local.'};
    const contacts = readPartyDetails(details,'cliente@example.invalid');
    assert.equal(contacts.creativeApprover, 'cliente@example.invalid');
    assert.match(partyLines(contacts,'cliente@example.invalid').join(' '), /Procurador/);
    assert.throws(() => readPartyDetails({...details,agencyAddress:'Sem CEP'},'cliente@example.invalid'));
    assert.throws(() => readPartyDetails({...details,spendingApprover:'inválido'},'cliente@example.invalid'));
    const contract = buildContract(proposal, []);
    const { monthlyDates, dateError } = await vite.ssrLoadModule('/lib/paymentDates.ts');
    const { renewalError } = await vite.ssrLoadModule('/lib/proposalPricing.ts');
    const dates = monthlyDates('2027-01-31', 6);
    assert.deepEqual(dates, ['2027-01-31','2027-02-28','2027-03-31','2027-04-30','2027-05-31','2027-06-30']);
    assert.equal(monthlyDates('2028-01-31',2)[1],'2028-02-29');
    assert.equal(monthlyDates('2026-12-31',2)[1],'2027-01-31');
    assert.ok(dateError(['2027-02-29'],1));
    assert.ok(dateError([],6));
    assert.ok(dateError(dates,5));
    assert.ok(dateError([dates[1],dates[0]],2));
    assert.ok(dateError([dates[0],dates[0]],2));
    dates[2]='2027-03-29';
    assert.equal(dateError(dates,6),null);
    assert.ok(renewalError([traffic]));
    const services = [{...traffic, introductoryRate:{...traffic.introductoryRate,renewal:'repeat'}},
        {id:'hosting',price:100,introductoryRate:{price:50,months:1,renewal:'regular'}}, gift];
    assert.equal(renewalError(services),null);
    const dated = buildContract({...proposal,services,payment_dates:dates},[]).terms;
    assert.match(dated.duration.join(' '),/Gestão de Tráfego — O desconto acordado se repete/);
    assert.match(dated.duration.join(' '),/Hospedagem — O desconto vale apenas/);
    assert.match(dated.payments.join(' '),/29\/03\/2027 — R\$\s1\.600,00/);
    assert.match(dated.payments.join(' '),/31\/01\/2027 — R\$\s1\.550,00/);
    const { signingConsent, legacyIcpConsent } = await vite.ssrLoadModule('/lib/signingConsent.ts');
    for (const text of [dated.signing.join(' '), signingConsent]) {
        assert.match(text, /GOV\.BR/);
        assert.match(text, /ICP-Brasil/);
    }
    assert.doesNotMatch(legacyIcpConsent, /GOV\.BR/);
    const snapshot = JSON.parse(JSON.stringify(contract));
    const { terms } = snapshot;
    const pricing = render(Pricing, contract);
    const summary = render(ContractDetails, contract);
    assert.match(terms.deliveryStart, /todos os itens solicitados para aquela etapa/);
    assert.match(terms.deliveryStart, /recebimento do último item pendente/);
    assert.ok(summary.includes(terms.deliveryStart));
    assert.match(terms.campaignResults, /Não garante quantidade de cliques/);
    assert.match(terms.campaignResults, /continua responsável/);
    assert.ok(summary.includes(terms.campaignResults));
    assert.match(summary, /autorizar expressamente por escrito antes/);
    assert.match(summary, /aumento da verba de mídia/);
    const { parseContractAddress, formatContractAddress } = await vite.ssrLoadModule('/lib/contractAddress.ts');
    const address = { street: 'Rua Teste', number: 'S/N', district: 'Centro', city: 'Florianópolis', state: 'sc', cep: '88010000' };
    assert.equal(formatContractAddress(parseContractAddress(address)), 'Rua Teste, S/N, Centro, Florianópolis/SC, CEP 88010-000');
    assert.match(formatContractAddress(parseContractAddress({...address, complement: ' Sala  4 '})), /S\/N, Sala 4, Centro/);
    for (const key of Object.keys(address)) assert.throws(() => parseContractAddress({...address, [key]: ' '}));
    for (const invalid of [{cep:'00000-000'}, {cep:'88.010-xxx'}, {state:'XX'}, {number:'-'}, {street:'A'.repeat(141)}]) {
        assert.throws(() => parseContractAddress({...address, ...invalid}));
    }
    assert.match(terms.client[0], /5 dias úteis após a solicitação/);
    assert.match(terms.duration[0], /última assinatura eletrônica/);
    assert.match(snapshot.scope[1].lines.join(' '), /7 dias úteis após a C4 receber todos os itens solicitados/);
    const historical = structuredClone(snapshot);
    delete historical.terms.deliveryStart;
    delete historical.terms.campaignResults;
    assert.ok(!render(ContractDetails, historical).includes(terms.campaignResults));
    assert.ok(!render(ContractDetails, historical).includes(terms.deliveryStart));
    for (const content of ['', 'Campanhas no Google Ads e no Meta Ads.', '2.1. Implementação em até 5 dias úteis pós-briefing']) {
        const scope = serviceScope(traffic, [{ service_id: traffic.id, content }]);
        assert.equal(scope.lines.filter(line => line.includes('5 dias úteis após a C4 receber o briefing e todos os demais itens')).length, 1);
        assert.doesNotMatch(scope.lines.join(' '), /pós-briefing/);
    }
    const section = render(ContractSection, { number: 5, title: 'Vigência', lines: terms.duration });
    assert.ok(pricing.includes(render(ContractPrices, snapshot)));
    for (const text of [TERMINATION_CLAUSE, '30 dias de antecedência', '6 meses', 'automaticamente']) {
        assert.ok(summary.includes(text) && section.includes(text), text);
    }
    assert.match(summary, /pix2@c4marketing\.com\.br/);
    assert.match(summary, /financeiro da C4 Marketing/);
    assert.doesNotMatch(summary + pricing, /pix@c4marketing|50%|dia 10|7 dias úteis após o aceite|12\.000,00|4\.500,00|7\.500,00/);
    assert.equal(snapshot.company.cnpj, '24.043.876/0001-83');
    assert.match(render(ContractScope, snapshot), /Facebook e Instagram/);

    const fee = (services, months, elapsed) => earlyTerminationFee(services, months, elapsed);
    assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7].map(i => fee(proposal.services, 6, i)),
        [7500, 7500, 7500, 7500, 5000, 2500, 0, 0]);
    assert.equal(fee([traffic, gift], 24, 0), 11400);
    assert.equal(fee([traffic], 3, 1), 3000);
    const site = { id: 'website', price: 10000, paymentTerms: 'Pagamento na entrega.' };
    const ai = { id: 'ai_agents', price: 0, recurringPrice: 110.50, setupPrice: 4500 };
    const hosting = { id: 'hosting', price: 80.10 };
    assert.equal(fee([hosting, site, ai], 6, 1), 571.80);
    assert.equal(fee([hosting], 6, 5), 80.10);
    assert.equal(fee([site, gift], 6, 0), 0);
    assert.throws(() => fee([traffic], 6, -1));
    const oneTime = buildContract({ ...proposal, services: [site, gift] }, []);
    assert.doesNotMatch(render(ContractDetails, oneTime), /20%|30 dias de antecedência|mensalidade|Google Ads/);
    assert.equal(oneTime.terms.campaignResults, undefined);
    assert.match(render(ContractDetails, oneTime), /despesas adicionais/);
    assert.doesNotMatch(render(ContractDetails, oneTime), /verba de mídia/);
    assert.match(render(ContractPrices, oneTime), /Pagamento na entrega/);
    const mixed = buildContract({ ...proposal, services: [hosting, ai, gift] }, []);
    assert.ok(mixed.terms.duration.includes(TERMINATION_CLAUSE));
    assert.match(render(ContractPrices, mixed), /no ato do aceite/);
    assert.doesNotMatch(render(ContractDetails, mixed), /15 dias úteis/);
    const old = buildContract({ ...proposal, services: ['traffic_management'] }, []);
    assert.match(render(ContractPrices, old), /2\.500,00/);

    const sql = await readFile('supabase/migrations/20240201_add_more_templates.sql', 'utf8');
    const websiteSql = await readFile('supabase/migrations/20260313153000_update_website_contract_template_default_delivery_timeline.sql', 'utf8');
    for (const [id, oldText, content] of [
        ['landing_page', '7 (sete) dias', sql.split("('landing_page', '")[1].split("');")[0]],
        ['ecommerce', '60 (sessenta) dias', sql.split("('ecommerce', '")[1].split("');")[0]],
        ['website', '30 dias úteis', websiteSql.split('$$')[1]],
    ]) {
        if (id === 'website') {
            const customized = serviceScope({id, price: 100}, [{service_id:id, content}], onlySite);
            assert.doesNotMatch(customized.lines.join(' '), /3 .três. rodadas|quitação integral/);
        }
        assert.ok(content.includes(oldText));
        const deliveryTimeline = '18 dias úteis após aprovação';
        const service = { id, price: 100, deliveryTimeline };
        const scope = serviceScope(service, [{ service_id: id, content }]);
        assert.equal(scope.lines.filter(line => line.includes(deliveryTimeline)).length, 1);
        assert.ok(!scope.lines.join(' ').includes(oldText));
        assert.ok(scope.lines.length > 2);
        assert.ok(buildContract({ ...proposal, services: [service] }, []).terms.deadlines[0].includes(deliveryTimeline));
    }
    console.log('OK — proposta, minuta, cópia, pagamentos, multa, prazos personalizados e modelos do repositório');
} finally {
    await vite.close();
}
