import { type FormEvent, useEffect, useState } from "react";
import { api, messageFrom } from "../../api";
import { CHANNELS, type Brand } from "./model";
import type { Company } from "./PostEditor";

export default function BrandsTab({ slug, companies, canEdit }: { slug: string; companies: Company[]; canEdit: boolean }) {
  const [brands, setBrands] = useState<Brand[] | null>(null);
  const [error, setError] = useState("");
  const load = () => api<Brand[]>(`/departments/${slug}/brands`).then(setBrands).catch((caught) => setError(messageFrom(caught)));
  useEffect(() => { void load(); }, [slug]);

  if (!brands) return <p className="dept-pad">{error || "Carregando…"}</p>;
  if (!companies.length) return <div className="empty-state"><h3>Nenhuma empresa cadastrada</h3><p>As marcas usam o cadastro de Empresas.</p></div>;
  return <div className="brand-list">
    <p className="dept-hint">O que você salvar aqui já vem preenchido nas novas publicações da marca.</p>
    {companies.map((company) => <BrandCard key={company.id} slug={slug} company={company} brand={brands.find((item) => item.companyId === company.id)} canEdit={canEdit} onSaved={(saved) => setBrands((current) => [...(current ?? []).filter((item) => item.companyId !== saved.companyId), saved])} />)}
  </div>;
}

function BrandCard({ slug, company, brand, canEdit, onSaved }: { slug: string; company: Company; brand?: Brand; canEdit: boolean; onSaved: (brand: Brand) => void }) {
  const [channels, setChannels] = useState(brand?.channels ?? []);
  const [signature, setSignature] = useState(brand?.signature ?? "");
  const [labels, setLabels] = useState(brand?.labels.join(", ") ?? "");
  const [state, setState] = useState<"" | "dirty" | "saving" | "saved">("");
  const [error, setError] = useState("");
  const change = () => { setState("dirty"); setError(""); };

  async function save(event: FormEvent) {
    event.preventDefault();
    setState("saving"); setError("");
    const body = { channels, signature, labels: labels.split(",").map((item) => item.trim()).filter(Boolean), revision: brand?.revision ?? 0 };
    try { onSaved(await api<Brand>(`/departments/${slug}/brands/${company.id}`, { method: "PUT", body: JSON.stringify(body) })); setState("saved"); }
    catch (caught) { setError(messageFrom(caught)); setState("dirty"); }
  }

  return <details className="brand-card">
    <summary><i style={{ background: company.color }} /><strong>{company.name}</strong><small>{brand?.channels.length ? brand.channels.map((item) => CHANNELS[item]!.label).join(", ") : "Sem padrão"}</small></summary>
    <form onSubmit={save}><fieldset disabled={!canEdit || state === "saving"}>
      <div className="post-group" role="group" aria-label={`Redes de ${company.name}`}><span>Redes da marca</span>{Object.entries(CHANNELS).map(([value, item]) => <button type="button" key={value} aria-pressed={channels.includes(value)} onClick={() => { change(); setChannels(channels.includes(value) ? channels.filter((entry) => entry !== value) : [...channels, value]); }}>{item.label}</button>)}</div>
      <label>Assinatura da legenda<textarea rows={3} maxLength={2000} value={signature} onChange={(event) => { change(); setSignature(event.target.value); }} /></label>
      <label>Etiquetas padrão (separadas por vírgula)<input value={labels} onChange={(event) => { change(); setLabels(event.target.value); }} /></label>
    </fieldset>
      {error && <p role="alert" className="dept-error">{error}</p>}
      {canEdit && <div className="post-actions"><button className="primary action-primary" disabled={state !== "dirty"}>{state === "saving" ? "Salvando…" : "Salvar"}</button>{state === "saved" && <small role="status" className="dept-hint">Salvo</small>}</div>}
    </form>
  </details>;
}
