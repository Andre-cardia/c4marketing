import React, { useState, useEffect } from 'react';
import { Link, useParams } from 'react-router-dom';
import PageHeading from '../../../components/PageHeading';
import { ArrowLeft, Save, Check, Loader2 } from 'lucide-react';
import { supabase } from '../../../lib/supabase';

const StrategyMeeting: React.FC = () => {
    const { id } = useParams<{ id: string }>();
    const [notes, setNotes] = useState('');
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [success, setSuccess] = useState(false);

    useEffect(() => {
        loadNotes();
    }, [id]);

    const loadNotes = async () => {
        if (!id) return;
        try {
            const { data, error } = await supabase
                .from('traffic_projects')
                .select('strategy_meeting_notes')
                .eq('acceptance_id', id)
                .single();

            if (data && data.strategy_meeting_notes) {
                setNotes(data.strategy_meeting_notes);
            }
        } catch (error) {
            console.error('Error loading notes:', error);
        } finally {
            setLoading(false);
        }
    };

    const handleSave = async () => {
        if (!id) return;
        setSaving(true);
        setSuccess(false);

        try {
            const { error } = await supabase
                .from('traffic_projects')
                .update({ strategy_meeting_notes: notes })
                .eq('acceptance_id', id);

            if (error) throw error;

            setSuccess(true);
            setTimeout(() => setSuccess(false), 3000);
        } catch (error) {
            console.error('Error saving notes:', error);
            alert('Erro ao salvar notas. Tente novamente.');
        } finally {
            setSaving(false);
        }
    };

    return (
        <div>
            <PageHeading section={<Link to={`/projects/${id}/traffic`}><ArrowLeft size={15} />Gestão de tráfego</Link>} title="Reunião estratégica" />
            <div className="c4-panel p-5 sm:p-8">
                <div className="space-y-4">
                    {loading ? (
                        <div className="h-64 flex items-center justify-center text-slate-500">
                            <Loader2 className="animate-spin w-8 h-8" />
                        </div>
                    ) : (
                        <textarea
                            value={notes}
                            onChange={(e) => setNotes(e.target.value)}
                            className="w-full h-64 p-4 rounded-xl border border-slate-700 bg-white resize-none focus:ring-2 focus:ring-brand-coral/20 focus:border-brand-coral outline-none placeholder-slate-500"
                            placeholder="Registre aqui as definições da reunião (Público-alvo, KPIs, Objetivos...)"
                        ></textarea>
                    )}

                    <button
                        onClick={handleSave}
                        disabled={saving || loading}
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
