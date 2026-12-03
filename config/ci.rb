# Run using bin/ci (locally and in CI - see .github/workflows/ci.yml).
# Adapted to this boilerplate's stack: esbuild (no importmap) + RSpec.

CI.run do
  step "Setup", "bin/setup --skip-server"
  # Built assets are gitignored: request specs need them to render layouts.
  step "Assets: build", "npm run build && npm run build:css"

  step "Style: RuboCop", "bin/rubocop --no-server"

  step "Security: Gem audit", "bin/bundler-audit"
  step "Security: Brakeman code analysis", "bin/brakeman --quiet --no-pager --exit-on-warn --exit-on-error"

  step "Tests: RSpec", "bundle exec rspec"
  step "Tests: Seeds", "env RAILS_ENV=test bin/rails db:seed:replant"

  # Optional: set a green GitHub commit status to unblock PR merge.
  # Requires the `gh` CLI and `gh extension install basecamp/gh-signoff`.
  # if success?
  #   step "Signoff: All systems go. Ready for merge and deploy.", "gh signoff"
  # else
  #   failure "Signoff: CI failed. Do not merge or deploy.", "Fix the issues and try again."
  # end
end
