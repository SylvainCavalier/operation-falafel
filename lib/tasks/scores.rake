namespace :scores do
  desc "Moderation: remove a pseudo from the leaderboard (PSEUDO=…)"
  task remove: :environment do
    entry = Score.find_by(pseudo_key: Score.key_for(ENV.fetch("PSEUDO")))
    abort "No such pseudo on the leaderboard." unless entry
    entry.destroy!
    puts "Removed #{entry.pseudo} (#{entry.score})."
  end

  desc "Moderation: list the leaderboard (LIMIT=50)"
  task list: :environment do
    Score.ranked.limit(Integer(ENV.fetch("LIMIT", 50))).each { |entry| puts "#{entry.score}\t#{entry.pseudo}" }
  end
end
