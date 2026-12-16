-- VKS Catering Demo Seed Data (Development Only)
-- Safe re-run: INSERT IGNORE never overwrites existing settings or customized data.
-- Admin user is seeded separately from .env via database/seedAdmin.js

USE vks_catering;

-- Categories
INSERT IGNORE INTO categories (id, name, name_ta, slug, sort_order, status) VALUES
  (1, 'Breakfast', 'காலை உணவு', 'breakfast', 1, 'active'),
  (2, 'Starters', 'ஸ்டார்ட்டர்கள்', 'starters', 2, 'active'),
  (3, 'Lunch', 'மதிய உணவு', 'lunch', 3, 'active'),
  (4, 'Sweets', 'இனிப்புகள்', 'sweets', 4, 'active');

-- Menu Items (no public pricing; quotes are shared on WhatsApp)
INSERT IGNORE INTO menu_items (id, category_id, name, name_ta, description, description_ta, price, image, is_veg, meal_type, status, sort_order) VALUES
  (1, 1, 'Traditional Kongu Tiffin Combo', 'பாரம்பரிய கொங்கு டிபன் காம்போ', 'Soft idlis, crispy medu vada, ven pongal, mini masala dosa, coconut & kara chutneys, and tiffin sambar.', 'மென்மையான இட்லி, மொறுமொறு மெது வடை, வெண் பொங்கல், மினி மசாலா தோசை, தேங்காய் & கார சட்னி மற்றும் டிபன் சாம்பார்.', NULL, '/images/dish-tiffin.webp', 1, 'breakfast', 'active', 1),
  (2, 1, 'Ghee Pongal & Medu Vada', 'நெய் பொங்கல் & மெது வடை', 'Slow-simmered Kongu ghee pongal tempered with cashews and black pepper, served with two crisp vadas.', 'முந்திரி மற்றும் மிளகு தாளித்த சுவையான கொங்கு நெய் பொங்கல், இரண்டு மொறுமொறுப்பான வடைகளுடன்.', NULL, '/images/dish-pongal.webp', 1, 'breakfast', 'active', 2),
  (3, 2, 'Chicken 65', 'சிக்கன் 65', 'Crispy boneless chicken marinated with South Indian spices, curry leaves, and garlic.', 'தென்னிந்திய மசாலா, கறிவேப்பிலை மற்றும் பூண்டு சேர்த்துப் பொரித்த எலும்பில்லாத மொறுமொறு சிக்கன்.', NULL, '/images/dish-chicken65.webp', 0, 'starters', 'active', 3),
  (4, 2, 'Gobi Manchurian Dry', 'கோபி மஞ்சூரியன் ட்ரை', 'Golden cauliflower florets tossed in aromatic garlic, pepper, and spring onion glaze.', 'நறுமணமுள்ள பூண்டு, மிளகு மற்றும் வெங்காயத்தாள் சாஸில் வதக்கிய மொறுமொறு காலிஃபிளவர்.', NULL, '/images/dish-gobi.webp', 1, 'starters', 'active', 4),
  (5, 2, 'Paneer Tikka Skewers', 'பன்னீர் டிக்கா', 'Char-grilled cottage cheese cubes marinated in hung curd, Kashmiri chilli, and kasuri methi.', 'தயிர், காஷ்மீரி மிளகாய் மற்றும் கஸ்தூரி மேத்தி மசாலாவில் ஊறவைத்துச் சுட்ட பன்னீர் துண்டுகள்.', NULL, '/images/dish-paneer.webp', 1, 'starters', 'active', 5),
  (6, 3, 'Veg Meals', 'சைவ விருந்து சாப்பாடு', 'Traditional banana-leaf vegetarian feast with rice, sambar, rasam, kootu, poriyal, appalam, curd, and pickle.', 'சாதம், சாம்பார், ரசம், கூட்டு, பொரியல், அப்பளம், தயிர் மற்றும் ஊறுகாயுடன் பாரம்பரிய வாழை இலை சைவ விருந்து.', NULL, '/images/dish-veg-meals.webp', 1, 'lunch', 'active', 6),
  (7, 3, 'Chicken Biryani', 'சிக்கன் பிரியாணி', 'Fragrant Seeraga Samba rice slow-cooked in dum with tender spiced chicken, served with raita and brinjal gravy.', 'நறுமணமிக்க சீரக சம்பா அரிசியில் தம் முறையில் சமைத்த சுவையான சிக்கன் பிரியாணி, தயிர் பச்சடி மற்றும் எண்ணெய் கத்திரிக்காயுடன்.', NULL, '/images/dish-biryani.webp', 0, 'lunch', 'active', 7),
  (8, 3, 'Mutton Curry', 'மட்டன் கறி குழம்பு', 'Rich Kongu-style slow-braised mutton curry with roasted coriander, fennel, and shallots.', 'வறுத்த மல்லி, சோம்பு மற்றும் சின்ன வெங்காயம் சேர்த்து சமைத்த சுவையான கொங்கு ஸ்டைல் மட்டன் குழம்பு.', NULL, '/images/dish-mutton.webp', 0, 'lunch', 'active', 8),
  (9, 4, 'Gulab Jamun', 'குலாப் ஜாமுன்', 'Warm melt-in-the-mouth milk-solid dumplings steeped in cardamom and rose-water syrup.', 'ஏலக்காய் மற்றும் பன்னீர் வாசனை மிகுந்த சர்க்கரைப் பாகில் ஊறிய மென்மையான சூடான குலாப் ஜாமுன்.', NULL, '/images/dish-jamun.webp', 1, 'sweets', 'active', 9),
  (10, 4, 'Elaneer Payasam', 'இளநீர் பாயசம்', 'Chilled tender coconut kheer garnished with roasted cashews and cardamom.', 'வறுத்த முந்திரி மற்றும் ஏலக்காய் தூவிய குளிர்ந்த சுவையான இளநீர் பாயசம்.', NULL, '/images/dish-payasam.webp', 1, 'sweets', 'active', 10);

