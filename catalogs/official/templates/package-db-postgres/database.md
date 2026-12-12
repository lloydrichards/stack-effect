## Start Postgres

Open the Postgres package directory. If it has no `.env` file, copy `.env.example` to `.env`. To run several local Postgres packages, set a distinct `COMPOSE_PROJECT_NAME` and `POSTGRES_PORT` in each package's `.env`. Set the port in `DATABASE_URL` to match.

Start Postgres and wait for it to accept connections.

```sh
docker compose --env-file .env -f docker-compose.yml up -d --wait
```

From the same directory, run the migrations and health check with the connection settings from `.env`. In a POSIX shell, use a subshell so the settings apply only to these commands.

```sh
(
  set -a
  . ./.env
  {{stack:runCommand}} db:migrate && {{stack:runCommand}} db:health
)
```

The health check prints `Database is healthy`. Add new migrations under `src/migrations/` in this package. To stop Postgres and keep its data, run `docker compose --env-file .env -f docker-compose.yml down`.
