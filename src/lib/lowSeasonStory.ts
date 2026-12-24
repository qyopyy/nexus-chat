/**
 * Low Season — Episode 1: "First Frost". An original story.
 *
 * Noor Ellison, 17, works the closing shift at a record shop in Alder Cove,
 * a lakeside town emptying out after summer. Cass Vale — her best friend
 * since they were nine, and a stranger since a fight in August — texts for
 * the first time in two months: the old Gull Pavilion, their childhood
 * hideout, is being demolished. Tonight is the last night it stands.
 *
 * Every name, line and scene here is original to Nexus.
 */
import type { JournalEntry, StoryScene } from "./lowSeason";

export const START_SCENE = "coldopen";
export const EPISODE_TITLE = "Episode 1 · First Frost";
export const GAME_TITLE = "Low Season";

export const SNAPSHOT_TOTAL = 3;

export const JOURNAL: Record<string, JournalEntry> = {
  "j-start": {
    id: "j-start",
    title: "October, the quiet month",
    body: "The tourists left three weeks ago and took the noise with them. Alder Cove in October is just us locals, the gulls, and the lake getting ready to freeze. I like it better this way. Don't tell anyone.",
  },
  "snap-fountain": {
    id: "snap-fountain",
    title: "Snapshot — the drained fountain",
    body: "They drain the fountain every October. Cass used to swear there was a fortune in coins at the bottom. There is. It's just all in pennies, and it's hers now, I guess.",
  },
  "snap-initials": {
    id: "snap-initials",
    title: "Snapshot — the beam",
    body: "N + C, carved with a compass in the summer we were eleven. The wood's swollen and the letters have gone soft, but they're still there. Some things the weather doesn't get.",
  },
  "snap-lighthouse": {
    id: "snap-lighthouse",
    title: "Snapshot — the light",
    body: "From the pavilion roof you can see the lighthouse on Gull Rock. Three seconds on, three seconds off. Cass used to say it was the town breathing in its sleep.",
  },
  "j-august": {
    id: "j-august",
    title: "What I never said about August",
    body: "The night of Cass's gig — the big one, the one with the scout — I wasn't at the lake house party. I was in the county hospital, holding my dad's hand while they told us about his heart. I never told her. Pride is a stupid, expensive thing.",
  },
  "j-dev": {
    id: "j-dev",
    title: "Dev",
    body: "Dev Anand has had the pavilion keys since he was fourteen and a grudge against sentimentality since birth. Underneath it: he carved half the initials on that beam himself. Everybody in this town is softer than they act.",
  },
  "j-dawn": {
    id: "j-dawn",
    title: "The long way home",
    body: "We didn't save the pavilion. Maybe nothing could. But the lights burned one more night, and Cass laughed like August never happened, and some things you don't save — you just refuse to lose them twice.",
  },
  "j-tide": {
    id: "j-tide",
    title: "What the tide left",
    body: "We said the honest things too late and the kind things not at all. She left me the mixtape. Side A is all the songs we never got to argue about. I'll listen to it. That's not nothing. It's not enough, but it's not nothing.",
  },
};

const N = (text: string) => ({ who: "Noor", text });
const C = (text: string) => ({ who: "Cass", text });
const D = (text: string) => ({ who: "Dev", text });
const V = (text: string) => ({ text }); // narration

