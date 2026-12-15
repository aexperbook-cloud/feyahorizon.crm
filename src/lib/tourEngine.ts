import type { TourPackageOffer, TourQuote, TourSearchParams } from '../types/crm.ts';

export const TOUR_OPERATORS: readonly string[] = [
  'Selfie Travel',
  'Centrum Holidays',
  'Easy Booking',
  'Prestige',
  'Asialuxe Travel',
  'Anex Tour',
  'Coral Travel',
  'Pegas Touristik',
  'Tez Tour',
  'Kompas',
  'Fun&Sun',
  'Kazunion',
  'Biblio-Globus',
  'Join UP!',
  'Intourist',
  'Pac Group',
  'TUI',
  'Space Travel',
  'Silk Road Tour',
  'Dolphin Tour',
  'Roxana Tour',
  'Samarkand Holidays',
  'Turon Travel',
  'FlyOne Holidays',
  'Voyage Line',
  'Turan Holidays',
  'Amirsoy Holidays',
  'Bukhara Star',
  'Mandarin Tour',
  'Oasis Travel',
  'Grand Tour UZ',
  'Milliy Avia Tur',
];

export const UZ_DEPARTURE_CITIES: readonly string[] = [
  'Toshkent (TAS)',
  'Samarqand (SKD)',
  'Buxoro (BHK)',
  'Farg‘ona (FEG)',
  'Namangan (NMA)',
  'Urganch (UGC)',
  'Nukus (NCU)',
  'Qarshi (KSQ)',
  'Termiz (TMJ)',
];

export interface CountryDestinationConfig {
  country: string;
  aliases: string[];
  resorts: string[];
  airportCode: string;
  airline: string;
  ticketAirlines: { airline: string; flightPrefix: string; charterType: 'Charter' | 'Doimiy reys'; baseTicketUsd: number }[];
  flightDuration: string;
  visaSummary: string;
  defaultImageUrl: string;
  hotels: {
    name: string;
    resort: string;
    stars: 3 | 4 | 5;
    baseNetUsd: number;
    board: 'UAI' | 'AI' | 'BB' | 'HB' | 'FB';
    roomType: string;
    highlights: string[];
    imageUrl: string;
    operatorName: string;
  }[];
}

