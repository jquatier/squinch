# The compare page's sources

Everything `/compare/` shows, with the files that drew it. On 2026-12-10 each
tool was driven by a new coding agent that had not seen this system's earlier
drawings or the other tools' work. Every agent got the same plain description
of the shop, the same target arrangement and the same rules, and could use any
layout control its tool offers to match that arrangement. The whole brief is in
[`PROMPT.md`](PROMPT.md).

The pictures in `../img/` are these files' renders. Squinch's are its own SVG
output. The others are the tools' own PNGs, converted to WebP and, where wider
than 1600px, resized to 1600px wide; nothing else is changed. (Archify's agent
had already scaled its viewer's export down to a 3200px long side.)

The sources are the agents' own files, with small changes so they run away
from the machine they were drawn on: `storefront.d2` points at its icons by URL
instead of at downloaded copies, comments give the render commands, and
Structurizr's `render.sh` fetches its theme itself. Each still renders the same
pictures, pixel for pixel.

The site build cannot regenerate them — it would need five toolchains — so
they are committed. To refresh one, re-run its tool and replace the picture.

| Tool | Version | Files | Render |
|---|---|---|---|
| Squinch | 0.26.1 | `storefront.squinch` (views `landscape` and `full`) | `squinch render storefront.squinch --view full --theme dark -o squinch-full.svg`, and the same for `landscape` |
| Archify | 3.3.5 at `9045d28` | `archify-landscape.architecture.json`, `archify-full.architecture.json` | `archify finalize architecture <file>.json <file>.html --quality showcase`, then the viewer's own Export → PNG |
| Mermaid | mermaid 12.4.1, mermaid-cli 12.2 | `landscape.mmd`, `full.mmd` | `mmdc -i full.mmd -o full.png -t dark -b '#1f2020' --iconPacks @iconify-json/logos --size 2400` (`--size 2000` for the landscape) |
| D2 | 0.11.0, ELK | `storefront.d2` (the root board is full detail, the `landscape` scenario the landscape) | the commands in the file's header comment |
| Structurizr | structurizr/structurizr 2026.10.26, PlantUML 1.2026.10, Graphviz 2.43 | `workspace.dsl` | `render.sh` |
| Python diagrams | diagrams 0.25.1, Graphviz 2.43 | `storefront.py` (both pictures) | `python storefront.py` |

Structurizr's AWS icons are its own bundled theme, `amazon-web-services-2023.01`.
The hosted copy was offline, so `render.sh` copies the theme out of the
Structurizr image and serves it locally while it renders.
