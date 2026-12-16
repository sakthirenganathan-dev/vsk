'use strict';

const categoryModel = require('../models/categoryModel');
const menuItemModel = require('../models/menuItemModel');
const packageModel = require('../models/packageModel');
const galleryModel = require('../models/galleryModel');
const reviewModel = require('../models/reviewModel');
const faqModel = require('../models/faqModel');
const { buildWhatsAppUrl } = require('../utils/whatsapp');
const { ALLOWED_EVENT_TYPES, getTodayIstDateString } = require('./enquiryController');
const { config } = require('../config/env');
const { DEFAULT_LANG, LANGUAGES, LANGUAGE_LIST } = require('../config/i18n');
const { translate, localizeUrl, localized } = require('../utils/i18n');
const { buildPhoneLinks } = require('../middleware/settings');

function buildLocalBusinessSchema(siteSettings, socialLinks, reviewStats = null, langCode = DEFAULT_LANG) {
  const sameAs = [
    socialLinks.youtube,
    socialLinks.facebook,
    socialLinks.instagram,
    socialLinks.google_map
  ].filter(Boolean);

  const phonesList = buildPhoneLinks(siteSettings).map((p) => p.tel);
  const langMeta = LANGUAGES[langCode] || LANGUAGES[DEFAULT_LANG];
  const localizedHomePath = localizeUrl(langMeta.code, '/');
  const fullUrl = localizedHomePath === '/' ? config.baseUrl : `${config.baseUrl}${localizedHomePath}`;
  const locTagline = localized(siteSettings, 'tagline', langMeta.code);
  const locAddress = localized(siteSettings, 'address', langMeta.code);
  const locHours = localized(siteSettings, 'hours', langMeta.code);

  const schema = {
    '@context': 'https://schema.org',
    '@type': 'FoodEstablishment',
    name: siteSettings.site_title,
    description: translate(langMeta.code, 'seo.schemaDescription', { tagline: locTagline }),
    inLanguage: langMeta.inLanguage,
    url: fullUrl,
    logo: `${config.baseUrl}/images/logo-full-2x.webp`,
    image: `${config.baseUrl}/images/og-image.webp`,
    telephone: phonesList.length > 1 ? phonesList : (phonesList[0] || siteSettings.phone),
    email: siteSettings.email,
    servesCuisine: ['South Indian', 'Kongu Cuisine', 'North Indian', 'Biryani'],
    address: {
      '@type': 'PostalAddress',
      streetAddress: locAddress,
      addressLocality: 'Ondipudur, Coimbatore',
      addressRegion: 'Tamil Nadu',
      postalCode: '641016',
      addressCountry: 'IN'
    },
    openingHours: locHours,
    sameAs
  };

  if (reviewStats && Number(reviewStats.totalReviews) > 0) {
    schema.aggregateRating = {
      '@type': 'AggregateRating',
      ratingValue: String(reviewStats.avgRating),
      reviewCount: Number(reviewStats.totalReviews),
      bestRating: '5',
      worstRating: '1'
    };
  }

  return JSON.stringify(schema)
    .replace(/</g, '\\u003c')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

async function renderHome(req, res) {
  const langCode = res.locals.lang || DEFAULT_LANG;
  const [categories, featuredItems, packages, reviews, reviewStats] = await Promise.all([
    categoryModel.getActiveCategories(),
    menuItemModel.getFeaturedMenuItems(6),
    packageModel.getActivePackages(3),
    reviewModel.getApprovedReviews(3),
    reviewModel.getApprovedStats()
  ]);

  res.render('public/home', {
    pageTitle: translate(langCode, 'seo.home.title', {
      siteTitle: res.locals.siteSettings.site_title,
      tagline: localized(res.locals.siteSettings, 'tagline', langCode)
    }),
    metaDescription: translate(langCode, 'seo.home.description'),
    canonicalPath: '/',
    jsonLd: buildLocalBusinessSchema(res.locals.siteSettings, res.locals.socialLinks, reviewStats, langCode),
    categories,
    featuredItems,
    packages,
    reviews,
    reviewStats
  });
}

async function renderAbout(req, res) {
  const langCode = res.locals.lang || DEFAULT_LANG;
  res.render('public/about', {
    pageTitle: translate(langCode, 'seo.about.title', { siteTitle: res.locals.siteSettings.site_title }),
    metaDescription: translate(langCode, 'seo.about.description'),
    canonicalPath: '/about',
    jsonLd: buildLocalBusinessSchema(res.locals.siteSettings, res.locals.socialLinks, null, langCode)
  });
}

async function renderServices(req, res) {
  const langCode = res.locals.lang || DEFAULT_LANG;
  const waNum = res.locals.siteSettings.whatsapp_number;
  const serviceDefs = [
    { slug: 'wedding', icon: 'bi-hearts' },
    { slug: 'birthday', icon: 'bi-cake2' },
    { slug: 'corporate', icon: 'bi-briefcase' },
    { slug: 'outdoor', icon: 'bi-tree' }
  ];

  const services = serviceDefs.map((def) => ({
    slug: def.slug,
    icon: def.icon,
    title: translate(langCode, `services.items.${def.slug}.title`),
    badge: translate(langCode, `services.items.${def.slug}.badge`),
    summary: translate(langCode, `services.items.${def.slug}.summary`),
    highlights: [
      translate(langCode, `services.items.${def.slug}.h1`),
      translate(langCode, `services.items.${def.slug}.h2`),
      translate(langCode, `services.items.${def.slug}.h3`)
    ],
    waHref: buildWhatsAppUrl(waNum, {
      lang: langCode,
      plainMessage: translate(langCode, `services.items.${def.slug}.waMsg`)
    })
  }));

  res.render('public/services', {
    pageTitle: translate(langCode, 'seo.services.title', { siteTitle: res.locals.siteSettings.site_title }),
    metaDescription: translate(langCode, 'seo.services.description'),
    canonicalPath: '/services',
    jsonLd: buildLocalBusinessSchema(res.locals.siteSettings, res.locals.socialLinks, null, langCode),
    services
  });
}

async function renderContact(req, res) {
  const langCode = res.locals.lang || DEFAULT_LANG;
  res.render('public/contact', {
    pageTitle: translate(langCode, 'seo.contact.title', { siteTitle: res.locals.siteSettings.site_title }),
    metaDescription: translate(langCode, 'seo.contact.description'),
    canonicalPath: '/contact',
    jsonLd: buildLocalBusinessSchema(res.locals.siteSettings, res.locals.socialLinks, null, langCode)
  });
}

async function renderFaq(req, res) {
  const langCode = res.locals.lang || DEFAULT_LANG;
  const faqs = await faqModel.getActiveFaqs();
  res.render('public/faq', {
    pageTitle: translate(langCode, 'seo.faq.title', { siteTitle: res.locals.siteSettings.site_title }),
    metaDescription: translate(langCode, 'seo.faq.description'),
    canonicalPath: '/faq',
    jsonLd: buildLocalBusinessSchema(res.locals.siteSettings, res.locals.socialLinks, null, langCode),
    faqs
  });
}

async function renderPrivacy(req, res) {
  const langCode = res.locals.lang || DEFAULT_LANG;
  res.render('public/privacy', {
    pageTitle: translate(langCode, 'seo.privacy.title', { siteTitle: res.locals.siteSettings.site_title }),
    metaDescription: translate(langCode, 'seo.privacy.description'),
    canonicalPath: '/privacy-policy',
    jsonLd: null
  });
}

async function renderTerms(req, res) {
  const langCode = res.locals.lang || DEFAULT_LANG;
  res.render('public/terms', {
    pageTitle: translate(langCode, 'seo.terms.title', { siteTitle: res.locals.siteSettings.site_title }),
    metaDescription: translate(langCode, 'seo.terms.description'),
    canonicalPath: '/terms',
    jsonLd: null
  });
}

function renderSitemap(req, res) {
  const base = res.locals.baseUrl;
  const routes = [
    '/',
    '/about',
    '/services',
    '/menu',
    '/packages',
    '/gallery',
    '/reviews',
    '/contact',
    '/quote',
    '/faq',
    '/privacy-policy',
    '/terms'
  ];
  const today = new Date().toISOString().split('T')[0];

  const urls = [];
  for (const route of routes) {
    const xhtmlAlternates = LANGUAGE_LIST
      .map((l) => `    <xhtml:link rel="alternate" hreflang="${l.code}" href="${base}${localizeUrl(l.code, route)}"/>`)
      .concat(`    <xhtml:link rel="alternate" hreflang="x-default" href="${base}${localizeUrl(DEFAULT_LANG, route)}"/>`)
      .join('\n');

    for (const langCfg of LANGUAGE_LIST) {
      const locUrl = `${base}${localizeUrl(langCfg.code, route)}`;
      urls.push(
        `  <url>\n    <loc>${locUrl}</loc>\n${xhtmlAlternates}\n    <lastmod>${today}</lastmod>\n    <changefreq>${route === '/' || route === '/menu' ? 'weekly' : 'monthly'}</changefreq>\n  </url>`
      );
    }
  }

  res.type('application/xml').send(
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"\n        xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${urls.join('\n')}\n</urlset>`
  );
}

function renderRobots(req, res) {
  const base = res.locals.baseUrl;
  res.type('text/plain').send(
    `User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /api/\n\nSitemap: ${base}/sitemap.xml\n`
  );
}

async function renderMenu(req, res) {
  const langCode = res.locals.lang || DEFAULT_LANG;
  const [categories, menuItems] = await Promise.all([
    categoryModel.getActiveCategories(),
    menuItemModel.getActiveMenuItems()
  ]);

  res.render('public/menu', {
    pageTitle: translate(langCode, 'seo.menu.title', { siteTitle: res.locals.siteSettings.site_title }),
    metaDescription: translate(langCode, 'seo.menu.description'),
    canonicalPath: '/menu',
    bodyClass: 'page-menu',
    jsonLd: buildLocalBusinessSchema(res.locals.siteSettings, res.locals.socialLinks, null, langCode),
    categories,
    menuItems,
    eventTypes: ALLOWED_EVENT_TYPES,
    todayDate: getTodayIstDateString()
  });
}

async function renderPackages(req, res) {
  const langCode = res.locals.lang || DEFAULT_LANG;
  const packages = await packageModel.getActivePackages(30);

  res.render('public/packages', {
    pageTitle: translate(langCode, 'seo.packages.title', { siteTitle: res.locals.siteSettings.site_title }),
    metaDescription: translate(langCode, 'seo.packages.description'),
    canonicalPath: '/packages',
    jsonLd: buildLocalBusinessSchema(res.locals.siteSettings, res.locals.socialLinks, null, langCode),
    packages,
    eventTypes: ALLOWED_EVENT_TYPES,
    todayDate: getTodayIstDateString()
  });
}

async function renderGallery(req, res) {
  const langCode = res.locals.lang || DEFAULT_LANG;
  const images = await galleryModel.getActiveGalleryImages();
  const categories = Array.from(new Set(images.map((img) => img.category).filter(Boolean)));

  res.render('public/gallery', {
    pageTitle: translate(langCode, 'seo.gallery.title', { siteTitle: res.locals.siteSettings.site_title }),
    metaDescription: translate(langCode, 'seo.gallery.description'),
    canonicalPath: '/gallery',
    jsonLd: buildLocalBusinessSchema(res.locals.siteSettings, res.locals.socialLinks, null, langCode),
    images,
    categories
  });
}

async function renderReviews(req, res) {
  const langCode = res.locals.lang || DEFAULT_LANG;
  const [reviews, stats] = await Promise.all([
    reviewModel.getApprovedReviews(50),
    reviewModel.getApprovedStats()
  ]);

  res.render('public/reviews', {
    pageTitle: translate(langCode, 'seo.reviews.title', { siteTitle: res.locals.siteSettings.site_title }),
    metaDescription: translate(langCode, 'seo.reviews.description'),
    canonicalPath: '/reviews',
    jsonLd: buildLocalBusinessSchema(res.locals.siteSettings, res.locals.socialLinks, stats, langCode),
    reviews,
    totalReviews: stats.totalReviews,
    avgRating: stats.avgRating
  });
}

async function renderQuote(req, res) {
  const langCode = res.locals.lang || DEFAULT_LANG;
  const packages = await packageModel.getActivePackages(30);
  const preselectedPkgId = req.query && req.query.package ? Number(req.query.package) : null;

  res.render('public/quote', {
    pageTitle: translate(langCode, 'seo.quote.title', { siteTitle: res.locals.siteSettings.site_title }),
    metaDescription: translate(langCode, 'seo.quote.description'),
    canonicalPath: '/quote',
    jsonLd: buildLocalBusinessSchema(res.locals.siteSettings, res.locals.socialLinks, null, langCode),
    packages,
    preselectedPkgId,
    eventTypes: ALLOWED_EVENT_TYPES,
    todayDate: getTodayIstDateString()
  });
}

module.exports = {
  buildLocalBusinessSchema,
  renderHome,
  renderAbout,
  renderServices,
  renderMenu,
  renderPackages,
  renderGallery,
  renderReviews,
  renderQuote,
  renderContact,
  renderFaq,
  renderPrivacy,
  renderTerms,
  renderSitemap,
  renderRobots
};