export const TOUR_COUNTRIES: CountryDestinationConfig[] = [
  {
    country: 'Turkiya',
    aliases: ['turkiya', 'turkey', 'турция', 'antalya', 'antaliya', 'kemer', 'belek', 'alanya', 'side', 'istanbul', 'stambul', 'bodrum'],
    resorts: ['Antalya', 'Kemer', 'Belek', 'Alanya', 'Istanbul'],
    airportCode: 'AYT',
    airline: 'Centrum Air / Turkish Airlines',
    ticketAirlines: [
      { airline: 'Centrum Air (Charter)', flightPrefix: 'C6', charterType: 'Charter', baseTicketUsd: 395 },
      { airline: 'Qanot Sharq (Charter)', flightPrefix: 'HH', charterType: 'Charter', baseTicketUsd: 410 },
      { airline: 'Uzbekistan Airways', flightPrefix: 'HY', charterType: 'Doimiy reys', baseTicketUsd: 465 },
      { airline: 'Turkish Airlines', flightPrefix: 'TK', charterType: 'Doimiy reys', baseTicketUsd: 520 },
      { airline: 'Air Samarkand', flightPrefix: '9S', charterType: 'Charter', baseTicketUsd: 385 },
    ],
    flightDuration: '5 soat 10 daq',
    visaSummary: 'O‘zbekiston fuqarolari uchun 30 kungacha vizasiz rejim',
    defaultImageUrl: '/assets/tours/antalya.jpg',
    hotels: [
      {
        name: 'Mirada Del Mar Resort 5★',
        resort: 'Kemer, Antalya',
        stars: 5,
        baseNetUsd: 1208,
        board: 'AI',
        roomType: 'Standard Garden / Sea View',
        highlights: ['1-qator shaxsiy plyaj', 'Ultra All Inclusive menyu', 'SPA va hamam', 'Transfer va sug‘urta kiritilgan'],
        imageUrl: '/assets/tours/antalya.jpg',
        operatorName: 'Selfie Travel',
      },
      {
        name: 'Bellis Deluxe Hotel 5★',
        resort: 'Belek, Antalya',
        stars: 5,
        baseNetUsd: 1490,
        board: 'UAI',
        roomType: 'Deluxe Main Building',
        highlights: ['Akvapark va zoopark', 'Kechki shou dasturlar', 'Isitiladigan hovuz', 'Individual transfer opsiyasi'],
        imageUrl: '/assets/tours/antalya.jpg',
        operatorName: 'Centrum Holidays',
      },
      {
        name: 'Justiniano Club Park Conti 5★',
        resort: 'Alanya, Antalya',
        stars: 5,
        baseNetUsd: 1125,
        board: 'AI',
        roomType: 'Standard Room',
        highlights: ['Oila uchun qulay plyaj', 'Bolalar klubi va animatsiya', '24/7 ichimliklar va taomlar'],
        imageUrl: '/assets/tours/antalya.jpg',
        operatorName: 'Easy Booking',
      },
      {
        name: 'Rixos Premium Belek 5★',
        resort: 'Belek, Antalya',
        stars: 5,
        baseNetUsd: 2450,
        board: 'UAI',
        roomType: 'Deluxe Garden View',
        highlights: ['The Land of Legends ga bepul kirish', 'VIP lounge va shaxsiy plyaj', 'Michelin darajasidagi restoranlar'],
        imageUrl: '/assets/tours/antalya.jpg',
        operatorName: 'Prestige',
      },
      {
        name: 'CVK Park Bosphorus Hotel 5★',
        resort: 'Taksim, Istanbul',
        stars: 5,
        baseNetUsd: 1340,
        board: 'BB',
        roomType: 'Superior City Room',
        highlights: ['Bosfor bo‘g‘oziga panoramik terassa', 'Tarixiy markazga 5 daqiqa', 'Safira SPA markazi'],
        imageUrl: '/assets/tours/istanbul.jpg',
        operatorName: 'Asialuxe Travel',
      },
      {
        name: 'Akka Antedon Hotel 5★',
        resort: 'Beldibi, Kemer',
        stars: 5,
        baseNetUsd: 1385,
        board: 'UAI',
        roomType: 'Standard Land View',
        highlights: ['Tog‘ va dengiz uyg‘unligi', '24 soatlik UAI servis', 'Katamaran va suv sporti'],
        imageUrl: '/assets/tours/antalya.jpg',
        operatorName: 'Anex Tour',
      },
      {
        name: 'Kimeros Park Holiday Village 5★',
        resort: 'Kemer, Antalya',
        stars: 5,
        baseNetUsd: 1295,
        board: 'UAI',
        roomType: 'Comfort Room',
        highlights: ['Qarag‘ayzor ichidagi villalar', 'Toza moviy bayroqli plyaj', 'Fitness va wellness zona'],
        imageUrl: '/assets/tours/antalya.jpg',
        operatorName: 'Coral Travel',
      },
      {
        name: 'Susesi Luxury Resort 5★',
        resort: 'Belek, Antalya',
        stars: 5,
        baseNetUsd: 1790,
        board: 'UAI',
        roomType: 'Deluxe Room',
        highlights: ['La Calisse SPA majmuasi', '7 ta a la carte restoran', 'Golfli yashil hudud'],
        imageUrl: '/assets/tours/antalya.jpg',
        operatorName: 'Fun&Sun',
      },
      {
        name: 'Barcelo Istanbul 5★',
        resort: 'Beyoglu, Istanbul',
        stars: 5,
        baseNetUsd: 1180,
        board: 'BB',
        roomType: 'Superior Room',
        highlights: ['Tom ustidagi panoramik restoran', 'Istiqlol ko‘chasiga piyoda yo‘l', 'Hamam va sauna'],
        imageUrl: '/assets/tours/istanbul.jpg',
        operatorName: 'Pegas Touristik',
      },
    ],
  },
  {
    country: 'BAA (Dubay)',
    aliases: ['baa', 'dubay', 'dubai', 'abu dabi', 'abu-dabi', 'sharjah', 'sharja', 'оаэ', 'дубай'],
    resorts: ['Dubay Marina', 'Palm Jumeirah', 'Deira', 'Abu-Dabi'],
    airportCode: 'DXB',
    airline: 'FlyDubai / Air Arabia',
    ticketAirlines: [
      { airline: 'Centrum Air (Charter)', flightPrefix: 'C6', charterType: 'Charter', baseTicketUsd: 335 },
      { airline: 'FlyDubai', flightPrefix: 'FZ', charterType: 'Doimiy reys', baseTicketUsd: 375 },
      { airline: 'Air Arabia', flightPrefix: 'G9', charterType: 'Doimiy reys', baseTicketUsd: 345 },
      { airline: 'Uzbekistan Airways', flightPrefix: 'HY', charterType: 'Doimiy reys', baseTicketUsd: 420 },
      { airline: 'Qanot Sharq', flightPrefix: 'HH', charterType: 'Charter', baseTicketUsd: 360 },
    ],
    flightDuration: '3 soat 45 daq',
    visaSummary: 'O‘zbekiston fuqarolari uchun BAA vizasiz / elektron kirish',
    defaultImageUrl: '/assets/tours/dubai.jpg',
    hotels: [
      {
        name: 'Stella Di Mare Dubai Marina 5★',
        resort: 'Dubai Marina',
        stars: 5,
        baseNetUsd: 1390,
        board: 'BB',
        roomType: 'Deluxe City / Marina',
        highlights: ['JBR plyajiga 5 daqiqalik shattl', 'Metro stansiyasiga yaqin', 'Uyingizdagidek qulay xonalar'],
        imageUrl: '/assets/tours/dubai.jpg',
        operatorName: 'Easy Booking',
      },
      {
        name: 'Atlantis The Palm 5★',
        resort: 'Palm Jumeirah, Dubay',
        stars: 5,
        baseNetUsd: 2980,
        board: 'HB',
        roomType: 'Ocean King Room',
        highlights: ['Aquaventure akvaparkiga cheksiz kirish', 'Lost Chambers akvariumi', 'Shaxsiy plyaj'],
        imageUrl: '/assets/tours/dubai.jpg',
        operatorName: 'Prestige',
      },
      {
        name: 'Rove La Mer Beach 4★',
        resort: 'Jumeirah, Dubay',
        stars: 4,
        baseNetUsd: 1090,
        board: 'BB',
        roomType: 'Rover Beach Room',
        highlights: ['To‘g‘ridan-to‘g‘ri plyaj chizig‘i', 'Burj Khalifaga 15 daqiqa', 'Zamonaviy yoshlar uslubi'],
        imageUrl: '/assets/tours/dubai.jpg',
        operatorName: 'Centrum Holidays',
      },
      {
        name: 'JA Ocean View Hotel 5★',
        resort: 'JBR The Walk, Dubay',
        stars: 5,
        baseNetUsd: 1520,
        board: 'HB',
        roomType: 'Sea View Balcony',
        highlights: ['Har bir xonadan Fors ko‘rfaziga manzara', 'Plyaj anjomlari bepul', 'Restoranlar sayilgohi'],
        imageUrl: '/assets/tours/dubai.jpg',
        operatorName: 'Selfie Travel',
      },
      {
        name: 'Aloft Abu Dhabi 4★',
        resort: 'Abu-Dabi',
        stars: 4,
        baseNetUsd: 980,
        board: 'BB',
        roomType: 'Aloft Urban Room',
        highlights: ['Yas oroli bog‘lariga qulay transfer', 'Tom usti basseyn', 'Oilaviy qulay narx'],
        imageUrl: '/assets/tours/dubai.jpg',
        operatorName: 'Kazunion',
      },
    ],
  },
  {
    country: 'Misr',
    aliases: ['misr', 'egypt', 'египет', 'sharm', 'sharm el-sheikh', 'hurgada', 'hurghada'],
    resorts: ['Sharm El-Sheikh', 'Hurgada'],
    airportCode: 'SSH',
    airline: 'Air Cairo / Centrum Air',
    ticketAirlines: [
      { airline: 'Centrum Air (Charter)', flightPrefix: 'C6', charterType: 'Charter', baseTicketUsd: 420 },
      { airline: 'Air Cairo (Charter)', flightPrefix: 'SM', charterType: 'Charter', baseTicketUsd: 405 },
      { airline: 'Qanot Sharq', flightPrefix: 'HH', charterType: 'Charter', baseTicketUsd: 430 },
      { airline: 'Uzbekistan Airways', flightPrefix: 'HY', charterType: 'Doimiy reys', baseTicketUsd: 495 },
    ],
    flightDuration: '5 soat 20 daq',
    visaSummary: 'Sinay shtampi aeroportda bepul (Sharm El-Sheikh)',
    defaultImageUrl: '/assets/tours/egypt.jpg',
    hotels: [
      {
        name: 'Rixos Sharm El Sheikh 5★',
        resort: 'Nabq Bay, Sharm El-Sheikh',
        stars: 5,
        baseNetUsd: 1460,
        board: 'UAI',
        roomType: 'Superior Garden View',
        highlights: ['Qizil dengiz marjon rifi', '7 ta basseyn va akvapark', '16+ VIP hududlar'],
        imageUrl: '/assets/tours/egypt.jpg',
        operatorName: 'Anex Tour',
      },
      {
        name: 'Pickalbatros Aqua Blu Resort 4★',
        resort: 'Hadaba, Sharm El-Sheikh',
        stars: 4,
        baseNetUsd: 960,
        board: 'AI',
        roomType: 'Standard Pool View',
        highlights: ['64 ta suv tepaliklari', 'Naama Bay markaziga yaqin', 'Oilaviy dam olish uchun ideal'],
        imageUrl: '/assets/tours/egypt.jpg',
        operatorName: 'Selfie Travel',
      },
      {
        name: 'Savoy Sharm El Sheikh 5★',
        resort: 'SOHO Square, Sharm El-Sheikh',
        stars: 5,
        baseNetUsd: 1280,
        board: 'AI',
        roomType: 'Garden View Room',
        highlights: ['SOHO Square markazida', 'Dayving va snorkling markazi', 'Oq qumli plyaj'],
        imageUrl: '/assets/tours/egypt.jpg',
        operatorName: 'Tez Tour',
      },
      {
        name: 'Steigenberger Alcazar 5★',
        resort: 'Nabq Bay, Sharm El-Sheikh',
        stars: 5,
        baseNetUsd: 1610,
        board: 'UAI',
        roomType: 'Superior Room',
        highlights: ['Keng hudud va shaxsiy lagunalar', 'Yevropa darajasidagi oshxona', 'Mijozlar reytingi 9.4'],
        imageUrl: '/assets/tours/egypt.jpg',
        operatorName: 'Join UP!',
      },
    ],
  },
  {
    country: 'Maldiv orollari',
    aliases: ['maldiv', 'maldives', 'мальдивы', 'male'],
    resorts: ['Male Atoll', 'Ari Atoll', 'Baa Atoll'],
    airportCode: 'MLE',
    airline: 'Uzbekistan Airways / FlyDubai',
    ticketAirlines: [
      { airline: 'Centrum Air (Charter)', flightPrefix: 'C6', charterType: 'Charter', baseTicketUsd: 690 },
      { airline: 'Uzbekistan Airways', flightPrefix: 'HY', charterType: 'Doimiy reys', baseTicketUsd: 780 },
      { airline: 'FlyDubai (DXB orqali)', flightPrefix: 'FZ', charterType: 'Doimiy reys', baseTicketUsd: 710 },
    ],
    flightDuration: '6 soat 45 daq',
    visaSummary: 'Kelishda 30 kunlik bepul turistik viza',
    defaultImageUrl: '/assets/tours/maldives.jpg',
    hotels: [
      {
        name: 'Sun Siyam Olhuveli 5★',
        resort: 'South Male Atoll',
        stars: 5,
        baseNetUsd: 2290,
        board: 'FB',
        roomType: 'Beach / Overwater Villa',
        highlights: ['Suv ustidagi villalar', 'Tezkor kater transferi kiritilgan', 'Manta va dengiz toshbaqalari riflari'],
        imageUrl: '/assets/tours/maldives.jpg',
        operatorName: 'Prestige',
      },
      {
        name: 'Kurumba Maldives 5★',
        resort: 'North Male Atoll',
        stars: 5,
        baseNetUsd: 2640,
        board: 'HB',
        roomType: 'Deluxe Bungalow',
        highlights: ['Aeroportdan 10 daqiqa katerda', '8 ta restoran va SPA', 'Asal oyi uchun maxsus bezak'],
        imageUrl: '/assets/tours/maldives.jpg',
        operatorName: 'Pac Group',
      },
      {
        name: 'Villa Nautica Paradise Island 5★',
        resort: 'North Male Atoll',
        stars: 5,
        baseNetUsd: 1990,
        board: 'FB',
        roomType: 'Beach Villa',
        highlights: ['Oq marjon qumli plyaj', 'Suv sportlari va dayving', 'O‘zbekistonlik oilalar orasida top tanlov'],
        imageUrl: '/assets/tours/maldives.jpg',
        operatorName: 'Kompas',
      },
    ],
  },
  {
    country: 'Gruziya',
    aliases: ['gruziya', 'georgia', 'грузия', 'batumi', 'tbilisi', 'borjomi'],
    resorts: ['Batumi', 'Tbilisi', 'Borjomi'],
    airportCode: 'BUS',
    airline: 'Centrum Air / Uzbekistan Airways',
    ticketAirlines: [
      { airline: 'Centrum Air', flightPrefix: 'C6', charterType: 'Charter', baseTicketUsd: 270 },
      { airline: 'Uzbekistan Airways', flightPrefix: 'HY', charterType: 'Doimiy reys', baseTicketUsd: 315 },
      { airline: 'Fly Khiva', flightPrefix: 'FK', charterType: 'Charter', baseTicketUsd: 260 },
    ],
    flightDuration: '3 soat 20 daq',
    visaSummary: 'O‘zbekiston fuqarolari uchun 1 yilgacha vizasiz',
    defaultImageUrl: '/assets/tours/georgia.jpg',
    hotels: [
      {
        name: 'Hilton Batumi 5★',
        resort: 'Batumi Bulvari',
        stars: 5,
        baseNetUsd: 840,
        board: 'BB',
        roomType: 'King Guest Room Sea View',
        highlights: ['Qora dengiz va Delfinariy ro‘parasida', 'Panoramik Sky Bar', 'Ichki issiq basseyn'],
        imageUrl: '/assets/tours/georgia.jpg',
        operatorName: 'Centrum Holidays',
      },
      {
        name: 'Le Meridien Batumi 5★',
        resort: 'Batumi Markazi',
        stars: 5,
        baseNetUsd: 920,
        board: 'BB',
        roomType: 'Deluxe Sea View',
        highlights: ['Alfabet minorasi yonida', 'Gurman nonushta va SPA', 'Toshkentdan to‘g‘ridan-to‘g‘ri reys'],
        imageUrl: '/assets/tours/georgia.jpg',
        operatorName: 'Silk Road Tour',
      },
      {
        name: 'Paragraph Resort Shekvetili 5★',
        resort: 'Shekvetili, Batumi yaqinida',
        stars: 5,
        baseNetUsd: 1120,
        board: 'HB',
        roomType: 'Superior Sea View',
        highlights: ['Dengiz ustidagi magnitli basseyn', 'Qarag‘ay o‘rmoni havosi', 'Akvariumli restoran'],
        imageUrl: '/assets/tours/georgia.jpg',
        operatorName: 'Easy Booking',
      },
    ],
  },
  {
    country: 'Tailand',
    aliases: ['tailand', 'thailand', 'таиланд', 'phuket', 'puket', 'pattaya', 'bangkok'],
    resorts: ['Phuket', 'Pattaya', 'Bangkok'],
    airportCode: 'HKT',
    airline: 'Uzbekistan Airways / Centrum Air',
    ticketAirlines: [
      { airline: 'Centrum Air (Charter)', flightPrefix: 'C6', charterType: 'Charter', baseTicketUsd: 595 },
      { airline: 'Uzbekistan Airways', flightPrefix: 'HY', charterType: 'Doimiy reys', baseTicketUsd: 650 },
      { airline: 'Qanot Sharq (Charter)', flightPrefix: 'HH', charterType: 'Charter', baseTicketUsd: 615 },
    ],
    flightDuration: '6 soat 30 daq',
    visaSummary: '60 kungacha vizasiz rejim',
    defaultImageUrl: '/assets/tours/maldives.jpg',
    hotels: [
      {
        name: 'Katathani Phuket Beach Resort 5★',
        resort: 'Kata Noi, Phuket',
        stars: 5,
        baseNetUsd: 1580,
        board: 'BB',
        roomType: 'Deluxe Ocean Front',
        highlights: ['Kata Noi toza plyaji', '6 ta basseyn', 'Ekzotik tropik bog‘lar'],
        imageUrl: '/assets/tours/maldives.jpg',
        operatorName: 'Biblio-Globus',
      },
      {
        name: 'Amari Pattaya 5★',
        resort: 'Shimoliy Pattaya',
        stars: 5,
        baseNetUsd: 1210,
        board: 'BB',
        roomType: 'Deluxe Pool View',
        highlights: ['Terminal 21 savdo markaziga yaqin', 'Breeze SPA', 'Suv parki hududi'],
        imageUrl: '/assets/tours/maldives.jpg',
        operatorName: 'Intourist',
      },
    ],
  },
  {
    country: 'Saudiya Arabistoni (Umra)',
    aliases: ['saudiya', 'umra', 'makka', 'madina', 'jidda', 'umrah', 'саудовская', 'умра'],
    resorts: ['Makka va Madina', 'Jidda'],
    airportCode: 'JED',
    airline: 'Centrum Air / Flynas',
    ticketAirlines: [
      { airline: 'Centrum Air (Umra Charter)', flightPrefix: 'C6', charterType: 'Charter', baseTicketUsd: 520 },
      { airline: 'Uzbekistan Airways', flightPrefix: 'HY', charterType: 'Doimiy reys', baseTicketUsd: 560 },
      { airline: 'Flynas', flightPrefix: 'XY', charterType: 'Doimiy reys', baseTicketUsd: 495 },
      { airline: 'Jazeera Airways', flightPrefix: 'J9', charterType: 'Doimiy reys', baseTicketUsd: 470 },
    ],
    flightDuration: '4 soat 50 daq',
    visaSummary: 'Umra elektron vizasi agentlik tomonidan rasmiylashtiriladi',
    defaultImageUrl: '/assets/tours/dubai.jpg',
    hotels: [
      {
        name: 'Swissotel Al Maqam Makkah 5★',
        resort: 'Masjid al-Haram ro‘parasida',
        stars: 5,
        baseNetUsd: 1450,
        board: 'HB',
        roomType: 'Classic Haram / City View',
        highlights: ['Haram maydoniga to‘g‘ridan-to‘g‘ri chiqish', 'Tajribali ellikboshi hamrohligi', 'Madinada 4★/5★ mehmonxona kiritilgan'],
        imageUrl: '/assets/tours/dubai.jpg',
        operatorName: 'Turon Travel',
      },
      {
        name: 'Pullman Zamzam Madina 5★',
        resort: 'Masjid an-Nabaviy yonida',
        stars: 5,
        baseNetUsd: 1320,
        board: 'HB',
        roomType: 'Superior Quad / Double',
        highlights: ['Payg‘ambar masjidiga 150 metr', 'Halol oshxona va Zamzam suvi', 'Qulay avtobus transferi'],
        imageUrl: '/assets/tours/dubai.jpg',
        operatorName: 'Samarkand Holidays',
      },
    ],
  },
  {
    country: 'Ozarbayjon (Baku)',
    aliases: ['ozarbayjon', 'baku', 'boku', 'azerbaijan', 'азербайджан', 'баку'],
    resorts: ['Baku', 'Shahdag', 'Gabala'],
    airportCode: 'GYD',
    airline: 'AZAL / Uzbekistan Airways',
    ticketAirlines: [
      { airline: 'Azerbaijan Airlines (AZAL)', flightPrefix: 'J2', charterType: 'Doimiy reys', baseTicketUsd: 245 },
      { airline: 'Uzbekistan Airways', flightPrefix: 'HY', charterType: 'Doimiy reys', baseTicketUsd: 265 },
      { airline: 'Centrum Air', flightPrefix: 'C6', charterType: 'Charter', baseTicketUsd: 230 },
    ],
    flightDuration: '2 soat 45 daq',
    visaSummary: 'O‘zbekiston fuqarolari uchun 90 kungacha vizasiz',
    defaultImageUrl: '/assets/tours/istanbul.jpg',
    hotels: [
      {
        name: 'Fairmont Baku Flame Towers 5★',
        resort: 'Baku Markazi',
        stars: 5,
        baseNetUsd: 780,
        board: 'BB',
        roomType: 'Fairmont King View',
        highlights: ['Kaspiy dengiziga manzara', 'Eski shahar (Icheri Sheher) 10 daqiqa', 'ESPA wellness markazi'],
        imageUrl: '/assets/tours/istanbul.jpg',
        operatorName: 'Amirsoy Holidays',
      },
      {
        name: 'Pik Palace Shahdag 5★',
        resort: 'Shahdag tog‘ kurorti',
        stars: 5,
        baseNetUsd: 890,
        board: 'HB',
        roomType: 'Deluxe Mountain View',
        highlights: ['Kanat yo‘llari va tog‘ chang‘isi', 'Ochiq issiq basseyn', 'Oilaviy tog‘ dam olishi'],
        imageUrl: '/assets/tours/georgia.jpg',
        operatorName: 'Bukhara Star',
      },
    ],
  },
  {
    country: 'Vyetnam (Nha Trang / Phu Quoc)',
    aliases: ['vyetnam', 'vietnam', 'вьетнам', 'nha trang', 'phu quoc', 'fukuok'],
    resorts: ['Phu Quoc oroli', 'Nha Trang'],
    airportCode: 'PQC',
    airline: 'Qanot Sharq / Centrum Air',
    ticketAirlines: [
      { airline: 'Qanot Sharq (Charter)', flightPrefix: 'HH', charterType: 'Charter', baseTicketUsd: 680 },
      { airline: 'Centrum Air (Charter)', flightPrefix: 'C6', charterType: 'Charter', baseTicketUsd: 645 },
      { airline: 'Uzbekistan Airways', flightPrefix: 'HY', charterType: 'Doimiy reys', baseTicketUsd: 720 },
    ],
    flightDuration: '7 soat 10 daq',
    visaSummary: 'Phu Quoc oroliga 30 kungacha vizasiz, e-viza 3 ish kuni',
    defaultImageUrl: '/assets/tours/maldives.jpg',
    hotels: [
      {
        name: 'Vinpearl Resort & Spa Phu Quoc 5★',
        resort: 'Phu Quoc oroli',
        stars: 5,
        baseNetUsd: 1690,
        board: 'FB',
        roomType: 'Deluxe Garden / Ocean',
        highlights: ['VinWonders va Safari bog‘iga kirish', '1-qator tropik plyaj', 'Toshkentdan to‘g‘ridan-to‘g‘ri charter reys'],
        imageUrl: '/assets/tours/maldives.jpg',
        operatorName: 'Asialuxe Travel',
      },
      {
        name: 'Cam Ranh Riviera Beach Resort 5★',
        resort: 'Nha Trang, Cam Ranh',
        stars: 5,
        baseNetUsd: 1520,
        board: 'AI',
        roomType: 'Deluxe Ocean View',
        highlights: ['All Inclusive ovqatlanish', 'Akvapark va oq qum', 'Oilaviy villalar'],
        imageUrl: '/assets/tours/maldives.jpg',
        operatorName: 'Mandarin Tour',
      },
    ],
  },
  {
    country: 'Malayziya va Bali',
    aliases: ['malayziya', 'malaysia', 'bali', 'indoneziya', 'kuala lumpur', 'langkawi', 'бали', 'малайзия'],
    resorts: ['Kuala-Lumpur', 'Langkawi', 'Bali (Nusa Dua)'],
    airportCode: 'KUL',
    airline: 'Uzbekistan Airways / Batik Air',
    ticketAirlines: [
      { airline: 'Uzbekistan Airways', flightPrefix: 'HY', charterType: 'Doimiy reys', baseTicketUsd: 640 },
      { airline: 'Batik Air Malaysia', flightPrefix: 'OD', charterType: 'Doimiy reys', baseTicketUsd: 590 },
    ],
    flightDuration: '7 soat 30 daq',
    visaSummary: 'Malayziya 30 kun vizasiz · Bali kelishda viza',
    defaultImageUrl: '/assets/tours/maldives.jpg',
    hotels: [
      {
        name: 'Grand Hyatt Kuala Lumpur 5★',
        resort: 'Kuala-Lumpur (Petronas yonida)',
        stars: 5,
        baseNetUsd: 1490,
        board: 'BB',
        roomType: 'Grand King Towers View',
        highlights: ['Petronas minoralariga ko‘rinish', 'Halol sertifikatlangan nonushta', 'KLCC parkiga kirish'],
        imageUrl: '/assets/tours/dubai.jpg',
        operatorName: 'Oasis Travel',
      },
      {
        name: 'Mulia Resort Nusa Dua 5★',
        resort: 'Nusa Dua, Bali',
        stars: 5,
        baseNetUsd: 2150,
        board: 'BB',
        roomType: 'Mulia Grandeur Room',
        highlights: ['Hind okeani sohilidagi hashamatli kurort', '4 ta cheksizlik basseyni', 'Tropik SPA'],
        imageUrl: '/assets/tours/maldives.jpg',
        operatorName: 'Grand Tour UZ',
      },
    ],
  },
];

