-- Row counts for the restore drill (unit 2.7; context/architecture.md → Backups). Run it in the backup's
-- project's SQL Editor straight after a backup that will be drilled, and against the drill's throwaway
-- server; the two lists must match. It reads counts only, never data.
select table_schema || '.' || table_name as "table",
  (xpath('/row/n/text()', query_to_xml(format('select count(*) as n from %I.%I', table_schema, table_name),
    false, true, '')))[1]::text::int as "rows"
from information_schema.tables
where table_type = 'BASE TABLE'
  and (table_schema = 'public' or (table_schema = 'auth' and table_name in ('users', 'identities', 'mfa_factors')))
order by 1;
