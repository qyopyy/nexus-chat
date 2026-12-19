/** Fifty-five extra side quests and the townsfolk who give them. */

const ZONES = ['neighborhood', 'main_street', 'school_grounds', 'sodosopa', 'mephesto_lab', 'starks_pond', 'canada'] as const;

type Person = {
  id: string;
  name: string;
  title: string;
  hook: string;
  playable?: boolean;
  hp?: number;
  speed?: number;
  move?: number;
  fantasy?: string;
  hero?: string;
};

const PEOPLE: Person[] = [
  { id: 'clyde', name: 'Clyde Donovan', title: 'Cardboard Wings', hook: 'The Mosquito wings tore off somewhere in the neighborhood snow.', playable: true, hp: 160, speed: 12, move: 2, fantasy: 'Mosquito Squire', hero: 'Mosquito' },
  { id: 'token', name: 'Token Black', title: 'Hall Monitor Badge', hook: 'Sixth graders swiped the hall monitor badge and ran toward Main Street.', playable: true, hp: 170, speed: 13, move: 2, fantasy: 'Hall Paladin', hero: 'Tupperwear' },
  { id: 'jimmy', name: 'Jimmy Valmer', title: 'The Lost Setlist', hook: 'Jimmy\'s comedy setlist blew into SoDoSoPa and he cannot go on without the punchlines.', playable: true, hp: 150, speed: 11, move: 2, fantasy: 'Bard of the Cafeteria', hero: 'Fastpass' },
  { id: 'timmy', name: 'Timmy Burch', title: 'Timmy!', hook: 'Timmy wants his spare wheels back from the school grounds. Timmy!', playable: true, hp: 165, speed: 14, move: 3, fantasy: 'Timmy the Brave', hero: 'Doctor Timothy' },
  { id: 'bebe', name: 'Bebe Stevens', title: 'Runway Emergency', hook: 'Bebe needs three bolts of craft felt before the cafeteria fashion show.', playable: true, hp: 155, speed: 15, move: 3, fantasy: 'Runway Knight', hero: 'Bebe the Influencer' },
  { id: 'heidi', name: 'Heidi Turner', title: 'The Gluten-Free Errand', hook: 'Heidi\'s special lunch was left on a bench in SoDoSoPa.', playable: true, hp: 158, speed: 13, move: 2, fantasy: 'Lunch Paladin', hero: 'Heidi the Planner' },
  { id: 'nichole', name: 'Nichole Daniels', title: 'Volcano for the Fair', hook: 'Nichole\'s science-fair volcano was stolen by lab kids at the genetics ranch.', playable: true, hp: 162, speed: 14, move: 3, fantasy: 'Science Shield', hero: 'Nichole the Analyst' },
  { id: 'scott', name: 'Scott Malkinson', title: 'Class Pet Roundup', hook: 'Three class hamsters escaped and Scott is keeping count.', playable: true, hp: 150, speed: 12, move: 2, fantasy: 'Captain Diabetes', hero: 'Captain Diabetes' },
  { id: 'sheila', name: 'Sheila Broflovski', title: 'What, What, What?', hook: 'Sheila wants the town petition signatures that blew across Stark\'s Pond.', playable: false },
  { id: 'sharon', name: 'Sharon Marsh', title: 'The Geology Rock', hook: 'Sharon\'s best lecture rock is sitting in a snowbank on Main Street.', playable: false },
  { id: 'liane', name: 'Liane Cartman', title: 'Snack Cake Recovery', hook: 'Liane\'s snack cakes were carried off by gnomes in the neighborhood.', playable: false },
  { id: 'stephen', name: 'Stephen Stotch', title: 'Grounded Homework', hook: 'Stephen needs Butters\' homework folder back from the school steps.', playable: false },
  { id: 'linda', name: 'Linda Stotch', title: 'Bake Sale Doilies', hook: 'Three missing doilies have to be found before the church bake sale.', playable: false },
  { id: 'pc_principal', name: 'PC Principal', title: 'Language Patrol', hook: 'PC Principal wants the rude graffiti posters torn down in SoDoSoPa.', playable: false },
  { id: 'mackey', name: 'Mr. Mackey', title: 'M\'kay, the Whistle', hook: 'Mr. Mackey\'s counselor whistle was left by the Stark\'s Pond cabin. M\'kay.', playable: false },
  { id: 'garrison', name: 'Mr. Garrison', title: 'Hat Retrieval', hook: 'Mr. Garrison\'s class hat is stuck on a pine at the edge of Canada.', playable: false },
  { id: 'mayor', name: 'Mayor McDaniels', title: 'Ribbon Cutting', hook: 'The mayor needs the ceremonial scissors back from City Hall\'s snow pile.', playable: false },
  { id: 'strong_woman', name: 'Strong Woman', title: 'Barbell in the Drift', hook: 'A barbell rolled into a drift behind the elementary school.', playable: false },
  { id: 'pip', name: 'Pip Pirrip', title: 'Cheerio, the Penny', hook: 'Pip lost a lucky penny on Main Street and is being very polite about it.', playable: false },
  { id: 'dogpoo', name: 'DogPoo Petuski', title: 'The Quiet Bench', hook: 'DogPoo just wants the noisy radio shut off behind the taco shop.', playable: false },
  { id: 'terrance', name: 'Terrance', title: '8-Bit Whoopee', hook: 'Terrance needs a whoopee cushion from the Canadian armory. It is very important, friend.', playable: false },
  { id: 'phillip', name: 'Phillip', title: 'Buddy, the Flag', hook: 'Phillip\'s tiny flag blew off the castle and landed in the Canada snow.', playable: false },
  { id: 'nathan', name: 'Nathan', title: 'Scheme Notes', hook: 'Nathan\'s scheme notebook is hidden near Mephesto\'s lab and Mimsy cannot reach it.', playable: false },
  { id: 'mimsy', name: 'Mimsy', title: 'Mimsy\'s Lunch', hook: 'Mimsy\'s lunch sack was taken by a patrol on the school road.', playable: false },
  { id: 'annie', name: 'Annie', title: 'Apple for the Teacher', hook: 'Annie needs three fresh apples gathered from the neighborhood yards.', playable: false },
  { id: 'red', name: 'Red', title: 'Red\'s Scarf', hook: 'Red\'s scarf is snagged on the SoDoSoPa lofts.', playable: false },
  { id: 'kevin', name: 'Kevin Stoley', title: 'Space Stickers', hook: 'Kevin\'s sticker sheet blew toward Stark\'s Pond.', playable: false },
  { id: 'dougie', name: 'Dougie', title: 'Professor Chaos Fan Mail', hook: 'Dougie wants three fan letters delivered as pickups around the church.', playable: false },
  { id: 'karen', name: 'Karen McCormick', title: 'Doll Rescue', hook: 'Karen\'s doll was left on the school steps.', playable: false },
  { id: 'ike', name: 'Ike Broflovski', title: 'Ike\'s Ball', hook: 'Ike\'s ball bounced into the Canada border snow.', playable: false },
  { id: 'filmore', name: 'Filmore', title: 'Kindergarten Crayons', hook: 'Filmore needs his crayon box back from the community center.', playable: false },
  { id: 'jenny', name: 'Jenny', title: 'Choir Music', hook: 'Jenny\'s choir pages scattered along Main Street. Gather three.', playable: false },
  { id: 'millie', name: 'Millie', title: 'Library Books', hook: 'Millie\'s overdue library book is in a chest-shaped drift by the school.', playable: false },
  { id: 'esther', name: 'Esther', title: 'Knit Scarf Chain', hook: 'Esther is missing three balls of yarn around the neighborhood.', playable: false },
  { id: 'nelly', name: 'Nelly', title: 'No, the Backpack', hook: 'Nelly\'s backpack was grabbed by a patrol outside Raisins.', playable: false },
  { id: 'lola', name: 'Lola', title: 'Sparkle Clips', hook: 'Lola wants her sparkle clips back from the Peppermint Hippo sidewalk.', playable: false },
  { id: 'theresa', name: 'Theresa', title: 'Thermos Return', hook: 'Theresa\'s thermos was left at the genetics ranch gate.', playable: false },
  { id: 'francis', name: 'Francis', title: 'Camera Battery', hook: 'Francis needs a camera battery hidden near the pond cabin.', playable: false },
  { id: 'bill', name: 'Bill', title: 'Band Drumstick', hook: 'Bill\'s drumstick is stuck in a snowman on Main Street.', playable: false },
  { id: 'firkle', name: 'Firkle', title: 'Goth Coffee Run', hook: 'Firkle wants a dark-roast cup rescued from the night street in SoDoSoPa.', playable: false },
  { id: 'michael', name: 'Michael', title: 'Black Nail Polish', hook: 'Michael\'s nail polish bottle rolled under the church pines. Gather the set of three.', playable: false },
  { id: 'henrietta', name: 'Henrietta', title: 'Poem for the Void', hook: 'Henrietta\'s poem blew onto the lab roof path and she refuses to be cheerful about it.', playable: false },
  { id: 'pete', name: 'Pete', title: 'Guitar Pick', hook: 'Pete\'s guitar pick is in the Canada castle yard.', playable: false },
  { id: 'stuart', name: 'Stuart McCormick', title: 'Couch Cushion', hook: 'Stuart\'s lucky couch cushion was dragged to the neighborhood by gnomes.', playable: false },
  { id: 'skeeter', name: 'Skeeter', title: 'Bar Tab Napkin', hook: 'Skeeter needs the signed napkin back from the SoDoSoPa street.', playable: false },
  { id: 'ned', name: 'Ned Gerblansky', title: 'Jimbo\'s Other Radio', hook: 'Ned\'s spare ham radio is buried by the pond ranger cabin.', playable: false },
  { id: 'victoria', name: 'Principal Victoria', title: 'The Good Megaphone', hook: 'Principal Victoria\'s megaphone was taken by a schoolyard patrol.', playable: false },
  { id: 'choksondik', name: 'Ms. Choksondik', title: 'Pop Quiz Keys', hook: 'The pop-quiz keys are hidden in three spots around the elementary grounds.', playable: false },
  { id: 'bridon', name: 'Bridon Gueermo', title: 'Dance Shoes', hook: 'Bridon\'s spare dance shoes are in a locker drift at school.', playable: false },
  { id: 'sally', name: 'Sally', title: 'Jump Rope', hook: 'Sally\'s jump rope was carried to Main Street.', playable: false },
  { id: 'tammy', name: 'Tammy', title: 'Friendship Bracelets', hook: 'Tammy needs three friendship bracelets restrung from bits around SoDoSoPa.', playable: false },
  { id: 'flora', name: 'Flora', title: 'Pressed Flower', hook: 'Flora\'s pressed flower is in the Canada snow and she would like it not stepped on.', playable: false },
  { id: 'peter', name: 'Peter', title: 'Hockey Puck', hook: 'Peter\'s puck skipped onto Stark\'s Pond path.', playable: false },
  { id: 'harrison', name: 'Harrison Yates', title: 'Donut Stakeout', hook: 'Sergeant Yates wants the stolen donut box returned from the taco shop alley.', playable: false },
  { id: 'marvin', name: 'Starvin\' Marvin', title: 'The Warm Coat', hook: 'Marvin needs the spare coat that was left at the church doors.', playable: false }
];

