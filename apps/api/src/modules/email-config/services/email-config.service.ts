import { BadRequestException, Injectable, InternalServerErrorException, Logger } from "@nestjs/common";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import * as nodemailer from "nodemailer";
import { LegacyDatabaseService } from "../../../infra/legacy-database/legacy-database.service";
import { renderPortalEmailTemplate } from "../../../shared/email/portal-email.template";
import { SaveEmailConfigDto } from "../dto/save-email-config.dto";

interface PortalEmailConfigRow {
  ID: number;
  SMTP_HOST: string | null;
  SMTP_PORT: number | null;
  SMTP_SECURITY: string | null;
  SMTP_AUTH: boolean | number | null;
  SMTP_USER: string | null;
  SMTP_PASS_ENC: Buffer | null;
  SENDER_NAME: string | null;
  SENDER_EMAIL: string | null;
  FILIACAO_DEST_EMAIL: string | null;
  NOTIFICAR_SETOR: boolean | number | null;
  CONFIRMAR_SOLICITANTE: boolean | number | null;
  ATIVO: boolean | number | null;
}

export interface EmailConfigPublic {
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

export interface SmtpSettings {
  host: string;
  port: number;
  security: "SSL" | "STARTTLS";
  auth: boolean;
  user: string;
  pass: string;
  senderName: string;
  senderEmail: string;
  filiacaoDestEmail: string;
  notificarSetor: boolean;
  confirmarSolicitante: boolean;
  ativo: boolean;
}

const ALLOWED_SMTP_PORTS = [25, 465, 587, 2525];

@Injectable()
export class EmailConfigService {
  private readonly logger = new Logger(EmailConfigService.name);

  private readonly testRateMap = new Map<string, { count: number; resetAt: number }>();
  private readonly TEST_RATE_LIMIT = 3;
  private readonly TEST_RATE_WINDOW_MS = 60_000;

  constructor(private readonly legacyDatabaseService: LegacyDatabaseService) {}

  // ─── Criptografia AES-256-GCM ───

  private getEncryptionKey(): Buffer {
    const keyHex = process.env.EMAIL_ENCRYPTION_KEY;
    if (!keyHex || keyHex.trim().length === 0) {
      throw new InternalServerErrorException("EMAIL_ENCRYPTION_KEY nao configurada.");
    }
    const key = Buffer.from(keyHex.trim(), "hex");
    if (key.length !== 32) {
      throw new InternalServerErrorException("EMAIL_ENCRYPTION_KEY deve ter 32 bytes (64 caracteres hex).");
    }
    return key;
  }

  encrypt(plaintext: string): Buffer {
    const key = this.getEncryptionKey();
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", key, iv);
    const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
    const authTag = cipher.getAuthTag();
    return Buffer.concat([iv, authTag, encrypted]);
  }

  decrypt(data: Buffer): string {
    const key = this.getEncryptionKey();
    if (data.length < 28) {
      throw new InternalServerErrorException("Dados criptografados corrompidos.");
    }
    const iv = data.subarray(0, 12);
    const authTag = data.subarray(12, 28);
    const encrypted = data.subarray(28);
    const decipher = createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(authTag);
    return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString("utf8");
  }

  // ─── Helpers ───

  private toBool(value: boolean | number | string | null | undefined): boolean {
    if (typeof value === "boolean") return value;
    if (typeof value === "number") return value === 1;
    const s = String(value ?? "").trim().toLowerCase();
    return s === "1" || s === "true" || s === "s" || s === "sim";
  }

  private normalizeSecurity(value: string | null | undefined): "SSL" | "STARTTLS" {
    const upper = (value ?? "").trim().toUpperCase();
    return upper === "SSL" ? "SSL" : "STARTTLS";
  }

  // ─── CRUD ───

