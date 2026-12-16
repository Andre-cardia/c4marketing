import React from 'react';
import { Eye, EyeOff } from 'lucide-react';
import './admin.css';
import './access.css';

export function AccessLayout({ title, children }: React.PropsWithChildren<{ title: string }>) {
    return (
        <main className="c4-auth">
            <img src="/admin/c4.png" alt="C4 Marketing" width={96} />
            <div className="c4-auth-content">
                <div className="c4-section">Plataforma de gestão</div>
                <h1>{title}</h1>
                {children}
            </div>
            <footer>© {new Date().getFullYear()} C4 Marketing</footer>
        </main>
    );
}

interface PasswordProps extends React.InputHTMLAttributes<HTMLInputElement> {
    label: string;
    visible: boolean;
    toggle?: () => void;
}

export function PasswordField({ label, visible, toggle, ...props }: PasswordProps) {
    const id = React.useId();
    return (
        <div>
            <label htmlFor={id}>{label}</label>
            <div className="c4-reveal">
                <input id={id} type={visible ? 'text' : 'password'} required {...props} />
                {toggle && (
                    <button type="button" aria-label={visible ? 'Ocultar senha' : 'Mostrar senha'} onClick={toggle}>
                        {visible ? <EyeOff size={19} /> : <Eye size={19} />}
                    </button>
                )}
            </div>
        </div>
    );
}
