# Benchmark: mLabs

Estudo de 28/12/2026, feito só com páginas públicas. Não testamos a ferramenta com uma conta.

## Resumo

- A mLabs é uma ferramenta de **publicação e desempenho em redes sociais** para marcas e agências. O Fluxo é uma ferramenta de **gestão da operação** (demandas, etapas, tempo, desempenho da equipe). Elas se completam mais do que competem.
- A mLabs oferece um **servidor MCP oficial** com leitura e escrita nas tarefas. É um caminho de integração que não exige reconstruir publicação em rede social.
- Recomendação: **integrar com a mLabs, não copiá-la**, e trazer para o Fluxo apenas o que é da operação (aprovação externa e visão de calendário de conteúdo).

## Produto

| Área | O que a mLabs oferece |
| --- | --- |
| Publicação | Agendamento sem limite de posts, calendário, Instagram, Facebook, YouTube, TikTok, LinkedIn, Pinterest, Threads, X e Google Meu Negócio |
| Aprovação | Por e-mail e link para WhatsApp, com histórico de ajustes |
| Tarefas | Quadros da ideia à publicação, fluxos personalizados |
| Caixa de entrada e automações | Mensagens, comentários, menções, respostas automáticas, WhatsApp (adicional pago) |
| Relatórios | Orgânico e pago, PDF, envio agendado, portal do cliente com a marca da agência |
| Análise | Concorrentes no Instagram, melhores horários e análise de mercado com IA |
| Anúncios | Promover posts e relatórios (Meta, Google, LinkedIn, TikTok) |
| Outras conexões | Google Analytics 4, RD Station, Canva |
| IA | Legendas, imagens, carrosséis e MCP |
| Usuários | Ilimitados, com permissão por pessoa e por perfil. Em tarefas: acesso total, criação, aprovador interno e cliente |

Link na bio não apareceu nas páginas lidas. API pública e webhooks também não.

## Preço

Cobrança por marca, com um único plano.

- R$ 29,90 por marca por mês no anual, à vista por Pix.
- Caixa de entrada e automações: mais R$ 19,90 por marca no anual ou R$ 39,90 no mensal.
- X tem 10 publicações grátis por mês; acima disso, créditos.
- Teste de 7 dias (há cupom anunciando 30).

Há valores diferentes em fontes de terceiros e na página em inglês (US$ 9,90). Confirmar na contratação.

## Percepção de usuários

Fontes secundárias, vistas em resumo de busca: avaliações altas de facilidade de uso, suporte e custo-benefício (B2B Stack, 4,9 em 50 avaliações); no Reclame Aqui, queixas sobre cobrança, cancelamento e demora no atendimento.

## MCP da mLabs

- Endereço `https://mcp.mlabs.io/mcp`, autorização OAuth com o login mLabs, incluído na assinatura.
- Permissões escolhidas na autorização: **Consultar** e **Alterar**.
- Em tarefas, com Alterar: criar, editar título, briefing, tags e responsáveis, enviar para aprovação, aprovar, pedir ajustes, gerar link de aprovação, concluir e ver histórico.
- Limites: 60 leituras e 20 escritas por minuto.
- Só o fluxo padrão; fluxos personalizados ficam de fora.

**A verificar antes de prometer:** se o OAuth aceita um endereço de retorno da nossa plataforma, e se o agendamento de posts e os relatórios também estão no MCP (o artigo lido trata de tarefas).

## Comparação com o Fluxo

| Tema | Fluxo hoje | Lacuna |
| --- | --- | --- |
| Demandas e etapas | Workflows versionados, briefing por categoria | Nenhuma relevante |
| Tempo e desempenho da equipe | Timer, estimativas, relatórios | Não encontramos equivalente na mLabs |
| Aprovação | Etapas internas | Link para o cliente aprovar sem conta |
| Calendário | Prazos e Gantt | Visão de conteúdo com prévia do post |
| Publicação em redes | Não tem | Delegar à mLabs |
| Métricas de redes | Não tem | Trazer da mLabs ou das redes, ligadas ao card |
| Portal do cliente | Não tem | Avaliar depois |

## Restrição técnica que vale para qualquer integração

O servidor atual funciona em **HTTP dentro da rede interna**.

- **Google** (Drive, YouTube, Perfil da Empresa) exige retorno OAuth em HTTPS com domínio público. [Documentação](https://developers.google.com/identity/protocols/oauth2/web-server)
- **Instagram** precisa que a mídia esteja em endereço público (vídeo pode ser enviado direto). [Documentação](https://developers.facebook.com/docs/instagram-platform/content-publishing)
- **TikTok** só publica em modo privado até a auditoria do app. [Documentação](https://developers.tiktok.com/doc/content-posting-api-get-started)
- **Perfil da Empresa no Google** exige perfil verificado há 60 dias e pedido de acesso. [Documentação](https://developers.google.com/my-business/content/prereqs)
- **Canva** para uso privado exige plano Enterprise; app público passa por revisão. [Documentação](https://www.canva.dev/docs/connect)
- **LinkedIn** restringe por cargo na página e aprovação. [Documentação](https://learn.microsoft.com/en-us/linkedin/marketing/community-management/shares/posts-api)

Publicar direto nas redes significa passar por tudo isso e manter. Usar a mLabs evita quase tudo.

## Integrações por setor (proposta)

O núcleo continua genérico (demanda, etapa, anexo, prazo, evento). Cada integração é um conector que a organização liga ou desliga, agrupado por setor, com credenciais criptografadas e registro de auditoria.

| Setor | Exemplos de conectores | Quando |
| --- | --- | --- |
| Geral | Armazenamento de arquivos, calendário, mensageria, e-mail | Depois do primeiro conector |
| Marketing | mLabs, Canva, redes sociais, analytics e anúncios | Primeiro |
| Outras áreas | Definidos com cada área | Sob demanda |

## Próximos passos sugeridos

1. Confirmar se a empresa já assina a mLabs e quantas marcas.
2. Prova de conceito do MCP com uma conta: somente **Consultar**.
3. Conector: ligar um card a uma tarefa da mLabs e mostrar o status.
4. Depois: criar a tarefa na mLabs a partir do card, com confirmação da pessoa.
5. Em paralelo, decidir o HTTPS do servidor.

## Fontes

- [Planos da mLabs](https://www.mlabs.com.br/planos/) e [o que vem no plano](https://www.mlabs.com.br/blog/mlabs-planos/)
- [Gerenciar tarefas pela IA (MCP)](https://ajuda.mlabs.com.br/pt-BR/articles/18949169-como-gerenciar-tarefas-pela-sua-ia-favorita)
- [Usuários convidados e permissões](https://ajuda.mlabs.com.br/pt-BR/articles/8750474-como-adicionar-usuarios-convidados-em-uma-conta-mlabs)
- [Avaliações no B2B Stack](https://www.b2bstack.com.br/product/mlabs/avaliacoes) e [Reclame Aqui](https://www.reclameaqui.com.br/empresa/mlabs_184276/lista-reclamacoes)
