import { timingSafeEqual } from 'node:crypto';
import {
  classifyGatewayFailure,
  permitsCall,
  isClosingReply,
  isSpokenFarewell,
  itemsForCall,
  localDate,
  R1Monitor,
  recordGatewayFailure,
  recordGatewaySuccess,
  residentWantsToEnd,
  type Locale,
  type ScreenItem,
  type Turn,
} from '@hachi/core';
import { callMediaState, claimFollowUp, type CallRecord, type ConversationEnd, type EndChecks, type Resident, type Store } from '@hachi/store';
import { concatPcm, decodeMuLaw, Downsampler, encodeMuLaw, Upsampler } from './audio.js';
import type { EmergencyInput, EmergencyPresence, EmergencyRaiser } from './emergency.js';
import type { LiveConnector, LiveHandlers, LiveSession, ToolCall, ToolScheduling } from './live.js';
import type { NoResponseReporter } from './noResponse.js';
import {
  buildSystemInstruction,
  priorContext,
  EMERGENCY_ALREADY_GUIDANCE,
  emergencyToolGuidance,
  emergencyCue,
  endRefusedGuidance,
  farewellGuidance,
  openingCue,
  reopenedCue,
  resumeCue,
  silenceCue,
  silenceFarewellCue,
  wrapUpCue,
  type PriorContext,
} from './prompt.js';
import { CallRecorder } from './recorder.js';

export interface RecordingSink {
  /** Returns the gs:// URI. */
  save(path: string, wav: Buffer): Promise<string>;
}

export interface Logger {
  info(obj: object, msg?: string): void;
  warn(obj: object, msg?: string): void;
  error(obj: object, msg?: string): void;
}

export interface AnalysisRequester {
  /** Schedules the post-call analysis; `key` distinguishes the media streams of one call. */
  request(residentId: string, callId: string, key: string): Promise<void>;
}

export interface SessionDeps {
  store: Store;
  live: LiveConnector;
  emergency: EmergencyRaiser;
  /**
   * Where this call announces that somebody is being reached, so the gateway probe holds off.
   * Absent wherever nothing is probing, which is every test that is not about the probe.
   */
  emergencies?: EmergencyPresence;
  noResponse?: NoResponseReporter;
  recordings: RecordingSink;
  /** Without it the analysis worker's sweep picks the call up. */
  analysis?: AnalysisRequester;
  log: Logger;
  config: {
    maxConversationSec: number;
    silence: { promptSec: number; prompts: number; intervalsSec?: number[] };
    /** See `GatewayConfig.forcedLiveDrop`. Absent in every deployment that is not being tested. */
    forcedLiveDrop?: { residentId: string; afterSec: number };
  };
  /** Overridable for tests. */
  timing?: Partial<SessionTiming>;
}

export interface SessionTiming {
  /** Seconds before the limit at which the AI is asked to wrap up. */
  wrapUpLeadSec: number;
  /** Give up waiting for the goodbye to finish playing. */
  endFallbackMs: number;
  /** After an emergency, close the stream even if the reassurance has not finished. */
  emergencyFallbackMs: number;
  /** After the reassurance has played, how long the resident has to start saying when it began. */
  emergencyAnswerMs: number;
  liveConnectAttempts: number;
  liveRetryDelayMs: number;
  /** Gemini sessions per media stream (first plus reconnects). */
  maxLiveSessions: number;
  emergencyAttempts: number;
  emergencyRetryDelayMs: number;
}

const DEFAULT_TIMING: SessionTiming = {
  wrapUpLeadSec: 45,
  endFallbackMs: 15_000,
  emergencyFallbackMs: 35_000,
  emergencyAnswerMs: 8_000,
  liveConnectAttempts: 3,
  liveRetryDelayMs: 300,
  maxLiveSessions: 3,
  emergencyAttempts: 5,
  emergencyRetryDelayMs: 500,
};

/** Audio sent to Gemini in 40 ms chunks (20–100 ms recommended). */
const SEND_SAMPLES = 640;
/** Audio buffered while Gemini connects (about 3 s). */
const MAX_PENDING_SAMPLES = 16_000 * 3;

export interface TwilioSocket {
  send(data: string): void;
  close(): void;
}

type State = 'waiting' | 'active' | 'finishing' | 'done';

/**
 * Endings that an emergency may still overwrite. The goodbye is still playing at this point, so if
 * the resident says something alarming on the way out, that is what the call ended for.
 */
const REPLACEABLE_END: ReadonlySet<ConversationEnd> = new Set(['agent', 'time_limit', 'silent_after_greeting', 'stopped_responding']);

