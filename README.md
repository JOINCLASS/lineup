# Lineup

Lineup is a task-centered development editor that runs several LLM coding agents in parallel, each in its own git worktree, and tracks their progress, cost and quality in one place.

English | [Japanese (README.ja.md)](README.ja.md)

![Home: one prompt box and tasks grouped by state](docs/screenshots/home.png)
![Task view: Diff, Terminal and Merge](docs/screenshots/task.png)

## Why

Running several coding agents on one repository quickly turns into a pile of terminals. Lineup gives each task its own branch and Workspace, shows which task needs you right now, records how long it took, what it cost and whether verification passed, and uses that history to suggest which agent and model fits which kind of work. When you need to, you can read the source and make small edits in the same app. It does not run the same prompt on several agents to compare them.

## Quick start

Requirements: Node.js, macOS (for the desktop app), and at least one agent CLI such as Claude Code.

```sh
git clone <this repository>
cd lineup
npm ci
npm run app      # desktop app (Electron)
```

For development, run `npm run dev` and open http://127.0.0.1:4330/ (set `PORT` to change it). For the browser build, run `npm run build` and then `npm start`; it prints a URL that includes the access token. Use `--repo <path>` to choose the target repository. In the desktop app, click the repository name at the top left to switch to a recent repository or open another one.

To try the UI without touching real data, start the dev server with `LINEUP_DEMO=1 npm run dev`. It opens a sample repository with sample tasks in a temporary folder.

Basic flow:

1. **Create**: type the instruction into the single prompt box on Home (or press C anywhere) and start with Cmd+Enter. The title is taken from the first sentence and the kind is guessed from the text; the chips under the box let you change the kind, the Agent and model (the recommended one is marked) and the base branch. A Workspace with a dedicated branch is created and the agent starts.
2. **Watch**: Home groups tasks by state (needs attention, conflict, waiting for input, working, stopped, done, discarded) and shows Diff size, verification result, elapsed time and cost per task. The sidebar shows the running count against the concurrency limit and today's cost.
3. **Respond**: open the task, answer the agent's prompts in the Terminal yourself (Lineup never sends an automatic Yes), review the Diff. To give the agent more instructions, type them into the same Terminal; there is no separate input box. The task view is for reading and deciding; anything you need to fix goes through "Fix in Workspace". A stopped agent can be restarted as a new session with the task's model.
4. **Verify**: run the approved `verifyCommands` in the Workspace. A result becomes stale when the code changes after the run.
5. **Merge or Discard**: Merge commits and merges into the base branch. If verification failed, was not run or is stale, a dialog asks for explicit acknowledgement. Discard stops the agent and removes the worktree and branch; uncommitted changes need explicit confirmation.

If the base branch has moved and Merge conflicts, the task shows the conflicting files. You can ask the agent to fix it, or open the Workspace, bring the base in and resolve the blocks in the editor yourself, then commit the merge and Merge again.

## Workspace

The task view only reads (state, Terminal, read-only Diff, verification, Merge, Discard). The Workspace is where you fix things. It is a small editor for touching up the agent's work: a file tree, editor tabs with split view (Cmd+\\), open by file name (Cmd+P), search and replace across files with a preview (Cmd+Shift+F), Markdown preview (Cmd+Shift+V), image preview, and several Terminals (Cmd+J). The right panel lists staged, unstaged and base-branch changes, and supports per-file and per-hunk staging, a multi-line commit message (Cmd+Enter), Merge, and Push / pull request (via `gh`, each needs a confirmation). Saving refuses to overwrite a file that changed on disk after you opened it.

Keys: J/K to move, Enter to open, C to write an instruction, / to filter, Cmd+K for the command palette, G then T / S / W for Tasks, Stats and Workspaces, Cmd+, for Settings, ? for the full list.

## Agents and models

Built-in agents: Claude Code, Codex CLI, Gemini CLI, Aider and Ollama (Ollama requires a model). Settings › Agents shows which CLIs are installed, can re-detect them from your login shell, and lets you add a model; leaving the model empty uses the CLI default. Custom agents and task settings go in `workbench.config.json` in the repository; they take effect only after you approve them in the settings dialog, which shows `verifyCommands`, `models` and `price`.

