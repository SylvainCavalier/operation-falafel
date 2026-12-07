require "rails_helper"

RSpec.describe "Leaderboard", type: :request do
  before { allow(Rails).to receive(:cache).and_return(ActiveSupport::Cache::MemoryStore.new) }

  def submit(score, pseudo: "Camille", token: GameRun.token, wait: 2.minutes)
    travel(wait) { post scores_path, params: { pseudo: pseudo, score: score, token: token } }
  end

  it "is shown on the game page with a token for the next run" do
    Score.create!(pseudo: "Sasha", score: 120)
    Score.create!(pseudo: "Alex", score: 300)

    get root_path
    expect(response.body).to include("data-token", "data-game-pseudo")
    expect(response.body.index("Alex")).to be < response.body.index("Sasha")
  end

  it "keeps a plausible score and returns the refreshed leaderboard" do
    submit(150)
    expect(response).to have_http_status(:ok)
    expect(response.media_type).to eq("text/vnd.turbo-stream.html")
    expect(response.body).to include("leaderboard", "Camille", "150", "data-token")
    expect(Score.find_by(pseudo_key: "camille").score).to eq(150)
  end

  it "never lowers the best score of a pseudo" do
    Score.create!(pseudo: "Camille", score: 400)
    submit(150)
    expect(response).to have_http_status(:ok)
    expect(Score.find_by(pseudo_key: "camille").score).to eq(400)
  end

  it "refuses offensive or malformed pseudos, and says so" do
    [ "connard", "sale pute", "a", "<b>bold</b>", "" ].each do |pseudo|
      submit(150, pseudo: pseudo)
      expect(response).to have_http_status(:unprocessable_content), "#{pseudo.inspect} was accepted"
      expect(response.body).to include("pseudo n&#39;est pas accepté")
    end
    expect(Score.count).to eq(0)
  end

  it "does not spend the token on a refused pseudo" do
    token = GameRun.token
    submit(150, pseudo: "connard", token: token)
    submit(150, pseudo: "Camille", token: token)
    expect(response).to have_http_status(:ok)
  end

  it "rejects a score that could not be earned in the elapsed time" do
    submit(5_000, wait: 10.seconds)
    expect(response).to have_http_status(:unprocessable_content)
    expect(Score.count).to eq(0)
  end

  it "rejects malformed scores" do
    [ "abc", "-10", "0", "12", "" ].each do |score|
      submit(score)
      expect(response).to have_http_status(:unprocessable_content), "#{score.inspect} was accepted"
    end
    expect(Score.count).to eq(0)
  end

  it "rejects a forged, expired or already used token" do
    submit(50, token: "forged")
    expect(response).to have_http_status(:unprocessable_content)

    submit(50, wait: GameRun::VALIDITY + 1.minute)
    expect(response).to have_http_status(:unprocessable_content)

    token = GameRun.token
    submit(50, token: token)
    expect(response).to have_http_status(:ok)
    submit(100, pseudo: "Sasha", token: token)
    expect(response).to have_http_status(:unprocessable_content)

    expect(Score.pluck(:pseudo)).to eq(%w[Camille])
  end

  it "escapes pseudos on the page" do
    Score.insert_all([ { pseudo: "<i>x</i>", pseudo_key: "<i>x</i>", score: 10 } ])
    get root_path
    expect(response.body).not_to include("<i>x</i>")
  end
end
