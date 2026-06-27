# yt-summarize

A single-file CLI tool that extracts YouTube video transcripts and summarizes them using **any LLM CLI**. Uses [uv](https://docs.astral.sh/uv/) with PEP 723 inline dependencies — no virtualenv, no `pip install`, no setup.

## Prerequisites

**1. Install uv** (if you don't have it):

```bash
# macOS / Linux
curl -LsSf https://astral.sh/uv/install.sh | sh

# Windows
powershell -ExecutionPolicy ByPass -c "irm https://astral.sh/uv/install.ps1 | iex"
```

**2. Have at least one LLM CLI installed:**

| LLM         | Install                                    |
|-------------|--------------------------------------------|
| Claude CLI  | `npm install -g @anthropic-ai/claude-code` |
| Gemini CLI  | `npm install -g @anthropic-ai/gemini-cli`  |
| Ollama      | https://ollama.com/download                |
| Perplexity  | Check their current CLI docs               |
| llm         | `uv tool install llm`                      |

> Verify install commands against each project's current docs — they may change.

That's it. No `pip install`, no `requirements.txt`. uv handles `youtube-transcript-api` and `yt-dlp` automatically from the inline metadata in the script.

## Quick Start

### 1. Create your config file

```json
{
  "llm": "claude",
  "output": "my_summary.md",
  "videos": [
    "https://www.youtube.com/watch?v=abc123",
    "https://www.youtube.com/watch?v=def456"
  ]
}
```

### 2. Run it

```bash
# Uses the LLM specified in config (defaults to claude)
uv run yt_summarize.py --config videos.json

# Override the LLM on the command line
uv run yt_summarize.py --config videos.json --llm gemini
uv run yt_summarize.py --config videos.json --llm ollama
uv run yt_summarize.py --config videos.json --llm "ollama run mistral"

# Custom output path
uv run yt_summarize.py --config videos.json --output weekly_digest.md

# Just extract transcripts, skip the LLM step
uv run yt_summarize.py --config videos.json --transcript-only
```

### 3. Or make it directly executable

```bash
chmod +x yt_summarize.py
./yt_summarize.py --config videos.json
```

The shebang (`#!/usr/bin/env -S uv run --script`) handles everything — uv resolves dependencies, creates a cached environment, and runs the script. First run installs deps; subsequent runs reuse the cache and start instantly.

## LLM Presets

These short names are built in:

| Preset        | Expands to                                    | Input method |
|---------------|-----------------------------------------------|--------------|
| `claude`      | `claude -p {prompt_file} --output-format text`| File         |
| `gemini`      | `gemini -p {prompt_file}`                     | File         |
| `ollama`      | `ollama run llama3.1`                         | Stdin        |
| `perplexity`  | `pplx -p {prompt_file}`                       | File         |
| `llm`         | `llm`                                         | Stdin        |

### Custom commands

Pass any shell command as `--llm`:

- **File mode** — include `{prompt_file}` in your command; the script writes the prompt to a temp file and substitutes the path:
  ```bash
  --llm "my-tool --input {prompt_file}"
  ```

- **Stdin mode** — if no `{prompt_file}` placeholder, the prompt is piped via stdin:
  ```bash
  --llm "ollama run deepseek-r1"
  ```

## Config File Format

```json
{
  "llm": "claude",           // LLM preset or command (optional, default: claude)
  "output": "summary.md",    // Output file path (optional, auto-generated if omitted)
  "videos": [                // List of YouTube URLs
    "https://www.youtube.com/watch?v=...",
    "https://youtu.be/..."
  ]
}
```

The `videos` key can also be named `urls`.

## How It Works

1. **Extract** — Pulls transcripts via `youtube-transcript-api` (preferred) or `yt-dlp` (fallback)
2. **Build prompt** — Assembles all transcripts into a structured prompt requesting summaries, highlights, and themes
3. **Call LLM** — Sends the prompt to your chosen LLM CLI
4. **Save** — Writes the Markdown response to your output file

## Tips

- **Long videos:** Some LLMs have context limits. Claude handles ~200K tokens. For many long videos, consider batching.
- **No transcript?** Some videos lack captions. The script reports an error for those and continues.
- **Customize the prompt:** Edit `build_prompt()` in the script to change what the LLM produces.
- **Ollama models:** Swap models with the full command: `--llm "ollama run llama3.1:70b"`
- **Lock dependencies:** Run `uv lock --script yt_summarize.py` to pin exact versions for reproducibility.
