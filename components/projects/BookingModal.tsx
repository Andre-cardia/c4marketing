import React from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { Context } from '../../lib/agenda';
import AgendaPanel from '../AgendaPanel';

export default function BookingModal({
    isOpen,
    onClose,
    ...context
}: Context & { isOpen: boolean; onClose: () => void }) {
    if (!isOpen) return null;
    return createPortal(
        <div
            className="fixed inset-0 z-[200] bg-black/60 flex justify-center items-center p-3"
            onClick={(e) => e.stopPropagation()}
        >
            <section
                role="dialog"
                aria-modal="true"
                aria-label="Agenda C4"
                className="w-full max-w-3xl bg-neutral-50 text-neutral-900 dark:bg-neutral-950 dark:text-white p-4 sm:p-6 rounded-2xl overflow-y-auto max-h-[92vh] space-y-5"
            >
                <header className="flex justify-between gap-3 items-center">
                    <h2 className="font-bold text-xl break-words">Agenda · {context.company || context.name}</h2>
                    <button aria-label="Fechar agenda" className="p-2" onClick={onClose}>
                        <X size={19} />
                    </button>
                </header>
                <AgendaPanel context={context} />
            </section>
        </div>,
        document.body,
    );
}
