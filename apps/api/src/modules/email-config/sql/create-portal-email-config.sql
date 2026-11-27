-- =============================================================================
-- PORTAL SÍNTESE — Tabela de configuração SMTP independente
-- Compatível com SQL Server 2014+
-- NÃO EXECUTAR AUTOMATICAMENTE — requer aprovação e execução manual pelo DBA.
-- =============================================================================

IF NOT EXISTS (
  SELECT 1
  FROM INFORMATION_SCHEMA.TABLES
  WHERE TABLE_SCHEMA = 'dbo'
    AND TABLE_NAME   = 'PORTAL_EMAIL_CONFIG'
)
BEGIN

  CREATE TABLE dbo.PORTAL_EMAIL_CONFIG (
    ID                      INT           NOT NULL IDENTITY(1,1),

    -- Configurações SMTP
    SMTP_HOST               VARCHAR(254)  NOT NULL,
    SMTP_PORT               INT           NOT NULL DEFAULT 587,
    SMTP_SECURITY           VARCHAR(10)   NOT NULL DEFAULT 'STARTTLS'
                            CONSTRAINT CK_PORTAL_EMAIL_CONFIG_SECURITY
                            CHECK (SMTP_SECURITY IN ('SSL', 'STARTTLS')),
    SMTP_AUTH               BIT           NOT NULL DEFAULT 1,
    SMTP_USER               VARCHAR(254)  NULL,
    SMTP_PASS_ENC           VARBINARY(MAX) NULL,

    -- Remetente
    SENDER_NAME             VARCHAR(120)  NOT NULL DEFAULT 'SINTESE',
    SENDER_EMAIL            VARCHAR(254)  NOT NULL,

    -- Filiação — destinatário do setor
    FILIACAO_DEST_EMAIL     VARCHAR(254)  NOT NULL DEFAULT 'filiacaoepatrimonio@sintese.org.br',
    NOTIFICAR_SETOR         BIT           NOT NULL DEFAULT 1,
    CONFIRMAR_SOLICITANTE   BIT           NOT NULL DEFAULT 0,

    -- Metadados
    ATIVO                   BIT           NOT NULL DEFAULT 0,
    CRIADO_EM               DATETIME      NOT NULL DEFAULT GETDATE(),
    ATUALIZADO_EM           DATETIME      NOT NULL DEFAULT GETDATE(),

    CONSTRAINT PK_PORTAL_EMAIL_CONFIG PRIMARY KEY CLUSTERED (ID)
  );

  PRINT 'Tabela dbo.PORTAL_EMAIL_CONFIG criada com sucesso.';

END
ELSE
BEGIN
  PRINT 'Tabela dbo.PORTAL_EMAIL_CONFIG ja existe. Nenhuma alteracao realizada.';
END
GO