  async getConfig(): Promise<EmailConfigPublic | null> {
    const rows = await this.legacyDatabaseService.query<PortalEmailConfigRow>(`
      Select Top 1
        ID, SMTP_HOST, SMTP_PORT, SMTP_SECURITY, SMTP_AUTH, SMTP_USER, SMTP_PASS_ENC,
        SENDER_NAME, SENDER_EMAIL, FILIACAO_DEST_EMAIL,
        NOTIFICAR_SETOR, CONFIRMAR_SOLICITANTE, ATIVO
      From dbo.PORTAL_EMAIL_CONFIG
      Order By ID Desc
    `);

    if (rows.length === 0) return null;

    const row = rows[0];
    return {
      smtpHost: row.SMTP_HOST?.trim() ?? "",
      smtpPort: Number(row.SMTP_PORT ?? 587),
      smtpSecurity: this.normalizeSecurity(row.SMTP_SECURITY),
      smtpAuth: this.toBool(row.SMTP_AUTH),
      smtpUser: row.SMTP_USER?.trim() ?? "",
      senhaConfigurada: row.SMTP_PASS_ENC !== null && row.SMTP_PASS_ENC.length > 0,
      senderName: row.SENDER_NAME?.trim() ?? "",
      senderEmail: row.SENDER_EMAIL?.trim() ?? "",
      filiacaoDestEmail: row.FILIACAO_DEST_EMAIL?.trim() ?? "filiacaoepatrimonio@sintese.org.br",
      notificarSetor: this.toBool(row.NOTIFICAR_SETOR),
      confirmarSolicitante: this.toBool(row.CONFIRMAR_SOLICITANTE),
      ativo: this.toBool(row.ATIVO),
    };
  }

  async getSmtpSettings(): Promise<SmtpSettings | null> {
    const rows = await this.legacyDatabaseService.query<PortalEmailConfigRow>(`
      Select Top 1
        ID, SMTP_HOST, SMTP_PORT, SMTP_SECURITY, SMTP_AUTH, SMTP_USER, SMTP_PASS_ENC,
        SENDER_NAME, SENDER_EMAIL, FILIACAO_DEST_EMAIL,
        NOTIFICAR_SETOR, CONFIRMAR_SOLICITANTE, ATIVO
      From dbo.PORTAL_EMAIL_CONFIG
      Where ATIVO = 1
      Order By ID Desc
    `);

    if (rows.length === 0) return null;

    const row = rows[0];
    let pass = "";
    if (row.SMTP_PASS_ENC && row.SMTP_PASS_ENC.length > 0) {
      try {
        pass = this.decrypt(row.SMTP_PASS_ENC);
      } catch (err) {
        this.logger.error(`Falha ao descriptografar senha SMTP: ${err instanceof Error ? err.message : "erro"}`);
        return null;
      }
    }

    return {
      host: row.SMTP_HOST?.trim() ?? "",
      port: Number(row.SMTP_PORT ?? 587),
      security: this.normalizeSecurity(row.SMTP_SECURITY),
      auth: this.toBool(row.SMTP_AUTH),
      user: row.SMTP_USER?.trim() ?? "",
      pass,
      senderName: row.SENDER_NAME?.trim() ?? "SINTESE",
      senderEmail: row.SENDER_EMAIL?.trim() ?? "",
      filiacaoDestEmail: row.FILIACAO_DEST_EMAIL?.trim() ?? "filiacaoepatrimonio@sintese.org.br",
      notificarSetor: this.toBool(row.NOTIFICAR_SETOR),
      confirmarSolicitante: this.toBool(row.CONFIRMAR_SOLICITANTE),
      ativo: true,
    };
  }

