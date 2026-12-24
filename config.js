// "confirm" = supplied listing, pending owner sign-off. Change to "confirmed" individually.
// Times are minutes from midnight (IST), 1440 is the end of the day.
// For diningHours use a seven-element array, Sunday first, each day [open, close] or null.
const listing = (value) => ({ value, status: 'confirm' })
const pending = () => ({ value: null, status: 'placeholder' })
export const C = {
  name: listing('RESTRO GC04'),
  kind: listing(['Lakeside restaurant', 'झील किनारे रेस्तराँ']),
  since: listing(2016),
  address: listing([
    'Sector 19, Kotara Bhantha, Atal Nagar (Naya Raipur), Chhattisgarh 492101',
    'सेक्टर 19, कोटरा भांठा, अटल नगर (नया रायपुर), छत्तीसगढ़ 492101',
  ]),
  landmark: listing(['Near the Raipur Mantralaya area', 'रायपुर मंत्रालय क्षेत्र के पास']),
  lawn: listing(['Event lawn', 'आयोजन के लिए लॉन']),
  events: listing([
    ['Wedding', 'शादी'],
    ['Reception', 'रिसेप्शन'],
    ['Engagement', 'सगाई'],
    ['Sangeet', 'संगीत'],
    ['Mehndi', 'मेहंदी'],
    ['Birthday', 'जन्मदिन'],
    ['Baby shower', 'गोद भराई'],
  ]),
  capacity: listing(2000),
  veg: listing(550),
  nonVeg: listing(650),
  // Only set optional upper bounds if the venue provides them.
  vegMax: pending(),
  nonVegMax: pending(),
  valet: listing(true),
  allowNonVeg: listing(true),
  havan: listing(true),
  eventHours: listing([660, 1440]),
  lateMusic: listing(false),
  overnight: listing(false),
  diningHours: pending(),
  phone: pending(),
  whatsapp: pending(),
  email: pending(),
  instagram: pending(),
  maps: pending(),
  siteURL: pending(),
  menuPreview: true, // supplied menu photos, private preview only
  menu: listing(true),
  menuPrices: listing(true), // set value:true and status:'confirmed' after approving menu.js
  reviews: [], // {quote:'exact original',author:'credit with permission',approved:true}
  commissioned: false,
}
export const ok = (field) => C[field]?.status === 'confirmed' && C[field].value != null
export const read = (key) => (ok(key) ? C[key].value : null)
