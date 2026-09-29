import type { Page, Locator } from 'playwright';

/**
 * ラベルテキストに紐づくtextarea/inputを埋める共通ヘルパー。
 * Angular Materialのmat-form-fieldはaria-labelledbyで関連付けられているため、
 * まず getByLabel を試し、失敗したらラベルテキストの近傍要素にフォールバックする。
 *
 * 注意: 実際のマークアップ構造は playwright codegen で都度検証すること
 * (CLAUDE.md「selector変更時のデバッグ」参照)。
 */
export async function fillByLabel(page: Page, labelText: string, value: string): Promise<void> {
  const byLabel = page.getByLabel(labelText, { exact: false });
  if (await byLabel.count()) {
    await byLabel.first().fill(value);
    return;
  }

  const container = page
    .locator('div,section')
    .filter({ hasText: labelText })
    .filter({ has: page.locator('textarea, input') })
    .last();
  const field = container.locator('textarea, input').first();
  await field.fill(value);
}

export async function selectByLabel(page: Page, labelText: string, optionText: string): Promise<void> {
  const byLabel = page.getByLabel(labelText, { exact: false });
  const select = (await byLabel.count()) ? byLabel.first() : page
    .locator('div,section')
    .filter({ hasText: labelText })
    .locator('select, [role="combobox"]')
    .first();

  await select.click();
  await page.getByText(optionText, { exact: true }).click();
}

/**
 * 「ここに画像をドロップ」等のドロップゾーン配下に隠れている `<input type="file">` を探して
 * ファイルパスを直接セットする。ドラッグ&ドロップの実イベントを模倣する必要はない。
 */
export async function setFileByDropzoneLabel(page: Page, labelText: string, filePath: string): Promise<void> {
  const dropzone = page
    .locator('div,section')
    .filter({ hasText: labelText })
    .last();
  const input = dropzone.locator('input[type="file"]').first();
  await input.setInputFiles(filePath);
}

/**
 * 「ファイルを選択」ボタン。実機確認(2026-09-29): ドロップゾーンの案内文にも
 * 同じ文言が部分一致で含まれるため(例:「...ここにドロップするか、ファイルを選択します」)、
 * getByText ではstrict mode違反になる。role=buttonのテキストで一意に特定する。
 */
export async function clickFileSelectButton(page: Page, filePath: string): Promise<void> {
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.getByRole('button', { name: 'ファイルを選択', exact: false }).click(),
  ]);
  await chooser.setFiles(filePath);
}

export async function checkByLabel(page: Page, labelText: string, checked = true): Promise<void> {
  const checkbox = page
    .locator('label,div')
    .filter({ hasText: labelText })
    .locator('input[type="checkbox"], [role="checkbox"]')
    .first();
  const isChecked = await checkbox.isChecked().catch(() => null);
  if (isChecked === checked) return;
  await checkbox.click();
}

export function findTextarea(page: Page, labelText: string): Locator {
  return page
    .locator('div,section')
    .filter({ hasText: labelText })
    .locator('textarea')
    .first();
}
