import React from 'react';
import type { EditorProps } from './ExternalForm';
import BusinessSurvey from './BusinessSurvey';

export default function TrafficSurvey(props: EditorProps) {
    return <BusinessSurvey {...props}>
        As respostas desta pesquisa são referentes ao <strong>seu Negócio (Cliente)</strong> como um todo.
        Essas informações servirão de base para todos os serviços contratados (Tráfego, Social, Web, etc), garantindo uma estratégia unificada.
    </BusinessSurvey>;
}