function buildDynamicDestinationConfig(customName: string): CountryDestinationConfig {
  const cleanName = customName.trim();
  const code = cleanName.replace(/[^A-Za-z]/g, '').slice(0, 3).toUpperCase() || 'INT';
  return {
    country: cleanName,
    aliases: [cleanName.toLowerCase()],
    resorts: [`${cleanName} Markazi`, `${cleanName} Kurort zonasi`],
    airportCode: code,
    airline: 'Uzbekistan Airways / Centrum Air',
    ticketAirlines: [
      { airline: 'Uzbekistan Airways', flightPrefix: 'HY', charterType: 'Doimiy reys', baseTicketUsd: 490 },
      { airline: 'Centrum Air (Charter)', flightPrefix: 'C6', charterType: 'Charter', baseTicketUsd: 445 },
      { airline: 'Qanot Sharq', flightPrefix: 'HH', charterType: 'Charter', baseTicketUsd: 465 },
      { airline: 'Turkish Airlines (IST orqali)', flightPrefix: 'TK', charterType: 'Doimiy reys', baseTicketUsd: 540 },
    ],
    flightDuration: '5 soat 45 daq',
    visaSummary: 'Viza va kirish talablari turoperator tomonidan tekshirib beriladi',
    defaultImageUrl: '/assets/tours/istanbul.jpg',
    hotels: [
      {
        name: `${cleanName} Grand Palace 5★`,
        resort: `${cleanName} Markazi`,
        stars: 5,
        baseNetUsd: 1350,
        board: 'BB',
        roomType: 'Deluxe Room',
        highlights: ['Aeroport ↔ Mehmonxona transferi', 'Borish-qaytish aviachipta kiritilgan', '24/7 rus/o‘zbek tilida gid'],
        imageUrl: '/assets/tours/istanbul.jpg',
        operatorName: 'Selfie Travel',
      },
      {
        name: `${cleanName} Comfort Resort 4★`,
        resort: `${cleanName} Dam olish zonasi`,
        stars: 4,
        baseNetUsd: 1020,
        board: 'HB',
        roomType: 'Standard Room',
        highlights: ['Nonushta va kechki ovqat', 'Tibbiy sug‘urta kiritilgan', 'Qulay joylashuv'],
        imageUrl: '/assets/tours/antalya.jpg',
        operatorName: 'Centrum Holidays',
      },
    ],
  };
}

