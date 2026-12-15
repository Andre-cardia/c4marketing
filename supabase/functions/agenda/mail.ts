export const senderName = 'Agenda C4 Marketing';
const zone = 'America/Sao_Paulo';
const date = new Intl.DateTimeFormat('pt-BR', {
    timeZone: zone,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
});
const time = new Intl.DateTimeFormat('pt-BR', {
    timeZone: zone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
});
const escapeHtml = (value: string) =>
    value
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
        .replaceAll("'", '&#39;');

type Action = { label: string; href: string };
type Message = [subject: string, text: string, html: string];

function render(subject: string, title: string, lines: string[], links: Action[] = []): Message {
    const footer = 'Agenda C4 Marketing · Horário de Brasília';
    const text = [title, ...lines, ...links.map((link) => link.label + '\n' + link.href), footer].join('\n\n');
    const html = `<!doctype html><html lang="pt-BR"><head><meta charset="UTF-8"></head>
<body style="margin:0;background:#f5f5f5;color:#222;font:16px/1.5 Arial,sans-serif">
<div style="margin:24px auto;padding:24px;max-width:540px;background:white;border-top:4px solid #ef654b">
<p style="margin:0;font-size:14px;font-weight:bold">C4 Marketing</p>
<h1 style="font-size:23px;line-height:1.25">${escapeHtml(title)}</h1>
${lines.map((line) => '<p>' + escapeHtml(line).replaceAll('\n', '<br>') + '</p>').join('')}
${links.map((link) => `<p><a style="background:#252525;color:#ffffff;text-decoration:none;display:inline-block;padding:12px 18px;border-radius:8px" href="${escapeHtml(link.href)}">${escapeHtml(link.label)}</a></p>`).join('')}
<p style="margin-top:24px;border-top:1px solid #ddd;padding-top:14px;color:#555;font-size:13px">${footer}</p>
</div></body></html>`;
    return [subject, text, html];
}

export function codeMail(code: string): Message {
    return render('Código de confirmação da Agenda C4', 'Confirme seu e-mail', [
        'Para concluir o agendamento na Agenda C4, informe este código na página de reserva.',
        'Código de uso único ' + code,
        'O código vale por 10 minutos. Se você não solicitou o agendamento, ignore esta mensagem.',
    ]);
}

type Booking = {
    guest_name: string;
    guest_email: string;
    subject: string;
    start_at: string;
    end_at: string;
    cancelled: boolean;
    meet_url: string | null;
    sync_pending: boolean;
    notice_pending: boolean;
    version: number;
    manage_token: string;
};
export function meetingMail(
    b: Booking,
    host: { label: string; slug: string },
    site: string,
    recipient: 'guest' | 'host',
): Message {
    const guest = recipient === 'guest';
    const start = new Date(b.start_at);
    const end = new Date(b.end_at);
    const title = b.cancelled
        ? 'Reunião cancelada'
        : !b.notice_pending
          ? 'Lembrete de reunião'
          : b.version === 1
            ? 'Reunião confirmada'
            : 'Reunião reagendada';
    const day = date.format(start);
    const from = time.format(start);
    const subject = title + ' | ' + day + ' às ' + from + ' | Agenda C4';
    const lines = [
        'Olá, ' + (guest ? b.guest_name : host.label) + '!',
        'Assunto da reunião: ' +
            b.subject +
            '\n' +
            (guest ? 'Responsável: ' + host.label : 'Convidado: ' + b.guest_name + ' (' + b.guest_email + ')'),
        (b.cancelled ? 'Horário cancelado' : 'Data e horário') +
            ': ' +
            day +
            ', das ' +
            from +
            ' às ' +
            time.format(end) +
            ' (Brasília).',
    ];
    const actions: Action[] = [];
    if (!b.cancelled) {
        if (b.meet_url && /^https:\/\/meet\.google\.com\//.test(b.meet_url))
            actions.push({ label: 'Entrar no Google Meet', href: b.meet_url });
        if (b.sync_pending) lines.push('O convite do Google está pendente.');
        if (guest) {
            const url = new URL('/agendar/' + encodeURIComponent(host.slug), site);
            if (!['https:', 'http:'].includes(url.protocol)) throw new Error('Origem da agenda inválida');
            url.hash = 'reserva=' + encodeURIComponent(b.manage_token);
            lines.push(
                'Use seu link pessoal para consultar, reagendar ou cancelar esta reunião. Não compartilhe o link.',
            );
            actions.push({ label: 'Gerenciar minha reserva', href: url.toString() });
        }
    }
    return render(subject, title, lines, actions);
}
