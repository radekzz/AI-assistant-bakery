/**
 * Route handler for `/api/inngest` (GET, POST, PUT): serves the Inngest functions; maxDuration 60 s.
 * Notes: exempt from the demo gate; requests are authenticated with INNGEST_SIGNING_KEY by the SDK.
 */
import { serve } from 'inngest/next';
import { inngest } from '@/events/inngest';
import { functions } from '@/events/functions';

export const { GET, POST, PUT } = serve({ client: inngest, functions });

export const maxDuration = 60;