```json
{
  "agents": [{ "id": "my-agent", "label": "My Agent", "command": "my-agent", "args": [] }],
  "models": [
    { "agentKind": "claude", "model": "sonnet", "billing": "subscription", "plan": "Max" },
    { "agentKind": "codex", "model": "gpt-5", "price": { "input": 1.25, "output": 10, "cacheRead": 0.125, "currency": "USD" } }
  ],
  "taskKinds": ["bugfix", "feature"],
  "maxConcurrentTasks": 4,
  "verifyCommands": ["npm run typecheck", "npm test"],
  "allowCustomModel": true,
  "stats": { "minCount": 3, "minCompletionRate": 0.8, "minPassRate": 0.8 }
}
```

`price` is USD per million tokens. `cacheRead` and `cacheWrite` are optional; without them 0.1x and 1.25x of the input price are used. `billing` is `api` (pay per token) or `subscription` (a flat-rate plan), with an optional `plan` name; a model with a `price` and no `billing` is treated as `api`. The concurrency limit can also be changed in Settings › General.

Without any configuration, cost is still shown as a number: Lineup keeps default prices published for Claude (opus, sonnet, haiku), Codex (gpt-5) and Gemini (2.5-pro, 2.5-flash), marked "default price" (changeable in Settings). A price in the configuration always wins. A model with no known price shows a dash and a small note instead of a number.

## Stats

![Stats: pass rate against cost per agent and model](docs/screenshots/stats.png)

The Stats screen shows, per kind and agent/model, the completion rate, verification pass rate, work time, tokens (input, output, cache read, cache write) and cost, with a chart of pass rate against cost or tokens, and recommends a combination for each kind. The same recommendation is the default in the prompt box. Candidates are compared by cost if any has a known cost, otherwise by tokens, otherwise by work time; candidates with unknown cost are excluded with a reason.

For `subscription` models the cost stays empty and the main measures are weighted tokens per passed task, work time per passed task and how often the agent stopped at its usage limit. If a price is set, an API-equivalent cost is shown for reference and is not added to the cost total. When a subscription agent hit its limit in the last five hours, the prompt box says so (it does not block the task).

`GET /api/stats/export?from=&to=` returns finished tasks as NDJSON without any prompt, title, code, path, branch name or output. Each record carries the author (git `user.name` and a hash of `user.email`), an install ID and a repository ID, so records from several people can be combined later. The fields are listed in [docs/data/stats-export.md](docs/data/stats-export.md). Lineup itself never sends this data anywhere.

## Safety

- The server listens on 127.0.0.1 only, including `--dev`, and checks the Host, Origin and `X-Workbench` headers plus an access token.
- Paths outside the repository and anything under `.git` are rejected.
- Configuration files must be approved before their commands run.
- Lineup never answers an agent's confirmation prompt for you.
- The token is stored with mode 600 under `~/.config/ai-workbench/token`; you can turn off saving it in Settings. The storage location, `workbench.config.json`, the `X-Workbench` header and the `WORKBENCH_*` environment variables are leftovers from the product's former name and are kept for compatibility.

## API and MCP

`GET /api` lists every route. Task routes: `POST /api/tasks`, `GET /api/tasks`, `GET /api/tasks/:id`, `PATCH /api/tasks/:id` (title), and `POST /api/tasks/:id/message|verify|restart|complete|abort|conflict/prepare|conflict/fix`. `complete` accepts `acknowledgeUnverified` and `mode` (`ff` or `merge`); `abort` accepts `confirmDiscardDirty`. Stats routes: `GET /api/stats/models?kind=`, `GET /api/stats/recommend?kind=` and `GET /api/stats/export`. Agent detection: `GET /api/agents/status` and `POST /api/agents/rescan`.

MCP (`npm run mcp`) tools: `list_workspaces` `create_workspace` `start_agent` `wait_agent` `get_agent_output` `get_diff` `send_input` `stop_agent` `read_file` `write_file` `stage_commit` `merge` `wait` `search` `replace_preview` `replace_apply` `create_file` `delete_file` `rename_file` `folder_info` `delete_folder` `get_config_trust` `agents_status` `agents_rescan` `task_create` `task_list` `task_get` `task_send` `task_verify` `task_complete` `task_abort` `stats_models` `stats_recommend`. Arguments are validated the same way as the HTTP API.

## Development

- `npm run typecheck`
- `npm test` (the e2e tests need Chrome and are skipped without it)
- `npm run screenshots` retakes the screenshots in `docs/screenshots` with the sample data (needs Chrome)
- `npm run dist:mac` builds `release/Lineup.app` (unsigned)
- `npm run icon` regenerates the icon files from `assets/icon.svg`

The UI follows the system light or dark appearance by default; Settings › General can fix it to Light or Dark.

## License

MIT. See [LICENSE](LICENSE).
