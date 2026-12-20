create table winter_watch_history (
    completed_at timestamptz primary key,
    latest_source_at timestamptz,
    reports jsonb not null check (jsonb_typeof(reports) = 'array')
);

create index winter_watch_history_nonempty_idx on winter_watch_history (completed_at)
    where reports <> '[]'::jsonb;

-- Live dashboard readers inherit SELECT on new tables. Replay needs its own approval.
revoke all on winter_watch_history from public;
do $privacy$
begin
    if exists (select 1 from pg_roles where rolname = 'traffic_dashboard_reader') then
        revoke select on winter_watch_history from traffic_dashboard_reader;
    end if;
    if exists (select 1 from pg_roles where rolname = 'traffic_dashboard_old_reader') then
        revoke select on winter_watch_history from traffic_dashboard_old_reader;
    end if;
end;
$privacy$;
