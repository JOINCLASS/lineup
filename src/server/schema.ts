// 入力検証の単一定義。同じ定義から「実際の検証」と「GET /api の JSON Schema」を作る（新規依存なし）。
export type Def =
  | { kind: 'string'; nonEmpty?: boolean }
  | { kind: 'boolean' }
  | { kind: 'enum'; values: string[] }
  | { kind: 'array'; items: Def; nonEmpty?: boolean }
  | { kind: 'optional'; inner: Def }
  | { kind: 'object'; shape: Record<string, Def> };

export const s = {
  /** 空文字は不可（必須の文字列） */
  string: (): Def => ({ kind: 'string', nonEmpty: true }),
  /** 空文字も可の文字列 */
  text: (): Def => ({ kind: 'string' }),
  boolean: (): Def => ({ kind: 'boolean' }),
  enum: (...values: string[]): Def => ({ kind: 'enum', values }),
  array: (items: Def, nonEmpty = false): Def => ({ kind: 'array', items, nonEmpty }),
  optional: (inner: Def): Def => ({ kind: 'optional', inner }),
  object: (shape: Record<string, Def>): Def => ({ kind: 'object', shape }),
};

export type JsonSchema = Record<string, unknown>;

export function toJsonSchema(d: Def): JsonSchema {
  switch (d.kind) {
    case 'string':
      return d.nonEmpty ? { type: 'string', minLength: 1 } : { type: 'string' };
    case 'boolean':
      return { type: 'boolean' };
    case 'enum':
      return { type: 'string', enum: d.values };
    case 'array':
      return { type: 'array', items: toJsonSchema(d.items), ...(d.nonEmpty ? { minItems: 1 } : {}) };
    case 'optional':
      return toJsonSchema(d.inner);
    case 'object': {
      const required = Object.entries(d.shape).filter(([, v]) => v.kind !== 'optional').map(([k]) => k);
      return {
        type: 'object',
        properties: Object.fromEntries(Object.entries(d.shape).map(([k, v]) => [k, toJsonSchema(v)])),
        ...(required.length ? { required } : {}),
      };
    }
  }
}

/** 違反があれば理由（日本語）を、無ければ null を返す。name は項目名 */
export function validate(d: Def, v: unknown, name: string): string | null {
  switch (d.kind) {
    case 'optional':
      return v === undefined ? null : validate(d.inner, v, name);
    case 'string':
      if (typeof v !== 'string') return v === undefined ? `${name} が必要` : `${name} は文字列が必要`;
      return d.nonEmpty && v === '' ? `${name} が必要` : null;
    case 'boolean':
      return typeof v === 'boolean' ? null : v === undefined ? `${name} が必要` : `${name} は真偽値が必要`;
    case 'enum':
      return typeof v === 'string' && d.values.includes(v) ? null : v === undefined ? `${name} が必要` : `${name} は ${d.values.join(' | ')} のいずれか`;
    case 'array': {
      if (!Array.isArray(v)) return v === undefined ? `${name} が必要` : `${name} は配列が必要`;
      if (d.nonEmpty && v.length === 0) return `${name} が必要`;
      for (let i = 0; i < v.length; i++) {
        const r = validate(d.items, v[i], `${name}[${i}]`);
        if (r) return r;
      }
      return null;
    }
    case 'object': {
      if (typeof v !== 'object' || v === null || Array.isArray(v)) return `${name} はオブジェクトが必要`;
      for (const [k, sub] of Object.entries(d.shape)) {
        const r = validate(sub, (v as Record<string, unknown>)[k], k);
        if (r) return r;
      }
      return null;
    }
  }
}