-- Packages (no public pricing; owner shares tailored quotations on WhatsApp)
INSERT IGNORE INTO packages (id, name, name_ta, description, description_ta, price_per_head, min_guests, inclusions, inclusions_ta, image, status) VALUES
  (1, 'Kongu Heritage Veg Feast', 'கொங்கு பாரம்பரிய சைவ விருந்து', 'Complete traditional banana-leaf wedding & family function vegetarian menu served with warm hospitality.', 'திருமணம் மற்றும் குடும்ப விழாக்களுக்கு அன்புடன் பரிமாறப்படும் முழுமையான பாரம்பரிய வாழை இலை சைவ விருந்து.', NULL, 100, 'Welcome Drink\n2 Traditional Sweets\n3 Starters / Vadai\nSteamed Rice, Sambar, Vatha Kulambu & Rasam\n2 Poriyal, 1 Kootu, Avial\nCurd, Appalam, Pickle & Banana\nIce Cream / Paan Counter', 'வரவேற்பு பானம்\n2 பாரம்பரிய இனிப்புகள்\n3 ஸ்டார்ட்டர்கள் / வடை\nசாதம், சாம்பார், வத்தக்குழம்பு & ரசம்\n2 பொரியல், 1 கூட்டு, அவியல்\nதயிர், அப்பளம், ஊறுகாய் & வாழைப்பழம்\nஐஸ்கிரீம் / பீடா கவுண்டர்', '/images/pkg-wedding.webp', 'active'),
  (2, 'Royal Non-Veg Celebration', 'ராயல் அசைவ விருந்துத் தொகுப்பு', 'Grand celebration menu featuring Coimbatore Seeraga Samba Biryani and signature Kongu non-veg delicacies.', 'கோயம்புத்தூர் சீரக சம்பா பிரியாணி மற்றும் சிறப்பு கொங்கு அசைவ உணவுகள் அடங்கிய பிரம்மாண்ட விழா மெனு.', NULL, 75, 'Welcome Mocktail\nChicken 65 & Pepper Fry Starters\nSeeraga Samba Chicken Biryani\nMutton Curry & Parotta / Chapati\nVeg Kurma & Onion Raita\nGulab Jamun & Vanilla Ice Cream', 'வரவேற்பு பானம்\nசிக்கன் 65 & மிளகு வறுவல் ஸ்டார்ட்டர்கள்\nசீரக சம்பா சிக்கன் பிரியாணி\nமட்டன் குழம்பு & பரோட்டா / சப்பாத்தி\nவெஜ் குருமா & வெங்காயப் பச்சடி\nகுலாப் ஜாமுன் & வெண்ணிலா ஐஸ்கிரீம்', '/images/pkg-nonveg.webp', 'active'),
  (3, 'Corporate & Executive Lunch', 'நிறுவன & அலுவலக மதிய உணவுத் தொகுப்பு', 'Hygienically packed or buffet-style balanced meals crafted for Coimbatore offices, conferences, and college events.', 'கோயம்புத்தூர் அலுவலகங்கள், மாநாடுகள் மற்றும் கல்லூரி நிகழ்வுகளுக்கென சுகாதாரமாகத் தயாரிக்கப்படும் சமச்சீர் உணவு.', NULL, 40, '1 Starter (Veg / Non-Veg option)\nVariety Rice or Biryani\nRoti & Rich Gravy\nCurd Rice & Pickle\nGulab Jamun\nDisposable Eco-Tableware', '1 ஸ்டார்ட்டர் (சைவம் / அசைவம்)\nவகை சாதம் அல்லது பிரியாணி\nரொட்டி & கிரேவி\nதயிர் சாதம் & ஊறுகாய்\nகுலாப் ஜாமுன்\nசுற்றுச்சூழலுக்கு உகந்த உணவுப் பெட்டி', '/images/pkg-corporate.webp', 'active');

