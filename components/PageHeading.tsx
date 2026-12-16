import React from 'react';

interface PageHeadingProps {
    section: React.ReactNode;
    title: string;
    description?: React.ReactNode;
    children?: React.ReactNode;
}

export default function PageHeading({ section, title, description, children }: PageHeadingProps) {
    return (
        <header className="c4-heading">
            <div>
                <div className="c4-section">{section}</div>
                <h1>{title}</h1>
            </div>
            {children && <div className="c4-actions">{children}</div>}
            {description && <p>{description}</p>}
        </header>
    );
}
