#!/bin/bash
# Docker deployment helper script

set -e

echo "🐳 Todo App Docker Deployment Helper"
echo "===================================="
echo ""

# Function to check if Docker is installed
check_docker() {
    if ! command -v docker &> /dev/null; then
        echo "❌ Docker is not installed. Please install Docker first."
        exit 1
    fi
    echo "✅ Docker is installed"
}

# Function to check if Docker Compose is installed
check_docker_compose() {
    if ! command -v docker-compose &> /dev/null && ! docker compose version &> /dev/null; then
        echo "❌ Docker Compose is not installed. Please install Docker Compose first."
        exit 1
    fi
    echo "✅ Docker Compose is available"
}

# Function to generate JWT secret
generate_secret() {
    if command -v openssl &> /dev/null; then
        openssl rand -base64 32
    else
        # Fallback to /dev/urandom
        head -c 32 /dev/urandom | base64
    fi
}

# Function to setup environment file
setup_env() {
    if [ ! -f .env ]; then
        echo ""
        echo "📝 Setting up environment variables..."
        
        # Generate JWT secret
        JWT_SECRET=$(generate_secret)
        
        # Prompt for domain
        read -p "Enter your domain (default: localhost): " DOMAIN
        DOMAIN=${DOMAIN:-localhost}
        
        # Determine protocol
        if [ "$DOMAIN" = "localhost" ]; then
            ORIGIN="http://localhost:3000"
        else
            ORIGIN="https://$DOMAIN"
        fi
        
        # Create .env file
        cat > .env << EOF
JWT_SECRET=$JWT_SECRET
RP_NAME=Todo App
RP_ID=$DOMAIN
ORIGIN=$ORIGIN
NODE_ENV=production
DATABASE_PATH=/app/data/todos.db
EOF
        
        echo "✅ Created .env file with configuration"
        echo "   Domain: $DOMAIN"
        echo "   Origin: $ORIGIN"
    else
        echo "✅ .env file already exists"
    fi
}

# Function to build Docker image
build_image() {
    echo ""
    echo "🔨 Building Docker image..."
    docker build -t todo-app:latest .
    echo "✅ Docker image built successfully"
}

# Function to start containers
start_containers() {
    echo ""
    echo "🚀 Starting containers with Docker Compose..."
    docker-compose up -d
    echo "✅ Containers started"
}

# Function to show status
show_status() {
    echo ""
    echo "📊 Container Status:"
    docker-compose ps
    
    echo ""
    echo "🏥 Health Check:"
    sleep 3  # Wait for container to be ready
    if curl -f http://localhost:3000/api/health &> /dev/null; then
        echo "✅ Application is healthy and responding"
    else
        echo "⚠️  Application might still be starting. Check logs with: docker-compose logs -f"
    fi
    
    echo ""
    echo "🌐 Application is running at: http://localhost:3000"
    echo ""
    echo "📋 Useful commands:"
    echo "   View logs:        docker-compose logs -f"
    echo "   Stop containers:  docker-compose down"
    echo "   Restart:          docker-compose restart"
    echo "   Backup database:  docker-compose exec todo-app cat /app/data/todos.db > backup.db"
}

# Function to stop containers
stop_containers() {
    echo ""
    echo "🛑 Stopping containers..."
    docker-compose down
    echo "✅ Containers stopped"
}

# Function to show logs
show_logs() {
    echo ""
    echo "📜 Showing logs (Ctrl+C to exit)..."
    docker-compose logs -f
}

# Main menu
main_menu() {
    echo ""
    echo "Select an option:"
    echo "1) Full deployment (setup + build + start)"
    echo "2) Build Docker image only"
    echo "3) Start containers"
    echo "4) Stop containers"
    echo "5) Show status"
    echo "6) Show logs"
    echo "7) Setup environment only"
    echo "8) Exit"
    echo ""
    read -p "Enter choice [1-8]: " choice
    
    case $choice in
        1)
            check_docker
            check_docker_compose
            setup_env
            build_image
            start_containers
            show_status
            ;;
        2)
            check_docker
            build_image
            ;;
        3)
            check_docker
            check_docker_compose
            start_containers
            show_status
            ;;
        4)
            stop_containers
            ;;
        5)
            show_status
            ;;
        6)
            show_logs
            ;;
        7)
            setup_env
            ;;
        8)
            echo "👋 Goodbye!"
            exit 0
            ;;
        *)
            echo "❌ Invalid choice"
            main_menu
            ;;
    esac
}

# Run main menu
main_menu
