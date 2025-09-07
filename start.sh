#!/bin/bash

echo "🧠 Starting MindCare Application..."

# Start the backend server
echo "🚀 Starting backend server..."
node server.js &

# Wait a moment for backend to start
sleep 3

# Open the frontend HTML file
echo "🌐 Opening frontend..."
if command -v python3 &> /dev/null; then
    # Use Python's built-in server for the frontend
    cd "$(dirname "$0")"
    python3 -m http.server 3000 &
    echo "Frontend server started on http://localhost:3000"
elif command -v python &> /dev/null; then
    cd "$(dirname "$0")"
    python -m SimpleHTTPServer 3000 &
    echo "Frontend server started on http://localhost:3000"
else
    # Just open the HTML file directly
    open mindcare_integrated.html || xdg-open mindcare_integrated.html
fi

echo "✅ MindCare is starting up!"
echo "📱 Frontend: http://localhost:3000"
echo "🔧 Backend API: http://localhost:3001"
echo ""
echo "Press Ctrl+C to stop all servers"

# Wait for user input to stop
wait