import { offerSummary, type CommercialConditions } from './commercialConditions.ts';
import { displayDate } from './paymentDates.ts';
import { proposalSchedule } from './proposalPricing.ts';
import {
    C4_CONTRACT_COMPANY_CITY, C4_CONTRACT_COMPANY_CNPJ, C4_CONTRACT_COMPANY_NAME,
    isRecurringContractService, WEBSITE_DEFAULT_DELIVERY_TIMELINE, WEBSITE_MAX_LAYOUT_REVISIONS,
} from './contractTerms.ts';
import { AI_AGENTS_CONFIG, SERVICES_CONFIG, TRAFFIC_IMPLEMENTATION_TERM, TRAFFIC_MANAGEMENT_CONFIG } from './constants.ts';
import { getProposalServiceLabel, isOneTimeProposalService, normalizeOneTimePaymentTerms } from './proposalPaymentTerms.ts';
import { getRecurringAmount, getSetupAmount, type ProposalService } from './proposalPricing.ts';

export interface CommercialProposal {
    services?: (ProposalService | string)[];
    monthly_fee: number;
    setup_fee: number;
    contract_duration: number;
    payment_dates?: string[];
    commercial_conditions?: CommercialConditions | null;
    media_limit?: number;
}

export interface ContractTemplate {
    id: string;
    service_id: string;
    title: string;
    content: string;
    version?: number;
}

const deliveryDefaults: Record<string, string> = {
    website: WEBSITE_DEFAULT_DELIVERY_TIMELINE + ' após a C4 receber todos os itens solicitados para o site',
    landing_page: '7 dias úteis após a C4 receber todos os itens solicitados para a página',
    ecommerce: '60 dias úteis após a aprovação do layout inicial e o recebimento de todos os itens solicitados pela C4 para a loja',
};

export function deliveryTerms(service: ProposalService): string {
    const custom = service.deliveryTimeline?.trim();
    const fallback = deliveryDefaults[service.id];
    if (custom || fallback) {
        const timeline = (custom || fallback).replace(/[.]+$/, '');
        const trigger = custom && fallback && !/após|a partir|contad[oa]s?|desde|depois|até|\d+\/\d+/i.test(custom)
            ? fallback.slice(fallback.indexOf(' após')) : '';
        return `Prazo estimado de entrega — ${timeline}${trigger}.`;
    }
    if (service.id === 'ai_agents') {
        return AI_AGENTS_CONFIG.phases.map(phase => `${phase.title} em até ${phase.duration}`).join('. ') + '.';
    }
    return '';
}

