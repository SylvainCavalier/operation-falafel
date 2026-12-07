class CreateScores < ActiveRecord::Migration[8.1]
  def change
    create_table :scores do |t|
      t.string :pseudo, null: false
      # Lower-cased pseudo: one leaderboard line per pseudo, whatever the capitals.
      t.string :pseudo_key, null: false
      t.integer :score, null: false, default: 0
      t.timestamps
    end
    add_index :scores, :pseudo_key, unique: true
    add_index :scores, :score
  end
end
