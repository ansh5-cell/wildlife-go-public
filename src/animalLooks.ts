// How each animal looks in 3D: which animated model it uses, how big it stands, and its real colors.
// There are 14 free animated models (by Quaternius, CC0); every animal gets the closest one, painted
// with its own body, light (belly, face, or chest), and dark (legs, markings, nose) colors.
// Low animals like lizards are squashed flatter than the model.

export type ModelName =
  | "Fox"
  | "Wolf"
  | "Shiba"
  | "Deer"
  | "Stag"
  | "Alpaca"
  | "Bull"
  | "Donkey"
  | "Cat"
  | "Zebra"
  | "Pig"
  | "Pug"
  | "Eagle"
  | "Piranha";

export interface AnimalLook {
  model: ModelName;
  // How tall the animal stands in real life, in meters.
  heightMeters: number;
  // Body, light, and dark colors.
  colors: [string, string, string];
  // Height as a share of the model's own (1 = as modeled), for animals lower than their model.
  squash: number;
  // Bulls keep their horns; bears and elephants don't.
  hasHorns: boolean;
}

type Row = [name: string, model: ModelName, heightMeters: number, main: string, light: string, dark: string, extra?: { squash?: number; horns?: boolean }];

const LOW = { squash: 0.55 };
const FLAT = { squash: 0.4 };

