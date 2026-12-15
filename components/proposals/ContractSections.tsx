import { highlightClause } from '../../lib/commercialConditions';
import React from 'react';
import type { ReviewedContract } from '../../lib/commercialTerms';
import ProposalSchedule from './ProposalSchedule';

const money = (amount: number) => amount.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

export function ContractPrices({ prices }: Pick<ReviewedContract, 'prices'>) {
    if (prices.detailed) return <ProposalSchedule services={prices.services} duration={prices.duration} />;
    return (
        <div className="space-y-2 text-sm">
            {prices.monthly > 0 && <p>Mensalidade de {money(prices.monthly)}.</p>}
            {prices.setup > 0 && <p>Pagamento único de {money(prices.setup)}.</p>}
        </div>
    );
}

export function ContractScope({ scope }: Pick<ReviewedContract, 'scope'>) {
    return (
        <div className="space-y-5">
            {scope.map((service, index) => (
                <div key={index} className="break-inside-avoid pl-4 border-l-2 border-slate-200">
                    <h3 className="font-bold mb-2 text-slate-800 break-after-avoid">2.{index + 2}. {service.title}</h3>
                    {service.lines.map((line, i) => (
                        <p key={i} className="text-sm whitespace-pre-wrap text-slate-700 leading-relaxed break-inside-avoid">{line}</p>
                    ))}
                </div>
            ))}
        </div>
    );
}

export function ContractSection({ number, title, lines, children }: {
    number: number;
    title: string;
    lines: string[];
    children?: React.ReactNode;
}) {
    return (
        <div className="mb-8">
            <h2 className="text-lg font-bold mb-4 uppercase text-slate-900 border-l-4 border-brand-coral pl-3">{number}. {title}</h2>
            {children}
            {lines.map((line, index) => (
                <p key={index} className={'mb-2 text-sm print:text-[12pt] break-inside-avoid ' + (highlightClause(line) ? 'font-bold' : '')}>{number}.{index + (children ? 2 : 1)}. {line}</p>
            ))}
        </div>
    );
}
