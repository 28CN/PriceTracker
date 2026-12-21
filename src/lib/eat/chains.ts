/** App-opening metadata for chains whose deals mostly live in their own app. */
export type EatChainApp = {
  android: string;
  iosId: number;
  iosLink?: string;
};

export type EatChainCategory = 'fast-food' | 'cafe-drinks' | 'delivery';

/** Fast-food, cafe/drink & delivery channels on /eat. Keys match crawler/eat.py CHAINS and public/eat/stores-perth.json. */
export type EatChain = {
  key: string;
  name: string;
  /** Two or three letters for the badge. */
  mark: string;
  /** Self-hosted logo under public/eat/logos/. */
  logo?: string;
  /** Official page for its deals, app or rewards. */
  url: string;
  /** Optional direct official offers/vouchers page if different from `url`. */
  vouchersUrl?: string;
  /** Channel group for filtering and badges. */
  category?: EatChainCategory;
  /** Delivery aggregator platform without physical storefronts. */
  isDelivery?: boolean;
  /** Most of its deals only show in its own app (often per account). */
  appDeals?: boolean;
  /** Mobile app package / App Store metadata for opening the installed app. */
  app?: EatChainApp;
};

export const EAT_CHAINS: EatChain[] = [
  {
    key: 'mcdonalds',
    name: "McDonald's",
    mark: 'M',
    logo: '/eat/logos/mcdonalds.webp',
    url: 'https://www.mcdonalds.com/au/en-au/mymaccas-rewards.html',
    vouchersUrl: 'https://www.mcdonalds.com/au/en-au/value.html',
    category: 'fast-food',
    appDeals: true,
    app: { android: 'com.mcdonalds.au.gma', iosId: 1105300599 }
  },
  {
    key: 'kfc',
    name: 'KFC',
    mark: 'KFC',
    logo: '/eat/logos/kfc.webp',
    url: 'https://www.kfc.com.au/promos-rewards',
    vouchersUrl: 'https://www.kfc.com.au/offers',
    category: 'fast-food',
    appDeals: true,
    app: { android: 'com.kfcaus.ordering', iosId: 725748250 }
  },
  {
    key: 'hungryjacks',
    name: "Hungry Jack's",
    mark: 'HJ',
    logo: '/eat/logos/hungryjacks.webp',
    url: 'https://www.hungryjacks.com.au/vouchers',
    vouchersUrl: 'https://www.hungryjacks.com.au/vouchers',
    category: 'fast-food',
    appDeals: true,
    app: { android: 'com.webling.hungryjacks', iosId: 518981155 }
  },
  {
    key: 'subway',
    name: 'Subway',
    mark: 'SW',
    logo: '/eat/logos/subway.webp',
    url: 'https://www.subway.com/en-au/promotions',
    vouchersUrl: 'https://www.subway.com/en-au/promotions',
    category: 'fast-food',
    appDeals: true,
    app: {
      android: 'au.com.subcard.app',
      iosId: 1570190122,
      iosLink: 'https://app.subcard.com.au/ul/page/order'
    }
  },
  {
    key: 'dominos',
    name: "Domino's",
    mark: 'D',
    logo: '/eat/logos/dominos.webp',
    url: 'https://www.dominos.com.au/offers',
    vouchersUrl: 'https://www.dominos.com.au/offers',
    category: 'fast-food'
  },
  {
    key: 'pizzahut',
    name: 'Pizza Hut',
    mark: 'PH',
    logo: '/eat/logos/pizzahut.webp',
    url: 'https://www.pizzahut.com.au/deals',
    vouchersUrl: 'https://www.pizzahut.com.au/deals',
    category: 'fast-food'
  },
  {
    key: 'redrooster',
    name: 'Red Rooster',
    mark: 'RR',
    logo: '/eat/logos/redrooster.webp',
    url: 'https://www.redrooster.com.au/',
    category: 'fast-food'
  },
  {
    key: 'chickentreat',
    name: 'Chicken Treat',
    mark: 'CT',
    logo: '/eat/logos/chickentreat.webp',
    url: 'https://www.chickentreat.com.au/flock-rewards/',
    vouchersUrl: 'https://www.chickentreat.com.au/promotions/',
    category: 'fast-food'
  },
  {
    key: 'gyg',
    name: 'Guzman y Gomez',
    mark: 'GYG',
    logo: '/eat/logos/gyg.webp',
    url: 'https://www.guzmanygomez.com.au/',
    category: 'fast-food'
  },
  {
    key: 'oporto',
    name: 'Oporto',
    mark: 'O',
    logo: '/eat/logos/oporto.webp',
    url: 'https://www.oporto.com.au/',
    category: 'fast-food'
  },
  {
    key: 'nandos',
    name: "Nando's",
    mark: 'N',
    logo: '/eat/logos/nandos.webp',
    url: 'https://www.nandos.com.au/peri-perks',
    category: 'fast-food'
  },
  {
    key: 'grilld',
    name: "Grill'd",
    mark: 'G',
    logo: '/eat/logos/grilld.webp',
    url: 'https://grilld.com.au/relish',
    vouchersUrl: 'https://grilld.com.au/promo/meat-free-monday',
    category: 'fast-food'
  },
  {
    key: 'zambrero',
    name: 'Zambrero',
    mark: 'Z',
    logo: '/eat/logos/zambrero.webp',
    url: 'https://www.zambrero.com.au/zamfam',
    category: 'fast-food'
  },
  {
    key: 'tacobell',
    name: 'Taco Bell',
    mark: 'TB',
    logo: '/eat/logos/tacobell.webp',
    url: 'https://tacobell.com.au/',
    category: 'fast-food'
  },
  {
    key: 'madmex',
    name: 'Mad Mex',
    mark: 'MM',
    logo: '/eat/logos/madmex.webp',
    url: 'https://www.madmex.com.au/',
    category: 'fast-food'
  },
  {
    key: 'nene',
    name: 'NeNe Chicken',
    mark: 'NN',
    logo: '/eat/logos/nene.webp',
    url: 'https://nenechicken.com.au/locations/wa',
    category: 'fast-food'
  },
  {
    key: 'jesters',
    name: 'Jesters',
    mark: 'J',
    logo: '/eat/logos/jesters.webp',
    url: 'https://jesters.au/stores/',
    category: 'fast-food'
  },
  {
    key: 'schnitz',
    name: 'Schnitz',
    mark: 'S',
    logo: '/eat/logos/schnitz.webp',
    url: 'https://schnitz.com.au/',
    category: 'fast-food'
  },
  {
    key: 'rolld',
    name: "Roll'd",
    mark: 'R',
    logo: '/eat/logos/rolld.webp',
    url: 'https://rolld.com.au/',
    category: 'fast-food'
  },
  {
    key: 'sushisushi',
    name: 'Sushi Sushi',
    mark: 'SS',
    logo: '/eat/logos/sushisushi.webp',
    url: 'https://www.sushisushi.com.au/',
    category: 'fast-food'
  },
  {
    key: 'noodlebox',
    name: 'Noodle Box',
    mark: 'NB',
    url: 'https://www.noodlebox.com.au/',
    category: 'fast-food'
  },
  {
    key: 'ikea',
    name: 'IKEA Restaurant',
    mark: 'IK',
    url: 'https://www.ikea.com/au/en/offers/family-offers/',
    vouchersUrl: 'https://www.ikea.com/au/en/offers/family-offers/',
    category: 'fast-food'
  },
  {
    key: 'seveneleven',
    name: '7-Eleven',
    mark: '7E',
    url: 'https://www.7eleven.com.au/my-7-eleven-app',
    vouchersUrl: 'https://www.7eleven.com.au/my-7-eleven-app',
    category: 'cafe-drinks',
    appDeals: true,
    app: { android: 'au.com.seveneleven.my7eleven', iosId: 1091271439 }
  },
  {
    key: 'bakersdelight',
    name: 'Bakers Delight',
    mark: 'BD',
    url: 'https://www.bakersdelight.com.au/dough-getters/',
    category: 'cafe-drinks'
  },
  {
    key: 'muffinbreak',
    name: 'Muffin Break',
    mark: 'MB',
    url: 'https://muffinbreak.com.au/rewards/',
    category: 'cafe-drinks'
  },
  {
    key: 'coffeeclub',
    name: 'The Coffee Club',
    mark: 'CC',
    url: 'https://www.coffeeclub.com.au/vip-club/',
    category: 'cafe-drinks'
  },
  {
    key: 'jamaicablue',
    name: 'Jamaica Blue',
    mark: 'JB',
    url: 'https://jamaicablue.com.au/rewards/',
    category: 'cafe-drinks'
  },
  {
    key: 'soulorigin',
    name: 'Soul Origin',
    mark: 'SO',
    url: 'https://www.soulorigin.com.au/pages/soulmates',
    category: 'cafe-drinks'
  },
  {
    key: 'chatime',
    name: 'Chatime',
    mark: 'CH',
    url: 'https://chatime.com.au/loyal-tea/',
    category: 'cafe-drinks',
    appDeals: true,
    app: { android: 'com.chatime.loyaltea', iosId: 1085517830 }
  },
  {
    key: 'starbucks',
    name: 'Starbucks',
    mark: 'SB',
    url: 'https://www.starbucks.com.au/rewards',
    category: 'cafe-drinks',
    appDeals: true,
    app: { android: 'com.starbucks.au', iosId: 1472924885 }
  },
  {
    key: 'donutking',
    name: 'Donut King',
    mark: 'DK',
    url: 'https://www.donutking.com.au/',
    category: 'cafe-drinks'
  },
  {
    key: 'gongcha',
    name: 'Gong Cha',
    mark: 'GC',
    url: 'https://gongchatea.com.au/',
    category: 'cafe-drinks'
  },
  {
    key: 'gloriajeans',
    name: "Gloria Jean's",
    mark: 'GJ',
    url: 'https://www.gloriajeanscoffees.com.au/',
    category: 'cafe-drinks'
  },
  {
    key: 'ubereats',
    name: 'Uber Eats',
    mark: 'UE',
    url: 'https://www.ubereats.com/au',
    category: 'delivery',
    isDelivery: true,
    appDeals: true,
    app: { android: 'com.ubercab.eats', iosId: 1058959277 }
  },
  {
    key: 'doordash',
    name: 'DoorDash',
    mark: 'DD',
    url: 'https://www.doordash.com/en-AU',
    category: 'delivery',
    isDelivery: true,
    appDeals: true,
    app: { android: 'com.dd.doordash', iosId: 719972451 }
  },
  {
    key: 'menulog',
    name: 'Menulog',
    mark: 'ML',
    url: 'https://www.menulog.com.au/',
    category: 'delivery',
    isDelivery: true,
    appDeals: true,
    app: { android: 'com.menulog.m', iosId: 327982905 }
  }
];

export function eatChain(key: string): EatChain | null {
  return EAT_CHAINS.find((chain) => chain.key === key) ?? null;
}

/** Curated official voucher/offers pages for quick checking across AU chains. */
export const EAT_VOUCHER_HUBS: readonly { key: string; name: string; url: string }[] = EAT_CHAINS.filter(
  (chain) => Boolean(chain.vouchersUrl)
).map((chain) => ({
  key: chain.key,
  name: chain.name,
  url: chain.vouchersUrl!
}));
