# Quick Docker Deployment

## 🚀 One-Command Deploy

```bash
./deploy.sh
```

Select option **1** for full deployment (setup + build + start).

## 📦 Manual Deployment

### Using Docker Compose (Recommended)

```bash
# 1. Setup environment
cp .env.production .env
# Edit .env with your values

# 2. Build and start
docker-compose up -d

# 3. Check status
curl http://localhost:3000/api/health
```

### Using Docker CLI

```bash
# 1. Build image
docker build -t todo-app:latest .

# 2. Run container
docker run -d \
  --name todo-app \
  -p 3000:3000 \
  -v todo-data:/app/data \
  -e JWT_SECRET=$(openssl rand -base64 32) \
  -e RP_ID=localhost \
  -e ORIGIN=http://localhost:3000 \
  todo-app:latest
```

## 🔧 Essential Commands

```bash
# View logs
docker-compose logs -f

# Stop
docker-compose down

# Restart
docker-compose restart

# Backup database
docker cp todo-app:/app/data/todos.db backup-$(date +%Y%m%d).db

# Shell access
docker-compose exec todo-app sh
```

## 📝 Environment Variables

**Required:**
- `JWT_SECRET` - Generate with: `openssl rand -base64 32`
- `RP_ID` - Your domain (e.g., `localhost` or `todo.example.com`)
- `ORIGIN` - Full URL (e.g., `https://todo.example.com`)

**Optional:**
- `RP_NAME` - App name (default: "Todo App")
- `DATABASE_PATH` - DB path (default: `/app/data/todos.db`)

## 🌐 Production Checklist

- [ ] Set strong `JWT_SECRET`
- [ ] Configure correct `RP_ID` (your domain)
- [ ] Set `ORIGIN` with https://
- [ ] Enable HTTPS (required for WebAuthn)
- [ ] Setup database backups
- [ ] Configure reverse proxy (Nginx/Traefik)

## 📚 Full Documentation

See [DOCKER_DEPLOYMENT.md](./DOCKER_DEPLOYMENT.md) for:
- Detailed configuration options
- Production deployment guide
- Nginx reverse proxy setup
- Backup and restore procedures
- Troubleshooting tips
- Scaling considerations
