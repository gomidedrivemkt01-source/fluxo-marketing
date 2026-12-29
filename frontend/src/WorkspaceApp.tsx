import { type CSSProperties, FormEvent, lazy, Suspense, useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { api, AUTH_EXPIRED_EVENT, messageFrom, type Session } from "./api";
import { useCardDrop } from "./features/files/useCardDrop";
import { createClientId } from "./clientId";
import { ChatGPTConnection } from "./features/integrations/ChatGPTConnection";
import filterActionIcon from "./assets/actions/filter.svg";
import assistantIcon from "./assets/views/chat.svg";
import galleryViewIcon from "./assets/views/gallery.svg";
import { MasonryGallery } from "./features/gallery/MasonryGallery";
import accessIcon from "./assets/navigation/access.svg";
import calendarIcon from "./assets/navigation/calendar.svg";
import categoriesIcon from "./assets/navigation/categories.svg";
import companiesIcon from "./assets/navigation/companies.svg";
import dailyIcon from "./assets/navigation/daily.svg";
import demandsIcon from "./assets/navigation/demands.svg";
import homeIcon from "./assets/navigation/home.svg";
import myWorkIcon from "./assets/navigation/my-work.svg";
import reportsIcon from "./assets/navigation/reports.svg";
import settingsIcon from "./assets/navigation/settings.svg";
import teamIcon from "./assets/navigation/team.svg";
import workflowIcon from "./assets/navigation/workflow.svg";
import kanbanViewIcon from "./assets/views/kanban.svg";
import listViewIcon from "./assets/views/list.svg";
import allFocusIcon from "./assets/focus/all.svg";
import inboxFocusIcon from "./assets/focus/inbox.svg";
import todayFocusIcon from "./assets/focus/today.svg";
import upcomingFocusIcon from "./assets/focus/upcoming.svg";
import overdueFocusIcon from "./assets/focus/overdue.svg";
import waitingFocusIcon from "./assets/focus/waiting.svg";
import delegatedFocusIcon from "./assets/focus/delegated.svg";
import playActionIcon from "./assets/actions/play.svg";
import { ActionIcon } from "./components/ActionIcon";
import { focusCounts, matchesFocus, type FocusView } from "./features/focus/focus";
import { buildSavedView, type SavedView, type SavedViewFilters } from "./features/focus/savedViews";
import { ValidatedForm } from "./components/ValidatedForm";
import { ActionMenu } from "./components/ActionMenu";
import { useViewState } from "./features/focus/viewState";
import type { Department } from "./features/departments/model";
import { demandCategoryOptions, matchesDemandCategory } from "./features/focus/categoryFilter";
import { WarningReview } from "./components/WarningReview";
import { GlobalTimer } from "./features/time/GlobalTimer";
import { WorkspaceHeader, type NavigationGroup } from "./components/WorkspaceHeader";
import type { NotificationInbox } from "./features/notifications/types";
import "./workspace.css";

const loadActivityPanel = () => import("./features/collaboration/ActivityPanel").then((module) => ({ default: module.ActivityPanel }));
const loadFilesPanel = () => import("./features/files/FilesPanel").then((module) => ({ default: module.FilesPanel }));
const loadTimePanel = () => import("./features/time/TimePanel").then((module) => ({ default: module.TimePanel }));
const loadCalendarRoute = () => import("./pages/CalendarPage");
const loadReportsRoute = () => import("./pages/ReportsPage");
const loadWorkflowRoute = () => import("./pages/WorkflowPage");
const loadGovernanceSettingsRoute = () => import("./features/governance/GovernanceSettings").then((module) => ({ default: module.GovernanceSettings }));
const ActivityPanel = lazy(loadActivityPanel);
const AssistantBubble = lazy(() => import("./features/assistant/AssistantBubble"));
const AssistantPage = lazy(() => import("./features/assistant/AssistantPage"));
const EmailSettingsPage = lazy(() => import("./features/emails/EmailSettingsPage"));
const DepartmentPage = lazy(() => import("./features/departments/DepartmentPage"));
const DepartmentSettingsPage = lazy(() => import("./features/departments/DepartmentSettingsPage"));
const FilesPanel = lazy(loadFilesPanel);
const TimePanel = lazy(loadTimePanel);
const BulkDemandsRoute = lazy(() => import("./pages/BulkDemandsPage"));
const CalendarRoute = lazy(loadCalendarRoute);
const OverviewRoute = lazy(() => import("./pages/OverviewPage"));
const ReportsRoute = lazy(loadReportsRoute);
const WorkflowRoute = lazy(loadWorkflowRoute);
const TeamRoute = lazy(() => import("./pages/TeamPage"));
const RemovedAccessList = lazy(() => import("./features/management/ManagementDialogs").then((module) => ({ default: module.RemovedAccessList })));
const GovernanceSettingsRoute = lazy(loadGovernanceSettingsRoute);

export type Company = { id: string; name: string; shortName: string; code: string; color: string; description: string | null; active: boolean; revision: number };
export type Category = { id: string; name: string; code: string; color: string; defaultWorkflowId: string | null; active: boolean; revision: number };
type User = { id: string; profileId: string; name: string; email: string; state: string; role: string | null; revision: number; avatarUrl: string | null };
export type Person = { id: string; name: string; avatarUrl: string | null };
export type Workflow = { id: string; name: string; code: string; description: string | null; isDefault: boolean; lifecycleState: "DRAFT" | "PUBLISHED" | "RETIRED"; timeBasis: "ELAPSED" | "BUSINESS"; publishedAt: string | null; active: boolean; revision: number };
export type WorkflowStage = { id: string; workflowId: string | null; name: string; code: string; color: string; position: number; defaultAssigneeId: string | null; ownerRoleId: string | null; fallbackUserId: string | null; expectedDurationHours: number | null; slaHours: number | null; acceptanceRule: string | null; conditionRule: Record<string, unknown>; active: boolean; revision: number };
export type JobRole = { id: string; code: string; name: string; description: string | null; active: boolean; revision: number };
export type JobRoleAssignment = { id: string; roleId: string; profileId: string; profileName: string; priority: number; isFallback: boolean; active: boolean };
export type WorkflowBlueprintPreview = { blueprint: string; categories: number; stages: number; categoryFields: number; matchedCategories: string[]; missingCategories: string[]; existingWorkflows: Record<string, string>; safeToApply: boolean; workflowsCreated?: number; stagesCreated?: number; checklistsCreated?: number; briefingVersionsCreated?: number; roleAssignmentsCreated?: number; workflowsPublished?: number; bindingsCreated?: number; briefingVersionsPublished?: number; rolesWithoutPeople?: string[]; existingCardsMigrated?: number };
type BriefingFieldTemplate = { id: string; label: string; key: string; helpText: string | null; fieldType: "text" | "long_text" | "number" | "date" | "select"; options: string[]; required: boolean; position: number; active: boolean; revision: number };
export type ChecklistTemplateItem = { id: string; title: string; description: string | null; position: number; required: boolean; active: boolean; revision: number };
type DemandBriefing = { categoryId: string | null; categoryName: string | null; fields: (BriefingFieldTemplate & { value: string | null })[] };
type DemandChecklist = { stageId: string | null; stageName: string | null; completed: number; total: number; items: { id: string; title: string; description: string | null; position: number; required: boolean; completed: boolean; completedByName: string | null; completedAt: string | null; source: "template" | "custom" }[] };
type DemandTimelineStage = { id: string; name: string; code: string; color: string; position: number; state: "completed" | "current" | "upcoming" | "skipped"; enteredAt: string | null; leftAt: string | null; deadlineAt: string | null; forecastAt: string | null; risk: "none" | "overdue" | "at_risk" | "on_track" | "unscheduled"; revision: number; expectedDurationHours: number | null; assigneeId: string | null; assigneeName: string | null; assigneeAvatarUrl: string | null };
type DemandTimeline = { workflowId: string; workflowName: string; version: number; stages: DemandTimelineStage[] };
type PersonalColumn = { id: string; name: string; color: string };
type InterfaceColors = { sidebar: string; background: string; surface: string; text: string; primary: string; accent: string; highlight: string };
type InterfaceTheme = { id: string; name: string; colors: InterfaceColors };
type ViewPreferences = { demandView: "kanban" | "gallery" | "list"; showEmptyStages: boolean; stageOrder: string[]; focusView: FocusView; savedViews: SavedView[]; personalColumns: PersonalColumn[]; personalPlacements: Record<string, string>; activeThemeId: string; themeProfiles: InterfaceTheme[] };
type PreferenceSaveResult = { ok: true } | { ok: false; message: string };

type DemandDetailTab = "overview" | "briefing" | "checklist" | "workflow" | "activity" | "time";
export type Demand = {
  id: string;
  publicId: string;
  title: string;
  description: string | null;
  primaryCompanyId: string | null;
  companyName: string | null;
  companyColor: string | null;
  categoryId: string | null;
  categoryName: string | null;
  categoryColor: string | null;
  status: string;
  priority: string;
  deadlineAt: string | null;
  forecastAt: string | null;
  expectedEffortMinutes: number | null;
  coverImageUrl: string | null;
  assigneeId: string | null;
  assigneeName: string | null;
  assigneeAvatarUrl: string | null;
  createdById: string;
  createdByName: string;
  stageId: string | null;
  stageName: string | null;
  stageCode: string | null;
  stageColor: string | null;
  stagePosition: number | null;
  workflowId: string | null;
  workflowName: string | null;
  workflowVersion: number | null;
  revision: number;
  createdAt: string;
};
type Profile = { profileId: string; name: string; email: string; timezone: string; role: string | null; revision: number; avatarUrl: string | null; preferences: ViewPreferences };
type WorkspacePageData = { companies?: Company[] | null; categories?: Category[] | null; workflows?: Workflow[] | null; stages?: WorkflowStage[] | null; people?: Person[] | null; demands?: Demand[] | null; profile: Profile };
type WorkspacePage = "overview" | "my-work" | "demands" | "calendar" | "bulk-demands" | "companies" | "team" | "reports" | "intelligence" | "workflows" | "categories" | "users" | "settings" | "profile" | "assistant" | "emails" | "departments" | "department-settings";
type DailyProposal = { proposalId: string; type: string; payload: Record<string, unknown> };
type DailyItem = {
  id: string;
  ordinal: number;
  itemId: string;
  titleHint: string;
  companyHint: string | null;
  cardIdHint: string | null;
  summary: string;
  sourceExcerpt: string;
  proposals: DailyProposal[];
  action: "pending" | "map" | "create" | "ignore";
  targetDemandId: string | null;
  targetPublicId: string | null;
  targetTitle: string | null;
  newDemandTitle: string | null;
  note: string | null;
};
type DailyImport = {
  id: string;
  filename: string;
  batchId: string;
  sourceDate: string;
  sourceLabel: string;
  state: string;
  totalItems: number;
  reviewedItems: number;
  items: DailyItem[];
};
export type ReportBreakdown = { id: string; label: string; color: string | null; count: number; overdue: number; totalMinutes: number };
export type ReportTrendPoint = { date: string; created: number; completed: number; trackedMinutes: number };
export type ReportCapacity = { profileId: string; profileName: string; activeDemands: number; expectedMinutes: number; trackedMinutes: number };
export type ReportStagePerformance = { stageId: string; stageName: string; color: string; visits: number; averageHours: number; totalHours: number; slaHours: number | null; withinSla: number; breachedSla: number; slaRate: number | null; returns: number };
export type OperationalReport = {
  periodDays: number;
  periodStartedAt: string;
  periodEndedAt: string;
  generatedAt: string;
  scope: "team" | "person";
  scopeProfileId: string | null;
  scopeProfileName: string | null;
  canViewTeam: boolean;
  summary: { totalDemands: number; createdInPeriod: number; completedDemands: number; overdue: number; dueSoon: number; blocked: number; unassigned: number; urgent: number; trackedMinutes: number; expectedMinutes: number };
  byStatus: ReportBreakdown[];
  byCompany: ReportBreakdown[];
  byCategory: ReportBreakdown[];
  byAssignee: ReportBreakdown[];
  byStage: ReportBreakdown[];
  trendGranularity: "day" | "week" | "month";
  trend: ReportTrendPoint[];
  capacity: ReportCapacity[];
  stagePerformance: ReportStagePerformance[];
  attention: { id: string; publicId: string; title: string; companyName: string | null; assigneeName: string | null; stageName: string | null; status: string; priority: string; deadlineAt: string | null; reasons: string[] }[];
};
type MappingChoice = "map" | "create" | "ignore";

const statusNames: Record<string, string> = {
  WAITING_EXECUTION: "Aguardando execução",
  IN_PROGRESS: "Em andamento",
  WAITING_INFORMATION: "Aguardando informação",
  WAITING_APPROVAL: "Aguardando aprovação",
  BLOCKED: "Bloqueada",
  SCHEDULED: "Agendada",
  COMPLETED: "Concluída",
};

const proposalNames: Record<string, string> = {
  ADD_COMMENT: "Adicionar comentário",
  SET_FORECAST: "Atualizar previsão",
  SET_DEADLINE: "Atualizar prazo",
  SET_STATUS: "Atualizar situação",
  SUGGEST_ASSIGNEE: "Sugerir responsável",
  SUGGEST_STAGE: "Sugerir etapa",
};

const roleNames: Record<string, string> = {
  admin: "Administrador",
  coordinator: "Coordenador",
  collaborator: "Colaborador",
  viewer: "Visualizador",
};

const builtInThemes: InterfaceTheme[] = [
  { id: "platform-default", name: "Padrão Fluxo", colors: { sidebar: "#0A1F2F", background: "#EDF2F4", surface: "#FFFFFF", text: "#0A1F2F", primary: "#087F76", accent: "#37C8B7", highlight: "#EE9B4B" } },
  { id: "builtin-ocean", name: "Oceano Executivo", colors: { sidebar: "#071D38", background: "#EAF2F8", surface: "#FFFFFF", text: "#102A43", primary: "#2563EB", accent: "#38BDF8", highlight: "#F59E0B" } },
  { id: "builtin-forest", name: "Floresta Serena", colors: { sidebar: "#102A23", background: "#EEF5F1", surface: "#FBFEFC", text: "#16352C", primary: "#217A5B", accent: "#62C6A0", highlight: "#D89A3D" } },
  { id: "builtin-terracotta", name: "Terracota Editorial", colors: { sidebar: "#3A211F", background: "#F8EFEA", surface: "#FFFDFC", text: "#3D2926", primary: "#B9563F", accent: "#E88A6F", highlight: "#D6A33C" } },
  { id: "builtin-violet", name: "Violeta Noturno", colors: { sidebar: "#12101E", background: "#1B1925", surface: "#272433", text: "#F4F0FA", primary: "#9B7ED9", accent: "#C7A7FF", highlight: "#F0A45D" } },
  { id: "builtin-graphite", name: "Grafite Minimalista", colors: { sidebar: "#121416", background: "#1C2023", surface: "#272C30", text: "#EEF2F3", primary: "#68C0B3", accent: "#9DD9D0", highlight: "#E6A35C" } },
];
const platformTheme = builtInThemes[0]!;

function contrastColor(hex: string): string {
  const value = hex.replace("#", "");
  const channels = [0, 2, 4].map((index) => {
    const channel = Number.parseInt(value.slice(index, index + 2), 16) / 255;
    return channel <= .03928 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4;
  });
  const luminance = channels[0]! * .2126 + channels[1]! * .7152 + channels[2]! * .0722;
  const darkLuminance = .012;
  return 1.05 / (luminance + .05) >= (luminance + .05) / (darkLuminance + .05) ? "#FFFFFF" : "#10202A";
}

function selectedTheme(preferences: ViewPreferences | undefined): InterfaceTheme {
  return builtInThemes.find((theme) => theme.id === preferences?.activeThemeId)
    ?? preferences?.themeProfiles.find((theme) => theme.id === preferences.activeThemeId)
    ?? platformTheme;
}

function themeStyle(preferences: ViewPreferences | undefined): CSSProperties {
  const selected = selectedTheme(preferences);
  return {
    "--sidebar": selected.colors.sidebar,
    "--app-bg": selected.colors.background,
    "--surface": selected.colors.surface,
    "--ink": selected.colors.text,
    "--ink-soft": `color-mix(in srgb, ${selected.colors.sidebar} 78%, ${selected.colors.accent})`,
    "--teal-dark": selected.colors.primary,
    "--teal": selected.colors.accent,
    "--orange": selected.colors.highlight,
    "--on-highlight": contrastColor(selected.colors.highlight),
    "--line": `color-mix(in srgb, ${selected.colors.text} 15%, ${selected.colors.surface})`,
    "--line-strong": `color-mix(in srgb, ${selected.colors.text} 25%, ${selected.colors.surface})`,
    "--muted": `color-mix(in srgb, ${selected.colors.text} 62%, ${selected.colors.surface})`,
    "--subtle": `color-mix(in srgb, ${selected.colors.text} 44%, ${selected.colors.surface})`,
    "--surface-soft": `color-mix(in srgb, ${selected.colors.surface} 88%, ${selected.colors.background})`,
    "--surface-muted": `color-mix(in srgb, ${selected.colors.surface} 72%, ${selected.colors.background})`,
    "--surface-hover": `color-mix(in srgb, ${selected.colors.accent} 10%, ${selected.colors.surface})`,
    "--on-primary": contrastColor(selected.colors.primary),
    "--on-sidebar": contrastColor(selected.colors.sidebar),
    "--sidebar-muted": `color-mix(in srgb, ${contrastColor(selected.colors.sidebar)} 62%, ${selected.colors.sidebar})`,
    "--shadow-color": `color-mix(in srgb, ${selected.colors.text} 18%, transparent)`,
  } as CSSProperties;
}

const focusOptions: { id: FocusView; label: string; icon: string }[] = [
  { id: "all", label: "Todos", icon: allFocusIcon },
  { id: "inbox", label: "Inbox", icon: inboxFocusIcon },
  { id: "today", label: "Hoje", icon: todayFocusIcon },
  { id: "upcoming", label: "Próximos", icon: upcomingFocusIcon },
  { id: "overdue", label: "Atrasadas", icon: overdueFocusIcon },
  { id: "waiting", label: "Aguardando", icon: waitingFocusIcon },
  { id: "delegated", label: "Delegadas", icon: delegatedFocusIcon },
];

function quickDeadline(schedule: string): string | null {
  if (schedule === "none") return null;
  const deadline = new Date();
  if (schedule === "tomorrow") deadline.setDate(deadline.getDate() + 1);
  deadline.setHours(17, 0, 0, 0);
  return deadline.toISOString();
}

function Brand() {
  return (
    <div className="brand" aria-label="Fluxo Marketing">
      <span className="brand-mark" aria-hidden="true"><i /><i /><b /></span>
      <span><strong>Fluxo</strong><small>Marketing</small></span>
    </div>
  );
}

function Field({ label, ...props }: React.InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  return <label className="field"><span>{label}</span><input {...props} /></label>;
}

function PasswordField({ label, ...props }: Omit<React.InputHTMLAttributes<HTMLInputElement>, "type"> & { label: string }) {
  const [visible, setVisible] = useState(false);
  return <label className="field"><span>{label}</span><span className="password-input"><input {...props} type={visible ? "text" : "password"} /><button type="button" onClick={() => setVisible((value) => !value)} aria-label={visible ? "Ocultar senha" : "Mostrar senha"} title={visible ? "Ocultar senha" : "Mostrar senha"}>{visible ? "◉" : "◎"}</button></span></label>;
}

function Notice({ kind = "error", children }: { kind?: "error" | "success"; children: React.ReactNode }) {
  return <div className={`notice ${kind}`} role={kind === "error" ? "alert" : "status"}>{children}</div>;
}

function proposalValue(proposal: DailyProposal): string {
  const raw = proposal.payload.value ?? proposal.payload.text ?? proposal.payload.hint;
  if (proposal.type === "SET_STATUS" && typeof raw === "string") return statusNames[raw] ?? raw;
  if ((proposal.type === "SET_FORECAST" || proposal.type === "SET_DEADLINE") && typeof raw === "string") {
    const value = new Date(raw);
    return Number.isNaN(value.getTime()) ? raw : value.toLocaleString("pt-BR");
  }
  return typeof raw === "string" ? raw : JSON.stringify(raw);
}

function DailyImportModal({ demands, initialImport, onClose, onApplied }: { demands: Demand[]; initialImport?: DailyImport | null; onClose: () => void; onApplied: () => void }) {
  const [daily, setDaily] = useState<DailyImport | null>(initialImport ?? null);
  const [activeIndex, setActiveIndex] = useState(() => initialImport?.items.findIndex((item) => item.action === "pending") ?? 0);
  const [choice, setChoice] = useState<MappingChoice>("map");
  const [targetDemandId, setTargetDemandId] = useState("");
  const [newTitle, setNewTitle] = useState("");
  const [note, setNote] = useState("");
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<{ message: string; updated: number; created: number; ignored: number } | null>(null);
  const current = daily?.items[activeIndex];

  useEffect(() => {
    if (!current) return;
    const nextChoice: MappingChoice = current.action === "pending" ? "map" : current.action;
    setChoice(nextChoice);
    setTargetDemandId(current.targetDemandId ?? demands.find((demand) => demand.publicId === current.cardIdHint)?.id ?? "");
    setNewTitle(current.newDemandTitle ?? current.titleHint);
    setNote(current.note ?? "");
    setQuery("");
    setError("");
  }, [current?.id, current?.action, current?.targetDemandId, current?.newDemandTitle, current?.note, current?.titleHint, current?.cardIdHint, demands]);

  async function upload(file: File) {
    setBusy(true); setError("");
    try {
      const document = JSON.parse(await file.text()) as unknown;
      const created = await api<DailyImport>("/imports/dailys", { method: "POST", body: JSON.stringify({ filename: file.name, document }) });
      setDaily(created); setActiveIndex(0);
    } catch (caught) {
      if (caught instanceof SyntaxError) setError("O arquivo não contém um JSON válido.");
      else setError(messageFrom(caught));
    } finally { setBusy(false); }
  }

  async function saveChoice() {
    if (!daily || !current) return;
    if (choice === "map" && !targetDemandId) { setError("Escolha o card que receberá esta informação."); return; }
    if (choice === "create" && !newTitle.trim()) { setError("Informe o título do novo card."); return; }
    setBusy(true); setError("");
    try {
      const updated = await api<DailyImport>(`/imports/dailys/${daily.id}/items/${current.id}`, {
        method: "PUT",
        body: JSON.stringify({
          action: choice,
          targetDemandId: choice === "map" ? targetDemandId : null,
          newDemandTitle: choice === "create" ? newTitle.trim() : null,
          note: note.trim() || null,
        }),
      });
      setDaily(updated);
      const nextPending = updated.items.findIndex((item) => item.action === "pending");
      if (nextPending >= 0) setActiveIndex(nextPending);
    } catch (caught) { setError(messageFrom(caught)); } finally { setBusy(false); }
  }

  async function applyImport() {
    if (!daily) return;
    setBusy(true); setError("");
    try {
      setResult(await api(`/imports/dailys/${daily.id}/apply`, { method: "POST" }));
      onApplied();
    } catch (caught) { setError(messageFrom(caught)); } finally { setBusy(false); }
  }

  const filteredDemands = demands.filter((demand) => {
    const value = query.trim().toLocaleLowerCase("pt-BR");
    return !value || demand.title.toLocaleLowerCase("pt-BR").includes(value) || demand.publicId.toLocaleLowerCase("pt-BR").includes(value);
  });
  const complete = Boolean(daily && daily.reviewedItems === daily.totalItems);

  return <div className="modal-backdrop" role="presentation">
    <section className="daily-modal" role="dialog" aria-modal="true" aria-labelledby="daily-title">
      <header className="modal-head"><div><span className="eyebrow dark">Importação assistida</span><h2 id="daily-title">Revisar relatório de Daily</h2></div><button className="icon-button" onClick={onClose} aria-label="Fechar">×</button></header>
      {!daily ? <div className="upload-step">
        <div className="upload-icon">⇧</div><h3>Selecione o JSON analisado</h3><p>A plataforma valida a estrutura e abre cada demanda para você escolher o card. Nenhum card é alterado durante o upload.</p>
        {error && <Notice>{error}</Notice>}
        <label className={`file-button ${busy ? "disabled" : ""}`}>{busy ? "Validando arquivo…" : "Escolher arquivo JSON"}<input type="file" accept="application/json,.json" disabled={busy} onChange={(event) => { const file = event.currentTarget.files?.[0]; if (file) void upload(file); }} /></label>
        <small>Formato aceito: Daily Review 2.0, até 200 itens.</small>
      </div> : result ? <div className="apply-success">
        <span>✓</span><h3>Informações aplicadas</h3><p>{result.message}</p><div><b>{result.updated}<small>cards atualizados</small></b><b>{result.created}<small>cards criados</small></b><b>{result.ignored}<small>itens ignorados</small></b></div><button className="primary" onClick={onClose}>Concluir</button>
      </div> : current && <>
        <div className="review-progress"><div><strong>{daily.sourceLabel}</strong><small>{daily.filename}</small></div><div className="progress-copy"><span>{daily.reviewedItems} de {daily.totalItems} revisadas</span><i><b style={{ width: `${(daily.reviewedItems / daily.totalItems) * 100}%` }} /></i></div></div>
        <div className="review-layout">
          <article className="daily-context">
            <div className="item-number">Demanda {current.ordinal} de {daily.totalItems}</div>
            <h3>{current.titleHint}</h3>
            <div className="hint-row">{current.companyHint && <span>Empresa sugerida: <b>{current.companyHint}</b></span>}{current.cardIdHint && <span>Card citado: <b>{current.cardIdHint}</b></span>}</div>
            <div className="context-block"><label>Resumo identificado</label><p>{current.summary}</p></div>
            <details><summary>Ver trecho original do relatório</summary><p>{current.sourceExcerpt}</p></details>
            <div className="proposal-list"><label>Alterações propostas</label>{current.proposals.map((proposal) => <div key={proposal.proposalId}><span>→</span><p><strong>{proposalNames[proposal.type] ?? proposal.type}</strong><small>{proposalValue(proposal)}</small></p></div>)}</div>
          </article>
          <aside className="mapping-panel">
            <div><span className="eyebrow dark">Sua decisão</span><h3>Para onde vai esta informação?</h3><p>Escolha uma opção para liberar o próximo item.</p></div>
            {error && <Notice>{error}</Notice>}
            <div className="choice-tabs" role="group" aria-label="Destino da informação">
              <button className={choice === "map" ? "active" : ""} onClick={() => setChoice("map")}><span>1</span>Associar a card</button>
              <button className={choice === "create" ? "active" : ""} onClick={() => setChoice("create")}><span>2</span>Criar novo card</button>
              <button className={choice === "ignore" ? "active" : ""} onClick={() => setChoice("ignore")}><span>3</span>Ignorar item</button>
            </div>
            {choice === "map" && <div className="choice-content"><label className="field"><span>Buscar por ID ou título</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Ex.: DMD-2026 ou campanha" /></label><label className="field"><span>Card de destino</span><select value={targetDemandId} onChange={(event) => setTargetDemandId(event.target.value)}><option value="">Selecione um card</option>{filteredDemands.map((demand) => <option key={demand.id} value={demand.id}>{demand.publicId} — {demand.title}</option>)}</select></label>{demands.length === 0 && <p className="inline-help">Ainda não há cards. Selecione “Criar novo card”.</p>}</div>}
            {choice === "create" && <div className="choice-content"><label className="field"><span>Título do novo card</span><input value={newTitle} onChange={(event) => setNewTitle(event.target.value)} maxLength={300} /></label><p className="inline-help">O card será criado somente quando toda a importação for aplicada.</p></div>}
            {choice === "ignore" && <div className="choice-content ignore-copy"><strong>Este item não será enviado a nenhum card.</strong><p>Ele continuará registrado na importação para auditoria.</p></div>}
            <label className="field note-field"><span>Observação da associação <small>(opcional)</small></span><textarea value={note} onChange={(event) => setNote(event.target.value)} maxLength={2000} placeholder="Registre o motivo ou contexto desta decisão." /></label>
          </aside>
        </div>
        <footer className="modal-actions"><div><button className="secondary compact" disabled={activeIndex === 0 || busy} onClick={() => setActiveIndex((value) => Math.max(0, value - 1))}>Anterior</button><button className="secondary compact" disabled={activeIndex === daily.items.length - 1 || busy} onClick={() => setActiveIndex((value) => Math.min(daily.items.length - 1, value + 1))}>Próxima</button></div>{complete ? <button className="primary action-primary" disabled={busy} onClick={() => void applyImport()}>{busy ? "Aplicando…" : "Aplicar todas as informações"}</button> : <button className="primary action-primary" disabled={busy} onClick={() => void saveChoice()}>{busy ? "Salvando…" : current.action === "pending" ? "Confirmar e ir para a próxima" : "Salvar decisão"}</button>}</footer>
      </>}
    </section>
  </div>;
}

const priorityNames: Record<string, string> = { LOW: "Baixa", NORMAL: "Normal", HIGH: "Alta", URGENT: "Urgente" };

const pageTitles: Record<WorkspacePage, string> = {
  overview: "Visão geral",
  "my-work": "Meu trabalho",
  demands: "Demandas",
  calendar: "Calendário",
  "bulk-demands": "Demandas em massa",
  companies: "Empresas",
  team: "Equipe",
  reports: "Relatórios",
  intelligence: "Dailys e importações",
  workflows: "Workflows",
  categories: "Categorias e briefings",
  users: "Usuários e acessos",
  settings: "Configurações",
  profile: "Meu perfil",
  assistant: "Assistente",
  emails: "E-mails de aviso",
  departments: "Departamento",
  "department-settings": "Departamentos",
};

const workspacePages = Object.keys(pageTitles) as WorkspacePage[];
const workAreaPages = new Set<WorkspacePage>(["overview", "my-work", "demands", "calendar"]);

function pageFromLocation(): WorkspacePage {
  const legacyHash = window.location.hash.replace(/^#\/?/, "").split("/")[0] as WorkspacePage;
  if (workspacePages.includes(legacyHash)) return legacyHash;
  const pathPage = window.location.pathname.replace(/^\/+|\/+$/g, "").split("/")[0] as WorkspacePage;
  return workspacePages.includes(pathPage) ? pathPage : "overview";
}

function departmentFromLocation(): string {
  const [first, second] = window.location.pathname.replace(/^\/+|\/+$/g, "").split("/");
  return first === "departments" ? second ?? "" : "";
}

function pageUrl(page: WorkspacePage): string {
  if (page === "departments" && departmentFromLocation()) return window.location.pathname;
  const params = new URLSearchParams(window.location.search);
  params.delete("card");
  const query = params.toString();
  return `/${page}${query ? "?" + query : ""}`;
}

function preloadPageModule(page: WorkspacePage): void {
  if (page === "calendar") void loadCalendarRoute();
  else if (page === "reports") void loadReportsRoute();
  else if (page === "workflows") void loadWorkflowRoute();
  else if (page === "settings") void loadGovernanceSettingsRoute();
}

function dateLabel(value: string | null): string {
  if (!value) return "Sem prazo";
  return new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short", year: "numeric" }).format(new Date(value));
}

function AvatarView({ name, url, size = "normal" }: { name: string; url?: string | null; size?: "normal" | "large" }) {
  return <span className={`avatar avatar-${size}`}>{url ? <img src={url} alt="" loading="lazy" decoding="async" /> : name.charAt(0).toUpperCase()}</span>;
}

function CardCover({ demand, variant }: { demand: Demand; variant: "demand" | "work" }) {
  if (!demand.coverImageUrl) return null;
  return <span className={`card-cover ${variant}-card-cover`}><img src={demand.coverImageUrl} alt="" loading="lazy" decoding="async" fetchPriority="low" onError={(event) => { event.currentTarget.parentElement!.hidden = true; }} /></span>;
}

function DemandCard({ demand, onOpen }: { demand: Demand; onOpen: () => void }) {
  return <button className="demand-card" onClick={onOpen}>
    <CardCover demand={demand} variant="demand" />
    <span className="card-top"><span /><span className={`priority priority-${demand.priority.toLowerCase()}`}>{priorityNames[demand.priority] ?? demand.priority}</span></span>
    <span className="card-company">{demand.companyColor && <i style={{ background: demand.companyColor }} />}{demand.companyName ?? "Sem empresa"}</span>
    <strong>{demand.title}</strong>
    <span className="card-description">{demand.description || "Sem descrição adicionada."}</span>
    <span className="card-meta"><span className={`demand-status ${demand.status.toLowerCase()}`}>{statusNames[demand.status] ?? demand.status}</span><span className={demand.deadlineAt && new Date(demand.deadlineAt) < new Date() ? "overdue" : ""}>◷ {dateLabel(demand.deadlineAt)}</span></span>
    <span className="card-footer"><span>{demand.categoryColor && <i style={{ background: demand.categoryColor }} />}{demand.categoryName ?? "Sem categoria"}</span><span className="card-code">{demand.publicId}</span></span>
  </button>;
}

function WorkCard({ demand, canEdit, canTrack, onOpen, onTimerStart, dragging = false, onDragStart, onDragEnd }: { demand: Demand; canEdit: boolean; canTrack: boolean; onOpen: () => void; onTimerStart: () => void; dragging?: boolean; onDragStart?: (event: React.DragEvent<HTMLElement>) => void; onDragEnd?: () => void }) {
  const overdue = Boolean(demand.deadlineAt && new Date(demand.deadlineAt) < new Date() && demand.status !== "COMPLETED");
  return <article className={`work-card${dragging ? " dragging" : ""}`} draggable={canEdit} onDragStart={onDragStart} onDragEnd={onDragEnd}>
    {canTrack && <button className="work-card-timer" type="button" draggable={false} onPointerDown={(event) => event.stopPropagation()} onClick={(event) => { event.stopPropagation(); onTimerStart(); }} aria-label={`Iniciar timer de ${demand.title}`} title="Iniciar timer"><ActionIcon src={playActionIcon} /></button>}
    <button className="work-card-open" onClick={onOpen}>
      <CardCover demand={demand} variant="work" />
      <span className="work-card-heading"><span className="card-company" title={demand.companyName ?? "Sem empresa"}>{demand.companyColor && <i style={{ background: demand.companyColor }} />}<span>{demand.companyName ?? "Sem empresa"}</span></span><span className={`priority priority-${demand.priority.toLowerCase()}`}>{priorityNames[demand.priority] ?? demand.priority}</span></span>
      <strong>{demand.title}</strong>
      <span className="work-card-info"><span className={`demand-status ${demand.status.toLowerCase()}`}>{statusNames[demand.status] ?? demand.status}</span><span className={overdue ? "overdue" : ""}>◷ {dateLabel(demand.deadlineAt)}</span></span>
      <span className="work-card-footer"><span>{demand.assigneeName ? <><AvatarView name={demand.assigneeName} url={demand.assigneeAvatarUrl} />{demand.assigneeName}</> : "Sem responsável"}</span><span className="work-card-footer-meta"><span>{demand.categoryName ?? "Sem categoria"}</span><code>{demand.publicId}</code></span></span>
    </button>
  </article>;
}

function PersonalColumnsModal({ preferences, onClose, onSave }: { preferences: ViewPreferences; onClose: () => void; onSave: (preferences: ViewPreferences) => Promise<PreferenceSaveResult> }) {
  const [columns, setColumns] = useState(preferences.personalColumns);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [newColumnId, setNewColumnId] = useState("");
  const newColumnInput = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!newColumnId) return;
    newColumnInput.current?.focus();
    newColumnInput.current?.select();
    newColumnInput.current?.scrollIntoView({ block: "nearest" });
  }, [newColumnId]);
  function move(index: number, direction: -1 | 1) {
    const target = index + direction;
    if (target < 0 || target >= columns.length) return;
    const next = [...columns];
    [next[index], next[target]] = [next[target]!, next[index]!];
    setColumns(next);
  }
  function addColumn() {
    if (busy || columns.length >= 12) return;
    setError("");
    try {
      const column = { id: createClientId(), name: `Nova coluna ${columns.length + 1}`, color: "#64748B" };
      setColumns(items => [...items, column]);
      setNewColumnId(column.id);
    } catch (caught) { setError(messageFrom(caught)); }
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    if (!columns.length) { setError("Mantenha ao menos uma coluna."); return; }
    setBusy(true); setError("");
    const validIds = new Set(columns.map(column => column.id));
    const fallback = columns[0]!.id;
    try {
      const result = await onSave({ ...preferences, personalColumns: columns, personalPlacements: Object.fromEntries(Object.entries(preferences.personalPlacements).map(([demandId, columnId]) => [demandId, validIds.has(columnId) ? columnId : fallback])) });
      if (result.ok) onClose();
      else setError(result.message);
    } catch (caught) { setError(messageFrom(caught)); }
    finally { setBusy(false); }
  }
  return <div className="modal-backdrop"><section className="form-modal compact-modal personal-columns-modal" role="dialog" aria-modal="true" aria-label="Minhas colunas">
    <header className="modal-head"><div><span className="eyebrow dark">Área de trabalho pessoal</span><h2>Minhas colunas</h2></div><button className="icon-button" disabled={busy} onClick={onClose} aria-label="Fechar">×</button></header>
    <ValidatedForm className="modal-form" onSubmit={submit}>
      {error && <div role="alert"><Notice>{error}</Notice></div>}
      <p className="form-intro">Estas colunas organizam apenas a sua visão. O workflow compartilhado de cada demanda continua igual.</p>
      <p className="helper">{columns.length} de 12 colunas pessoais. As alterações são aplicadas ao salvar.</p>
      <div className="personal-column-editor">{columns.map((column, index) => <div key={column.id}>
        <input type="color" disabled={busy} name={`column-color-${column.id}`} value={column.color} onChange={event => setColumns(items => items.map(item => item.id === column.id ? { ...item, color: event.target.value } : item))} aria-label={`Cor da coluna ${index + 1}`} />
        <label className="visually-hidden" htmlFor={`personal-column-${column.id}`}>Nome da coluna {index + 1}</label>
        <input id={`personal-column-${column.id}`} ref={column.id === newColumnId ? newColumnInput : undefined} disabled={busy} name={`column-name-${column.id}`} aria-label={`Nome da coluna ${index + 1}`} value={column.name} minLength={2} maxLength={40} onChange={event => setColumns(items => items.map(item => item.id === column.id ? { ...item, name: event.target.value } : item))} required />
        <button type="button" disabled={busy || index === 0} onClick={() => move(index, -1)} aria-label={`Mover coluna ${index + 1} para cima`}>↑</button>
        <button type="button" disabled={busy || index === columns.length - 1} onClick={() => move(index, 1)} aria-label={`Mover coluna ${index + 1} para baixo`}>↓</button>
        <button type="button" disabled={busy || columns.length === 1} onClick={() => setColumns(items => items.filter(item => item.id !== column.id))} aria-label={`Excluir coluna ${index + 1}`}>×</button>
      </div>)}</div>
      <button className="secondary compact add-personal-column" type="button" disabled={busy || columns.length >= 12} onClick={addColumn}>+ Adicionar coluna</button>
      <footer className="form-actions"><button className="secondary compact" type="button" disabled={busy} onClick={onClose}>Cancelar</button><button className="primary action-primary" disabled={busy}>{busy ? "Salvando…" : "Salvar colunas"}</button></footer>
    </ValidatedForm>
  </section></div>;
}

