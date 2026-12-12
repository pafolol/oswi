mod postgres;
mod runs;

pub use postgres::ManagedPostgres;
pub use runs::{NewRun, RunStat, RunStats};

use anyhow::{Context, Result};
use oswi_catalog::Catalog;
use oswi_core::{Event, EventPayload, Mode, Patch, ProductGraph, Project, ProjectStatus, ProviderKind, Role, Task, TaskStatus};
use serde::Serialize;
use sqlx::postgres::{PgConnectOptions, PgPoolOptions, PgRow};
use sqlx::types::Json;
use sqlx::{PgPool, Postgres, Row, Transaction};
use std::str::FromStr;
use std::sync::Arc;
use tokio::sync::{Mutex, broadcast};
use uuid::Uuid;

#[derive(Debug, Clone, Serialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum Update {
    Event { event: Event },
    Delta { project_id: Uuid, session_id: Uuid, role: Role, text: String },
    /// New lines from the serial monitor, pushed a few times a second. Not stored.
    Serial { port: String, lines: Vec<(u64, String)> },
}

#[derive(Debug, Clone, Copy, Default)]
pub struct Origin<'a> {
    pub session_id: Option<Uuid>,
    pub task_key: Option<&'a str>,
}

pub struct NewTask {
    pub title: String,
    pub brief: String,
    pub role: Role,
    pub depends_on: Vec<String>,
    pub status: TaskStatus,
}

#[derive(Clone)]
pub struct Store {
    pool: PgPool,
    updates: broadcast::Sender<Update>,
    writer: Arc<Mutex<()>>,
}

fn project_from(row: &PgRow) -> Result<Project> {
    Ok(Project {
        id: row.try_get("id")?,
        name: row.try_get("name")?,
        prompt: row.try_get("prompt")?,
        mode: Mode::parse(row.try_get("mode")?).context("unknown mode")?,
        provider: ProviderKind::parse(row.try_get("provider")?).context("unknown provider")?,
        model: row.try_get("model")?,
        status: ProjectStatus::parse(row.try_get("status")?).context("unknown status")?,
        revision: row.try_get("revision")?,
        created_at: row.try_get("created_at")?,
        updated_at: row.try_get("updated_at")?,
    })
}

fn task_from(row: &PgRow) -> Result<Task> {
    let number: i32 = row.try_get("number")?;
    Ok(Task {
        id: row.try_get("id")?,
        project_id: row.try_get("project_id")?,
        key: format!("T{number}"),
        title: row.try_get("title")?,
        brief: row.try_get("brief")?,
        role: Role::parse(row.try_get("role")?).context("unknown role")?,
        depends_on: row.try_get("depends_on")?,
        status: TaskStatus::parse(row.try_get("status")?).context("unknown task status")?,
        attempts: row.try_get("attempts")?,
        summary: row.try_get("summary")?,
    })
}

fn task_number(key: &str) -> Result<i32> {
    i32::from_str(key.trim_start_matches('T')).with_context(|| format!("invalid task key `{key}`"))
}

impl Store {
    pub async fn connect(options: PgConnectOptions) -> Result<Self> {
        let pool = PgPoolOptions::new().max_connections(8).connect_with(options).await?;
        sqlx::migrate!("./migrations").run(&pool).await?;
        let (updates, _) = broadcast::channel(4096);
        Ok(Self { pool, updates, writer: Arc::new(Mutex::new(())) })
    }

    pub async fn connect_url(url: &str) -> Result<Self> {
        Self::connect(PgConnectOptions::from_str(url)?).await
    }

    pub async fn close(&self) {
        self.pool.close().await;
    }

    pub fn subscribe(&self) -> broadcast::Receiver<Update> {
        self.updates.subscribe()
    }

    pub fn publish_delta(&self, project_id: Uuid, session_id: Uuid, role: Role, text: String) {
        let _ = self.updates.send(Update::Delta { project_id, session_id, role, text });
    }

    pub fn publish_serial(&self, port: String, lines: Vec<(u64, String)>) {
        let _ = self.updates.send(Update::Serial { port, lines });
    }

