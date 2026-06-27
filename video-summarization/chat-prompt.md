source:

-----------

I'd like to be able to provide a list of youtube video urls to an llm, and have them summarize the content, provide highlights, and write the output to a document. I'd like to have this in a cli command, or a script I can run and provide those lists from a document, like a json file.  I'd like to be able to use this script with Claude cli, gemini cli, and any other LLMs that have a cli available.  What is the best way to achieve this?

-----------

Mar 24
This is a great question that involves a few moving parts. Let me think through the best approach.

The core challenge is: YouTube videos need their content extracted (transcripts), then passed to an LLM for summarization, and the output saved to a document. You want it LLM-agnostic so it works with Claude CLI, Gemini CLI, etc.

Here's the architecture I'd recommend:

1. Transcript Extraction (the foundation)

Use yt-dlp combined with YouTube's auto-generated or manual subtitles/transcripts. This is the most reliable, free approach. yt-dlp --write-subs --write-auto-subs --sub-lang en --skip-download will grab transcripts without downloading video. Alternatively, the Python library youtube-transcript-api is even simpler for just transcripts.

2. LLM-Agnostic Design

The key insight: don't hardcode any LLM. Instead, build a script that prepares the prompt (transcript + instructions) and pipes it to whatever CLI tool the user specifies. Most LLM CLIs follow a similar pattern where they accept piped input or a prompt argument:

Claude CLI: claude -p "your prompt here"
Gemini CLI: gemini -p "your prompt here"
Ollama: ollama run model "your prompt"
llm (Simon Willison's tool): llm "your prompt"
So your script becomes a wrapper that extracts transcripts, builds the prompt, and shells out to whichever CLI command the user configures.

3. Recommended Script Structure

A Python script that takes a JSON config file like:


``` json
{
  "llm_command": "claude -p",
  "output_format": "markdown",
  "videos": [
    "https://youtube.com/watch?v=abc123",
    "https://youtube.com/watch?v=def456"
  ]
}
```


The script would: read the JSON → extract transcripts for each URL → build a summarization prompt → call the configured LLM CLI → collect output → write to a markdown or docx file.

4. My recommendation for maximum flexibility

Use Python with youtube-transcript-api for extraction and subprocess to call the LLM CLI. This keeps it simple, portable, and truly LLM-agnostic. You could also consider Simon Willison's llm CLI tool as a universal adapter — it supports Claude, Gemini, OpenAI, Ollama, and many others through plugins, giving you one consistent interface.

Want me to build this script for you? If so, a couple of quick clarifications:

Q: What output format do you want for the summaries? (Select all that apply)
A: Markdown (.md)

Q: How should videos be processed?
A: One combined summary of all videos

Q: Which LLM CLIs do you plan to use most? (Select all that apply)
A: Claude CLI (claude), Gemini CLI (gemini), Ollama (local models), perplexity

Mar 24
Great choices. Let me build this out for you. I'll read the relevant skill first, then create a solid Python script.


Viewed 2 files
Viewed 2 files
Now let me build the script. I'll create a well-structured Python tool with a sample JSON input file and a README.


Created 3 files, ran a command, read a file
Created 3 files, ran a command, read a file
Here's your complete tool — three files to download:

To get started:

Install dependencies: pip install yt-dlp youtube-transcript-api
Edit videos.json with your real YouTube URLs
Run: python yt_summarize.py --config videos.json --llm claude
The key design decisions:

Truly LLM-agnostic — built-in presets for Claude, Gemini, Ollama, and Perplexity, but you can pass any shell command via --llm. It supports both file-based input ({prompt_file} placeholder) and stdin piping, so it'll work with virtually any CLI tool.
Dual transcript extraction — tries youtube-transcript-api first (fast, clean), falls back to yt-dlp (broader compatibility). Install both for best results.
Combined summary mode — all transcripts go into one prompt, and the LLM produces a single unified report with per-video sections, cross-video themes, and key takeaways.
--transcript-only flag — lets you extract and save transcripts without calling an LLM, useful for debugging or using the text elsewhere.
One thing to note: for Perplexity, I used pplx as a placeholder command since their CLI tooling is newer — you may need to adjust that preset in the LLM_PRESETS dictionary to match whatever their current CLI command is. The custom command feature (--llm "whatever command") makes this easy to adapt.

-----------

can you modify this script so that it uses the tool 'uv' to manage the script and its dependencies?

-----------

Mar 24
Good call — uv is perfect for this since it can run single-file scripts with inline dependency metadata, no virtualenv setup needed.


Searched the web
Searched the web
Now I have a clear picture. Let me rewrite the script as a single self-contained file with PEP 723 inline metadata so it can be run with just uv run yt_summarize.py.


Created 3 files, ran 2 commands, read a file
Created 3 files, ran 2 commands, read a file
Here's the updated version. The key changes:

The script is now fully self-contained with uv. The PEP 723 inline metadata block at the top declares youtube-transcript-api and yt-dlp as dependencies, so uv handles everything automatically. The workflow is now just:


```bash
uv run yt_summarize.py --config videos.json --llm claude
No pip install, no virtualenv, no setup. First run resolves and caches the dependencies; subsequent runs start near-instantly.
```


The shebang (#!/usr/bin/env -S uv run --script) also means you can chmod +x it and run it directly as ./yt_summarize.py — uv intercepts and manages everything transparently.

One bonus tip: if you want to pin exact dependency versions for reproducibility, you can run uv lock --script yt_summarize.py and it'll create a lockfile alongside the script.

