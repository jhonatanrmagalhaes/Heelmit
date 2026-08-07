# Heelmit

Convert a `docker-compose.yml` and/or one or more `Dockerfile`s into a real, installable Helm chart — parameterized templates, a generated `values.yaml`, validated with the actual `helm lint` / `helm template` CLI, no accounts and nothing stored server-side.

Paste or drop in your project, get a chart back.

![Heelmit landing page](img/hero.png)

![Pasting a docker-compose.yml and setting chart options](img/input-step.png)

## Features

- **Real Helm charts, not static YAML** — `Chart.yaml`, `templates/*.yaml` with `{{ .Values }}` placeholders, `_helpers.tpl`, and a generated `values.yaml`. Multi-service projects use a single range-based template set (`{{- range .Values.services }}`) instead of one bespoke file per service.
- **Actually validated** — every conversion runs through the real `helm lint` and `helm template` binaries server-side, not a reimplementation.
- **Works with just a Dockerfile** — no `docker-compose.yml`? Drop in one or more Dockerfiles and each becomes its own service. Pasting raw Dockerfile content into the compose box is auto-detected too.
- **Sensible, honest conversion** — bind mounts become `emptyDir` with a warning (they don't survive pod restarts), named volumes become `PersistentVolumeClaim`s, sensitive-looking env vars (`*_PASSWORD`, `*_SECRET`, `*_TOKEN`, `*_KEY`) are routed into a generated `Secret` instead of plaintext env, `depends_on` is flagged as unenforceable in Kubernetes rather than silently dropped. Every judgment call is surfaced as a warning, not hidden.
- **Inspect before you trust it** — toggle between the authored chart source and the actual rendered manifests (`helm template` output, split per object) before downloading.
- **Download as `.tgz` (via `helm package`) or as an editable source `.zip`.**
- **Stateless** — no database, no accounts. A request converts, returns a result, and nothing about your compose file or Dockerfiles persists on the server afterward.

## How it works

```
docker-compose.yml ─┐
                     ├─► parse ─► intermediate model ─► generate chart ─► helm lint / template ─► result
Dockerfile(s) ───────┘
```

The conversion engine (`lib/engine/`) is pure TypeScript with no framework dependency — it's unit-tested in isolation. The `helm` shell-out layer (`lib/helm/`) is the only part that touches the filesystem or spawns processes, and only from within a per-request temp directory that's always cleaned up.

## Getting started

### Prerequisites

- **Node.js 20+**
- **[Helm](https://helm.sh/docs/intro/install/) installed and on `PATH`** — the app shells out to the real `helm` CLI (`lint`, `template`, `package`) both for conversion and for the test suite. This also means it can't run on serverless platforms that don't allow custom binaries or long-lived processes (e.g. Vercel's default functions) — deploy it to any host that runs a persistent Node process (Railway, Render, Fly.io, a plain VM/container, etc.).

### Install & run

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

### Run with Docker

No local Node or Helm install needed — the image includes both.

```bash
docker compose up --build
```

Open [http://localhost:3000](http://localhost:3000). `/api/health` reports whether Helm was installed correctly inside the container.

### Scripts

| Command | Description |
|---|---|
| `npm run dev` | Start the dev server |
| `npm run build` | Production build |
| `npm run start` | Run the production build |
| `npm run lint` | ESLint |
| `npm test` | Run the engine's unit tests (Vitest) — includes a real `helm lint`/`template` smoke test |
| `npm run test:watch` | Unit tests in watch mode |
| `npm run e2e` | Playwright end-to-end test (spins up the dev server) |

## Using the API directly

The frontend is just a client of two stateless JSON endpoints — script against them directly if you want to convert as part of a pipeline:

- `POST /api/convert` — `{ composeYaml, dockerfiles, options, valuesYamlOverride }` → chart source, rendered manifests, lint results, and conversion warnings.
- `POST /api/download` — same body plus `{ format: "tgz" | "zip" }` → the packaged chart as a binary response.

See [lib/api-types.ts](lib/api-types.ts) for the exact request/response shapes.

## Project structure

```
app/            Next.js App Router pages + API routes
components/     UI, organized by feature (hero, input, result)
lib/engine/     Pure conversion engine — compose/Dockerfile parsing, chart generation
lib/helm/       helm CLI shell-out layer (temp dirs, lint/template/package, output parsing)
lib/pipeline.ts Wires engine + helm layer together for the API routes
e2e/            Playwright end-to-end tests
```

## Contributing

Issues and PRs are welcome. If you're changing conversion behavior, add a test in `lib/engine/__tests__/` — the engine is pure and fast to test in isolation, no server or `helm` binary required except for the smoke test.

## License

[MIT](LICENSE)
