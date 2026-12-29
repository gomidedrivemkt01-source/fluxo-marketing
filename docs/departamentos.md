# Departamentos

Menu **Departamentos** (abre com o mouse ou clique). Marketing já vem criado.

## Acesso

- O administrador cria departamentos e escolhe as pessoas em **Departamentos > Gerenciar departamentos**.
- Administradores veem todos. As demais pessoas, inclusive coordenadores, só os departamentos em que foram marcadas. Depois de instalar, marque a equipe de Marketing.
- Papéis: **Responsável** (edita e aprova), **Equipe** (cria, edita, envia e marca como publicada), **Aprovador** (aprova ou pede ajustes). Perfil Visualizador só lê.
- O recorte vale para a área do departamento. Cards, calendário de prazos e relatórios continuam como antes.

## Marketing

Calendário de conteúdo, Publicações e Aprovações. Nada é publicado automaticamente nas redes: a situação "Publicada" é marcada pela pessoa.

**Avisos.** Ao enviar para aprovação, quem aprova no departamento vê o aviso no sino e recebe e-mail; sem aprovador marcado, os administradores. Ajustes pedidos e aprovação avisam quem criou. O sino mostra o que ainda está pendente e segue a opção "aprovações" dos alertas. O e-mail só sai com SMTP configurado e `APP_EMAIL_SCHEDULER_ENABLED` ligado (desligado na prévia local).

**Duplicar** cria um rascunho sem data, com os mesmos textos, redes, etiquetas e mídias; troque a marca ou a data na cópia.

Mídias vêm dos anexos do card vinculado. Quem acessa o card continua vendo esses anexos.

## Técnico

- Migration `0030_departments`: `departments`, `department_members`, `content_posts`, `content_post_events`.
- API `/api/v1/departments` (`backend/app/api/departments.py`); toda rota de publicação passa por `member_access`.
- Telas em `frontend/src/features/departments/`.
- Mapa do que vem da mLabs: `docs/estudos/2026-12-28_departamentos-marketing/marketing-mlabs-por-aba.md`.