const MONSTERS = [
  { id: 'gnome', name: 'Yard Gnome', hp: 90, atk: 16 },
  { id: 'sixth_grader', name: 'Blockade Kid', hp: 120, atk: 20 },
  { id: 'chaos_minion', name: 'Foil Runner', hp: 110, atk: 21 },
  { id: 'crab_person', name: 'Sidewalk Crab', hp: 130, atk: 22 },
  { id: 'raisins_girl', name: 'Tip Jar Guard', hp: 125, atk: 21 },
  { id: 'vampire_kid', name: 'Night Classmate', hp: 140, atk: 23 }
];

function heroRecord(p: Person) {
  const id = p.id;
  const slash = `${p.name.split(' ')[0]} Strike`;
  const blast = `${p.fantasy} Burst`;
  const aid = `${p.hero} Rally`;
  return {
    id,
    baseName: p.name,
    unlockedDefault: false,
    unlockHint: `Complete side quest: ${p.title}`,
    hp: p.hp || 155,
    speed: p.speed || 12,
    moveRange: p.move || 2,
    fantasy: {
      title: p.fantasy,
      abilities: [
        { id: `${id}_slash`, name: slash, dmg: 34, pattern: 'melee', push: 1, status: 'bleed', desc: 'A close hit. A good timing window can inflict Bleed.' },
        { id: `${id}_blast`, name: blast, dmg: 36, pattern: 'line3', push: 1, status: 'shock', desc: 'Three tiles down the lane.' },
        { id: `${id}_aid`, name: aid, dmg: 28, pattern: 'all_allies', push: 0, status: 'shield', isHeal: true, desc: 'Heals the party and grants a shield.' }
      ]
    },
    hero: {
      title: p.hero,
      abilities: [
        { id: `${id}_leap`, name: `${slash} Leap`, dmg: 39, pattern: 'leap', push: 2, status: 'bleed', desc: 'Leaps to a foe and knocks them back.' },
        { id: `${id}_beam`, name: `${blast} Beam`, dmg: 40, pattern: 'line_full', push: 1, status: 'burn', desc: 'A full-row beam.' },
        { id: `${id}_field`, name: `${aid} Field`, dmg: 32, pattern: 'all_allies', push: 0, status: 'shield', isHeal: true, desc: 'A stronger party heal and shield.' }
      ]
    }
  };
}

