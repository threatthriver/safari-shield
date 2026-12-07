#!/bin/zsh
# One-time setup for the optional local AI (LFM3-1.7B, 4-bit, about 1.1 GB). Needs Homebrew.
set -e
DIR="$HOME/.safari-shield"; MODEL_DIR="$HOME/models/lfm3"; MODEL="$MODEL_DIR/LFM3-1.7B-Q4_K_M.gguf"
mkdir -p "$DIR" "$MODEL_DIR"
command -v llama-server >/dev/null || brew install llama.cpp
if [ ! -f "$DIR/llm.key" ]; then openssl rand -hex 16 > "$DIR/llm.key"; chmod 600 "$DIR/llm.key"; fi
# Hugging Face is blocked on some networks, so use the ModelScope mirror (resumable).
curl -L -C - --retry 20 -o "$MODEL" \
  "https://modelscope.cn/models/LiquidAI/LFM3-1.7B-GGUF/resolve/master/LFM3-1.7B-Q4_K_M.gguf"
echo "Done. Start the server with ./llm/start.sh"
echo "Then paste this key into the dashboard (Settings > Local AI > API key):"
cat "$DIR/llm.key"
