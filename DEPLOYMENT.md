# Deployment and release

The configuration is supplied, but no cloud resources have been created and no live deployment has been performed by the agent.

## Local production-style run

Install Docker Engine with Compose. Copy `.env.example` to `.env`, supply a long random hex PostgreSQL password, then run:

```sh
docker compose up --build -d --wait
```

The app listens on `127.0.0.1:8000`, serving both the built React app and API. In production put it behind an HTTPS reverse proxy, keep `APP_COOKIE_SECURE=true`, and rate-limit `/api/auth` and request bodies at the proxy (6MB maximum). For HTTP-only local Docker testing set `APP_COOKIE_SECURE=false` explicitly.

Data is in the named PostgreSQL volume. App restarts do not delete it. `docker compose down -v` deletes data and is not part of a release or rollback procedure.

## Model and registration settings

No default model key or fake production mode is provided. Set `APP_MODEL_BASE_URL` to a trusted server-side chat-completions-compatible base URL (including `/v1` if required), `APP_MODEL_API_KEY`, and `APP_MODEL_NAME`. The provider must support JSON object output. Set `APP_MODEL_PROVIDER_NOTICE` to its name and actual data-handling policy so users know what they consent to.

Default production registration is off. For a limited pilot enable registration and set an invitation code. Use a single application process initially; the built-in login throttle is process-local. Verify proxy limits before public use. Generation quotas are database-transactional per UTC day and count failed attempts as well; limits constrain calls, not a guaranteed RMB amount. Check the provider's token prices and set its own billing cap within the agreed budget.

The model request is synchronous and bounded by a timeout; this MVP has no durable background queue or live token streaming. Refreshing or losing a connection should be followed by checking history before retrying. Interrupted attempts may remain `generating`; do not interpret them as success. Separate workers and task recovery can be added when usage justifies them.

## CI/CD

PRs and pushes run backend checks, frontend tests/build, and deterministic browser workflows. PostgreSQL migration compatibility is checked in a disposable CI database. Ordinary tests never use a real model or real resumes.

A push to `main` publishes a SHA-tagged image to GHCR only after all three jobs pass. To enable deployment:

1. Prepare `/opt/job-resume-ai` on your server with Docker/Compose, HTTPS proxy and a private `.env`. No credentials belong in Git or the image.
2. Make the GHCR package pullable by that server (public package or a separately configured read-only registry login).
3. Add repository/environment secrets: `DEPLOY_HOST`, `DEPLOY_USER`, optional `DEPLOY_PORT`, `DEPLOY_KEY`, and a verified `DEPLOY_KNOWN_HOSTS` entry. Do not disable host-key verification.
4. Set repository variable `DEPLOY_ENABLED=true`. Configure the `production` environment approval/branch rules as available for your GitHub plan.

The workflow uploads only compose.yml, pulls the tested image, performs the migration at container startup, waits for container health, and checks the API. Secrets remain on the server or in GitHub Secrets. Deployment is disabled until explicitly configured. Workflow YAML is not evidence of a successful remote run.

## Rollback and privacy

Record each successful commit SHA and image name. To roll back the application, set `APP_IMAGE` to the previous image and run `docker compose up -d --no-build --wait app`. Keep that image setting in the server's private release configuration if you expect to restart it manually. A health check alone does not establish business correctness: also test login, upload and export with synthetic data.

Before schema changes back up PostgreSQL with your normal backup procedure, and test restoration. Rolling back an image does not roll back a database. The current initial migration's downgrade destroys the MVP tables and is for disposable migration tests, not a production recovery step.

Original uploads are processed temporarily and closed, not kept as permanent files. The framework may spool larger uploads to temporary disk. Confirmed text, JD and drafts are stored in PostgreSQL. Deletion removes app records; backups and provider-retained data follow separately stated retention policies. Operational logs must not include document content or keys.
