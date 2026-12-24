// Reads Kallan's Goodreads shelves through the public "custom widget" endpoint.
// The shelf RSS feeds need a personal key; this one doesn't.

var UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0 Safari/537.36';

function widgetUrls(userId, shelf) {
  // Goodreads takes the shelf from the label after the user id, so the colon
  // and spaces have to survive: encodeURI leaves ":" alone, encodeURIComponent
  // turns it into %3A and the widget silently falls back to an empty shelf.
  var label = encodeURI("Kallan's bookshelf: " + shelf);
  var qs = '?cover_position=&cover_size=&num_books=5&order=&shelf=&sort=&widget_bg_transparent=';
  return ['https://www.goodreads.com/review/custom_widget/' + userId + '.' + label + qs];
}

// The widget is JavaScript that writes HTML, so undo the string escaping first.
function unwrap(js) {
  return js
    .replace(/\\'/g, "'")
    .replace(/\\"/g, '"')
    .replace(/\\\//g, '/')
    .replace(/\\n/g, '\n')
    .replace(/\\t/g, '\t');
}

function decode(s) {
  return s
    .replace(/&amp;/g, '&')
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .trim();
}

function starsFrom(block) {
  var full = (block.match(/gr_flat_red_star_active/g) || []).length;
  var part = /gr_flat_red_star_(75|50|25)pct/.test(block);
  if (!full && !part) return null;
  var out = '';
  for (var i = 0; i < full; i++) out += '\u2605';
  if (part) out += '\u00BD';
  return out;
}

function parseBooks(html) {
  var blocks = html.split('gr_custom_each_container_').slice(1);
  var books = [];
  for (var i = 0; i < blocks.length; i++) {
    var b = blocks[i];
    var title = b.match(/gr_custom_title_[\s\S]*?<a[^>]*>([\s\S]*?)<\/a>/);
    var author = b.match(/gr_custom_author_[\s\S]*?<a[^>]*>([\s\S]*?)<\/a>/);
    var link = b.match(/gr_custom_title_[\s\S]*?<a[^>]*href="([^"]+)"/);
    if (!title) continue;
    books.push({
      book: decode(title[1]),
      author: author ? decode(author[1]) : null,
      url: link ? decode(link[1]).split('?')[0] : null,
      rating: starsFrom(b),
    });
  }
  return books;
}

function parseListPage(html) {
  var books = [];
  var re = /<a[^>]*class="[^"]*bookTitle[^"]*"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g;
  var m;
  while ((m = re.exec(html)) && books.length < 5) {
    books.push({
      book: decode(m[2].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')),
      author: null,
      url: 'https://www.goodreads.com' + decode(m[1]).split('?')[0],
      rating: null,
    });
  }
  return books;
}

async function grab(url, parse, label, notes, debug) {
  try {
    var r = await fetch(url, { headers: { 'User-Agent': UA, 'Accept': 'text/html,*/*' } });
    var text = await r.text();
    var books = parse(text);
    notes.push({ via: label, status: r.status, length: text.length, found: books.length, head: debug ? text.slice(0, 500) : undefined });
    return books;
  } catch (err) {
    notes.push({ via: label, error: String((err && err.message) || err) });
    return [];
  }
}

async function readShelf(userId, shelf, notes, debug) {
  var books = await grab(widgetUrls(userId, shelf)[0], function (t) { return parseBooks(unwrap(t)); }, 'widget:' + shelf, notes, debug);
  if (books.length) return books;

  var sort = shelf === 'read' ? '&sort=date_read&order=d' : '';
  var listUrl = 'https://www.goodreads.com/review/list/' + userId + '?shelf=' + shelf + '&per_page=5&print=true' + sort;
  return await grab(listUrl, parseListPage, 'list:' + shelf, notes, debug);
}

module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Cache-Control', 's-maxage=1800, stale-while-revalidate');

  if (req.method === 'OPTIONS') return res.status(200).end();

  var userId = process.env.GOODREADS_USER_ID || '13258755';
  var debug = req.query && req.query.debug === '1';
  var notes = [];

  try {
    var reading = await readShelf(userId, 'currently-reading', notes, debug);
    if (reading.length) {
      var now = reading[0];
      now.status = 'reading';
      now.rating = null; // a book in progress hasn't been rated
      if (debug) now.debug = notes;
      return res.json(now);
    }

    var read = await readShelf(userId, 'read', notes, debug);
    if (read.length) {
      var last = read[0];
      last.status = 'finished';
      if (debug) last.debug = notes;
      return res.json(last);
    }

    return res.json({ book: null, error: 'no_books', userId: userId, tried: notes });
  } catch (err) {
    return res.status(500).json({ book: null, error: 'fetch_failed', detail: String((err && err.message) || err), tried: notes });
  }
};
