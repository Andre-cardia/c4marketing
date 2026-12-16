import React, { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import Sidebar from './Sidebar';
import './admin.css';

export default function DashboardLayout({ children }: React.PropsWithChildren) {
    const { pathname, hash } = useLocation();
    const viewport = useRef<HTMLElement>(null);

    useEffect(() => {
        if (!hash && viewport.current) viewport.current.scrollTop = 0;
    }, [pathname, hash]);

    return (
        <div className="c4-admin">
            <Sidebar />
            <main className="c4-workspace" ref={viewport}>
                <div className={pathname.startsWith('/crm') ? 'c4-page c4-wide' : 'c4-page'}>
                    {children}
                </div>
            </main>
        </div>
    );
}
