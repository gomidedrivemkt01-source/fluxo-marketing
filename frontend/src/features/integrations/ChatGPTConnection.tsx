import { useEffect, useState } from "react";
import { api, messageFrom } from "../../api";
import "./chatgpt.css";

type Connection = { linked: boolean; endpoint: string; webReady: boolean };

export function ChatGPTConnection() {
  const [connection, setConnection] = useState<Connection | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function load() {
    setError("");
    try { setConnection(await api<Connection>("/integrations/chatgpt")); }
    catch (caught) { setError(messageFrom(caught)); }
  }
  useEffect(() => { void load(); }, []);

  async function disconnect() {
    setBusy(true);
    setError("");
    try {
      await api("/integrations/chatgpt", { method: "DELETE" });
      setConnection(current => current && { ...current, linked: false });
    } catch (caught) { setError(messageFrom(caught)); }
    finally { setBusy(false); }
  }

  return <section className="panel chatgpt-connection" aria-labelledby="chatgpt-title">
    <div className="chatgpt-connection-heading">
      <div><h3 id="chatgpt-title">ChatGPT</h3><p>Consulte demandas, responsáveis e prazos em uma conversa.</p></div>
      {connection && <span className="count" role="status">{connection.linked ? "Conta vinculada" : "Sem vínculo"}</span>}
    </div>
    {error && <p role="alert">{error} <button className="link-button" onClick={() => void load()}>Tentar novamente</button></p>}
    {connection && <>
      <details><summary>Como conectar</summary>
        <ol>
          <li>No ChatGPT pelo navegador, abra Plugins e escolha adicionar um servidor MCP personalizado.</li>
          <li>Informe o endereço HTTPS do Fluxo ou selecione o túnel do workspace. Escolha OAuth com documento de identidade do cliente (CIMD) e salve.</li>
          <li>Selecione o Fluxo na conversa e autorize a leitura com sua conta da plataforma.</li>
        </ol>
        <label className="field"><span>Endereço MCP desta instalação</span>
          <input readOnly value={connection.endpoint} onFocus={event => event.currentTarget.select()} spellCheck={false} /></label>
        {!connection.webReady && <p>Este endereço é interno. Para usar no ChatGPT, o TI precisa disponibilizar a conexão e o login OAuth por HTTPS.</p>}
        <a href="https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt" target="_blank" rel="noreferrer">Instruções do ChatGPT</a>
      </details>
      {connection.linked && <div className="chatgpt-account-actions">
        <a href="https://chatgpt.com/" target="_blank" rel="noreferrer">Abrir ChatGPT</a>
        <button className="secondary compact" disabled={busy} onClick={() => void disconnect()}>{busy ? "Desconectando…" : "Desconectar minha conta"}</button>
      </div>}
    </>}
  </section>;
}

export function ChatGPTConsent({ name, email }: { name: string; email: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const params = new URLSearchParams(window.location.search);
  const validRequest = params.has("code_challenge") && params.has("client_id");
  async function decide(allow: boolean) {
    setBusy(true);
    setError("");
    try {
      const response = await api<{ redirect: string }>("/integrations/chatgpt/decision", {
        method: "POST", body: JSON.stringify({ ...Object.fromEntries(params), allow }),
      });
      window.location.assign(response.redirect);
    } catch (caught) { setError(messageFrom(caught)); setBusy(false); }
  }

  return <main className="waiting-page"><section className="waiting-card chatgpt-consent" aria-labelledby="consent-title">
    <h1 id="consent-title">Vincular ao ChatGPT</h1>
    {validRequest ? <>
      <p>Você está autorizando o ChatGPT a consultar as demandas que <strong>{name}</strong> pode visualizar no Fluxo.</p>
      <p className="consent-account">{email}</p>
      <ul><li>Buscar cards por título, marca ou responsável.</li><li>Ler prazos, etapas, descrições e comentários.</li></ul>
      <p>{params.get("scope")?.split(" ").includes("offline_access") ? "O ChatGPT poderá consultar por até 30 dias." : "Esta autorização de leitura dura uma hora."} Você pode encerrar o acesso no seu perfil a qualquer momento.</p>
      {error && <p role="alert">{error}</p>}
      <div className="form-actions"><button className="secondary" disabled={busy} onClick={() => void decide(false)}>Recusar</button>
        <button className="primary" disabled={busy} onClick={() => void decide(true)}>Autorizar leitura</button></div>
    </> : <><p>Inicie a vinculação na conversa do ChatGPT.</p><a href="/profile">Voltar ao perfil</a></>}
  </section></main>;
}
