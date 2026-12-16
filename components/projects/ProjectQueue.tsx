import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';

export const LeaveDelivery = React.createContext<React.MutableRefObject<(() => boolean) | null> | null>(null);

export function ProjectService({ children }: React.PropsWithChildren) {
    const leave = React.useRef<(() => boolean) | null>(null);
    return <LeaveDelivery.Provider value={leave}>{children}</LeaveDelivery.Provider>;
}

// Keep the return address internal. A service opened directly has no queue state.
export function ProjectQueueLink({ full = false }: { full?: boolean }) {
    const leave = React.useContext(LeaveDelivery);
    const { state } = useLocation();
    const queue = typeof state?.queue === 'string' ? state.queue : '';
    return <Link to={{ pathname: '/projects', search: queue }} replace
        onClick={event => {
            if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button !== 0) return;
            if (leave?.current && !leave.current()) event.preventDefault();
        }}
        className={full ? 'c4-secondary' : undefined}>
        {full ? 'Voltar aos projetos' : <><ArrowLeft size={15} />Projetos</>}
    </Link>;
}
