import { IsBoolean, IsEmail, IsIn, IsInt, IsNotEmpty, IsOptional, IsString, MaxLength } from "class-validator";

export class SaveEmailConfigDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(254)
  smtpHost!: string;

  @IsInt()
  @IsIn([25, 465, 587, 2525])
  smtpPort!: number;

  @IsString()
  @IsIn(["SSL", "STARTTLS"])
  smtpSecurity!: "SSL" | "STARTTLS";

  @IsBoolean()
  smtpAuth!: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(254)
  smtpUser?: string;

  @IsOptional()
  @IsString()
  @MaxLength(254)
  smtpPass?: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  senderName!: string;

  @IsString()
  @IsNotEmpty()
  @IsEmail()
  @MaxLength(254)
  senderEmail!: string;

  @IsString()
  @IsNotEmpty()
  @IsEmail()
  @MaxLength(254)
  filiacaoDestEmail!: string;

  @IsBoolean()
  notificarSetor!: boolean;

  @IsBoolean()
  confirmarSolicitante!: boolean;

  @IsBoolean()
  ativo!: boolean;
}
