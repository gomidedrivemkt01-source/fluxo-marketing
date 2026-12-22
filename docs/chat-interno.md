# Assistente dentro do Fluxo Marketing

O botão de conversa no topo abre um balão de nova conversa; **Abrir em nova aba** leva à página completa (`/assistant`), com o histórico. Nele cada pessoa pergunta sobre demandas, prazos, andamento e desempenho. As respostas vêm do Claude, que consulta as mesmas ferramentas do MCP, com as permissões de quem pergunta. O assistente apenas consulta: não altera cards, timers nem cadastros.

## Ativar no servidor

1. Crie uma chave em <https://platform.claude.com> (conta da empresa, com faturamento e um limite mensal de gasto configurado).
2. No `.env` do servidor, preencha `APP_ANTHROPIC_API_KEY`. A chave não vai para o Git.
3. Recompile com `docker compose up -d --build app`. A migração `0028_assistant_chat` cria as tabelas de conversas. Faça o backup do banco antes.
4. O servidor precisa de acesso de saída a `api.anthropic.com` por HTTPS.

Sem a chave, o assistente fica visível em modo beta: o balão e a página abrem, mas o envio fica desativado e nada é enviado à Anthropic. Administradores veem ali o que falta configurar.

## Ajustes

| Variável | Padrão | Efeito |
| --- | --- | --- |
| `APP_ASSISTANT_MODEL` | `claude-opus-5-6` | Modelo usado. `claude-sonnet-5-6` custa cerca de metade por token |
| `APP_ASSISTANT_EFFORT` | `medium` | `low` responde mais rápido e gasta menos |
| `APP_ASSISTANT_DAILY_LIMIT` | `60` | Perguntas por pessoa a cada 24 horas |

## Dados e privacidade

A pergunta, o nome da pessoa, o perfil de acesso e os resultados das consultas (títulos, descrições, comentários, prazos, tempos) são enviados à Anthropic para gerar a resposta. O modelo padrão exige retenção de 30 dias pela Anthropic. Avalie o contrato e a LGPD antes de ativar.

As conversas ficam no banco da plataforma, visíveis apenas para quem as criou, e podem ser apagadas no painel. O uso de tokens de cada pergunta fica em `audit_events` (`ASSISTANT_QUESTION`) e cada consulta em `ASSISTANT_TOOL_CALLED`.

## Se uma pergunta for recusada pelo modelo

As requisições usam `fallbacks: "default"`: se o filtro de segurança da Anthropic recusar a pergunta, outro modelo tenta responder na mesma chamada, cobrado no preço dele.
