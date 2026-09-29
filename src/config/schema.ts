import { z } from 'zod';

/**
 * データ使用の開示カテゴリ。キーはPage Object側でラベル文字列にマッピングする。
 * 9種すべて実機のチェックボックスのラベルを確認済み(2026-09-29)。
 */
export const DataUsageCategory = z.enum([
  'personallyIdentifiableInfo',
  'healthInfo',
  'financialAndPaymentInfo',
  'authenticationInfo',
  'personalCommunications',
  'location',
  'webHistory',
  'userActivity',
  'websiteContent',
]);

const PrivacySchema = z.object({
  singlePurpose: z.string().min(1).max(1000),
  permissionJustifications: z.record(z.string(), z.string().min(1).max(1000)),
  usesRemoteCode: z.boolean().default(false),
  dataUsage: z.object({
    collects: z.array(DataUsageCategory).default([]),
    certifications: z.object({
      noSellingToThirdParties: z.literal(true),
      noUseUnrelatedToSinglePurpose: z.literal(true),
      noUseForCreditworthinessOrLending: z.literal(true),
    }),
  }),
  // データを収集しない場合は不要。収集する場合のみ必須(下のsuperRefine)。
  privacyPolicyUrl: z.string().url().optional(),
}).superRefine((privacy, ctx) => {
  if (privacy.dataUsage.collects.length > 0 && !privacy.privacyPolicyUrl) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['privacyPolicyUrl'],
      message: 'dataUsage.collects が空でない場合は privacyPolicyUrl が必須です',
    });
  }
});

const LocaleListingSchema = z.object({
  description: z.string().min(1),
  screenshots: z.array(z.string()).min(1).max(5),
});

/**
 * カテゴリの日本語UI表記(2026-09-29 実機確認済みの21種)。ダッシュボードのコンボボックスをこの表示テキストで選ぶため、
 * 全角/半角スペースや `＆` と `&` の違いも含めて完全一致させる必要がある。
 */
export const STORE_CATEGORY_VALUES = {
  '仕事効率化': 'CATEGORY_PRODUCTIVITY',
  'コミュニケーション': 'CATEGORY_COMMUNICATION',
  'ツール': 'CATEGORY_TOOLS',
  'デベロッパー ツール': 'CATEGORY_DEVELOPER_TOOLS',
  'ワークフローと計画': 'CATEGORY_WORKFLOW_AND_PLANNING',
  '教育': 'CATEGORY_EDUCATION',
  'ライフスタイル': 'CATEGORY_LIFESTYLE',
  'アート＆デザイン': 'CATEGORY_EXTENSIONS_ART_AND_DESIGN',
  'エンタテイメント': 'CATEGORY_EXTENSIONS_ENTERTAINMENT',
  'ゲーム': 'CATEGORY_GAMES',
  'ショッピング': 'CATEGORY_SHOPPING',
  'ソーシャル ネットワーク': 'CATEGORY_SOCIAL_NETWORKING',
  'ニュース＆天気': 'CATEGORY_NEWS_AND_WEATHER',
  '健康な暮らし': 'CATEGORY_WELL_BEING',
  '家関係': 'CATEGORY_HOUSEHOLD',
  '旅行': 'CATEGORY_TRAVEL',
  '楽しみ': 'CATEGORY_JUST_FOR_FUN',
  'あなただけの CHROME': 'CATEGORY_MAKE_CHROME_YOURS',
  'プライバシー&セキュリティ': 'CATEGORY_PRIVACY_AND_SECURITY',
  'ユーザー補助機能': 'CATEGORY_ACCESSIBILITY',
  '機能と UI': 'CATEGORY_FUNCTIONALITY_AND_UI',
} as const;

export const STORE_CATEGORIES = Object.keys(STORE_CATEGORY_VALUES) as [keyof typeof STORE_CATEGORY_VALUES, ...(keyof typeof STORE_CATEGORY_VALUES)[]];

const StoreListingSchema = z.object({
  category: z.enum(STORE_CATEGORIES, {
    errorMap: () => ({ message: `category は次のいずれかを完全一致で指定してください: ${STORE_CATEGORIES.join(' / ')}` }),
  }),
  // 未指定なら日本語。locales にこのキーが必要(下のsuperRefine)。
  defaultLocale: z.string().min(2).default('ja'),
  icon: z.string().min(1),
  promoTileSmall: z.string().optional(),
  marqueeTile: z.string().optional(),
  promoVideoUrl: z.string().url().optional(),
  // 旧キー。ダッシュボード上は「ホームページ URL」と同じ欄なので homepageUrl の別名として扱う。
  websiteUrl: z.string().url().optional(),
  homepageUrl: z.string().url().optional(),
  supportUrl: z.string().url().optional(),
  adultContent: z.boolean().default(false),
  locales: z.record(z.string(), LocaleListingSchema),
}).superRefine((listing, ctx) => {
  if (listing.websiteUrl && listing.homepageUrl && listing.websiteUrl !== listing.homepageUrl) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['websiteUrl'],
      message: 'websiteUrl と homepageUrl はダッシュボード上で同じ「ホームページ URL」欄です。片方だけ指定してください',
    });
  }
  if (!(listing.defaultLocale in listing.locales)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['locales'],
      message: `defaultLocale (${listing.defaultLocale}) に対応する locales エントリがありません`,
    });
  }
});

const PackageSchema = z.object({
  zip: z.string().min(1),
});

export const ExtensionConfigSchema = z.object({
  extensionId: z.string().length(32).optional(),
  privacy: PrivacySchema,
  storeListing: StoreListingSchema,
  package: PackageSchema,
});

export type ExtensionConfig = z.infer<typeof ExtensionConfigSchema>;
