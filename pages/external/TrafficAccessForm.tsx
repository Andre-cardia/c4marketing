import React, { useState } from 'react';
import { Save } from 'lucide-react';
import type { EditorProps } from './ExternalForm';

export const fields = [
    { id: 'google_ads', label: 'Informações de Acesso ao Google Ads',
        help: 'ID da conta (10 dígitos), e-mail de acesso ou instruções para convite.', required: true },
    { id: 'meta_ads', label: 'Informações de Acesso ao Meta Ads (Business Manager)',
        help: 'Link do BM, ID da conta de anúncios ou instruções de parceiro.', required: true },
    { id: 'additional_info', label: 'Informações Adicionais',
        help: 'Outras observações, restrições ou detalhes importantes sobre os acessos.', required: false },
];

export default function TrafficAccessForm({ answers, change, submit, locked, saving, notice }: EditorProps) {
    const [attempted, setAttempted] = useState(false);
    const [previous,setPrevious] = useState<Record<string,string>>({});
    const skip = 'Não se aplica';
    const invalid = (field: typeof fields[number]) => field.required && !String(answers[field.id] ?? '').trim();
    const handleSubmit = (event: React.FormEvent) => {
        event.preventDefault();
        if (locked || saving) return;
        setAttempted(true);
        const missing = fields.find(invalid);
        if (missing) document.getElementById(missing.id)?.focus();
        else submit();
    };

    return <>
        <h1 className="text-3xl font-bold text-center mb-6">Configuração de Acessos</h1>
        <form noValidate onSubmit={handleSubmit} className="bg-white rounded-3xl border border-slate-200 p-5 sm:p-8 space-y-8">
            {fields.map(field => <div key={field.id}>
                <label htmlFor={field.id} className="block text-lg font-bold mb-2">{field.label}{field.required && ' (obrigatório)'}</label>
                {field.required && <label className="my-2 flex items-center gap-2 min-h-11">
                    <input type="checkbox" disabled={locked || saving} checked={answers[field.id]===skip}
                        onChange={event=>{
                            if(event.target.checked){
                                setPrevious(old=>({...old,[field.id]:String(answers[field.id]??'')}));
                                change(field.id,skip);
                            }else change(field.id,previous[field.id]??'');
                        }}/>
                    {field.id==='google_ads'?'Google Ads':'Meta Ads'} não se aplica a este projeto
                </label>}
                <p className="text-sm text-slate-600 mb-3">{field.help}</p>
                {attempted && invalid(field) && <p role="alert" className="text-red-800 mb-2" id={field.id+'-error'}>
                    Preencha o acesso ao {field.id==='google_ads'?'Google Ads':'Meta Ads'} ou marque “Não se aplica”.
                </p>}
                <textarea aria-invalid={attempted && invalid(field)}
                    aria-describedby={attempted && invalid(field) ? field.id+'-error' : undefined}
                    hidden={field.required && answers[field.id]===skip} id={field.id} required={field.required} rows={10} readOnly={locked} disabled={saving}
                    className="w-full p-4 rounded-xl border border-slate-300 font-mono text-sm disabled:bg-slate-50"
                    value={answers[field.id] ?? ''} onChange={event => change(field.id, event.target.value)} />
            </div>)}
            {notice}
            {!locked && <button type="submit" disabled={saving}
                className="flex items-center gap-2 px-8 py-3 bg-[#b51e30] hover:bg-red-900 text-white font-bold rounded-xl disabled:opacity-50">
                Salvar informações <Save size={20} />
            </button>}
        </form>
    </>;
}