-- Gallery Images
INSERT IGNORE INTO gallery_images (id, image, caption, caption_ta, category, sort_order, status) VALUES
  (1, '/images/gallery-wedding.webp', 'Grand Banana Leaf Sadhya Setup — Coimbatore Wedding', 'பாரம்பரிய வாழை இலை விருந்து ஏற்பாடு — கோயம்புத்தூர் திருமணம்', 'Weddings', 1, 'active'),
  (2, '/images/gallery-buffet.webp', 'Warm Chafing Dish Buffet Line — Codissia Trade Fair Hall', 'சூடான பஃபே உணவு வரிசை — கொடிசியா அரங்கம்', 'Corporate', 2, 'active'),
  (3, '/images/gallery-biryani.webp', 'Freshly Prepared Seeraga Samba Dum Biryani', 'சூடாகத் தயாரிக்கப்பட்ட சீரக சம்பா தம் பிரியாணி', 'Signature Dishes', 3, 'active'),
  (4, '/images/gallery-sweets.webp', 'Handcrafted Festive Sweets & Payasam Counter', 'பாரம்பரிய விழாக்கால இனிப்புகள் & பாயசம் கவுண்டர்', 'Sweets', 4, 'active'),
  (5, '/images/gallery-outdoor.webp', 'Outdoor Lawn Reception Live Counters — Peelamedu', 'வெளிப்புற வரவேற்பு லைவ் கவுண்டர்கள் — பீளமேடு', 'Outdoor', 5, 'active'),
  (6, '/images/gallery-tiffin.webp', 'Morning Muhurtham Tiffin Service', 'அதிகாலை முகூர்த்தச் சிற்றுண்டி பரிமாறல்', 'Weddings', 6, 'active');

-- Reviews (user-written reviews remain in submitted language)
INSERT IGNORE INTO reviews (id, customer_name, rating, review, status, created_at) VALUES
  (1, 'Karthikeyan & Priya, RS Puram', 5, 'VKS Catering handled our 650-guest wedding reception seamlessly. Every guest praised the Seeraga Samba biryani and warm Gulab Jamun.', 'approved', '2026-10-18 11:30:00'),
  (2, 'Meenakshi Sundaram, Saibaba Colony', 5, 'Punctual morning tiffin and traditional banana-leaf lunch for our housewarming. Cleanliness and taste were truly homely yet grand.', 'approved', '2026-11-04 16:15:00'),
  (3, 'Aravindh Krishnan, TidEL Park Coimbatore', 5, 'We book VKS Catering for all our quarterly corporate townhalls. Consistent spice balance, zero delays, and prompt coordination.', 'approved', '2026-11-22 14:45:00'),
  (4, 'Deepa Balasubramanian, Race Course', 4, 'Chicken 65 and Elaneer Payasam were the showstoppers at our daughter''s birthday party. Very polite serving staff.', 'approved', '2026-12-01 19:20:00');