function WorkBoard({ demands, stages, people, companies, categories, profile, mine, canEdit, onOpen, onPreferenceChange, onCalendar }: {
  demands: Demand[];
  stages: WorkflowStage[];
  people: Person[];
  companies: Company[];
  categories: Category[];
  profile: Profile | null;
  mine: boolean;
  canEdit: boolean;
  onOpen: (demand: Demand) => void;
  onPreferenceChange: (preferences: ViewPreferences) => Promise<PreferenceSaveResult>;
  onCalendar: () => void;
}) {
  const defaultColumns: PersonalColumn[] = [
    { id: "inbox", name: "Entrada", color: "#64748B" },
    { id: "planned", name: "Planejado", color: "#2563EB" },
    { id: "doing", name: "Em andamento", color: "#0F766E" },
    { id: "review", name: "Revisar", color: "#D97706" },
    { id: "done", name: "Concluído", color: "#15803D" },
  ];
  const [filters, setFilters] = useViewState(profile?.profileId ?? "", mine ? "my-work" : "demands", {
    query: "", status: "ALL", company: "ALL", category: "ALL", assignees: [] as string[], priority: "ALL", stage: "ALL",
  });
  const { query, status, company, category, assignees, priority, stage } = filters;
  const setQuery = (query: string) => setFilters((current) => ({ ...current, query }));
  const setStatus = (status: string) => setFilters((current) => ({ ...current, status }));
  const setCompany = (company: string) => setFilters((current) => ({ ...current, company }));
  const setCategory = (category: string) => setFilters((current) => ({ ...current, category }));
  const setPriority = (priority: string) => setFilters((current) => ({ ...current, priority }));
  const setStage = (stage: string) => setFilters((current) => ({ ...current, stage }));
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [showSaveView, setShowSaveView] = useState(false);
  const [showColumns, setShowColumns] = useState(false);
  const [draggedDemandId, setDraggedDemandId] = useState("");
  const [dragTargetId, setDragTargetId] = useState("");
  const [droppedColumnId, setDroppedColumnId] = useState("");
  const [visibleLimit, setVisibleLimit] = useState(48);
  const loadMoreRef = useRef<HTMLDivElement | null>(null);
  const preferences = profile?.preferences ?? {
    demandView: "kanban" as const,
    showEmptyStages: true,
    stageOrder: [],
    focusView: "all" as const,
    savedViews: [],
    personalColumns: defaultColumns,
    personalPlacements: {},
    activeThemeId: platformTheme.id,
    themeProfiles: [],
  };
  const counts = useMemo(() => profile ? focusCounts(demands, profile.profileId, profile.timezone) : null, [demands, profile]);
  const categoryOptions = useMemo(() => demandCategoryOptions(categories, demands), [categories, demands]);
  const categoryLabel = category === "ALL" ? "Todas as categorias" : category === "UNASSIGNED" ? "Sem categoria" : categoryOptions.find(([id]) => id === category)?.[1];
  const stageNames = useMemo(() => [...new Set(stages.filter((item) => item.active).map((item) => item.name))].sort((a, b) => a.localeCompare(b, "pt-BR")), [stages]);
  const visible = useMemo(() => demands.filter((demand) => {
    const needle = query.trim().toLocaleLowerCase("pt-BR");
    const matchesAssignee = !assignees.length
      || (assignees.includes("UNASSIGNED") && !demand.assigneeId)
      || Boolean(demand.assigneeId && assignees.includes(demand.assigneeId));
    return demand.status !== "COMPLETED" && (!mine || Boolean(profile && matchesFocus(demand, preferences.focusView, profile.profileId, profile.timezone)))
      && (status === "ALL" || demand.status === status)
      && (company === "ALL" || demand.primaryCompanyId === company)
      && matchesDemandCategory(demand.categoryId, category)
      && matchesAssignee
      && (priority === "ALL" || demand.priority === priority)
      && (stage === "ALL" || demand.stageName === stage)
      && (!needle || `${demand.publicId} ${demand.title} ${demand.companyName ?? ""} ${demand.assigneeName ?? ""}`.toLocaleLowerCase("pt-BR").includes(needle));
  }), [demands, mine, profile, preferences.focusView, status, company, category, assignees, priority, stage, query]);
  const personalColumns = preferences.personalColumns.length ? preferences.personalColumns : defaultColumns;
  const placements = preferences.personalPlacements;
  const currentFilters: SavedViewFilters = { query, companyId: company, categoryId: category, status, priority, focusView: preferences.focusView };
  const activeSavedId = stage === "ALL" ? preferences.savedViews.find((view) => view.query === query.trim() && view.companyId === company && (view.categoryId ?? "ALL") === category && view.status === status && view.priority === priority && view.focusView === preferences.focusView)?.id : undefined;
  const activeFilterCount = [company, category, status, priority, stage].filter((value) => value !== "ALL").length + assignees.length;
  const currentFocus = focusOptions.find((item) => item.id === preferences.focusView) ?? focusOptions[0]!;
  // One shared preference: "kanban" is the gallery on Demandas and the personal board on Meu trabalho.
  const galleryActive = mine ? preferences.demandView === "gallery" : preferences.demandView !== "list";
  const personalKanbanActive = mine && preferences.demandView === "kanban";

  useEffect(() => { setVisibleLimit(48); }, [query, status, company, category, assignees, priority, stage, mine, preferences.focusView]);
  useEffect(() => {
    if (!galleryActive || visibleLimit >= visible.length || !loadMoreRef.current) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) setVisibleLimit((limit) => Math.min(limit + 48, visible.length));
    }, { rootMargin: "700px 0px" });
    observer.observe(loadMoreRef.current);
    return () => observer.disconnect();
  }, [galleryActive, visible.length, visibleLimit]);

  function beginDrag(event: React.DragEvent<HTMLElement>, demandId: string) {
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", demandId);
    setDraggedDemandId(demandId);
  }
  function finishDrag() { setDraggedDemandId(""); setDragTargetId(""); }
  function celebrateDrop(columnId: string) {
    setDroppedColumnId(columnId);
    window.setTimeout(() => setDroppedColumnId((current) => current === columnId ? "" : current), 520);
  }
  function dropPersonal(event: React.DragEvent, columnId: string) {
    event.preventDefault();
    setDragTargetId("");
    setDraggedDemandId("");
    const demandId = event.dataTransfer.getData("text/plain");
    if (demandId) {
      onPreferenceChange({ ...preferences, personalPlacements: { ...preferences.personalPlacements, [demandId]: columnId } });
      celebrateDrop(columnId);
    }
  }
  function applySavedView(view: SavedView) {
    setQuery(view.query);
    setCompany(view.companyId);
    setCategory(view.categoryId ?? "ALL");
    setStatus(view.status);
    setPriority(view.priority);
    setStage("ALL");
    setFilters((current) => ({ ...current, assignees: [] }));
    onPreferenceChange({ ...preferences, focusView: view.focusView });
  }
  function clearFilters() {
    setQuery("");
    setCompany("ALL");
    setCategory("ALL");
    setStatus("ALL");
    setPriority("ALL");
    setStage("ALL");
    setFilters((current) => ({ ...current, assignees: [] }));
    if (mine) onPreferenceChange({ ...preferences, focusView: "all" });
  }
  function saveCurrentView(name: string) {
    if (preferences.savedViews.length >= 12) throw new Error("Você pode manter até 12 visões salvas.");
    if (preferences.savedViews.some((view) => view.name.toLocaleLowerCase("pt-BR") === name.trim().toLocaleLowerCase("pt-BR"))) throw new Error("Já existe uma visão com esse nome.");
    onPreferenceChange({ ...preferences, savedViews: [...preferences.savedViews, buildSavedView(createClientId(), name, currentFilters)] });
    setShowSaveView(false);
  }
  function removeSavedView(id: string) {
    onPreferenceChange({ ...preferences, savedViews: preferences.savedViews.filter((view) => view.id !== id) });
  }
  function toggleAssignee(id: string) {
    setFilters((current) => ({ ...current, assignees: current.assignees.includes(id) ? current.assignees.filter((value) => value !== id) : [...current.assignees, id] }));
  }
  function startTimer(demandId: string) {
    window.dispatchEvent(new CustomEvent("fluxo:timer-start-request", { detail: { demandId } }));
  }
  function closeViewMenu(event: React.MouseEvent<HTMLButtonElement>) {
    event.currentTarget.closest("details")?.removeAttribute("open");
  }

  const flatList = <div className="flat-demand-list">{visible.map((demand) => <button key={demand.id} onClick={() => onOpen(demand)}><span className="demand-id">{demand.publicId}</span><strong>{demand.title}</strong><span>{demand.assigneeName ?? "Sem responsável"}</span><span>{demand.stageName ?? "Sem etapa"}</span><span className={`priority priority-${demand.priority.toLowerCase()}`}>{priorityNames[demand.priority]}</span></button>)}</div>;
  const gallery = <><MasonryGallery className="demand-gallery">{visible.slice(0, visibleLimit).map((demand) => <WorkCard key={demand.id} demand={demand} canEdit={false} canTrack={canEdit} onOpen={() => onOpen(demand)} onTimerStart={() => startTimer(demand.id)} />)}</MasonryGallery>{visibleLimit < visible.length && <div className="gallery-load-sentinel" ref={loadMoreRef}><span>Exibindo {visibleLimit} de {visible.length}</span><button type="button" className="secondary compact" onClick={() => setVisibleLimit((limit) => Math.min(limit + 48, visible.length))}>Carregar mais demandas</button></div>}</>;
  const personalBoard = preferences.demandView === "kanban"
    ? <div className="kanban-board personal-kanban">{personalColumns.map((column) => {
      const items = visible.filter((demand) => (placements[demand.id] ?? personalColumns[0]?.id) === column.id);
      const animated = `${dragTargetId === column.id ? " drag-over" : ""}${droppedColumnId === column.id ? " drop-complete" : ""}`;
      return <section className={`kanban-column${animated}`} key={column.id} onDragEnter={() => { if (draggedDemandId) setDragTargetId(column.id); }} onDragOver={(event) => { event.preventDefault(); event.dataTransfer.dropEffect = "move"; }} onDrop={(event) => dropPersonal(event, column.id)}><header><span><i style={{ background: column.color }} />{column.name}</span><b>{items.length}</b></header><div>{items.map((demand) => <WorkCard key={demand.id} demand={demand} canEdit canTrack={canEdit} dragging={draggedDemandId === demand.id} onDragStart={(event) => beginDrag(event, demand.id)} onDragEnd={finishDrag} onOpen={() => onOpen(demand)} onTimerStart={() => startTimer(demand.id)} />)}{!items.length && <p className="column-empty">Solte uma demanda aqui</p>}</div></section>;
    })}</div>
    : <div className="grouped-list personal-list">{personalColumns.map((column) => {
      const items = visible.filter((demand) => (placements[demand.id] ?? personalColumns[0]?.id) === column.id);
      return <section key={column.id}><header><span><i style={{ background: column.color }} />{column.name}</span><b>{items.length}</b></header>{items.map((demand) => <button key={demand.id} onClick={() => onOpen(demand)}><span className="demand-id">{demand.publicId}</span><strong>{demand.title}</strong><span>{demand.companyName ?? "Sem empresa"}</span><span>{demand.stageName ?? "Sem etapa"}</span><span>{dateLabel(demand.deadlineAt)}</span><span className={`priority priority-${demand.priority.toLowerCase()}`}>{priorityNames[demand.priority]}</span></button>)}</section>;
    })}</div>;

  return <section className={`work-control${galleryActive ? " gallery-active" : ""}${personalKanbanActive ? " personal-kanban-active" : ""}`}>
    <div className="work-toolbar">
      {document.getElementById("workspace-heading") && createPortal(<div className="work-toolbar-heading"><strong>{mine ? `Área de trabalho · ${profile?.name ?? ""}` : "Controle de demandas"}</strong><span>{visible.length} {visible.length === 1 ? "demanda" : "demandas"}</span></div>, document.getElementById("workspace-heading")!)}
      <label className="work-search"><span aria-hidden="true">⌕</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar demanda, código, empresa ou pessoa" /></label>
      <div className="work-toolbar-actions">
        {mine && <label className="compact-focus"><span>Foco</span><select value={preferences.focusView} onChange={(event) => onPreferenceChange({ ...preferences, focusView: event.target.value as FocusView })}>{focusOptions.map((item) => <option value={item.id} key={item.id}>{item.label} · {counts?.[item.id] ?? 0}</option>)}</select><ThemeIcon src={currentFocus.icon} className="focus-icon" /></label>}
        <button className={`filter-toggle${filtersOpen ? " active" : ""}`} type="button" aria-expanded={filtersOpen} onClick={() => setFiltersOpen((open) => !open)}><ThemeIcon src={filterActionIcon} className="filter-icon" /> Filtros{activeFilterCount > 0 && <b>{activeFilterCount}</b>}</button>
        <details className="view-menu"><summary><ThemeIcon src={preferences.demandView === "list" ? listViewIcon : galleryActive ? galleryViewIcon : kanbanViewIcon} className="view-icon" /><span>{preferences.demandView === "list" ? "Lista" : galleryActive ? "Galeria" : "Kanban"}</span></summary><div>{mine && <button className={preferences.demandView === "kanban" ? "active" : ""} onClick={(event) => { onPreferenceChange({ ...preferences, demandView: "kanban" }); closeViewMenu(event); }}><ThemeIcon src={kanbanViewIcon} className="view-icon" />Kanban</button>}<button className={galleryActive ? "active" : ""} onClick={(event) => { if (!galleryActive) onPreferenceChange({ ...preferences, demandView: mine ? "gallery" : "kanban" }); closeViewMenu(event); }}><ThemeIcon src={galleryViewIcon} className="view-icon" />Galeria</button><button className={preferences.demandView === "list" ? "active" : ""} onClick={(event) => { onPreferenceChange({ ...preferences, demandView: "list" }); closeViewMenu(event); }}><ThemeIcon src={listViewIcon} className="view-icon" />Lista</button><button onClick={(event) => { closeViewMenu(event); onCalendar(); }}><ThemeIcon src={calendarIcon} className="view-icon" />Calendário</button>{mine && <button onClick={(event) => { closeViewMenu(event); setShowColumns(true); }}>⚙ Minhas colunas</button>}</div></details>
      </div>
    </div>
    {filtersOpen && <div className="work-filter-panel">
      <label><span>Empresa</span><select aria-label="Empresa" value={company} onChange={(event) => setCompany(event.target.value)}><option value="ALL">Todas</option>{companies.map((item) => <option value={item.id} key={item.id}>{item.shortName}</option>)}</select></label>
      <label><span>Categoria</span><select aria-label="Categoria" value={category} onChange={(event) => setCategory(event.target.value)}>
        <option value="ALL">Todas as categorias</option>
        <option value="UNASSIGNED">Sem categoria</option>
        {categoryOptions.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        {!categoryLabel && <option value={category}>Categoria indisponível</option>}
      </select></label>
      {!mine && <div className="assignee-options"><span>Responsáveis</span><div><label><input type="checkbox" checked={assignees.includes("UNASSIGNED")} onChange={() => toggleAssignee("UNASSIGNED")} /> Sem responsável</label>{people.map((person) => <label key={person.id}><input type="checkbox" checked={assignees.includes(person.id)} onChange={() => toggleAssignee(person.id)} /> {person.name}</label>)}</div></div>}
      <label><span>Situação</span><select aria-label="Situação" value={status} onChange={(event) => setStatus(event.target.value)}><option value="ALL">Todas</option>{Object.entries(statusNames).filter(([value]) => value !== "COMPLETED").map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></label>
      <label><span>Prioridade</span><select aria-label="Prioridade" value={priority} onChange={(event) => setPriority(event.target.value)}><option value="ALL">Todas</option>{Object.entries(priorityNames).map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></label>
      <label><span>Etapa</span><select aria-label="Etapa" value={stage} onChange={(event) => setStage(event.target.value)}><option value="ALL">Todas</option>{stageNames.map((name) => <option value={name} key={name}>{name}</option>)}</select></label>
      {mine && <div className="saved-views compact-saved-views"><div><strong>Visões salvas</strong><small>Filtros pessoais sincronizados</small></div><div className="saved-view-list">{preferences.savedViews.map((view) => <span className={`saved-view-chip ${activeSavedId === view.id ? "active" : ""}`} key={view.id}><button onClick={() => applySavedView(view)}>{view.name}</button><button onClick={() => removeSavedView(view.id)} aria-label={`Excluir visão ${view.name}`}>×</button></span>)}</div><button onClick={() => setShowSaveView(true)}>+ Salvar visão</button></div>}
      <div className="filter-panel-actions"><button type="button" onClick={clearFilters}>Limpar filtros</button><button type="button" onClick={() => setFiltersOpen(false)}>Aplicar</button></div>
    </div>}
    {personalKanbanActive && <div className="scope-note"><strong>Organização pessoal</strong><span>Mova os cards entre suas colunas sem alterar o workflow compartilhado.</span></div>}
    <div className="work-results">{!visible.length ? <div className="empty-state"><span>⌕</span><h3>Nenhuma demanda encontrada</h3><p>Ajuste os filtros para ampliar o resultado.</p></div> : galleryActive ? gallery : mine ? personalBoard : flatList}</div>
    {showSaveView && <SaveViewModal filters={currentFilters} categoryLabel={categoryLabel ?? "Categoria indisponível"} onClose={() => setShowSaveView(false)} onSave={saveCurrentView} />}
    {showColumns && <PersonalColumnsModal preferences={preferences} onClose={() => setShowColumns(false)} onSave={onPreferenceChange} />}
  </section>;
}
function toInputDate(value: string | null): string {
  if (!value) return "";
  const date = new Date(value);
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

function ThemeIcon({ src, className }: { src: string; className: string }) {
  return <span className={className} style={{ "--icon-source": `url("${src}")` } as CSSProperties} aria-hidden="true" />;
}

function NavIcon({ src }: { src: string }) {
  return <ThemeIcon src={src} className="nav-icon" />;
}

function SaveViewModal({ filters, categoryLabel, onClose, onSave }: { filters: SavedViewFilters; categoryLabel: string; onClose: () => void; onSave: (name: string) => void }) {
  const [error, setError] = useState("");
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError("");
    try { onSave(String(new FormData(event.currentTarget).get("name") ?? "")); }
    catch (caught) { setError(messageFrom(caught)); }
  }
  const focusLabel = focusOptions.find((item) => item.id === filters.focusView)?.label ?? "Todos";
  return <div className="modal-backdrop" role="presentation"><section className="form-modal compact-modal saved-view-modal" role="dialog" aria-modal="true" aria-labelledby="saved-view-title"><header className="modal-head"><div><span className="eyebrow dark">Preferência pessoal</span><h2 id="saved-view-title">Salvar visão</h2></div><button className="icon-button" onClick={onClose} aria-label="Fechar">×</button></header><ValidatedForm className="modal-form" onSubmit={submit}>{error && <Notice>{error}</Notice>}<Field label="Nome da visão" name="name" autoFocus minLength={2} maxLength={40} placeholder="Ex.: Urgentes de hoje" required /><div className="saved-view-summary"><strong>Filtros que serão lembrados</strong><span>Foco: {focusLabel}</span><span>Categoria · {categoryLabel}</span><span>Busca: {filters.query || "qualquer texto"}</span><span>Situação e prioridade: {statusNames[filters.status] ?? "todas"} · {priorityNames[filters.priority] ?? "todas"}</span></div><footer className="form-actions"><button className="secondary compact" type="button" onClick={onClose}>Cancelar</button><button className="primary action-primary">Salvar visão</button></footer></ValidatedForm></section></div>;
}

function ManualDemandModal({ companies, categories, workflows, people, stages, onClose, onCreated }: { companies: Company[]; categories: Category[]; workflows: Workflow[]; people: Person[]; stages: WorkflowStage[]; onClose: () => void; onCreated: (demand: Demand) => void }) {
  const initialWorkflow = workflows.find((item) => item.isDefault)?.id ?? workflows[0]?.id ?? "";
  const [workflowId, setWorkflowId] = useState(initialWorkflow);
  const [busy, setBusy] = useState(false); const [error, setError] = useState("");
  const workflowStages = stages.filter((stage) => stage.workflowId === workflowId && stage.active).sort((a, b) => a.position - b.position);
  function changeCategory(value: string) { const category = categories.find((item) => item.id === value); if (category?.defaultWorkflowId) setWorkflowId(category.defaultWorkflowId); }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError("");
    const data = new FormData(event.currentTarget); const deadline = String(data.get("deadlineAt") || "");
    try {
      const created = await api<Demand>("/demands", { method: "POST", body: JSON.stringify({ title: data.get("title"), description: data.get("description") || null, companyId: data.get("companyId") || null, categoryId: data.get("categoryId") || null, workflowId: data.get("workflowId") || null, assigneeId: data.get("assigneeId") || null, stageId: data.get("stageId") || null, priority: data.get("priority"), deadlineAt: deadline ? new Date(deadline).toISOString() : null }) });
      onCreated(created);
    } catch (caught) { setError(messageFrom(caught)); } finally { setBusy(false); }
  }
  return <div className="modal-backdrop" role="presentation"><section className="form-modal" role="dialog" aria-modal="true" aria-labelledby="new-demand-title"><header className="modal-head"><div><span className="eyebrow dark">Criação manual</span><h2 id="new-demand-title">Nova demanda</h2></div><button className="icon-button" onClick={onClose} aria-label="Fechar">×</button></header><ValidatedForm onSubmit={submit} className="modal-form"><p className="form-intro">A categoria sugere o workflow padrão. Você pode escolher outro fluxo somente para este card.</p>{error && <Notice>{error}</Notice>}<Field label="Título da demanda" name="title" maxLength={300} autoFocus placeholder="Ex.: Criar campanha de lançamento" required /><label className="field"><span>Descrição</span><textarea name="description" rows={4} maxLength={5000} placeholder="Contexto, objetivo e resultado esperado" /></label><div className="form-grid"><label className="field"><span>Empresa</span><select name="companyId"><option value="">Sem empresa definida</option>{companies.map((company) => <option key={company.id} value={company.id}>{company.name}</option>)}</select></label><label className="field"><span>Categoria</span><select name="categoryId" onChange={(event) => changeCategory(event.target.value)}><option value="">Sem categoria definida</option>{categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label></div><div className="form-grid"><label className="field"><span>Workflow</span><select name="workflowId" value={workflowId} onChange={(event) => setWorkflowId(event.target.value)} required>{workflows.map((workflow) => <option key={workflow.id} value={workflow.id}>{workflow.name}{workflow.isDefault ? " · padrão" : ""}</option>)}</select><small>O fluxo pode ser diferente do padrão da categoria neste card.</small></label><label className="field"><span>Etapa inicial</span><select name="stageId" key={workflowId} defaultValue={workflowStages[0]?.id ?? ""}><option value="">Sem etapa</option>{workflowStages.map((stage) => <option key={stage.id} value={stage.id}>{stage.name}</option>)}</select></label></div><div className="form-grid"><label className="field"><span>Responsável</span><select name="assigneeId"><option value="">Sem responsável</option>{people.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}</select></label><label className="field"><span>Prioridade</span><select name="priority" defaultValue="NORMAL"><option value="LOW">Baixa</option><option value="NORMAL">Normal</option><option value="HIGH">Alta</option><option value="URGENT">Urgente</option></select></label></div><Field label="Prazo" name="deadlineAt" type="datetime-local" /><footer className="form-actions"><button className="secondary compact" type="button" onClick={onClose}>Cancelar</button><button className="primary action-primary" disabled={busy}>{busy ? "Criando…" : "Criar demanda"}</button></footer></ValidatedForm></section></div>;
}
function QuickCaptureModal({ onClose, onCreate }: { onClose: () => void; onCreate: (title: string, deadlineAt: string | null) => Promise<void> }) {
  const [busy, setBusy] = useState(false); const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError("");
    const data = new FormData(event.currentTarget);
    try {
      await onCreate(String(data.get("title") ?? ""), quickDeadline(String(data.get("schedule") ?? "none")));
      onClose();
    } catch (caught) { setError(messageFrom(caught)); } finally { setBusy(false); }
  }
  return <div className="modal-backdrop quick-capture-backdrop" role="presentation" onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}><section className="form-modal quick-capture-modal" role="dialog" aria-modal="true" aria-labelledby="quick-capture-title"><header className="modal-head"><div><span className="eyebrow dark">Captura global · tecla Q</span><h2 id="quick-capture-title">Adicionar ao meu trabalho</h2></div><button className="icon-button" onClick={onClose} aria-label="Fechar">×</button></header><ValidatedForm className="modal-form" onSubmit={submit}>{error && <Notice>{error}</Notice>}<Field label="O que precisa ser feito?" name="title" autoFocus minLength={2} maxLength={300} placeholder="Digite o título da demanda" required /><label className="field"><span>Prazo rápido</span><select name="schedule"><option value="none">Sem prazo · enviar para Inbox</option><option value="today">Hoje · 17h</option><option value="tomorrow">Amanhã · 17h</option></select></label><p className="form-intro">A demanda será atribuída a você na primeira etapa do fluxo. Complete os demais campos no painel que abrir em seguida.</p><footer className="form-actions"><button className="secondary compact" type="button" onClick={onClose}>Cancelar</button><button className="primary action-primary" disabled={busy}>{busy ? "Adicionando…" : "+ Adicionar"}</button></footer></ValidatedForm></section></div>;
}