// Replace only the delivery line from the supplied templates. Other deadlines
// (e.g. for access or revisions) remain part of the scope.
export function serviceScope(service: ProposalService, templates: ContractTemplate[], conditions?: CommercialConditions | null) {
    const template = templates.filter(item => item.service_id === service.id)
        .sort((a, b) => (b.version ?? 0) - (a.version ?? 0) || String(a.id).localeCompare(String(b.id)))[0];
    const defaults = SERVICES_CONFIG.find(item => item.id === service.id);
    let body = template?.content?.trim() || defaults?.description || '';
    if (deliveryDefaults[service.id] || service.deliveryTimeline?.trim()) {
        body = body.replace(/^\s*(?:\d+\.\d+\.\s*)?O prazo (?:de entrega estimado|estimado para desenvolvimento e entrega do website) (?:é|será) [^\n]*$/gim, '');
    }
    if (service.id === 'hosting' && !body && !service.details?.trim()) body = 'Hospedagem do site com cobrança mensal.';
    const lines = body.split(/\r?\n/)
        .map(line => line.trim().replace(/^\d+\.\d+\.\s+/, ''))
        .filter(line => line && !line.startsWith('###'));
    if (service.id === 'traffic_management') {
        if (!/Google Ads/i.test(body) || !/Meta Ads/i.test(body)) {
            lines.unshift('Gestão de campanhas no Google Ads e no Meta Ads (Facebook e Instagram).');
        }
        if (!template?.content?.trim()) lines.push(...TRAFFIC_MANAGEMENT_CONFIG.coreWork);
        else {
            const previous = lines.findIndex(line => /^Implementação em até 5 dias úteis (?:pós-briefing|após o briefing)\.?$/i.test(line));
            if (previous !== -1) lines[previous] = TRAFFIC_IMPLEMENTATION_TERM;
            else if (!/implementação em até|pós-briefing|após o briefing/i.test(body)) lines.push(TRAFFIC_IMPLEMENTATION_TERM);
        }
    }
    if (service.id === 'website' && conditions) {
        for (let i = lines.length - 1; i >= 0; i--) {
            if (/^Após a quitação integral dos valores pactuados, a CONTRATADA cede ao CLIENTE todos os direitos patrimoniais sobre o layout e código-fonte/i.test(lines[i])) {
                lines[i] = 'O layout e o código-fonte criados especificamente para o site integram a cessão prevista na cláusula 6.';
            }
            if (/^O projeto inclui até \d+(?: \([^)]+\))? rodadas de ajustes e revisões no layout\.?$/i.test(lines[i])) lines.splice(i, 1);
        }
    } else if (service.id === 'website' && !/rodadas de ajustes/i.test(body)) {
        lines.push(`O projeto inclui até ${WEBSITE_MAX_LAYOUT_REVISIONS} rodadas de ajustes e revisões no layout.`);
    }
    const deadline = deliveryTerms(service);
    if (deadline && (service.id !== 'ai_agents' || !/FASE 1/i.test(body))) lines.push(deadline);
    if (service.details?.trim()) lines.push(service.details.trim());
    return { title: getProposalServiceLabel(service.id), lines };
}

export function servicePaymentTerms(service: ProposalService) {
    if (!getSetupAmount(service) || service.complimentary) return '';
    if (isOneTimeProposalService(service.id)) return normalizeOneTimePaymentTerms(service.paymentTerms);
    if (service.id === 'ai_agents') return service.paymentTerms?.trim() || 'A implantação é paga uma única vez, no ato do aceite.';
    return service.paymentTerms?.trim() || '';
}

export function commercialServices(proposal: CommercialProposal): ProposalService[] {
    return (proposal.services ?? []).map(item => typeof item === 'string' ? { id: item, price: 0 } : item);
}

export const company = {
    name: C4_CONTRACT_COMPANY_NAME, cnpj: C4_CONTRACT_COMPANY_CNPJ, city: C4_CONTRACT_COMPANY_CITY,
};

export const TERMINATION_CLAUSE = 'Se a CONTRATANTE encerrar o contrato antecipadamente, sem justa causa, durante a vigência inicial, a multa será o maior valor entre 20% do saldo restante dos serviços recorrentes e três mensalidades regulares desses serviços, sem desconto. A multa não poderá ultrapassar o saldo restante. Esse saldo corresponde à soma das mensalidades que faltam até o fim do prazo inicial, respeitados os descontos acordados para cada parcela. Serviços pontuais, implantação, cortesias e verba de mídia não entram no cálculo. A multa não se aplica à rescisão por justa causa e não se acumula com outra indenização pelo mesmo encerramento antecipado. As parcelas já vencidas são apuradas em separado.';

