import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ExtensionConfigSchema } from '../../src/config/schema.js';

const base = (): any => ({
  privacy: {
    singlePurpose: 'x',
    permissionJustifications: { storage: 'y' },
    dataUsage: {
      collects: [],
      certifications: { noSellingToThirdParties: true, noUseUnrelatedToSinglePurpose: true, noUseForCreditworthinessOrLending: true },
    },
  },
  storeListing: {
    category: 'デベロッパー ツール',
    icon: 'icon.png',
    locales: { ja: { description: 'd.txt', screenshots: ['a.png'] } },
  },
  package: { zip: 'package.zip' },
});

const issues = (input: unknown) => {
  const r = ExtensionConfigSchema.safeParse(input);
  return r.success ? [] : r.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`);
};

test('最小構成は通り、defaultLocale=ja / adultContent=false が補われる', () => {
  const r = ExtensionConfigSchema.parse(base());
  assert.equal(r.storeListing.defaultLocale, 'ja');
  assert.equal(r.storeListing.adultContent, false);
  assert.equal(r.privacy.usesRemoteCode, false);
});

test('カテゴリは日本語UI表記の完全一致のみ', () => {
  const c = base();
  c.storeListing.category = 'Developer Tools';
  assert.ok(issues(c).some((m) => m.startsWith('storeListing.category')));
});

test('defaultLocale に対応する locales が無いとエラー', () => {
  const c = base();
  c.storeListing.defaultLocale = 'en';
  assert.ok(issues(c).some((m) => m.includes('defaultLocale')));
});

test('websiteUrl と homepageUrl が食い違うとエラー、同値なら通る', () => {
  const c = base();
  c.storeListing.websiteUrl = 'https://a.example';
  c.storeListing.homepageUrl = 'https://b.example';
  assert.ok(issues(c).some((m) => m.startsWith('storeListing.websiteUrl')));
  c.storeListing.homepageUrl = 'https://a.example';
  assert.deepEqual(issues(c), []);
});

test('データ収集ありなら privacyPolicyUrl が必須', () => {
  const c = base();
  c.privacy.dataUsage.collects = ['userActivity'];
  assert.ok(issues(c).some((m) => m.startsWith('privacy.privacyPolicyUrl')));
  c.privacy.privacyPolicyUrl = 'https://example.com/p';
  assert.deepEqual(issues(c), []);
});

test('スクリーンショットは1〜5枚', () => {
  const c = base();
  c.storeListing.locales.ja.screenshots = [];
  assert.notDeepEqual(issues(c), []);
  c.storeListing.locales.ja.screenshots = Array(6).fill('a.png');
  assert.notDeepEqual(issues(c), []);
});

test('誓約が false だとエラー', () => {
  const c = base();
  c.privacy.dataUsage.certifications.noSellingToThirdParties = false;
  assert.notDeepEqual(issues(c), []);
});
