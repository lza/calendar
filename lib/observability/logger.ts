export type LogSeverity = "DEBUG" | "INFO" | "WARN" | "ERROR";

export type SafeLogAttributes = {
  requestId?: string;
  correlationId?: string;
  traceId?: string;
  spanId?: string;
  subjectId?: string;
  applicationKey?: string;
  tenantId?: string;
  outcome?: string;
  durationMs?: number;
  errorCode?: string;
};

const serviceName = process.env.OTEL_SERVICE_NAME ?? "carve-time-calendar";
const serviceVersion = process.env.npm_package_version ?? "unknown";
const environment = process.env.DEPLOYMENT_ENVIRONMENT ?? process.env.NODE_ENV ?? "unknown";

export function logEvent(
  severity: LogSeverity,
  eventName: string,
  attributes: SafeLogAttributes = {},
): void {
  const record = {
    timestamp: new Date().toISOString(),
    severity,
    "service.name": serviceName,
    "service.version": serviceVersion,
    "deployment.environment": environment,
    "event.name": eventName,
    ...attributes,
  };

  const output = `${JSON.stringify(record)}\n`;
  if (severity === "ERROR" || severity === "WARN") {
    process.stderr.write(output);
  } else {
    process.stdout.write(output);
  }
}
