# Assinatura e calendário de pagamentos da C4

> A [homologação pelo GOV.BR](homologacao-govbr-2026-12-14.md) descreve o fluxo atualizado. Este registro documenta a etapa anterior.

**14/12/2026 • Implementação e teste local. Publicação pendente.**

O resultado complementa a [validação anterior](validacao-proposta-aceite-2026-12-14.md). Para novos contratos, o antigo aceite por clique foi substituído pela assinatura do PDF. A etapa anterior de criação de conta pelo navegador também foi substituída. Não houve assinatura, envio de e-mail, contratação de fornecedor ou alteração de banco remoto em nome de clientes.

## Operação

1. Em **Nova proposta**, configure cada serviço recorrente com mensalidade regular, valor inicial, número de parcelas com desconto e regra de renovação. As opções são limitar o desconto ao prazo inicial ou repeti-lo no início de cada renovação. A cortesia e a implantação ficam fora do desconto mensal.
2. Em **Vencimentos das mensalidades**, informe a primeira data combinada com o financeiro. O gerador preserva o dia original quando possível e usa o último dia dos meses curtos. Alterar o primeiro vencimento ou a duração regenera o calendário. Ajuste as demais parcelas depois. É possível salvar a proposta antes de combinar as datas. Todas as mensalidades pagas precisam de data para liberar a assinatura. A cobrança continua externa.
3. Na lista de propostas, **Assinatura** permite ao gestor ou administrador ajustar as datas e a renovação antes da liberação, registrar os representantes e a referência dos atos societários ou procurações e confirmar a verificação do e-mail. A implementação atende à assinatura individual de um representante por empresa. Não usar para representação conjunta.
4. **Liberar contrato e enviar código** prepara o PDF no servidor. A C4 compartilha o link da proposta separadamente. O código enviado ao contato conferido é de uso único, expira em 24 horas e inicia uma sessão de duas horas. Reenviar invalida o código e a sessão anteriores. Se a sessão expirar durante a assinatura, solicitar novo código e usar o PDF da mesma versão.
5. No link público, **Aceitar Proposta** solicita o código. O cliente confere os dados, baixa o PDF original, aceita explicitamente o texto e assina localmente com o próprio certificado ICP-Brasil. Deve enviar o PDF com uma revisão incremental. A aplicação não recebe senha, token físico ou chave privada. O acesso ao e-mail é uma das comprovações e não determina poderes legais.
6. O gestor baixa o arquivo enviado. O representante da C4 assina a próxima revisão do mesmo PDF. Conferir o arquivo completo no [VALIDAR do ITI](https://validar.iti.gov.br/), gratuito para verificação conforme as [orientações do ITI](https://validar.iti.gov.br/duvidas.html). Verificar as identidades, a cadeia, o estado de revogação, a integridade de cada revisão, o conteúdo visível e os poderes. Não concluir com resultado indeterminado, inválido ou ressalvas. Anexar o PDF final e o relatório de conformidade em PDF e informar a hora da última assinatura conforme o relatório, convertida ao horário local do dispositivo.
7. O gestor confirma a revisão. O servidor verifica novamente as assinaturas antes de registrar o aceite e criar o projeto de tráfego na mesma transação. A conta do cliente e o e-mail de acesso são tratados depois. Uma falha de entrega não desfaz as assinaturas. A cópia original assinada e o relatório ficam disponíveis para o gestor ou administrador e para a conta autenticada do e-mail verificado. A tela do contrato é uma representação para consulta. Verificar as assinaturas sempre no arquivo original.
8. **Revisar financeiro** exibe o calendário assinado e a primeira competência. Ajustes de controle interno não alteram o arquivo assinado. Mudanças contratuais exigem nova concordância. A proposta fica bloqueada após a declaração de consentimento. Para corrigir uma proposta bloqueada, não substituir o PDF. Resolver formalmente a solicitação anterior e emitir uma nova proposta. Não há fluxo automatizado de distrato ou aditivo.

## Limites de confiança

A [verificação criptográfica](../supabase/functions/contract-signing/signatures.ts) exige PDF incremental, uma nova assinatura CMS destacada por etapa, cobertura dos bytes até o fim da revisão, preservação do arquivo anterior, cadeia até uma raiz configurada e certificados distintos. O limite é de 5 MiB por PDF. O assinador deve incluir os intermediários necessários. Regravar o documento, imprimir em PDF ou acrescentar revisões extras pode causar rejeição.

A análise de cadeia local depende das raízes configuradas. A aplicação não consulta uma API do ITI, não executa validação completa de revogação, não compara automaticamente a identidade do certificado com os documentos societários e não autentica o conteúdo do relatório anexado. A conferência do gestor é necessária. O relatório e o horário são informados pelo gestor. A [assinatura avançada GOV.BR e a qualificada ICP-Brasil](https://validar.iti.gov.br/conceitos.html) são modalidades distintas. Não foi incluída a assinatura simples por clique como alternativa.

O registro restrito guarda a proposta, texto do consentimento, revisões, identificação do conferente, datas, hashes SHA-256 e evidências dos certificados. A aplicação bloqueia alterações e exclusão do registro concluído por gatilho e permissões. Isso não representa armazenamento externo inviolável contra administradores do banco. Definir retenção, cópias de segurança e controle de acesso aos dados pessoais e relatórios.

## Evidência de execução local

- Node 20, Chrome com Playwright, Vite Preview, Deno, PostgreSQL 17.12 e PostgREST 16.8 em ambiente isolado. Esquema reduzido de teste com a coluna de [início da cobrança](../supabase/migrations/20260304002000_add_financial_billing_start_adjustment.sql). Sessões separadas de gestão e visitante, incluindo tela de 390 × 844. Serviços de autenticação, e-mail e relatório do ITI simulados.
- Duas propostas de teste percorreram criação, liberação, código, conferência, download, consentimento, envio, segunda assinatura, revisão, aceite e download do arquivo arquivado. Uma usou conta preexistente e outra simulou a criação de nova conta. Cada uma produziu apenas um aceite e um projeto. A chamada de acesso à conta ocorreu após a gravação.
- Foram usadas chaves efêmeras de teste, com PDFs assinados localmente em duas etapas por pyHanko. A verificação CMS foi executada de fato. A raiz oficial ICP-Brasil v5, usada separadamente como controle negativo, rejeitou a cadeia de teste. Não houve verificação positiva com certificado real ICP-Brasil.
- Primeira data de teste em 31/01/2027, fevereiro em 28/02 e edição individual de março para 29/03. A segunda proposta teve também alteração de abril para 28/04 e mudança da opção de renovação antes da liberação. O cliente visualizou as datas e as parcelas. A competência inicial foi 31/01 no banco. As datas são fictícias.
- O código incorreto e a reutilização foram recusados. Sem consentimento não houve avanço. O PDF sem assinatura, uma revisão alterada e o envio das duas revisões em uma só etapa foram recusados. A proposta não pôde ser editada durante a assinatura. A visualização anônima após a conclusão não ofereceu novo aceite. O acesso de um cliente à cópia do outro foi recusado. Arquivos baixados e arquivados foram comparados byte a byte.
- TypeScript, testes de preços, termos, migrações e build passaram. O Vite manteve o aviso de pacotes maiores que 500 kB. O Deno foi verificado separadamente. Os testes de calendário incluem fevereiro bissexto, virada de ano, sequência de datas e descontos simultâneos com regras de renovação diferentes.

## Como repetir a verificação

Rodar os comandos a partir da raiz. Para Deno, usar arquivo de travamento temporário ou ambiente isolado para evitar atualização incidental das demais dependências.

```sh
npm ci
npm run typecheck
npm run check:proposal:pricing
npm run check:contract:terms
npm run build
deno check --node-modules-dir=none --no-lock supabase/functions/contract-signing/index.ts supabase/functions/create-client-user/index.ts
```

Em base local descartável com as migrações, executar [check_proposal_acceptance.sql](../scripts/check_proposal_acceptance.sql) e [check_contract_signing.sql](../scripts/check_contract_signing.sql) como dono das funções. Ambos usam rollback. O segundo simula somente a etapa interna já aprovada pela Edge Function e verifica permissões, sessão, versão, calendário, bloqueio, integridade, repetição e vínculo com o projeto.

## Antes da publicação

- Revisar juridicamente a multa, inclusive o efeito do limite de 100% do saldo e a vedação de cumulação pelo mesmo encerramento. Confirmar o texto de propriedade intelectual, as responsabilidades sobre dados e as regras de renovação da negociação concreta.
- Testar em homologação a sequência das migrações locais `20261214194113`, `20261214195337` e `20261214200412`. Confirmar a existência da coluna `acceptances.billing_start_date`, a unicidade de `traffic_projects.acceptance_id`, as políticas RLS, os gatilhos reais e os perfis. Fazer a mudança em janela coordenada com as funções e a interface, pois o caminho de aceite antigo deixa de ter permissão de execução pelo navegador.
- Configurar exclusivamente no servidor `ICP_BRASIL_ROOTS_DER_BASE64` com certificados públicos DER das raízes de assinatura aprovadas, codificados individualmente em Base64 e separados por vírgula. Conferir origem, vigência, finalidade e impressões digitais no [repositório oficial do ITI](https://www.gov.br/iti/pt-br/assuntos/repositorio/repositorio-ac-raiz). Não usar raiz de teste em ambientes de clientes.
- Configurar `C4_SMTP_HOST`, `C4_SMTP_PORT`, `C4_SMTP_USER` e `C4_SMTP_PASSWORD` no servidor. A porta padrão é 465 com TLS. As demais exigem STARTTLS. Conferir remetente, acesso SMTP, entrega, configuração do Supabase Auth, `SITE_URL` e recuperação de senha com caixa controlada. Não usar prefixo VITE para esses segredos.
- Validar o empacotamento das duas funções, inclusive importações compartilhadas em `lib`, os limites de requisição e a combinação de certificados e assinadores reais das duas empresas, com um documento de teste autorizado. Comparar o resultado com o VALIDAR e confirmar acesso à cópia pelos dois perfis. Nenhuma dessas verificações externas foi executada nesta sessão.
