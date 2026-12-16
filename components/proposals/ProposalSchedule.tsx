import React from 'react';
import { isRecurringContractService } from '../../lib/contractTerms';
import { servicePaymentTerms } from '../../lib/commercialTerms';
import { getProposalServiceLabel } from '../../lib/proposalPaymentTerms';
import { getRecurringAmount, getSetupAmount, pricingError, proposalSchedule, type ProposalService } from '../../lib/proposalPricing';

const money = (value: number) => value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

export default function ProposalSchedule({ services, duration }: { services: ProposalService[]; duration: number }) {
    const error = pricingError(services, duration);
    if (error) return <p role="alert" className="text-sm text-red-700">{error}</p>;

    const { periods, regular, saving } = proposalSchedule(services, duration);
    const recurring = services.filter(service => isRecurringContractService(service.id));
    return (
        <div className="space-y-3 text-sm text-left tabular-nums break-inside-avoid">
            {regular > 0 && <strong>{recurring.map(service => getProposalServiceLabel(service.id)).join(' + ')}</strong>}
            {regular > 0 && periods.map(({ start, end, monthly }) => (
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-current/20 pt-2" key={start}>
                    <div>
                        <strong>{start === end ? `${start}ª parcela` : `${start}ª à ${end}ª parcela`}</strong>
                        {saving > 0 && <p>{monthly < regular ? 'Com desconto' : 'Sem desconto'}</p>}
                    </div>
                    <strong>{money(monthly)} por mês</strong>
                </div>
            ))}
            {recurring.length > 1 && recurring.map((service,index) => {
                const intro = service.introductoryRate;
                return (
                    <p key={service.id+index}>
                        <strong>{getProposalServiceLabel(service.id)}</strong> · {money(getRecurringAmount(service))} por mês
                        {intro && `, com redução para ${money(intro.price)} até a ${intro.months}ª parcela`}.
                    </p>
                );
            })}
            {services.map((service,index) => {
                const label = getProposalServiceLabel(service.id);
                if (service.complimentary) return <p key={service.id+index}><strong>{label}</strong> · Cortesia, sem custo adicional.</p>;
                const amount = getSetupAmount(service);
                if (!amount) return null;
                return (
                    <div key={service.id+index}>
                        <strong>{label}</strong> · Pagamento único de {money(amount)}.
                        <p>{servicePaymentTerms(service)}</p>
                    </div>
                );
            })}
        </div>
    );
}
