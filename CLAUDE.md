# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

**Opération Falafel**: a satirical arcade mini-game (canvas, French UI) with a public leaderboard. A standalone application: its own code, database and domain, nothing shared with any other app.

Stack: Rails 8.1.4, Ruby 3.4.13, Node 22, PostgreSQL, Hotwire (Turbo + Stimulus), Tailwind CSS v4, esbuild (JS bundling), Propshaft (asset serving), Puma. Built from the `boilerplate-rails` template: Devise, Pundit, Solid Queue/Cache/Cable, Mission Control, RSpec + FactoryBot + Cuprite, RuboCop omakase.

Conventions: code, comments and commits in English; user-facing copy in French.

## The game

- `GameController#show` is the home page (`/`). It only serves the page: the game runs client-side.
- `app/javascript/game.js` is a standalone esbuild entry (plain canvas, no Stimulus), loaded through `content_for :head`. It reads the sprite and sound URLs from `data-game-assets` on the page.
- Sprites are in `app/assets/images/game/`, sounds in `app/assets/sounds/game/` (AI-generated caricatures and sounds, as the footer says).
- **Leaderboard without accounts**: the player types a pseudo under the game (kept in `localStorage` with their best score); at game over `game.js` posts pseudo, score and token to `POST /scores` (`ScoresController`), which answers with a Turbo Stream replacing `#leaderboard`. `Score` holds one line per pseudo (`pseudo_key`, case-insensitive) and only ever raises its score. Nothing else is stored: no email, no IP, no cookie-based identity.
- **Score check** (`GameRun`): the page carries a signed token with its issue time; a score is accepted only if it could have been earned in the time elapsed, and a token is spent by the score it saves (marker in `Rails.cache`, so single use is only enforced with a real cache store, i.e. Solid Cache in production). Client scores are never fully trustworthy: the leaderboard must not award anything.
- **Pseudos** are 2 to 20 letters, digits, spaces, `_` or `-` (`Score::PSEUDO_FORMAT`), always rendered escaped. `PseudoFilter` refuses the obvious insults and slurs (accents, look-alike digits, spacing and repeated letters are flattened first; short ambiguous words only match as whole words). It is a first filter, not moderation: the team removes entries with `bin/rails scores:remove PSEUDO=…` (`scores:list` shows the board). Extend the word lists together with `spec/models/pseudo_filter_spec.rb`.
- Rate limit on `POST /scores` in `config/initializers/rack_attack.rb`, generous on purpose (players on one Wi-Fi share an address).
- Colours and fonts (`INK`, `PINK`, Bebas Neue, Plus Jakarta Sans, self-hosted in `app/assets/fonts/`) are declared both in `application.tailwind.css` and in `game.js`: keep them in step.
- No public sign-up: `User` has no `:registerable`. Accounts are only for the team (admin flag, `/jobs` dashboard) and are created from the console.

## Commands

```bash
bin/setup                # install deps, prepare DB, then start bin/dev (use --skip-server to stop before booting)
bin/dev                  # full dev stack (Rails + esbuild watch + Tailwind watch) via Procfile.dev
bin/rails server         # Rails only

bin/ci                   # run the whole CI pipeline locally (see config/ci.rb)
bin/rubocop              # lint (omakase); add -A to autocorrect
bin/brakeman             # static security scan
bin/bundler-audit        # dependency CVE scan

bin/rails db:prepare     # create + migrate (idempotent); db:seed for the dev admin
bundle exec rspec                          # all specs
bundle exec rspec spec/path/to_spec.rb     # one file
bundle exec rspec spec/path/to_spec.rb:42  # one example by line

npm run build && npm run build:css         # production asset bundles
```

## Architecture notes

**Asset pipeline** — JS/CSS are *bundled* (no importmap), then *served* by Propshaft (no Sprockets):
- `npm run build` → esbuild bundles `app/javascript/*.*` into `app/assets/builds/` (ESM).
- `npm run build:css` → Tailwind v4 CLI compiles `app/assets/stylesheets/application.tailwind.css` → `app/assets/builds/application.css`.
- Propshaft fingerprints and serves everything under `app/assets/`. After editing JS/CSS, the relevant `bin/dev` watcher must be running or the build is stale.
- Stimulus controllers live in `app/javascript/controllers/`. JS deps are managed with **npm** (not yarn).

