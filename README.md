<!-- mcp-name: com.idosgames/platform -->
<!-- mcp-name: com.idosgames/sdk -->

<p align="center">
  <img src="assets/logo-400.png" width="120" alt="iDos Games" />
</p>

# iDos Games MCP

Official [Model Context Protocol](https://modelcontextprotocol.io) servers for
[iDos Games](https://idosgames.com), a backend and publishing platform for cross-platform games (web, Android, iOS, PC) with web3 support. Connect them to Claude,
ChatGPT, Cursor, VS Code, Codex or any other MCP client, and your AI assistant can build, configure and ship
your games.

There are two servers, and they do different jobs:

| | **iDos Games** (`com.idosgames/platform`) | **iDos Games SDK** (`com.idosgames/sdk`) |
|---|---|---|
| What it works on | Your live games: their **data**; plus the game modules and SDK skills | Game **code** in your project: modules and skills, offline |
| Where it runs | Hosted: `https://site.idosgames.com/api/v2/mcp` | Locally: `npx -y @idosgames/mcp` |
| Transport | Streamable HTTP | stdio |
| Sign-in | OAuth 2.1, you pick the games and permissions (modules and skills work without it) | None (public, read-only) |
| Works in browser-only clients (claude.ai, ChatGPT) | Yes | No, it needs a client that can start a local process |

Both serve the same catalog of game modules, the project scaffold and SDK skills, so a browser-only client
(claude.ai, ChatGPT) gets them from the hosted server. A game's live config, generated assets, task board and
builds go only through the **iDos Games** server; the **SDK** server needs no sign-in and works offline.

## iDos Games (hosted)

What your assistant can do with it:

- **Find your games** by name and see what it is allowed to do in each (`list_my_titles`).
- **Create a new game** (`create_title`, its own permission): the same way the dashboard does, it takes a slot of
  your plan and gets the base systems, a game module, a ready starter build and a sandbox (DEV) copy. The new game
  joins the assistant's access at once, so it can configure and ship it next.
- **Read and update game configuration** section by section: virtual currencies, items, store, lootboxes,
  quests, timed and co-op events, seasons, leaderboards, crafting, rewards, premium, tutorials, A/B
  experiments, localization, chat, multiplayer, push, advertising and more (`get_<section>` / `save_<section>`).
  Each section is saved on its own, so the rest of the configuration stays untouched.
- **Web3**: game currencies as on-chain tokens and items as NFTs on EVM networks and Solana, player deposits
  and withdrawals through the reward pool, token-gated play and wallet login, networks, contract addresses and
  gas policy (`get_blockchain` / `save_blockchain`, crypto currencies in `save_currency`, NFT items in
  `save_item`).
- **Launch a game token from any wallet** (`token:launch`, its own permission): `prepare_token_launch` makes the
  game (or adds a token to your game) and reserves the token address; then either give the user the link to sign
  in their own wallet, or let a wallet you control sign it (`build_token_launch_tx`, then `submit_launch_tx`).
  The wallet that signs becomes the token creator. `get_launch_options` and `get_launch_status` read.
- **Token market** (any game with a token, read-only): price or market cap, pool and bonding-curve progress, fees
  (`get_token_market`), and a link where the user buys or sells with their own wallet (`prepare_token_trade`).
- **Title data and localization keys**: the game's shared key-value data and its text keys.
- **Server logic**: publish CloudCode, and list secret names (values are never returned).
- **Generate assets with AI**: images, speech and sound, music, short videos, 3D models and text. Generation
  spends your account's credits, so the assistant can check `list_ai_tiers` and `estimate_media_cost` before
  running it.
- **Task board**: projects, columns, cards, assignees and comments.
- **Video studio projects** (`video:read`, `video:write`): your videos from idosgames.com/ai/video-studio, for your
  own AI on every plan. Save with the version you read: a project changed in the meantime is never overwritten.
- **Ship builds**: upload a ready web build, get a test link, then put it live for players.
- **Game modules and SDK skills** (read-only, no game needed): the project scaffold (`get_host_scaffold`), ready
  games and systems such as store, quests, inventory, leaderboard and multiplayer (`list_modules`,
  `search_modules`, `get_module`), exact SDK package versions (`get_manifest`) and how-to skills for the SDK
  (`list_skills`, `get_skill`).

Every tool has a `title` and `readOnlyHint` / `destructiveHint` / `openWorldHint` annotations; `create_title`
also says `idempotentHint: false` (every successful call is another game).

### How sign-in works

Add the server as a plain HTTP MCP server with **no headers and no API key**. `initialize` and `tools/list`
need no sign-in. The first tool call answers `401`, your client opens the iDos Games sign-in page, and you pick
which games the assistant may use and what it may do in each (read config, write config, generate assets,
upload builds…), and whether it may create new games. The client then repeats the call. You can revoke access at any time in **Connected apps** on
[platform.idosgames.com](https://platform.idosgames.com).

### Connect

**Claude (claude.ai, Desktop, mobile)**: Settings → Connectors → *Add custom connector* →
`https://site.idosgames.com/api/v2/mcp`.

**Claude Code**

```bash
claude mcp add --transport http idosgames https://site.idosgames.com/api/v2/mcp
```

**ChatGPT**: Settings → Apps & Connectors → Advanced → Developer mode → *Create*, URL
`https://site.idosgames.com/api/v2/mcp`, authentication **OAuth**.

**Codex CLI**

```bash
codex mcp add idosgames --url https://site.idosgames.com/api/v2/mcp
```

**Gemini CLI**

```bash
gemini mcp add --transport http idosgames https://site.idosgames.com/api/v2/mcp
```

**Cursor** (`.cursor/mcp.json`), **Windsurf** (`~/.codeium/windsurf/mcp_config.json`, key `serverUrl`),
**VS Code** (`.vscode/mcp.json`): see [Both servers in one config](#both-servers-in-one-config).

## iDos Games SDK (local)

Serves the iDos Games **Module & Skills Registry** to coding agents:

| Tool | Purpose |
|---|---|
| `list_modules` | Catalog of composable game modules (games and systems: store, quests, inventory, leaderboard…) |
| `get_module` | One module's full source and install instructions |
| `get_host_scaffold` | The base every new project starts from (sign-in, lobby, config) |
| `get_manifest` | Runtime `@idosgames/*` packages and their exact versions |
| `list_skills` / `get_skill` | How to code against `@idosgames/core`, the module contract and composition |
| `search` | Find a ready module by the feature you need |
| `get_local_wallet` | Addresses of the wallets this server can sign with (keys stay local, never returned) |
| `build_launch_tx` / `send_launch_tx` | Turn the hosted `build_token_launch_tx` answer into transactions for your wallet, or sign and send them with the local key. Only a launch of the platform is signed: its addresses are checked against the public chain registry |
| `quote_token_trade` / `build_token_trade` / `send_token_trade` | Quote, build (unsigned) or sign and send a buy or sell of a game's token (EVM Uniswap V4, Solana) |
| `describe_video_project` / `validate_video_project` / `check_video_project` / `list_video_library` | Edit your video studio projects with the studio's own code, free and offline: the director's view of a project, edit operations applied like the studio, the studio's checks, and ready characters, skies and music to reference. Read and save the projects with the hosted server (`list_video_projects`, `get_video_project`, `save_video_project`) |

All registry tools are read-only and return content. The agent writes the files into its own project. The registry
is bundled in the package, so it also works offline.

Token tools sign only with a key you give this server in its environment, on your computer:
`IDOSGAMES_EVM_PRIVATE_KEY` (or `IDOSGAMES_EVM_KEY_FILE`) and `IDOSGAMES_SOLANA_KEYPAIR` (path to a solana-keygen
JSON file) or `IDOSGAMES_SOLANA_PRIVATE_KEY`. The key never leaves your computer and is never printed. Without a
key, use the `build_*` tools and sign elsewhere.

```bash
claude mcp add idosgames-sdk -- npx -y @idosgames/mcp
```

npm: [`@idosgames/mcp`](https://www.npmjs.com/package/@idosgames/mcp).

## Both servers in one config

Cursor, `.cursor/mcp.json`:

```json
{
  "mcpServers": {
    "idosgames": { "url": "https://site.idosgames.com/api/v2/mcp" },
    "idosgames-sdk": { "command": "npx", "args": ["-y", "@idosgames/mcp"] }
  }
}
```

VS Code, `.vscode/mcp.json`:

```json
{
  "servers": {
    "idosgames": { "type": "http", "url": "https://site.idosgames.com/api/v2/mcp" },
    "idosgames-sdk": { "type": "stdio", "command": "npx", "args": ["-y", "@idosgames/mcp"] }
  }
}
```

Windsurf, `~/.codeium/windsurf/mcp_config.json`:

```json
{
  "mcpServers": {
    "idosgames": { "serverUrl": "https://site.idosgames.com/api/v2/mcp" },
    "idosgames-sdk": { "command": "npx", "args": ["-y", "@idosgames/mcp"] }
  }
}
```

Claude Code, `.mcp.json`:

```json
{
  "mcpServers": {
    "idosgames": { "type": "http", "url": "https://site.idosgames.com/api/v2/mcp" },
    "idosgames-sdk": { "command": "npx", "args": ["-y", "@idosgames/mcp"] }
  }
}
```

## Example prompts

- "Create a new idle RPG called Moon Farm and give it three currencies."
- "Show the virtual currencies and store items configured for my game."
- "Add a daily quest that rewards 100 gold for winning 3 matches."
- "Generate a 512×512 icon for a fire sword and add it to the item catalog."
- "Start a new idle RPG project with a store and daily quests." (SDK server)
- "Build the game and upload it as a test version." (both servers)
- "What tasks are assigned to me on my board?"

## Links

- Documentation: [idosgames.com/mcp](https://idosgames.com/mcp)
- Support: [idosgames.com/mcp#support](https://idosgames.com/mcp#support), help@idos.games
- Privacy policy: [idosgames.com/privacy](https://idosgames.com/privacy)
- Terms: [idosgames.com/terms](https://idosgames.com/terms)

## License

The SDK server (`@idosgames/mcp`) is MIT-licensed; see [LICENSE](LICENSE). The video studio code bundled into it (`@idosgames/video-studio`) keeps
its own license, BUSL-1.1. The hosted iDos Games server is a
service covered by the iDos Games [terms](https://idosgames.com/terms).
