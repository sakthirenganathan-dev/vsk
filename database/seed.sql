-- VKS Catering Seed Data (2026 Realistic Sample Data for Coimbatore)
-- Admin user is seeded separately from .env via database/seedAdmin.js

USE vks_catering;

-- Categories
INSERT INTO categories (id, name, slug, sort_order, status) VALUES
  (1, 'Breakfast', 'breakfast', 1, 'active'),
  (2, 'Starters', 'starters', 2, 'active'),
  (3, 'Lunch', 'lunch', 3, 'active'),
  (4, 'Sweets', 'sweets', 4, 'active')
ON DUPLICATE KEY UPDATE
  name = VALUES(name),
  sort_order = VALUES(sort_order),
  status = VALUES(status);

-- Menu Items (realistic sample items & pricing)
INSERT INTO menu_items (id, category_id, name, description, price, image, is_veg, meal_type, status, sort_order) VALUES
  (1, 1, 'Traditional Kongu Tiffin Combo', 'Soft idlis, crispy medu vada, ven pongal, mini masala dosa, coconut & kara chutneys, and tiffin sambar.', 90.00, '/images/dish-tiffin.webp', 1, 'breakfast', 'active', 1),
  (2, 1, 'Ghee Pongal & Medu Vada', 'Slow-simmered Kongu ghee pongal tempered with cashews and black pepper, served with two crisp vadas.', 75.00, '/images/dish-pongal.webp', 1, 'breakfast', 'active', 2),
  (3, 2, 'Chicken 65', 'Crispy boneless chicken marinated with South Indian spices, curry leaves, and garlic.', 150.00, '/images/dish-chicken65.webp', 0, 'starters', 'active', 3),
  (4, 2, 'Gobi Manchurian Dry', 'Golden cauliflower florets tossed in aromatic garlic, pepper, and spring onion glaze.', 110.00, '/images/dish-gobi.webp', 1, 'starters', 'active', 4),
  (5, 2, 'Paneer Tikka Skewers', 'Char-grilled cottage cheese cubes marinated in hung curd, Kashmiri chilli, and kasuri methi.', 140.00, '/images/dish-paneer.webp', 1, 'starters', 'active', 5),
  (6, 3, 'Veg Meals', 'Traditional banana-leaf vegetarian feast with rice, sambar, rasam, kootu, poriyal, appalam, curd, and pickle.', 120.00, '/images/dish-veg-meals.webp', 1, 'lunch', 'active', 6),
  (7, 3, 'Chicken Biryani', 'Fragrant Seeraga Samba rice slow-cooked in dum with tender spiced chicken, served with raita and brinjal gravy.', 180.00, '/images/dish-biryani.webp', 0, 'lunch', 'active', 7),
  (8, 3, 'Mutton Curry', 'Rich Kongu-style slow-braised mutton curry with roasted coriander, fennel, and shallots.', 200.00, '/images/dish-mutton.webp', 0, 'lunch', 'active', 8),
  (9, 4, 'Gulab Jamun', 'Warm melt-in-the-mouth milk-solid dumplings steeped in cardamom and rose-water syrup.', 40.00, '/images/dish-jamun.webp', 1, 'sweets', 'active', 9),
  (10, 4, 'Elaneer Payasam', 'Chilled tender coconut kheer garnished with roasted cashews and cardamom.', 60.00, '/images/dish-payasam.webp', 1, 'sweets', 'active', 10)
ON DUPLICATE KEY UPDATE
  name = VALUES(name),
  description = VALUES(description),
  price = VALUES(price),
  is_veg = VALUES(is_veg),
  meal_type = VALUES(meal_type),
  status = VALUES(status);

-- Packages
INSERT INTO packages (id, name, description, price_per_head, min_guests, inclusions, image, status) VALUES
  (1, 'Kongu Heritage Veg Feast', 'Complete traditional banana-leaf wedding & family function vegetarian menu served with warm hospitality.', 320.00, 100, 'Welcome Drink\n2 Traditional Sweets\n3 Starters / Vadai\nSteamed Rice, Sambar, Vatha Kulambu & Rasam\n2 Poriyal, 1 Kootu, Avial\nCurd, Appalam, Pickle & Banana\nIce Cream / Paan Counter', '/images/pkg-wedding.webp', 'active'),
  (2, 'Royal Non-Veg Celebration', 'Grand celebration menu featuring Coimbatore Seeraga Samba Biryani and signature Kongu non-veg delicacies.', 460.00, 75, 'Welcome Mocktail\nChicken 65 & Pepper Fry Starters\nSeeraga Samba Chicken Biryani\nMutton Curry & Parotta / Chapati\nVeg Kurma & Onion Raita\nGulab Jamun & Vanilla Ice Cream', '/images/pkg-nonveg.webp', 'active'),
  (3, 'Corporate & Executive Lunch', 'Hygienically packed or buffet-style balanced meals crafted for Coimbatore offices, conferences, and college events.', 220.00, 40, '1 Starter (Veg / Non-Veg option)\nVariety Rice or Biryani\nRoti & Rich Gravy\nCurd Rice & Pickle\nGulab Jamun\nDisposable Eco-Tableware', '/images/pkg-corporate.webp', 'active')
