create table winter_watch_snapshot (
    singleton boolean primary key default true check (singleton),
    attempted_at timestamptz not null,
    completed_at timestamptz,
    latest_source_at timestamptz,
    reports jsonb not null default '[]'::jsonb,
    failure varchar(64),
    check (jsonb_typeof(reports) = 'array')
);
