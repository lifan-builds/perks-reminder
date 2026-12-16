// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.

import type { CardNetwork, EarnChannelConstraint, SpendCategory } from './earn-rates.js';

export interface ParsedSpendQuery {
  rawQuery: string;
  category: SpendCategory;
  merchant?: string;
  isForeignTransaction: boolean;
  requiredNetwork?: CardNetwork;
  channel?: EarnChannelConstraint;
  isTaxPayment: boolean;
  perkKeywords: string[];
}

export interface ParseSpendQueryOverrides {
  category?: SpendCategory;
  isForeignTransaction?: boolean;
  channel?: EarnChannelConstraint;
}

interface MerchantPattern {
  merchant: string;
  pattern: RegExp;
  category: SpendCategory;
  requiredNetwork?: CardNetwork;
  channel?: EarnChannelConstraint;
  perkKeywords: readonly string[];
}

const FOREIGN_PATTERNS: readonly RegExp[] = [
  /\b(foreign|international|abroad|overseas|fx|non[- ]?us)\b/i,
  /\b(tokyo|japan|osaka|kyoto|london|uk|paris|france|europe|eu|canada|toronto|vancouver|mexico|cancun|korea|seoul|taiwan|taipei|hong kong|singapore|china|beijing|shanghai|shenzhen|sydney|australia|italy|rome|spain|germany|switzerland)\b/i,
  /(境外|海外|国外|出国|外币|日本|东京|大阪|京都|欧洲|英国|伦敦|法国|巴黎|加拿大|韩国|首尔|台湾|台北|香港|新加坡|国内|中国|上海|北京|深圳|澳洲)/,
];

const TAX_PATTERNS: readonly RegExp[] = [
  /\b(tax|taxes|irs|pay1040|aci payments|payusatax|property tax|estimated tax)\b/i,
  /(交税|缴税|税费|房产税|报税)/,
];

const APPLE_PAY_PATTERNS: readonly RegExp[] = [
  /\b(apple\s*pay|mobile\s*wallet|tap\s*to\s*pay|google\s*pay|samsung\s*pay)\b/i,
  /(手机支付|移动支付|闪付)/,
];

const PAYPAL_PATTERNS: readonly RegExp[] = [/\bpaypal\b/i];

const PORTAL_PATTERNS: readonly RegExp[] = [
  /\b(travel\s*portal|chase\s*travel|amex\s*travel|c1\s*travel|capital\s*one\s*travel|citi\s*travel|robinhood\s*travel|fhr|fine\s*hotels|the\s*edit)\b/i,
  /(旅游门户|银行门户|旅行门户)/,
];

