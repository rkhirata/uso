# uso

A Claude Code mod that shows how much of your session you have used:

- **Context**: how full the context window is, colored like a forecast, with how much the last turn added.
- **5-hour and weekly limits**: percent used and time until each resets.
- **Prompt cache**: time left before this session's cache expires, as Claude Code reports it.
- **Cost**: what the session has cost so far.

It shows them as one line of text under the prompt (`below`, the default), as pills above the prompt in the desktop app (`above`), as both, or not at all:

```
/weather below
/weather above
/weather both
/weather off
```

The text line looks like this:

```
🧠 25% 246k  ⏳ 32% 1h12  📅 28% 2d13h  ⚡47 min  🪙 $2.99
```

## Install

This repository is private, so the computer needs access to it on GitHub first: an SSH key added to your GitHub account, or the GitHub CLI signed in (`gh auth login`, then `gh auth setup-git`). The install never asks for a password.

**In the Claude desktop app:** click **+** next to the prompt box, then **Plugins**, **Add marketplace**, enter `rkhirata/uso`, then add the **uso** plugin.

**From a terminal**, where the `claude` command is available:

```powershell
claude plugin install uso --marketplace rkhirata/uso
```

Answer `y` to add the marketplace and pick the **user** scope. The mod is active in new sessions.

## Update

A new version reaches a computer once its marketplace copy is refreshed and the plugin is updated. In a terminal:

```powershell
claude plugin marketplace update rkhirata-mods
```

```powershell
claude plugin update uso@rkhirata-mods
```

Then restart Claude, or run `/reload-plugins` in a terminal session.

The Claude desktop app keeps its own `claude.exe` and does not put it on the PATH. Where `claude` is not found, this finds it and runs both steps:

```powershell
$claude = (Get-Command claude -ErrorAction SilentlyContinue).Source; if (-not $claude) { $claude = (Get-ChildItem "$env:LOCALAPPDATA\Claude-Data" -Recurse -Filter claude.exe -ErrorAction SilentlyContinue | Sort-Object LastWriteTime -Descending | Select-Object -First 1).FullName }; & $claude plugin marketplace update rkhirata-mods; & $claude plugin update uso@rkhirata-mods
```

## Develop

On the computer where you edit the mod, load it straight from this folder instead of installing it, so each save reloads it and Claude Code writes the API types the editor needs into `.claude-plugin/types/` (ignored by git).

1. Clone the repository: `git clone git@github.com:rkhirata/uso.git`
2. If `uso` is installed from the marketplace on that computer, uninstall it, so it does not load twice.
3. In `~/.claude/settings.json`, add to the `env` block, with your own path:

   ```json
   "env": {
     "CLAUDE_CODE_PLUGIN_DIRS": "C:\\Projetos\\Uso",
     "CLAUDE_CODE_PLUGIN_DIR_WATCH": "1"
   }
   ```

4. Restart Claude.

To publish a change:

1. Raise `version` in `.claude-plugin/plugin.json` (for example `0.6.0` to `0.6.1`). Claude Code keeps each installed version in a cache by its number: without a new number, other computers may keep running the old code.
2. Commit and push.
3. On the other computers, run the update steps above.

## Files

| File | What it is |
| --- | --- |
| `.claude-plugin/plugin.json` | The mod's name, version and description |
| `.claude-plugin/marketplace.json` | Makes this repository a marketplace that lists the mod |
| `hooks/hooks.json` | Names the hooks module |
| `hooks/register.tsx` | The mod itself |
| `tsconfig.json` | Type-checking in the editor, once Claude Code has written `.claude-plugin/types/` |