export function searchMultiOperatorTours(params: TourSearchParams): TourPackageOffer[] {
  const departureCity = (params.departureCity || 'Toshkent (TAS)').trim();
  const departureDate = (
    params.departureDate || new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10)
  ).slice(0, 10);
  const nights = Math.max(2, Math.min(21, Math.round(Number(params.nights) || 7)));
  const adults = Math.max(1, Math.min(8, Math.round(Number(params.adults) || 2)));
  const children = Math.max(0, Math.min(6, Math.round(Number(params.children) || 0)));
  const minStars = Number(params.minStars) || 0;
  const mealPlan = (params.mealPlan || 'ALL').toUpperCase();
  const operatorFilter = (params.operatorFilter || 'ALL').trim();
  const maxBudgetUsd = Number(params.maxBudgetUsd) || 0;
  const query = (params.query || '').trim().toLowerCase();
  const targetCountry = (params.country || '').trim();
  const searchMode = params.searchMode || 'all';

  let matchingConfigs: CountryDestinationConfig[] = TOUR_COUNTRIES;
  if (targetCountry && targetCountry.toLowerCase() !== 'barchasi') {
    const needle = targetCountry.toLowerCase();
    const matched = TOUR_COUNTRIES.filter(
      (c) =>
        c.country.toLowerCase().includes(needle) ||
        c.aliases.some((a) => a.includes(needle) || needle.includes(a)) ||
        c.resorts.some((r) => r.toLowerCase().includes(needle)),
    );
    matchingConfigs = matched.length > 0 ? matched : [buildDynamicDestinationConfig(targetCountry)];
  }

  const baseScale = (adults + children * 0.6) / 2;
  const nightsFactor = nights === 7 ? 1 : 0.45 + (nights / 7) * 0.55;
  const ticketScale = adults + children * 0.75;
  const returnDate = new Date(new Date(`${departureDate}T00:00:00Z`).getTime() + nights * 86400000)
    .toISOString()
    .slice(0, 10);

  const opNeedle = operatorFilter.toLowerCase();
  const matchingOperators =
    operatorFilter && opNeedle !== 'all' && opNeedle !== 'barchasi'
      ? TOUR_OPERATORS.filter((o) => o.toLowerCase().includes(opNeedle))
      : TOUR_OPERATORS;
  const effectiveOperators = matchingOperators.length > 0 ? matchingOperators : [operatorFilter];

  const results: TourPackageOffer[] = [];
  let seq = 0;

  for (const cfg of matchingConfigs) {
    // A. Full tour packages across Uzbekistan tour operators
    if (searchMode !== 'ticket_only') {
      cfg.hotels.forEach((hotel, hotelIdx) => {
        // Assign all matching Uzbekistan tour operators cleanly across the hotel catalog
        const partnerOps =
          operatorFilter && opNeedle !== 'all' && opNeedle !== 'barchasi'
            ? effectiveOperators
            : hotelIdx === 0
              ? [hotel.operatorName, ...TOUR_OPERATORS.filter((op) => op !== hotel.operatorName)]
              : [
                  hotel.operatorName,
                  ...TOUR_OPERATORS.filter((op) => op !== hotel.operatorName).slice(
                    (hotelIdx * 5) % 20,
                    ((hotelIdx * 5) % 20) + 6,
                  ),
                ];

        partnerOps.forEach((opName, opIdx) => {
          seq += 1;
          const isDefaultScale = adults === 2 && children === 0 && nights === 7;
          const opDelta = opIdx === 0 ? 0 : ((opIdx * 19 + hotelIdx * 11) % 95) - 22;
          const rawNet = isDefaultScale
            ? hotel.baseNetUsd + opDelta
            : Math.round((hotel.baseNetUsd + opDelta) * baseScale * nightsFactor);
          const netPriceUsd = Math.max(380, rawNet);

          const airlineInfo = cfg.ticketAirlines[(hotelIdx + opIdx) % cfg.ticketAirlines.length];
          const flightNum = `${airlineInfo.flightPrefix}-${210 + ((hotelIdx * 37 + opIdx * 13) % 750)}`;
          const seatsLeft = 2 + ((hotelIdx + opIdx * 3) % 7);

          if (minStars > 0 && hotel.stars < minStars) return;
          if (mealPlan !== 'ALL' && hotel.board !== mealPlan) return;
          if (maxBudgetUsd > 0 && netPriceUsd > maxBudgetUsd) return;
          if (query) {
            const hay = `${hotel.name} ${hotel.resort} ${cfg.country} ${opName} ${airlineInfo.airline} ${flightNum}`.toLowerCase();
            if (!hay.includes(query)) return;
          }

          const youtubeQuery = `${hotel.name.replace(/★/g, '')} ${hotel.resort} tour review`;
          const googleImagesQuery = `${hotel.name.replace(/★/g, '')} ${hotel.resort}`;

          results.push({
            id: `pkg_${cfg.airportCode.toLowerCase()}_${hotelIdx}_${opIdx}_${seq}`,
            offerKind: 'package',
            operatorName: opName,
            country: cfg.country,
            resort: hotel.resort,
            hotelName: hotel.name,
            stars: hotel.stars,
            board: hotel.board,
            roomType: hotel.roomType,
            departureCity,
            departureDate,
            returnDate,
            nights,
            adults,
            children,
            airline: airlineInfo.airline,
            flightNumber: flightNum,
            flightSummary: `${departureCity} → ${cfg.airportCode} · ${flightNum} (${cfg.flightDuration}) · Borish-qaytish aviachipta`,
            baggage: '23 kg bagaj + 8 kg qo‘l yuki',
            seatsLeft,
            charterType: airlineInfo.charterType,
            transferIncluded: true,
            insuranceIncluded: true,
            visaSummary: cfg.visaSummary,
            netPriceUsd,
            imageUrl: hotel.imageUrl,
            highlights: hotel.highlights,
            youtubeUrl: `https://www.youtube.com/results?search_query=${encodeURIComponent(youtubeQuery)}`,
            googleImagesUrl: `https://www.google.com/search?tbm=isch&q=${encodeURIComponent(googleImagesQuery)}`,
          });
        });
      });
    }

    // B. Air-ticket / Charter seat offers across Uzbekistan tour companies & airlines
    if (searchMode !== 'package' && minStars === 0 && (mealPlan === 'ALL' || mealPlan === 'RO')) {
      effectiveOperators.forEach((opName, opIdx) => {
        // Show ticket blocks across every Uzbekistan operator on the route
        const airlineInfo = cfg.ticketAirlines[opIdx % cfg.ticketAirlines.length];
        seq += 1;
        const flightNum = `${airlineInfo.flightPrefix}-${305 + ((opIdx * 29) % 640)}`;
        const perSeatDelta = ((opIdx * 17) % 65) - 18;
        const perSeatUsd = Math.max(160, airlineInfo.baseTicketUsd + perSeatDelta);
        const netPriceUsd = Math.round(perSeatUsd * ticketScale);
        const seatsLeft = 2 + (opIdx % 6);

        if (maxBudgetUsd > 0 && netPriceUsd > maxBudgetUsd) return;
        if (query) {
          const hay = `bilet aviachipta charter ${cfg.country} ${cfg.resorts.join(' ')} ${opName} ${airlineInfo.airline} ${flightNum}`.toLowerCase();
          if (!hay.includes(query)) return;
        }

        const ticketTitle = `${departureCity} ↔ ${cfg.resorts[0]} (${cfg.airportCode}) · Aviachipta`;
        results.push({
          id: `tkt_${cfg.airportCode.toLowerCase()}_${opIdx}_${seq}`,
          offerKind: 'ticket',
          operatorName: opName,
          country: cfg.country,
          resort: `${cfg.resorts[0]} (${cfg.airportCode})`,
          hotelName: ticketTitle,
          stars: 5,
          board: 'RO',
          roomType: `${airlineInfo.charterType} · Ekonom klass (${adults} katta${children > 0 ? ` + ${children} bola` : ''})`,
          departureCity,
          departureDate,
          returnDate,
          nights,
          adults,
          children,
          airline: airlineInfo.airline,
          flightNumber: flightNum,
          flightSummary: `${departureCity} ↔ ${cfg.airportCode} · Reys ${flightNum} (${cfg.flightDuration})`,
          baggage: '23 kg bagaj + 8 kg qo‘l yuki',
          seatsLeft,
          charterType: airlineInfo.charterType,
          transferIncluded: false,
          insuranceIncluded: false,
          visaSummary: cfg.visaSummary,
          netPriceUsd,
          imageUrl: cfg.defaultImageUrl,
          highlights: [
            `${airlineInfo.airline} (${flightNum}) to‘g‘ridan-to‘g‘ri reys`,
            '23 kg bagaj + 8 kg qo‘l yuki kiritilgan',
            `${opName} charter bloki kafolatlangan joylar`,
          ],
          youtubeUrl: `https://www.youtube.com/results?search_query=${encodeURIComponent(`${airlineInfo.airline} ${cfg.country} flight review`)}`,
          googleImagesUrl: `https://www.google.com/search?tbm=isch&q=${encodeURIComponent(`${cfg.country} ${cfg.resorts[0]}`)}`,
        });
      });
    }
  }

  return results.sort((a, b) => a.netPriceUsd - b.netPriceUsd);
}