ON DUPLICATE KEY UPDATE
  name = VALUES(name),
  description = VALUES(description),
  price_per_head = VALUES(price_per_head),
  min_guests = VALUES(min_guests),
  inclusions = VALUES(inclusions),
  status = VALUES(status);

-- Gallery Images
INSERT INTO gallery_images (id, image, caption, category, sort_order, status) VALUES
  (1, '/images/gallery-wedding.webp', 'Grand Banana Leaf Sadhya Setup — RS Puram Wedding', 'Weddings', 1, 'active'),
  (2, '/images/gallery-buffet.webp', 'Warm Chafing Dish Buffet Line — Codissia Trade Fair Hall', 'Corporate', 2, 'active'),
  (3, '/images/gallery-biryani.webp', 'Freshly Prepared Seeraga Samba Dum Biryani', 'Signature Dishes', 3, 'active'),
  (4, '/images/gallery-sweets.webp', 'Handcrafted Festive Sweets & Payasam Counter', 'Sweets', 4, 'active'),
  (5, '/images/gallery-outdoor.webp', 'Outdoor Lawn Reception Live Counters — Peelamedu', 'Outdoor', 5, 'active'),
  (6, '/images/gallery-tiffin.webp', 'Morning Muhurtham Tiffin Service', 'Weddings', 6, 'active')
ON DUPLICATE KEY UPDATE
  caption = VALUES(caption),
  category = VALUES(category),
  sort_order = VALUES(sort_order),
  status = VALUES(status);

-- Reviews (approved samples from 2026)
INSERT INTO reviews (id, customer_name, rating, review, status, created_at) VALUES
  (1, 'Karthikeyan & Priya, RS Puram', 5, 'VKS Catering handled our 650-guest wedding reception seamlessly. Every guest praised the Seeraga Samba biryani and warm Gulab Jamun.', 'approved', '2026-10-18 11:30:00'),
  (2, 'Meenakshi Sundaram, Saibaba Colony', 5, 'Punctual morning tiffin and traditional banana-leaf lunch for our housewarming. Cleanliness and taste were truly homely yet grand.', 'approved', '2026-11-04 16:15:00'),
  (3, 'Aravindh Krishnan, TidEL Park Coimbatore', 5, 'We book VKS Catering for all our quarterly corporate townhalls. Consistent spice balance, zero delays, and transparent billing.', 'approved', '2026-11-22 14:45:00'),
  (4, 'Deepa Balasubramanian, Race Course', 4, 'Chicken 65 and Elaneer Payasam were the showstoppers at our daughter''s birthday party. Very polite serving staff.', 'approved', '2026-12-01 19:20:00')
ON DUPLICATE KEY UPDATE
  customer_name = VALUES(customer_name),
  rating = VALUES(rating),
  review = VALUES(review),
  status = VALUES(status);

-- FAQs
INSERT INTO faqs (id, question, answer, sort_order, status) VALUES
  (1, 'How far in advance should we book VKS Catering?', 'For weddings and large functions (300+ guests), we recommend booking 4 to 8 weeks in advance. For birthday parties or corporate lunches, 5 to 7 days notice is usually sufficient.', 1, 'active'),
  (2, 'What is the minimum guest count for catering orders?', 'Our custom buffet and banana-leaf catering starts from 40 guests for corporate/family gatherings and 75+ guests for full-service packages. Reach out on WhatsApp for smaller intimate events.', 2, 'active'),
  (3, 'Are the menu prices shown on the website final?', 'No. All prices and totals displayed on the menu calculator are approximate estimates excluding applicable GST and venue transportation charges. We share a final itemised quotation after discussing guest count, service style, and venue details.', 3, 'active'),
  (4, 'Do you provide both Vegetarian and Non-Vegetarian menus with separate cooking vessels?', 'Yes! We maintain strictly separate utensils, prep stations, and serving counters for pure vegetarian and non-vegetarian spreads.', 4, 'active'),
  (5, 'Which areas around Coimbatore do you serve?', 'We serve all of Coimbatore including RS Puram, Gandhipuram, Peelamedu, Saibaba Colony, Race Course, Saravanampatti, Singanallur, Pollachi, Tiruppur, and Mettupalayam.', 5, 'active'),
  (6, 'Do you accept online payments on the website?', 'No, we do not collect payments on the website. Once you submit your enquiry via WhatsApp and approve the final quotation, booking confirmation and advance details are arranged directly with our team.', 6, 'active')
