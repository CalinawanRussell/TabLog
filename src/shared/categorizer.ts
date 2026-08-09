import type { TabCategory } from './types';

/**
 * Rule-based domain categorizer.
 * No AI, no external calls — deterministic and offline.
 * Extend the domain lists as needed.
 */

const CATEGORY_RULES: Array<{ category: TabCategory; domains: string[]; keywords: string[] }> = [
  {
    category: 'development',
    domains: [
      'github.com', 'gitlab.com', 'bitbucket.org',
      'stackoverflow.com', 'stackexchange.com',
      'npmjs.com', 'pypi.org', 'crates.io', 'packagist.org',
      'developer.mozilla.org', 'mdn.io',
      'developer.chrome.com', 'developers.google.com',
      'docs.microsoft.com', 'learn.microsoft.com',
      'vercel.com', 'netlify.com', 'heroku.com', 'railway.app',
      'codepen.io', 'codesandbox.io', 'replit.com', 'jsfiddle.net',
      'typescript-lang.org', 'reactjs.org', 'react.dev',
      'vuejs.org', 'angular.io', 'svelte.dev',
      'tailwindcss.com', 'getbootstrap.com',
      'nodejs.org', 'deno.land', 'bun.sh',
      'docker.com', 'hub.docker.com',
      'aws.amazon.com', 'console.aws.amazon.com',
      'cloud.google.com', 'portal.azure.com',
      'jira.atlassian.com', 'confluence.atlassian.com',
      'linear.app', 'notion.so',
      'vite.dev', 'vitejs.dev',
      'api.github.com',
      'raw.githubusercontent.com',
      'gist.github.com',
    ],
    keywords: ['github', 'gitlab', 'stackoverflow', 'developer', 'docs', 'npm', 'api', 'sdk', 'cli'],
  },
  {
    category: 'research',
    domains: [
      'google.com', 'bing.com', 'duckduckgo.com', 'search.yahoo.com',
      'scholar.google.com',
      'wikipedia.org', 'wikimedia.org',
      'wolframalpha.com',
      'arxiv.org', 'semanticscholar.org', 'pubmed.ncbi.nlm.nih.gov',
      'researchgate.net', 'academia.edu',
      'quora.com', 'reddit.com',
    ],
    keywords: ['search', 'wiki', 'research', 'scholar', 'paper', 'journal'],
  },
  {
    category: 'education',
    domains: [
      'coursera.org', 'udemy.com', 'edx.org', 'khanacademy.org',
      'pluralsight.com', 'linkedin.com/learning', 'skillshare.com',
      'freecodecamp.org', 'theodinproject.com', 'frontendmasters.com',
      'egghead.io', 'laracasts.com',
      'brilliant.org', 'codecademy.com',
      'learn.microsoft.com', 'aws.training',
      'youtube.com/watch', // Often educational — context-dependent
    ],
    keywords: ['learn', 'course', 'tutorial', 'training', 'lesson', 'lecture', 'study'],
  },
  {
    category: 'shopping',
    domains: [
      'amazon.com', 'amazon.co.uk', 'amazon.ca', 'amazon.com.au',
      'ebay.com', 'etsy.com',
      'shopify.com', 'shop.app',
      'walmart.com', 'target.com', 'bestbuy.com',
      'newegg.com', 'bhphotovideo.com',
      'aliexpress.com', 'alibaba.com',
      'lazada.com', 'shopee.ph', 'shopee.com',
      'zalando.com', 'asos.com',
    ],
    keywords: ['shop', 'store', 'buy', 'cart', 'checkout', 'order', 'product'],
  },
  {
    category: 'entertainment',
    domains: [
      'youtube.com', 'youtu.be',
      'netflix.com', 'hulu.com', 'disneyplus.com', 'hbomax.com', 'max.com',
      'primevideo.com', 'peacocktv.com', 'paramountplus.com',
      'twitch.tv', 'kick.com',
      'spotify.com', 'music.apple.com', 'soundcloud.com',
      'tiktok.com',
      'imdb.com', 'rottentomatoes.com',
      '9gag.com', 'ifunny.co',
      'crunchyroll.com', 'funimation.com',
    ],
    keywords: ['watch', 'stream', 'video', 'movie', 'music', 'podcast', 'game'],
  },
  {
    category: 'social',
    domains: [
      'twitter.com', 'x.com',
      'facebook.com', 'instagram.com', 'threads.net',
      'linkedin.com',
      'discord.com', 'slack.com',
      'telegram.org', 'web.telegram.org',
      'whatsapp.com', 'web.whatsapp.com',
      'pinterest.com', 'tumblr.com',
      'mastodon.social', 'bsky.app',
    ],
    keywords: ['social', 'chat', 'message', 'feed', 'profile', 'timeline'],
  },
  {
    category: 'productivity',
    domains: [
      'gmail.com', 'mail.google.com',
      'calendar.google.com', 'docs.google.com', 'drive.google.com',
      'sheets.google.com', 'slides.google.com',
      'outlook.live.com', 'outlook.office.com', 'office.com',
      'notion.so', 'obsidian.md',
      'todoist.com', 'trello.com', 'asana.com', 'basecamp.com',
      'figma.com', 'miro.com',
      'airtable.com', 'clickup.com',
      'zoom.us', 'meet.google.com', 'teams.microsoft.com',
    ],
    keywords: ['email', 'calendar', 'doc', 'sheet', 'meeting', 'task', 'project'],
  },
  {
    category: 'news',
    domains: [
      'bbc.com', 'bbc.co.uk',
      'cnn.com', 'foxnews.com', 'msnbc.com', 'nbcnews.com',
      'nytimes.com', 'washingtonpost.com', 'theguardian.com',
      'reuters.com', 'apnews.com', 'bloomberg.com',
      'techcrunch.com', 'theverge.com', 'wired.com', 'arstechnica.com',
      'hackernews.com', 'news.ycombinator.com',
      'medium.com', 'substack.com',
    ],
    keywords: ['news', 'article', 'blog', 'post', 'magazine', 'press'],
  },
];

