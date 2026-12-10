use anyhow::{Context, Result, bail};
use sqlx::postgres::{PgConnectOptions, PgConnection};
use sqlx::{Connection, Row};
use std::path::{Path, PathBuf};
use std::process::Stdio;
use tokio::process::Command;

const PORT: u16 = 54329;
const SUPERUSER: &str = "oswi";
const DATABASE: &str = "oswi";
const MAX_SOCKET_PATH: usize = 100;

pub struct ManagedPostgres {
    bin: PathBuf,
    data: PathBuf,
    socket: PathBuf,
    log: PathBuf,
}

fn find_bin_dir() -> Result<PathBuf> {
    let mut candidates: Vec<PathBuf> = Vec::new();
    if let Ok(dir) = std::env::var("OSWI_PG_BIN") {
        candidates.push(dir.into());
    }
    for version in [17, 16, 15] {
        candidates.push(format!("/opt/homebrew/opt/postgresql@{version}/bin").into());
        candidates.push(format!("/usr/local/opt/postgresql@{version}/bin").into());
    }
    candidates.push("/Applications/Postgres.app/Contents/Versions/latest/bin".into());
    candidates.push("/opt/homebrew/bin".into());
    candidates.push("/usr/local/bin".into());
    if let Some(path) = std::env::var_os("PATH") {
        candidates.extend(std::env::split_paths(&path));
    }
    candidates
        .into_iter()
        .find(|d| d.join("pg_ctl").is_file() && d.join("initdb").is_file())
        .context("PostgreSQL was not found. Install it with `brew install postgresql@16`, or set OSWI_PG_BIN.")
}

fn socket_dir(root: &Path) -> PathBuf {
    let preferred = root.join("run");
    if preferred.as_os_str().len() + "/.s.PGSQL.54329".len() <= MAX_SOCKET_PATH {
        return preferred;
    }
    let hash = root
        .to_string_lossy()
        .bytes()
        .fold(0xcbf29ce484222325u64, |h, b| (h ^ b as u64).wrapping_mul(0x100000001b3));
    PathBuf::from(format!("/tmp/oswi-pg-{hash:x}"))
}

impl ManagedPostgres {
    pub fn new(root: &Path) -> Result<Self> {
        Ok(Self {
            bin: find_bin_dir()?,
            data: root.join("postgres"),
            socket: socket_dir(root),
            log: root.join("postgres.log"),
        })
    }

    fn command(&self, program: &str) -> Command {
        let mut cmd = Command::new(self.bin.join(program));
        cmd.env("LC_ALL", "C").stdin(Stdio::null());
        cmd
    }

    pub async fn start(&self) -> Result<PgConnectOptions> {
        prepare_private_dir(&self.socket)?;
        if !self.data.join("PG_VERSION").is_file() {
            self.initialize().await?;
        }
        if !self.is_running().await? {
            let socket = self.socket.to_string_lossy().replace('\'', "''");
            let settings = format!("listen_addresses = ''\nunix_socket_directories = '{socket}'\nport = {PORT}\n");
            std::fs::write(self.data.join("oswi.conf"), settings)?;
            let status = self
                .command("pg_ctl")
                .arg("-D")
                .arg(&self.data)
                .arg("-l")
                .arg(&self.log)
                .args(["-w", "-t", "30", "start"])
                .stdout(Stdio::null())
                .status()
                .await?;
            if !status.success() {
                bail!("PostgreSQL failed to start. See {}", self.log.display());
            }
        }
        self.ensure_database().await?;
        Ok(self.options(DATABASE))
    }

    async fn initialize(&self) -> Result<()> {
        std::fs::create_dir_all(&self.data)?;
        let output = self
            .command("initdb")
            .arg("-D")
            .arg(&self.data)
            .args(["-U", SUPERUSER, "--auth-local=trust", "--auth-host=reject", "--encoding=UTF8", "--locale=C"])
            .output()
            .await?;
        if !output.status.success() {
            bail!("initdb failed: {}", String::from_utf8_lossy(&output.stderr));
        }
        let conf = self.data.join("postgresql.conf");
        let mut text = std::fs::read_to_string(&conf)?;
        text.push_str("\ninclude_if_exists = 'oswi.conf'\n");
        std::fs::write(conf, text)?;
        Ok(())
    }

    pub async fn is_running(&self) -> Result<bool> {
        let status = self
            .command("pg_ctl")
            .arg("-D")
            .arg(&self.data)
            .arg("status")
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .status()
            .await?;
        Ok(status.success())
    }

    pub async fn stop(&self) -> Result<()> {
        if self.is_running().await? {
            let status = self
                .command("pg_ctl")
                .arg("-D")
                .arg(&self.data)
                .args(["-m", "fast", "-w", "stop"])
                .stdout(Stdio::null())
                .status()
                .await?;
            if !status.success() {
                bail!("PostgreSQL did not stop cleanly");
            }
        }
        Ok(())
    }

    fn options(&self, database: &str) -> PgConnectOptions {
        PgConnectOptions::new_without_pgpass()
            .socket(&self.socket)
            .port(PORT)
            .username(SUPERUSER)
            .database(database)
    }

    async fn ensure_database(&self) -> Result<()> {
        let mut admin = PgConnection::connect_with(&self.options("postgres")).await?;
        let exists: bool = sqlx::query("SELECT EXISTS(SELECT 1 FROM pg_database WHERE datname = $1)")
            .bind(DATABASE)
            .fetch_one(&mut admin)
            .await?
            .get(0);
        if !exists {
            sqlx::query("CREATE DATABASE oswi").execute(&mut admin).await?;
        }
        admin.close().await?;
        Ok(())
    }
}

fn prepare_private_dir(path: &Path) -> Result<()> {
    use std::os::unix::fs::PermissionsExt;
    std::fs::create_dir_all(path)?;
    std::fs::set_permissions(path, std::fs::Permissions::from_mode(0o700))
        .with_context(|| format!("cannot secure {}", path.display()))?;
    Ok(())
}
