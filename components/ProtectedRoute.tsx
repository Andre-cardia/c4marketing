import React, { useState } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { accessPath } from '../lib/accessReturn';
import { useUserRole } from '../lib/UserRoleContext';
import { canAccess, homeFor, type ProtectedPath } from '../lib/navigation';

interface ProtectedRouteProps {
    children: React.ReactNode;
    path: ProtectedPath;
}

const ProtectedRoute: React.FC<ProtectedRouteProps> = ({ children, path }) => {
    const { userRole, profileId, loading } = useUserRole();
    const { state, key, pathname, search } = useLocation();
    const [dismissed, setDismissed] = useState<string>();

    if (loading) {
        return <div className="min-h-screen flex items-center justify-center bg-slate-50 text-slate-400">Carregando...</div>;
    }

    if (!userRole) return <Navigate to={accessPath('/', pathname+search)} replace />;

    if (!canAccess(userRole, path)) {
        return <Navigate to={homeFor(userRole)} replace state={{ accessDenied: true }} />;
    }

    return (
        <>
            {state?.accessDenied && dismissed !== key && (
                <div role="status" className="fixed top-4 left-1/2 -translate-x-1/2 z-[100] flex w-[90%] max-w-lg items-center gap-4 rounded-xl bg-neutral-900 p-4 text-sm text-white shadow-lg">
                    Seu perfil não permite acessar a página solicitada. Você voltou à sua página inicial.
                    <button className="font-bold underline" onClick={() => setDismissed(key)}>Fechar</button>
                </div>
            )}
            <React.Fragment key={userRole + profileId}>{children}</React.Fragment>
        </>
    );
};

export default ProtectedRoute;
