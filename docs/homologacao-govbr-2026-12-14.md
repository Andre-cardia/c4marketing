# Assinatura gratuita pelo GOV.BR

**14/12/2026 · Uma assinatura GOV.BR de teste · Cliente ainda não assinou · Sem publicação**

A proposta fictícia 6 recebeu uma assinatura do participante da C4. O nome técnico do estado indica a etapa do fluxo. Não houve assinatura nem aceite do cliente real. O [teste com endereço e duas assinaturas simuladas](homologacao-aceite-endereco-2026-12-14.md) usa outras propostas. A [proposta 5](homologacao-assinatura-icp-2026-12-14.md) pertence ao fluxo anterior. O Preview da Vercel continua fora do teste por compartilhar a configuração de produção.

## Operação

1. O gestor confere os representantes e libera o documento. O cliente abre a proposta, confirma o e-mail, baixa a versão integral e confirma sua participação.
2. O botão **Abrir assinador GOV.BR em nova aba** leva ao [portal oficial](https://assinador.iti.br/). O participante usa sua conta prata ou ouro, escolhe o arquivo, posiciona a assinatura na última página e baixa o PDF assinado, conforme as [instruções do serviço gratuito](https://www.gov.br/pt-br/servicos/assinatura-eletronica). A C4 não solicita credenciais do GOV.BR e não envia o arquivo automaticamente.
3. O participante anexa a primeira via assinada na tela da C4. Se a sessão expirar, o gestor pode reenviar o código. Conferir se o hash corresponde ao original.
4. A C4 baixa essa primeira via no painel. Outro participante assina o mesmo arquivo, preservando a primeira assinatura. Cada arquivo deve ter até 5 MiB.
5. Conferir as duas assinaturas e o conteúdo no [VALIDAR do ITI](https://validar.iti.gov.br/). Guardar o relatório em PDF e anexá-lo junto da via final. Conferir por revisão humana a correspondência do relatório, a data, as identidades e, em contratos reais, os poderes de representação. O sistema não valida automaticamente o conteúdo do relatório.
6. Confirmar o aceite uma única vez, conferir criação do projeto e acesso à via final pelo cliente. A assinatura da minuta de homologação registra somente a participação no teste.

## Configuração e verificação

A [cadeia pública v1](../supabase/functions/contract-signing/govbr.ts) foi extraída do pacote indicado pelo [Governo Digital](https://www.gov.br/governodigital/pt-br/identidade/assinatura-eletronica/saiba-como-importar-os-certificados-do-gov-br-no-adobe-acrobat-reader). Somente a raiz é confiável por configuração. As demais autoridades completam a cadeia do assinante. Conferir atualizações do órgão emissor antes do vencimento ou em caso de troca das autoridades.

Para usar apenas GOV.BR, deixar `ICP_BRASIL_ROOTS_DER_BASE64` ausente. A configuração adicional habilita a opção ICP-Brasil. Versões já liberadas com a declaração anterior continuam restritas à ICP-Brasil e precisam das raízes correspondentes. As evidências das novas conclusões registram a modalidade de cada assinatura e o hash da raiz validada. O servidor exige uma revisão incremental por participante, cobertura integral da revisão, certificados distintos e validação da cadeia. O relatório continua obrigatório.

## Evidência local

- O arquivo `Minuta-Homologacao-GOVBR-C4-06.pdf` tem quatro páginas, partes fictícias e marca de teste em todas as páginas. SHA-256 do download e do banco `448572b2a292da695be5ea81662b05ca4076ecdfb6654f476c0c5ec5f3780b77`.
- Sem raízes ICP configuradas, criação na interface, liberação pelo gestor, entrega SMTP local, acesso público anônimo, confirmação e download passaram. O link abre o domínio oficial em nova aba. Códigos incorreto e reutilizado, arquivo sem assinatura e arquivo de outra proposta foram recusados. A proposta permaneceu ativa em `pending`, sem aceite ou projeto.
- Passaram TypeScript, build, verificação das funções Deno, testes de preços e termos, verificações SQL com rollback para primeiro aceite e repetição e os [testes Deno da cadeia](../supabase/tests/govbr_signatures_test.ts). Dois PDFs incrementais de teste foram verificados com uma raiz sintética configurada em processo separado. Só com a raiz GOV.BR, a assinatura sintética foi recusada.

## Primeira assinatura pelo portal

- O arquivo devolvido preservou todos os bytes do PDF original. A verificação da função da C4 reconheceu a cadeia GOV.BR e a assinatura CMS destacada. Uma segunda verificação com OpenSSL também passou. A comparação visual das quatro páginas mostrou alteração apenas na área da assinatura da página 4, sem sobreposição ao texto.
- O envio pelo navegador do participante levou a proposta 6 de `pending` a `client_signed`. O sistema invalidou a sessão e recusou a repetição do envio. A proposta permaneceu ativa, sem aceite final nem projeto.
- O painel do gestor disponibilizou a primeira via assinada para download. A comparação byte a byte com o arquivo enviado passou. A tela exibiu o link do assinador, o campo para o PDF com as duas assinaturas e o campo de relatório. O botão de registro permaneceu desabilitado sem a conferência.
- O PDF com dados pessoais ficou fora do repositório. Nenhum arquivo foi encaminhado ao ITI nesta verificação local.

## Situação da proposta 6

Manter a via original para registro do ensaio. Ela não inclui as cláusulas e o endereço adicionados depois do teste. Para um contrato real, gerar a nova versão, conferir os representantes e colher as assinaturas de cada parte. A verificação local não confirma revogação, identidade de representantes ou poderes de representação.
