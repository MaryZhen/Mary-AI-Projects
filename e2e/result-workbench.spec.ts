import { expect, test } from '@playwright/test';

test('one-screen 100vh workspace and result refinement workbench at 1280x720 and 1440x900', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/');
  await page.getByRole('button', { name: '免注册体验' }).click();

  // Step 1: 100vh Workspace at 1280x720
  await expect(page.getByText('已就绪')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight)).toBe(true);
  await page.getByRole('checkbox', { name: /同意脱敏后发送至/ }).check();
  await page.getByRole('button', { name: '生成定制简历' }).click();

  // Step 2: 100vh ResultPage at 1280x720
  await expect(page).toHaveURL(/\/results\//);
  await expect(page.getByText(/草稿已生成 · 版本 1/)).toBeVisible();
  await expect(page.getByLabel('简洁专业样式示意')).toBeVisible();

  // Zero full-page vertical scroll & no static bottom slogan footer
  expect(await page.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight)).toBe(true);
  await expect(page.locator('.app-footer')).toHaveCount(0);

  // Left sidebar defaults collapsed to 56px
  const sidebarBox = await page.locator('.desktop-sidebar').boundingBox();
  expect(sidebarBox!.width).toBeCloseTo(56, 1);

  // Top bar fixed 56px
  const headerBox = await page.getByRole('banner').boundingBox();
  expect(headerBox!.height).toBeCloseTo(56, 1);

  // Right A4 preview paper is pure white & horizontally centered without clipping
  const paper = page.getByLabel('简洁专业样式示意');
  await expect(paper).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  await expect(paper).toHaveCSS('color', 'rgb(17, 24, 39)');
  const canvasBox = await page.locator('.result-preview-canvas').boundingBox();
  const placeholderBox = await page.locator('.a4-scale-placeholder').boundingBox();
  expect(placeholderBox!.x).toBeGreaterThanOrEqual(canvasBox!.x);
  expect(placeholderBox!.x + placeholderBox!.width).toBeLessThanOrEqual(canvasBox!.x + canvasBox!.width + 1);
  const leftMargin = placeholderBox!.x - canvasBox!.x;
  const rightMargin = (canvasBox!.x + canvasBox!.width) - (placeholderBox!.x + placeholderBox!.width);
  expect(Math.abs(leftMargin - rightMargin)).toBeLessThanOrEqual(16);

  // Left accordion default opens only 1 section; expand 资格证书 & add/reorder inline icons
  await expect(page.locator('.minimal-resume-collapse .ant-collapse-item-active')).toHaveCount(1);
  await page.locator('.ant-collapse-header-text', { hasText: '资格证书' }).click();
  await page.getByRole('button', { name: '添加资格证书条目' }).click();
  await page.getByLabel('资格证书条目1', { exact: true }).fill('软件设计师');
  await page.getByRole('button', { name: '添加资格证书条目' }).click();
  await page.getByLabel('资格证书条目2', { exact: true }).fill('大学英语六级');
  await page.getByRole('button', { name: '资格证书条目2上移', exact: true }).click();
  await expect(page.getByLabel('资格证书条目1', { exact: true })).toHaveValue('大学英语六级');

  await page.screenshot({ path: 'test-results/result-1280x720.png' });

  // Save version via top bar button & verify version increments to 2
  await page.getByRole('button', { name: '保存版本' }).click();
  await expect(page.getByText('编辑已保存')).toBeVisible();
  await expect(page.getByText(/草稿已生成 · 版本 2/)).toBeVisible();

  // Switch left pane to 对比原文 (highlights AI rewrites directly; full raw text opens in Modal)
  await page.getByText('对比原文', { exact: true }).click();
  await expect(page.getByText('AI 优化与原文对照', { exact: true })).toBeVisible();
  await expect(page.getByText('优化后', { exact: true }).first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight)).toBe(true);
  await page.screenshot({ path: 'test-results/result-diff-1280x720.png' });

  await page.getByRole('button', { name: '查看原始全文' }).click();
  await expect(page.getByRole('dialog')).toContainText('原始确认文本');
  await page.getByRole('button', { name: /^关\s*闭$/ }).click();
  await expect(page.getByRole('dialog')).not.toBeVisible();

  await page.getByText('匹配分析', { exact: true }).click();
  await expect(page.getByLabel('岗位差距')).toBeVisible();
  await expect(page.getByLabel('待确认建议')).toBeVisible();
  await expect(page.getByLabel('本次目标岗位 JD')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight)).toBe(true);
  await page.screenshot({ path: 'test-results/result-analysis-1280x720.png' });

  await page.getByText('编辑简历', { exact: true }).click();

  // Verify 1440x900 viewport & rich template switching (技术工程师 / 现代简约 / 经典商务)
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.waitForTimeout(200);
  expect(await page.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight)).toBe(true);
  const canvasBoxLarge = await page.locator('.result-preview-canvas').boundingBox();
  const placeholderBoxLarge = await page.locator('.a4-scale-placeholder').boundingBox();
  expect(placeholderBoxLarge!.width).toBeGreaterThan(placeholderBox!.width);
  expect(placeholderBoxLarge!.x + placeholderBoxLarge!.width).toBeLessThanOrEqual(canvasBoxLarge!.x + canvasBoxLarge!.width + 1);

  // Fill personal info & experience metadata so all 5 template headers render richly
  await page.locator('.ant-collapse-header-text', { hasText: '基本信息' }).click();
  await page.getByLabel('姓名', { exact: true }).fill('林知远');
  await page.getByLabel('工作年限', { exact: true }).fill('5年');
  await page.getByLabel('邮箱', { exact: true }).fill('lin.demo@example.com');
  await page.locator('.ant-collapse-header-text', { hasText: '求职期望' }).click();
  await page.getByLabel('求职意向', { exact: true }).fill('高级前端开发工程师');
  await page.getByLabel('工作经历1公司', { exact: true }).fill('示例星云科技有限公司');
  await page.getByLabel('工作经历1职位', { exact: true }).fill('高级前端工程师');
  await page.getByLabel('工作经历1年限', { exact: true }).fill('2023.03 — 至今');
  await page.getByLabel('工作经历1主要业绩', { exact: true }).fill('首屏渲染耗时从2.3秒降至1.0秒，沉淀16个高复用业务组件。');
  await page.getByRole('button', { name: '保存版本' }).click();
  await expect(page.getByText(/草稿已生成 · 版本 3/)).toBeVisible();

  await page.screenshot({ path: 'test-results/result-1440x900.png' });

  const tplSelect = page.locator('.preview-template-select');
  for (const [label, file] of [
    ['技术工程师', 'tpl-engineer.png'],
    ['现代简约', 'tpl-modern.png'],
    ['经典商务', 'tpl-business.png'],
  ] as const) {
    await tplSelect.click();
    await page.locator('.ant-select-item-option', { hasText: label }).click();
    await expect(page.getByLabel(`${label}样式示意`)).toBeVisible();
    await page.screenshot({ path: `test-results/${file}` });
  }
});