export function installContent(db: { heroes: Record<string, unknown>; sideQuests: Record<string, unknown>; zones: Record<string, { npcs: unknown[]; props: unknown[]; enemies: unknown[]; width: number; height: number }> }) {
  if (PEOPLE.length !== 55) throw new Error(`expected 55 extra quests, got ${PEOPLE.length}`);
  PEOPLE.forEach((p, i) => {
    const startZone = ZONES[i % ZONES.length];
    const targetZone = ZONES[(i + 3) % ZONES.length];
    const kind = i % 3 === 0 ? 'gather' : i % 3 === 1 ? 'defeat' : 'pickup';
    const qid = `sq_extra_${p.id}`;
    const gold = 70 + (i % 9) * 15;
    const xp = 80 + (i % 7) * 12;
    const scrap = 2 + (i % 4);
    const reward: Record<string, unknown> = {
      id: qid,
      title: p.title,
      giver: p.name,
      startZone,
      targetZone,
      desc: p.hook,
      rewardText: p.playable ? `Unlocks ${p.name} + $${gold}` : `$${gold} + ${xp} XP + ${scrap} scrap`,
      rewardGold: gold,
      rewardXp: xp,
      rewardScrap: scrap
    };
    if (kind === 'gather') reward.needCount = 3;
    if (p.playable) reward.unlockHeroes = [p.id];
    db.sideQuests[qid] = reward;
    if (p.playable) db.heroes[p.id] = heroRecord(p);

    const zone = db.zones[startZone];
    const slot = Math.floor(i / ZONES.length);
    const x = 180 + ((i * 173) % Math.max(400, zone.width - 360));
    const y = 620 + (slot % 5) * 96;
    const pay = p.playable ? `Come back and I will join the squad.` : `Come back and the reward is yours.`;
    zone.npcs.push({
      id: `npc_extra_${p.id}`,
      charId: p.id,
      x,
      y: Math.min(y, zone.height - 140),
      name: p.name,
      sideQuestId: qid,
      startLines: [`${p.name}: ${p.hook}`, `${p.name}: ${pay}`],
      activeLines: [`${p.name}: Still on it? ${p.hook}`],
      turnInLines: [p.playable ? `${p.name}: You did it. Add me from the squad book.` : `${p.name}: That will do. Take the pay.`]
    });

    const dest = db.zones[targetZone];
    const dx = 220 + ((i * 211) % Math.max(300, dest.width - 400));
    const dy = Math.min(900 + (i % 3) * 36, dest.height - 160);
    if (kind === 'defeat') {
      const m = MONSTERS[i % MONSTERS.length];
      dest.enemies.push({
        id: `enc_extra_${p.id}`,
        x: dx,
        y: dy,
        patrolRange: 70,
        charId: m.id,
        label: `${p.title}: ${m.name}`,
        sideQuestCompleteReady: qid,
        roster: [
          { id: m.id, name: m.name, hp: m.hp, atk: m.atk, col: 4, row: 1 },
          { id: 'gnome', name: 'Backup Imp', hp: 70, atk: 14, col: 5, row: 0 }
        ],
        rewardGold: 40,
        rewardScrap: 1
      });
    } else {
      const count = kind === 'gather' ? 3 : 1;
      for (let n = 0; n < count; n++) {
        dest.props.push({
          id: `prop_extra_${p.id}_${n}`,
          type: 'quest_pickup',
          questId: qid,
          x: Math.min(dx + n * 70, dest.width - 80),
          y: dy,
          label: count > 1 ? `${p.title} (${n + 1}/${count})` : p.title
        });
      }
    }
  });
}
