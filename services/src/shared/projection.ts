import express, { Express } from 'express';
import 'express-async-errors';
import mongoose from 'mongoose';
import { Listener } from './base-listener';
import { publishEvent } from './base-publisher';
import { Subjects } from './subjects';
import { closeHttp, connectBroker, listenHttp, mongoOptions, requiredEnv, shutdownOnSignal } from './runtime';

interface Snapshot {
  kind: string;
  id: string;
  version: number;
  owner: string;
  created: string;
  value: Record<string, unknown> | unknown[] | null;
}

const schema = new mongoose.Schema({
  _id: { type: String, required: true }, kind: String, version: Number,
  owner: String, created: String, value: mongoose.Schema.Types.Mixed,
}, { versionKey: false, minimize: false });
schema.index({ kind: 1, owner: 1, created: -1 });
export const View = mongoose.model('Projection', schema);

export async function serve(subject: Subjects, kinds: string[], routes: (app: Express) => void) {
  const token = requiredEnv('PROJECTION_TOKEN');
  await mongoose.connect(requiredEnv('MONGO_URI'), mongoOptions);
  await View.init();
  const client = await connectBroker();
  function valid(data: unknown): data is Snapshot {
    if (!data || typeof data !== 'object') return false;
    const s = data as Partial<Snapshot>;
    return kinds.includes(s.kind ?? '') && typeof s.id === 'string' && s.id.length > 0 &&
      Number.isSafeInteger(s.version) && Number(s.version) > 0 && typeof s.owner === 'string' &&
      typeof s.created === 'string' && typeof s.value === 'object';
  }
  class Consumer extends Listener<{ subject: Subjects; data: Snapshot }> {
    subject = subject;
    queueGroupName = kinds[0] + '-v1';
    isValid = valid;
    async onMessage(s: Snapshot) {
      // Keep tombstones so a late event cannot resurrect a removed booking or match.
      const key = s.kind + '/' + s.id;
      await View.updateOne({ _id: key }, [{ $replaceWith: {
        $cond: [{ $gt: [s.version, { $ifNull: ['$version', 0] }] },
          { $literal: { _id: key, kind: s.kind, version: s.version, value: s.value, owner: s.owner, created: s.created } },
          '$$ROOT'],
      } }], { upsert: true, updatePipeline: true });
    }
  }
  await new Consumer(client, async (name, sequence) => {
    await mongoose.connection.collection<{ _id: number; subject: string }>('rejected').updateOne({ _id: sequence }, { $set: { subject: name } }, { upsert: true });
  }).listen();
  const app = express();
  app.get('/health/ready', (_req, res) => res.sendStatus(mongoose.connection.readyState === 1 ? 200 : 503));
  app.use((req, res, next) => {
    if (req.get('Authorization') === 'Bearer ' + token) next();
    else res.sendStatus(401);
  });
  app.use(express.json({ limit: '768kb' }));
  app.post('/changes', async (req, res) => {
    const change: unknown = req.body;
    if (!valid(change)) { res.sendStatus(422); return; }
    await publishEvent(client, subject, change);
    // Only release the SQL outbox row once this version is readable.
    const key = change.kind + '/' + change.id;
    for (let i = 0; i < 40; i++) {
      if (await View.exists({ _id: key, version: { $gte: change.version } })) { res.sendStatus(204); return; }
      await new Promise(resolve => setTimeout(resolve, 25));
    }
    res.sendStatus(503);
  });
  routes(app);
  const server = await listenHttp(app, 3000);
  shutdownOnSignal(async () => {
    await closeHttp(server);
    client.close();
    await mongoose.disconnect();
  }, client);
}

export async function single(kind: string, id: string) {
  const row = await View.findById(kind + '/' + id).lean();
  return row?.value;
}