**Solid stack (single database)** — Solid Queue, Solid Cache and Solid Cable all run on the **primary** Postgres (no separate queue/cache/cable databases), so the app deploys to a single Postgres on Heroku/Scalingo. Their tables are created by regular migrations (`db/migrate/*_create_solid_*`), not separate schema files. Active Job uses `:solid_queue` in production only (development stays on `:async`/memory). Don't reintroduce `connects_to` overrides in `cache.yml`/`cable.yml`/`production.rb`.

**Jobs dashboard** — Mission Control is mounted at `/jobs`, restricted in `config/routes.rb` to signed-in admins via a Devise `authenticate :user, ->(u){ u.admin? }` constraint (non-admins get 404). `db:seed` creates `admin@example.com` / `password12345` in development.

**Auth & authz** — Devise `User` (modules: database_authenticatable, recoverable, rememberable, validatable; no public registration). Styled Devise views live in `app/views/devise/`. `ApplicationController` includes `Pundit::Authorization` and rescues `Pundit::NotAuthorizedError`. Write policies in `app/policies/`.

**Security headers** — CSP is configured natively in `config/initializers/content_security_policy.rb` (nonce-based for inline script/style; the `secure_headers` gem was removed). The policy is strict same-origin (`frame-ancestors 'none'`): whitelist third-party hosts explicitly per project. `rack-attack` is configured in `config/initializers/rack_attack.rb` (per-IP flood limit + throttles on Devise sign-in / password reset). Devise runs in `paranoid` mode (no account enumeration) with a 12-character minimum password.

## CI

`bin/ci` (Rails 8.1 `ActiveSupport::ContinuousIntegration`, defined in `config/ci.rb`) runs RuboCop → bundler-audit → Brakeman → RSpec → seeds. `.github/workflows/ci.yml` just sets up Ruby/Node/Postgres and runs `bin/ci` — keep `config/ci.rb` as the single source of truth.

## Testing convention

Per the user's global workflow: write and run tests **after** finishing a feature (so the UI can be tested manually first). RSpec + FactoryBot + Faker (back), Capybara + Cuprite/headless Chrome for system specs (tag examples `js: true` to drive a real browser; plain system specs use rack_test).

## Deployment

**Switched off since 2026-12-08** to cost nothing while the game is not hosted here: dynos scaled to 0, maintenance mode on, Postgres add-on destroyed (it was empty). The app, its config vars and its domains are kept. To bring it back: `heroku addons:create heroku-postgresql:essential-0`, `heroku ps:scale web=1`, `heroku maintenance:off`, then redeploy or run `bin/rails db:prepare` (all with `-a operation-falafel`). The `DATABASE_URL` config var still holds the address of the destroyed database (the release that removes it failed, since the release command needs a database): if the new add-on is attached under another name, run `heroku pg:promote` on it.

- **Hosting**: Heroku, app `operation-falafel`, region `eu`, Heroku Postgres (`essential-0`). Git remote `heroku` (`git push heroku master` deploys); `origin` is the public GitHub repository, so never commit anything secret. Use the `heroku -a operation-falafel` CLI for logs, config and one-off commands (`heroku run:detached … ` then `heroku logs --dyno run` when the attached console times out).
- **Build**: buildpacks `heroku/nodejs` then `heroku/ruby`; `NPM_CONFIG_PRODUCTION=false` keeps esbuild (a dev dependency) for `assets:precompile`. `Procfile`: `release` runs `db:prepare`, `web` is Puma. The `worker` process (Solid Queue) is declared but not scaled: the game has no background job.
- **Domain**: `operationfalafel.eu` and `www.operationfalafel.eu` (Heroku automated certificates). `APP_HOST` holds the main hostname.
- **Config vars**: `SECRET_KEY_BASE`, `DATABASE_URL` (set by the add-on), `APP_HOST`, `RAILS_ENV`, `NPM_CONFIG_PRODUCTION`. No outgoing email is configured: Devise password-reset emails cannot be sent.
- Commits are authored as Sylvain Cavalier (repo-local `user.name`).
