// Original town barks. The public script archive is copyrighted episode
// dialogue, so these lines are written for this fan game and are not quotes.

const LINES: Record<string, string[]> = {
  cartman: [
    'I call the next snowball.',
    'Wizard hat stays on. It is load-bearing.',
    'The stick is fine. I checked.'
  ],
  kyle: [
    'The north road is open if you stay on the planks.',
    'I mapped the shortcut. It is still a shortcut.',
    'Keep the party together past the shops.'
  ],
  kenny: [
    'Mmph. Pond first, then the hill.',
    'Hood up. Wind is rude today.',
    'I found a warm vent behind the bakery.'
  ],
  stan: [
    'Practice was cancelled. The field is a rink.',
    'I will cover the left side of the street.',
    'Watch the ice by the curb.'
  ],
  butters: [
    'Oh hamburgers, the gnome tracks go under the porch.',
    'I brought extra mittens. Want a pair?',
    'The taco counter has the good salsa today.'
  ],
  craig: [
    'I am not joining. I am standing here.',
    'The stripe on the road is the safe lane.',
    'Guinea pig is inside. It is too cold.'
  ],
  wendy: [
    'The school gate locks at dusk.',
    'If a fight starts, call it before it spreads.',
    'I posted the town notice on the board.'
  ],
  randy: [
    'I am off duty. The snowblower is not.',
    'Snow cones are not on the menu.',
    'Stay out of the alley behind the bar.'
  ],
  tweek: [
    'The espresso machine is loud again.',
    'Too many people. Too much snow. Too much.',
    'Coffee first. Quests second. Maybe.'
  ],
  jimbo: [
    'Range is closed. Targets are wearing coats.',
    'If it moves and it is not a neighbor, ask first.',
    'I sell flares. They are for weather, mostly.'
  ],
  lu_kim: [
    'City Wok is open. Bowl is hot.',
    'No outside food in the booths.',
    'The alley cats are not on the menu.'
  ],
  al_gore: [
    'I have a chart. It is mostly snow.',
    'Super cereal is a state of mind.',
    'The pond ice is thicker than last week.'
  ],
  father_maxi: [
    'The chapel is warm if you need a minute.',
    'Be kind on the sidewalk. It is slippery.',
    'I locked the bell so it would stop ringing itself.'
  ],
  mephesto: [
    'The lab is sterile. The hallway is not.',
    'Do not touch the glowing terrarium.',
    'Four is napping. Walk quietly.'
  ],
  big_gay_al: [
    'The sanctuary trail is marked with pink flags.',
    'Animals get the sunny side of the barn.',
    'Come by if you need a quieter street.'
  ],
  newkid: [
    'New in town. The stick is mine.',
    'I can take the next corner.',
    'Snow in the boots. Still walking.'
  ],
  clyde: [
    'I brought the spare ball. It is flat.',
    'Meet me by the curb.',
    'I am on lookout. Nothing is moving.'
  ],
  token: [
    'The lab door sticks. Push the top.',
    'I logged the weather. It is still snow.',
    'Tools are in the blue crate.'
  ],
  jimmy: [
    'The ramp is clear if you take it slow.',
    'I wrote a new joke. It needs a crowd.',
    'Watch the step by the bakery.'
  ],
  timmy: [
    'Timmy!',
    'Timmy. Timmy!',
    'Timm-yyyy!'
  ],
  bebe: [
    'Rehearsal moved inside.',
    'The pink house has the spare key.',
    'Stay on the sidewalk. Ice is slick.'
  ],
  heidi: [
    'I saved you a seat at the counter.',
    'The notice board has a new pin.',
    'Soup is ready if you are frozen.'
  ],
  nichole: [
    'Practice is on the far field.',
    'I marked the safe crossing.',
    'Bring the ball back when you are done.'
  ],
  scott: [
    'I am not lost. I am early.',
    'The hill path is packed snow.',
    'Count me in for the next block.'
  ],
  gnome: [
    'Tiny hats. Big plans.',
    'We are only passing through.',
    'The porch is not a shortcut.'
  ],
  canadian_prince: [
    'The border post is open.',
    'Bring a warm coat past the trees.',
    'The armory is down the left path.'
  ]
};

const FALLBACK = [
  'Cold one today.',
  'Street is busy. Keep moving.',
  'I saw lights up the hill.',
  'The paper signs are new.'
];

export function townLine(id: string, clock: number): string {
  const list = LINES[id] || FALLBACK;
  const i = Math.floor(clock / 4.5) % list.length;
  return list[i];
}
