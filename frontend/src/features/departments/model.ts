export type Tab = "calendar" | "posts" | "approvals" | "brands";
export type MemberRole = "manager" | "member" | "approver";
export type Status = "draft" | "in_review" | "changes_requested" | "approved" | "published";
export type PostAction = "submit" | "approve" | "request_changes" | "publish" | "reopen";

export type Department = {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  active: boolean;
  tabs: Tab[];
  revision: number;
  myRole: MemberRole | null;
  members?: { profileId: string; name: string; role: MemberRole }[];
};

export type Media = { id: string; name: string; contentType: string; sizeBytes: number };
export type Brand = { companyId: string; channels: string[]; signature: string; labels: string[]; revision: number };

export type Post = {
  id: string;
  title: string;
  companyId: string | null;
  companyName: string | null;
  companyColor: string | null;
  demandId: string | null;
  demandTitle: string | null;
  channels: string[];
  format: string;
  caption: string;
  channelCaptions: Record<string, string>;
  firstComment: string;
  labels: string[];
  media: Media[];
  scheduledAt: string | null;
  status: Status;
  revision: number;
  authorName: string | null;
  canEdit: boolean;
  actions: PostAction[];
  history?: { action: string; note: string | null; name: string | null; at: string }[];
};

export const TABS: Record<Tab, string> = { calendar: "Calendário de conteúdo", posts: "Publicações", approvals: "Aprovações", brands: "Marcas" };
export const ROLES: Record<MemberRole, string> = { manager: "Responsável (edita e aprova)", member: "Equipe (cria e edita)", approver: "Aprovador (só aprova)" };
export const STATUS: Record<Status, string> = { draft: "Rascunho", in_review: "Em aprovação", changes_requested: "Ajustes pedidos", approved: "Aprovada", published: "Publicada" };
export const ACTIONS: Record<PostAction, string> = { submit: "Enviar para aprovação", approve: "Aprovar", request_changes: "Pedir ajustes", publish: "Marcar como publicada", reopen: "Voltar a rascunho" };
export const HISTORY: Record<string, string> = { created: "Criou", edited: "Editou", rescheduled: "Mudou a data", submit: "Enviou para aprovação", approve: "Aprovou", request_changes: "Pediu ajustes", publish: "Marcou como publicada", reopen: "Voltou a rascunho" };

export const CHANNELS: Record<string, { label: string; short: string; limit: number }> = {
  instagram: { label: "Instagram", short: "IG", limit: 2200 },
  facebook: { label: "Facebook", short: "FB", limit: 10000 },
  tiktok: { label: "TikTok", short: "TT", limit: 4000 },
  linkedin: { label: "LinkedIn", short: "IN", limit: 3000 },
  youtube: { label: "YouTube", short: "YT", limit: 5000 },
  pinterest: { label: "Pinterest", short: "PI", limit: 500 },
  threads: { label: "Threads", short: "TH", limit: 500 },
  x: { label: "X", short: "X", limit: 280 },
  google: { label: "Perfil no Google", short: "GO", limit: 1500 },
};
export const FORMATS: Record<string, string> = { feed: "Feed", carousel: "Carrossel", reels: "Reels / vídeo curto", stories: "Stories", video: "Vídeo longo", text: "Somente texto" };

/** Local calendar day (YYYY-MM-DD) of an instant, in the browser's time zone. */
export function dayKey(value: Date | string): string {
  const date = new Date(value);
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"), String(date.getDate()).padStart(2, "0")].join("-");
}

/** Whole weeks, Monday first, that cover the month of the given date. */
export function monthGrid(month: Date): Date[] {
  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const start = new Date(first.getFullYear(), first.getMonth(), 1 - ((first.getDay() + 6) % 7));
  const last = new Date(month.getFullYear(), month.getMonth() + 1, 0);
  const weeks = Math.ceil((((first.getDay() + 6) % 7) + last.getDate()) / 7);
  return Array.from({ length: weeks * 7 }, (_, index) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + index));
}

/** Moves an instant to another day, keeping its time; new dates start at 09:00. */
export function moveToDay(current: string | null, day: string): string {
  const [year, month, date] = day.split("-").map(Number) as [number, number, number];
  const time = current ? new Date(current) : new Date(2000, 0, 1, 9, 0);
  return new Date(year, month - 1, date, time.getHours(), time.getMinutes()).toISOString();
}

