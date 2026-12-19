import React, { useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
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
    const [notice, setNotice] = useState<string>();
    const navigate = useNavigate();
    React.useEffect(() => {
        if (!state?.accessDenied || !userRole || !canAccess(userRole,path)) return;
        const {accessDenied, ...rest} = state;
        setNotice(pathname+search);
        navigate(pathname+search,{replace:true,state:rest});
    },[key,state,userRole,path,pathname,search,navigate]);

    React.useEffect(() => {
        if (!notice) return;
        if (notice !== pathname+search) { setNotice(undefined); return; }
        const timer = window.setTimeout(() => setNotice(undefined), 8000);
        return () => window.clearTimeout(timer);
    }, [notice, pathname, search]);

    if (loading) {
        return <div className="min-h-screen flex items-center justify-center bg-slate-50 text-slate-400">Carregando...</div>;
    }

    if (!userRole) return <Navigate to={accessPath('/', pathname+search)} replace />;

    if (!canAccess(userRole, path)) {
        return <Navigate to={homeFor(userRole)} replace state={{ accessDenied: true }} />;
    }

    return (
        <>
            {notice === pathname+search && (
                <div role="status" className="fixed bottom-4 inset-x-4 mx-auto z-[100] flex max-w-xl justify-center items-center gap-4 rounded-xl bg-neutral-900 p-4 text-sm text-white shadow-lg">
                    Seu perfil não permite acessar a página solicitada. Você voltou à sua página inicial.
                    <button className="font-bold underline" onClick={() => setNotice(undefined)}>Fechar</button>
                </div>
            )}
            <React.Fragment key={userRole + profileId}>{children}</React.Fragment>
        </>
    );
};

export default ProtectedRoute;