  async saveConfig(dto: SaveEmailConfigDto): Promise<{ success: boolean; message: string }> {
    this.validateConfig(dto);

    const existing = await this.legacyDatabaseService.query<{ ID: number }>(`
      Select Top 1 ID From dbo.PORTAL_EMAIL_CONFIG Order By ID Desc
    `);

    let passEncParam: Buffer | null = null;
    if (dto.smtpPass && dto.smtpPass.trim().length > 0) {
      passEncParam = this.encrypt(dto.smtpPass.trim());
    }

    if (existing.length > 0) {
      const id = existing[0].ID;
      const passClause = passEncParam !== null ? ", SMTP_PASS_ENC = @SMTP_PASS_ENC" : "";

      const params: Record<string, unknown> = {
        ID: id,
        SMTP_HOST: dto.smtpHost.trim(),
        SMTP_PORT: dto.smtpPort,
        SMTP_SECURITY: dto.smtpSecurity,
        SMTP_AUTH: dto.smtpAuth ? 1 : 0,
        SMTP_USER: dto.smtpUser?.trim() ?? null,
        SENDER_NAME: dto.senderName.trim(),
        SENDER_EMAIL: dto.senderEmail.trim(),
        FILIACAO_DEST_EMAIL: dto.filiacaoDestEmail.trim(),
        NOTIFICAR_SETOR: dto.notificarSetor ? 1 : 0,
        CONFIRMAR_SOLICITANTE: dto.confirmarSolicitante ? 1 : 0,
        ATIVO: dto.ativo ? 1 : 0,
      };

      if (passEncParam !== null) {
        params.SMTP_PASS_ENC = passEncParam;
      }

      await this.legacyDatabaseService.query(`
        Update dbo.PORTAL_EMAIL_CONFIG
        Set
          SMTP_HOST = @SMTP_HOST,
          SMTP_PORT = @SMTP_PORT,
          SMTP_SECURITY = @SMTP_SECURITY,
          SMTP_AUTH = @SMTP_AUTH,
          SMTP_USER = @SMTP_USER,
          SENDER_NAME = @SENDER_NAME,
          SENDER_EMAIL = @SENDER_EMAIL,
          FILIACAO_DEST_EMAIL = @FILIACAO_DEST_EMAIL,
          NOTIFICAR_SETOR = @NOTIFICAR_SETOR,
          CONFIRMAR_SOLICITANTE = @CONFIRMAR_SOLICITANTE,
          ATIVO = @ATIVO,
          ATUALIZADO_EM = GETDATE()
          ${passClause}
        Where ID = @ID
      `, params);

      this.logger.log("[EMAIL_CONFIG] Configuracao atualizada.");
    } else {
      if (!passEncParam) {
        throw new BadRequestException("Senha SMTP e obrigatoria na primeira configuracao.");
      }

      await this.legacyDatabaseService.query(`
        Insert Into dbo.PORTAL_EMAIL_CONFIG
          (SMTP_HOST, SMTP_PORT, SMTP_SECURITY, SMTP_AUTH, SMTP_USER, SMTP_PASS_ENC,
           SENDER_NAME, SENDER_EMAIL, FILIACAO_DEST_EMAIL,
           NOTIFICAR_SETOR, CONFIRMAR_SOLICITANTE, ATIVO)
        Values
          (@SMTP_HOST, @SMTP_PORT, @SMTP_SECURITY, @SMTP_AUTH, @SMTP_USER, @SMTP_PASS_ENC,
           @SENDER_NAME, @SENDER_EMAIL, @FILIACAO_DEST_EMAIL,
           @NOTIFICAR_SETOR, @CONFIRMAR_SOLICITANTE, @ATIVO)
      `, {
        SMTP_HOST: dto.smtpHost.trim(),
        SMTP_PORT: dto.smtpPort,
        SMTP_SECURITY: dto.smtpSecurity,
        SMTP_AUTH: dto.smtpAuth ? 1 : 0,
        SMTP_USER: dto.smtpUser?.trim() ?? null,
        SMTP_PASS_ENC: passEncParam,
        SENDER_NAME: dto.senderName.trim(),
        SENDER_EMAIL: dto.senderEmail.trim(),
        FILIACAO_DEST_EMAIL: dto.filiacaoDestEmail.trim(),
        NOTIFICAR_SETOR: dto.notificarSetor ? 1 : 0,
        CONFIRMAR_SOLICITANTE: dto.confirmarSolicitante ? 1 : 0,
        ATIVO: dto.ativo ? 1 : 0,
      });

      this.logger.log("[EMAIL_CONFIG] Primeira configuracao criada.");
    }

    return { success: true, message: "Configuracao salva com sucesso." };
  }

  // ─── Validação ───

