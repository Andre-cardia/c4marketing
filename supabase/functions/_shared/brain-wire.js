// Compartilhado pelos canários em Node 20 e pelos clientes web e Deno.
// Só assinaturas conhecidas de falhas antigas. Uma explicação legítima sobre erros continua legível.
export function validBrainAnswer(value) {
    if (typeof value !== 'string' || !value.trim()) return false;
    return !/^(?:❌ Erro:|Estou com uma falha temporária de integração|Falha de integração com o Segundo Cérebro|Não consegui responder agora por um erro de integração|Não consegui gerar resposta neste momento|Não consegui consultar a Agenda C4 agora|Sua sessão expirou ou ficou inválida|Entendi o pedido para salvar essa informação, mas houve falha|(?:OpenAI|Provider|API) error:)/i.test(value.trim());
}

export function hasBrainError(body) {
    const failed = (item) => Boolean(item?.error || item?.provider_error || item?.provider?.error
        || item?.ok === false || item?.success === false || ['error', 'failed'].includes(item?.status));
    return failed(body) || failed(body?.meta);
}

export function brainFailureCode(body) {
    const meta = body?.meta;
    if (meta?.auth) return 'reauth';
    if (meta?.forbidden_role || meta?.forced_agent_error) return 'forbidden';
    if (meta?.task_ui) return 'task_ui';
    if (meta?.scope_blocked || meta?.write_blocked) return 'scope';
    if (meta?.write_unconfirmed) return 'write_unconfirmed';
    if (hasBrainError(body) || meta?.memory_saved === false) return 'unavailable';
    if (!validBrainAnswer(body?.answer) || (meta != null && (typeof meta !== 'object' || Array.isArray(meta)))) {
        return 'invalid';
    }
    return null;
}
