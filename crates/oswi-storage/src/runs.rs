use crate::Store;
use anyhow::Result;
use chrono::{DateTime, Utc};
use serde::Serialize;
use sqlx::Row;
use uuid::Uuid;

/// What the engine knows about a finished agent run.
#[derive(Debug, Clone)]
pub struct NewRun {
    pub id: Uuid,
    pub project_id: Uuid,
    pub role: String,
    pub provider: String,
    pub model: Option<String>,
    /// `planning`, `task`, `goal_check` or `advisor`.
    pub purpose: &'static str,
    pub task_key: Option<String>,
    pub attempt: Option<i32>,
    pub started_at: DateTime<Utc>,
    pub duration_ms: i64,
    pub input_tokens: Option<i64>,
    pub output_tokens: Option<i64>,
    pub retries: i32,
    pub tool_calls: i32,
    /// `completed`, `failed` or `cancelled`.
    pub outcome: &'static str,
}

/// Runs grouped by model (and optionally by role). Token sums only cover runs that reported tokens.
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct RunStat {
    pub provider: String,
    pub model: Option<String>,
    pub role: Option<String>,
    pub runs: i64,
    pub completed: i64,
    pub failed: i64,
    pub cancelled: i64,
    pub avg_seconds: f64,
    pub runs_with_tokens: i64,
    pub input_tokens: Option<i64>,
    pub output_tokens: Option<i64>,
    pub tool_calls: i64,
    pub retries: i64,
    /// Runs judged by a later goal check, and how many of those were met.
    pub goal_checked: i64,
    pub goal_met: i64,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct RunStats {
    pub by_model: Vec<RunStat>,
    pub by_role: Vec<RunStat>,
}

impl Store {
    pub async fn record_run(&self, run: NewRun) -> Result<()> {
        sqlx::query(
            "INSERT INTO model_runs (id, project_id, role, provider, model, purpose, task_key, attempt, started_at, duration_ms,
                                     input_tokens, output_tokens, retries, tool_calls, outcome)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
             ON CONFLICT (id) DO NOTHING",
        )
        .bind(run.id)
        .bind(run.project_id)
        .bind(run.role)
        .bind(run.provider)
        .bind(run.model)
        .bind(run.purpose)
        .bind(run.task_key)
        .bind(run.attempt)
        .bind(run.started_at)
        .bind(run.duration_ms)
        .bind(run.input_tokens)
        .bind(run.output_tokens)
        .bind(run.retries)
        .bind(run.tool_calls)
        .bind(run.outcome)
        .execute(&self.pool)
        .await?;
        Ok(())
    }

    /// A goal check judged the work so far: the planning and task runs not yet judged get its verdict.
    pub async fn mark_goal_result(&self, project_id: Uuid, met: bool) -> Result<()> {
        sqlx::query("UPDATE model_runs SET goal_met = $2 WHERE project_id = $1 AND goal_met IS NULL AND purpose IN ('planning', 'task')")
            .bind(project_id)
            .bind(met)
            .execute(&self.pool)
            .await?;
        Ok(())
    }

    /// The newest goal check of a project: its event number and whether it was met.
    pub async fn latest_goal_check(&self, project_id: Uuid) -> Result<Option<(i64, bool)>> {
        let row = sqlx::query("SELECT seq, payload->>'met' AS met FROM events WHERE project_id = $1 AND kind = 'GoalChecked' ORDER BY seq DESC LIMIT 1")
            .bind(project_id)
            .fetch_optional(&self.pool)
            .await?;
        Ok(row.map(|r| (r.get::<i64, _>("seq"), r.get::<Option<String>, _>("met").as_deref() == Some("true"))))
    }

    /// Aggregates the run log by model, and by model and role. Goal checks themselves and advisor chats
    /// are left out: they judge or advise, they do not build.
    pub async fn run_stats(&self) -> Result<RunStats> {
        Ok(RunStats { by_model: self.stats(false).await?, by_role: self.stats(true).await? })
    }

    async fn stats(&self, by_role: bool) -> Result<Vec<RunStat>> {
        let role = if by_role { "role" } else { "NULL::text" };
        let group = if by_role { "provider, model, role" } else { "provider, model" };
        let sql = format!(
            "SELECT provider, model, {role} AS role,
                    count(*) AS runs,
                    count(*) FILTER (WHERE outcome = 'completed') AS completed,
                    count(*) FILTER (WHERE outcome = 'failed') AS failed,
                    count(*) FILTER (WHERE outcome = 'cancelled') AS cancelled,
                    COALESCE(avg(duration_ms), 0)::float8 / 1000.0 AS avg_seconds,
                    count(*) FILTER (WHERE input_tokens IS NOT NULL OR output_tokens IS NOT NULL) AS runs_with_tokens,
                    sum(input_tokens)::bigint AS input_tokens,
                    sum(output_tokens)::bigint AS output_tokens,
                    COALESCE(sum(tool_calls), 0)::bigint AS tool_calls,
                    COALESCE(sum(retries), 0)::bigint AS retries,
                    count(goal_met) AS goal_checked,
                    count(*) FILTER (WHERE goal_met) AS goal_met
             FROM model_runs WHERE purpose IN ('planning', 'task')
             GROUP BY {group} ORDER BY runs DESC, provider, model, 3"
        );
        let rows = sqlx::query(&sql).fetch_all(&self.pool).await?;
        rows.iter()
            .map(|r| {
                Ok(RunStat {
                    provider: r.try_get("provider")?,
                    model: r.try_get("model")?,
                    role: r.try_get("role")?,
                    runs: r.try_get("runs")?,
                    completed: r.try_get("completed")?,
                    failed: r.try_get("failed")?,
                    cancelled: r.try_get("cancelled")?,
                    avg_seconds: r.try_get("avg_seconds")?,
                    runs_with_tokens: r.try_get("runs_with_tokens")?,
                    input_tokens: r.try_get("input_tokens")?,
                    output_tokens: r.try_get("output_tokens")?,
                    tool_calls: r.try_get("tool_calls")?,
                    retries: r.try_get("retries")?,
                    goal_checked: r.try_get("goal_checked")?,
                    goal_met: r.try_get("goal_met")?,
                })
            })
            .collect()
    }
}
