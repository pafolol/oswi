use chrono::Utc;
use oswi_core::{Mode, ProviderKind};
use oswi_storage::{ManagedPostgres, NewRun, Store};
use uuid::Uuid;

fn run(project: Uuid, role: &str, model: Option<&str>, purpose: &'static str, outcome: &'static str, ms: i64, tokens: Option<(i64, i64)>) -> NewRun {
    NewRun {
        id: Uuid::new_v4(),
        project_id: project,
        role: role.into(),
        provider: if model.is_some() { "anthropic" } else { "claude_code" }.into(),
        model: model.map(str::to_owned),
        purpose,
        task_key: None,
        attempt: Some(1),
        started_at: Utc::now(),
        duration_ms: ms,
        input_tokens: tokens.map(|t| t.0),
        output_tokens: tokens.map(|t| t.1),
        retries: 1,
        tool_calls: 4,
        outcome,
    }
}

#[tokio::test]
async fn aggregates_runs_by_model_and_role_and_keeps_unknown_tokens_null() {
    let root = std::env::temp_dir().join(format!("oswi-runs-{}", Uuid::new_v4().simple()));
    let postgres = ManagedPostgres::new(&root).unwrap();
    let store = Store::connect(postgres.start().await.unwrap()).await.unwrap();
    let project = store.create_project("P", "p", Mode::Autopilot, ProviderKind::Anthropic, Some("claude-sonnet-5-5")).await.unwrap().id;

    let sonnet = Some("claude-sonnet-5-5");
    store.record_run(run(project, "chief", sonnet, "planning", "completed", 2000, Some((100, 50)))).await.unwrap();
    store.record_run(run(project, "woodworking", sonnet, "task", "completed", 4000, Some((300, 150)))).await.unwrap();
    store.record_run(run(project, "woodworking", sonnet, "task", "failed", 6000, None)).await.unwrap();
    store.record_run(run(project, "woodworking", None, "task", "completed", 1000, None)).await.unwrap();
    store.record_run(run(project, "chief", sonnet, "goal_check", "completed", 9000, Some((1, 1)))).await.unwrap();
    store.mark_goal_result(project, true).await.unwrap();
    store.record_run(run(project, "woodworking", sonnet, "task", "cancelled", 3000, Some((10, 5)))).await.unwrap();

    let stats = store.run_stats().await.unwrap();
    assert_eq!(stats.by_model.len(), 2, "goal checks are not counted");
    let s = stats.by_model.iter().find(|r| r.model.as_deref() == sonnet).unwrap();
    assert_eq!((s.runs, s.completed, s.failed, s.cancelled), (4, 2, 1, 1));
    assert_eq!(s.avg_seconds, 3.75);
    assert_eq!((s.input_tokens, s.output_tokens, s.runs_with_tokens), (Some(410), Some(205), 3));
    assert_eq!((s.tool_calls, s.retries), (16, 4));
    assert_eq!((s.goal_checked, s.goal_met), (3, 3), "only runs before the check were judged; the later one is still open");
    let cli = stats.by_model.iter().find(|r| r.model.is_none()).unwrap();
    assert_eq!((cli.input_tokens, cli.output_tokens), (None, None), "unknown tokens stay null");
    assert_eq!(cli.goal_met, 1);

    let wood = stats.by_role.iter().find(|r| r.role.as_deref() == Some("woodworking") && r.model.as_deref() == sonnet).unwrap();
    assert_eq!(wood.runs, 3);
    assert_eq!(stats.by_role.len(), 3);
    assert_eq!(store.latest_goal_check(project).await.unwrap(), None);
    store.close().await;
    postgres.stop().await.unwrap();
}
