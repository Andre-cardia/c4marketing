import React from 'react';
import { Link, useParams } from 'react-router-dom';
import PageHeading from '../../../components/PageHeading';
import { ArrowLeft } from 'lucide-react';

const CampaignStage: React.FC = () => {
    const { id, stageId } = useParams();

    const getStageTitle = () => {
        switch (stageId) {
            case 'planning': return 'Planejamento';
            case 'creatives': return 'Criativos';
            case 'execution': return 'Execução';
            case 'optimization': return 'Análise e Otimização';
            case 'finalization': return 'Finalização';
            default: return 'Etapa da Campanha';
        }
    };

    return (
        <div>
            <PageHeading section={<Link to={`/projects/${id}/traffic`}><ArrowLeft size={15} />Gestão de tráfego</Link>} title={getStageTitle()} />
            <div className="c4-panel p-5 sm:p-8">
                <div className="p-5 sm:p-12 text-center bg-slate-50 dark:bg-slate-900/50 rounded-xl border border-dashed border-slate-300 dark:border-slate-700">
                    <p className="text-slate-500">Conteúdo específico para a etapa de <strong>{getStageTitle()}</strong> será implementado aqui.</p>
                </div>
            </div>
        </div>
    );
};

export default CampaignStage;
