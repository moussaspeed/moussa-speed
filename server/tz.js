/* تواريخ الشركة بتوقيت القاهرة — اليوم بيبدأ ١٢ بالليل بتوقيت مصر */
'use strict';
const TZ = process.env.COMPANY_TZ || 'Africa/Cairo';

const pad = (n) => String(n).padStart(2, '0');

function partsIn(date, tz) {
  const dtf = new Intl.DateTimeFormat('en-US', {
    timeZone: tz, hour12: false,
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit'
  });
  const out = {};
  dtf.formatToParts(date).forEach((p) => { out[p.type] = p.value; });
  return out;
}

function offsetMinutes(date, tz) {
  const p = partsIn(date, tz);
  const asUtc = Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day),
    Number(p.hour) % 24, Number(p.minute), Number(p.second));
  return (asUtc - date.getTime()) / 60000;
}

/* التاريخ المحلي (YYYY-MM-DD) لتوقيت الشركة */
function todayInTz(tz) {
  const p = partsIn(new Date(), tz || TZ);
  return p.year + '-' + p.month + '-' + p.day;
}

/* أول لحظة في اليوم المحلي، معبّر عنها UTC */
function dayStartIso(dateStr, tz) {
  const zone = tz || TZ;
  const [y, m, d] = String(dateStr).split('-').map(Number);
  const guess = Date.UTC(y, m - 1, d, 0, 0, 0);
  const off = offsetMinutes(new Date(guess), zone);
  return new Date(guess - off * 60000).toISOString();
}

function dayEndIso(dateStr, tz) {
  const [y, m, d] = String(dateStr).split('-').map(Number);
  const next = new Date(Date.UTC(y, m - 1, d + 1, 0, 0, 0));
  const nextStr = next.toISOString().slice(0, 10);
  return new Date(new Date(dayStartIso(nextStr, tz)).getTime() - 1).toISOString();
}

function validDate(s) {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));
}

module.exports = { TZ, todayInTz, dayStartIso, dayEndIso, validDate };