function TaskDrawer({ demand, companies, categories, people, stages, canEdit, canDelete, onClose, onOpenFull, onSaved, onRemoved }: {
  demand: Demand;
  companies: Company[];
  categories: Category[];
  people: Person[];
  stages: WorkflowStage[];
  canEdit: boolean;
  canDelete: boolean;
  onClose: () => void;
  onOpenFull: (tab: DemandDetailTab) => void;
  onSaved: (demand: Demand) => void;
  onRemoved: () => Promise<void>;
}) {
  const drop = useCardDrop(demand.id, canEdit, async () => { onSaved(await api<Demand>('/demands/' + demand.id)); });
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false); const [error, setError] = useState(""); const [success, setSuccess] = useState("");
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(""); setSuccess("");
    const data = new FormData(event.currentTarget); const deadline = String(data.get("deadlineAt") || "");
    try {
      const updated = await api<Demand>(`/demands/${demand.id}`, { method: "PUT", body: JSON.stringify({ title: data.get("title"), description: data.get("description") || null, companyId: data.get("companyId") || null, categoryId: data.get("categoryId") || null, assigneeId: data.get("assigneeId") || null, stageId: data.get("stageId") || demand.stageId, workflowId: demand.workflowId, priority: data.get("priority"), status: data.get("status"), deadlineAt: deadline ? new Date(deadline).toISOString() : null, expectedRevision: demand.revision }) });
      onSaved(updated); setEditing(false); setSuccess(updated.status === "COMPLETED" ? "Demanda concluída e arquivada." : "Alterações salvas.");
    } catch (caught) { setError(messageFrom(caught)); } finally { setBusy(false); }
  }
  async function removeDrawerDemand(mode: "archive" | "delete") {
    const message = mode === "archive" ? `Arquivar “${demand.title}”? Ela poderá ser restaurada nas Configurações.` : `Enviar “${demand.title}” para a lixeira recuperável?`;
    if (!window.confirm(message)) return;
    setBusy(true); setError("");
    try {
      if (mode === "archive") await api(`/demands/${demand.id}/archive`, { method: "POST", body: JSON.stringify({ expectedRevision: demand.revision }) });
      else await api(`/demands/${demand.id}?expectedRevision=${demand.revision}`, { method: "DELETE" });
      await onRemoved();
    } catch (caught) { setError(messageFrom(caught)); } finally { setBusy(false); }
  }
  return <aside className="task-drawer" {...drop.handlers}>
    {drop.feedback}
    <header><div><span className="demand-id">{demand.publicId}</span><h2 id="task-drawer-title">{demand.title}</h2></div><button className="icon-button" onClick={onClose} aria-label="Fechar">×</button></header>
    <div className="drawer-context"><span className="stage-badge" style={{ borderColor: demand.stageColor ?? undefined }}><i style={{ background: demand.stageColor ?? "#94a3b8" }} />{demand.stageName ?? "Sem etapa"}</span><small>Criada por {demand.createdByName}</small></div>
    <div className="drawer-shortcuts"><ActionMenu label="Opções do card" disabled={busy} items={[
      ...(canEdit ? [{ label: "Editar dados", onSelect: () => setEditing(true) }] : []),
      { label: "Comentários e histórico", onSelect: () => onOpenFull("activity") },
      { label: "Checklist", onSelect: () => onOpenFull("checklist") },
      { label: "Tempo registrado", onSelect: () => onOpenFull("time") },
      ...(canEdit ? [{ label: "Arquivar demanda", onSelect: () => void removeDrawerDemand("archive") }] : []),
      ...(canDelete ? [{ label: "Excluir demanda", danger: true, onSelect: () => void removeDrawerDemand("delete") }] : []),
    ]} /></div>
    <ValidatedForm className="drawer-form" onSubmit={save}>
      <div className="drawer-form-body">
        {error && <Notice>{error}</Notice>}{success && <Notice kind="success">{success}</Notice>}
        {editing ? <>        <Field label="Título" name="title" defaultValue={demand.title} required disabled={!canEdit} />
        <label className="field"><span>Situação</span><select name="status" defaultValue={demand.status} disabled={!canEdit}>{Object.entries(statusNames).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        <label className="field"><span>Descrição</span><textarea name="description" rows={5} defaultValue={demand.description ?? ""} disabled={!canEdit} /></label>
        <div className="form-grid"><label className="field"><span>Empresa</span><select name="companyId" defaultValue={demand.primaryCompanyId ?? ""} disabled={!canEdit}><option value="">Sem empresa</option>{companies.map((company) => <option key={company.id} value={company.id}>{company.name}</option>)}</select></label><label className="field"><span>Categoria</span><select name="categoryId" defaultValue={demand.categoryId ?? ""} disabled={!canEdit}><option value="">Sem categoria</option>{categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label></div>
        <div className="form-grid"><label className="field"><span>Responsável</span><select name="assigneeId" defaultValue={demand.assigneeId ?? ""} disabled={!canEdit}><option value="">Sem responsável</option>{people.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}</select></label><label className="field"><span>Etapa</span><select name="stageId" defaultValue={demand.stageId ?? ""} disabled={!canEdit}>{stages.map((stage) => <option key={stage.id} value={stage.id}>{stage.name}</option>)}</select></label></div>
        <div className="form-grid"><label className="field"><span>Prioridade</span><select name="priority" defaultValue={demand.priority} disabled={!canEdit}>{Object.entries(priorityNames).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label><Field label="Prazo" name="deadlineAt" type="datetime-local" defaultValue={demand.deadlineAt ? demand.deadlineAt.slice(0, 16) : ""} disabled={!canEdit} /></div></> : <section className="drawer-summary"><span className={`demand-status ${demand.status.toLowerCase()}`}>{statusNames[demand.status]}</span><p className="demand-description">{demand.description || "Nenhuma descrição adicionada."}</p><dl><div><dt>Empresa</dt><dd>{demand.companyName ?? "Sem empresa"}</dd></div><div><dt>Categoria</dt><dd>{demand.categoryName ?? "Sem categoria"}</dd></div><div><dt>Responsável</dt><dd>{demand.assigneeName ?? "Sem responsável"}</dd></div><div><dt>Prioridade</dt><dd>{priorityNames[demand.priority]}</dd></div><div><dt>Prazo final</dt><dd>{timelineDate(demand.deadlineAt)}</dd></div></dl></section>}
      </div>
      <footer><button className="secondary compact" type="button" onClick={() => onOpenFull("overview")}>Abrir card completo</button>{editing && <button type="button" className="secondary compact" onClick={() => setEditing(false)}>Cancelar</button>}{canEdit && editing && <button className="primary action-primary" disabled={busy}>{busy ? "Salvando…" : "Salvar"}</button>}</footer>
    </ValidatedForm>
  </aside>;
}

function CatalogModal({ kind, item, workflows, onClose, onSaved }: { kind: "company" | "category"; item?: Company | Category | null; workflows: Workflow[]; onClose: () => void; onSaved: () => void }) {
  const [busy, setBusy] = useState(false); const [error, setError] = useState("");
  const isCompany = kind === "company";
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(""); const data = new FormData(event.currentTarget);
    const payload: Record<string, unknown> = { name: data.get("name"), code: data.get("code"), color: data.get("color") };
    if (isCompany) { payload.shortName = data.get("shortName"); payload.description = data.get("description") || null; }
    else payload.defaultWorkflowId = data.get("defaultWorkflowId") || null;
    if (item) { payload.expectedRevision = item.revision; payload.active = item.active; }
    const base = isCompany ? "/catalogs/companies" : "/catalogs/categories";
    try { await api(item ? `${base}/${item.id}` : base, { method: item ? "PUT" : "POST", body: JSON.stringify(payload) }); await onSaved(); onClose(); }
    catch (caught) { setError(messageFrom(caught)); } finally { setBusy(false); }
  }
  const company = item && "shortName" in item ? item : null;
  const category = item && "defaultWorkflowId" in item ? item : null;
  return <div className="modal-backdrop"><section className="form-modal compact-modal" role="dialog" aria-modal="true"><header className="modal-head"><div><span className="eyebrow dark">{item ? "Editar cadastro" : "Novo cadastro"}</span><h2>{isCompany ? "Empresa" : "Categoria"}</h2></div><button className="icon-button" onClick={onClose} aria-label="Fechar">×</button></header><ValidatedForm className="modal-form" onSubmit={submit}>{error && <Notice>{error}</Notice>}<Field label="Nome" name="name" defaultValue={item?.name} required />{isCompany && <Field label="Nome curto" name="shortName" defaultValue={company?.shortName} required />}<Field label="Código" name="code" defaultValue={item?.code} placeholder="EXEMPLO" required /><label className="field color-field"><span>Cor de identificação</span><input name="color" type="color" defaultValue={item?.color ?? (isCompany ? "#155E75" : "#475569")} /></label>{isCompany ? <label className="field"><span>Descrição</span><textarea name="description" rows={3} defaultValue={company?.description ?? ""} /></label> : <label className="field"><span>Workflow padrão</span><select name="defaultWorkflowId" defaultValue={category?.defaultWorkflowId ?? workflows.find((workflow) => workflow.isDefault)?.id ?? ""}><option value="">Sem workflow vinculado</option>{workflows.map((workflow) => <option key={workflow.id} value={workflow.id} disabled={workflow.lifecycleState !== "PUBLISHED"}>{workflow.name}{workflow.lifecycleState === "DRAFT" ? " · rascunho" : ""}</option>)}</select><small>Rascunhos ficam visíveis para conferência e são liberados após a publicação.</small></label>}<footer className="form-actions"><button className="secondary compact" type="button" onClick={onClose}>Cancelar</button><button className="primary action-primary" disabled={busy}>{busy ? "Salvando…" : "Salvar"}</button></footer></ValidatedForm></section></div>;
}

function BriefingTemplateModal({ category, onClose }: { category: Category; onClose: () => void }) {
  const [items, setItems] = useState<BriefingFieldTemplate[]>([]); const [editing, setEditing] = useState<BriefingFieldTemplate | "new" | null>(null); const [busy, setBusy] = useState(false); const [error, setError] = useState("");
  async function load() { try { setItems(await api<BriefingFieldTemplate[]>(`/catalogs/categories/${category.id}/briefing-fields`)); } catch (caught) { setError(messageFrom(caught)); } }
  useEffect(() => { void load(); }, [category.id]);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(""); const data = new FormData(event.currentTarget); const current = editing === "new" ? null : editing;
    const options = String(data.get("options") || "").split("\n").map((value) => value.trim()).filter(Boolean);
    const payload: Record<string, unknown> = { label: data.get("label"), key: data.get("key"), helpText: data.get("helpText") || null, fieldType: data.get("fieldType"), options, required: data.get("required") === "on", position: current?.position ?? items.length + 1 };
    if (current) { payload.expectedRevision = current.revision; payload.active = data.get("active") === "on"; }
    try { await api(current ? `/catalogs/briefing-fields/${current.id}` : `/catalogs/categories/${category.id}/briefing-fields`, { method: current ? "PUT" : "POST", body: JSON.stringify(payload) }); await load(); setEditing(null); }
    catch (caught) { setError(messageFrom(caught)); } finally { setBusy(false); }
  }
  const current = editing === "new" ? null : editing;
  return <div className="modal-backdrop"><section className="form-modal template-modal" role="dialog" aria-modal="true"><header className="modal-head"><div><span className="eyebrow dark">Modelo por categoria</span><h2>Briefing · {category.name}</h2></div><button className="icon-button" onClick={onClose} aria-label="Fechar">×</button></header>{editing ? <ValidatedForm className="modal-form" onSubmit={submit}>{error && <Notice>{error}</Notice>}<div className="form-grid"><Field label="Pergunta" name="label" defaultValue={current?.label} placeholder="Ex.: Qual é o objetivo?" required /><Field label="Chave interna" name="key" defaultValue={current?.key} placeholder="objetivo" required /></div><label className="field"><span>Tipo de resposta</span><select name="fieldType" defaultValue={current?.fieldType ?? "text"}><option value="text">Texto curto</option><option value="long_text">Texto longo</option><option value="number">Número</option><option value="date">Data</option><option value="select">Seleção</option></select></label><label className="field"><span>Texto de ajuda</span><textarea name="helpText" rows={2} defaultValue={current?.helpText ?? ""} /></label><label className="field"><span>Opções de seleção <small>uma por linha</small></span><textarea name="options" rows={4} defaultValue={current?.options.join("\n") ?? ""} /></label><label className="check stage-active-check"><input name="required" type="checkbox" defaultChecked={current?.required} /><span>Resposta obrigatória</span></label>{current && <label className="check stage-active-check"><input name="active" type="checkbox" defaultChecked={current.active} /><span>Campo ativo no briefing</span></label>}<footer className="form-actions"><button className="secondary compact" type="button" onClick={() => setEditing(null)}>Voltar</button><button className="primary action-primary" disabled={busy}>{busy ? "Salvando…" : "Salvar campo"}</button></footer></ValidatedForm> : <div className="template-body">{error && <Notice>{error}</Notice>}<div className="template-intro"><p>Monte as perguntas que aparecerão nas demandas desta categoria.</p><button className="small-button" onClick={() => setEditing("new")}>+ Novo campo</button></div>{items.length ? <div className="template-list">{items.map((item) => <button key={item.id} className={!item.active ? "inactive" : ""} onClick={() => setEditing(item)}><span>{item.position}</span><div><strong>{item.label}{item.required && <b>Obrigatório</b>}</strong><small>{item.fieldType.replace("_", " ")} · {item.key}</small></div><em>{item.active ? "Editar" : "Inativo"}</em></button>)}</div> : <div className="empty-state compact-empty"><span>▤</span><h3>Briefing ainda sem campos</h3><p>Adicione as perguntas necessárias para iniciar este tipo de trabalho.</p></div>}</div>}</section></div>;
}

