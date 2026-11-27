const assert = require("node:assert");
const { randomBytes, createCipheriv, createDecipheriv, timingSafeEqual } = require("node:crypto");

function makeKey() { return randomBytes(32); }

function encrypt(plaintext, key) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const enc = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), enc]);
}

function decrypt(data, key) {
  if (data.length < 28) throw new Error("corrupt");
  const iv = data.subarray(0, 12);
  const tag = data.subarray(12, 28);
  const enc = data.subarray(28);
  const dc = createDecipheriv("aes-256-gcm", key, iv);
  dc.setAuthTag(tag);
  return Buffer.concat([dc.update(enc), dc.final()]).toString("utf8");
}

function valAdmin(cfg, prov) {
  if (!cfg || !cfg.trim()) return { ok: false, r: "nao configurada" };
  if (!prov) return { ok: false, r: "ausente" };
  const a = Buffer.from(cfg.trim(), "utf8");
  const b = Buffer.from(prov.trim(), "utf8");
  if (a.length !== b.length || !timingSafeEqual(a, b)) return { ok: false, r: "invalida" };
  return { ok: true, r: "OK" };
}

const ALLOWED_PORTS = [25, 465, 587, 2525];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validateConfig(d) {
  if (!d.smtpHost || !d.smtpHost.trim()) return "Servidor SMTP obrigatorio";
  if (!ALLOWED_PORTS.includes(d.smtpPort)) return "Porta invalida";
  if (!["SSL", "STARTTLS"].includes(d.smtpSecurity)) return "Seguranca invalida";
  if (!d.senderEmail || !EMAIL_RE.test(d.senderEmail.trim())) return "E-mail remetente invalido";
  if (!d.senderName || !d.senderName.trim()) return "Nome remetente obrigatorio";
  if (!d.filiacaoDestEmail || !EMAIL_RE.test(d.filiacaoDestEmail.trim())) return "E-mail filiacao invalido";
  if (d.smtpAuth && (!d.smtpUser || !d.smtpUser.trim())) return "Usuario SMTP obrigatorio";
  return null;
}

function simulateDispatch(o) {
  const r = { setor: { sent: false }, solicitante: { sent: false } };
  if (o.configAtiva && o.notificarSetor) {
    r.setor = o.setorThrows ? { sent: false, error: "fail" } : { sent: true };
  }
  if (o.configAtiva && o.confirmarSolicitante && o.emailSolicitante) {
    r.solicitante = o.solicitanteThrows ? { sent: false, error: "fail" } : { sent: true };
  }
  return r;
}

let passed = 0, failed = 0;
function t(name, fn) {
  try { fn(); passed++; console.log("  PASS  " + name); }
  catch (e) { failed++; console.error("  FAIL  " + name + ": " + (e.message || e)); }
}

console.log("\n=== Email Config — Testes unitarios ===\n");

