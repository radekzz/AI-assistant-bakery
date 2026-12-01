/** Unit tests of browser Czech voice selection: never macOS novelty voices, premium / enhanced / natural over compact, non-Czech ignored. */
import { describe, expect, it } from 'vitest';
import { pickCzechVoice } from '@/voice/client/voice-pick';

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
