use anyhow::{Result, bail};
use oswi_catalog::Catalog;
use oswi_core::{CompileReport, EventPayload};
use oswi_storage::{Origin, Store};
use std::collections::BTreeSet;
use std::path::Path;
use uuid::Uuid;

pub async fn compile_project(store: &Store, catalog: &Catalog, builds: &Path, project: Uuid, origin: Origin<'_>) -> Result<CompileReport> {
    let graph = store.graph(project).await?;
    let boards: BTreeSet<&str> = graph
        .parts
        .iter()
        .filter_map(|p| catalog.get(p.catalog_id.as_deref()?)?.fqbn.as_deref())
        .collect();
    let mut boards = boards.into_iter();
    let (Some(fqbn), None) = (boards.next(), boards.next()) else {
        bail!("compiling needs exactly one kind of microcontroller board in the product");
    };
    let mut report = oswi_firmware::compile(&graph.firmware, fqbn, &builds.join(project.to_string())).await?;
    report.outdated = store.graph(project).await?.firmware != graph.firmware;
    store.append(project, origin, EventPayload::FirmwareCompiled { report: report.clone() }).await?;
    Ok(report)
}
