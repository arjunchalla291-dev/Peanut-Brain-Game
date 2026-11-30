// Death commentary: savage on the first death, a best-friend roast when you keep
// dying to the same thing, and an intervention if it becomes a habit.

const SAVAGE: Record<string, string[]> = {
  spike: [
    "Did you forget spikes are... spiky?",
    "The floor said 'don't'. You said 'watch this'.",
    "Spikes: 1. You: 0. Expected, honestly.",
    "Wow, a human pincushion. Very avant-garde.",
    "Gravity works. Spikes work. You? Still loading.",
  ],
  hidden: [
    "Hidden spikes. The clue was literally called 'hidden'.",
    "You met the floor's secret. The floor is not your friend.",
    "Sneaky? Yes. Sneakier than your jump timing? Also yes.",
    "Ever heard of 'wait a second before walking'? Neither has your character.",
  ],
  saw: [
    "The saw does not care about your feelings.",
    "Shredded like yesterday's homework.",
    "Those saws don't do hugs. Or mercy. Or anything nice.",
    "You got sliced. Chef's kiss, honestly.",
  ],
  cannon: [
    "Cannonball: 1. Your face: also 1.",
    "Did you think the cannon was decorative?",
    "Boom. Physics respects you less than we do.",
    "Knocked out by a rock. A whole peanut brain, defeated by a rock.",
  ],
  laser: [
    "Limbo is a dance. You just failed the audition.",
    "Zapped. Crispy. Delicious, probably.",
    "Lasers don't negotiate. Neither do I.",
    "Wait for the beam to leave. It's not a hard concept.",
  ],
  pit: [
    "The lava is hot and you are, currently, cooked.",
    "Splashed into lava like a sad peanut.",
    "Gravity has never been this consistent.",
    "Jumping is a suggestion. Lava is a rule.",
  ],
  fake: [
    "That door was FAKE. Peanut brain saw a door and trusted it.",
    "You knocked on the wrong door. Literally.",
    "Fake door, real explosion. Shocking. Not really.",
  ],
  bomb: [
    "That star was TOTALLY a bomb. Greedy little goblin.",
    "Greed: 1. You: boom.",
    "You couldn't resist the shiny. The shiny was dynamite.",
  ],
  default: [
    "Ouch. Very cinematic. Very dead.",
    "So close! Close doesn't count, sweetie.",
    "Skill issue, or just vibes? Either way, you died.",
    "Classic peanut brain move. Truly inspired.",
    "Trap? What trap? Exactly the problem.",
  ],
};

const NOUN: Record<string, string> = {
  spike: "regular spikes",
  hidden: "sneaky hidden spikes",
  saw: "saws",
  cannon: "cannonballs",
  laser: "lasers",
  pit: "lava",
  fake: "fake doors",
  bomb: "shiny bomb stars",
  default: "my traps",
};

const BESTIE = [
  "Bestie. Death #{n} to the {c}. Are we speedrunning this?",
  "I love you, but the {c} have now beaten you {n} times. Learn, babe.",
  "You and the {c} are in a toxic relationship. Not judging. A little judging.",
  "Deaths to the {c}: {n}. They know your name now. You two are close.",
  "Real talk: you're donating {n} deaths to the {c} and they aren't even paying you.",
];
const INTERVENTION = [
  "{n} deaths to the {c}. I'm starting a support group. You're the first member.",
  "The {c} have a 'You' folder now. It's {n} pages long.",
  "I'm not mad. I'm just disappointed in your {c} strategy. Which is none.",
];
const HALL = [
  "{n} deaths to the {c}. Framing this list for the Hall of Shame.",
  "At this point the {c} are your personal trainers. Thank them.",
];

let last = "";

/** `sameCount` = how many times this run you have died to this same cause (1 = first). */
export function quipFor(cause: string, sameCount: number): string {
  const key = SAVAGE[cause] ? cause : "default";
  let pool: string[];
  if (sameCount >= 6) pool = HALL;
  else if (sameCount >= 4) pool = INTERVENTION;
  else if (sameCount >= 2) pool = BESTIE;
  else pool = SAVAGE[key];
  let line = pool[Math.floor(Math.random() * pool.length)];
  if (line === last && pool.length > 1) line = pool[(pool.indexOf(line) + 1) % pool.length];
  last = line;
  return line.replace(/\{n\}/g, String(sameCount)).replace(/\{c\}/g, NOUN[key]);
}
