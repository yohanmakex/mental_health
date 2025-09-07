#!/usr/bin/env python3
"""
Startup script for MindCare FastAPI Backend
Run this to start the backend server
"""

import uvicorn
import os
import sys
from pathlib import Path

def main():
    # Set environment variables if not already set
    os.environ.setdefault('ENCRYPTION_KEY', 'your-encryption-key-here')
    os.environ.setdefault('JWT_SECRET', 'your-jwt-secret-here')
    os.environ.setdefault('REDIS_URL', 'redis://localhost:6379')
    
    # Check if the main backend file exists
    backend_file = Path('enhanced_mental_health_backend.py')
    if not backend_file.exists():
        print("Error: enhanced_mental_health_backend.py not found!")
        print("Please make sure the backend file is in the current directory.")
        sys.exit(1)
    
    print("Starting MindCare FastAPI Backend...")
    print("Backend will be available at: http://localhost:8000")
    print("Health check endpoint: http://localhost:8000/health")
    print("API docs: http://localhost:8000/docs")
    print("\nPress Ctrl+C to stop the server")
    
    try:
        uvicorn.run(
            "enhanced_mental_health_backend:app",
            host="0.0.0.0",
            port=8000,
            reload=True,
            log_level="info"
        )
    except KeyboardInterrupt:
        print("\nShutting down server...")
    except Exception as e:
        print(f"Error starting server: {e}")
        sys.exit(1)

if __name__ == "__main__":
    main()