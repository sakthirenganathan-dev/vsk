'use strict';

const fs = require('fs');
const path = require('path');
const readline = require('readline');
const mysql = require('mysql2/promise');
const { config } = require('../src/config/env');
const { buildDbSetupConnectionOptions, sanitizeDbIdentifier } = require('./schemaRunner');

const DEMO_CATEGORIES_TA = [
  ['Breakfast', 'காலை உணவு'],
  ['Starters', 'ஸ்டார்ட்டர்கள்'],
  ['Lunch', 'மதிய உணவு'],
  ['Sweets', 'இனிப்புகள்']
];

const DEMO_MENU_ITEMS_TA = [
  ['Traditional Kongu Tiffin Combo', 'பாரம்பரிய கொங்கு டிபன் காம்போ', 'மென்மையான இட்லி, மொறுமொறு மெது வடை, வெண் பொங்கல், மினி மசாலா தோசை, தேங்காய் & கார சட்னி மற்றும் டிபன் சாம்பார்.'],
  ['Ghee Pongal & Medu Vada', 'நெய் பொங்கல் & மெது வடை', 'முந்திரி மற்றும் மிளகு தாளித்த சுவையான கொங்கு நெய் பொங்கல், இரண்டு மொறுமொறுப்பான வடைகளுடன்.'],
  ['Chicken 65', 'சிக்கன் 65', 'தென்னிந்திய மசாலா, கறிவேப்பிலை மற்றும் பூண்டு சேர்த்துப் பொரித்த எலும்பில்லாத மொறுமொறு சிக்கன்.'],
  ['Gobi Manchurian Dry', 'கோபி மஞ்சூரியன் ட்ரை', 'நறுமணமுள்ள பூண்டு, மிளகு மற்றும் வெங்காயத்தாள் சாஸில் வதக்கிய மொறுமொறு காலிஃபிளவர்.'],
  ['Paneer Tikka Skewers', 'பன்னீர் டிக்கா', 'தயிர், காஷ்மீரி மிளகாய் மற்றும் கஸ்தூரி மேத்தி மசாலாவில் ஊறவைத்துச் சுட்ட பன்னீர் துண்டுகள்.'],
  ['Veg Meals', 'சைவ விருந்து சாப்பாடு', 'சாதம், சாம்பார், ரசம், கூட்டு, பொரியல், அப்பளம், தயிர் மற்றும் ஊறுகாயுடன் பாரம்பரிய வாழை இலை சைவ விருந்து.'],
  ['Chicken Biryani', 'சிக்கன் பிரியாணி', 'நறுமணமிக்க சீரக சம்பா அரிசியில் தம் முறையில் சமைத்த சுவையான சிக்கன் பிரியாணி, தயிர் பச்சடி மற்றும் எண்ணெய் கத்திரிக்காயுடன்.'],
  ['Mutton Curry', 'மட்டன் கறி குழம்பு', 'வறுத்த மல்லி, சோம்பு மற்றும் சின்ன வெங்காயம் சேர்த்து சமைத்த சுவையான கொங்கு ஸ்டைல் மட்டன் குழம்பு.'],
  ['Gulab Jamun', 'குலாப் ஜாமுன்', 'ஏலக்காய் மற்றும் பன்னீர் வாசனை மிகுந்த சர்க்கரைப் பாகில் ஊறிய மென்மையான சூடான குலாப் ஜாமுன்.'],
  ['Elaneer Payasam', 'இளநீர் பாயசம்', 'வறுத்த முந்திரி மற்றும் ஏலக்காய் தூவிய குளிர்ந்த சுவையான இளநீர் பாயசம்.']
];

const DEMO_PACKAGES_TA = [
  [
    'Kongu Heritage Veg Feast',
    'கொங்கு பாரம்பரிய சைவ விருந்து',
    'திருமணம் மற்றும் குடும்ப விழாக்களுக்கு அன்புடன் பரிமாறப்படும் முழுமையான பாரம்பரிய வாழை இலை சைவ விருந்து.',
    'வரவேற்பு பானம்\n2 பாரம்பரிய இனிப்புகள்\n3 ஸ்டார்ட்டர்கள் / வடை\nசாதம், சாம்பார், வத்தக்குழம்பு & ரசம்\n2 பொரியல், 1 கூட்டு, அவியல்\nதயிர், அப்பளம், ஊறுகாய் & வாழைப்பழம்\nஐஸ்கிரீம் / பீடா கவுண்டர்'
  ],
  [
    'Royal Non-Veg Celebration',
    'ராயல் அசைவ விருந்துத் தொகுப்பு',
    'கோயம்புத்தூர் சீரக சம்பா பிரியாணி மற்றும் சிறப்பு கொங்கு அசைவ உணவுகள் அடங்கிய பிரம்மாண்ட விழா மெனு.',
    'வரவேற்பு பானம்\nசிக்கன் 65 & மிளகு வறுவல் ஸ்டார்ட்டர்கள்\nசீரக சம்பா சிக்கன் பிரியாணி\nமட்டன் குழம்பு & பரோட்டா / சப்பாத்தி\nவெஜ் குருமா & வெங்காயப் பச்சடி\nகுலாப் ஜாமுன் & வெண்ணிலா ஐஸ்கிரீம்'
  ],
  [
    'Corporate & Executive Lunch',
    'நிறுவன & அலுவலக மதிய உணவுத் தொகுப்பு',
    'கோயம்புத்தூர் அலுவலகங்கள், மாநாடுகள் மற்றும் கல்லூரி நிகழ்வுகளுக்கென சுகாதாரமாகத் தயாரிக்கப்படும் சமச்சீர் உணவு.',
    '1 ஸ்டார்ட்டர் (சைவம் / அசைவம்)\nவகை சாதம் அல்லது பிரியாணி\nரொட்டி & கிரேவி\nதயிர் சாதம் & ஊறுகாய்\nகுலாப் ஜாமுன்\nசுற்றுச்சூழலுக்கு உகந்த உணவுப் பெட்டி'
  ]
];