export const SCENES: Record<string, StoryScene> = {
  coldopen: {
    id: "coldopen",
    title: "The closing shift",
    art: "recordshop",
    next: "street",
    steps: [
      { kind: "line", ...V("Alder Cove, late October. The lake is the colour of old slate and the summer people are gone.") },
      { kind: "line", ...N("Closing time at Vinyl Rest. Just me, the returns bin, and forty years of other people's record collections."), effects: { journal: ["j-start"] } },
      { kind: "line", ...V("Your phone buzzes. A name you haven't seen on this screen in two months.") },
      { kind: "line", ...C("— pavilion. tonight. bring the camera. don't be weird about it —") },
      { kind: "line", ...N("Cass Vale. Best friend since we were nine years old. Stranger since August.") },
      {
        kind: "choice",
        id: "reply",
        prompt: "Two months of silence. What do you send back?",
        options: [
          {
            text: "“On my way. Kettle on.”",
            hint: "Warm. Like nothing happened.",
            effects: { bond: 1, set: { replyTone: "warm" }, remember: "You answered Cass like no time had passed." },
            lines: [N("My thumbs typed it before my brain could vote. Kettle on. God. Like it's June.")],
          },
          {
            text: "“Okay.”",
            hint: "One word. A locked door with the light on.",
            effects: { set: { replyTone: "guarded" } },
            lines: [N("Okay. Two letters and a full stop doing a lot of heavy lifting.")],
          },
          {
            text: "Don't reply. Just go.",
            hint: "Some things you say with your feet.",
            effects: { bond: -1, set: { replyTone: "silent" } },
            lines: [N("I lock up without answering. If I'm going, I'll go. She'll see me or she won't.")],
          },
        ],
      },
      { kind: "line", ...V("You take the long way down Harbour Street, past the shuttered ice-cream stand and the boats hauled out for winter.") },
    ],
  },

  street: {
    id: "street",
    title: "Harbour Street",
    art: "street",
    next: "gate",
    steps: [
      { kind: "line", ...N("The fairground's dark. Ferris wheel parked against the sky like it fell asleep mid-sentence.") },
      { kind: "snapshot", id: "fountain", label: "The drained fountain", caption: "They drain it every October. Cass swore there was a fortune in it." },
      {
        kind: "choice",
        id: "route",
        prompt: "The pavilion is at the end of the pier. Two ways there.",
        options: [
          {
            text: "Cut through the fairground",
            hint: "Dark, muddy, fast. All our old shortcuts.",
            effects: { set: { route: "shortcut" } },
            lines: [
              N("Over the turnstile, through the ghost of the dodgems. My shoes are ruined. Worth it."),
              V("The pavilion windows glow faintly ahead — battery string-lights. She's already here."),
            ],
          },
          {
            text: "Take the boardwalk",
            hint: "Slow. Time to think. Time to chicken out.",
            effects: { set: { route: "longway" }, journal: [] },
            lines: [
              N("The boardwalk way. Every plank a small decision not to turn around."),
              V("The pavilion windows glow faintly ahead — battery string-lights. She's already here."),
            ],
          },
        ],
      },
    ],
  },

  gate: {
    id: "gate",
    title: "The Gull Pavilion",
    art: "gate",
    next: "inside",
    steps: [
      { kind: "line", ...V("The Gull Pavilion, 1911. Ballroom, cinema, roller disco, and — for two girls with a stolen key — the centre of the known universe.") },
      { kind: "line", ...V("A new sign on the fence: NOTICE OF DEMOLITION. And a padlock that wasn't here in summer.") },
      { kind: "line", ...C("You're late. You're never late. It's genuinely your worst quality — oh. Hi.") },
      { kind: "line", ...N("She's sitting on the fence like she owns the skyline. Same jacket. New haircut. Two months, and my chest does something stupid.") },
      {
        kind: "choice",
        id: "gate-hinge",
        hinge: true,
        prompt: "The gate is locked. Cass is already inside.",
        options: [
          {
            text: "Climb the fence",
            hint: "You've done it a hundred times. Just not in two months.",
            flash: "— a flash: tearing fabric, Cass laughing so hard she can't hold the light steady —",
            effects: { bond: 1, set: { gate: "climbed" } },
            lines: [
              N("Up and over. My coat catches. It always catches. Cass is laughing before my feet touch down."),
              C("There she is. Graceful as a falling wardrobe."),
            ],
          },
          {
            text: "Call out — ask her to open up",
            hint: "Civilised. Distant. Safe.",
            flash: "— a flash: her face through the fence wire, deciding something about you —",
            effects: { set: { gate: "asked" } },
            lines: [
              C("…Wow. Okay. The lady requests an audience."),
              N("She unlocks it slowly, like the padlock's the only thing here that's allowed to take its time."),
            ],
          },
          {
            text: "Turn back",
            hint: "Two months was working. Wasn't it?",
            flash: "— a flash: the walk home, the phone that doesn't ring, all winter —",
            effects: { bond: -1, set: { gate: "turned" }, remember: "You almost left. Cass saw you almost leave." },
            lines: [
              N("Three steps back toward the boardwalk. That's all I manage."),
              C("Noor Ellison. If you walk home now I will haunt your record shop. Get in here."),
              N("…She used my full name. I climb the fence."),
            ],
          },
        ],
      },
    ],
  },

  inside: {
    id: "inside",
    title: "Inside",
    art: "pavilion",
    next: "jukebox",
    steps: [
      { kind: "line", ...V("Inside smells of salt, dust and hot dust — the heaters haven't run since September. Cass has strung battery lights along the beams.") },
      { kind: "line", ...C("Demolition's Monday. Dad heard it at the council. A car park, Noor. A car park with a plaque.") },
      { kind: "line", ...N("Forty years of first dances and it's worth a plaque.") },
      { kind: "snapshot", id: "initials", label: "The carved beam", caption: "N + C, cut with a compass, summer we were eleven." },
      {
        kind: "choice",
        id: "inside-ask",
        prompt: "Two months to catch up on. Where do you start?",
        options: [
          {
            text: "Ask about the band",
            hint: "Safe ground. Her ground.",
            effects: { bond: 1, set: { asked: "band" } },
            lines: [
              C("The band? …We lost the drummer to a gap year and the set list to an argument about tambourines. So. Thriving."),
              N("She says it like a joke and holds it like a bruise."),
            ],
          },
          {
            text: "Ask about her mum",
            hint: "The thing nobody in this town says out loud.",
            effects: { bond: 1, set: { asked: "mum" }, remember: "You asked about her mum. Nobody asks about her mum." },
            lines: [
              C("…She's in Kestrel now. Sends postcards of places she's never been. It's fine. It's — thanks. For asking. Nobody does."),
            ],
          },
          {
            text: "Stay quiet. Help with the lights.",
            hint: "Some conversations happen with your hands.",
            effects: { set: { asked: "quiet" } },
            lines: [
              N("I hold the string while she ties it. The quiet isn't empty. It's just full of things with no handles."),
            ],
          },
        ],
      },
      { kind: "line", ...C("Come on. There's something in the back room. It still works. Probably. Don't touch anything that hums.") },
    ],
  },

  jukebox: {
    id: "jukebox",
    title: "The back room",
    art: "jukebox",
    next: "roof",
    steps: [
      { kind: "line", ...V("The old jukebox stands in the back room like a retired lighthouse — chrome, glass, and a hundred songs nobody under fifty chose.") },
      { kind: "line", ...C("It ate a coin in 2019 and never gave the song. Tonight we settle the debt.") },
      { kind: "line", ...V("It plays — crackling, enormous — a waltz older than the town's streetlights. Cass holds out a hand, ironic as a shield.") },
      {
        kind: "choice",
        id: "dance",
        prompt: "She's waiting. The waltz is not.",
        options: [
          {
            text: "Take her hand",
            hint: "You are a terrible dancer. She knows. She asked anyway.",
            effects: { bond: 1, set: { danced: true }, remember: "You danced to a dead jukebox in a condemned ballroom." },
            lines: [
              N("I step on her foot inside four seconds. A personal best."),
              C("And they said romance was demolished."),
            ],
          },
          {
            text: "Decline — fix the speaker instead",
            hint: "Love expressed as maintenance.",
            effects: { set: { danced: false } },
            lines: [
              N("The left speaker's rattling. I fix it with a coaster and spite. Cass watches like I've performed surgery."),
              C("You and machines. Honestly. It's your love language."),
            ],
          },
        ],
      },
      { kind: "line", ...C("Roof. Now. Before I lose my nerve and become sensible.") },
    ],
  },

  roof: {
    id: "roof",
    title: "The roof",
    art: "roof",
    next: "dev",
    steps: [
      { kind: "snapshot", id: "lighthouse", label: "The lighthouse, from the roof", caption: "Three seconds on, three seconds off. The town breathing in its sleep." },
      { kind: "line", ...V("The whole town below: harbour lights, the dark lake, one train crossing the causeway like a slow comet.") },
      { kind: "line", ...C("So. August.") },
      { kind: "line", ...N("There it is. The word we've both been carrying up the stairs.") },
      { kind: "line", ...C("The Kestrel gig. The scout from Harbour Records. The biggest night of my life, Noor. And my best friend — the one person — didn't come.") },
      {
        kind: "choice",
        id: "august-hinge",
        hinge: true,
        prompt: "You know where you were that night. She doesn't.",
        options: [
          {
            text: "Tell her the truth — the hospital, your dad, all of it",
            hint: "The thing pride has been charging you interest on.",
            flash: "— a flash: Cass's hand over her mouth, the roof, the rain starting —",
            effects: { bond: 2, set: { august: "truth" }, journal: ["j-august"], remember: "You told Cass the truth about August." },
            lines: [
              N("So I tell her. The call from the hospital. Dad's heart. The waiting room chairs. Why I couldn't say it after — because then it would be a reason, and I wanted… I don't know what I wanted."),
              C("…You absolute — Noor. You should have told me. I would have burned the gig down and driven you there myself."),
              N("I know. That's why. That's the whole stupid reason."),
              C("…Okay. Okay. We're idiots. Both. Certified."),
            ],
          },
          {
            text: "Deflect — “It's not that simple, Cass.”",
            hint: "True. And a wall.",
            flash: "— a flash: a door closing politely, forever —",
            effects: { bond: -1, set: { august: "deflected" } },
            lines: [
              C("“Not that simple.” Right. Thanks for clearing that up."),
              N("The lighthouse does its three seconds on, three seconds off. Neither of us says the next thing."),
            ],
          },
          {
            text: "Push back — “You never asked where I was.”",
            hint: "Also true. Also a match near petrol.",
            flash: "— a flash: raised voices on a roof, a friendship going over the edge in real time —",
            effects: { bond: -2, set: { august: "fought" }, remember: "On the roof, you chose the fight over the truth." },
            lines: [
              C("I shouldn't have to ask! That's what the word 'friend' is FOR —"),
              N("Two months of silence, and we pick it up exactly where we dropped it. Some skills you don't lose."),
            ],
          },
        ],
      },
      { kind: "line", ...V("Below, a torch beam sweeps the fence line. A key turns in the pavilion door.") },
      { kind: "line", ...C("…That's Dev. Nobody else has keys. Down. Quietly. Or loudly — dealer's choice, apparently everything tonight is.") },
    ],
  },

  dev: {
    id: "dev",
    title: "The caretaker's son",
    art: "gate",
    steps: [
      { kind: "line", ...D("Evening, ladies. Lovely night for trespassing in a condemned building."), effects: { journal: ["j-dev"] } },
      { kind: "line", ...N("Dev Anand. Caretaker's son, keeper of keys, allergic — allegedly — to sentiment.") },
      { kind: "line", ...D("Demolition moved up. Dawn, not Monday. The crew likes an early start. So whatever this is — it's the last night, and it's nearly over.") },
      {
        kind: "choice",
        id: "dev-choice",
        prompt: "Dawn. Hours, not days. What do you do?",
        options: [
          {
            text: "Bargain — offer the record shop's Saturday crew to help him clear the hall",
            hint: "Dev respects a trade more than a plea.",
            effects: { bond: 1, set: { devDeal: "bargain" } },
            lines: [
              D("…Four Saturdays of shelving with your shop's crew, and I “forget” to lock the side door until six a.m.?"),
              N("Done. Shake on it before he remembers he's respectable."),
            ],
          },
          {
            text: "Plead — tell him what this place is",
            hint: "Honest. Risky. He's heard it all summer.",
            effects: { set: { devDeal: "pleaded" } },
            lines: [
              D("Everyone in this town has a pavilion story, Noor. That's the problem. It's load-bearing nostalgia and the roof still leaks."),
              N("He says it like a no. But he hasn't walked us out. Yet."),
            ],
          },
          {
            text: "Let Cass talk",
            hint: "Cass could negotiate with weather.",
            effects: { bond: 1, set: { devDeal: "cass" } },
            lines: [
              C("Dev. Sweetheart. You carved 'D + L' on that beam in Year Nine. If this place goes, it goes with evidence."),
              D("…That was a different Dev. — Fine. FINE. Side door stays open till six. If anyone asks, I know nothing, I saw nothing, I am a simple lock enthusiast."),
            ],
          },
        ],
      },
      { kind: "line", ...V("Dev pockets his torch and goes to be somewhere else, loudly, on purpose. The string-lights hum. The night holds its breath.") },
      { kind: "branch", bondAtLeast: 3, to: "lights", elseTo: "goodbye" },
    ],
  },

  lights: {
    id: "lights",
    title: "One more night",
    art: "pavilion",
    next: "endingdawn",
    steps: [
      { kind: "line", ...C("Then we do it properly. All the lights. The sign. The whole ridiculous, beautiful fire hazard.") },
      { kind: "line", ...V("You rig every string of lights the pavilion has left. The ballroom glows like the inside of a lantern; the lake takes the reflection and doubles it.") },
      { kind: "line", ...C("Noor. Whatever happens Monday — dawn, whenever — I need you to know I didn't text because of the building.") },
      { kind: "line", ...N("The building's just the excuse with good lighting.") },
      { kind: "line", ...C("The building's just the excuse with good lighting.") },
      {
        kind: "choice",
        id: "final-photo",
        prompt: "The camera's in your bag. The lights won't burn forever.",
        options: [
          {
            text: "Take the photo — both of you, timer on, under the sign",
            hint: "Proof. For whichever of you forgets first.",
            effects: { snapshot: "signphoto", remember: "You took the photo under the pavilion sign." },
            lines: [V("Ten seconds on the timer. You make it in seven. The flash goes off on two girls laughing in the wreckage of their favourite place on Earth.")],
          },
          {
            text: "Leave the camera. Just be in it.",
            hint: "Some nights aren't for keeping. They're for having.",
            effects: { remember: "You left the camera in your bag and just had the night." },
            lines: [V("No photo. Just the light, and the lake, and the two of you — unrecorded and entirely real.")],
          },
        ],
      },
    ],
  },

  endingdawn: {
    id: "endingdawn",
    title: "Ending — The Long Way Home",
    art: "dawn",
    ending: "dawn",
    steps: [
      { kind: "line", ...V("Dawn comes up grey and gold. The crew's trucks are already on the coast road."), effects: { journal: ["j-dawn"] } },
      { kind: "line", ...C("Same time next disaster?") },
      { kind: "line", ...N("Wouldn't miss it. — Cass. I mean that as a policy now. In writing, if you want.") },
      { kind: "line", ...C("I want it tattooed. Come on. Kettle's on at mine.") },
      { kind: "line", ...V("LOW SEASON — Episode 1 ends. Episode 2, “Thaw”, is in the works.") },
    ],
  },

  goodbye: {
    id: "goodbye",
    title: "The gate, again",
    art: "gate",
    next: "endingtide",
    steps: [
      { kind: "line", ...V("Dev locks the side door at six, gentle about it, which is somehow worse. The night drains out of the place like water from the fountain.") },
      { kind: "line", ...C("So that's it, then.") },
      { kind: "line", ...N("Cass.") },
      { kind: "line", ...C("I made you something. In August. Before. — It's the mixtape. The one we never finished. Side A's done. Side B's… yours, if you ever want it.") },
      {
        kind: "choice",
        id: "mixtape",
        prompt: "She holds it out. Ninety minutes of everything unsaid.",
        options: [
          {
            text: "Take it",
            hint: "A door, left on the latch.",
            effects: { set: { mixtape: true }, remember: "You took the mixtape." },
            lines: [N("The plastic's warm from her pocket. Ninety minutes of everything we didn't say, in her handwriting.")],
          },
          {
            text: "Give her back the spare key instead",
            hint: "An exchange. Not an ending. Not quite.",
            effects: { set: { mixtape: false }, remember: "You gave back the pavilion key." },
            lines: [
              N("I press the old spare key into her hand and close her fingers over it."),
              C("…You kept this? Two months, and you kept this. — Okay. Okay, Noor."),
            ],
          },
        ],
      },
    ],
  },

  endingtide: {
    id: "endingtide",
    title: "Ending — What the Tide Left",
    art: "dawn",
    ending: "tide",
    steps: [
      { kind: "line", ...V("You walk home on opposite sides of Harbour Street, the way you did when you were nine and furious about nothing."), effects: { journal: ["j-tide"] } },
      { kind: "line", ...N("The pavilion comes down on schedule. Some things you don't save. Some things you just… carry better, next time.") },
      { kind: "line", ...V("LOW SEASON — Episode 1 ends. Episode 2, “Thaw”, is in the works. (A warmer road exists. The story remembers another way through.)") },
    ],
  },
};
