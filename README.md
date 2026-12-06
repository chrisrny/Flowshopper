# Flowshopper

Flowshopper is an online grocery store for the villagers of an island. Prices are in bells and payments run in test mode, so no real money is ever taken.

The store suggests products to each villager, and always says why:

- **Popular on the island**: what most villagers bought recently.
- **Your usual products**: what this villager buys in almost every order.
- **Buy it again**: products the villager is about to run out of.
- **Picked for you**: new products close to what the villager likes.
- **Similar products**: alternatives on each product page.

Suggestions always respect the villager's declared allergies and diets. A villager can turn them off, see the data the store keeps, and erase their account.

## How the project is organised

Two teams share this repository. The **Web team** builds the store, its server and the back-office. The **AI team** builds the recommendation service. They talk to each other only through the interface described in [CONTRACT.md](CONTRACT.md).

| Folder or file | Content | Owner |
|---|---|---|
| [`src-web/`](src-web/) | The store (React) and its server (FastAPI, in `src-web/Backend`) | Web team |
| [`src-ai/`](src-ai/) | The recommendation service and its models | AI team |
| [`test/web/`](test/web/), [`test/ai/`](test/ai/) | Automated tests of each team | Both |
| [`assets/`](assets/) | The shared dataset: catalog, orders and villagers | Both |
| [`docs/`](docs/) | Architecture, accessibility, privacy, instrumentation, testing | Both |
| [`utils/web/`](utils/web/) | Scripts that convert the dataset for the store's server | Web team |
| [`CONTRACT.md`](CONTRACT.md) | The interface between the two teams, with its version and changelog | Both |
| [`DECISIONS.md`](DECISIONS.md) | Why each choice in the contract was made | Both |

## Run everything on your machine

You need **Node.js 20** or newer, **curl**, and **[uv](https://docs.astral.sh/uv/)**, which installs the right Python versions by itself:

```bash
curl -LsSf https://astral.sh/uv/install.sh | sh
```

Then, from the root of the repository:

```bash
./src-web/scripts/run-all.sh
```

This one command prepares the data, installs what is missing, then starts the recommendation service (port 8001), the store's server (port 8000) and the store (port 5173), in this order. Open **http://localhost:5173** once the `[web]` line says ready, and sign in with a villager number from the dataset, such as `V-0042`. **Ctrl+C** stops everything.

The first run takes a few minutes. The next ones start in about 20 seconds, the time the recommendation service needs to load its models.

To work on the store alone, without any server, start it in mock mode:

```bash
cd src-web
npm ci
VITE_API_MODE=mock npm run dev
```

## Run the tests

Store (from `src-web/`):

```bash
npm run typecheck
npm run test:coverage
npm run test:e2e
```

Recommendation service (from the root, after one run of `run-all.sh`, which installs its dependencies and prepares its data):

```bash
src-ai/.venv/bin/python -m pytest test/ai -q
```

## Read more

| Topic | Where |
|---|---|
| The store: install, configuration, accessibility, privacy | [src-web/README.md](src-web/README.md) |
| The recommendation service: features, evaluation, API | [src-ai/README.md](src-ai/README.md) |
| How the pieces fit together | [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) |
| Accessibility checks | [docs/ACCESSIBILITY.md](docs/ACCESSIBILITY.md) |
| What is collected, and how to erase it | [docs/PRIVACY.md](docs/PRIVACY.md) |
| Which events are tracked, and why | [docs/INSTRUMENTATION.md](docs/INSTRUMENTATION.md) |
| What is tested, and how | [docs/TESTING.md](docs/TESTING.md) |

## Contributing

- Code goes through a pull request: first into the team's branch (`main-web` or `main-ai`), then into `main`. Documentation can be pushed to `main` directly.
- Branch names start with the team: `web-…` or `ai-…` (for example `web-feat-connect_ai`).
- Commit messages follow [Git Karma](https://karma-runner.github.io/6.4/dev/git-commit-msg.html): `type(scope): subject`.
- Indentation uses tabs wherever the file type allows it.
- A change to the interface between the teams updates [CONTRACT.md](CONTRACT.md) (new version and changelog line) and adds an entry to [DECISIONS.md](DECISIONS.md).

## Team

| Team | Members |
|---|---|
| Web | Ascellayn (server), André (store) |
| AI | Julia, Christophe |
