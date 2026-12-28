# Benchmark: Fluxo Marketing (timers e apontamento de horas)

Data: 2026-12-28

## Referências escolhidas

| Ferramenta | Papel | Por que entrou |
|---|---|---|
| Toggl Track | especialista | Referência em cronômetro e folha de horas |
| ClickUp | líder | Gestão de tarefas com tempo embutido, mesma categoria do nosso |
| Trello | substituto | A equipe veio dele |
| Kimai | código aberto (AGPL 3) [17] | Controle de horas com regras configuráveis e documentadas |

## Matriz por tarefa

| Tarefa do usuário | Nós | Toggl | ClickUp | Trello | Kimai | O que aprender | Fontes |
|---|---|---|---|---|---|---|---|
| Cronometrar a partir da tarefa | sim (F-001) | sim | sim | ? (por Power-Up) | sim | Estamos no nível esperado | 1, 7, 12, 13, 15 |
| Não contar dois trabalhos ao mesmo tempo | parcial (F-006, F-007) | sim: um novo encerra o anterior | ? | ? | sim: limite de ativos, padrão 1 | Toggl e Kimai param o anterior em vez de bloquear | 2, 3, 14 |
| Perceber timer esquecido ou tempo parado | não (só avisa intervalo sem apontamento, F-014) | sim: ao voltar, manter ou descartar o ocioso (app de computador e extensão) | ? | ? | parcial: duração máxima configurável recusa o registro | Perguntar o que fazer com o excesso, na hora | 1, 14 |
| Ser lembrado de iniciar | não | sim (app de computador) | ? | ? | ? | | 1 |
| Corrigir data ou hora de início | parcial (F-008, F-009) | sim | sim, inclusive com o timer rodando | ? | sim: início, fim ou duração | Editar horário é o básico nos três | 1, 7, 15 |
| Lançar tempo manualmente | sim (F-008) | sim | sim | ? | sim | | 1, 7, 15 |
| Impedir sobreposição ou data futura | não | ? | ? | ? | sim, por configuração | Duas opções simples de regra | 14 |
| Fechar o período (travar ou aprovar horas) | não | sim: trava por data e aprovação (Premium/Enterprise) | sim: aprovação trava registros (plano não confirmado) | ? | sim: período travado | Só importa se as horas virarem prestação de contas | 5, 6, 10, 15 |
| Ver a folha de horas por período | parcial (F-013 só a própria; F-015 só totais) | sim | sim: central de timesheets | ? | sim | Grade pessoa x dia com edição no lugar | 4, 8, 16 |
| Exportar horas em planilha | não | sim: CSV e Excel em plano pago | sim: CSV a partir de cartões de painel | ? | sim: PDF, XLSX, CSV, HTML | | 4, 9, 16 |
| Comparar previsto e realizado | sim (F-012) | ? | sim | ? | ? | | 11 |
| Controlar o arredondamento | parcial: sempre para cima, por trecho | ? | ? | ? | sim, só em registros encerrados | Arredondar uma vez, no fim | 14 |

Legenda: sim, parcial, não, `?` não confirmado. `?` não significa que a ferramenta não tem.

## Falta e importa

A importância é hipótese tirada do código e do benchmark; a equipe ainda não foi ouvida.

- Perceber e corrigir timer esquecido (M-003).
- Corrigir um apontamento sem distorcer os horários, podendo mudar data e hora (M-002).
- Tirar as horas do sistema em planilha e ver a semana em grade (M-008, M-009).

## Temos e eles não

Não vimos estes pontos nas fontes consultadas; não é prova de que não existam lá.

- O tempo comanda o fluxo: card só anda depois de um timer e não troca de etapa com timer aberto (F-017, F-018). Preservar, resolvendo o bloqueio por timer alheio.
- Horas atribuídas à função do fluxo em que foram gastas (F-015).
- Comparação com o próprio histórico, só com amostra mínima e sem julgar quando falta dado (F-014).
- Consulta de horas em linguagem natural pelo assistente (F-016).

## Eles têm e não queremos

- Horas faturáveis, valor por hora e fatura: a plataforma é interna.
- Monitoramento de atividade do computador (ociosidade por teclado e mouse): exigiria aplicativo instalado e muda a relação de confiança. Um aviso de timer longo resolve a maior parte.
- Aprovação formal de folha de horas: só se a equipe passar a prestar contas por hora.

## Fontes

"Aberta" = a página foi lida. "Busca" = só o resumo devolvido pela busca; confirmar antes de decidir algo com base nela. A central de ajuda do ClickUp recusou a leitura automática (403), por isso tudo dela é "busca".

| Nº | URL | Acesso em | Como foi lida | Plano do recurso |
|---|---|---|---|---|
| 1 | https://support.toggl.com/en-us/article/toggl-track-desktop-app-for-windows-5w1y5/ | 2026-12-28 | aberta | não informado |
| 2 | https://docs.toggl.com/time-tracking-in-toggl-2-0 | 2026-12-28 | busca; a página se refere à versão 2.0 | não informado |
| 3 | https://community.toggl.com/t/track-multiple-tasks-simultaneously/5069 | 2026-12-28 | busca (fórum) | não informado |
| 4 | https://support.toggl.com/detailed-report | 2026-12-28 | busca | exportação em plano pago |
| 5 | https://support.toggl.com/en-us/article/premium-onboarding-guide-for-toggl-track-admin-10dqgzk/ | 2026-12-28 | busca | Premium |
| 6 | https://support.toggl.com/what-do-the-different-timesheet-statuses-mean | 2026-12-28 | busca | Premium ou Enterprise |
| 7 | https://help.clickup.com/hc/en-us/articles/6304106812823-Track-time-on-tasks | 2026-12-28 | busca | varia por plano (não confirmado) |
| 8 | https://help.clickup.com/hc/en-us/articles/21302696626967-Timesheets-Hub | 2026-12-28 | busca | não confirmado |
| 9 | https://help.clickup.com/hc/en-us/articles/30103296676631-Export-data-from-time-tracking-cards | 2026-12-28 | busca | não confirmado |
| 10 | https://clickup.com/p/time-tracking-software/timesheet-approvals | 2026-12-28 | busca (página comercial) | não confirmado |
| 11 | https://help.clickup.com/hc/en-us/articles/7255526314391-Set-time-estimates | 2026-12-28 | busca (só o título) | não confirmado |
| 12 | https://community.atlassian.com/forums/Trello-questions/Time-tracking/qaq-p/2998673 | 2026-12-28 | busca (fórum) | Power-Up de terceiros |
| 13 | https://www.atlassian.com/work-management/project-management/time-management-tools | 2026-12-28 | busca | Power-Up de terceiros |
| 14 | https://www.kimai.org/documentation/configurations.html | 2026-12-28 | aberta | código aberto |
| 15 | https://www.kimai.org/documentation/timesheet.html | 2026-12-28 | aberta | código aberto |
| 16 | https://kimai.org/documentation/export.html | 2026-12-28 | busca | código aberto |
| 17 | https://www.kimai.org | 2026-12-28 | busca | licença AGPL 3 |
