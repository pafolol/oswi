-- One row per agent run, to learn which model builds products well. Every figure is a fact the run
-- actually produced; what the provider did not report stays NULL.
CREATE TABLE model_runs (
    id             uuid PRIMARY KEY,
    project_id     uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    role           text NOT NULL,
    provider       text NOT NULL,
    model          text,
    purpose        text NOT NULL,
    task_key       text,
    attempt        int,
    started_at     timestamptz NOT NULL,
    duration_ms    bigint NOT NULL,
    input_tokens   bigint,
    output_tokens  bigint,
    retries        int NOT NULL DEFAULT 0,
    tool_calls     int NOT NULL DEFAULT 0,
    outcome        text NOT NULL,
    goal_met       boolean
);

CREATE INDEX model_runs_project ON model_runs (project_id);
