#!/bin/zsh
pkill -f "llama-server.*--port 8081" && echo "Stopped." || echo "Not running."
