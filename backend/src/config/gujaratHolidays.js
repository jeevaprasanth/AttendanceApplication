/**
 * Official Public Holidays declared by the General Administration Department (GAD),
 * Government of Gujarat.
 *
 * Strictly uses published official GAD notifications only.
 * Unverified future years return `verified: false` with an empty list.
 */

const VERIFIED_GUJARAT_HOLIDAYS = {
  2026: {
    sourceNotification: 'GAD Notification No. GS/22/2025/JSR/2025/509/GH (27 Nov 2025)',
    holidays: [
      { holiday_date: '2026-01-14', holiday_name: 'Makar Sankranti' },
      { holiday_date: '2026-01-26', holiday_name: 'Republic Day' },
      { holiday_date: '2026-03-04', holiday_name: 'Holi 2nd Day - Dhuleti' },
      { holiday_date: '2026-03-19', holiday_name: 'Chetichand' },
      { holiday_date: '2026-03-21', holiday_name: 'Ramjan-Eid (Eid-Ul-Fitra)' },
      { holiday_date: '2026-03-26', holiday_name: 'Shree Ram Navmi' },
      { holiday_date: '2026-03-31', holiday_name: 'Mahavir Janma Kalyanak' },
      { holiday_date: '2026-04-03', holiday_name: 'Good Friday' },
      { holiday_date: '2026-04-14', holiday_name: "Dr. Baba Saheb Ambedkar's Birthday" },
      { holiday_date: '2026-05-27', holiday_name: 'Eid-Ul-Adha (Bakri-Eid)' },
      { holiday_date: '2026-06-26', holiday_name: 'Muharram (Ashoora)' },
      { holiday_date: '2026-08-15', holiday_name: 'Independence Day / Parsi New Year (Pateti)' },
      { holiday_date: '2026-08-26', holiday_name: "Eid-e-Meeladunnabi (Prophet Mohammad's Birthday)" },
      { holiday_date: '2026-08-28', holiday_name: 'Raksha Bandhan' },
      { holiday_date: '2026-09-04', holiday_name: 'Janmashtami (Shravan Vad-8)' },
      { holiday_date: '2026-09-15', holiday_name: 'Samvatsari (Chaturthi Paksha)' },
      { holiday_date: '2026-10-02', holiday_name: "Mahatma Gandhi's Birthday" },
      { holiday_date: '2026-10-20', holiday_name: 'Dusshera (Vijaya Dashmi)' },
      { holiday_date: '2026-10-31', holiday_name: "Sardar Vallabhbhai Patel's Birthday" },
      { holiday_date: '2026-11-10', holiday_name: 'Vikram Samvat New Year Day' },
      { holiday_date: '2026-11-11', holiday_name: 'Bhai Bij' },
      { holiday_date: '2026-11-24', holiday_name: "Guru Nanak's Birthday" },
      { holiday_date: '2026-12-25', holiday_name: 'Christmas' },
    ],
  },
  2027: {
    sourceNotification: 'GAD Notification No. GS/34/2026/GAD/PBH/e-file/1/2026/4611/Protocol (4 Nov 2026)',
    holidays: [
      { holiday_date: '2027-01-14', holiday_name: 'Makar Sankranti (Uttarayan)' },
      { holiday_date: '2027-01-26', holiday_name: 'Republic Day' },
      { holiday_date: '2027-03-06', holiday_name: 'Maha Shivratri' },
      { holiday_date: '2027-03-10', holiday_name: 'Ramjan-Eid (Eid-ul-Fitr)' },
      { holiday_date: '2027-03-23', holiday_name: 'Holi 2nd Day (Dhuleti)' },
      { holiday_date: '2027-03-26', holiday_name: 'Good Friday' },
      { holiday_date: '2027-04-07', holiday_name: 'Cheti Chand' },
      { holiday_date: '2027-04-14', holiday_name: 'Dr. Babasaheb Ambedkar Jayanti' },
      { holiday_date: '2027-04-15', holiday_name: 'Shree Ram Navmi' },
      { holiday_date: '2027-04-19', holiday_name: 'Mahavir Janma Kalyanak' },
      { holiday_date: '2027-05-17', holiday_name: 'Bakri-Eid (Eid-ul-Adha)' },
      { holiday_date: '2027-06-16', holiday_name: 'Muharram (Ashoora)' },
      { holiday_date: '2027-08-17', holiday_name: 'Raksha Bandhan' },
      { holiday_date: '2027-08-25', holiday_name: 'Janmashtami (Shravan Vad-8)' },
      { holiday_date: '2027-09-04', holiday_name: 'Samvatsari (Chaturthi Paksha)' },
      { holiday_date: '2027-10-02', holiday_name: 'Mahatma Gandhi Jayanti' },
      { holiday_date: '2027-10-29', holiday_name: 'Diwali' },
      { holiday_date: '2027-10-30', holiday_name: 'Vikram Samvat New Year Day' },
    ],
  },
};

export function getGujaratHolidaysForYear(year) {
  const y = Number(year);
  const entry = VERIFIED_GUJARAT_HOLIDAYS[y];
  if (!entry) {
    return {
      year: y,
      verified: false,
      sourceNotification: null,
      holidays: [],
      message: `Verified Gujarat Government holiday list for ${y} is not yet published/configured. Use "+ Add Holiday" to configure company holidays manually.`,
    };
  }
  return {
    year: y,
    verified: true,
    sourceNotification: entry.sourceNotification,
    holidays: entry.holidays.map((h) => ({
      ...h,
      description: `Gujarat Govt Public Holiday (${entry.sourceNotification})`,
      holiday_type: 'GUJARAT_GOVT',
    })),
    message: null,
  };
}
