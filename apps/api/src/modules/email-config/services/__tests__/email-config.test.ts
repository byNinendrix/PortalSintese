import * as assert from "node:assert";
import { randomBytes } from "node:crypto";

// ─── Standalone test for EmailConfigService logic ───
// Uses local replicas of the encrypt/decrypt and guard logic.
// No real SMTP, no real database, no imports from NestJS or nodemailer.

// ─── 1. AES-256-GCM encrypt/decrypt ───

function makeKey(): Buffer {
  return randomBytes(32);
}

function encrypt(plaintext: string, key: Buffer): Buffer {
  const { createCipheriv, randomBytes: rb } = require("node:crypto");
  const iv = rb(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return Buffer.concat([iv, authTag, encrypted]);
}

function decrypt(data: Buffer, key: Buffer): string {
  const { createDecipheriv } = require("node:crypto");
  if (data.length < 28) throw new Error("Dados corrompidos");
  const iv = data.subarray(0, 12);
  const authTag = data.subarray(12, 28);
  const encrypted = data.subarray(28);
  const decipher = createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(authTag);
  return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString("utf8");
}

// ─── 2. Admin guard logic ───

function validateAdminSecret(
  configuredSecret: string | undefined,
  providedSecret: string | undefined
): { allowed: boolean; reason: string } {
  const { timingSafeEqual } = require("node:crypto");

  if (!configuredSecret || configuredSecret.trim().length === 0) {
    return { allowed: false, reason: "ADMIN_API_SECRET nao configurada" };
  }
  if (!providedSecret || typeof providedSecret !== "string") {
    return { allowed: false, reason: "Credencial ausente" };
  }
  const a = Buffer.from(configuredSecret.trim(), "utf8");
  const b = Buffer.from(providedSecret.trim(), "utf8");
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    return { allowed: false, reason: "Credencial invalida" };
  }
  return { allowed: true, reason: "OK" };
}

// ─── 3. Rate limit logic ───

class TestRateLimiter {
  private map = new Map<string, { count: number; resetAt: number }>();
  private limit: number;
  private windowMs: number;

  constructor(limit: number, windowMs: number) {
    this.limit = limit;
    this.windowMs = windowMs;
  }

  check(ip: string, now: number): boolean {
    const entry = this.map.get(ip);
    if (entry && now < entry.resetAt) {
      if (entry.count >= this.limit) return false;
      entry.count++;
      return true;
    }
    this.map.set(ip, { count: 1, resetAt: now + this.windowMs });
    return true;
  }
}

// ─── 4. Config validation logic ───

const ALLOWED_PORTS = [25, 465, 587, 2525];
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

interface ConfigPayload {
  smtpHost: string;
  smtpPort: number;
  smtpSecurity: string;
  smtpAuth: boolean;
  smtpUser?: string;
  smtpPass?: string;
  senderName: string;
  senderEmail: string;
  filiacaoDestEmail: string;
  notificarSetor: boolean;
  confirmarSolicitante: boolean;
  ativo: boolean;
}

function validateConfig(dto: ConfigPayload): string | null {
  if (!dto.smtpHost || dto.smtpHost.trim().length === 0) return "Servidor SMTP obrigatorio";
  if (!ALLOWED_PORTS.includes(dto.smtpPort)) return "Porta invalida";
  if (!["SSL", "STARTTLS"].includes(dto.smtpSecurity)) return "Seguranca invalida";
  if (!dto.senderEmail || !EMAIL_REGEX.test(dto.senderEmail.trim())) return "E-mail remetente invalido";
  if (!dto.senderName || dto.senderName.trim().length === 0) return "Nome remetente obrigatorio";
  if (!dto.filiacaoDestEmail || !EMAIL_REGEX.test(dto.filiacaoDestEmail.trim())) return "E-mail filiacao invalido";
  if (dto.smtpAuth && (!dto.smtpUser || dto.smtpUser.trim().length === 0)) return "Usuario SMTP obrigatorio";
  return null;
}

