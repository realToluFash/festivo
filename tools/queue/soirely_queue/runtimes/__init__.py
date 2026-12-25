"""What a worker's model runs in. `claude` is the runner's own two paths, `claude -p` and
`claude --bg`; `codex` is `codex exec`. A role's `runtime` in agents.json chooses."""

CLAUDE, CODEX = "claude", "codex"
NAMES = (CLAUDE, CODEX)
