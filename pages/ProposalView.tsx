import { businessDate, COMMERCIAL_EMAIL, type CommercialConditions } from '../lib/commercialConditions';
import React, { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import Header from '../components/Header';
import Hero from '../components/Hero';
import Services from '../components/Services';
import { negotiatedServices, pricingError, type ProposalService } from '../lib/proposalPricing';
import { ContractSigning } from '../components/proposals/ContractSigning';
import { buildContract, type ContractTemplate, type ReviewedContract } from '../lib/commercialTerms';
import { acceptedContract, loadContractTemplates } from '../lib/contractDocuments';
import Pricing from '../components/Pricing';
import ContractDetails from '../components/ContractDetails';
import Footer from '../components/Footer';


interface Proposal {
    id: number;
    slug: string;
    company_name: string;
    responsible_name: string;
    monthly_fee: number;
    setup_fee: number;
    media_limit: number;
    commercial_conditions?: CommercialConditions;
    created_at: string;
    contract_duration: number;
    status?: string;
    services?: ProposalService[] | string[]; // Support both new (detailed) and old (simple string[]) formats
}

const ProposalView: React.FC = () => {
    const { slug } = useParams<{ slug: string }>();
    const [proposal, setProposal] = useState<Proposal | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(false);
    const [attempt, setAttempt] = useState(0);
    const [templates, setTemplates] = useState<ContractTemplate[]>([]);
    const [record, setRecord] = useState<ReviewedContract | null>(null);
    const [termsUnavailable, setTermsUnavailable] = useState(false);

    const [showForm, setShowForm] = useState(false);

    useEffect(() => {
        let cancelled = false;
        setLoading(true);
        setError(false);
        setProposal(null);
        setTemplates([]);
        setShowForm(false);
        setRecord(null);
        setTermsUnavailable(false);
        const fetchProposal = async () => {
            try {
                const { data, error, status } = await supabase.rpc('get_proposal_by_slug', { p_slug: slug });
                if (cancelled || status === 401 || status === 403 || error?.code === '42501') return;
                if (error) throw error;
                if (!data) return;
                setProposal(data);
                try {
                    if (data.status === 'accepted') {
                        if (!data.id) return;
                        const { data: { session } } = await supabase.auth.getSession();
                        if (!session) return;
                        // Respect existing access policies. Never label today's terms as accepted.
                        const { data: row, error: readError } = await supabase.from('acceptances')
                            .select('contract_snapshot').eq('proposal_id', data.id)
                            .order('timestamp', { ascending: false }).limit(1).maybeSingle();
                        if (readError) throw readError;
                        if (!cancelled) {
                            setRecord(acceptedContract(row?.contract_snapshot));
                            if (row?.contract_snapshot?.proposal) setProposal({ ...row.contract_snapshot.proposal, status: 'accepted' });
                        }
                    } else {
                        const models = await loadContractTemplates(data);
                        if (!cancelled) setTemplates(models);
                    }
                } catch {
                    if (!cancelled) setTermsUnavailable(true);
                }
            } catch {
                if (!cancelled) setError(true);
            } finally {
                if (!cancelled) setLoading(false);
            }
        };
        fetchProposal();
        return () => { cancelled = true; };
    }, [slug, attempt]);

    const negotiated = negotiatedServices(proposal?.services);
    const invalidPricing = proposal && negotiated && pricingError(negotiated, proposal.contract_duration);
    const alreadyAccepted = proposal?.status === 'accepted';

    const documentTerms = proposal?.id && (record || buildContract(proposal, templates));
    const canShowTerms = !termsUnavailable && (proposal?.status !== 'accepted' || !!record);

    const handlePrint = () => {
        window.print();
    };

    if (loading) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-white">
                <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-brand-coral"></div>
            </div>
        );
    }

    if (error) return <main className="min-h-screen grid place-content-center gap-4 px-6 text-center bg-white text-slate-900">
        <h1 className="text-2xl font-bold">Não foi possível consultar a proposta.</h1>
        <button className="underline" onClick={() => setAttempt(n => n + 1)}>Tentar novamente</button>
    </main>;

    if (alreadyAccepted && !proposal.id) {
        return <main className="min-h-screen grid place-content-center gap-4 px-6 text-center bg-white text-slate-900">
            <h1 className="text-2xl font-bold">Proposta já aceita</h1>
            <a className="underline" href="/">Entre na conta autorizada para consultar o contrato</a>
        </main>;
    }

    if (!proposal || !documentTerms) {
        return (
            <div className="min-h-screen flex flex-col items-center justify-center bg-slate-50 p-4">
                <h1 className="text-4xl font-black text-slate-900 mb-4">404</h1>
                <p className="text-slate-500 mb-8">Proposta não encontrada ou expirada.</p>
                <a href="/" className="text-brand-coral font-bold hover:underline">Voltar ao início</a>
            </div>
        );
    }

    return (
        <div className="min-h-screen flex flex-col">
            {/* Floating Action Buttons */}
            <div className="fixed bottom-0 inset-x-0 z-50 flex items-center justify-center gap-2 p-2 bg-white/95 sm:inset-x-auto sm:bottom-8 sm:right-8 sm:flex-col sm:items-stretch sm:gap-3 sm:p-0 sm:bg-transparent no-print print:!hidden max-sm:[&>button]:text-xs max-sm:[&>button]:px-3 max-sm:[&>button]:py-3 max-sm:[&_svg]:hidden">
                <button
                    onClick={handlePrint}
                    className="bg-brand-dark text-white p-4 rounded-full shadow-2xl hover:scale-105 transition-transform flex items-center gap-2 font-semibold"
                >
                    <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z" />
                    </svg>
                    PDF / Imprimir
                </button>
                {proposal.status === 'accepted' && <p className="rounded-xl bg-white text-slate-900 p-3">Proposta já aceita</p>}
                {!alreadyAccepted && canShowTerms && !invalidPricing && (
                    <button
                        onClick={() => setShowForm(true)}
                        className="bg-brand-coral text-white p-4 px-8 rounded-full shadow-2xl hover:bg-red-500 hover:scale-105 transition-all font-bold text-lg"
                    >
                        Aceitar Proposta
                    </button>
                )}
                <button
                    onClick={() => window.open(`/p/${slug}/contract`, '_blank')}
                    className="bg-white text-slate-700 p-4 px-6 rounded-full shadow-2xl hover:scale-105 transition-transform flex items-center justify-center gap-2 font-bold border border-slate-200"
                    title="Ver Minuta do Contrato"
                >
                    <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                    </svg>
                    Contrato
                </button>
            </div>

            <div className="print:hidden"><Header /></div>

            <main className="flex-grow">
                <Hero
                    companyName={proposal.company_name}
                    responsibleName={proposal.responsible_name}
                    createdAt={proposal.created_at}
                    contractDuration={proposal.contract_duration}
                    services={proposal.services}
                />

                <div id="services">
                    <Services services={proposal.services} />
                </div>

                <div id="pricing">
                    <Pricing prices={documentTerms.prices} />
                </div>

                {proposal.status === 'active' && proposal.commercial_conditions?.validUntil < businessDate() &&
                    <p className="p-4 text-center font-bold bg-amber-50">Prazo para nova solicitação encerrado. Peça à C4 a revisão das condições.</p>}
                <div id="contract">
                    {canShowTerms ? <ContractDetails terms={documentTerms.terms} /> : (
                        <p role="status" className="text-center px-6 py-8">
                            {alreadyAccepted
                                ? termsUnavailable ? 'Não foi possível consultar o documento aceito.'
                                    : 'Consulte a cópia do contrato registrado no aceite para conferir as condições originais.'
                                : 'Não foi possível carregar a minuta. Confira as condições antes de aceitar.'}
                            {termsUnavailable && <button className="ml-2 underline" onClick={() => setAttempt(n => n + 1)}>Tentar novamente</button>}
                        </p>
                    )}
                </div>
            </main>

            <Footer isAccepted={alreadyAccepted} />

            <p className="py-4 text-center bg-white text-slate-800">
                <a className="underline" href={`mailto:${COMMERCIAL_EMAIL}?subject=Cancelamento%20da%20proposta%20${proposal.id}`}>Solicitar cancelamento ou exercer o direito de arrependimento</a>
            </p>
            {showForm && <ContractSigning proposal={proposal} close={()=>setShowForm(false)} />}
        </div>
    );
};

export default ProposalView;