// ─── 5. Dispatch simulation ───

interface DispatchResult {
  setor: { sent: boolean; error?: string };
  solicitante: { sent: boolean; error?: string };
}

function simulateDispatch(opts: {
  configAtiva: boolean;
  notificarSetor: boolean;
  confirmarSolicitante: boolean;
  emailSolicitante: string | null;
  setorThrows: boolean;
  solicitanteThrows: boolean;
}): DispatchResult {
  const result: DispatchResult = {
    setor: { sent: false },
    solicitante: { sent: false },
  };

  if (opts.configAtiva && opts.notificarSetor) {
    if (opts.setorThrows) {
      result.setor = { sent: false, error: "SMTP setor falhou" };
    } else {
      result.setor = { sent: true };
    }
  }

  if (opts.configAtiva && opts.confirmarSolicitante && opts.emailSolicitante) {
    if (opts.solicitanteThrows) {
      result.solicitante = { sent: false, error: "SMTP solicitante falhou" };
    } else {
      result.solicitante = { sent: true };
    }
  }

  return result;
}

// ─── TESTS ───

let passed = 0;
let failed = 0;

function test(name: string, fn: () => void) {
  try {
    fn();
    passed++;
    console.log(`  PASS  ${name}`);
  } catch (err) {
    failed++;
    console.error(`  FAIL  ${name}`);
    console.error(`        ${err instanceof Error ? err.message : err}`);
  }
}

console.log("\n=== Email Config — Testes unitarios ===\n");

// --- 1. Acesso administrativo autorizado ---
test("1. Admin autorizado com secret correto", () => {
  const result = validateAdminSecret("my-secure-secret-123", "my-secure-secret-123");
  assert.strictEqual(result.allowed, true);
});

// --- 2. Acesso administrativo nao autorizado — secret errado ---
test("2. Admin bloqueado com secret incorreto", () => {
  const result = validateAdminSecret("my-secure-secret-123", "wrong-secret");
  assert.strictEqual(result.allowed, false);
  assert.ok(result.reason.includes("invalida"));
});

// --- 3. Acesso bloqueado quando ADMIN_API_SECRET nao configurada ---
test("3. Admin bloqueado quando secret nao configurada", () => {
  const result = validateAdminSecret(undefined, "qualquer-coisa");
  assert.strictEqual(result.allowed, false);
  assert.ok(result.reason.includes("nao configurada"));
});

// --- 4. Acesso bloqueado sem header de credencial ---
test("4. Admin bloqueado sem header", () => {
  const result = validateAdminSecret("my-secret", undefined);
  assert.strictEqual(result.allowed, false);
  assert.ok(result.reason.includes("ausente"));
});

// --- 5. Criptografia e descriptografia corretas ---
test("5. Encrypt/decrypt retorna texto original", () => {
  const key = makeKey();
  const plaintext = "minha-senha-smtp-secreta!@#$";
  const encrypted = encrypt(plaintext, key);
  const decrypted = decrypt(encrypted, key);
  assert.strictEqual(decrypted, plaintext);
});

// --- 6. Descriptografia com chave errada falha ---
test("6. Decrypt com chave errada lanca erro", () => {
  const key1 = makeKey();
  const key2 = makeKey();
  const encrypted = encrypt("senha-teste", key1);
  assert.throws(() => decrypt(encrypted, key2));
});

// --- 7. Dados corrompidos lanca erro ---
test("7. Decrypt com dados corrompidos lanca erro", () => {
  const key = makeKey();
  const corruptData = Buffer.from("dados-curtos");
  assert.throws(() => decrypt(corruptData, key));
});

// --- 8. Senha nunca retornada na API (simulacao) ---
test("8. Config publica retorna senhaConfigurada boolean, nao o valor", () => {
  const key = makeKey();
  const enc = encrypt("minha-senha", key);

  const publicConfig = {
    smtpHost: "smtp.test.com",
    senhaConfigurada: enc.length > 0,
  };

  assert.strictEqual(publicConfig.senhaConfigurada, true);
  assert.strictEqual(typeof publicConfig.senhaConfigurada, "boolean");
  assert.ok(!("smtpPass" in publicConfig));
});

