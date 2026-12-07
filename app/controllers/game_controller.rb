# The game itself runs in the browser (app/javascript/game.js): this serves the page and
# the leaderboard under it.
class GameController < ApplicationController
  def show
    @ranked = Score.ranked.limit(ScoresController::LEADERBOARD_SIZE)
    @run_token = GameRun.token
  end
end
