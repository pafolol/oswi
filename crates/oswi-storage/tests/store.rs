use oswi_catalog::Catalog;
use oswi_core::{Mode, Patch, ProviderKind, Role, TaskStatus};
use oswi_storage::{ManagedPostgres, NewTask, Origin, Store};

#[tokio::test]
async fn persists_projects_events_and_concurrent_patches() {
    let root = std::env::temp_dir().join(format!("oswi-test-{}", uuid::Uuid::new_v4().simple()));
    let postgres = ManagedPostgres::new(&root).unwrap();
    let options = postgres.start().await.unwrap();
    let store = Store::connect(options.clone()).await.unwrap();
    let catalog = Catalog::builtin().unwrap();

    let project = store
        .create_project("Rover", "Build a rover", Mode::Autopilot, ProviderKind::ClaudeCode, None)
        .await
        .unwrap();
    let mut live = store.subscribe();

    let handles: Vec<_> = (0..12)
        .map(|_| {
            let (store, catalog, id) = (store.clone(), catalog.clone(), project.id);
            tokio::spawn(async move {
                let patch = Patch::AddComponent { catalog_id: "led-5mm".into(), name: None, position: None };
                store.apply_patch(&catalog, id, Origin::default(), patch).await.unwrap();
            })
        })
        .collect();
    for handle in handles {
        handle.await.unwrap();
    }

    let graph = store.graph(project.id).await.unwrap();
    assert_eq!(graph.parts.len(), 12, "no concurrent patch may be lost");
    assert_eq!(store.project(project.id).await.unwrap().revision, 12);

    let events = store.events_since(project.id, 0).await.unwrap();
    let sequence: Vec<i64> = events.iter().map(|e| e.seq).collect();
    assert_eq!(sequence, (1..=13).collect::<Vec<i64>>());

    let mut previous = 1;
    for _ in 0..12 {
        let oswi_storage::Update::Event { event } = live.recv().await.unwrap() else { panic!("expected event") };
        assert!(event.seq > previous, "live events must arrive in order");
        previous = event.seq;
    }

    let rejected = Patch::AddComponent { catalog_id: "nope".into(), name: None, position: None };
    assert!(store.apply_patch(&catalog, project.id, Origin::default(), rejected).await.is_err());
    assert_eq!(store.project(project.id).await.unwrap().revision, 12);

    let task = |depends_on: Vec<String>| NewTask {
        title: "Wire".into(),
        brief: "Wire it".into(),
        role: Role::Electronics,
        depends_on,
        status: TaskStatus::Pending,
    };
    assert!(store.create_task(project.id, Origin::default(), task(vec!["T9".into()])).await.is_err());
    store.create_task(project.id, Origin::default(), task(vec![])).await.unwrap();
    store.create_task(project.id, Origin::default(), task(vec!["T1".into()])).await.unwrap();

    store.close().await;
    postgres.stop().await.unwrap();
    postgres.start().await.unwrap();
    let reopened = Store::connect(options).await.unwrap();
    assert_eq!(reopened.graph(project.id).await.unwrap().parts.len(), 12);
    reopened.recover_interrupted().await.unwrap();
    assert!(reopened.tasks(project.id).await.unwrap().iter().all(|t| t.status == TaskStatus::Cancelled));
    reopened.close().await;
    postgres.stop().await.unwrap();
    std::fs::remove_dir_all(root).unwrap();
}

#[tokio::test]
async fn creates_a_project_with_a_given_graph() {
    let root = std::env::temp_dir().join(format!("oswi-test-{}", uuid::Uuid::new_v4().simple()));
    let postgres = ManagedPostgres::new(&root).unwrap();
    let store = Store::connect(postgres.start().await.unwrap()).await.unwrap();

    let mut graph = oswi_core::ProductGraph::default();
    graph.parts.push(oswi_core::graph::Part {
        id: "p1".into(),
        name: "LED".into(),
        catalog_id: Some("led-5mm".into()),
        custom: None,
        position: [0.0; 3],
        rotation: [0.0; 3],
        solid: None,
        resolved: None,
        bought: None,
        model: None,
    });
    let project = store
        .create_project_with_graph("Rover", "Build a rover", Mode::Autopilot, ProviderKind::ClaudeCode, None, graph)
        .await
        .unwrap();

    let stored = store.graph(project.id).await.unwrap();
    assert_eq!(stored.parts.len(), 1);
    assert_eq!(stored.parts[0].id, "p1");
    assert_eq!(project.name, "Rover");

    store.close().await;
    postgres.stop().await.unwrap();
    std::fs::remove_dir_all(root).unwrap();
}
