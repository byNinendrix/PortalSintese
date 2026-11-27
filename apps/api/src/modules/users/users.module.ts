import { Module } from "@nestjs/common";
import { EmailConfigModule } from "../email-config/email-config.module";
import { UsersController } from "./controllers/users.controller";
import { UsersService } from "./services/users.service";

@Module({
  imports: [EmailConfigModule],
  controllers: [UsersController],
  providers: [UsersService],
  exports: [UsersService]
})
export class UsersModule {}

