import express from 'express';
import { store } from '../db/dataStore.js';
import { requireAuth, requirePasswordChanged, requireRole } from '../middleware/auth.js';
import { getGujaratHolidaysForYear } from '../config/gujaratHolidays.js';

const router = express.Router();

router.get('/', requireAuth, requirePasswordChanged, async (req, res) => {
  try {
    const year = Number(req.query.year) || new Date().getFullYear();
    const holidays = await store.getHolidays();
    const gujaratHolidays = getGujaratHolidaysForYear(year);
    res.json({ holidays, gujaratHolidays });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.put('/gujarat-policy', requireAuth, requirePasswordChanged, requireRole('ADMIN'), async (req, res) => {
  try {
    const year = Number(req.body?.year);
    const selectedDates = Array.isArray(req.body?.selectedDates)
      ? req.body.selectedDates.map((d) => String(d).slice(0, 10))
      : [];

    if (!Number.isInteger(year) || year < 2000 || year > 2100) {
      return res.status(400).json({ error: 'Valid year is required.' });
    }

    const gujaratInfo = getGujaratHolidaysForYear(year);
    if (!gujaratInfo.verified) {
      return res.status(400).json({ error: gujaratInfo.message || 'Unverified holiday year.' });
    }

    const selectedSet = new Set(selectedDates);
    const chosen = gujaratInfo.holidays.filter((h) => selectedSet.has(h.holiday_date));
    await store.syncGujaratObservedHolidays(year, chosen);

    const holidays = await store.getHolidays();
    res.json({ holidays, gujaratHolidays: gujaratInfo });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.post('/', requireAuth, requirePasswordChanged, requireRole('ADMIN'), async (req, res) => {
  try {
    const { holiday_name, holiday_date, description } = req.body || {};
    if (!String(holiday_name || '').trim() || !String(holiday_date || '').trim()) {
      return res.status(400).json({ error: 'Holiday Name and Holiday Date are required.' });
    }
    const created = await store.createHoliday({
      holiday_name,
      holiday_date,
      description,
      holiday_type: 'COMPANY',
    });
    res.status(201).json({ holiday: created });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.patch('/:id', requireAuth, requirePasswordChanged, requireRole('ADMIN'), async (req, res) => {
  try {
    const { holiday_name, holiday_date, description } = req.body || {};
    if (!String(holiday_name || '').trim() || !String(holiday_date || '').trim()) {
      return res.status(400).json({ error: 'Holiday Name and Holiday Date are required.' });
    }
    const updated = await store.updateHoliday(req.params.id, { holiday_name, holiday_date, description });
    if (!updated) return res.status(404).json({ error: 'Holiday not found' });
    res.json({ holiday: updated });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.delete('/:id', requireAuth, requirePasswordChanged, requireRole('ADMIN'), async (req, res) => {
  try {
    await store.deleteHoliday(req.params.id);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
