/**
 * UI texts of the voice area, in Czech (cs) and English (en). en must have the same shape (Shape<typeof cs>).
 *
 * - call: the call page /zavolat (intro, call states, controls, reservation notice, online fallback).
 * - activity: assistant state during a call.
 * - providers: tier, name and description per voice provider shown to customers.
 * - realtimeGreeting(greeting): instruction for the realtime model to speak the opening greeting.
 */
import type { Shape } from '.';

export const cs = {
  call: {
    metaTitle: 'Zavolat AI recepční',
    title: 'Zavolat do pekárny',
    introBefore: 'Hovor přijme ',
    introStrong: 'AI asistentka',
    introAfter: '. Pomůže s rezervací, cenami i alergeny. Hovor se nenahrává.',
    bakeryName: 'Pekárna U Kvásku',
    dialing: 'Vytáčím…',
    mode: (tier: string) => `Režim: ${tier}`,
    call: 'Zavolat',
    callAgain: 'Zavolat znovu',
    mute: 'Ztlumit mikrofon',
    unmute: 'Zapnout mikrofon',
    hangUp: 'Zavěsit',
    ended: 'Hovor byl ukončen.',
    interrupted: 'Hovor se přerušil.',
    maxDuration: 'Hovor dosáhl maximální délky.',
    inactivity: 'Hovor byl ukončen pro nečinnost.',
    unavailable: 'AI recepční teď není dostupná.',
    noMicrophone: 'Bez přístupu k mikrofonu hovor nelze uskutečnit.',
    connectFailed: 'Hovor se nepodařilo spojit.',
    noticeCreated: 'Rezervace vytvořena',
    noticeUpdated: 'Rezervace změněna',
    noticeCancelled: 'Rezervace zrušena',
    noticeCode: 'kód',
    noticeAt: (date: string, time: string) => `${date} v ${time}`,
    manage: 'Spravovat rezervaci',
    onlineHint: 'Rezervaci můžete udělat i online.',
    onlineButton: 'Rezervovat online',
  },
  activity: {
    listening: 'Poslouchám…',
    thinking: 'Přemýšlím…',
    speaking: 'Mluví asistentka',
    muted: 'Mikrofon je ztlumený',
  },
  providers: {
    'browser-gemini': { tier: 'Economy', name: 'Prohlížeč + Gemini', description: 'Rozpoznání a syntéza řeči v prohlížeči, Gemini pro konverzaci. Nejlevnější, nejlépe v Chrome.' },
    'openai-pipeline': { tier: 'Standard', name: 'OpenAI STT → LLM → TTS', description: 'Přepis řeči, textový model a syntéza řeči od OpenAI. Lepší hlas, střídavá konverzace.' },
    'openai-realtime': { tier: 'Premium', name: 'OpenAI Realtime (WebRTC)', description: 'Plynulý hovor s nízkou latencí a možností skočit asistentce do řeči.' },
  },
  realtimeGreeting: (greeting: string) => `Pozdrav zákazníka touto větou: „${greeting}“`,
};

export const en: Shape<typeof cs> = {
  call: {
    metaTitle: 'Call the AI receptionist',
    title: 'Call the bakery',
    introBefore: 'The call is answered by an ',
    introStrong: 'AI assistant',
    introAfter: '. She can help with reservations, prices and allergens. The call is not recorded.',
    bakeryName: 'Pekárna U Kvásku',
    dialing: 'Dialling…',
    mode: (tier: string) => `Mode: ${tier}`,
    call: 'Call',
    callAgain: 'Call again',
    mute: 'Mute microphone',
    unmute: 'Unmute microphone',
    hangUp: 'Hang up',
    ended: 'The call has ended.',
    interrupted: 'The call was interrupted.',
    maxDuration: 'The call reached its maximum length.',
    inactivity: 'The call was ended due to inactivity.',
    unavailable: 'The AI receptionist is not available right now.',
    noMicrophone: 'The call cannot be made without access to the microphone.',
    connectFailed: 'The call could not be connected.',
    noticeCreated: 'Reservation created',
    noticeUpdated: 'Reservation changed',
    noticeCancelled: 'Reservation cancelled',
    noticeCode: 'code',
    noticeAt: (date: string, time: string) => `${date} at ${time}`,
    manage: 'Manage reservation',
    onlineHint: 'You can also make a reservation online.',
    onlineButton: 'Reserve online',
  },
  activity: {
    listening: 'Listening…',
    thinking: 'Thinking…',
    speaking: 'The assistant is speaking',
    muted: 'Microphone is muted',
  },
  providers: {
    'browser-gemini': { tier: 'Economy', name: 'Browser + Gemini', description: 'Speech recognition and synthesis in the browser, Gemini for the conversation. The cheapest, works best in Chrome.' },
    'openai-pipeline': { tier: 'Standard', name: 'OpenAI STT → LLM → TTS', description: 'Speech transcription, text model and speech synthesis by OpenAI. A better voice, turn-based conversation.' },
    'openai-realtime': { tier: 'Premium', name: 'OpenAI Realtime (WebRTC)', description: 'A fluent low-latency call where you can interrupt the assistant.' },
  },
  realtimeGreeting: (greeting: string) => `Greet the customer with exactly this sentence: "${greeting}"`,
};
