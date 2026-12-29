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

## Rodada 2: módulos que faltavam

Documentação pública; nada foi testado numa conta. Planos e preços por módulo: ver [12].

**Calendário e produção** [23][24][25]: visão em grade e em lista (não encontramos visão semanal); filtros por perfil, título, situação, canal e etiqueta; adicionar em um dia um agendamento, uma ideia ou uma data (datas podem repetir, valer para todos os perfis e ser importadas em .ics); clonar, pausar, editar e excluir enquanto agendado. Assinaturas de legenda e grupos de etiquetas por perfil podem entrar automaticamente. Ações em massa e importação de posts em massa: não confirmado.

**Perfis e conexão** [27][31]: cada perfil é uma marca, cobrado por perfil; a permissão dada pela rede pode expirar, e o que não saiu precisa ser reagendado.

**Limites de publicação** [28][29][30]: pelo agendamento do Instagram não vão figurinhas, enquetes, links, localização nem música; até 20 marcações e 3 colaboradores. Story do Facebook: uma mídia, 1080×1920, imagem até 4 MB, vídeo até 500 MB e 60 s. Capas de vídeo têm limite por rede.

**Analytics** [13][14][15][16][17][18][19]: relatórios com blocos (indicadores, tabela, gráficos, texto), modelos, comparação com o período anterior, exportação em PDF, PPTX e CSV, link e envio semanal ou mensal; concorrentes do Instagram (até 5); painel por marca com login do cliente e portal com logo e cor da agência.

**Chat** [20][21][22][32][33]: caixa única de mensagens, comentários e menções, com atribuição, nota interna e respostas salvas; contatos; automações por gatilho; campanhas no WhatsApp pela API oficial (o número deixa de funcionar no celular); IA para sugerir e resumir respostas; post agendado pode disparar mensagem a quem comentar uma palavra.

### O que isso muda

| Tarefa do usuário | Nós hoje | mLabs | O que aprender |
|---|---|---|---|
| Planejar o que sai e quando | sim, mês (F-034) | sim | Ideias e datas no mesmo calendário |
| Montar o post | sim (F-035) | sim | Duplicar e preencher pela marca |
| Aprovar internamente | parcial (F-036), sem aviso | sim | Avisar quem precisa agir |
| Cliente aprova sem conta | não | sim | Continua dependendo de HTTPS |
| Publicar nas redes | não | sim | Avisar limites ajuda mesmo sem publicar |
| Relatório para o cliente | parcial: relatórios internos, sem recorte de publicações | sim | Envio agendado |
| Responder mensagens | não | sim | Fora do foco |

### Fontes da rodada 2

| Nº | URL | Acesso em | Como foi lida | Plano do recurso |
|---|---|---|---|---|
| 13 | https://ajuda.mlabs.com.br/pt-BR/articles/14782325-relatorios-no-analytics-o-que-mudou-e-como-usar | 2026-12-28 | página, resumida por agente de leitura | não confirmado |
| 14 | https://ajuda.mlabs.com.br/pt-BR/articles/8228644-como-criar-um-relatorio-na-mlabs-analytics | 2026-12-28 | página, resumida por agente de leitura | não confirmado |
| 15 | https://ajuda.mlabs.com.br/pt-BR/articles/8238575-como-agendar-o-envio-automatico-de-relatorios | 2026-12-28 | página, resumida por agente de leitura | não confirmado |
| 16 | https://ajuda.mlabs.com.br/pt-BR/articles/10657703-nova-experiencia-de-criacao-de-relatorios-na-mlabs-analytics | 2026-12-28 | página, resumida por agente de leitura | não confirmado |
| 17 | https://ajuda.mlabs.com.br/pt-BR/articles/11100494-como-funciona-o-relatorio-de-concorrentes-do-instagram-na-mlabs-analytics | 2026-12-28 | página, resumida por agente de leitura | não confirmado |
| 18 | https://ajuda.mlabs.com.br/pt-BR/articles/8224719-como-criar-um-dashboard | 2026-12-28 | página, resumida por agente de leitura | não confirmado |
| 19 | https://ajuda.mlabs.com.br/pt-BR/articles/8228619-como-personalizar-o-portal-do-cliente | 2026-12-28 | página, resumida por agente de leitura | não confirmado |
| 20 | https://ajuda.mlabs.com.br/pt-BR/articles/14644120-como-utilizar-o-inbox-na-mlabs-chat | 2026-12-28 | página, resumida por agente de leitura | não confirmado |
| 21 | https://ajuda.mlabs.com.br/pt-BR/articles/14657302-como-criar-automacoes-na-mlabs-chat | 2026-12-28 | página, resumida por agente de leitura | não confirmado |
| 22 | https://ajuda.mlabs.com.br/pt-BR/articles/14666332-como-gerenciar-meus-contatos-na-mlabs-chat | 2026-12-28 | página, resumida por agente de leitura | não confirmado |
| 23 | https://ajuda.mlabs.com.br/pt-BR/articles/6596430-saiba-como-gerenciar-o-calendario-da-mlabs | 2026-12-28 | página, resumida por agente de leitura | não confirmado |
| 24 | https://ajuda.mlabs.com.br/pt-BR/articles/11404001-como-criar-um-grupo-de-assinaturas-na-mlabs | 2026-12-28 | página, resumida por agente de leitura | não confirmado |
| 25 | https://ajuda.mlabs.com.br/pt-BR/articles/18700141-como-criar-e-utilizar-grupos-de-etiquetas-na-mlabs | 2026-12-28 | página, resumida por agente de leitura | não confirmado |
| 26 | https://ajuda.mlabs.com.br/pt-BR/articles/13413649-como-agendar-suas-postagens-utilizando-o-melhores-horarios-da-mlabs | 2026-12-28 | página, resumida por agente de leitura | não confirmado |
| 27 | https://ajuda.mlabs.com.br/pt-BR/articles/4125243-minha-rede-social-expirou-o-que-devo-fazer | 2026-12-28 | página, resumida por agente de leitura | não confirmado |
| 28 | https://ajuda.mlabs.com.br/pt-BR/articles/12294514-quais-recursos-nao-estao-disponiveis-no-agendamento-de-posts-e-stories-do-instagram-pela-mlabs | 2026-12-28 | página, resumida por agente de leitura | não confirmado |
| 29 | https://ajuda.mlabs.com.br/pt-BR/articles/5299868-como-inserir-capa-de-video-nos-posts-agendados-pela-mlabs | 2026-12-28 | página, resumida por agente de leitura | não confirmado |
| 30 | https://ajuda.mlabs.com.br/pt-BR/articles/8560540-como-agendar-stories-do-facebook-pela-mlabs | 2026-12-28 | página, resumida por agente de leitura | não confirmado |
| 31 | https://ajuda.mlabs.com.br/pt-BR/articles/5120230-o-que-e-um-perfil-mlabs | 2026-12-28 | página, resumida por agente de leitura | não confirmado |
| 32 | https://ajuda.mlabs.com.br/pt-BR/articles/15031027-como-configurar-o-whatsapp-para-usar-na-mlabs-chat | 2026-12-28 | página, resumida por agente de leitura | não confirmado |
| 33 | https://ajuda.mlabs.com.br/pt-BR/articles/16222319-como-automatizar-posts-agendados-na-mlabs | 2026-12-28 | página, resumida por agente de leitura | não confirmado |
