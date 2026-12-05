# uso

A Claude Code mod that shows how much of your session you have used:

- **Context**: how full the context window is, colored like a forecast, with how much the last turn added.
- **5-hour and weekly limits**: percent used and time until each resets (on a Claude subscription).
- **Prompt cache**: time left before this session's prompt cache expires, as Claude Code reports it.
- **Cost**: what the session has cost so far, as `/cost` estimates it.

It shows them as one line of text under the prompt (`below`, the default), as pills above the prompt (`above`, Claude desktop app only), as both, or not at all:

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

The choice is kept across sessions.

## Requirements

A recent Claude Code with mods (function hooks) support: the Claude desktop app's Code tab, or the `claude` CLI. Tested with Claude Code 2.1.335.

## Install

**In the Claude desktop app:** click **+** next to the prompt box, then **Plugins**, **Add marketplace**, enter `rkhirata/uso`, then add the **uso** plugin.

**From a terminal:**

```powershell
claude plugin install uso --marketplace rkhirata/uso
```

Answer `y` to add the marketplace and pick the **user** scope. The mod is active in new sessions.

## Update

New versions reach your computer once the marketplace is refreshed and the plugin updated:

```powershell
claude plugin marketplace update rkhirata-mods
```

```powershell
claude plugin update uso@rkhirata-mods
```

Then restart Claude.

On Windows, the Claude desktop app keeps its own `claude.exe` and does not put it on the PATH. Where `claude` is not found, this PowerShell line finds it and runs both steps:

```powershell
$claude = (Get-Command claude -ErrorAction SilentlyContinue).Source; if (-not $claude) { $claude = (Get-ChildItem "$env:LOCALAPPDATA\Claude-Data" -Recurse -Filter claude.exe -ErrorAction SilentlyContinue | Sort-Object LastWriteTime -Descending | Select-Object -First 1).FullName }; & $claude plugin marketplace update rkhirata-mods; & $claude plugin update uso@rkhirata-mods
```

## Uninstall

```powershell
claude plugin uninstall uso@rkhirata-mods
```

## Develop

To change the mod, load it straight from a clone instead of installing it: each save reloads it, and Claude Code writes the API types the editor needs into `.claude-plugin/types/` (ignored by git).

1. Clone the repository: `git clone https://github.com/rkhirata/uso.git`
2. If `uso` is installed from the marketplace on that computer, uninstall it, so it does not load twice.
3. In `~/.claude/settings.json`, add to the `env` block, with your own path:

   ```json
   "env": {
     "CLAUDE_CODE_PLUGIN_DIRS": "C:\\path\\to\\uso",
     "CLAUDE_CODE_PLUGIN_DIR_WATCH": "1"
   }
   ```

4. Restart Claude.

Check a change with `claude plugin validate <folder>`.

To publish a change (maintainer):

1. Raise `version` in `.claude-plugin/plugin.json` (for example `0.6.1` to `0.6.2`). Claude Code keeps each installed version in a cache by its number: without a new number, installed copies may keep running the old code.
2. Commit and push.

## Files

| File | What it is |
| --- | --- |
| `.claude-plugin/plugin.json` | The mod's name, version and description |
| `.claude-plugin/marketplace.json` | Makes this repository a marketplace that lists the mod |
| `hooks/hooks.json` | Names the hooks module |
| `hooks/register.tsx` | The mod itself |
| `tsconfig.json` | Type-checking in the editor, once Claude Code has written `.claude-plugin/types/` |
| `LICENSE` | MIT license |

## License

[MIT](LICENSE)
