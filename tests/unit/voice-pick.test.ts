/**
 * Unit tests of browser voice selection: Czech never picks macOS novelty voices, prefers premium / enhanced / natural
 * over compact and ignores non-Czech voices; English picks the best English voice (natural, en-US before en-GB) and
 * ignores Czech ones.
 */
import { describe, expect, it } from 'vitest';
import { pickCzechVoice, pickVoice } from '@/voice/client/voice-pick';

const v = (name: string, lang = 'cs-CZ', voiceURI = name) => ({ name, lang, voiceURI });

describe('browser Czech voice selection', () => {
  it('never picks macOS novelty voices', () => {
    expect(pickCzechVoice([v('Eddy (čeština (Česko))'), v('Grandpa (čeština (Česko))'), v('Zuzana')])?.name).toBe('Zuzana');
    expect(pickCzechVoice([v('Rocko (čeština (Česko))')])).toBeUndefined();
  });

  it('prefers premium / enhanced / natural voices over compact ones', () => {
    const compact = v('Zuzana', 'cs-CZ', 'com.apple.voice.compact.cs-CZ.Zuzana');
    const premium = v('Zuzana', 'cs-CZ', 'com.apple.voice.premium.cs-CZ.Zuzana');
    expect(pickCzechVoice([compact, premium])).toBe(premium);
    const edge = v('Microsoft Vlasta Online (Natural) - Czech (Czech)');
    expect(pickCzechVoice([v('Microsoft Jakub - Czech (Czech)'), edge])).toBe(edge);
  });

  it('ignores non-Czech voices', () => {
    expect(pickCzechVoice([v('Samantha', 'en-US'), v('Anna', 'de-DE')])).toBeUndefined();
  });
});

describe('browser English voice selection', () => {
  it('picks the best English voice and never a novelty or non-English one', () => {
    expect(pickVoice([v('Zuzana'), v('Fred', 'en-US'), v('Daniel', 'en-GB')], 'en')?.name).toBe('Daniel');
    const natural = v('Microsoft Aria Online (Natural) - English (United States)', 'en-US');
    expect(pickVoice([v('Samantha', 'en-US'), natural, v('Karen', 'en-AU')], 'en')).toBe(natural);
    expect(pickVoice([v('Karen', 'en-AU'), v('Tom', 'en-US')], 'en')?.name).toBe('Tom');
    expect(pickVoice([v('Zuzana')], 'en')).toBeUndefined();
  });
});
