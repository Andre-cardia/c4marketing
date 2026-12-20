import React, { useState } from 'react';
import type { Answers, FormSnapshot } from '../../modules/externalForms/public';
import { SECTIONS as business } from './BusinessSurvey';
import { SECTIONS as guide } from './AccessGuideSurvey';
import { fields } from './TrafficAccessForm';

type Field = {id:string; label:string; type?:string; condition?:{questionId:string}};
const questions: Field[] = [...fields, ...business.flatMap(s => s.questions), ...guide.flatMap(s => s.questions)];
const byId = new Map(questions.map(q => [q.id, q]));
const same = (a: Answers[string], b: Answers[string]) => JSON.stringify(a) === JSON.stringify(b);
function display(id:string, value:Answers[string]) {
    if (byId.get(id)?.type === 'password' || /pass(word)?|senha|token|secret/i.test(id))
        return value ? 'Valor protegido' : 'Sem valor';
    return (Array.isArray(value) ? value.join(', ') : value) || 'Sem resposta';
}

// Se a pergunta que controla a visibilidade mudou, comparar o conjunto inteiro.
// Assim uma escolha não apaga silenciosamente a resposta dependente de outra sessão.
export function compareAnswers(base: Answers, local: Answers, remote: Answers) {
    const keys = new Set([...Object.keys(base), ...Object.keys(local), ...Object.keys(remote)]);
    const groups = new Map<string, string[]>();
    for (const key of keys) {
        const parent = byId.get(key)?.condition?.questionId;
        const group = parent && !same(local[parent], remote[parent]) ? parent : key;
        groups.set(group, [...(groups.get(group) ?? []), key]);
    }
    const conflicts: string[][] = [];
    const merged = { ...remote };
    for (const group of groups.values()) {
        if (!group.some(k => !same(local[k], base[k]))) continue;
        if (group.some(k => !same(remote[k], base[k])) && group.some(k => !same(remote[k], local[k]))) {
            conflicts.push(group);
        } else {
            copyGroup(merged, local, group);
        }
    }
    return {merged, conflicts};
}

function copyGroup(target: Answers, source: Answers, group: string[]) {
    for (const key of group) {
        if (Object.hasOwn(source, key)) target[key] = source[key];
        else delete target[key];
    }
}

type Props = {
    base: Answers; local: Answers; remote: FormSnapshot; editable: boolean;
    resume: (answers: Answers) => void;
};
export default function FormConflict({base,local,remote,editable,resume}:Props) {
    const [choices,setChoices] = useState<Record<number,'local'|'remote'>>({});
    const {merged,conflicts} = compareAnswers(base, local, remote.answers);
    const ready = conflicts.every((_,i) => choices[i]);
    const combine = () => {
        if (!ready || !editable) return;
        conflicts.forEach((group,i) => copyGroup(merged, choices[i] === 'local' ? local : remote.answers, group));
        resume(merged);
    };
    return <section className="mt-5 rounded-xl p-4 space-y-4 bg-blue-50 text-blue-950">
        <h2 tabIndex={-1} ref={React.useCallback((el: HTMLHeadingElement | null) => el?.focus(), [])}
            className="font-bold">Versão gravada {remote.version}</h2>
        {!editable ? <p>O formulário foi bloqueado. Confira seu rascunho antes de descartá-lo.</p> : <>
            <p>{conflicts.length ? 'Uma mesma resposta mudou nas duas versões. Selecione o que manter em cada grupo.'
                : 'Não há respostas em conflito.'} As demais alterações serão combinadas. Revise e envie para salvar.</p>
            {conflicts.map((group,i) => <fieldset key={group[0]} className="min-w-0 border-t border-blue-300">
                <legend className="font-semibold py-2">Escolha {i+1} de {conflicts.length}</legend>
                {(['local','remote'] as const).map(source => <label key={source}
                    className="block cursor-pointer bg-white p-3 mb-2 rounded-lg border border-blue-200">
                    <input type="radio" name={'conflict-'+i} checked={choices[i]===source}
                        onChange={()=>setChoices(previous=>({...previous,[i]:source}))}/>
                    <strong> {source==='local'?'Meu rascunho':'Versão gravada'}</strong>
                    {group.map(k=><span key={k} className="block mt-1 whitespace-pre-wrap break-words">
                        {byId.get(k)?.label ?? k} — {display(k,(source==='local'?local:remote.answers)[k])}
                    </span>)}
                </label>)}
            </fieldset>)}
            <button type="button" className="font-bold underline min-h-11 disabled:opacity-60"
                disabled={!ready} onClick={combine}>Retomar meu rascunho</button>
        </>}
        <button type="button" className="underline block min-h-11" onClick={()=>{
            if (window.confirm('Descartar as alterações locais e abrir a versão gravada?')) resume(remote.answers);
        }}>Descartar rascunho e abrir versão gravada</button>
    </section>;
}
