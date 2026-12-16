import React, { useRef, useState } from 'react';
import { retryInvitation, type Invitation, type Project } from '../../modules/operacao/public';

const labels = {
    pending: 'Convite pendente',
    preparing: 'Preparando o acesso',
    sending: 'Enviando convite',
    failed: 'Falha no convite',
    uncertain: 'Envio incerto. Confira a entrega com o provedor.',
    sent: 'Convite aceito pelo provedor',
};

interface Props {
    project: Project;
    onReceipt: (receipt: Invitation) => void;
    refresh: () => void;
}

export default function ProjectInvitation({ project, onReceipt, refresh }: Props) {
    const confirmation = useRef<HTMLDialogElement>(null);
    const [saving, setSaving] = useState(false);
    const [unconfirmed, setUnconfirmed] = useState(false);
    const invitation = project.invitation;
    if (!invitation) return null;

    const send = async () => {
        if (saving) return;
        setSaving(true);
        try {
            onReceipt(await retryInvitation(project));
        } catch {
            setUnconfirmed(true);
        } finally {
            confirmation.current?.close();
            setSaving(false);
        }
    };

    if (unconfirmed || invitation.id !== project.id || !Object.hasOwn(labels, invitation.state)) {
        return <div className="text-xs" role="alert">
            Convite sem confirmação. <button className="underline" onClick={refresh}>Atualizar lista</button>
        </div>;
    }
    const available = invitation.state === 'pending' || invitation.state === 'failed';
    return (
        <div className="text-xs mt-1 space-y-1">
            <p role="status">{labels[invitation.state]}{invitation.attempts > 0 && ' · tentativa ' + invitation.attempts}</p>
            {available ? (
                <>
                    <button className="underline font-semibold" disabled={saving}
                        onClick={() => confirmation.current?.showModal()}>
                        {invitation.state === 'pending' ? 'Enviar convite' : 'Retomar convite'}
                    </button>
                    <dialog ref={confirmation} aria-label="Confirmar envio do convite"
                        className="c4-panel p-6 text-sm space-y-4 max-w-md mx-auto my-auto backdrop:bg-black/50 dark:text-white text-left"
                        onCancel={event => { if (saving) event.preventDefault(); }}>
                        <p>Enviar o acesso ao signatário de <strong>{project.company_display_name}</strong>,
                            contrato {project.id}, em <strong>{project.email}</strong>?</p>
                        <p>O contrato e as entregas permanecem iguais.</p>
                        <div className="flex gap-2">
                            <button className="c4-primary" disabled={saving} onClick={send}>
                                {saving ? 'Enviando…' : 'Confirmar envio'}
                            </button>
                            <button className="c4-secondary" disabled={saving}
                                onClick={() => confirmation.current?.close()}>Cancelar</button>
                        </div>
                    </dialog>
                </>
            ) : invitation.state !== 'sent' && (
                <button className="underline" onClick={refresh}>Atualizar situação</button>
            )}
        </div>
    );
}
