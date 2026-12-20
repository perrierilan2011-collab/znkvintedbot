(function () {
  var theme = 'dark';
  try {
    var raw = localStorage.getItem('znk-cookie-consent');
    var consent = raw ? JSON.parse(raw) : null;
    if (consent && consent.preferences !== false) {
      var stored = localStorage.getItem('znk-theme');
      if (stored === 'light' || stored === 'dark') theme = stored;
    }
  } catch (error) {
    theme = 'dark';
  }
  document.documentElement.setAttribute('data-theme', theme);
  document.documentElement.style.colorScheme = theme;
})();
