# Render Deployment

Production domain:

```text
cleratianuniversitymanagement.com
```

This project includes a Render Blueprint:

```text
render.yaml
```

The Blueprint creates a Node web service named:

```text
cleratian-university-management
```

## Render Settings

The app is configured for:

```text
Build Command: npm install
Start Command: npm start
Health Check Path: /api/health
Runtime: Node
Domain: cleratianuniversitymanagement.com
```

Recommended production environment variables are included in `render.yaml`:

```text
APP_DOMAIN=cleratianuniversitymanagement.com
CANONICAL_ORIGIN=https://cleratianuniversitymanagement.com
ENFORCE_CANONICAL_HOST=false
DATA_DIR=/var/data
NODE_ENV=production
```

`ENFORCE_CANONICAL_HOST` is set to `false` at first so Render's generated `onrender.com` URL keeps working during setup and verification. After the custom domain works, you can switch it to `true` if you want all non-domain traffic redirected to `https://cleratianuniversitymanagement.com`.

## Persistent Data

The app stores users and students in a JSON file. Render services use an ephemeral filesystem by default, so this Blueprint attaches a persistent disk:

```text
Disk Mount Path: /var/data
DATA_DIR: /var/data
```

This requires a paid Render web service plan. If you deploy on Render's free plan without a disk, user/student changes can disappear after redeploys or restarts.

## Deploy Steps

1. Push this repository to GitHub or GitLab.
2. In Render, create a new Blueprint from the repository.
3. Let Render read `render.yaml` and create the web service.
4. Wait for the first deploy to pass the `/api/health` check.
5. Open the Render service's Custom Domains section.
6. Confirm `cleratianuniversitymanagement.com` is listed, or add it manually if needed.
7. Update DNS records at your domain registrar using the values Render shows.
8. Return to Render and click Verify for the domain.

Render automatically provisions and renews TLS certificates for verified custom domains.

## DNS Records

Use the exact DNS target Render gives you in the Custom Domains panel. For the root domain, many DNS providers use an `A`, `ALIAS`, or `ANAME` record. For `www`, use the `CNAME` target Render provides.

```text
Root domain: cleratianuniversitymanagement.com
WWW domain: www.cleratianuniversitymanagement.com
```

Remove any `AAAA` records while configuring the Render domain, because Render custom domain routing uses IPv4.