const DEMO_GALLERY_TA = [
  ['Grand Banana Leaf Sadhya Setup — Coimbatore Wedding', 'பாரம்பரிய வாழை இலை விருந்து ஏற்பாடு — கோயம்புத்தூர் திருமணம்'],
  ['Warm Chafing Dish Buffet Line — Codissia Trade Fair Hall', 'சூடான பஃபே உணவு வரிசை — கொடிசியா அரங்கம்'],
  ['Freshly Prepared Seeraga Samba Dum Biryani', 'சூடாகத் தயாரிக்கப்பட்ட சீரக சம்பா தம் பிரியாணி'],
  ['Handcrafted Festive Sweets & Payasam Counter', 'பாரம்பரிய விழாக்கால இனிப்புகள் & பாயசம் கவுண்டர்'],
  ['Outdoor Lawn Reception Live Counters — Peelamedu', 'வெளிப்புற வரவேற்பு லைவ் கவுண்டர்கள் — பீளமேடு'],
  ['Morning Muhurtham Tiffin Service', 'அதிகாலை முகூர்த்தச் சிற்றுண்டி பரிமாறல்']
];

const DEMO_FAQS_TA = [
  [
    'How far in advance should we book VKS Catering?',
    'VKS Catering-ஐ எவ்வளவு நாட்களுக்கு முன்பே முன்பதிவு செய்ய வேண்டும்?',
    'திருமணம் மற்றும் பெரிய நிகழ்ச்சிகளுக்கு (300+ விருந்தினர்கள்) 4 முதல் 8 வாரங்களுக்கு முன்பே முன்பதிவு செய்வது சிறந்தது. பிறந்தநாள் அல்லது அலுவலக நிகழ்வுகளுக்கு 5 முதல் 7 நாட்கள் முன்பு தெரிவித்தால் போதுமானது.'
  ],
  [
    'What is the minimum guest count for catering orders?',
    'கேட்டரிங் ஆர்டர்களுக்கான குறைந்தபட்ச விருந்தினர் எண்ணிக்கை எவ்வளவு?',
    'நிறுவன மற்றும் குடும்ப விழாக்களுக்கு 40 விருந்தினர்கள் முதல், முழு சேவைத் தொகுப்புகளுக்கு 75+ விருந்தினர்கள் முதல் ஏற்பாடு செய்கிறோம். சிறிய நிகழ்வுகளுக்கு WhatsApp-இல் தொடர்பு கொள்ளவும்.'
  ],
  [
    'How do I get a quotation for my event?',
    'என் நிகழ்ச்சிக்கான விலைப்புள்ளியை எவ்வாறு பெறுவது?',
    'உங்கள் உணவுகளைத் தேர்ந்தெடுக்கவும் அல்லது விசாரணை அனுப்பவும். உங்கள் தேவைக்கேற்ற விலைப்புள்ளியை நாங்கள் WhatsApp-இல் பகிர்வோம்.'
  ],
  [
    'Do you provide both Vegetarian and Non-Vegetarian menus with separate cooking vessels?',
    'சைவம் மற்றும் அசைவ உணவுகளுக்குத் தனித்தனி பாத்திரங்களில் சமைக்கப்படுகிறதா?',
    'ஆம்! சுத்த சைவம் மற்றும் அசைவ உணவுகளுக்குத் தனித்தனி பாத்திரங்கள், சமையல் இடங்கள் மற்றும் பரிமாறும் கவுண்டர்கள் பராமரிக்கப்படுகின்றன.'
  ],
  [
    'Which areas around Coimbatore do you serve?',
    'கோயம்புத்தூரைச் சுற்றியுள்ள எந்தப் பகுதிகளுக்கு சேவை வழங்குகிறீர்கள்?',
    'ஒண்டிப்புதூர், சிங்காநல்லூர், RS புரம், காந்திபுரம், பீளமேடு, சாய்பாபா காலனி, ரேஸ் கோர்ஸ், சரவணம்பட்டி, பொள்ளாச்சி, திருப்பூர் மற்றும் மேட்டுப்பாளையம் என கோயம்புத்தூர் முழுவதும் சேவை வழங்குகிறோம்.'
  ],
  [
    'Do you accept online payments on the website?',
    'இணையதளத்தில் ஆன்லைன் கட்டணம் செலுத்த வேண்டுமா?',
    'இல்லை, இணையதளத்தில் எந்தக் கட்டணமும் வசூலிக்கப்படுவதில்லை. நீங்கள் விசாரணையை அனுப்பி WhatsApp-இல் விலைப்புள்ளி பெற்ற பிறகு, முன்பதிவு விவரங்கள் நேரடியாக எங்கள் குழுவுடன் உறுதி செய்யப்படும்.'
  ]
];

