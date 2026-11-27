import { useCallback, useEffect, useRef, useState } from "react";
import { apiRequest } from "../../../shared/services/apiClient";

interface EmailConfig {
  smtpHost: string;
  smtpPort: number;
  smtpSecurity: "SSL" | "STARTTLS";
  smtpAuth: boolean;
  smtpUser: string;
  senhaConfigurada: boolean;
  senderName: string;
  senderEmail: string;
  filiacaoDestEmail: string;
  notificarSetor: boolean;
  confirmarSolicitante: boolean;
  ativo: boolean;
}

interface FormState {
  smtpHost: string;
  smtpPort: number;
  smtpSecurity: "SSL" | "STARTTLS";
  smtpAuth: boolean;
  smtpUser: string;
  smtpPass: string;
  senderName: string;
  senderEmail: string;
  filiacaoDestEmail: string;
  notificarSetor: boolean;
  confirmarSolicitante: boolean;
  ativo: boolean;
}

const INITIAL_FORM: FormState = {
  smtpHost: "",
  smtpPort: 587,
  smtpSecurity: "STARTTLS",
  smtpAuth: true,
  smtpUser: "",
  smtpPass: "",
  senderName: "SINTESE",
  senderEmail: "",
  filiacaoDestEmail: "filiacaoepatrimonio@sintese.org.br",
  notificarSetor: true,
  confirmarSolicitante: false,
  ativo: false,
};

type Status = "idle" | "loading" | "success" | "error";

