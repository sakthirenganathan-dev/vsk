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

function buildLocalBusinessSchema(siteSettings, socialLinks, reviewStats = null) {
  const sameAs = [
    socialLinks.youtube,
    socialLinks.facebook,
    socialLinks.instagram,
    socialLinks.google_map
  ].filter(Boolean);

  const schema = {
    '@context': 'https://schema.org',
    '@type': 'FoodEstablishment',
    name: siteSettings.site_title,
    description: `${siteSettings.tagline}. Traditional South Indian & Kongu wedding, corporate, and event catering in Coimbatore, Tamil Nadu.`,
    url: config.baseUrl,
    telephone: siteSettings.phone,
    email: siteSettings.email,
    servesCuisine: ['South Indian', 'Kongu Cuisine', 'North Indian', 'Biryani'],
    priceRange: '₹₹',
    address: {
      '@type': 'PostalAddress',
      streetAddress: siteSettings.address,
      addressLocality: 'Coimbatore',
      addressRegion: 'Tamil Nadu',
      postalCode: '641002',
      addressCountry: 'IN'
    },
    openingHours: siteSettings.hours,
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
  const [categories, featuredItems, packages, reviews, reviewStats] = await Promise.all([
    categoryModel.getActiveCategories(),
    menuItemModel.getFeaturedMenuItems(6),
    packageModel.getActivePackages(3),
    reviewModel.getApprovedReviews(3),
    reviewModel.getApprovedStats()
  ]);

  res.render('public/home', {
    pageTitle: `${res.locals.siteSettings.site_title} — ${res.locals.siteSettings.tagline} | Coimbatore`,
    metaDescription: 'VKS Catering in Coimbatore, Tamil Nadu — Authentic South Indian & Kongu wedding feasts, corporate lunches, birthday catering, and banana-leaf sadhya.',
    canonicalPath: '/',
    jsonLd: buildLocalBusinessSchema(res.locals.siteSettings, res.locals.socialLinks, reviewStats),
    categories,
    featuredItems,
    packages,
    reviews,
    reviewStats
  });
}

async function renderAbout(req, res) {
  res.render('public/about', {
    pageTitle: `About Us — ${res.locals.siteSettings.site_title} Coimbatore`,
    metaDescription: 'Learn about VKS Catering in Coimbatore — our culinary heritage, dedicated veg and non-veg kitchens, hygiene standards, and experienced hospitality team.',
    canonicalPath: '/about',
    jsonLd: buildLocalBusinessSchema(res.locals.siteSettings, res.locals.socialLinks)
  });
}

async function renderServices(req, res) {
  const waNum = res.locals.siteSettings.whatsapp_number;
  const services = [
    {
      slug: 'wedding',
      title: 'Wedding Catering',
      badge: 'Signature',
      icon: 'bi-hearts',
      summary: 'Grand Muhurtham breakfasts, traditional banana-leaf lunch sadhya, and evening reception buffets tailored for Coimbatore weddings.',
      highlights: ['Separate pure-veg & non-veg cooking vessels', 'Live dosa, appam, & paan counters', 'Uniformed experienced serving staff'],
      waHref: buildWhatsAppUrl(waNum, { plainMessage: 'Hello VKS Catering, I would like to enquire about Wedding Catering in Coimbatore.' })
    },
    {
      slug: 'birthday',
      title: 'Birthday & Family Parties',
      badge: 'Popular',
      icon: 'bi-cake2',
      summary: 'Warm, crowd-pleasing menus for birthday celebrations, baby showers, engagements, and housewarmings from 40 guests upward.',
      highlights: ['Kid-friendly starters & live chaat options', 'Flexible veg & non-veg combo menus', 'Hassle-free setup & cleanup'],
      waHref: buildWhatsAppUrl(waNum, { plainMessage: 'Hello VKS Catering, I would like to enquire about Birthday / Party Catering.' })
    },
    {
      slug: 'corporate',
      title: 'Corporate Events & Conferences',
      badge: 'Punctual',
      icon: 'bi-briefcase',
      summary: 'Hygienic buffet spreads and executive meal boxes delivered on time for IT parks, Codissia expos, college fests, and seminars.',
      highlights: ['On-schedule delivery across Coimbatore', 'Balanced South & North Indian menus', 'GST invoice & transparent per-head billing'],
      waHref: buildWhatsAppUrl(waNum, { plainMessage: 'Hello VKS Catering, I would like to enquire about Corporate Catering.' })
    },
    {
      slug: 'outdoor',
      title: 'Function & Outdoor Catering',
      badge: 'Full Service',
      icon: 'bi-tree',
      summary: 'Complete mobile kitchen, chafing dishes, buffet canopies, and live counters for temple festivals, farmhouses, and outdoor lawns.',
      highlights: ['Self-contained outdoor kitchen setup', 'Hot-served live biryani & grill counters', 'Covers Coimbatore, Pollachi & Tiruppur'],
      waHref: buildWhatsAppUrl(waNum, { plainMessage: 'Hello VKS Catering, I would like to enquire about Function / Outdoor Catering.' })
    }
  ];

  res.render('public/services', {
    pageTitle: `Catering Services — ${res.locals.siteSettings.site_title} Coimbatore`,
    metaDescription: 'Explore Wedding, Birthday Party, Corporate, and Outdoor Function catering services by VKS Catering across Coimbatore, Tamil Nadu.',
    canonicalPath: '/services',
    jsonLd: buildLocalBusinessSchema(res.locals.siteSettings, res.locals.socialLinks),
    services
  });
}

async function renderContact(req, res) {
  res.render('public/contact', {
    pageTitle: `Contact Us — ${res.locals.siteSettings.site_title} Coimbatore`,
    metaDescription: 'Contact VKS Catering in RS Puram, Coimbatore for catering enquiries, tasting appointments, phone, email, hours, and directions.',
    canonicalPath: '/contact',
    jsonLd: buildLocalBusinessSchema(res.locals.siteSettings, res.locals.socialLinks)
  });
}

async function renderFaq(req, res) {
  const faqs = await faqModel.getActiveFaqs();
  res.render('public/faq', {
    pageTitle: `Frequently Asked Questions — ${res.locals.siteSettings.site_title}`,
    metaDescription: 'Answers to common questions about VKS Catering bookings, minimum guest count, estimate pricing, veg/non-veg kitchens, and Coimbatore service areas.',
    canonicalPath: '/faq',
    jsonLd: buildLocalBusinessSchema(res.locals.siteSettings, res.locals.socialLinks),
    faqs
  });
}

async function renderPrivacy(req, res) {
  res.render('public/privacy', {
    pageTitle: `Privacy Policy — ${res.locals.siteSettings.site_title}`,
    metaDescription: 'Privacy Policy explaining how VKS Catering collects and protects your event enquiry details.',
    canonicalPath: '/privacy-policy',
    jsonLd: null
  });
}

async function renderTerms(req, res) {
  res.render('public/terms', {
    pageTitle: `Terms & Conditions — ${res.locals.siteSettings.site_title}`,
    metaDescription: 'Terms and conditions for VKS Catering event bookings, estimated pricing, GST, transport, and cancellations.',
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
  const urls = routes
    .map(
      (route) => `  <url>\n    <loc>${base}${route}</loc>\n    <lastmod>${today}</lastmod>\n    <changefreq>${route === '/' || route === '/menu' ? 'weekly' : 'monthly'}</changefreq>\n  </url>`
    )
    .join('\n');

  res.type('application/xml').send(
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>`
  );
}

function renderRobots(req, res) {
  const base = res.locals.baseUrl;
  res.type('text/plain').send(
    `User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /api/\n\nSitemap: ${base}/sitemap.xml\n`
  );
}

function renderPhase2Preview(req, res) {
  res.render('public/phase2-preview', {
    pageTitle: `${req.path.replace('/', '').toUpperCase() || 'Section'} — ${res.locals.siteSettings.site_title}`,
    metaDescription: 'Interactive menu ordering, packages, gallery, reviews, and quote calculator launching in Phase 2.',
    canonicalPath: req.path,
    jsonLd: null,
    sectionName: req.path.replace(/^\//, '').replace(/-/g, ' ')
  });
}

async function renderMenu(req, res) {
  const [categories, menuItems] = await Promise.all([
    categoryModel.getActiveCategories(),
    menuItemModel.getActiveMenuItems()
  ]);

  res.render('public/menu', {
    pageTitle: `Catering Menu & Estimate Builder — ${res.locals.siteSettings.site_title} Coimbatore`,
    metaDescription: 'Browse VKS Catering dishes in Coimbatore — Breakfast, Starters, Veg Meals, Biryani, Sweets. Select quantities for an instant estimate and WhatsApp enquiry.',
    canonicalPath: '/menu',
    bodyClass: 'page-menu',
    jsonLd: buildLocalBusinessSchema(res.locals.siteSettings, res.locals.socialLinks),
    categories,
    menuItems,
    eventTypes: ALLOWED_EVENT_TYPES,
    todayDate: getTodayIstDateString()
  });
}

async function renderPackages(req, res) {
  const packages = await packageModel.getActivePackages(30);

  res.render('public/packages', {
    pageTitle: `Catering Packages — ${res.locals.siteSettings.site_title} Coimbatore`,
    metaDescription: 'Explore VKS Catering wedding, corporate, and celebration catering packages in Coimbatore with per-head estimates and WhatsApp booking enquiry.',
    canonicalPath: '/packages',
    jsonLd: buildLocalBusinessSchema(res.locals.siteSettings, res.locals.socialLinks),
    packages,
    eventTypes: ALLOWED_EVENT_TYPES,
    todayDate: getTodayIstDateString()
  });
}

async function renderGallery(req, res) {
  const images = await galleryModel.getActiveGalleryImages();
  const categories = Array.from(new Set(images.map((img) => img.category).filter(Boolean)));

  res.render('public/gallery', {
    pageTitle: `Event Gallery — ${res.locals.siteSettings.site_title} Coimbatore`,
    metaDescription: 'Browse photos of VKS Catering banana-leaf sadhya, wedding buffets, biryani counters, and outdoor catering setups across Coimbatore.',
    canonicalPath: '/gallery',
    jsonLd: buildLocalBusinessSchema(res.locals.siteSettings, res.locals.socialLinks),
    images,
    categories
  });
}

async function renderReviews(req, res) {
  const [reviews, stats] = await Promise.all([
    reviewModel.getApprovedReviews(50),
    reviewModel.getApprovedStats()
  ]);

  res.render('public/reviews', {
    pageTitle: `Customer Reviews — ${res.locals.siteSettings.site_title} Coimbatore`,
    metaDescription: 'Read verified customer reviews of VKS Catering in Coimbatore and share feedback from your wedding, corporate, or family celebration.',
    canonicalPath: '/reviews',
    jsonLd: buildLocalBusinessSchema(res.locals.siteSettings, res.locals.socialLinks, stats),
    reviews,
    totalReviews: stats.totalReviews,
    avgRating: stats.avgRating
  });
}

async function renderQuote(req, res) {
  const packages = await packageModel.getActivePackages(30);
  const preselectedPkgId = req.query && req.query.package ? Number(req.query.package) : null;

  res.render('public/quote', {
    pageTitle: `Get a Custom Catering Quote — ${res.locals.siteSettings.site_title} Coimbatore`,
    metaDescription: 'Request a tailored catering quotation from VKS Catering in Coimbatore. Share your event date, guest count, and venue to connect directly on WhatsApp.',
    canonicalPath: '/quote',
    jsonLd: buildLocalBusinessSchema(res.locals.siteSettings, res.locals.socialLinks),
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
