# Rate limiting (rack-attack). Counters live in Rails.cache (Solid Cache in production).
# Tune the limits per project; these defaults stop credential stuffing and crude floods.
class Rack::Attack
  # Disabled in test unless a spec opts in with Rack::Attack.enabled = true.
  self.enabled = !Rails.env.test?

  # In development Rails.cache is usually a null store; keep counters in memory.
  self.cache.store = ActiveSupport::Cache::MemoryStore.new unless Rails.env.production?

  ASSET_PREFIXES = %w[/assets /up].freeze

  # General flood protection per IP (assets and health check excluded).
  throttle("req/ip", limit: 300, period: 5.minutes) do |req|
    req.ip unless ASSET_PREFIXES.any? { |prefix| req.path.start_with?(prefix) }
  end

  # Sign-in attempts per IP and per targeted email.
  throttle("logins/ip", limit: 10, period: 1.minute) do |req|
    req.ip if req.post? && req.path == "/users/sign_in"
  end

  throttle("logins/email", limit: 8, period: 10.minutes) do |req|
    if req.post? && req.path == "/users/sign_in"
      req.params.dig("user", "email").to_s.downcase.strip.presence
    end
  end

  # Password reset requests per IP (mail bombing).
  throttle("password_resets/ip", limit: 5, period: 10.minutes) do |req|
    req.ip if req.post? && req.path == "/users/password"
  end

  # Leaderboard submissions per IP. Generous: many players may share one address (same Wi-Fi).
  throttle("scores/ip", limit: 120, period: 5.minutes) do |req|
    req.ip if req.post? && req.path == "/scores"
  end

  self.throttled_responder = lambda do |request|
    retry_after = (request.env["rack.attack.match_data"] || {})[:period]
    [ 429, { "Content-Type" => "text/plain", "Retry-After" => retry_after.to_s }, [ "Too many requests. Please retry later.\n" ] ]
  end
end
