import React, { useState } from 'react';
import { ArrowLeft, ArrowRight, type LucideIcon } from 'lucide-react';
import type { EditorProps } from './ExternalForm';

type Question = {
    id: string;
    label: string;
    type: string;
    options?: string[];
    placeholder?: string;
    condition?: { questionId: string; value: string };
};
type Section = { title: string; questions: Question[]; icon?: LucideIcon };
type Props = EditorProps & { sections: Section[]; submitLabel: string; intro?: React.ReactNode };

const inputStyle = 'w-full p-4 rounded-xl border border-slate-300 focus:ring-2 focus:ring-brand-coral disabled:bg-slate-50';

function SecretField({id,...props}: React.InputHTMLAttributes<HTMLInputElement>) {
    const [visible, setVisible] = useState(false);
    return <div onBlur={event => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setVisible(false);
    }}>
        <input {...props} id={id} type={visible ? 'text' : 'password'} autoComplete="new-password"
            spellCheck={false} autoCapitalize="none" />
        <button type="button" className="min-h-11 font-semibold text-sm underline" aria-controls={id}
            onMouseDown={event=>event.preventDefault()} aria-pressed={visible} onClick={e=>{ e.currentTarget.focus(); setVisible(!visible); }}>{visible?'Ocultar senha':'Mostrar senha'}</button>
    </div>;
}

export default function Questionnaire({ sections, submitLabel, intro, answers, change, locked, saving, submit, notice }: Props) {
    const [index, setIndex] = useState(0);
    const title = React.useRef<HTMLHeadingElement>(null);
    const moved = React.useRef(false);
    React.useLayoutEffect(() => {
        if (moved.current) {
            title.current?.focus({preventScroll:true});
            window.scrollTo(0,0);
        }
    }, [index]);
    const section = sections[index];
    const Icon = section.icon;
    const last = index === sections.length - 1;
    function move(offset: number) {
        moved.current = true;
        setIndex(index + offset);
    }

    return <>
        {index === 0 && intro && <p className="mb-8 bg-blue-50 text-blue-800 text-sm border-l-4 border-blue-500 p-4 rounded-r-xl">
            {intro}
        </p>}
        <div className="mb-8 text-center">
            <div className="w-full bg-slate-200 rounded-full h-2 mb-4">
                <div className="bg-brand-coral h-2 rounded-full transition-all" style={{ width: `${(index + 1) / sections.length * 100}%` }} />
            </div>
            <span className="text-sm font-bold text-slate-500 uppercase">Seção {index + 1} de {sections.length}</span>
        </div>
        <div className="bg-white rounded-3xl shadow-sm border border-slate-200 p-5 sm:p-8">
            <h1 ref={title} tabIndex={-1} aria-label={`Seção ${index+1} de ${sections.length}. ${section.title}`} className="flex items-center gap-4 text-2xl font-bold mb-8 pb-4 border-b border-slate-100">
                {Icon && <Icon size={28} className="text-brand-coral" />} {section.title}
            </h1>
            <fieldset disabled={saving} className="space-y-8 min-w-0">
                {section.questions.map(({ id, label, condition, type, options, placeholder }) => {
                    if (condition && answers[condition.questionId] !== condition.value) return null;
                    const value = answers[id] ?? '';
                    const selected = Array.isArray(value) ? value : [];
                    const multiple = type === 'checkbox';
                    return <div key={id}>
                        <label id={`${id}-label`} htmlFor={options ? undefined : id}
                            className="block text-lg font-medium text-slate-700 mb-3">{label}</label>
                        {options ? (
                            <div role="group" aria-labelledby={`${id}-label`} className="space-y-2">
                                {options.map(option => (
                                    <label key={option} className="flex items-center gap-3 p-3 rounded-lg border border-slate-100">
                                        <input disabled={locked} type={type} name={id} value={option} className="w-5 h-5 text-brand-coral"
                                            checked={multiple ? selected.includes(option) : option === value}
                                            onChange={e => change(id, !multiple ? option : e.target.checked
                                                ? [...selected, option] : selected.filter(v => v !== option))} />
                                        {option}
                                    </label>
                                ))}
                            </div>
                        ) : type === 'password' ? (
                            <SecretField id={id} readOnly={locked} value={value} placeholder={placeholder} className={inputStyle}
                                onChange={e => change(id, e.target.value)} />
                        ) : type === 'textarea' ? (
                            <textarea readOnly={locked} id={id} rows={4} value={value} placeholder={placeholder} className={inputStyle}
                                onChange={e => change(id, e.target.value)} />
                        ) : (
                            <input readOnly={locked} id={id} type={type} value={value} placeholder={placeholder} className={inputStyle}
                                onChange={e => change(id, e.target.value)} />
                        )}
                    </div>;
                })}
            </fieldset>
            {notice}
            <div className="mt-10 pt-6 border-t border-slate-100 flex flex-wrap gap-3 justify-between">
                <button onClick={() => move(-1)} disabled={index === 0 || saving}
                    className="flex items-center gap-2 px-4 py-3 font-bold text-slate-500 rounded-xl disabled:opacity-40">
                    <ArrowLeft size={20} /> Seção anterior
                </button>
                {(!last || !locked) && <button onClick={last ? submit : () => move(1)} disabled={saving}
                    className="flex items-center gap-2 px-5 py-3 bg-[#b51e30] text-white font-bold rounded-xl disabled:opacity-50">
                    {last ? submitLabel : <>Próxima seção <ArrowRight size={20} /></>}
                </button>}
            </div>
        </div>
    </>;
}
