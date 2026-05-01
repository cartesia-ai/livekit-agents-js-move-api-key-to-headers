// SPDX-FileCopyrightText: 2026 LiveKit, Inc.
//
// SPDX-License-Identifier: Apache-2.0
import {
  type JobContext,
  type JobProcess,
  ServerOptions,
  cli,
  defineAgent,
  log,
  metrics,
  voice,
} from '@livekit/agents';
import * as cartesia from '@livekit/agents-plugin-cartesia';
import * as deepgram from '@livekit/agents-plugin-deepgram';
import * as google from '@livekit/agents-plugin-google';
import * as livekit from '@livekit/agents-plugin-livekit';
import * as silero from '@livekit/agents-plugin-silero';
import { BackgroundVoiceCancellation } from '@livekit/noise-cancellation-node';
import { fileURLToPath } from 'node:url';

export default defineAgent({
  prewarm: async (proc: JobProcess) => {
    proc.userData.vad = await silero.VAD.load();
  },
  entry: async (ctx: JobContext) => {
    const agent = new voice.Agent({
      instructions:
        'You are a helpful voice assistant. Keep responses short and conversational so we can ' +
        'exercise the streaming Cartesia WebSocket TTS plugin.',
    });

    const logger = log();
    const vad = ctx.proc.userData.vad! as silero.VAD;

    const session = new voice.AgentSession({
      vad,
      stt: new deepgram.STT({
        model: 'nova-3',
        language: 'en-US',
      }),
      llm: new google.LLM({
        model: 'gemini-2.5-flash',
      }),
      // Exercises the streaming WebSocket path in plugins/cartesia/src/tts.ts
      // (SynthesizeStream). Set CARTESIA_API_KEY in the environment.
      tts: new cartesia.TTS({
        model: 'sonic-3',
      }),
      turnDetection: new livekit.turnDetector.MultilingualModel(),
      useTtsAlignedTranscript: true,
    });

    session.on(voice.AgentSessionEventTypes.MetricsCollected, (ev) => {
      metrics.logMetrics(ev.metrics);
    });

    ctx.addShutdownCallback(async () => {
      logger.info({ usage: session.usage }, 'Session usage summary');
    });

    await session.start({
      agent,
      room: ctx.room,
      inputOptions: {
        noiseCancellation: BackgroundVoiceCancellation(),
      },
    });

    session.say('Hello! I am running on Cartesia WebSocket TTS. How can I help?');
  },
});

cli.runApp(new ServerOptions({ agent: fileURLToPath(import.meta.url) }));
