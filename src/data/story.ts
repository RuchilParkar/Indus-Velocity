import { StoryChapter, StoryDialogueLine } from '../types/game';

export const STORY_EPILOGUE: StoryDialogueLine[] = [
  {
    speaker: 'NR',
    expression: 'smiling',
    text: "They called him unbeatable. Nobody is unbeatable. They only haven't been beaten yet.",
  },
];

export const GHOST_EXTRA_WIN_LINE: StoryDialogueLine = {
  speaker: 'HADES',
  expression: 'half-smile',
  text: 'You were ahead of my ghost today. Noted.',
};

export const STORY_CHAPTERS: StoryChapter[] = [
  {
    id: 'ch-1-shakedown',
    chapterNumber: 1,
    title: 'Home Ground',
    subtitle: 'Buddh International Coast GP · India',
    rivalName: 'Hades Ghost (#13)',
    briefing:
      'One seat, one car, and zero sponsors. Prove Nr belongs on the grid in India by breaking into P2 or better.',
    radioQuote: 'Lights out soon. Stay calm.',
    trackId: 'indus-gp',
    laps: 2,
    difficulty: 'Rookie',
    aiCount: 3,
    timeOfDay: 'Morning',
    raceCategory: 'Grand Prix',
    startingTyre: 'Medium',
    targetPosition: 2,
    bonusRs: 45000,
    ghostPaceFactor: 0.78,
    introDialogue: [
      { speaker: 'NR', expression: 'determined', text: 'One seat. One car. No sponsors. This is all I have.' },
      { speaker: 'HADES', expression: 'cold', text: "A new name on the grid. Let's see if it lasts." },
      { speaker: 'NR', expression: 'determined', text: 'It will.' },
    ],
    radioLines: {
      start: 'Lights out soon. Stay calm.',
      rivalClose: 'Car behind. Hold your line.',
      finalLap: 'Last lap. Bring it home.',
    },
    winDialogue: [
      { speaker: 'NR', expression: 'smiling', text: 'That is a start.' },
      { speaker: 'HADES', expression: 'calm', text: "You finished. Most don't. Keep going." },
    ],
    failDialogue: [{ speaker: 'NR', expression: 'determined', text: 'Not good enough. Again.' }],
  },
  {
    id: 'ch-2-marina',
    chapterNumber: 2,
    title: 'Night Lessons',
    subtitle: 'Tokyo Wangan Night GP · Tokyo',
    rivalName: 'Hades Ghost (#13)',
    briefing:
      'Under the dark neon towers of Tokyo, walls punish hesitation. Thread the night circuit and finish P3 or better.',
    radioQuote: 'Night race. Trust your braking points.',
    trackId: 'lahore-marina',
    laps: 3,
    difficulty: 'Pro',
    aiCount: 5,
    timeOfDay: 'Evening',
    raceCategory: 'Grand Prix',
    startingTyre: 'Medium',
    targetPosition: 3,
    bonusRs: 75000,
    ghostPaceFactor: 0.87,
    introDialogue: [
      { speaker: 'NR', expression: 'neutral', text: 'Tokyo. Tight, dark, no room for mistakes.' },
      { speaker: 'HADES', expression: 'cold', text: 'Learn the circuit. The wall teaches faster than I do.' },
      { speaker: 'NR', expression: 'determined', text: "Then I'll learn faster." },
    ],
    radioLines: {
      start: 'Night race. Trust your braking points.',
      rivalClose: "Black car in your mirrors. Don't panic.",
      finalLap: "Don't lift. Finish this.",
    },
    winDialogue: [
      { speaker: 'NR', expression: 'smiling', text: "I kept my nerve. That's half of racing." },
      { speaker: 'HADES', expression: 'calm', text: 'Better. But it is still only half.' },
    ],
    failDialogue: [{ speaker: 'NR', expression: 'determined', text: "The wall won tonight. It won't again." }],
  },
  {
    id: 'ch-3-ridge',
    chapterNumber: 3,
    title: 'Fire and Pressure',
    subtitle: 'Monza Autodromo GP · Italy',
    rivalName: 'Hades Ghost (#13)',
    briefing:
      'No spare parts remain in the garage. Manage fuel and tyre wear under Real Race rules at Italy’s high-speed circuit for P2 or better.',
    radioQuote: 'No spares. Drive smooth.',
    trackId: 'himalayan-ridge',
    laps: 4,
    difficulty: 'Pro',
    aiCount: 5,
    timeOfDay: 'Morning',
    raceCategory: 'Real Race',
    startingTyre: 'Medium',
    targetPosition: 2,
    bonusRs: 120000,
    ghostPaceFactor: 0.91,
    introDialogue: [
      {
        speaker: 'NR',
        expression: 'neutral',
        text: 'The budget was cut again. No spare parts. If it breaks, I drive around it.',
      },
      { speaker: 'HADES', expression: 'cold', text: 'Pressure shows who a driver really is.' },
      { speaker: 'NR', expression: 'determined', text: 'Then watch.' },
    ],
    radioLines: {
      start: 'No spares. Drive smooth.',
      rivalClose: 'Gap is closing. Defend smart.',
      finalLap: 'The car is holding. Keep it together.',
    },
    winDialogue: [
      { speaker: 'NR', expression: 'smiling', text: 'They said this season was impossible.' },
      { speaker: 'HADES', expression: 'half-smile', text: 'You are no longer a surprise. You are a threat.' },
    ],
    failDialogue: [{ speaker: 'NR', expression: 'determined', text: "The car gave out. I'll fix it and come back." }],
  },
  {
    id: 'ch-4-gwadar',
    chapterNumber: 4,
    title: 'Narrow Streets',
    subtitle: 'Circuit de Monaco GP · Monaco',
    rivalName: 'Hades Ghost (#13)',
    briefing:
      'Every metre in Monaco has a price. Manage Real Race pit strategy along the harbour walls and claim P1.',
    radioQuote: 'No margin for mistakes. Stay precise.',
    trackId: 'gwadar-cliffs',
    laps: 4,
    difficulty: 'Ace',
    aiCount: 7,
    timeOfDay: 'Afternoon',
    raceCategory: 'Real Race',
    startingTyre: 'Soft',
    targetPosition: 1,
    bonusRs: 200000,
    ghostPaceFactor: 0.96,
    introDialogue: [
      { speaker: 'NR', expression: 'determined', text: 'Monaco. Every metre has a price.' },
      { speaker: 'HADES', expression: 'cold', text: "The walls don't care who you are. Neither do I." },
      { speaker: 'NR', expression: 'determined', text: "I'm not here to be cared about." },
    ],
    radioLines: {
      start: 'No margin for mistakes. Stay precise.',
      rivalClose: 'Walls on both sides. Be patient.',
      finalLap: "Hold your nerve. Don't touch the barriers.",
    },
    winDialogue: [
      { speaker: 'NR', expression: 'smiling', text: 'I stayed close to him on the hardest circuit there is.' },
      { speaker: 'HADES', expression: 'calm', text: 'You can race. Now prove you can beat me.' },
    ],
    failDialogue: [
      { speaker: 'NR', expression: 'neutral', text: "Monaco punishes everyone. Next time, it won't punish me." },
    ],
  },
  {
    id: 'ch-5-challenge',
    chapterNumber: 5,
    title: 'The Challenge',
    subtitle: 'Silverstone National GP · UK',
    rivalName: 'Hades Ghost (#13)',
    briefing:
      'Hades puts everything on the line. Win at Silverstone’s fast parkland sweeps to earn a head-to-head finale.',
    radioQuote: 'Everything rides on this race.',
    trackId: 'islamabad-margalla',
    laps: 4,
    difficulty: 'Ace',
    aiCount: 7,
    timeOfDay: 'Afternoon',
    raceCategory: 'Grand Prix',
    startingTyre: 'Soft',
    targetPosition: 1,
    bonusRs: 450000,
    ghostPaceFactor: 1.0,
    introDialogue: [
      { speaker: 'HADES', expression: 'cold', text: 'Win this race and I will race you for everything.' },
      { speaker: 'NR', expression: 'determined', text: "I don't need a favour. I need a grid." },
      { speaker: 'HADES', expression: 'calm', text: 'Then earn it.' },
    ],
    radioLines: {
      start: 'Everything rides on this race.',
      rivalClose: 'They are pushing hard. Stay ahead.',
      finalLap: 'One lap to earn the challenge. Go.',
    },
    winDialogue: [
      { speaker: 'NR', expression: 'smiling', text: 'I earned it.' },
      { speaker: 'HADES', expression: 'half-smile', text: 'Abu Dhabi. Bring everything.' },
    ],
    failDialogue: [{ speaker: 'NR', expression: 'determined', text: "The challenge slipped away. I'll take it back." }],
  },
  {
    id: 'ch-6-finale',
    chapterNumber: 6,
    title: 'Underworld Finale',
    subtitle: 'Yas Desert Speedring · Abu Dhabi',
    rivalName: 'Hades (#13 · Hades Underworld GT)',
    briefing:
      'Extreme pace in the Abu Dhabi dusk against the undefeated black-and-ember Hades Underworld GT. Take P1 to win the championship and unlock Hades’ car.',
    radioQuote: 'This is the one. Stay focused.',
    trackId: 'thar-speedring',
    laps: 5,
    difficulty: 'Extreme',
    aiCount: 7,
    timeOfDay: 'Evening',
    raceCategory: 'Grand Prix',
    startingTyre: 'Soft',
    targetPosition: 1,
    bonusRs: 750000,
    ghostPaceFactor: 1.08,
    unlocksCarId: 'hades-underworld-gt',
    introDialogue: [
      { speaker: 'NR', expression: 'determined', text: 'The black car with the ember glow. Nobody has beaten it.' },
      { speaker: 'HADES', expression: 'calm', text: 'You have come a long way. Show me whether you deserve to stay.' },
      { speaker: 'NR', expression: 'determined', text: "I didn't come this far to stay behind you." },
    ],
    radioLines: {
      start: 'This is the one. Stay focused.',
      rivalClose: "Hades is on your tail. Don't give him an opening.",
      finalLap: 'Last lap. Leave nothing out there.',
    },
    winDialogue: [
      { speaker: 'HADES', expression: 'half-smile', text: 'Impressive. You beat me fairly. The car is yours.' },
      { speaker: 'NR', expression: 'smiling', text: "I didn't want the car. I wanted the win." },
      { speaker: 'NR', expression: 'smiling', text: 'Now I have both.' },
    ],
    failDialogue: [
      { speaker: 'HADES', expression: 'cold', text: 'Not yet. Come back when you are ready.' },
      { speaker: 'NR', expression: 'determined', text: 'I will.' },
    ],
  },
];

export function getStoryChapterById(id: string): StoryChapter | undefined {
  return STORY_CHAPTERS.find((c) => c.id === id);
}