    async fn insert_event(
        tx: &mut Transaction<'_, Postgres>,
        project_id: Uuid,
        origin: Origin<'_>,
        payload: EventPayload,
    ) -> Result<Event> {
        let row = sqlx::query(
            "UPDATE projects SET event_seq = event_seq + 1, updated_at = now() WHERE id = $1 RETURNING event_seq, revision",
        )
        .bind(project_id)
        .fetch_optional(&mut **tx)
        .await?
        .context("project not found")?;
        let seq: i64 = row.get("event_seq");
        let revision: i64 = row.get("revision");
        let at = sqlx::query(
            "INSERT INTO events (project_id, seq, session_id, task_key, revision, kind, payload)
             VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING at",
        )
        .bind(project_id)
        .bind(seq)
        .bind(origin.session_id)
        .bind(origin.task_key)
        .bind(revision)
        .bind(payload.kind())
        .bind(Json(&payload))
        .fetch_one(&mut **tx)
        .await?
        .get("at");
        Ok(Event {
            seq,
            project_id,
            at,
            session_id: origin.session_id,
            task_key: origin.task_key.map(str::to_owned),
            revision,
            payload,
        })
    }

    fn publish(&self, events: &[Event]) {
        for event in events {
            let _ = self.updates.send(Update::Event { event: event.clone() });
        }
    }

    pub async fn append(&self, project_id: Uuid, origin: Origin<'_>, payload: EventPayload) -> Result<Event> {
        let _guard = self.writer.lock().await;
        let mut tx = self.pool.begin().await?;
        let event = Self::insert_event(&mut tx, project_id, origin, payload).await?;
        tx.commit().await?;
        self.publish(std::slice::from_ref(&event));
        Ok(event)
    }

    pub async fn apply_patch(
        &self,
        catalog: &Catalog,
        project_id: Uuid,
        origin: Origin<'_>,
        patch: Patch,
    ) -> Result<(ProductGraph, Vec<Event>)> {
        let _guard = self.writer.lock().await;
        let mut tx = self.pool.begin().await?;
        let row = sqlx::query("SELECT graph, revision FROM projects WHERE id = $1 FOR UPDATE")
            .bind(project_id)
            .fetch_optional(&mut *tx)
            .await?
            .context("project not found")?;
        let Json(mut graph): Json<ProductGraph> = row.try_get("graph")?;
        let revision: i64 = row.try_get::<i64, _>("revision")? + 1;
        let payloads = graph.apply(catalog, patch)?;
        sqlx::query("UPDATE projects SET graph = $2, revision = $3 WHERE id = $1")
            .bind(project_id)
            .bind(Json(&graph))
            .bind(revision)
            .execute(&mut *tx)
            .await?;
        sqlx::query("INSERT INTO revisions (project_id, revision, graph) VALUES ($1, $2, $3)")
            .bind(project_id)
            .bind(revision)
            .bind(Json(&graph))
            .execute(&mut *tx)
            .await?;
        let mut events = Vec::with_capacity(payloads.len());
        for payload in payloads {
            events.push(Self::insert_event(&mut tx, project_id, origin, payload).await?);
        }
        tx.commit().await?;
        self.publish(&events);
        Ok((graph, events))
    }

    pub async fn create_project(
        &self,
        name: &str,
        prompt: &str,
        mode: Mode,
        provider: ProviderKind,
        model: Option<&str>,
    ) -> Result<Project> {
        self.create_project_with_graph(name, prompt, mode, provider, model, ProductGraph::default()).await
    }

    pub async fn create_project_with_graph(
        &self,
        name: &str,
        prompt: &str,
        mode: Mode,
        provider: ProviderKind,
        model: Option<&str>,
        graph: ProductGraph,
    ) -> Result<Project> {
        let id = Uuid::new_v4();
        sqlx::query(
            "INSERT INTO projects (id, name, prompt, mode, provider, model, status, graph)
             VALUES ($1, $2, $3, $4, $5, $6, 'idle', $7)",
        )
        .bind(id)
        .bind(name)
        .bind(prompt)
        .bind(mode.as_str())
        .bind(provider.as_str())
        .bind(model)
        .bind(Json(graph))
        .execute(&self.pool)
        .await?;
        self.append(id, Origin::default(), EventPayload::ProjectCreated { name: name.into(), prompt: prompt.into() })
            .await?;
        self.project(id).await
    }

