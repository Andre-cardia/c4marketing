import React, { useState, useEffect } from 'react';
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom';
import PageHeading from '../../../components/PageHeading';
import { ArrowLeft, Save, Check, Loader2 } from 'lucide-react';
import { specializedProject, saveStrategy } from '../../../modules/operacao/public';

const StrategyMeeting: React.FC = () => {
    const { id } = useParams<{ id: string }>();
    const [query] = useSearchParams();
    const delivery = query.get('delivery');
    return <Notes key={id+':'+delivery} id={id || ''} delivery={delivery}/>;
};

function Notes({id,delivery}: {id:string;delivery:string | null}) {
    const { state: locationState } = useLocation();
    const [project,setProject] = useState<{id:string;version:number}>();
    const [error,setError] = useState('');
    const [revision,setRevision] = useState(0);
    const [notes, setNotes] = useState('');
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [success, setSuccess] = useState(false);

    useEffect(() => {
        let active = true;
        setError('');
        setLoading(true);
        setSuccess(false);
        specializedProject(id,delivery,'traffic_management',true).then(result => {
            if (!active) return;
            if (result.state !== 'ready') throw new Error();
            const previous = result.project.strategy_meeting_notes ?? null;
            setProject({id:result.project.id,version:result.project.strategy_version});
            setNotes(previous || '');
        }).catch(() => {
            if (active) { setProject(undefined); setError('Não foi possível consultar esta entrega.'); }
        }).finally(() => { if (active) setLoading(false); });
        return () => { active = false; };
    }, [id,delivery,revision]);

    const handleSave = async () => {
        if (!project || saving) return;
        setSaving(true);
        setSuccess(false);
        setError('');
        try {
            const version = await saveStrategy(id,project.id,notes,project.version);
            setProject({...project,version});
            setSuccess(true);
        } catch {
            setError('Alteração sem confirmação. Guarde suas anotações antes de recarregar.');
        } finally { setSaving(false); }
    };

    return (
        <div>
            <PageHeading section={<Link state={locationState} to={`/projects/${id}/traffic${delivery ? '?delivery='+encodeURIComponent(delivery) : ''}`}><ArrowLeft size={15} />Gestão de tráfego</Link>} title="Reunião estratégica" />
            <div className="c4-panel p-5 sm:p-8">
                <div className="space-y-4">
                    {error && <p role="alert">{error}{' '}<button className="underline" onClick={() => setRevision(n=>n+1)}>Recarregar notas</button></p>}
                    {loading ? (
                        <div className="h-64 flex items-center justify-center text-slate-500">
                            <Loader2 className="animate-spin w-8 h-8" />
                        </div>
                    ) : (
                        <textarea
                            value={notes}
                            disabled={!project || saving} onChange={(e) => {setNotes(e.target.value);setSuccess(false);}}
                            className="w-full h-64 p-4 rounded-xl border border-slate-700 bg-white resize-none focus:ring-2 focus:ring-brand-coral/20 focus:border-brand-coral outline-none placeholder-slate-500"
                            placeholder="Registre aqui as definições da reunião (Público-alvo, KPIs, Objetivos...)"
                        ></textarea>
                    )}

                    <button
                        onClick={handleSave}
                        disabled={!project || saving || loading}
                        className="c4-primary"
                    >
                        {saving ? (
                            <>
                                <Loader2 className="animate-spin w-5 h-5" />
                                Salvando...
                            </>
                        ) : success ? (
                            <>
                                <Check className="w-5 h-5" />
                                Salvo com Sucesso!
                            </>
                        ) : (
                            <>
                                <Save className="w-5 h-5" />
                                Salvar Notas
                            </>
                        )}
                    </button>
                </div>
            </div>
        </div>
    );
};

export default StrategyMeeting;
