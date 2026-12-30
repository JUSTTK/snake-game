import { expect, test } from '@playwright/test';

test.describe('Snake game e2e', () => {
  test('collects a relay ring, pauses the budget and resets on retry', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/single-player');
    const mode = page.getByRole('button', { name: '脉冲接力' });
    const ring = page.locator('[data-layer="pulse-ring"]');
    await mode.click();
    await page.reload();
    await expect(mode).toHaveAttribute('aria-pressed', 'true');
    await expect(ring).toBeVisible();
    await page.clock.install();
    await page.clock.pauseAt(new Date(Date.now() + 1300));
    await page.keyboard.press('Space');
    await page.clock.runFor(520);
    await page.keyboard.press('ArrowUp');
    await page.clock.runFor(170);
    await expect(ring).toHaveCount(0);
    await expect(page.locator('.pickup-notice')).toContainText('穿环 +3 · 1 连击');
    await page.keyboard.press('Space');
    await page.clock.runFor(800);
    await expect(page.locator('.relay-count')).toContainText('剩余 13 步');
    await page.keyboard.press('Space');
    await page.clock.runFor(345);
    await expect(page.locator('.result')).toContainText('撞上障碍');
    await page.keyboard.press('Space');
    await expect(ring).toBeVisible();
    await expect(page.locator('.relay-count')).toContainText('剩余 17 步');
    await expect(page.locator('.scores strong').last()).toHaveText('3');
    expect(errors).toEqual([]);
  });

  test('remembers the layout, marks the obstacle hit and clears it on retry', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error' && /WebGL|shader/i.test(msg.text())) errors.push(msg.text());
    });
    await page.goto('/single-player');
    const walls = page.locator('[data-layer="obstacles"]');
    const alertCell = page.locator('[data-layer="obstacle-alert"]');
    const change = page.getByRole('button', { name: '更换布局' });
    const level = page.getByRole('button', { name: '困难' });
    await expect(walls).toBeAttached();
    await level.click();
    await change.click();
    const preview = await walls.getAttribute('d');
    await page.reload();
    await expect(level).toHaveAttribute('aria-pressed', 'true');
    await expect(walls).toHaveAttribute('d', preview!);
    await change.click();
    await change.click();
    await page.getByRole('button', { name: '标准' }).click();
    // On the first layout the obstacle is three steps north of spawn.
    await page.clock.install();
    await page.clock.pauseAt(new Date(Date.now() + 1500));
    await page.keyboard.press('Space');
    await page.keyboard.press('ArrowUp');
    await page.clock.runFor(310);
    await expect(page.locator('.barrier-alert')).toContainText('1 格');
    await expect(alertCell).toHaveAttribute('x', '100');
    await expect(alertCell).toHaveAttribute('y', '70');
    await page.clock.runFor(150);
    await expect(page.locator('.result')).toContainText('撞上障碍');
    await expect(alertCell).toBeVisible();
    await page.getByRole('button', { name: '碰撞复盘' }).click();
    await page.getByRole('button', { name: '向右' }).click();
    await page.getByRole('button', { name: '返回结算' }).click();
    await page.getByRole('button', { name: '轨迹热力图' }).click();
    await page.getByRole('button', { name: '返回结算' }).click();
    await page.getByRole('button', { name: '再来一局' }).click();
    await expect(page.locator('.result')).toHaveCount(0);
    await expect(page.locator('.barrier-alert')).toHaveCount(0);
    await expect(alertCell).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('persists a livery and changes all camera presets in one canvas', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error' && /WebGL|shader/i.test(msg.text())) errors.push(msg.text());
    });
    await page.goto('/');
    await page.getByRole('button', { name: '下一款涂装' }).click();
    await expect(page.getByText('极光黑')).toBeVisible();
    await page.reload();
    await expect(page.getByText('极光黑')).toBeVisible();
    await page.getByRole('button', { name: /单机模式/ }).click();
    const canvas = page.locator('canvas');
    await expect(canvas).toBeVisible();
    await page.getByRole('button', { name: '游戏视角' }).click();
    for (const name of ['俯视图', '透视跟随', '等轴视角', '紧跟模式', '舒适模式']) {
      const toggle = page.getByRole('button', { name });
      await toggle.click();
      await expect(toggle).toHaveAttribute('aria-pressed', 'true');
      await expect(canvas).toHaveCount(1);
    }
    expect(errors).toEqual([]);
  });

  test('loads the mode selector and navigates to single player', async ({ page }) => {
    await page.goto('/');

    await expect(page.getByRole('heading', { name: 'NEON SNAKE 3D' })).toBeVisible();
    await expect(page.getByText('赛博机甲 · 全息三视角贪吃蛇')).toBeVisible();

    await page.getByRole('button', { name: /单机模式/ }).click();

    await expect(page).toHaveURL(/\/single-player\?mode=classic$/);
    await expect(page.getByRole('heading', { name: 'NEON SNAKE 3D' })).toBeVisible();
    await expect(page.locator('canvas').first()).toBeVisible();
  });

  test('starts, pauses, and restarts a single-player game', async ({ page }) => {
    await page.goto('/single-player');

    await expect(page.getByLabel('作战准备')).toBeVisible();
    await expect(page.getByText('历史最高', { exact: true })).toBeVisible();

    await page.getByRole('button', { name: '启动引擎 · 开始游戏' }).click();
    await expect(page.getByRole('button', { name: '暂停作战' })).toBeVisible();

    await page.keyboard.press('Space');
    await expect(page.getByText('已暂停', { exact: true })).toBeVisible();

    await page.getByRole('button', { name: '恢复作战' }).click();
    await expect(page.getByRole('button', { name: '暂停作战' })).toBeVisible();

    await page.keyboard.press('Space');
    await page.getByRole('button', { name: '重新部署' }).click();
    await expect(page.getByRole('button', { name: '暂停作战' })).toBeVisible();
  });

  test('opens settings and changes a visible setting', async ({ page }) => {
    await page.goto('/single-player');

    await page.getByRole('button', { name: /设置/ }).click();
    await expect(page.getByRole('heading', { name: '游戏设置' })).toBeVisible();

    await page.getByRole('button', { name: /控制/ }).click();
    await page.getByRole('button', { name: 'WASD' }).click();

    await expect(page.getByRole('button', { name: 'WASD' })).toHaveCSS('color', 'rgb(0, 245, 160)');
  });

  test('keeps the guide, collapsible radar and camera shortcuts usable on a compact screen', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto('/single-player?mode=relay');
    await expect(page.getByRole('button', { name: '脉冲接力' })).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('button', { name: '收起雷达' }).click();
    await page.getByRole('button', { name: '展开雷达' }).click();
    await page.getByRole('button', { name: '操作指南' }).click();
    await expect(page.getByRole('heading', { name: '操作指南' })).toBeInViewport();
    await page.keyboard.press('Escape');
    await page.keyboard.press('2');
    await expect(page.locator('.viewport')).toHaveAttribute('data-overview', 'true');
    await page.keyboard.press('1');
    await expect(page.getByRole('button', { name: '收起雷达' })).toBeVisible();
    await expect(page.locator('canvas')).toHaveCount(1);
    await expect(page.getByRole('button', { name: '开始接力' })).toBeInViewport();
  });

  test('validates multiplayer lobby form before connecting', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: /多人模式/ }).click();

    await expect(page).toHaveURL(/\/multiplayer$/);
    await expect(page.getByText('多人联机接入终端')).toBeVisible();

    await page.getByPlaceholder('请输入房间 ID').fill('');
    await page.getByRole('button', { name: '接入全息战场' }).click();

    await expect(page.getByText('请填写完整的房间和玩家信息。')).toBeVisible();
  });
});