export function localInput(value: string | null): string {
  if (!value) return "";
  const date = new Date(value);
  return `${dayKey(date)}T${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

export function dateTimeLabel(value: string | null): string {
  return value ? new Date(value).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "Sem data";
}

type BrandDraft = { channels: string[]; caption: string; labels: string };

/** Swaps one brand's defaults for another's, keeping whatever the person typed. */
export function applyBrand<T extends BrandDraft>(draft: T, previous: Brand | undefined, next: Brand | undefined, isNew: boolean): T {
  const signed = previous?.signature && draft.caption.endsWith(previous.signature);
  const body = signed ? draft.caption.slice(0, -previous.signature.length).trimEnd() : draft.caption;
  const caption = next?.signature && !body.endsWith(next.signature) ? `${body}\n\n${next.signature}` : body;
  const untouchedLabels = !draft.labels.trim() || draft.labels === previous?.labels.join(", ");
  return {
    ...draft,
    caption,
    labels: untouchedLabels ? next?.labels.join(", ") ?? "" : draft.labels,
    // Networks of a saved publication were already chosen; only a new one takes the brand's.
    channels: isNew && next?.channels.length ? next.channels : draft.channels,
  };
}

type Checked = { channels: string[]; format: string; caption: string; channelCaptions: Record<string, string> };

const MB = 1024 * 1024;
// From each network's publishing documentation (2026-12); see docs/departamentos.md.
const CAROUSEL_MAX: Record<string, number> = { instagram: 20, threads: 20, tiktok: 35 };
const IMAGE_MB: Record<string, number> = { instagram: 8, threads: 8, tiktok: 20 };

/** Things the network would refuse or drop. They warn; nothing is blocked. */
export function limitWarnings(post: Checked, media: Media[]): string[] {
  const found: string[] = [];
  const images = media.filter((item) => item.contentType.startsWith("image/"));
  const videos = media.filter((item) => item.contentType.startsWith("video/"));
  const story = post.format === "stories";
  if (post.format === "carousel" && media.length < 2) found.push("Carrossel precisa de pelo menos 2 mídias.");
  if (["reels", "video"].includes(post.format) && !videos.length) found.push("Este formato precisa de um vídeo.");
  if (story && media.length > 1) found.push("Cada story leva uma mídia só: crie uma publicação para cada.");
  for (const channel of post.channels) {
    const info = CHANNELS[channel];
    if (!info) continue;
    const text = post.channelCaptions[channel] || post.caption;
    if (text.length > info.limit) found.push(`${info.label}: a legenda passa de ${info.limit} caracteres.`);
    if (channel === "instagram") {
      if (post.format === "text") found.push("Instagram: não publica só texto.");
      if ((text.match(/#[\p{L}\p{N}_]+/gu)?.length ?? 0) > 30) found.push("Instagram: no máximo 30 hashtags.");
      if ((text.match(/(?<![\p{L}\p{N}_])@[\p{L}\p{N}_.]+/gu)?.length ?? 0) > 20) found.push("Instagram: no máximo 20 menções.");
      if (story && text) found.push("Instagram: o agendamento não leva legenda, link, enquete nem música no story.");
      if (images.some((item) => item.contentType !== "image/jpeg")) found.push("Instagram: a publicação por agendamento aceita imagem só em JPEG.");
      const videoMb = story ? 100 : 300;
      if (videos.some((item) => item.sizeBytes > videoMb * MB)) found.push(`Instagram: vídeo acima de ${videoMb} MB.`);
    }
    if (channel === "facebook" && story && images.some((item) => item.sizeBytes > 4 * MB)) found.push("Facebook: imagem de story acima de 4 MB.");
    const most = CAROUSEL_MAX[channel];
    if (most && media.length > most) found.push(`${info.label}: no máximo ${most} mídias.`);
    const imageMb = IMAGE_MB[channel];
    if (imageMb && images.some((item) => item.sizeBytes > imageMb * MB)) found.push(`${info.label}: imagem acima de ${imageMb} MB.`);
    if (channel === "threads" && (text.match(/https?:\/\/\S+/g)?.length ?? 0) > 5) found.push("Threads: no máximo 5 links.");
  }
  return found;
}
