import React from 'react';
import { Shield, Globe, Server, User, Key } from 'lucide-react';
import type { EditorProps } from './ExternalForm';
import Questionnaire from './Questionnaire';
import type { Answers } from '../../modules/externalForms/public';

export const SECTIONS = [
    {
        id: 'client_info',
        title: '1. Informações do Cliente',
        icon: User,
        questions: [
            { id: 'company_name', label: 'Nome da empresa / marca:', type: 'text' },
            { id: 'contact_person', label: 'Responsável pelo contato (nome e telefone):', type: 'text' },
            { id: 'contact_email', label: 'E-mail principal do cliente:', type: 'email' }
        ]
    },
    {
        id: 'site_info',
        title: '2. Informações do Site',
        icon: Globe,
        questions: [
            { id: 'site_url', label: 'URL do site:', type: 'text' },
            { id: 'creation_date', label: 'Data de criação do site (aproximada):', type: 'text' },
            {
                id: 'platform',
                label: 'Plataforma / linguagem usada no site:',
                type: 'radio',
                options: ['WordPress', 'HTML/CSS/JS puro', 'Landing page Builders', 'Webflow', 'Shopify', 'Wix', 'Outro']
            },
            { id: 'platform_other', label: 'Qual outra plataforma?', type: 'text', condition: { questionId: 'platform', value: 'Outro' } }
        ]
    },
    {
        id: 'admin_access',
        title: '3. Acesso ao Painel do Site',
        icon: Key,
        questions: [
            { id: 'cms_system', label: 'Sistema de gerenciamento do site (CMS):', type: 'text' },
            { id: 'admin_url', label: 'URL de acesso ao painel admin:', type: 'text' },
            { id: 'admin_user', label: 'Usuário Admin:', type: 'text' },
            { id: 'admin_email', label: 'E-mail Admin:', type: 'text' },
            { id: 'admin_password', label: 'Senha do administrador (caso autorizado):', type: 'password', placeholder: 'Deixe em branco se preferir enviar por outro meio' },
            {
                id: '2fa_enabled',
                label: 'Autenticação de 2 fatores (2FA) ativada?',
                type: 'radio',
                options: ['Sim', 'Não']
            },
            { id: '2fa_instructions', label: 'Se sim, como desativar/gerar código:', type: 'text', condition: { questionId: '2fa_enabled', value: 'Sim' } }
        ]
    },
    {
        id: 'hosting',
        title: '4. Hospedagem',
        icon: Server,
        questions: [
            {
                id: 'hosting_provider',
                label: 'Provedor de hospedagem atual:',
                type: 'radio',
                options: ['HostGator', 'Locaweb', 'UOL Host', 'KingHost', 'GoDaddy', 'AWS', 'Google Cloud', 'DigitalOcean', 'Hostinger', 'RedeHost', 'Outra']
            },
            { id: 'hosting_other', label: 'Qual outra hospedagem?', type: 'text', condition: { questionId: 'hosting_provider', value: 'Outra' } },
            { id: 'hosting_url', label: 'URL / painel da hospedagem:', type: 'text' },
            { id: 'hosting_user', label: 'Usuário Hospedagem:', type: 'text' },
            { id: 'hosting_email', label: 'E-mail Hospedagem:', type: 'text' },
            { id: 'hosting_password', label: 'Senha Hospedagem:', type: 'password' },
            {
                id: 'ftp_available',
                label: 'FTP / SFTP (acesso ao servidor):',
                type: 'radio',
                options: ['Disponível', 'Não disponível']
            },
            { id: 'ftp_host', label: 'Host FTP:', type: 'text', condition: { questionId: 'ftp_available', value: 'Disponível' } },
            { id: 'ftp_port', label: 'Porta FTP:', type: 'text', condition: { questionId: 'ftp_available', value: 'Disponível' } },
            { id: 'ftp_user', label: 'Usuário FTP:', type: 'text', condition: { questionId: 'ftp_available', value: 'Disponível' } },
            { id: 'ftp_pass', label: 'Senha FTP:', type: 'password', condition: { questionId: 'ftp_available', value: 'Disponível' } },
            {
                id: 'email_panel',
                label: 'Painel de e-mail vinculado ao domínio?',
                type: 'radio',
                options: ['Sim', 'Não']
            },
            { id: 'email_link', label: 'Link de acesso e-mail:', type: 'text', condition: { questionId: 'email_panel', value: 'Sim' } },
            { id: 'email_user', label: 'Usuário e-mail:', type: 'text', condition: { questionId: 'email_panel', value: 'Sim' } },
            { id: 'email_pass', label: 'Senha e-mail:', type: 'password', condition: { questionId: 'email_panel', value: 'Sim' } },
        ]
    },
    {
        id: 'domain',
        title: '5. Domínio',
        icon: Globe,
        questions: [
            {
                id: 'registrar',
                label: 'Registro do domínio feito em:',
                type: 'radio',
                options: ['Registro.br', 'GoDaddy', 'Locaweb', 'UOL Host', 'Outro']
            },
            { id: 'registrar_other', label: 'Qual outro registrador?', type: 'text', condition: { questionId: 'registrar', value: 'Outro' } },
            { id: 'registrar_user', label: 'Login do registrador (E-mail/ID):', type: 'text' },
            { id: 'registrar_pass', label: 'Senha do registrador:', type: 'password' },
            { id: 'dns_config', label: 'DNS configurado (servidor de nomes):', type: 'text' }
        ]
    },
    {
        id: 'observations',
        title: '6. Observações Importantes',
        icon: Shield,
        questions: [
            { id: 'integrations', label: 'Existem integrações/dependências especiais?', type: 'textarea', placeholder: 'API, Gateways, CRM, Pixel...' },
            { id: 'security_rules', label: 'Alguma regra especial de segurança?', type: 'textarea' },
            {
                id: 'change_password',
                label: 'Senha principal deve ser alterada após uso?',
                type: 'radio',
                options: ['Sim', 'Não']
            },
            {
                id: 'password_delivery',
                label: 'Método de envio das senhas:',
                type: 'radio',
                options: ['Formulário (este)', 'Gerenciador de senhas (LastPass/Bitwarden)', 'E-mail seguro', 'Outro']
            }
        ]
    }
];

export function visibleGuideAnswers(answers: Answers) {
    const visible = { ...answers };
    for (const section of SECTIONS) {
        for (const { id, condition } of section.questions) {
            if (condition && answers[condition.questionId] !== condition.value) delete visible[id];
        }
    }
    return visible;
}

export default function AccessGuideSurvey(props: EditorProps) {
    return <Questionnaire intro="Prefira convidar a equipe C4 com acesso individual ou use um gerenciador de senhas. Os campos de senha são opcionais." {...props} sections={SECTIONS} submitLabel="Enviar guia" />;
}