function askYesConfirmation(promptText) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout
    });
    rl.question(promptText, (answer) => {
      rl.close();
      resolve(String(answer || '').trim());
    });
  });
}

/**
 * Fill empty *_ta fields on unchanged demo sample rows only (never overwrites custom/existing translations).
 */
async function backfillEmptyDemoTamil(conn) {
  const dbName = sanitizeDbIdentifier(config.db.database);
  await conn.query(`USE \`${dbName}\``);

  for (const [name, nameTa] of DEMO_CATEGORIES_TA) {
    await conn.execute(
      'UPDATE categories SET name_ta = ? WHERE name = ? AND (name_ta IS NULL OR TRIM(name_ta) = \'\')',
      [nameTa, name]
    );
  }
  for (const [name, nameTa, descTa] of DEMO_MENU_ITEMS_TA) {
    await conn.execute(
      'UPDATE menu_items SET name_ta = COALESCE(NULLIF(TRIM(name_ta), \'\'), ?), description_ta = COALESCE(NULLIF(TRIM(description_ta), \'\'), ?) WHERE name = ?',
      [nameTa, descTa, name]
    );
  }
  for (const [name, nameTa, descTa, incTa] of DEMO_PACKAGES_TA) {
    await conn.execute(
      'UPDATE packages SET name_ta = COALESCE(NULLIF(TRIM(name_ta), \'\'), ?), description_ta = COALESCE(NULLIF(TRIM(description_ta), \'\'), ?), inclusions_ta = COALESCE(NULLIF(TRIM(inclusions_ta), \'\'), ?) WHERE name = ?',
      [nameTa, descTa, incTa, name]
    );
  }
  for (const [caption, captionTa] of DEMO_GALLERY_TA) {
    await conn.execute(
      'UPDATE gallery_images SET caption_ta = ? WHERE caption = ? AND (caption_ta IS NULL OR TRIM(caption_ta) = \'\')',
      [captionTa, caption]
    );
  }
  for (const [q, qTa, aTa] of DEMO_FAQS_TA) {
    await conn.execute(
      'UPDATE faqs SET question_ta = COALESCE(NULLIF(TRIM(question_ta), \'\'), ?), answer_ta = COALESCE(NULLIF(TRIM(answer_ta), \'\'), ?) WHERE question = ?',
      [qTa, aTa, q]
    );
  }
}

/**
 * Seed sample data from database/seed.sql.
 * Refuses to run when NODE_ENV=production unless explicitly invoked via seedCloudDemo with allowCloudDemo=true.
 */
async function runSeedDemo({ skipPrompt = false, allowCloudDemo = false } = {}) {
  if (process.env.NODE_ENV === 'production' && !allowCloudDemo) {
    console.error('Refusing to run db:seed-demo when NODE_ENV=production.');
    process.exitCode = 1;
    return { executed: false, reason: 'production_blocked' };
  }

  if (!skipPrompt) {
    const answer = await askYesConfirmation(
      'This will insert missing sample rows from database/seed.sql and populate empty demo Tamil translations (development only; existing settings, custom data, and WhatsApp number are preserved).\nType YES to confirm: '
    );
    if (answer !== 'YES') {
      console.log('Aborted. No demo seed changes were applied.');
      return { executed: false, reason: 'aborted' };
    }
  }

  const dbName = sanitizeDbIdentifier(config.db.database);
  const conn = await mysql.createConnection(buildDbSetupConnectionOptions({ withDatabase: true }));
  try {
    let seedSql = fs.readFileSync(path.join(__dirname, 'seed.sql'), 'utf8');
    seedSql = seedSql.replace(/USE\s+vks_catering\s*;/i, `USE \`${dbName}\`;`);
    await conn.query(seedSql);
    await backfillEmptyDemoTamil(conn);
    console.log(`Applied database/seed.sql to schema "${dbName}"`);
  } finally {
    await conn.end();
  }

  return { executed: true };
}

if (require.main === module) {
  runSeedDemo()
    .then((res) => {
      if (res && res.executed) {
        console.log('Demo seed complete.');
      }
    })
    .catch((err) => {
      console.error('Demo seed failed:', err.message);
      process.exit(1);
    });
}

module.exports = {
  runSeedDemo,
  askYesConfirmation,
  DEMO_CATEGORIES_TA,
  DEMO_MENU_ITEMS_TA,
  DEMO_PACKAGES_TA,
  DEMO_GALLERY_TA,
  DEMO_FAQS_TA
};
