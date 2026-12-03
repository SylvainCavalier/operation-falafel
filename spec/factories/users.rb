FactoryBot.define do
  factory :user do
    sequence(:email) { |n| "user#{n}@example.com" }
    password { "password12345" }

    trait :admin do
      admin { true }
    end
  end
end
