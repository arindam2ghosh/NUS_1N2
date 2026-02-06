# Docker Deployment Guide

## Quick Start

### Using Docker Compose (Recommended)

1. **Build and start the container:**
   ```bash
   docker-compose up -d
   ```

2. **View logs:**
   ```bash
   docker-compose logs -f
   ```

3. **Stop the container:**
   ```bash
   docker-compose down
   ```

### Using Docker CLI

1. **Build the image:**
   ```bash
   docker build -t todo-app:latest .
   ```

2. **Run the container:**
   ```bash
   docker run -d \
     --name todo-app \
     -p 3000:3000 \
     -v todo-data:/app/data \
     -e JWT_SECRET=your-secret-key \
     -e RP_ID=localhost \
     -e ORIGIN=http://localhost:3000 \
     todo-app:latest
   ```

3. **View logs:**
   ```bash
   docker logs -f todo-app
   ```

4. **Stop the container:**
   ```bash
   docker stop todo-app
   docker rm todo-app
   ```

## Environment Variables

Configure these in your `.env.production` or `docker-compose.yml`:

| Variable | Description | Default | Required |
|----------|-------------|---------|----------|
| `JWT_SECRET` | Secret key for JWT signing | - | ✅ Yes |
| `RP_NAME` | WebAuthn Relying Party name | "Todo App" | No |
| `RP_ID` | WebAuthn RP ID (domain) | "localhost" | ✅ Yes |
| `ORIGIN` | Application origin URL | "http://localhost:3000" | ✅ Yes |
| `DATABASE_PATH` | SQLite database file path | "/app/data/todos.db" | No |
| `NODE_ENV` | Node environment | "production" | No |

## Production Deployment

### Prerequisites
- Docker Engine 20.10+
- Docker Compose 2.0+ (if using compose)
- HTTPS enabled domain (required for WebAuthn)

### Steps

1. **Clone the repository:**
   ```bash
   git clone <your-repo>
   cd todo-app
   ```

2. **Configure environment variables:**
   ```bash
   cp .env.production .env
   # Edit .env with your production values
   ```

3. **Update WebAuthn configuration:**
   - Set `RP_ID` to your domain (e.g., `todo.example.com`)
   - Set `ORIGIN` to your full URL (e.g., `https://todo.example.com`)
   - Generate strong `JWT_SECRET`: `openssl rand -base64 32`

4. **Build and deploy:**
   ```bash
   docker-compose up -d --build
   ```

5. **Verify health:**
   ```bash
   curl http://localhost:3000/api/health
   ```

### Nginx Reverse Proxy (Optional)

If deploying behind Nginx for HTTPS:

```nginx
server {
    listen 443 ssl http2;
    server_name todo.example.com;

    ssl_certificate /path/to/cert.pem;
    ssl_certificate_key /path/to/key.pem;

    location / {
        proxy_pass http://localhost:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_cache_bypass $http_upgrade;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

## Data Persistence

The SQLite database is stored in a Docker volume to persist data:

- **Volume name**: `todo-data` (docker-compose) or custom name (docker run)
- **Mount point**: `/app/data` inside container
- **Database file**: `/app/data/todos.db`

### Backup Database

```bash
# Using docker-compose
docker-compose exec todo-app cat /app/data/todos.db > backup.db

# Using docker run
docker cp todo-app:/app/data/todos.db backup.db
```

### Restore Database

```bash
# Stop the container first
docker-compose down

# Restore backup
docker run --rm -v todo-data:/app/data -v $(pwd):/backup alpine \
  cp /backup/backup.db /app/data/todos.db

# Start container
docker-compose up -d
```

## Monitoring

### Health Check

The container includes a health check endpoint:

```bash
curl http://localhost:3000/api/health
```

Response:
```json
{
  "status": "ok",
  "timestamp": "2026-02-06T08:00:00.000Z",
  "uptime": 123.45
}
```

### Container Health Status

```bash
# Check container health
docker ps --filter name=todo-app

# View health check logs
docker inspect todo-app | jq '.[0].State.Health'
```

## Troubleshooting

### Container won't start

1. Check logs:
   ```bash
   docker-compose logs todo-app
   ```

2. Verify environment variables:
   ```bash
   docker-compose config
   ```

3. Ensure port 3000 is not in use:
   ```bash
   lsof -i :3000
   ```

### Database permission issues

Ensure the volume has proper permissions:
```bash
docker-compose exec todo-app ls -la /app/data
```

### WebAuthn not working

1. Verify HTTPS is enabled (WebAuthn requires secure context)
2. Check `RP_ID` matches your domain
3. Ensure `ORIGIN` includes protocol (https://)

### Can't connect to database

Check database file exists and is accessible:
```bash
docker-compose exec todo-app ls -la /app/data/todos.db
```

## Scaling Considerations

### Multi-container Setup

For multiple instances, use a shared database approach:

1. **Extract SQLite to volume:**
   - Current setup uses volume for persistence
   - Each container need its own database or use PostgreSQL

2. **Recommended for production:**
   - Migrate to PostgreSQL/MySQL for better concurrency
   - Use Redis for session storage
   - Add load balancer (e.g., Nginx, Traefik)

### Resource Limits

Add resource limits to docker-compose.yml:

```yaml
services:
  todo-app:
    # ... existing config ...
    deploy:
      resources:
        limits:
          cpus: '1'
          memory: 512M
        reservations:
          cpus: '0.5'
          memory: 256M
```

## Security Best Practices

1. **Never commit `.env` files** with real secrets
2. **Use Docker secrets** for sensitive data in production
3. **Run as non-root user** (already configured in Dockerfile)
4. **Keep base images updated**: `docker-compose pull`
5. **Scan for vulnerabilities**: `docker scan todo-app:latest`
6. **Use HTTPS** in production (WebAuthn requirement)
7. **Set strong JWT_SECRET**: `openssl rand -base64 32`

## CI/CD Integration

### GitHub Actions Example

```yaml
name: Build and Deploy

on:
  push:
    branches: [main]

jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v3
      
      - name: Build Docker image
        run: docker build -t todo-app:latest .
      
      - name: Push to registry
        run: |
          echo ${{ secrets.DOCKER_PASSWORD }} | docker login -u ${{ secrets.DOCKER_USERNAME }} --password-stdin
          docker push todo-app:latest
```

## Frequently Asked Questions

**Q: Can I use this in production?**
A: Yes, but consider migrating to PostgreSQL for better concurrency than SQLite.

**Q: How do I update the app?**
A: Rebuild the container: `docker-compose up -d --build`

**Q: Where is the database stored?**
A: In Docker volume `todo-data`, persists across container restarts.

**Q: Can I use PostgreSQL instead of SQLite?**
A: Yes, but requires code changes to use a PostgreSQL library instead of better-sqlite3.

**Q: WebAuthn doesn't work, why?**
A: WebAuthn requires HTTPS in production. Ensure your domain has SSL certificate and RP_ID matches.

---

For more information, see:
- [Next.js Docker Documentation](https://nextjs.org/docs/deployment#docker-image)
- [WebAuthn Guide](https://webauthn.guide/)
- [Docker Best Practices](https://docs.docker.com/develop/dev-best-practices/)
