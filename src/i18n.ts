// UI chrome translations (EN / Hindi / Hinglish).
// Game questions ship in English in this release — translating content
// properly (not word-for-word UI) is tracked as a known limitation.

export type Lang = 'en' | 'hi' | 'hinglish';

const DICT: Record<string, Record<Lang, string>> = {
  tagline: {
    en: 'The multiplayer knowledge party game where odd answers win.',
    hi: 'मल्टीप्लेयर ज्ञान पार्टी गेम — जहाँ अलग जवाब जीतता है।',
    hinglish: 'Multiplayer knowledge party game — jahan alag jawab jeet-ta hai.',
  },
  playFriends: { en: 'Play with friends', hi: 'दोस्तों के साथ खेलें', hinglish: 'Doston ke saath khelo' },
  joinRoom: { en: 'Join a room', hi: 'रूम जॉइन करें', hinglish: 'Room join karo' },
  daily: { en: 'Daily game', hi: 'डेली गेम', hinglish: 'Daily game' },
  solo: { en: 'Solo practice', hi: 'सोलो प्रैक्टिस', hinglish: 'Solo practice' },
  quick: { en: 'Quick match', hi: 'क्विक मैच', hinglish: 'Quick match' },
  howto: { en: 'How to play', hi: 'कैसे खेलें', hinglish: 'Kaise khelein' },
  settings: { en: 'Settings', hi: 'सेटिंग्स', hinglish: 'Settings' },
  stats: { en: 'Statistics', hi: 'आँकड़े', hinglish: 'Statistics' },
  characters: { en: 'Characters', hi: 'कैरेक्टर', hinglish: 'Characters' },
  ready: { en: 'Ready', hi: 'तैयार', hinglish: 'Ready hoon' },
  notReady: { en: 'Not ready', hi: 'तैयार नहीं', hinglish: 'Abhi ready nahi' },
  start: { en: 'Pull the lever — start match', hi: 'लीवर खींचो — मैच शुरू', hinglish: 'Lever kheecho — match shuru' },
  copyInvite: { en: 'Copy invite link', hi: 'इनवाइट लिंक कॉपी करें', hinglish: 'Invite link copy karo' },
  roomCode: { en: 'Room code', hi: 'रूम कोड', hinglish: 'Room code' },
  submit: { en: 'Lock it in', hi: 'लॉक करो', hinglish: 'Lock kar do' },
  lockedIn: { en: 'Locked in', hi: 'लॉक हो गया', hinglish: 'Lock ho gaya' },
  waiting: { en: 'Waiting for everyone…', hi: 'सबका इंतज़ार हो रहा है…', hinglish: 'Sabka wait ho raha hai…' },
  rematch: { en: 'Rematch', hi: 'फिर खेलें', hinglish: 'Phir khelo' },
  backLobby: { en: 'Back to lobby', hi: 'लॉबी में वापस', hinglish: 'Lobby wapas' },
  leave: { en: 'Leave room', hi: 'रूम छोड़ें', hinglish: 'Room chhodo' },
  name: { en: 'Display name', hi: 'नाम', hinglish: 'Naam' },
  powerups: { en: 'Power-ups', hi: 'पावर-अप्स', hinglish: 'Power-ups' },
  round: { en: 'Round', hi: 'राउंड', hinglish: 'Round' },
  final: { en: 'FINAL ROUND — scores x2', hi: 'आखिरी राउंड — स्कोर x2', hinglish: 'Last round — score x2' },
  oddToday: { en: "Today's Odd Question", hi: 'आज का अजीब सवाल', hinglish: 'Aaj ka odd sawal' },
  oddSub: { en: 'One answer. No points — just curiosity. Tomorrow: how many said the same?', hi: 'एक जवाब। पॉइंट नहीं — बस जिज्ञासा। कल पता चलेगा कितनों ने वही कहा।', hinglish: 'Ek jawab. Points nahi — bas curiosity. Kal pata chalega kitno ne wahi kaha.' },
  streak: { en: 'day streak', hi: 'दिन की स्ट्रीक', hinglish: 'din ki streak' },
  bestStreak: { en: 'best', hi: 'बेस्ट', hinglish: 'best' },
  streakWarn: { en: 'Play one match today to keep your streak alive!', hi: 'आज एक मैच खेलो ताकि स्ट्रीक बनी रहे!', hinglish: 'Aaj ek match khelo taaki streak bani rahe!' },
  freezeReady: { en: 'Streak freeze ready', hi: 'स्ट्रीक फ़्रीज़ तैयार', hinglish: 'Streak freeze ready hai' },
  wanted: { en: 'WANTED', hi: 'वांटेड', hinglish: 'WANTED' },
  challenge: { en: 'Challenge', hi: 'चुनौती दो', hinglish: 'Challenge karo' },
  album: { en: 'Rare answer album', hi: 'दुर्लभ जवाब एल्बम', hinglish: 'Rare jawab album' },
  classifieds: { en: 'Open rooms (classifieds)', hi: 'खुले रूम', hinglish: 'Khule rooms' },
  headline: { en: 'Your last headline', hi: 'आपकी आखिरी सुर्ख़ी', hinglish: 'Tumhari last headline' },
  themeVote: { en: 'Vote next week\u2019s theme', hi: 'अगले हफ़्ते की थीम चुनो', hinglish: 'Agale hafte ki theme chuno' },
  voteFake: { en: 'Who is the Fake Friend?', hi: 'नकली दोस्त कौन है?', hinglish: 'Fake dost kaun hai?' },
  youFake: { en: 'You are the SECRET FAKE. Blend in!', hi: 'तुम गुप्त नकली हो। घुल-मिल जाओ!', hinglish: 'Tum secret fake ho. Blend in ho jao!' },
  giftTime: { en: 'Gift time! Give double points — or steal a rival\u2019s gift.', hi: 'गिफ़्ट का समय! डबल पॉइंट दो — या विरोधी का गिफ़्ट चुराओ।', hinglish: 'Gift time! Double points do — ya rival ka gift churao.' },
  giveGift: { en: 'Give \u00D72 points', hi: '2\u00D7 पॉइंट गिफ़्ट करो', hinglish: '2\u00D7 points gift karo' },
  stealGift: { en: 'Steal their gift', hi: 'उनका गिफ़्ट चुराओ', hinglish: 'Unka gift churao' },
  hotStreak: { en: 'Hot streak!', hi: 'हॉट स्ट्रीक!', hinglish: 'Hot streak!' },
  frozenYou: { en: 'Frozen by Santa!', hi: 'सांता ने जमा दिया!', hinglish: 'Santa ne freeze kar diya!' },
  publicRoom: { en: 'Public room (Quick Match can join)', hi: 'पब्लिक रूम', hinglish: 'Public room' },
  dailyTop5: { en: "Today's Daily Top 5", hi: 'आज के डेली टॉप 5', hinglish: 'Aaj ke daily top 5' },
  yourDailyBest: { en: 'Your daily best', hi: 'आपका डेली बेस्ट', hinglish: 'Tumhara daily best' },
  todayBoard: { en: 'Today on this server', hi: 'आज इस सर्वर पर', hinglish: 'Aaj is server par' },
  personalBests: { en: 'Personal Bests', hi: 'पर्सनल बेस्ट', hinglish: 'Personal bests' },
  viewAllBests: { en: 'View all bests', hi: 'सभी बेस्ट देखें', hinglish: 'Saare bests dekho' },
  weeklyRecap: { en: 'Weekly recap', hi: 'साप्ताहिक सारांश', hinglish: 'Weekly recap' },
  bestByMode: { en: 'Best score by mode', hi: 'मोड के हिसाब से बेस्ट स्कोर', hinglish: 'Mode-wise best score' },
  last30: { en: 'Score — last 30 days', hi: 'स्कोर — पिछले 30 दिन', hinglish: 'Score — pichhle 30 din' },
  fastestCorrect: { en: 'Fastest correct', hi: 'सबसे तेज़ सही जवाब', hinglish: 'Sabse tez sahi jawab' },
  recentForm: { en: 'Last 5 matches', hi: 'पिछले 5 मैच', hinglish: 'Pichhle 5 matches' },
  gamesLibrary: { en: 'Game Library', hi: 'गेम लाइब्रेरी', hinglish: 'Game library' },
  playSolo: { en: 'Play solo', hi: 'सोलो खेलें', hinglish: 'Solo khelo' },
  darkTheme: { en: 'Evening theme (dark paper)', hi: 'इवनिंग थीम (डार्क)', hinglish: 'Evening theme (dark)' },
};