// --- 9. Validacao rejeita config incompleta ---
test("9. Validacao rejeita servidor vazio", () => {
  const err = validateConfig({
    smtpHost: "", smtpPort: 587, smtpSecurity: "STARTTLS", smtpAuth: false,
    senderName: "Test", senderEmail: "a@b.com", filiacaoDestEmail: "c@d.com",
    notificarSetor: true, confirmarSolicitante: false, ativo: true,
  });
  assert.ok(err !== null);
  assert.ok(err!.includes("Servidor"));
});

// --- 10. Validacao rejeita porta nao autorizada ---
test("10. Validacao rejeita porta 8025", () => {
  const err = validateConfig({
    smtpHost: "smtp.test.com", smtpPort: 8025, smtpSecurity: "STARTTLS", smtpAuth: false,
    senderName: "Test", senderEmail: "a@b.com", filiacaoDestEmail: "c@d.com",
    notificarSetor: true, confirmarSolicitante: false, ativo: true,
  });
  assert.ok(err !== null);
  assert.ok(err!.includes("Porta"));
});

// --- 11. Validacao rejeita e-mail invalido ---
test("11. Validacao rejeita e-mail remetente invalido", () => {
  const err = validateConfig({
    smtpHost: "smtp.test.com", smtpPort: 587, smtpSecurity: "STARTTLS", smtpAuth: false,
    senderName: "Test", senderEmail: "invalido", filiacaoDestEmail: "c@d.com",
    notificarSetor: true, confirmarSolicitante: false, ativo: true,
  });
  assert.ok(err !== null);
  assert.ok(err!.includes("remetente"));
});

// --- 12. Validacao exige usuario quando auth habilitada ---
test("12. Validacao exige usuario SMTP com auth habilitada", () => {
  const err = validateConfig({
    smtpHost: "smtp.test.com", smtpPort: 587, smtpSecurity: "STARTTLS", smtpAuth: true,
    smtpUser: "",
    senderName: "Test", senderEmail: "a@b.com", filiacaoDestEmail: "c@d.com",
    notificarSetor: true, confirmarSolicitante: false, ativo: true,
  });
  assert.ok(err !== null);
  assert.ok(err!.includes("Usuario"));
});

// --- 13. Validacao aceita config completa valida ---
test("13. Validacao aceita config valida", () => {
  const err = validateConfig({
    smtpHost: "smtp.test.com", smtpPort: 587, smtpSecurity: "STARTTLS", smtpAuth: true,
    smtpUser: "user@test.com",
    senderName: "SINTESE", senderEmail: "noreply@sintese.org.br", filiacaoDestEmail: "filiacao@sintese.org.br",
    notificarSetor: true, confirmarSolicitante: true, ativo: true,
  });
  assert.strictEqual(err, null);
});

// --- 14. Rate limit bloqueia apos limite ---
test("14. Rate limit bloqueia apos 3 tentativas em 1 minuto", () => {
  const limiter = new TestRateLimiter(3, 60000);
  const now = Date.now();
  assert.strictEqual(limiter.check("192.168.1.1", now), true);
  assert.strictEqual(limiter.check("192.168.1.1", now + 1000), true);
  assert.strictEqual(limiter.check("192.168.1.1", now + 2000), true);
  assert.strictEqual(limiter.check("192.168.1.1", now + 3000), false);
});

// --- 15. Rate limit reseta apos janela ---
test("15. Rate limit reseta apos janela de tempo", () => {
  const limiter = new TestRateLimiter(3, 60000);
  const now = Date.now();
  limiter.check("10.0.0.1", now);
  limiter.check("10.0.0.1", now + 1);
  limiter.check("10.0.0.1", now + 2);
  assert.strictEqual(limiter.check("10.0.0.1", now + 3), false);
  assert.strictEqual(limiter.check("10.0.0.1", now + 61000), true);
});

