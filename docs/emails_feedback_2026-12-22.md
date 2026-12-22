# Fase 3: e-mails de planejamento e de feedback

Plano de 22/12/2026. Nada aqui está programado ainda.

## Envios

| E-mail | Quando (America/Sao_Paulo) | Quem recebe |
| --- | --- | --- |
| Suporte de Planejamento | Segunda a sexta, 7h30 | Cada pessoa, sobre as próprias demandas |
| Feedback do dia | Segunda a quinta, 17h40; sexta, 16h40 | Cada pessoa, sobre o próprio dia |
| Feedback da equipe | Junto com o feedback do dia | Administradores |

Remetente genérico (`noreply`), só notificação. Cada pessoa recebe no e-mail de cadastro.

O feedback cobre o intervalo desde o feedback anterior. Assim, o que for feito depois das 17h40 (ou no fim de semana) entra no envio seguinte, sem se perder.

## Suporte de Planejamento (manhã)

Previsão do dia a partir das demandas que já existem, nesta ordem:

1. Atrasadas.
2. Vencem hoje.
3. Já em andamento (com timer iniciado).
4. Próximas a vencer nos próximos 3 dias úteis.
5. Soma do tempo estimado, quando a demanda tem estimativa, contra a jornada do dia.

## Feedback (fim do dia)

| Indicador | De onde sai | Regra proposta |
| --- | --- | --- |
| Cards avançados | Visitas de etapa | Card que passou para uma etapa seguinte do fluxo; devolução não conta |
| Entraram em atraso | Prazo da demanda | Prazo venceu dentro do intervalo, sem conclusão |
| Concluídos | Histórico de situação | Passou a concluída no intervalo |
| Tempo efetivo | Timer | Soma do tempo registrado no intervalo, sem contar em dobro timers simultâneos |
| Tempo conquistado | Timer e média da categoria | Média histórica da categoria menos o tempo gasto, só quando positivo |
| Tempo por categoria | Timer e categoria | Distribuição do tempo efetivo |
| Novas demandas | Criação da demanda | Criadas no intervalo e atribuídas à pessoa; no resumo da equipe, todas |

O feedback da equipe traz os mesmos números somados e uma linha por colaborador.

**Tempo conquistado** é o ponto que mais precisa de acordo:

- A média considera demandas concluídas da mesma categoria, com tempo registrado, nos últimos 90 dias.
- Só é calculado com pelo menos 5 demandas na amostra; abaixo disso o e-mail omite o número.
- Conta apenas na conclusão da demanda.
- Depende de o timer ser usado. Timer esquecido parado aparece como ganho falso, por isso demandas com menos de 5 minutos registrados ficam de fora.

## Configurações (Administrador e Coordenador)

Tela própria em Configurações:

- ligar ou desligar cada envio;
- horário e dias, com horário separado para a sexta;
- feriados e pausas sem envio;
- quem recebe o feedback da equipe;
- pessoas que não recebem (férias, afastamento);
- prévia de cada e-mail e envio de teste para si.

Cada alteração fica registrada na auditoria.

## Técnica

- Agendador dentro do serviço `app`, como a rotina de retenção.
- Registro de cada envio por pessoa, tipo e dia, para um reinício não repetir nem perder mensagens.
- SMTP no `.env` do servidor (endereço, porta, usuário, senha e remetente). A senha não vai para o Git nem para a tela.
- O servidor precisa de acesso de saída ao servidor de e-mail.
- Links para os cards apontam para o endereço interno e só abrem na rede da empresa.
- Os textos são montados com números e listas, sem depender da chave do Claude.

## Etapas

1. **3.1:** configurações, prévia e Suporte de Planejamento.
2. **3.2:** feedback individual e da equipe.
3. **3.3:** demandas programadas: regras de recorrência que criam cards com antecedência, como a linha editorial do trimestre (a cada 2 ou 3 meses) e o aniversário coletivo de fim de trimestre. A plataforma não tem recorrência hoje.
4. **3.4:** análise de padrões que sugere novas recorrências, sempre para aprovação de uma pessoa.

## Em aberto

- Qual provedor enviará o `noreply` (Google Workspace, Microsoft 365 ou outro).
- Regra do tempo conquistado, descrita acima.
- Se Coordenadores também recebem o feedback da equipe (padrão proposto: só Administradores, ajustável na tela).