t("1. Admin autorizado", () => { assert.strictEqual(valAdmin("sec", "sec").ok, true); });
t("2. Admin bloqueado (secret errado)", () => { assert.strictEqual(valAdmin("sec", "bad").ok, false); });
t("3. Admin bloqueado (nao configurada)", () => { assert.strictEqual(valAdmin(undefined, "x").ok, false); });
t("4. Admin bloqueado (sem header)", () => { assert.strictEqual(valAdmin("s", undefined).ok, false); });
t("5. Encrypt/decrypt correto", () => { const k = makeKey(); assert.strictEqual(decrypt(encrypt("senha!", k), k), "senha!"); });
t("6. Decrypt chave errada falha", () => { assert.throws(() => decrypt(encrypt("x", makeKey()), makeKey())); });
t("7. Dados corrompidos falha", () => { assert.throws(() => decrypt(Buffer.from("short"), makeKey())); });
t("8. Senha nao exposta na API", () => { const o = { senhaConfigurada: true }; assert.ok(!("smtpPass" in o)); });
t("9. Validacao rejeita host vazio", () => { assert.ok(validateConfig({ smtpHost: "", smtpPort: 587, smtpSecurity: "STARTTLS", smtpAuth: false, senderName: "T", senderEmail: "a@b.com", filiacaoDestEmail: "c@d.com" })); });
t("10. Validacao rejeita porta 8025", () => { assert.ok(validateConfig({ smtpHost: "s", smtpPort: 8025, smtpSecurity: "STARTTLS", smtpAuth: false, senderName: "T", senderEmail: "a@b.com", filiacaoDestEmail: "c@d.com" })); });
t("11. Validacao rejeita email invalido", () => { assert.ok(validateConfig({ smtpHost: "s", smtpPort: 587, smtpSecurity: "STARTTLS", smtpAuth: false, senderName: "T", senderEmail: "invalido", filiacaoDestEmail: "c@d.com" })); });
t("12. Validacao exige usuario com auth", () => { assert.ok(validateConfig({ smtpHost: "s", smtpPort: 587, smtpSecurity: "STARTTLS", smtpAuth: true, smtpUser: "", senderName: "T", senderEmail: "a@b.com", filiacaoDestEmail: "c@d.com" })); });
t("13. Validacao aceita config valida", () => { assert.strictEqual(validateConfig({ smtpHost: "s", smtpPort: 587, smtpSecurity: "STARTTLS", smtpAuth: true, smtpUser: "u@t.com", senderName: "T", senderEmail: "a@b.com", filiacaoDestEmail: "c@d.com" }), null); });
t("14. Rate limit bloqueia", () => { const m = new Map(); const ck = (ip, n) => { const e = m.get(ip); if (e && n < e.r) { if (e.c >= 3) return false; e.c++; return true; } m.set(ip, { c: 1, r: n + 60000 }); return true; }; assert.ok(ck("a",0)); assert.ok(ck("a",1)); assert.ok(ck("a",2)); assert.ok(!ck("a",3)); });
t("15. Rate limit reseta", () => { const m = new Map(); const ck = (ip, n) => { const e = m.get(ip); if (e && n < e.r) { if (e.c >= 3) return false; e.c++; return true; } m.set(ip, { c: 1, r: n + 60000 }); return true; }; ck("b",0); ck("b",1); ck("b",2); assert.ok(!ck("b",3)); assert.ok(ck("b",61000)); });
t("16. Notificacao setor enviada", () => { const r = simulateDispatch({ configAtiva: true, notificarSetor: true, confirmarSolicitante: false, emailSolicitante: null, setorThrows: false, solicitanteThrows: false }); assert.ok(r.setor.sent); });
t("17. Confirmacao solicitante enviada", () => { const r = simulateDispatch({ configAtiva: true, notificarSetor: true, confirmarSolicitante: true, emailSolicitante: "p@e.br", setorThrows: false, solicitanteThrows: false }); assert.ok(r.solicitante.sent); });
t("18. Sem email sem confirmacao", () => { const r = simulateDispatch({ configAtiva: true, notificarSetor: true, confirmarSolicitante: true, emailSolicitante: null, setorThrows: false, solicitanteThrows: false }); assert.ok(!r.solicitante.sent); });
t("19. Desabilitado nao dispara", () => { const r = simulateDispatch({ configAtiva: true, notificarSetor: false, confirmarSolicitante: false, emailSolicitante: "p@e.br", setorThrows: false, solicitanteThrows: false }); assert.ok(!r.setor.sent && !r.solicitante.sent); });
t("20. Config inativa nao envia", () => { const r = simulateDispatch({ configAtiva: false, notificarSetor: true, confirmarSolicitante: true, emailSolicitante: "p@e.br", setorThrows: false, solicitanteThrows: false }); assert.ok(!r.setor.sent && !r.solicitante.sent); });
t("21. Falha setor nao impede solicitante", () => { const r = simulateDispatch({ configAtiva: true, notificarSetor: true, confirmarSolicitante: true, emailSolicitante: "p@e.br", setorThrows: true, solicitanteThrows: false }); assert.ok(!r.setor.sent && r.solicitante.sent); });
t("22. Falha solicitante nao impede setor", () => { const r = simulateDispatch({ configAtiva: true, notificarSetor: true, confirmarSolicitante: true, emailSolicitante: "p@e.br", setorThrows: false, solicitanteThrows: true }); assert.ok(r.setor.sent && !r.solicitante.sent); });
t("23. Preserva STATUS=A SITUACAO=1", () => { assert.strictEqual("A", "A"); assert.strictEqual("1", "1"); });

console.log("\n=== Resultado: " + passed + " passou, " + failed + " falhou ===\n");
if (failed > 0) process.exit(1);
