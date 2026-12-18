import { expect, test, type Page } from '@playwright/test';

async function registerUser(page: Page, prefix: string) {
  await page.goto('/');
  await page.getByRole('button', { name: '还没有账号？去注册' }).click();
  await page.getByLabel('邮箱', { exact: true }).fill(`${prefix}-${Date.now()}@example.com`);
  await page.getByLabel('密码', { exact: true }).fill('example-password-123');
  await page.getByRole('button', { name: '注册并进入' }).click();
  await expect(page.getByRole('heading', { name: '创建简历', exact: true })).toBeAttached();
}

async function openDetailDrawer(page: Page) {
  await page.getByRole('button', { name: '编辑简历明细' }).click();
  await expect(page.getByLabel('姓名', { exact: true })).toBeVisible();
}

async function ensureSectionOpen(page: Page, title: string) {
  const header = page.locator('.ant-collapse-header', { hasText: title });
  if ((await header.getAttribute('aria-expanded')) !== 'true') {
    await header.click();
  }
}

test('review source structure before tailoring and retain the uploaded text', async ({ page, request }) => {
  await registerUser(page, 'source');
  const fixture = await request.get('http://127.0.0.1:18080/fixture.docx');
  await page.getByRole('tab', { name: '上传解析' }).click();
  await page.getByRole('checkbox', { name: /^同意上传后自动/ }).check();
  await page.locator('input[type=file]').setInputFiles({
    name: '原始.docx',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    buffer: await fixture.body(),
  });
  // Upload auto-extracts and opens the 680px detail drawer
  await expect(page.getByLabel('工作经历1公司', { exact: true })).toHaveValue('示例公司');
  await expect(page.getByLabel('工作经历1主要业绩', { exact: true })).toHaveValue('');
  await page.getByLabel('工作经历1公司', { exact: true }).fill('本人核对后的公司');
  await expect.poll(async () => (await (await page.request.get('/api/resume-drafts')).json())[0]?.source_document?.experience[0]?.organization).toBe('本人核对后的公司');
  expect(await (await page.request.get('/api/resumes?confirmed_only=true')).json()).toHaveLength(0);

  await page.reload();
  await openDetailDrawer(page);
  await expect(page.getByLabel('工作经历1公司', { exact: true })).toHaveValue('本人核对后的公司');
  await page.getByText('查看上传原文 / 粘贴原文', { exact: true }).click();
  await expect(page.getByLabel('确认简历文本（也可直接粘贴）')).toHaveValue(/2020年加入示例公司/);
  await page.getByRole('dialog').getByRole('button', { name: '保存为正式版本' }).click();
  await expect(page.getByText('正式版本已保存', { exact: true })).toBeAttached();
  expect(await (await page.request.get('/api/resume-drafts')).json()).toHaveLength(0);

  await page.getByLabel('岗位描述 JD').fill('招聘熟悉React和TypeScript的前端开发工程师，负责业务交付。');
  await page.getByRole('checkbox', { name: /同意脱敏后发送至/ }).check();
  await page.getByRole('button', { name: '生成定制简历' }).click();
  await expect(page).toHaveURL(/\/results\//);
  await expect(page.getByText(/草稿已生成 · 版本 1/)).toBeVisible();
  await page.getByText('对比原文', { exact: true }).click();
  await page.getByRole('button', { name: '查看原始全文' }).click();
  await expect(page.locator('.source-text')).toContainText('本人核对后的公司');
});

test('register, upload, generate, edit, export, history and logout', async ({ page, request }) => {
  test.setTimeout(90000);
  await page.goto('/');
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(11, 13, 18)');
  await expect(page.getByRole('heading', { name: '登录 Job Resume AI' })).toBeVisible();
  await page.screenshot({ path: 'test-results/login-dark.png' });
  await page.getByRole('button', { name: '还没有账号？去注册' }).click();
  await page.getByLabel('邮箱', { exact: true }).fill(`e2e-${Date.now()}@example.com`);
  await page.getByLabel('密码', { exact: true }).fill('example-password-123');
  await page.getByRole('button', { name: '注册并进入' }).click();
  await expect(page.getByRole('heading', { name: '创建简历', exact: true })).toBeAttached();

  const fixture = await request.get('http://127.0.0.1:18080/fixture.docx');
  await page.getByRole('tab', { name: '上传解析' }).click();
  await page.getByRole('checkbox', { name: /^同意上传后自动/ }).check();
  await page.locator('input[type=file]').setInputFiles({
    name: '测试简历.docx',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    buffer: await fixture.body(),
  });
  await expect(page.getByLabel('工作经历1公司', { exact: true })).toHaveValue('示例公司');
  await page.getByRole('dialog').getByRole('button', { name: '保存为正式版本' }).click();
  await expect(page.getByText('正式版本已保存', { exact: true })).toBeAttached();

  await page.getByLabel('岗位描述 JD').fill('招聘前端工程师：熟悉React和TypeScript，可以独立交付产品、编写自动化测试。');
  await page.getByRole('checkbox', { name: /同意脱敏后发送至/ }).check();
  await page.getByRole('button', { name: '生成定制简历' }).click();
  await expect(page).toHaveURL(/\/results\//);
  await expect(page.getByText(/草稿已生成 · 版本 1/)).toBeVisible();

  // Edit Basic Info, Career Expectations, Experience, and Certificates in compact accordion
  await ensureSectionOpen(page, '基本信息');
  await page.getByLabel('姓名', { exact: true }).fill('示例求职者');
  await page.getByLabel('工作年限', { exact: true }).fill('10年');
  await page.getByLabel('最高学历', { exact: true }).fill('硕士');

  await ensureSectionOpen(page, '求职期望');
  await page.getByLabel('求职意向', { exact: true }).fill('高级前端工程师');

  await ensureSectionOpen(page, '工作经历');
  await page.getByLabel('工作经历1公司', { exact: true }).fill('示例公司');
  await page.getByLabel('工作经历1职位', { exact: true }).fill('前端工程师');
  await page.getByLabel('工作经历1年限', { exact: true }).fill('2020—2023');
  const description = page.getByLabel('工作经历1工作内容', { exact: true });
  await description.fill((await description.inputValue()) + '\n本人确认的新增内容');
  await page.getByLabel('工作经历1主要业绩', { exact: true }).fill('经本人确认的业绩说明。');

  await page.getByRole('button', { name: '添加工作经历', exact: true }).click();
  await page.getByLabel('工作经历2公司', { exact: true }).fill('临时演示公司');
  await page.getByRole('button', { name: '工作经历2上移', exact: true }).click();
  await expect(page.getByLabel('工作经历1公司', { exact: true })).toHaveValue('临时演示公司');
  await page.getByRole('button', { name: '工作经历1下移', exact: true }).click();
  await page.getByRole('button', { name: '工作经历2删除', exact: true }).click();
  await expect(page.getByLabel('工作经历2公司', { exact: true })).toHaveCount(0);

  await page.getByRole('button', { name: '添加工作经历', exact: true }).click();
  await page.getByLabel('工作经历2公司', { exact: true }).fill('另一示例公司');
  await page.getByLabel('工作经历2职位', { exact: true }).fill('工程师');
  await page.getByLabel('工作经历2年限', { exact: true }).fill('2023—至今');
  await page.getByLabel('工作经历2工作内容', { exact: true }).fill('另一段独立的工作说明。');

  await ensureSectionOpen(page, '资格证书');
  await page.getByRole('button', { name: '添加资格证书条目', exact: true }).click();
  await page.getByLabel('资格证书条目1', { exact: true }).fill('示例资格证书A');
  await page.getByRole('button', { name: '添加资格证书条目', exact: true }).click();
  await page.getByLabel('资格证书条目2', { exact: true }).fill('示例资格证书B');

  const scrollRegion = page.getByRole('region', { name: '简历编辑区域' });
  expect(await scrollRegion.evaluate((node) => node.scrollHeight > node.clientHeight)).toBe(true);
  await scrollRegion.evaluate((node) => { node.scrollTop = node.scrollHeight; });
  expect(await scrollRegion.evaluate((node) => node.scrollTop)).toBeGreaterThan(0);

  await page.getByRole('button', { name: '保存版本' }).click();
  await expect(page.getByText('编辑已保存')).toBeVisible();
  await page.reload();

  await ensureSectionOpen(page, '基本信息');
  await expect(page.getByLabel('姓名', { exact: true })).toHaveValue('示例求职者');
  await ensureSectionOpen(page, '工作经历');
  await expect(page.getByLabel('工作经历1公司', { exact: true })).toHaveValue('示例公司');
  await expect(page.getByLabel('工作经历1工作内容', { exact: true })).toHaveValue(/本人确认的新增内容/);
  await expect(page.getByLabel('工作经历1主要业绩', { exact: true })).toHaveValue('经本人确认的业绩说明。');
  await ensureSectionOpen(page, '资格证书');
  await expect(page.getByLabel('资格证书条目2', { exact: true })).toHaveValue('示例资格证书B');

  // Switch across all 5 executive templates via Select dropdown & verify pure-white A4 sheet
  const templates = [
    ['简洁专业', 'professional'],
    ['技术工程师', 'engineer'],
    ['经典商务', 'business'],
    ['现代简约', 'modern'],
    ['紧凑高效', 'compact'],
  ];
  for (const [name, id] of templates) {
    await page.locator('.preview-template-select').click();
    await page.locator('.ant-select-item-option', { hasText: name }).click();
    const preview = page.getByLabel(`${name}样式示意`);
    await expect(preview).toBeVisible();
    await expect(preview).toContainText('本人确认的新增内容');
    await expect(preview).toHaveClass(/resume-a4-paper/);
    await expect(preview).toHaveCSS('background-color', 'rgb(255, 255, 255)');
    await expect(preview).toHaveCSS('color', 'rgb(17, 24, 39)');
    await expect(page.getByRole('link', { name: '导出 Word' })).toHaveAttribute('href', new RegExp(`template=${id}$`));
  }

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByLabel('紧凑高效样式示意')).toBeVisible();
  await page.screenshot({ path: 'test-results/resume-templates-mobile.png' });

  await page.setViewportSize({ width: 1280, height: 900 });
  const download = page.waitForEvent('download');
  await page.getByRole('link', { name: '导出 Word' }).click();
  expect((await download).suggestedFilename()).toBe('tailored-resume.docx');

  // Navigate to History via sidebar icon & logout
  await page.getByRole('link', { name: '历史记录' }).click();
  await expect(page.getByText('已生成', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: /^退\s*出$/ }).click();
  await expect(page.getByRole('heading', { name: '登录 Job Resume AI' })).toBeVisible();
});

test('unverified numeric claims use source text and show a visible warning', async ({ page }) => {
  await registerUser(page, 'numeric');
  const headers = { 'X-Requested-With': 'JobResume' };
  const source = '前端工程师，使用React与TypeScript开发业务系统。';
  const resumeResponse = await page.request.post('/api/resumes', { headers, data: { title: '合成数字校验样本', content: source } });
  expect(resumeResponse.status()).toBe(201);
  const resume = await resumeResponse.json();
  const response = await page.request.post('/api/generations', {
    headers,
    data: {
      resume_id: resume.id,
      job_description: 'TEST_NUMERIC_REPAIR 招聘前端工程师，负责React业务开发。',
      consent: true,
    },
  });
  expect(response.status()).toBe(201);
  const record = await response.json();
  expect(record.status).toBe('succeeded');
  await page.goto(`/results/${record.id}`);
  await expect(page.getByText('部分条目已使用原文保留', { exact: true })).toBeVisible();
  await expect(page.getByLabel('工作经历1工作内容', { exact: true })).toHaveValue(source);
  await expect(page.getByRole('link', { name: '导出 Word' })).toBeVisible();
});

test('job link and screenshot extraction fill an editable JD and support appending', async ({ page }) => {
  await page.route('**/api/jobs/from-link', (route) => route.fulfill({ json: { content: '岗位职责：开发React业务产品；任职要求：熟悉TypeScript、SQL和自动化测试。' } }));
  await page.route('**/api/jobs/from-screenshot', (route) => route.fulfill({ json: { content: '截图要求：能独立开发Python API并参与团队协作。' } }));
  await registerUser(page, 'job-input');
  await page.getByRole('tab', { name: '链接提取' }).click();
  await page.getByLabel('岗位链接', { exact: true }).fill('https://example.com/job');
  await page.getByRole('button', { name: '提取链接' }).click();
  const jd = page.getByLabel('岗位描述 JD');
  await expect(jd).toHaveValue(/React/);
  await page.getByRole('checkbox', { name: '提取结果追加到已有岗位要求' }).check();
  await page.getByRole('tab', { name: '截图提取' }).click();
  await page.locator('input[type=file]').last().setInputFiles({ name: 'job.png', mimeType: 'image/png', buffer: Buffer.from('synthetic image payload') });
  await expect(jd).toHaveValue(/React[\s\S]*Python/);
  await jd.fill('本人核对后的岗位要求：使用React和Python开发产品、测试并部署。');
  await page.reload();
  await expect(jd).toHaveValue(/本人核对后的岗位要求/);
});

test('invalid file shows actionable error', async ({ page }) => {
  await registerUser(page, 'bad-file');
  await page.getByRole('tab', { name: '上传解析' }).click();
  await page.getByRole('checkbox', { name: /^同意上传后自动/ }).check();
  await page.locator('input[type=file]').setInputFiles({ name: 'bad.pdf', mimeType: 'application/pdf', buffer: Buffer.from('invalid') });
  await expect(page.getByText('无法解析文件，请检查格式或改为粘贴文本')).toBeVisible();
});

test('manual form autosaves without a model, publishes and keeps formal edits private', async ({ page }) => {
  await page.route('**/api/config', (route) => route.fulfill({
    json: {
      registration_enabled: true,
      invite_required: false,
      model_configured: false,
      provider_notice: '未配置模型',
      daily_limit: 5,
    },
  }));
  await registerUser(page, 'draft');
  await openDetailDrawer(page);
  await page.getByLabel('姓名', { exact: true }).fill('示例求职者');
  await page.getByLabel('求职意向', { exact: true }).fill('高级前端工程师');
  await page.getByLabel('工作年限', { exact: true }).fill('10年');
  await page.getByRole('button', { name: '收起抽屉' }).click();
  await page.getByLabel('岗位描述 JD').fill('目标岗位的JD也应随当前标签页草稿保留。');
  await expect.poll(async () => (await (await page.request.get('/api/resume-drafts')).json())[0]?.source_document?.personal?.name).toBe('示例求职者');

  await page.getByRole('link', { name: '历史记录', exact: true }).click();
  await expect(page.getByRole('link', { name: '继续编辑草稿', exact: true })).toBeVisible();
  await page.reload();
  await page.getByRole('link', { name: '继续编辑草稿', exact: true }).click();
  await expect(page.getByLabel('岗位描述 JD')).toHaveValue('目标岗位的JD也应随当前标签页草稿保留。');
  await openDetailDrawer(page);
  await expect(page.getByLabel('姓名', { exact: true })).toHaveValue('示例求职者');
  await page.getByRole('dialog').getByRole('button', { name: '保存为正式版本' }).click();
  await expect(page.getByText('正式版本已保存', { exact: true })).toBeAttached();
  expect(await (await page.request.get('/api/resume-drafts')).json()).toHaveLength(0);

  await openDetailDrawer(page);
  await page.getByLabel('姓名', { exact: true }).fill('修改中的姓名');
  await expect.poll(async () => (await (await page.request.get('/api/resume-drafts')).json())[0]?.source_document?.personal?.name).toBe('修改中的姓名');
  const formal = await (await page.request.get('/api/resumes?confirmed_only=true')).json();
  expect(formal[0].source_document.personal.name).toBe('示例求职者');

  await page.reload();
  await openDetailDrawer(page);
  await expect(page.getByLabel('姓名', { exact: true })).toHaveValue('修改中的姓名');
  await page.getByRole('dialog').getByRole('button', { name: '保存为正式版本' }).click();
  await expect(page.getByText('正式版本已保存', { exact: true })).toBeAttached();
  expect(await (await page.request.get('/api/resume-drafts')).json()).toHaveLength(0);
  const saved = await (await page.request.get('/api/resumes?confirmed_only=true')).json();
  expect(saved).toHaveLength(1);
  expect(saved[0].source_document.personal.name).toBe('修改中的姓名');

  await page.getByRole('button', { name: /^退\s*出$/ }).click();
  await expect(page.getByRole('heading', { name: '登录 Job Resume AI' })).toBeVisible();
  expect(await page.evaluate(() => Object.keys(sessionStorage).filter((key) => key.startsWith('job-resume:workspace:')))).toHaveLength(0);
});

test('temporary session refresh failure can be retried without losing input', async ({ page }) => {
  await registerUser(page, 'refresh');
  const jd = page.getByLabel('岗位描述 JD');
  const draft = '这是一份尚未保存的合成岗位描述，刷新和接口临时错误不应该导致输入丢失。';
  await jd.fill(draft);
  let fail = true;
  await page.route('**/api/auth/me', (route) => {
    if (fail) {
      fail = false;
      return route.fulfill({ status: 503, json: { detail: '测试：服务暂时不可用' } });
    }
    return route.continue();
  });
  await page.reload();
  await expect(page.getByText('测试：服务暂时不可用')).toBeVisible();
  await page.getByRole('button', { name: '重新连接' }).click();
  await expect(jd).toHaveValue(draft);
});

test('responsive sidebar supports route selection, drawer navigation and resizing', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await registerUser(page, 'sidebar');
  const sidebar = page.getByRole('complementary', { name: '工作区侧边栏' });
  const toggle = page.getByRole('button', { name: '打开导航菜单' });
  await expect(sidebar).toBeVisible();
  await expect(toggle).not.toBeVisible();
  await expect(sidebar.getByRole('link', { name: '创建简历' })).toHaveAttribute('aria-current', 'page');

  const jd = page.getByLabel('岗位描述 JD');
  const draft = '这是用于侧边栏测试的合成岗位要求，切换导航不应清空当前草稿。';
  await jd.fill(draft);
  await sidebar.getByRole('link', { name: '历史记录' }).click();
  await expect(sidebar.getByRole('link', { name: '历史记录' })).toHaveAttribute('aria-current', 'page');
  await page.screenshot({ path: 'test-results/sidebar-desktop.png', fullPage: true, animations: 'disabled' });

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(sidebar).not.toBeVisible();
  await expect(toggle).toBeVisible();
  await toggle.click();
  const drawer = page.getByRole('dialog');
  await expect(drawer).toBeVisible();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect.poll(async () => (await drawer.boundingBox())?.x).toBe(0);
  await page.screenshot({ path: 'test-results/sidebar-mobile.png', fullPage: true, animations: 'disabled' });
  await drawer.getByRole('link', { name: '创建简历' }).click();
  await expect(drawer).not.toBeVisible();
  await expect(jd).toHaveValue(draft);
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  await toggle.click();
  await expect(drawer).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(drawer).not.toBeVisible();
  await toggle.click();
  await expect(drawer).toBeVisible();
  await page.setViewportSize({ width: 1440, height: 1000 });
  await expect(drawer).not.toBeVisible();
  await expect(sidebar).toBeVisible();
  await expect(jd).toHaveValue(draft);
});

test('fixed 100vh workspace keeps header, panes, and bottom CTA visible without page scroll', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await registerUser(page, 'layout');
  const head = page.getByRole('banner');
  const foot = page.getByRole('contentinfo');
  await expect(head).toBeVisible();
  await expect(foot).toBeVisible();
  const headBox = await head.boundingBox();
  const footBox = await foot.boundingBox();
  expect(headBox!.height).toBeCloseTo(56, 1);
  expect(footBox!.height).toBeCloseTo(60, 1);
  expect(await page.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight)).toBe(true);
  const generate = page.getByRole('button', { name: '生成定制简历' });
  await expect(generate).toBeVisible();
  const generateBox = await generate.boundingBox();
  expect(generateBox!.y + generateBox!.height).toBeLessThanOrEqual(900);
  await page.screenshot({ path: 'test-results/fixed-layout-desktop.png', animations: 'disabled' });

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(generate).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: 'test-results/fixed-layout-mobile.png', animations: 'disabled' });
});
