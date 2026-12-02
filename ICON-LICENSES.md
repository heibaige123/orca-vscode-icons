# Icon licences

## Summary

| What | Licence | Where |
| --- | --- | --- |
| Icon artwork (`i/*.svg`) | CC BY-SA 4.0 | this file, [`LICENSES/CC-BY-SA-4.0.txt`](./LICENSES/CC-BY-SA-4.0.txt) |
| Source code, mapping tables, docs | MIT | [`LICENSE`](./LICENSE) |
| Brand marks inside some icons | trademarks of their owners | [`THIRD-PARTY-NOTICES.md`](./THIRD-PARTY-NOTICES.md) |

There are no other asset categories: every SVG in `i/` comes from the pinned vscode-icons
revision, and nothing in this repository is generated artwork.

## CC BY-SA 4.0 obligations, and how this repository meets them

| Obligation | How |
| --- | --- |
| Attribution to the author | `THIRD-PARTY-NOTICES.md` names the project, the revision and the copyright holder; every file is listed in `docs/ASSET-SOURCES.md` |
| A link to the licence | `LICENSES/CC-BY-SA-4.0.txt`, plus the URL in the notices |
| Indicate changes | The notices name both edits (a shorter file name, and `<use>` inlined in five icons); `icons/vendor-sources.json` keeps the upstream hash beside ours |
| ShareAlike | The icons stay under CC BY-SA 4.0 when redistributed; the surrounding MIT code is a collection, not an adaptation, so it keeps its own licence |
| No extra restrictions | Nothing in `LICENSE` restricts what CC BY-SA 4.0 allows for the icons |

## Commercial use

CC BY-SA 4.0 permits commercial use. The trademark question is separate and is described in
`THIRD-PARTY-NOTICES.md`: brand logos identify a file type and are not relicensed by this project.

## Checking the claim

```sh
pnpm check
```

re-hashes every file in `i/` against `icons/vendor-sources.json` and fails if a byte moved. To see
where a given icon came from, look up its row in `docs/ASSET-SOURCES.md`.
