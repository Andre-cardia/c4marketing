import React, { useLayoutEffect, useRef } from 'react';

type Props = React.PropsWithChildren<{ label: string; className: string; close: () => void }>;

export function ProjectDialog({ label, className, close, children }: Props) {
    const dialog = useRef<HTMLDialogElement>(null);
    useLayoutEffect(() => {
        const el = dialog.current!;
        el.showModal();
        el.querySelector<HTMLElement>('[data-initial-focus]')?.focus();
        return () => el.close();
    }, []);

    // Only the top layer can consume Escape or wrap focus.
    const trapFocus = (event: React.KeyboardEvent<HTMLDialogElement>) => {
        if ((event.target as HTMLElement).closest('dialog') !== event.currentTarget) return;
        if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            if (!event.repeat) close();
            return;
        }
        if (event.key !== 'Tab') return;
        const controls = Array.from(event.currentTarget.querySelectorAll<HTMLElement>(
            'a[href],button,input,select,textarea,[tabindex]',
        )).filter(el => el.tabIndex >= 0 && !el.matches(':disabled') && el.getClientRects().length);
        const first = controls[0], last = controls[controls.length - 1];
        if (event.target === (event.shiftKey ? first : last) || event.target === event.currentTarget) {
            event.preventDefault();
            (event.shiftKey ? last : first)?.focus();
        }
    };
    return <dialog ref={dialog} aria-label={label} onKeyDown={trapFocus}
        className={'m-auto p-0 border-0 rounded-2xl backdrop:bg-black/60 dark:text-white ' + className}
        onCancel={event => {
            event.preventDefault();
            event.stopPropagation();
            if (event.target === event.currentTarget && !event.currentTarget.querySelector('dialog[open]')) close();
        }}>
        {children}
    </dialog>;
}
