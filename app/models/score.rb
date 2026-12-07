# One leaderboard line per pseudo: no account, no email, no IP, just a pseudo and its best score.
class Score < ApplicationRecord
  PSEUDO_FORMAT = /\A[\p{L}\p{N}](?:[\p{L}\p{N} _-]*[\p{L}\p{N}])?\z/
  PSEUDO_LENGTH = 2..20

  before_validation :normalize_pseudo

  validates :pseudo, presence: true, length: { in: PSEUDO_LENGTH }, format: { with: PSEUDO_FORMAT }
  validates :pseudo_key, presence: true, uniqueness: true
  validates :score, numericality: { only_integer: true, greater_than_or_equal_to: 0 }
  validate :pseudo_is_decent

  scope :ranked, -> { where(score: 1..).order(score: :desc, updated_at: :asc) }

  def self.key_for(pseudo)
    pseudo.to_s.unicode_normalize(:nfkc).squish.downcase
  end

  # Keeps the best score of a pseudo. Returns the record, or nil when the pseudo is refused.
  def self.submit(pseudo:, score:)
    record = find_or_initialize_by(pseudo_key: key_for(pseudo))
    record.pseudo = pseudo if record.new_record?
    return nil unless record.save

    where(id: record.id, score: ...score).update_all(score: score, updated_at: Time.current)
    record.reload
  rescue ActiveRecord::RecordNotUnique
    retry
  end

  private

  def normalize_pseudo
    self.pseudo = pseudo.to_s.unicode_normalize(:nfkc).squish
    self.pseudo_key = self.class.key_for(pseudo)
  end

  def pseudo_is_decent
    errors.add(:pseudo, :invalid) if PseudoFilter.offensive?(pseudo)
  end
end
