import { z } from 'zod';

/**
 * データ使用の開示カテゴリ。キーはPage Object側でラベル文字列にマッピングする。
 * 確認済み: authenticationInfo / personalCommunications / location / webHistory / userActivity / websiteContent
 * 未確認(Chrome公式ポリシー上は存在するはずだが実UIでラベル文字列を確認できていない): personallyIdentifiableInfo / healthInfo / financialAndPaymentInfo
 * 未確認カテゴリを使う場合は事前にダッシュボードで実際のラベルを確認すること。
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
  screenshots: z.array(z.string()).min(1),
});

const StoreListingSchema = z.object({
  category: z.string().min(1),
  defaultLocale: z.string().min(2),
  icon: z.string().min(1),
  promoTileSmall: z.string().optional(),
  marqueeTile: z.string().optional(),
  promoVideoUrl: z.string().url().optional(),
  websiteUrl: z.string().url().optional(),
  homepageUrl: z.string().url().optional(),
  supportUrl: z.string().url().optional(),
  adultContent: z.boolean().default(false),
  locales: z.record(z.string(), LocaleListingSchema),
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
