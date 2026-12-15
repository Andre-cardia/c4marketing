# Homologação da proposta e da assinatura ICP-Brasil

> A [homologação pelo GOV.BR](homologacao-govbr-2026-12-14.md) descreve o fluxo atualizado. Este registro documenta a etapa anterior.

**14/12/2026 · Parcial. Aguardando a primeira assinatura real. Publicação pendente.**

## Ambiente

O Preview da Vercel compartilha a configuração do Supabase de produção. A consulta de branches do projeto não retornou uma base isolada. A função `contract-signing` também não constava na lista de funções implantadas. Nenhuma proposta ou conta de teste foi criada nesses ambientes.

A verificação ocorreu em uma cópia local do código em trabalho, com PostgreSQL, esquema parcial das tabelas relevantes, PostgREST, GoTrue, funções Deno e SMTP restrito ao computador. Foram aplicadas as três migrações de proposta e assinatura de 14/12/2026. A cópia de teste usa empresas fictícias, contato e PIX inativos, aviso em cada página e texto específico de participação em teste, inclusive no consentimento. A configuração do validador contém as raízes públicas v5, v12 e v13 obtidas no [repositório do ITI](https://www.gov.br/iti/pt-br/assuntos/repositorio/repositorio-ac-raiz).

## Resultado observado

| Etapa | Resultado |
| --- | --- |
| Verificações de código | TypeScript, cálculos, termos, build da cópia de teste, verificações SQL do aceite e da assinatura e conferência do diff passaram. O Vite avisou sobre o tamanho de pacotes. |
| Criação pelo gestor | Login e criação pela interface. Tráfego Google e Meta, landing page de cortesia, três mensalidades de R$ 1.500,00 e três de R$ 2.500,00. Para o teste, selecionou-se o desconto a cada renovação. |
| Proposta e minuta públicas | Acesso anônimo em outro navegador. Sem total ou subtotal. Vencimentos de janeiro a junho de 2027 nos dias 31, 28, 29, 30, 31 e 30. A edição manual de março foi preservada. |
| Entrega do código | O primeiro envio falhou com o certificado autoassinado do SMTP local. Após configurar a cadeia de teste com CA local e certificado de servidor, o reenvio pela interface funcionou com STARTTLS e autenticação. |
| Verificação e consentimento | Código incorreto e reutilização recusados. O botão permaneceu bloqueado antes do download e até marcar a confirmação de participação no teste. |
| PDF | Quatro páginas conferidas visualmente. A cláusula 3.3 vincula o início de cada etapa ao recebimento do último item solicitado para ela. O SHA-256 do download coincidiu com o banco. |
| Envio sem assinatura | Recusado. A proposta 5 ficou ativa, com assinatura em `pending`, sem PDF assinado, aceite, projeto, conta vinculada ou parcelas financeiras. |

Em teste independente com outra conta fictícia, a função de criação recusou acesso anônimo (403) e criou a conta quando chamada pelo servidor. O GoTrue limitou o reenvio imediato (429). Após configurar a rota local de verificação em `/auth/v1/verify` e respeitar o intervalo, o e-mail chegou à caixa local e foi possível definir uma nova senha no navegador. A criação automática a partir de duas assinaturas ICP-Brasil continua sem teste real.

Arquivo local de teste `Minuta-Homologacao-ICP-C4-05.pdf`, fora do controle de versão. SHA-256 `7894f7b04ea1ff741b94b37329ffd42263d036c7682b2f6ade0137ecea4fe612`.

## Continuação com os titulares

1. O primeiro participante assina o PDF de homologação em modo incremental com certificado ICP-Brasil. Preservar o arquivo original e a primeira via assinada. Enviar a primeira via pela tela do participante. Se a sessão expirar, solicitar novo código pelo painel e conferir o hash.
2. Após a validação da primeira assinatura, o segundo participante baixa a via já assinada no painel e acrescenta sua assinatura com outro certificado ICP-Brasil. Preservar a primeira assinatura. Cada PDF deve ter até 5 MiB.
3. Conferir as duas assinaturas no [VALIDAR do ITI](https://validar.iti.gov.br/), salvar o relatório em PDF e conferir titulares, integridade e horário. A aplicação exige revisão humana do relatório. A identificação fictícia deste ensaio não verifica poderes de representação de uma empresa real.
4. No painel de teste, anexar a via final e o relatório. Confirmar o registro único do aceite, a criação do projeto e o acesso do cliente ao arquivo arquivado. Repetir o envio para verificar a proteção contra duplicidade.

A [validação anterior](validacao-assinatura-icp-2026-12-14.md) com certificados sintéticos cobre o fluxo técnico. A compatibilidade com certificados reais, a revisão pelo ITI e a execução em infraestrutura remota isolada continuam pendentes.
