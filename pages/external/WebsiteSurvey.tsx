import React from 'react';
import type { EditorProps } from './ExternalForm';
import BusinessSurvey from './BusinessSurvey';

export default function WebsiteSurvey(props: EditorProps) {
    return <BusinessSurvey {...props}>
        Este é o formulário de <strong>Criação de Web Site</strong>.
        Suas respostas ajudarão nossa equipe a criar o conteúdo e design focados no seu público.
    </BusinessSurvey>;
}
