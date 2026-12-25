/* باركود Code 39 حقيقي مرسوم كـ SVG */
(function () {
  'use strict';
  const P = {
    '0':'nnnwwnwnn','1':'wnnwnnnnw','2':'nnwwnnnnw','3':'wnwwnnnnn','4':'nnnwwnnnw',
    '5':'wnnwwnnnn','6':'nnwwwnnnn','7':'nnnwnnwnw','8':'wnnwnnwnn','9':'nnwwnnwnn',
    'A':'wnnnnwnnw','B':'nnwnnwnnw','C':'wnwnnwnnn','D':'nnnnwwnnw','E':'wnnnwwnnn',
    'F':'nnwnwwnnn','G':'nnnnnwwnw','H':'wnnnnwwnn','I':'nnwnnwwnn','J':'nnnnwwwnn',
    'K':'wnnnnnnww','L':'nnwnnnnww','M':'wnwnnnnwn','N':'nnnnwnnww','O':'wnnnwnnwn',
    'P':'nnwnwnnwn','Q':'nnnnnnwww','R':'wnnnnnwwn','S':'nnwnnnwwn','T':'nnnnwnwwn',
    'U':'wwnnnnnnw','V':'nwwnnnnnw','W':'wwwnnnnnn','X':'nwnnwnnnw','Y':'wwnnwnnnn',
    'Z':'nwwnwnnnn','-':'nwnnnnwnw','.':'wwnnnnwnn',' ':'nwwnnnwnn','*':'nwnnwnwnn',
    '+':'nwnnnwnwn','$':'nwnwnwnnn','/':'nwnwnnnwn','%':'nnnwnwnwn'
  };
  // تحقق بنيوي: كل رمز من 9 عناصر و3 عريضة
  Object.keys(P).forEach(function (k) {
    const p = P[k];
    if (p.length !== 9 || (p.match(/w/g) || []).length !== 3) {
      throw new Error('Code39 pattern invalid for ' + k);
    }
  });

  function svg(value, opts) {
    opts = opts || {};
    const narrow = opts.narrow || 1;
    const wide = narrow * 3;
    const height = opts.height || 44;
    const text = String(value).toUpperCase().replace(/[^0-9A-Z\-. $/+%]/g, '');
    const full = '*' + text + '*';
    let x = 0;
    const bars = [];
    for (let i = 0; i < full.length; i++) {
      const pat = P[full[i]] || P['-'];
      for (let j = 0; j < 9; j++) {
        const w = pat[j] === 'w' ? wide : narrow;
        const isBar = j % 2 === 0;
        if (isBar) bars.push('<rect x="' + x.toFixed(2) + '" y="0" width="' + w + '" height="' + height + '"/>');
        x += w;
      }
      x += narrow; // مسافة بين الرموز
    }
    const total = x;
    return '<svg viewBox="0 0 ' + total + ' ' + height + '" preserveAspectRatio="none" ' +
      'xmlns="http://www.w3.org/2000/svg" role="img" aria-label="' + text + '">' +
      '<g fill="#111">' + bars.join('') + '</g></svg>';
  }

  window.MS_BARCODE = svg;
})();
