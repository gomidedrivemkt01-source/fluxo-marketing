# Mapa de funções: Fluxo Marketing (timers e apontamento de horas)

Data: 2026-12-28 · Commit: ce42def (sem alterações pendentes antes do estudo) · Conferido em: só código

## Resumo

O Fluxo Marketing mede tempo por demanda de duas formas: cronômetro (iniciar, pausar, continuar, concluir) e lançamento manual. O tempo alimenta o card, o Desempenho pessoal, os Relatórios e o assistente, e também controla o fluxo: um card só fica "em andamento" depois de um timer iniciado, e um timer aberto impede mudar de etapa ou concluir. A parte mais madura é o controle do cronômetro (vagas, abas simultâneas, conflito de edição, histórico e auditoria). As partes mais frágeis são a correção do que foi registrado errado, o timer esquecido ou deixado aberto por outra pessoa e a regra de "em que dia a hora conta", que muda de uma visão para outra.

Perfis: **Adm** administrador, **Coord** coordenador, **Colab** colaborador, **Vis** visualizador.
Nenhuma função foi testada em tela; "No código" quer dizer que tela e servidor existem.

## Funções por área

### Cronômetro

| Código | Função (o que a pessoa faz) | Quem pode | Estado | Evidência | Observação |
|---|---|---|---|---|---|
| F-001 | Iniciar timer no balão do card aberto, no botão de play do card (quadros e galeria) ou no Início | Adm, Coord, Colab | No código | backend/app/api/time_tracking.py:548; frontend/src/features/time/GlobalTimer.tsx:92,290; frontend/src/WorkspaceApp.tsx:498; frontend/src/pages/OverviewPage.tsx:77 | Não inicia em demanda concluída ou arquivada. Não muda o status do card (ver F-017) |
| F-002 | Pausar e continuar | Adm, Coord, Colab (só o próprio) | No código | time_tracking.py:710,768; GlobalTimer.tsx:240 | Cada trecho é arredondado para cima em minutos (time_tracking.py:269) |
| F-003 | Concluir o timer | Adm, Coord, Colab (só o próprio) | No código | time_tracking.py:643; GlobalTimer.tsx:270 | Um clique, sem perguntar observação nem permitir ajuste. Sem duração máxima |
| F-004 | Ver os próprios timers abertos em qualquer página e abrir o card | Todos | No código | time_tracking.py:118; GlobalTimer.tsx:238-287 | Atualiza a cada 15 s |
| F-005 | Minimizar o balão de timers | Todos | No código | GlobalTimer.tsx:169-210 | Escolha guardada no navegador |
| F-006 | Manter vários timers ao mesmo tempo (um por demanda) | Adm, Coord, Colab | No código | time_tracking.py:580-596 | Sem limite por padrão (models.py:45). Os tempos podem se sobrepor, por decisão registrada em docs/TIMERS_E_LOTES_2026-11-11.md |
| F-007 | Definir o limite de timers abertos por pessoa | Adm | No código | backend/app/api/timer_policy.py:45-77; frontend/src/features/time/TimerSettings.tsx:55 | Pausados contam como vaga. Fica na auditoria |

### Apontamentos do card (aba Tempo)

| Código | Função | Quem pode | Estado | Evidência | Observação |
|---|---|---|---|---|---|
| F-008 | Adicionar tempo manual (início, minutos, observação) | Adm, Coord, Colab | No código | time_tracking.py:394; frontend/src/features/time/TimePanel.tsx:303 | 1 a 1440 min. Aceita data futura e sobreposição |
| F-009 | Editar um apontamento concluído | Autor; Adm e Coord em qualquer um | Parcial: muda só minutos e observação, não a data nem a hora | time_tracking.py:440; TimePanel.tsx:185-208 | Recalcula o fim a partir do último início (ver M-002) |
| F-010 | Remover um apontamento | Autor; Adm e Coord | No código | time_tracking.py:498; TimePanel.tsx:210 | Pede confirmação. Remoção lógica, sem botão para restaurar |
| F-011 | Ver total do card, "meu tempo" e a lista de apontamentos da equipe | Todos | No código | time_tracking.py:291; TimePanel.tsx:267,364 | Totais só somam concluídos; tempo pausado fica de fora até concluir |
| F-012 | Definir o esforço previsto e comparar com o realizado | Definir: Adm, Coord. Ver: todos | No código | time_tracking.py:334; TimePanel.tsx:342 | Só em minutos |

### Onde o tempo é usado

| Código | Função | Quem pode | Estado | Evidência | Observação |
|---|---|---|---|---|---|
| F-013 | Ver a própria linha do tempo do dia com os trechos apontados (até 31 dias) | Todos (os próprios) | No código | backend/app/api/performance.py:25; frontend/src/features/performance/PerformanceCharts.tsx:5; backend/app/personal_performance.py:200-240 | Usa os trechos reais de play e pausa |
| F-014 | Receber sinais de intervalo sem apontamento e de tempo acima ou abaixo da própria referência | Todos (os próprios) | No código | personal_performance.py:440-535 | Só compara com amostra mínima de cards equivalentes |
| F-015 | Ver horas por pessoa, categoria, função do fluxo e dia, e o ritmo comparado ao histórico | Gestão vê a equipe; demais, o próprio (README) | No código | backend/app/analytics.py:405-430; backend/app/report_pace.py:17; frontend/src/pages/ReportsPage.tsx:277 | Timers abertos ficam fora e a tela avisa quantos (ReportsPage.tsx:374) |
| F-016 | Perguntar ao assistente sobre timers rodando, minutos por pessoa num card e relatório operacional | Conforme o perfil | No código | backend/app/assistant/tools.py:380,435,507 | O relatório usa outra regra de data que a tela (ver M-005) |

### Regras que o tempo impõe ao fluxo

| Código | Regra (efeito para a pessoa) | Quem é afetado | Estado | Evidência | Observação |
|---|---|---|---|---|---|
| F-017 | Card só pode ir para "em andamento" depois de um timer iniciado | Todos | No código | backend/app/demand_lifecycle.py:38; backend/tests/test_demand_lifecycle.py:157 | Iniciar o timer não muda o status; a pessoa muda à parte |
| F-018 | Timer aberto de qualquer pessoa impede mudar de etapa, concluir, arquivar ou excluir | Todos | No código | backend/app/api/demands.py:1328,1893; demand_lifecycle.py:49 | A mensagem não diz de quem é o timer. Ver M-001 |
| F-019 | Excluir o cadastro de uma pessoa encerra os timers dela | Adm | No código | backend/app/operational_management.py:870 | Só suspender não encerra (api/users.py:690) |

## Funções sem tela

| Código | Função | Disparo | Evidência |
|---|---|---|---|
| F-020 | Consultar "o" timer ativo (versão de quando só havia um) | `GET /time/active`; nada na interface chama. Morta? | time_tracking.py:148 |
| F-021 | Relatório operacional com horas | Assistente e MCP; a tela de Relatórios usa outra rota | backend/app/api/reports.py:554; assistant/tools.py:528 |

## Não verificado

- Nada foi exercitado no navegador: layout, número de cliques, celular e mensagens de erro na tela.
- Os testes existentes não foram executados.
- O servidor em produção não foi consultado; pode estar em versão diferente desta cópia.
- Nenhum dado real foi consultado: não se sabe quantos timers ficam abertos, quanto há de sobreposição nem quantas vezes apontamentos são corrigidos.
- A equipe não foi ouvida.
