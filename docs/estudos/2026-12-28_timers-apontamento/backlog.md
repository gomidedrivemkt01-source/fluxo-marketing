# Backlog de melhorias: Fluxo Marketing (timers e apontamento de horas)

Data: 2026-12-28

Pontos = (Valor + Risco) / Esforço. Todos os problemas abaixo foram vistos **lendo o código**, sem reprodução em tela. As notas de Valor são hipóteses até a equipe confirmar.

## Agora

| Código | Melhoria | Tipo | Valor | Risco | Esforço | Pontos | Origem da nota | Critério de pronto | Evidência |
|---|---|---|---|---|---|---|---|---|---|
| M-001 | Coordenador e administrador conseguem encerrar o timer de outra pessoa, e o bloqueio diz de quem é | produto | 4 | 4 | 2 | 4,0 | código; frequência é hipótese | Com timer alheio aberto, a gestão vê o nome, encerra informando a duração, o card muda de etapa e fica registrado quem encerrou. Colaborador não consegue | F-018; time_tracking.py:651-663 (parar só o próprio), 457 e 515 (editar e remover só concluído); demands.py:1893-1905 |
| M-002 | Editar um apontamento sem distorcer os horários, podendo corrigir data e hora | produto e engenharia | 3 | 4 | 2 | 3,5 | código | Mudar só a observação não altera início, fim nem duração; o Desempenho mostra os mesmos trechos; o fim nunca fica no futuro; a tela deixa mudar data e hora. Com testes de editar e remover (M-007) | F-009; TimePanel.tsx:193 (reenvia o último início); time_tracking.py:463-465, 793; personal_performance.py:204-213 |
| M-003 | Avisar timer rodando há muitas horas e permitir ajustar a duração ao concluir | produto | 4 | 3 | 2 | 3,5 | código e benchmark [1][14] | Acima de N horas (configurável) o balão destaca o timer; ao concluir, a pessoa pode informar quanto trabalhou; o ajuste fica no histórico | F-003; time_tracking.py:643-676 (sem máximo); nenhum aviso de timer em notifications.py |

**Sobre o M-002, um exemplo.** A pessoa acumula 3 h, continua o timer às 17:50 e conclui às 18:00 (total 3 h 10). Depois escreve uma observação. O sistema grava o fim como 17:50 + 3 h 10 = **21:00**, um horário que não aconteceu, e o Desempenho passa a desenhar esse intervalo como "apontamento ajustado". Relacionado: a lista mostra o horário da última retomada, não o do primeiro play; e um apontamento com mais de 24 h não aceita edição só da observação (limite de 1440 min).

**Situação em 28/12/2026:** M-002 corrigido na prévia `fluxo-local`, ainda não publicado nem commitado. Do M-007, entraram os testes de editar e remover no servidor; faltam os testes do balão. Apontamentos já distorcidos antes da correção não foram alterados. A lista continua mostrando o horário da última retomada.

## Depois

| Código | Melhoria | Tipo | Valor | Risco | Esforço | Pontos | Origem da nota | Critério de pronto | Evidência |
|---|---|---|---|---|---|---|---|---|---|
| M-004 | Ao iniciar o timer, o card já vai para "em andamento" (ou o sistema pergunta) | produto | 3 | 1 | 1 | 4,0 | código; **depende de decisão da equipe** | Um clique inicia o tempo e atualiza o status; vale para card, Início e balão | F-017; demand_lifecycle.py:38; test_demand_lifecycle.py:157-168 |
| M-005 | Uma regra só para "em que dia a hora conta" | engenharia | 3 | 3 | 2 | 3,0 | código | Para o mesmo período e pessoa, tela de Relatórios, assistente e Desempenho dão o mesmo total, com teste de um timer pausado num dia e concluído em outro | reports.py:613 (último início); analytics.py:243,423 (data de conclusão); personal_performance.py:216-232 (trechos reais) |
| M-006 | Recusar ou alertar lançamento manual no futuro e sobreposto | produto | 1 | 2 | 1 | 3,0 | código e benchmark [14] | Data futura é recusada; sobreposição pede ciência, como nos outros alertas do sistema | F-008; time_tracking.py:39-46 |
| M-007 | Testes de editar e remover apontamento e das telas de timer | engenharia | 2 | 3 | 2 | 2,5 | código | Testes cobrindo permissão, conflito de revisão e os casos do M-002; ao menos um teste do balão | backend/tests/test_time_tracking.py; nenhum arquivo de teste em frontend/src/features/time |
| M-008 | Exportar apontamentos em planilha por período e pessoa | produto | 3 | 1 | 2 | 2,0 | benchmark [4][9][16] | CSV com pessoa, demanda, data, duração, origem e observação, respeitando o perfil | não há exportação em reports.py, analytics.py nem ReportsPage.tsx |
| M-009 | Folha de horas da semana (pessoa x dia), com acesso ao apontamento | produto | 3 | 2 | 3 | 1,7 | benchmark [8] | Cada um vê a própria semana e corrige dali; gestão vê a da equipe | F-013, F-015 |

