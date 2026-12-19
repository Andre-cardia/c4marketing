import React, { useState } from 'react';
import { Save } from 'lucide-react';
import type { EditorProps } from './ExternalForm';

const fields = [
    { id: 'google_ads', label: 'Informações de Acesso ao Google Ads',
        help: 'ID da conta (10 dígitos), e-mail de acesso ou instruções para convite.', required: true },
    { id: 'meta_ads', label: 'Informações de Acesso ao Meta Ads (Business Manager)',
        help: 'Link do BM, ID da conta de anúncios ou instruções de parceiro.', required: true },
    { id: 'additional_info', label: 'Informações Adicionais',
        help: 'Outras observações, restrições ou detalhes importantes sobre os acessos.', required: false },
];

export default function TrafficAccessForm({ answers, change, submit, locked, saving, notice }: EditorProps) {
    const [invalid, setInvalid] = useState(false);
    const [previous,setPrevious] = useState<Record<string,string>>({});
    const skip = 'Não se aplica';
    const handleSubmit = (event: React.FormEvent) => {
        event.preventDefault();
        if (locked || saving) return;
        const missing = fields.some(f => f.required && !String(answers[f.id] ?? '').trim());
        setInvalid(missing);
        if (!missing) submit();
    };

    return <>
        <h1 className="text-3xl font-bold text-center mb-6">Configuração de Acessos</h1>
        <form onSubmit={handleSubmit} className="bg-white rounded-3xl border border-slate-200 p-5 sm:p-8 space-y-8">
            {fields.map(field => <div key={field.id}>
                <label htmlFor={field.id} className="block text-lg font-bold mb-2">{field.label}{field.required && ' (obrigatório)'}</label>
                {field.required && <label className="my-2 flex items-center gap-2 min-h-11">
                    <input type="checkbox" disabled={locked || saving} checked={answers[field.id]===skip}
                        onChange={event=>{
                            if(event.target.checked){
                                setPrevious(old=>({...old,[field.id]:String(answers[field.id]??'')}));
                                change(field.id,skip);
                            }else change(field.id,previous[field.id]??'');
                            setInvalid(false);
                        }}/>
                    {field.id==='google_ads'?'Google Ads':'Meta Ads'} não se aplica a este projeto
                </label>}
                <p className="text-sm text-slate-500 mb-3">{field.help}</p>
                <textarea hidden={field.required && answers[field.id]===skip} id={field.id} required={field.required} rows={10} readOnly={locked} disabled={saving}
                    className="w-full p-4 rounded-xl border border-slate-300 font-mono text-sm disabled:bg-slate-50"
                    value={answers[field.id] ?? ''} onChange={event => change(field.id, event.target.value)} />
            </div>)}
            {invalid && <p role="alert">Preencha os campos obrigatórios de Google Ads e Meta Ads.</p>}
            {notice}
            {!locked && <button type="submit" disabled={saving}
                className="flex items-center gap-2 px-8 py-3 bg-brand-coral text-white font-bold rounded-xl disabled:opacity-50">
                Salvar informações <Save size={20} />
            </button>}
        </form>
    </>;
}
