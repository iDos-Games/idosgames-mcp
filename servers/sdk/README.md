# @idosgames/mcp

An MCP server that serves the **iDosGames Module & Skills Registry** to AI coding agents
(Claude Code, Codex, Cursor, …). It lets an agent discover and pull composable game **modules** and
the **host scaffold**, and load **skills** for `@idosgames/core`, the module contract, and
composition.

## Add it to your agent

Runs over stdio via `npx` — no install needed:

```jsonc
{
  "mcpServers": {
    "idosgames": {
      "command": "npx",
      "args": ["-y", "@idosgames/mcp"],
    },
  },
}
```

- **Claude Code**: `claude mcp add idosgames -- npx -y @idosgames/mcp`
- **Cursor / Codex / others**: add the JSON above to the client's MCP config.

The registry is bundled in the package, so it works offline. To point at the hosted registry instead
(always the newest, published to the CDN by `npm run push:registry`), set:

```
IDOSGAMES_REGISTRY_URL=https://cloud.idosgames.com/drive/registry/latest
```

## Tools

| Tool                | Purpose                                                       |
| ------------------- | ------------------------------------------------------------- |
| `list_modules`      | Catalog of modules (id, name, type, engine, genre, deps)      |
| `get_module {id}`   | One module's full source + install/registration instructions  |
| `list_skills`       | Available skills (name + description)                         |
| `get_skill {name}`  | A skill's full `SKILL.md` + reference files                   |
| `get_host_scaffold` | The host-shell files for a new project                        |
| `get_manifest`      | `@idosgames` runtime packages + exact versions                |
| `search {query}`    | Keyword search over modules and skills                        |
| `get_local_wallet`  | Addresses of the wallets this server can sign with            |
| `build_launch_tx`   | Hosted `build_token_launch_tx` answer → unsigned transactions |
| `send_launch_tx`    | Sign and send that launch with the local key (platform only)  |
| `quote_token_trade` | Live quote for buying or selling a game's token               |
| `build_token_trade` | Unsigned buy or sell for a wallet you control                 |
| `send_token_trade`  | Buy or sell with the local key                                |
| `describe_video_project` | A video studio project as compact text, the director's view |
| `validate_video_project` | Open a project like the studio and apply edit operations |
| `check_video_project` | The studio's free checks (overlapping lines, speaker off shot…) |
| `list_video_library` | Ready characters, skies, music and sounds to reference by `lib:` ref |

Tools **return** content; the agent writes files into its own project (standard MCP pattern). A
typical flow: `get_host_scaffold` → write to root → `get_module {id}` for each chosen module → write
to `src/modules/{id}/` and register in `src/modules.ts` → install `get_manifest` versions.

## Game tokens from your own wallet

The token tools use [`@idosgames/token`](https://www.npmjs.com/package/@idosgames/token) (EVM Uniswap V4 and
Solana). The hosted server checks and reserves a launch (`prepare_token_launch`, `build_token_launch_tx`) and
finishes it (`submit_launch_tx`); this server builds the transactions on your computer and, if you give it a key,
signs them. Keys come only from this server's environment and never leave your computer:

| Variable                                                    | Value                                                 |
| ----------------------------------------------------------- | ----------------------------------------------------- |
| `IDOSGAMES_EVM_PRIVATE_KEY` / `IDOSGAMES_EVM_KEY_FILE`      | `0x…` key, or a path to a file with it                |
| `IDOSGAMES_SOLANA_KEYPAIR` / `IDOSGAMES_SOLANA_PRIVATE_KEY` | path to a solana-keygen JSON file, or that JSON array |

No spending caps: every `send_*` call spends from that wallet exactly what it asks for.

## Video studio projects with your own AI

Your own agent (Claude Code, Codex, Cursor…) can edit your videos from idosgames.com/ai/video-studio at its own cost,
on every plan: read and save them with the hosted server (`list_video_projects`, `get_video_project`,
`save_video_project` with the version you read; a newer version is a conflict, never an overwrite), and edit them here
with the studio's own code, free and offline (`describe_video_project` → edit operations → `validate_video_project` →
`check_video_project` → save). The studio open in a browser picks up the new version.

## The second iDos Games server

This server serves game **code**. A Title's live **data** — its configuration, AI-generated assets, the
publisher's task board and build uploads — is a separate hosted server:
`https://site.idosgames.com/api/v2/mcp` (Streamable HTTP, OAuth 2.1; connect it with no headers — the
first tool call starts the sign-in). Both are listed at
[github.com/iDos-Games/idosgames-mcp](https://github.com/iDos-Games/idosgames-mcp) and documented at
[idosgames.com/mcp](https://idosgames.com/mcp).

## License

MIT. The bundled video studio code (`@idosgames/video-studio`) keeps its own license, BUSL-1.1.
