import React from 'react';
import type { ReviewedContract } from '../lib/commercialTerms';
import { ContractPrices } from './proposals/ContractSections';

export default function Pricing({ prices }: Pick<ReviewedContract, 'prices'>) {
  return (
    <section className="py-12 bg-white px-4 print:py-4 break-inside-avoid">
      <div className="max-w-3xl mx-auto bg-slate-900 text-white rounded-3xl p-5 sm:p-10 print:bg-white print:text-slate-900 print:p-0">
        <h2 className="text-3xl font-black mb-6">Investimento</h2>
        <div className="bg-white text-slate-900 rounded-2xl p-5 sm:p-8 print:p-3">
          <ContractPrices prices={prices} />
        </div>
      </div>
    </section>
  );
}
