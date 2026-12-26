DO $$
BEGIN
  IF current_user <> 'calendar_migrator' THEN
    RAISE EXCEPTION 'Audit ledger ACL migration must run as calendar_migrator, never as the application runtime role.';
  END IF;
END;
$$;
--> statement-breakpoint
GRANT USAGE ON SCHEMA public TO calendar_runtime;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO calendar_runtime;
--> statement-breakpoint
GRANT USAGE, SELECT, UPDATE ON ALL SEQUENCES IN SCHEMA public TO calendar_runtime;
--> statement-breakpoint
DO $$
DECLARE type_row record;
BEGIN
  FOR type_row IN
    SELECT n.nspname AS schema_name, t.typname AS type_name
    FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace
    WHERE n.nspname = 'public' AND t.typtype IN ('e', 'd')
  LOOP
    EXECUTE format('GRANT USAGE ON TYPE %I.%I TO calendar_runtime', type_row.schema_name, type_row.type_name);
  END LOOP;
END;
$$;
--> statement-breakpoint
ALTER DEFAULT PRIVILEGES FOR ROLE calendar_migrator IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO calendar_runtime;
--> statement-breakpoint
ALTER DEFAULT PRIVILEGES FOR ROLE calendar_migrator IN SCHEMA public
  GRANT USAGE, SELECT, UPDATE ON SEQUENCES TO calendar_runtime;
--> statement-breakpoint
ALTER DEFAULT PRIVILEGES FOR ROLE calendar_migrator IN SCHEMA public
  GRANT USAGE ON TYPES TO calendar_runtime;
--> statement-breakpoint
REVOKE ALL PRIVILEGES ON TABLE public."AuthAuditEvent" FROM PUBLIC, calendar_runtime;
--> statement-breakpoint
GRANT SELECT, INSERT ON TABLE public."AuthAuditEvent" TO calendar_runtime;
