import React from 'react';
import { Link } from 'react-router-dom';
import { Settings } from 'lucide-react';
import AgendaPanel from '../components/AgendaPanel';
import { secondary } from '../components/AgendaBooking';

export default function Meetings() {
    return (
        <div className="max-w-5xl mx-auto space-y-6 text-neutral-900 dark:text-white">
            <div className="flex flex-wrap gap-4 justify-between items-center">
                <h1 className="font-bold text-2xl sm:text-3xl">Agenda C4</h1>
                <Link to="/account#disponibilidade" className={secondary}>
                    <Settings size={16} />
                    Minha disponibilidade
                </Link>
            </div>
            <AgendaPanel />
        </div>
    );
}
