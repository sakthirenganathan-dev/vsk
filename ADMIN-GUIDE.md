# VKS Catering — Owner Admin Guide

Welcome to the VKS Catering Admin Panel! Customers never see prices on the website — they choose dishes, quantities, or packages and send their enquiry so you can share a personalised quotation directly on WhatsApp. Use this guide to manage your dishes, enquiries, bookings (with optional private payment tracking for owner use only), reviews, and WhatsApp number without needing technical help.

---

## 1. Signing In & Changing Your Password
1. Visit `/admin/login` on your phone or computer.
2. Enter your **Email Address** and **Password**, then tap **Sign In**.
3. For security, go to **Change Password** in the left menu (or tap the menu icon `☰` on mobile) and choose a strong password of at least 10 characters.
4. Your session logs out automatically after 60 minutes of inactivity. Always tap **Logout** when using a shared computer.

---

## 2. Adding or Updating a Dish
1. Open **Menu Items** in the sidebar.
2. Tap **+ Add Menu Item** to create a dish (or **Edit** next to an existing dish).
3. Fill in:
   - **Dish Name**, **Category** (Breakfast, Starters, Lunch, Sweets), and **Short Description**.
   - **Tamil Name & Tamil Description (Optional)**: Enter Tamil text in the *Tamil (optional, English is shown if empty)* fields. If left blank, the Tamil website (`/ta`) automatically displays your English name and description as a fallback.
   - **Dietary Type** (Veg or Non-Veg) and **Meal Type**.
   - **Dish Image (Optional)**: Choose a JPEG, PNG, or WebP photo up to 2 MB. It is automatically resized and optimized.
4. Tap **Create Menu Item** (or **Save Menu Item Changes**).
5. **Tracking Missing Tamil Translations**: Menu Items and Packages lists display a green **TA** badge next to translated items (or **No TA** when missing). Use the **Tamil -> Missing Tamil** filter on Menu Items or Packages to quickly find items that still need Tamil text. Categories, Gallery captions, FAQs, and Settings (`Tagline`, `Address`, `Opening Hours`) also accept optional Tamil fields.
6. **Quick On/Off Toggle**: On the Menu Items list, tap the green **Active** or grey **Inactive** button in the Status column to hide or show a dish instantly.
7. **Deleting vs Archiving**: Dishes never included in customer enquiries are deleted permanently. Dishes that appear in past enquiries are **Archived** safely so old enquiry records never lose dish details (you can filter by *Archived* and tap **Restore** anytime).

---

## 3. Handling Customer Enquiries & Replying on WhatsApp
1. Open **Enquiries** in the sidebar (or click **View** on Dashboard under *Recent Enquiries*).
2. You can search by customer name, phone, or venue, and filter by status (`new`, `contacted`, `pending`, `confirmed`, `lost`) or source (`menu`, `quote`, `package`).
3. On the Enquiry page:
   - Look at the **EN** or **TA** badge next to the enquiry source — **TA** means the customer submitted the enquiry from the Tamil site (`/ta`) and received a Tamil WhatsApp message. Dish names saved inside the enquiry remain in English so your records are always easy to read.
   - Review the customer's selected dishes, guest count, date, and location.
   - Tap the green **Reply on WhatsApp** button to open WhatsApp directly to the customer's phone with a prefilled greeting mentioning their event date.
   - Update the **Status** (e.g. `contacted`) and write any follow-up notes under **Internal Notes**, then tap **Save Status & Notes**.

---

## 4. Converting an Enquiry to a Confirmed Booking
1. Open the Enquiry page and scroll to **Convert to Booking**.
2. Confirm or adjust the **Event Date**, **Venue / Location**, and **Guests**.
3. Enter your optional private **Total Amount (₹)** and any **Advance Paid (₹)** agreed with the customer on WhatsApp (for your own internal accounting — you may also leave amounts blank if not yet finalised, and they are never shown to customers).
4. Tap **Confirm & Create Booking**. The system automatically calculates the remaining balance and marks the enquiry as `confirmed`.
5. To update an advance payment later or cancel a booking, go to **Bookings**, tap **Edit**, update the advance or set Status to `cancelled`, and tap **Save Booking Changes**. Cancelled bookings stay in your history but are excluded from Dashboard **Total Revenue**.

---

## 5. Approving Customer Reviews
1. New reviews submitted on the public website wait in **Pending** moderation (shown as a yellow badge next to **Reviews** in the sidebar).
2. Open **Reviews** → **Pending**, read the review, and tap **Approve** to publish it or **Hide** / **Delete** if unwanted.

---

## 6. Changing Your WhatsApp Number, Contact Details & Map
1. Open **Settings & Social** in the sidebar.
2. Update **WhatsApp Number** using **digits only** in international format without `+` or spaces (temporary value: `918124754600` — confirm final WhatsApp number with the owner). You can also maintain up to three 10-digit display cell numbers (`81247 54600`, `73737 34339`, `63837 56965`).
3. To update the Contact map, paste either a Google Maps `<iframe ...>` embed code or the `https://www.google.com/maps/embed...` URL into **Google Map Embed**.
4. Check the **Live Preview** card on the right, then tap **Save Settings & Social Links**. Every WhatsApp button, header, footer, and Contact page updates immediately.

---

## 7. Reviewing Tamil Translations
1. Seeded demo phrases and website UI strings are collected in `locales/REVIEW-ta.md` for Tamil proofreading.
2. You can edit any category, dish, package, gallery caption, FAQ, tagline, address, or opening hours directly in the admin panel without touching code.
