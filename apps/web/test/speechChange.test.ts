import { describe, expect, it } from 'vitest';
import { answerTimeChange, describeChange } from '../src/speech';

describe('F02 change markers', () => {
  it('marks a slower answer as a concern, with the direction and how much', () => {
    expect(describeChange({ feature: 'responseLatencyMs', baselineMean: 1200, recentMean: 2400 })).toEqual({
      tone: 'concern',
      arrow: '↑',
      words: 'slower than usual',
      percent: '+100%',
    });
  });

  it('reads the direction per measure: less varied words are a concern, more varied are not', () => {
    expect(describeChange({ feature: 'lexicalDiversity', baselineMean: 0.7, recentMean: 0.5 })).toMatchObject({
      tone: 'concern',
      arrow: '↓',
      words: 'less varied than usual',
      percent: '−29%',
    });
    expect(describeChange({ feature: 'lexicalDiversity', baselineMean: 0.5, recentMean: 0.7 })).toMatchObject({ tone: 'better', arrow: '↑' });
    expect(describeChange({ feature: 'repairRate', baselineMean: 4, recentMean: 2 })).toMatchObject({ tone: 'better', words: 'fewer than usual' });
  });

  it('calls a very small move about the same, and does not invent a percentage from zero', () => {
    expect(describeChange({ feature: 'responseLatencyMs', baselineMean: 1000, recentMean: 1020 })).toEqual({
      tone: 'same',
      arrow: '→',
      words: 'about the same as usual',
      percent: '',
    });
    expect(describeChange({ feature: 'repairRate', baselineMean: 0, recentMean: 3 })).toMatchObject({ tone: 'concern', percent: '' });
  });

  it('shows an unknown measure as changed, without judging it', () => {
    expect(describeChange({ feature: 'mystery', baselineMean: 1, recentMean: 2 })).toEqual({ tone: 'unknown', arrow: '↑', words: 'changed', percent: '' });
  });

  it('compares how long the recent answer took with the usual one', () => {
    expect(answerTimeChange(1000, 3100)).toEqual({ tone: 'concern', text: '2.1 s slower than the usual answer' });
    expect(answerTimeChange(3000, 1500)).toEqual({ tone: 'better', text: '1.5 s quicker than the usual answer' });
    expect(answerTimeChange(1000, 1300)).toBeNull();
    expect(answerTimeChange(null, 1300)).toBeNull();
    expect(answerTimeChange(undefined, 1300)).toBeNull();
    expect(answerTimeChange(1000, null)).toBeNull();
  });
});
