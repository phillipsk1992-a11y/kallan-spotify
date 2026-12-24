// Reads Kallan's Goodreads shelves through the public "custom widget" endpoint.
// The shelf RSS feeds need a personal key; this one doesn't.

var UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0 Safari/537.36';

var DEFAULT_WIDGET = "https://www.goodreads.com/review/custom_widget/13258755.Kallan's%20bookshelf:%20read?cover_position=left&cover_size=small&num_books=1&order=d&shelf=read&show_author=1&show_cover=0&show_rating=1&show_review=0&show_tags=0&show_title=1&sort=date_added&widget_bg_color=FFFFFF&widget_bg_transparent=&widget_border_width=1&widget_id=1798073372&widget_text_color=000000&widget_title_size=medium&widget_width=medium";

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

module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Cache-Control', 's-maxage=1800, stale-while-revalidate');

  if (req.method === 'OPTIONS') return res.status(200).end();

  var url = process.env.GOODREADS_WIDGET_URL || DEFAULT_WIDGET;
  var debug = req.query && req.query.debug === '1';

  try {
    var r = await fetch(url, { headers: { 'User-Agent': UA, 'Accept': '*/*' } });
    var text = await r.text();
    var books = parseBooks(unwrap(text));

    if (!books.length) {
      return res.json({
        book: null,
        error: 'no_books',
        hint: 'The Goodreads widget is serving an empty shelf. Point GOODREADS_WIDGET_URL at a widget configured to show the "read" shelf.',
        status: r.status,
        length: text.length,
        head: debug ? text.slice(0, 500) : undefined,
      });
    }

    var last = books[0];
    last.status = 'finished';
    return res.json(last);
  } catch (err) {
    return res.status(500).json({ book: null, error: 'fetch_failed', detail: String((err && err.message) || err) });
  }
};
