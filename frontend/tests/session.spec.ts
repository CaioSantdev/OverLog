import { test, expect } from '@playwright/test';
import { sessionApi } from './helpers/sessionApi';

test('permite adicionar um exercício enquanto o treino está em andamento', async ({ page }) => {
  const api = await sessionApi(page);
  await page.goto('/');
  await page.getByRole('button', { name: '▶ Iniciar treino', exact: true }).click();
  await page.getByRole('button', { name: '+ Adicionar exercício', exact: true }).click();
  await page.getByLabel('Nome do novo exercício', { exact: true }).fill('Rosca martelo');
  await page.getByRole('button', { name: 'Adicionar', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Rosca martelo', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Rosca martelo', exact: true }).locator('..').locator('..').getByText('0 de 3 séries concluídas')).toBeVisible();
  await expect(page.getByLabel('Carga (kg)', { exact: true }).nth(1)).toHaveValue('0');
  await page.getByLabel('Carga (kg)', { exact: true }).nth(1).click();
  await expect(page.getByLabel('Carga (kg)', { exact: true }).nth(1)).toHaveJSProperty('selectionStart', 0);
  await expect(page.getByLabel('Carga (kg)', { exact: true }).nth(1)).toHaveJSProperty('selectionEnd', 1);
  await page.getByRole('button', { name: 'Salvar andamento', exact: true }).first().click();
  await expect(page.getByText('Tudo salvo no banco', { exact: true })).toBeVisible();
  expect(api.writes.at(-1).exercises.at(-1).name).toBe('Rosca martelo');
  expect(api.writes.at(-1).exercises.at(-1).sets.map((set: any) => [set.set_type, set.weight])).toEqual([
    ['warmup', '0'], ['work', '0'], ['work', '0'],
  ]);
});

test('permite concluir e salvar duas sessões consecutivas de um plano sem carga', async ({ page }) => {
  const api = await sessionApi(page);
  await page.goto('/');
  for (const load of ['20,5', '30.75']) {
    await page.getByRole('button', { name: '▶ Iniciar treino', exact: true }).click();
    const checkbox = page.getByRole('checkbox', { name: 'Série 1 concluída', exact: true });
    await expect(checkbox).toBeEnabled();
    await checkbox.check();
    await expect(page.getByText('Informe a carga desta série para salvar a conclusão. Use 0 para peso corporal.')).toBeVisible();
    await expect(page.getByLabel('Carga (kg)', { exact: true })).toBeFocused();
    await page.getByRole('button', { name: 'Salvar andamento', exact: true }).first().click();
    await expect(page.getByText('Confira os campos para salvar', { exact: true })).toBeVisible();
    await page.getByLabel('Carga (kg)', { exact: true }).fill(load);
    await page.getByRole('button', { name: 'Salvar andamento', exact: true }).first().click();
    await expect(page.getByText('Tudo salvo no banco', { exact: true })).toBeVisible();
    expect(api.writes.at(-1).exercises[0].sets[0].weight).toBe(load.replace(',', '.'));
    expect(api.writes.at(-1).exercises[0].sets[0].is_completed).toBe(true);
    await page.getByRole('button', { name: 'Finalizar treino ↗', exact: true }).first().click();
    await page.getByRole('button', { name: 'Sim, finalizar treino', exact: true }).click();
    await expect(page.getByText('TREINO CONCLUÍDO', { exact: true })).toBeVisible();
    await page.getByRole('link', { name: 'Voltar aos meus treinos', exact: true }).click();
  }
});

test('salva série pendente sem carga e aceita zero para concluir peso corporal', async ({ page }) => {
  const api = await sessionApi(page);
  await page.goto('/');
  await page.getByRole('button', { name: '▶ Iniciar treino', exact: true }).click();
  await page.getByLabel('Repetições', { exact: true }).fill('12');
  await page.getByRole('button', { name: 'Salvar andamento', exact: true }).first().click();
  await expect(page.getByText('Tudo salvo no banco', { exact: true })).toBeVisible();
  expect(api.writes.at(-1).exercises[0].sets[0].weight).toBeNull();
  await page.getByRole('checkbox').check();
  await page.getByLabel('Carga (kg)', { exact: true }).fill('0');
  await page.getByRole('button', { name: 'Salvar andamento', exact: true }).first().click();
  await expect(page.getByText('Tudo salvo no banco', { exact: true })).toBeVisible();
  expect(api.writes.at(-1).exercises[0].sets[0].weight).toBe('0');
  expect(api.writes.at(-1).exercises[0].sets[0].is_completed).toBe(true);
});

test('reenvia carga com vírgula após falha de rede sem perder o rascunho', async ({ page }) => {
  const api = await sessionApi(page);
  await page.goto('/');
  await page.getByRole('button', { name: '▶ Iniciar treino', exact: true }).click();
  await page.getByLabel('Carga (kg)', { exact: true }).fill('42,75');
  await page.getByRole('checkbox').check();
  api.failSave();
  await page.getByRole('button', { name: 'Salvar andamento', exact: true }).first().click();
  await expect(page.getByText('Não foi possível salvar', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Tentar salvar novamente', exact: true }).click();
  await expect(page.getByText('Tudo salvo no banco', { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('Carga (kg)', { exact: true })).toHaveValue('42.75');
  await expect(page.getByRole('checkbox')).toBeChecked();
  expect(api.writes).toHaveLength(1);
});

test('reenvia a série atualizada após 422 sem nome de exercício existente', async ({ page }) => {
  const api = await sessionApi(page);
  await page.goto('/');
  await page.getByRole('button', { name: '▶ Iniciar treino', exact: true }).click();
  await expect(page.getByLabel('Carga (kg)', { exact: true })).toBeVisible();
  await page.route('**/api/sessions/session-1', route =>
    route.fulfill({ status: 422, json: { detail: 'Envio recusado' } }), { times: 1 });
  const weight = page.getByLabel('Carga (kg)', { exact: true });
  await weight.fill('10');
  await expect(page.getByText('Envio recusado')).toBeVisible();
  await weight.fill('0');
  await page.getByRole('checkbox', { name: 'Série 1 concluída', exact: true }).check();
  await expect(page.getByText('Tudo salvo no banco', { exact: true })).toBeVisible();
  expect(api.writes).toHaveLength(1);
  expect(api.writes[0].exercises[0]).not.toHaveProperty('name');
  expect(api.writes[0].exercises[0].sets[0]).toMatchObject({ weight: '0', is_completed: true });
});
