import { businessDate } from '../../lib/commercialConditions';
import React from 'react';
import { monthlyDates } from '../../lib/paymentDates';

export default function PaymentDates({ dates, months, onChange }: {
    dates: string[];
    months: number;
    onChange: (dates: string[]) => void;
}) {
    const input = 'mt-1 block w-full min-w-0 rounded-lg bg-white border border-slate-300 p-2 text-slate-900';
    return (
        <fieldset className='my-4 space-y-3 rounded-2xl border border-slate-200 p-4 text-sm bg-white text-slate-800'>
            <legend className='font-bold px-2'>Vencimentos das mensalidades</legend>
            <p>
                Combine as datas com o financeiro. A primeira data gera o calendário mensal. Ajuste cada parcela
                antes da assinatura.
            </p>
            <label className='block'>
                Primeiro vencimento
                <input
                    className={input}
                    type='date'
                    min={businessDate()}
                    value={dates[0] || ''}
                    onChange={(e) => onChange(monthlyDates(e.target.value, months))}
                />
            </label>
            {dates.length > 1 && (
                <div className='grid sm:grid-cols-2 gap-3'>
                    {dates.slice(1).map((date, i) => (
                        <label key={i} className='min-w-0'>
                            {i + 2}ª parcela
                            <input
                                className={input}
                                required
                                type='date'
                                min={dates[i]}
                                value={date}
                                onChange={(e) => {
                                    const next = dates.slice();
                                    next[i + 1] = e.target.value;
                                    onChange(next);
                                }}
                            />
                        </label>
                    ))}
                </div>
            )}
        </fieldset>
    );
}
