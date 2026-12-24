module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Cache-Control', 's-maxage=600, stale-while-revalidate');

  if (req.method === 'OPTIONS') return res.status(200).end();

  var userId = process.env.GOODREADS_USER_ID || '13258755';
  var rssKey = process.env.GOODREADS_RSS_KEY || '';
  var debug = req.query && req.query.debug === '1';

  function feed(shelf) {
    var u = 'https://www.goodreads.com/review/list_rss/' + userId + '?shelf=' + shelf;
    if (rssKey) u += '&key=' + encodeURIComponent(rssKey);
    return u;
  }

  // Goodreads serves an empty page to unknown clients, so look like a browser.
  var headers = {
    'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0 Safari/537.36',
    'Accept': 'application/rss+xml, application/xml;q=0.9, */*;q=0.8',
  };

  var notes = [];

  try {
    for (var i = 0; i < 2; i++) {
      var shelf = i === 0 ? 'currently-reading' : 'read';
      var url = feed(shelf);
      var response = await fetch(url, { headers: headers });
      var text = await response.text();

      notes.push({
        shelf: shelf,
        status: response.status,
        length: text.length,
        items: (text.match(/<item>/g) || []).length,
        head: debug ? text.slice(0, 300) : undefined,
      });

      var itemMatch = text.match(/<item>([\s\S]*?)<\/item>/);
      if (itemMatch) {
        var parsed = parseItem(itemMatch[1]);
        parsed.status = i === 0 ? 'reading' : 'finished';
        if (debug) parsed.debug = notes;
        return res.json(parsed);
      }
    }

    return res.json({
      book: null,
      error: 'no_items',
      hasKey: Boolean(rssKey),
      userId: userId,
      tried: notes,
    });
  } catch (err) {
    return res.status(500).json({ book: null, error: 'fetch_failed', detail: String(err && err.message || err), tried: notes });
  }
};

function parseItem(item) {
  var titleMatch = item.match(/<title><!\[CDATA\[([\s\S]*?)\]\]><\/title>/) || item.match(/<title>([\s\S]*?)<\/title>/);
  var authorMatch = item.match(/<author_name>([\s\S]*?)<\/author_name>/);
  var linkMatch = item.match(/<link>([\s\S]*?)<\/link>/);
  var ratingMatch = item.match(/<user_rating>(\d+)<\/user_rating>/);
  var readAtMatch = item.match(/<user_read_at><!\[CDATA\[([\s\S]*?)\]\]><\/user_read_at>/) || item.match(/<user_read_at>([\s\S]*?)<\/user_read_at>/);

  var title = titleMatch ? titleMatch[1].trim() : null;
  var author = authorMatch ? authorMatch[1].trim() : null;
  var link = linkMatch ? linkMatch[1].trim() : null;
  var rating = ratingMatch ? parseInt(ratingMatch[1], 10) : 0;
  var readAt = readAtMatch ? readAtMatch[1].trim() : null;

  var stars = null;
  if (rating > 0) {
    stars = '';
    for (var i = 0; i < rating; i++) {
      stars += '\u2605';
    }
  }

  return {
    book: title,
    author: author,
    url: link,
    rating: stars,
    readAt: readAt,
  };
}
