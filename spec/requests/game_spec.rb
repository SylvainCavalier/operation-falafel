require "rails_helper"

RSpec.describe "Game", type: :request do
  it "is playable without an account" do
    get root_path
    expect(response).to have_http_status(:ok)
    expect(response.body).to include("Opération Falafel", "data-game-canvas", "data-game-assets")
  end

  it "points the game at every sprite and sound" do
    get root_path
    assets = JSON.parse(Nokogiri::HTML(response.body).at_css("[data-game]")["data-game-assets"])
    expect(assets["images"].keys).to include("hero", "falafel", "background")
    expect(assets["sounds"].keys).to include("music", "gameover")
    expect(assets.values.flat_map(&:values)).to all(start_with("/assets/game/"))
  end

  it "has no public sign-up" do
    expect(Rails.application.routes.recognize_path("/users/sign_in")).to include(controller: "devise/sessions")
    expect { Rails.application.routes.recognize_path("/users/sign_up") }.to raise_error(ActionController::RoutingError)
    expect { Rails.application.routes.recognize_path("/users", method: :post) }.to raise_error(ActionController::RoutingError)
  end
end
