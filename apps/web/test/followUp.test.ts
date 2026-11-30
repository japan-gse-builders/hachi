import { describe, expect, it } from 'vitest';
import { ApiError } from '../src/api';
import { eventLabel } from '../src/format';
import { answerStartMs, awaitsApproval, followUpFailure, MAX_FOLLOW_UP_TOPICS, togglePick } from '../src/followUp';

describe('togglePick', () => {
  it('adds a topic, and takes it off when picked again', () => {
    expect(togglePick([], 'sleep')).toEqual(['sleep']);
    expect(togglePick(['sleep', 'meals'], 'sleep')).toEqual(['meals']);
  });

  it('ignores a pick beyond the limit rather than dropping one the person chose', () => {
    const full = ['sleep', 'meals', 'going_out'];
    expect(full).toHaveLength(MAX_FOLLOW_UP_TOPICS);
    expect(togglePick(full, 'recent_events')).toBe(full);
    expect(togglePick(full, 'meals')).toEqual(['sleep', 'going_out']);
  });
});

describe('answerStartMs', () => {
  it('starts a few seconds early, because transcript times run behind the recording', () => {
    expect(answerStartMs(20_500)).toBe(17_500);
    expect(answerStartMs(1_000)).toBe(0);
    expect(answerStartMs(null)).toBeUndefined();
  });
});

describe('followUpFailure', () => {
  const failure = (status: number, reason: string | undefined, message: string) => new ApiError(message, status, reason ? { reason } : null);

  it('uses the page’s own words for the failures staff can act on', () => {
    expect(followUpFailure(failure(409, 'follow_up_changed', 'raw'))).toMatch(/Read the new wording/);
    expect(followUpFailure(failure(502, 'question_rejected', 'raw'))).toMatch(/different topics/);
    expect(followUpFailure(failure(409, 'follow_up_asked', 'raw'))).toMatch(/already asking/);
  });

  it('falls back to what the server said, then to a plain sentence', () => {
    expect(followUpFailure(failure(500, undefined, 'Internal error'))).toBe('Internal error');
    expect(followUpFailure(failure(409, 'something_new', 'Something new happened'))).toBe('Something new happened');
    expect(followUpFailure('boom')).toBe('Something went wrong. Try again.');
  });
});

describe('awaitsApproval', () => {
  it('is true only while a drafted question waits for a person', () => {
    expect(awaitsApproval(undefined)).toBe(false);
    expect(awaitsApproval([{ status: 'approved' }, { status: 'answered' }])).toBe(false);
    expect(awaitsApproval([{ status: 'discarded' }, { status: 'proposed' }])).toBe(true);
  });
});

describe('case history labels for follow-ups', () => {
  it('names each thing that can happen to a question', () => {
    expect(eventLabel('follow_up_approved')).toBe('Follow-up question approved');
    expect(eventLabel('follow_up_discarded')).toBe('Follow-up question discarded');
    expect(eventLabel('follow_up_answered')).toBe('Follow-up answered');
    expect(eventLabel('follow_up_unconfirmed')).toContain('未確認');
  });
});