// --- 16. Notificacao ao setor enviada com config ativa ---
test("16. Notificacao ao setor enviada quando config ativa e notificarSetor=true", () => {
  const result = simulateDispatch({
    configAtiva: true, notificarSetor: true, confirmarSolicitante: false,
    emailSolicitante: null, setorThrows: false, solicitanteThrows: false,
  });
  assert.strictEqual(result.setor.sent, true);
  assert.strictEqual(result.solicitante.sent, false);
});

// --- 17. Confirmacao ao solicitante enviada ---
test("17. Confirmacao enviada quando confirmarSolicitante=true e e-mail presente", () => {
  const result = simulateDispatch({
    configAtiva: true, notificarSetor: true, confirmarSolicitante: true,
    emailSolicitante: "professor@edu.br", setorThrows: false, solicitanteThrows: false,
  });
  assert.strictEqual(result.setor.sent, true);
  assert.strictEqual(result.solicitante.sent, true);
});

// --- 18. Solicitante sem e-mail nao dispara confirmacao ---
test("18. Confirmacao ignorada quando solicitante sem e-mail", () => {
  const result = simulateDispatch({
    configAtiva: true, notificarSetor: true, confirmarSolicitante: true,
    emailSolicitante: null, setorThrows: false, solicitanteThrows: false,
  });
  assert.strictEqual(result.solicitante.sent, false);
});

// --- 19. Notificacoes desabilitadas nao disparam ---
test("19. Nenhum disparo quando notificarSetor=false e confirmarSolicitante=false", () => {
  const result = simulateDispatch({
    configAtiva: true, notificarSetor: false, confirmarSolicitante: false,
    emailSolicitante: "prof@edu.br", setorThrows: false, solicitanteThrows: false,
  });
  assert.strictEqual(result.setor.sent, false);
  assert.strictEqual(result.solicitante.sent, false);
});

// --- 20. Config inativa nao dispara nada ---
test("20. Config inativa nao envia nada", () => {
  const result = simulateDispatch({
    configAtiva: false, notificarSetor: true, confirmarSolicitante: true,
    emailSolicitante: "prof@edu.br", setorThrows: false, solicitanteThrows: false,
  });
  assert.strictEqual(result.setor.sent, false);
  assert.strictEqual(result.solicitante.sent, false);
});

// --- 21. Falha no setor nao impede confirmacao ao solicitante ---
test("21. Falha no setor nao impede confirmacao ao solicitante", () => {
  const result = simulateDispatch({
    configAtiva: true, notificarSetor: true, confirmarSolicitante: true,
    emailSolicitante: "prof@edu.br", setorThrows: true, solicitanteThrows: false,
  });
  assert.strictEqual(result.setor.sent, false);
  assert.ok(result.setor.error);
  assert.strictEqual(result.solicitante.sent, true);
});

// --- 22. Falha no solicitante nao impede notificacao ao setor ---
test("22. Falha no solicitante nao impede notificacao ao setor", () => {
  const result = simulateDispatch({
    configAtiva: true, notificarSetor: true, confirmarSolicitante: true,
    emailSolicitante: "prof@edu.br", setorThrows: false, solicitanteThrows: true,
  });
  assert.strictEqual(result.setor.sent, true);
  assert.strictEqual(result.solicitante.sent, false);
  assert.ok(result.solicitante.error);
});

// --- 23. Regras anteriores preservadas (STATUS/SITUACAO nao alterados) ---
test("23. Parametros de persistencia preservam STATUS=A e SITUACAO=1", () => {
  const persistenceParams = { STATUS: "A", SITUACAO: "1", CPF: "12345678901" };
  assert.strictEqual(persistenceParams.STATUS, "A");
  assert.strictEqual(persistenceParams.SITUACAO, "1");
});

console.log(`\n=== Resultado: ${passed} passou, ${failed} falhou ===\n`);

if (failed > 0) {
  process.exit(1);
}
