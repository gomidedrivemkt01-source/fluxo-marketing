# Consultar o Fluxo Marketing pelo ChatGPT

Cada pessoa vincula sua conta do Fluxo e autoriza a leitura das demandas visíveis para ela. O ChatGPT pode localizar um card, ler seus detalhes e listar prazos. As respostas incluem links que abrem o card no Fluxo. A conversa acontece no ChatGPT pelo navegador.

## Disponibilizar a conexão

1. Configure a origem HTTPS da instalação em `APP_PUBLIC_URL`, por exemplo `https://fluxo.suaempresa.com.br`. Use o certificado da empresa, `APP_COOKIE_SECURE=true`, `APP_ALLOW_INSECURE_HTTP=false` e a origem HTTPS da interface em `APP_ALLOWED_ORIGINS`. O proxy deve preservar o cabeçalho `Host` da origem. A configuração fica no `.env` usado pelo Docker Compose.
2. Após a aprovação da versão, execute `docker compose up -d --build app` no diretório do projeto. A migração cria a tabela de autorizações. O PostgreSQL e os anexos continuam nos volumes existentes.
3. Confira `/.well-known/oauth-protected-resource/mcp` e `/.well-known/oauth-authorization-server` na origem configurada. O primeiro documento deve identificar o recurso terminado em `/mcp`. O segundo deve informar o mesmo emissor e os endereços de autorização e troca de tokens.
4. Para uma instalação interna, o TI também pode configurar um **Secure MCP Tunnel** do workspace. O host do túnel precisa alcançar o serviço. O navegador do colaborador precisa alcançar o login e o consentimento do Fluxo por HTTPS. A descoberta pelo túnel e a troca do código OAuth têm requisitos de conectividade próprios. O servidor do Fluxo precisa alcançar o documento público de identidade do ChatGPT em `https://chatgpt.com/oauth/client.json`. [Conectividade e OAuth no Secure MCP Tunnel](https://developers.openai.com/api/docs/guides/secure-mcp-tunnels)

A prévia em `127.0.0.1:18000` aceita testes de MCP feitos neste computador. O cadastro no ChatGPT depende de uma conexão alcançável a partir do workspace.

## Adicionar ao ChatGPT

1. No workspace do ChatGPT, abra **Plugins**, selecione **+** e escolha **Adicionar servidor MCP personalizado**. A criação depende do plano e das permissões do workspace. [Conexões MCP no ChatGPT](https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt)
2. Dê o nome **Fluxo Marketing** e informe a URL HTTPS terminada em `/mcp` ou selecione o túnel configurado para essa instalação.
3. Selecione **OAuth** e o registro por **Client ID Metadata Document (CIMD)**. O Fluxo verifica o documento oficial do ChatGPT e usa PKCE com S256. O único escopo de dados é `demands:read`. Caso o formulário solicite os escopos, inclua `offline_access` para manter a conexão por até 30 dias. [Autenticação de plugins](https://developers.openai.com/plugins/build/auth)
4. Selecione o Fluxo em uma conversa, entre com sua conta da plataforma e clique em **Autorizar leitura**. O vínculo aparece em **Perfil → ChatGPT**. A opção **Desconectar minha conta** invalida os acessos concedidos por essa conta.

## Ferramentas disponíveis

Todas são de leitura e respeitam as permissões da plataforma. Cada consulta fica registrada na auditoria (`ASSISTANT_TOOL_CALLED`), com limite de 60 consultas por minuto por pessoa.

| Ferramenta | O que responde |
| --- | --- |
| `search` | Até 30 cards por palavras do título, código, marca, etapa ou pessoa |
| `fetch` | Um card com descrição e os cinco últimos comentários |
| `consultar_fila` | Fila paginada com filtros de responsável, atraso, situação, empresa e prazo |
| `meu_dia` | Cards ativos, atrasados, os que vencem no dia, timers rodando e o desempenho do dia da pessoa conectada |
| `meu_desempenho` | Desempenho da pessoa conectada em até 31 dias |
| `historico_card` | Linha do tempo do card, se o timer já foi iniciado e minutos por pessoa |
| `agenda` | Cards com prazo entre duas datas, até 42 dias |
| `relatorio_operacional` | Totais, distribuição, capacidade, prazos por etapa e cards que pedem atenção. Outras pessoas só para coordenação e administração |
| `catalogos` | Nomes exatos de situações, empresas, categorias, etapas e pessoas |

As mesmas ferramentas ficam em `backend/app/assistant/tools.py` e servirão ao chat interno e aos resumos por e-mail.

## Experimentar em uma conversa

- “Quais das minhas demandas estão atrasadas? Mostre a etapa e o link de cada card.”
- “Quais demandas da Gomide Contabilidade vencem esta semana e quem é o responsável atual?”
- “Resuma a descrição e os últimos comentários da demanda DMD-2026-001081.”
- “Como está meu dia? O que devo atacar primeiro?”
- “Como foi meu desempenho nos últimos sete dias?”
- “Quais prazos da equipe caem nas próximas duas semanas?”

A fila traz as demandas ativas por padrão. Para consultar o histórico, peça as concluídas. O filtro de período considera a data de entrega no fuso horário do perfil. A busca devolve até 30 correspondências. A fila informa o total e permite percorrer páginas de 25 cards. A consulta individual inclui até cinco comentários recentes e uma descrição de até 12 mil caracteres.
