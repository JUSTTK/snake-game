import { expect, test } from '@playwright/test';

test.describe('Snake game e2e', () => {
  test('loads the mode selector and navigates to single player', async ({ page }) => {
    await page.goto('/');

    await expect(page.getByRole('heading', { name: 'NEON SNAKE 3D' })).toBeVisible();
    await expect(page.getByText('赛博机甲 · 全息三视角贪吃蛇')).toBeVisible();

    await page.getByRole('button', { name: /单机模式/ }).click();

    await expect(page).toHaveURL(/\/single-player$/);
    await expect(page.getByRole('heading', { name: 'NEON SNAKE 3D' })).toBeVisible();
    await expect(page.locator('canvas').first()).toBeVisible();
  });

  test('starts, pauses, and restarts a single-player game', async ({ page }) => {
    await page.goto('/single-player');

    await expect(page.getByText('待机就绪', { exact: true })).toBeVisible();
    await expect(page.getByText('当前分数', { exact: true })).toBeVisible();

    await page.getByRole('button', { name: '启动引擎 · 开始游戏' }).click();
    await expect(page.getByText('作战中', { exact: true })).toBeVisible();

    await page.keyboard.press('Space');
    await expect(page.getByText('已暂停', { exact: true })).toBeVisible();

    await page.getByRole('button', { name: '恢复作战' }).click();
    await expect(page.getByText('作战中', { exact: true })).toBeVisible();

    await page.getByRole('button', { name: '重新部署' }).click();
    await expect(page.getByText('作战中', { exact: true })).toBeVisible();
  });

  test('opens settings and changes a visible setting', async ({ page }) => {
    await page.goto('/single-player');

    await page.getByRole('button', { name: /设置/ }).click();
    await expect(page.getByRole('heading', { name: '游戏设置' })).toBeVisible();

    await page.getByRole('button', { name: /控制/ }).click();
    await page.getByRole('button', { name: 'WASD' }).click();

    await expect(page.getByRole('button', { name: 'WASD' })).toHaveCSS('color', 'rgb(0, 245, 160)');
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
