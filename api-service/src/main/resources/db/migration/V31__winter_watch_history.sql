create table winter_watch_history (
    completed_at timestamptz primary key,
    latest_source_at timestamptz,
    reports jsonb not null check (jsonb_typeof(reports) = 'array')
);

create index winter_watch_history_nonempty_idx on winter_watch_history (completed_at)
    where reports <> '[]'::jsonb;
