import { describe, it, expect } from 'vitest'
import { botChatTopic, botReply, type BotChatState } from '@/lib/game/botChat'
import { RANKED_BOTS, CLASSIC_BOTS } from '@/lib/ranked/bots'
import lt from '@/locales/lt/battle.json'
import en from '@/locales/en/battle.json'

const T = (l: typeof lt) => (k: string) => (l.botChat as Record<string, string>)[k.split('.').pop()!]

describe('boto pokalbis', () => {
  it.each([
    ['Labas!', 'greet'], ['sveikas', 'greet'], ['Sėkmės', 'luck'], ['gl hf', 'luck'], ['gg wp', 'gg'], ['ačiū', 'thanks'],
    ['tau tik pasisekė', 'lucky'], ['greičiau', 'slow'], ['ar tu miegi?', 'slow'], ['nice', 'praise'], ['kaip sekasi?', 'question'],
    ['noob', 'rude'], ['haha', 'laugh'], ['which deck?', 'question'], ['kas čia per kaladė?', 'question'], ['hmm', 'other'],
  ])('%s → %s', (msg, topic) => expect(botChatTopic(msg)).toBe(topic))
  it('nesikartoja ir nutyla', () => {
    const s: BotChatState = { replies: 0, used: [] }
    const out = ['labas', 'gl', 'gg', 'nice', 'kas?', 'haha', 'labas', 'gl'].map((m) => botReply(m, s, T(lt), () => 0.5)?.text)
    const said = out.filter(Boolean)
    expect(said).toHaveLength(6)
    expect(new Set(said).size).toBe(6)
  })
  it('abi kalbos turi tas pačias temas', () => expect(Object.keys(en.botChat)).toEqual(Object.keys(lt.botChat)))
})

describe('reitingo botai', () => {
  it('po 20 formatui, vardai ir slug skirtingi, avatarai tope nesikartoja', () => {
    const all = [...RANKED_BOTS, ...CLASSIC_BOTS]
    expect([RANKED_BOTS.length, CLASSIC_BOTS.length]).toEqual([20, 20])
    expect(new Set(all.map((b) => b.slug)).size).toBe(40)
    expect(new Set(all.map((b) => b.name.toLowerCase())).size).toBe(40)
    for (const l of [RANKED_BOTS, CLASSIC_BOTS]) expect(new Set(l.map((b) => b.avatar)).size).toBe(20)
  })
})
