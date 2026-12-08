# OneBlocks

Minecraft Bedrock OneBlock world template project.

## Development

- Node.js 22+
- TypeScript
- Minecraft Script API
- esbuild

Install dependencies:

```sh
npm install
```

Place the repaired source world template at
`template/oneblock-amulet-test.mctemplate`, then run:

```sh
npm run typecheck
npm run build
npm run package
```

The packaged world template is written to
`dist/packages/OneBlock.mctemplate`.

## World data safety

The packaging process does not open or modify LevelDB. It preserves each extracted
`db/` file byte-for-byte and verifies its SHA-256 hash after packaging. It only adds
the generated Behavior Pack and updates `world_behavior_packs.json`.

## Gameplay implementation

Gameplay features must use the Minecraft Script API. Do not use commands or command
blocks.