export function commercialTerms(proposal: CommercialProposal) {
    const services = commercialServices(proposal);
    const has = (id: string) => services.some(item => item.id === id);
    const detailed = !!proposal.services?.length && proposal.services.every(item => typeof item !== 'string');
    const recurring = services.some(item => isRecurringContractService(item.id)) || (!detailed && proposal.monthly_fee > 0);
    const paidMonthly = detailed ? services.some(item => getRecurringAmount(item) > 0) : proposal.monthly_fee > 0;
    const paidOnce = detailed ? services.some(item => getSetupAmount(item) > 0) : proposal.setup_fee > 0;
    const conditions = proposal.commercial_conditions;
    const summary = offerSummary(conditions, has('traffic_management'), proposal.media_limit);
    const mediaApproval = !!conditions?.media && has('traffic_management');
    const months = proposal.contract_duration;
    const deadlines = services.flatMap(item => {
        const text = deliveryTerms(item);
        return text ? [getProposalServiceLabel(item.id) + ' — ' + text] : [];
    });
    const payments: string[] = [];
    const duration: string[] = [];
    const deliveryStart = 'Os prazos de implantação, execução e entrega de cada etapa dos serviços só começam a contar quando a C4 Marketing receber da CONTRATANTE todos os itens solicitados para aquela etapa, como briefing, informações, materiais, acessos e aprovações. Em caso de entrega parcial, a contagem começa com o recebimento do último item pendente.';
    const campaignResults = has('traffic_management')
        ? 'A C4 se compromete a planejar, executar, monitorar e otimizar as campanhas de tráfego pago conforme o escopo contratado. Não garante quantidade de cliques, contatos, vendas, faturamento ou retorno sobre o investimento. Metas e projeções são estimativas. O desempenho depende, entre outros fatores, da verba de mídia, da concorrência nos leilões, das regras das plataformas, da sazonalidade, da oferta e dos preços, da qualidade dos anúncios e da página de destino e da agilidade no atendimento aos contatos. A C4 continua responsável pelo cumprimento de suas obrigações contratuais.'
        : undefined;
    const agency = [
        'Executar os serviços contratados com zelo e qualidade técnica, cumprindo os prazos estabelecidos.',
        'Manter sigilo sobre as informações fornecidas pela CONTRATANTE.',
        'Utilizar ferramentas e softwares licenciados e adequados para a execução dos trabalhos.',
    ];
    agency.push(
        'A C4 enviará por escrito a lista de itens necessários a cada etapa, registrará a data de recebimento e informará faltas objetivas em até 2 dias úteis do recebimento. Se surgir impedimento posterior, comunicará a causa e o impacto. Só os prazos afetados ficam suspensos e a C4 informará o cronograma atualizado ao receber o que faltava.',
        'Enviar a versão de cada entrega e os critérios de conferência ao contato autorizado. Registrar a data, o canal e a aprovação escrita antes de publicar. Corrigir sem custo falhas em relação ao escopo, sem consumir rodadas de revisão. Mudanças de escopo dependem de orçamento e aprovação prévia.',
    );
    if (recurring) agency.push('Fornecer relatórios mensais de desempenho dos serviços recorrentes.');
    const client = [
        'Fornecer as informações, os acessos e os materiais necessários em até 5 dias úteis após a solicitação.',
        'Responsabilizar-se pela veracidade e legalidade do conteúdo fornecido para publicação.',
    ];
    if (conditions) client.push('Consolidar as solicitações de revisão em uma resposta por rodada e aprovar ou apontar divergências em até ' + conditions.reviewDays + ' dias úteis por entrega. O silêncio não significa aprovação. A falta de resposta adia as etapas dependentes.');
    client.push('Documentar a titularidade ou licença dos materiais fornecidos e comprovar ofertas, preços, alegações e permissões de imagem. A C4 poderá recusar ou pausar conteúdo irregular ou sem comprovação, comunicando os motivos. Cada parte responde pelos atos e materiais sob sua responsabilidade.');
    if (paidMonthly || paidOnce) client.push('Efetuar os pagamentos nas datas acordadas.');
    if (has('traffic_management')) {
        agency.push('Monitorar gastos por conta, registrar as configurações e alertar a contratante ao identificar risco de excesso, pausando as campanhas afetadas. Informar bloqueios, alterações de política e indisponibilidades externas e atuar para mitigar seus efeitos. A C4 responde por falhas próprias e não repassará excessos causados por seus erros. Ao suspender ou encerrar o serviço, pausará as campanhas sob sua gestão, salvo instrução escrita em contrário, e registrará gastos em processamento.');
        client.push('Pagar diretamente às plataformas Google Ads e Meta Ads (Facebook e Instagram) o investimento em mídia, separado dos honorários da C4 Marketing.');
    }
    const ownership = [
        'Até o pagamento da respectiva entrega, a C4 licencia seu uso na finalidade contratada. Com a quitação da entrega, ou na entrega da cortesia, cede à contratante os direitos patrimoniais de que dispõe sobre as peças finais originais criadas especificamente para ela. A remuneração da cessão integra o preço contratado, sem acréscimo.',
        'A cessão abrange reprodução, edição, adaptação, distribuição e comunicação ao público em impressos, sites, aplicativos, redes sociais e publicidade digital, no mundo inteiro e pelo prazo de proteção legal. Preservam-se direitos morais e licenças de terceiros, cujas restrições serão informadas antes do uso.',
        'Métodos, modelos, ferramentas e componentes preexistentes da C4 permanecem seus. A contratante poderá usar os componentes incorporados enquanto usar a entrega. Cada parte assegura as autorizações dos respectivos autores e fornecedores.',
        'Contas, domínios, bases, pixels e histórico do cliente continuam sob seu controle. A C4 usará acessos delegados e não excluirá ativos do cliente ao sair. Em até ' + (conditions?.handoverDays ?? 5) + ' dias úteis do término, a C4 entregará inventário, acessos, arquivos contratados, relatórios e instruções disponíveis, documentará a transição e removerá suas permissões. Acessos indevidos serão revogados de imediato.',
    ];
    if (has('landing_page')) {
        ownership.push('A página de campanha integra os materiais desta cláusula, inclusive quando oferecida em cortesia. As partes registrarão a entrega dos arquivos e acessos, inclusive os já entregues em caso de rescisão. Licenças de terceiros respeitam as condições de seus titulares. Hospedagem, domínio, manutenção contínua e integrações adicionais dependem de contratação específica, salvo inclusão expressa no escopo.');
    }
    if (has('website')) {
        ownership.push('A CONTRATADA fornecerá os acessos administrativos, os arquivos, o banco de dados e os backups necessários à gestão ou migração do site no prazo de transição, inclusive em caso de rescisão.');
    }
    ownership.push('A C4 somente poderá mencionar a CONTRATANTE ou divulgar trabalhos para portfólio ou autopromoção mediante autorização prévia e expressa. Cada material que contenha a marca, nome ou elementos da CONTRATANTE depende de sua aprovação prévia. A CONTRATANTE poderá solicitar a remoção imediata de conteúdo divulgado.');

    if (paidMonthly) {
        if (proposal.payment_dates?.length) {
            const {periods} = proposalSchedule(services,months);
            payments.push('Vencimentos acordados com o financeiro da C4 Marketing para o período inicial.');
            proposal.payment_dates.forEach((date,index)=>{
                const amount = detailed ? periods.find(p=>p.end>=index+1)?.monthly : proposal.monthly_fee;
                payments.push((index+1)+'ª parcela em '+displayDate(date)+' — '+amount?.toLocaleString('pt-BR',{style:'currency',currency:'BRL'})+'.');
            });
            payments.push('Os vencimentos das renovações e eventuais alterações serão confirmados por escrito entre as partes.');
        } else payments.push('As datas de vencimento da primeira mensalidade e das seguintes serão acordadas entre a CONTRATANTE e o financeiro da C4 Marketing. As partes registrarão por escrito o calendário de vencimentos, com referência à proposta e confirmação de ambas. A contagem de atraso observa cada vencimento assim confirmado.');
    }
    if (paidMonthly || paidOnce) {
        payments.push('O pagamento poderá ser feito por boleto bancário ou por PIX, usando a chave pix2@c4marketing.com.br.');
        payments.push('O atraso no pagamento acarretará multa de 2% e juros de mora de 1% ao mês. Os juros são proporcionais aos dias de atraso. Após mais de 10 dias de atraso, a C4 poderá suspender os serviços até a regularização mediante prévio aviso escrito sobre a data, o impacto e eventuais gastos externos em curso.');
    }
    if (paidMonthly || paidOnce) payments.push('Se o vencimento cair em dia não útil, o pagamento poderá ser feito no próximo dia útil sem encargos. Datas anteriores à última assinatura serão reagendadas por escrito, sem mora retroativa. Alterações de dados bancários exigem confirmação por outro canal já conhecido.');
    payments.push('A CONTRATANTE só arcará com despesas adicionais que autorizar expressamente por escrito antes de a C4 assumir a despesa ou executar o serviço extra. A C4 apresentará orçamento com finalidade, valor, condições de pagamento, prazos e eventual recorrência. O silêncio não vale como autorização. Qualquer aumento do valor aprovado exige nova autorização.' +
        (has('traffic_management') ? ' Essa regra também se aplica ao aumento da verba de mídia aprovada, tributos adicionais, câmbio e ferramentas. A aprovação identificará contas, teto em reais, plataforma e período. Os tetos cobrem a compra de mídia. Tarifas, tributos, câmbio e ferramentas fora do teto só cabem ao cliente se previamente aprovados. A C4 não antecipará recursos.' : ''));
    if (recurring) {
        duration.push(`O prazo de vigência é de ${months} ${months === 1 ? 'mês' : 'meses'}, a partir da última assinatura eletrônica das partes.`);
        duration.push('Os serviços recorrentes serão renovados automaticamente por períodos iguais, salvo se uma das partes comunicar à outra que não deseja renovar com pelo menos 30 dias de antecedência.');
        if (paidMonthly) duration.push(
            TERMINATION_CLAUSE,
            'A multa pode alcançar todo o saldo vincendo e substitui, pelo mesmo fato, a indenização prevista no art. 603 do Código Civil, observadas as normas obrigatórias e eventual redução legal. A C4 fornecerá memória de cálculo. No mês parcial, apuram-se os dias de serviço e o saldo futuro proporcionalmente aos dias do período, sem duplicidade.',
            'Cada parcela remunera o mês de serviço correspondente, contado da última assinatura, inclusive planejamento e preparação realizados no período. A falta de insumos não gera cobrança automática de serviço não prestado. As partes registrarão o trabalho realizado, os créditos e o ajuste de calendário. Reajuste de preço exige acordo escrito, respeitado o intervalo legal mínimo de um ano.',
        );
        for (const service of services) {
            const intro = service.introductoryRate;
            if (!intro) continue;
            const label = getProposalServiceLabel(service.id);
            const installments = intro.months === 1 ? 'na primeira mensalidade' : 'nas primeiras ' + intro.months + ' mensalidades';
            const regular = getRecurringAmount(service).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
            duration.push(label + ' — ' + (intro.renewal === 'repeat'
                ? 'O desconto acordado se repete ' + installments + ' de cada renovação. A mensalidade regular é de ' + regular + '.'
                : intro.renewal === 'regular'
                    ? 'O desconto vale apenas ' + installments + ' do período inicial. Na renovação, a mensalidade será de ' + regular + '.'
                    : 'As partes definirão por escrito a aplicação do desconto nas renovações antes da assinatura.'));
        }
        duration.push('Após o período inicial de vigência, qualquer das partes poderá encerrar o contrato sem multa, mediante aviso prévio de 30 dias.');
        duration.push('Os avisos de rescisão e de não renovação serão enviados por escrito aos contatos das partes, com registro de recebimento. Durante o aviso, permanecem devidas as parcelas pelos serviços prestados.');
    } else {
        duration.push('Os serviços pontuais seguem os prazos acordados para cada entrega e não se renovam automaticamente.');
    }

    duration.push(
        'Havendo descumprimento, a parte prejudicada notificará a outra para sanar a falha em até ' + (conditions?.correctionDays ?? 5) + ' dias úteis do recebimento. Persistindo a falha, poderá resolver o contrato por justa causa. Violação insanável permite resolução imediata motivada. Medidas urgentes de segurança independem desse prazo.',
        'Se aplicável o direito de arrependimento do consumidor na contratação a distância, o cliente poderá exercê-lo em 7 dias, contados da assinatura ou do recebimento conforme a lei, pelo mesmo canal ou pelo e-mail formal da C4. A C4 confirmará o recebimento de imediato e providenciará a devolução imediata dos valores pagos, atualizados, sem multa.',
    );
    const privacy = [
        'As partes manterão sigilo sobre dados, documentos e informações comerciais ou técnicas recebidos durante a contratação.',
        'As partes observarão a Lei Geral de Proteção de Dados (Lei nº 13.709/2018). Os dados dos representantes serão usados para identificação, assinatura, execução do contrato e exercício de direitos, com acesso restrito e guarda pelo tempo necessário a essas finalidades e às obrigações legais.',
    ];
    if (has('landing_page') || has('traffic_management')) {
        privacy.push('A CONTRATANTE define os fins de uso dos dados de potenciais clientes e informa os titulares. Ao tratar esses dados por conta da CONTRATANTE, a C4 seguirá suas instruções documentadas, limitará o compartilhamento aos sistemas autorizados, protegerá os acessos e comunicará incidentes sem demora.');
    }
    privacy.push(
        'O dever de sigilo permanece após o término enquanto a informação for confidencial, ressalvados dados públicos e divulgação legal obrigatória. As partes limitarão o acesso às pessoas necessárias e protegerão as credenciais.',
        'Cada parte é controladora dos tratamentos que decidir para fins próprios. Nas operações por instrução da contratante, a C4 atua como operadora. Antes de ativar formulários, pixels, listas ou CRM, documentar finalidade, base legal, categorias de dados, sistemas, retenção, responsáveis e mecanismos legais de transferência internacional. Sem essas definições a operação fica suspensa.',
        'Usar somente fornecedores autorizados sujeitos a deveres compatíveis, sem reutilização para outros clientes. Encaminhar pedidos dos titulares à controladora, cooperar no atendimento e devolver ou apagar os dados ao final, ressalvada guarda legal ou para exercício regular de direitos.',
        'Comunicar incidentes à outra parte sem demora e em até 24 horas da ciência, com fatos disponíveis, dados afetados e providências. Preservar registros, complementar informações e cooperar com a controladora nas comunicações legais.',
    );
    const forum = ['As partes elegem o foro da comarca de Florianópolis/SC, sede da CONTRATADA, para controvérsias deste contrato, ressalvadas as competências legais obrigatórias. Em relação de consumo, a eleição só se aplica se favorável ao consumidor.'];
    const signing = [
        'Os representantes assinam individualmente. Se houver exigência de assinatura conjunta, interromper este fluxo e formalizar por instrumento adequado. Notificações serão enviadas aos e-mails formais indicados, com prova de recebimento. Mudanças de contato exigem confirmação.',
        'Em caso de divergência, prevalecem os aditivos posteriores assinados, seguidos das condições específicas e do calendário desta versão, depois do escopo e das condições gerais, preservados os direitos legais e as ofertas vinculantes.',
        'Os representantes declaram ter poderes para obrigar as empresas identificadas. As partes aceitam a assinatura eletrônica avançada pelo GOV.BR e, quando disponível, a assinatura qualificada com certificado ICP-Brasil. O representante da contratante assinará primeiro. Após a conferência, o da C4 assinará o mesmo PDF, preservando a assinatura anterior. Cada representante usará sua própria credencial. A C4 confere os poderes de representação, verifica o acesso ao e-mail indicado e arquiva o PDF assinado e o relatório de conformidade.',
        'A solicitação de assinatura não conclui o contrato. A assinatura de ambas as partes formaliza o aceite desta versão e das condições da proposta nela reproduzidas. Cada parte receberá acesso à cópia assinada. Alterações contratuais exigem concordância documentada de ambas as partes.',
    ];
    return { agency, client, payments, duration, ownership, deadlines, deliveryStart, campaignResults, recurring, privacy, forum, signing, summary, mediaApproval };
}

export function buildContract(proposal: CommercialProposal, templates: ContractTemplate[]) {
    const services = commercialServices(proposal);
    return {
        company,
        terms: commercialTerms(proposal),
        scope: services.map(service => serviceScope(service, templates, proposal.commercial_conditions)),
        // Financial reviews can change the fee columns in snapshot.proposal.
        // Store the agreed installments and payment text separately from those fields.
        prices: {
            duration: proposal.contract_duration,
            services: services.map(service => ({ ...service, paymentTerms: servicePaymentTerms(service) || undefined })),
            detailed: !!proposal.services?.length && proposal.services.every(item => typeof item !== 'string'),
            monthly: proposal.monthly_fee,
            setup: proposal.setup_fee,
        },
    };
}

export type ReviewedContract = ReturnType<typeof buildContract>;