export function buildTourQuotePricing(
  netPriceUsd: number,
  markupUsd: number,
  usdToUzsRate = 12850,
): {
  netPriceUsd: number;
  markupUsd: number;
  totalPriceUsd: number;
  totalPriceUzs: number;
  markupUzs: number;
} {
  const safeNet = Math.max(0, Math.round(Number(netPriceUsd) || 0));
  const safeMarkup = Math.max(0, Math.round(Number(markupUsd) || 0));
  const totalPriceUsd = safeNet + safeMarkup;
  return {
    netPriceUsd: safeNet,
    markupUsd: safeMarkup,
    totalPriceUsd,
    totalPriceUzs: Math.round(totalPriceUsd * usdToUzsRate),
    markupUzs: Math.round(safeMarkup * usdToUzsRate),
  };
}

export function buildTourAutoDetails(offer: TourPackageOffer, markupUsd: number): {
  descriptionUz: string;
  includedList: string[];
  youtubeUrl: string;
  googleImagesUrl: string;
  totalPriceUsd: number;
} {
  const pricing = buildTourQuotePricing(offer.netPriceUsd, markupUsd);
  const isTicket = offer.offerKind === 'ticket';
  const includedList = isTicket
    ? [
        `Borish va qaytish aviachiptalari (${offer.airline}${offer.flightNumber ? ` · ${offer.flightNumber}` : ''})`,
        offer.baggage || '23 kg bagaj + 8 kg qo‘l yuki',
        `${offer.charterType || 'Charter'} reys — ${offer.operatorName} bloki`,
        offer.visaSummary,
      ]
    : [
        `Borish va qaytish aviachiptalari (${offer.airline}${offer.flightNumber ? ` · ${offer.flightNumber}` : ''}, ${offer.baggage || '23 kg bagaj'})`,
        `${offer.nights} kecha — ${offer.hotelName} (${offer.roomType}, ${offer.board})`,
        'Aeroport ↔ Mehmonxona guruhli transfer xizmati',
        'Xalqaro tibbiy sug‘urta polisi',
        offer.visaSummary,
      ];
  const descriptionUz = isTicket
    ? [
        `${offer.country} (${offer.resort}) yo‘nalishi bo‘yicha "${offer.airline}" (${offer.flightNumber || 'Charter'}) borish-qaytish aviachiptasi.`,
        `Uchish: ${offer.departureCity} → ${offer.departureDate}, qaytish: ${offer.returnDate} (${offer.adults} katta${offer.children > 0 ? ` + ${offer.children} bola` : ''}).`,
        `Chipta ta’minotchisi: ${offer.operatorName}. ${offer.baggage || '23 kg bagaj'} kiritilgan.`,
      ].join(' ')
    : [
        `${offer.country} (${offer.resort}) yo‘nalishi bo‘yicha "${offer.hotelName}" mehmonxonasida ${offer.nights} kechalik tayyor tur-paket.`,
        `Uchish: ${offer.departureCity} → ${offer.departureDate}, qaytish: ${offer.returnDate} (${offer.adults} katta${offer.children > 0 ? ` + ${offer.children} bola` : ''}).`,
        `Ovqatlanish turi: ${offer.board}. Turoperator hamkori: ${offer.operatorName}. Reys: ${offer.airline} ${offer.flightNumber || ''}.`,
        `Paketga kiritilgan afzalliklar: ${offer.highlights.join(', ')}.`,
      ].join(' ');

  return {
    descriptionUz,
    includedList,
    youtubeUrl: offer.youtubeUrl,
    googleImagesUrl: offer.googleImagesUrl,
    totalPriceUsd: pricing.totalPriceUsd,
  };
}

