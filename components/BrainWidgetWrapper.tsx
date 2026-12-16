import { canAccess } from '../lib/navigation';
import React, { useState } from 'react';
import { useUserRole } from '../lib/UserRoleContext';
import { BrainChat } from './BrainChat';
import { Brain } from 'lucide-react';

export const BrainWidgetWrapper: React.FC = () => {
    const { userRole, loading, profileId } = useUserRole();

    // Brain widget is restricted to managers only.
    if (loading || !canAccess(userRole, '/brain')) {
        return null;
    }

    return <BrainWidget key={profileId} />;
};

// Fechar a janela preserva o turno pendente. Sair ou trocar de perfil descarta o estado.
function BrainWidget() {
    const [isBrainOpen, setIsBrainOpen] = useState(false);
    return (
        <div className="c4-assistant fixed bottom-3 right-3 sm:bottom-6 sm:right-6 z-40">
            {!isBrainOpen && (
                <button
                    onClick={() => setIsBrainOpen(true)}
                    className="grid place-items-center bg-neutral-900 border border-neutral-800 text-brand-coral rounded-full shadow-lg hover:scale-105 transition-transform w-12 h-12 sm:w-14 sm:h-14"
                    title="Segundo Cérebro"
                >
                    <Brain size={23} />
                </button>
            )}

            <div hidden={!isBrainOpen} className="fixed bottom-3 right-3 sm:bottom-6 sm:right-6 w-[min(400px,92vw)] h-[min(600px,88dvh)] shadow-2xl animate-in slide-in-from-bottom-4 duration-300 z-[9999]">
                <BrainChat onClose={() => setIsBrainOpen(false)} />
            </div>
        </div>
    );
}
