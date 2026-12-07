#!/bin/zsh
# Starts the local model on 127.0.0.1:8081, protected by the API key in ~/.safari-shield/llm.key.
DIR="$HOME/.safari-shield"; MODEL="$HOME/models/lfm3/LFM3-1.7B-Q4_K_M.gguf"
if curl -s -m 2 http://127.0.0.1:8081/health | grep -q ok; then echo "Already running."; exit 0; fi
nohup llama-server -m "$MODEL" --host 127.0.0.1 --port 8081 -c 4096 -ngl 99 -np 1 \
  --api-key "$(cat "$DIR/llm.key")" --jinja > "$DIR/server.log" 2>&1 &
echo "Started (log: $DIR/server.log). It uses about 1.3 GB of memory while running; stop it with ./llm/stop.sh"
