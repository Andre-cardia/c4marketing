import { useEffect } from 'react';
import { supabase } from '../lib/supabase';
import { recoveryLink } from '../lib/recoveryLink';
import { useNavigate } from 'react-router-dom';

const ResetPasswordHandler = () => {
    const navigate = useNavigate();
    useEffect(() => {
        const redirect = () => {
            if (recoveryLink(window.location).passwordPage) return;
            navigate('/recover-password' + window.location.search + window.location.hash, { replace: true });
        };
        if (recoveryLink(window.location).callback) redirect();
        const { data: { subscription } } = supabase.auth.onAuthStateChange(event => {
            if (event === 'PASSWORD_RECOVERY') redirect();
        });
        return () => subscription.unsubscribe();
    }, [navigate]);
    return null;
};

export default ResetPasswordHandler;
