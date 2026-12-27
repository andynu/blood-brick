/** What the levels in game/levels.blood are called, in order. After the last they start over, faster. */
export const LEVEL_NAMES = [
  "first cut", "ribs", "heart", "veins", "skull", "lump", "boils", "sutures", "intestines",
  "marrow", "valves", "eye", "plaque", "metastasis", "brain", "hand", "untitled",
]

export const levelName = (level: number) => LEVEL_NAMES[(level - 1) % LEVEL_NAMES.length]
