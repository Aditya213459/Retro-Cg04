// Each chapter has a bilingual title. Rows use printed name | price | dietary flag | choices.
// 0 means conflicting prices, v marks vegetarian selections, n marks non-veg.
const pages = [
['Tandoor · Veg','तंदूर · शाकाहारी','v',`
Saundhiya Aloo|260
Forever New Paneer Tikka|270||Classic / Malai / Jeera Pudina / Achaari / Pudina / Pahadi / Lahori
Jameene Bahare Moti|270
Cheese Chatkar Tikki|270
Bhuni Tarkari|270
Makkai Malai Seek|290
Veg Tilasmi Seek|290
Paneer Hasmukh Tikka|310
Paneer Banjara Tikka|310
Paneer Lahori Tikka|310
Sabz Galouti Kebab|320`],
['Tandoor · Non-veg','तंदूर · मांसाहारी','n',`
Forever New Chicken|0||Achaari / Pudina / Pahadi / Lahori / Banjara / Balustani
Murg Lebanese Tikka|320
Chicken Chap Kebab|320
Mahi Tikka Lasooni|360||Garlic-marinated fish
Fish Harimirch Ka Tikka|360||Green chilli marinade
Murg Seek Bharwan|0||Mint and coriander filling
Gosht Kakori Kebab|0
Mutton Gilafi Kebab|0
Gosht Tundey Kebab|0
Atishi Jhinge Ke Tikke|0||Chargrilled prawns`],
['Sizzling kebabs','सिज़लिंग कबाब','v',`
Atish-E-Aloo|280
Paneer Mumtaz Tikka|310
Kandahari Mushroom|310
Veg Nazuki Seekh Kebab|310
Veg Galouti|320`],
['Indian · Veg','भारतीय · शाकाहारी','v',`
Aloo Hyderabadi|220
Aloo Gobi Adraki|240
Bhindi|240||Kurkuri / Masala / Dopiyaza
Kofta|260||Malai / Punjabi / Gujarati / Marwadi / Makhni / Nargishi
Palak|260||Lahsooni / Paneer / Cheese / Aloo / Mutter
Veg Firngi|260
Sabzi Chilli Mili|260
Forever New Paneer|280||Butter Masala / Masala / Handi / Kadai / Kolhapuri / Lababdar
Paneer Kurchan|290
Corn Capsicum Handi M/S|310
Subzi Seek Masala|310
Paneer Nawabi|360
Paneer Rajwada|360`],
['Egg & chicken','अंडा और चिकन','n',`
Forever New Egg|160||Curry / Masala / Bhurji Curry
Malai Anda|300
Forever New Chicken Curry|340||Curry / Masala / Tikka Masala / Kadai / Kolhapuri / Maratha / Punjabi
Saag Murg Lasuni|360
Tawa Murg Tikka Masala|380
Chicken Chettinad|390
Shajahan Murg Makhani|390`],
['Breads','रोटियाँ','v',`
Tandoori Roti|25
Butter Roti|30
Roti|40||Ajwain / Garlic / Chilli
Laccha Paratha|50
Missi Roti|50
Butter Naan|60
Paratha|70||Mirchi / Ajwain / Pudina
Stuff Kulcha|70
Roomali Roti|70
Naan|80||Garlic / Rogani / Kabuli
Tafton Roti|90
Cheese Garlic Naan|100`],
['Rice & biryani','चावल और बिरयानी','',`
Steam Rice|130|v
Jeera Rice|0|v
Saffron Rice|170|v
Forever New Rice|210||Dal Khichdi / Gravy Rice / Curd Rice / Palak Khichdi
Royale Pulao|0|v
Kurmuri Pulao|0|v
Dum Subzi Sahi Biryani|0|v
Zafrani Biryani · Chicken|360|n
Zafrani Biryani · Mutton|400|n`],
['Soups','सूप','',`
Hot N Sour Soup|150/170
Manchow Soup|150/170
Sweet Corn Soup|150/170
Cream of Tomato / Mushroom|150
Lemon Coriander Soup|150
Dal Shorba|150
Mint Shorba|150
Cheese Corn Tomato Soup|160
Eight Treasure Soup|160
Royale Soup Chef Special|180
Murg Badami Shorba|180|n
Burmese Khow Suey|190`],
['Chinese · Veg','चाइनीज़ · शाकाहारी','v',`
Forever New Veg|270||Crispy / Salt-N-Pepper / Crunchy
Choice of Chilly|270||Paneer / Corn / Babycorn / Mushroom / Chana / Gobhi
Crispy Vegetables in Coriander Pepper Sauce|270
Paneer|290||Schezwan / Majestic / Garlic / Ginger / 65
Choice of Fried|290||Spider Roll / Cheese Delight / Veg Bullet / Cheese Balls
Cheese Onion Pan Cake|290
Corn|290||Salt N Pepper / Lovely / Buttered / Crispy
Jadu Rolls / Spring Roll|290`],
['Chinese · Non-veg','चाइनीज़ · मांसाहारी','n',`
Forever New Chicken|290||Lolly Pop / Manchurian / Pepper / Popcorn / Salt-N-Pepper / Schezwan
Devil Chickens|290
Fish N Chips|290
Satay Chicken with Peanut Sauce|310
Steam Fish Lemon Butter Sauce|310
Fish|320||Pepper / Fry / Finger / Salt-N-Pepper / Schezwan
Choice of Chilly · Chicken|290
Choice of Chilly · Fish|310
Choice of Chilly · Prawns|380
Choice of Chilly · Egg|210
Garlic Tossed Chicken|290
Garlic Tossed Fish|310
Garlic Tossed Prawns|380
Garlic Tossed Egg|210`],
['Indo-Chinese','इंडो-चाइनीज़','',`
Desi Noodles|260/290
Desi Fried Rice|260/290
Paneer 65|270|v
Paneer Tikka Chilly|290|v
Combination Rice & Noodles|290/320
Roasted Chilly Chicken|310|n
Chicken Tikka Chilly|350|n`],
['Rice & noodles','चावल और नूडल्स','',`
Hakka Noodles / Fried Rice|260/290
Thai Noodles|260
Pan Fried Noodles|280/310
Mongolian Rice|280/280
Fusion Fried Rice|280/280
Sizzling Noodles|290
Manchurian Rice / Noodles|290/320`],
['Pizza','पिज़्ज़ा','v',`
Onion Capsicum Pizza|270
Paneer Tikka Pizza|290
Mexican Pizza|290
Margarita Pizza|290
Jain Supreme Pizza|290
Farm House Pizza|320
Shredded Chicken Pizza|350|n
Chicken Tikka Pizza|380|n`],
['Pasta','पास्ता','',`
White Sauce Pasta|280/320
Red Sauce Pasta|280/320
Mix Sauce Pasta|280/320
Pink Sauce Pasta|300/340
Chicken Cheesy Pasta|340|n`],
['Sandwiches','सैंडविच','v',`
Vegetable Cheese Sandwich|150
Veg Club Sandwich|180
Vegetable Cheese Grill|180
Corn Cheese Grill|180
Italian Open Sandwich|180
Paneer Tikka Grill|210
Chicken Tikka Sandwich|240|n
Shredded Chicken Sandwich|240|n
Chicken Cheese Sandwich|280|n
Peri Peri Chicken Sandwich|280|n`],
['Sides','साथ में','v',`
Garlic Cheese Bread|150
French Fries|160
Peri Peri Fries|180
Cheesy Fries with Dips|180`],
['Beverages','पेय','',`
Mineral Water|20
Cold Drink|50
Fresh Lime Soda / Water|30
Fresh Lime Ginger Water|50
Masala Cold Drink|50
Butter Milk|50
Lassi|60`],
['Nature Lovers','नेचर लवर्स','',`
Canned Juice|100
Virgin Mojito|120
Blue Lagoon|160
Pink Lady|160
Fruit Punch|160
Flavour Majito|160
Berry Creek|180
Power of 5|180`],
['Smoothies & shakes','स्मूदी और शेक','',`
Oreo Milk Shake|180
Mango Milk Shake|180
5 Star Milk Shake|180
Strawberry Shake|180
Vanilla Milk Shake|180
Butter Scotch Milkshake|180
Chocolate Milk Shake|180
Mango Mission Smoothies|190
Red Blast Smoothies|190
Pineapple Express Smoothies|190
Black Magic|190
Ferrero Roscher Milkshake|260`],
['Desserts','मिठाइयाँ','',`
Malai Phirnee|80
Hot Gulab Jamun|80
Jalebi with Rabdi|150
Shahi Tukda|150
Sizzling Brownie with Ice Cream|180
Dessert Sandwich|180
Tutty Fruty Icecream|220`]
]
export default pages.flatMap(([en,hi,base,rows])=>rows.trim().split('\n').flatMap(line=>{
 const [dish,cost,flag,details='']=line.split('|')
 const rates=cost.split('/')
 return rates.map((p,i)=>{
 const diet=rates.length>1?(i?'n':'v'):flag||base
 const label=dish+(rates.length>1?(i?' · Non-veg':' · Veg'):'')
 return {id:(en+'-'+label).toLowerCase().replace(/[^a-z0-9]+/g,'-'),name:[label,label],description:[details,details],category:[en,hi],veg:diet==='v',price:Number(p)||null,photo:null}
 })
}))
