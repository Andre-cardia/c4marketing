import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import nodemailer from 'npm:nodemailer@10.6.7';
import { senderName } from './mail.ts';
import { serveAgenda } from './handler.ts';

const env = (key: string) => Deno.env.get(key) || '';
const url = env('SUPABASE_URL');
const db = createClient(url, env('SUPABASE_SERVICE_ROLE_KEY'), {
    auth: { persistSession: false, autoRefreshToken: false },
});
const endpoint = url + '/functions/v1/agenda';
const google = {
    clientId: env('C4_GOOGLE_CLIENT_ID'),
    secret: env('C4_GOOGLE_CLIENT_SECRET'),
    encryptionKey: env('C4_AGENDA_ENCRYPTION_KEY'),
    redirect: endpoint,
};
// Selecione todas as credenciais da mesma caixa, inclusive para os códigos.
const smtpPrefix = env('C4_AGENDA_SMTP_PROFILE') === 'contratos' ? 'C4_SMTP_' : 'C4_AGENDA_SMTP_';
const host = env(smtpPrefix + 'HOST');
const port = Number(env(smtpPrefix + 'PORT') || 465);
const pass = env(smtpPrefix + 'PASSWORD');
const user = env(smtpPrefix + 'USER');
const site = env('C4_AGENDA_ORIGIN') || 'https://sistema.c4marketing.com.br';
const transport = nodemailer.createTransport({
    name: new URL(site).hostname,
    host,
    port,
    secure: port === 465,
    requireTLS: true,
    auth: { user, pass },
    connectionTimeout: 8000,
    socketTimeout: 12000,
});
const mail = async (to: string, subject: string, text: string, html: string) => {
    if (!user || !host || !pass) throw new Error('SMTP da agenda ausente');
    await transport.sendMail({
        from: { name: senderName, address: user },
        to,
        subject,
        text,
        html,
        headers: { 'Auto-Submitted': 'auto-generated' },
    });
};

Deno.serve((req) =>
    serveAgenda(req, {
        db,
        google,
        mail,
        site,
    }),
);
