CREATE TYPE "public"."AuthChallengeStatus" AS ENUM('PENDING', 'CONSUMED', 'REVOKED', 'EXPIRED');--> statement-breakpoint
CREATE TYPE "public"."AuthDeviceStatus" AS ENUM('ACTIVE', 'REVOKED');--> statement-breakpoint
CREATE TYPE "public"."AuthKeyPurpose" AS ENUM('OPAQUE_SERVER_SETUP', 'SERVER_SIGNING', 'KEK', 'OPAQUE_DUMMY_RECORD');--> statement-breakpoint
CREATE TYPE "public"."AuthKeyRotationStatus" AS ENUM('PREPARING', 'READY_TO_SWITCH', 'SWITCHING', 'RECONCILING', 'ACTIVE', 'REWRAPPING', 'READY_TO_RETIRE', 'RETIRED', 'ABORTED');--> statement-breakpoint
CREATE TYPE "public"."AuthKeyStatus" AS ENUM('ACTIVE', 'RETIRING', 'RETIRED', 'PREPARED');--> statement-breakpoint
CREATE TYPE "public"."AuthScheme" AS ENUM('LEGACY_SCRYPT', 'OPAQUE');--> statement-breakpoint
CREATE TYPE "public"."CustomFestivalScope" AS ENUM('PERSONAL', 'PUBLIC');--> statement-breakpoint
CREATE TYPE "public"."OpaqueAccountRecoveryStatus" AS ENUM('PENDING_EMAIL', 'EMAIL_VERIFIED', 'FACTOR_VERIFIED', 'CREDENTIAL_PREPARED', 'COMPLETED', 'EXPIRED', 'REVOKED', 'FAILED');--> statement-breakpoint
CREATE TYPE "public"."SecureChannelStatus" AS ENUM('ACTIVE', 'ROTATION_REQUIRED', 'REVOKED', 'EXPIRED');--> statement-breakpoint
CREATE TYPE "public"."UserRole" AS ENUM('USER', 'ADMIN');--> statement-breakpoint
CREATE TABLE "AnnualHolidaySchedule" (
	"id" uuid NOT NULL,
	"country" varchar(2) DEFAULT 'CN' NOT NULL,
	"schemaVersion" integer NOT NULL,
	"year" integer NOT NULL,
	"version" varchar(40) NOT NULL,
	"title" varchar(160) NOT NULL,
	"notice" jsonb NOT NULL,
	"holidayPeriods" jsonb NOT NULL,
	"makeupWorkdays" jsonb NOT NULL,
	"sourceYaml" text NOT NULL,
	"isActive" boolean DEFAULT true NOT NULL,
	"importedById" uuid NOT NULL,
	"createdAt" timestamp (3) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
	CONSTRAINT "AnnualHolidaySchedule_pkey" PRIMARY KEY("id"),
	CONSTRAINT "AnnualHolidaySchedule_year_check" CHECK ("AnnualHolidaySchedule"."year" >= 1900 AND "AnnualHolidaySchedule"."year" <= 2100)
);
--> statement-breakpoint
CREATE TABLE "CalendarSettings" (
	"id" uuid NOT NULL,
	"userId" uuid NOT NULL,
	"year" integer DEFAULT 2027 NOT NULL,
	"paperSize" varchar(16) DEFAULT 'A4' NOT NULL,
	"orientation" varchar(16) DEFAULT 'landscape' NOT NULL,
	"weekStart" varchar(16) DEFAULT 'monday' NOT NULL,
	"lunarFormat" varchar(16) DEFAULT 'short' NOT NULL,
	"showLunar" boolean DEFAULT true NOT NULL,
	"showSolarTerms" boolean DEFAULT true NOT NULL,
	"showFestivals" boolean DEFAULT true NOT NULL,
	"showChinaHolidays" boolean DEFAULT true NOT NULL,
	"showCustomFestivals" boolean DEFAULT true NOT NULL,
	"themeColor" varchar(7) DEFAULT '#6486a5' NOT NULL,
	"createdAt" timestamp (3) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"updatedAt" timestamp (3) with time zone NOT NULL,
	CONSTRAINT "CalendarSettings_pkey" PRIMARY KEY("id")
);
--> statement-breakpoint
CREATE TABLE "ChinaFestival" (
	"id" uuid NOT NULL,
	"country" varchar(2) DEFAULT 'CN' NOT NULL,
	"key" varchar(60) NOT NULL,
	"name" varchar(50) NOT NULL,
	"dateRule" jsonb NOT NULL,
	"description" varchar(300),
	"isActive" boolean DEFAULT true NOT NULL,
	"sortOrder" integer DEFAULT 0 NOT NULL,
	"createdAt" timestamp (3) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"updatedAt" timestamp (3) with time zone NOT NULL,
	"dateRuleSchemaVersion" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "ChinaFestival_pkey" PRIMARY KEY("id"),
	CONSTRAINT "ChinaFestival_dateRuleSchemaVersion_check" CHECK ("ChinaFestival"."dateRuleSchemaVersion" > 0)
);
--> statement-breakpoint
CREATE TABLE "CustomFestival" (
	"id" uuid NOT NULL,
	"userId" uuid NOT NULL,
	"name" varchar(50) NOT NULL,
	"startDate" date NOT NULL,
	"endDate" date NOT NULL,
	"createdAt" timestamp (3) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"updatedAt" timestamp (3) with time zone NOT NULL,
	"scope" "CustomFestivalScope" DEFAULT 'PERSONAL' NOT NULL,
	CONSTRAINT "CustomFestival_pkey" PRIMARY KEY("id"),
	CONSTRAINT "CustomFestival_date_range_check" CHECK ("CustomFestival"."endDate" >= "CustomFestival"."startDate")
);
--> statement-breakpoint
CREATE TABLE "StatutoryRuleSet" (
	"id" uuid NOT NULL,
	"country" varchar(2) DEFAULT 'CN' NOT NULL,
	"schemaVersion" integer NOT NULL,
	"version" varchar(40) NOT NULL,
	"title" varchar(160) NOT NULL,
	"legalBasis" jsonb NOT NULL,
	"effectiveFrom" date NOT NULL,
	"effectiveTo" date,
	"rules" jsonb NOT NULL,
	"sourceYaml" text NOT NULL,
	"isActive" boolean DEFAULT true NOT NULL,
	"importedById" uuid NOT NULL,
	"createdAt" timestamp (3) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
	CONSTRAINT "StatutoryRuleSet_pkey" PRIMARY KEY("id"),
	CONSTRAINT "StatutoryRuleSet_effective_range_check" CHECK ("StatutoryRuleSet"."effectiveTo" IS NULL OR "StatutoryRuleSet"."effectiveTo" >= "StatutoryRuleSet"."effectiveFrom")
);
--> statement-breakpoint
CREATE TABLE "AuthDevice" (
	"id" uuid NOT NULL,
	"userId" uuid NOT NULL,
	"publicKeySpki" "bytea" NOT NULL,
	"algorithm" varchar(40) DEFAULT 'ECDSA_P256_SHA256' NOT NULL,
	"status" "AuthDeviceStatus" DEFAULT 'ACTIVE' NOT NULL,
	"credentialVersion" integer DEFAULT 0 NOT NULL,
	"label" varchar(100),
	"createdAt" timestamp (3) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"lastSeenAt" timestamp (3) with time zone,
	"revokedAt" timestamp (3) with time zone,
	CONSTRAINT "AuthDevice_pkey" PRIMARY KEY("id")
);
--> statement-breakpoint
CREATE TABLE "AuthSession" (
	"id" uuid NOT NULL,
	"tokenHash" varchar(64) NOT NULL,
	"userId" uuid NOT NULL,
	"expiresAt" timestamp (3) with time zone NOT NULL,
	"createdAt" timestamp (3) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"deviceId" uuid,
	"credentialVersion" integer DEFAULT 0 NOT NULL,
	"revokedAt" timestamp (3) with time zone,
	"deviceOwnerId" uuid,
	CONSTRAINT "AuthSession_pkey" PRIMARY KEY("id"),
	CONSTRAINT "AuthSession_deviceOwner_matches_user_check" CHECK (("AuthSession"."deviceId" IS NULL AND "AuthSession"."deviceOwnerId" IS NULL) OR ("AuthSession"."deviceId" IS NOT NULL AND "AuthSession"."deviceOwnerId" = "AuthSession"."userId"))
);
--> statement-breakpoint
CREATE TABLE "DeviceEnrollmentChallenge" (
	"id" uuid NOT NULL,
	"userId" uuid NOT NULL,
	"sessionId" uuid NOT NULL,
	"credentialVersion" integer NOT NULL,
	"nonceHash" varchar(64) NOT NULL,
	"status" "AuthChallengeStatus" DEFAULT 'PENDING' NOT NULL,
	"expiresAt" timestamp (3) with time zone NOT NULL,
	"consumedAt" timestamp (3) with time zone,
	"createdAt" timestamp (3) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"origin" varchar(255) NOT NULL,
	CONSTRAINT "DeviceEnrollmentChallenge_pkey" PRIMARY KEY("id"),
	CONSTRAINT "DeviceEnrollmentChallenge_consumedAt_matches_status" CHECK (("DeviceEnrollmentChallenge"."status" = 'CONSUMED'::"AuthChallengeStatus") = ("DeviceEnrollmentChallenge"."consumedAt" IS NOT NULL)),
	CONSTRAINT "DeviceEnrollmentChallenge_credentialVersion_nonnegative" CHECK ("DeviceEnrollmentChallenge"."credentialVersion" >= 0),
	CONSTRAINT "DeviceEnrollmentChallenge_nonceHash_sha256_hex" CHECK ("DeviceEnrollmentChallenge"."nonceHash"::text ~ '^[0-9a-f]{64}$'::text),
	CONSTRAINT "DeviceEnrollmentChallenge_origin_format" CHECK ("DeviceEnrollmentChallenge"."origin"::text ~ '^https?://[^/]+$'::text)
);
--> statement-breakpoint
CREATE TABLE "User" (
	"id" uuid NOT NULL,
	"createdAt" timestamp (3) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"updatedAt" timestamp (3) with time zone NOT NULL,
	"email" varchar(254),
	"passwordHash" text,
	"role" "UserRole" DEFAULT 'USER' NOT NULL,
	"nickname" varchar(40) DEFAULT '用户' NOT NULL,
	"avatarData" "bytea",
	"avatarMimeType" varchar(50),
	"avatarUpdatedAt" timestamp (3) with time zone,
	"passwordResetRequestedAt" timestamp (3) with time zone,
	CONSTRAINT "User_pkey" PRIMARY KEY("id")
);
--> statement-breakpoint
CREATE TABLE "UserCredential" (
	"id" uuid NOT NULL,
	"userId" uuid NOT NULL,
	"authScheme" "AuthScheme" DEFAULT 'LEGACY_SCRYPT' NOT NULL,
	"opaqueRecord" "bytea",
	"opaqueKeyId" varchar(80),
	"credentialVersion" integer DEFAULT 0 NOT NULL,
	"migratedAt" timestamp (3) with time zone,
	"createdAt" timestamp (3) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"updatedAt" timestamp (3) with time zone NOT NULL,
	CONSTRAINT "UserCredential_pkey" PRIMARY KEY("id"),
	CONSTRAINT "UserCredential_opaqueRecord_keyId_consistent" CHECK (("UserCredential"."opaqueRecord" IS NULL AND "UserCredential"."opaqueKeyId" IS NULL) OR ("UserCredential"."opaqueRecord" IS NOT NULL AND "UserCredential"."opaqueKeyId" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "AuthKeyRotation" (
	"id" uuid NOT NULL,
	"oldKekId" varchar(80) NOT NULL,
	"newKekId" varchar(80) NOT NULL,
	"status" "AuthKeyRotationStatus" DEFAULT 'PREPARING' NOT NULL,
	"failureCode" varchar(80),
	"startedAt" timestamp (3) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"updatedAt" timestamp (3) with time zone NOT NULL,
	"completedAt" timestamp (3) with time zone,
	"oldKekPurpose" "AuthKeyPurpose" DEFAULT 'KEK' NOT NULL,
	"newKekPurpose" "AuthKeyPurpose" DEFAULT 'KEK' NOT NULL,
	CONSTRAINT "AuthKeyRotation_pkey" PRIMARY KEY("id"),
	CONSTRAINT "AuthKeyRotation_distinct_keks_check" CHECK ("AuthKeyRotation"."oldKekId"::text <> "AuthKeyRotation"."newKekId"::text),
	CONSTRAINT "AuthKeyRotation_oldKekPurpose_is_KEK_check" CHECK ("AuthKeyRotation"."oldKekPurpose" = 'KEK'::"AuthKeyPurpose"),
	CONSTRAINT "AuthKeyRotation_newKekPurpose_is_KEK_check" CHECK ("AuthKeyRotation"."newKekPurpose" = 'KEK'::"AuthKeyPurpose")
);
--> statement-breakpoint
CREATE TABLE "OpaqueServerKeyVersion" (
	"id" varchar(80) NOT NULL,
	"purpose" "AuthKeyPurpose" NOT NULL,
	"status" "AuthKeyStatus" DEFAULT 'ACTIVE' NOT NULL,
	"algorithm" varchar(80) NOT NULL,
	"createdAt" timestamp (3) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"activatedAt" timestamp (3) with time zone,
	"retiredAt" timestamp (3) with time zone,
	CONSTRAINT "OpaqueServerKeyVersion_pkey" PRIMARY KEY("id"),
	CONSTRAINT "OpaqueServerKeyVersion_id_purpose_key" UNIQUE("id","purpose")
);
--> statement-breakpoint
CREATE TABLE "AuthAuditEvent" (
	"id" uuid NOT NULL,
	"userId" uuid,
	"sessionId" uuid,
	"deviceId" uuid,
	"eventType" varchar(80) NOT NULL,
	"result" varchar(24) NOT NULL,
	"metadata" jsonb,
	"createdAt" timestamp (3) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
	CONSTRAINT "AuthAuditEvent_pkey" PRIMARY KEY("id")
);
--> statement-breakpoint
CREATE TABLE "AuthRateLimit" (
	"key" varchar(64) NOT NULL,
	"count" integer DEFAULT 1 NOT NULL,
	"windowStartedAt" timestamp (3) with time zone NOT NULL,
	"updatedAt" timestamp (3) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
	CONSTRAINT "AuthRateLimit_pkey" PRIMARY KEY("key")
);
--> statement-breakpoint
CREATE TABLE "RecoveryChallenge" (
	"id" uuid NOT NULL,
	"userId" uuid NOT NULL,
	"sessionId" uuid NOT NULL,
	"deviceId" uuid NOT NULL,
	"nonceHash" varchar(64) NOT NULL,
	"purpose" varchar(40) DEFAULT 'DEVICE_RECOVERY' NOT NULL,
	"status" "AuthChallengeStatus" DEFAULT 'PENDING' NOT NULL,
	"expiresAt" timestamp (3) with time zone NOT NULL,
	"consumedAt" timestamp (3) with time zone,
	"createdAt" timestamp (3) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
	CONSTRAINT "RecoveryChallenge_pkey" PRIMARY KEY("id")
);
--> statement-breakpoint
CREATE TABLE "SecureChannel" (
	"id" uuid NOT NULL,
	"userId" uuid NOT NULL,
	"sessionId" uuid NOT NULL,
	"deviceId" uuid NOT NULL,
	"keyVersion" varchar(80) NOT NULL,
	"wrappedTrafficKeys" "bytea" NOT NULL,
	"noncePrefixClient" "bytea" NOT NULL,
	"noncePrefixServer" "bytea" NOT NULL,
	"status" "SecureChannelStatus" DEFAULT 'ACTIVE' NOT NULL,
	"policyVersion" integer DEFAULT 1 NOT NULL,
	"requestCount" bigint DEFAULT 0 NOT NULL,
	"bytesClientToServer" bigint DEFAULT 0 NOT NULL,
	"bytesServerToClient" bigint DEFAULT 0 NOT NULL,
	"lastActivityAt" timestamp (3) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"expiresAt" timestamp (3) with time zone NOT NULL,
	"revokedAt" timestamp (3) with time zone,
	"createdAt" timestamp (3) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
	CONSTRAINT "SecureChannel_pkey" PRIMARY KEY("id")
);
--> statement-breakpoint
CREATE TABLE "OpaqueAccountRecovery" (
	"id" uuid NOT NULL,
	"userId" uuid NOT NULL,
	"credentialVersion" integer NOT NULL,
	"status" "OpaqueAccountRecoveryStatus" DEFAULT 'PENDING_EMAIL' NOT NULL,
	"expiresAt" timestamp (3) with time zone NOT NULL,
	"emailVerifiedAt" timestamp (3) with time zone,
	"factorVerifiedAt" timestamp (3) with time zone,
	"completedAt" timestamp (3) with time zone,
	"revokedAt" timestamp (3) with time zone,
	"createdAt" timestamp (3) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"updatedAt" timestamp (3) with time zone NOT NULL,
	CONSTRAINT "OpaqueAccountRecovery_pkey" PRIMARY KEY("id"),
	CONSTRAINT "OpaqueAccountRecovery_credentialVersion_check" CHECK ("OpaqueAccountRecovery"."credentialVersion" >= 0)
);
--> statement-breakpoint
CREATE TABLE "OpaqueAccountRecoveryToken" (
	"id" uuid NOT NULL,
	"recoveryId" uuid NOT NULL,
	"tokenHash" varchar(64) NOT NULL,
	"expiresAt" timestamp (3) with time zone NOT NULL,
	"consumedAt" timestamp (3) with time zone,
	"createdAt" timestamp (3) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
	CONSTRAINT "OpaqueAccountRecoveryToken_pkey" PRIMARY KEY("id"),
	CONSTRAINT "OpaqueAccountRecoveryToken_tokenHash_format_check" CHECK ("OpaqueAccountRecoveryToken"."tokenHash"::text ~ '^[0-9a-f]{64}$'::text)
);
--> statement-breakpoint
CREATE TABLE "OpaqueRecoveryCode" (
	"id" uuid NOT NULL,
	"userId" uuid NOT NULL,
	"credentialVersion" integer NOT NULL,
	"codeHash" varchar(64) NOT NULL,
	"consumedAt" timestamp (3) with time zone,
	"revokedAt" timestamp (3) with time zone,
	"consumedByRecoveryId" uuid,
	"createdAt" timestamp (3) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
	CONSTRAINT "OpaqueRecoveryCode_pkey" PRIMARY KEY("id"),
	CONSTRAINT "OpaqueRecoveryCode_codeHash_format_check" CHECK ("OpaqueRecoveryCode"."codeHash"::text ~ '^[0-9a-f]{64}$'::text),
	CONSTRAINT "OpaqueRecoveryCode_credentialVersion_check" CHECK ("OpaqueRecoveryCode"."credentialVersion" >= 0)
);
--> statement-breakpoint
CREATE TABLE "OpaqueRecoveryRegistrationChallenge" (
	"id" uuid NOT NULL,
	"userId" uuid NOT NULL,
	"recoveryId" uuid NOT NULL,
	"credentialVersion" integer NOT NULL,
	"expiresAt" timestamp (3) with time zone NOT NULL,
	"consumedAt" timestamp (3) with time zone,
	"createdAt" timestamp (3) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
	CONSTRAINT "OpaqueRecoveryRegistrationChallenge_pkey" PRIMARY KEY("id"),
	CONSTRAINT "OpaqueRecoveryRegistrationChallenge_credentialVersion_check" CHECK ("OpaqueRecoveryRegistrationChallenge"."credentialVersion" >= 0)
);
--> statement-breakpoint
CREATE TABLE "OpaqueLoginState" (
	"id" uuid NOT NULL,
	"userId" uuid NOT NULL,
	"wrappedDek" jsonb NOT NULL,
	"nonce" "bytea" NOT NULL,
	"ciphertext" "bytea" NOT NULL,
	"authTag" "bytea" NOT NULL,
	"expiresAt" timestamp (3) with time zone NOT NULL,
	"consumedAt" timestamp (3) with time zone,
	"createdAt" timestamp (3) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
	CONSTRAINT "OpaqueLoginState_pkey" PRIMARY KEY("id")
);
--> statement-breakpoint
CREATE TABLE "OpaqueRegistrationChallenge" (
	"id" uuid NOT NULL,
	"userId" uuid NOT NULL,
	"credentialVersion" integer NOT NULL,
	"expiresAt" timestamp (3) with time zone NOT NULL,
	"consumedAt" timestamp (3) with time zone,
	"createdAt" timestamp (3) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
	CONSTRAINT "OpaqueRegistrationChallenge_pkey" PRIMARY KEY("id")
);
--> statement-breakpoint
CREATE TABLE "PasswordResetEmailControl" (
	"id" integer DEFAULT 1 NOT NULL,
	"budgetWindowStartedAt" timestamp (3) with time zone DEFAULT clock_timestamp() NOT NULL,
	"budgetCount" integer DEFAULT 0 NOT NULL,
	"consecutiveFailures" integer DEFAULT 0 NOT NULL,
	"circuitOpenedUntil" timestamp (3) with time zone,
	"probeLeaseUntil" timestamp (3) with time zone,
	"generation" integer DEFAULT 0 NOT NULL,
	"updatedAt" timestamp (3) with time zone DEFAULT clock_timestamp() NOT NULL,
	CONSTRAINT "PasswordResetEmailControl_pkey" PRIMARY KEY("id"),
	CONSTRAINT "PasswordResetEmailControl_budget_count_check" CHECK ("PasswordResetEmailControl"."budgetCount" >= 0),
	CONSTRAINT "PasswordResetEmailControl_failures_check" CHECK ("PasswordResetEmailControl"."consecutiveFailures" >= 0),
	CONSTRAINT "PasswordResetEmailControl_generation_check" CHECK ("PasswordResetEmailControl"."generation" >= 0),
	CONSTRAINT "PasswordResetEmailControl_singleton_id_check" CHECK ("PasswordResetEmailControl"."id" = 1)
);
--> statement-breakpoint
CREATE TABLE "PasswordResetToken" (
	"id" uuid NOT NULL,
	"tokenHash" varchar(64) NOT NULL,
	"userId" uuid NOT NULL,
	"expiresAt" timestamp (3) with time zone NOT NULL,
	"createdAt" timestamp (3) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
	CONSTRAINT "PasswordResetToken_pkey" PRIMARY KEY("id")
);
--> statement-breakpoint
CREATE UNIQUE INDEX "AnnualHolidaySchedule_country_year_version_key" ON "AnnualHolidaySchedule" USING btree ("country","year","version");--> statement-breakpoint
CREATE INDEX "AnnualHolidaySchedule_country_year_isActive_idx" ON "AnnualHolidaySchedule" USING btree ("country","year","isActive");--> statement-breakpoint
CREATE UNIQUE INDEX "CalendarSettings_userId_key" ON "CalendarSettings" USING btree ("userId");--> statement-breakpoint
CREATE UNIQUE INDEX "ChinaFestival_country_key_key" ON "ChinaFestival" USING btree ("country","key");--> statement-breakpoint
CREATE INDEX "ChinaFestival_country_isActive_sortOrder_idx" ON "ChinaFestival" USING btree ("country","isActive","sortOrder");--> statement-breakpoint
CREATE INDEX "CustomFestival_userId_startDate_idx" ON "CustomFestival" USING btree ("userId","startDate");--> statement-breakpoint
CREATE INDEX "CustomFestival_userId_endDate_idx" ON "CustomFestival" USING btree ("userId","endDate");--> statement-breakpoint
CREATE INDEX "CustomFestival_scope_startDate_idx" ON "CustomFestival" USING btree ("scope","startDate");--> statement-breakpoint
CREATE INDEX "CustomFestival_scope_endDate_idx" ON "CustomFestival" USING btree ("scope","endDate");--> statement-breakpoint
CREATE UNIQUE INDEX "StatutoryRuleSet_country_version_key" ON "StatutoryRuleSet" USING btree ("country","version");--> statement-breakpoint
CREATE INDEX "StatutoryRuleSet_country_isActive_effectiveFrom_idx" ON "StatutoryRuleSet" USING btree ("country","isActive","effectiveFrom");--> statement-breakpoint
CREATE UNIQUE INDEX "AuthDevice_userId_id_key" ON "AuthDevice" USING btree ("userId","id");--> statement-breakpoint
CREATE INDEX "AuthDevice_userId_status_createdAt_idx" ON "AuthDevice" USING btree ("userId","status","createdAt");--> statement-breakpoint
CREATE UNIQUE INDEX "AuthSession_tokenHash_key" ON "AuthSession" USING btree ("tokenHash");--> statement-breakpoint
CREATE UNIQUE INDEX "AuthSession_userId_id_deviceId_key" ON "AuthSession" USING btree ("userId","id","deviceId");--> statement-breakpoint
CREATE INDEX "AuthSession_userId_expiresAt_idx" ON "AuthSession" USING btree ("userId","expiresAt");--> statement-breakpoint
CREATE INDEX "AuthSession_deviceId_revokedAt_idx" ON "AuthSession" USING btree ("deviceId","revokedAt");--> statement-breakpoint
CREATE UNIQUE INDEX "DeviceEnrollmentChallenge_nonceHash_key" ON "DeviceEnrollmentChallenge" USING btree ("nonceHash");--> statement-breakpoint
CREATE UNIQUE INDEX "DeviceEnrollmentChallenge_one_pending_per_session_key" ON "DeviceEnrollmentChallenge" USING btree ("sessionId") WHERE "DeviceEnrollmentChallenge"."status" = 'PENDING'::"AuthChallengeStatus";--> statement-breakpoint
CREATE INDEX "DeviceEnrollmentChallenge_userId_status_expiresAt_idx" ON "DeviceEnrollmentChallenge" USING btree ("userId","status","expiresAt");--> statement-breakpoint
CREATE INDEX "DeviceEnrollmentChallenge_sessionId_status_expiresAt_idx" ON "DeviceEnrollmentChallenge" USING btree ("sessionId","status","expiresAt");--> statement-breakpoint
CREATE INDEX "DeviceEnrollmentChallenge_expiresAt_idx" ON "DeviceEnrollmentChallenge" USING btree ("expiresAt");--> statement-breakpoint
CREATE UNIQUE INDEX "User_email_key" ON "User" USING btree ("email");--> statement-breakpoint
CREATE UNIQUE INDEX "UserCredential_userId_key" ON "UserCredential" USING btree ("userId");--> statement-breakpoint
CREATE INDEX "UserCredential_authScheme_updatedAt_idx" ON "UserCredential" USING btree ("authScheme","updatedAt");--> statement-breakpoint
CREATE INDEX "AuthKeyRotation_status_startedAt_idx" ON "AuthKeyRotation" USING btree ("status","startedAt");--> statement-breakpoint
CREATE INDEX "AuthKeyRotation_oldKekId_idx" ON "AuthKeyRotation" USING btree ("oldKekId");--> statement-breakpoint
CREATE INDEX "AuthKeyRotation_newKekId_idx" ON "AuthKeyRotation" USING btree ("newKekId");--> statement-breakpoint
CREATE UNIQUE INDEX "AuthKeyRotation_one_in_flight_key" ON "AuthKeyRotation" USING btree ((1)) WHERE "AuthKeyRotation"."status" <> ALL (ARRAY['RETIRED'::"AuthKeyRotationStatus", 'ABORTED'::"AuthKeyRotationStatus"]);--> statement-breakpoint
CREATE UNIQUE INDEX "OpaqueServerKeyVersion_one_active_per_purpose_key" ON "OpaqueServerKeyVersion" USING btree ("purpose") WHERE "OpaqueServerKeyVersion"."status" = 'ACTIVE'::"AuthKeyStatus";--> statement-breakpoint
CREATE INDEX "OpaqueServerKeyVersion_purpose_status_idx" ON "OpaqueServerKeyVersion" USING btree ("purpose","status");--> statement-breakpoint
CREATE INDEX "AuthAuditEvent_userId_createdAt_idx" ON "AuthAuditEvent" USING btree ("userId","createdAt");--> statement-breakpoint
CREATE INDEX "AuthAuditEvent_eventType_createdAt_idx" ON "AuthAuditEvent" USING btree ("eventType","createdAt");--> statement-breakpoint
CREATE INDEX "AuthRateLimit_updatedAt_idx" ON "AuthRateLimit" USING btree ("updatedAt");--> statement-breakpoint
CREATE UNIQUE INDEX "RecoveryChallenge_nonceHash_key" ON "RecoveryChallenge" USING btree ("nonceHash");--> statement-breakpoint
CREATE INDEX "RecoveryChallenge_sessionId_status_expiresAt_idx" ON "RecoveryChallenge" USING btree ("sessionId","status","expiresAt");--> statement-breakpoint
CREATE INDEX "RecoveryChallenge_deviceId_status_expiresAt_idx" ON "RecoveryChallenge" USING btree ("deviceId","status","expiresAt");--> statement-breakpoint
CREATE INDEX "RecoveryChallenge_expiresAt_idx" ON "RecoveryChallenge" USING btree ("expiresAt");--> statement-breakpoint
CREATE INDEX "SecureChannel_sessionId_status_expiresAt_idx" ON "SecureChannel" USING btree ("sessionId","status","expiresAt");--> statement-breakpoint
CREATE INDEX "SecureChannel_deviceId_status_expiresAt_idx" ON "SecureChannel" USING btree ("deviceId","status","expiresAt");--> statement-breakpoint
CREATE INDEX "SecureChannel_userId_status_expiresAt_idx" ON "SecureChannel" USING btree ("userId","status","expiresAt");--> statement-breakpoint
CREATE UNIQUE INDEX "OpaqueAccountRecovery_userId_id_key" ON "OpaqueAccountRecovery" USING btree ("userId","id");--> statement-breakpoint
CREATE INDEX "OpaqueAccountRecovery_expiresAt_status_idx" ON "OpaqueAccountRecovery" USING btree ("expiresAt","status");--> statement-breakpoint
CREATE INDEX "OpaqueAccountRecovery_userId_status_expiresAt_idx" ON "OpaqueAccountRecovery" USING btree ("userId","status","expiresAt");--> statement-breakpoint
CREATE UNIQUE INDEX "OpaqueAccountRecovery_one_active_per_user_idx" ON "OpaqueAccountRecovery" USING btree ("userId") WHERE "OpaqueAccountRecovery"."status" IN ('PENDING_EMAIL'::"OpaqueAccountRecoveryStatus", 'EMAIL_VERIFIED'::"OpaqueAccountRecoveryStatus", 'FACTOR_VERIFIED'::"OpaqueAccountRecoveryStatus", 'CREDENTIAL_PREPARED'::"OpaqueAccountRecoveryStatus");--> statement-breakpoint
CREATE UNIQUE INDEX "OpaqueAccountRecoveryToken_recoveryId_key" ON "OpaqueAccountRecoveryToken" USING btree ("recoveryId");--> statement-breakpoint
CREATE UNIQUE INDEX "OpaqueAccountRecoveryToken_tokenHash_key" ON "OpaqueAccountRecoveryToken" USING btree ("tokenHash");--> statement-breakpoint
CREATE INDEX "OpaqueAccountRecoveryToken_expiresAt_consumedAt_idx" ON "OpaqueAccountRecoveryToken" USING btree ("expiresAt","consumedAt");--> statement-breakpoint
CREATE UNIQUE INDEX "OpaqueRecoveryCode_codeHash_key" ON "OpaqueRecoveryCode" USING btree ("codeHash");--> statement-breakpoint
CREATE INDEX "OpaqueRecoveryCode_consumedByRecoveryId_idx" ON "OpaqueRecoveryCode" USING btree ("consumedByRecoveryId");--> statement-breakpoint
CREATE INDEX "OpaqueRecoveryCode_userId_credentialVersion_consumedAt_revokedA" ON "OpaqueRecoveryCode" USING btree ("userId","credentialVersion","consumedAt","revokedAt");--> statement-breakpoint
CREATE UNIQUE INDEX "OpaqueRecoveryRegistrationChallenge_one_pending_per_recovery_id" ON "OpaqueRecoveryRegistrationChallenge" USING btree ("recoveryId") WHERE "OpaqueRecoveryRegistrationChallenge"."consumedAt" IS NULL;--> statement-breakpoint
CREATE INDEX "OpaqueRecoveryRegistrationChallenge_expiresAt_consumedAt_idx" ON "OpaqueRecoveryRegistrationChallenge" USING btree ("expiresAt","consumedAt");--> statement-breakpoint
CREATE INDEX "OpaqueRecoveryRegistrationChallenge_recoveryId_expiresAt_idx" ON "OpaqueRecoveryRegistrationChallenge" USING btree ("recoveryId","expiresAt");--> statement-breakpoint
CREATE INDEX "OpaqueRecoveryRegistrationChallenge_userId_expiresAt_idx" ON "OpaqueRecoveryRegistrationChallenge" USING btree ("userId","expiresAt");--> statement-breakpoint
CREATE INDEX "OpaqueLoginState_expiresAt_consumedAt_idx" ON "OpaqueLoginState" USING btree ("expiresAt","consumedAt");--> statement-breakpoint
CREATE UNIQUE INDEX "OpaqueLoginState_one_pending_per_user_idx" ON "OpaqueLoginState" USING btree ("userId") WHERE "OpaqueLoginState"."consumedAt" IS NULL;--> statement-breakpoint
CREATE INDEX "OpaqueLoginState_userId_expiresAt_idx" ON "OpaqueLoginState" USING btree ("userId","expiresAt");--> statement-breakpoint
CREATE INDEX "OpaqueRegistrationChallenge_expiresAt_consumedAt_idx" ON "OpaqueRegistrationChallenge" USING btree ("expiresAt","consumedAt");--> statement-breakpoint
CREATE UNIQUE INDEX "OpaqueRegistrationChallenge_one_pending_per_user_idx" ON "OpaqueRegistrationChallenge" USING btree ("userId") WHERE "OpaqueRegistrationChallenge"."consumedAt" IS NULL;--> statement-breakpoint
CREATE INDEX "OpaqueRegistrationChallenge_userId_expiresAt_idx" ON "OpaqueRegistrationChallenge" USING btree ("userId","expiresAt");--> statement-breakpoint
CREATE UNIQUE INDEX "PasswordResetToken_tokenHash_key" ON "PasswordResetToken" USING btree ("tokenHash");--> statement-breakpoint
CREATE INDEX "PasswordResetToken_userId_expiresAt_idx" ON "PasswordResetToken" USING btree ("userId","expiresAt");