const interfaceColorFields: { key: keyof InterfaceColors; label: string; description: string }[] = [
  { key: "sidebar", label: "Navegação", description: "Fundo da cápsula de navegação no topo" },
  { key: "background", label: "Fundo da interface", description: "Área externa dos painéis" },
  { key: "surface", label: "Cards e painéis", description: "Superfícies de conteúdo" },
  { key: "text", label: "Texto principal", description: "Títulos e informações relevantes" },
  { key: "primary", label: "Ações principais", description: "Botões e estados selecionados" },
  { key: "accent", label: "Acentos", description: "Ícones e detalhes de apoio" },
  { key: "highlight", label: "Destaques", description: "Alertas e indicadores especiais" },
];

function InterfaceThemeModal({ preferences, onClose, onSave }: { preferences: ViewPreferences; onClose: () => void; onSave: (preferences: ViewPreferences) => Promise<void> }) {
  const selected = selectedTheme(preferences);
  const [editing, setEditing] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [colors, setColors] = useState<InterfaceColors>({ ...selected.colors });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const themes = [...builtInThemes, ...preferences.themeProfiles];
  function openEditor(theme: InterfaceTheme, editExisting = false) {
    if (!editExisting && preferences.themeProfiles.length >= 8) { setError("Você pode manter até 8 perfis de cores personalizados."); return; }
    setEditingId(editExisting ? theme.id : null);
    setName(editExisting ? theme.name : `${theme.name} personalizado`);
    setColors({ ...theme.colors });
    setError(""); setEditing(true);
  }
  async function activate(themeId: string) {
    setBusy(true); setError("");
    try { await onSave({ ...preferences, activeThemeId: themeId }); onClose(); }
    catch (caught) { setError(messageFrom(caught)); } finally { setBusy(false); }
  }
  async function saveEditor(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError("");
    const cleanName = name.trim();
    if (cleanName.length < 2) { setError("Informe um nome para o perfil."); return; }
    if (!editingId && preferences.themeProfiles.length >= 8) { setError("Você pode manter até 8 perfis de cores personalizados."); return; }
    if (themes.some((theme) => theme.id !== editingId && theme.name.toLocaleLowerCase("pt-BR") === cleanName.toLocaleLowerCase("pt-BR"))) { setError("Já existe um perfil com esse nome."); return; }
    const theme: InterfaceTheme = { id: editingId ?? createClientId(), name: cleanName, colors };
    const themeProfiles = editingId
      ? preferences.themeProfiles.map((item) => item.id === editingId ? theme : item)
      : [...preferences.themeProfiles, theme];
    setBusy(true);
    try { await onSave({ ...preferences, activeThemeId: theme.id, themeProfiles }); onClose(); }
    catch (caught) { setError(messageFrom(caught)); } finally { setBusy(false); }
  }
  async function remove(themeId: string) {
    setBusy(true); setError("");
    try {
      await onSave({ ...preferences, activeThemeId: platformTheme.id, themeProfiles: preferences.themeProfiles.filter((theme) => theme.id !== themeId) });
      setConfirmDeleteId(null);
    } catch (caught) { setError(messageFrom(caught)); } finally { setBusy(false); }
  }
  function themeRow(theme: InterfaceTheme, fixed: boolean) {
    const active = selected.id === theme.id;
    return <article className={active ? "active" : ""} key={theme.id}>
      <div className="theme-swatches" aria-hidden="true">{Object.values(theme.colors).map((color, index) => <i key={`${color}-${index}`} style={{ background: color }} />)}</div>
      <div><strong>{theme.name}</strong><span>{fixed ? "Paleta fixa da plataforma" : "Modelo personalizado editável"}</span></div>
      <div className="theme-profile-actions">
        {active ? <b>Em uso</b> : <button disabled={busy} onClick={() => void activate(theme.id)}>Usar</button>}
        <button disabled={busy} onClick={() => openEditor(theme)}>Duplicar</button>
        {!fixed && <button disabled={busy} onClick={() => openEditor(theme, true)}>Editar</button>}
        {!fixed && <button className="theme-delete" disabled={busy} onClick={() => confirmDeleteId === theme.id ? void remove(theme.id) : setConfirmDeleteId(theme.id)}>{confirmDeleteId === theme.id ? "Confirmar exclusão" : "Excluir"}</button>}
      </div>
    </article>;
  }
  return <div className="modal-backdrop theme-backdrop" role="presentation"><section className="form-modal theme-modal" role="dialog" aria-modal="true" aria-labelledby="theme-modal-title"><header className="modal-head"><div><span className="eyebrow dark">Preferência individual</span><h2 id="theme-modal-title">Editar interface</h2></div><button className="icon-button" onClick={onClose} aria-label="Fechar">×</button></header>{error && <div className="theme-error"><Notice>{error}</Notice></div>}{editing ? <ValidatedForm className="theme-create" onSubmit={saveEditor}><div className="theme-create-head"><div><strong>{editingId ? "Editar perfil personalizado" : "Novo perfil personalizado"}</strong><span>A paleta gera automaticamente superfícies, campos, bordas e contrastes da interface.</span></div><button type="button" className="link-button" onClick={() => { setEditing(false); setEditingId(null); setError(""); }}>Voltar aos perfis</button></div><label className="field"><span>Nome do perfil</span><input value={name} onChange={(event) => setName(event.target.value)} maxLength={40} placeholder="Ex.: Azul executivo" autoFocus required /></label><div className="theme-color-grid">{interfaceColorFields.map((field) => <label className="theme-color-field" key={field.key}><input type="color" value={colors[field.key]} onChange={(event) => setColors((current) => ({ ...current, [field.key]: event.target.value.toUpperCase() }))} aria-label={field.label} /><span><strong>{field.label}</strong><small>{field.description}</small></span><code>{colors[field.key].toUpperCase()}</code></label>)}</div><footer className="form-actions"><button className="secondary compact" type="button" onClick={() => setEditing(false)}>Cancelar</button><button className="primary action-primary" disabled={busy}>{busy ? "Salvando…" : editingId ? "Salvar alterações" : "Salvar e aplicar perfil"}</button></footer></ValidatedForm> : <div className="theme-library"><div className="theme-library-intro"><div><strong>Paletas da plataforma</strong><span>Seis estilos prontos e protegidos. Use diretamente ou duplique para personalizar.</span></div><button className="small-button" onClick={() => openEditor(selected)}>+ Novo perfil</button></div><section className="theme-library-section"><header><strong>Estilos prontos</strong><span>{builtInThemes.length}</span></header><div className="theme-profile-list">{builtInThemes.map((theme) => themeRow(theme, true))}</div></section><section className="theme-library-section custom"><header><div><strong>Meus perfis</strong><small>Até 8 modelos personalizados</small></div><span>{preferences.themeProfiles.length}</span></header>{preferences.themeProfiles.length ? <div className="theme-profile-list">{preferences.themeProfiles.map((theme) => themeRow(theme, false))}</div> : <div className="theme-library-empty"><strong>Nenhum perfil personalizado</strong><span>Duplique uma paleta pronta ou crie um perfil baseado no tema atual.</span></div>}</section></div>}</section></div>;
}

