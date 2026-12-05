import * as Sentry from '@sentry/nestjs';
import { nodeProfilingIntegration } from '@sentry/profiling-node';

// This is a sentry-made file. Idk what it does, probably don't touch it.
if (process.env.NODE_ENV === 'production') {
  console.log('Initializing Sentry on Server');
  Sentry.init({
    dsn: 'https://f61b5e5123c15b571f04c69fcf8702f4@o4508000643252224.ingest.us.sentry.io/4508000797392896',
    integrations: [nodeProfilingIntegration()],
    // Tracing
    tracesSampleRate: 1.0, //  Capture 100% of the transactions

    // Sentry 11 replaced profilesSampleRate with session-based profiling.
    profileSessionSampleRate: 1.0,
    profileLifecycle: 'trace',
  });
}
