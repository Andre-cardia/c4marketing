import { highlightClause } from '../lib/commercialConditions';
import React from 'react';
import type { ReviewedContract } from '../lib/commercialTerms';

export default function ContractDetails({ terms }: Pick<ReviewedContract, 'terms'>) {
  const clauses = [
    { title: 'Condições específicas da proposta', lines: terms.summary ?? [] },
    { title: 'Pagamento', lines: terms.payments },
    { title: 'Vigência e rescisão', lines: terms.duration },
    { title: 'Prazos de entrega', lines: terms.deliveryStart ? [terms.deliveryStart, ...terms.deadlines] : terms.deadlines },
    ...(terms.campaignResults ? [{ title: 'Resultados das campanhas de tráfego pago', lines: [terms.campaignResults] }] : []),
    { title: 'Responsabilidades da C4', lines: terms.agency },
    { title: 'Responsabilidades do cliente', lines: terms.client },
    { title: 'Propriedade intelectual e uso de marca', lines: terms.ownership },
    { title: 'Confidencialidade', lines: terms.privacy ?? ['As partes devem manter sigilo sobre as informações compartilhadas e respeitar a Lei Geral de Proteção de Dados (LGPD).'] },
    ...(terms.signing ? [{ title: 'Foro', lines: terms.forum }, { title: 'Assinatura eletrônica', lines: terms.signing }] : []),
  ];

  return (
    <section className="py-14 bg-slate-50 print:py-4">
      <div className="max-w-6xl mx-auto px-4 sm:px-6">
        <h2 className="text-3xl font-bold text-slate-900 mb-8 text-center">Condições do contrato</h2>
        <div className="grid md:grid-cols-2 gap-5 print:block">
          {clauses.filter(section => section.lines.length).map(section => (
            <div key={section.title} className="bg-white p-6 print:p-3 print:mb-3 rounded-2xl border border-slate-200">
              <h3 className="text-lg font-bold text-slate-800 mb-3 border-l-4 border-brand-coral pl-3">{section.title}</h3>
              <div className="space-y-2 text-slate-700 text-sm leading-relaxed">
                {section.lines.map((line, i) => <p key={i} className={'break-inside-avoid print:text-[12pt] ' + (highlightClause(line) ? 'font-bold' : '')}>{line}</p>)}
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