function tokensMatch(expected: string | undefined, given: unknown): boolean {
  if (!expected || typeof given !== 'string') return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(given);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Totals across the call's media streams; absent while no check has ever held a call open. */
function addEndChecks(before: EndChecks | undefined, now: EndChecks): EndChecks | undefined {
  const sum = {
    refused: (before?.refused ?? 0) + now.refused,
    noFarewell: (before?.noFarewell ?? 0) + now.noFarewell,
    reopened: (before?.reopened ?? 0) + now.reopened,
  };
  return sum.refused + sum.noFarewell + sum.reopened ? sum : undefined;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const tidy = (s: string) => s.replace(/\s+/g, ' ').trim();

/**
 * One Twilio media stream bridged to a Gemini Live session.
 * Twilio → μ-law 8 kHz → PCM 16 kHz → Gemini; Gemini → PCM 24 kHz → μ-law 8 kHz → Twilio.
 */
export class CallSession {
  private state: State = 'waiting';
  private readonly t: SessionTiming;
  private ids?: { residentId: string; callId: string };
  private resident?: Resident;
  private streamSid = '';
  private streamNo = 1;
  private previousTurns: Turn[] = [];
  private prior?: PriorContext;
  private items: readonly ScreenItem[] = [];
  /** F03: the approved question this call was handed, to be put once. */
  private followUp?: string;
  /** Staff asked for this call; it comes outside the daily schedule (issue #13). */
  private unscheduled = false;
  private offsetMs = 0;

  private live?: LiveSession;
  private liveGeneration = 0;
  private liveSessions = 0;
  /** True once a session was established, so a resident who hung up first is not read as a fault. */
  private liveReady = false;
  /** The Live API's own words for the latest failure; the only thing that says whether to retry. */
  private liveFailure?: string;
  /** Latest point the Live API said it could restore this conversation from. */
  private resumeHandle?: string;
  /**
   * What the Live API did over the whole call, counted rather than logged event by event. Handles
   * arrive every few seconds and token counts arrive every turn; a line each would bury the lines
   * that say a call went wrong, across several hundred calls a day.
   *
   * `contextShrinks` is an inference and not a report. The protocol has no field for "I compressed
   * the window", so the only evidence available is the prompt token count attached to each turn —
   * which for Live is the whole session context — going down instead of up. A call whose
   * `peakPromptTokens` never approaches the trigger says nothing either way, rather than saying no.
   */
  private readonly liveStats = {
    handles: 0,
    unusableHandles: 0,
    resumedFromHandle: 0,
    replayedTranscript: 0,
    goAways: 0,
    peakPromptTokens: 0,
    contextShrinks: 0,
  };
  private lastPromptTokens = 0;
  private forcedDropArmed = false;
  private pending: Int16Array[] = [];
  private pendingSamples = 0;
  private outgoing: Int16Array[] = [];
  private outgoingSamples = 0;

  private readonly recorder = new CallRecorder();
  private readonly up = new Upsampler();
  private readonly down = new Downsampler();
  private monitor = new R1Monitor();
  private readonly turns: Turn[] = [];

  private emergency: 'none' | 'raising' | 'raised' | 'failed' = 'none';
  /**
   * Where Hachi is in telling the resident that help is coming: the reassurance, which ends by
   * asking when it started, then the resident's answer, then Hachi's reply to it. The stream is only
   * handed to the bridge once that is over (or the fallback runs out), so neither the reassurance
   * nor the answer is cut off by the hold message.
   */
  private emergencyTalk: 'none' | 'reassuring' | 'awaiting_answer' | 'answered' | 'done' = 'none';
  /** The mark after the reassurance; its echo means the resident has heard the question. */
  private reassuranceMark?: string;
  /** The current turn's first audio came after the emergency began, so it is about the emergency. */
  private turnBeganInEmergency = false;
  private announced = false;
  private endReason?: ConversationEnd;
  private hangupMark?: string;
  private markSeq = 0;
  /** The system asked for the goodbye (time limit), so end_call needs no word from the resident. */
  private wrapUpSent = false;
  /**
   * Issue #10: the resident asked to finish; turns Hachi has left to actually say goodbye in. Two,
   * because end_call can arrive in the middle of a turn: that turn ends first, and the goodbye the
   * tool response asks for comes in the one after.
   */
  private farewellTurns = 0;
  /** The ending is one the resident asked for, so the resident can take it back by talking. */
  private reopenable = false;
  /** What the resident has said since the goodbye began. */
  private sinceGoodbye = '';
  /** Hachi is part-way through a turn: some of its audio or words have arrived, and it has not completed. */
  private modelTurnOpen = false;
  /**
   * An end_call the resident did ask for, received while Hachi was still speaking with no goodbye in
   * the words heard so far. A turn's words can trail its audio, so the goodbye may already have been
   * said: it is answered when the turn completes, because asking for a goodbye now would get a
   * second one straight after the first.
   */
  private pendingEnd?: { call: ToolCall; live: LiveSession | undefined };
  /** How often the checks kept the call open, so it can be counted across calls afterwards. */
  private readonly endChecks: EndChecks = { refused: 0, noFarewell: 0, reopened: 0 };
  private timers: NodeJS.Timeout[] = [];
  /** Separate from `timers` because it is restarted every time either side stops speaking. */
  private silenceTimer?: NodeJS.Timeout;
  private silencePrompts = 0;
  private silenceMark?: string;
  private silenceEscalated = false;
  private endGeneration = 0;
  private voicedFrames = 0;
  private turnHadAudio = false;
  private heardResident = false;

  constructor(
    private readonly deps: SessionDeps,
    private readonly socket: TwilioSocket,
  ) {
    this.t = { ...DEFAULT_TIMING, ...deps.timing };
  }

  get currentState(): State {
    return this.state;
  }

  async onMessage(raw: string): Promise<void> {
    let msg: { event?: string; start?: any; streamSid?: string; media?: any; mark?: any };
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }
    switch (msg.event) {
      case 'start':
        return this.onStart(msg);
      case 'media':
        return this.onMedia(msg.media);
      case 'mark':
        return this.onMark(msg.mark?.name);
      case 'stop':
        return this.finish(this.endReason ?? 'resident');
    }
  }

  /** Twilio closed the socket (the resident hung up or the call dropped). */
  async onSocketClosed(): Promise<void> {
    await this.finish(this.endReason ?? 'resident');
  }

  private async onStart(msg: { start?: any; streamSid?: string }): Promise<void> {
    if (this.state !== 'waiting') return;
    const start = msg.start ?? {};
    const p = (start.customParameters ?? {}) as Record<string, unknown>;
    const residentId = typeof p.residentId === 'string' ? p.residentId : '';
    const callId = typeof p.callId === 'string' ? p.callId : '';
    this.streamSid = start.streamSid ?? msg.streamSid ?? '';
    const callSid: string | undefined = start.callSid;

    const [call, resident] = residentId && callId
      ? await Promise.all([this.deps.store.getCall(residentId, callId), this.deps.store.getResident(residentId)])
      : [null, null];
    if (!call || call.mediaExpiredAt || !resident?.active || !permitsCall(resident.callConsent, call.consentRevision) || !tokensMatch(call.streamToken, p.streamToken) || (call.providerCallId && callSid && call.providerCallId !== callSid)) {
      this.deps.log.warn({ residentId, callId }, 'rejected media stream');
      this.state = 'done';
      this.socket.close();
      return;
    }

    this.ids = { residentId, callId };
    this.resident = resident;
    this.monitor = new R1Monitor(this.language);
    const updated = await this.deps.store.updateCall(residentId, callId, (c) => ({
      ...c,
      streams: (c.streams ?? 0) + 1,
      ...(callSid && !c.providerCallId ? { providerCallId: callSid } : {}),
    }));
    this.streamNo = updated.streams ?? 1;
    this.previousTurns = call.transcript ?? [];
    // A reconnected stream must not treat the quiet after the drop as a resident who never spoke.
    this.heardResident = this.previousTurns.some((t) => t.speaker === 'resident');
    this.offsetMs = this.previousTurns.length ? this.previousTurns[this.previousTurns.length - 1]!.endMs + 1000 : 0;
    this.unscheduled = call.trigger === 'staff';
    // The rotation runs on the calendar, so a resumed stream asks the same questions as the first.
    // The set questions belong to the daily call; an extra call staff asked for is about now.
    this.items = this.unscheduled ? [] : itemsForCall(
      resident.serviceStartedAt.slice(0, 10),
      call.localDate ?? localDate(new Date(), resident.timeZone),
      this.language,
    );
    // F03: one approved question per call, handed out in a transaction, so a reconnected stream gets
    // the same one back and no other call can be given it. A fault here must not cost the call.
    if (!this.unscheduled) {
      try {
        const claimed = await claimFollowUp(this.deps.store, residentId, callId, new Date());
        if (claimed) {
          this.followUp = claimed.followUp.question;
          this.deps.log.info({ ...this.ids, caseId: claimed.caseId, followUp: claimed.followUp.id }, 'follow-up question handed to the call');
        }
      } catch (err) {
        this.deps.log.warn({ ...this.ids, err: (err as Error).message }, 'could not load the follow-up question');
      }
    }
    try {
      const recent = await this.deps.store.listCalls(residentId, { limit: 8 });
      this.prior = priorContext(recent.filter((c) => c.id !== callId));
    } catch (err) {
      this.deps.log.warn({ ...this.ids, err: (err as Error).message }, 'could not load earlier calls');
    }
    // The resident hung up (or the start timed out) while the reads above were in flight.
    if (this.state !== 'waiting') return;
    this.state = 'active';
    this.deps.log.info({ ...this.ids, stream: this.streamNo }, 'media stream started');

    const remainingSec = Math.max(1, this.deps.config.maxConversationSec - Math.floor(this.offsetMs / 1000));
    this.timer((remainingSec - Math.min(this.t.wrapUpLeadSec, remainingSec / 2)) * 1000, () => {
      if (this.emergencyActive || this.endReason) return;
      this.wrapUpSent = true;
      this.live?.sendText(wrapUpCue(this.name));
    });
    this.timer(remainingSec * 1000, () => {
      if (!this.emergencyActive) this.requestEnd('time_limit');
    });

    await this.connectLive(this.previousTurns.length > 0);
  }

  /** While help is being arranged the call must not end by itself. */
  private get emergencyActive(): boolean {
    return this.emergency === 'raising' || this.emergency === 'raised';
  }

  private get name(): string {
    return this.resident?.preferredName ?? 'there';
  }

  private get language(): Locale {
    return this.resident?.language ?? 'en';
  }

  private timer(ms: number, fn: () => void): void {
    this.timers.push(setTimeout(fn, ms));
  }

  /**
   * Starts the clock on silence once Hachi has stopped talking. Nothing in the audio path notices a
   * resident who says nothing: Gemini sends no transcript, so without this the call runs until the
   * time limit and is then filed as a conversation that happened.
   */
  private armSilence(): void {
    this.clearSilence();
    if (this.state !== 'active' || !this.live || this.endReason || this.emergencyActive) return;
    const { intervalsSec, promptSec } = this.deps.config.silence;
    const delay = intervalsSec?.[Math.min(this.silencePrompts, intervalsSec.length - 1)] ?? promptSec;
    this.silenceTimer = setTimeout(() => this.onSilence(), delay * 1000);
  }

  private clearSilence(): void {
    if (this.silenceTimer) clearTimeout(this.silenceTimer);
    this.silenceTimer = undefined;
  }

  private onSilence(): void {
    this.silenceTimer = undefined;
    if (this.state !== 'active' || this.endReason || this.emergencyActive) return;
    if (++this.silencePrompts <= this.deps.config.silence.prompts) {
      this.live?.sendText(silenceCue(this.name, this.heardResident, this.unscheduled));
      // The next interval begins after this prompt is actually played. Missing model output
      // or a missing playback acknowledgement must not become an R1 finding about the resident.
      return;
    }
    const reason: ConversationEnd = this.heardResident ? 'stopped_responding' : 'silent_after_greeting';
    this.deps.log.warn({ ...this.ids, reason, prompts: this.silencePrompts - 1 }, 'no answer from the resident');
    this.silenceEscalated = true;
    this.live?.sendText(silenceFarewellCue(this.name));
    this.requestEnd(reason);
  }

  private clockMs(): number {
    return this.offsetMs + this.recorder.elapsedMs;
  }

  private async connectLive(resume: boolean): Promise<void> {
    if (this.liveSessions >= this.t.maxLiveSessions) return this.finish('gateway_error');
    this.liveSessions++;
    const generation = ++this.liveGeneration;
    const handlers = this.handlers(generation);
    // With a handle the server still holds the conversation, so pasting the transcript back into the
    // prompt would say everything twice; without one the transcript is all that is left of it.
    const setupFor = (handle?: string) => ({
      systemInstruction: buildSystemInstruction(
        this.name,
        handle ? [] : [...this.previousTurns, ...this.transcript()],
        this.prior,
        this.items,
        { unscheduled: this.unscheduled, language: this.language, ...(this.followUp ? { followUp: this.followUp } : {}) },
      ),
      ...(handle ? { resumeHandle: handle } : {}),
      ...(this.language === 'ja' ? { languageCode: 'ja-JP' } : {}),
    });
    let handle = resume ? this.resumeHandle : undefined;
    let session: LiveSession | undefined;
    for (let attempt = 0; attempt < this.t.liveConnectAttempts && !session; attempt++) {
      try {
        session = await this.deps.live.connect(setupFor(handle), handlers);
      } catch (err) {
        const reason = (err as Error).message;
        this.liveFailure = reason;
        this.deps.log.warn({ ...this.ids, attempt, resumed: Boolean(handle), err: reason }, 'Gemini Live connect failed');
        // A fault that meets every attempt identically meets the next two as well, and each one is
        // more dead air for somebody holding a phone to their ear.
        if (classifyGatewayFailure(reason) === 'systemic') break;
        // A handle the server will not take is worse than none: drop it and replay the transcript.
        handle = undefined;
        if (attempt + 1 < this.t.liveConnectAttempts) await sleep(this.t.liveRetryDelayMs * (attempt + 1));
      }
    }
    if (!session) return this.finish('gateway_error');
    if (this.state !== 'active' || generation !== this.liveGeneration) {
      session.close();
      return;
    }
    this.live = session;
    this.liveReady = true;
    if (!resume) session.sendText(openingCue(this.name));
    else if (!handle) {
      this.liveStats.replayedTranscript++;
      // Warn rather than info: the handle is the path that keeps the audio context, so falling back
      // is a quiet loss of the thing R3 measures, and nothing else in the call will mention it.
      this.deps.log.warn({ ...this.ids, session: this.liveSessions, offered: this.liveStats.handles }, 'reconnected by replaying the conversation, not from a handle');
      session.sendText(resumeCue(this.name));
    } else {
      this.liveStats.resumedFromHandle++;
      this.deps.log.info({ ...this.ids, session: this.liveSessions, handleChars: handle.length }, 'reconnected from a Gemini Live resumption handle');
      // A resumed session picks up mid-sentence, so there is nothing to apologize for and nothing to
      // say. Nothing will speak either, so the silence clock is started here instead of on a turn end.
      this.armSilence();
    }
    this.armForcedDrop();
    if (this.pending.length) {
      session.sendAudio(concatPcm(this.pending));
      this.pending = [];
      this.pendingSamples = 0;
    }
  }

  /**
   * Closes the Live socket on purpose, once, on a call somebody is deliberately making. Resumption
   * cannot be verified any other way: a healthy websocket does not drop, and the party whose
   * behaviour is in question is the server, which in a test is a fake that we wrote.
   *
   * Three things bound it. It is off unless `FORCE_LIVE_DROP` is set; it fires for the single
   * resident id named in that variable, so a setting left behind after a test cannot reach anybody;
   * and it fires once per call, because a drop on every session would spend the three a call is
   * allowed and end it as a gateway fault.
   *
   * It never fires while an emergency is in flight. At that point the model is telling the resident
   * that help is coming, and cutting that off to learn something about reconnects is not a trade
   * this service makes.
   */
  private armForcedDrop(): void {
    const drop = this.deps.config.forcedLiveDrop;
    if (!drop || this.forcedDropArmed || !this.ids || drop.residentId !== this.ids.residentId) return;
    this.forcedDropArmed = true;
    const generation = this.liveGeneration;
    this.deps.log.warn({ ...this.ids, afterSec: drop.afterSec }, 'FORCE_LIVE_DROP is set: this call will have its Gemini Live socket closed on purpose');
    this.timer(drop.afterSec * 1000, () => {
      if (this.state !== 'active' || generation !== this.liveGeneration || this.endReason || this.emergency !== 'none') return;
      this.deps.log.warn({ ...this.ids }, 'closing the Gemini Live socket to test resumption');
      this.live?.drop();
    });
  }

  private handlers(generation: number): LiveHandlers {
    const current = () => generation === this.liveGeneration && this.state === 'active';
    return {
      audio: (pcm) => {
        if (!current()) return;
        this.modelTurnOpen = true;
        this.onModelAudio(pcm);
      },
      inputTranscript: (text) => current() && this.onResidentText(text),
      outputTranscript: (text) => {
        if (!current()) return;
        this.modelTurnOpen = true;
        this.appendTurn('agent', text);
      },
      interrupted: () => {
        if (!current()) return;
        this.modelTurnOpen = false;
        this.sendTwilio({ event: 'clear', streamSid: this.streamSid });
        this.recorder.clearOutbound();
        this.down.reset();
      },
      turnComplete: () => {
        if (!current()) return;
        this.modelTurnOpen = false;
        if (this.farewellTurns) this.onFarewellTurn();
        const name = `t${++this.markSeq}`;
        this.sendTwilio({ event: 'mark', streamSid: this.streamSid, mark: { name } });
        if (this.turnHadAudio && this.turnBeganInEmergency) this.onEmergencyTurn(name);
        if (this.endReason && this.mayHangUp) this.hangupMark = name;
        else if (this.turnHadAudio) this.silenceMark = name;
        this.turnHadAudio = false;
        this.turnBeganInEmergency = false;
      },
      toolCalls: (calls) => current() && calls.forEach((c) => this.onToolCall(c)),
      resumable: (handle) => {
        if (!current()) return;
        // The first one gets a line of its own. A call that then fails outright never reaches the
        // summary, and whether the server offered anything at all is the first thing worth knowing.
        // Only the length is recorded: a handle is opaque but it is still state about one person.
        if (!this.liveStats.handles) this.deps.log.info({ ...this.ids, handleChars: handle.length }, 'Gemini Live offered a resumption handle');
        this.liveStats.handles++;
        this.resumeHandle = handle;
      },
      notResumable: () => {
        if (current()) this.liveStats.unusableHandles++;
      },
      usage: ({ promptTokens }) => {
        if (!current() || promptTokens <= 0) return;
        if (promptTokens < this.lastPromptTokens) this.liveStats.contextShrinks++;
        this.lastPromptTokens = promptTokens;
        this.liveStats.peakPromptTokens = Math.max(this.liveStats.peakPromptTokens, promptTokens);
      },
      goingAway: (timeLeft) => {
        if (!current()) return;
        this.liveStats.goAways++;
        this.deps.log.warn({ ...this.ids, timeLeft }, 'Gemini Live says it is about to close the session');
      },
      closed: (reason) => {
        if (!current()) return;
        this.deps.log.warn({ ...this.ids, reason }, 'Gemini Live session closed unexpectedly');
        this.live = undefined;
        this.clearSilence();
        this.silenceMark = undefined;
        this.turnHadAudio = false;
        this.liveFailure = reason;
        if (this.endReason) return void this.finish(this.endReason);
        // Vertex AI refusing the project closes the socket the same way a network blip does, and the
        // reason is the only thing that tells them apart. Reconnecting into the former spends every
        // session the call is allowed proving the same thing over again, in silence, to somebody
        // holding a phone to their ear.
        if (classifyGatewayFailure(reason) === 'systemic') return void this.finish('gateway_error');
        void this.connectLive(true);
      },
    };
  }

  private onMedia(media: { track?: string; payload?: string } | undefined): void {
    if (this.state !== 'active' || !media?.payload || (media.track && media.track !== 'inbound')) return;
    const mulaw = Buffer.from(media.payload, 'base64');
    this.recorder.appendInbound(mulaw);
    const decoded = decodeMuLaw(mulaw);
    const rms = Math.sqrt(decoded.reduce((sum, n) => sum + n * n, 0) / Math.max(1, decoded.length));
    // Do not treat Hachi's own voice echo during playback as a resident answering a prompt.
    this.voicedFrames = this.silenceTimer && rms >= 328 ? this.voicedFrames + decoded.length : 0;
    // 120 ms of audible input cancels the clock before a potentially late transcription arrives.
    // This is a guard, not a medical inference or a replacement for Gemini's turn detection.
    if (this.voicedFrames >= 960) this.residentActivity();
    const pcm = this.up.process(decoded);
    if (!this.live) {
      this.pending.push(pcm);
      this.pendingSamples += pcm.length;
      while (this.pendingSamples > MAX_PENDING_SAMPLES) this.pendingSamples -= this.pending.shift()!.length;
      return;
    }
    this.outgoing.push(pcm);
    this.outgoingSamples += pcm.length;
    if (this.outgoingSamples >= SEND_SAMPLES) {
      this.live.sendAudio(concatPcm(this.outgoing));
      this.outgoing = [];
      this.outgoingSamples = 0;
    }
  }

  private onModelAudio(pcm24k: Int16Array): void {
    this.clearSilence();
    this.silenceMark = undefined;
    const mulaw = encodeMuLaw(this.down.process(pcm24k));
    if (!mulaw.length) return;
    if (!this.turnHadAudio && this.emergencyTalk !== 'none') this.turnBeganInEmergency = true;
    this.turnHadAudio = true;
    this.sendTwilio({ event: 'media', streamSid: this.streamSid, media: { payload: mulaw.toString('base64') } });
    this.recorder.appendOutbound(mulaw);
    // More speech after the goodbye: wait for the next turn to finish before hanging up.
    if (this.endReason) this.hangupMark = undefined;
  }

  private async onMark(name: unknown): Promise<void> {
    if (typeof name === 'string' && name === this.silenceMark) {
      this.silenceMark = undefined;
      this.armSilence();
    }
    if (typeof name === 'string' && name === this.reassuranceMark) this.onReassuranceHeard();
    if (this.endReason && typeof name === 'string' && name === this.hangupMark) await this.finish(this.endReason);
  }

  /** An emergency ending waits for the reassurance, the resident's answer and Hachi's reply. */
  private get mayHangUp(): boolean {
    return this.endReason !== 'emergency' || this.emergencyTalk === 'done';
  }

  /** A turn of Hachi's that began after the emergency did has finished; its own mark then hangs up. */
  private onEmergencyTurn(mark: string): void {
    if (this.emergencyTalk === 'reassuring') this.reassuranceMark = mark;
    else if (this.emergencyTalk === 'answered') this.emergencyTalk = 'done';
  }

  private onReassuranceHeard(): void {
    this.reassuranceMark = undefined;
    if (this.emergencyTalk !== 'reassuring') return;
    this.emergencyTalk = 'awaiting_answer';
    this.timer(this.t.emergencyAnswerMs, () => {
      if (this.emergencyTalk === 'awaiting_answer') this.emergencyTalkOver();
    });
  }

  /** Nothing more to say before the bridge: hang up once whatever is playing has played. */
  private emergencyTalkOver(): void {
    this.emergencyTalk = 'done';
    if (this.endReason !== 'emergency' || this.state !== 'active') return;
    const name = `end${++this.markSeq}`;
    this.hangupMark = name;
    this.sendTwilio({ event: 'mark', streamSid: this.streamSid, mark: { name } });
  }

  private residentActivity(): void {
    this.clearSilence();
    this.silenceMark = undefined;
    this.silencePrompts = 0;
    if (this.endReason === 'silent_after_greeting' || this.endReason === 'stopped_responding') {
      this.endReason = undefined;
      this.hangupMark = undefined;
      this.endGeneration++;
      this.silenceEscalated = false;
    }
  }

  private appendTurn(speaker: Turn['speaker'], text: string): Turn {
    const now = this.clockMs();
    const last = this.turns[this.turns.length - 1];
    if (last && last.speaker === speaker) {
      last.text += text;
      last.endMs = now;
      return last;
    }
    const turn: Turn = { speaker, text, startMs: now, endMs: now };
    this.turns.push(turn);
    return turn;
  }

  private transcript(): Turn[] {
    return this.turns.map((t) => ({ ...t, text: tidy(t.text) })).filter((t) => t.text);
  }

  private onResidentText(text: string): void {
    this.heardResident = true;
    this.residentActivity();
    if (this.turns[this.turns.length - 1]?.speaker !== 'resident') this.monitor.endTurn();
    const turn = this.appendTurn('resident', text);
    if (this.emergencyTalk === 'awaiting_answer') this.emergencyTalk = 'answered';
    if (this.reopenable && (this.farewellTurns > 0 || this.endReason === 'agent')) {
      this.sinceGoodbye += ` ${text}`;
      if (!isClosingReply(this.sinceGoodbye, this.language)) this.reopen();
    }
    const [signal] = this.monitor.push(text, { startMs: turn.startMs, endMs: turn.endMs });
    // Already being raised (Gemini reported it first): a second cue would have Hachi say it all again.
    if (signal && !this.emergencyActive) {
      this.live?.sendText(emergencyCue(this.name, this.language));
      void this.raiseEmergency({ quote: signal.quote, category: signal.category, confidence: signal.confidence, startMs: this.spokenFromMs(turn), endMs: turn.endMs });
    }
  }

  /**
   * Where the resident's turn starts in the recording, as near as the transcript can say. A turn is
   * stamped when its words arrive, and the resident's often arrive only as they finish (1–15 s
   * late, `analyzer/eval/live-transcript.ts`), so a quote played from there misses the words. They
   * cannot have started before Hachi's turn ahead of them ended, so that is where the clip starts.
   */
  private spokenFromMs(turn: Turn): number {
    const i = this.turns.indexOf(turn);
    const before = i > 0 ? this.turns[i - 1] : this.previousTurns.at(-1);
    return before?.speaker === 'agent' ? Math.min(before.endMs, turn.startMs) : turn.startMs;
  }

  /** The resident's latest words, what Hachi said just before them, and what Hachi has said since. */
  private latestExchange(): { resident: string; agentBefore: string; agentSince: string } {
    const turns = [...this.previousTurns, ...this.transcript()];
    let i = turns.length - 1;
    while (i >= 0 && turns[i]!.speaker !== 'resident') i--;
    const before = turns.slice(0, Math.max(i, 0)).filter((t) => t.speaker === 'agent').at(-1);
    return {
      resident: i >= 0 ? turns[i]!.text : '',
      agentBefore: i >= 0 ? (before?.text ?? '') : '',
      agentSince: turns.slice(i + 1).filter((t) => t.speaker === 'agent').map((t) => t.text).join(' '),
    };
  }

  /**
   * Issue #10: a tool call alone is not consent. The call ends only when (a) the resident's own
   * latest words ask for it, or say yes to Hachi asking, and (b) Hachi's goodbye has really been
   * said; the mark then waits for it to finish playing. Anything less keeps the call open and
   * tells the model to ask.
   */
  private onEndCall(call: ToolCall): void {
    const live = this.live;
    const ok = (message: string, scheduling: 'SILENT' | 'WHEN_IDLE') =>
      live?.respondToTool(call, { status: 'ok', retryable: false, message }, scheduling);
    // #29 first. While Hachi is still checking on a resident who has not answered, the model may
    // not hang up; once that silence has been escalated, the call ends as the silence it is.
    if (this.silencePrompts > 0 && !this.silenceEscalated && !this.emergencyActive) {
      live?.respondToTool(call, { status: 'error', retryable: false, message: 'The unanswered-check sequence is still running. Wait for the resident to answer; do not hang up yet.' }, 'SILENT');
      return;
    }
    if (this.silenceEscalated && this.endReason && !this.emergencyActive) {
      ok('The call will end now.', 'SILENT');
      return this.requestEnd(this.endReason);
    }
    // Already ending for a reason of the gateway's own (time, silence, an emergency), or help is
    // being arranged: the tool changes nothing, and must not overwrite why the call ended.
    if (this.emergencyActive || this.endReason) return void ok('The call is already ending.', 'SILENT');
    const reason = call.args.reason;
    // Not the resident on the line, so there is nobody whose wish to check; or the time is up and
    // the system itself asked for the goodbye.
    if (reason === 'wrong_person' || reason === 'voicemail' || this.wrapUpSent) {
      ok('The call will end now.', 'SILENT');
      return this.requestEnd('agent');
    }
    const said = this.latestExchange();
    if (!residentWantsToEnd(said.resident, said.agentBefore, this.language)) {
      this.endChecks.refused++;
      this.deps.log.info({ ...this.ids, check: 'no_request', reason }, 'end_call refused: the resident has not asked to finish');
      live?.respondToTool(call, { status: 'error', retryable: false, message: endRefusedGuidance(this.language) }, 'WHEN_IDLE');
      return;
    }
    this.reopenable = true;
    this.sinceGoodbye = '';
    if (isSpokenFarewell(said.agentSince, this.language)) {
      ok('The call will end now.', 'SILENT');
      return this.requestEnd('agent');
    }
    if (this.modelTurnOpen) {
      this.pendingEnd = { call, live };
      this.farewellTurns = 1;
      return;
    }
    this.farewellTurns = 2;
    ok(farewellGuidance(this.language), 'WHEN_IDLE');
  }

  /** Answers an end_call held until its turn completed; dropped if Gemini has since reconnected. */
  private answerPendingEnd(status: 'ok' | 'error', message: string, scheduling: ToolScheduling): void {
    const pending = this.pendingEnd;
    this.pendingEnd = undefined;
    if (pending && pending.live === this.live) pending.live?.respondToTool(pending.call, { status, retryable: false, message }, scheduling);
  }

  /** Hachi finished speaking after the resident asked to end: hang up only if that was a goodbye. */
  private onFarewellTurn(): void {
    // Help is being arranged: the goodbye that was due no longer is.
    if (this.emergencyActive) {
      this.farewellTurns = 0;
      this.answerPendingEnd('error', 'Not ended: help is being arranged.', 'SILENT');
      return;
    }
    if (isSpokenFarewell(this.latestExchange().agentSince, this.language)) {
      this.farewellTurns = 0;
      this.answerPendingEnd('ok', 'The call will end now.', 'SILENT');
      return this.requestEnd('agent');
    }
    // The turn end_call arrived in is over without a goodbye: only now is it worth asking for one.
    if (this.pendingEnd) {
      this.farewellTurns = 2;
      return this.answerPendingEnd('ok', farewellGuidance(this.language), 'WHEN_IDLE');
    }
    if (--this.farewellTurns > 0) return;
    this.reopenable = false;
    this.endChecks.noFarewell++;
    this.deps.log.info({ ...this.ids, check: 'no_farewell' }, 'end_call held: Hachi did not say goodbye');
  }

  /** The resident started talking during the goodbye: the call goes on. */
  private reopen(): void {
    this.endChecks.reopened++;
    this.deps.log.info({ ...this.ids, check: 'reopened' }, 'ending taken back: the resident kept talking');
    this.farewellTurns = 0;
    this.reopenable = false;
    this.sinceGoodbye = '';
    this.answerPendingEnd('error', 'Not ended: the resident started talking again.', 'SILENT');
    if (this.endReason === 'agent') {
      this.endReason = undefined;
      this.hangupMark = undefined;
      this.endGeneration++;
    }
    this.live?.sendText(reopenedCue(this.name));
  }

  private onToolCall(call: ToolCall): void {
    const live = this.live;
    if (call.name === 'end_call') return this.onEndCall(call);
    if (call.name === 'report_emergency') {
      const quote = typeof call.args.quote === 'string' && call.args.quote.trim() ? call.args.quote.trim() : 'Reported by Hachi during the call';
      const symptom = typeof call.args.symptom === 'string' ? call.args.symptom : undefined;
      // Interrupting here would cut off the reassurance the first report (or the R1 cue) started.
      if (this.emergencyActive) return void live?.respondToTool(call, { status: 'ok', retryable: false, message: EMERGENCY_ALREADY_GUIDANCE }, 'WHEN_IDLE');
      live?.respondToTool(call, { status: 'ok', retryable: false, message: emergencyToolGuidance(this.language) }, 'INTERRUPT');
      const now = this.clockMs();
      const said = this.turns.findLast((t) => t.speaker === 'resident');
      void this.raiseEmergency({ quote, category: 'reported_by_agent', confidence: 0.8, symptom, startMs: said ? this.spokenFromMs(said) : now, endMs: now });
      return;
    }
    live?.respondToTool(call, { status: 'error', retryable: false, message: `Unknown tool ${call.name}. Do not call it again.` }, 'SILENT');
  }

  private async raiseEmergency(input: Omit<EmergencyInput, 'resident' | 'callId'>): Promise<void> {
    if (this.emergencyActive || !this.resident || !this.ids) return;
    this.emergency = 'raising';
    this.emergencyTalk = 'reassuring';
    // A goodbye or time limit already on its way out must not hang up before the record exists:
    // without it the telephony service has nothing to bridge.
    const interrupted = this.endReason && REPLACEABLE_END.has(this.endReason) ? this.endReason : undefined;
    if (interrupted) {
      this.endReason = undefined;
      this.hangupMark = undefined;
      this.endGeneration++;
    }
    // Announced from here rather than once it succeeds, and kept until the call is over even if
    // recording it fails: the resident has already said the thing, and that is what makes this a
    // bad moment for the process to go and open sessions of its own.
    this.announced = true;
    this.deps.emergencies?.enter();
    this.clearSilence();
    this.deps.log.warn({ ...this.ids, category: input.category }, 'EMERGENCY detected during call');
    for (let attempt = 0; attempt < this.t.emergencyAttempts; attempt++) {
      try {
        await this.deps.emergency.raise({ ...input, resident: this.resident, callId: this.ids.callId });
        this.emergency = 'raised';
        break;
      } catch (err) {
        this.deps.log.error({ ...this.ids, attempt, err: (err as Error).message }, 'failed to record emergency');
        if (attempt + 1 < this.t.emergencyAttempts) await sleep(this.t.emergencyRetryDelayMs * 2 ** attempt);
      }
    }
    if (this.emergency !== 'raised') {
      // Without the record the telephony service cannot bridge; keep the resident talking to Hachi.
      this.emergency = 'failed';
      this.emergencyTalk = 'none';
      this.reassuranceMark = undefined;
      if (interrupted) this.requestEnd(interrupted);
      return;
    }
    this.endForEmergency();
  }

  /** Hands the stream to the bridge once Hachi has finished telling the resident (`emergencyTalk`). */
  private endForEmergency(): void {
    if (this.state !== 'active' || (this.endReason && !REPLACEABLE_END.has(this.endReason))) return;
    this.clearSilence();
    this.endReason = 'emergency';
    this.hangupMark = undefined;
    const generation = ++this.endGeneration;
    this.timer(this.t.emergencyFallbackMs, () => {
      if (generation === this.endGeneration && this.endReason) void this.finish(this.endReason);
    });
    if (this.emergencyTalk === 'done') this.emergencyTalkOver();
  }

  /** Ends after the current speech has played (Twilio echoes the mark), or after a fallback delay. */
  private requestEnd(reason: ConversationEnd, fallbackMs = this.t.endFallbackMs): void {
    if (this.state !== 'active' || (this.endReason && !REPLACEABLE_END.has(this.endReason))) return;
    this.clearSilence();
    this.endReason = reason;
    const name = `end${++this.markSeq}`;
    this.hangupMark = name;
    this.sendTwilio({ event: 'mark', streamSid: this.streamSid, mark: { name } });
    const generation = ++this.endGeneration;
    this.timer(fallbackMs, () => {
      if (generation === this.endGeneration && this.endReason) void this.finish(this.endReason);
    });
  }

  private sendTwilio(msg: object): void {
    if (this.state === 'active') this.socket.send(JSON.stringify(msg));
  }

  /**
   * Saves why the conversation ended before closing the socket: Twilio then asks the telephony
   * service what to do next, and that decision reads this record.
   */
  async finish(reason: ConversationEnd): Promise<void> {
    if (this.state === 'finishing' || this.state === 'done') return;
    const started = this.state === 'active';
    this.state = 'finishing';
    if (this.announced) {
      this.announced = false;
      this.deps.emergencies?.leave();
    }
    for (const t of this.timers) clearTimeout(t);
    this.clearSilence();
    this.liveGeneration++;
    this.live?.close();
    this.live = undefined;
    if (!started || !this.ids) {
      this.state = 'done';
      this.socket.close();
      return;
    }
    const ids = this.ids;
    const at = new Date().toISOString();
    const transcript = [...this.previousTurns, ...this.transcript()];
    let saved = false;
    try {
      const org = this.resident ? await this.deps.store.getOrganization(this.resident.orgId) : null;
      const updated = await this.deps.store.updateCall(ids.residentId, ids.callId, (c): CallRecord => {
        const checks = addEndChecks(c.conversation?.endChecks, this.endChecks);
        const keep = !callMediaState(c, org?.callMediaRetention, new Date(at)).expired;
        return {
          ...c,
          ...(keep ? { transcript } : {}),
          conversation: {
            endedBy: reason,
            at,
            ...(checks ? { endChecks: checks } : {}),
            ...(this.silenceEscalated && (reason === 'silent_after_greeting' || reason === 'stopped_responding') ? { noResponseEscalated: true } : {}),
          },
          analysisPending: keep,
        };
      });
      saved = updated.analysisPending;
    } catch (err) {
      this.deps.log.error({ ...ids, err: (err as Error).message }, 'failed to save transcript');
    }
    if (saved && this.silenceEscalated && this.resident && this.deps.noResponse && (reason === 'silent_after_greeting' || reason === 'stopped_responding')) {
      try {
        const noResponseCaseId = await this.deps.noResponse.flag({ resident: this.resident, kind: reason, at });
        await this.deps.store.updateCall(ids.residentId, ids.callId, (c) => ({ ...c, conversation: { ...c.conversation!, noResponseCaseId } }));
      } catch (err) {
        // The saved escalation marker lets post-call analysis make the flag if this write failed.
        this.deps.log.error({ ...ids, err: (err as Error).message }, 'failed to flag the unanswered checks');
      }
    }
    // Closed before the analysis is queued: on an emergency the resident waits in silence until
    // Twilio hears the stream has ended and starts the hold message.
    this.socket.close();
    if (saved && this.deps.analysis) {
      try {
        await this.deps.analysis.request(ids.residentId, ids.callId, `s${this.streamNo}`);
      } catch (err) {
        this.deps.log.error({ ...ids, err: (err as Error).message }, 'failed to queue analysis');
      }
    }
    this.deps.log.info({ ...ids, reason, turns: transcript.length, endChecks: this.endChecks }, 'conversation ended');
    // Kept apart from the line above because it is about the transport rather than about the call.
    // One is read when asking what happened to a resident, the other when asking whether resumption
    // and compression do what they were configured to do, which no single call can answer alone.
    this.deps.log.info({ ...ids, sessions: this.liveSessions, ...this.liveStats }, 'Gemini Live session summary');
    await this.reportGateway(reason);

    try {
      const call = await this.deps.store.getCall(ids.residentId, ids.callId);
      const org = this.resident ? await this.deps.store.getOrganization(this.resident.orgId) : null;
      if (!call || callMediaState(call, org?.callMediaRetention, new Date()).expired) {
        this.state = 'done';
        return;
      }
      const uri = await this.deps.recordings.save(`recordings/${ids.residentId}/${ids.callId}-s${this.streamNo}.wav`, this.recorder.toWav());
      await this.deps.store.updateCall(ids.residentId, ids.callId, (c) => ({
        ...c,
        ...(c.audioUri && c.audioUri !== uri ? { extraAudioUris: [...new Set([...(c.extraAudioUris ?? []), uri])] } : { audioUri: uri }),
        ...(c.mediaExpiredAt ? { mediaPurgeDueAt: new Date().toISOString() } : {}),
      }));
    } catch (err) {
      this.deps.log.error({ ...ids, err: (err as Error).message }, 'failed to save recording');
    }
    this.state = 'done';
  }

  /**
   * Tells the rest of the service whether the conversation half of a call is working, so that the
   * next resident's phone is not rung into a fault this call already found. Only this process ever
   * sees what Vertex AI said, and the reason is what decides whether a retry is worth a ring.
   *
   * A call that says nothing either way — the resident hung up before a session was established —
   * is not reported at all. Guessing in either direction is worse than the silence: read as a
   * failure it stops a working service, read as a success it reopens a broken one.
   *
   * Never allowed to throw. A call that reached an emergency has already raised it by this point,
   * and the breaker is an optimization for tomorrow's calls, not a step in this one.
   */
  private async reportGateway(reason: ConversationEnd): Promise<void> {
    const failed = reason === 'gateway_error' && this.liveFailure !== undefined;
    if (!failed && !this.liveReady) return;
    const now = new Date();
    try {
      await this.deps.store.mutateGatewayBreaker((b) =>
        failed ? recordGatewayFailure(b, this.liveFailure, now) : recordGatewaySuccess(b, now),
      );
    } catch (err) {
      this.deps.log.error({ ...this.ids, err: (err as Error).message }, 'failed to record gateway health');
    }
  }
}
