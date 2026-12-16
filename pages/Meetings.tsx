import PageHeading from '../components/PageHeading';
import React from 'react';
import { Link } from 'react-router-dom';
import { Settings } from 'lucide-react';
import AgendaPanel from '../components/AgendaPanel';

export default function Meetings() {
    return (
        <div className="space-y-6">
            <PageHeading section="Operação" title="Agenda C4">
                <Link to="/account#disponibilidade" className="c4-secondary">
                    <Settings size={16} />Minha disponibilidade
                </Link>
            </PageHeading>
            <AgendaPanel />
        </div>
    );
}
