#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.11"
# dependencies = [
#     "youtube-transcript-api",
#     "yt-dlp",
# ]
# ///
"""
yt_summarize.py — YouTube Video Summarizer (LLM-agnostic)

Extracts transcripts from YouTube videos and summarizes them using any LLM CLI.
Supports Claude CLI, Gemini CLI, Ollama, Perplexity, and any tool that accepts
a prompt via stdin or argument.

Dependencies are managed inline via PEP 723 — just run with uv:

    uv run yt_summarize.py --config videos.json
    uv run yt_summarize.py --config videos.json --llm gemini
    uv run yt_summarize.py --config videos.json --llm "ollama run mistral"

Or make it executable and run directly (uv must be on PATH):

    chmod +x yt_summarize.py
    ./yt_summarize.py --config videos.json
"""

import argparse
import json
import os
import re
import subprocess
import sys
import tempfile
import textwrap
from datetime import datetime
from pathlib import Path

# ---------------------------------------------------------------------------
# Transcript extraction
# ---------------------------------------------------------------------------

def extract_transcript_api(url: str) -> str | None:
    """Extract transcript using youtube-transcript-api (fast, clean)."""
    from youtube_transcript_api import YouTubeTranscriptApi

    video_id = _parse_video_id(url)
    if not video_id:
        return None
    try:
        snippets = YouTubeTranscriptApi.get_transcript(video_id, languages=["en"])
        return " ".join(s["text"] for s in snippets)
    except Exception:
        return None


def extract_transcript_ytdlp(url: str) -> str | None:
    """Extract transcript using yt-dlp subtitle download (broader compat)."""
    with tempfile.TemporaryDirectory() as tmpdir:
        base = os.path.join(tmpdir, "subs")
        cmd = [
            "yt-dlp",
            "--skip-download",
            "--write-subs",
            "--write-auto-subs",
            "--sub-lang", "en",
            "--sub-format", "vtt",
            "--output", base,
            url,
        ]
        try:
            subprocess.run(cmd, capture_output=True, text=True, timeout=60, check=True)
        except (subprocess.CalledProcessError, FileNotFoundError, subprocess.TimeoutExpired):
            return None

        for f in Path(tmpdir).glob("*.vtt"):
            return _parse_vtt(f.read_text(encoding="utf-8", errors="replace"))
    return None


def get_transcript(url: str) -> str:
    """Try multiple methods to get a transcript."""
    transcript = extract_transcript_api(url)
    if transcript:
        return transcript

    transcript = extract_transcript_ytdlp(url)
    if transcript:
        return transcript

    return f"[ERROR: Could not extract transcript for {url}]"


def get_video_title(url: str) -> str:
    """Get video title via yt-dlp."""
    try:
        result = subprocess.run(
            ["yt-dlp", "--skip-download", "--print", "title", url],
            capture_output=True, text=True, timeout=30,
        )
        title = result.stdout.strip()
        if title:
            return title
    except Exception:
        pass
    return url


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _parse_video_id(url: str) -> str | None:
    """Extract the video ID from various YouTube URL formats."""
    patterns = [
        r"(?:v=|/v/|youtu\.be/|/embed/)([a-zA-Z0-9_-]{11})",
    ]
    for pat in patterns:
        m = re.search(pat, url)
        if m:
            return m.group(1)
    return None


def _parse_vtt(vtt_text: str) -> str:
    """Strip timestamps and metadata from a VTT subtitle file."""
    lines: list[str] = []
    for line in vtt_text.splitlines():
        line = line.strip()
        if not line or line.startswith("WEBVTT") or line.startswith("Kind:") or line.startswith("Language:"):
            continue
        if re.match(r"^\d{2}:\d{2}", line):
            continue
        clean = re.sub(r"<[^>]+>", "", line)
        if clean and (not lines or clean != lines[-1]):
            lines.append(clean)
    return " ".join(lines)


# ---------------------------------------------------------------------------
# LLM interaction
# ---------------------------------------------------------------------------

# Presets: name -> (command, input_method)
# {prompt_file} is replaced with a temp file path containing the prompt.
# If absent, prompt is piped via stdin.
LLM_PRESETS: dict[str, dict[str, str]] = {
    "claude":      {"cmd": "claude -p {prompt_file} --output-format text", "input": "file"},
    "gemini":      {"cmd": "gemini -p {prompt_file}",                      "input": "file"},
    "ollama":      {"cmd": "ollama run llama3.1",                          "input": "stdin"},
    "perplexity":  {"cmd": "pplx -p {prompt_file}",                        "input": "file"},
    "llm":         {"cmd": "llm",                                          "input": "stdin"},
}


