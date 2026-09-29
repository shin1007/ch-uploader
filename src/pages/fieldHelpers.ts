import type { Page, Locator } from 'playwright';

/**
 * ラベルテキストに紐づくtextarea/inputを埋める共通ヘルパー。
 * Angular Materialのmat-form-fieldはaria-labelledbyで関連付けられているため、
 * まず getByLabel を試し、失敗したらラベルテキストの近傍要素にフォールバックする。
 *
 * 注意: 実際のマークアップ構造は playwright codegen で都度検証すること
 * (CLAUDE.md「selector変更時のデバッグ」参照)。
 */
export async function fillByLabel(page: Page, labelText: string | RegExp, value: string): Promise<void> {
  // 「storage」が「unlimitedStorage」に部分一致するような取り違えを避けるため、完全一致を先に試す。
  for (const exact of [true, false]) {
    const byLabel = page.getByLabel(labelText, { exact });
    if (await byLabel.count()) {
      await byLabel.first().fill(value);
      return;
    }
  }

  const container = page
    .locator('div,section')
    .filter({ hasText: labelText })
    .filter({ has: page.locator('textarea, input') })
    .last();
  const field = container.locator('textarea, input').first();
  await field.fill(value);
}

/**
 * optionValue を渡すと、表示テキストではなく option の data-value で選択する。
 * 実機確認: 表示テキスト(内側のspan)をクリックすると親の li[role=option] にクリックを横取りされる。
 */
export async function selectByLabel(page: Page, labelText: string, optionText: string, optionValue?: string): Promise<void> {
  const byLabel = page.getByLabel(labelText, { exact: false });
  const select = (await byLabel.count()) ? byLabel.first() : page
    .locator('div,section')
    .filter({ hasText: labelText })
    .locator('select, [role="combobox"]')
    .first();

  await select.click();
  if (optionValue) {
    await page.locator(`[role="option"][data-value="${optionValue}"]`).click();
    return;
  }
  await page.getByText(optionText, { exact: true }).click();
}

/**
 * 「ここに画像をドロップ」等のドロップゾーン配下に隠れている `<input type="file">` を探して
 * ファイルパスを直接セットする。ドラッグ&ドロップの実イベントを模倣する必要はない。
 */
export function findDropzone(page: Page, labelText: string | RegExp): Locator {
  return page
    .locator('div,section')
    .filter({ hasText: labelText })
    .filter({ has: page.locator('input[type="file"]') })
    .last();
}

export async function setFileByDropzoneLabel(page: Page, labelText: string | RegExp, filePath: string): Promise<void> {
  // 実機確認: 見出しテキストは入力欄の数階層上のdivにあり、見出しだけを含む最内のdivには <input> が無い。
  // 「見出しを含み、かつ file input も含む」div のうち文書順で最後(=最も内側)のものを使う。
  const dropzone = findDropzone(page, labelText);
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
  // 祖先のdivまで hasText にヒットするため、div経由で .first() を取ると
  // 最も外側のコンテナ内の「最初のチェックボックス」を掴んでしまう。
  // アクセシブルネームで直接特定し、無ければ入れ子にならない label 要素に限定する。
  const byRole = page.getByRole('checkbox', { name: labelText, exact: false });
  const checkbox = (await byRole.count())
    ? byRole.first()
    : page
        .locator('label')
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