const ROWS: Row[] = [
  // Around campus.
  ["Red Fox", "Fox", 0.4, "#c8581e", "#f2ece0", "#2a1a12"],
  ["White-tailed Deer", "Deer", 1.0, "#9a6a40", "#f0e8dc", "#3a2a1e"],
  ["Coyote", "Wolf", 0.6, "#9c8468", "#e2d6c2", "#4a3a2c"],
  ["Common Raccoon", "Fox", 0.3, "#8a8680", "#d8d4cc", "#1e1c1a"],
  ["Eastern Gray Squirrel", "Fox", 0.2, "#8e8a86", "#e8e4dc", "#5a5450"],
  ["Eastern Fox Squirrel", "Fox", 0.22, "#b0703e", "#e6a868", "#5a4030"],
  ["Groundhog", "Shiba", 0.3, "#7a5a3a", "#a8865e", "#2e2016"],
  ["Virginia Opossum", "Fox", 0.25, "#b8b4ac", "#f2f0ea", "#2a2826"],
  ["Striped Skunk", "Fox", 0.2, "#1c1a1a", "#f4f4f2", "#0e0e0e"],
  ["Eastern Cottontail", "Fox", 0.2, "#9a8266", "#f2ece4", "#5a4836"],
  ["American Beaver", "Shiba", 0.35, "#6a4428", "#8a5c38", "#2a1a10"],
  ["Eastern Chipmunk", "Fox", 0.12, "#b07a48", "#f0dcc0", "#2a1e16"],
  ["North American River Otter", "Fox", 0.3, "#5a3e28", "#9a7a5a", "#2a1c12", LOW],
  ["Big Brown Bat", "Eagle", 0.15, "#6a4a32", "#8a6a4e", "#2a1e16"],
  ["Northern Cardinal", "Eagle", 0.22, "#d0201e", "#e83a2e", "#1a1210"],
  ["Blue Jay", "Eagle", 0.28, "#3a72c8", "#f2f2f2", "#1a1a22"],
  ["American Robin", "Eagle", 0.25, "#4a4644", "#d06a2e", "#f0c040"],
  ["Canada Goose", "Eagle", 0.8, "#7a6a5a", "#f2ede4", "#141414"],
  ["Mallard", "Eagle", 0.5, "#8a7a6a", "#2e7a3a", "#e8b020"],
  ["Great Horned Owl", "Eagle", 0.55, "#7a5e40", "#c8a87a", "#2a2018"],
  ["Red-tailed Hawk", "Eagle", 0.55, "#6a4a30", "#f0e2cc", "#c8642e"],
  ["Bald Eagle", "Eagle", 0.85, "#3a2618", "#f6f6f2", "#f0b020"],
  ["Great Blue Heron", "Eagle", 1.1, "#7c8ea6", "#e6eaee", "#e0b030"],
  ["Pileated Woodpecker", "Eagle", 0.45, "#1e1c1c", "#f2f0ea", "#d8241e"],
  ["Ruby-throated Hummingbird", "Eagle", 0.1, "#3a8a3a", "#f2f2ee", "#c81830"],
  ["Mourning Dove", "Eagle", 0.3, "#b0a090", "#d8c8b4", "#2a2420"],
  ["Wild Turkey", "Eagle", 1.0, "#4a3626", "#8a6a48", "#c8302a"],
  ["American Goldfinch", "Eagle", 0.13, "#f2d020", "#f6e870", "#1a1a1a"],
  ["Osprey", "Eagle", 0.6, "#4a3628", "#f4f2ee", "#e0c040"],
  ["Red-winged Blackbird", "Eagle", 0.22, "#161616", "#e0301e", "#f2d040"],
  ["Painted Turtle", "Pig", 0.15, "#3a4a2e", "#d8a030", "#c83a20", LOW],
  ["Common Snapping Turtle", "Pig", 0.25, "#4a4434", "#8a7a5a", "#2a261c", LOW],
  ["Common Garter Snake", "Piranha", 0.3, "#3a4a32", "#e6d860", "#1a1e16"],
  ["American Bullfrog", "Pug", 0.15, "#5a7a32", "#e8e4b8", "#2e3e1a"],
  ["Eastern Tiger Salamander", "Fox", 0.12, "#2a2a1e", "#e0c040", "#141410", FLAT],
  ["Largemouth Bass", "Piranha", 0.4, "#6a8a4a", "#f0eadc", "#2e3a22"],
  ["Bluegill", "Piranha", 0.2, "#5a7a8a", "#e8a040", "#2a3a4a"],

  // North America.
  ["Gray Wolf", "Wolf", 0.85, "#8a8278", "#e2dcd0", "#3a3430"],
  ["American Black Bear", "Bull", 1.0, "#1e1a18", "#6a5444", "#0e0c0c", { horns: false }],
  ["Brown Bear", "Bull", 1.3, "#6a4428", "#8a6040", "#2e1e12", { horns: false }],
  ["Polar Bear", "Bull", 1.4, "#f2eedc", "#fbf8ee", "#1a1a1a", { horns: false }],
  ["Moose", "Stag", 1.9, "#4a3222", "#7a5e44", "#1e1410"],
  ["American Bison", "Bull", 1.7, "#5a3a22", "#3a2618", "#1a120c"],
  ["Mountain Lion", "Cat", 0.7, "#c09a6a", "#f0e4d0", "#3a2a1e"],
  ["Canada Lynx", "Cat", 0.55, "#a8a090", "#e6e0d4", "#2a2622"],
  ["Wolverine", "Shiba", 0.4, "#3a2618", "#b08a5a", "#1a120c"],
  ["North American Porcupine", "Shiba", 0.3, "#4a3c30", "#c8bca8", "#1e1814"],
  ["Pronghorn", "Deer", 0.9, "#c88a4a", "#f6f2ea", "#2a1e16"],
  ["Sea Otter", "Fox", 0.3, "#5a3e2a", "#c8b49a", "#2a1c12", LOW],
  ["American Alligator", "Wolf", 0.35, "#3a3e2a", "#c8c09a", "#1a1c12", FLAT],
  ["Gila Monster", "Fox", 0.12, "#e07a5a", "#f0b07a", "#1e1612", FLAT],
  ["Texas Horned Lizard", "Fox", 0.08, "#b8946a", "#e6d4b4", "#5a4028", FLAT],
  ["Western Diamond-backed Rattlesnake", "Piranha", 0.35, "#a8906a", "#e0d0b0", "#4a3a28"],
  ["California Condor", "Eagle", 1.2, "#1a1818", "#f2f2ee", "#e8806a"],
  ["Atlantic Puffin", "Eagle", 0.3, "#161616", "#f6f6f2", "#f07020"],
  ["Axolotl", "Fox", 0.1, "#f2b8c0", "#fad4d8", "#d8607a", FLAT],

  // Central and South America.
  ["Brown-throated Three-toed Sloth", "Shiba", 0.5, "#8a7a62", "#c8b896", "#3a2e22"],
  ["Jaguar", "Cat", 0.75, "#d8a040", "#f2e6cc", "#1e1612"],
  ["Capybara", "Shiba", 0.6, "#8a5e3a", "#a87a52", "#3a2618"],
  ["Scarlet Macaw", "Eagle", 0.8, "#e0201e", "#f2d020", "#2a5ac8"],
  ["Keel-billed Toucan", "Eagle", 0.5, "#161616", "#f2d020", "#f07a20"],
  ["Red-eyed Tree Frog", "Pug", 0.1, "#4ac040", "#f2f0d8", "#e0301e"],
  ["Dyeing Poison Dart Frog", "Pug", 0.08, "#2a6ad8", "#f2d020", "#101418"],
  ["Green Iguana", "Fox", 0.3, "#5aa040", "#a8d070", "#2e5a22", LOW],
  ["Green Anaconda", "Piranha", 0.6, "#5a6a2a", "#c8c06a", "#1a1e10"],
  ["Spectacled Bear", "Bull", 1.0, "#1a1816", "#e8d8b0", "#0e0c0c", { horns: false }],
  ["Guanaco", "Alpaca", 1.2, "#c08a52", "#f2ece2", "#4a4a4a"],
  ["Resplendent Quetzal", "Eagle", 0.4, "#2aa04a", "#d8201e", "#f2d040"],
  ["Central American Spider Monkey", "Shiba", 0.5, "#a0703e", "#d8b088", "#2a1c12"],
  ["Giant Otter", "Fox", 0.4, "#4a3020", "#e8dcc0", "#1e140c", LOW],
  ["Marine Iguana", "Fox", 0.25, "#3a3a36", "#8a5a4a", "#161614", LOW],
  ["Emperor Penguin", "Eagle", 1.1, "#1e2026", "#f6f4ee", "#f0b030"],
  ["Gentoo Penguin", "Eagle", 0.75, "#22242a", "#f6f4ee", "#f05a20"],

  // Africa.
  ["Lion", "Cat", 1.2, "#d0a060", "#f0dcb4", "#6a3e1e"],
  ["Cheetah", "Cat", 0.85, "#e0b060", "#f6ead2", "#1e1612"],
  ["African Savanna Elephant", "Bull", 3.2, "#8a8680", "#a8a49c", "#4a4642", { horns: false }],
  ["Maasai Giraffe", "Alpaca", 4.5, "#d89a50", "#f2e2c4", "#6a3a1e"],
  ["Common Hippopotamus", "Bull", 1.5, "#7a6a72", "#d8a0a0", "#3a3236", { horns: false }],
  ["White Rhinoceros", "Bull", 1.8, "#9a958c", "#b8b2a8", "#4a4640"],
  ["Plains Zebra", "Zebra", 1.4, "#f4f4f2", "#f4f4f2", "#141414"],
  ["Western Gorilla", "Shiba", 1.4, "#2a2826", "#5a5650", "#121110"],
  ["Chimpanzee", "Shiba", 1.0, "#2a221e", "#d8b8a0", "#141010"],
  ["Spotted Hyena", "Wolf", 0.8, "#b8a07a", "#e0d0b0", "#3a2e22"],
  ["African Wild Dog", "Wolf", 0.7, "#a87a3a", "#f2ead8", "#1e1a16"],
  ["Common Ostrich", "Eagle", 2.2, "#1e1c1c", "#f6f4ee", "#e0a8a0"],
  ["Greater Flamingo", "Eagle", 1.3, "#f6a8b4", "#fad4da", "#1e1a1a"],
  ["Shoebill", "Eagle", 1.3, "#8a96a4", "#b8c2cc", "#d8c070"],
  ["Nile Crocodile", "Wolf", 0.4, "#5a5a3a", "#c8c090", "#22241a", FLAT],
  ["Panther Chameleon", "Fox", 0.15, "#3ab070", "#e85a4a", "#2a5ad0", LOW],
  ["Ring-tailed Lemur", "Fox", 0.4, "#a8a4a0", "#f2f0ec", "#1e1c1c"],
  ["Aye-aye", "Fox", 0.35, "#3a3430", "#8a827a", "#141210"],
  ["Fossa", "Fox", 0.4, "#9a6a3e", "#c8a07a", "#3a2618"],
  ["Verreaux's Sifaka", "Fox", 0.45, "#f2f0e8", "#fbf9f2", "#3a2a22"],
  ["Meerkat", "Fox", 0.3, "#c8a878", "#ece0c8", "#2a2018"],
  ["Okapi", "Donkey", 1.6, "#4a2a22", "#f2ece2", "#1a1210"],
  ["Aardvark", "Shiba", 0.6, "#b09a8a", "#d8c8b8", "#5a4a40"],
  ["Temminck's Ground Pangolin", "Shiba", 0.4, "#8a6a48", "#b8966a", "#3a2a1c", LOW],

  // Asia.
  ["Red Panda", "Fox", 0.35, "#c0502a", "#f2ece4", "#2a1612"],
  ["Giant Panda", "Bull", 0.9, "#f4f2ec", "#f8f6f0", "#141414", { horns: false }],
  ["Tiger", "Cat", 1.0, "#e07a2a", "#f6ecdc", "#141010"],
  ["Snow Leopard", "Cat", 0.6, "#d8d2c4", "#f2eee6", "#3a3632"],
  ["Asian Elephant", "Bull", 2.7, "#7a7672", "#9a948c", "#3e3a36", { horns: false }],
  ["Bornean Orangutan", "Shiba", 1.2, "#b05a22", "#d8803e", "#3a1e10"],
  ["Philippine Tarsier", "Fox", 0.12, "#a08a6a", "#d0bc9a", "#3a2e22"],
  ["Komodo Dragon", "Wolf", 0.45, "#6a5e48", "#9a8a6a", "#2e2a20", FLAT],
  ["Northern King Cobra", "Piranha", 0.6, "#5a5236", "#e0d8a0", "#1e1c12"],
  ["Indian Peafowl", "Eagle", 1.0, "#1e5ab8", "#2aa070", "#c8a040"],
  ["Golden Snub-nosed Monkey", "Shiba", 0.6, "#e0902a", "#f2c870", "#4a8ac8"],
  ["Japanese Macaque", "Shiba", 0.55, "#9a8a7a", "#e0a0a0", "#4a3e34"],
  ["Red-crowned Crane", "Eagle", 1.5, "#f6f6f2", "#fbfbf8", "#161616"],
  ["Snowy Owl", "Eagle", 0.6, "#f6f6f2", "#fbfbf8", "#2a2a2a"],
  ["Indian Rhinoceros", "Bull", 1.8, "#7a746c", "#a09888", "#3a3632"],
  ["Sun Bear", "Bull", 0.7, "#1a1816", "#e8b84a", "#0e0c0c", { horns: false }],

  // Australia and New Zealand.
  ["Koala", "Shiba", 0.7, "#9a9894", "#ece8e2", "#2a2826"],
  ["Red Kangaroo", "Deer", 1.5, "#c0663a", "#f0dccc", "#3a2216"],
  ["Platypus", "Fox", 0.15, "#5a3e2a", "#a07a58", "#1a1612", FLAT],
  ["Short-beaked Echidna", "Shiba", 0.2, "#4a3a2a", "#e0d0a8", "#1a1612", LOW],
  ["Bare-nosed Wombat", "Shiba", 0.4, "#6a5a4a", "#8a7a6a", "#2a2420"],
  ["Tasmanian Devil", "Fox", 0.3, "#1a1818", "#f2f0ea", "#0e0e0e"],
  ["Emu", "Eagle", 1.8, "#6a5a4a", "#3a6a8a", "#2a2420"],
  ["Southern Cassowary", "Eagle", 1.7, "#141414", "#2a6ad8", "#d8201e"],
  ["Laughing Kookaburra", "Eagle", 0.42, "#6a5040", "#f2ece2", "#3a6aa8"],
  ["Sulphur-crested Cockatoo", "Eagle", 0.5, "#f8f8f4", "#fbfbf8", "#f2d020"],
  ["Frilled Dragon", "Fox", 0.25, "#9a7a52", "#e8902a", "#3a2e20", LOW],
  ["Thorny Devil", "Fox", 0.08, "#c88a40", "#e8c07a", "#6a3e1e", FLAT],
  ["North Island Brown Kiwi", "Eagle", 0.4, "#6a5236", "#9a7e5a", "#d8c8a0"],
  ["Kākāpō", "Eagle", 0.6, "#6aa03a", "#d8c84a", "#3a4a22"],

  // Oceans.
  ["Common Octopus", "Piranha", 0.5, "#c86a4a", "#e8a08a", "#6a2a1e"],
  ["Humpback Whale", "Piranha", 3.0, "#2a2e36", "#e8eaee", "#141820"],
  ["Orca", "Piranha", 2.2, "#141414", "#f6f6f2", "#0a0a0a"],
  ["Common Bottlenose Dolphin", "Piranha", 1.2, "#7a8a9a", "#dfe4ea", "#3a4450"],
  ["Green Sea Turtle", "Pig", 0.5, "#5a6a3a", "#c8b47a", "#2e3a1e", LOW],
  ["Whale Shark", "Piranha", 2.8, "#3a4a5a", "#f2f2ee", "#1e2832"],
  ["Great White Shark", "Piranha", 2.0, "#6a7480", "#f4f4f0", "#2a3038"],
  ["Oceanic Manta Ray", "Piranha", 1.6, "#1e2228", "#f2f2ee", "#0e1014"],
  ["Ocellaris Anemonefish", "Piranha", 0.15, "#f07a1e", "#fbfbf8", "#141414"],
  ["Common Seahorse", "Piranha", 0.2, "#d8a040", "#f0d080", "#6a4a20"],
  ["Walrus", "Bull", 1.2, "#a0705a", "#c8988a", "#f2ecd8", { horns: false }],
  ["West Indian Manatee", "Piranha", 1.2, "#7a7a76", "#9a9a94", "#3a3a38"],
  ["Common Mola", "Piranha", 1.5, "#a8acb0", "#d8dce0", "#5a5e62"],
  ["Snowy Albatross", "Eagle", 1.0, "#f6f6f2", "#fbfbf8", "#e0b8a0"],

  // Europe and the Arctic.
  ["Common Hedgehog", "Shiba", 0.15, "#6a5a48", "#d8c8b0", "#1e1814", LOW],
  ["European Badger", "Shiba", 0.3, "#9a9894", "#f2f2ee", "#141414", LOW],
  ["Red Deer", "Stag", 1.3, "#8a4e2a", "#c89a6a", "#3a2216"],
  ["Caribou", "Stag", 1.2, "#7a6650", "#ece6da", "#3a2e24"],
  ["Arctic Fox", "Fox", 0.3, "#f6f4ee", "#fbfaf6", "#2a2a2a"],
  ["Common Kingfisher", "Eagle", 0.16, "#1e8ac8", "#f07a2a", "#141414"],

  // Indoors.
  ["Little Brown Bat", "Eagle", 0.1, "#6a4e36", "#8a6e54", "#2a1e16"],
  ["Rock Pigeon", "Eagle", 0.32, "#7a828e", "#a8b0ba", "#3a7a6a"],
  ["House Mouse", "Fox", 0.08, "#8a7a6a", "#c8bcae", "#e0a0a0"],
  ["Mediterranean House Gecko", "Fox", 0.06, "#d8c8a8", "#efe4cc", "#8a7a5a", FLAT],
  ["Veiled Chameleon", "Fox", 0.15, "#4ab05a", "#e0d04a", "#2a6a3a", LOW],
  ["Common Leopard Gecko", "Fox", 0.08, "#f0c84a", "#f6eed4", "#3a2e1e", FLAT],
  ["Central Bearded Dragon", "Fox", 0.12, "#c8a070", "#e6cca0", "#6a4a2a", FLAT],
  ["Ball Python", "Piranha", 0.3, "#5a3e22", "#c8a060", "#1e1610"],
  ["Neon Tetra", "Piranha", 0.04, "#2ab0e0", "#e02a2a", "#1e2a3a"],
  ["Siamese Fighting Fish", "Piranha", 0.07, "#c81e3a", "#3a5ad8", "#4a0a14"],
  ["Goldfish", "Piranha", 0.1, "#f08a1e", "#f6c060", "#c84a10"],
  ["Budgerigar", "Eagle", 0.18, "#6ac03a", "#f2e04a", "#1e1e1e"],
  ["Cockatiel", "Eagle", 0.3, "#9a9894", "#f2d84a", "#f08a4a"],
  ["Long-tailed Chinchilla", "Fox", 0.15, "#a8a8a6", "#e8e8e4", "#4a4a48"],
  ["Four-toed Hedgehog", "Shiba", 0.12, "#e8e0d0", "#f6f2ea", "#3a2e24", LOW],
  ["Lesser Asian Yellow Bat", "Eagle", 0.1, "#a88a4a", "#d8c08a", "#4a3a20"],
];

