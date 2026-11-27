import { CanActivate, ExecutionContext, ForbiddenException, Injectable, Logger } from "@nestjs/common";
import { timingSafeEqual } from "node:crypto";

@Injectable()
export class AdminSecretGuard implements CanActivate {
  private readonly logger = new Logger(AdminSecretGuard.name);

  canActivate(context: ExecutionContext): boolean {
    const secret = process.env.ADMIN_API_SECRET;

    if (!secret || secret.trim().length === 0) {
      this.logger.warn("[ADMIN_GUARD] ADMIN_API_SECRET nao configurada. Acesso bloqueado.");
      throw new ForbiddenException("Acesso administrativo nao disponivel.");
    }

    const request = context.switchToHttp().getRequest<{ headers: Record<string, string | undefined>; ip?: string }>();
    const provided = request.headers["x-admin-secret"];

    if (!provided || typeof provided !== "string") {
      throw new ForbiddenException("Credencial administrativa ausente.");
    }

    const secretBuf = Buffer.from(secret.trim(), "utf8");
    const providedBuf = Buffer.from(provided.trim(), "utf8");

    if (secretBuf.length !== providedBuf.length || !timingSafeEqual(secretBuf, providedBuf)) {
      this.logger.warn(`[ADMIN_GUARD] Credencial invalida. ip=${request.ip ?? "unknown"}`);
      throw new ForbiddenException("Credencial administrativa invalida.");
    }

    return true;
  }
}