/**
 * Returns a category for a given domain/url.
 * Falls back to 'other' if no rule matches.
 */
export function categorize(domain: string, url: string, title: string): TabCategory {
  const normalizedDomain = domain.toLowerCase().replace(/^www\./, '');
  const normalizedUrl = url.toLowerCase();
  const normalizedTitle = title.toLowerCase();

  for (const rule of CATEGORY_RULES) {
    // Check exact domain match
    if (rule.domains.some((d) => normalizedDomain === d || normalizedDomain.endsWith('.' + d))) {
      return rule.category;
    }

    // Check if domain contains a keyword (for subdomains like docs.github.com)
    if (rule.keywords.some((k) => normalizedDomain.includes(k))) {
      return rule.category;
    }

    // Check URL path for keyword hints
    if (rule.keywords.some((k) => normalizedUrl.includes(k))) {
      return rule.category;
    }

    // Check page title for keyword hints (lower confidence, last resort per rule)
    if (rule.keywords.some((k) => normalizedTitle.includes(k))) {
      return rule.category;
    }
  }

  return 'other';
}

/**
 * Extract the registrable domain from a URL.
 * e.g. "https://docs.github.com/en" → "github.com"
 */
export function extractDomain(url: string): string {
  try {
    const { hostname } = new URL(url);
    // Strip common subdomains for grouping purposes
    const parts = hostname.split('.');
    if (parts.length >= 2) {
      return parts.slice(-2).join('.');
    }
    return hostname;
  } catch {
    return '';
  }
}

/** Human-readable label for a category */
export const CATEGORY_LABELS: Record<TabCategory, string> = {
  development: 'Development',
  research: 'Research',
  education: 'Education',
  shopping: 'Shopping',
  entertainment: 'Entertainment',
  social: 'Social',
  productivity: 'Productivity',
  news: 'News',
  other: 'Other',
};

/** Emoji icon for a category */
export const CATEGORY_ICONS: Record<TabCategory, string> = {
  development: '💻',
  research: '🔎',
  education: '📚',
  shopping: '🛒',
  entertainment: '🎬',
  social: '💬',
  productivity: '📋',
  news: '📰',
  other: '🌐',
};
