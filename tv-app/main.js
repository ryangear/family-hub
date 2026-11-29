/* Family Hub for Samsung TVs (Tizen).
 * Shows the hub web page full screen, keeps the TV from going to its screen saver,
 * and copes with Wi-Fi drops. The hub link comes from hub-url.js, which the build
 * script writes from hub-url.txt (never committed: the link is private). */
(function () {
  var URL_ = window.HUB_URL || '';
  var frame = document.getElementById('hub');
  var msg = document.getElementById('msg');
  var loadedAt = 0;

  function show(text, sub) {
    msg.innerHTML = text + (sub ? '<small>' + sub + '</small>' : '');
    msg.classList.remove('hidden');
  }

  function load() {
    if (!URL_) { show('No hub link in this app yet.', 'Put your hub link in tv-app\\hub-url.txt on the computer and build the app again.'); return; }
    if (navigator.onLine === false) { show('Waiting for Wi-Fi…', 'The hub opens as soon as the TV is back online.'); return; }
    frame.classList.remove('hidden');
    frame.src = URL_ + (URL_.indexOf('?') >= 0 ? '&' : '?') + 'tv=1';
    loadedAt = Date.now();
  }
  frame.addEventListener('load', function () { msg.classList.add('hidden'); });

  // Keep the picture on: no screen saver while the hub is open
  try { webapis.appcommon.setScreenSaver(webapis.appcommon.AppCommonScreenSaverState.SCREEN_SAVER_OFF); } catch (e) {}

  // Wi-Fi drops: show a note, reload when it's back
  window.addEventListener('offline', function () { show('Waiting for Wi-Fi…', 'The hub opens as soon as the TV is back online.'); });
  window.addEventListener('online', load);

  // Fresh start once a night (about 3 AM) so new hub versions show up and memory stays low
  setInterval(function () {
    var d = new Date();
    if (d.getHours() === 3 && Date.now() - loadedAt > 2 * 3600 * 1000) load();
  }, 10 * 60 * 1000);

  // Remote control: Back closes the app; the red button (A) or Enter on the message reloads
  document.addEventListener('keydown', function (e) {
    if (e.keyCode === 10009) {                     // Back / Return
      try { tizen.application.getCurrentApplication().exit(); } catch (err) {}
    } else if (e.keyCode === 403 || (e.keyCode === 13 && !msg.classList.contains('hidden'))) {
      load();
    }
  });
  try { tizen.tvinputdevice.registerKey('ColorF0Red'); } catch (e) {}

  load();
})();
