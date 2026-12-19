/* Gameplay database ported unchanged from Open-World Edition v2 worldData.js. */
import { installContent } from './extras';

export const GAME_DB = {
  // 9 PLAYABLE HEROES (New Kid + 8 Swappable Buddies across both Eras)
  heroes: {
    newkid: {
      id: 'newkid',
      baseName: 'The New Kid',
      unlockedDefault: true,
      hp: 175,
      speed: 15,
      moveRange: 2,
      fantasy: {
        title: 'King Douchebag (Mage/Knight)',
        abilities: [
          { id: 'stick_combo', name: 'Royal Stick Slash', dmg: 34, pattern: 'melee', push: 1, status: 'bleed', desc: 'Melee strike + Push 1 tile. Perfect timing inflicts Bleed!' },
          { id: 'dragon_breath', name: 'Pyro Lighter Fart', dmg: 40, pattern: 'line3', push: 0, status: 'burn', desc: '3-tile flame blast down lane. Inflicts Burning!' },
          { id: 'cup_a_spell', name: 'Cup-A-Spell Stink', dmg: 30, pattern: 'ranged', push: 1, status: 'gross', desc: 'Lobbed stink projectile up to 4 tiles. Inflicts Grossed Out!' }
        ]
      },
      hero: {
        title: 'Butt-Lord (Speedster/Blaster)',
        abilities: [
          { id: 'sonic_punch', name: 'Double-Edge Dash', dmg: 37, pattern: 'leap', push: 2, status: 'shock', desc: 'Teleport-dash to target & Push 2 tiles for massive Collision!' },
          { id: 'plasma_beam', name: 'Chrono Optic Beam', dmg: 36, pattern: 'line_full', push: 1, status: 'burn', desc: 'Pierces entire horizontal row & knocks back 1 tile!' },
          { id: 'time_barrier', name: 'Quantum Fart Shield', dmg: 28, pattern: 'all_allies', push: 0, status: 'shield', isHeal: true, desc: 'Heals all allies + grants Protective Shield!' }
        ]
      }
    },
    cartman: {
      id: 'cartman',
      baseName: 'Eric Cartman',
      unlockedDefault: true,
      hp: 195,
      speed: 10,
      moveRange: 2,
      fantasy: {
        title: 'Grand Wizard King',
        abilities: [
          { id: 'staff_bonk', name: 'Authority Staff Bash', dmg: 32, pattern: 'melee', push: 2, status: null, desc: 'Heavy bonk knocking enemy back 2 tiles!' },
          { id: 'lightning_chair', name: 'Wizard Taser Bolt', dmg: 42, pattern: 'line3', push: 0, status: 'shock', desc: 'Shocks 3 tiles down lane with totally real lightning!' },
          { id: 'burning_cloud', name: 'Curse of Chili Con Carne', dmg: 35, pattern: 'cross', push: 1, status: 'gross', desc: 'Cross-pattern toxic explosion. Grosses out enemies!' }
        ]
      },
      hero: {
        title: 'The Coon',
        abilities: [
          { id: 'coon_claws', name: 'Coon Claws Fury', dmg: 38, pattern: 'melee', push: 1, status: 'bleed', desc: 'Triple-scratch melee that causes heavy Bleeding!' },
          { id: 'coon_pounce', name: 'Prime-Time Pounce', dmg: 35, pattern: 'leap', push: 2, status: null, desc: 'Leaps across grid and slams enemy 2 tiles back!' },
          { id: 'franchise_plan', name: 'Coon Franchise Armor', dmg: 30, pattern: 'all_allies', push: 0, status: 'shield', isHeal: true, desc: 'Boosts squad morale: Heals & Shields team!' }
        ]
      }
    },
    kyle: {
      id: 'kyle',
      baseName: 'Kyle Broflovski',
      unlockedDefault: true,
      hp: 155,
      speed: 13,
      moveRange: 3,
      fantasy: {
        title: 'High Elf King',
        abilities: [
          { id: 'golf_slice', name: 'Elven 9-Iron Drive', dmg: 35, pattern: 'ranged', push: 2, status: 'bleed', desc: 'Snipes target with golf ball & knocks back 2 tiles!' },
          { id: 'arrow_volley', name: 'Drow Rain of Arrows', dmg: 32, pattern: 'cross', push: 0, status: 'bleed', desc: 'Hits target + cross tiles with sharpened pencils!' },
          { id: 'rally_elves', name: 'Speech of Truth', dmg: 28, pattern: 'all_allies', push: 0, status: 'shield', isHeal: true, desc: 'Inspires party with healing & shield!' }
        ]
      },
      hero: {
        title: 'Human Kite',
        abilities: [
          { id: 'kite_laser', name: 'Solar Kite Beam', dmg: 39, pattern: 'line_full', push: 1, status: 'burn', desc: 'Full-lane burning sky laser from above!' },
          { id: 'jetstream', name: 'Tailwind Gust', dmg: 30, pattern: 'line3', push: 2, status: null, desc: 'Violent wind blast pushing enemies 2 tiles into walls!' },
          { id: 'kite_shield', name: 'Aerial Shield Matrix', dmg: 34, pattern: 'all_allies', push: 0, status: 'shield', isHeal: true, desc: 'Top-tier team heal and holographic barrier!' }
        ]
      }
    },
    kenny: {
      id: 'kenny',
      baseName: 'Kenny McCormick',
      unlockedDefault: true,
      hp: 150,
      speed: 16,
      moveRange: 3,
      fantasy: {
        title: 'Princess Kenny',
        abilities: [
          { id: 'royal_arrow', name: 'Kawaii Heart Arrow', dmg: 36, pattern: 'ranged', push: 0, status: 'shock', desc: 'Long-range royal charm shot!' },
          { id: 'unicorn_charge', name: 'Sparkle Glitter Bomb', dmg: 34, pattern: 'cross', push: 1, status: 'burn', desc: 'Explosive glitter burst across 5 tiles!' },
          { id: 'princess_blessing', name: 'Royal Kiss Blessing', dmg: 27, pattern: 'all_allies', push: 0, status: 'shield', isHeal: true, desc: 'Heals & shields the royal party!' }
        ]
      },
      hero: {
        title: 'Mysterion',
        abilities: [
          { id: 'shadow_kick', name: 'Dread Crescent Kick', dmg: 42, pattern: 'leap', push: 2, status: 'bleed', desc: 'Shadow-step to target & kick 2 tiles!' },
          { id: 'firecracker', name: 'Vengeance Dynamite', dmg: 36, pattern: 'cross', push: 1, status: 'burn', desc: 'Cross-tile dark pyrotechnic blast!' },
          { id: 'immortal_mist', name: 'Undying Fog', dmg: 26, pattern: 'all_allies', push: 0, status: 'shield', isHeal: true, desc: 'Shrouds squad in protective mist!' }
        ]
      }
    },
    butters: {
      id: 'butters',
      baseName: 'Butters Stotch',
      unlockedDefault: true,
      hp: 165,
      speed: 11,
      moveRange: 2,
      fantasy: {
        title: 'Paladin Butters',
        abilities: [
          { id: 'righteous_hammer', name: 'Hammer of Justice', dmg: 36, pattern: 'melee', push: 1, status: 'shock', desc: 'Oh hamburgers! Holy tinfoil smash!' },
          { id: 'healing_touch', name: 'Paladin Sunshine Heal', dmg: 36, pattern: 'all_allies', push: 0, status: 'shield', isHeal: true, desc: 'Strongest Fantasy party heal + Shield!' },
          { id: 'storm_throw', name: 'Mjolnir Cardboard Toss', dmg: 33, pattern: 'ranged', push: 1, status: 'shock', desc: 'Ranged lightning hammer throw!' }
        ]
      },
      hero: {
        title: 'Professor Chaos',
        abilities: [
          { id: 'chaos_blaster', name: 'Chaos Confuser Ray', dmg: 37, pattern: 'line_full', push: 1, status: 'shock', desc: 'Tinfoil cannon fires shockwave across whole row!' },
          { id: 'hamster_swarm', name: 'Minion Hamster Stampede', dmg: 35, pattern: 'cross', push: 2, status: 'bleed', desc: 'Unleashes ferocious hamsters pushing foes 2 tiles!' },
          { id: 'tin_armor', name: 'Supreme Tinfoil Plating', dmg: 29, pattern: 'all_allies', push: 0, status: 'shield', isHeal: true, desc: 'Wraps allies in shiny protective foil!' }
        ]
      }
    },
    stan: {
      id: 'stan',
      baseName: 'Stan Marsh',
      unlockedDefault: true,
      hp: 175,
      speed: 12,
      moveRange: 2,
      fantasy: {
        title: 'Ranger Stan Walker',
        abilities: [
          { id: 'whirlwind_slash', name: 'Crimson Ranger Cleave', dmg: 39, pattern: 'melee', push: 1, status: 'bleed', desc: 'Heavy broadsword cleave with Bleed!' },
          { id: 'sparky_charge', name: 'Wolf-Dog Charge', dmg: 35, pattern: 'line3', push: 2, status: null, desc: 'Charges down 3 tiles knocking everyone back!' },
          { id: 'warrior_shout', name: 'Stark Rally Cry', dmg: 27, pattern: 'all_allies', push: 0, status: 'shield', isHeal: true, desc: 'Bolsters squad HP and defense!' }
        ]
      },
      hero: {
        title: 'Toolshed',
        abilities: [
          { id: 'dual_drill', name: 'Black & Decker Turbo Drill', dmg: 41, pattern: 'melee', push: 2, status: 'bleed', desc: "Dad's cordless drills shred armor & push 2 tiles!" },
          { id: 'nailgun_barrage', name: 'Pneumatic Nail Barrage', dmg: 36, pattern: 'line_full', push: 1, status: 'bleed', desc: 'Fires hardware nails down the entire row!' },
          { id: 'duct_tape_fix', name: 'Duct Tape Field Repair', dmg: 31, pattern: 'all_allies', push: 0, status: 'shield', isHeal: true, desc: 'Patches up the whole team with duct tape!' }
        ]
      }
    },
    tweek: {
      id: 'tweek',
      baseName: 'Tweek Tweak',
      unlockedDefault: false,
      unlockHint: 'Complete Side Quest: Ghost Reconciler',
      hp: 155,
      speed: 16,
      moveRange: 3,
      fantasy: {
        title: 'Barbarian Messenger Tweek',
        abilities: [
          { id: 'caffeine_frenzy', name: 'Jittery Coffee Splash', dmg: 38, pattern: 'cross', push: 1, status: 'burn', desc: 'GAH! Boiling dark-roast splash across 5 tiles!' },
          { id: 'panic_bolt', name: 'Too Much Pressure Bolt', dmg: 37, pattern: 'ranged', push: 1, status: 'shock', desc: 'High-voltage jitter bolt from range!' },
          { id: 'espresso_share', name: 'Emergency Espresso', dmg: 32, pattern: 'all_allies', push: 0, status: 'shield', isHeal: true, desc: 'Caffeinated party heal & barrier!' }
        ]
      },
      hero: {
        title: 'Wonder Tweek',
        abilities: [
          { id: 'supreme_lightning', name: 'Supreme Lightning Storm', dmg: 42, pattern: 'cross', push: 1, status: 'shock', desc: 'Calls storm clouds on cross pattern!' },
          { id: 'icicle_spear', name: 'Frostbite Hail Beam', dmg: 38, pattern: 'line_full', push: 1, status: 'shock', desc: 'Freezing storm ray down full lane!' },
          { id: 'soothing_breeze', name: 'Therapeutic Rain', dmg: 36, pattern: 'all_allies', push: 0, status: 'shield', isHeal: true, desc: 'Elite elemental heal for the whole team!' }
        ]
      }
    },
    craig: {
      id: 'craig',
      baseName: 'Craig Tucker',
      unlockedDefault: false,
      unlockHint: 'Complete Side Quest: Ghost Reconciler',
      hp: 205,
      speed: 11,
      moveRange: 2,
      fantasy: {
        title: 'Feldspar Thief Craig',
        abilities: [
          { id: 'dagger_flurry', name: 'Deadpan Backstab', dmg: 42, pattern: 'leap', push: 1, status: 'bleed', desc: 'Teleports behind foe with zero emotion & heavy Bleed!' },
          { id: 'bird_flip', name: 'Flipping the Bird Taunt', dmg: 34, pattern: 'ranged', push: 2, status: 'gross', desc: 'Flips off target from afar, pushing 2 tiles!' },
          { id: 'stripe_guard', name: 'Guinea Pig Aura', dmg: 30, pattern: 'all_allies', push: 0, status: 'shield', isHeal: true, desc: 'Stripe rallies squad defense!' }
        ]
      },
      hero: {
        title: 'Super Craig',
        abilities: [
          { id: 'mega_fist', name: 'Super Meteor Haymaker', dmg: 45, pattern: 'melee', push: 2, status: null, desc: 'Colossal punch launching enemy 2 tiles into walls!' },
          { id: 'comet_crash', name: ' Krypto-Lunge Slam', dmg: 40, pattern: 'leap', push: 2, status: 'shock', desc: 'Leaps across arena & slams enemy 2 tiles!' },
          { id: 'unbreakable_ego', name: 'Stoic Iron Wall', dmg: 32, pattern: 'all_allies', push: 0, status: 'shield', isHeal: true, desc: 'Grants heavy shields & HP to everyone!' }
        ]
      }
    },
    wendy: {
      id: 'wendy',
      baseName: 'Wendy Testaburger',
      unlockedDefault: false,
      unlockHint: 'Complete Side Quest: (You Can) Call on Me',
      hp: 160,
      speed: 15,
      moveRange: 3,
      fantasy: {
        title: 'Shieldmaiden Wendy',
        abilities: [
          { id: 'valkyrie_spear', name: 'Student Council Lance', dmg: 39, pattern: 'line3', push: 2, status: 'bleed', desc: 'Pierces 3 tiles & knocks back 2!' },
          { id: 'debate_blast', name: 'Debate Team Takedown', dmg: 36, pattern: 'ranged', push: 1, status: 'shock', desc: 'Precision ranged strike!' },
          { id: 'president_decree', name: 'Class President Rally', dmg: 34, pattern: 'all_allies', push: 0, status: 'shield', isHeal: true, desc: 'Heals and shields all party members!' }
        ]
      },
      hero: {
        title: 'Call Girl',
        abilities: [
          { id: 'phone_destroyer', name: 'Burner Phone Hack Blast', dmg: 43, pattern: 'ranged', push: 1, status: 'shock', desc: 'Detonates enemy burner phone anywhere in 4 tiles!' },
          { id: 'selfie_stick', name: 'Selfie-Stick Whack', dmg: 40, pattern: 'leap', push: 2, status: 'bleed', desc: 'Vaults to any foe & whacks 2 tiles back!' },
          { id: 'firewall_patch', name: '5G Encryption Shield', dmg: 34, pattern: 'all_allies', push: 0, status: 'shield', isHeal: true, desc: 'Deploys digital armor & healing across team!' }
        ]
      }
    }
  },

  // COMBAT SUMMONS (Unlocked through iconic Side Quests!)
  summons: {
    jimbo_ned: {
      id: 'jimbo_ned',
      name: "Jimbo & Ned ('It's Comin' Right For Us!')",
      dmg: 85,
      status: 'burn',
      desc: 'Calls in heavy artillery napalm & hunting rifle barrage on all enemies!',
      unlockQuest: 'sq_hippo'
    },
    gerald_cheesing: {
      id: 'gerald_cheesing',
      name: 'Gerald of Nippopolis (Heavy Metal Cheesing)',
      dmg: 95,
      status: 'gross',
      desc: 'Summons Heavy Metal Cheesing Warrior from Nippopolis to crush all foes!',
      unlockQuest: 'sq_nippopolis'
    },
    jesus_holy: {
      id: 'jesus_holy',
      name: 'Jesus Christ (Touch the Sky Miracle)',
      dmg: 75,
      healAllies: 80,
      status: 'shock',
      desc: 'Smites all enemies for 75 Holy DMG AND heals your entire squad +80 HP!',
      unlockQuest: 'sq_maxi'
    }
  },

  // WEAPONS (Stick of Truth) & ARTIFACTS / DNA (Fractured But Whole)
  gear: {
    weapons: [
      { id: 'wooden_twig', name: 'Splintered Twig of Truth (+6 ATK)', atk: 6, cost: 0 },
      { id: 'sweet_katana', name: 'Mall Ninja Katana (+15 ATK)', atk: 15, cost: 85 },
      { id: 'jimbo_shotgun', name: "Jimbo's Tactical Boomstick (+22 ATK)", atk: 22, cost: 145 },
      { id: 'elven_longbow', name: 'Royal Canadian 8-Bit Blade (+28 ATK)', atk: 28, cost: 210 },
      { id: 'cyber_blaster', name: 'CoonTech Photon Gauntlets (+34 ATK)', atk: 34, cost: 280 },
      { id: 'reforged_stick', name: 'The Reforged Fractured Stick (+48 ATK)', atk: 48, cost: 9999 }
    ],
    artifacts: [
      { id: 'tinfoil_core', name: 'Chaos Foil Core (+25 HP / 45 Might)', hp: 25, might: 45, cost: 0 },
      { id: 'cheesy_relic', name: 'Golden Cheesy Idol (+55 HP / 110 Might)', hp: 55, might: 110, cost: 105 },
      { id: 'rhinoplasty_dna', name: "Tom's Rhinoplasty Bionic Chin (+85 HP / 175 Might)", hp: 85, might: 175, cost: 175 },
      { id: 'mephesto_helix', name: '7-Assed Genetic Helix (+125 HP / 260 Might)', hp: 125, might: 260, cost: 250 },
      { id: 'time_diaper', name: 'Singularity Time-Relic (+165 HP / 360 Might)', hp: 165, might: 360, cost: 340 }
    ]
  },

  // CONSUMABLES & CRAFTABLE RECIPES
  items: {
    poofs: { id: 'poofs', name: 'Cheesy Poofs', heal: 70, fart: 15, cost: 18, desc: 'Restores 70 HP & +15% Fart Meter.' },
    kung_pao: { id: 'kung_pao', name: 'City Kung Pao Chicken', heal: 110, fart: 25, cost: 32, desc: 'Restores 110 HP & +25% Fart Meter.' },
    coffee: { id: 'coffee', name: 'Tweek Bros Dark Roast', heal: 45, fart: 40, cost: 28, desc: '+45 HP & +40% Ultimate Fart Charge!' },
    taco: { id: 'taco', name: 'Freeman Revive Taco', heal: 150, revive: true, fart: 50, cost: 52, desc: 'Revives KO ally or heals 150 HP + 50% Fart!' },
    quesadilla: { id: 'quesadilla', name: 'Chrono-Quesadilla Supreme', heal: 220, revive: true, fart: 100, cost: 95, desc: 'Full 100% Ultimate Fart Charge + Revives/Heals 220 HP!' }
  },

  recipes: [
    { id: 'craft_coffee', result: 'coffee', qty: 1, scrapCost: 3, desc: 'Brew Tweek Bros Dark Roast (3 Tech Scrap)' },
    { id: 'craft_taco', result: 'taco', qty: 1, scrapCost: 5, desc: 'Roll Freeman Revive Taco (5 Tech Scrap)' },
    { id: 'craft_quesadilla', result: 'quesadilla', qty: 1, scrapCost: 9, desc: 'Forge Chrono-Quesadilla Supreme (9 Tech Scrap)' }
  ],

  // 6 DISTINCT SPECIALTY SHOPS ACROSS SOUTH PARK & CANADA
  shops: {
    city_wok: {
      id: 'city_wok',
      name: '🏮 City Wok (Tuong Lu Kim)',
      greeting: 'Welcome to City Wok! Take-a order prease before Mongolians attack!',
      items: ['poofs', 'kung_pao'],
      weapons: ['sweet_katana'],
      artifacts: ['cheesy_relic']
    },
    tweek_coffee: {
      id: 'tweek_coffee',
      name: '☕ Tweek Bros. Coffeehouse',
      greeting: 'Locally sourced dark roast! Guaranteed to boost your TimeFart meter!',
      items: ['coffee', 'poofs'],
      weapons: [],
      artifacts: ['time_diaper']
    },
    jimbos_guns: {
      id: 'jimbos_guns',
      name: "🎯 Jimbo's Guns & Survival",
      greeting: "If it's comin' right for ya, you need heavy firepower!",
      items: ['poofs', 'taco'],
      weapons: ['jimbo_shotgun', 'cyber_blaster'],
      artifacts: []
    },
    toms_rhinoplasty: {
      id: 'toms_rhinoplasty',
      name: "🧬 Tom's Rhinoplasty & DNA Clinic",
      greeting: 'Upgrade your Superhero DNA Strand, Bionic Artifacts & Suit Aesthetics!',
      items: [],
      weapons: [],
      artifacts: ['rhinoplasty_dna', 'mephesto_helix']
    },
    freemans_tacos: {
      id: 'freemans_tacos',
      name: "🌮 Freeman's Tacos",
      greeting: 'Sometimes, a warm taco is the only thing standing between order and chaos.',
      items: ['taco', 'quesadilla'],
      weapons: [],
      artifacts: []
    },
    royal_canada_shop: {
      id: 'royal_canada_shop',
      name: '🍁 Royal Canadian 8-Bit Armory',
      greeting: 'Welcome, buddy! Finest pixelated blades in Ottawa, guy!',
      items: ['kung_pao', 'taco'],
      weapons: ['elven_longbow'],
      artifacts: []
    }
  },

  // -------------------------------------------------------------------------
  // MAIN QUEST CAMPAIGN (6 CHAPTERS) & 9 ICONIC SIDE QUESTS
  // -------------------------------------------------------------------------
  mainQuests: [
    {
      stage: 0,
      title: 'Ch. 1: The Fractured Stick',
      zone: 'neighborhood',
      targetX: 650, targetY: 505,
      desc: 'Speak to Wizard/Coon Cartman outside Kupa Keep in South Park Neighborhood.'
    },
    {
      stage: 1,
      title: 'Ch. 2: Civil War on Main Street',
      zone: 'main_street',
      targetX: 980, targetY: 775,
      desc: 'Travel East to Main Street, defeat the Sixth Grader Blockade, and report to Kyle.'
    },
    {
      stage: 2,
      title: 'Ch. 3: Night of the Living Goth',
      zone: 'school_grounds',
      targetX: 1150, targetY: 770,
      desc: 'Head South from Main Street to Elementary & Community Grounds and defeat the Vampire Kids.'
    },
    {
      stage: 3,
      title: 'Ch. 4: O Canada! (8-Bit Royal Decree)',
      zone: 'canada',
      targetX: 1480, targetY: 740,
      desc: 'Go North from Stark\'s Pond to 8-Bit Canada and defeat the Dire Wolf Alpha for the Royal Rune.'
    },
    {
      stage: 4,
      title: 'Ch. 5: The Many Asses of Dr. Mephesto',
      zone: 'mephesto_lab',
      targetX: 1380, targetY: 750,
      desc: 'Go North from SoDoSoPa to Dr. Mephesto\'s Genetics Ranch and defeat the 6-Assed Mutant Clone.'
    },
    {
      stage: 5,
      title: 'Ch. 6: Farts of Future Past',
      zone: 'starks_pond',
      targetX: 1620, targetY: 710,
      desc: 'Enter the Purple Reality Rift at Stark\'s Pond and defeat Supreme Emperor Mitch-Chaos!'
    },
    {
      stage: 6,
      title: 'Epilogue: Savior of the Multiverse',
      zone: 'neighborhood',
      targetX: 650, targetY: 505,
      desc: 'Main Story Complete! Finish all 9 Side Quests, collect all Chinpokomon, and rule South Park!'
    }
  ],

  sideQuests: {
    sq_randy: {
      id: 'sq_randy',
      title: 'A Randy Mystery',
      giver: 'Randy Marsh',
      startZone: 'neighborhood',
      targetZone: 'sodosopa',
      desc: 'Randy\'s car got scratched! Inspect the suspicious Wine Stash at SoDoSoPa, then report back to Randy.',
      rewardText: '$110 + 90 XP + 4 Tech Scrap',
      rewardGold: 110, rewardXp: 90, rewardScrap: 4
    },
    sq_craig_tweek: {
      id: 'sq_craig_tweek',
      title: 'Ghost Reconciler & Therapy Wars',
      giver: 'Super Craig',
      startZone: 'main_street',
      targetZone: 'neighborhood',
      desc: 'Recover Tweek\'s stolen Therapy Journal from the Rogue Chaos Minions in Neighborhood, then return to Super Craig.',
      rewardText: 'Unlocks BOTH Wonder Tweek & Super Craig as Playable Squad Buddies + $120!',
      rewardGold: 120, rewardXp: 110, unlockHeroes: ['tweek', 'craig']
    },
    sq_hippo: {
      id: 'sq_hippo',
      title: 'Peppermint Hippo Lost & Found',
      giver: 'Jimbo Kern',
      startZone: 'sodosopa',
      targetZone: 'sodosopa',
      desc: 'Find Jimbo\'s lost VIP Wallet outside Peppermint Hippo in East SoDoSoPa and return it to Jimbo.',
      rewardText: 'Unlocks [Jimbo & Ned Artillery Summon] + $100!',
      rewardGold: 100, rewardXp: 95, unlockSummon: 'jimbo_ned'
    },
    sq_manbearpig: {
      id: 'sq_manbearpig',
      title: 'Super Cereal: ManBearPig',
      giver: 'Al Gore',
      startZone: 'main_street',
      targetZone: 'starks_pond',
      desc: 'Al Gore is super cereal! Defeat ManBearPig lurking near Stark\'s Pond woods and report back.',
      rewardText: '$180 + 140 XP + Excelsior Cape Prestige',
      rewardGold: 180, rewardXp: 140, rewardScrap: 5
    },
    sq_cats: {
      id: 'sq_cats',
      title: "Big Gay Al's Big Gay Cats",
      giver: 'Big Gay Al',
      startZone: 'neighborhood',
      targetZone: 'main_street',
      desc: 'Rescue 3 runaway cats across Neighborhood, Main Street, and School Grounds (use [Q] Stun nearby if skittish!), then return to Big Gay Al.',
      rewardText: '$140 + 120 XP + +150 Coonstagram Followers',
      rewardGold: 140, rewardXp: 120, needCount: 3
    },
    sq_callgirl: {
      id: 'sq_callgirl',
      title: '(You Can) Call on Me',
      giver: 'Wendy / Call Girl',
      startZone: 'school_grounds',
      targetZone: 'sodosopa',
      desc: 'Destroy the Crab People D-Mobile Data Jammer squad in SoDoSoPa and report back to Call Girl at School Grounds.',
      rewardText: 'Unlocks [Call Girl / Shieldmaiden Wendy] as Playable Squad Buddy + $135!',
      rewardGold: 135, rewardXp: 120, unlockHeroes: ['wendy']
    },
    sq_nippopolis: {
      id: 'sq_nippopolis',
      title: 'For Nippopolis',
      giver: 'Gerald Broflovski',
      startZone: 'neighborhood',
      targetZone: 'starks_pond',
      desc: 'Collect the Golden Cheesing Vial hidden by Stark\'s Pond Cabin and bring it to Gerald in Neighborhood.',
      rewardText: 'Unlocks [Gerald of Nippopolis Combat Summon] + $115!',
      rewardGold: 115, rewardXp: 100, unlockSummon: 'gerald_cheesing'
    },
    sq_raisins: {
      id: 'sq_raisins',
      title: 'A Perky Predicament',
      giver: 'Mosquito / Clyde',
      startZone: 'sodosopa',
      targetZone: 'sodosopa',
      desc: 'Rescue Mosquito\'s allowance by defeating the Raisins Girls Ambush outside Raisins in SoDoSoPa.',
      rewardText: '$130 + 110 XP + Chrono-Quesadilla',
      rewardGold: 130, rewardXp: 110, rewardItem: 'quesadilla'
    },
    sq_maxi: {
      id: 'sq_maxi',
      title: 'Touch the Sky & Find Jesus',
      giver: 'Father Maxi',
      startZone: 'school_grounds',
      targetZone: 'school_grounds',
      desc: 'Play Hide-and-Seek: Find Jesus hiding behind the Church Pews in School & Church Grounds, then speak to Father Maxi.',
      rewardText: 'Unlocks [Jesus Christ Holy Miracle Summon] + $150!',
      rewardGold: 150, rewardXp: 130, unlockSummon: 'jesus_holy'
    }
  },

  // -------------------------------------------------------------------------
  // 7 INTERCONNECTED 2D GRID OPEN-WORLD DISTRICTS (NORTH / SOUTH / EAST / WEST)
  // World Grid Coordinates (mapCol, mapRow) for the Interactive Town Map:
  //                  [ (0,0) CANADA 8-BIT ]       [ (2,0) MEPHESTO LAB ]
  //                  [ (0,1) STARK'S POND ] — [ (1,1) MAIN STREET ] — [ (2,1) SODOSOPA ]
  //                  [ (0,2) NEIGHBORHOOD ] — [ (1,2) SCHOOL & CHURCH ]
  // -------------------------------------------------------------------------
  zones: {
    neighborhood: {
      id: 'neighborhood',
      name: 'South Park Neighborhood (Kupa Keep)',
      mapCol: 0, mapRow: 2,
      width: 2400, height: 1180,
      bgTop: '#93c5fd', bgSnow: '#f1f5f9', roadY: 690,
      northZone: 'starks_pond', eastZone: 'school_grounds', southZone: null, westZone: null,
      buildings: [
        { x: 130, y: 270, w: 230, h: 175, color: '#3b82f6', roofColor: '#1e3a8a', label: "NEW KID'S HOUSE" },
        { x: 480, y: 250, w: 280, h: 195, color: '#22c55e', roofColor: '#78350f', label: 'KUPA KEEP / COON LAIR' },
        { x: 890, y: 270, w: 240, h: 175, color: '#15803d', roofColor: '#14532d', label: "KYLE & GERALD'S HOUSE" },
        { x: 1280, y: 270, w: 235, h: 175, color: '#a16207', roofColor: '#451a03', label: "STAN & RANDY'S HOUSE" },
        { x: 1660, y: 270, w: 230, h: 175, color: '#0d9488', roofColor: '#115e59', label: "BUTTERS' CHAOS BASE" },
        { x: 2020, y: 270, w: 230, h: 175, color: '#ec4899', roofColor: '#831843', label: "BIG GAY AL'S SANCTUARY" }
      ],
      npcs: [
        {
          id: 'npc_cartman', charId: 'cartman', x: 620, y: 510, name: 'Cartman (Wizard / Coon)',
          mainQuestAdvanceFrom: 0,
          lines: [
            "Cartman: Finally you're awake, Butt-Lord! A catastrophic TimeFart shattered the Stick of Truth across SEVEN districts of South Park and Canada!",
            "Cartman: Open your Open-World Town Map anytime with [M] to track Main Quests (Gold), Side Quests (Cyan), and Specialty Shops (Green)!",
            "Cartman: Head East to School Grounds or North-East to Main Street and smash the Sixth Grader blockade!"
          ]
        },
        {
          id: 'npc_randy', charId: 'randy', x: 1395, y: 510, name: 'Randy Marsh',
          sideQuestId: 'sq_randy',
          startLines: [
            "Randy: STAAAN?! Oh, hey New Kid! Somebody keyed my Volvo last night and stole my artisanal Cabernet!",
            "Randy: Check East SoDoSoPa for my missing Wine Stash! I'm too hungover to walk over there!"
          ],
          activeLines: ["Randy: Did you check SoDoSoPa (East of Main Street) for the culprit and my Wine Stash yet?!"],
          turnInLines: [
            "Randy: Wait... it was ME sleep-drinking Red Wine at SoDoSoPa?! Oh Lorde... ya ya ya. Keep quiet and take this $110!"
          ]
        },
        {
          id: 'npc_gerald', charId: 'mephesto', x: 1010, y: 510, name: 'Gerald Broflovski',
          sideQuestId: 'sq_nippopolis',
          startLines: [
            "Gerald: *psst* New Kid... Don't tell Sheila, but the Queen of Nippopolis requires one pure Golden Cheesing Vial from Stark's Pond to the North!",
            "Gerald: Bring it back to me and I will fight beside you as a Heavy Metal Summon!"
          ],
          activeLines: ["Gerald: The Golden Cheesing Vial is hidden near the Ranger Cabin at Stark's Pond (walk North)!"],
          turnInLines: [
            "Gerald: GLORIOUS! By the twin moons of Nippopolis, call upon my Heavy Metal Summon in any battle!"
          ]
        },
        {
          id: 'npc_big_gay_al', charId: 'big_gay_al', x: 2135, y: 510, name: 'Big Gay Al',
          sideQuestId: 'sq_cats',
          startLines: [
            "Big Gay Al: Oh, I'm super, thanks for asking! Except three of my precious Big Gay Cats bolted across South Park when the Reality Rift boomed!",
            "Big Gay Al: Please rescue Kirby (here in Neighborhood), Shadow (on Main Street), and Blossom (at School Grounds)!"
          ],
          activeLines: ["Big Gay Al: Keep checking Neighborhood, Main Street, and School Grounds for all 3 of my sweet kitties!"],
          turnInLines: [
            "Big Gay Al: Hooray! All three kitties are back safe and super! Take this reward and 150 Coonstagram followers!"
          ]
        }
      ],
      props: [
        { id: 'n_flag', type: 'fast_travel', x: 380, y: 650, label: 'Timmy Express: Neighborhood' },
        { id: 'n_chest1', type: 'chest', x: 430, y: 475, gold: 40, scrap: 3, item: 'poofs' },
        { id: 'n_chin1', type: 'chinpokomon', name: 'Shoe', x: 1205, y: 405 },
        { id: 'cat_1', type: 'quest_pickup', questId: 'sq_cats', x: 1930, y: 475, label: '🐱 Rescue Cat: Big Gay Kirby' }
      ],
      enemies: [
        {
          id: 'enc_gnomes_1', x: 1050, y: 810, patrolRange: 140, charId: 'gnome', label: 'Underpants Gnome Raiders',
          roster: [
            { id: 'gnome', name: 'Warlock Gnome', hp: 85, atk: 18, col: 4, row: 0 },
            { id: 'gnome', name: 'Phase-2 Gnome', hp: 90, atk: 19, col: 3, row: 1 },
            { id: 'gnome', name: 'Profit Gnome', hp: 85, atk: 18, col: 5, row: 2 }
          ],
          rewardGold: 55, rewardScrap: 2
        },
        {
          id: 'enc_chaos_journal', x: 1740, y: 830, patrolRange: 150, charId: 'chaos_minion', label: 'Chaos Journal Thieves',
          sideQuestCompleteReady: 'sq_craig_tweek',
          roster: [
            { id: 'chaos_minion', name: 'Foil Bruiser', hp: 115, atk: 22, col: 3, row: 1 },
            { id: 'chaos_minion', name: 'Disarray Bot', hp: 100, atk: 23, col: 4, row: 2 }
          ],
          rewardGold: 75, rewardScrap: 3
        }
      ]
    },

    main_street: {
      id: 'main_street',
      name: 'Main Street Commercial Hub',
      mapCol: 1, mapRow: 1,
      width: 2400, height: 1180,
      bgTop: '#94a3b8', bgSnow: '#e2e8f0', roadY: 690,
      northZone: null, southZone: 'school_grounds', westZone: 'starks_pond', eastZone: 'sodosopa',
      buildings: [
        { x: 140, y: 255, w: 270, h: 195, color: '#dc2626', roofColor: '#7f1d1d', label: '🏮 CITY WOK (SHOP)', isShop: true },
        { x: 520, y: 265, w: 270, h: 185, color: '#15803d', roofColor: '#14532d', label: '☕ TWEEK BROS COFFEE (SHOP)', isShop: true },
        { x: 910, y: 265, w: 270, h: 185, color: '#0284c7', roofColor: '#0c4a6e', label: "🧬 TOM'S RHINOPLASTY (SHOP)", isShop: true },
        { x: 1310, y: 255, w: 280, h: 195, color: '#d97706', roofColor: '#78350f', label: "🌮 FREEMAN'S TACOS (SHOP)", isShop: true },
        { x: 1740, y: 265, w: 290, h: 185, color: '#4f46e5', roofColor: '#312e81', label: 'BANK & TOWN HALL' }
      ],
      npcs: [
        {
          id: 'npc_lukim', charId: 'lu_kim', x: 275, y: 505, name: 'Tuong Lu Kim (City Wok)',
          shopId: 'city_wok',
          lines: ["Tuong Lu Kim: Welcome to City Wok! Try my City Kung Pao Chicken and Mall Ninja Katana!"]
        },
        {
          id: 'npc_tweek_shop', charId: 'tweek', x: 655, y: 505, name: 'Tweek Bros. Barista',
          shopId: 'tweek_coffee',
          lines: ["Tweek: GAH! Drink our hyper-caffeinated dark roast! It charges your Ultimate Fart Gauge by +40%!"]
        },
        {
          id: 'npc_rhino_doc', charId: 'mephesto', x: 1045, y: 505, name: "Tom's Rhinoplasty Surgeon",
          shopId: 'toms_rhinoplasty',
          lines: ["Surgeon: Looking for high-Might Superhero DNA Artifacts? Browse our surgical implants!"]
        },
        {
          id: 'npc_freeman_shop', charId: 'butters', x: 1450, y: 505, name: "Freeman's Taco Counter",
          shopId: 'freemans_tacos',
          lines: ["Taco Chef: A wise hero always carries Revive Tacos and Chrono-Quesadillas into boss battles."]
        },
        {
          id: 'npc_craig', charId: 'craig', x: 755, y: 520, name: 'Super Craig',
          sideQuestId: 'sq_craig_tweek',
          startLines: [
            "Super Craig: Hey. Chaos minions stole Tweek's counseling journal and ran back to South Park Neighborhood.",
            "Super Craig: Beat up those Chaos Journal Thieves in Neighborhood and bring it back. Tweek and I will both join your squad. Whatever."
          ],
          activeLines: ["Super Craig: The Chaos Journal Thieves are patrolling the east end of South Park Neighborhood."],
          turnInLines: [
            "Super Craig: Huh. You actually got it back without reading it. Cool. Wonder Tweek and I are now unlocked in your CoonBook Squad app."
          ]
        },
        {
          id: 'npc_algore', charId: 'al_gore', x: 1890, y: 510, name: 'Al Gore (Super Cereal)',
          sideQuestId: 'sq_manbearpig',
          startLines: [
            "Al Gore: Attention young citizen! The TimeFart Rift summoned MANBEARPIG at Stark's Pond to the West! Half man, half bear, half pig!",
            "Al Gore: Nobody believes me, I'm SUPER CEREAL! Go West to Stark's Pond and slay ManBearPig!"
          ],
          activeLines: ["Al Gore: ManBearPig is prowling Stark's Pond just West of Main Street! Excelsior!"],
          turnInLines: [
            "Al Gore: EXCELSIOR! You defeated ManBearPig single-handedly! Everyone will finally see how super cereal I am!"
          ]
        },
        {
          id: 'npc_kyle_main', charId: 'kyle', x: 1625, y: 510, name: 'Kyle (Elf King / Human Kite)',
          selfieId: 'selfie_kyle',
          lines: [
            "Kyle: Once we clear the Sixth Graders here on Main Street, we need to push South to South Park Elementary — the Goth & Vampire Kids hijacked a shard of the Stick!"
          ]
        }
      ],
      props: [
        { id: 'm_flag', type: 'fast_travel', x: 825, y: 650, label: 'Timmy Express: Main Street' },
        { id: 'm_chest1', type: 'chest', x: 455, y: 475, gold: 55, scrap: 4, item: 'taco' },
        { id: 'm_chin2', type: 'chinpokomon', name: 'Pengin', x: 1245, y: 410 },
        { id: 'cat_2', type: 'quest_pickup', questId: 'sq_cats', x: 2090, y: 475, label: '🐱 Rescue Cat: Big Gay Shadow' }
      ],
      enemies: [
        {
          id: 'enc_sixth_main', x: 990, y: 800, patrolRange: 175, charId: 'sixth_grader', label: 'Sixth Grader Ninja Blockade',
          mainQuestAdvanceFrom: 1,
          roster: [
            { id: 'sixth_grader', name: 'Sixth Grader Boss', hp: 150, atk: 25, col: 3, row: 1 },
            { id: 'sixth_grader', name: 'Bike Bully', hp: 120, atk: 23, col: 4, row: 0 },
            { id: 'sixth_grader', name: 'Shuriken Punk', hp: 120, atk: 24, col: 4, row: 2 }
          ],
          rewardGold: 105, rewardScrap: 4
        }
      ]
    },

    school_grounds: {
      id: 'school_grounds',
      name: 'Elementary School & Church Grounds',
      mapCol: 1, mapRow: 2,
      width: 2300, height: 1180,
      bgTop: '#a5b4fc', bgSnow: '#eef2ff', roadY: 690,
      northZone: 'main_street', westZone: 'neighborhood', eastZone: null, southZone: null,
      buildings: [
        { x: 170, y: 245, w: 360, h: 205, color: '#d97706', roofColor: '#78350f', label: 'SOUTH PARK ELEMENTARY' },
        { x: 740, y: 260, w: 280, h: 190, color: '#64748b', roofColor: '#1e293b', label: 'COMMUNITY CENTER' },
        { x: 1260, y: 235, w: 300, h: 215, color: '#f8fafc', roofColor: '#7f1d1d', label: 'SOUTH PARK CHURCH' }
      ],
      npcs: [
        {
          id: 'npc_wendy', charId: 'wendy', x: 590, y: 510, name: 'Wendy / Call Girl',
          sideQuestId: 'sq_callgirl',
          selfieId: 'selfie_wendy',
          startLines: [
            "Call Girl: New Kid, I'm tracking encrypted signals across Coonstagram. Crab People planted a D-Mobile Data Jammer in SoDoSoPa (East of Main Street)!",
            "Call Girl: Wipe out their Crab People Jammer Squad in SoDoSoPa and come back — I'll join your active hero roster!"
          ],
          activeLines: ["Call Girl: Head North to Main Street, then East into SoDoSoPa to take down the Crab People Jammer Squad!"],
          turnInLines: [
            "Call Girl: Firewall restored! You can now add Call Girl / Shieldmaiden Wendy to your active 3-hero squad in CoonBook [TAB]!"
          ]
        },
        {
          id: 'npc_maxi', charId: 'father_maxi', x: 1410, y: 510, name: 'Father Maxi',
          sideQuestId: 'sq_maxi',
          startLines: [
            "Father Maxi: Bless you, my child! Jesus is playing Hide-and-Seek somewhere right here on the East side of the Church grounds!",
            "Father Maxi: Spot him by the sanctuary pines and return to me to receive His divine combat blessing!"
          ],
          activeLines: ["Father Maxi: Check just East of the Church building here in School & Church Grounds!"],
          turnInLines: [
            "Father Maxi: Hallelujah! You found our Lord and Savior! You can now call [Jesus Christ Holy Miracle] from your Summons bar in battle!"
          ]
        }
      ],
      props: [
        { id: 'sc_flag', type: 'fast_travel', x: 670, y: 650, label: 'Timmy Express: School Grounds' },
        { id: 'sc_chin3', type: 'chinpokomon', name: 'Chu-chu Nezumi', x: 1120, y: 410 },
        { id: 'cat_3', type: 'quest_pickup', questId: 'sq_cats', x: 1710, y: 475, label: '🐱 Rescue Cat: Big Gay Blossom' },
        { id: 'jesus_hide', type: 'quest_pickup', questId: 'sq_maxi', x: 1980, y: 485, label: '✨ Found Jesus! ("Shh, good eye my child!")' }
      ],
      enemies: [
        {
          id: 'enc_vampires_school', x: 1150, y: 800, patrolRange: 165, charId: 'vampire_kid', label: 'Vampire Society Cultists (Per Se)',
          mainQuestAdvanceFrom: 2,
          roster: [
            { id: 'vampire_kid', name: 'Head Vampire Mike', hp: 175, atk: 28, col: 3, row: 1 },
            { id: 'vampire_kid', name: 'Clamato Drinker', hp: 145, atk: 26, col: 4, row: 0 },
            { id: 'vampire_kid', name: 'Hot Topic Nosferatu', hp: 145, atk: 26, col: 4, row: 2 }
          ],
          rewardGold: 130, rewardScrap: 5
        }
      ]
    },

    sodosopa: {
      id: 'sodosopa',
      name: 'Historic SoDoSoPa & Nightlife District',
      mapCol: 2, mapRow: 1,
      width: 2400, height: 1180,
      bgTop: '#475569', bgSnow: '#cbd5e1', roadY: 690,
      northZone: 'mephesto_lab', westZone: 'main_street', southZone: null, eastZone: null,
      buildings: [
        { x: 150, y: 260, w: 270, h: 190, color: '#65a30d', roofColor: '#365314', label: "🎯 JIMBO'S GUNS (SHOP)", isShop: true },
        { x: 560, y: 260, w: 270, h: 190, color: '#f97316', roofColor: '#9a3412', label: 'RAISINS RESTAURANT' },
        { x: 980, y: 245, w: 320, h: 205, color: '#78716c', roofColor: '#292524', label: 'THE LOFTS AT SODOSOPA' },
        { x: 1480, y: 255, w: 300, h: 195, color: '#db2777', roofColor: '#831843', label: 'PEPPERMINT HIPPO CLUB' }
      ],
      npcs: [
        {
          id: 'npc_jimbo', charId: 'jimbo', x: 285, y: 505, name: "Jimbo Kern (Guns & Quest)",
          shopId: 'jimbos_guns',
          sideQuestId: 'sq_hippo',
          startLines: [
            "Jimbo: Ned and I had one too many Peppermint Schnapps last night and I dropped my camo VIP Wallet outside Peppermint Hippo to the East!",
            "Jimbo: Grab my wallet before Sharon sees it, and Ned & I will give you our Ham Radio Artillery Summon! Need weapons too? Step right up!"
          ],
          activeLines: ["Jimbo: My VIP Wallet is lying in the snow right outside Peppermint Hippo on the East end of SoDoSoPa!"],
          turnInLines: [
            "Jimbo: Hot damn, you saved my bacon! Take our Ham Radio — summon Jimbo & Ned anytime in combat! Now check out my Gun Shop!"
          ]
        },
        {
          id: 'npc_mosquito', charId: 'kenny', x: 700, y: 510, name: 'Mosquito (Clyde)',
          sideQuestId: 'sq_raisins',
          startLines: [
            "Mosquito: BZZZT! Dude, help! The Raisins Girls charmed me out of $80 of superhero funding! Defeat the Raisins Squad patrolling the street!"
          ],
          activeLines: ["Mosquito: BZZZT! The Raisins Squad is patrolling right out on SoDoSoPa road!"],
          turnInLines: [
            "Mosquito: BZZZT! My allowance is saved! Take $130 and this supreme Chrono-Quesadilla!"
          ]
        }
      ],
      props: [
        { id: 'so_flag', type: 'fast_travel', x: 900, y: 650, label: 'Timmy Express: SoDoSoPa' },
        { id: 'so_chin4', type: 'chinpokomon', name: 'Furrycat', x: 1365, y: 410 },
        { id: 'randy_wine', type: 'quest_pickup', questId: 'sq_randy', x: 1140, y: 485, label: "🍷 Inspect Randy's Empty Wine Stash & Car Keys" },
        { id: 'jimbo_wallet', type: 'quest_pickup', questId: 'sq_hippo', x: 1840, y: 485, label: "👛 Pick Up Jimbo's Camo VIP Wallet" }
      ],
      enemies: [
        {
          id: 'enc_raisins', x: 840, y: 800, patrolRange: 150, charId: 'raisins_girl', label: 'Raisins Heartbreaker Squad',
          sideQuestCompleteReady: 'sq_raisins',
          roster: [
            { id: 'raisins_girl', name: 'Lexus', hp: 155, atk: 27, col: 3, row: 1 },
            { id: 'raisins_girl', name: 'Porsche', hp: 140, atk: 25, col: 4, row: 0 },
            { id: 'raisins_girl', name: 'Mercedes', hp: 140, atk: 25, col: 4, row: 2 }
          ],
          rewardGold: 115, rewardScrap: 4
        },
        {
          id: 'enc_crabs_jammer', x: 1640, y: 820, patrolRange: 155, charId: 'crab_person', label: 'Crab People D-Mobile Jammer',
          sideQuestCompleteReady: 'sq_callgirl',
          roster: [
            { id: 'crab_person', name: 'Crab Cyber-Splicer', hp: 170, atk: 29, col: 3, row: 1 },
            { id: 'crab_person', name: 'Metrosexual Crab', hp: 150, atk: 27, col: 4, row: 0 },
            { id: 'crab_person', name: 'Subterranean Crab', hp: 150, atk: 27, col: 4, row: 2 }
          ],
          rewardGold: 135, rewardScrap: 5
        }
      ]
    },

    mephesto_lab: {
      id: 'mephesto_lab',
      name: "Dr. Mephesto's Genetic Engineering Ranch",
      mapCol: 2, mapRow: 0,
      width: 2100, height: 1180,
      bgTop: '#022c22', bgSnow: '#a7f3d0', roadY: 690,
      music: 'mephesto_night',
      southZone: 'sodosopa', northZone: null, eastZone: null, westZone: null,
      buildings: [
        { x: 240, y: 235, w: 380, h: 215, color: '#334155', roofColor: '#0f172a', label: 'MEPHESTO GENETICS LAB' },
        { x: 820, y: 265, w: 260, h: 185, color: '#065f46', roofColor: '#064e3b', label: 'CLONE BIO-CHAMBER' }
      ],
      npcs: [
        {
          id: 'npc_mephesto', charId: 'mephesto', x: 430, y: 505, name: 'Dr. Alphonse Mephesto',
          selfieId: 'selfie_mephesto',
          lines: [
            "Dr. Mephesto: Thank science you arrived! The Reality Rift mutated my noble 4-assed monkey research into a rampaging 6-Assed Mutant Clone!",
            "Dr. Mephesto: Defeat it ahead to recover the Genetic Key needed to stabilize the Stark's Pond Rift!"
          ]
        }
      ],
      props: [
        { id: 'ml_flag', type: 'fast_travel', x: 690, y: 650, label: 'Timmy Express: Mephesto Ranch' },
        { id: 'ml_chest', type: 'chest', x: 1140, y: 475, gold: 120, scrap: 6, item: 'quesadilla' },
        { id: 'ml_chin5', type: 'chinpokomon', name: 'Roidrat', x: 760, y: 410 }
      ],
      enemies: [
        {
          id: 'enc_mutant_boss', x: 1420, y: 780, patrolRange: 120, charId: 'mutant_clone', isBoss: true,
          label: 'MINI-BOSS: 6-ASSED MUTANT CLONE',
          mainQuestAdvanceFrom: 4,
          roster: [
            { id: 'mutant_clone', name: '6-Assed Mutant Sixth-Grader', hp: 310, atk: 33, col: 4, row: 1, isBoss: true },
            { id: 'chaos_minion', name: 'Escaped Lab Subject A', hp: 155, atk: 28, col: 3, row: 0 },
            { id: 'chaos_minion', name: 'Escaped Lab Subject B', hp: 155, atk: 28, col: 3, row: 2 }
          ],
          rewardGold: 240, rewardScrap: 7
        }
      ]
    },

    starks_pond: {
      id: 'starks_pond',
      name: "Stark's Pond: The Fractured Rift",
      mapCol: 0, mapRow: 1,
      width: 2300, height: 1180,
      bgTop: '#4c1d95', bgSnow: '#ddd6fe', roadY: 690,
      hasRift: true,
      northZone: 'canada', southZone: 'neighborhood', eastZone: 'main_street', westZone: null,
      buildings: [
        { x: 180, y: 270, w: 250, h: 175, color: '#78350f', roofColor: '#451a03', label: 'POND RANGER CABIN' },
        { x: 540, y: 280, w: 220, h: 165, color: '#dc2626', roofColor: '#7f1d1d', label: '🍁 BORDER TO 8-BIT CANADA (NORTH)' }
      ],
      npcs: [
        {
          id: 'npc_kenny_pond', charId: 'kenny', x: 310, y: 505, name: 'Mysterion / Princess Kenny',
          selfieId: 'selfie_kenny',
          lines: [
            "Mysterion: Walk North past the Red Border Post to enter 8-Bit Canada, or head East into the glowing Purple Rift when you're ready to face Supreme Emperor Mitch-Chaos!"
          ]
        }
      ],
      props: [
        { id: 'sp_flag', type: 'fast_travel', x: 470, y: 650, label: "Timmy Express: Stark's Pond" },
        { id: 'sp_chin6', type: 'chinpokomon', name: 'Lambtron', x: 830, y: 430 },
        { id: 'cheesing_vial', type: 'quest_pickup', questId: 'sq_nippopolis', x: 465, y: 475, label: '🧪 Pick Up Golden Cheesing Vial' }
      ],
      enemies: [
        {
          id: 'enc_manbearpig', x: 960, y: 805, patrolRange: 135, charId: 'manbearpig', isBoss: true,
          label: 'SUPER CEREAL BOSS: MANBEARPIG',
          sideQuestCompleteReady: 'sq_manbearpig',
          roster: [
            { id: 'manbearpig', name: 'ManBearPig', hp: 290, atk: 32, col: 3, row: 1, isBoss: true },
            { id: 'gnome', name: 'Forest Imp A', hp: 120, atk: 24, col: 4, row: 0 },
            { id: 'gnome', name: 'Forest Imp B', hp: 120, atk: 24, col: 4, row: 2 }
          ],
          rewardGold: 195, rewardScrap: 6
        },
        {
          id: 'enc_final_boss', x: 1680, y: 725, patrolRange: 45, charId: 'boss_chaos', isBoss: true,
          label: 'FINAL BOSS: SUPREME EMPEROR MITCH-CHAOS',
          mainQuestAdvanceFrom: 5,
          roster: [
            { id: 'boss_chaos', name: 'Emperor Mitch-Chaos', hp: 460, atk: 36, col: 4, row: 1, isBoss: true },
            { id: 'crab_person', name: 'Rift Royal Guard', hp: 175, atk: 29, col: 3, row: 0 },
            { id: 'vampire_kid', name: 'Rift Blood Count', hp: 175, atk: 29, col: 3, row: 2 }
          ],
          rewardGold: 600, rewardScrap: 15
        }
      ]
    },

    canada: {
      id: 'canada',
      name: '8-Bit Kingdom of Canada (Stick of Truth Tribute)',
      mapCol: 0, mapRow: 0,
      width: 2100, height: 1180,
      is8Bit: true,
      music: 'canada_8bit',
      bgTop: '#166534', bgSnow: '#86efac', roadY: 690,
      southZone: 'starks_pond', northZone: null, eastZone: null, westZone: null,
      buildings: [
        { x: 180, y: 255, w: 280, h: 190, color: '#dc2626', roofColor: '#f8fafc', label: '🍁 OTTAWA 8-BIT ARMORY', isShop: true },
        { x: 740, y: 245, w: 340, h: 200, color: '#94a3b8', roofColor: '#475569', label: 'CASTLE OF THE PRINCE OF CANADA' }
      ],
      npcs: [
        {
          id: 'npc_canada_shop', charId: 'canadian_prince', x: 320, y: 505, name: 'Royal Canadian Armorer',
          shopId: 'royal_canada_shop',
          lines: ["Armorer: Welcome to 8-Bit Canada, buddy! Everything up here renders in glorious retro pixels, guy! Buy our Royal 8-Bit Blade!"]
        },
        {
          id: 'npc_prince_canada', charId: 'canadian_prince', x: 910, y: 505, name: 'Prince of Canada',
          lines: [
            "Prince of Canada: As is tradition, buddy! The 8-Bit Dire Wolves & Barking Spiders stole the Royal Pudding Rune to the East! Slay them for South Park and Canada, guy!"
          ]
        }
      ],
      props: [
        { id: 'ca_flag', type: 'fast_travel', x: 590, y: 650, label: 'Timmy Express: 8-Bit Canada' },
        { id: 'ca_chest', type: 'chest', x: 1160, y: 475, gold: 130, scrap: 5, item: 'taco' },
        { id: 'ca_chin7', type: 'chinpokomon', name: 'Biebersaurus', x: 640, y: 410 }
      ],
      enemies: [
        {
          id: 'enc_dire_wolves', x: 1490, y: 780, patrolRange: 140, charId: 'dire_wolf', isBoss: true,
          label: '8-BIT ALPHA DIRE WOLF & BARKING SPIDERS',
          mainQuestAdvanceFrom: 3,
          roster: [
            { id: 'dire_wolf', name: 'Alpha Dire Wolf (Gives Dire AIDS)', hp: 275, atk: 31, col: 3, row: 1, isBoss: true },
            { id: 'barking_spider', name: 'Canadian Barking Spider A', hp: 145, atk: 27, col: 4, row: 0 },
            { id: 'barking_spider', name: 'Canadian Barking Spider B', hp: 145, atk: 27, col: 4, row: 2 }
          ],
          rewardGold: 210, rewardScrap: 6
        }
      ]
    }
  }
};

installContent(GAME_DB as unknown as Parameters<typeof installContent>[0]);