function ProfilePage({ profile, session, onUpdated }: { profile: Profile | null; session: Session; onUpdated: (profile: Profile) => void }) {
  const [busy, setBusy] = useState(false); const [error, setError] = useState(""); const [success, setSuccess] = useState(""); const [showTheme, setShowTheme] = useState(false);
  if (!profile) return <section className="panel page-panel loading-block"><span className="loader" /></section>;
  const current = profile;
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(""); setSuccess(""); const data = new FormData(event.currentTarget);
    try { const updated = await api<Profile>("/users/me", { method: "PUT", body: JSON.stringify({ name: data.get("name"), timezone: data.get("timezone"), expectedRevision: current.revision }) }); onUpdated(updated); setSuccess("Perfil atualizado."); }
    catch (caught) { setError(messageFrom(caught)); } finally { setBusy(false); }
  }
  async function saveTheme(preferences: ViewPreferences) {
    setError(""); setSuccess("");
    try { const updated = await api<Profile>("/users/me/preferences", { method: "PUT", body: JSON.stringify(preferences) }); onUpdated(updated); setSuccess("Perfil de interface aplicado."); }
    catch (caught) { setError(messageFrom(caught)); throw caught; }
  }
  async function upload(file: File) {
    setBusy(true); setError(""); setSuccess(""); const form = new FormData(); form.append("avatar", file);
    try { const updated = await api<Profile>("/users/me/avatar", { method: "POST", body: form }); onUpdated(updated); setSuccess("Foto atualizada."); }
    catch (caught) { setError(messageFrom(caught)); } finally { setBusy(false); }
  }
  async function removeAvatar() {
    setBusy(true); setError("");
    try { await api("/users/me/avatar", { method: "DELETE" }); onUpdated({ ...current, avatarUrl: null, revision: current.revision + 1 }); setSuccess("Foto removida."); }
    catch (caught) { setError(messageFrom(caught)); } finally { setBusy(false); }
  }
  return <><div className="profile-layout"><section className="panel profile-card"><AvatarView name={profile.name} url={profile.avatarUrl} size="large" /><h3>{profile.name}</h3><p>{profile.email}</p><span>{session.role ? roleNames[session.role] : "Sem perfil"}</span><label className="small-button upload-avatar">Alterar foto<input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={(event) => { const file = event.currentTarget.files?.[0]; if (file) void upload(file); }} /></label>{profile.avatarUrl && <button className="link-button" disabled={busy} onClick={() => void removeAvatar()}>Remover foto</button>}<button className="secondary compact edit-interface-button" onClick={() => setShowTheme(true)}>Editar interface</button><small>Foto: JPG, PNG ou WebP, até 2 MB.</small></section><section className="panel profile-form"><div className="panel-head"><div><span className="eyebrow dark">Dados pessoais</span><h3>Informações do perfil</h3></div></div><ValidatedForm className="modal-form" onSubmit={save}>{error && <Notice>{error}</Notice>}{success && <Notice kind="success">{success}</Notice>}<Field label="Nome completo" name="name" defaultValue={profile.name} required /><Field label="E-mail" value={profile.email} disabled /><label className="field"><span>Fuso horário</span><select name="timezone" defaultValue={profile.timezone}><option value="America/Sao_Paulo">Brasília — São Paulo</option><option value="America/Manaus">Manaus</option><option value="America/Rio_Branco">Rio Branco</option></select></label><div className="profile-note"><strong>Perfil de acesso</strong><span>{session.role ? roleNames[session.role] : "Sem perfil"}</span><small>Alterações de permissão são feitas por um administrador.</small></div><footer className="form-actions"><button className="primary action-primary" disabled={busy}>{busy ? "Salvando…" : "Salvar alterações"}</button></footer></ValidatedForm></section><section className="panel profile-form profile-password"><div className="panel-head"><div><span className="eyebrow dark">Segurança</span><h3>Alterar senha</h3></div></div><ChangePasswordForm /></section></div>{showTheme && <InterfaceThemeModal preferences={profile.preferences} onClose={() => setShowTheme(false)} onSave={saveTheme} />}</>;
}

function ChangePasswordForm() {
  const [error, setError] = useState(""); const [success, setSuccess] = useState(""); const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(""); setSuccess("");
    const form = event.currentTarget; const data = new FormData(form); const password = String(data.get("password"));
    if (password !== data.get("confirmPassword")) { setError("As senhas precisam ser iguais."); setBusy(false); return; }
    try { await api<Session>("/auth/change-password", { method: "POST", body: JSON.stringify({ currentPassword: data.get("currentPassword"), password }) }); form.reset(); setSuccess("Senha alterada. As outras sessões foram encerradas."); }
    catch (caught) { setError(messageFrom(caught)); } finally { setBusy(false); }
  }
  return <ValidatedForm className="modal-form" onSubmit={submit}>{error && <Notice>{error}</Notice>}{success && <Notice kind="success">{success}</Notice>}<PasswordField label="Senha atual" name="currentPassword" autoComplete="current-password" required /><PasswordField label="Nova senha" name="password" minLength={12} maxLength={72} autoComplete="new-password" required /><PasswordField label="Confirme a nova senha" name="confirmPassword" minLength={12} maxLength={72} autoComplete="new-password" required /><footer className="form-actions"><button className="primary action-primary" disabled={busy}>{busy ? "Salvando…" : "Alterar senha"}</button></footer></ValidatedForm>;
}

function BriefingPanel({ demand, canEdit, onSaved }: { demand: Demand; canEdit: boolean; onSaved: (demand: Demand) => void }) {
  const [briefing, setBriefing] = useState<DemandBriefing | null>(null); const [busy, setBusy] = useState(false); const [error, setError] = useState(""); const [success, setSuccess] = useState("");
  async function load() { setError(""); try { setBriefing(await api<DemandBriefing>(`/demands/${demand.id}/briefing`)); } catch (caught) { setError(messageFrom(caught)); } }
  useEffect(() => { void load(); }, [demand.id, demand.categoryId]);
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!briefing) return; setBusy(true); setError(""); setSuccess(""); const data = new FormData(event.currentTarget);
    try { const updated = await api<Demand>(`/demands/${demand.id}/briefing`, { method: "PUT", body: JSON.stringify({ expectedRevision: demand.revision, answers: briefing.fields.map((field) => ({ fieldId: field.id, value: data.get(field.id) || null })) }) }); onSaved(updated); setSuccess("Briefing atualizado."); await load(); }
    catch (caught) { setError(messageFrom(caught)); } finally { setBusy(false); }
  }
  if (!briefing && error) return <section className="panel feature-preview"><span>!</span><h3>Não foi possível carregar o briefing</h3><p>{error}</p><button className="secondary compact" onClick={() => void load()}>Tentar novamente</button></section>;
  if (!briefing) return <section className="panel feature-loading"><span className="loader" /></section>;
  if (!briefing.categoryId) return <section className="panel feature-preview"><span>▤</span><h3>Selecione uma categoria</h3><p>O modelo de briefing é definido pela categoria da demanda. Escolha uma categoria na visão geral para continuar.</p></section>;
  if (!briefing.fields.length) return <section className="panel feature-preview"><span>▤</span><h3>Briefing sem modelo</h3><p>A categoria {briefing.categoryName} ainda não possui perguntas configuradas.</p></section>;
  return <section className="panel work-content-panel"><div className="work-content-head"><div><span className="eyebrow dark">Modelo da categoria</span><h3>Briefing · {briefing.categoryName}</h3><p>As respostas ficam salvas no card e disponíveis para toda a equipe.</p></div><span>{briefing.fields.filter((field) => field.value).length}/{briefing.fields.length} preenchidos</span></div><ValidatedForm className="modal-form" onSubmit={save}>{error && <Notice>{error}</Notice>}{success && <Notice kind="success">{success}</Notice>}{briefing.fields.map((field) => <label className="field" key={field.id}><span>{field.label}{field.required && <b className="required-mark"> Obrigatório</b>}</span>{field.fieldType === "long_text" ? <textarea name={field.id} rows={5} defaultValue={field.value ?? ""} aria-required={field.required} disabled={!canEdit} /> : field.fieldType === "select" ? <select name={field.id} defaultValue={field.value ?? ""} aria-required={field.required} disabled={!canEdit}><option value="">Selecione</option>{field.options.map((option) => <option value={option} key={option}>{option}</option>)}</select> : <input name={field.id} type={field.fieldType === "number" ? "number" : field.fieldType === "date" ? "date" : "text"} defaultValue={field.value ?? ""} aria-required={field.required} disabled={!canEdit} />}{field.helpText && <small>{field.helpText}</small>}</label>)}<footer className="form-actions"><span className="revision-note">Revisão do card: {demand.revision}</span><button className="primary action-primary" disabled={busy || !canEdit}>{busy ? "Salvando…" : "Salvar briefing"}</button></footer></ValidatedForm></section>;
}