const MERCHANT_PATTERNS: readonly MerchantPattern[] = [
  // Costco gas MUST come before general Costco!
  {
    merchant: 'costco',
    pattern: /\b(costco\s*(gas|fuel)|gas\s*at\s*costco)\b|costco\s*加油/i,
    category: 'gas_ev',
    requiredNetwork: 'visa',
    perkKeywords: ['costco', 'gas'],
  },
  {
    merchant: 'costco',
    pattern: /\bcostco\b|好市多/i,
    category: 'wholesale_clubs',
    requiredNetwork: 'visa',
    perkKeywords: ['costco'],
  },
  {
    merchant: 'whole_foods',
    pattern: /\bwhole\s*foods\b/i,
    category: 'groceries',
    perkKeywords: ['whole foods', 'grocer'],
  },
  {
    merchant: 'amazon_fresh',
    pattern: /\bamazon\s*fresh\b/i,
    category: 'groceries',
    perkKeywords: ['amazon', 'grocer'],
  },
  {
    merchant: 'amazon',
    pattern: /\bamazon\b|亚马逊/i,
    category: 'online_retail',
    perkKeywords: ['amazon'],
  },
  {
    merchant: 'walmart',
    pattern: /\bwalmart\b|沃尔玛/i,
    category: 'online_retail',
    perkKeywords: ['walmart'],
  },
  {
    merchant: 'target',
    pattern: /\btarget\b/i,
    category: 'online_retail',
    perkKeywords: ['target'],
  },
  {
    merchant: 'apple',
    pattern: /\bapple\s*(store|com)?\b(?!\s*pay)/i,
    category: 'online_retail',
    perkKeywords: ['apple'],
  },
  {
    merchant: 'resy',
    pattern: /\bresy\b|\btock\b/i,
    category: 'dining',
    perkKeywords: ['resy', 'tock', 'dining'],
  },
  {
    merchant: 'doordash',
    pattern: /\bdoordash\b/i,
    category: 'dining',
    perkKeywords: ['doordash', 'dashpass', 'dining'],
  },
  {
    merchant: 'grubhub',
    pattern: /\bgrubhub\b/i,
    category: 'dining',
    perkKeywords: ['grubhub', 'dining'],
  },
  {
    merchant: 'dunkin',
    pattern: /\bdunkin\b/i,
    category: 'dining',
    perkKeywords: ['dunkin', 'dining'],
  },
  {
    merchant: 'uber_eats',
    pattern: /\buber\s*eats\b/i,
    category: 'dining',
    perkKeywords: ['uber', 'uber cash', 'uber one', 'dining'],
  },
  {
    merchant: 'uber',
    pattern: /\buber\b/i,
    category: 'transit',
    perkKeywords: ['uber', 'uber cash', 'uber one'],
  },
  {
    merchant: 'lyft',
    pattern: /\blyft\b/i,
    category: 'transit',
    perkKeywords: ['lyft'],
  },
  {
    merchant: 'hilton',
    pattern: /\bhilton\b|希尔顿/i,
    category: 'hotels',
    perkKeywords: ['hilton', 'resort', 'hotel'],
  },
  {
    merchant: 'hyatt',
    pattern: /\bhyatt\b|凯悦/i,
    category: 'hotels',
    perkKeywords: ['hyatt', 'hotel'],
  },
  {
    merchant: 'marriott',
    pattern: /\bmarriott\b|\bbonvoy\b|万豪/i,
    category: 'hotels',
    perkKeywords: ['marriott', 'bonvoy', 'hotel'],
  },
  {
    merchant: 'ihg',
    pattern: /\bihg\b|洲际/i,
    category: 'hotels',
    perkKeywords: ['ihg', 'hotel'],
  },
  {
    merchant: 'delta',
    pattern: /\bdelta\b|达美/i,
    category: 'flights',
    perkKeywords: ['delta', 'airline', 'flight'],
  },
  {
    merchant: 'united',
    pattern: /\bunited\b|\bua\b|美联航/i,
    category: 'flights',
    perkKeywords: ['united', 'travelbank', 'airline', 'flight'],
  },
  {
    merchant: 'american_airlines',
    pattern: /\b(american\s*airlines|aa\s*flight)\b|美航/i,
    category: 'flights',
    perkKeywords: ['american airlines', 'airline', 'flight'],
  },
  {
    merchant: 'southwest',
    pattern: /\bsouthwest\b|西南航空/i,
    category: 'flights',
    perkKeywords: ['southwest', 'airline', 'flight'],
  },
  {
    merchant: 'walgreens',
    pattern: /\bwalgreens\b/i,
    category: 'drugstores',
    perkKeywords: ['walgreens'],
  },
  {
    merchant: 'cvs',
    pattern: /\bcvs\b/i,
    category: 'drugstores',
    perkKeywords: ['cvs'],
  },
  {
    merchant: 'lululemon',
    pattern: /\blululemon\b/i,
    category: 'online_retail',
    perkKeywords: ['lululemon'],
  },
  {
    merchant: 'saks',
    pattern: /\bsaks\b/i,
    category: 'online_retail',
    perkKeywords: ['saks'],
  },
  {
    merchant: 'dell',
    pattern: /\bdell\b/i,
    category: 'office_telecom',
    perkKeywords: ['dell'],
  },
  {
    merchant: 'instacart',
    pattern: /\binstacart\b/i,
    category: 'groceries',
    perkKeywords: ['instacart'],
  },
  {
    merchant: 'exxon',
    pattern: /\b(exxon|mobil)\b/i,
    category: 'gas_ev',
    perkKeywords: ['exxon', 'gas'],
  },
  {
    merchant: 'trader_joes',
    pattern: /\b(trader\s*joe'?s|safeway|kroger|publix|wegmans|aldi|h-?e-?b|sprouts|hmart|h\s*mart|99\s*ranch|weee)\b|大华|亚米/i,
    category: 'groceries',
    perkKeywords: ['grocer'],
  },
  {
    merchant: 'staples',
    pattern: /\b(staples|office\s*depot|officemax)\b/i,
    category: 'office_telecom',
    perkKeywords: ['office'],
  },
  {
    merchant: 'sams_club',
    pattern: /\b(sam'?s\s*club|bj'?s)\b/i,
    category: 'wholesale_clubs',
    perkKeywords: ['wholesale'],
  },
  {
    merchant: 'home_improvement',
    pattern: /\b(home\s*depot|lowe'?s|ace\s*hardware|menards|home\s*improvement)\b|家得宝|家居建材|建材店/i,
    category: 'other',
    perkKeywords: ['home improvement'],
  },
  {
    merchant: 'department_store',
    pattern: /\b(macy'?s|nordstrom|bloomingdale'?s|kohl'?s|jcpenney|neiman\s*marcus|dillard'?s|department\s*stores?)\b|百货商店|百货公司/i,
    category: 'other',
    perkKeywords: ['department store'],
  },
];

const CATEGORY_PATTERNS: ReadonlyArray<{
  category: SpendCategory;
  pattern: RegExp;
  perkKeywords: readonly string[];
}> = [
  {
    category: 'travel_portal',
    pattern: /\b(travel\s*portal|chase\s*travel|amex\s*travel|c1\s*travel|capital\s*one\s*travel|citi\s*travel|fhr|the\s*edit)\b|(旅游门户|银行门户)/i,
    perkKeywords: ['hotel', 'travel', 'portal'],
  },
  {
    category: 'dining',
    pattern: /\b(dining|restaurant|restaurants|food|lunch|dinner|breakfast|brunch|cafe|coffee|ramen|sushi|takeout|bar|bakery|pizza|burger|boba|eat)\b|(吃饭|餐饮|餐厅|拉面|日料|火锅|奶茶|咖啡|外卖|堂食|美食|吃顿)/i,
    perkKeywords: ['dining', 'resy', 'dunkin', 'doordash', 'uber', 'grubhub', 'restaurant'],
  },
  {
    category: 'groceries',
    pattern: /\b(grocer|groceries|grocery|supermarket|supermarkets|produce)\b|(买菜|超市|生鲜|菜市场)/i,
    perkKeywords: ['instacart', 'walmart', 'grocer'],
  },
  {
    category: 'wholesale_clubs',
    pattern: /\b(wholesale|warehouse\s*club)\b|(批发|仓储)/i,
    perkKeywords: ['costco', 'wholesale'],
  },
  {
    category: 'gas_ev',
    pattern: /\b(gas|fuel|gasoline|ev\s*charg|supercharger|tesla\s*charg|shell|chevron)\b|(加油|充电|油费)/i,
    perkKeywords: ['gas'],
  },
  {
    category: 'flights',
    pattern: /\b(flight|flights|airline|airlines|airfare|plane\s*ticket|baggage)\b|(机票|航司|航班|飞机|航空)/i,
    perkKeywords: ['airline', 'flight', 'travelbank', 'clear', 'global entry'],
  },
  {
    category: 'hotels',
    pattern: /\b(hotel|hotels|resort|resorts|lodging|stay|motel|airbnb)\b|(酒店|住宿|度假村|民宿)/i,
    perkKeywords: ['hotel', 'resort', 'fhr', 'the edit', 'stays'],
  },
  {
    category: 'transit',
    pattern: /\b(transit|subway|metro|train|bus|rideshare|taxi|parking|toll|tolls|commute)\b|(公交|地铁|打车|停车|过路费|通勤|交通)/i,
    perkKeywords: ['uber', 'lyft', 'transit'],
  },
  {
    category: 'travel_general',
    pattern: /\b(travel|car\s*rental|rental\s*car|cruise|expedia|trip)\b|(旅行|旅游|租车|邮轮)/i,
    perkKeywords: ['travel', 'airline', 'hotel'],
  },
  {
    category: 'streaming',
    pattern: /\b(streaming|netflix|spotify|hulu|disney\+?|youtube|hbo|max|peacock|paramount|apple\s*tv|nyt|new\s*york\s*times)\b|(流媒体|视频会员|音乐会员)/i,
    perkKeywords: ['streaming', 'disney', 'digital entertainment', 'peacock', 'walmart', 'apple'],
  },
  {
    category: 'drugstores',
    pattern: /\b(drugstore|drugstores|pharmacy|pharmacies|medicine)\b|(药店|药房)/i,
    perkKeywords: ['pharmacy', 'drugstore'],
  },
  {
    category: 'office_telecom',
    pattern: /\b(office\s*suppl|internet|cable|phone\s*bill|wireless|telecom|cell\s*phone|verizon|t-?mobile|at&t|comcast|xfinity)\b|(办公用品|宽带|话费|手机账单|网费)/i,
    perkKeywords: ['wireless', 'phone', 'dell', 'office'],
  },
  {
    category: 'utilities',
    pattern: /\b(utilit|electric|water\s*bill|power\s*bill|pg&e|coned)\b|(水电煤|水电|电费|燃气)/i,
    perkKeywords: ['utilities'],
  },
  {
    category: 'rent_mortgage',
    pattern: /\b(rent|mortgage|hoa|lease|apartment)\b|(房租|房贷|物业费)/i,
    perkKeywords: ['rent', 'bilt'],
  },
  {
    category: 'entertainment',
    pattern: /\b(entertainment|movie|movies|cinema|concert|ticketmaster|stubhub|theater|theatre|live\s*event|gym|fitness|equinox)\b|(电影|演唱会|娱乐|门票|演出|健身)/i,
    perkKeywords: ['stubhub', 'entertainment', 'equinox'],
  },
  {
    category: 'online_retail',
    pattern: /\b(online\s*shop|online\s*retail|ecommerce|shopping|retail)\b|(网购|线上购物|购物)/i,
    perkKeywords: ['saks', 'lululemon', 'walmart', 'dell'],
  },
  {
    category: 'other',
    pattern: /\b(other|everything\s*else|non[- ]?category|catch[- ]?all|general|insurance|tuition|daycare|medical|doctor|dentist|hospital|tax|taxes|irs)\b|(无类别|其他|兜底|交税|缴税|保险|学费|医疗)/i,
    perkKeywords: [],
  },
];

export function parseSpendQuery(
  rawQuery: string,
  overrides: ParseSpendQueryOverrides = {},
): ParsedSpendQuery {
  const trimmed = rawQuery.trim();
  const isForeignTransaction =
    overrides.isForeignTransaction ??
    FOREIGN_PATTERNS.some((pattern) => pattern.test(trimmed));

  const isTaxPayment = TAX_PATTERNS.some((pattern) => pattern.test(trimmed));

  let channel: EarnChannelConstraint | undefined = overrides.channel;
  if (!channel) {
    if (APPLE_PAY_PATTERNS.some((p) => p.test(trimmed))) {
      channel = 'apple_pay';
    } else if (PAYPAL_PATTERNS.some((p) => p.test(trimmed))) {
      channel = 'paypal';
    } else if (PORTAL_PATTERNS.some((p) => p.test(trimmed))) {
      channel = 'portal';
    }
  }

  let matchedMerchant: MerchantPattern | undefined;
  for (const mp of MERCHANT_PATTERNS) {
    if (mp.pattern.test(trimmed)) {
      matchedMerchant = mp;
      break;
    }
  }

  let category: SpendCategory | undefined = overrides.category;
  const perkKeywords = new Set<string>();

  if (matchedMerchant) {
    if (!category) {
      category = matchedMerchant.category;
    }
    for (const kw of matchedMerchant.perkKeywords) {
      perkKeywords.add(kw);
    }
  }

  if (!category) {
    if (isTaxPayment) {
      category = 'other';
    } else if (channel === 'apple_pay' && !CATEGORY_PATTERNS.some((c) => c.pattern.test(trimmed))) {
      category = 'apple_pay_mobile';
    } else if (channel === 'paypal' && !CATEGORY_PATTERNS.some((c) => c.pattern.test(trimmed))) {
      category = 'online_retail';
    } else {
      for (const cp of CATEGORY_PATTERNS) {
        if (cp.pattern.test(trimmed)) {
          category = cp.category;
          for (const kw of cp.perkKeywords) {
            perkKeywords.add(kw);
          }
          break;
        }
      }
    }
  } else {
    // Also collect category perk keywords when category was explicitly passed or merchant matched
    const catMatch = CATEGORY_PATTERNS.find((cp) => cp.category === category);
    if (catMatch) {
      for (const kw of catMatch.perkKeywords) {
        perkKeywords.add(kw);
      }
    }
  }

  return {
    rawQuery: trimmed,
    category: category ?? 'other',
    ...(matchedMerchant ? { merchant: matchedMerchant.merchant } : {}),
    isForeignTransaction,
    ...(matchedMerchant?.requiredNetwork ? { requiredNetwork: matchedMerchant.requiredNetwork } : {}),
    ...(channel ? { channel } : {}),
    isTaxPayment,
    perkKeywords: Array.from(perkKeywords),
  };
}
