# Server-side guard for leaderboard scores (see ScoresController and app/javascript/game.js).
#
# The game runs entirely in the browser, so a submitted score can never be fully trusted.
# The page carries a signed token with its issue time; a score is accepted only if it could
# have been earned in the time elapsed since then, and a token is spent by the score it
# saves. That makes a fake score cost real waiting time, which is enough for a just-for-fun
# leaderboard that awards nothing.
module GameRun
  VALIDITY = 6.hours
  # Upper bound of what the spawn rate allows at full difficulty, with some headroom.
  MAX_POINTS_PER_SECOND = 70
  HEADROOM = 60
  # Every enemy is worth a multiple of this.
  SCORE_STEP = 5

  module_function

  def token
    verifier.generate({ "id" => SecureRandom.hex(8), "issued_at" => Time.current.to_f }, expires_in: VALIDITY)
  end

  # Whether the score could have been earned since the token was issued.
  def plausible?(token:, score:)
    return false unless score.is_a?(Integer) && score.positive? && (score % SCORE_STEP).zero?

    payload = payload_of(token)
    return false unless payload

    elapsed = Time.current.to_f - payload["issued_at"].to_f
    elapsed.positive? && score <= (elapsed * MAX_POINTS_PER_SECOND) + HEADROOM
  end

  # Marks the token as used. False when it already was (needs a real cache store, as in production).
  def spend(token)
    payload = payload_of(token)
    return false unless payload

    Rails.cache.write("game_run/#{payload["id"]}", true, unless_exist: true, expires_in: VALIDITY) != false
  end

  def payload_of(token)
    payload = verifier.verified(token.to_s)
    payload if payload.is_a?(Hash) && payload["id"].present?
  end

  def verifier
    Rails.application.message_verifier(:game_run)
  end
end
