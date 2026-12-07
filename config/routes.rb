Rails.application.routes.draw do
  # Accounts exist only for the team (jobs dashboard): there is no public sign-up.
  devise_for :users
  # Define your application routes per the DSL in https://guides.rubyonrails.org/routing.html

  # Reveal health status on /up that returns 200 if the app boots with no exceptions, otherwise 500.
  # Can be used by load balancers and uptime monitors to verify that the app is live.
  get "up" => "rails/health#show", as: :rails_health_check

  # Solid Queue dashboard, restricted to signed-in admins.
  authenticate :user, ->(user) { user.admin? } do
    mount MissionControl::Jobs::Engine, at: "/jobs"
  end

  # Defines the root path route ("/")
  root "game#show"
  resources :scores, only: :create
end
