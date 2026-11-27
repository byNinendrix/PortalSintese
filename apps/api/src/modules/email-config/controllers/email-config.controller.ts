import { Body, Controller, Get, Post, Req, UseGuards } from "@nestjs/common";
import { AdminSecretGuard } from "../../../shared/guards/admin-secret.guard";
import { SaveEmailConfigDto } from "../dto/save-email-config.dto";
import { EmailConfigService } from "../services/email-config.service";

@Controller("email-config")
@UseGuards(AdminSecretGuard)
export class EmailConfigController {
  constructor(private readonly emailConfigService: EmailConfigService) {}

  @Get()
  async getConfig() {
    const config = await this.emailConfigService.getConfig();
    return { config };
  }

  @Post()
  async saveConfig(@Body() dto: SaveEmailConfigDto) {
    return this.emailConfigService.saveConfig(dto);
  }

  @Post("test")
  async testEmail(@Req() request: { ip?: string }) {
    return this.emailConfigService.sendTestEmail(request.ip ?? "unknown");
  }
}
