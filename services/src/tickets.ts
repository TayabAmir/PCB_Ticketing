import { serve, single, View } from './shared/projection';
import { Subjects } from './shared/subjects';

serve(Subjects.Tickets, ['event', 'day'], app => {
  app.get('/events', async (_req, res) => {
    const rows = await View.find({ kind: 'event', value: { $ne: null } }).sort({ _id: 1 }).lean();
    res.json(rows.map(row => row.value));
  });
  app.get('/events/:id', async (req, res) => {
    const value = await single('event', req.params.id);
    if (!value) { res.sendStatus(404); return; }
    const { venue_id, ...detail } = value;
    res.json(detail);
  });
  app.get('/days/:id', async (req, res) => {
    const value = await single('day', req.params.id);
    if (value == null) res.sendStatus(404);
    else res.json(value);
  });
}).catch(error => { console.error(error); process.exit(1); });
