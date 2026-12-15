import { CONDITIONS_REVISION, highlightClause } from '../../../lib/commercialConditions.ts';
import { formatContractAddress, type ContractAddress } from '../../../lib/contractAddress.ts';
import { jsPDF } from 'npm:jspdf@4.2.0';
import { Buffer } from 'node:buffer';
import { type ReviewedContract } from '../../../lib/commercialTerms.ts';
import { getProposalServiceLabel } from '../../../lib/proposalPaymentTerms.ts';
import { getRecurringAmount, getSetupAmount, proposalSchedule } from '../../../lib/proposalPricing.ts';
import { signingConsent } from '../../../lib/signingConsent.ts';

const money = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
export function contractPdf(
    id: number,
    client: { companyName: string; cnpj: string; name: string; address: ContractAddress },
    agency: string,
    contract: ReviewedContract,
    contacts: string[] = [],
) {
    const pdf = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
    let y = 30;
    const page = () => {
        pdf.setTextColor('#143847').setFont('helvetica', 'bold').setFontSize(12);
        pdf.text('C4 MARKETING', 18, 16);
        pdf.setFontSize(9).text('PROPOSTA E CONTRATO ' + id, 192, 16, { align: 'right' });
        pdf.setDrawColor('#e96c62').setLineWidth(0.7).line(18, 20, 192, 20);
        pdf.setFontSize(9).text('Versão ' + CONDITIONS_REVISION + '  |  Assinatura eletrônica  |  Página ' + pdf.getNumberOfPages(), 18, 286);
        y = 30;
    };
    page();
    // Keep consecutive headings together with the first paragraph of the section.
    const headings: string[] = [];
    function line(text: string, title = false) {
        // Reject unrepresentable input instead of corrupting the signed text.
        text = text.replace(/[–—]/g, '-').replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/\s+/g, ' ').trim();
        if (/[^\x20-\x7e\xa0-\xff]/.test(text)) throw new Error('Caractere não suportado no PDF');
        const style = () => pdf.setFont('helvetica', title || highlightClause(text) ? 'bold' : 'normal')
            .setFontSize(title ? 13 : 12);
        style();
        const parts: string[] = pdf.splitTextToSize(text, 172);
        if (title) {
            headings.push(...parts);
            return;
        }
        const step = 5.6;
        const reserve = headings.length * 8.4;
        const nextPage = () => { pdf.addPage(); page(); style(); };
        if (y > 30 && y + Math.min(parts.length, 12) * step + reserve > 277) nextPage();
        if (headings.length) {
            pdf.setFont('helvetica', 'bold').setFontSize(13);
            for (const heading of headings) {
                pdf.text(heading, 18, y + 2);
                y += 8.4;
            }
            headings.length = 0;
            style();
        }
        for (const part of parts) {
            if (y > 272) nextPage();
            pdf.text(part, 18, y);
            y += step;
        }
        y += 1.8;
    }
    const { company, terms, prices, scope } = contract;
    line('Contrato de prestação de serviços de marketing e tecnologia', true);
    line('1. Partes', true);
    line(
        'Contratada — ' + company.name + ', CNPJ ' + company.cnpj + ', ' + company.city + ', representada por ' +
            agency + '.',
    );
    line(
        'Contratante — ' + client.companyName + ', CNPJ ' + client.cnpj + ', com sede em ' +
            formatContractAddress(client.address) + ', representada por ' + client.name +
            '.',
    );
    contacts.forEach((entry) => line(entry));
    line('2. Objeto e escopo da proposta comercial ' + id, true);
    line('2.1. Condições específicas da proposta', true);
    terms.summary?.forEach((entry) => line(entry));
    scope.forEach((s, i) => {
        line('2.' + (i + 2) + '. ' + s.title, true);
        s.lines.forEach((t) => line(t));
    });
    const section = (title: string, clauses: string[], start = 1) => {
        if (title) line(title, true);
        clauses.forEach((t, i) => line((title[0] || '4') + '.' + (start + i) + '. ' + t));
    };
    line('3. Obrigações das partes', true);
    line('3.1. Contratada', true);
    terms.agency.forEach((t) => line(t));
    line('3.2. Contratante', true);
    terms.client.forEach((t) => line(t));
    if (terms.deliveryStart) {
        line('3.3. Início da contagem dos prazos dos serviços', true);
        line(terms.deliveryStart);
    }
    if (terms.campaignResults) {
        line('3.4. Resultados das campanhas de tráfego pago', true);
        line(terms.campaignResults);
    }
    line('4. Preço e pagamento', true);
    line('4.1. Condições comerciais', true);
    if (prices.detailed) {
        const { periods, regular, saving } = proposalSchedule(prices.services, prices.duration);
        if (regular) {
            for (const p of periods) {
                line(
                    (p.start === p.end ? p.start + 'ª parcela' : p.start + 'ª à ' + p.end + 'ª parcela') + ' — ' +
                        money(p.monthly) + ' por mês' +
                        (saving ? p.monthly < regular ? ' com desconto.' : ' sem desconto.' : '.'),
                );
            }
        }
        for (const s of prices.services) {
            const label = getProposalServiceLabel(s.id);
            if (s.complimentary) line(label + ' — Cortesia, sem custo adicional.');
            if (getRecurringAmount(s)) {
                line(
                    label + ' — Mensalidade regular de ' + money(getRecurringAmount(s)) +
                        (s.introductoryRate
                            ? ', com valor de ' + money(s.introductoryRate.price) + ' até a ' +
                                s.introductoryRate.months + 'ª mensalidade.'
                            : '.'),
                );
            }
            if (getSetupAmount(s)) {
                line(label + ' — Pagamento único de ' + money(getSetupAmount(s)) + '. ' + (s.paymentTerms || ''));
            }
        }
    } else {
        if (prices.monthly) line('Mensalidade de ' + money(prices.monthly) + '.');
        if (prices.setup) line('Pagamento único de ' + money(prices.setup) + '.');
    }
    section('', terms.payments, 2);
    section('5. Vigência e rescisão', terms.duration);
    section('6. Propriedade intelectual e uso de marca', terms.ownership);
    section('7. Confidencialidade e proteção de dados', terms.privacy);
    section('8. Foro', terms.forum);
    if (y > 68) { pdf.addPage(); page(); }
    section('9. Assinatura eletrônica', terms.signing);
    if (y > 176) { pdf.addPage(); page(); }
    line('Declaração da contratante', true);
    line(signingConsent);
    return Buffer.from(pdf.output('arraybuffer')).toString('base64');
}