    pub async fn project(&self, id: Uuid) -> Result<Project> {
        let row = sqlx::query("SELECT * FROM projects WHERE id = $1")
            .bind(id)
            .fetch_optional(&self.pool)
            .await?
            .context("project not found")?;
        project_from(&row)
    }

    pub async fn projects(&self) -> Result<Vec<Project>> {
        let rows = sqlx::query("SELECT * FROM projects ORDER BY updated_at DESC")
            .fetch_all(&self.pool)
            .await?;
        rows.iter().map(project_from).collect()
    }

    pub async fn graph(&self, id: Uuid) -> Result<ProductGraph> {
        let row = sqlx::query("SELECT graph FROM projects WHERE id = $1")
            .bind(id)
            .fetch_optional(&self.pool)
            .await?
            .context("project not found")?;
        let Json(graph): Json<ProductGraph> = row.try_get("graph")?;
        Ok(graph)
    }

    pub async fn snapshot(&self, id: Uuid) -> Result<(Project, ProductGraph, Vec<Task>, Vec<Event>)> {
        let _guard = self.writer.lock().await;
        Ok((self.project(id).await?, self.graph(id).await?, self.tasks(id).await?, self.events_since(id, 0).await?))
    }

    pub async fn set_status(&self, id: Uuid, status: ProjectStatus) -> Result<()> {
        sqlx::query("UPDATE projects SET status = $2 WHERE id = $1")
            .bind(id)
            .bind(status.as_str())
            .execute(&self.pool)
            .await?;
        self.append(id, Origin::default(), EventPayload::ProjectStatusChanged { status }).await?;
        Ok(())
    }

    pub async fn events_since(&self, project_id: Uuid, after: i64) -> Result<Vec<Event>> {
        let rows = sqlx::query("SELECT * FROM events WHERE project_id = $1 AND seq > $2 ORDER BY seq")
            .bind(project_id)
            .bind(after)
            .fetch_all(&self.pool)
            .await?;
        rows.iter()
            .map(|row| {
                let Json(payload): Json<EventPayload> = row.try_get("payload")?;
                Ok(Event {
                    seq: row.try_get("seq")?,
                    project_id,
                    at: row.try_get("at")?,
                    session_id: row.try_get("session_id")?,
                    task_key: row.try_get("task_key")?,
                    revision: row.try_get("revision")?,
                    payload,
                })
            })
            .collect()
    }

    pub async fn tasks(&self, project_id: Uuid) -> Result<Vec<Task>> {
        let rows = sqlx::query("SELECT * FROM tasks WHERE project_id = $1 ORDER BY number")
            .bind(project_id)
            .fetch_all(&self.pool)
            .await?;
        rows.iter().map(task_from).collect()
    }

    pub async fn create_task(&self, project_id: Uuid, origin: Origin<'_>, new: NewTask) -> Result<Task> {
        let _guard = self.writer.lock().await;
        let mut tx = self.pool.begin().await?;
        sqlx::query("SELECT id FROM projects WHERE id = $1 FOR UPDATE")
            .bind(project_id)
            .execute(&mut *tx)
            .await?;
        let number: i32 = sqlx::query("SELECT COALESCE(MAX(number), 0) + 1 AS n FROM tasks WHERE project_id = $1")
            .bind(project_id)
            .fetch_one(&mut *tx)
            .await?
            .get("n");
        for dependency in &new.depends_on {
            let n = task_number(dependency)?;
            anyhow::ensure!(n >= 1 && n < number, "task `{dependency}` does not exist yet");
        }
        let task = Task {
            id: Uuid::new_v4(),
            project_id,
            key: format!("T{number}"),
            title: new.title,
            brief: new.brief,
            role: new.role,
            depends_on: new.depends_on,
            status: new.status,
            attempts: 0,
            summary: None,
        };
        sqlx::query(
            "INSERT INTO tasks (id, project_id, number, title, brief, role, depends_on, status)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8)",
        )
        .bind(task.id)
        .bind(project_id)
        .bind(number)
        .bind(&task.title)
        .bind(&task.brief)
        .bind(task.role.id())
        .bind(&task.depends_on)
        .bind(task.status.as_str())
        .execute(&mut *tx)
        .await?;
        let event = Self::insert_event(&mut tx, project_id, origin, EventPayload::TaskCreated { task: task.clone() }).await?;
        tx.commit().await?;
        self.publish(std::slice::from_ref(&event));
        Ok(task)
    }

