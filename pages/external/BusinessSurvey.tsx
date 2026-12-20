import React from 'react';
import type { EditorProps } from './ExternalForm';
import Questionnaire from './Questionnaire';

export const SECTIONS = [
    {
        id: 'business',
        title: 'Seção 1: O Negócio e a Oferta',
        questions: [
            { id: 'q1', label: '1. Qual é o principal produto/serviço que impulsiona o faturamento hoje?', type: 'text' },
            { id: 'q2', label: '2. Quais produtos têm a maior margem de lucro?', type: 'text' },
            { id: 'q3', label: '3. Qual o ticket médio de uma venda?', type: 'text' },
            { id: 'q4', label: '4. Modelo de Negócio', type: 'radio', options: ['B2B (Venda para empresas)', 'B2C (Venda para consumidor final)', 'Ambos'] },
            { id: 'q5', label: '5. Processo de Vendas (Como é o atendimento?)', type: 'radio', options: ['Venda Automática (E-commerce)', 'Equipe Comercial/SDR', 'WhatsApp Humanizado', 'WhatsApp Bot'] }
        ]
    },
    {
        id: 'icp',
        title: 'Seção 2: Perfil do Cliente Ideal (ICP)',
        questions: [
            { id: 'q6', label: '6. Dados Demográficos (Idade, Gênero, etc.)', type: 'textarea' },
            { id: 'q7', label: '7. Onde ele mora?', type: 'radio', options: ['Brasil Todo', 'Apenas Cidade/Estado', 'Raio específico (Negócio Local)'] },
            { id: 'q8', label: '8. Profissão/Cargo Específico?', type: 'text' },
            { id: 'q9', label: '9. Interesses e Hobbies', type: 'textarea' }
        ]
    },
    {
        id: 'psychology',
        title: 'Seção 3: Psicologia de Compra',
        questions: [
            { id: 'q10', label: '10. Origem dos melhores clientes hoje', type: 'text' },
            { id: 'q11', label: '11. Nível de Consciência do Cliente', type: 'radio', options: ['Já sabe que precisa (Busca ativa)', 'Sabe que tem problema, mas não a solução', 'Não sabe que tem problema (Impulso)', 'Já conhece a marca (Retargeting)'] },
            { id: 'q12', label: '12. Fator Decisório (O que faz fechar?)', type: 'text' },
            { id: 'q13', label: '13. Sazonalidade (Meses de pico/baixa)', type: 'text' }
        ]
    },
    {
        id: 'pain',
        title: 'Seção 4: Dores, Desejos e Objeções',
        questions: [
            { id: 'q14', label: '14. A Dor Latente (Problema que tira o sono)', type: 'textarea' },
            { id: 'q15', label: '15. O Sonho/Desejo (Resultado perfeito)', type: 'textarea' },
            { id: 'q16', label: '16. Objeções Universais (Por que NÃO compraria?)', type: 'checkbox', options: ['Está caro', 'Não confio na entrega', 'Vou ver com sócio/esposa', 'Não sei se funciona para mim'] },
            { id: 'q17', label: '17. O Grande Diferencial (Por que você?)', type: 'textarea' },
            { id: 'q18', label: '18. Inimigo Comum (Mito de mercado)', type: 'text' }
        ]
    },
    {
        id: 'filtering',
        title: 'Seção 5: Filtragem (Anti-Persona)',
        questions: [
            { id: 'q19', label: '19. Quem NÃO é seu cliente? (Perfil indesejado)', type: 'textarea' }
        ]
    },
    {
        id: 'investment',
        title: 'Seção 6: Estrutura e Investimento',
        questions: [
            { id: 'q20', label: '20. Histórico de Anúncios', type: 'radio', options: ['Nunca', 'Sim, sozinho', 'Sim, com agência (detalhar)'] },
            { id: 'q21', label: '21. Verba Inicial Mensal (Apenas Mídia)', type: 'text' },
            { id: 'q22', label: '22. Consegue gravar vídeos/fotos?', type: 'text' },
            { id: 'q23', label: '23. Ativos Disponíveis', type: 'checkbox', options: ['Site / Landing Page', 'Instagram engajado', 'Lista de E-mails/Clientes', 'Branding Book'] },
            { id: 'q24', label: '24. Oferta Irresistível (Possível criar?)', type: 'text' }
        ]
    }
];

export default function BusinessSurvey({ children, ...props }: React.PropsWithChildren<EditorProps>) {
    return <Questionnaire {...props} sections={SECTIONS} intro={children} submitLabel="Salvar e finalizar" />;
}
