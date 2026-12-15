# Tamamo developer packages

Source for the packages developers use to take payments in [Tamamo](https://tamamogram.com) games.

| Folder | npm | What it is |
| --- | --- | --- |
| [`packages/tamamo-sdk`](packages/tamamo-sdk) | [`@tamamo/sdk`](https://www.npmjs.com/package/@tamamo/sdk) | Browser, server, React and UI entry points for Tamamo Payments |
| [`packages/tamamo-mcp`](packages/tamamo-mcp) | [`@tamamo/mcp`](https://www.npmjs.com/package/@tamamo/mcp) | A local MCP server for coding agents: docs search and test-mode payments. Refuses live keys |
| [`examples/tamamo-payments-demo`](examples/tamamo-payments-demo) | - | A complete sample game using the SDK |
| [`docs`](docs) | - | The developer docs, as served at https://tamamogram.com/docs |

Start with the [developer docs](https://tamamogram.com/docs). If you are a coding agent, read
https://tamamogram.com/docs/ai-integration.md.

## Building

Node 20 or later.

```bash
bash scripts/check.sh
```

## Contributing

This repository is a read-only mirror: it is published automatically from Tamamo's main
repository, which also holds the API these packages talk to. Issues are welcome here. Pull requests
are welcome too, but they are applied upstream by hand rather than merged, and your change arrives
back here with the next sync.

Found a security problem? Please report it privately, not in an issue: see [SECURITY.md](SECURITY.md).

## License

MIT