O M-004 pontua como os primeiros, mas ficou fora de "Agora" porque a separação entre iniciar o tempo e mudar o status pode ser intencional. O M-007 é feito junto com o M-002, do qual herda a prioridade.

## Talvez

| Código | Melhoria | Tipo | Valor | Risco | Esforço | Pontos | Origem da nota | Critério de pronto | Evidência |
|---|---|---|---|---|---|---|---|---|---|
| M-010 | Vários timers abertos, mas só um rodando: iniciar um pausa o outro (opção do administrador) | produto | 3 | 3 | 2 | 3,0 | benchmark [3][14] | Com a opção ligada não há sobreposição entre timers | F-006. A sobreposição hoje é intencional |
| M-011 | Guardar cada trecho de play a pausa como registro próprio | engenharia | 3 | 3 | 4 | 1,5 | código | Relatórios e Desempenho leem os trechos; históricos preservados | time_tracking.py:793 (retomar apaga o início anterior) |
| M-012 | Somar em segundos e arredondar só no fim | engenharia | 2 | 2 | 3 | 1,3 | código | Dez pausas não somam minutos extras | time_tracking.py:269-271 (cada trecho sobe para o minuto) |
| M-013 | Travar períodos já fechados | produto | 2 | 2 | 4 | 1,0 | benchmark [5][15] | Após a data de corte, só administrador altera | não há trava em time_tracking.py |
| M-014 | Remover a consulta antiga de timer único | engenharia | 1 | 1 | 1 | 2,0 | inventário e código | Confirmado que nenhum cliente externo usa `GET /time/active`; rota e testes ajustados | F-020; time_tracking.py:148-178 |

## Não fazer

| Código | Ideia | Motivo |
|---|---|---|
| N-001 | Horas faturáveis, valor por hora, fatura | Plataforma interna |
| N-002 | Detectar ociosidade por teclado e mouse ou capturar tela | Exige aplicativo instalado e vira vigilância; o M-003 cobre o esquecimento |
| N-003 | Aplicativo próprio de computador ou celular só para o timer | Esforço alto para uma equipe que já usa o navegador |

## Perguntas para a equipe

1. Com que frequência um card trava porque outra pessoa deixou o timer aberto? (define o M-001)
2. Dois timers **rodando** juntos representam trabalho de verdade? Se não, o M-010 sobe; como alívio imediato, o administrador já pode limitar as vagas em 1, o que também impede ter cards pausados em paralelo.
3. Iniciar o timer deve colocar o card em andamento? (M-004)
4. As horas são usadas para prestar contas a alguém fora da equipe? (M-008, M-009 e M-013)
5. A partir de quantas horas um timer deve ser considerado esquecido? (M-003)

## Linha de base técnica

| Medida | Estudo anterior | Hoje |
|---|---|---|
| Rotas (sistema inteiro) | primeiro estudo | 160 |
| Tabelas (sistema inteiro) | | 50 |
| Telas e componentes (sistema inteiro) | | 36 |
| Casos de teste (sistema inteiro, contados, não executados) | | 286 |
| Rotas sem uso na interface (sistema inteiro) | | 17, mais as marcadas "talvez" no inventário |
| Maior arquivo (linhas) | | 2450 (backend/app/api/demands.py) |
| Rotas do recorte | | 13 |
| Rotas do recorte sem uso na interface | | 1 (`GET /time/active`) |
| Rotas do recorte sem teste direto | | 3 (ver resumo, editar e remover apontamento) |
| Arquivo principal do recorte (linhas) | | 814 (backend/app/api/time_tracking.py) |
