DO $$
BEGIN
  IF current_user <> 'calendar_migrator' THEN
    RAISE EXCEPTION 'SSO AuthRateLimit request ACL migration must run as calendar_migrator.';
  END IF;
END;
$$;
--> statement-breakpoint
REVOKE ALL PRIVILEGES ON TABLE public."AuthRateLimit" FROM PUBLIC, sso_request_runtime;
--> statement-breakpoint
REVOKE ALL PRIVILEGES ("key", "count", "windowStartedAt", "updatedAt") ON TABLE public."AuthRateLimit" FROM PUBLIC, sso_request_runtime;
--> statement-breakpoint
GRANT SELECT ("key", "count", "windowStartedAt") ON TABLE public."AuthRateLimit" TO sso_request_runtime;
--> statement-breakpoint
GRANT INSERT ("key", "count", "windowStartedAt", "updatedAt") ON TABLE public."AuthRateLimit" TO sso_request_runtime;
--> statement-breakpoint
GRANT UPDATE ("count", "windowStartedAt", "updatedAt") ON TABLE public."AuthRateLimit" TO sso_request_runtime;
