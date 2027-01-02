/**
 * Explicitly type the environment variables consumed by this application.
 * Values remain optional because runtime configuration is validated at each
 * entry point; this declaration does not make an unset variable valid.
 */
declare namespace NodeJS {
  interface ProcessEnv {
    "OPAQUE_PROTOTYPE_ENABLED"?: string;
    "DEVICE_ENROLLMENT_PROTOTYPE_ENABLED"?: string;
    "APP_URL"?: string;
    "NEXT_PUBLIC_OPAQUE_SERVER_PUBLIC_KEY"?: string;
    "AUTH_TRUSTED_CLIENT_IP_HEADER"?: string;
    "OTEL_SERVICE_NAME"?: string;
    "npm_package_version"?: string;
    "DEPLOYMENT_ENVIRONMENT"?: string;
    "SMTP_HOST"?: string;
    "SMTP_PORT"?: string;
    "SMTP_USER"?: string;
    "SMTP_PASS"?: string;
    "SMTP_FROM"?: string;
    "SMTP_SECURE"?: string;
    "DATABASE_URL"?: string;
    "DATABASE_POOL_MAX"?: string;
    "AUTH_KEY_FILE"?: string;
    "NEXT_DIST_DIR"?: string;
    "DATABASE_EXPECTED_SERVER_ADDRESS"?: string;
    "ADMIN_EMAIL"?: string;
    "ADMIN_PASSWORD"?: string;
    "AUTH_PERSISTENCE_TEST_DATABASE_URL"?: string;
    "OPAQUE_TEST_ALLOW_EXTERNAL_EMAIL"?: string;
    "OPAQUE_TEST_EMAIL"?: string;
    "OPAQUE_TEST_PASSWORD"?: string;
    "PATH"?: string;
    "OPAQUE_HTTP_TEST_ENABLED"?: string;
  }
}
