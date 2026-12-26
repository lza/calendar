-- Remove all historical physical foreign keys from application-managed schemas.
-- Logical reference integrity is enforced by transactional application services.
DO $$
DECLARE
  foreign_key RECORD;
BEGIN
  FOR foreign_key IN
    SELECT
      namespace.nspname AS schema_name,
      relation.relname AS table_name,
      constraint_row.conname AS constraint_name
    FROM pg_constraint AS constraint_row
    JOIN pg_class AS relation
      ON relation.oid = constraint_row.conrelid
    JOIN pg_namespace AS namespace
      ON namespace.oid = relation.relnamespace
    WHERE constraint_row.contype = 'f'
      AND namespace.nspname NOT IN ('pg_catalog', 'information_schema')
      AND namespace.nspname NOT LIKE 'pg_toast%'
    ORDER BY namespace.nspname, relation.relname, constraint_row.conname
  LOOP
    EXECUTE format(
      'ALTER TABLE %I.%I DROP CONSTRAINT %I',
      foreign_key.schema_name,
      foreign_key.table_name,
      foreign_key.constraint_name
    );
  END LOOP;
END
$$;
