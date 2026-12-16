import { DocumentAccess } from '../components/AccessHelp';
import { formatContractAddress } from '../lib/contractAddress';
import { SignedFiles } from '../components/proposals/ContractSigning';
import React, { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { formatOfficialAcceptanceTimestamp, LEGACY_CONTRACT_SIGNATURE_CNPJ, normalizeWebsiteDeliveryTimeline, WEBSITE_DEFAULT_DELIVERY_TIMELINE } from '../lib/contractTerms';
import { getRecurringAmount, getSetupAmount, negotiatedServices, type ProposalService } from '../lib/proposalPricing';
import { acceptedContract, loadContractTemplates } from '../lib/contractDocuments';
import { buildContract, company, type ContractTemplate, type ReviewedContract } from '../lib/commercialTerms';
import { ContractPrices, ContractScope, ContractSection } from '../components/proposals/ContractSections';
import ProposalSchedule from '../components/proposals/ProposalSchedule';
import Header from '../components/Header';
import { Printer, Download, ArrowLeft } from 'lucide-react';
import { jsPDF } from 'jspdf';
import html2canvas from 'html2canvas';
import logo from '../assets/logo.png';

interface Proposal {
    id: number;
    company_name: string;
    responsible_name: string;
    cnpj?: string;
    cpf?: string;
    monthly_fee: number;
    setup_fee: number;
    contract_duration: number;
    created_at: string;
    services?: ProposalService[] | string[];
    accepted_at?: string;
    is_legacy?: boolean;
}

const ContractView: React.FC = () => {
    const { slug, id } = useParams<{ slug?: string; id?: string }>();
    const navigate = useNavigate();
    const [proposal, setProposal] = useState<Proposal | null>(null);
    const [templates, setTemplates] = useState<ContractTemplate[]>([]);
    const [loading, setLoading] = useState(true);

    const [contacts, setContacts] = useState<string[]>([]);
    const [signedAddress, setSignedAddress] = useState('');
    const [signedId,setSignedId] = useState<number | null>(null);
    const [reviewed, setReviewed] = useState<ReviewedContract | null>(null);
    const [issue, setIssue] = useState<React.ComponentProps<typeof DocumentAccess>['issue']>();
    const [attempt, setAttempt] = useState(0);

    useEffect(() => {
        let cancelled = false;
        setLoading(true);
        setIssue(undefined);
        setProposal(null);
        setSignedId(null);
        setSignedAddress('');
        setContacts([]);
        const load = async () => {
            try {
                let live: Proposal | null = null;
                let acceptance = null;
                if (id) {
                    const { data, error, status } = await supabase.from('acceptances').select('*').eq('id', id).single();
                    if (cancelled) return;
                    if (status === 401 || status === 403 || error?.code === '42501') return setIssue('restricted');
                    if (error && error.code !== 'PGRST116') throw error;
                    if (!data) return setIssue('restricted');
                    acceptance = data;
                } else if (slug) {
                    const { data, error, status } = await supabase.rpc('get_proposal_by_slug', { p_slug: slug });
                    if (cancelled) return;
                    if (status === 401 || status === 403 || error?.code === '42501') return setIssue('restricted');
                    if (error) throw error;
                    if (!data) return setIssue('missing');
                    live = data;
                    if (data.status === 'accepted') {
                        if (!data.id) return setIssue('accepted');
                        const { data: { session } } = await supabase.auth.getSession();
                        if (cancelled) return;
                        if (!session) return setIssue('accepted');
                        const { data: row, error: archiveError } = await supabase.from('acceptances')
                            .select('id,proposal_id,company_name,name,cnpj,timestamp,contract_snapshot')
                            .eq('proposal_id', data.id).order('timestamp', { ascending: false }).limit(1).maybeSingle();
                        if (cancelled) return;
                        if (archiveError) throw archiveError;
                        if (!row) return setIssue('accepted');
                        acceptance = row;
                    }
                }

                const snapshot = acceptance?.contract_snapshot;
                if (acceptance && !snapshot?.proposal && !live && acceptance.proposal_id) {
                    const { data } = await supabase.from('proposals').select('*').eq('id', acceptance.proposal_id).single();
                    live = data;
                }
                const source: Proposal | null = snapshot?.proposal ?? live;
                if (!source && !acceptance) throw new Error('Proposta não encontrada.');
                const data: Proposal = source || {
                    id: 0, company_name: acceptance.company_name, responsible_name: acceptance.name,
                    monthly_fee: 0, setup_fee: 0, contract_duration: 0, created_at: acceptance.timestamp,
                    services: [], is_legacy: true,
                };
                const models = acceptance ? snapshot?.templates ?? [] : await loadContractTemplates(data);
                const document = acceptance ? acceptedContract(snapshot) : buildContract(data, models);
                if (cancelled) return;
                setSignedId(snapshot?.signature ? acceptance.id : null);
                if (snapshot?.signature && snapshot.requires_address) {
                    // Keep the address out of public proposal data and shared financial snapshots.
                    const { data: party } = await supabase.functions.invoke('contract-signing', {
                        body: { action: 'party', acceptanceId: acceptance.id },
                    });
                    if (cancelled) return;
                    if (party?.contacts) setContacts(party.contacts);
                    if (party?.address) setSignedAddress(formatContractAddress(party.address));
                }
                setReviewed(document);
                setTemplates(models);
                setProposal(acceptance ? {
                    ...data,
                    company_name: acceptance.company_name || data.company_name,
                    responsible_name: acceptance.name || data.responsible_name,
                    cnpj: acceptance.cnpj || data.cnpj,
                    accepted_at: acceptance.timestamp,
                } : data);
            } catch {
                if (!cancelled) setIssue('offline');
            } finally {
                if (!cancelled) setLoading(false);
            }
        };
        load();
        return () => { cancelled = true; };
    }, [slug, id, attempt]);

    const handlePrint = () => {
        window.print();
    };

    const generatePDF = async () => {
        const element = document.getElementById('contract-content');
        if (!element) return;

        // Measure in the same layout used for capture, even on narrow screens.
        const scale = 2;
        const blocks: { top: number; bottom: number }[] = [];
        const canvas = await html2canvas(element, {
            scale, windowWidth: 1100,
            onclone: doc => {
                const content = doc.getElementById('contract-content')!;
                const origin = content.getBoundingClientRect().top;
                content.querySelectorAll('.break-inside-avoid, p, li, h2, h3').forEach(node => {
                    const rect = node.getBoundingClientRect();
                    blocks.push({ top: Math.floor((rect.top - origin) * scale), bottom: Math.ceil((rect.bottom - origin) * scale) });
                });
            },
        });
        const pdf = new jsPDF('p', 'mm', 'a4');
        const width = pdf.internal.pageSize.getWidth();
        const margin = 10;
        const pageHeight = Math.floor((pdf.internal.pageSize.getHeight() - 2 * margin) * canvas.width / width);
        const page = document.createElement('canvas');
        page.width = canvas.width;
        const context = page.getContext('2d')!;
        for (let start = 0; start < canvas.height;) {
            let end = Math.min(start + pageHeight, canvas.height);
            for (const block of blocks) {
                if (block.top > start && block.top < end && block.bottom > end) end = block.top;
            }
            page.height = end - start;
            context.drawImage(canvas, 0, -start);
            if (start > 0) pdf.addPage();
            pdf.addImage(page.toDataURL('image/jpeg', 0.94), 'JPEG', 0, margin, width, page.height * width / canvas.width);
            start = end;
        }
        pdf.save(`Contrato_${proposal?.company_name}.pdf`);
    };

    if (loading) return <div className="p-8 text-center">Carregando contrato...</div>;
    if (issue || !proposal) return <DocumentAccess issue={issue ?? 'missing'} retry={() => setAttempt(n => n + 1)} />;

    const contractor = reviewed?.company ?? company;
    const negotiated = negotiatedServices(proposal.services);

    return (
        <div className="min-h-screen bg-slate-100 print:bg-white">
            <div className="print:hidden">
                <Header />
                <div className="max-w-4xl mx-auto px-4 py-6 flex flex-wrap gap-3 justify-between items-center">
                    <button onClick={() => navigate(slug ? `/p/${slug}` : '/')} className="flex items-center gap-2 text-slate-600 hover:text-brand-coral">
                        <ArrowLeft className="w-5 h-5" /> {slug ? 'Voltar para Proposta' : 'Voltar'}
                    </button>
                    {signedId ? <SignedFiles id={signedId} /> : <div className="flex gap-4">
                        <button onClick={handlePrint} className="flex items-center gap-2 bg-white text-slate-700 px-4 py-2 rounded-lg border border-slate-300 hover:bg-slate-50 font-bold shadow-sm">
                            <Printer className="w-5 h-5" /> Imprimir
                        </button>
                        <button onClick={generatePDF} className="flex items-center gap-2 bg-brand-coral text-white px-4 py-2 rounded-lg hover:bg-red-500 font-bold shadow-md">
                            <Download className="w-5 h-5" /> Baixar PDF
                        </button>
                    </div>}
                </div>
            </div>

            <style>{'@media print { #contract-content :is(p,li,span,div) { font-size: 12pt; line-height: 1.45; } }'}</style>
            <div id="contract-content" className="max-w-4xl mx-auto bg-white p-5 md:p-16 my-8 shadow-xl print:shadow-none print:my-0 print:p-0 text-slate-900 leading-relaxed text-left break-words">

                {/* Header */}
                <div className="text-center border-b border-slate-200 pb-8 mb-12">
                    <img src={logo} alt="C4 Marketing" className="h-12 mx-auto mb-6" />
                    <h1 className="text-2xl font-black uppercase tracking-wide mb-2">Contrato de Prestação de Serviços de Marketing e Tecnologia</h1>
                    <p className="text-slate-500 font-medium text-sm">{signedId ? 'Cópia para consulta · Baixe o PDF original para verificar as assinaturas' : proposal.accepted_at ? 'Contrato aceito' : 'Minuta para conferência'}</p>
                </div>

                {/* 1. Identification */}
                <div className="mb-8">
                    <h2 className="text-lg font-bold mb-4 uppercase text-slate-900 border-l-4 border-brand-coral pl-3">1. Das Partes Contratantes</h2>
                    <div className="bg-slate-50 p-6 rounded-lg text-sm border border-slate-100">
                        <p className="mb-4">
                            <strong>CONTRATADA:</strong> <span className="uppercase">{contractor.name}</span>, pessoa jurídica de direito privado, inscrita no CNPJ sob o nº {contractor.cnpj}, com sede em {contractor.city}.
                        </p>
                        <p>
                            <strong>CONTRATANTE:</strong> <span className="uppercase">{proposal.company_name}</span>, {proposal.accepted_at ? 'neste ato representada por seu responsável legal' : 'aos cuidados de'} <strong>{proposal.responsible_name}</strong>{proposal.cnpj ? `, inscrita no CNPJ/MF sob o nº ${proposal.cnpj}` : ''}.
                            {signedAddress && <span className="block">Sede da contratante — {signedAddress}.</span>}
                            {!proposal.accepted_at && !proposal.cnpj && ' Razão social, CNPJ, endereço completo e representante legal a confirmar no aceite.'}
                        </p>
                        {contacts.map((line,i) => <p key={i} className="mt-2">{line}</p>)}
                        <p className="mt-4 italic text-slate-500">
                            As partes acima identificadas têm, entre si, justo e contratado o presente Contrato de Prestação de Serviços, que se regerá pelas cláusulas seguintes e pelas condições descritas no presente instrumento.
                        </p>
                    </div>
                </div>

                {/* 2. Object (Service Schedules) */}
                <div className="mb-8">
                    <h2 className="text-lg font-bold mb-4 uppercase text-slate-900 border-l-4 border-brand-coral pl-3">2. Do Objeto do Contrato</h2>
                    <p className="mb-4 text-sm">
                        2.1. O presente contrato tem por objeto a prestação de serviços especializados descritos detalhadamente abaixo, conforme selecionado na Proposta Comercial{proposal.id > 0 ? ` nº ${proposal.id.toString().padStart(6, '0')}` : ''}:
                    </p>

                    {reviewed?.terms.summary?.map((line,i) => <p key={i} className="mb-3 font-semibold">{line}</p>)}
                    {reviewed ? <ContractScope scope={reviewed.scope} /> : (proposal.is_legacy || proposal.id === 0) ? (
                        <div className="bg-orange-50 border-l-4 border-orange-400 p-4 text-orange-700">
                            <p className="font-bold">Registro histórico de aceite</p>
                            <p className="text-sm mt-1">
                                Há um registro de aceite nesta data. O detalhamento original não está disponível nesta tela. Solicite a cópia arquivada à C4 Marketing.
                            </p>
                        </div>
                    ) : templates.length > 0 ? (
                        <div className="space-y-6">
                            {templates.map((template, index) => {
                                const serviceData = Array.isArray(proposal.services)
                                    ? (proposal.services as any[]).find(s => s.id === template.service_id)
                                    : null;
                                const serviceDetail = serviceData?.details || null;

                                // Para templates de website, substituir o prazo pelo deliveryTimeline real do serviço
                                let processedContent = template.content;
                                if (template.service_id === 'website') {
                                    const rawTimeline = serviceData?.deliveryTimeline || WEBSITE_DEFAULT_DELIVERY_TIMELINE;
                                    const deliveryTimeline = normalizeWebsiteDeliveryTimeline(rawTimeline) || WEBSITE_DEFAULT_DELIVERY_TIMELINE;
                                    processedContent = processedContent.replace(/30 dias úteis/g, deliveryTimeline);
                                }

                                return (
                                    <div key={template.id} className="pl-4 border-l-2 border-slate-200">
                                        <h3 className="font-bold text-md mb-2 text-slate-800 uppercase">2.{index + 2}. {template.title}</h3>
                                        <div className="text-sm whitespace-pre-wrap font-sans text-slate-600 leading-relaxed text-justify">
                                            {processedContent
                                                .replace(/^### .*$/gm, '')
                                                .replace(/^\d+\. [A-ZÁÉÍÓÚÂÊÎÔÛÃÕÇ][^\n]*$/gm, '')
                                                .replace(/^\d+\.\d+\.\s+/gm, '')
                                                .replace(/\n{3,}/g, '\n\n')
                                                .trim()}
                                        </div>
                                        {serviceDetail && (
                                            <div className="mt-3 p-3 bg-slate-50 rounded-lg border border-slate-100 text-sm italic text-slate-600">
                                                <strong>Detalhamento Adicional:</strong> {serviceDetail}
                                            </div>
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                    ) : (
                        <p className="text-red-500 italic text-sm">Serviços descritos conforme anexo técnico da proposta.</p>
                    )}
                </div>

                {reviewed ? (
                    <>
                        <div className="mb-8 break-inside-avoid">
                            <h2 className="text-lg font-bold mb-4 uppercase text-slate-900 border-l-4 border-brand-coral pl-3">3. Das obrigações e responsabilidades</h2>
                            <h3 className="font-bold text-sm mb-2">3.1. Da CONTRATADA</h3>
                            <ul className="list-disc pl-5 mb-4 text-sm space-y-1">
                                {reviewed.terms.agency.map(line => <li key={line}>{line}</li>)}
                            </ul>
                            <h3 className="font-bold text-sm mb-2">3.2. Da CONTRATANTE</h3>
                            <ul className="list-disc pl-5 text-sm space-y-1">
                                {reviewed.terms.client.map(line => <li key={line}>{line}</li>)}
                            </ul>
                            {reviewed.terms.deliveryStart && (
                                <div className="mt-4 break-inside-avoid">
                                    <h3 className="font-bold text-sm mb-2">3.3. Início da contagem dos prazos dos serviços</h3>
                                    <p className="text-sm font-semibold">{reviewed.terms.deliveryStart}</p>
                                </div>
                            )}
                            {reviewed.terms.campaignResults && (
                                <div className="mt-4 break-inside-avoid">
                                    <h3 className="font-bold text-sm mb-2">3.4. Resultados das campanhas de tráfego pago</h3>
                                    <p className="text-sm font-semibold">{reviewed.terms.campaignResults}</p>
                                </div>
                            )}
                        </div>
                        <ContractSection number={4} title="Do preço e das condições de pagamento" lines={reviewed.terms.payments}>
                            <p className="text-sm mb-3">4.1. Condições acordadas para os serviços selecionados</p>
                            <div className="p-4 mb-4 bg-slate-50 rounded border border-slate-200">
                                <ContractPrices prices={reviewed.prices} />
                            </div>
                        </ContractSection>
                        <ContractSection number={5} title="Da vigência e rescisão" lines={reviewed.terms.duration} />
                        <ContractSection number={6} title="Da propriedade intelectual e do uso de marca" lines={reviewed.terms.ownership} />
                    </>
                ) : (
                    <>
                        {/* Historical agreements retain the wording in use before version 3. */}
                        <div className="mb-8">
                            <h2 className="text-lg font-bold mb-4 uppercase text-slate-900 border-l-4 border-brand-coral pl-3">3. Das Obrigações e Responsabilidades</h2>

                            <h3 className="font-bold text-sm mb-2 text-slate-800">3.1. Da CONTRATADA:</h3>
                            <ul className="list-disc pl-5 mb-4 text-sm text-slate-700 space-y-1">
                                <li>Executar os serviços contratados com zelo e qualidade técnica, cumprindo os prazos estabelecidos.</li>
                                <li>Manter sigilo sobre todas as informações fornecidas pela CONTRATANTE.</li>
                                <li>Fornecer relatórios mensais de desempenho para serviços recorrentes.</li>
                                <li>Utilizar ferramentas e softwares licenciados e adequados para a execução dos trabalhos.</li>
                            </ul>

                            <h3 className="font-bold text-sm mb-2 text-slate-800">3.2. Da CONTRATANTE:</h3>
                            <ul className="list-disc pl-5 mb-4 text-sm text-slate-700 space-y-1">
                                <li>Fornecer todas as informações, acessos, senhas e materiais (logos, imagens, textos) necessários em até 5 dias úteis após a solicitação.</li>
                                <li>Efetuar os pagamentos nas datas acordadas.</li>
                                <li>Responsabilizar-se inteiramente pela veracidade e legalidade do conteúdo fornecido para publicação ou inserção nos sites/anúncios.</li>
                                <li>Custear diretamente os valores de investimento em mídia (Google Ads, Meta Ads), que não se confundem com os honorários da CONTRATADA.</li>
                            </ul>
                        </div>

                        {/* 4. Values */}
                        <div className="mb-8 break-inside-avoid">
                            <h2 className="text-lg font-bold mb-4 uppercase text-slate-900 border-l-4 border-brand-coral pl-3">4. Do Preço e Condições de Pagamento</h2>
                            <p className="mb-2 text-sm">4.1. Pelos serviços prestados, a CONTRATANTE pagará à CONTRATADA:</p>

                            <div className="bg-slate-50 p-4 rounded border border-slate-100 mb-4">
                                {(proposal.is_legacy || proposal.id === 0) ? (
                                    <p className="text-sm italic text-slate-500">
                                        * Valores e condições de pagamento estão arquivados no registro financeiro original e não constam nesta visualização recuperada.
                                    </p>
                                ) : (
                                    <>
                                        {negotiated && <ProposalSchedule services={negotiated} duration={proposal.contract_duration} />}
                                        {(negotiated ? negotiated.some(item => getRecurringAmount(item) > 0) : proposal.monthly_fee > 0) && (
                                            <p className="mb-2 text-sm">
                                                <strong>a) Honorários Mensais (Recorrente):</strong>{' '}
                                                {negotiated ? 'Conforme os períodos acima' : proposal.monthly_fee.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}, a serem pagos mensalmente via Boleto Bancário ou PIX (chave: pix2@c4marketing.com.br) até o dia 10 de cada mês.
                                            </p>
                                        )}

                                        {(negotiated ? negotiated.some(item => getSetupAmount(item) > 0) : proposal.setup_fee > 0) && (
                                            <div className="mb-0 text-sm">
                                                {!negotiated && <p><strong>{proposal.monthly_fee > 0 ? 'b)' : 'a)'} Setup / Implementação (Único):</strong> {proposal.setup_fee.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}</p>}
                                                {/* Exibe as condições de pagamento de cada serviço */}
                                                {Array.isArray(proposal.services) && (proposal.services as any[])
                                                    .filter((s: any) => !s.complimentary && s.paymentTerms && (!negotiated || s.id === 'ai_agents'))
                                                    .map((s: any, i: number) => (
                                                        <p key={i} className="mt-1 text-xs text-slate-500 italic">
                                                            * {s.paymentTerms}
                                                        </p>
                                                    ))
                                                }
                                                {/* Fallback para ai_agents sem paymentTerms customizado */}
                                                {Array.isArray(proposal.services) &&
                                                    (proposal.services as any[]).some((s: any) => s.id === 'ai_agents' && !s.paymentTerms) && (
                                                        <p className="mt-1 text-xs text-slate-500 italic">
                                                            * Para o serviço de Agentes de IA, o Setup/Implementação é cobrado no ato do aceite (pagamento único). A mensalidade inclui infraestrutura (VPS, API OpenAI – até 2 milhões de tokens/mês – e API WhatsApp). Caso o volume de tokens ultrapasse o limite mensal incluso, o valor poderá ser reajustado proporcionalmente, com comunicação prévia.
                                                        </p>
                                                    )}
                                            </div>
                                        )}
                                    </>
                                )}
                            </div>
                            <p className="text-sm mb-2">4.2. O pagamento da primeira parcela (ou valor integral, conforme o caso) deverá ser realizado em até 7 (sete) dias úteis após o aceite digital desta proposta.</p>
                            <p className="text-sm mb-2">4.3. O atraso no pagamento acarretará multa de 2% (dois por cento) e juros de mora de 1% (um por cento) ao mês.</p>
                            <p className="text-sm">4.4. A inadimplência superior a 10 (dez) dias permitirá a suspensão imediata dos serviços até a regularização.</p>
                        </div>

                        {/* 5. Term and Termination */}
                        {(() => {
                            const has53 = Array.isArray(proposal.services) && (proposal.services as any[]).some(s => s.id === 'traffic_management');
                            return (
                                <div className="mb-8">
                                    <h2 className="text-lg font-bold mb-4 uppercase text-slate-900 border-l-4 border-brand-coral pl-3">5. Da Vigência e Rescisão</h2>
                                    <p className="mb-2 text-sm">
                                        5.1. O presente contrato tem prazo de <strong>{proposal.contract_duration} meses</strong>, iniciando-se na data de aceite deste instrumento.
                                    </p>
                                    <p className="mb-2 text-sm">
                                        5.2. Para serviços recorrentes (Gestão de Tráfego, Hospedagem e Agentes de IA), o contrato renova-se automaticamente por iguais períodos, caso não haja manifestação em contrário com 30 (trinta) dias de antecedência.
                                    </p>
                                    {has53 && (
                                        <p className="mb-2 text-sm">
                                            5.3. <strong>Da Multa por Fidelidade:</strong> Em caso de rescisão antecipada imotivada por parte da CONTRATANTE antes do término do período de vigência para o serviço de Gestão de Tráfego, será devida multa equivalente a 50% (cinquenta por cento) do valor das mensalidades restantes deste serviço.
                                        </p>
                                    )}
                                    <p className="mb-2 text-sm">
                                        {has53 ? '5.4.' : '5.3.'} Após o período de vigência/fidelidade, o contrato poderá ser rescindido por qualquer das partes mediante aviso prévio de 30 (trinta) dias, sem ônus.
                                    </p>
                                </div>
                            );
                        })()}

                        {/* 6. Intellectual Property */}
                        <div className="mb-8">
                            <h2 className="text-lg font-bold mb-4 uppercase text-slate-900 border-l-4 border-brand-coral pl-3">6. Da Propriedade Intelectual</h2>
                            <p className="mb-2 text-sm">
                                6.1. Todos os materiais criados (códigos, layouts, artes) especificamente para a CONTRATANTE serão de sua propriedade após a quitação integral do contrato.
                            </p>
                            <p className="mb-2 text-sm">
                                6.2. A metodologia, segredos de negócio, estruturas de campanha e conhecimento técnico (know-how) aplicados pela CONTRATADA permanecem de sua exclusiva propriedade intelectual.
                            </p>
                        </div>

                    </>
                )}

                {reviewed?.terms.signing ? <>
                    <ContractSection number={7} title="Confidencialidade e proteção de dados" lines={reviewed.terms.privacy} />
                    <ContractSection number={8} title="Foro" lines={reviewed.terms.forum} />
                    <ContractSection number={9} title="Assinatura eletrônica" lines={reviewed.terms.signing} />
                </> : <>
                <div className="mb-8 break-inside-avoid">
                    <h2 className="text-lg font-bold mb-4 uppercase text-slate-900 border-l-4 border-brand-coral pl-3">7. Da Confidencialidade e Proteção de Dados</h2>
                    <p className="mb-2 text-sm">
                        7.1. As partes obrigam-se a manter o mais absoluto sigilo sobre quaisquer dados, informações, documentos e especificações técnicas e comerciais que venham a ter acesso em razão deste contrato.
                    </p>
                    <p className="mb-2 text-sm">
                        7.2. As partes declaram estar em conformidade com a Lei Geral de Proteção de Dados (Lei nº 13.709/2018), comprometendo-se a tratar dados pessoais apenas para os fins estritos deste contrato.
                    </p>
                </div>

                {/* 8. Forum */}
                <div className="mb-12 break-inside-avoid">
                    <h2 className="text-lg font-bold mb-4 uppercase text-slate-900 border-l-4 border-brand-coral pl-3">8. Do Foro</h2>
                    <p className="text-sm">
                        8.1. E por estarem assim justos e contratados, as partes elegem o Foro da Comarca de Florianópolis/SC para dirimir quaisquer dúvidas ou litígios oriundos deste Contrato, com renúncia expressa a qualquer outro, por mais privilegiado que seja.
                    </p>
                </div>

                </>}

                {/* Signatures */}
                <div className="mt-14 pt-8 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-2 print:grid-cols-2 gap-8 text-center break-inside-avoid">
                    <div>
                        <div className="border-t border-slate-900 w-3/4 mx-auto mb-2"></div>
                        <p className="font-bold text-sm">C4 Marketing</p>
                        <p className="text-xs text-slate-500">CNPJ: {reviewed ? contractor.cnpj : LEGACY_CONTRACT_SIGNATURE_CNPJ}</p>
                    </div>
                    <div>
                        <div className="border-t border-slate-900 w-3/4 mx-auto mb-2"></div>
                        <p className="font-bold text-sm">{proposal.company_name}</p>
                        <p className="text-xs text-slate-500">{proposal.responsible_name}</p>
                        {proposal.accepted_at && (
                            <p className="text-xs text-slate-400 mt-1">
                                Aceite Digital em {formatOfficialAcceptanceTimestamp(proposal.accepted_at)}
                            </p>
                        )}
                    </div>
                </div>

                <div className="text-center mt-12 text-[10px] text-slate-400 print:hidden">
                    {!proposal.accepted_at && <p>Minuta para conferência. O aceite ainda não foi registrado.</p>}
                </div>

            </div>
        </div>
    );
};

export default ContractView;
