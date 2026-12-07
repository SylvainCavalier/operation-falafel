# Saves a run on the leaderboard: a pseudo and a score, no account.
class ScoresController < ApplicationController
  LEADERBOARD_SIZE = 10

  def create
    score = Integer(params[:score].to_s, exception: false)
    pseudo = params[:pseudo].to_s

    if !GameRun.plausible?(token: params[:token], score: score)
      respond(:unprocessable_content, "Ce score n'a pas pu être enregistré.")
    elsif !Score.new(pseudo: pseudo, score: score).tap(&:validate).errors[:pseudo].empty?
      respond(:unprocessable_content, "Ce pseudo n'est pas accepté. Choisissez-en un autre : 2 à 20 caractères, lettres, chiffres, espaces ou tirets.")
    elsif !GameRun.spend(params[:token])
      respond(:unprocessable_content, "Ce score n'a pas pu être enregistré.")
    else
      @entry = Score.submit(pseudo: pseudo, score: score)
      respond(:ok, "Score enregistré. Record de #{@entry.pseudo} : #{@entry.score}.")
    end
  end

  private

  # Always re-renders the block: it carries the fresh token for the next run.
  def respond(status, message)
    @message = message
    @ranked = Score.ranked.limit(LEADERBOARD_SIZE)
    @run_token = GameRun.token
    render turbo_stream: turbo_stream.replace("leaderboard", partial: "game/leaderboard"), status: status
  end
end
