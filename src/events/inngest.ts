/**
 * Inngest client. Locally it talks to the Inngest Dev Server (INNGEST_DEV=1); in production it
 * uses INNGEST_EVENT_KEY / INNGEST_SIGNING_KEY from the environment.
 */
import { Inngest } from 'inngest';

export const inngest = new Inngest({ id: 'bakeplan' });
