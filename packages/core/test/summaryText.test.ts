import { describe, expect, it } from 'vitest';
import { detectionSummary, R1_SUMMARIES } from '../src/summaryText.js';

const r = (rule: 'R1' | 'R2' | 'R3' | 'R4', summary: string) => ({ rule, summary });

describe('detectionSummary', () => {
  it('leaves English as stored', () => {
    expect(detectionSummary(r('R1', R1_SUMMARIES.en.chest_pain), 'en')).toBe(R1_SUMMARIES.en.chest_pain);
  });

  it('gives every emergency category in Japanese', () => {
    for (const [k, en] of Object.entries(R1_SUMMARIES.en)) {
      expect(detectionSummary(r('R1', en), 'ja')).toBe(R1_SUMMARIES.ja[k as keyof typeof R1_SUMMARIES.ja]);
    }
  });

  it('keeps the symptom the agent reported', () => {
    expect(detectionSummary(r('R1', 'Reported a possible emergency during the call (めまい)'), 'ja')).toBe('通話中に緊急の可能性がある訴えがあった（めまい）');
    expect(detectionSummary(r('R1', 'Possible emergency found when reviewing the call'), 'ja')).toBe('通話の確認で緊急の可能性が見つかった');
  });

  it('reads eating and drinking with their days', () => {
    expect(detectionSummary(r('R2', 'Has not been eating enough for 2 days'), 'ja')).toBe('2 日間、食事が十分にとれていない');
    expect(detectionSummary(r('R2', 'Has not been eating enough for 3 days and has not been drinking enough'), 'ja')).toBe(
      '3 日間、食事が十分にとれていない。水分が十分にとれていない',
    );
  });

  it('rebuilds a speech change from the features that moved', () => {
    const d = {
      rule: 'R3' as const,
      summary: 'Response time is longer than usual; getting worse over recent calls',
      trend: 'worsening' as const,
      speechChange: { callId: 'c1', contributors: [{ feature: 'responseLatencyMs' as const, adverseZ: 2.5, value: 1, mean: 1, std: 1 }] },
    };
    expect(detectionSummary(d as never, 'ja')).toBe('応答までの時間が平常時より延びている。直近の通話でさらに強まっている');
  });

  it('counts repeated silences', () => {
    expect(detectionSummary(r('R4', 'Answered the call but never spoke, through the greeting and two prompts. This has happened on 3 recent calls.'), 'ja')).toBe(
      '電話には出たものの、あいさつと 2 回の呼びかけの間、一度も話しませんでした。最近の通話で 3 回続いています。',
    );
  });

  it('shows words no rule wrote as they were stored', () => {
    expect(detectionSummary(r('R3', 'Taking longer to answer than their usual pattern.'), 'ja')).toBe('Taking longer to answer than their usual pattern.');
  });
});
