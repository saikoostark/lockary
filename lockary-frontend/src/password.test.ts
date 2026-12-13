import { describe, expect, it } from 'vitest'

import {
  DEFAULT_POLICY,
  normalizePolicy,
  passwordIssues,
  ruleChecklist,
} from './password'

const codes = (issues: { code: string }[]) => issues.map((issue) => issue.code)

describe('password rules (frontend)', () => {
  it('accepts a strong password', () => {
    expect(passwordIssues('StrongPass123!', DEFAULT_POLICY)).toEqual([])
  })

  it('reports an empty password', () => {
    expect(codes(passwordIssues('', DEFAULT_POLICY))).toEqual(['password_required'])
  })

  it('reports a short password', () => {
    expect(codes(passwordIssues('Ab1!', DEFAULT_POLICY))).toContain('min_length')
  })

  it('reports each missing class', () => {
    expect(codes(passwordIssues('lowercase123!', DEFAULT_POLICY))).toContain(
      'missing_has_uppercase',
    )
    expect(codes(passwordIssues('UPPERCASE123!', DEFAULT_POLICY))).toContain(
      'missing_has_lowercase',
    )
    expect(codes(passwordIssues('NoNumbersHere!', DEFAULT_POLICY))).toContain(
      'missing_has_number',
    )
    expect(codes(passwordIssues('NoSpecialsHere123', DEFAULT_POLICY))).toContain(
      'missing_has_special',
    )
  })

  it('rejects a class the policy disallows', () => {
    const policy = { ...DEFAULT_POLICY, has_special: false }
    expect(passwordIssues('LettersNumbers123', policy)).toEqual([])
    expect(codes(passwordIssues('LettersNumbers123!', policy))).toContain(
      'forbidden_has_special',
    )
  })

  it('uses the minimum length from the policy', () => {
    const policy = { ...DEFAULT_POLICY, min_length: 20 }
    expect(codes(passwordIssues('StrongPass123!', policy))).toContain('min_length')
  })

  it('normalizes a partial policy and clamps the length', () => {
    expect(normalizePolicy({ min_length: 2 }).min_length).toBe(4)
    expect(normalizePolicy({ min_length: 500 }).min_length).toBe(128)
    expect(normalizePolicy({ min_length: 18, has_special: false })).toMatchObject({
      min_length: 18,
      has_special: false,
      has_uppercase: true,
    })
  })

  it('keeps at least one class enabled', () => {
    const policy = normalizePolicy({
      has_lowercase: false,
      has_uppercase: false,
      has_number: false,
      has_special: false,
    })
    expect(policy.has_lowercase).toBe(true)
  })

  it('builds a checklist that follows the password', () => {
    const progress = ruleChecklist('short', DEFAULT_POLICY)
    expect(progress.find((rule) => rule.code === 'min_length')?.passed).toBe(false)
    expect(progress.find((rule) => rule.code === 'has_uppercase')?.passed).toBe(false)

    const done = ruleChecklist('StrongPass123!', DEFAULT_POLICY)
    expect(done.every((rule) => rule.passed)).toBe(true)
  })
})
