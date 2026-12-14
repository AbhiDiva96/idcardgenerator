# Deployment (Hostinger VPS)

A push to `main` runs tests, builds two Docker images, pushes them to Docker Hub, and on the VPS backs up the database, pulls the images and restarts. Same layout as
flowfiny: the host nginx terminates HTTPS and forwards to the app, which listens on `127.0.0.1:3020`.

## One-time setup

### 1. Domain
`card.theavcreation.in` already has an `A` record pointing to `201.18.197.233`. HTTPS is required: the login
cookie is `Secure`, so the app cannot be used over plain HTTP.

### 2. Prepare the VPS
```bash
scp deploy/setup-vps.sh USER@201.18.197.233:~/
ssh USER@201.18.197.233 'bash ~/setup-vps.sh card.theavcreation.in you@example.com'
```
This creates `~/sms/.env` with random secrets and gets the certificate. Keep a private copy of that
file. A third argument changes the port if 3020 is taken. `USER` must be able to run Docker and,
if not root, passwordless `sudo`.

### 3. Docker Hub and GitHub
On Docker Hub, create a **private** repository named `sms` before the first push (a repository
created automatically by a push can be public, and the server image contains the source code).

Create a **private** GitHub repository. Under Settings → Secrets and variables → Actions add:

| Secret | Value |
| --- | --- |
| `DOCKER_USERNAME` | Docker Hub username |
| `DOCKER_TOKEN` | Docker Hub access token with Read & Write |
| `SSH_HOST` | `201.18.197.233` |
| `SSH_USER` | the user you log in as |
| `SSH_PRIVATE_KEY` | that user's private key |
| `SSH_PORT` | only if not 22 |

### 4. First push
```bash
git init -b main
git add .
git status          # check that no .env or backup file is listed
git commit -m "Initial commit"
git remote add origin git@github.com:YOUR_USER/YOUR_REPO.git
git push -u origin main
```

### 5. Create your admin account (after the first deploy succeeds)
```bash
ssh USER@201.18.197.233
cd ~/sms
read -p "Email: " ADMIN_EMAIL; read -s -p "Password (10+ chars): " ADMIN_PASSWORD; echo
export ADMIN_EMAIL ADMIN_PASSWORD
docker compose -f docker-compose.prod.yml exec -e ADMIN_EMAIL -e ADMIN_PASSWORD server node dist/scripts/create-admin.js
unset ADMIN_PASSWORD
```
Do not run `prisma:seed` in production: it creates accounts with publicly known passwords.

## Operations
Run on the VPS in `~/sms`:
```bash
docker compose -f docker-compose.prod.yml ps
docker compose -f docker-compose.prod.yml logs --tail 50 server web
ls backups/         # database dumps taken before each deploy
certbot renew --dry-run
```
- **Roll back code:** `git revert <commit> && git push`. Database migrations are not reversed.
- Running `docker compose ... up` by hand needs the images of the current release; to restart use
  `docker compose -f docker-compose.prod.yml restart`.
- **Restore a dump:** stop `server`, recreate the database, then pipe `gunzip -c backups/FILE.sql.gz` into `psql`.
- **Backups are on the same VPS.** Copy them elsewhere, along with the `sms-prod_minio_data`
  volume (photos, templates, PDFs, stored in MinIO), which the deploy does not back up.
- Keep a private copy of `/opt/sms/.env`.
