// ── Boto atsakymai kovos pokalbyje (922) ────────────────────────────────────
// Botas niekada nepradeda pokalbio. Atsakymas parenkamas pagal žinutės temą, ta
// pati eilutė per kovą nekartojama, o po kelių atsakymų botas nutyla (kaip žmogus,
// kuris žaidžia). Eilutės – locales battle.botChat.<tema>, variantai atskirti „|“.

export type BotChatTopic = 'greet' | 'luck' | 'gg' | 'praise' | 'thanks' | 'lucky' | 'slow' | 'rude' | 'question' | 'laugh' | 'other'
export type BotChatState = { replies: number; used: string[] }

const MAX_REPLIES = 6

/** Be diakritikos ir skyrybos, kad „Sėkmės!“ = „sekmes“. */
const plain = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')

// Tvarka svarbi: konkretesnės temos pirma.
const RULES: [BotChatTopic, RegExp][] = [
  ['rude', /\b(noob|nub|trash|idiot|loser|stupid|suck|kvail|durn|debil|silpn|nemok)/],
  ['gg', /\b(gg|ggwp|wp|well played|good game|gerai suzaista|gera kova)\b/],
  ['luck', /\b(gl|glhf|hf|good luck|have fun|sekmes)\b/],
  ['thanks', /\b(aciu|dekui|dekoju|thanks|thx|ty|thank)\b/],
  ['lucky', /\b(luck|lucky|rng|pasisek|fartas|laime|zmk)/],
  ['slow', /\b(greiciau|lauk|miegi|hurry|slow|faster|waiting|afk|eik jau|nu davai|ilgai)/],
  ['praise', /\b(nice|great|wow|cool|geras|gerai|grazu|stipr|saunu|super|good)/],
  ['greet', /\b(labas|sveik|hello|hi|hey|yo|hei|laba|zdarov|alio)\b|\bsveik/],
  ['laugh', /(haha|hehe|lol|xd|:d|:\)|😂|😄|🤣)/],
  ['question', /\?|^(kas|kaip|kur|kada|kodel|ar|what|how|why|who|are|do)\b/],
]

export function botChatTopic(text: string): BotChatTopic {
  const s = plain(text)
  return RULES.find(([, re]) => re.test(s))?.[0] ?? 'other'
}

export function botReply(text: string, state: BotChatState, t: (key: string) => string, rnd: () => number = Math.random): { text: string; delayMs: number } | null {
  if (state.replies >= MAX_REPLIES) return null
  const topic = botChatTopic(text)
  // į nieko nesakančias žinutes žmogus dažnai neatsako (į pirmą – visada)
  if (topic === 'other' && state.replies > 0 && rnd() < 0.4) return null
  const lines = t('battle.botChat.' + topic).split('|').filter((l) => !state.used.includes(l))
  if (lines.length === 0) return null
  const line = lines[Math.floor(rnd() * lines.length)]
  state.replies++
  state.used.push(line)
  return { text: line, delayMs: 1600 + line.length * 70 + rnd() * 2200 }
}
