# Lineup

Lineup is a task-centered development editor that runs several LLM coding agents in parallel, each in its own git worktree, and tracks their progress, cost and quality in one place.

English | [Japanese (README.ja.md)](README.ja.md)

![Home: tasks grouped by state](docs/screenshots/home.png)
![Task view: Diff, Terminal and Merge](docs/screenshots/task.png)

## Why

Running several coding agents on one repository quickly turns into a pile of terminals. Lineup gives each task its own branch and Workspace, shows which task needs you right now, records how long it took, what it cost and whether verification passed, and uses that history to suggest which agent and model fits which kind of work. It does not run the same prompt on several agents to compare them.

## Quick start

Requirements: Node.js, macOS (for the desktop app), and at least one agent CLI such as Claude Code.

```sh
git clone <this repository>
cd lineup
npm ci
npm run app      # desktop app (Electron)
```

For development, run `npm run dev` and open http://127.0.0.1:4330/. For the browser build, run `npm run build` and then `npm start`; it prints a URL that includes the access token. Use `--repo <path>` to choose the target repository.

Basic flow:

1. **Create**: on Home, choose New task, set title, prompt, kind, Agent and model, and the base branch. A Workspace with a dedicated branch is created and the agent starts.
2. **Watch**: Home groups tasks by state (needs attention, waiting for input, working, stopped, done). Keys: J/K to move, Enter to open, C to create, Cmd+K for the command palette.
3. **Respond**: open the task, answer the agent's prompts in the Terminal yourself (Lineup never sends an automatic Yes), review the Diff, send extra instructions.
4. **Verify**: run the approved `verifyCommands` in the Workspace.
5. **Merge or Discard**: Merge commits and merges into the base branch. If verification failed or was not run, a dialog asks for explicit acknowledgement. Discard stops the agent and removes the worktree and branch; uncommitted changes need explicit confirmation.

## Agents and models

Built-in agents include Claude Code, Gemini CLI, Aider and Ollama (Ollama requires a model). Leaving the model empty uses the CLI default. Custom agents and task settings go in `workbench.config.json` in the repository; they take effect only after you approve them in the settings dialog, which shows `verifyCommands`, `models` and `price`.

```json
{
  "agents": [{ "id": "my-agent", "label": "My Agent", "command": "my-agent", "args": [] }],
  "models": [
    { "agentKind": "claude", "model": "sonnet", "price": { "input": 3, "output": 15, "cacheRead": 0.3, "cacheWrite": 3.75, "currency": "USD" } }
  ],
  "taskKinds": ["bugfix", "feature"],
  "maxConcurrentTasks": 4,
  "verifyCommands": ["npm run typecheck", "npm test"],
  "allowCustomModel": true,
  "stats": { "minCount": 3, "minCompletionRate": 0.8, "minPassRate": 0.8 }
}
```

`price` is USD per million tokens. `cacheRead` and `cacheWrite` are optional; without them 0.1x and 1.25x of the input price are used. The Stats screen shows completion rate, verification pass rate, work time, tokens (input, output, cache read, cache write) and cost per kind and agent/model, and recommends a combination. Candidates are compared by cost if any has a known cost, otherwise by tokens, otherwise by work time; candidates with unknown cost are excluded with a reason.

## Safety

- The server listens on 127.0.0.1 only, including `--dev`, and checks the Host, Origin and `X-Workbench` headers plus an access token.
- Paths outside the repository and anything under `.git` are rejected.
- Configuration files must be approved before their commands run.
- Lineup never answers an agent's confirmation prompt for you.
- The token is stored with mode 600 under `~/.config/ai-workbench/token`. The storage location, `workbench.config.json`, the `X-Workbench` header and the `WORKBENCH_*` environment variables are leftovers from the product's former name and are kept for compatibility.

## API and MCP

`GET /api` lists every route. Task routes: `POST /api/tasks`, `GET /api/tasks`, `GET /api/tasks/:id`, and `POST /api/tasks/:id/message|verify|complete|abort`. `complete` accepts `acknowledgeUnverified`; `abort` accepts `confirmDiscardDirty`. Stats routes: `GET /api/stats/models?kind=` and `GET /api/stats/recommend?kind=`.

MCP tools: `list_workspaces` `create_workspace` `start_agent` `wait_agent` `get_agent_output` `get_diff` `send_input` `stop_agent` `read_file` `write_file` `stage_commit` `merge` `wait` `search` `replace_preview` `replace_apply` `create_file` `delete_file` `rename_file` `folder_info` `delete_folder` `get_config_trust` `task_create` `task_list` `task_get` `task_send` `task_verify` `task_complete` `task_abort` `stats_models` `stats_recommend`. Arguments are validated the same way as the HTTP API.

## Development

- `npm run typecheck`
- `npm test` (the e2e tests need Chrome and are skipped without it)
- `npm run dist:mac` builds `release/Lineup.app` (unsigned)
- `npm run icon` regenerates the icon files from `assets/icon.svg`

## License

MIT. See [LICENSE](LICENSE).
