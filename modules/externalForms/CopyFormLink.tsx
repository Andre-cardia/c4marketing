import React, { useState } from 'react';
import { Copy } from 'lucide-react';
import { formPath, type FormKind } from './routes';

type Props = {
    form: FormKind;
    project: { id: string; acceptance_id: string | number } | null;
    acceptanceId: string | undefined;
};

export function CopyFormLink({ form, project, acceptanceId }: Props) {
    const path = project && acceptanceId && String(project.acceptance_id) === acceptanceId
        ? formPath(form, project.id) : null;
    const label = form.endsWith('-survey') ? 'da pesquisa' : form === 'traffic-access' ? 'dos acessos' : 'do guia';
    return <CopyButton key={path} path={path} label={label} />;
}

function CopyButton({ path, label }: { path: string | null; label: string }) {
    const [state, setState] = useState<'ready' | 'copying' | 'copied' | 'manual'>('ready');
    const url = path && window.location.origin + path;
    const copy = async () => {
        if (!url || state === 'copying') return;
        setState('copying');
        try {
            await navigator.clipboard.writeText(url);
            setState('copied');
        } catch {
            setState('manual');
        }
    };
    return (
        <div>
            <button type="button" onClick={copy} disabled={!url || state === 'copying'} className="c4-secondary w-full">
                <Copy size={16} /> Copiar link {label}
            </button>
            <div role="status" className="text-sm">
                {!url && 'Link indisponível. Confira o projeto.'}
                {state === 'copied' && 'Link copiado.'}
                {state === 'manual' && url && (
                    <label>Copie o link manualmente
                        <input className="w-full rounded p-2 text-slate-900" readOnly value={url}
                            onFocus={event => event.currentTarget.select()} />
                    </label>
                )}
            </div>
        </div>
    );
}
