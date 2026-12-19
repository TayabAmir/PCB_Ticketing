import { serve, View } from './shared/projection';
import { Subjects } from './shared/subjects';

serve(Subjects.Orders, ['booking'], app => {
  app.get('/users/:id/bookings', async (req, res) => {
    const rows = await View.find({ kind: 'booking', owner: req.params.id, value: { $ne: null } })
      .sort({ created: -1, _id: -1 }).lean();
    res.json(rows.map(row => row.value));
  });
}).catch(error => { console.error(error); process.exit(1); });