export function formatTourTelegramMessage(quote: TourQuote, publicDetailUrl: string): string {
  const isTicket = quote.offerKind === 'ticket';
  return [
    `🌴 Assalomu alaykum, ${quote.customerName}! Siz uchun maxsus ${isTicket ? 'aviachipta taklifi' : 'tur-paket'} tayyorlandi:`,
    ``,
    `${isTicket ? '✈️ Yo‘nalish va reys' : '🏨 Mehmonxona'}: ${quote.hotelName}${isTicket ? '' : ` (${quote.stars}★)`}`,
    `📍 Manzil: ${quote.country} — ${quote.resort}`,
    `🏢 Turoperator: ${quote.operatorName}`,
    `🛫 Uchish: ${quote.departureCity} · ${quote.departureDate} → ${quote.returnDate} (${quote.nights} kecha)`,
    `🧳 Parvoz va xizmat: ${quote.airline}${quote.flightNumber ? ` (${quote.flightNumber})` : ''} · ${quote.baggage || '23 kg bagaj'}${isTicket ? '' : ` · ${quote.board}`}`,
    `💵 Umumiy narx: $${quote.totalPriceUsd.toLocaleString('en-US')} (${quote.totalPriceUzs.toLocaleString('ru-RU')} so‘m)`,
    ``,
    `✅ ${isTicket ? 'Kiritilgan: Borish-qaytish aviachipta va bagaj.' : 'Kiritilgan: Aviachipta, mehmonxona, transfer va tibbiy sug‘urta.'}`,
    `🔗 Batafsil ma’lumot, foto va YouTube videolar: ${publicDetailUrl}`,
  ].join('\n');
}

export function formatMultiOfferComparisonTelegram(
  customerName: string,
  offers: TourPackageOffer[],
  markupUsd = 90,
): string {
  const top = offers.slice(0, 3);
  const lines = [
    `✨ Assalomu alaykum${customerName ? `, ${customerName}` : ''}! O‘zbekiston turoperatorlari bo‘yicha eng yaxshi ${top.length} ta variant:`,
    ``,
  ];
  top.forEach((o, i) => {
    const finalUsd = o.netPriceUsd + Math.max(0, markupUsd);
    lines.push(
      `${i + 1}) ${o.hotelName} (${o.offerKind === 'ticket' ? 'Aviachipta' : `${o.stars}★ ${o.board}`})`,
      `   🏢 ${o.operatorName} · ✈️ ${o.airline} ${o.flightNumber || ''}`,
      `   📅 ${o.departureDate} → ${o.returnDate} · 💰 $${finalUsd.toLocaleString('en-US')}`,
      ``,
    );
  });
  lines.push('Qaysi variantni bron qilib beraylik?');
  return lines.join('\n');
}
