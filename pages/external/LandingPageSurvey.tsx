import React from 'react';
import type { EditorProps } from './ExternalForm';
import BusinessSurvey from './BusinessSurvey';

export default function LandingPageSurvey(props: EditorProps) {
    return <BusinessSurvey {...props}>
        Este é o formulário de <strong>Criação de Landing Pages</strong>.
        Suas respostas ajudarão nossa equipe a criar o conteúdo e design focados no seu público.
    </BusinessSurvey>;
}