def call_llm(command: str, prompt: str, input_method: str = "auto") -> str:
    """Send a prompt to an LLM CLI and return its response."""
    if input_method == "auto":
        input_method = "file" if "{prompt_file}" in command else "stdin"

    if input_method == "file":
        with tempfile.NamedTemporaryFile("w", suffix=".txt", delete=False, encoding="utf-8") as f:
            f.write(prompt)
            prompt_path = f.name
        try:
            resolved_cmd = command.replace("{prompt_file}", prompt_path)
            result = subprocess.run(
                resolved_cmd, shell=True,
                capture_output=True, text=True, timeout=300,
            )
            return result.stdout.strip() or result.stderr.strip()
        finally:
            os.unlink(prompt_path)
    else:
        result = subprocess.run(
            command, shell=True, input=prompt,
            capture_output=True, text=True, timeout=300,
        )
        return result.stdout.strip() or result.stderr.strip()


def resolve_llm_command(llm_arg: str) -> tuple[str, str]:
    """Resolve an LLM argument to (command, input_method)."""
    key = llm_arg.strip().lower()
    if key in LLM_PRESETS:
        preset = LLM_PRESETS[key]
        return preset["cmd"], preset["input"]
    return llm_arg, "auto"


# ---------------------------------------------------------------------------
# Prompt building
# ---------------------------------------------------------------------------

def build_prompt(videos: list[dict]) -> str:
    """Build the combined summarization prompt."""
    header = textwrap.dedent("""\
        You are an expert content analyst. I'm providing transcripts from multiple
        YouTube videos. Please produce a single combined summary document in Markdown
        format with the following structure:

        # Video Summary Report

        ## Overview
        A 2-3 paragraph executive summary covering the main themes across all videos.

        ## Video Summaries
        For each video, provide:
        ### [Video Title]
        - **Key Points:** The 3-5 most important takeaways
        - **Highlights:** Notable quotes, moments, or insights worth remembering
        - **Summary:** A concise paragraph summarizing the video's content

        ## Common Themes
        Identify patterns or recurring topics across the videos.

        ## Key Takeaways
        A final bullet-point list of the most actionable or memorable insights.

        ---
        Here are the transcripts:
    """)

    sections = []
    for v in videos:
        title = v.get("title", v["url"])
        transcript = v.get("transcript", "")
        sections.append(f"\n--- VIDEO: {title} ---\nURL: {v['url']}\n\nTRANSCRIPT:\n{transcript}\n")

    return header + "\n".join(sections)


# ---------------------------------------------------------------------------
# Config
# ---------------------------------------------------------------------------

def load_config(config_path: str) -> dict:
    """Load the JSON config file."""
    with open(config_path, "r", encoding="utf-8") as f:
        return json.load(f)


# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------

def main() -> None:
    parser = argparse.ArgumentParser(
        description="Summarize YouTube videos using any LLM CLI.",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog=textwrap.dedent("""\
            Examples:
              uv run %(prog)s --config videos.json
              uv run %(prog)s --config videos.json --llm claude
              uv run %(prog)s --config videos.json --llm gemini --output report.md
              uv run %(prog)s --config videos.json --llm "ollama run mistral"
              uv run %(prog)s --config videos.json --transcript-only

            LLM Presets: claude, gemini, ollama, perplexity, llm
            Or pass any shell command. Use {prompt_file} for file-based input.
        """),
    )
    parser.add_argument("--config", "-c", required=True, help="Path to JSON config file with video URLs")
    parser.add_argument("--llm", "-l", help="LLM preset name or command (overrides config)")
    parser.add_argument("--output", "-o", help="Output markdown file path (overrides config)")
    parser.add_argument("--transcript-only", action="store_true", help="Only extract transcripts, skip LLM")
    parser.add_argument("--verbose", "-v", action="store_true", help="Show progress details")

    args = parser.parse_args()

    # Load config
    config = load_config(args.config)
    urls = config.get("videos", config.get("urls", []))
    llm_arg = args.llm or config.get("llm", "claude")
    output_path = args.output or config.get("output", f"summary_{datetime.now():%Y%m%d_%H%M%S}.md")

    if not urls:
        print("Error: No video URLs found in config.", file=sys.stderr)
        sys.exit(1)

    # Step 1: Extract transcripts
    videos = []
    for i, url in enumerate(urls, 1):
        print(f"[{i}/{len(urls)}] Fetching transcript: {url}")
        title = get_video_title(url)
        if args.verbose:
            print(f"         Title: {title}")
        transcript = get_transcript(url)
        word_count = len(transcript.split())
        print(f"         → {word_count} words extracted")
        videos.append({"url": url, "title": title, "transcript": transcript})

    # Step 2: Build prompt
    prompt = build_prompt(videos)

    if args.transcript_only:
        Path(output_path).write_text(prompt, encoding="utf-8")
        print(f"\nTranscripts saved to {output_path}")
        return

    # Step 3: Call LLM
    command, input_method = resolve_llm_command(llm_arg)
    print(f"\nSending to LLM: {command}")
    print("Waiting for response (this may take a minute)...")

    response = call_llm(command, prompt, input_method)

    if not response:
        print("Error: No response from LLM.", file=sys.stderr)
        sys.exit(1)

    # Step 4: Write output
    Path(output_path).write_text(response, encoding="utf-8")
    print(f"\n✓ Summary written to: {output_path}")
    print(f"  ({len(response.split())} words)")


if __name__ == "__main__":
    main()
