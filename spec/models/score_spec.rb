require "rails_helper"

RSpec.describe Score, type: :model do
  it "accepts plain pseudos and tidies the spaces" do
    entry = described_class.create!(pseudo: "  Camille   Du 75 ", score: 50)
    expect(entry.pseudo).to eq("Camille Du 75")
    expect(entry.pseudo_key).to eq("camille du 75")
  end

  it "refuses pseudos that are too short, too long, offensive or made of markup" do
    [ "", "a", "x" * 21, "connard", "<script>", "http://spam.example", "-tiret", "a@b.fr" ].each do |pseudo|
      expect(described_class.new(pseudo: pseudo, score: 50)).not_to be_valid, "#{pseudo.inspect} was accepted"
    end
  end

  describe ".submit" do
    it "keeps one line per pseudo, whatever the capitals, with its best score" do
      described_class.submit(pseudo: "Camille", score: 100)
      described_class.submit(pseudo: "camille", score: 300)
      described_class.submit(pseudo: "CAMILLE", score: 150)

      expect(described_class.count).to eq(1)
      expect(described_class.first).to have_attributes(pseudo: "Camille", score: 300)
    end

    it "returns nil and stores nothing for a refused pseudo" do
      expect(described_class.submit(pseudo: "salope", score: 100)).to be_nil
      expect(described_class.count).to eq(0)
    end
  end

  it "ranks the best scores first and leaves out empty ones" do
    described_class.create!(pseudo: "Sasha", score: 120)
    described_class.create!(pseudo: "Alex", score: 300)
    described_class.create!(pseudo: "Idle", score: 0)
    expect(described_class.ranked.map(&:pseudo)).to eq(%w[Alex Sasha])
  end
end
