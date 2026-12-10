CREATE TABLE projects (
    id          uuid PRIMARY KEY,
    name        text NOT NULL,
    prompt      text NOT NULL,
    mode        text NOT NULL,
    provider    text NOT NULL,
    model       text,
    status      text NOT NULL,
    revision    bigint NOT NULL DEFAULT 0,
    event_seq   bigint NOT NULL DEFAULT 0,
    graph       jsonb NOT NULL,
    created_at  timestamptz NOT NULL DEFAULT now(),
    updated_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE revisions (
    project_id  uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    revision    bigint NOT NULL,
    graph       jsonb NOT NULL,
    created_at  timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (project_id, revision)
);

CREATE TABLE events (
    project_id  uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    seq         bigint NOT NULL,
    at          timestamptz NOT NULL DEFAULT now(),
    session_id  uuid,
    task_key    text,
    revision    bigint NOT NULL,
    kind        text NOT NULL,
    payload     jsonb NOT NULL,
    PRIMARY KEY (project_id, seq)
);

CREATE TABLE tasks (
    id          uuid PRIMARY KEY,
    project_id  uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    number      int NOT NULL,
    title       text NOT NULL,
    brief       text NOT NULL,
    role        text NOT NULL,
    depends_on  text[] NOT NULL,
    status      text NOT NULL,
    attempts    int NOT NULL DEFAULT 0,
    summary     text,
    UNIQUE (project_id, number)
);

CREATE TABLE agent_sessions (
    id                   uuid PRIMARY KEY,
    project_id           uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    role                 text NOT NULL,
    provider             text NOT NULL,
    provider_session_id  text,
    task_key             text,
    status               text NOT NULL,
    started_at           timestamptz NOT NULL DEFAULT now(),
    finished_at          timestamptz
);
