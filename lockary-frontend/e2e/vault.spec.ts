import { expect, test } from '@playwright/test'

test('add, search, reveal and delete one credential', async ({ page }) => {
  const target = `e2e-${Date.now()}.example`
  const password = 'E2eStrongPass1!'

  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Your passwords, kept close.' })).toBeVisible()

  await page.getByRole('button', { name: 'Add', exact: true }).click()
  const addDialog = page.getByRole('dialog')
  await expect(addDialog.getByText('Add a credential')).toBeVisible()

  await addDialog.getByRole('textbox', { name: 'Domain' }).fill(target)
  await addDialog.getByLabel('Email').fill('e2e@example.com')
  await addDialog.getByLabel('Password', { exact: true }).fill(password)
  await addDialog.getByLabel('Confirm password', { exact: true }).fill(password)
  await addDialog.getByRole('button', { name: 'Add credential' }).click()

  await expect(page.getByText('Credential added.')).toBeVisible()
  await expect(page.getByRole('cell', { name: new RegExp(target) })).toBeVisible()

  await page.getByLabel('Filter value 1').fill(target)
  await page.getByRole('button', { name: 'Search' }).click()
  const row = page.getByRole('row', { name: new RegExp(target) })
  await expect(row).toBeVisible()

  await row.getByRole('button', { name: 'Show password' }).click()
  const secretDialog = page.getByRole('dialog')
  await expect(secretDialog.getByAltText('QR code with the password')).toHaveCount(0)
  await secretDialog.getByRole('button', { name: 'Show QR code for password' }).click()
  await expect(secretDialog.getByAltText('QR code with the password')).toBeVisible()
  await secretDialog.getByRole('button', { name: 'Hide QR code for password' }).click()
  await expect(secretDialog.getByAltText('QR code with the password')).toHaveCount(0)
  await secretDialog.getByRole('button', { name: 'Show password' }).click()
  await expect(secretDialog.getByRole('textbox', { name: 'Password' })).toHaveValue(password)
  await secretDialog.getByRole('button', { name: 'Close' }).click()

  await row.getByRole('button', { name: 'Delete credential' }).click()
  const deleteDialog = page.getByRole('dialog')
  await expect(deleteDialog.getByText('Delete this credential?')).toBeVisible()
  await deleteDialog.getByRole('button', { name: 'Delete', exact: true }).click()

  await expect(page.getByText('Credential deleted.')).toBeVisible()
  await expect(page.getByRole('cell', { name: new RegExp(target) })).toHaveCount(0)
})
