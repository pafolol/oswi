# 1. Managed local PostgreSQL

Status: accepted

OSWI creates its own cluster with `initdb` in its data directory and controls it with `pg_ctl`. It listens only on a Unix socket (`listen_addresses = ''`), so it cannot collide with or expose a user's existing server.

For now the binaries come from the system. Bundling them with the app is still to be investigated.
