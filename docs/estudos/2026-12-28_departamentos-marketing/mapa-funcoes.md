# Mapa de funções: Fluxo Marketing (o que serve à área Departamentos > Marketing)

Data: 2026-12-28 · Commit: 37e1cde · Conferido em: só código (nada foi exercitado na prévia)

## Resumo

O Fluxo já cobre a operação do conteúdo: card, briefing, etapas, responsáveis, anexos, comentários, prazo, calendário, tempo e relatórios. Falta o que é próprio de publicação (rede, formato, legenda, data de publicação, prévia) e não existe o conceito de departamento: toda pessoa ativa com permissão de leitura vê todas as demandas.

## Funções por área

| Código | Função (o que a pessoa faz) | Quem pode | Estado | Evidência | Observação para Marketing |
|---|---|---|---|---|---|
| F-022 | Criar, editar e arquivar demandas | colaborador ou acima | No código | backend/app/api/demands.py:1211, :1438, :1387 | Base de um "post" |
| F-023 | Preencher briefing por categoria | colaborador ou acima | No código | backend/app/api/work_content.py:499 | Sem campos próprios de rede social |
| F-024 | Avançar etapas do workflow, com versões | colaborador ou acima | No código | backend/app/api/demands.py:1969 | Aprovação interna pode ser uma etapa |
| F-025 | Comentar no card, com imagens | colaborador ou acima | No código | backend/app/api/collaboration.py:264, :297 | Não há comentário sobre a peça |
| F-026 | Anexar arquivos, definir capa, pré-visualizar | colaborador ou acima | No código | backend/app/api/files.py:268, :402, :459 | Limite padrão de 25 MB (máximo 50), curto para vídeo (backend/app/core/config.py:33) |
| F-027 | Ver demandas em galeria | quem lê demandas | No código | frontend/src/features/gallery/MasonryGallery.tsx | Reaproveitável como prévia visual |
| F-028 | Ver prazos no calendário e Gantt | quem lê demandas | No código | backend/app/api/calendar.py:53 | Calendário de prazo, não de publicação |
| F-029 | Cadastrar empresas atendidas | admin e coordenador escrevem | No código | backend/app/api/catalogs.py:352 | Equivale a "marca/perfil" |
| F-030 | Receber alerta de card em aprovação | participantes | No código | backend/app/api/notifications.py:67 | Aprovação é deduzida do status ou do nome da etapa |
| F-031 | Liberar pessoas e escolher o perfil | admin | No código | frontend/src/WorkspaceApp.tsx:1487 | Quatro perfis fixos, sem recorte por área |

Tempo e cronômetro: ver F-001 a F-021 no estudo de timers.

## Regras do sistema

| Regra | Efeito para quem usa | Evidência |
|---|---|---|
| Permissão é por perfil e vale para a organização inteira | Não há como liberar uma área só para algumas pessoas | backend/app/api/access.py:25 |
| Menu "Gestão" aparece só para admin e coordenador | Esconde o link; a proteção real é no servidor | frontend/src/WorkspaceApp.tsx:1468 |
| Workflows têm versões publicadas | Mudar o fluxo não altera cards antigos | backend/app/models.py (WorkflowVersion) |

## Funções sem tela

| Código | Função | Disparo | Evidência |
|---|---|---|---|
| F-032 | Consultar dados do Fluxo por IA (MCP) | cliente externo com OAuth | backend/app/mcp_oauth.py |

## Não verificado

Telas na prévia (não entramos com conta), e-mails de aviso, importação Trello e Daily, por não entrarem neste recorte.

## Atualização: o que entrou depois (commit 17077c0)

Conferido no código, em testes automáticos e em parte no navegador com dados inventados. As linhas acima descrevem o sistema antes desta entrega.

| Código | Função | Quem pode | Estado | Evidência |
|---|---|---|---|---|
| F-033 | Criar departamentos e escolher pessoas e papéis | admin | Testada | backend/app/api/departments.py |
| F-034 | Calendário mensal de conteúdo, com filtros e arrastar | membro do departamento | Testada, menos o arrastar pela tela | frontend/src/features/departments/DepartmentPage.tsx |
| F-035 | Montar publicação (redes, formato, legendas, mídia do card, prévia) | responsável e equipe | Testada | frontend/src/features/departments/PostEditor.tsx |
| F-036 | Enviar, aprovar ou pedir ajustes, com histórico | conforme o papel | Testada; pedido de ajuste só em teste automático | backend/app/api/departments.py |