function ChecklistPanel({ demand, canEdit, onSaved, compact = false }: { demand: Demand; canEdit: boolean; onSaved: (demand: Demand) => void; compact?: boolean }) {
  const [checklist, setChecklist] = useState<DemandChecklist | null>(null);
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");
  async function load() { setError(""); try { setChecklist(await api<DemandChecklist>(`/demands/${demand.id}/checklist`)); } catch (caught) { setError(messageFrom(caught)); } }
  useEffect(() => { void load(); }, [demand.id, demand.stageId]);
  async function toggle(item: DemandChecklist["items"][number], completed: boolean) {
    setBusyId(item.id); setError("");
    const path = item.source === "custom" ? `checklist-items/${item.id}` : `checklist/${item.id}`;
    try { const updated = await api<Demand>(`/demands/${demand.id}/${path}`, { method: "PATCH", body: JSON.stringify({ completed, expectedRevision: demand.revision }) }); onSaved(updated); await load(); }
    catch (caught) { setError(messageFrom(caught)); await load(); } finally { setBusyId(""); }
  }
  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = event.currentTarget; const title = String(new FormData(form).get("title") ?? "").trim(); if (!title) return;
    setBusyId("new"); setError("");
    try { const updated = await api<Demand>(`/demands/${demand.id}/checklist-items`, { method: "POST", body: JSON.stringify({ title, expectedRevision: demand.revision }) }); onSaved(updated); form.reset(); await load(); }
    catch (caught) { setError(messageFrom(caught)); await load(); } finally { setBusyId(""); }
  }
  async function remove(item: DemandChecklist["items"][number]) {
    setBusyId(item.id); setError("");
    try { const updated = await api<Demand>(`/demands/${demand.id}/checklist-items/${item.id}`, { method: "DELETE", body: JSON.stringify({ expectedRevision: demand.revision }) }); onSaved(updated); await load(); }
    catch (caught) { setError(messageFrom(caught)); await load(); } finally { setBusyId(""); }
  }
  const shellClass = compact ? "overview-block compact-checklist" : "panel work-content-panel";
  if (!checklist && error) return <section className={`${shellClass} feature-preview`}><span>!</span><h3>Não foi possível carregar o checklist</h3><p>{error}</p><button className="secondary compact" onClick={() => void load()}>Tentar novamente</button></section>;
  if (!checklist) return <section className={`${shellClass} feature-loading`}><span className="loader" /></section>;
  const percent = checklist.total ? Math.round((checklist.completed / checklist.total) * 100) : 0;
  return <section className={shellClass}>
    <div className="work-content-head"><div><span className="eyebrow dark">Checklist do card</span><h3>{checklist.stageName ? `Etapa · ${checklist.stageName}` : "Itens a fazer"}</h3>{!compact && <p>O modelo da etapa e os itens livres ficam reunidos nesta lista.</p>}</div><span>{checklist.completed}/{checklist.total} concluídos</span></div>
    {checklist.total > 0 && <div className="checklist-progress"><i><b style={{ width: `${percent}%` }} /></i><strong>{percent}%</strong></div>}
    {error && <div className="work-content-error"><Notice>{error}</Notice></div>}
    <div className="demand-checklist">{checklist.items.map((item) => <label className={item.completed ? "done" : ""} key={`${item.source}:${item.id}`}><input type="checkbox" checked={item.completed} disabled={!canEdit || busyId === item.id} onChange={(event) => void toggle(item, event.target.checked)} /><span><strong>{item.title}{item.required && <b>Obrigatório</b>}</strong>{item.description && <small>{item.description}</small>}{item.completedByName && <em>Concluído por {item.completedByName}</em>}</span>{item.source === "custom" && canEdit && <button type="button" className="checklist-remove" disabled={busyId === item.id} onClick={(event) => { event.preventDefault(); void remove(item); }} aria-label={`Remover ${item.title}`}>×</button>}</label>)}</div>
    {canEdit && <ValidatedForm className="checklist-add" onSubmit={add}><input name="title" minLength={2} maxLength={240} placeholder="+ Adicionar item ao checklist" aria-label="Novo item do checklist" required /><button disabled={busyId === "new"}>{busyId === "new" ? "Adicionando…" : "Adicionar"}</button></ValidatedForm>}
    {!checklist.items.length && <p className="checklist-empty">Adicione um item livre agora. Os modelos configurados para a etapa também aparecem aqui.</p>}
  </section>;
}
function timelineDate(value: string | null): string {
  if (!value) return "Sem previsão";
  return new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(value));
}

function WorkflowTimelineView({ timeline, compact = false, canEdit, busy, onOpen, onAction, onSchedule }: { timeline: DemandTimeline; compact?: boolean; canEdit: boolean; busy: boolean; onOpen?: () => void; onAction?: (action: "advance" | "return" | "skip") => void; onSchedule?: (stageId: string, deadlineAt: string | null, forecastAt: string | null) => Promise<boolean> }) {
  const [editingStageId, setEditingStageId] = useState<string | null>(null);
  const currentIndex = timeline.stages.findIndex((stage) => stage.state === "current");
  const shown = compact && timeline.stages.length > 4 ? timeline.stages.slice(Math.max(0, currentIndex - 1), Math.min(timeline.stages.length, currentIndex + 3)) : timeline.stages;
  const stateNames: Record<DemandTimelineStage["state"], string> = { completed: "Concluída", current: "Em andamento", upcoming: "Prevista", skipped: "Pulada" };
  const riskNames: Record<DemandTimelineStage["risk"], string> = { none: "", overdue: "Prazo vencido", at_risk: "Em risco", on_track: "No prazo", unscheduled: "Sem agenda" };
  return <section className={`${compact ? "overview-block" : "panel work-content-panel"} demand-timeline${compact ? " compact-timeline" : ""}`}>
    <header><div><span className="overview-icon">↗</span><span><strong>{timeline.workflowName}</strong><small>Versão {timeline.version} preservada neste card</small></span></div>{compact && <button className="timeline-version" type="button" onClick={onOpen}>Ver fluxo</button>}</header>
    <div className="demand-timeline-list">{shown.map((stage) => <div key={stage.id} className={`timeline-row ${stage.state}`}><span className="timeline-rail"><i style={{ background: stage.color }} /></span><span className="timeline-copy"><strong>{stage.name}</strong><small>{stage.assigneeName ?? "Sem responsável"} · {stage.expectedDurationHours ? `${stage.expectedDurationHours}h previstas` : "sem duração padrão"}</small>{!compact && <span className="timeline-dates"><small>Prazo: {timelineDate(stage.deadlineAt)}</small><small>Previsão: {timelineDate(stage.forecastAt)}</small></span>}</span><span className="timeline-meta"><b>{stateNames[stage.state]}</b><small>{stage.state === "completed" ? timelineDate(stage.leftAt) : timelineDate(stage.forecastAt)}</small>{stage.risk !== "none" && <em className={`timeline-risk ${stage.risk}`}>{riskNames[stage.risk]}</em>}{!compact && canEdit && <button type="button" className="timeline-edit" disabled={busy} onClick={() => setEditingStageId(editingStageId === stage.id ? null : stage.id)}>⚙ Ajustar</button>}</span>{!compact && editingStageId === stage.id && <ValidatedForm className="timeline-schedule" onSubmit={(event) => { event.preventDefault(); if (!onSchedule) return; const data = new FormData(event.currentTarget); return onSchedule(stage.id, data.get("deadlineAt") ? new Date(String(data.get("deadlineAt"))).toISOString() : null, data.get("forecastAt") ? new Date(String(data.get("forecastAt"))).toISOString() : null).then((saved) => { if (saved) setEditingStageId(null); }); }}><Field label="Prazo da etapa" name="deadlineAt" type="datetime-local" defaultValue={toInputDate(stage.deadlineAt)} /><Field label="Previsão da etapa" name="forecastAt" type="datetime-local" defaultValue={toInputDate(stage.forecastAt)} /><button className="primary compact" disabled={busy}>{busy ? "Salvando…" : "Salvar agenda"}</button></ValidatedForm>}</div>)}</div>
    {compact && timeline.stages.length > shown.length && <footer className="timeline-more">{timeline.stages.length - shown.length} etapas adicionais na visão avançada</footer>}
  </section>;
}

function DemandStageDock({ demand, timeline, people, canEdit, busy, onAction, onReassign }: { demand: Demand; timeline: DemandTimeline; people: Person[]; canEdit: boolean; busy: boolean; onAction: (action: "advance" | "return", targetStageId?: string, comment?: string) => Promise<boolean>; onReassign: (assigneeId: string | null) => Promise<boolean> }) {
  const [expanded, setExpanded] = useState(false);
  const [returnTargetId, setReturnTargetId] = useState<string | null>(null);
  const [comment, setComment] = useState("");
  const panelId = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const returnButton = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    if (expanded && !returnTargetId && returnButton.current) {
      returnButton.current.focus({ preventScroll: true });
      returnButton.current = null;
    }
  }, [expanded, returnTargetId]);

  const currentIndex = timeline.stages.findIndex((stage) => stage.state === "current");
  const current = timeline.stages[currentIndex];
  if (!current) return null;
  const isLast = currentIndex === timeline.stages.length - 1;
  const returnTarget = timeline.stages.find((stage) => stage.id === returnTargetId);

  function closePicker() {
    returnButton.current = null;
    setReturnTargetId(null);
    setExpanded(false);
    trigger.current?.focus({ preventScroll: true });
  }
  async function submitReturn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (returnTargetId && await onAction("return", returnTargetId, comment.trim())) closePicker();
  }
  return <aside className="demand-stage-dock" onKeyDown={(event) => {
    if (event.key !== "Escape" || !expanded || busy) return;
    event.preventDefault();
    if (returnTarget) setReturnTargetId(null);
    else closePicker();
  }}>
    <button type="button" className="stage-dock-current" ref={trigger} onClick={() => setExpanded((value) => !value)} aria-expanded={expanded} aria-controls={expanded ? panelId : undefined}><i style={{ background: current.color }} /><AvatarView name={current.assigneeName ?? "Sem responsável"} url={current.assigneeAvatarUrl} /><span><small>Etapa atual</small><strong>{current.name}</strong><em>{current.assigneeName ?? "Sem responsável"}</em></span><b>⌃</b></button>
    {expanded && <section className="stage-dock-popover" id={panelId} aria-labelledby={`${panelId}-title`}>
      <header>
        <div><span>{returnTarget ? timeline.workflowName : "Escolher etapa da demanda"}</span><strong id={`${panelId}-title`}>{returnTarget ? `Retornar para ${returnTarget.name}` : timeline.workflowName}</strong></div>
        <button type="button" aria-label="Fechar seleção de etapa" onClick={closePicker}>×</button>
      </header>
      <div className="stage-dock-list" hidden={Boolean(returnTarget)}>{timeline.stages.map((stage, index) => <div key={stage.id} className={`stage-dock-list-item ${stage.state}${index !== currentIndex ? " actionable" : ""}`}>
        <button type="button" disabled={!canEdit || busy || index === currentIndex} onClick={(event) => {
          if (index < currentIndex) {
            returnButton.current = event.currentTarget;
            setComment("");
            setReturnTargetId(stage.id);
          } else {
            void onAction("advance", stage.id).then((saved) => { if (saved) closePicker(); });
          }
        }}>
          <i style={{ background: stage.color }} /><span><strong>{stage.name}</strong><small>{stage.assigneeName ?? "Sem responsável"} · {timelineDate(stage.deadlineAt)}</small></span>
          <b>{stage.state === "current" ? "Atual" : index < currentIndex ? "Retornar" : "Mover"}</b>
        </button>
        {stage.state === "current" && <label className="stage-dock-assignee"><span>Responsável da etapa atual</span><select aria-label="Responsável da etapa atual" value={stage.assigneeId ?? ""} disabled={!canEdit || busy} onChange={(event) => void onReassign(event.target.value || null)}><option value="">Sem responsável</option>{people.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}</select><small>O prazo vencido será preservado no histórico.</small></label>}
      </div>)}</div>
      {returnTarget && <ValidatedForm className="stage-return-form" onSubmit={submitReturn}>
        <div className="stage-return-fields">
          <label htmlFor={`${panelId}-reason`}>Justificativa do retorno</label>
          <textarea id={`${panelId}-reason`} name="comment" aria-required="true" aria-describedby={`${panelId}-help`} value={comment} onChange={(event) => setComment(event.target.value)} maxLength={2000} rows={3} placeholder="O que precisa ser corrigido ou melhorado?" autoFocus />
          <p id={`${panelId}-help`}>Se retornar sem detalhes, será necessário confirmar a ciência e o aviso ficará no histórico e no chat.</p>
        </div>
        <footer className="stage-return-actions">
          <button type="button" onClick={() => setReturnTargetId(null)} disabled={busy}>Cancelar</button>
          <button type="submit" className="primary" disabled={busy}>{busy ? "Retornando…" : "Confirmar retorno"}</button>
        </footer>
      </ValidatedForm>}
    </section>}
    <div className="stage-dock-deadlines"><span><small>Etapa até</small><strong>{timelineDate(current.deadlineAt)}</strong></span><span><small>Demanda até</small><strong>{timelineDate(demand.deadlineAt)}</strong></span></div>
    {canEdit && <button type="button" className="stage-dock-advance" disabled={busy} onClick={() => void onAction("advance")}><span>{isLast ? "✓" : "→"}</span>{busy ? "Atualizando…" : isLast ? "Concluir demanda" : "Concluir etapa"}</button>}
  </aside>;
}

