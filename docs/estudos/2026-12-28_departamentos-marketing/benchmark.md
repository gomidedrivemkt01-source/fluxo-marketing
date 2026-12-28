# Benchmark: Fluxo Marketing (Departamentos > Marketing)

Data: 2026-12-28. Complementa [docs/benchmark_mlabs_2026-12-28.md](../../benchmark_mlabs_2026-12-28.md) (preço, reputação e conector).

## Referências escolhidas

| Ferramenta | Papel | Por que entrou |
|---|---|---|
| mLabs | especialista | pedida pela equipe |
| Planable | especialista em aprovação | mostra como resolver calendário e aprovação |
| Hootsuite | líder | referência de escopo social completo |
| Trello | substituto | a equipe veio dele |

## Engenharia reversa da mLabs (comportamento documentado)

**Agendamento** [1]: escolher perfis e canais; título interno e etiquetas; legenda única ou por canal; mídias (envio, editor, Canva, Google Drive, OneDrive, Dropbox); data e hora únicas ou por rede; opções por canal (primeiro comentário, categoria no YouTube); prévia. Estados: rascunho, em aprovação, ajustes, agendado, publicado, não publicado.

**Aprovação do post** [2][3]: envio por e-mail do aprovador com mensagem, ou link para WhatsApp; aprovar ou pedir ajuste; histórico no calendário.

**Tarefas** [4][5]: título, perfil, canais, data prevista, agendar ao aprovar, etiquetas, briefing com arquivo; até 2 na equipe (redator, designer), 2 aprovadores internos e 2 externos, em sequência. Colunas: Rascunho, Conteúdo, Aprovação interna, Aprovação do cliente, Ajustes, Aguardando agendamento, Aprovado e agendado, Concluídos. Cliente sem conta aprova por link; **quem tiver o link pode aprovar**.

**Fluxos personalizados** [6]: modelos, etapas com cor e ícone, etapa que conclui; prioridade, prazo, responsáveis por etapa; visões de painel e lista.

**Permissões** [7]: por pessoa, por funcionalidade e por perfil. Em tarefas: acesso total, criação, aprovador interno, cliente.

**Notificações** [8]: central com sistema, financeiro e novidades; resumo diário do que foi publicado, falhou e está agendado.

**Modelo de dados observável:** Perfil (marca) → Canais; Post → canais, legenda por canal, mídias, data por canal, estado, histórico; Tarefa → fluxo, etapa, equipe, aprovadores, briefing; Usuário → permissões por perfil.

## Matriz por tarefa

| Tarefa do usuário | Nós | mLabs | Planable | Hootsuite | Trello | O que aprender | Fontes |
|---|---|---|---|---|---|---|---|
| Planejar o que sai e quando | parcial (F-028) | sim | sim | parcial | parcial | Calendário mostra a peça, não só o título | [1][9][10][11] |
| Montar o post (rede, legenda, mídia) | parcial (F-022, F-026) | sim | sim | sim | não | Legenda por canal | [1][9][10] |
| Aprovação interna com ajustes | parcial (F-024) | sim | sim | sim, plano Advanced | ? | Histórico de pedidos de ajuste na peça | [2][4][9][11] |
| Cliente aprova sem conta | não | sim | parcial | ? | ? | Link precisa de validade e dono | [4][9] |
| Comentar na peça | parcial (F-025) | ? | sim | sim, plano Advanced | ? | | [9][11] |
| Publicar nas redes | não | sim | sim | sim | ? | Delegar | [1][10][11] |
| Ver desempenho das redes | não | sim | sim, complemento | sim | ? | Ligar resultado ao card | [10][11][12] |
| Responder mensagens | não | sim, complemento | sim, complemento | sim | ? | Fora do nosso foco | [10][11][12] |
| Limitar acesso por marca ou equipe | não | sim | sim | sim | parcial | Permissão por área e por pessoa | [7][9][11] |

Legenda: sim, parcial, não, `?` não confirmado.

## Falta e importa

Acesso por departamento; campos de publicação; calendário de conteúdo com prévia; aprovação com histórico de ajustes.

## Temos e não encontramos neles

Cronômetro e tempo trabalhado por card, workflows versionados e importação assistida de Dailys.

## Eles têm e não queremos (por enquanto)

| Item | Motivo |
|---|---|
| Publicar direto nas redes | Exige HTTPS público, revisão de app em cada rede e manutenção |
| Caixa de entrada e automações | Produto de atendimento, fora da gestão de demandas |
| Gestão de anúncios | Há ferramentas próprias já em uso pela plataforma de anúncios |
| Editor de imagem e geração por IA | Canva e outras ferramentas já resolvem |

## Fontes

| Nº | URL | Acesso em | Como foi lida | Plano do recurso |
|---|---|---|---|---|
| 1 | https://ajuda.mlabs.com.br/pt-BR/articles/3952391-como-agendar-posts-pela-mlabs | 2026-12-28 | página | assinatura |
| 2 | https://ajuda.mlabs.com.br/pt-BR/articles/4645839-como-usar-a-opcao-enviar-para-aprovacao-da-mlabs | 2026-12-28 | página | assinatura |
| 3 | https://ajuda.mlabs.com.br/pt-BR/articles/4857518-como-gerar-um-link-de-aprovacao-de-post-da-mlabs-para-enviar-pelo-whatsapp | 2026-12-28 | página | assinatura |
| 4 | https://ajuda.mlabs.com.br/pt-BR/articles/9516445-como-aprovar-as-tarefas-na-gestao-de-tarefas | 2026-12-28 | página | assinatura |
| 5 | https://ajuda.mlabs.com.br/pt-BR/articles/9509582-como-criar-tarefas-na-gestao-de-tarefas-da-mlabs | 2026-12-28 | página | assinatura |
| 6 | https://ajuda.mlabs.com.br/pt-BR/articles/17770068-como-criar-e-gerenciar-fluxos-personalizados-na-gestao-de-tarefas-da-mlabs | 2026-12-28 | página | assinatura |
| 7 | https://ajuda.mlabs.com.br/pt-BR/articles/8750474-como-adicionar-usuarios-convidados-em-uma-conta-mlabs | 2026-12-28 | página | assinatura |
| 8 | https://ajuda.mlabs.com.br/pt-BR/articles/9145734-entenda-as-notificacoes-da-sua-conta-mlabs | 2026-12-28 | página | assinatura |
| 9 | https://planable.io | 2026-12-28 | página | pago |
| 10 | https://planable.io/pricing/ | 2026-12-28 | página | pago e complementos |
| 11 | https://www.hootsuite.com/plans | 2026-12-28 | página | pago |
| 12 | https://www.mlabs.com.br/planos/ | 2026-12-28 | página | assinatura e complemento |

Trello: https://trello.com/pt-BR/pricing (página, 2026-12-28; calendário no Premium).