const LOOKS = new Map<string, AnimalLook>(
  ROWS.map(([name, model, heightMeters, main, light, dark, extra]) => [
    name,
    { model, heightMeters, colors: [main, light, dark], squash: extra?.squash ?? 1, hasHorns: extra?.horns ?? true },
  ]),
);

// Animals without their own row (if new ones are added) go by their group.
const BY_GROUP: Record<string, AnimalLook> = {
  Mammal: { model: "Shiba", heightMeters: 0.5, colors: ["#8a6a4a", "#d8c8b0", "#2a2018"], squash: 1, hasHorns: false },
  Bird: { model: "Eagle", heightMeters: 0.4, colors: ["#6a5a4a", "#e8e0d4", "#e0b030"], squash: 1, hasHorns: false },
  Fish: { model: "Piranha", heightMeters: 0.3, colors: ["#6a8aa0", "#e8eef2", "#2a3a4a"], squash: 1, hasHorns: false },
  Reptile: { model: "Fox", heightMeters: 0.2, colors: ["#5a7a3a", "#c8c08a", "#2a3a1a"], squash: 0.55, hasHorns: false },
  Amphibian: { model: "Pug", heightMeters: 0.1, colors: ["#5a8a3a", "#e0dcb0", "#2a3e1a"], squash: 1, hasHorns: false },
  Mollusk: { model: "Piranha", heightMeters: 0.4, colors: ["#c86a4a", "#e8a08a", "#6a2a1e"], squash: 1, hasHorns: false },
};

export function lookFor(animal: { name: string; animalGroup: string }): AnimalLook {
  return LOOKS.get(animal.name) ?? BY_GROUP[animal.animalGroup] ?? BY_GROUP.Mammal;
}

// The names with their own look, for tests.
export function namesWithLooks(): string[] {
  return [...LOOKS.keys()];
}