export function t(lang: Lang | string | undefined, key: string): string {
  const l = (lang === 'hi' || lang === 'hinglish') ? lang : 'en';
  return DICT[key]?.[l] ?? DICT[key]?.en ?? key;
}

// Contextual microcopy (friendly version; can be switched off).
export const MICROCOPY = {
  loading: ['Locating your remaining brain cells.', 'Warming up the question machine…', 'Shuffling the odd answers…'],
  correct: ['Okay, professor.', 'Suspiciously intelligent.', 'That one even impressed us.', 'Bookmarked in the brain palace.'],
  wrong: ['Interesting theory.', 'A bold stance. Wrong, but bold.', 'The answer sends its regards.'],
  duplicate: ['Two minds. One brain cell.', 'Great minds think alike. Unfortunately for your score.', 'The hive mind strikes.'],
  lastSecond: ['That was unnecessarily dramatic.', 'Cutting it fine, legend.'],
  waiting: ['Someone is taking their sweet time.', 'Drumroll intensifies…', 'One brain is still buffering.'],
  winner: ['Unfortunately, you\u2019re a genius.', 'Somehow, scientifically, the smartest here.'],
  rematch: ['Settle this properly.', 'Run it back. Pride is on the line.'],
  unique: ['Beautifully alone. Nobody else said that.', 'Certified odd mind.'],
};
export const pickLine = (lines: string[]) => lines[Math.floor(Math.random() * lines.length)];