  private validateConfig(dto: SaveEmailConfigDto): void {
    if (!dto.smtpHost || dto.smtpHost.trim().length === 0) {
      throw new BadRequestException("Servidor SMTP e obrigatorio.");
    }

    if (!ALLOWED_SMTP_PORTS.includes(dto.smtpPort)) {
      throw new BadRequestException(`Porta SMTP deve ser uma das seguintes: ${ALLOWED_SMTP_PORTS.join(", ")}.`);
    }

    if (!dto.smtpSecurity || !["SSL", "STARTTLS"].includes(dto.smtpSecurity)) {
      throw new BadRequestException("Seguranca SMTP deve ser SSL ou STARTTLS.");
    }

    if (!dto.senderEmail || dto.senderEmail.trim().length === 0) {
      throw new BadRequestException("E-mail do remetente e obrigatorio.");
    }

    if (!dto.senderName || dto.senderName.trim().length === 0) {
      throw new BadRequestException("Nome do remetente e obrigatorio.");
    }

    if (!dto.filiacaoDestEmail || dto.filiacaoDestEmail.trim().length === 0) {
      throw new BadRequestException("E-mail do setor de filiacao e obrigatorio.");
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(dto.senderEmail.trim())) {
      throw new BadRequestException("E-mail do remetente invalido.");
    }
    if (!emailRegex.test(dto.filiacaoDestEmail.trim())) {
      throw new BadRequestException("E-mail do setor de filiacao invalido.");
    }

    if (dto.smtpAuth && (!dto.smtpUser || dto.smtpUser.trim().length === 0)) {
      throw new BadRequestException("Usuario SMTP e obrigatorio quando autenticacao esta habilitada.");
    }
  }

  // ─── Teste de envio ───

  async sendTestEmail(ip: string): Promise<{ success: boolean; message: string }> {
    this.enforceTestRateLimit(ip);

    const settings = await this.getSmtpSettings();
    if (!settings) {
      throw new BadRequestException("Configuracao SMTP nao encontrada ou inativa. Salve e ative a configuracao antes de testar.");
    }

    const transporter = this.createTransporter(settings);

    try {
      await transporter.verify();
    } catch (err) {
      const detail = err instanceof Error ? err.message : "erro desconhecido";
      this.logger.warn(`[SMTP_TEST] Falha na verificacao. ip=${ip} detail=${detail}`);
      throw new BadRequestException(`Falha na conexao SMTP: ${detail}`);
    }

    const html = renderPortalEmailTemplate({
      title: "Teste de Configuracao SMTP",
      subtitle: "Portal SINTESE",
      tone: "info",
      identificationLabel: "Status",
      identificationValue: "Conexao verificada",
      contentHtml: `
        <p style="margin:0 0 12px 0;">Este e-mail confirma que a configuracao SMTP do Portal SINTESE esta funcionando corretamente.</p>
        <p style="margin:0;">Servidor: ${settings.host}:${settings.port} (${settings.security})</p>
      `,
      footerText: "Portal do Filiad@ | SINTESE — Teste de configuracao",
    });

    const testTo = settings.filiacaoDestEmail;

    try {
      await transporter.sendMail({
        from: `"${settings.senderName}" <${settings.senderEmail}>`,
        to: testTo,
        subject: "Teste de Configuracao SMTP — Portal SINTESE",
        text: `Teste de configuracao SMTP realizado com sucesso. Servidor: ${settings.host}:${settings.port} (${settings.security})`,
        html,
      });
    } catch (err) {
      const detail = err instanceof Error ? err.message : "erro desconhecido";
      this.logger.warn(`[SMTP_TEST] Falha no envio. ip=${ip} detail=${detail}`);
      throw new BadRequestException(`Falha ao enviar e-mail de teste: ${detail}`);
    }

    this.logger.log(`[AUDIT][SMTP_TEST] ip=${ip} to=${testTo} success=true`);
    return { success: true, message: `E-mail de teste enviado para ${testTo}.` };
  }

  // ─── Rate limit ───

  private enforceTestRateLimit(ip: string): void {
    const now = Date.now();
    const entry = this.testRateMap.get(ip);

    if (entry && now < entry.resetAt) {
      if (entry.count >= this.TEST_RATE_LIMIT) {
        throw new BadRequestException("Limite de testes de e-mail atingido. Aguarde 1 minuto.");
      }
      entry.count++;
    } else {
      this.testRateMap.set(ip, { count: 1, resetAt: now + this.TEST_RATE_WINDOW_MS });
    }
  }

