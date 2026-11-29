/* Family Hub TV app: lets the hub's own screen (Index.html, copied in at build
 * time) run on the TV without Google's page around it. The screen normally asks
 * Google for its data through google.script.run; here that is answered from the
 * hub's data address instead. Changing things (ticking tasks, adding items) is
 * done from a phone or computer, so the TV only reads.
 */
(function () {
  var DATA_URL = (window.HUB_URL || '') + '&api=hub';

  function call(name, args, ok, fail) {
    if (name !== 'getHubData') {
      setTimeout(function () { fail && fail(new Error('Change this from your phone or computer.')); }, 0);
      return;
    }
    fetch(DATA_URL + '&t=' + Date.now(), { cache: 'no-store', redirect: 'follow' })
      .then(function (r) { if (!r.ok) throw new Error('Google answered ' + r.status); return r.json(); })
      .then(function (d) { if (d && d.error) throw new Error(d.error); ok && ok(d); })
      .catch(function (e) { fail && fail(e); });
  }

  function runner(ok, fail) {
    return new Proxy({}, {
      get: function (t, name) {
        if (name === 'withSuccessHandler') return function (f) { return runner(f, fail); };
        if (name === 'withFailureHandler') return function (f) { return runner(ok, f); };
        if (name === 'withUserObject') return function () { return runner(ok, fail); };
        return function () { call(name, [].slice.call(arguments), ok, fail); };
      }
    });
  }
  window.google = { script: { run: runner(null, null) } };

  // Keep the picture on while the hub is showing
  try { webapis.appcommon.setScreenSaver(webapis.appcommon.AppCommonScreenSaverState.SCREEN_SAVER_OFF); } catch (e) {}

  // Back on the remote closes the app
  document.addEventListener('keydown', function (e) {
    if (e.keyCode === 10009) { try { tizen.application.getCurrentApplication().exit(); } catch (err) {} }
  });

  // A fresh start once a night (about 3 AM) keeps the TV's memory tidy
  var started = Date.now();
  setInterval(function () { if (new Date().getHours() === 3 && Date.now() - started > 2 * 3600 * 1000) location.reload(); }, 10 * 60 * 1000);
})();