ON DUPLICATE KEY UPDATE
  question = VALUES(question),
  answer = VALUES(answer),
  sort_order = VALUES(sort_order),
  status = VALUES(status);

-- Site Settings (WhatsApp stored in international format without + or spaces)
INSERT INTO settings (`key`, value) VALUES
  ('site_title', 'VKS Catering'),
  ('tagline', 'Delicious Food, Memorable Moments'),
  ('whatsapp_number', '919842255511'),
  ('phone', '+91 98422 55511'),
  ('email', 'bookings@vkscatering.in'),
  ('address', '42, Diwan Bahadur Road, RS Puram, Coimbatore, Tamil Nadu 641002'),
  ('hours', 'Mon - Sun: 7:00 AM - 10:00 PM'),
  ('map_embed', 'https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d15665.120266070586!2d76.9422!3d11.0098!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x3ba859af2f971cb5%3A0x2fc1c81e183ed282!2sR.S.%20Puram%2C%20Coimbatore%2C%20Tamil%20Nadu!5e0!3m2!1sen!2sin!4v1700000000000'),
  ('gst_note', 'All totals are estimates excluding GST and transport charges.')
ON DUPLICATE KEY UPDATE
  value = VALUES(value);

-- Social Links
INSERT INTO social_links (id, youtube, facebook, whatsapp, instagram, google_map) VALUES
  (1, 'https://youtube.com/@vkscateringcbe', 'https://facebook.com/vkscateringcbe', 'https://wa.me/919842255511', 'https://instagram.com/vkscateringcbe', 'https://maps.google.com/?q=RS+Puram,Coimbatore,Tamil+Nadu+641002')
ON DUPLICATE KEY UPDATE
  youtube = VALUES(youtube),
  facebook = VALUES(facebook),
  whatsapp = VALUES(whatsapp),
  instagram = VALUES(instagram),
  google_map = VALUES(google_map);

-- Sample Customers, Enquiries, Enquiry Items & Bookings (Current 2026/2027 dates)
INSERT INTO customers (id, name, phone, email) VALUES
  (1, 'Senthil Nathan', '9842211223', 'senthil.nathan@example.com'),
  (2, 'Kavitha Rajendran', '9789044556', 'kavitha.r@example.com')
ON DUPLICATE KEY UPDATE
  name = VALUES(name),
  phone = VALUES(phone);

INSERT INTO enquiries (id, customer_id, event_type, event_date, location, guests, message, notes, estimated_total, status, source, created_at) VALUES
  (1, 1, 'Wedding', '2026-12-27', 'Codissia Hall, Peelamedu, Coimbatore', 400, 'Looking for banana leaf lunch service with separate veg & non-veg counters.', 'Confirmed tasting on 2026-12-14.', 112000.00, 'confirmed', 'menu', '2026-12-03 10:15:00'),
  (2, 2, 'Birthday / Party', '2026-12-20', 'Race Course Road, Coimbatore', 80, 'Evening dinner buffet with Chicken 65 and Gulab Jamun.', 'Follow up regarding dessert count.', 29600.00, 'contacted', 'menu', '2026-12-06 15:40:00')
ON DUPLICATE KEY UPDATE
  event_type = VALUES(event_type),
  event_date = VALUES(event_date),
  status = VALUES(status);

INSERT INTO enquiry_items (id, enquiry_id, menu_item_id, item_name, quantity, unit_price) VALUES
  (1, 1, 6, 'Veg Meals', 200, 120.00),
  (2, 1, 7, 'Chicken Biryani', 200, 180.00),
  (3, 1, 8, 'Mutton Curry', 160, 200.00),
  (4, 1, 9, 'Gulab Jamun', 400, 40.00),
  (5, 2, 3, 'Chicken 65', 80, 150.00),
  (6, 2, 7, 'Chicken Biryani', 80, 180.00),
  (7, 2, 9, 'Gulab Jamun', 80, 40.00)
ON DUPLICATE KEY UPDATE
  quantity = VALUES(quantity),
  unit_price = VALUES(unit_price);

INSERT INTO bookings (id, enquiry_id, customer_id, event_date, location, guests, total_amount, advance_amount, balance_amount, status, created_at) VALUES
  (1, 1, 1, '2026-12-27', 'Codissia Hall, Peelamedu, Coimbatore', 400, 118000.00, 40000.00, 78000.00, 'confirmed', '2026-12-05 12:00:00')
ON DUPLICATE KEY UPDATE
  total_amount = VALUES(total_amount),
  advance_amount = VALUES(advance_amount),
  balance_amount = VALUES(balance_amount),
  status = VALUES(status);