-- FAQs
INSERT IGNORE INTO faqs (id, question, question_ta, answer, answer_ta, sort_order, status) VALUES
  (1, 'How far in advance should we book VKS Catering?', 'VKS Catering-ஐ எவ்வளவு நாட்களுக்கு முன்பே முன்பதிவு செய்ய வேண்டும்?', 'For weddings and large functions (300+ guests), we recommend booking 4 to 8 weeks in advance. For birthday parties or corporate lunches, 5 to 7 days notice is usually sufficient.', 'திருமணம் மற்றும் பெரிய நிகழ்ச்சிகளுக்கு (300+ விருந்தினர்கள்) 4 முதல் 8 வாரங்களுக்கு முன்பே முன்பதிவு செய்வது சிறந்தது. பிறந்தநாள் அல்லது அலுவலக நிகழ்வுகளுக்கு 5 முதல் 7 நாட்கள் முன்பு தெரிவித்தால் போதுமானது.', 1, 'active'),
  (2, 'What is the minimum guest count for catering orders?', 'கேட்டரிங் ஆர்டர்களுக்கான குறைந்தபட்ச விருந்தினர் எண்ணிக்கை எவ்வளவு?', 'Our custom buffet and banana-leaf catering starts from 40 guests for corporate/family gatherings and 75+ guests for full-service packages. Reach out on WhatsApp for smaller intimate events.', 'நிறுவன மற்றும் குடும்ப விழாக்களுக்கு 40 விருந்தினர்கள் முதல், முழு சேவைத் தொகுப்புகளுக்கு 75+ விருந்தினர்கள் முதல் ஏற்பாடு செய்கிறோம். சிறிய நிகழ்வுகளுக்கு WhatsApp-இல் தொடர்பு கொள்ளவும்.', 2, 'active'),
  (3, 'How do I get a quotation for my event?', 'என் நிகழ்ச்சிக்கான விலைப்புள்ளியை எவ்வாறு பெறுவது?', 'Choose your dishes or send an enquiry. We will share your personalised quotation on WhatsApp.', 'உங்கள் உணவுகளைத் தேர்ந்தெடுக்கவும் அல்லது விசாரணை அனுப்பவும். உங்கள் தேவைக்கேற்ற விலைப்புள்ளியை நாங்கள் WhatsApp-இல் பகிர்வோம்.', 3, 'active'),
  (4, 'Do you provide both Vegetarian and Non-Vegetarian menus with separate cooking vessels?', 'சைவம் மற்றும் அசைவ உணவுகளுக்குத் தனித்தனி பாத்திரங்களில் சமைக்கப்படுகிறதா?', 'Yes! We maintain strictly separate utensils, prep stations, and serving counters for pure vegetarian and non-vegetarian spreads.', 'ஆம்! சுத்த சைவம் மற்றும் அசைவ உணவுகளுக்குத் தனித்தனி பாத்திரங்கள், சமையல் இடங்கள் மற்றும் பரிமாறும் கவுண்டர்கள் பராமரிக்கப்படுகின்றன.', 4, 'active'),
  (5, 'Which areas around Coimbatore do you serve?', 'கோயம்புத்தூரைச் சுற்றியுள்ள எந்தப் பகுதிகளுக்கு சேவை வழங்குகிறீர்கள்?', 'We serve all of Coimbatore including Ondipudur, Singanallur, RS Puram, Gandhipuram, Peelamedu, Saibaba Colony, Race Course, Saravanampatti, Pollachi, Tiruppur, and Mettupalayam.', 'ஒண்டிப்புதூர், சிங்காநல்லூர், RS புரம், காந்திபுரம், பீளமேடு, சாய்பாபா காலனி, ரேஸ் கோர்ஸ், சரவணம்பட்டி, பொள்ளாச்சி, திருப்பூர் மற்றும் மேட்டுப்பாளையம் என கோயம்புத்தூர் முழுவதும் சேவை வழங்குகிறோம்.', 5, 'active'),
  (6, 'Do you accept online payments on the website?', 'இணையதளத்தில் ஆன்லைன் கட்டணம் செலுத்த வேண்டுமா?', 'No, we do not collect payments on the website. Once you submit your enquiry and receive your quotation on WhatsApp, booking confirmation and event details are arranged directly with our team.', 'இல்லை, இணையதளத்தில் எந்தக் கட்டணமும் வசூலிக்கப்படுவதில்லை. நீங்கள் விசாரணையை அனுப்பி WhatsApp-இல் விலைப்புள்ளி பெற்ற பிறகு, முன்பதிவு விவரங்கள் நேரடியாக எங்கள் குழுவுடன் உறுதி செய்யப்படும்.', 6, 'active');

