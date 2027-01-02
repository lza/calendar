DO $$
BEGIN
  IF current_user <> 'calendar_migrator' THEN
    RAISE EXCEPTION 'SSO AuthRateLimit maintenance ACL migration must run as calendar_migrator.';
  END IF;
END;
$$;
--> statement-breakpoint
REVOKE ALL PRIVILEGES ON TABLE public."AuthRateLimit" FROM PUBLIC, sso_runtime;
--> statement-breakpoint
REVOKE ALL PRIVILEGES ("updatedAt") ON TABLE public."AuthRateLimit" FROM PUBLIC, sso_runtime;
--> statement-breakpoint
GRANT DELETE ON TABLE public."AuthRateLimit" TO sso_runtime;
--> statement-breakpoint
GRANT SELECT ("updatedAt") ON TABLE public."AuthRateLimit" TO sso_runtime;
