# Opération Falafel

A satirical arcade mini-game played in the browser: throw falafels at the caricatured opponents closing in from both sides.

Stack: Rails 8.1, Ruby 3.4, Node 22, PostgreSQL, Hotwire, Tailwind CSS v4, esbuild, Propshaft.

## Getting started

```bash
cp .env.example .env     # database credentials
bin/setup                # install deps, prepare the database, start bin/dev
bin/dev                  # Rails + esbuild watch + Tailwind watch, http://localhost:3000
bundle exec rspec        # specs
bin/ci                   # RuboCop, bundler-audit, Brakeman, RSpec, seeds
```

The game is the home page and runs in the browser. There is no account: a player who types a pseudo under the game gets their best score on the leaderboard.

Moderation: `bin/rails scores:list` and `bin/rails scores:remove PSEUDO=…`.
