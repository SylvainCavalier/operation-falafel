require "rails_helper"

RSpec.describe PseudoFilter do
  it "refuses the obvious insults, however they are dressed up" do
    [ "connard", "Connasse", "pute", "la pute", "bite", "Grosse_bite", "salope", "suceuse", "fuck", "shit", "FUCK YOU",
      "C0nnard", "connaaaard", "s a l o p e", "sal0pe", "enculé", "Ptite-Salope42", "fils de pute", "sh1t", "$hit",
      "nique ta mère", "Hitler", "nazi2027", "PD", "gros con", "ｆｕｃｋ" ].each do |pseudo|
      expect(described_class.offensive?(pseudo)).to be(true), "#{pseudo.inspect} was accepted"
    end
  end

  it "lets ordinary pseudos through, including those that merely contain a short word" do
    [ "Camille", "Sasha_75", "Conrad", "Constance", "Députée", "habite ici", "Dispute", "Unique", "Falafel King", "Le Judoka",
      "Lucie", "Technique", "Nazim", "Monténégro", "Cassandre", "Raphaël", "Zoé-2027" ].each do |pseudo|
      expect(described_class.offensive?(pseudo)).to be(false), "#{pseudo.inspect} was refused"
    end
  end
end
