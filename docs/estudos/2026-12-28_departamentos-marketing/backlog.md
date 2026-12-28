# Backlog de melhorias: Fluxo Marketing (Departamentos > Marketing)

Data: 2026-12-28

**Atualização do mesmo dia:** M-015, M-016 (como publicação própria, ligada opcionalmente ao card), M-017 e M-018 foram implementados na branch `codex/departamentos`. A pergunta 1 foi resolvida como "só a área" até decisão em contrário. A linha de base abaixo é anterior à implementação.

Notas de valor vêm do pedido da equipe (M-015 a M-019) ou são inferidas do benchmark (as demais, portanto hipóteses). Os códigos continuam os do estudo de timers.

## Agora

| Código | Melhoria | Tipo | Valor | Risco | Esforço | Pontos | Critério de pronto | Evidência |
|---|---|---|---|---|---|---|---|---|
| M-015 | Departamentos com acesso por pessoa e menu Departamentos > Marketing | produto/engenharia | 5 | 4 | 2 | 4,5 | Admin escolhe quem entra; quem não entra não vê o menu e recebe 403 do servidor | F-031, access.py:25 |
| M-016 | Dados de publicação no card: redes, formato, legenda, data e hora, mídia | produto | 5 | 2 | 3 | 2,3 (vem antes por destravar M-017) | Card de Marketing salva e mostra os campos; outros cards não mudam | F-022, F-026, fonte [1] |
| M-017 | Calendário de conteúdo com prévia, filtrado por empresa e rede | produto | 5 | 1 | 2 | 3,0 | Mês e semana mostram a peça; arrastar muda a data de publicação | F-027, F-028, fontes [1][9] |

## Depois

| Código | Melhoria | Tipo | Valor | Risco | Esforço | Pontos | Critério de pronto | Pergunta ou dependência |
|---|---|---|---|---|---|---|---|---|
| M-018 | Painel de aprovações internas com "aprovar" e "pedir ajustes" e histórico | produto | 4 | 2 | 2 | 3,0 | Pedido de ajuste fica registrado e volta para quem criou | Depois de M-016 |
| M-019 | Conector mLabs somente leitura: ligar card à tarefa e mostrar o status | engenharia | 4 | 1 | 3 | 1,7 | Status aparece no card sem digitar de novo | A empresa assina a mLabs? O login aceita o nosso endereço? |
| M-020 | Link para o cliente aprovar sem conta, com validade e registro | produto | 4 | 3 | 4 | 1,8 | Link expira, pode ser revogado e registra quem respondeu | Exige endereço público com HTTPS |
| M-021 | Limite de anexo maior para vídeo | engenharia | 3 | 2 | 2 | 2,5 | Vídeo de Reels anexado e coberto pelo backup | Qual o tamanho típico e o espaço no servidor? |

## Talvez

| Código | Melhoria | Valor | Risco | Esforço | Pontos | Observação |
|---|---|---|---|---|---|---|
| M-022 | Criar a tarefa na mLabs a partir do card, com confirmação | 3 | 2 | 3 | 1,7 | Depois de M-019 |
| M-023 | Desempenho dos posts ligado ao card | 3 | 1 | 4 | 1,0 | Depende do que o conector entrega |

## Não fazer

| Código | Ideia | Motivo |
|---|---|---|
| M-024 | Publicar direto nas redes | HTTPS público, revisão por rede e manutenção; a mLabs já faz |
| M-025 | Caixa de entrada, automações e anúncios | Outro produto |

## Perguntas para a equipe

1. O acesso por departamento deve esconder só a área de Marketing ou também os cards dele das demais pessoas? A segunda opção é bem maior: mexe em demandas, calendário, relatórios, busca, IA e e-mails.
2. Coordenador entra em todos os departamentos ou só nos que o admin marcar?
3. O cliente vai aprovar pela plataforma? Se sim, o servidor precisa de endereço público.
4. A empresa assina a mLabs?

## Desenho proposto para Departamentos

- Tabelas `departments` e `department_members` (pessoa, departamento, papel: responsável, equipe ou aprovador).
- Servidor confere o departamento em toda rota da área; admin sempre entra.
- Menu "Departamentos" com um link por departamento liberado; some se não houver nenhum.
- Marketing com as abas: Calendário de conteúdo, Aprovações e, depois, Desempenho.
- "Marca" reaproveita o cadastro de Empresas.
- Núcleo genérico: outro setor entra criando o departamento e escolhendo quais abas usa.

## Linha de base técnica

| Medida | Estudo anterior (timers) | Hoje |
|---|---|---|
| Rotas | 160 | 160 |
| Tabelas | 50 | 50 |
| Telas e componentes | 36 | 36 |
| Casos de teste (contados, não executados) | 286 | 297 |
| Rotas sem uso na interface | 17 | 17 |
| Maior arquivo (linhas) | 2450 | 2450 (backend/app/api/demands.py) |
