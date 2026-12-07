# First line of defence against obviously offensive pseudos on the public leaderboard.
# It only catches the evidence (see spec/models/pseudo_filter_spec.rb): the team still
# moderates by hand (`bin/rails scores:remove PSEUDO=…`).
module PseudoFilter
  # Found anywhere in the pseudo once accents, digits-for-letters, spaces and repeated
  # letters are flattened ("C0nnaaard", "s a l o p e").
  ANYWHERE = %w[
    conar conas salop salaud putain encul enfoir batard suceu pedoph tapet
    fuck shit bitch asshole nigg bougnoul youpin tarlouz gouine tafiol
    hitler branle couile merde pornhub sodomi nique\ ta ntm fdp filsdepute
    whore cunt pussy slut fagot
  ].map { |word| word.delete(" ") }.freeze

  # Short or ambiguous words ("habite", "dispute", "Conrad", "unique", "Nazim", "Monténégro"):
  # only as a whole word.
  WHOLE_WORDS = %w[con cons conne connes pute putes bite bites cul culs pd pds nique niquer chier chiasse viol violeur sexe porn porno cock dick fag ss nazi nazis negro negre negres pedale pedales].freeze

  LOOKALIKES = { "0" => "o", "1" => "i", "3" => "e", "4" => "a", "5" => "s", "7" => "t", "@" => "a", "$" => "s", "!" => "i" }.freeze

  module_function

  def offensive?(pseudo)
    words = flatten(pseudo).split(/[^a-z]+/).reject(&:empty?)
    squashed = words.join.squeeze
    words.any? { |word| WHOLE_WORDS.include?(word) || WHOLE_WORDS.include?(word.squeeze) } ||
      ANYWHERE.any? { |fragment| squashed.include?(fragment.squeeze) }
  end

  # Lower case, no accents, digits and symbols read as the letters they stand for.
  def flatten(pseudo)
    I18n.transliterate(pseudo.to_s.unicode_normalize(:nfkc).downcase, replacement: " ").gsub(/[013457@$!]/, LOOKALIKES)
  end
end
