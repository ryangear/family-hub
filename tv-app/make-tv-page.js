// Builds the TV app's index.html from the hub's own screen (Index.html).
// Usage: node make-tv-page.js <hub link> <output file>
const fs = require('fs'), path = require('path');
const [hubUrl, out] = process.argv.slice(2);
const key = (/[?&]k=([0-9a-f]+)/.exec(hubUrl) || [])[1];
if (!key) throw new Error('The hub link has no key.');
let html = fs.readFileSync(path.join(__dirname, '..', 'Index.html'), 'utf8');
const fills = {
  'JSON.stringify(mode)': JSON.stringify('hub'),
  'JSON.stringify(key)': JSON.stringify(key),
  'JSON.stringify(kidsUrl)': JSON.stringify(''),
  "JSON.stringify(mode === 'hub' ? hubUrl + '&view=setup' : '')": JSON.stringify(hubUrl + '&view=setup')
};
html = html.replace(/<\?!=\s*([\s\S]*?)\s*\?>/g, (m, expr) => {
  if (!(expr in fills)) throw new Error('Unknown template value in Index.html: ' + expr);
  return fills[expr];
});
html = html.replace('<head>', '<head>\n<script src="$WEBAPIS/webapis/webapis.js"></script>\n<script src="hub-url.js"></script>\n<script src="tv-shim.js"></script>');
html = html.replace('<base target="_top">', '');
fs.writeFileSync(out, html);
console.log('TV page written');
