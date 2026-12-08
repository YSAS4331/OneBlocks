# World template source

Place the repaired source file here as:

`oneblock-amulet-test.mctemplate`

The packaging script extracts the template, adds the generated Behavior Pack, updates
`world_behavior_packs.json`, and creates `dist/packages/OneBlock.mctemplate`.

The original world files and LevelDB entry contents are preserved. The build verifies
the SHA-256 hash of every `db/` entry before writing the final package.