export function ConfiguracaoEmailPage() {
  const [adminSecret, setAdminSecret] = useState("");
  const [authenticated, setAuthenticated] = useState(false);
  const [authError, setAuthError] = useState("");

  const [form, setForm] = useState<FormState>(INITIAL_FORM);
  const [senhaConfigurada, setSenhaConfigurada] = useState(false);
  const [loadStatus, setLoadStatus] = useState<Status>("idle");
  const [saveStatus, setSaveStatus] = useState<Status>("idle");
  const [saveMessage, setSaveMessage] = useState("");
  const [testStatus, setTestStatus] = useState<Status>("idle");
  const [testMessage, setTestMessage] = useState("");

  const secretRef = useRef<string>("");

  const headers = useCallback(() => ({
    "x-admin-secret": secretRef.current,
  }), []);

  const loadConfig = useCallback(async () => {
    setLoadStatus("loading");
    try {
      const res = await apiRequest<{ config: EmailConfig | null }>("/email-config", {
        headers: headers(),
      });
      if (res.config) {
        setForm({
          smtpHost: res.config.smtpHost,
          smtpPort: res.config.smtpPort,
          smtpSecurity: res.config.smtpSecurity,
          smtpAuth: res.config.smtpAuth,
          smtpUser: res.config.smtpUser,
          smtpPass: "",
          senderName: res.config.senderName,
          senderEmail: res.config.senderEmail,
          filiacaoDestEmail: res.config.filiacaoDestEmail,
          notificarSetor: res.config.notificarSetor,
          confirmarSolicitante: res.config.confirmarSolicitante,
          ativo: res.config.ativo,
        });
        setSenhaConfigurada(res.config.senhaConfigurada);
      }
      setLoadStatus("success");
    } catch (err) {
      setLoadStatus("error");
      setSaveMessage(err instanceof Error ? err.message : "Falha ao carregar configuracao.");
    }
  }, [headers]);

  const handleAuth = async () => {
    if (!adminSecret.trim()) {
      setAuthError("Informe a credencial administrativa.");
      return;
    }
    secretRef.current = adminSecret.trim();
    setAuthError("");
    try {
      await apiRequest<{ config: EmailConfig | null }>("/email-config", {
        headers: { "x-admin-secret": adminSecret.trim() },
      });
      setAuthenticated(true);
      await loadConfig();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "Credencial invalida.");
      secretRef.current = "";
    }
  };

  useEffect(() => {
    return () => {
      secretRef.current = "";
      setAdminSecret("");
    };
  }, []);

  const handleSave = async () => {
    setSaveStatus("loading");
    setSaveMessage("");
    try {
      const res = await apiRequest<{ success: boolean; message: string }>("/email-config", {
        method: "POST",
        headers: headers(),
        body: JSON.stringify(form),
      });
      setSaveStatus("success");
      setSaveMessage(res.message);
      if (form.smtpPass.trim().length > 0) {
        setSenhaConfigurada(true);
      }
      setForm((prev) => ({ ...prev, smtpPass: "" }));
    } catch (err) {
      setSaveStatus("error");
      setSaveMessage(err instanceof Error ? err.message : "Falha ao salvar.");
    }
  };

  const handleTest = async () => {
    setTestStatus("loading");
    setTestMessage("");
    try {
      const res = await apiRequest<{ success: boolean; message: string }>("/email-config/test", {
        method: "POST",
        headers: headers(),
      });
      setTestStatus("success");
      setTestMessage(res.message);
    } catch (err) {
      setTestStatus("error");
      setTestMessage(err instanceof Error ? err.message : "Falha no teste.");
    }
  };

  const updateField = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    setSaveStatus("idle");
    setSaveMessage("");
  };

  // ─── Auth gate ───
  if (!authenticated) {
    return (
      <section className="mx-auto max-w-md py-12">
        <div className="rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
          <div className="mb-6 text-center">
            <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-xl bg-gradient-to-br from-rose-50 to-red-50 text-2xl">
              {"\uD83D\uDD12"}
            </div>
            <h2 className="text-lg font-bold text-slate-800">Acesso administrativo</h2>
            <p className="mt-1 text-sm text-slate-500">
              Informe a credencial para acessar as configuracoes de e-mail.
            </p>
          </div>

          <label className="block text-sm font-semibold text-slate-700">
            Credencial administrativa
            <input
              className="form-input mt-1"
              type="password"
              autoComplete="off"
              value={adminSecret}
              onChange={(e) => { setAdminSecret(e.target.value); setAuthError(""); }}
              onKeyDown={(e) => { if (e.key === "Enter") void handleAuth(); }}
              placeholder="••••••••••••••••"
            />
          </label>

          {authError && (
            <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700">
              {authError}
            </div>
          )}

          <button
            type="button"
            className="btn-modern-primary mt-5 w-full"
            onClick={() => void handleAuth()}
          >
            Acessar
          </button>
        </div>
      </section>
    );
  }

  // ─── Loading ───
  if (loadStatus === "loading") {
    return (
      <section className="mx-auto max-w-3xl py-12 text-center">
        <p className="text-sm text-slate-500">Carregando configuracao...</p>
      </section>
    );
  }

  // ─── Form ───
  return (
    <section className="mx-auto max-w-3xl pb-12">
      <div className="mb-6">
        <h1 className="text-xl font-bold text-slate-900">Configuracao de e-mail</h1>
        <p className="mt-1 text-sm text-slate-600">
          Configure o envio de e-mails para solicitacoes de filiacao.
        </p>
      </div>

      {/* ─── SMTP ─── */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="mb-4 text-sm font-bold uppercase tracking-wide text-slate-700">
          Servidor SMTP
        </h2>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <label className="block text-sm font-semibold text-slate-700">
            Servidor
            <input
              className="form-input mt-1"
              type="text"
              value={form.smtpHost}
              onChange={(e) => updateField("smtpHost", e.target.value)}
              placeholder="smtp.exemplo.com.br"
            />
          </label>

          <label className="block text-sm font-semibold text-slate-700">
            Porta
            <select
              className="form-input mt-1"
              value={form.smtpPort}
              onChange={(e) => updateField("smtpPort", Number(e.target.value))}
            >
              <option value={465}>465 (SSL)</option>
              <option value={587}>587 (STARTTLS)</option>
              <option value={2525}>2525</option>
              <option value={25}>25</option>
            </select>
          </label>

          <label className="block text-sm font-semibold text-slate-700">
            Seguranca
            <select
              className="form-input mt-1"
              value={form.smtpSecurity}
              onChange={(e) => updateField("smtpSecurity", e.target.value as "SSL" | "STARTTLS")}
            >
              <option value="SSL">SSL/TLS</option>
              <option value="STARTTLS">STARTTLS</option>
            </select>
          </label>

          <div className="flex items-center gap-3 pt-5">
            <label className="relative inline-flex cursor-pointer items-center">
              <input
                type="checkbox"
                className="peer sr-only"
                checked={form.smtpAuth}
                onChange={(e) => updateField("smtpAuth", e.target.checked)}
              />
              <div className="peer h-5 w-9 rounded-full bg-slate-300 after:absolute after:left-[2px] after:top-[2px] after:h-4 after:w-4 after:rounded-full after:bg-white after:transition-all peer-checked:bg-rose-600 peer-checked:after:translate-x-full" />
            </label>
            <span className="text-sm font-semibold text-slate-700">Autenticacao SMTP</span>
          </div>
        </div>

        {form.smtpAuth && (
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <label className="block text-sm font-semibold text-slate-700">
              Usuario SMTP
              <input
                className="form-input mt-1"
                type="text"
                value={form.smtpUser}
                onChange={(e) => updateField("smtpUser", e.target.value)}
                placeholder="usuario@exemplo.com.br"
              />
            </label>

            <label className="block text-sm font-semibold text-slate-700">
              Senha SMTP
              <input
                className="form-input mt-1"
                type="password"
                autoComplete="new-password"
                value={form.smtpPass}
                onChange={(e) => updateField("smtpPass", e.target.value)}
                placeholder={senhaConfigurada ? "••••••••  (manter atual)" : "Informe a senha"}
              />
              <span className="mt-1 block text-[11px] text-slate-400">
                {senhaConfigurada
                  ? "Deixe vazio para manter a senha atual. A senha nunca e exibida."
                  : "A senha sera criptografada no servidor."}
              </span>
            </label>
          </div>
        )}
      </div>

      {/* ─── Remetente ─── */}
      <div className="mt-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="mb-4 text-sm font-bold uppercase tracking-wide text-slate-700">
          Remetente
        </h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <label className="block text-sm font-semibold text-slate-700">
            Nome do remetente
            <input
              className="form-input mt-1"
              type="text"
              value={form.senderName}
              onChange={(e) => updateField("senderName", e.target.value)}
              placeholder="SINTESE"
            />
          </label>

          <label className="block text-sm font-semibold text-slate-700">
            E-mail do remetente
            <input
              className="form-input mt-1"
              type="email"
              value={form.senderEmail}
              onChange={(e) => updateField("senderEmail", e.target.value)}
              placeholder="contato@sintese.org.br"
            />
          </label>
        </div>
      </div>

      {/* ─── Filiacao ─── */}
      <div className="mt-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="mb-4 text-sm font-bold uppercase tracking-wide text-slate-700">
          Solicitacao de filiacao
        </h2>

        <label className="block text-sm font-semibold text-slate-700">
          E-mail do setor de filiacao
          <input
            className="form-input mt-1"
            type="email"
            value={form.filiacaoDestEmail}
            onChange={(e) => updateField("filiacaoDestEmail", e.target.value)}
            placeholder="filiacaoepatrimonio@sintese.org.br"
          />
        </label>

        <div className="mt-4 space-y-3">
          <div className="flex items-center gap-3">
            <label className="relative inline-flex cursor-pointer items-center">
              <input
                type="checkbox"
                className="peer sr-only"
                checked={form.notificarSetor}
                onChange={(e) => updateField("notificarSetor", e.target.checked)}
              />
              <div className="peer h-5 w-9 rounded-full bg-slate-300 after:absolute after:left-[2px] after:top-[2px] after:h-4 after:w-4 after:rounded-full after:bg-white after:transition-all peer-checked:bg-rose-600 peer-checked:after:translate-x-full" />
            </label>
            <div>
              <span className="text-sm font-semibold text-slate-700">Notificar setor de filiacao</span>
              <p className="text-[11px] text-slate-400">Envia e-mail ao setor quando uma nova solicitacao e recebida.</p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <label className="relative inline-flex cursor-pointer items-center">
              <input
                type="checkbox"
                className="peer sr-only"
                checked={form.confirmarSolicitante}
                onChange={(e) => updateField("confirmarSolicitante", e.target.checked)}
              />
              <div className="peer h-5 w-9 rounded-full bg-slate-300 after:absolute after:left-[2px] after:top-[2px] after:h-4 after:w-4 after:rounded-full after:bg-white after:transition-all peer-checked:bg-rose-600 peer-checked:after:translate-x-full" />
            </label>
            <div>
              <span className="text-sm font-semibold text-slate-700">Confirmar ao solicitante</span>
              <p className="text-[11px] text-slate-400">Envia confirmacao de recebimento ao e-mail cadastrado do professor.</p>
            </div>
          </div>
        </div>
      </div>

      {/* ─── Ativacao ─── */}
      <div className="mt-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex items-center gap-3">
          <label className="relative inline-flex cursor-pointer items-center">
            <input
              type="checkbox"
              className="peer sr-only"
              checked={form.ativo}
              onChange={(e) => updateField("ativo", e.target.checked)}
            />
            <div className="peer h-5 w-9 rounded-full bg-slate-300 after:absolute after:left-[2px] after:top-[2px] after:h-4 after:w-4 after:rounded-full after:bg-white after:transition-all peer-checked:bg-emerald-600 peer-checked:after:translate-x-full" />
          </label>
          <div>
            <span className="text-sm font-bold text-slate-800">Ativar configuracao independente</span>
            <p className="text-[11px] text-slate-400">
              Quando ativa, os disparos de filiacao usarao esta configuracao em vez do SMTP legado.
            </p>
          </div>
        </div>
      </div>

      {/* ─── Feedback ─── */}
      {saveMessage && (
        <div className={`mt-4 rounded-lg border px-4 py-2 text-sm ${
          saveStatus === "success"
            ? "border-emerald-200 bg-emerald-50 text-emerald-700"
            : "border-red-200 bg-red-50 text-red-700"
        }`}>
          {saveMessage}
        </div>
      )}

      {testMessage && (
        <div className={`mt-3 rounded-lg border px-4 py-2 text-sm ${
          testStatus === "success"
            ? "border-blue-200 bg-blue-50 text-blue-700"
            : "border-red-200 bg-red-50 text-red-700"
        }`}>
          {testMessage}
        </div>
      )}

      {/* ─── Actions ─── */}
      <div className="mt-6 flex flex-wrap gap-3">
        <button
          type="button"
          className="btn-modern-primary"
          onClick={() => void handleSave()}
          disabled={saveStatus === "loading"}
        >
          {saveStatus === "loading" ? "Salvando..." : "Salvar configuracao"}
        </button>

        <button
          type="button"
          className="btn-secondary"
          onClick={() => void handleTest()}
          disabled={testStatus === "loading"}
        >
          {testStatus === "loading" ? "Enviando..." : "Testar envio"}
        </button>
      </div>
    </section>
  );
}
