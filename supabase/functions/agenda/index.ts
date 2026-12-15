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
const port = Number(env('C4_SMTP_PORT') || 465);
const user = env('C4_SMTP_USER');
const site = env('C4_AGENDA_ORIGIN') || 'https://sistema.c4marketing.com.br';
const transport = nodemailer.createTransport({
    name: new URL(site).hostname,
    host: env('C4_SMTP_HOST'),
    port,
    secure: port === 465,
    requireTLS: true,
    auth: { user, pass: env('C4_SMTP_PASSWORD') },
    connectionTimeout: 8000,
    socketTimeout: 12000,
});
const mail = async (to: string, subject: string, text: string, html: string) => {
    if (!user || !env('C4_SMTP_HOST') || !env('C4_SMTP_PASSWORD')) throw new Error('SMTP ausente');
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
