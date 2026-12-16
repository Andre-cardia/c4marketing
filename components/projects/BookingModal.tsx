import React from 'react';
import { X } from 'lucide-react';
import { Context } from '../../lib/agenda';
import AgendaPanel from '../AgendaPanel';
import { ProjectDialog } from './ProjectDialog';

export default function BookingModal({
    isOpen,
    onClose,
    ...context
}: Context & { isOpen: boolean; onClose: () => void }) {
    const panel = React.useRef<HTMLElement>(null);
    if (!isOpen) return null;
    const requestClose = () => {
        if (panel.current?.querySelector('[aria-busy="true"]')) return;
        if (panel.current?.querySelector('[data-agenda-dirty="true"]') &&
            !window.confirm('Descartar as alterações da agenda? Cancele para continuar editando.')) return;
        onClose();
    };
    return <ProjectDialog label="Agenda C4" close={requestClose}
        className="w-[94vw] max-w-3xl bg-neutral-50 text-neutral-900 dark:bg-neutral-950 overflow-y-auto max-h-[92vh]">
        <section ref={panel} className="p-4 sm:p-6 space-y-5" onClick={event => event.stopPropagation()}>
            <header className="flex justify-between gap-3 items-center">
                <h2 className="font-bold text-xl break-words">Agenda · {context.company || context.name}
                    {context.projectId && ` · Contrato #${context.projectId}`}</h2>
                <button aria-label="Fechar agenda" className="p-2" onClick={requestClose}>
                    <X size={19} />
                </button>
            </header>
            <AgendaPanel context={context} />
        </section>
    </ProjectDialog>;
}