  // ─── Transporter factory ───

  createTransporter(settings: SmtpSettings): nodemailer.Transporter {
    const secure = settings.security === "SSL";

    return nodemailer.createTransport({
      host: settings.host,
      port: settings.port,
      secure,
      auth: settings.auth
        ? { user: settings.user, pass: settings.pass }
        : undefined,
      tls: {
        rejectUnauthorized: false,
      },
    });
  }

  // ─── Envio de filiação (setor) ───

  async sendFiliacaoSetorNotification(protocolo: string): Promise<void> {
    const settings = await this.getSmtpSettings();
    if (!settings || !settings.notificarSetor) {
      return;
    }

    const transporter = this.createTransporter(settings);

    const html = renderPortalEmailTemplate({
      title: "Nova Solicitacao de Filiacao",
      subtitle: "Avaliacao pendente",
      tone: "info",
      identificationLabel: "Protocolo",
      identificationValue: protocolo,
      contentHtml: `
        <p style="margin:0 0 12px 0;">Uma nova solicitacao de filiacao foi enviada pelo portal e esta disponivel para avaliacao.</p>
        <p style="margin:0;">Acesse o sistema para analisar e tomar as providencias necessarias.</p>
      `,
      footerText: "Portal do Filiad@ | SINTESE",
    });

    await transporter.sendMail({
      from: `"${settings.senderName}" <${settings.senderEmail}>`,
      to: settings.filiacaoDestEmail,
      subject: `Nova Solicitacao de Filiacao - Protocolo ${protocolo}`,
      text: `Nova solicitacao de filiacao disponivel para avaliacao.\nProtocolo: ${protocolo}\n\nAcesse o sistema para analisar a solicitacao.`,
      html,
    });

    this.logger.log(`[EMAIL_FILIACAO] Notificacao setor enviada. protocolo=${protocolo} to=${settings.filiacaoDestEmail}`);
  }

  // ─── Envio de filiação (confirmação ao solicitante) ───

  async sendFiliacaoSolicitanteConfirmation(protocolo: string, emailSolicitante: string): Promise<void> {
    const settings = await this.getSmtpSettings();
    if (!settings || !settings.confirmarSolicitante) {
      return;
    }

    if (!emailSolicitante || emailSolicitante.trim().length === 0) {
      this.logger.log(`[EMAIL_FILIACAO] Confirmacao ao solicitante ignorada — sem e-mail. protocolo=${protocolo}`);
      return;
    }

    const transporter = this.createTransporter(settings);

    const html = renderPortalEmailTemplate({
      title: "Solicitacao de Filiacao Recebida",
      subtitle: "Aguardando analise",
      tone: "success",
      identificationLabel: "Protocolo",
      identificationValue: protocolo,
      contentHtml: `
        <p style="margin:0 0 12px 0;">Sua solicitacao de filiacao foi recebida com sucesso e sera analisada pela equipe do SINTESE.</p>
        <p style="margin:0 0 12px 0;">Guarde o numero do protocolo acima para acompanhamento.</p>
        <p style="margin:0;font-size:13px;color:#64748b;">Este e-mail e apenas uma confirmacao de recebimento. Nao representa aprovacao da filiacao.</p>
      `,
      footerText: "Portal do Filiad@ | SINTESE",
    });

    await transporter.sendMail({
      from: `"${settings.senderName}" <${settings.senderEmail}>`,
      to: emailSolicitante.trim(),
      subject: `Solicitacao de Filiacao Recebida - Protocolo ${protocolo}`,
      text: `Sua solicitacao de filiacao foi recebida com sucesso.\nProtocolo: ${protocolo}\n\nEste e-mail e apenas uma confirmacao de recebimento. Nao representa aprovacao da filiacao.`,
      html,
    });

    this.logger.log(`[EMAIL_FILIACAO] Confirmacao solicitante enviada. protocolo=${protocolo}`);
  }
}
