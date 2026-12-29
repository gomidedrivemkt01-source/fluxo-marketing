# Departamentos

Menu **Departamentos** (abre com o mouse ou clique). Marketing já vem criado.

## Acesso

- O administrador cria departamentos e escolhe as pessoas em **Departamentos > Gerenciar departamentos**.
- Administradores veem todos. As demais pessoas, inclusive coordenadores, só os departamentos em que foram marcadas. Depois de instalar, marque a equipe de Marketing.
- Papéis: **Responsável** (edita e aprova), **Equipe** (cria, edita, envia e marca como publicada), **Aprovador** (aprova ou pede ajustes). Perfil Visualizador só lê.
- O recorte vale para a área do departamento. Cards, calendário de prazos e relatórios continuam como antes.

## Marketing

Calendário de conteúdo, Publicações, Aprovações e Marcas. Nada é publicado automaticamente nas redes: a situação "Publicada" é marcada pela pessoa.

**Avisos.** Ao enviar para aprovação, quem aprova no departamento vê o aviso no sino e recebe e-mail; sem aprovador marcado, os administradores. Ajustes pedidos e aprovação avisam quem criou. O sino mostra o que ainda está pendente e segue a opção "aprovações" dos alertas. O e-mail só sai com SMTP configurado e `APP_EMAIL_SCHEDULER_ENABLED` ligado (desligado na prévia local).

**Duplicar** cria um rascunho sem data, com os mesmos textos, redes, etiquetas e mídias; troque a marca ou a data na cópia.

Mídias vêm dos anexos do card vinculado. Quem acessa o card continua vendo esses anexos.

## Marcas

Para cada empresa do cadastro: redes, assinatura de legenda e etiquetas. Numa publicação nova, escolher a marca preenche esses campos; o que a pessoa já digitou é mantido. Em publicação salva, trocar a marca troca a assinatura, não as redes. Edita quem é Responsável ou Equipe.

## Alertas de limite

Aparecem abaixo da prévia e não bloqueiam. Vídeo não tem duração nem proporção conferidas, porque o sistema não lê esses dados.

| Regra | Origem |
|---|---|
| Instagram: carrossel até 20, 30 hashtags, 20 menções, imagem JPEG até 8 MB, vídeo até 300 MB (story 100 MB) | https://developers.facebook.com/documentation/instagram-platform/instagram-graph-api/reference/ig-user/media |
| Threads: carrossel até 20, imagem até 8 MB, 5 links, 500 caracteres | https://developers.facebook.com/docs/threads/posts |
| TikTok: 35 fotos de até 20 MB, legenda até 4.000 | https://developers.tiktok.com/doc/content-posting-api-media-requirements |
| Story com uma mídia; Facebook: imagem de story até 4 MB; o que o agendamento do Instagram não leva | Ajuda da mLabs, fontes 28 a 30 do estudo |

Os números do Instagram são os da API; no aplicativo podem ser diferentes. Limites de X e LinkedIn (além do tamanho da legenda, já usado) não foram confirmados em fonte oficial.

## Técnico

- Migration `0030_departments`: `departments`, `department_members`, `content_posts`, `content_post_events`.
- Migration `0031_content_brands`: `content_brands` e a aba Marcas no Marketing.
- API `/api/v1/departments` (`backend/app/api/departments.py`); toda rota de publicação passa por `member_access`.
- Telas em `frontend/src/features/departments/`.
- Mapa do que vem da mLabs: `docs/estudos/2026-12-28_departamentos-marketing/marketing-mlabs-por-aba.md`.
