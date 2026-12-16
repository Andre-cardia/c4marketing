import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import PageHeading from '../../components/PageHeading';
import { ArrowLeft, Activity } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { getCompanyDisplayName } from '../../lib/utils';

const Consulting: React.FC = () => {
    const { id } = useParams<{ id: string }>();
    const [companyName, setCompanyName] = useState<string>('');
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        const fetchProjectDetails = async () => {
            if (!id) return;
            try {
                const { data, error } = await supabase
                    .from('acceptances')
                    .select('company_name, company_alias')
                    .eq('id', id)
                    .single();

                if (data) {
                    setCompanyName(getCompanyDisplayName(data.company_name, data.company_alias));
                }
            } catch (error) {
                console.error('Error fetching project:', error);
            } finally {
                setLoading(false);
            }
        };

        fetchProjectDetails();
    }, [id]);

    return (
        <div>
            <PageHeading section={<Link to="/projects"><ArrowLeft size={15} />Projetos</Link>}
                title="Consultoria de Marketing" description={loading ? 'Carregando...' : companyName} />
            <div className="c4-panel flex items-center gap-3 p-6 text-sm">
                <Activity className="text-brand-coral" size={21} />
                Módulo em desenvolvimento.
            </div>
        </div>
    );
};

export default Consulting;