    pub async fn set_task_status(&self, project_id: Uuid, key: &str, status: TaskStatus, summary: Option<String>) -> Result<()> {
        sqlx::query(
            "UPDATE tasks SET status = $3, summary = COALESCE($4, summary),
             attempts = attempts + CASE WHEN $3 = 'running' THEN 1 ELSE 0 END
             WHERE project_id = $1 AND number = $2",
        )
        .bind(project_id)
        .bind(task_number(key)?)
        .bind(status.as_str())
        .bind(&summary)
        .execute(&self.pool)
        .await?;
        self.append(
            project_id,
            Origin { session_id: None, task_key: Some(key) },
            EventPayload::TaskStatusChanged { key: key.into(), status, summary },
        )
        .await?;
        Ok(())
    }

    pub async fn start_session(&self, id: Uuid, project_id: Uuid, role: Role, provider: ProviderKind, task_key: Option<&str>) -> Result<()> {
        sqlx::query(
            "INSERT INTO agent_sessions (id, project_id, role, provider, task_key, status) VALUES ($1, $2, $3, $4, $5, 'running')",
        )
        .bind(id)
        .bind(project_id)
        .bind(role.id())
        .bind(provider.as_str())
        .bind(task_key)
        .execute(&self.pool)
        .await?;
        Ok(())
    }

    pub async fn set_provider_session(&self, id: Uuid, provider_session_id: &str) -> Result<()> {
        sqlx::query("UPDATE agent_sessions SET provider_session_id = $2 WHERE id = $1")
            .bind(id)
            .bind(provider_session_id)
            .execute(&self.pool)
            .await?;
        Ok(())
    }

    pub async fn finish_session(&self, id: Uuid, status: &str) -> Result<()> {
        sqlx::query("UPDATE agent_sessions SET status = $2, finished_at = now() WHERE id = $1")
            .bind(id)
            .bind(status)
            .execute(&self.pool)
            .await?;
        Ok(())
    }

    pub async fn last_provider_session(&self, project_id: Uuid, role: Role, provider: ProviderKind) -> Result<Option<String>> {
        let row = sqlx::query(
            "SELECT provider_session_id FROM agent_sessions
             WHERE project_id = $1 AND role = $2 AND provider = $3 AND status = 'completed' AND provider_session_id IS NOT NULL
             ORDER BY started_at DESC LIMIT 1",
        )
        .bind(project_id)
        .bind(role.id())
        .bind(provider.as_str())
        .fetch_optional(&self.pool)
        .await?;
        Ok(row.map(|r| r.get("provider_session_id")))
    }

    pub async fn recover_interrupted(&self) -> Result<()> {
        sqlx::query("UPDATE agent_sessions SET status = 'interrupted', finished_at = now() WHERE status = 'running'")
            .execute(&self.pool)
            .await?;
        for project in self.projects().await? {
            for task in self.tasks(project.id).await? {
                if matches!(task.status, TaskStatus::Running | TaskStatus::Pending) {
                    self.set_task_status(project.id, &task.key, TaskStatus::Cancelled, Some("OSWI closed while this task was active.".into()))
                        .await?;
                }
            }
            if matches!(project.status, ProjectStatus::Planning | ProjectStatus::Executing) {
                self.set_status(project.id, ProjectStatus::Idle).await?;
            }
        }
        Ok(())
    }
}