-- Site Settings (WhatsApp stored in international format without + or spaces; temporary number 918124754600)
INSERT IGNORE INTO settings (`key`, value) VALUES
  ('site_title', 'VKS Catering'),
  ('tagline', 'Delicious Moments, Perfectly Served'),
  ('tagline_ta', 'சுவையான தருணங்கள், சிறப்பான உபசரிப்பு'),
  ('whatsapp_number', '918124754600'),
  ('phone', '81247 54600'),
  ('phone_2', '73737 34339'),
  ('phone_3', '63837 56965'),
  ('email', 'bookings@vkscatering.in'),
  ('address', '1, Pattaiyam Thottam, Nesavalar Colony Road, Ondipudur, Coimbatore - 641016.'),
  ('address_ta', '1, பட்டையம் தோட்டம், நெசவாளர் காலனி சாலை, ஒண்டிப்புதூர், கோயம்புத்தூர் - 641016.'),
  ('hours', 'Mon - Sun: 7:00 AM - 10:00 PM'),
  ('hours_ta', 'திங்கள் - ஞாயிறு: காலை 7:00 - இரவு 10:00'),
  ('map_embed', 'https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d15666.284!2d77.0585!3d11.0067!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x3ba857f6d9e0f2b5%3A0x606b6a56e35c3e12!2sOndipudur%2C%20Coimbatore%2C%20Tamil%20Nadu%20641016!5e0!3m2!1sen!2sin!4v1700000000000');

-- Social Links
INSERT IGNORE INTO social_links (id, youtube, facebook, whatsapp, instagram, google_map) VALUES
  (1, 'https://youtube.com/@vkscateringcbe', 'https://facebook.com/vkscateringcbe', 'https://wa.me/918124754600', 'https://instagram.com/vkscateringcbe', 'https://maps.google.com/?q=Ondipudur,Coimbatore,Tamil+Nadu+641016');

-- Sample Customers, Enquiries, Enquiry Items & Bookings
INSERT IGNORE INTO customers (id, name, phone, email) VALUES
  (1, 'Senthil Nathan', '9842211223', 'senthil.nathan@example.com'),
  (2, 'Kavitha Rajendran', '9789044556', 'kavitha.r@example.com');

INSERT IGNORE INTO enquiries (id, customer_id, event_type, event_date, location, guests, message, notes, estimated_total, status, source, lang, created_at) VALUES
  (1, 1, 'Wedding', '2026-12-27', 'Codissia Hall, Peelamedu, Coimbatore', 400, 'Looking for banana leaf lunch service with separate veg & non-veg counters.', 'Confirmed tasting on 2026-12-14.', NULL, 'confirmed', 'menu', 'en', '2026-12-03 10:15:00'),
  (2, 2, 'Birthday / Party', '2026-12-20', 'Race Course Road, Coimbatore', 80, 'Evening dinner buffet with Chicken 65 and Gulab Jamun.', 'Follow up regarding dessert count.', NULL, 'contacted', 'menu', 'en', '2026-12-06 15:40:00');

INSERT IGNORE INTO enquiry_items (id, enquiry_id, menu_item_id, item_name, quantity, unit_price) VALUES
  (1, 1, 6, 'Veg Meals', 200, NULL),
  (2, 1, 7, 'Chicken Biryani', 200, NULL),
  (3, 1, 8, 'Mutton Curry', 160, NULL),
  (4, 1, 9, 'Gulab Jamun', 400, NULL),
  (5, 2, 3, 'Chicken 65', 80, NULL),
  (6, 2, 7, 'Chicken Biryani', 80, NULL),
  (7, 2, 9, 'Gulab Jamun', 80, NULL);

INSERT IGNORE INTO bookings (id, enquiry_id, customer_id, event_date, location, guests, total_amount, advance_amount, balance_amount, status, created_at) VALUES
  (1, 1, 1, '2026-12-27', 'Codissia Hall, Peelamedu, Coimbatore', 400, 118000.00, 40000.00, 78000.00, 'confirmed', '2026-12-05 12:00:00');
