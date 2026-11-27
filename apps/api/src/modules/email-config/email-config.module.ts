import { Module } from "@nestjs/common";
import { EmailConfigController } from "./controllers/email-config.controller";
import { EmailConfigService } from "./services/email-config.service";

@Module({
  controllers: [EmailConfigController],
  providers: [EmailConfigService],
  exports: [EmailConfigService],
})
export class EmailConfigModule {}
