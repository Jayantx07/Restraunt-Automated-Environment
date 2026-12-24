-- Smart Dining OS — Realistic Jaipur Demo Seed Data
-- Restaurant: Marigold & Mint (slug: marigold-jaipur)
-- Demo Waiter PINs: 1111 (Aarav), 2222 (Priya), 3333 (Vikram), 4444 (Neha)
-- Demo Table 1 QR URL: /t/marigold-jaipur/t1-8f3c9a2e7b1d4056a9c8e1f2d3b4a567

do $$
declare
  v_rest_id uuid := '11111111-1111-1111-1111-111111111111';

  v_cat_starters uuid := '22222222-2222-2222-2222-222222222201';
  v_cat_chaat    uuid := '22222222-2222-2222-2222-222222222202';
  v_cat_mains    uuid := '22222222-2222-2222-2222-222222222203';
  v_cat_breads   uuid := '22222222-2222-2222-2222-222222222204';
  v_cat_bevs     uuid := '22222222-2222-2222-2222-222222222205';
  v_cat_desserts uuid := '22222222-2222-2222-2222-222222222206';

  v_item_coke    uuid := '33333333-3333-3333-3333-333333333320';
begin
  -- 1. Restaurant & Settings
  insert into public.restaurants (id, slug, name, city)
  values (v_rest_id, 'marigold-jaipur', 'Marigold & Mint', 'Jaipur')
  on conflict (id) do nothing;

  insert into public.restaurant_settings (
    restaurant_id,
    scan_timeout_minutes,
    alert_escalation_minutes,
    google_review_url
  )
  values (
    v_rest_id,
    10,
    2,
    'https://www.google.com/search?q=Marigold+and+Mint+Jaipur+Reviews'
  )
  on conflict (restaurant_id) do nothing;

  -- 2. Staff (4 Waiters with hashed 4-digit PINs + 1 Admin with demo password 'marigold123')
  insert into public.staff (id, restaurant_id, name, role, email, pin_hash, password_hash) values
    ('44444444-4444-4444-4444-444444444401', v_rest_id, 'Aarav Sharma', 'waiter', null, crypt('1111', gen_salt('bf')), null),
    ('44444444-4444-4444-4444-444444444402', v_rest_id, 'Priya Rathore', 'waiter', null, crypt('2222', gen_salt('bf')), null),
    ('44444444-4444-4444-4444-444444444403', v_rest_id, 'Vikram Singh', 'waiter', null, crypt('3333', gen_salt('bf')), null),
    ('44444444-4444-4444-4444-444444444404', v_rest_id, 'Neha Meena', 'waiter', null, crypt('4444', gen_salt('bf')), null),
    ('44444444-4444-4444-4444-444444444405', v_rest_id, 'Rohan Khandelwal', 'admin', 'admin@marigoldjaipur.in', null, crypt('marigold123', gen_salt('bf')))
  on conflict (id) do update
    set password_hash = coalesce(public.staff.password_hash, excluded.password_hash);

  -- 3. 6 Dining Tables with long random QR tokens
  insert into public.dining_tables (id, restaurant_id, table_number, label, qr_token) values
    ('55555555-5555-5555-5555-555555555501', v_rest_id, 1, 'Table 1', 't1-8f3c9a2e7b1d4056a9c8e1f2d3b4a567'),
    ('55555555-5555-5555-5555-555555555502', v_rest_id, 2, 'Table 2', 't2-4e7b2d9a1c8f4560b3e7d2a9f1c4e890'),
    ('55555555-5555-5555-5555-555555555503', v_rest_id, 3, 'Table 3', 't3-9a1d5c7e3b2f4891a6d4c8e2f0b5a123'),
    ('55555555-5555-5555-5555-555555555504', v_rest_id, 4, 'Table 4', 't4-2c6f8a4d1e9b4320c5a7d1f3e8b2c456'),
    ('55555555-5555-5555-5555-555555555505', v_rest_id, 5, 'Table 5', 't5-7b4e1d9c3a6f4782d8e2a5c9f1b4d789'),
    ('55555555-5555-5555-5555-555555555506', v_rest_id, 6, 'Table 6', 't6-5d9a3f7c2e1b4653e4b8c2a7d9f1e345')
  on conflict (id) do nothing;

  -- 4. 6 Categories with Hindi names
  insert into public.menu_categories (id, restaurant_id, name_en, name_hi, sort_order) values
    (v_cat_starters, v_rest_id, 'Signature Starters', 'सिग्नेचर स्टार्टर्स', 1),
    (v_cat_chaat,    v_rest_id, 'Chaats & Street', 'चाट और स्ट्रीट', 2),
    (v_cat_mains,    v_rest_id, 'Royal Mains', 'शाही मुख्य व्यंजन', 3),
    (v_cat_breads,   v_rest_id, 'Breads & Rice', 'रोटी और चावल', 4),
    (v_cat_bevs,     v_rest_id, 'Beverages', 'पेय पदार्थ', 5),
    (v_cat_desserts, v_rest_id, 'Desserts', 'मिठाई', 6)
  on conflict (id) do nothing;

  -- 5. 25 Veg-heavy Indian Dishes (21 Veg, 4 Non-Veg)
  insert into public.menu_items (
    id, restaurant_id, category_id, veg, name_en, name_hi, subtitle_en, subtitle_hi,
    tags, spice_level, serves, is_signature, variants, price_paise, sort_order
  ) values
    -- Signature Starters (5)
    ('33333333-3333-3333-3333-333333333301', v_rest_id, v_cat_starters, true,
      'Tandoori Paneer Tikka', 'तंदूरी पनीर टिक्का',
      'Charred cottage cheese cubes in spiced yogurt', 'मसालेदार दही में भुना पनीर',
      array['Bestseller', 'Chef Special'], 'medium', 2, true,
      '[{"name_en":"Half (4 pcs)","name_hi":"हाफ (4 पीस)","price_paise":22000},{"name_en":"Full (8 pcs)","name_hi":"फुल (8 पीस)","price_paise":34000}]'::jsonb,
      22000, 1),
    ('33333333-3333-3333-3333-333333333302', v_rest_id, v_cat_starters, true,
      'Hara Bhara Kabab', 'हरा भरा कबाब',
      'Crispy spinach and green pea patties', 'पालक और मटर के कुरकुरे कबाब',
      array['Bestseller'], 'mild', 2, true, '[]'::jsonb, 24000, 2),
    ('33333333-3333-3333-3333-333333333303', v_rest_id, v_cat_starters, true,
      'Crispy Corn Chilli Pepper', 'क्रिस्पी कॉर्न चिली पेपर',
      'Golden sweet corn tossed with crushed pepper', 'काली मिर्च और मसालों में भुना स्वीट कॉर्न',
      array['Spicy'], 'spicy', 2, false, '[]'::jsonb, 21000, 3),
    ('33333333-3333-3333-3333-333333333304', v_rest_id, v_cat_starters, true,
      'Dahi Ke Sholay', 'दही के शोले',
      'Crisp bread rolls stuffed with hung curd', 'गाढ़े दही और मसालों से भरे कुरकुरे रोल',
      array['Chef Special'], 'mild', 2, true, '[]'::jsonb, 25000, 4),
    ('33333333-3333-3333-3333-333333333305', v_rest_id, v_cat_starters, false,
      'Murgh Malai Tikka', 'मुर्ग मलाई टिक्का',
      'Creamy cardamom-kissed chicken morsels', 'क्रीम और इलायची के स्वाद वाला चिकन टिक्का',
      array['Bestseller'], 'mild', 2, true, '[]'::jsonb, 36000, 5),

    -- Chaats & Street (4)
    ('33333333-3333-3333-3333-333333333306', v_rest_id, v_cat_chaat, true,
      'Jaipur Pyaaz Kachori Chaat', 'जयपुर प्याज़ कचौरी चाट',
      'Flaky onion kachori topped with chutneys and curd', 'दही और चटनी के साथ खस्ता प्याज़ कचौरी',
      array['Bestseller'], 'medium', 1, true, '[]'::jsonb, 14000, 1),
    ('33333333-3333-3333-3333-333333333307', v_rest_id, v_cat_chaat, true,
      'Palak Patta Chaat', 'पालक पत्ता चाट',
      'Crisp batter-fried spinach leaves with tangy yogurt', 'कुरकुरे पालक के पत्तों की चटपटी चाट',
      array['Chef Special'], 'mild', 2, false, '[]'::jsonb, 16000, 2),
    ('33333333-3333-3333-3333-333333333308', v_rest_id, v_cat_chaat, true,
      'Aloo Tikki Chole', 'आलू टिक्की छोले',
      'Griddle-crisped potato patties over spiced chickpeas', 'गरमागरम छोले के साथ कुरकुरी आलू टिक्की',
      array['Bestseller'], 'medium', 1, false, '[]'::jsonb, 15000, 3),
    ('33333333-3333-3333-3333-333333333309', v_rest_id, v_cat_chaat, true,
      'Dahi Bhalla Papdi', 'दही भल्ला पापड़ी',
      'Soft lentil dumplings soaked in chilled sweet curd', 'ठंडे मीठे दही में डूबे नरम भल्ले और पापड़ी',
      array[]::text[], 'mild', 1, false, '[]'::jsonb, 14000, 4),

    -- Royal Mains (6)
    ('33333333-3333-3333-3333-333333333310', v_rest_id, v_cat_mains, true,
      'Dal Baati Churma Platter', 'दाल बाटी चूरमा थाली',
      'Rajasthani baked baatis with panchmel dal and ghee churma', 'पंचमेल दाल और देसी घी चूरमा के साथ बाटी',
      array['Bestseller', 'Chef Special', 'Serves 2'], 'medium', 2, true, '[]'::jsonb, 42000, 1),
    ('33333333-3333-3333-3333-333333333311', v_rest_id, v_cat_mains, true,
      'Paneer Butter Masala', 'पनीर बटर मसाला',
      'Silky tomato-cashew gravy with soft paneer cubes', 'टमाटर-काजू की मखमली ग्रेवी में नरम पनीर',
      array['Bestseller'], 'mild', 2, true,
      '[{"name_en":"Half","name_hi":"हाफ","price_paise":23000},{"name_en":"Full","name_hi":"फुल","price_paise":34000}]'::jsonb,
      23000, 2),
    ('33333333-3333-3333-3333-333333333312', v_rest_id, v_cat_mains, true,
      'Gatte Ki Sabzi', 'गट्टे की सब्ज़ी',
      'Gram flour dumplings simmered in spiced Rajasthani curd', 'राजस्थानी दही की ग्रेवी में बेसन के गट्टे',
      array['Chef Special'], 'medium', 2, false, '[]'::jsonb, 26000, 3),
    ('33333333-3333-3333-3333-333333333313', v_rest_id, v_cat_mains, true,
      'Dal Makhani', 'दाल मखनी',
      'Slow-simmered black lentils finished with cream and butter', 'धीमी आंच पर पकी मक्खन और क्रीम वाली काली दाल',
      array['Bestseller'], 'mild', 2, false,
      '[{"name_en":"Half","name_hi":"हाफ","price_paise":21000},{"name_en":"Full","name_hi":"फुल","price_paise":31000}]'::jsonb,
      21000, 4),
    ('33333333-3333-3333-3333-333333333314', v_rest_id, v_cat_mains, false,
      'Rajasthani Laal Maas', 'राजस्थानी लाल मांस',
      'Fiery Mathania chilli mutton curry slow-cooked in ghee', 'मथानिया मिर्च और देसी घी में पका मटन',
      array['Chef Special', 'Spicy'], 'spicy', 2, true, '[]'::jsonb, 52000, 5),
    ('33333333-3333-3333-3333-333333333315', v_rest_id, v_cat_mains, false,
      'Old Delhi Butter Chicken', 'बटर चिकन',
      'Tandoori chicken simmered in rich tomato fenugreek gravy', 'तंदूरी चिकन और मखनी टमाटर ग्रेवी',
      array['Bestseller'], 'mild', 2, false,
      '[{"name_en":"Half","name_hi":"हाफ","price_paise":29000},{"name_en":"Full","name_hi":"फुल","price_paise":44000}]'::jsonb,
      29000, 6),

    -- Breads & Rice (4)
    ('33333333-3333-3333-3333-333333333316', v_rest_id, v_cat_breads, true,
      'Garlic Butter Naan', 'गार्लिक बटर नान',
      'Tandoor-baked leavened flatbread brushed with garlic butter', 'लहसुन और मक्खन लगा तंदूरी नान',
      array['Bestseller'], 'mild', 1, false, '[]'::jsonb, 7500, 1),
    ('33333333-3333-3333-3333-333333333317', v_rest_id, v_cat_breads, true,
      'Tandoori Butter Roti', 'तंदूरी बटर रोटी',
      'Crisp whole-wheat tandoori roti with a brush of butter', 'मक्खन लगी गेहूं की तंदूरी रोटी',
      array[]::text[], 'mild', 1, false, '[]'::jsonb, 4000, 2),
    ('33333333-3333-3333-3333-333333333318', v_rest_id, v_cat_breads, true,
      'Subz Dum Biryani', 'सब्ज़ दम बिरयानी',
      'Fragrant basmati rice layered with spiced seasonal vegetables', 'मसालेदार सब्ज़ियों के साथ दम बासमती बिरयानी',
      array['Serves 2'], 'medium', 2, false, '[]'::jsonb, 29000, 3),
    ('33333333-3333-3333-3333-333333333319', v_rest_id, v_cat_breads, false,
      'Jaipuri Chicken Biryani', 'जयपुरी चिकन बिरयानी',
      'Aromatic saffron basmati cooked with tender spiced chicken', 'केसर बासमती और मसालेदार चिकन बिरयानी',
      array['Serves 2'], 'medium', 2, false, '[]'::jsonb, 38000, 4),

    -- Beverages (3)
    (v_item_coke, v_rest_id, v_cat_bevs, true,
      'Coca-Cola (300ml)', 'कोका-कोला (300ml)',
      'Chilled classic Coca-Cola served with ice and lemon', 'बर्फ और नींबू के साथ ठंडी कोका-कोला',
      array[]::text[], 'mild', 1, false, '[]'::jsonb, 6000, 1),
    ('33333333-3333-3333-3333-333333333321', v_rest_id, v_cat_bevs, true,
      'Jaipur Masala Chaas', 'जयपुर मसाला छाछ',
      'Chilled churned buttermilk with roasted cumin and mint', 'भुना जीरा और पुदीना वाली ठंडी छाछ',
      array['Bestseller'], 'mild', 1, false, '[]'::jsonb, 8000, 2),
    ('33333333-3333-3333-3333-333333333322', v_rest_id, v_cat_bevs, true,
      'Kesar Pista Lassi', 'केसर पिस्ता लस्सी',
      'Thick sweet yogurt lassi topped with saffron and pistachios', 'केसर और पिस्ता से सजी गाढ़ी मीठी लस्सी',
      array['Chef Special'], 'mild', 1, false, '[]'::jsonb, 13000, 3),

    -- Desserts (3)
    ('33333333-3333-3333-3333-333333333323', v_rest_id, v_cat_desserts, true,
      'Malai Ghewar', 'मलाई घेवर',
      'Crisp honeycomb disc soaked in saffron syrup and rabri', 'केसर चाशनी और रबड़ी से सजा खस्ता घेवर',
      array['Bestseller', 'Chef Special'], 'mild', 2, true, '[]'::jsonb, 22000, 1),
    ('33333333-3333-3333-3333-333333333324', v_rest_id, v_cat_desserts, true,
      'Moong Dal Halwa', 'मूंग दाल हलवा',
      'Warm slow-roasted lentil pudding rich with pure ghee', 'शुद्ध देसी घी में भुना गरमागरम मूंग दाल हलवा',
      array['Bestseller'], 'mild', 1, false, '[]'::jsonb, 18000, 2),
    ('33333333-3333-3333-3333-333333333325', v_rest_id, v_cat_desserts, true,
      'Hot Gulab Jamun (2 pcs)', 'गरम गुलाब जामुन (2 पीस)',
      'Soft khoya dumplings in warm cardamom-rose syrup', 'इलायची और गुलाब की गरम चाशनी में गुलाब जामुन',
      array[]::text[], 'mild', 1, false, '[]'::jsonb, 12000, 3)
  on conflict (id) do nothing;

  -- 6. Add-on Options
  insert into public.addon_options (id, restaurant_id, category_id, name_en, name_hi, price_paise) values
    ('66666666-6666-6666-6666-666666666601', v_rest_id, v_cat_starters, 'Extra Mint Chutney', 'एक्स्ट्रा पुदीना चटनी', 2000),
    ('66666666-6666-6666-6666-666666666602', v_rest_id, v_cat_starters, 'Cheese Dip', 'चीज़ डिप', 4500),
    ('66666666-6666-6666-6666-666666666603', v_rest_id, v_cat_mains, 'Boondi Raita Side', 'बूंदी रायता', 7000),
    ('66666666-6666-6666-6666-666666666604', v_rest_id, v_cat_mains, 'Roasted Masala Papad', 'मसाला पापड़', 4000),
    ('66666666-6666-6666-6666-666666666605', v_rest_id, null, 'Extra Desi Ghee', 'एक्स्ट्रा देसी घी', 3500)
  on conflict (id) do nothing;

  -- 7. Active v1 Offers (valid 2026-01-01 to 2028-01-01)
  insert into public.offers (
    id, restaurant_id, name, type, active, start_at, end_at,
    trigger_menu_item_id, trigger_category_id, buy_qty, free_menu_item_id, free_qty,
    target_menu_item_id, target_category_id, percent_off
  ) values
    (
      '77777777-7777-7777-7777-777777777701',
      v_rest_id,
      'Buy 2 Signature Starters, Get 1 Coca-Cola Free',
      'free_item_when_buy_x',
      true,
      '2026-01-01T00:00:00Z',
      '2028-01-01T00:00:00Z',
      null,
      v_cat_starters,
      2,
      v_item_coke,
      1,
      null,
      null,
      null
    ),
    (
      '77777777-7777-7777-7777-777777777702',
      v_rest_id,
      '15% off Chaats & Street',
      'percent_off_item_or_category',
      true,
      '2026-01-01T00:00:00Z',
      '2028-01-01T00:00:00Z',
      null,
      null,
      null,
      null,
      null,
      null,
      v_cat_chaat,
      15
    )
  on conflict (id) do nothing;
end $$;