function DemandDetail({ demand, companies, categories, workflows, people, stages, canEdit, canEditEstimate, canDelete, initialTab, onBack, onSaved, onRemoved }: { demand: Demand; companies: Company[]; categories: Category[]; workflows: Workflow[]; people: Person[]; stages: WorkflowStage[]; canEdit: boolean; canEditEstimate: boolean; canDelete: boolean; initialTab: DemandDetailTab; onBack: () => void; onSaved: (demand: Demand) => void; onRemoved: () => Promise<void> }) {
  const [tab, setTab] = useState<DemandDetailTab>(initialTab);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [timeline, setTimeline] = useState<DemandTimeline | null>(null);
  const [timelineError, setTimelineError] = useState("");
  const [filesVersion, setFilesVersion] = useState(0);
  const [viewerId, setViewerId] = useState<string | null>(null);
  const [removedFiles, setRemovedFiles] = useState<ReadonlySet<string>>(new Set());
  function mediaChanged() {
    setFilesVersion((value) => value + 1);
    void refreshDemandFiles();
  }
  const drop = useCardDrop(demand.id, canEdit, mediaChanged);
  const filesProps = {
    demandId: demand.id, canManage: canEdit, viewerId, onView: setViewerId, refreshKey: filesVersion,
    onFilesChanged: refreshDemandFiles,
    onFileRemoved: (id: string) => setRemovedFiles((current) => new Set([...current, id])),
  };
  const activityProps = { demandId: demand.id, canComment: canEdit, onView: setViewerId, onMediaChanged: mediaChanged, removedFiles };
  const [selectedWorkflowId, setSelectedWorkflowId] = useState(demand.workflowId ?? workflows.find((item) => item.isDefault)?.id ?? "");
  useEffect(() => { setTimelineError(""); api<DemandTimeline>(`/demands/${demand.id}/timeline`).then(setTimeline).catch((caught) => setTimelineError(messageFrom(caught))); }, [demand.id, demand.revision]);
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(""); setSuccess("");
    const data = new FormData(event.currentTarget); const deadline = String(data.get("deadlineAt") || "");
    const selectedStages = stages.filter((stage) => stage.workflowId === selectedWorkflowId && stage.active).sort((a, b) => a.position - b.position);
    const stageId = selectedWorkflowId === demand.workflowId ? demand.stageId : selectedStages[0]?.id ?? null;
    try {
      const updated = await api<Demand>(`/demands/${demand.id}`, { method: "PUT", body: JSON.stringify({ title: data.get("title"), description: data.get("description") || null, companyId: data.get("companyId") || null, categoryId: data.get("categoryId") || null, workflowId: data.get("workflowId") || null, assigneeId: demand.assigneeId, stageId, priority: data.get("priority"), status: data.get("status"), deadlineAt: deadline ? new Date(deadline).toISOString() : null, expectedRevision: demand.revision }) });
      onSaved(updated); setEditing(false); setSuccess(updated.status === "COMPLETED" ? "Demanda concluída e arquivada." : "Demanda atualizada.");
    } catch (caught) { setError(messageFrom(caught)); } finally { setBusy(false); }
  }
  async function runWorkflowAction(action: "advance" | "return", targetStageId?: string, comment?: string): Promise<boolean> {
    if (!canEdit) return false;
    setBusy(true); setError(""); setSuccess("");
    try { const updated = await api<Demand>(`/demands/${demand.id}/workflow-actions`, { method: "POST", body: JSON.stringify({ action, targetStageId: targetStageId || null, comment: comment || null, expectedRevision: demand.revision }) }); onSaved(updated); setSuccess(action === "advance" && updated.status === "COMPLETED" ? "Demanda concluída e arquivada." : `Workflow atualizado: ${updated.stageName}.`); return true; }
    catch (caught) { const message = messageFrom(caught); setError(message); if (message.toLocaleLowerCase().includes("checklist") || (caught as {fieldErrors?: {field: string}[]}).fieldErrors?.some(item => item.field === "checklist")) setTab("checklist"); return false; } finally { setBusy(false); }
  }
  async function reassignCurrentStage(assigneeId: string | null): Promise<boolean> {
    if (!canEdit) return false;
    setBusy(true); setError(""); setSuccess("");
    try {
      const updated = await api<Demand>(`/demands/${demand.id}/assignee`, { method: "PATCH", body: JSON.stringify({ assigneeId, expectedRevision: demand.revision }) });
      onSaved(updated);
      setSuccess(updated.assigneeName ? `Responsável alterado para ${updated.assigneeName}.` : "A etapa atual ficou sem responsável.");
      return true;
    } catch (caught) { setError(messageFrom(caught)); return false; } finally { setBusy(false); }
  }
  async function saveStageSchedule(stageId: string, deadlineAt: string | null, forecastAt: string | null) {
    if (!canEdit) return false;
    setBusy(true); setError(""); setSuccess("");
    try { const updated = await api<Demand>(`/demands/${demand.id}/timeline/${stageId}`, { method: "PATCH", body: JSON.stringify({ deadlineAt, forecastAt, expectedRevision: demand.revision }) }); onSaved(updated); setSuccess("Agenda da etapa atualizada."); return true; }
    catch (caught) { setError(messageFrom(caught)); return false; } finally { setBusy(false); }
  }
  async function refreshDemandFiles() {
    try { onSaved(await api<Demand>(`/demands/${demand.id}`)); }
    catch (caught) { setError(messageFrom(caught)); }
  }
  async function removeDemand(mode: "archive" | "delete") {
    const message = mode === "archive" ? `Arquivar “${demand.title}”? Ela sairá das áreas operacionais e poderá ser restaurada nas Configurações.` : `Enviar “${demand.title}” para a lixeira? O histórico será preservado e um administrador poderá restaurá-la.`;
    if (!window.confirm(message)) return;
    setBusy(true); setError(""); setSuccess("");
    try {
      if (mode === "archive") await api(`/demands/${demand.id}/archive`, { method: "POST", body: JSON.stringify({ expectedRevision: demand.revision }) });
      else await api(`/demands/${demand.id}?expectedRevision=${demand.revision}`, { method: "DELETE" });
      await onRemoved();
    } catch (caught) { setError(messageFrom(caught)); } finally { setBusy(false); }
  }
  const tabs: { id: DemandDetailTab; label: string }[] = [{ id: "overview", label: "Visão geral" }, { id: "briefing", label: "Briefing" }, { id: "checklist", label: "Checklist" }, { id: "workflow", label: "Workflow" }, { id: "activity", label: "Atividade" }, { id: "time", label: "Tempo" }];
  const editForm = <section className="panel detail-form overview-block">
    <div className="overview-section-title"><div><span className="eyebrow dark">Dados essenciais</span><h3>Resumo da demanda</h3></div><span className={`demand-status ${demand.status.toLowerCase()}`}>{statusNames[demand.status]}</span></div>
    <ValidatedForm className="modal-form" onSubmit={save}>
      {error && <Notice>{error}</Notice>}{success && <Notice kind="success">{success}</Notice>}
      <div className="form-grid"><Field label="Título" name="title" defaultValue={demand.title} required /><label className="field"><span>Situação</span><select name="status" defaultValue={demand.status} disabled={!canEdit}>{Object.entries(statusNames).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label></div>
      <label className="field"><span>Descrição</span><textarea name="description" rows={4} defaultValue={demand.description ?? ""} disabled={!canEdit} /></label>
      <div className="form-grid"><label className="field"><span>Empresa</span><select name="companyId" defaultValue={demand.primaryCompanyId ?? ""} disabled={!canEdit}><option value="">Sem empresa</option>{companies.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label><label className="field"><span>Categoria</span><select name="categoryId" defaultValue={demand.categoryId ?? ""} disabled={!canEdit}><option value="">Sem categoria</option>{categories.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label></div>
      <label className="field"><span>Workflow</span><select name="workflowId" value={selectedWorkflowId} disabled={!canEdit} onChange={(event) => setSelectedWorkflowId(event.target.value)}>{workflows.map((item) => <option key={item.id} value={item.id}>{item.name}{item.isDefault ? " · padrão" : ""}</option>)}</select><small>A troca aplica a primeira etapa do novo fluxo. A etapa e o responsável atual são controlados pela barra inferior.</small></label>
      <div className="form-grid"><label className="field"><span>Prioridade</span><select name="priority" defaultValue={demand.priority} disabled={!canEdit}>{Object.entries(priorityNames).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label><Field label="Prazo final da demanda" name="deadlineAt" type="datetime-local" defaultValue={toInputDate(demand.deadlineAt)} disabled={!canEdit} /></div>
      <footer className="form-actions"><span className="revision-note">Revisão {demand.revision}</span><button type="button" className="secondary compact" onClick={() => setEditing(false)}>Cancelar</button><button className="primary action-primary" disabled={busy || !canEdit}>{busy ? "Salvando…" : "Salvar dados"}</button></footer>
    </ValidatedForm>
  </section>;
  return <div className="demand-card-content" {...drop.handlers}>
    {drop.feedback}
    <button className="back-button" onClick={onBack}>← Voltar</button>
    <section className="demand-detail-head"><div><span className="demand-id">{demand.publicId}</span><h2>{demand.title}</h2><p>{demand.companyName ?? "Sem empresa"} · {demand.categoryName ?? "Sem categoria"}</p></div><div className="detail-head-actions"><span className={`demand-status ${demand.status.toLowerCase()}`}>{statusNames[demand.status]}</span>{canEdit && <ActionMenu label="Ações do card" disabled={busy} items={[
      { label: "Editar dados", onSelect: () => { setTab("overview"); setEditing(true); } },
      { label: "Arquivar demanda", onSelect: () => void removeDemand("archive") },
      ...(canDelete ? [{ label: "Excluir demanda", danger: true, onSelect: () => void removeDemand("delete") }] : []),
    ]} />}</div></section>
    <div className="detail-navigation"><ActionMenu label="Seções do card" items={tabs.map((item) => ({ label: item.label, selected: tab === item.id, onSelect: () => { setTab(item.id); setEditing(false); } }))}>{tabs.find((item) => item.id === tab)?.label}</ActionMenu><span>{tab === "overview" ? "Descrição, anexos e conversa" : demand.title}</span></div>
    {error && !editing && <Notice>{error}</Notice>}{success && !editing && <Notice kind="success">{success}</Notice>}
    {tab === "overview" ? <div className="demand-overview-layout"><div className="demand-overview-main">{editing ? editForm : <section className="overview-block demand-summary"><h3>Descrição</h3><p className="demand-description">{demand.description || "Nenhuma descrição adicionada."}</p><dl><div><dt>Prioridade</dt><dd>{priorityNames[demand.priority]}</dd></div><div><dt>Prazo final</dt><dd>{timelineDate(demand.deadlineAt)}</dd></div><div><dt>Workflow</dt><dd>{demand.workflowName ?? "Sem workflow"}</dd></div></dl></section>}<FilesPanel {...filesProps} compact /></div><aside className="demand-conversation"><ActivityPanel {...activityProps} compact /></aside></div>
      : tab === "briefing" ? <BriefingPanel demand={demand} canEdit={canEdit} onSaved={onSaved} />
      : tab === "checklist" ? <ChecklistPanel demand={demand} canEdit={canEdit} onSaved={onSaved} />
      : tab === "workflow" ? timeline ? <WorkflowTimelineView timeline={timeline} canEdit={canEdit} busy={busy} onSchedule={saveStageSchedule} /> : timelineError ? <section className="panel work-content-panel"><Notice>{timelineError}</Notice></section> : <section className="panel feature-loading"><span className="loader" /></section>
      : tab === "activity" ? <><ActivityPanel {...activityProps} />{viewerId && <FilesPanel {...filesProps} viewerOnly />}</>
      : <TimePanel demandId={demand.id} canTrack={canEdit} canEditEstimate={canEditEstimate} onEstimateSaved={(expectedEffortMinutes, revision) => onSaved({ ...demand, expectedEffortMinutes, revision })} />}
    {timeline && demand.status !== "COMPLETED" && <DemandStageDock demand={demand} timeline={timeline} people={people} canEdit={canEdit} busy={busy} onAction={runWorkflowAction} onReassign={reassignCurrentStage} />}
  </div>;
}
function ComingSection({ icon, title, text, items }: { icon: string; title: string; text: string; items: string[] }) {
  return <section className="panel coming-section"><span>{icon}</span><div><h3>{title}</h3><p>{text}</p><ul>{items.map((item) => <li key={item}>✓ {item}</li>)}</ul></div></section>;
}

function updateOperationalDemand(items: Demand[], updated: Demand): Demand[] {
  if (updated.status === "COMPLETED") return items.filter((item) => item.id !== updated.id);
  return items.some((item) => item.id === updated.id)
    ? items.map((item) => item.id === updated.id ? updated : item)
    : [updated, ...items];
}

function Dashboard({ session, logout, onSession }: { session: Session; logout: () => void; onSession: (session: Session) => void }) {
  const adminPages: WorkspacePage[] = ["workflows", "categories", "users", "settings", "emails", "department-settings"];
  const adminOnlyPages: WorkspacePage[] = ["settings", "department-settings"];
  const canManage = session.role === "admin" || session.role === "coordinator"; const canCreate = session.role !== "viewer";
  const canOpenPage = (value: WorkspacePage) => (canManage || !adminPages.includes(value)) && (session.role === "admin" || !adminOnlyPages.includes(value));
  const initialPage = pageFromLocation();
  const [page, setPage] = useState<WorkspacePage>(canOpenPage(initialPage) ? initialPage : "overview");
  const [companies, setCompanies] = useState<Company[]>([]); const [categories, setCategories] = useState<Category[]>([]); const [workflows, setWorkflows] = useState<Workflow[]>([]); const [managedWorkflows, setManagedWorkflows] = useState<Workflow[]>([]); const [stages, setStages] = useState<WorkflowStage[]>([]); const [workflowStages, setWorkflowStages] = useState<WorkflowStage[]>([]); const [people, setPeople] = useState<Person[]>([]); const [users, setUsers] = useState<User[]>([]); const [demands, setDemands] = useState<Demand[]>([]); const [imports, setImports] = useState<DailyImport[]>([]); const [profile, setProfile] = useState<Profile | null>(null); const [error, setError] = useState(""); const [showImport, setShowImport] = useState(false); const [showCreate, setShowCreate] = useState(false); const [resumeImport, setResumeImport] = useState<DailyImport | null>(null); const [catalogModal, setCatalogModal] = useState<{ kind: "company" | "category"; item?: Company | Category | null } | null>(null); const [briefingCategory, setBriefingCategory] = useState<Category | null>(null); const [selectedDemand, setSelectedDemand] = useState<Demand | null>(null); const [drawerDemand, setDrawerDemand] = useState<Demand | null>(null); const [approvalRoles, setApprovalRoles] = useState<Record<string, string>>({}); const [accessRoles, setAccessRoles] = useState<Record<string, string>>({}); const [approvingUser, setApprovingUser] = useState(""); const [savingUser, setSavingUser] = useState(""); const [temporaryPassword, setTemporaryPassword] = useState<{ name: string; password: string } | null>(null); const [removingCompany, setRemovingCompany] = useState("");
  const [jobRoles, setJobRoles] = useState<JobRole[]>([]); const [roleAssignments, setRoleAssignments] = useState<JobRoleAssignment[]>([]);
  const [selectedDemandTab, setSelectedDemandTab] = useState<DemandDetailTab>("overview"); const [showQuickCapture, setShowQuickCapture] = useState(false);
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [departments, setDepartments] = useState<Department[] | null>(null);
  const [departmentSlug, setDepartmentSlug] = useState(departmentFromLocation);
  const [postToOpen, setPostToOpen] = useState<string | null>(null);
  const loadDepartments = async () => { setDepartments(await api<Department[]>("/departments")); };
  const [pageLoading, setPageLoading] = useState(true);
  const [pageLoadError, setPageLoadError] = useState("");
  const [notificationInbox, setNotificationInbox] = useState<NotificationInbox | null>(null);
  const notificationRequest = useRef(0);
  const loadedPages = useRef(new Set<WorkspacePage>());
  const routeRequest = useRef(0);
  const publishedWorkflows = workflows.filter((workflow) => workflow.lifecycleState === "PUBLISHED");
  function goDepartment(slug: string) {
    setDepartmentSlug(slug); setPage("departments"); setSelectedDemand(null); setSelectedDemandTab("overview"); setDrawerDemand(null);
    window.history.pushState({ page: "departments" }, "", `/departments/${slug}`);
    window.scrollTo({ top: 0 });
  }
  function go(next: WorkspacePage, replace = false) {
    if (!canOpenPage(next)) next = "overview";
    setPage(next); setSelectedDemand(null); setSelectedDemandTab("overview"); setDrawerDemand(null);
    const url = pageUrl(next);
    if (`${window.location.pathname}${window.location.search}` !== url || window.location.hash) {
      window.history[replace ? "replaceState" : "pushState"]({ page: next }, "", url);
    }
    window.scrollTo({ top: 0 });
  }
  function openDemand(demand: Demand, tab: DemandDetailTab = "overview") {
    setSelectedDemandTab(tab); setSelectedDemand(demand);
    if (!loadedPages.current.has("demands")) {
      void loadRouteData("demands", false, false).catch((caught) => setError(messageFrom(caught)));
    }
  }
  async function refreshNotifications() {
    const request = ++notificationRequest.current;
    const result = await api<NotificationInbox>("/notifications/inbox");
    if (request === notificationRequest.current) setNotificationInbox(result);
  }
  useEffect(() => {
    if (!profile?.profileId) return;
    const refresh = () => { void refreshNotifications().catch(() => undefined); };
    refresh();
    const interval = window.setInterval(refresh, 60000);
    window.addEventListener("fluxo:notification-policy-changed", refresh);
    return () => { window.clearInterval(interval); window.removeEventListener("fluxo:notification-policy-changed", refresh); };
  }, [profile?.profileId]);
  function openAlert(id: string) {
    const [kind, slug, postId] = id.split(":");
    if (kind === "post" && slug && postId) { setPostToOpen(postId); goDepartment(slug); }
    else void openDemandById(id);
  }
  async function openDemandById(demandId: string, fresh = false) {
    const local = !fresh && demands.find((item) => item.id === demandId);
    if (local) { openDemand(local); return; }
    setError("");
    try { openDemand(await api<Demand>(`/demands/${demandId}`)); }
    catch (caught) { setError(messageFrom(caught)); }
  }
  function applyWorkspaceData(data: WorkspacePageData) {
    if (data.companies) setCompanies(data.companies);
    if (data.categories) setCategories(data.categories);
    if (data.workflows) setWorkflows(data.workflows);
    if (data.stages) setStages(data.stages);
    if (data.people) setPeople(data.people);
    if (data.demands) setDemands(data.demands);
    setProfile(data.profile);
  }
  async function loadRouteData(target: WorkspacePage, force = false, foreground = true) {
    // The assistant page reads its own data.
    if (target === "assistant" || target === "emails" || target === "department-settings" || (!force && loadedPages.current.has(target))) { if (foreground) { setPageLoading(false); setPageLoadError(""); } return; }
    const request = foreground ? ++routeRequest.current : routeRequest.current;
    if (foreground) { setPageLoading(true); setPageLoadError(""); }
    try {
      const data = await api<WorkspacePageData>(`/workspace/pages/${target === "departments" ? "companies" : target}${target === "calendar" ? "?catalogOnly=true" : ""}`);
      applyWorkspaceData(data);
      loadedPages.current.add(target);
    } catch (caught) {
      if (foreground && request === routeRequest.current) setPageLoadError(messageFrom(caught));
      throw caught;
    } finally {
      if (foreground && request === routeRequest.current) setPageLoading(false);
    }
  }
  async function loadPageData(target: WorkspacePage) {
    if (!canManage) return;
    if (target === "workflows") {
      const [nextWorkflows, nextStages, nextRoles, nextAssignments] = await Promise.all([
        api<Workflow[]>("/catalogs/workflows?includeDraft=true"),
        api<WorkflowStage[]>("/catalogs/workflow-stages?includeInactive=true&includeDraft=true&allWorkflows=true"),
        api<JobRole[]>("/catalogs/job-roles"),
        api<JobRoleAssignment[]>("/catalogs/job-role-assignments"),
      ]);
      setManagedWorkflows(nextWorkflows); setWorkflowStages(nextStages); setJobRoles(nextRoles); setRoleAssignments(nextAssignments);
    } else if (target === "users" || target === "team") {
      setUsers(await api<User[]>("/users"));
    } else if (target === "intelligence") {
      setImports(await api<DailyImport[]>("/imports/dailys"));
    }
  }
  async function loadData() {
    setError("");
    loadedPages.current.clear();
    try { await Promise.all([loadRouteData(page, true), loadPageData(page)]); }
    catch (caught) { setError(messageFrom(caught)); }
  }
  async function openCreateDemand() {
    setError("");
    try { await loadRouteData("demands", false, false); setShowCreate(true); }
    catch (caught) { setError(messageFrom(caught)); }
  }
  useEffect(() => { setError(""); void loadRouteData(page).catch(() => undefined); }, [page]);
  useEffect(() => { void loadDepartments().catch(() => setDepartments([])); }, [session.role]);
  useEffect(() => { void loadPageData(page).catch((caught) => setError(messageFrom(caught))); }, [page, session.role]);
  useEffect(() => {
    if (page !== "demands") return;
    let pending: AbortController | undefined;
    function openLinkedCard() {
      pending?.abort();
      const id = new URLSearchParams(window.location.search).get("card");
      if (window.location.pathname !== "/demands" || !id) return;
      if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) {
        setError("O link desta demanda é inválido."); return;
      }
      const request = new AbortController();
      pending = request;
      void api<Demand>(`/demands/${id}`, { signal: request.signal })
        .then(card => { if (!request.signal.aborted) { setSelectedDemandTab("overview"); setSelectedDemand(card); } })
        .catch(caught => { if (!request.signal.aborted) setError(messageFrom(caught)); });
    }
    openLinkedCard();
    window.addEventListener("popstate", openLinkedCard);
    return () => { pending?.abort(); window.removeEventListener("popstate", openLinkedCard); };
  }, [page]);
  useEffect(() => {
    const legacyRoute = window.location.hash && workspacePages.includes(window.location.hash.replace(/^#\/?/, "").split("/")[0] as WorkspacePage);
    if (legacyRoute || window.location.pathname === "/") go(page, true);
    const listener = () => {
      const value = pageFromLocation();
      const allowed = canOpenPage(value) ? value : "overview";
      setDepartmentSlug(departmentFromLocation()); setPage(allowed); setSelectedDemand(null); setSelectedDemandTab("overview"); setDrawerDemand(null);
      if (allowed !== value) window.history.replaceState({ page: allowed }, "", pageUrl(allowed));
    };
    window.addEventListener("popstate", listener);
    return () => window.removeEventListener("popstate", listener);
  }, [canManage, session.role]);
  useEffect(() => {
    const listener = (event: KeyboardEvent) => {
      if (event.key === "Escape" && showQuickCapture) { setShowQuickCapture(false); return; }
      if (!canCreate || event.key.toLocaleLowerCase() !== "q" || event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target?.matches("input, textarea, select, [contenteditable='true']") || showCreate || showImport || catalogModal || briefingCategory || drawerDemand) return;
      event.preventDefault(); setShowQuickCapture(true);
    };
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, [canCreate, showQuickCapture, showCreate, showImport, catalogModal, briefingCategory, drawerDemand]);
  async function approveUser(user: User) { setApprovingUser(user.id); setError(""); try { await api(`/users/${user.id}/approve`, { method: "POST", body: JSON.stringify({ role: approvalRoles[user.id] ?? "collaborator", expectedRevision: user.revision }) }); await loadData(); } catch (caught) { setError(messageFrom(caught)); } finally { setApprovingUser(""); } }
  async function resetUserPassword(user: User) {
    if (!window.confirm(`Gerar uma senha temporária para ${user.name}? As sessões abertas dessa pessoa serão encerradas.`)) return;
    setSavingUser(user.id); setError(""); setTemporaryPassword(null);
    try { const result = await api<{ temporaryPassword: string }>(`/users/${user.id}/reset-password`, { method: "POST" }); setTemporaryPassword({ name: user.name, password: result.temporaryPassword }); }
    catch (caught) { setError(messageFrom(caught)); } finally { setSavingUser(""); }
  }
  async function updateUserAccess(user: User, state: "active" | "suspended") { setSavingUser(user.id); setError(""); try { await api(`/users/${user.id}`, { method: "PUT", body: JSON.stringify({ role: accessRoles[user.id] ?? user.role ?? "collaborator", state, expectedRevision: user.revision }) }); await loadData(); } catch (caught) { setError(messageFrom(caught)); } finally { setSavingUser(""); } }
  async function removeCompany(company: Company) {
    if (!window.confirm(`Excluir “${company.name}” dos cadastros ativos? Cards e relatórios históricos continuarão preservados.`)) return;
    setRemovingCompany(company.id); setError("");
    try { await api(`/catalogs/companies/${company.id}?expectedRevision=${company.revision}`, { method: "DELETE" }); await loadData(); }
    catch (caught) { setError(messageFrom(caught)); } finally { setRemovingCompany(""); }
  }
  async function savePreferences(preferences: ViewPreferences): Promise<PreferenceSaveResult> {
    if (!profile) return { ok: false, message: "Seu perfil ainda está carregando. Tente novamente." };
    setProfile({ ...profile, preferences });
    try {
      const updated = await api<Profile>("/users/me/preferences", { method: "PUT", body: JSON.stringify(preferences) });
      setProfile(updated); setError("");
      return { ok: true };
    } catch (caught) {
      const message = messageFrom(caught);
      setError(message); setProfile(profile);
      return { ok: false, message };
    }
  }
  async function quickCreate(title: string, deadlineAt: string | null) {
    if (!profile) throw new Error("Seu perfil ainda está carregando.");
    const created = await api<Demand>("/demands", { method: "POST", body: JSON.stringify({ title, description: null, companyId: null, categoryId: null, assigneeId: profile.profileId, stageId: null, workflowId: null, priority: "NORMAL", deadlineAt }) });
    setDemands((items) => [created, ...items]); setDrawerDemand(created);
  }
  async function moveDemand(demand: Demand, stageId: string) {
    setError("");
    try { const updated = await api<Demand>(`/demands/${demand.id}/stage`, { method: "PATCH", body: JSON.stringify({ stageId, expectedRevision: demand.revision }) }); setDemands((items) => updateOperationalDemand(items, updated)); if (selectedDemand?.id === updated.id) setSelectedDemand(updated); }
    catch (caught) { setError(messageFrom(caught)); }
  }
  const pending = useMemo(() => users.filter((user) => user.state === "pending_approval"), [users]);
  const navigation: NavigationGroup[] = [
    { label: "Trabalho", links: [{ id: "overview", icon: homeIcon, label: "Visão geral" }, { id: "my-work", icon: myWorkIcon, label: "Meu trabalho" }, { id: "demands", icon: demandsIcon, label: "Demandas" }, { id: "calendar", icon: calendarIcon, label: "Calendário" }, { id: "bulk-demands", icon: demandsIcon, label: "Demandas em massa" }, { id: "assistant", icon: assistantIcon, label: "Assistente · Beta" }] },
    ...(departments?.some((item) => item.active) || session.role === "admin" ? [{ label: "Departamentos", hover: true, links: [...(departments ?? []).filter((item) => item.active).map((item) => ({ id: `departments/${item.slug}`, icon: companiesIcon, label: item.name })), ...(session.role === "admin" ? [{ id: "department-settings", icon: settingsIcon, label: "Gerenciar departamentos" }] : [])] }] : []),
    { label: "Equipe", links: [{ id: "companies", icon: companiesIcon, label: "Empresas" }, { id: "team", icon: teamIcon, label: "Equipe" }] },
    { label: "Análise", links: [{ id: "reports", icon: reportsIcon, label: "Relatórios" }, { id: "intelligence", icon: dailyIcon, label: "Dailys", badge: imports.filter((item) => item.state === "reviewing").length }] },
    ...(canManage ? [{ label: "Gestão", links: [{ id: "workflows", icon: workflowIcon, label: "Workflows" }, { id: "categories", icon: categoriesIcon, label: "Categorias" }, { id: "users", icon: accessIcon, label: "Acessos", badge: pending.length }, { id: "emails", icon: dailyIcon, label: "E-mails de aviso" }, ...(session.role === "admin" ? [{ id: "settings", icon: settingsIcon, label: "Configurações" }] : [])] }] : []),
  ];
  const personalAlerts = notificationInbox?.items.map(item => ({ id: item.kind === "post" ? `post:${item.departmentSlug}:${item.id}` : item.id, title: item.title, reason: `${item.participating ? "Sua participação · " : ""}${item.reason}`, deadline: dateLabel(item.deadlineAt) })) ?? [];
  const deadlineWarningDays = notificationInbox?.policy.enabled && notificationInbox.policy.dueSoon ? notificationInbox.policy.warningDays : 0;
  let content: React.ReactNode;
  if (selectedDemand) content = <DemandDetail key={selectedDemand.id} demand={selectedDemand} companies={companies} categories={categories} workflows={publishedWorkflows} people={people} stages={stages} canEdit={canCreate} canEditEstimate={canManage} canDelete={canManage} initialTab={selectedDemandTab} onBack={() => { setSelectedDemand(null); go(page === "overview" || page === "calendar" || page === "my-work" || page === "reports" || page === "assistant" || page === "departments" ? page : "demands"); }} onSaved={(updated) => { setSelectedDemand((current) => current?.id === updated.id ? updated : current); setDemands((items) => updateOperationalDemand(items, updated)); }} onRemoved={async () => { setSelectedDemand(null); await loadData(); }} />;
  else if (pageLoading) content = <section className="panel feature-loading route-loading"><span className="loader" /><p>Carregando {pageTitles[page].toLocaleLowerCase("pt-BR")}…</p></section>;
  else if (pageLoadError) content = <section className="panel route-load-error"><h3>Não foi possível carregar esta página</h3><p>{pageLoadError}</p><button className="primary compact" type="button" onClick={() => void loadRouteData(page, true).catch(() => undefined)}>Tentar novamente</button></section>;
  else if (page === "overview") content = <OverviewRoute onOpenId={(id) => void openDemandById(id)} warningDays={deadlineWarningDays} key={profile?.profileId} demands={demands} profileId={profile?.profileId ?? ""} timeZone={profile?.timezone ?? "America/Sao_Paulo"} canViewTeam={canManage} canCreate={canCreate} onOpen={openDemand} />;
  else if (page === "demands" || page === "my-work") content = <WorkBoard key={`${profile?.profileId}:${page}`} demands={demands} stages={stages} people={people} companies={companies} categories={categories} profile={profile} mine={page === "my-work"} canEdit={canCreate} onOpen={page === "my-work" ? setDrawerDemand : openDemand} onPreferenceChange={savePreferences} onCalendar={() => go("calendar")} />;
  else if (page === "calendar") content = <CalendarRoute key={profile?.profileId} profileId={profile?.profileId ?? ""} timeZone={profile?.timezone ?? "America/Sao_Paulo"} covered={Boolean(drawerDemand)} companies={companies} categories={categories} people={people} onOpen={(id) => void openDemandById(id, true)} />;
  else if (page === "bulk-demands") content = <BulkDemandsRoute canCreate={canCreate} onCreated={() => { for (const target of ["demands", "my-work", "overview", "calendar"] as WorkspacePage[]) loadedPages.current.delete(target); }} onShowDemands={() => go("demands")} />;
  else if (page === "companies") content = <section className="panel page-panel"><div className="panel-head"><div><span className="eyebrow dark">Cadastros ativos</span><h3>Empresas atendidas</h3></div>{canManage && <button className="small-button" onClick={() => setCatalogModal({ kind: "company" })}>+ Nova empresa</button>}</div>{companies.length ? <div className="entity-cards">{companies.map((company) => <article key={company.id}><i style={{ background: company.color }} /><div><strong>{company.name}</strong><span>{company.shortName} · {company.code}</span><p>{company.description || "Sem descrição cadastrada."}</p></div>{canManage && <div className="entity-actions"><button className="table-action" onClick={() => setCatalogModal({ kind: "company", item: company })}>Editar</button><button className="table-action danger-text" disabled={removingCompany === company.id} onClick={() => void removeCompany(company)}>{removingCompany === company.id ? "Excluindo…" : "Excluir"}</button></div>}</article>)}</div> : <div className="empty-state"><span>▦</span><h3>Nenhuma empresa cadastrada</h3></div>}</section>;
  else if (page === "assistant") content = <AssistantPage showSetup={session.role === "admin"} onOpenCard={(id) => void openDemandById(id, true)} />;
  else if (page === "emails") content = <EmailSettingsPage />;
  else if (page === "department-settings") content = <DepartmentSettingsPage departments={departments ?? []} onSaved={loadDepartments} />;
  else if (page === "departments") {
    const department = departments?.find((item) => item.slug === departmentSlug && item.active);
    content = department && profile ? <DepartmentPage key={department.id} department={department} profileId={profile.profileId} canCreate={canCreate} onOpenCard={(id) => void openDemandById(id, true)} openPostId={postToOpen} onPostOpened={() => setPostToOpen(null)} />
      : departments ? <Notice>Você não tem acesso a este departamento.</Notice> : <section className="panel feature-loading route-loading"><span className="loader" /></section>;
  }
  else if (page === "team") content = canManage ? <TeamRoute users={users} isAdmin={session.role === "admin"} ownProfileId={profile?.profileId} onReload={loadData} /> : <Notice>A gestão da equipe está disponível para administradores e coordenadores.</Notice>;
  else if (page === "reports") content = <ReportsRoute profileId={profile?.profileId ?? ""} key={profile?.profileId} canViewTeam={canManage} people={people} onOpen={(demandId) => void openDemandById(demandId)} />;
  else if (page === "intelligence") content = <section className="panel page-panel"><div className="intelligence-hero"><div><span className="beta-chip">Beta</span><h3>Importação assistida de Dailys</h3><p>Envie um JSON analisado e escolha, item por item, qual card receberá a informação. Nenhuma alteração é aplicada sem sua revisão.</p></div>{canManage && <button className="primary action-primary" onClick={() => { setResumeImport(null); setShowImport(true); }}>Importar JSON</button>}</div>{imports.length ? <div className="table-wrap"><table><thead><tr><th>Relatório</th><th>Progresso</th><th>Situação</th><th>Ação</th></tr></thead><tbody>{imports.map((item) => <tr key={item.id}><td><strong>{item.sourceLabel}</strong><small className="table-subtitle">{item.filename}</small></td><td>{item.reviewedItems} de {item.totalItems}</td><td><span className={`import-state ${item.state}`}>{item.state === "applied" ? "Aplicada" : "Em revisão"}</span></td><td>{item.state === "reviewing" ? <button className="table-action" onClick={() => { setResumeImport(item); setShowImport(true); }}>Continuar revisão</button> : "Concluída"}</td></tr>)}</tbody></table></div> : <div className="empty-state"><span>◇</span><h3>Nenhuma importação realizada</h3><p>Este recurso complementa o trabalho manual quando houver um relatório estruturado.</p></div>}</section>;
  else if (page === "categories") content = <section className="panel page-panel"><div className="panel-head"><div><span className="eyebrow dark">Estrutura de entrada</span><h3>Categorias, briefings e workflows</h3></div><button className="small-button" onClick={() => setCatalogModal({ kind: "category" })}>+ Nova categoria</button></div><div className="category-table">{categories.map((category) => <article key={category.id}><i style={{ background: category.color }} /><span><strong>{category.name}</strong><small>{category.code} · {workflows.find((workflow) => workflow.id === category.defaultWorkflowId)?.name ?? "Sem workflow padrão"}</small></span><div><button onClick={() => setBriefingCategory(category)}>Briefing</button><button onClick={() => setCatalogModal({ kind: "category", item: category })}>Editar</button></div></article>)}</div><div className="scope-note"><strong>Entrada padronizada</strong><span>Cada categoria combina seu briefing e workflow padrão. Um card ainda pode usar outro workflow quando necessário.</span></div></section>;
  else if (page === "users") content = <section className="panel page-panel"><div className="panel-head"><div><span className="eyebrow dark">Controle de acesso</span><h3>Usuários</h3><p className="panel-help">Administradores podem alterar o perfil, suspender o acesso ou gerar uma senha temporária. A suspensão encerra as sessões abertas.</p></div><span className="count">{users.length}</span></div>{temporaryPassword && <Notice kind="success">Senha temporária de <strong>{temporaryPassword.name}</strong>: <code className="temporary-password">{temporaryPassword.password}</code>. Ela não será exibida novamente; entregue-a por um canal seguro. No próximo login, a pessoa precisará definir uma nova senha. <button className="link-button" onClick={() => setTemporaryPassword(null)}>Ocultar</button></Notice>}{users.length ? <div className="table-wrap"><table><thead><tr><th>Nome</th><th>E-mail</th><th>Situação</th><th>Perfil</th><th>Ação</th></tr></thead><tbody>{users.map((user) => <tr key={user.id}><td><span className="user-cell"><AvatarView name={user.name} url={user.avatarUrl} /><strong>{user.name}</strong></span></td><td>{user.email}</td><td><span className={`state ${user.state}`}>{user.state === "active" ? "Ativo" : user.state === "suspended" ? "Suspenso" : "Pendente"}</span></td><td>{session.role === "admin" ? <select className="role-select" value={user.state === "pending_approval" ? approvalRoles[user.id] ?? "collaborator" : accessRoles[user.id] ?? user.role ?? "collaborator"} onChange={(event) => user.state === "pending_approval" ? setApprovalRoles((values) => ({ ...values, [user.id]: event.target.value })) : setAccessRoles((values) => ({ ...values, [user.id]: event.target.value }))}><option value="collaborator">Colaborador</option><option value="coordinator">Coordenador</option><option value="viewer">Visualizador</option><option value="admin">Administrador</option></select> : user.role ? roleNames[user.role] : "Definir"}</td><td>{user.state === "pending_approval" && session.role === "admin" ? <button className="table-action" disabled={approvingUser === user.id} onClick={() => void approveUser(user)}>{approvingUser === user.id ? "Liberando…" : "Liberar acesso"}</button> : session.role === "admin" ? <div className="access-actions"><button className="table-action" disabled={savingUser === user.id} onClick={() => void updateUserAccess(user, user.state === "suspended" ? "suspended" : "active")}>{savingUser === user.id ? "Salvando…" : "Salvar perfil"}</button><button className={user.state === "suspended" ? "access-restore" : "access-remove"} disabled={savingUser === user.id} onClick={() => void updateUserAccess(user, user.state === "suspended" ? "active" : "suspended")}>{user.state === "suspended" ? "Reativar" : "Remover acesso"}</button>{user.profileId !== profile?.profileId && <button className="table-action" disabled={savingUser === user.id} onClick={() => void resetUserPassword(user)}>Redefinir senha</button>}</div> : "—"}</td></tr>)}</tbody></table></div> : <div className="empty-state"><p>Nenhum usuário cadastrado.</p></div>}</section>;
  else if (page === "profile") content = <><ProfilePage profile={profile} session={session} onUpdated={(updated) => { setProfile(updated); onSession({ ...session, name: updated.name }); }} /><ChatGPTConnection /></>;
  else if (page === "workflows") content = <WorkflowRoute workflows={managedWorkflows.length ? managedWorkflows : workflows} stages={workflowStages} demands={demands} categories={categories} people={people} roles={jobRoles} roleAssignments={roleAssignments} canPrepare={session.role === "admin"} onReload={loadData} />;
  else content = <GovernanceSettingsRoute onReload={loadData} />;
  if (page === "users" && session.role === "admin" && !selectedDemand) content = <>{content}<RemovedAccessList users={users} ownProfileId={profile?.profileId} onReload={loadData} /></>;
  return <div className="app-shell top-navigation" style={themeStyle(profile?.preferences)}>
    <WorkspaceHeader brand={<Brand />} groups={navigation} page={page === "departments" ? `departments/${departmentSlug}` : page} name={profile?.name ?? session.name} role={session.role ? roleNames[session.role] ?? session.role : "Sem perfil"} avatarUrl={profile?.avatarUrl} alerts={personalAlerts} onGo={(target) => target.startsWith("departments/") ? goDepartment(target.slice("departments/".length)) : go(target as WorkspacePage)} onLogout={logout} onPreload={(target) => preloadPageModule(target as WorkspacePage)} onLoadAlerts={refreshNotifications} onCreateDemand={canCreate && workAreaPages.has(page) && !selectedDemand ? () => void openCreateDemand() : undefined} onOpenAlert={openAlert} onOpenAssistant={page === "assistant" ? undefined : () => setAssistantOpen((value) => !value)} />
    <main id="main-workspace" className={`workspace${selectedDemand ? " demand-open" : ""}`}>
      {error && <Notice>{error}</Notice>}<Suspense fallback={<section className="panel feature-loading route-loading"><span className="loader" /></section>}>{content}</Suspense>
    </main>
    <WarningReview />
    {assistantOpen && page !== "assistant" && <Suspense fallback={null}><AssistantBubble showSetup={session.role === "admin"} onClose={() => setAssistantOpen(false)} onOpenCard={(id) => { setAssistantOpen(false); void openDemandById(id, true); }} /></Suspense>}
    <div className={drawerDemand ? "drawer-backdrop" : "timer-layer"}
      role={drawerDemand ? "dialog" : undefined} aria-modal={drawerDemand ? true : undefined}
      aria-labelledby={drawerDemand ? "task-drawer-title" : undefined}
      onClick={drawerDemand ? event => { if (event.target === event.currentTarget) setDrawerDemand(null); } : undefined}>
      <GlobalTimer currentDemand={(selectedDemand ?? drawerDemand)?.status === "COMPLETED" ? null : selectedDemand ?? drawerDemand} canTrack={canCreate} hasStageDock={Boolean(selectedDemand && selectedDemand.status !== "COMPLETED")} inDrawer={Boolean(drawerDemand)} onOpenDemand={(demandId) => { setDrawerDemand(null); void openDemandById(demandId); }} />
      {drawerDemand && <TaskDrawer key={drawerDemand.id} demand={drawerDemand} companies={companies} categories={categories} people={people} stages={stages} canEdit={canCreate} canDelete={canManage} onClose={() => setDrawerDemand(null)} onOpenFull={(tab) => { openDemand(drawerDemand, tab); setDrawerDemand(null); }} onSaved={(updated) => { setDrawerDemand((current) => current?.id === updated.id ? updated : current); setDemands((items) => updateOperationalDemand(items, updated)); }} onRemoved={async () => { setDrawerDemand(null); await loadData(); }} />}
    </div>
    {showQuickCapture && <QuickCaptureModal onClose={() => setShowQuickCapture(false)} onCreate={quickCreate} />}
    {showCreate && <ManualDemandModal companies={companies} categories={categories} workflows={publishedWorkflows} people={people} stages={stages} onClose={() => setShowCreate(false)} onCreated={(created) => { setDemands((items) => [created, ...items]); setShowCreate(false); go("demands"); openDemand(created); }} />}
    {catalogModal && <CatalogModal kind={catalogModal.kind} item={catalogModal.item} workflows={publishedWorkflows} onClose={() => setCatalogModal(null)} onSaved={loadData} />}
    {briefingCategory && <BriefingTemplateModal category={briefingCategory} onClose={() => setBriefingCategory(null)} />}
    {showImport && <DailyImportModal demands={demands} initialImport={resumeImport} onClose={() => { setShowImport(false); setResumeImport(null); void loadData(); }} onApplied={() => { void loadData(); }} />}
  </div>;
}

export default function WorkspaceApp({ session, logout, onSession }: { session: Session; logout: () => void; onSession: (session: Session) => void }) {
  return <Dashboard session={session} logout={logout} onSession={onSession} />;
}
