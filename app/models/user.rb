class User < ApplicationRecord
  # No :registerable: players need no account, and team accounts are created from the console.
  devise :database_authenticatable, :recoverable, :rememberable, :validatable
end
