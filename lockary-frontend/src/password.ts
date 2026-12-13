import type { PasswordIssue, PasswordPolicy } from './types'

export const SPECIAL_CHARS = '!@#$%^&*()-_=+[]{};:,.?/|~'

export const MIN_ALLOWED_LENGTH = 4
export const MAX_ALLOWED_LENGTH = 128

export const DEFAULT_POLICY: PasswordPolicy = {
  min_length: 12,
  has_lowercase: true,
  has_uppercase: true,
  has_number: true,
  has_special: true,
}

type Flag = 'has_lowercase' | 'has_uppercase' | 'has_number' | 'has_special'

const FLAGS: Flag[] = ['has_lowercase', 'has_uppercase', 'has_number', 'has_special']

const LABELS: Record<Flag, string> = {
  has_lowercase: 'lowercase letter',
  has_uppercase: 'uppercase letter',
  has_number: 'number',
  has_special: 'special character',
}

/** Fill in missing fields. A partial policy never throws. */
export function normalizePolicy(policy?: Partial<PasswordPolicy> | null): PasswordPolicy {
  const next: PasswordPolicy = { ...DEFAULT_POLICY, ...(policy ?? {}) }
  if (!Number.isFinite(next.min_length)) next.min_length = DEFAULT_POLICY.min_length
  next.min_length = Math.min(
    MAX_ALLOWED_LENGTH,
    Math.max(MIN_ALLOWED_LENGTH, Math.round(next.min_length)),
  )
  if (!FLAGS.some((flag) => next[flag])) {
    next.has_lowercase = true
  }
  return next
}

function classesUsed(password: string): Record<Flag, boolean> {
  return {
    has_lowercase: /[a-z]/.test(password),
    has_uppercase: /[A-Z]/.test(password),
    has_number: /[0-9]/.test(password),
    has_special: [...password].some((char) => SPECIAL_CHARS.includes(char)),
  }
}

/** The same rules as the Django service, so the form can check before saving. */
export function passwordIssues(
  password: string,
  policy?: Partial<PasswordPolicy> | null,
): PasswordIssue[] {
  const rules = normalizePolicy(policy)
  if (!password) {
    return [{ code: 'password_required', message: 'The password is required.' }]
  }

  const issues: PasswordIssue[] = []
  if (password.length < rules.min_length) {
    issues.push({
      code: 'min_length',
      message: `The password must be at least ${rules.min_length} characters.`,
    })
  }

  const used = classesUsed(password)
  FLAGS.forEach((flag) => {
    if (rules[flag] && !used[flag]) {
      issues.push({
        code: `missing_${flag}`,
        message: `The password needs at least one ${LABELS[flag]}.`,
      })
    }
    if (!rules[flag] && used[flag]) {
      issues.push({
        code: `forbidden_${flag}`,
        message: `This password policy does not allow a ${LABELS[flag]}.`,
      })
    }
  })

  return issues
}

export interface RuleCheck {
  code: string
  label: string
  passed: boolean
}

/** Short checklist for the form. It updates while the user types. */
export function ruleChecklist(password: string, policy?: Partial<PasswordPolicy> | null): RuleCheck[] {
  const rules = normalizePolicy(policy)
  const used = classesUsed(password)
  const checks: RuleCheck[] = [
    {
      code: 'min_length',
      label: `At least ${rules.min_length} characters`,
      passed: password.length >= rules.min_length,
    },
  ]

  FLAGS.forEach((flag) => {
    if (rules[flag]) {
      checks.push({
        code: flag,
        label: `One ${LABELS[flag]}`,
        passed: used[flag],
      })
    } else {
      checks.push({
        code: `forbidden_${flag}`,
        label: `No ${LABELS[flag]}`,
        passed: !used[flag],
      })
    }
  })

  return checks
}
