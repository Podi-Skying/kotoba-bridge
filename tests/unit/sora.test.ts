import { describe, expect, it } from 'vitest'
import { SORA_LINES, SORA_POSE_FOR, SORA_POSES, soraLine } from '../../src/core/sora'

describe('そら先生 lines', () => {
  it('picks a line from the right set, within bounds', () => {
    expect(soraLine('correct', () => 0)).toBe(SORA_LINES.correct[0])
    expect(soraLine('wrong', () => 0.9999)).toBe(SORA_LINES.wrong.at(-1))
    expect(soraLine('reviewEmpty', () => 0.5)).toBe(SORA_LINES.reviewEmpty[0])
  })

  it('maps every moment to a known pose', () => {
    for (const pose of Object.values(SORA_POSE_FOR)) expect(SORA_POSES).toContain(pose)
  })

  it('keeps lines short for a speech bubble', () => {
    for (const lines of Object.values(SORA_LINES)) for (const l of lines) expect([...l].length).toBeLessThanOrEqual(24)
  })
})
